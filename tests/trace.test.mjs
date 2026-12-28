import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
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

test("a missing document ID on an eligible ordinary start leaves a coverage gap until Clear", () => {
  const log = TraceLog.create(options);
  const unknown = {...request, documentId:undefined};
  for (const phase of ["send","response","complete","redirect","error"]) {
    assert.equal(log.network(unknown, phase), false);
  }
  for (const patch of [{documentId:"next"}, {tabId:42}, {frameId:1}, {incognito:true}, {url:"data:,x"}]) {
    assert.equal(log.network({...unknown, ...patch}, "start"), false);
  }
  assert.equal(log.missingId, false);
  assert.equal(log.network(unknown, "start"), false);
  assert.equal(log.events.length, 0);
  assert.equal(log.missingId, true);
  assert.equal(log.network(request, "start"), true);
  assert.equal(log.missingId, true);
  log.clear();
  assert.equal(log.missingId, false);
  const repeat = TraceLog.create({...options, repeat:true});
  assert.equal(repeat.network(unknown, "start"), false);
  assert.equal(repeat.missingId, false, "outside a pass");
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

test("a request stays on the side where it started even if completion crosses the marker", () => {
  const log = TraceLog.create(options);
  log.network(request, "start");
  assert.equal(log.mark(), true);
  log.signal({api:"email", script:"widget.test"});
  log.network({...request, statusCode:200}, "complete");
  log.network({...request, requestId:"second"}, "start");
  log.network({...request, requestId:"third"}, "start");
  assert(log.finishComparison());
  log.network({...request, requestId:"past-end"}, "start");
  assert.deepEqual([log.comparison.markId, log.comparison.throughId], [2, 4]);
  assert.deepEqual(log.comparison.rows, [{
    host:"analytics.google.com", method:"POST", type:"xmlhttprequest", before:[1], after:[3,4]
  }]);
  assert(log.comparison.beforeMs >= 0 && log.comparison.afterMs >= 0);
  const {reports, ...requests} = log.comparison;
  assert.deepEqual(reports, [{kind:"read", api:"email", before:[], after:[2]}]);
  assert.doesNotMatch(JSON.stringify(requests), /private|widget|email|second|third|collect|requestId/);
  assert.equal(log.events[0].outcome, "completed");
  assert.equal(log.events.length, 5);
});

test("an empty baseline is valid and page reports alone never create comparison requests", () => {
  const log = TraceLog.create(options);
  assert.equal(log.mark(), true);
  log.signal({api:"email", script:"widget.test"});
  log.signal({api:"fetch", script:"widget.test"});
  assert(log.finishComparison());
  assert.deepEqual([log.comparison.markId, log.comparison.throughId], [1, 2]);
  assert.deepEqual(log.comparison.rows, []);
  log.resetComparison();
  assert.equal(log.comparison, null);
  assert.equal(log.marked, false);
  assert.equal(log.events.length, 2);
});

test("comparison separates methods, hosts and resource types and counts each observed redirect hop", () => {
  const log = TraceLog.create(options);
  log.network(request, "start");
  log.network({...request,statusCode:307}, "redirect");
  assert.equal(log.mark(), true);
  const jumped = {...request, url:"https://another.test/pixel?private"};
  log.network(jumped, "start");
  log.network(jumped, "error");
  log.network({...request,requestId:"b",method:"GET"}, "start");
  log.network({...request,requestId:"c",method:"GET",type:"image"}, "start");
  log.network({...request,requestId:"c",method:"GET",type:"image",fromCache:true}, "complete");
  assert(log.finishComparison());
  const counts = log.comparison.rows.map(r => [r.host,r.method,r.type,r.before.length,r.after.length]);
  assert.deepEqual(counts.sort(), [
    ["analytics.google.com","GET","image",0,1],
    ["analytics.google.com","GET","xmlhttprequest",0,1],
    ["analytics.google.com","POST","xmlhttprequest",1,0],
    ["another.test","POST","xmlhttprequest",0,1]
  ]);
});

test("a busy trace invalidates the comparison until clear and never silently shifts its boundary", () => {
  const log = TraceLog.create(options);
  assert.equal(log.finishComparison(), false);
  assert(log.mark());
  log.network(request, "start");
  assert.equal(log.mark(), false);
  assert(log.finishComparison());
  assert.deepEqual(log.comparison.rows[0].after, [1]);
  assert.equal(log.finishComparison(), false);
  for (let i=0; i<200; i++) log.signal({api:"fetch", script:""});
  assert.equal(log.comparison, null);
  assert.equal(log.marked, false);
  assert.equal(log.mark(), false);
  log.clear();
  assert(log.mark());
  log.clear();
  assert.equal(log.marked, false);
  assert.equal(log.finishComparison(), false);
  assert(log.mark());
  assert(log.finishComparison());
  assert.deepEqual(log.comparison.rows, []);
  log.clear();
  assert.equal(log.comparison, null);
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
  class AudioBuffer {
    getChannelData() { return "private sound"; }
    copyFromChannel() {}
  }
  const sound = new AudioBuffer();
  const originalAudio = AudioBuffer.prototype.getChannelData;
  const get=()=>Object.getOwnPropertyDescriptor(Input.prototype,"value").get;
  const before=get();
  const world={crypto,CustomEvent,document:target, HTMLInputElement:Input,HTMLCanvasElement:Canvas,AudioBuffer,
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
  assert.equal(AudioBuffer.prototype.getChannelData, originalAudio);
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
  send("audio");
  assert.equal(get(),before);
  assert.equal(sound.getChannelData(0),"private sound");
  sound.copyFromChannel("private");
  send("stop");
  assert.equal(AudioBuffer.prototype.getChannelData, originalAudio);
  assert.deepEqual(messages.map(m=>m.split("|")[0]),["toDataURL","email","fetch","getChannelData","copyFromChannel"]);
  assert.doesNotMatch(JSON.stringify(messages),/secret|private|@/);
});
