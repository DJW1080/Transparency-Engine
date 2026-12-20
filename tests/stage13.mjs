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
const ctx = await chromium.launchPersistentContext(join(temporary, "profile"), {
  channel: edge ? "msedge" : "chromium",
  executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
});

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
  await saved.evaluate(() => stage13.openSource());
  await stopWorker(ctx, saved, {quiet:true});
  await saved.locator("#groups .card[open] .destinationAction button").press("Enter");
  await saved.evaluate(() => stage13.lifecycle());
  await live.evaluate(() => stage13.remove(false));
  await saved.evaluate(() => stage13.afterDelete());
  await live.evaluate(() => stage13.remove(true));
  await saved.evaluate(() => stage13.afterClear());
  await live.evaluate(() => stage13.saveLive());
  await live.click("#closeDestination");
  for (const spread of [false,true]) {
    console.log("Discovery scan and render ms", spread ? "spread" : "single",
      await live.evaluate(([browser,spread]) => stage13.capacity(browser,spread), [edge ? "Microsoft Edge" : "Chrome",spread]));
  }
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
