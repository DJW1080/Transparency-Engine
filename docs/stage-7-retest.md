# Stage 7 repairs and retest · 0.7.1

**17 December 2026 · Local Linux desktop builds**

The three packages address the twelve [0.7.0 audit findings](code-audit-0.7.0.md). The highest priority was keeping a Firefox tab block active when a navigation fails or a page returns from the back-forward cache. In both original Firefox reproductions, the receiver saw the initial unblocked image exactly once. The count stayed at one after the block was installed, including the first attempt after Back or HTTP 204, before the shield reopened.

## Protection measured at the receiver

Each row gives image arrivals at the loopback server **per cycle**. Each browser ran 100 cycles. Firefox allowed a single request. In Chrome and Edge the tests made two requests while a tab exception was active, then revoked it.

| Browser | Blocked | Allowed | Spent or revoked | Cycles passed |
| --- | ---: | ---: | ---: | ---: |
| Firefox 162.0.1 | 0 | 1 | 0 | 100/100 |
| Chrome for Testing 151.0.7922.34 | 0 | 2 | 0 | 100/100 |
| Microsoft Edge 159.0.4402.55 | 0 | 2 | 0 | 100/100 |

All three browsers kept the active page after HTTP 204. Back and Forward restored real cached documents, created fresh timelines marked partial and attributed new requests to the restored site in signed snapshots. The separate redirect check saw two arrivals on the first visit and zero on the cached repeat. Chrome and Edge did not supply tab-wide rule counts. The server independently counted arrivals.

## Audit findings and regression checks

| # | Repair | What the check establishes |
| ---: | --- | --- |
| 1 | [Navigation](../extension/navigation.js) separates attempted loads from the visible document. The Firefox listener uses the top frame's site for early requests when the tab URL lags. | Browser tests cover 204, Back, Forward and redirects. Simulated event sequences cover abandoned loads, early resources, same-host reloads and a stale tab URL. |
| 2 | [Firefox](../extension/background.js) excludes one-use grants from saved pages, ignores legacy grants, queues activity writes and waits for cleanup on Clear. | Simulated failed writes and background restarts cannot reissue a spent grant. Failed cleanup returns an error. |
| 3 | Firefox serialises settings edits and applies each proposal only after its write succeeds. | Rejected site additions, removals, mode changes and resets leave the active settings unchanged. Overlapping edits preserve both successful changes. |
| 4 | Firefox retries settings and activity reads independently and warns about unavailable protection. | Simulated startup failures keep the shield responsive and preserve readable settings. Unreadable settings trigger temporary Strict mode without saved site rules. Unreadable session state can leave stored tab blocks unavailable until recovery. |
| 5 | [Hostname handling](../extension/policy.js) preserves unsupported browser destinations as unresolved observations. | A valid signed receipt with `oops..test` remains readable alongside valid rows. Unsupported names get no company or endpoint match. Changed signatures are still rejected. |
| 6 | Firefox revokes temporary allowances on permission loss and retains the coverage gap until a new document takes over. [Coverage warnings](../extension/identify.js) are shared by export, print, inspection, history and alias review. | Simulated access removal and restoration leave the same document partial. Saved evidence keeps the warning. |
| 7 | [Pending previews](../extension/previews.js) stay in background memory for up to 15 seconds. Only the designated tab can collect the record once. | Three interrupted inspections and three interrupted print previews per browser left zero session copies. Tests also cover failed tab creation, expiry and duplicate retrieval. |
| 8 | [Frame queues](../extension/signals.js) reset at Clear. Late batches from the previous timeline are rejected. | In each browser the delayed receipt stayed empty and a new read appeared once. Tests also cover immediate Firefox suspension and failure of both storage replacement and cleanup in Chromium. |
| 9 | [Open details](../extension/popup-insights.js) update while the request is running. | The browser tests hold a response open. The screen shows both preparation and response start before completion, then updates the outcome when the body finishes. |
| 10 | The [independent flow test](../tests/flow_probe.py) checks internal tracking fields separately from exported fields. | All 72 cases and 63 receiver checks passed across the three browsers. Raw test values and temporary correlation fields stayed out of the snapshots. Only the disposable test observer requested the synthetic POST body. |
| 11 | [Packaging](../tools/package.py) lists every Firefox release asset explicitly. | Adding unrelated JSON, HTML, JavaScript, CSS and SVG files to a temporary source copy left the ZIP byte-identical. |
| 12 | [Trace](../extension/trace.html) loads the evidence helper once. | Source tests and a check of each packaged page found no duplicate script references. |

## Build and test evidence

- **140 Node tests passed**, with zero failures and zero skips. The [Firefox](../tests/consent.test.mjs) and [Chromium](../tests/chrome-worker.test.mjs) background tests simulate browser API failures. Real browser runs used the [Firefox](../tests/firefox.py) and [Chrome and Edge](../tests/chrome.mjs) drivers.
- Mozilla web-ext 10.10.0 reported zero errors, warnings or notices. The checks used Node.js 24.24.0, Python 3.12.3 and Playwright 1.62.1. See the [reproduction commands](stage-7.md#reproduce-the-checks).
- A supplemental axe-core 4.14.1 check found no flagged violations or page-width overflow in 28 combinations. It sampled the shield, Inspector, Trace setup, live Trace, print, Flow Lab and aliases in Chrome and Edge at 360 and 1,100 pixels. It covered selected WCAG 2.0 and 2.1 A/AA and best-practice rules.
- The ZIPs reproduced byte for byte. Browser permissions and Chromium's bundled Standard rules are unchanged from 0.7.0. The original three 0.7.0 ZIPs still match their audit hashes.

| Test package | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.7.1-firefox.zip) | 39 | `dc4e72cf3e7ede0e6d169371ed579f58dfe955af1f7dc1f72de91e381013c689` |
| [Chrome](../output/transparency-engine-0.7.1-chrome.zip) | 46 | `99f6292c84d74dd0032907415d5b794841d95e0af9e549ab59b23108e8025e5c` |
| [Microsoft Edge](../output/transparency-engine-0.7.1-edge.zip) | 46 | `f7edb102a79c5b4f50f64e229292125be0499ea0ea7748587affa0e2d6c3b7ab` |

## Limits and changes users may notice

Firefox can end an unused **Allow once** early when its background suspends or website access changes. This prevents a spent grant from coming back. Previously opened previews, explicit history saves and downloaded files can outlive Clear. An unsupported hostname remains visible with a warning. The extension cannot prove who received a request or whether the browser exposed every event.

These unsigned builds were tested with synthetic data and temporary Linux profiles. The runners opened the shield as an extension tab. Storage outages and permission transitions were simulated. Windows, minimum supported versions, physical toolbar clicks, screen readers, signed-store installations, upgrades and real-site compatibility still need separate testing. The fixes apply to 0.7.1 and do not update older installations.
