# Stage 15 proposal · How far did these requests get?

22 December 2026 · Proposed 0.15.0 for desktop Firefox, Chrome and Microsoft Edge · [Build plan](../plans/2026-12-22-stage-15-destination-evidence.md)

**Recommendation** — Start with the two unresolved Windows failures, then let someone select a destination and see what the browser actually recorded on each saved page. Every count should lead back to its original rows. The original project brief (printed pages 2–5) calls for a readable account of what happened, how often and what it means for the person.

[Stage 14](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.14.0) finds a recurring hostname and offers a separate live tab test. Today, someone has to open several receipts and tally outcomes by hand. Stage 15 should answer that question using the evidence already saved. This is a planning proposal. No build, release or study is implied.

## What a person would see

Choose **Inspect → Local history → Find recurring destinations → media.test → Review request evidence**. Someone who knows a hostname can also start from **Find in saved receipts**. Neither path requires a new visit to the destination.

> **media.test** appeared in 4 request rows across 2 page hostnames and 3 receipts. The browser recorded 3 completions and 1 failure. We cannot tell what the destination received.

| Page hostname | Request | Browser result | Original evidence |
| --- | --- | --- | --- |
| shop.test | GET image | Completed × 3 | Receipt 9, rows 2 and 4 · Receipt 12, row 3 |
| other.test | GET image | Failed × 1 | Receipt 7, row 5 |

This example uses the [existing fictional saves](../../../tests/stage13-fixture.js). Keep the warning visible that **4 of 5 saves were checked**, one of the four was partial and the time ranges overlap. The fifth failed verification. The eight rows for `sub.media.test` belong to a different destination. No send or response flags were recorded in these four matching rows. The three completed rows each show HTTP 200 when opened. Other completions can have different status codes.

Select **Failed · 1** to see the matching receipt and row, then open the original evidence. Explain that a request can fail after some data has left. **Back to results** returns to that control with the filter, page and focus intact. A named provider remains a dated directory association. It cannot identify the recipient of this request.

## What the counts mean

| Observation | How to count it | Limit to show |
| --- | --- | --- |
| Browser outcome | One of completed, redirected, cached, failed, cancelled or unconfirmed for each request row. Show recorded HTTP status on drill-down. | Completion can include an HTTP error. Failure and cancellation do not prove prevention. |
| Prepared to send | Only an explicit `sendStage === true` | Preparation cannot establish transmission. |
| Response started | Only an explicit `responseStage === true` | A response can come from an intermediary or local source. |
| Cache evidence | `fromCache === true` or a cached outcome, once per row | A cached redirect remains a redirect. A new transfer may never have occurred. |
| No recorded stage flags | Neither positive flag exists | Earlier receipts may omit these observations. Missing evidence cannot establish inactivity. |

Only the six outcome counts add up to the total. Put overlapping observations under a separate heading and say that one row may appear in several counts. Never turn them into a progress bar, risk score or “sent” percentage. A single redirect chain can include several rows. Use the existing chain view within one receipt only. Show method and resource type as recorded. Do not infer a script, payload, consent, cause, server receipt or later use.

## Scope and safeguards

- **Local, deliberate and temporary.** Use the installed Inspector and only the verified saves selected by the existing local search. Never attach this view to imported files, the standalone viewer, Trace, a printed page or exported receipt. No new permissions, network lookups, background scans, saved fields, telemetry, block actions or changes to the signed format. Clear the view on close or source change.
- **Keep the count honest.** Retain the existing 1, 7 or 30 day expiry, 30 saves and 200 events per save. Check each save once per scan before deduplicating by checkpoint. Use the newest valid copy. Retain separate warnings about unavailable saves, duplicate checkpoints, partial coverage, different keys and overlapping times. Count original row positions, including gaps for page signals. Related names stay separate. Show an explicit empty state when no verified rows match.
- **Recheck before showing evidence.** Use the existing saved-set validation across every save, including nonmatches. Re-read and verify the complete matching row list before focusing a filtered row. Delete, expiry, silent replacement, storage failure, cancellation or a superseding search must withdraw stale evidence. Keep the result in memory and out of URLs. Do not pass anything into the live shield.
- **Keep it usable.** Show at most 20 request groups or row links per page. Order page hostname, method and type deterministically. Preserve the ordinary receipt list and original row links. Test keyboard use, screen-reader announcements, 320 CSS pixels, 200% zoom, long hostnames, print preview and return focus. Show a single status update per finished action. Avoid reliance on colour.

## Reliability comes first

The [Stage 14 Windows record](../../stage-14-validation.md#windows-verification) documents six failed attempts across three tracks. The root causes remain open.

1. **Edge 159.** Five fresh controls reported a request start later than its observed time. Measure the first positive whole-millisecond lead at the comparison boundary in the disposable test page. Keep deliberate injection separate from the fresh control. Capture only the scenario, period and a coarse size bucket. Preserve the existing rejection even at 1 ms. Test that a late fault withdraws earlier findings and a new clean comparison can succeed.
2. **Chrome 159.** The observer fixture once failed to supply three passes. Give the test a safe way to distinguish an inline control, a rejected fetch, an unexpected response, a missing pass and a missing observer report. Exercise the same receiver on all three browsers. Never put a URL, address, raw clock, page text or exception message in public logs.
3. **Decision.** Run the new diagnostics against unchanged 0.14.0 behaviour before changing the product. Record first failures and all retries. A fix requires a demonstrated cause, a failing regression test, a targeted change and a clean repeat on the affected build. If the evidence remains insufficient, leave the issue open. Never add timing tolerance, silently retry away an error or count an incomplete trial as a pass.

## Qualification and effort

| Target | Required coverage |
| --- | --- |
| Firefox 140, 153 and current | Full saved evidence at all three versions. Keep the live comparison limited on 140. Check Firefox cancellation separately from delivery. |
| Chrome for Testing 145 and current | Check history after browser restart and worker shutdown. A generic failure cannot identify which rule ran. Repeat the independent observer on Chrome 159.0.8154.112 if current moves on. |
| Edge 145, current and pinned 159.0.4402.55 | Same Chromium checks. Require withdrawal, a clean control and the pinned five-pass recovery test. Record shared builds honestly. |

Run the packaged flow on Linux and all eight Windows Server 2025 tracks. Compare inventory, permissions and two clean rebuilds per browser against the candidate and 0.14.0 baseline. Preserve the existing regression matrix, including 404 protection cycles, 192 independent observer cases and 168 receiver checks across successful tracks, counted once. Record the initial attempt separately from retries.

On physical Windows 11 check the real toolbar, keyboard, zoom and spoken feedback in all three browsers. Then use a fictional profile with 5–8 consenting Australian adults. Ask them to find the failed row, explain what a completed row establishes and identify the missing evidence. Record only anonymous task totals. Revise and retest if anyone treats failure as proof of prevention or completion as proof of delivery. These checks remain separate from automation.

**Proposed release decision** — Hold publication if the timing or observer failures recur unexplained, any totals disagree with the signed rows, deleted evidence remains visible or private details leak. Document any older unresolved issue even when it does not recur. Review the final test evidence before a separate publication decision.

**Estimate** — 2–3 engineering days for diagnostics and reproduction, 2–3 for the shared calculation and interface, 1–2 for packaging, accessibility and regression checks. Total 5–8 engineering days for a candidate, assuming one developer and working browser infrastructure. Additional root-cause repairs, waiting for hardware or participants, signing and publication are outside this estimate.

**Later options** — Compare one exact destination across two selected saves from the same page hostname, or bring tab blocks and temporary allowances into one review screen. Keep those decisions independent of the evidence view. Existing receipt comparison and tab controls remain available.
