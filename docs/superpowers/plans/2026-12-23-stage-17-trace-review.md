# Stage 17 · Live Trace review implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Check off steps only after verification.

**0.17.0 candidate** · [Local test record](../../stage-17-validation.md) · [Windows results](../../stage-17-validation.md#windows-verification) · Hands-on checks remain pending.

**Goal** — Let someone review every nearby observation in either direction and see exactly where a generated address matched along a redirect, without turning proximity into a claim of transmission.

**Architecture** — Add two shared modules to the ordinary Trace tab. One projects the existing in-memory log into row references and per-step observations. The other owns the review UI and navigation. Keep capture, signed records, protection decisions and the request-only experiments unchanged.

**Tech stack** — Native JavaScript, HTML, CSS, Manifest V3, Node 22+, Python 3.9+, Marionette, Playwright and the existing Windows runner.

**Spec** — [Design and worked example](../specs/2026-12-23-stage-17-trace-review-design.md) · [Pilot and acceptance script](../../stage-17-pilot.md) · [Stage 16 baseline](../../stage-16-validation.md)

## Global constraints

- Proposed 0.17.0 for Firefox desktop 140+, Chrome and Microsoft Edge 145+. Firefox without document identity retains its coverage warning. Keep Firefox 153 as a separate test target. Test actual Edge in addition to Chrome.
- Start implementation from Stage 16 plus the [store notice update](https://github.com/DJW1080/Transparency-Engine/commit/011d27f85f525338c2fbd1bc0a75a705e0b929e4) on a new `codex/stage-17` branch. Preserve the three 0.16.0 ZIPs, MIT notices and store submissions. Planning makes no release or branch change.
- Keep 5 minutes, 200 rows, 1,000 page reports, 8,192 characters for URL checks and 20 entries per review page. The inclusive ±5,000 ms range uses Trace arrival times only. Do not relax the separate experiment timing guards.
- No additional permissions, runtime dependencies, website requests, hooks, raw values, remote code, persistence, rule changes or signed schema changes. Only the local test server simulates a redirect. Retain the separation between the two sources in every screen.
- Use [the desktop setup](../../chrome.md#build-and-test). A rebuild means running `python3 -B tools/package.py`, then the same command with `--chrome`, then with `--edge`. Run the browser drivers in disposable profiles. Never publish test URLs, addresses, keys or raw traces.

## Build order

1. Settle the evidence rules first. Tasks 1 and 2 must reproduce the hidden sixth request and separate the two redirect outcomes. Task 3 can run independently.
2. Connect the ordinary Trace tab once, then apply the same checks in all three installed browsers. Tasks 4 and 5 depend on the evidence tests and the controlled receiver.
3. Qualify the candidate in task 6. Keep automated results, physical desktop checks and participant understanding separate. A passing build alone cannot settle the latter two.

## Review focus

| Failure that could mislead someone | Test that must catch it |
| --- | --- |
| The sixth request is hidden or a filter changes a count | Tasks 1, 4 and 5 · seven-request example and read-only filter |
| A simultaneous report appears to prove who sent a value | Tasks 1 and 4 · tied timestamps, independent copy and unrelated counter |
| A match at one redirect leaks to another step or retry | Tasks 2, 3 and 5 · keep, strip, gap, cache, same-host retry |
| An old button reveals the wrong row after new activity | Tasks 4 and 5 · delayed callbacks, cap, Clear and a new watch |
| A live marker becomes part of a record or an automated log | Tasks 5 and 6 · print, storage, export and sentinel rejection |

## File responsibilities

| Area | Work |
| --- | --- |
| Shared evidence | Create `extension/trace-review.js` and `tests/stage17-review.test.mjs`. Read existing `TraceLog`, `Policy`, `RequestInspector` and `RequestEvidence` data. |
| Shared screen | Create `extension/trace-review-view.js`. Wire `extension/trace.html`, `extension/trace.css` and `extension/trace.js`. Keep review state out of both background implementations. |
| Controlled evidence | Extend `tests/fixture.py`, create `tests/test_stage17_fixture.py` and `tests/stage17-review.js`, and extend `tests/firefox.py` and `tests/chrome.mjs`. The shared browser exercise stays outside the packages. |
| Packaging and validation | Update both manifests, `tools/package.py`, `tests/packaging.test.mjs`, `tests/candidate.py`, `tools/windows.py` and `tests/test_windows.py`. Adapt the Stage 16 workflow to Stage 17. |

## Task 1 · Find all retained neighbours from either starting point

**Files** — Create the shared evidence module and Node test above.

**Interface** — `TraceReview.nearby(events, anchorId, throughId)` returns a fresh plain object. Its `state` is `ok`, `missing` or `clock`. Success adds `groups`, `reads`, `calls` and `total`. A group is `{host, refs, checks}`. Each reference is `{id, deltaMs}` with a signed integer relative to the anchor. Checks count `exact`, `none`, `skipped`, `off` for testHint and an independent `possibleEmail` count. Return only the relevant side and empty arrays for the others. Never return event objects.

- [x] Import the same prerequisites as `tests/trace.test.mjs` and the new module. Use the spec table for the first eight rows. Row 9 is a script call tied with row 8, outside the first review’s cutoff.

```js
const image = id => ({
  id, time:20000 + (id - 1) * 100, kind:"request", host:"media.test",
  method:"GET", type:"image", chain:id, hop:1, outcome:"completed",
  status:200, testHint:"none"
});
const worked = [
  {id:1, time:20000, kind:"read", api:"email", script:""},
  ...[2, 3, 4, 5, 6].map(image),
  {...image(7), outcome:"redirected", status:307, testHint:"exact"},
  {...image(8), host:"cdn.test", chain:7, hop:2},
  {id:9, time:20700, kind:"call", api:"fetch", script:""}
];

test("the sixth request is visible", () => {
  const r = TraceReview.nearby(worked, 1, 8);
  assert.equal(r.total, 7);
  assert.deepEqual(r.groups.map(g => [g.host, g.refs.length, g.checks.exact]),
    [["media.test", 6, 1], ["cdn.test", 1, 0]]);
  assert.deepEqual(r.groups[0].refs.at(-1), {id:7, deltaMs:600});
});
test("a request can have earlier reports and a tie", () => {
  const r = TraceReview.nearby(worked, 8, 9);
  assert.deepEqual(r.reads, [{id:1, deltaMs:-700}]);
  assert.deepEqual(r.calls, [{id:9, deltaMs:0}]);
  assert.deepEqual(r.groups, []);
  assert.deepEqual(TraceReview.nearby(worked, 8, 8).calls, []);
});
```

- [x] Add boundary assertions for −5,001, −5,000, 0, +5,000 and +5,001 ms. Expect only the middle three. Assert a missing, duplicate or post-cutoff anchor gives `missing`, and a non-finite or decreasing clock gives `clock`. Assert exact matching never depends on a page report. Include a request with both hints, a skipped check and an unchecked request.
- [x] Run `node --test tests/stage17-review.test.mjs`. Require a missing-module failure before production work.
- [x] Implement the pure projection. Scope to retained IDs through the cutoff, reject invalid ID order, then check timestamps before filtering. Separate read/call rows from browser rows. Use exact stored hosts only when `Policy.canonicalHost(host) === host` and nonempty. Give each unsupported host its own group with null host and its original row ID. Preserve row order and sort groups as specified. Keep ordering, labels and frequency independent of match strength.
- [x] Test frozen input, subdomains, IPs, unsupported hosts, ties and 199 candidates with distinct groups. Re-run the Node file and require all passing. Commit the pure review and its tests.

## Task 2 · Inspect a redirect one step at a time

**Files** — Extend `extension/trace-review.js` and `tests/stage17-review.test.mjs`.

**Interface** — `TraceReview.steps(events, requestId, throughId)` accepts a local Trace row ID, never a webRequest identifier. Return `{state, steps, nextUnknown}`. Each step is `{id, hop, missingBefore, test, query}`. Test values are `exact|none|skipped|off`, query values are `possibleEmail|none|skipped|off`. Use `state: "unavailable"` with empty steps for invalid input. Request detail rendering resolves outcomes directly from each original row.

- [x] Start with a red test using the existing `TraceLog.create`, `network` start/redirect/complete calls and a 307 → 200 pair in `worked`. Require identical results starting from either hop. Add the following fixed assertions.

```js
test("only the first query matched", () => {
  const chain = TraceReview.steps(worked, 8, 8);
  assert.deepEqual(chain.steps.map(s => [s.id, s.hop, s.test]),
    [[7, 1, "exact"], [8, 2, "none"]]);
  assert.equal(chain.nextUnknown, false);
  assert.equal(TraceReview.steps(worked, 7, 7).nextUnknown, true);
  assert.equal(TraceReview.steps(worked.slice(7), 8, 8).steps[0].missingBefore, true);
});
```

- [x] Verify `node --test tests/stage17-review.test.mjs` fails for absent `steps`. Add separate rows for a same-host retry, a second chain on the same host, a cached 307, a failed follow-up, a 3rd hop with a missing 2nd and an outside-window step.
- [x] Select only request rows through the cutoff with the exact same positive safe integer `chain`. Require strictly increasing positive safe integer hops in log order and a redirect outcome before each further observed step. Flag gaps without synthesising rows. Reject duplicates, reversal and contradictory non-redirect predecessors. A terminal redirect means next step unknown. No timestamp is required for this grouping.
- [x] Verify skipped, absent and negative hints never turn into hits. With URL checks off, both fields must be `off`. Assert serialised results exclude fields such as `_request`, `_pending`, raw URLs, address values and script strings. Run `node --test tests/stage17-review.test.mjs tests/trace.test.mjs tests/stage11-trace.test.mjs`. Commit when green.

## Task 3 · Create a controlled redirect with independent evidence

**Files** — Extend `tests/fixture.py`. Create `tests/test_stage17_fixture.py`.

**Interface** — Add **Run both checks** (`#reviewPair`), **Keep address on redirect** (`#keepMarker`) and **Remove address on redirect** (`#stripMarker`) alongside `#readMarker` and `#sendMarker`. Use a separate image and `#redirectResult` for completion. Expose aggregate counts on the loopback test server only. No browser extension route, test listener or special permission.

- [x] Write Python tests against `serve()` on its ephemeral port. Use a non-auto-following client. Assert a generated marker sent to `localhost /review-keep` and `/review-strip` gives HTTP 307 to the same server port on `127.0.0.1 /review-end`. Expect the same single decoded `probe` only for keep. Request each target and assert a 200 image response. Require one marked and one unmarked arrival. Reject a real-looking address, malformed token, duplicate parameter, extra parameter, wrong host and non-GET. Run `python3 -B -m unittest discover -s tests -p 'test_stage17_fixture.py'`. Expect a missing route.
- [x] Implement a fixed-destination 307 with no-store, no-referrer and no redirects to user input. Reuse the existing generated-address format check. Reject all other input before issuing the image request. Clear the fixture field after reading. Protect counters with the server lock. Compare the terminal value with the expected token inside the test only, using a transient digest if needed, then erase it. Expose only aggregate outcomes to the test driver. Keep existing image counts, request logs and original cases unchanged.
- [x] For **Run both checks**, await `checkMarker(false)` then `checkMarker(true)` in a single click. Disable duplicate activation until done. Keep the original buttons. Use a separate synthetic log in the test harness for the seven-request example, so the test does not depend on seven browser callbacks arriving on time.
- [x] Repeat the Python tests. Require the two local outcomes and no marker or digest in output. Commit the test fixture and its contract together.

## Task 4 · Integrate one accessible review into ordinary Trace

**Files** — Create `extension/trace-review-view.js` and `tests/stage17-review.js`. Modify `extension/trace.html`, `extension/trace.css`, `extension/trace.js`, `tools/package.py`, `tests/packaging.test.mjs`, `extension/manifest.json` and `chrome/manifest.json`. Connect the test helper in `check_trace` and `checkTrace` in the respective browser drivers.

**Interface** — `TraceReviewView.create(root, {read, showRow, restore})` returns `{open, update, close}`. `read()` returns the active session or null. `open(anchorId, mode)` accepts `nearby` or `steps`. `showRow(id)` displays original details without changing the filter. `restore(anchorId)` restores selection and focus. The caller invokes `update()` during render and `close()` on reset. Keep all review state per watch.

- [x] Add shared driver assertions against the original 0.16.0 packages. For this initial failure check use the task 5 commands with the Firefox filename set to 0.16.0. With email reports and generated-address checking enabled, select a read with the Reads filter. Use **Run both checks**. Require the new button in `#details`, both same-host requests in `#traceReview`, only one exact match and faithful Back navigation. From the exact request require separate Reads and Script calls groups. Assert the counters remain unrelated. Run the three live drivers in task 5 and confirm the first new assertion fails on all three. Keep the existing no-hooks test independent.
- [x] Bump both manifests to 0.17.0 before rebuilding. Add just the two modules to `SHARED` and load after `trace-log.js` before `trace.js`. Assert the scripts are identical across targets and loaded in order. Update packaging test counts from 46/53/53 to 48/55/55 including LICENSE. Preserve all other files, fields, browser labels and permissions.
- [x] Add a labelled `#traceReview` section inside `#live` beside the existing details panel. Keep up to five quick links, show their count against all eligible rows and provide the new buttons from the spec. Reuse task 1 for both the valid preview and full view. Preserve the preview’s nearest-first order with ID ties. Disable timing links when timing is unavailable. Retain existing query detail, host and evidence language. Show the same Trace row number on the original timeline entry, in its details and in the review. Use text nodes and local numeric IDs. Do not call the filter-resetting `select(id)` for review links.
- [x] Bind the view only where `!session.action && !session.repeat`. Capture the five booleans `session.reviewOptions = {email, canvas, audio, query, test}` at Start to distinguish disabled checks. Keep the anchor ID, cutoff, dropped count, mode, group/row page, originating control and selected ID as bounded session-local state. Do not copy events. Provide Refresh, Back and Close. Use a single level of redirect drill-down with a return to the originating request. Keep the original filter throughout. Selecting another timeline row or changing the filter discards the prior review.
- [x] Keep `#traceReview` outside the subtree rebuilt by `showDetails`. Render up to 20 entries per page, with explicit page buttons. Preserve actual focus when outcomes update. Give each original row a named button and reuse `RequestInspector.outcome`, `RequestEvidence.stages` and `RequestEvidence.delivery`. Distinguish a zero match from no eligible rows, disabled or skipped checks and lost coverage. Follow the worked example copy.
- [x] On every interaction verify watch identity, review identity, expiry, row existence and the unchanged dropped count. A new start offers Refresh, without reordering. If a gap makes links stale, remove them before navigation. Stop and Clear must also remove detached handlers and review text. Run `node --test tests/packaging.test.mjs tests/stage17-review.test.mjs`, rebuild and rerun the three drivers. Commit the shared UI with passing navigation checks.

## Task 5 · Prove the limits in all three browsers

**Files** — Extend `tests/stage17-review.js`, `tests/firefox.py`, `tests/chrome.mjs` and the Node review tests. Create the external `tests/stage17-synthetic.js` helper. Use the [pilot fixtures](../../stage-17-pilot.md). Fix only reproducible issues in the owning modules.

- [x] Exercise the seven-request example with a controlled in-memory clock and immutable inputs. Mount the real review component with a synthetic session in an isolated test document. Allow the facilitator to pause before interaction and teardown, solely in the external driver. For real loopback tests make each burst from one fixture action, without relying on human speed. Verify both directions, row and group 21, unknown hosts, ties, 5,000/5,001 ms, disabled options, same-host false leads and conditional exact matching. Check the original links and filter after Back.
- [x] Run keep and strip in fresh watches. Check the browser’s two step-specific outcomes against the separate local receiver. Include one incomplete chain, cached response and a late completion. Never promote a match to proof of delivery. Software should show a coverage gap if a step is missing. The controlled positive test still requires both steps on supported full-coverage runs.
- [x] With a review open, add a start, refresh, then discard a row at 201 and invoke an old button. Require no stale evidence. Check partial access, document mismatch, the 1,000-report cap, Clear and address rotation, timeout, navigation, permission loss, popup stop, tab closure and a different session reusing an ID. Verify no review entry in action or repeat modes. Exercise worker restart on Chromium. Preserve the existing Firefox 140 fallback and prove correct identity filtering on 153+.
- [x] Assert keyboard focus, narrow layout, explicit partial states and accessible labels. Check that printing hides the live area. Search storage, rendered review, exported JSON, standalone and imported views and captured logs for unique fixture sentinels. Exclude the existing isolated address input from review DOM checks. Compare before and after with unrelated ordinary metadata allowed. No review token or extra extension-initiated request may appear.
- [x] Rebuild, then run each driver below. After the checks succeed once per live suite emit exactly `Verified Stage 17 firefox live trace review`, substituting `chrome` or `edge` in the matching driver. Keep all earlier success markers and assertions. Commit the tests and any verified fixes.

```sh
python3 -B tests/firefox.py --addon output/transparency-engine-0.17.0-firefox.zip
node tests/chrome.mjs --rounds 1
node tests/chrome.mjs --edge --rounds 1
```

## Task 6 · Qualify the candidate and decide on release

**Files** — Update packaging and validation files listed above. Rename `.github/workflows/stage-16-windows.yml` to `stage-17-windows.yml`. Update `README.md`, `docs/tracing.md` and `docs/privacy.md`. Create `docs/stage-17.md` and `docs/stage-17-validation.md`. Record only aggregate pilot results.

- [x] In `tests/test_windows.py` require `verify_stage17(browser, track, live)` to reject absent, duplicate, mixed-browser, malformed, wrong-version and extra-text result lines. Test the public log filter rejects appended private text. Run `python3 -B -m unittest discover -s tests -p 'test_*.py'` before implementation and observe the missing verifier.
- [x] In `tools/windows.py` set candidate 0.17.0 and the branch guard to `codex/stage-17`. Reuse `verify_candidate` and require the single exact task 5 marker on the same live log as `verify_stage16`. Update the allowlist and Windows tests. Scope the new workflow, paths and concurrency to Stage 17, its exact base and new ZIPs. Preserve the existing eight jobs and timing checks.
- [x] In `tests/candidate.py` compare 0.17.0 to 0.16.0. Allow only the exact two added scripts in the inventory delta, check all expected bytes and reject missing, extra and altered archives. Rebuild twice. Require identical SHA-256 for each browser across builds, counts 48/55/55, intact 0.16.0 checksums and no manifest changes except version.
- [x] Run every [baseline reproduction command](../../stage-16-validation.md#reproduction) with candidate 0.17.0 and reference 0.16.0. Require no failures in the full Node and Python suites, successful lint and all earlier browser controls. Record actual counts, versions, gaps, receiver outcomes and first failures, including later successful retries. Confirm the coverage in the pilot guide. Keep the earlier Edge timing and Chrome observer investigations open until explained.
- [x] On a requested [Windows run](../../stage-17-validation.md#windows-verification), require eight successful configurations with the new marker, 404 protection cycles, 192 observer cases and 168 receiver checks, counted once per successful configuration. Report duplicate builds, failed attempts and outstanding work. Never substitute a different browser’s pass.
- [x] Update the guide, public notice and validation record. Commit the three verified candidate packages with the test record.
- [ ] Complete the physical and participant gates before recommending wider use. Review the actual 0.16.0 store outcomes and any reviewer feedback before preparing updates. Keep GitHub release, store submission and participant recruitment separate from this plan.
