import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import "../extension/action-check.js";

const source = name => readFileSync(new URL("../extension/" + name, import.meta.url), "utf8");
const turn = () => new Promise(resolve => setImmediate(resolve));
const event = () => ({addListener(fn) { this.fire = fn; }, removeListener() { delete this.fire; }});
const setting = "automaticReportsV2";

// Hold the initial tabs.sendMessage response while the user reviews the
// frozen scope. No content-script port or page observations are needed.
async function pending(read = async () => ({})) {
  const ui = Object.fromEntries([...source("trace.html").matchAll(/\bid="(\w+)"/g)].map(([, id]) =>
    [id, {focus() {}, contains() {return false;}, setAttribute() {}, replaceChildren() {}}]));
  const document = {getElementById:id => ui[id], addEventListener() {}};
  const key = "a".repeat(32);
  const runtime = {onConnect:event()};
  const storage = {local:{onChanged:event(), get:read}};
  const starts = [], cancellations = [];
  const tabs = {async sendMessage(id, msg) {
    if (msg.type === "traceInfo") return {key, site:"shop.test"};
    if (msg.type === "traceCancel") return cancellations.push(msg.ticket);
    const {promise, resolve} = Promise.withResolvers();
    starts.push({ticket:msg.ticket, resolve});
    return promise;
  }};
  vm.runInNewContext(source("trace-review-view.js") + "\n" + source("trace.js"), {
    crypto, document, window:{addEventListener() {}}, location:{hash:"#4." + key},
    chrome:{runtime, tabs, storage}, ActionCheck, setTimeout() {}, clearTimeout() {}
  });
  await turn();
  return {ui, runtime, starts, cancellations, change:(pref, name = setting) =>
    storage.local.onChanged.fire({[name]:{newValue:pref}})};
}

test("Trace locks the submitted scope until cancellation, failure or acknowledgement", async () => {
  const {ui, runtime, starts, cancellations} = await pending();
  const controls = ["canvas","email","audio","device","geometry","query","test","hashTest",
    "start","actionCheck","actionDuration","baseline","repeat"];
  ui.email.checked = ui.test.checked = ui.hashTest.checked = true;
  ui.email.onchange();
  const first = ui.start.onclick();
  assert(controls.every(id => ui[id].disabled));
  assert.match(ui.message.textContent, /Starting .*Email fields.*Test address.*SHA-256/);
  assert.equal(ui.cancelStart.hidden, false);
  ui.cancelStart.onclick();
  assert.equal(runtime.onConnect.fire, undefined);
  assert.deepEqual(cancellations, [starts[0].ticket]);
  assert.equal(ui.cancelStart.hidden, true);
  assert(controls.every(id => !ui[id].disabled));
  assert(ui.email.checked && ui.hashTest.checked);
  ui.actionDuration.value = "30000";
  ui.actionCheck.onclick();
  assert.match(ui.message.textContent, /Starting .*One action.*Requests only.*30 seconds/);
  assert(controls.every(id => ui[id].disabled));
  starts[0].resolve(false);
  await first;
  assert.equal(ui.cancelStart.hidden, false, "the late failure cannot stop the newer watch");
  starts[1].resolve(false);
  await turn();
  assert.match(ui.message.textContent, /Could not attach/);
  assert.equal(ui.cancelStart.hidden, true);
  assert(controls.every(id => !ui[id].disabled));
});

test("Trace shows the independent report setting and keeps a newer update over a stale read", async () => {
  const initial = Promise.withResolvers();
  const reads = [];
  const {ui, change} = await pending(key => { reads.push(key); return initial.promise; });
  assert.deepEqual(reads, [setting]);
  change({days:7, revision:"new"});
  initial.resolve({[setting]:{days:0, revision:"old"}});
  await turn();
  assert.match(ui.automaticStatus.textContent, /reports on .*7 days/);
  change({days:0, revision:"other"}, "unrelated");
  assert.match(ui.automaticStatus.textContent, /reports on/);
  change({days:0, revision:"newer"});
  assert.match(ui.automaticStatus.textContent, /reports off/);
  change({days:7});
  assert.match(ui.automaticStatus.textContent, /unavailable/);
  change(undefined);
  assert.match(ui.automaticStatus.textContent, /reports off/);
  const unavailable = await pending(async () => { throw new Error(); });
  assert.match(unavailable.ui.automaticStatus.textContent, /unavailable/);
  assert.match(source("trace.html"), /click and form submission times[\s\S]*Stop &amp; erase clears only this watch[\s\S]*Clear in the shield[\s\S]*Local history/);
});
