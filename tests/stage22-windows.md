# Stage 22 Windows repeatability check

Use the [Windows workflow](../.github/workflows/stage-22-windows.yml) on `codex/stage-22` to test the [three unsigned 0.22.0 packages](../docs/stage-22-validation.md#packages). Record both runs and any retries in [Windows results](../docs/stage-22-validation.md#windows).

## Repeat on fresh runners

1. Record the first run's URL and commit. Wait for all eight jobs to finish. A new qualifying push cancels a running workflow.
2. Push only a change to this checklist to trigger a second complete run. Record its URL and commit. Check that the workflow, test code, browser source and ZIPs are identical between runs. Substitute the two commit IDs below.

```sh
git diff --name-status FIRST SECOND
git diff --exit-code FIRST SECOND -- . ':(exclude)tests/stage22-windows.md'
```

3. Check the three inventory hashes in every job against the published SHA-256 values. Both rebuilds of that job's target should also match. Record the installed browser and extension versions from the logs. The current browser can change between runs.

| Browser | Jobs in each run | Protection cycles |
| --- | --- | ---: |
| Firefox | Current, minimum 140, document identity boundary 153 | 100 + 1 + 1 |
| Chrome for Testing | Current, minimum 145 | 100 + 1 |
| Microsoft Edge | Current, minimum 145, pinned 159 | 100 + 1 + 100 |

## Read each job

- Check for the Stage 21 page summary and the separate `Verified Stage 22 <browser> live trace map` result. The [map exercise](stage22-review.js) checks selection, keyboard navigation, replay during new activity, redirect hops, blocking and undo, and cleanup. The local receiver must observe exactly eight arrivals. The Windows driver opens the expanded map directly. The native toolbar has a separate [desktop check](../docs/stage-22-validation.md#reproduction).
- Inspect the [timing controls](../docs/stage-21-timing.md). Each Chrome and Edge job must show withdrawal of both findings, a fresh browser profile, a quiet restart after an injected 1 ms lead and a fresh clean comparison, in that order. Record unexpected timing warnings separately. Firefox 140 must withhold comparisons when document identity is unavailable.
- Check the server counts for the requested protection cycles, the independent observer's 24 cases and 21 receiver checks, and the final `Automated checks passed` result. Pinned Edge 159 also exercises recovery from a deliberately interrupted five-pass comparison.
- Preserve the job links for first attempts, failures and retries. A successful rerun of a failed job can complete its matrix. Count a clean pair only if all 16 initial jobs passed. Count completed cycles once per configuration per run.

## Verify the Edge timing change

Use the [revised package hashes](../docs/stage-22-validation.md#packages) for both runs. The first 0.22.0 builds had different hashes.

1. In every Chrome and Edge job, find `Verified fresh ABA browser profile.` followed by the 24-observation result, then `Verified fresh AABBA browser profile.` followed by the 25-pass result. Each new profile must pass its loopback clock check before the first comparison.
2. Inspect `Repeat gap` and `Repeat clock` entries. Record genuine warnings even when the job succeeded. A warning must produce **Inconclusive**. A fresh trial after a genuine warning runs in another process. Two gaps for the same example must fail the job.
3. In each pinned Edge 159 job, the separate digest exercise intentionally introduces a timing error on pass 3. Check for a replaced clock, an inconclusive result, a restart with new addresses, and five fresh passes. Keep that fault separate from genuine warnings and the Stage 12 action checks.
4. Check the four timestamp readiness results in each Chromium action run. One precedes shop period 3 and three precede the control periods. A probe can encounter an invalid start before readiness. Any such start during a measured action period must still fail the test.
