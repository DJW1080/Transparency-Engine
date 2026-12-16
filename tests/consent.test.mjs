// Feed Firefox events to the actual blocking listener. Only the browser API is simulated.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";

const source = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
const popup = {id:"pilot", url:"moz-extension://pilot/popup.html"};
const page = {tabId:11, url:"https://shop.test/", method:"GET", type:"main_frame", requestId:"1"};
const image = {...page, requestId:"2", url:"https://media.test/a?secret", type:"image", thirdParty:true};

function firefox(session = {}, local = {}) {
  const event = () => ({addListener(fn) { this.fire = fn; }});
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
    webRequest:{onBeforeRequest:event(), onCompleted:event(), onBeforeRedirect:event(), onErrorOccurred:event()},
    action:{setBadgeText: async () => {}}
  };
  vm.runInNewContext(source, { browser, Engine, RequestInspector, Policy, crypto, setTimeout });
  const before = browser.webRequest.onBeforeRequest.fire;
  const command = (type, data) => browser.runtime.onMessage.fire({type, tabId:page.tabId, ...data}, popup);
  const state = () => command("state");
  const change = async (type, data) => {
    const {pageId,site} = await state();
    return command(type, {site,pageId,eventId:2,...data});
  };
  return {browser,before,state,change};
}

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
  assert(!(await before(image)).cancel);
  await before(page);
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
