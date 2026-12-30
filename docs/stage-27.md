# Transparency Engine 1.0.0 · Browser release

This release combines Stages 23–27 for desktop Firefox, Chrome and Microsoft Edge. The three ZIPs below are unsigned source builds. Browser stores sign and distribute their own copies after review.

| Browser | Minimum desktop version | SHA-256 of the unsigned build |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-1.0.0-firefox.zip) | 140 | `dc65e9481dc1bdfdb7a593ec89637f2a461d3d5cc302830eb7ce57c8e9497b31` |
| [Chrome](../output/transparency-engine-1.0.0-chrome.zip) | 145 | `8a9fd1ac592557d44243407a291a07c6d30d61f180a6b786d93399d7c2891712` |
| [Microsoft Edge](../output/transparency-engine-1.0.0-edge.zip) | 145 | `cda8f6a720a2ee98f36337da896d8ad9c8d8f01e92b6bc906cc88e751b09c729` |

## Store submissions

At the time of the desktop checks, [Mozilla](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/) had published 1.0.0. Microsoft had accepted 1.0.0 for certification and the [Edge listing](https://microsoftedge.microsoft.com/addons/detail/pdkjjgilfojoknglgicjlnagaomjhngi) still offered 0.16.0. The Chrome package was ready for submission. The Windows jobs below used the unsigned builds.

## What's changed since 0.22.0

- [Stage 23](stage-23.md) adds search by possible company, request filters and keyboard navigation within the map.
- [Stage 24](stage-24.md) adds optional device and layout checks in Trace. They start off and omit the readings, arguments, elements and script hosts.
- [Stage 25](stage-25.md) explains which company references match and what to check for each type of request.
- [Stage 26](stage-26.md) withdraws stale details and rechecks the reviewed page before clearing. Trace stop requests are scoped to a document. An open map can receive refresh signals if session writes fail.
- Stage 27 packages all three browsers and includes [reviewer instructions](store/reviewer-guide.md), [privacy disclosures](privacy.md) and reproducible Windows checks.

## Verification

Run the [package commands](store/reviewer-guide.md#reproduce-the-package) from the repository root. Keep the three 0.22.0 reference archives in `output/`. The candidate check compares every packaged file with source, checks the previous inventory and requires identical manifests apart from the version.

```sh
python3 -B tests/candidate.py
node --test --test-concurrency=2 tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage21.py --browser all
python3 -B tests/stage22.py --browser all
python3 -B tests/stage22.py --browser all --toolbar
python3 -B tests/firefox.py --addon output/transparency-engine-1.0.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
```

Use the [desktop setup](chrome.md#build-and-test). The Stage 21 driver now opens a real Trace, checks the opt-ins and confirms restoration. The Stage 22 driver exercises the filters and keyboard controls, redirect links, navigation during Full details, and block and undo against an independent local receiver. The [Windows workflow](https://github.com/DJW1080/Transparency-Engine/blob/v1.0.0/.github/workflows/stage-27-windows.yml) adds minimum versions, Firefox 153 and a separate Edge 159 job to the current browsers.

Automation cannot establish how well people understand the evidence. A screen reader session, a user comprehension study and mobile testing remain separate from desktop automation. There is no device-wide traffic monitor or remote database. The map cannot establish onward sharing or identify the recipient of every request.

## Local desktop results

The three 1.0.0 ZIPs above passed the package and permission checks. All 535 JavaScript tests and 55 Python tests passed. Firefox lint reported zero errors, warnings and notices.

| Linux desktop browser | Native toolbar and expanded map | Trace defaults, API reports and restoration | Protection cycles | Receiver counts per cycle, blocked / allowed / revoked |
| --- | --- | --- | ---: | --- |
| Firefox 162.0.2 | Passed | Passed | 100 | 0 / 1 / 0 |
| Chrome for Testing 159.0.8154.112 | Passed | Passed | 100 | 0 / 2 / 0 |
| Microsoft Edge 159.0.4402.72 | Passed | Passed | 100 | 0 / 2 / 0 |

The Firefox exception allows one request. The Chromium driver requests two images during the allowance. The map tests used 320, 600 and 1200 CSS pixels, including a 200% Firefox zoom check. Each installed map exercise observed eight arrivals across direct, redirected, blocked and restored requests. The example screenshots use a local fixture.

## Windows

The [first matrix](https://github.com/DJW1080/Transparency-Engine/actions/runs/52387259838) exposed a race in the restart test. After a worker restart the installed grant survives, but the control revision changes. Polling the worker can finish before its new page snapshot reaches the map. A confirmation opened against the old revision is withdrawn. The driver now waits for the restored grant and the completed image's exact row in the displayed timeline before choosing Clear. It still requires the worker to have zero rows and no installed grant after Clear, followed by a blocked request after a second restart.

The Firefox 153 action comparison also stopped during a control period. The first log did not identify the reason. The Firefox driver now reports the scenario, period and a fixed interruption category when available. The Edge 145 readiness check encountered 35 unusable or future timestamps in 60 samples before the last control period. The clock checks, request counts and criteria for a finding are unchanged.

The [second matrix](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555) used commit `f491801`. Only the test drivers, the public log filter, its tests and this document changed from the first matrix. All eight configurations passed across three attempts with the same three package digests. Five passed on the first attempt. The 404 protection cycles below count only the successful jobs.

| Windows desktop target | Successful job | Cycles |
| --- | --- | ---: |
| Firefox 140.0 | [Initial attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389993) | 1 |
| Firefox 153.0 | [Retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162053143334) | 1 |
| Firefox 162.0 | [Retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162053143660) | 100 |
| Chrome for Testing 145.0.7632.117 | [Initial attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389614) | 1 |
| Chrome for Testing 159.0.8154.112 | [Initial attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389874) | 100 |
| Microsoft Edge 145.0.3800.97 | [Second retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162057462314) | 1 |
| Microsoft Edge 159.0.4402.55, current | [Initial attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389839) | 100 |
| Microsoft Edge 159.0.4402.55, pinned | [Initial attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047390170) | 100 |

### Interrupted jobs

- [Firefox 162](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389883) stopped in saved comparison. Three local repetitions and a Windows rerun passed. [Firefox 153](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047389898) passed the timed actions and stopped at the browser click that starts a repeat test. The public diagnostics omit raw driver errors. The causes of these two failures remain unconfirmed.
- [Edge 145](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162047390086) passed the action, tab protection and live review checks. A separate observer worker timed out. On the [first retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52388685555/job/162053143886), the browser reported a request start 1 ms ahead of the unmodified receipt clock during a measured shop action. The result was inconclusive and the test failed as required. The cause of that clock difference is unresolved.
- The pinned Edge 159 test deliberately simulated a timing disagreement in pass 3. It checked that the finding was withdrawn and restarted with new test addresses. This injected fault is separate from the observed Edge 145 warning.

## Upgrading from the store baseline

A local upgrade check used fresh, disposable profiles, synthetic image traffic and one signed seven-day save. Strict mode, the signing key fingerprint and the previous verified receipt survived each update to 1.0.0. In each browser the 1.0.0 manifest also matches 0.16.0 after changing only its version.

- Firefox 162.0.2 installed [Mozilla’s signed 0.16.0](https://addons.mozilla.org/firefox/downloads/file/5447397/transparency_engine-0.16.0.xpi) and then [signed 1.0.0](https://addons.mozilla.org/firefox/downloads/file/5487800/transparency_engine-1.0.0.xpi) in the same test profile. The live map opened and a new receipt used the existing signing identity. The public XPI added five signature files and reformatted the manifest. Its parsed manifest and all 50 other packaged files matched the submitted candidate. The signed package also passed the native toolbar, expanded map, Trace and page summary exercises in clean profiles.
- Chrome for Testing 159.0.8154.112 and Microsoft Edge 159.0.4402.72 loaded the old and new unpacked builds from the same path on consecutive launches with the same profile. The extension ID stayed the same. The local image loaded under Standard before switching modes, and the receiver saw no image after restarting in Strict. These checks do not exercise the stores’ update delivery systems.
- A separate seven-host fixture passed in all three browsers. The second page, mixed-case search, empty results, reset, play, pause and return to live mode all retained the expected destinations and counts.

The [Firefox version history](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/versions/) lists 1.0.0 under MIT. The SHA-256 digest of the signed Firefox XPI downloaded during verification was `11fd4b95af54a4b32d83b02892167301332e5dfc3981bd12ac3b73eb64869f1b`. The Firefox manifest also declares Android 142+ support. This round covered desktop only.
