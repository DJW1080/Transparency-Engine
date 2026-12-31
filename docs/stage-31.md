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

### Windows verification

The [first run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/attempts/1) tested [`ffe4b56`](https://github.com/DJW1080/Transparency-Engine/commit/ffe4b56d32bd6c95e7b58d79e3d68582c247a519). The [second run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/attempts/1) tested [`cf75cf4`](https://github.com/DJW1080/Transparency-Engine/commit/cf75cf4548123f3a7007a49a1dad5d190ce947bd) on fresh Windows Server 2025 runners. The [only change](https://github.com/DJW1080/Transparency-Engine/compare/ffe4b56d32bd6c95e7b58d79e3d68582c247a519...cf75cf4548123f3a7007a49a1dad5d190ce947bd) was the [repeatability checklist](../tests/stage31-windows.md). All 16 original jobs verified the three package hashes and rebuilt their target ZIP twice with identical bytes.

**14 of 16 jobs passed on the first attempt.** Both [Windows workflow](../.github/workflows/stage-31-windows.yml) runs finished **8/8 after one retry each**. The 16 successful jobs completed 808 protection cycles, counting each configuration once per run. The goal of two clean runs without retries remains open.

| Windows browser | Configuration | Run 1, first attempt | Run 2, first attempt |
| --- | --- | --- | --- |
| Firefox 162.0 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863592) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662943133) |
| Firefox 140.0 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863756) | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662942919) |
| Firefox 153.0 | Document identity | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863512) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662943049) |
| Chrome for Testing 159.0.8154.112 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863753) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662942974) |
| Chrome for Testing 145.0.7632.117 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863621) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662942403) |
| Edge 159.0.4402.55 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863237) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662943073) |
| Edge 145.0.3800.97 | Minimum | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863679) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662943192) |
| Edge 159.0.4402.55 | Pinned 159 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163658863546) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163662943005) |

#### What happened in the failed jobs

- **Edge 145, run 1.** The [page summary driver](../tests/stage21.mjs#L59) stopped while checking the first pair of local images. The public log gives the assertion location and omits the underlying driver error. The same test passed three times on Linux with Edge 145.0.3800.97. The map and signed report check also passed locally on that build. The [Windows retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/job/163667463044) passed.
- **Firefox 140, run 2.** The [saved destination exercise](../tests/stage13.py#L145) reached shutdown. The [driver](../tests/firefox.py#L167) failed while waiting up to ten seconds for Firefox to exit following a quit request. The log does not explain the delay. The [Windows retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52867085064/job/163672361515) passed.

#### Timing and coverage

The Edge 145 retry recorded two genuine timing warnings later in the suite. A request appeared 1 ms ahead of the receipt clock on pass 2 of the three-pass encoding test and pass 3 of the five-pass independent request test. Both comparisons returned **Inconclusive**. Each test passed on a fresh trial. A separate readiness check flagged one future or invalid start in 16 probes before the measured action. These events do not explain the earlier image check failure.

All four Edge 159 jobs passed on their first attempts. Each pinned job introduced a deliberate clock error on the third pass of a five-pass comparison. Both withheld the finding, restarted with fresh test addresses and passed the five new comparisons. No unexpected timing warning appeared in those four jobs.

The Windows tests open the expanded map directly. They check the memory-only default, a live finding, replay isolation and a one-day automatic signed report. Firefox 140 must omit the click association and withhold comparison verdicts because it lacks document identity. The toolbar check was separate on Linux.

### Remaining checks

Screen-reader review, independent testing with consenting users and measurement of real-world false positives and missed events remain open. Store review, signing and publication are separate. This kit covers the three desktop browser extensions. It excludes a system-wide monitor and a public reporting service.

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
