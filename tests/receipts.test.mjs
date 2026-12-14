import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, webcrypto } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import "../extension/receipts.js";

globalThis.crypto ??= webcrypto;
const sample = () => ({
  site: "shop.example",
  mode: "standard",
  events: [
    { type: "canvas", count: 1 },
    { type: "request", result: "blocked", host: "metrics.example" }
  ]
});

// Node has Web Crypto but no IndexedDB. Model the key store only. The crypto
// operations and structured clones of the non-extractable keys are real.
function keyStorage(t) {
  const keys = new Map();
  const db = {
    close() {},
    transaction() {
      const tx = {
        objectStore: () => ({
          add(pair, id) {
            assert.ok(!keys.has(id), "A second signing key was inserted");
            keys.set(id, structuredClone(pair));
          },
          get(id) {
            const request = {};
            queueMicrotask(() => {
              request.result = structuredClone(keys.get(id));
              request.onsuccess();
              tx.oncomplete();
            });
            return request;
          }
        })
      };
      return tx;
    }
  };
  globalThis.indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  t.after(() => { delete globalThis.indexedDB; });
  return keys;
}

test("signing fails closed if Firefox key storage is unavailable", async () => {
  await assert.rejects(Receipts.create(sample()), /local signing key is unavailable/);
});

test("simultaneous exports share one private key and contain no private key material", async t => {
  const keys = keyStorage(t);
  const [first, second] = await Promise.all([Receipts.create(sample()), Receipts.create(sample())]);
  assert.equal(first.fingerprint, second.fingerprint);
  assert.equal(keys.size, 1);
  const { privateKey } = keys.get("active");
  assert.equal(privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey("jwk", privateKey));
  assert.deepEqual(Object.keys(first).sort(), [
    "checkpoint", "fingerprint", "format", "issuedAt", "publicKey", "signature", "snapshot"
  ]);
  const raw = Buffer.from(first.publicKey, "hex");
  assert.equal(first.fingerprint, createHash("sha256").update(raw).digest("hex"));
  assert.deepEqual(await Receipts.verify(second, first.fingerprint, second.checkpoint),
    { fingerprint: first.fingerprint, checkpoint: second.checkpoint });
});

test("export captures a copy immediately and tolerates key order and formatting changes", async t => {
  keyStorage(t);
  const live = sample();
  const pending = Receipts.create(live);
  live.events[1].result = "allowed";
  const original = await pending;
  assert.equal(original.snapshot.events[1].result, "blocked");
  const copy = JSON.parse(JSON.stringify(original, null, 2));
  copy.snapshot.events[0] = { count: 1, type: "canvas" };
  await Receipts.verify(copy);
  await Receipts.verify(await Receipts.create({ ...sample(), events: [] }));
  await assert.rejects(Receipts.create({ events: [null] }), /event records/);
});

test("rejects changes to the ordered history, metadata, signature and expected references", async t => {
  keyStorage(t);
  const signed = await Receipts.create(sample());
  const change = text => (text[0] === "0" ? "1" : "0") + text.slice(1);
  const edits = [
    r => { r.snapshot.events[0].count++; },
    r => r.snapshot.events.reverse(),
    r => r.snapshot.events.pop(),
    r => r.snapshot.events.push({ type: "test" }),
    r => { r.snapshot.mode = "strict"; },
    r => { r.snapshot.site = "other.example"; },
    r => { r.issuedAt = "2000-01-01T00:00:00.000Z"; },
    r => { r.checkpoint = change(r.checkpoint); },
    r => { r.fingerprint = change(r.fingerprint); },
    r => { r.signature = change(r.signature); },
    r => { r.publicKey = change(r.publicKey); },
    r => { r.trusted = true; },
    r => { r.format = "unknown"; }
  ];
  for (const edit of edits) {
    const copy = structuredClone(signed);
    edit(copy);
    await assert.rejects(Receipts.verify(copy));
  }
  await assert.rejects(Receipts.verify(signed, change(signed.fingerprint)), /saved fingerprint/);
  await assert.rejects(Receipts.verify(signed, undefined, change(signed.checkpoint)), /saved checkpoint/);
});

test("offline CLI works without browser storage and exits nonzero on altered receipts", async t => {
  keyStorage(t);
  const dir = await mkdtemp(join(tmpdir(), "te-verification-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../tools/verify.mjs", import.meta.url));
  const path = join(dir, "receipt.json");
  const signed = await Receipts.create(sample());
  const run = (...args) => spawnSync(process.execPath, [cli, path, ...args], { encoding: "utf8" });
  await writeFile(path, JSON.stringify(signed));
  const result = run("--fingerprint", signed.fingerprint, "--checkpoint", signed.checkpoint);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Valid signature/);
  assert.match(run().stdout, /Self-contained/);
  assert.equal(run("--fingerprint", "invalid").status, 1);
  signed.snapshot.events.pop();
  await writeFile(path, JSON.stringify(signed));
  assert.equal(run().status, 1);
});
