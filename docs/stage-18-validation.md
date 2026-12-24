# Stage 18 validation

24 December 2026 · 0.18.0 desktop candidate · [Walkthrough](stage-18.md) · [Pilot](stage-18-pilot.md) · [Plan](superpowers/plans/2026-12-24-stage-18-watch-destinations.md)

## What the results show

The [local page](../tests/fixture.py) sends an image request containing a fictional address to localhost. A redirect points to a second receiver on the same computer. The installed extension sees the browser’s request events. The test driver checks the receiver’s independent counts outside the watched page. These are separate sources of evidence.

| Case | First step, 307 | Second step, 200 | Independent result |
| --- | --- | --- | --- |
| Keep | Address | Address | Same address arrived |
| Remove | Address | No match | No query arrived |
| Replace | Address | SHA-256 | Expected hash arrived |
| Replace with hash checking off | Address | No exact address match | Expected hash arrived |
| Clear after Keep, then replace the old address | No match | No match | Previous hash arrived |

Each successful full run required exactly three new hash arrivals. An unrelated counter request produced zero matches even when the page reported an email field read. The [receiver tests](../tests/test_stage18_fixture.py) also required the correct address format, host, port, request method and one-use expectation, rejected a replay and verified expiry. Only the controlled receiver establishes what arrived in these examples. Trace cannot show who computed the hash, where the input came from or what a service kept.

In a separate [synthetic exercise](../tests/stage18-review.js) the first request arrived 500 ms after a read and the second 5,500 ms after it. The nearby view contained one request. The destination review showed both with different results. One request with multiple copies of both forms counted once. Skipped and unchecked requests remained distinct from a checked negative. The [screenshots](stage-18.md#read-the-review) use fictional events in the packaged view. The synthetic inputs and timestamps do not ship with the extension.

## Installed Linux runs

Each run used a disposable profile on Linux Mint 22.3. Firefox loaded the temporary ZIP. Chrome for Testing and Edge used their own unpacked builds. The candidate hashes from the isolated source copy matched those rebuilt in the working directory. The table counts protection cycles only once per successful full run. Focused reviews, timing probes, failed attempts and earlier builds are excluded.

| Browser | Version | Full suite | Cycles |
| --- | --- | --- | ---: |
| Firefox | 140.0 | Passed first attempt with the document identity warning | 1 |
| Firefox | 153.0 | Passed first attempt | 1 |
| Firefox | 162.0.2 | Passed second attempt after a test correction | 100 |
| Chrome for Testing | 145.0.7632.117 | Passed first attempt | 1 |
| Chrome for Testing | 151.0.7922.34 | Passed first attempt | 1 |
| Chrome for Testing | 159.0.8154.112 | Passed first attempt | 100 |
| Microsoft Edge | 145.0.3800.97 | Passed first attempt | 1 |
| Microsoft Edge | 159.0.4402.55 | Passed first attempt | 1 |
| Microsoft Edge | 159.0.4402.72 | Passed first attempt | 100 |

**All nine builds passed the full suite.** Eight passed on the first attempt. Together the successful runs covered **306 protection cycles and 27 hash arrivals**. All nine also passed a separate focused review and the saved comparison keyboard exercise. The installed version and ordered Stage 16, 17 and 18 results were checked together against each build’s saved comparison run. No focused run emitted either full review milestone.

The current browsers passed the separate Stage 11, 12, 13, 14, 15 and 16 exercises. Their [independent observer](../tests/flow_probe.py) ran **72 cases and 63 receiver checks**, separate from the hash arrivals. Chrome and Edge passed the cached Back and Forward restoration exercise. Both Edge 159 builds reported the injected future timestamp on the third pass, withheld a finding, observed five consecutive clean probes and passed the fresh five-pass hash test. No tolerance was added to the timing rules.

The controller tests also verify that the two repeat modes and the action comparison exclude the ordinary destination review and address checks.

The installed reviews check the 320 CSS pixel layout, 200% zoom, keyboard focus, filter preservation, original row links, redirect order, refresh, eviction and erasure. The Chromium drivers also exercise forced colours, print emulation and a worker restart. Firefox checks the print rule. The drivers look for the generated values in storage, rendered content and attributes, exports, signed receipts, standalone and imported views and diagnostics. The address input is the only intended on-screen exception. They also check Trace resource entries for website calls.

## Findings and corrections

- The 0.17.0 baseline passed 362 JavaScript and 29 Python tests. Initial development failures exposed missing timing reasons, missing whole-watch and marker behaviour, a missing fixture route, an old package version and missing verifier checks. A temporary source copy omitted the rule source document. Including the tracked file restored the isolated build.
- Firefox clamped the requested narrow window. Its driver now measures 320 CSS pixels using a 640-pixel content area at 200% zoom. The history test opens the comparison by its accessible name, checks readiness and follows the selected row back to the same control.
- An early installed exercise used a stale test helper and then assumed row numbers restarted after Clear. The driver now checks the actual last row. Firefox and Edge also showed how reusing an image URL could produce a page success message without the required third arrival. The test now runs Keep before Clear and sends the old address through Replace for the first time. The receiver count remains mandatory. A separate replay on Chrome 159.0.8154.112 and Edge 159.0.4402.72 produced two image loads but only one new arrival in each browser. The page now describes the image load and links to the counters. A simulated image load without network access also verifies that the page makes no delivery claim.
- Review reproduced an expired address becoming visible when a digest and a queued render completed between clock ticks. Tests now cover both completion orders and erasure across a replacement after a disconnect, navigation, tab closure or permission loss. The timeline test double now moves existing rows during filtering as the browser does.
- On the first full Firefox 162 attempt, the earlier tab protection check requested an allowance with insufficient evidence. A simulated pending request reproduced this error. The test now waits for a blocked GET with a confirmed cancellation in the second tab. The original log cannot establish the exact cause. The isolated test and full rerun passed with unchanged ZIP bytes and no protection changes.
- A separate Edge Stage 12 process ended with signal 15 before a result. The subsequent complete regression run passed on all three current browsers. The interrupted run contributes no results.
- The installed drivers now screen diagnostic output for a generated address prefix or a 64-character hexadecimal value even before the actual pair is available. The focused review was repeated across all nine builds after this diagnostic change. The [Windows verifier](../tools/windows.py) rejects focused, incomplete, mixed, out-of-order or duplicated live milestones.

## Package verification

**401 JavaScript tests and 40 Python tests passed**, including 27 Windows verifier tests. Firefox lint reported zero errors, warnings or notices. Two builds per browser were byte-identical. The [candidate check](../tests/candidate.py) pins the three [0.17.0 reference checksums](stage-17-validation.md#package-verification), checks the inventories and rejects missing, extra, modified or previous packages. All manifest fields except version are unchanged. The packages retain their MIT licence and existing receipt format.

| Browser | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.18.0-firefox.zip) | 48 | `9acbbd52c324387839f51a7245f086147a95cd1bd4f419d5acd737240220edda` |
| [Chrome](../output/transparency-engine-0.18.0-chrome.zip) | 55 | `b9e407a804daa5e17d7870ca5ae0d239b8aa7f57e11a5e01be10cde8e5c33ced` |
| [Edge](../output/transparency-engine-0.18.0-edge.zip) | 55 | `f5b8bdfdd80ad8ce319ec8fc6d459c4792dd72a5e9c60379c74d895025c83f0b` |

## Reproduction

Use the [desktop setup](chrome.md#build-and-test) and keep the three 0.17.0 ZIPs. The development runs used Node 24.24.0, Python 3.12.3, Playwright 1.62.1 and web-ext 10.10.0. Set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the intended executables. Repeat the three package commands to compare hashes.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
sha256sum output/transparency-engine-0.18.0-*.zip
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.18.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.18.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

Run the matching full driver with `--rounds 1` for each additional compatibility build. The Python drivers also accept individual browser selectors. The observer uses `chromium` for Chrome. Only a successful full suite emits the Stage 18 milestone.

## Windows verification

The [Windows Server 2025 workflow](../.github/workflows/stage-18-windows.yml) is prepared for eight configurations on `codex/stage-18`. No hosted Stage 18 results are claimed. The targets for one successful matrix are 404 protection cycles, 192 observer cases, 168 receiver checks and 24 separate hash arrivals. Report initial failures and every retry. The current Edge job and the pinned Edge job must pass separately.

The [earlier Edge timing and keyboard failures](stage-17-validation.md#edge-timing-and-retries) remain open until two consecutive Windows matrices pass on their first attempts using identical candidate bytes. [Physical Windows 11 accessibility and participant exercises](stage-18-pilot.md) are also pending. Automated tests cannot verify screen-reader announcements, real toolbar use or participant understanding.
