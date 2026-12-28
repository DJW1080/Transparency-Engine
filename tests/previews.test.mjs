import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";

const code = name => readFileSync(new URL("../extension/" + name + ".js", import.meta.url), "utf8");
const record = {snapshot:{site:"shop.example",events:[{host:"private.example"}]}};

// Exercise the real background transfer code. Storage is deliberately absent.
function fixture() {
  const event = () => ({
    addListener(fn) {this.fire = fn;},
    removeListener(fn) {if (this.fire === fn) delete this.fire;}
  });
  const timers = new Set();
  const runtime = {id:"pilot", onConnect:event(), getURL: file => "moz-extension://pilot/" + file};
  let url;
  const tabs = {onRemoved:event(), create:async opts => {
    url = opts.url;
    return {id:9};
  }};
  vm.runInNewContext(code("previews"), {browser:{runtime,tabs}, crypto,
    setTimeout(fn, ms) {assert.equal(ms,15000); timers.add(fn); return fn;},
    clearTimeout(fn) {timers.delete(fn);}
  });
  const popup = {id:"pilot",url:runtime.getURL("popup.html?tabId=1")};
  async function send(sender, name, msg) {
    const onMessage = event();
    let reply;
    runtime.onConnect.fire({sender, name, onMessage, postMessage(value){reply = value;}});
    if (!onMessage.fire) return undefined;
    await onMessage.fire(msg);
    assert.equal(onMessage.fire, undefined);
    return reply;
  }
  const open = (view,live = false) => send(popup,"open-preview",{view,live,record});
  const take = (changes = {}) => send(
    {id:"pilot",url,tab:{id:9},frameId:0,...changes}, "take-preview", url.split("#")[1]);
  return {open, take, tabs, timers, send, get url(){return url;}};
}

test("each preview is available once, only to its designated extension tab and view", async () => {
  for (const [view,live] of [["inspector",true],["inspector",false],["receipt",false]]) {
    const ctx = fixture();
    assert(await ctx.open(view,live));
    const [file, ticket] = ctx.url.split("#");
    assert.equal(file, "moz-extension://pilot/" + view + ".html");
    assert.equal(ticket.startsWith("live-"),live);
    assert.doesNotMatch(ctx.url,/private|shop/);
    assert.equal(ctx.timers.size,1);
    for (const changes of [{tab:{id:10}}, {frameId:3}, {tab:{id:9,incognito:true}},
      {url:"https://shop.example/"}, {url:"moz-extension://pilot/history.html"}]) {
      assert.equal(await ctx.take(changes),null);
    }
    assert.equal(await ctx.take({id:"another"}),undefined);
    const replies = await Promise.all([ctx.take(),ctx.take()]);
    assert.deepEqual(replies,[record,null]);
    assert.equal(ctx.timers.size,0);
    assert.equal(await ctx.take(),null);
  }
});

test("early closure, expiry and tab creation errors discard pending previews", async () => {
  for (const view of ["inspector","receipt"]) {
    const ctx = fixture();
    assert.equal(await ctx.send({id:"pilot",url:"https://shop.example"},"open-preview",{view,record}),undefined);
    assert.equal(ctx.timers.size,0);
    assert(await ctx.open(view));
    ctx.tabs.onRemoved.fire(9);
    await Promise.resolve();
    assert.equal(ctx.timers.size,0);
    assert.equal(await ctx.take(),null);
    assert(await ctx.open(view));
    for (const expire of ctx.timers) expire();
    assert.equal(ctx.timers.size,0);
    assert.equal(await ctx.take(),null);
    ctx.tabs.create = async () => {throw new Error("creation refused");};
    assert.equal(await ctx.open(view),false);
    assert.equal(ctx.timers.size,0);
  }
});

test("streaming details update stages and delivery text without replacing the controls", () => {
  const answers = {observed:{}, possible:{}, unknown:{}, next:{}, stages:{}};
  const panel = {scrollTop:85};
  const button = {id:"blockMatch", focus(){this.focused = true;}};
  const document = {
    activeElement:button, createElement:() => ({}),
    getElementById:id => id === "sub" ? panel : answers[id] || button
  };
  const world = {document, RequestInspector, RequestEvidence};
  vm.runInNewContext(code("popup-insights"),world);
  const initial = {kind:"request",outcome:"unconfirmed",method:"GET",type:"image",host:"media.test"};
  const refresh = world.PopupInsights.refreshDetail;
  const sent = {...initial, sendStage:true};
  const response = {...sent,responseStage:true,fromCache:false};
  refresh(initial,sent,assert.fail);
  assert.equal(answers.stages.textContent,"Prepared to send");
  assert.match(answers.observed.textContent,/media.test.*Prepared to send.*Unconfirmed/);
  assert(answers.possible.textContent && answers.next.textContent);
  refresh(sent,response,assert.fail);
  assert.equal(answers.stages.textContent,"Prepared to send → Response started");
  assert.match(answers.observed.textContent,/Response started.*Unconfirmed/);
  assert.match(answers.unknown.textContent,/response began/);
  assert.equal(button.focused,undefined);
  let renders = 0;
  refresh(response,{...response,outcome:"completed"},() => {renders++; panel.scrollTop=0;});
  assert.equal(renders,1);
  assert(button.focused);
  assert.equal(panel.scrollTop,85);
});
