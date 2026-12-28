# Stage 20 · What did the page do around my action?

**0.20.0 desktop test builds** · [Checks and hashes](stage-20-validation.md) · [Pilot exercises](stage-20-pilot.md) · [Privacy](privacy.md)

A page can read a field without sending a request. It can also make two requests to the same host with different contents. **Compare activity** shows page reports and browser requests separately so you can inspect both possibilities.

## Install a test build

Use a fresh desktop profile with website access for the exercise. These development packages are unsigned.

| Browser | Installation |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.20.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`. Choose **Load Temporary Add-on** and select the ZIP. Restarting Firefox removes it. |
| [Chrome 145+](../output/transparency-engine-0.20.0-chrome.zip) | Extract to an empty folder. At `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select that folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.20.0-edge.zip) | Extract the Edge ZIP separately. At `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the extracted folder. |

## See a read without a request

1. Run `python3 -B tests/fixture.py` from the project folder or `python -B tests/fixture.py` on Windows. Open [the local test page](http://localhost:8765/) and let it finish loading.
2. Open the shield and select **Trace**. Enable only **Canvas images** and **Audio buffers**. Start a watch.
3. Choose **Read the drawing again** on the test page. Wait for the canvas read in Trace and choose **Mark & go to tab**.
4. Choose **Read a silent audio buffer** on the test page. Return to Trace. Once you see the audio read, select the **Requests** filter and choose **Compare activity**.

![The page reported one canvas read before the mark and one audio read afterwards. Trace observed no browser requests in either period.](screenshots/stage-20-reads.png)

The comparison includes rows hidden by the filter. Select **Inspect first** to focus the suggested row. Select the nonzero count, then **View row** to see what the operation means. **Nearby requests** shows what the browser observed around that report. A page can hide or imitate reports. An empty result cannot establish that no data left the computer.

## Find a change with equal counts

Start a fresh watch with **Email fields** and **Follow a generated test address** only. Use the generated address on this local test page only. Follow [the two-button exercise](stage-20-pilot.md#the-same-read-with-two-different-requests) with **Read only and fetch counter** before the mark and **Send test address locally** after it.

![A field read and a fetch call in each period. Only the later GET to localhost matched the generated address.](screenshots/stage-20-comparison.png)

Look at the request to `localhost`. Each period has one start. Only the second had a complete query value matching the generated address. Open its After count, choose **View row**, then **Nearby page reports**. A field read and a call to `fetch` appear nearby. Trace cannot tell which field supplied the value. The [redirect exercise](stage-20-pilot.md#check-a-redirect-independently) shows how to check actual arrivals at a receiver you control.

## Read the evidence

- **What to inspect first** suggests at most one group per source. For page reports the largest count change comes first. For requests, changes in complete address or hash checks come first, then possible email shapes, then changes in total starts. If a check was incomplete, inspect the original rows. Suggestions are independent of risk or intent.
- **Before** begins at Start or the latest Clear. **After** begins at the mark. The split follows arrival order. Unequal periods may affect totals. A later response can update an existing request’s status. New observations after Compare stay out of both tables and their nearby views.
- **Nearby** includes up to five seconds on either side of the selected observation, even across the mark. Each row shows its own period. Timing alone cannot establish cause. Only browser-linked redirects provide a connection between steps.
- **Back** retraces your path. **Close review** returns to the count. With all read checks off, use **Compare requests**. The page report section then explains that reporting was off.
- **Reset comparison** removes the mark and keeps the timeline. The first discard beyond 200 rows withdraws the comparison. **Clear rows** starts a fresh log and replaces the address without restarting the five-minute watch. The existing 1,000-report limit still applies. **Stop & erase** ends the watch. Clear the clipboard and close the disposable profile when finished.

Comparison evidence stays in the open Trace tab and out of saved receipts, history, exports and print. The ordinary activity log, clipboard and receiver records have separate lifetimes.
