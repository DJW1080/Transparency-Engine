// Runs in the extension's trusted context and in the offline verifier.
// The caller supplies an already redacted, chronological snapshot.
(() => {
  "use strict";

  const FORMAT = "transparency-engine/receipt/v1";
  const CURVE = { name: "ECDSA", namedCurve: "P-256" };
  const SIGN = { name: "ECDSA", hash: "SHA-256" };
  const encoder = new TextEncoder();
  const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");

  function bytes(value, length) {
    if (typeof value !== "string" || value.length !== 2 * length || /[^0-9a-f]/.test(value)) {
      throw new Error("Malformed receipt key, signature or digest.");
    }
    return Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));
  }

  // Sign the parsed JSON values. Formatting and object property order can change,
  // but array order (including the event order) is significant.
  function canonical(value) {
    if (value === null || typeof value !== "object") {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Invalid JSON number.");
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonical(value[key])
    ).join(",") + "}";
  }

  async function digest(data) {
    return hex(await crypto.subtle.digest("SHA-256", data));
  }

  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);

  async function chain({ format, issuedAt, fingerprint, snapshot }) {
    if (!record(snapshot) || !Array.isArray(snapshot.events) || !snapshot.events.every(record)) {
      throw new Error("A receipt needs an ordered array of event records.");
    }
    const { events, ...metadata } = snapshot;
    const header = { format, issuedAt, fingerprint, metadata, count: events.length };
    let link = await digest(encoder.encode(canonical(header)));
    for (const event of events) {
      link = await digest(encoder.encode(canonical([link, event])));
    }
    return link;
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("transparency-engine-signing", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("keys");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Key database is busy."));
      request.onsuccess = () => resolve(request.result);
    });
  }

  // The read and conditional insert share one transaction, so simultaneous
  // first exports from separate extension windows cannot choose different keys.
  function readKey(db, candidate) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("keys", candidate ? "readwrite" : "readonly");
      const store = tx.objectStore("keys");
      const request = store.get("active");
      request.onsuccess = () => {
        if (request.result === undefined && candidate) store.add(candidate, "active");
      };
      tx.oncomplete = () => resolve(request.result ?? candidate);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function signingKey() {
    let db;
    try {
      db = await openDatabase();
      const pair = await readKey(db) ?? await readKey(db,
        await crypto.subtle.generateKey(CURVE, false, ["sign", "verify"]));
      if (pair.privateKey.extractable !== false) throw new Error("Invalid private key.");
      return pair;
    } catch (cause) {
      throw new Error("The local signing key is unavailable. Check Firefox storage access.", { cause });
    } finally {
      db?.close();
    }
  }

  async function create(snapshot) {
    // Freeze the export boundary before yielding to key lookup or another event.
    snapshot = JSON.parse(JSON.stringify(snapshot));
    const issuedAt = new Date().toISOString();
    const pair = await signingKey();
    const key = await crypto.subtle.exportKey("raw", pair.publicKey);
    const receipt = {
      format: FORMAT, issuedAt, snapshot, publicKey: hex(key), fingerprint: await digest(key)
    };
    receipt.checkpoint = await chain(receipt);
    receipt.signature = hex(await crypto.subtle.sign(SIGN, pair.privateKey, bytes(receipt.checkpoint, 32)));
    return receipt;
  }

  async function verify(receipt, expectedFingerprint, expectedCheckpoint) {
    if (!record(receipt) || receipt.format !== FORMAT || typeof receipt.issuedAt !== "string" ||
        Object.keys(receipt).sort().join(",") !== "checkpoint,fingerprint,format,issuedAt,publicKey,signature,snapshot") {
      throw new Error("Unsupported or malformed receipt.");
    }
    const { fingerprint, checkpoint } = receipt;
    const raw = bytes(receipt.publicKey, 65);
    if (raw[0] !== 4 || fingerprint !== await digest(raw)) throw new Error("Public key fingerprint mismatch.");
    if (expectedFingerprint !== undefined && fingerprint !== expectedFingerprint) {
      throw new Error("The signing key does not match the saved fingerprint.");
    }
    if (expectedCheckpoint !== undefined && checkpoint !== expectedCheckpoint) {
      throw new Error("The receipt does not match the saved checkpoint.");
    }
    if (checkpoint !== await chain(receipt)) throw new Error("The receipt content does not match the checkpoint.");
    const key = await crypto.subtle.importKey("raw", raw, CURVE, false, ["verify"]);
    if (!await crypto.subtle.verify(SIGN, key, bytes(receipt.signature, 64), bytes(checkpoint, 32))) {
      throw new Error("Invalid receipt signature.");
    }
    return { fingerprint, checkpoint };
  }

  globalThis.Receipts = Object.freeze({ create, verify });
})();
