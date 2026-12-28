import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {installRepeatProbe} from "./stage12-probe.mjs";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";

const hash = text => createHash("sha256").update(text).digest("hex");
const once = (...values) => values.map(value => [value]);

test("the baseline has two unchanged passes, two changed passes and a reversal, and erases both markers", async () => {
  const trial = await RepeatTest.prepare(true);
  const a = trial.address(1), b = trial.address(3);
  assert.notEqual(a,b);
  assert.deepEqual([0,1,2,3,4,5,6].map(trial.address),["",a,a,b,b,a,""]);
  const check = value => trial.check("https://shop.test/?v=" + encodeURIComponent(value));
  assert.deepEqual([a,b,hash(a),hash(b)].map(check),["A","B","hA","hB"]);
  trial.erase();
  assert.deepEqual([1,2,3,4,5].map(trial.address),["","","","",""]);
  assert.equal(check(hash(a)), "skipped");
});

test("only five consistent whole matches establish a repeated pattern or a fixed value", () => {
  assert.equal(typeof RepeatTest.classifyBaseline, "function", "Missing controlled comparison");
  const assess = RepeatTest.classifyBaseline;
  assert.equal(assess(once("A","A","B","B","A")), "literal");
  assert.equal(assess(once("hA","hA","hB","hB","hA")), "sha256");
  assert.equal(assess(once("A","A","A","A","A")), "fixed");
  assert.equal(assess(once("hA","hA","hA","hA","hA")), "fixed");
  for (const passes of [
    once("A","B","A"),once("A","A","B","B"),once("A","A","B","B","A","A"),
    once("A","A","B","B","B"),once("A","A","B","A","A"),once("A","A","hB","hB","A"),
    once("A","A","none","none","A"),once("none","none","none","none","none"),
    once("mixed","A","B","B","A"),once("A","skipped","B","B","A"),
    [["A"],["A"],["B","B"],["B"],["A"]], [["A"],["A"],["B"],[],["A"]],
    [[],[],["B"],["B"],["A"]]
  ]) assert.equal(assess(passes), "inconclusive", JSON.stringify(passes));
});

test("changes while repeating A are separated from a change following B, unless coverage has gaps", () => {
  assert.equal(typeof RepeatTest.classifyBaseline, "function", "Missing baseline check");
  for (const passes of [
    [["A"],[],["B"],["B"],["A"]], [[],["A"],["B"],["B"],["A"]],
    [["A","A"],["A"],["B"],["B"],["A"]], once("A","hA","B","B","A"),
    once("none","A","B","B","A")
  ]) {
    assert.equal(RepeatTest.classifyBaseline(passes), "variable");
    assert.equal(RepeatTest.classifyBaseline(passes, true), "inconclusive");
  }
  assert.equal(RepeatTest.classifyBaseline(once("A","A","B","B","A"), true), "inconclusive");
});

async function exercise(t, run) {
  let clock = 1800000000000;
  t.mock.method(Date,"now",() => clock);
  const trial = await RepeatTest.prepare(true);
  const log = TraceLog.create({tabId:5,documentId:"current",browser:"Chrome",repeat:true});
  log.attachTrial(trial);
  let serial = 0;
  const request = (value, extra = {}) => ({
    tabId:5,frameId:0,documentId:"current",requestId:String(++serial),
    method:"GET",type:"xmlhttprequest",timeStamp:clock,
    url:"https://analytics.google.com/g/collect?q=" + encodeURIComponent(value),...extra
  });
  for (let pass=1; pass <= 5; pass++) {
    assert.equal(log.pass,pass);
    assert(!log.finished);
    assert.equal(log.currentAddress(),trial.address(pass));
    assert(log.beginPass());
    clock += 10;
    run(log,pass,log.currentAddress(),request);
    clock += 1000 * pass;
    assert.deepEqual(log.results(false),[]);
    assert(log.endPass());
    clock += 20;
  }
  assert(log.finished && !log.beginPass());
  assert.equal(log.currentAddress(),"");
  await log.routesReady;
  return {log,trial,request};
}

test("a stable and an intermittent destination keep independent counts, times and evidence",async t => {
  const {log, trial} = await exercise(t,(log,pass,address,request) => {
    log.network(request(address),"start");
    if (pass !== 2) log.network(request(address,{type:"image"}),"start");
  });
  const [steady,variable] = log.results(false);
  assert.equal(steady.classification,"literal");
  assert.deepEqual(steady.ids,[[1],[3],[4],[6],[8]]);
  assert.equal(variable.classification,"variable");
  assert.deepEqual(variable.ids,[[2],[],[5],[7],[9]]);
  assert.deepEqual(log.durations,[1010,2010,3010,4010,5010]);
  assert(log.results(true).every(group => group.classification === "inconclusive"));
  assert.doesNotMatch(JSON.stringify([log,steady,variable]), /@example|%40|te-[a-f0-9]{32}|[a-f0-9]{64}|[?]q=|testHint/);
  log.clear();
  assert.deepEqual(log.durations,[]);
  assert.equal(trial.address(1)+trial.address(3),"");
  assert.deepEqual(log.results(false),[]);
  assert(!log.finished && !log.beginPass());
});

test("a late request withdraws a five-pass hash finding and links back to its original pass",async t => {
  let delayed;
  const {log} = await exercise(t,(log,pass,address,request) => {
    log.network(request(hash(address)),"start");
    if (pass === 4) delayed = request(address);
  });
  assert.equal(log.results(false)[0].classification,"sha256");
  log.network(delayed,"start");
  assert.equal(log.timingReason,"late");
  assert(log.timingGap);
  assert.deepEqual(log.results(false)[0].ids,[[1],[2],[3],[4,6],[5]]);
  assert.equal(log.results(false)[0].classification,"inconclusive");
});

test("the test probe reports the attempted pass without reassigning queued or rejected starts", async t => {
  const original = TraceLog;
  const probe = installRepeatProbe();
  t.after(() => probe.restore());
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const log = TraceLog.create({tabId:5,documentId:"current",browser:"Chrome",repeat:true});
  const send = timeStamp => log.network({tabId:5,frameId:0,documentId:"current",requestId:"request",
    method:"GET",type:"image",timeStamp,url:"https://shop.test/"}, "start");
  for (const reason of ["late", "future"]) {
    log.attachTrial(await RepeatTest.prepare(true));
    assert.equal(probe.gap(), null);
    probe.begin();
    assert(log.beginPass());
    const earlier = now + 50;
    now += 100;
    assert(log.endPass());
    now += 100;
    probe.begin();
    assert(log.beginPass());
    now += 50;
    send(reason === "late" ? earlier : now + 1);
    const id = log.events.at(-1).id;
    assert.equal(log.observation(id)?.pass, reason === "late" ? 1 : undefined);
    now += 50;
    assert(log.endPass());
    now += 100;
    probe.begin();
    assert(log.beginPass());
    send(NaN);
    assert.deepEqual(probe.gap(), {pass:2, reason});
    log.clear();
    assert.equal(probe.gap(), null);
  }
  probe.restore();
  assert.equal(TraceLog, original);
});

async function repeatWatch(probe, baseline = false) {
  const log = TraceLog.create({tabId:5,documentId:"current",browser:"Chrome",repeat:true});
  log.attachTrial(await RepeatTest.prepare(baseline));
  probe?.begin();
  assert(log.beginPass());
  let serial = 0;
  const send = (timeStamp, extra = {}) => log.network({tabId:5,frameId:0,documentId:"current",
    requestId:String(++serial),method:"GET",type:"xmlhttprequest",timeStamp,
    url:"https://shop.test/?private=" + encodeURIComponent(log.currentAddress()),...extra}, "start");
  return {log, send};
}

test("a repeat diagnostic keeps only labels and records clock identity before restoration", async t => {
  const probe = installRepeatProbe();
  t.after(() => probe.restore());
  assert.equal(probe.diagnostic(), null);
  const {log, send} = await repeatWatch(probe);
  const original = Date.now;
  const start = Date.now() + 60000;
  assert(!send(start, {frameId:1}));
  assert.equal(probe.diagnostic(), null);
  assert(send(start));
  assert.equal(log.observation(1), undefined);
  assert.deepEqual(probe.gap(), {pass:1, reason:"future"});
  assert.equal(probe.diagnostic().lead, "over20ms");
  assert.equal(probe.diagnostic().wall, "original");
  log.clear();
  assert.equal(probe.diagnostic(), null);
  log.attachTrial(await RepeatTest.prepare(true));
  probe.begin();
  assert(log.beginPass());
  try {
    Date.now = () => original() - 5000;
    assert(send(original()));
  } finally { Date.now = original; }
  const diagnostic = probe.diagnostic();
  assert.equal(diagnostic.wall, "replaced");
  assert.equal(diagnostic.lead, "over20ms");
  assert.deepEqual(Object.keys(diagnostic).sort(), ["lead","monotonic","wall"]);
  assert.doesNotMatch(JSON.stringify([probe.gap(), diagnostic]), /private|shop|example|[0-9]{3}|te-/);
  log.erase();
  assert.equal(probe.diagnostic(), null);
  probe.restore();
  assert.equal(probe.diagnostic(), null);
});

test("the repeat probe buckets the first lead using the exact receipt reading without extra wall samples", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now++);
  const plain = await repeatWatch();
  now = 1200;
  plain.send(1201.9);
  const after = now;
  const original = performance;
  t.after(() => { globalThis.performance = original; });
  const probe = installRepeatProbe();
  t.after(() => probe.restore());
  for (const [lead, bucket, elapsed, order] of [
    [1,"1ms",199.9,"before-receipt"], [2,"2-5ms",200.9,"at-receipt"],
    [5,"2-5ms",201.9,"between"], [6,"6-20ms",206.9,"at-start"],
    [20,"6-20ms",221,"after-start"], [21,"over20ms",NaN,"unavailable"],
    [5000,"over20ms",null,"unavailable"]
  ]) {
    now = 1000;
    const {log, send} = await repeatWatch(probe);
    const samples = [];
    globalThis.performance = {timeOrigin:1000, now() {
      samples.push(log.timingReason);
      if (elapsed === null) throw Error("private clock information");
      return elapsed;
    }};
    now = 1100;
    send(1100.99);
    assert.equal(log.observation(1).pass, 1);
    assert.equal(probe.diagnostic(), null);
    now = 1200;
    send(1200.9 + lead);
    assert.equal(now, after);
    assert.equal(log.observation(2), undefined);
    send(50000);
    assert.deepEqual(samples, ["future"]);
    assert.deepEqual(probe.diagnostic(), {lead:bucket, wall:"original", monotonic:order});
    assert.deepEqual(probe.gap(), {pass:1, reason:"future"});
    globalThis.performance = original;
  }
});

test("a later future start adds a diagnostic without overwriting the first repeat gap", async t => {
  const probe = installRepeatProbe();
  t.after(() => probe.restore());
  const first = await repeatWatch(probe, true);
  first.send(NaN);
  assert.equal(probe.diagnostic(), null);
  first.send(Date.now() + 60000);
  assert.deepEqual(probe.gap(), {pass:1, reason:"invalid"});
  assert.equal(probe.diagnostic().lead, "over20ms");
  const next = await repeatWatch(probe);
  assert.equal(probe.diagnostic(), null);
  next.send(Date.now() + 60000);
  probe.restore();
  assert.equal(probe.diagnostic(), null);
});

test("a missing document cannot masquerade as baseline variation",async t => {
  const {log} = await exercise(t,(log,pass,address,request) => {
    log.network(request(address,pass === 2 ? {documentId:undefined} : {}),"start");
  });
  assert(log.missingId);
  assert.equal(log.results(false)[0].classification,"inconclusive");
});
