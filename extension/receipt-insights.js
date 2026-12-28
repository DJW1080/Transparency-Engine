// All browsers print the same verified snapshot format. Only the browser-specific
// entry point describes decisions. The local service directory never determines one.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const entries = n => n + (n === 1 ? " entry" : " entries");
  const requestType = event => event.method + " " + ({
    main_frame: "page", sub_frame: "frame", xmlhttprequest: "fetch / XHR",
    stylesheet: "style sheet", csp_report: "security report"
  }[event.type] || event.type.replaceAll("_", " "));

  function overview(record, browserName) {
    const snap = record.snapshot;
    const report = RequestInspector.summarise(snap);
    const {requests, counts} = report;
    const summary = RequestEvidence.pageSummary(snap, report);
    const signals = snap.events.reduce((total, e) => total + (e.kind === "canvas" ? e.count : 0), 0);
    const issued = record.issuedAt.slice(0, 19).replace("T", " ") + " UTC";
    document.querySelector("h1").textContent = snap.site;
    $("meta").textContent = [issued, browserName, "Extension v" + snap.version,
      snap.policyVersion && "Policy " + snap.policyVersion,
      snap.identificationVersion && "Service labels v" + snap.identificationVersion,
      snap.mode + " mode at export"]
      .filter(Boolean).join(" · ");
    $("gaps").textContent = summary.warnings.join(" ");
    $("gaps").hidden = !summary.warnings.length;
    $("story").textContent = summary.overview;
    $("findings").hidden = !summary.findings.length;
    for (const {text, limit, rows} of summary.findings) {
      const item = make("li");
      item.append(make("strong", text), " ", limit, " ", make("strong", RequestEvidence.sourceRows(rows)));
      $("findings").append(item);
    }
    $("counts").textContent = [
      entries(snap.events.length),
      ...[...counts].map(([key, count]) => count + " " + key),
      !counts.has("failed") && browserName !== "Firefox" && "0 failed",
      signals + (signals === 1 ? " canvas read" : " canvas reads")
    ].filter(Boolean).join(" · ");
    $("signals").hidden = !signals;
    $("scope").textContent = snap.scope;
    return requests;
  }

  // A hostname may serve several functions. Group only identical explanations,
  // keeping each hostname's count and a reference back to the numbered rows.
  function services(requests) {
    const profiles = new Map();
    const references = new Map();
    for (const event of requests) {
      const info = RequestInspector.describe(event);
      const company = RequestInspector.company(event.host);
      const key = JSON.stringify([info.name, info.area, info.basis, info.note, info.source, company?.name, company?.url]);
      if (!profiles.has(key)) profiles.set(key, { info, company, events: [], possibilities: new Map() });
      const group = profiles.get(key);
      group.events.push(event);
      if (!group.possibilities.has(info.possible)) group.possibilities.set(info.possible, new Set());
      group.possibilities.get(info.possible).add(requestType(event));
    }
    const groups = [...profiles.values()].sort((a, b) => b.events.length - a.events.length);
    for (const [index, { info, company, events, possibilities }] of groups.entries()) {
      const ref = "S" + (index + 1);
      for (const event of events) references.set(event.row, ref);
      const card = make("article");
      const heading = make("h3");
      heading.append(make("span", ref, "ref"), make("span", info.name));
      if (info.name !== "Unidentified service") heading.append(make("span", info.area, "area"));
      const hosts = RequestInspector.count(events, "host");
      if (hosts.size === 1) heading.append(make("span", hosts.keys().next().value, "hosts"));
      heading.append(make("span", entries(events.length), "frequency"));
      card.append(heading);
      if (hosts.size > 1) {
        const list = make("p", undefined, "hosts");
        for (const [host, n] of hosts) list.append(make("span", host + " × " + n));
        card.append(list);
      }
      card.append(make("p", info.note));
      if (company) {
        const association = make("p", undefined, "basis");
        association.append(make("strong", "Associated company · " + company.name),
          " · " + company.organisation.text + " " + company.source + " · " +
          company.organisation.source + " · Checked " + company.checked);
        card.append(association);
      }
      for (const [description, types] of possibilities) {
        const possible = make("p");
        const label = possibilities.size > 1 ? "Possible data (" + [...types].join(", ") + ")" : "Possible data";
        possible.append(make("strong", label + " · "), description);
        card.append(possible);
      }
      const basis = make("p", undefined, "basis");
      basis.append(make("strong", "Basis · "), [info.basis, info.source].filter(Boolean).join(" · "));
      card.append(basis);
      $("profiles").append(card);
    }
    $("services").hidden = !groups.length;
    return references;
  }

  // Print each linked route once, even when it contains many steps.
  function redirects(events) {
    const printed = new Set();
    for (const e of events) {
      if (e.kind !== "request" || !Number.isInteger(e.chain) || printed.has(e.chain)) continue;
      const path = RequestInspector.chain(e, events);
      if (!path) continue;
      printed.add(e.chain);
      const line = make("p");
      line.append(make("strong", "Chain " + e.chain + " · "), path);
      $("paths").append(line);
    }
    $("chains").hidden = !printed.size;
    return printed;
  }

  function timeline(events, refs, observation) {
    const linked = redirects(events);
    const body = document.querySelector("tbody");
    const days = new Set(events.map(e => e.time.slice(0, 10)));
    if (days.size === 1) document.querySelector("thead th").append(make("small", events[0].time.slice(0, 10)));
    for (const [index, e] of events.entries()) {
      const row = body.insertRow();
      const cell = (label, ...details) => {
        const td = row.insertCell();
        td.textContent = label;
        for (const text of details) if (text) td.append(make("small", text));
      };
      cell(e.time.slice(11, 19), days.size > 1 && e.time.slice(0, 10), "Row " + (index + 1));
      if (e.kind === "canvas") {
        cell(e.host, "Canvas read");
        cell("Page signal", e.api + " × " + e.count);
        cell("Purpose unknown");
        continue;
      }
      cell(refs.get(index + 1) + " · " + e.host, RequestInspector.context(e));
      cell(...observation(e, requestType(e)));
      const step = linked.has(e.chain) && "Chain " + e.chain + " · Step " + e.hop;
      const [outcome, ...details] = RequestInspector.outcome(e).split(" · ");
      const cache = e.outcome === "redirected" && e.fromCache !== true &&
        (e.fromCache === false ? "Cache miss" : "Cache status unknown");
      cell(outcome, details.join(" · "), ...RequestEvidence.stages(e), cache, step);
    }
  }

  async function show(browserName, observation) {
    try {
      const record = await RequestInspector.takePreview().catch(() => null);
      if (!record) {
        $("status").textContent = "This preview has expired. Open Export receipt in the extension to create another.";
        return;
      }
      await Receipts.verify(record);
      const requests = overview(record, browserName);
      const refs = services(requests);
      timeline(record.snapshot.events, refs, observation);
      for (const id of ["checkpoint", "fingerprint"]) $(id).textContent = record[id];
      $("print").onclick = () => window.print();
      $("print").hidden = document.querySelector("main").hidden = false;
      $("status").hidden = true;
    } catch {
      $("status").textContent = "Could not verify or read this snapshot. Return to the extension and export again.";
    }
  }

  globalThis.ReceiptInsights = Object.freeze({ show });
})();
