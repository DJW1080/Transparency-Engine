# Stage 13 validation

**0.13.0 unsigned desktop builds** · 19 December 2026 · [Local walkthrough](stage-13.md) · [Engineering checklist](superpowers/plans/2026-12-19-stage-13-destination-history.md)

## What appeared in the inspector

In the [two-page exercise](stage-13.md#try-two-pages-on-your-computer) each browser saved a snapshot from each page using the ordinary **Save to history** button. The same image hostname appeared under two different page hostnames. The search found **two receipts and three rows**. Both pages ran on the same computer. Row counts include other browser activity, so a second row need not indicate another button press.

In a separate test the extension signed fictional records in a disposable profile. The driver changed one signature. Out of five saves, four passed verification, one had partial coverage and three contained the destination. The rows were **5** in receipt 7, **3** in receipt 12 and **2 and 4** in receipt 9. A canvas event kept its place in the array. The fourth verified receipt contained only a subdomain. No evidence came from the altered receipt.

## Local browser checks

| Linux browser | Version | Saved destination search |
| --- | --- | --- |
| Firefox | 140.0 | Passed |
| Firefox | 153.0 | Passed |
| Firefox | 162.0.1 | Passed |
| Chrome for Testing | 145.0.7632.117 | Passed |
| Chrome for Testing | 151.0.7922.34 | Passed |
| Microsoft Edge | 145.0.3800.97 | Passed |
| Microsoft Edge | 159.0.4402.55 | Passed |

All seven runs used temporary profiles and the packaged extension. In each, the driver checked empty history, a search with no matches, the five-save example, individual row links, return focus, deletion in another inspector and expiry during verification and while reading details. It also opened a saved copy as a file and checked that a search could not start there. In Chrome and Edge it stopped the background worker before a lookup. The tests observed no lookup traffic.

### Additional checks on the current builds

- Firefox 162 displayed the long hostname at 200% zoom in a 320 CSS pixel viewport without widening the document. Chrome and Edge displayed both the ordinary example and a long hostname at 320 CSS pixels and at 200% browser zoom without widening the document. Print emulation hid the results. Closing during a deliberately delayed verification left the results cleared after verification resumed. Loading signed JSON removed access to the search, including when opened in the standalone viewer.
- A separate full-capacity exercise used 30 different signed snapshots of 200 requests each. All 6,000 rows matched in each browser. One timed call to the history search, including store reads and verification, took 182 ms in Firefox 162, 222 ms in Chrome 151 and 285 ms in Edge 159. These are single samples on this workstation. They exclude signing, saving and drawing the interface.
- The existing same-site comparison, history limit, retention choices and permissions remain in place. A receipt can be readable in the inspector and fail the stricter search checks.

## First attempts

The initial tests on 0.12.0 confirmed that the feature was absent. A fresh Chromium profile could load the page before the observer was ready, leaving no image row to select. The driver now waits for listener registration before navigating. The local example also needed the test server’s supported second page path. The first full unit runs during implementation flagged the incomplete Firefox file inventory until both scripts were included.

The first expanded Firefox driver tried to use a fixture from a different script context. After attaching it to the inspector window, the simulated expiry initially changed the wrong clock. The driver now changes the inspector window’s clock and restores it after the check. An independent Firefox 162 run used a real five-second expiry without changing the clock. While the affected detail was open, the result was withdrawn and the next search checked three of the four remaining saves.

A review found that removing the open source from a second inspector could post a retry prompt followed by a removal message. A test watching the status text reproduced both updates in Chrome. The revised inspector immediately clears the search, checks whether the source still exists and reports one message. The test checks updates to the page. Actual spoken feedback still needs testing.

## Regression checks

All 263 Node tests and 10 local Windows runner tests passed. The updated runner accepted the actual Linux logs for all seven Stage 13 configurations and the four Stage 12 comparisons. The Firefox linter reported no errors, notices or warnings.

- Firefox 162, Chrome 151 and Edge 159 each passed 100 protection cycles. The original local server counts were 0 / 1 / 0 for Firefox and 0 / 2 / 0 for Chrome and Edge per cycle.
- All three completed the Stage 11 shop exercise with image arrivals of **1 / 0 / 1** and stock arrivals of **1 / 1 / 1**. The independent observer passed 24 cases and 21 receiver checks in each browser.
- Each current browser passed the Stage 12 full comparison. Firefox 140 separately returned the expected limited result for live observation. Its missing document identity does not prevent saved-receipt verification.
- Edge 159 withdrew both Stage 12 findings during the injected future start and passed a fresh comparison. In a separate digest exercise the deliberately ambiguous timing produced an inconclusive result. Five recovery probes found no future or invalid starts and the five fresh passes succeeded.
- Chrome and Edge passed cached Back and Forward restores. Both also cleared a search when switching to a comparison. Releasing a delayed first search after a second destination was already open left the second result intact. Denying a store read produced a storage error. Deleting the open source from a second inspector cleared its evidence. A readable signed receipt with unsupported metadata could neither start a search nor supply a match.
- A separate Edge 145 run passed the five-pass query scenario that had [timing warnings in the previous Windows build](stage-12-validation.md#edge-145-timing-warning). This Linux run did not reproduce that warning. It cannot establish that the Windows timing issue is fixed.

## Package checks

| ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [firefox](../output/transparency-engine-0.13.0-firefox.zip) | 46 | `0f1a8e9f70c28e6537476f3ec12a2788a9c5d94ca0364fed8819bec4f82cece3` |
| [chrome](../output/transparency-engine-0.13.0-chrome.zip) | 53 | `99208fac4d045368f1e96bb62561f0312a0a2546c44818eeb882123a693d84d5` |
| [edge](../output/transparency-engine-0.13.0-edge.zip) | 53 | `6c2c9956cf969dd47c90f88de8b82a48dcb8dbd9af91affd6beecbdf127e1150` |

The packages contain the same MIT licence and privileges as 0.12.0. Two shared JavaScript files were added. Two fresh rebuilds matched each candidate byte for byte. The inventory check also rejected missing, altered and extra files and the previous release.

## Windows verification

[Stage 13 Windows](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452) · Windows Server 2025 · [Tested commit 33bedd8](https://github.com/DJW1080/Transparency-Engine/commit/33bedd8827b8d7e40ec681ed53b6858e0c223e95) · 19 December 2026

**All eight configurations passed the saved destination search on their first attempt.** Five completed the entire suite on that attempt. Firefox current and Edge current passed on their second attempt. Pinned Edge 159 passed on its third. All attempts used the same commit and ZIPs. The table links to each actual job in order.

| Browser and version | Track | Stage 13 | Stage 12 | Cycles | Full suite by attempt |
| --- | --- | --- | --- | ---: | --- |
| Firefox 162.0 | Current | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055703) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155771179137) |
| Firefox 153.0 | Document identity | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055679) |
| Firefox 140.0 | Minimum | Passed | Limited | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055626) |
| Chrome for Testing 159.0.8154.112 | Current | Passed | Full | 100 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055665) |
| Chrome for Testing 145.0.7632.117 | Minimum | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055460) |
| Microsoft Edge 159.0.4402.55 | Current | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055638) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155771178869) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055654) → [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155771179138) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155772852637) |
| Microsoft Edge 145.0.3800.97 | Minimum | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50483041452/job/155769055652) |

Each successful job checked all three ZIPs against the source, rebuilt its own package twice and verified the running extension version as 0.13.0. Counting each successful configuration once gives **404 protection cycles, 192 observer cases and 168 receiver checks**. The local shop recorded optional image arrivals of 1 / 0 / 1 before, during and after a block. Stock requests arrived 1 / 1 / 1.

Firefox 140 could search saved receipts. Its separate live comparison and all 13 fictional-address comparisons stayed inconclusive because document identity was unavailable. The two Edge 159 tracks ran the same browser build. Edge 145 completed the five-pass query check that produced [a warning in Stage 12](stage-12-validation.md#edge-145-timing-warning).

### First failures and retries

- **Firefox 162** passed the saved search, one-action comparison and shop exercise. In the later inspector regression the driver timed out waiting for the Open button after Save to history. The log does not establish whether saving failed or the button was late. The retry passed.
- **Both Edge 159 jobs** correctly withdrew findings for the deliberately injected future start. Later, in a separate Stage 12 control, each logged an unplanned warning that a request appeared to start after it was observed. The comparison stayed inconclusive and the driver stopped. Both passed that check on retry. The timing discrepancy remains unexplained.
- **Pinned Edge 159** completed the injected digest recovery test and 100 cycles on its second attempt. The independent observer then failed while invoking its Chromium driver. The public log does not identify the underlying cause. The same observer passed 24 cases and 21 receiver checks on Linux with Edge 159.0.4402.55. The third Windows attempt passed the entire job.

GitHub also reported that it used Node.js 24 for actions declaring Node.js 20. This warning came from the workflow tooling. Passing retries do not establish that an intermittent problem has been fixed.

## Outstanding checks

Physical Windows 11 toolbar, keyboard and screen-reader checks remain separate. The automated exercises open the shield as a browser tab. The [consent-based pilot](stage-13-pilot.md) has no participants or results yet.
