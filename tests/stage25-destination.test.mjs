import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/popup-insights.js";

const {destinationContext, reviewGuidance} = RequestInspector;
const request = extra => Object.freeze({
  id:18, kind:"request", host:"assets.example", type:"script", method:"GET",
  outcome:"completed", time:"2026-12-26T01:00:00Z", ...extra
});

test("an exact association and a shared provider are independent of hostname equality", () => {
  const one = destinationContext("ANALYTICS.GOOGLE.COM.", "analytics.google.com");
  assert.equal(one.relation, "same");
  assert.equal(one.basis, "reviewed");
  assert.equal(one.company, "Google");
  assert.equal(one.label, "Possible company match · Google");
  assert.match(one.explanation, /page.*hostname/i);
  const two = destinationContext("www.youtube.com", "analytics.google.com");
  assert.equal(two.relation, "different");
  assert.match(two.explanation, /both.*provider/i);
  assert.match(two.explanation, /recipient.*unknown/i);
  const unrelated = destinationContext("www.youtube.com", "tenant.google-analytics.com");
  assert.equal(unrelated.relation, "different");
  assert.doesNotMatch(unrelated.explanation, /both.*provider/i);
  assert.equal(destinationContext("www.youtube.com").relation, "unknown");
});

test("service hints, policy suffixes and lookalikes never identify an operator", () => {
  for (const [host, basis, reason] of [
    ["i.redd.it", "service", /service/i],
    ["tenant.clarity.ms", "listed", /domain/i],
    ["other.google-analytics.com", "listed", /domain/i],
    ["analytics.google.com.example", "unknown", /no.*match/i],
    ["www.paypał.com", "unsupported", /hostname/i],
    ["[::1]", "unknown", /no.*match/i]
  ]) {
    const result = destinationContext(host, "shop.example");
    assert.equal(result.company, null);
    assert.equal(result.label, "Company unknown");
    assert.equal(result.basis, basis);
    assert.match(result.explanation, reason);
    assert.doesNotMatch(result.explanation, /Google|PayPal|Microsoft|Reddit/);
  }
  const self = destinationContext("shop.example", "SHOP.EXAMPLE.");
  assert.equal(self.company, null);
  assert.equal(self.relation, "same");
  assert.match(self.explanation, /page.*hostname/i);
});

test("unsupported inputs stay unassigned, even with identical strings or a misleading suffix", () => {
  for (const host of [null, {}, 123, "", "bat.bing.com..", ".bat.bing.com", "private@bat.bing.com",
    "bat.bing.com:443", "https://bat.bing.com/private", "bat.bing.com?private"]) {
    const result = destinationContext(host, host);
    assert.equal(result.basis, "unsupported");
    assert.equal(result.relation, "unknown");
    assert.equal(result.company, null);
    assert.doesNotMatch(JSON.stringify(result), /private|Microsoft|bing/i);
  }
});

test("specific advice requires the matching operation, even at a familiar address", () => {
  for (const [host, endpoint, type, method, clue] of [
    ["www.paypal.com", "paypal-sdk", "script", "GET", /checkout/i],
    ["www.google.com", "recaptcha", "script", "GET", /challenge/i],
    ["accounts.google.com", "google-signin", "script", "GET", /sign.in/i],
    ["id.rlcdn.com", "liveramp-pixel", "image", "GET", /link visits/i],
    ["www.youtube.com", "youtube-player", "script", "GET", /play/i],
    ["analytics.google.com", "ga4-collect", "ping", "POST", /measure/i],
    ["bat.bing.com", "microsoft-uet", "script", "GET", /ad tag/i]
  ]) {
    const event = request({host, endpoint, type, method});
    assert.match(reviewGuidance(event), clue, endpoint);
    for (const other of [{host:"sub." + host}, {method:"PATCH"}, {type:"font"}, {endpoint:undefined}]) {
      assert.doesNotMatch(reviewGuidance({...event, ...other}), clue, endpoint);
    }
  }
});

test("guidance uses only retained fields and keeps delivery and data claims separate", () => {
  for (const [extra, clue] of [
    [{type:"image"}, /image/i], [{type:"script"}, /script/i], [{type:"ping"}, /report/i],
    [{type:"xmlhttprequest", method:"POST"}, /form/i], [{type:"main_frame"}, /navigation/i]
  ]) {
    const event = request({...extra, endpoint:"paypal-sdk", area:"Payments", company:"private",
      url:"https://private.test/", source:"private", thirdParty:true, action:"block"});
    const text = reviewGuidance(event);
    assert.match(text, clue);
    assert.doesNotMatch(text, /private|checkout|PayPal|score|safe\b|dangerous|confirmed/i);
    for (const outcome of RequestInspector.outcomes.keys()) {
      assert.equal(reviewGuidance({...event, outcome}), text);
    }
  }
  assert.equal(RequestInspector.version, 1);
});

// Minimal DOM for the shared Full details panel, including a live outcome update.
test("Full details exposes the underlying sources without trusting extra event properties", t => {
  const nodes = new Map();
  const make = tag => ({
    tag, children:[], setAttribute(){},
    append(...items) { this.children.push(...items); },
    set id(value) { nodes.set(value, this); }
  });
  const content = make("div");
  nodes.set("content", content);
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  globalThis.document = {createElement:make, getElementById:id => nodes.get(id)};
  const render = event => {
    let title;
    PopupInsights.detail(event, {site:"shop.example", events:[event]}, text => { title = text; });
    const items = content.children.at(-1).children;
    const fields = new Map();
    for (let i = 0; i < items.length; i += 2) fields.set(items[i].textContent, items[i+1].textContent);
    assert.equal(items[1].textContent, "18");
    return {title, fields};
  };
  const event = request({host:"www.paypal.com", endpoint:"paypal-sdk", outcome:"unconfirmed", company:"private"});
  const {fields} = render(event);
  const company = RequestInspector.company(event.host);
  assert.equal(fields.get("Company"), "Possible company match · PayPal");
  assert.equal(fields.get("Service"), company.note);
  assert.equal(fields.get("Organisation"), company.organisation.text);
  for (const source of [company.source, company.organisation.source, company.checked]) {
    assert.ok(fields.get("Sources").includes(source));
  }
  assert.match(nodes.get("next").textContent, /checkout/i);
  PopupInsights.refreshDetail(event, {...event, responseStage:true});
  assert.match(nodes.get("observed").textContent, /Response started/);
  assert.match(nodes.get("next").textContent, /checkout/i);
  const listed = render(request({host:"tenant.clarity.ms", company:"private", area:"Payments"}));
  assert.equal(listed.fields.get("Company"), "Company unknown");
  assert.equal(listed.fields.has("Organisation"), false);
  assert.doesNotMatch(listed.title, /Microsoft|private/);
  assert.doesNotMatch(nodes.get("next").textContent, /private|checkout/i);
});
