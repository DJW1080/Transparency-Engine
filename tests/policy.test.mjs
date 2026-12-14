import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";

const { host, classify, decide } = globalThis.Policy;

test("host returns only an ASCII hostname, including on IDNs and IPs", () => {
  assert.equal(host("https://user:private@BÜCHER.EXAMPLE.:8443/path?q=secret#fragment"),
    "xn--bcher-kva.example");
  assert.equal(host("http://localhost:8080"), "localhost");
  assert.equal(host("http://127.0.0.1:123/"), "127.0.0.1");
  assert.equal(host("http://[::1]:123/"), "[::1]");
  assert.equal(host("https://google-analytics.com@EXAMPLE.ORG"), "example.org");
});

test("unsupported contexts and broken URLs have no HTTP hostname", () => {
  for (const url of [null, undefined, {}, "", "/page", "http://", "https://bad host",
    "about:blank", "moz-extension://example.org", "file:///home", "ws://example.org",
    "data:text/plain,https://example.org", "blob:https://example.org/id"]) {
    assert.equal(host(url), "");
  }
});

test("directory results identify a service provider and category", () => {
  for (const [name, owner, category] of [
    ["REGION1.GOOGLE-ANALYTICS.COM.", "Google", "Analytics"],
    ["google-analytics.com", "Google", "Analytics"],
    ["www.googleadservices.com", "Google", "Advertising"],
    ["ad.doubleclick.net", "Google", "Advertising"],
    ["pagead2.googlesyndication.com", "Google", "Advertising"],
    ["a.clarity.ms", "Microsoft", "Analytics"],
    ["bat.bing.com", "Microsoft", "Advertising"],
    ["px.ads.linkedin.com", "LinkedIn", "Advertising"],
  ]) {
    assert.deepEqual(classify(name), { owner, category });
  }
});

test("whole DNS labels only, no generic parent domains, paths, ports or suffix impostors", () => {
  for (const value of ["", null, undefined, "google.com", "bing.com", "linkedin.com",
    "notgoogle-analytics.com", "bat.bing.com.example.org", "unrelated.org/px.ads.linkedin.com",
    "https://www.google-analytics.com", "clarity.ms:80", ".clarity.ms", "a..clarity.ms",
    "constructor", "__proto__", "127.0.0.1", "[::1]"]) {
    assert.equal(classify(value), null);
  }
});

const sample = { site: "shop.example", host: "ad.doubleclick.net", thirdParty: true, mode: "standard" };

test("a one-time exception wins, then the explicit site decision, then mode", () => {
  const strict = { ...sample, mode: "strict" };
  assert.deepEqual(decide({ ...strict, rule: "block", once: true }), { action: "allow", reason: "once" });
  assert.deepEqual(decide({ ...strict, rule: "allow" }), { action: "allow", reason: "site" });
  assert.deepEqual(decide({ ...sample, host: "other.example", rule: "block" }),
    { action: "block", reason: "site" });
  assert.deepEqual(decide({ ...sample, once: "false", rule: "unknown" }),
    { action: "block", reason: "tracker" });
  assert.deepEqual(decide(strict), { action: "block", reason: "strict" });
});

test("only strict mode blocks unknown third parties by default", () => {
  const other = { ...sample, host: "unlisted.example" };
  assert.deepEqual(decide(other), { action: "allow", reason: "default" });
  assert.deepEqual(decide({ ...other, mode: "strict" }), { action: "block", reason: "strict" });
  for (const mode of ["standard", "strict"]) {
    assert.deepEqual(decide({ ...sample, mode, thirdParty: false }), { action: "allow", reason: "default" });
  }
});
