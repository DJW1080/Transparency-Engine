// Project the live log into local row references. Arrival times give context
// only. Page reports never contribute to a browser request's query evidence.
(() => {
  "use strict";
  const matchHints = ["exact", "sha256", "both"];

  function isMatch(testHint) {
    return matchHints.includes(testHint);
  }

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
      if (!validId(row?.id) || row.id <= last) return null;
      last = row.id;
      if (row.id > throughId) continue;
      if (row.id === anchorId) anchor = row;
      rows.push(row);
    }
    return anchor ? {anchor, rows} : null;
  }

  function hints({testHint, queryHint}) {
    const test = isMatch(testHint) || ["none", "skipped", "unchecked"].includes(testHint) ? testHint : "off";
    const query = ["possibleEmail", "none", "skipped"].includes(queryHint) ? queryHint : "off";
    return {test, query};
  }

  function addRequest(destinations, row, ref) {
    const host = row.host && Policy.canonicalHost(row.host) === row.host ? row.host : null;
    // Unsupported names have no shared identity. Numeric row IDs are distinct
    // from every string key, including a hostname made entirely of digits.
    const key = host ?? row.id;
    if (!destinations.has(key)) {
      destinations.set(key, {host, refs:[], checks:{
        exact:0, sha256:0, both:0, none:0, skipped:0, unchecked:0, off:0, possibleEmail:0
      }});
    }
    const {refs, checks} = destinations.get(key);
    const {test, query} = hints(row);
    refs.push(ref);
    checks[test]++;
    if (query === "possibleEmail") checks.possibleEmail++;
  }

  function byFrequency(a, b) {
    return b.refs.length - a.refs.length || a.refs[0].id - b.refs[0].id;
  }

  function destinations(events, throughId) {
    // The cutoff itself must still be present. It can be a page report.
    const range = retained(events, throughId, throughId);
    if (!range) return {state:"missing"};
    const hosts = new Map();
    let total = 0, matched = 0;
    for (const row of range.rows) {
      if (row.kind !== "request") continue;
      addRequest(hosts, row, {id:row.id});
      total++;
      if (isMatch(row.testHint)) matched++;
    }
    const hasMatch = group => matchHints.some(hint => group.checks[hint]);
    const groups = [...hosts.values()].sort((a, b) => hasMatch(b) - hasMatch(a) || byFrequency(a, b));
    return {state:"ok", groups, total, matched};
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
    const groups = [...destinations.values()].sort(byFrequency);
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

  globalThis.TraceReview = Object.freeze({destinations, nearby, steps, isMatch});
})();
