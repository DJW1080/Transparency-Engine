import test from "node:test";
import assert from "node:assert/strict";
import evictionBurst, { runBurst, retainedRows, repeatEvidence } from "./eviction.js";

test("four requests at most", async t => {
  let active = 0, peak = 0, consumed = 0;
  const calls = t.mock.method(globalThis, "fetch", async () => {
    peak = Math.max(peak, ++active);
    return new Response(new ReadableStream({
      async pull(stream) {
        await new Promise(resolve => setImmediate(resolve));
        stream.enqueue(new TextEncoder().encode("0"));
        stream.close();
        active--;
        consumed++;
      }
    }));
  });
  assert.equal(await evictionBurst(11), null);
  assert.equal(peak, 4);
  assert.equal(consumed, 11);
  assert.equal(calls.mock.callCount(), 11);
  const signals = new Set();
  for (const {arguments:[path, {cache, signal}]} of calls.mock.calls) {
    assert.equal(path, "/hits");
    assert.equal(cache, "no-store");
    assert(signal instanceof AbortSignal);
    signals.add(signal);
  }
  assert.equal(signals.size, 11);
});

for (const [fault, reason, fail] of [
  ["rejection", "fetch", () => { throw Error("private failure"); }],
  ["HTTP 500", "status", () => new Response("42", {status:500})],
  ["malformed body", "body", () => new Response("42x")],
  ["interrupted body", "body", () => new Response(new ReadableStream({
    start(stream) { stream.error(Error("private interruption")); }
  }))],
  ["timeout", "timeout", signal => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {once:true});
  })]
]) {
  test(fault + " stops before the next batch", async t => {
    const controllers = [];
    const timeouts = t.mock.method(AbortSignal, "timeout", () => {
      const controller = new AbortController();
      controllers.push(controller);
      return controller.signal;
    });
    let requests = 0;
    t.mock.method(globalThis, "fetch", async (_, {signal}) =>
      ++requests === 2 ? fail(signal) : new Response("42"));
    const burst = evictionBurst(9);
    if (reason === "timeout") controllers[1].abort();
    assert.equal(await burst, reason);
    assert.equal(requests, 4);
    assert.deepEqual(timeouts.mock.calls.map(c => c.arguments[0]), [5000, 5000, 5000, 5000]);
  });
}

test("a stalled Playwright evaluation fails at the 20 second deadline", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const page = {evaluate:() => new Promise(() => {})};
  const result = runBurst(page, 197);
  let settled = false;
  result.then(() => { settled = true; });
  t.mock.timers.tick(19999);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  t.mock.timers.tick(1);
  assert.equal(await result, "timeout");
});

test("driver exceptions and unrecognised replies disclose no page data", async () => {
  for (const evaluate of [() => { throw Error("private"); }, async () => "private", async () => undefined]) {
    assert.equal(await runBurst({evaluate}, 1), "driver");
  }
  assert.equal(await runBurst({evaluate:async () => null}, 1), null);
  assert.equal(await runBurst({evaluate:async () => "body"}, 1), "body");
});

test("a prior warning cannot obscure a complete discard count", t => {
  const gaps = {textContent:"Timing was uncertain. 11 older entries were discarded.", hidden:false};
  const list = {length:200};
  globalThis.document = {
    querySelector:selector => ({"#gaps":gaps, "#counts":{textContent:"200 requests"}})[selector],
    querySelectorAll:selector => selector === "#events .request" && list
  };
  t.after(() => { delete globalThis.document; });
  assert(!retainedRows({retained:200, dropped:1}));
  assert(retainedRows({retained:200, dropped:11}));
  list.length = 199;
  assert(!retainedRows({retained:200, dropped:11}));
  list.length = 200;
  gaps.textContent = "Timing was uncertain.";
  assert(retainedRows({retained:200, dropped:0}));
});

test("a timing warning during the fill withdraws the verdict without losing any repeat links", t => {
  const links = ["View row 7", "View row 8", "View row 9"];
  const verdict = "Address followed the changes";
  const headings = [{textContent:verdict}];
  const buttons = links.map(textContent => ({textContent}));
  const events = {length:3};
  const counts = {textContent:"3 requests"};
  const warning = "A request start arrived late or its timing was uncertain.";
  const gaps = {textContent:"", hidden:true};
  globalThis.document = {
    querySelector:selector => ({"#gaps":gaps, "#counts":counts})[selector],
    querySelectorAll:selector => ({"#events .request":events, "#repeatResults h3":headings,
      "#repeatResults button":buttons})[selector]
  };
  t.after(() => { delete globalThis.document; });
  const check = dropped => repeatEvidence({links, verdict, dropped});
  assert(check(0));
  headings[0].textContent = "Inconclusive";
  assert(!check(0));
  gaps.textContent = warning;
  gaps.hidden = false;
  assert(!check(0), "a warning in the original three passes must fail");
  headings[0].textContent = verdict;
  assert(!check(0));
  events.length = 200;
  counts.textContent = "200 requests";
  gaps.hidden = true;
  assert(check(0));
  headings[0].textContent = "Inconclusive";
  assert(!check(0));
  gaps.hidden = false;
  assert(check(0), "a later warning withdraws the verdict before the first discard");
  gaps.textContent = "Some website access or document identifiers were unavailable.";
  assert(!check(0));
  gaps.textContent = warning;
  headings[0].textContent = verdict;
  assert(!check(0), "a visible timing warning must withdraw the positive verdict");
  headings[0].textContent = "Inconclusive";
  for (const dropped of [1, 2, 3]) {
    assert(!check(dropped));
    buttons.shift();
    assert(!check(dropped - 1));
    gaps.textContent = warning + " " + dropped + " older entries were discarded.";
    assert(retainedRows({retained:200, dropped}));
    assert(check(dropped));
  }
});

test("each loss leaves only the surviving repeat links, even with a limited verdict", t => {
  const links = ["View row 7", "View row 8", "View row 9"];
  const verdict = "Inconclusive";
  const buttons = links.map(textContent => ({textContent}));
  const headings = [{textContent:verdict}];
  globalThis.document = {
    querySelectorAll:selector => ({"#repeatResults h3":headings, "#repeatResults button":buttons})[selector]
  };
  t.after(() => { delete globalThis.document; });
  for (let dropped = 0; dropped <= 3; dropped++) {
    assert(repeatEvidence({links, verdict, dropped}));
    if (dropped < 3) {
      assert(!repeatEvidence({links, verdict, dropped:dropped + 1}));
      buttons.shift();
    }
  }
  headings[0].textContent = "Address followed the changes";
  assert(!repeatEvidence({links, verdict, dropped:3}));
});
