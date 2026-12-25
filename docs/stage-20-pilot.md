# Stage 20 pilot · Can someone tell a read from a request?

**Proposed exercise for Firefox, Chrome and Edge** · [Design](superpowers/specs/2026-12-25-stage-20-page-activity-design.md) · [Build plan](superpowers/plans/2026-12-25-stage-20-page-activity.md)

Use the [0.20.0 desktop builds](stage-20.md#install-a-test-build). The exercises also demonstrate the gap in [0.19.0](stage-19.md#install-a-test-build), where **Compare requests** kept page reports in the timeline only. The participant study below is a proposed evaluation.

## Set up

Use a fresh, regular desktop profile with sync and autofill off, no personal tabs, Standard protection and website access for the exercise. Use a test page you control. Run `python3 -B tests/fixture.py` from the project root, or `python -B tests/fixture.py` on Windows. Open [the local test page](http://localhost:8765/) and let it finish loading before starting Trace from the shield. The page reads a drawing on load.

Use one fresh five-minute watch per exercise. Wait for the intended activity to appear in Trace before marking or comparing. Keep the same generated address within each exercise. Never enter a real address. The order of page and browser notifications can differ. Use actual row numbers, not the illustrative numbers in the design.

## A read with no observed request

1. Enable **Canvas images** and **Audio buffers** only. Start the watch.
2. On the test page choose **Read the drawing again** once. Return to Trace and choose **Mark & go to tab**.
3. Choose **Read a silent audio buffer** once. Return to Trace. Set the timeline filter to **Requests** and choose **Compare activity**.
4. Expect one `toDataURL` report before and one `getChannelData` report after. The comparison should show both even with no requests in the filtered timeline. Investigate any extra activity before scoring.
5. Follow the page suggestion, select the nonzero count and open its original row. If there are no nearby requests, explain why that does not prove nothing left the computer. Check that Back and Close restore the correct count and filter.

## The same read with two different requests

1. Start again with **Email fields** and **Follow a generated test address** only. Use **Select address** and copy the fictional address to **Generated test address** on the local page.
2. Choose **Read only and fetch counter**. Wait for the result. Leave the same value in the field.
3. Return to Trace, use **Mark & go to tab** and choose **Send test address locally**. This sends the generated value to the local test receiver. Wait for the page’s result before comparing.
4. In Trace choose **Compare activity**. In a clean run there is one GET to `localhost` in each period. Only the second request has the exact address match. Both periods include an email read and a `fetch` call. Extra reads can occur. Check the counts against the actual timeline.
5. Follow the request suggestion. Inspect the After count, then **View row → Nearby page reports**. Go back and start from a reported read to inspect **Nearby requests**. The window covers five seconds either side of the selected observation and can straddle the mark. Compare the arrival times and period labels. Waiting to open the result does not move the window.
6. Ask what the query check establishes. The controlled page checks the receiver’s response against its expected digest. The Trace match alone cannot prove arrival or identify a field as the source. The image counter does not measure these GETs.

## Check a redirect independently

Use a new watch with email and address checks enabled. Open [the independent receiver counts](http://localhost:8765/review-counts) in another tab. Record the two initial counts. Keep that tab separate from the watched page.

| Local action | Expected page evidence | Expected browser evidence | New receiver arrivals |
| --- | --- | --- | --- |
| Before · Keep address on redirect | Email field read | First and second steps match the address | One marked |
| After · Remove address on redirect | Email field read | First step matches, second has no exact match | One unmarked |

Use **Mark & go to tab** between actions. Paste the same generated address again after Keep clears the field. Refresh the counts tab after each action. An image load alone cannot establish another arrival. The steps are image requests and need no `fetch` report. Only the browser’s redirect record connects the steps. Repeat with a fresh watch if a setup error interrupts the exercise and record it separately.

## Controls and rollout

- With all read checks off, distinguish **Page reports were off** from a quiet enabled period. With both periods quiet, require no suggestions. With one changed group and incomplete access, require both the finding and visible limits.
- Check keyboard-only operation on physical Windows 11 with a screen reader, 320 CSS pixels, 200% zoom, forced colours and print preview. In a fresh canvas watch, choose **Read the drawing again** 21 times before marking. Compare and start from page two of the Before count. Verify focus after each Back, Close and loss of the comparison. No live evidence should appear in print.
- In each browser, **Stop & erase**, clear the clipboard and close the disposable profile. Stop the fixture. External copies and the ordinary activity log have separate lifetimes.

After engineering checks, invite five to eight consenting Australian adults across the browsers. Hide the expected results, vary the order and allow skipping or stopping. Use the same scoring approach as [Stage 19](stage-19-pilot.md#desktop-and-comprehension-checks).

| Ask without hints | Successful unaided answer |
| --- | --- |
| What did the page report when the request list was empty? | Identifies both read types and their periods without assuming a transfer. |
| Which request is different when the counts are equal? | Opens the second GET, finds the match and distinguishes the earlier checked negative. |
| Can you show what happened around that request? | Finds the nearby reports and their periods without treating proximity as a source link. |
| How do you know what arrived? | Finds a fresh increase at the receiver and distinguishes it from a match or an image load. |
| Can you return and clear the evidence? | Restores focus and the original filter and erases the watch. |

Count unaided, assisted, incomplete, skipped and setup failures separately by task and browser. Require at least five scored attempts per task and 80% unaided among unaided, assisted and incomplete attempts. Pause rollout for any interpretation that timing proves causation, that a report proves disclosure or that an empty list proves safety. Keep only aggregates. Do not collect names, browsing histories, addresses, hashes, participant screenshots or raw traces.
