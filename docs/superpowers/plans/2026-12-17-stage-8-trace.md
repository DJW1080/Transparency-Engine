# Stage 8.1 · Guided live comparison implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans task by task. Track progress with the checkboxes.

**Goal** — Show whether a destination's observed query values follow two fictional addresses across three attempts.

**Architecture** — A pure comparison helper feeds the shared Trace view. TraceLog supplies ordered, scoped rows. A loopback fixture independently measures arrival. The offline lab remains an independent reference.

**Tech stack** — Manifest V3, JavaScript, Web Crypto, Node 22+, Python 3.9+, Marionette and Playwright.

**Spec** — [Stage 8.1](../../stage-8.md#81--does-the-request-change-with-the-address)

## Global constraints

- Firefox 140+, Chrome and Edge 145+. Keep existing permissions and signed v1 data unchanged.
- Opt-in network-only mode. One selected top document, five minutes, 200 rows and an 8,192-character URL limit.
- No real input collection, header or body inspection, automatic filling, persistence or extension-initiated requests.
- Only generated values may be hashed. Keep hashes and addresses in a private closure apart from the currently displayed address.

## Review focus

1. A fixed A must still be recognised while B is expected.
2. Conflicting, duplicated, missing and oversized observations must never count as following the change.
3. A late response or a redirect must not move the original request to a later pass.
4. Clear or Stop during digest creation must invalidate the old result.
5. A successful URL match must never create a receipt field or delivery claim.

### Task 1 · Prove the distinction first, within two developer days

**Files and interface** — Create `extension/repeat-test.js` and `tests/stage8-repeat.test.mjs`. Use global `RepeatTest.prepare(): Promise<Trial>` and `RepeatTest.classify(passes, gap): string`. A trial exposes `address(pass)` for 1, 2, 3, `check(url)` and `erase()`. Each pass contains an array of per-request categories. No DOM dependency.

- [ ] Write cases for A/B/A, fixed A, fixed B, hashes and uncertainty. Include these exact expectations in the Node test.

```js
const classify = passes => RepeatTest.classify(passes, false)
assert.equal(classify([["A"],["B"],["A"]]), "literal")
assert.equal(classify([["hA"],["hB"],["hA"]]), "sha256")
assert.equal(classify([["A"],["A"],["A"]]), "fixed")
assert.equal(classify([["A"],["B","B"],["A"]]), "inconclusive")
assert.equal(classify([["A"],["hB"],["A"]]), "inconclusive")
assert.equal(RepeatTest.classify([["A"],["B"],["A"]], true), "inconclusive")
```

- [ ] Run `node --test tests/stage8-repeat.test.mjs`. Confirm the missing helper fails the new tests.
- [ ] Generate two distinct `te-<32 lowercase hex>@example.invalid` values and lowercase hex SHA-256 of their UTF-8 bytes. Pass 3 reuses A. Check both addresses and both hashes in every pass. Match a complete, case-sensitive, once-decoded query value using URLSearchParams. Count matches across all parameters. Return exactly one of A, B, hA, hB, none, skipped or mixed. Multiple matches, including repeats, give mixed. Reject lookalike keys, fragments, substrings and double encoding. Do not retain the URL.
- [ ] Require exactly one row per pass, uniform representation and no gap. Three identical recognised categories give fixed. Any other pattern outside the two positive cases gives inconclusive. Handle an empty experiment in the UI. Test that erase invalidates both addresses. Check that A/A/A and B/B/B return fixed, A/B/none and A/skipped/A return inconclusive, and a query containing both A and B returns mixed.
- [ ] Rerun the file and require every case green. Commit the helper and tests together. Hold the live integration if any fixed control qualifies as changed.

### Task 2 · Connect the live view and enforce erasure

**Files and interface** — Modify `extension/trace-log.js`, `extension/trace.{html,js,css}`, `tools/package.py` and `tests/stage8-repeat.test.mjs`. Add `repeat: true` to TraceLog.create options. Expose `attachTrial(trial)`, `beginPass()`, `endPass()` and `results(gap)` on the log. Results contain the group key, row IDs by pass and classification. Use the existing TraceLog.clear and erase paths.

- [ ] Test a start in pass 1 with a response in pass 2. Expect the first row ID only in pass 1. Test a redirect dropping the query, a different tab, a frame, an unrelated document and row 201. Require a gap to invalidate earlier conclusions.
- [ ] Run `node --test tests/stage8-repeat.test.mjs tests/trace.test.mjs`. Confirm the new integration cases fail.
- [ ] Load the helper before trace-log.js and include it in SHARED. Add a separate **Repeat a test** action using the existing network watch. Disable competing comparisons and read options for this session. Show the controlled-page warning, current pass, Start pass, End pass, Clear and Stop. Wait for digest preparation before enabling a pass. Ignore repeated starts and ends.
- [ ] Assign a pass only to starts inside its open interval after existing scope checks. Use a side map keyed by row ID. Group by `[host, method, type, endpoint || null, hop]`. Evaluate redirect steps separately. Ignore starts between passes for comparison. Keep original rows available. Use RequestEvidence for live delivery context.
- [ ] After three closed passes show the labels in the spec, reasons for uncertainty and keyboard links to live rows. For a known gap, unsupported host, OTHER method, missing document identity, skipped check or eviction, suppress positive and fixed claims. Recheck host access before showing conclusions. Report zero observed requests separately. Never infer a source script.
- [ ] On Clear rotate addresses and erase the side map. On stop, lost access, tab closure, navigation, timeout or disconnect remove values, timers and results. Use a per-watch generation counter so late digests cannot repopulate the view. Test stale promises, failed digest preparation and the existing single-address flow.
- [ ] Run `node --test tests/*.test.mjs` and the three builds from the [release checklist](../../stage-7.md#reproduce-the-checks). Confirm all pass and the new helper is in all ZIPs. Commit the view, packaging and tests.

### Task 3 · Establish ground truth in the packaged browsers

**Files and interface** — Extend `tests/fixture.py`, `tests/firefox.py` and `tests/chrome.mjs`. Add `check_repeated_address` and `checkRepeatedAddress` in their respective runners. Document the exercise in `docs/tracing.md`.

- [ ] Write driver assertions against the existing pages first. Require eight named fixtures, three passes each and an independent receiver result for every deliberate network action. Confirm the new runs fail on the absent controls.
- [ ] Add loopback-only controls for literal, SHA-256, fixed copy without a read, fixed copy after a read, read only, unrelated counter, POST body only and unsupported encoding. Keep the first A independently in the fixture for both fixed controls. Use a fresh pair per case. Keep receiver checks in the harness, without echoing markers in logs or making extra in-pass verification requests. Use the same host, method and resource type in each case across passes. Serve each case in isolation. Silence incidental traffic including favicon requests during a pass.
- [ ] Require literal and sha256 only in their designated cases, fixed twice, no observed test request for read only and no positive result for the other three. Assert no raw addresses, digests, trial labels or trial fields in extension storage, history, signed exports and print. On a partial trace, permission loss or eviction, verify a previously positive message is withdrawn. Exercise the controls by keyboard. Verify ordinary request metadata still appears. Test Stop, Clear and navigation.
- [ ] Run the [full candidate commands](2026-12-17-stage-8-readiness.md#candidate-commands). Record 72 packaged pass observations and zero false positives, separately from the independent Flow Lab suite. Commit the harness and guide.
