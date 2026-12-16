import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";

const { summarise } = RequestInspector;
const request = (host, overrides = {}) => ({
  kind: "request", host, time: "2026-01-01T00:00:01Z", type: "image",
  method: "GET", outcome: "completed", ...overrides
});
const analyse = events => summarise({ site: "shop.example", events });

test("service explanations are independent of standard blocking policy", () => {
  for (const [host, name, listed] of [
    ["ID.RLCDN.COM.", "LiveRamp", false],
    ["analytics.google.com", "Google Analytics", false],
    ["alb.reddit.com", "Reddit Pixel host", false],
    ["googleads.g.doubleclick.net", "Google Ads", true],
    ["region.google-analytics.com", "Google", true],
    ["analytics.google.com.example", "Unidentified service", false],
    ["other.id.rlcdn.com", "Unidentified service", false],
    ["id.rlcdn.com.example", "Unidentified service", false],
    ["constructor", "Unidentified service", false],
    ["[::1]", "Unidentified service", false]
  ]) {
    const [g] = analyse([request(host)]).groups;
    assert.equal(g.name, name);
    assert.equal(g.listed, listed);
    assert.equal(Policy.decide({ host, thirdParty: true, mode: "standard" }).action, listed ? "block" : "allow");
  }
});

test("keep every hop and the original positions without modifying the signed snapshot", () => {
  const events = Object.freeze([
    request("images.example", { outcome: "redirected", status: 307 }),
    { kind: "canvas", host: "images.example", api: "toBlob", count: 5 },
    request("another.example", { outcome: "redirected", status: 0 }),
    request("images.example", { outcome: "cached", status: 200 }),
    request("third.example", { outcome: "cancelled", action: "block" })
  ].map(Object.freeze));
  const result = analyse(events);
  assert.deepEqual([...result.counts], [["redirected", 2], ["cached", 1], ["cancelled", 1]]);
  assert.equal(result.noStatus, 1);
  assert.equal(result.signals, 1);
  assert.equal(result.requests.length, 4);
  assert.deepEqual(result.groups.find(g => g.host === "images.example").events.map(e => e.row), [1, 4]);
  assert.equal(events[0].row, undefined);
});

test("count only completed POSTs and preserve Chrome uncertainty", () => {
  const post = { method: "POST", type: "xmlhttprequest", source: "webRequest" };
  const result = analyse([
    request("api.example", { ...post, outcome: "redirected", mode: "standard" }),
    request("api.example", { ...post, mode: "standard" }),
    request("api.example", { ...post, mode: "strict", status: 404 }),
    request("blocked.example", { ...post, outcome: "failed", mode: "strict" }),
    request("report.example", { ...post, type: "ping" }),
    request("third.example", { ...post, outcome: "unconfirmed" })
  ]);
  assert.equal(result.posts, 3);
  assert.equal(result.postHosts, 2);
  assert.equal(result.counts.get("failed"), 1);
  assert.equal(result.requests[3].action, undefined);
  assert.deepEqual(result.requests.slice(1, 3).map(e => e.mode), ["standard", "strict"]);
  assert.equal(result.requests[4].type, "ping");
});

test("empty and signal-only receipts have no inferred destinations", () => {
  for (const events of [[], [{ kind: "canvas", host: "same.example", count: 1 }]]) {
    assert.equal(analyse(events).groups.length, 0);
  }
});

test("a measurement pixel explanation needs the specific response in the selection", () => {
  const { explain } = RequestInspector;
  const [g] = analyse([
    request("analytics.google.com", { status: 204 }),
    request("analytics.google.com", { outcome: "redirected" }),
    request("analytics.google.com", { status: 204, type: "xmlhttprequest" })
  ]).groups;
  assert.match(explain(g, g.events), /fits a measurement pixel/);
  assert.equal(explain(g, g.events.slice(1)), g.note);
});

test("reject malformed or oversized request lists", () => {
  for (const entry of [null, {}, request("https://id.rlcdn.com/path"), request("a@b"),
    request("ok.example", { outcome: "allowed" }), request("ok.example", { type: null })]) {
    assert.throws(() => analyse([entry]));
  }
  assert.throws(() => analyse(Array(201).fill(request("a.example"))));
});
