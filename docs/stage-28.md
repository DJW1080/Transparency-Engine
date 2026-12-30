# Stage 28 · Automatic investigations

The 1.1.0 desktop candidates for Firefox, Chrome and Edge review permitted pages locally as you browse. This works with the shield closed. **Findings stay in memory by default.** The extension uses the same permissions as 1.0.0.

## Read an investigation

1. Open or reload a permitted page. Open the shield and look for **Automatic investigation** under the live map.
2. Expand it to see the findings. Choose an **Activity** button to see the original request, linked redirect or page report. The map clears filters when it needs to reveal a request.
3. Check the outcome, the hostname and any coverage warnings. The investigation uses all retained activity, even with map filters applied. Replay hides it to avoid showing evidence from later events.

![Two findings on a local test page with buttons for the original requests and canvas report.](screenshots/stage-28-investigation.png)

In this example, a test page on `localhost` reads a drawing and requests two fixed images from `127.0.0.1`. The requests do **not** contain the drawing. The extension correctly shows the timing and the repeated destination. Only the test setup tells us what the images contained.

## What gets checked

| Pattern | Evidence to inspect |
| --- | --- |
| A reviewed route for identity matching, measurement, advertising or tag loading | The request and the local service explanation. A match by itself cannot identify the recipient. |
| A redirect between hosts | Two consecutive, browser-linked steps. The map can show the rest of the recorded chain. |
| POST, PUT, PATCH or DELETE to another hostname | The method, browser outcome and destination. Contents remain unknown. |
| A hostname on the built-in protection list | The actual browser outcome. A list match alone cannot show whether a request was blocked. |
| A page reports a canvas read | The reporting hostname and the nearest retained resource request within five seconds on either side, if available. Pages can imitate reports. |
| Repeated requests to another hostname | The first and last retained examples. Ordinary image loading can produce this finding. |

The map shows up to six findings, ordered by the checks above. It picks one lead per destination plus a separate canvas lead per reporting hostname. This order helps you choose where to start. It does not measure risk. The review uses up to 200 retained entries per page in up to 48 tabs. Missing evidence, an empty result or a completed request cannot establish delivery or safety.

**Trace** remains separate. Start an ordinary watch to see a lead from the checks you chose. A generated-address match takes priority over a possible email-shaped value, a request near a reported read and the latest request. A standalone read can be shown before any request appears. Stop the watch to erase its results. The extension never automatically runs a controlled test, fills in forms, changes a protection rule or contacts a destination to investigate it.

## Keep a signed report automatically

1. Open **Settings and privacy** or **Automatic investigation → Auto-save settings**.
2. Under **Save signed reports**, choose 1, 7 or 30 days and **Apply auto-save**. This applies across permitted sites in that browser profile. Full website access is required for saving.
3. Open or reload a page. Existing activity from before the change stays out of automatic saves. Leave the page open until the signed snapshot is saved.
4. Open **Saved receipts** and look for **Automatic investigation**. Opening a report verifies its signature and repeats the analysis against its signed rows. If the results differ, the Inspector withholds the interpretation. [View an example signed report](screenshots/stage-28-signed.png).

The first finding starts a short wait. The extension attempts one snapshot after two quiet seconds, or after about twelve seconds of continuing activity. Browser suspension can delay or interrupt saving. Later events update the live view without changing the signed copy. Use **Inspect** if you want to keep a second snapshot. Leaving, closing or clearing the page, losing access or turning auto-save off cancels a pending save. A page with no findings generates no automatic report.

**To stop saving**, apply **Off · Memory only**. To remove earlier snapshots, use **Saved receipts → Delete** or **Clear history**. Manual and automatic reports share 30 places. No existing save is overwritten when history fills. Expired copies are cleaned up while history is open or when next used. The signing key persists separately.

These reports can reveal sites, hosts, times and ordinary activity to anyone using the profile. A signature protects integrity and does not encrypt a report. Reports exclude full URLs, request bodies, form values, optional Trace findings and alias notes. An ordinary request made during a Trace watch may still appear. See the [privacy notice](privacy.md).

## Try the example locally

Use a fresh profile with the [Firefox](../output/transparency-engine-1.1.0-firefox.zip), [Chrome](../output/transparency-engine-1.1.0-chrome.zip) or [Edge](../output/transparency-engine-1.1.0-edge.zip) unsigned candidate. In Firefox use **about:debugging → This Firefox → Load Temporary Add-on** and select the ZIP. In Chrome or Edge extract the matching ZIP and load its folder as an unpacked extension in developer mode.

From the project folder, run `python3 -B tests/fixture.py`. Open the printed local URL and choose **Request two images together**. Check the findings, then confirm that **Saved receipts** is empty. Enable one-day retention, reload and request two images again. Wait for the report, inspect it, turn auto-save off and delete the report. Stop the local server with Ctrl+C.

## Verification

All 572 JavaScript tests and 55 Python tests passed. Firefox lint reported zero errors, warnings or notices. The package checks matched the reviewed file inventories and found no additional privileges.

The Linux desktop checks used Firefox 162.0.2, Google Chrome for Testing 159.0.8154.112 and Microsoft Edge 159.0.4402.72 in disposable profiles. The live map checks exercise both the direct view and the native toolbar. They check the memory-only default, evidence links, replay, clear, auto-save with the popup closed and independent signature verification in the open Inspector. The Trace check opens a reported read from the automatic lead and checks cleanup on Stop. The [current Windows workflow](../.github/workflows/stage-31-windows.yml) targets the subsequent 2.0.0 candidate.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test --test-concurrency=2 tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B tests/stage21.py --browser all
python3 -B tests/stage22.py --browser all
python3 -B tests/stage22.py --browser all --toolbar
python3 -B tests/stage13.py --browser all
```

The checks require the [desktop tools](chrome.md#build-and-test). Set `CHROMIUM` to the Chrome for Testing executable if needed. The candidate checks compare the packages to the pinned 1.0.0 ZIPs.

| Desktop package | SHA-256 |
| --- | --- |
| Firefox | `e3ca1690e61c71093bac73535c06fec5f9d2131902b5b0b3f13e81417a13a7be` |
| Chrome | `54149164d35777163f02aea3145b0bcd7ffd10f68ac3b680dc8538a5aa6fb778` |
| Edge | `5edd18e69a4af7f35721deb66c5d3f2f141aca8b5f164243e939aa4abed88350` |
