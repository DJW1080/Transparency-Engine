import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/investigation.js";
import "../extension/engine.js";
import "../extension/navigation.js";

const source = readFileSync(new URL("../extension/automatic.js", import.meta.url), "utf8");
const wait = () => new Promise(resolve => setImmediate(resolve));
const enabled = {days:7, revision:"initial"};
const site = "shop.test";
const receipt = {time:new Date().toISOString(), kind:"request", method:"POST", host:"cdn.test",
  id:1, type:"xmlhttprequest", outcome:"completed"};

async function setup(pref = enabled) {
  const page = {site, instrumented:true, pageId:"page", documentId:"doc",
    autoEpoch:"initial", events:[receipt]};
  const pages = new Map([[1, page]]);
  const stats = {analyses:0, signed:0, saved:[], changed:0};
  const controls = {access:true, permissions:true, tab:{url:"https://shop.test/"}, document:true};
  const api = {
    storage:{local:{get:async () => {
      if (pref instanceof Error) throw pref;
      return pref === null ? {} : {automaticReportsV2:pref};
    }, set:async () => { if (controls.noWrite) throw Error(); }}},
    runtime:{sendMessage:async () => {}},
    tabs:{get:async () => controls.tab, sendMessage:async (id, message, target) => {
      assert.equal(id, 1);
      assert.equal(message.type, "checkDocument");
      assert.equal(target.documentId, "doc");
      assert.equal(target.frameId, 0);
      return controls.document;
    }},
    permissions:{contains:async () => controls.permissions}
  };
  const timers = new Map();
  let clock = Date.parse(receipt.time), seq = 0;
  const context = {
    Policy, crypto, Date:class extends Date { static now() { return clock; } },
    setTimeout(fn, delay) { timers.set(++seq, {when:clock + delay, fn}); return seq; },
    clearTimeout(id) { timers.delete(id); },
    Investigation:{...Investigation, analyse(snap) { stats.analyses++; return Investigation.analyse(snap); }},
    Receipts:{create:async snapshot => {
      stats.signed++;
      if (controls.signing) await controls.signing;
      return {snapshot};
    }},
    SnapshotHistory:{onChange:listener => { controls.notify = listener; },
      automaticPages:async () => controls.removed ? new Map() : new Map([["page",clock+86400000]]),
      save:async (record, days, {valid,pageId,parentPage}) => {
      if (controls.failure) throw Error(controls.failure);
      if (valid()) stats.saved.push({days, pageId, record, ...(parentPage && {parentPage})});
    }}
  };
  runInNewContext(source, context);
  const snapshot = p => ({site:p.site, events:p.events.slice(),
    ...(p.interactions?.length && auto.interactionsAvailable(p) ? {interactions:p.interactions.slice()} : {})});
  const auto = context.AutoReview.create({api, pages, snapshot, allowed:() => controls.access,
    changed:() => { stats.changed++; }});
  await auto.ready;
  async function tick(ms) {
    clock += ms;
    for (const [key, job] of timers) {
      if (job.when > clock) continue;
      timers.delete(key);
      job.fn();
    }
    await wait();
  }
  const batch = () => auto.batch(1, page);
  const view = () => auto.view(page, snapshot(page));
  const mark = (kind = "click") => {
    const sender = {url:controls.tab.url, documentId:page.documentId, frameId:0};
    assert(auto.interaction(page, {kind,started:clock}, sender));
    return {kind, time:new Date(clock).toISOString()};
  };
  const request = () => page.events.push({...receipt, host:site, method:"GET", id:page.events.at(-1).id + 1,
    time:new Date(clock).toISOString()});
  return {page, pages, stats, controls, timers, auto, tick, batch, view, mark, request};
}

test("memory-only review runs without an open map and never signs, schedules or persists findings", async () => {
  const {batch,stats,view,page,timers,tick} = await setup(null);
  batch();
  assert.equal(stats.analyses, 1);
  assert.equal(view().findings[0].kind, "write");
  assert.equal(view().status, "off");
  assert.equal(stats.analyses, 1);
  assert.equal(timers.size, 0);
  await tick(15000);
  assert.equal(stats.signed, 0);
  assert.equal("investigation" in page, false);
});

test("opted-in page saves after two quiet seconds and never duplicates for unmarked activity", async () => {
  const {batch,view,stats,tick,page} = await setup();
  batch();
  await tick(1999);
  batch();
  await tick(1999);
  assert.equal(stats.signed, 0);
  assert.equal(view().status, "pending");
  await tick(1);
  assert.equal(view().status, "saved");
  page.events.push({...receipt,id:2,host:"later.test"});
  batch();
  await tick(3000);
  assert.equal(view().total, 2);
  assert.equal(stats.signed, 1);
  assert.equal(stats.saved.length, 1);
  assert.equal(stats.saved[0].record.snapshot.investigation.total, 1);
  assert.equal(stats.saved[0].record.snapshot.events.length, 1);
  assert.equal(stats.saved[0].pageId, "page");
  assert.equal(stats.saved[0].days, 7);
});

async function savedPage() {
  const x = await setup();
  x.batch();
  await x.tick(2000);
  assert.equal(x.view().status, "saved");
  assert.equal(x.view().awaitingAction, true);
  assert.equal(x.stats.saved.length, 1);
  return x;
}

test("a delayed interaction and request add one signed supplement under a second stable key", async () => {
  const x = await savedPage();
  x.mark();
  x.batch();
  await x.tick(5001);
  x.request(); // Outside the first marker's window.
  x.batch();
  await x.tick(2000);
  assert.equal(x.stats.signed, 1);
  assert.equal(x.view().awaitingAction, true);
  const marker = x.mark("submit");
  await x.tick(1);
  x.request();
  x.batch();
  assert.equal(x.view().status, "pending");
  await x.tick(1999);
  assert.equal(x.stats.signed, 1);
  await x.tick(1);
  assert.equal(x.view().status, "saved");
  assert.equal(x.view().awaitingAction, false);
  x.mark();
  x.request();
  x.batch();
  await x.tick(12000);
  assert.deepEqual(x.stats.saved.map(s => [s.pageId,s.days]), [["page",7],["page-action",7]]);
  assert.equal(x.stats.saved[1].parentPage, "page");
  assert.equal(x.stats.signed, 2);
  assert.equal(x.stats.saved[0].record.snapshot.interactions, undefined);
  assert.deepEqual(x.stats.saved[1].record.snapshot.interactions, [marker]);
  assert.deepEqual(Investigation.stories(x.stats.saved[1].record.snapshot)[0].requests.map(r => r.id), [3]);
  assert.equal(x.timers.size, 0);
});

test("the original signed action locks out any second save on that document", async () => {
  const x = await setup();
  await x.tick(10);
  const marker = x.mark();
  x.request();
  x.batch();
  await x.tick(2000);
  assert.equal(x.view().awaitingAction, false);
  x.mark("submit");
  x.request();
  x.batch();
  await x.tick(12000);
  assert.equal(x.stats.signed, 1);
  assert.deepEqual(x.stats.saved.map(s => s.pageId), ["page"]);
  assert.deepEqual(x.stats.saved[0].record.snapshot.interactions, [marker]);
});

test("memory-only mode and a new consent revision cannot backfill an action from the previous page", async () => {
  const x = await setup(null);
  delete x.page.autoEpoch;
  x.mark();
  x.request();
  x.batch();
  await x.tick(2500);
  assert.equal(x.stats.signed, 0);
  await x.auto.configure({days:7,revision:""});
  x.batch();
  await x.tick(2500);
  assert.equal(x.view().status, "next");
  assert.equal(x.stats.signed, 0);

  const y = await savedPage();
  await y.auto.configure({days:0,revision:"initial"});
  await y.auto.configure({days:7,revision:y.view().revision});
  y.mark();
  y.request();
  y.batch();
  await y.tick(2500);
  assert.equal(y.view().status, "next");
  assert.deepEqual(y.stats.saved.map(s => s.pageId), ["page"]);
});

test("clear and opt-out cancel both pending and mid-signature supplements without deleting the first save", async () => {
  for (const cancel of [x => x.auto.discard(x.page), x => x.auto.configure({days:0,revision:"initial"})]) {
    for (const signing of [false, true]) {
      const x = await savedPage();
      x.mark();
      x.request();
      x.batch();
      assert.equal(x.view().status, "pending");
      const gate = Promise.withResolvers();
      x.controls.signing = gate.promise;
      if (signing) await x.tick(2000);
      assert.equal(x.stats.signed, signing ? 2 : 1);
      await cancel(x);
      gate.resolve();
      await x.tick(2500);
      x.batch();
      await x.tick(2500);
      assert.deepEqual(x.stats.saved.map(s => s.pageId), ["page"]);
      assert.equal(x.timers.size, 0);
    }
  }
});

test("loss of the supporting action before signing defers a supplement until another observed request", async () => {
  const x = await savedPage();
  x.mark();
  x.request();
  x.batch();
  assert.equal(x.view().status, "pending");
  // Every new marker is later than the request. All eight slots turn over.
  for (let i=0; i<8; i++) {
    await x.tick(250);
    x.mark();
    x.batch();
  }
  await x.tick(2000);
  assert.equal(x.stats.signed, 1);
  assert.equal(x.view().awaitingAction, true);
  x.request();
  x.batch();
  await x.tick(2000);
  assert.deepEqual(x.stats.saved.map(s => s.pageId), ["page","page-action"]);
});

test("a request evicted during document verification cannot leave a supplement containing only an unrelated finding", async () => {
  const x = await savedPage();
  x.mark();
  x.request();
  x.batch();
  const gate = Promise.withResolvers();
  x.controls.document = gate.promise;
  await x.tick(2000);
  // A burst advances the timeline before the next storage batch. The
  // retained entry is a POST outside the interval of the original click.
  x.page.events = [{...receipt,id:203,time:new Date(Date.parse(receipt.time) + 9000).toISOString()}];
  gate.resolve(true);
  await wait();
  assert.equal(x.stats.signed, 1);
  assert.equal(x.timers.size, 0);
  assert.equal(x.view().awaitingAction, true);
  assert.deepEqual(x.stats.saved.map(s => s.pageId), ["page"]);
});

test("constant activity cannot defer the first save past the twelve second window", async () => {
  const {batch,tick,stats} = await setup();
  for (let i = 0; i < 12; i++) {
    assert.equal(stats.signed, 0);
    batch();
    await tick(1000);
  }
  assert.equal(stats.saved.length, 1);
});

test("no signing for a quiet, unconfirmed, pre-consent, private, replaced or restricted page", async () => {
  for (const mutate of [
    x => { x.page.events = []; },
    x => { x.page.instrumented = false; },
    x => { delete x.page.autoEpoch; },
    x => { x.page.autoEpoch = "older-consent"; },
    x => { x.controls.tab.incognito = true; },
    x => { x.controls.tab.url = "https://other.test/"; },
    x => { x.controls.document = false; },
    x => { x.controls.access = false; },
    x => { x.controls.permissions = false; },
    x => { x.pages.set(1, {...x.page}); },
    x => { x.auto.discard(x.page); }
  ]) {
    const x = await setup();
    x.batch();
    mutate(x);
    await x.tick(2000);
    assert.equal(x.stats.signed, 0, mutate.toString());
    assert.equal(x.timers.size, 0);
  }
});

test("clear, close, document change, permission loss and opting out invalidate ongoing signing", async () => {
  for (const cancel of [
    x => x.auto.discard(x.page),
    x => x.pages.delete(1),
    x => { x.controls.document = false; },
    x => { x.controls.permissions = false; },
    x => x.auto.configure({days:0, revision:"initial"}),
    x => x.auto.configure({days:30, revision:"initial"})
  ]) {
    const x = await setup();
    let release;
    x.controls.signing = new Promise(resolve => { release = resolve; });
    x.batch();
    await x.tick(2000);
    assert.equal(x.stats.signed, 1);
    await cancel(x);
    release();
    await wait();
    assert.equal(x.stats.saved.length, 0, cancel.toString());
  }
});

test("unreadable settings, failed preferences and full history keep review available", async () => {
  for (const pref of [new Error(), {days:7}, {revision:"initial", days:"7"}]) {
    const x = await setup(pref);
    x.batch();
    assert.equal(x.view().status, "unavailable");
    assert.equal(x.view().total, 1);
    assert.equal(x.timers.size, 0);
  }
  const x = await setup();
  x.batch();
  x.controls.noWrite = true;
  await assert.rejects(x.auto.configure({revision:"initial",days:0}), /storage/);
  assert.equal(x.view().status, "unavailable");
  assert.equal(x.timers.size, 0);
  assert.equal(x.auto.epoch(), null);
  for (const [error, status] of [["History is full.", "full"], ["disk", "failed"]]) {
    const y = await setup();
    y.controls.failure = error;
    y.batch();
    await y.tick(2100);
    assert.equal(y.view().status, status);
    y.batch();
    await y.tick(2100);
    assert.equal(y.stats.signed, 1);
    assert.equal(y.stats.saved.length, 0);
  }
});

test("redirects crossing the consent boundary stay visible without becoming eligible for auto-save", () => {
  for (const [first, last, expected] of [[null,"a",undefined], ["a","b",undefined], ["a","a","a"], ["a",null,undefined]]) {
    const nav = TabNavigation.create(Engine);
    const start = {tabId:1, type:"main_frame", method:"GET", requestId:"hop", url:"https://first.test/"};
    nav.start(start, "first.test", "standard", false, first);
    assert(nav.observe({...start,statusCode:302}, "redirect"));
    nav.start({...start,url:"https://shop.test/"}, site, "standard", false, last);
    const page = nav.take(1, site);
    assert.equal(page.events.length, 2);
    assert.equal(page.autoEpoch, expected);
    assert.equal(Investigation.analyse(Engine.snapshot(page,"standard")).findings[0].kind, "redirect");
  }
});

test("permission changes withdraw eligibility even for a navigation that has yet to commit", () => {
  const nav = TabNavigation.create(Engine);
  const request = {tabId:1, type:"main_frame", method:"GET", requestId:"navigation", url:"https://shop.test/"};
  nav.start(request, site, "standard", false, "initial");
  nav.markGap();
  const active = nav.take(1, site);
  assert.equal(active.partial, true);
  assert.equal(active.autoEpoch, undefined);
  assert.equal(active.events.length, 1);
});

test("a frozen document cannot leave the report indefinitely pending", async () => {
  const x = await setup();
  x.controls.document = new Promise(() => {});
  x.batch();
  await x.tick(2000);
  assert.equal(x.view().status, "pending");
  await x.tick(1500);
  assert.equal(x.view().status, "failed");
  assert.equal(x.stats.signed, 0);
  assert.equal(x.timers.size, 0);
});

for (const phase of ["waiting", "scheduled", "signing", "restored"]) {
  test("history removal cancels a follow-up when " + phase, async () => {
    const x = await savedPage();
    let release;
    if (phase === "scheduled" || phase === "signing") {
      x.mark();
      x.request();
      x.batch();
      if (phase === "signing") {
        x.controls.signing = new Promise(resolve => { release = resolve; });
        await x.tick(2000);
        assert.equal(x.stats.signed, 2);
      }
    }
    x.controls.removed = true;
    if (phase === "restored") await x.auto.reconcile();
    else x.controls.notify();
    await wait();
    release?.();
    await wait();
    assert.equal(x.view().status, "removed");
    assert.equal(x.view().awaitingAction, false);
    await x.tick(1000);
    x.mark();
    x.request();
    x.batch();
    await x.tick(12000);
    assert.equal(x.stats.saved.length, 1);
    assert.equal(x.view().status, "removed");
  });
}
