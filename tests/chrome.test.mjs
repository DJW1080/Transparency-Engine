import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import "../extension/policy.js";
import "../extension/identify.js";
import "../chrome/engine.js";
import "../chrome/rules.js";

const engine = globalThis.ChromeEngine;
const rules = globalThis.ChromeRules;
const request = { url: "https://user:secret@media.example:8080/image?private-query", type: "image",
  requestId: "secret-id", method: "GET", requestBody: "secret-body", requestHeaders: ["secret-header"] };
const event = { kind: "request", method: "GET", host: "media.example", type: "image" };

test("Chrome uses only the production manifest and the reviewed service list", () => {
  const manifest = JSON.parse(readFileSync(new URL("../chrome/manifest.json", import.meta.url)));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.incognito, "not_allowed");
  assert.equal(manifest.minimum_chrome_version, "145");
  assert.deepEqual(manifest.permissions.sort(),
    ["activeTab", "declarativeNetRequestWithHostAccess", "storage", "webRequest"]);
  assert.deepEqual(manifest.host_permissions, ["http://*/*", "https://*/*"]);
  const [standard] = JSON.parse(execFileSync(process.execPath, ["tools/chrome-rules.mjs"]));
  assert.equal(standard.action.type, "block");
  assert.equal(standard.condition.requestDomains.length, 7);
  for (const suffix of standard.condition.requestDomains) {
    assert(Policy.classify(suffix));
    assert(Policy.classify("assets." + suffix));
    assert(!Policy.classify("fake" + suffix));
    assert(!Policy.classify(suffix + ".invalid"));
  }
  for (const rule of [standard, rules.strict()]) {
    assert.equal(rule.condition.domainType, "thirdParty");
    assert.deepEqual(rule.condition.excludedResourceTypes, ["main_frame"]);
    assert(!new RegExp(rule.condition.regexFilter).test("file:///safe"));
    assert(!new RegExp(rule.condition.regexFilter).test("ws://example.com"));
  }
  assert(standard.priority < rules.strict().priority);
  assert(standard.priority > 0);
});

test("Chrome allowance includes one tab, site tree, exact destination, GET and one type", () => {
  const grant = rules.allowance(1, 72, "shop.test", event, "strict");
  assert.equal(grant.action.type, "allow");
  assert(grant.priority > rules.strict().priority);
  assert.deepEqual(rules.scope(grant), { site: "shop.test", host: "media.example", type: "image" });
  const condition = grant.condition;
  assert.deepEqual(condition.tabIds, [72]);
  assert.deepEqual(condition.topDomains, ["shop.test"]);
  assert.deepEqual(condition.requestDomains, ["media.example"]);
  assert.deepEqual(condition.requestMethods, ["get"]);
  assert.deepEqual(condition.resourceTypes, ["image"]);
  assert.equal(condition.domainType, "thirdParty");
  const exact = new RegExp(condition.regexFilter);
  for (const url of ["http://media.example/", "https://media.example:123/a?b"]) assert(exact.test(url));
  for (const host of ["sub.media.example", "media.example.test", "mediaXexample", "media.example@bad.test",
    "other.test/?url=https://media.example"]) assert(!exact.test("https://" + host + "/"));
  assert(rules.same(grant, JSON.parse(JSON.stringify(grant))));
  assert(!rules.same(grant, { ...grant, condition: { ...condition, tabIds: [99] } }));
});

test("Chrome rejects unsupported or broader exceptions", () => {
  for (const patch of [{ type: "main_frame" }, { type: "unsupported" }, { kind: "canvas" },
    { method: "POST" }, { host: "shop.test" }, { host: "*.test" }, { host: "x|bad.test" },
    { host: "a..b" }, { host: "example.com/path" }, { host: "" }]) {
    assert.throws(() => rules.allowance(1, 1, "shop.test", { ...event, ...patch }, "strict"));
  }
  assert.throws(() => rules.allowance(1, -1, "shop.test", event, "strict"));
  assert.throws(() => rules.allowance(1, 1, "shop.test", event, "standard"));
  assert(rules.eligible("shop.test", { ...event, host: "tags.doubleclick.net" }, "standard"));
});

test("Chrome observes failures without guessing a cause and exports only redacted fields", () => {
  const p = engine.page("shop.test");
  engine.begin(p, request, "strict");
  const pending = engine.snapshot(p, "strict");
  assert.equal(pending.events[0].outcome, "unconfirmed");
  assert(!engine.finish(p, { ...request, url: "https://other.test" }, "complete"));
  assert(engine.finish(p, { ...request, error: "net::ERR_BLOCKED_BY_CLIENT" }, "error"));
  assert(!engine.finish(p, request, "complete"));
  engine.begin(p, { ...request, method: "PRIVATE_TOKEN" }, "standard");
  const snap = engine.snapshot(p, "standard");
  assert.equal(snap.events[0].outcome, "failed");
  assert.equal(snap.events[0].mode, "strict");
  assert.equal(snap.events[1].method, "OTHER");
  assert.equal(pending.events[0].outcome, "unconfirmed");
  assert.doesNotMatch(JSON.stringify(snap), /secret|8080|private|PRIVATE|https:|_request|action|reason|BLOCKED/);
});

test("Chrome separates redirects, cache hits and page signals and bounds retention", () => {
  const p = engine.page("shop.test", true);
  engine.begin(p, request, "standard");
  engine.finish(p, { ...request, redirectUrl: "secret", statusCode: 302 }, "redirect");
  engine.begin(p, request, "standard");
  engine.finish(p, { ...request, fromCache: true, statusCode: 200 }, "complete");
  for (const name of ["toDataURL", "toBlob", "getImageData"]) assert(engine.canvas(p, p.site, name, 1));
  assert(!engine.canvas(p, p.site, "untrusted", 1));
  assert(!engine.canvas(p, p.site, "toBlob", 10001));
  assert.deepEqual(p.events.slice(0, 2).map(e => e.outcome), ["redirected", "cached"]);
  assert.equal(p.events[2].source, "page");
  for (let n = 0; n < 200; n++) engine.canvas(p, p.site, "toBlob", 2);
  assert.equal(p.dropped, 5);
  assert.equal(p.events.length, 200);
  assert.equal(engine.snapshot(p, "strict").partial, true);
});

test("a tab block covers one site tree, host, method and resource, above every allowance", () => {
  const post = { ...event, method:"POST", type:"xmlhttprequest" };
  const rule = rules.block(100001, 72, "shop.test", post);
  assert.equal(rule.action.type, "block");
  assert(rule.priority > rules.allowance(1, 72, "shop.test", event, "strict").priority);
  assert.deepEqual(rules.scope(rule), {
    site:"shop.test", host:"media.example", method:"POST", type:"xmlhttprequest"
  });
  assert.deepEqual(rule.condition.tabIds, [72]);
  assert.deepEqual(rule.condition.topDomains, ["shop.test"]);
  assert.deepEqual(rule.condition.requestMethods, ["post"]);
  assert.deepEqual(rule.condition.resourceTypes, ["xmlhttprequest"]);
  assert.equal(rule.condition.domainType, undefined); // User can also target same-site requests.
  const exact = new RegExp(rule.condition.regexFilter);
  assert(exact.test("http://media.example:9999/a?private"));
  assert(exact.test("https://media.example/elsewhere"));
  for (const host of ["sub.media.example", "media.example.test", "mediaXexample", "media.example@bad.test",
    "other.test/?url=https://media.example"]) assert(!exact.test("https://" + host + "/"));
  for (const patch of [{ type:"main_frame" }, { method:"OTHER" }, { host:"*.test" },
    { kind:"canvas" }, { type:"unknown" }]) {
    assert.throws(() => rules.block(100001, 72, "shop.test", { ...event, ...patch }));
  }
});
