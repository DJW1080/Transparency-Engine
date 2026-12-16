import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../extension/lab-engine.js";

test("the flow lab matches a fresh field and its hash across A, B, A", async () => {
  const rows = await FlowLab.run();
  assert.equal(Object.keys(rows).length, 8);
  for (const id of ["query", "digest"]) {
    assert.equal(rows[id].result, "follows");
    assert.deepEqual(rows[id].trials.map(t => t.reads), [1, 1, 1]);
    assert.deepEqual(rows[id].trials.map(t => t.match), ["A", "B", "A"]);
    assert.ok(rows[id].trials.every(t => t.method === "GET" &&
      t.encoding === (id === "query" ? "literal" : "SHA-256")));
  }
});

test("a matching request and field read can have independent causes", async () => {
  const { query, independent, noRead, readOnly, unrelated } = await FlowLab.run();
  assert.deepEqual(query.trials[0], independent.trials[0]);
  assert.notDeepEqual(query.trials[1], independent.trials[1]);
  assert.equal(independent.result, "fixed");
  assert.ok(independent.trials.every(t => t.reads === 1 && t.match === "A"));
  assert.equal(noRead.result, "fixed");
  assert.ok(noRead.trials.every(t => t.reads === 0 && t.match === "A"));
  assert.equal(readOnly.result, "absent");
  assert.ok(readOnly.trials.every(t => t.reads === 1 && !t.method && !t.match));
  assert.equal(unrelated.result, "unknown");
  assert.ok(unrelated.trials.every(t => t.reads === 1 && t.method === "GET" && !t.match));
});

test("lab body matching is off by default, unrecognised transformations stay unknown", async () => {
  const off = await FlowLab.run();
  const on = await FlowLab.run(true);
  assert.equal(off.post.result, "unknown");
  assert.ok(off.post.trials.every(t => t.method === "POST" && !t.match));
  assert.equal(on.post.result, "follows");
  assert.deepEqual(on.post.trials.map(t => t.match), ["A", "B", "A"]);
  for (const rows of [off, on]) {
    assert.equal(rows.otherEncoding.result, "unknown");
    assert.ok(rows.otherEncoding.trials.every(t => t.reads === 1 && !t.match));
    assert.doesNotMatch(JSON.stringify(rows), /@|https?:|[a-f0-9]{32,}/i);
  }
});

test("lab runs without network, page access or storage", async () => {
  const src = name => readFile(new URL("../extension/" + name, import.meta.url), "utf8");
  assert.match(await src("lab.html"), /connect-src 'none'/);
  const code = (await src("lab-engine.js")) + (await src("lab.js"));
  assert.doesNotMatch(code, /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|chrome|browser|localStorage|sessionStorage|indexedDB|postMessage)\b\s*[.(]/);
});
