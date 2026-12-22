# Stage 16 · What changed at this destination?

**Design proposal for 0.16.0** · [Implementation plan](../plans/2026-12-22-stage-16-destination-review.md) · [Pilot script](../../stage-16-pilot.md) · [Stage 15 baseline](../../stage-15.md)

## Decision

Plan all three outcomes for Firefox, Chrome and Microsoft Edge. Start with two saved receipts, explain the evidence where the person reads it, then let them review current controls in the shield. Test whether people can use all three together. This is a proposal for the next build. The baseline is [v0.15.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.15.0).

The project brief asks people to be able to see what happened, understand what it could mean, verify a record and choose what to do (printed pages 1–6). The existing whole-site comparison can show many unrelated changes. Stage 15 totals one destination across saves. A person still has to work out which two saves differ and whether a live rule is relevant today.

Keep **Inspect** for reading saved evidence and **Tab protections** in the shield for changing live rules. A one-screen design with a block button beside a historical row would risk changing the wrong page. A new background history index would keep more browsing information for a search already bounded at 30 saves. Keep the existing whole-site comparison, repeat visit, live action check, Trace and guided undo available independently.

## 1. Compare two saves

From **Find recurring destinations** or **Find in saved receipts**, choose an exact destination. Add **Compare two saves** next to each matching page hostname. Only opening this control scans for additional verified saves on that page with zero matches. Do not widen ordinary search results or turn a live snapshot into a save. If no page matches, retain the existing no-results explanation.

Offer two labelled selectors, newest local ID first, with receipt number, issue time, matching row count, incomplete coverage and local expiry. Keep the initial selections empty. Offer distinct, unexpired, verified checkpoints for the same exact page hostname. Keep only the newest verified copy of a duplicate. At least one side must contain the exact destination. Explain missing choices, identical selections, two zeroes and excluded saves. Never substitute a different receipt on the user's behalf. A and B are the person's chosen labels. Order does not establish separate visits or a cause.

### Worked example

Use the [fictional five saves](../../../tests/stage13-fixture.js). On a wide screen the comparison could read as follows. Stack labelled sides on narrow screens.

> **media.test on shop.test** · GET image
>
> **A · Receipt 9** — 2 recorded rows · Completed, HTTP 200 · Rows 2 and 4
>
> **B · Receipt 12** — 1 recorded row · Completed, HTTP 200 · Row 3
>
> B has one fewer recorded image request. Neither save recorded a send or response signal for these rows.
>
> **Limits** — 4 of 5 saves verified. Receipt 9 has partial coverage. The times overlap. The same request may appear in both saves.

The comparison says nothing about a percentage reduction in traffic. Receipt 13 on `shop.test` has only the sibling destination `sub.media.test`. For `media.test` it can show **No matching rows recorded** with no row link. Receipt 14 failed verification, so it is **Unavailable** and cannot stand in for zero. Receipt 7 belongs to `other.test` and stays outside this pair.

### How to read a difference

- Run the existing signed comparison on both **whole** receipts before filtering to the exact canonical destination. Preserve the search coverage summary and pair warnings about partial or missing detail, dropped events, keys, versions, mode, clocks, reversed order and overlap. Distinguish warnings for all saves from warnings for A and B. Same hostname permits different paths, pages and accounts.
- For each method and resource type in either side show A and B totals. Use **Only recorded in A**, **Only recorded in B**, **Count or outcome changed**, or **Same count and outcomes**. Compare the unordered mix of browser outcomes including recorded HTTP statuses and cache detail. Show the split even for two completions with 200 and 404. Keep the existing six outcome categories. Each signed request row counts once, including each redirect step.
- Follow the existing comparison's exact outcome labels. A redirect with an explicit positive cache flag differs from one without it. False and absent cache flags have the same label. For a failed request a change in the cache flag alone affects only **Other observations**. A cached outcome still counts as a cache report even without the flag.
- Put **Other observations** below outcomes. Show changes in counts of prepared, response started, cache reported and neither stage recorded, even if the outcomes match. These observations can overlap. Absence of a signal leaves that stage unknown. Avoid any overall “unchanged” verdict. Do not assign cause, prove delivery or attribute a change to protection.
- Each positive count opens its own original references, up to 20 at a time. Page through up to 20 groups at once. A reference opens one freshly verified row, with its side, receipt, method, type, outcome or observation and page checked again. Back restores the page, expansion and focus. Changing a selector discards old results. Changing a page or destination also clears the choices.
- Recheck the complete saved set before and after asynchronous reads and before displaying, paging or returning. Include nonmatching saves, membership, expiry and altered contents. Reject invented selections. On change, failure or expiry, withdraw results and explain how to reopen. Discard late replies after cancellation or close. Closing Inspect discards the comparison.

## 2. Explain the evidence

Give each group a short factual summary, with visible coverage limits and a way to check the original row. In the installed filtered detail, present four short answers alongside the existing row. Use the same evidence language on a live shield row. Keep direct observations separate from any labelled directory association or possible use. A provider hint for one request cannot describe every request in a group.

| Prompt | Example for the failed POST in the mixed fixture |
| --- | --- |
| What did the browser record? | The browser prepared a POST to objects.test. A response started, then the request failed. |
| What could that reveal? | Some data may already have left. A POST can carry information supplied to a page. |
| What is unknown? | This receipt does not show the contents, who received them or what anyone kept. |
| What can I check? | Review the original row. To check current rules, open the shield on the page you mean to review. |

Base this text on existing request, stage, delivery and identification helpers. Preserve uncertainty for a cached redirect, an unconfirmed request, absent stage fields and a completed HTTP error. Distinguish a loaded script from evidence of an event. Never infer a specific field, intent, owner or transfer from a hostname. No external link, replay, automatic navigation or rule action in filtered detail.

## 3. Review tab protections together

Make **Tab protections** reachable from the shield even with no blocks or only an allowance. Route existing Manage links here. Show the current page and mode, access or storage warnings and two sections, **Tab blocks** and **Temporary allowance**. Show a verified empty state for each. If a read fails, show **Could not check** for the affected section with a refresh action. Keep existing persistent site rules and the Chromium rule match report distinct.

For each entry show the page scope, exact destination, method, resource type and lifetime. Distinguish image from imageset. Group by scope on this page or a different site in this tab. Show uncertainty if the page or access cannot be determined. Matching scope alone cannot prove a rule took effect. Example for one destination, a GET image allowance and a POST network request block are two separate controls.

| Behaviour | Firefox | Chrome and Edge |
| --- | --- | --- |
| Page scope | Exact page hostname | Page hostname and its subdomains |
| Temporary allowance | Next matching GET, up to 60 seconds. Show remaining time. Use, expiry, attempted navigation or background suspension can end it. | Can cover repeated matching third-party GETs, including on a return visit. No countdown. It can survive worker suspension. |
| Tab block | Exact destination, method and type on HTTP or HTTPS across paths and ports | Same destination, method, type, schemes, paths and ports |

One allowance per tab. Replacement, revocation, mode change, clearing activity, tab closure or session end can end it. A matching block takes priority. Tab blocks survive navigation, clearing activity and mode changes until removed, the tab closes or the session ends. **Remove block** restores normal evaluation for that scope. It never creates or restores an allowance. **Revoke allowance** targets only the displayed allowance. Keep the guided comparison's **Undo block** tied to its original change. No bulk reset, new kind of rule or automatic retry.

Refresh on entry, return to focus, state changes and expiry. Preserve keyboard focus when possible. Bind **Remove block** and **Revoke allowance** (including Home revoke) to the displayed tab, page identity where known, exact scope and a transient revision. Invalidate on replacement even with identical scope, on relevant page or rule changes and on background restart. Existing creation, replacement, guided Undo, Clear and global settings retain their own checks and confirmation scopes. They invalidate affected reviews. Do not retain a new identifier in storage or pass a saved destination into the shield.

Reject stale or incomplete edits immediately before submitting a write in the existing serialised path. Require a fresh choice on conflict. A change of page after submission cannot cancel a browser write. Check the result, refresh current state and report the change for its original scope only if confirmed. Never retry, roll back automatically, apply it to the new page or restore a closed tab's rule. A failed or uncertain write needs a visible warning and a fresh read.

## Common limits and definition of done

- Desktop Firefox 140+, Chrome 145+ and Edge 145+. Keep the existing Firefox 140 live comparison limitation separate from full saved review. Reuse the shared Inspector and shield logic. Preserve existing browser-specific rule lifetimes.
- Keep signed receipt v1, 2,000,000 bytes, 200 events per receipt, 30 saves and the existing 1, 7 or 30 day expiry. No new permission, dependency, persistence, log, synchronisation, upload, visit or payload capture. Choice and view data stay in memory and out of URLs, signed files, print, imports and the standalone viewer. Existing rule edits use their normal storage.
- Verify each increment in all three packaged builds with fictional data. Verify clean rebuilds, the full Linux and Windows test matrix and retained regression diagnostics before proposing a release. A stale edit, incorrect row, disclosure or unsupported claim stops promotion.
- Run the [physical Windows 11 and comprehension checks](../../stage-16-pilot.md) separately. Keep automated results, hands-on results and participant totals distinct. Report outstanding work even for an unsigned preview. For wider use require all physical checks, all three browsers represented in the pilot, at least five attempts per task, at least 80% unaided on each task and no dangerous misunderstandings. Revise and retest any failed task.
- Budget **8–12 developer days** for one developer. Allow 3–4 for saved comparison, 1–2 for explanations, 2–3 for controls and 2–3 for verification and pilot preparation. Scheduling people, hardware access, unresolved test failures and publication are extra. The main uncertainty is reproducing rule changes during an open popup across the two background implementations.

The builder may choose the exact layout, internal helper split and phrasing that preserves these meanings. The pilot will test whether the distinction between past evidence and current settings is clear.
