// Run a packaged Chrome or Microsoft Edge pilot in a disposable profile.
// node tests/chrome.mjs --rounds 100 --screenshots /tmp/te-chrome
// node tests/chrome.mjs --edge --rounds 100 --screenshots /tmp/te-edge
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { stopWorker, until } from "./chromium-worker.mjs";
import watchDestinations from "./stage18-review.js";
import markedRequests from "./stage19-review.js";
import pageActivity from "./stage20-review.js";
import { retainedRows, repeatEvidence, runBurst } from "./eviction.js";
import { installRepeatProbe } from "./stage12-probe.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const { values } = parseArgs({ options: {
  edge: { type: "boolean", default: false },
  review: { type: "boolean", default: false },
  repeat: { type: "boolean", default: false },
  baseline: { type: "boolean", default: false },
  "digest-recovery": { type: "boolean", default: false },
  restore: { type: "boolean", default: false },
  addon: { type: "string" },
  rounds: { type: "string", default: "1" },
  screenshots: { type: "string" }
} });
const digestRecovery = values["digest-recovery"];
assert(!digestRecovery || !(values.repeat || values.baseline || values.restore || values.rounds !== "1"),
  "Run the timing regression in its own profile");
assert(!values.review || !(values.repeat || values.baseline || digestRecovery || values.restore || values.rounds !== "1"),
  "Run --review on its own or with --edge");
const rounds = Number(values.rounds);
assert(Number.isSafeInteger(rounds) && rounds > 0, "Supply a positive --rounds value");
const target = values.edge ? "edge" : "chrome";
const browserName = values.edge ? "Microsoft Edge" : "Chrome";
const source = resolve(values.addon ?? join("output", target));
const manifest = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
assert(!manifest.permissions.some(p => ["webRequestBlocking", "declarativeNetRequestFeedback", "debugger"].includes(p)));
const output = values.screenshots;
if (output) await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), "te-" + target + "-"));
const profile = join(temporary, "profile");
const addon = join(temporary, target);
const failures = [];

async function screenshot(page, name) {
  if (output) await page.locator("body").screenshot({ path: join(output, target + "-" + name + ".png") });
}

async function storeShot(page, name) {
  if (!output) return;
  const size = page.viewportSize();
  await page.setViewportSize({width:1280, height:800});
  await page.evaluate(() => scrollTo(0,0));
  await page.screenshot({path:join(output, target + "-" + name + ".png")});
  await page.setViewportSize(size);
}

async function launch(profileDir = profile) {
  // Use the same unpacked directory across restarts. Reinstalling the
  // extension would discard the dynamic rule whose persistence we test.
  const ctx = await chromium.launchPersistentContext(profileDir, {
    channel: values.edge ? "msedge" : "chromium",
    executablePath: values.edge ? process.env.MSEDGE : process.env.CHROMIUM,
    headless: true, acceptDownloads: true,
    ignoreDefaultArgs: values.restore ? ["--disable-back-forward-cache"] : [],
    args: ["--disable-extensions-except=" + addon, "--load-extension=" + addon,
      "--host-resolver-rules=MAP *.test 127.0.0.1", "--no-proxy-server"]
  });
  ctx.setDefaultTimeout(10000);
  ctx.on("weberror", e => {
    const message = e.error().message;
    failures.push(privateDiagnostic(message) ? "Private review data in browser error" : message);
  });
  return ctx;
}

async function extensionWorker(ctx) {
  const predicate = w => w.url().endsWith("/" + manifest.background.service_worker);
  return ctx.serviceWorkers().find(predicate) || ctx.waitForEvent("serviceworker", { predicate, timeout:30000 });
}

async function openPopup(ctx, page) {
  if (values.edge) assert.match(await page.evaluate(() => navigator.userAgent), /Edg\//, "Expected Microsoft Edge");
  const worker = await extensionWorker(ctx);
  // Use a packaged extension page to look up the fixture tab. A service worker
  // can be asleep after a restart even when Playwright still lists its URL.
  const popup = await ctx.newPage();
  await popup.goto(new URL("lab.html", worker.url()).href);
  const tabId = await popup.evaluate(async url =>
    (await chrome.tabs.query({})).find(tab => tab.url === url)?.id, page.url());
  assert(Number.isInteger(tabId), "Fixture tab does not have host access");
  const url = new URL("popup.html?tabId=" + tabId, worker.url());
  await popup.goto(url.href);
  assert.match(await popup.title(), /Transparency Engine/);
  const command = async (type = "state", args = {}) => {
    const reply = await popup.evaluate(msg => chrome.runtime.sendMessage(msg), { tabId, type, ...args });
    if (!reply?.ok) throw new Error(type + " failed: " + JSON.stringify(reply));
    return reply.value;
  };
  const state = async () => command();
  const installed = () => popup.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
  const change = async (type, data) => {
    const { site, pageId } = await state();
    return command(type, { site, pageId, ...data });
  };
  return { popup, tabId, state, change, installed };
}

async function checkStandardRules(popup) {
  // Unpacked-build diagnostics only. These are hypothetical requests evaluated
  // by Chromium. No connection to any real service domain is made.
  const [rule] = JSON.parse(await readFile(join(addon, "standard.json"), "utf8"));
  const domains = rule.condition.requestDomains;
  assert.equal(rule.action.type, "block");
  assert.equal(new Set(domains).size, 7);
  const cases = domains.flatMap(host => [
    [host, "image", "shop.test", true],
    ["sub." + host, "script", "shop.test", true],
    [host, "image", host, false],
    ["lookalike-" + host, "image", "shop.test", false],
    [host + ".other.test", "image", "shop.test", false],
    [host, "main_frame", "shop.test", false]
  ]);
  const matches = await popup.evaluate(rows => Promise.all(rows.map(async ([host, type, origin]) => {
    const result = await chrome.declarativeNetRequest.testMatchOutcome({
      url: "https://" + host + "/", initiator: "https://" + origin + "/", type
    });
    return result.matchedRules;
  })), cases);
  cases.forEach(([host, type, origin, blocked], i) => {
    const expected = blocked ? [{ rulesetId: "standard", ruleId: rule.id }] : [];
    assert.deepEqual(matches[i], expected, [type, origin, host].join(" / "));
  });
  console.log("Standard rules passed", cases.length, "synthetic checks across seven domains.");
}

function checkIdentification(snapshot) {
  assert.equal(snapshot.identificationVersion, 1);
  assert.doesNotMatch(JSON.stringify(snapshot),
    /fixture-private|\/(?:jump|target\.png)|pixel\.png|data:image|https?:\/\/|"(?:_request|requestId|url|originUrl|documentUrl|redirectUrl)":/i);
  for (const entry of snapshot.events.filter(e => e.kind === "request")) {
    for (const key of ["chain", "hop"]) assert(Number.isSafeInteger(entry[key]) && entry[key] >= 1, key);
    if (entry.host === "127.0.0.1") {
      assert.equal(entry.initiator, "localhost");
      assert.equal(entry.initiatorSource, "initiator");
    }
  }
}

async function checkReceipt(popup) {
  await popup.click("#export");
  const fingerprint = await popup.textContent("#fingerprint");
  const checkpoint = await popup.textContent("#checkpoint");
  await screenshot(popup, "export");
  const [download] = await Promise.all([popup.waitForEvent("download"), popup.click("#save")]);
  console.log("Testing receipt download completion");
  const file = await download.path();
  const text = await readFile(file, "utf8");
  assert.doesNotMatch(text, /fixture-private|pixel\.png|data:image/);
  const { snapshot } = JSON.parse(text);
  checkIdentification(snapshot);
  assert.equal(snapshot.browser, browserName);
  assert.equal(snapshot.policyVersion, target + "-1");
  assert.equal(snapshot.version, manifest.version);
  assert.equal(snapshot.mode, "strict");
  assert(!("matches" in snapshot));
  assert(snapshot.events.some(e => e.kind === "canvas"));
  const images = snapshot.events.filter(e => e.host === "127.0.0.1" && e.type === "image");
  assert.equal(images.filter(e => e.outcome === "completed").length, 3);
  assert(images.filter(e => e.outcome === "completed").every(e => e.sendStage === true && e.responseStage === true));
  assert.doesNotMatch(text, /_pending|testHint|queryHint|testAddress/);
  assert(!images.some(e => e.outcome === "cancelled" || e.action === "block"),
    "A failed request cannot be attributed to this extension");
  const print = await openTool(popup, "#print", "receipt.html");
  await print.locator("main:not([hidden])").waitFor();
  assert((await print.innerText("#meta")).includes(browserName));
  assert.equal(await print.textContent("#checkpoint"), checkpoint);
  assert.equal(await print.textContent("#fingerprint"), fingerprint);
  assert.equal(await print.locator("tbody tr").count(), snapshot.events.length);
  assert.match(await print.innerText("#services"), /127\.0\.0\.1/);
  assert.match(await print.innerText("tbody"), /Prepared to send/);
  assert.match(await print.innerText("tbody"), /Response started/);
  assert.doesNotMatch(await print.innerText("body"), /fixture-private|pixel\.png|data:image/);
  assert.doesNotMatch(await print.innerText("tbody"), /\b(Block|Allow)(ed)?\b/i);
  const failed = snapshot.events.filter(e => e.outcome === "failed").length;
  assert((await print.textContent("#counts")).includes(" · " + failed + " failed"));
  await screenshot(print, "receipt");
  const pdf = await print.pdf({ format: "A4", path: output && join(output, target + "-print.pdf") });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  await print.close();

  async function checkFile(path, expected) {
    await popup.click("#back");
    await popup.click("#settings");
    await popup.setInputFiles("#verify", path);
    await popup.getByRole("heading", { name: expected }).waitFor();
  }
  const verify = path => execFileSync(process.execPath, ["tools/verify.mjs", path,
    "--fingerprint", fingerprint, "--checkpoint", checkpoint], { stdio: "pipe" });
  verify(file);
  await checkFile(file, /Valid receipt signature/i);
  const review = await openTool(popup, "#inspectSaved", "inspector.html");
  await review.locator("#report").waitFor();
  assert(await review.isHidden("#saveHistory"), "An imported JSON cannot become a local history entry");
  assert((await review.innerText("#meta")).includes(browserName));
  assert.equal(await review.locator("tbody tr").count(), snapshot.events.filter(e => e.kind === "request").length);
  for (const [choice, key] of [["prepared","sendStage"],["response","responseStage"]]) {
    await review.selectOption("#filter",choice);
    assert.equal(await review.locator("tbody tr").count(), snapshot.events.filter(e => e[key] === true).length);
  }
  await review.click("#reset");
  assert(!await review.evaluate(async () =>
    Object.keys(await chrome.storage.session.get(null)).some(k => k.startsWith("inspect:"))));
  // A v1 record without Stage 3 observations must never gain a path match or an initiating host.
  const legacy = await popup.evaluate(() => Receipts.create({
    site: "legacy.test", mode: "standard", version: "0.1.0",
    events: [{ kind: "request", host: "analytics.google.com", action: "allow", reason: "default",
      time: new Date().toISOString(), type: "image", method: "GET", outcome: "completed", status: 204 }]
  }));
  const upload = receipt => review.setInputFiles("#file", { name: "receipt.json",
    mimeType: "application/json", buffer: Buffer.from(JSON.stringify(receipt)) });
  // Sign synthetic hostnames locally. No request is made to these real services.
  const sample = await popup.evaluate(({event,browser,version}) => Receipts.create({
    site:"shop.test", browser, version, mode:"standard", identificationVersion:1,
    events:[
      {...event,endpoint:"ga4-collect",sendStage:true,responseStage:true},
      {...event,host:"www.googletagmanager.com",endpoint:"gtm-loader",type:"script",status:200},
      {...event,host:"analytics.google.com.other.test",outcome:"failed",company:"Google",url:"https://wrong.test/"}
    ]
  }), {event:legacy.snapshot.events[0],browser:browserName,version:manifest.version});
  await upload(sample);
  const google = review.locator('#companies button[value="Google"]');
  await google.waitFor();
  assert.match(await google.innerText(),/2 hosts · 2 rows/);
  await google.click();
  assert.equal(await review.locator("#groups .card").count(),2);
  await review.fill("#search","Alphabet Inc.");
  assert.equal(await review.locator("#groups .card").count(),2);
  await review.selectOption("#filter","prepared");
  assert.equal(await review.locator("tbody tr").count(),1);
  await review.locator(".card summary").click();
  assert.match(await review.innerText(".companyProfile"),/Associated company · Google/);
  assert.match(await review.innerText(".companyProfile"),/Alphabet Inc[.]/);
  assert.equal(await review.locator('.companyProfile a[href^="https://"]').count(),2);
  assert.match(await review.innerText("tbody"),/Response started/);
  await screenshot(review,"companies");
  await review.click("#reset");
  await review.click('#companies button[value="unknown"]');
  assert.equal(await review.locator("#groups .card").count(),1);
  assert.equal(await review.locator(".companyProfile").count(),0);
  await upload(legacy);
  await review.locator("#site").filter({ hasText: "legacy.test" }).waitFor();
  assert.match(await review.innerText("#gaps"), /Earlier receipt/);
  await review.locator(".card summary").click();
  assert.match(await review.innerText("tbody"), /Initiator unavailable/);
  assert.doesNotMatch(await review.innerText("tbody"), /Prepared to send|Response started/);
  await review.selectOption("#filter", "matches");
  assert.equal(await review.locator("tbody tr").count(), 0);
  legacy.snapshot.events[0].endpoint = "ga4-collect";
  await upload(legacy);
  await review.locator("#notice").waitFor();
  assert(await review.isHidden("#report"));
  await review.close();
  const tampered = JSON.parse(text);
  tampered.snapshot.events[0].host = "changed.test";
  const altered = join(temporary, "altered.json");
  await writeFile(altered, JSON.stringify(tampered));
  assert.throws(() => verify(altered), /checkpoint/i);
  await checkFile(altered, /Verification failed/i);
  await popup.click("#back");
  console.log("Verified the signed download in " + browserName + " and Node, rejected an edit and printed the matching receipt.");
}

async function checkInspector(popup) {
  const report = await openTool(popup, "#inspect", "inspector.html");
  await report.locator("#report").waitFor();
  assert.equal(new URL(report.url()).protocol, "chrome-extension:");
  assert.equal(new URL(report.url()).host, new URL(popup.url()).host);
  assert.equal(new URL(report.url()).pathname, "/inspector.html");
  assert.equal(await report.textContent("#site"), "localhost");
  const card = report.locator("#groups .card").filter({ has: report.locator("summary", { hasText: "127.0.0.1" }) });
  assert.equal(await card.count(), 1);
  assert.equal(await card.locator("summary .name").innerText(), "Unidentified service");
  if (!await card.evaluate(el => el.open)) await card.locator("summary").click();
  const rows = card.locator("tbody tr");
  await rows.first().waitFor();
  const scroller = card.getByRole("region", {name:/Request details for 127\.0\.0\.1/});
  assert.equal(await scroller.evaluate(el => el.tabIndex), 0);
  assert.equal(await rows.count(), 2);
  for (const [index, status] of [307, 200].entries()) {
    const row = await rows.nth(index).innerText();
    assert(row.includes("localhost") && row.includes("HTTP " + status) && row.includes("Step " + (index + 1)), row);
  }
  assert.doesNotMatch(await report.innerText("#report"), /fixture-private|pixel\.png|target\.png/);
  await screenshot(report, "inspector");
  await storeShot(report, "inspect");
  assert(await report.isVisible("#saveHistory"), "Fresh snapshot should offer opt-in history");
  assert.equal(await report.locator("#historyList li").count(), 0);
  await report.selectOption("#retention", "7");
  await report.click("#saveHistory");
  await report.locator("#historyList .openHistory").waitFor();
  await screenshot(report, "history");
  await report.reload();
  await report.click("#showHistory");
  await report.locator("#historyList .openHistory").click();
  await report.locator("#origin").filter({hasText:/Local history/}).waitFor();
  assert.equal(await report.textContent("#site"), "localhost");
  assert(await report.isHidden("#saveHistory"));
  if (await report.isHidden("#historyPanel")) await report.click("#showHistory");
  await report.locator("#historyList .removeHistory").click();
  await report.click("#confirmDelete");
  await report.locator("#historyCount").filter({hasText:/No saved snapshots/}).waitFor();
  await report.close();
}

async function openTool(parent, selector, file) {
  // A newly opened tab can also belong to the browser itself. Wait for
  // the requested extension page, including when it starts at about:blank.
  const ctx = parent.context();
  const previous = new Set(ctx.pages());
  const expected = new URL(file, parent.url());
  await parent.click(selector);
  return until(() => ctx.pages().find(page => {
    if (previous.has(page) || !page.url()) return false;
    const url = new URL(page.url());
    return url.protocol === "chrome-extension:" && url.host === expected.host && url.pathname === expected.pathname;
  }), file);
}

async function checkTraceTools(trace) {
  console.log("Testing Flow Lab");
  const lab = await openTool(trace, 'nav a[href="lab.html"]', "lab.html");
  await lab.locator("#experiment").waitFor();
  assert.match(await lab.innerText("#status"), /8 cases.*24 trials.*0 requests sent/);
  const matches = () => lab.locator("#matched td").allInnerTexts();
  assert.deepEqual(await matches(), ["A", "B", "A"]);
  await lab.click('[data-case="independent"]');
  assert.deepEqual(await matches(), ["A", "A", "A"]);
  await screenshot(lab, "flow-lab");
  await lab.click('[data-case="post"]');
  assert(!await lab.isChecked("#checkBody"));
  assert.match(await lab.innerText("#result"), /unknown/i);
  await lab.check("#checkBody");
  await lab.locator("#result").filter({ hasText: /follows/i }).waitFor();
  assert.deepEqual(await matches(), ["A", "B", "A"]);
  await lab.check("#baselineMode");
  await lab.locator("#matched td").nth(4).waitFor();
  assert(!await lab.isChecked("#checkBody"));
  await lab.click('[data-case="variable"]');
  assert.deepEqual(await matches(), ["A","Hash A","B","B","A"]);
  assert.equal(await lab.locator("#finding").getAttribute("data-result"), "variable");
  await lab.click('[data-case="post"]');
  assert.equal(await lab.locator("#finding").getAttribute("data-result"), "inconclusive");
  await lab.close();

  const aliases = await openTool(trace, 'nav a[href="aliases.html"]', "aliases.html");
  const address = "fixture-private+alias@relay.test";
  await aliases.fill("#site", "shop.test");
  await aliases.fill("#alias", address);
  await aliases.click("#save");
  const saved = aliases.locator("#records li").filter({ hasText: "shop.test" });
  await saved.waitFor();
  assert.equal(await aliases.inputValue("#alias"), "");
  await aliases.reload();
  await saved.waitFor();
  await aliases.fill("#recipient", address);
  await aliases.click("#check");
  await aliases.locator("#match").filter({ hasText: "shop.test" }).waitFor();
  assert.equal(await aliases.inputValue("#recipient"), "");
  await aliases.fill("#sender", "mailer.test");
  await aliases.click("#addNote");
  await saved.filter({ hasText: "mailer.test" }).waitFor();
  await aliases.locator("#chronology").filter({hasText:"mailer.test"}).waitFor();
  const sample = await aliases.evaluate(() => Receipts.create({site:"shop.test",
    events:[{kind:"request",host:"mailer.test",method:"GET",type:"image",
      time:new Date().toISOString(),outcome:"completed"}]}));
  const compare = () => aliases.setInputFiles("#aliasReceipt", {name:"sample.json",
    mimeType:"application/json", buffer:Buffer.from(JSON.stringify(sample))});
  await compare();
  await aliases.locator("#receiptReview").filter({hasText:/Signature verified.*1 exact sender match/}).waitFor();
  assert.doesNotMatch(await aliases.innerText("body"), /fixture-private/);
  await screenshot(aliases, "alias");
  await aliases.click("#forgetReceipt");
  assert.equal(await aliases.textContent("#receiptReview"), "");
  sample.snapshot.events[0].host = "changed.test";
  await compare();
  await aliases.locator("#receiptReview").filter({hasText:/Could not verify/}).waitFor();
  await aliases.click("#clear");
  await aliases.click("#confirm");
  await aliases.locator("#empty").waitFor();
  assert.equal(await aliases.locator("#records li").count(), 0);
  await aliases.fill("#recipient", address);
  await aliases.click("#check");
  await aliases.locator("#status").filter({ hasText: /no match/i }).waitFor();
  await aliases.close();
}

const reviewDriver = await readFile(new URL("./stage17-review.js", import.meta.url), "utf8");
const review = (trace, task) => trace.evaluate("(" + reviewDriver + ")(" + JSON.stringify(task) + ")");
const reviewPrivate = /te-[0-9a-f]{32}|example[.]invalid|trace-example|fixture-private|testHint|queryHint|reviewOptions|traceReview|markId|throughId|beforeMs|afterMs|comparisonGuide|reportRows|What to inspect first|Before the mark|After the mark|Test address matched|No exact query match|Review nearby requests|hashTest|SHA-256 matched|Destinations in this watch|probe=|\/hits\b|\/review-(?:keep|strip|end|hash)/i;
const reviewSecrets = new Set();
const hasSecret = text => [...reviewSecrets].some(token => text.includes(token));
const reviewLeak = text => reviewPrivate.test(text) || hasSecret(text);
// An exception or console entry can occur before the driver learns the pair.
// Receipts contain legitimate digests, so this broader rule is for diagnostics only.
const privateDiagnostic = text => reviewLeak(text) || /[0-9a-f]{64}/i.test(text);
const destinations = (tab, task) => tab.evaluate(watchDestinations, {task, secrets:[...reviewSecrets]});

function rememberAddress(marker) {
  assert(/^te-[0-9a-f]{32}@example[.]invalid$/.test(marker) && !reviewSecrets.has(marker), "Expected a fresh generated address");
  reviewSecrets.add(marker);
  reviewSecrets.add(createHash("sha256").update(marker).digest("hex"));
  return marker;
}

// Do not pass generated addresses to fill(), whose timeout logs quote the input.
async function setMarker(page, marker) {
  assert(/^te-[0-9a-f]{32}@example[.]invalid$/.test(marker), "Missing generated address");
  await page.evaluate(value => { document.getElementById("marker").value = value; }, marker);
}

async function checkReviewRecord(popup, record) {
  assert(!reviewLeak(JSON.stringify(record)), "Private review data in saved record");
  await popup.evaluate(watchDestinations, {task:"record", record, secrets:[...reviewSecrets]});
}

async function checkReviewExport(popup) {
  // Test the saved bytes and both renderers with the review still open.
  await popup.reload();
  await popup.click("#export");
  await destinations(popup, "audit");
  const [download] = await Promise.all([popup.waitForEvent("download"), popup.click("#save")]);
  const file = await download.path();
  const raw = await readFile(file, "utf8");
  assert(!reviewLeak(raw), "Private review data in download");
  await checkReviewRecord(popup, JSON.parse(raw));
  const print = await openTool(popup, "#print", "receipt.html");
  await print.locator("main:not([hidden])").waitFor();
  assert(!reviewLeak(await print.innerText("main")), "Private review data in standalone view");
  await destinations(print, "audit");
  await print.close();
  await popup.click("#back");
  await popup.click("#settings");
  await popup.setInputFiles("#verify", file);
  const imported = await openTool(popup, "#inspectSaved", "inspector.html");
  await imported.locator("#report #groups .card").first().waitFor();
  assert(!reviewLeak(await imported.textContent("#report")), "Private review data in imported view");
  await destinations(imported, "audit");
  await imported.close();
  await popup.reload();
}

async function checkOpenReview(popup, trace, change, marked) {
  const run = task => destinations(trace, task);
  const size = trace.viewportSize();
  await trace.setViewportSize({width:320, height:640});
  await trace.emulateMedia({forcedColors:"active"});
  await run("narrow");
  if (marked) await marked("narrow");
  await trace.emulateMedia({media:"print", forcedColors:"none"});
  assert(await trace.isHidden("#live") && await trace.isHidden("#traceReview") && await trace.isVisible("#tracePrintNotice"));
  await trace.emulateMedia({media:"screen"});
  await trace.setViewportSize(size);
  await run("zoom");
  await run("restore");
  await stopWorker(trace.context(), popup);
  await checkReviewRecord(popup, await change("receipt"));
  if (marked) {
    const history = await openTool(popup, "#inspect", "inspector.html");
    await history.click("#saveHistory");
    await history.locator("#historyList .openHistory").waitFor();
    const saved = await history.evaluate(async () => {
      const [{id}] = await SnapshotHistory.list();
      const record = await SnapshotHistory.read(id);
      await SnapshotHistory.remove([id]);
      return record;
    });
    assert(saved?.snapshot, "Missing saved record");
    await checkReviewRecord(popup, saved);
    await destinations(history, "audit");
    await history.close();
  }
  await checkReviewExport(popup);
  await trace.bringToFront();
}

async function checkDestinations(page, popup, trace, change) {
  const run = task => destinations(trace, task);
  const start = async task => rememberAddress(await run(task));
  const counts = async path => (await fetch(new URL(path, page.url()))).json();
  const hashCount = async expected => {
    const data = await counts("/review-hash-counts");
    assert(data.hashed === expected && Object.keys(data).length === 1, "Unexpected hash receiver count");
  };
  await hashCount(0);
  await setMarker(page, await start("reads"));
  await page.click("#readMarker");
  await page.locator("#markerResult").filter({hasText:"Requested the counter without the address."}).waitFor();
  await trace.bringToFront();
  await run("counter");
  await run("stop");

  const cases = [
    ["keep", "#keepMarker", "Image loaded for Keep. Check the counter in another tab.", 0],
    ["stale", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 1],
    ["strip", "#stripMarker", "Image loaded for Remove. Check the counter in another tab.", 1],
    ["off", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 2],
    ["replace", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 3]
  ];
  let marker;
  for (const [task, button, confirmation, total] of cases) {
    // Clear after Keep so the stale address goes through Replace for
    // the first time. A repeated image URL can reuse a decoded image.
    if (task === "stale") await start("clear");
    else marker = await start(task === "off" ? "literal" : "start");
    await run("audit");
    await setMarker(page, marker);
    await page.click(button);
    await page.locator("#redirectResult").filter({hasText:confirmation}).waitFor();
    await hashCount(total);
    const counts17 = await counts("/review-counts");
    assert(counts17.marked === 2 && counts17.unmarked === (["keep", "stale"].includes(task) ? 1 : 2), "Unexpected address receiver count");
    await trace.bringToFront();
    await run(task);
    if (task !== "replace") {
      if (task !== "keep") await run("stop");
      continue;
    }
    await checkOpenReview(popup, trace, change);
    assert(await trace.locator("#traceReview [data-host]").count() === 2, "Review lost after worker restart");
    await run("audit");
    await run("stop");
  }
  await run("synthetic");
  await hashCount(3);
}

async function checkMarkedRequests(page, popup, trace, change) {
  const counts = async () => {
    const read = async path => (await fetch(new URL(path, page.url()))).json();
    const {marked, unmarked} = await read("/review-counts");
    const {hashed} = await read("/review-hash-counts");
    return [marked, unmarked, hashed];
  };
  const delta = async before => (await counts()).map((value, i) => value - before[i]);
  const send = async (marker, button, action) => {
    await setMarker(page, marker);
    const before = await counts();
    await page.click(button);
    await page.locator("#redirectResult").filter({hasText:"Image loaded for " + action + "."}).waitFor();
    const arrivals = await delta(before);
    await trace.bringToFront();
    return arrivals;
  };
  const start = await counts();
  for (const exercise of ["replace", "multi", "off"]) {
    const run = task => trace.evaluate(markedRequests, {task, exercise, secrets:[...reviewSecrets]});
    const marker = rememberAddress(await destinations(trace, exercise === "off" ? "literal" : "start"));
    if (exercise === "multi") await run("mark");
    assert.deepEqual(await send(marker, "#keepMarker", "Keep"), [1,0,0]);
    if (exercise === "multi") assert.deepEqual(await send(marker, "#stripMarker", "Remove"), [0,1,0]);
    else {
      await run("mark");
      assert.deepEqual(await send(marker, "#hashMarker", "Replace"), [0,0,1]);
    }
    await run("compare");
    await run("inspect");
    if (exercise === "replace") await checkOpenReview(popup, trace, change, run);
    await destinations(trace, "audit");
    await run("erased");
    await destinations(trace, "audit");
  }
  await trace.evaluate(markedRequests, {task:"synthetic", secrets:[...reviewSecrets]});
  assert.deepEqual(await delta(start), [3,1,2]);
  await checkPageActivity(page, popup, trace, change, send, counts, delta);
}

async function checkPageActivity(page, popup, trace, change, send, counts, delta) {
  const start = await counts();
  for (const exercise of ["reads", "address", "redirect", "quiet", "off"]) {
    let boundary = 0;
    const run = task => trace.evaluate(pageActivity, {task, exercise, boundary, secrets:[...reviewSecrets]});
    await run("start");
    if (exercise === "reads") {
      await page.click("#read");
      await trace.bringToFront();
      boundary = await run("mark");
      await page.click("#readAudio");
    } else if (exercise === "address") {
      await setMarker(page, rememberAddress(await trace.inputValue("#testAddress")));
      await page.click("#readMarker");
      await page.locator("#markerResult").filter({hasText:"Requested the counter without the address."}).waitFor();
      await trace.bringToFront();
      boundary = await run("mark");
      await page.click("#sendMarker");
      await page.locator("#markerResult").filter({hasText:"Receiver confirmed this test address."}).waitFor();
    } else if (exercise === "redirect") {
      const marker = rememberAddress(await trace.inputValue("#testAddress"));
      assert.deepEqual(await send(marker, "#keepMarker", "Keep"), [1,0,0]);
      boundary = await run("mark");
      assert.deepEqual(await send(marker, "#stripMarker", "Remove"), [0,1,0]);
    } else {
      boundary = await run("mark");
    }
    await trace.bringToFront();
    await run("compare");
    if (exercise !== "quiet" && exercise !== "off") {
      if (output && exercise !== "redirect") {
        const shot = exercise === "reads" ? "reads" : "comparison";
        await trace.locator("#compareBox").screenshot({path: join(output, target + "-stage-20-" + shot + ".png")});
      }
      if (exercise === "reads") {
        await trace.locator("#comparisonGuide [data-inspect=reports]").press("Enter");
        assert(await trace.locator("#reportRows th").first().evaluate(el => document.activeElement === el));
      }
      await run("inspect");
      if (exercise === "address") await checkOpenReview(popup, trace, change, run);
    }
    await destinations(trace, "audit");
    await run("erased");
    await destinations(trace, "audit");
  }
  assert.deepEqual(await delta(start), [1,1,0]);
}

async function checkLiveReview(page, popup, trace, change) {
  const ctx = page.context();
  let leaked = false;
  const inspect = message => { leaked ||= privateDiagnostic(message.text()); };
  ctx.on("console", inspect);
  await setMarker(page, rememberAddress(await review(trace, "start")));
  await page.click("#reviewPair");
  await page.locator("#markerResult").filter({hasText:"Receiver confirmed this test address."}).waitFor();
  await trace.bringToFront();
  await review(trace, "read");
  await trace.press("#details [data-review=nearby]", "Enter");
  await review(trace, "pair");
  const size = trace.viewportSize();
  await trace.setViewportSize({width:320, height:640});
  await trace.emulateMedia({forcedColors:"active"});
  await review(trace, "layout");
  await trace.emulateMedia({media:"print", forcedColors:"none"});
  assert(await trace.isHidden("#live") && await trace.isHidden("#traceReview") && await trace.isVisible("#tracePrintNotice"));
  await trace.emulateMedia({media:"screen"});
  await trace.setViewportSize(size);

  // Exactly three requests and 1,000 page reports. The first 201 starts
  // withdraw a live review even when its anchor is still retained.
  await page.click("#testEmail");
  const burst = n => page.evaluate(count => {
    const field = document.querySelector("#demoEmail");
    for (let i = 0; i < count; i++) void field.value;
  }, n);
  await burst(await review(trace, "refresh"));
  await review(trace, "discard");
  await burst(1000);
  await review(trace, "cap");
  await review(trace, "erased");

  const counts = async () => (await fetch(new URL("/review-counts", page.url()))).json();
  assert.deepEqual(await counts(), {marked:0, unmarked:0});
  for (const keep of [true, false]) {
    await setMarker(page, rememberAddress(await review(trace, "start")));
    await page.click(keep ? "#keepMarker" : "#stripMarker");
    await page.locator("#redirectResult").filter({hasText:keep ?
      "Image loaded for Keep. Check the counter in another tab." : "Image loaded for Remove. Check the counter in another tab."}).waitFor();
    assert.deepEqual(await counts(), {marked:1, unmarked:Number(!keep)});
    await review(trace, keep ? "keep" : "strip");
    if (keep) {
      await stopWorker(ctx, popup);
      assert(!reviewLeak(JSON.stringify(await change("receipt"))), "Private review data in signed snapshot");
      assert.equal(await trace.locator("#traceReview [data-row]").count(), 2);
    } else {
      await checkReviewExport(popup);
    }
    await trace.click("#stop");
    await review(trace, "erased");
  }
  await trace.click("#actionCheck");
  await trace.locator("#actionBox").waitFor();
  await page.click("#testEmail");
  await review(trace, "action");
  await trace.locator("#start").waitFor();
  const synthetic = await readFile(new URL("./stage17-synthetic.js", import.meta.url), "utf8");
  assert(await trace.evaluate("(" + synthetic + ")(false)"));
  await checkDestinations(page, popup, trace, change);
  await checkMarkedRequests(page, popup, trace, change);
  ctx.off("console", inspect);
  assert(!leaked, "Private review data in console");
}

async function checkTrace(page, popup, change) {
  console.log("Testing trace controls");
  const trace = await openTool(popup, "#trace", "trace.html");
  await trace.locator("#start").waitFor();
  assert.equal(await trace.innerText("#site"), "localhost");
  assert(await trace.isChecked("#canvas"));
  assert(!await trace.isChecked("#email"));
  await trace.uncheck("#canvas");
  assert(await trace.isDisabled("#start"));
  await trace.check("#canvas");
  const original = await page.evaluateHandle(() => ({
    email: Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get,
    fetch: window.fetch, canvas: HTMLCanvasElement.prototype.toDataURL
  }));
  const restored = () => until(() => page.evaluate(before =>
    before.email === Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get &&
    before.fetch === window.fetch && before.canvas === HTMLCanvasElement.prototype.toDataURL, original),
    "page methods restored after stop");
  await page.evaluate(() => {
    // Ordinary page events cannot opt into reading or discover the channel later.
    let visible = false;
    document.addEventListener("te:channel", () => { visible = true; }, {once:true});
    document.dispatchEvent(new CustomEvent("te:attach"));
    document.dispatchEvent(new CustomEvent("te:watch", {detail:"email"}));
    if (visible) throw new Error("The one-time rendezvous was still available");
  });
  await restored();
  await screenshot(trace, "trace-start");
  assert(!await trace.isChecked("#query"));
  assert(!await trace.isChecked("#test"));
  assert(!await trace.isChecked("#audio"));
  await trace.check("#query");
  await trace.check("#audio");
  await trace.check("#email");
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await trace.click("#return");
  await page.click("#read");
  const event = (kind, text) => trace.locator("#events button." + kind).filter({ hasText: text });
  const email = event("read", "Email field read");
  const request = event("request", "localhost");
  await event("read", /canvas|toDataURL/i).waitFor();
  // A page report alone must leave the baseline request count at zero.
  const rows = trace.locator("#comparisonRows tr");
  const periodTotal = async side => {
    const button = rows.locator('[data-first][data-period="' + side + '"]');
    assert.equal(await button.innerText(), "1");
    const empty = rows.locator("td").nth(side === "after" ? 0 : 1);
    assert.equal(await empty.innerText(), "0");
    assert.equal(await empty.locator("button").count(), 0);
    return button;
  };
  assert(await trace.isVisible("#mark"), "Live trace should offer a comparison marker");
  await trace.click("#mark");
  await page.click("#testEmail");
  await email.filter({ hasText: "localhost" }).waitFor();
  await event("call", /fetch/i).waitFor();
  await request.filter({ hasText: "HTTP 200" }).click();
  const details = trace.locator("#details");
  assert.match(await details.innerText(), /GET.*localhost/);
  assert.match(await details.innerText(), /contents unknown/i);
  // The field read and fetch are unrelated. Neither the trace nor a signed
  // snapshot should expose the fixture's address, request path or stack.
  assert.doesNotMatch(await trace.innerText("#live"), /trace-example|fixture-private|\/hits|https?:\/\//);
  await screenshot(trace, "trace");
  await details.getByRole("button", { name: /Email field read/ }).click();
  assert.match(await details.innerText(), /Possible script host.*localhost/);
  await trace.selectOption("#filter", "request");
  assert.equal(await email.count(), 0);
  assert.equal(await request.count(), 1);
  // A filter hiding network activity must not affect the comparison.
  const requestId = await request.getAttribute("data-id");
  await trace.selectOption("#filter", "read");
  assert.equal(await request.count(), 0);
  await trace.click("#finish");
  await rows.waitFor();
  const header = await rows.locator("th").innerText();
  assert.match(header, /localhost/);
  assert.match(header, /GET/);
  const after = await periodTotal("after");
  await after.press("Enter");
  const originalRow = trace.locator("#traceReview [data-row]");
  assert.equal(await originalRow.getAttribute("data-row"), requestId);
  await originalRow.press("Enter");
  const detail = await trace.innerText("#traceReview .reviewDetail");
  assert(/GET.*localhost/.test(detail) && /contents unknown/i.test(detail) && /No single query value/.test(detail),
    "Missing original request or query explanation");
  await trace.press("#traceReview [data-review=close]", "Enter");
  assert(await after.evaluate(button => button === document.activeElement), "Lost count focus");
  assert.equal(await trace.inputValue("#filter"), "read");
  assert.doesNotMatch(await trace.innerText("#comparison"), /trace-example|fixture-private|\/hits|https?:\/\//);
  await screenshot(trace, "comparison");
  await trace.selectOption("#filter", "all");
  console.log("Testing audio and email examples");
  await page.click("#readAudio");
  await event("read", /Audio read/).waitFor();
  await page.click("#sendExample");
  await page.locator("#deliveryResult").filter({hasText:"Receiver confirmed"}).waitFor();
  await request.filter({hasText:"Possible email in URL"}).filter({hasText:"HTTP 200"}).click();
  assert.match(await details.innerText(), /query value looked like an email/i);
  assert.match(await details.innerText(), /prepared to send/i);
  assert.match(await details.innerText(), /2 retained/);
  assert.doesNotMatch(await trace.innerText("#live"), /trace-example|test.invalid|%40|\/delivery/);
  await screenshot(trace, "evidence");
  await trace.selectOption("#filter", "possibleEmail");
  assert.equal(await request.count(), 1);
  assert.match(await request.innerText(), /Possible email in URL/);
  const stored = await trace.evaluate(async () => [await chrome.storage.session.get(null), await chrome.storage.local.get(null)]);
  assert.doesNotMatch(JSON.stringify(stored), /queryHint|testHint|trace-example|test\.invalid|\/delivery|getChannelData/);
  const { snapshot } = await change("receipt");
  assert(snapshot.events.every(e => e.kind === "request" || e.kind === "canvas"));
  assert.doesNotMatch(JSON.stringify(snapshot), /trace-example|fixture-private|\/hits|"comparison":|queryHint|testHint|\/delivery|test.invalid|getChannelData/);
  assert(snapshot.events.some(e => e.type === "xmlhttprequest" && e.sendStage && e.responseStage));

  await trace.click("#stop");
  await trace.locator("#start").waitFor();
  assert.equal(await trace.locator("#events button").count(), 0);
  assert.equal(await rows.count(), 0);
  assert.equal(await details.textContent(), "");
  await restored();
  assert.equal(await trace.inputValue("#filter"), "all");
  assert(!await trace.isChecked("#email"));
  assert(!await trace.isChecked("#query"));
  assert(!await trace.isChecked("#audio"));

  // Exact matching works on its own, without hooks or general email checks.
  await trace.uncheck("#canvas");
  await trace.check("#test");
  await trace.click("#start");
  console.log("Testing address selection");
  await trace.locator("#selectAddress").waitFor();
  await trace.click("#selectAddress");
  const marker = await trace.inputValue("#testAddress");
  await setMarker(page, marker);
  await page.click("#readMarker");
  await request.filter({hasText:"HTTP 200"}).waitFor();
  assert(await trace.isDisabled("#showExact"));
  await page.click("#sendMarker");
  await page.locator("#markerResult").filter({hasText:"Receiver confirmed"}).waitFor();
  await trace.click("#showExact");
  await details.filter({hasText:"Response started"}).waitFor();
  assert.equal(await trace.inputValue("#filter"),"exact");
  assert.equal(await request.count(),1);
  assert.match(await details.innerText(), /Test address matched/);
  assert.doesNotMatch(await details.innerText(), /example\.invalid|\/marker|probe=/);
  await screenshot(trace,"test-address");
  await trace.selectOption("#filter","all");
  assert.equal(await trace.locator("#events .read, #events .call").count(),0);
  const saved = await trace.evaluate(async () => [await chrome.storage.session.get(null), await chrome.storage.local.get(null)]);
  assert.doesNotMatch(JSON.stringify([saved, await change("receipt")]),/testAddress|queryHint|testHint|te-[a-f0-9]{32}|example\.invalid|\/marker/);
  await trace.click("#clear");
  assert.notEqual(await trace.inputValue("#testAddress"),marker);
  assert(await trace.isDisabled("#showExact"));
  await trace.click("#stop");
  await trace.locator("#start").waitFor();
  assert.equal(await trace.inputValue("#testAddress"),"");
  assert(!await trace.isChecked("#test"));
  console.log("Verified company grouping, signed browser stages and isolated test-address tracing.");
  await checkLiveReview(page, popup, trace, change);

  // URL review can run alone without any instrumented reads or script calls.
  await trace.uncheck("#canvas");
  await trace.check("#query");
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await page.click("#sendExample");
  await request.filter({hasText:"Possible email in URL"}).waitFor();
  assert.equal(await trace.locator("#events .read, #events .call").count(), 0);
  await restored();
  await trace.click("#stop");
  await trace.locator("#start").waitFor();

  // Advance only this throwaway extension page's clock. The watched document
  // must restore its methods on disconnect, even if its own clock hasn't moved.
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await page.click("#testEmail");
  await request.waitFor();
  await trace.click("#mark");
  await page.click("#read");
  await event("read", /canvas/i).waitFor();
  await trace.click("#finish");
  await rows.waitFor();
  await periodTotal("before");
  await review(trace, "open");
  await trace.evaluate(() => {
    window.originalNow = Date.now;
    Date.now = () => window.originalNow() + 301000;
  });
  await trace.locator("#message").filter({hasText:/elapsed/}).waitFor();
  await trace.evaluate(() => { Date.now = window.originalNow; delete window.originalNow; });
  await review(trace, "erased");
  assert.equal(await trace.locator("#events button").count(), 0);
  assert.equal(await rows.count(), 0);
  assert.equal(await trace.locator("#reportRows tr").count(), 0);
  await restored();
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await page.click("#testEmail");
  await review(trace, "open");
  await popup.reload();
  await popup.getByRole("button", {name:"Stop trace"}).click();
  await review(trace, "erased");
  await trace.locator("#stop").waitFor({ state:"hidden" });
  await restored();
  await original.dispose();
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await trace.selectOption("#filter", "all");
  await trace.click("#mark");
  await page.click("#testEmail");
  await event("call", /fetch/i).waitFor();
  await request.waitFor();
  assert.equal(await email.count(), 0, "Email reads must stay off unless explicitly selected");
  await trace.click("#finish");
  await rows.waitFor();
  await trace.click("#resetComparison");
  assert.equal(await rows.count(), 0);
  assert.equal(await request.count(), 1, "Resetting the comparison must preserve live events");
  await page.click("#sendExample");
  await request.nth(1).waitFor();
  assert.equal(await request.filter({hasText:"Possible email in URL"}).count(),0);
  // A long destination must wrap inside its own column at narrow widths.
  // The test resolver points *.test at the loopback fixture, which rejects
  // unrecognised hosts. A failed image is still a browser observation.
  await trace.click("#clear");
  await trace.click("#mark");
  const longHost = "quite-a-long-synthetic-destination-for-this-test.example.test";
  await page.evaluate(host => window.imageRequest(host), longHost);
  await event("request", longHost).waitFor();
  await trace.click("#finish");
  await rows.waitFor();
  await periodTotal("after");
  const size = trace.viewportSize();
  await trace.setViewportSize({width:360, height:740});
  const fits = await rows.locator("th").evaluate(cell => cell.scrollWidth <= cell.clientWidth + 1);
  assert(fits, "A long hostname overflows the request counts");
  await trace.setViewportSize(size);
  await review(trace, "open");
  await page.reload();
  await review(trace, "erased");
  await trace.locator("#stop").waitFor({ state: "hidden" });
  assert.equal(await trace.locator("#events button").count(), 0);
  assert.equal(await rows.count(), 0);
  await checkTraceTools(trace);
  await trace.close();
  console.log("Verified opt-in trace, request comparison, stop, navigation cleanup, synthetic flow cases and alias lifecycle.");
}

// Check a new browser before starting the watch. The loopback counter takes no
// test values. Its requests never enter the watched tab or the pass totals.
async function checkRepeatClock(trace, url) {
  const probe = await trace.context().newPage();
  try {
    await probe.goto(url + "hits");
    const clock = await trace.evaluateHandle(async href => {
      const [tab] = (await chrome.tabs.query({})).filter(t => t.url === href);
      if (!Number.isInteger(tab?.id)) throw new Error("Missing clock probe tab");
      let seen = 0, ahead = 0, stable = 0;
      function observe({timeStamp}) {
        seen++;
        if (Number.isFinite(timeStamp) && Math.floor(timeStamp) <= Date.now()) {
          stable++;
        } else {
          ahead++;
          stable = 0;
        }
      }
      const event = chrome.webRequest.onBeforeRequest;
      event.addListener(observe, {tabId:tab.id, urls:["http://localhost/hits"]});
      return {counts:() => ({seen, ahead, stable}), stop:() => event.removeListener(observe)};
    }, probe.url());
    try {
      // Require consecutive callbacks with a usable timestamp. A persistent
      // discrepancy fails the job. Never change either clock or a verdict.
      for (let n = 1; n <= 60; n++) {
        await probe.evaluate(async () => {
          const response = await fetch("/hits", {cache:"no-store", signal:AbortSignal.timeout(5000)});
          if (!response.ok) throw new Error("Clock probe failed");
          await response.text();
        });
        const counts = await until(async () => {
          const result = await clock.evaluate(c => c.counts());
          return result.seen === n && result;
        }, "clock probe observation");
        if (counts.stable >= 10 || n === 60) {
          console.log("Testing timestamp readiness over", n, "loopback requests with", counts.ahead, "future or invalid starts");
          assert(counts.stable >= 10, "Browser timestamps remained uncertain");
          return;
        }
        await delay(250);
      }
    } finally {
      await clock.evaluate(c => c.stop());
      await clock.dispose();
    }
  } finally {
    await probe.close();
    await trace.bringToFront();
  }
}

async function checkRepeatEviction(page, trace, links, verdict) {
  console.log("Testing request eviction");
  let reason = "driver";
  try {
    for (const [count, retained, dropped] of [[0,3,0], [197,200,0], [1,200,1], [1,200,2], [1,200,3]]) {
      if (count) {
        reason = await runBurst(page, count);
        if (reason) throw Error();
      }
      reason = "discard";
      await trace.waitForFunction(retainedRows, {retained, dropped}, {polling:100});
      reason = "withdrawal";
      assert(await trace.evaluate(repeatEvidence, {links, verdict, dropped}));
    }
  } catch {
    console.log("Repeat eviction", reason);
    throw Error("Repeat eviction " + reason);
  }
}

// Separate each sequence from the long-running protection suite and from
// the other sequence. A real clock gap retires the process before the one
// permitted fresh trial. A second gap in that example still fails the job.
async function runAddressSuite(url, version, baseline) {
  const cases = JSON.parse(await readFile("tests/repeat-cases.json", "utf8"));
  const sequence = baseline ? "AABBA" : "ABA";
  const pending = digestRecovery ? ["digest"] :
    baseline ? ["query", "digest", "independent", "variable", "post"] : Object.keys(cases);
  const suite = {cases, sequence, pending, baseline, uncertain:new Set(), secrets:new Set()};
  while (pending.length) {
    const ctx = await launch(await mkdtemp(join(temporary, sequence + "-")));
    try {
      assert.equal(ctx.browser().version(), version);
      const page = ctx.pages()[0];
      await page.goto(url, {timeout:30000});
      const {popup, change} = await openPopup(ctx, page);
      assert.equal(await popup.evaluate(() => chrome.runtime.getManifest().version), manifest.version);
      assert.equal(await (await extensionWorker(ctx)).evaluate(() => BuildTarget.browser), browserName);
      if (!suite.uncertain.size) console.log("Verified fresh", sequence, "browser profile.");
      await checkRepeatedAddress(page, popup, change, url, suite);
    } finally {
      await ctx.close();
    }
  }
}

async function checkRepeatedAddress(page, popup, change, url, suite) {
  const {cases, sequence, pending, baseline, uncertain, secrets} = suite;
  const start = baseline ? "#baseline" : "#repeat";
  await page.goto(url + (baseline ? "repeat?passes=5" : "repeat"));
  await popup.reload();
  const trace = await openTool(popup, "#trace", "trace.html");
  const address = trace.locator("#repeatAddress");
  const sha = value => createHash("sha256").update(value).digest("hex");
  function checkClean(value, stored = false) {
    const data = JSON.stringify(value);
    if (stored) assert(!/classification|"pass":|"category":|followed the changes|Same value each time|Baseline varied|"AABBA"/.test(data));
    assert(!/te-[0-9a-f]{32}|example\.invalid|repeatAddress|testHint|queryHint|trialMatch|passNumber|timingReason|\/probe\?/.test(data),
      "Live test data escaped its scope");
    for (const token of secrets) assert(!data.includes(token), "Generated marker or digest leaked");
  }

  await page.click("summary");
  await trace.locator("#options").waitFor();
  assert(await trace.isVisible(start), sequence + " test unavailable in Trace");
  if (baseline) await storeShot(trace, "baseline-options");
  const timing = await trace.evaluateHandle(installRepeatProbe);
  await checkRepeatClock(trace, url);
  await trace.click(start);
  await address.waitFor();
  await trace.emulateMedia({media:"print"});
  assert(await trace.isHidden("#live") && await trace.isVisible("#tracePrintNotice"));
  await trace.emulateMedia({media:"screen"});
  assert(await trace.isHidden("#compareBox") && await trace.isHidden("#experiment"));
  async function clearTrial(restart = false) {
    await trace.click(restart ? "#restartRepeat" : "#clear");
    await trace.locator("#startPass:enabled").waitFor();
    assert.equal(await timing.evaluate(p => p.gap()), null);
    assert.equal(await timing.evaluate(p => p.diagnostic()), null);
    assert(await trace.isHidden("#repeatTiming"));
    assert(await address.inputValue() && !secrets.has(await address.inputValue()), "Restart reused a test address");
    assert.equal(await trace.locator("#repeatResults h3,#events .request").count(),0);
  }
  const timingWarning = "A request start arrived late or its timing was uncertain.";
  while (pending.length) {
    const scenario = pending.shift();
    const inject = digestRecovery && !uncertain.has(scenario);
    const expected = scenario === "variable" ? "Baseline varied" : cases[scenario];
    console.log("Testing", sequence, scenario);
    let reported = false;
    async function reportGap() {
      const gap = await timing.evaluate(p => p.gap());
      if (gap && !reported) {
        console.log("Repeat gap", sequence, gap.pass, gap.reason);
        if (gap.reason === "future") {
          const {lead, wall, monotonic} = await timing.evaluate(p => p.diagnostic());
          console.log("Repeat clock", sequence, gap.pass, "lead", lead, "wall", wall, "monotonic", monotonic);
          assert.equal(wall, inject ? "replaced" : "original");
          if (inject) assert.equal(lead, "over20ms");
          assert(await trace.isVisible("#restartRepeat"));
          assert.match(await trace.innerText("#repeatWarning"), /Inconclusive/);
        }
        reported = true;
      }
      return gap;
    }
    await page.click("#resetExample");
    await page.selectOption("#example", scenario === "variable" ? "query" : scenario);
    assert.equal(await page.isVisible("#fixed"), scenario === "noRead");
    const addresses = {};
    let actions = 0;
    for (let pass = 1; pass <= sequence.length; pass++) {
      const label = sequence[pass - 1];
      await trace.locator("#passStatus").filter({hasText:"Pass " + pass + " of " + sequence.length}).waitFor();
      await trace.locator("#startPass:enabled").waitFor();
      const current = await address.inputValue();
      assert(/^te-[0-9a-f]{32}@example\.invalid$/.test(current));
      if (!addresses[label]) {
        assert(!secrets.has(current), "Expected a new test value for " + label);
        addresses[label] = current;
      }
      assert(addresses[label] === current, "Unexpected address on pass " + pass);
      if (pass === 1 && scenario === "noRead") await page.fill("#fixed",current);
      secrets.add(current);
      secrets.add(sha(current));
      await timing.evaluate(p => p.begin());
      await trace.press("#startPass","Enter");
      await trace.locator("#passStatus").filter({hasText:"Recording"}).waitFor();
      // Never schedule the synthetic click on the same clock tick as Start.
      // The real UI deliberately leaves a boundary-timestamped row unassigned.
      const started = await trace.evaluate(() => Date.now());
      await trace.waitForFunction(t => Date.now() > t, started);
      // A missing request in the second unchanged pass must invalidate
      // the pattern, even though every other pass matches its address.
      if (scenario === "variable" && pass === 2) {
        await trace.click("#endPass");
        await reportGap();
        continue;
      }
      actions++;
      await trace.click("#return");
      await page.bringToFront();
      await page.fill("#sample",current);
      const fromReceiver = scenario === "readOnly" ? null :
        page.waitForResponse(r => new URL(r.url()).pathname === "/probe");
      // Only the separate regression profile simulates a clock discrepancy.
      // The normal comparison runs and the fresh trial use real timestamps.
      const simulate = inject && pass === 3;
      if (simulate && (await reportGap() || await trace.locator("#gaps").textContent() === timingWarning)) {
        console.log("Testing real timing warning before digest injection.");
        throw new Error("The first two passes must be clean before injecting a timing gap");
      }
      const restoreClock = simulate && await trace.evaluateHandle(() => {
        const now = Date.now;
        Date.now = () => now() - 5000;
        return () => { Date.now = now; };
      });
      await page.click("#perform");
      await page.locator('#feedback[data-pass="' + actions + '"][data-ok="true"]').waitFor();
      if (fromReceiver) {
        const sent = ["noRead","independent"].includes(scenario) ? addresses.A :
          scenario === "digest" ? sha(current) : scenario === "unrelated" ? "counter" :
          scenario === "otherEncoding" ? Buffer.from(current).toString("base64") : current;
        const response = await fromReceiver;
        assert.equal(response.request().method(),scenario === "post" ? "POST" : "GET");
        assert((await response.text()) === sha(sent), "Receiver payload mismatch for " + scenario);
        // Newest rows appear first. Require every observed response, not
        // just the oldest row, before advancing to the next interval.
        await trace.waitForFunction(n => [...document.querySelectorAll("#events .request")]
          .filter(el => el.textContent.includes("HTTP 200")).length === n, actions);
      }
      await trace.bringToFront();
      if (simulate) {
        await restoreClock.evaluate(restore => restore());
        await restoreClock.dispose();
        assert.deepEqual(await reportGap(), {pass:3, reason:"future"});
        assert.equal(await trace.locator("#gaps").textContent(), timingWarning);
      }
      // End must be on a later clock tick than the recorded response, just
      // as Start must precede the action. Keep ambiguous verdicts intact.
      const observed = await trace.evaluate(() => Date.now());
      await trace.waitForFunction(t => Date.now() > t, observed);
      await trace.click("#endPass");
      await reportGap();
    }
    const verdicts = trace.locator("#repeatResults h3");
    await verdicts.first().waitFor();
    const gap = await reportGap();
    assert.equal(await trace.locator("#gaps").textContent() === timingWarning, Boolean(gap));
    // Exercise the recovery offered to a user when the browser's start
    // timestamp is ambiguous. This observation must not count as any of
    // the clean passes. Never retry a wrong verdict or a missing link.
    if (gap) {
      console.log(inject ? "Testing injected timing warning." : "Testing real timing warning.");
      assert.notEqual(scenario,"readOnly");
      assert.deepEqual(await verdicts.allTextContents(),["Inconclusive"]);
      assert.equal(await trace.locator("#events .request").count(),actions);
      assert.match(await trace.innerText("#repeatResults"),/Clear rows and repeat the test/);
      if (inject) {
        const counts = await trace.locator("#repeatResults li").evaluateAll(items =>
          items.map(item => item.querySelectorAll("button").length));
        assert.deepEqual(counts, [1, 1, 0, 1, 1], "Only the injected third start should be unassigned");
      }
      checkClean(await trace.innerText("#repeatResults"));
      checkClean(await change("receipt"),true);
      console.log(inject ? "Verified injected timing gap was inconclusive." : "Verified real timing gap was inconclusive.");
      assert(!uncertain.has(scenario),"The same example had two timing gaps");
      uncertain.add(scenario);
      await clearTrial(gap.reason === "future");
      if (gap.reason === "future") console.log("Verified repeat restart with fresh addresses.");
      pending.unshift(scenario);
      // The deliberate fault must demonstrate recovery in the same watch.
      // Real warnings require new browser clocks, never a corrected timestamp.
      if (!inject) return;
      continue;
    }
    if (digestRecovery) assert(uncertain.has("digest"), "The simulated timing gap went unreported");
    assert.deepEqual(await verdicts.allTextContents(),[expected],scenario);
    if (scenario === "variable") await storeShot(trace, "baseline-varied");
    if (scenario === "query") {
      assert(!await address.inputValue(), "A completed test still displays an address");
      await storeShot(trace, baseline ? "baseline" : "repeat");
      await trace.emulateMedia({media:"print"});
      assert(await trace.isHidden("#repeatResults"));
      await trace.emulateMedia({media:"screen"});
      const size = trace.viewportSize();
      await trace.setViewportSize({width:320,height:640});
      await trace.emulateMedia({forcedColors:"active"});
      assert(await trace.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await trace.emulateMedia({forcedColors:"none"});
      await trace.setViewportSize(size);
    }
    assert.equal(await trace.locator("#events .request").count(),scenario === "readOnly" ? 0 : actions);
    assert.equal(await trace.locator("#events .read,#events .call").count(),0);
    const ids = await trace.locator("#events .request").evaluateAll(items => items.map(el => el.dataset.id).reverse());
    const links = ids.map(id => "View row " + id);
    if (scenario !== "readOnly") {
      const rows = trace.locator("#repeatResults button");
      const passes = trace.locator("#repeatResults article ol li");
      assert.equal(await passes.count(),sequence.length);
      let index = 0;
      for (let n = 1; n <= sequence.length; n++) {
        const link = passes.nth(n - 1).locator("button");
        if (scenario === "variable" && n === 2) {
          assert.equal(await link.count(),0);
          continue;
        }
        assert.equal(await link.count(),1, "Expected one trace link for pass " + n);
        assert.equal(await link.innerText(),links[index++]);
      }
      assert.equal(await rows.count(), actions);
      if (baseline) {
        assert.match(await trace.innerText("#repeatResults article"), /Company unknown/);
        assert.match(await trace.innerText("#repeatResults"), /standard/i);
      }
      const selected = baseline ? 3 : 2;
      await passes.nth(selected - 1).locator("button").press("Enter");
      await trace.locator("#details:focus").waitFor();
      assert((await trace.innerText("#details")).includes("Pass " + selected));
      checkClean(await trace.innerText("#details"));
      assert.equal(await trace.locator("#details [data-review], #traceReview:not([hidden])").count(), 0);
    }
    checkClean(await trace.innerText("#repeatResults"));
    checkClean(await trace.evaluate(async () => [await chrome.storage.local.get(null), await chrome.storage.session.get(null)]), true);
    const receipt = await change("receipt");
    checkClean(receipt, true);
    assert(receipt.snapshot.events.some(e=>e.type==="xmlhttprequest"));
    if (scenario === "digest") {
      const inspector = await openTool(popup,"#inspect","inspector.html");
      await inspector.click("#saveHistory");
      await inspector.locator("#historyList .openHistory").waitFor();
      checkClean(await inspector.evaluate(async () => {
        const [{id}] = await SnapshotHistory.list();
        const copy = await SnapshotHistory.read(id);
        await SnapshotHistory.remove([id]);
        return copy;
      }));
      await inspector.close();
      await popup.click("#export");
      const print = await openTool(popup,"#print","receipt.html");
      await print.locator("main:not([hidden])").waitFor();
      checkClean(await print.innerText("main"));
      await print.close();
      await popup.click("#back");
    }
    if (scenario === "query" && !baseline) {
      await checkRepeatEviction(page, trace, links, expected);
    }
    await clearTrial();
  }
  await trace.click("#stop");
  assert.equal(await timing.evaluate(p => p.gap()), null);
  await timing.evaluate(p => p.restore());
  await timing.dispose();
  assert.equal(await address.inputValue(),"");
  await trace.click(start);
  await address.waitFor();
  await page.goto(url);
  await trace.locator("#repeatBox").waitFor({state:"hidden"});
  assert.equal(await address.inputValue(),"");
  await trace.close();
  if (digestRecovery) {
    console.log("Verified digest timing gap and five fresh SHA-256 passes.");
    return;
  }
  console.log(baseline ?
    "Baseline passed 25 live passes, 24 receiver checks, signed evidence separation and erasure." :
    "Repeat a test passed 24 live observations, 21 receiver checks, signed evidence separation and erasure.");
}

async function checkReceiptComparison(report, original) {
  const repeat = await report.evaluate(snapshot => {
    snapshot.events[2].status = 404;
    return Receipts.create(snapshot);
  }, original.snapshot);
  // The selected finding in A shows just row 2. Compare the entire signed
  // snapshot, including rows hidden by that selection. B has no canvas row.
  const second = await report.evaluate(snapshot => {
    const [, , analytics, image] = snapshot.events;
    const time = new Date().toISOString();
    return Receipts.create({...snapshot, events:[
      {...image, host:"b.test", time},
      {...analytics, time},
      {...image, host:"z.test", status:204, time}
    ]});
  }, original.snapshot);
  async function choose(record) {
    const [picker] = await Promise.all([
      report.waitForEvent("filechooser"), report.click("#chooseComparison")
    ]);
    assert.equal(await picker.element().getAttribute("id"),"compareFile");
    await picker.setFiles({name:"comparison.json", mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify(record))});
  }
  const group = kind => report.locator('#comparisonRows .comparisonGroup[data-kind="' + kind + '"]');
  const result = report.locator("#comparisonResult");
  const error = report.locator("#comparisonError");
  const evidence = report.locator("#comparisonEvidence tr[data-row]");
  const story = await report.innerText("#story");
  await report.press("#compareToggle","Enter");
  await report.locator("#comparisonPanel").waitFor();
  await choose(second);
  await result.waitFor();
  assert(await error.isHidden());
  assert.match(await report.innerText("#comparisonWarnings"),/partial/i);
  const keys = await report.textContent("#comparisonKeys");
  for (const record of [original,second]) {
    assert(keys.includes(record.checkpoint));
    assert(keys.includes(record.fingerprint));
  }
  for (const [kind,host] of [["onlyA","a.test"],["onlyB","b.test"],["changed","z.test"]]) {
    assert((await group(kind).innerText()).includes(host),kind);
  }
  assert(await group("same").isHidden());
  await report.check("#includeSame");
  assert((await group("same").innerText()).includes("analytics.google.com"));
  for (const [kind,side,row] of [["onlyA","A",4],["onlyB","B",1],["changed","A",2],["changed","B",3]]) {
    await group(kind).locator('button[data-side="' + side + '"]').press("Enter");
    await report.locator('#comparisonEvidence tr[data-row="' + row + '"]').waitFor();
    assert(await result.isVisible());
    assert.deepEqual(await evidence.evaluateAll(rows => rows.map(r => Number(r.dataset.row))),[row]);
    assert((await report.innerText("#comparisonEvidence")).includes("Receipt " + side));
    if (kind === "changed") assert.match(await evidence.innerText(),side === "A" ? /Failed/ : /HTTP 204/);
  }
  await screenshot(report,"receipt-comparison");
  await report.click("#repeatBaseline summary");
  const addRepeat = () => report.setInputFiles("#baselineFile",{name:"repeat.json",
    mimeType:"application/json", buffer:Buffer.from(JSON.stringify(repeat))});
  await addRepeat();
  await group("varied").waitFor();
  assert.match(await group("varied").innerText(),/analytics\.google\.com/);
  assert.match(await group("changed").innerText(),/z\.test/);
  await group("varied").locator('[data-side="Repeat"]').press("Enter");
  assert.match(await evidence.innerText(),/#3 .*HTTP 404/s);
  await screenshot(report,"three-visits");
  repeat.snapshot.events[2].host = "edited-repeat.test";
  await addRepeat();
  await error.waitFor();
  assert.equal(await report.textContent("#comparisonRows"),"");
  assert.equal(await report.textContent("#comparisonKeys"),"");
  assert.doesNotMatch(await report.innerText("#comparisonPanel"), /edited-repeat\.test/);
  await report.click("#removeBaseline");
  await result.waitFor();
  assert.equal(await report.locator("#comparisonSources > div").count(),2);
  assert.equal(await group("varied").count(),0);

  // A modified second file must clear the previous comparison, leaving A
  // available for review. No value from the invalid file belongs in the UI.
  second.snapshot.events[0].host = "tampered-b.test";
  await choose(second);
  await error.waitFor();
  assert(await result.isHidden());
  assert.equal(await report.locator("#comparisonRows .comparisonGroup").count(),0);
  assert.equal(await evidence.count(),0);
  assert.equal(await report.textContent("#comparisonKeys"),"");
  assert.doesNotMatch(await report.innerText("#comparisonPanel"),/tampered-b\.test/);
  await report.click("#closeComparison");
  assert(await report.isHidden("#comparisonPanel"));
  assert(await report.isVisible("#story"));
  assert.equal(await report.innerText("#story"),story);
  assert.equal(await report.innerText("#site"),original.snapshot.site);
  console.log("Verified signed file comparison, original row numbers and rejection of edited second receipt.");
}

async function checkRepeatExpiry(report, record) {
  // Keep A live and B imported. Only the additional history item should expire.
  const {id,expires,b} = await report.evaluate(async snapshot => {
    const repeat = await Receipts.create({...snapshot, events:snapshot.events.slice(0,3)});
    const id = await SnapshotHistory.save(repeat,1);
    const {expires} = (await SnapshotHistory.list()).find(row => row.id === id);
    const b = await Receipts.create({...snapshot, events:snapshot.events.slice(1,3)});
    Date.now = () => expires - 250;
    return {id,expires,b};
  },record.snapshot);
  await report.click("#compareToggle");
  await report.setInputFiles("#compareFile",{name:"b.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(b))});
  await report.click("#repeatBaseline summary");
  await report.selectOption("#baselineSaved",String(id));
  await report.click("#useBaseline");
  await report.locator("#baselineGuide").waitFor();
  await report.evaluate(time => {Date.now = () => time;},expires);
  await report.locator("#comparisonError").filter({hasText:/expired/}).waitFor();
  assert.equal(await report.textContent("#comparisonRows"),"");
  assert.equal(await report.textContent("#comparisonKeys"),"");
  await report.click("#removeBaseline");
  await report.locator("#comparisonResult").waitFor();
  assert.equal(await report.locator("#comparisonSources > div").count(),2);
  assert.equal(await report.evaluate(async () => (await SnapshotHistory.list()).length),0);
  await report.close();
  console.log("Verified repeat expiry and recovery of the original file comparison.");
}

async function checkComparisonExpiry(report, record) {
  // Only this disposable inspector sees the simulated time. Its timers,
  // history transactions and signature checks still use the real APIs.
  const {expires, second} = await report.evaluate(async a => {
    const id = await SnapshotHistory.save(a, 1);
    const {expires} = (await SnapshotHistory.list()).find(row => row.id === id);
    const second = await Receipts.create({...a.snapshot, events:a.snapshot.events.slice(1,3)});
    Date.now = () => expires - 250;
    return {expires, second};
  }, record);
  await report.click("#showHistory");
  await report.click("#historyList .openHistory");
  await report.locator("#origin").filter({hasText:/Local history/}).waitFor();
  if (await report.isVisible("#historyPanel")) await report.click("#showHistory");
  await report.click("#compareToggle");
  await report.setInputFiles("#compareFile", {name:"second.json", mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify(second))});
  await report.locator("#comparisonResult").waitFor();
  assert(await report.isHidden("#historyPanel"));
  assert(await report.locator("#comparisonRows .comparisonGroup").count() > 0);
  await report.evaluate(time => { Date.now = () => time; }, expires);
  await report.locator("#report").waitFor({state:"hidden"});
  assert(await report.isHidden("#comparisonResult"));
  assert.equal(await report.locator("#comparisonRows").textContent(),"");
  assert.equal(await report.locator("#comparisonKeys").textContent(),"");
  assert.equal(await report.evaluate(async () => (await SnapshotHistory.list()).length),0);
  await report.close();
  console.log("Verified expiry of receipt A while comparing a file with local history hidden.");
}

async function checkPageSummary(popup) {
  // Sign a local fixture. Canvas occupies row 1. Host sorting puts row 4 before row 2.
  const record = await popup.evaluate(browser => {
    const time = new Date().toISOString();
    const image = {kind:"request", time, method:"GET", type:"image", mode:"standard", outcome:"completed"};
    return Receipts.create({site:"summary.test", browser, version:chrome.runtime.getManifest().version,
      identificationVersion:1, partial:true, mode:"standard", events:[
        {kind:"canvas", time, host:"summary.test", api:"toBlob", count:5},
        {...image, id:99, host:"z.test", outcome:"failed"},
        {...image, host:"analytics.google.com", endpoint:"ga4-collect"},
        {...image, host:"a.test"}
      ]});
  }, browserName);
  async function open(view) {
    const [page] = await Promise.all([popup.context().waitForEvent("page"),
      popup.evaluate(([file, view]) => RequestInspector.open(file, true, view), [record, view])]);
    await page.locator(view === "receipt" ? "main:not([hidden])" : "#report").waitFor();
    return page;
  }
  const report = await open("inspector");
  const labels = page => page.locator("#findings li").evaluateAll(items => items.map(el =>
    el.textContent.replace("View row", "Row")));
  const expected = await labels(report);
  assert.equal(expected.length, 3);
  assert.match(expected[0], /Failed, cause unknown.*Row 2/);
  assert.match(expected[1], /Row 3/);
  assert.match(expected[2], /Rows 2 and 4/);
  assert.doesNotMatch(expected.join(" "), /blocked|tab block|test address|SHA-256|pass [AB]/i);
  const print = await open("receipt");
  await print.emulateMedia({media:"print"});
  assert.deepEqual(await labels(print), expected);
  assert.equal(await print.innerText("#story"), await report.innerText("#story"));
  assert.match(await print.locator("tbody tr").nth(1).innerText(), /Row 2.*z\.test/s);
  await print.close();

  await report.bringToFront();
  await report.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 2));
  const jump = report.getByRole("button", {name:"View row 2", exact:true});
  await report.click('#companies button[value="Google"]');
  await report.fill("#search", "analytics.google.com");
  await report.selectOption("#filter", "matches");
  await report.click("#outcomes .completed");
  assert.equal(await report.locator("tbody tr").count(), 1);
  await jump.press("Enter");
  assert.equal(await report.locator("tbody tr").count(), 1);
  assert.match(await report.locator('details[open] tbody tr[tabindex="-1"]:focus').innerText(), /^#2 /);
  assert(await report.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (output) {
    // Capture the actual viewport. Element screenshots crop at 200% browser zoom.
    const session = await report.context().newCDPSession(report);
    const capture = await session.send("Page.captureScreenshot", {fromSurface:false});
    await writeFile(join(output, target + "-summary-row.png"), Buffer.from(capture.data, "base64"));
    await session.detach();
  }
  await report.locator("#reset").press("Enter");
  assert.equal(await report.locator("tbody tr").count(), 3);
  await report.getByRole("button", {name:"View rows 2 and 4"}).press("Enter");
  assert.equal(await report.locator("details[open] tbody tr").count(), 2);
  assert.match(await report.locator("tbody tr:focus").innerText(), /^#2 /);
  await report.fill("#search", "analytics.google.com");
  assert.match(await report.locator("tbody tr").textContent(), /^#3 /);
  await report.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 1));

  await report.click("#saveHistory");
  await report.click("#historyList .openHistory");
  await report.locator("#origin").filter({hasText:/Local history/}).waitFor();
  assert.deepEqual(await labels(report), expected);
  assert.equal(await report.locator("tbody tr").count(), 3);
  await jump.press("Enter");
  const upload = (file = record) => report.setInputFiles("#file", {name:"summary.json",
    mimeType:"application/json", buffer:Buffer.from(JSON.stringify(file))});
  await upload();
  await report.locator("#origin").filter({hasText:/^Signature/}).waitFor();
  assert.deepEqual(await labels(report), expected);
  assert.equal(await report.locator("tbody tr").count(), 3);
  await jump.press("Enter");
  await checkReceiptComparison(report, record);
  assert.deepEqual(await labels(report), expected);
  const altered = structuredClone(record);
  altered.snapshot.events[1].host = "edited.test";
  await upload(altered);
  await report.locator("#notice").waitFor();
  assert(await report.isHidden("#report"));
  assert.equal(await report.locator("#groups tr, #findings li").count(), 0);
  assert.equal(await report.textContent("#story"), "");
  if (await report.isHidden("#historyPanel")) await report.click("#showHistory");
  await report.click("#historyList .removeHistory");
  await report.click("#confirmDelete");
  await report.locator("#historyCount").filter({hasText:/No saved snapshots/}).waitFor();
  await report.close();
  console.log("Verified summary row focus, filters, print, history, import and rejection of edited JSON.");
  await checkRepeatExpiry(await open("inspector"), record);
  await checkComparisonExpiry(await open("inspector"), record);
}

async function checkTabProtections(page, popup, state, tabId, url, setMode, expectHits, images) {
  await page.goto(url + "?controls");
  await popup.reload();
  await expectHits(1, () => page.evaluate(() => document.querySelector("#emptyPost").onclick()), "empty POST");
  await setMode("strict");
  await images(1, 0);
  await until(async () => (await state()).events.some(e => e.type === "image" && e.outcome === "failed"),
    "failed image for the allowance");
  const harness = await readFile(new URL("./tab-protections.js", import.meta.url), "utf8");
  const other = await page.context().newPage();
  try {
    await other.goto(url + "?second-tab");
    await images(1, 0, other);
    const args = {tabId, firefox:false, secondUrl:other.url()};
    assert(await popup.evaluate("(" + harness + ")(" + JSON.stringify(args) + ")"));
  } finally {
    await other.close();
  }
  await setMode("standard");
  console.log("Verified Stage 16", target, "tab protections");
}

async function checkAuditRegressions(page, popup, state, change, url) {
  console.log("Testing streaming and cleanup");
  const loopback = url.replace("localhost", "127.0.0.1");
  await page.goto(url + "cacheable");
  await popup.reload();
  await until(async () => (await state()).events.some(e => e.kind === "canvas"), "new fixture");

  // Keep the request detail open across two independently gated stages.
  await page.evaluate(() => { window.stream = fetch("/slow?hold=1").then(r => r.text()); });
  const pending = await until(async () => (await state()).events.find(e =>
    e.type === "xmlhttprequest" && e.sendStage && e.outcome === "unconfirmed"), "send stage");
  await popup.click('#activity .event[data-id="' + pending.id + '"]');
  const stages = popup.locator("#content .insight-stages");
  assert.equal(await stages.innerText(), "Prepared to send");
  assert((await fetch(loopback + "begin")).ok);
  await stages.filter({hasText:"Response started"}).waitFor();
  assert.match(await popup.innerText("#content .insight-facts"), /Unconfirmed/);
  assert((await fetch(loopback + "finish")).ok);
  assert.equal(await page.evaluate(() => window.stream), "12");
  await popup.locator("#content .insight-facts").filter({hasText:"Completed"}).waitFor();
  await popup.click("#back");

  await page.evaluate(() => window.imageRequest("oops..test"));
  await until(async () => (await state()).events.some(e => e.host === "oops..test"), "unsupported hostname");
  const report = await openTool(popup, "#inspect", "inspector.html");
  await report.locator("#report").waitFor();
  assert.match(await report.innerText("#origin"), /Signature matches/);
  assert.match(await report.innerText("#gaps"), /hostnames are unsupported/);
  const entry = report.locator("#groups summary").filter({hasText:"oops..test"});
  assert.match(await entry.innerText(), /No company match/);
  assert.match(await entry.innerText(), /Unresolved hostname/);
  await report.close();

  // Close viewers at tab creation, before they can collect their receipts.
  await popup.evaluate(() => {
    window.closedViewers = 0;
    window.closeViewer = tab => chrome.tabs.remove(tab.id).then(() => window.closedViewers++);
    chrome.tabs.onCreated.addListener(window.closeViewer);
  });
  try {
    await popup.click("#inspect");
    await popup.waitForFunction(() => window.closedViewers === 1);
    await popup.click("#export");
    await popup.click("#print");
    await popup.waitForFunction(() => window.closedViewers === 2);
    await popup.click("#back");
  } finally {
    await popup.evaluate(() => chrome.tabs.onCreated.removeListener(window.closeViewer));
  }
  const previewKeys = () => popup.evaluate(async () =>
    Object.keys(await chrome.storage.session.get(null)).filter(k => /^(inspect|print):/.test(k)));
  assert.deepEqual(await previewKeys(), []);

  // Trigger the drawing read inside the batching window just before Clear.
  await popup.click("#clear");
  await popup.locator("#confirmClear").waitFor();
  await page.evaluate(() => { document.createElement("canvas").toDataURL(); });
  await popup.evaluate(() => document.getElementById("confirmClear").click());
  await popup.locator("#home").waitFor();
  assert.equal((await state()).events.length, 0);
  await delay(600);
  assert.equal((await change("receipt")).snapshot.events.length, 0);
  assert.deepEqual(await previewKeys(), []);
  await page.click("#read");
  const drawing = await until(async () => (await state()).events.find(e => e.kind === "canvas"), "new drawing");
  assert.equal(drawing.count, 1);

  // Do not allow the popup to correct a stale site before the next request.
  const before = await state();
  const popupURL = popup.url();
  await popup.goto("about:blank");
  const response = page.waitForResponse(r => r.url() === loopback + "nothing");
  await page.evaluate(href => {
    const link = document.createElement("a");
    link.href = href;
    document.body.append(link);
    link.click();
  }, loopback + "nothing");
  assert.equal((await response).status(), 204);
  await page.evaluate(() => fetch("/hits").then(r => r.text()));
  assert.equal(page.url(), url + "cacheable");
  await popup.goto(popupURL);
  const after = await state();
  assert.equal(after.pageId, before.pageId);
  assert.equal(after.site, "localhost");
  assert(after.events.some(e => e.kind === "canvas" && e.id === drawing.id));
  assert(after.events.some(e => e.type === "xmlhttprequest" && e.initiator === "localhost" && e.host === after.site));
  console.log("Verified streaming details, unresolved hosts, early viewer closure, queued reads on Clear and HTTP 204.");
}

// Playwright disables the back-forward cache by default. Exercise real restores
// separately and fail if the browser reloaded either document instead.
async function checkRestores(ctx, url) {
  const page = ctx.pages()[0];
  // A fresh profile can show a page before the unpacked observer starts.
  // Establish the initial document with the listener already registered.
  const worker = await extensionWorker(ctx);
  await until(() => worker.evaluate(() => chrome.webRequest.onBeforeRequest.hasListeners()),
    "request observer before the first navigation");
  const first = url + "cacheable";
  const second = first.replace("localhost", "127.0.0.1");
  await page.addInitScript(() => {
    addEventListener("pageshow", event => { window.restored = event.persisted; });
  });
  await page.goto(first, {timeout:30000});
  const { popup, tabId, change } = await openPopup(ctx, page);
  const popupUrl = popup.url();
  await popup.goto("about:blank");
  const ids = new Set();
  async function probe(expected, restored) {
    await page.waitForFunction(expected => window.restored === expected, restored);
    assert.equal(page.url(), expected);
    const host = new URL(expected).hostname;
    await page.evaluate(() => fetch("/hits", {cache:"no-store"}).then(r => r.text()));
    // Inspect the stored entry before opening a shield that could reconcile
    // the tab URL and erase the evidence of a stale attribution.
    const saved = await until(async () => {
      const current = await worker.evaluate(async key => (await chrome.storage.session.get(key))[key],
        "page:" + tabId);
      if (current?.site === host && !ids.has(current.pageId) && current.events.some(e =>
        e.type === "xmlhttprequest" && e.initiator === host && e.host === host && e.outcome === "completed")) {
        return current;
      }
    }, "fresh activity for " + host);
    ids.add(saved.pageId);
    if (restored) {
      assert(saved.partial);
      await popup.goto(popupUrl);
      const { snapshot } = await change("receipt");
      assert.equal(snapshot.site,host);
      assert(snapshot.partial && snapshot.events.some(e => e.type === "xmlhttprequest" && e.initiator === host));
      await popup.goto("about:blank");
    }
  }
  await probe(first, false);
  await page.goto(second);
  await probe(second, false);
  await page.goBack({waitUntil:"commit"});
  await probe(first, true);
  await page.goForward({waitUntil:"commit"});
  await probe(second, true);
  console.log("Cached Back and Forward produced fresh, partial timelines with correct signed attribution.");
}

async function exercise(ctx, url) {
  const page = ctx.pages()[0];
  const host = name => url.replace("localhost", name);
  const hits = async () => {
    const response = await fetch(host("127.0.0.1") + "hits");
    assert(response.ok, "Cannot obtain independent request count");
    return Number(await response.text());
  };
  // Server receipts are independent of the extension and browser event stream.
  const expectHits = async (expected, run, label) => {
    const before = await hits();
    await run();
    assert.equal(await hits() - before, expected, label);
  };
  const images = async (count, expected, tab = page) => {
    const before = await hits();
    // Use the actual fixture buttons and wait for all image handlers.
    const result = await tab.evaluate(n => {
      const button = document.querySelector(n === 1 ? "#request" : "#pair");
      return button.onclick();
    }, count);
    // A load can fail even after the server received the request. Collect
    // both counts before asserting either, without logging any URLs.
    const arrived = await hits() - before;
    const loaded = result.filter(Boolean).length;
    if (result.length !== count || loaded !== expected || arrived !== expected) {
      console.log("Testing image mismatch. Requested", count, "expected", expected,
        "callbacks", result.length, "server arrivals", arrived, "browser loads", loaded);
    }
    assert.equal(result.length, count, "image callbacks");
    assert.equal(loaded, expected, "browser image loads");
    assert.equal(arrived, expected, "image arrivals");
  };
  // The first navigation also starts the renderer on a fresh Windows profile.
  // Limit this allowance to launch. Keep the ordinary action timeouts below.
  await page.goto(url, { timeout: 30_000 });
  const { popup, tabId, state, change, installed } = await openPopup(ctx, page);
  await until(async () => (await state()).events.some(e => e.kind === "canvas"), "canvas signal");
  const initial = await state();
  assert.equal(await popup.evaluate(() => chrome.runtime.getManifest().version), manifest.version);
  assert.equal(initial.mode, "standard");
  assert(initial.access && initial.instrumented);
  await checkStandardRules(popup);
  assert.equal(await hits(), 0);
  await popup.locator("#activity").getByText(/Canvas read/).first().waitFor();
  const setMode = async mode => {
    if ((await state()).mode === mode) return;
    await popup.selectOption("#mode", mode);
    assert.notEqual((await state()).mode, mode);
    await popup.click("#confirmMode");
    await until(async () => (await state()).mode === mode, mode);
  };
  const imageEvents = async () => (await state()).events.filter(e =>
    e.host === "127.0.0.1" && e.type === "image");
  const allow = async () => change("allow", { eventId: (await imageEvents()).at(-1).id });
  const waitGrant = async active => {
    await until(async () => Boolean((await state()).grant) === active, "allowance update");
    const scoped = (await installed()).filter(r => r.condition.tabIds?.includes(tabId));
    const grants = scoped.filter(r => r.action.type === "allow");
    assert.equal(grants.length, Number(active));
    assert.equal(scoped.length - grants.length, (await state()).blocks.length);
    return grants[0];
  };
  // Confirm the browser's effective rule for this exact tab and image before
  // issuing the real requests. A failed request must never be retried.
  const checkImageGrant = async active => {
    const rule = await waitGrant(active);
    if (active) assert.equal(rule.action.type, "allow");
    const matches = await popup.evaluate(async request => {
      const { matchedRules } = await chrome.declarativeNetRequest.testMatchOutcome(request);
      return matchedRules;
    }, { url: host("127.0.0.1") + "pixel.png", initiator: url, tabId, method: "get", type: "image" });
    assert.deepEqual(matches, [active ? { rulesetId: "_session", ruleId: rule.id } :
      { rulesetId: "_dynamic", ruleId: 1 }], "effective image rule");
  };

  await images(1, 1);
  await until(async () => (await imageEvents()).some(e => e.outcome === "completed"), "baseline image");
  await setMode("strict");
  await images(1, 0);
  await popup.locator('#activity .event[data-host="127.0.0.1"]').first().click();
  assert((await popup.innerText("#content .insight-possible")).length > 0);
  await popup.click("#allow");
  await screenshot(popup, "confirm");
  await popup.click("#confirmAllow");
  await checkImageGrant(true);
  await screenshot(popup, "allowed");
  await images(2, 2);
  const other = await ctx.newPage();
  await other.goto(url);
  await images(1, 0, other);
  await other.close();
  for (const method of ["GET", "POST"]) {
    await expectHits(0, () => page.evaluate(async method => {
      try {
        await fetch("http://127.0.0.1:" + location.port + "/pixel.png?fixture-private=1", {
          mode: "no-cors", method, body: method === "POST" ? "fixture-private-body" : undefined
        });
      } catch { /* Inspect the independent server count. */ }
    }, method), "different resource type or method");
  }
  await popup.click("#revoke");
  await checkImageGrant(false);
  await images(1, 0);
  assert.equal(await hits(), 3);
  await until(async () => (await imageEvents()).filter(e => e.outcome === "completed").length === 3,
    "three completed image observations");
  const observed = await imageEvents();
  console.log("Standard / Strict / two allowed / revoked. Server 1 / 0 / 2 / 0. Browser image outcomes:",
    observed.map(e => e.outcome).join(", "));
  const stored = await popup.evaluate(async () =>
    [await chrome.storage.session.get(null), await chrome.storage.local.get(null)]);
  assert.doesNotMatch(JSON.stringify(stored), /fixture-private|pixel\.png|data:image/);
  assert.doesNotMatch(JSON.stringify(stored[1]), /127\.0\.0\.1|localhost/);
  await screenshot(popup, "activity");
  await popup.click("#matches");
  await popup.locator("#checkAgain").waitFor();
  await screenshot(popup, "matches");
  console.log("Tab matches:", (await popup.innerText("#rules [role=status]")).replaceAll("\n", " "));
  await popup.click("#activityTab");
  console.log("Testing signed receipt");
  await checkReceipt(popup);
  await checkPageSummary(popup);
  for (let round = 1; round < rounds; round++) {
    await images(1, 0);
    await allow();
    await checkImageGrant(true);
    await images(2, 2);
    const {controlRevision, grant} = await state();
    await change("revoke", {controlRevision, grant});
    await checkImageGrant(false);
    await images(1, 0);
  }
  assert.equal(await hits(), 1 + rounds * 2);
  console.log("Verified 0 / 2 / 0 at the server across", rounds, "cycle(s).");
  await allow();
  await checkImageGrant(true);
  await stopWorker(ctx, popup);
  await images(1, 1);
  await waitGrant(true);
  await popup.click("#clear");
  await popup.click("#confirmClear");
  await until(async () => !(await state()).events.length, "clear");
  await waitGrant(false);
  await stopWorker(ctx, popup);
  await images(1, 0);
  console.log("Verified worker restart retained the tab allowance. Clear removed its rule.");

  await setMode("standard");
  for (const cached of [false, true]) {
    const previous = (await state()).pageId;
    await page.goto(url + "?fixture-private=" + Number(cached));
    await until(async () => (await state()).pageId !== previous, "new fixture timeline");
    const type = cached ? "xmlhttprequest" : "image";
    const outcome = cached ? "cached" : "completed";
    await expectHits(cached ? 0 : 2, async () => {
      if (!cached) {
        assert.deepEqual(await page.evaluate(() => document.querySelector("#redirect").onclick()), [true]);
      } else {
        // Reusing a decoded image can skip webRequest entirely. A fetch of the
        // identical URL exercises the HTTP cache and reports both cached hops.
        const target = host("127.0.0.1") + "jump?fixture-private-query=1";
        assert.equal(await page.evaluate(async url => (await fetch(url, { mode: "no-cors" })).type, target), "opaque");
      }
    }, "redirect and target arrivals");
    await until(async () => (await state()).events.some(e => e.type === type && e.outcome === outcome),
      "redirect target " + outcome);
    const receipt = await change("receipt");
    const path = join(temporary, "redirect.json");
    await writeFile(path, JSON.stringify(receipt));
    execFileSync(process.execPath, ["tools/verify.mjs", path], { stdio: "pipe" });
    const { snapshot } = receipt;
    checkIdentification(snapshot);
    const steps = snapshot.events.filter(e => e.host === "127.0.0.1" && e.type === type);
    assert.deepEqual(steps.map(e => [e.hop, e.status, e.outcome]), [[1, 307, "redirected"], [2, 200, outcome]]);
    assert.equal(steps[0].chain, steps[1].chain);
    assert.notEqual(steps[0].chain, snapshot.events.find(e => e.type === "main_frame").chain);
    for (const step of steps) assert.equal(step.fromCache, cached);
    if (!cached) {
      await checkInspector(popup);
    } else {
      await popup.click("#export");
      const print = await openTool(popup, "#print", "receipt.html");
      await print.locator("#chains").waitFor();
      assert.match(await print.innerText("#chains"), /127\.0\.0\.1/);
      const table = await print.innerText("tbody");
      assert.match(table, /307/);
      assert.match(table, /cached/i);
      assert.doesNotMatch(table, /fixture-private|target\.png/);
      await print.close();
      await popup.click("#back");
    }
  }
  console.log("Verified Inspector and signed 307 → 200 chains with two cold and zero warm server hits.");
  await checkTrace(page, popup, change);
  await images(1, 1);
  await popup.locator('#activity .event[data-host="127.0.0.1"]').first().click();
  await popup.click("#blockMatch");
  await screenshot(popup, "block-confirm");
  await storeShot(popup, "shield");
  await popup.click("#confirmBlockMatch");
  await until(async () => (await state()).blocks.length === 1, "tab block");
  // Wait for the original popup to finish its confirmation before stopping
  // its worker. The review button moves into this panel after the edit.
  await popup.locator("#protectionCheck #tabBlocks").waitFor();
  await images(1, 0);
  await stopWorker(ctx, popup);
  await images(1, 0);
  await expectHits(1, () => page.evaluate(() =>
    fetch("http://127.0.0.1:" + location.port + "/pixel.png", {mode:"no-cors"}).then(() => true)),
    "a fetch to the same host stays outside the image block");
  assert.equal((await state()).blocks.length, 1, "installed block after worker restart");
  await popup.locator("#tabBlocks").press("Enter");
  await popup.locator("#tabBlockList").filter({hasText:"127.0.0.1"}).waitFor();
  await popup.click("#removeBlock-0");
  await until(async () => !(await state()).blocks.length, "block removal");
  await images(1, 1);
  await popup.reload();
  console.log("Verified opt-in URL and audio signals, history, alias review and tab block at the receiver.");
  await checkTabProtections(page, popup, state, tabId, url, setMode, expectHits, images);
  await checkAuditRegressions(page, popup, state, change, url);

  // A separate site and a DNS-style destination allow testing both exact
  // hostname matching and the documented subdomain scope on the top frame.
  await page.goto(host("shop.test"));
  const media = (expected, name = "media.test") => expectHits(expected,
    () => page.evaluate(host => window.imageRequest(host), name), name);
  await media(1);
  await setMode("strict");
  await media(0);
  const eventId = (await state()).events.find(e => e.host === "media.test").id;
  await change("allow", { eventId });
  await media(1);
  await media(0, "sub.media.test");
  const child = host("child.shop.test");
  console.log("Testing nested frame and revisit");
  await page.evaluate(url => new Promise(resolve => {
    const frame = document.createElement("iframe");
    frame.onload = () => resolve(true);
    frame.src = url;
    document.body.append(frame);
  }), child);
  await expectHits(1, () => page.frame({ url: child }).evaluate(() => window.imageRequest("media.test")),
    "matching nested frame");
  await page.goto(child);
  await media(1);
  await page.goto(host("other.test"));
  await media(0);
  await page.goBack();
  await media(1);
  await setMode("standard");
  await waitGrant(false);
  await setMode("strict");
  await media(0);
  const eligible = (await state()).events.find(e => e.host === "media.test" && e.canAllow);
  await change("allow", { eventId: eligible.id });
  await popup.reload();
  const trace = await openTool(popup, "#trace", "trace.html");
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await page.click("#read");
  await trace.click("#events .read");
  await trace.click("#details [data-review=nearby]");
  await trace.locator("#traceReview").waitFor();
  await page.close();
  await review(trace, "erased");
  await trace.close();
  await until(async () => !(await installed()).length, "tab closure cleanup");
  // Let the persistent context close its last tab during shutdown.
  console.log("Verified exact destination, top-site scope, revisit, mode change and tab-close cleanup.");
}

async function checkRestart(ctx, url) {
  const page = ctx.pages()[0];
  await page.goto(url);
  console.log("Testing popup after restart");
  const { state, installed } = await openPopup(ctx, page);
  console.log("Testing Strict mode and session rules after restart");
  assert.equal((await state()).mode, "strict");
  assert.equal((await installed()).length, 0);
  assert.equal(await page.evaluate(() => window.imageRequest()), false);
  console.log("Strict persisted after a browser restart.");
}

const fixture = spawn(process.env.PYTHON || "python3", ["-B", "tests/fixture.py", "--port", "0"],
  { stdio: ["ignore", "pipe", "pipe"] });
// Keep the long-running fixture from holding the Windows runner's log pipe open if Node exits.
fixture.stderr.pipe(process.stderr);
const lines = createInterface({ input: fixture.stdout });
let browser;
try {
  console.log("Testing fixture and browser launch");
  const [line] = await Promise.race([once(lines, "line"), once(fixture, "exit")]);
  const url = String(line).match(/http:\/\/localhost:\d+\//)?.[0];
  assert(url, "Loopback fixture failed to start");
  // Let Chromium create and cache its compiled rules in a scratch copy.
  await cp(source, addon, { recursive: true, filter: path => basename(path) !== "_metadata" });
  browser = await launch();
  const version = browser.browser().version();
  console.log(values.edge ? browserName : "Chromium", version, "extension", manifest.version);
  if (values.review) {
    const page = browser.pages()[0];
    await page.goto(url);
    const {popup, change} = await openPopup(browser, page);
    const trace = await openTool(popup, "#trace", "trace.html");
    await checkLiveReview(page, popup, trace, change);
    console.log("Focused live review passed.");
  } else if (values.repeat || values.baseline || digestRecovery) {
    await browser.close();
    if (values.repeat) await runAddressSuite(url, version, false);
    if (values.baseline || digestRecovery) await runAddressSuite(url, version, true);
  } else if (values.restore) {
    await checkRestores(browser, url);
  } else {
    await exercise(browser, url);
    console.log("Testing browser shutdown");
    await browser.close();
    console.log("Testing relaunch with the same profile");
    browser = await launch();
    assert.equal(browser.browser().version(), version, "Browser version changed on restart");
    // Playwright's action timeout does not bound promises returned by evaluate().
    let timer;
    try {
      await Promise.race([checkRestart(browser, url), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Restart checks timed out")), 60_000);
      })]);
    } finally {
      clearTimeout(timer);
    }
    await browser.close();
    await runAddressSuite(url, version, false);
    await runAddressSuite(url, version, true);
  }
  assert.deepEqual(failures, []);
} catch (error) {
  if (privateDiagnostic(String(error.stack || error))) throw Error("Private watch data in driver diagnostics");
  throw error;
} finally {
  console.log("Testing profile cleanup");
  fixture.kill();
  await browser?.close();
  await rm(temporary, { recursive: true, force: true });
}
if (!values.review && !values.repeat && !values.baseline && !digestRecovery && !values.restore) {
  console.log("Verified Stage 17", target, "live trace review");
  console.log("Verified Stage 18", target, "watch destinations");
  console.log("Verified Stage 19", target, "marked requests");
  console.log("Verified Stage 20", target, "page activity");
}
