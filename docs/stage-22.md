# Stage 22 · Live trace map

**0.22.0 desktop test builds** · [Test results and hashes](stage-22-validation.md) · [Privacy](privacy.md)

Open the shield on a permitted page. The map groups the page's browser requests by exact destination hostname. Select **Expand** to keep the map open while you use the site. You can move the map tab to a separate window and place it beside the site. The map stays attached to the original tab as you work.

## Install a test build

Use a separate desktop profile with access to the local test site. These builds are unsigned.

| Browser | Installation |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.22.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting Firefox removes it. |
| [Chrome 145+](../output/transparency-engine-0.22.0-chrome.zip) | Extract the ZIP. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the extracted folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.22.0-edge.zip) | Extract the Edge ZIP. Open `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the extracted folder. |

## Follow one request

1. From the project folder, run `python3 -B tests/fixture.py` or `python -B tests/fixture.py` on Windows. Open [the local test page](http://localhost:8765/) in Standard mode.
2. Open the shield and choose **Expand**. Return to the test page and select **Request two images together**. On a fresh visit, look for the page request to `localhost` and the two image requests to `127.0.0.1`. Both hostnames refer to this computer.
3. Select **127.0.0.1**, then a request. Read the method, observed browser stages, response and limits. Use **Full details** for the original activity ID and available protections. A new image request can appear while the same row stays selected.
4. Select the page on the left or **Show all** to return to the timeline. With more than four destinations, use search or the arrow buttons. The page report lists drawing reads separately. It cannot establish that any request carried the drawing.
5. On the test page, choose **Load a cacheable image through a redirect**. Select the redirect request and **Follow redirect**. Pick either hop. The 307 and 200 are separate browser observations even though the hostname is the same.

![The live map shows the two original image requests and evidence for one selection.](screenshots/stage-22-map.png)

## What the map can establish

- **Overview arrows** group requests with the observed tab. An arrow can include cancelled, failed or cached requests. It does not identify who received a particular value. Where available, the evidence names the recorded initiating host.
- **Redirect arrows** join consecutive browser-recorded steps in the same chain. Missing steps stay unconnected. Select a hop to move through a longer path.
- **Replay** walks through the retained events in recording order. You can step, play, pause or drag the slider. Outcomes use the latest observation for each start. New requests stay outside the replay until **Back to live**. Replay sends nothing to the site and never repeats your actions.
- **Block in this tab** opens the normal confirmation for eligible requests. It affects future matching requests and can interrupt site features. On the local test page, try the image button again, check the receiver's counter, select **Undo block**, then request another image. Chrome and Edge can report failure without identifying the cause.
- **Inspect** and **Export receipt** use the live page's retained activity, even during replay. The map itself is a local view. Opening it creates no saved receipt. **Saved receipts** opens local history. **Trace** opens the separate tools for optional field and audio checks.

The extension retains up to 200 entries per page. Page changes, access changes, clearing or losing the start of a replay can reset the view. Closing the observed tab ends the map. A restricted site or an empty map cannot establish that no traffic occurred.

![Two redirect steps on the same hostname, shown separately.](screenshots/stage-22-redirect.png)

### If Trace reports a timing problem

During **Repeat a test** or **Start controlled test**, the browser can report a request start later than the time Trace received it. Trace leaves that request unassigned and reports **Inconclusive**. Review the rows before choosing **Clear rows and restart**. This replaces both fictional addresses and keeps the original five-minute deadline. Restart only if it is safe to perform the action again. Trace never sends it for you.
