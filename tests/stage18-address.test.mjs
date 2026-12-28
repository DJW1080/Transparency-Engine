import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";

const scope = {tabId:3, documentId:"doc", browser:"Firefox"};
const base = "https://media.test/probe";
const digest = a => createHash("sha256").update(a).digest("hex");
const config = {...scope, test:true, hashTest:true};
function requests(log) {
  let id = 0;
  const push = (url, extra) => log.network({...scope, method:"GET", type:"image", frameId:0,
    requestId:String(++id), url, ...extra}, "start");
  const start = (...values) => {
    assert(push(base + "?" + values.map(v => "privatekey=" + encodeURIComponent(v)).join("&")));
    return log.events.at(-1);
  };
  return {push, start};
}

test("a prepared marker discloses only the generated address and forgets both forms", async () => {
  assert.equal(typeof RepeatTest.prepareMarker, "function");
  const m = await RepeatTest.prepareMarker();
  const h = digest(m.address());
  assert(/^te-[0-9a-f]{32}@example\.invalid$/.test(m.address()));
  assert(m.matchesHash(h));
  assert(!m.matchesHash(m.address()) && !m.matchesHash(""));
  assert(!JSON.stringify(m).includes(h));
  m.erase();
  assert(!m.address() && !m.matchesHash(h) && !m.matchesHash(""));
});

test("matches whole fictional values once per request, separately from email shapes", async () => {
  const log = TraceLog.create({...config,query:true,email:true});
  assert.equal(await log.markerReady, true);
  const a = log.testAddress, h = digest(a);
  const {start, push} = requests(log);
  assert.equal(start(a,a).testHint,"exact");
  assert.equal(start(h,h).testHint,"sha256");
  assert.equal(start(h,a,h).testHint,"both");
  assert.equal(start("prefix"+h,h.toUpperCase()).testHint,"none");
  assert.equal(start(a,h).queryHint,"possibleEmail");
  assert.equal(start(h).queryHint,"none");
  assert.equal(start(h,"some@example.invalid").queryHint,"possibleEmail");
  assert.equal(start("https://other.test/?v="+h).testHint,"none");
  const encoded = "%" + h.charCodeAt(0).toString(16) + h.slice(1);
  assert.equal(start(encoded).testHint,"none");
  for (const part of ["/"+h, "?"+h+"=x","#?v="+h,"?v="+h+"."]) {
    assert(push(base+part));
    assert.equal(log.events.at(-1).testHint,"none");
  }
  assert(push(base+"?v="+encoded));
  assert.equal(log.events.at(-1).testHint,"sha256");
  for (const [length, hint] of [[8192,"sha256"],[8193,"skipped"]]) {
    assert(push((base+"?v="+h+"&p=").padEnd(length, "x")));
    assert.equal(log.events.at(-1).testHint,hint);
  }
  assert.equal(log.skippedQueries,1);
  for (const patch of [{documentId:"other"},{documentId:null},{frameId:1},{tabId:4},{incognito:true}])
    assert(!push(base+"?q="+h,patch));
  assert(log.signal({api:"email",script:"",testHint:"both"}));
  assert(!("testHint" in log.events.at(-1)));
  const explanations = log.events.map(row=>TraceLog.explain(row, log.events, false, true));
  assert.match(explanations[1].data,/SHA-256.*confirm delivery/);
  assert.match(explanations[2].data,/address and its SHA-256/);
  assert.match(explanations[3].data,/No .*SHA-256/);
  const output = JSON.stringify([log.events,explanations]);
  for (const v of [a,encodeURIComponent(a),h,"privatekey","some@example.invalid"]) assert(!output.includes(v));
});

test("hash checking never enables address capture on its own or during experiments", async t => {
  const spy = t.mock.method(crypto.subtle,"digest", () => {throw Error("unexpected");});
  for (const extra of [{test:false},{repeat:true},{action:{observe(){}}}]) {
    const log = TraceLog.create({...config,...extra});
    assert.equal(log.markerState,"off");
    assert.equal(await log.markerReady,false);
    assert(!("testHint" in requests(log).start("other")));
  }
  const log = TraceLog.create({...scope,test:true});
  assert.equal(log.markerState,"ready");
  const a = log.testAddress;
  assert(a);
  assert.equal(requests(log).start(digest(a)).testHint,"none");
  assert.equal(spy.mock.callCount(),0);
});

test("pending, rejected and superseded generations never backfill or revive a watch", async t => {
  const pending = [];
  const real = crypto.subtle.digest.bind(crypto.subtle);
  t.mock.method(crypto.subtle,"digest", (algorithm, bytes) => new Promise((resolve,reject) =>
    pending.push({finish:()=>resolve(real(algorithm,bytes)), reject})));
  const log = TraceLog.create({...config,query:true});
  const {start,push} = requests(log);
  const first = log.markerReady;
  assert.equal(log.markerState,"preparing");
  assert(!log.testAddress);
  const row = start("some@example.invalid");
  assert.equal(row.testHint,"unchecked");
  assert.equal(row.queryHint,"possibleEmail");
  assert(push(base.padEnd(8193,"a")));
  assert.equal(log.events.at(-1).testHint,"skipped");
  pending[0].reject(Error("fixture-private"));
  assert.equal(await first,false);
  assert.equal(log.markerState,"failed");
  assert.equal(start("other").testHint,"unchecked");
  assert.match(TraceLog.explain(row, log.events).data,/unchecked/i);
  log.clear();
  const second = log.markerReady;
  log.clear();
  const third = log.markerReady;
  const waiting = start("other");
  pending[2].finish();
  assert.equal(await third,true);
  const a = log.testAddress;
  assert(a);
  pending[1].finish();
  assert.equal(await second,false);
  assert(a === log.testAddress);
  assert.equal(waiting.testHint,"unchecked");
  assert.equal(start(a,digest(a)).testHint,"both");
  log.clear();
  assert(!log.testAddress);
  pending[3].finish();
  assert(await log.markerReady);
  assert(a !== log.testAddress);
  assert.equal(start(a,digest(a)).testHint,"none");
  log.clear();
  const last = log.markerReady;
  log.erase();
  const other = TraceLog.create(config);
  pending[5].finish();
  assert(await other.markerReady);
  pending[4].finish();
  assert.equal(await last,false);
  assert.equal(log.markerState,"off");
  assert(!log.testAddress && !log.events.length);
  assert(other.testAddress);
  assert.equal(pending.length,6);
});

test("literal-only watches retain the previous check and redirect guidance", () => {
  const log = TraceLog.create({...scope,test:true});
  const {start} = requests(log);
  const absent = TraceLog.explain(start("not-a-marker"),log.events);
  const present = TraceLog.explain(start(log.testAddress),log.events);
  assert.match(absent.data,/Changes to the address can hide it/);
  assert.match(present.advice,/The address may disappear on the next step/);
  assert.doesNotMatch(JSON.stringify([absent,present]),/SHA-256/);
});
