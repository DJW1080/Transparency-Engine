# Transparency Engine 2.0.0 Windows repeatability check

Use the [Stage 31 workflow](../.github/workflows/stage-31-windows.yml) on `codex/stage-31`. Record each run and any retries in the [desktop review](../docs/stage-31.md#validation).

## Compare two runs

1. Wait until all eight jobs in the [first run](https://github.com/DJW1080/Transparency-Engine/actions/runs/52865881596/attempts/1) finish. An overlapping push cancels the active workflow.
2. Change only this checklist for the second run. Record the second commit and run URL. Compare the commits with the commands below. The first should list only this file and the second should exit successfully.

```sh
git diff --name-status ffe4b56d32bd6c95e7b58d79e3d68582c247a519 SECOND
git diff --exit-code ffe4b56d32bd6c95e7b58d79e3d68582c247a519 SECOND -- . ':(exclude)tests/stage31-windows.md'
```

3. Check the [three package hashes](../docs/stage-31.md#reproduce) in each job. The Windows runner must reproduce its target ZIP twice. Record the browser version actually launched. Current versions can change between runs.

| Browser | Configurations | Expected protection cycles per run |
| --- | --- | ---: |
| Firefox | Current, 140 minimum, 153 document identity boundary | 100 + 1 + 1 |
| Chrome for Testing | Current, 145 minimum | 100 + 1 |
| Microsoft Edge | Current, 145 minimum, pinned 159.0.4402.55 | 100 + 1 + 100 |

## Check the evidence

- Look for `Verified Stage 22 <browser> live trace map and automatic signed investigation`. The [map exercise](stage22-review.js) checks memory-only defaults, the original request behind a finding, replay isolation and an opt-in one-day signed report. The receiver expects eight direct image arrivals and two redirect steps.
- Confirm action links reach the corresponding saved evidence. Firefox 140 must omit the click association and return inconclusive comparisons because it lacks document identity. Firefox 153 must exercise the association.
- Check that Chrome and Edge withdraw both findings after the deliberate 1 ms lead and start the clean comparison in a fresh profile. The pinned Edge job also tests recovery from a deliberately interrupted digest comparison. Record unexpected timing gaps separately from injected faults and readiness probes.
- Confirm the server counts, the independent observer's 24 cases and 21 receiver checks, and the final `Automated checks passed` line. Keep links to the original attempts even when a retry succeeds. Count a clean pair only if all 16 initial jobs pass. Count cycles once per successful configuration per run.
