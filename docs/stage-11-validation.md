# Stage 11 · Validation record

17 December 2026 · [Unsigned desktop packages and reproduction commands](stage-11.md) · [Facilitator guide](stage-11-pilot.md)

## Result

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

## Still open

Run the Windows matrix, test native toolbar interaction on physical Windows 11, verify actual screen-reader output, and complete the consent-based pilot before claiming user success. No live partner signed a receipt. Later access and forwarding require separate evidence from each service. A browser or desktop monitor alone cannot establish either. A wider desktop monitor and any public reporting remain deferred until a pilot establishes the need and a safe data source.
