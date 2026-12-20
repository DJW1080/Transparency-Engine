import { until } from "./chromium-worker.mjs";
// Launched by tests/stage11.py. The parent checks both the observations and
// the independent receiver logs after this disposable profile has closed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const [name, temporary, site, example] = process.argv.slice(2);
assert(["chrome", "edge"].includes(name) && /^http:\/\/localhost:\d+\/[a-f0-9]{32}\/$/.test(site));
const edge = name === "edge";
const extension = join(temporary, "extension");
const ctx = await chromium.launchPersistentContext(join(temporary, "profile"), {
  channel: edge ? "msedge" : "chromium",
  executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
});

async function panel(popup, phase, result) {
  const selector = `#protectionCheck[data-phase="${phase}"][data-result="${result}"]`;
  const summary = popup.locator(selector);
  await summary.waitFor();
  return {
    message: await summary.innerText(),
    undo: await popup.locator("#undoBlock").isVisible(),
    disabled: await popup.locator("#checkRow").isDisabled()
  };
}

async function detail(popup, button) {
  await popup.click(button);
  const data = await popup.evaluate(() => ({
    text: document.querySelector("#content").innerText,
    id: Number(document.querySelector("#content .insight-details dd").textContent)
  }));
  await popup.click("#back");
  return data;
}

try {
  if (!example) console.error(edge ? "Microsoft Edge" : "Chromium", ctx.browser().version());
  ctx.setDefaultTimeout(10000);
  const errors = [];
  ctx.on("weberror", e => errors.push(e.error().message));
  const predicate = w => w.url().endsWith("/background.js");
  const worker = ctx.serviceWorkers().find(predicate) ?? await ctx.waitForEvent("serviceworker", { predicate });
  const page = ctx.pages()[0];
  async function save(popup, second) {
    const opened = ctx.waitForEvent("page");
    await popup.click("#inspect");
    const history = await opened;
    await history.click("#saveHistory");
    await history.waitForSelector("#showHistory:enabled");
    await history.locator(".openHistory").nth(second ? 1 : 0).waitFor();
    if (second) {
      await history.click("#findRecurring");
      await history.getByRole("button",{name:/^127\.0\.0\.1 · 2 page hostnames/}).click();
      assert.match(await history.innerText(".provider"), /No reviewed provider/);
      await history.locator(".destinationGroup").filter({hasText:"localhost"}).locator("button").first().click();
      await history.locator(".destinationRows a").first().click();
      await history.waitForSelector("tr[data-row]:focus");
      assert.match(await history.innerText("#destinationDetail h3"), /^localhost /);
      await history.click("#closeDestination");
    }
    await history.close();
  }
  await until(() => worker.evaluate(() => chrome.webRequest.onBeforeRequest.hasListeners()), "request observer");
  if (example) {
    assert.match(example, /^http:\/\/127\.0\.0\.1:\d+\/cacheable$/);
    await page.goto(example);
    assert.deepEqual(await page.evaluate(() => request(1)), [true]);
    const id = await worker.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url).id, example);
    const first = await ctx.newPage();
    await first.goto(new URL("popup.html?tabId=" + id, worker.url()).href);
    await save(first, false);
    await first.close();
  }
  await page.goto(site);
  if (edge) assert.match(await page.evaluate(() => navigator.userAgent), /Edg\//);
  const tabId = await worker.evaluate(async site => (await chrome.tabs.query({})).find(t => t.url === site)?.id, site);
  assert(Number.isInteger(tabId));

  const report = [];
  for (const attempt of [1, 2, 3]) {
    await page.click("#check");
    const row = page.locator(`tr[data-attempt="${attempt}"]`);
    await row.waitFor();
    const item = { row: await row.locator("td").allTextContents() };
    const popup = await ctx.newPage();
    await popup.goto(new URL("popup.html?tabId=" + tabId, worker.url()).href);
    if (attempt === 1 && example) {
      console.error(edge ? "Microsoft Edge" : "Chromium", ctx.browser().version(), "extension",
        await popup.evaluate(() => chrome.runtime.getManifest().version));
      await save(popup, true);
      for (const cancel of [true,false]) {
        await popup.click("#findOnPage");
        await popup.click('.liveChoices [data-host="127.0.0.1"]');
        await popup.click('[id^="liveRow-"]');
        await popup.click("#guideBlock");
        assert(await popup.isDisabled("#confirmBlockMatch"));
        assert(!await popup.isChecked("#testConsent"));
        await popup.check("#testConsent");
        if (cancel) {
          await popup.click("#cancel");
          assert.deepEqual(await popup.evaluate(() => chrome.declarativeNetRequest.getSessionRules()), []);
        } else await popup.click("#confirmBlockMatch");
      }
    } else if (attempt === 1) {
      await popup.click('#activity .event[data-host="127.0.0.1"]');
      await popup.click("#blockMatch");
      await popup.click("#confirmBlockMatch");
    } else {
      item.seen = attempt === 2 ? await panel(popup, "block", "failed") : await panel(popup, "undo", "completed");
      item.detail = await detail(popup, "#checkRow");
      if (attempt === 2) await popup.click("#undoBlock");
      else {
        item.original = await detail(popup, "#checkOriginal");
        item.during = await detail(popup, "#checkDuring");
        await popup.click("#finishCheck");
        await popup.locator("#protectionCheck").waitFor({ state: "hidden" });
      }
    }
    if (attempt < 3) item.pending = await panel(popup, attempt === 1 ? "block" : "undo", "waiting");
    const reply = await popup.evaluate(tabId => chrome.runtime.sendMessage({ type: "state", tabId }), tabId);
    assert(reply.ok, reply.error);
    item.state = reply.value;
    const installed = await popup.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
    assert.deepEqual(installed.map(rule => rule.action.type), attempt === 1 ? ["block"] : []);
    report.push(item);
    await popup.close();
  }
  assert.deepEqual(errors, []);
  process.stdout.write(JSON.stringify(report));
} finally {
  await ctx.close();
}
