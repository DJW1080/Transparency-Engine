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

For Chrome and Edge, the deliberately injected future start must withdraw the findings. A fresh comparison must then pass. If the ordinary control periods report a lead, record the period, size range and [clock labels](../docs/stage-21-timing.md). A 1 ms lead still invalidates a clean comparison.

Count a clean pair only when all 16 jobs pass on their first attempts. Retain the original job links for failures, cancellations and any later retries. A retry cannot replace an independent matrix.
