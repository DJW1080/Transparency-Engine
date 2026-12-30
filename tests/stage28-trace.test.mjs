import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/trace-log.js";
import "../extension/trace-review.js";

const options = {email:true, test:true, hashTest:true, query:true};
const read = (id, time) => ({id, time, kind:"read", api:"email", script:"private.test"});
const request = (id, time) => ({id, time, kind:"request", host:"media.test", _request:"private-id"});

test("automatic Trace prioritises browser matches, then email shapes, then timing", () => {
  const rows = Object.freeze([
    {...request(1, 0), testHint:"exact"},
    {...request(2, 1), testHint:"sha256", host:"hash.test"},
    {...request(3, 7000), queryHint:"possibleEmail"},
    {...read(4, 7200), testHint:"both", queryHint:"possibleEmail"},
    request(5, 7400)
  ].map(Object.freeze));
  assert.deepEqual(TraceReview.investigate(rows, options),
    {state:"ok", requestId:2, reason:"sha256", host:"hash.test"});
  assert.equal(TraceReview.investigate(rows, {...options, hashTest:false}).requestId, 1);
  assert.deepEqual(TraceReview.investigate(rows, {...options, test:false}), {
    state:"ok", requestId:3, reason:"possibleEmail", host:"media.test",
    readId:4, api:"email", deltaMs:200
  });
  assert.deepEqual(TraceReview.investigate(rows, {email:true}), {
    state:"ok", requestId:5, reason:"nearby", host:"media.test",
    readId:4, api:"email", deltaMs:-200
  });
});

test("timing uses receipt times in either order, independently of calls and unrelated requests", () => {
  for (const deltaMs of [-5001, -5000, 0, 5000, 5001]) {
    const rows = deltaMs < 0 ? [read(1, 6000 + deltaMs), request(2, 6000)] :
      [request(1, 6000), read(2, 6000 + deltaMs)];
    rows.push({id:3, time:16000, kind:"call", api:"fetch"}, request(4, 17000));
    const result = TraceReview.investigate(rows, options);
    if (Math.abs(deltaMs) <= 5000) {
      assert.equal(result.requestId, deltaMs < 0 ? 2 : 1);
      assert.equal(result.deltaMs, deltaMs);
      assert.deepEqual(TraceReview.nearby(rows, result.requestId, 4).reads, [{id:result.readId, deltaMs}]);
    } else assert.deepEqual(result, {state:"ok", reason:"request", host:"media.test", requestId:4});
  }
});

test("invalid clocks suppress timing but preserve browser evidence, and invalid rows fail closed", () => {
  for (const time of [99, null, NaN, Infinity]) {
    const rows = [read(1, 100), {...request(2, 200), testHint:"both"}, request(3, time)];
    assert.deepEqual(TraceReview.investigate(rows, options),
      {state:"clock", requestId:2, reason:"both", host:"media.test"});
  }
  for (const rows of [null, {}, [null], [read(1, 1), request(1, 2)], [read(2, 1), request(1, 2)]]) {
    assert.deepEqual(TraceReview.investigate(rows, options), {state:"missing"});
  }
  const malformed = [{...read(1, 1), api:"fetch"}, {...read(2, 2), api:"bad"},
    {...request(3, 3), host:"invalid..test", testHint:"unchecked", queryHint:"skipped"}];
  assert.deepEqual(TraceReview.investigate(malformed, options),
    {state:"ok", requestId:3, reason:"request", host:null});
});

test("real query checks leave no test values, private identifiers or paths in the live lead", async () => {
  const log = TraceLog.create({...options, tabId:4, documentId:"top", browser:"Chrome"});
  assert(await log.markerReady);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(log.testAddress));
  const hash = Buffer.from(bytes).toString("hex");
  const event = {tabId:4, frameId:0, documentId:"top", requestId:"private", type:"image", method:"GET",
    url:"https://media.test/private?one=" + log.testAddress + "&two=" + hash};
  assert(log.network(event, "start"));
  assert(log.network(event, "error"));
  assert.deepEqual(TraceReview.investigate(log.events, options),
    {state:"ok", reason:"both", requestId:1, host:"media.test"});
  log.clear();
  assert.deepEqual(TraceReview.investigate(log.events, options), {state:"ok"});
  assert(await log.markerReady);
  assert(log.network(event, "start"));
  assert.equal(TraceReview.investigate(log.events, options).reason, "possibleEmail");
  log.erase();
  assert.deepEqual(TraceReview.investigate(log.events, options), {state:"ok"});
});
