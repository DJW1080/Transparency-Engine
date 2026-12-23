# Stage 17 validation

23 December 2026 · 0.17.0 desktop candidate · [Walkthrough](stage-17.md) · [Pilot](stage-17-pilot.md) · [Build plan](superpowers/plans/2026-12-23-stage-17-trace-review.md)

## What the evidence supports

The [local test page](../tests/fixture.py) reads a fictional address twice. It first requests an unrelated counter and then sends the generated address as a complete query value. Both requests use the same host. The installed Trace review found both requests and marked only the second. Starting from that request showed separate lists for reads and script calls. Back returned focus to the same row and Close preserved the filter.

Each browser also ran two fresh redirect watches. These exercises use a separate receiver on this computer. The extension sees browser events. The receiver checks the final arrival against a short-lived expectation and reports counts independently.

| Exercise | HTTP 307 at localhost | HTTP 200 at 127.0.0.1 | Final receiver |
| --- | --- | --- | --- |
| Keep | Exact match | Exact match | One arrival with the expected fictional address |
| Remove | Exact match | No exact match | One arrival without a query |

The receiver evidence applies only to this controlled example. A query match on another page cannot prove where the value came from, whether a server received it or how it was used. Matching two hostnames or arrival times never creates a redirect link.

## Installed browser exercises

The focused **live review** passed on all eight Linux builds below. Each used an isolated disposable profile. Firefox loaded the temporary ZIP. Chrome for Testing and Microsoft Edge used separate unpacked builds, checked against the corresponding ZIP source.

| Browser | Executed version | Focused review |
| --- | --- | --- |
| Firefox | 140.0 | Passed with document identity warning |
| Firefox | 153.0 | Passed |
| Firefox | 162.0.1 | Passed |
| Chrome for Testing | 145.0.7632.117 | Passed |
| Chrome for Testing | 151.0.7922.34 | Passed |
| Chrome for Testing | 159.0.8154.112 | Passed |
| Microsoft Edge | 145.0.3800.97 | Passed |
| Microsoft Edge | 159.0.4402.55 | Passed |

The [shared driver](../tests/stage17-review.js) checks keyboard entry, preserved filters, named controls, normal and narrow layouts, receipt separation and the receiver results. It adds activity during review, checks Refresh, triggers the first discard at 201 rows, invokes an earlier control, reaches the page-report cap and clears the watch. The stored results, rendered review, signed download, standalone receipt, imported view and browser diagnostics were checked for private test values. The Chromium runs also use forced colours, print emulation and worker restart. Firefox checks its print rule against the live section. A separate run of the synthetic exercise at 200% tab zoom passed in Firefox 162, Chrome for Testing 159 and Edge 159. The measured viewports were 325, 400 and 396 CSS pixels wide respectively. These tests cannot establish screen-reader output or operation from a physical toolbar.

[Controller tests](../tests/stage17-review.test.mjs) use a simulated document, browser events and clock. They verify that the seven-request preview shows only rows 2–6, that the full review includes the match on row 7 and that a mismatched document cannot contribute a row. The same harness tests permission withdrawal. Real user permissions were never changed. The [synthetic exercise](../tests/stage17-synthetic.js) mounts the actual review in an idle browser page. It checks destination 21, request 21, stale buttons, clock gaps, a late outcome, a discarded row, an incomplete redirect and out-of-window steps. The [screenshots](stage-17.md) use those fictional rows in Chrome for Testing 151.

## Regression exercises

Across the eight Linux builds the complete live suites ran **305 protection cycles**. Firefox 162, Chrome for Testing 159 and Edge 159 ran 100 each. The other five builds ran one each. Counts use one successful run per build, excluding development attempts and additional focused checks. Firefox recorded 0 / 1 / 0 image arrivals at the local server per cycle. Chrome and Edge recorded 0 / 2 / 0. Each full run also checked the three-pass and five-pass experiments. Firefox 140 reported eight and five inconclusive verdicts respectively, as required when document identity is unavailable.

Before the final website-access warning and accessible name update, the separate regression scripts ran on Firefox 162, Chrome for Testing 159 and Edge 159. The previous destination search, two-save comparison, request explanations, tab controls, one-action check, guided undo and shop exercises all passed. The shop's optional image arrived 1 / 0 / 1 times and stock checks arrived 1 / 1 / 1. The separate Flow Lab observer passed 72 cases with 63 receiver checks across those three builds. Its additional listener is confined to the test harness.

Both Chromium-based browsers passed session restoration and cached Back and Forward tests. On Edge 159 an injected future request start withdrew both action findings. A separate injected timing gap yielded an inconclusive result and five clean probes permitted a fresh five-pass check. The older intermittent Windows issues have not been attributed to a specific cause.

## Findings and corrections

- Before implementation, Firefox 162, Chrome for Testing 151 and Edge 159 each captured two local requests in 0.16.0 and failed on the missing review button. The initial package tests failed on the old inventory counts. The repeat-test harness then needed the two new scripts loaded in the same order as the extension.
- During integration a Chromium check waited for a row inside a folded table. It now waits for the visible imported report and scans the whole report. Firefox's first expiry test changed the automation sandbox clock, leaving the extension clock untouched. It now advances the disposable Trace page's clock and restores it.
- An early implementation allowed a second entry to reset the review's upper row limit. A new assertion caught this on Firefox 153 and Chrome for Testing 151 while those processes still used the earlier packages. Only Refresh can now advance that limit. Both complete suites passed on the corrected build.
- A start without the expected document identifier could be dropped silently. It now raises a coverage warning. Tests distinguish unknown identity from a known different document. Invalid times no longer produce an apparent timestamp, contradictory redirect chains are withheld and same-second quick links have distinct row labels.
- A healthy page connection could hide the fact that access to other websites was restricted. Ordinary Trace now checks existing website access at the start. The timeline and open review flag limited, pending or unverifiable access. A late answer cannot redraw a replacement watch. Selecting a destination, observation or redirect gives the review a distinct accessible name, which resets on close.
- Browser tests now check for private values inside the open row detail as well as the surrounding list. The driver avoids quoting the generated address in a field-fill timeout. The local exercise clears rejected input.

## Package verification

The 362 Node tests and 29 Python tests passed. Firefox lint returned zero errors, warnings or notices. Each browser package built twice with identical bytes. [Candidate verification](../tests/candidate.py) checked the three previous release hashes, exact current file bytes, the two added shared scripts and a version-only manifest change. It rejected missing, extra, modified and previous packages. There are no new permissions. All three packages retain the MIT licence.

| Unsigned ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.17.0-firefox.zip) | 48 | `ace8726463dee8eeba2a8af407ef267009ffa3bd137a9a19100b726c32da772b` |
| [Chrome](../output/transparency-engine-0.17.0-chrome.zip) | 55 | `76d7fc7249f919d51fbf2cdd1a788ccc320c84df8cdf8b3d4e7c45dff6f12984` |
| [Edge](../output/transparency-engine-0.17.0-edge.zip) | 55 | `95e0289a1e548524f799508ac5110a42cd44985ebea9c6782248cb4a7a8451b7` |

## Reproduction

Use the [desktop setup](chrome.md#build-and-test) with the three 0.16.0 reference ZIPs intact. This run used Python 3.12.3, Node 24.24.0, Playwright 1.62.1 and web-ext 10.10.0. Set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the test executables. Use separate profiles and keep test output local.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.17.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
```

The focused commands do not emit the Windows success marker. For complete suites run the [earlier regression commands](stage-16-validation.md#reproduction) from `tests/stage13.py` onwards, substituting the 0.17.0 Firefox ZIP. Use one protection cycle on the compatibility builds and 100 on each latest build in this matrix.

## Outstanding checks

The [Stage 17 Windows workflow](../.github/workflows/stage-17-windows.yml) is prepared for eight jobs with an exact live review marker per installed browser. Only its local verifier tests ran. No hosted job, physical Windows 11 toolbar or assistive technology session, participant study or public release was part of this build. The [Stage 16 Windows retries](stage-16-validation.md#windows-verification) and earlier observer timing questions remain relevant. A successful local run cannot explain those failures.
