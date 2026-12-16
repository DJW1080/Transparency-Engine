(async () => {
  "use strict";
  const $ = id => document.getElementById(id);
  try {
    const key = "print:" + location.hash.slice(1);
    const { [key]: record } = await chrome.storage.session.get(key);
    await chrome.storage.session.remove(key);
    if (!record) {
      $("status").textContent = "This preview has expired. Open Export receipt in the extension to create another.";
      return;
    }
    await Receipts.verify(record);
    const snap = record.snapshot;
    document.querySelector("h1").textContent = snap.site;
    $("meta").textContent = record.issuedAt.slice(0, 19).replace("T", " ") + " UTC · " +
      snap.browser + " · Extension v" + snap.version + " · Policy " + snap.policyVersion + " · " +
      snap.mode + " mode at export";
    const requests = snap.events.filter(e => e.kind === "request");
    const signals = snap.events.reduce((n, e) => n + (e.kind === "canvas" ? e.count : 0), 0);
    $("counts").textContent = snap.events.length + (snap.events.length === 1 ? " entry" : " entries") +
      " · " + requests.length + (requests.length === 1 ? " request" : " requests") +
      " · " + requests.filter(e => e.outcome === "failed").length + " failed" +
      " · " + signals + (signals === 1 ? " signal" : " signals");
    $("scope").textContent = snap.scope;
    const gaps = [];
    if (snap.partial || !snap.fullHostAccess) gaps.push("Partial coverage.");
    if (!snap.instrumented) gaps.push("Page signals unavailable.");
    if (snap.dropped) gaps.push(snap.dropped + " older entries omitted.");
    $("gaps").textContent = gaps.join(" ");
    $("gaps").hidden = !gaps.length;
    const rows = document.querySelector("tbody");
    const outcomes = {
      failed: "Failed", completed: "Completed", cached: "From cache", redirected: "Redirected"
    };
    for (const e of snap.events) {
      const row = rows.insertRow();
      const signal = e.kind === "canvas";
      const cell = (value, note) => {
        const column = row.insertCell();
        column.textContent = value;
        if (note) {
          const small = document.createElement("small");
          small.textContent = note;
          column.append(small);
        }
      };
      cell(e.time.slice(11, 19), e.time.slice(0, 10));
      cell(e.host, signal ? "Canvas read" : e.method + " · " + e.type.replaceAll("_", " "));
      if (signal) {
        cell("Page signal", e.api + " × " + e.count);
        cell("Purpose unknown");
      } else {
        cell("Chrome request", e.mode + " mode");
        cell(outcomes[e.outcome] || "Unconfirmed", e.status ? "HTTP " + e.status : "");
      }
    }
    for (const id of ["checkpoint", "fingerprint"]) $(id).textContent = record[id];
    $("print").onclick = () => window.print();
    $("print").hidden = document.querySelector("main").hidden = false;
    $("status").hidden = true;
  } catch {
    $("status").textContent = "Could not verify this snapshot. Return to the extension and export again.";
  }
})();
