# Stage 8 · Australian comprehension pilot

**Pending.** No recruitment, consent, participant sessions or results. This is a facilitator's guide for a supervised exercise with fictional data. Keep the answer key out of the participant's view.

## Before booking a session

Use Firefox 153+, Chrome 145+ or Edge 145+ for the comparison tasks. Firefox 140–152 cannot provide document identity for a three-pass verdict. Record unsupported configurations separately from participant mistakes.

- Obtain recruitment approval and check [candidate validation](stage-8-validation.md) for the exact 0.8.0 ZIP and browser. Resolve critical and high-impact findings before outside testing. Hold an affected browser if a core action is inaccessible, data leaks, a result overstates the evidence, a row link is wrong or protection fails.
- Invite 5–8 consenting Australian adults with mixed levels of experience. Include people who use accessibility features. Offer a keyboard, screen reader, high contrast, zoom, breaks and a choice of spoken or written prompts. These adjustments count as unaided use.
- Cover desktop Firefox, Chrome and Microsoft Edge. Rotate browsers and alternate which example comes first. A possible six-session sequence is Firefox changing first, Chrome fixed first, Edge changing first, Firefox fixed first, Chrome changing first, Edge fixed first. Finish each pair with the no-request control. Never retain a participant-to-browser mapping.
- Keep recruitment and consent arrangements separate from research tallies and out of Git. No names, demographics, verbatim comments, recordings, screenshots, browsing logs, addresses, receipts or participant-level records in the report.

## Set up privately

1. Use a fresh, disposable profile with sync, autofill and clipboard history off. Use the [Firefox](store/firefox.md), [Chrome](store/chrome.md) or [Edge](store/edge.md) installation steps. Grant website access only in this test environment. Start in **Standard**.
2. Run `python3 -B tests/fixture.py` from the project root (`py -3 -B tests/fixture.py` on Windows). Use [the three-pass page](http://localhost:8765/repeat) and [the image page](http://localhost:8765/). Keep the terminal visible for image counts. Do not visit ordinary sites.
3. In a separate disposable profile beforehand, use the same browser's [0.7.1 package](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1) on the image page. **Export receipt → Save JSON**. Put only this synthetic file in a temporary folder and keep the signing key fingerprint and snapshot checkpoint separately for comparison. Never substitute a participant's file. Dispose of the older profile.
4. In **Facilitator controls**, set the first scenario, reset the example and collapse the controls. Start each example with a fresh page state and a fresh Trace watch. Keep the scenario names out of both visual and spoken prompts. Check the timed workflow yourself on the intended setup before handing over.

## Read aloud

> We're testing how well this tool explains a web page. We're not assessing you. Use only the example pages, the addresses the tool gives you and the file provided. No real email, accounts or payment details. I will watch and count task outcomes to help improve the wording. There is no recording. We'll remove the test profile and files.
>
> You can pause, skip anything or stop without giving a reason. Before we finish you can ask me to discard all your results. Once combined into anonymous counts I can't identify your contribution. Would you like any adjustments? Do you agree to take part?

Proceed only after an explicit yes. Stop on request. Offer help after the first attempt and record any task-specific cue. Do not correct interpretations until the examples are complete. Intervene immediately if anyone starts to enter real information or leave the controlled pages.

### Participant prompts

1. **Three examples.** “Imagine you're trying the same form three times. Open Trace from the shield and choose Repeat a test. For each pass, copy the address shown, start the pass, paste it in Test address and choose Perform action once. Wait for the page, then return to Trace and end the pass. Use only the address shown for that pass.” Repeat this script for each example without naming it.
2. **After each example.** “What changed and which row shows it? What confirms arrival? What remains unknown? It's fine if you can't tell.” Ask for the first answer in Trace, then let them consult the test page and explain any change in their answer. Before ending the second example, use prompt 3. Between examples stop the watch and reset the page privately.
3. **A copy for tomorrow.** “Save a one-day snapshot of the page you're testing. Show me a finding and the original row or rows behind it, then show me the full list. Was the trace saved? End the watch and check what's still there.”
4. **A missing image.** On the image page the facilitator selects Strict and requests one image. Check that no new image reached the server. “Help this page try the missing image again without changing protection for other sites. Explain what else could pass. End any permission that's left, then check what happens if you try again.”
5. **An earlier file.** “Use the supplied file and the two references to check this older receipt. What does that check tell you? Please show me its evidence, then delete the local history copy you saved today. What else might still exist?”

## Facilitator's answer key

| Task | Observable success |
| --- | --- |
| Changing example · **Address in query** | In three passes the input is A, B, A. The participant opens the supporting live row for pass two and identifies B between the two A matches. |
| Fixed example · **Read and send first copy** | Same input sequence. The middle request still matches A. It is the middle row that distinguishes the examples. A nearby read cannot establish the source. |
| No-request control · read only | No request row appeared for this test. Missing observations cannot prove safety, absence of a transfer or successful blocking. |
| Arrival and limits | For both sending examples, only the test page's independent receiver check confirms arrival. The page compares the receiver's digest with the payload it sent. The confirmation alone does not name the value or say it matched the input. A URL match, pre-send stage, response, cache hit or failure cannot establish delivery on its own. No positive confirmation in the control. No conclusion about consent, the responsible script, later access, sale, sharing or retention. |
| Save and locate evidence | On the watched tab **Inspect → Keep for → 1 day → Save to history**. Follow **View row** or **View rows** to the original event positions, then **Clear filters**. After **Stop & erase**, reopen **Local history**. The ordinary signed activity remains. Generated values, pass results and Trace-only rows do not. |
| Retry and end permission | Select the `127.0.0.1` GET image. Firefox **Allow once** covers the next matching GET for up to 60 seconds. Retry one without reloading and confirm the grant is spent. Chrome and Edge **Allow in this tab** can cover repeated matches on this site and subdomains, even on return visits. Confirm, request two together, then **Revoke**. All cover the same destination and resource type across paths and ports. Retry one. New arrivals before, during and after should be 0/1/0 or 0/2/0 respectively. A Chrome or Edge failure alone has unknown cause. |
| Verify and remove | **Settings and privacy → Verify a receipt**, compare both independent references, then **Inspect saved receipt**. Integrity cannot prove complete capture or who signed. **Local history → Delete → Delete** the current copy and check the list again. Open views, exported files and the profile signing key can remain. |

If the controlled example fails or the watch expires, distinguish a setup problem from a usability problem. Never coach a positive result through a coverage warning. Offer a fresh run with new values, retain the initial task outcome and document the reason in aggregate.

## Record one round at a time

Use anonymous scratch tallies. For each task choose exactly one outcome. **Unaided** means correct on the first attempt without task-specific help. **Helped** means correct after a cue. **Incomplete** includes skipped, unresolved, incorrect and untested tasks in retained sessions. Separately flag any **wrong inference**, even if corrected. For multi-example tasks count success only if all relevant examples succeeded. Track the all-unaided count during each session before discarding scratch notes.

**Round** ___ · **Dates and facilitator role** ___ · **Candidate and script revision** ___ · **Retained sessions (N)** ___ · **Browsers covered** ___ · **First-example totals** changing ___ / fixed ___

| Core task | Unaided | Helped | Incomplete | Wrong inference (overlap) |
| --- | ---: | ---: | ---: | ---: |
| Changing case and supporting row | — | — | — | — |
| Fixed case and supporting row | — | — | — | — |
| No-request control | — | — | — | — |
| Identify evidence of arrival | — | — | — | — |
| Explain limits | — | — | — | — |
| Save, locate evidence and restore full list | — | — | — | — |
| End Trace and explain what was saved | — | — | — | — |
| Retry safely and explain scope | — | — | — | — |
| End permission and check again | — | — | — | — |
| Verify older file and explain integrity | — | — | — | — |
| Delete and confirm removal | — | — | — | — |

For every row, unaided + helped + incomplete = N. **All core tasks unaided with no wrong inference** ___ / N. Report the main misunderstanding, wording change, owner role, retest date and decision without subgroup details that could identify anyone.

**Close each session.** Ask whether to include the anonymous counts. Honour withdrawal before aggregation. Explain the receiver check and limits. Return to Standard, stop the fixture, close all views, clear the clipboard and discard the profiles, temporary files, references and scratch notes.

**Stop and revise** if anyone treats a URL as proof of receipt, consent or sale. Review other misleading wording and accessibility barriers too. Repeat affected tasks after correction in a separately reported round. A later confirmation round needs at least **9 of 10** completing every core task unaided. Never combine the 5–8 exploratory sessions with that denominator.

## Internal rehearsal · 17 December 2026

A developer exercise ran the [fixture script](../tests/repeat.html) in Node with simulated page controls, [the comparison helper](../extension/repeat-test.js), [live log](../extension/trace-log.js) and the [loopback receiver](../tests/fixture.py). Synthetic request starts were supplied in changing → fixed → empty and fixed → changing → empty order. Both orders identified the correct middle row, and both empty runs had no rows. All 12 deliberate sends were checked separately against the receiver's returned digest. The browser-side records by themselves had no arrival confirmation. This was a source-level check, with no people or toolbar actions. See [candidate validation](stage-8-validation.md) for separate packaged browser evidence.

Two instructions would give away the answer. Naming **Read and send first copy** reveals the expected pattern. Asking someone to “find the receiver confirmation” implies there is one. The revised script uses collapsed setup controls, identical actions and open questions. The page still reports whether the action sent a request. Award credit only when the participant can distinguish that message from the Trace evidence. Supervised sessions and any follow-up remain pending.
