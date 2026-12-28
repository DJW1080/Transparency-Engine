import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import vm from "node:vm";
import watchDestinations from "./stage18-review.js";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";
import "../extension/trace-review.js";

const scope = {tabId:4, documentId:"watch", browser:"Chrome"};
const checks = {...scope, email:true, test:true, hashTest:true, query:true};
const digest = value => createHash("sha256").update(value).digest("hex");

test("the installed storage audit rejects comparison boundaries and durations in either store", async () => {
  const audit = (area, data) => vm.runInNewContext(
    `(${watchDestinations})({task:"audit", secrets:[]})`, {
      document:{querySelector:() => null, querySelectorAll:() => [], documentElement:{outerHTML:""}},
      location:{href:""}, performance:{getEntriesByType:() => []},
      browser:{storage:{local:{get:() => ({})}, session:{get:() => ({})}, [area]:{get:() => data}}}
    });
  for (const area of ["local", "session"]) {
    assert.equal(await audit(area, {settings:{mode:"standard"}}), true);
    for (const key of ["markId", "throughId", "beforeMs", "afterMs"]) {
      await assert.rejects(audit(area, {nested:[{[key]:123}]}), {message:"Stage 18: private data in storage"});
    }
  }
});

function start(log, url, extra) {
  const request = {...scope, frameId:0, type:"image", method:"GET", url,
    requestId:"browser-private-" + log.events.length, ...extra};
  assert(log.network(request, "start"));
  return request;
}

function compare(log) {
  assert(log.finishComparison());
  const result = TraceReview.compared(log.events, log.comparison);
  assert.equal(result.state, "ok");
  return result.groups;
}

test("equal counts preserve different forms", async () => {
  const log = TraceLog.create(checks);
  assert(await log.markerReady);
  const address = log.testAddress, hash = digest(address);
  function redirect(path, value) {
    const query = "/private-" + path + "?privatekey=";
    const first = start(log, "http://localhost" + query + address);
    assert(log.network({...first, statusCode:307}, "redirect"));
    const next = start(log, "http://127.0.0.1" + query + value, {requestId:first.requestId});
    assert(log.network({...next, statusCode:200}, "complete"));
  }
  redirect("keep", address);
  assert(log.mark());
  redirect("replace", hash);
  assert(log.signal({api:"email", script:"private-script.test"}));
  assert(log.finishComparison());
  start(log, "http://127.0.0.1/private-late");
  assert.deepEqual([log.comparison.markId, log.comparison.throughId], [3, 5]);
  const result = TraceReview.compared(log.events, log.comparison);
  const output = JSON.stringify([log.comparison, result]);
  for (const secret of [address, encodeURIComponent(address), hash, "private-", "privatekey", "http://"]) {
    assert.equal(output.includes(secret), false);
  }
  assert.equal(result.state, "ok");
  assert.deepEqual(result.groups.map(g => [g.firstId, g.host]), [[1, "localhost"], [2, "127.0.0.1"]]);
  const [source, receiver] = result.groups;
  assert.deepEqual([source.before.ids, source.after.ids], [[1], [3]]);
  assert.deepEqual([source.before.test.exact, source.after.test.exact], [1, 1]);
  assert.deepEqual([receiver.before.ids, receiver.after.ids], [[2], [4]]);
  assert.deepEqual([receiver.before.test.exact, receiver.after.test.sha256], [1, 1]);
  assert.deepEqual([receiver.before.query.possibleEmail, receiver.after.query.none], [1, 1]);
});

test("both counts once", async () => {
  const log = TraceLog.create(checks);
  assert(await log.markerReady);
  const address = log.testAddress, hash = digest(address);
  assert(log.mark());
  const pending = start(log, "https://media.test/?v=" + [address, hash, address, hash].join("&v="));
  const side = compare(log)[0].after;
  assert.equal(JSON.stringify([log.comparison, side]).includes(pending.requestId), false);
  assert.deepEqual([side.ids.length, side.test.both, side.query.possibleEmail], [1, 1, 1]);
  assert.equal(Object.values(side.test).reduce((a, b) => a + b, 0), 1);
  assert.equal(Object.values(side.query).reduce((a, b) => a + b, 0), 1);
});

test("cutoff survives a tie and late start", t => {
  t.mock.method(Date, "now", () => 1000);
  const log = TraceLog.create(scope);
  const first = start(log, "https://media.test/one");
  assert(log.mark());
  assert(log.network({...first, statusCode:307}, "redirect"));
  const second = start(log, "https://media.test/two", {requestId:first.requestId});
  const [group] = compare(log);
  assert.deepEqual([group.before.ids, group.after.ids], [[1], [2]]);
  assert.deepEqual([group.before.test.off, group.after.query.off], [1, 1]);
  assert.equal(log.events[0].chain, log.events[1].chain);
  assert(log.network({...second, statusCode:200, fromCache:true}, "complete"));
  start(log, "https://media.test/three", {timeStamp:900});
  assert.deepEqual(TraceReview.compared(log.events, log.comparison), {state:"ok", groups:[group], reports:[]});
});

test("empty watch after Clear", () => {
  const log = TraceLog.create(scope);
  start(log, "https://media.test");
  log.clear();
  assert(log.mark());
  assert.deepEqual(compare(log), []);
  assert.deepEqual([log.comparison.markId, log.comparison.throughId], [2, 0]);
  start(log, "https://media.test");
  assert.deepEqual(TraceReview.compared(log.events, log.comparison), {state:"ok", groups:[], reports:[]});
  log.resetComparison();
  assert(log.mark());
  assert.deepEqual(compare(log)[0].before.ids, [2]);
});

test("unrecognised hosts stay separate", () => {
  const log = TraceLog.create(scope);
  start(log, "https://bad..test/one");
  assert(log.mark());
  start(log, "https://bad..test/two");
  const groups = compare(log);
  assert.deepEqual(groups.map(g => [g.firstId, g.host, g.before.ids, g.after.ids]), [
    [2, null, [], [2]], [1, null, [1], []]
  ]);
  const merged = {...log.comparison.rows[0], after:[2]};
  assert.deepEqual(TraceReview.compared(log.events, {...log.comparison, rows:[merged]}), {state:"missing"});
});

test("same host different method and type", () => {
  const log = TraceLog.create(scope);
  assert(log.mark());
  start(log, "http://media.test:8000/one");
  start(log, "https://media.test/two", {method:"POST"});
  start(log, "https://media.test/three", {type:"xmlhttprequest"});
  start(log, "https://MEDIA.test:4000/four");
  start(log, "https://sub.media.test");
  const groups = compare(log);
  assert.deepEqual(groups.map(g => [g.host, g.method, g.type, g.after.ids]), [
    ["media.test", "GET", "image", [1, 4]],
    ["media.test", "POST", "image", [2]],
    ["media.test", "GET", "xmlhttprequest", [3]],
    ["sub.media.test", "GET", "image", [5]]
  ]);
  groups[0].after.ids.pop();
  groups[0].after.test.off = 0;
  const again = TraceReview.compared(log.events, log.comparison).groups[0];
  assert.deepEqual(again.after.ids, [1, 4]);
  assert.equal(again.after.test.off, 2);
});

test("checked negatives, skipped URLs and checks awaiting preparation remain distinct", async () => {
  const log = TraceLog.create(checks);
  start(log, "https://media.test/?q=some@example.invalid");
  assert(await log.markerReady);
  start(log, "https://media.test/".padEnd(8193, "x"));
  const last = start(log, "https://media.test/?q=unrelated");
  assert(log.network(last, "error"));
  assert(log.mark());
  const [group] = compare(log);
  assert.deepEqual(group.before, {
    ids:[1, 2, 3],
    test:{exact:0, sha256:0, both:0, none:1, skipped:1, unchecked:1, off:0},
    query:{possibleEmail:1, none:1, skipped:1, off:0}
  });
  assert.deepEqual(group.after, {
    ids:[],
    test:{exact:0, sha256:0, both:0, none:0, skipped:0, unchecked:0, off:0},
    query:{possibleEmail:0, none:0, skipped:0, off:0}
  });
});

test("sort by a test match on either side, then signed increase and first ID", async () => {
  const log = TraceLog.create(checks);
  assert(await log.markerReady);
  const hash = digest(log.testAddress);
  start(log, "https://before.test/?q=" + log.testAddress);
  start(log, "https://before.test");
  start(log, "https://silent.test");
  assert(log.mark());
  start(log, "https://busy.test/?q=some@example.invalid");
  start(log, "https://busy.test");
  start(log, "https://hash.test/?q=" + hash);
  start(log, "https://both.test/?q=" + log.testAddress + "&q=" + hash);
  start(log, "https://before.test");
  assert.deepEqual(compare(log).map(g => g.firstId), [6, 7, 1, 4, 3]);
});

test("refuse corrupt references", () => {
  const log = TraceLog.create({...scope, email:true});
  start(log, "https://media.test");
  start(log, "https://media.test");
  assert(log.mark());
  start(log, "https://media.test");
  assert(log.signal({api:"fetch", script:""}));
  assert(log.finishComparison());
  start(log, "https://media.test");
  const {events, comparison} = log;
  const [first, second, third] = events;
  const [group] = comparison.rows;
  assert.equal(TraceReview.compared(events, comparison).state, "ok");
  for (const invalid of [
    null, events.slice(1), events.slice(0, 3), [first, ...events], [null, ...events],
    [second, first, ...events.slice(2)], [first, second, {...third, kind:"read"}, ...events.slice(3)],
    [...events, {...first, id:5}], [...events, {...first, id:6.5}]
  ]) assert.deepEqual(TraceReview.compared(invalid, comparison), {state:"missing"});
  for (const patch of [
    {rows:null}, {rows:[]}, {rows:[group, null]}, {rows:[group, group]},
    {rows:[{...group, before:[1]}, {...group, before:[2], after:[]}]},
    {markId:0}, {markId:"3"}, {markId:2}, {markId:4}, {markId:6},
    {throughId:0}, {throughId:2}, {throughId:"4"}, {throughId:6}
  ]) assert.deepEqual(TraceReview.compared(events, {...comparison, ...patch}), {state:"missing"});
  for (const patch of [
    {before:null}, {after:"3"}, {before:[1]}, {before:[1, 1, 2]}, {before:[2, 1]},
    {before:["1", 2]}, {before:[], after:[]}, {before:[1, 2, 3], after:[]},
    {after:[3, 4]}, {after:[3, 5]}, {host:"other.test"}, {type:"script"}, {method:"POST"}
  ]) {
    const invalid = {...comparison, rows:[{...group, ...patch}]};
    assert.deepEqual(TraceReview.compared(events, invalid), {state:"missing"});
  }
  assert.deepEqual(TraceReview.compared(events, null), {state:"missing"});
});
