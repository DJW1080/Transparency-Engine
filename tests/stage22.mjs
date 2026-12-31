// Invoked by stage22.py with a fresh extraction of the selected ZIP.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { until } from "./chromium-worker.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const review = await readFile(new URL("./stage22-review.js", import.meta.url), "utf8");
const [name, temporary, site, version, entry, screenshots] = process.argv.slice(2);
assert(["chrome", "edge"].includes(name) && /^http:\/\/localhost:\d+\/$/.test(site));
const edge = name === "edge";
const extension = join(temporary, "extension");
const ctx = await chromium.launchPersistentContext(join(temporary, "profile"), {
  channel: edge ? "msedge" : "chromium",
  executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
});

async function clickImages(page, pair = true) {
  await page.locator(pair ? "#pair" : "#request").click();
  const expected = pair ? "2 of 2 images received" : "Attempt 1: image received";
  await until(async () => await page.locator("#result").textContent() === expected, "image response");
}

try {
  const errors = [];
  ctx.on("weberror", event => errors.push(event.error().message));
  const predicate = w => w.url().endsWith("/background.js");
  const worker = ctx.serviceWorkers().find(predicate) ?? await ctx.waitForEvent("serviceworker", {predicate});
  await until(() => worker.evaluate(() => chrome.webRequest.onBeforeRequest.hasListeners()), "request observer");
  const page = ctx.pages()[0];
  await page.goto(site);
  assert.equal(await page.evaluate(() => /Edg\//.test(navigator.userAgent)), edge);
  assert.equal(await worker.evaluate(() => BuildTarget.browser), edge ? "Microsoft Edge" : "Chrome");
  const installed = await worker.evaluate(() => chrome.runtime.getManifest().version);
  console.log(edge ? "Microsoft Edge" : "Chromium", ctx.browser().version(), "extension", installed);
  assert.equal(installed, version);
  await clickImages(page);
  const tabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url).id, site);
  assert(Number.isInteger(tabId));
  const target = new URL("popup.html?tabId=" + tabId, worker.url()).href;
  let popup;
  if (entry === "toolbar") {
    const probe = await ctx.newPage();
    await probe.goto(new URL("lab.html", worker.url()).href);
    await page.bringToFront();
    [popup] = await Promise.all([ctx.waitForEvent("page", {timeout:12000}),
      probe.evaluate(review + "\nexpandToolbar()")]);
    await popup.waitForURL(target, {timeout:8000});
    await probe.close();
  } else {
    assert.equal(entry, "tab");
    popup = await ctx.newPage();
    await popup.goto(target);
  }
  if (screenshots) await mkdir(screenshots, {recursive:true});
  await popup.evaluate(review + "\nwindow.stage22 = liveMapReview(" + tabId + "); void 0");
  for (let step = 1; ; step++) {
    const started = performance.now();
    const {done, value} = await popup.evaluate(() => window.stage22.next()).catch(error => {
      console.error("Live map driver step", step, "after", Math.round(performance.now() - started), "ms");
      throw error;
    });
    if (done) break;
    const {fixture, width, selector, key, shot} = value;
    if (width) await popup.setViewportSize({width, height:width >= 1000 ? 900 : 590});
    else if (shot) {
      if (screenshots) await popup.screenshot({path:join(screenshots, name + "-" + shot + ".png"), fullPage:true, scale:"css"});
    } else if (fixture === "click") {
      await clickImages(page, false);
    } else if (fixture === "quiet") {
      await page.locator("h1").click();
    } else if (fixture === "submit") {
      await page.evaluate(() => {
        const form = document.body.appendChild(document.createElement("form"));
        form.onsubmit = event => event.preventDefault();
        form.requestSubmit();
      });
    } else if (fixture === "image" || fixture === "blocked") {
      assert.deepEqual(await page.evaluate(() => request(1)), [fixture === "image"]);
    } else if (fixture === "redirect") {
      assert.deepEqual(await page.evaluate(() => request(1, "jump")), [true]);
    } else if (fixture === "navigate") await page.goto(site + "cacheable");
    else if (fixture === "close") await page.close();
    else await popup.locator(selector).press(key, {timeout:10000});
  }
  await popup.goto(new URL("inspector.html#history", worker.url()).href);
  assert.deepEqual(await popup.evaluate(() => SnapshotHistory.list()), []);
  const next = await ctx.newPage();
  await next.goto(site);
  await clickImages(next);
  await popup.bringToFront();
  await popup.evaluate(review + "\nverifyAutomaticReport()");
  if (screenshots) await popup.screenshot({path:join(screenshots, name + "-automatic-report.png"), fullPage:true});
  await popup.evaluate(review + "\nverifyComparisonInputs()");
  assert.deepEqual(errors, []);
} finally {
  await ctx.close();
}
