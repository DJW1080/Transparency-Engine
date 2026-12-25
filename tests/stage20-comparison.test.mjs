import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";
import "../extension/trace-review.js";

const scope = {tabId:4, documentId:"watch", browser:"Chrome"};
const reads = {canvas:true, audio:true};
const checks = {email:true, test:true};

function start(log, url = "http://localhost/") {
  assert(log.network({...scope, frameId:0, type:"xmlhttprequest", method:"GET", url,
    requestId:"browser-private-" + log.events.length}, "start"));
}

function report(log, api, script = "") {
  assert(log.signal({api, script}));
}

function compare(log) {
  assert(log.finishComparison());
  const result = TraceReview.compared(log.events, log.comparison);
  assert.equal(result.state, "ok");
  return result;
}

function readSequence() {
  const log = TraceLog.create({...scope, ...reads});
  report(log, "toDataURL");
  assert(log.mark());
  report(log, "getChannelData");
  return compare(log);
}

function addressSequence() {
  const log = TraceLog.create({...scope, ...checks});
  report(log, "email");
  report(log, "fetch");
  start(log, "http://localhost/?v=other");
  assert(log.mark());
  report(log, "email");
  report(log, "fetch");
  start(log, "http://localhost/?v=" + log.testAddress);
  return compare(log);
}

test("reports survive an empty request table", () => {
  const first = readSequence();
  assert.deepEqual(first.groups, []);
  assert.deepEqual(first.reports.map(r => [r.api,r.before.ids,r.after.ids]),
    [["toDataURL",[1],[]],["getChannelData",[],[2]]]);
});

test("a changed check with equal starts", () => {
  const second = addressSequence();
  assert.deepEqual(second.reports.map(r => [r.kind,r.before.ids,r.after.ids]),
    [["read",[1],[4]],["call",[2],[5]]]);
  assert.deepEqual([second.groups[0].before.ids,second.groups[0].after.ids], [[3],[6]]);
  assert.deepEqual([second.groups[0].before.test.none, second.groups[0].after.test.exact], [1, 1]);
});

test("all nine APIs", () => {
  const log = TraceLog.create({...scope, ...reads, email:true});
  assert(log.mark());
  for (const api of ["sendBeacon", "XMLHttpRequest.send", "fetch", "copyFromChannel",
    "getChannelData", "getImageData", "toBlob", "toDataURL", "email"]) report(log, api);
  const {reports} = compare(log);
  assert.deepEqual(reports.map(r => [r.kind, r.api, r.firstId, r.before.ids, r.after.ids]), [
    ["read", "email", 9, [], [9]],
    ["read", "toDataURL", 8, [], [8]],
    ["read", "toBlob", 7, [], [7]],
    ["read", "getImageData", 6, [], [6]],
    ["read", "getChannelData", 5, [], [5]],
    ["read", "copyFromChannel", 4, [], [4]],
    ["call", "fetch", 3, [], [3]],
    ["call", "XMLHttpRequest.send", 2, [], [2]],
    ["call", "sendBeacon", 1, [], [1]]
  ]);
});

test("different script hints combine", t => {
  t.mock.method(Date, "now", () => 1000);
  const log = TraceLog.create({...scope, ...checks});
  report(log, "email", "one.private.test");
  report(log, "email", "two.private.test");
  assert(log.mark());
  report(log, "email", "two.private.test");
  start(log, "http://localhost/private?v=" + log.testAddress);
  const result = compare(log);
  report(log, "email");
  assert.deepEqual(log.comparison.reports, [{kind:"read", api:"email", before:[1, 2], after:[3]}]);
  const reports = [{kind:"read", api:"email", firstId:1, before:{ids:[1, 2]}, after:{ids:[3]}}];
  assert.deepEqual(result.reports, reports);
  const output = JSON.stringify([log.comparison, result]);
  for (const secret of [log.testAddress, "private", "http://"]) assert.equal(output.includes(secret), false);
  result.reports[0].before.ids.pop();
  result.reports[0].after.ids.push(5);
  assert.deepEqual(TraceReview.compared(log.events, log.comparison).reports, reports);
});

test("empty after Clear", () => {
  const log = TraceLog.create({...scope, ...reads});
  report(log, "toBlob");
  log.clear();
  assert(log.mark());
  assert.deepEqual(compare(log), {state:"ok", groups:[], reports:[]});
  report(log, "toDataURL");
  assert.deepEqual(TraceReview.compared(log.events, log.comparison), {state:"ok", groups:[], reports:[]});
});

test("reject damaged membership", () => {
  const log = TraceLog.create({...scope, email:true});
  report(log, "email");
  report(log, "email");
  start(log);
  assert(log.mark());
  report(log, "fetch");
  report(log, "email");
  compare(log);
  report(log, "email");
  const {events, comparison} = log;
  const [read, call] = comparison.reports;
  const [request] = comparison.rows;
  function reject(patch, source = events) {
    assert.deepEqual(TraceReview.compared(source, {...comparison, ...patch}), {state:"missing"});
  }
  for (const reports of [
    undefined, null, [], [read], [null, call], [read, read, call], [call, read],
    [{...read, before:[1]}, {...read, before:[2], after:[]}, call]
  ]) reject({reports});
  for (const patch of [
    {before:null}, {after:5}, {before:[]}, {before:[2, 1]}, {before:["1", 2]},
    {before:[1, 1, 2]}, {before:[1], after:[2, 5]}, {after:[5, 6]},
    {api:"toBlob"}, {api:"unknown"}, {kind:"call"}
  ]) reject({reports:[{...read, ...patch}, call]});
  reject({rows:[{...request, before:[1]}], reports:[{...read, before:[2, 3]}, call]});
  reject({rows:[]});
  reject({}, events.slice(1));
  reject({}, events.map(row => row.id === 4 ? {...row, kind:"read"} : row));
  // Matching an altered event is insufficient. Only recognised kind and API pairs are valid.
  for (const patch of [{kind:"read"}, {kind:"other"}, {api:"unknown"}]) {
    reject({reports:[read, {...call, ...patch}]}, events.map(row => row.id === 4 ? {...row, ...patch} : row));
  }
});

const unchanged = {changed:0, firstId:null, reason:null, incomplete:false};

test("the guide keeps request and report changes separate", () => {
  const first = readSequence(), options = reads;
  assert.deepEqual(TraceReview.guide(first, options).reports,
    {changed:2,firstId:1,reason:"reports",incomplete:false});
  assert.deepEqual(TraceReview.guide(first, options).requests, unchanged);
  const second = addressSequence();
  assert.deepEqual(TraceReview.guide(second, {email:true,test:true}).requests,
    {changed:1,firstId:3,reason:"test",incomplete:false});
  assert.deepEqual(TraceReview.guide(second, checks).reports, unchanged);
});

test("an unchecked or unexpectedly disabled result cannot show a lost match", () => {
  const log = TraceLog.create({...scope, test:true});
  start(log, "http://localhost/?v=" + log.testAddress);
  assert(log.mark());
  start(log);
  log.events[1].testHint = "unchecked";
  const exactThenUnchecked = compare(log);
  assert.deepEqual(TraceReview.guide(exactThenUnchecked, {test:true}).requests,
    {changed:0,firstId:null,reason:null,incomplete:true});
  delete log.events[1].testHint;
  const unexpectedlyOff = TraceReview.compared(log.events, log.comparison);
  assert.deepEqual(TraceReview.guide(unexpectedlyOff, {test:true}).requests, {...unchanged, incomplete:true});
});

test("exact to hash and both to exact qualify once each, ahead of email and starts", async () => {
  const options = {test:true, query:true, hashTest:true};
  const log = TraceLog.create({...scope, ...options});
  assert(await log.markerReady);
  const exact = log.testAddress, hash = createHash("sha256").update(exact).digest("hex");
  start(log, "https://email.test/");
  start(log, "https://first.test/?v=" + exact);
  start(log, "https://second.test/?v=" + exact + "&v=" + hash);
  assert(log.mark());
  start(log, "https://first.test/?v=" + hash);
  start(log, "https://second.test/?v=" + exact);
  start(log, "https://second.test/");
  start(log, "https://email.test/?v=some@example.invalid");
  start(log, "https://email.test/");
  start(log, "https://email.test/");
  for (let index = 0; index < 4; index++) start(log);
  const result = compare(log);
  assert.deepEqual(TraceReview.guide(result, options).requests,
    {changed:4, firstId:3, reason:"test", incomplete:false});
  assert.deepEqual(TraceReview.guide(result, {test:true}).requests,
    {changed:4, firstId:3, reason:"test", incomplete:false});
  assert.deepEqual(TraceReview.guide(result, {query:true}).requests,
    {changed:4, firstId:1, reason:"query", incomplete:false});
  assert.deepEqual(TraceReview.guide(result, {}).requests,
    {changed:3, firstId:10, reason:"starts", incomplete:false});
  assert.deepEqual(result.groups.map(g => g.firstId), [3, 2, 10, 1]);
});

test("negative to skipped is incomplete only for enabled checks", () => {
  const log = TraceLog.create({...scope, test:true, query:true});
  start(log);
  assert(log.mark());
  start(log, "http://localhost/".padEnd(8193, "x"));
  const result = compare(log);
  for (const options of [{test:true}, {query:true}, {test:true, query:true}]) {
    assert.deepEqual(TraceReview.guide(result, options).requests, {...unchanged, incomplete:true});
  }
  assert.deepEqual(TraceReview.guide(result, {}).requests, unchanged);
});

test("a complete email check remains useful while the test address is preparing", async () => {
  const options = {test:true, hashTest:true, query:true};
  const log = TraceLog.create({...scope, ...options});
  start(log);
  assert(await log.markerReady);
  assert(log.mark());
  start(log, "http://localhost/?v=" + log.testAddress);
  const result = compare(log);
  assert.deepEqual(TraceReview.guide(result, options).requests,
    {changed:1, firstId:1, reason:"query", incomplete:true});
  delete log.events[0].queryHint;
  const incomplete = TraceReview.compared(log.events, log.comparison);
  assert.deepEqual(TraceReview.guide(incomplete, options).requests, {...unchanged, incomplete:true});
});

test("one-sided starts use the largest absolute change then the earliest row", () => {
  const options = {test:true, query:true};
  const log = TraceLog.create({...scope, ...options});
  start(log, "https://early.test/");
  start(log, "https://early.test/");
  assert(log.mark());
  start(log, "https://late.test/?v=" + log.testAddress);
  start(log, "https://late.test/");
  start(log, "https://third.test/".padEnd(8193, "x"));
  const result = compare(log);
  assert.deepEqual(TraceReview.guide(result, options).requests,
    {changed:3, firstId:1, reason:"starts", incomplete:true});
  assert.deepEqual(result.groups.map(g => g.firstId), [3, 5, 1]);
});

test("report ties use API order, after the largest absolute change", () => {
  const log = TraceLog.create({...scope, ...checks});
  report(log, "sendBeacon");
  report(log, "email");
  report(log, "sendBeacon");
  assert(log.mark());
  report(log, "fetch");
  report(log, "fetch");
  const result = compare(log);
  assert.deepEqual(TraceReview.guide(result, checks).reports,
    {changed:3, firstId:4, reason:"reports", incomplete:false});
  assert.deepEqual(result.reports.map(r => r.firstId), [2, 4, 1]);
});

test("the storage audit distinguishes comparison evidence from ordinary reports", async () => {
  const {default:audit} = await import("./stage18-review.js");
  const {runInNewContext} = await import("node:vm");
  for (const area of ["local", "session"]) {
    const check = record => runInNewContext("(" + audit + ')({task:"audit",secrets:[]})', {
      document:{querySelector:() => null, querySelectorAll:() => [], documentElement:{outerHTML:""}},
      location:{href:""}, performance:{getEntriesByType:() => []},
      browser:{storage:{local:{get:() => ({})}, session:{get:() => ({})}, [area]:{get:() => ({nested:[record]})}}}
    });
    assert.equal(await check({reports:[{count:1}]}), true);
    for (const record of [
      {reports:[{kind:"read",api:"email",before:[1],after:[]}]},
      {reports:[{kind:"call",api:"fetch",firstId:3,before:{ids:[]},after:{ids:[3]}}]},
      {reports:{changed:1,firstId:1,reason:"reports",incomplete:false}}
    ]) await assert.rejects(check(record), {message:"Stage 18: private data in storage"});
  }
});

test("snapshot and export audits reject nested comparison evidence and the raw counter URL", async () => {
  const {default:audit} = await import("./stage18-review.js");
  const {runInNewContext} = await import("node:vm");
  const verify = record => runInNewContext("(" + audit + ')({task:"record",record,secrets:[]})', {
    record, document:{querySelector:() => null}, browser:{}
  });
  assert.equal(await verify({reports:[{total:1}]}),true);
  for (const privateRecord of [
    {reports:[{kind:"read",api:"email",before:[1],after:[]}]},
    {reports:{changed:1,firstId:1,reason:"reports",incomplete:false}},
    {attribute:"http://localhost:8123/hits"}
  ]) await assert.rejects(verify({snapshot:[privateRecord]}), /private review record/);
});
