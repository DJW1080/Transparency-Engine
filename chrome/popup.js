(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const names = {
    completed: "Completed", cached: "From cache", failed: "Failed",
    redirected: "Redirected", unconfirmed: "Unconfirmed"
  };
  const marks = { completed: "check", cached: "check", failed: "alert", redirected: "arrow", canvas: "pulse" };
  const resource = PopupInsights.resource;
  const tabControls = PopupInsights.tabControls({command, refresh, show, button, actions, back, change, detail, fail, subdomains:true});
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const content = $("content");
  let tabId, state, lastFocus, pending, updating = false, sequence = 0;

  async function command(type, data) {
    const result = await chrome.runtime.sendMessage({
      type, tabId, site: state?.site, pageId: state?.pageId, ...data
    });
    if (!result?.ok) throw new Error(result?.error || "The extension did not respond. Reopen the popup.");
    return result.value;
  }

  const map = LiveMap.create({detail, tabControls, fail});

  function fail(error) {
    $("error").textContent = error?.message || "Could not complete this action. Reopen the extension.";
    $("error").hidden = false;
  }

  function button(id, label, action, primary = false) {
    const node = el("button", label);
    node.id = id;
    if (primary) node.className = "primary";
    node.onclick = async () => {
      node.disabled = true;
      try { await action(); } catch (error) { fail(error); }
      finally { node.disabled = false; }
    };
    return node;
  }

  function actions(...buttons) {
    const group = el("div");
    group.className = "actions";
    group.append(...buttons);
    content.append(group);
  }

  function paragraph(parent, title, text) {
    const box = el("div");
    if (title) box.append(el("h3", title));
    box.append(el("p", text));
    parent.append(box);
    return box;
  }

  function table(parent, rows) {
    const list = el("dl");
    for (const [key, value] of rows) list.append(el("dt", key), el("dd", value));
    parent.append(list);
  }

  const summary = PopupInsights.pageReview({
    command, show, detail, fail, getState:() => state, setState:latest => { state = latest; }
  });
  function show(title, reviewing = false) {
    sequence++;
    map.pause();
    if (!reviewing) summary.close();
    tabControls.closeProtections();
    pending = null;
    if (!$("home").hidden) lastFocus = document.activeElement;
    $("home").hidden = true;
    $("sub").hidden = false;
    $("error").hidden = true;
    content.replaceChildren(el("h2", title));
    $("sub").scrollTop = 0;
    $("back").focus({ preventScroll: true });
  }

  async function back() {
    summary.close();
    tabControls.closeProtections();
    pending = null;
    $("error").hidden = true;
    // Keep the previous document's controls hidden until a fresh render.
    content.replaceChildren();
    try { if (!await refresh({returnHome:true})) return; }
    catch (error) {
      if (!$("back").hidden) show("Page unavailable");
      throw error;
    }
    const previous = lastFocus?.isConnected && lastFocus.getClientRects().length ? lastFocus :
      $("activity").querySelector('[data-id="' + lastFocus?.dataset.id + '"]');
    (previous || $("activityTab")).focus({ preventScroll: true });
  }

  async function change(type, data) {
    if (updating) return;
    updating = true;
    $("error").hidden = true;
    $("mode").disabled = $("revoke").disabled = true;
    try {
      await command(type, data);
    } catch (error) {
      await refresh();
      throw error;
    } finally {
      updating = false;
      $("mode").disabled = false;
      $("revoke").disabled = !$("revoke").onclick;
    }
    if ($("home").hidden) await back();
    else await refresh();
  }

  function activity(event) {
    const row = $("event").content.firstElementChild.cloneNode(true);
    const signal = event.kind === "canvas";
    const outcome = signal ? "canvas" : event.outcome;
    const subtitle = signal ? "Page signal · Purpose unknown" :
      (names[outcome] || "Unconfirmed") + " · " + event.method + " " + resource(event.type);
    row.dataset.host = event.host;
    row.dataset.id = event.id;
    row.dataset.outcome = outcome;
    row.querySelector("time").textContent = clock.format(new Date(event.time));
    row.querySelector(".mark use").setAttribute("href", "#" + (marks[outcome] || "wait"));
    PopupInsights.row(row, event, subtitle);
    row.onclick = () => {
      const current = state.events.find(item => item.id === event.id);
      if (current) detail(current);
    };
    return row;
  }

  function confirmAllow(event) {
    show("Allow in this tab?");
    table(content, [
      ["Destination", event.host], ["Request", "GET · " + resource(event.type)],
      ["While visiting", state.site + " and its subdomains"]
    ]);
    const service = RequestInspector.describe(event);
    paragraph(content, service.name + " · " + service.area, service.possible + " The actual contents are unknown.");
    paragraph(content, "Repeat requests can pass", "This exception covers matching third-party requests to that exact destination over HTTP and HTTPS, across all paths and ports. It applies again if you revisit the site in this tab. Tab blocks take priority.");
    paragraph(content, "When it ends", "Revoke it here, clear the timeline, change mode, close this tab or end your browser session.");
    if (state.grant) paragraph(content, "Existing exception", "This replaces the tab exception for " + state.grant.host + ".");
    actions(button("confirmAllow", "Allow in this tab", () => change("allow", { eventId: event.id }), true),
      button("cancel", "Cancel", back));
  }

  function detail(event) {
    const at = new Date(event.time).toLocaleString("en-AU");
    if (event.kind === "canvas") {
      show("Canvas read", true);
      table(content, [["Source", "Page signal"], ["Frame host", event.host], ["Reported", at],
        ["Canvas API", event.api], ["Calls", String(event.count)]]);
      paragraph(content, "What this means", "A page reported reading a drawing. Image editors and fingerprinting scripts can both do this. The purpose here is unknown.");
      paragraph(content, "Limits", "Scripts can imitate or suppress this signal. No pixels were recorded. This cannot establish that an image was sent.");
      return;
    }
    PopupInsights.detail(event, state, title => show(title, true));
    const buttons = [];
    if (event.canAllow && event.method === "GET" && event.type !== "main_frame") {
      buttons.push(button("allow", "Allow in this tab", () => confirmAllow(event), true));
    }
    tabControls.addButton(buttons, state, event);
    if (buttons.length) actions(...buttons);
    if (event.outcome === "unconfirmed") {
      pending = event;
      checkOutcome().catch(fail);
    }
  }

  async function checkOutcome() {
    const selected = pending;
    const current = ++sequence;
    const update = await summary.read();
    if (!update || !selected || current !== sequence || pending !== selected || update.pageId !== state.pageId) return;
    const latest = update.events.find(e => e.id === selected.id);
    if (!latest) return;
    state = update;
    pending = latest;
    PopupInsights.refreshDetail(selected, latest, detail);
  }

  function switchView(matches) {
    $("activity").hidden = matches;
    $("rules").hidden = !matches;
    $("matches").setAttribute("aria-pressed", String(matches));
    $("activityTab").setAttribute("aria-pressed", String(!matches));
  }

  // Chrome reports recent tab matches without an event ID. Never join by time.
  async function matches() {
    switchView(true);
    const panel = $("rules");
    const result = el("div");
    result.setAttribute("role", "status");
    result.textContent = "Checking recent matches…";
    panel.replaceChildren();
    paragraph(panel, "Recent matches in this tab", "The browser can include earlier pages. It does not link matches to individual requests. These counts stay outside the page receipt.");
    panel.append(result);
    try {
      const counts = await command("matches");
      result.replaceChildren();
      table(result, [["Standard rules", counts.standard], ["Strict rule", counts.strict],
        ["Tab exception", counts.allow], ["Tab blocks", counts.block || 0]]);
    } catch {
      result.textContent = "Match counts unavailable. Open the toolbar on a permitted site and try again later.";
    }
    if (result.isConnected) panel.append(button("checkAgain", "Check again", matches));
  }

  function render() {
    const { site, mode, events, instrumented, partial, dropped, access, grant } = state;
    const modeUnknown = state.modeWarning ?? state.ruleWarning;
    const sessionUnknown = state.sessionWarning ?? state.ruleWarning;
    $("site").textContent = site || "No website";
    $("site").title = site;
    $("site").classList.toggle("long", site.length > 13);
    $("mode").value = modeUnknown ? "" : mode;
    $("mode").disabled = updating;
    $("settings").disabled = false;
    const requests = events.filter(event => event.kind === "request");
    const failures = requests.filter(event => event.outcome === "failed").length;
    const signals = events.reduce((sum, event) => event.kind === "canvas" ? sum + event.count : sum, 0);
    $("counts").textContent = requests.length + (requests.length === 1 ? " request" : " requests") +
      "   ·   " + failures + " failed   ·   " + signals + (signals === 1 ? " signal" : " signals");
    const warnings = [];
    if (modeUnknown) warnings.push("Could not check the mode for all sites.");
    if (sessionUnknown) warnings.push("Could not check tab protections.");
    if (state.storageWarning) warnings.push("Storage unavailable. Some activity may be missing.");
    if (!modeUnknown && mode === "strict") warnings.push("Strict applies to all sites and can interrupt sign-in, payments or video.");
    if (site && !instrumented) warnings.push("Page signals unavailable. Reload the site if permitted.");
    if (site && partial) warnings.push("Partial page history.");
    if (dropped) warnings.push(dropped + " older entries omitted.");
    $("notice").textContent = warnings.join(" ");
    $("notice").classList.toggle("warning", Boolean(state.ruleWarning || state.storageWarning));
    $("notice").hidden = !warnings.length;
    $("accessPanel").hidden = access;
    summary.home(state);
    map.render(state);
    tabControls.render(state);
    $("grant").hidden = !grant || sessionUnknown;
    if (grant) $("grantMessage").textContent = "GET " + resource(grant.type) + " requests to " + grant.host +
      " on " + grant.site + " and its subdomains, including revisits.";
    const list = $("activity");
    const focus = list.contains(document.activeElement) && document.activeElement.dataset.id;
    const top = list.scrollTop, height = list.scrollHeight;
    PopupInsights.timeline(list, state, activity);
    if (!events.length) {
      paragraph(list, site ? "No activity recorded yet" : "Open a website in this browser", site
        ? "Interact with this page or reload it to see new requests."
        : "Activity is available on permitted HTTP and HTTPS pages. The browser restricts some websites and internal pages.").className = "empty";
    }
    if (top > 0) list.scrollTop = top + list.scrollHeight - height;
    if (focus) list.querySelector('[data-id="' + focus + '"]')?.focus({ preventScroll: true });
    $("inspect").disabled = $("export").disabled = !events.length;
    $("clear").disabled = !site || (!events.length && !grant);
    $("matches").disabled = !site;
    if (!site) switchView(false);
  }

  async function refresh({returnHome = false} = {}) {
    const current = ++sequence;
    const next = await command("state");
    if (current !== sequence || $("back").hidden || ($("home").hidden && !returnHome)) return false;
    if (returnHome) {
      $("sub").hidden = true;
      $("home").hidden = false;
    }
    state = next;
    render();
    return true;
  }

  function references(record) {
    for (const [id, label] of [["fingerprint", "Signing key fingerprint"], ["checkpoint", "Snapshot checkpoint"]]) {
      const group = el("div");
      const value = el("code", record[id]);
      value.id = id;
      group.append(el("h3", label), value);
      content.append(group);
    }
  }

  function settings() {
    show("Settings and privacy");
    paragraph(content, "Protection on all sites", "Standard blocks covered third-party requests to seven listed domains and their subdomains. Strict blocks covered third-party HTTP and HTTPS resources. Top-level visits remain open. Changing modes removes every tab exception. Tab blocks take priority and remain until removed or the tab closes.");
    paragraph(content, "Private by default", "Activity stays in memory for this page, up to 200 entries in each of 48 tabs. The extension sends no history to Technification. The signing key stays on this device.");
    paragraph(content, "What gets recorded", PopupInsights.privacy);
    PopupInsights.privacyTools(content, button, paragraph);
    paragraph(content, "Coverage", "Permissions, caching and other extensions can affect what appears. Pages can imitate or suppress signals. The timeline excludes request contents.");
    paragraph(content, "Verify a receipt", "Choose a saved JSON file to check it locally. Compare the fingerprint or checkpoint with a separate copy.");
    const file = el("input");
    file.type = "file";
    file.id = "verify";
    file.accept = ".json,application/json";
    file.setAttribute("aria-label", "Choose a receipt to verify");
    file.onchange = async () => {
      const item = file.files[0];
      if (!item) return;
      try {
        if (item.size > 2_000_000) throw new Error();
        const record = JSON.parse(await item.text());
        await Receipts.verify(record);
        if (!file.isConnected) return;
        show("Valid receipt signature");
        paragraph(content, "", "This snapshot is internally consistent. Compare the values below with your own copy. The signature cannot establish who created it or what a server received.");
        references(record);
        actions(button("inspectSaved", "Inspect saved receipt", () => RequestInspector.open(record), true));
      } catch {
        if (!file.isConnected) return;
        show("Verification failed");
        paragraph(content, "", "The file is invalid, too large or changed after signing. Choose an original Transparency Engine JSON receipt.");
      }
    };
    content.append(file);
  }

  function download(record) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const link = el("a");
    link.href = url;
    link.download = "transparency-" + record.issuedAt.replace(/[:.]/g, "-") + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function review() {
    show("Export receipt");
    const waiting = paragraph(content, "", "Signing this page’s activity on your device…");
    const record = await command("receipt");
    if (!waiting.isConnected) return;
    waiting.remove();
    const snap = record.snapshot;
    paragraph(content, snap.site + " · " + snap.events.length + (snap.events.length === 1 ? " entry" : " entries"),
      PopupInsights.privacy + " Anyone with this file can read it and link receipts signed by this key.");
    const gaps = RequestInspector.coverage(snap);
    if (gaps.length) paragraph(content, "Coverage", gaps.join(" "));
    const details = el("details");
    details.append(el("summary", "Preview the signed data"), el("pre", JSON.stringify(snap, null, 2)));
    content.append(details);
    paragraph(content, "Keep these values separately", "The signature covers the snapshot at export. It cannot establish complete capture or what a server retained.");
    references(record);
    actions(button("save", "Save JSON", () => download(record), true), button("print", "Print / PDF", () => RequestInspector.open(record, false, "receipt")),
      button("inspectExport", "Inspect", () => RequestInspector.open(record)));
  }

  function goBack() {
    if (!$("back").hidden && !summary.back()) back().catch(fail);
  }
  $("back").onclick = goBack;
  $("activityTab").onclick = () => switchView(false);
  $("matches").onclick = () => matches().catch(fail);
  $("settings").onclick = settings;
  const unknown = el("option", "Unknown");
  unknown.value = "";
  unknown.disabled = unknown.hidden = true;
  $("mode").append(unknown);
  $("mode").onchange = event => {
    const mode = event.target.value;
    event.target.value = (state.modeWarning ?? state.ruleWarning) ? "" : state.mode;
    if (mode !== event.target.value) tabControls.confirmMode(mode);
  };
  $("access").onclick = () => chrome.permissions.request({ origins: ["http://*/*", "https://*/*"] }).then(refresh).catch(fail);
  PopupInsights.bindInspect(command, fail);
  $("export").onclick = () => review().catch(fail);
  $("clear").onclick = () => {
    show("Clear this timeline?");
    paragraph(content, state.site, "This stops any live trace and removes the page’s activity and revokes this tab’s exception. Tab blocks and exported files stay unchanged.");
    actions(button("confirmClear", "Clear activity", () => PopupInsights.clearActivity(tabId, () => change("clear")), true), button("cancel", "Cancel", back));
  };
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !$("sub").hidden) goBack();
  });

  function updated() {
    if ($("back").hidden) return;
    if (pending) checkOutcome().catch(fail);
    else if (!$("home").hidden) refresh().catch(fail);
    else {
      summary.check();
      tabControls.refreshProtections().catch(fail);
      tabControls.checkPicker().catch(fail);
    }
  }

  async function start() {
    const target = new URLSearchParams(location.search).get("tabId");
    if (target !== null) document.body.classList.add("standalone");
    tabId = target === null ? (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id : Number(target);
    map.bindTab(tabId, target === null);
    PopupInsights.bindTrace(tabId, fail);
    PopupInsights.watchTab(tabId, updated, () => { map.close(); summary.tabClosed(); });
    chrome.storage.session.onChanged.addListener(changes => {
      if (changes["page:" + tabId] || changes.controls) updated();
    });
    await refresh();
  }
  start().catch(fail);
})();
