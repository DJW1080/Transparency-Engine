# Stage 18 · Can you tell which requests matched?

**0.18.0 exercises for Firefox, Chrome and Microsoft Edge** · [Install and try it](stage-18.md) · [Validation](stage-18-validation.md) · [Design](superpowers/specs/2026-12-24-stage-18-watch-destinations-design.md)

The test builds include all three redirect examples and the whole-watch review. Physical Windows 11 accessibility checks and participant sessions are pending. Keep these results separate from automated browser runs.

## What a person should be able to do

Open **Trace** from the shield on a local test page. Select **Follow a generated test address** and **Also check its SHA-256 hash**. Start a five-minute watch. Copy the fictional address to the local form and choose **Replace address with hash on redirect**. Return to Trace and choose **Review destinations**.

The expected two requests have different evidence. Open the first request and select **Review redirect steps** to compare them. The page reports when the image loads. A cached image can load again without a new request reaching the receiver. Only a fresh increase in the independent receiver count confirms an arrival in this exercise.

## Facilitator setup

1. Use a disposable regular desktop profile with sync and autofill off, no personal tabs, Standard mode and full website access. Check the installed package version and browser version. Do not enter a real address or use an external website.
2. Start the project fixture with `python3 -B tests/fixture.py` and open [the local page](http://localhost:8765/). Both `localhost` and `127.0.0.1` point to the test computer. Use a fresh watch and a fresh fictional address for each case. Keep email field monitoring and possible-email detection off unless the exercise calls for them.
3. Open the [Keep and Remove counters](http://localhost:8765/review-counts) and the [Replace counter](http://localhost:8765/review-hash-counts) in **separate tabs** so verification adds no rows to the watch. Run one exercise at a time. Reload the relevant counter just before and after each redirect. Confirm a fresh arrival only if the expected count increases by exactly one. If the count stays the same, even a successful image load leaves the arrival unconfirmed.
4. Run the examples below before a session. If unrelated requests appeared, identify the two linked steps by row. Record a broken setup separately and repeat it with a new watch.

| Exercise | What Trace should show | Independent check |
| --- | --- | --- |
| Keep address on redirect | 307 address, 200 address | `marked` rises by one for the same fictional address |
| Remove address on redirect | 307 address, 200 no query match | `unmarked` rises by one for an empty query |
| Replace address with hash on redirect | 307 address, 200 SHA-256 | `hashed` rises by one for the expected hash |
| Repeat the hash example with the hash option off | 307 address, 200 no exact address match. Hash coverage is off. | `hashed` still rises by one |
| Enable email reads and use **Read only and fetch counter** | A page report and an unrelated counter request, zero test matches | Counter requested. No test address in that request |
| **Keep → Clear rows → first Replace** with the old address | New address, no matches for either previous form | `marked` rises by one for Keep, then `hashed` rises by one for Replace |

For the last exercise, start a fresh watch with both test options on. Copy the address, choose **Keep address on redirect** and verify the count. Choose **Clear rows** in the same watch. Leave the old address on the clipboard. Once Trace shows a new address, paste the old one into the local form and choose **Replace address with hash on redirect** for the first time with that address. Repeating an earlier Replace can reuse the cached image.

Use the test harness for the following examples. Keep synthetic rows out of the installed packages and label them as fictional. The [worked example](superpowers/specs/2026-12-24-stage-18-watch-destinations-design.md#the-difference-in-one-example) has one nearby request and two requests in the watch. A separate single request with both forms counts once. A deliberately skipped long URL and an unchecked request must remain distinguishable from a checked negative.

## Desktop checks before inviting participants

Run the installed exercises on the [planned browser matrix](superpowers/plans/2026-12-24-stage-18-watch-destinations.md#browser-matrix). On a physical Windows 11 desktop, open each browser’s actual toolbar and use the keyboard and a screen reader. Verify the nested option’s label and disabled state, visible focus after Back and Close, and one announcement for a refresh or withdrawal. Check 200% zoom, a narrow window, forced colours and print preview. Confirm a discard closes the review, Clear rotates the address, and Stop removes all live details. Record the browser, version, assistive technology and pass or failure by task.

## Ask without showing the answer

Invite five to eight consenting Australian adults across the three browsers after technical checks. Rotate the order of Keep, Remove and Replace. Allow skipping and stopping. Ask the following questions without explaining the controls first. One neutral prompt, “Which row supports that?”, counts as assistance.

| Task | Prompt | Facilitator key |
| --- | --- | --- |
| Find | Where can you see all the destinations while the timeline is filtered to reads? | Open the whole-watch review. The worked example still has two destinations. |
| Distinguish | What appeared at each step? What happened when you switched off the extra check? | Address, hash and no match are distinct. The disabled check cannot exclude a hash. |
| Count | How many requests contain either form in the one-request example? | One request, two forms. |
| Explain | Which evidence tells you what arrived? Can you tell who read the field or why? | Only the expected receiver count rising by one confirms a fresh arrival. Trace cannot establish origin, intent or later use. |
| Recover | Find a skipped check, return to the timeline and erase this watch. What might remain? | Identify the coverage gap. Back and Close restore the view. Clipboard, page, receiver and ordinary activity records can remain. |

Keep aggregate counts by task and browser. Record unaided, assisted, incomplete, skipped and setup failure separately. Collect no names, personal data, test values, activity logs, quotes or screenshots. Require at least five scored attempts per task with at least 80% unaided among unaided, assisted and incomplete attempts. A claim that a hash identifies the sender, proves delivery, or that no match proves safety stops wider rollout even if scores pass. Revise the explanation and retest with fresh participants.

After each exercise choose **Stop & erase** and replace the clipboard contents. At the end close the profiles, discard their local data and stop the test server. Keep automated results and participant outcomes separate.
