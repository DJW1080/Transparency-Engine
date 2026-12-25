// Shared by Playwright and Marionette. Run only in the installed extension.
// Keep generated values out of script source, assertion labels and diagnostics.
async function watchDestinations({task, secrets, record, legacyFirefox = false}) {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok, label) => { if (!ok) throw Error("Stage 18: " + label); };
  async function until(condition, label) {
    const end = performance.now() + 8000;
    do {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < end);
    check(false, label);
  }
  const review = $("#traceReview");
  const hash = $("#hashTest");
  const address = $("#testAddress");
  const opener = $("#reviewDestinations");
  const api = globalThis.browser ?? chrome;
  const visible = el => el?.getClientRects().length;
  const action = name => '#traceReview [data-review="' + name + '"]';
  const host = name => '#traceReview [data-host="' + name + '"]';
  const row = id => '#traceReview [data-row="' + id + '"]';
  const rows = () => all("#traceReview [data-row]");
  const entry = button => button.closest("li").innerText;
  const literal = "Test address matched";
  const digest = "SHA-256 matched";
  const both = "Address and SHA-256 matched";
  const privateData = data => /te-[a-f0-9]{32}|probe=|\/hits\b|\/review-(?:keep|strip|end|hash)/i.test(data) ||
    secrets.some(secret => data.includes(secret));
  function checkDOM() {
    // outerHTML covers hidden content and attributes. Inspect live form
    // values separately, excluding only the generated address field.
    const values = all("input,textarea,select").filter(el => el !== address).map(el => el.value);
    check(!privateData(document.documentElement.outerHTML + location.href + JSON.stringify(values)),
      "private data in extension document");
  }
  function comparisonData(value) {
    if (!value || typeof value !== "object") return false;
    if (["read", "call"].includes(value.kind) && typeof value.api === "string" &&
        "before" in value && "after" in value) return true;
    if ("changed" in value && "firstId" in value && "reason" in value && "incomplete" in value) return true;
    return Object.values(value).some(comparisonData);
  }
  async function audit() {
    checkDOM();
    const records = await Promise.all([api.storage.local.get(null), api.storage.session.get(null)]);
    const stored = JSON.stringify(records);
    check(!privateData(stored) && !/hashTest|testHint|queryHint|reviewOptions|testAddress|SHA-256 matched|Destinations in this watch/i.test(stored) &&
      !/markId|throughId|beforeMs|afterMs|comparisonGuide|reportRows/i.test(stored) && !comparisonData(records),
      "private data in storage");
    check(!performance.getEntriesByType("resource").some(r => /^https?:/.test(r.name)), "website request from extension");
    return true;
  }
  function click(selector) {
    const el = $(selector);
    check(visible(el) && !el.disabled, "missing control " + selector);
    el.focus();
    el.click();
    checkDOM();
  }
  if (task === "record") {
    check(!comparisonData(record) && !privateData(JSON.stringify(record)), "private review record");
    return true;
  }
  if (task === "audit") return audit();
  if (["start", "literal", "reads"].includes(task)) {
    await until(() => visible($("#start")), "watch unavailable");
    check(hash?.disabled && !hash.checked && !$("#test").checked, "hash option must start off and disabled");
    click("#canvas");
    check($("#start").disabled, "hash option enabled Start");
    click("#test");
    check(!hash.disabled && !hash.checked, "hash option did not follow parent");
    click("#hashTest");
    click("#test");
    check(hash.disabled && !hash.checked && $("#start").disabled, "unchecking parent kept hash option");
    click("#test");
    if (task !== "literal") click("#hashTest");
    if (task === "reads") click("#email");
    click("#start");
    await until(() => address.value && !$("#selectAddress").disabled, "address unavailable");
    check(visible(opener) && opener.disabled && review.hidden, "empty review available");
    return address.value;
  }
  if (task === "clear") {
    const old = $(action("steps")) || rows()[0] || $("#traceReview [data-host]");
    const previous = address.value;
    check(visible(old), "no review to clear");
    click("#clear");
    await until(() => address.value && address.value !== previous && !$("#selectAddress").disabled, "address did not rotate");
    old.click();
    check(review.hidden && !review.childElementCount && !$("#events button") && opener.disabled &&
      $("#showExact").disabled && $("#filter").value === "all", "Clear retained observations");
    return address.value;
  }
  if (task === "stop") {
    click("#stop");
    await until(() => visible($("#start")), "Stop failed");
    check(!address.value && !hash.checked && hash.disabled && !visible(opener) &&
      review.hidden && !review.childElementCount && !$("#events button"), "Stop retained observations");
    return audit();
  }
  if (task === "narrow" || task === "zoom" || task === "restore") {
    if (task === "narrow") {
      await until(() => innerWidth === 320, "320 CSS pixel viewport");
      if (!globalThis.browser) check(matchMedia("(forced-colors: active)").matches, "forced colours unavailable");
    } else {
      const {id} = await api.tabs.getCurrent();
      const zoom = task === "zoom" ? 2 : 1;
      await api.tabs.setZoom(id, zoom);
      check(await api.tabs.getZoom(id) === zoom, "browser zoom");
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    check(visible(review) && document.documentElement.scrollWidth <= innerWidth + 1 &&
      review.scrollWidth <= review.clientWidth + 1, "review overflow");
    return audit();
  }
  if (task === "counter") {
    await until(() => $("#events .read") && $("#events").innerText.includes("HTTP 200"), "counter or read missing");
    $("#filter").value = "read";
    $("#filter").dispatchEvent(new Event("change"));
    click("#events .read");
    const selected = $("#events [aria-pressed=true]").dataset.id;
    click("#reviewDestinations");
    check($("#showExact").disabled && !$("#events .request") && all("#traceReview [data-host]").length === 1 &&
      $(host("localhost"))?.innerText.includes("1 checked without a match"), "unrelated counter classified as a match");
    click(action("close"));
    check(document.activeElement === opener && $("#filter").value === "read" &&
      $("#events [aria-pressed=true]")?.dataset.id === selected, "Close lost selected read");
    return audit();
  }
  if (["keep", "strip", "replace", "off", "stale"].includes(task)) {
    await until(() => all("#events .request").length === 2 && $("#events").innerText.includes("HTTP 200"),
      "redirect not observed");
    const first = task === "stale" ? null : literal;
    const last = task === "keep" ? literal : task === "replace" ? digest : null;
    const matches = Number(!!first) + Number(!!last);
    const options = task !== "off";
    const requests = all("#events .request").reverse();
    const expected = [first, last];
    const checkMatch = (text, label) => {
      check([literal, digest, both].every(word => text.includes(word) === (word === label)),
        "wrong match on redirect step");
      if (!options) check(!text.includes("SHA-256"), "hash shown in literal-only watch");
    };
    check(!$("#events .read, #events .call"), "reports in a test-only watch");
    requests.forEach((button, i) => checkMatch(button.innerText, expected[i]));
    check($("#showExact").disabled === !matches && $("#testCount").innerText.includes(matches + " matching request"),
      "wrong match count");
    if (matches) {
      click("#showExact");
      check($("#filter").value === (options ? "matched" : "exact") && all("#events .request").length === matches &&
        $("#events [aria-pressed=true]")?.dataset.id === requests[matches - 1].dataset.id, "Show matches lost latest row");
      checkMatch($("#details").innerText, last || first);
    }
    const filter = $("#filter").value;
    const selection = $("#events [aria-pressed=true]")?.dataset.id;
    click("#reviewDestinations");
    check(review.innerText.includes("Destinations in this watch") && review.innerText.includes("Through row " + requests[1].dataset.id) &&
      review.innerText.includes("2 requests") && review.innerText.includes("2 destinations") &&
      all("#traceReview [data-host]").length === 2, "whole-watch totals");
    check(legacyFirefox === review.innerText.includes("Coverage was incomplete"), "document identity warning");
    const hosts = ["localhost", "127.0.0.1"];
    for (const [i, name] of hosts.entries()) {
      const count = !expected[i] ? "1 checked without a match" : expected[i] === digest ? "1 SHA-256 match" :
        options ? "1 address match" : "1 exact test-address match";
      check($(host(name))?.innerText.includes(count), "incorrect per-host count");
      click(host(name));
      check(rows().length === 1 && rows()[0].dataset.row === requests[i].dataset.id, "destination row identity");
      checkMatch(entry(rows()[0]), expected[i]);
      click(action("back"));
      check(document.activeElement === $(host(name)), "Back lost destination focus");
    }
    click(host("localhost"));
    click(row(requests[0].dataset.id));
    click(action("steps"));
    check(rows().length === 2 && !/Outside nearby|Received earlier|Received later|Same recorded time|5 seconds/.test(review.innerText),
      "whole-watch redirect range");
    for (const [i, name] of hosts.entries()) {
      const step = rows()[i];
      const status = i ? "HTTP 200" : "HTTP 307";
      const id = step.dataset.row;
      check(id === requests[i].dataset.id && entry(step).includes(status) && entry(step).includes(name), "redirect order or outcome");
      checkMatch(entry(step), expected[i]);
      if (!expected[i]) check(/No (exact query match|match in checked query values)/i.test(entry(step)), "missing checked negative");
      click(row(id));
      const detail = $("#traceReview .reviewDetail").innerText;
      checkMatch(detail, expected[i]);
      check(detail.includes(status) && detail.includes(name) && detail.includes("Prepared to send") &&
        detail.includes(expected[i] ? "confirm delivery" : "No complete query value"), "original request detail");
      click(action("back"));
      check(document.activeElement === $(row(id)), "Back lost step focus");
    }
    click(action("close"));
    check(document.activeElement === opener && $("#filter").value === filter &&
      $("#events [aria-pressed=true]")?.dataset.id === selection, "Close changed timeline");
    click("#reviewDestinations");
    return audit();
  }
  if (task === "synthetic") {
    // Mount a second, fictional watch on the idle page. Feed starts to
    // the packaged log directly. These examples issue no network requests.
    const live = $("#live");
    check(live.hidden && review.hidden, "synthetic exercise needs idle Trace");
    const scope = {tabId:3, documentId:"synthetic", frameId:0};
    const reviewOptions = {test:true, hashTest:true, query:true, email:true};
    const log = TraceLog.create({...scope, ...reviewOptions});
    const watch = {log, reviewOptions, until:Date.now() + 300000};
    const view = TraceReviewView.create(review, {
      status:$("#reviewStatus"), read:() => watch, name:e => e.host || "Email field read",
      resource:type => type, script:() => "", restore() {}, restoreDestinations() {},
      showRow(id, panel) { panel.append("Fictional row " + id); }
    });
    async function prepare() {
      check(await log.markerReady, "synthetic marker unavailable");
      const a = log.testAddress;
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a));
      const h = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
      secrets.push(a, h);
      return [a, h];
    }
    function image(name, values, redirect = false) {
      const url = new URL("https://" + name + "/");
      for (const value of values) url.searchParams.append("probe", value);
      const event = {...scope, requestId:"fictional", url:url.href, method:"GET", type:"image"};
      check(log.network(event, "start") && log.network({...event, statusCode:redirect ? 307 : 200},
        redirect ? "redirect" : "complete"), "synthetic request missing");
    }
    live.hidden = false;
    try {
      const [a, h] = await prepare();
      log.signal({api:"email", script:""});
      image("media.test", [a], true);
      image("cdn.test", [h]);
      log.events.forEach((event, i) => { event.time = [1000, 1500, 6500][i]; });
      view.open(1, "nearby");
      check(all("#traceReview [data-host]").length === 1 && $(host("media.test")), "nearby window included late hop");
      view.close();
      view.openDestinations();
      check(review.innerText.includes("2 matching requests") && $(host("media.test")) && $(host("cdn.test")),
        "whole watch missed late hop");
      click(host("media.test"));
      click(row(2));
      click(action("steps"));
      check(rows().length === 2 && entry(rows()[0]).includes(literal) && entry(rows()[1]).includes(digest) &&
        !/Outside nearby|Received later|5 seconds/.test(review.innerText), "late hop lost its own match");
      view.close();
      log.clear();
      image("media.test", ["pending"]);
      const [next, hash] = await prepare();
      image("media.test", [next, hash, next, hash]);
      image("media.test", ["x".repeat(8193)]);
      view.openDestinations();
      check(["3 requests", "1 matching request", "1 combined match", "1 unchecked", "1 skipped"].every(
        word => review.innerText.includes(word)), "combined or incomplete check counted incorrectly");
      click(host("media.test"));
      check(rows().length === 3 && entry(rows()[0]).includes("unchecked") &&
        entry(rows()[1]).includes(both) && entry(rows()[1]).includes("Possible email in URL") &&
        entry(rows()[2]).includes("skipped"), "combined and incomplete labels");
      await audit();
      return true;
    } finally {
      view.close();
      log.erase();
      live.hidden = true;
    }
  }
  check(false, "unknown exercise");
}

if (typeof module !== "undefined") module.exports = watchDestinations;
