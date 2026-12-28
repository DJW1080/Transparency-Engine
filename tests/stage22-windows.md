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
