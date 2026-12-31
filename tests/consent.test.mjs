// Feed Firefox events to the actual blocking listener. Only the browser API is simulated.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { exerciseNavigation } from "./navigation-cases.mjs";
import "../extension/policy.js";
import "../extension/navigation.js";
import "../extension/identify.js";
import "../extension/engine.js";

const scripts = ["investigation.js", "automatic.js", "background.js"].map(file =>
  readFileSync(new URL("../extension/" + file, import.meta.url), "utf8"));
const popup = {id:"pilot", url:"moz-extension://pilot/popup.html"};
const page = {tabId:11, url:"https://shop.test/", method:"GET", type:"main_frame", requestId:"1"};
const image = {...page, requestId:"2", url:"https://media.test/a?secret", type:"image", thirdParty:true};
const review = ({tabId, site, pageId, controlRevision}, fields) =>
  ({tabId, site, pageId, controlRevision, ...fields});

async function commit(browser, url = page.url, documentId = crypto.randomUUID()) {
  browser.tabs.get = async () => ({url});
  await browser.runtime.onMessage.fire({type:"page"}, {
    id:"pilot", tab:{id:page.tabId, url}, url, frameId:0, documentId
  });
}

function firefox(session = {}, local = {}, setup) {
  const event = () => ({addListener(fn, filter, extras) { this.fire = fn; this.filter = filter; this.extras = extras; }});
  const store = data => ({
    get: async () => structuredClone(data),
    set: async values => Object.assign(data, structuredClone(values)),
    remove: async key => delete data[key]
  });
  const browser = {
    runtime:{id:"pilot", onMessage:event(), getURL:path => "moz-extension://pilot/" + path,
      getManifest:() => ({version:"0.16.0"}), sendMessage:async () => {}},
    tabs:{onUpdated:event(), onRemoved:event(), get: async () => ({url:page.url})},
    permissions:{contains: async () => true},
    storage:{local:store(local), session:store(session)},
    webRequest:{onBeforeRequest:event(), onCompleted:event(), onBeforeRedirect:event(), onErrorOccurred:event(),
      onSendHeaders:event(), onResponseStarted:event()},
    action:{setBadgeText: async () => {}}
  };
  setup?.(browser);
  const saved = [];
  const context = vm.createContext({ browser, TabNavigation, Engine, RequestInspector, Policy, crypto, setTimeout, clearTimeout, Date,
    Receipts:{create:snapshot => snapshot},
    SnapshotHistory:{async save(snapshot, days, {pageId, valid}) {
      assert(valid());
      saved.push(structuredClone({snapshot, days, pageId}));
    }} });
  for (const source of scripts) vm.runInContext(source, context);
  const before = browser.webRequest.onBeforeRequest.fire;
  const command = (type, data) => browser.runtime.onMessage.fire({type, tabId:page.tabId, ...data}, popup);
  const state = () => command("state");
  const change = async (type, data) => {
    const {pageId,site,controlRevision} = await state();
    return command(type, {site,pageId,controlRevision,eventId:2,...data});
  };
  return {browser,before,state,change,command,saved};
}

async function blockedImage(session = {}) {
  const harness = firefox(session, {mode:"strict"});
  await harness.before(page);
  await commit(harness.browser);
  await harness.before(image);
  harness.browser.webRequest.onErrorOccurred.fire({...image, error:"NS_ERROR_ABORT"});
  return harness;
}

test("Firefox keeps findings in memory until a trusted popup enables auto-save for new pages", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const local = {}, session = {};
  const {browser, before, command, state, saved} = firefox(session, local);
  const tick = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  const load = async documentId => {
    await before({...page, requestId:"page-" + documentId});
    await commit(browser, page.url, documentId);
    await browser.runtime.onMessage.fire({type:"interaction", kind:"click", started:Date.now(), target:"secret"},
      {id:"pilot", tab:{id:page.tabId}, frameId:0, documentId, url:page.url});
    await before({...image, frameId:0, documentId, method:"POST", type:"xmlhttprequest", timeStamp:Date.now()});
    await tick(100);
    return state();
  };
  const first = await load("first");
  assert.equal(first.investigation.status, "off");
  assert.equal(first.investigation.days, 0);
  assert.equal(first.investigation.findings[0].kind, "write");
  assert(!JSON.stringify(session).includes("findings"));
  const enable = {days:7, revision:first.investigation.revision};
  for (const sender of [{...popup, id:"foreign"}, {...popup, url:page.url, tab:{id:page.tabId}},
    {...popup, url:"moz-extension://pilot/trace.html"}]) {
    assert.equal(browser.runtime.onMessage.fire({type:"autoSave", ...enable}, sender), undefined);
  }
  await assert.rejects(command("autoSave", {...enable, days:60}));
  assert.deepEqual(local, {});
  await command("autoSave", enable);
  const next = (await state()).investigation;
  assert.equal(next.status, "next");
  assert.notEqual(next.revision, enable.revision);
  assert.deepEqual(local, {automaticReportsV2:{days:7, revision:next.revision}});
  await assert.rejects(command("autoSave", {...enable, days:0}));
  await tick(13000);
  assert.equal(saved.length, 0);

  let active = "second";
  browser.tabs.sendMessage = async (id, message, target) =>
    id === page.tabId && message.type === "checkDocument" && target.documentId === active;
  const second = await load("second");
  assert.equal(second.investigation.status, "pending");
  await tick(2100);
  assert.equal((await state()).investigation.status, "saved");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].pageId, second.pageId);
  assert.equal(saved[0].days, 7);
  assert.equal(saved[0].snapshot.investigation.automatic, true);
  assert.deepEqual(saved[0].snapshot.interactions, structuredClone(second.interactions));
  assert.equal(second.interactions.length, 1);
  assert.equal(saved[0].snapshot.investigation.findings[0].kind, "write");
  assert.doesNotMatch(JSON.stringify(saved[0].snapshot), /secret|autoEpoch|revision|_request/);
  active = "third";
  const third = await load(active);
  assert.equal(third.investigation.status, "pending");
  await command("autoSave", {days:0, revision:next.revision});
  await tick(13000);
  assert.equal((await state()).investigation.status, "off");
  assert.equal(saved.length, 1);
});

test("Firefox: a stale removal cannot affect a replacement", async () => {
  const {state, change, command} = await blockedImage();
  await change("blockMatch");
  const first = await state();
  const remove = review(first, {block:first.blocks[0]});
  await command("removeBlock", remove);
  await change("blockMatch");
  await assert.rejects(command("removeBlock", remove));
  const current = await state();
  assert.deepEqual(current.blocks, first.blocks);
  assert.notEqual(current.controlRevision, first.controlRevision);
  assert.equal(current.tabId, page.tabId);
  assert.ok(current.controlRevision);
  for (const bad of [{controlRevision:undefined}, {tabId:undefined}, {tabId:12}, {site:"else.test"}, {pageId:null},
    {block:{...remove.block, method:"POST"}}, {block:{...remove.block, extra:true}}]) {
    await assert.rejects(command("removeBlock", review(current, {block:remove.block, ...bad})));
  }
  const valid = review(current, {block:current.blocks[0]});
  const results = await Promise.allSettled([command("removeBlock",valid), command("removeBlock",valid)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal((await state()).blocks.length, 0);
  assert.ok((await state()).check.undo);
});

test("Firefox revocation requires the displayed grant even when replacement has identical scope and expiry", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const {browser, state, change, command, before} = await blockedImage();
  const signals = [];
  browser.runtime.sendMessage = async msg => { signals.push(structuredClone(msg)); };
  await change("once");
  const first = await state();
  const stale = review(first, {grant:first.grant});
  await change("once");
  await assert.rejects(command("revoke", stale));
  const current = await state();
  assert.deepEqual(current.grant, first.grant);
  assert.notEqual(current.controlRevision, first.controlRevision);
  const revoke = review(current, {grant:current.grant});
  for (const bad of [{controlRevision:undefined}, {grant:undefined}, {tabId:12},
    {grant:{...current.grant, expires:current.grant.expires+1}}, {grant:{...current.grant, extra:true}}]) {
    await assert.rejects(command("revoke", {...revoke, ...bad}));
  }
  await command("revoke", revoke);
  await assert.rejects(command("revoke", revoke));
  assert.equal((await state()).grant, null);
  await change("once");
  const used = await state();
  assert(!(await before(image)).cancel);
  await assert.rejects(command("revoke", review(used, {grant:used.grant})));
  assert.notEqual((await state()).controlRevision, used.controlRevision);
  await change("once");
  const expired = await state();
  now += 60000;
  await assert.rejects(command("revoke", review(expired, {grant:expired.grant})));
  assert.notEqual((await state()).controlRevision, expired.controlRevision);
  assert.equal((await state()).grant, null);
  assert.ok(signals.length >= 7);
  for (const msg of signals) assert.deepEqual(msg, {type:"protectionsChanged"});
});

test("Firefox checks the displayed block after a slow read even if only the allowance changed", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const {browser, before, state, change, command} = await blockedImage();
  await before({...image, requestId:"3", method:"POST", type:"xmlhttprequest"});
  await change("blockMatch", {eventId:3});
  for (const update of [
    () => change("once"),
    () => before(image),
    () => { now += 60000; },
    () => commit(browser, "https://else.test")
  ]) {
    await change("once");
    const current = await state();
    const started = Promise.withResolvers(), lookup = Promise.withResolvers();
    browser.permissions.contains = () => { started.resolve(); return lookup.promise; };
    const removing = command("removeBlock", review(current, {block:current.blocks[0]}));
    await started.promise;
    browser.permissions.contains = async () => true;
    await update();
    lookup.resolve(true);
    await assert.rejects(removing, /changed/);
    assert.deepEqual((await state()).blocks, current.blocks);
  }
});

test("Firefox binds reviews to one tab, including when no page can be identified", async () => {
  const block = {site:"shop.test", host:"media.test", method:"GET", type:"image"};
  const session = {"blocks:11":[block], "blocks:12":[block]};
  const {browser, state, command} = firefox(session);
  browser.tabs.get = async () => ({url:"about:blank"});
  const a = await state(), b = await command("state", {tabId:12});
  assert.equal(a.pageId, null);
  assert.equal(a.site, "");
  assert.notEqual(a.controlRevision, b.controlRevision);
  const edit = review(a, {block});
  await assert.rejects(command("removeBlock", {...edit, pageId:undefined}));
  await assert.rejects(command("removeBlock", {...edit, tabId:12}));
  await command("removeBlock", edit);
  assert.equal((await command("state", {tabId:12})).controlRevision, b.controlRevision);
  assert.deepEqual(session["blocks:12"], [block]);
});

test("Firefox invalidates an unknown page review on loading without a URL or request", async () => {
  const block = {site:"shop.test", host:"media.test", method:"GET", type:"image"};
  const {browser, state, command} = firefox({"blocks:11":[block]}, {}, api => {
    api.tabs.get = async id => ({id});
    api.permissions.contains = async () => false;
  });
  const first = await state();
  assert.equal(first.pageId, null);
  const update = browser.tabs.onUpdated;
  assert.ok(update.filter.properties.includes("status"));
  update.fire(page.tabId, {status:"loading"});
  const loading = await state();
  update.fire(page.tabId, {status:"complete"});
  await assert.rejects(command("removeBlock", review(first, {block})));
  const current = await state();
  assert.notEqual(current.controlRevision, first.controlRevision);
  assert.equal(current.controlRevision, loading.controlRevision);
  assert.deepEqual(current.blocks, [block]);
  await command("removeBlock", review(current, {block}));
});

test("a late Firefox tab lookup cannot replace a newer page when rejecting a stale removal", async () => {
  const {browser, state, before, change, command} = await blockedImage();
  await change("blockMatch");
  const first = await state();
  const started = Promise.withResolvers(), lookup = Promise.withResolvers();
  browser.tabs.get = () => { started.resolve(); return lookup.promise; };
  const removing = command("removeBlock", review(first, {block:first.blocks[0]}));
  await started.promise;
  const destination = "https://else.test/";
  await before({...page, url:destination, requestId:"3"});
  await commit(browser, destination);
  await before({...image, requestId:"4"});
  browser.webRequest.onErrorOccurred.fire({...image, requestId:"4", error:"NS_ERROR_ABORT"});
  await change("once");
  const current = await state();
  assert.equal(current.events.length, 2);
  assert.ok(current.grant);
  lookup.resolve({url:page.url});
  await assert.rejects(removing);
  const fresh = await state();
  assert.equal(fresh.pageId, current.pageId);
  assert.equal(fresh.controlRevision, current.controlRevision);
  assert.deepEqual(fresh.events, current.events);
  assert.deepEqual(fresh.grant, current.grant);
  assert.deepEqual(fresh.blocks, current.blocks);
});

test("Firefox reviews survive ordinary requests but expire on controls, navigation and restart", async () => {
  const session = {};
  const {browser, before, state, change, command} = await blockedImage(session);
  await change("blockMatch");
  const first = await state();
  await before(image);
  await before({...page, tabId:12});
  assert.equal((await state()).controlRevision, first.controlRevision);
  for (const update of [
    () => before({...page, requestId:"reload"}), () => commit(browser),
    () => change("mode", {mode:"standard"}), () => change("clear"),
    () => { browser.permissions.contains = async () => false; }
  ]) {
    const current = await state();
    await update();
    await assert.rejects(command("removeBlock", review(current, {block:current.blocks[0]})));
    assert.notEqual((await state()).controlRevision, current.controlRevision);
  }
  await settle();
  const latest = await state();
  assert.doesNotMatch(JSON.stringify(session), /controlRevision/);
  assert(!JSON.stringify(session).includes(latest.controlRevision));
  assert(!("controlRevision" in await change("receipt")));
  const restarted = firefox(structuredClone(session));
  assert.equal((await restarted.state()).pageId, latest.pageId);
  await assert.rejects(restarted.command("removeBlock", review(latest, {block:latest.blocks[0]})));
  assert.equal((await restarted.state()).blocks.length, 1);
});

test("Firefox reads page, allowance and blocks together after a slow access lookup", async () => {
  const {browser, state, change} = await blockedImage();
  await change("once");
  const started = Promise.withResolvers(), lookup = Promise.withResolvers();
  browser.permissions.contains = () => { started.resolve(); return lookup.promise; };
  const pending = state();
  await started.promise;
  browser.permissions.contains = async () => true;
  await change("blockMatch");
  await commit(browser, "https://else.test");
  lookup.resolve(true);
  const resolved = await pending;
  assert.equal(resolved.site, "else.test");
  assert.equal(resolved.grant, null);
  assert.equal(resolved.blocks.length, 1);
  assert.equal(resolved.controlRevision, (await state()).controlRevision);
});

test("Firefox popups cannot submit two different removals against the same review", async () => {
  const {browser, before, state, change, command} = await blockedImage();
  await before({...image, requestId:"3", method:"POST", type:"xmlhttprequest"});
  await change("blockMatch", {eventId:3});
  await change("once");
  const current = await state();
  const submitted = Promise.withResolvers(), pending = Promise.withResolvers();
  browser.storage.session.remove = () => { submitted.resolve(); return pending.promise; };
  const removing = command("removeBlock", review(current, {block:current.blocks[0]}));
  await submitted.promise;
  const revoke = review(current, {grant:current.grant});
  await assert.rejects(command("revoke", revoke));
  pending.resolve();
  await removing;
  await assert.rejects(command("revoke", revoke));
  const fresh = await state();
  assert.deepEqual(fresh.grant, current.grant);
  await command("revoke", review(fresh, {grant:fresh.grant}));
});

test("Firefox navigation after submission refreshes the view without replay, including tab closure", async () => {
  for (const close of [false,true]) {
    const session = {};
    const {browser, before, state, change, command} = await blockedImage(session);
    await change("blockMatch");
    await before({...image, requestId:"3", type:"script"});
    await change("blockMatch", {eventId:3, replaceCheck:(await state()).check.token});
    const current = await state();
    const submitted = Promise.withResolvers(), pending = Promise.withResolvers();
    let writes = 0;
    const save = browser.storage.session.set;
    browser.storage.session.set = async values => {
      if ("blocks:11" in values) {
        writes++;
        submitted.resolve();
        await pending.promise;
      }
      return save(values);
    };
    const removing = command("removeBlock", review(current, {block:current.blocks[0]}));
    await submitted.promise;
    if (close) await browser.tabs.onRemoved.fire(page.tabId);
    else await commit(browser, "https://else.test");
    pending.resolve();
    if (close) {
      await assert.rejects(removing);
      assert(!("blocks:11" in session));
    } else {
      await removing;
      const fresh = await state();
      assert.equal(fresh.site, "else.test");
      assert.deepEqual([...fresh.blocks], [current.blocks[1]]);
    }
    assert.equal(writes, 1);
  }
});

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
  const {browser,before,state,change,command} = firefox({}, {mode:"strict"});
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
  const current = await state(), [block] = current.blocks;
  assert.deepEqual(structuredClone(block), {site:"shop.test",host:"media.test",method:"GET",type:"image"});
  await assert.rejects(command("removeBlock", review(current, {block:{...block, host:"another.test"}})));
  await command("removeBlock", review(current, {block}));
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
  const {browser,before,state,change,command} = firefox();
  await before(page);
  await before(image);
  browser.permissions.contains = async () => false;
  assert.equal((await state()).events.at(-1).canBlock, false);
  await assert.rejects(change("blockMatch"));
  browser.permissions.contains = async () => true;
  await change("blockMatch");
  const current = await state(), [block] = current.blocks;
  browser.storage.session.remove = async () => { throw new Error("unavailable"); };
  await assert.rejects(command("removeBlock", review(current, {block})), /save/);
  assert.equal((await state()).blocks.length, 1);
  assert((await before(image)).cancel);
});

test("a pending Firefox removal keeps blocking until session storage confirms the change", async () => {
  const {browser,before,state,change,command} = firefox();
  await before(page);
  await before(image);
  await change("blockMatch");
  const current = await state(), [block] = current.blocks;
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  browser.storage.session.remove = () => {
    started.resolve();
    return pending.promise;
  };
  const revoking = command("removeBlock", review(current, {block}));
  await started.promise;
  assert((await before(image)).cancel);
  pending.resolve();
  await revoking;
  assert(!(await before(image)).cancel);
});

const failStorage = async () => { throw new Error("Storage unavailable"); };
const settle = () => new Promise(resolve => setTimeout(resolve, 120));

test("Firefox sends one content-free signal per failed batch, even with no stored key", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const session = {};
  const {browser, state, before} = await blockedImage(session);
  const signals = [];
  browser.runtime.sendMessage = async msg => { signals.push(structuredClone(msg)); };
  browser.storage.session.set = failStorage;
  for (const batch of [1, 2]) {
    for (let i = 0; i < 4; i++) await before({...image, requestId:batch + "-" + i});
    t.mock.timers.tick(100);
    await new Promise(resolve => setImmediate(resolve));
    const result = await state();
    assert(result.storageWarning && result.partial);
    assert.equal(result.events.length, 2 + batch * 4);
    assert.equal(signals.length, batch);
    assert.deepEqual(signals.at(-1), {type:"activityChanged"});
    assert.deepEqual(session, {});
  }
});

test("Firefox rejects an obsolete Clear before revoking a later allowance", async () => {
  const {state, command, change} = await blockedImage();
  const first = await state();
  await change("once");
  for (const controlRevision of [undefined, first.controlRevision]) {
    await assert.rejects(command("clear", review(first, {controlRevision})));
  }
  assert((await state()).grant);
  await change("clear");
  assert.equal((await state()).grant, null);
});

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

test("Firefox resumes the same investigation only when navigation leaves the document intact", t =>
  exerciseNavigation(t, () => {
    const {browser, before, state, saved} = firefox({}, {automaticReportsV2:{days:1, revision:"enabled"}});
    browser.tabs.sendMessage = async (id, msg, target) =>
      id === page.tabId && msg.type === "checkDocument" && target.frameId === 0 && target.documentId === "first";
    const signal = (msg, documentId = "first") => browser.runtime.onMessage.fire(msg, {
      id:"pilot", tab:{id:page.tabId}, url:page.url, frameId:0, documentId
    });
    return {before, state, saved, main:page, webRequest:browser.webRequest, signal};
  }));

test("Firefox without browser document IDs requires the same isolated script to confirm a download", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const tick = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  const {browser, before, state, saved} = firefox({}, {automaticReportsV2:{days:1, revision:"enabled"}});
  await before(page);
  let receive;
  const window = {addEventListener() {}};
  window.top = window;
  const runtime = {
    id:"pilot", onMessage:{addListener(fn) { receive = fn; }},
    sendMessage:msg => browser.runtime.onMessage.fire(msg, {
      id:"pilot", tab:{id:page.tabId}, url:page.url, frameId:0
    })
  };
  vm.runInNewContext(readFileSync(new URL("../extension/signals.js", import.meta.url), "utf8"),
    {window, browser:{runtime}, document:{addEventListener() {}}});
  await tick(0);
  await before({...image, type:"xmlhttprequest", method:"POST", timeStamp:Date.now()});
  await tick(100);
  const original = await state();
  assert(!original.interactionsAvailable);
  assert.equal(original.investigation.status, "pending");
  const slow = Promise.withResolvers();
  let checks = 0;
  browser.tabs.sendMessage = async (id, msg, target) => {
    if (id !== page.tabId || target.frameId !== 0 || msg.type !== "checkPage") return;
    if (++checks === 1) return slow.promise;
    if (checks === 2) return "unrelated-page";
    return new Promise(reply => receive(msg, {id:"pilot"}, reply));
  };
  const download = async requestId => {
    const nav = {...page, requestId};
    await before(nav);
    browser.webRequest.onCompleted.fire({...nav, statusCode:200});
    await state();
    await tick(300);
  };
  await download("slow");
  await download("newer");
  slow.resolve(original.pageId);
  await tick(100);
  await tick(2200);
  assert.equal(checks, 2);
  assert.equal(saved.length, 0, "a stale or mismatched reply cannot resume a newer navigation");
  browser.tabs.onUpdated.fire(page.tabId, {status:"complete"});
  await tick(300);
  await tick(100);
  await tick(2200);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].pageId, original.pageId);
  assert(!saved[0].snapshot.interactions);
});

test("an uncommitted Firefox navigation still expires a one-use grant", async () => {
  const {browser, before, state, change} = await blockedImage();
  await change("once");
  assert((await state()).grant);
  const nav = {...page, requestId:"unused"};
  await before(nav);
  browser.webRequest.onCompleted.fire({...nav, statusCode:204});
  assert.equal((await state()).grant, null);
  assert((await before({...image, requestId:"retry"})).cancel);
});

test("Firefox isolates late requests and outcomes from the current document's one-use grant", async () => {
  for (const oldId of ["old", undefined]) {
    const {before, browser, state, change} = firefox({}, {mode:"strict"});
    await before(page);
    await commit(browser, page.url, "old");
    await before({...page, requestId:"reload"});
    await commit(browser, page.url, oldId ? "new" : null);
    const fresh = {...image, frameId:0, documentUrl:page.url, documentId:oldId ? "new" : undefined};
    assert((await before(fresh)).cancel);
    browser.webRequest.onErrorOccurred.fire({...fresh, error:"NS_ERROR_ABORT"});
    await change("once");
    const permitted = await state();
    assert(permitted.grant);
    if (oldId) {
      const stale = {...fresh, documentId:oldId, requestId:"stale"};
      assert((await before(stale)).cancel);
      browser.webRequest.onErrorOccurred.fire({...stale, error:"NS_ERROR_ABORT"});
      // A stale tab URL cannot override the active document's identity.
      const get = browser.tabs.get;
      browser.tabs.get = async () => ({url:"https://previous.test/"});
      assert((await before({...stale, documentUrl:"https://previous.test/"})).cancel);
      browser.tabs.get = get;
      const after = await state();
      assert.deepEqual(after.grant, permitted.grant);
      assert.deepEqual(after.events, permitted.events);
    }
    const latest = {...fresh, requestId:"retry"};
    assert(!(await before(latest)).cancel);
    assert.equal((await state()).grant, null);
    if (oldId) {
      browser.webRequest.onCompleted.fire({...latest, documentId:oldId, statusCode:200});
      assert.equal((await state()).events.at(-1).outcome, "unconfirmed");
    }
    browser.webRequest.onCompleted.fire({...latest, statusCode:200});
    assert.equal((await state()).events.at(-1).outcome, "completed");
    assert((await before({...fresh, requestId:"again"})).cancel);
  }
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

test("Firefox isolates the last eight interaction categories from timeline rows and manual receipts", async () => {
  const local = {automaticReports:{days:30, revision:"old"}};
  const stored = {};
  let access = true;
  const {state, before, change, browser} = firefox(stored, local, browser => {
    browser.permissions.contains = async () => access;
    browser.permissions.onRemoved = {addListener(fn) { this.fire = fn; }};
    browser.permissions.onAdded = {addListener(fn) { this.fire = fn; }};
  });
  await before(page);
  await commit(browser, page.url, "first");
  const original = await state();
  assert.equal(original.investigation.days, 0);
  assert(original.interactionsAvailable);
  const at = Date.now() - 2700;
  const sender = {id:"pilot", tab:{id:page.tabId}, url:page.url, frameId:0, documentId:"first"};
  const marker = (started, extra, from) => browser.runtime.onMessage.fire(
    {type:"interaction", kind:"click", started, detail:"secret", ...extra}, {...sender, ...from});
  for (const from of [{documentId:undefined}, {documentId:"other"}, {frameId:1}, {url:"https://other.test/"},
    {id:"foreign"}, {tab:{id:page.tabId, incognito:true}}, {documentLifecycle:"cached"}]) {
    await marker(at, {}, from);
  }
  await marker(at, {kind:"keydown"});
  await marker(at-5000);
  await marker(Date.now()+5000);
  await marker("secret");
  assert.equal((await state()).interactions.length, 0);
  for (let i=0;i<10;i++) {
    await marker(at + i * 250);
    await marker(at + i * 250 + 5);
  }
  const current = await state();
  assert.deepEqual(current.events, original.events);
  assert.deepEqual(structuredClone(current.interactions), Array.from({length:8}, (_,i) =>
    ({kind:"click", time:new Date(at + (i + 2) * 250).toISOString()})));
  assert(!("interactions" in await change("receipt")));
  assert.deepEqual(local, {automaticReports:{days:30, revision:"old"}});
  access = false;
  await browser.permissions.onRemoved.fire();
  await marker(Date.now());
  assert.equal((await state()).interactionsAvailable, false);
  access = true;
  await browser.permissions.onAdded.fire();
  assert.equal((await state()).interactions.length, 0);
  await marker(Date.now());
  assert.equal((await state()).interactions.length, 1);
  await change("clear");
  assert(!("interactions" in stored["page:" + page.tabId]));
  await marker(Date.now());
  assert.equal((await state()).interactions.length, 0);
  await marker(Date.now(), {kind:"submit",epoch:stored["page:" + page.tabId].canvasEpoch});
  assert.equal((await state()).interactions[0].kind, "submit");
  await before({...page,requestId:"reload"});
  await commit(browser, page.url, null);
  assert(!(await state()).interactionsAvailable);
  await marker(Date.now(), {}, {documentId:null});
  assert.equal((await state()).interactions.length, 0);
});
