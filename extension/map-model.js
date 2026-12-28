// A transient index of the current popup snapshot. Keep the original rows
// so details and protections use activity IDs, never display positions.
(() => {
  "use strict";
  const positive = n => Number.isSafeInteger(n) && n > 0;

  function build(state) {
    if (!state?.pageId || typeof state.pageId !== "string" ||
        !Array.isArray(state.events) || state.events.length > 200) return null;
    const {site, pageId, access, events} = state;
    // Apply the same destination checks as Page summary. The Firefox engine
    // normally converts pending to unconfirmed when it creates a snapshot.
    let checked;
    try {
      checked = RequestInspector.summarise({site, events: events.map(e =>
        e?.outcome === "pending" ? {...e, outcome:"unconfirmed"} : e
      )});
    } catch {
      return null;
    }

    const hosts = new Map(), requests = [], reports = [];
    let previous = 0, reads = 0;
    for (const event of events) {
      // Navigation and eviction can leave gaps. Never renumber or reorder.
      if (!positive(event.id) || event.id <= previous) return null;
      previous = event.id;
      if (event.kind === "canvas") {
        if (!positive(event.count) || event.count > 10000) return null;
        // summarise checks request hosts only. A report's frame host must
        // also be a bare browser hostname before it can appear in the UI.
        if (!Policy.canonicalHost(event.host) && !(typeof event.host === "string" &&
            event.host && Policy.host("https://" + event.host) === event.host)) return null;
        reports.push(event);
        reads += event.count;
        continue;
      }
      const host = checked.requests[requests.length].host;
      if (!hosts.has(host)) hosts.set(host, {host, requests:[]});
      hosts.get(host).requests.push(event);
      requests.push(event);
    }
    return {site, pageId, access, groups:[...hosts.values()], requests, reports, reads};
  }

  // Browser correlation is already recorded by RequestInspector.capture.
  // Only connect neighbours when the earlier observation was a redirect.
  // A cached redirect remains a redirect, not evidence of a network transfer.
  function route(events, event) {
    if (!Array.isArray(events) || events.length > 200 ||
        event?.kind !== "request" || !positive(event.chain)) return [];
    const chain = events.filter(e => e?.kind === "request" && e.chain === event.chain);
    const selected = chain.indexOf(event);
    if (selected === -1 || chain.length < 2) return [];
    for (const [i, step] of chain.entries()) {
      const prev = chain[i - 1];
      if (!positive(step.hop) || !positive(step.id) ||
          (step.type === "main_frame") !== (event.type === "main_frame") ||
          (prev && (prev.id >= step.id || prev.hop >= step.hop || prev.outcome !== "redirected"))) return [];
    }
    let start = selected, end = selected;
    while (start > 0 && chain[start - 1].hop + 1 === chain[start].hop) start--;
    while (end + 1 < chain.length && chain[end].hop + 1 === chain[end + 1].hop) end++;
    return start === end ? [] : chain.slice(start, end + 1);
  }

  // Filter the destination list and its request rows together. The complete
  // snapshot still supplies redirect neighbours, page reports and receipts.
  function filter(view, mode, search) {
    const query = search.trim().toLowerCase();
    if (mode === "all" && !query) return view.groups;
    const groups = [];
    for (const {host, requests} of view.groups) {
      const context = RequestInspector.destinationContext(host, view.site);
      if (mode === "other" && context.relation !== "different") continue;
      if (query && !host.toLowerCase().includes(query) &&
          !context.company?.toLowerCase().includes(query)) continue;
      const selected = mode === "redirect" ? requests.filter(e => e.outcome === "redirected") :
        mode === "failed" ? requests.filter(e => e.outcome === "failed" || e.outcome === "cancelled") :
        requests;
      if (selected.length) groups.push({host, requests:selected});
    }
    return groups;
  }

  globalThis.MapModel = Object.freeze({build, route, filter});
})();
