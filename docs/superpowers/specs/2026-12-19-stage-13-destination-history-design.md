# Stage 13 design · Where else have I seen this destination?

**Design dated 19 December 2026** · Firefox, Chrome and Edge desktop · 0.13.0 · [Baseline v0.12.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.12.0)

[Implementation checklist](../plans/2026-12-19-stage-13-destination-history.md)

## Purpose

A shopper sees an unfamiliar request while checking stock. Has that exact hostname appeared on other pages they chose to document? Help them find the original observations, understand their limits and decide what to investigate. This addresses the original brief's domain profiles, frequency and plain-language explanations (printed pages 3–4). The result describes the records the person kept. It cannot establish that anyone tracked them across sites.

Stage 12 compares three periods on one page. Its labels and confirmation are temporary. The ordinary inspector already signs snapshots, stores up to 30 on request and compares two or three for the same page hostname. Stage 13 would search those saved records across page hostnames. Trace sessions remain temporary.

## Approaches

| Candidate | Benefit | Trade-off |
| --- | --- | --- |
| **Find an exact destination in saved receipts** | A person can follow observations across different pages and verify each row. | Little value before someone saves receipts. Overlapping snapshots can repeat observations. |
| Review a tab block from Trace | Shorter route to a protective choice. | Requires fresh checks of the active page and rule scope. A Trace ID cannot identify an ordinary shield row. |
| Connect the receiver lab to a test action | A cooperating receiver can acknowledge one controlled request. | Requires receiver cooperation. Gives no coverage for unrelated websites. |

**Proposed priority** · Use the first approach for all three packages. Run a fresh search on demand. The existing limits bound the work to 30 snapshots of up to 200 entries. This avoids another copy of browsing history and keeps deletion simple. Measure the wait before considering any caching.

## What a person sees

1. From the shield, choose **Inspect**. Expand a destination in a live signed snapshot or a receipt opened from this profile's local history. Choose **Find in saved receipts**. This checks all saved rows for that host, even when the current view is filtered. Adjacent text says this will check saved records across sites in this profile. No lookup runs just because a receipt was opened.
2. Show the exact hostname and any limits first. Keep the source inspector available on return. Include the source once if it is saved. An unsaved source only supplies the hostname. A person with no saved receipts gets a short explanation of how to save one and who can read it. Never save automatically.
3. Group matches by exact recorded page hostname. Expand one matching receipt at a time to inspect its original request rows. Include the receipt number, issued time in UTC, expiry, coverage notes, policy and observed outcomes. Provide the checkpoint and signing fingerprint under details. The original row numbers are links to the corresponding entries in the expanded evidence table. **Back to results** returns to the same receipt button. **Close** restores the original destination and filters.

### Example with fictional records

> **media.test** · Saved receipts in this profile
>
> 4 of 5 receipts checked. One could not be verified. One checked receipt has partial coverage.
>
> **3 matching receipts on 2 page hostnames** · 4 matching rows
>
> - other.test · Receipt 7, row 5
> - shop.test · Receipt 12, row 3 · Receipt 9, rows 2 and 4
>
> Two receipts can include the same request. These rows cannot tell us how many visits you made, who received data or whether the sites linked your activity.

The fourth checked receipt contains only `sub.media.test`, a different hostname. The fifth has an invalid signature. Neither supplies an extra match. Opening receipt 7 might show a failed request. Keep the warning that a request may reach a server even when its response fails.

## Evidence rules

- Start from a supported bare hostname on a request group. Use the existing host canonicalisation and require an exact match after normalisation. Case and one terminal dot are equivalent. Keep parent, child, sibling, lookalike and unrelated hosts separate. Never match an initiator, page hostname, path, service label or company alone. Ports and paths are outside this comparison.
- Count distinct supported snapshot site hostnames, distinct verified receipt checkpoints and matching signed array rows separately. Include same-host requests, failed attempts, cache hits, unfinished requests and each redirect step. Preserve original one-based positions, including gaps from non-request events. Never deduplicate overlapping saves by timing or row number. Identify a row by its receipt checkpoint and original position.
- Use unexpired saves only. Check integrity and structure before using fields. Skip unreadable, invalid or unsupported receipts without exposing their contents. Count unavailable records separately from checked receipts. For duplicate checkpoints use the newest valid save once and disclose duplicates separately. Invalid target hosts never become selectable.
- Surface partial coverage, dropped rows, missing metadata, unsupported recorded request hosts, clock warnings and differing signing keys. An affected but readable receipt can establish an observed match. No match means only “No matching rows in the receipts checked.” A complete read failure is an error. An empty history, zero usable receipts and zero matches have distinct messages.
- Order page hostnames alphabetically, receipts by newest local save number and rows in signed order. Times describe receipt issue and original observation separately. Local save numbers and expiry are unsigned. A signature only verifies against the included key. Show any current directory association separately with its existing source and limits. Never combine hosts by presumed owner.
- Keep Stage 9 and 10 same-site comparisons unchanged. Do not combine the new results with imported JSON, Trace, aliases, other profiles, private sessions or another browser. A receipt opened from a file cannot trigger a local search. The standalone viewer has no lookup. Never silently include cross-site findings in print, exports, signed records or page scripts.

### Which receipts count

Use the existing comparison rules for a single record, including the 2,000,000-byte and 200-entry limits, supported page hostname, signature, UTC time and metadata checks. Do not impose the pairwise same-site rule on this search. When Inspect can display a receipt but these stricter checks fail, count that save as unavailable. This includes an unsupported page hostname, even if a request inside might match. A readable receipt with an unsupported request host can still supply its other valid rows, with a warning. Never use the unsupported name as a match.

“Checked” means unique usable receipts, including partial and zero-match receipts. The denominator counts every unexpired save at lookup, including unavailable and duplicate records. Show how many were skipped and why, without identifying invalid records. The signed hostname of a page is the grouping key. It does not identify a unique business. Label the source receipt when it is included. A saved source that fails the stricter check cannot start a search. Tell the person that it remains viewable in Inspect.

## Lifetime and controls

Use the existing 1, 7 or 30 day retention choice. No new database, permissions, telemetry, sync, remote checks, page hooks or receipt fields. Keep only the selected host, minimal references, counts and warnings in memory. Read details again before opening a result. Replace the history results on a fresh search. Closing the panel or switching sources clears all derived information and cancels pending work.

Check expiry on a timer, on visibility or focus return and before any action. Immediately clear affected results on a local delete or expiry. Notify other open inspectors after committed history mutations without sending hostnames or receipt contents. Revalidate before showing results after asynchronous work. If a source disappears, close the search. If the saved set changes, withdraw prior totals and offer a fresh check. A dropped or failed read must never leave the old evidence attached to a new record.

Opening this view reveals saved site names to anyone looking at the screen. Explain that before activation. Provide keyboard navigation, visible focus, meaningful count labels, one status announcement per change, text warnings independent of colour, a narrow layout and a way back even if a row disappears. No automatic block, company risk score, receiver claim or public sharing.

## Acceptance and decision to proceed

Run the example, a zero-match control, overlapping saves, a changed signature, a missing source, deletion in a second inspector and expiry during a lookup on all three packaged builds. Firefox 140 should support saved history while retaining its existing limitations in live Trace. Exercise Chrome and Edge with a sleeping service worker. Require unchanged hashes through two builds per target and the prior Windows test matrix. Keep timing warnings, retries and the first attempt visible, especially on Edge 145.

Before a wider pilot, check the real toolbar, keyboard and screen reader on Windows 11. With consent, ask 5–8 adults to find the second page, open its exact row, distinguish rows from visits and explain whether the company received anything. Use only fictional local examples and anonymous task totals. Revise if anyone infers tracking or delivery from recurrence alone. No participant results are claimed here.

Estimated engineering effort for one developer familiar with the repository is **5–8 working days**, including packaged automation and documentation. Scheduling human checks and resolving newly discovered browser problems may add time. The builder can choose layout spacing, internal helper names and fixture plumbing. Changes to collection, retention or evidence claims need a separate decision.
