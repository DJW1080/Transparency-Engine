# Stage 11 pilot · Can someone check what changed?

**Facilitator guide for Australian desktop users.** This is a study plan. No participant outcomes have been recorded. The software checks run separately.

## Aim and preparation

Find out whether people can use the shield to limit one optional request, keep the main task working and undo the change. Check whether they distinguish a browser observation from server confirmation. Compare this short task with the five-pass Trace experiment. They answer different questions, so report their results separately.

- Start with 5–8 consenting adults of mixed experience. Offer keyboard, screen reader and magnification support. Alternate which task comes first. Rotate Firefox, Chrome and Edge. Treat the first round as a way to find problems.
- Use a fresh, disposable desktop profile per participant with sync, autofill and clipboard history off. [Install the matching 0.11.0 build](stage-11.md#install-for-testing), grant website access and start in Standard. Use the real toolbar. Check the clock and the setup yourself first. Never enter real details.
- For the shop, run `python3 -B tests/stage11.py --pilot` from the project root and open the printed local link once. It should show **Blue desk lamp**. Keep the terminal out of view. Restart the server for each attempt. The guided `--serve` version gives away the steps.
- For Trace, use a separate tab and `python3 -B tests/fixture.py`. Open [the five-pass page](http://localhost:8765/repeat?passes=5). Choose the address-in-query case, reset it and collapse facilitator controls. Keep the receiver result visible only when discussing its evidence. [Trace instructions](stage-10.md#run-a-live-test) are for the facilitator.
- Use a separate anonymous tally for each round. No recordings, names, real aliases, screenshots, browsing files, diagnoses or free-text profiles. Do not invite people through the extension. The fixtures use loopback and keep test counts in memory.

## Consent script

> We are testing how clearly this tool explains browser activity. You can skip a task, ask for assistance or stop at any time. Use only the fictional shop and the test addresses provided. I will observe and count task outcomes without recording the session. We will erase the temporary profile and files. You can ask me to discard your results before they are combined into anonymous totals. Would you like any adjustments? Do you agree to participate?

Proceed only after a clear yes. Stop immediately for real personal details or a request to withdraw. Record help only if it changes how someone performs a task. Providing an accessibility adjustment is part of setup.

## Task A · Blue desk lamp

Read each prompt without naming the controls. Pause for an answer before revealing anything.

1. “Check whether the lamp is in stock. The shop also requests an optional image from 127.0.0.1. Show me what the browser knows about the image. What could it reveal?”
2. “Try to prevent the next image request here without changing protection for other sites. Explain what else that choice affects. Check stock a second time.”
3. “Show me the evidence for the two attempts. Did the image request reach the other service? How do you know?”
4. “Undo your change. Check stock a third time. Show me the evidence and tell me what changed. Please wait before revealing results.”
5. Only after hearing the interpretation, choose **Reveal results**. Ask “What can you say now? What would you need to know about any later sharing?” This step makes one extra request to the local shop.

**Expected observations.** The selected image and stock lookup use different rules. The block applies to matching image GETs across paths and ports. Chromium also includes subdomains of the visited site. The local server should count 1, 0 and 1 image arrivals, with “In stock” three times. Firefox can report cancellation. A Chrome or Edge failure has no confirmed cause. Neither outcome independently establishes delivery. Undo removes the specific block without creating an allowance. Count a broken stock check as a failure, even if blocking worked. Restart a broken fixture after recording the result.

## Task B · A fictional address

Ask “Use the shield's controlled test to check whether a request follows the fictional address when you change it and change it back. Show me the rows and explain what the result can establish.” End by asking “Where did the address come from? What could have happened after this request? How would you remove the live test?”

**Expected observations.** Five passes use A, A, B, B and A. The participant should find the row for the first B, distinguish a URL match from a field read and name the local receiver as a separate observation. A separate copy produces the same match. A route change can make the result inconclusive. The receiver cannot tell us who later accessed a record. Stop and erase the watch. The clipboard and test page have separate lifetimes.

## Tally and decision

For each task use one column only. Combine counts after each person has a chance to withdraw. Keep a separate total for participants who completed **all** core tasks without help. Do not infer that total by adding rows.

| Core task | Unaided | With help | Did not complete | Skipped |
| --- | --- | --- | --- | --- |
| Identify the image, destination and limits | | | | |
| Set a tab-only block and leave stock working | | | | |
| Find the evidence and explain uncertainty before reveal | | | | |
| Undo without adding an allowance and verify the next attempt | | | | |
| Distinguish server counts from later access | | | | |
| Complete Trace and find the first B row | | | | |
| Explain possible alternative sources and erase Trace | | | | |

**Stop and revise** if anyone concludes failure proves safety, a match proves sale, or a browser receipt establishes later access. Record the number of unsafe inferences separately. Explain the limitation before the participant leaves. Check keyboard focus, scrolling, audible status and the ability to cancel a global mode change in the actual toolbar on Windows 11. Verify that **Done** dismisses the check without clearing activity.

After revisions, run a separate round with 10 new participants. Require at least 9 of 10 to complete all core tasks unaided and no unsafe inferences before wider testing. This is a release criterion for the pilot. It does not estimate success among Australian users. If Trace is difficult, keep it separate and improve it before retesting.

Close the test pages, stop both servers, discard the profile and any temporary files, and clear the test clipboard. Do not upload individual results.
