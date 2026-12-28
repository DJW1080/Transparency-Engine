# Stage 21 validation · 0.21.0

**28 December 2026** · [Try the summary](stage-21.md) · [Participant tasks](stage-21-pilot.md) · [Timing investigation](stage-21-timing.md)

The rebuilt 0.21.0 packages include [recovery from a clock disagreement](stage-21-timing.md). The installed page summary passed locally on Firefox 162.0.2, Chrome for Testing 159.0.8154.112 and Edge 159.0.4402.72. The broader Linux and Windows results below describe the earlier packages. Fresh Windows checks are pending.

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

## Linux regression results

The full suites passed on all three versions in the right-hand column, including 100 protection cycles each. The server saw zero, one and zero image requests across the Firefox phases. Chrome and Edge each produced zero, two and zero. Each browser also passed the independent tab block and undo exercise. Optional image arrivals were 1, 0, 1 while the unrelated stock check reached the receiver in all three periods.

Saved destination search, evidence, comparison and guided undo also passed on each current browser. The Windows log parsers accepted the matching Linux browser and extension versions across summary, saved, action and full runs. This verifies parsing only.

The action comparisons passed across all three. The Chrome and Edge drivers deliberately injected a clock error. Each reported `wall replaced` and `monotonic after-start`, withdrew both findings and then passed a fresh comparison. The [additional diagnostics](stage-21-timing.md) are confined to the test driver. They do not settle what occurred on Windows.

The local test processes for the initial Chrome and Edge full runs and the Edge action exercise were interrupted before completion. The results above count completed runs from fresh profiles only. Earlier Firefox results were superseded by runs on the narrower layout fix.

## Issues found during testing

The original 0.20.0 packages failed at the missing summary control. Early 0.21.0 builds lost the new-activity notice on Back and could leave obsolete evidence after a tab closed. Edge also briefly exposed the previous timeline when returning during a navigation. The test now observes the instant the shield becomes visible. The popup waits for fresh state before revealing it. Firefox 140 and 153 reserved six pixels for a scrollbar at 200% zoom. The standalone popup now respects the available content width. All affected checks passed after the fixes.

## Package verification

The 494 JavaScript and 50 Python tests passed. Firefox lint reported zero errors, warnings or notices. Two independent rebuilds of each package matched the candidate bytes. Only `trace.html`, `trace.css` and `trace.js` changed inside the ZIPs since the [first Stage 21 builds](https://github.com/DJW1080/Transparency-Engine/blob/ab5df9650b02445418a7db5153663ae6128a8110/docs/stage-21-validation.md). Permissions, background scripts, receipt formats and signing code are unchanged.

| Unsigned package | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.21.0-firefox.zip) | 48 | `cbdf983660de04754dd8caf95fac702dfe13fcedcb6ecb5b6f0b5d17e86e7b61` |
| [Chrome](../output/transparency-engine-0.21.0-chrome.zip) | 55 | `abefb2414ed12a66493d432717d3c2f51184ab48dc62d88f2869fe12a9bd1515` |
| [Edge](../output/transparency-engine-0.21.0-edge.zip) | 55 | `701a2c0f7070a519e269e91fd717faa1b0575a47249228c4d6a18d3b351c68fa` |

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

## Windows verification

**The installed Stage 21 page summary passed in all 16 jobs. The full suites passed in 14 of 16.** Run 1 passed all eight configurations. Run 2 passed six, with two failures on Edge 159 in the older action comparison. No jobs were retried. The [two-run reliability goal](../tests/stage21-windows.md) remains unmet.

Both [Windows Server 2025 runs](../.github/workflows/stage-21-windows.yml) used fresh GitHub-hosted runners on 28 December 2026. [Run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888) tested [bd30874](https://github.com/DJW1080/Transparency-Engine/commit/bd30874746cc46359a1a99f5b5661ec0440d25ea). It finished before [run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991) started on [0d71016](https://github.com/DJW1080/Transparency-Engine/commit/0d71016079864cdf72188f1f21430e4ec86bf2ad). The [only change](https://github.com/DJW1080/Transparency-Engine/compare/bd30874746cc46359a1a99f5b5661ec0440d25ea...0d71016079864cdf72188f1f21430e4ec86bf2ad) was the repeatability checklist. All 16 logs showed the same three [original ZIP hashes](https://github.com/DJW1080/Transparency-Engine/blob/ab5df9650b02445418a7db5153663ae6128a8110/docs/stage-21-validation.md#package-verification) and two matching rebuilds of each job’s target.

| Windows browser | Configuration | [Run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888) | [Run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991) |
| --- | --- | --- | --- |
| Firefox 162.0 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649314) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398288) |
| Firefox 140.0 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626652164) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631397961) |
| Firefox 153.0 | Document identity boundary | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649461) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398054) |
| Chrome for Testing 159.0.8154.112 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649172) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631397936) |
| Chrome for Testing 145.0.7632.117 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649229) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398025) |
| Microsoft Edge 159.0.4402.55 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649395) | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398183) |
| Microsoft Edge 145.0.3800.97 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626648691) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631397683) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649223) | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398322) |

The successful jobs completed **608 protection cycles** across the two runs, 404 in the first and 204 in the second. The two failed jobs stopped before their 100-cycle exercises. Firefox 140 passed its compatibility checks by leaving all eight quick and five controlled verdicts inconclusive when document identity was unavailable.

### Timing findings

- **Edge 159, run 2.** Current and pinned Edge used the same build on separate runners. Both passed Page summary, then stopped in the second quiet period of the Stage 12 controls. In each case the reported request start was 1 ms ahead of receipt. Trace returned **Inconclusive**, which failed the clean-comparison assertion. The [clock observations](stage-21-timing.md#what-stage-21-reproduced) narrow the investigation but leave the cause unresolved.
- **Chrome 159, run 1.** The [five-pass variable example](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888/job/161626649172) saw a future timestamp on its first pass. The driver verified an inconclusive result, checked five fresh local requests with no invalid or future starts and completed the example again. This happened within the same job. The Stage 12 controls passed.

## Outstanding checks

Investigate the [Edge discrepancy](stage-21-timing.md) and repeat the two independent Windows runs with identical packages and the 1 ms safeguard intact. The [usability pilot](stage-21-pilot.md) and physical Windows 11 screen-reader and native toolbar checks are pending.
