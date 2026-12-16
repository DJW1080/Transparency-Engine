/* Firefox MV3 event page. Register listeners at top level so Firefox can
 * restart them after suspension. Decisions never depend on a network call. */
(() => {
  "use strict";
  const urls = ["http://*/*", "https://*/*"];
  const pages = new Map();
  // Separate from the bounded timeline so clearing or evicting a page can
  // never silently remove protection. Only session storage survives suspension.
  const tabBlocks = new Map();
  const editing = new Set();
  let mode = "standard", rules = [], storageWarning = false;
  const ready = Promise.all([browser.storage.local.get(["mode", "rules"]), browser.storage.session.get(null)])
    .then(([local, session]) => {
      if (local.mode === "strict") mode = "strict";
      if (Array.isArray(local.rules)) rules = local.rules;
      for (const [key, value] of Object.entries(session)) {
        if (key.startsWith("page:")) pages.set(Number(key.slice(5)), value);
        if (key.startsWith("blocks:")) tabBlocks.set(Number(key.slice(7)), value);
      }
    });

  const dirty = new Set();
  let timer;
  function changed(tabId) {
    dirty.add(tabId);
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const update = {};
      for (const id of dirty) {
        const page = pages.get(id);
        if (!page) continue;
        update["page:" + id] = page;
        const n = page.events.filter(e => e.outcome === "cancelled").length;
        browser.action.setBadgeText({ tabId: id, text: n ? String(n) : "" }).catch(() => {});
      }
      dirty.clear();
      if (Object.keys(update).length) {
        browser.storage.session.set(update).catch(() => { storageWarning = true; });
      }
    }, 75);
  }

  function forget(tabId) {
    dirty.delete(tabId);
    pages.delete(tabId);
    browser.storage.session.remove("page:" + tabId).catch(() => { storageWarning = true; });
  }

  function replace(tabId, page) {
    // Keep well within the extension session storage budget.
    if (!pages.has(tabId) && pages.size >= 48) {
      const oldest = pages.keys().next().value;
      forget(oldest);
      browser.action.setBadgeText({ tabId: oldest, text: "" }).catch(() => {});
    }
    pages.set(tabId, page);
    changed(tabId);
    return page;
  }

  async function forTab(tabId) {
    const tab = await browser.tabs.get(tabId);
    const site = !tab.incognito && Policy.host(tab.url);
    if (!site) return null;
    const p = pages.get(tabId);
    return p?.site === site ? p : replace(tabId, Engine.page(site, true));
  }

  async function before(details) {
    if (details.tabId < 0 || details.incognito) return {};
    await ready;
    const { tabId } = details;
    const host = Policy.host(details.url);
    if (!host) return {};
    let p = pages.get(tabId);
    if (details.type === "main_frame") {
      const next = Engine.page(host);
      RequestInspector.navigation(next, p, details);
      p = replace(tabId, next);
    } else if (!p) {
      try { p = await forTab(tabId); } catch { return {}; }
      if (!p) return {};
    }
    const rule = rules.find(r => r.site === p.site && r.host === host)?.rule;
    const event = Engine.begin(p, details, mode, rule, tabBlocks.get(tabId));
    changed(tabId);
    return { cancel: event.action === "block" };
  }
  browser.webRequest.onBeforeRequest.addListener(before, { urls }, ["blocking"]);
  for (const [observer, phase] of [
    [browser.webRequest.onCompleted, "complete"],
    [browser.webRequest.onErrorOccurred, "error"],
    [browser.webRequest.onBeforeRedirect, "redirect"]
  ]) {
    observer.addListener(details => {
      if (details.tabId < 0 || details.incognito) return;
      ready.then(() => {
        if (Engine.finish(pages.get(details.tabId), details, phase)) changed(details.tabId);
      });
    }, { urls });
  }
  browser.tabs.onRemoved.addListener(id => ready.then(() => {
    forget(id);
    tabBlocks.delete(id);
    editing.delete(id);
    browser.storage.session.remove("blocks:" + id).catch(() => { storageWarning = true; });
  }));
  browser.tabs.onUpdated.addListener((id, change) => {
    if (change.url && !Policy.host(change.url)) ready.then(() => {
      forget(id);
      browser.action.setBadgeText({ tabId: id, text: "" }).catch(() => {});
    });
  }, { properties: ["url"] });

  async function signal(msg, sender) {
    await ready;
    if (!sender.tab || sender.tab.incognito) return;
    const id = sender.tab.id;
    const host = Policy.host(sender.url);
    if (!host) return;
    let p = pages.get(id);
    if (!p) p = await forTab(id);
    if (!p || (sender.frameId === 0 && p.site !== host)) return;
    if (msg.type === "page" && sender.frameId === 0) p.instrumented = true;
    else if (msg.type !== "canvas" || !Engine.canvas(p, host, msg.api, msg.count)) return;
    changed(id);
  }

  function saveSettings() {
    for (const id of pages.keys()) changed(id);
    return browser.storage.local.set({ mode, rules });
  }

  async function saveBlocks(tabId, blocks) {
    if (editing.has(tabId)) throw new Error("A tab block is changing. Reopen the shield and try again.");
    editing.add(tabId);
    const key = "blocks:" + tabId;
    try {
      if (blocks.length) await browser.storage.session.set({ [key]: blocks });
      else await browser.storage.session.remove(key);
      // Keep the old protection until the change succeeds. A closed tab
      // must never regain a rule when the write completes.
      if (editing.has(tabId)) {
        if (blocks.length) tabBlocks.set(tabId, blocks);
        else tabBlocks.delete(tabId);
        changed(tabId);
      }
    } catch {
      throw new Error("Could not save the tab blocks. Reopen the shield to check them.");
    } finally {
      editing.delete(tabId);
    }
  }
  async function command(msg) {
    await ready;
    const { tabId, type } = msg;
    if (type === "blockMatch" && !await browser.permissions.contains({ origins: urls })) {
      throw new Error("Tab blocking needs website access. Check permissions and reload.");
    }
    const p = await forTab(tabId);
    const blocks = tabBlocks.get(tabId) || [];
    if (type === "removeBlock") {
      const remaining = blocks.filter(b => !Policy.matchesBlock(b, msg.block?.site, msg.block));
      if (remaining.length === blocks.length) throw new Error("The tab blocks changed. Reopen the shield.");
      return saveBlocks(tabId, remaining);
    }
    if (type === "state") {
      const access = await browser.permissions.contains({ origins: urls });
      const current = p ? Engine.snapshot(p, mode) : { mode, site: "", events: [] };
      for (const e of current.events) e.canBlock = access && Boolean(Policy.blockScope(current.site, e));
      return {
        ...current, access, storageWarning, pageId: p?.pageId, blocks,
        grant: p?.grant?.expires > Date.now() ? p.grant : null,
        rules: rules.filter(r => r.site === current.site), ruleCount: rules.length
      };
    }
    if (type === "mode" && ["standard", "strict"].includes(msg.mode)) {
      mode = msg.mode;
      for (const item of pages.values()) item.grant = null;
      return saveSettings();
    }
    if (type === "resetAll") {
      rules = [];
      for (const item of pages.values()) item.grant = null;
      return saveSettings();
    }
    if (!p || p.site !== msg.site || (msg.pageId && p.pageId !== msg.pageId)) {
      throw new Error("The page changed. Reopen the extension.");
    }
    if (type === "receipt") {
      const snapshot = Engine.snapshot(p, mode);
      snapshot.browser = "Firefox";
      snapshot.partial ||= storageWarning;
      snapshot.version = browser.runtime.getManifest().version;
      snapshot.fullHostAccess = await browser.permissions.contains({ origins: urls });
      snapshot.scope = "Current tab, visible HTTP(S) requests and untrusted page signals only";
      return Receipts.create(snapshot);
    }
    if (type === "rule") {
      const { host, rule } = msg;
      const known = p.events.some(e => e.kind === "request" && e.host === host && e.type !== "main_frame")
        || rules.some(r => r.site === p.site && r.host === host);
      if (!known || !["allow", "block", null].includes(rule)) throw new Error("Invalid site rule.");
      rules = rules.filter(r => r.site !== p.site || r.host !== host);
      if (rule) rules.push({ site: p.site, host, rule });
      for (const page of pages.values()) {
        if (page.site === p.site && page.grant?.host === host) page.grant = null;
      }
      return saveSettings();
    }
    if (type === "blockMatch" || type === "once") {
      const event = p.events.find(e => e.id === msg.eventId);
      if (blocks.some(b => Policy.matchesBlock(b, p.site, event))) {
        throw new Error("This request already has a tab block.");
      }
      if (type === "blockMatch") {
        const block = Policy.blockScope(p.site, event);
        if (!block || p.pageId !== msg.pageId) throw new Error("Select a current resource request.");
        await saveBlocks(tabId, [...blocks, block]);
        if (p.grant && Policy.matchesBlock(block, p.site, { ...p.grant, method: "GET" })) p.grant = null;
        return;
      }
      Engine.permit(p, msg.eventId);
    } else if (type === "revoke") p.grant = null;
    else if (type === "clear") {
      p.events = [];
      p.partial = true;
      p.dropped = 0;
      p.grant = null;
    } else throw new Error("Unknown command.");
    changed(tabId);
  }

  const popup = browser.runtime.getURL("popup.html");
  browser.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== browser.runtime.id) return;
    if (msg.type === "page" || msg.type === "canvas") return signal(msg, sender);
    if (sender.url?.split("?")[0] === popup) return command(msg);
  });
})();
