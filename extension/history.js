// This store only receives the signed snapshot shown by Inspect. No background
// recording. Keep native, increasing IDs so removals leave visible gaps.
(() => {
  "use strict";
  class HistoryError extends Error {}
  const extension = protocol => ["moz-extension:", "chrome-extension:"].includes(protocol);
  const live = (protocol, hash) => extension(protocol) &&
    /^#live-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(hash);

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("transparency-engine-history", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("snapshots", {keyPath:"id", autoIncrement:true});
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new HistoryError("History is busy. Close other inspectors and retry."));
      req.onsuccess = () => resolve(req.result);
    });
  }

  // Keep the transition atomic even when two inspectors save or remove at once.
  // Expired rows are purged on each access. Never reinsert a stale copy.
  async function transact(action) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("snapshots", "readwrite");
        const store = tx.objectStore("snapshots");
        const query = store.getAll();
        let result, failure;
        query.onsuccess = () => {
          const now = Date.now();
          const rows = query.result.filter(row => {
            if (row.expires > now) return true;
            store.delete(row.id);
            return false;
          });
          try { result = action(store, rows, now); }
          catch (error) { failure = error; }
        };
        tx.oncomplete = () => failure ? reject(failure) : resolve(result);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }

  async function verify(receipt) {
    await Receipts.verify(receipt);
    RequestInspector.summarise(receipt.snapshot);
    return receipt;
  }

  async function save(record, days) {
    if (![1, 7, 30].includes(days)) throw new HistoryError("Choose a retention period.");
    const receipt = await verify(structuredClone(record));
    const added = await transact((store, rows, now) => {
      if (rows.some(row => row.receipt?.checkpoint === receipt.checkpoint)) {
        throw new HistoryError("This snapshot is already saved.");
      }
      if (rows.length >= 30) throw new HistoryError("History is full. Remove a snapshot before saving another.");
      return store.add({receipt, expires:now + days * 86400000});
    });
    return added.result;
  }

  async function read(id) {
    const row = await transact((_, rows) => rows.find(r => r.id === id));
    if (!row) throw new HistoryError("This snapshot expired or was removed.");
    return verify(row.receipt);
  }

  async function list() {
    const rows = await transact((_, rows) => rows);
    return Promise.all(rows.reverse().map(async ({id, expires, receipt}) => {
      try {
        const {snapshot, issuedAt} = await verify(receipt);
        const warnings = [];
        if (snapshot.partial || snapshot.fullHostAccess === false) warnings.push("Limited coverage");
        if (snapshot.instrumented === false) warnings.push("Page signals unavailable");
        if (snapshot.dropped) warnings.push("Older entries omitted · " + snapshot.dropped);
        return {id, expires, issuedAt, site:snapshot.site, gaps:warnings.join(" · ")};
      } catch {
        return {id, expires};
      }
    }));
  }

  // Delete only the rows the user actually confirmed, even on "Clear all".
  const remove = ids => transact((store, rows) => {
    for (const row of rows) if (ids.includes(row.id)) store.delete(row.id);
  });
  globalThis.SnapshotHistory = Object.freeze({extension, live, save, read, list, remove, HistoryError});
})();
