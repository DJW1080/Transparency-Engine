# Stage 5 · Compare requests

**Firefox, Chrome and Microsoft Edge · 0.5.0 development builds**

Which requests appeared after I did one thing on a page? Stage 5 adds a time marker to [Live trace](tracing.md). It compares two periods on the same page and links each count to a browser observation. You choose the boundary yourself. The extension never needs to record clicks, keystrokes or field values.

## Try it in under a minute

1. Load the [Firefox](../output/transparency-engine-0.5.0-firefox.zip), [Chrome](../output/transparency-engine-0.5.0-chrome.zip) or [Microsoft Edge](../output/transparency-engine-0.5.0-edge.zip) test build in a separate profile following the [installation guide](../README.md). Run `python3 tests/fixture.py` from the project directory and open [the local test page](http://localhost:8765/).
2. Choose **Trace ↗** in the shield. Leave **Canvas images** on, optionally enable **Email fields**, then select **Start 5-minute trace**. Choose **Go to watched tab** and press **Read the drawing again**.
3. Return to Trace. Choose **Mark & go to tab** and press **Read test email and fetch counter** once. When the counter appears, return to Trace and choose **Compare requests**.
4. Look for **localhost** with **GET · fetch or XHR**. Expect **0 before** and **1 after**. Select **1** to inspect the outcome and nearby page reports. The test page discards the synthetic address before requesting the counter. Even when an email read appears nearby, the observation leaves the request contents unknown.
5. Select **Clear rows**, then **Mark & go to tab**. This time press only **Read the drawing again**. Return to Trace and compare. Expect no requests in either period. **Stop & erase** ends the watch. Stop the local server with Ctrl+C.

## Read the comparison

**Before** runs from the start of the trace or the most recent **Clear rows** up to the mark. **After** runs from the mark until you choose **Compare requests**. Both columns show the elapsed time. Counts then stay fixed while live observations continue. **Cancel** and **Reset comparison** keep existing events. Use **Clear rows** for a fresh baseline.

- Each row groups browser observations by destination hostname, HTTP method and resource type. Paths and query strings are discarded. Different operations can share a row. The timeline filter has no effect on counts.
- The first report of each request determines its period. A late response updates the original observation. Failed attempts, cache hits and each observed redirect step count separately. Page reports never add to the request totals.
- **Only after** means the browser reported that combination during the second period alone. A zero means no matching observation. Compare similar durations, keep the watched tab in the foreground for both periods and repeat without the action. Switching tabs, timers and background activity can all affect the result.
- The trace holds up to 200 events. Losing an older row discards the comparison and prevents a new one until **Clear rows**. Stopping, expiry, navigation and closing either tab erase the live comparison. The [ordinary timeline and signed receipts](receipts.md) run separately and exclude the marker and comparison counts.

## Stage 5 checks

| Check | Expected result |
| --- | --- |
| Controlled page | A drawing read produces zero requests. The unrelated counter adds one. A script call alone adds none. |
| Timing and scope | Late responses and additional requests after the comparison leave counts unchanged. Each nonzero count opens the latest matching observation for its period. |
| Busy pages | Eviction invalidates the comparison. Clearing or ending the trace removes the table and marker. |
| Privacy | Firefox and Chrome permissions and blocking rules match 0.4.0. Edge shares the Chrome configuration. The comparison adds no storage, network access, request bodies or receipt fields. |
| Before wider testing | Repeat the example on Windows and the oldest supported browser versions. Check with users that they can distinguish a browser observation from proof of disclosure. |

For automated checks, follow the [Firefox](../README.md#firefox-development), [Chrome](chrome.md#build-and-test) or [Edge](edge.md#build-and-test) development instructions. The [separate local receiver experiment](tracing.md#run-the-independent-browser-test) tests delivery using synthetic data. It stays outside all three packages.

## Local results on 16 December 2026

All 69 automated tests passed in a clean copy. The three ZIPs rebuilt byte for byte. The integration runs used the packaged builds with disposable profiles on Linux. The numbers in the protection column are local image arrivals under Strict, during an exception and after it ended.

| Browser | Counter requests before and after | Protection across 100 cycles | Separate synthetic flow test |
| --- | --- | --- | --- |
| Firefox 162.0.1 | 0 → 1 | 0 / 1 / 0 | 24 cases passed |
| Chrome for Testing 151.0.7922.34 | 0 → 1 | 0 / 2 / 0 | 24 cases passed |
| Microsoft Edge 159.0.4402.55 | 0 → 1 | 0 / 2 / 0 | 24 cases passed |

The checks verified signed JSON, rejection of a modified receipt, print previews and comparison cleanup. Chrome and Edge kept Strict mode after a browser restart. Their tab-wide rule counts were unavailable when automation opened the popup as a tab. The runners checked the unavailable state and used the receiving server to measure protection independently. A toolbar click, store builds and Windows still need separate testing.
