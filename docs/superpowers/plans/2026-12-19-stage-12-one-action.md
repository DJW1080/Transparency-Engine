# Stage 12 · Check one action implementation plan

> For agentic workers, use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Track work with the checkboxes.

**Goal** — Explain which destinations differed during one user-selected action on a single page. Link every count to browser observations and show uncertainty before interpretation.

**Architecture** — One shared comparison module consumes reduced request rows from TraceLog. The Trace tab owns all timing, focus, coverage and rendering state. Use the existing network-only bridge and protection mode query on all three targets.

**Tech stack** — Manifest V3, plain JavaScript, HTML and CSS, Node 22+, Python 3.9+, Marionette, Playwright and GitHub Actions.

**Spec** — [Stage 12 product decisions and acceptance criteria](../../stage-12.md). Start from `v0.11.0` at `1fb77d0`. The implementation is on `codex/stage-12`. See the [validation record](../../stage-12-validation.md) for exact coverage and outstanding checks.

## Global constraints

- Firefox 140+, full comparisons with document identity on 153+. Chrome and Edge 145+. Desktop only.
- Three user-started foreground periods of 10,000 ms each, or 30,000 ms each by explicit choice. Order is Quiet 1, Quiet 2, Action. No click recording, replay or page overlay.
- One main document, one watch, 300,000 ms total, at most 200 retained rows. No clock extension after Clear. Keep the existing permission sets, seven Standard rules, signed format and storage unchanged.
- No new captured content. Retain period membership by Trace row ID in memory only. Never send phase labels, action confirmation, clocks or result groups to background storage, receipts, the page, logs or a server.
- Keep Stage 5's arrival-order marker separate. Preserve the three-pass and five-pass email tests, including their stricter route comparisons. No changes to the independent receiver lab.

## Review focus

1. A request that starts in a quiet period and finishes in the action period must keep its original membership.
2. Equal request counts can hide a failure, HTTP status change, cached redirect or variation between the quiet periods.
3. A delayed start, lost row or unverified document can invalidate an answer already on screen.
4. A user can change tabs or windows before the timer fires. Trace must never steal focus or resume a stale check.
5. A Trace row ID can equal an unrelated shield ID. Only the Trace row may open from the evidence link.

## File responsibilities

| Area | Files |
| --- | --- |
| Pure comparison and interval membership | New `extension/action-check.js`, existing `extension/trace-log.js` |
| Session and presentation | `extension/trace.js`, `extension/trace.html`, `extension/trace.css` |
| Existing read-only interfaces | `extension/trace-bridge.js` network mode, both background scripts' `traceMode`, `extension/identify.js`, `extension/evidence.js` |
| Browser proof | New `tests/stage12-action.test.mjs`, `tests/stage12.py`, `tests/stage12.mjs`, existing Stage 11 fixture and browser suites |
| Builds and Windows | Both manifests, `tools/package.py`, `tests/candidate.py`, `tests/packaging.test.mjs`, `tools/windows.py`, `tests/test_windows.py`, workflow in Task 5 |

### Task 1 · Compare the observations

**Interface** — Create `ActionCheck.compare(events, periods, gap)` in `extension/action-check.js`. Accept retained Trace events, three arrays of numeric Trace IDs and a reason code or null. Return `{gap, hostCount, groups}`. Each group contains `{host, method, type, ids, kind}` with three ID arrays. Empty input yields no groups. Report distinct eligible hosts across the three periods.

- [x] In `tests/stage12-action.test.mjs`, build synthetic request rows and assert the following cases. Each number is a count of completed GET image starts. Use a second host, a different method and a different type to prove separation. For the last test use three rows with the same host and count.

```js
assert.equal(classifyCounts(0, 0, 1), "actionOnly")
assert.equal(classifyCounts(0, 1, 2), "varied")
assert.equal(classifyCounts(1, 1, 0), "quietOnly")
assert.equal(classifyCounts(1, 1, 3), "count")
assert.equal(classifyCounts(1, 1, 1), "same")
assert.equal(classifyOutcomes("completed", "completed", "failed"), "outcome")
```

- [x] Run `node --test tests/stage12-action.test.mjs`. Confirm the missing module fails first. Add negative cases for an omitted ID, a duplicate ID, a non-request row, method OTHER, unrecognised host, incomplete coverage and a pending row. Assert no stale positive label in each affected group.
- [x] Build keys from exact host, method and resource type. Reject inconsistent ID sets as a run-wide gap. Mark unsupported patterns inconclusive individually. Use sorted multisets of `RequestInspector.outcome(event)` as in `extension/compare.js`. Preserve duplicates. Compare quiet periods first, then apply the spec table in order. Sort by actionOnly, count, outcome, quietOnly, varied, pending, inconclusive, same, then host, method and type. Never copy a full event into the result.
- [x] Add equal-count cases for HTTP 200 versus 404, cached redirects, reordered responses and mixed endpoint labels. Assert every contributing ID appears exactly once. Re-run the test and require all cases to pass.
- [x] Add only `action-check.js` to `tools/package.py` SHARED. Check shared bytes in `tests/packaging.test.mjs`. Move both manifests and `tests/candidate.py` to 0.12.0 with 0.11.0 as the reference. Require exact source bytes, a version-only manifest difference and precisely this one inventory addition. Rebuild only the new version and run `node --test tests/packaging.test.mjs` plus `python3 -B tests/candidate.py`. Commit the model, tests and packaging changes together. Keep interim ZIPs local until Task 5.

### Task 2 · Attribute a request start to one period

**Interface** — Add `ActionCheck.create(durationMs)` returning `begin(epochMs, monotonicMs)`, `observe(id, startMs, receivedMs)`, `end(epochMs, monotonicMs)`, `invalidate(reason)`, `result(events)` and `erase()`. Begin and end return success booleans. Result is null until three periods close, then returns the Task 1 comparison. An early abort returns an inconclusive reason without a three-period comparison. Keep gaps such as missing document identity visible during collection. Pass this object as optional `action` to `TraceLog.create`. Make `action` and `repeat` mutually exclusive.

- [x] Extend `tests/stage12-action.test.mjs` using fake clocks as in `tests/stage10-baseline.test.mjs`. Expect a start at 1,100 ms within a 1,000–11,000 ms period to remain there when it completes at 23,000 ms. Expect no membership for a start between periods. Reject a second begin, fourth period, invalid duration, early end, exact millisecond boundary, non-finite or future timestamp, backwards clock and a late start delivered after a verdict.
- [x] Run `node --test tests/stage12-action.test.mjs` to see the missing interval interface fail.
- [x] In `extension/action-check.js` set a fixed deadline at begin. Use the floored browser start with strict interior bounds. Never extend the interval to a delayed callback. Reject a clock reversal or a wall versus monotonic elapsed difference over 1,000 ms. Record a delayed in-period start against its original period for inspection but withdraw the verdict. Keep the first gap until Clear. Distinguish invalid, future, boundary, late and clock-order errors without exposing timestamps. Never infer a start from response time or callback order.
- [x] In `extension/trace-log.js` route eligible starts from `network(d, phase)` to `observe` before `add` using the next Trace ID. Flag a missing document identifier before the existing early return. Exclude other known documents, private tabs, other frames and main-frame loads. Disable read, query, email and generated-address options for action mode. Reuse existing redirect and completion handling. On eviction invalidate and remove all count links. On clear or erase discard interval state and resample identity for the fresh check.
- [x] Add tests for a response crossing a boundary, redirects counted by step, missing identity, an injected page signal, the 201st row, Clear followed by a fresh check, and a queued post-verdict start. Check `JSON.stringify(result)` for absence of synthetic query, path, request ID, document ID and raw timestamps. Run `node --test tests/trace.test.mjs tests/stage*-*.test.mjs`. Require green results including unchanged marker and email workflows. Commit the interval integration.

### Task 3 · Run one check without losing the watched page

**Interface** — In `extension/trace.js` add a distinct `startAction(durationMs)` entry to the existing session setup. Use `session.action`, `session.generation` and `session.cleanup`. Add `#actionCheck`, `#actionDuration`, `#beginPeriod`, `#actionConfirm` and `#actionResults` to `extension/trace.html`. Load the new script before `trace-log.js`.

- [x] Write first-pass integration cases in new `tests/stage12.py` and `tests/stage12.mjs`. Reuse the isolated Firefox driver and Chromium unpacked launch setup from `tests/stage11.py` and `tests/stage11.mjs`. Start with the watched page in the same focused window as Trace. Assert Check one action can start with every other option off. Confirm missing controls fail against the current builds.
- [x] Use the existing `watch: "network"` port. Keep the normal Start button's validation unchanged. Hide the other experiments during the check. Explain the automatic return and deadline before each start. Show the current site and region status for the three steps. Prevent overlapping runs and refuse a period that cannot fit before expiry.
- [x] Register activation and focus listeners before requesting the tab switch. Start on confirmed activation of the watched tab in the focused original window. Sample `info()`, `fullAccess()` and `traceMode` at each boundary. Require six consistent usable samples. Failed checks, unexpected focus loss, displaced tabs or a timer more than 1,000 ms late invalidate the run. Keep the capture deadline fixed even if rendering is delayed.
- [x] At expiry of a period, return to Trace only if the same session, page and generation are active and the watched tab still has focus in the original window. Treat expected switches separately from interruptions. Never focus a different window. If activation or return cannot be confirmed, leave focus alone and explain the interruption when Trace is opened. Test the switch on each engine before adding detail styling. If a target cannot support this safely, use a manual return on all three and retain the same fixed recording deadline.
- [x] Ask for confirmation of the single manual action after period three. Only an affirmative response with intact coverage can show comparisons. Clear increments the generation, cancels pending work and keeps the five-minute deadline. Stop tears down listeners, timeouts, rows, links and confirmation state. Invalidate late callbacks with `current(session, generation)`. Recheck coverage with every new relevant start, including those ignored for missing identity.
- [x] Rebuild all targets with the commands below. Run `python3 -B tests/stage12.py --browser all` and require three independently started, equal periods, no unrequested foreground switch, and no answer after declining confirmation, navigation, permission loss, Clear, expiry or tab closure. Commit the shared flow and driver coverage.

### Task 4 · Open every destination and its evidence

**Interface** — Implement `showActionResults(session)` and `openActionRows(group, periodIndex, trigger)` in `extension/trace.js`. Reuse `select(id)` and `showDetails(log)` for retained rows. Style in `extension/trace.css`.

- [x] Extend both Stage 12 drivers to use the unmodified shop server from `tests/stage11.py`. In the first two periods do nothing. In the third, check stock exactly once. Assert two 0 / 0 / 1 patterns, one GET image on 127.0.0.1 and one GET fetch or XHR on localhost. Require one arrival for each at the receiver. Check Firefox 140 separately for inspectable rows and **Inconclusive**. Run the new assertions and confirm the result UI is missing.
- [x] Add a separate controlled scenario using the loopback fixture in `tests/fixture.py`. Schedule one background image in Quiet 2 and two in Action. Assert 0 / 1 / 2 yields **Already varied**. Open both action rows. Then test equal counts, a changed outcome, no requests, an unknown company and an incomplete run. For a lost response, have a test endpoint count a synthetic GET and close the connection before replying. Assert a failed browser row with uncertain delivery despite the separate arrival. Do not alter the Stage 11 shop's success counts.
- [x] Put coverage warnings first. Present the ordered result groups with counts, a line explaining the comparison, and the limits of timing. Use selectable nonzero counts with accessible names containing the host, method, type and period. Open every matching Trace row in the period, including the first of multiple matches. A zero has no action. Show each original outcome, host association, source, redirect steps and delivery limit through the existing inspector and evidence helpers. Replace nearby page reports with the period label in this mode.
- [x] Keep focus stable as late completions update outcomes. Return focus to the original count on Back. If evidence disappears, remove the links and announce the gap. The only path to protection is manual review in the shield. Test a coincident ordinary ID and verify no block or allow message was issued. Verify the normal request may still appear in an ordinary receipt while period markers, labels and confirmations are absent from storage, history, exports and print.
- [x] Rebuild and run `python3 -B tests/stage12.py --browser all`. Require every link to open the expected Trace row. Check the narrow view at 320 CSS pixels, keyboard-only operation, 200% zoom, readable long hosts and one spoken status per step. Record real screen-reader checks separately in the follow-up below. Commit the results view and fixtures.

### Task 5 · Qualify the candidate on all three browsers

**Interface** — Run `tests/stage12.py --browser firefox|chrome|edge|all` with the packaged candidate and require a browser/version banner plus an explicit full or limited result. Make `tools/windows.py` reject a missing or incorrect extension version from this exercise. Keep browser-only banners valid for the independent observer.

- [x] In `tests/test_windows.py`, add negative banner cases for 0.11.0, mixed extension versions and a missing candidate version. Confirm they fail with the prior guard. Update the guard and require the 0.12.0 version read from the running extension. Issue only fixed milestone text and aggregate timing reasons in CI.
- [x] Create the Stage 12 workflow by renaming `.github/workflows/stage-11-windows.yml` to `.github/workflows/stage-12-windows.yml` on the future branch. Change its name, path, concurrency group and exact `codex/stage-12` branch in step with the hosted-runner guard in `tools/windows.py`. Watch both 0.11.0 and 0.12.0 ZIPs. Keep all eight tracks and existing checks. Add the new driver and verify its expected limited outcome on Firefox 140 only.
- [x] In `tests/chrome.mjs` and the new Edge driver, separate an injected timing fault from a real warning. Test a future timestamp, verify the result is withdrawn, then require a fresh clean run. Keep the existing recovery limit of five consecutive usable probes within 60 and at most one fresh synthetic trial. Never retry a user's page. Preserve first-attempt results in the validation report.
- [x] Run the Linux checks below using isolated browser profiles and the existing [desktop test dependencies](../../chrome.md#build-and-test). Build each target twice and compare SHA-256 values. Require 44 files for Firefox and 51 each for Chrome and Edge, with the single named addition and the MIT licence.

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p test_windows.py
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.12.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

- [x] Commit the tested ZIPs, guards and workflow.
- [x] When running Windows qualification, require 8/8 jobs on the same candidate bytes, 404 protection cycles, the original image counts 1 / 0 / 1 and stock 1 / 1 / 1, existing 24 observer cases and 21 receiver checks per job, and the new scenario results. Require all 13 existing Firefox 140 email comparisons to remain inconclusive. A retry alone cannot establish a clock fix.
- [x] Document the workflow and evidence limits in `docs/tracing.md`, `docs/privacy.md` and `README.md`. Record builds, hashes, first attempts, failures, retries and outstanding checks in new `docs/stage-12-validation.md`. Adapt the consent and tally from `docs/stage-11-pilot.md` for the [specified participant tasks](../../stage-12.md#delivery-and-decision-to-proceed). Commit the record.
- [ ] Record physical Windows 11 toolbar, keyboard and screen-reader results independently of hosted tests. Publishing and recruiting are separate decisions.
