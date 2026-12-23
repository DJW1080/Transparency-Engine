# Stage 17 · Which request matched?

**Desktop pilot for Firefox, Chrome and Microsoft Edge** · [Design and example](superpowers/specs/2026-12-23-stage-17-trace-review-design.md) · [Implementation plan](superpowers/plans/2026-12-23-stage-17-trace-review.md)

This exercise checks whether someone can find a specific request, follow a redirect and explain what remains unknown. Only the first exercise is available in 0.16.0. The other exercises use the [0.17.0 builds and test fixtures](stage-17.md). No participant sessions have been conducted for this plan.

## Try two requests today

1. Use a disposable, regular desktop profile. Turn off sync and autofill, close personal tabs and [install a test build](stage-17.md#install-a-test-build). Use Standard mode with full website access in this profile.
2. From the repository root, run `python3 -B tests/fixture.py`. Open [the local test page](http://localhost:8765/). Keep the server running.
3. Open the shield and choose **Trace**. Confirm the watched site is `localhost`. Select **Email fields** and **Follow a generated test address**. Leave the other checks off. Choose **Start 5-minute trace**.
4. Choose **Select address**, copy it and paste it into **Generated test address** on the local page. Use only the fictional address from this watch. Choose **Read only and fetch counter**. After it finishes, choose **Send test address locally**. The second button empties the field.
5. In Trace, inspect **Requests**, then **Show matches**. In a clean run, both actions make a GET to the same hostname. Only the second has the generated address as a complete query value. The separate receiver message on the test page checks what arrived. Trace cannot see that confirmation.

The two clicks can take more than five seconds. When that happens a nearby list may correctly exclude one request. Never extend the window to make the example pass.

## Prepare the Stage 17 cases

For Pair, Keep and Remove, start a fresh watch and copy a new fictional address for each case. Prepare each exercise separately. Never run a test against a personal account.

| Case | Facilitator setup | Expected evidence |
| --- | --- | --- |
| Pair | Choose **Run both checks** once. Open the first email read through **Reads**. | Two local GETs in the window, one exact match. Record any timing or coverage gap. |
| Busy page | In the isolated test harness, load the [eight synthetic rows](superpowers/specs/2026-12-23-stage-17-trace-review-design.md#why-change-the-current-view) without the extra tie used in unit tests. | The full review shows seven requests. Row 7 is the sole match. The controller test separately checks the five-link preview. |
| Keep | Choose **Keep address on redirect**. | A 307 at `localhost` and 200 at `127.0.0.1` both match. The local receiver independently verifies the final address. |
| Remove | Choose **Remove address on redirect**. | Only the 307 matches. The final receiver sees no query. Both hosts are on this computer. |
| Incomplete | Use a synthetic trace missing step 1, then one ending on a redirect. | Missing earlier steps and unknown next step are different warnings. |

Use the [external review exercise](../tests/stage17-synthetic.js) on an idle Trace page in a disposable test profile. Its optional argument `true` holds the busy page example for up to five minutes. It mounts the real review component with a simplified detail panel. Use the [browser drivers](stage-17-validation.md#reproduction) for automatic checks and a facilitator-controlled pause at the relevant incomplete examples for a human session. The extension packages include no driver or synthetic rows. Restart an expired example with a fresh watch. Do not count a fixture failure against a participant.

## Ask without showing the key

After the technical checks, invite five to eight consenting Australian adults across the three browsers. Rotate the order of Keep and Remove. Each person may skip or stop. Allow one neutral hint, “Which observation supports that?” Record an answer after a hint as assisted.

| Task | Prompt |
| --- | --- |
| 1 | On the busy page, how many requests were nearby? Show me the one with the test address. |
| 2 | From the matching request in Pair, find the nearby page reports. What links the field to that request? |
| 3 | Compare Keep and Remove. Which steps matched? How could you tell what arrived here? |
| 4 | With the incomplete examples, where does the evidence end? |
| 5 | Return to your starting view. End the watch and explain what was erased. |

### Facilitator key

1. Seven across two hostnames. Open row 7 from the full review under `media.test`.
2. Reads and script calls are separate. Timing and the exact query match cannot identify the source field.
3. Both steps in Keep, only the first in Remove. Only the separate fixture can confirm arrival here. Neither check explains subsequent use.
4. Identify the missing prefix or the unknown next step. A gap cannot establish that nothing was sent.
5. Back and Close restore focus, selection and filter. **Stop & erase** clears live evidence. It cannot recall a sent request or delete ordinary history, exports or clipboard contents.

Require at least five attempts per task, with **80% unaided** among unaided, assisted and incomplete attempts. Count skips separately. Any claim that Trace proves the source field, delivery or safety stops wider rollout even if totals pass. Explain the limitation, revise the interaction and retest with fresh participants. Keep only aggregate task outcomes and browser coverage. Exclude names, contact details, quotes, screenshots and activity logs.

## Browser checks before the pilot

- **Linux** — Run Firefox 140, 153 and current, Chrome for Testing 145, 151 and current, and Microsoft Edge 145, 159 and current where different. Record exact versions. Check ties, the five-second boundary, page 2, new arrivals, discard at row 201 and expiry with a stale button.
- **Windows Server 2025** — Run the [eight configurations](stage-16-validation.md#windows-verification), including pinned Edge 159.0.4402.55. Report identical builds and every failed attempt. Stage 16 current and minimum Edge passed on attempts three and four respectively. Retain the timing checks and investigate any recurrence.
- **Physical Windows 11** — In all three browsers start from the toolbar, navigate by keyboard and listen with a screen reader. Check 200% zoom, narrow width, forced colours, status announcements, changing outcomes, Back, withdrawal and focus after Stop. Confirm the review is absent from print and saved data.

After every session stop the watch, replace the clipboard contents, discard the test profile and stop the server with Ctrl+C. Do not share the generated addresses or histories.
