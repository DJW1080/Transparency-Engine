# Stage 21 Windows repeatability check

Use the [Stage 21 workflow](../.github/workflows/stage-21-windows.yml) on `codex/stage-21`. The question is whether two consecutive sets of fresh Windows runners can complete the same tests with the same unsigned packages. Record the results in the [validation notes](../docs/stage-21-validation.md).

## Compare the inputs

1. Record the first run ID and commit. Wait for the run to finish. Another qualifying push cancels a running matrix.
2. Trigger a new push with only a test documentation change, such as this checklist. Record the second run ID and commit. Verify that the workflow, drivers, browser sources and ZIPs are identical. With both commits available locally, substitute their IDs for `FIRST` and `SECOND`.

```sh
git diff --name-status FIRST SECOND
git diff --exit-code FIRST SECOND -- . ':(exclude)tests/stage21-windows.md'
```

3. Compare each job’s three package inventory hashes with the [published candidate hashes](../docs/stage-21-validation.md#package-verification). Check the two rebuild hashes for that job’s target. Record the browser version actually launched, since a current browser can update between runs.

## Read the results

| Browser | Configurations per run | Protection cycles if complete |
| --- | --- | ---: |
| Firefox | Current, 140 minimum, 153 document identity boundary | 100 + 1 + 1 |
| Chrome for Testing | Current, 145 minimum | 100 + 1 |
| Microsoft Edge | Current, 145 minimum, pinned 159 | 100 + 1 + 100 |

Check all eight jobs in each run, including both Edge jobs if current and pinned launch the same build. Look for the installed 0.21.0 banner, the separate Stage 21 page summary result and the final automated checks result. Firefox 140 is the limited compatibility case. Its missing document identity must keep comparisons inconclusive.

For each Chrome and Edge job, check for these four messages once each, in order.

```text
Verified Stage 12 injected future start withdrew both findings.
Verified Stage 12 fresh browser profile before controls.
Verified Stage 12 quiet restart after injected 1ms lead.
Verified Stage 12 fresh clean comparison after injection.
```

The first injection tests a late warning after results appear. The driver closes the first browser, starts a second process with a pristine profile and verifies the same browser and extension versions. The second injection introduces a single 1 ms lead in Quiet 2 and checks that Trace stops before offering the action. The driver inspects the unassigned row and uses the restart button. The final comparison must then pass all three periods with the original clock and fresh observations.

Distinguish startup failures from evidence failures. Initial navigation in the full Chromium suite and worker discovery and navigation at Stage 12 startup have a 30-second allowance. Once Trace starts, each observation period still lasts 10 seconds. A job that stops during startup cannot count as a completed comparison.

If any ordinary control reports a lead, record the period, size range and [clock labels](../docs/stage-21-timing.md). Even a 1 ms lead invalidates a clean comparison. Keep these failures separate from the two deliberate injections and from the five-pass URL query exercise.

Count a clean pair only when all 16 jobs pass on their first attempts. Retain the original job links for failures, cancellations and any later retries. A retry cannot replace an independent matrix.
