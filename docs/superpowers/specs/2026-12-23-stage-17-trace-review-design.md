# Stage 17 · What happened around this read?

**Design for the 0.17.0 desktop pilot** · Firefox, Chrome and Microsoft Edge · [Implementation plan](../plans/2026-12-23-stage-17-trace-review.md) · [Test exercises](../../stage-17-pilot.md)

## Decision

Give people a way to check a suspected connection between a reported read and a particular request in the same live Trace. A person can start with either observation, inspect every retained candidate within five seconds and follow the browser’s redirect steps. The central question is **which statement can I support with which row?**

The project brief calls for a readable sequence, company context, frequency, evidence and meaningful choices (printed pages 1–5). [Stage 16](../../stage-16.md) compares saved requests and reviews live controls. It deliberately excludes sensitive Trace observations from signed history. Bringing that history into a live investigation would mix different visits and expose data people expected to disappear. Keep this new work inside a single ordinary, opt-in watch.

The proposed changes share one screen and one source of data. The first two let someone investigate in either direction. The third answers a different question about a relationship the browser can actually observe. The [build record](../../stage-17-validation.md) tracks the implementation and distinguishes it from a release.

## Why change the current view?

In 0.16.0, [Trace](../../tracing.md#what-the-live-view-can-show) shows up to five nearby observations from the other source, sorted by proximity. Opening one replaces the selection and resets the filter. Redirects appear as a line of hostnames. The [0.16.0 details panel](https://github.com/DJW1080/Transparency-Engine/blob/011d27f85f525338c2fbd1bc0a75a705e0b929e4/extension/trace.js#L647) already explains an individual request well. The blind spot is what people cannot see together.

A synthetic replay of the 0.16.0 log on 23 December used the following rows, spaced 100 ms apart. Times were assigned in memory to exercise the preview rule. This is a demonstration, separate from an installed-browser test.

| Trace row | Source | Observation | Generated address check |
| --- | --- | --- | --- |
| 1 | Page report | A script reportedly read an email field | Does not inspect the field value |
| 2–6 | Browser | Five GET image requests to media.test | No exact match on any of the five |
| 7 | Browser | GET image to media.test, HTTP 307 redirect | Exact match |
| 8 | Browser | GET image to cdn.test, HTTP 200 | No exact match |

The five nearest requests are rows 2–6. The only exact match is the sixth request. Even a perfect time sort cannot answer which request carried a particular query value. A separate [local example](../../../tests/fixture.py#L60) deliberately reads a field and requests an unrelated counter on the same host.

## 1. Start with a page report

Keep the existing quick links. Under a selected read or script call add **Review nearby requests**. Show the preview size and full retained count, for example **Showing 5 of 7**. Offer review when empty too. Opening it preserves the timeline filter and source row. The view uses all eligible retained rows even if the filter hides requests.

> **Email field read · Trace row 1**
>
> The page reported a read. Its value was not recorded.
>
> **7 requests at 2 destinations** · Within 5 seconds either side
>
> **media.test** · 6 requests · 1 exact test-address match
>
> **cdn.test** · 1 request · No exact match in 1 checked request
>
> These reports can arrive out of order. Timing cannot tell us which request, if any, used the field.

- Use the local receipt time already on each row, inclusive of 5,000 ms in either direction. Label rows **Received earlier**, **Same recorded time** or **Received later**. Include the absolute difference in milliseconds. These are arrival times in Trace. Do not infer script execution order.
- Group request starts by the exact stored browser hostname. Preserve subdomains, IP literals and different original rows. Do not group by company, path, presumed owner or possible script host. Host groups can contain different ports and operations. Keep unrecognised host cases reviewable individually, without guessing a common identity.
- Order groups by decreasing request count, then by first retained row ID. List observations in increasing Trace row ID. Page groups and rows separately in lots of 20. Every row, including number 21, must be reachable. A redirect hop counts as one request row. List method, resource type, status and the state of each enabled query check.
- For each destination count exact, checked without match, skipped and unchecked separately. Only show a match total when the generated-address option was chosen. Show possible email shapes as a separate observation. A single request carrying both indications still counts once. No risk score or “most likely recipient”.

## 2. Start with a destination

Use the existing **Requests** filter, choose a concrete request and select **Review nearby page reports**. The anchor is that one row, even if other requests have the same destination. Show separate **Reads** and **Script calls** counts and lists. Each entry shows its row, report type, arrival offset and possible script hostname if available. Preserve unknown script hosts. Do not assign a page report to code at the request hostname.

Selecting **View row** opens the original Trace details, including existing service basis, company references, outcome, send and response evidence where available. A request’s query evidence stays on that request. A page report can be inaccurate, suppressed or fabricated. A request might come from another copy of the same value. Never combine the two into a claim about who read or transmitted it.

The active toolbar filter stays intact while viewing an original row through this view. **Back to review** restores the group, page and exact invoking button. **Close review** returns to the original timeline selection and its existing filter. Keep navigation shallow. A second review starts only after leaving the first. Normal timeline selections, the five quick links, **Show matches** and manual comparison links retain their current behaviour outside review.

## 3. Follow one redirect

Offer **Review redirect steps** from any ordinary Trace request with a known redirect, including a lone redirected row or a retained later hop. Also offer it from an inspected request inside review. Use only the existing chain and hop values produced by [RequestInspector.capture](../../../extension/identify.js#L358) in the same watch. Never reconstruct a connection from matching hosts, script hints, timing, query matches or adjacent row numbers.

> **Browser redirect steps**
>
> **1 · media.test · Row 7** — GET image · HTTP 307 · Test address matched
>
> **2 · cdn.test · Row 8** — GET image · HTTP 200 · No exact query match
>
> The generated address matched a complete query value at step 1. The check found no exact match at step 2. It cannot check other formats or confirm delivery.

Each step links to its own original evidence. Keep method changes, cache flags and browser outcomes separate from the query check. A failed request may have arrived. A cached response may involve no new server visit. An exact match tells us what appeared in a request URL. It cannot establish the source field, the contents of a message body, forwarding, storage or later use.

Use the full retained chain, even beyond the five-second window. Mark additional steps **Outside nearby window** and keep them out of nearby totals. Label a missing prefix or internal gap **Missing steps**. If the last observed hop redirected, show **Next step unknown**. When the chain cannot be validated, show only the selected row with **Redirect details unavailable**. Never invent a destination from a redirect response. If the prior request had already been discarded before capture, a new chain may start at step 1. Retain the coverage warning.

## Review lifetime and limits

- Keep an opening row limit, the anchor ID, selected IDs and navigation position only. Resolve all rows against the current log. The review is a fixed selection of starts through that limit. New starts must not reorder the list under the reader. A quiet **New activity available** notice offers **Refresh review**. Refresh reopens the same anchor at the first page, includes newly retained observations and leaves the watch clock unchanged. Update outcomes of included rows in place as responses arrive.
- A live calculation uses the current session, a fresh review identity, the opening upper row ID and the dropped count. Verify these before any action, including a queued callback. If any further row is discarded, withdraw the open review and its links. A new review can be started from a retained row with an explicit partial-coverage warning. A partial run, a missing document ID, an interrupted hook, a skipped URL or the page-report cap is never evidence that nothing happened.
- Distinguish **Read checks were off**, **No reports observed in this window**, **Could not compare times** and **Earlier rows were discarded**. With missing, non-finite or backwards receipt times in the retained range, omit timing groups and offsets. Allow individually verified browser steps to remain readable. A forward clock jump can conceal observations. This feature does not assess causality or the completeness of elapsed time.
- Respect the five-minute deadline, 200 retained rows, 1,000 page reports and 8,192-character URL check limit. Choosing **Clear rows** closes the review and rotates the generated address if enabled. Stop, expiry, lost permission, navigation, disconnect, closing either tab or changing watches removes the review and all references. Never extend the watch, retry a request, choose a protection rule or start a new check from this view.
- Keep the review inside the existing non-printing live area. No page changes, request bodies, headers, values, additional hooks, permissions, network lookups, persistent state or changes to signed receipts. The generated address remains visible only in its existing test input. Ordinary activity records and signed history keep their current behaviour. No review data in storage, URLs, diagnostics, imported views, print, saved receipts or exports.
- Use real buttons with distinct accessible names, stable focus and a polite status for explicit actions or withdrawal. Do not announce each incoming event. Labels must still work at 320 CSS pixels, 200% zoom, keyboard only and forced colours.

## Browser and release boundaries

| Desktop target | Stage 17 behaviour | Specific check |
| --- | --- | --- |
| Firefox 140–152 | Read-only context with a visible document-identity limitation when unavailable | Existing live comparison verdicts remain limited. No silent upgrade of confidence. |
| Firefox 153+ | Same review with document checks when supplied | Reject wrong-document rows. Confirm navigation and tab cleanup. |
| Chrome 145+ | Same review in the Trace tab | A background worker restart cannot attach old review state to a new watch. |
| Microsoft Edge 145+ | Same shared code and UI | Run separately on Edge. Preserve clock and incomplete-evidence checks, including the pinned 159 build. |

Scope is ordinary **Start 5-minute trace** only. Preserve the separate request-only **Check one action**, three-pass and five-pass tests, including their timing rejection rules. Their route and digest comparisons remain separate. Browser-installed fixtures, independent local receiver checks and physical pilot results are different evidence. The [Stage 16 Windows retry history](../../stage-16-validation.md#windows-verification) and outstanding hands-on checks carry forward. Changing public listings or submitting 0.17.0 is a later decision.
