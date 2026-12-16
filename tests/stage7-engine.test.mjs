import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";

const request = {
  url:"https://media.test/private?private", method:"GET", type:"image",
  tabId:8, frameId:4, documentId:"private-document", requestId:"internal", timeStamp:100
};

for (const [browser, engine] of [["Firefox", Engine], ["Chromium", ChromeEngine]]) {
  test(browser + " records independent milestones without fabricating outcomes or capturing content", () => {
    let page = engine.page("shop.test");
    const snapshot = () => engine.snapshot(page, "standard").events[0];
    const update = (phase, patch = {}) => engine.finish(page, {
      ...request, ...patch,
      get requestHeaders() { assert.fail("Read request headers"); },
      get responseHeaders() { assert.fail("Read response headers"); },
      get requestBody() { assert.fail("Read request body"); },
      get ip() { assert.fail("Read server IP"); }
    }, phase);
    assert.equal(update("send"), false);
    engine.begin(page, request, "standard");
    const before = snapshot();
    for (const patch of [{requestId:"other"}, {requestId:undefined}, {frameId:0}, {incognito:true},
      {method:"POST"}, {type:"script"}, {url:"https://other.test/"}, {timeStamp:99}]) {
      for (const phase of ["send","response","complete","redirect","error"]) assert.equal(update(phase, patch), false);
    }
    assert.deepEqual(snapshot(), before);
    assert.equal(update("send"), true);
    assert.equal(update("send"), false);
    const during = snapshot();
    assert.deepEqual(during, {...before, sendStage:true});
    assert.equal(during.outcome, "unconfirmed");
    page = JSON.parse(JSON.stringify(page)); // a sleeping worker can resume here
    assert.equal(update("response", {fromCache:false}), true);
    assert.equal(update("response"), false);
    assert.equal(update("send"), false);
    assert.deepEqual(snapshot(), {...during, responseStage:true, fromCache:false});
    assert.equal(update("error"), true);
    const end = snapshot();
    assert.deepEqual(end, {...during, responseStage:true, fromCache:false, outcome:"failed"});
    assert.equal(update("response"), false);
    assert.equal(update("send"), false);
    assert.doesNotMatch(JSON.stringify([before, during, end]), /internal|private|_request|_pending|frameId|documentId|tabId|timeStamp/);
    assert.doesNotMatch(JSON.stringify(page), /private|_pending|_request/);
  });

  test(browser + " isolates same-host redirect hops and distinguishes cached responses from send events", () => {
    const page = engine.page("shop.test");
    const next = {...request, url:"https://media.test/new", timeStamp:120};
    engine.begin(page, request, "standard");
    assert(engine.finish(page, {...request, timeStamp:105}, "send"));
    assert(engine.finish(page, {...request, statusCode:307, timeStamp:110}, "redirect"));
    assert.equal(engine.finish(page, request, "response"), false);
    engine.begin(page, next, "standard");
    assert.equal(engine.finish(page, {...request, timeStamp:109}, "send"), false);
    assert.equal(engine.finish(page, {...request, timeStamp:110}, "redirect"), false);
    assert(engine.finish(page, {...next, fromCache:true}, "response"));
    assert.equal(engine.finish(page, next, "send"), false);
    assert(engine.finish(page, {...next, fromCache:true, statusCode:200}, "complete"));
    const [a,b] = engine.snapshot(page,"standard").events;
    assert.deepEqual([a.hop, a.sendStage, a.responseStage, a.outcome], [1,true,undefined,"redirected"]);
    assert.deepEqual([b.hop, b.sendStage, b.responseStage, b.outcome], [2,undefined,true,"cached"]);
  });

  test(browser + " preserves redaction for custom methods and handles incomplete terminal details", () => {
    const page = engine.page("shop.test");
    const custom = {...request, method:"PRIVATE-VERB"};
    engine.begin(page, custom, "standard");
    assert(engine.finish(page, custom, "send"));
    assert(engine.finish(page, {requestId:custom.requestId, url:custom.url}, "error"));
    const first = engine.snapshot(page,"standard").events[0];
    assert.equal(first.method, "OTHER");
    assert.equal(first.outcome, "failed");
    assert.equal(first.sendStage, true);
    assert.doesNotMatch(JSON.stringify(page), /PRIVATE-VERB/);
    const older = engine.begin(page, request, "standard");
    delete older._pending;
    assert.equal(engine.finish(page, request, "send"), false);
    assert(engine.finish(page, request, "complete"));
  });

  test(browser + " a retry with the same ID retires the earlier pending row without inventing a redirect", () => {
    const page = engine.page("shop.test");
    const retry = {...request, timeStamp:120};
    engine.begin(page, request, "standard");
    engine.begin(page, retry, "standard");
    assert(engine.finish(page, retry, "complete"));
    assert.equal(engine.finish(page, request, "send"), false);
    assert.equal(engine.finish(page, retry, "response"), false);
    const [a,b] = engine.snapshot(page, "standard").events;
    assert.notEqual(a.chain, b.chain);
    assert.equal(a.outcome, "unconfirmed");
    assert.equal(b.outcome, "completed");
  });

  test(browser + " never infers a milestone from a completion and ignores evicted requests", () => {
    const page = engine.page("shop.test");
    engine.begin(page, request, "standard");
    engine.finish(page, {...request, statusCode:200}, "complete");
    const [entry] = engine.snapshot(page,"standard").events;
    assert.equal(entry.outcome, "completed");
    assert(!("sendStage" in entry) && !("responseStage" in entry));
    engine.begin(page, request, "standard");
    for (let i=0; i<engine.LIMIT; i++) engine.canvas(page, "shop.test", "toBlob", 1);
    assert.equal(engine.finish(page, request, "response"), false);
    assert.equal(engine.finish(page, request, "send"), false);
  });
}
