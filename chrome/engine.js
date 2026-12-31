// Observer only. A Chrome webRequest failure does not identify a blocking
// extension. Never derive a cancellation, policy decision or consent from it.
(() => {
  "use strict";
  const LIMIT = 200;
  const methods = new Set(["GET", "POST", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS", "CONNECT", "TRACE"]);
  function page(site, partial = false) {
    return {
      site, pageId: crypto.randomUUID(), partial, instrumented: false,
      events: [], next: 1, dropped: 0
    };
  }
  function append(p, fields) {
    const event = { id: p.next++, time: new Date().toISOString(), ...fields };
    p.events.push(event);
    if (p.events.length > LIMIT) {
      p.events.shift();
      p.dropped++;
    }
    return event;
  }
  function canvas(p, host, api, count) {
    if (!["toDataURL", "toBlob", "getImageData"].includes(api) ||
        !Number.isSafeInteger(count) || count < 1 || count > 10000) return false;
    return append(p, { kind: "canvas", source: "page", host, api, count });
  }
  function begin(p, details, mode) {
    const host = Policy.host(details.url);
    if (!host) return false;
    return append(p, {
      kind: "request", source: "webRequest", host, type: details.type, mode,
      startedAt:RequestInspector.requestStart(details),
      ...RequestInspector.capture(p, details, host, "Chrome"),
      method: methods.has(details.method) ? details.method : "OTHER",
      _request: details.requestId, outcome: "unconfirmed"
    });
  }
  function finish(p, details, result) {
    if (!p) return false;
    const event = p.events.findLast(item => item.kind === "request" && item.outcome === "unconfirmed" &&
      item._request === details.requestId);
    if (result === "send" || result === "response") return RequestInspector.recordStage(event, details, result);
    if (!RequestInspector.matchesStep(event, details) ||
        !["complete", "redirect", "error"].includes(result)) return false;
    event.outcome = result === "complete" ? (details.fromCache ? "cached" : "completed") :
      result === "redirect" ? "redirected" : "failed";
    RequestInspector.finish(event, details, result);
    return true;
  }
  function snapshot(p, mode) {
    return {
      site: p.site, mode, partial: p.partial, instrumented: p.instrumented, dropped: p.dropped,
      identificationVersion: RequestInspector.version,
      events: p.events.map(({ _request, _pending, ...event }) => event)
    };
  }
  globalThis.ChromeEngine = Object.freeze({ page, begin, finish, canvas, snapshot, LIMIT });
})();
