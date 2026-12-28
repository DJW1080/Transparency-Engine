import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { until } from "./chromium-worker.mjs";

// Test only. Sample before opening an address watch or a timed action
// period. The separate loopback tab carries no test values and contributes
// no requests to the observed tab or receiver totals.
export async function checkBrowserClock(trace, url) {
  assert(/^http:\/\/localhost:\d+\/$/.test(url), "Expected local clock fixture");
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
