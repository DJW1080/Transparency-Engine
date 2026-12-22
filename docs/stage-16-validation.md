# Stage 16 validation

22 December 2026 · Unsigned desktop builds, 0.16.0 · [Walkthrough](stage-16.md) · [Implementation plan](superpowers/plans/2026-12-22-stage-16-destination-review.md) · [Pilot guide](stage-16-pilot.md)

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

## Outstanding checks

The [Windows workflow](../.github/workflows/stage-16-windows.yml) is prepared for a separate run on the Stage 16 branch. It requires saved and live Stage 16 results for the same installed browser version and retains the earlier checks. The [earlier Edge 159 timing and Chrome 159 observer investigations](stage-15-validation.md#timing-and-runner-warnings) remain open, including the Chrome 145 baseline warning. The timing checks still reject a one-millisecond future start.

Keep these builds in the desktop pilot. Windows Server 2025 automation, physical Windows 11 toolbar and screen reader checks and the [voluntary participant exercise](stage-16-pilot.md) remain outstanding. No one has been recruited. The local checks provide no participant success rate or evidence for broader rollout.
