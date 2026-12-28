import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source = readFileSync(new URL("../extension/popup-insights.js", import.meta.url),"utf8");
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(sendMessage) {
  const classes = new Set();
  const button = {classList:{
    contains:name => classes.has(name), add:name => classes.add(name), remove:name => classes.delete(name)
  }};
  const errors = [], created = [];
  const env = {document:{getElementById:() => button}, browser:{
    runtime:{getURL:name => name}, tabs:{sendMessage, create:async options => created.push(options.url)}
  }};
  runInNewContext(source, env);
  const api = env.PopupInsights;
  const refresh = api.bindTrace(1, error => errors.push(error.message));
  return {api, button, refresh, errors, created};
}

test("Trace rechecks the active watch before acting and keeps its state during a disconnect", async () => {
  let current = {key:"first", active:false};
  const {button, refresh, errors, created} = setup(async (_, msg) => {
    if (!current) throw Error();
    if (msg.type === "traceInfo") return current;
    assert.equal(msg.key, current.key);
    return true;
  });
  await tick();
  assert.equal(button.textContent, "Trace ↗");
  current = {key:"first", active:true};
  await button.onclick();
  assert.equal(button.textContent, "Stop trace");
  assert.deepEqual(created, []);
  current = null;
  await refresh();
  assert.equal(button.textContent, "Stop trace");
  await button.onclick();
  assert.match(errors[0], /Stop & erase/);
  current = {key:"second", active:false};
  await refresh();
  await button.onclick();
  assert.deepEqual(created, ["trace.html#1.second"]);
});

test("a delayed trace lookup cannot enable a closed map", async () => {
  let finish;
  const {button, refresh} = setup(() => new Promise(resolve => { finish = resolve; }));
  refresh.close();
  finish({key:"old", active:true});
  await tick();
  assert.equal(button.disabled, true);
  assert.equal(button.onclick, null);
  assert.equal(button.classList.contains("watching"), false);
});

test("Clear only addresses the frame reviewed when the confirmation opened", async () => {
  let current = "old", stopped = 0, cleared = 0;
  const {api} = setup(async (_, msg) => {
    if (msg.type === "traceInfo") return {key:current,active:true};
    assert.equal(msg.key, "old");
    if (current !== msg.key) return false;
    ++stopped;
    return true;
  });
  await tick();
  const review = api.traceInfo(1);
  current = "new";
  await assert.rejects(api.clearActivity(1, async () => ++cleared, review), /Stop & erase/);
  assert.equal(stopped, 0);
  assert.equal(cleared, 1);
});
