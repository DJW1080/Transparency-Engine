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
  const resource = type => ({
    main_frame: "page", sub_frame: "frame", xmlhttprequest: "fetch or XHR", stylesheet: "style sheet"
  })[type] || type.replaceAll("_", " ");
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

  function show(title) {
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
    pending = null;
    $("error").hidden = true;
    $("sub").hidden = true;
    $("home").hidden = false;
    content.replaceChildren();
    await refresh();
    const previous = lastFocus?.isConnected ? lastFocus :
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
      $("mode").disabled = $("revoke").disabled = false;
    }
    if ($("home").hidden) await back();
    else await refresh();
  }

  function activity(event) {
    const row = $("event").content.firstElementChild.cloneNode(true);
    const signal = event.kind === "canvas";
    const outcome = signal ? "canvas" : event.outcome;
    const title = signal ? "Canvas read" + (event.count > 1 ? " × " + event.count : "") : event.host;
    const subtitle = signal ? "Page signal · Purpose unknown" :
      (names[outcome] || "Unconfirmed") + " · " + event.method + " " + resource(event.type);
    row.dataset.host = event.host;
    row.dataset.id = event.id;
    row.dataset.outcome = outcome;
    row.querySelector("time").textContent = clock.format(new Date(event.time));
    row.querySelector(".mark use").setAttribute("href", "#" + (marks[outcome] || "wait"));
    row.querySelector(".event-title").textContent = title;
    row.querySelector(".event-subtitle").textContent = subtitle;
    row.title = title + " · " + subtitle;
    row.onclick = () => detail(event);
    return row;
  }

  function confirmAllow(event) {
    show("Allow in this tab?");
    table(content, [
      ["Destination", event.host], ["Request", "GET · " + resource(event.type)],
      ["While visiting", state.site + " and its subdomains"]
    ]);
    paragraph(content, "Repeat requests can pass", "This exception covers matching third-party requests to that exact destination over HTTP and HTTPS, across all paths and ports. It applies again if you revisit the site in this tab.");
    paragraph(content, "When it ends", "Revoke it here, clear the timeline, change mode, close this tab or end your browser session.");
    if (state.grant) paragraph(content, "Existing exception", "This replaces the tab exception for " + state.grant.host + ".");
    actions(button("confirmAllow", "Allow in this tab", () => change("allow", { eventId: event.id }), true),
      button("cancel", "Cancel", back));
  }

  function detail(event) {
    const at = new Date(event.time).toLocaleString("en-AU");
    if (event.kind === "canvas") {
      show("Canvas read");
      table(content, [["Source", "Page signal"], ["Frame host", event.host], ["Reported", at],
        ["Canvas API", event.api], ["Calls", String(event.count)]]);
      paragraph(content, "What this means", "A page reported reading a drawing. Image editors and fingerprinting scripts can both do this. The purpose here is unknown.");
      paragraph(content, "Limits", "Scripts can imitate or suppress this signal. No pixels were recorded. This cannot establish that an image was sent.");
      return;
    }
    show(event.host);
    const service = Policy.classify(event.host);
    table(content, [
      ["Site", state.site], ["Observed", at], ["Request", event.method + " · " + resource(event.type)],
      ["Outcome", (names[event.outcome] || "Unconfirmed") + (event.status ? " · HTTP " + event.status : "")],
      ["Mode at time", event.mode === "strict" ? "Strict" : "Standard"],
      ["Service", service ? service.owner + " · " + service.category + " (local list)" : "Unknown"]
    ]);
    const explanation = {
      failed: "Chrome reported a failure. A rule, another extension or a network problem could be responsible. The cause is unknown.",
      unconfirmed: "We have no confirmed outcome. This request may still be in progress.",
      cached: "Chrome reported a cached response. This alone cannot establish whether the destination received a new request.",
      redirected: "Chrome reported a redirect. Each later request has its own outcome."
    };
    paragraph(content, "What this means", explanation[event.outcome] || "Chrome completed this request. This cannot establish what a server received or kept.");
    if (event.canAllow && event.method === "GET" && event.type !== "main_frame") {
      actions(button("allow", "Allow in this tab", () => confirmAllow(event), true));
    }
    if (event.outcome === "unconfirmed") {
      pending = event;
      checkOutcome().catch(fail);
    }
  }

  async function checkOutcome() {
    const selected = pending;
    const latest = await command("state");
    if (!selected || pending !== selected || latest.pageId !== state.pageId) return;
    const event = latest.events.find(entry => entry.id === selected.id);
    if (event && event.outcome !== "unconfirmed") {
      state = latest;
      detail(event);
    }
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
    paragraph(panel, "Recent matches in this tab", "Chrome can include earlier pages. It does not link matches to individual requests. These counts stay outside the page receipt.");
    panel.append(result);
    try {
      const counts = await command("matches");
      result.replaceChildren();
      table(result, [["Standard rules", counts.standard], ["Strict rule", counts.strict], ["Tab exception", counts.allow]]);
    } catch {
      result.textContent = "Match counts unavailable. Open the toolbar on a permitted site and try again later.";
    }
    if (result.isConnected) panel.append(button("checkAgain", "Check again", matches));
  }

  function render() {
    const { site, mode, events, instrumented, partial, dropped, access, grant } = state;
    $("site").textContent = site || "No website";
    $("site").title = site;
    $("site").classList.toggle("long", site.length > 13);
    $("mode").value = mode;
    $("mode").disabled = $("revoke").disabled = updating;
    $("settings").disabled = false;
    const requests = events.filter(event => event.kind === "request");
    const failures = requests.filter(event => event.outcome === "failed").length;
    const signals = events.reduce((sum, event) => event.kind === "canvas" ? sum + event.count : sum, 0);
    $("counts").textContent = requests.length + (requests.length === 1 ? " request" : " requests") +
      "   ·   " + failures + " failed   ·   " + signals + (signals === 1 ? " signal" : " signals");
    const warnings = [];
    if (state.ruleWarning) warnings.push("Rule status uncertain. Check the settings before relying on protection.");
    if (state.storageWarning) warnings.push("Storage unavailable. Some activity may be missing.");
    if (mode === "strict") warnings.push("Strict applies to all sites and can interrupt sign-in, payments or video.");
    if (site && !instrumented) warnings.push("Page signals unavailable. Reload the site if permitted.");
    if (site && partial) warnings.push("Partial page history.");
    if (dropped) warnings.push(dropped + " older entries omitted.");
    $("notice").textContent = warnings.join(" ");
    $("notice").classList.toggle("warning", Boolean(state.ruleWarning || state.storageWarning));
    $("notice").hidden = !warnings.length;
    $("accessPanel").hidden = access;
    $("grant").hidden = !grant;
    if (grant) $("grantMessage").textContent = "GET " + resource(grant.type) + " requests to " + grant.host +
      " on " + grant.site + " and its subdomains, including revisits.";
    const list = $("activity");
    const focus = document.activeElement?.dataset.id;
    const top = list.scrollTop, height = list.scrollHeight;
    list.replaceChildren(...events.slice().reverse().map(activity));
    if (!events.length) {
      paragraph(list, site ? "No activity recorded yet" : "Open a website in Chrome", site
        ? "Interact with this page or reload it to see new requests."
        : "Activity is available on permitted HTTP and HTTPS pages. Chrome restricts some websites and internal pages.").className = "empty";
    }
    if (top > 0) list.scrollTop = top + list.scrollHeight - height;
    if (focus) list.querySelector('[data-id="' + focus + '"]')?.focus({ preventScroll: true });
    $("export").disabled = !events.length;
    $("clear").disabled = !site || (!events.length && !grant);
    $("matches").disabled = !site;
    if (!site) switchView(false);
  }

  async function refresh() {
    const current = ++sequence;
    const next = await command("state");
    if (current !== sequence || $("home").hidden) return;
    state = next;
    render();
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
    paragraph(content, "Protection on all sites", "Standard blocks covered third-party requests to seven listed domains and their subdomains. Strict blocks covered third-party HTTP and HTTPS resources. Top-level visits remain open. Changing modes removes every tab exception.");
    paragraph(content, "Private by default", "Activity stays in memory for this page, up to 200 entries in each of 48 tabs. The extension sends no history to Technification. The signing key stays on this device.");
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

  async function print(record) {
    const id = crypto.randomUUID();
    const key = "print:" + id;
    await chrome.storage.session.set({ [key]: record });
    try {
      await chrome.tabs.create({ url: chrome.runtime.getURL("receipt.html#" + id) });
    } catch (error) {
      await chrome.storage.session.remove(key);
      throw error;
    }
  }

  async function review() {
    show("Export receipt");
    const waiting = paragraph(content, "", "Signing this page’s activity on your device…");
    const record = await command("receipt");
    if (!waiting.isConnected) return;
    waiting.remove();
    const snap = record.snapshot;
    paragraph(content, snap.site + " · " + snap.events.length + (snap.events.length === 1 ? " entry" : " entries"), "The file includes hostnames, times and outcomes. It excludes paths, cookies and request bodies. Anyone with the file can read it and link receipts signed by this key.");
    const gaps = [];
    if (snap.partial || !snap.fullHostAccess) gaps.push("Partial coverage.");
    if (!snap.instrumented) gaps.push("Page signals unavailable.");
    if (snap.dropped) gaps.push(snap.dropped + " older entries omitted.");
    if (gaps.length) paragraph(content, "Coverage", gaps.join(" "));
    const details = el("details");
    details.append(el("summary", "Preview the signed data"), el("pre", JSON.stringify(snap, null, 2)));
    content.append(details);
    paragraph(content, "Keep these values separately", "The signature covers the snapshot at export. It cannot establish complete capture or what a server retained.");
    references(record);
    actions(button("save", "Save JSON", () => download(record), true), button("print", "Print / PDF", () => print(record)));
  }

  $("back").onclick = () => back().catch(fail);
  $("activityTab").onclick = () => switchView(false);
  $("matches").onclick = () => matches().catch(fail);
  $("settings").onclick = settings;
  $("mode").onchange = event => {
    const mode = event.target.value;
    event.target.value = state.mode;
    change("mode", { mode }).catch(fail);
  };
  $("access").onclick = () => chrome.permissions.request({ origins: ["http://*/*", "https://*/*"] }).then(refresh).catch(fail);
  $("revoke").onclick = () => change("revoke").catch(fail);
  $("export").onclick = () => review().catch(fail);
  $("clear").onclick = () => {
    show("Clear this timeline?");
    paragraph(content, state.site, "This removes the page’s activity and revokes this tab’s exception. Previously exported files stay unchanged.");
    actions(button("confirmClear", "Clear activity", () => change("clear"), true), button("cancel", "Cancel", back));
  };
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !$("sub").hidden) back().catch(fail);
  });

  async function start() {
    const target = new URLSearchParams(location.search).get("tabId");
    if (target !== null) document.body.classList.add("standalone");
    tabId = target === null ? (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id : Number(target);
    chrome.storage.session.onChanged.addListener(changes => {
      if (!changes["page:" + tabId] && !changes.controls) return;
      if (pending) checkOutcome().catch(fail);
      else if (!$("home").hidden) refresh().catch(fail);
    });
    await refresh();
  }
  start().catch(fail);
})();
