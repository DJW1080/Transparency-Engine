// Run a packaged Chrome pilot in a disposable Chromium profile.
// node tests/chrome.mjs --rounds 100 --screenshots /tmp/te-chrome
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

const { chromium } = createRequire(import.meta.url)("playwright");
const { values } = parseArgs({ options: {
  addon: { type: "string", default: "output/chrome" },
  rounds: { type: "string", default: "1" },
  screenshots: { type: "string" }
} });
const rounds = Number(values.rounds);
assert(Number.isSafeInteger(rounds) && rounds > 0, "Supply a positive --rounds value");
const source = resolve(values.addon);
const manifest = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
assert(!manifest.permissions.some(p => ["webRequestBlocking", "declarativeNetRequestFeedback", "debugger"].includes(p)));
const output = values.screenshots;
if (output) await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), "te-chrome-"));
const profile = join(temporary, "profile");
const addon = join(temporary, "chrome");
const failures = [];

async function until(fn, description) {
  const end = Date.now() + 10000;
  do {
    const value = await fn();
    if (value) return value;
    await delay(30);
  } while (Date.now() < end);
  throw new Error("Timed out waiting for " + description);
}

async function screenshot(page, name) {
  if (output) await page.locator("body").screenshot({ path: join(output, "chrome-" + name + ".png") });
}

async function launch() {
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chromium", executablePath: process.env.CHROMIUM,
    headless: true, acceptDownloads: true,
    args: ["--disable-extensions-except=" + addon, "--load-extension=" + addon,
      "--host-resolver-rules=MAP *.test 127.0.0.1", "--no-proxy-server"]
  });
  ctx.setDefaultTimeout(10000);
  ctx.on("weberror", e => failures.push(e.error().message));
  return ctx;
}

async function openPopup(ctx, page) {
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
  const tabId = await worker.evaluate(async url =>
    (await chrome.tabs.query({})).find(tab => tab.url === url)?.id, page.url());
  assert(Number.isInteger(tabId), "Fixture tab does not have host access");
  const popup = await ctx.newPage();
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

async function stopWorker(ctx, popup) {
  // An attached debugger can prevent idle shutdown. Stop the isolated
  // extension worker explicitly and verify a cold start on the next request.
  const session = await ctx.newCDPSession(popup);
  const scope = new URL(popup.url()).host;
  let version;
  session.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
    for (const item of versions) if (new URL(item.scriptURL).host === scope) version = item;
  });
  try {
    await session.send("ServiceWorker.enable");
    await until(() => version?.runningStatus === "running", "extension worker");
    await session.send("ServiceWorker.stopWorker", { versionId: version.versionId });
    await until(() => version?.runningStatus === "stopped", "worker termination");
  } finally {
    await session.detach();
  }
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

async function checkReceipt(popup, ctx) {
  await popup.click("#export");
  const fingerprint = await popup.textContent("#fingerprint");
  const checkpoint = await popup.textContent("#checkpoint");
  await screenshot(popup, "export");
  const [download] = await Promise.all([popup.waitForEvent("download"), popup.click("#save")]);
  const file = await download.path();
  const text = await readFile(file, "utf8");
  assert.doesNotMatch(text, /fixture-private|pixel\.png|data:image/);
  const { snapshot } = JSON.parse(text);
  checkIdentification(snapshot);
  assert.equal(snapshot.browser, "Chrome");
  assert.equal(snapshot.version, manifest.version);
  assert.equal(snapshot.mode, "strict");
  assert(!("matches" in snapshot));
  assert(snapshot.events.some(e => e.kind === "canvas"));
  const images = snapshot.events.filter(e => e.host === "127.0.0.1" && e.type === "image");
  assert.equal(images.filter(e => e.outcome === "completed").length, 3);
  assert(!images.some(e => e.outcome === "cancelled" || e.action === "block"),
    "A failed request cannot be attributed to this extension");
  const [print] = await Promise.all([ctx.waitForEvent("page"), popup.click("#print")]);
  await print.locator("main:not([hidden])").waitFor();
  assert.equal(await print.textContent("#checkpoint"), checkpoint);
  assert.equal(await print.textContent("#fingerprint"), fingerprint);
  assert.equal(await print.locator("tbody tr").count(), snapshot.events.length);
  assert.match(await print.innerText("#services"), /127\.0\.0\.1/);
  assert.doesNotMatch(await print.innerText("body"), /fixture-private|pixel\.png|data:image/);
  assert.doesNotMatch(await print.innerText("tbody"), /\b(Block|Allow)(ed)?\b/i);
  const failed = snapshot.events.filter(e => e.outcome === "failed").length;
  assert((await print.textContent("#counts")).includes(" · " + failed + " failed"));
  await screenshot(print, "receipt");
  const pdf = await print.pdf({ format: "A4", path: output && join(output, "chrome-print.pdf") });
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
  const [review] = await Promise.all([ctx.waitForEvent("page"), popup.click("#inspectSaved")]);
  await review.locator("#report").waitFor();
  assert.equal(await review.locator("tbody tr").count(), snapshot.events.filter(e => e.kind === "request").length);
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
  await upload(legacy);
  await review.locator("#site").filter({ hasText: "legacy.test" }).waitFor();
  assert.match(await review.innerText("#gaps"), /Earlier receipt/);
  await review.locator(".card summary").click();
  assert.match(await review.innerText("tbody"), /Initiator unavailable/);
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
  console.log("Verified the signed download in Chromium and Node, rejected an edit and printed the matching receipt.");
}

async function checkInspector(popup) {
  const [report] = await Promise.all([popup.context().waitForEvent("page"), popup.click("#inspect")]);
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
  assert.equal(await rows.count(), 2);
  for (const [index, status] of [307, 200].entries()) {
    const row = await rows.nth(index).innerText();
    assert(row.includes("localhost") && row.includes("HTTP " + status) && row.includes("Step " + (index + 1)), row);
  }
  assert.doesNotMatch(await report.innerText("#report"), /fixture-private|pixel\.png|target\.png/);
  await screenshot(report, "inspector");
  await report.close();
}

async function openTool(parent, selector, file) {
  const [tool] = await Promise.all([parent.context().waitForEvent("page"), parent.click(selector)]);
  const expected = new URL(file, parent.url());
  await tool.waitForURL(url => url.protocol === "chrome-extension:" &&
    url.host === expected.host && url.pathname === expected.pathname);
  return tool;
}

async function checkTraceTools(trace) {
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
  assert.doesNotMatch(await aliases.innerText("body"), /fixture-private/);
  await screenshot(aliases, "alias");
  await aliases.click("#clear");
  await aliases.click("#confirm");
  await aliases.locator("#empty").waitFor();
  assert.equal(await aliases.locator("#records li").count(), 0);
  await aliases.fill("#recipient", address);
  await aliases.click("#check");
  await aliases.locator("#status").filter({ hasText: /no match/i }).waitFor();
  await aliases.close();
}

async function checkTrace(page, popup, change) {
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
  await trace.check("#email");
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await trace.click("#return");
  await page.click("#testEmail");
  await page.click("#read");
  const event = (kind, text) => trace.locator("#events button." + kind).filter({ hasText: text });
  const email = event("read", "Email field read");
  const request = event("request", "localhost");
  await email.filter({ hasText: "localhost" }).waitFor();
  await event("read", /canvas|toDataURL/i).waitFor();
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
  const { snapshot } = await change("receipt");
  assert(snapshot.events.every(e => e.kind === "request" || e.kind === "canvas"));
  assert.doesNotMatch(JSON.stringify(snapshot), /trace-example|fixture-private|\/hits/);

  await trace.click("#stop");
  await trace.locator("#start").waitFor();
  assert.equal(await trace.locator("#events button").count(), 0);
  assert.equal(await details.textContent(), "");
  await restored();
  assert.equal(await trace.inputValue("#filter"), "all");
  assert(!await trace.isChecked("#email"));

  // Advance only this throwaway extension page's clock. The watched document
  // must restore its methods on disconnect, even if its own clock hasn't moved.
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await page.click("#read");
  await event("read", /canvas/i).waitFor();
  await trace.evaluate(() => {
    window.originalNow = Date.now;
    Date.now = () => window.originalNow() + 301000;
  });
  await trace.locator("#message").filter({hasText:/elapsed/}).waitFor();
  await trace.evaluate(() => { Date.now = window.originalNow; delete window.originalNow; });
  assert.equal(await trace.locator("#events button").count(), 0);
  await restored();
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await popup.reload();
  await popup.getByRole("button", {name:"Stop trace"}).click();
  await trace.locator("#stop").waitFor({ state:"hidden" });
  await restored();
  await original.dispose();
  await trace.click("#start");
  await trace.locator("#stop").waitFor();
  await trace.selectOption("#filter", "all");
  await page.click("#testEmail");
  await event("call", /fetch/i).waitFor();
  await request.waitFor();
  assert.equal(await email.count(), 0, "Email reads must stay off unless explicitly selected");
  await page.reload();
  await trace.locator("#stop").waitFor({ state: "hidden" });
  assert.equal(await trace.locator("#events button").count(), 0);
  await checkTraceTools(trace);
  await trace.close();
  console.log("Verified opt-in trace, stop, navigation cleanup, synthetic flow cases and alias lifecycle.");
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
  const images = (count, expected, tab = page) => expectHits(expected, async () => {
    // Use the actual fixture buttons and wait for all image handlers.
    const result = await tab.evaluate(n => {
      const button = document.querySelector(n === 1 ? "#request" : "#pair");
      return button.onclick();
    }, count);
    assert.equal(result.filter(Boolean).length, expected);
  }, "image arrivals");
  await page.goto(url);
  const { popup, tabId, state, change, installed } = await openPopup(ctx, page);
  await until(async () => (await state()).events.some(e => e.kind === "canvas"), "canvas signal");
  const initial = await state();
  assert.equal(initial.mode, "standard");
  assert(initial.access && initial.instrumented);
  await checkStandardRules(popup);
  assert.equal(await hits(), 0);
  await popup.locator("#activity").getByText(/Canvas read/).first().waitFor();
  const setMode = async mode => {
    await popup.selectOption("#mode", mode);
    await until(async () => (await state()).mode === mode, mode);
  };
  const imageEvents = async () => (await state()).events.filter(e =>
    e.host === "127.0.0.1" && e.type === "image");
  const allow = async () => change("allow", { eventId: (await imageEvents()).at(-1).id });
  const waitGrant = async active => {
    await until(async () => Boolean((await state()).grant) === active, "allowance update");
    const scoped = (await installed()).filter(r => r.condition.tabIds?.includes(tabId));
    assert.equal(scoped.length, Number(active));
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
  await waitGrant(true);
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
  await waitGrant(false);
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
  await checkReceipt(popup, ctx);
  for (let round = 1; round < rounds; round++) {
    await images(1, 0);
    await allow();
    await images(2, 2);
    await change("revoke");
    await images(1, 0);
  }
  assert.equal(await hits(), 1 + rounds * 2);
  console.log("Verified 0 / 2 / 0 at the server across", rounds, "cycle(s).");
  await allow();
  await stopWorker(ctx, popup);
  await images(1, 1);
  await waitGrant(true);
  await popup.click("#clear");
  await popup.click("#confirmClear");
  await until(async () => !(await state()).events.length, "clear");
  await waitGrant(false);
  await stopWorker(ctx, popup);
  await images(1, 0);
  console.log("Worker restart retained the tab allowance. Clear removed its rule.");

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
      const [print] = await Promise.all([ctx.waitForEvent("page"), popup.click("#print")]);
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
  console.log("Inspector and signed 307 → 200 chains verified with two cold and zero warm server hits.");
  await checkTrace(page, popup, change);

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
  await page.close();
  await until(async () => !(await installed()).length, "tab closure cleanup");
  await popup.close();
  console.log("Verified exact destination, top-site scope, revisit, mode change and tab-close cleanup.");
}

const fixture = spawn(process.env.PYTHON || "python3", ["-B", "tests/fixture.py", "--port", "0"],
  { stdio: ["ignore", "pipe", "inherit"] });
const lines = createInterface({ input: fixture.stdout });
let browser;
try {
  const [line] = await Promise.race([once(lines, "line"), once(fixture, "exit")]);
  const url = String(line).match(/http:\/\/localhost:\d+\//)?.[0];
  assert(url, "Loopback fixture failed to start");
  // Let Chromium create and cache its compiled rules in a scratch copy.
  await cp(source, addon, { recursive: true, filter: path => basename(path) !== "_metadata" });
  browser = await launch();
  console.log("Chromium", browser.browser().version(), "extension", manifest.version);
  await exercise(browser, url);
  await browser.close();
  browser = await launch();
  const page = browser.pages()[0];
  await page.goto(url);
  const { state, installed } = await openPopup(browser, page);
  assert.equal((await state()).mode, "strict");
  assert.equal((await installed()).length, 0);
  assert.equal(await page.evaluate(() => window.imageRequest()), false);
  console.log("Strict persisted after a browser restart.");
  assert.deepEqual(failures, []);
} finally {
  fixture.kill();
  await browser?.close();
  await rm(temporary, { recursive: true, force: true });
}
