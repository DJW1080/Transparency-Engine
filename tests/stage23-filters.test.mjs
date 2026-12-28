import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/map-model.js";

const events = [
  ["Shop.test.", "completed"], ["media.shop.test", "failed"],
  ["www.youtube.com", "redirected"], ["www.youtube.com", "completed"],
  ["media.shop.test", "cancelled"], ["unknown.test", "unconfirmed"]
].map(([host, outcome], i) => Object.freeze({
  host, outcome, time:"2026-12-26T01:00:00Z", id:i + 1, kind:"request", type:"image", method:"GET",
  chain:i === 3 ? 3 : i + 1, hop:i === 3 ? 2 : 1
}));
const view = MapModel.build({pageId:"one", site:"shop.test", events});
const ids = (mode, text = "") => MapModel.filter(view, mode, text).map(g => g.requests.map(e => e.id));

test("map filters keep exact host semantics, outcome and original browser order", () => {
  assert.deepEqual(ids("other"), [[2,5],[3,4],[6]]);
  assert.deepEqual(ids("failed"), [[2,5]]);
  assert.deepEqual(ids("redirect"), [[3]]);
  assert.deepEqual(ids("all"," MeDiA."), [[2,5]]);
  assert.deepEqual(ids("other","shop.test"), [[2,5]]);
  assert.deepEqual(ids("other","unknown"), [[6]]);
  assert.equal(MapModel.filter(view, "all", ""), view.groups);
  assert.deepEqual(ids("all"), [[1],[2,5],[3,4],[6]]);
});

test("only possible company names are searchable and a filtered hop still has its neighbours", () => {
  assert.deepEqual(ids("all","GOOgLE"), [[3,4]]);
  assert.deepEqual(ids("failed","Google"), []);
  assert.deepEqual(ids("all","Company unknown"), []);
  const [result] = MapModel.filter(view, "redirect", "google");
  assert.equal(result.requests[0], events[2]);
  assert.deepEqual(MapModel.route(view.requests, result.requests[0]), [events[2],events[3]]);
});
