import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { setImmediate } from "node:timers/promises";

const script = readFileSync(new URL("../extension/aliases.js", import.meta.url), "utf8");
const address = "Unique+private@relay.example";

// No network, clipboard or storage APIs. The view gets only a read-only book.
async function page(withNote = false) {
  const nodes = {}, events = {};
  const node = () => ({
    value:"", open:false,
    append() {}, reset() {}, focus() {}, replaceChildren() {}, scrollIntoView() {},
    setSelectionRange(start, end) { this.range = [start, end]; },
    select() { this.setSelectionRange(0, this.value.length); },
    showModal() { this.open = true; },
    close() { this.open = false; }
  });
  class BroadcastChannel {
    constructor() { events.channel = this; }
  }
  runInNewContext(script, {
    document:{getElementById:id => nodes[id] ??= node(), createElement:node},
    history:{length:1}, addEventListener:(name, fn) => { events[name] = fn; }, BroadcastChannel,
    AliasBook:{
      list:async () => ({rows:[]}),
      today:() => "2026-10-01",
      check:async value => value === address ? {
        site:"shop.example", saved:"2026-09-01", version:"secret-version",
        senders:withNote ? [{sender:"mailer.example", first:"2026-09-11", count:1}] : []
      } : null
    }
  });
  await setImmediate();
  async function lookup(value = address) {
    nodes.recipient.value = value;
    nodes.lookup.onsubmit({preventDefault() {}});
    await setImmediate();
  }
  return { nodes, events, lookup };
}

test("only a matching alias unlocks the request, with placeholders and optional sender questions", async () => {
  for (const withNote of [false, true]) {
    const { nodes, lookup } = await page(withNote);
    await lookup("someone@else.example");
    nodes.draftRequest.onclick();
    assert.equal(nodes.draftDialog.open, false);
    await lookup();
    assert.equal(nodes.recipient.value, "");
    assert.equal(nodes.draftDialog.open, false);
    nodes.draftRequest.onclick();
    assert.equal(nodes.draftDialog.open, true);
    const text = nodes.draftText.value;
    assert.match(text, /provide a copy/);
    assert.match(text, /who accessed/);
    assert.equal(text.includes("[sender domain]"), withNote);
    assert.equal(text.includes("[date]"), withNote);
    assert.doesNotMatch(text, /Unique|private|@|example|2026|secret-version|sold/);
  }
});

test("selection uses the edited text and leaves copying to the user", async () => {
  const { nodes, lookup } = await page();
  await lookup();
  nodes.draftRequest.onclick();
  nodes.draftText.value = "Edited locally";
  nodes.selectDraft.onclick();
  assert.deepEqual(nodes.draftText.range, [0, "Edited locally".length]);
  assert.match(nodes.copyHint.textContent, /Copy command/);
  nodes.draftText.oninput();
  assert.equal(nodes.copyHint.textContent, "");
  nodes.discardDraft.onclick();
  assert.equal(nodes.draftText.value, "");
  nodes.draftRequest.onclick();
  nodes.draftDialog.onclose(); // A queued event from the previous draft.
  assert.match(nodes.draftText.value, /provide a copy/);
  assert.equal(nodes.draftDialog.open, true);
});

test("the dialog forgets edits on Escape, review dismissal, another lookup, page exit and cross-tab changes", async () => {
  for (const end of [
    n => { n.draftDialog.close(); n.draftDialog.onclose(); },
    n => n.dismiss.onclick(),
    n => n.recipient.oninput(),
    (_, e) => e.pagehide(),
    (_, e) => e.channel.onmessage()
  ]) {
    const { nodes, events, lookup } = await page(true);
    await lookup();
    nodes.draftRequest.onclick();
    nodes.draftText.value = address;
    nodes.selectDraft.onclick();
    end(nodes, events);
    assert.equal(nodes.draftDialog.open, false);
    assert.equal(nodes.draftText.value, "");
    assert.equal(nodes.copyHint.textContent, "");
  }
});
