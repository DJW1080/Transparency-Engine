import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";

const hash = text => createHash("sha256").update(text).digest("hex");
const route = "https://shop.test/private-path?private-key=";
test.beforeEach(t => {
  let now = 1800000000000;
  t.mock.method(Date, "now", () => now += 10);
});

async function run({baseline = true, change = () => route, format = "literal"} = {}) {
  const trial = await RepeatTest.prepare(baseline);
  const log = TraceLog.create({tabId:4, documentId:"page", browser:"Chrome", repeat:true});
  log.attachTrial(trial);
  for (let n = 1; n <= trial.sequence.length; n++) {
    assert(log.beginPass());
    const value = format === "fixed" ? trial.address(1) : format === "sha256" ?
      hash(log.currentAddress()) : log.currentAddress();
    const url = change(n) + encodeURIComponent(value) + "&nonce=" + n + "#private-fragment";
    log.network({tabId:4, frameId:0, documentId:"page", requestId:String(n),
      method:"GET", type:"xmlhttprequest", timeStamp:Date.now(), url}, "start");
    assert(log.endPass());
  }
  return {log, trial};
}

test("a changed protocol, port, path or matching key rules out both changing and fixed claims", async () => {
  for (const changed of [
    route.replace("https", "http"), route.replace(".test", ".test:8001"),
    route.replace("private-path", "other"), route.replace("private-key", "another")
  ]) {
    for (const baseline of [true,false]) {
      for (const format of ["literal","sha256","fixed"]) {
        const changedPass = baseline ? 3 : 2;
        const {log} = await run({baseline, format, change:n => n === changedPass ? changed : route});
        await log.routesReady;
        const [group] = log.results(false);
        assert.equal(group.route, "changed");
        assert.equal(group.classification, "inconclusive");
        assert.deepEqual(group.ids.flat(), baseline ? [1,2,3,4,5] : [1,2,3]);
      }
    }
  }
});

test("route variation on the two A passes takes precedence unless coverage was lost", async () => {
  const {log} = await run({change:n => n === 2 ? route.replace("path","other") : route});
  await log.routesReady;
  const [group] = log.results(false);
  assert.equal(group.route, "baseline");
  assert.equal(group.classification, "variable");
  assert.equal(log.results(true)[0].classification, "inconclusive");
});

test("normalised ports, decoded names and unrelated nonce values do not split a route", async () => {
  const {log} = await run({change:n => n !== 1 ?
    route.replace(".test", ".test:443").replace("private-key", "%70rivate-key") : route});
  await log.routesReady;
  const [group] = log.results(false);
  assert.equal(group.classification, "literal");
  assert.equal(group.route, "same");
  assert.doesNotMatch(JSON.stringify([log,group,...log.events.map(e => log.observation(e.id))]),
    /private|nonce|\.invalid|%40|te-[a-f0-9]{32}|[a-f0-9]{64}|(?:\d+\.){15}/);
});

test("HMAC keys are local to one test and sign only the required route fields", async t => {
  const original = crypto.subtle.sign.bind(crypto.subtle);
  const keys = new Set();
  const fields = [];
  t.mock.method(crypto.subtle, "sign", (name, key, bytes) => {
    keys.add(key);
    fields.push(JSON.parse(new TextDecoder().decode(bytes)));
    return original(name, key, bytes);
  });
  for (const baseline of [false,true]) {
    const {log,trial} = await run({baseline, change:n =>
      route.replace("shop.test", "user:secret@shop.test:8100").replace("?", "?private-nonce=" + n + "&")});
    await log.routesReady;
    assert.equal(log.results(false)[0].classification, "literal");
    log.erase();
    assert.equal(trial.compareRoutes([1,2,3,4,5].slice(0,trial.sequence.length)), "unknown");
  }
  assert.equal(keys.size, 2);
  for (const key of keys) {
    assert(!key.extractable);
    assert.equal(key.algorithm.name,"HMAC");
    assert.equal(key.algorithm.hash.name,"SHA-256");
  }
  assert.equal(fields.length,8);
  for (const entry of fields) assert.deepEqual(entry,["https:","8100","/private-path","private-key"]);
});

test("ambiguous parameter names and unavailable route checks fail closed", async t => {
  const invalid = await run({change:() => route.replace("private-key","%FF")});
  t.mock.method(crypto.subtle,"sign",async () => { throw new Error("unavailable"); });
  for (const {log} of [invalid,await run()]) {
    await log.routesReady;
    assert.equal(log.results(false)[0].route, "unknown");
    assert.equal(log.results(false)[0].classification, "inconclusive");
  }
});

test("pending checks cannot establish a result or restore evidence after a clear", async t => {
  const delayed = Promise.withResolvers();
  t.mock.method(crypto.subtle, "sign", () => delayed.promise);
  const {log,trial} = await run();
  const ready = log.routesReady;
  assert.equal(log.results(false)[0].classification, "inconclusive");
  log.clear();
  delayed.resolve(new Uint8Array([1,2,3]).buffer);
  await ready;
  assert.deepEqual(log.results(false), []);
  assert.equal(trial.compareRoutes([1,2,3,4,5]), "unknown");
});
