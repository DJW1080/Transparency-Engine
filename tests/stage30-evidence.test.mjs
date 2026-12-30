import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";

const {assess} = RequestInspector;
const request = extra => Object.freeze({
  kind:"request", host:"analytics.google.com", method:"POST", type:"ping",
  endpoint:"ga4-collect", outcome:"completed", ...extra
});

test("a compatible route gives specific guidance without assuming who received the request", () => {
  for (const [host, method, type, endpoint, company, category, next] of [
    ["analytics.google.com","POST","beacon","ga4-collect","Google","Audience measurement",/compare/i],
    ["plausible.io","POST","xmlhttprequest","plausible-event","Plausible","Audience measurement",/compare/i],
    ["api2.amplitude.com","POST","ping","amplitude-event","Amplitude","Audience measurement",/compare/i],
    ["cloudflareinsights.com","POST","ping","cloudflare-rum","Cloudflare","Performance measurement",/compare/i],
    ["static.cloudflareinsights.com","GET","script","cloudflare-beacon","Cloudflare","Tag loading",/later requests/i],
    ["www.googletagmanager.com","GET","script","gtm-loader","Google","Tag loading",/later requests/i],
    ["www.googletagmanager.com","GET","script","google-tag","Google","Tag loading",/later requests/i],
    ["www.google.com","GET","script","recaptcha","Google","Bot checks",/form/i],
    ["challenges.cloudflare.com","GET","script","cloudflare-turnstile","Cloudflare","Bot checks",/form/i],
    ["id.rlcdn.com","GET","image","liveramp-pixel","LiveRamp","Identity matching",/redirect/i],
    ["accounts.google.com","GET","script","google-signin","Google","Sign-in tools",/sign.in/i],
    ["appleid.cdn-apple.com","GET","script","apple-signin","Apple","Sign-in tools",/sign.in/i],
    ["js.sentry-cdn.com","GET","script","sentry-loader","Sentry","Error reporting",/error report/i],
    ["www.paypal.com","GET","script","paypal-sdk","PayPal","Checkout tools",/payment/i],
    ["fonts.googleapis.com","GET","stylesheet","google-fonts-css2","Google","Page display",/font/i],
    ["bat.bing.com","GET","script","microsoft-uet","Microsoft","Advertising",/event/i],
    ["snap.licdn.com","GET","script","linkedin-insight","LinkedIn","Advertising",/event/i],
    ["www.redditstatic.com","GET","script","reddit-pixel","Reddit","Advertising",/event/i],
    ["player.vimeo.com","GET","script","vimeo-player","Vimeo","Video player",/play/i],
    ["www.youtube.com","GET","script","youtube-player","Google","Video player",/play/i]
  ]) {
    const event = request({host,method,type,endpoint});
    const advice = assess(event, "shop.test");
    assert.equal(advice.basis, "Route match");
    assert.equal(advice.company, company);
    assert.equal(advice.service, RequestInspector.describe(event).name);
    assert.equal(advice.category, category);
    assert.match(advice.next, next);
    assert.ok(advice.explanation.length <= 200 && advice.next.length <= 125);
    for (const fields of [{host:"other." + host}, {type:"font"}, {method:"PATCH"}, {endpoint:"secret"}]) {
      assert.notEqual(assess(request({...event,...fields}), "shop.test").basis, "Route match");
    }
  }
});

test("company, service and suffix hints are independently bounded by local sources", () => {
  const both = assess(request({host:"WWW.YOUTUBE.COM.",endpoint:undefined}), "analytics.google.com");
  assert.equal(both.company, "Google");
  assert.equal(both.basis, "Known hostname");
  assert.match(both.explanation, /same provider/);
  const media = assess(request({host:"i.redd.it",method:"GET",type:"image"}), "shop.test");
  assert.equal(media.company, null);
  assert.equal(media.service, "Reddit images");
  assert.equal(media.basis, "Known hostname");
  const listed = assess(request({host:"visitor.clarity.ms"}), "a.clarity.ms");
  assert.equal(listed.basis, "Domain rule");
  assert.equal(listed.company, null);
  assert.equal(listed.service, null);
  assert.doesNotMatch(JSON.stringify(listed), /Microsoft|Google|provider match/i);
  const payment = assess(request({host:"www.paypal.com",endpoint:"paypal-sdk"}), "shop.test");
  assert.equal(payment.company, "PayPal");
  assert.equal(payment.service, null);
  assert.doesNotMatch(JSON.stringify(payment), /checkout/i);
  for (const [host,company,service] of [
    ["js.stripe.com","Stripe",/pricing/i],
    ["cdn.segment.com","Twilio Segment",/segment/i],
    ["connect.facebook.net","Meta",/facebook/i],
    ["a.clarity.ms","Microsoft",/clarity/i],
    ["px4.ads.linkedin.com","LinkedIn",/Insight/i]
  ]) {
    const advice = assess(request({host}), "shop.test");
    assert.equal(advice.basis, "Known hostname");
    assert.equal(advice.company, company);
    assert.match(advice.service, service);
    assert.match(advice.explanation, /unknown|unconfirmed/);
  }
});

test("lookalikes, IPs and unknown hosts cannot inherit service labels from an imported row", () => {
  for (const host of ["127.0.0.1","[::1]","localhost","www.paypał.com","analytics.google.com.evil.test",
    "google-analytics.com..","analytics.google.com:443","https://analytics.google.com/private",null,"__proto__"]) {
    const event = request({host, service:"private", company:"private", explanation:"private", area:"Advertising",
      note:"private", category:"private", url:"private", next:"private", basis:"Route match"});
    const result = assess(event, "shop.test");
    assert.equal(result.basis,"Request only");
    assert.equal(result.service,null);
    assert.equal(result.company,null);
    assert.doesNotMatch(JSON.stringify(result),/private|Google|PayPal|unknown company match|Advertising/i);
  }
  assert.match(assess(request({host:"cdn.test",type:"image",method:"GET"})).explanation,/picture|image/i);
  assert.match(assess(request({host:"shop.test",type:"xmlhttprequest"}),"shop.test").explanation,/same hostname/);
});

test("cancelled, cached, failed, redirected and unconfirmed requests retain outcome limits", () => {
  for (const [extra,pattern] of [
    [{outcome:"failed", action:"block"}, /failed/i],
    [{outcome:"cancelled",action:"block"}, /block.+cancel|cancel.+block/i],
    [{outcome:"unconfirmed",action:"block"}, /unconfirmed|unknown/i],
    [{outcome:"cached"}, /cache/i],
    [{fromCache:true}, /cache/i],
    [{outcome:"redirected",fromCache:true}, /cached redirect|redirect.*cache/i],
    [{outcome:"redirected"}, /redirect/i],
    [{status:404}, /HTTP error/i]
  ]) {
    const result = assess(request(extra),"shop.test");
    assert.equal(result.basis,"Route match");
    assert.match(result.explanation, pattern);
    if (extra.outcome === "redirected") assert.match(result.next,/redirect|destination/i);
    if (extra.outcome === "failed") assert.doesNotMatch(result.explanation,/blocked/i);
  }
});

test("page reports do not identify a service or claim fingerprinting or a transfer", () => {
  const signal = assess(request({kind:"canvas",api:"toDataURL",count:1}), "shop.test");
  assert.equal(signal.company, null);
  assert.equal(signal.service, null);
  assert.equal(signal.basis, "Page report");
  assert.match(signal.explanation, /report|imitate/i);
  assert.doesNotMatch(JSON.stringify(signal), /Google|Identity matching|Audience measurement/);
  for (const row of [null, {}, request({kind:"other"}), request({kind:"canvas",api:"unknown"})]) {
    assert.equal(assess(row).company, null);
    assert.equal(assess(row).service, null);
  }
  assert.equal(RequestInspector.version,1);
});
