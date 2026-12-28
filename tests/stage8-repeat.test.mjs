import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import "../extension/repeat-test.js";

import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/trace-log.js";

const hash = address => createHash("sha256").update(address).digest("hex");

test("only three unambiguous observations can distinguish a change from a fixed copy", () => {
  const classify = passes => RepeatTest.classify(passes, false);
  assert.equal(classify([["A"],["B"],["A"]]), "literal");
  assert.equal(classify([["hA"],["hB"],["hA"]]), "sha256");
  assert.equal(classify([["A"],["A"],["A"]]), "fixed");
  assert.equal(classify([["A"],["B","B"],["A"]]), "inconclusive");
  assert.equal(classify([["A"],["hB"],["A"]]), "inconclusive");
  assert.equal(RepeatTest.classify([["A"],["B"],["A"]], true), "inconclusive");
  for (const token of ["B","hA","hB"]) {
    assert.equal(classify([[token],[token],[token]]), "fixed");
    assert.equal(RepeatTest.classify([[token],[token],[token]], true), "inconclusive");
  }
  for (const passes of [[], [["A"],["B"]], [["A"],[],["A"]], [["A"],["B"],["none"]],
    [["A"],["skipped"],["A"]], [["A"],["mixed"],["A"]], [["B"],["A"],["B"]],
    [["none"],["none"],["none"]], [["A"],["B"],["A"],[]]]) {
    assert.equal(classify(passes), "inconclusive");
  }
});

test("a trial recognises both addresses and their UTF-8 SHA-256 digests until erased", async () => {
  const trial = await RepeatTest.prepare();
  const a = trial.address(1), b = trial.address(2);
  assert(a !== b && trial.address(3) === a);
  for (const address of [a,b]) assert.match(address, /^te-[a-f0-9]{32}@example\.invalid$/);
  const check = value => trial.check("https://shop.test/?q=&q=" + encodeURIComponent(value));
  assert.deepEqual([a,b,hash(a),hash(b)].map(check), ["A","B","hA","hB"]);
  trial.erase();
  assert.deepEqual([1,2,3].map(trial.address), ["","",""]);
  for (const value of [a,b,hash(a),hash(b)]) assert.equal(check(value), "skipped");
});

test("matches are whole query values decoded once, with duplicates and multiple matches rejected", async () => {
  const trial = await RepeatTest.prepare();
  const a = trial.address(1), b = trial.address(2);
  const value = encodeURIComponent(a);
  const check = suffix => trial.check("https://shop.test/" + suffix);
  for (const suffix of [a, "?" + value + "=1", "#?q=" + value, "?q=_" + value,
    "?q=" + value + ".", "?q=" + encodeURIComponent(value), "?q=" + a.toUpperCase(),
    "?q=" + hash(a).toUpperCase(), "?q=https://shop.test/?q=" + value]) {
    assert.equal(check(suffix), "none");
  }
  for (const other of [value, b, hash(a), hash(b)]) {
    assert.equal(check("?q=" + a + "&q=" + other), "mixed");
  }
  const url = ("https://shop.test/?q=" + value + "&pad=").padEnd(8192, "0");
  assert.equal(trial.check(url), "A");
  assert.equal(trial.check(url + "1"), "skipped");
});

const scope = {tabId:3, documentId:"first", browser:"Chrome", repeat:true};
// Give each action a distinct millisecond on the same epoch clock as
// webRequest. Real actions normally take much longer than these unit tests.
test.beforeEach(t => {
  let clock = 1780000000000;
  t.mock.method(Date, "now", () => clock += 10);
});
const hit = (id, value, patch = {}) => ({
  tabId:3, documentId:"first", frameId:0, method:"GET", type:"xmlhttprequest",
  requestId:String(id), timeStamp:Date.now(), url:"https://analytics.google.com/g/collect?key=" + encodeURIComponent(value),
  ...patch
});

async function experiment(options = {}) {
  const log = TraceLog.create({...scope, ...options});
  assert.equal(log.beginPass(), false);
  const trial = await RepeatTest.prepare();
  log.attachTrial(trial);
  return {trial,log};
}

function threePasses(log, trial, action) {
  for (const n of [1,2,3]) {
    assert(log.beginPass());
    assert(!log.beginPass());
    action(n, trial.address(n));
    assert.deepEqual(log.results(false), []);
    assert(log.endPass());
    assert(!log.endPass());
  }
  assert(!log.beginPass());
}

test("only scoped starts in open passes count, even when responses cross a pass boundary", async () => {
  const {trial,log} = await experiment({email:true, audio:true, canvas:true, query:true, test:true});
  assert.equal(log.testAddress, "");
  assert(!log.mark());
  for (const api of ["fetch","email","toBlob","getChannelData"]) assert(!log.signal({api,script:""}));
  const first = hit(1, trial.address(1));
  log.network(hit(0, ""), "start");
  for (const n of [1,2,3]) {
    assert(log.beginPass());
    for (const patch of [{tabId:4}, {frameId:1}, {incognito:true}, {documentId:"other"}, {type:"main_frame"}]) {
      assert(!log.network({...first, ...patch}, "start"));
    }
    if (n === 2) {
      assert(log.network({...first,timeStamp:Date.now()}, "response"));
      assert(log.network({...first,timeStamp:Date.now(),fromCache:true}, "complete"));
    }
    assert(log.network(hit(n, trial.address(n)), "start"));
    assert(log.endPass());
    log.network(hit(n+100, trial.address(n)), "start");
  }
  assert.equal(log.events.length, 7);
  assert.equal(log.events[1].outcome, "cached");
  assert.deepEqual(RequestEvidence.stages(log.events[1]), ["Response started"]);
  await log.routesReady;
  const [group] = log.results(false);
  assert.deepEqual(group.key, ["analytics.google.com","GET","xmlhttprequest","ga4-collect",1]);
  assert.deepEqual(group.ids, [[2],[4],[6]]);
  assert.equal(group.classification, "literal");
  assert.equal(log.results(true)[0].classification, "inconclusive");
  assert.doesNotMatch(JSON.stringify([log,group]), /@example|%40|te-[a-f0-9]{32}|[a-f0-9]{64}|key=|queryHint|testHint/);
});

test("repeat accepts a fractional start in the receipt tick and keeps the first gap until reset", async () => {
  let now = 1000;
  Date.now.mock.mockImplementation(() => now);
  const {log, trial} = await experiment();
  log.beginPass();
  now = 1500;
  log.network(hit(1, trial.address(1), {timeStamp:1500.999}), "start");
  assert.equal(log.observation(1).pass, 1);
  assert.equal(log.timingGap, false);
  log.network(hit(2, trial.address(1), {timeStamp:1501.000}), "start");
  assert.equal(log.timingReason, "future");
  assert.equal(log.timingGap, true);
  assert.equal(log.observation(2), undefined);
  assert.throws(() => { log.timingReason = null; }, TypeError);
  log.network(hit(3, "", {timeStamp:NaN}), "start");
  assert.equal(log.timingReason, "future");
  now = 2000;
  log.endPass();
  for (const n of [2,3]) {
    now += 100;
    log.beginPass();
    now += 100;
    log.network(hit(n+2, trial.address(n)), "start");
    now += 100;
    log.endPass();
  }
  await log.routesReady;
  const [group] = log.results(false);
  assert.deepEqual(group.ids, [[1],[4],[5]]);
  assert.equal(group.classification, "inconclusive");
  assert.doesNotMatch(JSON.stringify([log.events,group]), /timingReason|future/);
  log.clear();
  assert.equal(log.timingReason, null);
  assert.equal(log.timingGap, false);
});

test("repeat rejects invalid and boundary starts without assigning them to either pass", async () => {
  let now;
  Date.now.mock.mockImplementation(() => now);
  for (const [timeStamp, reason] of [[undefined,"invalid"], [NaN,"invalid"], [Infinity,"invalid"],
    [1000.999,"boundary"], [2000.999,"boundary"], [2050,"late"]]) {
    const {log} = await experiment();
    now = 1000;
    log.beginPass();
    now = 2000;
    log.endPass();
    now = 2100;
    log.beginPass();
    now = 2200;
    log.network(hit(1, "", {timeStamp}), "start");
    assert.equal(log.timingReason, reason);
    assert.equal(log.timingGap, true);
    assert.equal(log.observation(1), undefined);
    log.erase();
    assert.equal(log.timingReason, null);
    assert.equal(log.timingGap, false);
  }
});

test("repeat reports a clock gap at a reversed start or a close no later than the latest request", async () => {
  let now;
  Date.now.mock.mockImplementation(() => now);
  for (const reversed of [true, false]) {
    const {log} = await experiment();
    now = 1000;
    log.beginPass();
    now = 1500;
    log.network(hit(1, ""), "start");
    if (reversed) now = 2000;
    log.endPass();
    if (reversed) {
      assert.equal(log.timingGap, false);
      now = 1999;
      log.beginPass();
    }
    assert.equal(log.timingReason, "clock");
    assert.equal(log.timingGap, true);
  }
});

test("pre-pass starts cannot earn an A/B/A result by arriving while a pass is open", async () => {
  const {trial,log} = await experiment();
  threePasses(log, trial, (n, address) => {
    log.network(hit(n, address, {timeStamp:Date.now() - 5000}), "start");
  });
  await log.routesReady;
  assert.deepEqual(log.results(false), []);
  assert(log.timingGap);
  assert.equal(log.events.length, 3);
  log.clear();
  assert(!log.timingGap);
  const fresh = await RepeatTest.prepare();
  log.attachTrial(fresh);
  threePasses(log, fresh, (n, address) => {
    log.network(hit(n, address, {timeStamp:Date.now() + .75}), "start");
  });
  await log.routesReady;
  assert.equal(log.results(false)[0].classification, "literal");
});

test("uncertain starts and queued between-pass requests invalidate an otherwise clean pattern", async () => {
  for (const scenario of ["between","missing","future","boundary"]) {
    const {trial,log} = await experiment();
    let between;
    for (const n of [1,2,3]) {
      between = Date.now();
      log.beginPass();
      if (n === 2) {
        const timeStamp = {between, missing:undefined, future:Date.now() + 5000, boundary:between + 10.5}[scenario];
        log.network(hit(42, trial.address(n), {timeStamp}), "start");
      }
      log.network(hit(n, trial.address(n)), "start");
      log.endPass();
    }
    await log.routesReady;
    assert.deepEqual(log.results(false)[0].ids, [[1],[3],[4]], scenario);
    assert.equal(log.results(false)[0].classification, "inconclusive", scenario);
    assert(log.timingGap);
  }
});

test("an in-pass start delivered during the next pass belongs to the earlier one and warns of timing uncertainty", async () => {
  const {trial,log} = await experiment();
  let queued;
  threePasses(log, trial, (n, address) => {
    if (n === 1) queued = hit(n, address);
    else {
      if (n === 2) log.network(queued, "start");
      log.network(hit(n, address), "start");
    }
  });
  await log.routesReady;
  assert.deepEqual(log.results(false)[0].ids, [[1],[2],[3]]);
  assert.equal(log.results(false)[0].classification, "inconclusive");
});

test("redirect steps losing the value cannot borrow the previous step's match", async () => {
  const {trial,log} = await experiment();
  threePasses(log, trial, (n, address) => {
    const first = hit(n, hash(address));
    log.network(first, "start");
    log.network({...first,statusCode:307}, "redirect");
    log.network(hit(n, ""), "start");
  });
  await log.routesReady;
  const [first,second] = log.results(false);
  assert.deepEqual([first.key[4], second.key[4]], [1,2]);
  assert.deepEqual(second.ids, [[2],[4],[6]]);
  assert.equal(first.classification, "sha256");
  assert.equal(second.classification, "inconclusive");
});

test("a change in host, endpoint, method or resource type cannot complete a pattern", async () => {
  const {trial,log} = await experiment();
  threePasses(log, trial, (n, address) => {
    if (n !== 2) return log.network(hit(n, address), "start");
    for (const patch of [{method:"POST"},{type:"image"},
      {url:"https://analytics.google.com/other?q=" + address},
      {url:"https://example.test/?q=" + address}]) log.network(hit(n, address, patch), "start");
  });
  await log.routesReady;
  assert.equal(log.results(false).length, 5);
  for (const row of log.results(false)) assert.equal(row.classification, "inconclusive");
});

test("unsupported identities, missing document IDs and skipped checks prevent fixed or changing claims", async () => {
  for (const scenario of ["method","host","port","request","skipped"]) {
    const {trial,log} = await experiment(scenario === "port" ? {documentId:undefined} : {});
    threePasses(log, trial, (n, address) => {
      const row = hit(n, scenario === "method" ? trial.address(1) : address);
      if (scenario === "method") row.method = "UNKNOWN";
      if (scenario === "host") row.url = "https://a..test/?q=" + address;
      if (scenario === "skipped" && n === 2) row.url += "&q=" + "x".repeat(8200);
      if (scenario === "request" && n === 2) log.network({...row, documentId:undefined}, "start");
      log.network(row, "start");
    });
    await log.routesReady;
    assert.equal(log.results(false)[0].classification, "inconclusive", scenario);
  }
});

test("eviction withdraws a conclusion even when all three rows are still visible", async () => {
  const {trial,log} = await experiment();
  log.network(hit(0, ""), "start");
  threePasses(log, trial, n => log.network(hit(n, trial.address(1)), "start"));
  for (let n = 5; n <= 200; n++) log.network(hit(n, ""), "start");
  await log.routesReady;
  assert.equal(log.results(false)[0].classification, "fixed");
  log.network(hit(201, ""), "start");
  assert.equal(log.dropped, 1);
  assert.equal(log.results(false)[0].classification, "inconclusive");
  log.network(hit(202, ""), "start");
  assert.deepEqual(log.results(false)[0].ids, [[],[3],[4]]);
});

test("clear forgets rows and invalidates both addresses, stop discards the new trial", async () => {
  const {trial,log} = await experiment();
  threePasses(log, trial, (n, address) => log.network(hit(n, address), "start"));
  log.clear();
  assert.equal(trial.address(1) + trial.address(2), "");
  assert.deepEqual(log.results(false), []);
  assert(!log.beginPass());
  const replacement = await RepeatTest.prepare();
  log.attachTrial(replacement);
  threePasses(log, replacement, () => {});
  assert.deepEqual(log.results(false), []);
  log.erase();
  assert.equal(replacement.address(1) + replacement.address(2), "");
  assert.deepEqual(log.events, []);
  assert(!log.beginPass());
});

// Run the real trace controller with a controllable document port, Web
// Crypto completion order and permissions. No storage APIs are provided.
const flush = () => new Promise(resolve => setImmediate(resolve));
async function view({prepare, sampleMode, partial = false, access = async () => true} = {}) {
  const source = name => readFileSync(new URL("../extension/trace." + name, import.meta.url), "utf8");
  const element = () => ({
    children:[], value:"", dataset:{}, focus(){}, contains(){return false;}, setAttribute(){},
    append(...nodes) {this.children.push(...nodes);},
    replaceChildren(...nodes) {this.children = nodes;}
  });
  const ui = Object.fromEntries([...source("html").matchAll(/\bid="(\w+)"/g)].map(([,id]) => [id,element()]));
  const document = {createElement:element, getElementById:id => ui[id], addEventListener(){}};
  const event = () => ({
    addListener(fn) {this.fire = fn;},
    removeListener(fn) {if (this.fire === fn) delete this.fire;}
  });
  const timers = new Set();
  const schedule = fn => {timers.add(fn); return fn;};
  const clear = fn => timers.delete(fn);
  const key = "a".repeat(32);
  const runtime = {id:"test", onConnect:event(), sendMessage:sampleMode};
  const webRequest = Object.fromEntries(["onBeforeRequest","onSendHeaders","onResponseStarted",
    "onCompleted","onBeforeRedirect","onErrorOccurred"].map(name => [name,event()]));
  const permissions = {onRemoved:event(), contains:access};
  let active = false;
  const tabs = {onRemoved:event(), onUpdated:event(), async sendMessage(id, message) {
    if (message.type === "traceInfo") return {key, active, site:"shop.test"};
    const onMessage = event();
    const sender = {id:runtime.id, tab:{id}, url:"https://shop.test/", frameId:0, documentId:"first"};
    runtime.onConnect.fire({name:"watch:" + message.ticket, sender, onMessage, onDisconnect:event(),
      disconnect() {active = false;},
      postMessage({watch}) {
        assert.equal(watch, "network");
        active = true;
        onMessage.fire({type:"started",partial});
      }
    });
    return true;
  }};
  const location = {protocol:"chrome-extension:", hash:"#3." + key};
  const scripts = ["trace-review.js","trace-review-view.js","trace.js"].map(file =>
    readFileSync(new URL("../extension/" + file, import.meta.url), "utf8"));
  vm.runInNewContext(scripts.join("\n"), {crypto, document, location, window:{addEventListener(){}},
    chrome:{runtime,tabs,permissions,webRequest}, TraceLog, Policy, RequestInspector, RequestEvidence,
    RepeatTest:{...RepeatTest, prepare:prepare || RepeatTest.prepare},
    setTimeout:schedule, setInterval:schedule, clearTimeout:clear, clearInterval:clear});
  await flush();
  return {ui,timers,tabs,permissions,webRequest};
}

test("late digests cannot replace a fresh pair after Clear or reappear after Stop", async () => {
  const pending = [];
  const {ui,timers} = await view({prepare() {
    const deferred = Promise.withResolvers();
    pending.push(deferred);
    return deferred.promise;
  }});
  ui.email.checked = ui.canvas.checked = ui.query.checked = ui.test.checked = true;
  assert(ui.repeat?.onclick, "Repeat a test action missing");
  await ui.repeat.onclick();
  await flush();
  assert(ui.startPass.disabled);
  ui.clear.onclick();
  await flush();
  const fresh = await RepeatTest.prepare(), stale = await RepeatTest.prepare();
  pending[1].resolve(fresh);
  await flush();
  assert(!ui.startPass.disabled);
  pending[0].resolve(stale);
  await flush();
  assert(ui.repeatAddress.value === fresh.address(1));
  assert.equal(stale.address(1) + stale.address(2), "");
  ui.clear.onclick();
  assert.equal(ui.repeatAddress.value, "");
  assert.equal(fresh.address(1) + fresh.address(2), "");
  await flush();
  ui.stop.onclick();
  const late = await RepeatTest.prepare();
  pending[2].resolve(late);
  await flush();
  assert.equal(late.address(1) + late.address(2), "");
  assert.equal(ui.repeatAddress.value, "");
  assert(ui.live.hidden);
  assert.equal(timers.size, 0);
});

test("digest failure stops and erases without disabling the single-address workflow", async () => {
  const {ui,timers} = await view({prepare:async () => {throw new Error("digest failure");}});
  assert(ui.repeat?.onclick, "Repeat a test action missing");
  await ui.repeat.onclick();
  await flush();
  assert(ui.live.hidden);
  assert.match(ui.message.textContent, /could not prepare/i);
  assert.equal(ui.repeatAddress.value, "");
  assert.equal(timers.size, 0);
  ui.canvas.checked = false;
  ui.test.checked = true;
  ui.test.onchange();
  await ui.start.onclick();
  assert.match(ui.testAddress.value, /^te-[a-f0-9]{32}@example\.invalid$/);
  assert(ui.repeatBox.hidden && !ui.compareBox.hidden && !ui.experiment.hidden);
  ui.stop.onclick();
  assert.equal(ui.testAddress.value, "");
});

test("the final pass waits for fresh website access and erases the test on loss", async () => {
  const trial = await RepeatTest.prepare();
  let granted = true;
  const {ui,webRequest,timers} = await view({prepare:async () => trial, access:async () => granted});
  assert(ui.repeat?.onclick, "Repeat a test action missing");
  await ui.repeat.onclick();
  await flush();
  assert(ui.compareBox.hidden && ui.experiment.hidden);
  for (const n of [1,2,3]) {
    assert(ui.repeatAddress.value === trial.address(n));
    ui.startPass.onclick();
    assert(ui.startPass.disabled && !ui.endPass.disabled);
    webRequest.onBeforeRequest.fire(hit(n, trial.address(n)));
    if (n === 3) granted = false;
    ui.endPass.onclick();
    assert.equal(ui.repeatResults.children.length, 0);
  }
  await trial.finishRoutes();
  await flush();
  assert(ui.live.hidden);
  assert.equal(trial.address(1) + trial.address(2), "");
  assert.equal(ui.repeatResults.children.length, 0);
  assert.equal(timers.size, 0);
});

test("a duplicate start from pass 3 arriving after the verdict withdraws it and links the delayed row", async () => {
  const trial = await RepeatTest.prepare();
  const {ui, webRequest} = await view({prepare:async () => trial});
  const text = node => [node.textContent, ...node.children.map(text)].join(" ");
  await ui.repeat.onclick();
  await flush();
  let duplicate;
  for (const n of [1,2,3]) {
    ui.startPass.onclick();
    webRequest.onBeforeRequest.fire(hit(n, trial.address(n)));
    if (n === 3) duplicate = hit(4, trial.address(n));
    ui.endPass.onclick();
  }
  await trial.finishRoutes();
  await flush();
  assert.match(text(ui.repeatResults), /Address followed the changes/);
  webRequest.onBeforeRequest.fire(duplicate);
  assert.doesNotMatch(text(ui.repeatResults), /Address followed the changes/);
  assert.match(text(ui.repeatResults), /Inconclusive/);
  assert.match(text(ui.repeatResults), /View row 4/);
  ui.stop.onclick();
});

test("a one-tick future start withdraws a displayed result without adding a link", async () => {
  let now = 1000;
  Date.now.mock.mockImplementation(() => now);
  const trial = await RepeatTest.prepare();
  const {ui, webRequest} = await view({prepare:async () => trial});
  const text = node => [node.textContent, ...node.children.map(text)].join(" ");
  await ui.repeat.onclick();
  await flush();
  for (const pass of [1,2,3]) {
    ui.startPass.onclick();
    now += 50;
    webRequest.onBeforeRequest.fire(hit(pass, trial.address(pass), {timeStamp:now + .999}));
    now += 50;
    ui.endPass.onclick();
  }
  await trial.finishRoutes();
  await flush();
  assert.match(text(ui.repeatResults), /Address followed the changes/);
  now = 1500;
  webRequest.onBeforeRequest.fire(hit(4, trial.address(3), {timeStamp:1501.000}));
  assert.match(text(ui.repeatResults), /Inconclusive/);
  assert.doesNotMatch(text(ui.repeatResults), /Address followed the changes|View row 4/);
  assert(!ui.repeatTiming.hidden);
  assert.doesNotMatch(ui.repeatWarning.textContent, /During pass/);
  ui.stop.onclick();
  assert(ui.repeatTiming.hidden);
  assert.equal(ui.repeatWarning.textContent, "");
});

test("one tick ahead offers a fresh trial immediately in both address tests, without extending the watch", async () => {
  let now = 1000;
  Date.now.mock.mockImplementation(() => now);
  for (const baseline of [false, true]) {
    const first = await RepeatTest.prepare(baseline), next = await RepeatTest.prepare(baseline);
    const trials = [first, next];
    const {ui,webRequest,timers} = await view({prepare:async () => trials.shift(), sampleMode:async () => "standard"});
    await ui[baseline ? "baseline" : "repeat"].onclick();
    await flush();
    const [expiry] = timers;
    assert(expiry && ui.repeatTiming.hidden);
    ui.startPass.onclick();
    now += 30;
    webRequest.onBeforeRequest.fire(hit(1, first.address(1), {timeStamp:now + 0.999}));
    assert(ui.repeatTiming.hidden);
    now += 30;
    ui.endPass.onclick();
    now += 30;
    ui.startPass.onclick();
    now += 30;
    webRequest.onBeforeRequest.fire(hit(2, first.address(2), {timeStamp:now + 1}));
    assert(!ui.repeatTiming.hidden);
    assert.match(ui.repeatWarning.textContent, /Inconclusive.*During pass 2/);
    assert.doesNotMatch(ui.repeatWarning.textContent, /@|te-|https:/);
    assert.equal(trials.length, 1, "no automatic restart");
    ui.restartRepeat.onclick();
    assert.equal(first.address(1) + first.address(2), "");
    assert.equal(ui.repeatAddress.value, "");
    await flush();
    assert(timers.has(expiry));
    assert(ui.repeatTiming.hidden && ui.repeatResults.hidden);
    assert.equal(ui.repeatWarning.textContent, "");
    assert.equal(ui.events.children.length, 0);
    assert.equal(ui.repeatAddress.value, next.address(1));
    assert.match(ui.passStatus.textContent, /Pass 1 .*Ready/);
    ui.restartRepeat.onclick();
    assert.equal(ui.repeatAddress.value, next.address(1));
    ui.stop.onclick();
    assert.equal(timers.size, 0);
  }
});

test("an invalid receipt clock cannot produce an assigned repeat observation", async () => {
  const {log,trial} = await experiment({requestNow:() => NaN});
  log.beginPass();
  log.network(hit(1, trial.address(1)), "start");
  assert.equal(log.timingReason, "clock");
  assert.equal(log.observation(1), undefined);
  assert.equal(log.futureStart, false);
});

test("Clear cannot revive a watch that has lost website access", async () => {
  let granted = true;
  const trial = await RepeatTest.prepare();
  const {ui,timers} = await view({access:async () => granted, prepare:async () => trial});
  await ui.repeat.onclick();
  await flush();
  assert(!ui.startPass.disabled);
  granted = false;
  ui.clear.onclick();
  await flush();
  assert(ui.live.hidden);
  assert(ui.startPass.disabled);
  assert.equal(timers.size, 0);
});

test("a late permission reply cannot replace a fresh pass with the previous result", async () => {
  const reply = Promise.withResolvers();
  let access = true;
  const first = await RepeatTest.prepare(), fresh = await RepeatTest.prepare();
  const queue = [first, fresh];
  const {ui,webRequest} = await view({access:async () => access, prepare:async () => queue.shift()});
  await ui.repeat.onclick();
  await flush();
  access = reply.promise;
  for (const n of [1,2,3]) {
    ui.startPass.onclick();
    webRequest.onBeforeRequest.fire(hit(n, first.address(n)));
    ui.endPass.onclick();
  }
  assert.equal(ui.repeatResults.children.length, 0);
  access = true;
  ui.clear.onclick();
  await flush();
  await first.finishRoutes();
  reply.resolve(true);
  await flush();
  assert(ui.repeatAddress.value === fresh.address(1));
  assert.equal(ui.repeatResults.children.length, 0);
  assert(!ui.startPass.disabled);
  ui.stop.onclick();
});

test("controlled Trace samples the mode, links five matches to the company, and erases on stop", async () => {
  const pair = await RepeatTest.prepare(true);
  const {ui,webRequest,timers} = await view({
    prepare:async baseline => baseline ? pair : RepeatTest.prepare(),
    sampleMode:async () => "standard"
  });
  assert(ui.baseline?.onclick, "Missing controlled test");
  await ui.baseline.onclick();
  await flush();
  const addresses = [];
  for (const pass of [1,2,3,4,5]) {
    assert(ui.passStatus.textContent.includes("Pass " + pass + " of 5"));
    addresses.push(ui.repeatAddress.value);
    ui.startPass.onclick();
    webRequest.onBeforeRequest.fire(hit(pass,addresses.at(-1)));
    ui.endPass.onclick();
    assert.equal(ui.repeatResults.children.length,0);
  }
  assert.deepEqual(addresses,[addresses[0],addresses[0],addresses[2],addresses[2],addresses[0]]);
  assert.notEqual(addresses[0],addresses[2]);
  await pair.finishRoutes();
  await flush();
  const text = node => [node.textContent, ...node.children.map(text)].join(" ");
  const results = text(ui.repeatResults);
  assert.match(results,/Address followed the changes/);
  assert.match(results,/Google Analytics/);
  assert.match(results,/Associated company · Google/);
  assert.match(results,/standard/i);
  assert.match(results,/View row 5/);
  assert.doesNotMatch(results, /@example|te-[a-f0-9]{32}|[a-f0-9]{64}/);
  assert.equal(ui.repeatAddress.value,"");
  ui.stop.onclick();
  assert.equal(ui.repeatResults.children.length,0);
  assert.equal(timers.size,0);
});

test("changed or unknown protection during a controlled run prevents a positive result",async () => {
  for (const change of ["strict",null]) {
    let mode = "standard";
    const trial = await RepeatTest.prepare(true);
    const {ui,webRequest} = await view({prepare:async () => trial, sampleMode: async () => mode});
    assert(ui.baseline?.onclick, "Missing controlled test");
    await ui.baseline.onclick();
    await flush();
    for (const pass of [1,2,3,4,5]) {
      mode = pass === 3 ? change : "standard";
      ui.startPass.onclick();
      webRequest.onBeforeRequest.fire(hit(pass,trial.address(pass)));
      ui.endPass.onclick();
    }
    await trial.finishRoutes();
    await flush();
    const text = node => [node.textContent, ...node.children.map(text)].join(" ");
    assert.match(text(ui.repeatResults),/Inconclusive/);
    assert.match(text(ui.repeatResults),/protection mode/i);
    assert.doesNotMatch(text(ui.repeatResults),/Address followed the changes/);
    ui.stop.onclick();
  }
});

test("a late mode sample cannot restore a controlled result after clearing", async () => {
  const pending = Promise.withResolvers();
  const old = await RepeatTest.prepare(true), fresh = await RepeatTest.prepare(true);
  const trials = [old,fresh];
  const {ui,webRequest} = await view({prepare:async () => trials.shift(),sampleMode:() => pending.promise});
  await ui.baseline.onclick();
  await flush();
  for (let i=1; i<=5; i++) {
    ui.startPass.onclick();
    webRequest.onBeforeRequest.fire(hit(i,old.address(i)));
    ui.endPass.onclick();
  }
  await flush();
  assert(ui.repeatResults.hidden);
  ui.clear.onclick();
  await flush();
  await old.finishRoutes();
  pending.resolve("standard");
  await flush();
  assert(ui.repeatResults.hidden);
  assert.equal(ui.repeatResults.children.length,0);
  assert.equal(ui.repeatAddress.value,fresh.address(1));
  assert.equal(old.address(1) + old.address(3),"");
  ui.stop.onclick();
  assert.equal(fresh.address(1) + fresh.address(3),"");
});

test("a matched result still flags failed delivery attempts, skipped URLs and uncertain origin", async () => {
  const pair = await RepeatTest.prepare(true);
  const {ui,webRequest} = await view({prepare:async () => pair,sampleMode:async () => "standard"});
  await ui.baseline.onclick();
  await flush();
  for (let n=1; n<=5; n++) {
    ui.startPass.onclick();
    const event = hit(n,pair.address(n));
    webRequest.onBeforeRequest.fire(event);
    webRequest.onErrorOccurred.fire(event);
    if (n === 3) webRequest.onBeforeRequest.fire(hit(6,"x".repeat(8200),{type:"image"}));
    ui.endPass.onclick();
  }
  await pair.finishRoutes();
  await flush();
  const text = node => [node.textContent, ...node.children.map(text)].join(" ");
  const output = text(ui.repeatResults);
  assert.match(output,/Address followed the changes/);
  assert.match(output,/1 URL exceeded 8,192.*skipped/);
  assert.match(output,/separate copy.*delivery and later use are unknown/);
  assert.equal(output.match(/Failed · May have arrived/g)?.length,5);
  assert.doesNotMatch(output,/example\.invalid|[a-f0-9]{64}|\/g\/collect|key=/);
  ui.stop.onclick();
});
