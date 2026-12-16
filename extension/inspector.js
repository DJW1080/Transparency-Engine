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
  let report, outcome = "";

  function evidence(events) {
    const table = make("table");
    const row = table.createTHead().insertRow();
    for (const field of ["Row · UTC", "Request and context", "Policy at time", "Outcome"]) {
      row.append(make("th", field));
    }
    const body = table.createTBody();
    const reasons = new Map([["tracker", "list"], ["once", "one use"], ["site", "site rule"],
      ["strict", "strict"], ["default", "default"]]);
    for (const e of events) {
      const tr = body.insertRow();
      const cell = (text, ...lines) => {
        const td = tr.insertCell();
        td.textContent = text;
        for (const line of lines) if (line) td.append(make("small", line));
      };
      const decision = ["allow", "block"].includes(e.action) ? e.action + " · " + (reasons.get(e.reason) || "other") : "";
      const relationship = typeof e.thirdParty === "boolean" ? (e.thirdParty ? "Third party" : "Same party") : "";
      const linked = RequestInspector.chain(e, report.requests);
      const info = RequestInspector.describe(e);
      cell("#" + e.row + " · " + fmt(e.time).slice(11), fmt(e.time).slice(0, 10));
      cell(e.method + " " + e.type.replaceAll("_", " "), RequestInspector.context(e),
        info.basis === "Endpoint match" ? info.name : "");
      cell(e.mode || "—", decision, relationship);
      cell(RequestInspector.outcome(e), linked && ("Chain " + e.chain + " · Step " + e.hop));
    }
    const wrap = make("div", undefined, "table");
    wrap.append(table);
    return wrap;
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
    description.append(make("span", stats.join(" · "), "stat"), make("span", explanation, "note"));
    summary.append(title, description);
    const detail = make("div", undefined, "evidence");
    if (types.length > 1) detail.append(make("p", types.join(" · ")));
    detail.append(make("p", group.listed
      ? "Covered by the seven-domain list. Mode, third-party status and exceptions affect the decision."
      : "Outside the seven-domain list. Standard mode does not target this host by default.", "more"));
    for (const info of profiles.values()) {
      const why = make("div", undefined, "profile");
      why.append(make("strong", [info.name, info.basis, plural(info.n, "row")].join(" · ")));
      if (profiles.size > 1) why.append(make("p", info.note));
      why.append(make("p", "Possible data · " + info.possible));
      if (info.url) {
        const link = make("a", info.source + " ↗");
        link.href = info.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        why.append(link);
      }
      detail.append(why);
    }
    const paths = new Map();
    for (const e of events) {
      const line = RequestInspector.chain(e, report.requests);
      if (line) paths.set(e.chain, line);
    }
    for (const [chain, line] of paths) detail.append(make("p", "Chain " + chain + " · " + line, "path"));
    detail.append(evidence(events));
    container.append(summary, detail);
    return container;
  }

  function filter() {
    if (!report) return;
    const q = $("search").value.toLowerCase().trim();
    const choice = $("filter").value;
    const list = $("groups");
    list.replaceChildren();
    let n = 0;
    for (const g of report.groups) {

      const rows = g.events.filter(e => {
        if (outcome && e.outcome !== outcome) return false;
        const description = RequestInspector.describe(e);
        if (q && ![g.host, e.initiator, description.name, description.area, description.note, description.basis]
          .join(" ").toLowerCase().includes(q)) return false;
        switch (choice) {
          case "matches": return description.basis === "Endpoint match";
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
      n += rows.length;
      list.append(card(g, rows));
    }
    $("matches").textContent = plural(list.childElementCount, "host") + " · " +
      n + " of " + report.requests.length + " entries" +
      (list.childElementCount ? " · Expand a host for evidence and sources" : " · No matching entries");
    $("reset").hidden = !outcome && !q && choice === "all";
    for (const button of $("outcomes").children) button.setAttribute("aria-pressed", String(button.value === outcome));
  }

  function reset() {
    outcome = "";
    $("search").value = "";
    $("filter").value = "all";
    filter();
  }

  function display(snapshot, issuedAt) {
    report = summarise(snapshot);
    const browser = snapshot.browser || "Firefox";
    $("site").textContent = snapshot.site;
    $("meta").textContent = browser + " · Extension v" + snapshot.version + " · " + snapshot.mode + " at export · " + fmt(issuedAt) + " UTC";
    $("origin").textContent = "Signature matches the included key";
    $("trust").textContent = "The JSON passed an integrity check against its own key. Compare your separately saved fingerprint and checkpoint with the project verifier to detect a substituted file. Explanations are generated locally from the signed fields.";
    const { requests, groups, counts, posts, postHosts, noStatus, signals } = report;
    const story = ["The browser recorded " + requests.length + (requests.length === 1 ? " request entry" : " request entries") +
      " across " + plural(groups.length, "host") + "."];
    const matches = requests.filter(e => RequestInspector.describe(e).basis === "Endpoint match");
    if (matches.length) story.push(plural(matches.length, "row") + " matched a documented endpoint pattern.");
    if (posts) story.push(plural(posts, "POST") + " completed across " + plural(postHosts, "host") + ".");
    if (counts.has("redirected") || counts.has("cached")) story.push("Redirects and cache hits can add rows without a new transfer.");
    $("story").textContent = story.join(" ");
    $("coverage").textContent = (counts.has("redirected")
      ? "Redirects without a recorded HTTP status code · " + noStatus + " of " + counts.get("redirected") + ". " : "") +
      "A dash means the field was unavailable. Page signals are counted separately (" + signals + " entries).";
    const warnings = [];
    if (!snapshot.identificationVersion) warnings.push("Earlier receipt. Initiating hosts, endpoint matches and chain links were not recorded.");
    if (snapshot.partial || snapshot.fullHostAccess === false) warnings.push("Coverage was limited.");
    if (snapshot.instrumented === false) warnings.push("Page signals were unavailable.");
    if (snapshot.dropped) warnings.push(snapshot.dropped + " older entries were omitted.");
    if (signals) warnings.push(signals + " canvas entries are excluded. The receipt cannot tie them to a request.");
    $("gaps").textContent = warnings.join(" ");
    $("gaps").hidden = !warnings.length;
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
    reset();
  }

  $("search").oninput = $("filter").onchange = filter;
  $("reset").onclick = reset;
  $("open").onclick = () => $("file").click();
  async function load(read) {
    $("open").disabled = true;
    $("report").hidden = $("empty").hidden = $("notice").hidden = true;
    try {
      const record = await read();
      if (!Array.isArray(record?.snapshot?.events) || record.snapshot.events.length > 200) throw new Error();
      await Receipts.verify(record);
      display(record.snapshot, record.issuedAt);
    } catch {
      report = null;
      $("groups").replaceChildren();
      $("notice").textContent = "This preview has expired or the receipt could not be verified. Reopen the inspector from the extension or select the original signed JSON (up to 2 MB).";
      $("notice").hidden = $("empty").hidden = false;
    } finally {
      $("open").disabled = false;
    }
  }

  $("file").onchange = () => {
    const file = $("file").files[0];
    if (!file) return;
    $("file").value = "";
    load(async () => {
      if (file.size > 2_000_000) throw new Error();
      return JSON.parse(await file.text());
    });
  };

  if (location.hash && ["moz-extension:", "chrome-extension:"].includes(location.protocol)) {
    load(async () => {
      const session = (globalThis.browser ?? globalThis.chrome).storage.session;
      const key = "inspect:" + location.hash.slice(1);
      const { [key]: record } = await session.get(key);
      await session.remove(key);
      return record;
    });
  }
})();
