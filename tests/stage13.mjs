import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stopWorker, until } from "./chromium-worker.mjs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const fixture = await readFile(new URL("./stage13-fixture.js", import.meta.url), "utf8");
const { chromium } = createRequire(import.meta.url)("playwright");
const [name, temporary, site, version] = process.argv.slice(2);
assert(["chrome", "edge"].includes(name) && /^http:\/\/localhost:\d+\/$/.test(site));
const edge = name === "edge";
const extension = join(temporary, "extension");
const launch = profile => chromium.launchPersistentContext(join(temporary, profile), {
  channel: edge ? "msedge" : "chromium",
  executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
});
const ctx = await launch("profile");
const browserName = edge ? "Microsoft Edge" : "Chrome";

async function checkFiles(inspector, expected) {
  // Even importing a byte-for-byte copy of a local save must not enable search.
  const receipt = await inspector.evaluate(() => SnapshotHistory.read(9));
  const viewer = await ctx.newPage();
  for (const url of [expected, pathToFileURL(join(extension, "inspector.html")).href]) {
    await viewer.goto(url);
    await viewer.setInputFiles("#file", {name:"receipt.json", mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify(receipt))});
    await viewer.locator("#groups .card summary").first().click();
    assert.equal(await viewer.getByText("Find in saved receipts", {exact:true}).count(), 0);
    assert(await viewer.isHidden("#destinationHistory"));
    assert(await viewer.isHidden("#discover"));
    assert.equal(await viewer.locator("#reviewEvidence, .compareSaves, #pairResults").count(), 0);
    assert(!await viewer.evaluate(() => document.body.innerText.includes("other.test")));
    if (url.startsWith("file:")) assert(await viewer.isHidden("#showHistory"));
  }
  await viewer.close();
}

async function checkHistory(live, expected) {
  await live.evaluate(browser => stage13.seed(browser), edge ? "Microsoft Edge" : "Chrome");
  await live.evaluate(() => stage13.zero());
  await checkFiles(live, expected);
  const opened = ctx.waitForEvent("page");
  await live.evaluate(url => chrome.windows.create({url}), expected + "#history");
  const saved = await opened;
  await saved.waitForSelector(".openHistory");
  await saved.evaluate(fixture);
  await saved.evaluate(() => stage13.compareSaves());
  await saved.evaluate(() => stage13.openSource());
  await stopWorker(ctx, saved, {quiet:true});
  await saved.locator("#groups .card[open] .destinationAction button").press("Enter");
  await saved.locator("#reviewEvidence").press("Enter");
  await saved.locator("[data-bucket='failed']").press("Space");
  await saved.locator(".evidenceRef").press("Enter");
  await saved.locator("#destinationDetail tr[data-row='5']:focus").waitFor();
  await saved.emulateMedia({media:"print"});
  assert(await saved.locator("#destinationDetail").isHidden());
  await saved.emulateMedia({media:"screen"});
  await saved.locator("#destinationDetail button").first().press("Enter");
  await saved.locator(".evidenceRef:focus").waitFor();
  await saved.locator("#reviewEvidence").press("Enter");
  await saved.locator("#evidenceReview").waitFor({state:"hidden"});
  await saved.evaluate(() => stage13.lifecycle());
  await live.evaluate(() => stage13.remove(false));
  await saved.evaluate(() => stage13.afterDelete());
  await live.evaluate(() => stage13.remove(true));
  await saved.evaluate(() => stage13.afterClear());
  await live.evaluate(() => stage13.saveLive());
  await live.click("#closeDestination");
  for (const spread of [false,true]) {
    console.log("Discovery scan, render, review, pair scan and pair render ms", spread ? "spread" : "single",
      await live.evaluate(([browser,spread]) => stage13.capacity(browser,spread), [edge ? "Microsoft Edge" : "Chrome",spread]));
  }
  await live.evaluate(browser => stage13.mixed(browser), browserName);
}

async function compareByKeyboard(p) {
  let phase = "open";
  try {
    const toggle = p.getByRole("button", {name:"Compare two saves on shop.test", exact:true});
    assert(await p.evaluate(() => innerWidth === 320));
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await toggle.press("Enter");
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    phase = "options";
    const box = p.locator("#saveComparison");
    assert.equal(await toggle.getAttribute("aria-controls"), "saveComparison");
    for (const side of ["A","B"]) {
      const field = box.getByRole("combobox", {name:"Save " + side, exact:true});
      await field.waitFor();
      assert.equal(await field.getAttribute("id"), "save" + side);
      assert(await field.isEnabled());
      assert(await field.evaluate(el => JSON.stringify([...el.options].map(o => o.value)) === '["","13","12","9"]'));
    }
    phase = "focus";
    await box.locator("#saveA:focus").waitFor();
    for (const [side, value] of [["A","9"],["B","12"]]) {
      phase = "select" + side;
      const field = box.locator("#save" + side);
      await field.selectOption(value);
      assert(await field.inputValue() === value);
    }
    phase = "row";
    await box.locator("#compareSelected:enabled").press("Enter");
    await box.locator("[data-side='a'] [data-bucket='total']").press("Space");
    const second = box.locator(".pairRef").nth(1);
    await second.waitFor();
    assert(await second.textContent() === "Receipt 9 · Row 4");
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= 320));
    await p.emulateMedia({media:"print"});
    assert(await p.locator("#pairResults").isHidden());
    await p.emulateMedia({media:"screen"});
    const original = p.url();
    await second.press("Enter");
    await p.locator("#destinationDetail tr[data-row='4']:focus").waitFor();
    assert(p.url() === original);
    phase = "back";
    await p.locator("#destinationDetail").getByRole("button", {name:"Back to results", exact:true}).press("Enter");
    await p.locator(".pairRef:focus").waitFor();
    assert(await second.evaluate(el => el === document.activeElement));
  } catch (error) {
    console.log("History comparison", phase, "failed");
    throw error;
  }
}

// A saved receipt persists across restarts. Opening the inspector must
// never restore a cross-page analysis from the previous browser session.
async function checkRestart(seed) {
  const profile = await launch("relaunch");
  try {
    profile.setDefaultTimeout(10000);
    const worker = profile.serviceWorkers()[0] ?? await profile.waitForEvent("serviceworker");
    const p = await profile.newPage();
    await p.goto(new URL("inspector.html#history", worker.url()).href);
    if (seed) {
      await p.evaluate(fixture);
      await p.evaluate(browser => stage13.seed(browser), browserName);
      await p.reload();
    }
    await p.locator(".openHistory").first().waitFor();
    assert.equal(await p.evaluate(async () => (await SnapshotHistory.list()).length), 5);
    assert(await p.isHidden("#destinationHistory"));
    assert.equal(await p.locator("#reviewEvidence, #pairResults, #saveA").count(), 0);
    await p.locator("#findRecurring").press("Enter");
    await p.locator(".recurringHost").filter({hasText:/^media\.test$/}).press("Enter");
    await p.locator("#reviewEvidence").press("Enter");
    await p.locator('[data-bucket="failed"]').press("Enter");
    const link = p.locator(".evidenceRef");
    await link.waitFor();
    assert.equal(await link.textContent(), "Receipt 7 · Row 5");
    await p.setViewportSize({width:320,height:820});
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= 320));
    await p.emulateMedia({media:"print"});
    assert(await link.isHidden());
    await p.emulateMedia({media:"screen"});
    await link.press("Enter");
    await p.locator("#destinationDetail tr[data-row='5']:focus").waitFor();
    await p.locator("#destinationDetail button").first().press("Enter");
    await p.locator(".evidenceRef:focus").waitFor();
    await p.locator("#reviewEvidence").press("Enter");
    // Closing verifies the saved evidence asynchronously, then restores focus.
    // Finish that transition before sending Enter to the comparison button.
    await p.locator("#evidenceReview").waitFor({state:"hidden"});
    await p.locator('#reviewEvidence[aria-expanded="false"]:focus').waitFor();
    await compareByKeyboard(p);
  } finally { await profile.close(); }
}

try {
  ctx.setDefaultTimeout(10000);
  const errors = [];
  ctx.on("weberror", e => errors.push(e.error().message));
  const predicate = w => w.url().endsWith("/background.js");
  const worker = ctx.serviceWorkers().find(predicate) ?? await ctx.waitForEvent("serviceworker", { predicate });
  // Unpacked extensions may finish registration after the initial tab opens.
  await until(() => worker.evaluate(() => chrome.webRequest.onBeforeRequest.hasListeners()), "request observer");
  const page = ctx.pages()[0];
  await page.goto(site);
  assert.deepEqual(await page.evaluate(() => request(1)), [true]);
  if (edge) assert.match(await page.evaluate(() => navigator.userAgent), /Edg\//);
  const tabId = await worker.evaluate(async site => (await chrome.tabs.query({})).find(t => t.url === site)?.id, site);
  assert(Number.isInteger(tabId));
  const installed = await worker.evaluate(() => chrome.runtime.getManifest().version);
  console.log(edge ? "Microsoft Edge" : "Chromium", ctx.browser().version(), "extension", installed);
  assert.equal(installed, version);
  const popup = await ctx.newPage();
  await popup.goto(new URL("popup.html?tabId=" + tabId, worker.url()).href);
  const expected = new URL("inspector.html", popup.url()).href;
  await popup.click("#inspect");
  const inspector = await until(() => ctx.pages().find(page => page.url().split(/[?#]/)[0] === expected),
    "live inspector");
  await inspector.waitForSelector("#groups .card");
  await inspector.evaluate(fixture);
  await inspector.fill("#search","127.0.0.1");
  const card = inspector.locator("#groups .card").filter({hasText:"127.0.0.1"});
  await card.locator(":scope > summary").click();
  const find = card.getByText("Find in saved receipts", {exact:true});
  assert.equal(await find.count(), 1, "Missing search control");
  assert(await card.getByText(/across sites.*anyone watching/i).isVisible());
  await find.press("Enter");
  await inspector.locator("#destinationHistory").getByText(/no saved/i).first().waitFor();
  assert.equal(await inspector.evaluate(async () => (await SnapshotHistory.list()).length), 0);
  await inspector.keyboard.press("Tab");
  assert(await inspector.locator("#closeDestination").evaluate(el => el === document.activeElement));
  await inspector.keyboard.press("Enter");
  assert(await find.evaluate(el => el === document.activeElement));
  assert.equal(await inspector.inputValue("#search"), "127.0.0.1");
  await checkHistory(inspector, expected);
  assert.deepEqual(errors, []);
} finally {
  await ctx.close();
}
await checkRestart(true);
await checkRestart(false);
