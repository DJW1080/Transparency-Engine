import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { retainedRows, runBurst } from "./eviction.js";
import { checkBrowserClock } from "./chromium-clock.mjs";
import { installActionProbe } from "./stage12-probe.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const [name, temporary, site, fixture] = process.argv.slice(2);
assert(["chrome", "edge"].includes(name) && /^http:\/\/localhost:\d+\/[a-f0-9]{32}\/$/.test(site));
assert(/^http:\/\/localhost:\d+\/$/.test(fixture));
const edge = name === "edge";
const extension = join(temporary, "extension");
const controlsExtension = join(temporary, "controls-extension");
const expectedVersion = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8")).version;
// Copy the pristine unpacked ZIP before either browser touches it.
await cp(extension, controlsExtension, {recursive:true, force:false, errorOnExist:true});

async function withProfile(profile, directory, url, run, expectedBrowser) {
  const ctx = await chromium.launchPersistentContext(join(temporary, profile), {
    channel: edge ? "msedge" : "chromium",
    executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
    args: ["--disable-extensions-except=" + directory, "--load-extension=" + directory,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
  });
  ctx.setDefaultTimeout(10000);
  const errors = [];
  ctx.on("weberror", e => errors.push(e.error().message));
  try {
    const session = await openTrace(ctx, url, expectedBrowser);
    await run(session);
    assert.deepEqual(errors, []);
    return session.browserVersion;
  } finally {
    try { await stopProbe(); }
    finally { await ctx.close(); }
  }
}

let timing, messages;
async function startProbe(trace) {
  // openPanel can see the new URL before the deferred extension scripts run.
  await trace.waitForLoadState("domcontentloaded");
  timing = await trace.evaluateHandle(installActionProbe);
}

async function finishProbe(label) {
  const {lead, clocks, originalClock} = await timing.evaluate(p =>
    ({lead:p.finish(), clocks:p.clocks, originalClock:p.originalClock}));
  if (lead) {
    console.log("Stage 12 future lead", label, lead);
    console.log("Stage 12 clocks", label, "wall", clocks.wall, "monotonic", clocks.monotonic);
    if (label === "injected") assert.equal(clocks.wall, "replaced");
  }
  assert(originalClock, "Trace clock was not restored");
  return lead;
}

async function restoreHook(handle) {
  try { await handle.evaluate(p => p.restore()); }
  finally { await handle.dispose(); }
}

async function stopProbe() {
  const probe = timing, recorder = messages;
  timing = messages = null;
  try { if (recorder) await restoreHook(recorder); }
  finally { if (probe) await restoreHook(probe); }
}

async function checkQuietRestart(page, trace, active) {
  // Only the next observation in Quiet 2 sees the impossible start. The
  // real receipt clock, browser event, action check and timeline stay live.
  const injection = await trace.evaluateHandle(() => {
    const factory = globalThis.ActionCheck;
    let check, observe;
    globalThis.ActionCheck = Object.freeze({...factory, create(...args) {
      globalThis.ActionCheck = factory;
      check = factory.create(...args);
      return check;
    }});
    return {
      arm() {
        observe = check.observe;
        check.observe = (id, start, received) => {
          check.observe = observe;
          return observe.call(check, id, received + 1, received);
        };
      },
      restore() {
        globalThis.ActionCheck = factory;
        if (observe) check.observe = observe;
      }
    };
  });
  let calls = 0;
  const count = request => { if (request.url() === fixture + "hits") calls++; };
  page.on("request", count);
  try {
    await trace.click("#actionCheck");
    for (const period of [1, 2]) {
      await trace.locator("#beginPeriod:enabled").waitFor();
      assert.equal(await trace.innerText("#beginPeriod"), "Start quiet check " + period);
      await timing.evaluate(p => p.begin());
      await trace.click("#beginPeriod");
      await trace.waitForFunction(() => document.title.includes("Stay on page"), null, {polling:100});
      assert(await active());
      if (period === 2) {
        await injection.evaluate(p => p.arm());
        assert.equal(await page.evaluate(async () => (await fetch("/hits", {cache:"no-store"})).status), 200);
      }
      await trace.waitForFunction(() => /Return to Trace|Check interrupted/.test(document.title),
        null, {polling:100, timeout:14000});
      assert.deepEqual(await timing.evaluate(p => [p.finish(), p.originalClock]), [period === 2 ? "1ms" : null, true]);
      assert(await active());
      await trace.bringToFront();
    }
    await trace.locator("#restartAction:visible, #beginPeriod:enabled").waitFor();
    assert.match(await trace.innerText("#actionStatus"), /Inconclusive/);
    assert.match(await trace.innerText("#actionStatus"), /appeared to start after it was received/);
    assert(await trace.isHidden("#actionGuide"));
    assert(await trace.isDisabled("#beginPeriod"));
    assert(await trace.isHidden("#actionConfirm"));
    assert(await trace.isHidden("#actionResults"));
    assert(await trace.isVisible("#restartAction"));
    const rows = trace.locator("#events button[data-id]");
    await rows.click();
    await trace.locator("#details").filter({hasText:"HTTP 200"}).waitFor();
    assert.match(await trace.innerText("#details"), /No period assigned/);
    await trace.click("#restartAction");
    await trace.locator("#beginPeriod:enabled").waitFor();
    assert.equal(await trace.innerText("#beginPeriod"), "Start quiet check 1");
    assert(await trace.evaluate(() => document.activeElement.id === "beginPeriod"));
    assert(await trace.isHidden("#restartAction"));
    assert.doesNotMatch(await trace.innerText("#actionStatus"), /Inconclusive/);
    assert.equal(await rows.count(), 0);
    assert.doesNotMatch(await trace.innerText("#details"), /No period assigned|HTTP 200/);
    assert.equal(calls, 1);
    console.log("Verified Stage 12 quiet restart after injected 1ms lead.");
  } finally {
    page.off("request", count);
    await restoreHook(injection);
  }
}

async function checkEviction(page, trace) {
  let reason = "driver";
  try {
    for (const [count, retained, dropped] of [[0,10,0], [190,200,0], [1,200,1], [9,200,10]]) {
      if (count) {
        reason = await runBurst(page, count);
        if (reason) throw Error();
      }
      reason = "discard";
      await trace.waitForFunction(retainedRows, {retained, dropped}, {polling:100});
      reason = "withdrawal";
      const results = trace.locator("#actionResults");
      assert(await results.isVisible());
      if (!dropped) {
        // All ten contributing requests must still have their count controls.
        assert.equal(await results.locator("article").count(), 4);
        assert.deepEqual((await results.locator("button").allTextContents()).sort(),
          ["1","1","1","1","1","1","1","1","2"]);
        if (retained === 200) {
          // Keep an actual picker and detail link open across the first loss.
          await results.locator("article button").first().click();
          await trace.locator("#actionRows button[data-id]").first().click();
          await trace.locator("#details button").waitFor();
        }
        continue;
      }
      assert.deepEqual(await results.locator("h3").allTextContents(), ["Inconclusive"]);
      assert.doesNotMatch(await results.innerText(),
        /Only in action period|Already varied|Outcome changed|Same counts and outcomes/);
      assert(await trace.locator("#actionRows").isHidden());
      const stale = "#actionBox article, #actionResults button, #actionResults a, #actionRows > *, " +
        "#details button, #details a, #traceReview button, #traceReview a";
      assert.equal(await trace.locator(stale).count(), 0);
    }
  } catch {
    console.log("Stage 12 eviction", reason);
    throw Error("Stage 12 eviction " + reason);
  }
}

async function openTrace(ctx, url, expectedBrowser) {
  // Allow cold startup extra time without changing any action deadline.
  const predicate = w => w.url().endsWith("/background.js");
  const worker = ctx.serviceWorkers().find(predicate) ??
    await ctx.waitForEvent("serviceworker", {predicate, timeout:30000});
  const page = ctx.pages()[0];
  await page.goto(url, {timeout:30000});
  const agent = await page.evaluate(() => navigator.userAgent);
  assert.match(agent, /Chrome\//);
  assert.equal(/Edg\//.test(agent), edge);
  const tabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(t => t.url === url)?.id, url);
  assert(Number.isInteger(tabId));

  const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
  assert.equal(version, expectedVersion);
  const browserVersion = ctx.browser().version();
  assert.match(browserVersion, /^\d+\./);
  if (expectedBrowser === undefined) console.log(edge ? "Microsoft Edge" : "Chromium", browserVersion, "extension", version);
  else assert.equal(browserVersion, expectedBrowser);
  if (url === site) {
    // Seed an ordinary data request before Trace starts so the first
    // Trace ID (the shop image) also names a different ordinary request.
    await page.evaluate(() => fetch(location.href).then(response => response.text()));
  }
  const popup = await ctx.newPage();
  await popup.goto(new URL("popup.html?tabId=" + tabId, worker.url()).href);
  async function openPanel(button, file) {
    // Edge may open its own downloads page alongside the receipt.
    const previous = new Set(ctx.pages());
    const expected = new URL(file, popup.url()).href;
    await popup.click(button);
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const opened = ctx.pages().find(page => !previous.has(page) && page.url().split(/[?#]/)[0] === expected);
      if (opened) return opened;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Missing panel " + file);
  }
  const trace = await openPanel("#trace","trace.html");
  const active = async () => worker.evaluate(async id => (await chrome.tabs.get(id)).active, tabId);
  async function inspectPattern(host, method, type, counts, verdict) {
    const pattern = trace.locator("#actionResults article").filter({hasText:host}).filter({hasText:method + " · " + type});
    assert((await pattern.innerText()).includes(verdict));
    const seen = new Set();
    for (const [i, period] of ["Quiet 1", "Quiet 2", "Action"].entries()) {
      const cell = pattern.locator("li").nth(i);
      assert.equal(await cell.locator(":scope > :last-child").textContent(), String(counts[i]));
      const button = cell.locator("button");
      assert.equal(await button.count(), counts[i] ? 1 : 0);
      if (!counts[i]) continue;
      const label = await button.getAttribute("aria-label");
      for (const part of [host, method, type, period]) assert(label.includes(part), label);
      await button.click();
      const links = trace.locator("#actionRows button[data-id]");
      assert.equal(await links.count(), counts[i]);
      for (const link of await links.all()) {
        const id = await link.getAttribute("data-id");
        assert(!seen.has(id));
        seen.add(id);
        await link.click();
        assert.equal(await trace.getAttribute("#events [aria-pressed=true]", "data-id"), id);
        const details = await trace.innerText("#details");
        for (const part of [host, method, type, period, "Row " + id, "Company unknown"]) assert(details.includes(part), details);
        assert.doesNotMatch(details, /Nearby page reports/);
        if (verdict === "Outcome changed" && period === "Action") {
          assert.match(details, /Failed/);
          assert.match(details, /may already have left/);
        } else assert.match(details, /HTTP 200/);
      }
      await trace.locator("#details").getByRole("button", {name:"Back to results"}).click();
      assert(await button.evaluate(el => el === document.activeElement));
    }
  }
  async function threePeriods(scenario) {
    for (let i = 0; i < 3; i++) {
      await trace.locator("#beginPeriod:enabled").waitFor();
      assert.equal(await trace.innerText("#beginPeriod"), i === 2 ? "Start action period" : "Start quiet check " + (i+1));
      assert.match(await trace.innerText("#actionInstruction"), /10 seconds/);
      // Check immediately before the periods that will generate traffic.
      // No probes, retries or changes to the clock during a measured period.
      const shopAction = scenario === "shop" && i === 2;
      if (shopAction || scenario === "controls") await checkBrowserClock(trace, fixture);
      console.log("Stage 12 control", scenario, "period", i + 1);
      await timing.evaluate(p => p.begin());
      const started = Date.now();
      await trace.click("#beginPeriod");
      await trace.waitForFunction(() => document.title.includes("Stay on page"), null, {polling:100});
      assert(await active());
      if (shopAction) {
        await new Promise(resolve => setTimeout(resolve, 400));
        await page.click("#check");
      } else if (scenario === "controls") {
        await new Promise(resolve => setTimeout(resolve, 400));
        await page.evaluate(async i => {
          await Promise.all([
            request(i),
            fetch("/probe", {method:"POST", body:"counter"}),
            fetch(i === 2 ? "/lost-reply" : "/hits").catch(() => {})
          ]);
          if (i === 2) void fetch("http://127.0.0.1:" + location.port + "/slow", {mode:"no-cors"});
        }, i);
      }
      await trace.waitForFunction(() => /Return to Trace|Check interrupted/.test(document.title),
        null, {polling:100, timeout:14000});
      // Only emit known reasons, never copy page or assertion text into CI.
      const status = await trace.innerText("#actionStatus");
      const lead = await finishProbe(scenario + " period " + (i + 1));
      for (const [reason, message] of [
        ["future", "A request appeared to start after it was received."],
        ["invalid", "The browser did not supply a usable request start time."],
        ["late", "A request start arrived after its period ended."],
        ["boundary", "A request started on a period boundary."],
        ["clock", "The clocks disagreed or ran backwards."],
        ["timer", "The timer ran early or more than one second late."]
      ]) {
        if (status.includes(message)) console.log("Testing Stage 12 real timing warning", reason);
      }
      assert.doesNotMatch(status, /Inconclusive/);
      assert.equal(lead, null);
      assert(Date.now() - started >= 10000);
      assert(await active());
      await trace.bringToFront();
    }
    await trace.locator("#actionConfirm").waitFor();
  }
  return {ctx, browserVersion, page, tabId, popup, openPanel, trace, active, inspectPattern, threePeriods};
}

async function checkShop({page, tabId, popup, openPanel, trace, active, inspectPattern, threePeriods}) {
  await trace.uncheck("#canvas");
  assert(await trace.isDisabled("#start"));
  messages = await trace.evaluateHandle(() => {
    const sent = [];
    const send = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (msg, ...args) => {
      sent.push(msg.type);
      return send.call(chrome.runtime, msg, ...args);
    };
    return {sent, restore() { chrome.runtime.sendMessage = send; }};
  });
  await startProbe(trace);
  await trace.click("#actionCheck");
  await threePeriods("shop");
  assert(await trace.locator("#actionResults").isHidden());
  await trace.click("#actionYes");
  await trace.locator("#actionResults").waitFor();
  const text = await trace.innerText("#actionResults");
  assert.equal(text.split("Only in action period").length, 3, text);
  assert.equal(await trace.locator("#actionResults article").count(), 2, text);
  for (const [host, type] of [["127.0.0.1","image"], ["localhost","fetch or XHR"]]) {
    await inspectPattern(host, "GET", type, [0,0,1], "Only in action period");
  }
  // The first Trace number also exists in ordinary activity, with a
  // different meaning. Opening the evidence must not act on that ID.
  const sent = await messages.evaluate(p => p.sent);
  assert.deepEqual(sent, Array(6).fill("traceMode"));
  await restoreHook(messages);
  messages = null;
  const privateMarkers = /quiet [12]|action period|check one action|actionOnly|quietOnly|actionCheck|actionYes|actionNo|"(?:periods?|periodIndex|confirmed|confirmation|durationMs|comparison)"\s*:/i;
  const clean = value => assert.doesNotMatch(JSON.stringify(value), privateMarkers);
  clean(await trace.evaluate(async () => [await chrome.storage.local.get(null), await chrome.storage.session.get(null)]));
  await trace.emulateMedia({media:"print"});
  assert(await trace.locator("#live").isHidden());
  clean(await trace.innerText("body"));
  await trace.emulateMedia({media:"screen"});
  const ordinary = await popup.evaluate(async tabId => (await chrome.runtime.sendMessage({type:"state",tabId})).value, tabId);
  assert(ordinary.events.some(row => row.id === 1 && row.host === "localhost"));
  assert.match(await trace.innerText('#events button[data-id="1"]'), /127\.0\.0\.1/);
  const inspector = await openPanel("#inspect","inspector.html");
  await inspector.click("#saveHistory");
  await inspector.locator("#historyList .openHistory").waitFor();
  clean(await inspector.evaluate(async () => {
    const [{id}] = await SnapshotHistory.list();
    return SnapshotHistory.read(id);
  }));
  await inspector.close();
  await popup.click("#export");
  const [download] = await Promise.all([popup.waitForEvent("download"), popup.click("#save")]);
  const receipt = JSON.parse(await readFile(await download.path(), "utf8"));
  clean(receipt);
  assert(receipt.snapshot.events.some(row => row.type === "image" && row.host === "127.0.0.1"));
  const print = await openPanel("#print","receipt.html");
  await print.locator("main:not([hidden])").waitFor();
  clean(await print.innerText("main"));
  await print.close();
  await popup.click("#back");
  await trace.bringToFront();
  {
    // Freeze receipt time after the last boundary. Fetch only the shop HTML
    // so its new start is in the future without repeating the shop action.
    await timing.evaluate(p => p.begin());
    const restore = await trace.evaluateHandle(() => {
      const now = Date.now, received = now();
      Date.now = () => received;
      return {restore() { Date.now = now; }};
    });
    try {
      await new Promise(resolve => setTimeout(resolve, 100));
      await page.evaluate(() => fetch(location.href).then(response => response.text()));
      await trace.locator("#actionStatus").filter({hasText:"A request appeared to start after it was received."}).waitFor();
    } finally {
      await restoreHook(restore);
    }
    assert(await finishProbe("injected"), "Missing injected future-start diagnostic");
    assert.doesNotMatch(await trace.innerText("#actionResults"), /Only in action period/);
    assert.deepEqual(await trace.locator("#actionResults article strong").allInnerTexts(), ["Inconclusive", "Inconclusive"]);
    console.log("Verified Stage 12 injected future start withdrew both findings.");
  }
  await trace.click("#clear");
  assert.equal((await trace.textContent("#actionResults")).trim(), "");
  await threePeriods("empty");
  await trace.click("#actionYes");
  assert.match(await trace.innerText("#actionResults"), /No browser requests observed in these periods. Some activity can be missed./);
  assert.doesNotMatch(await trace.innerText("#actionResults"), /Inconclusive/);
  await trace.click("#clear");
  await threePeriods("declined");
  await trace.click("#actionNo");
  assert(await trace.locator("#actionResults").isHidden());
  assert(await trace.locator("#actionConfirm").isHidden());
  assert.equal(await trace.textContent("#actionResults"), "");
  await trace.click("#stop");
  assert(await trace.locator("#live").isHidden());

  // Interrupt the longer check. Even an early switch in the same window
  // must disqualify a comparison and leave the user's tab alone.
  await trace.selectOption("#actionDuration", "30000");
  await trace.click("#actionCheck");
  await trace.click("#beginPeriod");
  await trace.waitForFunction(async id => (await chrome.tabs.get(id)).active, tabId, {polling:100});
  await popup.bringToFront();
  await trace.waitForFunction(() => /inconclusive/i.test(document.querySelector("#actionBox").innerText),
    null, {polling:100});
  assert(await popup.evaluate(async () => (await chrome.tabs.getCurrent()).active));
  await trace.bringToFront();
  assert(await trace.locator("#actionYes").isHidden());
  await trace.click("#clear");
  await trace.locator("#beginPeriod:enabled").waitFor();
  assert(!/inconclusive/i.test(await trace.innerText("#actionBox")));

  // Advance the watch clock only in the disposable extension page.
  await trace.evaluate(() => {
    const now = Date.now;
    try {
      Date.now = () => now() + 280000;
      document.querySelector("#beginPeriod").click();
    } finally { Date.now = now; }
  });
  assert.match(await trace.innerText("#actionStatus"), /too little time/);
  assert(!await active());
  await trace.click("#clear");
  await trace.evaluate(() => {
    const now = Date.now;
    try {
      Date.now = () => now() + 301000;
      document.dispatchEvent(new Event("visibilitychange"));
    } finally { Date.now = now; }
  });
  await trace.locator("#live").waitFor({state:"hidden"});
  await trace.click("#actionCheck");
  await trace.locator("#beginPeriod:enabled").waitFor();
  // Simulate access disappearing at the first boundary, without changing
  // the browser's actual host permissions for the following navigation.
  const permission = await trace.evaluateHandle(() => {
    const contains = chrome.permissions.contains;
    chrome.permissions.contains = async () => {
      chrome.permissions.contains = contains;
      return false;
    };
    return {restore() { chrome.permissions.contains = contains; }};
  });
  try {
    await trace.click("#beginPeriod");
    await trace.locator("#live").waitFor({state:"hidden"});
  } finally { await restoreHook(permission); }
  assert.equal(await trace.textContent("#actionResults"), "");
  await trace.bringToFront();
  await trace.click("#actionCheck");
  await trace.locator("#beginPeriod:enabled").waitFor();
  await page.reload();
  await trace.locator("#live").waitFor({state:"hidden"});
  assert.equal((await trace.textContent("#actionResults")).trim(), "");

  await stopProbe();
  await trace.close();
}

async function checkControls({ctx, page, trace, active, inspectPattern, threePeriods}) {
  await startProbe(trace);
  console.log("Verified Stage 12 fresh browser profile before controls.");
  await checkQuietRestart(page, trace, active);
  await threePeriods("controls");
  await trace.click("#actionYes");
  const results = trace.locator("#actionResults");
  assert.match(await results.innerText(), /Outcome pending/);
  const pending = results.getByRole("button", {name:/Action · 127\.0\.0\.1 · GET · fetch or XHR/});
  await pending.focus();
  await ctx.request.get(fixture + "finish");
  await results.getByText("Only in action period").waitFor();
  assert(await pending.evaluate(el => el === document.activeElement));
  assert.deepEqual(await results.locator("article strong").allInnerTexts(),
    ["Only in action period", "Outcome changed", "Already varied", "Same counts and outcomes"]);
  await inspectPattern("127.0.0.1", "GET", "image", [0,1,2], "Already varied");
  await inspectPattern("localhost", "GET", "fetch or XHR", [1,1,1], "Outcome changed");
  await inspectPattern("localhost", "POST", "fetch or XHR", [1,1,1], "Same counts and outcomes");
  await inspectPattern("127.0.0.1", "GET", "fetch or XHR", [0,0,1], "Only in action period");
  console.log("Verified Stage 12 fresh clean comparison after injection.");

  await checkEviction(page, trace);
}

const browserVersion = await withProfile("profile", extension, site, checkShop);
await withProfile("controls-profile", controlsExtension, fixture, checkControls, browserVersion);
