# Stage 8.2 · Plain-language evidence implementation plan

> **For agentic workers** — Use superpowers:subagent-driven-development or superpowers:executing-plans task by task. Track progress with the checkboxes.

**Goal** — Explain the most useful observations on a verified receipt and let a person find the signed rows behind each explanation.

**Architecture** — Extend RequestEvidence with a deterministic summary computed after verification. Inspect and print share its wording and original row numbers. This feature can ship independently of the live comparison.

**Tech stack** — Shared JavaScript, HTML, CSS, Node 22+, Marionette and Playwright.

**Spec** — [Stage 8.2](../../stage-8.md#82--what-happened-on-this-page)

## Global constraints

- Firefox 140+, Chrome and Edge 145+. No new permissions, external services or receipt format changes.
- Entire verified snapshot, up to three findings. Live trial labels and values stay in Trace.
- Directory explanations depend on the installed version. The signed observations stay unchanged.

## Review focus

1. Canvas entries and nonconsecutive event IDs must not shift row references.
2. A failed Chrome or Edge request has no confirmed blocking cause.
3. Partial history, missing stage fields and empty snapshots never imply safety.
4. A filter or collapsed group must not hide the evidence selected.
5. Invalid or replaced receipts cannot leave previous findings visible.

### Task 1 · Produce a verifiable summary

**Files and interface** — Modify `extension/evidence.js`. Create `tests/stage8-summary.test.mjs`. Add `RequestEvidence.pageSummary(snapshot, report)`, with `report` from RequestInspector.summarise. Return `{warnings: string[], overview: string, findings: Array<{kind, text, limit, rows: number[]}>}`.

- [ ] Create a Firefox snapshot with a canvas batch first and a cancelled image with event ID 99 second. Add Chrome and Microsoft Edge cases with failed requests, a legacy receipt, an empty snapshot, partial coverage, a cached redirect and an unsupported host. Assert no block claim on either Chromium failure, no transfer claim for a cache hit, and no invented stages or provider attribution. Pin the outcomes.

```js
const describe = s => RequestEvidence.pageSummary(s, RequestInspector.summarise(s))
assert.deepEqual(describe(firefox).findings[0].rows, [2])
assert.equal(describe(firefox).findings[0].kind, "blocked")
assert.equal(describe(chrome).findings[0].kind, "failed")
assert.match(describe(chrome).findings[0].limit, /cause unknown/i)
assert.ok(describe(partial).warnings.length)
assert.deepEqual(describe(empty).findings, [])
```

- [ ] Run `node --test tests/stage8-summary.test.mjs` and confirm the missing summary fails.
- [ ] Reuse RequestInspector.coverage and the existing legacy and canvas warnings. Count request entries and distinct observed hosts for the full snapshot. An empty result reads **No requests observed in this snapshot**. Preserve cache and redirect context. No risk scores.
- [ ] For each category in order, create one finding if matching rows exist. Stop after three. Use blocked (explicit Firefox, block decision and cancelled outcome), failed (cause unknown), documented endpoint (RequestInspector.describe basis is Endpoint match), then unresolved (area is Unresolved). Only name a tab block if every cited row has reason tab. Mark categories as potentially overlapping. Sort original `report.requests[].row` positions numerically. Include a limit for each category and separate page signals.
- [ ] Rerun the new tests and `node --test tests/{identify,history,receipts,stage7-evidence}.test.mjs`. Confirm v1 verification and all cases pass. Commit the helper and tests.

### Task 2 · Make every finding inspectable

**Files and interface** — Modify `extension/inspector.{html,js,css}`, `extension/receipt-insights.js`, `extension/receipt.html`, `chrome/receipt.html`, `tests/firefox.py`, `tests/chrome.mjs` and `docs/receipts.md`. Add `focusRows(rows: number[])` in inspector.js. Print uses the same pageSummary after Receipts.verify.

- [ ] Add tests for a receipt with a canvas row followed by requests. Select a conflicting company and search term. Use Enter on **View row 2**. Require only original row 2 visible and focused. After **Clear filters**, require the complete list. Check live, saved, imported and printed views. Import an edited receipt last and expect no previous evidence.
- [ ] Run the three browser drivers with one protection cycle each. Confirm the missing evidence control fails first.
- [ ] In display, render warnings before the overview and findings near #story. Build text nodes with textContent. On selection, reset conflicting filters, activate a set of original row numbers and rerender the host groups. Open matching details and focus the first matching table row with tabindex -1. Reset the set on filter changes, resets and new loads. On validation failure discard all findings and selections.
- [ ] Print the same findings with source numbers above the numbered timeline. Keep the existing verification notice. Preserve the unsigned interpretation warning. Document counting, gaps and unsupported names.
- [ ] Repeat the three browser drivers, keyboard checks and 200% zoom. Require identical row references in print and Inspect, no stale data after signature failure and zero Trace-only labels. Commit the implementation, browser checks and guide. Run the [candidate checks](2026-12-17-stage-8-readiness.md#candidate-commands) after integration.
