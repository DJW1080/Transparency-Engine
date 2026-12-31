import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/trace-log.js";
import "../extension/trace-review.js";

const source = name => readFileSync(new URL("../extension/trace-" + name + ".js", import.meta.url), "utf8");
const main = new vm.Script(source("page"));
const isolated = new vm.Script(source("bridge"));
const devices = ["hardwareConcurrency", "deviceMemory"];
const layouts = ["getBoundingClientRect", "getClientRects"];
const calls = ["fetch", "XMLHttpRequest.send", "sendBeacon"];
const oldReads = ["email", "toDataURL", "toBlob", "getImageData", "getChannelData", "copyFromChannel"];

// Two separate globals with a shared DOM, fake wall clock and extension port.
// A fake stack lets us distinguish skipping the stack from dropping its result.
function page({partial = false, bridgeFirst = false} = {}) {
  const document = new EventTarget(), timers = new Map(), messages = [], reports = [];
  let channel, now = 500, stacks = 0, reads = 0;
  document.addEventListener("te:channel", e => {
    channel = e.detail;
    document.addEventListener(channel + "trace", event => reports.push(event.detail));
  }, {once:true});
  const event = () => ({addListener(fn) { this.fire = fn; }});
  const port = {onMessage:event(), onDisconnect:event(), disconnect() { this.disconnected = true; },
    postMessage(message) { messages.push(structuredClone(message)); }};
  const runtime = {id:"extension", getURL:path => "moz-extension://extension/" + path,
    onMessage:event(), connect:() => port};
  const globals = {crypto, CustomEvent, URL, document, Date:{now:() => now},
    addEventListener:document.addEventListener.bind(document),
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); }};
  const privateRect = new Proxy({}, {get() { throw new Error("inspected rectangle"); }});
  const failure = new TypeError("private error");
  class Navigator {
    get hardwareConcurrency() { reads++; return 12345; }
    get deviceMemory() { reads++; return 23456; }
    sendBeacon() { return true; }
  }
  class Element {
    getBoundingClientRect(...args) { this.received = args; return privateRect; }
    getClientRects() { if (this.fail) throw failure; return privateRect; }
  }
  if (partial) {
    delete Navigator.prototype.deviceMemory;
    Object.defineProperty(Element.prototype, "getClientRects", {configurable:false});
  }
  const navigator = new Navigator(), element = new Element();
  const host = {...globals, Navigator, Element, navigator, fetch() { return 5; },
    Error:class { constructor() { stacks++; this.stack = "at fn (https://private.test/path)"; } },
    XMLHttpRequest:class { send() {} }, HTMLInputElement:class { get type() { return "email"; } get value() { return "private"; } },
    HTMLCanvasElement:class { toDataURL() {} toBlob() {} }, CanvasRenderingContext2D:class { getImageData() {} },
    AudioBuffer:class { getChannelData() {} copyFromChannel() {} }};
  const content = {...globals, browser:{runtime}, location:{hostname:"shop.test"}};
  host.window = host.top = host;
  content.window = content.top = content;
  if (bridgeFirst) isolated.runInNewContext(content);
  main.runInNewContext(host);
  if (!bridgeFirst) isolated.runInNewContext(content);
  const trace = {id:runtime.id, url:runtime.getURL("trace.html")};
  let key;
  runtime.onMessage.fire({type:"traceInfo"}, trace, message => { key = message.key; });
  const ticket = crypto.randomUUID();
  runtime.onMessage.fire({type:"traceStart", ticket, key}, trace, ok => assert(ok));
  const describe = () => [Navigator, Element].map(type => Object.getOwnPropertyDescriptors(type.prototype));
  const before = describe();
  return {host, navigator, element, privateRect, failure, port, reports, messages, timers, ticket,
    cancel:token => runtime.onMessage.fire({type:"traceCancel", key, ticket:token}, trace, ok => assert(ok)),
    start:watch => port.onMessage.fire({watch}), stop:() => port.onDisconnect.fire(),
    forge:detail => document.dispatchEvent(new CustomEvent(channel + "trace", {detail})),
    hide:() => document.dispatchEvent(new Event("pagehide")), expire:() => { now += 300000; },
    restored:() => assert.deepEqual(describe(), before), stacks:() => stacks, reads:() => reads};
}

test("only the pending Trace ticket can cancel its bridge before a delayed handshake", () => {
  const p = page();
  p.cancel(crypto.randomUUID());
  assert(!p.port.disconnected);
  p.cancel(p.ticket);
  assert(p.port.disconnected);
  p.start("geometry");
  p.element.getBoundingClientRect();
  assert.equal(p.messages.length, 0);
  assert.equal(p.timers.size, 0);
  p.restored();
});

test("all 32 watch selections preserve opt-ins and restore both prototypes", () => {
  for (let mask=0; mask<32; mask++) {
    const [canvas,email,audio,device,geometry] = [1,2,4,8,16].map(bit => Boolean(bit & mask));
    const mode = [["","canvas","email","both"][mask & 3], audio && "audio",
      device && "device", geometry && "geometry"].filter(Boolean).join("+") || "network";
    const p = page({bridgeFirst:email});
    p.start(mode);
    assert.deepEqual(p.messages, [{type:"started", partial:false}], mode);
    assert.equal(p.reads(), 0, "install must not invoke a getter");
    assert.equal(p.navigator.hardwareConcurrency, 12345);
    assert.equal(p.navigator.deviceMemory, 23456);
    assert.equal(p.element.getBoundingClientRect(), p.privateRect);
    assert.equal(p.element.getClientRects(), p.privateRect);
    assert.equal(p.stacks(), 0, "new reads never request a script stack");
    new p.host.HTMLCanvasElement().toBlob();
    void new p.host.HTMLInputElement().value;
    new p.host.AudioBuffer().getChannelData();
    assert.equal(p.host.fetch("private request"), 5);
    const enabled = [...(device ? devices : []), ...(geometry ? layouts : []),
      canvas && "toBlob", email && "email", audio && "getChannelData", mask && "fetch"].filter(Boolean);
    assert.deepEqual(p.messages.slice(1), enabled.map(api => ({type:"signal", api,
      script:mask & 7 && (oldReads.includes(api) || api === "fetch") ? "private.test" : ""})), mode);
    const log = TraceLog.create({canvas,email,audio,device,geometry});
    for (const report of p.messages.slice(1)) assert(log.signal(report), mode);
    p.stop();
    p.restored();
    assert.equal(p.timers.size, 0);
  }
});

test("successful calls keep their receiver, arguments and return identity, throws stay silent", () => {
  const p = page();
  p.start("device+geometry");
  const secret = {field:"private value"};
  assert.equal(p.element.getBoundingClientRect(secret, 2), p.privateRect);
  assert.deepEqual(p.element.received, [secret, 2]);
  p.element.fail = true;
  assert.throws(() => p.element.getClientRects(), error => error === p.failure);
  assert.equal(p.navigator.deviceMemory, 23456);
  assert.deepEqual(p.reports, ["getBoundingClientRect|", "deviceMemory|"]);
  assert.equal(p.stacks(), 0);
  const saved = p.element.getBoundingClientRect;
  p.hide();
  assert(p.port.disconnected);
  p.restored();
  saved.call(p.element, secret);
  assert.equal(p.reports.length, 2);
  assert.equal(p.timers.size, 0);
});

test("unavailable and fixed properties signal partial coverage and a later page replacement survives stop", () => {
  const p = page({partial:true});
  p.start("device+geometry");
  assert.deepEqual(p.messages, [{type:"started", partial:true}]);
  assert.equal("deviceMemory" in p.navigator, false);
  assert.equal(p.navigator.hardwareConcurrency, 12345);
  p.element.getClientRects();
  assert.deepEqual(p.reports, ["hardwareConcurrency|"]);
  const newer = () => 15;
  Object.defineProperty(p.host.Navigator.prototype, "hardwareConcurrency", {get:newer});
  p.stop();
  assert.equal(p.navigator.hardwareConcurrency, 15);
});

test("the bridge and log reject unselected categories and hidden data, including forged script hosts", () => {
  const p = page();
  for (const mode of ["device+device", "geometry+audio", "network+device", "device+unknown", "__proto__", {}, ""]) p.start(mode);
  assert.deepEqual(p.messages, []);
  p.start("device");
  for (const detail of ["toBlob|", "getClientRects|", "hardwareConcurrency|private.test", "deviceMemory|2",
    "deviceMemory||", "deviceMemory|a|b", "deviceMemory", "fetch|private.test", "screen|", "__proto__|", {}]) p.forge(detail);
  assert.deepEqual(p.messages, [{type:"started", partial:false}]);
  const log = TraceLog.create({device:true});
  for (const api of [...oldReads, ...layouts, "screen", "__proto__"]) assert(!log.signal({api, script:""}));
  for (const api of [...devices, ...calls]) assert(!log.signal({api, script:"private.test"}));
  assert(log.signal({api:devices[0], script:"", value:12345, arguments:["private"], url:"https://private.test"}));
  assert.deepEqual(Object.keys(log.events[0]), ["id", "time", "kind", "api", "script"]);
  for (const extra of [{}, {action:{}}, {repeat:true}]) {
    const opts = Object.keys(extra).length ? {device:true, geometry:true, ...extra} : {};
    const off = TraceLog.create({documentId:"doc", ...opts});
    for (const api of [...devices, ...layouts, ...calls]) assert(!off.signal({api, script:""}));
  }
  p.stop();
});

test("the five-minute deadline and 1,000-report budget stop hooks even on a busy layout", () => {
  const p = page();
  p.start("geometry");
  assert.deepEqual([...p.timers.values()], [300000, 300000]);
  p.expire();
  p.element.getClientRects();
  assert.equal(p.reports.length, 0);
  p.restored();
  p.forge("getClientRects|");
  assert(p.port.disconnected);
  assert.equal(p.timers.size, 0);
  const busy = page();
  busy.start("geometry");
  for (let i=0;i<1100;i++) busy.element.getClientRects();
  assert.equal(busy.messages.filter(m => m.type === "signal").length, 1000);
  assert.deepEqual(busy.messages.at(-1), {type:"limit"});
  busy.restored();
  busy.stop();
});

test("all 13 reports compare separately, leave browser observations unchanged and use the same row limit", () => {
  const log = TraceLog.create({tabId:1, documentId:"doc", canvas:true, email:true, audio:true, device:true, geometry:true});
  const apis = [...oldReads, ...calls, ...devices, ...layouts];
  for (const api of apis.toReversed()) assert(log.signal({api, script:""}));
  assert(log.mark());
  assert(log.network({tabId:1, documentId:"doc", frameId:0, requestId:"id", type:"image",
    method:"GET", url:"https://media.test/path"}, "start"));
  for (const api of apis) assert(log.signal({api, script:""}));
  assert(log.finishComparison());
  const result = TraceReview.compared(log.events, log.comparison);
  assert.equal(result.state, "ok");
  assert.deepEqual(result.reports.map(r => r.api), apis);
  for (const {before, after} of result.reports) assert.equal(before.ids.length * after.ids.length, 1);
  assert.equal(result.groups.length, 1);
  assert.doesNotMatch(JSON.stringify(result.groups), /hardwareConcurrency|deviceMemory|getClientRects|script/);
  for (const read of log.events.slice(-4)) {
    const info = TraceLog.explain(read, log.events);
    assert.equal(info.frequency, 2);
    assert.match(info.data, /fingerprinting/);
    assert.match(info.limit, /cannot establish a transfer/);
  }
  for (let i=0;i<200;i++) assert(log.signal({api:layouts[0], script:""}));
  assert.equal(log.dropped, 27);
  assert.equal(log.events.length, 200);
  assert.equal(log.comparison, null);
  log.clear();
  assert.equal(log.dropped, 0);
  assert.equal(log.events.length, 0);
  assert(log.signal({api:devices[0], script:""}));
  log.erase();
  assert.equal(log.events.length, 0);
});
