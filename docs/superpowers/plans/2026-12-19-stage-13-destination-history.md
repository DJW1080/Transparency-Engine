# Stage 13 · Find one destination in saved receipts

> **0.13.0 local candidate** · [Walkthrough](../../stage-13.md) · [Linux validation and outstanding checks](../../stage-13-validation.md)

**Goal** — From an inspected request, show where else its exact destination appears in the saved receipts of this browser profile. Make every count traceable to the signed rows.

**Architecture** — Share the single-record validation already used in receipt comparison. Scan the existing store in the inspector only on request. Return references and aggregate counts. Read the selected receipt again for details.

**Tech stack** — Shared Manifest V3 JavaScript, IndexedDB, existing Web Crypto verifier, Node tests, Python, Marionette, Playwright and GitHub Actions.

**Spec** — [Behaviour and evidence limits](../specs/2026-12-19-stage-13-destination-history-design.md). Base [v0.12.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.12.0) at `8d79fa1`. Local branch `codex/stage-13`. Candidate version **0.13.0**.

## Global constraints

- Firefox 140+, Chrome and Edge 145+. Reuse the shared inspector. Preserve both manifests except the version, the seven Standard rules, receipt format v1, history database and existing same-site comparison.
- Limit the search to 30 unexpired local saves. Preserve 1, 7 and 30 day retention. At most 200 events and 2,000,000 encoded bytes per receipt. No auto-save, new persistent index, network lookup, cross-profile access or save of a derived result.
- Keep live Trace, its periods, alias notes, arbitrary files and standalone viewing separate. Do not print or export the search. Do not change protection or infer identity, consent, tracking or receipt at a server.
- Use disposable profiles, fictional data and loopback only in integration tests. Retain first failures and retry outcomes. No raw receipts, URLs, hostnames or timestamps in public test logs.

## Review focus

1. The same hostname as an initiator, parent domain or company alias cannot create a match.
2. Overlapping saves and duplicate checkpoints must not turn row counts into visits or deliveries.
3. A signed but malformed receipt must be excluded without leaking its fields or hiding a coverage gap.
4. A slow verification must not restore an expired, deleted or superseded result.
5. An imported file or an existing count in another view must never open the wrong receipt, reveal local matches or change a rule.

## Work breakdown

| Deliverable | Estimate | Acceptance |
| --- | --- | --- |
| 1–2 · Verified matching and history access | 2–3 days | Correct totals, exclusions, row references and invalidation |
| 3 · Inspector workflow | 1–2 days | Keyboard path from destination to exact evidence and back |
| 4–5 · Packaged checks and documentation | 2–3 days | Same behaviour in three builds with failures and outstanding checks recorded |

### Task 1 · Define what the records prove

**Files** — Modify `extension/compare.js` and `tests/stage9-compare.test.mjs`. Add `extension/destination-history.js` and `tests/stage13-destination.test.mjs`.

**Interfaces** — Expose `ReceiptComparison.inspectOne(record, label)` returning a promise of `{site, issued, requests, warnings, checkpoint, fingerprint}` after detached copy, bounds, signature and existing single-record checks. Keep pair and triple rules in `compare`. Define `DestinationHistory.find(host, rows)` for detached, live history rows `{id,expires,receipt}` supplied by Task 2. Return `{host,total,checked,unavailable,duplicates,partial,matchCount,rowCount,sites,warnings}`. Each site has a canonical hostname and matching saves with id, checkpoint, fingerprint, issued, expires, warnings and original one-based row numbers. Return no raw receipts.

- [x] Test **five saves, two page hosts**. Sign fixture saves 7, 9 and 12 from the spec with matching positions 5, 2 and 4, and 3 respectively. Include a canvas row before one match. Mark one save partial. Save 13 contains only sub.media.test. Change a signed field after signing save 14.
- [x] Run `node --test tests/stage13-destination.test.mjs`. Expect a missing interface. Implement in descending save order using exact canonical request hosts, then sort sites by hostname. Accept a canonical name only if it round-trips through the existing URL host parser. Verify before reading evidence. Never report rejected field values.

```js
const r = await DestinationHistory.find("MEDIA.test.", fiveSaves);
assert.deepEqual([r.total, r.checked, r.unavailable, r.partial], [5, 4, 1, 1]);
assert.deepEqual([r.sites.length, r.matchCount, r.rowCount], [2, 3, 4]);
assert.deepEqual(r.sites.flatMap(s => s.matches.map(m => [m.id, m.rows])),
  [[7, [5]], [12, [3]], [9, [2, 4]]]);
```

- [x] Cover parent, sibling, initiator-only and same-company lookalikes with zero matches. Verify malformed page host, invalid UTC and oversized records increment unavailable. Unsupported destination rows cause a warning and never match. Count distinct overlapping checkpoints separately with an overlap warning. Repeat an identical checkpoint and keep only the newest valid save. Retain different-key warnings. Test a cache hit, failed row, pending response and each redirect hop.
- [x] Run `node --test tests/stage9-compare.test.mjs tests/stage13-destination.test.mjs`. Require all green, including prior rejection of mixed-site comparisons. Commit the verified lookup and its tests.

### Task 2 · Keep searches within the life of their evidence

**Files** — Modify `extension/history.js`, `extension/destination-history.js` and `tests/history.test.mjs`.

**Interfaces** — Add `SnapshotHistory.findDestination(host)` returning the Task 1 result plus the earliest expiry across the full scanned set. Add `SnapshotHistory.readMatch(id, checkpoint, host, rows)` returning freshly verified matching entries and the receipt's full request context for the existing evidence table. Add `SnapshotHistory.onChange(callback)` returning an unsubscribe function.

- [x] Write **expiry during verification**, **delete in another inspector**, **replacement under the same ID** and **checkpoint swapped before opening** tests using the serialized store fixture. Expect stale operations to return no results or rows. Run `node --test tests/history.test.mjs` and confirm the missing operations fail.
- [x] Reuse a single `transact` read for the search input. Exclude expired saves before verification. Verify detached copies outside the transaction. Recheck membership, checkpoint and expiry before display. Keep no second persistent copy. Revalidate the selected record, host and positions on every detail open. Recompute the exact row list, rejecting any discrepancy.
- [x] Notify open extension inspectors on committed saves, deletes and expiry purges with a content-free change signal. Use a same-origin BroadcastChannel plus same-document listeners. Recheck on focus and visibility return. Cancel stale work by generation. Set expiry at the earliest affected save, including nonmatches. Invalidate the denominator too.
- [x] Verify 0, 1 and 30 saves, 200 entries each at capacity, a refused 31st save, an unreadable store and a late response after closing the search. Run `node --test tests/history.test.mjs tests/stage13-destination.test.mjs`. Require the original storage and retention tests to pass. Commit the history changes.

### Task 3 · Follow a count to its original evidence

**Files** — Add `extension/destination-history-view.js`. Update `tools/package.py`, `tests/packaging.test.mjs`, `tests/candidate.py`, `extension/manifest.json` and `chrome/manifest.json`. Modify `extension/inspector.html`, `extension/inspector.css`, `extension/inspector.js`. Start packaged tests in `tests/stage13.py` and `tests/stage13.mjs`.

**Interface** — `DestinationHistoryView.create({make,fmt,evidence,redirectPaths,checkSavedSource})` returns `{open,close,historyChanged}`. Call `open(host, source, trigger)` with trusted source context from `load` only, including the saved id and checkpoint where applicable. In `card`, offer **Find in saved receipts** for verified live or saved sources in extension pages. Recheck eligibility on click. Close on `discardReport`, file change, history mutation, comparison start and expiry.

- [x] First exercise a live destination against empty history. Verify the control is missing on 0.12.0. Test automatic save count remains zero. Show a privacy explanation before activation, a cancellable loading state and separate no-saves, unavailable, no-match and storage-error states.
- [x] Load `destination-history.js` and `destination-history-view.js` after `compare.js` and before `inspector.js`. Add a hidden `#destinationHistory` section with a heading, status, warnings, aggregate counts and one button per matching save. Never use receipt strings as HTML or link targets. The lookup ignores source filters. Restore the source and its filters on close.
- [x] Open one detail at a time with `evidence(entries, allRequests)`. Link each matching position to its table row within that receipt. Restore focus to the receipt button on Back. Use the matching receipt's request context for redirects. Present the original outcome, policy and delivery limits. Make the checkpoint and fingerprint available. Restore focus to the original destination on Close. On invalidation move focus to the explanation when the trigger disappeared.
- [x] Require exactly two additional shared scripts relative to 0.12.0. Confirm the previous package fails. Bump to 0.13.0 and include both scripts through `SHARED`. Check 46 files for Firefox and 53 each for Chrome and Edge, source equality, MIT licence and unchanged privilege sets.
- [x] Hide the panel and any revealing status in print. Check keyboard-only use, 320 CSS pixels, 200% zoom and long hosts. Test rapid switching, revoked evidence, imported JSON and standalone viewing. Confirm a coincident Trace or shield row number is never consulted. Run the build commands below and `python3 -B tests/stage13.py --browser all` for the initial smoke cases. Require the new control and empty state in each package. Commit the UI, packaging changes and their tests.

### Task 4 · Exercise the same example in every package

**Files** — Extend `tests/stage13.py` and `tests/stage13.mjs`. Generate the three `output/transparency-engine-0.13.0-*.zip` files.

**Interface** — Support `--browser firefox|chrome|edge|all` with one version banner read from the running extension and one fixed success line per target, `Verified Stage 13 <browser> saved destination search`. Emit the success line only after all assertions pass.

- [x] Adapt the Stage 12 isolated launch helpers. In each profile sign synthetic fixture receipts with the actual extension signer. Seed the malformed control only in the disposable test store. Use ordinary Save for a separate live loopback example. Assert the five-save totals, exact original positions, warnings, return focus, no automatic writes and no lookup traffic. Test deletion in a second window, timed expiry during an open detail and clearing history. Stop the Chromium worker before one lookup.
- [x] Rebuild twice, compare ZIP hashes and run the following. Require all tests green, a running extension version of 0.13.0, full saved-history functionality on each browser, and no new lint errors. Keep Firefox 140's limited live Trace result.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage13.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
```

- [x] Repeat the [existing longer Linux checks](2026-12-19-stage-12-one-action.md) with 0.13.0. Record latency at 30 × 200 entries on each engine. Verify that Close stays responsive and can cancel a lookup. Commit the complete drivers and tested ZIPs.

### Task 5 · Qualify and document the candidate

**Files** — Update `tools/windows.py`, `tests/test_windows.py`, `README.md`, `docs/privacy.md` and `docs/receipts.md`. Rename `.github/workflows/stage-12-windows.yml` to `.github/workflows/stage-13-windows.yml`. Add `docs/stage-13-validation.md` and `docs/stage-13-pilot.md`.

- [x] First reject missing, mixed and 0.12.0 extension banners and missing Stage 13 results. Update both Stage 12 and 13 guards to require 0.13.0, preserve observer-only banners and accept the expected limited live comparison only on Firefox 140. Check `python3 -B -m unittest discover -s tests -p test_windows.py` before and after.
- [x] Restrict the hosted guard, workflow trigger and concurrency name to Stage 13. Watch 0.12.0 reference and 0.13.0 candidate ZIPs. Require exactly one matching Stage 13 success line per job. Run the unchanged Stage 12 comparisons separately. Keep current and minimum per browser, Firefox 153 and pinned Edge 159. Require 8/8 jobs, 404 successful protection cycles, image 1/0/1, stock 1/1/1, 192 observer cases and 168 receiver checks. Keep original warning counts and retry limits. For Edge, distinguish deliberately injected faults from unexpected timing gaps. Include the five-pass query scenario that failed on Edge 145 during Stage 12. A passing retry cannot establish a timing fix.
- [x] Document hashes, installed browser versions, outcomes and first failures. Commit the guides and verified results.
- [x] Run the hosted Windows matrix separately and record the [eight outcomes, first attempts and retries](../../stage-13-validation.md#windows-verification).
- [ ] Record physical Windows 11 toolbar, keyboard, screen-reader and consent-based pilot results when performed. Recruiting participants and releasing are separate decisions.
