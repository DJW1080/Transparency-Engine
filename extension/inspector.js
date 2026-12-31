(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { summarise, count, outcomes } = RequestInspector;
  const plural = (n, noun, suffix = "s") => n + " " + noun + (n === 1 ? "" : suffix);
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const fmt = time => time.slice(0, 19).replace("T", " ");
  let report, outcome = "", company = "";

  // Only the installed directory can supply a company or a clickable source.
  // A signed file can still contain arbitrary fields supplied by its author.
  function reference(info) {
    const link = make("a", info.source + "\u00a0↗");
    link.href = info.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  const companyLabel = name => name === "unknown" ? "No company match" : name;

  function companies(groups) {
    const list = $("companies");
    list.replaceChildren();
    $("companySection").hidden = !groups.length;
    if (!groups.length) return;

    // Each group is one normalised host. These totals cover the full snapshot,
    // just like the outcome buttons, even while the user filters destinations.
    const totals = new Map();
    for (const group of groups) {
      group.company = RequestInspector.company(group.host);
      const key = group.company?.name ?? "unknown";
      if (!totals.has(key)) totals.set(key, {hosts: 0, rows: 0});
      const total = totals.get(key);
      total.hosts++;
      total.rows += group.events.length;
    }
    const unknown = totals.get("unknown");
    totals.delete("unknown");
    const linked = groups.length - (unknown?.hosts || 0);
    const names = totals.size === 1 ? "1 company" : totals.size + " companies";
    $("companySummary").textContent = (linked
      ? "The local directory links " + linked + " of " + plural(groups.length, "host") + " to " + names + ". "
      : "No host in this receipt has a reviewed company match. ") +
      "Totals cover the full receipt, including failed attempts. A match cannot prove who received any data.";

    function add(key, {hosts, rows}) {
      const button = make("button");
      button.value = key;
      button.setAttribute("aria-controls", "groups");
      button.append(make("strong", companyLabel(key)),
        make("span", plural(hosts, "host") + " · " + plural(rows, "row")));
      button.onclick = () => {
        company = company === key ? "" : key;
        filter();
      };
      list.append(button);
    }
    const ranked = [...totals].sort(([a, x], [b, y]) => y.rows - x.rows || a.localeCompare(b));
    for (const [key, total] of ranked) add(key, total);
    if (unknown) add("unknown", unknown);
  }

  function evidence(events, requests = report.requests) {
    const table = make("table");
    const row = table.createTHead().insertRow();
    for (const field of ["Row · UTC", "Request and context", "Policy at time", "Outcome"]) {
      row.append(make("th", field));
    }
    const body = table.createTBody();
    const reasons = new Map([["tracker", "list"], ["once", "one use"], ["site", "site rule"],
      ["tab", "tab block"], ["strict", "strict"], ["default", "default"]]);
    for (const e of events) {
      const tr = body.insertRow();
      tr.dataset.row = e.row;
      const cell = (text, ...lines) => {
        const td = tr.insertCell();
        td.textContent = text;
        for (const line of lines) if (line) td.append(make("small", line));
      };
      const decision = ["allow", "block"].includes(e.action) ? e.action + " · " + (reasons.get(e.reason) || "other") : "";
      const relationship = typeof e.thirdParty === "boolean" ? (e.thirdParty ? "Third party" : "Same party") : "";
      const linked = RequestInspector.chain(e, requests);
      const info = RequestInspector.describe(e);
      cell("#" + e.row + " · " + fmt(e.time).slice(11), fmt(e.time).slice(0, 10));
      cell(e.method + " " + e.type.replaceAll("_", " "), RequestInspector.context(e),
        info.basis === "Endpoint match" ? info.name : "");
      cell(e.mode || "—", decision, relationship);
      cell(RequestInspector.outcome(e), ...RequestEvidence.stages(e),
        e.fromCache === true && !["cached", "redirected"].includes(e.outcome) && "Cache reported",
        linked && ("Chain " + e.chain + " · Step " + e.hop));
    }
    const wrap = make("div", undefined, "table");
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", "Request details for " + events[0].host);
    wrap.append(table);
    return wrap;
  }

  function redirectPaths(detail, events, requests) {
    const paths = new Map();
    for (const e of events) {
      const line = RequestInspector.chain(e, requests);
      if (line) paths.set(e.chain, line);
    }
    for (const [chain, line] of paths) detail.append(make("p", "Chain " + chain + " · " + line, "path"));
  }

  function card(group, events) {
    const container = make("details", undefined, "card");
    const summary = make("summary");
    const profiles = new Map();
    for (const event of events) {
      const info = RequestInspector.describe(event);
      const key = [info.name, info.basis, info.note, info.possible].join("|");
      if (!profiles.has(key)) profiles.set(key, { ...info, n: 0 });
      profiles.get(key).n++;
    }
    const featured = profiles.size === 1 ? profiles.values().next().value : group;
    const title = make("span");
    title.append(make("span", featured.name, "name"), make("span", group.host, "host"), make("span", featured.area, "area"));
    const description = make("span");
    const stats = [...count(events, "outcome")].map(([key, n]) => n + " " + key);
    const types = [...new Set(events.map(e => e.method + " " + e.type.replaceAll("_", " ")))];
    if (types.length === 1) stats.unshift(types[0]);
    const statuses = events.filter(e => Number.isInteger(e.status) && e.status > 0);
    for (const [status, n] of count(statuses, "status")) {
      stats.push((n === events.length ? "" : n + " × ") + "HTTP " + status);
    }
    const explanation = profiles.size === 1 ? featured.note : RequestInspector.explain(group, events);
    const hits = [...profiles.values()].filter(info => info.basis === "Endpoint match");
    if (profiles.size === 1) title.append(make("span", featured.basis, "hits"));
    else if (hits.length) title.append(make("span", hits.map(info => info.name + " × " + info.n).join(" · "), "hits"));
    title.append(make("span", group.company ? "Company · " + group.company.name : "No company match", "association"));
    description.append(make("span", stats.join(" · "), "stat"), make("span", explanation, "note"));
    summary.append(title, description);
    const detail = make("div", undefined, "evidence");
    if (group.company) {
      const profile = make("div", undefined, "companyProfile");
      const {organisation} = group.company;
      profile.append(make("strong", "Associated company · " + group.company.name),
        make("p", group.company.note + " " + organisation.text),
        reference(group.company), " · ", reference(organisation),
        make("span", " · Checked " + group.company.checked, "more"));
      detail.append(profile);
    }
    if (types.length > 1) detail.append(make("p", types.join(" · ")));
    detail.append(make("p", group.listed
      ? "Covered by the seven-domain list. Mode, third-party status and exceptions affect the decision."
      : "Outside the seven-domain list. Standard mode does not target this host by default.", "more"));
    for (const info of profiles.values()) {
      const why = make("div", undefined, "profile");
      why.append(make("strong", [info.name, info.basis, plural(info.n, "row")].join(" · ")));
      if (profiles.size > 1) why.append(make("p", info.note));
      why.append(make("p", "Possible data · " + info.possible));
      if (info.url) why.append(reference(info));
      detail.append(why);
    }
    redirectPaths(detail, events, report.requests);
    const source = destinationSource;
    if (source?.eligible && DestinationHistory.canonicalHost(group.host)) {
      const action = make("div", undefined, "line destinationAction");
      const privacy = make("span", "Checks all saved rows across sites in this profile, ignoring filters. " +
        "Anyone watching can see matching site names.");
      privacy.id = "destinationPrivacy-" + events[0].row;
      const find = make("button", "Find in saved receipts");
      find.setAttribute("aria-controls", "destinationHistory");
      find.setAttribute("aria-describedby", privacy.id);
      find.onclick = () => {
        if (busy || source !== destinationSource || !find.isConnected) return;
        showHistory(false);
        $("historyStatus").textContent = "";
        destinations.open(group.host, source, find);
      };
      action.append(privacy, find);
      detail.append(action);
    }
    detail.append(make("p", "Scroll the table sideways for all four columns.", "scrollHint"), evidence(events));
    container.append(summary, detail);
    return container;
  }

  // The selection lasts for this render only. Changing any ordinary filter
  // or loading a new receipt automatically returns to the full set of rows.
  function filter(selected) {
    if (!report) return;
    const q = $("search").value.toLowerCase().trim();
    const choice = $("filter").value;
    const list = $("groups");
    list.replaceChildren();
    const visible = [];
    for (const g of report.groups) {
      if (company && company !== (g.company?.name ?? "unknown")) continue;
      const rows = g.events.filter(e => {
        if (selected && !selected.has(e.row)) return false;
        if (outcome && e.outcome !== outcome) return false;
        const description = RequestInspector.describe(e);
        if (q && ![g.host, g.company?.name, g.company?.organisation.text, e.initiator, description.name, description.area, description.note, description.basis]
          .join(" ").toLowerCase().includes(q)) return false;
        switch (choice) {
          case "matches": return description.basis === "Endpoint match";
          case "prepared": return e.sendStage === true;
          case "response": return e.responseStage === true;
          case "chains": return Boolean(RequestInspector.chain(e, report.requests));
          case "posted": return e.outcome === "completed" && e.method === "POST";
          case "beacon": return e.type === "beacon" || e.type === "ping";
          case "image": return e.type === "image" || e.type === "imageset";
          case "script": return e.type === "script";
          case "unlisted": return !g.listed;
          case "unknown": return description.area === "Unresolved";
          default: return true;
        }
      });
      if (!rows.length) continue;
      visible.push(...rows);
      const details = card(g, rows);
      if (selected) details.open = true;
      list.append(details);
    }
    $("matches").textContent = (company ? companyLabel(company) + " · " : "") +
      plural(list.childElementCount, "host") + " · " +
      visible.length + " of " + report.requests.length + (report.requests.length === 1 ? " entry" : " entries") +
      (selected ? " · Supporting rows only. Clear filters to return to all entries." :
        list.childElementCount ? " · Expand a host for evidence and sources" : " · No matching entries");
    const prepared = visible.filter(e => e.sendStage === true).length;
    const responses = visible.filter(e => e.responseStage === true).length;
    $("stageSummary").hidden = !visible.length;
    $("stageSummary").textContent = prepared || responses
      ? "Prepared to send · " + plural(prepared, "row") + ". Response started · " + plural(responses, "row") +
        ". Rows can show both. Responses can come from cache. Missing signals cannot rule out a transfer."
      : "These rows lack preparation and response signals. A transfer is still possible.";
    $("reset").hidden = !selected && !outcome && !company && !q && choice === "all";
    for (const button of $("outcomes").children) button.setAttribute("aria-pressed", String(button.value === outcome));
    for (const button of $("companies").children) button.setAttribute("aria-pressed", String(button.value === company));
  }

  function clearFilters() {
    outcome = "";
    company = "";
    $("search").value = "";
    $("filter").value = "all";
  }

  function focusRows(rows) {
    clearFilters();
    filter(new Set(rows));
    // Host order can differ from the order in the signed timeline.
    const first = $("groups").querySelector('tr[data-row="' + rows[0] + '"]');
    first.tabIndex = -1;
    first.focus();
  }

  // Object keys can be reordered in a valid signed JSON file. Require the
  // same fields, scalar types, findings and ordered activity IDs as our rules.
  function sameFields(expected, supplied) {
    if (expected === null || typeof expected !== "object") return expected === supplied;
    if (!supplied || typeof supplied !== "object" || Array.isArray(expected) !== Array.isArray(supplied)) return false;
    const keys = Object.keys(expected);
    return keys.length === Object.keys(supplied).length &&
      keys.every(key => Object.hasOwn(supplied, key) && sameFields(expected[key], supplied[key]));
  }

  let savedStory;
  function showInvestigation(snapshot) {
    const {site, events, investigation, interactions} = snapshot;
    if (investigation === undefined) return;
    $("investigationPanel").hidden = false;
    $("investigationTitle").textContent = "Investigation unavailable";
    $("investigationNote").textContent = "The file passed its signature check, but we could not reproduce its findings from the retained rows.";

    // A file can be signed with an arbitrary key. Only display the local
    // result, and only when it matches the complete signed investigation.
    if (interactions !== undefined && (!Array.isArray(interactions) || !interactions.length ||
        !sameFields(Investigation.relevantInteractions(snapshot), interactions))) return;
    const {findings, total} = Investigation.analyse(snapshot);
    if (!findings.length || !sameFields({version:1, automatic:true, findings, total}, investigation)) return;
    // Activity IDs survive eviction. The inspector numbers the remaining
    // rows from one, including page signals absent from the request table.
    const positions = new Map(events.map((event, i) => [event.id, i + 1]));
    if (positions.size !== events.length || findings.some(f => f.ids.some(id => !positions.has(id)))) return;
    if (interactions) {
      savedStory = ActionView.create($("savedStory"), event => {
        const row = positions.get(event.id);
        if (row && destinationSource?.record?.snapshot === snapshot && event.kind === "request") focusRows([row]);
        else if (row && !destinationSource && report && event.kind === "request") focusRows([row]);
      }, true);
      savedStory.render(snapshot);
    }
    $("investigationTitle").textContent = "Automatic investigation";
    $("investigationNote").textContent = "Showing " + findings.length + " of " + plural(total, "finding") +
      ". These signed interpretations match a local check of the retained rows. They cannot confirm what reached a destination or why.";
    for (const {title, host, detail, ids} of findings) {
      const item = make("li");
      const entry = make("details");
      entry.open = !$("investigationFindings").childElementCount;
      entry.append(make("summary", title + " · " + host), make("p", detail));
      const requests = [];
      for (const id of ids) {
        const row = positions.get(id);
        const event = events[row - 1];
        if (event.kind === "request") requests.push(row);
        else entry.append(make("p", "Row " + row + " · Page signal · " + event.host + " reported " +
          plural(event.count, event.api + " call") + "."));
      }
      if (requests.length) {
        const button = make("button", "View " + RequestEvidence.sourceRows(requests).toLowerCase());
        button.setAttribute("aria-controls", "groups");
        button.onclick = () => { if (button.isConnected) focusRows(requests); };
        entry.append(button);
      }
      item.append(entry);
      $("investigationFindings").append(item);
    }
  }

  function discardReport() {
    clearTimeout(openExpiry);
    destinations.close();
    fresh = destinationSource = null;
    $("keep").hidden = true;
    comparison.reset();
    report = null;
    $("report").hidden = true;
    savedStory?.clear();
    savedStory = null;
    $("investigationPanel").hidden = true;
    clearFilters();
    $("reset").hidden = true;
    for (const id of ["site", "meta", "origin", "gaps", "story", "findings", "coverage",
      "investigationTitle", "investigationNote", "investigationFindings",
      "groups", "companies", "companySummary", "matches", "stageSummary", "bar", "outcomes"]) {
      $(id).replaceChildren();
    }
  }

  function display(snapshot, issuedAt) {
    report = summarise(snapshot);
    const browser = snapshot.browser || "Browser not recorded";
    $("site").textContent = snapshot.site;
    $("meta").textContent = browser + " · Extension v" + snapshot.version + " · " + snapshot.mode + " at export · " + fmt(issuedAt) + " UTC";
    $("origin").textContent = "Signature matches the included key";
    $("trust").textContent = "The JSON passed an integrity check against its own key. Compare your separately saved fingerprint and checkpoint with the project verifier to detect a substituted file. Explanations are generated locally from the signed fields.";
    const { groups, counts, noStatus, signals } = report;
    companies(groups);
    const {warnings, overview, findings} = RequestEvidence.pageSummary(snapshot, report);
    $("gaps").textContent = warnings.join(" ");
    $("gaps").hidden = !warnings.length;
    $("story").textContent = overview;
    showInvestigation(snapshot);
    $("findings").hidden = !findings.length;
    for (const {text, limit, rows} of findings) {
      const item = make("li");
      const button = make("button", "View " + RequestEvidence.sourceRows(rows).toLowerCase());
      button.setAttribute("aria-controls", "groups");
      button.onclick = () => focusRows(rows);
      const observation = make("p");
      observation.append(make("strong", text), " ", make("span", limit));
      item.append(observation, " ", button);
      $("findings").append(item);
    }
    $("coverage").textContent = (counts.has("redirected")
      ? "Redirects without a recorded HTTP status code · " + noStatus + " of " + counts.get("redirected") + ". " : "") +
      "A dash means the field was unavailable. Page signals are counted separately (" + signals + " entries).";
    $("bar").replaceChildren();
    $("outcomes").replaceChildren();
    for (const [key, label] of outcomes) {
      if (!counts.has(key)) continue;
      const segment = make("span", undefined, key);
      segment.style.flexGrow = counts.get(key);
      $("bar").append(segment);
      const btn = make("button", label + " · " + counts.get(key), key);
      btn.prepend(make("span", "", "dot"));
      btn.value = key;
      btn.onclick = () => {
        outcome = outcome === key ? "" : key;
        filter();
      };
      $("outcomes").append(btn);
    }
    $("limits").open = false;
    $("report").hidden = false;
    $("notice").hidden = $("empty").hidden = true;
    filter();
  }

  $("search").oninput = $("filter").onchange = () => filter();
  $("reset").onclick = () => {
    clearFilters();
    filter();
    $("search").focus();
  };
  $("open").onclick = () => $("file").click();
  let fresh, destinationSource, expiryTimer, openExpiry, busy = false;
  let pendingHistory = false, historyUpdate;
  const destinations = DestinationHistoryView.create({make, fmt, evidence, redirectPaths, checkSavedSource, reference, hideHistory:() => showHistory(false)});
  const comparison = ComparisonView.create({evidence, make, fmt, readFile, checkSavedSource, onOpen() {
    destinations.close();
    if (!$("historyPanel").hidden) showHistory(false);
    $("historyStatus").textContent = "";
  }});

  // Closing the history list must not suspend expiry of its open receipt
  // or a derived comparison. Retention is fixed when the row is saved.
  function expireOpenAt(expires) {
    clearTimeout(openExpiry);
    const remaining = expires - Date.now();
    if (remaining > 0) {
      openExpiry = setTimeout(() => expireOpenAt(expires), Math.min(86400000, remaining));
      return;
    }
    withdraw("The displayed receipt expired. Its comparison and saved search have been cleared.");
  }

  function withdraw(message) {
    discardReport();
    $("empty").hidden = false;
    $("historyStatus").textContent = message;
    $("historyStatus").focus();
  }

  function setBusy(value) {
    $("discover").hidden = value || Boolean(report && !destinationSource);
    busy = $("open").disabled = $("showHistory").disabled = $("saveHistory").disabled = value;
    $("historyPanel").inert = value;
    $("compareToggle").disabled = value;
    if (!busy && pendingHistory) queueMicrotask(updateHistory);
  }

  async function load(read, live = false, historyId, expires) {
    if (busy) return;
    setBusy(true);
    $("historyStatus").textContent = "";
    discardReport();
    $("empty").hidden = $("notice").hidden = true;
    let verified = false;
    try {
      const record = await read();
      if (!Array.isArray(record?.snapshot?.events) || record.snapshot.events.length > 200) throw new Error();
      await Receipts.verify(record);
      verified = true;
      if (live || historyId) {
        const source = {id:historyId, checkpoint:record.checkpoint, record, eligible:true, withdraw};
        try { await ReceiptComparison.inspectOne(record); }
        catch { source.eligible = false; }
        destinationSource = source;
        if (historyId && !await checkSavedSource()) return;
      }
      display(record.snapshot, record.issuedAt);
      comparison.setSource(record, historyId);
      if (live) {
        fresh = record;
        $("keep").hidden = false;
      }
      if (historyId) {
        $("origin").textContent = "Local history #" + historyId + " · Signature matches the included key";
        $("site").focus();
        expireOpenAt(expires);
      }
      if (destinationSource && !destinationSource.eligible) {
        $("historyStatus").textContent = "This receipt is viewable in Inspect but does not meet the checks for searching saved receipts.";
      }
    } catch {
      discardReport();
      $("notice").textContent = verified
        ? "The signature matches, but this inspector cannot display the receipt’s data format."
        : "This preview has expired or the receipt could not be verified. Reopen the inspector from the extension or select the original signed JSON (up to 2 MB).";
      $("notice").hidden = $("empty").hidden = false;
    } finally {
      setBusy(false);
    }
  }

  async function readFile(file) {
    if (file.size > 2_000_000) throw new Error();
    return JSON.parse(await file.text());
  }

  $("file").onchange = () => {
    const file = $("file").files[0];
    if (!file) return;
    $("file").value = "";
    load(() => readFile(file));
  };

  // No access from the standalone file viewer. An arbitrary signed upload
  // can be inspected but never acquires the live session's save action.
  if (!SnapshotHistory.extension(location.protocol)) return;

  // A second inspector may remove A, B or Repeat during verification. Keep
  // this check bound to the original receipt and comparison panel.
  async function checkSavedSource() {
    const source = destinationSource;
    const checkInputs = comparison.checkInputs;
    if (!source?.id && !checkInputs) return true;
    let saved;
    try { saved = await SnapshotHistory.savedInputs(); }
    catch { saved = null; }
    if (source !== destinationSource) return false;
    checkInputs?.(saved);
    if (!source?.id || saved?.some(row => row.id === source.id && row.checkpoint === source.checkpoint &&
        row.expires > Date.now())) return true;
    showHistory(false);
    withdraw(saved ? "The displayed receipt expired or was removed." :
      "Could not check the saved receipt. Check local storage and reopen history.");
    return false;
  }

  // An opt-in background save can arrive while history is already open.
  // Coalesce changes during verification. Never replace the list behind
  // a confirmation or change which snapshot a focused button acts on.
  function updateHistory() {
    if (busy || $("deleteDialog").open || !pendingHistory) return;
    pendingHistory = false;
    if ($("historyPanel").hidden || !$("comparisonPanel").hidden) return;
    const focus = document.activeElement;
    const id = focus.closest("#historyList li")?.dataset.saveId;
    const selector = id && (focus.classList.contains("openHistory") ? ".openHistory" : ".removeHistory");
    refresh(null, $("historyStatus").textContent).then(() => {
      if ($("historyPanel").hidden || document.activeElement !== document.body) return;
      const target = id ? $("historyList").querySelector('li[data-save-id="' + id + '"] ' + selector) : focus;
      if (target?.isConnected && target !== document.body) target.focus({preventScroll:true});
    });
  }
  SnapshotHistory.onChange(() => {
    // Withdraw the search that observed the old set immediately. A delayed
    // invalidation could instead close a newer search against the current set.
    if (!busy) destinations.historyChanged();
    if ($("historyPanel").hidden) return;
    pendingHistory = true;
    clearTimeout(historyUpdate);
    historyUpdate = setTimeout(updateHistory, 100);
  });
  $("deleteDialog").addEventListener("close", updateHistory);
  window.addEventListener("focus", checkSavedSource);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkSavedSource();
  });

  function showHistory(visible) {
    $("showHistory").setAttribute("aria-expanded", String(visible));
    $("historyPanel").hidden = !visible;
    clearTimeout(expiryTimer);
    if (visible) return;
    $("historyList").replaceChildren();
    $("historyCount").textContent = "";
    $("clearHistory").hidden = true;
    $("clearHistory").onclick = null;
  }

  function confirmRemoval(ids, title) {
    $("deleteTitle").textContent = title;
    $("confirmDelete").onclick = () => {
      $("deleteDialog").close();
      refresh(() => SnapshotHistory.remove(ids), "Removed from local history.");
    };
    $("deleteDialog").showModal();
  }

  function historyRow({id, site, expires, issuedAt, gaps, automatic}) {
    const row = make("li", "", "line");
    row.dataset.saveId = id;
    const label = make("div");
    label.append(make("strong", "#" + id + " · " + (site || "Could not verify this snapshot")));
    if (site && automatic === true) label.append(make("small", "Automatic investigation", "historyAuto"));
    const expiry = new Date(expires).toLocaleString("en-AU");
    label.append(make("small", (site ? "Signed " + new Date(issuedAt).toLocaleString("en-AU") + " · " : "") +
      "Expires " + expiry));
    if (gaps) label.append(make("small", gaps, "historyGap"));
    const controls = make("div", "", "controls");
    if (site) {
      const open = make("button", "Open", "openHistory");
      open.setAttribute("aria-label", "Open snapshot " + id + " for " + site +
        (automatic === true ? " · Automatic investigation" : ""));
      open.onclick = () => load(() => SnapshotHistory.read(id), false, id, expires);
      controls.append(open);
    }
    const remove = make("button", "Delete", "removeHistory");
    remove.setAttribute("aria-label", "Delete snapshot " + id);
    remove.onclick = () => confirmRemoval([id], "Delete snapshot #" + id + "?");
    controls.append(remove);
    row.append(label, controls);
    return row;
  }

  async function refresh(change, message = "") {
    if (busy) return;
    destinations.close();
    comparison.close();
    setBusy(true);
    $("historyStatus").textContent = "";
    showHistory(true);
    try {
      if (change) {
        try { await change(); }
        catch (error) {
          if (!(error instanceof SnapshotHistory.HistoryError)) throw error;
          // Even at capacity, show the list so the user can free up space.
          message = error.message;
        }
      }
      // Include any change already committed (including our own save or
      // deletion) in this read. Only a later change needs another refresh.
      pendingHistory = false;
      const rows = await SnapshotHistory.list();
      $("historyCount").textContent = rows.length ? rows.length + " of 30 saved · Newest first" :
        "No saved snapshots. Use Inspect or enable auto-save in Settings and privacy.";
      $("historyList").replaceChildren(...rows.map(historyRow));
      if (destinationSource?.id) {
        const opened = rows.find(r => r.id === destinationSource.id && r.site);
        if (opened) expireOpenAt(opened.expires);
        else {
          discardReport();
          $("empty").hidden = false;
        }
      }
      $("clearHistory").hidden = !rows.length;
      $("clearHistory").onclick = null;
      if (rows.length) {
        $("clearHistory").onclick = () => confirmRemoval(rows.map(r => r.id), "Delete all listed snapshots?");
        const next = Math.min(...rows.map(r => r.expires)) - Date.now();
        const expire = () => {
          if (busy || $("deleteDialog").open) expiryTimer = setTimeout(expire, 500);
          else if (document.body.classList.contains("discovering")) destinations.historyChanged();
          else refresh();
        };
        expiryTimer = setTimeout(expire, Math.min(86400000, Math.max(100, next)));
      }
      $("historyStatus").textContent = message;
    } catch (error) {
      showHistory(false);
      $("historyStatus").textContent = error instanceof SnapshotHistory.HistoryError ? error.message :
        "Could not update local history. Check storage access and reopen history.";
    } finally {
      setBusy(false);
      if (change && !$("historyPanel").hidden) $("historyTitle").focus();
    }
  }

  $("findRecurring").onclick = () => {
    if (busy || $("discover").hidden || $("historyPanel").hidden || !$("comparisonPanel").hidden) return;
    $("historyStatus").textContent = "";
    destinations.open(null, null, $("findRecurring"));
  };

  $("showHistory").hidden = false;
  $("showHistory").onclick = () => {
    if (busy) return;
    $("historyStatus").textContent = "";
    if ($("historyPanel").hidden) refresh();
    else { destinations.close(); showHistory(false); }
  };
  $("cancelDelete").onclick = () => $("deleteDialog").close();
  $("saveHistory").onclick = () => {
    if (!fresh) return;
    refresh(async () => {
      const openedId = await SnapshotHistory.save(fresh, Number($("retention").value));
      destinationSource.id = openedId;
      comparison.setSource(fresh, openedId);
      fresh = null;
      $("keep").hidden = true;
    }, "Saved this snapshot in this browser profile.");
  };

  const {protocol, hash} = location;
  if (hash === "#history") refresh();
  else if (hash) load(RequestInspector.takePreview, SnapshotHistory.live(protocol, hash));
})();
