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
    if (!["email", "toDataURL", "toBlob", "getImageData", "getChannelData", "copyFromChannel",
      "fetch", "sendBeacon", "XMLHttpRequest.send"].includes(api)) return;
    session.port.postMessage({ type: "signal", api, script });
  }
  function connect(ticket) {
    const port = runtime.connect({ name: "watch:" + ticket });
    const session = active = {port, timer: setTimeout(stop, 4000), count: 0};
    port.onDisconnect.addListener(() => {
      void runtime.lastError;
      if (active === session) stop();
    });
    port.onMessage.addListener(msg => {
      if (active !== session || session.until || !["canvas","email","both","audio","canvas+audio",
          "email+audio","both+audio","network"].includes(msg?.watch)) return;
      clearTimeout(session.timer);
      session.until = Date.now() + 300000;
      session.timer = setTimeout(stop, 300000);
      if (msg.watch === "network") {
        port.postMessage({type:"started", partial:false});
        return;
      }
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
    } else if (msg?.type === "traceStop" && popup) {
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
