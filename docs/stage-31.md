# Transparency Engine 2.0.0 · Desktop review

[Get the review kit](../output/Transparency-Engine-2.0.0-Review-Kit.zip) · [Open the offline demo](../output/Transparency-Engine-2.0.0-Review.html) · [Privacy notice](privacy.md)

## A two-minute review

The demo runs locally using the real map, action view and analysis code with fictional events. For the downloaded kit, extract it and open **Open review.html** in a browser. No installation is needed for these examples.

| Example | Try this | What the evidence establishes |
| --- | --- | --- |
| News article | Select the image redirect and follow its two steps. Expand the list to inspect the separate analytics request. | The browser linked the redirect steps. The nearby canvas report cannot show whether a request contained the drawing. |
| Checkout | Select the failed POST. Choose the earlier click in the action selector. | The payment script has a possible provider. Its presence cannot establish a purchase. |
| Quiet click | Compare the action panel with the timeline and try Replay. | There was no retained request inside the window. The later request remains in the timeline. |

## Try live activity

The [installation guide](review-kit.txt) covers all three desktop browsers. The builds are unsigned. Use a fresh profile so the pilot's protection settings and test history stay separate. Load the Firefox ZIP temporarily through **about:debugging → This Firefox**. In Chrome or Edge enable developer mode on the extensions page and choose **Load unpacked** for the matching folder.

Grant site access and reload a permitted page. Click a control that keeps the document open. Open the shield and choose **Expand**. Select a request in the action panel to see the original evidence. Choosing an earlier action holds its window until you select **Follow latest**, clear it or it leaves the retained list.

![Expanded map in Chrome for Testing after a trusted click on a local fixture.](screenshots/stage-31-map.png)

### Stage 29 · What followed an action

The shield groups retained observations for up to five seconds after each click or submit event, ending at the next recorded action. It shows one example request per destination, with links to original activity and browser-linked redirects. The full map and redirect paths can include activity outside that period. The extension cannot tell which button you pressed. A submit event can also be triggered by a script.

The detector keeps up to eight event categories and times per current document. A second event of the same kind within 250 milliseconds is ignored. Only the top document with full access and a matching browser document ID is eligible. Firefox before 153 lacks the required identity. Navigation resets this view. A report can arrive after the underlying activity. Timing cannot prove a transfer or establish causation.

### Stage 30 · What a destination means

The local directory distinguishes a documented route, a known hostname, a broader domain rule, a request without a service match and a page report. The detail explains the evidence and suggests a next step. A service reference or company association cannot establish who received a particular request. The extension never contacts a destination to classify it. There is no numerical risk score.

### Stage 31 · Saving and checking evidence

The default is **Memory only**, including after upgrading from the 1.1.0 test build. To opt in, open **Settings and privacy → Save signed reports**, choose 1, 7 or 30 days and choose **Apply auto-save**. This creates a readable local history across permitted sites, starting with newly opened or reloaded pages. The extension waits for two quiet seconds after a finding, with a target of twelve seconds on a busy page. Browser suspension, leaving the page or missing access can interrupt a save.

The first report includes retained activity and action markers with associated evidence. If no request followed an action in that snapshot, one later action with a request can trigger a second report. Later changes remain live. History stops at 30 total saves, including manual ones. Auto-save never removes an existing report to free up a slot. The signature covers the saved observations, action metadata and findings. Provider explanations and the action view are calculated locally from the evidence. The Inspector verifies the signature and reproduces the findings before displaying them.

Choose **Off · Memory only** and apply it to stop future saves. Delete earlier reports through **Saved receipts**. Clearing live activity leaves previous saves in place. Expired copies may stay on disk until history is next used. Manual receipts exclude action markers. Optional Trace results stay separate. The extension cannot confirm server-side access, retention or sharing from browser observations.

## Validation

The review used disposable Linux profiles, controlled local pages and fictional data. The three desktop builds passed the live map, consent, signed action, history, saved comparison, keyboard and optional Trace exercises. The tests checked the original request ID, replay isolation, clearing and navigation, opening an automatic report without the popup running, and returning from a signed action to the corresponding saved row.

- Firefox 162.0.2, Chrome for Testing 159.0.8154.112 and Edge 159.0.4402.72.
- 597 JavaScript tests and 55 Python tests passed. Firefox lint reported zero errors, warnings or notices.
- The package checks verified all source assets, the inventory and unchanged privileges against 1.0.0.
- The offline demo passed at 320, 600 and 1300 CSS pixels with no external requests, plus a keyboard check in forced colours. The live map was exercised at 320, 600 and 1200 CSS pixels.

The [Windows matrix](../.github/workflows/stage-31-windows.yml) is prepared and has not run for this candidate. Screen-reader review, independent testing with consenting users and measurement of real-world false positives and missed events remain open. Store review, signing and publication are separate. This kit covers the three desktop browser extensions. It excludes a system-wide monitor and a public reporting service.

## Reproduce

Use the [desktop test tools](chrome.md#build-and-test) and set CHROMIUM to Chrome for Testing where needed.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tools/review_kit.py
node --test --test-concurrency=2 tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
node tests/offline-review.mjs
python3 -B tests/stage22.py --browser all
python3 -B tests/stage22.py --browser all --toolbar
python3 -B tests/stage21.py --browser all
python3 -B tests/stage13.py --browser all
web-ext lint --source-dir=extension --no-input
```

| Package | SHA-256 |
| --- | --- |
| [Review kit](../output/Transparency-Engine-2.0.0-Review-Kit.zip) | `0dc0696168bbd462fdbbf27da9c2f48a71e7238b69a61c8e042c38652125f1e3` |
| [Firefox](../output/transparency-engine-2.0.0-firefox.zip) | `0901a7d24b87cfab484c0f1a54a40748b98c0c0d4619a61b12c55fbbfd5fc71c` |
| [Chrome](../output/transparency-engine-2.0.0-chrome.zip) | `473c69c7938f677f7893cddd8c389d9dbe27011a2a98dd2719f2bcd2e5e9be3a` |
| [Edge](../output/transparency-engine-2.0.0-edge.zip) | `2816869204c2805b1f57184a9fe08badb2f98d47ab12a608f73b61257bf55287` |
