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
  const receiptTime = time => Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime()) ?
    clock.format(time) : "Time unavailable";
  const browserName = location.protocol === "moz-extension:" ? "Firefox" : "Chrome";
  let watch, selected, timer;
  // Read only the opt-in. The independent map can still record actions while
  // Trace is open, but its page data and reports do not belong in this view.
  async function showAutomaticSetting() {
    const setting = "automaticReportsV2";
    const status = $("automaticStatus");
    const unknown = "Automatic report setting unavailable";
    const display = pref => {
      if (pref === undefined) status.textContent = "Automatic reports off";
      else if (![0, 1, 7, 30].includes(pref?.days) || typeof pref.revision !== "string" || !pref.revision) {
        status.textContent = unknown;
      } else status.textContent = pref.days ?
        "Automatic reports on · " + pref.days + (pref.days === 1 ? " day" : " days") : "Automatic reports off";
    };
    let changed = false;
    try {
      api.storage.local.onChanged.addListener(changes => {
        if (!Object.hasOwn(changes, setting)) return;
        changed = true;
        display(changes[setting].newValue);
      });
      const data = await api.storage.local.get(setting);
      if (!changed) display(data[setting]);
    } catch {
      if (!changed) status.textContent = unknown;
    }
  }
  const make = (tag,text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  function name(e) {
    if (e.kind === "request") return e.method + " · " + e.host;
    if (e.kind === "call") return e.api + " called";
    if (TraceLog.isAudio(e.api)) return "Audio read · " + e.api;
    if (TraceLog.isDevice(e.api)) return "Device read · " + e.api;
    if (TraceLog.isGeometry(e.api)) return "Layout read · " + e.api;
    return e.api === "email" ? "Email field read" : "Canvas read · " + e.api;
  }
  function script(e) {
    if (TraceLog.isDevice(e.api) || TraceLog.isGeometry(e.api)) return "Script host not collected";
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
  const {duration, periodLabel, comparisonScope, periodNotes, groupName} = TraceReviewView;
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
  function showRepeatTiming(log) {
    const warning = $("repeatWarning");
    $("repeatTiming").hidden = !log?.futureStart;
    if (!log?.futureStart) {
      warning.textContent = "";
      return;
    }
    const when = log.futurePass ? "During pass " + log.futurePass + ", the browser" : "The browser";
    const message = "Inconclusive. " + when + " reported a start time later than the time Trace received the request. " +
      "Trace left it unassigned. More passes cannot resolve this. Restarting replaces both test addresses " +
      "and keeps the original time limit. Trace won’t repeat your action.";
    if (warning.textContent !== message) warning.textContent = message;
  }
  function showPass(log) {
    showRepeatTiming(log);
    const pass = log?.pass;
    const controlled = log?.sequence.length === 5;
    const plan = $("passPlan");
    plan.hidden = !controlled;
    plan.replaceChildren();
    $("quickSequence").hidden = controlled;
    $("passGuide").hidden = !controlled || !pass || log.futureStart;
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
  async function checkWatchAccess(session) {
    const {generation} = session;
    const risk = " Trace may miss requests to other destinations.";
    session.accessWarning = "Checking website access." + risk;
    let access;
    try { access = await fullAccess(); }
    catch { access = null; }
    if (!current(session, generation)) return;
    session.accessWarning = access === true ? "" : (access === false ?
      "Website access is restricted." : "Trace could not verify website access.") + risk;
    render();
  }
  const title = document.title;
  const periods = ["Quiet 1", "Quiet 2", "Action"];
  const gaps = {
    document:"The browser could not identify the document for every request.",
    rows:"Earlier rows were discarded.",
    invalid:"The browser did not supply a usable request start time.",
    future:"A request appeared to start after it was received.",
    boundary:"A request started on a period boundary.",
    late:"A request start arrived after its period ended.",
    clock:"The clocks disagreed or ran backwards.",
    timer:"The timer ran early or more than one second late.",
    focus:"Trace could not confirm the watched tab stayed active in the original window.",
    mode:"Protection mode changed or could not be verified.",
    deadline:"There is too little time left for another full period."
  };
  const findings = {
    actionOnly:["Only in action period", "Neither quiet period had this request pattern."],
    quietOnly:["Only in quiet periods", "This pattern appeared in both quiet periods and was absent during the action."],
    count:["Count changed", "The quiet periods matched. The number of requests changed in the action period."],
    outcome:["Outcome changed", "Counts matched, but the browser outcomes changed in the action period."],
    varied:["Already varied", "Counts or browser outcomes differed between the two quiet periods."],
    pending:["Outcome pending", "At least one request is unfinished. This result will update if a response arrives."],
    same:["Same counts and outcomes", "All three periods matched for this pattern."],
    inconclusive:["Inconclusive", "Trace could not identify the host or method reliably."]
  };
  function patternName({host, method, type}) {
    return [host, method, resource(type)].join(" · ");
  }
  function actionPattern(group) {
    const article = document.createElement("article");
    const description = document.createElement("div");
    description.append(make("h3",group.host), make("span",group.method + " · " + resource(group.type)),
      make("strong",""), make("p",""));
    const counts = make("ol","");
    counts.className = "actionCounts";
    group.ids.forEach((ids,i) => {
      const cell = make("li","");
      cell.append(make("span",periods[i]));
      if (ids.length) {
        const button = make("button",String(ids.length));
        button.setAttribute("aria-label",ids.length + (ids.length === 1 ? " request" : " requests") +
          " · " + periods[i] + " · " + patternName(group));
        button.onclick = () => openActionRows(group, i, button);
        cell.append(button);
      } else cell.append(make("span","0"));
      counts.append(cell);
    });
    article.append(description, counts);
    return article;
  }
  function closeActionRows(session) {
    $("details").querySelector("button")?.remove();
    $("actionRows").replaceChildren();
    $("actionRows").hidden = true;
    session.backToResults = session.outcomes = null;
    $("actionResults").hidden = false;
  }
  function openActionRows(group, periodIndex, trigger) {
    const session = watch;
    if (session?.step !== "results" || !trigger.isConnected || !current(session, session.generation)) return;
    const rows = $("actionRows");
    session.outcomes = new Map();
    session.backToResults = () => {
      if (!current(session, session.generation) || !trigger.isConnected) return;
      closeActionRows(session);
      render();
      trigger.focus();
    };
    rows.replaceChildren(make("h3",periods[periodIndex] + " · " + patternName(group)));
    const list = make("ol","");
    for (const id of group.ids[periodIndex]) {
      const item = make("li","");
      const button = make("button","View row " + id);
      button.dataset.id = id;
      button.onclick = () => {
        if (!button.isConnected || !current(session, session.generation)) return;
        select(id);
        $("details").focus();
      };
      const outcome = make("span","");
      session.outcomes.set(id, outcome);
      item.append(button, outcome);
      list.append(item);
    }
    const back = make("button","Back to results");
    back.onclick = session.backToResults;
    rows.append(list, back);
    showOutcomes(session);
    $("actionResults").hidden = true;
    rows.hidden = false;
    rows.focus();
  }
  function showActionResults(session) {
    const {gap, groups, hostCount} = session.action.result(session.log.events);
    const panel = $("actionResults");
    const focused = document.activeElement;
    // Row IDs stay fixed through response updates. Rebuild only if the
    // evidence itself changes, e.g. a delayed start or a discarded row.
    const keys = groups.map(group => JSON.stringify(group.ids));
    const rebuild = session.actionGap !== gap || session.patterns?.size !== groups.length ||
      keys.some(key => !session.patterns.has(key));
    if (rebuild) {
      const reviewing = panel.contains(focused) || $("actionRows").contains(focused);
      closeActionRows(session);
      session.actionGap = gap;
      session.patterns = new Map();
      panel.replaceChildren();
      if (gap) panel.append(make("h3","Inconclusive"),make("p",gaps[gap]));
      if (groups.length) {
        const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
        panel.append(make("h3",plural(hostCount,"host") + " · " + plural(groups.length,"request pattern")),
          make("p","Select a count to inspect each request. Timing alone cannot tell us what triggered it."));
        groups.forEach((group,i) => session.patterns.set(keys[i],actionPattern(group)));
        const note = make("p","Counts include failed attempts, cached responses and each redirect step. " +
          "Different paths and ports can share a pattern. To review a block, find the host, method and type in the shield. Trace row numbers are separate.");
        note.className = "subtle";
        panel.append(note);
      } else if (!gap) panel.append(make("p","No browser requests observed in these periods. Some activity can be missed."));
      if (reviewing) panel.focus();
    }
    // A completed request may move its pattern up or down in the list.
    let cursor = panel.querySelector("article") || panel.lastElementChild;
    groups.forEach(({kind},i) => {
      const article = session.patterns.get(keys[i]);
      if (article.dataset.result !== kind) {
        article.dataset.result = kind;
        const [label, explanation] = findings[kind];
        article.querySelector("strong").textContent = label;
        article.querySelector("p").textContent = gap ? "Coverage was incomplete. Inspect the individual requests below." : explanation;
      }
      if (article !== cursor) panel.insertBefore(article,cursor);
      cursor = article.nextElementSibling;
    });
    if (!rebuild && panel.contains(focused) && document.activeElement !== focused) focused.focus();
    showOutcomes(session);
  }

  function eraseAction(session) {
    clearTimeout(session.actionTimer);
    session.patterns = session.backToResults = session.outcomes = null;
    session.finishPeriod = null;
    document.title = title;
    $("actionBox").hidden = $("actionConfirm").hidden = $("actionGuide").hidden = true;
    $("restartAction").hidden = true;
    $("beginPeriod").disabled = true;
    $("beginPeriod").textContent = "";
    for (const item of $("actionSteps").children) {
      item.removeAttribute("aria-current");
      item.removeAttribute("data-done");
    }
    $("actionInstruction").textContent = $("actionStatus").textContent = "";
    for (const id of ["actionResults","actionRows"]) {
      $(id).replaceChildren();
      $(id).hidden = true;
    }
  }
  function actionStep(session, step) {
    const {action, durationMs} = session;
    const index = action.closed;
    session.step = step;
    const ready = step === "ready";
    const restart = action.futureStart && (step === "interrupted" || step === "results");
    const status = {
      ready:periods[index] + " · Ready",
      switching:"Opening the watched tab…",
      recording:periods[index] + " · Recording",
      return:periods[index-1] + " complete. Return to Trace.",
      confirm:"Three periods complete.",
      declined:"No comparison. You can still inspect the individual observations below.",
      interrupted:restart ? "The check stopped. Review the rows below or restart from Quiet 1. Trace won’t repeat your action." :
        "The check stopped. Choose Clear rows to start again.",
      results:"Three periods complete · " + (session.sampledMode === "strict" ? "Strict" : "Standard") +
        " at each start and end."
    };
    const warning = action.gap ? "Inconclusive. " + gaps[action.gap] + " " : "";
    const timing = action.futureStart && action.gap !== "future" ? gaps.future + " " : "";
    $("actionStatus").textContent = warning + timing + status[step];
    $("actionBox").hidden = false;
    $("restartAction").hidden = !restart;
    $("actionConfirm").hidden = step !== "confirm";
    $("actionGuide").hidden = !ready;
    $("beginPeriod").disabled = !ready;
    [...$("actionSteps").children].forEach((item,i) => {
      item.toggleAttribute("data-done", i < index);
      if (i === index && (ready || step === "switching" || step === "recording")) item.setAttribute("aria-current","step");
      else item.removeAttribute("aria-current");
    });
    if (ready) {
      $("actionInstruction").textContent = "Trace will open the watched tab for " + durationMs / 1000 +
        " seconds. " + (index < 2 ? "Leave the page alone." :
          "Do one harmless action once, without leaving the page. Avoid purchases, payments, sign-ups and form submissions.") +
        " Keep settings unchanged. Stay on that tab until the Trace tab says “Return to Trace”, then switch back yourself. The watch ends after five minutes.";
      $("beginPeriod").textContent = index < 2 ? "Start quiet check " + (index+1) : "Start action period";
    }
  }
  function resetAction(session) {
    session.generation++;
    eraseAction(session);
    session.samples = 0;
    session.sampledMode = "";
    actionStep(session, "ready");
    $("beginPeriod").focus();
  }
  function interruptAction(session, reason) {
    eraseAction(session);
    session.action.invalidate(reason);
    document.title = "Check interrupted · Trace";
    actionStep(session, "interrupted");
    if (!$("restartAction").hidden) $("restartAction").focus();
  }
  async function verifiedTraceTab(session, watching) {
    const [trace, watched, win] = await Promise.all([api.tabs.getCurrent(), api.tabs.get(tabId),
      api.windows.get(session.windowId)]);
    return win.focused && trace.windowId === win.id && watched.windowId === win.id &&
      trace.active === !watching && watched.active === watching ? trace : null;
  }
  async function sampleAction(session, generation) {
    try {
      const [page, access, mode, active] = await Promise.all([info(), fullAccess(),
        api.runtime.sendMessage({type:"traceMode"}), verifiedTraceTab(session, true)]);
      if (!current(session, generation)) return;
      if (!page?.active || !access) return ended();
      if (session.action.aborted) return;
      if (!active) return interruptAction(session, "focus");
      if (!["standard","strict"].includes(mode) || (session.sampledMode && session.sampledMode !== mode))
        return interruptAction(session, "mode");
      session.sampledMode = mode;
      session.samples++;
    } catch {
      if (current(session, generation)) interruptAction(session, "mode");
    }
  }
  function enoughTime(session) {
    return Date.now() + session.durationMs < session.until;
  }
  function countdown(session) {
    const seconds = Math.max(1, Math.ceil((session.deadline - performance.now()) / 1000));
    document.title = seconds + "s · Stay on page · Trace";
  }
  function recordPeriod(session) {
    const {action, generation, durationMs} = session;
    clearTimeout(session.actionTimer);
    if (!enoughTime(session)) return interruptAction(session, "deadline");
    const epoch = Date.now(), start = performance.now();
    if (!action.begin(epoch, start)) return interruptAction(session, action.gap);
    session.deadline = start + durationMs;
    // Background timers can be coalesced. Let either the countdown tick or
    // the one-shot timer close the same fixed interval, never before both
    // clocks reach its deadline. ActionCheck rejects clock drift and overruns.
    session.finishPeriod = async (tick = false) => {
      if (!current(session, generation) || !action.open) return;
      const now = Date.now(), monotonic = performance.now();
      const left = Math.max(epoch + durationMs - now, session.deadline - monotonic);
      if (left > 0 && (tick || left <= 20)) {
        if (!tick) session.actionTimer = setTimeout(session.finishPeriod, Math.ceil(left));
        return;
      }
      clearTimeout(session.actionTimer);
      session.finishPeriod = null;
      if (!action.end(now, monotonic)) return interruptAction(session, action.gap);
      await sampleAction(session, generation);
      if (!current(session, generation) || action.aborted) return;
      if (session.samples !== 2 * action.closed) return interruptAction(session, "mode");
      actionStep(session, "return");
      document.title = "Return to Trace";
    };
    session.actionTimer = setTimeout(session.finishPeriod, durationMs);
    sampleAction(session, generation);
    actionStep(session, "recording");
    countdown(session);
  }
  async function beginPeriod(session) {
    if (session?.step !== "ready" || !current(session, session.generation)) return;
    if (!enoughTime(session)) return interruptAction(session, "deadline");
    const {generation} = session;
    session.requested = false;
    actionStep(session, "switching");
    session.actionTimer = setTimeout(() => {
      if (current(session, generation) && session.step === "switching") interruptAction(session, "focus");
    }, 4000);
    try {
      const [page, trace] = await Promise.all([info(), verifiedTraceTab(session, false)]);
      if (!current(session, generation) || session.step !== "switching") return;
      if (!page?.active) return ended();
      if (!trace || !enoughTime(session)) return interruptAction(session, trace ? "deadline" : "focus");
      session.traceId = trace.id;
      session.requested = true;
      await api.tabs.update(tabId, {active:true});
    } catch {
      if (current(session, generation)) interruptAction(session, "focus");
    }
  }
  function watchAction(session, listen, windowId) {
    session.windowId = windowId;
    session.cleanup.push(() => eraseAction(session));
    const busy = () => watch === session && ["switching","recording","return"].includes(session.step);
    listen(api.windows.onFocusChanged, id => {
      if (busy() && id !== windowId) interruptAction(session, "focus");
    });
    listen(api.tabs.onDetached, id => {
      if (watch !== session || (id !== tabId && id !== session.traceId)) return;
      if (!session.started || ["results","declined"].includes(session.step)) return ended();
      interruptAction(session, "focus");
    });
    listen(api.tabs.onActivated, ({tabId:id, windowId:win}) => {
      if (win !== windowId || !busy() || !current(session, session.generation)) return;
      if (id === tabId && session.step === "switching" && session.requested)
        return recordPeriod(session);
      // A focus check and a switch cannot be atomic. The only automatic
      // switch is the one the person explicitly requested at the start.
      if (id === session.traceId && session.step === "return") {
        document.title = title;
        const finished = session.action.closed === 3;
        actionStep(session, finished ? "confirm" : "ready");
        $(finished ? "actionYes" : "beginPeriod").focus();
        return;
      }
      interruptAction(session, "focus");
    });
  }
  function confirmAction(yes) {
    const session = watch;
    if (session?.step !== "confirm" || !current(session, session.generation)) return;
    actionStep(session, yes ? "results" : "declined");
    if (yes) {
      showActionResults(session);
      $("actionResults").focus();
    } else $("clear").focus();
  }
  function startAction(durationMs) {
    if ([10000,30000].includes(durationMs)) start(false, false, durationMs);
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

  const comparisonTables = () => [$("reportRows"), $("comparisonRows")];
  function validComparison(log) {
    const projection = TraceReview.compared(log.events, log.comparison);
    if (projection.state === "ok" && !log.dropped) return projection;
    showComparison(log, projection);
    return null;
  }
  function canUseComparison(control, container, comparison) {
    return !control.disabled && container.contains(control) && watch?.log?.comparison === comparison &&
      current(watch, watch.generation) && validComparison(watch.log);
  }

  function comparisonRow(group, comparison) {
    const {firstId, method, type, before, after} = group;
    const report = Boolean(group.api);
    const title = report ? name(group) : groupName(group);
    const label = report ? title : [title, method, resource(type)].join(" · ");
    const row = document.createElement("tr");
    const heading = make("th", title);
    heading.scope = "row";
    heading.tabIndex = -1;
    if (!report) heading.append(make("small", method + " · " + resource(type)));
    if (!before.ids.length || !after.ids.length) {
      heading.append(make("span", before.ids.length ? "Only before" : "Only after"));
    }
    row.append(heading);
    for (const period of ["before", "after"]) {
      const side = group[period];
      const total = side.ids.length;
      const cell = document.createElement("td");
      if (total) {
        const notes = report ? [] : periodNotes(side, watch.reviewOptions);
        const link = make("button", String(total));
        link.dataset.first = firstId;
        link.dataset.period = period;
        link.disabled = !$("traceReview").hidden;
        link.setAttribute("aria-controls", "traceReview");
        const noun = report ? "report" : "request";
        link.setAttribute("aria-label", [periodLabel(period), label, total + " " + noun + (total === 1 ? "" : "s"),
          ...notes].join(" · "));
        link.onclick = () => {
          if (!canUseComparison(link, $(report ? "reportRows" : "comparisonRows"), comparison)) return;
          review.openComparison(comparison, firstId, period);
          updateDestinations();
          showDetails();
        };
        cell.append(link);
        if (!report && (side.test.exact || side.test.sha256 || side.test.both)) cell.className = "periodMatch";
        for (const note of notes) cell.append(make("span", note));
      } else cell.textContent = "0";
      row.append(cell);
    }
    return row;
  }

  function guideEntry(source, guide, groups, table, comparison, enabled) {
    const reports = source === "reports";
    const title = reports ? "Page reports" : "Browser requests";
    const entry = document.createElement("div");
    const {changed, firstId, reason, incomplete} = guide[source];
    const noun = reports ? "report" : "request";
    entry.append(make("h4", title));
    if (!enabled) entry.append(make("p", "Page reports were off."));
    else if (!groups.length) entry.append(make("p", reports ?
      "No page reports observed in either period. The page can hide or imitate reports." :
      "No browser requests were observed in either period. Some activity can be missed."));
    else if (!changed) {
      const message = make("p", "");
      if (incomplete) message.textContent = guide.methodGap ?
        "Method comparison is limited. See the coverage notes above." : "See the query check limits above.";
      else message.dataset.equality = source;
      entry.append(message);
    } else {
      const index = groups.findIndex(group => group.firstId === firstId);
      const group = groups[index];
      const label = reports ? name(group) : [groupName(group), group.method, resource(group.type)].join(" · ");
      entry.append(make("p", changed + " " + noun + (changed === 1 ? " group changed." : " groups changed.")),
        make("strong", label + " · " + group.before.ids.length + " before, " + group.after.ids.length + " after"));
      if (reason === "test" || reason === "query") {
        const check = {test:reason === "test", hashTest:watch.reviewOptions.hashTest, query:reason === "query"};
        for (const side of ["before","after"]) {
          entry.append(make("p", (side === "before" ? "Before" : "After") + " · " +
            periodNotes(group[side], check).join(" · ")));
        }
      }
      const inspect = make("button", "Inspect first");
      inspect.dataset.inspect = source;
      inspect.disabled = !$("traceReview").hidden;
      inspect.setAttribute("aria-label", "Inspect first · " + title + " · " + label);
      inspect.onclick = () => {
        if (!canUseComparison(inspect, $("comparisonGuide"), comparison)) return;
        const heading = table.children[index].firstElementChild;
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:"center"});
      };
      entry.append(inspect);
    }
    return entry;
  }

  // A later coverage warning can qualify an equality statement. It cannot
  // reorder the tables or replace an Inspect first button holding focus.
  function updateCoverage(guide) {
    const result = watch?.log?.comparison;
    const warning = result ? TraceReviewView.coverage(watch, result.throughId, guide) : "";
    if ($("comparisonCoverage").textContent !== warning) $("comparisonCoverage").textContent = warning;
    for (const note of $("comparisonGuide").querySelectorAll("[data-equality]")) {
      const {test, query} = watch.reviewOptions;
      const reports = note.dataset.equality === "reports";
      const limited = watch.partial || watch.log.missingId || (reports ? watch.limited : watch.accessWarning);
      const text = limited ? "Coverage is limited. Compare the original rows." :
        reports ? "The recorded report counts were the same." :
        test || query ? "The recorded counts and checks were the same." : "The recorded request counts were the same.";
      if (note.textContent !== text) note.textContent = text;
    }
  }

  function showComparison(log, projection = log.comparison && TraceReview.compared(log.events, log.comparison)) {
    const lostFocus = log.dropped && (review.closeComparison() || $("compareBox").contains(document.activeElement));
    if (projection?.state === "missing") {
      review.closeComparison();
      log.resetComparison();
    }
    const result = log.comparison;
    const options = watch?.reviewOptions || {};
    const categories = [options.email && "Email fields", options.canvas && "Canvas images",
      options.audio && "Audio buffers", options.device && "Device capabilities",
      options.geometry && "Element layout"].filter(Boolean);
    const reports = categories.length > 0;
    const action = reports ? "Compare activity" : "Compare requests";
    $("mark").hidden = log.marked || Boolean(log.dropped);
    $("finish").hidden = !log.marked || Boolean(result);
    $("finish").textContent = action;
    $("resetComparison").hidden = !log.marked;
    $("resetComparison").textContent = result ? "Reset comparison" : "Cancel";
    $("compareTitle").textContent = result ? "Before and after the mark" :
      log.marked ? "Watching after the mark" : action;
    $("comparison").hidden = !result;
    $("comparisonGuide").replaceChildren();
    for (const table of comparisonTables()) table.replaceChildren();
    $("reportTable").hidden = $("requestTable").hidden = true;
    $("comparisonScope").textContent = $("comparisonCoverage").textContent = "";
    $("beforeTime").textContent = $("afterTime").textContent = "";
    const hint = $("compareHint");
    if (log.dropped) {
      hint.textContent = "Earlier rows were lost. Clear rows to start a fresh comparison.";
      if (lostFocus) hint.focus();
    } else if (projection?.state === "missing") {
      hint.textContent = "Comparison unavailable. Clear rows to start a fresh comparison.";
      hint.focus();
    } else if (!result) {
      hint.textContent = log.marked ?
        "Do one thing on the page, then return here to compare." :
        "Before includes " + (reports ? "page reports and " : "") + "requests since Start or Clear rows. Mark just before one action.";
    } else {
      $("beforeTime").textContent = duration(result.beforeMs);
      $("afterTime").textContent = duration(result.afterMs);
      hint.textContent = "Counts use arrival order through Compare, including rows hidden by the filter. " +
        "Select a count to inspect its rows.";
      $("comparisonScope").textContent = (reports ? categories.join(", ") + " and network call reports · " : "") +
        comparisonScope(options);
      const guide = TraceReview.guide(projection, options);
      for (const [source, groups, table, box] of [
        ["reports", projection.reports, $("reportRows"), $("reportTable")],
        ["requests", projection.groups, $("comparisonRows"), $("requestTable")]
      ]) {
        box.hidden = !groups.length;
        table.replaceChildren(...groups.map(group => comparisonRow(group, result)));
        $("comparisonGuide").append(guideEntry(source, guide, groups, table, result, source === "requests" || reports));
      }
      updateCoverage(guide);
    }
  }
  // Both views resolve the original observation from the active watch.
  // Keep counts and redirect text within the review’s opening range.
  function evidence(panel, event, log) {
    const request = event.kind === "request";
    const info = TraceLog.explain(event, log.events, Boolean(watch.action), watch.reviewOptions?.hashTest);
    const label = make("div",(request ? "Browser observation" : "Page report") + " · " + receiptTime(event.time));
    if (log.markId) label.textContent += " · " + periodLabel(event.id < log.markId ? "before" : "after");
    label.textContent += " · Row " + event.id;
    if (watch.action) label.textContent += " · " + (periods[watch.action.periodOf(event.id)] || "No period assigned");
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
      const separate = log.markId && Policy.canonicalHost(event.host) !== event.host;
      const frequency = info.frequency + " retained " + (info.frequency === 1 ? "request" : "requests") +
        " with this host, method and type" + (log.markId ? " across both periods through Compare." : ".");
      const live = make("div","");
      live.className = "liveEvidence";
      panel.append(live);
      live.append(outcome, make("p",RequestInspector.context(event)),
        make("p", separate ? "Unrecognised host. This row is counted separately." : frequency));
      if (watch.action || watch.repeat || TraceReview.steps(log.events, event.id, log.events.at(-1).id).state === "ok") {
        const path = RequestInspector.chain(event, log.events);
        if (path) live.append(make("p","Redirect chain · " + path));
      } else live.append(make("p","Redirect details unavailable."));
      const matched = TraceReview.isMatch(event.testHint);
      const flagged = event.queryHint === "possibleEmail";
      const heading = make("h4", matched || flagged || event.testHint === "unchecked" || event.testHint === "skipped" ?
        TraceReviewView.checkLabels(event.testHint, event.queryHint, watch.reviewOptions) : "Request contents unknown");
      if (flagged || matched) heading.className = "attention";
      const observation = watch.repeat && log.observation(event.id);
      if (watch.repeat) heading.textContent = observation ?
        "Pass " + observation.pass + " · " + matches[observation.category] : "No pass assigned";
      live.append(heading, make("p",watch.repeat ?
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
      const explanation = !log.markId || TraceLog.isDevice(event.api) || TraceLog.isGeometry(event.api) ? info.data : event.kind === "call" ?
        "The page reported a network API call. Its arguments, destination and outcome are unknown." :
        TraceLog.isAudio(event.api) ?
          "The page reported access to audio samples. Trace has no samples and cannot tell why they were accessed." :
          event.api === "email" ? "The page reported an email field read. This may be a local input check." :
          "The page reported access to a drawing. Trace has no pixels and cannot tell why they were accessed.";
      panel.append(make("b",script(event)), make("p",explanation),
        make("p",info.frequency + " retained " + (info.frequency === 1 ? "report" : "reports") +
          " for this API" + (log.markId ? " across both periods through Compare." : ".")),
        make("p",info.limit));
    }
  }

  const review = TraceReviewView.create($("traceReview"), {
    read: () => watch,
    expire: () => stop("Five minutes elapsed. The live trace was erased."),
    name, script, resource,
    status: $("reviewStatus"),
    showRow(id, panel, throughId, markId) {
      const range = watch.log.events.filter(e => e.id <= throughId);
      const events = markId ? range.map(TraceReviewView.comparisonRow) : range;
      const event = events.find(e => e.id === id);
      if (event) evidence(panel, event, {events, markId});
    },
    invalidComparison() {
      showComparison(watch.log);
      updateDestinations();
      showDetails();
    },
    restoreComparison(firstId, side) {
      updateDestinations();
      showDetails();
      const buttons = comparisonTables().flatMap(table => [...table.querySelectorAll("[data-period=" + side + "]")]);
      const entry = buttons.find(button => Number(button.dataset.first) === firstId);
      entry?.focus({preventScroll:true});
      entry?.scrollIntoView({block:"nearest"});
    },
    restore(id, mode) {
      if (selected !== id) return;
      updateDestinations();
      showDetails();
      const panel = $("details");
      (panel.querySelector('[data-review="' + mode + '"]') ?? panel).focus();
    },
    restoreDestinations() {
      updateDestinations();
      showDetails();
      $("reviewDestinations").focus();
    }
  });

  function showInvestigation(session) {
    const log = session?.log;
    const lead = log && TraceReview.investigate(log.events, session.reviewOptions);
    $("autoInvestigation").hidden = !lead;
    let finding = "", report = "";
    const scope = [];
    if (lead) {
      if (lead.requestId) {
        const reason = {
          exact:"A query value matched the test address.",
          sha256:"A query value matched the SHA-256 hash of the test address.",
          both:"Separate query values matched the test address and its SHA-256 hash.",
          possibleEmail:"A query value looks like an email address.",
          nearby:"The request contents are unknown.",
          request:"The request contents are unknown."
        }[lead.reason];
        finding = "Browser request · " + (lead.host || "Unrecognised host") + " · " + reason;
        scope.push("Delivery is unknown.");
      } else {
        finding = lead.state === "missing" ? "Live rows unavailable." : "Waiting for a browser request.";
      }
      if (lead.readId) {
        report = "Page report · " + name({kind:"read", api:lead.api});
        if (lead.requestId) {
          report += lead.deltaMs === 0 ? " · Same receipt time as the request" :
            " · Received " + Math.abs(lead.deltaMs) + " ms " + (lead.deltaMs < 0 ? "before" : "after") + " the request";
          scope.push("Timing within five seconds cannot establish a link.");
        }
        scope.push("Pages can imitate or hide reports.");
      }
      if (lead.state === "clock") scope.push("Unreliable clock. Timing checks paused.");
      if (!$("gaps").hidden) scope.push("Coverage is limited. Check gaps below.");
      if (log.events.some(row => row.testHint === "unchecked")) scope.push("Some test address checks were unavailable.");
      scope.push("This summary uses all retained rows and stays in memory.");
    }
    $("autoFinding").textContent = finding;
    $("autoReport").textContent = report;
    $("autoReport").hidden = !report;
    $("autoScope").textContent = scope.join(" ");
    for (const [button, id] of [[$("autoRequest"), lead?.requestId], [$("autoRead"), lead?.readId]]) {
      button.hidden = !id;
      button.disabled = !id || !$("traceReview").hidden;
      button.onclick = null;
      if (button.disabled) continue;
      const {generation} = session, {dropped, markerReady} = log;
      button.onclick = function inspect() {
        if (button.onclick !== inspect || button.disabled || !$("traceReview").hidden ||
            !current(session, generation) || log.markerReady !== markerReady || log.dropped !== dropped) return;
        // A new row can change the lead before the batched render.
        const latest = TraceReview.investigate(log.events, session.reviewOptions);
        if (latest.readId !== lead.readId || latest.requestId !== lead.requestId) return render();
        select(id);
        if (watch === session) $("details").focus();
      };
    }
  }

  function updateDestinations() {
    const session = watch;
    const log = session?.log;
    const ordinary = Boolean(session?.reviewOptions && log);
    showInvestigation(ordinary && session.started ? session : null);
    const open = $("reviewDestinations");
    const hint = $("destinationsHint");
    $("destinationBar").hidden = !ordinary;
    const available = ordinary && log.events.some(e => e.kind === "request");
    hint.textContent = !ordinary ? "" : available ? "See all retained requests, including those hidden by the filter." :
      "No requests observed yet. Coverage can be incomplete.";
    open.disabled = !available || !$("traceReview").hidden;
    if (log?.comparison) {
      for (const table of comparisonTables()) {
        for (const button of table.querySelectorAll("[data-period]")) button.disabled = !$("traceReview").hidden;
      }
      for (const button of $("comparisonGuide").querySelectorAll("[data-inspect]")) button.disabled = !$("traceReview").hidden;
    }
    if (!ordinary) {
      open.onclick = null;
      return;
    }
    const dropped = log.dropped, generation = log.markerReady;
    open.onclick = () => {
      if (open.disabled || watch !== session || log.markerReady !== generation || dropped !== log.dropped) return;
      review.openDestinations();
      updateDestinations();
      showDetails();
    };
  }

  function showDetails() {
    // Opening or updating a review can synchronously expire the watch.
    const log = watch?.log;
    if (!log) return;
    const panel = $("details");
    const focused = panel.contains(document.activeElement) ? document.activeElement : null;
    const event = log.events.find(e => e.id === selected);
    panel.replaceChildren();
    if (!event) {
      panel.append(make("h3","What left this page?"),
        make("p",watch.action ? "Select a request to check its destination and browser outcome." :
          watch.repeat ? "Select a row to check its query match and browser outcome." :
          "Select a request to check its destination, possible contents and outcome. Select a read to see what the page reported."));
      return;
    }
    evidence(panel, event, log);
    const request = event.kind === "request";
    if (watch.action) {
      if (watch.backToResults) {
        const back = make("button","Back to results");
        back.onclick = watch.backToResults;
        panel.append(back);
        if (focused?.tagName === "BUTTON") back.focus({preventScroll:true});
      }
      if (focused?.href) [...panel.querySelectorAll("a")].find(link => link.href === focused.href)?.focus({preventScroll:true});
      return;
    }
    if (watch.repeat) return;
    const id = event.id;
    const context = TraceReview.nearby(log.events, id, log.events.at(-1).id);
    const refs = context.state === "ok" ?
      [...context.reads, ...context.calls, ...context.groups.flatMap(g => g.refs)] : [];
    const nearest = refs.sort((a,b) =>
      Math.abs(a.deltaMs) - Math.abs(b.deltaMs) || a.id - b.id).slice(0,5);
    const note = context.state !== "ok" ? "Could not compare times." :
      nearest.length ? "Showing " + nearest.length + " of " + context.total +
        " within 5 seconds either side. These may be unrelated." :
      "None observed within 5 seconds either side. Coverage can be incomplete.";
    panel.append(make("h4",request ? "Nearby page reports" : "Nearby browser requests"), make("p",note));
    for (const ref of nearest) {
      const e = log.events.find(row => row.id === ref.id);
      const button = make("button",receiptTime(e.time) + " · Row " + e.id + " · " + name(e));
      button.dataset.quick = ref.id;
      button.onclick = () => { if (panel.contains(button)) select(ref.id); };
      panel.append(button);
    }
    const dropped = log.dropped;
    function entry(mode, text) {
      const button = make("button",text);
      button.dataset.review = mode;
      button.disabled = !$("traceReview").hidden;
      button.onclick = () => {
        if (button.disabled || !panel.contains(button) || selected !== id ||
            log !== watch?.log || log.dropped !== dropped) return;
        review.open(id, mode);
        updateDestinations();
        showDetails();
      };
      panel.append(button);
    }
    entry("nearby", request ? "Review nearby page reports" : "Review nearby requests");
    if (request && (event.outcome === "redirected" || event.hop > 1)) entry("steps","Review redirect steps");
    if (focused?.dataset.review) panel.querySelector('[data-review="' + focused.dataset.review + '"]')?.focus({preventScroll:true});
    if (focused?.dataset.quick) panel.querySelector('[data-quick="' + focused.dataset.quick + '"]')?.focus({preventScroll:true});
    if (focused?.href) [...panel.querySelectorAll("a")].find(link => link.href === focused.href)?.focus({preventScroll:true});
  }
  function select(id) {
    review.close();
    selected = id;
    if (!watch.action) $("filter").value = "all";
    render();
    $("events").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
  }
  function showTest(log) {
    const address = log?.testAddress || "";
    const hash = watch?.reviewOptions?.hashTest;
    $("experiment").hidden = !watch?.reviewOptions?.test;
    $("exactOption").hidden = !address || hash;
    $("matchedOption").hidden = !address || !hash;
    $("selectAddress").disabled = !address;
    if ($("testAddress").value !== address) $("testAddress").value = address;
    const matches = log?.events.filter(e => TraceReview.isMatch(e.testHint)) || [];
    $("showExact").disabled = !matches.length;
    const skipped = log?.events.filter(e => e.testHint === "skipped").length;
    const unchecked = log?.events.filter(e => e.testHint === "unchecked").length;
    const count = log?.markerState === "preparing" ? "Preparing the test address and its hash…" :
      log?.markerState === "failed" ? "Hash check unavailable. Clear rows to try again." :
      address ? matches.length + (matches.length === 1 ? " matching request" : " matching requests") +
      " in this view. " + (hash ? "Checking the address and its SHA-256 hash. " : "") +
      (skipped ? skipped + " long URLs skipped. " : "") + (unchecked ? unchecked + " unchecked. " : "") +
      "Only complete query values are checked. Delivery needs separate evidence." : "";
    if ($("testCount").textContent !== count) $("testCount").textContent = count;
    if (log?.markerState === "preparing" && watch.preparing !== log.markerReady) {
      const session = watch, {generation} = session, ready = session.preparing = log.markerReady;
      ready.then(() => {
        if (ready === log.markerReady && current(session, generation)) showTest(log);
      });
    }
  }
  function render() {
    if (!watch || !current(watch, watch.generation)) return;
    const { log, partial, limited, repeat, action } = watch;
    if (watch.step === "results") showActionResults(watch);
    showTest(log);
    if (watch.checked && log.dropped !== watch.shownDropped) showResults(watch);
    else if (watch.checked) showOutcomes(watch);
    const alerts = [];
    if (watch.accessWarning) alerts.push(watch.accessWarning);
    if (!action && repeat && (partial || log.missingId)) alerts.push("Some website access or document identifiers were unavailable.");
    else if (!action && (partial || log.missingId)) alerts.push("Some page hooks or document identifiers were unavailable.");
    if (log.timingGap) alerts.push("A request start arrived late or its timing was uncertain.");
    if (log.skippedQueries) alerts.push(skippedNotice(log.skippedQueries));
    if (limited) alerts.push("The 1,000 page report limit was reached. Further page reports are omitted.");
    if (log.dropped) alerts.push(log.dropped + " older entries were discarded.");
    if (!action && !repeat && log.dropped && (!$("mark").hidden || !$("resetComparison").hidden)) showComparison(log);
    if (log.comparison) {
      const projection = validComparison(log);
      if (projection) updateCoverage(TraceReview.guide(projection, watch.reviewOptions));
    }
    $("gaps").hidden = !alerts.length;
    $("gaps").textContent = alerts.join(" ");
    $("counts").textContent = (repeat || action ? ["request"] : ["read","call","request"]).map(kind => {
      const n = log.events.filter(e => e.kind === kind).length;
      return n + " " + kind + (n === 1 ? "" : "s");
    }).join(" · ");
    const filter = $("filter").value;
    const visible = log.events.filter(e => filter === "all" || e.kind === filter ||
      e.queryHint === filter || e.testHint === filter || (filter === "matched" && TraceReview.isMatch(e.testHint)));
    $("none").hidden = visible.length > 0;
    $("none").textContent = log.events.length ? "No matching events yet." :
      action ? "No requests observed yet." : "No events yet. Return to the watched page and interact with it.";
    const list = $("events");
    const existing = new Map([...list.children].map(el => [Number(el.dataset.id), el]));
    let cursor = list.firstElementChild;
    for (const e of visible.reverse()) {
      let row = existing.get(e.id);
      if (!row) {
        row = make("button","");
        row.className = e.kind;
        row.dataset.id = e.id;
        row.append(make("time",receiptTime(e.time)),make("span","Row " + e.id + " · " + name(e)),make("small",""));
        if (TraceReview.isMatch(e.testHint) || e.queryHint === "possibleEmail" ||
            e.testHint === "skipped" || e.testHint === "unchecked") {
          const flag = make("strong", TraceReviewView.checkLabels(e.testHint, e.queryHint, watch.reviewOptions));
          flag.className = "attention";
          row.children[1].append(flag);
        }
        row.onclick = () => {
          if (!list.contains(row)) return;
          review.close();
          selected = e.id;
          render();
        };
      }
      row.setAttribute("aria-pressed",String(selected === e.id));
      row.lastChild.textContent = e.kind === "request" ? RequestInspector.outcome(e) + " · " + resource(e.type) : script(e);
      if (cursor !== row) list.insertBefore(row,cursor);
      cursor = row.nextElementSibling;
    }
    while (list.children.length > visible.length) list.lastElementChild.remove();
    review.update();
    updateDestinations();
    showDetails();
  }
  function schedule() {
    // Retire the fixed controls immediately, even if a click runs before
    // the next batched timeline render.
    if (watch?.reviewOptions && watch.log.dropped && !$("resetComparison").hidden) {
      showComparison(watch.log);
    }
    if (timer != null) return;
    const session = watch;
    const pending = setTimeout(() => {
      if (session !== watch || pending !== timer) return;
      timer = null;
      render();
    }, 120);
    timer = pending;
  }
  function stop(message) {
    const prior = watch;
    if (!prior) return;
    review.close();
    watch = null;
    for (const off of prior.cleanup) off();
    prior.port?.disconnect();
    if (!prior.started && !prior.port) {
      // The page may still be processing traceStart. Release only our ticket
      // so an immediate retry need not wait for the bridge timeout.
      api.tabs.sendMessage(tabId, {type:"traceCancel", ticket:prior.ticket, key}, {frameId:0}).catch(() => {});
    }
    prior.log?.erase();
    updateDestinations();
    showTest(null);
    showPass(null);
    if (prior.log) showComparison(prior.log);
    clearTimeout(timer);
    timer = selected = null;
    $("live").hidden = $("running").hidden = true;
    $("events").replaceChildren();
    $("details").replaceChildren();
    $("filter").value = "all";
    if (prior.started) {
      for (const id of options) $(id).checked = id === "canvas";
      $("hashTest").checked = false;
    }
    $("counts").textContent = $("gaps").textContent = "";
    $("clock").textContent = "";
    $("label").textContent = "Watch off";
    $("message").hidden = false;
    $("message").textContent = message;
    $("more").hidden = false;
    $("options").hidden = false;
    $("site").textContent = "Trace my data";
    update();
    if (!prior.started) $(prior.action ? "actionCheck" : prior.baseline ? "baseline" : prior.repeat ? "repeat" : "start").focus();
    checkPage(message);
  }
  const ended = () => stop("The page disconnected or changed. This trace was erased.");
  const options = ["canvas","audio","email","device","geometry","query","test"];
  function update() {
    if (!$("test").checked) $("hashTest").checked = false;
    $("hashTest").disabled = Boolean(watch) || !$("test").checked;
    $("start").disabled = Boolean(watch) || !options.some(id => $(id).checked);
    $("actionCheck").disabled = $("actionDuration").disabled = Boolean(watch);
    $("baseline").disabled = $("repeat").disabled = Boolean(watch);
    for (const id of options) $(id).disabled = Boolean(watch);
    $("cancelStart").hidden = !watch || Boolean(watch.started);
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
  async function start(repeat, baseline = false, durationMs = 0) {
    if (watch || (!durationMs && !repeat && $("start").disabled)) return;
    const action = durationMs ? ActionCheck.create(durationMs) : null;
    const [canvas, audio, email, device, geometry, query, test] = options.map(id => !action && !repeat && $(id).checked);
    const hashTest = test && $("hashTest").checked;
    const reads = canvas && email ? "both" : canvas ? "canvas" : email ? "email" : "";
    const mode = [reads, audio && "audio", device && "device", geometry && "geometry"].filter(Boolean).join("+") || "network";
    const scope = action ? "One action · Requests only" : baseline ? "Controlled test · Requests only" :
      repeat ? "Repeat a test · Requests only" : [canvas && "Canvas", audio && "Audio",
      email && "Email fields", device && "Device capabilities", geometry && "Element layout", query && "URL check",
      test && "Test address", hashTest && "SHA-256"].filter(Boolean).join(" + ");
    const ticket = crypto.randomUUID();
    const session = watch = {ticket, cleanup: [], until:Date.now()+300000, repeat, baseline, action, durationMs, generation:0};
    if (!action && !repeat) session.reviewOptions = {email, canvas, audio, device, geometry, query, test, hashTest};
    update();
    $("label").textContent = "Watch pending";
    $("message").textContent = "Starting · " + scope + (action ? " · " + durationMs / 1000 + " seconds per period" : "");
    $("cancelStart").focus();
    const listen = (event, fn, ...args) => {
      event.addListener(fn, ...args);
      session.cleanup.push(() => event.removeListener(fn));
    };
    const disconnected = () => { if (watch === session) ended(); };
    const fail = () => {
      if (watch === session) stop("Could not attach to this page. Check website access, reload the page and reopen Trace.");
    };
    const timeout = setTimeout(fail, 4500);
    session.cleanup.push(() => clearTimeout(timeout));
    function tick() {
      if (watch !== session) return;
      const seconds = Math.ceil((session.until-Date.now())/1000);
      if (seconds <= 0) return stop("Five minutes elapsed. The live trace was erased.");
      if (action?.open) {
        countdown(session);
        session.finishPeriod(true);
      }
      if (session.step === "ready" && !enoughTime(session)) interruptAction(session, "deadline");
      $("clock").textContent = Math.floor(seconds/60) + ":" + String(seconds%60).padStart(2,"0") + " left";
    }
    listen(api.runtime.onConnect, port => {
      const from = port.sender;
      if (watch !== session || session.port || port.name !== "watch:"+ticket ||
          from?.id !== api.runtime.id || from.tab?.id !== tabId || from.tab.incognito ||
          from.frameId !== 0 || !Policy.host(from.url)) return;
      session.port = port;
      const { documentId } = from;
      const log = session.log = TraceLog.create({tabId, documentId, email, canvas, audio, device, geometry, query, test,
        hashTest, repeat, action, browser:browserName});
      listen(port.onDisconnect, disconnected);
      listen(port.onMessage, msg => {
        if (watch !== session) return;
        if (Date.now() >= session.until) return tick();
        if (msg.type === "started" && !session.started) {
          session.started = true;
          clearTimeout(timeout);
          session.partial = msg.partial || !documentId;
          $("label").textContent = "Watching · " + scope;
          $("cancelStart").hidden = true;
          $("options").hidden = $("more").hidden = true;
          $("live").hidden = $("running").hidden = false;
          $("message").hidden = true;
          $("compareBox").hidden = $("filter").hidden = $("timelineHint").hidden = repeat || Boolean(action);
          $("return").hidden = Boolean(action);
          if (action) resetAction(session);
          else if (repeat) prepareRepeat(session);
          else {
            checkWatchAccess(session);
            showComparison(log);
          }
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
        if (action) watchAction(session, listen, from.tab.windowId);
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
            const hadIdentity = !repeat && !action && !log.missingId;
            const priorGap = action?.gap;
            const hadFutureStart = action?.futureStart ?? log.futureStart;
            const added = log.network(d,phase);
            if (repeat && !hadFutureStart && log.futureStart) {
              showRepeatTiming(log);
              $("passGuide").hidden = true;
            }
            // A missing identity can rule out a finding without adding a row.
            if (action && phase === "start" && session.started && session.step !== "declined") {
              if (session.step === "results") {
                if (priorGap !== action.gap || hadFutureStart !== action.futureStart) actionStep(session, "results");
                if (priorGap !== action.gap || log.dropped === 1 ||
                    (added && action.periodOf(log.events.at(-1).id) !== undefined)) showActionResults(session);
              } else if (!hadFutureStart && action.futureStart) {
                // No further period can repair the ordering. Stop before prompting
                // for another action, but leave the unassigned row inspectable.
                interruptAction(session, "future");
              } else if (action.aborted && session.step !== "interrupted") interruptAction(session, "clock");
              else if (priorGap !== action.gap) actionStep(session, session.step);
            }
            const newGap = !hadGap && log.timingGap;
            // A queued start can add a competing row even after the result
            // was shown. Withdraw claims as soon as the gap is known.
            if (session.checked && phase === "start" && (newGap ||
                (added && log.observation(log.events.at(-1).id)) ||
                (!session.shownDropped && log.dropped))) showResults(session);
            if (added || newGap || (hadIdentity && log.missingId)) schedule();
          }, filter);
        }
        listen(api.tabs.onRemoved, id => { if (id === tabId) disconnected(); });
        listen(api.tabs.onUpdated, (id,change) => { if (id === tabId && change.url) disconnected(); });
        listen(api.permissions.onRemoved, disconnected);
        const interval = setInterval(tick, 1000);
        session.cleanup.push(() => clearInterval(interval));
        port.postMessage({watch:mode});
      } catch { fail(); }
    });
    try {
      const accepted = await api.tabs.sendMessage(tabId, {type:"traceStart",ticket,key}, {frameId:0});
      if (!accepted) fail();
    } catch { fail(); }
  }

  for (const id of [...options, "hashTest"]) $(id).onchange = update;
  $("selectAddress").onclick = () => {
    if (!watch || !current(watch, watch.generation)) return;
    $("testAddress").focus();
    $("testAddress").select();
  };
  $("showExact").onclick = () => {
    const latest = watch?.log?.events.findLast(e => TraceReview.isMatch(e.testHint));
    if (!latest) return;
    review.close();
    selected = latest.id;
    $("filter").value = watch.reviewOptions.hashTest ? "matched" : "exact";
    render();
    $("details").focus();
  };
  $("actionCheck").onclick = () => startAction(Number($("actionDuration").value));
  $("beginPeriod").onclick = () => beginPeriod(watch);
  $("actionYes").onclick = () => confirmAction(true);
  $("actionNo").onclick = () => confirmAction(false);
  $("start").onclick = () => start(false);
  $("cancelStart").onclick = () => {
    if (!watch || watch.started) return;
    stop("Start cancelled. This watch was erased.");
  };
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
    else if (watch.log.futureStart) $("restartRepeat").focus();
    else $("selectRepeat").focus();
  };
  $("stop").onclick = () => stop("Stopped and erased this trace.");
  function clearRows() {
    if (!watch?.log || !current(watch, watch.generation)) return;
    review.close();
    clearTimeout(timer);
    timer = null;
    watch.log.clear();
    selected = null;
    $("filter").value = "all";
    if (watch.action) resetAction(watch);
    else if (watch.repeat) prepareRepeat(watch);
    else showComparison(watch.log);
    render();
  }
  $("clear").onclick = clearRows;
  $("restartRepeat").onclick = () => {
    if (watch?.repeat && watch.log?.futureStart && !$("repeatTiming").hidden) clearRows();
  };
  $("restartAction").onclick = () => {
    if (watch?.action?.futureStart && !$("restartAction").hidden) clearRows();
  };
  $("filter").onchange = () => { review.close(); selected = null; render(); };
  const returnToPage = () => {
    const session = watch;
    return api.tabs.update(tabId,{active:true}).catch(() => { if (session === watch) ended(); });
  };
  $("return").onclick = returnToPage;
  $("mark").onclick = () => {
    if (!watch?.log || !current(watch, watch.generation) || !watch.log.mark()) return;
    showComparison(watch.log);
    $("finish").focus();
    returnToPage();
  };
  $("finish").onclick = () => {
    if (!watch?.log || !current(watch, watch.generation) || !watch.log.finishComparison()) return;
    showComparison(watch.log);
    $("resetComparison").focus();
  };
  $("resetComparison").onclick = () => {
    if (!watch?.log || !current(watch, watch.generation)) return;
    review.closeComparison();
    watch.log.resetComparison();
    showComparison(watch.log);
    updateDestinations();
    showDetails();
    $("mark").focus();
  };
  window.addEventListener("pagehide", ended);
  document.addEventListener("visibilitychange", () => {
    if (watch && Date.now() >= watch.until) stop("Five minutes elapsed. The live trace was erased.");
  });
  showAutomaticSetting();
  checkPage();
})();
