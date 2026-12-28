# Stage 17 · What happened around this read?

**0.17.0 desktop test build** · [Verification](stage-17-validation.md) · [Privacy](privacy.md) · [Pilot exercises](stage-17-pilot.md)

Start with a reported email field read and look for a request that carried your fictional test address. Or pick a request first and see what the page reported around that time. You can check the address separately at each step of a redirect.

## Install a test build

Use a fresh regular profile with sync and autofill off. Close personal tabs and use Standard mode with website access for the local exercise. These are unsigned development packages.

| Browser | Installation |
| --- | --- |
| [Firefox desktop 140+](../output/transparency-engine-0.17.0-firefox.zip) | At `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting Firefox removes it. |
| [Chrome 145+](../output/transparency-engine-0.17.0-chrome.zip) | Extract the ZIP to an empty folder. At `chrome://extensions` enable **Developer mode** and choose **Load unpacked**. |
| [Microsoft Edge 145+](../output/transparency-engine-0.17.0-edge.zip) | Extract the Edge ZIP into its own folder. At `edge://extensions` enable **Developer mode** and choose **Load unpacked**. |

## Compare two requests to the same host

1. From the project root run `python3 -B tests/fixture.py` and open [the local exercise](http://localhost:8765/). The page and receiver run on this computer.
2. Open the shield, choose **Trace** and confirm the site is `localhost`. Select **Email fields** and **Follow a generated test address**. Turn off other checks. Choose **Start 5-minute trace**.
3. Choose **Select address** and copy it. Paste only this generated address into **Generated test address** on the local page. Choose **Run both checks**. The page reads the field twice. It first fetches an unrelated counter and then sends the generated address to the local receiver.
4. In Trace choose **Reads**, select an email field read and choose **Review nearby requests**. Open **localhost**. In a clean run within five seconds you should see two GET requests. Only one complete query value matched. **View row** shows what the browser observed. **Back to review** returns to that button.
5. Choose **Close review**, then **Requests**. Select the matching GET and choose **Review nearby page reports**. Reads and script calls have separate lists. Even if they share a recorded time, Trace cannot tell which field supplied a query value.

The preview offers five quick links. The review includes all retained starts received up to five seconds before or after the selected row, even when hidden by the timeline filter. In the fictional example below the sixth request carries the only match. Open `media.test` to find it.

![Seven requests grouped by hostname, including one exact match among six requests to media.test](screenshots/stage-17-review.png)

## Follow a redirect

Stop the first watch and start a new one with the same options. Paste its fresh address into the local page. Choose **Remove address on redirect**. Select a request in Trace, then **Review redirect steps**. You can also open the steps from **View row** inside a nearby review.

| Local control | First request to localhost | Next request to 127.0.0.1 |
| --- | --- | --- |
| Remove address on redirect | HTTP 307, exact match | HTTP 200, no exact match |
| Keep address on redirect, in a fresh watch | HTTP 307, exact match | HTTP 200, exact match |

Open the [receiver counters](http://localhost:8765/review-counts) in another tab before each redirect and reload afterwards. Confirm a fresh arrival only if `unmarked` for Remove or `marked` for Keep increases by one. The page reports an image load, which can come from cache. A URL match cannot confirm delivery. A failed request could already have sent data. The extension skips request bodies, header values and real field contents.

The illustration uses fictional destinations and controlled arrival times. Only the browser's redirect relationship links the two requests. A match at one step says nothing about the query at the next.

![Row 7 matched on the 307 redirect. Row 8 had no exact match on the 200 response](screenshots/stage-17-redirect.png)

## What can be missing?

- Arrival order can differ from execution order. A page can omit or imitate a report. Trace cannot prove cause, intent or what a company kept.
- A review holds its place when new requests start. **Refresh review** includes new starts. Responses update existing rows. A redirect step outside the time window is labelled separately and excluded from nearby totals.
- If website access is restricted or still being checked, Trace can miss destinations. Missing steps, unavailable document identity, skipped long URLs and disabled checks also limit the evidence. Firefox 140–152 may lack document identity. Review remains available with a warning. The separate repeat and action experiments keep their own rules.
- The watch retains 200 rows and accepts at most 1,000 page reports. A discarded row closes the review. Reopen it from a retained row to inspect what remains. **Clear rows** resets the review and rotates the test address without extending the original five minutes.

Choose **Stop & erase**, stop the server with Ctrl+C, replace the clipboard contents and discard the test profile. The review stays out of print, saved receipts, imports and exports. Stop cannot remove observations in the ordinary activity timeline or recall anything a page has already sent.
