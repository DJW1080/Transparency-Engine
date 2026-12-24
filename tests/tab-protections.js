// Test harness for the packaged popup in an isolated browser profile.
// One blocked POST and one GET allowance share a host. Each action must
// affect only the selected control, even when another popup makes an edit.
async ({tabId, firefox, secondUrl}) => {
  const api = globalThis.browser ?? chrome;
  const $ = selector => document.querySelector(selector);
  const check = (ok, what) => { if (!ok) throw Error(what); };
  const send = async (type, args = {}) => {
    const reply = await api.runtime.sendMessage({type, tabId, ...args});
    if (firefox) return reply;
    check(reply.ok, "Could not send " + type);
    return reply.value;
  };
  const state = () => send("state");
  async function until(fn, what) {
    const limit = performance.now() + 5000;
    do {
      const result = await fn();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 25));
    } while (performance.now() < limit);
    throw Error("Missing " + what);
  }
  async function click(selector) {
    const target = await until(() => {
      const el = $(selector);
      return el && !el.disabled && el.getClientRects().length && el;
    }, selector);
    target.click();
  }
  async function inspect(blocked, allowed) {
    const text = selector => $(selector)?.innerText || "";
    await until(() => {
      const blocks = text("#tabBlockList"), grants = text("#temporaryAllowance");
      return (blocked ? /POST/.test(blocks) && blocks.includes("127.0.0.1") && $("#removeBlock-0")
        : /No tab blocks/i.test(blocks)) &&
        (allowed ? /GET/.test(grants) && grants.includes("127.0.0.1") && $("#revokeAllowance")
        : /No temporary allowance/i.test(grants));
    }, "tab protections " + [blocked, allowed]);
    const live = await state();
    check(live.blocks.length === Number(blocked) && Boolean(live.grant) === allowed, "Review differs from live rules");
    if (blocked) check(live.blocks[0].method === "POST" && live.blocks[0].type === "xmlhttprequest", "Wrong block");
    if (allowed) {
      check(live.grant.type === "image", "Wrong grant");
      if (firefox) check(/\d+ seconds? left/i.test(text("#allowanceCountdown")), "Missing expiry");
      else check(!$("#allowanceCountdown") && /repeat|multiple|every|more than once/i.test(text("#temporaryAllowance")),
        "Missing repeated allowance warning");
    }
  }

  const {events, site, pageId} = await state();
  const other = (await api.tabs.query({})).find(tab => tab.url === secondUrl);
  check(other && other.id !== tabId, "Missing second fixture tab");
  const readOther = () => send("state", {tabId:other.id, reviewProtections:true});
  const otherImage = await until(async () => {
    const page = await readOther();
    // Firefox can expose the decision before onErrorOccurred confirms
    // cancellation. Wait for the same evidence required by Engine.permit.
    const image = page.events.find(e => e.type === "image" && e.host === "127.0.0.1" &&
      (!firefox || (e.method === "GET" && e.action === "block" && e.outcome === "cancelled")));
    if (image && page.site === site) return {tabId:other.id, site, pageId:page.pageId, eventId:image.id};
  }, "second fixture image");
  await send(firefox ? "once" : "allow", otherImage);
  const before = await readOther();
  check(before.grant?.type === "image" && !before.blocks.length, "Missing second tab allowance");
  const post = events.find(e => e.method === "POST" && e.host === "127.0.0.1");
  const image = events.find(e => e.type === "image" && e.host === post?.host);
  check(site === "localhost" && post && image, "Missing controlled observations");
  await click('#activity [data-id="' + post.id + '"]');
  check($("#requestExplanation") && /unknown/i.test($("#content").innerText), "Missing live evidence limits");
  await click("#blockMatch");
  await click("#confirmBlockMatch");
  await until(async () => (await state()).blocks.length === 1, "confirmed block");
  await click("#tabBlocks");
  await inspect(true, false);
  const permit = () => send(firefox ? "once" : "allow", {site, pageId, eventId:image.id});
  await permit();
  await inspect(true, true);
  // Drop only the review read in this disposable popup. The background
  // continues to enforce both rules throughout the simulated outage.
  const runtime = api.runtime, original = runtime.sendMessage;
  try {
    runtime.sendMessage = function(message, ...rest) {
      if (message?.type === "state" && message.reviewProtections) return Promise.reject(new Error("Offline"));
      return original.call(this, message, ...rest);
    };
    await click("#refreshProtections");
    await until(() => ["#tabBlockList", "#temporaryAllowance"].every(selector =>
      $(selector)?.textContent.includes("Could not check")), "unavailable review");
    check(!$("#removeBlock-0") && !$("#revokeAllowance"), "Stale controls survived an unreadable review");
  } finally {
    runtime.sendMessage = original;
  }
  await click("#refreshProtections");
  await inspect(true, true);
  await click("#revokeAllowance");
  await inspect(true, false);
  await permit();
  await inspect(true, true);
  await click("#removeBlock-0");
  await inspect(false, true);
  await click("#revokeAllowance");
  await inspect(false, false);
  await click("#back");
  await until(() => !$("#home").hidden, "Back to home");
  await click("#tabBlocks");
  await inspect(false, false);
  await click("#back");
  await until(() => !$("#home").hidden, "closing empty review");
  const receipt = await send("receipt", {site, pageId});
  check(!/controlRevision|revokeAllowance/.test(JSON.stringify(receipt)), "Review state leaked into the receipt");
  const after = await readOther();
  check(after.controlRevision === before.controlRevision && !after.blocks.length &&
    JSON.stringify(after.grant) === JSON.stringify(before.grant), "Another tab's controls changed");
  return true;
}
