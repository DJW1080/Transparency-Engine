// Launched by stage21.py with a fresh extraction of the candidate ZIP.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { until } from "./chromium-worker.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const review = await readFile(new URL("./stage21-review.js", import.meta.url), "utf8");
const smoke = await readFile(new URL("./stage24-smoke.js", import.meta.url), "utf8");
const [name, temporary, site, version, screenshots] = process.argv.slice(2);
assert(["chrome", "edge"].includes(name) && /^http:\/\/localhost:\d+\/$/.test(site));
const edge = name === "edge";
const extension = join(temporary, "extension");
const ctx = await chromium.launchPersistentContext(join(temporary, "profile"), {
  channel: edge ? "msedge" : "chromium",
  executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
});

async function checkAccess(page, popup) {
  const memory = await page.evaluate(smoke + "\nstage24('prepare')");
  const url = new URL("trace.html", popup.url()).href;
  await popup.click("#trace");
  const trace = await until(() => ctx.pages().find(tab => tab.url().split("#")[0] === url), "Trace tab");
  await trace.waitForSelector("#start");
  const check = step => trace.evaluate(smoke + "\nstage24('" + step + "', " + memory + ")");
  assert(await check("defaults"));
  await trace.uncheck("#canvas");
  await trace.check("#device");
  await trace.check("#geometry");
  await trace.click("#start");
  await until(() => check("watching"), "device and layout trace");
  assert(await page.evaluate(smoke + "\nstage24('probe')"));
  await until(() => check("reports"), "device and layout reports");
  assert(await check("lead"));
  await trace.click("#autoRead");
  assert(await check("source"));
  await trace.click("#stop");
  assert(await check("defaults"));
  await trace.close();
  await until(() => page.evaluate(smoke + "\nstage24('restored')"), "native page APIs");
  await popup.bringToFront();
}

let stepNumber = 0;
async function checkImages(page, count) {
  const start = performance.now();
  let received;
  try {
    received = await page.evaluate(n => request(n), count);
    assert.deepEqual(received, Array(count).fill(true));
  } catch (error) {
    const loaded = Array.isArray(received) ? received.filter(ok => ok === true).length : "unknown";
    console.error("Page summary images", loaded, "of", count, "after", Math.round(performance.now() - start), "ms");
    throw error;
  }
}
try {
  ctx.setDefaultTimeout(10000);
  const errors = [];
  ctx.on("weberror", event => errors.push(event.error().message));
  const predicate = w => w.url().endsWith("/background.js");
  const worker = ctx.serviceWorkers().find(predicate) ?? await ctx.waitForEvent("serviceworker", {predicate});
  await until(() => worker.evaluate(() => chrome.webRequest.onBeforeRequest.hasListeners()), "request observer");
  const page = ctx.pages()[0];
  await page.goto(site);
  assert.equal(await page.evaluate(() => /Edg\//.test(navigator.userAgent)), edge);
  assert.equal(await worker.evaluate(() => BuildTarget.browser), edge ? "Microsoft Edge" : "Chrome");
  await checkImages(page, 2);
  const tabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url).id, site);
  const installed = await worker.evaluate(() => chrome.runtime.getManifest().version);
  console.log(edge ? "Microsoft Edge" : "Chromium", ctx.browser().version(), "extension", installed);
  assert.equal(installed, version);

  const popup = await ctx.newPage();
  await popup.goto(new URL("popup.html?tabId=" + tabId, worker.url()).href);
  await checkAccess(page, popup);
  if (screenshots) await mkdir(screenshots, {recursive:true});
  for (const width of screenshots ? [420, 320] : [320]) {
    await popup.setViewportSize({width, height:590});
    await popup.evaluate(review + "\nwindow.stage21 = pageSummary(" + width + ")");
    stepNumber = 0;
    while (true) {
      stepNumber++;
      const {done, value} = await popup.evaluate(() => window.stage21.next());
      if (done) break;
      const {fixture, selector, key, shot} = value;
      if (fixture === "images") {
        await checkImages(page, value.count);
        continue;
      }
      if (fixture === "navigate") {
        await page.goto(site + "cacheable");
        continue;
      }
      if (fixture === "close") {
        await page.close();
        continue;
      }
      if (width === 420 && shot) {
        await popup.screenshot({path:join(screenshots, name + "-" + shot + ".png"), scale:"css"});
      }
      await popup.locator(selector).press(key);
    }
  }
  assert.deepEqual(errors, []);
} catch (error) {
  console.error("Page summary driver step", stepNumber);
  throw error;
} finally {
  await ctx.close();
}
