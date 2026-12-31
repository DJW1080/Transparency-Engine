// Interpret only browser observations on this request step. Service names,
// page signals and wall-clock proximity cannot establish a transfer.
(() => {
  "use strict";
  function stages(event) {
    const result = [];
    if (event.kind !== "request") return result;
    if (event.sendStage === true) result.push("Prepared to send");
    if (event.responseStage === true) result.push("Response started");
    return result;
  }

  function delivery(event) {
    const response = event.responseStage === true;
    const prepared = event.sendStage === true;
    const cached = event.fromCache === true || event.outcome === "cached";
    if (cached) {
      const action = event.outcome === "redirected" ? "This redirect came from cache." :
        "The browser reported a cached response.";
      return action + " There may have been no new transfer.";
    }
    switch (event.outcome) {
      case "cancelled":
      case "failed": {
        const result = event.outcome === "cancelled" ? "was cancelled" : "failed";
        if (response) return "The request " + result + " after a response began. Some data may have passed.";
        return "The request " + result + ". Some data may already have left the browser.";
      }
      case "redirected":
        return "The browser saw a redirect. Check each destination separately.";
      case "completed":
        if (event.status >= 400) return "The response reported an HTTP error. The request may still have reached a service.";
        return "A server, intermediary or local service provided a response.";
      default:
        if (response) return "A response began. The final outcome is unknown.";
        if (prepared) return "The browser prepared to send. The final outcome is unknown.";
        return "The browser started a request. The final outcome is unknown.";
    }
  }

  // One row only. A directory entry can describe a possible use, but never
  // supplies an observation about the contents or the recipient.
  function explain(event) {
    if (event?.kind !== "request") return null;
    const signals = stages(event);
    const facts = [event.method + " to " + event.host, ...signals, RequestInspector.outcome(event)];
    const limits = [delivery(event)];
    if (event.fromCache === true && !["cached", "redirected"].includes(event.outcome)) {
      facts.push("Cache reported");
      if (event.outcome === "unconfirmed") limits.push("The final outcome is unknown.");
      if (event.outcome === "failed" || event.outcome === "cancelled") {
        limits.push("Some data may already have left the browser.");
      }
    }
    if (event.status >= 400 && (event.outcome === "cached" ||
        (event.outcome === "completed" && event.fromCache === true))) {
      limits.push("The cached response reported an HTTP error.");
    }
    if (!signals.length) limits.push("No send or response signal was recorded.");
    if (event.type === "script") limits.push("We cannot tell whether the code ran.");
    limits.push("Request contents and what anyone received or kept are unknown.");
    const next = event.outcome === "redirected" ? "Check each redirect step separately." :
      "Open Tab protections in the shield on the page you want to check.";
    return {observed:facts.join(" · "), possible:RequestInspector.describe(event).possible,
      unknown:limits.join(" "), next};
  }

  // Only use original positions from summarise(), including gaps for canvas
  // entries. A single request can supply evidence for several observations.
  function pageSummary(snapshot, report) {
    const {requests, groups, signals, counts, posts, postHosts} = report;
    const warnings = RequestInspector.coverage(snapshot);
    const chains = new Map();
    for (const row of requests) {
      if (!Number.isSafeInteger(row.chain) || row.chain < 1) continue;
      if (!chains.has(row.chain)) chains.set(row.chain, []);
      chains.get(row.chain).push(row);
    }
    if ([...chains.values()].some(steps => steps.length > 1 && !RequestInspector.validChain(steps))) {
      warnings.push("Some redirect steps conflict. Those requests are shown separately without a path.");
    }
    if (!snapshot.identificationVersion) warnings.push("Earlier receipt. Initiating hosts, endpoint matches and chain links were not recorded.");
    if (signals) warnings.push("Canvas reads appear in " + signals +
      (signals === 1 ? " separate batch." : " separate batches.") + " The receipt cannot tie them to a request.");
    const findings = [];
    if (!requests.length) return {warnings, findings,
      overview:"No requests observed in this snapshot. This does not show that the page was safe."};

    const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    const overview = ["The browser recorded " + requests.length +
      (requests.length === 1 ? " request entry" : " request entries") + " across " + plural(groups.length, "host") + "."];
    if (posts) overview.push(plural(posts, "POST") + " completed across " + plural(postHosts, "host") + ".");
    if (counts.has("redirected")) overview.push("Each redirect counts as a separate step.");
    if (counts.has("cached") || requests.some(e => e.fromCache === true)) {
      overview.push("A cached response can occur without a new transfer.");
    }

    const blocked = [], failed = [], endpoint = [], unresolved = [];
    const patterns = new Set();
    for (const e of requests) {
      if (snapshot.browser === "Firefox" && e.action === "block" && e.outcome === "cancelled") blocked.push(e);
      if (e.outcome === "failed") failed.push(e);
      const info = RequestInspector.describe(e);
      if (info.basis === "Endpoint match") {
        endpoint.push(e);
        patterns.add(info.name);
      }
      if (info.area === "Unresolved") unresolved.push(e);
    }
    function add(kind, entries, text, limit) {
      const rows = entries.map(e => e.row).sort((a, b) => a - b);
      findings.push({kind, text, limit, rows});
    }
    function subject(entries) {
      const images = entries.every(e => e.type === "image" || e.type === "imageset");
      const host = entries[0].host;
      return plural(entries.length, images ? "image request" : "request") +
        (entries.every(e => e.host === host) ? " to " + host : "");
    }
    if (blocked.length) {
      const rule = blocked.every(e => e.reason === "tab") ? "a tab block" : "a block decision";
      add("blocked", blocked, "Firefox cancelled " + subject(blocked) + " under " + rule + ".",
        "A cancellation cannot tell us whether any data reached the destination.");
    }
    if (failed.length) {
      add("failed", failed, "The browser could not complete " + subject(failed) + ".",
        "Failed, cause unknown. Some data may already have left the browser.");
    }
    if (endpoint.length) {
      const pattern = patterns.size === 1 ? "a documented endpoint pattern for " + patterns.values().next().value :
        "documented endpoint patterns";
      add("endpoint", endpoint, plural(endpoint.length, "request") + " matched " + pattern + ".",
        "A match cannot tell us which data arrived or how it was used.");
    }
    if (unresolved.length && findings.length < 3) {
      add("unresolved", unresolved, "The local directory could not identify the purpose of " + subject(unresolved) + ".",
        "A host and request type alone cannot show whether an activity was safe.");
    }
    if (findings.length > 1) overview.push("A row can appear in more than one finding.");
    return {warnings, overview:overview.join(" "), findings};
  }

  // Shorten long runs without spanning a gap in the signed positions.
  function sourceRows(rows) {
    if (rows.length === 1) return "Row " + rows[0];
    const parts = [];
    for (let i = 0; i < rows.length; i++) {
      const start = rows[i];
      while (rows[i + 1] === rows[i] + 1) i++;
      parts.push(start === rows[i] ? String(start) : start + "–" + rows[i]);
    }
    return "Rows " + new Intl.ListFormat("en-AU").format(parts);
  }
  globalThis.RequestEvidence = Object.freeze({stages, delivery, explain, pageSummary, sourceRows});
})();
