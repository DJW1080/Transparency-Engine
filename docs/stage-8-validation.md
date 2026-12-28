# Stage 8 validation · 0.8.0

**17 December 2026 · Desktop test candidate · Hold for store submission**

All seven [Windows jobs](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169) passed, including one retry after a timeout. The three current browsers on each platform completed 600 automated protection cycles in total. The [manual desktop checks](stage-8-manual-checks.md), independent review and [Australian pilot](stage-8-pilot.md) are still pending.

The [candidate source](https://github.com/DJW1080/Transparency-Engine/commit/cdcd384965dcaae0e0097061575d33442e79ff7e) on the public test branch includes the fixes below. The latest [published release](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1) remains unchanged. The three ZIPs are unsigned. A signed activity receipt and a store-signed extension are different things.

**Firefox version limit** · Firefox 140–152 can show the observed rows, but document identity is missing. All comparison results must stay **Inconclusive**. Use 153+ for a full verdict. Mozilla [added document IDs in Firefox 153](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/153). A frame ID alone cannot establish that the document remained the same. See [Mozilla’s explanation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId).

## Package verification

| Target | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.8.0-firefox.zip) | 41 | `63d8ab974bf4c291314e11578c960df886efc487c8d5c7fdb318f34588dada14` |
| [Chrome](../output/transparency-engine-0.8.0-chrome.zip) | 48 | `c7bce802776c38686a95d752996098ad5ad9a592450fe4d6eb3bf7ac3fd1b11b` |
| [Microsoft Edge](../output/transparency-engine-0.8.0-edge.zip) | 48 | `4a1d0ac2616ee4c54e66d4533f716c811fd0ff162f3add55e1b78512e905d380` |

Two fresh builds from a clean export of [the tested branch](https://github.com/DJW1080/Transparency-Engine/commit/3afe11af90881285cb6b920a2ff6564e27fca860) agreed byte for byte with the candidate ZIPs. [Inventory checks](../tests/candidate.py) rejected missing, modified and extra files. Each archive matched the target's source and generated assets. Only the version changed in each manifest compared with 0.7.1. The new files are `repeat-test.js` and the [MIT licence](../LICENSE) with Copyright (c) 2026 DJW1080. The licence text in each ZIP matches the root file. No other member changed during the licence rebuild. The loopback fixture and the independent POST observer are excluded.

## Results by browser

The local test runner used Linux Mint 22.3, disposable desktop profiles, the Firefox ZIP and the generated unpacked Chrome and Edge trees. The additional Linux Chrome 145 check used the same version number as the Windows minimum and included cached restoration and the separate Flow Lab probe. The [Windows Actions run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169) used one disposable Windows Server 2025 VM per job. These are automated tests of the extension's popup document as a tab. Physical shield clicks, a Windows 11 desktop and store installation require separate checks.

| System | Browser | Protection cycles | Three-pass test | Signed evidence | Navigation and recovery |
| --- | --- | ---: | --- | --- | --- |
| Linux | Firefox 162.0.1 | 100 | 24/24 | Pass | Pass |
| Linux | Chrome for Testing 151.0.7922.34 | 100 | 24/24 | Pass | Pass |
| Linux | Edge 159.0.4402.55 | 100 | 24/24 | Pass | Pass |
| Linux | Firefox 153.0 | 1 | 24/24 | Pass | Pass |
| Linux | Firefox 140.0 | 1 | Limited, 8/8 inconclusive | Pass | Pass |
| Linux | Chrome for Testing 145.0.7632.117 | 1 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Firefox 161.0.1](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528856122) | 100 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Chrome for Testing 159.0.8154.107](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855807) | 100 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Edge 158.0.4370.61](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855318) | 100 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Firefox 153.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855681) | 1 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Firefox 140.0](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855764) | 1 | Limited, 8/8 inconclusive | Pass | Pass |
| Windows Server 2025 | [Chrome for Testing 145.0.7632.117](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153557287154) | 1 | 24/24 | Pass | Pass |
| Windows Server 2025 | [Edge 145.0.3800.97](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855084) | 1 | 24/24 | Pass | Pass |

**Protection.** The three current targets on each system completed 600 cycles in total. Additional checks on specific versions are counted separately. In each cycle the independent image server saw zero blocked requests, one allowed request in Firefox or two during the tab exception in Chrome and Edge, then zero after use or revocation. The tests also cover returning after HTTP 204, Back and Forward, Clear and tab blocks. Chromium tests include service-worker shutdown, browser restart and a separate cached restoration run. Firefox tests include a saved site rule and removal. See the [Firefox driver](../tests/firefox.py) and [Chromium driver](../tests/chrome.mjs).

**Repeat a test.** On each platform the three current browsers ran eight examples with three passes each. That gave 72 pass observations, 63 checked receiver responses and 24 scenario verdicts per platform. The six current browser and system combinations agreed on every example.

| Controlled action | Result for the group | Local receiver |
| --- | --- | --- |
| Address in a query | Address followed the changes | A, B, A |
| SHA-256 in a query | SHA-256 followed the changes | Hash of A, hash of B, hash of A |
| Independent A without reading the test field | Same value each time | A, A, A |
| Read the field but send the first copy | Same value each time | A, A, A |
| Read only | No request observed | No send |
| Counter | Inconclusive | Counter three times |
| Address in POST body | Inconclusive | A, B, A |
| Base64 query value | Inconclusive | Encoded A, B, A |

No fixed or unsupported example produced a positive change verdict. After a positive result, another 200 requests displaced the original rows and withdrew the conclusion. Stop, Clear and navigation erased the live values. The drivers checked ordinary metadata, extension storage, history, signed snapshots and print views for test data. The [independent Flow Lab probe](../tests/flow_probe.py) passed a separate 72 cases and 63 receiver checks per platform on the current targets. Only the extra laboratory observer could inspect POST bodies. These results describe controlled trials. A real-world URL match cannot confirm delivery or later access.

**Inspect and older receipts.** Conflicting search, company, status and outcome filters were cleared on a keyboard jump. Original numbering counted a preceding canvas batch. The preview, printed timeline, history and imported JSON agreed. Invalid signatures cleared earlier findings. As an extra offline check, each 0.7.1 ZIP generated a synthetic download in a separate local profile. All three 0.8.0 builds accepted it offline, showed three requests across two hosts and rejected changes to the host or signature. The verification tool checked each original against its fingerprint.

**Realistic breakage, synthetic pages.** On Linux, each browser completed simulated sign-in, checkout, video playback and draft saving and reopening under Standard. Strict interrupted the cross-host steps. Switching back to Standard restored all four tasks and the draft survived. The loopback receiver saw 5 / 0 / 5 cross-host arrivals per browser, with 1 / 1 / 1 for the same-host control. The [recovery exercise](stage-8-manual-checks.md#set-up) uses dummy inputs and a one-second video. It runs on loopback and stays outside the extension packages. They do not measure compatibility with live sites.

## Review and retest

- **170 Node tests passed** with no failures or skips. Mozilla web-ext lint reported zero errors, warnings or notices.
- Review reproduced delayed request starts being assigned to a later pass. The live log now checks the browser's start time against each pass window. Boundary uncertainty or delayed conflicting evidence withdraws the claim. Direct printing of Trace hides the live content. Simulated permission removal erased the result. A real permission prompt and manual revocation remain pending.
- The [initial Windows run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49821795150) timed out saving a test alias in Firefox and Edge 145. A delayed local database read could swallow an early Save. The form now waits for storage before enabling controls. A separate fix keeps the Clear operation and warns if a known live watch did not acknowledge Stop. Both have [regression tests](../tests/stage8-controls.test.mjs). The [second run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49822701413) confirmed the alias fix on affected versions and exposed the Firefox 140 document limitation. Superseded jobs are excluded from the table. The current driver requires an explicit identity warning and eight inconclusive results on Firefox 140. It still checks all 24 observations and 21 receiver responses. Current Firefox and Firefox 153 must pass the full classification checks.
- A delayed canvas batch could appear after the image that the Firefox test driver was checking. The driver now verifies the new image's ID, type, destination and terminal outcome. The extension packages did not change for this test correction.
- In the [pre-licence run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49823696235), the Firefox 140 driver once saw a nonempty input immediately after requesting Stop. On Linux 140 all 30 isolated Clear and Stop repetitions erased immediately. A [later run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49826122242) also timed out waiting for the panel to close. These failures did not establish whether the button received the click. The current driver positions the button in view and checks the pointer target. It requires a trusted click, checks the hidden panel and empty fields during that same event and checks again afterwards. Eight additional isolated Firefox 140 Linux tests passed.
- In an [earlier Windows run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49824729497), Edge saw an unexpected link count while older observations were being discarded. The table stays at 200 rows as the evidence disappears. The driver now waits for each of the first three discards, even when another warning precedes the count, and requires exactly two, one and zero remaining links.
- Some earlier Windows Chrome 145 and Edge 145 tests saw fewer than three links. The original logs did not identify a cause. The driver checks that the pass started, each response arrived and the three links point to the exact row IDs. For an explicit timing warning it requires an **Inconclusive** verdict and checks for leaked values. It records that trial separately, clears the rows and requires a complete new trial with a fresh pair. A second timing warning on that example fails the job. No assertion failure triggers a retry. The changes to the drivers and local exercises left all ZIPs unchanged.
- In a separate Linux experiment, a test script moved the Trace clock back five seconds for one request. Both Chromium targets withheld the positive conclusion. After Clear, row numbers continued from the previous trial. The eviction check was corrected to use the observed row numbers. Both browsers then passed the forced timing gap, a fresh three-pass comparison and all remaining examples. The forced gap is excluded from the normal counts. Publishing that change superseded an [intermediate run](https://github.com/DJW1080/Transparency-Engine/actions/runs/49827060786) while Chrome 145 was still in progress.
- On the final test commit the [first Windows Chrome 145 job](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153528855627) reached its 35-minute timeout in the packaged-browser command. The installer checksum and package checks had passed. Output from the command is buffered, so the exact operation remains unknown. Chrome for Testing 145.0.7632.117 passed the Linux driver, restoration check and independent receiver checks. The [isolated retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/49828198169/job/153557287154) passed on the same commit. The timeout remains unexplained.
- Keyboard jumps and native 200% zoom ran in all three local browsers. Narrow reflow and forced-colour emulation ran on the two Chromium targets. A separate axe-core run checked live and completed tests, Inspect and the printable receipt at 320 and 1,280 pixels on both Chromium targets. No WCAG 2.0/2.1 A or AA violations were reported by that automated scan, and the page widths fit. Automated checks cannot establish spoken usability.
- A separate code review checked permissions, on-device storage, signing, packaged resources, network paths and data separation. The [notice](privacy.md) now describes pending navigation memory and canvas events observable by the page. No unresolved high-impact finding was identified in this internal review. External privacy and security review remains pending.

## What still requires access or people

| Check | Status | Completion evidence |
| --- | --- | --- |
| [Windows 11 current and minimum versions](stage-8-manual-checks.md) | Pending | Actual toolbar, permission grant, removal and recovery, mode changes and controlled workflows. Verify the signed numbers against the observed rows. |
| Accessibility with users | Pending | Keyboard-only essential paths, visible focus, 200% zoom, narrow viewport, high contrast, NVDA and Narrator with spoken rule scope and recovery. |
| Independent review | Pending | External review of permissions, local data lifecycle, signing, policy and store disclosures. Resolve critical or high-impact findings before recruiting. |
| [Australian pilot](stage-8-pilot.md) | Pending | Both example orders rehearsed internally. No participants enrolled. Run 5–8 consented sessions and retest misleading wording. Keep the later 9-of-10 confirmation goal separate. |
| [Firefox Add-ons](store/firefox.md) | Hold | The existing listed 0.1.0 item showed **Awaiting Review**. Recheck that record and its notices before any update. |
| [Chrome Web Store](store/chrome.md) and [Edge Add-ons](store/edge.md) | Hold | Both publisher dashboards required sign-in. Confirm ownership and listing details, public links and reviewer walkthroughs. |
| Distribution | Pending | Separate authorisation for store submission. Retest install, update, settings, old receipts, expiry, uninstall and recovery with the actual signed versions. |

## Reproduce the checks

Use [the build prerequisites](chrome.md#build-and-test), Node 22+, Python 3.9+, Firefox, Chrome for Testing, Edge and web-ext. Use disposable profiles on a trusted test machine. Exact Linux binaries can be selected through `FIREFOX`, `CHROMIUM` and `MSEDGE`. [Windows automation](https://github.com/DJW1080/Transparency-Engine/blob/cd761dcaf27527679a5e5f10015c3f14954f5535/.github/workflows/stage-8-windows.yml) is restricted to the test branch and hosted runners. It uses the runner browsers and [Chrome for Testing](https://developer.chrome.com/blog/chrome-for-testing) for the current jobs. Historical downloads have pinned checksums. Only the disposable Edge 145 job uses [Microsoft's MSI rollback option](https://learn.microsoft.com/en-us/deployedge/edge-learnmore-rollback). Do not run that installer on a personal device.

```sh
node --test tests/*.test.mjs
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
python3 -B tests/firefox.py --addon output/transparency-engine-0.8.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
python3 -B tests/flow_probe.py --browser all
```

Add `--repeat` to a desktop driver for only the new three-pass cases. The [manual exercise](tracing.md#repeat-a-test-with-two-fictional-addresses) shows the receiver's answer separately.
