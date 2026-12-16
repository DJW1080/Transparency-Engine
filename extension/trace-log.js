// Only the open trace view holds this log. Never infer a relationship from
// receipt order. The only joins here use the browser's own request IDs.
(() => {
  "use strict";
  const reads = new Set(["toDataURL", "toBlob", "getImageData"]);
  const audioReads = new Set(["getChannelData", "copyFromChannel"]);
  const calls = new Set(["fetch", "XMLHttpRequest.send", "sendBeacon"]);
  const methods = new Set(["GET","HEAD","OPTIONS","POST","PUT","PATCH","DELETE","CONNECT","TRACE"]);

  // The two URL checks are independent opt-ins. A test address is generated
  // in this view. It is never taken from a real field or sent to a page.
  function possibleEmail(value) {
    if (value.length > 254) return false;
    const [local, domain, extra] = value.split("@");
    if (!domain || extra !== undefined || local.length > 64 ||
        !/^[a-z0-9_+.-]+$/i.test(local) || local.includes("..") ||
        local.startsWith(".") || local.endsWith(".")) return false;
    const labels = domain.split(".");
    return labels.length >= 2 && /^[a-z]{2,63}$/i.test(labels.at(-1)) &&
      labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
  }

  function checkQuery(url, query, testAddress) {
    if (!query && !testAddress) return {};
    const skipped = url.length > 8192;
    const result = {};
    if (query) result.queryHint = skipped ? "skipped" : "none";
    if (testAddress) result.testHint = skipped ? "skipped" : "none";
    if (!skipped) {
      for (const value of new URL(url).searchParams.values()) {
        if (testAddress && value === testAddress) result.testHint = "exact";
        if (query && possibleEmail(value)) result.queryHint = "possibleEmail";
      }
    }
    return result;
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
    const exact = event.testHint === "exact";
    const data = exact ? "A complete URL query value matched this trace’s generated test address. This does not identify the source field or confirm delivery." :
      flagged ? "A query value looked like an email address. It could be unrelated to any field you filled in." :
      event.queryHint === "skipped" ? "This address exceeded the check limit. Its query was skipped." :
      event.queryHint === "none" ? "No single query value looked like an email address. Other formats can be missed." :
      event.testHint === "skipped" ? "This URL was too long to check for the test address." :
      event.testHint === "none" ? "No complete query value matched this trace’s test address. Changes to the address can hide it." :
      "The optional query checks were off.";
    const sensitive = ["Advertising","Analytics","Identity matching","Measurement"].includes(service.area);
    const advice = exact ? "Check the receiving test server for this address. Compare each redirect separately. The address may disappear on the next step." :
      flagged ? "Review first. A possible contact detail appeared in a request address. Check whether you expected to share it here." :
      sensitive ? "Check the purpose. This service can measure or link activity. Review the site's privacy choices." :
      "Risk unknown. Repeat the comparison without the action to check for background activity.";
    return {frequency, service, delivery:RequestEvidence.delivery(event), data, advice,
      limit:"The trace skips message bodies and headers. What the service received, kept or used later remains unknown."};
  }

  function create({ tabId, documentId, email, canvas, audio, query, test, browser }) {
    const newAddress = () => test ? "te-" + crypto.randomUUID().replaceAll("-", "") + "@example.invalid" : "";
    let testAddress = newAddress();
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
          ...checkQuery(d.url, query, testAddress),
          method: methods.has(d.method) ? d.method : "OTHER",
          _request: d.requestId, outcome: "unconfirmed"});
      }
      const row = events.findLast(e => e._request === d.requestId && e.outcome === "unconfirmed");
      if (phase === "send" || phase === "response") {
        return RequestInspector.recordStage(row, d, phase);
      }
      if (!RequestInspector.matchesStep(row, d) || !["complete", "redirect", "error"].includes(phase)) return false;
      row.outcome = phase === "complete" ? (d.fromCache ? "cached" : "completed") :
        phase === "redirect" ? "redirected" : "failed";
      RequestInspector.finish(row, d, phase);
      return true;
    }
    function clear() {
      if (testAddress) testAddress = newAddress();
      events.length = dropped = 0;
      since = performance.now();
      resetComparison();
    }
    // Stop also erases the generated address. Clear starts a new experiment.
    function erase() {
      testAddress = "";
      clear();
    }
    return {events, signal, network, clear, erase, mark, finishComparison, resetComparison,
      get testAddress() { return testAddress; },
      get marked() { return Boolean(boundary); },
      get comparison() { return comparison; },
      get dropped() { return dropped; }};
  }
  globalThis.TraceLog = Object.freeze({create, explain, isAudio: api => audioReads.has(api)});
})();
