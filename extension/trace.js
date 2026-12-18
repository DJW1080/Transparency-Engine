// Live tracing is a separate, transient view. The target's isolated script
// connects back so the browser supplies its tab, frame and (where available)
// document ID. No request payloads, debugger or changes to blocking policy.
(() => {
  "use strict";
  const api = globalThis.browser ?? chrome;
  const $ = id => document.getElementById(id);
  const target = /^#(\d+)\.([a-f0-9]{32})$/.exec(location.hash);
  const tabId = Number(target?.[1]), key = target?.[2];
  const clock = new Intl.DateTimeFormat("en-GB", {hour:"2-digit", minute:"2-digit", second:"2-digit"});
  const browserName = location.protocol === "moz-extension:" ? "Firefox" : "Chrome";
  let watch, selected, timer;
  const make = (tag,text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  function name(e) {
    if (e.kind === "request") return e.method + " · " + e.host;
    if (e.kind === "call") return e.api + " called";
    if (TraceLog.isAudio(e.api)) return "Audio read · " + e.api;
    return e.api === "email" ? "Email field read" : "Canvas read · " + e.api;
  }
  function script(e) {
    return e.script ? "Possible script host · " + e.script : "Script host unavailable";
  }
  const resource = type => type === "xmlhttprequest" ? "fetch or XHR" : type;

  const matches = {
    A:"Address A", B:"Address B", hA:"SHA-256 of A", hB:"SHA-256 of B",
    mixed:"Multiple matches", none:"No match", skipped:"Check skipped"
  };
  const labels = {
    literal:"Address followed the changes", sha256:"SHA-256 followed the changes",
    variable:"Baseline varied", fixed:"Same value each time", inconclusive:"Inconclusive"
  };
  const phases = ["Baseline", "Repeat", "Change", "Repeat", "Return"];
  const guidance = [
    "Use A for the first pass. Pick one action you can repeat without reloading the page.",
    "Use the same A again. Keep the action and waiting time as close as possible to pass 1.",
    "Change only the address to B. Keep the page and protection settings the same.",
    "Repeat with B to check that the change happens again.",
    "Switch back to the original A. Check whether the request switches back too."
  ];
  function duration(ms) {
    return ms < 100 ? "under 0.1 s" : (ms / 1000).toFixed(1) + " s";
  }
  function skippedNotice(count) {
    return count + (count === 1 ? " URL exceeded" : " URLs exceeded") +
      " 8,192 characters. Trace skipped those query checks. Other matches cover only the checked URLs.";
  }
  function reason(log, group, gap) {
    if (gap) return gap;
    const [host, method] = group.key;
    if (!Policy.canonicalHost(host)) return "The browser reported an unsupported hostname.";
    if (method === "OTHER") return "The request method could not be identified.";
    if (group.route === "unknown") return "Trace could not check whether the matching values used the same route. Clear rows and repeat the test.";
    if (group.route === "baseline" || group.route === "changed") {
      const when = group.route === "baseline" ? "between passes 1 and 2 while both used A" : "during the test";
      return "The protocol, port, path or matching parameter name changed " + when + ". These values could belong to different requests.";
    }
    if (group.classification === "variable") return group.ids[0].length !== group.ids[1].length ?
      "The request count changed between passes 1 and 2, before the switch to B. Background activity or different timing could explain it." :
      "The query match changed between passes 1 and 2, while both passes asked for A. Repeat with the same action and timing.";
    if (group.ids.some(ids => ids.length > 1)) return "More than one request matched this pattern in a pass.";
    if (group.ids.some(ids => !ids.length)) return "This pattern was missing from at least one pass.";
    const values = group.ids.map(([id]) => log.observation(id).category);
    if (values.includes("skipped")) return "A URL exceeded 8,192 characters and could not be checked.";
    if (values.includes("mixed")) return "A request had more than one matching query value.";
    if (values.includes("none")) return "A query had no complete match. Other encodings and request bodies could hide a value.";
    if (group.classification === "fixed") return matches[values[0]] + " matched in every pass, even when the test address changed.";
    if (group.classification === "literal") return log.sequence.length === 5 ?
      "A whole query value matched A twice, then B twice, then A again." :
      "Complete query values matched A, then B, then A.";
    if (group.classification === "sha256") return "The hashes matched in order. The address itself may never have appeared in the URL.";
    if (values.length === 5 && values[2] !== values[3]) return "The two B passes gave different matches. The change did not repeat.";
    if (values.length === 5 && values[0] !== values[4]) return "The last match differed from the first when the test returned to A.";
    return "The values or their formats did not follow the test sequence.";
  }
  // Late responses update just the status, preserving keyboard focus and
  // each link to the underlying evidence.
  function showOutcomes(session) {
    if (!session.outcomes) return;
    for (const event of session.log.events) {
      const item = session.outcomes.get(event.id);
      if (!item) continue;
      const uncertain = event.outcome === "failed" || event.status >= 400;
      const label = RequestInspector.outcome(event) + (uncertain ? " · May have arrived" : "");
      if (item.textContent !== label) item.textContent = label;
      item.className = uncertain ? "attention" : "subtle";
    }
  }
  function showResults(session) {
    const {log, partial, limited, baseline} = session;
    session.shownDropped = log.dropped;
    const gap = log.dropped ? "Earlier rows were discarded. Clear rows to start again." :
      log.missingId ? "The browser could not identify the document for every request." :
      log.timingGap ? "A request start arrived late or its timing was uncertain. Clear rows and repeat the test." :
      partial || limited ? "Coverage was incomplete. Some requests may be missing." : session.modeGap || "";
    const results = $("repeatResults");
    const groups = log.results(Boolean(gap));
    results.replaceChildren();
    session.outcomes = new Map();
    if (log.skippedQueries) {
      const warning = make("p",skippedNotice(log.skippedQueries));
      warning.className = "attention";
      results.append(warning);
    }
    if (baseline) {
      const matched = groups.filter(g => ["literal","sha256"].includes(g.classification)).length;
      const varied = groups.filter(g => g.classification === "variable").length;
      const summary = make("p",gap ? "Check the limits below before interpreting these results." :
        groups.length + (groups.length === 1 ? " pattern" : " patterns") + " observed · " +
        matched + " followed the address · " + varied + " varied at baseline");
      summary.className = "controlledSummary";
      results.append(summary);
      if (!session.modeGap) results.append(make("p","Protection mode · " + (session.sampledMode === "strict" ? "Strict" : "Standard") +
        " at the start and end of each pass. Timing, page state and other scripts can affect the results."));
      const order = {literal:0, sha256:0, variable:1, fixed:2, inconclusive:3};
      groups.sort((a,b) => order[a.classification] - order[b.classification]);
    }
    if (!groups.length) {
      results.append(make("h3",gap ? "Inconclusive" : "No request observed"),
        make("p",gap || "Trace saw no requests during these passes. Some activity can be missed."));
    } else {
      const limits = make("p","");
      limits.className = "matchLimits";
      limits.append(make("strong","Browser evidence only. "),
        make("span","A match can come from a separate copy. The source field, script, delivery and later use are unknown. Even a failed request can reach a server."));
      results.append(limits);
    }
    for (const group of groups) {
      const [host, method, type, endpoint, hop] = group.key;
      const details = [host, method, resource(type), endpoint, "Step " + hop].filter(Boolean);
      const article = document.createElement("article");
      article.dataset.result = group.classification;
      const consistency = group.route === "same" ? " The protocol, port, path and matching parameter name stayed the same." : "";
      article.append(make("strong",details.join(" · ")), make("h3",labels[group.classification]),
        make("p",reason(log, group, gap) + consistency));
      if (baseline) {
        const service = RequestInspector.describe({host,method,type,endpoint});
        const company = RequestInspector.company(host);
        const association = make("p",service.name + " · " + (company ?
          "Associated company · " + company.name : "Company unknown") + ". Open a row for the basis and limits.");
        association.className = "subtle";
        article.append(association);
      }
      const passes = document.createElement("ol");
      group.ids.forEach((ids,i) => {
        const pass = make("li","Pass " + (i+1) + (baseline ? " · " + log.sequence[i] : "") + (ids.length ? "" : " · No request"));
        for (const id of ids) {
          const row = make("span",matches[log.observation(id).category]);
          const status = make("small","");
          session.outcomes.set(id, status);
          const button = make("button","View row " + id);
          button.onclick = () => {
            if (!log.observation(id)) return showResults(session);
            select(id);
            $("details").focus();
          };
          row.append(status, button);
          pass.append(row);
        }
        passes.append(pass);
      });
      article.append(passes);
      results.append(article);
    }
    showOutcomes(session);
    results.append(make("p","Check a separate receiver record for arrival. Forwarding, later access, retention or sale need independent evidence."));
    results.hidden = false;
  }
  function showPass(log) {
    const pass = log?.pass;
    const controlled = log?.sequence.length === 5;
    const plan = $("passPlan");
    plan.hidden = !controlled;
    plan.replaceChildren();
    $("quickSequence").hidden = controlled;
    $("passGuide").hidden = !controlled || !pass;
    $("passGuide").textContent = controlled && pass ? guidance[pass-1] : "";
    if (controlled) {
      const times = log.durations;
      phases.forEach((phase,i) => {
        const step = make("li",(i+1) + " · " + log.sequence[i]);
        if (i < times.length) step.dataset.done = "true";
        if (i+1 === pass) step.setAttribute("aria-current","step");
        step.append(make("small",i < times.length ? duration(times[i]) : phase));
        plan.append(step);
      });
    }
    $("repeatBox").hidden = !log;
    $("passActions").hidden = Boolean(log?.finished);
    $("repeatAddress").value = log?.currentAddress() || "";
    $("selectRepeat").disabled = !pass;
    $("startPass").disabled = !pass || log.open;
    $("endPass").disabled = !pass || !log.open;
    $("passStatus").textContent = !log ? "" : log.finished ? "Checking website access…" :
      !pass ? "Preparing test addresses…" :
      "Pass " + pass + " of " + log.sequence.length + " · " + log.sequence[pass-1] + (log.open ? " · Recording" : " · Ready");
    $("repeatResults").hidden = true;
    $("repeatResults").replaceChildren();
  }

  const fullAccess = () => api.permissions.contains({origins:["http://*/*","https://*/*"]});
  function current(session, generation) {
    if (watch !== session || session.generation !== generation) return false;
    if (Date.now() < session.until) return true;
    stop("Five minutes elapsed. The live trace was erased.");
    return false;
  }
  async function prepareRepeat(session) {
    const generation = ++session.generation;
    session.checked = false;
    session.outcomes = null;
    session.modeChecks = [];
    session.modeGap = session.sampledMode = "";
    showPass(session.log);
    try {
      const access = await fullAccess();
      if (!current(session, generation)) return;
      if (session.access && !access) return ended();
      session.partial ||= !access;
      session.access = access;
      if (!access) render();
      const trial = await RepeatTest.prepare(session.baseline);
      if (!current(session, generation)) return trial.erase();
      session.log.attachTrial(trial);
      showPass(session.log);
      if (document.activeElement === document.body) $("selectRepeat").focus();
    } catch {
      if (current(session, generation)) stop("Could not prepare the test addresses. This trace was erased.");
    }
  }
  function sampleMode(session) {
    if (!session.baseline) return;
    // Do not make recording wait for the background worker. Hold only
    // its mode label, scoped to this generation of the controlled test.
    session.modeChecks.push(api.runtime.sendMessage({type:"traceMode"}).catch(() => null));
  }
  async function checkResults(session) {
    const {generation} = session;
    try {
      const [page, access, modes] = await Promise.all([info(), fullAccess(), Promise.all(session.modeChecks),
        session.log.routesReady]);
      if (!current(session, generation)) return;
      if (!page?.active || (session.access && !access)) return ended();
      session.partial ||= !access;
      if (session.baseline) {
        if (modes.length !== session.log.sequence.length * 2 ||
            modes.some(mode => !["standard","strict"].includes(mode))) {
          session.modeGap = "The protection mode could not be checked for every pass. Start a fresh test.";
        } else if (new Set(modes).size > 1) {
          session.modeGap = "The protection mode changed during the test. Use one mode and try again.";
        } else session.sampledMode = modes[0];
      }
      session.checked = true;
      $("passStatus").textContent = session.baseline ? "All five passes complete" : "All three passes complete";
      showResults(session);
      $("repeatResults").focus();
    } catch {
      if (current(session, generation)) ended();
    }
  }

  function comparisonRow(group) {
    const {host, method, type, before, after} = group;
    const row = document.createElement("tr");
    const heading = make("th", host);
    heading.scope = "row";
    heading.append(make("small", method + " · " + resource(type)));
    if (!before.length || !after.length) {
      heading.append(make("span", before.length ? "Only before" : "Only after"));
    }
    row.append(heading);
    for (const [period, ids] of [["before", before], ["after", after]]) {
      const cell = document.createElement("td");
      if (ids.length) {
        const link = make("button", String(ids.length));
        link.setAttribute("aria-label", ids.length + " " + period + " the mark. Inspect latest " +
          method + " · " + host + " · " + resource(type));
        link.onclick = () => {
          select(ids.at(-1));
          $("details").focus();
        };
        cell.append(link);
      } else cell.textContent = "0";
      row.append(cell);
    }
    return row;
  }
  function showComparison(log) {
    const result = log.comparison;
    $("mark").hidden = log.marked || Boolean(log.dropped);
    $("finish").hidden = !log.marked || Boolean(result);
    $("resetComparison").hidden = !log.marked;
    $("resetComparison").textContent = result ? "Reset comparison" : "Cancel";
    $("compareTitle").textContent = result ? "Before and after the mark" :
      log.marked ? "Watching after the mark" : "Compare requests";
    $("comparison").hidden = !result;
    $("comparisonRows").replaceChildren();
    $("beforeTime").textContent = $("afterTime").textContent = "";
    const hint = $("compareHint");
    if (log.dropped) {
      hint.textContent = "Earlier rows were lost. Clear rows to start a fresh comparison.";
    } else if (!result) {
      hint.textContent = log.marked ?
        "Do one thing on the page, then return here to compare." :
        "Before includes requests since Start or Clear rows. Mark just before one action.";
    } else {
      $("beforeTime").textContent = duration(result.beforeMs);
      $("afterTime").textContent = duration(result.afterMs);
      hint.textContent = result.rows.length ?
        "Counts stay fixed as the trace continues. Select a count to inspect its latest request." :
        "No browser requests were observed in either period. Some activity can be missed.";
      const change = row => row.after.length - row.before.length;
      const rows = [...result.rows].sort((a,b) => change(b) - change(a));
      $("comparisonRows").replaceChildren(...rows.map(comparisonRow));
    }
  }
  function showDetails(log) {
    const panel = $("details");
    const event = log.events.find(e => e.id === selected);
    panel.replaceChildren();
    if (!event) {
      panel.append(make("h3","What left this page?"),
        make("p",watch.repeat ? "Select a row to check its query match and browser outcome." :
          "Select a request to check its destination, possible contents and outcome. Select a read to see what the page reported."));
      return;
    }
    const request = event.kind === "request";
    const info = TraceLog.explain(event, log.events);
    const label = make("div",(request ? "Browser observation" : "Page report") + " · " + clock.format(event.time));
    if (watch.repeat) label.textContent += " · Row " + event.id;
    label.className = "label";
    panel.append(label, make("h3",name(event)));
    if (request) {
      const {service} = info;
      const company = RequestInspector.company(event.host);
      const outcome = make("div","");
      outcome.className = "observation";
      outcome.append(make("strong", RequestInspector.outcome(event) + " · " + resource(event.type)));
      const steps = RequestEvidence.stages(event);
      const stages = make("p", steps.length ? steps.join("  →  ") : "No send or response stage recorded");
      stages.className = "stages";
      outcome.append(stages, make("p", info.delivery));
      panel.append(outcome, make("p",RequestInspector.context(event)),
        make("p",info.frequency + " retained " + (info.frequency === 1 ? "request" : "requests") + " with this host, method and type."));
      const path = RequestInspector.chain(event, log.events);
      if (path) panel.append(make("p","Redirect chain · " + path));
      const exact = event.testHint === "exact";
      const flagged = event.queryHint === "possibleEmail";
      const heading = make("h4", exact ? "Test address matched" : flagged ? "Possible email in URL" : "Request contents unknown");
      if (flagged || exact) heading.className = "attention";
      const observation = log.observation(event.id);
      if (watch.repeat) heading.textContent = observation ?
        "Pass " + observation.pass + " · " + matches[observation.category] : "No pass assigned";
      panel.append(heading, make("p",watch.repeat ?
        (observation?.category === "skipped" ? "This URL exceeded 8,192 characters. Its query was skipped." :
          observation ? "Only complete query values were checked. A match could come from another copy. Its source and delivery are unknown." :
          "This request was outside a pass or its start time was uncertain. Its query was not checked.") : info.data), make("p",info.limit),
        make("h4", service.name + " · " + service.basis), make("p",service.note), make("p",service.possible));
      if (service.source) panel.append(make("small","Reference · " + service.source));
      panel.append(make("h4", company ? "Associated company · " + company.name : "Company unknown"));
      if (company) {
        const source = make("small", "Checked " + company.checked);
        for (const ref of [company, company.organisation]) {
          const link = make("a", ref.source + " ↗");
          link.href = ref.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          source.append(" · ",link);
        }
        panel.append(make("p", company.note + " " + company.organisation.text),
          make("p", "These associations cannot establish who received data."), source);
      } else {
        panel.append(make("p", "The local directory has no verified company association for this host."));
      }
      panel.append(make("h4","What you can do"), make("p",info.advice),
        make("p","To limit future requests, select the request in the shield and review its block options. Blocking may interrupt the site."));
    } else {
      panel.append(make("b",script(event)), make("p",info.data),
        make("p",info.frequency + " retained " + (info.frequency === 1 ? "report" : "reports") + " for this API."),
        make("p",info.limit));
    }
    if (watch.repeat) return;
    // Show context on both sides of the selection. The two channels can
    // arrive out of order. No inferred edges or links enter a receipt.
    const context = log.events.filter(e => (e.kind === "request") !== request &&
      Math.abs(e.time - event.time) <= 5000).sort((a,b) =>
        Math.abs(a.time-event.time) - Math.abs(b.time-event.time)).slice(0,5);
    panel.append(make("h4",request ? "Nearby page reports" : "Nearby browser requests"),
      make("p",context.length ? "Up to five within 5 seconds either side. These may be unrelated." :
        "None observed within 5 seconds either side. Coverage can be incomplete."));
    for (const e of context) {
      const button = make("button",clock.format(e.time) + " · " + name(e));
      button.onclick = () => select(e.id);
      panel.append(button);
    }
  }
  function select(id) {
    selected = id;
    $("filter").value = "all";
    render();
    $("events").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
  }
  function showTest(log) {
    const address = log?.testAddress || "";
    $("experiment").hidden = $("exactOption").hidden = !address;
    if ($("testAddress").value !== address) $("testAddress").value = address;
    const matches = log?.events.filter(e => e.testHint === "exact") || [];
    $("showExact").disabled = !matches.length;
    const skipped = log?.events.filter(e => e.testHint === "skipped").length;
    const count = address ? matches.length + (matches.length === 1 ? " matching request" : " matching requests") +
      " in this view. " + (skipped ? skipped + " long URLs skipped. " : "") +
      "Only complete query values are checked. Delivery needs separate evidence." : "";
    if ($("testCount").textContent !== count) $("testCount").textContent = count;
  }
  function render() {
    if (!watch) return;
    const { log, partial, limited, repeat } = watch;
    showTest(log);
    if (watch.checked && log.dropped !== watch.shownDropped) showResults(watch);
    else if (watch.checked) showOutcomes(watch);
    const alerts = [];
    if (repeat && (partial || log.missingId)) alerts.push("Some website access or document identifiers were unavailable.");
    else if (partial) alerts.push("Some page hooks or document identifiers were unavailable.");
    if (log.timingGap) alerts.push("A request start arrived late or its timing was uncertain.");
    if (log.skippedQueries) alerts.push(skippedNotice(log.skippedQueries));
    if (limited) alerts.push("The 1,000 page report limit was reached. Further page reports are omitted.");
    if (log.dropped) alerts.push(log.dropped + " older entries were discarded.");
    if (!repeat && log.dropped && (!$("mark").hidden || !$("resetComparison").hidden)) showComparison(log);
    $("gaps").hidden = !alerts.length;
    $("gaps").textContent = alerts.join(" ");
    $("counts").textContent = (repeat ? ["request"] : ["read","call","request"]).map(kind => {
      const n = log.events.filter(e => e.kind === kind).length;
      return n + " " + kind + (n === 1 ? "" : "s");
    }).join(" · ");
    const filter = $("filter").value;
    const visible = log.events.filter(e => filter === "all" || e.kind === filter ||
      e.queryHint === filter || e.testHint === filter);
    $("none").hidden = visible.length > 0;
    $("none").textContent = log.events.length ? "No matching events yet." :
      "No events yet. Return to the watched page and interact with it.";
    const list = $("events");
    const existing = new Map([...list.children].map(el => [Number(el.dataset.id), el]));
    let cursor = list.firstElementChild;
    for (const e of visible.reverse()) {
      let row = existing.get(e.id);
      if (!row) {
        row = make("button","");
        row.className = e.kind;
        row.dataset.id = e.id;
        row.append(make("time",clock.format(e.time)),make("span",name(e)),make("small",""));
        if (repeat) row.children[1].textContent = "Row " + e.id + " · " + name(e);
        if (e.testHint === "exact" || e.queryHint === "possibleEmail") {
          const flag = make("strong", e.testHint === "exact" ? "Test address matched" : "Possible email in URL");
          flag.className = "attention";
          row.children[1].append(flag);
        }
        row.onclick = () => { selected = e.id; render(); };
      }
      row.setAttribute("aria-pressed",String(selected === e.id));
      row.lastChild.textContent = e.kind === "request" ? RequestInspector.outcome(e) + " · " + resource(e.type) : script(e);
      if (cursor !== row) list.insertBefore(row,cursor);
      cursor = row.nextElementSibling;
    }
    while (list.children.length > visible.length) list.lastElementChild.remove();
    showDetails(log);
  }
  function schedule() {
    timer ??= setTimeout(() => { timer = null; render(); }, 120);
  }
  function stop(message) {
    const prior = watch;
    if (!prior) return;
    watch = null;
    for (const off of prior.cleanup) off();
    prior.port?.disconnect();
    prior.log?.erase();
    showTest(null);
    showPass(null);
    if (prior.log) showComparison(prior.log);
    clearTimeout(timer);
    timer = selected = null;
    $("live").hidden = $("running").hidden = true;
    $("events").replaceChildren();
    $("details").replaceChildren();
    $("filter").value = "all";
    $("email").checked = $("audio").checked = $("query").checked = $("test").checked = false;
    $("canvas").checked = true;
    $("counts").textContent = $("gaps").textContent = "";
    $("clock").textContent = "";
    $("label").textContent = "Watch off";
    $("message").hidden = false;
    $("message").textContent = message;
    $("more").hidden = false;
    $("options").hidden = false;
    $("site").textContent = "Trace my data";
    update();
    checkPage(message);
  }
  const ended = () => stop("The page disconnected or changed. This trace was erased.");
  const options = ["canvas","audio","email","query","test"];
  function update() {
    $("start").disabled = Boolean(watch) || !options.some(id => $(id).checked);
    $("baseline").disabled = $("repeat").disabled = Boolean(watch);
    for (const id of options) $(id).disabled = Boolean(watch?.repeat);
  }
  async function info() {
    if (!target) return null;
    const result = await api.tabs.sendMessage(tabId, {type:"traceInfo"}, {frameId:0}).catch(() => null);
    return result?.key === key ? result : null;
  }
  async function checkPage(message) {
    const page = await info();
    if (watch) return;
    if (!page || page.active) {
      $("options").hidden = true;
      $("message").textContent = page?.active ? "This page already has a live trace. Stop it first." :
        "Open the shield on a regular website and choose Trace. If this page changed, reopen Trace there.";
      return;
    }
    $("site").textContent = page.site;
    $("options").hidden = false;
    $("message").textContent = message || "Watch what scripts access and which requests the browser observes while you use this page.";
    update();
  }
  async function start(repeat, baseline = false) {
    if (watch || (!repeat && $("start").disabled)) return;
    const [canvas, audio, email, query, test] = options.map(id => !repeat && $(id).checked);
    const reads = canvas && email ? "both" : canvas ? "canvas" : email ? "email" : "";
    const mode = [reads, audio && "audio"].filter(Boolean).join("+") || "network";
    const session = watch = {cleanup: [], until:Date.now()+300000, repeat, baseline, generation:0};
    update();
    const listen = (event, fn, ...args) => {
      event.addListener(fn, ...args);
      session.cleanup.push(() => event.removeListener(fn));
    };
    const fail = () => stop("Could not attach to this page. Check website access, reload the page and reopen Trace.");
    const ticket = crypto.randomUUID();
    const timeout = setTimeout(() => { if (watch === session) fail(); }, 4500);
    session.cleanup.push(() => clearTimeout(timeout));
    function tick() {
      if (watch !== session) return;
      const seconds = Math.ceil((session.until-Date.now())/1000);
      if (seconds <= 0) return stop("Five minutes elapsed. The live trace was erased.");
      $("clock").textContent = Math.floor(seconds/60) + ":" + String(seconds%60).padStart(2,"0") + " left";
    }
    listen(api.runtime.onConnect, port => {
      const from = port.sender;
      if (watch !== session || session.port || port.name !== "watch:"+ticket ||
          from?.id !== api.runtime.id || from.tab?.id !== tabId || from.tab.incognito ||
          from.frameId !== 0 || !Policy.host(from.url)) return;
      session.port = port;
      const { documentId } = from;
      const log = session.log = TraceLog.create({tabId, documentId, email, canvas, audio, query, test, repeat, browser:browserName});
      listen(port.onDisconnect, ended);
      listen(port.onMessage, msg => {
        if (watch !== session) return;
        if (Date.now() >= session.until) return tick();
        if (msg.type === "started" && !session.started) {
          session.started = true;
          clearTimeout(timeout);
          session.partial = msg.partial || !documentId;
          $("label").textContent = baseline ? "Watching · Controlled test · Requests only" :
            repeat ? "Watching · Repeat a test · Requests only" : "Watching · " + [canvas && "Canvas", audio && "Audio",
            email && "Email fields", query && "URL check", test && "Test address"].filter(Boolean).join(" + ");
          $("options").hidden = $("more").hidden = true;
          $("live").hidden = $("running").hidden = false;
          $("message").hidden = true;
          $("compareBox").hidden = $("filter").hidden = $("timelineHint").hidden = repeat;
          if (repeat) prepareRepeat(session);
          else showComparison(log);
          tick();
          render();
        } else if (msg.type === "limit") {
          session.limited = true;
          if (session.checked) showResults(session);
          schedule();
        }
        else if (msg.type === "signal" && log.signal(msg)) schedule();
      });
      try {
        const filter = {urls:["http://*/*","https://*/*"], tabId};
        for (const [event,phase] of [["onBeforeRequest","start"],["onSendHeaders","send"],
          ["onResponseStarted","response"],["onCompleted","complete"],
          ["onBeforeRedirect","redirect"],["onErrorOccurred","error"]]) {
          if (phase === "response" && !api.webRequest[event]) continue;
          listen(api.webRequest[event], d => {
            if (watch !== session || d.tabId !== tabId) return;
            if (Date.now() >= session.until) return tick();
            if (phase === "start" && d.type === "main_frame") return ended();
            const hadGap = log.timingGap;
            const added = log.network(d,phase);
            const newGap = !hadGap && log.timingGap;
            // A queued start can add a competing row even after the result
            // was shown. Withdraw claims as soon as the gap is known.
            if (session.checked && phase === "start" && (newGap ||
                (added && log.observation(log.events.at(-1).id)) ||
                (!session.shownDropped && log.dropped))) showResults(session);
            if (added || newGap) schedule();
          }, filter);
        }
        listen(api.tabs.onRemoved, id => { if (id === tabId) ended(); });
        listen(api.tabs.onUpdated, (id,change) => { if (id === tabId && change.url) ended(); });
        listen(api.permissions.onRemoved, ended);
        const interval = setInterval(tick, 1000);
        session.cleanup.push(() => clearInterval(interval));
        port.postMessage({watch:mode});
      } catch { fail(); }
    });
    try {
      const accepted = await api.tabs.sendMessage(tabId, {type:"traceStart",ticket,key}, {frameId:0});
      if (!accepted && watch === session) fail();
    } catch { if (watch === session) fail(); }
  }

  for (const id of options) $(id).onchange = update;
  $("selectAddress").onclick = () => {
    $("testAddress").focus();
    $("testAddress").select();
  };
  $("showExact").onclick = () => {
    const latest = watch?.log?.events.findLast(e => e.testHint === "exact");
    if (!latest) return;
    selected = latest.id;
    $("filter").value = "exact";
    render();
    $("details").focus();
  };
  $("start").onclick = () => start(false);
  $("repeat").onclick = () => start(true);
  $("baseline").onclick = () => start(true,true);
  $("selectRepeat").onclick = () => {
    $("repeatAddress").focus();
    $("repeatAddress").select();
  };
  $("startPass").onclick = () => {
    if (!watch?.repeat || !watch.log?.beginPass()) return;
    sampleMode(watch);
    showPass(watch.log);
    $("return").focus();
  };
  $("endPass").onclick = () => {
    if (!watch?.repeat || !watch.log?.endPass()) return;
    sampleMode(watch);
    showPass(watch.log);
    if (watch.log.finished) checkResults(watch);
    else $("selectRepeat").focus();
  };
  $("stop").onclick = () => stop("Stopped and erased this trace.");
  $("clear").onclick = () => {
    if (!watch?.log) return;
    watch.log.clear();
    selected = null;
    $("filter").value = "all";
    if (watch.repeat) prepareRepeat(watch);
    else showComparison(watch.log);
    render();
  };
  $("filter").onchange = () => { selected = null; render(); };
  const returnToPage = () => api.tabs.update(tabId,{active:true}).catch(ended);
  $("return").onclick = returnToPage;
  $("mark").onclick = () => {
    if (!watch?.log?.mark()) return;
    showComparison(watch.log);
    $("finish").focus();
    returnToPage();
  };
  $("finish").onclick = () => {
    if (!watch?.log?.finishComparison()) return;
    showComparison(watch.log);
    $("resetComparison").focus();
  };
  $("resetComparison").onclick = () => {
    if (!watch?.log) return;
    watch.log.resetComparison();
    showComparison(watch.log);
    $("mark").focus();
  };
  window.addEventListener("pagehide", ended);
  document.addEventListener("visibilitychange", () => {
    if (watch && Date.now() >= watch.until) stop("Five minutes elapsed. The live trace was erased.");
  });
  checkPage();
})();
