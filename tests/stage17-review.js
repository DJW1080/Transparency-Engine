// External driver for the installed Trace page. Report static failure labels
// without the current address, observations or private document URL.
async (task, legacyFirefox = false) => {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok, message) => { if (!ok) throw Error("Stage 17: " + message); };
  async function until(condition, message) {
    const deadline = performance.now() + 8000;
    do {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < deadline);
    check(false, message);
  }
  function filter(kind) {
    $("#filter").value = kind;
    $("#filter").dispatchEvent(new Event("change"));
  }
  function click(selector, label) {
    const el = $(selector);
    check(el?.getClientRects().length && !el.disabled, "missing " + selector);
    if (label) check(el.textContent.trim() === label, "missing " + label);
    el.focus();
    el.click();
    checkRendered();
  }
  const review = $("#traceReview");
  const control = name => '#traceReview [data-review="' + name + '"]';
  const row = id => '#traceReview button[data-row="' + id + '"]';
  const entry = "#details [data-review=nearby]";
  const buttons = () => all("#traceReview button[data-row]");
  const detail = () => $("#traceReview .reviewDetail")?.innerText || "";
  const text = button => button.closest("li").innerText;
  const exact = "Test address matched";
  const none = "No exact query match";
  const anchor = () => $("#events [aria-pressed=true]")?.dataset.id;
  const empty = () => review.hidden && !review.childElementCount && !review.textContent.trim();

  const privateText = /te-[0-9a-f]{32}|example[.]invalid|trace-example|fixture-private|probe=|\/(?:hits|marker|review-(?:keep|strip|end))/i;
  function checkRendered() {
    check(!privateText.test(review.outerHTML + $("#details").outerHTML + location.href), "fixture data in review");
  }
  async function privateReview() {
    const api = globalThis.browser ?? chrome;
    const stores = await Promise.all([api.storage.local.get(null), api.storage.session.get(null)]);
    checkRendered();
    check(!/queryHint|testHint|reviewOptions|testAddress|traceReview|Test address matched|No exact query match|Review nearby requests/i.test(JSON.stringify(stores)) &&
      !privateText.test(JSON.stringify(stores)), "private observations in storage");
    check(!performance.getEntriesByType("resource").some(r => /^https?:/.test(r.name)),
      "Trace made a website request");
    return stores.map(store => Object.keys(store).sort().join()).join("|");
  }
  if (task === "open" || task === "action") {
    await until(() => $("#events button.request"), "no request to inspect");
    click("#events button.request");
    if (task === "action") {
      check(!$("#details [data-review]") && empty(), "review in Check one action");
      click("#stop");
    } else {
      click(entry);
      check(!review.hidden, "no review to withdraw");
    }
    return true;
  }
  if (task === "erased") {
    await until(() => $("#live").hidden, "live area still visible");
    check(empty() && !$("#reviewStatus").textContent && !$("#testAddress").value &&
      !$("#details").textContent && !$("#events button"), "review survived watch");
    return true;
  }

  if (task === "start") {
    await until(() => $("#start").getClientRects().length, "no new watch");
    click("#canvas");
    click("#email");
    click("#test");
    click("#start");
    await until(() => $("#testAddress").value, "generated address unavailable");
    return $("#testAddress").value;
  }
  if (task === "read") {
    await until(() => all("#events .read").length >= 2 && all("#events .call").length === 2 &&
      all("#events .request").filter(b => b.textContent.includes("HTTP 200")).length === 2,
      "missing pair observations");
    filter("read");
    click("#events .read:last-child");
    check($(entry)?.textContent === "Review nearby requests", "missing Review nearby requests");
    check($("#details").textContent.includes("Showing 2 of 2") &&
      all("#details [data-quick]").length === 2, "incorrect preview count");
    const quick = all("#details [data-quick]");
    check(quick.every(b => b.textContent.includes("Row " + b.dataset.quick)), "ambiguous preview labels");
    window.beforeReview = await privateReview();
    return true;
  }
  if (task === "pair") {
    const first = anchor();
    check($(entry).disabled, "review opener remained active");
    const original = $(control("close"));
    $(entry).click();
    check(original && original === $(control("close")), "second entry replaced the review");
    check(first && $("#filter").value === "read" && !$("#events .request"), "Reads filter changed");
    check(review?.getClientRects().length && review.closest("#live"), "missing review in live area");
    check(legacyFirefox === review.innerText.includes("Coverage was incomplete"), "wrong identity coverage");
    check(review.getAttribute("aria-label") && $("#reviewStatus")?.getAttribute("role") === "status",
      "unlabelled review or missing status");
    check(all("#traceReview [data-host]").length === 1 && /1 exact test-address match/.test(review.innerText),
      "expected a single destination and match");
    click('#traceReview [data-host="localhost"]');
    const pair = buttons();
    check(pair.length === 2 && pair.every(b => /GET/.test(text(b)) && /HTTP 200/.test(text(b))),
      "both successful GETs must remain available");
    check(text(pair[0]).includes(none) && !text(pair[0]).includes(exact) &&
      text(pair[1]).includes(exact) && !text(pair[1]).includes(none), "counter and exact match conflated");
    check(pair.every(b => b.getAttribute("aria-label")?.includes("View row " + b.dataset.row)),
      "missing row labels");
    const match = pair[1].dataset.row;
    for (const button of pair) {
      const id = button.dataset.row;
      click(row(id));
      check(detail().includes("HTTP 200") && detail().includes("Prepared to send") &&
        detail().includes("Response started") && detail().includes("localhost"), "missing original stages");
      check(id === match ? detail().includes("does not identify the source field or confirm delivery") :
        detail().includes("Request contents unknown") && !detail().includes(exact), "wrong query evidence");
      click(control("back"), "Back to review");
      check($(row(id)) === document.activeElement && $("#filter").value === "read", "Back lost focus or filter");
    }
    click(control("close"), "Close review");
    check(first === anchor() && $("#filter").value === "read" && empty() && document.activeElement === $(entry) &&
      all("#details [data-quick]").length === 2,
      "Close lost the read");
    filter("request");
    click('#events [data-id="' + match + '"]');
    check($("#details").innerText.includes(exact), "wrong timeline request");
    click(entry, "Review nearby page reports");
    check($('#traceReview ol[aria-label="Reads"]') && $('#traceReview ol[aria-label="Script calls"]') &&
      buttons().filter(b => /Email field read/.test(text(b))).length >= 2 &&
      buttons().filter(b => /fetch/.test(text(b))).length === 2, "page reports missing or mixed");
    const read = buttons().find(b => /Email field read/.test(text(b))).dataset.row;
    click(row(read));
    check(detail().includes("Email field read") && !detail().includes(exact), "query evidence on a read");
    click(control("back"));
    check(document.activeElement === $(row(read)) && $("#filter").value === "request", "Back lost the request filter");
    check(await privateReview() === window.beforeReview, "new storage entries after review");
    delete window.beforeReview;
    return true;
  }
  if (task === "layout") {
    check(review.getClientRects().length && document.documentElement.scrollWidth <= innerWidth + 1 &&
      review.scrollWidth <= review.clientWidth + 1, "narrow review overflow");
    return true;
  }
  if (task === "refresh") {
    await until(() => review.innerText.includes("New activity available") &&
      all("#events .request").length === 3, "missing activity notice");
    check(buttons().filter(b => /fetch/.test(text(b))).length === 2, "new start changed open review");
    click(control("refresh"), "Refresh review");
    check(!review.innerText.includes("New activity available") && $("#filter").value === "request",
      "Refresh failed");
    window.oldReviewButton = buttons()[0];
    check(window.oldReviewButton, "no retained row");
    // Use the counts rather than the filtered timeline to stop exactly at row 201.
    const total = $("#counts").textContent.match(/\d+/g).reduce((sum, n) => sum + Number(n), 0);
    return 201 - total;
  }
  if (task === "discard") {
    await until(() => $("#reviewStatus").textContent.includes("Earlier rows were discarded"),
      "missing withdrawal warning");
    window.oldReviewButton.click();
    delete window.oldReviewButton;
    check(empty() && /(?:^|\s)1 older entries were discarded/.test($("#gaps").textContent),
      "review survived first discard");
    return true;
  }
  if (task === "cap") {
    await until(() => $("#gaps").textContent.includes("1,000 page report limit"), "missing page report cap");
    filter("read");
    check(all("#events .read").length === 200 && $("#events .read").dataset.id === "1003",
      "unexpected retained IDs at report cap");
    click("#events .read");
    click(entry);
    check(review.innerText.includes("1,000 page report limit") && review.innerText.includes("Earlier rows were discarded"),
      "partial review omitted a gap");
    const marker = $("#testAddress").value;
    click("#clear");
    check(empty() && !$("#events button") && $("#testAddress").value && $("#testAddress").value !== marker,
      "Clear retained review or address");
    click("#stop");
    return true;
  }
  if (task === "keep" || task === "strip") {
    const keep = task === "keep";
    await until(() => $("#events .read") && all("#events .request").length === 2 &&
      $("#events").innerText.includes("HTTP 200"), "missing browser redirect pair");
    filter("read");
    click("#events .read");
    click(entry);
    click('#traceReview [data-host="localhost"]');
    const [source] = buttons();
    click(row(source.dataset.row));
    click(control("steps"), "Review redirect steps");
    const steps = buttons();
    check(steps.length === 2 && text(steps[0]).includes("localhost") && text(steps[1]).includes("127.0.0.1"),
      "wrong redirect destinations");
    check(text(steps[0]).includes(exact) && text(steps[1]).includes(keep ? exact : none) &&
      !text(steps[1]).includes(keep ? none : exact), "match transferred between steps");
    await privateReview();
    for (const [index, step] of steps.entries()) {
      const status = index ? "HTTP 200" : "HTTP 307";
      check(text(step).includes(status), "incorrect per-step browser outcome");
      click(row(step.dataset.row));
      check(detail().includes(status) && detail().includes(exact) === (!index || keep), "wrong step detail");
      click(control("back"));
    }
    click(control("back"));
    check(detail().includes("HTTP 307") && $("#filter").value === "read", "lost request on redirect return");
    click(control("close"));
    filter("request");
    click("#events .request");
    click("#details [data-review=steps]");
    check(buttons().length === 2 && buttons()[0].dataset.row === source.dataset.row,
      "could not trace redirect from final hop");
    await privateReview();
    return true;
  }
  check(false, "unknown exercise");
}
