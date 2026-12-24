# Stage 18 · Where did my test address appear?

**Proposed 0.18.0 desktop pilot** · Firefox, Chrome and Microsoft Edge · [Build plan](../plans/2026-12-24-stage-18-watch-destinations.md) · [Pilot exercises](../../stage-18-pilot.md)

## Decision

Give people one place to see **which destinations appeared during this watch, how often, and which requests contained the fictional address or its SHA-256 hash**. A person can inspect the original row and follow browser-linked redirects. Make the hash check a separate choice. Include the earlier Edge failures in the acceptance tests before extending the pilot.

The project brief asks for readable events, destination context, frequency, limits and informed choices (printed pages 1–5). [Stage 17](../../stage-17.md) starts with a single row. Its five-second view is useful for nearby activity. A person looking across a busy watch must still go through individual requests. The [separate three-pass and five-pass experiments](../../tracing.md) can compare hashes, but require repeating a controlled action. The proposed ordinary watch can answer a simpler question in one pass.

### The difference in one example

On 24 December a local replay used the released [Trace log](https://github.com/DJW1080/Transparency-Engine/blob/v0.17.0/extension/trace-log.js) and [review](https://github.com/DJW1080/Transparency-Engine/blob/v0.17.0/extension/trace-review.js) with synthetic browser events, one generated address and assigned arrival times. No network traffic was sent. Both optional test-address checks are enabled in the proposed result.

| Row | Arrival | Observation | 0.17.0 ordinary watch | 0.18.0 proposal |
| --- | ---: | --- | --- | --- |
| 1 | 1,000 ms | Page reports an email field read | No field value | No field value |
| 2 | 1,500 ms | `media.test` · image · HTTP 307 | Address matched | Address matched |
| 3 | 6,500 ms | `cdn.test` · image · HTTP 200 | No exact address match | SHA-256 matched |

The nearby view for row 1 correctly includes **one request**. Row 3 arrived 5,500 ms later. The browser linked both redirect steps. The new summary should show **two requests at two destinations, one address match and one hash match**, even with the timeline filtered to reads. The hash match means one query value equalled the calculated hash. A separate copy could explain it. The extension cannot identify who calculated it, where the value originated, whether it arrived or what anyone kept.

## 1. Review the whole watch

Put **Review destinations** beside the ordinary Trace timeline controls. Make it available with or without a test address. Before the first retained request, show **No requests observed yet. Coverage can be incomplete.** Leave the button disabled until a request exists. Hide it in **Check one action** and both repeat modes.

> **Destinations in this watch**
>
> 2 retained requests at 2 destinations · Through row 3
>
> **media.test** · 1 request · 1 address match
>
> **cdn.test** · 1 request · 1 SHA-256 match
>
> These are browser request observations. A match cannot confirm delivery.

- Include every retained request since Start or Clear through the opening row, regardless of the filter or clock. State when earlier rows were lost. Never include page reports in destination counts. Count every redirect step as one request. Do not merge hostnames by company, port, domain suffix or script hint. Keep each unrecognised hostname separate by row number and outside the known destination count.
- Put destinations with either type of test match first. Within each set, order by decreasing request count then first row ID. If testing is off, order by count then first ID. List rows in ascending ID. Page by 20 hosts, 20 requests or 20 steps. The order expresses what matched a test, never a risk ranking.
- **Destination → View row → Review redirect steps** uses original request details, send and response evidence, service and company references, and existing block guidance. Keep cached, failed, pending and missing-step outcomes separate. A browser-linked chain can cross groups. Changing the visible step never assigns its match to another host. Show neither time offsets from an invented starting point nor an outside-window label in whole-watch mode.
- **Back** restores the invoking button and page. **Close review** returns focus to **Review destinations** with the previous timeline selection and filter intact. Keep one review open. Retain only its watch identity, opening cutoff and drop count, navigation positions and row references. Use the existing **New activity available** and **Refresh review** controls. Update outcomes in place. New starts enter only after Refresh. Do not restart the clock.
- Keep all Stage 17 warnings and withdrawal rules. An inconsistent clock prevents time comparisons, but row order and verified redirect links remain usable. Re-resolve every action against the current log. Any further discard closes the review. A stale control cannot reopen a cleared or replacement watch.

## 2. Distinguish an address from its hash

Under **Follow a generated test address**, add **Also check its SHA-256 hash**, unchecked and disabled until the parent is selected. Explain “Some pages replace an address with a string of letters and numbers. Trace can look for this exact form of your fictional address. A match cannot tell you who made it.” Clearing the parent resets the child. Never accept a real address or a user-supplied hash. Keep the existing possible-email option independent.

Use the existing Web Crypto helper on the UTF-8 bytes of the newly generated fictional address once per generation. Compare the lowercase 64-character hexadecimal result against **whole**, once-decoded query values only. Use exact, case-sensitive equality. Never compute a hash of anything read from a page or a captured request. No substring matching, second decoding, path, fragment, parameter name, body or header inspection.

| Retained request | Single test result | Count treatment |
| --- | --- | --- |
| Literal present, no enabled hash match | Address matched | One literal row |
| Only the enabled hash matched | SHA-256 matched | One hash row |
| Both forms, including repeated parameters | Address and SHA-256 matched | One combined row |
| Checked, no enabled form matched | No match in checked query values | One negative row |
| URL longer than 8,192 characters | Check skipped | One skipped row |
| Hash preparation pending or failed | Test address unchecked | One unchecked row |
| Test option off | No address result | Hide all test counts |

Each enabled request belongs to one category. Duplicates within the same form count once. The sum of the first three categories gives matching requests. Show separate counts of skipped and unchecked requests. A possible email shape is an independent observation that can overlap any row. It never counts as a test match on its own. Preserve the stricter duplicate handling in repeat modes.

Use the same meaning in timeline badges, filters, **Show matches**, request details, the nearby list, the whole-watch list and redirect steps. **Show matches** includes both forms and their combination when the extra check is on. Keep literal-only behaviour and wording when it is off. Do not imply a negative result means nothing was sent.

### Lifetime and privacy

Generate the test pair locally. Do not reveal the address or enable copying until the hash is ready. Continue synchronous observation while preparing. Mark affected starts unchecked, never queue a URL or backfill a row. If preparation fails, keep the watch running, show **Hash check unavailable. Clear rows to try again.** and leave copy disabled. A delayed result must never replace a newer generation.

**Clear rows** closes the review, discards the pair and rotates the address with the chosen options and original deadline. **Stop & erase**, expiry, navigation, permission loss, disconnection or closing either tab withdraws the view and releases references. An outstanding operation finishing afterwards must discard its result. The user’s clipboard, the test page and any receiving service may retain copies.

Keep the five-minute, single-tab, main-document boundary, 200 retained rows and 1,000 page reports. Keep the hash in transient comparison state only. No raw query values, extra page messages, automatic form submission, new network calls by the extension, new permissions, persistent settings, signed format changes or protection changes. Exclude Trace-specific evidence from storage, exports, receipts, imports, print and public logs. The ordinary activity timeline can still record its usual metadata independently.

## 3. Resolve uncertainty in Windows checks

The [previous Windows run](../../stage-17-validation.md#edge-timing-and-retries) needed 15 attempts for eight successes. All seven failures were on Edge before the new review ran. Five comparisons saw a request 1 ms ahead of observation, another job saw two timing gaps in the digest exercise, and one stopped while choosing a saved receipt. The causes remain open.

| Problem | Required action | What counts as improvement |
| --- | --- | --- |
| Ambiguous timing | Pin fractional boundaries with controlled clocks. Report the first original rejection reason, experiment and period using fixed labels. | A 1 ms future start still withdraws the finding. An injected discrepancy gives an inconclusive result. A subsequent clean run must stand alone. |
| Keyboard selection | Select the named page comparison. Verify expansion, focus, available choices, selection and Back after reopening at 320 CSS pixels. | Failure identifies the exact step without exposing a page, receipt or input. A different matching button cannot satisfy the check. |
| Retries obscure reliability | Report first-attempt passes separately from eventual completion. Keep each failed attempt and the exact launched version. | A green rerun qualifies only the tested build. Require two consecutive clean first-attempt Windows matrices on unchanged candidate bytes before describing the intermittent failures as resolved. |

Keep the existing matrix and verified package checks. A passing pinned Edge run cannot replace current Edge. Retain Firefox’s document-identity warning on older versions. Keep synthetic tests, independent receiver evidence, installed browser runs, physical Windows 11 checks and participant feedback separate.

## Acceptance and boundaries

Start with the [local pilot](../../stage-18-pilot.md). The decisive example is a redirect that changes from the address to its hash. The receiver can confirm which form arrived in that controlled test. Trace itself can report only what matched at each step. Also verify an unchanged value, a removed value, both forms on one request and an unrelated value.

Keep hidden connections, inferred script ownership, blocking from Trace, lasting Trace receipts, new collection sources and public aggregation out of this stage. Physical accessibility checks and evidence that participants understand the limits are still prerequisites for wider rollout. Publishing a candidate or changing store listings is a separate decision.
