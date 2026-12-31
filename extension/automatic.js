// Both background scripts call this after batching ordinary observations.
// Only a new navigation started under an explicit save preference can
// become a persistent report.
(() => {
  "use strict";
  // The old opt-in did not cover interaction times. Upgrades start off.
  const key = "automaticReportsV2";
  const periods = [1, 7, 30];
  const empty = {findings:[], total:0};

  function create({api, pages, snapshot, allowed, changed}) {
    let days = 0, revision = "", unavailable = false, changing = false;
    const jobs = new Map();
    const results = new WeakMap();
    const ready = api.storage.local.get(key).then(data => {
      const pref = data[key];
      if (pref === undefined) return;
      if (![0, ...periods].includes(pref?.days) || typeof pref.revision !== "string" || !pref.revision) {
        unavailable = true;
        return;
      }
      days = pref.days;
      revision = pref.revision;
    }).catch(() => { unavailable = true; });

    function cancel(id) {
      const job = jobs.get(id);
      if (job) clearTimeout(job.timer);
      jobs.delete(id);
    }
    function reset() {
      for (const id of jobs.keys()) cancel(id);
    }
    // A suspended worker can miss history broadcasts. Rebuild the small
    // page/expiry index on startup, then invalidate it on any database change.
    let historyIndex;
    const savedKey = p => p.autoResult === "saved" ?
      (p.actionSupplement ? p.pageId + "-action" : p.pageId) :
      p.actionSupplement && !p.autoResult ? p.pageId : null;
    function retire(tabId, p) {
      cancel(p);
      p.autoResult = "removed";
      delete p.actionSupplement;
      delete p.awaitingAction;
      changed(tabId);
    }
    async function reconcile() {
      const history = globalThis.SnapshotHistory;
      if (!history?.automaticPages) return;
      const saved = [];
      for (const [tabId, p] of pages) {
        const key = savedKey(p);
        if (key && p.autoEpoch) saved.push({tabId, p, key});
      }
      if (!saved.length) return;
      const query = historyIndex ??= history.automaticPages();
      let entries;
      try { entries = await query; }
      catch {
        if (query === historyIndex) historyIndex = undefined;
        return; // The transactional parent check still protects every save.
      }
      if (query !== historyIndex) return;
      for (const {tabId, p, key} of saved) {
        if (pages.get(tabId) === p && savedKey(p) === key && !(entries.get(key) > Date.now())) {
          retire(tabId, p);
        }
      }
    }
    globalThis.SnapshotHistory?.onChange?.(() => {
      historyIndex = undefined;
      void reconcile();
    });
    function epoch() {
      return days && !changing && !unavailable && allowed() ? revision : null;
    }
    function interactionsAvailable(p) {
      return Boolean(p?.instrumented && typeof p.documentId === "string" && p.documentId && allowed());
    }
    function interaction(p, msg, sender) {
      // Keep the timestamp from the isolated script so an asynchronous
      // message cannot move an interaction after a request initiated nearby.
      if (!interactionsAvailable(p) || sender.frameId !== 0 || sender.documentId !== p.documentId ||
          sender.documentLifecycle && sender.documentLifecycle !== "active" ||
          p.site !== Policy.host(sender.url) || msg.epoch !== p.canvasEpoch) return false;
      const {kind, started} = msg;
      const now = Date.now();
      if (!["click", "submit"].includes(kind) || !Number.isSafeInteger(started) ||
          started > now || now - started > 5000) return false;
      const recent = p.interactions ??= [];
      if (started < Date.parse(recent.at(-1)?.time) ||
          recent.some(action => action.kind === kind && started - Date.parse(action.time) < 250)) return false;
      recent.push({kind, time:new Date(started).toISOString()});
      if (recent.length > 8) recent.shift();
      return true;
    }
    async function configure(msg) {
      await ready;
      if (changing || msg.revision !== revision || ![0, ...periods].includes(msg.days)) {
        throw new Error("Review the current auto-save setting and try again.");
      }
      changing = true;
      reset();
      try {
        const next = {days:msg.days, revision:crypto.randomUUID()};
        await api.storage.local.set({[key]:next});
        days = next.days;
        revision = next.revision;
        unavailable = false;
      } catch {
        unavailable = true;
        throw new Error("Could not save this setting. Check browser storage and try again.");
      } finally {
        changing = false;
        api.runtime.sendMessage?.({type:"activityChanged"}).catch(() => {});
      }
    }
    function inspect(snap) {
      if (!snap?.events.length) return empty;
      try { return Investigation.analyse(snap); }
      catch { return {...empty, error:true}; }
    }
    function view(page, snap) {
      const eligible = epoch();
      const status = unavailable ? "unavailable" : !days ? "off" : !eligible ? "paused" :
        !page || page.autoEpoch !== eligible ? "next" : page.autoResult ||
        (jobs.has(page) ? "pending" : "ready");
      const result = page && results.get(page);
      const awaitingAction = status === "saved" && page?.awaitingAction === true;
      return {...(result || inspect(snap)), status, days, revision, awaitingAction};
    }

    function eligible(tabId, p) {
      return p.autoEpoch && p.autoEpoch === epoch() && pages.get(tabId) === p &&
        p.instrumented && !p.autoResult;
    }
    async function current(tabId, p) {
      const tab = await api.tabs.get(tabId);
      if (tab.incognito || Policy.host(tab.url) !== p.site ||
          !await api.permissions.contains({origins:["http://*/*", "https://*/*"]})) return false;
      if (p.documentId) {
        let timeout;
        const matches = await Promise.race([
          api.tabs.sendMessage(tabId, {type:"checkDocument"}, {documentId:p.documentId, frameId:0}),
          new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); })
        ]).finally(() => clearTimeout(timeout));
        if (matches !== true) return false;
      }
      return eligible(tabId, p);
    }
    function hasAction(snap) {
      return snap.interactions?.length && Investigation.stories(snap).some(s => s.requests.length);
    }
    function awaitNextAction(p) {
      cancel(p);
      p.autoResult = "saved";
      p.awaitingAction = true;
      delete p.actionSupplement;
    }
    async function finish(tabId, p, job) {
      const valid = () => jobs.get(p) === job && eligible(tabId, p);
      if (!valid()) { cancel(p); return; }
      job.signing = true;
      let status = "failed";
      try {
        if (!await current(tabId, p) || !valid()) return;
        const snap = snapshot(p);
        // Keep only actions with retained evidence. Empty markers have no
        // requests or reports in their intervals, so dropping them cannot
        // move an observed row between actions.
        if (snap.interactions) {
          const kept = Investigation.relevantInteractions(snap);
          if (kept.length) snap.interactions = kept;
          else delete snap.interactions;
        }
        if (p.actionSupplement && !hasAction(snap)) {
          awaitNextAction(p);
          changed(tabId);
          return;
        }
        const summary = inspect(snap);
        if (summary.error || !summary.total) return;
        snap.investigation = {version:1, automatic:true, findings:summary.findings, total:summary.total};
        const record = await Receipts.create(snap);
        if (!valid() || !await current(tabId, p) || !valid()) return;
        const pageId = p.actionSupplement ? p.pageId + "-action" : p.pageId;
        await SnapshotHistory.save(record, days, {pageId, valid,
          ...(p.actionSupplement ? {parentPage:p.pageId} : {})});
        historyIndex = undefined;
        if (!valid()) return;
        // If a page was already saved before the user could interact,
        // allow at most one subsequent action with an observed request.
        p.awaitingAction = !p.actionSupplement && interactionsAvailable(p) &&
          !hasAction(snap);
        status = "saved";
      } catch (error) {
        if (error?.message?.startsWith("History is full")) status = "full";
        if (error?.code === "parent-removed" && valid()) retire(tabId, p);
      } finally {
        if (jobs.get(p) === job) {
          jobs.delete(p);
          if (pages.get(tabId) === p) {
            p.autoResult = status;
            changed(tabId);
          }
        }
      }
    }

    function batch(tabId, p) {
      // Keep findings out of session storage. A view can reconstruct them
      // from the bounded rows immediately after a worker restart.
      const current = snapshot(p);
      const investigation = inspect(current);
      // Eviction can remove the entire action window while the quiet timer
      // runs. Never substitute an unrelated page finding for an action.
      if (p.actionSupplement && !p.autoResult && !hasAction(current)) awaitNextAction(p);
      if (p.awaitingAction && p.autoResult === "saved" && p.autoEpoch && p.autoEpoch === epoch() && hasAction(current)) {
        p.awaitingAction = false;
        p.actionSupplement = true;
        delete p.autoResult;
      }
      results.set(p, investigation);
      if (!eligible(tabId, p) || !investigation.total) { cancel(p); return; }
      const job = jobs.get(p) || {deadline:Date.now() + 12000};
      if (job.signing) return;
      if (job.timer) clearTimeout(job.timer);
      jobs.set(p, job);
      const delay = Math.max(0, Math.min(2000, job.deadline - Date.now()));
      job.timer = setTimeout(() => finish(tabId, p, job), delay);
    }
    function discard(page) {
      if (!page) return;
      cancel(page);
      results.delete(page);
      delete page.autoEpoch;
      delete page.interactions;
      delete page.awaitingAction;
      delete page.actionSupplement;
    }
    return {ready, configure, epoch, batch, view, interaction, interactionsAvailable, reconcile, pause:cancel,
      discard, reset, invalidate:page => results.delete(page)};
  }
  globalThis.AutoReview = Object.freeze({create});
})();
