// Simulate API failures and permission transitions without changing an actual
// browser profile. Exercise the worker's public message and event interfaces.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/navigation.js";
import "../extension/identify.js";
import "../chrome/rules.js";
import "../chrome/engine.js";

const source = readFileSync(new URL("../chrome/background.js", import.meta.url), "utf8");
const tab = { id: 12, url: "https://shop.test/private-path" };
const popup = { id: "pilot", url: "chrome-extension://pilot/popup.html" };
const script = { id: "pilot", tab, frameId: 0, documentId: "page1", url: tab.url };

function createWorker(options = {}) {
  const event = () => ({ addListener(fn, filter, extras) { this.fire = fn; this.extras = extras; } });
  const stored = {};
  let session = [], dynamic = [ChromeRules.strict()];
  const dnr = {
    DYNAMIC_RULESET_ID: "_dynamic", SESSION_RULESET_ID: "_session",
    getEnabledRulesets: async () => ["standard"],
    getDynamicRules: async () => dynamic,
    getSessionRules: async () => session,
    getMatchedRules: async () => { throw new Error("No activeTab"); },
    async updateSessionRules({ removeRuleIds, addRules }) {
      if (options.rejectSession) throw new Error("Chrome refused the edit");
      session = session.filter(r => !removeRuleIds.includes(r.id)).concat(addRules);
    },
    async updateDynamicRules({ addRules }) {
      if (options.rejectMode) throw new Error("Chrome refused the edit");
      dynamic = addRules;
    }
  };
  const chrome = {
    declarativeNetRequest: dnr,
    tabs: {
      query: async () => [tab], get: async () => tab, onRemoved: event(), onUpdated: event(),
      sendMessage: async (id, _, target) => id === tab.id && target.documentId === script.documentId &&
        target.frameId === 0 && !options.stale
    },
    webRequest: { onBeforeRequest: event(), onBeforeRedirect: event(), onCompleted: event(), onErrorOccurred: event(),
      onSendHeaders: event(), onResponseStarted: event() },
    storage: { session: {
      async get() {
        if (options.readFailure) throw new Error("Storage unavailable");
        return structuredClone(stored);
      },
      async set(data) {
        if (options.writeFailure) throw new Error("Storage full");
        Object.assign(stored, structuredClone(data));
      },
      remove: async keys => keys.forEach(key => delete stored[key])
    }},
    runtime: {
      id: "pilot", getURL: name => "chrome-extension://pilot/" + name,
      onMessage: event(), onInstalled: event(), getManifest: () => ({ version: "0.2.0" })
    },
    permissions: { contains: async () => !options.denied, onRemoved: event(), onAdded: event() }
  };
  const context = vm.createContext({
    BuildTarget: options.target || {browser:"Chrome", policyVersion:"chrome-1"},
    chrome, TabNavigation, setTimeout, clearTimeout, crypto, importScripts() {}, Policy, RequestInspector, ChromeRules, ChromeEngine,
    Receipts: { create: snapshot => ({ snapshot }) }
  });
  vm.runInContext(source, context);
  const send = (type, fields = {}) => new Promise(resolve => {
    const async = chrome.runtime.onMessage.fire({ type, tabId: tab.id, ...fields }, popup, resolve);
    assert.equal(async, true);
  });
  const state = async () => {
    const result = await send("state");
    assert(result.ok, result.error);
    return result.value;
  };
  const change = async (type, fields = {}) => {
    const { pageId, site } = await state();
    return send(type, { pageId, site, eventId: 2, ...fields });
  };
  chrome.webRequest.onBeforeRequest.fire({ tabId: tab.id, url: tab.url, type: "main_frame", method: "GET", requestId: "1" });
  chrome.runtime.onMessage.fire({ type: "page" }, script, () => {});
  const image = { tabId: tab.id, frameId: 0, url: "https://media.test/a?secret", type: "image",
    method: "GET", documentId: script.documentId, requestId: "2" };
  chrome.webRequest.onBeforeRequest.fire(image);
  chrome.webRequest.onErrorOccurred.fire({ ...image, error: "unrelated failure" });
  return { chrome, dnr, state, change, stored };
}

test("the Chromium worker identifies the selected build and policy on a receipt", async () => {
  for (const [browser, policyVersion] of [["Chrome", "chrome-1"], ["Microsoft Edge", "edge-1"]]) {
    const { change } = createWorker({target:{browser, policyVersion}});
    const { snapshot } = (await change("receipt")).value;
    assert.equal(snapshot.browser, browser);
    assert.equal(snapshot.policyVersion, policyVersion);
  }
});

test("Chrome and Edge keep browser stages scoped to the observed tab and document without header access", async () => {
  for (const [browser, policyVersion] of [["Chrome", "chrome-1"], ["Microsoft Edge", "edge-1"]]) {
    const {chrome, state, change} = createWorker({target:{browser, policyVersion}});
    const {onSendHeaders, onResponseStarted, onBeforeRequest} = chrome.webRequest;
    assert.equal(onSendHeaders.extras, undefined);
    assert.equal(onResponseStarted.extras, undefined);
    const request = {tabId:tab.id, frameId:0, documentId:script.documentId,
      requestId:"stage", url:"https://media.test/a?secret", type:"image", method:"GET"};
    onBeforeRequest.fire(request);
    onSendHeaders.fire({...request, documentId:"other"});
    onSendHeaders.fire({...request, tabId:8});
    onResponseStarted.fire({...request, incognito:true});
    const initial = (await state()).events.at(-1);
    assert.equal(initial.sendStage, undefined);
    assert.equal(initial.responseStage, undefined);
    onSendHeaders.fire(request);
    onResponseStarted.fire(request);
    const {snapshot} = (await change("receipt")).value;
    const event = snapshot.events.at(-1);
    assert.equal(event.sendStage, true);
    assert.equal(event.responseStage, true);
    assert.equal(event.outcome, "unconfirmed");
    assert.doesNotMatch(JSON.stringify(snapshot), /_request|_pending|secret|documentId/);
    assert((await change("clear")).ok);
    onSendHeaders.fire(request);
    onResponseStarted.fire(request);
    assert.equal((await state()).events.length, 0);
  }
});

test("Chrome worker rejects page control messages and stale grants", async () => {
  const options = {};
  const { chrome, state, change } = createWorker(options);
  assert.equal((await state()).events.at(-1).canAllow, true);
  assert.equal(chrome.runtime.onMessage.fire({ type: "mode", mode: "standard", tabId: tab.id }, script,
    () => assert.fail("Command should be ignored")), undefined);
  assert.equal((await state()).mode, "strict");
  assert(!(await change("allow", { pageId: "another" })).ok);
  options.stale = true;
  assert(!(await change("allow")).ok);
  assert.equal((await state()).grant, null);
});

test("failed changes preserve installed Chrome controls and give the caller an error", async () => {
  const options = { rejectSession: true };
  const { state, change } = createWorker(options);
  assert(!(await change("allow")).ok);
  assert.equal((await state()).grant, null);
  options.rejectSession = false;
  assert((await change("allow")).ok);
  options.rejectSession = true;
  assert(!(await change("revoke")).ok);
  assert(!(await change("clear")).ok);
  assert.equal((await state()).grant.host, "media.test");
  options.rejectSession = false;
  options.rejectMode = true;
  assert(!(await change("mode", { mode: "standard" })).ok);
  assert.equal((await state()).mode, "strict");
  assert.equal((await state()).grant, null);
});

test("website access gaps survive restoration and remain in exported metadata", async () => {
  const options = {};
  const { chrome, state, change } = createWorker(options);
  assert((await change("allow")).ok);
  options.denied = true;
  chrome.permissions.onRemoved.fire();
  assert.equal((await state()).access, false);
  assert.equal((await state()).grant, null);
  options.denied = false;
  chrome.permissions.onAdded.fire();
  const { snapshot } = (await change("receipt")).value;
  assert(snapshot.partial && snapshot.fullHostAccess);
  assert.doesNotMatch(JSON.stringify(snapshot), /secret|private-path|_request|pageId|canAllow/);
});

test("storage failure cannot disable the Chrome rule engine", async () => {
  const { state, change } = createWorker({ readFailure: true, writeFailure: true });
  const result = await state();
  assert.equal(result.mode, "strict");
  assert(result.partial && result.storageWarning);
  assert((await change("allow")).ok);
  assert((await change("clear")).ok);
  assert.equal((await state()).events.length, 0);
  assert.equal((await state()).grant, null);
});

test("a late Chrome completion cannot restore an entry after Clear", async () => {
  const { chrome, state, change } = createWorker();
  const request = { tabId: tab.id, frameId: 0, documentId: script.documentId,
    requestId: "slow", method: "GET", type: "image", url: "https://slow.test/pixel" };
  chrome.webRequest.onBeforeRequest.fire(request);
  assert.equal((await state()).events.at(-1).host, "slow.test");
  assert((await change("clear")).ok);
  chrome.webRequest.onCompleted.fire(request);
  assert.equal((await state()).events.length, 0);
});

test("rule feedback stays separate from observed events, including when unavailable", async () => {
  const { dnr, change, state } = createWorker();
  assert(!(await change("matches")).ok);
  dnr.getMatchedRules = async ({ tabId }) => {
    assert.equal(tabId, tab.id);
    return { rulesMatchedInfo: ["standard", "_dynamic", "_dynamic", "_session"].map(rulesetId =>
      ({ tabId, rule: { rulesetId, ruleId: 1 }, timeStamp: Date.now() })) };
  };
  const counts = (await change("matches")).value;
  assert.deepEqual({ ...counts }, { standard: 1, strict: 2, allow: 1 });
  assert.equal((await state()).events[1].outcome, "failed");
  assert.equal((await change("receipt")).value.snapshot.events.length, 2);
});

test("a matching tab block revokes a grant and remains through mode changes and clearing", async () => {
  const { state, change, dnr, chrome } = createWorker();
  assert((await change("allow")).ok);
  assert(!(await change("blockMatch", {pageId:"stale"})).ok);
  assert(!(await change("blockMatch", {eventId:1})).ok);
  assert((await change("blockMatch")).ok);
  const current = await state();
  assert.equal(current.grant, null);
  assert.equal(current.events[1].canAllow, false);
  assert(!(await change("allow")).ok);
  assert(!(await change("blockMatch")).ok);
  assert.deepEqual(structuredClone(current.blocks), [{ site:"shop.test", host:"media.test", type:"image", method:"GET" }]);
  assert.doesNotMatch(JSON.stringify((await change("receipt")).value), /blocks|canBlock|canAllow|secret/);
  const [block] = await dnr.getSessionRules();
  assert.equal(block.action.type, "block");
  dnr.getMatchedRules = async () => ({rulesMatchedInfo:[{rule:{rulesetId:"_session",ruleId:block.id}}]});
  const counts = (await change("matches")).value;
  assert.equal(counts.block, 1);
  assert.equal(counts.allow, 0);
  assert((await change("revoke")).ok);
  assert((await change("clear")).ok);
  assert((await change("mode", {mode:"standard"})).ok);
  assert.equal((await state()).blocks.length, 1);
  chrome.tabs.onRemoved.fire(tab.id);
  assert.equal((await state()).blocks.length, 0);
});

test("Chrome isolates session blocks from unrelated exceptions and rejected edits", async () => {
  const options = {stale:true};
  const { state, change, chrome } = createWorker(options);
  assert(!(await change("blockMatch")).ok);
  options.stale = false;
  assert((await change("allow")).ok);
  chrome.webRequest.onBeforeRequest.fire({ tabId:tab.id, url:"https://media.test/form", method:"POST",
    documentId:script.documentId, type:"xmlhttprequest", frameId:0, requestId:"3" });
  assert((await change("blockMatch", {eventId:3})).ok);
  assert.equal((await state()).grant.host, "media.test");
  const [block] = (await state()).blocks;
  assert.equal(block.method, "POST");
  assert(!(await change("removeBlock", {block:{...block,method:"GET"}})).ok);
  options.rejectSession = true;
  assert(!(await change("removeBlock", {block})).ok);
  assert.equal((await state()).blocks.length, 1);
  options.rejectSession = false;
  assert((await change("removeBlock", {block})).ok);
  assert.equal((await state()).blocks.length, 0);
  assert.equal((await state()).grant.host, "media.test");
});

test("204 and abandoned navigations leave Chromium activity attached to the active document", async () => {
  for (const result of ["noContent", "aborted", "pending"]) {
    const {chrome,state,change}=createWorker();
    const initial = await state();
    const nav = {tabId:tab.id, requestId:"nav",type:"main_frame",method:"GET",frameId:0,url:"https://other.test/"};
    chrome.webRequest.onBeforeRequest.fire(nav);
    if (result==="noContent") chrome.webRequest.onCompleted.fire({...nav,statusCode:204});
    if (result==="aborted") chrome.webRequest.onErrorOccurred.fire(nav);
    const request = {...nav,type:"image",requestId:"continued",url:"https://media.test/b",documentId:script.documentId};
    chrome.webRequest.onBeforeRequest.fire(request);
    chrome.webRequest.onCompleted.fire({...request,statusCode:200});
    const current = await state();
    assert.equal(current.pageId,initial.pageId);
    const {snapshot}= (await change("receipt")).value;
    assert.equal(snapshot.site, "shop.test");
    assert.deepEqual(Array.from(snapshot.events, e=>e.host), ["shop.test","media.test","media.test"]);
  }
});

test("canvas reports queued before Clear cannot re-enter Chromium snapshots", async () => {
  const {chrome,state,change}=createWorker();
  const report = {type:"canvas",api:"toDataURL",count:1,started:Date.now()-1000};
  chrome.runtime.onMessage.fire(report,script,()=>{});
  assert.equal((await state()).events.at(-1).kind,"canvas");
  assert((await change("clear")).ok);
  chrome.runtime.onMessage.fire(report,script,()=>{});
  assert.equal((await state()).events.length,0);
  chrome.runtime.onMessage.fire({...report,started:Date.now()+1},script,()=>{});
  assert.equal((await state()).events.length,1);
});

test("Chromium records early subresources on the pending document, keeping only its own redirect chain", async () => {
  const {chrome,state,change} = createWorker();
  const original = await state();
  const nav = {tabId:tab.id,method:"GET",type:"main_frame",frameId:0,url:"https://other.test/",requestId:"redirect"};
  const {onBeforeRequest,onBeforeRedirect,onCompleted,onSendHeaders} = chrome.webRequest;
  onBeforeRequest.fire(nav);
  onBeforeRedirect.fire({...nav,statusCode:307,redirectUrl:tab.url});
  const destination = {...nav,url:tab.url};
  onBeforeRequest.fire(destination);
  onCompleted.fire({...destination,statusCode:200});
  const early = {...nav,url:"https://early.test/",requestId:"early",type:"image",documentId:"next"};
  onBeforeRequest.fire(early);
  onSendHeaders.fire(early);
  onCompleted.fire({...early,statusCode:200});
  assert.equal((await state()).events.length,original.events.length);
  chrome.runtime.onMessage.fire({type:"page"},{...script,documentId:"next"},()=>{});
  const {snapshot} = (await change("receipt")).value;
  assert.deepEqual(Array.from(snapshot.events,e=>[e.host,e.outcome]), [
    ["other.test","redirected"],["shop.test","completed"],["early.test","completed"]
  ]);
  assert(snapshot.events[2].sendStage);
});

test("Chromium Clear reports a double storage failure and accepts a confirmed fallback deletion", async () => {
  const {chrome, state, change, stored} = createWorker({writeFailure:true});
  const key = "page:" + tab.id;
  stored[key] = {events:structuredClone((await state()).events)};
  const remove = chrome.storage.session.remove;
  chrome.storage.session.remove = async () => { throw new Error("Storage unavailable"); };
  const failed = await change("clear");
  assert.equal(failed.ok, false);
  assert.match(failed.error, /clear/i);
  assert.ok(stored[key].events.length);
  assert((await state()).storageWarning);
  chrome.storage.session.remove = remove;
  assert((await change("clear")).ok);
  assert(!(key in stored));
  assert.equal((await state()).events.length, 0);
});

test("Chromium Clear stores the reset sent to frames and accepts only the latest drawing epoch", async () => {
  const {chrome, state, change, stored} = createWorker();
  const resets = [];
  chrome.tabs.sendMessage = async (id, msg) => { resets.push({id, ...msg}); };
  assert((await change("clear")).ok);
  assert((await change("clear")).ok);
  const [previous, current] = resets;
  assert.equal(current.type, "resetCanvas");
  assert.equal(current.id, tab.id);
  assert.ok(current.epoch);
  assert.notEqual(previous.epoch, current.epoch);
  assert.equal(stored["page:" + tab.id].canvasEpoch, current.epoch);
  const report = {type:"canvas", api:"toDataURL", count:1, started:Date.now()};
  chrome.runtime.onMessage.fire({...report, epoch:previous.epoch}, script, () => {});
  assert.equal((await state()).events.length, 0);
  chrome.runtime.onMessage.fire({...report, epoch:current.epoch}, script, () => {});
  assert.equal((await state()).events.length, 1);
});

test("Chromium Trace can sample the protection mode without gaining popup commands",async () => {
  const {chrome,change} = createWorker();
  const sender = {id:popup.id,url:"chrome-extension://pilot/trace.html#12.test"};
  const sample = () => new Promise(resolve => {
    assert.equal(chrome.runtime.onMessage.fire({type:"traceMode"},sender,resolve),true);
  });
  assert.equal(await sample(),"strict");
  assert((await change("mode",{mode:"standard"})).ok);
  assert.equal(await sample(),"standard");
  for (const [type,source] of [["state",sender],["mode",sender],["traceMode",script],["traceMode",{...sender,id:"unrelated"}]]) {
    assert.equal(chrome.runtime.onMessage.fire({type,tabId:12},source,assert.fail),undefined);
  }
});

test("Chromium excludes starts queued during a block or undo, and rejects a stale reversal", async () => {
  const {dnr, chrome, change, state} = createWorker();
  const edit = dnr.updateSessionRules;
  let id = 2;
  const start = () => chrome.webRequest.onBeforeRequest.fire({
    tabId:tab.id, url:"https://media.test/another", frameId:0,
    documentId:script.documentId, type:"image", method:"GET", requestId:String(++id)
  });
  dnr.updateSessionRules = async request => {
    start();
    await edit(request);
  };
  assert((await change("blockMatch")).ok);
  let {check} = await state();
  assert.equal(check.source,2);
  assert.equal(check.from,4);
  start(); // 4 is the first start after confirmation
  const {token} = check;
  assert(!(await change("undoBlock", {token:"stale"})).ok);
  assert((await change("undoBlock",{token})).ok);
  start();
  ({check} = await state());
  assert.equal(check.end,5); // 5 was queued during undo
  assert.equal(check.undo,6);
  assert.equal((await state()).events.length,6);
  assert(!(await change("undoBlock",{token})).ok);
  assert(!("check" in (await change("receipt")).value.snapshot));
  assert((await change("blockMatch")).ok);
  assert(!(await change("undoBlock",{token})).ok);
  assert.equal((await state()).blocks.length,1);
  assert((await change("clear")).ok);
  assert(!(await state()).check);
  assert.equal((await state()).blocks.length,1);
});

test("manual blocks require acknowledgement of the active guided comparison before replacing it", async () => {
  const {state, change, chrome} = createWorker();
  assert((await change("blockMatch", {guided:true})).ok);
  const {check} = await state();
  chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:"https://other.test/image", method:"GET",
    documentId:script.documentId, type:"image", frameId:0, requestId:"3"});
  for (const extra of [{}, {replaceCheck:"stale"}, {guided:true, replaceCheck:check.token}]) {
    assert(!(await change("blockMatch", {eventId:3, ...extra})).ok);
    assert.equal((await state()).check.token,check.token);
    assert.equal((await state()).blocks.length,1);
  }
  assert((await change("blockMatch", {eventId:3,replaceCheck:check.token})).ok);
  assert.equal((await state()).blocks.length,2);
  assert.notEqual((await state()).check.token,check.token);
});
