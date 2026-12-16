// Only the open trace view holds this log. Never infer a relationship from
// receipt order. The only joins here use the browser's own request IDs.
(() => {
  "use strict";
  const reads = new Set(["toDataURL", "toBlob", "getImageData"]);
  const audioReads = new Set(["getChannelData", "copyFromChannel"]);
  const calls = new Set(["fetch", "XMLHttpRequest.send", "sendBeacon"]);
  const methods = new Set(["GET","HEAD","OPTIONS","POST","PUT","PATCH","DELETE","CONNECT","TRACE"]);

  // Examine complete query values only during an explicit watch. Never
  // retain parameters, compare with a field, or follow a nested URL.
  function queryHint(url) {
    if (url.length > 8192) return "skipped";
    for (const value of new URL(url).searchParams.values()) {
      if (value.length > 254) continue;
      const [local, domain, extra] = value.split("@");
      if (!domain || extra !== undefined || local.length > 64 ||
          !/^[a-z0-9_+.-]+$/i.test(local) || local.includes("..") ||
          local.startsWith(".") || local.endsWith(".")) continue;
      const labels = domain.split(".");
      if (labels.length >= 2 && /^[a-z]{2,63}$/i.test(labels.at(-1)) &&
          labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return "possibleEmail";
    }
    return "none";
  }

  function delivery(event) {
    if (event.fromCache || event.outcome === "cached") return "A cached response can avoid a new transfer.";
    if (event.outcome === "failed") return "The request failed. Some data may already have left the browser.";
    if (event.outcome === "redirected") return "The browser saw a redirect. Check each destination separately.";
    if (event.outcome === "completed") {
      if (event.status >= 400) return "The response reported an HTTP error. The request may still have reached a service.";
      return "A server, intermediary or local service provided a response.";
    }
    return event.sendStage ? "The browser prepared to send. No final outcome yet." : "The browser started a request. No final outcome yet.";
  }

  // Keep page reports and observations independent, including in the
  // review priority. A nearby read must never implicate a destination.
  function explain(event, events) {
    const request = event.kind === "request";
    const frequency = events.filter(e => e.kind === event.kind && (request ?
      e.host === event.host && e.method === event.method && e.type === event.type :
      e.api === event.api)).length;
    if (!request) {
      const data = event.kind === "call" ? "A script called a network API. Its arguments and destination are unknown." :
        event.api === "email" ? "A script read an email field. It may be checking the input locally." :
        audioReads.has(event.api) ? "A script accessed audio samples. Editing sound and fingerprinting can both involve this step." :
        "A script accessed a drawing. Exporting an image and fingerprinting can both involve this step.";
      return {frequency, data, limit:"The page can imitate or hide reports. A read or call alone cannot establish a transfer."};
    }
    const service = RequestInspector.describe(event);
    const flagged = event.queryHint === "possibleEmail";
    const data = flagged ? "A query value looked like an email address. It could be unrelated to any field you filled in." :
      event.queryHint === "skipped" ? "This address exceeded the check limit. Its query was skipped." :
      event.queryHint === "none" ? "No single query value looked like an email address. Other formats can be missed." :
      "The optional query check was off.";
    const sensitive = ["Advertising","Analytics","Identity matching","Measurement"].includes(service.area);
    const advice = flagged ? "Review first. A possible contact detail appeared in a request address. Check whether you expected to share it here." :
      sensitive ? "Check the purpose. This service can measure or link activity. Review the site's privacy choices." :
      "Risk unknown. Repeat the comparison without the action to check for background activity.";
    return {frequency, service, delivery:delivery(event), data, advice,
      limit:"The trace skips message bodies and headers. What the service received, kept or used later remains unknown."};
  }

  function create({ tabId, documentId, email, canvas, audio, query, browser }) {
    const events = [];
    let next = 1, dropped = 0;
    let since = performance.now(), boundary = null, comparison = null;
    function resetComparison() {
      boundary = comparison = null;
    }
    function mark() {
      if (boundary || dropped) return false;
      // Split on arrival order even when several starts share a timestamp.
      boundary = {id:next, time:performance.now()};
      return true;
    }
    function finishComparison() {
      if (!boundary || comparison) return false;
      const end = performance.now();
      const groups = new Map();
      // Outcomes can still change. Keep only local row numbers so the
      // detail view always resolves to the original browser observation.
      for (const {kind, host, method, type, id} of events) {
        if (kind !== "request") continue;
        const key = JSON.stringify([host, method, type]);
        if (!groups.has(key)) groups.set(key, {host, method, type, before:[], after:[]});
        const group = groups.get(key);
        (id < boundary.id ? group.before : group.after).push(id);
      }
      comparison = {beforeMs:boundary.time - since, afterMs:end - boundary.time,
        rows:[...groups.values()]};
      return true;
    }
    function add(row) {
      events.push({id: next++, time: Date.now(), ...row});
      if (events.length > 200) {
        events.shift();
        dropped++;
        resetComparison();
      }
      return true;
    }
    function signal({api, script}) {
      const read = api === "email" ? email : (canvas && reads.has(api)) || (audio && audioReads.has(api));
      if (!email && !canvas && !audio) return false;
      if (!read && !calls.has(api)) return false;
      if (typeof script !== "string" || script.length > 253 ||
          (script && (!/^[a-z0-9._-]+$/.test(script) || Policy.host("https://" + script) !== script))) return false;
      return add({kind: read ? "read" : "call", api, script});
    }
    function network(d, phase) {
      if (d.tabId !== tabId || d.incognito || d.frameId !== 0 || d.type === "main_frame" ||
          (documentId && documentId !== d.documentId)) return false;
      const host = Policy.host(d.url);
      if (!host) return false;
      if (phase === "start") {
        const fields = RequestInspector.capture({events, next}, d, host, browser);
        return add({kind: "request", host, type: d.type, ...fields,
          ...(query ? {queryHint:queryHint(d.url)} : {}),
          method: methods.has(d.method) ? d.method : "OTHER",
          _request: d.requestId, outcome: "unconfirmed"});
      }
      const row = events.findLast(e => e._request === d.requestId && e.outcome === "unconfirmed");
      if (!row || row.host !== host) return false;
      if (phase === "send") {
        row.sendStage = true;
        return true;
      }
      if (!["complete", "redirect", "error"].includes(phase)) return false;
      row.outcome = phase === "complete" ? (d.fromCache ? "cached" : "completed") :
        phase === "redirect" ? "redirected" : "failed";
      RequestInspector.finish(row, d, phase);
      return true;
    }
    function clear() {
      events.length = dropped = 0;
      since = performance.now();
      resetComparison();
    }
    return {events, signal, network, clear, mark, finishComparison, resetComparison,
      get marked() { return Boolean(boundary); },
      get comparison() { return comparison; },
      get dropped() { return dropped; }};
  }
  globalThis.TraceLog = Object.freeze({create, explain, isAudio: api => audioReads.has(api)});
})();
