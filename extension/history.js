// Manual snapshots and opt-in automatic reports share the same 30 slots.
// Keep native, increasing IDs so removals leave visible gaps.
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

  async function save(record, days, automatic) {
    if (![1, 7, 30].includes(days)) throw new HistoryError("Choose a retention period.");
    const receipt = await verify(structuredClone(record));
    const added = await transact((store, rows, now) => {
      let expires = now + days * 86400000;
      // Check after verification and inside the transaction. A stale signing
      // task cannot write after a page change or an auto-save opt-out.
      if (automatic) {
        if (!automatic.valid() || typeof automatic.pageId !== "string" || !automatic.pageId ||
            receipt.snapshot.investigation?.automatic !== true) {
          throw new HistoryError("This investigation ended before it could be saved.");
        }
        const prior = rows.find(row => row.automaticPage === automatic.pageId);
        if (prior) return {result:prior.id};
        // A follow-up includes previously retained rows. Checking inside this
        // write transaction also covers deletion during signing or verification.
        if (automatic.parentPage || automatic.pageId.endsWith("-action")) {
          const parent = rows.find(row => row.automaticPage === automatic.parentPage);
          if (!automatic.parentPage || !parent || automatic.pageId !== automatic.parentPage + "-action" ||
              parent.receipt?.snapshot?.site !== receipt.snapshot.site) {
            const error = new HistoryError("The original automatic report was removed or expired.");
            error.code = "parent-removed";
            throw error;
          }
          expires = Math.min(expires, parent.expires);
        }
      }
      if (rows.some(row => row.receipt?.checkpoint === receipt.checkpoint)) {
        throw new HistoryError("This snapshot is already saved.");
      }
      if (rows.length >= 30) throw new HistoryError("History is full. Remove a snapshot before saving another.");
      return store.add({receipt, expires,
        ...(automatic ? {automaticPage:automatic.pageId} : {})});
    });
    return added.result;
  }

  // Only the background uses this index. No receipt contents or site names
  // are sent over the change channel or stored alongside the live page.
  const automaticPages = () => transact((_, rows) =>
    new Map(rows.filter(r => r.automaticPage).map(r => [r.automaticPage, r.expires])));

  // Check all open Inspector selections against one transaction. This only
  // establishes presence. Reading or comparing still verifies the receipts.
  const savedInputs = () => transact((_, rows) => rows.map(({id, expires, receipt}) =>
    ({id, expires, checkpoint:receipt?.checkpoint})));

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
          ...(snapshot.investigation?.automatic === true ? {automatic:true} : {}),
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
  // A stored checkpoint and signature can stay unchanged when the actual
  // payload changes. Bind even nonmatches to their detached contents. These
  // temporary change detectors never replace verification or leave memory.
  const encoder = new TextEncoder();
  const receiptLimit = 2_000_000;
  // Allow bounded overhead for tracking unavailable saves. Bytes beyond the
  // receipt limit never enter verification or contribute evidence.
  const trackingLimit = 2 * receiptLimit;
  // IndexedDB can hold values that JSON would silently omit or coerce.
  // Such a row must never compare equal to the signed JSON it replaced.
  function jsonValue(key, value) {
    if (value === undefined || this[key] !== value ||
        (typeof value === "number" && (!Number.isFinite(value) || Object.is(value,-0))) ||
        (value !== null && typeof value === "object" && (Array.isArray(value)
          ? Object.keys(value).length !== value.length
          : Object.getPrototypeOf(value) !== Object.prototype))) throw changed();
    return value;
  }

  // A raw IndexedDB edit can leave two different records equally unreadable
  // as JSON. Tag their structures for change detection only. Keep array holes,
  // shared references and types distinct. Reject untrackable data safely.
  function unavailableValue(receipt) {
    const seen = new Map();
    let budget = trackingLimit;
    function tag(value) {
      budget -= typeof value === "string" ? value.length + 2 : 1;
      if (budget < 0) throw changed();
      if (value === undefined) return ["undefined"];
      if (typeof value === "bigint") return ["bigint",String(value)];
      if (typeof value === "number" && !Number.isFinite(value)) return ["number",String(value)];
      if (Object.is(value,-0)) return ["-0"];
      if (value === null || typeof value !== "object") return value;
      if (seen.has(value)) return ["reference",seen.get(value)];
      seen.set(value,seen.size);
      if (value instanceof Date) return ["date",String(value.getTime())];
      if (ArrayBuffer.isView(value)) return [value.constructor.name,value.byteOffset,value.byteLength,tag(value.buffer)];
      if (value instanceof ArrayBuffer) {
        budget -= value.byteLength;
        if (budget < 0) throw changed();
        return ["buffer",new Uint8Array(value).join(",")];
      }
      if (value instanceof Map) return ["map",Array.from(value,([k,v]) => [tag(k),tag(v)])];
      if (value instanceof Set) return ["set",Array.from(value,tag)];
      const array = Array.isArray(value);
      if (!array && Object.getPrototypeOf(value) !== Object.prototype) throw changed();
      return [array ? value.length : "object",Object.keys(value).map(key => [tag(key),tag(value[key])])];
    }
    return JSON.stringify(tag(receipt));
  }

  async function contents(receipt) {
    let text, json = true;
    try { text = JSON.stringify(receipt, jsonValue); }
    catch {
      json = false;
      try { text = unavailableValue(receipt); }
      catch { return null; }
    }
    if (text.length > trackingLimit) return null;
    const bytes = encoder.encode(text);
    if (bytes.length > trackingLimit) return null;
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return {eligible:json && bytes.length <= receiptLimit,
      token:(json ? "json:" : "tagged:") + new Uint8Array(digest).join(".")};
  }
  const references = rows => Promise.all(rows.map(async ({id, expires, receipt}) => {
    const checkpoint = receipt?.checkpoint;
    return {id, expires, contents:await contents(receipt),
      checkpoint:typeof checkpoint === "string" && /^[a-f0-9]{64}$/.test(checkpoint) ? checkpoint : null};
  }));
  function sameSet(before, after) {
    const now = Date.now();
    return before?.length === after.length && before.every(({id, expires, contents}, i) =>
      expires > now && after[i].id === id && after[i].expires === expires &&
      contents !== null && after[i].contents?.token === contents.token);
  }

  const readSet = async () => references(await transact((_, rows) => rows));
  async function validate(result, source) {
    const saved = await readSet();
    const present = !source || saved.some(row => row.id === source.id && row.checkpoint &&
      row.checkpoint === source.checkpoint && row.expires > Date.now());
    return {current:!result || sameSet(searches.get(result)?.saved, saved), present};
  }

  const comparable = (rows, saved) => rows.map((row, i) => saved[i].contents?.eligible ? row : null);

  async function search(inspect, {signal} = {}) {
    signal?.throwIfAborted();
    const rows = await transact((_, rows) => rows);
    signal?.throwIfAborted();
    const saved = await references(rows);
    signal?.throwIfAborted();
    const result = await inspect(comparable(rows,saved));
    signal?.throwIfAborted();
    if (!sameSet(saved, await readSet())) throw changed();
    signal?.throwIfAborted();
    result.expires = saved.length ? Math.min(...saved.map(row => row.expires)) : null;
    searches.set(result, {saved, host:result.host, sites:new Set(result.sites?.map(s => s.site))});
    return result;
  }

  const findDestination = (host, options) => search(rows => DestinationHistory.find(host, rows), options);
  const recurring = options => search(DestinationHistory.recurring, options);

  // Each operation owns one detached set. Recompute even zeroes and duplicate
  // selection here, never trusting a selector, a previous scan or a copied view.
  async function withChoices(result, site, signal, use) {
    signal?.throwIfAborted();
    const original = searches.get(result);
    if (!original?.sites.has(site) || result.host !== original.host) throw changed();
    const rows = await transact((_, rows) => rows);
    const saved = await references(rows);
    signal?.throwIfAborted();
    if (!sameSet(original.saved,saved)) throw changed();
    const choices = await DestinationHistory.choices(original.host, site, comparable(rows,saved));
    signal?.throwIfAborted();
    const value = await use(choices, rows, original.host);
    signal?.throwIfAborted();
    if (!sameSet(saved, await readSet()) || result.host !== original.host) throw changed();
    signal?.throwIfAborted();
    const page = result.sites.find(s => s.site === site);
    const matches = choices.filter(c => c.rows.length);
    if (!matches.length || matches.length !== page?.matches.length ||
        matches.some(({id, checkpoint, rows}, i) => {
          const match = page.matches[i];
          return match?.id !== id || match.checkpoint !== checkpoint || match.rows?.length !== rows.length ||
            rows.some((row,j) => row !== match.rows[j]);
        })) throw changed();
    return value;
  }

  const destinationChoices = (result, site, {signal} = {}) =>
    withChoices(result, site, signal, choices => choices);

  function compareDestination(result, site, aId, bId, {signal} = {}) {
    return withChoices(result, site, signal, async (choices, rows, host) => {
      const a = choices.find(c => c.id === aId), b = choices.find(c => c.id === bId);
      if (!a || !b || a.checkpoint === b.checkpoint || (!a.rows.length && !b.rows.length)) throw changed();
      const receipt = choice => rows.find(r => r.id === choice.id).receipt;
      const comparison = await ReceiptComparison.compare(receipt(a),receipt(b));
      return DestinationHistory.projectPair(host, aId, bId, comparison);
    });
  }

  async function readMatch(id, checkpoint, host, rows, {result, signal} = {}) {
    signal?.throwIfAborted();
    if (!Array.isArray(rows) || !rows.length || rows.length > 200) throw changed();
    const positions = rows.slice();
    const records = await transact((_, rows) => rows);
    const receipt = records.find(row => row.id === id)?.receipt;
    signal?.throwIfAborted();
    if (!receipt || receipt.checkpoint !== checkpoint) throw changed();
    const {site, requests:allRequests} = await ReceiptComparison.inspectOne(receipt);
    const saved = await references(records);
    if (result && (result.host !== DestinationHistory.canonicalHost(host) ||
        !sameSet(searches.get(result)?.saved, saved))) throw changed();
    const entries = DestinationHistory.matchingEntries(host, allRequests);
    if (entries.length !== positions.length || entries.some((entry, i) => entry.row !== positions[i])) throw changed();
    signal?.throwIfAborted();
    if (!sameSet(saved, await readSet())) throw changed();
    signal?.throwIfAborted();
    return {site, entries, allRequests};
  }

  // Delete only the rows the user actually confirmed, even on "Clear all".
  const remove = ids => transact((store, rows) => {
    for (const row of rows) if (ids.includes(row.id)) store.delete(row.id);
  });
  globalThis.SnapshotHistory = Object.freeze({extension, live, save, read, list, remove, automaticPages, savedInputs,
    recurring, findDestination, destinationChoices, compareDestination, readMatch, validate, onChange, HistoryError});
})();
