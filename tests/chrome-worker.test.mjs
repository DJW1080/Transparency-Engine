// Simulate API failures and permission transitions without changing an actual
// browser profile. Exercise the worker's public message and event interfaces.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { exerciseNavigation } from "./navigation-cases.mjs";
import "../extension/policy.js";
import "../extension/navigation.js";
import "../extension/identify.js";
import "../chrome/rules.js";
import "../chrome/engine.js";

const scripts = ["extension/investigation.js", "extension/automatic.js", "chrome/background.js"].map(file =>
  readFileSync(new URL("../" + file, import.meta.url), "utf8"));
const tab = { id: 12, url: "https://shop.test/private-path" };
const popup = { id: "pilot", url: "chrome-extension://pilot/popup.html" };
const script = { id: "pilot", tab, frameId: 0, documentId: "page1", url: tab.url };
const review = ({tabId, site, pageId, controlRevision}, fields) =>
  ({tabId, site, pageId, controlRevision, ...fields});

function createWorker(options = {}) {
  const event = () => ({ addListener(fn, filter, extras) { this.fire = fn; this.extras = extras; } });
  const stored = options.stored || {};
  const local = options.local || {}, saved = [];
  let session = options.session || [], dynamic = [ChromeRules.strict()];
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
    storage: { local: {
      get: async () => structuredClone(local),
      set: async values => Object.assign(local, structuredClone(values))
    }, session: {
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
    Receipts: { create: snapshot => ({ snapshot }) },
    SnapshotHistory: { async save({snapshot}, days, {pageId, valid}) {
      assert(valid());
      saved.push(structuredClone({snapshot, days, pageId}));
    } }
  });
  for (const source of scripts) vm.runInContext(source, context);
  const send = (type, fields = {}) => new Promise(resolve => {
    const async = chrome.runtime.onMessage.fire({ type, tabId: tab.id, ...fields }, popup, resolve);
    assert.equal(async, true);
  });
  const state = async fields => {
    const result = await send("state", fields);
    assert(result.ok, result.error);
    return result.value;
  };
  const change = async (type, fields = {}) => {
    const { pageId, site, controlRevision } = await state();
    return send(type, { pageId, site, controlRevision, eventId: 2, ...fields });
  };
  if (options.stored) return { chrome, dnr, state, change, send, stored, saved };
  chrome.webRequest.onBeforeRequest.fire({ tabId: tab.id, url: tab.url, type: "main_frame", method: "GET", requestId: "1" });
  chrome.runtime.onMessage.fire({ type: "page" }, script, () => {});
  const image = { tabId: tab.id, frameId: 0, url: "https://media.test/a?secret", type: "image",
    method: "GET", documentId: script.documentId, requestId: "2" };
  chrome.webRequest.onBeforeRequest.fire(image);
  chrome.webRequest.onErrorOccurred.fire({ ...image, error: "unrelated failure" });
  return { chrome, dnr, state, change, send, stored, saved };
}

for (const [browser, policyVersion] of [["Chrome", "chrome-1"], ["Microsoft Edge", "edge-1"]]) {
  test(browser + " resumes the same investigation only when navigation leaves the document intact", t =>
    exerciseNavigation(t, () => {
      const {chrome, state, saved} = createWorker({target:{browser, policyVersion}, stored:{},
        local:{automaticReportsV2:{days:1, revision:"enabled"}}});
      chrome.tabs.sendMessage = async (id, msg, target) =>
        id === tab.id && msg.type === "checkDocument" && target.frameId === 0 && target.documentId === "first";
      const signal = (msg, documentId = "first") => chrome.runtime.onMessage.fire(msg, {...script, documentId}, assert.fail);
      const main = {tabId:tab.id, url:tab.url, type:"main_frame", method:"GET", requestId:"main"};
      return {before:chrome.webRequest.onBeforeRequest.fire, state, saved, main, webRequest:chrome.webRequest, signal};
    }));

  test(browser + " requires popup consent and a fresh revision before saving future investigations", async t => {
    t.mock.timers.enable({apis:["setTimeout"]});
    const local = {};
    const {chrome, state, send, stored, saved} = createWorker({local, target:{browser, policyVersion}});
    const tick = async ms => {
      t.mock.timers.tick(ms);
      await new Promise(resolve => setImmediate(resolve));
    };
    const post = documentId => chrome.webRequest.onBeforeRequest.fire({
      tabId:tab.id, frameId:0, documentId, type:"xmlhttprequest", method:"POST", timeStamp:Date.now(),
      url:"https://other.test/private-path?secret", requestId:"post-" + documentId
    });
    post(script.documentId);
    await state();
    await tick(100);
    const first = (await state()).investigation;
    assert.equal(first.status, "off");
    assert.equal(first.days, 0);
    assert.equal(first.findings[0].kind, "write");
    assert(!JSON.stringify(stored).includes("findings"));
    const enable = {days:7, revision:first.revision};
    for (const sender of [script, {...popup, id:"foreign"}, {...popup, url:"chrome-extension://pilot/trace.html"}]) {
      assert.equal(chrome.runtime.onMessage.fire({type:"autoSave", ...enable}, sender, assert.fail), undefined);
    }
    assert(!(await send("autoSave", {...enable, days:60})).ok);
    assert.deepEqual(local, {});
    assert((await send("autoSave", enable)).ok);
    const next = (await state()).investigation;
    assert.equal(next.status, "next");
    assert.notEqual(next.revision, first.revision);
    assert.deepEqual(local, {automaticReportsV2:{days:7, revision:next.revision}});
    assert(!(await send("autoSave", {...enable, days:0})).ok);
    await tick(13000);
    assert.equal(saved.length, 0);

    const navigate = async documentId => {
      chrome.webRequest.onBeforeRequest.fire({
        tabId:tab.id, url:tab.url, type:"main_frame", method:"GET", requestId:"nav-" + documentId
      });
      chrome.runtime.onMessage.fire({type:"page"}, {...script, documentId}, assert.fail);
      chrome.runtime.onMessage.fire({type:"interaction", kind:"click", started:Date.now(), target:"secret"},
        {...script, documentId}, assert.fail);
      post(documentId);
      await state();
      await tick(100);
      return state();
    };
    let active = "second";
    chrome.tabs.sendMessage = async (id, message, target) =>
      id === tab.id && message.type === "checkDocument" && target.documentId === active;
    const second = await navigate("second");
    assert.equal(second.investigation.status, "pending");
    await tick(2100);
    assert.equal((await state()).investigation.status, "saved");
    assert.equal(saved.length, 1);
    assert.equal(saved[0].pageId, second.pageId);
    assert.equal(saved[0].days, 7);
    assert.equal(saved[0].snapshot.browser, browser);
    assert.equal(saved[0].snapshot.investigation.automatic, true);
    assert.equal(second.interactions.length, 1);
    assert.deepEqual(saved[0].snapshot.interactions, structuredClone(second.interactions));
    assert.equal(saved[0].snapshot.investigation.findings[0].kind, "write");
    assert.doesNotMatch(JSON.stringify(saved[0].snapshot), /secret|private-path|autoEpoch|revision|_request/);
    active = "third";
    const third = await navigate(active);
    assert.equal(third.investigation.status, "pending");
    assert((await send("autoSave", {days:0, revision:next.revision})).ok);
    await tick(13000);
    assert.equal((await state()).investigation.status, "off");
    assert.equal(saved.length, 1);
  });
}

test("a Chromium protection review refreshes session and mode without polling on activity reads", async () => {
  const {state, change, dnr} = createWorker();
  assert((await change("blockMatch")).ok);
  const initial = await state();
  const [rule] = await dnr.getSessionRules();
  await dnr.updateSessionRules({removeRuleIds:[rule.id], addRules:[]});
  await dnr.updateDynamicRules({addRules:[]});
  assert.equal((await state()).controlRevision, initial.controlRevision);
  const fresh = await state({reviewProtections:true});
  assert.equal(fresh.blocks.length, 0);
  assert.equal(fresh.mode, "standard");
  assert.notEqual(fresh.controlRevision, initial.controlRevision);
  for (const snapshot of [initial, fresh]) {
    assert.equal(snapshot.sessionWarning, false);
    assert.equal(snapshot.modeWarning, false);
    assert.equal(snapshot.ruleWarning, false);
  }
});

test("an unreadable Chromium session hides controls and invalidates edits through recovery", async () => {
  const {state, change, send, dnr, chrome} = createWorker();
  assert((await change("allow")).ok);
  chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:"https://other.test/form", method:"POST",
    documentId:script.documentId, type:"xmlhttprequest", frameId:0, requestId:"3"});
  assert((await change("blockMatch", {eventId:3})).ok);
  const initial = await state();
  const read = dnr.getSessionRules;
  dnr.getSessionRules = async () => { throw Error("session unavailable"); };
  const unknown = await state({reviewProtections:true});
  assert.equal(unknown.sessionWarning, true);
  assert.equal(unknown.modeWarning, false);
  assert.equal(unknown.ruleWarning, true);
  assert.equal(unknown.blocks.length, 0);
  assert.equal(unknown.grant, null);
  assert(!(await send("revoke", review(initial, {grant:initial.grant}))).ok);
  assert(!(await send("removeBlock", review(initial, {block:initial.blocks[0]}))).ok);
  assert(!(await change("clear")).ok);
  assert(!(await change("mode", {mode:"standard"})).ok);
  assert.equal((await read()).length, 2);
  dnr.getSessionRules = read;
  assert(!(await send("revoke", review(initial, {grant:initial.grant}))).ok);
  assert(!(await send("removeBlock", review(unknown, {block:initial.blocks[0]}))).ok);
  const current = await state({reviewProtections:true});
  assert.deepEqual(current.blocks, initial.blocks);
  assert.deepEqual(current.grant, initial.grant);
  assert((await send("revoke", review(current, {grant:current.grant}))).ok);
});

test("an uncertain Chromium mode allows removal of verified controls but prevents creation", async () => {
  for (const failure of ["getEnabledRulesets", "getDynamicRules", "disabled", "inconsistent"]) {
    const {state, change, send, dnr, chrome} = createWorker();
    assert((await change("allow")).ok);
    chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:"https://other.test/form", method:"POST",
      documentId:script.documentId, type:"xmlhttprequest", frameId:0, requestId:"3"});
    assert((await change("blockMatch", {eventId:3})).ok);
    const first = await state();
    if (failure === "disabled") dnr.getEnabledRulesets = async () => [];
    else if (failure === "inconsistent") dnr.getDynamicRules = async () => [{id:2}];
    else dnr[failure] = async () => { throw Error("mode unavailable"); };
    const current = await state({reviewProtections:true});
    assert.equal(current.modeWarning, true);
    assert.equal(current.sessionWarning, false);
    assert.equal(current.ruleWarning, true);
    assert.notEqual(current.controlRevision, first.controlRevision);
    assert.deepEqual(current.grant, first.grant);
    assert.deepEqual(current.blocks, first.blocks);
    assert(!(await change("allow")).ok);
    assert(!(await send("revoke", review(first, {grant:first.grant}))).ok);
    assert((await send("revoke", review(current, {grant:current.grant}))).ok);
    const remaining = await state({reviewProtections:true});
    assert.equal(remaining.grant, null);
    assert.deepEqual(remaining.blocks, first.blocks);
    assert((await send("removeBlock", review(remaining, {block:remaining.blocks[0]}))).ok);
    assert.equal((await dnr.getSessionRules()).length, 0);
  }
});

test("an unreadable mode at worker startup preserves a verified Strict allowance", async () => {
  const image = {kind:"request", host:"media.test", type:"image", method:"GET"};
  const grant = ChromeRules.allowance(1, tab.id, "shop.test", image, "strict");
  const {state, dnr} = createWorker({session:[grant], stored:{}});
  dnr.getDynamicRules = async () => { throw Error("unavailable"); };
  const current = await state({reviewProtections:true});
  assert.equal(current.modeWarning, true);
  assert.deepEqual(current.grant, ChromeRules.scope(grant));
  assert.deepEqual(await dnr.getSessionRules(), [grant]);
});

test("Chromium: a stale removal cannot affect a replacement", async () => {
  for (const [add, remove, key] of [["blockMatch","removeBlock","block"], ["allow","revoke","grant"]]) {
    const {state, change, send} = createWorker();
    assert((await change(add)).ok);
    const first = await state();
    const scope = first.grant || first.blocks[0];
    const old = review(first, {[key]:scope});
    assert((await send(remove, old)).ok);
    assert((await change(add)).ok);
    assert(!(await send(remove, old)).ok);
    const current = await state();
    assert.deepEqual(current.grant || current.blocks[0], scope);
    assert.ok(current.controlRevision);
    assert.equal(current.tabId, tab.id);
    assert.notEqual(current.controlRevision, first.controlRevision);
    const edit = review(current, {[key]:scope});
    for (const bad of [{tabId:undefined}, {tabId:13}, {site:"else.test"}, {pageId:null}, {controlRevision:undefined},
      {[key]:undefined}, {[key]:{...scope, host:"other.test"}}, {[key]:{...scope, extra:true}}]) {
      assert(!(await send(remove, {...edit,...bad})).ok);
    }
    const results = await Promise.all([send(remove,edit), send(remove,edit)]);
    assert.deepEqual(results.map(r => r.ok), [true,false]);
    assert.equal((await state()).blocks.length, 0);
    assert.equal((await state()).grant, null);
    if (key === "block") assert.ok((await state()).check.undo);
  }
});

test("a repeated Chrome allowance invalidates the previous review, including other controls", async () => {
  const {change, state, send, chrome} = createWorker();
  assert((await change("allow")).ok);
  chrome.webRequest.onBeforeRequest.fire({ tabId:tab.id, url:"https://other.test/form", method:"POST",
    documentId:script.documentId, type:"xmlhttprequest", frameId:0, requestId:"3" });
  assert((await change("blockMatch", {eventId:3})).ok);
  const first = await state();
  assert((await change("allow")).ok);
  assert(!(await send("revoke", review(first,{grant:first.grant}))).ok);
  assert(!(await send("removeBlock", review(first,{block:first.blocks[0]}))).ok);
  const current = await state();
  assert.deepEqual(current.grant, first.grant);
  assert.deepEqual(current.blocks, first.blocks);
  assert((await send("revoke", review(current, {grant:current.grant}))).ok);
  assert.deepEqual((await state()).blocks, first.blocks);
});

test("Chromium binds reviews to one tab, including when no page can be identified", async () => {
  const image = {kind:"request", host:"media.test", type:"image", method:"GET"};
  const session = [tab.id,13].map(id => ChromeRules.block(ChromeRules.FIRST_BLOCK_ID+id, id, "shop.test", image));
  const {chrome, state, send} = createWorker({session, stored:{}});
  chrome.tabs.get = async id => ({id, url:"about:blank"});
  chrome.tabs.query = async () => [tab, {id:13}];
  const a = await state(), b = (await send("state",{tabId:13})).value;
  assert.equal(a.pageId, null);
  assert.equal(a.site, "");
  assert.notEqual(a.controlRevision, b.controlRevision);
  const edit = review(a, {block:a.blocks[0]});
  assert(!(await send("removeBlock",{...edit, pageId:undefined})).ok);
  assert(!(await send("removeBlock",{...edit, tabId:13})).ok);
  assert((await send("removeBlock",edit)).ok);
  const other = (await send("state",{tabId:13})).value;
  assert.equal(other.controlRevision, b.controlRevision);
  assert.equal(other.blocks.length, 1);
});

test("Chromium invalidates an unknown page review on loading without a URL or request", async () => {
  const image = {kind:"request", host:"media.test", type:"image", method:"GET"};
  const block = ChromeRules.block(ChromeRules.FIRST_BLOCK_ID, tab.id, "shop.test", image);
  const {chrome, state, send} = createWorker({session:[block], stored:{}, denied:true});
  chrome.tabs.get = async id => ({id});
  const first = await state();
  assert.equal(first.pageId, null);
  chrome.tabs.onUpdated.fire(tab.id, {status:"loading"});
  const loading = await state();
  chrome.tabs.onUpdated.fire(tab.id, {status:"complete"});
  assert(!(await send("removeBlock", review(first, {block:first.blocks[0]}))).ok);
  const current = await state();
  assert.notEqual(current.controlRevision, first.controlRevision);
  assert.equal(current.controlRevision, loading.controlRevision);
  assert.deepEqual(current.blocks, first.blocks);
  assert((await send("removeBlock", review(current, {block:current.blocks[0]}))).ok);
});

test("Chromium reviews survive ordinary requests but expire on controls, navigation and restart", async () => {
  const options = {};
  const {chrome, dnr, state, send, change, stored} = createWorker(options);
  assert((await change("blockMatch")).ok);
  const first = await state();
  const request = {tabId:tab.id, url:tab.url, type:"image", method:"GET", requestId:"activity"};
  chrome.webRequest.onBeforeRequest.fire(request);
  chrome.webRequest.onBeforeRequest.fire({...request, type:"main_frame", tabId:13});
  assert.equal((await state()).controlRevision, first.controlRevision);
  for (const update of [
    () => chrome.webRequest.onBeforeRequest.fire({...request, type:"main_frame"}),
    () => chrome.runtime.onMessage.fire({type:"page"}, {...script, documentId:"next"}, () => {}),
    () => { options.denied = true; chrome.permissions.onRemoved.fire(); },
    () => change("mode", {mode:"standard"}), () => change("clear")
  ]) {
    const current = await state();
    await update();
    assert(!(await send("removeBlock", review(current, {block:current.blocks[0]}))).ok);
    assert.notEqual((await state()).controlRevision, current.controlRevision);
  }
  const latest = await state();
  assert.doesNotMatch(JSON.stringify(stored), /controlRevision/);
  assert(!JSON.stringify(stored).includes(latest.controlRevision));
  assert(!("controlRevision" in (await change("receipt")).value.snapshot));
  const restarted = createWorker({stored:structuredClone(stored), session:await dnr.getSessionRules()});
  assert.equal((await restarted.state()).pageId, latest.pageId);
  assert(!(await restarted.send("removeBlock", review(latest, {block:latest.blocks[0]}))).ok);
  assert.equal((await restarted.state()).blocks.length, 1);
});

test("Chromium refreshes installed rules and rejects navigation before submission", async () => {
  for (const reason of ["navigation","replacement","read failure"]) {
    const {chrome, dnr, state, send, change} = createWorker();
    assert((await change("blockMatch")).ok);
    const current = await state();
    const [block] = await dnr.getSessionRules();
    const read = dnr.getSessionRules;
    const started = Promise.withResolvers(), lookup = Promise.withResolvers();
    dnr.getSessionRules = () => { started.resolve(); return lookup.promise; };
    const removing = send("removeBlock", review(current, {block:current.blocks[0]}));
    await started.promise;
    if (reason === "navigation") {
      chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:tab.url, type:"main_frame", method:"GET", requestId:"reload"});
    } else if (reason === "replacement") {
      await dnr.updateSessionRules({removeRuleIds:[block.id], addRules:[{...block,id:block.id+1}]});
    }
    dnr.getSessionRules = read;
    if (reason === "read failure") lookup.reject(Error("unavailable"));
    else lookup.resolve(await read());
    assert(!(await removing).ok);
    assert.equal((await state()).blocks.length, 1);
    assert.equal((await read()).length, 1);
  }
});

test("Chromium navigation after submission refreshes the view without replay", async () => {
  for (const end of ["navigation", "closure", "unconfirmed"]) {
    const {chrome, dnr, state, send, change} = createWorker();
    assert((await change("blockMatch")).ok);
    const current = await state();
    const submitted = Promise.withResolvers(), pending = Promise.withResolvers();
    const write = dnr.updateSessionRules;
    let writes = 0;
    dnr.updateSessionRules = async values => {
      writes++;
      submitted.resolve();
      await pending.promise;
      if (end !== "unconfirmed") await write(values);
    };
    const removing = send("removeBlock", review(current, {block:current.blocks[0]}));
    await submitted.promise;
    if (end === "closure") chrome.tabs.onRemoved.fire(tab.id);
    if (end === "navigation") {
      chrome.tabs.get = async () => ({...tab, url:"https://else.test"});
      chrome.tabs.onUpdated.fire(tab.id, {url:"https://else.test"});
    }
    pending.resolve();
    assert.equal((await removing).ok, end !== "unconfirmed");
    const fresh = await state();
    assert.equal(fresh.blocks.length, end === "unconfirmed" ? 1 : 0);
    if (end === "navigation") assert.equal(fresh.site, "else.test");
    assert.equal(writes, 1);
  }
});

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
  const { state, change, send } = createWorker(options);
  assert(!(await change("allow")).ok);
  assert.equal((await state()).grant, null);
  options.rejectSession = false;
  assert((await change("allow")).ok);
  options.rejectSession = true;
  const current = await state();
  const revoke = await send("revoke", review(current, {grant:current.grant}));
  assert(!revoke.ok);
  assert.match(revoke.error, /could not confirm/);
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

test("Chromium sends one content-free signal per failed batch, even with no stored key", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const {chrome, state, stored} = createWorker({writeFailure:true});
  const signals = [];
  chrome.runtime.sendMessage = async msg => { signals.push(structuredClone(msg)); };
  await state();
  for (const batch of [1, 2]) {
    for (let i = 0; i < 4; i++) {
      chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:"https://media.test/private",
        type:"image", method:"GET", frameId:0, requestId:batch + "-" + i, documentId:script.documentId});
    }
    await state();
    t.mock.timers.tick(100);
    const result = await state();
    assert(result.storageWarning && result.partial);
    assert.equal(result.events.length, 2 + batch * 4);
    assert.equal(signals.length, batch);
    assert.deepEqual(signals.at(-1), {type:"activityChanged"});
    assert.deepEqual(stored, {});
  }
});

test("Chromium rejects an obsolete Clear before revoking a later allowance", async () => {
  const {state, send, change} = createWorker();
  const first = await state();
  assert((await change("allow")).ok);
  for (const controlRevision of [undefined, first.controlRevision]) {
    assert(!(await send("clear", review(first, {controlRevision}))).ok);
  }
  assert((await state()).grant);
  assert((await change("clear")).ok);
  assert.equal((await state()).grant, null);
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
  const { state, change, send, dnr, chrome } = createWorker();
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
  assert(!(await send("revoke")).ok);
  assert.deepEqual((await state()).blocks, current.blocks);
  assert((await change("clear")).ok);
  assert((await change("mode", {mode:"standard"})).ok);
  assert.equal((await state()).blocks.length, 1);
  chrome.tabs.onRemoved.fire(tab.id);
  assert.equal((await state()).blocks.length, 0);
});

test("Chrome isolates session blocks from unrelated exceptions and rejected edits", async () => {
  const options = {stale:true};
  const { state, change, send, chrome } = createWorker(options);
  assert(!(await change("blockMatch")).ok);
  options.stale = false;
  assert((await change("allow")).ok);
  chrome.webRequest.onBeforeRequest.fire({ tabId:tab.id, url:"https://media.test/form", method:"POST",
    documentId:script.documentId, type:"xmlhttprequest", frameId:0, requestId:"3" });
  assert((await change("blockMatch", {eventId:3})).ok);
  assert.equal((await state()).grant.host, "media.test");
  const current = await state(), [block] = current.blocks;
  assert.equal(block.method, "POST");
  assert(!(await send("removeBlock", review(current, {block:{...block,method:"GET"}}))).ok);
  options.rejectSession = true;
  assert(!(await send("removeBlock", review(current, {block}))).ok);
  assert.equal((await state()).blocks.length, 1);
  options.rejectSession = false;
  const refreshed = await state();
  assert((await send("removeBlock", review(refreshed, {block:refreshed.blocks[0]}))).ok);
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

test("Chromium keeps interaction categories out of manual receipts, drops stale documents and rotates on Clear", async () => {
  const options = {local:{automaticReports:{days:1, revision:"old"}}};
  const {chrome, state, change, stored} = createWorker(options);
  const initial = await state();
  assert(initial.interactionsAvailable);
  assert.equal(initial.investigation.days, 0);
  const marker = (extra, sender) => chrome.runtime.onMessage.fire({
    type:"interaction", kind:"click", started:Date.now(), value:"secret", ...extra
  }, {...script, ...sender}, assert.fail);
  for (const from of [{documentId:undefined}, {documentId:"other"}, {frameId:1}, {url:"https://other.test/"},
    {id:"foreign"}, {tab:{...tab, incognito:true}}, {documentLifecycle:"cached"}, {documentLifecycle:"prerender"}]) {
    marker({},from);
  }
  marker({kind:"input"});
  marker({started:Date.now()-6000});
  assert.equal((await state()).interactions.length, 0);
  const started = Date.now()-100;
  marker({started});
  marker({started:started+10});
  marker({kind:"submit", started});
  const result = await state();
  assert.deepEqual(result.events, initial.events);
  assert.deepEqual(structuredClone(result.interactions), ["click","submit"].map(kind =>
    ({kind, time:new Date(started).toISOString()})));
  assert(!("interactions" in (await change("receipt")).value.snapshot));
  assert((await change("clear")).ok);
  const current = stored["page:" + tab.id];
  assert(!("interactions" in current));
  marker();
  assert.equal((await state()).interactions.length, 0);
  marker({epoch:current.canvasEpoch});
  assert.equal((await state()).interactions.length, 1);
  options.denied = true;
  chrome.permissions.onRemoved.fire();
  marker({epoch:current.canvasEpoch});
  assert.equal((await state()).interactionsAvailable, false);
  options.denied = false;
  chrome.permissions.onAdded.fire();
  assert.equal((await state()).interactions.length, 0);
  marker({epoch:current.canvasEpoch});
  assert.equal((await state()).interactions.length, 1);
  chrome.webRequest.onBeforeRequest.fire({tabId:tab.id, url:tab.url, method:"GET", type:"main_frame", requestId:"next"});
  marker({epoch:current.canvasEpoch});
  chrome.runtime.onMessage.fire({type:"page"}, {...script, documentId:"new"}, assert.fail);
  marker();
  assert.equal((await state()).interactions.length, 0);
});
