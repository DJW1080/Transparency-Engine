// Extension page only. The address is used for a local comparison and discarded.
// Store sites and user-entered observations independently of signed receipts.
(() => {
  "use strict";
  class BookError extends Error {}
  const changed = () => new BookError("Saved aliases changed. Reload and try again.");
  const today = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  function host(value, message = "Enter a hostname such as shop.example, without a path or email address.") {
    const name = value.trim().toLowerCase();
    const labels = name.split(".");
    if (name.length > 253 || labels.length < 2 || /^\d+$/.test(labels.at(-1)) ||
        labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
      throw new BookError(message);
    }
    return name;
  }

  // Ordinary unquoted aliases. Preserve local-part case, dots and plus tags.
  function normalise(value) {
    const message = "Enter the full forwarding address, without a name or mail header.";
    const email = value.trim();
    const parts = email.split("@");
    const local = parts[0];
    if (email.length > 254 || /\s/.test(email) || parts.length !== 2 || local.length > 64 ||
        !/^[a-zA-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/.test(local) ||
        local.startsWith(".") || local.endsWith(".") || local.includes("..")) throw new BookError(message);
    return local + "@" + host(parts[1], message);
  }

  async function tagFor(key, email) {
    const bytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
  }

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("transparency-engine-aliases", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("aliases");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new BookError("Local storage is busy. Close other alias tabs and retry."));
      request.onsuccess = () => resolve(request.result);
    });
  }

  // HMAC runs outside the transaction. Compare revisions and write atomically,
  // preventing another tab's deletion or replacement from being silently undone.
  async function transact(write) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("aliases", write ? "readwrite" : "readonly");
        const store = tx.objectStore("aliases");
        const read = store.get("book");
        read.onsuccess = () => {
          if (!write) return;
          if (read.result?.version !== write.version) return reject(changed());
          if (!write.rows.length) store.delete("book");
          else store.put({ ...write, version: crypto.randomUUID() }, "book");
        };
        tx.oncomplete = () => resolve(read.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async function list() {
    const book = await transact();
    return { version: book?.version, rows: (book?.rows || []).map(({ site, saved, notes }) => ({ site, saved, notes })) };
  }

  async function save(siteName, address) {
    const site = host(siteName);
    const email = normalise(address);
    const book = await transact() ?? {
      key: await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
      rows: []
    };
    const tag = await tagFor(book.key, email);
    if (book.rows.some(row => row.site === site || row.tag === tag)) {
      throw new BookError("This site or alias is already saved. Keep one unique alias per site.");
    }
    book.rows.unshift({ site, saved: today(), tag, notes: [] });
    await transact(book);
    return site;
  }

  async function check(address) {
    const email = normalise(address);
    const book = await transact();
    if (!book) return null;
    const tag = await tagFor(book.key, email);
    const row = book.rows.find(r => r.tag === tag);
    return row ? { site: row.site, saved: row.saved, version: book.version } : null;
  }

  async function update(site, version, change) {
    const book = await transact();
    const row = book?.rows.find(r => r.site === site);
    if (!row || book.version !== version) throw changed();
    change(row, book);
    await transact(book);
  }

  async function addNote(match, senderName, date) {
    const sender = host(senderName);
    const timestamp = Date.parse(date);
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(timestamp) ||
        new Date(timestamp).toISOString().slice(0, 10) !== date || date > today()) {
      throw new BookError("Enter a valid date on or before today.");
    }
    await update(match.site, match.version, row => {
      if (row.notes.some(note => note.sender === sender && note.date === date)) {
        throw new BookError("This sender and date are already recorded.");
      }
      row.notes.unshift({ sender, date });
    });
  }

  function remove(site, version, index) {
    return update(site, version, (row, book) => {
      if (index === undefined) book.rows.splice(book.rows.indexOf(row), 1);
      else if (Number.isInteger(index) && row.notes[index]) row.notes.splice(index, 1);
      else throw changed();
    });
  }

  const clear = version => transact({ version, rows: [] }).then(() => {});
  globalThis.AliasBook = Object.freeze({ BookError, today, list, save, check, addNote, remove, clear });
})();
