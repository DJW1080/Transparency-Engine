// Only the open trace view holds this log. Never infer a relationship from
// receipt order. The only joins here use the browser's own request IDs.
(() => {
  "use strict";
  const reads = new Set(["toDataURL", "toBlob", "getImageData"]);
  const calls = new Set(["fetch", "XMLHttpRequest.send", "sendBeacon"]);
  const methods = new Set(["GET","HEAD","OPTIONS","POST","PUT","PATCH","DELETE","CONNECT","TRACE"]);

  function create({ tabId, documentId, email, canvas, browser }) {
    const events = [];
    let next = 1, dropped = 0;
    function add(row) {
      events.push({id: next++, time: Date.now(), ...row});
      if (events.length > 200) { events.shift(); dropped++; }
      return true;
    }
    function signal({api, script}) {
      const read = api === "email" ? email : canvas && reads.has(api);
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
          method: methods.has(d.method) ? d.method : "OTHER",
          _request: d.requestId, outcome: "unconfirmed"});
      }
      const row = events.findLast(e => e._request === d.requestId && e.outcome === "unconfirmed");
      if (!row || row.host !== host) return false;
      row.outcome = phase === "complete" ? (d.fromCache ? "cached" : "completed") :
        phase === "redirect" ? "redirected" : "failed";
      RequestInspector.finish(row, d, phase);
      return true;
    }
    function clear() { events.length = 0; dropped = 0; }
    return {events, signal, network, clear, get dropped() { return dropped; }};
  }
  globalThis.TraceLog = Object.freeze({create});
})();
