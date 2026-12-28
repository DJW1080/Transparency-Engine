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

Two new runs of the [Windows workflow](../.github/workflows/stage-22-windows.yml) are pending for the revised 0.22.0 packages. The [initial builds and results](https://github.com/DJW1080/Transparency-Engine/blob/30f8e95d86801c52453d611eee3f20b528cf4e27/docs/stage-22-validation.md#windows) remain available with their original hashes.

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
