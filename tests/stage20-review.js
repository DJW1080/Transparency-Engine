// Evaluated only inside the installed test extension. Use Trace row numbers
// from the rendered timeline, since page and network arrivals can interleave.
async function pageActivity({task, exercise, secrets, legacyFirefox = false, boundary = 0}) {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok, label) => { if (!ok) throw Error("Stage 20: " + label); };
  const visible = el => el?.getClientRects().length;
  const reads = exercise === "reads", address = exercise === "address", redirect = exercise === "redirect";
  const quiet = exercise === "quiet" || exercise === "off";
  const review = $("#traceReview"), filter = $("#filter"), guide = $("#comparisonGuide");
  const control = key => $('#traceReview [data-review="' + key + '"]');
  const row = id => $('#traceReview [data-row="' + id + '"]');
  const button = (group, side) => group.querySelector('[data-period="' + side + '"]');
  const period = id => id <= boundary ? "Before the mark" : "After the mark";
  const ids = kind => all("#events button." + kind).map(b => Number(b.dataset.id)).reverse();
  const originals = () => all("#traceReview [data-row]").map(b => Number(b.dataset.row));
  function audit() {
    const inputs = all("input,textarea,select").filter(el => el !== $("#testAddress")).map(el => el.value);
    const text = document.documentElement.outerHTML + location.href + JSON.stringify(inputs);
    check(!secrets.some(secret => text.includes(secret)) &&
      !/te-[0-9a-f]{32}|probe=|\/hits\b|\/review-(?:keep|strip|hash|end)/i.test(text), "private value in document");
  }
  async function until(predicate, label) {
    const end = performance.now() + 8000;
    do {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < end);
    check(false, label);
  }
  function click(el) {
    check(visible(el) && !el.disabled, "expected an enabled control");
    el.focus();
    el.click();
    audit();
  }
  function back(target) {
    click(control("back"));
    check(document.activeElement === target(), "lost focus on Back");
  }
  function inspect(source, group) {
    click(guide.querySelector('[data-inspect="' + source + '"]'));
    check(document.activeElement === group.cells[0], "suggestion focused wrong heading");
  }
  function list(group, side, expected) {
    const opener = button(group, side);
    check(opener?.innerText.trim() === String(expected.length), "wrong period count");
    click(opener);
    check(JSON.stringify(originals()) === JSON.stringify(expected) &&
      !control("refresh") && !review.innerText.includes("Possible script host"), "wrong contributing rows");
    for (const id of expected) check(row(id).closest("li").innerText.includes(period(id)), "missing period");
    return opener;
  }
  function close(opener) {
    click(control("close"));
    check(document.activeElement === opener && review.hidden, "lost count focus on Close");
  }
  // The visible timeline rounds to seconds. Observe only the original
  // timestamps for this synchronous click, before the nearby view computes
  // any offsets. Restore the projection immediately, including on failure.
  const times = new Map();
  function observeTimes(group) {
    const api = window.TraceReview;
    try {
      window.TraceReview = {...api, compared(events, comparison) {
        for (const {id, time} of events) if (id <= comparison.throughId) times.set(id, time);
        return api.compared(events, comparison);
      }};
      inspect("requests", group);
    } finally {
      window.TraceReview = api;
    }
    check(times.size === all("#events button").length, "missing timeline times");
  }
  function offsets(anchor, candidates) {
    const delta = id => times.get(id) - times.get(anchor);
    const expected = candidates.filter(id => Math.abs(delta(id)) <= 5000);
    check(JSON.stringify(originals()) === JSON.stringify(expected), "incomplete nearby list");
    for (const id of expected) {
      const text = row(id).closest("li").innerText;
      const ms = delta(id);
      const signed = (ms < 0 ? "−" : ms > 0 ? "+" : "") + Math.abs(ms) + " ms";
      check(text.includes(" · " + signed) && text.includes(period(id)), "wrong nearby period or offset");
    }
  }
  function chain(steps, keep) {
    click(control("steps"));
    check(steps.length === 2 && JSON.stringify(originals()) === JSON.stringify(steps), "wrong redirect IDs");
    for (const [i, id] of steps.entries()) {
      const text = row(id).closest("li").innerText;
      check(text.includes("Step " + (i + 1)) && text.includes(period(id)) &&
        text.includes(i ? "GET · 127.0.0.1" : "GET · localhost") &&
        text.includes(i ? "HTTP 200" : "HTTP 307") &&
        text.includes(!i || keep ? "Test address matched" : "No exact query match"), "wrong redirect evidence");
    }
    back(() => control("steps"));
  }
  if (task === "start") {
    await until(() => visible($("#start")), "start unavailable");
    check(guide && $("#reportRows"), "page comparison controls missing");
    for (const [id, enabled] of Object.entries({canvas:reads || exercise === "quiet", audio:reads,
      email:address || redirect, test:address || redirect, query:exercise === "off"})) {
      if ($("#" + id).checked !== enabled) click($("#" + id));
    }
    click($("#start"));
    await until(() => visible($("#mark")) && (!(address || redirect) || $("#testAddress").value), "watch missing");
    check($("#compareTitle").innerText === (exercise === "off" ? "Compare requests" : "Compare activity"),
      "wrong comparison mode");
    return true;
  }
  if (task === "mark" || task === "compare") {
    if (!quiet) await until(() => {
      const current = kind => all("#events button." + kind).filter(b => Number(b.dataset.id) > boundary).reverse();
      const requests = current("request");
      if (!current("read").length) return false;
      if (reads) return !requests.length;
      if (address && !current("call").some(b => b.innerText.includes("fetch called"))) return false;
      return requests.length === (redirect ? 2 : 1) && requests.every((b, i) =>
        b.innerText.includes(i ? "GET · 127.0.0.1" : "GET · localhost") &&
        b.innerText.includes(redirect && !i ? "HTTP 307" : "HTTP 200"));
    }, "incomplete timeline");
    if (task === "mark") {
      const last = Number($("#events button")?.dataset.id ?? 0);
      click($("#mark"));
      // Return only a numeric boundary to the disposable driver.
      return last;
    }
    if (reads) {
      filter.value = "request";
      filter.dispatchEvent(new Event("change"));
      check(!$("#events button"), "conflicting filter was ineffective");
    }
    click($("#finish"));
    check(visible(guide) && !$("#comparison").innerText.includes("Possible script host"), "comparison missing or attributed");
    if (quiet) {
      check(guide.innerText.includes(exercise === "off" ? "Page reports were off" : "No page reports observed") &&
        !guide.querySelector("button") && !$("#comparisonRows tr,#reportRows tr"), "off and quiet confused");
    } else if (legacyFirefox && !reads) {
      check($("#comparisonCoverage").innerText.includes("Coverage was incomplete"), "missing identity warning");
    }
    return true;
  }
  if (task === "inspect") {
    const reports = all("#reportRows tr"), requests = all("#comparisonRows tr");
    if (reads) {
      check(!requests.length && reports.length === 2 && reports[0].innerText.includes("toDataURL") &&
        reports[1].innerText.includes("getChannelData") && !button(reports[0], "after") &&
        !button(reports[1], "before"), "read-only comparison");
      inspect("reports", reports[0]);
      const opener = list(reports[0], "before", [1]);
      click(row(1));
      click(control("nearby"));
      check(!originals().length && !$("#traceReview [data-group]"), "unexpected nearby request");
      back(() => control("nearby"));
      close(opener);
      check(filter.value === "request", "lost timeline filter");
      list(reports[1], "after", [2]);
      return true;
    }
    const before = kind => ids(kind).filter(id => id <= boundary);
    const after = kind => ids(kind).filter(id => id > boundary);
    const receiver = requests.find(tr => tr.cells[0].innerText.includes(redirect ? "127.0.0.1" : "localhost"));
    check(requests.length === (redirect ? 2 : 1) && receiver && reports[0]?.innerText.includes("Email field read"),
      "wrong destination or field");
    observeTimes(receiver);
    check(receiver.cells[redirect ? 1 : 2].innerText.includes("1 address match") &&
      receiver.cells[redirect ? 2 : 1].innerText.includes("No exact query match"), "lost equal-count change");
    const id = after("request").at(-1);
    const opener = list(receiver, "after", [id]);
    click(row(id));
    if (redirect) chain(after("request"), false);
    else {
      check(reports[1]?.innerText.includes("fetch called"), "wrong reported network call");
      click(control("nearby"));
      offsets(id, [...ids("read"), ...ids("call")]);
      const call = after("call")[0];
      click(row(call));
      check(!visible(control("nearby")) && !visible(control("steps")), "recursive context");
      back(() => row(call));
      back(() => control("nearby"));
    }
    close(opener);
    const earlier = before("request");
    const prior = list(receiver, "before", [earlier.at(-1)]);
    if (redirect) {
      click(row(earlier.at(-1)));
      chain(earlier, true);
    }
    close(prior);
    for (const [index, kind] of (address ? ["read","call"] : ["read"]).entries()) {
      check(before(kind).length && after(kind).length, "missing page evidence");
      close(list(reports[index], "before", before(kind)));
      close(list(reports[index], "after", after(kind)));
    }
    list(reports[0], "after", after("read"));
    click(row(after("read").at(-1)));
    click(control("nearby"));
    click($('#traceReview [data-host="' + (redirect ? "127.0.0.1" : "localhost") + '"]'));
    offsets(after("read").at(-1), ids("request").filter((_, i) => !redirect || i % 2));
    click(row(id));
    check(!visible(control("nearby")) && Boolean(visible(control("steps"))) === redirect, "wrong context actions");
    if (redirect) chain(after("request"), false);
    back(() => row(id));
    return true;
  }
  if (task === "narrow") {
    check(innerWidth === 320 && [guide, ...all("#comparison .compareScroll, #comparison th, #comparison td"), review]
      .every(el => el.scrollWidth <= el.clientWidth + 1), "comparison overflow");
    return true;
  }
  if (task === "erased") {
    const old = guide.querySelector("button");
    click($("#stop"));
    await until(() => visible($("#start")), "stop failed");
    old?.click();
    check(!$("#reportRows tr,#comparisonRows tr,#events button") && !guide.textContent &&
      review.hidden && !review.childElementCount && !$("#testAddress").value, "stale review");
    audit();
    return true;
  }
  check(false, "unknown task");
}

if (typeof module !== "undefined") module.exports = pageActivity;
