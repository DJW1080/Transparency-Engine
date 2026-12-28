// A comparison belongs to one Trace watch. Only row IDs link the result to
// retained observations, whose outcomes can still change after a period ends.
(() => {
  "use strict";
  const order = ["actionOnly", "count", "outcome", "quietOnly", "varied", "pending", "inconclusive", "same"];

  function classify(ids, rows) {
    const periods = ids.map(period => period.map(id => rows.get(id)));
    if (periods.some(period => period.some(e =>
      e.outcome === "unconfirmed" || !RequestInspector.outcomes.has(e.outcome)))) return "pending";

    // Compare multisets without changing the order of the linked rows.
    const mix = entries => JSON.stringify(entries.map(RequestInspector.outcome).sort());
    const [first, second, action] = periods;
    const baseline = mix(first);
    if (baseline !== mix(second)) return "varied";
    if (!first.length) return "actionOnly";
    if (!action.length) return "quietOnly";
    if (first.length !== action.length) return "count";
    return baseline === mix(action) ? "same" : "outcome";
  }

  function compare(events, periods, gap = null) {
    const missing = {gap:gap ?? "rows", hostCount:0, groups:[]};
    if (!Array.isArray(periods) || periods.length !== 3) return missing;
    const rows = new Map();
    for (const event of events) {
      // An ambiguous ID cannot safely open either observation.
      rows.set(event.id, rows.has(event.id) ? null : event);
    }
    const seen = new Set(), patterns = new Map();
    for (const [index, ids] of periods.entries()) {
      if (!Array.isArray(ids)) return missing;
      for (const id of ids) {
        const row = rows.get(id);
        if (!Number.isSafeInteger(id) || id < 1 || seen.has(id) || row?.kind !== "request") return missing;
        seen.add(id);
        const {host, method, type} = row;
        const key = JSON.stringify([host, method, type]);
        if (!patterns.has(key)) patterns.set(key, {host, method, type, ids:[[],[],[]]});
        patterns.get(key).ids[index].push(id);
      }
    }

    const groups = [...patterns.values()], hosts = new Set();
    for (const group of groups) {
      const eligible = Policy.canonicalHost(group.host) && group.method !== "OTHER";
      if (eligible) hosts.add(group.host);
      group.kind = gap || !eligible ? "inconclusive" : classify(group.ids, rows);
    }
    groups.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) ||
      a.host.localeCompare(b.host) || a.method.localeCompare(b.method) || a.type.localeCompare(b.type));
    return {gap, hostCount:hosts.size, groups};
  }

  function create(durationMs) {
    if (![10000, 30000].includes(durationMs)) throw new RangeError("Unsupported action period");
    const intervals = [];
    let closed = 0, open = false, aborted = false, lost = false, gap = null;
    let futureStart = false;
    let boundary, latest = -Infinity;

    // A gap in the evidence still allows inspection. An interruption ends
    // collection, even if a previous gap already ruled out a finding.
    function invalidate(reason) {
      gap ??= reason;
      if (reason === "rows") {
        lost = true;
        for (const period of intervals) period.ids.length = 0;
      } else if (reason !== "document") {
        aborted = true;
        open = false;
      }
    }
    function sample(epoch, monotonic) {
      if (!Number.isFinite(epoch) || !Number.isFinite(monotonic) || epoch < latest ||
          (boundary && (monotonic < boundary.monotonic ||
            Math.abs((epoch - boundary.epoch) - (monotonic - boundary.monotonic)) > 1000))) {
        invalidate("clock");
        return false;
      }
      latest = epoch;
      boundary = {epoch, monotonic};
      return true;
    }
    function begin(epoch, monotonic) {
      if (aborted || open || closed === 3 || !sample(epoch, monotonic)) return false;
      intervals.push({start:epoch, deadline:epoch + durationMs, ids:[]});
      open = true;
      return true;
    }
    function end(epoch, monotonic) {
      if (!open) return false;
      const elapsed = monotonic - boundary.monotonic;
      if (!sample(epoch, monotonic)) return false;
      const delay = epoch - intervals[closed].deadline;
      if (delay < 0 || delay > 1000 || elapsed < durationMs || elapsed > durationMs + 1000) {
        invalidate("timer");
        return false;
      }
      open = false;
      closed++;
      return true;
    }
    function observe(id, start, received) {
      if (!intervals.length || aborted || lost) return;
      if (!Number.isFinite(received) || received < latest) {
        invalidate("clock");
        return;
      }
      latest = received;
      if (!Number.isFinite(start)) {
        gap ??= "invalid";
        return;
      }
      // The browser may report fractional milliseconds. The two boundary
      // milliseconds cannot reliably be assigned to either side.
      const time = Math.floor(start);
      if (time > received) {
        // A previous warning stays visible, but must not mask this interruption.
        futureStart = true;
        gap ??= "future";
        return;
      }
      for (const period of intervals) {
        if (time === period.start || time === period.deadline) {
          gap ??= "boundary";
          return;
        }
        if (time > period.start && time < period.deadline) {
          period.ids.push(id);
          if (period !== intervals[closed] || received > period.deadline) gap ??= "late";
          return;
        }
      }
    }
    function result(events) {
      if (closed !== 3 && !aborted) return null;
      if (closed !== 3 || lost) return {gap, hostCount:0, groups:[]};
      return compare(events, intervals.map(period => period.ids), gap);
    }
    function erase() {
      intervals.length = closed = 0;
      open = aborted = lost = futureStart = false;
      gap = null;
      boundary = undefined;
      latest = -Infinity;
    }
    return {begin, observe, end, invalidate, result, erase,
      periodOf(id) {
        const index = intervals.findIndex(period => period.ids.includes(id));
        return index < 0 ? undefined : index;
      },
      get gap() { return gap; },
      get futureStart() { return futureStart; },
      get closed() { return closed; },
      get open() { return open; },
      get aborted() { return aborted; }};
  }

  globalThis.ActionCheck = Object.freeze({compare, create});
})();
