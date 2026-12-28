# Stage 20 · Page activity around a mark implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Check off steps only after verification.

**Goal** — Show what the page reported on each side of a mark, point out changes worth inspecting and let someone follow nearby evidence without implying a transfer.

**Architecture** — Extend the existing comparison with local row numbers for reads and calls. Derive a short guide from the two independent sets of counts. Reuse the existing review panel, time window and browser-linked steps in all three extensions.

**Tech stack** — Manifest V3, native JavaScript, HTML and CSS, Node 22+, Python 3.12, Playwright, Marionette, web-ext and GitHub Actions.

**Build record** — [Local installation and usage](../../stage-20.md) · [Test evidence, package hashes and outstanding checks](../../stage-20-validation.md)

**Spec** — [Stage 20 design](../specs/2026-12-25-stage-20-page-activity-design.md) · [Pilot exercises](../../stage-20-pilot.md) · [Stage 19 baseline and reproduction](../../stage-19-validation.md)

## Global constraints

- Local 0.20.0 on `codex/stage-20` from [v0.19.0 at 520782d](https://github.com/DJW1080/Transparency-Engine/tree/v0.19.0). Firefox desktop 140+, Chrome 145+, Microsoft Edge 145+. One shared implementation. Preserve MIT notices, earlier archives and unrelated work.
- One top document, five minutes, 200 live rows, 1,000 forwarded page reports, 8,192-character URL check limit, 20 entries per review page and inclusive ±5,000 ms nearby window. Use arrival order for periods. Keep the controlled, repeat and action modes separate.
- No new capture, permissions, dependencies, storage, website calls, blocking, receipt fields or exports. No private values, arguments, raw URLs, network IDs or possible script hosts in new summaries, lists, diagnostics or screenshots. Treat page reports as unverified. Use text nodes.
- Use fresh profiles and loopback test pages. Separate local development, GitHub updates, hosted checks, releases and store submissions.

## Review focus

| Failure to guard against | Proof |
| --- | --- |
| A read disappears because the user selected Requests and no request started | Tasks 1–3 keep a report-only comparison usable under that filter. |
| An unchecked query appears to show a lost match | Tasks 1–2 suppress that cue and show the coverage limit. |
| Equal arrival times, a late hop or a clock reversal change the story | Tasks 1–2 split by ID and limit nearby evidence to the fixed comparison. |
| Back from page two or a detached control exposes a cleared watch | Task 2 tests every return path and teardown with live callbacks. |
| An interrupted request batch or a partial run counts as a clean pass | Tasks 4–5 bound the driver and verify complete ordered results. |

## Order and baseline

Tasks 1 → 2 → 3 deliver the comparison. Task 4 can run alongside them. Task 5 joins the work before qualification in Task 6. Commit only the files belonging to each task.

On 25 December 2026 the released 0.19.0 code passed `python3 -B tests/candidate.py`, 439 JavaScript tests and 42 Python tests. The two [synthetic examples](../specs/2026-12-25-stage-20-page-activity-design.md#what-a-person-should-see) reproduced the gap for each browser label. See the [Stage 20 validation record](../../stage-20-validation.md) for installed runs.

## Task 1 · Account for every observation and choose the first change

**Files** — Modify `extension/trace-log.js`, `extension/trace-review.js`, `tests/stage19-comparison.test.mjs` and `tests/trace.test.mjs`. Create `tests/stage20-comparison.test.mjs`.

**Interfaces** — Keep `log.mark()` and `log.finishComparison()` boolean. Add `reports` to `log.comparison`, an array of `{kind,api,before,after}` with local ID arrays. Extend `TraceReview.compared(events, comparison)` to return `{state:"missing"}` or `{state:"ok",groups,reports}`. Each projected report is `{kind,api,firstId,before:{ids},after:{ids}}`. Keep the request group shape.

- [x] Write `reports survive an empty request table` with canvas and audio enabled. Write `a changed check with equal starts` with email and test address enabled. Use the Stage 19 start helper pattern and the two design sequences. For the first and second projections respectively assert

  ```js
  assert.deepEqual(first.groups, [])
  assert.deepEqual(first.reports.map(r => [r.api,r.before.ids,r.after.ids]),
    [["toDataURL",[1],[]],["getChannelData",[],[2]]])
  assert.deepEqual(second.reports.map(r => [r.kind,r.before.ids,r.after.ids]),
    [["read",[1],[4]],["call",[2],[5]]])
  assert.deepEqual([second.groups[0].before.ids,second.groups[0].after.ids], [[3],[6]])
  ```

- [x] Run `node --test tests/stage20-comparison.test.mjs`. Expect missing reports.
- [x] Split both sources in `finishComparison` with `id < markId` and inclusive `throughId`. Keep only known kind and API pairs in the [specified order](../specs/2026-12-25-stage-20-page-activity-design.md#1-one-mark-two-sources). Consume each retained ID once in `compared`. Require ascending IDs within each side, unique keys, correct kind, API, period and complete membership through Compare. Return fresh arrays. Preserve request ordering and isolated noncanonical hosts. Add `reports:[]` to the two exact Stage 19 request-only projections.
- [x] Test `all nine APIs`, `different script hints combine`, `empty after Clear` and `reject damaged membership`. Omit, duplicate, reorder, swap sources, substitute an invalid API, split a key or append a future ID. Each damaged result must equal `{state:"missing"}`. Verify tied times split correctly, a later report stays out and serialised comparison data contains no script hint or private test value.
- [x] Add `TraceReview.guide(projection, options)` tests before implementing it. Consume the successful projection and `watch.reviewOptions`. Return `{requests,reports}` with each summary shaped as `{changed,firstId,reason,incomplete}`. Use integer group counts, nullable first ID, nullable reason (`"test"`, `"query"`, `"starts"` or `"reports"`) and a boolean for incomplete enabled query checks. Report coverage belongs to the live warning. Assert

  ```js
  assert.deepEqual(TraceReview.guide(first, options).reports,
    {changed:2,firstId:1,reason:"reports",incomplete:false})
  assert.deepEqual(TraceReview.guide(second, {email:true,test:true}).requests,
    {changed:1,firstId:3,reason:"test",incomplete:false})
  assert.deepEqual(TraceReview.guide(exactThenUnchecked, {test:true}).requests,
    {changed:0,firstId:null,reason:null,incomplete:true})
  ```

- [x] Confirm the missing guide fails. Implement the [priority and tie rules](../specs/2026-12-25-stage-20-page-activity-design.md#2-help-the-reader-choose-where-to-start) without changing table order. Test exact → hash, both → exact, negative → skipped, incomplete test with complete email check, disabled checks, one-sided starts, unequal totals and ties. Count each qualifying group once.
- [x] Run `node --test tests/trace.test.mjs tests/stage1[789]-*.test.mjs tests/stage20-*.test.mjs`. Require all green. Commit `Compare marked page reports and identify supported changes`.

## Task 2 · Open either table, inspect nearby evidence and return

**Files** — Modify `extension/trace.html`, `extension/trace.css`, `extension/trace.js`, `extension/trace-review-view.js` and the controller harness in `tests/stage17-review.test.mjs`.

**Interfaces** — Use `#comparisonGuide`, `#reportRows` and the existing `#comparisonRows` for requests. The unique `firstId` works across both sources. Keep `openComparison(comparison, firstId, side)` and `restoreComparison(firstId, side)` with `"before"` or `"after"`. Reuse `TraceReview.nearby(events, anchorId, throughId)`, `TraceReview.steps` and `showRow(id, panel, throughId, markId)`.

- [x] Write `email read under Requests` in the existing `trace` harness with email enabled. Seed one email signal before marking and no requests. Write `skipped check gives no disappearance cue`. Check the warning and the absence of an equality claim and request suggestion.

  ```js
  ui.mark.onclick()
  assert.equal(ui.finish.textContent, "Compare activity")
  ui.finish.onclick()
  assert.equal(ui.comparisonRows.querySelectorAll("[data-period]").length, 0)
  const before = ui.reportRows.querySelector("[data-period=before]")
  before.onclick()
  assert.equal(ui.filter.value, "request")
  assert.equal(ui.traceReview.querySelector("[data-row]").dataset.row.toString(), "1")
  ```

- [x] Run `node --test tests/stage17-review.test.mjs` and confirm the new report controls are missing.
- [x] In `showComparison` set the title, hint and finish label from `email || canvas || audio`. Keep **Before and after the mark** for a finished result. Render actual durations, scope, distinct off and empty states, warnings and both named tables. Keep breakdowns and zeros as text. Show at most one guide link per source with the counts behind its selection. Focus the corresponding row heading with `tabindex="-1"`. Verify request guidance still works when page reports are off.
- [x] Extend `active`, `draw` and `item` for both group types. Add one optional `state.context` holding the primary detail ID, return focus key and original page positions. Nearby uses that primary ID with the frozen cutoff. Give context its own page positions. Reuse report lists, destination groups and redirect steps. Show local ID, period and signed offset for nearby observations. Omit script hints from comparison lists. Allow one nearby jump only from a primary detail. Keep steps exclusive to requests. Label steps outside the window. Keep Refresh exclusive to independent reviews.
- [x] Test `window spans the mark` with offsets −5,001, −5,000, 0, +5,000 and +5,001 ms and a post-Compare tie. Expect just the middle three. Test reversed and missing clocks, calls without requests, requests without reports, a cross-mark redirect and a later hop. Expect **Could not compare times** only for invalid timing. Preserve primary detail, bounded frequency and steps. A late status change updates evidence in place.
- [x] Extend `validComparison`, `updateDestinations`, `restoreComparison` and teardown to guard both tables and the guide. Test `21 reports then Back` through detail, nearby group, request, steps and step detail. Back restores each invoking control. Close restores the count, timeline filter, selection and scroll position. Disable competing openers. Test narrow reflow, visible focus and forced colours in Task 3.
- [x] Test `200 then 201`, detached controls and queued callbacks after Reset, Clear, Stop, navigation, expiry, permission loss, disconnect, tab closure and replacement. Require both tables, guide and review to disappear. Check address rotation on Clear, unchanged watch deadline and continued cap warnings. A later warning updates coverage without changing period counts or selected groups.
- [x] Run `node --test tests/stage1[789]-*.test.mjs tests/stage20-*.test.mjs tests/trace.test.mjs tests/stage8-repeat.test.mjs`. Require all green. Commit `Review marked reads, calls and nearby requests with keyboard return`.

## Task 3 · Prove the distinction in installed extensions

**Files** — Create `tests/stage20-review.js`. Modify `tests/firefox.py`, `tests/chrome.mjs`, `tests/stage19-review.js`, `tests/stage18-review.js` and `tests/stage20-comparison.test.mjs`. Reuse `tests/fixture.py` unchanged.

**Interfaces** — Evaluate `async function pageActivity({task, exercise, secrets, legacyFirefox = false, boundary = 0})` in the Trace tab. Mark returns the last visible local row number for the next test step. Other checks return `true` or throw a fixed diagnostic. Use `start`, `mark`, `compare`, `inspect` and `erased` for exercises `reads`, `address`, `redirect`, `quiet` and `off`. Drivers own the page actions and independent receiver counts.

- [x] Add the three [pilot exercises](../../stage-20-pilot.md) after Stage 19 in both focused and full drivers. Restrict older request selectors to `#comparisonRows`. Run the [focused commands](#candidate-checks) with the archived 0.19.0 Firefox ZIP and each corresponding Chromium archive unpacked in a temporary directory passed via `--addon`. Require a failure at the missing Stage 20 controls in each browser. Keep diagnostics free of test values.
- [x] Exercise `#read` before and `#readAudio` after with only canvas and audio enabled. Require report counts 1 → 0 and 0 → 1 and zero browser starts. Test both off and enabled-but-quiet states separately. Use a fresh watch for each case.
- [x] Exercise `#readMarker` then `#sendMarker` using the same fictional address. Set the fixture field without reading it back. Wait for each page result and for the corresponding timeline rows before marking or comparing. For one localhost GET each way, expect a checked negative then an exact match. Require email and fetch reports on both sides. Compare IDs with the actual timeline because extra reads are possible. Verify the page’s independent response check. Never use the image counter as evidence for these GETs.
- [x] Exercise `#keepMarker` then `#stripMarker`, reinserting the same address after the first action. Check 307 → 200 steps in each period and the second host’s changed result. Read `/review-counts` and `/review-hash-counts` separately immediately around each action. Assert the following in marked, unmarked, hashed order.

  ```js
  assert.deepEqual(keepDelta, [1,0,0])
  assert.deepEqual(stripDelta, [0,1,0])
  assert.deepEqual(secondHostChecks, ["exact","none"])
  ```

- [x] Follow both directions, including Back and Close. Check observed offsets against the actual window. Use controlled timestamps for boundary assertions. Verify 320 CSS pixels, 200% zoom, keyboard focus, Chromium forced colours and print, Firefox print rules and the Firefox 140 warning. Audit DOM, attributes, diagnostics, storage, history, signed snapshots, printed receipts, exports and imports. Permit the generated value only in its intended Trace input. Seed a nested comparison record in each store and require rejection without banning unrelated keys named `reports`.
- [x] Build temporary packages from the working sources in an isolated copy using the current version. Require the three focused drivers to pass there. Emit `Verified Stage 20 <browser> page activity` exactly once after Stage 19 only on successful full runs, using lowercase `firefox`, `chrome` or `edge`. Verify the full path in Task 6. Commit `Exercise page activity against local browser and receiver observations`.

## Task 4 · Diagnose the two Windows failure paths

**Files** — Modify `tests/stage12.mjs`, `tests/stage12-action.test.mjs`, `tests/chrome.mjs` and `tests/firefox.py`. Reuse `tests/stage12-probe.mjs`. Create `tests/eviction.js` and `tests/eviction.test.mjs`.

**Interfaces** — A self-contained `async function evictionBurst(count)` for the disposable fixture returns `null` on success or `"fetch"`, `"status"`, `"body"` or `"timeout"`. Load as in the shared review drivers. Keep `installActionProbe()` unchanged. No extension changes in this task.

- [x] Exercise the [two distinct risks](../../stage-19-validation.md#what-happened-on-the-earlier-attempts) with controlled failures. Test `one tick still withdraws both findings` and `four requests at most`. Supply simulated rejection, HTTP 500, malformed response, interrupted body and timeout independently. Require the exact reason and no subsequent batch. Simulate a stalled driver separately and require a bounded failure. Run `node --test tests/eviction.test.mjs tests/stage12-action.test.mjs`. Expect the missing helper.
- [x] Extract the existing Stage 12 loopback `/hits` transport. Use `no-store`, four concurrent requests at most, five-second individual aborts, HTTP 200 and consumed numeric response bodies. Enforce a 20-second deadline per burst including Playwright evaluation or Marionette command. Fail the run on timeout. No automatic retry. Expose only `Stage 12 eviction <reason>` or `Repeat eviction <reason>` with the four reasons above plus `driver`, `discard` or `withdrawal`.
- [x] Check exact counts and remaining controls at every step. Wait for the complete discard number independently of earlier warnings. For the repeated address exercise start with the actual three links. For every loss require Inconclusive and exactly `links.slice(dropped)`. Retain Firefox 140’s limited verdicts.

  | Exercise | Initial rows | Additional bursts | Retained at each checkpoint | Discarded | Remaining evidence after loss |
  | --- | ---: | --- | --- | --- | --- |
  | Action comparison | 10 | 190, 1, 9 | 200 each | 0, 1, 10 | No findings, picker, detail or step links |
  | Three-pass address comparison | 3 | 197, 1, 1, 1 | 200 each | 0, 1, 2, 3 | 2, 1, 0 original links |

- [x] Use the existing action probe on Chrome as well as Edge. Retain browser identity checks. Measure the first positive lead during each real period. Preserve rejection at 1 ms. Require one deliberate future start, withdrawal of both findings and a fresh clean comparison. Restore every test hook. A real warning must fail the clean exercise.
- [x] Repeat both Node tests and `python3 -B tests/stage12.py --browser all` against matching disposable builds. Require the expected deliberate warning and clean recovery on both Chromium browsers. Verify the repeat exercise in all full drivers in Task 6. Commit `Bound eviction checks and record Chrome action timing safely`.

## Task 5 · Verify the candidate and the complete Windows run

**Files** — Modify `tools/windows.py`, `tests/test_windows.py`, `tests/packaging.test.mjs`, `tests/candidate.py`, `extension/manifest.json` and `chrome/manifest.json`. Rename `.github/workflows/stage-19-windows.yml` to `.github/workflows/stage-20-windows.yml`. Build the three `output/transparency-engine-0.20.0-*.zip` files.

**Interfaces** — Add `verify_stage20(browser, track, live)`. Keep `verify_live(browser, track, search, live)` as the saved and full pair check. Validate the Stage 12 log separately and compare the launched version across all three. Raise `ValueError` for invalid evidence.

- [x] Write `test_stage20_requires_one_ordered_full_run` for all three browsers. Test `verify_live` with full and truncated results, reordered, duplicated, suffixed, mixed, focused and spliced logs, mismatched versions and extra banners. Update the Stage 19 test to check its own verifier separately. Change the expected candidate to 0.20.0. Run the Node packaging test and Python discovery below. Expect version and verifier failures.
- [x] Verify a single candidate and ordered Stage 16 tab protections, 17 live trace review, 18 watch destinations, 19 marked requests and 20 page activity. Replace the single-digit range that misses Stage 20. Reject live milestones in the saved log. Require successful process exit. Keep old verifier regression cases.
- [x] Test the Chromium timing sequence in order, including the injected lead, withdrawal, fresh clean result and full Stage 12 success. Reject duplicates, real warnings and missing stages. Restrict lead buckets to `1ms`, `2-5ms`, `6-20ms` and `over20ms`. Allow only exact public milestones and fixed diagnostic reasons through `report`. Preserve Firefox’s separate minimum and full expectations.
- [x] Update the workflow name, branch guard, paths and concurrency for `codex/stage-20`. Watch both candidate and previous ZIPs. Preserve eight `windows-2025` jobs, 35 minutes, read-only contents, `fail-fast: false`, browser pins and the separate Chrome 159 observer replay when current differs. Test the packaging assertions with `node --test tests/packaging.test.mjs`.
- [x] Change only manifest versions. Pin [the three 0.19.0 reference hashes](../../stage-19-validation.md#package-verification). Build twice and compare hashes. Require identical bytes per target, exactly 48/55/55 files in Firefox/Chrome/Edge, unchanged permissions and MIT terms. Reject a missing, altered, extra or previous archive in a disposable copy.
- [x] Run [candidate checks](#candidate-checks). Require all suites green, lint clean and no full milestone in focused runs. Commit `Verify Stage 20 release candidates and ordered desktop evidence`.

### Candidate checks

Use [desktop setup](../../chrome.md#build-and-test) and point `FIREFOX`, `CHROMIUM` and `MSEDGE` to the intended builds.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
sha256sum output/transparency-engine-0.20.0-*.zip
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.20.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
```

## Task 6 · Qualify all three builds and record what remains open

**Files** — Create `docs/stage-20.md`, `docs/stage-20-validation.md`, `docs/screenshots/stage-20-reads.png` and `docs/screenshots/stage-20-comparison.png`. Update `README.md`, `docs/chrome.md`, `docs/edge.md`, `docs/privacy.md`, `docs/tracing.md` and `docs/stage-20-pilot.md`. Keep earlier results intact.

| Browser | Linux | Hosted Windows |
| --- | --- | --- |
| Firefox | 140, 153, current | 140, 153, current |
| Chrome for Testing | 145, 151, current | 145, current |
| Microsoft Edge | 145, 159.0.4402.55, current | 145, 159.0.4402.55, current |

- [x] Use the [Stage 19 reproduction commands](../../stage-19-validation.md#reproduction) with 0.20.0. Run focused, saved keyboard and full drivers on every Linux build. Include current Stage 11, 12, 14, observer and Chromium restore checks, Stage 12 on remaining Chromium builds and both Edge 159 digest recovery runs. Check Firefox 140 keeps all eight quick and five controlled verdicts Inconclusive.
- [x] Record one successful full run per configuration on identical final ZIPs. Use 100 protection cycles on current builds and pinned Windows Edge, one elsewhere. Exclude focused, synthetic, interrupted and repeated runs from totals. Report every attempt separately. Preserve 24 quick observations with 21 receiver checks and 25 controlled passes with 24 receiver checks per full run.

  | Expected across complete runs | Linux · 9 | Windows · 8 |
  | --- | ---: | ---: |
  | Protection cycles | 306 | 404 |
  | Observer cases / receiver checks | 72 / 63 | 192 / 168 |
  | Stage 18 hashes | 27 | 24 |
  | Stage 19 marked / unmarked / hashed | 27 / 9 / 18 | 24 / 8 / 16 |
  | Stage 20 marked / unmarked / hashed | 9 / 9 / 0 | 8 / 8 / 0 |

- [x] Write the local guide with fictional examples, evidence limits and screenshots of the two comparisons. Keep the generated input outside the capture. Record versions, ZIP hashes, regressions, corrections, failed attempts and pending checks. Run `git diff --check` and recheck all links. Commit `Document Stage 20 comparisons and local validation`.
- [x] Verify the [hosted jobs, package hashes and retries](../../stage-20-validation.md#windows-verification) against the tested commit. All eight Windows configurations passed, six on their first attempt. The reliability goal remains open until two consecutive independent matrices pass on their first attempts with identical ZIPs.
- [ ] Track [physical Windows 11 checks and the Australian comprehension pilot](../../stage-20-pilot.md#controls-and-rollout) separately. Require at least five scored attempts per task, 80% unaided and no critical misinterpretation. Record only aggregates. Leave unperformed checks pending.
