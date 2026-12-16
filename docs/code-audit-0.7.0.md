# Transparency Engine code audit

**17 December 2026 · Firefox, Chrome and Microsoft Edge · Local Stage 7 build 0.7.0**

> This report describes the original 0.7.0 packages. See the [0.7.1 repairs and retest](stage-7-retest.md) for the current local build. Source line references reflect the audited revision.

**Recommendation — hold publication.** A configured Firefox tab block stopped working after certain navigation events. A local server received the request while the block remained installed. Both cases also reproduced with the repository’s 0.6.0 Firefox ZIP. Prioritise the Firefox correction for the existing pilot. All three browsers also have recording and receipt problems.

The review found **5 high, 6 medium and 1 low priority issues**. High priority means a core protection or evidence workflow can fail. Medium covers misleading state, incomplete cleanup and release checks. Low covers a maintenance defect. These are engineering priorities. The tests establish behaviour under specific conditions and do not measure frequency among users.

## What the tests established

| Check | Result | What it covers |
| --- | --- | --- |
| Node tests | 112 passed, 0 skipped | Engines, directory, redaction, signatures, storage, opt-ins, rule generation and packaging |
| Desktop browser tests | 100 permission cycles per browser, 300 total | Firefox 162.0.1, Chrome for Testing 151.0.7922.34 and Edge 159.0.4402.55 on Linux |
| Separate Flow Lab comparison | **Failed in all three** | The repository’s observer and assertion disagree about an internal field. See finding 10. |
| Additional local checks | **Reproduced failures** | Page restoration, HTTP 204, clearing, interrupted previews, streaming responses and unusual hostnames |
| Simulated API failures | **Reproduced failures** | Firefox startup, storage writes and permission changes. See findings 2–4 and 6. |
| Mozilla web-ext 10.10.0 | 0 errors, warnings or notices | Firefox source validation |
| Package verification | All three ZIPs reproduced byte for byte | Manifest differences from 0.6.0 limited to version. Standard policy and Chromium rule files unchanged. |
| Accessibility sample | 28 view and width combinations, no flagged violations or page width overflow | axe-core 4.14.1 on seven Chrome and Edge views at 360 and 1,100 pixels. Selected WCAG 2.0 and 2.1 A/AA and best-practice rules. |

The local server counted **0, 1, 0** Firefox arrivals before, during and after each one-use grant. Chrome and Edge counted **0, 2, 0** for a tab allowance followed by revocation. These ordinary cycles held navigation and storage stable. The extra tests varied those conditions.

## High priority

### 1. The page used for protection can differ from the page on screen

**Confirmed in browsers.** Firefox lost enforcement of a tab block. All three browsers assigned activity to the wrong site after a navigation that left the current document in place. The Chromium tests established a recording problem. Chromium’s independent rule engine was outside this particular failure.

- In Firefox, block an image from a second loopback host and verify the receiver stays at one initial hit. Navigate away, go Back to the cached page, then repeat the image request before opening the shield. The receiver count rose to two. The event appeared under the site just left, with the default allow decision. Reopening the shield showed the original block and an empty timeline. A same-host restore also mixed two documents under one page ID.
- In a separate test, follow a link to a second local host returning HTTP 204. The first page stayed visible. All three browsers recorded a later request under the attempted destination with no partial-coverage flag. Opening the shield discarded those entries. Firefox again allowed the blocked image. Both Firefox cases reproduced on the 0.6.0 and 0.7.0 ZIPs.

**Cause and repair.** Both backgrounds replace the active page at request start. Firefox also misses trusted page restoration events. Track provisional navigations separately, reconcile the committed top document and handle a persisted page restore. Keep tab blocks independent, discard stale one-use grants and flag uncertain coverage. Gate releases on receiver counts, page IDs and signed attribution across Back, Forward, redirects, cancelled loads and 204 responses, including before the shield opens.

[Firefox background, lines 62–90 and 111–129](../extension/background.js#L62) · [Firefox signals, line 4](../extension/signals.js#L4) · [Chromium background, lines 179–205](../chrome/background.js#L179) · [Chromium restore handling](https://github.com/DJW1080/Transparency-Engine/blob/092ec377a7a106f53a8fd4216d242a6448570b1f/chrome/signals.js#L8). Browser references cover [page restoration](https://developer.mozilla.org/en-US/docs/Web/API/Window/pageshow_event) and [HTTP 204](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/204).

### 2. A failed Firefox session write can restore a spent allowance or cleared activity

**Simulated storage failure.** With Strict active, allow one request, persist the grant, then reject the next session write. The first request passed and the next was blocked. Reloading the background from saved session state within 60 seconds granted a second request. In a separate run, Clear left zero rows, then the reload restored two old rows. The warning disappeared on restart.

A delayed write clears the dirty set before storage confirms it. Its failure sets a warning and leaves the old page available for restoration. Keep one-use grants out of restorable snapshots or durably consume them before allowing a request. Invalidate stale copies on write failure, acknowledge Clear only after cleanup and keep a visible error if cleanup fails. Repeat both tests with storage failures and background restarts.

[Firefox background, lines 24–48 and 214–234](../extension/background.js#L24) · [Grant consumption, lines 38–48](../extension/engine.js#L38) · [Session storage lifetime](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session)

### 3. A failed Firefox settings change can still weaken protection

**Simulated storage failure.** Reject the local write for **Always allow here** while Strict blocks the selected image. The command reported failure, but the next request passed and the allowance appeared in memory. Stored settings were unchanged. Mode changes and resetting all rules use the same update order.

Build the next settings separately, serialise writes and publish the active settings only after success. Test failed additions, removals, mode changes, resets and overlapping commands. Confirm the UI, actual decisions and restarted settings agree.

[Settings storage, lines 132–135](../extension/background.js#L132) · [Mode and reset, lines 180–189](../extension/background.js#L180) · [Site rules, lines 202–213](../extension/background.js#L202)

### 4. One failed Firefox startup read stops protection decisions and the popup

**Simulated storage failure.** Reject either initial storage read. The main request, subsequent image request and two successive state commands all rejected. Even when Strict settings could be read, a failed session read prevented the listener from returning a decision. Actual traffic during a real browser storage outage was not measured.

Separate settings recovery from activity recovery. Preserve valid protection when activity is unavailable, explicitly surface degraded operation and retry failed reads. Test each failure independently, including recovery without a browser restart.

[Startup, lines 12–20](../extension/background.js#L12) · [Blocking listener, lines 70–90](../extension/background.js#L70) · [Commands, line 158](../extension/background.js#L158) · [Firefox request decisions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRequest)

### 5. One unusual hostname can make an entire signed receipt unreadable in Inspect

**Stage 7 regression.** Chrome and Edge both recorded the local test hostname `oops..test`. The signature verified. The inspector rejected all rows, including valid observations. Both capture engines reproduced the conflict in isolation. History and alias review call the same parser. A separate synthetic check found that two trailing dots could be removed in two steps, producing a company association for a name the directory would reject directly.

Use one hostname policy for capture, attribution, signed-file review and alias comparisons. Preserve the original signed file, label an unsupported row as unresolved and warn about the gap. Prevent corporate and endpoint matches on malformed names. Test legitimate rows mixed with invalid hosts, single and double trailing dots, internationalised names and IP literals. Keep signature failure and unsupported evidence distinct in the UI.

[Capture, lines 15–21](../extension/policy.js#L15) · [Company lookup, lines 50–52](../extension/identify.js#L50) · [Receipt parsing, lines 542–568](../extension/identify.js#L542) · [History validation](../extension/history.js#L46) · [Alias review](../extension/alias-store.js#L119)

## Medium priority

### 6. Firefox can forget permission gaps and alias review can hide them

**Simulated permission changes.** Removing full website access gave `fullHostAccess=false` with `partial=false`. Alias review returned no gap warning. Restoring permission on the same document gave `fullHostAccess=true` with `partial=false` and kept the temporary grant. Firefox export also omits the coverage summary shown in Chrome and Edge.

Listen for [permission removal](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/permissions/onRemoved) and restoration. Mark affected pages partial for the rest of their lifetimes and revoke temporary grants on access loss. Use one definition of coverage across the popup, export, history, inspection and alias comparison. Recheck a signed file during and after an access interruption.

[Firefox state and export, lines 170–200](../extension/background.js#L170) · [Alias gap check, line 146](../extension/alias-store.js#L146) · [Firefox export](../extension/popup.js#L295) · [Chromium permission handling](../chrome/background.js#L165)

### 7. An interrupted preview can leave full receipts in session storage

**Confirmed in all three browsers.** In each disposable profile, close three inspector tabs and three print previews immediately on creation, before the viewers load. Six full session copies remained after Clear, with no preview open and zero activity rows. This is local session retention. The test found no external transfer.

The sender writes a receipt before opening a tab. Cleanup relies on the viewer reading it or tab creation failing. Prefer a one-time handoff after the viewer signals readiness. Otherwise expire abandoned copies and remove them on closure and startup. Check successful, interrupted and failed previews. Preserve explicitly saved history.

[Inspect handoff](../extension/identify.js#L528) · [Inspector cleanup](../extension/inspector.js#L435) · [Firefox print](../extension/popup.js#L312) · [Chromium print](../chrome/popup.js#L308) · [Print cleanup](../extension/receipt-insights.js#L150)

### 8. Activity can reappear after Clear

**Confirmed in all three browsers.** Open the Clear confirmation, read a drawing once on the test page and immediately confirm. The activity count reached zero, then one `toDataURL` row appeared without another read. A new receipt can include the old activity.

The page batches signals for 180 ms. Clear resets only the background rows. Discard all pending frame batches at the clear boundary and tag reports with a timeline generation so late batches cannot enter the new timeline. Check both immediate and delayed snapshots, then confirm a genuinely new drawing still appears.

[Firefox batching](../extension/signals.js#L5) · [Chromium batching](https://github.com/DJW1080/Transparency-Engine/blob/092ec377a7a106f53a8fd4216d242a6448570b1f/chrome/signals.js#L16) · [Firefox Clear](../extension/background.js#L228) · [Chromium Clear](../chrome/background.js#L320)

### 9. An open request can omit a response that has already started

**Stage 7 regression.** In Firefox and Chrome, open a request before the local server starts a two-part response. After the first part, the background recorded both stages but the open detail still showed only **Prepared to send**. Both appeared when the body finished. Edge shares the affected logic. Long-running responses can leave the view stale indefinitely.

Resolve the latest event by ID when opening a row. Refresh open details when either stage changes, preserving keyboard focus and avoiding a repeated render loop. Add a streaming test that checks the screen while the response is still open. Mozilla documents the [response start event](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onResponseStarted).

[Shared row cache](../extension/popup-insights.js#L53) · [Firefox refresh](../extension/popup.js#L148) · [Chromium refresh](../chrome/popup.js#L161)

### 10. The separate data-flow regression suite fails on all three browsers

**Stage 7 test regression.** Each unmodified run failed at the first `unrelated` case on line 225. The test checks the keys on the internal capture object, which now includes `_pending`. In a temporary copy, adding only that key to the expected list allowed 24 cases and 21 receiver checks per browser to pass. The original tests remain unchanged. The shipped snapshot functions already strip this internal field.

Test the internal capture object and the exported snapshot separately. Keep equality checks for both and explicitly forbid correlation fields and raw values in exported evidence. Add the independent flow run to the release checklist. Only the disposable test observer requests a synthetic POST body.

[Failing assertion](../tests/flow_probe.py#L225) · [Test observer](../tests/flow/observer.js#L17) · [Internal correlation](../extension/identify.js#L353) · [Firefox snapshot](../extension/engine.js#L75) · [Chromium snapshot](../chrome/engine.js#L49)

### 11. Unrelated files can enter a Firefox package

**Reproduced in an isolated source copy.** Adding an unused `extension/sample.json` placed it in the Firefox ZIP without any manifest reference. The build selects files by suffix. A developer could accidentally distribute a local capture or scratch file. The audited 0.7.0 ZIP contained only expected files.

Use an explicit list of release files as the Chromium build does. Test the complete archive inventory with an unrelated JSON file present, then verify that the result still matches a clean build.

[Firefox packaging](../tools/package.py#L83) · [Chromium inputs](../tools/package.py#L23) · [Existing packaging test](../tests/packaging.test.mjs#L8)

## Low priority

### 12. Trace loads the same script twice

All three ZIPs contain two consecutive references to `evidence.js` in [trace.html, lines 13–14](../extension/trace.html#L13). The current script simply replaces a helper object. There was no evidence of duplicate request records from this. Remove one reference and assert exactly one of each expected script per page.

## Scope and assurance

This audit covers the local working tree on `codex/stage-7` based on `092ec37`, including uncommitted and untracked Stage 7 files. The source inventory contains 37 Firefox and shared files, 14 Chromium files, 4 tools and 25 test files. Edge is built from the Chromium sources. The three audited ZIPs contain 37, 44 and 44 entries respectively.

- **Privacy and trust.** The production review found no automatic analytics upload, remote script dependency or request-body listener. The local provider directory supplies the external links. Signed JSON verification checks the event chain and included key. Anyone comparing origin should keep an independent fingerprint or checkpoint. A signature cannot establish whether the browser observed every event or which company used information.
- **Trace and comparison.** The generated address matched the controlled query and stayed out of receipts and extension storage in the main browser tests. URL checks miss other encodings and body data. A same-document URL change can erase a comparison in Chrome and Edge through [the navigation listener](../extension/trace.js#L336). This is consistent with the conservative stop rule. Warn users before they follow a route in a single-page app.
- **Coverage limits.** Node reported 98.77% line coverage for the 11 modules it instrumented out of 28 production JavaScript files. The figure excludes UI and background paths executed through other harnesses. Tests used throwaway Linux profiles, synthetic data and local receivers. The browser runners opened popup pages in tabs. Chrome and Edge did not supply tab-wide rule counts, so the tests used server arrivals. The accessibility sample covered the popup, inspector, trace setup, live trace, print view, lab and aliases.
- **Outstanding assurance.** Windows, minimum browser versions, physical toolbar clicks, signed-store installs and upgrades, screen readers and real-site trials were outside this audit. The company reference list was reviewed for code behaviour. Independent revalidation of every corporate relationship and a formal cryptographic assessment remain outside scope.

## Recommended release sequence

1. Correct document tracking and Firefox protection state in findings 1–4. Repeat receiver checks with navigation and storage interruptions. Consider a maintenance release for 0.6.0 users.
2. Repair receipt handling and cleanup in findings 5–9. Compare visible, exported and saved evidence before and after each operation.
3. Restore the independent test in finding 10 and tighten packaging in findings 11–12. Run all checks on the same release candidate. Verify clean installations and upgrades on the supported platforms before general distribution.

## Historical 0.7.0 baseline

These commands used the original local 0.7.0 source and ZIPs, which were never released. For the published build, use the [0.7.1 reproduction steps](stage-7.md#reproduce-the-checks).

Use a disposable checkout with Node.js 22 or later, Python 3.9 or later, [Chrome testing prerequisites](chrome.md#build-and-test), Firefox, Edge and Mozilla web-ext. The audit used Node 24.24.0 and Python 3.12.3. Run the three flow commands individually so one failure does not hide the others.

```sh
node --test tests/*.test.mjs
web-ext lint --source-dir=extension
python3 tools/package.py
python3 tools/package.py --chrome
python3 tools/package.py --edge
python3 -B tests/firefox.py --addon output/transparency-engine-0.7.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
python3 -B tests/flow_probe.py --browser firefox
python3 -B tests/flow_probe.py --browser chromium
python3 -B tests/flow_probe.py --browser edge
```

| Audited build | SHA-256 |
| --- | --- |
| Firefox 0.7.0 | `5781de0b249164b3ba01000ddb589911bb0ee897ff169e6fd59b3cb9f9b0e546` |
| Chrome 0.7.0 | `89e3c7584212de2ce7da6ff384726bfc9226e119cfe9d022c894ab1fb01bca98` |
| Edge 0.7.0 | `5c8a203a4e6fc7ce50c651a714ae83ca7144d9497b84b11b98975c31973e0f09` |
