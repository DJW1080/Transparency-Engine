import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";

const canvas = {kind:"canvas", host:"shop.test", api:"toBlob", count:7};
const image = {kind:"request", time:"2026-12-15T12:00:00Z", host:"media.test",
  type:"image", method:"GET", outcome:"completed"};
const cancelled = {...image, id:99, action:"block", reason:"tab", outcome:"cancelled"};
const endpoint = {...image, host:"analytics.google.com", endpoint:"ga4-collect"};
const snapshot = (events, extra = {}) => ({site:"shop.test", browser:"Firefox",
  identificationVersion:1, events, ...extra});
const describe = s => RequestEvidence.pageSummary(s, RequestInspector.summarise(s));

test("contradictory chains retain the individual rows and explain the missing path", () => {
  const first = {...image, id:1, chain:1, hop:1, status:200};
  const last = {...first, id:2, hop:2, host:"second.test"};
  const result = describe(snapshot([first,last]));
  assert.match(result.warnings.join(" "), /redirect steps conflict/);
  assert.match(result.overview, /2 request entries/);
  const valid = describe(snapshot([{...first,outcome:"redirected",status:307},last]));
  assert.deepEqual(valid.warnings, []);
});

test("compact source labels preserve intervening rows and numeric ranges for Inspect and print", () => {
  assert.equal(RequestEvidence.sourceRows([2]), "Row 2");
  assert.equal(RequestEvidence.sourceRows([3, 5]), "Rows 3 and 5");
  assert.equal(RequestEvidence.sourceRows([2, 3, 4, 8, 10, 11, 12]), "Rows 2–4, 8 and 10–12");
});

test("a Firefox tab cancellation cites the signed position after a separate canvas batch", () => {
  const s = snapshot([canvas, cancelled]);
  const original = structuredClone(s);
  const {warnings, overview, findings} = describe(s);
  assert.deepEqual(s, original);
  assert.match(warnings.join(" "), /canvas.*1 separate batch/i);
  assert.match(overview, /1 request entry across 1 host/);
  assert.match(overview, /overlap|more than one/i);
  assert.deepEqual(findings.map(f => [f.kind, f.rows]), [["blocked", [2]], ["unresolved", [2]]]);
  assert.match(findings[0].text, /Firefox cancelled.*image.*media\.test.*tab block/);
  assert.match(findings[0].limit, /cannot|unknown/i);
});

test("a block requires explicit Firefox, a block decision and cancellation on the same row", () => {
  for (const browser of [undefined, "Chrome", "Microsoft Edge"]) {
    const {findings} = describe(snapshot([cancelled], {browser}));
    assert.deepEqual(findings.map(f => f.kind), ["unresolved"]);
  }
  const {findings} = describe(snapshot([{...cancelled, action:"allow"}, {...cancelled, outcome:"unconfirmed"},
    {...cancelled, outcome:"completed"}, cancelled, {...cancelled, reason:"strict"}]));
  assert.deepEqual(findings[0].rows, [4, 5]);
  assert.doesNotMatch(findings[0].text, /tab/i);
});

for (const browser of ["Chrome", "Microsoft Edge"]) {
  test(browser + " failures have no known cause, even with an imported policy label", () => {
    const result = describe(snapshot([{...cancelled, outcome:"failed"}], {browser}));
    assert.equal(result.findings[0].kind, "failed");
    assert.deepEqual(result.findings[0].rows, [1]);
    assert.match(result.findings[0].limit, /failed, cause unknown/i);
    assert.doesNotMatch(JSON.stringify(result), /block|cancel/i);
  });
}

test("at most three findings cite all matching original rows in priority and numeric order", () => {
  const s = snapshot([canvas, endpoint, {...endpoint, outcome:"failed"}, cancelled,
    canvas, canvas, canvas, canvas, canvas, {...endpoint, host:"ANALYTICS.GOOGLE.COM."}]);
  const report = RequestInspector.summarise(s);
  report.requests.reverse();
  const {overview, findings} = RequestEvidence.pageSummary(s, report);
  assert.match(overview, /4 request entries across 2 hosts/);
  assert.deepEqual(findings.map(f => [f.kind, f.rows]), [
    ["blocked", [4]], ["failed", [3]], ["endpoint", [2, 3, 10]]
  ]);
  assert.match(findings[2].text, /3 requests.*matched.*documented/i);
  assert.match(findings[2].limit, /cannot.*(arrived|received|delivery)/i);
});

test("empty and signal-only snapshots give no assurance about safety", () => {
  for (const events of [[], [canvas]]) {
    const result = describe(snapshot(events));
    assert.deepEqual(result.findings, []);
    assert.match(result.overview, /^No requests observed in this snapshot/);
    assert.match(result.overview, /cannot|does not/i);
  }
});

test("partial coverage, missing signals and omitted rows precede legacy and canvas warnings", () => {
  const s = snapshot([canvas, {...image, host:"analytics.google.com"}],
    {identificationVersion:undefined, browser:undefined, partial:true, instrumented:false, dropped:5});
  const result = describe(s);
  assert.match(result.warnings.join(" "), /1 separate batch\./);
  assert.match(result.warnings.join(" "), /Partial coverage.*unavailable.*omitted.*5.*Earlier receipt.*Canvas/i);
  assert.deepEqual(result.findings, []);
  assert.doesNotMatch(JSON.stringify(result), /Prepared to send|Response started|Firefox|matched a documented/i);
});

test("a cached redirect is a separate step with no evidence of a fresh transfer", () => {
  for (const event of [{...image, outcome:"cached"}, {...image, fromCache:true},
    {...image, outcome:"redirected", fromCache:true}]) {
    const {overview} = describe(snapshot([event]));
    assert.match(overview, /cache.*(without|no|need not).*transfer/i);
    if (event.outcome === "redirected") assert.match(overview, /redirect/i);
  }
});

test("unsupported and lookalike hosts stay unresolved despite supplied names and endpoint codes", () => {
  const s = snapshot(["oops..test", "analytics.google.com.other.test"].map(host =>
    ({...endpoint, host, company:"Made-up provider", testHint:"exact", queryHint:"possibleEmail"})));
  const result = describe(s);
  assert.match(result.warnings.join(" "), /hostnames are unsupported/);
  assert.match(result.overview, /2 request entries across 2 hosts/);
  assert.deepEqual(result.findings.map(f => [f.kind, f.rows]), [["unresolved", [1, 2]]]);
  assert.match(result.findings[0].limit, /cannot|unknown/i);
  assert.doesNotMatch(JSON.stringify(result), /Made-up provider|Google|possibleEmail|exact|testHint|queryHint/);
});
