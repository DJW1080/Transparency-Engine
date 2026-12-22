// Search detached, unexpired local saves. Only row references and the limits
// of the evidence survive the search. Opening a match requires a fresh read.
(() => {
  "use strict";

  function canonicalHost(value) {
    const name = Policy.canonicalHost(value);
    return name && Policy.host("https://" + name) === name ? name : "";
  }

  // RequestInspector already normalises supported names and numbers each
  // request in the original event array, including gaps for page signals.
  function matchingEntries(host, requests) {
    const target = canonicalHost(host);
    if (!target) throw new Error("Choose a supported destination hostname.");
    return requests.filter(entry => entry.host === target);
  }
  const matchingRows = (host, requests) => matchingEntries(host, requests).map(entry => entry.row);

  async function inspectSave(row) {
    const {id, expires, receipt} = row ?? {};
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(expires) || expires <= Date.now() ||
        !Number.isFinite(new Date(expires).getTime())) return null;
    let record;
    try { record = await ReceiptComparison.inspectOne(receipt, ""); }
    catch (error) {
      if (error instanceof ReceiptComparison.ComparisonError) return null;
      throw error;
    }
    const {site, issued, checkpoint, fingerprint, partial, warnings, requests} = record;
    // Coverage already warns for malformed names. Also exclude bare names
    // rewritten by URL, such as shortened IPv4 addresses.
    if (requests.some(e => Policy.canonicalHost(e.host) && !canonicalHost(e.host))) {
      warnings.push("Some request hostnames are unsupported and were skipped.");
    }
    const times = requests.map(e => Date.parse(e.time));
    const match = {id, expires, issued, checkpoint, fingerprint, warnings};
    return {site, match, partial, requests, first:Math.min(...times), last:Math.max(...times)};
  }

  // The visitor receives only verified, unique checkpoints. Never keep
  // request objects in a returned overview or run one search per hostname.
  async function scan(rows, visit) {
    if (!Array.isArray(rows) || rows.length > 30) throw new Error("Expected up to 30 saved receipts.");
    // Start every detached inspection before yielding. Never deduplicate by
    // an unverified checkpoint, even when the newest save appears identical.
    const inspected = await Promise.all(rows.map(inspectSave));
    const usable = inspected.filter(Boolean).sort((a,b) => b.match.id - a.match.id);
    const issues = new Map(), checkpoints = new Set(), keys = new Set();
    const ranges = [];
    let partial = 0, overlap = false;
    for (const record of usable) {
      const {site, match, first, last} = record;
      if (checkpoints.has(match.checkpoint)) continue;
      checkpoints.add(match.checkpoint);
      keys.add(match.fingerprint);
      if (record.partial) partial++;
      for (const text of match.warnings) {
        if (!issues.has(text)) issues.set(text, []);
        issues.get(text).push(match.id);
      }
      if (ranges.some(prev => prev.first <= last && first <= prev.last)) overlap = true;
      ranges.push({first, last});
      visit(record);
    }

    const warnings = [...issues].map(([text, ids]) =>
      (ids.length === 1 ? "Receipt " : "Receipts ") + ids.join(", ") + " · " + text);
    if (keys.size > 1) warnings.push("The signing keys differ across the checked receipts.");
    if (overlap) warnings.push("Request time ranges overlap. The same activity may appear in several receipts.");
    return {total:inspected.length, checked:checkpoints.size, unavailable:inspected.length - usable.length,
      duplicates:usable.length - checkpoints.size, partial, warnings};
  }

  // Outcomes partition the rows. A single row may also support several
  // observations, or have no explicit send or response stage in an older save.
  const observations = {
    prepared: e => e.sendStage === true,
    response: e => e.responseStage === true,
    cache: e => e.fromCache === true || e.outcome === "cached",
    noStage: e => e.sendStage !== true && e.responseStage !== true
  };
  const observationKeys = Object.keys(observations);

  function inBucket(entry, section, key) {
    if (entry?.kind !== "request" || !RequestInspector.outcomes.has(entry.outcome)) return false;
    if (section === "outcomes") return entry.outcome === key;
    return section === "observations" && typeof key === "string" &&
      Object.hasOwn(observations, key) && observations[key](entry);
  }

  const buckets = keys => Object.fromEntries(Array.from(keys, key => [key, []]));
  const lexical = (a,b) => a < b ? -1 : a > b ? 1 : 0;

  function addRow(group, id, entry, outcome) {
    const ref = {id, row:entry.row};
    (group.outcomes[outcome] ??= []).push(ref);
    for (const key of observationKeys) {
      if (inBucket(entry, "observations", key)) group.observations[key].push(ref);
    }
  }

  function addEvidence(groups, site, id, entry) {
    const {method, type} = entry;
    const tuple = JSON.stringify([site, method, type]);
    if (!groups.has(tuple)) {
      groups.set(tuple, {site, method, type, outcomes:buckets(RequestInspector.outcomes.keys()),
        observations:buckets(observationKeys)});
    }
    // scan visits newest saves first, and entries retain signed row order.
    addRow(groups.get(tuple), id, entry, entry.outcome);
  }

  // Include verified zeroes only when someone opens the page's comparison.
  async function choices(host, site, rows) {
    if (!canonicalHost(host) || !canonicalHost(site)) throw new Error("Choose supported hostnames.");
    const saves = [];
    await scan(rows, record => {
      if (record.site !== site) return;
      const {id, checkpoint, issued, expires} = record.match;
      saves.push({id, checkpoint, issued, expires, partial:record.partial, rows:matchingRows(host, record.requests)});
    });
    return saves;
  }

  function projectPair(host, aId, bId, comparison) {
    function side(id, entries) {
      const data = {id, total:entries.length, outcomes:{}, observations:buckets(observationKeys)};
      for (const entry of entries) addRow(data, id, entry, RequestInspector.outcome(entry));
      return data;
    }
    // Preserve the whole-receipt limits, ordering and exact outcome mix.
    const groups = comparison.groups.filter(g => g.host === host).map(({method, type, kind, a, b}) =>
      ({method, type, kind, a:side(aId,a), b:side(bId,b)}));
    return {site:comparison.site, host, warnings:comparison.warnings, groups};
  }

  async function find(value, rows) {
    const host = canonicalHost(value);
    if (!host) throw new Error("Choose a supported destination hostname.");
    const sites = new Map(), groups = new Map();
    let matchCount = 0, rowCount = 0;
    const coverage = await scan(rows, ({site, match, requests}) => {
      const entries = matchingEntries(host, requests);
      if (!entries.length) return;
      match.rows = entries.map(e => e.row);
      for (const entry of entries) addEvidence(groups, site, match.id, entry);
      if (!sites.has(site)) sites.set(site, {site, matches:[]});
      sites.get(site).matches.push(match);
      matchCount++;
      rowCount += match.rows.length;
    });
    return {...coverage, host, matchCount, rowCount,
      groups:[...groups.values()].sort((a,b) => lexical(a.site,b.site) ||
        lexical(a.method,b.method) || lexical(a.type,b.type)),
      sites:[...sites.values()].sort((a,b) => a.site.localeCompare(b.site))};
  }

  async function recurring(rows) {
    const pages = new Set(), hosts = new Map();
    const coverage = await scan(rows, ({site, requests}) => {
      pages.add(site);
      const seen = new Set();
      for (const request of requests) {
        const host = canonicalHost(request.host);
        if (!host) continue;
        if (!hosts.has(host)) hosts.set(host, {sites:new Set(), matchCount:0, rowCount:0});
        const item = hosts.get(host);
        item.sites.add(site);
        item.rowCount++;
        if (!seen.has(host)) item.matchCount++;
        seen.add(host);
      }
    });
    const destinations = [];
    for (const [host, {sites, matchCount, rowCount}] of hosts) {
      if (sites.size >= 2) destinations.push({host, pageCount:sites.size, matchCount, rowCount});
    }
    destinations.sort((a,b) => b.pageCount - a.pageCount || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
    return {...coverage, pageCount:pages.size, destinations};
  }

  globalThis.DestinationHistory = Object.freeze({canonicalHost, matchingEntries, matchingRows, inBucket,
    find, recurring, choices, projectPair});
})();
