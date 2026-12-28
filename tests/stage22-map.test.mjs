import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";
import "../extension/map-model.js";

const {build, route} = MapModel;
const state = events => ({site:"shop.test", pageId:"page-one", access:true, events});
const image = (id, overrides) => ({
  id, kind:"request", host:"media.test", method:"GET", type:"image",
  time:"2026-12-26T01:00:00Z", outcome:"completed", chain:id, hop:1, ...overrides
});
const canvas = (id, count) => ({id, kind:"canvas", host:"report.test", api:"toBlob", count});

test("the live map keeps first-seen order and original rows, separate from drawing calls", () => {
  const events = Object.freeze([
    image(6, {host:"MEDIA.TEST."}), canvas(7, 5), image(9, {host:"a.test"}),
    image(10, {outcome:"pending"}), canvas(11, 2), image(12, {host:"sub.media.test"})
  ].map(Object.freeze));
  const model = build({...state(events), access:false});
  assert.deepEqual(model, {
    site:"shop.test", pageId:"page-one", access:false, reads:7,
    reports:[events[1], events[4]], requests:[events[0], events[2], events[3], events[5]],
    groups:[
      {host:"media.test", requests:[events[0], events[3]]},
      {host:"a.test", requests:[events[2]]},
      {host:"sub.media.test", requests:[events[5]]}
    ]
  });
  assert.equal(model.groups[0].requests[1], events[3]);
  assert.equal(model.requests[2], events[3]);
  assert.equal(model.reports[0], events[1]);
  assert.equal(model.requests[2].outcome, "pending");
  assert.deepEqual(build(state([])).groups, []);
  assert.deepEqual(build(state([canvas(1, 4)])).groups, []);
});

test("invalid evidence cannot produce a misleading partial map", () => {
  for (const input of [null, {}, {...state([]), pageId:null}, {...state([]), site:""},
    state([image(1), null]), state([image(1), canvas(1, 4)]), state([image(4), image(2)]),
    state([image(0)]), state([image(1.5)]), state([canvas(1, -1)]), state([canvas(1, 10001)]),
    state([{...canvas(1, 1), host:"report.test/private"}]),
    state([image(1), image(2, {host:"name@media.test"})]), state([image(1, {host:"media.test/private"})]),
    state([image(1, {outcome:"probably delivered"})]), state(Array.from({length:201}, (_,i) => image(i+1)))]) {
    assert.equal(build(input), null);
  }
});

test("redirect paths require observed neighbours in this snapshot, even on the same host", () => {
  const a = image(1, {outcome:"redirected"});
  const b = image(4, {chain:1, hop:2, outcome:"redirected"});
  const c = image(5, {chain:1, hop:3, outcome:"failed"});
  const rows = [a, image(2), canvas(3, 1), b, c];
  for (const picked of [a,b,c]) assert.deepEqual(route(rows, picked), [a,b,c]);
  assert.deepEqual(route(rows, rows[1]), []);
  assert.deepEqual(route(rows, rows[2]), []);
  assert.deepEqual(route(rows, {...a}), []); // stale selection after a navigation
  assert.deepEqual(route([a,c], c), []);
  assert.deepEqual(route([b,c], b), [b,c]); // first hop evicted
  for (const changes of [{hop:1}, {hop:2.5}, {hop:3}, {id:1}, {chain:9}, {type:"main_frame"}]) {
    assert.deepEqual(route([a, {...b, ...changes}], a), []);
  }
  for (const outcome of ["failed","completed","cancelled","cached","unconfirmed","pending"]) {
    assert.deepEqual(route([{...a, outcome}, b], b), []);
  }
  assert.deepEqual(route([a,b,{...c, hop:2}], b), []);
});

for (const [label, engine] of [["Firefox", Engine], ["The shared Chrome and Edge engine", ChromeEngine]]) {
  test(label + " keeps cached redirects and does not turn unconfirmed requests into delivery", () => {
    const page = engine.page("shop.test");
    const snapshot = () => build({...engine.snapshot(page, "standard"), pageId:page.pageId, access:true});
    const source = {requestId:"internal", url:"https://start.test/private", type:"image", method:"GET"};
    const destination = {...source, url:"https://end.test/private"};
    engine.begin(page, source, "standard");
    assert(engine.finish(page, {...source, statusCode:302, fromCache:true}, "redirect"));
    engine.canvas(page, "frame.test", "toBlob", 3);
    engine.begin(page, destination, "standard");
    const first = snapshot();
    assert.deepEqual(first.requests.map(e => [e.host,e.outcome]), [
      ["start.test","redirected"], ["end.test","unconfirmed"]
    ]);
    assert.equal(first.requests[0].fromCache, true);
    assert.equal(first.reads, 3);
    assert.deepEqual(route(first.requests, first.requests[0]), first.requests);
    assert(engine.finish(page, {...destination, fromCache:true, statusCode:200}, "complete"));
    const next = snapshot();
    assert.deepEqual(next.requests.map(e => e.outcome), ["redirected","cached"]);
    assert.equal(next.requests[1], route(next.requests, next.requests[1])[1]);
    assert.deepEqual(route(next.requests, first.requests[0]), []);
    assert.doesNotMatch(JSON.stringify(next), /private|internal|_pending|_request/);
  });

  test(label + " removes evicted destinations and preserves retained activity IDs", () => {
    const page = engine.page("shop.test");
    const source = {requestId:"internal", url:"https://start.test/", type:"image", method:"GET"};
    engine.begin(page, source, "standard");
    assert(engine.finish(page, {...source, statusCode:307}, "redirect"));
    engine.begin(page, {...source, url:"https://end.test/"}, "standard");
    for (let i=0; i<199; i++) engine.canvas(page, "frame.test", "toBlob", 2);
    const model = build({...engine.snapshot(page, "standard"), pageId:page.pageId, access:true});
    assert.equal(page.dropped, 1);
    assert.deepEqual(model.groups.map(g => g.host), ["end.test"]);
    assert.equal(model.requests[0].id, 2);
    assert.equal(model.reads, 398);
    assert.deepEqual(route(model.requests, model.requests[0]), []);
  });
}
