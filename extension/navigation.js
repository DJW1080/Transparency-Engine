// Requests can start without a document ever replacing the one on screen.
// Keep the candidate and its redirects apart from the active tab timeline.
// Candidates contain only redacted observations and never enter session storage.
(() => {
  "use strict";
  function create(engine) {
    const pending = new Map();
    function start(details, host, mode, partial, autoEpoch) {
      const {tabId, requestId} = details;
      const next = engine.page(host, partial);
      const previous = pending.get(tabId)?.page;
      RequestInspector.navigation(next, previous, details);
      // A redirect must not carry earlier activity across the opt-in boundary.
      if (autoEpoch && (!next.events.length || previous?.autoEpoch === autoEpoch)) next.autoEpoch = autoEpoch;
      engine.begin(next, details, mode);
      pending.delete(tabId);
      if (pending.size >= 48) pending.delete(pending.keys().next().value);
      pending.set(tabId, {page:next, requestId});
    }
    function observe(details, phase) {
      const item = pending.get(details.tabId);
      if (!item) return false;
      if (details.type !== "main_frame") {
        if (details.frameId === 0 && details.documentId && item.page.documentId &&
            details.documentId !== item.page.documentId) return false;
        return engine.finish(item.page, details, phase);
      }
      if (details.requestId !== item.requestId) return false;
      if (engine.finish(item.page, details, phase) &&
          (phase === "error" || details.statusCode === 204 || details.statusCode === 205)) {
        pending.delete(details.tabId);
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
      pending.delete(tabId);
      if (candidate.documentId && documentId && candidate.documentId !== documentId) {
        return engine.page(host,true);
      }
      return candidate;
    }
    return {
      start, observe, take, resource, has: id => pending.has(id), discard: id => pending.delete(id),
      markGap() {
        for (const {page} of pending.values()) {
          page.partial = true;
          delete page.autoEpoch;
        }
      }
    };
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
  globalThis.TabNavigation = Object.freeze({create, resetCanvas, currentBatch});
})();
