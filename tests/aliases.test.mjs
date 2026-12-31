import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/receipts.js";
import "../extension/alias-store.js";

// Use real Web Crypto and key cloning. The book and signing key have separate IDs.
function storage(t) {
  const data = new Map();
  const db = {
    close() {},
    transaction() {
      const tx = {
        objectStore: () => ({
          get(id) {
            const request = {};
            queueMicrotask(() => {
              request.result = structuredClone(data.get(id));
              request.onsuccess?.();
              tx.oncomplete();
            });
            return request;
          },
          put(value, id) { data.set(id, structuredClone(value)); },
          add(value, id) { data.set(id, structuredClone(value)); },
          delete(id) { data.delete(id); }
        })
      };
      return tx;
    }
  };
  globalThis.indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  t.after(() => { delete globalThis.indexedDB; });
  return data;
}

const address = "Unique+tag@relay.example";
const site = "shop.example";

test("a check alone stores nothing, and addresses never enter the book or its UI results", async t => {
  const vault = storage(t);
  assert.equal(await AliasBook.check(address), null);
  assert.equal(vault.size, 0);
  await AliasBook.save(" Shop.Example ", " " + address + " ");
  const [{ key, rows }] = vault.values();
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, "HMAC");
  await assert.rejects(crypto.subtle.exportKey("raw", key));
  const tag = rows[0].tag;
  assert.equal(tag.length, 64);
  assert.notEqual(tag, createHash("sha256").update(address).digest("hex"));
  const view = await AliasBook.list();
  assert.deepEqual(view.rows, [{ site, saved: AliasBook.today(), notes: [] }]);
  const match = await AliasBook.check("Unique+tag@RELAY.example");
  assert.equal(match.site, site);
  assert.equal(await AliasBook.check(address.toLowerCase()), null);
  assert.equal(await AliasBook.check("Unique@relay.example"), null);
  assert.ok(!JSON.stringify([...vault.values(), match, view]).includes("Unique"));
  assert.ok(!JSON.stringify({ match, view }).includes(tag));
});

test("explicit notes, single-note removal, mapping deletion and key rotation", async t => {
  const vault = storage(t);
  await AliasBook.save(site, address);
  const oldTag = [...vault.values()][0].rows[0].tag;
  const match = await AliasBook.check(address);
  await AliasBook.addNote(match, "mail.EXAMPLE", "2025-01-04");
  const view = await AliasBook.list();
  assert.deepEqual(view.rows[0].notes, [{ sender: "mail.example", date: "2025-01-04" }]);
  await AliasBook.remove(site, view.version, 0);
  const after = await AliasBook.list();
  assert.deepEqual(after.rows[0].notes, []);
  await AliasBook.remove(site, after.version);
  assert.equal(await AliasBook.check(address), null);
  const empty = await AliasBook.list();
  assert.match(empty.version, /^[0-9a-f-]{36}$/);
  assert.notEqual(empty.version, after.version);
  assert.deepEqual([...vault.values()], [{version:empty.version}]);
  await AliasBook.save(site, address);
  assert.notEqual([...vault.values()][0].rows[0].tag, oldTag);
  await AliasBook.save("two.example", "second@example.com");
  await AliasBook.clear((await AliasBook.list()).version);
  const cleared = await AliasBook.list();
  assert.match(cleared.version, /^[0-9a-f-]{36}$/);
  assert.notEqual(cleared.version, empty.version);
  assert.deepEqual([...vault.values()], [{version:cleared.version}]);
});

for (const removeLast of [false, true]) {
  test("a pending first registration cannot undo " + (removeLast ? "last removal" : "Clear all"), async t => {
    const vault = storage(t);
    const opened = Promise.withResolvers();
    const original = indexedDB.open;
    let count = 0;
    // Hold only the first writer after it has read the initially empty book.
    indexedDB.open = () => {
      if (++count !== 2) return original();
      const request = {};
      opened.resolve(() => {
        const resumed = original();
        resumed.onsuccess = () => {
          request.result = resumed.result;
          request.onsuccess();
        };
      });
      return request;
    };
    const first = AliasBook.save(site, address);
    const resume = await opened.promise;
    await AliasBook.save(site, address);
    const {version} = await AliasBook.list();
    if (removeLast) await AliasBook.remove(site, version);
    else await AliasBook.clear(version);
    resume();
    await assert.rejects(first, /changed/);
    const empty = await AliasBook.list();
    assert.deepEqual(empty.rows, []);
    assert.deepEqual([...vault.values()], [{version:empty.version}]);
    await AliasBook.save(site, address);
    assert.equal((await AliasBook.check(address)).site, site);
  });
}

test("a stale match or stale list cannot modify a replacement mapping", async t => {
  storage(t);
  await AliasBook.save(site, address);
  const old = await AliasBook.check(address);
  await AliasBook.clear(old.version);
  await AliasBook.save(site, "replacement@relay.example");
  await assert.rejects(AliasBook.addNote(old, "mail.example", "2025-01-04"), /changed/);
  await assert.rejects(AliasBook.remove(site, old.version), /changed/);
  await assert.rejects(AliasBook.clear(old.version), /changed/);
  assert.equal((await AliasBook.list()).rows[0].notes.length, 0);
});

test("duplicate mappings, URLs, mail headers and invalid dates are rejected without retaining input", async t => {
  const vault = storage(t);
  for (const bad of ["https://shop.example/", "example.com/secret", "a@b.test", "bad..example", "foo?bar"]) {
    await assert.rejects(AliasBook.save(bad, address), /hostname/);
  }
  for (const bad of ["", "a", "a@@b.example", "name <x@y.example>", "a..b@test.example", "x@ b.test", "a@b.test\nother"]) {
    await assert.rejects(AliasBook.save(site, bad), /address/);
  }
  assert.equal(vault.size, 0);
  await AliasBook.save(site, address);
  await assert.rejects(AliasBook.save("other.example", address), /already/);
  await assert.rejects(AliasBook.save(site, "other@mail.example"), /already/);
  const match = await AliasBook.check(address);
  await assert.rejects(AliasBook.addNote(match, "Name <a@mail.example>", AliasBook.today()), /hostname/);
  for (const date of ["2025-02-30", "", "9999-10-10", "bad"]) {
    await assert.rejects(AliasBook.addNote(match, "mail.example", date), /date/);
  }
  assert.deepEqual((await AliasBook.list()).rows[0].notes, []);
});

test("concurrent first registrations preserve one key and never overwrite unrelated rows", async t => {
  storage(t);
  const results = await Promise.allSettled([
    AliasBook.save(site, address), AliasBook.save("second.example", "second@example.com")
  ]);
  const snapshot = await AliasBook.list();
  assert.ok(snapshot.rows.length > 0);
  assert.equal(snapshot.rows.length, results.filter(result => result.status === "fulfilled").length);
  for (const row of snapshot.rows) {
    assert.equal((await AliasBook.check(row.site === site ? address : "second@example.com")).site, row.site);
  }
});

test("sender history follows the dates of the notes, stays scoped to this alias and can be updated", async t => {
  storage(t);
  await AliasBook.save(site, address);
  await AliasBook.save("other.example", "other@relay.example");
  await AliasBook.addNote(await AliasBook.check("other@relay.example"), "mail.example", "2020-01-01");
  let match = await AliasBook.check(address);
  for (const [sender, date] of [["mail.example", "2025-05-03"], ["post.example", "2025-01-02"],
    ["mail.example", "2025-01-01"], ["mail.example", "2025-03-01"]]) {
    match = await AliasBook.addNote(match, sender, date);
  }
  assert.deepEqual(match.senders, [
    { sender:"mail.example", first:"2025-01-01", last:"2025-05-03", count:3 },
    { sender:"post.example", first:"2025-01-02", last:"2025-01-02", count:1 }
  ]);
  assert.deepEqual(match, await AliasBook.check(address));
  assert.doesNotMatch(JSON.stringify(match), /Unique|relay|tag|other|2020/);
});

const asFile = record => new Blob([JSON.stringify(record)], {type:"application/json"});
const request = {
  kind:"request", host:"mailer.example", method:"GET", type:"image",
  time:"2025-02-02T00:00:00.000Z", outcome:"completed"
};

test("alias comparison preserves permission gaps and never attributes an unsupported sender host", async t => {
  storage(t);
  await AliasBook.save(site, address);
  const match = await AliasBook.addNote(await AliasBook.check(address), "mailer.example", "2025-04-30");
  for (const flags of [{partial:false, fullHostAccess:false}, {partial:true, fullHostAccess:true},
    {dropped:1}, {instrumented:false}]) {
    const record = await Receipts.create({site, events:[request], ...flags});
    assert((await AliasBook.compareReceipt(match, asFile(record))).gaps);
  }
  const record = await Receipts.create({site, events:[
    {...request, host:"mailer.example.."}, request, {...request, host:"bad..example"}
  ]});
  const report = await AliasBook.compareReceipt(match, asFile(record));
  assert(report.gaps);
  assert.deepEqual(report.matches.map(m => m.rows), [[2]]);
  const other = await Receipts.create({site:site+"..", events:[request]});
  await assert.rejects(AliasBook.compareReceipt(match, asFile(other)), /different site/);
});

test("receipt review counts only exact sender destinations and omits unrelated data", async t => {
  const vault = storage(t);
  await AliasBook.save(site, address);
  await AliasBook.addNote(await AliasBook.check(address), "mailer.example", "2025-04-30");
  const match = await AliasBook.check(address);
  const receipt = await Receipts.create({site, partial:true, events:[
    { ...request, host:"sub.mailer.example" },
    { ...request, host:"mailer.example.unrelated.test" },
    { ...request, host:"private.test", initiator:"mailer.example" },
    { ...request, host:"MAILER.EXAMPLE.", outcome:"failed", time:"2025-01-01T00:00:00.000Z" },
    { ...request, extra:address },
    { ...request, outcome:"cached" },
    { kind:"canvas", host:"mailer.example" }
  ]});
  const before = JSON.stringify([...vault]);
  const result = await AliasBook.compareReceipt(match, asFile(receipt));
  assert.equal(result.gaps, true);
  assert.deepEqual(result.matches, [{
    sender:"mailer.example", noteDate:"2025-04-30", firstRequest:"2025-01-01T00:00:00.000Z",
    rows:[4,5,6], outcomes:{failed:1, completed:1, cached:1}
  }]);
  assert.doesNotMatch(JSON.stringify(result), /private|unrelated|Unique|relay|signature|publicKey/);
  assert.equal(JSON.stringify([...vault]), before);
  const empty = await Receipts.create({site, events:[{...request, host:"other.example"}]});
  assert.deepEqual(await AliasBook.compareReceipt(match, asFile(empty)), {gaps:false, matches:[]});
  await AliasBook.remove(site, match.version, 0);
  await assert.rejects(AliasBook.compareReceipt(match, asFile(receipt)), /changed/);
});

test("wrong site, invalid JSON, changed signatures and malformed signed records refuse comparison", async t => {
  storage(t);
  await AliasBook.save(site, address);
  await AliasBook.addNote(await AliasBook.check(address), "mailer.example", "2025-04-30");
  const match = await AliasBook.check(address);
  const wrong = await Receipts.create({site:"shop.example.invalid", events:[request]});
  await assert.rejects(AliasBook.compareReceipt(match, asFile(wrong)), /site/);
  const badDate = await Receipts.create({site, events:[{...request,time:"private"}]});
  await assert.rejects(AliasBook.compareReceipt(match, asFile(badDate)), /signature.*unsupported/i);
  const changed = await Receipts.create({site, events:[request]});
  changed.snapshot.events[0].host = "other.example";
  for (const file of [asFile(changed), asFile(badDate), new Blob([address]), new Blob(["a".repeat(2_000_001)])]) {
    await assert.rejects(AliasBook.compareReceipt(match, file), error =>
      error instanceof AliasBook.BookError && !/Unique|private/.test(error.message));
  }
});
