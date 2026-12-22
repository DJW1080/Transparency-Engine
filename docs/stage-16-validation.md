# Stage 16 validation

22 December 2026 · Desktop pilot, 0.16.0 · [Walkthrough](stage-16.md) · [Implementation plan](superpowers/plans/2026-12-22-stage-16-destination-review.md) · [Pilot guide](stage-16-pilot.md)

## What a person can check

The [fictional example](../tests/stage13-fixture.js) starts with five saves. A search for `media.test` on `shop.test` finds two GET image rows in receipt 9 and one in receipt 12. Both the partial coverage and the overlap are visible. Receipt 13 is verified with zero matches. Receipt 14 cannot be verified and cannot be selected. Selecting the second row from A opens receipt 9, row 4. Back restores focus to that button.

The mixed example separates an HTTP 404 from 200, a failed POST with a response signal, and a cached redirect. An unchanged outcome count can accompany a change in browser stage observations. A failed request may already have sent data. These tests cannot establish who received it or how it was used.

A separate localhost walkthrough used the installed Inspector to save two real snapshots with one and two GET images. It checked the counts, three image arrivals at the fixture server and absence of review fields in a signed export with the comparison open.

## Local browser checks

All eight Linux builds in the table below passed saved search, comparison, explanations, tab controls, the shop example and guided undo. The independent observer completed 192 cases and 168 receiver checks across the eight builds. These counts exclude development retries. The optional image reached the shop server 1 / 0 / 1 times before, during and after the block. Stock checks remained 1 / 1 / 1.

- Firefox 162, Chrome 159 and Edge 159 completed 100 protection cycles each. The server recorded 0 / 1 / 0 image requests per cycle for Firefox and 0 / 2 / 0 for Chrome and Edge. All three passed signed export, edited receipt rejection and the two-save localhost walkthrough.
- On the other five builds the shield used the focused two-tab exercise. Firefox 140 passed the full saved review and returned the expected limited result for the separate Stage 12 live action comparison. The seven other builds returned full comparison results.
- Chrome and Edge 159 passed background worker restart, browser restart and cached Back and Forward tests. Both Edge builds withdrew both findings after an injected future start. A separate Edge 159 timing gap produced an inconclusive result, followed by five clean loopback probes and five successful fresh passes.

The [shield exercise](../tests/tab-protections.js) uses two local pages in different tabs. In Strict mode the first has a POST block and a GET image allowance for the same destination. It checks both removal orders and the empty state. A simulated message failure makes controls unavailable until Refresh succeeds. The second tab retains its own allowance and revision. Worker tests separately fail the browser's session and mode reads.

On Firefox 162 the allowance disappeared after 60 seconds. Recreating it and using it for one GET left the POST block active. The local server received the original empty POST and one allowed image. Chrome and Edge support repeated matching GETs. Their restart checks exercise block removal, retained allowances, Clear and persistence of Strict mode.

### Capacity and measured times

Each installed browser exercised 30 saves of 200 rows each. The first set concentrates 6,000 rows on one destination. The second spreads them across 3,000 recurring destinations. The comparison fixture replaces two saves at full capacity, opens group 21 and reference 21 on their second pages, verifies row 200 and returns to the same button. Group and reference pages are limited to 20.

| Linux desktop build | One host scan | Render | Many hosts scan | Render | Compare | Render |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Firefox 140.0 | 456 | 60 | 387 | 37 | 459 | 48 |
| Firefox 153.0 | 506 | 41 | 364 | 24 | 818 | 73 |
| Firefox 162.0.1 | 202 | 27 | 222 | 25 | 231 | 30 |
| Chrome for Testing 145.0.7632.117 | 509 | 53 | 574 | 54 | 971 | 175 |
| Chrome for Testing 151.0.7922.34 | 490 | 61 | 756 | 44 | 387 | 108 |
| Chrome for Testing 159.0.8154.112 | 537 | 49 | 385 | 33 | 430 | 72 |
| Microsoft Edge 145.0.3800.97 | 511 | 60 | 546 | 65 | 717 | 189 |
| Microsoft Edge 159.0.4402.55 | 445 | 67 | 419 | 35 | 379 | 67 |

Times are milliseconds from one run per build under concurrent load. The first two scans measure recurring destination search. Compare measures verification, projection and the final check of the saved set. Each render ends at the first DOM update and excludes paint. These samples are useful for diagnosing slow steps. They cannot rank browsers.

### Accessibility and privacy checks

- The browser drivers check both saved search routes, long hostnames, paging, original rows, keyboard focus, expiration, deletion, and separation from print, import and standalone views. Chromium additionally checks print media at narrow width and reopening the profile. No saved comparison needs a network request.
- In a separate check at 200% tab zoom, the Inspector fitted 320 and 683 CSS pixel viewports in Firefox 162 and a 520 CSS pixel viewport in Chrome and Edge 159. At normal zoom Chrome and Edge also fitted 320 CSS pixels. The original row received focus and Back returned to its button. Deleting the unrelated unavailable save in another Inspector withdrew the comparison in all three.
- The [comparison](screenshots/stage-16-comparison.png) and [shield](screenshots/stage-16-protections.png) screenshots use Chrome for Testing 159 with fictional or loopback activity. The shield was opened as an extension tab. The 320 CSS pixel checks and automated focus checks cannot establish spoken output or usability from a physical toolbar.

## Findings and corrections

- The new feature checks initially failed against all three 0.15.0 archives. They lacked the comparison and live explanations. The first Stage 14 Chromium check selected the newly added comparison button. It now identifies the intended original row by its label.
- Tests reproduced stale removal of a replacement rule, a navigation that carried no URL and a delayed Firefox lookup that could replace a newer page. The guards now check the displayed revision, page and exact rule. An edit that has already been submitted is never automatically replayed.
- An unrelated unreadable save could change without withdrawing the result. The private consistency check now detects changes even when a JSON copy would lose them. An unsupported or excessively large value prevents confirming the search. The receipt limit remains 2,000,000 bytes. Cached HTTP errors also keep their status in the explanation.
- A Chromium review could show cached controls after a failed session read. Refresh now requests installed rules. The extension checks mode separately so a verified allowance can still be revoked if mode is uncertain. An unreadable session prevents unverified edits, including a Clear or mode change that would revoke an allowance.
- One intermediate 100-cycle run on Chrome and Edge timed out waiting for Remove block after stopping the worker. A shorter reproduction completed the removal. The test now waits for the popup to display the confirmed block before stopping the worker, checks it after restart, opens the review by keyboard and verifies the expected destination. Both final runs passed. The precise cause of the earlier timeout remains unconfirmed.
- During preparation, separate demonstration scripts initially chose an ambiguous button, omitted the current page ID on Chromium, selected a Firefox control before it appeared and assumed every activity row was a request. Corrected walkthroughs used the expanded group, the active page, visible controls and the specific image event. Only complete runs contribute to totals.

## Package verification

All 337 JavaScript tests and 23 Python tests passed. Firefox lint reported zero errors, warnings and notices. The [package checks](../tests/candidate.py) compared the files with source, rejected modified archives and confirmed unchanged permissions, MIT licence, inventories and manifest fields except version against 0.15.0. Two rebuilds produced identical bytes. All three 0.15.0 archives remain unchanged.

| ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.16.0-firefox.zip) | 46 | `4badf49ee713975dd6cd38b5659c20a2bcadc3671237ad6eca4a9b475f9758e0` |
| [Chrome](../output/transparency-engine-0.16.0-chrome.zip) | 53 | `c8e6b85e4e44c788e05800e88575f9c072f809c20f180892617150d630137636` |
| [Edge](../output/transparency-engine-0.16.0-edge.zip) | 53 | `837cccd608154e305de8c3310da0c739fbd841fa539f54d8c8d0695c4efbd46d` |

## Reproduction

Use the [desktop setup](chrome.md#build-and-test) and retain the three 0.15.0 ZIPs. Run in the project root. Set `FIREFOX`, `CHROMIUM` or `MSEDGE` to the appropriate executable for each pinned run. Use the individual browser selectors in the Python drivers to repeat a single build. The observer's Chrome selector is `chromium`.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.16.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

## Windows verification

The [Windows Server 2025 run](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957) used [commit bb9e186](https://github.com/DJW1080/Transparency-Engine/commit/bb9e18692b02dc002000adefbe11efca3ea4bb4a). Six of eight jobs passed on the first attempt. Only the two failed Edge jobs ran again. The eight configurations cover seven distinct browser builds because current and pinned Edge used the same version.

All eight configurations passed the full suite with the same extension packages and checks. Each successful job verified saved comparisons, explanations and live tab protections in the installed 0.16.0 build. Counting each configuration once gives **404 protection cycles, 192 independent observer cases and 168 receiver checks**. All job logs, including the failed attempts, matched all three [ZIP hashes](#package-verification). Each job rebuilt its browser’s package twice.

| Browser and version | Track | Completed cycles | Windows suite |
| --- | --- | ---: | --- |
| Firefox 162.0 | Current | 100 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736285) |
| Firefox 153.0 | Document identity | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736100) |
| Firefox 140.0 | Minimum | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736235) |
| Chrome for Testing 159.0.8154.112 | Current | 100 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736395) |
| Chrome for Testing 145.0.7632.117 | Minimum | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308735985) |
| Microsoft Edge 159.0.4402.55 | Current | 100 | [Passed on attempt 3](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157314765301) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | 100 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736244) |
| Microsoft Edge 145.0.3800.97 | Minimum | 1 | [Passed on attempt 4](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157318106946) |

### What happened on the earlier attempts

- Edge 145 [first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736171) and current Edge 159 [second attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157312020333) passed saved comparisons. Both timed out waiting for “Earlier rows were discarded” after 200 requests in the live action test. The subsequent checks for withdrawal of results did not run.
- Edge 145 [second attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157312019829) stopped while selecting save 9 for A after reopening the comparison by keyboard at 320 CSS pixels. The log does not identify why selection failed.
- Current Edge 159 [first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157308736228) passed saved comparisons and the earlier live action checks. During repeated protection cycles the browser reported fewer than two successful image loads after a confirmed allowance. Server arrival counts for this failure are unavailable. A separate Linux repeat on the same build passed all 100 cycles.

Those four attempts stopped before the new tab protection checks. A separate Linux repeat on Edge 145 passed the saved comparison by keyboard and the live test that checks withdrawal after older rows are discarded.

On [attempt three](https://github.com/DJW1080/Transparency-Engine/actions/runs/50956603957/job/157314765952) Edge 145 passed both Stage 16 checks and the protection cycle. The three-pass independent example then gave an inconclusive timing result twice. Between trials one of seven clock probes recorded a future or invalid start. Five consecutive clean probes allowed a fresh trial. The second timing gap stopped the job before the independent observer. A separate Linux repeat on Edge 145 passed the three-pass and five-pass examples without timing warnings. The causes of the Windows failures remain open.

### Timing and compatibility

Firefox 140 passed saved comparisons. Its separate live action test lacks document identity and returned eight quick and five controlled inconclusive verdicts as expected. Chrome for Testing 159 matched the earlier observer build exactly. On Chrome 145 a real timing gap during the controlled variable test produced an inconclusive result. Five subsequent loopback probes showed no future or invalid starts and a fresh trial passed in the same job. Pinned Edge 159 also reported an intentionally injected timing gap as inconclusive and passed the recovery checks.

The [earlier Edge 159 timing and Chrome 159 observer investigations](stage-15-validation.md#timing-and-runner-warnings) remain open, including the separate 0.14.0 Chrome 145 baseline warning. Timing checks still reject a one-millisecond future start.

## Firefox Add-ons

Mozilla approved 0.16.0 on the [existing experimental listing](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/) under MIT. On 22 December the public [signed XPI](https://addons.mozilla.org/firefox/downloads/file/5447397/transparency_engine-0.16.0.xpi) had SHA-256 `4cae0a5887a3da3c750b7b8ec19b0d942fae39d92628038da04932a44bb78cb3`. Compared with the Firefox ZIP above, 45 files matched byte for byte, the reformatted manifest parsed identically and Mozilla added five signing files.

The downloaded XPI passed the Firefox driver in a fresh Linux Firefox 162.0.1 profile using a temporary installation and one protection cycle. In a second disposable profile, a non-temporary installation of [Mozilla’s signed 0.1.0](https://addons.mozilla.org/firefox/downloads/file/5403605/transparency_engine-0.1.0.xpi) started in Standard mode. After selecting Strict in the shield, installing the signed 0.16.0 XPI over 0.1.0 preserved Strict. The shield still showed Strict and the extension reported 0.16.0 after restarting Firefox without reinstalling. This check covered a manual update. Automatic delivery and Android remain untested.

Chrome and Edge have separate store submission processes. Their ZIPs can be [loaded manually](stage-16.md#install-in-a-separate-profile).

## Outstanding checks

Physical Windows 11 toolbar and screen reader checks and the [voluntary participant exercise](stage-16-pilot.md) remain outstanding. No one has been recruited. Automated checks provide no participant success rate or evidence for broader rollout.
