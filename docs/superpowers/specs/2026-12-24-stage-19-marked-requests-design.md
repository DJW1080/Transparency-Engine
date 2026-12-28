# Stage 19 · What changed after the mark?

**Proposed 0.19.0 desktop pilot** · Firefox 140+, Chrome 145+ and Microsoft Edge 145+ · [Build plan](../plans/2026-12-24-stage-19-marked-requests.md) · [Pilot exercises](../../stage-19-pilot.md)

## Decision to review

Extend **Compare requests** in an ordinary five-minute Trace. Show what matched on each side of a mark, even when the totals are identical. Open any nonzero period total to see every contributing request. Follow the browser’s redirect steps and return to the same count.

The brief asks for a readable timeline, what data appeared, where, how often, and how to check the evidence (printed pages 1–5). [Stage 5](../../stage-5.md) already divides request starts into two periods. [Stage 18](../../stage-18.md) already recognises a fictional address and optionally its SHA-256 hash across a watch. Today the comparison hides the difference between these matches and selects only the last request in a period. A person can miss the strongest evidence.

## The difference in one example

A local replay on 24 December used [the released log](https://github.com/DJW1080/Transparency-Engine/blob/v0.18.0/extension/trace-log.js) with synthetic events for each browser label. No browser or network was involved. The same fictional address was used throughout. Both checks were on. **Keep address on redirect** came before the mark and **Replace address with hash on redirect** came after it.

| GET image destination | Current count | Before · proposed | After · proposed |
| --- | --- | --- | --- |
| `localhost` | 1 → 1 | Row 1 · address · HTTP 307 | Row 3 · address · HTTP 307 |
| `127.0.0.1` | 1 → 1 | Row 2 · address · HTTP 200 | Row 4 · SHA-256 · HTTP 200 |

> **127.0.0.1 · GET · image**
>
> - Before · 1 request · 1 address match
> - After · 1 request · 1 SHA-256 match
>
> The browser reported a different match after the mark. This cannot tell us what caused it or whether the destination received it.

The counts open the appropriate row lists. The second chain is **3 → 4**. No arrow connects rows 2 and 4. Each belongs to a different request chain. The local receiver uses different paths for Keep and Replace. Identical host, method and type cannot establish that the same operation changed. Only the independent test receiver can verify arrival here.

In a second replay, a later unrelated request at the second host left three rows in one period after resetting the comparison. The current button selects only the last, a checked negative. The new list must make all three reachable in order. Actual watches can have different row numbers.

## Approaches

| Approach | Benefit | Trade-off |
| --- | --- | --- |
| **Extend the existing marked comparison** · recommended | Shows a change across independent requests and lets the reader check the underlying evidence | The reader chooses the boundary. The two periods can differ in length and background activity. |
| Start from a redirect chain | Makes each step easy to follow | Stage 18 already shows individual chains. Separate visits to a destination still require manual comparison. |
| Expand organisation profiles first | Gives context when a company is known | Maintaining ownership evidence is separate work and leaves equal counts unexplained. |

Keep current service and company references in original details. Defer new ownership data, cross-watch comparison, automatic detection of clicks, proof of source or intent, risk scoring and exports. Leave **Check one action**, **Repeat a test**, the controlled baseline and saved receipt comparisons separate.

## 1. Mark and compare

1. In a regular desktop profile, start an ordinary watch with the desired checks. Use a generated address only on a controlled page. SHA-256 checking remains an independent, default-off addition to the test-address option. The watch also works without either test option.
2. Record the baseline. Choose **Mark & go to tab**, do one thing, then choose **Compare requests**. The mark records a boundary. Trace never records which control was pressed or what was typed.
3. Show elapsed time over each column. Before includes starts since Start or **Clear rows** through the last row before the mark. After includes starts from the mark through Compare. Use local row order, including ties and clock changes. Never assign by response time. A redirect can straddle the mark.
4. Retain the host, method and resource type grouping. Keep distinct subdomains, methods and types separate. Do not split or pair by path, query, port or scheme. Use existing canonical hosts. Treat each unrecognised host as **Unrecognised host · Row N** in its own group. Retain **Only before** and **Only after**. A zero is plain text. If both periods contain no requests, explain that coverage can be incomplete.
5. Put groups with an address, SHA-256 or combined match in either period first. Within each set, use the existing largest signed count increase first, then earliest row ID. Keep all groups reachable. Sorting implies no risk or statistical significance. Advise repeating without the action for similar durations. Never compare rates or claim that an action caused a request.

## 2. Read what was checked

Show each period’s total and compact text for each nonzero result. Use the same labels and breakdown in its review. Keep both periods legible together, including when the totals agree. No automatic “safe”, “same data”, “new leak”, or “address was converted” verdict. The example sentence above illustrates how to read the evidence. No automatic pairwise interpretation is needed.

| Evidence when enabled | Meaning |
| --- | --- |
| Address, SHA-256, both | Mutually exclusive buckets. A request containing both forms or duplicates contributes one to its total and one to its bucket. |
| Checked without a match | No complete, once-decoded query value matched an enabled form. Other formats and locations can be missed. |
| Skipped | URL exceeded 8,192 characters. |
| Unchecked | The comparison value was unavailable at request start. Never retry against a retained URL or retroactively change the result. |
| Possible email | A separate shape check. Show possible, checked without a shape, skipped and unavailable separately when enabled. It can overlap any test bucket and never adds to the request total. |

With the address check on and hash checking off, say **Exact address only** and use **No exact query match** for a checked negative. Omit hash results entirely. With a check off, state its scope once above the columns and in review. Suppress that check’s counters. With both checks off, use **Query checks were off** and plain counts. Zero requests imply zero observations, never a completed check. Reads and script calls contribute to neither count. Include failed, pending and cached requests and each redirect step exactly once.

## 3. Inspect and return

- **Proposed control choice** — Only the nonzero period total is a button. Breakdown counts are descriptive text. One button opens all requests on that side, including negatives, in the existing review region under **Before the mark** or **After the mark**. Name the host, method, resource type, count, duration and cutoff. Include requests hidden by the timeline filter. Preserve the selected timeline row, filter and scroll position in the comparison. No implicit jump to the latest row.
- List original IDs in ascending order, 20 per page. Show each row’s own query result and current outcome. **View row → Review redirect steps** uses the existing browser-linked chain through Compare, across hosts or periods if needed. Label each step and detail with its own period. Do not add contextual steps to the selected total. Show missing or unknown steps explicitly. Never link by proximity, company or matching value.
- **Back** restores the invoking row and page, then the originating request when returning from a chain. **Close review** returns focus to the exact count, including after paging. Allow only one review at a time. While any review is open, disable the other review entry points. Re-enable on close. Keep intentional filter changes and timeline selections closing reviews as today.
- Preserve nearby and whole-watch Refresh. A comparison has no Refresh. New starts after Compare stay in the live timeline only. Late browser stages and outcomes may update existing rows in place, without replacing a focused control or changing membership. All chain text and frequency in details stop at Compare. Explain frequency as the total across both periods.
- **Proposed coverage choice** — Show two scopes in both the summary and review. Counts, skipped checks and unchecked results belong only to rows through Compare. Label live access limitations, missed hooks, missing document identity (including Firefox 140) and the 1,000 page report limit **Watch coverage**. These warnings can change after Compare. Explain that they apply to the watch and may fall outside either period. A late skipped URL cannot change the earlier breakdown. No timestamps or extra gap history are needed.
- Avoid announcing each live request. Keep stable accessible labels, keyboard focus, visible high-contrast states, reflow at 320 CSS pixels and 200% zoom. Communicate all match types in text.

## 4. Boundaries and privacy

Keep the comparison in the current Trace view. Retain only the existing grouping keys, local IDs, durations and numeric boundaries. Resolve results from the original rows. Never copy raw URLs, request IDs, field contents, paths, query names, the test value or hash into the comparison, DOM attributes, diagnostics, storage, ordinary history, signed receipts, clipboard or print. The existing explicit address copy stays available. No additional browser permissions, dependencies, background listeners, capture sources, website calls or protection changes.

**Cancel** or **Reset comparison** removes the split and closes its dependent review. Existing rows remain available for the next baseline. **Clear rows** also starts a fresh baseline and rotates the test value. At the first eviction beyond 200 rows, withdraw the comparison and its review, explain the loss and require Clear before another mark. Do not silently shrink totals. A missing, duplicated or inconsistent reference invalidates the result. Return focus to a visible status if its control disappears.

Stop, expiry, navigation, tab closure, permission loss and disconnect erase the live evidence. Retired controls and delayed preparation or access callbacks cannot repopulate it. In an active watch, stale controls from an earlier comparison cannot reopen it. Clipboard contents, website state, local receiver counts and ordinary activity records have independent lifetimes.

## What qualifies the proposal

Use [the shared acceptance exercises](../../stage-19-pilot.md) on each installed browser and [the build matrix](../plans/2026-12-24-stage-19-marked-requests.md#browser-matrix). Keep raw browser evidence, synthetic examples, independent receiver checks and participant findings separate. Preserve the [open Edge reliability investigation](../../stage-18-validation.md#edge-retries) and strict timing rules. A retry cannot establish first-attempt stability.

Implementation choices left to the builder include spacing, wrapping, helper names internal to the renderer and how to share test setup. Preserve the flow, boundaries, counts and privacy limits above. This proposal covers local planning. A build, GitHub update, hosted tests, store submissions and a release are separate steps.
