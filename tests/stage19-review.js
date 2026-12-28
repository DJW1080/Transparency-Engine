// Evaluated only by the installed browser tests. Keep failure labels static.
async function markedRequests({task, secrets, legacyFirefox = false, exercise = "replace"}) {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok, message) => { if (!ok) throw Error("Stage 19: " + message); };
  async function until(condition, message) {
    const deadline = performance.now() + 8000;
    do {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < deadline);
    check(false, message);
  }
  const multi = exercise === "multi";
  const off = exercise === "off";
  const period = id => id < 3 && !multi ? "Before the mark" : "After the mark";
  const host = id => id % 2 ? "localhost" : "127.0.0.1";
  const status = id => id % 2 ? "HTTP 307" : "HTTP 200";
  const review = $("#traceReview");
  const filter = $("#filter");
  const rows = () => all("#traceReview [data-row]");
  const row = id => $('#traceReview [data-row="' + id + '"]');
  const countButton = (first, side) => $('#comparisonRows [data-first="' + first + '"][data-period="' + side + '"]');
  const control = name => $('#traceReview [data-review="' + name + '"]');
  function checkDOM() {
    const inputs = all("input,textarea,select").filter(el => el !== $("#testAddress")).map(el => el.value);
    const data = document.documentElement.outerHTML + location.href + JSON.stringify(inputs);
    check(!secrets.some(secret => data.includes(secret)) &&
      !/te-[0-9a-f]{32}|probe=|\/review-(?:keep|strip|hash|end)/i.test(data), "private data in page");
  }
  function click(el) {
    check(el?.getClientRects().length && !el.disabled, "missing control");
    el.focus();
    el.click();
    checkDOM();
  }
  function checkRows(ids) {
    const buttons = rows();
    check(buttons.length === ids.length && ids.every((id, i) => Number(buttons[i].dataset.row) === id),
      "wrong original rows or order");
  }
  function checkCoverage(panel) {
    check(panel?.innerText.includes("Coverage was incomplete") === legacyFirefox &&
      (!legacyFirefox || panel.innerText.includes("Watch coverage")), "wrong document coverage");
  }
  function checkNotes(panel, ids) {
    const text = panel.innerText;
    const exact = ids.filter(id => id !== 4).length;
    const hash = ids.includes(4) && !multi && !off;
    const negative = ids.includes(4) && (multi || off);
    check((exact ? text.includes(exact + " address match") :
      !/address match/i.test(text)) && text.includes("1 SHA-256 match") === hash &&
      text.includes(off ? "No exact query match" : "1 checked without a match") === negative,
      "incorrect period breakdown");
    if (off) check(!text.includes("SHA-256"), "disabled hash result");
  }
  function checkObservation(id, detail = false) {
    const text = (detail ? $("#traceReview .reviewDetail") : row(id)?.closest("li"))?.innerText;
    check(text?.includes("Row " + id) && text.includes(host(id)) && text.includes(status(id)) &&
      text.includes(period(id)), "row identity, period or outcome");
    const negative = id === 4 && (multi || off);
    check(text.includes("Test address matched") === (id !== 4) &&
      text.includes("SHA-256 matched") === (id === 4 && !negative) &&
      !text.includes("Address and SHA-256 matched"), "wrong query result");
    if (negative) check(text.includes(detail ? "No complete query value" :
      off ? "No exact query match" : "No match in checked query values"), "missing checked negative");
    if (detail) check(text.includes("Prepared to send"), "missing original send stage");
    if (off) check(!text.includes("SHA-256"), "hash in address-only observation");
  }
  if (task === "mark" || task === "compare") {
    const count = task === "compare" ? 4 : multi ? 0 : 2;
    await until(() => {
      const requests = all("#events button.request").reverse();
      return requests.length === count && requests.every((button, i) => button.innerText.includes(status(i + 1)));
    }, "redirect outcomes missing");
    check(all("#events button").length === count, "unexpected page reports");
    if (count) {
      click($("#events button.request"));
      click($("#details [data-review=steps]"));
      checkRows([count - 1, count]);
      click(control("close"));
    }
    if (task === "mark") {
      click($("#mark"));
      return true;
    }
    filter.value = "read";
    filter.dispatchEvent(new Event("change"));
    click($("#finish"));
    check(!$("#events button") && all("#comparisonRows tr").length === 2, "filtered comparison");
    check(all("#comparisonRows button[data-first][data-period]").length === (multi ? 2 : 4),
      "missing period controls");
    checkCoverage($("#comparisonCoverage"));
    if (off) check($("#comparisonScope").innerText.includes("Exact address only") &&
      !$("#comparison").innerText.includes("SHA-256"), "wrong address-only scope");
    for (const first of [1, 2]) {
      const group = countButton(first, "after")?.closest("tr");
      check(group?.cells[0].innerText.includes(host(first)) && /GET.*image/i.test(group.cells[0].innerText),
        "wrong destination group");
      for (const side of ["before", "after"]) {
        const cell = group.cells[side === "before" ? 1 : 2];
        const ids = side === "before" ? multi ? [] : [first] : multi ? [first, first + 2] : [first + 2];
        if (!ids.length) {
          check(!cell.querySelector("button") && cell.innerText.trim() === "0", "zero must be plain text");
          continue;
        }
        const button = countButton(first, side);
        check(cell.contains(button) && button.innerText.trim() === String(ids.length) &&
          button.getAttribute("aria-label")?.includes(period(ids[0])), "wrong total or period label");
        checkNotes(cell, ids);
      }
    }
    return true;
  }
  if (task === "inspect") {
    // Only the receiver contributes to these totals. Each chain reaches back
    // to its own first host, never to the preceding visit to the receiver.
    for (const side of multi ? ["after"] : ["before", "after"]) {
      const button = countButton(2, side);
      const ids = multi ? [2, 4] : side === "before" ? [2] : [4];
      click(button);
      checkRows(ids);
      checkNotes($("#traceReview .periodSummary"), ids);
      checkCoverage(review);
      check(review.innerText.includes(period(ids[0])) && review.innerText.includes("Through row 4") &&
        !control("refresh") && $("#reviewDestinations").disabled, "unfixed or competing review");
      if (off) check(review.innerText.includes("Exact address only"), "missing address-only review scope");
      for (const id of ids) {
        checkObservation(id);
        click(row(id));
        checkObservation(id, true);
        click(control("steps"));
        checkRows([id - 1, id]);
        for (const step of [id - 1, id]) {
          checkObservation(step);
          click(row(step));
          checkObservation(step, true);
          click(control("back"));
          check(document.activeElement === row(step), "lost step focus");
        }
        click(control("back"));
        check(document.activeElement === control("steps"), "lost request focus");
        click(control("back"));
        checkRows(ids);
        check(document.activeElement === row(id), "lost original row focus");
      }
      click(control("close"));
      check(review.hidden && document.activeElement === button && filter.value === "read" &&
        !$("#events button"), "lost period focus or filter");
    }
    click(countButton(2, "after"));
    return true;
  }
  if (task === "narrow") {
    check(innerWidth === 320 && review.getClientRects().length &&
      [$(".compareScroll"), ...all("#comparison th,#comparison td"), review].every(el =>
        el.scrollWidth <= el.clientWidth + 1), "comparison overflow at 320 CSS pixels");
    checkRows([4]);
    click(row(4));
    checkObservation(4, true);
    check(review.scrollWidth <= review.clientWidth + 1, "detail overflow");
    click(control("back"));
    check(document.activeElement === row(4), "lost focus after reflow");
    return true;
  }
  if (task === "erased") {
    checkRows(multi ? [2, 4] : [4]);
    const count = countButton(2, "after");
    const old = row(4);
    click($("#stop"));
    await until(() => $("#start").getClientRects().length, "Stop failed");
    count.click();
    old.click();
    check(review.hidden && !review.childElementCount && $("#comparison").hidden &&
      !$("#comparisonRows").childElementCount && !$("#events button") && !$("#testAddress").value,
      "Stop retained marked requests");
    checkDOM();
    return true;
  }
  if (task === "synthetic") {
    // Direct starts in a disposable log only. One chain crosses the mark,
    // followed by 20 unrelated requests. Only the final request matches.
    const live = $("#live");
    check(live.hidden && review.hidden, "synthetic exercise needs idle Trace");
    const scope = {tabId:3, frameId:0, documentId:"synthetic"};
    const reviewOptions = {test:true};
    const log = TraceLog.create({...scope, ...reviewOptions});
    const watch = {log, reviewOptions, until:Date.now() + 300000};
    const view = TraceReviewView.create(review, {
      status:$("#reviewStatus"), read:() => watch, name:e => e.host, resource:type => type,
      restoreComparison() {}, showRow(id, panel) { panel.append("Fictional row " + id); }
    });
    live.hidden = false;
    try {
      for (let id = 1; id <= 22; id++) {
        const value = id === 22 ? log.testAddress : "negative";
        const event = {...scope, requestId:"synthetic" + Math.max(id, 2), method:"GET", type:"image",
          url:"https://media.test/?probe=" + encodeURIComponent(value)};
        check(log.network(event, "start") && log.network({...event, statusCode:id === 1 ? 307 : 200},
          id === 1 ? "redirect" : "complete"), "synthetic start or outcome");
        if (id === 1) check(log.mark(), "synthetic mark");
      }
      check(log.finishComparison(), "synthetic comparison");
      view.openComparison(log.comparison, 1, "after");
      checkRows(Array.from({length:20}, (_, i) => i + 2));
      click(row(2));
      click(control("steps"));
      checkRows([1, 2]);
      check(row(1).closest("li").innerText.includes("Before the mark") &&
        row(2).closest("li").innerText.includes("After the mark"), "crossed mark lost period");
      click(control("back"));
      click(control("back"));
      click(control("requests1"));
      checkRows([22]);
      check(row(22).closest("li").innerText.includes("Test address matched"), "last match hidden");
      click(row(22));
      click(control("back"));
      checkRows([22]);
      check(document.activeElement === row(22), "lost page two focus");
    } finally {
      view.close();
      log.erase();
      live.hidden = true;
    }
    return true;
  }
  check(false, "unknown exercise");
}

if (typeof module !== "undefined") module.exports = markedRequests;
