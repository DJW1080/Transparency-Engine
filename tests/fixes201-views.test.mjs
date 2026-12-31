import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/investigation.js";

// Exercise the same renderer in two time zones regardless of the test host.
const script = readFileSync(new URL("../extension/action-view.js", import.meta.url), "utf8");
class Element {
  children = [];
  dataset = {};
  append(...items) { this.children.push(...items); }
  hasChildNodes() { return this.children.length > 0; }
  replaceChildren(...items) { this.children = items; }
  setAttribute(name, value) { this[name] = value; }
}
function view(saved, timeZone = "Australia/Melbourne") {
  const panel = new Element();
  const context = {
    RequestInspector, Investigation,
    document:{createElement:() => new Element()},
    Option:class { constructor(text, value) { this.text = text; this.value = value; } },
    Intl:{DateTimeFormat:function(locale, options) { return new Intl.DateTimeFormat(locale, {...options,timeZone}); }}
  };
  runInNewContext(script, context);
  const story = context.ActionView.create(panel, () => {}, saved);
  function show(...interactions) {
    story.render({site:"shop.test", events:[], interactions});
    const [title, picker] = panel.children[0].children;
    return {title:title.textContent, picker, choices:picker.children.slice(1).map(option => option.text)};
  }
  return {show, clear:story.clear};
}

const click = time => ({kind:"click", time});
test("saved titles and options use the UTC date across local midnight and daylight saving", () => {
  const markers = [click("2026-04-04T15:59:59.000Z"), click("2026-04-04T16:00:00.000Z"),
    click("2026-12-29T23:55:00.000Z")];
  for (const zone of ["Australia/Melbourne", "America/New_York"]) {
    const saved = view(true, zone).show(...markers);
    assert.equal(saved.title, "Click · 2026-12-29 23:55:00 UTC");
    assert.deepEqual(saved.choices, [
      "3 · Click · 2026-12-29 23:55:00 UTC",
      "2 · Click · 2026-04-04 16:00:00 UTC",
      "1 · Click · 2026-04-04 15:59:59 UTC"
    ]);
  }
  const live = view(false).show(...markers);
  assert.equal(live.title, "Click · 10:55:00 local");
  assert.deepEqual(live.choices, ["3 · Click · 10:55:00 local", "2 · Click · 02:00:00 local", "1 · Click · 02:59:59 local"]);
});

test("the action pin follows kind and time until eviction, Follow latest, or a document reset", () => {
  const {show,clear} = view(false);
  const a = click("2026-12-29T23:55:00.000Z"), b = {...a, kind:"submit"};
  const c = click("2026-12-29T23:55:01.000Z");
  const {picker} = show(a,b);
  const select = value => { picker.value = value; picker.onchange(); };
  select("click" + a.time);
  assert.equal(show(a,b,c).title, "Click · 10:55:00 local");
  assert.equal(show(b,c).picker.value, "");
  select("submit" + b.time);
  assert.equal(show(b,c).title, "Submit event · 10:55:00 local");
  select("");
  assert.equal(show(b,c).title, "Click · 10:55:01 local");
  select("submit" + b.time);
  clear();
  assert.equal(show(b,c).picker.value, "");
});
