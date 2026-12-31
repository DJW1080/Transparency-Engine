// Derive review suggestions from the same retained rows in the background
// and the inspector. Never trust labels, links or explanations in an import.
(() => {
  "use strict";
  const priority = ["endpoint", "redirect", "write", "listed", "nearby", "canvas", "repeat"];
  const areas = new Set(["Identity matching", "Measurement", "Advertising", "Tag loading"]);
  const writes = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  const reads = new Set(["toDataURL", "toBlob", "getImageData"]);
  const utc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;
  const token = value => typeof value === "string" && value.length > 0 && value.length <= 64;
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const empty = () => ({findings:[], total:0});

  function rank(a, b) {
    return priority.indexOf(a.kind) - priority.indexOf(b.kind) || b.ids.at(-1) - a.ids.at(-1);
  }

  // Only browser-linked consecutive hops count. A missing first step is
  // possible after eviction. Never link across a gap or an ambiguous chain.
  function redirects(steps, suggest) {
    if (!RequestInspector.validChain(steps)) return;
    for (let i = 1; i < steps.length; i++) {
      const from = steps[i-1], to = steps[i];
      if (to.hop === from.hop + 1 && from.host !== to.host) {
        suggest("redirect", to.host, [from.id,to.id], "Redirect to another host",
          "The browser linked these two steps. A redirect cannot establish what the next host received.");
      }
    }
  }

  // Canvas reports may be batched. Look on both sides of the report, using
  // observation times only. Suppress time comparisons on a clock reversal.
  function drawingFindings(reports, requests) {
    const frames = new Map();
    let cursor = 0;
    for (const report of reports) {
      while (cursor < requests.length && requests[cursor].id < report.id) cursor++;
      let nearest, distance = 5000;
      for (const row of [requests[cursor-1], requests[cursor]]) {
        if (!row) continue;
        const delta = Math.abs(row.ms - report.ms);
        if (delta <= distance) {
          nearest = row;
          distance = delta;
        }
      }
      if (nearest) {
        const ids = [report.id,nearest.id].sort((a,b) => a-b);
        frames.set(report.host, {kind:"nearby", host:nearest.host, ids,
          title:"Canvas report near a request",
          detail:"Recorded within 5 seconds of each other. Timing cannot show whether the request carried the drawing."});
      } else if (frames.get(report.host)?.kind !== "nearby") {
        frames.set(report.host, {kind:"canvas", host:report.host, ids:[report.id],
          title:"Canvas read reported",
          detail:"Pages can imitate reports. A read alone cannot establish fingerprinting or a transfer."});
      }
    }
    return [...frames.values()];
  }

  function stamp(value) {
    if (!token(value) || !utc.test(value)) return NaN;
    const ms = Date.parse(value);
    return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
  }

  // Legacy receipts have only the recorded time. New captures explicitly
  // store null for missing or incompatible clocks, never a guessed start.
  function observedAt(row) {
    const recorded = stamp(row?.time);
    if (row?.kind !== "request" || !Object.hasOwn(row, "startedAt")) return recorded;
    const start = stamp(row.startedAt);
    return start > 0 && start <= recorded ? start : NaN;
  }

  // Markers are separate from the browser's event IDs. Time only relates
  // observations within this document. Never infer a sender or a payload.
  function stories(snapshot) {
    const markers = snapshot?.interactions, events = snapshot?.events;
    if (!Array.isArray(markers) || !markers.length || markers.length > 8 ||
        !Array.isArray(events) || events.length > 200 || !Policy.canonicalHost(snapshot.site)) return [];
    let previous = -Infinity;
    const windows = [];
    for (const marker of markers) {
      const ms = stamp(marker?.time);
      if (!Number.isFinite(ms) || ms < previous || !["click","submit"].includes(marker.kind) ||
          Object.keys(marker).length !== 2) return [];
      previous = ms;
      windows.push({kind:marker.kind, time:marker.time, ms, requests:[], reports:[], links:[]});
    }
    previous = -Infinity;
    let lastId = 0;
    for (const row of events) {
      const recorded = stamp(row?.time);
      if (!Number.isFinite(recorded) || recorded < previous || !positive(row.id) || row.id <= lastId) return [];
      previous = recorded;
      lastId = row.id;
      const ms = observedAt(row);
      // Requests can be delivered in a different order from their starts.
      // A later marker always ends the previous interval, even on a tie.
      const index = windows.findLastIndex(w => w.ms <= ms);
      if (index < 0 || ms - windows[index].ms > 5000 || !Policy.canonicalHost(row.host)) continue;
      const item = windows[index];
      if (row.kind === "canvas" && reads.has(row.api) && positive(row.count) && row.count <= 10000) {
        item.reports.push(row);
      } else if (row.kind === "request" && row.type !== "main_frame" &&
          RequestInspector.outcomes.has(row.outcome) && token(row.type) && token(row.method)) {
        item.requests.push(row);
      }
    }
    for (const item of windows) {
      const chains = new Map(), destinations = new Map();
      for (const event of item.requests) {
        const host = Policy.canonicalHost(event.host);
        if (!destinations.has(host)) destinations.set(host, {host, rows:[]});
        destinations.get(host).rows.push(event);
        if (positive(event.chain)) {
          if (!chains.has(event.chain)) chains.set(event.chain, []);
          const {id, hop, outcome, type} = event;
          chains.get(event.chain).push({id, host, hop, outcome, type});
        }
      }
      for (const steps of chains.values()) {
        if (steps.length > 1) redirects(steps, (_, host, ids) => item.links.push({host, ids}));
      }
      item.destinations = [...destinations.values()];
    }
    return windows;
  }

  function relevantInteractions(snapshot) {
    return stories(snapshot).filter(s => s.requests.length || s.reports.length)
      .map(({kind,time}) => ({kind,time}));
  }

  function analyse(snapshot) {
    const site = Policy.canonicalHost(snapshot?.site);
    const events = snapshot?.events;
    if (!site || !Array.isArray(events) || !events.length || events.length > 200) return empty();

    // One strongest lead per destination and a separate sample per reporting
    // hostname. Priority is a reading order, never a risk or confidence score.
    const destinations = new Map(), chains = new Map(), repeats = new Map();
    const reports = [], requests = [];
    function suggest(kind, host, ids, title, detail) {
      const finding = {kind, host, ids, title, detail};
      if (!destinations.has(host) || rank(finding, destinations.get(host)) < 0) destinations.set(host, finding);
    }
    let previousId = 0, previousTime = -Infinity, clockOK = true;
    for (const event of events) {
      const id = event?.id;
      if (!positive(id) || id <= previousId) return empty();
      previousId = id;
      const host = Policy.canonicalHost(event.host);
      if (!host) continue;
      const ms = token(event.time) && utc.test(event.time) ? Date.parse(event.time) : NaN;
      if (!Number.isFinite(ms) || ms < previousTime) clockOK = false;
      previousTime = ms;
      if (event.kind === "canvas") {
        if (reads.has(event.api) && positive(event.count) && event.count <= 10000) reports.push({id,host,ms});
        continue;
      }
      if (event.kind !== "request" || !RequestInspector.outcomes.has(event.outcome) ||
          !token(event.type) || !token(event.method)) continue;
      const {chain, hop, outcome, type, method} = event;
      if (positive(chain)) {
        if (!chains.has(chain)) chains.set(chain, []);
        chains.get(chain).push({id,host,hop,outcome,type});
      }
      if (type === "main_frame") continue;
      requests.push({id,host,ms});
      if (token(event.endpoint)) {
        const info = RequestInspector.describe({host,method,type,endpoint:event.endpoint});
        if (info.basis === "Endpoint match" && areas.has(info.area)) {
          suggest("endpoint", host, [id], info.name + " pattern",
            "This request matches a documented route. Its contents and the recipient remain unknown.");
          continue;
        }
      }
      if (host === site) continue;
      if (writes.has(method)) {
        suggest("write", host, [id], method + " to another host",
          "The browser recorded an attempt. Request bodies are outside this check and delivery is unknown.");
      } else if (Policy.classify(host)) {
        suggest("listed", host, [id], "Standard rule match",
          "The hostname matches a built-in rule. This alone cannot tell us whether the request was blocked.");
      } else {
        if (!repeats.has(host)) repeats.set(host, []);
        repeats.get(host).push(id);
      }
    }
    for (const steps of chains.values()) if (steps.length > 1) redirects(steps, suggest);
    for (const [host,ids] of repeats) {
      if (ids.length > 1) {
        suggest("repeat", host, [ids[0],ids.at(-1)], "Repeated requests to another host",
          ids.length + " retained requests use this hostname. Repetition alone cannot establish tracking.");
      }
    }
    const findings = [...destinations.values(), ...drawingFindings(reports, clockOK ? requests : [])];
    // A single ordinary request can be useful when it follows an action.
    // Existing v1 receipts have no interaction metadata and keep their rules.
    if (!findings.length && snapshot.interactions?.length) {
      const recent = stories(snapshot).findLast(s => s.requests.length);
      if (recent) {
        const row = recent.requests[0];
        findings.push({kind:"action", ids:[row.id], host:Policy.canonicalHost(row.host),
          title:recent.kind === "click" ? "Request after a click" : "Request after a submit event",
          detail:"The browser recorded this request within five seconds. Timing alone cannot show what caused it."});
      }
    }
    findings.sort(rank);
    return {findings:findings.slice(0,6), total:findings.length};
  }

  globalThis.Investigation = Object.freeze({analyse, stories, relevantInteractions, observedAt});
})();
