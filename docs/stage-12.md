# Stage 12 · What changed when I did one thing?

**0.12.0 development builds** · Firefox, Chrome and Microsoft Edge desktop · 19 December 2026

Baseline [v0.11.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.11.0) · [Engineering checklist](superpowers/plans/2026-12-19-stage-12-one-action.md)

[Local exercise](tracing.md#check-one-action) · [Pilot guide](stage-12-pilot.md) · [Validation and checksums](stage-12-validation.md)

## The decision

Build **Trace → Check one action**. Help someone find the destinations worth inspecting after a single action on a page. Show what the browser saw, which observations support the explanation, and what remains unknown. The user chooses the action. The extension never records what they clicked or typed.

The original brief calls for plain-language explanations of what happened, who may be involved and how often it happened. [Stage 5](stage-5.md) compares two periods of arbitrary length and opens the latest match. [Stage 10](stage-10.md) controls for variation across visits or fictional email tests. [Stage 11](stage-11.md) checks a block once someone has selected a request. The unanswered question is **which request should I look at first?**

## Install for testing

Use a fresh desktop profile with sync and autofill off. These are unsigned development packages. Allow the extension to observe the test website. Choose Standard mode for the fictional shop.

| Package | Load the extension |
| --- | --- |
| [Firefox](../output/transparency-engine-0.12.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on**. Select the ZIP. Restarting removes the add-on. |
| [Chrome](../output/transparency-engine-0.12.0-chrome.zip) | Extract the ZIP to an empty folder. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select that folder. |
| [Edge](../output/transparency-engine-0.12.0-edge.zip) | Extract the ZIP to a separate empty folder. In `edge://extensions`, turn on **Developer mode**, choose **Load unpacked** and select that folder. |

## A first use

Imagine checking the stock of the blue desk lamp in the [fictional shop](stage-11.md#try-the-fictional-shop). You know the shop offered a stock check. You have no reason to know the name of its image host.

1. Open the shield and choose **Trace → Check one action**. Confirm the watched site. Choose **10 seconds** or **30 seconds** per period. The duration stays the same for all three.
2. Choose **Start quiet check 1**. Trace activates the watched tab. Leave the page alone. When the tab title says **Return to Trace**, switch back yourself. Do the same for **Quiet 2**. Each period starts only when you choose it. This repeats the tab switch as well as the wait.
3. Choose **Start action period**. On the same page, choose **Check stock** once, then wait. Use a harmless action that keeps the document open. Never repeat a purchase, payment, sign-up or form submission for this test.
4. Return to Trace and confirm whether you did the action just once in the last period. Read the summary. Open a nonzero count to see every contributing row. Select an observation to see the browser outcome, any redirect steps, and the evidence behind a service or company association. **Back to results** returns to the same count.
5. If useful, go to the watched tab and review that host, method and type in the shield. Check the rule scope before choosing a block. Trace never changes protection. Use the existing Stage 11 check to test and undo a rule in a separate step. **Stop & erase** removes the live investigation.

The Trace tab title indicates when to return. A manual return keeps the timer from switching away while someone is working. Leaving early interrupts the comparison. After all three periods, Trace asks **Did you do the action once in the last period only?** A negative or uncertain answer leaves the rows available without a conclusion. This is the person's account of the exercise. Trace cannot tell when a click occurred.

## What the result should say

> The browser saw requests to two hosts only in the action period. One request was for data from the shop and the other was for an image from a different host. Timing alone cannot tell us what triggered them.

| Example destination | Quiet 1 | Quiet 2 | Action | What the person can check |
| --- | ---: | ---: | ---: | --- |
| `localhost` · GET · fetch or XHR | 0 | 0 | 1 | Open the shop request and inspect its browser outcome. |
| `127.0.0.1` · GET · image | 0 | 0 | 1 | Inspect the image request. Both hosts in this exercise run on the same computer. |

These are proposed results for the first unblocked stock check. The shop can independently count arrivals. The extension cannot infer that the image is optional, that a specific field was sent or that the two hosts belong to different companies. A browser failure can occur after a server read a request.

### How to decide what changed

Group eligible request **starts** by exact destination hostname, HTTP method and resource type. Show distinct host counts separately from pattern counts. Each redirect step counts once. Record cache hits, failures and unfinished requests as observations. Each period's result includes counts and the mix of browser outcomes, including recorded HTTP status. Keep separate paths, ports and purposes in mind because several operations can share a pattern.

Apply the first matching rule. Examples assume the same outcomes unless specified.

| Evidence | Example across the three periods | Display |
| --- | --- | --- |
| Coverage or timing gap | Missing document identity, lost row or ambiguous start | **Inconclusive** with the reason above any counts |
| Pending response | A row still has no final outcome | **Outcome pending** for that pattern. Recheck it when the response arrives. |
| Quiet periods differ in count or outcome mix | 0 / 1 / 2 | **Already varied** |
| Absent in both quiet periods | 0 / 0 / 1 | **Only in action period** |
| Absent in the action period | 1 / 1 / 0 | **Only in quiet periods** |
| Counts differ with a stable baseline | 1 / 1 / 3 | **Count changed** |
| Same counts, different outcomes | Completed / completed / failed | **Outcome changed** |
| Same counts and outcome mix | 1 / 1 / 1 | **Same counts and outcomes** |

Show action-only and changed patterns first. Next show quiet-only, varying and pending groups, then matching groups. Keep every group reachable. A zero is plain text. Every nonzero count leads to its own rows. If all three periods are empty, say **No browser requests observed in these periods. Some activity can be missed.** A quiet period is a period without the planned action. Background activity can still occur.

### What each destination can explain

- **Observed** — Exact host, method, type, period, row, initiator when available, redirect chain and individual browser stages. Name the host even if the company is unknown.
- **Possible purpose** — Reuse the installed directory. Show whether each explanation comes from an endpoint, a host or just a resource type. Keep the source, review date and any associated organisation beside the evidence. Never assign one row's endpoint to the whole group.
- **Unknown** — Contents, exact cause, confirmed recipient, later access, sale and onward sharing. A cache hit may involve no new transmission. A failed Chromium request has no proven blocking cause.
- **Next step** — Offer the existing manual shield workflow. A Trace row number and an ordinary activity ID come from different logs. Never join them by number or time, or choose an automatic block on the person's behalf.

## Limits and safeguards

- Reuse the request-only watch for the selected web page's top document. Keep the current five-minute deadline and 200-row cap. Other frames, tabs and service activity can be invisible. Ordinary protection and signed browser records continue separately.
- Use the browser's request start time. A late completion updates the original row. A delayed start that changes a finished period withdraws the finding. Explain the reason for uncertainty, especially on Edge 159. Never silently change clocks or retry a user's action.
- When a [request appears to start after its receipt](stage-21-timing.md), Trace stops the check before asking for another action. The affected row remains available with **No period assigned**. Choose **Clear rows and restart** to discard this attempt and prepare Quiet 1 within the original five-minute watch. Trace waits for you to begin.
- Check page identity, website access and Standard or Strict mode at every boundary. Report only the sampled mode. Individual allowances, rule edits, tab switching, caching and periodic traffic may affect results. Ask people to keep settings unchanged throughout.
- Keep comparison state in Trace memory only. No new website access, page hooks, automatic traffic, click logging, form values, request bodies, saved URLs, account, telemetry or receipt fields. The existing request metadata can still appear in ordinary activity. Keep the new comparison out of history, exports and printing.
- **Clear rows** resets the comparison without extending the watch. Erase on stop, expiry, navigation, permission loss, disconnect or closure of either tab. Never use an expired result to direct a user to a rule.

## Browser acceptance

| Target | What must pass |
| --- | --- |
| Firefox 140, 153 and current | 140 shows inspectable rows and an inconclusive comparison when document identity is missing. Verify full comparisons on 153 and current with identity. Only the shield may attribute an explicit Firefox cancellation to a rule when the evidence supports it. |
| Chrome 145 and current | Verify request grouping, stale tab cleanup and the existing block and undo flow. A failed row cannot identify a rule. |
| Edge 145, current and pinned 159.0.4402.55 | Run the Chrome cases in the Edge build. Inject timing disagreement and verify the result is withdrawn. A fresh clean comparison must work. Report actual timing warnings separately. |

Run the three packaged builds on Linux and all eight Windows Server configurations. Keep the Stage 11 protections and receiver checks. Check the native toolbar, keyboard focus, zoom and spoken feedback separately on Windows 11. A popup opened as a tab cannot cover those interactions.

## Delivery and decision to proceed

| Milestone | Acceptance check | Estimated engineering effort |
| --- | --- | ---: |
| 1. Timing and comparison rules | Synthetic tests distinguish background variation, outcome changes and lost evidence. | 2–3 days |
| 2. Guided check and destination details | A person can finish the three periods, inspect every row and return without losing their place. | 2–3 days |
| 3. Packaged regression and accessibility checks | All three ZIPs reproduce. Linux and Windows results, failures and outstanding manual checks are recorded. | 2–4 days |

**Planning estimate** — 6–10 engineering days for one developer familiar with this repository. The range assumes the current drivers and test machines remain available. It excludes waiting for people or hardware, unforeseen platform work, store review and publication. Validate tab switching and timing on all three browsers before polishing the results.

Follow the [Stage 12 facilitator guide](stage-12-pilot.md) for a consent-based pilot. Start with 5–8 adults using a disposable local shop. Ask which host merits a closer look, what changed before the action, which row supports the answer and what could confirm delivery. Include a background-only example and a failed request that reached a receiver. Record anonymous task totals only. Stop and revise if anyone treats timing as proof, failure as safety or a company match as proof of receipt. Before widening the pilot, target at least 9 of 10 new participants completing all tasks unaided and zero unsafe inferences. Publish no success rate until people have actually tried it.

**Out of scope for this stage** — New hardware or layout monitoring, inspection of personal payloads, partner integration, permanent action histories, a Windows proxy, public reporting and store submission. Keep the existing quick marker, fictional-address tests, signed receipt comparison and receiver lab available independently.
