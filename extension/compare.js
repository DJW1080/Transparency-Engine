// Compare signed observations in memory. A request count includes each
// redirect step and cached response. It is never a count of deliveries.
(() => {
  "use strict";
  class ComparisonError extends Error {}
  const methods = new Set(["GET","HEAD","POST","PUT","DELETE","PATCH","OPTIONS","CONNECT","TRACE","OTHER"]);
  const modes = new Set(["standard","strict"]);
  const order = ["changed","onlyB","onlyA","varied","same"];

  // Take detached copies before yielding. Verification and grouping must see
  // exactly the same objects, even if the user replaces a selection meanwhile.
  function copy(record, label) {
    if (!Array.isArray(record?.snapshot?.events) || record.snapshot.events.length > 200) {
      throw new ComparisonError(label + " needs a signed receipt with up to 200 entries.");
    }
    let result, size;
    try {
      result = structuredClone(record);
      size = new TextEncoder().encode(JSON.stringify(result)).byteLength;
    } catch {
      throw new ComparisonError(label + " could not be read as a receipt.");
    }
    if (size > 2_000_000) throw new ComparisonError(label + " exceeds the 2 MB receipt limit.");
    return result;
  }

  async function verify(receipt, label) {
    try { await Receipts.verify(receipt); }
    catch { throw new ComparisonError(label + " could not be verified. Choose the original signed receipt."); }
  }

  // Reject ambiguous dates and calendar rollovers that Date.parse accepts.
  function utc(value) {
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return NaN;
    const time = Date.parse(value);
    const normal = value.length === 20 ? value.slice(0, -1) + ".000Z" : value;
    return Number.isFinite(time) && new Date(time).toISOString() === normal ? time : NaN;
  }

  function inspect({snapshot, issuedAt}, label, warnings) {
    const invalid = new ComparisonError(label + " is signed, but its data cannot be compared.");
    const site = Policy.canonicalHost(snapshot.site);
    if (!site || Policy.host("https://" + site) !== site) {
      throw new ComparisonError(label + " has an unsupported site hostname.");
    }
    const issued = utc(issuedAt);
    const {version, browser, mode, policyVersion, identificationVersion, dropped} = snapshot;
    const flags = [snapshot.fullHostAccess, snapshot.access, snapshot.instrumented, snapshot.partial];
    if (!Number.isFinite(issued) ||
        flags.some(v => v !== undefined && typeof v !== "boolean") ||
        (dropped !== undefined && (!Number.isSafeInteger(dropped) || dropped < 0)) ||
        (identificationVersion !== undefined && (!Number.isSafeInteger(identificationVersion) || identificationVersion < 1)) ||
        (mode !== undefined && !modes.has(mode)) ||
        (browser !== undefined && !["Chrome", "Microsoft Edge", "Firefox"].includes(browser)) ||
        [version, policyVersion].some(v => v !== undefined &&
          (typeof v !== "string" || !/^[a-z0-9._-]{1,64}$/i.test(v)))) throw invalid;

    let requests;
    try { ({requests} = RequestInspector.summarise(snapshot)); }
    catch { throw invalid; }
    const warn = text => warnings.push(label ? label + " · " + text : text);
    for (const gap of RequestInspector.coverage(snapshot)) warn(gap);
    if ([browser, version, mode, snapshot.partial, snapshot.instrumented,
      snapshot.fullHostAccess ?? snapshot.access, dropped, identificationVersion].includes(undefined)) {
      warn("Some coverage or request details are unknown in this receipt.");
    }
    let first = Infinity, last = -Infinity, clock = false;
    for (const entry of requests) {
      const {time, method, type, status} = entry;
      const at = utc(time);
      if (!Number.isFinite(at) || !methods.has(method) || !/^[a-z][a-z0-9_]{0,63}$/.test(type) ||
          (status !== undefined && (!Number.isInteger(status) || status < 100 || status > 999)) ||
          (entry.fromCache !== undefined && typeof entry.fromCache !== "boolean") ||
          [entry.chain, entry.hop].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 1)) ||
          (entry.mode !== undefined && !modes.has(entry.mode))) throw invalid;
      if (at < last || at > issued) clock = true;
      first = Math.min(first, at);
      last = Math.max(last, at);
    }
    if (clock) warn("Request times are out of order or later than export. Check the device clock.");
    if (!requests.length) warn("No requests were recorded. This does not establish inactivity.");
    if (mode && requests.some(e => e.mode && e.mode !== mode)) warn("A request used a different mode from the export.");
    if (requests.some(e => e.method === "OTHER")) warn("OTHER can combine different request methods.");
    return {site, requests, first, last, issued};
  }

  async function inspectOne(record, label = "Receipt") {
    const receipt = copy(record, label);
    await verify(receipt, label);
    const warnings = [];
    const {site, issued, requests} = inspect(receipt, label, warnings);
    const {snapshot, checkpoint, fingerprint} = receipt;
    const partial = snapshot.partial === true || snapshot.fullHostAccess === false || snapshot.access === false;
    return {site, issued, requests, warnings, checkpoint, fingerprint, partial};
  }

  // Keep the original rows in signed order, but compare the mix independently
  // of order. Share the inspector's labels for status and cached redirects.
  function mix(entries) {
    return JSON.stringify(entries.map(RequestInspector.outcome).sort());
  }

  function groupRows(a, b, repeat) {
    const map = new Map();
    const sides = repeat ? {a,repeat,b} : {a,b};
    for (const [side, entries] of Object.entries(sides)) {
      for (const entry of entries) {
        const {host, method, type} = entry;
        const key = JSON.stringify([host, method, type]);
        if (!map.has(key)) map.set(key, {host, method, type, a:[], b:[], ...(repeat && {repeat:[]})});
        map.get(key)[side].push(entry);
      }
    }
    const groups = [...map.values()];
    for (const group of groups) {
      // A pattern can vary before the user makes any change. Even a group
      // seen only on the repeat matters, despite matching absences in A and B.
      const baseline = mix(group.a);
      group.kind = repeat && baseline !== mix(group.repeat) ? "varied" :
        !group.a.length ? "onlyB" : !group.b.length ? "onlyA" :
        baseline === mix(group.b) ? "same" : "changed";
    }
    return groups.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) ||
      x.host.localeCompare(y.host) || x.method.localeCompare(y.method) || x.type.localeCompare(y.type));
  }

  async function compare(a, b, repeat) {
    const records = [["A",copy(a,"A")]];
    if (repeat !== undefined) records.push(["Repeat",copy(repeat,"Repeat")]);
    records.push(["B",copy(b,"B")]);
    await Promise.all(records.map(([label,record]) => verify(record,label)));
    const distinct = select => new Set(records.map(([,record]) => select(record))).size;
    if (distinct(r => r.checkpoint) !== records.length) throw new ComparisonError("Choose different receipts for every visit.");
    const warnings = [];
    const visits = records.map(([label,record]) => ({label,...inspect(record,label,warnings)}));
    const first = visits[0];
    if (visits.some(v => v.site !== first.site)) throw new ComparisonError("Choose receipts for the same exact site hostname.");
    if (distinct(r => r.fingerprint) > 1) warnings.push("The signing keys differ. The receipts may come from different profiles.");
    for (const [key, name] of [["browser", "Browser labels"], ["version", "Extension versions"],
      ["policyVersion", "Policy versions"], ["mode", "Protection modes at export"]]) {
      if (distinct(r => r.snapshot[key]) > 1) warnings.push(name + " differ or one was not recorded.");
    }
    const overlaps = [];
    for (const [i,next] of visits.entries()) {
      const prior = visits[i-1];
      if (prior && prior.issued > next.issued) {
        warnings.push(next.label + " was issued before " + prior.label + ". Check the order and device clocks.");
      }
      for (const prev of visits.slice(0,i)) {
        const pair = prev.label + " and " + next.label;
        if (prev.issued === next.issued) warnings.push(pair + " have the same issue time. Their order is unknown.");
        if (prev.first <= next.last && next.first <= prev.last) {
          overlaps.push(pair);
        } else if (prev.first > next.last && prev.requests.length && next.requests.length) {
          warnings.push(pair + " · Recorded requests run in the opposite order. Check which visit came first.");
        }
      }
    }
    if (overlaps.length) warnings.push("Request time ranges overlap (" + overlaps.join(", ") +
      "). The same activity may appear twice. These times do not define separate visits.");
    const groups = groupRows(first.requests, visits.at(-1).requests, visits.length === 3 ? visits[1].requests : undefined);
    return {site:first.site, warnings, groups};
  }
  globalThis.ReceiptComparison = Object.freeze({compare, inspectOne, ComparisonError});
})();
