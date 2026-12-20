// Feed Firefox events to the actual blocking listener. Only the browser API is simulated.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import "../extension/policy.js";
import "../extension/navigation.js";
import "../extension/identify.js";
import "../extension/engine.js";

const source = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
const popup = {id:"pilot", url:"moz-extension://pilot/popup.html"};
const page = {tabId:11, url:"https://shop.test/", method:"GET", type:"main_frame", requestId:"1"};
const image = {...page, requestId:"2", url:"https://media.test/a?secret", type:"image", thirdParty:true};

async function commit(browser, url = page.url, documentId = crypto.randomUUID()) {
  browser.tabs.get = async () => ({url});
  await browser.runtime.onMessage.fire({type:"page"}, {
    id:"pilot", tab:{id:page.tabId, url}, url, frameId:0, documentId
  });
}

function firefox(session = {}, local = {}, setup) {
  const event = () => ({addListener(fn, filter, extras) { this.fire = fn; this.extras = extras; }});
  const store = data => ({
    get: async () => structuredClone(data),
    set: async values => Object.assign(data, structuredClone(values)),
    remove: async key => delete data[key]
  });
  const browser = {
    runtime:{id:"pilot", onMessage:event(), getURL:path => "moz-extension://pilot/" + path},
    tabs:{onUpdated:event(), onRemoved:event(), get: async () => ({url:page.url})},
    permissions:{contains: async () => true},
    storage:{local:store(local), session:store(session)},
    webRequest:{onBeforeRequest:event(), onCompleted:event(), onBeforeRedirect:event(), onErrorOccurred:event(),
      onSendHeaders:event(), onResponseStarted:event()},
    action:{setBadgeText: async () => {}}
  };
  setup?.(browser);
  vm.runInNewContext(source, { browser, TabNavigation, Engine, RequestInspector, Policy, crypto, setTimeout,
    Receipts:{create:snapshot => snapshot} });
  const before = browser.webRequest.onBeforeRequest.fire;
  const command = (type, data) => browser.runtime.onMessage.fire({type, tabId:page.tabId, ...data}, popup);
  const state = () => command("state");
  const change = async (type, data) => {
    const {pageId,site} = await state();
    return command(type, {site,pageId,eventId:2,...data});
  };
  return {browser,before,state,change};
}

test("Firefox observes browser stages without requesting headers or restoring cleared activity", async () => {
  const {browser,before,state,change} = firefox();
  const {onSendHeaders, onResponseStarted} = browser.webRequest;
  assert.equal(onSendHeaders.extras, undefined);
  assert.equal(onResponseStarted.extras, undefined);
  await before(page);
  await before(image);
  onSendHeaders.fire({...image, tabId:12});
  onResponseStarted.fire({...image, incognito:true});
  const initial = (await state()).events.at(-1);
  assert.equal(initial.sendStage, undefined);
  assert.equal(initial.responseStage, undefined);
  onSendHeaders.fire(image);
  onResponseStarted.fire(image);
  const live = (await state()).events.at(-1);
  assert.equal(live.sendStage, true);
  assert.equal(live.responseStage, true);
  assert.equal(live.outcome, "unconfirmed");
  assert(!("_pending" in live));
  await change("clear");
  onSendHeaders.fire(image);
  onResponseStarted.fire(image);
  assert.equal((await state()).events.length, 0);
});

test("Firefox blocks only the selected pattern in this tab, including over site and one-time allowances", async () => {
  const {browser,before,state,change} = firefox({}, {mode:"strict"});
  await before(page);
  assert((await before(image)).cancel);
  browser.webRequest.onErrorOccurred.fire({...image, error:"NS_ERROR_ABORT"});
  await change("once");
  assert((await state()).grant);
  await assert.rejects(change("blockMatch", {eventId:1}));
  await assert.rejects(change("blockMatch", {pageId:"stale"}));
  await change("blockMatch");
  assert.equal((await state()).grant, null);
  await assert.rejects(change("once"));
  await change("rule", {host:"media.test",rule:"allow"});
  await change("mode", {mode:"standard"});
  assert((await before({...image, url:"http://media.test:1234/change"})).cancel);
  assert.equal((await state()).events.at(-1).reason, "tab");
  for (const patch of [{method:"POST"}, {type:"script"}, {url:"https://sub.media.test/"}, {tabId:12}]) {
    assert(!(await before({...image, ...patch})).cancel);
  }
  await before({...page,url:"https://other.test"});
  await commit(browser, "https://other.test");
  assert(!(await before(image)).cancel);
  await before(page);
  await commit(browser);
  await change("clear");
  assert((await before(image)).cancel);
  const [block] = (await state()).blocks;
  assert.deepEqual(structuredClone(block), {site:"shop.test",host:"media.test",method:"GET",type:"image"});
  await assert.rejects(change("removeBlock", {block:{...block, host:"another.test"}}));
  await change("removeBlock", {block});
  assert(!(await before(image)).cancel);
});

test("Firefox session blocks survive suspension and stay outside the page log until tab closure", async () => {
  const session = {};
  const first = firefox(session);
  await first.before(page);
  await first.before(image);
  await first.change("blockMatch");
  await assert.rejects(first.change("blockMatch"));
  const restarted = firefox(session);
  await restarted.before(page);
  assert((await restarted.before(image)).cancel);
  restarted.browser.tabs.onRemoved.fire(page.tabId);
  assert.equal((await restarted.state()).blocks.length, 0);
  assert(!(await firefox(session).before(image)).cancel);
});

test("Firefox refuses to promise a new block without access and keeps protection on failed removal", async () => {
  const {browser,before,state,change} = firefox();
  await before(page);
  await before(image);
  browser.permissions.contains = async () => false;
  assert.equal((await state()).events.at(-1).canBlock, false);
  await assert.rejects(change("blockMatch"));
  browser.permissions.contains = async () => true;
  await change("blockMatch");
  const [block] = (await state()).blocks;
  browser.storage.session.remove = async () => { throw new Error("unavailable"); };
  await assert.rejects(change("removeBlock", {block}));
  assert.equal((await state()).blocks.length, 1);
  assert((await before(image)).cancel);
});

test("a pending Firefox revoke keeps blocking until session storage confirms the change", async () => {
  const {browser,before,state,change} = firefox();
  await before(page);
  await before(image);
  await change("blockMatch");
  const [block] = (await state()).blocks;
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  browser.storage.session.remove = () => {
    started.resolve();
    return pending.promise;
  };
  const revoking = change("removeBlock", {block});
  await started.promise;
  assert((await before(image)).cancel);
  pending.resolve();
  await revoking;
  assert(!(await before(image)).cancel);
});

const failStorage = async () => { throw new Error("Storage unavailable"); };
const settle = () => new Promise(resolve => setTimeout(resolve, 120));

test("Firefox never restores a consumed or legacy grant, even if the session write fails", async () => {
  const session = {}, local = {mode:"strict"};
  const {browser, before, state, change} = firefox(session, local);
  await before(page);
  await before(image);
  browser.webRequest.onErrorOccurred.fire({...image, error:"NS_ERROR_ABORT"});
  await change("once");
  await settle();
  assert.ok((await state()).grant);
  assert(!("grant" in session["page:11"]));
  const legacy = structuredClone(session);
  legacy["page:11"].grant = (await state()).grant;
  assert((await firefox(legacy, local).before(image)).cancel);
  browser.storage.session.set = failStorage;
  assert(!(await before(image)).cancel);
  await settle();
  assert((await state()).storageWarning);
  assert(!session["page:11"]);
  assert((await firefox(session, local).before(image)).cancel);
});

test("Firefox Clear waits for earlier writes and session removal and refuses to claim failed cleanup", async () => {
  const session = {};
  const {browser, before, state, change} = firefox(session);
  const started = Promise.withResolvers(), writing = Promise.withResolvers();
  browser.storage.session.set = async values => {
    const copy = structuredClone(values);
    started.resolve();
    await writing.promise;
    Object.assign(session, copy);
  };
  await before(page);
  await before(image);
  await started.promise;
  const removing = Promise.withResolvers(), removed = Promise.withResolvers();
  browser.storage.session.remove = async key => {
    removing.resolve();
    await removed.promise;
    delete session[key];
  };
  let done = false;
  const clearing = change("clear").then(() => { done = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert(!done);
  writing.resolve();
  await removing.promise;
  assert(!done);
  removed.resolve();
  await clearing;
  assert.equal((await firefox(session).state()).events.length, 0);
  await before(image);
  await settle();
  browser.storage.session.remove = failStorage;
  browser.storage.session.set = failStorage;
  await assert.rejects(change("clear"), /clear|remove|erase/i);
  assert((await state()).storageWarning);
});

test("Firefox failed settings writes leave active decisions, saved settings and grants unchanged", async () => {
  const local = {mode:"strict",rules:[{site:"shop.test",host:"other.test",rule:"block"}]};
  const {browser, before, state, change} = firefox({}, local);
  await before(page);
  await before(image);
  browser.webRequest.onErrorOccurred.fire({...image, error:"NS_ERROR_ABORT"});
  await change("once");
  browser.storage.local.set = failStorage;
  for (const [type,values] of [["mode",{mode:"standard"}],["resetAll",{}],
    ["rule",{host:"media.test",rule:"allow"}],["rule",{host:"other.test",rule:null}]]) {
    await assert.rejects(change(type, values));
    const current = await state();
    assert.equal(current.mode, "strict");
    assert.deepEqual(structuredClone(current.rules), local.rules);
    assert(current.grant);
  }
  assert(!(await before(image)).cancel);
  assert((await before(image)).cancel);
  assert((await firefox({},local).before(image)).cancel);
});

test("Firefox serialises overlapping site changes and publishes each only after a successful save", async () => {
  const local = {mode:"strict"};
  const {browser, before, state, change} = firefox({}, local);
  await before(page);
  await before(image);
  await before({...image,url:"https://other.test/a",requestId:"3"});
  const started = Promise.withResolvers(), writing = Promise.withResolvers();
  let calls = 0;
  browser.storage.local.set = async values => {
    calls++;
    started.resolve();
    await writing.promise;
    Object.assign(local, structuredClone(values));
  };
  const first = change("rule",{host:"media.test",rule:"allow"});
  await started.promise;
  const second = change("rule",{host:"other.test",rule:"allow"});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls,1);
  assert((await before(image)).cancel);
  writing.resolve();
  await Promise.all([first,second]);
  assert.equal(calls,2);
  assert(!(await before(image)).cancel);
  assert.equal(local.rules.length,2);
  assert.deepEqual(structuredClone((await state()).rules),local.rules);
});

for (const area of ["local","session"]) {
  test("Firefox continues decisions and recovers after a failed " + area + " startup read", async () => {
    let offline = true;
    const session = {"blocks:11":[{site:"shop.test",host:"media.test",method:"GET",type:"image"}]};
    const local = {mode:"strict",rules:[{site:"shop.test",host:"other.test",rule:"allow"}]};
    const {before, state, change} = firefox(session, local, browser => {
      const get = browser.storage[area].get;
      browser.storage[area].get = (...args) => offline ? failStorage() : get(...args);
    });
    await before(page);
    assert((await before(image)).cancel);
    const warning = area === "local" ? "settingsWarning" : "blocksWarning";
    assert((await state())[warning]);
    assert.equal((await state()).mode, "strict");
    if (area === "local") await assert.rejects(change("resetAll"));
    else await assert.rejects(change("blockMatch"));
    offline = false;
    const restored = await state();
    assert(!restored[warning]);
    assert(restored.partial);
    assert.equal(restored.blocks.length,1);
    assert.equal(restored.events.length,2);
    assert(!(await before({...image,url:"https://other.test/a",requestId:"3"})).cancel);
    assert((await before(image)).cancel);
    assert.equal((await state()).events.at(-1).reason,"tab");
  });
}

test("Firefox records permission gaps through re-grant and revokes temporary allowances", async () => {
  let access = true;
  const {browser,before,state,change} = firefox({}, {mode:"strict"}, browser => {
    browser.permissions.contains = async () => access;
    browser.permissions.onRemoved = {addListener(fn) { this.fire = fn; }};
    browser.permissions.onAdded = {addListener(fn) { this.fire = fn; }};
    browser.runtime.getManifest = () => ({version:"0.7.0"});
  });
  await before(page);
  await before(image);
  browser.webRequest.onErrorOccurred.fire({...image, error:"NS_ERROR_ABORT"});
  await change("once");
  assert(!(await state()).partial);
  access = false;
  await browser.permissions.onRemoved.fire();
  const missing = await change("receipt");
  assert(missing.partial && !missing.fullHostAccess);
  assert.equal((await state()).grant,null);
  await assert.rejects(change("once"));
  access = true;
  await browser.permissions.onAdded.fire();
  const restored = await change("receipt");
  assert(restored.partial && restored.fullHostAccess);
  assert((await before(image)).cancel);
  await before(page);
  await commit(browser);
  assert(!(await state()).partial);
});

test("Firefox startup waits for access without marking a complete restored page partial", async () => {
  const session = {"page:11":Engine.page("shop.test")};
  const lookup = Promise.withResolvers();
  const {state} = firefox(session, {}, browser => {
    browser.permissions.contains = () => lookup.promise;
  });
  const pending = state();
  await new Promise(resolve => setImmediate(resolve));
  lookup.resolve(true);
  const restored = await pending;
  assert.equal(restored.pageId, session["page:11"].pageId);
  assert.equal(restored.partial, false);
});

test("Firefox keeps the active page's tab block through uncommitted, 204 and failed navigations", async () => {
  const {before, browser, state, change} = firefox();
  await before(page);
  await before(image);
  await change("blockMatch");
  const start = await state();
  const target = {...page,url:"https://other.test/",requestId:"uncommitted"};
  await before(target);
  assert((await before({...image,requestId:"pending"})).cancel);
  browser.webRequest.onCompleted.fire({...target,statusCode:204});
  assert((await before({...image,requestId:"after"})).cancel);
  assert.equal((await state()).pageId,start.pageId);
  const cancelled = {...target,requestId:"abandoned"};
  await before(cancelled);
  browser.webRequest.onErrorOccurred.fire({...cancelled,error:"NS_ERROR_ABORT"});
  assert((await before({...image,requestId:"afterCancel"})).cancel);
  assert.equal((await state()).pageId,start.pageId);
  assert(!(await state()).events.some(e=>e.host==="other.test"));
});

test("Firefox starts a fresh, partial timeline and drops grants on same-host restore", async () => {
  const {before, browser, state, change} = firefox({}, {mode:"strict"});
  await before(page);
  await before(image);
  browser.webRequest.onErrorOccurred.fire({...image,error:"NS_ERROR_ABORT"});
  await change("once");
  const old = await state();
  await browser.runtime.onMessage.fire({type:"page",restored:true},
    {id:"pilot",tab:{id:page.tabId,url:page.url},url:page.url,documentId:"restored",frameId:0});
  const next = await state();
  assert.notEqual(next.pageId,old.pageId);
  assert.equal(next.grant,null);
  assert.equal(next.events.length,0);
  assert(next.partial && next.instrumented);
  assert((await before(image)).cancel);
});

test("Firefox rejects delayed canvas batches from each frame after Clear", async () => {
  const {before, browser, state, change} = firefox();
  await before(page);
  const send = (frameId,started) => browser.runtime.onMessage.fire({type:"canvas",api:"toBlob",count:2,started},
    {id:"pilot",url:page.url,tab:{id:page.tabId,url:page.url},frameId});
  const old = Date.now()-500;
  await send(1,old);
  assert.equal((await state()).events.at(-1).kind,"canvas");
  await change("clear");
  await send(0,old);
  await send(1,old);
  assert.equal((await state()).events.length,0);
  await send(1,Date.now()+1);
  assert.equal((await state()).events.at(-1).count,2);
});

test("Firefox evaluates early top-frame resources against the new document even if the tab URL lags", async () => {
  const {before,browser,change,state} = firefox();
  await before(page);
  await commit(browser);
  await before(image);
  await change("blockMatch");
  const previous = "https://previous.test/";
  await before({...page,url:previous,requestId:"leaving"});
  await commit(browser,previous);
  const previousPage = await state();
  await before({...page,requestId:"return"});
  const early = {...image,requestId:"early",frameId:0,documentUrl:page.url};
  assert((await before(early)).cancel);
  browser.webRequest.onErrorOccurred.fire({...early,error:"NS_ERROR_ABORT"});
  assert.equal((await state()).events.length, previousPage.events.length);
  await commit(browser);
  const current = await state();
  assert.equal(current.events.at(-1).reason, "tab");
  assert.equal(current.events.at(-1).outcome, "cancelled");
});

test("Firefox keeps a new document's first resource through a same-host reload", async () => {
  const {before,browser,state} = firefox();
  await before(page);
  await commit(browser);
  const first = await state();
  await before({...page,requestId:"reload"});
  const early = {...image,requestId:"early",frameId:0,documentUrl:page.url,documentId:"next"};
  await before(early);
  browser.webRequest.onResponseStarted.fire({...early,statusCode:200});
  browser.webRequest.onCompleted.fire({...early,statusCode:200});
  assert.equal((await state()).events.length,first.events.length);
  await commit(browser, page.url,"next");
  const current = await state();
  assert.notEqual(current.pageId,first.pageId);
  assert.equal(current.events.at(-1).host,"media.test");
  assert.equal(current.events.at(-1).outcome,"completed");
  assert(current.events.at(-1).responseStage);
});

test("Firefox Clear persists the drawing reset before immediate suspension", async () => {
  const session = {};
  let reset;
  const first = firefox(session);
  first.browser.tabs.sendMessage = async (id, msg) => { reset = {id, ...msg}; };
  await first.before(page);
  await first.before(image);
  const sender = {id:"pilot", tab:{id:page.tabId}, url:page.url, frameId:0};
  const queued = {type:"canvas", api:"toBlob", count:3, started:Date.now()-500};
  await first.change("clear");
  assert.equal(reset.id, page.tabId);
  assert.equal(reset.type, "resetCanvas");
  assert.ok(reset.epoch);
  // Restart from exactly what was durable at acknowledgement, before the
  // ordinary 75 ms flush can run. No original event page shares this store.
  const durable = structuredClone(session);
  const restarted = firefox(durable);
  await restarted.browser.runtime.onMessage.fire(queued, sender);
  assert.equal((await restarted.state()).events.length, 0);
  assert.equal(durable["page:11"].canvasEpoch, reset.epoch);
  assert(!("grant" in durable["page:11"]));
  await restarted.browser.runtime.onMessage.fire({...queued, count:1, started:Date.now(), epoch:reset.epoch}, sender);
  const {events} = await restarted.state();
  assert.equal(events.length, 1);
  assert.equal(events[0].count, 1);
});

test("only the Firefox Trace page can request the mode sample without other tab data", async () => {
  const {browser} = firefox({}, {mode:"strict"});
  const trace = {id:popup.id, url:"moz-extension://pilot/trace.html#11.test"};
  const sample = (sender, type = "traceMode") => browser.runtime.onMessage.fire({type,tabId:11}, sender);
  assert.equal(await sample(trace), "strict");
  assert.equal(await sample({...trace,url:page.url}),undefined);
  assert.equal(await sample({...trace,id:"different"}),undefined);
  assert.equal(await sample(trace,"state"),undefined);
  const broken = firefox({}, {}, api => {api.storage.local.get = async () => { throw Error("Unavailable"); };});
  assert.equal(await broken.browser.runtime.onMessage.fire({type:"traceMode"},trace),null);
});

test("Firefox binds Undo to one committed block and keeps the cursor out of signed data", async () => {
  const {browser,before,state,change} = firefox();
  await before(page);
  await commit(browser);
  await before(image);
  await change("blockMatch");
  const {check} = await state();
  assert.equal(check.from,3);
  assert.equal(check.source,2);
  const {token} = check;
  await assert.rejects(change("undoBlock",{token:"another"}));
  assert((await before({...image,requestId:"3"})).cancel);
  await change("undoBlock",{token});
  assert.equal((await state()).check.undo,4);
  assert(!(await before({...image,requestId:"4"})).cancel);
  browser.runtime.getManifest = () => ({version:"0.11.0"});
  assert(!("check" in await change("receipt")));
  await change("blockMatch");
  await assert.rejects(change("undoBlock",{token}));
  await change("clear");
  assert(!(await state()).check);
  assert.equal((await state()).blocks.length,1);
});

test("a guided Firefox confirmation cannot cross a pending same-site navigation", async () => {
  const {before,browser,state,change} = firefox();
  await before(page);
  await commit(browser);
  await before(image);
  const initial = await state();
  await before({...page,requestId:"reload",url:"https://shop.test/second"});
  browser.tabs.get = async () => ({url:"https://shop.test/second"});
  await before({...image,requestId:"early",frameId:0,documentUrl:"https://shop.test/second",documentId:"next"});
  await assert.rejects(change("blockMatch",{guided:true,pageId:initial.pageId}));
  await commit(browser, "https://shop.test/second","next");
  assert.equal((await state()).blocks.length,0);
});
