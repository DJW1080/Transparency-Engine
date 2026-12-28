# Stage 12 validation

**0.12.0 unsigned desktop builds** · 19 December 2026 · [Installation](stage-12.md#install-for-testing) · [Fictional shop](tracing.md#check-one-action)

## What the comparison found

The shop runs on this computer. Its stock check requests an image on `127.0.0.1` and then stock data on `localhost`. The receiver counts each separately. With two quiet periods and one stock check, the expected counts for each GET pattern are **0 / 0 / 1**. All six full comparisons identified both as **Only in action period**. Across all seven runs the receiver counted one arrival for each, including the Firefox 140 run that lacked enough evidence for a comparison.

| Browser | Build | Shop comparison | Other controls |
| --- | --- | --- | --- |
| Firefox | 140.0 | Inconclusive, rows available | Passed |
| Firefox | 153.0 | Both patterns action only | Passed |
| Firefox | 162.0.1 | Both patterns action only | Passed |
| Chrome for Testing | 145.0.7632.117 | Both patterns action only | Passed |
| Chrome for Testing | 151.0.7922.34 | Both patterns action only | Passed |
| Microsoft Edge | 145.0.3800.97 | Both patterns action only | Passed |
| Microsoft Edge | 159.0.4402.55 | Both patterns action only | Passed |

Each check used an isolated Linux profile and a local test page. We loaded the Firefox ZIP temporarily and extracted the Chrome and Edge ZIPs. The runs read the version from the active extension. Firefox 140 lacks the document identifier needed for a reliable comparison. Its inconclusive result is expected. Hosted Windows runs are separate.

## Following the evidence

- The drivers opened individual observations from the counts, checked the host, method, type, period and outcome and returned focus to the originating count. Zeros stayed plain text. A test host outside the local directory remained unknown.
- In a separate loopback exercise, the image pattern varied before the action (0 / 1 / 2). Both action rows opened. A stable POST pattern was unchanged. Each period also had one GET for data. Only the final GET lost its response. The server counted the arrival before closing the connection. The browser reported failure, so a failed row cannot tell us whether the request arrived. Full comparisons distinguished the changed outcome from the stable counts.
- Other checks covered empty observation periods, declining confirmation, leaving the page early, insufficient time, simulated permission loss, clearing, stopping, navigation and closing the watched tab. These cases were distributed across the browser drivers.
- Chrome and Edge checked pending updates, focus and withdrawal after the row cap. Evidence review did not issue protection commands. An ordinary image request remained in a signed receipt. The comparison stayed out of the checked local and session storage, saved history, receipt and print views.
- The first integration test for coincident row numbers assumed ordinary row 1 was always the initial navigation. It failed on both Chromium-based 145 builds. The fixture now makes a separate GET before starting Trace and checks that the coincident ID refers to different requests in the two logs.
- On Edge 159 a print check timed out while the driver waited on the first new tab following a download. Waiting for the receipt page by extension URL fixed the test.
- When focus preservation was first added, ten legacy JavaScript checks failed. The older simulated document did not implement the new focus lookup. Scoping the lookup to this mode restored those checks.

### Rendered view

[Chrome for Testing 151, using the lamp exercise](screenshots/stage-12-check.png) · Keyboard checks used Tab and Enter within Trace, with automated switching between tabs. The results, row picker and details fit at 320 CSS pixels. A separate layout check substituted a long hostname in the rendered heading. The results also fit at 200% browser zoom. Print emulation hid the action panel. No uncaught page errors were recorded. A development run also completed three 30-second periods on Chrome for Testing.

## First attempts and timing

The first ten-second shop comparisons succeeded in Firefox 162, Chrome for Testing 151 and Edge 159. During expanded testing Firefox timed out waiting for the next step. Waiting explicitly for the tab title exposed an interruption. A local diagnostic measured a timer arriving 1,020 ms late on the wall clock and 1,019 ms late on the monotonic clock. The result was withheld.

The revised scheduler arms the timer for the exact period and lets the countdown tick check the same deadline. A short early callback can reschedule. Both clocks must reach the full duration. A callback more than one second late still interrupts the check. A second diagnostic measured delays of 32 / 33, 37 / 37 and 7 / 6 ms across the three periods. Those diagnostics are absent from the packages. Further interruptions remain possible under load.

In a separate test the driver froze the Trace clock briefly, then requested the shop HTML. Edge 145 and Edge 159 both withdrew the two positive findings when the new request appeared to come from the future. Each passed the subsequent clean comparisons on the first run of this test. Neither run reported an unplanned timing warning. The injected fault did not repeat a stock check.

The separate Edge 159 digest exercise also passed on its first run with the updated driver. The deliberately ambiguous third pass produced an inconclusive result. All five subsequent clock probes were usable and the five fresh SHA-256 passes succeeded. This is a controlled recovery check. It cannot establish that all timing discrepancies have been eliminated.

## Package checks

| ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [firefox](../output/transparency-engine-0.12.0-firefox.zip) | 44 | `c111c545afc7ff6d57fb39c597d756142c80fe44d1383013856109607a29d09c` |
| [chrome](../output/transparency-engine-0.12.0-chrome.zip) | 51 | `aff44a12e6ec6837c3d86f4cc4759490afe0842a561d56008438eed2cc217679` |
| [edge](../output/transparency-engine-0.12.0-edge.zip) | 51 | `f4c2652155798028b1d56507bf7ccbfea2d25c3a8f0828a31de643f9a71fa5f7` |

Two builds from a clean export of the final source matched these ZIPs byte for byte. The candidate checker compares the uncompressed bytes with the sources, verifies the inventory and rejects missing, altered and extra files. Against 0.11.0, the manifests change only in version and the one added script is `action-check.js`. Each ZIP includes the MIT licence.

The final review found that generic advice to repeat a comparison without the action could lead to declining confirmation. The one-action fallback now points to Quiet 1 and Quiet 2. After that text change we rebuilt the packages and repeated the Stage 12 checks on the seven versions above.

## Existing features

Before the final help text change, Firefox 162, Chrome for Testing 151 and Edge 159 each passed 100 protection cycles. In all three shop checks, the receiver counted **1 / 0 / 1** optional images before, during and after blocking and **1 / 1 / 1** successful stock requests. The three-pass and five-pass address exercises still covered 24 and 25 observations per browser. The separate observer passed 24 cases and 21 receiver checks per browser. Chrome and Edge passed the cached navigation, restart and Strict-mode checks.

During a concurrent regression run, Edge timed out waiting for its extension worker to stop. The enclosing command terminated with signal 15 while the Chrome tests were still running. I reran both complete suites in separate processes on the same ZIPs. Both passed, including worker shutdown and the subsequent cold start. The reason for the first timeout remains unconfirmed.

All 235 JavaScript tests passed without skips. All eight Python tests for the Windows runner passed on Linux. Its version and result checks accepted the captured Linux logs for the corresponding tracks. Mozilla web-ext lint reported zero errors, notices or warnings.

## Windows verification

**All eight Windows Server 2025 configurations passed.** The [Stage 12 workflow](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825) tested [commit 2184681](https://github.com/DJW1080/Transparency-Engine/commit/21846814b455d120b119a2a91905499c73fd6270) on 19 December 2026 Melbourne time. Seven jobs passed on the first attempt. Edge 145 required a second job. The successful jobs completed **404 protection cycles** in total.

| Browser and job log | Track | One-action comparison | Protection cycles | Result |
| --- | --- | --- | ---: | --- |
| [Firefox 162.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624070) | Current | Full | 100 | Passed |
| [Firefox 153.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624068) | Document ID | Full | 1 | Passed |
| [Firefox 140.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624040) | Minimum | Inconclusive as expected | 1 | Passed |
| [Chrome for Testing 159.0.8154.112](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610623761) | Current | Full | 100 | Passed |
| [Chrome for Testing 145.0.7632.117](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624048) | Minimum | Full | 1 | Passed |
| [Microsoft Edge 159.0.4402.55](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624084) | Current | Full | 100 | Passed |
| [Microsoft Edge 159.0.4402.55](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624081) | Pinned 159 | Full | 100 | Passed |
| [Microsoft Edge 145.0.3800.97](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155612981391) | Minimum | Full | 1 | Passed on retry |

Each job checked all three ZIPs against the source and the hashes above. Each rebuilt its own target twice and verified that the loaded extension was 0.12.0. The shop recorded optional image arrivals of **1 / 0 / 1** before, during and after blocking, with stock arrivals of **1 / 1 / 1**. The independent observer passed 192 cases and 168 receiver checks across the eight successful jobs.

Firefox 140 kept the request rows available. Its one-action comparison and all 13 fictional-address comparisons were inconclusive because document identity was unavailable. The two Edge 159 jobs used the same browser build. All three Edge jobs withdrew the findings on an injected future start and passed the subsequent clean comparison. The pinned job also passed the separate digest recovery check.

### Edge 145 timing warning

[The first Edge 145 job](https://github.com/DJW1080/Transparency-Engine/actions/runs/50432938825/job/155610624188) passed the one-action check and the block and undo exercise. In the older five-pass URL query exercise, Trace reported uncertain timing and withheld the verdict. Five recovery probes showed no future or invalid starts. A fresh synthetic trial still had uncertain timing, so the driver stopped at its retry limit. Only the failed job was rerun, using the same commit and ZIPs. The rerun completed without another unplanned timing warning. The exact timing cause remains unresolved.

GitHub also warned that it ran the checkout and setup actions on Node.js 24 because their declared Node.js 20 runtime was deprecated. This workflow warning was independent of the browser results.

## What still needs testing

- On physical Windows 11, check native toolbar activation, focus, zoom, long hostnames and spoken feedback with a screen reader in each browser. The automated tests open the shield as a tab.
- Run the [consent-based pilot](stage-12-pilot.md) separately. No participants have been tested for Stage 12. These checks cannot establish whether people distinguish timing from cause or a browser failure from proof of non-delivery.

For the exact commands, see the [implementation and test plan](superpowers/plans/2026-12-19-stage-12-one-action.md). Rebuild locally before testing. Use isolated profiles, the installed browser paths and the desktop test dependencies in the [build guide](chrome.md#build-and-test).
