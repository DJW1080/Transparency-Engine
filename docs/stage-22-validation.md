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

The 507 JavaScript tests and 55 Python tests passed. Firefox lint reported zero errors, warnings or notices. The [candidate checks](../tests/candidate.py) compared each build with its source and the verified 0.21.0 reference ZIP. Two further builds matched the candidate bytes. Manifest differences are limited to the version. The map uses the existing browser events, permission set, tab controls and signed report format.

| Unsigned ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.22.0-firefox.zip) | 51 | `f290e4a333773e6e7382a6c6e3ae47ca71e6fae43f8fbf6da2de7fb7dffb993f` |
| [Chrome](../output/transparency-engine-0.22.0-chrome.zip) | 58 | `197a754dcdd71f456cca9ac3cc1a91160ff70d1fc0944700d506791f0996b8af` |
| [Edge](../output/transparency-engine-0.22.0-edge.zip) | 58 | `c408b01c19a7f99123c18d016a9d427111d560a1af915f79fd3a4eef1608b7e9` |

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
node tests/chrome.mjs --edge --digest-recovery
```

## Windows

**Edge 159 passed all four jobs on the first attempt** with no unexpected timing warnings. The two [Windows workflow](../.github/workflows/stage-22-windows.yml) runs each finished 8/8 after a retry on [Firefox](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021) in the first run and [Chrome](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856) in the second. The first attempts passed 14/16 complete suites. The [two-run repeatability goal](../tests/stage22-windows.md) for the whole matrix remains open.

The [first Windows Server 2025 run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/attempts/1) tested [38389ba](https://github.com/DJW1080/Transparency-Engine/commit/38389bac1aace371c1b673d8f1543859eb493d7a). The [second run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/attempts/1) tested [acd8e35](https://github.com/DJW1080/Transparency-Engine/commit/acd8e35037b72532ac5c48a5de5ee88abe0c7d79) on fresh runners. The [only change](https://github.com/DJW1080/Transparency-Engine/compare/38389bac1aace371c1b673d8f1543859eb493d7a...acd8e35037b72532ac5c48a5de5ee88abe0c7d79) was the [verification checklist](../tests/stage22-windows.md). All 16 initial jobs checked the three [package hashes](#packages) and reproduced their target ZIP twice.

| Browser on Windows | Configuration | Run 1, first attempt | Run 2, first attempt |
| --- | --- | --- | --- |
| Firefox 162.0 | Current | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160828) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906241029) |
| Firefox 140.0 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160931) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240852) |
| Firefox 153.0 | Document identity boundary | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160697) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240974) |
| Chrome for Testing 159.0.8154.112 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160858) | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240955) |
| Chrome for Testing 145.0.7632.117 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160483) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240376) |
| Microsoft Edge 159.0.4402.55 | Current | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895161057) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240883) |
| Microsoft Edge 145.0.3800.97 | Minimum | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895161149) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906241036) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160762) | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240767) |

### Edge results

- **Edge 159.0.4402.55** completed all four jobs on the first attempt, including 400 protection cycles. Each browser profile passed the readiness check at its first ten samples. Both pinned jobs rejected the deliberate five-pass fault, restarted with fresh addresses and passed all five new observations.
- **Edge 145.0.3800.97** completed both jobs on the first attempt. In [run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895161149), the driver saw 19 suspect timestamps across the four checks before the action periods. All four reached ten consecutive usable readings. The action comparison passed. Later, in pass 1 of the three-pass fixed-address example, the request start was 1 ms ahead of receipt. Trace correctly returned **Inconclusive**. The driver verified the restart and reran the example in a fresh process. It completed all 24 observations and 21 receiver checks. [Run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906241036) reported no such warning.

### Jobs that needed a retry

- [Firefox 162, run 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161895160828) reported a WebDriver error while advancing the [page summary exercise](https://github.com/DJW1080/Transparency-Engine/blob/38389bac1aace371c1b673d8f1543859eb493d7a/tests/stage21.py#L38), before it reached the live map. The public log omits the underlying browser message. The [same-commit retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52344253021/job/161901717000) passed.
- [Chrome for Testing 159, run 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161906240955) passed the map and the action comparison. It then reported a failed loopback fetch while [filling the activity log](https://github.com/DJW1080/Transparency-Engine/blob/acd8e35037b72532ac5c48a5de5ee88abe0c7d79/tests/stage12.mjs#L147-L183) to exercise removal of old rows. The log does not establish the cause. The [same-commit retry](https://github.com/DJW1080/Transparency-Engine/actions/runs/52347485856/job/161912345060) passed.

The 16 completed configurations covered **808 protection cycles**, including 100 each from the two retries. The original Firefox and Chrome jobs stopped before reaching those cycles. Each run covered 102 cycles in Firefox, 101 in Chrome and 201 in Edge. All configurations completed the expanded map, page summary and independent observer checks. Native toolbar checks ran separately on Linux.

### Earlier Windows results

The [initial builds and results](https://github.com/DJW1080/Transparency-Engine/blob/30f8e95d86801c52453d611eee3f20b528cf4e27/docs/stage-22-validation.md#windows) have different hashes. The [first check of the revised packages](https://github.com/DJW1080/Transparency-Engine/actions/runs/52342658693) passed 7/8, including both Edge 159 jobs. The Edge 145 failure led to the additional action readiness checks described below. These earlier runs are excluded from the totals above.

### Edge 159 timing recovery

In the [original Windows job](https://github.com/DJW1080/Transparency-Engine/actions/runs/52329352191/job/161844072893), the three-pass address test saw a start time later than receipt in pass 1. It continued in the same process after five usable samples, even though 19 of 49 readings were suspect. The same example encountered a second warning in pass 3. The original logs cannot establish the clock difference or its cause.

- **In the extension**, a start even one whole millisecond after receipt remains unassigned. Affected results stay **Inconclusive**. Both address tests now show the warning immediately, including the pass that was open at receipt. **Clear rows and restart** erases the rows and rotates the addresses without extending the five-minute watch. No action is automatically repeated.
- **In the Chrome and Edge test driver**, the three-pass and five-pass suites now start in separate browser processes with empty profiles. Before opening an address watch, the driver requires ten consecutive usable timestamp samples within 60 attempts on a separate loopback tab. No probe enters a pass or carries a test address. These checks run only in the test driver.
- A real timing warning must still yield **Inconclusive**. Before the one permitted fresh trial the driver closes the affected browser and checks the replacement clock. A second warning for that example fails the job. A wrong conclusion, missing request or receiver mismatch fails immediately. The separately injected five-pass fault checks restart within the same watch.
- The [test probe](../tests/stage12-probe.mjs) records a range for the first lead, which clock function was active and how a later monotonic reading compared with the original observation. Only fixed labels and counts enter the public diagnostics. No clock correction or tolerance is applied.

On Linux, the installed Edge 159 test rejected a deliberate clock mismatch in pass 3, restarted with fresh addresses and completed five new passes. A separate local simulation imposed a 1 ms lead in the three-pass query test. One warning led to a fresh process that passed all 24 observations and 21 receiver checks. Injecting the lead again in that process correctly failed the test.

### Action test on Edge 145

During the [first Windows check of this change](https://github.com/DJW1080/Transparency-Engine/actions/runs/52342658693), [Edge 145](https://github.com/DJW1080/Transparency-Engine/actions/runs/52342658693/job/161889728636) passed the map and stopped in the shop action period, before the address tests. The browser start was 1 ms ahead of the original wall clock. A later monotonic reading still matched receipt. There had been no deliberate timing fault.

The [action driver](../tests/stage12.mjs) now uses the [same clock check](../tests/chromium-clock.mjs) before each period that generates test traffic. It runs outside the ten-second measurement on a different tab. Every original receiver count and timing assertion remains in effect. A genuine future start in an ordinary action period still fails the job.
