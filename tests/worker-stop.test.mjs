import assert from "node:assert/strict";
import test from "node:test";
import {stopWorker} from "./chromium-worker.mjs";

function driver(onStop) {
  let listener, detached = false;
  const url = "chrome-extension://example/popup.html";
  const update = (runningStatus, versionId = "7") => listener({versions:[
    {scriptURL:"chrome-extension://example/background.js", versionId, runningStatus}
  ]});
  const ctx = {newCDPSession:async () => ({
    on:(_,fn) => { listener = fn; },
    detach:async () => { detached = true; },
    async send(name, params) {
      if (name === "ServiceWorker.enable") return update("running");
      assert.equal(name, "ServiceWorker.stopWorker");
      assert.equal(params.versionId, "7");
      onStop(update);
    }
  })};
  const run = () => stopWorker(ctx, {url:() => url}, {quiet:true});
  return {run, detached:() => detached};
}

test("worker stop observes termination even if the same version restarts within a poll", async () => {
  const {run, detached} = driver(update => {
    update("stopping");
    update("stopped");
    update("starting");
    update("running");
  });
  await run();
  assert(detached());
});

test("a different worker version stopping cannot satisfy the requested termination", async () => {
  let complete = false;
  const {run, detached} = driver(update => {
    update("stopped", "8");
    setTimeout(() => { complete = true; update("stopped"); },60);
  });
  await run();
  assert(complete);
  assert(detached());
});
