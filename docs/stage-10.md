# Stage 10 · Controlled comparisons

**0.10.0 desktop development builds** · 17 December 2026 · [Privacy notice](privacy.md)

A page may change what it sends on every attempt. Start by repeating the same input. If two identical inputs give different observations, treat the variation as a finding in its own right.

## Try it without installing anything

- Open the [offline Flow lab](../output/Controlled-test-demo.html) and choose **Varying baseline**. Passes 1 and 2 both use A. The second request contains a hash instead of the plain address. Looking only at passes 1, 3 and 5 would miss that difference. Try **Independent copy** and **POST body** next.
- Open the [signed receipt example](../output/Compare-receipts-demo.html) and choose **Add repeat of A**. All three fictional visits have five requests. The media.test script already varied between the first two visits. The two metrics.test images first show failures in B. Open the numbered rows, then try the edited copy to see a failed signature check.

Both examples are standalone HTML files. Open them locally in a browser. They use fictional data and make no external requests. The receipt example contains the public verification key only. To regenerate them from source, run `node tools/baseline-demo.mjs` and `node tools/receipt-demo.mjs` with Node 22 or later.

## Install in an isolated desktop profile

| Browser | Package | Load for testing |
| --- | --- | --- |
| Firefox | [0.10.0 ZIP](../output/transparency-engine-0.10.0-firefox.zip) | In `about:debugging#/runtime/this-firefox` choose **Load Temporary Add-on** and select the ZIP. Restarting removes it. Use Firefox 153 or newer for document identification. |
| Chrome | [0.10.0 ZIP](../output/transparency-engine-0.10.0-chrome.zip) | Extract into a new folder. Open `chrome://extensions`, enable **Developer mode** and choose **Load unpacked**. |
| Edge | [0.10.0 ZIP](../output/transparency-engine-0.10.0-edge.zip) | Extract into a separate folder. Open `edge://extensions`, enable **Developer mode** and choose **Load unpacked**. |

Use a disposable, unsynchronised profile. All three packages are unsigned test builds. The website access prompt covers HTTP and HTTPS sites. No new permissions, remote services or receipt fields were added in Stage 10.

## Run a live test

1. In the project folder run `python3 -B tests/fixture.py`. Open [the five-pass localhost page](http://localhost:8765/repeat?passes=5). Use only a page you control. The local test page sends synthetic requests to a receiver on this computer.
2. Open the shield and choose **Trace → Start controlled test**. Check the hostname. The five-minute timer covers the entire test. The other Trace options are ignored in this mode.
3. Choose **Select address**, copy the fictional address, then **Start pass → Go to watched tab**. Paste into **Test address** and select **Perform action** once. Wait for the receiver's message, return to Trace and choose **End pass**.
4. Repeat for all five passes. Copy the displayed address each time. Keep the same tab, page, action, protection and waiting time. Reloading or navigating ends the watch. The progress strip shows each completed pass duration.
5. Open **View row** to inspect the exact request, send and response stages, outcome and company references where available. To try a fixed copy, select **Read and send first copy** in the page's facilitator controls. Reset the example and choose **Clear rows** in Trace for a new pair. The clock continues.
6. Choose **Stop & erase**. Reset and close the fixture, replace the clipboard contents and stop the server with Ctrl+C. Trace cannot remove copies held by a page, clipboard or server. The ordinary timeline, exports and saved history have independent lifetimes.

| Pass | Input | Question |
| --- | --- | --- |
| 1 and 2 | A, A | Do the request count and query match repeat with the same input? |
| 3 and 4 | B, B | Does the query match switch to B both times? |
| 5 | A | Does the original match return? |

### What each result means

- **Address followed the changes** or **SHA-256 followed the changes** requires exactly one matching request in each pass, with A, A, B, B, A in a single format. A whole decoded query value or the lower-case SHA-256 digest of the fictional address must match. The address could come from a different script or another copy.
- **Same value each time** means the same recognised value appeared in every pass even as the test input changed.
- **Baseline varied** means the request count or a single observed match category changed between passes 1 and 2. Different timing and unrelated activity are possible explanations.
- **Inconclusive** means the evidence is insufficient. Examples include missing coverage, ambiguous timing, a skipped URL, a conflicting B repeat or a missing return to A. An empty result means no requests were observed in the passes. Either outcome can miss activity.

Live patterns group destination hostname, method, resource type, recognised endpoint and redirect step. Different paths can share a group. Trace checks complete query values in URLs up to 8,192 characters. It never reads message bodies. The offline lab's optional body check reads only synthetic requests it builds in memory. The localhost receiver confirms arrivals separately. A browser observation alone cannot establish the sender, delivery, subsequent use, consent or sale.

Trace samples the default protection mode at both ends of each pass. An unavailable or inconsistent sample prevents a positive finding. Changes between samples and changes to individual rules can go undetected. Missing document identity, dropped rows or a delayed start also invalidate findings. Up to 200 live rows stay in memory. Test values, hashes, observations about matches, pass boundaries and verdicts stay outside signed receipts.

## Compare separate visits

Use **Inspect** for a page that reloads. Record three comparable visits on the same hostname, using the same browser profile and protection settings. Keep the observation periods similar. Save a signed snapshot after each visit via **Save to history** or export JSON. Start each visit with a fresh navigation so observations from the previous visit do not accumulate.

1. Record A. Repeat A with no deliberate change. Finally, change just one thing for B.
2. Open A, choose **Compare receipts** and select B. Expand **Check an unchanged visit** and choose the earlier repeat file or saved entry.
3. Read the warnings about coverage, overlapping requests, order, mode and signing keys. Open a row number under A, Repeat or B. Choose **Remove repeat** to return to the original pair.

Each record must verify against its included key, have a different checkpoint and use the same canonical site hostname. Compare the fingerprints and checkpoints against separate references if identity matters. The Inspector groups requests by hostname, method and type. It compares counts and the mix of observed outcomes, including status and cache. Timing alone does not establish cause.

**Baseline varied** takes precedence whenever A and Repeat differ. **Changed in B**, **Absent in B** and **Only in B** highlight groups where A and Repeat agree. The receipts do not prove that you repeated the same action, that observation windows were equal or that each record was complete. The result is a local interpretation of signed records. The Inspector adds no history entry on comparison.

## Reproduce the checks

Use the [desktop test dependencies](chrome.md#build-and-test) and keep the Stage 9 ZIPs available for the inventory comparison. From the project root run the following commands.

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p test_windows.py
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
python3 -B tests/firefox.py --addon output/transparency-engine-0.10.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

For a shorter live test, replace `--rounds 100` with `--baseline` in a browser driver. The controlled cases cover plain values, SHA-256, a fixed copy, a missing second baseline request and POST bodies. The three-pass test remains available with `--repeat`. The separate Flow Lab observer runs only in the test harness.

## Local verification

All 197 JavaScript tests and three Windows version checks passed locally with zero skips. Mozilla web-ext lint reported zero errors, warnings or notices. Two independent builds produced identical ZIP bytes. The manifest version is the only manifest change from 0.9.0. The package inventory and MIT notice are unchanged.

| Linux browser | Files | ZIP SHA-256 |
| --- | ---: | --- |
| Firefox 162.0.1 | 43 | `888405aacaaeac9b261cba9940b4f8506101e9697579a0b6c07c6bcef96d85d9` |
| Chrome for Testing 151.0.7922.34 | 50 | `736b663d50ab355cb447b12b4ab21d7c248b096388ed9c2574afaebf26e47416` |
| Microsoft Edge 159.0.4402.55 | 50 | `bfc004597847c81eb2744a9e49b816039ab02b632792d9f9089a98a0e18769fb` |

Each browser passed 100 protection cycles, the original 24 three-pass observations and 25 controlled passes. Across the 75 controlled passes the independent receiver confirmed 72 payloads. Each browser deliberately omitted one request during the unchanged baseline. Trace flagged the variation in all three and returned **Inconclusive** for POST-only data even when the receiver confirmed arrival.

A separate live check switched from Standard to Strict for the first B pass and back to Standard for the second. All three browsers withheld the otherwise matching result and flagged the protection change.

Each browser opened a signed 0.9.0 export offline and rejected copies with an edited host or signature. Chrome's Inspector compared all six ordered cross-browser pairs of the same localhost activity. Each pair showed the differing signing keys and browser labels, with no differences in the recorded request groups.

All three packages passed targeted offline checks for the signed A, Repeat and B comparison using both files and saved history. The checks included a rejected repeat, lookup by original row number, simulated history expiry and recovery of the original pair. Chrome and Edge also passed separate Back and Forward cache restoration checks.

The test-only Flow Lab observer passed 72 cases and 63 receiver checks across all browsers. This observer has access to synthetic POST bodies. The distributed extensions exclude it.

The tests used disposable profiles, controlled pages and local receivers. The automated toolbar checks open the popup document in a tab. No Stage 10 packages have been submitted to stores.

## Windows verification

All eight configurations passed after three targeted retries in the [Windows Server 2025 run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853) for [commit 3c66e78](https://github.com/DJW1080/Transparency-Engine/commit/3c66e785a259f03d127109a41968e8eb6fbc49e4). The eight passing jobs completed **404 protection cycles**. The totals below exclude the three incomplete attempts. Each job checked all three ZIPs against source and the 0.9.0 inventory. Each target rebuilt twice with the Linux hashes above.

| Browser and job log | Track | Protection cycles | Result |
| --- | --- | ---: | --- |
| [Firefox 161.0.1](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115519) | Runner | 100 | Passed |
| [Chrome for Testing 159.0.8154.107](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153879731914) | Stable | 100 | Passed |
| [Microsoft Edge 158.0.4370.61](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115541) | Runner | 100 | Passed |
| [Microsoft Edge 159.0.4402.55](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153879731832) | Pinned regression | 100 | Passed |
| [Firefox 153.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115616) | Document identity | 1 | Passed |
| [Firefox 140.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153879731297) | Minimum | 1 | Passed with all 13 comparisons inconclusive |
| [Chrome for Testing 145.0.7632.117](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115414) | Minimum | 1 | Passed |
| [Microsoft Edge 145.0.3800.97](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115475) | Minimum | 1 | Passed |

Each job completed 24 quick passes and 25 controlled passes with 21 and 24 independent receiver checks respectively. The separate Flow Lab observer passed 24 cases and 21 receiver checks per job. Chrome and Edge also verified Strict mode after restart, removal of temporary rules and cached Back and Forward navigation.

Firefox 140 lacks document identity. Its test required **Inconclusive** for all eight quick and five controlled scenarios while preserving the observed rows. Firefox 153 passed the full comparisons.

### Edge 159 regression checks

The [previous run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49899503892) used Edge 158 on its current runner. The extra job now verifies the installer checksum and requires Microsoft Edge **159.0.4402.55** for the extension, restart, restoration, timing and observer tests. A different build fails the job. Both Windows attempts on this build completed 100 protection cycles. The passing attempt had no timing warnings during ordinary comparisons.

- **Image allowances.** Each cycle checks the installed rule and its effect for the test tab before the image requests. The server and browser must both report zero images before the allowance, two while allowed and zero after revocation. The driver reports the two counts separately on failure. The original log lacked a server count for the failed pair, so it cannot establish the cause.
- **Digest timing.** The driver waits for the clock to advance after starting a pass and again after the observed response before ending it. An extra test in a separate profile simulates a clock discrepancy during the third SHA-256 request. It requires **Inconclusive**, leaves that request unassigned, then checks five fresh passes with new values. This deliberate warning and its recovery are separate from the normal totals.

### Retries on this commit

The [first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/attempts/1) passed five jobs. [Edge 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115525) completed 100 image cycles and then stopped after two timing warnings in the unrelated-counter example. The five intervening clock probes showed no future or invalid timestamps. [Firefox 140](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877114978) stopped when WebDriver tried to click **End pass**. [Chrome 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/49926069853/job/153877115455) stopped while generating the 198 local requests for the history limit check. Those three jobs passed on fresh runners with identical code and assertions. The exact cause of the intermittent timing warnings remains open.

### Earlier Windows runs

The extension code, permissions and ZIP bytes stayed the same across these runs. The changes were in the test drivers and Windows workflow.

- During the [first run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49892840456), Edge 145 reported two uncertain timestamps in the quick POST case and passed on retry. We stopped the Chrome 145 job after about ten minutes without further browser output. The next run superseded a second attempt at the same log entry.
- With filtered progress logging, [Chrome 145](https://github.com/DJW1080/Transparency-Engine/actions/runs/49896548363/job/153771396667) passed both comparisons and stalled at the restart check. [Edge 158](https://github.com/DJW1080/Transparency-Engine/actions/runs/49896548363/job/153771396350) gave two timing warnings for the controlled query. The [revised driver](https://github.com/DJW1080/Transparency-Engine/commit/160cf749b2f0299ba8bcdc35fee1617a3922651f) lets the browser close its last tab on shutdown, looks up the test tab from an extension page and limits post-restart checks to 60 seconds. The original cause of the stall remains unknown.
- In the [next run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49897729200), Chrome 145 passed restart and repeated one variable baseline trial. Firefox 161 and 153 passed after WebDriver initially failed to click **Repeat a test**. [Edge 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/49897729200/job/153775758998) initially reported fewer than two successful image loads after a temporary allowance. It completed 100 cycles [on retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/49897729200/job/153778420310), then gave two timing warnings in the digest case. Edge 145 twice stopped on repeated warnings for the independent copy. A separate 100-cycle Linux run on Edge 159.0.4402.55 passed.
- After a timing warning, the driver verifies **Inconclusive**, the recorded rows and the absence of test values in the results and receipt. It now checks timestamps in a separate tab using only the local counter endpoint. Five consecutive finite timestamps no later than the observer clock are required within 60 requests. Only one fresh trial with new values is allowed. A second warning in the same case fails the job. In separate Linux tests, a simulated clock difference triggered recovery in Chrome and Edge. Keeping that difference in place in Edge failed the check after 60 requests. The cause of the Windows timing warnings remains unconfirmed.

The [workflow](../.github/workflows/stage-10-windows.yml) uses controlled sites and opens the popup document in a tab. Physical toolbar interaction, Windows 11 desktop usability, accessibility review and store installation still need separate checks.
