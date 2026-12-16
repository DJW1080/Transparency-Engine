import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";

const { page, begin, finish, snapshot, canvas, permit, LIMIT } = globalThis.Engine;

function request(overrides = {}) {
  return {
    requestId: "17",
    url: "https://media.example/image.png",
    type: "image",
    method: "GET",
    thirdParty: true,
    ...overrides,
  };
}

function blocked(p, overrides) {
  const details = request(overrides);
  const event = begin(p, details, "strict");
  assert.equal(event.action, "block");
  assert.equal(finish(p, { ...details, error: "NS_ERROR_ABORT" }, "error"), true);
  assert.equal(event.outcome, "cancelled");
  return event;
}

test("redacted snapshots exclude request correlation, page identity, exception state and secrets", () => {
  const p = page("shop.example", true);
  p.instrumented = true;
  const details = request({
    requestId: "private-id",
    url: "https://private-user:private-pass@MEDIA.EXAMPLE.:456/private-path?token=private-query#private-hash",
    documentUrl: "https://shop.example/private-order",
    originUrl: "https://shop.example/private-referrer",
    requestHeaders: [{ name: "cookie", value: "private-cookie" }],
    requestBody: { formData: { name: ["private-name"] } },
  });
  const entry = begin(p, details, "standard");
  const first = snapshot(p, "standard");
  assert.equal(first.site, "shop.example");
  assert.equal(first.partial, true);
  assert.equal(first.instrumented, true);
  assert.equal(first.events[0].host, "media.example");
  assert.equal(first.events[0].outcome, "unconfirmed");
  assert.equal(entry.outcome, "pending");
  assert.equal(finish(p, {
    ...details,
    statusCode: 200,
    responseHeaders: [{ name: "set-cookie", value: "private-session" }],
  }, "complete"), true);
  permit(p, blocked(p, { requestId: "second" }).id);
  const second = snapshot(p, "strict");
  for (const copy of [first, second]) {
    assert.doesNotMatch(JSON.stringify(copy), /private-|https:|456\/|_request|pageId|grant/);
  }
  assert.doesNotMatch(JSON.stringify(p), /private-|https:/);
  assert.equal(first.events[0].outcome, "unconfirmed");
  assert.equal(second.events[0].outcome, "completed");
  assert.equal(second.events[0].status, 200);
  assert.equal(second.mode, "strict");
  assert.equal(second.events[0].mode, "standard");
  second.events[0].host = "edited.example";
  assert.equal(entry.host, "media.example");
});

test("only a supported canvas API and bounded integer count create a signal", () => {
  const p = page("shop.example");
  for (const count of [null, "1", NaN, Infinity, -1, 0, 1.5, 10001]) {
    canvas(p, p.site, "toDataURL", count);
  }
  for (const api of [undefined, "constructor", "getContext", "private-payload", {}]) {
    canvas(p, p.site, api, 1);
  }
  assert.deepEqual(p.events, []);
  for (const [api, count] of [["toDataURL", 1], ["toBlob", 7], ["getImageData", 10000]]) {
    const event = canvas(p, "frame.example", api, count);
    assert.equal(event.kind, "canvas");
    assert.equal(event.api, api);
    assert.equal(event.host, "frame.example");
    assert.equal(event.count, count);
    assert.equal("outcome" in event, false);
    assert.equal("action" in event, false);
  }
  assert.equal(p.events.length, 3);
});

test("custom HTTP method tokens stay out of the session and the exported history", () => {
  const p = page("shop.example");
  const event = begin(p, request({ method: "PRIVATE-TOKEN" }), "standard");
  assert.equal(event.method, "OTHER");
  assert.doesNotMatch(JSON.stringify(p), /PRIVATE-TOKEN/);
  assert.doesNotMatch(JSON.stringify(snapshot(p, "standard")), /PRIVATE-TOKEN/);
});

test("terminal events correlate by request ID and host, once only, even out of order", () => {
  const p = page("shop.example");
  const first = request();
  const second = request({ requestId: "18" });
  const a = begin(p, first, "standard");
  const b = begin(p, second, "standard");
  assert.equal(finish(null, first, "complete"), false);
  assert.equal(finish(p, { ...first, url: "https://wrong.example/" }, "complete"), false);
  assert.equal(finish(p, { ...first, requestId: "19" }, "complete"), false);
  assert.equal(finish(p, { ...second, statusCode: 200, fromCache: true }, "complete"), true);
  assert.equal(b.outcome, "cached");
  assert.equal(a.outcome, "pending");
  assert.equal(finish(p, { ...first, error: "NS_ERROR_ABORT" }, "error"), true);
  assert.equal(a.outcome, "failed");
  assert.equal(finish(p, second, "error"), false);
  assert.equal(b.outcome, "cached");
  assert.deepEqual(snapshot(p, "standard").events.map(e => e.id), [a.id, b.id]);
});

test("redirect steps keep their own decisions and discard redirect URLs", () => {
  const p = page("shop.example");
  const start = request();
  const target = request({ url: "https://ad.doubleclick.net/private-path" });
  const first = begin(p, start, "standard");
  assert.equal(finish(p, { ...start, statusCode: 302, redirectUrl: target.url }, "redirect"), true);
  const next = begin(p, target, "standard");
  assert.equal(first.outcome, "redirected");
  assert.equal(first.status, 302);
  assert.equal(next.reason, "tracker");
  assert.equal(finish(p, start, "complete"), false);
  assert.equal(finish(p, { ...target, error: "NS_ERROR_ABORT" }, "error"), true);
  assert.equal(next.outcome, "cancelled");
  assert.doesNotMatch(JSON.stringify(p), /private-path/);
});

test("a block decision alone, another error, a completion or a redirect never confirms cancellation", () => {
  for (const [phase, extra] of [
    ["error", { error: "NS_ERROR_TRACKING_URI" }],
    ["error", {}],
    ["complete", { statusCode: 200 }],
    ["redirect", { statusCode: 301 }],
  ]) {
    const p = page("shop.example");
    const event = begin(p, request(), "strict");
    assert.equal(snapshot(p, "strict").events[0].outcome, "unconfirmed");
    assert.throws(() => permit(p, event.id));
    assert.equal(finish(p, request(extra), phase), true);
    assert.equal(event.outcome, "unconfirmed");
    assert.throws(() => permit(p, event.id));
    assert.equal(p.grant, null);
  }
});

test("explicit Firefox same-party flag overrides hostname fallback, main document always allowed", () => {
  const p = page("shop.example");
  assert.equal(begin(p, request({ thirdParty: false }), "strict").action, "allow");
  assert.equal(begin(p, request({ thirdParty: undefined }), "strict").action, "block");
  assert.equal(begin(p, request({ url: "https://shop.example/", thirdParty: undefined }), "strict").action, "allow");
  const main = begin(p, request({ type: "main_frame" }), "strict", "block");
  assert.equal(main.action, "allow");
  assert.equal(main.thirdParty, false);
});

test("only a retained blocked GET can grant a retry", () => {
  const p = page("shop.example");
  const invalid = [
    999,
    begin(p, request(), "standard").id,
    blocked(p, { method: "POST" }).id,
    canvas(p, p.site, "toBlob", 1).id,
    begin(p, request({ type: "main_frame" }), "strict").id,
  ];
  for (const id of invalid) assert.throws(() => permit(p, id));
  assert.equal(p.grant, null);
});

test("a retry is isolated to the page, destination, type and GET, then consumed before completion", () => {
  const p = page("shop.example");
  const other = page(p.site);
  assert.notEqual(p.pageId, other.pageId);
  permit(p, blocked(p).id);
  blocked(other);
  blocked(p, { url: "https://other.example/image.png" });
  blocked(p, { type: "script" });
  blocked(p, { method: "POST" });
  const retry = begin(p, request({ requestId: "retry" }), "strict", "block");
  assert.equal(retry.reason, "once");
  assert.equal(retry.action, "allow");
  assert.equal(p.grant, null);
  blocked(p, { requestId: "concurrent" });
});

test("grant expires at exactly one minute or on navigation, including a same-site reload", t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const p = page("shop.example");
  permit(p, blocked(p).id);
  now += 59999;
  assert.equal(begin(p, request(), "strict").reason, "once");
  permit(p, blocked(p).id);
  now += 60000;
  blocked(p);
  assert.equal(p.grant, null);
  permit(p, blocked(p).id);
  begin(p, request({ type: "main_frame", url: "https://shop.example/" }), "strict");
  assert.equal(p.grant, null);
  blocked(p);
});

test("bounded history retains latest entries, ignores stale callbacks and rejects permits for missing entries", () => {
  const p = page("shop.example");
  const old = blocked(p);
  const pending = request({ requestId: "lost" });
  begin(p, pending, "standard");
  for (let i = 0; i < LIMIT + 12; i++) canvas(p, p.site, "getImageData", 1);
  const result = snapshot(p, "standard");
  assert.equal(result.dropped, 14);
  assert.equal(result.events.length, LIMIT);
  assert.equal(result.events[0].id, 15);
  assert.equal(result.events.at(-1).id, LIMIT + 14);
  assert.equal(finish(p, pending, "complete"), false);
  assert.throws(() => permit(p, old.id));
});
