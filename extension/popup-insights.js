// The same interpretation and evidence labels are used in both popups.
// Policy decisions are supplied by Firefox only, never inferred from a failure.
(() => {
  "use strict";
  function node(tag, text, style) {
    const item = document.createElement(tag);
    item.textContent = text;
    if (style) item.className = style;
    return item;
  }

  function resource(type) {
    return ({
      main_frame: "page", sub_frame: "frame", xmlhttprequest: "fetch or XHR",
      stylesheet: "style sheet", imageset: "image set (imageset)", csp_report: "security report"
    })[type] || type.replaceAll("_", " ");
  }

  function titleFor(event, service, destination = RequestInspector.destinationContext(event.host)) {
    if (destination.basis === "listed") return "Listed domain";
    if (service.basis !== "Request type only") return service.name;
    const type = resource(event.type);
    return type[0].toUpperCase() + type.slice(1) + " request";
  }

  function row(element, event, status) {
    const signal = event.kind === "canvas";
    const service = signal ? null : RequestInspector.describe(event);
    const title = signal ? "Canvas read" + (event.count > 1 ? " × " + event.count : "") :
      titleFor(event, service);
    const heading = element.querySelector(".event-title");
    heading.textContent = title;
    if (service && service.area !== title) {
      heading.append(node("span", " · " + service.area, "event-area"));
    }
    element.querySelector(".event-host").textContent = event.host;
    element.querySelector(".event-subtitle").textContent = status;
    element.title = [heading.textContent, event.host, status].join(" · ");
  }

  // Events append in ID order and can expire from the oldest end. Keep
  // unchanged buttons connected while the user is pointing at a live row.
  let pageId;
  const rendered = new WeakMap();
  function timeline(list, state, create) {
    if (pageId !== state.pageId || !list.firstElementChild?.dataset.id) {
      list.replaceChildren();
      pageId = state.pageId;
    }
    let cursor = list.firstElementChild;
    for (let i = state.events.length - 1; i >= 0; i--) {
      const event = state.events[i];
      const same = cursor?.dataset.id === String(event.id);
      const previous = same && rendered.get(cursor);
      const next = same ? cursor.nextElementSibling : cursor;
      if (!previous || previous.outcome !== event.outcome || previous.canAllow !== event.canAllow ||
          previous.canBlock !== event.canBlock || previous.status !== event.status || previous.fromCache !== event.fromCache) {
        const element = create(event);
        rendered.set(element, event);
        if (same) cursor.replaceWith(element);
        else list.insertBefore(element, cursor);
      }
      cursor = next;
    }
    while (list.childElementCount > state.events.length) list.lastElementChild.remove();
  }

  // Summarise only this page's retained events. The links use the original
  // activity IDs, which can have gaps and are distinct from receipt positions.
  function shieldSummary(state) {
    if (!state.site || !state.pageId) return null;
    let report;
    try { report = RequestInspector.summarise(state); }
    catch { return null; }
    const ids = new Set(), canvasIds = [];
    let reads = 0;
    for (const event of state.events) {
      if (!Number.isSafeInteger(event.id) || event.id < 1 || ids.has(event.id)) return null;
      ids.add(event.id);
      if (event.kind !== "canvas") continue;
      if (!Number.isSafeInteger(event.count) || event.count < 1 || event.count > 10000) return null;
      reads += event.count;
      canvasIds.push(event.id);
    }
    const warnings = RequestInspector.coverage(state);
    if (state.storageWarning) warnings.push("Storage unavailable. Some activity may be missing.");
    if (state.blocksWarning || state.settingsWarning || state.ruleWarning || state.sessionWarning || state.modeWarning) {
      warnings.push("Some protection settings could not be checked.");
    }
    const destinations = report.groups.map(({host, area, events}) => ({
      resource:events.every(e => e.type === events[0].type) ? resource(events[0].type) : null,
      host, area, company:RequestInspector.company(host)?.name || null, ids:events.map(e => e.id)
    })).sort((a,b) => b.ids.length - a.ids.length || a.host.localeCompare(b.host));
    return {site:state.site, pageId:state.pageId, access:state.access, warnings, reads, canvasIds,
      requestCount:report.requests.length, destinations};
  }

  // A later outcome or another request may arrive while reading. Never
  // follow a stale link into a new page, a cleared timeline or an evicted row.
  function summaryCurrent(summary, state, next = shieldSummary(state)) {
    if (!next || summary.pageId !== next.pageId || summary.site !== next.site || summary.access !== next.access) return false;
    const hosts = new Map();
    for (const item of next.destinations) {
      for (const id of item.ids) hosts.set(id, item.host);
    }
    const canvas = new Set(next.canvasIds);
    return summary.canvasIds.every(id => canvas.has(id)) &&
      summary.destinations.every(group => group.ids.every(id => hosts.get(id) === group.host));
  }

  function pageReview({command, show, detail, fail, getState, setState}) {
    const $ = id => document.getElementById(id);
    const entry = $("openSummary");
    const pageSize = 20;
    const total = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
    const counts = summary => total(summary.requestCount, "request") + " · " +
      total(summary.destinations.length, "destination");
    const newer = "New activity. Reopen Page summary to include it.";
    let active, group, offset, selected, hasNew, revision = 0, applied = 0;
    const outcome = event => RequestInspector.outcome(event) + (event.outcome === "failed" ? " · Cause unknown" : "");

    function home(state) {
      const summary = shieldSummary(state);
      entry.hidden = !state.site;
      entry.disabled = !summary;
      $("summaryCounts").textContent = summary ? counts(summary) : "Summary unavailable";
      entry.onclick = () => {
        entry.focus();
        active = {...summary};
        hasNew = false;
        overview();
        check();
      };
    }

    function close() {
      active = group = selected = live = null;
    }

    // Freeze membership while the reader moves between views. Update the
    // status of retained requests in place so focus stays on the same button.
    function accept(latest) {
      const next = latest && shieldSummary(latest);
      if (!next || !summaryCurrent(active, latest, next)) {
        show("Page summary");
        const message = node("p", latest ?
          "The page, site access or retained activity changed. Go back to see current activity." :
          "This page is unavailable. Reopen the shield to check the current tab.", "protection-warning");
        message.setAttribute("role", "status");
        $("content").append(message);
        return false;
      }
      setState(latest);
      active.warnings = next.warnings;
      hasNew = latest.events.length > active.requestCount + active.canvasIds.length;
      updateStatus();
      if (group?.host && !selected) {
        const events = new Map(latest.events.map(e => [e.id, e]));
        for (const button of $("summaryRows").querySelectorAll("[data-id]")) {
          const label = button.querySelector("span > span");
          const text = outcome(events.get(Number(button.dataset.id)));
          if (label.textContent !== text) label.textContent = text;
        }
      }
      return true;
    }

    function updateStatus() {
      const warning = $("summaryWarning"), update = $("summaryUpdate");
      if (!warning || !update) return;
      warning.hidden = !active.warnings.length;
      warning.textContent = active.warnings.join(" ");
      const notice = hasNew ? newer : "";
      if (notice !== update.textContent) update.textContent = notice;
    }

    async function read(button) {
      const current = active;
      if (!current) return command("state");
      const id = ++revision;
      const latest = await command("state").catch(() => null);
      if (active !== current || (button && !button.isConnected)) return;
      // Use the newer validated state if replies reach the popup out of order.
      if (id < applied) return button ? getState() : undefined;
      applied = id;
      if (accept(latest)) return latest;
    }

    // An expanded map can stay open while its tab navigates, is cleared
    // elsewhere or loses the oldest activity. Anchor details to the reviewed
    // document even when they were opened without going through Page summary.
    let live;
    function cancelLive() { live = null; }
    function watchDetail(event, decision = false) {
      live = {source:getState(), event, decision, revision:0};
      return check();
    }
    function guardClear() {
      const choice = live = {source:getState(), revision:0};
      check();
      return async action => {
        if (choice !== live || choice.confirming) return;
        choice.confirming = true;
        try {
          if (!await checkLive(choice) || choice !== live) return;
          const {site, pageId, controlRevision} = choice.source;
          await action({site, pageId, controlRevision});
        } finally { choice.confirming = false; }
      };
    }
    async function checkLive(view) {
      const {source, event} = view;
      const ticket = ++view.revision;
      const next = await read().catch(() => null);
      if (live !== view || ticket !== view.revision) return false;
      const row = event && next?.events.find(e => e.id === event.id);
      const retained = row && ["kind","host","method","type","time","api","count"]
        .every(key => row[key] === event[key]);
      if (!next || !source.pageId || source.pageId !== next.pageId || source.site !== next.site ||
          source.tabId !== next.tabId || source.access !== next.access ||
          source.controlRevision !== next.controlRevision || (event && !retained)) {
        show("Activity changed");
        const notice = node("p", next ?
          "The page, access, protections or retained activity changed. Go back to review current activity." :
          "Could not check this page. Go back to reload the current activity.", "protection-warning");
        notice.setAttribute("role", "status");
        $("content").append(notice);
        return false;
      }
      if (event) {
        setState(next);
        view.source = next;
        view.event = row;
        if (event.outcome === "unconfirmed") refreshDetail(event, row, detail, view.decision);
      }
      return true;
    }
    function check() {
      if (live) return live.confirming ? undefined : checkLive(live).catch(fail);
      if (active) return read().catch(fail);
    }

    function link(title, label, count, action) {
      const button = node("button", "", "summary-link");
      const text = node("span", "");
      text.append(node("strong", title), node("span", label));
      button.append(text, node("span", count, "summary-total"));
      button.onclick = action;
      return button;
    }

    function panel(id) {
      const view = node("section", "", "summary-view");
      view.id = id;
      $("content").append(view);
      const warning = node("p", "", "protection-warning");
      warning.id = "summaryWarning";
      view.append(warning);
      const update = node("p", "", "summary-update");
      update.id = "summaryUpdate";
      update.setAttribute("role", "status");
      view.append(update);
      updateStatus();
      return view;
    }

    function overview(restore) {
      show("Page summary", true);
      const view = panel("pageSummary");
      const heading = node("div", "", "summary-intro");
      heading.append(node("strong", active.site), node("span", counts(active) + " at opening"));
      view.append(heading, node("h3", "What did the page report?"));
      if (active.reads) {
        const canvas = link("Drawing reads", total(active.canvasIds.length, "report") + " from the page",
          total(active.reads, "call"), () => rows({ids:active.canvasIds}, 0));
        canvas.id = "summaryCanvas";
        view.append(canvas, node("p", "Scripts can hide or imitate reads. A read alone cannot show that a drawing was sent."));
      } else {
        view.append(node("p", "No drawing reads were recorded. Other access may go unseen."));
      }
      view.append(node("h3", "Request destinations"));
      const list = node("div", "");
      list.id = "summaryDestinations";
      if (!active.requestCount) {
        view.append(node("p", "No requests were recorded. This does not rule out other activity."));
      } else {
        view.append(node("p", "Includes failed and cached requests. A company match cannot tell us what arrived or how it was used."));
        for (const item of active.destinations) {
          const label = [item.company ? "May involve " + item.company : "No company match"];
          if (item.area !== "Unresolved") label.push(item.area + " possible");
          else if (item.resource) label.unshift(item.resource[0].toUpperCase() + item.resource.slice(1));
          const button = link(item.host, label.join(" · "), total(item.ids.length, "request"), () => rows(item, 0));
          button.dataset.host = item.host;
          list.append(button);
        }
        view.append(list);
      }
      view.append(node("p", (active.requestCount ? "Open a request for evidence and tab block options. " : "") +
        "For field or audio checks, go back and open Trace.", "summary-help"));
      if (restore) {
        const target = restore.host ? [...list.children].find(b => b.dataset.host === restore.host) : $("summaryCanvas");
        target.focus();
      }
    }

    function rows(item, start, restore) {
      group = item;
      offset = start;
      selected = null;
      show(item.host ? "Requests to " + item.host : "Drawing reads", true);
      const view = panel("summaryRows");
      const ids = item.ids.slice().reverse();
      const events = new Map(getState().events.map(e => [e.id, e]));
      const end = Math.min(ids.length, start + pageSize);
      view.append(node("strong", (start + 1) + "–" + end + " of " + ids.length + " · Newest first"),
        node("p", item.host ? "Choose a request to see what the browser observed and what remains unknown." :
          "Each activity row can include several calls. No pixels were recorded."));
      for (const id of ids.slice(start, end)) {
        const event = events.get(id);
        const title = item.host ? event.method + " " + resource(event.type) : event.api + " · " + event.host;
        const label = item.host ? outcome(event) : total(event.count, "call");
        const button = link(title, label, "Activity " + id, () => openRow(id, button).catch(fail));
        button.dataset.id = id;
        view.append(button);
      }
      if (ids.length > pageSize) {
        const nav = node("div", "", "summary-pages");
        for (const [label, index] of [["Previous", start - pageSize], ["Next", end]]) {
          const button = node("button", label);
          button.id = "summary" + label;
          button.disabled = index < 0 || index >= ids.length;
          button.onclick = () => rows(item, index);
          nav.append(button);
        }
        view.append(nav);
      }
      if (restore) view.querySelector('[data-id="' + restore + '"]').focus();
      else view.querySelector("[data-id]").focus({preventScroll:true});
    }

    async function openRow(id, button) {
      const latest = await read(button);
      if (!latest || !button.isConnected) return;
      selected = id;
      detail(latest.events.find(e => e.id === id));
    }

    function back() {
      if (!group) return false;
      if (selected) rows(group, offset, selected);
      else {
        overview(group);
        group = null;
      }
      return true;
    }
    function tabClosed() {
      // A standalone popup can outlive its target. Leave no route back into
      // that tab's controls or old timeline, even via Escape or a late read.
      show("Tab closed");
      $("settings").disabled = $("back").hidden = true;
      $("activity").replaceChildren();
      entry.onclick = null;
      const message = node("p", "Open the shield on another page.");
      message.setAttribute("role", "status");
      $("content").append(message);
    }
    return {home, back, close, check, watchDetail, guardClear, cancelLive, tabClosed};
  }

  function observation(event, decision) {
    const answers = RequestEvidence.explain(event);
    answers.next = RequestInspector.reviewGuidance(event) + " " + answers.next;
    if (decision && event.action === "block") {
      const caution = event.outcome === "cancelled" ? "Firefox reported cancellation after the block decision. Delivery is unknown." :
        "Firefox could not confirm the requested block.";
      answers.unknown = caution + " " + answers.unknown;
    } else if (event.outcome === "failed" && !event.responseStage) {
      answers.unknown = "The cause is unknown. Even a failed request may have reached the server. " + answers.unknown;
    }
    for (const [id, text] of Object.entries(answers)) document.getElementById(id).textContent = text;
    document.getElementById("stages").textContent = RequestEvidence.stages(event).join(" → ") || "None recorded";
  }

  // Streaming responses can stay unconfirmed indefinitely. Update just the
  // facts and delivery explanation, leaving focused buttons connected.
  function refreshDetail(selected, latest, render, decision = false) {
    if (latest.outcome !== "unconfirmed") {
      const focus = document.activeElement?.id;
      const panel = document.getElementById("sub");
      const top = panel.scrollTop;
      render(latest);
      if (focus) document.getElementById(focus)?.focus({preventScroll:true});
      panel.scrollTop = top;
    } else if (selected.sendStage !== latest.sendStage || selected.responseStage !== latest.responseStage ||
        selected.fromCache !== latest.fromCache || selected.status !== latest.status) {
      observation(latest, decision);
    }
  }

  function detail(event, state, show, decision) {
    const service = RequestInspector.describe(event);
    const company = RequestInspector.company(event.host);
    const destination = RequestInspector.destinationContext(event.host, state.site);
    const content = document.getElementById("content");
    const frequency = state.events.filter(e => e.kind === "request" && e.host === event.host).length;
    const chain = RequestInspector.chain(event, state.events);
    show(titleFor(event, service, destination));
    const heading = node("div", "", "insight-header");
    const basis = destination.basis === "listed" ? "Domain rule only" : service.basis;
    heading.append(node("strong", event.host, "insight-host"),
      node("span", service.area + " · " + basis, "insight-basis"));
    const explanation = node("div", "");
    explanation.id = "requestExplanation";
    for (const [id, question, style] of [
      ["observed", "What did the browser record?", "insight-facts"],
      ["possible", "What could that reveal?", "insight-possible"],
      ["unknown", "What is unknown?", "insight-limit"],
      ["next", "What can I check?"]
    ]) {
      const answer = node("p", "", style);
      answer.id = id;
      if (id === "observed") answer.setAttribute("aria-live", "polite");
      explanation.append(node("h3", question), answer);
    }
    content.append(heading, node("p", service.note, "insight-note"), explanation);

    const facts = node("dl", "", "insight-details");
    const field = (label, value) => facts.append(node("dt", label), node("dd", value));
    field("Activity ID", String(event.id));
    field("Page", state.site);
    field("Request", event.method + " " + resource(event.type));
    const stages = node("dd", "", "insight-stages");
    stages.id = "stages";
    facts.append(node("dt", "Stages"), stages);
    field("Company", destination.label);
    field("Basis", destination.explanation);
    if (company) {
      field("Service", company.note);
      field("Organisation", company.organisation.text);
      field("Sources", company.source + " · " + company.organisation.source + " · Checked " + company.checked);
    }
    field("Context", RequestInspector.context(event));
    field("This host", frequency + (frequency === 1 ? " retained entry" : " retained entries"));
    if (chain) field("Redirects", chain);
    if (decision) {
      field("Relationship", event.thirdParty ? "Third party" : "This site");
      field("Decision", decision);
    }
    field("Mode at time", event.mode === "strict" ? "Strict" : "Standard");
    field("Observed", new Date(event.time).toLocaleString("en-AU"));
    if (service.source && service.source !== company?.source) field("Reference", service.source);
    content.append(facts);
    observation(event, decision);
  }

  // Compare only retained rows in the original document. These are starts
  // observed after a local edit, never a join to a Chromium rule match.
  function protectionCheck(state, subdomains) {
    const block = Policy.checkScope(state);
    if (!block) return null;
    const {source, from, undo, token} = state.check;
    const exact = state.blocks.some(rule => Policy.matchesBlock(rule, state.site, block));
    if (!undo && !exact) return null;
    const overlap = undo && state.blocks.some(rule => Policy.matchesBlock(rule, state.site, block, subdomains));
    const original = state.events.find(e => e.id === source);
    const matches = state.events.filter(e => e.id >= from && e.kind === "request" &&
      Policy.matchesBlock(block, state.site, e));
    const during = matches.filter(e => !undo || e.id < (state.check.end ?? undo));
    const after = undo ? matches.filter(e => e.id >= undo) : [];
    const recent = undo ? after : during;
    const latest = recent.at(-1);
    let note;
    if (state.ruleWarning || state.blocksWarning || state.settingsWarning || !state.access || state.storageWarning) {
      note = "Coverage is limited. Check site access and settings before relying on this rule.";
    } else if (overlap) {
      note = "Another tab block covers this pattern. Review your remaining blocks.";
    } else if (!latest) {
      note = undo ? "Other rules still apply. No new match recorded since undo." :
        "No new match yet. Try a harmless action, then reopen the shield. Never resend a form to test.";
    } else if (latest.outcome === "failed") {
      note = "Cause unknown. A failed request may still have reached the server.";
    } else if (latest.outcome === "cancelled" && latest.reason === "tab" && latest.action === "block") {
      note = "Firefox reported cancellation under a tab block. Delivery is unknown.";
    } else if (!undo && latest.outcome === "completed") {
      note = "A match completed while the rule was set. Check the row before relying on the block.";
    } else {
      note = latest.outcome === "completed" && !latest.fromCache && !(latest.status >= 400) ?
        "Response observed. Delivery and later use remain unknown." : RequestEvidence.delivery(latest);
    }
    return {token, block, original, undo, latest, during, after, note};
  }

  // Keep the scope, duration and limits visible before a decision. Chromium
  // topDomains includes subdomains. Firefox matches the exact top host.
  function pickerCurrent(original, latest, id) {
    return latest.access && latest.pageId === original.pageId && latest.site === original.site &&
      latest.events.some(e => e.kind === "request" && (id == null || e.id === id));
  }

  // The same edit guard applies to Home and to the review. Keep the exact
  // values attached to the displayed buttons, including a null page ID.
  function editTarget(state) {
    const {tabId, site, pageId, controlRevision} = state;
    if (!Number.isSafeInteger(tabId) || typeof site !== "string" || pageId === undefined || !controlRevision) return null;
    return {tabId, site, pageId, controlRevision};
  }

  const sessionUnknown = state => state.sessionWarning ?? state.ruleWarning;

  function protections({command, show, refresh, fail, subdomains}, pattern) {
    const get = id => document.getElementById(id);
    const visiting = site => site + (subdomains ? " and its subdomains" : " only");
    const description = (rule, site) => pattern(rule) + " on " + visiting(site);
    const result = node("p", "", subdomains ? "callout" : "notice");
    result.id = "homeProtectionStatus";
    result.setAttribute("role", "status");
    result.hidden = true;
    get("grant").after(result);
    let review, homeRevision, confirmed;

    function home(state) {
      let revoke = get("revoke");
      const target = editTarget(state);
      const grant = state.grant;
      if (confirmed && (!target || grant || sessionUnknown(state) || confirmed.site !== state.site ||
          confirmed.pageId !== state.pageId || (confirmed.revision && confirmed.revision !== state.controlRevision))) {
        confirmed = null;
      }
      if (confirmed) confirmed.revision = state.controlRevision;
      const message = confirmed?.message || "";
      result.hidden = !message;
      if (result.textContent !== message) result.textContent = message;
      // A press that began on the old button must not finish on a replacement
      // allowance, even when its destination and type look identical.
      if (homeRevision && homeRevision !== state.controlRevision) {
        const focused = document.activeElement === revoke;
        const next = revoke.cloneNode(true);
        revoke.replaceWith(next);
        revoke = next;
        if (focused) get("tabBlocks").focus();
      }
      homeRevision = grant && state.controlRevision;
      revoke.disabled = !target || !grant || Boolean(sessionUnknown(state));
      revoke.onclick = revoke.disabled ? null : async () => {
        if (!revoke.isConnected || revoke.disabled) return;
        const focused = document.activeElement === revoke;
        revoke.disabled = true;
        get("error").hidden = true;
        try {
          await command("revoke", {...target, grant});
          const label = description({...grant, method:"GET"}, grant.site || target.site);
          if (!get("home").hidden) confirmed = {site:target.site, pageId:target.pageId,
            message:"Revoked allowance for " + label + "."};
        } catch (error) { fail(error); }
        await refresh().catch(fail);
        if (focused && document.activeElement === document.body) get("tabBlocks").focus();
      };
    }

    function open() {
      show("Tab protections");
      const reload = node("button", "Refresh");
      reload.id = "refreshProtections";
      const status = node("p", "Checking tab protections…");
      status.id = "protectionStatus";
      status.setAttribute("role", "status");
      const panel = node("div", "");
      panel.id = "protectionReview";
      const help = node("details", "");
      help.id = "protectionHelp";
      help.append(node("summary", "How these rules work"),
        node("p", "Rules cover the exact destination, method and resource type on HTTP and HTTPS across all paths and ports. A matching scope alone cannot show that a rule took effect."),
        node("p", "Tab blocks survive navigation, Clear and mode changes. Removing a block restores normal evaluation under the remaining rules. It never creates or restores an allowance."),
        node("p", subdomains ?
          "An allowance can cover repeated matching third-party GETs, including on return visits and after the background worker sleeps." :
          "An allowance covers the next matching GET for up to 60 seconds. Use, attempted navigation or Firefox suspending the extension can end it sooner."),
        node("p", "Only one allowance per tab. Replacement, revocation, changing mode, Clear, closing the tab or ending the session can end it."));
      get("content").append(reload, status, panel, help);
      review = {panel, status, controls:new Map(), read:0};
      reload.onclick = refreshProtections;
      return refreshProtections();
    }

    function close() {
      clearTimeout(review?.timer);
      review = null;
      confirmed = null;
    }

    async function refreshProtections() {
      const view = review;
      if (!view?.panel.isConnected || view.writing) return;
      const read = ++view.read;
      let state;
      try { state = await command("state", {reviewProtections:true}); }
      catch { state = null; }
      if (view !== review || !view.panel.isConnected || read !== view.read) return;
      // An activity update can arrive on every request. Avoid detaching a
      // focused or pressed button when the displayed controls did not change.
      const key = JSON.stringify(state && [editTarget(state), state.site, state.mode, state.access,
        state.ruleWarning, state.modeWarning, state.sessionWarning, state.settingsWarning, state.storageWarning,
        state.blocksWarning, state.blocks, state.grant]);
      if (view.key === key) return;
      // Keep the edit result through its own readback only.
      if (view.key !== null) view.status.textContent = "";
      view.key = key;
      renderReview(view, state);
    }

    async function edit(view, type, data, label, focus) {
      if (view !== review || !view.panel.isConnected || view.writing) return;
      view.writing = true;
      view.read++;
      view.focus = focus;
      for (const [button, target] of view.controls) if (target.label) button.disabled = true;
      view.status.className = "";
      view.status.textContent = "Checking the change…";
      try {
        await command(type, data);
        view.status.textContent = (type === "revoke" ? "Revoked allowance for " : "Removed block for ") + label + ".";
      } catch (error) {
        view.status.className = "protection-warning";
        view.status.textContent = "Could not confirm this change. " + (error?.message || "Check the current controls and choose again.");
      }
      view.writing = false;
      if (view !== review) return;
      view.key = null;
      await refreshProtections();
    }

    function renderReview(view, state) {
      const {panel, controls} = view;
      const previous = controls.get(document.activeElement) || view.focus;
      view.focus = null;
      clearTimeout(view.timer);
      controls.clear();
      panel.replaceChildren();
      const target = state && editTarget(state);
      const modeUnknown = !state || (state.modeWarning ?? state.ruleWarning);
      const unavailable = !state || sessionUnknown(state);
      const mode = modeUnknown ? "Mode unknown" : state.mode === "strict" ? "Strict" : "Standard";
      panel.append(node("strong", (state?.site || "Current page unknown") + " · " + mode));
      const warnings = [];
      if (state && !state.access) warnings.push("Limited site access. Coverage and whether rules apply here are uncertain.");
      if (state?.settingsWarning) warnings.push("Saved settings unavailable. Temporary Strict applies without saved site rules.");
      if (state?.storageWarning) warnings.push("Session storage unavailable. Some activity may be missing.");
      if (!target) warnings.push("Could not check all protections. Refresh to check again.");
      else if (modeUnknown) warnings.push("Could not check the mode for all sites. Choose Refresh.");
      if (warnings.length) panel.append(node("p", warnings.join(" "), "protection-warning"));
      panel.append(node("p", "Matching tab blocks take priority."));

      function section(id, title) {
        const part = node("section", "");
        part.id = id;
        const heading = node("h3", title);
        heading.id = id + "Title";
        heading.tabIndex = -1;
        controls.set(heading, {id});
        part.setAttribute("aria-labelledby", heading.id);
        part.append(heading);
        panel.append(part);
        return part;
      }
      function group(site) {
        if (!state.access || !state.site) return "Page scope unknown";
        return state.site === site || (subdomains && state.site.endsWith("." + site)) ?
          "On this page" : "Other sites in this tab";
      }
      function entry(part, rule, index) {
        const isGrant = index === undefined;
        const request = isGrant ? {...rule, method:"GET"} : rule;
        const site = rule.site || state.site;
        const card = node("div", "", "tab-rule");
        part.append(card);
        card.append(node("strong", pattern(request)), node("p", "While visiting " + visiting(site), "page-scope"));
        const action = node("button", isGrant ? "Revoke allowance" : "Remove block");
        action.id = isGrant ? "revokeAllowance" : "removeBlock-" + index;
        const label = description(request, site);
        const focus = {id:part.id, label:action.textContent + " for " + label};
        controls.set(action, focus);
        action.setAttribute("aria-label", focus.label);
        action.disabled = !target;
        action.onclick = () => {
          if (!action.isConnected || action.disabled) return;
          return isGrant ? edit(view, "revoke", {...target, grant:rule}, label, focus) :
            edit(view, "removeBlock", {...target, block:rule}, label, focus);
        };
        if (!isGrant) {
          card.append(node("p", "Until you remove it, close the tab or end the session"));
        } else if (subdomains) {
          card.append(node("p", "Repeated third-party GETs in this tab and session"));
        } else {
          const left = node("p", "");
          left.id = "allowanceCountdown";
          left.setAttribute("aria-live", "off");
          card.append(left);
          function countdown() {
            if (!left.isConnected) return;
            const ms = rule.expires - Date.now();
            const seconds = Math.ceil(ms / 1000);
            if (ms <= 0) {
              left.textContent = "Expired";
              if (document.activeElement === action) view.focus = focus;
              action.disabled = true;
              return refreshProtections();
            }
            left.textContent = "Next GET · " + seconds + (seconds === 1 ? " second left" : " seconds left");
            view.timer = setTimeout(countdown, Math.min(ms, 1000));
          }
          countdown();
        }
        card.append(action);
      }

      const blocks = section("tabBlockList", "Tab blocks");
      if (unavailable || state.blocksWarning || !Array.isArray(state.blocks)) {
        blocks.append(node("p", "Could not check tab blocks. Choose Refresh.", "protection-warning"));
      } else if (!state.blocks.length) {
        blocks.append(node("p", "No tab blocks."));
      } else {
        const groups = new Map([["On this page", []], ["Other sites in this tab", []], ["Page scope unknown", []]]);
        state.blocks.forEach((block, i) => groups.get(group(block.site)).push([block, i]));
        for (const [name, matches] of groups) {
          if (!matches.length) continue;
          blocks.append(node("h4", name));
          for (const [block, i] of matches) entry(blocks, block, i);
        }
      }

      const allowance = section("temporaryAllowance", "Temporary allowance");
      const grant = state?.grant;
      if (unavailable || grant === undefined) {
        allowance.append(node("p", "Could not check the allowance. Choose Refresh.", "protection-warning"));
      } else if (!grant || (!subdomains && grant.expires <= Date.now())) {
        allowance.append(node("p", "No temporary allowance."));
      } else {
        allowance.append(node("h4", group(grant.site || state.site)));
        entry(allowance, grant);
      }

      if (previous) {
        const match = [...controls].find(([element, key]) => !element.disabled && key.id === previous.id && key.label === previous.label);
        (match?.[0] || get(previous.id + "Title")).focus();
      }
    }
    return {open, close, home, refreshProtections};
  }

  function tabControls(options) {
    const {command, show, button, actions, back, change, detail, fail, subdomains} = options;
    const content = document.getElementById("content");
    const list = document.getElementById("tabBlocks");
    const visiting = site => site + (subdomains ? " and its subdomains" : "");
    const pattern = e => e.method + " · " + resource(e.type) + " · " + e.host;
    const limits = "All HTTP and HTTPS paths and ports on this exact host. Applies on return visits until you remove it, close this tab or end the session.";
    const reviewPanel = protections(options, pattern);
    list.onclick = reviewPanel.open;
    const panel = document.getElementById("protectionCheck");
    const heading = panel.querySelector(".check-heading");
    const get = id => document.getElementById(id);
    function renderCheck(state) {
      const check = protectionCheck(state, subdomains);
      get("beforeEntry").hidden = !state.site || Boolean(check) || !state.access;
      if (!check && !panel.hidden) {
        delete panel.dataset.phase;
        delete panel.dataset.result;
        get("checkHost").textContent = get("checkNote").textContent = "";
        for (const button of panel.querySelectorAll("button")) {
          button.onclick = null;
          if (button.closest(".check-rows")) {
            button.replaceChildren();
            button.removeAttribute("title");
            button.removeAttribute("aria-label");
          }
        }
      }
      panel.hidden = !check;
      if (!check) return;
      const {token, block, undo, original, latest, during, after, note} = check;
      panel.dataset.phase = undo ? "undo" : "block";
      panel.dataset.result = latest?.outcome || "waiting";
      const write = (id, value) => {
        const target = get(id);
        if (target.textContent !== value) target.textContent = value;
      };
      write("checkTitle", undo ? "Tab block removed" : "Tab block added");
      write("checkHost", pattern(block));
      write("checkNote", note + " Check that the page still works.");
      const control = get("undoBlock");
      const done = get("finishCheck");
      control.hidden = Boolean(undo);
      done.hidden = !undo;
      control.onclick = () => update(control, "undoBlock", token);
      done.onclick = () => update(done, "dismissCheck", token);
      function evidence(id, name, entries) {
        const button = get(id);
        const event = entries.at(-1);
        button.hidden = !entries.length && id === "checkDuring";
        button.disabled = !event;
        const label = name + (entries.length > 1 ? " (" + entries.length + ")" : "");
        const summary = event ? RequestInspector.outcome(event).split(" · ")[0] : "No match";
        const title = event ? label + " · " + summary + " · Open " +
          (entries.length > 1 ? "latest " : "") + "request " + event.id : label + " · No match recorded";
        if (button.title !== title) {
          button.replaceChildren(node("span", label), node("strong", summary));
          button.title = title;
          button.setAttribute("aria-label", title);
        }
        button.onclick = event ? () => detail(event) : null;
      }
      evidence("checkOriginal", "Selected", [original]);
      evidence("checkDuring", "Block on", undo ? during : []);
      evidence("checkRow", undo ? "After undo" : "Block on", undo ? after : during);
    }
    async function update(control, type, token) {
      control.disabled = true;
      try {
        await change(type, {token});
        (type === "undoBlock" ? get("finishCheck") : get("activityTab")).focus();
      } catch (error) { fail(error); }
      finally { control.disabled = false; }
    }
    function confirmMode(mode) {
      const label = mode === "strict" ? "Strict" : "Standard";
      show("Use " + label + " on all sites?");
      content.append(node("p", mode === "strict" ?
        "Strict blocks covered third-party resources. Sign-in, payments and video may stop working." :
        "Standard targets listed third-party trackers. More requests may pass than under Strict."),
        node("p", "This changes the default for every tab and future visits. " +
          (subdomains ? "Temporary allowances in all tabs will end." :
            "One-time allowances will end. Your saved site rules still override this default.") +
          " Tab blocks stay in place."));
      actions(button("confirmMode", "Use " + label, () => change("mode", {mode}), true),
        button("cancel", "Cancel", back));
    }
    // A live row is selected from this popup only. No receipt data or search
    // value crosses the boundary into rule creation.
    function findOnPage(state) {
      show("Find on this page");
      const requests = state.events.filter(e => e.kind === "request");
      const hosts = [...new Set(requests.map(e => e.host))].sort();
      content.append(node("h3", state.site),
        node("p", "Choose an exact destination from this page’s retained requests. Missing activity can leave gaps."));
      if (!hosts.length) {
        content.append(node("p", "No requests recorded. Check site access and reopen the shield."));
        return;
      }
      const picker = node("div", "", "liveChoices");
      for (const [i,host] of hosts.entries()) {
        const choose = button("liveHost-" + i, host, async () => {
          const latest = await command("state");
          if (!choose.isConnected) return;
          if (!pickerCurrent(state, latest) || protectionCheck(latest, subdomains)) return back();
          pickerState = latest;
          show(host);
          content.append(node("p", "Recorded on " + state.site + ". Choose an activity number to inspect it or review a test."));
          const rows = node("div", "", "liveChoices");
          for (const e of latest.events.filter(r => r.kind === "request" && r.host === host).reverse()) {
            const label = "#" + e.id + " · " + e.method + " " + resource(e.type) + " · " + RequestInspector.outcome(e);
            rows.append(button("liveRow-" + e.id, label, async () => {
              const current = await command("state");
              if (!rows.isConnected) return;
              if (!pickerCurrent(latest, current, e.id) || protectionCheck(current, subdomains)) return back();
              pickerState = current;
              review(current, current.events.find(item => item.id === e.id));
            }));
          }
          if (!rows.childElementCount) rows.append(node("p", "This destination is no longer in the current activity."));
          content.append(rows);
          actions(button("chooseAnother", "Change destination", () => findOnPage(latest)));
        });
        choose.dataset.host = host;
        picker.append(choose);
      }
      content.append(picker);
    }

    function review(state, event) {
      selectedId = event.id;
      const target = {site:state.site, pageId:state.pageId, eventId:event.id};
      show("Activity #" + event.id);
      content.append(node("h3", pattern(event)), node("p", "On " + state.site + " · " + RequestInspector.outcome(event)));
      const blocked = state.blocks.some(b => Policy.matchesBlock(b, state.site, event, subdomains));
      const controls = [button("inspectLiveRow", "Inspect request", () => detail(event))];
      if (blocked) {
        content.append(node("p", "An existing tab block covers this request."));
        controls.push(button("manageLive", "Manage tab blocks", reviewPanel.open));
      } else if (!event.canBlock || !state.access || state.blocksWarning || state.settingsWarning || state.ruleWarning) {
        content.append(node("p", "A tab block is unavailable. Check site access, rule status and request type."));
      } else if (!Policy.guidedImage(state, target)) {
        content.append(node("p", "The guided test is for GET image requests only. Never repeat a form submission."));
      } else {
        content.append(node("p", "Check a harmless action once with the image blocked and again after undo. Check whether the page still works."));
        controls.unshift(button("guideBlock", "Review tab test", () => confirm(state, event, target), true));
      }
      actions(...controls);
    }

    // Called on page updates while the picker or confirmation is open.
    // Discard consent if navigation, clearing or eviction invalidated the row.
    async function checkPicker() {
      const marker = content.querySelector(".liveChoices, #guideBlock, #testConsent, #inspectLiveRow");
      if (!marker || !pickerState) return;
      const original = pickerState;
      const latest = await command("state");
      if (!marker.isConnected || original !== pickerState) return;
      if (!pickerCurrent(original, latest, selectedId) || protectionCheck(latest, subdomains)) {
        show("Activity changed");
        content.append(node("p", "Go back and choose a current request. Check Manage for any active tab blocks."));
      }
    }
    let pickerState, selectedId;

    function render(state) {
      pickerState = selectedId = null;
      get("findOnPage").onclick = () => {
        pickerState = state;
        findOnPage(state);
      };
      renderCheck(state);
      reviewPanel.home(state);
      if (!panel.hidden && list.parentElement !== heading) heading.insertBefore(list, get("undoBlock"));
      if (panel.hidden && list.parentElement === heading) get("beforeEntry").after(list);
      const label = panel.hidden && state.blocks.length && !sessionUnknown(state) && !state.blocksWarning ?
        "Tab protections · Manage" : "Tab protections";
      if (list.textContent !== label) list.textContent = label;
    }
    function confirm(state, event, target) {
      show("Block matching requests?");
      const service = RequestInspector.describe(event);
      content.append(node("h3", pattern(event)), node("p", "While visiting " + visiting(state.site)),
        node("p", service.name + ". " + service.possible + " Actual contents unknown."),
        node("p", limits),
        node("p", "Blocks future matches, including repeats. This can break features. It cannot undo transfers or filter individual fields."),
        node("p", "This takes priority over other rules. Undo removes the block. Any temporary allowances it replaced stay revoked."));
      const cancel = button("cancel", "Cancel", back);
      if (!target) {
        const previous = Policy.checkScope(state);
        if (previous) {
          content.append(node("p", state.check.undo ? "This replaces the previous comparison." :
            "This replaces the comparison for " + pattern(previous) +
            ". Its block stays active. Use Manage to remove it.", "insight-note"));
        }
        const apply = () => change("blockMatch", {eventId:event.id, replaceCheck:state.check?.token});
        actions(button("confirmBlockMatch", previous ? "Block and replace comparison" : "Block in this tab", apply, true), cancel);
        return;
      }
      const consent = node("input", "");
      consent.type = "checkbox";
      consent.id = "testConsent";
      consent.autocomplete = "off";
      const label = node("label", "", "testConsent");
      label.append(consent, "I control this page and can safely repeat this action.");
      content.append(node("p", "Never repeat a payment, sign-in or submission. Use Manage to remove a block if the comparison disappears."), label);
      const apply = button("confirmBlockMatch", "Block in this tab", async () => {
        if (!consent.checked || !consent.isConnected) return;
        const latest = await command("state");
        if (!consent.isConnected || !consent.checked) return;
        const selected = Policy.guidedImage(latest, target);
        if (!selected?.canBlock || selected.host !== event.host || !latest.access ||
            latest.ruleWarning || latest.blocksWarning || latest.settingsWarning) {
          show("Test unavailable");
          content.append(node("p", "Go back and check page access, current activity and tab blocks."));
          return;
        }
        await change("blockMatch", {...target, guided:true});
      }, true);
      apply.disabled = true;
      consent.onchange = () => { apply.disabled = !consent.checked; };
      actions(apply, cancel);
    }
    function blockAction(state, event) {
      if (state.blocks.some(b => Policy.matchesBlock(b, state.site, event, subdomains))) {
        return {id:"manageBlocks", label:"Manage tab blocks", run:reviewPanel.open};
      }
      if (event.canBlock) return {id:"blockMatch", label:"Block in this tab", run:() => confirm(state, event)};
    }
    function addButton(buttons, state, event) {
      const action = blockAction(state, event);
      if (action) buttons.push(button(action.id, action.label, action.run));
      return action?.id === "manageBlocks";
    }
    return {render, addButton, blockAction, confirmMode, checkPicker,
      refreshProtections:reviewPanel.refreshProtections, closeProtections:reviewPanel.close};
  }

  // Only the home button creates a fresh snapshot. Reuse the signed record
  // verbatim when opening the preview or a verified file from Settings.
  function bindInspect(command, fail) {
    const button = document.getElementById("inspect");
    const caption = document.getElementById("inspectInfo");
    const label = caption.textContent;
    button.onclick = async () => {
      if (button.hasAttribute("aria-busy")) return;
      button.setAttribute("aria-busy", "true");
      caption.textContent = "Signing this snapshot on your device…";
      try {
        await RequestInspector.open(await command("receipt"), true);
      } catch (error) { fail(error); }
      finally {
        button.removeAttribute("aria-busy");
        caption.textContent = label;
      }
    };
  }

  const extension = globalThis.browser ?? globalThis.chrome;
  function watchTab(tabId, update, closed) {
    window.addEventListener("focus", update);
    extension.permissions.onAdded.addListener(update);
    extension.permissions.onRemoved.addListener(update);
    extension.tabs.onUpdated.addListener((id, changes) => {
      if (id === tabId && (changes.status || changes.url)) update();
    });
    extension.tabs.onRemoved.addListener(id => { if (id === tabId) closed(); });
  }
  function automaticSettings(content, review, button, paragraph, command, back) {
    if (!review) return;
    const group = paragraph(content, "Automatic investigations",
      "On supported pages the map checks up to eight recent clicks or form submissions by type and time. It ignores labels, positions and field values. This runs locally, even with the shield closed.");
    group.append(node("p", "With full site access, auto-save keeps a signed snapshot on new or reloaded pages with findings. If that snapshot lacks a request after an action, one later action can add a second snapshot. It can include action times, sites, destinations and activity across permitted sites. Anyone using this profile can read it. Trace stays separate. Turning this off keeps earlier saves."));
    if (review.status === "unavailable") {
      group.append(node("p", "Storage unavailable. Auto-save is paused. Apply a setting again to confirm it."));
    }
    const controls = node("div", "", "actions");
    const options = node("select", "");
    options.id = "autoDays";
    const label = node("label", "Save signed reports");
    label.htmlFor = options.id;
    for (const days of [0, 1, 7, 30]) {
      const option = node("option", days ? "Keep for " + days + (days === 1 ? " day" : " days") : "Off · Memory only");
      option.value = String(days);
      option.selected = days === review.days;
      options.append(option);
    }
    const apply = button("applyAuto", "Apply auto-save", async () => {
      await command("autoSave", {days:Number(options.value), revision:review.revision});
      await back();
    }, true);
    controls.append(label, options, apply);
    group.append(controls);
  }

  function privacyTools(content, button, paragraph) {
    paragraph(content, "Local history", "Manual snapshots and automatic reports share 30 slots. When full, saving stops. Open history to review or delete them.");
    content.append(button("openHistory", "Open local history ↗", () =>
      extension.tabs.create({ url: extension.runtime.getURL("inspector.html#history") })));
    paragraph(content, "Trace tools", "Optional traces stay in memory and clear when stopped. Device and layout checks report API names and times only. Check query values locally for possible email addresses or a generated test address. Alias checks save sites, keyed matches and optional notes in this profile. These tools stay out of receipts.");
  }

  function traceMessage(tabId, type, key) {
    return extension.tabs.sendMessage(tabId, {type, key}, {frameId:0}).catch(() => null);
  }
  function traceInfo(tabId) {
    return traceMessage(tabId, "traceInfo");
  }
  // Ignore a late lookup after an action, a more recent update or tab close.
  let traceVersion = 0;
  function showWatch(button, active) {
    if (active) button.classList.add("watching");
    else button.classList.remove("watching");
    const label = active ? "Stop trace" : "Trace ↗";
    if (button.lastChild?.nodeType === 3) button.lastChild.nodeValue = label;
    else button.textContent = label;
    button.title = active ? "Stop watching this tab and erase its live trace" : "Open trace tools in a new tab";
  }
  async function stopTrace(tabId, info) {
    const version = ++traceVersion;
    // A top frame's key is rotated on pagehide. Never stop an unrelated
    // document that has since taken over the same browser tab.
    if (!info?.key || await traceMessage(tabId, "traceStop", info.key) !== true) {
      throw new Error("Stop could not be confirmed. Choose Stop & erase in the trace tab.");
    }
    if (version === traceVersion) showWatch(document.getElementById("trace"), false);
  }
  async function clearActivity(tabId, clear, watch = traceInfo(tabId)) {
    const info = await watch;
    const watching = document.getElementById("trace").classList.contains("watching");
    let warning;
    // Even an inactive document could start a watch during confirmation.
    // A disconnected top frame must not prevent clearing the local timeline.
    if (info?.key || watching) {
      try { await stopTrace(tabId, info); }
      catch (error) { warning = error; }
    }
    await clear();
    if (warning) throw warning;
  }
  function bindTrace(tabId, fail) {
    const button = document.getElementById("trace");
    let closed = false, busy = false, pending = false, dirty = false;
    async function refresh() {
      if (closed) return;
      if (pending || busy) { dirty = true; return; }
      pending = true;
      const version = ++traceVersion;
      try {
        const info = await traceInfo(tabId);
        if (closed || version !== traceVersion) return;
        if (info) showWatch(button, info.active);
        button.disabled = false;
      } catch (error) { if (!closed) fail(error); }
      finally {
        pending = false;
        if (dirty && !busy) { dirty = false; refresh(); }
      }
    }
    button.onclick = async () => {
      if (busy || closed) return;
      busy = button.disabled = true;
      ++traceVersion;
      try {
        const expected = button.classList.contains("watching");
        const info = await traceInfo(tabId);
        if (closed) return;
        if (info && Boolean(info.active) !== expected) {
          // The label was stale. Require a deliberate click on the new action.
          showWatch(button, info.active);
          return;
        }
        if (expected) return await stopTrace(tabId, info);
        const target = info?.key ? "#" + tabId + "." + info.key : "";
        await extension.tabs.create({url:extension.runtime.getURL("trace.html") + target});
      } catch (err) { if (!closed) fail(err); }
      finally {
        busy = false;
        if (!closed) button.disabled = false;
        if (dirty) { dirty = false; refresh(); }
      }
    };
    refresh.close = () => {
      closed = true;
      ++traceVersion;
      button.disabled = true;
      button.onclick = null;
    };
    refresh();
    return refresh;
  }

  const privacy = "Receipts can include initiating and destination hosts, times, preparation to send, response starts, outcomes and fixed endpoint labels. They exclude paths, queries, cookies, request bodies and browser request IDs.";
  globalThis.PopupInsights = Object.freeze({
    shieldSummary, summaryCurrent, pageReview,
    row, timeline, detail, refreshDetail, bindInspect, bindTrace, traceInfo, stopTrace, clearActivity, resource, privacy, privacyTools, automaticSettings, tabControls, watchTab, pickerCurrent, protectionCheck
  });
})();
