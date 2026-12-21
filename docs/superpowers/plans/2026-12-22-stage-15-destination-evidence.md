# Stage 15 destination evidence implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Mark each checkbox only after verification.

**Local build** — [Candidate checks, issues and outstanding Windows and pilot work](../../stage-15-validation.md).

**Goal** — Let a person understand the recorded outcomes for one exact destination across saved pages and verify any count against the original rows.

**Architecture** — Add a transient breakdown to the existing verified single-host search. Reuse the Inspector's saved-set validation and receipt detail view. Keep diagnostic instrumentation inside disposable test drivers and fixtures.

**Tech stack** — Manifest V3, native JavaScript, IndexedDB, Node test runner, Python, Marionette, Playwright and GitHub Actions.

**Spec** — [Stage 15 proposal and worked example](../specs/2026-12-22-stage-15-destination-evidence-design.md) · [Baseline v0.14.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.14.0)

## Global constraints

- Proposed 0.15.0 for desktop Firefox 140+, Chrome 145+ and Edge 145+. Use the existing shared scripts. Firefox 140 retains its limited live comparison.
- Keep the signed format, 1, 7 or 30 day expiry, 30 saves, 200 events per save and the 2 MB inspection limit. Keep new results out of storage, logs, printouts, exports, imported files and standalone views.
- No new permissions, dependencies, site contact, data collection or rules. Preserve the first failed run, the existing timing thresholds and every inconclusive result.

## Review focus

1. A cached redirect counts as one outcome even when several observations apply.
2. A missing stage flag must not imply the request stopped.
3. An altered nonmatching receipt invalidates a filtered result before it opens.
4. A one-millisecond future start must still invalidate a comparison.
5. A partial observer run must fail without exposing a marker or address.

### Task 1: Isolate the two Windows failures

**Files** — Change `tests/stage12.mjs`, `tests/stage12-action.test.mjs`, `tests/flow/library.js`, `tests/flow_probe.py`, `tools/windows.py` and `tests/test_windows.py`. Add `tests/test_observer.py` and move `.github/workflows/stage-14-windows.yml` to `.github/workflows/stage-15-windows.yml`. No product changes in this task.

**Interface** — In the disposable Stage 12 test, record only a fixed label for the first positive value of `Math.floor(start) - received` per period. Use `1ms`, `2-5ms`, `6-20ms`, `over20ms`. Preserve the existing success array from the observer fixture. For fixture errors return only `{failure, pass, example}` with a fixed failure name, pass 0–3 and a known test case or `setup`. Reject all unrecognised values.

- [x] Add `future start never enters a clean period` using the existing action test harness. Cover a fractional millisecond within the current tick, each bucket boundary, a previously visible result withdrawn for a 1 ms lead, and a fresh clean comparison. Separate deliberate injection from unplanned warnings.
- [x] Add observer failure tests for inline setup, rejected fetch, non-204 response, a two-pass result and a missing report. Verify the test still fails in each case. Reject injected addresses, URLs, raw timestamps, stack text and unknown labels in `report(line)`.
- [x] Run `node --test tests/stage12-action.test.mjs` and `python3 -B -m unittest discover -s tests -p 'test_*.py'`. Expect missing diagnostic classifications before implementation. Existing safety assertions must stay green.
- [x] Before starting the action check on **each** disposable Trace page, temporarily replace the global reference to the frozen `ActionCheck` object with a delegating wrapper. Wrap each new instance's `observe(id, start, received)`, call the original once with unchanged arguments and bucket only those supplied times. Test the injected signal and a clean control, then restore the reference in cleanup. Preserve the original clean-control assertion. Do not use a second clock read as a substitute.
- [x] In the fixture catch failures at the operation that failed. Validate the safe structure in `flow_probe.py` before indexing any passes or report. Keep `tests/flow/chromium.cjs` launch and worker diagnostics separate. Allow only exact safe output in the Windows runner.
- [x] Repeat both test commands. Run `python3 -B tests/stage12.py --browser edge` and `python3 -B tests/flow_probe.py --browser all` on the unchanged local baseline. Record versions, expected injection, clean results and any real failure separately. Commit the test-only diagnostics.
- [x] Prepare the read-only workflow and runner guard for `codex/stage-15`. Initially retain the 0.14.0 candidate and 0.13.0 reference, and include the new Python tests in discovery.
- [ ] On the first authorised diagnostic run, collect the Windows baseline from this test-only commit before publishing product changes. Preserve the job links even when a rerun succeeds.
- [ ] If either fault recurs, isolate a minimal failing case, distinguish fixture, driver and product causes and review the repair separately. Keep unproven causes open. Rerun affected checks and the final matrix after any repair.

### Task 2: Compute the breakdown once

**Files** — Change `extension/destination-history.js`, `tests/stage13-destination.test.mjs` and `tests/history.test.mjs`. Reuse `ReceiptComparison.inspectOne`, `SnapshotHistory.findDestination` and the original `scan` pass.

**Interface** — `DestinationHistory.find(host, rows)` retains its existing shape and adds `groups`. Each group contains `{site, method, type, outcomes, observations}`. Each outcome and observation is an array of `{id, row}` references. Use the six recorded outcome keys and `prepared`, `response`, `cache`, `noStage`. Keep full matching row lists on each original match. The overview stays unchanged.

- [x] Extend the five-save test with the following assertions after the existing search. Add distinct tests for two methods, two resource types, a cached redirect with both flags, mixed HTTP 200 and 404 completions in one group, missing flags, partial coverage, duplicates and altered signatures. Show each HTTP status only in the reverified evidence.

```js
assert.equal(r.groups.length, 2)
const shop = r.groups.find(group => group.site === "shop.test")
const other = r.groups.find(group => group.site === "other.test")
assert.deepEqual(shop.outcomes.completed, [{id:12,row:3},{id:9,row:2},{id:9,row:4}])
assert.deepEqual(other.outcomes.failed, [{id:7,row:5}])
assert.equal(shop.observations.noStage.length, 3)
assert.equal(shop.observations.response.length, 0)
assert.equal(r.groups.flatMap(g => Object.values(g.outcomes).flat()).length, r.rowCount)
```

- [x] Run `node --test tests/stage13-destination.test.mjs tests/history.test.mjs` and confirm the missing groups fail.
- [x] Inside the existing verified visitor, group only `matchingEntries(host, requests)` by the exact tuple of page hostname, method and type. Use row numbers from the signed array. Order groups lexically by tuple and references by descending save ID then ascending row. Test flags with strict boolean equality. Include no request objects, paths, values or extra hostnames in the group result.
- [x] Repeat the focused tests. Require one verification per save per scan, 6,000 matching rows at maximum capacity, zero duplicate positions within an outcome and no groups from unsupported names or page signals. Commit the shared calculation.

### Task 3: Open a count and return to the same place

**Files** — Change `extension/destination-history-view.js`, `extension/inspector.css`, `tests/stage13-fixture.js`, `tests/stage13.py`, `tests/stage13.mjs`, `extension/manifest.json` and `chrome/manifest.json`. Reuse the installed Inspector and `extension/history.js` freshness checks.

**Interface** — Add **Review request evidence** within the single-host results. Extend the local `select(site, match, button, selection)` path with an optional `{row, method, type, section, key}`. Section is `outcomes` or `observations`. Keep the arguments to `SnapshotHistory.readMatch(id, checkpoint, host, match.rows, {result, signal})` unchanged. Return the reverified page hostname with its rows to check the group label before display.

- [x] Add a packaged fixture assertion from both discovery and exact search. **Failed · 1** on other.test must reach receipt 7, row 5. **Completed · 3** on shop.test must offer exactly the three original positions in task 2. Check both keyboard return paths. Run `python3 -B tests/stage13.py --browser all` against the prior ZIPs and confirm the control is missing.
- [x] Render the summary and 20 groups at a time. Keep coverage and provider limits visible. Put overlapping observations in a separate section. Show missing flags as unknown. Expand positive counts into pages of up to 20 links with receipt ID and row. Use text nodes, logical headings, descriptive names and one live status region.
- [x] Validate the full saved set before paging, opening, returning or restoring focus. Pass the complete match to `readMatch`. Recheck the returned row against the selected group, method, type and outcome or observation using task 2's predicates. Focus only that original row. On mismatch, deletion, expiry, changed contents, abort or storage failure clear stale data and announce the reason when appropriate. Never expose the selection through a URL.
- [x] Use a second signed fixture with two rows to one host in distinct groups, a failed POST with both stage flags and a cached GET redirect. Check an unconfirmed row with a cache report, mixed HTTP statuses, mismatched page names, hidden raw-store edits and the absence of a filtered row URL. Verify each positive control reaches only its matching row. With a deliberately mismatched selection, require withdrawal. Keep the original five saves unchanged.
- [x] In a separate disposable Chromium profile seed the five saves, open a breakdown, close the whole browser and relaunch against that profile. Require the saved set to survive and the breakdown to stay closed until explicitly reopened. Run on Chrome and Edge in addition to the worker-stop test.
- [x] Test replacement of an unrelated receipt during verification, two Inspectors, closing mid-read, zero results, duplicate saves, 21 groups, 6,000 matches, long names, no network, print exclusion and no entry point for imported or standalone receipts. Verify focus returns to the correct group after paging. Exercise Firefox and both Chromium builds.
- [x] After confirming the old builds fail the new test, set both manifests to 0.15.0 **before packaging**. Preserve all three original 0.14.0 ZIPs. Run the first three build commands in task 4 and repeat the packaged test. Require the existing Stage 13 marker and a separate `Verified Stage 15 <browser> destination evidence` only after the new assertions pass. Record scan and first-page render times separately. Commit the view and its tests.

### Task 4: Verify the candidate on all three browsers

**Files** — Update `tests/candidate.py`, `tools/windows.py`, `tests/test_windows.py` and `.github/workflows/stage-15-windows.yml`. Keep the three 0.14.0 ZIPs as references.

- [x] Write rejection tests for a missing, duplicated or wrong-browser Stage 15 marker, an old version, and an incorrect pinned build. Run the Python tests and confirm the new marker check is missing.
- [x] Advance the candidate checks to 0.15.0. Compare each ZIP against its 0.14.0 counterpart. Expect 46 files for Firefox and 53 each for Chrome and Edge. Preserve the MIT licence and every manifest field except version.
- [x] Add `verify_stage15(browser, track, log)` to the existing saved-search run. Require the installed candidate banner and one exact marker for the requested browser. Keep Stages 11–14 and the independent receiver mandatory. Scope the read-only workflow and branch guard to `codex/stage-15`, including both ZIP versions in path filters. Require a separate Chrome 159 observer check when the current build changes.
- [x] In the [desktop test environment](../../chrome.md#build-and-test) run the following. Repeat the first three commands into a second clean build and compare SHA-256 values with the first before accepting the ZIPs.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/flow_probe.py --browser all
```

- [x] Repeat the [full regression commands](../../stage-14-validation.md#reproduction) with 0.15.0 packages. Require green suites, successful rejection tests and matching hashes. Commit the candidate separately from diagnostic findings.
- [ ] On the authorised Windows run, record each first attempt and retry against one candidate. Require Firefox 140, 153 and current, Chrome 145 and current, Edge 145, current and pinned 159.0.4402.55. Record actual versions, shared builds, 404 cycles, 192 cases and 168 receiver checks. Keep the Firefox 140 exception limited to live comparisons.
- [x] Update `README.md`, `docs/receipts.md` and `docs/privacy.md`. Add `docs/stage-15.md`, `docs/stage-15-validation.md` and `docs/stage-15-pilot.md` with the walkthrough, results, outstanding issues and separate Windows 11 and participant checks from the design. Commit verified results. Apply the release decision in the design before any separate publication request.
