// Run in the installed popup tab. Yield each key to the native browser
// driver so that focus, keyboard activation and Escape use real input.
async function* pageSummary(width) {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const visible = el => el?.getClientRects().length;
  const check = (ok, label) => { if (!ok) throw Error("Stage 21: " + label); };
  async function until(predicate, label) {
    const end = performance.now() + 8000;
    do {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    } while (performance.now() < end);
    check(false, label);
  }
  function press(selector, key, shot) {
    check(!visible($("#error")), "popup error");
    check(visible($(selector)) && !$(selector).disabled, "missing control " + selector);
    check(innerWidth === width && all("html,body,main,#content,#pageSummary,#summaryRows,#openSummary,#content button")
      .filter(visible).every(el => el.scrollWidth <= el.clientWidth + 1), "horizontal overflow");
    check(!/fixture-private|pixel\.png|trace-example|data:image|(?:localhost|127\.0\.0\.1):\d+/i
      .test(document.body.outerHTML + location.href), "private fixture data in popup");
    return {selector, key, shot};
  }
  const focused = selector => until(() => visible($(selector)) && document.activeElement === $(selector),
    "lost focus on " + selector);
  const activity = () => all("#activity button[data-id]");
  const imageActivity = () => activity().filter(el => el.dataset.host === "127.0.0.1");
  const destination = '#summaryDestinations button[data-host="127.0.0.1"]';
  const rows = "#summaryRows button[data-id]";
  const ids = buttons => buttons.map(el => el.dataset.id);
  // Page reports are batched. Their IDs can fall either side of an image.
  await until(() => imageActivity().length >= 2 && activity().some(el => /canvas read/i.test(el.innerText)) &&
    activity().some(el => el.dataset.host === "localhost" && !/canvas read/i.test(el.innerText)), "missing page, two images or drawing");
  const images = imageActivity();
  const drawings = activity().filter(el => /canvas read/i.test(el.innerText));
  check(images.length === 2 && drawings.length === 1 &&
    activity().some(el => el.dataset.host === "localhost" && !drawings.includes(el)), "wrong fixture activity");
  const open = "#openSummary";
  check(visible($(open)) && /page summary/i.test($(open).innerText), "missing Page summary");
  check(/\b3 requests\b/i.test($(open).innerText) && /\b2 destinations\b/i.test($(open).innerText),
    "wrong request or destination total");
  yield press(open, "Enter", "shield");
  await until(() => visible($("#content #pageSummary")), "missing summary");
  const hosts = all("#summaryDestinations button[data-host]").filter(visible);
  check(hosts.map(el => el.dataset.host).sort().join() === "127.0.0.1,localhost" &&
    hosts.every(el => el.innerText.includes(el.dataset.host)), "wrong exact destinations");
  check(/\b2 requests\b/i.test($(destination).innerText) &&
    /\b1 request\b/i.test($('#summaryDestinations button[data-host="localhost"]').innerText),
    "wrong per-destination counts");
  const canvas = $("#summaryCanvas");
  check(visible(canvas) && /\b1 report\b/i.test(canvas.innerText) && /\b1 call\b/i.test(canvas.innerText),
    "wrong drawing report or call count");
  yield press("#back", "Tab", "page-summary");
  await focused("#summaryCanvas");

  const updated = () => visible($("#summaryUpdate")) && /new activity/i.test($("#summaryUpdate").innerText);
  for (const [kind, source, originals] of [
    ["request", destination, images],
    ["canvas", "#summaryCanvas", drawings]
  ]) {
    const image = kind === "request";
    yield press(source, "Space");
    await until(() => visible($(rows)), "missing " + kind + " rows");
    const listed = all(rows).filter(visible);
    check(ids(listed).join() === ids(originals).join(), "wrong " + kind + " activity IDs");
    check(listed.every(el => el.innerText.includes("Activity " + el.dataset.id)), "missing displayed activity ID");
    // Choose the second image to catch a link that always opens the first.
    const id = listed.at(-1).dataset.id;
    const selected = rows + '[data-id="' + id + '"]';
    yield press(selected, "Enter", kind + "-rows");
    await until(() => visible($("#content dl")), "missing original " + kind + " detail");
    const detail = $("#content").innerText;
    if (image) {
      check($("#content .insight-details dd")?.innerText === id && detail.includes("127.0.0.1") &&
        detail.includes("GET image"), "opened the wrong image request");
      if (width === 320) yield {fixture:"images", count:1};
    } else {
      check(detail.includes("toDataURL") && detail.includes("localhost") && /no pixels/i.test(detail),
        "missing drawing source or limits");
    }
    const back = image ? "Escape" : "Enter";
    yield press("#back", back, kind + "-detail");
    await focused(selected);
    if (width === 320) {
      await until(updated, "missing new activity notice on return to original rows");
      check(ids(all(rows).filter(visible)).join() === ids(originals).join(), "changed rows in open summary");
    }
    yield press(image ? selected : "#back", back);
    await focused(source);
    if (width === 320) check(updated(), "lost new activity notice on return to summary");
  }
  yield press("#back", "Escape");
  await focused(open);
  check(!visible($("#sub")) && activity().length === (width === 320 ? 5 : 4), "failed to restore the shield");
  check(!performance.getEntriesByType("resource").some(r => /^https?:/.test(r.name)), "popup contacted a site");
  if (width !== 320) return;

  // Cross the 20-row boundary, then leave the evidence open while navigating
  // to a different document on the same host. Old activity must disappear.
  yield {fixture:"images", count:18};
  await until(() => imageActivity().length === 21, "late image requests");
  const expected = ids(imageActivity());
  yield press(open, "Enter");
  await until(() => visible($(destination)), "missing destination after append");
  yield press(destination, "Enter");
  await until(() => visible($(rows)), "missing paged rows");
  const firstPage = () => ids(all(rows).filter(visible)).join() === expected.slice(0, 20).join();
  check(firstPage(), "wrong first page of image requests");
  yield press("#summaryNext", "Enter");
  await focused(rows + '[data-id="' + expected[20] + '"]');
  check(all(rows).filter(visible).length === 1, "wrong last page of image requests");
  yield press("#summaryPrevious", "Enter");
  await focused(rows + '[data-id="' + expected[0] + '"]');
  check(firstPage(), "lost original image requests on Previous");
  yield {fixture:"navigate"};
  await until(() => !$("#pageSummary, #summaryRows") && visible($("#content [role=status]")) &&
    !$("#content").innerText.includes("127.0.0.1"), "stale summary after same-host navigation");
  // Check the moment the shield becomes visible, not just its settled state.
  // A later refresh could conceal a brief return to the old document.
  let stale = false;
  const observer = new MutationObserver(() => {
    if (visible($("#home")) && imageActivity().length) stale = true;
  });
  observer.observe($("#home"), {attributes:true, attributeFilter:["hidden"]});
  yield press("#back", "Enter");
  await focused(open);
  observer.disconnect();
  check(!stale && !imageActivity().length, "previous document's images returned on Back");
  await until(() => !$(open).disabled && activity().some(el => /canvas read/i.test(el.innerText)),
    "new document not ready");
  yield press(open, "Enter");
  await until(() => visible($("#pageSummary")) && visible($("#summaryCanvas")), "new page summary");
  yield {fixture:"close"};
  const closed = () => /\bclosed\b/i.test(document.body.innerText) &&
    !/localhost|127\.0\.0\.1/.test(document.body.innerText) && !visible($("#pageSummary")) && !visible($(open));
  await until(closed, "closed-tab notice missing or stale summary still visible");
  if (visible($("#back")) && !$("#back").disabled) {
    yield {selector:"#back", key:"Enter"};
  }
  yield {selector:"body", key:"Escape"};
  check(closed() && !activity().length, "closed tab restored stale activity on Back or Escape");
}
