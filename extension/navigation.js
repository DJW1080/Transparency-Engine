// Requests can start without a document ever replacing the one on screen.
// Keep the candidate and its redirects apart from the active tab timeline.
// Candidates contain only redacted observations and never enter session storage.
(() => {
  "use strict";
  function create(engine, {tabs, pages, changed} = {}) {
    const pending = new Map();
    function discard(id) {
      const item = pending.get(id);
      if (item) clearTimeout(item.timer);
      pending.delete(id);
    }
    function resume(id, item) {
      if (pending.get(id) !== item) return;
      discard(id);
      if (pages?.has(id)) changed(id);
    }
    // A download can complete with 200 and never send a new page signal.
    // Give a normal commit priority, then require a reply from the *old*
    // top document. A same-host tab URL alone cannot confirm a download.
    function checkCompleted(id) {
      const item = pending.get(id);
      const active = pages?.get(id);
      if (!item?.completed || !active?.instrumented || item.timer) return;
      const {documentId, pageId} = active;
      item.timer = setTimeout(async () => {
        let timeout;
        try {
          const tab = await tabs.get(id);
          if (tab.incognito || tab.status === "loading" || tab.pendingUrl || Policy.host(tab.url) !== active.site ||
              pending.get(id) !== item || pages.get(id) !== active) return;
          const match = await Promise.race([
            documentId ? tabs.sendMessage(id, {type:"checkDocument"}, {frameId:0, documentId}) :
              tabs.sendMessage(id, {type:"checkPage"}, {frameId:0}),
            new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); })
          ]);
          if (pages.get(id) === active && documentId === active.documentId &&
              (documentId ? match === true : pageId && match === pageId)) resume(id, item);
        } catch {
          // No reply is not evidence that the old page survived.
        } finally {
          clearTimeout(timeout);
          item.timer = undefined;
        }
      }, 250);
    }
    function start(details, host, mode, partial, autoEpoch) {
      const {tabId, requestId} = details;
      const next = engine.page(host, partial);
      const previous = pending.get(tabId)?.page;
      RequestInspector.navigation(next, previous, details);
      // A redirect must not carry earlier activity across the opt-in boundary.
      if (autoEpoch && (!next.events.length || previous?.autoEpoch === autoEpoch)) next.autoEpoch = autoEpoch;
      engine.begin(next, details, mode);
      discard(tabId);
      if (pending.size >= 48) discard(pending.keys().next().value);
      pending.set(tabId, {page:next, requestId});
    }
    function observe(details, phase) {
      const item = pending.get(details.tabId);
      if (!item) return false;
      if (details.type !== "main_frame") {
        if (conflicts(item.page, details)) return false;
        return engine.finish(item.page, details, phase);
      }
      if (details.requestId !== item.requestId) return false;
      if (engine.finish(item.page, details, phase)) {
        if (phase === "error" || details.statusCode === 204 || details.statusCode === 205) {
          resume(details.tabId, item);
        } else if (phase === "complete") {
          item.completed = true;
          checkCompleted(details.tabId);
        }
      }
      return true;
    }
    // Some browser requests precede the new document's content script and
    // even the tab URL update. Keep those rows provisional until confirmation.
    function resource(details, active, top) {
      const candidate = pending.get(details.tabId)?.page;
      if (!candidate) return;
      const {documentId, frameId} = details;
      if (frameId === 0) {
        if (top && top !== candidate.site) return;
        if (documentId && active?.documentId === documentId) return;
        if ((top && top !== active?.site) || (active?.documentId && documentId)) {
          if (!documentId || !candidate.documentId || documentId === candidate.documentId) {
            if (documentId) candidate.documentId = documentId;
            return candidate;
          }
        }
      }
      // No reliable document identity. The active tab still decides protection,
      // but coverage of the incoming page cannot be assumed complete.
      if (active) candidate.partial = true;
    }
    function take(tabId, host, documentId) {
      const candidate = pending.get(tabId)?.page;
      if (!candidate || candidate.site !== host) return;
      discard(tabId);
      if (candidate.documentId && documentId && candidate.documentId !== documentId) {
        return engine.page(host,true);
      }
      return candidate;
    }
    return {
      start, observe, take, resource, has: id => pending.has(id), discard, checkCompleted,
      markGap() {
        for (const {page} of pending.values()) {
          page.partial = true;
          delete page.autoEpoch;
        }
      }
    };
  }

  // Only the top frame's document ID is comparable with the tab's page.
  // Older Firefox versions have no IDs and retain the host-based fallback.
  function conflicts(page, details) {
    return details.type !== "main_frame" && details.frameId === 0 &&
      page?.documentId && details.documentId && details.documentId !== page.documentId;
  }

  // Reset each frame's queue. The timestamp covers frames which have not
  // received the reset yet, including a first batch already in flight.
  function resetCanvas(tabs, tabId, page) {
    page.canvasSince = Date.now();
    page.canvasEpoch = crypto.randomUUID();
    tabs.sendMessage?.(tabId, {type:"resetCanvas", epoch:page.canvasEpoch}).catch(() => {});
  }
  function currentBatch(page, msg) {
    if (msg.epoch) return msg.epoch === page.canvasEpoch;
    return page.canvasSince === undefined ||
      (Number.isFinite(msg.started) && msg.started > page.canvasSince);
  }
  globalThis.TabNavigation = Object.freeze({create, conflicts, resetCanvas, currentBatch});
})();
