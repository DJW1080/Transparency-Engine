import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source = name => readFileSync(new URL("../extension/" + name + ".js", import.meta.url), "utf8");

test("a missing stop acknowledgement preserves Clear and keeps the active watch visible", async () => {
  for (const active of [true, false]) {
    let watching = active, cleared = 0;
    const button = {classList:{contains:() => watching, remove:() => { watching = false; }}};
    const env = {document:{getElementById:() => button}, browser:{tabs:{
      sendMessage:async () => { throw new Error("unreachable"); }
    }}};
    runInNewContext(source("popup-insights"),env);
    const result = env.PopupInsights.clearActivity(1, async () => { cleared++; });
    if (active) await assert.rejects(result,/Stop & erase/);
    else await result;
    assert.equal(cleared,1);
    assert.equal(watching,active);
    env.browser.tabs.sendMessage = async (_, msg) => msg.type === "traceInfo" ? {key:"doc", active} : msg.key === "doc";
    await env.PopupInsights.clearActivity(1, async () => { cleared++; });
    assert.equal(watching,false);
    assert.equal(cleared,2);
  }
});

test("a slow initial alias read cannot silently swallow a Save or Check click", async () => {
  let done;
  const nodes = {};
  const env = {
    document:{getElementById:id => nodes[id] ??= {replaceChildren(){}}},
    BroadcastChannel: class {}, history:{length:1}, addEventListener(){},
    AliasBook:{list:() => new Promise(resolve => {done=resolve;})}
  };
  runInNewContext(source("aliases"), env);
  for (const name of ["save","check"]) assert.equal(nodes[name]?.disabled,true);
  done({rows:[]});
  await new Promise(resolve => setImmediate(resolve));
  for (const name of ["save","check"]) assert.equal(nodes[name]?.disabled,false);
});
