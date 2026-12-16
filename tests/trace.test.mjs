import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/trace-log.js";

const options = { tabId: 4, documentId: "first", email: true, canvas: true, browser: "Chrome" };
const request = { tabId: 4, frameId: 0, documentId: "first", requestId: "private-id",
  method: "POST", type: "xmlhttprequest", url: "https://analytics.google.com/g/collect?private",
  initiator: "https://shop.test", requestBody: "private value" };

test("trace restricts signals to enabled types and never forwards arbitrary strings", () => {
  const log = TraceLog.create({ ...options, email: false });
  for (const api of ["email", "password", "__proto__", "anything"]) {
    assert.equal(log.signal({api, script: "example.com"}), false);
  }
  for (const script of ["a.org:443", "a.org/secret", "a.org?query", "anything@secret", "a".repeat(290)]) {
    assert.equal(log.signal({api: "fetch", script}), false);
  }
  assert(log.signal({api: "toBlob", script: "shop.test", value: "secret"}));
  assert(log.signal({api: "fetch", script: ""}));
  assert.doesNotMatch(JSON.stringify(log.events), /secret|private/);
});

test("only the target document and requests begun during this watch are eligible", () => {
  const log = TraceLog.create(options);
  for (const patch of [{tabId: 6}, {frameId: 1}, {incognito: true}, {documentId:"next"},
    {documentId:undefined}, {type:"main_frame"}, {url:"data:text/plain,test"}]) {
    assert.equal(log.network({...request,...patch}, "start"),false);
  }
  assert.equal(log.network(request,"complete"), false);
  assert.equal(log.events.length,0);
  log.signal({api:"email",script:"widget.test"});
  log.network(request,"start");
  log.network({...request, statusCode:204},"complete");
  const [read,hit]=log.events;
  assert.equal(read.kind,"read");
  assert.equal(hit.endpoint,"ga4-collect");
  assert.equal(hit.status,204);
  assert.equal(hit.outcome,"completed");
  assert.doesNotMatch(JSON.stringify(log.events),/private|widget.test.*widget.test|requestBody|value|matched|transferred|cause|documentId/);
});

test("trace keeps redirect steps, cache and failures distinct and forgets on clear", () => {
  const log=TraceLog.create(options);
  log.network(request,"start");
  log.network({...request,statusCode:307,fromCache:true},"redirect");
  log.network(request,"start");
  log.network(request,"error");
  assert.equal(log.events[0].fromCache,true);
  assert.equal(log.events[1].hop,2);
  assert.equal(log.events[1].outcome,"failed");
  log.clear();
  assert(!log.network(request,"complete"));
  assert.equal(log.events.length,0);
  for(let i=0; i<400; i++) log.signal({api:"fetch",script:""});
  assert.equal(log.events.length,200);
  assert.equal(log.dropped,200);
});

test("page hooks are reversible and observe only email category reads, never values or arguments", () => {
  const source = readFileSync(new URL("../extension/trace-page.js", import.meta.url),"utf8");
  const target = new EventTarget();
  let channel;
  const send = detail => target.dispatchEvent(new CustomEvent(channel+"watch",{detail}));
  const messages=[];
  target.addEventListener("te:channel", e => {
    channel=e.detail;
    e.preventDefault();
    target.addEventListener(channel+"trace",e=>messages.push(e.detail));
  },{once:true});
  class Input {
    get type(){return this.kind}
    get value(){return "private value"}
  }
  class Canvas { toDataURL(){return "private drawing"} }
  const get=()=>Object.getOwnPropertyDescriptor(Input.prototype,"value").get;
  const before=get();
  const world={crypto,CustomEvent,document:target, HTMLInputElement:Input,HTMLCanvasElement:Canvas,
    CanvasRenderingContext2D:class{}, navigator:{},Navigator:class{}, XMLHttpRequest:class{},
    URL,fetch:()=>5,setTimeout,clearTimeout,addEventListener:target.addEventListener.bind(target)};
  world.top=world.window=world;
  vm.runInNewContext(source,world);
  const input=new Input();
  input.kind="email";
  target.addEventListener("te:channel",()=>assert.fail("Late handshake"));
  target.dispatchEvent(new CustomEvent("te:attach"));
  target.dispatchEvent(new CustomEvent("te:watch",{detail:"email"}));
  assert.equal(get(),before);
  send("canvas");
  assert.equal(get(),before);
  const canvas=new Canvas();
  assert.equal(canvas.toDataURL(),"private drawing");
  send("stop");
  send("email");
  input.kind="password";
  assert.equal(input.value,"private value");
  input.kind="email";
  assert.equal(input.value,"private value");
  assert.equal(world.fetch("secret request"),5);
  const newerSetter=()=>{};
  Object.defineProperty(Input.prototype,"value",{set:newerSetter});
  send("stop");
  assert.equal(Object.getOwnPropertyDescriptor(Input.prototype,"value").set,newerSetter);
  assert.equal(get(),before);
  assert.equal(input.value,"private value");
  assert.deepEqual(messages.map(m=>m.split("|")[0]),["toDataURL","email","fetch"]);
  assert.doesNotMatch(JSON.stringify(messages),/secret|private|@/);
});
