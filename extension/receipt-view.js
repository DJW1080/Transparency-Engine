(async () => {
  "use strict";
  const status = document.querySelector("#status");
  try {
    const key = "print:" + location.hash.slice(1);
    const { [key]: record } = await browser.storage.session.get(key);
    await browser.storage.session.remove(key);
    if (!record) {
      status.textContent = "This one-use preview has expired. Open Export receipt in the extension to create another.";
      return;
    }
    await Receipts.verify(record);
    const snap = record.snapshot;
    document.querySelector("h1").textContent = snap.site;
    document.querySelector("#meta").textContent = record.issuedAt.slice(0, 19).replace("T", " ") +
      " UTC · " + snap.events.length + " entries · " + snap.mode + " mode at export · v" + snap.version;
    const scope = [snap.scope + "."];
    if (snap.partial || !snap.fullHostAccess) scope.push("Partial coverage.");
    if (!snap.instrumented) scope.push("Page signals unavailable.");
    if (snap.dropped) scope.push(snap.dropped + " older entries omitted.");
    document.querySelector("#scope").textContent = scope.join(" ");
    const reasons = { default: "default policy", tracker: "tracker list", once: "one-time exception", strict: "strict mode", site: "site rule" };
    const rows = document.querySelector("tbody");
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
        cell(e.action === "allow" ? "Allow" : "Block", reasons[e.reason]);
        cell(e.outcome[0].toUpperCase() + e.outcome.slice(1), e.status && "HTTP " + e.status);
      }
    }
    for (const id of ["checkpoint", "fingerprint"]) document.getElementById(id).textContent = record[id];
    const print = document.getElementById("print");
    print.onclick = () => window.print();
    print.hidden = document.querySelector("main").hidden = false;
    status.hidden = true;
  } catch {
    status.textContent = "Could not verify this snapshot. Return to the extension and export again.";
  }
})();
