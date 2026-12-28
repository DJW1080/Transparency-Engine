# Stage 21 validation · 0.21.0

**28 December 2026** · [Try the summary](stage-21.md) · [Participant tasks](stage-21-pilot.md) · [Timing investigation](stage-21-timing.md)

This report covers the rebuilt 0.21.0 packages with [explicit recovery from an inconsistent timestamp](stage-21-timing.md).

## Installed page summary

The [shared keyboard exercise](../tests/stage21-review.js) passed on all three current Linux builds below. The earlier nine-build results are in the [original report](https://github.com/DJW1080/Transparency-Engine/blob/ab5df9650b02445418a7db5153663ae6128a8110/docs/stage-21-validation.md#installed-page-summary). [Firefox](../tests/stage21.py) temporarily loaded the ZIP. [Chrome for Testing and Microsoft Edge](../tests/stage21.mjs) loaded fresh extractions of their own ZIPs. Each used a disposable profile, the installed popup in a tab and a local test server. The screenshots show a Chrome for Testing popup page at 420 × 590. They are separate from the narrow checks.

| Browser | Version passing the summary and full regression suite |
| --- | --- |
| Firefox | 162.0.2 |
| Chrome for Testing | 159.0.8154.112 |
| Microsoft Edge | 159.0.4402.72 |

- Confirmed one page request, two image requests and one separate drawing report. Opened the older image and matched its original activity ID, method and host. Checked the drawing API and the limit on interpreting a page report.
- Added another request while reading the detail. The notice persisted on return and the original counts and rows stayed fixed. Reopened with 21 image requests and checked both pages of results against the shield. The independent server counted exactly 21 image arrivals.
- Used keyboard input at 320 CSS pixels, including 200% zoom on Firefox. Checked horizontal fit, focus restoration and hidden fixture data. Navigated to a new document on the same host, then closed the source tab. Checked that old activity did not reappear on Back or Escape.
- The [unit tests](../tests/stage21-summary.test.mjs) separately check exact company attribution, unknown subdomains, multiple calls in a report, every request outcome, incomplete coverage, duplicate IDs and the 200-entry boundary. No external company endpoint is needed for these tests.

## Linux regression results

The full suites passed on all three builds, including 100 protection cycles each. The server saw zero, one and zero image requests across the Firefox phases. Chrome and Edge each produced zero, two and zero. Each browser also passed the independent tab block and undo exercise. Optional image arrivals were 1, 0, 1 while the unrelated stock check reached the receiver in all three periods.

Saved destination search, evidence, comparison and guided undo also passed on each current browser. The Windows log parsers accepted the matching Linux browser and extension versions across summary, saved, action and full runs. This verifies parsing only.

All three action comparisons passed. Chrome and Edge withdrew the original findings during a deliberate clock error. In a new browser profile, a single 1 ms lead in Quiet 2 stopped the check. The driver inspected the unassigned row, chose **Clear rows and restart**, verified that no rows survived and completed the ordinary controls. The [test hooks](../tests/stage12.mjs) run only in the disposable profiles.

## Issues found during testing

The original 0.20.0 packages failed at the missing summary control. Early 0.21.0 builds lost the new-activity notice on Back and could leave obsolete evidence after a tab closed. Edge also briefly exposed the previous timeline when returning during a navigation. The test now observes the instant the shield becomes visible. The popup waits for fresh state before revealing it. Firefox 140 and 153 reserved six pixels for a scrollbar at 200% zoom. The standalone popup now respects the available content width. All affected checks passed after the fixes.

## Package verification

The 495 JavaScript and 51 Python tests passed. Firefox lint reported zero errors, warnings or notices. Two independent rebuilds of each package matched the candidate bytes. Only `action-check.js`, `trace.html`, `trace.css` and `trace.js` changed inside the ZIPs since the [first Stage 21 builds](https://github.com/DJW1080/Transparency-Engine/blob/ab5df9650b02445418a7db5153663ae6128a8110/docs/stage-21-validation.md). Permissions, background scripts, receipt formats and signing code are unchanged.

| Unsigned package | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.21.0-firefox.zip) | 48 | `6b92c2bd0983e8b4a613535f775f55c2a95f5659e93f153ca1034681383ba062` |
| [Chrome](../output/transparency-engine-0.21.0-chrome.zip) | 55 | `9533a38e8ddc1eaa795ad1c1f64355b64e0e0cf817f1588704f8e1f42ebbe73d` |
| [Edge](../output/transparency-engine-0.21.0-edge.zip) | 55 | `d8b6c89d581e8cd95a79901af064788eae4cf92eff4e1cd16812ba40805cd0ad` |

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

**All four Edge 159 jobs passed on the first attempt** across the two Windows runs. The [action checks](../tests/stage12.mjs) and installed page summary passed in all 16 jobs. The full suites passed 15 of 16 jobs on their first attempt. A single [Edge 145 retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161713002942) passed on the same commit, bringing the final result to 8 of 8 in each run.

[Run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/attempts/1) tested [f7fe5f9](https://github.com/DJW1080/Transparency-Engine/commit/f7fe5f951653c25031bfe3928ff4f7039f9cae41) on Windows Server 2025. It finished before [run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/attempts/1) started on [c7c6623](https://github.com/DJW1080/Transparency-Engine/commit/c7c6623fd0f297ff5b692e3a81cd05064905fd20). The [only change](https://github.com/DJW1080/Transparency-Engine/compare/f7fe5f951653c25031bfe3928ff4f7039f9cae41...c7c6623fd0f297ff5b692e3a81cd05064905fd20) was the verification checklist. All 16 initial jobs matched the three [candidate hashes](#package-verification) and reproduced their own target ZIP twice.

| Windows browser | Configuration | [Run 1, first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657) | [Run 2, first attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/attempts/1) |
| --- | --- | --- | --- |
| Firefox 162.0 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404474) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237083) |
| Firefox 140.0 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404768) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708236690) |
| Firefox 153.0 | Document identity boundary | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404087) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237209) |
| Chrome for Testing 159.0.8154.112 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404597) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237339) |
| Chrome for Testing 145.0.7632.117 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404609) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237431) |
| Microsoft Edge 159.0.4402.55 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404667) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237006) |
| Microsoft Edge 145.0.3800.97 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404388) | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237172) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404531) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237379) |

### What the logs establish

- **Edge 159.** Current and pinned Edge ran 159.0.4402.55 on separate runners. All four completed 100 protection cycles each. Both pinned jobs also passed the separate test that deliberately interrupts a five-pass comparison.
- **Timing safeguards.** All ten Chrome and Edge jobs verified withdrawal of both findings, the fresh browser profile, the injected one-millisecond stop in Quiet 2 and a fresh comparison. No genuine future start appeared in the ordinary action controls. Firefox 140 correctly withheld findings without document identity.
- **Edge 145, run 1.** The [three-pass address exercise](https://github.com/DJW1080/Transparency-Engine/actions/runs/52287750657/job/161703404388) logged two real timing warnings in the POST and alternate-encoding cases. Both results were inconclusive. The test waited for five usable clock observations and ran each example afresh. Both passed. These were separate from the action checks.
- **Edge 145, run 2.** The [original job](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161708237172) reached the [Back and Forward test](https://github.com/DJW1080/Transparency-Engine/blob/c7c6623fd0f297ff5b692e3a81cd05064905fd20/tests/chrome.mjs#L1638-L1644). It stopped after ten seconds awaiting the extension worker, before the cached navigation assertions. The cause of the startup delay remains unknown. The [retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52289193644/job/161713002942) passed the entire job, including cached navigation and the independent observer.

The two original sets of logs recorded **808 protection cycles**. Each set had 102 in Firefox, 101 in Chrome and 201 in Edge. The failed Edge 145 job completed its cycle before the later startup problem. The extra cycle from the successful retry is excluded.

### Earlier Windows checks

- The [initial Stage 21 builds](https://github.com/DJW1080/Transparency-Engine/blob/ab5df9650b02445418a7db5153663ae6128a8110/docs/stage-21-validation.md#windows-verification) passed 14 of 16 jobs. The two failures were 1 ms leads in Quiet 2 on Edge 159.
- The [first recovery build](https://github.com/DJW1080/Transparency-Engine/commit/d4325150ebb0dcd16649e32a4b7731fe136a761d) passed 7 of 8 jobs in [one run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52284618756) and 6 of 8 in [the next](https://github.com/DJW1080/Transparency-Engine/actions/runs/52286095711). All 16 page summaries passed. No job was retried. The [only change](https://github.com/DJW1080/Transparency-Engine/compare/d4325150ebb0dcd16649e32a4b7731fe136a761d...b3af331a55ec3c6c341a036e98af785f663a9101) was the test checklist.
- [Chrome 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/52284618756/job/161692932098) passed the timing checks and stopped at the first page navigation of the full suite after 10 seconds. [Edge 145](https://github.com/DJW1080/Transparency-Engine/actions/runs/52286095711/job/161697840166) stopped while waiting for the Stage 12 extension worker. The drivers now allow 30 seconds for these startup steps. The 10-second observation windows are unchanged.
- [Current Edge 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/52286095711/job/161697839890) passed the injected restart and then reported a real 1 ms lead in Quiet 1. The clean comparison failed. The [timing investigation](stage-21-timing.md) explains the new browser isolation and the unchanged rejection rule.

## Outstanding checks

The [two-run reliability goal](../tests/stage21-windows.md) remains open because one job needed a retry. Investigate worker readiness in the standalone cached navigation test on Edge 145. The [usability pilot](stage-21-pilot.md) and physical Windows 11 screen-reader and native toolbar checks are pending.
