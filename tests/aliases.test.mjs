import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import "../extension/alias-store.js";

// Use real Web Crypto and key cloning. Model the single IndexedDB record.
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
  assert.equal(vault.size, 0);
  await AliasBook.save(site, address);
  assert.notEqual([...vault.values()][0].rows[0].tag, oldTag);
  await AliasBook.save("two.example", "second@example.com");
  await AliasBook.clear((await AliasBook.list()).version);
  assert.equal(vault.size, 0);
});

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
