import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/action-check.js";
import "../extension/trace-log.js";
import { installActionProbe } from "./stage12-probe.mjs";

const request = (id, fields = {}) => ({
  id, kind:"request", host:"shop.test", method:"GET", type:"image", outcome:"completed", ...fields
});

function classify(...periods) {
  const events = [];
  const ids = periods.map(period => period.map(fields => events.push(request(events.length + 1, fields))));
  const result = ActionCheck.compare(events, ids, null);
  assert.equal(result.gap, null);
  assert.equal(result.groups.length, 1);
  assert.deepEqual(result.groups[0].ids, ids);
  return result.groups[0].kind;
}

const classifyCounts = (...counts) => classify(...counts.map(n => Array(n).fill({})));
const classifyOutcomes = (...values) => classify(...values.map(outcome => [{outcome}]));

test("one-action advice points to the quiet periods for background activity", () => {
  const event = request(1);
  const {advice} = TraceLog.explain(event, [event], true);
  assert.match(advice, /Quiet 1 and Quiet 2 for background activity/);
  assert.doesNotMatch(advice, /without the action/);
  assert.match(TraceLog.explain(event, [event]).advice, /Repeat the comparison without the action/);
});

test("quiet variation takes precedence over apparent changes in the action period", () => {
  assert.equal(classifyCounts(0, 0, 1), "actionOnly");
  assert.equal(classifyCounts(0, 1, 2), "varied");
  assert.equal(classifyCounts(1, 1, 0), "quietOnly");
  assert.equal(classifyCounts(1, 1, 3), "count");
  assert.equal(classifyCounts(1, 1, 1), "same");
  assert.equal(classifyOutcomes("completed", "completed", "failed"), "outcome");
  assert.equal(classifyOutcomes("failed", "completed", "completed"), "varied");
});

test("only assigned starts contribute, grouped by exact host, method and type", () => {
  const events = [
    request(1, {host:"outside.test"}),
    request(2, {host:"static.shop.test"}),
    request(3, {method:"POST"}),
    request(4, {type:"script"}),
    request(5, {endpoint:"shop", _request:"browser-id"}),
    request(6)
  ];
  assert.deepEqual(ActionCheck.compare(events, [[],[],[]], null), {gap:null, hostCount:0, groups:[]});
  assert.deepEqual(ActionCheck.compare(events, [[],[],[2,3,4,5,6]], null), {
    gap:null, hostCount:2, groups:[
      {host:"shop.test", method:"GET", type:"image", ids:[[],[],[5,6]], kind:"actionOnly"},
      {host:"shop.test", method:"GET", type:"script", ids:[[],[],[4]], kind:"actionOnly"},
      {host:"shop.test", method:"POST", type:"image", ids:[[],[],[3]], kind:"actionOnly"},
      {host:"static.shop.test", method:"GET", type:"image", ids:[[],[],[2]], kind:"actionOnly"}
    ]
  });
});

test("lost, ambiguous or non-request evidence withdraws every finding and link", () => {
  const events = [request(1), request(2, {type:"script"})];
  for (const [rows, periods] of [
    [events, [[], [], [1,2,3]]],
    [events, [[1], [], [1,2]]],
    [events, [[], [], [1,2,2]]],
    [events, [[], [], [1,"2"]]],
    [events, [[], [1,2]]],
    [[...events, request(2)], [[], [], [1,2]]],
    [[request(1), {id:2, kind:"read"}], [[], [], [1,2]]]
  ]) {
    assert.deepEqual(ActionCheck.compare(rows, periods, null), {gap:"rows", hostCount:0, groups:[]});
  }
  assert.equal(ActionCheck.compare(events, [[],[],[3]], "identity").gap, "identity");
});

test("unsupported destinations and pending responses affect only their own pattern", () => {
  const events = [
    request(1, {host:"empty..test"}),
    request(2, {host:"unknown.test", method:"OTHER"}),
    request(3, {outcome:"unconfirmed"}),
    request(4, {type:"script"})
  ];
  const periods = [[],[3],[1,2,4]];
  const result = ActionCheck.compare(events, periods, null);
  assert.equal(result.gap, null);
  assert.equal(result.hostCount, 1);
  assert.deepEqual(result.groups.map(g => [g.kind, g.ids.flat()]), [
    ["actionOnly",[4]], ["pending",[3]], ["inconclusive",[1]], ["inconclusive",[2]]
  ]);
  const incomplete = ActionCheck.compare(events, periods, "identity");
  assert.equal(incomplete.gap, "identity");
  assert.equal(incomplete.groups.length, 4);
  assert(incomplete.groups.every(g => g.kind === "inconclusive"));
  events[2].outcome = "completed";
  assert.equal(ActionCheck.compare(events, periods, null).groups[1].kind, "varied");
});

test("outcome comparisons include status and cache, and preserve multiplicity across endpoints", () => {
  const ok = {status:200}, error = {status:404};
  const redirect = {outcome:"redirected", status:302};
  assert.equal(classify([ok], [ok], [error]), "outcome");
  assert.equal(classify([ok], [error], [error]), "varied");
  assert.equal(classify([redirect], [redirect], [{...redirect, fromCache:true}]), "outcome");
  assert.equal(classify([ok,error], [error,ok], [ok,error]), "same");
  assert.equal(classify([ok,error,ok], [error,ok,ok], [error,ok,error]), "outcome");
  assert.equal(classify([{endpoint:"alpha"}], [{endpoint:"beta"}], [{}]), "same");
});

test("findings sort by evidence and each contributing ID appears exactly once", () => {
  const events = [], periods = [[],[],[]];
  function pattern(host, counts, fields = {}) {
    counts.forEach((n, index) => {
      for (let i = 0; i < n; i++) {
        const id = events.length + 1;
        events.push(request(id, {host, ...(index === 2 && fields)}));
        periods[index].push(id);
      }
    });
  }
  pattern("a.test", [1,1,1]);
  pattern("b..test", [0,0,1]);
  pattern("c.test", [0,0,1], {outcome:"unconfirmed"});
  pattern("d.test", [0,1,2]);
  pattern("e.test", [1,1,0]);
  pattern("f.test", [1,1,1], {outcome:"failed"});
  pattern("g.test", [1,1,3], {outcome:"failed"});
  pattern("h.test", [0,0,1]);
  const {groups} = ActionCheck.compare(events, periods, null);
  assert.deepEqual(groups.map(g => g.kind),
    ["actionOnly","count","outcome","quietOnly","varied","pending","inconclusive","same"]);
  for (const [index, ids] of periods.entries()) {
    assert.deepEqual(groups.flatMap(g => g.ids[index]).sort((a,b) => a-b), ids);
  }
});

function period(check, start, during = () => {}) {
  assert(check.begin(start, start - 100));
  during();
  assert(check.end(start + 10000, start + 9900));
}

test("an unloaded Trace page cannot silently accept a test probe", t => {
  const original = ActionCheck;
  t.after(() => { globalThis.ActionCheck = original; });
  delete globalThis.ActionCheck;
  assert.throws(installActionProbe, /not loaded/);
  assert.equal(globalThis.ActionCheck, undefined);
});

test("future start never enters a clean period and the test probe preserves withdrawal", t => {
  const original = ActionCheck;
  const probe = installActionProbe();
  t.after(() => probe.restore());
  const rows = [request(1)];
  function freshComparison() {
    const check = ActionCheck.create(10000);
    probe.begin();
    period(check, 1000);
    period(check, 12000);
    period(check, 23000, () => check.observe(1, 23100.9, 23100));
    assert.equal(check.periodOf(1), 2);
    assert.equal(check.result(rows).groups[0].kind, "actionOnly");
    assert.equal(probe.finish(), null);
    return check;
  }
  const first = freshComparison();
  probe.begin();
  first.observe(2, 33101, 33100);
  assert.equal(probe.finish(), "1ms");
  assert.equal(first.periodOf(2), undefined);
  assert.equal(first.result(rows).gap, "future");
  assert.equal(first.result(rows).groups[0].kind, "inconclusive");
  freshComparison();
  probe.restore();
  assert.equal(ActionCheck, original);
});

test("the test probe reports only the first positive whole-millisecond lead per period", t => {
  const probe = installActionProbe();
  t.after(() => probe.restore());
  for (const [lead, bucket] of [[1,"1ms"],[2,"2-5ms"],[5,"2-5ms"],[6,"6-20ms"],
    [20,"6-20ms"],[21,"over20ms"],[500,"over20ms"]]) {
    const check = ActionCheck.create(10000);
    probe.begin();
    period(check, 1000, () => {
      check.observe(1, 1199, 1200);
      check.observe(2, 1200.95 + lead, 1200);
      check.observe(3, lead === 1 ? 1800 : 1201, 1200);
    });
    assert.equal(check.periodOf(1), 0);
    assert.equal(check.periodOf(2), undefined);
    assert.equal(check.gap, "future");
    assert.equal(probe.finish(), bucket);
  }
  const invalid = ActionCheck.create(10000);
  probe.begin();
  period(invalid, 1000, () => invalid.observe(1, Infinity, 1200));
  assert.equal(invalid.gap, "invalid");
  assert.equal(probe.finish(), null);
});

test("the first future start gets only a clock comparison, never a corrected time", t => {
  const probe = installActionProbe();
  t.after(() => probe.restore());
  const original = performance;
  t.after(() => { globalThis.performance = original; });
  const check = ActionCheck.create(10000);
  for (const [elapsed, comparison] of [
    [199.75,"before-receipt"], [200.5,"at-receipt"], [201,"between"],
    [202.25,"at-start"], [203,"after-start"], [NaN,"unavailable"]
  ]) {
    check.erase();
    assert(check.begin(1000, 0));
    globalThis.performance = {timeOrigin:1000, now:() => elapsed};
    probe.begin();
    check.observe(1, 1200.9, 1200);
    check.observe(2, 1202.9, 1200);
    check.observe(3, 1399, 1200);
    assert.equal(check.gap, "future");
    assert.equal(check.periodOf(2), undefined);
    assert.equal(probe.finish(), "2-5ms");
    assert.deepEqual(probe.clocks, {wall:"original", monotonic:comparison});
  }
  probe.begin();
  check.observe(4, 1200, 1200);
  assert.equal(probe.finish(), null);
  assert.equal(probe.clocks, null);
});

test("a broken diagnostic clock cannot mask the one-tick rejection", t => {
  const checkProbe = installActionProbe();
  t.after(() => checkProbe.restore());
  const check = ActionCheck.create(10000);
  const original = performance;
  t.after(() => { globalThis.performance = original; });
  const sampled = [];
  globalThis.performance = {timeOrigin:1000, now() {
    sampled.push(check.gap);
    throw Error("private diagnostic");
  }};
  checkProbe.begin();
  period(check, 1000, () => {
    check.observe(1, 1200.9, 1200);
    check.observe(2, 1201, 1200);
    check.observe(3, 1202, 1200);
  });
  assert.deepEqual(sampled, ["future"]);
  assert.equal(checkProbe.finish(), "1ms");
  assert.deepEqual(checkProbe.clocks, {wall:"original", monotonic:"unavailable"});
  assert.equal(check.gap, "future");
});

test("an injected clock is identified at observation even after restoration", t => {
  const probe = installActionProbe();
  t.after(() => probe.restore());
  const {check, send} = watch(t);
  probe.begin();
  period(check, 1000, () => assert(send(1500, {timeStamp:1501})));
  assert.equal(probe.originalClock, false);
  t.mock.restoreAll();
  assert.equal(probe.originalClock, true);
  assert.equal(probe.finish(), "1ms");
  assert.deepEqual(probe.clocks, {wall:"replaced", monotonic:"after-start"});
  assert.equal(check.gap, "future");
  probe.restore();
  assert.equal(probe.clocks, null);
});

test("one duration, three separate starts and no overlapping periods", () => {
  for (const duration of [0, 5000, "10000", NaN]) {
    assert.throws(() => ActionCheck.create(duration), RangeError);
  }
  const check = ActionCheck.create(30000);
  assert.equal(check.end(1000, 0), false);
  for (const start of [1000, 32000, 63000]) {
    assert.equal(check.result([]), null);
    assert(check.begin(start, start - 1000));
    assert(check.open);
    assert.equal(check.begin(start + 1, start - 999), false);
    assert(check.end(start + 30000, start + 29000));
    assert(!check.open);
  }
  assert.equal(check.closed, 3);
  assert.equal(check.begin(95000, 94000), false);
  assert.deepEqual(check.result([]), {gap:null, hostCount:0, groups:[]});
});

test("early, overrun, diverging or reversed clocks abort without a partial comparison", () => {
  for (const [epoch, monotonic, reason] of [
    [10999, 9999, "timer"], [11000, 9000, "timer"], [12001, 11001, "timer"],
    [11500, 11001, "timer"], [11000, 8999, "clock"],
    [999, 10000, "clock"], [11000, -1, "clock"], [Infinity, 10000, "clock"]
  ]) {
    const check = ActionCheck.create(10000);
    assert(check.begin(1000, 0));
    assert(!check.end(epoch, monotonic));
    assert(check.aborted && !check.open);
    assert(!check.begin(22000, 21000));
    assert.deepEqual(check.result([]), {gap:reason, hostCount:0, groups:[]});
  }
  const check = ActionCheck.create(10000);
  period(check, 1000);
  assert(!check.begin(10999, 12000));
  assert.equal(check.gap, "clock");
  check.erase();
  assert(check.begin(1000, 0));
  check.observe(1, 1200, 10500);
  check.observe(2, 1300, 10499);
  assert.equal(check.gap, "clock");
  assert(!check.end(11000, 10000));
});

test("ambiguous browser starts never acquire membership and the first gap survives interruption", () => {
  for (const [time, reason] of [[NaN,"invalid"], [Infinity,"invalid"], [11001,"future"],
    [1000.9,"boundary"], [11000.4,"boundary"]]) {
    const check = ActionCheck.create(10000);
    assert(check.begin(1000, 0));
    check.observe(1, time, 11000);
    assert.equal(check.periodOf(1), undefined);
    assert.equal(check.gap, reason);
    assert.equal(check.result([]), null);
    check.invalidate("focus");
    assert(check.aborted && !check.open);
    assert.equal(check.result([]).gap, reason);
  }
});

test("the deadline stays fixed when a timer is late and starts retain millisecond precision", () => {
  const check = ActionCheck.create(10000);
  assert(check.begin(1000, 0));
  check.observe(1, 1050.7, 1050);
  check.observe(2, 11001, 11002);
  assert(check.end(12000, 11000));
  assert.equal(check.periodOf(1), 0);
  assert.equal(check.periodOf(2), undefined);
  assert.equal(check.gap, null);
  period(check, 13000, () => check.observe(3, 10999, 13100));
  assert.equal(check.periodOf(3), 0);
  assert.equal(check.gap, "late");
  check.erase();
  assert(check.begin(1000, 0));
  check.observe(4, 10999, 11001);
  assert(check.end(11002, 10002));
  assert.equal(check.periodOf(4), 0);
  assert.equal(check.gap, "late");
});

function watch(t, documentId = "private-document") {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const check = ActionCheck.create(10000);
  const log = TraceLog.create({tabId:5, documentId, browser:"Chrome", action:check,
    email:true, canvas:true, audio:true, query:true, test:true});
  function send(time, fields = {}, phase = "start") {
    now = time;
    return log.network({tabId:5, frameId:0, documentId, requestId:"private-request",
      method:"GET", type:"image", timeStamp:time,
      url:"https://shop.test/private-path?secret=person@example.test", ...fields}, phase);
  }
  return {check, log, send, result:() => check.result(log.events)};
}

test("the action probe reports a one-tick lead using the original observation clock", t => {
  const probe = installActionProbe();
  t.after(() => probe.restore());
  const {check, send, result} = watch(t);
  probe.begin();
  period(check, 1000, () => {
    assert(send(1500, {timeStamp:1500.999}));
    assert.equal(check.periodOf(1), 0);
    assert.equal(check.gap, null);
    assert(send(1500, {timeStamp:1501.000, requestId:"future"}));
    assert.equal(check.periodOf(2), undefined);
    assert.equal(check.gap, "future");
  });
  assert.equal(probe.finish(), "1ms");
  period(check, 12000);
  period(check, 23000);
  assert.equal(result().groups[0].kind, "inconclusive");
});

test("one tick still withdraws both findings", t => {
  const probe = installActionProbe();
  t.after(() => probe.restore());
  const {check, send, result} = watch(t);
  period(check, 1000);
  period(check, 12000);
  probe.begin();
  period(check, 23000, () => {
    assert(send(23100, {requestId:"a", timeStamp:23100.999}));
    assert(send(23101, {requestId:"a", statusCode:200}, "complete"));
    assert(send(23102, {requestId:"b", type:"xmlhttprequest"}));
    assert(send(23103, {requestId:"b", type:"xmlhttprequest", statusCode:200}, "complete"));
  });
  assert.equal(probe.finish(), null);
  const kinds = () => result().groups.map(group => group.kind);
  assert.deepEqual(kinds(), ["actionOnly", "actionOnly"]);
  probe.begin();
  assert(send(34000, {requestId:"future", timeStamp:34001}));
  assert.equal(probe.finish(), "1ms");
  assert.equal(check.periodOf(3), undefined);
  assert.equal(result().gap, "future");
  assert.deepEqual(kinds(), ["inconclusive", "inconclusive"]);
  probe.restore();
  probe.begin();
  assert(send(34002, {requestId:"later", timeStamp:34003}));
  assert.equal(probe.finish(), null);
});

test("starts stay in their original period across a late response and an intermission", t => {
  const {check, log, send, result} = watch(t);
  period(check, 1000, () => assert(send(1100)));
  assert(send(11500, {requestId:"between"}));
  period(check, 12000);
  period(check, 22500, () => assert(send(23000, {statusCode:200}, "complete")));
  assert.equal(check.periodOf(2), undefined);
  assert.equal(log.events[0].outcome, "completed");
  assert.deepEqual(result().groups[0].ids, [[1],[],[]]);
  assert.equal(result().groups[0].kind, "varied");
  assert.equal(result().gap, null);
  assert.doesNotMatch(JSON.stringify(result()), /private|secret|person|1100|23000|22500/);
});

test("redirect steps and late outcomes update the verdict, queued starts withdraw it", t => {
  const {check, send, result} = watch(t);
  period(check, 1000);
  period(check, 12000);
  period(check, 23000, () => {
    assert(send(23100));
    assert(send(23200, {statusCode:302, redirectUrl:"https://shop.test/next"}, "redirect"));
    assert(send(23300, {url:"https://shop.test/next"}));
  });
  assert.equal(result().groups[0].kind, "pending");
  assert(send(34000, {url:"https://shop.test/next"}, "complete"));
  assert.equal(result().groups[0].kind, "actionOnly");
  assert.deepEqual(result().groups[0].ids, [[],[],[1,2]]);
  assert(send(35000, {timeStamp:12100}));
  assert.equal(result().gap, "late");
  assert.equal(result().groups[0].kind, "inconclusive");
  assert.deepEqual(result().groups[0].ids, [[],[3],[1,2]]);
  assert.doesNotMatch(JSON.stringify(result()), /private|secret|person|12100|35000/);
});

test("action mode excludes the marker, repeat tests, query checks, page signals and unrelated traffic", t => {
  const {check, log, send} = watch(t);
  assert.throws(() => TraceLog.create({action:check, repeat:true}), TypeError);
  assert.equal(log.testAddress, "");
  assert(!log.mark());
  for (const api of ["toDataURL", "getChannelData", "email", "fetch"]) assert(!log.signal({api, script:""}));
  period(check, 1000, () => {
    for (const fields of [{tabId:6}, {frameId:1}, {incognito:true}, {type:"main_frame"}, {documentId:"other"}]) {
      assert(!send(1200, {documentId:undefined, ...fields}));
    }
    assert.equal(check.gap, null);
    assert(send(1300));
    assert(!send(1400, {documentId:undefined}));
  });
  assert.equal(log.events.length, 1);
  assert(!("queryHint" in log.events[0] || "testHint" in log.events[0]));
  assert.equal(check.gap, "document");
  log.clear();
  assert.equal(check.gap, null);
});

test("a watch without identity remains inspectable and inconclusive even after Clear", t => {
  const {check, log, send, result} = watch(t, null);
  assert.equal(check.gap, "document");
  log.clear();
  period(check, 1000, () => assert(send(1100)));
  period(check, 12000);
  period(check, 23000);
  assert.equal(result().gap, "document");
  assert.deepEqual(result().groups[0].ids, [[1],[],[]]);
  assert.equal(result().groups[0].kind, "inconclusive");
  log.erase();
  assert.equal(check.gap, null);
  assert.equal(check.periodOf(1), undefined);
  assert.equal(result(), null);
});

test("the 201st row removes every count link until a fresh check", t => {
  const {check, log, send, result} = watch(t);
  period(check, 1000, () => {
    for (let i = 0; i < 200; i++) assert(send(1100+i));
  });
  period(check, 12000);
  period(check, 23000);
  assert.equal(result().groups[0].ids[0].length, 200);
  assert(send(34000));
  assert.equal(log.events.length, 200);
  assert.deepEqual(result(), {gap:"rows", hostCount:0, groups:[]});
  assert.equal(check.periodOf(2), undefined);
  log.clear();
  assert.equal(check.closed, 0);
  assert.equal(result(), null);
  period(check, 35000);
  period(check, 46000);
  period(check, 57000, () => assert(send(57100)));
  assert.equal(result().gap, null);
  assert.deepEqual(result().groups[0].ids, [[],[],[202]]);
});

test("first warning survives eviction but all findings disappear", async t => {
  for (const expected of ["future", "rows"]) {
    await t.test(expected, t => {
      const {check, log, send, result} = watch(t);
      period(check, 1000);
      period(check, 12000);
      period(check, 23000, () => assert(send(23100)));
      assert(send(23200, {statusCode:200}, "complete"));
      assert.equal(result().groups[0].kind, "actionOnly");
      assert(send(34000, expected === "future" ? {timeStamp:34001} : {}));
      for (let i = 1; i < 199; i++) assert(send(34000 + i));
      assert.deepEqual([log.events.length, log.dropped], [200, 0]);
      assert.equal(result().gap, expected === "future" ? "future" : null);
      assert.deepEqual(result().groups[0].ids, [[],[],[1]]);
      assert(send(34199));
      assert.deepEqual([log.events.length, log.dropped], [200, 1]);
      assert.deepEqual(result(), {gap:expected, hostCount:0, groups:[]});
      assert.equal(check.periodOf(1), undefined);
    });
  }
});
