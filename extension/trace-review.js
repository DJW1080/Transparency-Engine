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

  function rowsThrough(events, throughId) {
    if (!Array.isArray(events) || (throughId !== 0 && !validId(throughId))) return null;
    const rows = [];
    let last = 0;
    for (const row of events) {
      if (!validId(row?.id) || row.id <= last) return null;
      last = row.id;
      if (row.id <= throughId) rows.push(row);
    }
    return rows;
  }

  // Resolve the opening range again on each call. A redirect review can use
  // the same rows even when the clock prevents a timing comparison.
  function retained(events, anchorId, throughId) {
    const rows = rowsThrough(events, throughId);
    const anchor = rows?.find(row => row.id === anchorId);
    return anchor ? {anchor, rows} : null;
  }

  function hints({testHint, queryHint}) {
    const test = isMatch(testHint) || ["none", "skipped", "unchecked"].includes(testHint) ? testHint : "off";
    const query = ["possibleEmail", "none", "skipped"].includes(queryHint) ? queryHint : "off";
    return {test, query};
  }

  function recognisedHost(host) {
    return host && Policy.canonicalHost(host) === host ? host : null;
  }

  function addRequest(destinations, row, ref) {
    const host = recognisedHost(row.host);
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

  function period(remaining, group, side, markId, kind) {
    if (!Array.isArray(group[side])) return null;
    const result = kind === "request" ? {ids:[],
      test:{exact:0, sha256:0, both:0, none:0, skipped:0, unchecked:0, off:0},
      query:{possibleEmail:0, none:0, skipped:0, off:0}} : {ids:[]};
    let last = 0;
    for (const id of group[side]) {
      const row = remaining.get(id);
      if (row?.kind !== kind || id <= last || (id < markId) !== (side === "before")) return null;
      if (kind === "request") {
        if (recognisedHost(row.host) !== group.host || row.method !== group.method || row.type !== group.type) return null;
        const {test, query} = hints(row);
        result.test[test]++;
        result.query[query]++;
      } else if (row.api !== group.api) return null;
      result.ids.push(id);
      remaining.delete(id);
      last = id;
    }
    return result;
  }

  function compared(events, comparison) {
    const missing = {state:"missing"};
    const {markId, throughId, rows, reports:reportRows} = comparison ?? {};
    const range = rowsThrough(events, throughId);
    if (!range || !validId(markId) || !Array.isArray(rows) || !Array.isArray(reportRows) ||
        (range.at(-1)?.id ?? 0) !== throughId) return missing;
    // Clear keeps numbering rows. An empty watch has no cutoff row and
    // its next arrival, if any, starts at the mark.
    if (!throughId) {
      if (events.length && events[0].id !== markId) return missing;
    } else if (markId !== throughId + 1 && !range.some(row => row.id === markId)) return missing;

    // Consume each observation exactly once across both tables and periods.
    const remaining = new Map(range.map(row => [row.id, row]));
    const groups = [], keys = new Set();
    for (const group of rows) {
      if ((group?.host !== null && typeof group?.host !== "string") || typeof group.method !== "string" ||
          typeof group.type !== "string") return missing;
      const before = period(remaining, group, "before", markId, "request");
      const after = period(remaining, group, "after", markId, "request");
      if (!before || !after) return missing;
      const firstId = before.ids[0] ?? after.ids[0];
      const host = recognisedHost(group.host);
      if (!firstId || (!host && before.ids.length + after.ids.length !== 1)) return missing;
      const {method, type} = group;
      const key = host ? JSON.stringify([host, method, type]) : firstId;
      if (keys.has(key)) return missing;
      keys.add(key);
      groups.push({firstId, host, method, type, before, after});
    }
    const reports = [];
    let previous = -1;
    for (const group of reportRows) {
      const {kind, api} = group ?? {};
      const index = TraceLog.reportIndex(kind, api);
      if (index <= previous) return missing;
      previous = index;
      const before = period(remaining, group, "before", markId, kind);
      const after = period(remaining, group, "after", markId, kind);
      if (!before || !after) return missing;
      const firstId = before.ids[0] ?? after.ids[0];
      if (!firstId) return missing;
      reports.push({kind, api, firstId, before, after});
    }
    if (remaining.size) return missing;
    const hasMatch = group => matchHints.some(hint => group.before.test[hint] || group.after.test[hint]);
    const increase = group => group.after.ids.length - group.before.ids.length;
    groups.sort((a, b) => hasMatch(b) - hasMatch(a) || increase(b) - increase(a) || a.firstId - b.firstId);
    return {state:"ok", groups, reports};
  }

  function summary(changes, incomplete = false) {
    return {changed:changes.length, firstId:changes[0]?.firstId ?? null,
      reason:changes[0]?.reason ?? null, incomplete};
  }

  function guide({groups, reports}, options) {
    const requests = [], pages = [];
    let checkGap = false, methodGap = false;
    for (const {firstId, before, after, method} of groups) {
      const sides = [before, after];
      const testGap = sides.some(({test}) => test.skipped || test.unchecked || test.off);
      const queryGap = sides.some(({query}) => query.skipped || query.off);
      if ((options.test && testGap) || (options.query && queryGap)) checkGap = true;
      if (method === "OTHER") methodGap = true;

      // A gap invalidates only that check. One-sided activity can support
      // a change in starts, never a change in matches.
      const both = before.ids.length && after.ids.length;
      const difference = Math.abs(after.ids.length - before.ids.length);
      let reason;
      if (both && options.test && !testGap && matchHints.some(key => before.test[key] !== after.test[key])) {
        reason = "test";
      } else if (both && options.query && !queryGap && before.query.possibleEmail !== after.query.possibleEmail) {
        reason = "query";
      } else if (difference) reason = "starts";
      if (reason) requests.push({firstId, reason, difference});
    }
    const priority = ["test", "query", "starts"];
    requests.sort((a, b) => priority.indexOf(a.reason) - priority.indexOf(b.reason) ||
      b.difference - a.difference || a.firstId - b.firstId);

    for (const {firstId, before, after} of reports) {
      const difference = Math.abs(after.ids.length - before.ids.length);
      if (difference) pages.push({firstId, reason:"reports", difference});
    }
    // Stable sort preserves the report table order for ties.
    pages.sort((a, b) => b.difference - a.difference);
    return {requests:summary(requests, checkGap || methodGap), reports:summary(pages), checkGap, methodGap};
  }

  const nearbyMs = 5000;
  function orderedTimes(rows) {
    let previous = -Infinity;
    for (const {time} of rows) {
      if (!Number.isSafeInteger(time) || time < previous) return false;
      previous = time;
    }
    return true;
  }

  // Work from the retained rows on every render, independently of filters
  // and marks. Only request hints can establish a query match. Arrival
  // timing is a separate reason to inspect two rows, in either order.
  function investigate(events, options) {
    const rows = rowsThrough(events, Number.MAX_SAFE_INTEGER);
    if (!rows) return {state:"missing"};
    const timed = orderedTimes(rows);
    let match, possible, request, read, near;
    for (const row of rows) {
      if (row.kind === "request") {
        request = row;
        if (options.test && isMatch(row.testHint) &&
            (options.hashTest || row.testHint === "exact")) match = row;
        if (options.query && row.queryHint === "possibleEmail") possible = row;
      } else if (row.kind === "read" && TraceLog.reportIndex("read", row.api) >= 0) {
        read = row;
      } else continue;
      if (timed && request && read && Math.abs(request.time - read.time) <= nearbyMs) near = request;
    }
    const result = {state:timed ? "ok" : "clock"};
    const lead = match || possible || near || request;
    if (lead) {
      result.requestId = lead.id;
      result.host = recognisedHost(lead.host);
      result.reason = match ? match.testHint : possible ? "possibleEmail" : near ? "nearby" : "request";
      // A stronger query hint can select an older request. Recheck its
      // own window instead of attaching an unrelated recent report.
      read = timed && rows.findLast(row => row.kind === "read" &&
        TraceLog.reportIndex("read", row.api) >= 0 && Math.abs(row.time - lead.time) <= nearbyMs);
      if (read) result.deltaMs = read.time - lead.time;
    }
    if (read) {
      result.readId = read.id;
      result.api = read.api;
    }
    return result;
  }

  function nearby(events, anchorId, throughId) {
    const range = retained(events, anchorId, throughId);
    if (!range || !["read", "call", "request"].includes(range.anchor.kind)) return {state:"missing"};
    const {anchor, rows} = range;
    if (!orderedTimes(rows)) return {state:"clock"};

    const destinations = new Map(), reads = [], calls = [];
    let total = 0;
    for (const row of rows) {
      const deltaMs = row.time - anchor.time;
      if (Math.abs(deltaMs) > nearbyMs) continue;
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

  globalThis.TraceReview = Object.freeze({destinations, compared, guide, investigate, nearby, steps, isMatch});
})();
