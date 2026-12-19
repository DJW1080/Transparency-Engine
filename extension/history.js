// This store only receives the signed snapshot shown by Inspect. No background
// recording. Keep native, increasing IDs so removals leave visible gaps.
(() => {
  "use strict";
  class HistoryError extends Error {}
  const extension = protocol => ["moz-extension:", "chrome-extension:"].includes(protocol);
  const live = (protocol, hash) => extension(protocol) &&
    /^#live-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(hash);

  // BroadcastChannel never echoes to its sender. Notify local listeners too,
  // with no receipt details or indication of which change was committed.
  const channelName = "transparency-engine-history";
  const listeners = new Set();
  let channel;
  function notify() {
    for (const listener of listeners) listener();
  }

  function onChange(listener) {
    if (!channel) {
      channel = new BroadcastChannel(channelName);
      channel.onmessage = notify;
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        channel?.close();
        channel = null;
      }
    };
  }

  function broadcast() {
    const sender = channel ?? new BroadcastChannel(channelName);
    sender.postMessage(null);
    if (!channel) sender.close();
    notify();
  }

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
        let result, failure, changed = false;
        const writes = {
          add(value) { const request = store.add(value); changed = true; return request; },
          delete(id) { store.delete(id); changed = true; }
        };
        query.onsuccess = () => {
          const now = Date.now();
          const rows = query.result.filter(row => {
            if (row.expires > now) return true;
            writes.delete(row.id);
            return false;
          });
          try { result = action(writes, rows, now); }
          catch (error) { failure = error; }
        };
        tx.oncomplete = () => {
          if (failure) reject(failure);
          else resolve(result);
          if (changed) broadcast();
        };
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
        return {id, expires, issuedAt, site:snapshot.site, checkpoint:receipt.checkpoint,
          gaps:RequestInspector.coverage(snapshot).join(" ")};
      } catch {
        return {id, expires};
      }
    }));
  }

  // Keep the denominator tied to its search result, including nonmatches and
  // skipped records. IndexedDB getAll returns records in primary key order.
  const searches = new WeakMap();
  const changed = () => new HistoryError("Saved receipts changed. Check again.");
  // Never retain arbitrary fields from an unreadable record. A signature
  // change can invalidate coverage even if the claimed checkpoint is intact.
  const references = rows => rows.map(({id, expires, receipt}) => {
    const {checkpoint, signature} = receipt ?? {};
    return {id, expires,
      checkpoint:typeof checkpoint === "string" && /^[a-f0-9]{64}$/.test(checkpoint) ? checkpoint : null,
      signature:typeof signature === "string" && /^[a-f0-9]{128}$/.test(signature) ? signature : null};
  });
  function sameSet(before, after) {
    const now = Date.now();
    return before?.length === after.length && before.every(({id, expires, checkpoint, signature}, i) =>
      expires > now && after[i].id === id && after[i].expires === expires &&
      after[i].checkpoint === checkpoint && after[i].signature === signature);
  }

  const readSet = () => transact((_, rows) => references(rows));
  async function validate(result, source) {
    const saved = await readSet();
    const present = !source || saved.some(row => row.id === source.id && row.checkpoint &&
      row.checkpoint === source.checkpoint && row.expires > Date.now());
    return {current:!result || sameSet(searches.get(result), saved), present};
  }

  async function findDestination(host, {signal} = {}) {
    signal?.throwIfAborted();
    const rows = await transact((_, rows) => rows);
    signal?.throwIfAborted();
    const saved = references(rows);
    const result = await DestinationHistory.find(host, rows);
    signal?.throwIfAborted();
    if (!sameSet(saved, await readSet())) throw changed();
    signal?.throwIfAborted();
    result.expires = saved.length ? Math.min(...saved.map(row => row.expires)) : null;
    searches.set(result, saved);
    return result;
  }

  async function readMatch(id, checkpoint, host, rows, {result, signal} = {}) {
    signal?.throwIfAborted();
    if (!Array.isArray(rows) || !rows.length || rows.length > 200) throw changed();
    const positions = rows.slice();
    const {saved, receipt} = await transact((_, records) => ({
      saved:references(records), receipt:records.find(row => row.id === id)?.receipt
    }));
    signal?.throwIfAborted();
    if (!receipt || receipt.checkpoint !== checkpoint) throw changed();
    if (result && (result.host !== DestinationHistory.canonicalHost(host) ||
        !sameSet(searches.get(result), saved))) throw changed();
    const {requests:allRequests} = await ReceiptComparison.inspectOne(receipt);
    const entries = DestinationHistory.matchingEntries(host, allRequests);
    if (entries.length !== positions.length || entries.some((entry, i) => entry.row !== positions[i])) throw changed();
    signal?.throwIfAborted();
    if (!sameSet(saved, await readSet())) throw changed();
    signal?.throwIfAborted();
    return {entries, allRequests};
  }

  // Delete only the rows the user actually confirmed, even on "Clear all".
  const remove = ids => transact((store, rows) => {
    for (const row of rows) if (ids.includes(row.id)) store.delete(row.id);
  });
  globalThis.SnapshotHistory = Object.freeze({extension, live, save, read, list, remove,
    findDestination, readMatch, validate, onChange, HistoryError});
})();
