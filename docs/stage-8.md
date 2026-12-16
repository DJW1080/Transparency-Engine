# Stage 8 · Follow a test address, explain the evidence and prepare for a pilot

**Original plan for 0.8.0 · 17 December 2026 · Firefox, Chrome and Microsoft Edge desktop**

**Implementation update** · The [candidate and validation record](stage-8-validation.md) now track actual outcomes. For a walkthrough, [try Repeat a test](tracing.md#repeat-a-test-with-two-fictional-addresses). The estimates and gates below are the original plan.

**First decision.** Can we distinguish a request that changes with a fictional email address from one that keeps sending an old copy? Spend the first two developer days testing this distinction. A convincing-looking false result would make both the summary and the pilot misleading.

This plan builds on [v0.7.1](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1). The [Stage 7 retest](stage-7-retest.md) records 140 passing Node tests, 300 protection cycles and 72 separate flow cases on Linux. Those results belong to 0.7.1. Every Stage 8 result below is a target.

## Sequence and effort

| Work | Developer days | Result needed to move on |
| --- | ---: | --- |
| [8.1 · Guided live test](superpowers/plans/2026-12-17-stage-8-trace.md) | 8–12 | The changing and fixed cases produce different, reproducible results in all three browsers. |
| [8.2 · Plain-language Inspect](superpowers/plans/2026-12-17-stage-8-summary.md) | 5–8 | Each finding opens the correct original evidence. Printed references agree. |
| [8.3 · Windows and accessibility](superpowers/plans/2026-12-17-stage-8-readiness.md) | 5–8 | Six browser/version combinations checked, including real toolbar actions. |
| Privacy, independent review and fixes | 5–7 | Data inventory and reviewer findings resolved or explicitly held. |
| Australian pilot and wording revisions | 4–6 | Five to eight adults try the synthetic tasks. Record misunderstandings and retest changes. |
| Three store submission packs | 3–4 | Build, listing, disclosures, support and reviewer steps prepared for each store. |
| **Total** | **30–45** | **A decision about submission readiness for each browser.** |

One full-time developer working sequentially at five days per week gives **6–9 working weeks**. The two product features take **13–20 days** of that total. Allow **7–12 elapsed weeks** if devices, recruitment and external review add one to three weeks that cannot overlap. This planning range includes one round of modest fixes. It excludes reviewer labour, major redesign, a separate ten-person confirmation round, store decisions and post-approval tests. Re-estimate after the first two days and the first Windows run. The earlier store-launch estimate included later distribution work. These scopes overlap.

Start arranging Windows access, a reviewer and a recruitment route during the first week. The summary can use existing signed examples while the live experiment is being tested. If tracing fails its gate, keep it out of the candidate and test the summary separately. A failed browser gets its own hold.

## 8.1 · Does the request change with the address?

[Live Trace](stage-7.md#follow-a-test-address) checks one generated address. [Flow Lab](tracing.md) can already change a fictional address offline. Bring the comparison into a separate, opt-in **Repeat a test** in Trace. Use a page the tester controls, starting with the loopback fixture.

1. Generate two distinct fictional addresses, A and B, once in the open Trace view. Show the tester one at a time. The tester pastes each address and performs the same action. The extension never fills or submits a form.
2. Run **A → B → the original A**. The tester starts and ends each pass explicitly. Assign observations by request start, even if a response arrives during the next pass.
3. Compare each whole URL query value, decoded once, against both addresses and both locally computed SHA-256 hashes. Never hash a person's field value. Keep the existing single-address option and before/after comparison available outside this mode.
4. Show a result per destination pattern and link to the individual live rows. Separate each redirect step. Show browser stages, cache and outcome separately from the match.

| Example on a controlled page | What the person sees | What they can conclude |
| --- | --- | --- |
| A, B, A | Address followed the changes | The three observed query values matched the sequence. |
| Hash of A, hash of B, hash of A | SHA-256 followed the changes | A derived value matched. The raw address need not appear. |
| A, A, A during the same three actions | Same value each time | The middle request still contained A. A nearby field read cannot identify the source. |
| Incomplete, conflicting, skipped or missing observations | Inconclusive, with a reason | Other encodings, request bodies and missing coverage remain possible. |
| No visible request in any pass | No request observed | This says only what was visible during the test. |

Require one unambiguous request step per pass for a positive or fixed result. Group by exact destination host, method, resource type, known endpoint ID if supplied, and redirect hop. This describes a pattern. Different unrecognised paths can share it. Do not identify a specific route from a host alone. An incomplete document identity, known permission gap, skipped check in the group, loss of rows, mixed representations or competing matches prevents a positive conclusion.

**Guardrails.** Use the existing network-only Trace connection. One selected top document, five minutes, 200 rows and an 8,192-character URL limit. Keep generated addresses and hashes in the Trace view only. Store only categorical matches and row references in the live log. Clear rotates both addresses without extending the clock. Stop, expiry, a document change, lost access or closing either tab erases the test. Warn that the page, server or clipboard can retain copies. No new browser permissions, automatic uploads, real field reads, request bodies, headers, persistent comparison data or changes to signed v1 receipts.

**Proof boundary.** A URL match cannot identify the responsible script, confirm receipt or reveal later server access, retention or sale. Only the independent test receiver can confirm arrival in this exercise. Keep its result on the fixture page.

## 8.2 · What happened on this page?

Start at **Shield → Inspect**. Improve the existing summary above the request tables. The signed snapshot supplies the facts. The installed directory supplies the interpretation. Trace-only results stay in Trace, even when the user saves a receipt during a test.

> **Example from a fictional Firefox snapshot**<br>
> Some activity may be missing because website access changed.<br>
> The browser recorded four request entries across two destinations.<br>
> Firefox cancelled one image request to media.test under a tab block. **View row 2**<br>
> Two requests matched a documented analytics pattern. **View rows 3 and 5**<br>
> A pattern match cannot tell us which data arrived or how it was used.

- Show known coverage gaps first, then request and host totals for the entire snapshot. Show up to three findings, each with an observation, a limit and a link to the supporting rows. Keep the full list available. Separate page-reported signals from network entries.
- Use the original position in the signed event list, including intervening canvas entries. A link clears conflicting filters, reveals the exact rows, focuses the first and offers a return to the full list. Preserve those numbers in print.
- Require a verified Firefox block decision and cancellation to claim a block. Describe a Chrome or Edge failure as **Failed, cause unknown**. A cached response can occur without a fresh transfer. No observations gives no assurance of safety.
- Apply the same logic after verification to current, saved and imported receipts. A signature failure clears previous findings. Preserve legacy support and keep generated wording outside the signature.

## 8.3 · Can people use and trust it?

**Windows and accessibility.** Record exact Windows and browser versions, ZIP hashes and results. Test current Firefox, Chrome and Edge, plus isolated Firefox 140, Chrome 145 and Edge 145 on loopback pages. Repeat the [browser and restore checks](stage-7.md#reproduce-the-checks). Include real toolbar clicks, permissions, tab blocks, restarts, cached navigation, safe retries, revoke, Clear and earlier receipts. Try controlled sign-in, checkout, video and editing flows without real credentials or payments. Check keyboard-only use, NVDA, Narrator, 200% zoom, high contrast and narrow layouts.

**Australian pilot.** Prepare a supervised session with 5–8 consenting Australian adults across the three browsers. Use disposable profiles and fictional data. Alternate the changing and fixed examples. Ask participants to find a supporting row, explain who can confirm delivery, retry a blocked image safely, end the exception and delete a saved snapshot. Record unaided completion and incorrect conclusions per task, without browsing logs, identifying screenshots or receipts. Keep recruitment details separate. Any claim of proven sale, consent or confirmed receipt from a URL triggers redesign and a repeat check. In a later ten-person confirmation round, target at least nine completing all core tasks unaided. Report actual counts from each round separately.

**Submission packs.** Confirm publisher access, support contacts, licence and distribution choices. Prepare each listing, screenshots from fictional fixtures, permission explanations, privacy notice, reviewer steps and build hashes. Check the earlier Mozilla submission and add-on identity before preparing an update. Use the official [Mozilla](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/), [Chrome](https://developer.chrome.com/docs/webstore/publish) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) instructions. Keep signed installation, upgrade from the previous available build, history expiry, older receipt verification and uninstall checks open until the relevant packages exist.

## Decision at the end

Proceed to a submission decision only after the [readiness checks](superpowers/plans/2026-12-17-stage-8-readiness.md) have evidence. Hold for a false positive, exposed test data, a missed block, a grant that survives revocation, an incorrect evidence link or a misleading claim. Mark unavailable checks **Pending**. A prepared store pack does not mean a submission or approval.

This stage advances the original brief's capture, classification, explanation and user-control goals. Hardware and page-layout monitoring, a Windows application monitor, a public dashboard, registration and automatic bypass remain separate proposals. Windows here means testing the browser extensions on Windows.
