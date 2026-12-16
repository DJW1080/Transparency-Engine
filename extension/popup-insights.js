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
      caution = event.outcome === "cancelled" ? "Firefox reported cancellation after the block decision." :
        "Firefox could not confirm the requested block.";
    } else if (event.outcome === "failed" && !event.responseStage) {
      caution = "A failure could come from a rule, another extension or the network. The cause is unknown.";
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

  // Keep the scope, duration and limits visible before a decision. Chromium
  // topDomains includes subdomains. Firefox matches the exact top host.
  function tabControls({show, button, actions, back, change, subdomains}) {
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
    function render(state) {
      list.hidden = !state.blocks.length;
      list.textContent = "Tab blocks (" + state.blocks.length + ") · Manage";
      list.onclick = () => showBlocks(state);
    }
    function confirm(state, event) {
      show("Block matching requests?");
      const service = RequestInspector.describe(event);
      content.append(node("h3", pattern(event)), node("p", "While visiting " + visiting(state.site)),
        node("p", service.name + ". " + service.possible + " Actual contents unknown."),
        node("p", limits),
        node("p", "Blocks future matches, including repeats. This can break features. It cannot undo transfers or filter individual fields."),
        node("p", "Overrides other rules and removes matching temporary allowances."));
      actions(button("confirmBlockMatch", "Block in this tab", () => change("blockMatch", {eventId:event.id}), true),
        button("cancel", "Cancel", back));
    }
    function addButton(buttons, state, event) {
      if (state.blocks.some(b => Policy.matchesBlock(b, state.site, event, subdomains))) {
        buttons.push(button("manageBlocks", "Manage tab blocks", () => showBlocks(state)));
        return true;
      }
      if (event.canBlock) buttons.push(button("blockMatch", "Block in this tab", () => confirm(state, event)));
      return false;
    }
    return {render, addButton};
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
    row, timeline, detail, refreshDetail, bindInspect, bindTrace, stopTrace, clearActivity, resource, privacy, privacyTools, tabControls
  });
})();
