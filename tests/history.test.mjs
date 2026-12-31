import assert from "node:assert/strict";
import test from "node:test";
import "../extension/receipts.js";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/investigation.js";
import "../extension/compare.js";
import "../extension/destination-history.js";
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

const destination = "media.test";
const entry = (host = destination) => ({kind:"request", host, method:"GET", type:"image",
  time:"2025-02-02T00:00:00.000Z", outcome:"failed"});
const matching = () => sample("shop.test", {events:[entry(), {kind:"canvas"}, entry("other.test"), entry()]});

function automaticReport(id = 1) {
  const snapshot = {site:"shop.test", events:[{...entry(), id, method:"POST"}]};
  snapshot.investigation = {version:1, automatic:true, ...Investigation.analyse(snapshot)};
  return Receipts.create(snapshot);
}
const automaticPage = () => ({pageId:crypto.randomUUID(), valid:() => true});

test("automatic saves retain signed findings and expose only the label in verified history", async t => {
  const rows = await setup(t);
  const page = automaticPage();
  await SnapshotHistory.save(await sample("manual.test"), 30);
  const record = await automaticReport();
  const id = await SnapshotHistory.save(record, 7, page);
  const [automatic, manual] = await SnapshotHistory.list();
  assert.equal(automatic.id, id);
  assert.equal(automatic.automatic, true);
  assert.equal(manual.automatic, undefined);
  assert.equal(automatic.investigation, undefined);
  assert.equal(automatic.automaticPage, undefined);
  const saved = await SnapshotHistory.read(id);
  assert.deepEqual(saved, record);
  assert(!JSON.stringify(saved).includes(page.pageId));
  assert.equal(saved.snapshot.investigation.findings[0].host, destination);
  const result = await SnapshotHistory.findDestination(destination);
  assert.deepEqual([result.total, result.checked, result.rowCount], [2,2,1]);

  rows.get(id).receipt.snapshot.investigation.findings[0].host = "changed.test";
  await assert.rejects(SnapshotHistory.read(id));
  const [unverified] = await SnapshotHistory.list();
  assert.equal(unverified.automatic, undefined);
  assert.equal(unverified.site, undefined);
  assert.equal((await SnapshotHistory.validate(result)).current, false);
});

test("a page change or opt-out during signature verification cancels the automatic write", async t => {
  const rows = await setup(t);
  const record = await automaticReport();
  const page = automaticPage();
  let active = true;
  page.valid = () => active;
  duringVerification(t, () => { active = false; });
  await assert.rejects(SnapshotHistory.save(record, 7, page), SnapshotHistory.HistoryError);
  assert.equal(active, false);
  assert.equal(rows.size, 0);
});

test("automatic saves require a page ID, an explicit signed boolean marker and valid retention", async t => {
  const rows = await setup(t);
  const record = await automaticReport();
  await assert.rejects(SnapshotHistory.save(record, 7, {...automaticPage(), pageId:""}), SnapshotHistory.HistoryError);
  await assert.rejects(SnapshotHistory.save(await matching(), 7, automaticPage()), SnapshotHistory.HistoryError);
  for (const automatic of [false, "false", "true", 1]) {
    const {snapshot} = record;
    const changed = await Receipts.create({...snapshot, investigation:{...snapshot.investigation, automatic}});
    await assert.rejects(SnapshotHistory.save(changed, 7, automaticPage()), SnapshotHistory.HistoryError);
  }
  await assert.rejects(SnapshotHistory.save(record, 0, automaticPage()), /retention/);
  assert.equal(rows.size, 0);
});

test("concurrent saves for one page share one ID without overwriting or extending retention", async t => {
  const rows = await setup(t);
  const page = automaticPage();
  const first = await automaticReport(1), second = await automaticReport(2);
  let notifications = 0;
  t.after(SnapshotHistory.onChange(() => notifications++));
  const ids = await Promise.all([first, second].map(record => SnapshotHistory.save(record, 1, page)));
  assert.deepEqual(ids, [1,1]);
  const original = structuredClone(rows.get(1));
  assert.equal(await SnapshotHistory.save(await automaticReport(3), 30, page), 1);
  assert.deepEqual(rows.get(1), original);
  assert.equal(notifications, 1);
  await assert.rejects(SnapshotHistory.save(original.receipt, 7, automaticPage()), /already/);
  assert.equal(await SnapshotHistory.save(await automaticReport(4), 7, automaticPage()), 2);
  assert.equal(rows.size, 2);
});

test("manual and automatic saves share capacity and release expired reports without evicting other sites", async t => {
  const rows = await setup(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const page = automaticPage();
  const id = await SnapshotHistory.save(await automaticReport(), 1, page);
  for (let i = 1; i < 30; i++) await SnapshotHistory.save(await sample(i + ".test"), 7);
  const full = structuredClone(rows);
  const next = await automaticReport(2);
  assert.equal(await SnapshotHistory.save(next, 30, page), id);
  await assert.rejects(SnapshotHistory.save(next, 7, automaticPage()), /full/);
  await assert.rejects(SnapshotHistory.save(await sample("last.test"), 1), /full/);
  assert.deepEqual(rows, full);
  now += 86400000;
  assert.equal(await SnapshotHistory.save(next, 7, automaticPage()), 31);
  assert.equal(rows.size, 30);
  assert.equal(rows.has(id), false);
  assert.deepEqual(rows.get(2), full.get(2));
});

// Interleave a change with real signature verification, after the detached
// read. No sleeps or assumptions about how long the browser takes.
function duringVerification(t, change) {
  const verify = crypto.subtle.verify;
  t.mock.method(crypto.subtle, "verify", async function(...args) {
    await change();
    return verify.apply(this, args);
  }, {times:1});
}

test("follow-ups cannot retain a copied row past its original expiry", async t => {
  const rows = await setup(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const page = automaticPage();
  const follow = {...page, parentPage:page.pageId, pageId:page.pageId+"-action"};
  const id = await SnapshotHistory.save(await automaticReport(), 1, page);
  const expires = rows.get(id).expires;
  now += 300000;
  const next = await automaticReport(2);
  await assert.rejects(SnapshotHistory.save(next, 30, {...follow, parentPage:null}), {code:"parent-removed"});
  const signed = await SnapshotHistory.save(next, 30, follow);
  assert.equal(rows.get(signed).expires, expires);
  assert.deepEqual(await SnapshotHistory.automaticPages(), new Map([[page.pageId, expires], [follow.pageId, expires]]));
  now = expires;
  await assert.rejects(SnapshotHistory.save(await automaticReport(3), 30, follow), {code:"parent-removed"});
  assert.equal(rows.size, 0);
});

for (const when of ["before", "during"]) {
  test("removal " + when + " follow-up verification leaves history empty", async t => {
    const rows = await setup(t);
    const page = automaticPage();
    const id = await SnapshotHistory.save(await automaticReport(), 1, page);
    const next = await automaticReport(2);
    const remove = () => SnapshotHistory.remove([id]);
    if (when === "before") await remove();
    else duringVerification(t, remove);
    await assert.rejects(SnapshotHistory.save(next, 1, {...page,
      parentPage:page.pageId, pageId:page.pageId+"-action"}), {code:"parent-removed"});
    assert.equal(rows.size, 0);
  });
}

test("destination searches distinguish empty history, a single save and an unreadable store", async t => {
  await setup(t);
  const first = await SnapshotHistory.findDestination(destination);
  assert.deepEqual([first.total, first.expires], [0, null]);
  await SnapshotHistory.save(await matching(), 7);
  assert.equal((await SnapshotHistory.validate(first)).current, false);
  const result = await SnapshotHistory.findDestination(destination);
  assert.deepEqual([result.total, result.checked, result.rowCount], [1,1,2]);
  t.mock.method(indexedDB, "open", () => { throw new Error("Read failed"); });
  await assert.rejects(SnapshotHistory.findDestination(destination), /Read failed/);
  await assert.rejects(SnapshotHistory.validate(result), /Read failed/);
});

test("all 30 full receipts can be searched after a refused save", async t => {
  await setup(t);
  for (let i = 0; i < 30; i++) {
    await SnapshotHistory.save(await sample(i + ".test", {events:Array(200).fill(entry())}), 1);
  }
  await assert.rejects(SnapshotHistory.save(await matching(), 7), /full/);
  const verify = t.mock.method(crypto.subtle, "verify");
  const result = await SnapshotHistory.findDestination(destination);
  assert.deepEqual([result.total, result.checked, result.matchCount, result.rowCount], [30,30,30,6000]);
  assert.equal(verify.mock.callCount(), 30);
  assert.equal(result.groups.length, 30);
  const references = result.groups.flatMap(g => g.outcomes.failed);
  assert.equal(references.length, 6000);
  assert.equal(new Set(references.map(({id,row}) => id + "/" + row)).size, 6000);
  for (const group of result.groups) {
    assert.equal(group.outcomes.failed.length, 200);
    assert.deepEqual(group.observations.noStage, group.outcomes.failed);
  }
});

test("a filtered count reopens via the full signed match and rechecks its original position", async t => {
  await setup(t);
  const record = await sample("shop.test", {events:[
    {...entry(),method:"POST",sendStage:true}, {kind:"canvas"}, {...entry(),outcome:"cached"}
  ]});
  await SnapshotHistory.save(record, 7);
  const result = await SnapshotHistory.findDestination(destination);
  const [{id,row}] = result.groups[0].observations.cache;
  const match = result.sites[0].matches[0];
  assert.deepEqual({id,row}, {id:1,row:3});
  const open = positions => SnapshotHistory.readMatch(id, match.checkpoint, destination, positions, {result});
  await assert.rejects(open([row]), SnapshotHistory.HistoryError);
  const {entries, site} = await open(match.rows);
  assert.equal(site, "shop.test");
  assert.deepEqual(entries.map(e => e.row), [1,3]);
  assert.equal(DestinationHistory.inBucket(entries[0],"observations","cache"), false);
  assert.equal(DestinationHistory.inBucket(entries[1],"observations","cache"), true);
});

test("the earliest expiry includes nonmatches and unavailable saves, excluding expired rows", async t => {
  const rows = await setup(t);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  await SnapshotHistory.save(await matching(), 30);
  await SnapshotHistory.save(await sample("other.test"), 7);
  await SnapshotHistory.save(await sample("unavailable.test"), 1);
  rows.get(3).receipt.signature = "";
  const first = await SnapshotHistory.findDestination(destination);
  assert.equal(first.expires - now, 86400000);
  assert.deepEqual([first.total, first.unavailable], [3,1]);
  now += 86400000;
  assert.equal((await SnapshotHistory.validate(first)).current, false);
  const next = await SnapshotHistory.findDestination(destination);
  assert.equal(next.expires - now, 6 * 86400000);
  assert.deepEqual([next.total, next.checked, next.matchCount], [2,2,1]);
  assert.equal(rows.size, 2);
});

test("only eligible saves from the original search can form a pair", async t => {
  const rows = await setup(t);
  const site = "shop.test";
  const add = (id, receipt) => rows.set(id, {id, receipt, expires:Date.now()+86400000});
  add(7,await sample("other.test",{events:[entry()]}));
  add(9,await matching());
  add(12,structuredClone(rows.get(9).receipt));
  add(13,await sample(site,{events:[entry("sub.media.test")]}));
  add(14,structuredClone(rows.get(9).receipt));
  rows.get(14).receipt.signature = "";
  add(15,await sample(site));
  add(16,await sample(site,{events:[entry()]}));
  rows.get(16).receipt.snapshot.extra = undefined;
  const result = await SnapshotHistory.findDestination(destination);
  const choices = () => SnapshotHistory.destinationChoices(result,site);
  assert.deepEqual((await choices()).map(c => [c.id,c.rows]), [[15,[]],[13,[]],[12,[1,4]]]);
  const pairOf = (a,b) => SnapshotHistory.compareDestination(result,site,a,b);
  const a = await pairOf(12,13), b = await pairOf(13,12);
  assert.deepEqual([a.groups[0].kind,b.groups[0].kind],["onlyA","onlyB"]);
  assert.deepEqual(a.groups[0].a.outcomes.Failed,[{id:12,row:1},{id:12,row:4}]);
  assert.deepEqual(a.groups[0].a,b.groups[0].b);
  assert.doesNotMatch(JSON.stringify(a),/snapshot|signature|initiator|sub\.media|checkpoint/i);
  const reject = p => assert.rejects(p,SnapshotHistory.HistoryError);
  for (const [x,y] of [[12,12],[13,15],[9,12],[9,13],[7,12],[12,14],[16,13],["12",13]]) {
    await reject(pairOf(x,y));
  }
  for (const invalid of [structuredClone(result), await SnapshotHistory.recurring(), null]) {
    await reject(SnapshotHistory.destinationChoices(invalid,site));
    await reject(SnapshotHistory.compareDestination(invalid,site,12,13));
  }
  result.host = "other.test";
  await reject(choices());
  await reject(pairOf(12,13));
  result.host = destination;
  result.sites.push({site:"invented.test",matches:[]});
  await reject(SnapshotHistory.destinationChoices(result,"invented.test"));
  await reject(SnapshotHistory.compareDestination(result,"other.test",12,13));
  const match = result.sites.find(s => s.site === site).matches[0];
  match.rows[0] = 2;
  await reject(pairOf(12,13));
  match.rows[0] = 1;
  match.checkpoint = rows.get(13).receipt.checkpoint;
  await reject(pairOf(12,13));
  match.checkpoint = rows.get(12).receipt.checkpoint;
  const signature = rows.get(12).receipt.signature;
  rows.get(12).receipt.signature = "";
  await reject(pairOf(12,13));
  rows.get(12).receipt.signature = signature;
  rows.get(13).expires = Date.now();
  await reject(pairOf(12,13));
});

for (const operation of ["search", "detail", "choices", "pair"]) {
  for (const mutation of ["expiry", "deletion", "replacement", "nonmatch edit", "close"]) {
    test(operation + " discards late responses after " + mutation + " during verification", async t => {
      const rows = await setup(t);
      let now = Date.now();
      t.mock.method(Date, "now", () => now);
      const controller = new AbortController();
      const record = await matching();
      const replacement = await sample("changed.test");
      await SnapshotHistory.save(record, 7);
      await SnapshotHistory.save(await sample("shop.test"), 7);
      await SnapshotHistory.save(await sample("other.test"), 1);
      const result = await SnapshotHistory.findDestination(destination);
      duringVerification(t, async () => {
        if (mutation === "expiry") now += 86400000;
        if (mutation === "deletion") await SnapshotHistory.remove([1]);
        if (mutation === "replacement") rows.get(1).receipt = replacement;
        if (mutation === "nonmatch edit") rows.get(3).receipt.snapshot.site = "changed.test";
        if (mutation === "close") controller.abort();
      });
      const options = {signal:controller.signal};
      const start = {
        search:() => SnapshotHistory.findDestination(destination, options),
        detail:() => SnapshotHistory.readMatch(1, record.checkpoint, destination, [1,4], options),
        choices:() => SnapshotHistory.destinationChoices(result,"shop.test",options),
        pair:() => SnapshotHistory.compareDestination(result,"shop.test",1,2,options)
      };
      await assert.rejects(start[operation](), mutation === "close" ? {name:"AbortError"} : SnapshotHistory.HistoryError);
    });
  }
}

test("details recheck signed positions and supply only the selected receipt's full context", async t => {
  const rows = await setup(t);
  const record = await matching();
  await SnapshotHistory.save(record, 7);
  const result = await SnapshotHistory.findDestination(destination);
  const open = (positions, host = destination) => SnapshotHistory.readMatch(1, record.checkpoint, host, positions, {result});
  const {entries, allRequests} = await open([1,4]);
  assert.deepEqual(entries.map(e => e.row), [1,4]);
  assert.deepEqual(allRequests.map(e => e.row), [1,3,4]);
  for (const positions of [[], [1], [1,3], [4,1], [1,1], ["1",4], Array(2)]) {
    await assert.rejects(open(positions));
  }
  await assert.rejects(open([1,4], "other.test"));
  await assert.rejects(open([], "empty.test"));
  rows.get(1).receipt.signature = "";
  await assert.rejects(open([1,4]));
});

test("opening a match verifies the content even with an unchanged checkpoint and signature", async t => {
  const rows = await setup(t);
  const record = await matching();
  const id = await SnapshotHistory.save(record, 7);
  const result = await SnapshotHistory.findDestination(destination);
  rows.get(id).receipt.snapshot.events[0].method = "POST";
  await assert.rejects(SnapshotHistory.readMatch(id, record.checkpoint, destination, [1,4], {result}),
    ReceiptComparison.ComparisonError);
});

test("a checkpoint swapped before opening cannot supply rows even with identical positions", async t => {
  const rows = await setup(t);
  const record = await matching();
  await SnapshotHistory.save(record, 7);
  rows.get(1).receipt = await sample("new.test", {events:record.snapshot.events});
  await assert.rejects(SnapshotHistory.readMatch(1, record.checkpoint, destination, [1,4]), SnapshotHistory.HistoryError);
});

test("revalidation distinguishes an absent source from a change to the denominator", async t => {
  const rows = await setup(t);
  const record = await matching();
  const source = {id:await SnapshotHistory.save(record, 7), checkpoint:record.checkpoint};
  await SnapshotHistory.save(await sample("other.test"), 1);
  const result = await SnapshotHistory.findDestination(destination);
  assert.deepEqual(await SnapshotHistory.validate(result, source), {current:true, present:true});
  await SnapshotHistory.remove([2]);
  assert.deepEqual(await SnapshotHistory.validate(result, source), {current:false, present:true});
  await assert.rejects(SnapshotHistory.readMatch(1, source.checkpoint, destination, [1,4], {result}));
  rows.get(1).receipt = await sample("changed.test");
  assert.equal((await SnapshotHistory.validate(null, source)).present, false);
  await SnapshotHistory.remove([1]);
  assert.equal((await SnapshotHistory.validate(null, source)).present, false);
});

test("committed changes notify this inspector and another one without disclosing content", {timeout:3000}, async t => {
  await setup(t);
  const local = SnapshotHistory;
  const other = new BroadcastChannel("transparency-engine-history");
  t.after(() => other.close());
  let notifications = 0;
  const stop = local.onChange((...args) => {
    assert.equal(args.length, 0);
    notifications++;
  });
  t.after(stop);
  const received = Promise.withResolvers();
  other.onmessage = event => received.resolve(event.data);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const a = await matching();
  await local.save(a, 1);
  assert.equal(notifications, 1);
  assert.equal(await received.promise, null);
  await assert.rejects(local.save(a, 1));
  await local.remove([99]);
  assert.equal(notifications, 1);
  await local.save(await sample("other.test"), 7);
  await local.remove([2]);
  assert.equal(notifications, 3);
  now += 86400000;
  await local.list();
  assert.equal(notifications, 4);
  const changed = Promise.withResolvers();
  const unsubscribe = local.onChange(changed.resolve);
  t.after(unsubscribe);
  other.postMessage(null);
  await changed.promise;
  assert.equal(notifications, 5);
  stop();
  await local.save(a, 1);
  assert.equal(notifications, 5);
});

test("a malformed checkpoint cannot hide other saves or supply a valid source", async t => {
  const rows = await setup(t);
  await SnapshotHistory.save(await matching(), 1);
  await SnapshotHistory.save(await sample("other.test"), 7);
  rows.get(2).receipt.checkpoint = {invalid:true};
  const result = await SnapshotHistory.findDestination(destination);
  assert.deepEqual([result.total, result.unavailable, result.matchCount], [2,1,1]);
  assert.deepEqual(await SnapshotHistory.validate(result, {id:2, checkpoint:null}), {current:true, present:false});
});

test("a changed signature invalidates the previous checked count on return", async t => {
  const rows = await setup(t);
  const receipt = await matching();
  await SnapshotHistory.save(receipt, 1);
  const result = await SnapshotHistory.findDestination(destination);
  rows.get(1).receipt.signature = "0".repeat(128);
  assert.equal((await SnapshotHistory.validate(result)).current, false);
});

test("recurring results expire with the complete set, even a nonmatching save", async t => {
  await setup(t);
  const record = await matching();
  await SnapshotHistory.save(record, 7);
  await SnapshotHistory.save(await sample("second.test", {events:record.snapshot.events}), 7);
  await SnapshotHistory.save(await sample("unrelated.test"), 1);
  const result = await SnapshotHistory.recurring();
  assert(result.destinations.some(d => d.host === destination));
  assert.equal((await SnapshotHistory.validate(result)).current,true);
  t.mock.method(Date,"now",() => result.expires);
  assert.equal((await SnapshotHistory.validate(result)).current,false);
  await assert.rejects(SnapshotHistory.recurring({signal:AbortSignal.abort()}), /abort/i);
});

test("changing another saved payload without updating its signature withdraws overview, details and rows", async t => {
  const rows = await setup(t);
  const record = await matching();
  await SnapshotHistory.save(record, 7);
  await SnapshotHistory.save(await sample("second.test", {events:record.snapshot.events}), 7);
  await SnapshotHistory.save(await sample("third.test", {events:[entry("unrelated.test")]}), 7);
  const overview = await SnapshotHistory.recurring();
  const result = await SnapshotHistory.findDestination(destination);
  assert.equal(overview.checked,3);
  rows.get(3).receipt.snapshot.events[0].host = "altered.test";
  assert.equal((await SnapshotHistory.validate(overview)).current,false);
  assert.equal((await SnapshotHistory.validate(result)).current,false);
  await assert.rejects(SnapshotHistory.readMatch(1, record.checkpoint, destination, [1,4], {result}),
    SnapshotHistory.HistoryError);
  assert.equal((await SnapshotHistory.recurring()).checked,2);
});

test("a raw store edit that JSON hides must invalidate a count and a pending row", async t => {
  const rows = await setup(t);
  const original = await matching();
  await SnapshotHistory.save(original, 7);
  await SnapshotHistory.save(await sample("second.test", {events:[entry()]}), 1);
  const result = await SnapshotHistory.findDestination(destination);
  assert.equal(result.rowCount, 3);
  const record = rows.get(2).receipt;
  for (const change of [
    e => { e.responseStage = undefined; },
    e => { e.time = new Date(e.time); }
  ]) {
    const altered = structuredClone(record);
    change(altered.snapshot.events[0]);
    assert.equal(JSON.stringify(altered), JSON.stringify(record));
    rows.get(2).receipt = altered;
    assert.equal((await SnapshotHistory.validate(result)).current, false);
    await assert.rejects(SnapshotHistory.readMatch(1, original.checkpoint, destination, [1,4], {result}),
      SnapshotHistory.HistoryError);
    const fresh = await SnapshotHistory.findDestination(destination);
    assert.deepEqual([fresh.checked, fresh.unavailable, fresh.rowCount], [1,1,2]);
    rows.get(2).receipt = record;
    assert.equal((await SnapshotHistory.validate(fresh)).current, false);
  }
});

test("an unavailable nonmatch remains part of the checked set, including edits during comparison", async t => {
  const rows = await setup(t);
  const first = await matching();
  await SnapshotHistory.save(first,7);
  await SnapshotHistory.save(await sample("shop.test"),7);
  await SnapshotHistory.save(await sample("other.test"),7);
  const unrelated = rows.get(3).receipt.snapshot;
  unrelated.extra = undefined;
  const result = await SnapshotHistory.findDestination(destination);
  const compare = search => SnapshotHistory.compareDestination(search,"shop.test",1,2);
  assert.deepEqual([result.total,result.checked,result.unavailable],[3,2,1]);
  assert.equal((await compare(result)).groups[0].kind,"onlyA");
  unrelated.site = "changed.test";
  assert.equal((await SnapshotHistory.validate(result)).current,false);
  await assert.rejects(compare(result),SnapshotHistory.HistoryError);
  await assert.rejects(SnapshotHistory.destinationChoices(result,"shop.test"),SnapshotHistory.HistoryError);
  await assert.rejects(SnapshotHistory.readMatch(1,first.checkpoint,destination,[1,4],{result}),
    SnapshotHistory.HistoryError);
  const fresh = await SnapshotHistory.findDestination(destination);
  duringVerification(t,() => { unrelated.extra = NaN; });
  await assert.rejects(compare(fresh),SnapshotHistory.HistoryError);
});

test("non-JSON and oversized records cannot silently replace each other or supply evidence", async t => {
  const rows = await setup(t);
  await SnapshotHistory.save(await matching(),7);
  await SnapshotHistory.save(await sample("other.test"),1);
  const record = rows.get(2).receipt.snapshot;
  const cycle = {};
  cycle.self = cycle;
  for (const [before,after] of [
    [undefined,NaN], [new Date(1),new Date(2)], [[,1],[undefined,1]],
    [cycle,{self:undefined}], [new Uint8Array([1]),new Uint8Array([2])],
    [new Map([[1,2]]),new Map([[1,3]])], [new Set([1]),new Set([2])], [1n,2n],
    ["a".repeat(2_000_000),"a".repeat(1_999_999) + "b"]
  ]) {
    record.extra = before;
    const result = await SnapshotHistory.findDestination(destination);
    assert.deepEqual([result.checked,result.unavailable,result.rowCount],[1,1,2]);
    assert.equal((await SnapshotHistory.validate(result)).current,true);
    record.extra = after;
    assert.equal((await SnapshotHistory.validate(result)).current,false);
  }
});

test("two untrackable records cannot establish that a search is current", async t => {
  const rows = await setup(t);
  await SnapshotHistory.save(await matching(),7);
  await SnapshotHistory.save(await sample("other.test"),1);
  const result = await SnapshotHistory.findDestination(destination);
  for (const extra of [/unsupported/, "x".repeat(4_000_000)]) {
    rows.get(2).receipt.snapshot.extra = extra;
    assert.equal((await SnapshotHistory.validate(result)).current,false);
    await assert.rejects(SnapshotHistory.findDestination(destination),SnapshotHistory.HistoryError);
  }
});
