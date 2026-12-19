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
