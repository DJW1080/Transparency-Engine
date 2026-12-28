import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/popup-insights.js";

const {shieldSummary, summaryCurrent} = PopupInsights;
const page = (events, extra) => ({pageId:"one", site:"shop.test", access:true, instrumented:true, events, ...extra});
const request = (id, host="shop.test", outcome="completed") => ({
  kind:"request", id, host, method:"GET", type:"image", time:"2026-12-26T01:00:00Z", outcome
});
const canvas = (id, count) => ({kind:"canvas", id, count, api:"toBlob", host:"frame.test"});

test("page summary separates drawing calls from request hosts and retains the original activity IDs", () => {
  const input = page([{...request(16), type:"main_frame"}, canvas(17, 7),
    request(18, "ANALYTICS.GOOGLE.COM.", "failed"), canvas(19, 1),
    request(20, "analytics.google.com", "cached"), request(21, "sub.analytics.google.com")]);
  const before = structuredClone(input);
  const summary = shieldSummary(input);
  assert.equal(summary.requestCount, 4);
  assert.equal(summary.reads, 8);
  assert.deepEqual(summary.canvasIds, [17, 19]);
  assert.deepEqual(summary.destinations.map(g => [g.host, g.company, g.ids]), [
    ["analytics.google.com", "Google", [18,20]], ["shop.test", null, [16]], ["sub.analytics.google.com", null, [21]]
  ]);
  assert.equal(summary.destinations[0].area, "Measurement");
  assert.deepEqual(input, before);
});

test("no site and invalid rows never yield an all-clear or a partial total", () => {
  assert.equal(shieldSummary(page([], {site:"", pageId:null})), null);
  assert.equal(shieldSummary(page([request(1), request(2, "bad/name")])), null);
  assert.equal(shieldSummary(page([request(2), request(2)])), null);
  assert.equal(shieldSummary(page([canvas(1, -1)])), null);
  assert.equal(shieldSummary(page([])).requestCount, 0);
  assert.deepEqual(shieldSummary(page([canvas(1, 4)])).destinations, []);
});

test("incomplete evidence, storage and protection gaps remain visible together", () => {
  const result = shieldSummary(page([canvas(22, 2)], {instrumented:false, partial:true, access:false,
    dropped:21, storageWarning:true, ruleWarning:true}));
  const text = result.warnings.join(" ");
  for (const hint of [/partial/i, /page signals unavailable/i, /21/, /storage/i, /protection/i]) assert.match(text, hint);
  assert.match(shieldSummary(page([], {blocksWarning:true})).warnings.join(" "), /protection/i);
  assert.match(shieldSummary(page([], {settingsWarning:true})).warnings.join(" "), /protection/i);
});

test("summary groups include every outcome without claiming delivery, cause or company from a parent domain", () => {
  const events = [...RequestInspector.outcomes.keys()].map((outcome, i) => ({
    ...request(i+1, "other.google-analytics.com", outcome), url:"private", company:"private",
    initiator:"private.test", _request:"private", query:"private", action:"block"
  }));
  const summary = shieldSummary(page(events));
  assert.equal(summary.requestCount, events.length);
  assert.equal(summary.destinations[0].company, null);
  assert.deepEqual(summary.destinations[0].ids, events.map(e => e.id));
  assert.doesNotMatch(JSON.stringify(summary), /private|block|delivered|received/i);
});

test("retained IDs remain usable after an append or outcome change, never after clear, eviction, revoked access or navigation", () => {
  const input = page([request(5), canvas(6, 1)]);
  const original = shieldSummary(input);
  assert(summaryCurrent(original, page([request(5, "shop.test", "cached"), canvas(6, 1), request(7)])));
  for (const other of [page([]), page([canvas(6, 1), request(7)]), {...input, access:false},
    {...input, pageId:"two"}, {...input, site:"another.test"}, page([request(5),request(6)]),
    page([request(5, "replacement.test"),canvas(6, 1)])]) assert(!summaryCurrent(original, other));
});

test("the full 200-row window is counted exactly once", () => {
  const events = Array.from({length:200}, (_, i) => request(i+101, (i%24) + ".example.test"));
  const {destinations, requestCount} = shieldSummary(page(events, {dropped:100}));
  assert.equal(requestCount, 200);
  assert.equal(destinations.length, 24);
  assert.deepEqual(destinations.flatMap(group => group.ids).sort((a,b)=>a-b), events.map(row=>row.id));
});

test("a repeated ID cannot redirect a still-visible link to another destination", () => {
  const summary = shieldSummary(page([request(21)]));
  assert.equal(summaryCurrent(summary, page([request(21, "other.test"), request(21)])), false);
  assert.equal(summaryCurrent(summary, page([request(21), request(-3)])), false);
  assert.equal(summaryCurrent(summary, page([request(21), request(22, "bad/name")])), false);
});

test("a single resource type can explain an unknown host without inferring the purpose", () => {
  const summary = shieldSummary(page([request(5), request(6), {...request(7, "site.test"), type:"main_frame"}]));
  assert.equal(summary.destinations[0].resource, "image");
  assert.equal(summary.destinations[1].resource, "page");
  assert.equal(shieldSummary(page([request(1), {...request(2), type:"script"}])).destinations[0].resource, null);
});
