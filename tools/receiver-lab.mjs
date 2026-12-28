// Synthetic loopback experiment only. Nothing here runs in an extension.
import { createHash, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const prefix = "transparency-engine/receiver-lab/v1.received.";
const digest = text => createHash("sha256").update(text).digest("hex");

// The receiver gets a commitment to the permitted challenge. Only the HTTP
// body supplies the challenge itself. Never sign arbitrary local requests.
function receiver(expectedDigest, fresh) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  let signed = false;
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Connection", "close");
    req.on("error", () => res.destroy());
    if (req.method !== "POST" || req.url !== "/ack" ||
        req.headers["content-type"] !== "text/plain" || req.headers["content-length"] !== "64") {
      return res.writeHead(400).end();
    }
    let body = "";
    req.setEncoding("latin1");
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      if (signed || !fresh() || !/^[0-9a-f]{64}$/.test(body) || digest(body) !== expectedDigest) {
        return res.writeHead(403).end();
      }
      signed = true;
      const message = prefix + body;
      const signature = sign(null, Buffer.from(message), privateKey);
      res.writeHead(200, {"Content-Type":"text/plain"}).end(message + "." + signature.toString("hex"));
    });
  });
  server.setTimeout(5000, socket => socket.destroy());
  return { server, publicKey };
}

// The verifier pins its key at setup. No key, clock or algorithm comes from
// the reply. Consume a valid acknowledgement once, synchronously.
function verifier(publicKey, expectedChallenge, fresh) {
  const message = prefix + expectedChallenge;
  let consumed = false;
  return reply => {
    if (consumed || !fresh() || typeof reply !== "string" || reply.length !== message.length + 129 ||
        !reply.startsWith(message + ".")) return false;
    const signature = reply.slice(-128);
    if (!/^[0-9a-f]{128}$/.test(signature) ||
        !verify(null, Buffer.from(message), publicKey, Buffer.from(signature, "hex"))) return false;
    consumed = true;
    return true;
  };
}

function post(port, challenge) {
  return new Promise((resolve, reject) => {
    const req = request({
      host, port, agent:false, method:"POST", path:"/ack", signal:AbortSignal.timeout(5000),
      headers:{"Content-Type":"text/plain", "Content-Length":64}
    }, res => {
      let reply = "";
      res.setEncoding("latin1");
      res.on("error", reject);
      res.on("data", chunk => { reply += chunk; });
      res.on("end", () => res.statusCode === 200 ? resolve(reply) :
        reject(new Error("Receiver declined the challenge.")));
    });
    req.on("error", reject);
    req.end(challenge);
  });
}

export async function openLab(clock = () => performance.now()) {
  const challenge = randomBytes(32).toString("hex");
  const issued = clock();
  let closed = false;
  const fresh = () => {
    const age = clock() - issued;
    return !closed && age >= 0 && age < 30_000;
  };
  const { server, publicKey } = receiver(digest(challenge), fresh);
  const check = verifier(publicKey, challenge, fresh);
  server.listen(0, host);
  await once(server, "listening");
  const { port } = server.address();
  return {
    port, check,
    send:() => closed ? Promise.reject(new Error("Lab closed.")) : post(port, challenge),
    close() {
      if (closed) return;
      closed = true;
      server.close();
      server.closeAllConnections();
    }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error("Run without arguments. The lab generates its own input.");
  const lab = await openLab();
  try {
    const reply = await lab.send();
    const edited = reply.slice(0, -1) + (reply.endsWith("0") ? "1" : "0");
    if (lab.check(edited) || !lab.check(reply) || lab.check(reply)) throw new Error("Receiver lab failed.");
    console.log("The local receiver signed one random challenge. The verifier rejected an edit and a replay.");
    console.log("Website identity, onward sharing and later access remain unknown.");
  } finally {
    lab.close();
  }
}
