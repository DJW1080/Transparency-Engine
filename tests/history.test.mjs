import assert from "node:assert/strict";
import test from "node:test";
import "../extension/receipts.js";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/history.js";

// Node lacks IndexedDB. Use the real signing, verification and retention logic
// with a serial object store supporting only the calls used by the two DBs.
async function setup(t) {
  const snapshots = new Map(), keys = new Map();
  let serial = 0;
  const db = {
    close() {},
    transaction(name) {
      const rows = name === "keys" ? keys : snapshots;
      const read = fn => {
        const req = {};
        queueMicrotask(() => {
          req.result = structuredClone(fn());
          req.onsuccess();
          tx.oncomplete();
        });
        return req;
      };
      const tx = {
        objectStore: () => ({
          get: key => read(() => rows.get(key)),
          getAll: () => read(() => [...rows.values()]),
          delete: key => rows.delete(key),
          add(value, key) {
            if (!key) {
              key = ++serial;
              value = {...value, id:key};
            }
            assert(!rows.has(key));
            rows.set(key, structuredClone(value));
            return {result:key};
          }
        })
      };
      return tx;
    }
  };
  globalThis.indexedDB = {
    open() {
      const request = {result:db};
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  t.after(() => { delete globalThis.indexedDB; });
  return snapshots;
}

const sample = (site, changes) => Receipts.create({site, events:[], ...changes});

test("history retains signed mixed-destination snapshots and their coverage warnings", async t => {
  await setup(t);
  const row = {kind:"request", method:"GET", type:"image", time:"2025-02-02T00:00:00.000Z", outcome:"failed"};
  const receipt = await sample("shop.test", {fullHostAccess:false, partial:false, events:[
    {...row,host:"one.test"}, {...row,host:"oops..test"}
  ]});
  const id = await SnapshotHistory.save(receipt, 1);
  const [entry] = await SnapshotHistory.list();
  assert.match(entry.gaps, /coverage/i);
  assert.match(entry.gaps, /hostname/i);
  assert.deepEqual(await SnapshotHistory.read(id), receipt);
});

test("only the live extension handoff offers a save, never a file or a saved JSON handoff", () => {
  for (const protocol of ["moz-extension:", "chrome-extension:"]) {
    assert(SnapshotHistory.live(protocol, "#live-3648149e-cb65-4d16-acb4-e13eed8bc4ba"));
    for (const hash of ["", "#history", "#live-", "#3648149e-cb65-4d16-acb4-e13eed8bc4ba"]) {
      assert.equal(SnapshotHistory.live(protocol, hash), false);
    }
  }
  for (const protocol of ["file:", "https:"]) {
    assert.equal(SnapshotHistory.live(protocol, "#live-3648149e-cb65-4d16-acb4-e13eed8bc4ba"), false);
  }
});

test("saves append distinct verified snapshots without rewriting earlier entries", async t => {
  const rows = await setup(t);
  const a = await sample("a.test");
  const b = await sample("b.test", {partial:true, dropped:3});
  const id = await SnapshotHistory.save(a, 1);
  assert.equal(id, 1);
  const original = structuredClone(rows.get(1));
  assert.equal(await SnapshotHistory.save(b, 30), 2);
  await assert.rejects(SnapshotHistory.save(a, 7), /already/);
  assert.deepEqual(rows.get(1), original);
  const list = await SnapshotHistory.list();
  assert.deepEqual(list.map(r => r.site), ["b.test", "a.test"]);
  assert.match(list[0].gaps, /3/);
  assert.equal(list[1].gaps, "");
  assert.deepEqual(await SnapshotHistory.read(list[1].id), a);
});

test("retention expires individual entries and stale deletions spare new saves", async t => {
  const rows = await setup(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const bad of [0, 2, 31, Infinity, "7"]) {
    await assert.rejects(SnapshotHistory.save(await sample("invalid.test"), bad), /retention/);
  }
  assert.equal(rows.size, 0);
  await SnapshotHistory.save(await sample("a.test"), 1);
  await SnapshotHistory.save(await sample("b.test"), 7);
  const first = await SnapshotHistory.list();
  now += 86400000;
  await assert.rejects(SnapshotHistory.read(1), /expired/);
  assert.deepEqual([...rows.keys()], [2]);
  await SnapshotHistory.save(await sample("c.test"), 30);
  await SnapshotHistory.remove(first.map(r => r.id));
  assert.deepEqual((await SnapshotHistory.list()).map(r => r.id), [3]);
  now += 30 * 86400000;
  assert.deepEqual(await SnapshotHistory.list(), []);
  assert.equal(rows.size, 0);
});

test("an altered receipt cannot be saved, named as valid or reopened", async t => {
  const rows = await setup(t);
  const receipt = await sample("a.test");
  await SnapshotHistory.save(receipt, 1);
  const changed = rows.get(1).receipt;
  changed.snapshot.site = "forged.test";
  await assert.rejects(SnapshotHistory.save(changed, 1));
  await assert.rejects(SnapshotHistory.read(1));
  const [item] = await SnapshotHistory.list();
  assert.equal(item.site, undefined);
  assert.equal(item.id, 1);
  await SnapshotHistory.remove([1]);
  assert.equal(rows.size, 0);
});

test("the capacity limit refuses a save and preserves all prior snapshots", async t => {
  const rows = await setup(t);
  for (let i = 0; i < 30; i++) await SnapshotHistory.save(await sample(i + ".test"), 1);
  await assert.rejects(SnapshotHistory.save(await sample("last.test"), 1), /full/);
  assert.equal(rows.size, 30);
  assert.equal((await SnapshotHistory.read(1)).snapshot.site, "0.test");
});
