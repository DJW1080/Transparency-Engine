/* One page's bounded, memory-only history. No URLs, headers or bodies leave
 * begin(). Firefox's request ID is used for correlation only inside this tab. */
(() => {
  "use strict";
  const LIMIT = 200;
  const lifetime = 60000;
  function page(site, partial = false) {
    return {
      site, partial, instrumented: false, pageId: crypto.randomUUID(),
      events: [], dropped: 0, next: 1, grant: null
    };
  }

  function append(p, data) {
    const event = { id: p.next++, time: new Date().toISOString(), ...data };
    p.events.push(event);
    if (p.events.length > LIMIT) {
      p.events.shift();
      p.dropped++;
    }
    return event;
  }

  function canvas(p, host, api, count) {
    if (!["toDataURL", "toBlob", "getImageData"].includes(api) ||
        !Number.isSafeInteger(count) || count < 1 || count > 10000) return;
    return append(p, { kind: "canvas", host, api, count });
  }

  function permit(p, id) {
    const event = p.events.find(item => item.id === id);
    if (event?.action !== "block" || event.outcome !== "cancelled" || event.method !== "GET" || event.type === "main_frame") {
      throw new Error("Select a recent blocked GET request.");
    }
    p.grant = { host: event.host, type: event.type, expires: Date.now() + lifetime };
  }

  function begin(p, request, mode, rule, blocks = []) {
    const host = Policy.host(request.url);
    const main = request.type === "main_frame";
    const thirdParty = !main && (request.thirdParty ?? host !== p.site);
    const grant = p.grant;
    const once = Boolean(grant && grant.expires > Date.now() && grant.host === host &&
      request.type === grant.type && request.method === "GET" && !main);
    if (once || main || grant?.expires <= Date.now()) p.grant = null;
    const tabBlock = !main && blocks.some(b => Policy.matchesBlock(b, p.site,
      {host, type:request.type, method:request.method}));
    const decision = Policy.decide({ host, thirdParty, mode, rule: main ? null : rule, once, tabBlock });
    return append(p, {
      kind: "request", host, thirdParty, method: ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "CONNECT", "TRACE"].includes(request.method) ? request.method : "OTHER", type: request.type,
      startedAt:RequestInspector.requestStart(request),
      ...RequestInspector.capture(p, request, host, "Firefox"),
      mode, ...decision, outcome: "pending", _request: request.requestId
    });
  }

  function finish(p, details, phase) {
    if (!p) return false;
    const event = p.events.findLast(e => e._request === details.requestId && e.outcome === "pending");
    if (phase === "send" || phase === "response") return RequestInspector.recordStage(event, details, phase);
    if (!RequestInspector.matchesStep(event, details) ||
        !["complete", "redirect", "error"].includes(phase)) return false;
    if (event.action === "block") {
      // A decision alone is not evidence of cancellation. Other extensions or
      // redirects can supersede a blocking listener.
      event.outcome = phase === "error" && details.error === "NS_ERROR_ABORT"
        ? "cancelled" : "unconfirmed";
    } else {
      event.outcome = phase === "complete" ? (details.fromCache ? "cached" : "completed") :
        phase === "redirect" ? "redirected" : "failed";
    }
    RequestInspector.finish(event, details, phase);
    return true;
  }

  function snapshot(p, mode) {
    return {
      site: p.site, mode, partial: p.partial, instrumented: p.instrumented, dropped: p.dropped,
      identificationVersion: RequestInspector.version,
      events: p.events.map(({ _request, _pending, ...entry }) => ({
        ...entry, ...(entry.outcome === "pending" ? { outcome: "unconfirmed" } : {})
      }))
    };
  }
  globalThis.Engine = Object.freeze({ page, begin, finish, permit, canvas, snapshot, LIMIT });
})();
