# Investigating the Edge timing warning

## What Trace does now

If a request appears to start even one whole millisecond after receipt, Trace stops and shows **Inconclusive**. Switch back to Trace when the tab says **Check interrupted**. Inspect the row marked **No period assigned**. If it is safe to try again, **Clear rows and restart** discards the old observations and prepares Quiet 1. The five-minute watch keeps its original deadline. Trace never repeats the action. A warning after results appear still withdraws the findings.

If Trace already reported a problem such as a missing document identity or an ambiguous period boundary, it keeps that explanation and shows the timing warning too. Both warnings clear when you start over.

[Chromium's webRequest documentation](https://developer.chrome.com/docs/extensions/reference/api/webRequest#timestamps) only guarantees consistency among request timestamps. The extension clock can differ. Trace keeps the original reading and leaves ambiguous starts out of the comparison.

The [installed Chromium test](../tests/stage12.mjs) checks that an artificial clock error withdraws two findings. It then closes the browser and opens a new profile with a fresh extraction of the same build. In this profile the driver forces a one-millisecond lead in Quiet 2. It checks that no action is offered, inspects the unassigned row, explicitly restarts and verifies that the next comparison uses fresh observations. A genuine warning in the clean controls still fails the test.

## What Stage 21 reproduced

The [Stage 20 Windows runs](stage-20-validation.md#edge-timing-results) stopped three times when a request appeared to start 1 ms after Trace received it. Each failure occurred in a new Trace page after a separate deliberate timing error. Those logs establish the size of the disagreement. They do not identify its cause.

On 28 December 2026, both Windows jobs running Edge 159.0.4402.55 passed the [first matrix](https://github.com/DJW1080/Transparency-Engine/actions/runs/52264657888). In the second matrix, [current Edge](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398183) and [pinned Edge](https://github.com/DJW1080/Transparency-Engine/actions/runs/52266100991/job/161631398322) both passed the installed page summary exercise. Both then stopped in the second quiet period of the [Stage 12 controls](https://github.com/DJW1080/Transparency-Engine/blob/0d71016079864cdf72188f1f21430e4ec86bf2ad/tests/stage12.mjs#L362-L369). Each reported the same two lines.

```text
Stage 12 future lead controls period 2 1ms
Stage 12 clocks controls period 2 wall original monotonic at-receipt
```

The earlier deliberate fault had run in a different Trace page. In each failing control, the wall clock function matched the one present at probe installation. The later monotonic sample rounded down to the same millisecond as receipt. The browser’s reported start was one millisecond ahead of both. The extension returned **Inconclusive** and the clean-comparison assertion failed.

This narrows the investigation. The logs provide no evidence that the earlier clock override was still active. They cannot distinguish clock precision, clock adjustment or another source of disagreement. Two jobs on the same Edge build also cannot tell us how often this happens on other builds.

### Why the tests use two browser processes

The first recovery build passed both Edge 159 jobs in [one run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52284618756). In the [next current Edge job](https://github.com/DJW1080/Transparency-Engine/actions/runs/52286095711/job/161697839890), the same 1 ms lead appeared in Quiet 1. The original clock function was present and the monotonic reading again matched receipt. The injected restart had passed. The genuine warning failed the clean test.

A new Trace tab still shared the old browser process. On Windows, [Chromium periodically resynchronises its time source](https://github.com/chromium/chromium/blob/main/base/time/time_win.cc#L184-L221). The [request event timestamp](https://github.com/chromium/chromium/blob/main/extensions/browser/api/web_request/web_request_event_details.cc#L144-L145) comes from the browser. The logs cannot establish that resynchronisation caused the warning. Starting a fresh browser isolates the controls from the earlier wall clock override and its long-running process. Within the new profile, the Quiet 2 test changes one observation without replacing a clock. The concurrent requests, independent server counts and original deadlines remain in force.

In the [two isolated Windows runs](stage-21-validation.md#windows-verification), all four Edge 159 jobs completed the ordinary action controls without a timing warning. All four rejected the deliberately injected 1 ms lead. These results verify the safeguard and the restart path. The two clocks can still disagree.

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
