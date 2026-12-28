// Only the open trace view holds this log. Never infer a relationship from
// receipt order. The only joins here use the browser's own request IDs.
(() => {
  "use strict";
  const reads = new Set(["toDataURL", "toBlob", "getImageData"]);
  const audioReads = new Set(["getChannelData", "copyFromChannel"]);
  const deviceReads = new Set(["hardwareConcurrency", "deviceMemory"]);
  const geometryReads = new Set(["getBoundingClientRect", "getClientRects"]);
  const calls = new Set(["fetch", "XMLHttpRequest.send", "sendBeacon"]);
  const reportApis = ["email", ...reads, ...audioReads, ...calls, ...deviceReads, ...geometryReads];
  const methods = new Set(["GET","HEAD","OPTIONS","POST","PUT","PATCH","DELETE","CONNECT","TRACE"]);

  function reportIndex(kind, api) {
    return kind === (calls.has(api) ? "call" : "read") ? reportApis.indexOf(api) : -1;
  }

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

  function checkQuery(url, query, test, testAddress, marker) {
    if (!query && !test) return {};
    const skipped = url.length > 8192;
    const result = {};
    if (query) result.queryHint = skipped ? "skipped" : "none";
    if (test) result.testHint = skipped ? "skipped" : testAddress ? "none" : "unchecked";
    if (!skipped && (query || testAddress)) {
      let literal = false, hashed = false;
      for (const value of new URL(url).searchParams.values()) {
        if (testAddress && value === testAddress) literal = true;
        if (marker?.matchesHash(value)) hashed = true;
        if (query && possibleEmail(value)) result.queryHint = "possibleEmail";
      }
      if (literal) result.testHint = hashed ? "both" : "exact";
      else if (hashed) result.testHint = "sha256";
    }
    return result;
  }

  // Keep page reports and observations independent, including in the
  // review priority. A nearby read must never implicate a destination.
  function explain(event, events, action = false, hashTest = false) {
    const request = event.kind === "request";
    const frequency = events.filter(e => e.kind === event.kind && (request ?
      e.host === event.host && e.method === event.method && e.type === event.type :
      e.api === event.api)).length;
    if (!request) {
      const data = event.kind === "call" ? "A script called a network API. Its arguments and destination are unknown." :
        deviceReads.has(event.api) ? "The page reported a check of " +
          (event.api === "hardwareConcurrency" ? "the logical processor count" : "approximate device memory") +
          ". A site can use this to adjust its workload or as part of fingerprinting. Trace does not know the value or purpose." :
        geometryReads.has(event.api) ? "The page reported a check of an element’s size and position. This is common during layout and can also be used in fingerprinting. The element, measurements and purpose are unknown." :
        event.api === "email" ? "A script read an email field. It may be checking the input locally." :
        audioReads.has(event.api) ? "A script accessed audio samples. Editing sound and fingerprinting can both involve this step." :
        "A script accessed a drawing. Exporting an image and fingerprinting can both involve this step.";
      return {frequency, data, limit:"The page can imitate or hide reports. A read or call alone cannot establish a transfer."};
    }
    const service = RequestInspector.describe(event);
    const flagged = event.queryHint === "possibleEmail";
    const matched = event.testHint === "exact" ? "A complete URL query value matched this trace’s generated test address." :
      event.testHint === "sha256" ? "A complete query value matched the SHA-256 hash of this trace’s test address. The address itself may never have appeared in this URL." :
      event.testHint === "both" ? "Separate query values matched this trace’s test address and its SHA-256 hash." : "";
    const testData = matched ? matched + " This does not identify the source field or confirm delivery." :
      event.testHint === "unchecked" ? "The test address was unchecked because the hash was unavailable when this request started." :
      event.testHint === "skipped" ? "This URL was too long to check for the test address." :
      event.testHint === "none" ? (hashTest ?
        "No complete query value matched the test address or its SHA-256 hash. Other formats can be missed." :
        "No complete query value matched this trace’s test address. Changes to the address can hide it.") : "";
    const emailData = flagged ? "A query value looked like an email address. It could be unrelated to any field you filled in." :
      event.queryHint === "skipped" ? "The email check was skipped because the URL was too long." :
      event.queryHint === "none" ? "No single query value looked like an email address. Other formats can be missed." : "";
    const data = [testData, emailData].filter(Boolean).join(" ") || "The optional query checks were off.";
    const sensitive = ["Advertising","Analytics","Identity matching","Measurement"].includes(service.area);
    const advice = event.testHint === "exact" && !hashTest ?
      "Check the receiving test server for this address. Compare each redirect separately. The address may disappear on the next step." :
      matched ? "Compare each redirect separately. Check the receiving test server to see what arrived." :
      flagged ? "Review first. A possible contact detail appeared in a request address. Check whether you expected to share it here." :
      sensitive ? "Check the purpose. This service can measure or link activity. Review the site's privacy choices." :
      action ? "Risk unknown. Check Quiet 1 and Quiet 2 for background activity." :
      "Risk unknown. Repeat the comparison without the action to check for background activity.";
    return {frequency, service, delivery:RequestEvidence.delivery(event), data, advice,
      limit:"The trace skips message bodies and headers. What the service received, kept or used later remains unknown."};
  }

  function create({ tabId, documentId, email, canvas, audio, device, geometry, query, test, hashTest = false, repeat, action, browser,
    requestNow = () => Date.now() }) {
    if (action && repeat) throw new TypeError("Choose one Trace experiment");
    if (repeat || action) email = canvas = audio = device = geometry = query = test = false;
    if (!documentId) action?.invalidate("document");
    let testAddress, marker, markerReady, markerState;
    function rotateMarker() {
      marker?.erase();
      marker = null;
      testAddress = "";
      if (!test || !hashTest) {
        if (test) testAddress = "te-" + crypto.randomUUID().replaceAll("-", "") + "@example.invalid";
        markerState = test ? "ready" : "off";
        markerReady = Promise.resolve(Boolean(test));
        return;
      }
      markerState = "preparing";
      // Only the promise for this generation can enable copying. Never
      // buffer a URL to check it after the request callback has returned.
      const ready = RepeatTest.prepareMarker().then(pair => {
        if (markerReady !== ready) {
          pair.erase();
          return false;
        }
        marker = pair;
        testAddress = pair.address();
        markerState = "ready";
        return true;
      }, () => {
        if (markerReady === ready) markerState = "failed";
        return false;
      });
      markerReady = ready;
    }
    rotateMarker();
    const events = [];
    let next = 1, dropped = 0;
    // webRequest starts and the pass boundaries use epoch milliseconds.
    // Callbacks can queue across either boundary. A late start still belongs
    // to its original pass, but a timing disagreement rules out a conclusion.
    const observations = new Map();
    const intervals = [];
    let trial, routesReady, closed = 0, open = false, missingId = false, timingReason = null;
    // Zero means that the first disagreement arrived outside an open pass.
    // Keep it separate from timingReason so an earlier gap cannot hide it.
    let futurePass = null;
    function attachTrial(prepared) {
      if (!repeat || trial) return false;
      trial = prepared;
      return true;
    }
    function beginPass() {
      if (!trial || open || closed === trial.sequence.length) return false;
      const start = Date.now();
      if (closed && start < intervals[closed - 1].end) timingReason ??= "clock";
      intervals.push({start, end:Infinity, latest:start});
      open = true;
      return true;
    }
    function endPass() {
      if (!open) return false;
      const interval = intervals[closed];
      interval.end = Date.now();
      if (interval.end <= interval.latest) timingReason ??= "clock";
      open = false;
      closed++;
      if (closed === trial.sequence.length) routesReady = trial.finishRoutes();
      return true;
    }
    function passFor(timeStamp) {
      if (!intervals.length) return 0;
      if (!Number.isFinite(timeStamp)) {
        timingReason ??= "invalid";
        return 0;
      }
      // Browser timestamps may be fractional. A start in the same
      // millisecond as a boundary cannot reliably be placed on either side.
      const time = Math.floor(timeStamp);
      const received = requestNow();
      if (!Number.isFinite(received)) {
        timingReason ??= "clock";
        return 0;
      }
      if (time > received) {
        futurePass ??= open ? closed + 1 : 0;
        timingReason ??= "future";
        return 0;
      }
      if (intervals.some(({start,end}) => time === start || time === end)) {
        timingReason ??= "boundary";
        return 0;
      }
      const pass = intervals.findIndex(({start,end}) => time > start && time < end) + 1;
      if (pass !== (open ? closed + 1 : 0)) timingReason ??= "late";
      if (pass) {
        const interval = intervals[pass - 1];
        interval.latest = Math.max(interval.latest, time);
      }
      return pass;
    }
    function results(gap) {
      if (!trial || closed !== trial.sequence.length) return [];
      const groups = new Map();
      for (const {id, host, method, type, endpoint, hop} of events) {
        const observation = observations.get(id);
        if (!observation) continue;
        const key = [host, method, type, endpoint || null, hop];
        const name = JSON.stringify(key);
        if (!groups.has(name)) groups.set(name, {key, ids:intervals.map(() => [])});
        groups.get(name).ids[observation.pass - 1].push(id);
      }
      for (const group of groups.values()) {
        const [host, method] = group.key;
        const incomplete = gap || dropped || !documentId || missingId || timingReason !== null ||
          !Policy.canonicalHost(host) || method === "OTHER";
        const passes = group.ids.map(ids => ids.map(id => observations.get(id).category));
        group.classification = trial.classify(passes, incomplete);
        // A coarse host and request type can hide a change in the path,
        // scheme, port or matched parameter. A missing or pending check
        // cannot establish a stable route, even with the right values.
        if (["literal","sha256","fixed"].includes(group.classification)) {
          group.route = trial.compareRoutes(group.ids.flat());
          if (group.route === "baseline") group.classification = "variable";
          else if (group.route !== "same") group.classification = "inconclusive";
        }
      }
      return [...groups.values()];
    }
    let since = performance.now(), boundary = null, comparison = null;
    function resetComparison() {
      boundary = comparison = null;
    }
    function mark() {
      if (repeat || action || boundary || dropped) return false;
      // Split on arrival order even when several starts share a timestamp.
      boundary = {id:next, time:performance.now()};
      return true;
    }
    function finishComparison() {
      if (!boundary || comparison) return false;
      const end = performance.now();
      const groups = new Map(), reports = [];
      // Both tables point back to the originals. Script hints stay on the
      // report details and browser outcomes may still change in place.
      for (const {kind, api, host, method, type, id} of events) {
        const side = id < boundary.id ? "before" : "after";
        if (kind === "request") {
          const recognised = host && Policy.canonicalHost(host) === host;
          const key = recognised ? JSON.stringify([host, method, type]) : id;
          if (!groups.has(key)) groups.set(key, {host:recognised ? host : null, method, type, before:[], after:[]});
          groups.get(key)[side].push(id);
        } else {
          const index = reportIndex(kind, api);
          if (index < 0) return false;
          reports[index] ??= {kind, api, before:[], after:[]};
          reports[index][side].push(id);
        }
      }
      comparison = {markId:boundary.id, throughId:events.at(-1)?.id ?? 0,
        beforeMs:boundary.time - since, afterMs:end - boundary.time,
        rows:[...groups.values()], reports:reports.filter(Boolean)};
      return true;
    }
    function add(row) {
      events.push({id: next++, time: Date.now(), ...row});
      if (events.length > 200) {
        const oldest = events.shift().id;
        observations.delete(oldest);
        trial?.forgetRoute(oldest);
        action?.invalidate("rows");
        dropped++;
        resetComparison();
      }
      return true;
    }
    function signal({api, script}) {
      const hints = email || canvas || audio;
      const privateRead = (device && deviceReads.has(api)) || (geometry && geometryReads.has(api));
      const read = api === "email" ? email : (canvas && reads.has(api)) || (audio && audioReads.has(api)) || privateRead;
      if (!hints && !device && !geometry) return false;
      if (!read && !calls.has(api)) return false;
      if (script && (privateRead || !hints)) return false;
      if (typeof script !== "string" || script.length > 253 ||
          (script && (!/^[a-z0-9._-]+$/.test(script) || Policy.host("https://" + script) !== script))) return false;
      return add({kind: read ? "read" : "call", api, script});
    }
    function network(d, phase) {
      if (d.tabId !== tabId || d.incognito || d.frameId !== 0 || d.type === "main_frame") return false;
      if (documentId && d.documentId && documentId !== d.documentId) return false;
      const host = Policy.host(d.url);
      if (!host) return false;
      const pass = phase === "start" && repeat ? passFor(d.timeStamp) : 0;
      if (documentId && !d.documentId) {
        if (phase === "start") {
          if (action) action.invalidate("document");
          else if (!repeat || pass) missingId = true;
        }
        return false;
      }
      if (phase === "start") {
        const fields = RequestInspector.capture({events, next}, d, host, browser);
        if (pass) observations.set(next, {pass, category:trial.check(d.url, next)});
        action?.observe(next, d.timeStamp, Date.now());
        return add({kind: "request", host, type: d.type, ...fields,
          ...checkQuery(d.url, query, test, testAddress, marker),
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
    function reset() {
      rotateMarker();
      action?.erase();
      trial?.erase();
      trial = routesReady = null;
      closed = intervals.length = 0;
      open = missingId = false;
      timingReason = null;
      futurePass = null;
      observations.clear();
      events.length = dropped = 0;
      since = performance.now();
      resetComparison();
    }
    // Stop also erases the generated address. Clear starts a new experiment.
    function clear() {
      reset();
      if (!documentId) action?.invalidate("document");
    }
    function erase() {
      test = false;
      reset();
    }
    return {events, signal, network, clear, erase, mark, finishComparison, resetComparison,
      attachTrial, beginPass, endPass, results,
      get routesReady() { return routesReady; },
      get skippedQueries() {
        return events.filter(e => observations.get(e.id)?.category === "skipped" ||
          e.queryHint === "skipped" || e.testHint === "skipped").length;
      },
      observation: id => observations.get(id),
      currentAddress: () => trial?.address(closed + 1) || "",
      get sequence() { return trial?.sequence || ""; },
      get durations() { return intervals.slice(0, closed).map(({start,end}) => Math.max(0, end-start)); },
      get pass() { return trial && closed < trial.sequence.length ? closed + 1 : 0; },
      get finished() { return Boolean(trial && closed === trial.sequence.length); },
      get open() { return open; },
      get missingId() { return missingId || !documentId; },
      get timingGap() { return timingReason !== null; },
      get timingReason() { return timingReason; },
      get futureStart() { return futurePass !== null; },
      get futurePass() { return futurePass; },
      get testAddress() { return testAddress; },
      get markerReady() { return markerReady; },
      get markerState() { return markerState; },
      get marked() { return Boolean(boundary); },
      get comparison() { return comparison; },
      get dropped() { return dropped; }};
  }
  globalThis.TraceLog = Object.freeze({create, explain, reportIndex, isAudio: api => audioReads.has(api),
    isDevice: api => deviceReads.has(api), isGeometry: api => geometryReads.has(api)});
})();
