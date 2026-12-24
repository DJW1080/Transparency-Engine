# Stage 19 validation · 0.19.0

**24 December 2026 · Local desktop builds** · [Try the comparison](stage-19.md) · [Pilot exercises](stage-19-pilot.md)

The candidate source and ZIPs are in commit `a69cd927f02743709be9617f068fd7752eaae81d` on `codex/stage-19`. The later storage and keyboard checks change only test code. These unsigned packages have not been published. [Windows and participant checks](#outstanding-checks) are pending.

## What the browser showed

The [local test page](../tests/fixture.py) uses two hostnames for the same computer and a fresh fictional address for each exercise. The [review driver](../tests/stage19-review.js) checks both periods, then opens the original requests and redirect steps. The [Firefox](../tests/firefox.py) and [Chromium](../tests/chrome.mjs) drivers read the receiver counters separately and check the change immediately around each action.

| Exercise | Before at `127.0.0.1` | After at `127.0.0.1` | New arrivals confirmed by the receiver |
| --- | --- | --- | --- |
| Keep, mark, Replace | 1 address match | 1 SHA-256 match | One address, one hash |
| Mark, Keep, Remove | 0 requests | 1 address match and 1 checked without a match | One address, one unmarked |
| Keep, mark, Replace with hash checking off | 1 address match | 1 checked without an exact address match | One address, one hash |

In the first exercise `localhost` matched the address once on each side. Rows 1 and 2 formed the first redirect chain. Rows 3 and 4 formed the second. Each chain had HTTP 307 followed by HTTP 200. In 0.18.0, the equal totals hid the change at the second host. In the second exercise the earlier match remained reachable alongside the later negative, including with a timeline filter applied.

The third exercise demonstrates the limit of a negative result. The receiver saw the hash while Trace checked only the address. **Only the controlled receiver establishes delivery here.** The browser cannot show who calculated a hash, what caused a request, which field supplied a value or what a server kept. Paths can differ within a group.

## Installed Linux runs

The runs used fresh disposable profiles on Linux Mint 22.3. Firefox loaded the temporary ZIP. Chrome for Testing and Edge used their corresponding unpacked builds. Each browser version contributes one complete run on the final package bytes. Earlier builds, interrupted sessions, focused reviews, repeated checks and synthetic examples contribute no extra cycles or arrivals.

| Browser | Version | Full suite | Protection cycles |
| --- | --- | --- | ---: |
| Firefox | 140.0 | Passed first attempt with limited document identity | 1 |
| Firefox | 153.0 | Passed first attempt | 1 |
| Firefox | 162.0.2 | Passed first attempt | 100 |
| Chrome for Testing | 145.0.7632.117 | Passed first attempt | 1 |
| Chrome for Testing | 151.0.7922.34 | Passed after interrupted supervision | 1 |
| Chrome for Testing | 159.0.8154.112 | Passed first attempt | 100 |
| Microsoft Edge | 145.0.3800.97 | Passed first attempt | 1 |
| Microsoft Edge | 159.0.4402.55 | Passed after interrupted supervision | 1 |
| Microsoft Edge | 159.0.4402.72 | Passed first attempt | 100 |

**All nine versions passed the full suite.** The successful runs covered 306 protection cycles. Each run required exactly three marked, one unmarked and two hashed arrivals for Stage 19. That gives **27 marked, 9 unmarked and 18 hashed arrivals** across the nine runs. The separate Stage 18 exercise required another 27 hash arrivals.

The full suites also checked 24 live observations and 21 receiver checks for the quick test, then 25 passes and 24 receiver checks for the controlled test per version. Firefox 140 lacked document identity. It showed a coverage warning and required Inconclusive for all eight quick and five controlled verdicts. No other build reported that limitation.

The [independent observer](../tests/flow_probe.py) completed 72 cases and 63 receiver checks across the three current browsers. Chrome and Edge also passed cached Back and Forward restoration. Both Edge 159 builds withdrew the result for an injected future timestamp and passed the fresh five-pass hash exercise.

Each version also passed a separate focused review and saved comparison keyboard run. The [verifier](../tools/windows.py) checked browser and extension identity across the saved and live runs and the ordered Stage 16 through 19 full results. Focused reviews did not print the full Stage 19 milestone. The corrected keyboard check passed on all six Chromium builds.

The installed tests exercised 320 CSS pixels, 200% zoom, filter preservation, keyboard return, row ordering and erasure. Chromium also exercised forced colours, print emulation and a worker restart. Firefox checked the print rule. The tests screened page content and attributes, diagnostics, local and session storage, signed receipts, saved history, exports and imported views for private test evidence. The generated address input was the only intended on-screen exception. A separate synthetic exercise covered 21 requests and a redirect across the mark without sending them to the receiver.

The three current versions passed the separate Stage 11 block and undo exercise, Stage 12 action comparison and Stage 14 discovery checks. Both additional Edge versions passed Stage 12. On all three Edge builds the injected timing error withdrew the findings and a fresh comparison passed. The 45 local checks include the full suite, focused review and saved comparison on all nine versions, plus 18 additional regression and observer runs.

## Findings and corrections

- The existing 0.18.0 code passed 401 JavaScript and 40 Python tests. All three archived builds failed the new focused exercise at the missing period controls. Isolated development builds passed it. The archived ZIPs are unchanged.
- [Projection tests](../tests/stage19-comparison.test.mjs) cover repeated values, both forms on one request, independent email checks, missing and disabled checks, inconsistent references, unrecognised hosts, ties and late arrivals. [Controller tests](../tests/stage17-review.test.mjs) cover the last entry on page two, a redirect crossing the mark, loss at 201 rows, reset, erasure, stale controls and retained keyboard focus.
- Narrow-screen checks exposed a wrapped destination heading. Review also found a stale explanation after an HTTP 204 and a possible error when the watch expired during a click. The corrected view updates response text in place and checks for erasure before drawing. Tests reproduced both issues before the fixes. Earlier builds and three stopped full runs were excluded after rebuilding.
- The installed storage audit now rejects comparison boundaries and durations in both local and session storage. The audit previously missed those four fields in an artificial storage record. No production write of those fields was found. The stronger focused audit passed on all nine versions. An interrupted extra Edge 145 check was repeated in a new profile.
- Chrome 151 and pinned Edge 159 printed the final live milestone after their original supervising process ended. The supervisor had no exit status for those two runs. Both were repeated in full to obtain verified process results.
- The first saved comparison keyboard run on Chrome 159 with the final ZIP failed when the button still read collapsed after Enter. Closing the preceding evidence panel validates saved data asynchronously and restores focus. The Chromium driver now waits for the panel to close and the original button to regain focus before pressing Enter once on the comparison. The immediate expansion assertion remains. The separate keyboard test passed on the next attempt with identical package bytes. The original log could not establish which control received Enter.
- The [Edge eviction exercise](../tests/stage12.mjs) now checks 200 retained rows with zero, one and ten discarded. Each response must finish successfully. It checks removal of findings separately from the first timing warning. A new regression test preserves rejection of a start timestamp 1 ms in the future. The cause of the [earlier Edge 145 failure](stage-18-validation.md#edge-retries) remains unknown.

## Package verification

**439 JavaScript tests and 42 Python tests passed**, including 29 Windows verification tests. Firefox lint reported zero errors, warnings or notices. The final local test revision was `40e3f29183cb1ae8d9303a1f73cb53444603df7f`.

[Candidate verification](../tests/candidate.py) checks every source file and the [0.18.0 reference hashes](stage-18-validation.md#package-verification). It rejects missing, incomplete, extra, altered and previous archives. Two local builds produced identical bytes for each browser. Only the version changed in the manifests. Each ZIP keeps its MIT licence. There are no new permissions, capture sources, dependencies, blocking rules or receipt fields.

| Browser | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.19.0-firefox.zip) | 48 | `f630771be6886c532efc262be934e9cc12a750d1e0fca9199c89de1fad3dee5f` |
| [Chrome](../output/transparency-engine-0.19.0-chrome.zip) | 55 | `7258cfc315c63360292ffc2a13b33491d8d3bc14cc1d9e9009347c8b6470f671` |
| [Edge](../output/transparency-engine-0.19.0-edge.zip) | 55 | `6bcecc43b5318173cdc7c917b0e86a1c2351cffaf87341053fb3ab3dc9b28ecc` |

## Reproduction

Use the [desktop setup](chrome.md#build-and-test) and keep the three 0.18.0 ZIPs. The development runs used Node 24.24.0, Python 3.12.3, Playwright 1.62.1 and web-ext 10.10.0. Set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the intended executables. Repeat the three package commands to compare hashes.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
sha256sum output/transparency-engine-0.19.0-*.zip
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.19.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.19.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

Run the matching full driver with `--rounds 1` for each additional compatibility build. The Python drivers also accept individual browser selectors. The observer uses `chromium` for Chrome. Only a successful full suite emits the Stage 19 milestone.

Run the focused review and saved keyboard checks on every compatibility build. Repeat Stage 12 on both additional Edge versions and the digest recovery check on pinned Edge 159. Check for the ordered Stage 16, 17, 18 and 19 results in each full run with the same browser version as the saved keyboard run.

## Outstanding checks

The [Windows Server 2025 workflow](../.github/workflows/stage-19-windows.yml) is prepared for eight configurations. No hosted Stage 19 results are available. The Edge reliability goal requires two consecutive independent matrices to pass on their first attempts with the same ZIPs. Retrying failed jobs cannot establish that result.

The [physical Windows 11 accessibility checks and Australian comprehension pilot](stage-19-pilot.md#desktop-and-comprehension-checks) remain open. The automated checks do not establish screen reader behaviour or whether participants can interpret the comparison unaided.
