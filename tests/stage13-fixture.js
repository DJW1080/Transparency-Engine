// Evaluated by Marionette and Playwright in the disposable extension pages only.
window.stage13 = (() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const text = selector => $(selector).textContent;
  const check = (value, description) => { if (!value) throw Error(description); };
  async function until(ready, description) {
    const end = performance.now() + 8000;
    while (!ready()) {
      check(performance.now() < end, description);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  let traffic = 0;
  const api = globalThis.browser ?? chrome;
  api.webRequest.onBeforeRequest.addListener(() => { traffic++; }, {urls:["http://*/*", "https://*/*"]});
  document.addEventListener("securitypolicyviolation", () => { traffic++; });
  function offline() {
    check(!traffic && !performance.getEntriesByType("resource").some(e => /^https?:/.test(e.name)),
      "Unexpected network activity during local search");
  }

  // The fifth receipt is altered after signing. The others overlap in time.
  // Save numbers have gaps as they would after old records were removed.
  async function seed(browser) {
    if ((await SnapshotHistory.list()).length) throw Error("Expected an empty profile");
    const base = window.Date.now() - 10000;
    const image = (host, n) => ({kind:"request", host, method:"GET", type:"image",
      action:"allow", mode:"standard", reason:"default", time:new Date(base + n).toISOString(),
      outcome:"completed", status:200});
    const saves = [];
    for (const [id, site, positions] of [
      [7, "other.test", [5]], [9, "shop.test", [2,4]], [12, "shop.test", [3]],
      [13, "shop.test", []], [14, "excluded.test", [1]]
    ]) {
      const events = Array.from({length:Math.max(1, ...positions)}, (_,i) =>
        image(positions.includes(i+1) ? "media.test" : "sub.media.test", i));
      if (id === 7) {
        events[4].outcome = "failed";
        delete events[4].status;
      }
      if (id === 9) events[0] = {kind:"canvas", host:site, api:"toBlob", count:2};
      const receipt = await Receipts.create({site, browser, mode:"standard",
        version:"0.13.0", policyVersion:"standard-1", identificationVersion:1,
        fullHostAccess:true, partial:id === 9, instrumented:true, dropped:0, events});
      if (id === 14) {
        const first = receipt.signature.startsWith("0") ? "1" : "0";
        receipt.signature = first + receipt.signature.slice(1);
      }
      const days = id === 12 ? 1 : id === 13 ? 7 : 30;
      saves.push({id, receipt, expires:window.Date.now() + days * 86400000});
    }
    await new Promise((resolve, reject) => {
      const req = indexedDB.open("transparency-engine-history", 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction("snapshots", "readwrite");
        for (const save of saves) tx.objectStore("snapshots").add(save);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
    const list = await SnapshotHistory.list();
    check(list.length === 5 && list[0].id === 14 && !list[0].site, "Expected five saves and one invalid signature");
  }

  const find = () => $("#groups .card[open] .destinationAction button");
  const status = () => text("#destinationStatus");
  const matches = () => all(".destinationMatch button");
  async function search(coverage) {
    find().click();
    await until(() => status().startsWith(coverage + " receipts checked."), "Missing expected coverage");
  }

  async function zero() {
    await search("4 of 5");
    check(status().includes("No matching rows in the receipts checked.") && !matches().length,
      "Unsaved source contributed a match");
    $("#closeDestination").click();
  }

  async function discovery() {
    await until(() => $(".openHistory") && !$("#showHistory").disabled, "No saved history");
    const start = $("#findRecurring");
    check(start?.getClientRects().length && !status(), "Missing on-demand recurring destinations");
    start.click();
    await until(() => $(".recurringHost"), "Missing recurring results");
    const cards = all(".recurringItem");
    check(cards.length === 2 && status().startsWith("4 of 5 receipts checked."), "Wrong overview coverage");
    check(cards[0].innerText.includes("2 page hostnames · 3 receipts · 4 rows") &&
      cards[1].innerText.includes("2 page hostnames · 4 receipts · 8 rows"), "Wrong recurring counts");
    check(!text("#destinationResults").includes("excluded.test"), "Invalid hostname leaked");
    $(".recurringHost").click();
    await until(() => matches().length === 3, "Missing saved host details");
    check(text("#destinationResults").includes("No reviewed provider"), "Missing unknown provider");
    await detail(0, 7, [5]);
    check(text("#destinationDetail").includes("Find on this page"), "Missing live guidance");
    $("#destinationDetail button").click();
    await until(() => !$("#destinationResults").hidden, "Missing result return");
    $("#backRecurring").click();
    await until(() => document.activeElement === $(".recurringHost"), "Lost discovery focus");
    $("#closeDestination").click();
    check(cleared() && document.activeElement === start, "Close lost recurring trigger");
    offline();
  }

  async function openSource() {
    await discovery();
    const open = '.openHistory[aria-label^="Open snapshot 9 "]';
    await until(() => $(open), "Missing saved source");
    $(open).click();
    await until(() => $("#groups .card"), "Missing destination cards");
    const card = all("#groups .card").find(c => c.querySelector(".host").textContent === "media.test");
    card.querySelector("summary").click();
    check(find() && $("#destinationHistory").hidden && !status(), "Search must be opt-in");
  }

  async function detail(index, id, rows) {
    const button = matches()[index];
    button.click();
    await until(() => $(".destinationRows a"), "Missing evidence");
    const panel = $("#destinationDetail");
    check(panel.querySelector("h3").textContent.endsWith("Receipt " + id), "Wrong receipt");
    check(/Issued .* UTC · Expires .* UTC/.test(panel.innerText), "Missing UTC bounds");
    const saved = await SnapshotHistory.read(id);
    const refs = all("#destinationDetail code").map(el => el.textContent);
    check(refs[0] === saved.checkpoint && refs[1] === saved.fingerprint, "Wrong signature references");
    const links = all(".destinationRows a");
    check(links.length === rows.length && panel.querySelectorAll("tbody tr").length === rows.length,
      "Unexpected evidence rows");
    for (const [i, row] of rows.entries()) {
      check(links[i].textContent === "Row " + row, "Wrong signed position");
      links[i].click();
      const tr = panel.querySelectorAll("tbody tr")[i];
      await until(() => document.activeElement === tr, "Row did not receive focus");
      check(+tr.dataset.row === row && tr.cells[0].textContent.startsWith("#" + row + " · ") &&
        tr.cells[2].innerText.includes("allow") && tr.cells[3].innerText.includes(id === 7 ? "Failed" : "HTTP 200"),
        "Wrong row, policy or outcome");
    }
    if (id === 7) check(panel.innerText.includes("failed request can still reach a server"), "Missing failure caveat");
  }

  async function example() {
    await until(() => status() === "4 of 5 receipts checked.", "Missing five-save search");
    const panel = $("#destinationHistory");
    check(text("#destinationTitle") === "media.test" && !panel.textContent.includes("excluded.test"),
      "Wrong target or invalid site disclosed");
    for (const message of ["1 unavailable", "1 checked receipt with partial coverage", "time ranges overlap",
      "how many visits", "who received data", "whether sites linked your activity"]) {
      check(panel.innerText.includes(message), "Missing warning about " + message);
    }
    check(all(".destinationCounts > div").map(e => e.textContent).join() ===
      "3 matching receipts,2 page hostnames,4 matching rows", "Wrong totals");
    check(all(".destinationGroup h3").map(e => e.textContent).join() === "other.test,shop.test", "Wrong grouping");
    const expected = [[7,[5]], [12,[3]], [9,[2,4]]];
    check(matches().length === expected.length, "Unexpected match buttons");
    for (const [i, [id, rows]] of expected.entries()) {
      const button = matches()[i];
      const label = "Receipt " + id + (id === 9 ? " · Source" : "") + " · " +
        (id === 9 ? "Rows 2 and 4" : "Row " + rows[0]);
      check(button.closest(".destinationMatch").textContent.startsWith(label), "Wrong source or row label");
      check(button.closest(".destinationGroup").querySelector("h3").textContent ===
        (id === 7 ? "other.test" : "shop.test"), "Wrong page for match");
      await detail(i, id, rows);
      $("#destinationDetail button").click();
      await until(() => document.activeElement === button, "Back lost match focus");
    }
    $("#closeDestination").click();
    check(document.activeElement === find(), "Close lost destination focus");
  }

  function cleared() {
    return $("#destinationHistory").hidden && !text("#destinationResults") &&
      !text("#destinationDetail") && !status() && !text("#destinationTitle");
  }

  async function withdrawn() {
    await until(() => cleared() && /changed or expired/.test(text("#historyStatus")),
      "Old results survived a history change");
  }

  // Hold verification for a different receipt from the source, so the
  // search has read the entire store before we cancel or advance the clock.
  async function suspendSearch(expireAt) {
    const {signature} = await SnapshotHistory.read(7);
    const gate = Promise.withResolvers();
    const verify = crypto.subtle.verify;
    let pending;
    crypto.subtle.verify = function(...args) {
      const hex = Array.from(args[2], b => b.toString(16).padStart(2, "0")).join("");
      if (hex !== signature) return verify.apply(this, args);
      pending = gate.promise.then(() => verify.apply(this, args));
      return pending;
    };
    try {
      find().click();
      await until(() => pending, "Verification did not start");
      check(status().includes("Close to cancel"), "Missing cancellation notice");
      if (!expireAt) {
        $("#closeDestination").click();
        check(cleared() && document.activeElement === find(), "Close waited for verification");
      } else {
        window.Date.now = () => expireAt;
      }
    } finally {
      crypto.subtle.verify = verify;
      gate.resolve();
    }
    await pending;
    if (!expireAt) {
      await SnapshotHistory.list(); // Let pending verification continuations run.
      check(cleared(), "Cancelled search returned");
    } else await withdrawn();
  }

  async function lifecycle() {
    const initial = await SnapshotHistory.list();
    await example();
    await suspendSearch();
    check(JSON.stringify(initial) === JSON.stringify(await SnapshotHistory.list()),
      "Search changed local history");
    // Marionette has its own global Date. Advance only the extension window.
    const now = window.Date.now;
    try {
      // Let the actual expiry timer run, keeping the final 100 ms on the
      // inspector's clock until the detail has been verified and focused.
      const expires = initial.find(r => r.id === 12).expires;
      window.Date.now = () => expires - 100;
      await search("4 of 5");
      await detail(1, 12, [3]);
      window.Date.now = () => expires;
      await withdrawn();
      await search("3 of 4");
      check(matches().length === 2, "Expired detail returned");
      $("#closeDestination").click();
      await suspendSearch(initial.find(r => r.id === 13).expires);
    } finally {
      window.Date.now = now;
    }
    await search("2 of 3");
    await detail(0, 7, [5]);
  }

  async function remove(clearAll) {
    if ($("#historyPanel").hidden) $("#showHistory").click();
    const selector = clearAll ? "#clearHistory" : '[aria-label="Delete snapshot 7"]';
    await until(() => $(selector)?.getClientRects().length && !$("#showHistory").disabled, "Missing deletion control");
    $(selector).click();
    check($("#deleteDialog").open, "Missing deletion confirmation");
    $("#confirmDelete").click();
    await until(() => !$("#showHistory").disabled && $("#historyList").children.length === (clearAll ? 0 : 2),
      "Delete did not finish");
  }

  const announcements = [];
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.textContent) announcements.push(node.textContent);
      }
    }
  });

  async function afterDelete() {
    await withdrawn();
    await search("1 of 2");
    check(matches().length === 1 && !text("#destinationHistory").includes("other.test"),
      "Deleted match survived");
    await detail(0, 9, [2,4]);
    observer.observe($("#historyStatus"), {childList:true});
  }

  async function afterClear() {
    await until(() => cleared() && $("#report").hidden && !$("#groups .card") &&
      /expired or was removed/.test(text("#historyStatus")), "Saved source survived Clear");
    observer.disconnect();
    check(announcements.length === 1 && announcements[0] === text("#historyStatus"),
      "Clear must announce only the removal of the saved source");
    check(document.activeElement === $("#historyStatus"), "Clear lost status focus");
    offline();
  }

  async function saveLive() {
    check(!(await SnapshotHistory.list()).length, "Clear left a save");
    $("#saveHistory").click();
    await until(() => $(".openHistory") && !$("#showHistory").disabled, "Live Save did not finish");
    await search("1 of 1");
    check(matches().length === 1 && text(".destinationMatch strong").includes("Source") &&
      text(".destinationGroup h3") === "localhost" && text("#destinationTitle") === "127.0.0.1",
      "Missing live loopback match");
    check((await SnapshotHistory.list()).length === 1, "Unexpected additional save");
    offline();
  }

  // Exercise full-capacity disclosure, paging and invalidation with synthetic
  // records. Report aggregate times only. No timing assertion on shared CI.
  async function capacity(browser, spread) {
    await SnapshotHistory.remove((await SnapshotHistory.list()).map(r => r.id));
    const time = new Date(Date.now()-10000).toISOString();
    for (let i = 0; i < 30; i++) {
      const events = Array.from({length:200}, (_,n) => ({
        kind:"request", host:spread ? "h" + (i%15*200+n) + ".test" : "js.stripe.com",
        method:"GET", type:"script", time, outcome:"completed", status:200
      }));
      const receipt = await Receipts.create({site:"page"+i+".test", browser, mode:"standard",
        version:"0.14.0", policyVersion:"standard-1", identificationVersion:1,
        fullHostAccess:true, partial:false, instrumented:true, dropped:0, events});
      await SnapshotHistory.save(receipt,1);
    }
    if ($("#historyPanel").hidden) $("#showHistory").click();
    else { $("#showHistory").click(); $("#showHistory").click(); }
    await until(() => all(".openHistory").length === 30 && !$("#showHistory").disabled, "History incomplete");
    const history = window.SnapshotHistory;
    let start, end;
    const timed = async options => {
      start = performance.now();
      const result = await history.recurring(options);
      end = performance.now();
      return result;
    };
    window.SnapshotHistory = {...history, recurring:timed};
    try {
      const ready = new Promise((resolve,reject) => {
        const observer = new MutationObserver(() => {
          if (!$(".recurringHost")) return;
          observer.disconnect();
          clearTimeout(timer);
          resolve(performance.now());
        });
        const timer = setTimeout(() => { observer.disconnect(); reject(Error("Missing results")); }, 10000);
        observer.observe($("#destinationResults"),{childList:true});
      });
      $("#findRecurring").click();
      const drawn = await ready;
      if (spread) {
        check(all(".recurringHost").length === 20 && status().includes("of 3000 destinations"), "Pagination");
        $(".recurringPage button:last-child").click();
        check(!$(".recurringHost") || $(".recurringHost").disabled, "Hosts remained selectable while changing page");
        await until(() => status().includes("21–40"), "Missing second page");
        const host = text(".recurringHost");
        $(".recurringHost").click();
        await until(() => $("#backRecurring"), "No detail for second page");
        $("#backRecurring").click();
        check(!matches().length || matches()[0].disabled, "Row selection raced the return to overview");
        await until(() => status().includes("21–40") && document.activeElement?.textContent === host, "Lost page");
      } else {
        check(text(".recurringItem").includes("30 page hostnames · 30 receipts · 6000 rows"), "Missing rows");
        $(".recurringHost").click();
        await until(() => $(".provider"), "Missing provider");
        check(text(".provider").includes("Stripe") && all(".provider a").length === 2 &&
          all(".provider a").every(link => link.rel.includes("noreferrer") && link.protocol === "https:"),
          "Unsourced provider");
      }
      const rows = await history.list();
      await history.remove([rows[0].id]);
      await withdrawn();
      await history.remove(rows.map(row => row.id));
      offline();
      return [Math.round(end-start), Math.round(drawn-end)];
    } finally {
      window.SnapshotHistory = history;
    }
  }

  return {capacity, seed, zero, openSource, lifecycle, remove, afterDelete, afterClear, saveLive};
})();
