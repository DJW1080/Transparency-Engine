import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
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
    assert.deepEqual(r.groups[0].checks, {exact:1, none:1, skipped:1, off:1, possibleEmail:2});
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
    checks:{exact:0, none:1, skipped:0, off:0, possibleEmail:0}});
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
async function trace(seed, filter = "all", access = async () => true) {
  const source = file => readFileSync(new URL("../extension/" + file, import.meta.url), "utf8");
  class Element {
    children = [];
    dataset = {};
    text = "";
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text + this.children.map(node => node.textContent ?? node).join(" "); }
    get firstElementChild() { return this.children[0]; }
    get lastChild() { return this.children.at(-1); }
    get nextElementSibling() { return this.list[this.list.indexOf(this)+1]; }
    insertBefore(row, next) {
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
  const tabs = {onRemoved:event(), onUpdated:event(), async sendMessage(id, message) {
    if (message.type === "traceInfo") return {key, site:"shop.test"};
    const onMessage = event();
    const sender = {id:runtime.id, tab:{id}, url:"https://shop.test", frameId:0, documentId:"first"};
    runtime.onConnect.fire({name:"watch:" + message.ticket, sender, onMessage, onDisconnect:event(),
      disconnect(){}, postMessage() { onMessage.fire({type:"started"}); }});
    return true;
  }};
  const timers = [];
  vm.runInNewContext(["trace-review-view.js","trace.js"].map(source).join("\n"), {
    crypto, document, window:{addEventListener(){}}, location:{hash:"#4." + key},
    chrome:{runtime, tabs, webRequest, permissions}, Policy, TraceReview, RequestInspector, RequestEvidence,
    TraceLog:{...TraceLog, create(options) { const log = TraceLog.create(options); seed(log); return log; }},
    setTimeout(fn, delay) { if (delay === 120) timers.push(fn); return fn; },
    setInterval(){}, clearTimeout(){}, clearInterval(){}
  });
  await new Promise(resolve => setImmediate(resolve));
  await ui.start.onclick();
  return {ui, document, timers, permissions, start:webRequest.onBeforeRequest.fire, flush:() => timers.shift()()};
}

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
