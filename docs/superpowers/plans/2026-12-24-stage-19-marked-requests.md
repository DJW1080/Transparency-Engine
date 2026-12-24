# Stage 19 · Marked requests implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Check off steps only after verification.

**Goal** — Make a change from a fictional address to a hash visible even at equal counts and let people inspect every request on either side of their mark.

**Architecture** — Extend the ordinary Trace comparison with its two row boundaries. Project the existing request IDs into per-period counts, then reuse the review panel for a fixed list, original details and browser-linked steps. Keep all three extensions on the same source.

**Tech stack** — Manifest V3, native JavaScript, HTML and CSS, Node 22+, Python 3.12, Playwright, Marionette, web-ext and the existing GitHub-hosted Windows workflow.

**Spec** — [Design, choices and acceptance criteria](../specs/2026-12-24-stage-19-marked-requests-design.md) · [Local pilot](../../stage-19-pilot.md) · [Released baseline](../../stage-18-validation.md)

**Local execution** — [Guide and screenshots](../../stage-19.md) · [Test results, corrections and package hashes](../../stage-19-validation.md). The Chromium saved comparison driver also checks that closing the preceding review has returned focus before it presses Enter.

## Global constraints

- Local 0.19.0 on `codex/stage-19` from [v0.18.0 at fc04f84](https://github.com/DJW1080/Transparency-Engine/tree/v0.18.0). Firefox desktop 140+, Chrome 145+, Edge 145+. Preserve existing archives, MIT notices and unrelated work.
- No new permissions, dependencies, capture sources, background listeners, website calls, protection changes, permanent data, exports or receipt fields. No new hash computation. Keep fictional values, raw URLs and network IDs out of diagnostics and screenshots.
- One top document, five minutes, 200 rows, 1,000 page reports, 8,192-character URL limit, 20 entries per review page. Preserve the nearby ±5,000 ms window, whole-watch Refresh, controlled modes and exact clock rules.
- Fresh disposable profiles, loopback only. Use [desktop setup](../../chrome.md#build-and-test). Separate local builds, public pushes, hosted checks, release and store submissions. This plan authorises none of the publication steps.

## Review focus

| Failure to guard against | Test |
| --- | --- |
| Equal totals or a later negative conceal a match | Tasks 1–3 require both forms and every contributing ID. |
| Two forms and an email shape inflate one request into three | Task 1 checks disjoint test counts and an independent shape count. |
| A redirect crosses Mark or continues after Compare | Tasks 1–2 label each included step by its own start and exclude future steps. |
| A late warning, cleared watch or stale button changes the earlier story | Task 2 tests both warning scopes, withdrawal, focus and retained callbacks. |
| A timing warning masks eviction or a focused run looks like a full pass | Tasks 4–5 exercise both failure paths and exact, ordered success lines. |

## Order and baseline

Tasks 1 → 2 → 3 produce one working comparison. Task 4 can run independently. Task 5 joins the two tracks. Use Task 6 to qualify the candidate. Keep the documentation and test evidence with each scoped commit.

On 24 December the unmodified 0.18.0 code passed all 401 JavaScript tests, including the 119 focused tests below, and all 40 Python tests locally. The three package checks matched the published 0.18.0 hashes. A synthetic replay reproduced the [equal-count case](../specs/2026-12-24-stage-19-marked-requests-design.md#the-difference-in-one-example) for the three browser labels. This baseline predated the installed 0.19.0 runs. [Local validation](../../stage-19-validation.md) records the subsequent results.

```sh
node --test tests/trace.test.mjs tests/stage17-review.test.mjs tests/stage18-*.test.mjs tests/stage12-action.test.mjs tests/stage8-repeat.test.mjs tests/stage10-baseline.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
```

## Task 1 · Resolve both periods from the live log

**Files** — Modify `extension/trace-log.js`, `extension/trace-review.js` and `tests/trace.test.mjs`. Create `tests/stage19-comparison.test.mjs`.

**Interfaces** — Keep `log.mark()` and `log.finishComparison()` boolean. Add `markId` (first eligible After ID) and `throughId` (last retained event at Compare, zero if empty) to `log.comparison` beside `beforeMs`, `afterMs` and `rows`. Preserve each row’s `before` and `after` ID arrays. Add `TraceReview.compared(events, comparison)` returning `{state:"missing"}` or `{state:"ok", groups}`. Each group has `firstId, host, method, type, before, after`. Each side has `ids`, `test` counts for `exact, sha256, both, none, skipped, unchecked, off` and `query` counts for `possibleEmail, none, skipped, off`. Unrecognised hosts project to `null`.

- [x] Write `equal counts preserve different forms` with the four spec rows, a page report 5 as cutoff and later request 6. In the same suite add `both counts once` with repeated values, both forms and an email shape.

  ```js
  assert.deepEqual([log.comparison.markId, log.comparison.throughId], [3, 5])
  assert.deepEqual([receiver.before.ids, receiver.after.ids], [[2], [4]])
  assert.deepEqual([receiver.before.test.exact, receiver.after.test.sha256], [1, 1])
  assert.deepEqual([side.ids.length, side.test.both, side.query.possibleEmail], [1, 1, 1])
  assert.equal(Object.values(side.test).reduce((a,b) => a+b, 0), 1)
  ```

- [x] Run `node --test tests/trace.test.mjs tests/stage19-comparison.test.mjs`. Expect missing boundary fields or projection.
- [x] In `finishComparison` record the boundaries and split noncanonical groups by row ID. In `compared` resolve only the recorded IDs. Validate unique, ascending row order, exact request membership through the cutoff, matching group keys and correct side of the mark. Reject missing, duplicated, contradictory or future references. Allow an empty watch and an empty side. Reuse `hints` and `isMatch`. Return fresh ID arrays sorted by arrival. Sort groups by any test match, descending signed increase, then ascending first ID.
- [x] Test `cutoff survives a tie and late start`, `empty watch after Clear`, `unrecognised hosts stay separate`, `same host different method and type` and `refuse corrupt references`. Require `state === "missing"` for each invalid variant. Cover skipped, unchecked, disabled and checked negatives. With the same chain split across the mark assert `before.ids` equals `[1]` and `after.ids` equals `[2]` for a same-group redirect. Assert no address, hash, path, query key or browser request ID in serialised results.
- [x] Run `node --test tests/trace.test.mjs tests/stage1[789]-*.test.mjs`. Require all pass. Commit just the four task files with message `Resolve marked request checks from original row IDs`.

## Task 2 · Open every contributing request and restore the reader’s place

**Files** — Modify `extension/trace.js`, `extension/trace-review-view.js`, `extension/trace.html`, `extension/trace.css` and `tests/stage17-review.test.mjs` (existing simulated controller).

**Interfaces** — Extend `TraceReviewView.create` with callback `restoreComparison(firstId, side)` and returned method `openComparison(comparison, firstId, side)`, both returning void. Side is `"before"` or `"after"`. Use `data-first` and `data-period` on each total button, `#comparisonScope` and `#comparisonCoverage` for shared guidance. Reuse `#traceReview`, `showRow(id, panel, throughId)` and `TraceReview.steps`.

- [x] In the existing `trace(...)` harness add `a filtered comparison opens every contributing row`. Stub `tabs.update` for the mark’s return to the watched tab. Seed three requests at one host in Before with exact, hash and checked negative results. Select Reads before opening. Require one Before button, zero After buttons and text for all three buckets. Assert the IDs while open, inspect row 1, then go Back and Close before checking focus.

  ```js
  assert.deepEqual(ui.traceReview.querySelectorAll("[data-row]").map(b => Number(b.dataset.row)), [1,2,3])
  assert.equal(ui.filter.value, "read")
  assert.equal(document.activeElement, beforeButton)
  ```

- [x] Run `node --test tests/stage17-review.test.mjs`. Expect the missing period control and latest-only selection.
- [x] Render Task 1’s result once per completed comparison in `showComparison`. Replace `select(ids.at(-1))` with the guarded opener. Share a `periodNotes(side, options) → string[]` formatter across the cells and review. Use disjoint labels, explicit disabled scope, period durations, **Only before**, **Only after**, text zeroes and empty-state copy from the design. Keep breakdown counts as text. Wrap long hosts and results at 320 CSS pixels and preserve focus outlines in forced colours.
- [x] Implement `mode:"comparison"` with a fixed `through`, original comparison identity, first ID, side and page state. No nearby anchor or Refresh. Validate current watch, expiry, drops, comparison identity and membership at entry, draw and update. Withdraw invalid data. Page all IDs by 20. Label each step and detail using `id < markId`. Resolve chain text, outcomes and across-period frequency through the fixed cutoff. A later hop stays unknown. Update existing outcomes without moving focus.
- [x] Disable competing openers while reviewing. Restore the exact control, page, table scroll, filter and selected timeline row. Reset closes the dependent review. A first discard removes both table and review, announces loss and requires Clear. Keep watch-wide warnings live under **Watch coverage**, separate from period-specific checks through Compare.
- [x] Test `21 rows and the last match`, `200 rows then discard`, `split chain and pending response`, `new skipped URL after Compare` and `missing document ID after Compare`. Require page two to contain one row, Close to restore the same button, a late response to update only its outcome, no late skip count, a live coverage warning and no stale count or step links. Replay detached controls after Reset, Clear, expiry, permission loss, disconnect, navigation, Stop and watch replacement. Check no stale callback restores any panel. Action, repeat and baseline modes must have no marked controls.
- [x] Run `node --test tests/stage1[789]-*.test.mjs tests/trace.test.mjs tests/stage8-repeat.test.mjs`. Require all pass. Commit the five task files with message `Inspect both sides of the mark without losing timeline context`.

## Task 3 · Demonstrate the change in installed browsers

**Files** — Create `tests/stage19-review.js`. Modify `tests/firefox.py` and `tests/chrome.mjs`. Reuse `tests/fixture.py` and both receiver endpoints unchanged. Extend the shared storage audit in `tests/stage18-review.js` to check the boundary and duration fields.

**Interfaces** — Shared driver `async function markedRequests({task, secrets, legacyFirefox = false}) → Promise<boolean>`, evaluated in the installed Trace tab as in Stage 18. Use tasks `mark`, `compare`, `inspect`, `narrow` and `erased`. Local drivers pass secrets only as evaluation arguments. They own the fixture tab and independent receiver requests.

- [x] After the existing Stage 18 assertions, add [the first demonstration](../../stage-19-pilot.md#first-demonstration) with a fresh watch. Reuse the Stage 18 start helper once and paste the same generated value twice. Require two linked steps before marking and four by Compare. Assert changes relative to the counts immediately before each action, in `marked, unmarked, hashed` order.

  ```js
  assert.deepEqual(keepDelta, [1,0,0])
  assert.deepEqual(replaceDelta, [0,0,1])
  assert.deepEqual(secondHostTotals, [1,1])
  assert.deepEqual(secondHostChecks, ["exact","sha256"])
  ```

- [x] Run the new focused checks on 0.18.0 first. Require failure at the missing period controls. Never print live values on failure. Preserve the older exercises and their three independent hash arrivals.
- [x] In both existing ordinary comparison tests replace full-cell string comparisons and the `filter === "all"` expectation on opening a count. Check the numeric total, open its list, inspect the original row inside `#traceReview`, confirm the query explanation and restore focus. Verify Reads is still selected. Explicitly switch back to All events before continuing the old live request checks. Exercise these changes in the full drivers, since `--review` runs just the dedicated live reviews.
- [x] Add the pilot’s multi-row negative and hash-off controls, each in a fresh watch. Verify both original IDs, per-step HTTP status, no hash claim with the option off and the Firefox 140 coverage warning. Require the independent receiver deltas for each. The three new exercises together must add exactly three marked, one unmarked and two hashed arrivals per complete run. Keep Stage 18 counts separate.
- [x] While a comparison is open, run the existing checks for DOM and hidden attributes, logs, local and session storage, signed receipt, export, imported view, history, print, Chromium worker restart and Stop. Exclude only the existing generated address input from the live value scan. Check 320 CSS pixels, zoom, focus and forced colours where supported. Run the synthetic 21-row and crossed-mark cases without network traffic.
- [x] Build temporary test packages from the working sources in an isolated copy, using [the three package commands](#candidate-checks) with the current manifest version. Run all three focused drivers there using the matching Firefox ZIP. Require all three pass with no full-run milestones. Verify the older comparison assertions separately on the final 0.19.0 builds using `--rounds 1` for the compatibility builds and `--rounds 100` for the current browsers. Never replace the archived 0.18.0 packages. Commit the three driver files with message `Exercise marked request evidence against independent loopback counts`.

## Task 4 · Make the Edge regression results interpretable

**Files** — Modify `tests/stage12-action.test.mjs`, `tests/stage12.mjs`, `tools/windows.py` and `tests/test_windows.py`. Keep production timing decisions in `extension/action-check.js` intact.

**Interfaces** — Add driver helper `async function checkEviction(page, trace) → Promise<void>`. Extend `tools/windows.py`’s `report(line)` only with exact `Stage 12 eviction <reason>` messages. Reasons are `fetch`, `status`, `body`, `timeout`, `driver`, `discard` and `withdrawal`. Rethrow failures.

- [x] Add `first warning survives eviction but all findings disappear` using the existing `watch(t)` and three clean periods with one linked start. Send 200 extra requests after the last interval, first with `send(34000, {timeStamp:34001})`. Repeat with a clean burst. Require these respective results.

  ```js
  assert.deepEqual([log.events.length, log.dropped], [200, 1])
  assert.deepEqual(result(), {gap:"future", hostCount:0, groups:[]})
  // The clean control ends with {gap:"rows", hostCount:0, groups:[]}.
  ```

- [x] Add `test_eviction_reports_only_fixed_reasons`. Run `python3 -B -m unittest discover -s tests -p 'test_windows.py'`. Expect the new safe categories to be missing. Reject unknown categories and appended text. Preserve the 1 ms rejection and requirement for a fresh clean comparison following injection.
- [x] Replace the message-only wait in `tests/stage12.mjs`. Start with ten linked requests in the installed controls exercise. Perform 200 additional `/hits` fetches, at most four concurrent, each with a fresh 5-second timeout, `cache:"no-store"`, HTTP 200 and consumed response body. Split at 190, then one, then nine. Bound each browser evaluation and wait for each render. Require 200 retained with zero, one, then ten discarded. Use `#counts` and `#gaps` independently of the first `#actionStatus` explanation. On loss require Inconclusive and zero findings, picker buttons and stale detail links.
- [x] Run `node --test tests/stage12-action.test.mjs tests/stage8-repeat.test.mjs tests/stage10-baseline.test.mjs`, the Windows unit tests and `python3 -B tests/stage12.py --browser edge` on minimum, pinned 159 and current Edge. Require no hidden recovery or timing tolerance. Keep the [original Edge 145 failure](../../stage-18-validation.md#edge-retries) unexplained unless evidence establishes its cause. Commit scoped changes with message `Verify Edge eviction independently of the first timing warning`.

## Task 5 · Package one candidate and verify the complete run

**Files** — Modify `extension/manifest.json`, `chrome/manifest.json`, `tests/packaging.test.mjs`, `tests/candidate.py`, `tests/firefox.py`, `tests/chrome.mjs`, `tools/windows.py` and `tests/test_windows.py`. Rename `.github/workflows/stage-18-windows.yml` to `.github/workflows/stage-19-windows.yml`. Reuse `tools/package.py`.

**Interfaces** — Add `verify_stage19(browser, track, live) → None` called by `verify_live(browser, track, search, live)` after the existing saved/live identity checks. Require one exact `Verified Stage 19 <browser> marked requests` after the Stage 16, 17 and 18 full milestones. Use lowercase `firefox`, `chrome` or `edge`.

- [x] Add `test_stage19_requires_one_ordered_full_run` for all tracks. Require `ValueError` for wrong candidate, mismatched browser or version, omitted, duplicated, out-of-order, spliced, focused-only or suffixed output. Verify public filtering. Update packaging expectations to 0.19.0. Run the Windows unit tests and `node --test tests/packaging.test.mjs`. Expect the verifier to be absent and the manifests to report 0.18.0.
- [x] Update only the versions in the two manifests. Pin `CANDIDATE = "0.19.0"` and `REFERENCE = "0.18.0"` in the candidate check, using all three [published checksums](../../stage-18-validation.md#package-verification). Update the corresponding Windows constants and previous-version fixtures. Require the exact 48/55/55 inventories and identical manifests apart from version.
- [x] Emit the new line only on full success. Reject focused success as proof of a full run. Require the same browser build for saved and live checks. Scope the workflow, branch guard, concurrency and paths to Stage 19, retaining both archive versions, eight hosted jobs, read-only permissions and existing time limits.
- [x] Complete the candidate checks below. Confirm two builds produce matching hashes, the previous and malformed archives fail validation, lint is clean and all tests pass. Commit only the task files and the three 0.19.0 archives with message `Package Stage 19 for Firefox, Chrome and Edge`.

### Candidate checks

From the project root, set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the intended browser executables. Run the first four commands twice and compare the two sets of SHA-256 values.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
sha256sum output/transparency-engine-0.19.0-*.zip
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.19.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
```

## Task 6 · Record what passed

**Files** — Create `docs/stage-19.md` and `docs/stage-19-validation.md`. Update `README.md`, `docs/tracing.md`, `docs/privacy.md`, `docs/chrome.md`, `docs/edge.md` and `docs/stage-19-pilot.md` with the actual candidate status. Preserve previous validation reports.

**Evidence** — Record tested Git revision, package hashes, actual browser versions, first attempts, failures, retries, independent arrivals and outstanding manual checks separately.

- [x] Run [the full regression commands](../../stage-18-validation.md#reproduction) from `tests/stage13.py` onwards with the 0.19.0 Firefox ZIP. Use the table below. Require the ordered Stage 16–19 results and check the prior protection, observer, timing, restoration and recovery tests. Record pending checks explicitly.
- [x] Document the two 1 → 1 rows, what an address or hash match establishes, the hash-off control, how to inspect earlier results and how to erase. Check every download link, version and stated hash. Run `git diff --check` and commit the documentation by path.
- [ ] When a GitHub update and Windows testing are requested, run the hosted matrix on the candidate branch. Record job links and actual hashes, including failures. Report retries separately. Keep the Edge reliability goal open until two consecutive independent matrices pass on their first attempts with identical package bytes. A rerun of failed jobs does not qualify. Record any later hosted results in a separate validation commit.
- [ ] Before wider rollout, complete the [physical Windows 11 and comprehension checks](../../stage-19-pilot.md#desktop-and-comprehension-checks) and record aggregate results. Keep pending items visible. Tagging and store submissions remain separate decisions.

## Browser matrix

| Desktop browser | Linux development | GitHub-hosted Windows Server 2025 | Required distinction |
| --- | --- | --- | --- |
| Firefox | 140, 153, current | Minimum 140, document identity 153, current | Temporary ZIP. Preserve limited identity warnings and inconclusive controlled results on 140. |
| Chrome for Testing | 145, 151, current | Minimum 145, current | Chrome unpacked build. Verify keyboard return, worker restart and cached navigation. Preserve the separate 159 observer replay if current differs. |
| Microsoft Edge | 145, pinned 159, current | Minimum 145, pinned 159.0.4402.55, current | Edge unpacked build. Preserve timing withdrawal, clean controls and digest recovery. Record duplicate build versions. |

Run focused reviews, saved comparison keyboard checks and full drivers on every build. Run 100 protection cycles on current Linux browsers and one on each additional build. On Windows run 100 each on current Firefox, Chrome, Edge and pinned Edge, plus one on each remaining job. Per complete eight-job Windows matrix expect 404 protection cycles, 192 observer cases and 168 observer receiver checks. Track Stage 18’s 24 hash arrivals separately from the new Stage 19 totals of 24 marked, 8 unmarked and 16 hashed arrivals. Do not count retries, focused or synthetic runs as additional coverage.
