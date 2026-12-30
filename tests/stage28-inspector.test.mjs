import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/investigation.js";

const source = readFileSync(new URL("../extension/inspector.js", import.meta.url), "utf8");
const issuedAt = "2026-12-28T12:00:00.000Z";
const request = {kind:"request", host:"media.test", time:issuedAt, type:"image", method:"GET", outcome:"completed"};
const canvas = {kind:"canvas", id:44, host:"frame.test", time:issuedAt, api:"toBlob", count:3};
function sample(events = [{...request, id:43}, canvas, {...request, id:45}]) {
  const snapshot = {site:"shop.test", events, dropped:42};
  snapshot.investigation = {version:1, automatic:true, ...Investigation.analyse(snapshot)};
  return snapshot;
}

// Exercise the actual Inspector import and history handlers. Model just
// the DOM operations used by this page and the result of signature checks.
function inspector(rows) {
  const nodes = new Map();
  let focused;
  class Element {
    constructor(tag) { this.tag = tag; }
    addEventListener(type, handler) { this["on" + type] = handler; }
    children = [];
    style = {};
    dataset = {};
    isConnected = true;
    get childElementCount() { return this.children.length; }
    append(...items) { this.children.push(...items); }
    prepend(item) { this.children.unshift(item); }
    replaceChildren(...items) { this.children = items; this.textContent = ""; }
    setAttribute(key, value) { this[key] = value; }
    add(tag) { const child = new Element(tag); this.append(child); return child; }
    createTHead() { return this.add("thead"); }
    createTBody() { return this.add("tbody"); }
    insertRow() { return this.add("tr"); }
    insertCell() { return this.add("td"); }
    find(tag) { return this.children.flatMap(c => c instanceof Element ? [c, ...c.find(tag)] : []).filter(c => c.tag === tag); }
    querySelector(selector) { return this.find("tr").find(tr => selector === 'tr[data-row="' + tr.dataset.row + '"]'); }
    focus() { focused = this; }
  }
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  get("historyPanel").hidden = true;
  runInNewContext(source, {
    document:{getElementById:get, createElement:tag => new Element(tag), addEventListener() {}},
    window:{addEventListener() {}}, location:{protocol:rows ? "moz-extension:" : "file:"},
    setTimeout() {}, clearTimeout() {}, RequestInspector, RequestEvidence, Policy, Investigation,
    SnapshotHistory:{extension:() => !!rows, onChange() {}, list:async () => rows},
    Receipts:{verify:async record => { if (!record.valid) throw Error(); }},
    ComparisonView:{create:() => ({reset() {}, setSource() {}, close() {}})},
    DestinationHistoryView:{create:() => ({close() {}})}
  });
  async function open(snapshot, valid = true) {
    get("file").files = [{size:100, text:async () => JSON.stringify({snapshot, issuedAt, valid})}];
    get("file").onchange();
    await new Promise(resolve => setImmediate(resolve));
  }
  return {get, open, focused:() => focused};
}

test("verified automatic findings use retained positions, including intervening page signals", async () => {
  const {get, open, focused} = inspector();
  const snapshot = sample();
  snapshot.investigation.findings = snapshot.investigation.findings.map(f => Object.fromEntries(Object.entries(f).reverse()));
  await open(snapshot);
  assert.equal(get("report").hidden, false);
  assert.equal(get("keep").hidden, true);
  assert.equal(get("investigationPanel").hidden, false);
  assert.match(get("investigationNote").textContent, /2 of 2 findings.*signed.*cannot/i);
  const list = get("investigationFindings");
  assert.ok(list.find("summary").every(el => el.textContent.includes("media.test")));
  assert.ok(list.find("p").some(el => /Row 2.*frame.test.*3 toBlob calls/.test(el.textContent)));
  const buttons = list.find("button");
  assert.deepEqual(buttons.map(b => b.textContent), ["View row 3", "View rows 1 and 3"]);
  for (const button of buttons) {
    assert.equal(button["aria-controls"], "groups");
    get("search").value = "unrelated";
    button.onclick();
    assert.equal(get("search").value, "");
    assert.equal(focused().dataset.row, button === buttons[0] ? 3 : 1);
  }
  await open(sample([canvas]));
  assert.equal(list.childElementCount, 1);
  assert.equal(list.find("button").length, 0);
  assert.match(list.find("summary")[0].textContent, /frame.test/);
});

test("a matching file signature cannot vouch for arbitrary findings or activity IDs", async () => {
  const {get, open} = inspector();
  const {investigation:valid} = sample();
  for (const investigation of [null, {}, {...valid, version:2}, {...valid, automatic:"true"},
    {...valid, total:99}, {...valid, url:"injected"}, {...valid, findings:[...valid.findings].reverse()},
    ...[{ids:[1]}, {title:"injected"}, {detail:"injected"}, {host:"injected"}, {url:"injected"}].map(patch =>
      ({...valid, findings:[{...valid.findings[0], ...patch}, valid.findings[1]]}))]) {
    await open({...sample(), investigation});
    assert.equal(get("report").hidden, false);
    assert.equal(get("investigationFindings").childElementCount, 0);
    assert.match(get("investigationNote").textContent, /could not reproduce/);
  }
});

test("manual imports and failed signature checks clear previous automatic findings", async () => {
  const {get, open} = inspector();
  for (const valid of [true, false]) {
    await open(sample(Array.from({length:8}, (_, i) => ({...request, id:i+1, host:i+".test", method:"POST"}))));
    assert.match(get("investigationNote").textContent, /6 of 8 findings/);
    await open({...sample(), ...(valid ? {investigation:undefined} : {})}, valid);
    assert.equal(get("report").hidden, !valid);
    assert.equal(get("investigationPanel").hidden, true);
    assert.equal(get("investigationFindings").childElementCount, 0);
    assert.equal(get("investigationNote").textContent, "");
  }
});

test("history identifies verified automatic saves separately from manual or unreadable saves", async () => {
  const row = {site:"shop.test", expires:Date.now()+5000, issuedAt};
  const {get} = inspector([{...row, id:3, automatic:true}, {...row, id:2}, {...row, id:1, site:null, automatic:true}]);
  get("showHistory").onclick();
  await new Promise(resolve => setImmediate(resolve));
  const list = get("historyList");
  assert.equal(list.find("small").filter(el => el.className === "historyAuto").length, 1);
  const buttons = list.find("button").filter(el => el.className === "openHistory");
  assert.equal(buttons.length, 2);
  assert.match(buttons[0]["aria-label"], /Automatic investigation/);
  assert.doesNotMatch(buttons[1]["aria-label"], /Automatic investigation/);
});
