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
      stylesheet: "style sheet", imageset: "image", csp_report: "security report"
    })[type] || type.replaceAll("_", " ");
  }

  function titleFor(event, service) {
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

  function observation(event, decision, observed, limit) {
    observed.replaceChildren();
    observed.append(node("strong", event.method + " " + resource(event.type)),
      node("span", RequestInspector.outcome(event)));
    const stages = RequestEvidence.stages(event);
    if (stages.length) observed.append(node("span", stages.join(" → "), "insight-stages"));

    let caution;
    if (decision && event.action === "block") {
      caution = event.outcome === "cancelled" ? "Firefox reported cancellation after the block decision. Delivery is unknown." :
        "Firefox could not confirm the requested block.";
    } else if (event.outcome === "failed" && !event.responseStage) {
      caution = "The cause is unknown. Even a failed request may have reached the server.";
    } else caution = RequestEvidence.delivery(event);
    limit.textContent = caution || "";
    limit.hidden = !caution;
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
      observation(latest, decision, document.querySelector("#content .insight-facts"),
        document.querySelector("#content .insight-limit"));
    }
  }

  function detail(event, state, show, decision) {
    const service = RequestInspector.describe(event);
    const company = RequestInspector.company(event.host);
    const content = document.getElementById("content");
    const frequency = state.events.filter(e => e.kind === "request" && e.host === event.host).length;
    const chain = RequestInspector.chain(event, state.events);
    show(titleFor(event, service));
    const heading = node("div", "", "insight-header");
    heading.append(node("strong", event.host, "insight-host"),
      node("span", service.area + " · " + service.basis, "insight-basis"));
    const observed = node("div", "", "insight-facts");
    observed.setAttribute("aria-live", "polite");
    const limit = node("p", "", "insight-limit");
    content.append(heading, observed, node("p", service.note, "insight-note"), limit);
    observation(event, decision, observed, limit);

    const possible = node("div", "", "insight-possible");
    possible.append(node("h3", "What it could reveal"), node("p", service.possible),
      node("p", "Missing stages are inconclusive. Request contents and what a service received or kept are unknown.", "insight-limit"));
    content.append(possible);

    const facts = node("dl", "", "insight-details");
    const field = (label, value) => facts.append(node("dt", label), node("dd", value));
    field("Activity ID", String(event.id));
    field("Page", state.site);
    field("Company", company ? company.name + " · Host association only" : "No reviewed match");
    if (company) {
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
    if (service.source) field("Reference", service.source);
    content.append(facts);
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

  function tabControls({command, show, button, actions, back, change, detail, fail, subdomains}) {
    const content = document.getElementById("content");
    const list = document.getElementById("tabBlocks");
    const visiting = site => site + (subdomains ? " and its subdomains" : "");
    const pattern = e => e.method + " · " + resource(e.type) + " · " + e.host;
    const limits = "All HTTP and HTTPS paths and ports on this exact host. Applies on return visits until you remove it, close this tab or end the session.";
    function showBlocks(state) {
      show("Tab blocks");
      content.append(node("p", "These rules take priority over exceptions and stay in place when you clear activity or change modes. Removing a block restores the remaining rules" +
        (subdomains ? "." : ", including saved allowances.")));
      state.blocks.forEach((block, i) => {
        const item = node("div", "", "tab-rule");
        const remove = button("removeBlock-" + i, "Remove", () => change("removeBlock", {block}));
        remove.setAttribute("aria-label", "Remove block for " + pattern(block) + " on " + visiting(block.site));
        item.append(node("h3", pattern(block)), node("p", "While visiting " + visiting(block.site)), remove);
        content.append(item);
      });
    }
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
        controls.push(button("manageLive", "Manage tab blocks", () => showBlocks(state)));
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
      list.hidden = !state.blocks.length;
      if (!panel.hidden && list.parentElement !== heading) heading.insertBefore(list, get("undoBlock"));
      if (panel.hidden && list.parentElement === heading) panel.after(list);
      const count = state.blocks.length;
      const label = panel.hidden ? "Tab blocks (" + count + ") · Manage" : "Manage (" + count + ")";
      if (list.textContent !== label) list.textContent = label;
      list.setAttribute("aria-label", "Manage tab blocks (" + count + ")");
      list.onclick = () => showBlocks(state);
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
    function addButton(buttons, state, event) {
      if (state.blocks.some(b => Policy.matchesBlock(b, state.site, event, subdomains))) {
        buttons.push(button("manageBlocks", "Manage tab blocks", () => showBlocks(state)));
        return true;
      }
      if (event.canBlock) buttons.push(button("blockMatch", "Block in this tab", () => confirm(state, event)));
      return false;
    }
    return {render, addButton, confirmMode, checkPicker};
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
  function privacyTools(content, button, paragraph) {
    paragraph(content, "Local history", "Only snapshots you choose to save in Inspect go into local history. Anyone using this browser profile can read them. Open history to review or delete them.");
    content.append(button("openHistory", "Open local history ↗", () =>
      extension.tabs.create({ url: extension.runtime.getURL("inspector.html#history") })));
    paragraph(content, "Trace tools", "Optional traces stay in memory and clear when stopped. Check query values locally for possible email addresses or a generated test address. Alias checks save sites, keyed matches and optional notes in this profile. These tools stay out of receipts.");
  }

  function traceMessage(tabId, type) {
    return extension.tabs.sendMessage(tabId, { type }, { frameId: 0 }).catch(() => null);
  }
  async function stopTrace(tabId, requireReply = false) {
    const stopped = await traceMessage(tabId, "traceStop");
    if (requireReply && stopped !== true) throw new Error("Stop could not be confirmed. Choose Stop & erase in the trace tab.");
    const button = document.getElementById("trace");
    button.classList.remove("watching");
    button.textContent = "Trace ↗";
    button.title = "Open trace tools in a new tab";
  }
  async function clearActivity(tabId, clear) {
    // A disconnected page may not acknowledge the stop. Clear the independent
    // timeline anyway and leave the warning visible after returning home.
    const watching = document.getElementById("trace").classList.contains("watching");
    let warning;
    try { await stopTrace(tabId, watching); }
    catch (error) { warning = error; }
    await clear();
    if (warning) throw warning;
  }
  async function bindTrace(tabId, fail) {
    const button = document.getElementById("trace");
    const current = await traceMessage(tabId, "traceInfo");
    if (current?.active) {
      button.textContent = "Stop trace";
      button.classList.add("watching");
      button.title = "Stop watching this tab and erase its live trace";
    }
    button.disabled = false;
    button.onclick = async () => {
      button.disabled = true;
      try {
        if (button.classList.contains("watching")) return await stopTrace(tabId, true);
        const info = await traceMessage(tabId, "traceInfo");
        const target = info ? "#" + tabId + "." + info.key : "";
        await extension.tabs.create({url: extension.runtime.getURL("trace.html") + target});
      } catch (err) { fail(err); }
      finally { button.disabled = false; }
    };
  }

  const privacy = "Receipts can include initiating and destination hosts, times, preparation to send, response starts, outcomes and fixed endpoint labels. They exclude paths, queries, cookies, request bodies and browser request IDs.";
  globalThis.PopupInsights = Object.freeze({
    row, timeline, detail, refreshDetail, bindInspect, bindTrace, stopTrace, clearActivity, resource, privacy, privacyTools, tabControls, pickerCurrent, protectionCheck
  });
})();
