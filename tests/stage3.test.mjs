import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";

const hit = (patch = {}) => ({
  requestId: "sensitive-id", url: "https://analytics.google.com/g/collect?uid=sensitive-query",
  type: "xmlhttprequest", method: "POST", thirdParty: true,
  originUrl: "https://foo:sensitive@frame.test:8421/sensitive/path?q=sensitive",
  documentUrl: "https://doc.test/sensitive", initiator: "https://frame.test:8421", ...patch
});
for (const [browser, engine] of [["Firefox", Engine], ["Chrome", ChromeEngine]]) {
  test(browser + " signs redacted context and endpoint evidence while leaving decisions unchanged", () => {
    const p = engine.page("page.test");
    const request = hit();
    engine.begin(p, request, "standard");
    engine.finish(p, { ...request, statusCode: 204, fromCache: false }, "complete");
    const snap = engine.snapshot(p, "standard");
    const [event] = snap.events;
    assert.equal(event.initiator, "frame.test");
    assert.equal(event.initiatorSource, browser === "Firefox" ? "originUrl" : "initiator");
    assert.equal(event.endpoint, "ga4-collect");
    assert.equal(snap.identificationVersion, 1);
    assert.equal(event.fromCache, false);
    assert.equal(event.action, browser === "Firefox" ? "allow" : undefined);
    assert.doesNotMatch(JSON.stringify(snap), /sensitive|8421|g\/collect|https:|_request/);
    assert.match(RequestInspector.context(event), /frame\.test/);
    assert.match(RequestInspector.describe(event).basis, /endpoint/i);
    assert.match(RequestInspector.describe(event).possible, /event/i);
  });

  test(browser + " omits prior sites and opaque origin details", () => {
    const p = engine.page("page.test");
    engine.begin(p, hit({ type: "main_frame" }), "strict");
    engine.begin(p, hit({ originUrl: "data:,opaque", initiator: "null", documentUrl: "file:///private" }), "standard");
    engine.begin(p, hit({ originUrl: undefined, initiator: undefined }), "standard");
    const [main, opaque, noOrigin] = engine.snapshot(p, "standard").events;
    assert.equal(main.initiator, undefined);
    assert.equal(main.endpoint, undefined);
    assert.equal(opaque.initiator, undefined);
    assert.equal(noOrigin.initiator, browser === "Firefox" ? "doc.test" : undefined);
    if (browser === "Firefox") assert.equal(noOrigin.initiatorSource, "documentUrl");
    assert.doesNotMatch(RequestInspector.context(opaque), /page.test|frame.test/);
  });

  test(browser + " links only corresponding redirect steps across session restore, even when interleaved", () => {
    let p = engine.page("page.test");
    const start = hit({ url: "https://one.test/private" });
    const target = hit({ url: "https://two.test/private?secret" });
    engine.begin(p, start, "standard");
    engine.finish(p, { ...start, redirectUrl: target.url, statusCode: 307, fromCache: true }, "redirect");
    assert.equal(engine.finish(p, start, "complete"), false);
    const only = engine.snapshot(p, "standard");
    assert.doesNotMatch(JSON.stringify(only), /private|sensitive|two.test|secret|_request/);
    assert.match(RequestInspector.chain(only.events[0], only.events), /unknown|unobserved|unavailable|missing|unseen/i);
    p = JSON.parse(JSON.stringify(p));
    engine.begin(p, { ...target, requestId: "unrelated" }, "standard");
    engine.begin(p, target, "standard");
    engine.finish(p, { ...target, statusCode: 200, fromCache: false }, "complete");
    engine.begin(p, hit(), "standard");
    const events = engine.snapshot(p, "standard").events;
    const [a, other, b, reuse] = events;
    assert.equal(a.fromCache, true);
    assert.match(RequestInspector.outcome(a), /cached/i);
    assert.equal(a.chain, b.chain);
    assert.deepEqual([a.hop, b.hop], [1, 2]);
    assert.notEqual(other.chain, b.chain);
    assert.notEqual(reuse.chain, b.chain);
    assert.match(RequestInspector.chain(b, events), /one\.test.*two\.test/);
    assert.equal(RequestInspector.chain(other, events), "");
    assert.match(RequestInspector.chain(b, [b]), /missing|incomplete|omitted/i);
    assert.equal(b.outcome, "completed");
    assert.doesNotMatch(JSON.stringify(events), /private|sensitive|secret|_request/);
  });

  test(browser + " never guesses a redirect when the ID, cache flag or prior step is missing", () => {
    const p = engine.page("page.test");
    const request = hit({ requestId: "abc" });
    engine.begin(p, request, "standard");
    engine.finish(p, { ...request, statusCode: 0 }, "redirect");
    const [event] = engine.snapshot(p, "standard").events;
    assert.equal(event.fromCache, undefined);
    assert.doesNotMatch(RequestInspector.outcome(event), /cached|HTTP 0/i);
    p.events.length = 0;
    engine.begin(p, request, "standard");
    assert.equal(p.events[0].hop, 1);
    assert.notEqual(p.events[0].chain, event.chain);
  });
}

test("recognition requires the documented host, path and request kind, never a query substring", () => {
  const page = Engine.page("site.test");
  const cases = [
    ["www.googletagmanager.com/gtm.js?id=sensitive", "script", "gtm-loader"],
    ["www.googletagmanager.com/gtag/js?id=sensitive", "script", "google-tag"],
    ["www.google.com/recaptcha/api.js", "script", "recaptcha"],
    ["accounts.google.com/gsi/client", "script", "google-signin"],
    ["appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js", "script", "apple-signin"],
    ["id.rlcdn.com/1234567.gif?key=sensitive", "image", "liveramp-pixel"],
    ["www.redditstatic.com/ads/pixel.js", "script", "reddit-pixel"],
    ["www.google-analytics.com/g/collect", "image", "ga4-collect"],
    ["analytics.google.com/g/collect", "ping", "ga4-collect"],
    ["analytics.google.com/g/collect", "beacon", "ga4-collect"],
    ["analytics.google.com/g/collect", "script"],
    ["id.rlcdn.com/a/b.gif", "image"],
    ["id.rlcdn.com.example/123.gif", "image"],
    ["www.redditstatic.com/ads/pixel.js", "image"],
    ["www.redditstatic.com/?a=/ads/pixel.js", "script"],
    ["www.redditstatic.com/other.js", "script"],
    ["www.redditstatic.com/ads/pixel.js.extra", "script"],
    ["www.redditstatic.com/ads%2fpixel.js", "script"],
    ["www.redditstatic.com:444/ads/pixel.js", "script"]
  ];
  for (const [url, type, code] of cases) {
    const e = Engine.begin(page, hit({ url: "https://" + url, type, method: "GET" }), "standard");
    assert.equal(e.endpoint, code, url + " as " + type);
    if (code) {
      const description = RequestInspector.describe(e);
      assert.equal(description.basis, "Endpoint match");
      assert.match(description.url, /^https:\/\//);
      assert.ok(description.possible && description.note);
    }
  }
  assert.doesNotMatch(JSON.stringify(Engine.snapshot(page, "standard")), /1234567|sensitive|pixel\.js/);
});

test("old receipts and incompatible endpoint labels cannot imply a confirmed service or a redirect chain", () => {
  const old = { kind: "request", method: "POST", type: "xmlhttprequest", host: "unknown.example", outcome: "failed" };
  const known = { ...old, host: "analytics.google.com" };
  assert.equal(RequestInspector.describe(old).basis, "Request type only");
  assert.equal(RequestInspector.describe(known).basis, "Known host");
  assert.equal(RequestInspector.describe({ ...old, endpoint: "ga4-collect" }).basis, "Request type only");
  assert.equal(RequestInspector.describe({ ...known, endpoint: "__proto__" }).basis, "Known host");
  assert.equal(RequestInspector.chain(old, [old, known]), "");
  assert.doesNotMatch(RequestInspector.outcome(old), /block|cancel/i);
  assert.match(RequestInspector.describe(old).possible, /body|form|data/i);
});

test("a top-level redirect keeps only its own navigation steps and never the previous page", () => {
  const p = Engine.page("a.example");
  const req = hit({ type: "main_frame", method: "GET", url: "https://a.example/path" });
  Engine.begin(p, req, "standard");
  Engine.finish(p, req, "redirect");
  Engine.canvas(p, "old.example", "toBlob", 1);
  const next = Engine.page("b.example");
  const destination = { ...req, url: "https://b.example/" };
  RequestInspector.navigation(next, p, destination);
  Engine.begin(next, destination, "standard");
  const snap = Engine.snapshot(next, "standard");
  assert.deepEqual(snap.events.map(e => e.host), ["a.example", "b.example"]);
  assert.equal(snap.events[1].hop, 2);
  assert.doesNotMatch(JSON.stringify(snap), /old.example|frame.test|sensitive/);
  const other = Engine.page("b.example");
  RequestInspector.navigation(other, p, { ...destination, requestId: "new" });
  assert.equal(other.events.length, 0);
});
