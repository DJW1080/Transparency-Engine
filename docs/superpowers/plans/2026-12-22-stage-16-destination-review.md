# Stage 16 · Destination review implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Mark checkboxes only after verification.

**Local build** — [Candidate checks and remaining Windows and participant work](../../stage-16-validation.md). The saved and live changes were committed in parallel, with shared test exercises in `tests/stage13-fixture.js` and `tests/tab-protections.js`. The checkboxes record the verified outcomes.

**Goal** — Compare one destination across two saves, help people interpret what the browser saw and let them review the live controls for one tab.

**Architecture** — Add a temporary view over the signed comparison and history readers. Share the row explanations across Inspect and the shield. The shield reads live state from each browser's own background implementation. Nothing from the saved comparison selects a live rule.

**Tech stack** — Manifest V3, native JavaScript, IndexedDB, Node 22 tests, Python, Marionette, Playwright and the existing Windows runner.

**Spec** — [Design, worked example and decisions](../specs/2026-12-22-stage-16-destination-review-design.md) · [Hands-on checks and pilot](../../stage-16-pilot.md) · [0.15.0 baseline](../../stage-15-validation.md)

## Global constraints

- Proposed unsigned 0.16.0, Firefox 140+, Chrome and Edge 145+. The Firefox 140 limitation applies only to live comparisons. Use [the desktop test setup](../../chrome.md#build-and-test).
- Preserve v1, 2,000,000 bytes, 200 events per receipt, 30 saves, 1, 7 or 30 day expiry and pages of 20 groups or references.
- No new permissions, dependencies, persistence, network visits or payload capture. Keep review data out of URLs, logs, imports, standalone views, print and export. Retain existing MIT notices and package inventories.
- Work in three increments. Tasks 1–2 deliver comparison, task 3 delivers explanations, tasks 4–5 deliver live review. Verify each independently. Task 6 qualifies the combined build. Task 7 checks how people use it.
- Use `python3 -B tools/package.py`, `python3 -B tools/package.py --chrome` and `python3 -B tools/package.py --edge` in that order whenever a task calls for a rebuild. Preserve the three 0.15.0 archives. Keep packaged tests on actual Firefox, Chrome for Testing and Microsoft Edge.

## Review focus

1. A verified zero, an altered receipt and a different hostname must produce three different results (task 1).
2. Same number of completions can hide changed HTTP statuses or different stage signals (tasks 1–3).
3. Editing an unrelated save or closing during a read must invalidate pending row access (task 2).
4. An old button must never remove a replacement for the same scope, even after restart (task 4).
5. An allowance alone and unreadable rule state must remain distinguishable from an empty tab on all three browsers (task 5).

---

### Task 1: Select and compare verified saves

**Files** — Change `extension/destination-history.js` and `extension/history.js`. Reuse `extension/compare.js` unchanged. Test in `tests/stage13-destination.test.mjs` and `tests/history.test.mjs`.

**Interfaces** — `DestinationHistory.choices(host, site, rows)` returns a promise of choices shaped as `{id, checkpoint, issued, expires, partial, rows}`. Here `rows` contains all original matching positions. `DestinationHistory.projectPair(host, aId, bId, comparison)` consumes the resolved result of `ReceiptComparison.compare(a, b)` and returns `{site, host, warnings, groups}`. Each group is `{method, type, kind, a, b}`. Each side is `{id, total, outcomes, observations}`. Key outcomes by `RequestInspector.outcome(entry)`, observations by Stage 15 keys. Each bucket holds only `{id, row}` references.

- [x] Extend the existing five-save test with the assertions below. Add `pair preserves status and independently compares stage signals`. Require 200 vs 404 to be `changed`, reordered identical outcomes to be `same`, and an added response signal alone to keep `same` with different response counts. Test redirect cache true vs false, false vs absent and a cached failure. Keep every split linked to its own original positions.

```js
const choices = await DestinationHistory.choices(r.host, "shop.test", fiveSaves)
assert.deepEqual(choices.map(c => [c.id, c.rows]), [[13, []], [12, [3]], [9, [2, 4]]])
const pairResult = await ReceiptComparison.compare(fiveSaves[1].receipt, fiveSaves[2].receipt)
const view = DestinationHistory.projectPair(r.host, 9, 12, pairResult)
assert.equal(view.groups.length, 1)
const [group] = view.groups
assert.deepEqual([group.kind, group.a.total, group.b.total], ["changed", 2, 1])
assert.deepEqual(group.a.observations.noStage, [{id:9, row:2}, {id:9, row:4}])
assert.doesNotMatch(JSON.stringify(view), /sub\.media|static\.test|snapshot|signature|initiator/i)
```

- [x] In `history.test.mjs` add `only eligible saves from the original search can form a pair`. Accept 12 vs 13 and the reverse as `onlyA` and `onlyB`. Reject a copied search result, changed host, another site, identical checkpoint, two zeroes, altered signature, expiry and bypass of newest verified duplicate selection.
- [x] Run `node --test tests/stage13-destination.test.mjs tests/history.test.mjs`. Expect missing pair APIs.
- [x] Implement `choices` with one existing verified `scan` over unexpired detached rows. Reuse `matchingRows` and newest verified checkpoint selection. Implement `projectPair` by filtering comparison groups to the exact host, then counting each row once in outcomes and once per applicable `inBucket` observation. Preserve the supplied kind, group order, pair warnings and signed row positions.
- [x] Expose `SnapshotHistory.destinationChoices(result, site, {signal} = {})` and `SnapshotHistory.compareDestination(result, site, aId, bId, {signal} = {})` returning promises of choices and projected pair respectively. Bind original host and eligible site names privately to the exact search object. Reject unsupported inputs. Obtain one detached set per operation, compare `references` with `searches`, map non-JSON records to unavailable, recompute eligibility and check selected checkpoints and positions. Compare both original records before projection. Check `sameSet` against `readSet()` again and honour aborts before returning. Do not return receipt bodies.
- [x] Repeat the focused tests plus `node --test tests/stage9-compare.test.mjs tests/stage10-visits.test.mjs`. Expect all passing, including earlier whole-site and repeat comparisons.
- [x] Commit the shared saved comparison and its tests.

### Task 2: Open a difference and follow it back

**Files** — Change `extension/destination-history-view.js`, `extension/inspector.css`, `extension/manifest.json`, `chrome/manifest.json` and `tests/stage13-fixture.js`, `tests/stage13.py`, `tests/stage13.mjs`.

**Interfaces** — Use task 1's two SnapshotHistory methods with the original result. Extend the local `select(site, match, button, selection)` with optional `selection.side` (a or b), `selection.id` and `selection.outcomeLabel`. Retain `row`, `method`, `type`, `section` and `key`. Keep `SnapshotHistory.readMatch(id, checkpoint, host, match.rows, {result, signal})` unchanged.

For a total, merge that side's outcome references in original row order. Each link carries its own outcome label. Validate totals and status links with `RequestInspector.outcome(entry)` and the outcome category, and observation links with `DestinationHistory.inBucket`. Preserve the original Stage 15 path for selections without a side.

- [x] Add `stage13.compareSaves()` to both packaged paths using `seed(browser)` before destructive tests. Exercise both entry routes. Require 9 vs 12 to show partial coverage, overlap, 4 of 5 checked and exactly rows 2 and 4 versus 3. Check that 13 has a zero label without a link, 14 is unavailable, 7 is excluded and `other.test` has too few saves. Test switching sides while a prior result is pending.
- [x] Run `python3 -B tests/stage13.py --browser all` against 0.15.0. Record the missing comparison failure on each target, using individual selectors if the first failure stops the run.
- [x] Add **Compare two saves** per page outside `.destinationMatch`. Use two empty labelled selectors and an explicit Compare button. Show why a comparison is unavailable. Render pair and whole-search limits separately. Summarise the observed difference in one sentence per group and flag observation changes independently of outcome changes. Give each positive group total, status and observation a list of references. Provide headings, a single status region, stacked narrow layout, keyboard paging and a return to the exact initiating control. Clear dependent state when a selection changes.
- [x] Reuse `current()`, expiry scheduling and the existing row detail. Always pass the full original match into `readMatch`. Check side, ID, page, exact destination, method, type, position, category and applicable outcome label against the verified row. Abort outdated work on Back, selection change or close. Withdraw on expiry, silent change to a nonmatch, concurrent deletion, failed read or mismatched selection. Keep filtered details free of links.
- [x] Add tests for focus after page 2 of 21 groups and 21 references, long names, 30 × 200 rows, storage edits during verification, two Inspectors and a fresh launch. Confirm zero additional HTTP requests, absence from URLs, print and exports, and no entry from imports or standalone. Record first render and full scan timings separately.
- [x] Set both manifest versions to 0.16.0. Rebuild and repeat the packaged checks. Require every Stage 13 and 15 assertion plus the new pair assertions on all three browsers. Commit the view, versions and tests.

### Task 3: Explain a row in plain language

**Files** — Change `extension/evidence.js`, `extension/destination-history-view.js` and `extension/popup-insights.js`. Reuse `extension/identify.js`. Test in `tests/stage7-evidence.test.mjs`, `tests/stage13-fixture.js`, `tests/stage13.py`, `tests/stage13.mjs`, `tests/firefox.py` and `tests/chrome.mjs`.

**Interface** — Add `RequestEvidence.explain(event)` for one request. Return plain text `{observed, possible, unknown, next}`. Consume `RequestInspector.describe(event)`, `RequestInspector.outcome(event)`, `stages(event)` and `delivery(event)`. Keep host associations and dated sources under their existing labels. Use existing Firefox decision text for a local cancellation.

- [x] Add `failed after response is still uncertain`. Assert that a failed POST with both flags mentions preparation, response and possible prior transmission. Assert that a cached redirect supplies one outcome, an unconfirmed final state stays unknown even with a cache observation, a 404 completion explains an HTTP error, and missing stages imply no certainty. Test a script loader and a recorded event separately.
- [x] Run `node --test tests/stage7-evidence.test.mjs tests/identify.test.mjs`. Expect the missing helper to fail.
- [x] Render the four answers from the [worked example](../specs/2026-12-22-stage-16-destination-review-design.md#2-explain-the-evidence) in installed filtered detail. Reuse the same facts in live detail and its asynchronous updates. Preserve original table focus, supporting source labels and existing block consent. Use text nodes. Keep history read-only.
- [x] Separate `stage13.seedMixed(browser)` from `mixed(browser)` for a disposable facilitator profile. Test the failed POST on `first.test` row 2 and the cached 307 on row 1 from the original fixture. Test both sides of a new same-page pair with different statuses and changed stage flags. Add shield assertions to both live drivers. Emit `Verified Stage 16 <browser> saved comparison and explanations` from `tests/stage13.py` only after the combined saved checks succeed.
- [x] Repeat the Node command, rebuild and run `python3 -B tests/stage13.py --browser all` plus the three live commands in task 5. Require all three browser labels and no lost warnings or focus.
- [x] Commit the shared wording and packaged checks.

### Task 4: Guard removal and revocation against stale controls

**Files** — Change `extension/background.js`, `chrome/background.js`, `extension/popup-insights.js`, `extension/popup.js` and `chrome/popup.js`. Test in `tests/consent.test.mjs`, `tests/chrome-worker.test.mjs`, `tests/engine.test.mjs`, `tests/chrome.test.mjs`, `tests/stage11-protection.test.mjs` and `tests/chrome.mjs`.

**Interface** — Add a transient opaque `controlRevision` to the popup's state response. Send the displayed `{tabId, site, pageId, controlRevision}` plus the unmodified `block` for `removeBlock` or `grant` for `revoke`. Use an explicit absent-page value consistently. The revision binds the tab and observed state even when page identity is unavailable. Preserve the existing block and grant shapes. Keep guided `undoBlock` on its own token.

- [x] Add `a stale removal cannot affect a replacement` in each background harness. Capture an original edit, remove and re-add the same pattern, submit the old edit and assert rejection with the replacement intact. Repeat for a replaced grant with identical scope, missing revision, wrong tab, page change, expiry, Firefox consumption, background restart and two concurrent popups. Check a valid current edit still works.
- [x] Add `navigation after submission refreshes the view without replay`. Hold the storage or rule write open, navigate, resolve it and expect one write and a fresh read. Reject writes before submission if the displayed page has already changed. Test failure, tab closure and preservation of unrelated rules.
- [x] Run `node --test tests/consent.test.mjs tests/chrome-worker.test.mjs tests/engine.test.mjs tests/chrome.test.mjs tests/stage11-protection.test.mjs`. Confirm a stale edit is accepted by the previous implementation.
- [x] Keep a stable transient revision per tab until a relevant page, permission or control change. Invalidate on grant creation, replacement, consumption, expiration or removal, block edit, mode change, Clear, navigation, tab close and restart. Do not invalidate on unrelated activity. Read Firefox page, blocks and allowance together after asynchronous checks. Validate immediately inside the `editing` guard before `saveBlocks` writes, or just before clearing the in-memory grant. Keep protection during a pending write. Signal grant-only changes to open views without persisting a grant.
- [x] On Chromium validate inside the serialised command queue after refreshing installed rules and current page, immediately before `editRules`. Remove only the exact still-current rule. Confirm browser readback. Never retry an uncertain write. Preserve `Policy.endCheck` and existing Undo behaviour.
- [x] Update callers including Home revoke and direct test commands to use the state shown when the action was offered. Never fetch a new revision to authorise a stale click. Update the Chromium test that previously accepted a bare revoke after the grant was already removed. Require rejection and verify the block is intact.
- [x] Repeat the Node command. Require old, missing and cross-tab edits to fail, and current edits to pass. Verify revision data stays out of receipts, normal session records and URLs. Rebuild and run the task 5 live commands to check existing consent and undo.
- [x] Commit both command guards and callers. The shared popup and browser backgrounds have separate commits.

### Task 5: Show both controls in the shield

**Files** — Change `extension/popup-insights.js` and both browsers' popup files, `extension/popup.html`, `extension/popup.css`, `extension/popup.js`, `chrome/popup.html`, `chrome/popup.css` and `chrome/popup.js`. Test in `tests/fixture.py`, `tests/firefox.py`, `tests/chrome.mjs` and `tests/stage11-protection.test.mjs`.

**Interface** — Extend `PopupInsights.tabControls(...)` with `refreshProtections()` that refreshes only a still-open review. Keep `#tabBlocks` as the **Tab protections** entry and existing Manage links. Keep `#removeBlock-N`, Home `#revoke` and `#undoBlock` distinct. Use `#revokeAllowance` inside the review. Both removal actions consume task 4's exact displayed state.

- [x] Add a user-triggered test-only button on localhost that sends one empty POST with `mode: "no-cors"` to the fixture's existing `127.0.0.1` host, same port, `/pixel.png`. No submission at page load. Use the POST row to create a tab block, switch to Strict, then use the failed or cancelled GET image row to create an allowance. Adjust `waitGrant` to count installed grants separately from blocks.
- [x] Add `check_tab_protections` in Firefox and `checkTabProtections` in the Chromium driver. Require an always reachable review with neither control, either alone, both together and unavailable reads. Check the block remains after revoke and the allowance after removing an unrelated block. Verify the second tab is unchanged. The first packaged checks used 0.15.0 and failed at the missing live explanation. Recheck the complete exercise on 0.16.0.

```sh
python3 -B tests/firefox.py --addon output/transparency-engine-0.16.0-firefox.zip --rounds 1
node tests/chrome.mjs --rounds 1
node tests/chrome.mjs --edge --rounds 1
```

- [x] Display current page, mode, scope, exact destination, method, resource type, remaining lifetime and action. Distinguish other sites in this tab, unknown scope and access gaps. Preserve Firefox's exact page scope and Chromium's subdomain behaviour. Keep independent persistent site rules and match reports separate. Show **Could not check** and refresh for unreadable sections. Disable only unverified edits.
- [x] Refresh on entry, focus, relevant storage or tab changes, Firefox grant invalidation and expiry. Ignore late responses after Back or a new read. Update the Firefox countdown without reading every tick aloud. Keep focus on the same control or nearest section heading after updates. Show confirmed changes and conflicts in place.
- [x] Rebuild and repeat the three commands plus `python3 -B tests/stage14.py --browser all`. Check Firefox use and 60-second expiry, Chromium repeated GETs and worker restart, Clear, mode change, navigation, revoked access, storage failures, keyboard access, long names and matching block priority. Keep the existing guided comparison and server counts intact. Add the installed version banner to the Firefox live driver and verify the runtime version in both Chromium targets. Emit `Verified Stage 16 <browser> tab protections` once after the combined live assertions.
- [x] Commit the shared review and its test-only exercise.

### Task 6: Qualify the three candidates

**Files** — Update `tests/candidate.py`, `tests/test_windows.py` and `tools/windows.py`. Move `.github/workflows/stage-15-windows.yml` to `.github/workflows/stage-16-windows.yml`. Use `tools/package.py` unchanged. Prepare `output/transparency-engine-0.16.0-{firefox,chrome,edge}.zip`. Update `README.md`, `docs/privacy.md` and `docs/receipts.md`. Add `docs/stage-16.md` and `docs/stage-16-validation.md` during implementation.

**Interface** — `verify_stage16(browser, track, search, live)` in the Windows runner must require exactly one matching task 3 marker in the saved run and one matching task 5 marker in the main live run, with a verified 0.16.0 installed banner in each. Use the same safe output filtering as existing checks.

- [x] Add Python tests for missing, duplicate, swapped or wrong-browser results, incorrect pinned browser, old candidate, extra text and disclosure in runner output. Run `python3 -B -m unittest discover -s tests -p 'test_*.py'`. Expect the new verifier to be absent.
- [x] Update version and reference checks to compare 0.16.0 against 0.15.0. Keep older result checks mandatory. Scope the read-only workflow and runner guard to `codex/stage-16` and both ZIP versions. Run the Python checks again and require every valid and rejected example to pass.
- [x] Rebuild twice independently. Check byte equality, SHA-256, MIT, inventories of 46, 53 and 53 files respectively, unchanged manifest fields except version and rejection of altered archives. Run every [Stage 15 reproduction command](../../stage-15-validation.md#reproduction) using 0.16.0 as the candidate. Include lint, Node, Python, observer, receiver, restart, restore, guided tests and timing recovery. Record first failures, retries and inconclusive findings separately.
- [x] Exercise Linux Firefox 140, 153 and 162, Chrome for Testing 145, 151 and 159 and Edge 145 and 159. Record actual versions and add current versions if different. Check the existing one-image versus two-image [localhost exercise](../../stage-9.md#desktop-installs) through the new destination route. Commit reproducible candidate packages and local results.
- [ ] On a separately requested GitHub run, verify Windows Server 2025 across eight jobs. Use Firefox 140, 153 and current, Chrome 145 and current, Edge 145, current and pinned 159.0.4402.55. Replay the Chrome 159.0.8154.112 observer separately if current changes. Report repeated builds honestly. Require 404 protection cycles, 192 observer cases and 168 receiver checks from the eight successful jobs, counted once.
- [x] Preserve the Chrome 145 baseline warning, 1 ms future-start rejection, observer rejection and Firefox 140 live limitations. Keep the Edge 159 timing and Chrome observer investigations open until explained.
- [ ] Compare candidate hashes in each hosted job and record the Windows results. Leave publishing, signing and store submission for separate decisions.

### Task 7: Test understanding with people

**Files** — Use `docs/stage-16-pilot.md`, `tests/stage13-fixture.js` and `tests/fixture.py`. Record only aggregate outcomes in `docs/stage-16-validation.md`.

**Inputs and decision** — One verified candidate per browser, real Windows 11 toolbar checks and the [seven participant prompts](../../stage-16-pilot.md#participant-prompts). An automated pass cannot satisfy this step.

- [x] Rehearse the five-save, mixed and live examples in disposable profiles. Confirm that the answer key predicts the displayed evidence and that an expired Firefox grant can be reset. Fix and repeat a broken setup before counting a participant attempt.
- [x] Run automated keyboard, 320 CSS pixel, 200% zoom, deletion, expiry and stale-edit checks. Record browser-specific coverage and outstanding checks.
- [ ] Check the real toolbar, keyboard, screen reader, 320 CSS pixels, 200% zoom, print, deletion, expiry and stale edits on all three browsers. Record any missing hardware or outstanding checks explicitly.
- [ ] After separate recruitment arrangements, run the voluntary exercise with 5–8 Australian adults. Cover all three browsers. Require at least five attempts and 80% unaided per task. Record skips separately. Stop and revise on any dangerous misunderstanding or unintended change. Repeat affected tasks with fresh participants and keep the first results visible.
- [ ] After the pilot, record only aggregate totals and outstanding limits. Make a recommendation about broader use based on the [pilot decision](../../stage-16-pilot.md#decision-after-the-pilot).
