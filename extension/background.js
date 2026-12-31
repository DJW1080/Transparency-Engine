/* Firefox MV3 event page. Register listeners at top level so Firefox can
 * restart them after suspension. Decisions never depend on a network call. */
(() => {
  "use strict";
  const urls = ["http://*/*", "https://*/*"];
  const pages = new Map();
  const navigation = TabNavigation.create(Engine, {tabs:browser.tabs, pages, changed});
  // Separate from the bounded timeline so clearing or evicting a page can
  // never silently remove protection. Only session storage survives suspension.
  const tabBlocks = new Map();
  const editing = new Set();
  // Only a state read issues a revision. Keep it outside persisted page
  // activity, even when this tab has blocks but no observable page.
  const controlRevisions = new Map();
  function revisionFor(tabId) {
    if (!controlRevisions.has(tabId)) controlRevisions.set(tabId, crypto.randomUUID());
    return controlRevisions.get(tabId);
  }
  function grantChanged(tabId) {
    controlRevisions.delete(tabId);
    // A grant never enters storage, so a storage listener alone can miss it.
    browser.runtime.sendMessage({type:"protectionsChanged"}).catch(() => {});
  }
  function clearGrant(tabId, page) {
    if (!page?.grant) return;
    page.grant = null;
    grantChanged(tabId);
  }
  function expireGrant(tabId, page) {
    if (page?.grant?.expires <= Date.now()) clearGrant(tabId, page);
  }
  function sameControl(current, shown) {
    return current && shown && Object.keys(current).length === Object.keys(shown).length &&
      Object.keys(current).every(key => current[key] === shown[key]);
  }
  function requireReview(msg, page) {
    expireGrant(msg.tabId, page);
    if (!msg.controlRevision || msg.controlRevision !== controlRevisions.get(msg.tabId) ||
        msg.site !== (page?.site ?? "") || msg.pageId !== (page?.pageId ?? null) ||
        (page && pages.get(msg.tabId) !== page)) {
      throw new Error("The page or tab protections changed. Refresh and choose again.");
    }
  }
  // Withhold exceptions and use Strict until saved protection can be read.
  // A broken timeline store must not take down the blocking listener.
  let mode = "strict", rules = [], storageWarning = false;
  let settingsLoaded = false, sessionLoaded = false, loading;
  let access, accessRevision = 0;

  async function loadSettings() {
    const local = await browser.storage.local.get(["mode", "rules"]);
    controlRevisions.clear();
    mode = local.mode === "strict" ? "strict" : "standard";
    rules = Array.isArray(local.rules) ? local.rules : [];
    settingsLoaded = true;
  }
  async function loadSession() {
    const session = await browser.storage.session.get(null);
    controlRevisions.clear();
    for (const [key, value] of Object.entries(session)) {
      if (key.startsWith("page:")) {
        const id = Number(key.slice(5));
        // A retry cannot replace activity captured during the outage. Discard
        // one-use grants from older builds even if they have not yet expired.
        if (!pages.has(id)) pages.set(id, { ...value, grant: null });
      }
      if (key.startsWith("blocks:")) tabBlocks.set(Number(key.slice(7)), value);
    }
    sessionLoaded = true;
  }
  function restore() {
    if (settingsLoaded && sessionLoaded) return Promise.resolve();
    // Retry missing areas on the next request or command, sharing a single
    // read across simultaneous callbacks. The flags expose individual errors.
    loading ??= Promise.allSettled([
      !settingsLoaded && loadSettings(), !sessionLoaded && loadSession()
    ]).then(() => {
      loading = null;
      // The permissions lookup can still be pending. It marks any pages
      // already loaded when it resolves with limited access.
      if (!sessionLoaded || !settingsLoaded || access === false) markGap();
    });
    return loading;
  }
  function markGap() {
    navigation.markGap();
    for (const [id, page] of pages) {
      if (page.partial && !page.grant && !page.autoEpoch && !page.interactions?.length) continue;
      automatic.discard(page);
      page.partial = true;
      clearGrant(id, page);
      changed(id);
    }
  }
  async function checkAccess() {
    const revision = accessRevision;
    const allowed = await browser.permissions.contains({ origins: urls }).catch(() => false);
    if (revision === accessRevision) {
      if (access !== allowed) controlRevisions.clear();
      access = allowed;
      if (!access) markGap();
    }
    return access;
  }
  function permissionsChanged() {
    controlRevisions.clear();
    accessRevision++;
    access = false;
    markGap();
    return ready.then(checkAccess);
  }
  function capture(p, includeInteractions = false) {
    const snapshot = Engine.snapshot(p, mode);
    snapshot.browser = "Firefox";
    snapshot.partial ||= storageWarning || !access || !settingsLoaded || !sessionLoaded;
    snapshot.version = browser.runtime.getManifest().version;
    snapshot.fullHostAccess = access;
    snapshot.scope = "Current tab, visible HTTP(S) requests and untrusted page signals only";
    if (includeInteractions && automatic.interactionsAvailable(p) && p.interactions?.length) {
      snapshot.interactions = p.interactions.slice();
    }
    return snapshot;
  }
  const automatic = AutoReview.create({api:browser, pages, changed, snapshot:p => capture(p, true),
    allowed:() => access && settingsLoaded && sessionLoaded && !storageWarning});
  const ready = Promise.all([checkAccess(), restore(), automatic.ready]);
  ready.then(async () => {
    await automatic.reconcile();
    for (const [id, page] of pages) {
      if (!navigation.has(id) && page.autoEpoch && (!page.autoResult || page.awaitingAction)) automatic.batch(id, page);
    }
  });
  browser.permissions.onRemoved?.addListener(permissionsChanged);
  browser.permissions.onAdded?.addListener(permissionsChanged);

  // Keep the ordering of flush, clear and close independent of storage latency.
  let writes = Promise.resolve();
  function writeFailed() {
    storageWarning = true;
    // A failed batch may produce no storage event, even after cleanup if
    // the key was already absent. Ask open views to reread their own tab.
    browser.runtime.sendMessage({type:"activityChanged"}).catch(() => {});
  }
  function queueWrite(task) {
    const pending = writes.then(task);
    writes = pending.catch(writeFailed);
    return pending;
  }
  const dirty = new Set();
  let timer;
  function changed(tabId) {
    automatic.invalidate(pages.get(tabId));
    dirty.add(tabId);
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const ids = [...dirty];
      dirty.clear();
      queueWrite(async () => {
        const update = {};
        for (const id of ids) {
          const page = pages.get(id);
          if (!page) continue;
          // A suspended background may forget an unused allowance. It must
          // never restore a spent allowance, including after a failed flush.
          if (!navigation.has(id)) automatic.batch(id, page);
          const { grant, ...activity } = page;
          update["page:" + id] = activity;
          const n = page.events.filter(e => e.outcome === "cancelled").length;
          browser.action.setBadgeText({ tabId: id, text: n ? String(n) : "" }).catch(() => {});
        }
        if (!Object.keys(update).length) return;
        try {
          await browser.storage.session.set(update);
        } catch {
          writeFailed();
          for (const id of ids) {
            const page = pages.get(id);
            if (page) page.partial = true;
          }
          // Discard the stale copy rather than restoring old activity later.
          await Promise.allSettled(Object.keys(update).map(key => browser.storage.session.remove(key)));
        }
      });
    }, 75);
  }

  function forget(tabId) {
    automatic.discard(pages.get(tabId));
    controlRevisions.delete(tabId);
    clearGrant(tabId, pages.get(tabId));
    dirty.delete(tabId);
    pages.delete(tabId);
    queueWrite(() => browser.storage.session.remove("page:" + tabId));
  }

  function replace(tabId, page) {
    // Keep well within the extension session storage budget.
    if (!pages.has(tabId) && pages.size >= 48) {
      const oldest = pages.keys().next().value;
      forget(oldest);
      browser.action.setBadgeText({ tabId: oldest, text: "" }).catch(() => {});
    }
    page.partial ||= !access || !settingsLoaded || !sessionLoaded;
    controlRevisions.delete(tabId);
    clearGrant(tabId, pages.get(tabId));
    automatic.discard(pages.get(tabId));
    pages.set(tabId, page);
    changed(tabId);
    return page;
  }

  async function forTab(tabId, existingOnly = false) {
    const previous = pages.get(tabId);
    const tab = await browser.tabs.get(tabId);
    const site = !tab.incognito && Policy.host(tab.url);
    if (!site) return null;
    const p = pages.get(tabId);
    if (p?.site === site) return p;
    // A delayed lookup must never discard a newer page or claim a pending
    // document. A reviewed edit can only target the page already displayed.
    if (existingOnly || previous !== p) {
      throw new Error("The page or tab protections changed. Refresh and choose again.");
    }
    return replace(tabId, navigation.take(tabId,site) || Engine.page(site, true));
  }

  async function before(details) {
    if (details.tabId < 0 || details.incognito) return {};
    await ready;
    if (!settingsLoaded || !sessionLoaded) await restore();
    const { tabId } = details;
    const host = Policy.host(details.url);
    if (!host) return {};
    let p = pages.get(tabId);
    if (details.type === "main_frame") {
      // An attempted navigation expires a grant, even when no replacement
      // document is committed. Keep the current site's tab blocks and rules.
      controlRevisions.delete(tabId);
      clearGrant(tabId, p);
      automatic.pause(p);
      navigation.start(details, host, mode, !access || !settingsLoaded || !sessionLoaded, automatic.epoch());
      return {cancel:false};
    }
    const top = details.frameId === 0 && Policy.host(details.documentUrl);
    const early = navigation.resource(details,p,top);
    if (early) p = early;
    else if (!p || (!TabNavigation.conflicts(p, details) && (top ? top !== p.site : navigation.has(tabId)))) {
      try { p = await forTab(tabId); } catch { p = null; }
      // A tab lookup may lag a cached restoration. The top frame's document
      // still identifies the applicable block and saved rules. Don't apply a
      // grant from the previous site or attach this row to its timeline.
      if (top && top !== p?.site) p = Engine.page(top,true);
      if (!p) return {};
    }
    // A late top-frame request must still face the applicable protection,
    // but cannot use a different document's grant or enter its timeline.
    if (TabNavigation.conflicts(p, details)) p = Engine.page(top || p.site, true);
    const rule = rules.find(r => r.site === p.site && r.host === host)?.rule;
    const grant = p.grant;
    const event = Engine.begin(p, details, mode, rule, tabBlocks.get(tabId));
    if (grant !== p.grant) grantChanged(tabId);
    if (p === pages.get(tabId)) changed(tabId);
    return { cancel: event.action === "block" };
  }
  browser.webRequest.onBeforeRequest.addListener(before, { urls }, ["blocking"]);
  for (const [observer, phase] of [
    [browser.webRequest.onSendHeaders, "send"],
    [browser.webRequest.onResponseStarted, "response"],
    [browser.webRequest.onCompleted, "complete"],
    [browser.webRequest.onErrorOccurred, "error"],
    [browser.webRequest.onBeforeRedirect, "redirect"]
  ]) {
    observer?.addListener(details => {
      if (details.tabId < 0 || details.incognito) return;
      ready.then(() => {
        if (navigation.observe(details, phase)) return;
        const page = pages.get(details.tabId);
        if (!TabNavigation.conflicts(page, details) && Engine.finish(page, details, phase)) changed(details.tabId);
      });
    }, { urls });
  }
  browser.tabs.onRemoved.addListener(id => ready.then(() => {
    navigation.discard(id);
    forget(id);
    tabBlocks.delete(id);
    editing.delete(id);
    browser.storage.session.remove("blocks:" + id).catch(() => { storageWarning = true; });
  }));
  browser.tabs.onUpdated.addListener((id, change) => {
    if (change.url || change.status === "loading") controlRevisions.delete(id);
    if (change.status === "complete") navigation.checkCompleted(id);
    if (change.url && !Policy.host(change.url)) ready.then(() => {
      navigation.discard(id);
      forget(id);
      browser.action.setBadgeText({ tabId: id, text: "" }).catch(() => {});
    });
  }, { properties: ["url", "status"] });

  async function signal(msg, sender) {
    await ready;
    if (!sender.tab || sender.tab.incognito) return;
    const id = sender.tab.id;
    const host = Policy.host(sender.url);
    if (!host) return;
    let p = pages.get(id);
    if (msg.type === "page" && sender.frameId === 0) {
      const tab = await browser.tabs.get(id);
      if (Policy.host(tab.url) !== host) return;
      p = pages.get(id);
      if (msg.restored) navigation.discard(id);
      const candidate = navigation.take(id, host, sender.documentId);
      if (candidate || msg.restored || !p || p.site !== host || (p.documentId && sender.documentId !== p.documentId)) {
        p = replace(id, candidate || Engine.page(host, true));
      }
      p.instrumented = true;
      if (p.documentId !== sender.documentId) controlRevisions.delete(id);
      p.documentId = sender.documentId;
    } else if (msg.type === "interaction") {
      if (!automatic.interaction(p, msg, sender)) return;
      navigation.checkCompleted(id);
    } else {
      if (!p) p = await forTab(id);
      if (!p || msg.type !== "canvas" || !TabNavigation.currentBatch(p,msg)) return;
      if (sender.frameId === 0 && (p.site !== host || (p.documentId && p.documentId !== sender.documentId))) return;
      if (!Engine.canvas(p,host,msg.api,msg.count)) return;
    }
    changed(id);
    // Older Firefox supplies no documentId. Only its isolated top script
    // needs the current page ID to confirm a non-navigating download.
    if (msg.type === "page" && !sender.documentId) return p.pageId;
  }

  let edits = Promise.resolve();
  function editSettings(msg) {
    // Calculate each proposal against the previous committed settings, even
    // when two popup windows submit edits while the first write is pending.
    const task = edits.then(() => command(msg));
    edits = task.catch(() => {});
    return task;
  }
  async function saveSettings(nextMode, nextRules, site, host) {
    if (!settingsLoaded) throw new Error("Saved protection is unavailable. Retry after storage recovers.");
    await browser.storage.local.set({ mode: nextMode, rules: nextRules });
    mode = nextMode;
    rules = nextRules;
    if (!site) controlRevisions.clear();
    for (const [id, page] of pages) {
      if (page.site === site) controlRevisions.delete(id);
      if (!site || (page.site === site && page.grant?.host === host)) clearGrant(id, page);
      changed(id);
    }
  }

  function requireIdleTab(tabId) {
    if (editing.has(tabId)) throw new Error("A tab block is changing. Reopen the shield and try again.");
  }
  async function saveBlocks(tabId, blocks, review, page) {
    requireIdleTab(tabId);
    editing.add(tabId);
    const key = "blocks:" + tabId;
    try {
      if (review) requireReview(review, page);
      try {
        if (blocks.length) await browser.storage.session.set({ [key]: blocks });
        else await browser.storage.session.remove(key);
      } catch {
        controlRevisions.delete(tabId);
        throw new Error("Could not save the tab blocks. Reopen the shield to check them.");
      }
      // Keep the old protection until the change succeeds. A closed tab
      // must never regain a rule when the write completes.
      if (!editing.has(tabId)) {
        if (blocks.length) await browser.storage.session.remove(key);
        throw new Error("The tab closed during the change.");
      }
      controlRevisions.delete(tabId);
      if (blocks.length) tabBlocks.set(tabId, blocks);
      else tabBlocks.delete(tabId);
      changed(tabId);
    } finally {
      editing.delete(tabId);
    }
  }
  async function command(msg) {
    await ready;
    const { tabId, type } = msg;
    if (type === "autoSave") return automatic.configure(msg);
    if (!Number.isSafeInteger(tabId) || tabId < 0) throw new Error("Choose a browser tab.");
    if (!settingsLoaded || !sessionLoaded) await restore();
    if (["blockMatch", "removeBlock", "undoBlock", "once"].includes(type) && !sessionLoaded) {
      throw new Error("Stored tab blocks are unavailable. Retry after storage recovers.");
    }
    if (type === "once" && !settingsLoaded) throw new Error("Saved protection is unavailable.");
    if (["blockMatch", "once"].includes(type) && !await checkAccess()) {
      throw new Error("This action needs website access. Check permissions and reload.");
    }
    const reviewed = type === "removeBlock" || type === "revoke";
    if (type === "state" || reviewed) await checkAccess();
    if (type === "state") await automatic.reconcile();
    const p = await forTab(tabId, reviewed);
    const blocks = tabBlocks.get(tabId) || [];
    if (type === "removeBlock" || type === "undoBlock") {
      const block = type === "undoBlock" ? Policy.undoScope(p, msg) : msg.block;
      const existing = blocks.find(b => sameControl(b, block));
      if (!existing) throw new Error("The tab blocks changed. Refresh and choose again.");
      await saveBlocks(tabId, blocks.filter(b => b !== existing), type === "removeBlock" && msg, p);
      Policy.endCheck(p, block);
      return;
    }
    if (type === "state") {
      expireGrant(tabId, p);
      const current = p ? Engine.snapshot(p, mode) : { mode, site: "", events: [] };
      current.interactionsAvailable = automatic.interactionsAvailable(p);
      current.interactions = current.interactionsAvailable && p.interactions ? p.interactions.slice() : [];
      for (const e of current.events) e.canBlock = access && Boolean(Policy.blockScope(current.site, e));
      return {
        ...current, tabId, investigation:automatic.view(p, current), controlRevision: revisionFor(tabId), access, storageWarning,
        pageId: p?.pageId ?? null, blocks, check:p?.check,
        settingsWarning: !settingsLoaded, blocksWarning: !sessionLoaded,
        grant: p?.grant ?? null,
        rules: rules.filter(r => r.site === current.site), ruleCount: rules.length
      };
    }
    if (type === "mode" && ["standard", "strict"].includes(msg.mode)) {
      return saveSettings(msg.mode, rules);
    }
    if (type === "resetAll") {
      return saveSettings(mode, []);
    }
    if (!p || p.site !== msg.site || (msg.pageId && p.pageId !== msg.pageId)) {
      throw new Error("The page changed. Reopen the extension.");
    }
    if (type === "dismissCheck" && p.check?.undo && p.check.token === msg.token) {
      delete p.check;
      changed(tabId);
      return;
    }
    if (type === "receipt") {
      await checkAccess();
      if (pages.get(tabId) !== p) throw new Error("The page changed. Reopen the extension.");
      return Receipts.create(capture(p));
    }
    if (type === "rule") {
      const { host, rule } = msg;
      const known = p.events.some(e => e.kind === "request" && e.host === host && e.type !== "main_frame")
        || rules.some(r => r.site === p.site && r.host === host);
      if (!known || !["allow", "block", null].includes(rule)) throw new Error("Invalid site rule.");
      const next = rules.filter(r => r.site !== p.site || r.host !== host);
      if (rule) next.push({ site: p.site, host, rule });
      return saveSettings(mode, next, p.site, host);
    }
    if (type === "blockMatch" || type === "once") {
      const event = p.events.find(e => e.id === msg.eventId);
      if (blocks.some(b => Policy.matchesBlock(b, p.site, event))) {
        throw new Error("This request already has a tab block.");
      }
      if (type === "blockMatch") {
        Policy.confirmReplacement(p, msg);
        if (msg.guided && (navigation.has(tabId) || pages.get(tabId) !== p || !Policy.guidedImage(p, msg))) {
          throw new Error("This test changed. Reopen the shield and check your tab blocks.");
        }
        const block = Policy.blockScope(p.site, event);
        if (!block || p.pageId !== msg.pageId) throw new Error("Select a current resource request.");
        await saveBlocks(tabId, [...blocks, block]);
        Policy.startCheck(p, event);
        if (p.grant && Policy.matchesBlock(block, p.site, { ...p.grant, method: "GET" })) clearGrant(tabId, p);
        return;
      }
      Engine.permit(p, msg.eventId);
      grantChanged(tabId);
    } else if (type === "revoke") {
      requireIdleTab(tabId);
      requireReview(msg, p);
      if (!sameControl(p.grant, msg.grant)) throw new Error("The allowance changed. Refresh and choose again.");
      clearGrant(tabId, p);
    } else if (type === "clear") {
      requireReview(msg, p);
      TabNavigation.resetCanvas(browser.tabs, tabId, p);
      automatic.discard(p);
      p.events = [];
      delete p.check;
      p.partial = true;
      p.dropped = 0;
      controlRevisions.delete(tabId);
      clearGrant(tabId, p);
      changed(tabId);
      // A restart can happen before the next scheduled flush. Persist the
      // reset for this document without retaining grants or later activity.
      const key = "page:" + tabId;
      const { grant, ...boundary } = p;
      boundary.events = [];
      try {
        await queueWrite(async () => {
          await browser.storage.session.remove(key);
          await browser.storage.session.set({ [key]: boundary });
        });
      } catch {
        throw new Error("Could not confirm that session activity was cleared. Retry or close this browser session.");
      }
      return;
    } else throw new Error("Unknown command.");
  }

  const popup = browser.runtime.getURL("popup.html");
  const trace = browser.runtime.getURL("trace.html");
  browser.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== browser.runtime.id) return;
    if (msg.type === "traceMode" && sender.url?.split("#")[0] === trace) {
      return restore().then(() => settingsLoaded ? mode : null);
    }
    if (msg.type === "page" || msg.type === "canvas" || msg.type === "interaction") return signal(msg, sender);
    if (sender.url?.split("?")[0] === popup) {
      return ["mode", "resetAll", "rule"].includes(msg.type) ? editSettings(msg) : command(msg);
    }
  });
})();
