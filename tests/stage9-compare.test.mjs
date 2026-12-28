import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/receipts.js";
import "../extension/compare.js";

const {compare, ComparisonError} = ReceiptComparison;
const signerScript = new Script(readFileSync(new URL("../extension/receipts.js", import.meta.url), "utf8"));
const key = () => crypto.subtle.generateKey({name:"ECDSA", namedCurve:"P-256"}, false, ["sign", "verify"]);
const signer = await key();
const stamp = n => "2026-01-01T00:00:" + String(n).padStart(2, "0") + ".000Z";
const image = (n, extra) => ({kind:"request", host:"static.test", method:"GET", type:"image",
  outcome:"completed", status:200, time:stamp(n), ...extra});
const canvas = {kind:"canvas", host:"shop.test", api:"toBlob", count:2};
const metadata = {site:"shop.test", browser:"Chrome", mode:"standard", version:"0.8.0",
  policyVersion:"chrome-1", identificationVersion:1, fullHostAccess:true, partial:false,
  instrumented:true, dropped:0};

// Use the actual signer and verifier. Supply a deterministic issue time and a
// pre-existing signing key in place of the browser's IndexedDB key lookup.
async function sign(events, changes = {}, issuedAt = stamp(30), pair = signer) {
  const indexedDB = {
    open() {
      const req = {result:{
        close() {},
        transaction() {
          const tx = {objectStore:() => ({
            get() {
              const result = {result:pair};
              queueMicrotask(() => { result.onsuccess(); tx.oncomplete(); });
              return result;
            }
          })};
          return tx;
        }
      }};
      queueMicrotask(() => req.onsuccess());
      return req;
    }
  };
  const context = {crypto, TextEncoder, indexedDB, Date:class { toISOString() { return issuedAt; } }};
  signerScript.runInNewContext(context);
  return structuredClone(await context.Receipts.create({...metadata, ...changes, events}));
}

test("signed comparison uses exact host, method and type with original positions on both sides", async () => {
  const a = await sign([canvas, image(0, {id:87, row:99}), image(1, {method:"POST"}),
    image(2, {host:"other.static.test"}), image(3, {type:"script"})]);
  const b = await sign([image(31, {host:"STATIC.TEST.", status:404}), image(32, {type:"script"}),
    canvas, image(33, {type:"image", method:"HEAD"})], {site:"SHOP.TEST."}, stamp(40));
  const copy = structuredClone([a,b]);
  const {site, warnings, groups} = await compare(a,b);
  assert.equal(site, "shop.test");
  assert.deepEqual(warnings, []);
  assert.deepEqual(groups.map(g => [g.kind, g.host, g.method, g.type, g.a.map(e=>e.row), g.b.map(e=>e.row)]), [
    ["changed", "static.test", "GET", "image", [2], [1]],
    ["onlyB", "static.test", "HEAD", "image", [], [4]],
    ["onlyA", "other.static.test", "GET", "image", [4], []],
    ["onlyA", "static.test", "POST", "image", [3], []],
    ["same", "static.test", "GET", "script", [5], [2]]
  ]);
  assert.equal(groups[0].a[0].status, 200);
  assert.equal(groups[0].b[0].status, 404);
  assert.deepEqual([a,b], copy);
});

test("outcome and HTTP status form an unordered multiset, including missing status and repetitions", async () => {
  const failed = {outcome:"failed", status:undefined};
  const a = await sign([image(1), image(2), image(3, failed)]);
  for (const [events, expected] of [
    [[image(4, failed), image(5), image(6)], "same"],
    [[image(4), image(5, failed), image(6, failed)], "changed"],
    [[image(4), image(5), image(6), image(7, failed)], "changed"],
    [[image(4), image(5), image(6, {outcome:"failed"})], "changed"],
    [[image(4), image(5, {outcome:"cached"}), image(6, failed)], "changed"]
  ]) {
    const {groups} = await compare(a, await sign(events));
    assert.equal(groups[0].kind, expected);
  }
});

test("a cached redirect differs from one without a recorded cache hit", async () => {
  const redirect = {outcome:"redirected", status:307, chain:2, hop:1};
  const a = await sign([image(1, redirect)]);
  const b = await sign([image(2, {...redirect, fromCache:true})]);
  assert.equal((await compare(a,b)).groups[0].kind, "changed");
});

test("overlapping ranges, clock anomalies, different keys and incompatible contexts stay visible", async () => {
  const a = await sign([image(9), image(3)], {partial:true, dropped:4}, stamp(11));
  const b = await sign([image(9), image(12)], {browser:"Microsoft Edge", policyVersion:"edge-1",
    mode:"strict", version:"0.7.1", fullHostAccess:false}, stamp(10), await key());
  const text = (await compare(a,b)).warnings.join(" ");
  for (const pattern of [/overlap/i, /clock/i, /before A/i, /signing key/i, /browser/i,
    /policy/i, /mode/i, /version/i, /A.*omitted.*4/i, /B.*partial/i]) assert.match(text, pattern);
});

test("older receipts, unknown coverage and unsupported destinations cannot imply completeness", async () => {
  const a = await sign([image(0, {host:"oops..test", time:"2026-01-01T00:00:00Z"})],
    {browser:undefined, version:"0.1.0", policyVersion:undefined, identificationVersion:undefined,
      partial:undefined, fullHostAccess:undefined, instrumented:undefined, dropped:undefined});
  const b = await sign([image(2, {host:"oops.test"})]);
  const {warnings, groups} = await compare(a,b);
  assert.match(warnings.join(" "), /unknown/i);
  assert.match(warnings.join(" "), /unsupported/i);
  assert.deepEqual(groups.map(g => g.kind), ["onlyB", "onlyA"]);
  assert.deepEqual((await compare(await sign([canvas]), await sign([]))).groups, []);
});

test("verify both inputs and reject repeated checkpoints or a different top hostname", async () => {
  const a = await sign([image(0)]);
  const b = await sign([image(1)]);
  const forged = structuredClone(a);
  forged.snapshot.site = "do-not-disclose.test";
  for (const [first, second] of [[forged,b], [b,forged], [a,{...b, signature:a.signature}]]) {
    await assert.rejects(compare(first, second), e => e instanceof ComparisonError &&
      /verif/i.test(e.message) && !e.message.includes("do-not-disclose"));
  }
  await assert.rejects(compare(a, structuredClone(a)), /same receipt|different receipts/i);
  for (const site of ["child.shop.test", "shop.test..", "shop.test/path", ""]) {
    await assert.rejects(compare(a, await sign([image(9)], {site})), ComparisonError);
  }
});

test("a signature cannot legitimise unsafe labels, invalid times, coverage flags or counts", async () => {
  const a = await sign([image(1)]);
  for (const fields of [{method:"GET /private"}, {type:"image\nfail"}, {outcome:"sent"},
    {status:"200"}, {time:"2026-02-30T00:00:00.000Z"}, {host:"static.test/secret"},
    {chain:2, hop:{toString:null}}, {initiator:{toString:null}}, {fromCache:"false"},
    {initiator:"https://store.test/account?query=hidden"}, {initiator:"name@example.invalid"}]) {
    await assert.rejects(compare(a, await sign([image(2, fields)])), ComparisonError);
  }
  for (const changes of [{partial:"false"}, {instrumented:1}, {dropped:-1}, {dropped:"secret"}]) {
    await assert.rejects(compare(a, await sign([], changes)), ComparisonError);
  }
  await assert.rejects(compare(a, await sign([], {}, "tomorrow")), ComparisonError);
});

test("bound event and UTF-8 sizes, with no dependence on later changes to input objects", async () => {
  const a = await sign([image(0)]);
  const b = await sign(Array(200).fill(image(1)));
  const pending = compare(a,b);
  b.snapshot.events[0].host = "mutated.test";
  a.snapshot.site = "mutated.test";
  const {groups, site} = await pending;
  assert.equal(site, "shop.test");
  assert.equal(groups[0].b.length, 200);
  assert.equal(groups[0].b[0].host, "static.test");
  const valid = await sign([]);
  await assert.rejects(compare(valid, await sign(Array(201).fill(canvas))), /200/);
  await assert.rejects(compare(await sign([], {extra:"é".repeat(1_000_000)}), valid), /2 MB/);
});

test("single inspection verifies a detached receipt and retains signed positions and evidence limits", async () => {
  const record = await sign([canvas, image(2, {row:77, host:"STATIC.TEST."})],
    {site:"SHOP.TEST.", partial:true});
  const {checkpoint, fingerprint} = record;
  const pending = ReceiptComparison.inspectOne(record, "Source");
  record.snapshot.events[1].host = "changed.test";
  const one = await pending;
  assert.equal(one.site, "shop.test");
  assert.equal(one.issued, Date.parse(stamp(30)));
  assert.deepEqual(one.requests.map(r => [r.host, r.row]), [["static.test", 2]]);
  assert.deepEqual([one.checkpoint, one.fingerprint], [checkpoint, fingerprint]);
  assert.match(one.warnings.join(" "), /Source.*partial/i);
  await assert.rejects(ReceiptComparison.inspectOne(record, "Source"), ComparisonError);
  await assert.rejects(ReceiptComparison.inspectOne(await sign([], {}, "tomorrow"), "Source"), ComparisonError);
  await assert.rejects(ReceiptComparison.inspectOne(await sign([], {dropped:-1}), "Source"), ComparisonError);
});
