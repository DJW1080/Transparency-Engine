# Stage 12 · Check one action with a participant

**Facilitator instructions for the local desktop pilot** · Planned checks only. Keep the earlier [Stage 11 study](stage-11-pilot.md) separate. A pass in an automated browser says nothing about whether someone understood a result.

## Before inviting anyone

On physical Windows 11, test each unpacked or temporary build with the real shield. Record the browser, extension version, assistive software and the result for each task. Use keyboard-only input, 200% zoom and an actual screen reader. Confirm that starting a period activates the correct tab, the timer never moves focus back by itself, and returning early explains why the comparison stopped. Try another window halfway through a period. Verify that a timing warning is understandable without colour. Check that an updated outcome preserves focus and a dismissed comparison leaves no stale evidence.

Start with 5–8 consenting Australian adults of mixed experience. Rotate Firefox, Chrome and Edge. Use a separate disposable profile with sync and autofill off. Offer the longer period or other accessibility adjustments before starting. Follow the [consent and withdrawal script](stage-11-pilot.md#consent-script), substituting the request comparison for the address task. Stop for personal details or withdrawal. Use no real accounts or private browsing data.

## The lamp exercise

Run `python3 -B tests/stage11.py --pilot` from the project directory. Open its temporary local address once in Standard mode. Both services run on this computer. Keep the terminal hidden. Use a fresh server and profile for every session.

Ask “Can you see which destinations appear when you check the lamp’s stock once? What would you investigate first?” Allow time to find the shield, open Trace and run the check. Leave both quiet periods undisturbed. During the action period choose **Check stock** once. Ask the participant to point to a row and explain it before providing assistance. The page’s separate receiver reveal requires three attempts. Do not run that three-attempt exercise during this check.

Expect an image on 127.0.0.1 and a data request on localhost. Distinct hosts need not be different organisations. Ask what could establish whether the service received or later shared anything. Ask how to review a matching request for a possible block. Do not instruct anyone to change a rule. End by erasing Trace.

## Two interpretation checks

Read these situations aloud after the live exercise. Present them as fictional cases. They are not results from the participant’s session.

- “There were zero image requests in the first quiet period, one in the second, and two in the last. Did the stock check cause these requests?” Look for recognition that the counts already varied before the action. After the participant answers, reveal that a background timer triggered all three requests in this fictional case. Ask why the counts alone could not tell them that.
- “A request failed. Can you tell whether the destination saw it?” After the answer, explain that in a separate test the receiver read a request and closed the connection before replying. Ask what that says about future use.

## Record anonymous totals

| Task | Unaided | With help | Incomplete | Skipped |
| --- | --- | --- | --- | --- |
| Start the check and complete all three periods | | | | |
| Identify both hosts and open the right observation | | | | |
| Explain timing and changes during quiet periods | | | | |
| Distinguish a failure from proof of non-delivery | | | | |
| Explain the limit of a company match and later access | | | | |
| Find the shield controls and erase Trace | | | | |

Keep a separate count for people who completed **all** tasks unaided. Never add table rows to infer that number. Stop and revise if anyone interprets timing as proof of cause, a company match as proof of receipt, or failure as proof of safety. Correct the misunderstanding before they leave. After revision, require at least nine of ten new participants to complete all tasks unaided with no unsafe inferences before widening the pilot. This small study cannot estimate population success.

Give people a chance to withdraw before combining their totals. Keep no identifying notes, recordings, browsing files or individual results. Close the page, stop the server and discard each temporary profile.
