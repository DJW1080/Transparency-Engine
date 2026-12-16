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
          previous.status !== event.status || previous.fromCache !== event.fromCache) {
        const element = create(event);
        rendered.set(element, event);
        if (same) cursor.replaceWith(element);
        else list.insertBefore(element, cursor);
      }
      cursor = next;
    }
    while (list.childElementCount > state.events.length) list.lastElementChild.remove();
  }

  function detail(event, state, show, decision) {
    const service = RequestInspector.describe(event);
    const content = document.getElementById("content");
    const frequency = state.events.filter(e => e.kind === "request" && e.host === event.host).length;
    const chain = RequestInspector.chain(event, state.events);
    show(titleFor(event, service));
    const heading = node("div", "", "insight-header");
    heading.append(node("strong", event.host, "insight-host"),
      node("span", service.area + " · " + service.basis, "insight-basis"));
    const observed = node("div", "", "insight-facts");
    observed.append(node("strong", event.method + " " + resource(event.type)),
      node("span", RequestInspector.outcome(event)));
    content.append(heading, observed, node("p", service.note, "insight-note"));

    let caution;
    if (decision && event.action === "block") {
      caution = event.outcome === "cancelled" ? "Firefox reported cancellation after the block decision." :
        "Firefox could not confirm the requested block.";
    } else if (event.outcome === "failed") {
      caution = "A failure could come from a rule, another extension or the network. The cause is unknown.";
    } else if (event.outcome === "unconfirmed") {
      caution = "The outcome is still unknown. This request may be in progress.";
    } else if (event.outcome === "cached") {
      caution = "A cached response can use saved data without a new transfer.";
    }
    if (caution) content.append(node("p", caution, "insight-limit"));

    const possible = node("div", "", "insight-possible");
    possible.append(node("h3", "What it could reveal"), node("p", service.possible),
      node("p", "No request contents were recorded. What the server received or kept is unknown.", "insight-limit"));
    content.append(possible);

    const facts = node("dl", "", "insight-details");
    const field = (label, value) => facts.append(node("dt", label), node("dd", value));
    field("Page", state.site);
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
        await RequestInspector.open(await command("receipt"));
      } catch (error) { fail(error); }
      finally {
        button.removeAttribute("aria-busy");
        caption.textContent = label;
      }
    };
  }

  const extension = globalThis.browser ?? globalThis.chrome;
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

  const privacy = "Receipts can include initiating and destination hosts, times, outcomes and fixed labels for recognised endpoints. They exclude raw paths, queries, cookies, request bodies and browser request IDs.";
  globalThis.PopupInsights = Object.freeze({ row, timeline, detail, bindInspect, bindTrace, stopTrace, resource, privacy });
})();
