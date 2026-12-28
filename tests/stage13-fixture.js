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
    check(status().includes("No matching rows in the receipts checked.") && !matches().length && !$("#reviewEvidence"),
      "Unsaved source contributed a match");
    $("#closeDestination").click();
  }

  async function review() {
    const button = $("#reviewEvidence");
    check(button?.textContent === "Review request evidence" && button.getAttribute("aria-expanded") === "false",
      "Missing opt-in request evidence");
    button.click();
    await until(() => $(".evidenceGroup") && button.getAttribute("aria-expanded") === "true", "Missing breakdown");
    return button;
  }

  async function chooseCount(group, key, expected) {
    const button = group.querySelector('[data-bucket="' + key + '"]');
    check(button?.querySelector("strong")?.textContent === String(expected), "Wrong count for " + key);
    button.click();
    await until(() => button.getAttribute("aria-expanded") === "true" && $(".evidenceRef"), "Missing references");
    check(document.activeElement === button || $("#evidenceLinks").contains(document.activeElement), "Lost count focus");
    return all(".evidenceRef");
  }

  async function original(button, id, row, facts = [], explanation = []) {
    check(button.textContent === "Receipt " + id + " · Row " + row, "Incorrect receipt or row reference");
    button.click();
    await until(() => document.activeElement === $("#destinationDetail tr[data-row='" + row + "']"),
      "Wrong row focus for receipt " + id);
    check(text("#destinationDetail h3").endsWith("Receipt " + id), "Wrong original receipt");
    check(all("#destinationDetail tbody tr").length === 1, "Unrelated rows appeared in a filtered detail");
    check(!$("#destinationDetail a[href]"), "Filtered row can be copied into a URL");
    for (const fact of facts) check(document.activeElement.innerText.includes(fact), "Row omitted " + fact);
    check(all(".rowExplanation dt").map(e => e.textContent).join() === [
      "What did the browser record?", "What could that reveal?", "What is unknown?", "What can I check?"
    ].join() && all(".rowExplanation dd").every(e => e.textContent), "Missing explanation");
    for (const part of explanation) check(text(".rowExplanation").includes(part), "Explanation omitted " + part);
    $("#destinationDetail button").click();
    await until(() => document.activeElement === button, "Lost row link focus");
  }

  async function reviewExample() {
    const open = await review();
    const groups = all(".evidenceGroup");
    check(groups.length === 2 && groups[0].innerText.includes("other.test") && groups[1].innerText.includes("shop.test"),
      "Check each page separately");
    check(text("#evidenceReview").includes("3 completed") && text("#evidenceReview").includes("1 failed") &&
      !text("#evidenceReview").includes("HTTP 200") && !text("#evidenceReview").includes("sub.media.test"),
      "Misleading outcome summary");
    const [failed] = await chooseCount(groups[0], "failed", 1);
    await original(failed, 7, 5);
    const completed = await chooseCount(groups[1], "completed", 3);
    check(completed.map(b => b.textContent).join() ===
      "Receipt 12 · Row 3,Receipt 9 · Row 2,Receipt 9 · Row 4", "Incorrect completed references");
    await original(completed[2], 9, 4);
    check(!$("#evidenceReview [data-bucket=response]") && !$("#evidenceReview [data-bucket=prepared]"),
      "Inferred stages from HTTP status");
    await chooseCount(groups[1], "noStage", 3);
    open.click();
    await until(() => !$(".evidenceGroup") && document.activeElement === open, "Review did not close");
    offline();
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
    await reviewExample();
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
    await openNine();
  }

  async function openNine() {
    const open = '.openHistory[aria-label^="Open snapshot 9 "]';
    await until(() => $(open), "Missing saved source");
    $(open).click();
    await until(() => $("#groups .card") && !$("#showHistory").disabled, "Missing destination cards");
    const card = all("#groups .card").find(c => c.querySelector(".host").textContent === "media.test");
    card.querySelector("summary").click();
    check(find() && $("#destinationHistory").hidden && !status(), "Search must be opt-in");
  }

  async function choosePage(site) {
    const group = all(".destinationGroup").find(g => g.querySelector("h3").textContent === site);
    const toggle = group?.querySelector(".compareSaves");
    check(toggle?.textContent === "Compare two saves", "Missing Compare two saves for " + site);
    toggle.click();
    await until(() => group.querySelector("#saveA") && group.querySelector("#saveB"), "Missing selectors");
    for (const id of ["#saveA", "#saveB"]) {
      check(!$(id).value && $(id).labels.length, "Missing empty labelled choice");
    }
    check($("#compareSelected").disabled, "Cannot compare empty choices");
  }

  function setSave(side, id) {
    const select = $("#save" + side);
    select.value = String(id);
    select.dispatchEvent(new Event("change", {bubbles:true}));
  }

  async function compare(a, b) {
    setSave("A", a);
    setSave("B", b);
    check(!$(".pairGroup") && !$(".pairRef"), "Old comparison survived a changed selection");
    check(!$("#compareSelected").disabled, "Available pair disabled");
    $("#compareSelected").click();
    await until(() => $(".pairGroup"), "Missing comparison");
    return all(".pairGroup");
  }

  async function pairCount(group, side, key, count) {
    const button = group.querySelector('[data-side="' + side + '"] [data-bucket="' + key + '"]');
    check(button?.querySelector("strong")?.textContent === String(count), "Wrong pair count for " + key);
    button.click();
    await until(() => button.getAttribute("aria-expanded") === "true" && $(".pairRef"), "Missing pair references");
    check($("#pairLinks").contains(document.activeElement), "Pair references did not receive focus");
    return all(".pairRef");
  }

  async function compareSaves() {
    await until(() => $(".openHistory") && !$("#showHistory").disabled, "Missing saves");
    const originals = async () => JSON.stringify(await Promise.all([9,12].map(id => SnapshotHistory.read(id))));
    const signed = await originals();
    $("#findRecurring").click();
    await until(() => $(".recurringHost"), "Missing overview");
    $(".recurringHost").click();
    await until(() => matches().length === 3, "Missing recurring host matches");
    check(!$("#saveA") && !$(".destinationMatch .compareSaves"), "Choices must be separate and opt-in");
    await choosePage("other.test");
    check(/only one|at least two/i.test(text(".destinationGroup")), "One save needs an explanation");
    await choosePage("shop.test");
    check(all("#saveA option").map(o => o.value).join() === ",13,12,9", "Wrong choice order or scope");
    check(/No matching rows recorded/.test(text("#saveA option[value='13']")) &&
      /partial/i.test(text("#saveA option[value='9']")) && /Issued .* UTC.*Expires .* UTC/.test(text("#saveA")),
      "Missing coverage or time label");
    setSave("A", 9);
    setSave("B", 9);
    check($("#compareSelected").disabled && /different/i.test(status()), "Identical saves allowed");
    const [group] = await compare(9,12);
    check(status().startsWith("4 of 5 receipts checked.") && /1 unavailable/.test(text("#destinationResults")),
      "Lost whole-search coverage");
    check(/partial/i.test(text("#pairResults")) && /overlap/i.test(text("#pairResults")) &&
      /Count or outcome changed/.test(group.innerText) && !/sub\.media/.test(group.innerText), "Wrong pair limits");
    for (const [side,id,rows] of [["a",9,[2,4]],["b",12,[3]]]) {
      for (const key of ["total","completed","noStage"]) {
        const refs = await pairCount(group, side, key, rows.length);
        check(refs.length === rows.length, "Extra pair rows");
        for (const [i,row] of rows.entries()) await original(refs[i], id, row, ["HTTP 200"]);
      }
    }
    const [zero] = await compare(12,13);
    check(await originals() === signed, "Viewing a comparison changed the signed originals");
    const absent = zero.querySelector('[data-side="b"]');
    check(zero.innerText.includes("Only recorded in A") && absent.innerText.includes("No matching rows recorded") &&
      !absent.querySelector("button,a"), "Zero is not an unavailable receipt or a link");
    // Hold a finished comparison past a selection change.
    const history = window.SnapshotHistory, gate = Promise.withResolvers();
    let pending;
    window.SnapshotHistory = {...history, compareDestination:async (...args) => {
      const data = await history.compareDestination(...args);
      pending = gate.promise.then(() => data);
      return pending;
    }};
    try {
      setSave("A", 9);
      $("#compareSelected").click();
      await until(() => pending, "Comparison did not start");
      check(!$("#saveA").disabled, "Cannot change pending selection");
      setSave("A", 12);
    } finally {
      window.SnapshotHistory = history;
      gate.resolve();
    }
    await pending;
    await SnapshotHistory.list();
    check(!$(".pairGroup"), "Stale pair returned");
    $("#backRecurring").click();
    await until(() => $(".recurringHost") && !$("#saveA"), "Back retained choices");
    $("#closeDestination").click();
    await openNine();
    await search("4 of 5");
    await choosePage("shop.test");
    const [reverse] = await compare(13,9);
    check(reverse.innerText.includes("Only recorded in B"), "Wrong source-route comparison");
    const links = await pairCount(reverse,"b","total",2);
    await original(links[1],9,4);
    check(!/media|shop|receipt/i.test(location.href), "Comparison leaked into the URL");
    $("#closeDestination").click();
    check(cleared() && document.activeElement === find(), "Close retained comparison");
    $("#showHistory").click();
    await until(() => $(".openHistory") && !$("#showHistory").disabled, "Missing saves after close");
    offline();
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
    await reviewExample();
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

  // Run in an empty disposable store. A POST can fail even after a response
  // starts. A redirect can come from cache. Neither implies delivery.
  async function seedMixed(browser) {
    const history = window.SnapshotHistory;
    check(!(await history.list()).length, "Expected an empty profile");
    const host = "objects.test";
    const base = {time:new Date(Date.now()-5000).toISOString(), host, kind:"request",
      method:"GET", type:"image", outcome:"redirected", fromCache:true, status:307};
    const save = async (site, events) => history.save(await Receipts.create({
      site, browser, mode:"standard", version:"0.15.0", policyVersion:"standard-1", identificationVersion:1,
      fullHostAccess:true, partial:false, instrumented:true, dropped:0, events
    }),1);
    const first = await save("first.test", [base, {kind:"request", time:base.time, host,
      method:"POST", type:"xmlhttprequest", outcome:"failed", sendStage:true, responseStage:true}]);
    const long = ("very-long-name".repeat(4) + ".").repeat(4) + "test";
    const second = await save(long, [{...base, outcome:"completed", fromCache:false, status:404},
      {...base, outcome:"completed", fromCache:false, status:200},
      {...base, outcome:"unconfirmed", responseStage:true, status:200}]);
    const other = await save("unrelated.test", [{...base, host:"unrelated.test"}]);
    return {first, second, other, long};
  }

  async function mixed(browser) {
    const history = window.SnapshotHistory;
    const {first, second, other, long} = await seedMixed(browser);
    async function inspect(count = 3) {
      if (!$("#historyPanel").hidden) $("#showHistory").click();
      $("#showHistory").click();
      await until(() => all("#historyList > li").length === count && !$("#showHistory").disabled, "Missing mixed history");
      $("#findRecurring").click();
      await until(() => $(".recurringHost"), "Missing mixed destination");
      $(".recurringHost").click();
      await until(() => $("#reviewEvidence"), "Missing review for mixed receipt");
      if (count !== 3) return;
      await review();
      const groups = all(".evidenceGroup");
      check(groups.length === 3 && groups[2].textContent.includes(long), "Long hostname or group missing");
      return groups;
    }
    let groups = await inspect();
    const [cached] = await chooseCount(groups[2], "cache", 1);
    await original(cached, second, 3, ["Unconfirmed", "Response started", "Cache reported"], ["unknown"]);
    const completed = await chooseCount(groups[2], "completed", 2);
    await original(completed[0], second, 1, ["HTTP 404"], ["HTTP error"]);
    await original(completed[1], second, 2, ["HTTP 200"]);
    for (const [i,key] of [[0,"redirected"],[0,"cache"],[0,"noStage"],[1,"failed"],[1,"prepared"],[1,"response"]]) {
      const [ref] = await chooseCount(groups[i], key, 1);
      await original(ref, first, i+1, [], i ?
        ["POST to objects.test", "Prepared to send", "Response started", "Failed", "Some data may have passed.",
          "contents", "shield"] : ["Redirected", "cached", "HTTP 307", "no new transfer"]);
    }
    // Substitute a different bucket after real verification. Never reveal
    // another row in place of the one selected.
    const [ref] = await chooseCount(groups[0], "cache", 1);
    window.SnapshotHistory = {...history, readMatch:async (...args) => {
      const data = await history.readMatch(...args);
      data.entries[0].fromCache = false;
      return data;
    }};
    try {
      ref.click();
      await withdrawn();
    } finally { window.SnapshotHistory = history; }

    // Even a correct row must never appear under a different page hostname.
    window.SnapshotHistory = {...history, findDestination:async (...args) => {
      const result = await history.findDestination(...args);
      result.groups[0].site = "wrong.test";
      return result;
    }};
    try {
      groups = await inspect();
      const [wrongSite] = await chooseCount(groups[0], "redirected", 1);
      wrongSite.click();
      await withdrawn();
    } finally { window.SnapshotHistory = history; }

    groups = await inspect();
    const [again] = await chooseCount(groups[1], "response", 1);
    // A concurrent raw edit can keep the checkpoint and evade notification.
    // Make it after the read, before the last whole-set check.
    window.SnapshotHistory = {...history, readMatch:async (...args) => {
      const data = await history.readMatch(...args);
      await new Promise((resolve,reject) => {
        const req = indexedDB.open("transparency-engine-history",1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result, tx = db.transaction("snapshots","readwrite");
          const store = tx.objectStore("snapshots"), read = store.get(other);
          read.onsuccess = () => {
            read.result.receipt.snapshot.events[0].status = 302;
            store.put(read.result);
          };
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      return data;
    }};
    try {
      again.click();
      await withdrawn();
    } finally { window.SnapshotHistory = history; }

    // Keep the facilitator data independent. Only the automated run adds a
    // second save of the long page and exercises status-specific links.
    const {snapshot} = await history.read(second);
    const events = structuredClone(snapshot.events);
    events[0].status = 200;
    events[0].sendStage = true;
    events[1].status = 500;
    events[1].responseStage = true;
    const third = await history.save(await Receipts.create({...snapshot,events}),1);
    await inspect(4);
    await choosePage(long);
    const [pair] = await compare(second,third);
    check(text("#pairResults").includes(long) && pair.innerText.includes("Observation counts differ") &&
      pair.innerText.includes("Count or outcome changed"), "Missing hostname, stage or status change");
    const before = await pairCount(pair, "a", "completed", 1);
    await original(before[0], second, 1, ["HTTP 404"], ["HTTP error"]);
    const prepared = await pairCount(pair, "b", "prepared", 1);
    await original(prepared[0], third, 1, ["HTTP 200"], ["Prepared to send"]);
    const after = await pairCount(pair, "b", "total", 3);
    await original(after[1], third, 2, ["HTTP 500"], ["Response started", "HTTP error"]);
    // Even a different HTTP status on the very same completed row is stale.
    window.SnapshotHistory = {...history, readMatch:async (...args) => {
      const data = await history.readMatch(...args);
      data.entries[1].status = 200;
      return data;
    }};
    try {
      after[1].click();
      await withdrawn();
    } finally { window.SnapshotHistory = history; }
    offline();
  }

  // Keep all 6,000 rows. The last group has 21 original references, with
  // mixed statuses in a different order, and only stage observations change.
  async function capacityPair(browser, time) {
    const history = window.SnapshotHistory, site = "pair.test";
    const rows = await history.list();
    await history.remove(rows.slice(0,2).map(r => r.id));
    await withdrawn();
    const ids = [];
    for (const b of [false,true]) {
      const events = Array.from({length:200}, (_,i) => {
        const entry = {kind:"request",host:"js.stripe.com",method:"GET",time,outcome:"completed"};
        if (i < 179) return {...entry,type:"asset" + (i%20),status:b ? 404 : 200};
        return {...entry,type:"script",status:i === (b ? 199 : 179) ? 404 : 200, responseStage:b};
      });
      ids.push(await history.save(await Receipts.create({site,browser,mode:"standard",
        version:"0.16.0",policyVersion:"standard-1",identificationVersion:1,fullHostAccess:true,
        partial:false,instrumented:true,dropped:0,events}),1));
    }
    $("#showHistory").click();
    await until(() => all(".openHistory").length === 30 && !$("#showHistory").disabled, "Missing pair saves");
    $("#findRecurring").click();
    await until(() => $(".recurringHost"), "Missing capacity overview");
    $(".recurringHost").click();
    await until(() => matches().length === 30, "Missing full destination search");
    await choosePage(site);
    let start, end;
    window.SnapshotHistory = {...history,compareDestination:async (...args) => {
      start = performance.now();
      const data = await history.compareDestination(...args);
      end = performance.now();
      return data;
    }};
    try {
      const ready = new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!$(".pairGroup")) return;
          observer.disconnect();
          resolve(performance.now());
        });
        observer.observe($("#pairResults"),{childList:true});
      });
      const first = await compare(...ids);
      const drawn = await ready;
      check(first.length === 20, "Missing comparison group limit");
      $("#pairResults > .evidencePages button:last-child").click();
      await until(() => all(".pairGroup").length === 1 && document.activeElement === $("#pairResults h4"),
        "Missing group 21 or focus");
      const group = $(".pairGroup");
      check(group.innerText.includes("Same count and outcomes") &&
        group.innerText.includes("Observation counts differ"), "Independent stage changes missing");
      check((await pairCount(group,"b","total",21)).length === 20, "Missing reference limit");
      $("#pairLinks .evidencePages button:last-child").click();
      await until(() => all(".pairRef").length === 1 && document.activeElement === $("#pairLinks h5"),
        "Missing reference 21 or focus");
      const last = $(".pairRef");
      await original(last,ids[1],200,["HTTP 404","Response started"]);
      check(last === $(".pairRef") && group === $(".pairGroup"), "Back lost comparison pages");
      return [Math.round(end-start), Math.round(drawn-end)];
    } finally { window.SnapshotHistory = history; }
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
    let start, end, reviewed, pairTiming = [null,null];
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
        const before = performance.now();
        await review();
        reviewed = Math.round(performance.now()-before);
        check(all(".evidenceGroup").length === 20, "Group page limit");
        $("#evidenceReview > .evidencePages button:last-child").click();
        await until(() => all(".evidenceGroup").length === 10, "Missing final groups");
        const group = $(".evidenceGroup");
        const first = await chooseCount(group, "completed", 200);
        check(first.length === 20, "Row page limit");
        $("#evidenceLinks .evidencePages button:last-child").click();
        await until(() => text(".evidenceRef").endsWith("Row 21"), "Wrong next row page");
        const ref = $(".evidenceRef");
        await original(ref, Number(ref.textContent.split(" ")[1]), 21);
        check(group === $(".evidenceGroup") && $(".evidenceRef") === ref, "Back lost pagination");
        window.SnapshotHistory = history;
        pairTiming = await capacityPair(browser,time);
      }
      const rows = await history.list();
      await history.remove([rows[0].id]);
      await withdrawn();
      await history.remove(rows.map(row => row.id));
      offline();
      return [Math.round(end-start), Math.round(drawn-end), reviewed ?? null, ...pairTiming];
    } finally {
      window.SnapshotHistory = history;
    }
  }

  return {capacity, seedMixed, mixed, seed, zero, compareSaves, openSource, lifecycle, remove, afterDelete, afterClear, saveLive};
})();
