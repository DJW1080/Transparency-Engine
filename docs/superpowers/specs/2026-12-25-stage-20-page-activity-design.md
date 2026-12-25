# Stage 20 · What did the page do around my action?

**Proposed 0.20.0 desktop pilot** · Firefox 140+, Chrome 145+, Microsoft Edge 145+ · [Implementation plan](../plans/2026-12-25-stage-20-page-activity.md) · [Pilot exercises](../../stage-20-pilot.md)

## The gap

The brief (printed pages 2–5) asks for a readable account of what a page did, where requests went, how often activity occurred and what the evidence means. Someone investigating an email field also needs to see when a read had no obvious network counterpart.

[Stage 17](../../stage-17.md) starts from a timeline row and finds nearby observations. [Stage 18](../../stage-18.md) groups requests across a watch. [Stage 19](../../stage-19.md) compares browser requests around one mark. Its [comparison builder](../../../extension/trace-log.js) skips every page report. A person who sees an empty request table can miss activity that is visible lower down in the timeline.

On 25 December 2026 we replayed two synthetic sequences through the released log and review code at [520782d](https://github.com/DJW1080/Transparency-Engine/tree/v0.19.0), once per browser label. No browser was installed for this replay and no network request was sent. The first sequence below produced zero request groups. In the second, only rows 3 and 6 appeared in the comparison. Those are correct request counts. Both sequences need a separate account of what the page reported.

## What a person should see

Use the same ordinary Trace watch. Enable **Canvas images** and **Audio buffers**, read a drawing, choose **Mark & go to tab**, then read a silent audio buffer. Choose **Compare activity**. Here is an example with ten seconds on each side.

> **Before and after the mark** · Before 10 s · After 10 s
>
> **Page reports** · 2 report groups changed. **Inspect first** · Canvas read · toDataURL · 1 before, 0 after.
>
> **Browser requests** · No browser requests were observed in either period. Some activity can be missed.

| Page reports | Before | After |
| --- | ---: | ---: |
| Canvas read · `toDataURL` | 1 | 0 |
| Audio read · `getChannelData` | 0 | 1 |

A nonzero total opens its original observations. Selecting the audio read explains that the page reported access to samples. Trace has no samples and cannot tell why the page accessed them. This example does not establish fingerprinting.

In the second [local exercise](../../stage-20-pilot.md#the-same-read-with-two-different-requests), a person uses a generated fictional address on a page they control. Both periods include an email field read, a call to `fetch` and a GET to the same hostname. Only one complete query value matches.

| Source | Before · synthetic rows | After · synthetic rows |
| --- | --- | --- |
| Page reports | 1 · Email field read, 2 · fetch called | 4 · Email field read, 5 · fetch called |
| Browser requests | 3 · localhost · GET · No exact query match | 6 · localhost · GET · Test address matched |

**Inspect first** can point to the changed check even when both request counts are one. From the matching request, **Nearby page reports** can show the field read and call without leaving the comparison. Any reports from the other side of the mark retain their own period labels. Timing cannot tell which field supplied a query value. There is no arrow from row 4 or 5 to row 6. Only independent evidence from the controlled receiver confirms what arrived.

## Approaches

| Approach | What it helps with | Trade-off |
| --- | --- | --- |
| Add a separate page report table only | Exposes reads and calls even with zero requests | People must still find the corresponding timeline rows to inspect nearby activity. |
| Start with a request and show the nearest read | A quick way to look backwards | Misses a watch with no requests. Choosing just one read invites mistaken attribution. |
| **Recommended** · Use one mark, two tables and a short guide to changes | Lets someone start from either source, inspect all nearby observations and return to the original count | Requires careful navigation and evidence checks. Limit the extra navigation to one nearby view. |

The recommended scope uses only existing data. It is a planning proposal. The release, hosted testing and store submissions are separate steps.

## 1. One mark, two sources

- Keep **Mark & go to tab**. With any read check enabled, use **Compare activity** for the heading and finish control. With all read checks off, retain **Compare requests** and the Stage 19 request experience. Say **Page reports were off** instead of displaying zeros. Enabling only the address or URL checks does not enable page reporting.
- Capture one immutable split on local arrival order. Before runs from Start or the latest Clear up to the mark. After starts with the next local row number at the mark and ends at the last row at Compare, inclusive. A delayed report belongs where it arrived. The split survives equal timestamps. Show the actual duration on each side. Unequal periods can affect totals. Do not calculate rates or claim an action caused a change.
- **Browser requests** keep Stage 19 grouping, ordering, independent query checks, original steps, match counts and limits. A redirect step counts once. Changing a response can refresh its outcome in place without moving the step to a different period.
- **Page reports** group by kind and exact API, independent of possible script host. Keep reads and calls distinguishable with text. List enabled read categories and state that network call reports are included when any read check is on. Order reads by email getter, canvas `toDataURL`, `toBlob`, `getImageData`, audio `getChannelData`, `copyFromChannel`. Within calls use `fetch`, `XMLHttpRequest.send`, `sendBeacon`. Show only observed groups. A zero on one side means no report observed for that group in that period. Use **No page reports observed in either period** for an enabled but empty view. Keep the other table usable if either is empty.
- A reported call has no known arguments, destination or outcome. A browser request has no verified source field. Never add the two counts, pair rows by proximity, use a possible script host as a destination or infer ownership, purpose, delivery, safety or harm. Keep the existing possible script host caveat on the original report detail. Omit that hint from comparison summaries, lists and grouping keys. Leave the independent timeline and nearby review unchanged.
- The comparison stores local row references and fixed API labels. Reject missing, duplicate, out-of-order, wrong-side, wrong-kind, unrecognised or incomplete membership for either source. Every retained row through Compare must be accounted for exactly once. Withdraw the complete result on inconsistency or the first discard. Never silently present a partial reconstruction.

## 2. Help the reader choose where to start

Above the two tables, use **What to inspect first** with at most one **Inspect first** suggestion per source. Show the number of groups with a qualifying change for that source. The link scrolls to and focuses the matching row heading. Only nonzero period totals open lists. Breakdowns remain plain text. All groups remain available in the tables. Keep request guidance available even when page reports are off. The suggestions never score risk or infer a data flow.

- For requests, prioritise a change in any of the three counts for exact, hash or both matches. A request matching both counts once. Next consider a change in possible email count. Either check qualifies only if both periods contain starts, that check was enabled and it covered every start on both sides. Evaluate the two checks independently. Finally consider a difference in total starts, including one-sided activity. Count a group once. Break ties by the largest absolute difference in starts and then the earliest original row. Quote the actual counts and applicable checks from both sides.
- A skipped, unchecked or unexpectedly disabled result makes that check incomplete for its group. Keep the breakdown and say **Some query values were not checked. Compare the original rows.** One exact match before and one unchecked start after cannot support a change in matches. If that is the only difference, give no suggestion and make no claim of equality.
- For page reports choose the largest absolute difference in counts, breaking ties by the table order. The first example has two changed groups and one suggestion.
- Give explicit off, empty and limited messages precedence over any claim of equality. When suitable, say **The recorded counts and checks were the same** or **The recorded report counts were the same**. If checks were off, refer only to counts. Equal counts cannot establish that the operations or payloads were identical. Never say that nothing happened.
- Keep coverage warnings next to the result and in the review. The page can suppress or imitate reports. Distinguish unavailable hooks or document identity, uncertain website access and the 1,000-report cap from the fixed counts. A later warning may apply outside the comparison. Late reports and long URLs cannot change a past suggestion.

## 3. Follow the evidence and return

- A nonzero count opens all its contributing rows in arrival order, 20 per page, even under a conflicting timeline filter. Show each row’s own period and local number. Zero is plain text. **View row** explains the individual observation and labels its frequency across both periods through Compare. Offer the existing browser-linked redirect steps for requests only.
- Starting from a primary request detail, offer **Nearby page reports**. Starting from a primary read or call detail, offer **Nearby requests**. Reuse Stage 17’s inclusive ±5,000 ms arrival window through the fixed cutoff. Include ties and both sides of the mark. Show the signed offset and each row’s own period. Group requests by destination and separate reads from calls as in Stage 17. Preserve unrecognised-host isolation. Context rows never increase the original count.
- No additional nearby jump from context details or redirect steps. Context request details may still open their recorded redirect steps through Compare. Steps outside the window carry an explicit label and stay out of nearby totals. A missing or inconsistent clock suppresses only the timing comparison. Show **Could not compare times** and preserve the original rows. Keep an empty window distinct from disabled checks. State that the window ends at Compare and may contain less than five seconds on either side.
- Back retraces the steps, detail, group, page and exact invoking control. **Close review** from any level restores the original count, filter, selected event and table position. Opening a suggestion focuses the matching table row, never starts a second review. Maintain visible focus, keyboard access, forced colours, 320 CSS pixel reflow and 200% zoom. Do not announce each live event.
- One review at a time. No Refresh inside a comparison. Independent nearby and destination views retain Refresh. Keep intentional filter and timeline selection behaviour. Guard delayed clicks, queued draws and late browser updates against watch replacement, expiry, resets, invalid membership and discarded rows. Responses may update original evidence without moving focus.

## 4. Privacy, limits and release evidence

One top document, five minutes, at most 200 live rows, 1,000 forwarded page reports and the existing 8,192-character URL check limit. **Reset comparison** removes the split and its review. **Clear rows** also empties the log and rotates the test address. It does not reset the clock or restart exhausted page hooks. Stop, expiry, disconnect, navigation, loss of access and closing either tab erase the live evidence.

No new capture source, permission, dependency, storage, blocking rule, account, remote request or receipt field. No field values, samples, pixels, API arguments, raw URLs, browser request IDs or new data exports. Keep comparison evidence out of print, history, local and session storage, signed snapshots, diagnostics and exports. The existing generated address field stays the sole intentional display of that fictional value. Do not use page text as markup. Repeat, controlled and action checks remain separate modes.

[Stage 19 Windows](../../stage-19-validation.md#windows-verification) required retries for timing warnings on both Chromium browsers and a separate request batch failure on Chrome. The causes remain unknown. Extend diagnostic coverage and bound the batch in the test drivers. Keep timing rejection, independent receiver controls, the nine Linux configurations, eight Windows configurations and distinct physical and participant checks. Two independent clean Windows matrices on identical ZIPs are still required before calling the reliability issue resolved.

The builder can choose layout details, component boundaries and copy beyond the stated evidence labels. A change to what is observed, kept, transmitted or treated as proof needs a separate decision.
