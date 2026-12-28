import test from "node:test";
import assert from "node:assert/strict";
import "../extension/popup-insights.js";

const request = {id:7, kind:"request", host:"media.test", type:"image", method:"GET",
  time:"2026-12-26T01:00:00Z", outcome:"completed"};
const canvas = {id:8, kind:"canvas", host:"shop.test", api:"toBlob", count:1, time:request.time};
const page = {tabId:3, site:"shop.test", pageId:"one", controlRevision:"initial",
  access:true, events:[request, canvas]};

// Exercise the common viewer with detached state replies, as sent by both workers.
function viewer(t) {
  const messages = [], details = [];
  let displayed = structuredClone(page), current = page;
  globalThis.document = {
    getElementById:() => ({append:message => messages.push(message)}),
    createElement:() => ({setAttribute(key, value) { this[key] = value; }})
  };
  t.after(() => { delete globalThis.document; });
  const review = PopupInsights.pageReview({
    command:async type => {
      assert.equal(type, "state");
      return typeof current === "function" ? current() : structuredClone(current);
    },
    show:() => review.close(),
    getState:() => displayed, setState:value => { displayed = value; },
    fail:assert.fail, detail:event => details.push(event)
  });
  return {review, messages, details, set:value => { current = value; }};
}

test("direct request and drawing details withdraw after document or access changes, eviction and Clear", async t => {
  const {review, messages, set} = viewer(t);
  for (const event of [request, canvas]) {
    for (const change of [{site:"another.test"}, {pageId:"two"}, {access:false},
      {events:page.events.filter(row => row.id !== event.id)}, {events:[]},
      {events:[{...event, host:"different.test"}]}, {events:[{...event, kind:"other"}]}]) {
      set(page);
      await review.watchDetail(event);
      assert.equal(messages.length, 0);
      set({...page, ...change});
      await review.check();
      const notice = messages.pop();
      assert.equal(notice.role, "status");
      assert.doesNotMatch(notice.textContent, /media|shop/);
    }
  }
});

test("new arrivals leave a completed detail alone and a pending request settles once", async t => {
  const {review, messages, details, set} = viewer(t);
  await review.watchDetail(request);
  set({...page, events:[...page.events, {...request, id:9}]});
  await review.check();
  assert.deepEqual(details, []);
  await review.watchDetail({...request, outcome:"unconfirmed"});
  await review.check();
  assert.deepEqual(messages, []);
  assert.deepEqual(details, [request]);
});

test("out-of-order replies cannot revive closed details or dismiss a later view", async t => {
  const {review, messages, details, set} = viewer(t);
  let release;
  set(() => new Promise(resolve => { release = resolve; }));
  const stale = review.watchDetail(request);
  set(page);
  await review.check();
  release({...page, pageId:"other"});
  await stale;
  set(() => new Promise(resolve => { release = resolve; }));
  const late = review.watchDetail({...request, outcome:"unconfirmed"});
  review.close();
  release(page);
  await late;
  assert.deepEqual(messages, []);
  assert.deepEqual(details, []);
});

test("Clear checks its scope again on confirmation, including after a missed notification", async t => {
  const {review, messages, set} = viewer(t);
  const cleared = [];
  for (const change of [{pageId:"two"}, {access:false}, {controlRevision:"other"}, {tabId:17}]) {
    set(page);
    const confirm = review.guardClear();
    set({...page, ...change});
    await confirm(scope => cleared.push(scope));
    assert.equal(messages.pop().role, "status");
    set(page);
    await confirm(scope => cleared.push(scope));
  }
  assert.deepEqual(cleared, []);
  const confirm = review.guardClear();
  set({...page, events:[...page.events, {...request, id:9}]});
  await confirm(scope => cleared.push(scope));
  assert.deepEqual(cleared, [{site:page.site, pageId:page.pageId, controlRevision:page.controlRevision}]);
});

test("read failures close the live view without disclosing browser errors", async t => {
  const {review, messages, set} = viewer(t);
  set(() => { throw Error("sensitive site"); });
  await review.watchDetail(request);
  assert.equal(messages[0].role, "status");
  assert.doesNotMatch(messages[0].textContent, /sensitive/);
});
