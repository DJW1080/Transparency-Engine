# Stage 19 · Can you spot the change when the counts stay the same?

**0.19.0 desktop pilot** · Firefox, Chrome and Microsoft Edge · [Design](superpowers/specs/2026-12-24-stage-19-marked-requests-design.md) · [Build and browser checks](superpowers/plans/2026-12-24-stage-19-marked-requests.md#browser-matrix)

[Install a 0.19.0 test build](stage-19.md#install-a-test-build) and check [the validation record](stage-19-validation.md) before running the pilot. Physical Windows 11 and participant checks are pending.

## Set up a local exercise

Use a fresh, disposable regular profile for each browser with sync and autofill off. Use Standard mode, full website access, no personal tabs and only fictional data. Record the package and browser versions. Start `python3 -B tests/fixture.py` from the project root. Open [the fixture](http://localhost:8765/) and, in two **other tabs**, [address counts](http://localhost:8765/review-counts) and [hash counts](http://localhost:8765/review-hash-counts). Both destination names point to this computer.

Run one exercise at a time. Use a fresh watch and a fresh test address for each exercise. Keep the same watch and address for both periods of that exercise. Never enter a personal address or test on somebody else’s site.

## First demonstration

1. On the fixture tab, open the shield and select **Trace**. Turn off **Canvas images**. Leave audio, email reads and possible email detection off. Tick **Follow a generated test address** and **Also check its SHA-256 hash**. Choose **Start 5-minute trace**. Wait until the address is available. Use **Select address** and copy it.
2. Reload both counter tabs. Note only the counts. On the watched tab paste into **Generated test address** and choose **Keep address on redirect** once. Wait for the image result. Reload both counters. Only `marked` should rise by exactly one.
3. In Trace choose **Mark & go to tab**. Paste the **same** address again because the fixture emptied the field. Choose **Replace address with hash on redirect** once. Wait for the result. Reload both counters. Only `hashed` should rise by exactly one.
4. In Trace choose **Reads** in the timeline and then **Compare requests**. The timeline has no visible reads. The comparison still includes all four browser observations.
5. Find `127.0.0.1`. Open its Before count and inspect the row. Close the review and open its After count. Use **View row → Review redirect steps**. Follow the first step, then use Back until you reach the request list. Close. Check the After button has focus and **Reads** is still selected.

| Destination · GET image | Before | After |
| --- | --- | --- |
| `localhost` | 1 request · address · 307 | 1 request · address · 307 |
| `127.0.0.1` | 1 request · address · 200 | 1 request · SHA-256 · 200 |

The address was visible in the first step of both chains. The second step differed despite matching counts. Trace cannot establish the source, cause, transformation, arrival or later use. A successful image load alone may be cached. Record a setup failure if the expected counter change is missing, doubled or accompanied by another change. Repeat with a fresh watch. Do not count a retry as a first-attempt success.

## Controls for the facilitator

| Exercise | Evidence required |
| --- | --- |
| Keep before, Remove after | Second host changes from address to checked negative. `marked` rises by one before, `unmarked` by one after. No inference about bodies or headers. |
| Keep before, Replace after with hash checking off | Second host changes from address to no exact match. The independent `hashed` counter still increases by one. The result cannot rule out a hash. |
| Mark first, Keep once, Remove once, then compare | Second host has zero before and two after. Inspect both rows. The later negative must leave the earlier match reachable. Check one marked and one unmarked arrival. |
| Add a new request after Compare | Use a previously unused Remove after the first demonstration. The timeline grows by two requests. The comparison still contains four. Only `unmarked` rises by one. |
| Reset, then Clear, then Stop | Reset removes only the split. Clear removes the observations and changes the address. Stop removes the live view. Check that the old count cannot reopen it. |

Use separate synthetic tests for a mixed address and hash in one request, a crossed mark within one chain, row 201, skipped or unchecked values and 21 requests on one side. Do not ship synthetic events. Record these separately from installed browser and receiver results.

## Desktop and comprehension checks

After the [automated matrix](superpowers/plans/2026-12-24-stage-19-marked-requests.md#browser-matrix), use a physical Windows 11 computer with the actual toolbar in each browser. Check keyboard-only operation, a screen reader, 200% zoom, 320 CSS pixels, forced colours and print preview. Require meaningful count names, an audible period and coverage warning, visible focus after Back and Close, and a single clear withdrawal notice on loss. Verify the last row on page two. Print preview must omit live evidence. Record pass or failure by browser, version, assistive technology and task.

Then invite five to eight consenting Australian adults across the three browsers. Keep the answer table and controls for the facilitator. Vary the order of examples, allow skipping and stopping, and count prompting as assistance.

| Ask | What counts as an unaided answer |
| --- | --- |
| What changed even though both numbers were one? | Identifies the second host, address before, hash after. |
| Can you show the two requests behind that number? | Finds the earlier match and later negative, including when the filter hides them. |
| Which steps belong together? | Uses the two browser-linked steps within one chain. Distinguishes the other period’s separate chain. |
| What would tell you what arrived? What if the extra check was off? | Uses a fresh counter increase. Understands that the browser cannot prove arrival and an unchecked form could still be present. |
| Can you return to the count and erase the watch? | Restores focus and filter, stops the watch and recognises that external copies may remain. |

Keep only aggregate totals for unaided, assisted, incomplete, skipped or setup failure by task and browser. Score unaided divided by unaided plus assisted plus incomplete. Require at least five scored attempts per task and 80% unaided on each. Pause wider rollout for any interpretation that a match proves causation or delivery, a hash identifies who made it, or an absence proves safety. Revise and retest with fresh participants. Report small-sample results as pilot observations.

End each exercise with **Stop & erase** and replace the clipboard contents. Close the disposable profiles, remove their test data and stop the local server. Keep names, addresses, hashes, activity logs, quotes and live screenshots out of the research record.
