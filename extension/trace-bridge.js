// Top frame only. The page has no access to the extension's random document
// ticket, control messages or port. Events from MAIN are always untrusted.
(() => {
  "use strict";
  if (window !== window.top) return;
  const runtime = (globalThis.browser ?? chrome).runtime;
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2, "0")).join("");
  let key = token(), active, channel;
  document.addEventListener("te:channel", e => {
    if (typeof e.detail !== "string" || !/^te:[0-9a-f]{32}:$/.test(e.detail)) return;
    channel = e.detail;
    e.preventDefault();
  }, { once:true });
  document.dispatchEvent(new CustomEvent("te:attach"));
  const announce = detail => document.dispatchEvent(new CustomEvent(channel + "watch", { detail }));
  const selection = /^(?:(?:canvas|email|both)(?:\+audio)?(?:\+device)?(?:\+geometry)?|audio(?:\+device)?(?:\+geometry)?|device(?:\+geometry)?|geometry)$/;
  function allowedReports(mode) {
    const options = mode.split("+");
    const allowed = new Map();
    // The map value says whether this API may carry a script host hint.
    if (options.includes("email") || options.includes("both")) allowed.set("email", true);
    if (options.includes("canvas") || options.includes("both")) {
      for (const api of ["toDataURL", "toBlob", "getImageData"]) allowed.set(api, true);
    }
    if (options.includes("audio")) {
      for (const api of ["getChannelData", "copyFromChannel"]) allowed.set(api, true);
    }
    const hints = allowed.size > 0;
    for (const api of ["fetch", "sendBeacon", "XMLHttpRequest.send"]) allowed.set(api, hints);
    if (options.includes("device")) {
      for (const api of ["hardwareConcurrency", "deviceMemory"]) allowed.set(api, false);
    }
    if (options.includes("geometry")) {
      for (const api of ["getBoundingClientRect", "getClientRects"]) allowed.set(api, false);
    }
    return allowed;
  }
  function stop() {
    const session = active;
    if (!session) return;
    active = null;
    clearTimeout(session.timer);
    document.removeEventListener(channel + "trace", forward);
    announce("stop");
    session.port.disconnect();
  }
  function forward(event) {
    const session = active;
    if (!session || typeof event.detail !== "string" || event.detail.length > 280) return;
    if (Date.now() >= session.until) return stop();
    // Bound work from busy or hostile pages. A gap is visible to the user.
    if (++session.count > 1000) {
      document.removeEventListener(channel + "trace", forward);
      announce("stop");
      session.port.postMessage({ type: "limit" });
      return;
    }
    const [api, script, extra] = event.detail.split("|");
    if (extra !== undefined || typeof script !== "string" || !/^[a-z0-9._-]{0,253}$/.test(script)) return;
    if (!session.allowed.has(api) || (script && !session.allowed.get(api))) return;
    session.port.postMessage({ type: "signal", api, script });
  }
  function connect(ticket) {
    const port = runtime.connect({ name: "watch:" + ticket });
    const session = active = {ticket, port, timer: setTimeout(stop, 4000), count: 0};
    port.onDisconnect.addListener(() => {
      void runtime.lastError;
      if (active === session) stop();
    });
    port.onMessage.addListener(msg => {
      if (active !== session || session.until || typeof msg?.watch !== "string" ||
          (msg.watch !== "network" && !selection.test(msg.watch))) return;
      clearTimeout(session.timer);
      session.until = Date.now() + 300000;
      session.timer = setTimeout(stop, 300000);
      if (msg.watch === "network") {
        port.postMessage({type:"started", partial:false});
        return;
      }
      session.allowed = allowedReports(msg.watch);
      let ready = "";
      const check = event => { ready = event.detail === "ready" ? "ready" : "partial"; };
      document.addEventListener(channel + "ready", check, {once:true});
      announce(msg.watch);
      document.removeEventListener(channel + "ready", check);
      document.addEventListener(channel + "trace", forward);
      port.postMessage({type:"started", partial:ready !== "ready"});
    });
  }
  runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== runtime.id || !sender.url) return;
    const url = sender.url.split(/[?#]/)[0];
    const popup = url === runtime.getURL("popup.html");
    const trace = url === runtime.getURL("trace.html");
    if (!popup && !trace) return;
    if (msg?.type === "traceInfo") {
      reply({key, active: Boolean(active), site: location.hostname});
    } else if (msg?.type === "traceStop" && popup && msg.key === key) {
      stop();
      reply(true);
    } else if (msg?.type === "traceCancel" && trace && msg.key === key && active && msg.ticket === active.ticket) {
      // A late cancellation must never stop a newer watch on this page.
      stop();
      reply(true);
    } else if (msg?.type === "traceStart" && trace && channel && msg.key === key &&
               /^[0-9a-f-]{36}$/.test(msg.ticket) && !active) {
      connect(msg.ticket);
      reply(true);
    }
  });
  window.addEventListener("pagehide", () => { key = token(); stop(); }, true);
})();
