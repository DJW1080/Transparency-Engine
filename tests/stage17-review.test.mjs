import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/repeat-test.js";
import "../extension/action-check.js";
import "../extension/trace-log.js";
import "../extension/trace-review.js";

const image = id => ({
  id, time:20000 + (id - 1) * 100, kind:"request", host:"media.test",
  method:"GET", type:"image", chain:id, hop:1, outcome:"completed",
  status:200, testHint:"none"
});
const worked = [
  {id:1, time:20000, kind:"read", api:"email", script:""},
  ...[2, 3, 4, 5, 6].map(image),
  {...image(7), outcome:"redirected", status:307, testHint:"exact"},
  {...image(8), host:"cdn.test", chain:7, hop:2},
  {id:9, time:20700, kind:"call", api:"fetch", script:""}
];

test("the sixth request is visible and a redirect hop counts separately", () => {
  const r = TraceReview.nearby(worked, 1, 8);
  assert.equal(r.state, "ok");
  assert.equal(r.total, 7);
  assert.deepEqual(r.groups.map(g => [g.host, g.refs.length, g.checks.exact]),
    [["media.test", 6, 1], ["cdn.test", 1, 0]]);
  assert.deepEqual(r.groups[0].refs.at(-1), {id:7, deltaMs:600});
  assert.deepEqual(r.reads, []);
  assert.deepEqual(r.calls, []);
});

test("a request can have earlier reports and a tie through the opening cutoff", () => {
  assert.deepEqual(TraceReview.nearby(worked, 8, 9), {
    state:"ok", total:2, groups:[],
    reads:[{id:1, deltaMs:-700}], calls:[{id:9, deltaMs:0}]
  });
  assert.deepEqual(TraceReview.nearby(worked, 8, 8).calls, []);
  assert.deepEqual(TraceReview.nearby(worked.slice(1), 7, 8),
    {state:"ok", total:0, groups:[], reads:[], calls:[]});
});

test("both directions include ties and exactly five seconds either side", () => {
  for (const [anchor, neighbour] of [[worked[8], image(2)], [image(2), worked[8]]]) {
    const events = [14999, 15000, 20000, 20000, 25000, 25001].map((time, index) => {
      const row = index === 2 ? anchor : neighbour;
      return {...row, time, id:index + 1};
    });
    const r = TraceReview.nearby(events, 3, 6);
    assert.equal(r.total, 3);
    assert.deepEqual(anchor.kind === "call" ? r.groups[0].refs : r.calls, [
      {id:2, deltaMs:-5000}, {id:4, deltaMs:0}, {id:5, deltaMs:5000}
    ]);
  }
});

test("missing, post-cutoff and ambiguous rows cannot anchor a review", () => {
  for (const args of [
    [worked.slice(1), 1, 9], [worked, 9, 8], [worked, 8, NaN],
    [[image(2), image(2)], 2, 2], [[image(2), image(1)], 1, 2],
    [[worked[0], image(2), image(2)], 1, 2], [[image(0)], 0, 1],
    [[worked[0], image(1.5)], 1, 2], [[worked[0], null], 1, 2]
  ]) {
    assert.deepEqual(TraceReview.nearby(...args), {state:"missing"});
  }
});

test("the whole retained range must have valid arrival times, even on the same side", () => {
  for (const time of [undefined, null, NaN, Infinity, -Infinity, 10000]) {
    const events = [...worked, {...worked[0], id:10, time}];
    assert.deepEqual(TraceReview.nearby(events, 1, 10), {state:"clock"});
    assert.equal(TraceReview.nearby(events, 1, 9).total, 7);
  }
});

test("only browser hints contribute to checks, independent of which report is selected", () => {
  const events = [
    {...worked[0], testHint:"exact", queryHint:"possibleEmail", script:"media.test"},
    {...image(2), testHint:"exact", queryHint:"possibleEmail"},
    {...image(3), testHint:"skipped", queryHint:"skipped"},
    {...image(4), testHint:undefined, queryHint:"possibleEmail"},
    image(5), worked[8]
  ];
  for (const id of [1, 9]) {
    const r = TraceReview.nearby(events, id, 9);
    assert.equal(r.total, 4);
    assert.deepEqual(r.groups[0].checks, {
      exact:1, sha256:0, both:0, none:1, skipped:1, unchecked:0, off:1, possibleEmail:2
    });
  }
});

test("rank by frequency then first ID, keeping IPs, subdomains and unknown hosts separate", () => {
  const hosts = ["media.test", "b.media.test", "a.media.test", "a.media.test", "b.media.test",
    "a.media.test", "127.0.0.1", "[::1]", "MEDIA.TEST", "media.test.", "", "bad..test", "bad..test"];
  const events = [worked[0], ...hosts.map((host, index) => ({
    ...image(index + 2), host, time:20000, method:index === 4 ? "POST" : "GET",
    testHint:index === 0 ? "exact" : "none"
  }))];
  const r = TraceReview.nearby(events, 1, 14);
  assert.deepEqual(r.groups.map(g => [g.host, g.refs.map(ref => ref.id)]), [
    ["a.media.test", [4, 5, 7]], ["b.media.test", [3, 6]], ["media.test", [2]],
    ["127.0.0.1", [8]], ["[::1]", [9]], [null, [10]], [null, [11]], [null, [12]],
    [null, [13]], [null, [14]]
  ]);
});

test("all 199 destinations are reachable with fresh references from a frozen log", () => {
  const events = Object.freeze([worked[0], ...Array.from({length:199}, (_, i) =>
    ({...image(i + 2), time:20000, host:"host" + i + ".test"}))].map(Object.freeze));
  const r = TraceReview.nearby(events, 1, 200);
  assert.equal(r.total, 199);
  assert.equal(r.groups.length, 199);
  assert.deepEqual(r.groups.at(-1), {host:"host198.test", refs:[{id:200, deltaMs:0}],
    checks:{exact:0, sha256:0, both:0, none:1, skipped:0, unchecked:0, off:0, possibleEmail:0}});
  r.groups[0].refs[0].id = 1000;
  r.groups[0].checks.none = 0;
  const again = TraceReview.nearby(events, 1, 200);
  assert.equal(again.groups[0].refs[0].id, 2);
  assert.equal(again.groups[0].checks.none, 1);
});

const request = {tabId:4, frameId:0, documentId:"first", requestId:"private-id",
  method:"GET", type:"image", url:"https://media.test/pixel"};
const options = {tabId:4, documentId:"first", browser:"Chrome"};

test("either original Trace row opens the same 307 and 200 observations", () => {
  const log = TraceLog.create({...options, test:true, query:true});
  const first = {...request, url:request.url + "?probe=" + log.testAddress};
  const second = {...request, url:"https://cdn.test/image"};
  assert(log.network(first, "start"));
  assert(log.network({...first, statusCode:307}, "redirect"));
  assert(log.network(second, "start"));
  assert(log.network({...second, statusCode:200}, "complete"));
  for (const id of [1, 2]) {
    assert.deepEqual(TraceReview.steps(log.events, id, 2), {
      state:"ok", nextUnknown:false, steps:[
        {id:1, hop:1, missingBefore:false, test:"exact", query:"possibleEmail"},
        {id:2, hop:2, missingBefore:false, test:"none", query:"none"}
      ]
    });
  }
});

test("only the first query matched", () => {
  const chain = TraceReview.steps(worked, 8, 8);
  assert.deepEqual(chain.steps.map(s => [s.id, s.hop, s.test]),
    [[7, 1, "exact"], [8, 2, "none"]]);
  assert.equal(chain.nextUnknown, false);
  assert.equal(TraceReview.steps(worked, 7, 7).nextUnknown, true);
  assert.equal(TraceReview.steps(worked.slice(7), 8, 8).steps[0].missingBefore, true);
});

test("a cached redirect and failed follow-up stay separate from a retry and another same-host chain", () => {
  const log = TraceLog.create({...options, test:true});
  const first = {...request, url:request.url + "?probe=" + log.testAddress};
  const other = {...request, requestId:"other"};
  assert(log.network(first, "start"));
  assert(log.network({...first, statusCode:307, fromCache:true}, "redirect"));
  assert(log.network(other, "start"));
  assert(log.network({...other, statusCode:307}, "redirect"));
  assert(log.network(request, "start"));
  assert(log.network(request, "error"));
  assert(log.network(request, "start"));
  assert(log.network(other, "start"));
  assert.equal(log.events[0].fromCache, true);
  assert.equal(log.events[2].outcome, "failed");
  for (const [id, expected] of [
    [3, [[1, "exact"], [3, "none"]]],
    [4, [[4, "none"]]],
    [5, [[2, "none"], [5, "none"]]]
  ]) {
    const result = TraceReview.steps(log.events, id, 5);
    assert.deepEqual(result.steps.map(s => [s.id, s.test]), expected);
    assert.equal(result.nextUnknown, false);
  }
});

test("a missing middle step is flagged without using time, page reports or guessed hops", () => {
  const first = {...worked[6]};
  for (const time of [first.time + 5001, first.time - 1, undefined, NaN]) {
    const events = Object.freeze([first, {...worked[8], id:8, chain:7, hop:2},
      {...image(9), chain:"7", hop:2}, {...image(10), chain:7, hop:3, time}].map(Object.freeze));
    const result = TraceReview.steps(events, 7, 10);
    assert.deepEqual(result.steps, [
      {id:7, hop:1, missingBefore:false, test:"exact", query:"off"},
      {id:10, hop:3, missingBefore:true, test:"none", query:"off"}
    ]);
  }
});

test("invalid anchors, chain IDs, hops and contradictory predecessors hide the entire chain", () => {
  const [first, last] = worked.slice(6, 8);
  const unavailable = {state:"unavailable", steps:[], nextUnknown:false};
  for (const args of [[worked, 1, 8], [worked, 8, 7], [worked, 10, 10], [worked, "7", 8],
    [[first, first], 7, 8], [[last, first], 7, 8], [[first, {...last, hop:1}], 7, 8],
    [[{...first, hop:3}, last], 8, 8]]) {
    assert.deepEqual(TraceReview.steps(...args), unavailable);
  }
  for (const invalid of [undefined, 0, -1, 1.5, NaN, "1", Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(TraceReview.steps([{...first, chain:invalid}], 7, 7), unavailable);
    assert.deepEqual(TraceReview.steps([first, {...last, hop:invalid}], 7, 8), unavailable);
  }
  for (const outcome of ["completed", "cached", "failed", "unconfirmed", undefined]) {
    assert.deepEqual(TraceReview.steps([{...first, outcome}, last], 8, 8), unavailable);
  }
});

test("disabled, skipped and unrecognised query checks cannot become matches", () => {
  for (const [query, test, expected] of [[false, false, "off"], [true, true, "skipped"]]) {
    const log = TraceLog.create({...options, query, test});
    assert(log.network({...request, url:request.url + "?probe=" + "x".repeat(8192)}, "start"));
    assert.deepEqual(TraceReview.steps(log.events, 1, 1).steps,
      [{id:1, hop:1, missingBefore:false, test:expected, query:expected}]);
  }
  const invalid = {...image(1), testHint:"possibleEmail", queryHint:"exact"};
  assert.deepEqual(TraceReview.steps([invalid], 1, 1).steps,
    [{id:1, hop:1, missingBefore:false, test:"off", query:"off"}]);
});

test("pending browser details and private values are excluded from serialised steps", () => {
  const log = TraceLog.create({...options, test:true});
  const url = request.url + "?probe=" + log.testAddress;
  assert(log.network({...request, url}, "start"));
  const events = [{...log.events[0], url, address:log.testAddress, script:"private-script.test"}];
  const result = TraceReview.steps(events, 1, 1);
  assert.equal(result.steps[0].test, "exact");
  const serialised = JSON.stringify(result);
  for (const value of ["_request", "_pending", request.requestId, request.url, log.testAddress, events[0].script]) {
    assert.equal(serialised.includes(value), false);
  }
});

// Drive the ordinary controller with a real log, a document port and a
// manually flushed render timer. A queued onclick can run before the timer.
async function trace(seed, filter = "all", access = async () => true, choices = {}, mode = "start") {
  const source = file => readFileSync(new URL("../extension/" + file, import.meta.url), "utf8");
  class Element {
    children = [];
    dataset = {};
    text = "";
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text + this.children.map(node => node.textContent ?? node).join(" "); }
    get firstElementChild() { return this.children[0]; }
    get lastChild() { return this.children.at(-1); }
    get lastElementChild() { return this.lastChild; }
    remove() { this.list.splice(this.list.indexOf(this),1); }
    get nextElementSibling() { return this.list[this.list.indexOf(this)+1]; }
    insertBefore(row, next) {
      if (row === next) return;
      if (row.list?.includes(row)) row.remove();
      row.list = this.children;
      this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, row);
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.text = ""; this.children = nodes; }
    all() { return [this, ...this.children.flatMap(node => node instanceof Element ? node.all() : [])]; }
    contains(node) { return this.all().includes(node); }
    querySelectorAll(selector) {
      const data = /^\[data-(\w+)(?:="?([\w-]+)"?)?\]$/.exec(selector);
      return this.all().filter(node => data ? data[1] in node.dataset &&
        (!data[2] || data[2] === String(node.dataset[data[1]])) : node.className?.split(" ").includes(selector.slice(1)));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
    focus() { if (!this.disabled) document.activeElement = this; }
    scrollIntoView() {}
    setAttribute(key, value) { this[key] = value; }
  }
  const ui = Object.fromEntries([...source("trace.html").matchAll(/\bid="(\w+)"/g)].map(([,id]) => [id,new Element()]));
  ui.filter.value = filter;
  ui.email.checked = ui.traceReview.hidden = true;
  const element = () => new Element();
  const document = {getElementById:id => ui[id], createElement:element, createDocumentFragment:element, addEventListener(){}};
  const event = () => ({addListener(fn) { this.fire = fn; }, removeListener() { delete this.fire; }});
  const runtime = {id:"test", onConnect:event()};
  const permissions = {onRemoved:event(), contains:access};
  const webRequest = Object.fromEntries(["onBeforeRequest","onSendHeaders","onResponseStarted",
    "onCompleted","onBeforeRedirect","onErrorOccurred"].map(name => [name,event()]));
  const key = "a".repeat(32);
  const ports = [];
  const tabs = {async update() {}, onRemoved:event(), onUpdated:event(), onDetached:event(), onActivated:event(), async sendMessage(id, message) {
    if (message.type === "traceInfo") return {key, site:"shop.test"};
    const onMessage = event(), onDisconnect = event();
    const port = {onMessage, onDisconnect};
    ports.push(port);
    const sender = {id:runtime.id, tab:{id}, url:"https://shop.test", frameId:0, documentId:"first"};
    runtime.onConnect.fire({name:"watch:" + message.ticket, sender, onMessage, onDisconnect,
      disconnect(){}, postMessage({watch}) { port.watch = watch; onMessage.fire({type:"started"}); }});
    return true;
  }};
  const timers = [];
  vm.runInNewContext(["trace-review-view.js","trace.js"].map(source).join("\n"), {
    crypto, Date, document, window:{addEventListener(){}}, location:{hash:"#4." + key},
    chrome:{runtime, tabs, webRequest, permissions, windows:{onFocusChanged:event()}},
    Policy, TraceReview, RequestInspector, RequestEvidence, ActionCheck, RepeatTest,
    TraceLog:{...TraceLog, create(options) { const log = TraceLog.create(options); seed(log, options); return log; }},
    setTimeout(fn, delay) { if (delay === 120) timers.push(fn); return fn; },
    setInterval(){}, clearTimeout(){}, clearInterval(){}
  });
  await new Promise(resolve => setImmediate(resolve));
  for (const [key, value] of Object.entries(choices)) {
    ui[key].checked = value;
    ui[key].onchange();
  }
  ui.actionDuration.value = "10000";
  await ui[mode].onclick();
  return {ui, document, timers, permissions, tabs, ports, start:webRequest.onBeforeRequest.fire, flush:() => timers.shift()()};
}

test("a one-tick lead after Quiet 2 stops the action prompt until the user explicitly starts over", async t => {
  let now = 1000, log, action;
  t.mock.method(Date, "now", () => now);
  const {ui, document, start} = await trace((created, options) => {
    log = created;
    action = options.action;
  }, "all", undefined, {}, "actionCheck");
  assert(action.begin(1000, 0));
  now = 1200;
  start({...request, timeStamp:1200.5});
  assert(action.end(11000, 10000));
  assert(action.begin(12000, 11000));
  assert(action.end(22000, 21000));
  now = 22001;
  start({...request, requestId:"unassigned", timeStamp:22002});
  assert.equal(action.gap, "future");
  assert.equal(action.periodOf(1), 0);
  assert.equal(action.periodOf(2), undefined);
  assert.equal(log.events.length, 2);
  assert(ui.beginPeriod.disabled && ui.actionGuide.hidden && ui.actionConfirm.hidden);
  assert.match(ui.actionStatus.textContent, /Inconclusive/);
  assert(!ui.restartAction.hidden);
  assert(!action.begin(23000, 22000));
  ui.restartAction.onclick();
  assert.equal(log.events.length, 0);
  assert.equal(action.closed, 0);
  assert.equal(action.gap, null);
  assert.equal(action.periodOf(1), undefined);
  assert(ui.restartAction.hidden && !ui.beginPeriod.disabled);
  assert.equal(document.activeElement, ui.beginPeriod);
  assert(action.begin(24000, 23000));
  now = 25000;
  start({...request, requestId:"fresh", timeStamp:25000});
  assert.equal(action.periodOf(log.events[0].id), 0);
  // An event queued on the old restart button cannot erase a new trial.
  ui.restartAction.onclick();
  assert.equal(log.events.length, 1);
  ui.stop.onclick();
});

test("an earlier evidence gap cannot hide a later future start or keep the next action available", async t => {
  let action;
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const {ui, start} = await trace((_, options) => {
    action = options.action;
  }, "all", undefined, {}, "actionCheck");
  for (const [gap, reason] of [["document", /could not identify the document/], ["boundary", /on a period boundary/],
    ["invalid", /usable request start/], ["late", /after its period ended/]]) {
    now = 1500;
    assert(action.begin(1000, 0));
    if (gap === "document") action.invalidate("document");
    else {
      if (gap === "late") {
        assert(action.end(11000, 10000));
        now = 11001;
      }
      start({...request, timeStamp:gap === "invalid" ? NaN : gap === "boundary" ? 1000 : 1400});
    }
    assert.equal(action.gap, gap);
    start({...request, requestId:"future", timeStamp:now+1});
    assert(action.aborted && !action.open);
    assert.equal(action.gap, gap);
    assert.match(ui.actionStatus.textContent, reason);
    assert.match(ui.actionStatus.textContent, /appeared to start after it was received/);
    assert(ui.actionGuide.hidden && !ui.restartAction.hidden);
    ui.restartAction.onclick();
    assert(!action.aborted && action.gap === null && ui.restartAction.hidden);
    assert.doesNotMatch(ui.actionStatus.textContent, /Inconclusive/);
  }
  ui.stop.onclick();
});

for (const mode of ["actionCheck", "repeat", "baseline"]) {
  test(mode + " excludes ordinary destination review and both query checks", async () => {
    let log;
    const {ui, start, flush, ports} = await trace(value => { log = value; }, "all", undefined,
      {test:true, hashTest:true, query:true, device:true, geometry:true}, mode);
    assert.equal(ports[0].watch, "network");
    ports[0].onMessage.fire({type:"signal", api:"hardwareConcurrency", script:""});
    ports[0].onMessage.fire({type:"signal", api:"getClientRects", script:""});
    start({...request, url:request.url + "?visitor=sample%40example.invalid"});
    flush();
    assert(!ui.live.hidden);
    assert.equal(log.markerState,"off");
    assert.equal(log.events.length,1);
    assert(!("testHint" in log.events[0]) && !("queryHint" in log.events[0]));
    assert(ui.experiment.hidden && ui.destinationBar.hidden && ui.reviewDestinations.disabled);
    assert(ui.autoInvestigation.hidden && !ui.autoFinding.textContent && !ui.autoReport.textContent);
    assert(!ui.autoRequest.onclick && !ui.autoRead.onclick);
    assert.equal(ui.reviewDestinations.onclick,null);
    ui.stop.onclick();
  });
}

test("ordinary Trace surfaces its strongest retained request and nearby read without a manual mark", async t => {
  let now = 2000;
  t.mock.method(Date, "now", () => now);
  const {ui, document, start, ports, flush} = await trace(() => {}, "read", undefined, {test:true, query:true});
  assert(!ui.autoInvestigation.hidden && ui.autoRequest.hidden && ui.autoRead.hidden);
  ports[0].onMessage.fire({type:"signal", api:"email", script:"private.test"});
  flush();
  assert.match(ui.autoReport.textContent, /Page report · Email field read/);
  assert(ui.autoRequest.hidden && !ui.autoRead.hidden);
  now += 500;
  start({...request, url:request.url + "?private=" + ui.testAddress.value});
  start({...request, url:"https://shape.test/?private=fictional%40example.invalid"});
  flush();
  assert.equal(ui.filter.value, "read");
  assert.match(ui.autoFinding.textContent, /Browser request · media\.test.*matched the test address/);
  assert.match(ui.autoReport.textContent, /Received 500 ms before/);
  assert.match(ui.autoScope.textContent, /Delivery is unknown.*cannot establish a link.*imitate or hide/);
  assert.doesNotMatch(ui.autoFinding.textContent + ui.autoReport.textContent, /private|@|shape\.test|example\.invalid/);
  assert.equal(ui.events.children.length, 1);
  assert.notEqual(ui.events.firstElementChild["aria-pressed"], "true");
  ui.autoRequest.onclick();
  assert.equal(ui.filter.value, "all");
  assert.equal(ui.events.querySelector("[data-id=2]")["aria-pressed"], "true");
  assert.equal(document.activeElement, ui.details);
  ui.autoRead.onclick();
  assert.equal(ui.events.querySelector("[data-id=1]")["aria-pressed"], "true");
  const inspect = ui.autoRequest.onclick;
  ui.reviewDestinations.onclick();
  assert(ui.autoRequest.disabled && ui.autoRead.disabled);
  inspect();
  assert(!ui.traceReview.hidden);
  ui.stop.onclick();
  assert(ui.autoInvestigation.hidden && !ui.autoRequest.onclick && !ui.autoRead.onclick);
  assert(!ui.autoFinding.textContent && !ui.autoReport.textContent && !ui.autoScope.textContent);
});

test("automatic Trace discards stale controls across a new lead, a full log, Clear and permission loss", async () => {
  const {ui, start, flush, permissions} = await trace(log => log.network(request,"start"),
    "request", async () => false, {query:true});
  assert.match(ui.autoScope.textContent, /Coverage is limited/);
  const old = ui.autoRequest.onclick;
  start({...request, url:"https://shape.test/?private=fictional%40example.invalid"});
  old();
  flush();
  assert.match(ui.autoFinding.textContent, /shape\.test.*looks like an email/);
  assert.equal(ui.filter.value, "request");
  const beforeDiscard = ui.autoRequest.onclick;
  for (let i = 0; i < 200; i++) start(request);
  beforeDiscard();
  assert.equal(ui.filter.value, "request");
  flush();
  assert.doesNotMatch(ui.autoFinding.textContent, /shape\.test/);
  assert.match(ui.autoScope.textContent, /Coverage is limited/);
  const beforeClear = ui.autoRequest.onclick;
  ui.clear.onclick();
  assert(ui.autoRequest.hidden && ui.autoRead.hidden);
  assert.doesNotMatch(ui.autoFinding.textContent, /media\.test/);
  start(request);
  flush();
  beforeClear();
  assert.notEqual(ui.events.firstElementChild["aria-pressed"], "true");
  const beforeStop = ui.autoRequest.onclick;
  permissions.onRemoved.fire();
  beforeStop();
  assert(ui.autoInvestigation.hidden && !ui.autoFinding.textContent && !ui.autoRequest.onclick);
});

test("an automatic lead cannot reopen an expired watch before the next timer", async t => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const {ui} = await trace(log => log.network(request, "start"));
  now = 300000;
  ui.autoRequest.onclick();
  assert(ui.live.hidden && ui.autoInvestigation.hidden && !ui.autoFinding.textContent);
});

test("ordinary watches warn about pending, restricted or unverifiable website access in both views", async () => {
  for (const result of [false, new Error("unavailable"), true]) {
    const pending = Promise.withResolvers();
    const checks = [];
    const {ui, document} = await trace(log => {
      log.signal({api:"email", script:""});
      log.network({...request, url:"https://shop.test/image"}, "start");
    }, "read", ({origins}) => {
      checks.push([...origins]);
      return pending.promise;
    });
    ui.events.firstElementChild.onclick();
    ui.details.querySelector("[data-review=nearby]").onclick();
    const group = ui.traceReview.querySelector("[data-host]");
    group.focus();
    const warnings = [ui.gaps, ui.traceReview.querySelector(".reviewWarning")];
    assert.equal(ui.gaps.hidden, false);
    for (const panel of warnings) assert.match(panel.textContent, /Checking website access.*may miss requests/);
    if (result instanceof Error) pending.reject(result);
    else pending.resolve(result);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(document.activeElement, group);
    assert.equal(ui.reviewStatus.textContent, "");
    assert.equal(ui.gaps.hidden, result === true);
    for (const panel of warnings) {
      if (result === true) assert.equal(panel.textContent, "");
      else {
        assert.match(panel.textContent, result === false ? /Website access is restricted/ : /could not verify website access/);
        assert.match(panel.textContent, /may miss requests to other destinations/);
        assert.doesNotMatch(panel.textContent, /page hooks|document identifiers/);
      }
    }
    group.onclick();
    assert.equal(ui.traceReview.querySelector(".reviewWarning").textContent, ui.gaps.textContent);
    assert.deepEqual(checks, [["http://*/*", "https://*/*"]]);
  }
});

test("a late website access result cannot revive a stopped watch or redraw its replacement", async () => {
  for (const restart of [false, true]) {
    const pending = Promise.withResolvers();
    const {ui, permissions} = await trace(log => log.network(request, "start"), "all", () => pending.promise);
    assert.match(ui.gaps.textContent, /Checking website access/);
    ui.stop.onclick();
    if (restart) {
      permissions.contains = async () => true;
      await ui.start.onclick();
      ui.events.firstElementChild.onclick();
      ui.details.querySelector("[data-review=nearby]").onclick();
    }
    const details = ui.details.firstElementChild;
    pending.resolve(false);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(ui.live.hidden, !restart);
    assert.equal(ui.traceReview.hidden, !restart);
    assert.equal(ui.details.firstElementChild, details);
    assert.equal(ui.gaps.textContent, "");
    assert.doesNotMatch(ui.traceReview.textContent, /website access/i);
  }
});

test("review focus names the selected host, original row and redirect without announcing new starts", async () => {
  const {ui, document, start, flush} = await trace(log => {
    log.signal({api:"email", script:""});
    log.network(request, "start");
    log.network({...request, statusCode:307}, "redirect");
    log.network({...request, url:"https://cdn.test/image"}, "start");
  }, "read");
  const region = ui.traceReview;
  const check = pattern => {
    assert.equal(document.activeElement, region);
    assert.match(region["aria-label"], pattern);
    assert.equal(ui.reviewStatus.textContent, "");
  };
  ui.events.firstElementChild.onclick();
  ui.details.querySelector("[data-review=nearby]").onclick();
  check(/Nearby requests.*Row 1/i);
  region.querySelector("[data-host]").onclick();
  check(/Nearby requests.*media\.test/);
  region.querySelector("[data-row=2]").onclick();
  check(/Original observation.*Row 2.*media\.test/);
  region.querySelector("[data-review=steps]").onclick();
  check(/Browser redirect steps.*Row 2.*media\.test/);
  const label = region["aria-label"];
  start(request);
  flush();
  assert.equal(region["aria-label"], label);
  assert.equal(ui.reviewStatus.textContent, "");
  region.querySelector("[data-row=3]").onclick();
  check(/Original observation.*Row 3.*cdn\.test/);
  ui.stop.onclick();
  assert.doesNotMatch(region["aria-label"], /Row|\.test/);
});

test("a start without a document ID updates an empty review and the timeline once", async () => {
  const {ui, timers, start, flush} = await trace(log => log.signal({api:"email", script:""}));
  ui.events.firstElementChild.onclick();
  ui.details.querySelector("[data-review=nearby]").onclick();
  assert.match(ui.traceReview.textContent, /No requests observed/);
  assert.doesNotMatch(ui.traceReview.textContent, /document identifiers/);
  start({...request, documentId:"other"});
  assert.equal(timers.length, 0);
  start({...request, documentId:undefined});
  assert.equal(timers.length, 1);
  flush();
  assert.match(ui.gaps.textContent, /document identifiers/);
  assert.match(ui.traceReview.textContent, /document identifiers/);
  assert.match(ui.counts.textContent, /0 requests/);
  start({...request, documentId:undefined});
  assert.equal(timers.length, 0);
});

test("wrong-document starts are excluded and permission loss retires even queued review buttons", async () => {
  const {ui, timers, permissions, start} = await trace(log => log.events.push(...worked.slice(0, 8)), "read");
  ui.events.firstElementChild.onclick();
  const open = ui.details.querySelector("[data-review=nearby]").onclick;
  open();
  const group = ui.traceReview.querySelector("[data-host]").onclick;
  start({...request, documentId:"other"});
  assert.equal(timers.length, 0);
  assert.match(ui.traceReview.textContent, /7 requests/);
  permissions.onRemoved.fire();
  group();
  open();
  assert(ui.live.hidden && ui.traceReview.hidden);
  for (const panel of [ui.traceReview, ui.reviewStatus, ui.events, ui.details]) assert.equal(panel.textContent, "");
});

test("external entries cannot refresh a live review or replace it just after a discard", async () => {
  const {ui, document, start, flush} = await trace(log => {
    log.network(request, "start");
    log.network(request, "start");
    log.signal({api:"email", script:""});
  }, "read");
  const entry = () => ui.details.querySelector("[data-review=nearby]");
  const control = name => ui.traceReview.querySelector("[data-review=" + name + "]");
  ui.events.firstElementChild.onclick();
  const queued = entry().onclick;
  queued();
  assert(entry().disabled);
  start(request);
  queued();
  entry().onclick();
  flush();
  assert(entry().disabled);
  assert.equal(ui.traceReview.querySelector(".reviewNew").hidden, false);
  control("refresh").onclick();
  assert.equal(ui.traceReview.querySelector(".reviewNew").hidden, true);
  control("close").onclick();
  assert(!entry().disabled);
  assert.equal(document.activeElement, entry());
  queued();
  assert(ui.traceReview.hidden);
  entry().onclick();
  for (let n = 5; n <= 201; n++) start(request);
  entry().onclick();
  flush();
  assert(ui.traceReview.hidden);
  assert.match(ui.reviewStatus.textContent, /Earlier rows were discarded/);
  assert(!entry().disabled);
  start(request);
  entry().onclick();
  assert(ui.traceReview.hidden, "a stale opener cannot capture the next discard");
});

test("invalid receipt times leave original redirect details readable without offsets", async () => {
  for (const time of [undefined, NaN, Infinity]) {
    const {ui} = await trace(log => log.events.push(worked[6], {...worked[7], time}));
    assert.match(ui.events.textContent, /Time unavailable/);
    ui.events.firstElementChild.onclick();
    assert.match(ui.details.textContent, /Could not compare times/);
    assert.equal(ui.details.querySelectorAll("[data-quick]").length, 0);
    ui.details.querySelector("[data-review=steps]").onclick();
    assert(ui.details.querySelector("[data-review=nearby]").disabled);
    assert(ui.details.querySelector("[data-review=steps]").disabled);
    assert.match(ui.traceReview.textContent, /Could not compare times/);
    assert.doesNotMatch(ui.traceReview.textContent, /Received earlier|Received later/);
    ui.traceReview.querySelector("[data-row=8]").onclick();
    assert.match(ui.traceReview.textContent, /Time unavailable/);
    assert.match(ui.traceReview.textContent, /media\.test → cdn\.test/);
  }
});

test("contradictory redirect hops never reappear as a chain in original details", async () => {
  const {ui} = await trace(log => log.events.push(image(7), worked[7]));
  ui.events.firstElementChild.onclick();
  assert.doesNotMatch(ui.details.textContent, /Redirect chain/);
  ui.details.querySelector("[data-review=steps]").onclick();
  assert.match(ui.traceReview.textContent, /Redirect details unavailable/);
  ui.traceReview.querySelector("[data-row=8]").onclick();
  assert.doesNotMatch(ui.traceReview.textContent, /Redirect chain/);
  assert.match(ui.traceReview.textContent, /Redirect details unavailable/);
});

test("same-host quick links in the same second identify their original rows", async () => {
  const {ui} = await trace(log => log.events.push(...worked.slice(0, 8)), "read");
  ui.events.firstElementChild.onclick();
  const links = ui.details.querySelectorAll("[data-quick]");
  assert.match(ui.details.textContent, /Showing 5 of 7/);
  assert.deepEqual(links.map(link => Number(link.dataset.quick)), [2,3,4,5,6]);
  for (const link of links) assert(link.textContent.includes("Row " + link.dataset.quick));
});

test("whole watch spans a late redirect behind a Reads filter and restores the exact controls", async () => {
  const {ui, document, start, flush} = await trace(log => {
    log.events.push({id:1,kind:"read",api:"email",time:1000,script:""},
      {...image(2),time:1500, outcome:"redirected", status:307, testHint:"exact"},
      {...image(3),time:6500, host:"cdn.test",chain:2,hop:2,testHint:"sha256"});
  }, "read", undefined, {test:true,hashTest:true});
  const view = ui.traceReview;
  const control = key => view.querySelector("[data-review="+key+"]");
  ui.events.firstElementChild.onclick();
  assert(ui.reviewDestinations?.onclick);
  ui.reviewDestinations.onclick();
  assert.match(view.textContent,/Destinations in this watch/);
  assert.match(view.textContent,/2 requests · 2 destinations/);
  assert.match(view.textContent,/1 SHA-256 match/);
  assert.match(view.textContent,/Through row 3/);
  assert(!view.textContent.includes("5 seconds"));
  assert(ui.details.querySelector("[data-review=nearby]").disabled);
  assert.equal(control("host").dataset.host, "media.test");
  control("host").onclick();
  assert.equal(control("row").dataset.row, 2);
  control("row").onclick();
  control("steps").onclick();
  assert.match(view.textContent,/Step 1.*Test address matched.*Step 2.*SHA-256 matched/);
  assert.doesNotMatch(view.textContent,/nearby window|Received later|NaN/);
  view.querySelector("[data-row=3]").onclick();
  assert.match(view.textContent,/SHA-256.*confirm delivery/);
  control("back").onclick();
  assert.equal(document.activeElement,view.querySelector("[data-row=3]"));
  control("back").onclick();
  assert.equal(document.activeElement,control("steps"));
  control("back").onclick();
  assert.equal(document.activeElement,control("row"));
  control("back").onclick();
  assert.equal(document.activeElement,control("host"));
  control("close").onclick();
  assert.equal(document.activeElement,ui.reviewDestinations);
  assert.equal(ui.filter.value,"read");
  assert.match(ui.details.textContent,/Email field read/);
  assert(!ui.details.querySelector("[data-review=nearby]").disabled);
  ui.stop.onclick();
});

for (const hashTest of [true, false]) {
  test("Show matches preserves order and keeps email evidence independent with hash checking " +
    (hashTest ? "on" : "off"), async () => {
    const hints = hashTest ? ["none", "exact", "sha256", "both", "skipped"] :
      ["none", "exact", "none", "exact", "skipped"];
    const {ui} = await trace(log => {
      log.events.push(...hints.map((testHint, i) => ({...image(i + 1), testHint,
        queryHint:i === 0 || i === 3 ? "possibleEmail" : i === 4 ? "skipped" : "none"})));
    }, "all", undefined, {test:true,hashTest,query:true});
    ui.showExact.onclick();
    const visible = () => ui.events.children.map(row => Number(row.dataset.id));
    assert.equal(ui.filter.value, hashTest ? "matched" : "exact");
    assert.deepEqual(visible(), hashTest ? [4,3,2] : [4,2]);
    assert.equal(ui.events.firstElementChild["aria-pressed"], "true");
    assert.match(ui.events.firstElementChild.textContent, /Possible email in URL/);
    assert.equal(ui.events.textContent.includes("SHA-256"), hashTest);
    ui.filter.value = "possibleEmail";
    ui.filter.onchange();
    assert.deepEqual(visible(), [4,1]);
    ui.stop.onclick();
  });
}

test("whole watch holds a cutoff, closes on eviction or permissions loss and rejects stale entries", async () => {
  const {ui, permissions, start, flush} = await trace(log => log.signal({api:"email",script:""}), "read");
  assert(ui.reviewDestinations.disabled);
  assert.match(ui.destinationsHint.textContent,/No requests observed/);
  start(request);
  flush();
  const entry = ui.reviewDestinations.onclick;
  entry();
  const view = ui.traceReview;
  const control = key => view.querySelector("[data-review="+key+"]");
  const old = control("host").onclick;
  start(request);
  flush();
  ui.reviewDestinations.onclick();
  assert.match(view.textContent,/1 request · 1 destination/);
  assert(!view.querySelector(".reviewNew").hidden);
  control("refresh").onclick();
  assert.match(view.textContent,/2 requests · 1 destination/);
  old();
  assert(control("host"));
  for(let n=4;n<=201;n++) start(request);
  flush();
  assert(view.hidden && !view.textContent);
  entry();
  assert(view.hidden);
  ui.reviewDestinations.onclick();
  assert.match(view.textContent,/Earlier rows were discarded/);
  const stale = ui.reviewDestinations.onclick;
  ui.clear.onclick();
  start(request);
  flush();
  stale();
  assert(view.hidden);
  ui.reviewDestinations.onclick();
  assert(!view.hidden);
  permissions.onRemoved.fire();
  assert(view.hidden && !view.textContent && !ui.destinationsHint.textContent);
});

for (const cause of ["disconnect", "tab closed", "URL changed", "navigation", "permission removed"]) {
  test("whole-watch controls cannot survive a replacement after " + cause, async t => {
    const pending = Promise.withResolvers();
    t.mock.method(crypto.subtle, "digest", () => pending.promise, {times:1});
    const {ui, tabs, ports, start, permissions, flush} = await trace(log => log.network(request,"start"),
      "all", undefined, {test:true, hashTest:true});
    const open = ui.reviewDestinations.onclick;
    open();
    const host = ui.traceReview.querySelector("[data-host]");
    ports[0].onMessage.fire({type:"limit"});
    flush();
    assert.match(ui.traceReview.textContent, /1,000 page report limit/);
    assert(ui.selectAddress.disabled && !ui.testAddress.value);
    if (cause === "disconnect") ports[0].onDisconnect.fire();
    if (cause === "tab closed") tabs.onRemoved.fire(4);
    if (cause === "URL changed") tabs.onUpdated.fire(4,{url:"https://shop.test/next"});
    if (cause === "navigation") start({...request, type:"main_frame"});
    if (cause === "permission removed") permissions.onRemoved.fire();
    assert(ui.live.hidden && ui.traceReview.hidden && !ui.traceReview.textContent);
    assert(!ui.testAddress.value && !ui.hashTest.checked);
    await new Promise(resolve => setImmediate(resolve));
    ui.test.checked = true;
    ui.test.onchange();
    await ui.start.onclick();
    const next = ui.testAddress.value;
    assert(next && !ui.live.hidden && !ui.reviewDestinations.disabled);
    pending.resolve(new Uint8Array(32));
    await new Promise(resolve => setImmediate(resolve));
    open();
    assert(ui.traceReview.hidden && ui.testAddress.value === next);
    ui.reviewDestinations.onclick();
    host.onclick();
    assert(ui.traceReview.querySelector("[data-host]") && !ui.traceReview.querySelector("[data-row]"));
    assert.doesNotMatch(ui.traceReview.textContent, /1,000 page report limit|SHA-256/);
    ui.stop.onclick();
  });
}

test("hash controls show preparation failure and cannot repopulate after Stop", async t => {
  const queue = [];
  t.mock.method(crypto.subtle, "digest", () => {
    const p = Promise.withResolvers();
    queue.push(p);
    return p.promise;
  });
  const {ui, start, flush} = await trace(()=>{}, "all", undefined, {test:true,hashTest:true});
  assert(ui.selectAddress.disabled && !ui.testAddress.value);
  assert.match(ui.testCount.textContent,/Preparing/);
  start(request); flush();
  queue[0].reject(Error("fixture-private"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(ui.testCount.textContent,/Hash check unavailable/);
  assert(!ui.testCount.textContent.includes("fixture-private"));
  ui.reviewDestinations.onclick();
  assert.match(ui.traceReview.textContent,/1 unchecked/);
  ui.clear.onclick();
  ui.stop.onclick();
  queue[1].resolve(new Uint8Array(32));
  await new Promise(resolve=>setImmediate(resolve));
  assert(!ui.testAddress.value && ui.experiment.hidden && !ui.testCount.textContent);
  assert(!ui.hashTest.checked && ui.hashTest.disabled);
  ui.test.checked = true;
  ui.test.onchange();
  assert(!ui.hashTest.disabled && !ui.hashTest.checked);
  ui.hashTest.checked = true;
  ui.test.checked = false;
  ui.test.onchange();
  assert(!ui.hashTest.checked && ui.hashTest.disabled);
});

for (const first of ["digest", "render"]) {
  test("an expired watch is erased when the pending " + first + " finishes first", async t => {
    let time = 10000;
    t.mock.method(Date, "now", () => time);
    const pending = Promise.withResolvers();
    t.mock.method(crypto.subtle, "digest", () => pending.promise);
    const {ui, start, flush} = await trace(()=>{}, "all", undefined, {test:true,hashTest:true});
    time += 299950;
    start(request);
    assert(!ui.live.hidden && ui.selectAddress.disabled && !ui.testAddress.value);
    time += 51;
    const finishDigest = async () => {
      pending.resolve(new Uint8Array(32));
      await new Promise(resolve => setImmediate(resolve));
    };
    if (first === "digest") await finishDigest();
    else flush();
    assert(ui.live.hidden && ui.selectAddress.disabled && !ui.testAddress.value);
    if (first === "digest") flush();
    else await finishDigest();
    assert(ui.live.hidden && ui.selectAddress.disabled && !ui.testAddress.value && !ui.events.textContent);
  });
}

test("combined matches count once in whole-watch totals even on separate pages", async () => {
  const {ui,document} = await trace(log => {
    log.events.push(...Array.from({length:21},(_,i)=>({...image(i+1),host:"d"+i+".test",
      testHint:i%2 ? "sha256":"both", time:i===3 ? NaN : i})));
  }, "all", undefined, {test:true,hashTest:true});
  const view = ui.traceReview;
  ui.reviewDestinations.onclick();
  assert.match(view.textContent,/21 matching requests/);
  assert.match(view.textContent,/10 SHA-256 matches/);
  assert.match(view.textContent,/11 combined matches/);
  const next = view.querySelector("[data-review=hosts1]");
  next.onclick();
  const last = view.querySelector("[data-host]");
  assert.equal(last.dataset.host,"d20.test");
  last.onclick();
  assert.doesNotMatch(view.textContent,/NaN|Received|earlier|later/);
  view.querySelector("[data-review=back]").onclick();
  assert.equal(document.activeElement,view.querySelector("[data-host]"));
  assert.equal(document.activeElement.dataset.host,"d20.test");
  ui.stop.onclick();
});

test("whole watch reaches the 21st request and redirect without a nearby anchor", async () => {
  const {ui} = await trace(log => {
    log.events.push(...Array.from({length:21},(_,i)=>({...image(i+1),
      testHint:undefined, chain:1, hop:i+1, outcome:i===20?"completed":"redirected", status:i===20?200:307})));
  });
  ui.reviewDestinations.onclick();
  const view = ui.traceReview;
  const hit = key => view.querySelector("[data-review="+key+"]").onclick();
  assert.doesNotMatch(view.textContent,/matching request|unchecked|SHA-256/);
  hit("host");
  hit("requests1");
  hit("row");
  hit("steps");
  hit("steps1");
  assert.match(view.textContent,/Step 21.*Row 21/);
  assert.doesNotMatch(view.textContent,/nearby window|NaN/);
  ui.stop.onclick();
});

// Use the real start path so row numbers continue to advance across Clear.
const countLink = (ui, period) => ui.comparisonRows.querySelector("[data-period=" + period + "]");
const reportLink = (ui, period) => ui.reportRows.querySelector("[data-period=" + period + "]");
const suggestion = (ui, source) => ui.comparisonGuide.querySelector("[data-inspect=" + source + "]");
const reviewButton = (ui, key) => ui.traceReview.querySelector("[data-review=" + key + "]");
const reviewIds = ui => ui.traceReview.querySelectorAll("[data-row]").map(b => Number(b.dataset.row));

test("a filtered comparison opens every contributing row and restores the selected read", async () => {
  const {ui, document} = await trace(log => {
    for (const testHint of ["exact","sha256","none"]) {
      log.network(request, "start");
      log.events.at(-1).testHint = testHint;
    }
    log.signal({api:"email", script:""});
  }, "read", undefined, {test:true, hashTest:true});
  ui.events.firstElementChild.onclick();
  ui.mark.onclick();
  ui.finish.onclick();
  const button = countLink(ui, "before");
  assert(button && button.textContent === "3");
  assert(!countLink(ui, "after"));
  assert.match(button["aria-label"], /Before the mark.*media.test.*GET.*image/);
  assert.match(ui.comparisonRows.textContent,/1 address match.*1 SHA-256 match.*1 checked without a match/);
  button.onclick();
  assert.deepEqual(reviewIds(ui), [1,2,3]);
  assert(ui.reviewDestinations.disabled && button.disabled);
  assert(ui.details.querySelector("[data-review=nearby]").disabled);
  assert(!reviewButton(ui,"refresh"));
  assert.match(ui.traceReview.textContent,/Before the mark.*Through row 4/);
  reviewButton(ui,"row").onclick();
  assert.match(ui.traceReview.textContent,/Before the mark.*Row 1.*Test address matched/);
  reviewButton(ui,"back").onclick();
  assert.equal(document.activeElement, reviewButton(ui,"row"));
  reviewButton(ui,"close").onclick();
  assert.equal(ui.filter.value,"read");
  assert.equal(document.activeElement,button);
  assert.equal(ui.events.firstElementChild["aria-pressed"],"true");
  ui.reviewDestinations.onclick();
  assert(button.disabled);
  reviewButton(ui,"close").onclick();
  assert(!button.disabled);
});

test("21 rows and the last match retain their page across details", async () => {
  const {ui,document} = await trace(log => {
    for (let i=0;i<21;i++) log.network(request,"start");
    log.events.at(-1).testHint = "exact";
  }, "all", undefined, {test:true});
  ui.mark.onclick();
  ui.finish.onclick();
  const button = countLink(ui,"before");
  assert.equal(button.textContent,"21");
  assert.match(ui.comparisonScope.textContent,/Exact address only/);
  assert.match(ui.comparisonRows.textContent,/No exact query match/);
  button.onclick();
  assert.equal(reviewIds(ui).length,20);
  reviewButton(ui,"requests1").onclick();
  assert.deepEqual(reviewIds(ui),[21]);
  assert.match(ui.traceReview.textContent,/Test address matched/);
  assert.doesNotMatch(ui.traceReview.textContent,/SHA-256/);
  reviewButton(ui,"row").onclick();
  reviewButton(ui,"back").onclick();
  assert.deepEqual(reviewIds(ui),[21]);
  assert.equal(document.activeElement,reviewButton(ui,"row"));
  reviewButton(ui,"close").onclick();
  assert.equal(document.activeElement,button);
});

test("split chain and pending response respect the cut even after another hop", async () => {
  let log;
  const {ui,document,start,flush} = await trace(l => { log=l; l.network(request,"start"); });
  ui.mark.onclick();
  log.network({...request,statusCode:307},"redirect");
  log.network(request,"start");
  ui.finish.onclick();
  assert.match(ui.comparisonScope.textContent,/Query checks were off/);
  countLink(ui,"after").onclick();
  assert.deepEqual(reviewIds(ui),[2]);
  reviewButton(ui,"row").onclick();
  reviewButton(ui,"steps").onclick();
  assert.deepEqual(reviewIds(ui),[1,2]);
  const step = ui.traceReview.querySelector("[data-row=1]");
  step.focus();
  log.network({...request,statusCode:307},"redirect");
  start({...request,url:"https://later.test/image"});
  flush();
  assert.equal(document.activeElement,step);
  assert.deepEqual(reviewIds(ui),[1,2]);
  assert.match(ui.traceReview.textContent,/Step 1.*Before the mark.*Step 2.*After the mark.*HTTP 307.*Next step unknown/);
  assert.doesNotMatch(ui.traceReview.textContent,/later.test|5 seconds|outside nearby|Refresh review/i);
  step.onclick();
  assert.match(ui.traceReview.querySelector(".reviewDetail").textContent,/Before the mark.*2 .*both periods/);
  assert.doesNotMatch(ui.traceReview.textContent,/later.test/);
  for (let i=0;i<3;i++) reviewButton(ui,"back").onclick();
  assert.deepEqual(reviewIds(ui),[2]);
  assert.equal(document.activeElement,reviewButton(ui,"row"));
});

test("ordinary Trace discloses method redaction independently of query coverage", async () => {
  for (const [before, after] of [["PROPFIND","REPORT"], ["REPORT","REPORT"], ["REPORT","GET"], ["GET","GET"]]) {
    let log;
    const {ui, start} = await trace(value => {
      log = value;
      assert(log.network({...request, method:before}, "start"));
    });
    ui.mark.onclick();
    start({...request, requestId:"second", method:after});
    ui.finish.onclick();
    const result = TraceReview.compared(log.events, log.comparison);
    const guide = TraceReview.guide(result, {});
    assert.equal(guide.requests.incomplete, before !== "GET");
    assert.equal(guide.requests.changed, before !== "GET" && after === "GET" ? 2 : 0);
    assert.doesNotMatch(ui.comparisonCoverage.textContent, /query values/);
    assert.doesNotMatch(ui.comparisonRows.textContent + ui.comparisonGuide.textContent, /PROPFIND|REPORT/);
    if (before === "GET") {
      assert.doesNotMatch(ui.comparisonCoverage.textContent, /OTHER/);
      assert.match(ui.comparisonGuide.textContent, /request counts were the same/);
    } else {
      assert.match(ui.comparisonCoverage.textContent, /OTHER combines redacted HTTP methods/);
      assert.doesNotMatch(ui.comparisonGuide.textContent, /request counts were the same/);
    }
  }
});

test("new skipped URL after Compare leaves counts fixed, missing document ID updates watch coverage", async () => {
  const {ui,start,flush} = await trace(log => log.network(request,"start"), "all", undefined, {test:true,query:true});
  ui.mark.onclick();
  ui.finish.onclick();
  const rows = ui.comparisonRows.textContent;
  countLink(ui,"before").onclick();
  start({...request, url:request.url+"?q="+"a".repeat(8200)});
  flush();
  assert.equal(ui.comparisonRows.textContent,rows);
  assert.doesNotMatch(ui.comparisonCoverage.textContent+ui.traceReview.textContent,/skipped|incomplete/i);
  start({...request, documentId:undefined});
  flush();
  for (const panel of [ui.comparisonCoverage, ui.traceReview]) {
    assert.match(panel.textContent,/Watch coverage.*Coverage was incomplete/);
    assert.doesNotMatch(panel.textContent,/skipped/i);
  }
  assert.equal(ui.comparisonRows.textContent,rows);
});

test("200 rows then discard withdraws the comparison without disturbing an independent watch", async () => {
  const {ui,start,flush,document} = await trace(log => {
    for (let i=0;i<200;i++) log.network(request,"start");
  });
  ui.mark.onclick();
  ui.finish.onclick();
  const before = countLink(ui,"before");
  before.onclick();
  const old = reviewButton(ui,"row");
  old.focus();
  start(request);
  flush();
  assert(ui.traceReview.hidden && ui.comparison.hidden && ui.mark.hidden);
  assert(!ui.reviewStatus.textContent);
  assert.equal(document.activeElement,ui.compareHint);
  assert.match(ui.compareHint.textContent,/lost/);
  assert(!ui.comparisonRows.textContent && !ui.traceReview.textContent);
  ui.reviewDestinations.onclick();
  old.onclick();
  before.onclick();
  assert.match(ui.traceReview.textContent,/Destinations in this watch/);
});

const comparisonErased = ui => {
  assert(ui.comparison.hidden && ui.traceReview.hidden);
  for (const id of ["comparisonGuide","comparisonCoverage","comparisonScope","comparisonRows","reportRows",
    "traceReview","beforeTime","afterTime"]) assert.equal(ui[id].textContent,"");
};

for (const cause of ["reset","clear","disconnect","permission loss","navigation","tab closed","URL changed","stop","expiry"]) {
  test("marked review rejects stale controls after " + cause, async t => {
    let now=1000;
    t.mock.method(Date,"now",()=>now);
    const {ui,permissions,start,ports,flush,tabs} = await trace(log => {
      log.network(request,"start");
      log.signal({api:"fetch",script:""});
    });
    ui.mark.onclick();
    ui.finish.onclick();
    const inspect = suggestion(ui,"reports").onclick;
    const open = countLink(ui,"before").onclick;
    const reports = reportLink(ui,"before").onclick;
    reports();
    reviewButton(ui,"row").onclick();
    const nearby = reviewButton(ui,"nearby").onclick;
    nearby();
    ui.traceReview.querySelector("[data-group=0]").onclick();
    const old = reviewButton(ui,"row").onclick;
    start(request); // Queue a live update before teardown.
    if (cause==="reset") ui.resetComparison.onclick();
    if (cause==="clear") ui.clear.onclick();
    if (cause==="disconnect") ports[0].onDisconnect.fire();
    if (cause==="permission loss") permissions.onRemoved.fire();
    if (cause==="navigation") start({...request,type:"main_frame"});
    if (cause==="tab closed") tabs.onRemoved.fire(4);
    if (cause==="URL changed") tabs.onUpdated.fire(4,{url:"https://changed.test"});
    if (cause==="stop") ui.stop.onclick();
    if (cause==="expiry") { now+=300001; start(request); }
    comparisonErased(ui);
    for (const stale of [old, open, reports, nearby, inspect]) stale();
    flush();
    comparisonErased(ui);
    if (ui.live.hidden) await ui.start.onclick();
    else if (cause==="clear") { start(request); flush(); }
    ui.mark.onclick();
    ui.finish.onclick();
    for (const stale of [open, reports, inspect]) stale();
    assert(ui.traceReview.hidden);
    countLink(ui,"before").onclick();
    old();
    nearby();
    assert(!ui.traceReview.hidden && reviewButton(ui,"row"));
    assert(!ui.traceReview.querySelector(".reviewDetail"));
  });
}

test("discard moves focus from a vanished comparison count to the loss message", async () => {
  const {ui, document, start, flush} = await trace(log => {
    for (let i=0; i<200; i++) log.network(request,"start");
  });
  // The minimal controller DOM builds only nodes with IDs, not their static nesting.
  ui.compareBox.append(ui.comparisonRows);
  ui.mark.onclick();
  ui.finish.onclick();
  countLink(ui,"before").focus();
  start(request);
  flush();
  assert.equal(document.activeElement, ui.compareHint);
  assert.match(ui.compareHint.textContent, /lost/);
});

test("corrupt period references retire the whole result and review", async () => {
  let log;
  const {ui, start, flush} = await trace(l => {log=l; l.network(request,"start");});
  ui.mark.onclick();
  ui.finish.onclick();
  const open = countLink(ui,"before");
  open.onclick();
  log.comparison.rows[0].before.push(1);
  start(request);
  flush();
  assert(!log.comparison && !ui.comparisonRows.textContent && ui.traceReview.hidden);
  open.onclick();
  assert(ui.traceReview.hidden);
});

test("only a checked form earns a match and query counts stay separate", async () => {
  const {ui} = await trace(log => {
    for (const [testHint,queryHint] of [["both","possibleEmail"],["skipped","skipped"],["unchecked","none"]]) {
      log.network(request,"start");
      Object.assign(log.events.at(-1),{testHint,queryHint});
    }
  },"all",undefined,{test:true,hashTest:true,query:true});
  ui.mark.onclick();
  ui.finish.onclick();
  const before = countLink(ui,"before");
  assert.equal(before.textContent,"3");
  before.onclick();
  for (const region of [ui.comparisonRows, ui.traceReview]) {
    assert.match(region.textContent,/Both forms matched · 1.*1 skipped.*1 unchecked/);
    assert.match(region.textContent,/1 possible email.*No email shape · 1.*Email check skipped · 1/);
  }
});

for (const key of ["mark", "finish", "resetComparison", "clear", "row", "close"]) {
  test("an expired comparison erases before the next timer on " + key, async t => {
    let now = 100;
    t.mock.method(Date, "now", () => now);
    const {ui} = await trace(log => log.network(request, "start"));
    if (key !== "mark") ui.mark.onclick();
    if (key !== "mark" && key !== "finish") ui.finish.onclick();
    if (key === "row" || key === "close") countLink(ui, "before").onclick();
    const control = ui[key] ?? reviewButton(ui,key);
    now += 300000;
    control.onclick();
    assert(ui.live.hidden && ui.traceReview.hidden && !ui.comparisonRows.textContent);
    assert.match(ui.message.textContent, /elapsed/);
  });
}

test("unsupported hosts do not enter the comparison, row labels or redirect text", async () => {
  let log;
  const unknown = {...request,url:"https://hidden..test/"};
  const {ui} = await trace(l => {
    log=l;
    l.network(unknown,"start");
    l.network({...unknown,statusCode:307},"redirect");
    l.network(request,"start");
  });
  ui.mark.onclick();
  ui.finish.onclick();
  assert(!JSON.stringify(log.comparison).includes("hidden..test"));
  countLink(ui,"before").onclick();
  const check = () => {
    assert.match(ui.traceReview.textContent,/Unrecognised host/);
    for (const el of ui.traceReview.all()) {
      assert(!el.textContent.includes("hidden..test") && !el["aria-label"]?.includes("hidden..test"));
    }
  };
  check();
  reviewButton(ui,"row").onclick();
  check();
  reviewButton(ui,"steps").onclick();
  check();
  ui.traceReview.querySelector("[data-row=2]").onclick();
  check();
});

test("a late response keeps the original company link focused in comparison detail", async () => {
  let log;
  const hit = {...request, url:"https://analytics.google.com/hit"};
  const {ui, document,start,flush} = await trace(l => { log=l; l.network(hit,"start"); });
  ui.mark.onclick();
  ui.finish.onclick();
  countLink(ui,"before").onclick();
  reviewButton(ui,"row").onclick();
  const link=ui.traceReview.all().find(el => el.href);
  link.focus();
  log.network({...hit,statusCode:204},"complete");
  start(request);
  flush();
  assert.equal(document.activeElement,link);
  assert(ui.traceReview.contains(link));
  assert.match(ui.traceReview.textContent,/HTTP 204/);
  assert.match(ui.traceReview.textContent,/fits a measurement pixel/);
});

for (const phase of ["open","render"]) {
  test("expiry during review " + phase + " cannot render erased details", async t => {
    let now=0;
    t.mock.method(Date,"now",()=>now);
    const {ui,start,flush} = await trace(log => log.network(request,"start"));
    ui.mark.onclick();
    ui.finish.onclick();
    const open = countLink(ui,"before").onclick;
    if (phase === "render") { open(); start(request); }
    now=300000;
    t.mock.method(Date,"now",()=>299999,{times:1});
    (phase === "open" ? open : flush)();
    assert(ui.live.hidden && !ui.details.textContent && !ui.traceReview.textContent);
    assert.match(ui.message.textContent,/elapsed/);
  });
}

test("email read under Requests", async () => {
  const {ui, document} = await trace(log => log.signal({api:"email", script:"script.test"}), "request");
  assert.equal(ui.compareTitle.textContent, "Compare activity");
  ui.mark.onclick();
  assert.equal(ui.finish.textContent, "Compare activity");
  ui.finish.onclick();
  assert.equal(ui.compareTitle.textContent, "Before and after the mark");
  assert.equal(ui.comparisonRows.querySelectorAll("[data-period]").length, 0);
  assert.match(ui.comparisonGuide.textContent, /No browser requests were observed in either period/);
  assert.match(ui.comparisonGuide.textContent, /1 report group changed.*Email field read.*1 before, 0 after/);
  assert.match(ui.comparisonScope.textContent, /Email fields.*network call/i);
  const inspect = suggestion(ui, "reports");
  inspect.onclick();
  assert(ui.traceReview.hidden);
  assert.equal(document.activeElement, ui.reportRows.firstElementChild.firstElementChild);
  assert(!reportLink(ui,"after"));
  const before = reportLink(ui,"before");
  assert.match(before["aria-label"], /Before the mark.*Email field read.*1 report/);
  before.onclick();
  assert.equal(ui.filter.value, "request");
  assert.equal(ui.traceReview.querySelector("[data-row]").dataset.row.toString(), "1");
  assert(inspect.disabled && before.disabled);
  for (const panel of [ui.comparisonGuide, ui.reportRows, ui.traceReview]) {
    assert.doesNotMatch(panel.textContent,/script.test|Possible script host/);
  }
  reviewButton(ui,"row").onclick();
  assert.match(ui.traceReview.textContent, /Before the mark.*Row 1.*Possible script host.*script.test.*1 retained report.*both periods/);
  assert(!reviewButton(ui,"steps") || reviewButton(ui,"steps").hidden);
  reviewButton(ui,"nearby").onclick();
  assert.match(ui.traceReview.textContent,/Nearby requests.*No requests observed in this window/);
  reviewButton(ui,"close").onclick();
  assert.equal(document.activeElement,before);
  assert.equal(ui.filter.value,"request");
});

test("skipped check gives no disappearance cue", async () => {
  let log;
  const {ui} = await trace(l => {
    log = l;
    l.network({...request, url:request.url + "?probe=" + l.testAddress}, "start");
  }, "all", undefined, {email:false, test:true});
  ui.mark.onclick();
  assert.equal(ui.finish.textContent,"Compare requests");
  log.network({...request, url:request.url + "?probe=" + "a".repeat(8192)}, "start");
  ui.finish.onclick();
  assert.match(ui.comparisonRows.textContent, /1 address match.*1 skipped/);
  assert.match(ui.comparisonGuide.textContent, /Page reports were off/);
  assert(!suggestion(ui, "requests"));
  assert.doesNotMatch(ui.comparisonGuide.textContent,/were the same|changed|Inspect first/);
  countLink(ui,"after").onclick();
  for (const panel of [ui.comparisonCoverage, ui.traceReview]) {
    assert.match(panel.textContent,/Some query values were not checked\. Compare the original rows\./);
  }
});

test("one changed check points to equal starts, including when page reports were off", async () => {
  for (const email of [true, false]) {
    let log;
    const {ui, document} = await trace(l => {
      log = l;
      l.signal({api:"email",script:""});
      l.network(request,"start");
    }, "all", undefined, {email,test:true});
    ui.mark.onclick();
    log.signal({api:"email",script:""});
    log.network({...request, url:request.url+"?probe="+log.testAddress},"start");
    ui.finish.onclick();
    const guide = ui.comparisonGuide;
    assert.match(guide.textContent, /1 request group changed.*media.test.*1 before, 1 after.*No exact query match.*1 address match/);
    assert.match(guide.textContent, email ? /The recorded report counts were the same/ : /Page reports were off/);
    assert(!suggestion(ui,"reports"));
    suggestion(ui,"requests").onclick();
    assert.equal(document.activeElement,ui.comparisonRows.firstElementChild.firstElementChild);
    countLink(ui,"after").onclick();
    reviewButton(ui,"row").onclick();
    reviewButton(ui,"nearby").onclick();
    assert.match(ui.traceReview.textContent, email ? /Reads · 2/ : /Read checks were off/);
  }
});

for (const [option, label, row, api] of [
  ["device", "Device capabilities", "Device read", "hardwareConcurrency"],
  ["geometry", "Element layout", "Layout read", "getClientRects"]
]) {
  test(label + " works alone in ordinary Trace, review and comparison, then resets on stop", async () => {
    const {ui, ports, flush} = await trace(() => {}, "all", undefined, {email:false, [option]:true});
    assert.equal(ports[0].watch, option);
    assert(ui.label.textContent.includes(label));
    ports[0].onMessage.fire({type:"signal", api, script:""});
    flush();
    assert(ui.events.textContent.includes(row + " · " + api));
    ui.events.firstElementChild.onclick();
    assert.match(ui.details.textContent, /Script host not collected.*fingerprinting.*cannot establish a transfer/);
    ui.mark.onclick();
    ui.finish.onclick();
    assert(ui.comparisonScope.textContent.includes(label));
    assert.match(ui.comparisonGuide.textContent, /No browser requests were observed/);
    assert(ui.reportRows.textContent.includes(row + " · " + api));
    reportLink(ui, "before").onclick();
    reviewButton(ui, "row").onclick();
    assert.match(ui.traceReview.textContent, /Script host not collected.*fingerprinting.*cannot establish a transfer/);
    ui.stop.onclick();
    assert(!ui.traceReview.textContent && !ui.details.textContent && !ui.reportRows.textContent && !ui.events.textContent);
    assert(ui.canvas.checked && !ui.device.checked && !ui.geometry.checked);
  });
}

test("quiet watches distinguish enabled reports from disabled checks", async () => {
  const {ui} = await trace(() => {}, "all", undefined, {email:false,canvas:true,audio:true});
  ui.mark.onclick();
  ui.finish.onclick();
  assert.match(ui.comparisonScope.textContent,/Canvas images.*Audio buffers/i);
  assert.match(ui.comparisonGuide.textContent,/No page reports observed in either period/);
  assert.match(ui.comparisonGuide.textContent,/No browser requests were observed in either period/);
  assert.doesNotMatch(ui.comparisonGuide.textContent,/were the same|Inspect first/);
  assert(ui.beforeTime.textContent && ui.afterTime.textContent);
});

test("window spans the mark and ends at Compare even on a tie", async () => {
  let log;
  const read = {api:"email",script:"script.test"};
  const {ui,ports,flush} = await trace(l => {
    log = l;
    l.signal(read);
    l.signal(read);
    l.signal({api:"fetch",script:"script.test"});
  });
  ui.mark.onclick();
  log.network(request,"start");
  log.signal(read);
  log.signal(read);
  [4999,5000,10000,10000,15000,15001].forEach((time,i) => { log.events[i].time = time; });
  ui.finish.onclick();
  ports[0].onMessage.fire({type:"signal", ...read});
  log.events.at(-1).time = 10000;
  flush();
  countLink(ui,"after").onclick();
  reviewButton(ui,"row").onclick();
  reviewButton(ui,"nearby").onclick();
  assert.deepEqual(reviewIds(ui),[2,5,3]);
  const view = ui.traceReview;
  assert.match(view.textContent,/Nearby page reports.*ends at Compare/);
  assert.match(view.textContent,/Reads · 2.*Before the mark.*Row 2.*−5000 ms.*After the mark.*Row 5.*\+5000 ms/);
  assert.match(view.textContent,/Script calls · 1.*Before the mark.*Row 3.*0 ms/);
  assert.doesNotMatch(view.textContent,/script.test|Could not compare times|Refresh review/);
  reviewButton(ui,"row").onclick();
  assert.match(view.textContent,/4 retained reports.*both periods/);
  assert.match(view.textContent,/−5000 ms.*row 4/i);
  assert(!reviewButton(ui,"nearby"));
});

test("a call with no requests retains the report and its limits", async () => {
  const {ui} = await trace(l => l.signal({api:"fetch",script:""}));
  ui.mark.onclick();
  ui.finish.onclick();
  reportLink(ui,"before").onclick();
  assert.match(ui.traceReview.textContent,/fetch called/);
  reviewButton(ui,"row").onclick();
  assert.match(ui.traceReview.textContent,/arguments.*destination.*outcome.*unknown/);
  reviewButton(ui,"nearby").onclick();
  assert.match(ui.traceReview.textContent,/No requests observed in this window/);
});

test("requests without reports keep an empty window distinct from checks being off", async () => {
  const {ui} = await trace(l => l.network(request,"start"));
  ui.mark.onclick();
  ui.finish.onclick();
  countLink(ui,"before").onclick();
  reviewButton(ui,"row").onclick();
  reviewButton(ui,"nearby").onclick();
  assert.match(ui.traceReview.textContent,/No reports observed in this window/);
  assert.doesNotMatch(ui.traceReview.textContent,/checks were off|Could not compare times/);
});

for (const time of [49, undefined]) {
  test("clock " + (time ? "reversal" : "missing") + " preserves fixed detail and browser steps", async () => {
    const {ui,document} = await trace(l => {
      l.network(request,"start");
      l.network({...request,statusCode:307},"redirect");
      l.network(request,"start");
      l.events[0].time = 50;
      l.events[1].time = time;
    });
    ui.mark.onclick();
    ui.finish.onclick();
    countLink(ui,"before").onclick();
    ui.traceReview.querySelector("[data-row=2]").onclick();
    reviewButton(ui,"nearby").onclick();
    assert.match(ui.traceReview.textContent,/Could not compare times/);
    assert.deepEqual(reviewIds(ui),[]);
    reviewButton(ui,"back").onclick();
    assert.equal(document.activeElement,reviewButton(ui,"nearby"));
    assert.match(ui.traceReview.textContent,/Row 2.*2 retained requests/);
    reviewButton(ui,"steps").onclick();
    assert.deepEqual(reviewIds(ui),[1,2]);
    assert.doesNotMatch(ui.traceReview.textContent,/NaN|Could not compare times/);
  });
}

test("21 reports then Back through a nearby cross-mark redirect and a late hop", async () => {
  let log;
  const {ui,document,start,flush} = await trace(l => {
    log = l;
    for (let i=0;i<21;i++) l.signal({api:"email",script:""});
    l.network(request,"start");
    l.network({...request,statusCode:307},"redirect");
  }, "request");
  ui.events.firstElementChild.onclick();
  ui.mark.onclick();
  log.network(request,"start");
  for (const row of log.events) row.time = row.id === 23 ? 8001 : 3000;
  ui.finish.onclick();
  const before = reportLink(ui,"before");
  before.onclick();
  const click = key => reviewButton(ui,key).onclick();
  assert.equal(reviewIds(ui).length,20);
  click("reports1");
  assert.deepEqual(reviewIds(ui),[21]);
  click("row");
  click("nearby");
  const view = ui.traceReview;
  assert.match(view.textContent,/Nearby requests.*1 request · 1 destination/);
  view.querySelector("[data-group=0]").onclick();
  assert.deepEqual(reviewIds(ui),[22]);
  click("row");
  assert(!reviewButton(ui,"nearby"));
  click("steps");
  assert.deepEqual(reviewIds(ui),[22,23]);
  assert.match(view.textContent,/Before the mark.*Row 22.*0 ms.*After the mark.*Row 23.*Outside nearby window.*\+5001 ms/);
  const step = view.querySelector("[data-row=23]");
  step.focus();
  log.network({...request,statusCode:307},"redirect");
  start({...request,url:"https://later.test/image"});
  flush();
  assert.deepEqual(reviewIds(ui),[22,23]);
  assert.equal(document.activeElement,step);
  assert.match(view.textContent,/Row 23.*HTTP 307.*Next step unknown/);
  step.onclick();
  assert(!reviewButton(ui,"nearby"));
  assert.match(view.textContent,/After the mark.*Row 23.*2 retained requests/);
  assert.match(view.textContent,/Outside nearby window.*\+5001 ms.*row 21/i);
  assert.doesNotMatch(view.textContent,/later.test|Refresh review/);
  for (const selector of ["[data-row=23]","[data-review=steps]","[data-row=22]",
      "[data-group=0]","[data-review=nearby]","[data-row=21]"]) {
    click("back");
    assert.equal(document.activeElement,view.querySelector(selector));
  }
  assert.deepEqual(reviewIds(ui),[21]);
  assert.match(view.textContent,/Page 2 of 2/);
  click("close");
  assert.equal(document.activeElement,before);
  assert.equal(ui.filter.value,"request");
  assert.equal(ui.events.querySelector("[data-id=22]")["aria-pressed"],"true");
});

test("200 then 201 retires both tables, the guide and open nearby controls before the queued draw", async () => {
  const {ui,document,ports,flush} = await trace(l => {
    l.signal({api:"email",script:""});
    for (let i=0;i<199;i++) l.network(request,"start");
  });
  ui.mark.onclick();
  ui.finish.onclick();
  const inspect = suggestion(ui,"reports");
  const before = reportLink(ui,"before");
  assert.equal(countLink(ui,"before").textContent,"199");
  before.onclick();
  reviewButton(ui,"row").onclick();
  reviewButton(ui,"nearby").onclick();
  const group = ui.traceReview.querySelector("[data-group=0]");
  group.focus();
  ports[0].onMessage.fire({type:"signal",api:"fetch",script:""});
  comparisonErased(ui);
  assert.equal(document.activeElement,ui.compareHint);
  for (const control of [inspect,before,group]) control.onclick();
  flush();
  comparisonErased(ui);
  assert.match(ui.compareHint.textContent,/lost/);
});

test("corrupt reports retire both tables even when a review button runs before the next render", async () => {
  for (const target of ["inspect","row"]) {
    let log;
    const {ui} = await trace(l => {
      log=l;
      l.signal({api:"email",script:""});
      l.network(request,"start");
    });
    ui.mark.onclick();
    ui.finish.onclick();
    if (target === "row") countLink(ui,"before").onclick();
    log.comparison.reports[0].before.push(1);
    (target === "row" ? reviewButton(ui,"row") : suggestion(ui,"reports")).onclick();
    comparisonErased(ui);
    assert(!log.comparison && !ui.reviewDestinations.disabled);
  }
});

test("a late cap warning keeps counts and focus fixed and survives Clear without extending the deadline", async t => {
  let now=1000;
  t.mock.method(Date,"now",()=>now);
  let log;
  const {ui,document,ports,flush,start} = await trace(l => {
    log=l;
    l.signal({api:"email",script:""});
  },"all",undefined,{test:true});
  const address = log.testAddress;
  ui.mark.onclick();
  log.signal({api:"email",script:""});
  log.network(request,"start");
  ui.finish.onclick();
  const inspect = suggestion(ui,"requests");
  const before = reportLink(ui,"before");
  const after = countLink(ui,"after");
  assert.match(ui.comparisonGuide.textContent,/recorded report counts were the same/);
  before.onclick();
  const entry = reviewButton(ui,"row");
  entry.focus();
  const emit = ports[0].onMessage.fire;
  emit({type:"signal",api:"email",script:""});
  emit({type:"limit"});
  flush();
  assert.equal(document.activeElement,entry);
  assert.equal(suggestion(ui,"requests"),inspect);
  assert.equal(countLink(ui,"after"),after);
  assert.equal(reportLink(ui,"before"),before);
  assert.equal(reportLink(ui,"after").textContent,"1");
  assert.doesNotMatch(ui.comparisonGuide.textContent,/report counts were the same/);
  for (const region of [ui.comparisonCoverage,ui.traceReview]) {
    assert.match(region.textContent,/1,000 page report limit.*outside the comparison/);
  }
  now += 299000;
  ui.clear.onclick();
  comparisonErased(ui);
  assert.notEqual(log.testAddress,address);
  assert(log.testAddress);
  ui.mark.onclick();
  ui.finish.onclick();
  assert.match(ui.comparisonCoverage.textContent,/1,000 page report limit/);
  now += 1000;
  start(request);
  assert(ui.live.hidden);
  comparisonErased(ui);
});

test("queued callbacks from a replaced watch cannot stop or redraw the new comparison", async () => {
  const {ui,document,ports,tabs,permissions,start,flush} = await trace(l => {
    l.network(request,"start");
    l.signal({api:"fetch",script:""});
  });
  const delayed = [ports[0].onDisconnect.fire, permissions.onRemoved.fire, tabs.onRemoved.fire,
    tabs.onUpdated.fire, start, ports[0].onMessage.fire];
  start(request);
  ui.stop.onclick();
  await ui.start.onclick();
  ui.mark.onclick();
  ui.finish.onclick();
  reportLink(ui,"before").onclick();
  const row = reviewButton(ui,"row");
  row.focus();
  const detail = ui.details.firstElementChild;
  flush();
  assert.equal(ui.details.firstElementChild,detail);
  for (const callback of delayed) {
    callback(4,{url:"https://changed.test"});
    callback({...request,type:"main_frame"});
    assert(!ui.live.hidden && !ui.traceReview.hidden);
    assert.equal(document.activeElement,row);
    assert.equal(reviewButton(ui,"row"),row);
  }
});
