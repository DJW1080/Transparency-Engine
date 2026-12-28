# Stage 11 · Validation record

17–19 December 2026 · [Unsigned desktop packages and reproduction commands](stage-11.md) · [Windows results](#windows-verification) · [Facilitator guide](stage-11-pilot.md)

## Linux verification

The 0.11.0 ZIPs passed automated Linux validation using synthetic inputs and isolated browser profiles. The local shop still returned stock on all three attempts. Each browser could limit the optional image and remove that rule without creating an exception.

| Tested browser | Optional image arrivals | Stock arrivals | Protection cycles | Three-pass observations | Five-pass observations |
| --- | --- | --- | --- | --- | --- |
| Firefox 162.0.1 | 1 / 0 / 1 | 1 / 1 / 1 | 100 | 24 | 25 |
| Chrome for Testing 151.0.7922.34 | 1 / 0 / 1 | 1 / 1 / 1 | 100 | 24 | 25 |
| Microsoft Edge 159.0.4402.55 | 1 / 0 / 1 | 1 / 1 / 1 | 100 | 24 | 25 |

The first two columns count separate receiver observations before, during and after the optional image block. The 100 cycles per browser exercise the existing protection and allowance behaviour separately. Each browser had 21 receiver checks in the original Trace scenarios and 24 in the controlled ones. The other passes deliberately omit a request. Cases included older signed evidence, changed receipts, session recovery, clearance and a repeat of an unchanged visit.

- All 219 JavaScript tests passed with no skips. Three Python tests for Windows version selection passed on Linux. Mozilla web-ext lint reported zero errors, warnings or notices. Package checks verified repeatable bytes, source files, inventory, licences and permissions for all targets.
- Chrome and Edge restored cached Back and Forward visits and retained Strict mode after restart. Edge 159 passed the separate timing regression and five fresh SHA-256 passes. The Chromium popup tests showed the unavailable state for tab-wide rule counts. Those counts require separate toolbar verification. They never determine the check's outcome.
- A separate Flow Lab observer completed 72 cases and 63 receiver checks across the three browsers. Only this test listener examines synthetic request bodies. It is excluded from every package.
- The local signed receiver lab accepted a fresh acknowledgement. Tests rejected altered responses, the wrong key and challenge, timeouts and repeat use. This is a demonstration with one process in both roles.

## Additional Trace controls

Nine deliberately constructed cases ran five times per browser, for 135 passes in addition to the suite above. Each run used fictional addresses in the sequence A, A, B, B, A. The test compared distinct pass IDs at the receiver, counting any browser retries of a pass once. These counts describe the fixtures only.

| Case | Result across all three browsers | Distinct arrivals out of 15 |
| --- | --- | --- |
| Read a test field into a URL | Address followed the changes | 15 |
| Use another copy with the field empty | Same match with source unknown | 15 |
| Read the request and drop the reply | Five failed rows per browser with an arrival warning | 15 |
| No listening server | Five failed rows per browser with the same warning | 0 |
| Put the value only in a POST body | Inconclusive | 15 |
| Change the path in pass 3 | Inconclusive | 15 |
| Change the matching parameter name in pass 3 | Inconclusive | 15 |
| Change the port in pass 3 | Inconclusive | 15 |
| Change the path in pass 2 | Baseline varied | 15 |

The last four cases changed one part of the test route while the value pattern continued. Protocol changes were checked in unit tests only. The additional live checks inspected ordinary session and local storage on all browsers and signed receipt contents on Chrome and Edge. The receiver exercises do not measure performance on real sites.

## Rendered checks

The Browser plugin was unavailable. The project uses Playwright for Chromium browsers and Marionette for Firefox. Automated runs loaded the extension popup document in a separate tab. The test page used a random path on the loopback server. No personal browser profile was used.

| Check | Result in Chrome for Testing |
| --- | --- |
| Page identity and content | The packaged `popup.html?tabId=…` showed Transparency Engine and the expected localhost rows. |
| Layout | Checked 424 × 588, 424 × 500 and 320 × 568. After compacting the check panel, the tested short popup showed the controls and footer together. The activity list scrolls independently. |
| Errors | No error overlay, uncaught page error or extension console warning or error in the focused interaction check. |
| Evidence | [Block on](screenshots/stage-11-block.png) and [After undo](screenshots/stage-11-undo.png) show the running popup, including the partial history warning. [Failed matches](screenshots/stage-11-trace.png) shows the Trace delivery warning. |
| Interaction | Cancelling a global mode change retained Standard. Reopening the shield preserved the check. Each comparison button opened the expected activity ID. Undo removed the block and Done dismissed the check. |
| Follow-up | Checking a synthetic alias opened an editable draft without the saved address or site. Selecting the draft and pressing Escape discarded edits. |

The visual check used Playwright's persistent context, page locators, viewport changes, keyboard events, console monitoring and screenshot capture. The packaged integration suite also verified block and undo behaviour in Firefox and Edge.

## Windows verification

The [Windows Server 2025 run](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962) tested [commit 4d99345](https://github.com/DJW1080/Transparency-Engine/commit/4d99345af4caa4abc9d91f529b7582d7ebdbe602) on 19 December 2026 Melbourne time. All jobs used synthetic requests in disposable browser profiles. The test drivers opened the popup document in a tab. The physical toolbar and Windows 11 desktop remain separate checks.

**All eight configurations passed, completing 404 protection cycles across the successful jobs.** In each shop test, the receiver saw the optional image once before the block, zero times during it and once after undo. Stock checks arrived on all three attempts.

| Browser and job log | Track | Protection cycles | Result |
| --- | --- | ---: | --- |
| [Firefox 162.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349245716) | Current | 100 | Passed |
| [Firefox 153.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246054) | Document ID | 1 | Passed |
| [Firefox 140.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246429) | Minimum | 1 | Passed |
| [Chrome for Testing 159.0.8154.112](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246264) | Current | 100 | Passed |
| [Chrome for Testing 145.0.7632.117](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349257230) | Minimum | 1 | Passed |
| [Microsoft Edge 145.0.3800.97](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246105) | Minimum | 1 | Passed |
| [Microsoft Edge 159.0.4402.55](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155352152668) | Current | 100 | Passed on retry |
| [Microsoft Edge 159.0.4402.55](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155352152863) | Pinned 159 | 100 | Passed on retry |

Each job ran 24 three-pass observations and 25 five-pass observations. Firefox 140 correctly returned **Inconclusive** for all 13 comparisons because document identity was unavailable. The separate Flow Lab observer completed 192 cases and 168 receiver checks across the eight jobs.

Each job compared the three ZIPs with their source and 0.10.0 permission sets. It built its own target twice and required identical bytes. The [published build checksums](stage-11.md#package-checks) match the values logged by the runners. Each browser checked its identity in the Stage 11 exercise and again in the longer suite.

### Why some jobs ran again

The [earlier run](https://github.com/DJW1080/Transparency-Engine/actions/runs/50356341641) had three passes and five failures. The pinned Edge installer returned 1603. Its [runner image](https://github.com/actions/runner-images/blob/win25-vs2026/20261213.340/images/windows/Windows2025-VS2026-Readme.md) already included the requested build. The updated setup checks the installed version before invoking the installer and still requires Edge 159.0.4402.55 at launch. The five version guard tests also cover a failed version lookup and the wrong patch level.

Firefox 140 could not click **End pass**. Chrome 145 timed out observing the first page of its restoration test. The drivers now wait for the control to be reachable and for the request listener to be registered before the initial navigation. The two other Edge jobs stopped after repeated timing warnings. [These changes](https://github.com/DJW1080/Transparency-Engine/compare/512d8548fa28c958720e87c5f0cbec03a8f8d352...4d99345af4caa4abc9d91f529b7582d7ebdbe602) affected test code only. All three extension packages stayed byte-for-byte identical.

On the [new run’s first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/attempts/1), all Firefox and Chrome jobs passed. Edge 145 passed after the independent-copy case reported uncertain timing and a fresh trial completed. [Current Edge](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246014) reported 36 future or invalid starts across 60 local clock probes without five consecutive usable timestamps. [Pinned Edge 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/50357108962/job/155349246226) flagged timing twice when the test sent a separate copy. Both had already passed the new shop exercise and 100 protection cycles.

Only the two Edge 159 jobs ran again. Both passed on fresh runners with the same commit and checks. The pinned job also passed the deliberate timing-gap test and five fresh SHA-256 passes. The cause of the earlier timing failures remains unresolved. An uncertain timestamp still yields an inconclusive result.

## Still open

Test native toolbar interaction on physical Windows 11, verify actual screen-reader output, and complete the consent-based pilot before claiming user success. No live partner signed a receipt. Later access and forwarding require separate evidence from each service. A browser or desktop monitor alone cannot establish either. A wider desktop monitor and any public reporting remain deferred until a pilot establishes the need and a safe data source.
