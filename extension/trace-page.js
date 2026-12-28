// Untrusted MAIN world. A page can imitate or suppress these signals.
// The isolated bridge only listens during a user-initiated watch. Never
// inspect arguments, return values, field names, keystrokes or pixels.
(() => {
  "use strict";
  if (window !== window.top) return;
  const notify = document.dispatchEvent.bind(document);
  const EventType = CustomEvent, Stack = Error, parseURL = URL;
  const { getOwnPropertyDescriptor: descriptor, defineProperty: define } = Object;
  const apply = Reflect.apply, now = Date.now;
  const typeOf = descriptor(HTMLInputElement.prototype, "type")?.get;
  const schedule = setTimeout.bind(window), cancel = clearTimeout.bind(window);
  // Rendezvous once at document_start, whichever world runs first. Use
  // per-document event names instead of a public switch for page hooks.
  // A hostile script can still interfere. Never use this to authorise access.
  const channel = "te:" + Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2,"0")).join("") + ":";
  function offer() {
    if (!notify(new EventType("te:channel", {detail:channel, cancelable:true}))) {
      document.removeEventListener("te:attach", offer);
    }
  }
  document.addEventListener("te:attach", offer, {once:true});
  offer();
  let active;
  function stop() {
    const prior = active;
    if (!prior) return;
    active = null;
    cancel(prior.timer);
    for (const restore of prior.undo) {
      try { restore(); } catch { /* A page can freeze or replace a property. */ }
    }
  }
  // Error stacks vary by browser. A web frame is a hint, never a verified author.
  function caller() {
    const stack = new Stack().stack;
    if (typeof stack !== "string") return "";
    for (const line of stack.slice(0, 4096).split("\n")) {
      const url = line.match(/(?:^|[\s(@])(https?:\/\/[^\s)]+)/)?.[1];
      if (!url) continue;
      const host = new parseURL(url).hostname.replace(/\.$/, "");
      return /^[a-z0-9._-]{1,253}$/.test(host) ? host : "";
    }
    return "";
  }
  function watch(target, key, label, session, prop = "value", hint = session.hints) {
    const original = descriptor(target, key);
    if (!original?.configurable || typeof original[prop] !== "function") return false;
    const wrapped = new Proxy(original[prop], {
      apply(fn, receiver, args) {
        const result = apply(fn, receiver, args);
        try {
          if (active !== session || session.busy) return result;
          if (now() >= session.until) { stop(); return result; }
          if (label === "email" && apply(typeOf, receiver, []) !== "email") return result;
          session.busy = true;
          try {
            notify(new EventType(channel + "trace", {detail: label + "|" + (hint ? caller() : "")}));
          } finally { session.busy = false; }
        } catch { /* Reporting cannot change a successful call. */ }
        return result;
      }
    });
    define(target, key, {...original, [prop]: wrapped});
    session.undo.push(() => {
      if (descriptor(target, key)?.[prop] === wrapped) define(target, key, {[prop]:original[prop]});
    });
    return true;
  }
  // Accept only the canonical selection sent by the isolated bridge.
  const selection = /^(?:(?:canvas|email|both)(?:\+audio)?(?:\+device)?(?:\+geometry)?|audio(?:\+device)?(?:\+geometry)?|device(?:\+geometry)?|geometry)$/;
  document.addEventListener(channel + "watch", e => {
    if (e.detail === "stop") { stop(); return; }
    if (active || typeof e.detail !== "string" || !selection.test(e.detail)) return;
    const mode = e.detail.split("+")[0];
    // Only the original read options enable best-effort script host hints.
    const hints = mode !== "device" && mode !== "geometry";
    const session = active = { until: now() + 300000, undo: [], timer: schedule(stop, 300000), hints };
    let complete = true;
    const install = (...args) => {
      try { if (!watch(...args)) complete = false; } catch { complete = false; }
    };
    if (mode === "canvas" || mode === "both") {
      install(HTMLCanvasElement.prototype, "toDataURL", "toDataURL", session);
      install(HTMLCanvasElement.prototype, "toBlob", "toBlob", session);
      install(CanvasRenderingContext2D.prototype, "getImageData", "getImageData", session);
    }
    if (mode === "email" || mode === "both") {
      if (typeOf) install(HTMLInputElement.prototype, "value", "email", session, "get");
      else complete = false;
    }
    if (e.detail.includes("audio")) {
      install(window.AudioBuffer?.prototype, "getChannelData", "getChannelData", session);
      install(window.AudioBuffer?.prototype, "copyFromChannel", "copyFromChannel", session);
    }
    // No stack inspection, even during a mixed watch. Never invoke these
    // APIs ourselves, inspect the element or touch the returned objects.
    if (e.detail.includes("device")) {
      for (const key of ["hardwareConcurrency", "deviceMemory"])
        install(Navigator.prototype, key, key, session, "get", false);
    }
    if (e.detail.includes("geometry")) {
      for (const key of ["getBoundingClientRect", "getClientRects"])
        install(window.Element?.prototype, key, key, session, "value", false);
    }
    install(window, "fetch", "fetch", session);
    install(XMLHttpRequest.prototype, "send", "XMLHttpRequest.send", session);
    install(Navigator.prototype, "sendBeacon", "sendBeacon", session);
    notify(new EventType(channel + "ready", {detail: complete ? "ready" : "partial"}));
  });
  window.addEventListener("pagehide", stop, true);
})();
