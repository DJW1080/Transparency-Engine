import assert from "node:assert/strict";
import test from "node:test";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";

const { company, describe, capture, summarise } = RequestInspector;
const sentryKey = "023456789abcdef1023456789abcdef1";
const examples = [
  ["cloudflareinsights.com", "/cdn-cgi/rum", "cloudflare-rum", "Cloudflare", "POST", "ping"],
  ["api2.amplitude.com", "/2/httpapi", "amplitude-event", "Amplitude", "POST", "xmlhttprequest"],
  ["api.eu.amplitude.com", "/2/httpapi", "amplitude-event", "Amplitude", "POST", "beacon"],
  ["bat.bing.com", "/bat.js", "microsoft-uet", "Microsoft"],
  ["snap.licdn.com", "/li.lms-analytics/insight.min.js", "linkedin-insight", "LinkedIn"],
  ["js.sentry-cdn.com", "/" + sentryKey + ".min.js", "sentry-loader", "Sentry"],
  ["www.paypal.com", "/sdk/js", "paypal-sdk", "PayPal"],
  ["fonts.googleapis.com", "/css2", "google-fonts-css2", "Google", "GET", "stylesheet"],
  ["www.youtube.com", "/iframe_api", "youtube-player", "Google"],
  ["player.vimeo.com", "/api/player.js", "vimeo-player", "Vimeo"],
  ["challenges.cloudflare.com", "/turnstile/v0/api.js", "cloudflare-turnstile", "Cloudflare"]
];

test("company associations have dated references and cover Standard without inheriting its wildcard rules", () => {
  for (const [name, hosts] of [
    ["Google", ["google-analytics.com", "googleadservices.com", "googlesyndication.com",
      "doubleclick.net", "www.googleadservices.com", "analytics.google.com", "www.googletagmanager.com",
      "accounts.google.com", "www.recaptcha.net"]],
    ["Microsoft", ["bat.bing.com", "clarity.ms", "a.clarity.ms", "www.clarity.ms"]],
    ["LinkedIn", ["px.ads.linkedin.com"]],
    ["Reddit", ["www.redditstatic.com", "alb.reddit.com"]],
    ["LiveRamp", ["id.rlcdn.com"]],
    ["Cloudflare", ["static.cloudflareinsights.com"]],
    ["Apple", ["appleid.cdn-apple.com"]],
    ["Plausible", ["plausible.io"]]
  ]) {
    for (const host of hosts) {
      const info = company(host);
      assert.equal(info.name, name, host);
      assert.equal(company(host.toUpperCase() + "."), info);
      assert.equal(company("fake." + host), null);
      assert.equal(company(host + ".example"), null);
      assert.equal(info.checked, "2026-12-16");
      assert.ok(info.source && info.note && Object.isFrozen(info));
      assert.equal(new URL(info.url).protocol, "https:");
    }
  }
  assert.equal(Policy.classify("fake.clarity.ms").owner, "Microsoft");
  assert.equal(company("fake.clarity.ms"), null);
  assert.equal(company("px.ads.linkedin.com").name, company("snap.licdn.com").name);
  assert.equal(Policy.classify("snap.licdn.com"), null);
});

test("unreviewed, malformed and tenant hosts have no company attribution", () => {
  for (const host of [null, 12, {}, "constructor", "__proto__", "", "analytics.google.com..",
    "www.paypal.com:443", " user@www.paypal.com", "www.paypal.com/path", "www.paypal.com?x",
    "https://www.paypal.com", "www.paypał.com", "example.cloudflareinsights.com", "example.com",
    "example.pages.dev", "bing.com", "example.clarity.ms", "tenant.google.com"]) {
    assert.equal(company(host), null);
  }
  const event = {kind:"request", host:"analytics.google.com..", time:"", method:"GET", type:"image", outcome:"failed"};
  const [row] = summarise({site:"test.invalid", events:[event]}).requests;
  assert.equal(row.host, event.host);
  assert.equal(describe({...row, endpoint:"ga4-collect"}).area, "Unresolved");
  assert.equal(company(row.host), null);
});

for (const [browser, engine] of [["Firefox", Engine], ["Chrome and Edge", ChromeEngine]]) {
  test(browser + " preserves unusual browser hosts without merging them with a recognised destination", () => {
    const page = engine.page("shop.test");
    const unusual = ["oops..test", "www.paypal.com..", ".www.paypal.com", "bat.bing.com..",
      "name~here.test", "a".repeat(256) + ".test"];
    const valid = ["www.paypal.com.", "BÜCHER.example.", "[::1]", "127.0.0.1"];
    for (const host of [...unusual, ...valid]) {
      const details = {requestId:String(page.next), type:"script", method:"GET",
        url:"https://" + host + "/sdk/js?secret=true", thirdParty:true};
      engine.begin(page, details, "standard");
      assert(engine.finish(page, details, "error"));
    }
    const snapshot = engine.snapshot(page, "standard");
    const before = structuredClone(snapshot);
    const {requests, groups} = summarise(snapshot);
    assert.deepEqual(snapshot, before);
    assert.equal(groups.length, unusual.length + valid.length);
    assert.doesNotMatch(JSON.stringify(requests), /sdk\/js|secret=true|https:/);
    for (const [i, row] of requests.slice(0, unusual.length).entries()) {
      assert.equal(row.host, unusual[i]);
      assert.equal(row.row, i + 1);
      assert.equal(company(row.host), null);
      assert.equal(Policy.classify(row.host), null);
      assert.equal(row.endpoint, undefined);
      assert.equal(describe(row).area, "Unresolved");
      assert.match(describe(row).note, /hostname/i);
    }
    const rest = requests.slice(unusual.length);
    assert.deepEqual(rest.map(e => e.host), ["www.paypal.com", "xn--bcher-kva.example", "[::1]", "127.0.0.1"]);
    assert.equal(rest[0].endpoint, "paypal-sdk");
    assert.match(RequestInspector.coverage(snapshot).join(" "), /hostname/i);
    assert.deepEqual(RequestInspector.coverage({events:rest}), []);
  });

  test(browser + " capture uses only fixed route codes and resolves operators locally", () => {
    const page = engine.page("shop.invalid");
    for (const [host, path, code, operator, method = "GET", type = "script"] of examples) {
      const req = { url:"https://" + host + path + "?key=private#private", method, type,
        requestId:"private" + page.next, thirdParty:true };
      const e = engine.begin(page, req, "standard");
      const info = describe(e);
      assert.equal(e.endpoint, code);
      assert.equal(info.basis, "Endpoint match");
      assert.ok(info.possible && info.note && info.source);
      assert.equal(company(host).name, operator);
      assert.equal(info.url, company(host).url);
      assert.equal(new URL(info.url).protocol, "https:");
      assert.equal(Boolean(Policy.classify(host)), host === "bat.bing.com");
      if (engine === Engine) assert.equal(e.action, host === "bat.bing.com" ? "block" : "allow");
    }
    const snapshot = engine.snapshot(page, "standard");
    const raw = JSON.stringify(snapshot);
    assert.doesNotMatch(raw, /private|https:|\.min\.js|_pending|_request|company|sourceUrl|checked/);
    assert.equal(raw.includes(sentryKey), false);
    assert.equal(snapshot.identificationVersion, 1);
    for (const e of summarise(snapshot).requests) assert.equal(describe(e).basis, "Endpoint match");
  });
}

test("each route needs the documented method, type, HTTPS host and exact path", () => {
  for (const [host, path, code, , method = "GET", type = "script"] of examples) {
    const url = "https://" + host + path;
    const match = (changes, claimed) => {
      const req = {url, type, method, ...changes};
      return capture({events:[], next:1}, req, claimed ?? Policy.host(req.url), "Chrome").endpoint;
    };
    assert.equal(match({url:"https://" + host + ":443" + path}), code);
    for (const alt of ["http://" + host + path, url + "/more", "https://" + host + "/?next=" + path,
      "https://" + host + ":8080" + path, "https://" + host + ".test" + path, "https://test.invalid" + path]) {
      assert.equal(match({url:alt}), undefined, alt);
      assert.equal(match({url:alt}, host), undefined, "stale host on " + alt);
    }
    const wrong = method === "GET" ? "POST" : "GET";
    assert.equal(match({method:wrong}), undefined);
    assert.equal(match({type:"image"}), undefined);
    assert.equal(match({type:"main_frame"}), undefined);
    assert.equal(describe({host, method, type}).basis, "Known host");
    assert.equal(describe({host, method:wrong, type, endpoint:code}).basis, "Known host");
    assert.equal(describe({host:"example.test", method, type, endpoint:code}).basis, "Request type only");
  }
});

test("company facts use a separate local corporate source, including operators, parents and dated changes", () => {
  const profiles = new Map();
  for (const host of [...examples.map(e => e[0]), "plausible.io", "id.rlcdn.com", "www.reddit.com", "appleid.cdn-apple.com"]) {
    const item = company(host);
    profiles.set(item.name, item.organisation);
    assert.ok(Object.isFrozen(item.organisation));
    assert.equal(new URL(item.organisation.url).protocol, "https:");
    assert.ok(item.organisation.source && item.organisation.text);
    assert.notEqual(item.organisation.url, item.url);
  }
  assert.equal(profiles.size,12);
  assert.match(profiles.get("Google").text,/Alphabet/);
  assert.match(profiles.get("LinkedIn").text,/Microsoft/);
  assert.match(profiles.get("Vimeo").text,/Bending Spoons/);
  assert.match(profiles.get("Plausible").text,/Plausible Insights/);
  assert.match(profiles.get("LiveRamp").text,/November 2026/);
});

test("Stage 14 provider references never inherit subdomains or imply an endpoint", () => {
  for (const [host,name] of [["js.stripe.com","Stripe"],["cdn.segment.com","Twilio Segment"],["connect.facebook.net","Meta"]]) {
    const info = company(host);
    assert.equal(info?.name,name);
    assert.equal(info.checked,"2026-12-21");
    assert.equal(company("tenant."+host),null);
    assert.equal(company(host+".test"),null);
    assert.equal(company(host.toUpperCase()+"."),info);
    assert.match(info.url,/^https:\/\//);
    assert.match(info.organisation.url,/^https:\/\//);
    assert.notEqual(info.organisation.url,info.url);
    assert.notEqual(describe({kind:"request",host,method:"GET",type:"script",endpoint:"gtm-loader"}).basis,"Endpoint match");
  }
});
