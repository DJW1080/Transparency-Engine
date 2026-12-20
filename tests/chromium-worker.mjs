import { setTimeout as delay } from "node:timers/promises";

export async function until(fn, description) {
  const end = Date.now() + 10000;
  do {
    const value = await fn();
    if (value) return value;
    await delay(30);
  } while (Date.now() < end);
  throw new Error("Timed out waiting for " + description);
}

export async function stopWorker(ctx, popup, {quiet = false} = {}) {
  if (!quiet) console.log("Testing extension worker shutdown");
  // An attached debugger can prevent idle shutdown. Stop the isolated
  // extension worker explicitly before the next action.
  const session = await ctx.newCDPSession(popup);
  const scope = new URL(popup.url()).host;
  // Storage notifications can wake the worker before the next poll. Record
  // the actual stopped event for the requested version, even on rapid restart.
  let version, requested, stopped = false;
  session.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
    for (const item of versions) {
      if (new URL(item.scriptURL).host !== scope) continue;
      if (requested !== undefined && item.versionId !== requested) continue;
      version = item;
      if (requested !== undefined && item.runningStatus === "stopped") stopped = true;
    }
  });
  try {
    await session.send("ServiceWorker.enable");
    await until(() => version?.runningStatus === "running", "extension worker");
    requested = version.versionId;
    await session.send("ServiceWorker.stopWorker", { versionId: requested });
    await until(() => stopped, "worker termination");
    if (!quiet && version.runningStatus !== "stopped") console.log("Verified worker termination followed by immediate restart.");
  } finally {
    await session.detach();
  }
}
