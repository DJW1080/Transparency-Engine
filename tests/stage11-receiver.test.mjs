import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { request } from "node:http";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openLab } from "../tools/receiver-lab.mjs";

async function start(t, clock) {
  const lab = await openLab(clock);
  t.after(() => lab.close());
  return lab;
}

test("one HTTP acknowledgement and one verifier acceptance even with concurrent attempts", async t => {
  const lab = await start(t);
  const attempts = await Promise.allSettled([lab.send(), lab.send()]);
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  assert.match(attempts.find(a => a.status === "rejected").reason.message, /declined/);
  const reply = attempts.find(a => a.status === "fulfilled").value;
  assert.match(reply, /^transparency-engine\/receiver-lab\/v1\.received\.[0-9a-f]{64}\.[0-9a-f]{128}$/);
  assert.equal(lab.check(reply), true);
  assert.equal(lab.check(reply), false);
});

test("the verifier pins the exact challenge, format and receiver key before sending", async t => {
  const first = await start(t);
  const other = await start(t);
  const reply = await first.send();
  const message = reply.slice(0, -129);
  const { privateKey } = generateKeyPairSync("ed25519");
  const wrongKey = message + "." + sign(null, Buffer.from(message), privateKey).toString("hex");
  const mismatched = await other.send();
  assert.notEqual(message, mismatched.slice(0, -129));
  for (const bad of [null, {}, 200, "", reply + "\n", reply + ".key", reply.replace("v1", "v2"),
    reply.slice(0, -1), message + "." + "0".repeat(128), message + "." + "z".repeat(128),
    mismatched, mismatched.slice(0, -129) + reply.slice(-129), wrongKey]) {
    assert.equal(first.check(bad), false);
  }
  assert.equal(first.check(reply), true);
  assert.equal(other.check(reply), false);
  assert.equal(other.check(mismatched), true);
});

test("receiver refuses unrelated input, oversized bodies and altered routes without signing", async t => {
  const lab = await start(t);
  const body = randomBytes(32).toString("hex");
  for (const [path, text, expected] of [["/ack",body,403], ["/ack",body+"0",400], ["/ack?extra",body,400]]) {
    const result = await new Promise((resolve, reject) => {
      const req = request({host:"127.0.0.1", port:lab.port, path, method:"POST", agent:false,
        signal:AbortSignal.timeout(5000), headers:{"Content-Type":"text/plain", "Content-Length":text.length}
      }, res => {
        let bytes = 0;
        res.on("data", chunk => { bytes += chunk.length; });
        res.on("error", reject);
        res.on("end", () => resolve([res.statusCode, bytes]));
      });
      req.on("error", reject);
      req.end(text);
    });
    assert.deepEqual(result, [expected,0]);
  }
  assert.equal(lab.check(await lab.send()), true);
});

test("the local deadline covers both the request and a delayed response", async t => {
  let now = 100;
  const sent = await start(t, () => now);
  const late = await start(t, () => now);
  const closed = await start(t);
  const delayedReply = await sent.send();
  const closedReply = await closed.send();
  closed.close();
  assert.equal(closed.check(closedReply), false);
  await assert.rejects(closed.send(), /closed/);
  now += 30_000;
  assert.equal(sent.check(delayedReply), false);
  await assert.rejects(late.send(), /declined/);
});

test("the CLI shows the result and limits, omits the challenge and refuses user input", () => {
  const script = fileURLToPath(new URL("../tools/receiver-lab.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], {encoding:"utf8", timeout:10000});
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /rejected an edit and a replay/);
  assert.match(result.stdout, /later access remain unknown/);
  assert.doesNotMatch(result.stdout, /[0-9a-f]{64}|PRIVATE KEY/);
  const extra = run("unexpected-input");
  assert.equal(extra.status, 1);
  assert.doesNotMatch(extra.stderr + extra.stdout, /unexpected-input/);
});
