import assert from "node:assert/strict";

// Use the same event sequences for the blocking Firefox listener and both
// Chromium worker builds. No live page, clock delay or network is required.
export async function exerciseNavigation(t, setup) {
  t.mock.timers.enable({apis:["setTimeout"]});
  const tick = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  for (const outcome of [204, 205, "error", "download", "replaced"]) {
    const {state, saved, main, webRequest, signal, before} = setup();
    const start = Date.now() - 300;
    await before(main);
    await signal({type:"page"});
    await signal({type:"interaction", kind:"click", started:start});
    const post = {...main, type:"xmlhttprequest", method:"POST", frameId:0,
      url:"https://other.test/save", documentId:"first", requestId:"post", timeStamp:start+1};
    await before(post);
    await state();
    await tick(100);
    const original = await state();
    assert.equal(original.investigation.status, "pending");
    const nav = {...main, url:main.url + "another", requestId:"nav"};
    await before(nav);
    webRequest.onCompleted.fire({...post, statusCode:200});
    await signal({type:"interaction", kind:"submit", started:Date.now()}, "stale");
    await state();
    await tick(100);
    await tick(2500);
    assert.equal(saved.length, 0, "provisional navigation must pause the save");
    assert.deepEqual((await state()).interactions, original.interactions);
    if (outcome === "error") webRequest.onErrorOccurred.fire({...nav, error:"NS_BINDING_ABORTED"});
    else webRequest.onCompleted.fire({...nav, statusCode:typeof outcome === "number" ? outcome : 200});
    if (outcome === "replaced") {
      await signal({type:"page"}, "second");
      await signal({type:"interaction", kind:"click", started:Date.now()}, "first");
    } else {
      await state();
      await tick(500);
      await tick(100);
      assert.equal((await state()).investigation.status, "pending", "resume even before the next click");
      await signal({type:"interaction", kind:"click", started:Date.now()});
      await before({...post, requestId:"second-post", timeStamp:Date.now()});
    }
    const after = await state();
    await tick(100);
    await tick(2100);
    if (outcome === "replaced") {
      assert.notEqual(after.pageId, original.pageId);
      assert.equal(after.interactions.length, 0);
      assert.equal(after.events.length, 1);
      assert.equal(saved.length, 0);
    } else {
      assert.equal(after.pageId, original.pageId);
      assert.equal(after.interactions.length, 2);
      assert.equal(after.events.length, original.events.length + 1);
      assert.equal((await state()).investigation.status, "saved", String(outcome));
      assert.equal(saved.length, 1);
      assert.equal(saved[0].pageId, original.pageId);
      assert.deepEqual(saved[0].snapshot.interactions, structuredClone(after.interactions));
    }
  }
}
