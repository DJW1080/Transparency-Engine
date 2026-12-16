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
    return e.api === "email" ? "Email field read" : "Canvas read · " + e.api;
  }
  function script(e) {
    return e.script ? "Possible script host · " + e.script : "Script host unavailable";
  }
  function showDetails(log) {
    const panel = $("details");
    const event = log.events.find(e => e.id === selected);
    panel.replaceChildren();
    if (!event) {
      panel.append(make("h3","Follow a request"),
        make("p","Select a browser request to inspect its destination and outcome, then review nearby page reports."));
      return;
    }
    const request = event.kind === "request";
    const label = make("div",(request ? "Browser observation" : "Page report") + " · " + clock.format(event.time));
    label.className = "label";
    panel.append(label, make("h3",name(event)));
    if (request) {
      const service = RequestInspector.describe(event);
      panel.append(make("b",RequestInspector.outcome(event)),make("p",RequestInspector.context(event)),
        make("b",service.name + " · " + service.basis), make("p",service.note));
      const path = RequestInspector.chain(event, log.events);
      if (path) panel.append(make("p","Redirect chain · " + path));
      panel.append(make("b","Request contents unknown"),
        make("p","An observed request cannot establish what reached the server or which value a script used."));
    } else {
      panel.append(make("b",script(event)),make("p",event.kind === "call" ?
        "A page script called this API. Its arguments and destination were not inspected." :
        "The page reported a read. The value was not recorded. It may have been used entirely on this page."),
        make("p","A script host comes from a reported call stack. A site can change or suppress this information."));
    }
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
  function render() {
    if (!watch) return;
    const { log, partial, limited } = watch;
    const alerts = [];
    if (partial) alerts.push("Some page hooks or document identifiers were unavailable.");
    if (limited) alerts.push("The 1,000 page report limit was reached. Further page reports are omitted.");
    if (log.dropped) alerts.push(log.dropped + " older entries were discarded.");
    $("gaps").hidden = !alerts.length;
    $("gaps").textContent = alerts.join(" ");
    $("counts").textContent = ["read","call","request"].map(kind => {
      const n = log.events.filter(e => e.kind === kind).length;
      return n + " " + kind + (n === 1 ? "" : "s");
    }).join(" · ");
    const visible = log.events.filter(e => $("filter").value === "all" || e.kind === $("filter").value);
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
        row.onclick = () => { selected = e.id; render(); };
      }
      row.setAttribute("aria-pressed",String(selected === e.id));
      const type = e.type === "xmlhttprequest" ? "fetch or XHR" : e.type;
      row.lastChild.textContent = e.kind === "request" ? RequestInspector.outcome(e) + " · " + type : script(e);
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
    prior.log?.clear();
    clearTimeout(timer);
    timer = selected = null;
    $("live").hidden = $("running").hidden = true;
    $("events").replaceChildren();
    $("details").replaceChildren();
    $("filter").value = "all";
    $("email").checked = false;
    $("canvas").checked = true;
    $("counts").textContent = $("gaps").textContent = "";
    $("label").textContent = "Watch off";
    $("message").textContent = message;
    $("more").hidden = false;
    $("options").hidden = false;
    $("site").textContent = "Trace my data";
    update();
    checkPage(message);
  }
  const ended = () => stop("The page disconnected or changed. This trace was erased.");
  function update() {
    $("start").disabled = Boolean(watch) || (!$("canvas").checked && !$("email").checked);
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
  async function start() {
    if (watch || $("start").disabled) return;
    const email = $("email").checked, canvas = $("canvas").checked;
    const session = watch = {cleanup: [], until:Date.now()+300000};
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
      const log = session.log = TraceLog.create({tabId, documentId, email, canvas, browser:browserName});
      listen(port.onDisconnect, ended);
      listen(port.onMessage, msg => {
        if (watch !== session) return;
        if (Date.now() >= session.until) return tick();
        if (msg.type === "started") {
          clearTimeout(timeout);
          session.partial = msg.partial || !documentId;
          $("label").textContent = "Watching · " + [canvas && "Canvas", email && "Email fields"].filter(Boolean).join(" + ");
          $("options").hidden = $("more").hidden = true;
          $("live").hidden = $("running").hidden = false;
          $("message").textContent = "Use the watched tab, then return here to explore the reports.";
          tick();
          render();
        } else if (msg.type === "limit") { session.limited = true; schedule(); }
        else if (msg.type === "signal" && log.signal(msg)) schedule();
      });
      try {
        const filter = {urls:["http://*/*","https://*/*"], tabId};
        for (const [event,phase] of [["onBeforeRequest","start"],["onCompleted","complete"],
          ["onBeforeRedirect","redirect"],["onErrorOccurred","error"]]) {
          listen(api.webRequest[event], d => {
            if (watch !== session || d.tabId !== tabId) return;
            if (Date.now() >= session.until) return tick();
            if (phase === "start" && d.type === "main_frame") return ended();
            if (log.network(d,phase)) schedule();
          }, filter);
        }
        listen(api.tabs.onRemoved, id => { if (id === tabId) ended(); });
        listen(api.tabs.onUpdated, (id,change) => { if (id === tabId && change.url) ended(); });
        listen(api.permissions.onRemoved, ended);
        const interval = setInterval(tick, 1000);
        session.cleanup.push(() => clearInterval(interval));
        port.postMessage({watch: email ? (canvas ? "both" : "email") : "canvas"});
      } catch { fail(); }
    });
    try {
      const accepted = await api.tabs.sendMessage(tabId, {type:"traceStart",ticket,key}, {frameId:0});
      if (!accepted && watch === session) fail();
    } catch { if (watch === session) fail(); }
  }

  $("canvas").onchange = $("email").onchange = update;
  $("start").onclick = start;
  $("stop").onclick = () => stop("Stopped and erased this trace.");
  $("clear").onclick = () => { watch?.log?.clear(); selected = null; render(); };
  $("filter").onchange = () => { selected = null; render(); };
  $("return").onclick = () => api.tabs.update(tabId,{active:true}).catch(ended);
  window.addEventListener("pagehide", ended);
  document.addEventListener("visibilitychange", () => {
    if (watch && Date.now() >= watch.until) stop("Five minutes elapsed. The live trace was erased.");
  });
  checkPage();
})();
