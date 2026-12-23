// Project the live log into local row references. Arrival times give context
// only. Page reports never contribute to a browser request's query evidence.
(() => {
  "use strict";

  function validId(id) {
    return Number.isSafeInteger(id) && id > 0;
  }

  // Resolve the opening range again on each call. A redirect review can use
  // the same rows even when the clock prevents a timing comparison.
  function retained(events, anchorId, throughId) {
    if (!Array.isArray(events) || !validId(anchorId) || !validId(throughId)) return null;
    const rows = [];
    let anchor, last = 0;
    for (const row of events) {
      if (!validId(row?.id)) return null;
      if (row.id > throughId) continue;
      if (row.id <= last) return null;
      last = row.id;
      if (row.id === anchorId) anchor = row;
      rows.push(row);
    }
    return anchor ? {anchor, rows} : null;
  }

  function hint(value, match) {
    return value === match || value === "none" || value === "skipped" ? value : "off";
  }

  function hints(row) {
    return {test:hint(row.testHint, "exact"), query:hint(row.queryHint, "possibleEmail")};
  }

  function addRequest(destinations, row, ref) {
    const host = row.host && Policy.canonicalHost(row.host) === row.host ? row.host : null;
    // Unsupported names have no shared identity. Numeric row IDs are distinct
    // from every string key, including a hostname made entirely of digits.
    const key = host ?? row.id;
    if (!destinations.has(key)) {
      destinations.set(key, {host, refs:[], checks:{exact:0, none:0, skipped:0, off:0, possibleEmail:0}});
    }
    const {refs, checks} = destinations.get(key);
    const {test, query} = hints(row);
    refs.push(ref);
    checks[test]++;
    if (query === "possibleEmail") checks.possibleEmail++;
  }

  function nearby(events, anchorId, throughId) {
    const range = retained(events, anchorId, throughId);
    if (!range || !["read", "call", "request"].includes(range.anchor.kind)) return {state:"missing"};
    const {anchor, rows} = range;
    let previous = -Infinity;
    for (const {time} of rows) {
      if (!Number.isSafeInteger(time) || time < previous) return {state:"clock"};
      previous = time;
    }

    const destinations = new Map(), reads = [], calls = [];
    let total = 0;
    for (const row of rows) {
      const deltaMs = row.time - anchor.time;
      if (Math.abs(deltaMs) > 5000) continue;
      const ref = {id:row.id, deltaMs};
      if (anchor.kind === "request") {
        if (row.kind === "read") reads.push(ref);
        else if (row.kind === "call") calls.push(ref);
        else continue;
      } else {
        if (row.kind !== "request") continue;
        addRequest(destinations, row, ref);
      }
      total++;
    }
    const groups = [...destinations.values()].sort((a, b) =>
      b.refs.length - a.refs.length || a.refs[0].id - b.refs[0].id);
    return {state:"ok", groups, reads, calls, total};
  }

  // The browser chain can extend beyond the nearby window. Only a recorded
  // redirect allows another step, even when some hops have been discarded.
  function steps(events, requestId, throughId) {
    const range = retained(events, requestId, throughId);
    const unavailable = {state:"unavailable", steps:[], nextUnknown:false};
    if (range?.anchor.kind !== "request" || !validId(range.anchor.chain)) return unavailable;

    const observed = [];
    let previousHop = 0, redirected = false;
    for (const row of range.rows) {
      if (row.kind !== "request" || row.chain !== range.anchor.chain) continue;
      const {id, hop} = row;
      if (!validId(hop) || hop <= previousHop || (previousHop > 0 && !redirected)) return unavailable;
      observed.push({id, hop, missingBefore:hop > previousHop + 1, ...hints(row)});
      previousHop = hop;
      redirected = row.outcome === "redirected";
    }
    return {state:"ok", steps:observed, nextUnknown:redirected};
  }

  globalThis.TraceReview = Object.freeze({nearby, steps});
})();
