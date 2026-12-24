# Stage 18 · Watch destinations implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Check off steps only after verification.

**Goal** — Find every destination in one ordinary watch and inspect the requests that matched a generated address, its optional SHA-256 form or both.

**Architecture** — Reuse the in-memory Trace log, existing Web Crypto helper and Stage 17 review panel across the three packages. Prepare a comparison value before copy becomes available. Compare synchronously during request start, then project row numbers into a stable review. Keep the controlled experiments separate.

**Tech stack** — Native JavaScript, HTML, CSS, Manifest V3, Node 22+, Python 3.12 for validation, Playwright, Marionette and the existing GitHub-hosted Windows runner.

**Spec** — [Design and example](../specs/2026-12-24-stage-18-watch-destinations-design.md) · [Pilot](../../stage-18-pilot.md) · [Released baseline](../../stage-17-validation.md)

## Global constraints

- Development began on `codex/stage-18` from [v0.17.0 at 95d4529](https://github.com/DJW1080/Transparency-Engine/tree/v0.17.0). Carry these three planning files forward. Preserve previous archives, MIT notices and other local work. Keep publication and store submissions separate.
- Target 0.18.0 for Firefox desktop 140+, Chrome 145+ and Microsoft Edge 145+. Keep the older Firefox coverage warning. Use the same shared code for all three. No added permissions, dependencies, background listeners, capture sources, website calls, lasting data, rule edits or receipt format changes.
- Keep the five-minute deadline, 200 rows, 1,000 page reports, 8,192-character URL limit and 20 items per review page. Preserve the inclusive ±5,000 ms nearby window. Preserve strict action and repeat timing decisions.
- Work in fresh disposable profiles using [the desktop setup](../../chrome.md#build-and-test). Only the fixture may send fictional values to loopback. Keep raw test data, URLs and screenshots of live values out of logs and commits.

## Build order

Start with the Edge regression checks so the baseline is measurable. Tasks 2 and 4 can proceed independently. Task 3 uses Task 2’s result vocabulary. Task 5 joins the review, controls and fixture. Task 6 qualifies exactly those packaged bytes. Each task ends with its focused tests and a separate commit.

**First demonstration** — Open the local replacement example in each browser. From the summary, show the original 307 address match and the 200 hash match, then switch off hash checking in a fresh watch. The receiver still sees the hash while the extension reports only the address match. This demonstrates the difference between changing what is observed and changing what is sent.

**Baseline checked on 24 December** — 79 existing Node tests across Stage 7 evidence, Stage 8 repeats, Stage 10 baseline, Stage 12 action and Stage 17 review passed locally. Four Stage 17 fixture tests and 22 Windows verifier unit tests also passed. These results cover 0.17.0. See the [Stage 18 validation record](../../stage-18-validation.md) for candidate results and remaining checks.

## Review focus

| Risk | Required proof |
| --- | --- |
| A slow calculation resurrects a cleared address | Task 2 resolves promises out of order and after erase. Task 5 replaces the watch and checks the UI. |
| The same request matches twice | Task 2 supplies both forms and duplicates. Task 3 counts one row, including with email detection on. |
| A late redirect disappears or borrows an earlier match | Tasks 3 and 4 exercise the 5,500 ms example and independently check the last hop. |
| A stale summary survives eviction, narrow navigation or permission loss | Task 5 holds old buttons, exercises row 201 and checks withdrawal, pagination and focus. |
| Successful retries mask an incorrect timing verdict or selector | Tasks 1 and 6 pin exact boundaries, separate failure phases and preserve every attempt. |

## Task 1 · Reproduce the Edge failures with useful diagnostics

**Files** — `tests/stage12-action.test.mjs`, `tests/stage8-repeat.test.mjs`, `tests/stage10-baseline.test.mjs`, `tests/stage12-probe.mjs`, `tests/stage12.mjs`, `tests/stage13.mjs`, `tests/stage13.py`, `tests/chrome.mjs`, `extension/trace-log.js`, `tools/windows.py`, `tests/test_windows.py`.

**Interfaces** — Keep `ActionCheck.observe(id, start, received)` and `log.timingGap`. Add the read-only `log.timingReason` for the first repeat rejection, limited to `invalid`, `future`, `boundary`, `late`, `clock` or null. Classify at the existing check using the original clock sample. Reset on Clear and erase. Expose to the isolated test driver only through its test wrapper. Never store it in a receipt.

- [x] Add fixed-clock tests inside a pass with receipt time 1,500 ms and starts 1,500.999 and 1,501.000. The first floors to the same tick. The second withdraws any finding, including an already displayed result. Cover invalid values, both boundaries, late callbacks and reset. Override the existing 10 ms auto-advance mock for these cases. Assert `log.timingReason === "future"` and `log.timingGap === true` for the second case.
- [x] Run `node --test tests/stage12-action.test.mjs tests/stage8-repeat.test.mjs tests/stage10-baseline.test.mjs`. Expect the new reason assertion to fail first. Capture the reason at the existing rejection sites without changing interval membership. Keep the five-consecutive-clean-probes rule within 60 probes, one fresh trial after an inconclusive result and failure on a second gap. A wrong verdict must fail immediately.
- [x] In both installed history drivers select **Compare two saves on shop.test** by accessible name, replacing positional selection. At 320 CSS pixels verify expanded state, labelled enabled selectors, focus on A, and values `["","13","12","9"]` on both. Select 9 and 12, verify the selected values, open the second link to row 4 and verify Back focus. Preserve Chromium restart coverage. Use event or state waits, no fixed sleep or forced click.
- [x] Test the Windows log filter before adding fixed lines. Accept only `History comparison <phase> failed` for `open|focus|options|selectA|selectB|row|back` and `Repeat gap <sequence> <pass> <reason>` for ABA passes 1–3 or AABBA passes 1–5 with the reasons above. Report the pass being attempted, never assign a rejected request to it. Retain the existing Stage 12 scenario, period and lead buckets. Reject suffixes, raw values and wrong ranges. Preserve the original failure after reporting.
- [x] Repeat the Node command and `python3 -B -m unittest discover -s tests -p 'test_windows.py'`. Require zero failures. Rebuild locally from the working source in a temporary copy so the released ZIPs remain intact. Run `python3 -B tests/stage13.py --browser all`, `python3 -B tests/stage12.py --browser all` and `node tests/chrome.mjs --edge --digest-recovery` there. Record actual outcomes. Commit the diagnostics and regression checks.

## Task 2 · Check the two forms without retaining a query

**Files** — `extension/repeat-test.js`, `extension/trace-log.js`, new `tests/stage18-address.test.mjs`. Keep `tests/stage7-evidence.test.mjs` as the literal-only baseline.

**Interfaces** — Add `RepeatTest.prepareMarker()` returning a promise for `{address(), matchesHash(value), erase()}`. It creates exactly one fictional address with the existing generator and hash helper. Expose no digest getter. Add `hashTest = false` to `TraceLog.create`, accepted only with `test` on an ordinary watch. Expose `log.markerState` as `off|preparing|ready|failed` and `log.markerReady` as the current generation’s promise resolving to a boolean. Keep `testAddress` empty until ready. Literal-only creation stays synchronous.

- [x] Use the existing Stage 7 request shape and an independent Node test oracle for the fictional address. Run `node --test tests/stage18-address.test.mjs` before implementation and observe the missing preparation interface. Pin these assertions for the test fixture’s `start(...values)`, which appends each value as a separate query parameter and returns the new request row.

  ```js
  assert.equal(start(a, a).testHint, "exact");
  assert.equal(start(h, h).testHint, "sha256");
  assert.equal(start(h, a, h).testHint, "both");
  assert.equal(start("prefix" + h, h.toUpperCase()).testHint, "none");
  assert.equal(start(a, h).queryHint, "possibleEmail"); // independent query option enabled
  ```

- [x] Check full values with one URL decoding pass in `checkQuery`. Reject names, fragments, substrings, nested URLs and double encoding. Test URL lengths 8,192 and 8,193, unsupported forms and disabled options. Over-limit starts are `skipped`. Within the limit use `unchecked` while preparing or failed, and omit `testHint` entirely when off. Keep `queryHint` independent. Preserve repeat-mode duplicate rejection.
- [x] On Clear invalidate the previous generation before re-preparing. Erase superseded results even when a promise settles later. On Stop do not rotate. Test two clears with reversed completion, rejection, a queued completion after Stop, and a replaced session. No request callback awaits Web Crypto or retains its inputs. Verify wrong tab, frame, document, private tab and non-request reports cannot contribute. Check the rows and explanations for the exact generated strings and test URL sentinels.
- [x] Extend `TraceLog.explain` to distinguish each outcome, identify what was checked and retain the delivery caveat. Rerun the new test plus `node --test tests/stage7-evidence.test.mjs tests/stage8-repeat.test.mjs tests/stage10-baseline.test.mjs`. Require zero failures. Commit the opt-in comparison.

## Task 3 · Project the whole retained watch

**Files** — `extension/trace-review.js`, `tests/stage17-review.test.mjs`, new `tests/stage18-destinations.test.mjs`.

**Interfaces** — Add `TraceReview.destinations(events, throughId)` returning `{state:"ok", groups, total, matched}` or `{state:"missing"}`. Groups use the existing `{host,refs,checks}` with whole-watch refs `{id}`. Extend the existing counts with `sha256`, `both` and `unchecked`. Keep `possibleEmail` independent. Share `TraceReview.isMatch(testHint)` across the projections and UI. Retain existing nearby and redirect interfaces.

- [x] Reproduce the [three-row example](../specs/2026-12-24-stage-18-watch-destinations-design.md#the-difference-in-one-example). Run `node --test tests/stage18-destinations.test.mjs` and observe the missing projection. Pin the expected rows with the following checks.

  ```js
  const d = TraceReview.destinations(events, 3);
  assert.deepEqual([d.total, d.matched], [2, 2]);
  assert.deepEqual(d.groups.map(g => g.refs), [[{id:2}], [{id:3}]]);
  assert.equal(TraceReview.nearby(events, 1, 3).total, 1);
  assert.deepEqual(TraceReview.steps(events, 2, 3).steps.map(s => s.test), ["exact", "sha256"]);
  ```

- [x] Validate ordered positive IDs, a retained cutoff and a request-only population. Preserve known exact hostnames and separate unknown rows. Rank matched groups first only in whole-watch mode. Then use descending count and ascending first ID. Keep Stage 17 nearby ordering, clock rejection, gap handling and invalid-chain withdrawal. Invalid hint tokens become unchecked or off, never a match.
- [x] Test ties, subdomains, IPv6, same host across ports, corrupt IDs, a cutoff on a page report, future rows, missing steps and 200 retained rows. A combined row with an email hint contributes one request and one match. Extend the exact Stage 17 count-object assertions with explicit zeros. Check that the projection has no URLs, raw IDs from the browser, test strings or page payloads. Run both review test files and commit on green.

## Task 4 · Verify the final form at a local receiver

**Files** — `tests/fixture.py`, new `tests/test_stage18_fixture.py`. Run alongside `tests/test_stage17_fixture.py`. No fixture files ship in an extension.

**Interfaces** — Add button `#hashMarker` and GET `/review-hash` on localhost. Redirect with HTTP 307 to `/review-hash-end` on 127.0.0.1 at the same port, with a single `probe` query value. Add `FixtureServer.review_hashed` and GET `/review-hash-counts` returning only `{"hashed": n}`. Leave the Stage 17 counts and routes intact.

- [x] Write the failing redirect test. Use one valid fictional marker. Assert the exact local scheme, authority, port and path before any second request. Compare the parsed final query with the independently calculated expected lowercase hex in memory, using a boolean assertion with a fixed failure message. Require `(first_status, final_status, replay_status, count) == (307, 200, 400, 1)`. Run `python3 -B -m unittest discover -s tests -p 'test_stage18_fixture.py'` and observe the missing route.
- [x] Extend the existing page’s no-referrer, no-store example and clear its input immediately. Accept one generated address at the first step and only its expected hash at the second. Use the existing lock, one pending exercise, a tagged expectation, the 30-second monotonic deadline and one-use consumption. An abandoned, replaced, expired or replayed expectation cannot count. Never echo incoming values or use user-supplied destinations.
- [x] Reject real addresses, malformed or extra fields, literal values at the final hop, wrong host or port, POST, empty query, unrelated hash and replay. Verify no raw logging and no change to existing counter totals. Run `python3 -B -m unittest discover -s tests -p 'test_stage1*_fixture.py'`. Require both fixture suites to pass. Commit the local exercise.

## Task 5 · Connect the controls, review and installed tests

**Files** — `extension/trace.html`, `extension/trace.css`, `extension/trace.js`, `extension/trace-review-view.js`, `tests/stage17-review.test.mjs`, `tests/stage8-repeat.test.mjs`, new `tests/stage18-review.js`, `tests/chrome.mjs`, `tests/firefox.py`. Keep the Stage 17 driver and its checks.

**Interfaces** — Add `#hashTest`, `#reviewDestinations` and the filter option `value="matched"`. Add `openDestinations()` to `TraceReviewView.create`’s return value and `restoreDestinations()` to its callbacks. Whole-watch mode uses `mode:"destinations"` with no anchor. Use the same view state, pages, `showRow`, redirect validation and withdrawal machinery. Guard every anchor dereference in begin, active, draw, chain, close and refresh.

- [x] In the current simulated controller, exercise initial, checked and reset controls. Enable email reads and the test option, select the Reads filter and use the three-row example. Open the whole-watch review and require two destinations, the selected filter unchanged, and Back then Close restoring the opener. Repeat with only the test option and then with all query checks off. Run `node --test tests/stage17-review.test.mjs` and observe the missing control. Update simulated DOMs and dependencies to match the real script order.
- [x] Keep `#hashTest` off by default, disabled without `#test`, reset when unchecked or stopped and excluded from the start-button eligibility test. Pass the chosen value to both the log and `session.reviewOptions`. Bind ready/error updates to the exact watch, current preparation promise and deadline. Display preparing and failure states even with an empty address. Disable copy until ready. No enabled option or string enters the page bridge.
- [x] In `showTest`, `render`, `evidence` and the review’s `checkLabels`, use Task 2’s states. For hash-enabled watches `#showExact` selects the latest of the three match types and sets `matched`. Preserve the old `exact` filter for literal-only watches. Show separate address, hash, combined, unchecked and skipped counts. Show email evidence independently. Verify all combinations and no hash label with the extra check off.
- [x] In whole-watch mode show the opening cutoff, known destinations, separate unknown rows and retained total. Hide timing offsets and the five-second label here only. Use the exact sorting, page size, no-request text, focus behaviour and warnings in the design. Reject a second opener and a detached previous control. Refresh updates the cutoff, preserving the timeline. A response updates the row in place. A discard withdraws the view even if the opening row is still present.
- [x] Test page 2 at host 21, request 21 and step 21. Test a broken clock, missing prefix, unconfirmed last hop, response during review, restricted access and document mismatch. Verify withdrawal at row 201, warning at 1,000 reports, stale callback and button after Clear, permission removal, expiry, navigation, tab closure, disconnection and watch replacement. Assert no summary or extra query checks in action or repeat modes. Rerun the controller, Task 2, Task 3 and repeat tests. Commit shared UI when green.
- [x] Add the shared installed exercise to both full drivers and their focused `--review` paths. Use fresh watches on the loopback page. Verify Keep, Remove and Replace, hash off and address rotation. Read the new receiver counter from outside the watched page. Each correct replacement increments it exactly once even with the extra check off. Test both forms in one row and the 5,500 ms example separately in a synthetic harness. Check 320 CSS pixels, 200% zoom, focus, print suppression and Chromium forced colours and worker restart.
- [x] Search storage, DOM, attributes, receipt JSON, standalone and imported views, exports and driver diagnostics for the actual fictional address and its computed hash, using fixed error labels. Exclude only the isolated address input on the extension side. Check no Trace-initiated website requests. In a temporary source copy set both manifest versions to 0.18.0 and run the three package commands and three focused `--review` commands in Task 6. Keep the 0.17.0 reference archives intact. Require success on each. Commit the drivers. Only a full successful suite may emit exactly one `Verified Stage 18 <browser> watch destinations` line after the existing marker, with lowercase browser name.

## Task 6 · Qualify the same candidate on all three browsers

**Files** — `extension/manifest.json`, `chrome/manifest.json`, `tests/packaging.test.mjs`, `tests/candidate.py`, `tools/windows.py`, `tests/test_windows.py`, `.github/workflows/stage-17-windows.yml` → `stage-18-windows.yml`, `README.md`, `docs/privacy.md`, `docs/tracing.md`, new `docs/stage-18.md`, `docs/stage-18-validation.md`, the [pilot](../../stage-18-pilot.md) and three versioned ZIPs.

**Interfaces** — `verify_stage18(browser, track, live)` validates the actual installed 0.18.0 banner and one exact Task 5 line for that browser in the same full run as the Stage 16 and 17 checks. No acceptance of a partial result, different browser, duplicate, suffix or earlier version.

- [x] Add the verifier’s positive and negative tests, including public log filtering. Require the exact prior [published 0.17.0 hashes](../../stage-17-validation.md#package-verification). Run the Windows unit tests and candidate check to observe the missing verifier and 0.18.0 packages. Then bump the two manifests, retain existing Edge packaging and update the candidate and previous version tests. No global find-and-replace of historical fixtures.
- [x] Confirm identical file lists to 0.17.0, **48/55/55** files in Firefox/Chrome/Edge order, and identical manifest fields except version. Check shared script bytes and script order. Build twice, compare each pair of SHA-256 values, reject extra, missing, modified and previous archives. Preserve the three reference ZIPs.
- [x] Run the following commands from the project root, repeating the first three before checking the second set of hashes. Require zero failed tests, clean lint and correctly executed focused checks. Then run [full regression commands](../../stage-16-validation.md#reproduction) from `tests/stage13.py` onwards, using 0.18.0 for Firefox and the actual browser paths. Keep focused results separate.

  ```sh
  python3 -B tools/package.py
  python3 -B tools/package.py --chrome
  python3 -B tools/package.py --edge
  sha256sum output/transparency-engine-0.18.0-*.zip
  python3 -B tests/candidate.py
  node --test tests/*.test.mjs
  python3 -B -m unittest discover -s tests -p 'test_*.py'
  web-ext lint --source-dir=extension --no-input
  python3 -B tests/firefox.py --addon output/transparency-engine-0.18.0-firefox.zip --review
  node tests/chrome.mjs --review
  node tests/chrome.mjs --edge --review
  ```

- [x] Scope the workflow branch guard, concurrency group and paths to Stage 18, including both package versions. Keep all eight Windows jobs, previous checks and time limits.
- [x] [Windows verification](../../stage-18-validation.md#windows-verification) completed with eight full successes, **404 protection cycles, 192 independent observer cases and 168 receiver checks** counted once per successful configuration. The 24 hash arrivals were counted separately. Pinned and current Edge passed separately. The totals exclude failed, replayed and focused runs.
- [x] Document actual versions, hashes, successes on first attempt, all failures, causes still open and unresolved hands-on work. Commit the candidate builds and evidence separately from later hosted results. Record the two-clean-matrix reliability target independently of eventual passes.
- [ ] Complete physical and participant checks before recommending wider use.

## Browser matrix

| Browser | Linux development | Windows Server 2025 | Specific check |
| --- | --- | --- | --- |
| Firefox | 140, 153, current | Minimum 140, document identity 153, current | Temporary ZIP. Retain limited-identity warning and inconclusive experimental verdicts on 140. |
| Chrome for Testing | 145, 151, current | Minimum 145, current | Unpacked Chrome build. Retain separate 159 observer replay if the current version differs. |
| Microsoft Edge | 145, 159, current where distinct | Minimum 145, pinned 159.0.4402.55, current | Unpacked Edge build. Run timing withdrawal, digest recovery and keyboard checks in the actual browser. |

On Linux run 100 protection cycles per current browser and one per additional compatibility build. On Windows run 100 each on current Firefox, Chrome, Edge and pinned Edge, plus one on each remaining job. Record duplicate versions. Keep [physical Windows 11 and participant exercises](../../stage-18-pilot.md) distinct from both automated sets.
