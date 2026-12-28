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
