# Stage 21 validation · 0.21.0

**28 December 2026** · [Try the summary](stage-21.md) · [Participant tasks](stage-21-pilot.md) · [Timing investigation](stage-21-timing.md)

## Installed page summary

The [shared keyboard exercise](../tests/stage21-review.js) passed on nine desktop builds on Linux. [Firefox](../tests/stage21.py) temporarily loaded the ZIP. [Chrome for Testing and Microsoft Edge](../tests/stage21.mjs) loaded fresh extractions of their own ZIPs. Each used a disposable profile, the installed popup in a tab and a local test server. The screenshots show a Chrome for Testing popup page at 420 × 590. They are separate from the narrow checks.

| Browser | Versions passing the summary exercise | Version used for the full regression suite |
| --- | --- | --- |
| Firefox | 140.0, 153.0, 162.0.2 | 162.0.2 |
| Chrome for Testing | 145.0.7632.117, 151.0.7922.34, 159.0.8154.112 | 159.0.8154.112 |
| Microsoft Edge | 145.0.3800.97, 159.0.4402.55, 159.0.4402.72 | 159.0.4402.72 |

- Confirmed one page request, two image requests and one separate drawing report. Opened the older image and matched its original activity ID, method and host. Checked the drawing API and the limit on interpreting a page report.
- Added another request while reading the detail. The notice persisted on return and the original counts and rows stayed fixed. Reopened with 21 image requests and checked both pages of results against the shield. The independent server counted exactly 21 image arrivals.
- Used keyboard input at 320 CSS pixels, including 200% zoom on Firefox. Checked horizontal fit, focus restoration and hidden fixture data. Navigated to a new document on the same host, then closed the source tab. Checked that old activity did not reappear on Back or Escape.
- The [unit tests](../tests/stage21-summary.test.mjs) separately check exact company attribution, unknown subdomains, multiple calls in a report, every request outcome, incomplete coverage, duplicate IDs and the 200-entry boundary. No external company endpoint is needed for these tests.

## Regression results

The full suites passed on all three versions in the right-hand column, including 100 protection cycles each. The server saw zero, one and zero image requests across the Firefox phases. Chrome and Edge each produced zero, two and zero. Each browser also passed the independent tab block and undo exercise. Optional image arrivals were 1, 0, 1 while the unrelated stock check reached the receiver in all three periods.

Saved destination search, evidence, comparison and guided undo also passed on each current browser. The Windows log parsers accepted the matching Linux browser and extension versions across summary, saved, action and full runs. This verifies parsing only.

The action comparisons passed across all three. The Chrome and Edge drivers deliberately injected a clock error. Each reported `wall replaced` and `monotonic after-start`, withdrew both findings and then passed a fresh comparison. The [additional diagnostics](stage-21-timing.md) are confined to the test driver. They do not settle what occurred on Windows.

The local test processes for the initial Chrome and Edge full runs and the Edge action exercise were interrupted before completion. The results above count completed runs from fresh profiles only. Earlier Firefox results were superseded by runs on the narrower layout fix.

## Issues found during testing

The original 0.20.0 packages failed at the missing summary control. Early 0.21.0 builds lost the new-activity notice on Back and could leave obsolete evidence after a tab closed. Edge also briefly exposed the previous timeline when returning during a navigation. The test now observes the instant the shield becomes visible. The popup waits for fresh state before revealing it. Firefox 140 and 153 reserved six pixels for a scrollbar at 200% zoom. The standalone popup now respects the available content width. All affected checks passed after the fixes.

## Package verification

The 493 JavaScript and 49 Python tests passed. Firefox lint reported zero errors, warnings or notices. Two independent rebuilds of each package matched the candidate bytes. Compared with 0.20.0, only the manifest version and popup files changed inside the ZIPs. Permissions, background scripts, Trace, receipt formats and signing code are unchanged.

| Unsigned package | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.21.0-firefox.zip) | 48 | `60bccab7e4664c4ccd0577941c9aa5e1ac5a9273214d5fdb60892b75180c41d0` |
| [Chrome](../output/transparency-engine-0.21.0-chrome.zip) | 55 | `0f140917fb7f5c17e634f96169221ef8ec57b8d8468219d4f4bebe251dac3952` |
| [Edge](../output/transparency-engine-0.21.0-edge.zip) | 55 | `8276d517e30d58c1eeb5456a21b84adc44fbf16398aaf124c134838a8ec2983d` |

## Reproduction

Use [desktop setup](chrome.md#build-and-test) with the 0.20.0 reference ZIPs in `output/`. Set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the chosen binaries. The summary driver is separate from the older regression suites. Set the executable to each version above and use `--browser firefox`, `--browser chrome` or `--browser edge` for individual checks.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
sha256sum output/transparency-engine-0.21.0-*.zip
node --test --test-concurrency=2 tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage21.py --browser all --screenshots output/stage-21
python3 -B tests/stage11.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.21.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
```

## Outstanding checks

The [Windows workflow](../.github/workflows/stage-21-windows.yml) is prepared for eight configurations. The Windows runs, [usability pilot](stage-21-pilot.md) and physical Windows 11 screen-reader and native toolbar checks are pending. The [prior Windows Edge timing discrepancy](stage-20-validation.md#edge-timing-results) remains open. Keep the 1 ms rejection rule and require two independent consecutive Windows matrices to pass on the first attempt using identical ZIPs.
