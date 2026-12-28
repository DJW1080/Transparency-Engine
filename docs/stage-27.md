# Transparency Engine 1.0.0 · Browser release

This release combines Stages 23–27 for desktop Firefox, Chrome and Microsoft Edge. The three ZIPs below are unsigned source builds. Browser stores sign and distribute their own copies after review.

| Browser | Minimum desktop version | SHA-256 of the unsigned build |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-1.0.0-firefox.zip) | 140 | `dc65e9481dc1bdfdb7a593ec89637f2a461d3d5cc302830eb7ce57c8e9497b31` |
| [Chrome](../output/transparency-engine-1.0.0-chrome.zip) | 145 | `8a9fd1ac592557d44243407a291a07c6d30d61f180a6b786d93399d7c2891712` |
| [Microsoft Edge](../output/transparency-engine-1.0.0-edge.zip) | 145 | `cda8f6a720a2ee98f36337da896d8ad9c8d8f01e92b6bc906cc88e751b09c729` |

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

Use the [desktop setup](chrome.md#build-and-test). The Stage 21 driver now opens a real Trace, checks the opt-ins and confirms restoration. The Stage 22 driver exercises the filters and keyboard controls, redirect links, navigation during Full details, and block and undo against an independent local receiver. The [Windows workflow](../.github/workflows/stage-27-windows.yml) adds minimum versions, Firefox 153 and a separate Edge 159 job to the current browsers.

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
