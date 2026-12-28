# Stage 21 · What happened on this page?

**0.21.0 desktop test builds** · [Checks and hashes](stage-21-validation.md) · [Usability pilot](stage-21-pilot.md) · [Privacy](privacy.md)

Open the shield and choose **Page summary**. Start with the page’s own reports or the list of request destinations. Each button leads back to the activity that explains its count.

## Install a test build

Use a separate desktop profile. These unsigned builds use the same permissions as 0.20.0. Allow access to the local test page for the exercise.

| Browser | Installation |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.21.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting Firefox removes it. |
| [Chrome 145+](../output/transparency-engine-0.21.0-chrome.zip) | Extract the ZIP. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the extracted folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.21.0-edge.zip) | Extract the Edge ZIP separately. Open `edge://extensions`, enable **Developer mode** and select that folder with **Load unpacked**. |

## Try a drawing and two images

1. From the project folder, run `python3 -B tests/fixture.py` or `python -B tests/fixture.py` on Windows. Open [the local page](http://localhost:8765/) in Standard mode. It reads a drawing once on load.
2. Select **Request two images together** once. The terminal counts the image requests that reach the test server. Both hostnames refer to your own computer.
3. Open the shield. In a fresh run, **Page summary** shows three requests across two destinations. One request loaded the page at `localhost`. Two requested images from `127.0.0.1`.
4. Open **Drawing reads**, then the activity row. The page reported a call to `toDataURL`. The extension kept no pixels. A script can imitate or suppress this report. Seeing it near two requests does not establish that either carried the drawing.
5. Go back twice. Open **127.0.0.1** and select either request. Match its **Activity ID** to the row you chose. Check the method, outcome and evidence. For this local example the independent image counter tells you what reached the receiver. It cannot say that an image contained the drawing.

| Shield | Page summary |
| --- | --- |
| ![The shield shows three requests, two destinations and one separate signal.](screenshots/stage-21-shield.png) | ![Page summary shows one drawing report, two image requests and one page request.](screenshots/stage-21-summary.png) |

## Read the evidence

- **Destination** means one observed hostname. Requests include page loads, separate redirect steps, failed attempts and cached responses. Two hostnames can belong to the same organisation. A count alone cannot confirm delivery.
- **May involve** uses an exact match in the [local company directory](stage-7-directory.md). The detail shows the recorded sources and check date. A possible use describes a service category. The actual purpose and contents remain uncertain. An unknown company tells you nothing about risk.
- **Drawing reads** counts calls separately from reports. One report can cover several calls. For a temporary check of fields, audio or a generated test address, return to the shield and open [Trace](stage-20.md). Those observations stay separate from this summary.
- **Coverage** is limited to retained activity on this page, at most 200 entries. Watch for missing access, unavailable signals and omitted rows. Zero recorded activity cannot prove a page was idle.

| Original image requests | Original drawing report |
| --- | --- |
| ![The two original image rows have separate activity IDs and HTTP results.](screenshots/stage-21-requests.png) | ![The drawing report identifies the page, API and number of calls.](screenshots/stage-21-drawing.png) |

## Decide what to do

Use **Back** or **Escape** inside the panel to retrace your steps. A browser may reserve Escape for closing its native toolbar popup. Use **Back** in that case. The summary holds its original set of rows while request outcomes can settle. Rows appear newest first, 20 per screen. Reopen the summary to include new activity. Navigation, a change of access or loss of an original entry invalidates the old links.

For an eligible request, review **Block in this tab** and its scope before confirming. Blocking can break page features. Use **Tab protections** to review or undo it. [Try a reversible block locally](stage-11.md). Use **Inspect** for a fresh signed snapshot. Its row numbers can differ from live activity IDs. Neither opening nor closing the summary creates a saved record.
