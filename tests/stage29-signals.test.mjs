// Exercise the isolated document signal script. No page object or DOM value
// other than the two browser event categories should be inspected.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../extension/signals.js", import.meta.url), "utf8");

function fixture(top = true) {
  const handlers = new Map(), messages = [];
  const window = {
    addEventListener(name, handle, options) {
      if (name === "click" || name === "submit") assert(options.capture && options.passive);
      handlers.set(name, handle);
    }
  };
  window.top = top ? window : {};
  let now = Date.now(), message;
  const runtime = {id:"extension", onMessage:{addListener(handler) { message = handler; }},
    async sendMessage(msg) { messages.push(structuredClone(msg)); }};
  runInNewContext(source, {window, document:{addEventListener() {}}, chrome:{runtime},
    Date:{now:() => now}, clearTimeout});
  const signal = (name, trusted = true, persisted = false) => {
    const event = new Proxy({isTrusted:trusted, persisted}, {
      get(target, key) {
        assert(Object.hasOwn(target, key), "unexpected property read: " + String(key));
        return target[key];
      }
    });
    handlers.get(name)?.(event);
  };
  return {signal, handlers, messages, now, tick(ms) { now += ms; },
    reset:sender => message({type:"resetCanvas", epoch:"fresh"}, sender, () => {})};
}

test("only top-level trusted click and submit categories leave the isolated script", () => {
  const sub = fixture(false);
  for (const name of ["click", "submit"]) assert(!sub.handlers.has(name));
  assert.deepEqual(sub.messages, []);
  const {signal, handlers, messages, now, tick} = fixture();
  assert.deepEqual(messages.shift(), {type:"page"});
  for (const name of ["keydown", "keypress", "keyup", "change", "input", "pointermove", "copy", "paste"]) {
    assert(!handlers.has(name));
  }
  signal("click", false);
  signal("submit", false);
  signal("click");
  signal("submit");
  tick(249);
  signal("click");
  signal("submit");
  tick(1);
  signal("click");
  assert.deepEqual(messages, [
    {type:"interaction", kind:"click", started:now, epoch:undefined},
    {type:"interaction", kind:"submit", started:now, epoch:undefined},
    {type:"interaction", kind:"click", started:now+250, epoch:undefined}
  ]);
});

test("a trusted page restore resets the document, Clear rotates its marker epoch", () => {
  const {signal, messages, now, reset} = fixture();
  reset({id:"other"});
  reset({id:"extension",tab:{id:1}});
  signal("pagehide", false);
  signal("click");
  assert.equal(messages.at(-1).epoch, undefined);
  reset({id:"extension"});
  signal("click");
  assert.deepEqual(messages.at(-1), {type:"interaction", kind:"click", started:now, epoch:"fresh"});
  signal("pagehide");
  signal("click");
  signal("pageshow", false, true);
  signal("submit");
  assert.equal(messages.length, 3);
  signal("pageshow", true, true);
  signal("click");
  assert.deepEqual(messages.slice(3), [
    {type:"page", restored:true}, {type:"interaction", kind:"click", started:now, epoch:undefined}
  ]);
});
