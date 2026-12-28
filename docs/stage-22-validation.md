# Stage 22 validation · 0.22.0

**29 December 2026** · [Install the desktop build and try the map](stage-22.md)

## Live trace map

The installed map was exercised on Linux with fresh profiles and a loopback site. Firefox loaded the temporary ZIP. Chrome for Testing and Edge each loaded a separate extraction of their own ZIP. All three passed the [shared exercise](../tests/stage22-review.js) and the [Stage 21 page summary checks](../tests/stage21-review.js).

| Browser | Native shield and Expand | Expanded map | Page summary |
| --- | --- | --- | --- |
| Firefox 162.0.2 | Passed | Passed | Passed |
| Chrome for Testing 159.0.8154.112 | Passed | Passed | Passed |
| Microsoft Edge 159.0.4402.72 | Passed | Passed | Passed |

- The native test opened the browser action on the test site, checked the map and footer fit, then chose **Expand** and confirmed that the new view referenced the original tab. The standard test opened the same extension page directly with the source tab number.
- Checked the keyboard flow and horizontal fit at 1200, 600 and 320 CSS pixels. The Firefox narrow check used 200% zoom. The [selected request](screenshots/stage-22-map.png) and [redirect](screenshots/stage-22-redirect.png) images come from the Chrome for Testing and Edge extension pages.
- Checked a page load, two image requests and a separate drawing report. Compared displayed IDs with the original events. A new image arrived while an older request remained selected. A second new image arrived while replay was paused. The cursor stayed in place and live mode showed the fourth image.
- Opened both steps of a 307 to 200 redirect on the same hostname. Navigated to another document on the same site and checked that the previous hostname, rows and selected path disappeared.
- Confirmed a real tab block from the map. Firefox reported cancellation and Chrome and Edge reported failure. An independent counter at the test receiver observed one image before the block, zero during it and one after undo. Each run counted eight arrivals overall, including the two redirect steps. The map made no HTTP requests.
- Checked that clearing removed the selection, report, rows and protection comparison. Closing the original tab replaced its map with a closed-tab notice.
- The [model tests](../tests/stage22-map.test.mjs) also cover ambiguous or incomplete paths, interleaved traffic, invalid events, cached responses, reused IDs, and loss of the oldest request at the 200-entry limit.

The initial checks found an overflowing connector, a close handler that touched removed replay controls and a toolbar that could clip the footer on shorter screens. The corrected builds passed the affected checks.

## Regression checks

The full browser suites passed on all three final builds. Each browser completed 100 protection cycles. The local server saw zero images while blocked, one in Firefox or two in Chrome and Edge while allowed, and zero after revocation. The test scripts request different numbers of images during the allowed step.

A separate local check with seven destinations passed in all three browsers. It covered opening the second page, selecting a host, searching with mixed case, handling zero results, resetting the map, playing and pausing replay, and returning to live activity.

## Packages

The 502 JavaScript tests and 52 Python tests passed. Firefox lint reported zero errors, warnings or notices. The [candidate checks](../tests/candidate.py) compared each build with its source and the verified 0.21.0 reference ZIP. Two further builds matched the candidate bytes. Manifest differences are limited to the version. The map uses the existing browser events, permission set, tab controls and signed report format.

| Unsigned ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.22.0-firefox.zip) | 51 | `2d4a89fc1bc7a2469d6f63bf058bb90ddc767efc6034eea214373376145bfadc` |
| [Chrome](../output/transparency-engine-0.22.0-chrome.zip) | 58 | `d73e8c5c70286d606bebf0e099fd147df642a525802eaf1a96491974b0579908` |
| [Edge](../output/transparency-engine-0.22.0-edge.zip) | 58 | `d986040d9015bb9ab577154b3465d8ed3a53710d96ee206e5cf54aa28d3afcb6` |

## Reproduction

Follow the [desktop test setup](chrome.md#build-and-test) and keep the 0.21.0 reference ZIPs in `output/`. Set `FIREFOX`, `CHROMIUM` and `MSEDGE` to the desired binaries. Use `--browser firefox`, `--browser chrome` or `--browser edge` to isolate the map check.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test --test-concurrency=2 tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage22.py --browser all --toolbar --screenshots /tmp/te22-toolbar
python3 -B tests/stage22.py --browser all
python3 -B tests/stage21.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.22.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
```

## Windows

**The expanded live map passed all 16 first attempts** on Windows Server 2025. The complete suites passed 15 of 16 on the first attempt. [Run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191) finished 8/8 after one Edge retry. [Run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182) passed 8/8 without a retry.

The [first run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/attempts/1) tested [260a2ce](https://github.com/DJW1080/Transparency-Engine/commit/260a2cec4e9fa7e7f4a3ec194fafd240f616f087). The [second run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/attempts/1) tested [6572dd4](https://github.com/DJW1080/Transparency-Engine/commit/6572dd49b6fb842c04aa6f2e2c446e51bda78d3a) on fresh runners. The [only change](https://github.com/DJW1080/Transparency-Engine/compare/260a2cec4e9fa7e7f4a3ec194fafd240f616f087...6572dd49b6fb842c04aa6f2e2c446e51bda78d3a) was the [test checklist](../tests/stage22-windows.md). All 16 original jobs matched the three [package hashes](#packages) and rebuilt their target ZIP twice with identical bytes.

| Browser on Windows | Configuration | Run 1, first attempt | Run 2, first attempt |
| --- | --- | --- | --- |
| Firefox 162.0 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072866) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597355) |
| Firefox 140.0 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072763) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597611) |
| Firefox 153.0 | Document identity boundary | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072973) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597390) |
| Chrome for Testing 159.0.8154.112 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072916) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597411) |
| Chrome for Testing 145.0.7632.117 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072721) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854596761) |
| Microsoft Edge 159.0.4402.55 | Current | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072893) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597210) |
| Microsoft Edge 145.0.3800.97 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072799) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597412) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072238) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597367) |

### What the runs covered

- Both sets of eight jobs checked the expanded map, keyboard navigation, live arrivals, replay, redirects, tab blocking and undo, clearing and source tab closure. The [map exercise](../tests/stage22.py) also required eight arrivals at the local receiver. The native toolbar and **Expand** checks ran separately on Linux.
- The initial jobs completed **808 protection cycles**. Each run covered 102 in Firefox, 101 in Chrome and 201 in Edge. The first Edge failure occurred after its 100 cycles. The total excludes the extra 100 from its retry.
- All 16 jobs passed the page summary and action checks. Firefox 140 kept comparisons inconclusive where document identity was unavailable. Both pinned Edge jobs also passed the separate test with a deliberately interrupted five-pass comparison.
- Every configuration passed the independent observer's 24 cases and 21 receiver checks in both runs, including the retry for current Edge in run 1.

### Edge 159 timing warning

[Current Edge in run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072893) passed the map, then encountered two timing warnings in the three-pass address query test. In the first trial, pass 1 recorded a request start later than its receipt. The driver took 49 local samples to obtain five consecutive usable timestamps. It counted 19 future or invalid starts. The fresh trial recorded another future start in pass 3. Trace returned **Inconclusive** both times. The [test stopped](https://github.com/DJW1080/Transparency-Engine/blob/260a2cec4e9fa7e7f4a3ec194fafd240f616f087/tests/chrome.mjs#L1159-L1181) because the same example had two timing gaps.

The [retry on the same commit](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161849959717) and [current Edge in run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52332412182/job/161854597210) passed without that warning. The logs do not establish the cause or size of the clock difference. The [two-run repeatability goal](../tests/stage22-windows.md) remains open because one job needed a retry.
