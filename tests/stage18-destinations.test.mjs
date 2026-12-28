import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/trace-review.js";

const read = {id:1, time:1000, kind:"read", api:"email"};
const request = (id, host, testHint) => ({
  id, time:1500, kind:"request", host, testHint, chain:id, hop:1
});
const first = {...request(2, "media.test", "exact"), type:"image", outcome:"redirected", status:307};
const last = {...request(3, "cdn.test", "sha256"), time:6500, type:"image", outcome:"completed",
  status:200, chain:2, hop:2};

test("the whole watch includes the address and the hash 5,500 ms after the read", () => {
  const events = [read, first, last];
  const d = TraceReview.destinations(events, 3);
  assert.equal(d.state, "ok");
  assert.deepEqual([d.total, d.matched], [2, 2]);
  assert.deepEqual(d.groups.map(g => g.refs), [[{id:2}], [{id:3}]]);
  assert.deepEqual(d.groups.map(g => [g.host, g.checks.exact, g.checks.sha256]),
    [["media.test", 1, 0], ["cdn.test", 0, 1]]);
  assert.equal(TraceReview.nearby(events, 1, 3).total, 1);
  assert.deepEqual(TraceReview.steps(events, 2, 3).steps.map(s => s.test), ["exact", "sha256"]);
});

test("one combined row counts once, with its own independent email hint", () => {
  const both = {...request(2, "media.test", "both"), queryHint:"possibleEmail"};
  const d = TraceReview.destinations([read, both], 2);
  assert.deepEqual(d, {
    state:"ok", total:1, matched:1, groups:[{host:"media.test", refs:[{id:2}],
      checks:{exact:0, sha256:0, both:1, none:0, skipped:0, unchecked:0, off:0, possibleEmail:1}}]
  });
  assert.deepEqual(TraceReview.steps([both], 2, 2).steps, [
    {id:2, hop:1, missingBefore:false, test:"both", query:"possibleEmail"}
  ]);
});

test("only the three test matches count, and all reviews preserve exclusive categories", () => {
  const hints = ["exact", "sha256", "both", "none", "skipped", "unchecked", undefined];
  const events = [read, ...hints.map((hint, i) => ({
    ...request(i + 2, "media.test", hint), queryHint:i < 3 ? "none" : "possibleEmail"
  }))];
  const checks = {exact:1, sha256:1, both:1, none:1, skipped:1, unchecked:1, off:1, possibleEmail:4};
  const d = TraceReview.destinations(events, 8);
  assert.deepEqual([d.total, d.matched], [7, 3]);
  assert.deepEqual(d.groups[0].checks, checks);
  assert.deepEqual(TraceReview.nearby(events, 1, 8).groups[0].checks, checks);
  for (const [i, hint] of hints.entries()) {
    assert.equal(TraceReview.isMatch(hint), i < 3);
    assert.equal(TraceReview.steps(events, i + 2, 8).steps[0].test, hint ?? "off");
  }
});

test("unrecognised hints cannot count as matches or supply arbitrary check names", () => {
  for (const hint of [null, "SHA256", "possibleEmail", "constructor", "__proto__", ["both"], {exact:true}]) {
    const row = {...request(1, "media.test", hint), queryHint:"sha256"};
    assert.equal(TraceReview.isMatch(hint), false);
    const d = TraceReview.destinations([row], 1);
    assert.equal(d.matched, 0);
    assert.deepEqual(d.groups[0].checks,
      {exact:0, sha256:0, both:0, none:0, skipped:0, unchecked:0, off:1, possibleEmail:0});
    assert.deepEqual(TraceReview.steps([row], 1, 1).steps,
      [{id:1, hop:1, missingBefore:false, test:"off", query:"off"}]);
  }
});

test("only whole-watch mode gives matched groups priority over frequency and first ID", () => {
  const events = [read,
    {...request(2, "busy.test", "none"), queryHint:"possibleEmail"},
    request(3, "media.test", "sha256"), request(4, "cdn.test", "both"),
    request(5, "busy.test", "skipped"), request(6, "images.test", "none"),
    request(7, "busy.test", "unchecked"), request(8, "images.test", "exact"),
    request(9, "other.test", "none"), request(10, "a.test", "none"),
    request(11, "later.test", "both"), request(12, "later.test", "sha256")
  ];
  const byCount = ["busy.test", "images.test", "later.test", "media.test", "cdn.test", "other.test", "a.test"];
  const d = TraceReview.destinations(events, 12);
  assert.deepEqual(d.groups.map(g => g.host),
    ["images.test", "later.test", "media.test", "cdn.test", "busy.test", "other.test", "a.test"]);
  assert.deepEqual(d.groups[0].refs, [{id:6}, {id:8}]);
  assert.deepEqual(TraceReview.nearby(events, 1, 12).groups.map(g => g.host), byCount);
  const off = events.map(({testHint, ...row}) => row);
  assert.deepEqual(TraceReview.destinations(off, 12).groups.map(g => g.host), byCount);
});

test("group exact hostnames across ports and keep each unrecognised host separate", () => {
  const hosts = [Policy.host("https://media.test:8443"), "a.media.test", "[::1]", "bad..test",
    Policy.host("http://media.test:8080"), "bad..test", "", "MEDIA.TEST", "media.test."];
  const events = hosts.map((host, i) => request(i + 1, host));
  const d = TraceReview.destinations(events, 9);
  assert.deepEqual(d.groups.map(g => [g.host, g.refs.map(ref => ref.id)]), [
    ["media.test", [1, 5]], ["a.media.test", [2]], ["[::1]", [3]], [null, [4]],
    [null, [6]], [null, [7]], [null, [8]], [null, [9]]
  ]);
});

test("a page report can end the review without adding a request or admitting later rows", () => {
  const page = {kind:"call", id:3, host:first.host, testHint:"both", queryHint:"possibleEmail"};
  const events = [{...read, testHint:"exact"}, first, page, {...last, id:4}];
  assert.deepEqual(TraceReview.destinations(events, 1), {state:"ok", groups:[], total:0, matched:0});
  assert.deepEqual(TraceReview.destinations(events, 3), TraceReview.destinations([first], 2));
  assert.equal(TraceReview.destinations(events, 4).total, 2);
});

test("a missing cutoff or corrupt row IDs withdraw the projection", () => {
  for (const [events, through] of [
    [null, 1], [[], 1], [[read, last], 2], [[first], 3], [[read, first], "2"],
    [[read, null, first], 2], [[read, read, first], 2], [[first, read], 2], [[read, last, first], 2]
  ]) assert.deepEqual(TraceReview.destinations(events, through), {state:"missing"});
  for (const id of [0, -1, "1", 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(TraceReview.destinations([{...read, id}, first], 2), {state:"missing"});
  }
});

test("a broken clock still permits destination counts and verified steps across missing hops", () => {
  const events = [read, first, {...last, time:0, hop:3}];
  assert.deepEqual(TraceReview.nearby(events, 1, 3), {state:"clock"});
  assert.equal(TraceReview.destinations(events, 3).matched, 2);
  assert.deepEqual(TraceReview.steps(events, 3, 3).steps.map(s => [s.test, s.missingBefore]),
    [["exact", false], ["sha256", true]]);
  const contradictory = [{...first, outcome:"completed"}, last];
  assert.equal(TraceReview.steps(contradictory, 3, 3).state, "unavailable");
  assert.equal(TraceReview.destinations(contradictory, 3).total, 2);
});

test("all 200 retained requests get fresh row references after earlier rows were discarded", () => {
  const events = Object.freeze(Array.from({length:200}, (_, i) =>
    Object.freeze(request(i + 101, "host" + i + ".test"))));
  const d = TraceReview.destinations(events, 300);
  assert.deepEqual([d.groups.length, d.total, d.matched], [200, 200, 0]);
  assert.deepEqual(d.groups.at(-1).refs, [{id:300}]);
  d.groups[0].refs[0].id = 123;
  d.groups[0].checks.off = 0;
  const again = TraceReview.destinations(events, 300);
  assert.deepEqual(again.groups[0].refs, [{id:101}]);
  assert.equal(again.groups[0].checks.off, 1);
});

test("no URL, browser ID, test value or page payload enters the destination summary", () => {
  const page = {...read, script:"private-script.test", payload:"private-page-payload"};
  const row = {...first, _request:"browser-request-id", _pending:{url:"https://media.test/private"},
    testAddress:"te-" + "a".repeat(32) + "@example.invalid", hash:"b".repeat(64)};
  const serialised = JSON.stringify(TraceReview.destinations([page, row], 2));
  for (const value of [page.script, page.payload, row._request, row._pending.url, row.testAddress, row.hash]) {
    assert.equal(serialised.includes(value), false);
  }
});
