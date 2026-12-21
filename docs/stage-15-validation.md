# Stage 15 validation

22 December 2026 · 0.15.0 unsigned desktop candidates · [Walkthrough](stage-15.md) · [Implementation plan](superpowers/plans/2026-12-22-stage-15-destination-evidence.md)

## Scope and decision

These are local Linux results for the three packages below. The [Windows workflow](../.github/workflows/stage-15-windows.yml) has been prepared. Hosted Windows results, physical Windows 11 checks and the [participant pilot](stage-15-pilot.md) are outstanding. The two earlier Windows failures remain open. Keep the builds as test candidates pending review.

## What a count can establish

The [packaged exercise](../tests/stage13.py) uses the real extension signer and disposable profiles. Four of five fictional saves verify, including one partial receipt. The altered fifth save supplies no rows. The exact host `media.test` has three completions on `shop.test` and one failure on `other.test`. The eight rows for `sub.media.test` stay separate. Both saved-search routes lead back to receipt 7, row 5 for the failure and receipt 12, row 3 plus receipt 9, rows 2 and 4 for the completions.

The [shared fixture](../tests/stage13-fixture.js) also distinguishes HTTP 404 from 200 in two completed rows, a failed POST with both stage flags, a cached redirect and a cache signal without a final outcome. A recorded response can come from a cache. None of these results establishes delivery.

The tests check exact row positions, return focus, cancelled reads, original and unrelated receipt changes, expiry, deletion in another Inspector, imported and standalone files and absence of network requests during the review. Chrome and Edge additionally exercise service worker shutdown, full browser restart with the saved set retained and the review closed, print media and a 320 CSS pixel viewport. The [screenshot](screenshots/stage-15-evidence.png) uses fictional data in Chrome for Testing 151.

A separate headless check set actual tab zoom to 200% in Firefox 162.0.1, Chrome for Testing 159.0.8154.112 and Edge 159.0.4402.55. The row received keyboard focus and Back returned to its button. The result's width fitted 422, 480 and 476 CSS pixels respectively. Firefox's simulated zoom shortcut left its scale unchanged, so the check used the browser's tab zoom control and measured the resulting scale and viewport. Physical toolbar use, spoken output and real print preview are separate pilot checks.

## Local runs

| Desktop browser on Linux | Saved search and evidence | Guided undo | Action | Shop | Observer |
| --- | --- | --- | --- | --- | --- |
| Firefox 140.0 | Pass | Pass | Limited | Pass | Pass |
| Firefox 153.0 | Pass | Pass | Pass | Pass | Pass |
| Firefox 162.0.1 | Pass | Pass | Pass | Pass | Pass |
| Chrome for Testing 145.0.7632.117 | Pass | Pass | Pass | Pass | Pass |
| Chrome for Testing 151.0.7922.34 | Pass | Pass | Pass | Pass | Pass |
| Chrome for Testing 159.0.8154.112 | Pass | Pass | Pass | Pass | Pass |
| Microsoft Edge 145.0.3800.97 | Pass | Pass | Pass | Pass | Pass |
| Microsoft Edge 159.0.4402.55 | Pass | Pass | Pass | Pass | Pass |

Each build used the packaged saved search and evidence exercise, the guided tab block and undo, the live action check, the fictional shop and the independent observer. Firefox 140 keeps the limited verdict on the live comparison. It supports the complete saved evidence review.

Firefox 162, Chrome for Testing 159 and Edge 159 passed 100 protection cycles each. Chrome and Edge retained Strict mode through a browser restart and passed cached Back and Forward checks. Edge 159 treated the injected timing gap as inconclusive, observed zero future or invalid starts on five loopback probes and passed five fresh checks.

All eight Linux configurations passed on the final candidate. The independent observer completed 24 cases and 21 receiver checks per configuration, for **192 cases and 168 receiver checks**. These totals count each version once and exclude preliminary runs. Edge 145 and 159 both detected the deliberate future-start injection and passed a fresh comparison. Neither final run showed the unplanned clock warning.

### Capacity checks

Each run used 30 saves with 200 request rows each. The first case puts all 6,000 rows under one destination in 30 groups. The second spreads them across 3,000 recurring destinations. Both group and row pagination stop at 20 items per page. The first case opens the next group page and the next row page, follows row 21, returns to the same position, then deletes a save. The second checks navigation and withdrawal from the recurring list.

| Browser | One host scan | Render | Review | Many hosts scan | Render |
| --- | ---: | ---: | ---: | ---: | ---: |
| Firefox 140.0 | 993 | 90 | 149 | 1027 | 90 |
| Firefox 153.0 | 1225 | 145 | 102 | 567 | 75 |
| Firefox 162.0.1 | 673 | 79 | 106 | 858 | 100 |
| Chrome for Testing 145.0.7632.117 | 276 | 29 | 41 | 337 | 61 |
| Chrome for Testing 151.0.7922.34 | 554 | 66 | 76 | 831 | 68 |
| Chrome for Testing 159.0.8154.112 | 972 | 65 | 114 | 807 | 87 |
| Microsoft Edge 145.0.3800.97 | 760 | 106 | 117 | 550 | 43 |
| Microsoft Edge 159.0.4402.55 | 1053 | 66 | 110 | 937 | 204 |

Times are milliseconds from the first completed scripted run on the candidate per version. Scan measures the recurring search. Render covers the final set check and the first DOM update, excluding paint. Review measures opening the breakdown after selecting the destination. It includes revalidation and the fixture's 25 ms polling interval. Signing, setup and the single-host search are outside that interval. These single samples under concurrent load cannot rank browsers.

## Diagnostics and corrections

- [Stage 14 Windows](stage-14-validation.md#windows-verification) recorded five fresh Edge 159 clock warnings and one incomplete Chrome 159 observer run. The test-only baseline in local commit `7d68e20` preserved the 0.14.0 product, packages and 0.13.0 references.
- On Linux the Edge 159.0.4402.55 baseline classified the deliberate future lead as `over20ms`, withdrew both findings and passed the fresh control. Tests still reject a one-millisecond lead. A disposable probe measures the original comparison inputs without changing them. The public diagnostic uses a size range, scenario and period.
- The independent observer completed in Firefox, Chrome and Edge on Linux, including five additional runs of Chrome for Testing 159.0.8154.112. Incomplete passes, missing reports and failed fixture operations now fail with a fixed diagnostic. The public runner rejects arbitrary text, addresses and raw timings. These runs did not establish the causes of the Windows failures.
- The first packaged feature check failed on all three 0.14.0 archives because the disclosure was absent. During development a strengthened test failed in the preliminary Edge run because an unconfirmed row omitted its cache signal. A separate test reproduced a mismatched page label. The detail now displays the signal and checks the page name from the reverified receipt.
- Review also reproduced an edit to another save that ordinary JSON conversion concealed, and a redundant link that exposed the filtered row number through Copy Link. The search now excludes records with lossy JSON conversion, counts them as unavailable and invalidates the prior result. The selected row receives focus without a URL. Existing unfiltered row links still work.
- A preliminary batch launcher exited with status 143 during action tests. Those partial runs are excluded. The final packages were rebuilt after the corrections and tested in fresh processes. No timing tolerance, extra permissions or changes to the signed format were introduced.

## Package verification

All 283 JavaScript tests and 21 Python tests passed. Firefox lint reported zero errors, warnings and notices. The Windows runner tests reject a missing, duplicated or wrong-browser Stage 15 result, the previous extension version and an incorrect pinned build.

Two isolated rebuilds per browser matched the candidate bytes. File inventory, MIT licence and manifest fields other than version match 0.14.0. The [package check](../tests/candidate.py) compares contents to source and tests rejection of damaged, missing, extra and prior-version files. The previous three archives remain unchanged. Binary comparison identified changes only to the manifest and five shared Inspector and history files in each package.

| Browser | Files | ZIP SHA-256 |
| --- | ---: | --- |
| Firefox | 46 | `1d06d2af14611c4934d01de518ca20fc09f66ec702df10315e91172a0529e4f4` |
| Chrome | 53 | `d1245fc38b5f3a4aa25f8a7196492434a161ef7db12943a9ec6abc0a0bf69b8c` |
| Edge | 53 | `08eba33c9468492265c288e31099d713be503d07c469619f1a6a123506d016ae` |

## Reproduction

Use the [desktop setup](chrome.md#build-and-test) and retain the three 0.14.0 ZIPs. Run in the project root. Set `FIREFOX`, `CHROMIUM` or `MSEDGE` to the appropriate executable for each pinned run. Use the individual browser selectors in the Python drivers to repeat a single build. The observer's Chrome selector is `chromium`.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.15.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

## Windows verification

Pending. Run the diagnostic baseline first and let it finish before advancing the test branch. Record the first attempt and all retries separately. Then run the exact candidate through all eight Windows Server 2025 jobs. Firefox covers 140, 153 and current. Chrome covers 145 and current. Edge covers 145, current and pinned 159.0.4402.55. Identify any jobs that share a build. If current Chrome has changed, the candidate runner also checks the independent observer on pinned 159.0.8154.112 outside the matrix totals.

The Windows target is 404 protection cycles, 192 independent observer cases and 168 receiver checks across the eight successful jobs, counted once. A replay cannot rescue a failed current run. Hold publication for unexplained recurrences, incorrect evidence, stale results or disclosure of private data. Review the [separate manual checks](stage-15-pilot.md) before wider testing.
