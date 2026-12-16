import test from "node:test";
import assert from "node:assert/strict";
import "../extension/repeat-test.js";
import "../extension/lab-engine.js";

const practice = (body = false) => FlowLab.run(body, "baseline");

test("controlled practice repeats both inputs and returns to the original, including SHA-256", async () => {
  const {query, digest} = await practice();
  for (const row of [query, digest]) {
    assert.deepEqual(row.trials.map(t => t.match), ["A", "A", "B", "B", "A"]);
    assert.ok(row.trials.every(t => t.method === "GET" && t.reads === 1));
  }
  assert.equal(query.result, "literal");
  assert.ok(query.trials.every(t => t.encoding === "literal"));
  assert.equal(digest.result, "sha256");
  assert.ok(digest.trials.every(t => t.encoding === "SHA-256"));
});

test("the unchanged baseline catches a format change before B and distinguishes an independent copy", async () => {
  const {independent, variable} = await practice();
  assert.ok(variable, "Missing the changing baseline example");
  assert.deepEqual(independent.trials.map(t => t.input), ["A", "A", "B", "B", "A"]);
  assert.deepEqual(variable.trials.map(t => t.match), ["A", "A", "B", "B", "A"]);
  assert.deepEqual(variable.trials.map(t => t.encoding), ["literal", "SHA-256", "literal", "literal", "literal"]);
  assert.equal(variable.result, "variable");
  assert.deepEqual(independent.trials.map(t => t.match), ["A", "A", "A", "A", "A"]);
  assert.equal(independent.result, "fixed");
});

test("five synthetic POSTs remain inconclusive until an explicit lab-only check, then reset", async () => {
  for (const hidden of [await practice(), await practice("true")]) {
    assert.equal(hidden.post.result, "inconclusive");
    assert.equal(hidden.post.trials.length, 5);
    assert.ok(hidden.post.trials.every(t => t.method === "POST" && t.reads === 1 && !t.match));
  }
  const visible = await practice(true);
  assert.deepEqual(visible.post.trials.map(t => t.match), ["A", "A", "B", "B", "A"]);
  assert.equal(visible.post.result, "literal");
  assert.doesNotMatch(JSON.stringify(visible), /@|%40|https?:|[a-f0-9]{32,}/i);
  assert.equal((await practice()).post.result, "inconclusive");
});
