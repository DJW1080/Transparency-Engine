# Investigating the Edge timing warning

The [Stage 20 Windows runs](stage-20-validation.md#edge-timing-results) stopped three times when a request appeared to start 1 ms after Trace received it. Each failure occurred in a new Trace page after a separate deliberate timing error. Those logs establish the size of the disagreement. They do not identify its cause.

## What to look for

The [Chrome and Edge driver](../tests/stage12.mjs) still requires a clean action comparison. A lead of 1 ms still makes the comparison **Inconclusive** and fails that exercise. There is no automatic retry.

The [test probe](../tests/stage12-probe.mjs) lets Trace decide first. For the first positive lead in each period it reports the existing size range and then two clock labels. Neither changes the timestamps or verdict. The probe runs only in disposable test pages.

- **wall** compares the `Date.now` function used at observation with the one present when the probe was installed. The deliberate injection must show `replaced`. The driver checks that the original function has returned before continuing. A control showing `replaced` warrants checking the test hooks. `original` establishes function identity only.
- **monotonic** compares one subsequent sample of `performance.timeOrigin + performance.now()` with the original receipt time and browser start. The probe rounds down to whole milliseconds, as Trace does for the start.

| Monotonic sample | What it tells us |
| --- | --- |
| `before-receipt` | Even the later sample precedes the receipt clock reading. Check how the clocks align. |
| `at-receipt` or `between` | The browser start is ahead of both readings. |
| `at-start` or `after-start` | The later sample reached the start. Elapsed time between readings could account for this. |
| `unavailable` | No usable second reading. The original warning still applies. |

No clock values, request identifiers, URLs or page text are included in these diagnostics. A single later sample cannot distinguish clock precision, clock adjustment and elapsed time. The [Windows reliability goal](stage-19-validation.md#outstanding-checks) still requires two consecutive independent matrices to pass on the first attempt with identical ZIPs.
