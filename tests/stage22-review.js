// Run in the packaged extension. Let each browser deliver native key events.
// The independent state read gives the original event IDs, including any
// interleaved canvas reports. A position in the visible list is not an ID.
function singleClick(markers, legacy) {
  if (legacy) return !markers?.length;
  const marker = markers?.[0];
  return markers?.length === 1 && marker?.kind === "click" &&
    Object.keys(marker).sort().join() === "kind,time" && Number.isFinite(Date.parse(marker.time)) &&
    new Date(marker.time).toISOString() === marker.time;
}

async function* liveMapReview(tabId, legacy = false) {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const visible = el => el?.getClientRects().length;
  const shown = selector => all(selector).filter(visible);
  const check = (ok, label) => { if (!ok) throw Error("Stage 22: " + label); };
  async function until(predicate, label) {
    const end = performance.now() + 8000;
    do {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < end);
    check(false, label);
  }
  function audit() {
    check(!visible($("#error")), "popup error");
    const overflow = shown("html,body,#home,#liveMap,#mapGraph,#actionStory,#actionStory button,#autoReview,#autoFindings,#mapReports,#mapRequests,#mapEvidence,#mapGraph button")
      .find(el => el.scrollWidth > el.clientWidth + 1);
    check(!overflow, "horizontal overflow at " + innerWidth + "px in " + (overflow?.id || overflow?.tagName));
    check(!/fixture-private|pixel\.png|\/jump\b|target\.png|trace-example|data:image|(?:localhost|127\.0\.0\.1):\d+|Request two images together/i
      .test(document.body.outerHTML + location.href), "private fixture data in popup");
    check(!performance.getEntriesByType("resource").some(r => /^https?:/.test(r.name)), "map contacted a site");
  }
  function press(selector, key = "Enter") {
    audit();
    const button = $(selector);
    check(visible(button) && !button.disabled && button.tabIndex >= 0, "unavailable control " + selector);
    return {selector, key};
  }
  async function state() {
    const api = globalThis.browser ?? globalThis.chrome;
    const response = await api.runtime.sendMessage({type:"state", tabId});
    return response.value ?? response;
  }
  async function requests() {
    const {events} = await state();
    check(events.filter(e => e.kind === "canvas").length === 1, "expected one canvas report");
    return events.filter(e => e.kind === "request" && e.host === "127.0.0.1").reverse();
  }
  const activity = "#activity button[data-id]";
  const rows = "#mapRequests button[data-id]";
  const host = '#mapGraph button[data-host="127.0.0.1"]';
  const hosts = () => shown("#mapGraph button[data-host]");
  const row = id => rows + '[data-id="' + id + '"]';
  const sameRows = events => shown(rows).map(b => b.dataset.id).join() === events.map(e => e.id).join();
  const evidence = status => visible($("#mapEvidence")) && $("#mapEvidence").innerText.includes("127.0.0.1") &&
    $("#mapEvidence").innerText.includes(String(status));
  const storyLink = "#actionStory button[data-request-id]";
  const storyReady = () => visible($(storyLink)) && /click/i.test($("#actionStory").innerText) &&
    $("#actionStory").innerText.includes("127.0.0.1");

  await until(() => visible($("#home #liveMap")) && shown(activity).length === 4 &&
    visible($("#mapReports")) && hosts().length === 2, "missing default map, requests or report");
  const originals = await requests();
  check(originals.length === 2 && originals.every(e => e.type === "image"), "wrong fixture requests");
  check(singleClick((await state()).interactions, legacy), "unexpected click metadata");
  if (legacy) check(!visible($(storyLink)), "action associated without document identity");
  else {
    await until(storyReady, "missing click and image destination on the live map");
    check($("#actionStory strong").textContent.endsWith(" local"), "missing local action time label");
  }
  if (location.protocol === "moz-extension:") {
    const {site, pageId} = await state();
    await browser.runtime.sendMessage({type:"rule", tabId, site, pageId, host:"127.0.0.1", rule:"allow"});
    yield press("#rulesTab");
    await until(() => visible($("#remove-0")), "missing temporary site rule");
    const remove = $("#remove-0"), counts = $("#counts").firstChild;
    remove.focus();
    // Trigger a normal popup refresh without adding a network request.
    await browser.storage.local.set({testRuleRefresh:true});
    await until(() => $("#counts").firstChild !== counts, "rules view did not refresh");
    check(document.activeElement === remove, "a refresh moved focus from an unchanged site rule");
    yield press("#remove-0");
    await until(() => !$("#remove-0") && document.activeElement === $("#rulesTab"),
      "keyboard removal did not return focus to Site rules");
    await browser.storage.local.remove("testRuleRefresh");
    yield press("#activityTab");
  }
  for (const width of [1200, 600, 320]) {
    yield {width};
    await until(() => innerWidth === width && hosts().length === 2, "responsive map at " + width);
    check(hosts().map(b => b.dataset.host).sort().join() === "127.0.0.1,localhost" &&
      hosts().every(b => b.innerText.includes(b.dataset.host)), "wrong exact host labels");
    check(/canvas|page report/i.test($("#mapReports").innerText), "missing page report label");
    audit();
    yield {shot:"map-" + width};
    if (!legacy && width >= 600) {
      check(storyReady(), "action story hidden after resizing");
      yield {shot:"action-story-" + width};
    }
    if (!legacy && width === 600) {
      const picked = Number($(storyLink).dataset.requestId);
      check(originals.some(e => e.id === picked), "action link does not reference an image request");
      yield press(storyLink);
      await until(() => sameRows(originals) && evidence(200) && $(row(picked))?.getAttribute("aria-pressed") === "true",
        "action link did not open the original image request");
      yield press("#mapRoot");
      await until(() => shown(activity).length === 4, "map unavailable after action evidence");
    }
    check(visible($("#autoReview")) && $("#autoStatus").innerText === "Memory only" &&
      $("#autoTitle").innerText.includes("2 findings"), "default automatic investigation");
    yield press("#autoReview summary");
    await until(() => shown("#autoFindings li").length === 2, "missing automatic findings");
    audit();
    if (width === 600) {
      yield {shot:"map-investigation"};
      const link = "#autoFindings li:last-child button:last-child";
      check($(link).innerText.includes("Activity " + originals[0].id + " "), "automatic evidence ID");
      yield press(link);
      await until(() => evidence(200) && sameRows(originals), "automatic finding lost its source");
      yield press("#mapRoot");
      await until(() => shown(activity).length === 4, "map unavailable after automatic finding");
    }
    yield press("#autoReview summary");
    const change = (selector, value, type) => {
      $(selector).value = value;
      $(selector).dispatchEvent(new Event(type, {bubbles:true}));
    };
    change("#mapFilter", "other", "change");
    check(hosts().length === 1 && visible($(host)) && /2 requests/.test($("#mapPage").innerText), "other-host filter");
    change("#mapSearch", "LOCALHOST", "input");
    check(!hosts().length && visible($("#mapReset")), "combined filter has unexpected results");
    audit();
    yield press("#mapReset");
    await until(() => hosts().length === 2 && document.activeElement === $("#mapSearch"), "reset failed");
    yield press(host, "Space");
    await until(() => sameRows(originals) && !visible($(activity)), "wrong filtered request IDs at " + width);
    check(/Company unknown/.test($("#mapCompany").innerText), "unverified local company");
    yield press(row(originals[0].id), "ArrowDown");
    await until(() => document.activeElement === $(row(originals[1].id)), "keyboard request navigation");
    yield press("#mapRoot");
    await until(() => shown(activity).length === 4 && !shown(rows).length, "root did not restore all activity");
  }

  yield {width:1200};
  yield press(host);
  await until(() => sameRows(originals), "missing requests after reselecting host");
  const original = originals.at(-1);
  yield press(row(original.id));
  await until(() => evidence(200), "missing selected host and HTTP status");
  yield {shot:"map-evidence"};
  // The open map must reflect a later arrival while retaining the selected row.
  yield {fixture:"image"};
  await until(() => shown(rows).length === 3, "new image did not arrive in open map");
  const expanded = await requests();
  check(expanded.length === 3 && sameRows(expanded), "new request changed filtered IDs");
  yield press("#mapDetail");
  await until(() => visible($("#content .insight-details dd")), "missing original full detail");
  check($("#content .insight-details dd").innerText === String(original.id) &&
    $("#content").innerText.includes("127.0.0.1"), "new traffic replaced the selection");
  yield press("#back", "Escape");
  await until(() => visible($("#liveMap")), "Escape did not return to map");
  yield press("#mapRoot");
  await until(() => shown(activity).length === 5, "missing full timeline after arrival");

  let pinned;
  if (!legacy) {
    yield {fixture:"quiet"};
    await until(() => visible($("#actionStory select")) && !visible($(storyLink)), "missing quiet second click");
    const select = $("#actionStory select");
    select.selectedIndex = 2;
    select.dispatchEvent(new Event("change"));
    pinned = select.value;
    check(pinned && storyReady(), "failed to pin the earlier click");
  }
  yield press("#mapReplay");
  await until(() => visible($("#mapPrevious")), "missing replay controls");
  check(!visible($("#autoReview")), "live investigation leaked into replay");
  check(!visible($("#actionStory")), "live action leaked into replay");
  const current = $(host).innerText;
  yield press("#mapPrevious");
  await until(() => visible($(host)) && $(host).innerText !== current, "replay did not step over the last image");
  const paused = $(host).innerText;
  yield {fixture:"image"};
  await until(() => /1 new since replay/.test($("#mapPosition").innerText), "no notice of live arrivals during replay");
  check($(host).innerText === paused, "a live arrival changed the replay position");
  yield press("#mapResume");
  await until(() => visible($(host)) && /4 image requests/.test($(host).innerText),
    "return to live omitted the new image");
  if (!legacy) {
    await until(storyReady, "return to live lost the action");
    check($("#actionStory select").value === pinned, "new traffic during replay unpinned the action");
  }

  // The fixture redirects between two paths on the same host. A map that
  // deduplicates redirect steps by hostname would hide the second request.
  yield {fixture:"redirect"};
  await until(() => shown(activity).length === 8, "missing redirect events");
  const [target, from] = await requests();
  check(from.status === 307 && from.hop === 1 && target.hop === 2 && from.chain === target.chain,
    "fixture did not record the redirect chain");
  $("#mapFilter").value = "redirect";
  $("#mapFilter").dispatchEvent(new Event("change"));
  yield press(host);
  await until(() => sameRows([from]), "expected the single redirected request");
  yield press(row(from.id));
  await until(() => evidence(307) && visible($("#mapFollow")), "redirect evidence unavailable");
  yield press("#mapFollow");
  const hops = "#mapGraph button[data-hop]";
  await until(() => shown(hops).length === 2, "missing recorded hops");
  check(shown(hops).every(b => b.innerText.includes("127.0.0.1")), "wrong redirect destination");
  yield {shot:"map-redirect"};
  yield press(hops + '[data-hop="' + shown(hops)[1].dataset.hop + '"]');
  await until(() => evidence(200), "second hop did not select final response");
  audit();

  // A new page on the same host can reuse event IDs. No selected path or
  // rows from the previous document should remain in view.
  yield press("#mapDetail");
  await until(() => visible($("#content .insight-details dd")), "missing redirect details");
  yield {fixture:"navigate"};
  await until(() => visible($("#content [role=status]")) && !$("#content").innerText.includes("127.0.0.1") &&
    !visible($("#content .insight-details dd")) && !shown("#content button").length, "stale full detail");
  yield press("#back");
  await until(() => shown(activity).length === 2 && hosts().length === 1 &&
    !shown(hops).length && !shown(rows).length && !visible($("#mapEvidence")) &&
    !$("#home").innerText.includes("127.0.0.1"), "stale selection after navigation");
  check(!(await state()).interactions?.length && !visible($(storyLink)), "click survived navigation");
  audit();

  // Only the local image fixture is repeated. Its receiver counts arrivals
  // independently of the browser and the map's protection comparison.
  yield {fixture:"click"};
  await until(() => visible($(host)), "missing destination on the new page");
  if (!legacy) await until(storyReady, "new page did not record its own click");
  yield press(host);
  await until(() => shown(rows).length === 1, "missing original image");
  const image = shown(rows)[0].dataset.id;
  yield press(row(image));
  await until(() => evidence(200) && visible($("#mapProtect")), "missing map block control");
  yield press("#mapProtect");
  await until(() => visible($("#confirmBlockMatch")), "map skipped block confirmation");
  check($("#content").innerText.includes("127.0.0.1") && $("#content").innerText.includes("localhost"),
    "missing destination or site in confirmation");
  yield press("#confirmBlockMatch");
  const result = (phase, outcome) =>
    visible($("#protectionCheck[data-phase=" + phase + "][data-result=" + outcome + "]"));
  await until(() => result("block", "waiting"), "missing tab block");
  check($("#checkOriginal").title.endsWith("request " + image), "block targeted the wrong request");
  yield {fixture:"blocked"};
  const blocked = location.protocol === "moz-extension:" ? "cancelled" : "failed";
  await until(() => result("block", blocked), "missing browser outcome while blocked");
  yield press("#undoBlock");
  await until(() => result("undo", "waiting"), "missing tab block removal");
  yield {fixture:"image"};
  await until(() => result("undo", "completed"), "image did not complete after undo");
  const attempts = await requests();
  check(attempts.map(e => e.outcome).join() === "completed," + blocked + ",completed",
    "wrong request outcomes after undo");
  yield press(host);
  await until(() => sameRows(attempts), "map lost original request IDs after undo");
  yield press(row(attempts[0].id));
  await until(() => evidence(200), "missing request evidence after undo");
  yield press("#clear");
  await until(() => visible($("#confirmClear")), "missing clear confirmation");
  yield press("#confirmClear");
  await until(() => visible($("#liveMap")) && !hosts().length && !all(activity).length &&
    !all(rows).length && !visible($("#mapEvidence")) && !visible($("#mapReports")) &&
    !visible($("#protectionCheck")) && $("#mapReplay").disabled &&
    !$("#liveMap").textContent.includes("127.0.0.1") && !$("#home").innerText.includes("127.0.0.1") &&
    !$("#mapDetail").onclick && !$("#mapFollow").onclick, "stale records or controls after clear");
  audit();
  check(!all("#autoFindings li").length, "clear kept findings");
  check(!(await state()).interactions?.length && !visible($("#actionStory")) && !all(storyLink).length,
    "clear kept the click or its evidence");
  if (!legacy) {
    for (const [fixture, kind] of [["quiet","click"], ["submit","submit"]]) {
      yield {fixture};
      await until(() => visible($("#actionStory")) && !$("#clear").disabled, "cannot clear a quiet " + kind);
      const snapshot = await state();
      check(!snapshot.events.length && snapshot.interactions.length === 1 && snapshot.interactions[0].kind === kind &&
        $("#inspect").disabled && $("#export").disabled, "wrong controls for a quiet " + kind);
      yield press("#clear");
      yield press("#confirmClear");
      await until(() => visible($("#liveMap")) && !visible($("#actionStory")) && $("#clear").disabled,
        "clearing a quiet " + kind + " left a marker");
      check(!(await state()).interactions?.length, "retained a quiet " + kind);
    }
  }
  yield press("#autoReview summary");
  yield press("#autoSettings");
  await until(() => visible($("#autoDays")), "consent unavailable");
  check($("#autoDays").value === "0", "automatic retention started enabled");
  $("#autoDays").value = "1";
  yield {shot:"auto-settings"};
  yield press("#applyAuto");
  await until(() => visible($("#autoStatus")) && /Next page/.test($("#autoStatus").innerText),
    "opt-in must wait for a new page");
  yield {fixture:"close"};
  await until(() => /closed/i.test(document.body.innerText) &&
    !visible($("#liveMap")) && !/localhost|127\.0\.0\.1/.test(document.body.innerText), "map survived tab close");
}

// Inspect a real background save with no map or popup loaded during capture.
async function verifyAutomaticReport(legacy = false) {
  const end = performance.now() + 10000;
  const $ = selector => document.querySelector(selector);
  const check = (ok, label) => { if (!ok) throw Error("Stage 28: " + label); };
  async function until(test, reason) {
    while (performance.now() < end) {
      if (await test()) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check(false, reason);
  }
  await until(async () => (await SnapshotHistory.list()).length > 0, "signed report missing");
  const rows = await SnapshotHistory.list();
  check(rows.length === 1 && rows[0].automatic && rows[0].site === "localhost", "unexpected history");
  const row = rows[0];
  check(Math.abs(row.expires - Date.now() - 86400000) < 60000, "wrong retention");
  const receipt = await SnapshotHistory.read(row.id);
  check(!/fixture-private|pixel[.]png|trace-example|data:image|localhost:|127[.]0[.]0[.]1:|Request two images together/.test(JSON.stringify(receipt)),
    "private data leaked into report");
  check(singleClick(receipt.snapshot.interactions, legacy), "unexpected signed click metadata");
  check(receipt.snapshot.investigation.findings.some(f => f.kind === "repeat" && f.host === "127.0.0.1"),
    "missing signed repeated requests");
  await until(() => $("#historyList .historyAuto") && $("#historyList .openHistory"), "missing history label");
  $("#historyList .openHistory").click();
  await until(() => !$("#report").hidden && !$("#investigationPanel").hidden &&
    $("#investigationFindings button") && /Signature matches/.test($("#origin").innerText),
    "Inspector did not reproduce verified findings");
  const story = $("#savedStory");
  if (legacy) check(!story?.getClientRects().length, "saved click without document identity");
  else check(story?.getClientRects().length && /click/i.test(story.innerText) && story.innerText.includes("127.0.0.1") &&
    story.scrollWidth <= story.clientWidth + 1, "missing or overflowing signed click story");
  if (!legacy) {
    const stamp = receipt.snapshot.interactions[0].time.slice(0,19).replace("T"," ") + " UTC";
    check(story.querySelector("strong").textContent.endsWith(stamp) &&
      story.querySelector("option[value]:not([value=''])").textContent.endsWith(stamp),
      "saved action and picker must agree on the UTC date and time");
    const link = story.querySelector("button[data-request-id]");
    const row = receipt.snapshot.events.findIndex(event => String(event.id) === link?.dataset.requestId) + 1;
    check(link && row > 0, "missing signed row link");
    link.click();
    await until(() => document.activeElement === $('#groups tr[data-row="' + row + '"]'), "wrong signed action row");
  }
}

// Run after the report screenshot. Retain the original A and add separate
// signed fixtures only to this disposable profile.
async function verifyComparisonInputs() {
  const $ = selector => document.querySelector(selector);
  async function until(test, reason) {
    const end = performance.now() + 8000;
    while (!test()) {
      if (performance.now() >= end) throw Error(reason + " " + $("#comparisonError").textContent);
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  }
  const [a] = await SnapshotHistory.list();
  const {snapshot} = await SnapshotHistory.read(a.id);
  if (!$("#historyPanel").hidden) $("#showHistory").click();
  const fixture = host => Receipts.create({site:snapshot.site, events:[{
    kind:"request", host, method:"GET", type:"image", outcome:"completed", status:200,
    time:new Date().toISOString()
  }]});
  const repeat = await SnapshotHistory.save(await fixture("repeat.test"), 1);
  const b = await SnapshotHistory.save(await fixture("b.test"), 1);
  const file = await fixture("file.test");
  const other = await SnapshotHistory.save(file, 1);
  $("#compareToggle").click();
  const select = (menu, id) => {
    $(menu).value = String(id);
    $(menu).dispatchEvent(new Event("change"));
  };
  await until(() => $("#compareSaved option[value='" + b + "']"), "missing receipt B");
  select("#compareSaved", b);
  $("#useComparison").click();
  await until(() => !$("#comparisonResult").hidden, "missing comparison");
  $("#repeatBaseline").open = true;
  select("#baselineSaved", repeat);
  $("#useBaseline").click();
  await until(() => $("[data-side=Repeat]"), "missing signed repeat");
  $("[data-side=Repeat]").click();
  await SnapshotHistory.remove([repeat]);
  await until(() => $("#comparisonResult").hidden && !$("#baselineSaved").value &&
    !$("#comparisonEvidence") && Number($("#compareSaved").value) === b, "stale repeat");
  $("#removeBaseline").click();
  await until(() => $("[data-side=B]"), "B unavailable after removing repeat");
  $("[data-side=B]").click();
  await SnapshotHistory.remove([b]);
  await until(() => $("#comparisonResult").hidden && !$("#compareSaved").value &&
    !$("#comparisonEvidence") && !$("[data-side=B]"), "stale receipt B");
  // A file remains independent, even when the identical save is deleted.
  const transfer = new DataTransfer();
  transfer.items.add(new File([JSON.stringify(file)], "test.json", {type:"application/json"}));
  $("#compareFile").files = transfer.files;
  $("#compareFile").dispatchEvent(new Event("change"));
  await until(() => $("[data-side=B]"), "missing file comparison");
  await SnapshotHistory.remove([other]);
  await until(() => !$("#compareSaved option[value='" + other + "']"), "stale menu option");
  if ($("#comparisonResult").hidden || !$("[data-side=B]")) throw Error("deleted save withdrew an independent file");
  await SnapshotHistory.remove([a.id]);
  await until(() => $("#report").hidden && $("#comparisonPanel").hidden && !$("[data-side=B]"), "stale receipt A");
}

// Run in a separate bundled extension page with the test website active.
// The native toolbar view is absent from the normal WebDriver tab list.
async function expandToolbar() {
  const api = globalThis.browser ?? globalThis.chrome;
  await api.action.openPopup();
  const limit = performance.now() + 8000;
  while (performance.now() < limit) {
    const [view] = api.extension.getViews({type:"popup"});
    const doc = view?.document;
    if (doc?.querySelector('#mapGraph button[data-host="127.0.0.1"]')?.getClientRects().length) {
      const expand = doc.getElementById("mapExpand");
      const home = doc.getElementById("home");
      if (!expand.getClientRects().length || home.clientHeight < 200 ||
          doc.body.scrollHeight > view.innerHeight + 1 || doc.body.scrollWidth > view.innerWidth + 1) {
        throw Error("Native toolbar does not fit the viewport");
      }
      home.scrollTop = home.scrollHeight;
      if (doc.getElementById("clear").getBoundingClientRect().bottom > view.innerHeight + 1) {
        throw Error("Toolbar footer is unreachable");
      }
      home.scrollTop = 0;
      expand.click();
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Error("Live map missing from native toolbar");
}
