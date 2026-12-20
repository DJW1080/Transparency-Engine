import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";
import "../extension/evidence.js";
import "../extension/popup-insights.js";

const check = (page, chromium=true) => PopupInsights.protectionCheck(page, chromium);
function setup() {
  const page = {site:"shop.test", pageId:"known", next:1, access:true, events:[]};
  const add = (patch = {}) => {
    const row = {id:page.next++, kind:"request", host:"media.test", type:"image",
      method:"GET", outcome:"completed", ...patch};
    page.events.push(row);
    return row;
  };
  const original = add();
  page.blocks = [Policy.blockScope(page.site, original)];
  return {page, add, original};
}

test("only new starts matching the exact scope qualify, including after restoration", () => {
  const {page, original, add} = setup();
  const older = add({outcome:"unconfirmed"});
  Policy.startCheck(page,original);
  older.outcome = "completed";
  add({host:"sub.media.test"});
  add({type:"script"});
  add({method:"POST"});
  add({kind:"canvas"});
  assert.equal(check(page).latest,undefined);
  const failed = add({outcome:"failed"});
  const second = add({outcome:"cached"});
  const restored = check(structuredClone(page));
  assert.deepEqual(restored.during,[failed,second]);
  assert.match(restored.note,/cache/i);
  assert.equal(restored.latest.id,second.id);
  assert.equal(restored.original.id,1);
  page.events.shift();
  assert.equal(check(page),null);
});

test("Undo targets one active edit and never undoes a later block for the same scope", () => {
  const {page, original, add} = setup();
  Policy.startCheck(page,original);
  const edit = {token:page.check.token, pageId:page.pageId};
  assert.throws(() => Policy.undoScope(page,{...edit,pageId:"old"}));
  const block = Policy.undoScope(page,edit);
  const failed = add({outcome:"failed"});
  assert.match(check(page).note,/failed request may still have reached/);
  Policy.endCheck(page,block);
  page.blocks = [];
  assert.equal(check(page).latest,undefined);
  assert.deepEqual(check(page).during,[failed]);
  const after = add();
  assert.deepEqual(check(page).after,[after]);
  assert.match(check(page).note,/unknown/);
  assert.throws(() => Policy.undoScope(page,edit));
  Policy.startCheck(page,after);
  page.blocks = [block];
  assert.throws(() => Policy.undoScope(page,edit));
  assert.equal(check(page).latest,undefined);
});

test("timing or a matching failure cannot establish cancellation or non-delivery", () => {
  const {page, original, add} = setup();
  Policy.startCheck(page,original);
  add({outcome:"failed",responseStage:true});
  assert.match(check(page).note,/Cause unknown/);
  add({outcome:"cancelled",action:"block",reason:"site"});
  assert.doesNotMatch(check(page,false).note,/tab block/);
  add({outcome:"cancelled",action:"block",reason:"tab"});
  assert.match(check(page,false).note,/Firefox reported cancellation.*unknown/);
  add();
  assert.match(check(page).note,/before relying/);
  for (const flag of ["ruleWarning","settingsWarning","blocksWarning","storageWarning"]) {
    assert.match(check({...page,[flag]:true}).note,/Coverage/);
  }
  assert.match(check({...page,access:false}).note,/Coverage/);
});

test("an unrelated block cannot replace the selected rule during a check", () => {
  const {page, original} = setup();
  Policy.startCheck(page,original);
  const [block] = page.blocks;
  const parent = {...block,site:"test"};
  Policy.endCheck(page,parent);
  assert(!page.check.undo);
  page.blocks = [parent];
  assert.equal(check(page),null);
  Policy.endCheck(page,block);
  assert.match(check(page).note,/Another tab block/);
  assert.doesNotMatch(check(page,false).note,/Another tab block/);
});

test("the per-page cursor contains no URL and never changes signed activity", () => {
  for (const engine of [ChromeEngine,Engine]) {
    const page = engine.page("shop.test");
    const row = engine.begin(page,{url:"https://media.test/path?address=secret",type:"image",
      method:"GET",requestId:"opaque"}, "standard");
    const before = engine.snapshot(page,"standard");
    Policy.startCheck(page,row);
    assert.deepEqual(Object.keys(page.check).sort(),["from","source","token"]);
    assert.deepEqual(engine.snapshot(page,"standard"),before);
    Policy.endCheck(page, Policy.blockScope(page.site,row));
    assert.deepEqual(engine.snapshot(page,"standard"),before);
    assert.doesNotMatch(JSON.stringify(page.check),/path|media|secret/);
  }
});

test("a guided image selection belongs to one page and activity and cannot replace another check", () => {
  const {page,original,add} = setup();
  page.blocks = [];
  const target = {pageId:page.pageId,site:page.site,eventId:original.id};
  assert.equal(Policy.guidedImage(page,target),original);
  for (const patch of [{pageId:"new"}, {site:"other.test"}, {eventId:100}]) {
    assert.equal(Policy.guidedImage(page,{...target,...patch}),null);
  }
  for (const patch of [{method:"POST"},{type:"script"},{kind:"canvas"},{type:"main_frame"}]) {
    assert.equal(Policy.guidedImage(page,{...target,eventId:add(patch).id}),null);
  }
  Policy.startCheck(page,original);
  assert.equal(Policy.guidedImage(page,target),null);
  delete page.check;
  page.events.shift();
  assert.equal(Policy.guidedImage(page,target),null);
});

test("eviction of unrelated activity does not discard the selected current image", () => {
  const {page,add} = setup();
  const selected = add();
  const newer = {...page,events:[selected, {...selected,id:3}]};
  assert(PopupInsights.pickerCurrent(page,newer,selected.id));
  assert(!PopupInsights.pickerCurrent(page,newer,1));
  assert(!PopupInsights.pickerCurrent(page,{...newer,pageId:"changed"},selected.id));
  assert(!PopupInsights.pickerCurrent(page,{...newer,events:[]},selected.id));
});
