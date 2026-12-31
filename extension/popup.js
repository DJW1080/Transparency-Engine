(() => {
  "use strict";
  // Give Firefox the popup's intrinsic width before its first size negotiation.
  if (browser.extension?.getViews({ type: "popup" }).includes(window)) document.body.classList.add("toolbar");
  const $ = id => document.getElementById(id);
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const reason = { default: "Default policy", site: "Site rule", once: "One-time exception",
    tracker: "Tracker list", strict: "Strict mode", tab: "Tab block" };
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const content = $("content");
  let tabId, state, sequence = 0, lastFocus, expiry, refreshTrace;
  const command = (type, data) => browser.runtime.sendMessage({
    type, tabId, site: state?.site, pageId: state?.pageId, ...data
  });

  const tabControls = PopupInsights.tabControls({command, refresh, show, button, actions, back, change, detail, fail, subdomains:false});

  const map = LiveMap.create({detail, tabControls, fail});

  function fail(error) {
    $("error").textContent = error?.message || "Unable to complete this action. Reopen the extension.";
    $("error").hidden = false;
  }

  function button(id, label, handler, primary = false) {
    const b = el("button", label);
    b.id = id;
    if (primary) b.className = "primary";
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { await handler(); } catch (err) { fail(err); }
      finally { b.disabled = false; }
    });
    return b;
  }

  function actions(...buttons) {
    const group = el("div");
    group.className = "actions";
    group.append(...buttons);
    content.append(group);
  }

  function paragraph(node, title, text) {
    const section = el("div");
    if (title) section.append(el("h3", title));
    section.append(el("p", text));
    node.append(section);
    return section;
  }

  function table(rows) {
    const list = el("dl");
    for (const [key, value] of rows) list.append(el("dt", key), el("dd", value));
    content.append(list);
  }

  const summary = PopupInsights.pageReview({
    command, show, detail, fail, getState:() => state, setState:latest => { state = latest; }
  });
  function show(title, reviewing = false) {
    sequence++;
    map.pause();
    if (reviewing) summary.cancelLive();
    else summary.close();
    tabControls.closeProtections();
    clearTimeout(expiry);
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
    await command(type, data);
    return back();
  }

  function label(e) {
    const suffix = e.reason === "default" ? e.thirdParty ? "Third party" : "This site" : reason[e.reason];
    if (e.kind === "canvas") return "Page signal · Purpose unknown";
    if (e.action === "block") return e.outcome === "cancelled" ? "Blocked · " + suffix : "Block unconfirmed";
    return "Allowed · " + suffix;
  }

  function activity(e) {
    const row = $("event").content.firstElementChild.cloneNode(true);
    const signal = e.kind === "canvas";
    row.dataset.host = e.host;
    row.dataset.id = e.id;
    row.querySelector("time").textContent = clock.format(new Date(e.time));
    PopupInsights.row(row, e, label(e));
    if (signal) row.classList.add("signal");
    if (e.outcome === "cancelled") {
      row.classList.add("blocked");
      row.querySelector(".mark svg").removeAttribute("hidden");
    }
    row.onclick = () => {
      const current = state.events.find(item => item.id === e.id);
      if (current) detail(current);
    };
    return row;
  }

  function detail(e) {
    if (e.kind === "canvas") {
      show("Canvas read", true);
      summary.watchDetail(e);
      const at = new Date(e.time).toLocaleString("en-AU");
      table([["Source", "Page signal"], ["Frame host", e.host], ["Reported", at],
        ["Canvas API", e.api], ["Calls", String(e.count)]]);
      paragraph(content, "What this means", "A page reported calling an image-reading function. Image editors and fingerprinting scripts can both use it. The purpose is unknown.");
      paragraph(content, "Limits", "Page scripts can imitate or suppress these signals. No pixels were recorded. This does not establish that an image was sent.");
      return;
    }
    const decision = (e.action === "block" ? "Block" : "Allow") + " · " + reason[e.reason];
    PopupInsights.detail(e, state, title => show(title, true), decision);
    summary.watchDetail(e, true);
    if (e.type === "main_frame") {
      paragraph(content, "", "Top-level page visits stay accessible. Site rules apply to resources the page requests.");
      return;
    }
    const saved = state.rules.find(r => r.host === e.host);
    paragraph(content, "Future requests on " + state.site, "Block here and Always allow here apply across tabs to all resource types and methods on this destination, even after a restart. Tab blocks take priority. Blocking may break features.");
    const buttons = [];
    const blocked = tabControls.addButton(buttons, state, e);
    if (!blocked && e.outcome === "cancelled" && e.method === "GET") {
      buttons.unshift(button("once", "Allow once", () => change("once", { eventId: e.id }), true));
      paragraph(content, "", "Allow once covers the next matching GET of this type in this tab for 60 seconds. Retry without reloading.");
    }
    for (const [rule, title] of [["block", "Block here"], ["allow", "Always allow here"]]) {
      if (saved?.rule !== rule && !(blocked && rule === "allow")) buttons.push(button(rule, title,
        () => change("rule", { host: e.host, rule })));
    }
    if (saved) buttons.push(button("resetRule", "Remove rule", () => change("rule", { host: e.host, rule: null })));
    actions(...buttons);
    content.lastElementChild.classList.add("decision");
  }

  let renderedRules;
  function rulesView() {
    const node = $("rules");
    const signature = JSON.stringify([state.site, state.rules.map(r => [r.host, r.rule])]);
    if (renderedRules === signature) return;
    renderedRules = signature;
    const focused = node.contains(document.activeElement) && document.activeElement;
    const previousIndex = focused ? [...node.children].indexOf(focused.parentNode) : -1;
    node.replaceChildren();
    if (!state.rules.length) {
      paragraph(node, "No saved rules here", "Open a request in Activity to block or allow its destination on this site.").className = "empty";
      if (focused) $("rulesTab").focus({preventScroll:true});
      return;
    }
    for (const [i, entry] of state.rules.entries()) {
      const row = el("div");
      row.className = "rule";
      paragraph(row, entry.host, entry.rule === "block" ? "Block on this site" : "Allow on this site");
      const remove = el("button", "Remove");
      remove.id = "remove-" + i;
      remove.dataset.host = entry.host;
      remove.onclick = async () => {
        // A disabled button would drop keyboard focus before reconciliation.
        if (remove.hasAttribute("aria-disabled")) return;
        remove.setAttribute("aria-disabled", "true");
        try {
          await command("rule", { host: entry.host, rule: null });
          await refresh();
        } catch (err) { fail(err); }
        finally { remove.removeAttribute("aria-disabled"); }
      };
      row.append(remove);
      node.append(row);
    }
    if (focused) {
      const same = state.rules.findIndex(r => r.host === focused.dataset.host);
      const index = same >= 0 ? same : Math.min(previousIndex, state.rules.length - 1);
      ($("remove-" + index) || $("rulesTab")).focus({preventScroll:true});
    }
  }

  function render() {
    const { site, mode, events, instrumented, partial, dropped, access, grant } = state;
    $("site").textContent = site || "No website";
    $("site").title = site;
    $("site").classList.toggle("long", site.length > 13);
    $("mode").value = mode;
    const blocks = events.filter(e => e.outcome === "cancelled").length;
    const allows = events.filter(e => e.action === "allow").length;
    const signals = events.filter(e => e.kind === "canvas").reduce((n,e) => n + e.count, 0);
    const uncertain = events.length - blocks - allows - events.filter(e => e.kind === "canvas").length;
    $("counts").textContent = blocks + " blocked   ·   " + allows + " allowed   ·   " + signals +
      (signals === 1 ? " signal" : " signals") + (uncertain ? "   ·   " + uncertain + " unconfirmed" : "");
    const warnings = [];
    if (mode === "strict") warnings.push("Strict blocks third-party resources on all sites unless allowed. Some pages may break.");
    if (site && !instrumented) warnings.push("Page signals unavailable. Reload the website if permitted.");
    else if (site && partial) warnings.push("Showing activity since observation began or was cleared.");
    if (dropped) warnings.push(dropped + " older entries omitted.");
    if (state.settingsWarning) warnings.push("Saved settings unavailable. Temporary Strict protection applies without saved site rules.");
    if (state.blocksWarning) warnings.push("Saved tab blocks unavailable. Protection may be incomplete.");
    if (state.storageWarning) warnings.push("Session storage unavailable. Some history may be missing.");
    $("notice").textContent = warnings.join(" ");
    $("notice").hidden = !warnings.length;
    $("accessPanel").hidden = access;
    summary.home(state);
    map.render(state);
    tabControls.render(state);
    clearTimeout(expiry);
    $("grant").hidden = !grant;
    if (grant) {
      $("grantMessage").textContent = "Next " + grant.type + " GET to " + grant.host + " allowed until " + clock.format(new Date(grant.expires)) + ".";
      expiry = setTimeout(() => refresh().catch(fail), Math.max(100, grant.expires - Date.now() + 50));
    }
    const list = $("activity");
    const focused = list.contains(document.activeElement) && document.activeElement.dataset.id;
    const top = list.scrollTop;
    const previousHeight = list.scrollHeight;
    PopupInsights.timeline(list, state, activity);
    if (!events.length) {
      paragraph(list, site ? "No activity recorded yet" : "Open a website in Firefox", site
        ? "Interact with this page or reload it to see new requests."
        : "This extension runs on permitted HTTP and HTTPS pages. Firefox protects internal pages and some websites.").className = "empty";
    }
    if (top > 0) list.scrollTop = top + list.scrollHeight - previousHeight;
    if (focused) list.querySelector('[data-id="' + focused + '"]')?.focus({ preventScroll: true });
    $("inspect").disabled = $("export").disabled = !events.length;
    $("clear").disabled = !site || (!events.length && !state.interactions?.length && !grant);
    $("rulesTab").disabled = !site;
    if (!site || !$("rules").hidden) switchTab(Boolean(site));
  }

  function switchTab(rules) {
    $("rules").hidden = !rules;
    $("activity").hidden = rules;
    $("rulesTab").setAttribute("aria-pressed", String(rules));
    $("activityTab").setAttribute("aria-pressed", String(!rules));
    if (rules) rulesView();
  }

  async function refresh({returnHome = false} = {}) {
    const current = ++sequence;
    const result = await command("state");
    if (current !== sequence || $("back").hidden || ($("home").hidden && !returnHome)) return false;
    if (returnHome) {
      $("sub").hidden = true;
      $("home").hidden = false;
    }
    if (!state) $("mode").disabled = false;
    state = result;
    render();
    return true;
  }

  function settings() {
    show("Settings and privacy");
    PopupInsights.automaticSettings(content, state.investigation, button, paragraph, command, back);
    paragraph(content, "Protection on all sites", "Standard blocks listed third-party trackers. Strict blocks all covered third-party resources. Site rules override both modes. The selector on the main screen changes the default for all sites.");
    paragraph(content, "Saved rules", state.ruleCount + " saved across all websites. Rules remain on this device until removed. Top-level visits are never blocked. Separate tab blocks take priority until removed or the tab closes.");
    if (state.ruleCount) actions(button("resetAll", "Remove all site rules", () => {
      show("Remove all site rules?");
      paragraph(content, "", "This removes saved blocks and allowances for every website. Your protection mode and temporary tab blocks stay the same.");
      actions(button("confirmReset", "Remove all rules", () => change("resetAll"), true), button("cancel", "Cancel", back));
    }));
    paragraph(content, "Private by default", "By default, activity stays in memory for this page, up to 200 entries. New pages and closed tabs discard it. The extension sends no history to Technification. Exports can contain sensitive hostnames.");
    paragraph(content, "What gets recorded", PopupInsights.privacy);
    PopupInsights.privacyTools(content, button, paragraph);
    paragraph(content, "Coverage", "Firefox limits access on some pages. Permissions, caching and other extensions can affect what appears. Canvas signals can be imitated or missed. Request contents are excluded.");
    paragraph(content, "Verify a receipt", "Check a saved JSON file locally. Compare the key fingerprint or checkpoint with a copy saved separately.");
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
        paragraph(content, "", "The signed snapshot is internally consistent. Check the values below against your own copy. This does not establish who created it or what a server received.");
        hashes(record);
        actions(button("inspectSaved", "Inspect saved receipt", () => RequestInspector.open(record), true));
      } catch {
        if (!file.isConnected) return;
        show("Verification failed");
        paragraph(content, "", "This file is invalid, too large or changed after signing. Choose an original Transparency Engine JSON receipt.");
      }
    };
    content.append(file);
  }

  function hashes(receipt) {
    for (const [id, title] of [["fingerprint", "Signing key fingerprint"], ["checkpoint", "Snapshot checkpoint"]]) {
      const box = el("div");
      const code = el("code", receipt[id]);
      code.id = id;
      box.append(el("h3", title), code);
      content.append(box);
    }
  }

  async function review() {
    show("Export receipt");
    const waiting = paragraph(content, "", "Signing a copy of this page’s activity on your device…");
    const receipt = await command("receipt");
    if (!waiting.isConnected) return;
    waiting.remove();
    const snap = receipt.snapshot;
    paragraph(content, snap.site + " · " + snap.events.length + (snap.events.length === 1 ? " entry" : " entries"),
      PopupInsights.privacy + " Anyone with this file can read it and link receipts signed by this key.");
    const gaps = RequestInspector.coverage(snap);
    if (gaps.length) paragraph(content, "Coverage", gaps.join(" "));
    const details = el("details");
    details.append(el("summary", "Preview the signed data"));
    const pre = el("pre", JSON.stringify(snap, null, 2));
    details.append(pre);
    content.append(details);
    actions(button("save", "Save JSON", () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }));
      const link = el("a");
      link.href = url;
      link.download = "transparency-" + receipt.issuedAt.replace(/[:.]/g, "-") + ".json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }, true), button("print", "Print / PDF", () => RequestInspector.open(receipt, false, "receipt")),
      button("inspectExport", "Inspect", () => RequestInspector.open(receipt)), button("cancel", "Cancel", back));
    paragraph(content, "Keep a separate copy of these values", "Check the file later in Settings. The signature covers this snapshot at export time. It cannot prove that capture was complete.");
    hashes(receipt);
  }

  function goBack() {
    if (!$("back").hidden && !summary.back()) back().catch(fail);
  }
  $("back").onclick = goBack;
  $("activityTab").onclick = () => switchTab(false);
  $("rulesTab").onclick = () => switchTab(true);
  $("settings").onclick = () => state && settings();
  $("mode").disabled = true;
  $("mode").onchange = event => {
    const mode = event.target.value;
    event.target.value = state.mode;
    if (mode !== state.mode) tabControls.confirmMode(mode);
  };
  $("access").onclick = () => browser.permissions.request({ origins: ["http://*/*", "https://*/*"] }).then(refresh).catch(fail);
  PopupInsights.bindInspect(command, fail);
  $("export").onclick = () => review().catch(fail);
  $("clear").onclick = () => {
    show("Clear this timeline?");
    const watch = PopupInsights.traceInfo(tabId);
    const confirm = summary.guardClear();
    paragraph(content, state.site, "This stops any live trace and removes the current page’s activity and any one-time allowance. Tab blocks, saved site rules and exported files stay unchanged.");
    actions(button("confirmClear", "Clear activity", () => confirm(scope =>
      PopupInsights.clearActivity(tabId, () => change("clear", scope), watch)), true),
      button("cancel", "Cancel", back));
  };
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("sub").hidden) goBack();
  });
  function updated() {
    if ($("back").hidden) return;
    refreshTrace?.();
    if (!$("home").hidden) refresh().catch(fail);
    else {
      summary.check();
      tabControls.refreshProtections().catch(fail);
      tabControls.checkPicker().catch(fail);
    }
  }

  async function start() {
    const target = new URLSearchParams(location.search).get("tabId");
    if (target !== null || !document.body.classList.contains("toolbar")) document.body.classList.add("standalone");
    tabId = target === null ? (await browser.tabs.query({ active: true, currentWindow: true }))[0].id : Number(target);
    map.bindTab(tabId, target === null);
    refreshTrace = PopupInsights.bindTrace(tabId, fail);
    PopupInsights.watchTab(tabId, updated, () => {
      refreshTrace?.close();
      map.close();
      summary.tabClosed();
    });
    browser.storage.onChanged.addListener((data, area) => {
      if (area === "local" || data["page:" + tabId] || data["blocks:" + tabId]) updated();
    });
    browser.runtime.onMessage.addListener((message, sender) => {
      if (sender.id === browser.runtime.id && ["protectionsChanged", "activityChanged"].includes(message?.type)) updated();
    });
    await refresh();
  }
  start().catch(fail);
})();
