# Stage 20 validation · 0.20.0

**25 December 2026** · [Linux results](#installed-linux-runs) · [Windows results](#windows-verification) · [Try the two examples](stage-20.md) · [Pilot exercises](stage-20-pilot.md) · [Privacy](privacy.md)

The unsigned 0.20.0 builds are in [commit f4797e2](https://github.com/DJW1080/Transparency-Engine/commit/f4797e213e7656fedb24ad1c73cff7159826ff73). Its file tree matches the tested Linux checkout. The [package hashes](#package-verification) identify the exact ZIPs used on both platforms.

## What the exercises establish

The [shared review test](../tests/stage20-review.js) runs in the installed Trace page. The [Firefox](../tests/firefox.py) and [Chromium](../tests/chrome.mjs) drivers operate a separate [loopback page](../tests/fixture.py). The address used in a watch is fictional and is never included in the screenshots.

| Exercise | Before | After | Independent check |
| --- | --- | --- | --- |
| Drawing then audio | Canvas read | Audio buffer read | Zero browser starts in both periods. Report rows remain accessible with Requests selected. |
| Counter then address | Email field read, fetch, one GET without a match | Email field read, fetch, one GET with an exact match | The fixture checks the response against the expected value’s digest. The image counter measures neither GET. |
| Keep then Remove | Both steps match the address | The first step matches, the second has no exact match | The receiver records one new marked arrival, then one new unmarked arrival. No hash arrival. |
| Quiet and disabled | No observations | No observations | The guide distinguishes checks that were off from checks that observed no activity. Neither generates a suggestion. |

Each redirect consists of a GET to `localhost` followed by a GET to `127.0.0.1`. The test checks each HTTP 307 and HTTP 200 in order against the original local row numbers. Only a controlled receiver can confirm arrival. A read, a reported network call and a browser request are distinct observations. A close timestamp or an address match cannot identify a source field, infer purpose or prove delivery.

## Installed Linux runs

Each test used a fresh disposable profile on Linux Mint 22.3. Firefox loaded the temporary ZIP. Chrome for Testing and Microsoft Edge loaded the respective unpacked build. The checks cover the filtered timeline, return focus, browser zoom at 200%, reflow at 320 CSS pixels, Chromium forced colours and print emulation, the Firefox print rule and the separation of Trace data from saved records. These automated exercises do not establish how a screen reader announces the results.

| Browser | Version | Focused review | Saved keyboard checks | Full suite on final ZIP | Protection cycles |
| --- | --- | --- | --- | --- | ---: |
| Firefox | 162.0.2 | Passed after driver fix | Passed | Passed first attempt | 100 |
| Firefox | 140.0 | Passed | Passed | Passed on rerun | 1 |
| Firefox | 153.0 | Passed | Passed | Passed first attempt | 1 |
| Chrome for Testing | 159.0.8154.112 | Passed | Passed | Passed first attempt | 100 |
| Chrome for Testing | 145.0.7632.117 | Passed | Passed | Passed first attempt | 1 |
| Chrome for Testing | 151.0.7922.34 | Passed | Passed | Passed first attempt | 1 |
| Microsoft Edge | 159.0.4402.72 | Passed | Passed | Passed on rerun | 100 |
| Microsoft Edge | 145.0.3800.97 | Passed | Passed | Passed first attempt | 1 |
| Microsoft Edge | 159.0.4402.55 | Passed | Passed | Passed first attempt | 1 |

**All nine versions passed.** Each counted full run used the final package bytes for its browser. The 306 protection cycles exclude development builds, focused exercises, synthetic tests and interrupted or duplicate runs. The new Stage 20 redirect exercise confirmed **9 marked and 9 unmarked arrivals, with no hashes** at the receiver. Stage 19 separately confirmed 27 marked, 9 unmarked and 18 hashed arrivals. Stage 18 confirmed another 27 hashed arrivals.

Every full run checked 24 quick observations against 21 receiver checks, then 25 controlled passes against 24 receiver checks. Firefox 140 could not establish document identity. It showed the coverage warning and kept all eight quick and five controlled verdicts Inconclusive. The other eight versions did not report that limitation.

The independent [observer](../tests/flow_probe.py) completed 72 cases and 63 receiver checks on the three current browsers. Both observer settings matched the observations. Current Firefox, Chrome and Edge passed the separate block and undo, action and destination investigation checks. Chrome and Edge also passed cached Back and Forward restoration. All six Chromium configurations withdrew both findings for the injected future start and completed a clean action comparison. Both Edge 159 builds also required an Inconclusive result on the injected digest timing error followed by five clean probes and five fresh passes.

## Package verification

The JavaScript suite passed 482 tests. The Python suite passed 45, including 32 Windows verifier tests. Firefox lint reported zero errors, warnings or notices.

The unsigned packages contain the same shared Trace code. Two builds of each target produced identical ZIP bytes. The [candidate check](../tests/candidate.py) compares each packaged asset with the current source. It checks the file list and manifest against the published [0.19.0 references](stage-19-validation.md#package-verification). The only manifest change is the version, so permissions are unchanged. Negative tests cover missing packages, missing or extra files, altered contents and substitution of a previous archive. Each package keeps its MIT licence.

| Browser | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.20.0-firefox.zip) | 48 | `d9c0bd18b117bd609d9d86c1aa85a7e1b082dd4b4b9d488e656e5ef12bc91331` |
| [Chrome](../output/transparency-engine-0.20.0-chrome.zip) | 55 | `49707e73493f9f9261616176086d93eabac11b122fb4f42575f4c964cb9d5e2f` |
| [Microsoft Edge](../output/transparency-engine-0.20.0-edge.zip) | 55 | `69cd7142ad81ebfea063afb08522a2bb0dde4cb884b678683a81e5303118c16e` |

## Development checks and corrections

- Each released 0.19.0 package failed the new installed exercise at the missing page comparison controls. Separate development copies then passed. The released ZIPs stayed intact.
- [Projection tests](../tests/stage20-comparison.test.mjs) cover the nine allowed read and call labels, altered membership, ties, empty periods, both forms of the generated address, incomplete checks and suggestion order. [Controller tests](../tests/stage17-review.test.mjs) cover time reversals, inclusive window boundaries, page two, cross-mark redirects, a late reply, the first discarded row and detached controls during teardown.
- The original privacy assertion rejected the fixed label `email`. It now checks the entire allowed report record and retains the original private-value checks on the remaining comparison. The strengthened audit rejects nested comparison evidence in both browser stores, history, signed records and downloads. An unrelated setting named `reports` still passes. The test also checks rendered and imported views, attributes, raw counter URLs and diagnostics.
- The final UI added timing offsets to nearby details and clarified the scope of frequency counts. Earlier development runs are excluded from final package totals. One Firefox test could not read the timestamps because the test script wrapped the projection in its own sandbox. The corrected driver observes row numbers and arrival times in the Trace window for one synchronous click and restores the original function immediately. Only the disposable test driver uses that hook. The focused check passed afterwards.
- On the preliminary build the three current focused exercises, six saved keyboard exercises (current and minimum) and the current Chrome and Firefox full runs passed. Each was repeated on the final builds. The supervisor for the first full runs of current Edge and Firefox 140 on the final packages ended before recording their exit statuses. Both logs reached the last checkpoint. We excluded both runs and repeated each in a fresh profile. Both reruns exited successfully.
- Old timing failures on Windows motivated [bounded batches](../tests/eviction.js) and matching Chrome and Edge diagnostics. At 200 retained rows a real timing warning can already make a result Inconclusive while all three original links remain. The driver now distinguishes that case from loss of evidence. It checks each subsequent discard, retaining exactly two, one and zero original links. A 1 ms lead still invalidates a clean action comparison. There is no automatic retry.
- The [Windows verifier](../tools/windows.py) requires the installed candidate banner before results, consistent browser versions across exercises and one ordered sequence from Stage 16 through 20. Focused tests cannot substitute for a full run.

## Reproduction

Use [desktop setup](chrome.md#build-and-test). The local runs used Node 24.24.0, Python 3.12.3, Playwright 1.62.1 and web-ext 10.10.0. Keep the three 0.19.0 archives in `output/`. Point `FIREFOX`, `CHROMIUM` and `MSEDGE` at the intended desktop executables. Repeat the packaging commands to compare hashes.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
sha256sum output/transparency-engine-0.20.0-*.zip
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
web-ext lint --source-dir=extension --no-input
python3 -B tests/firefox.py --addon output/transparency-engine-0.20.0-firefox.zip --review
node tests/chrome.mjs --review
node tests/chrome.mjs --edge --review
python3 -B tests/stage13.py --browser all
python3 -B tests/stage14.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.20.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

Repeat the relevant focused, saved keyboard and full exercises for each additional build with `--rounds 1` on the full driver. Recheck Stage 12 on the additional Chrome and Edge builds and digest recovery on pinned Edge. Add `--screenshots` and a local directory to the focused Chromium command to capture the examples.

## Windows verification

The [Stage 20 workflow](https://github.com/DJW1080/Transparency-Engine/blob/v0.20.0/.github/workflows/stage-20-windows.yml) ran on GitHub-hosted Windows Server 2025. [Run 51743816980](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980) covers eight configurations and seven distinct browser builds. Current and pinned Edge both used 159.0.4402.55. Each job checked all three package inventories and hashes and rebuilt its target ZIP twice with identical bytes.

**All eight configurations passed, six on the first attempt.** Edge 145 passed on its second attempt and current Edge 159 on its third. Only failed jobs were rerun. All attempts used the same commit, ZIPs and timing checks.

| Browser and version | Track | Protection cycles | Windows jobs |
| --- | --- | ---: | --- |
| Firefox 162.0 | Current | 100 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716601) |
| Firefox 153.0 | Document identity | 1 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716565) |
| Firefox 140.0 | Minimum | 1 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716642) |
| Chrome for Testing 159.0.8154.112 | Current | 100 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716444) |
| Chrome for Testing 145.0.7632.117 | Minimum | 1 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716725) |
| Microsoft Edge 159.0.4402.55 | Current | 100 | [Failed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716216) · [Failed on attempt 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159963938605) · [Passed on attempt 3](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159967735867) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | 100 | [Passed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716553) |
| Microsoft Edge 145.0.3800.97 | Minimum | 1 | [Failed on attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716390) · [Passed on attempt 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159963938172) |

Counting each successful configuration once gives **404 protection cycles, 192 independent observer cases and 168 observer receiver checks**. The Stage 20 redirect exercises confirmed **8 marked arrivals, 8 unmarked arrivals and no hash arrivals**. The separate Stage 19 exercises confirmed 24 marked, 8 unmarked and 16 hashed arrivals. Stage 18 confirmed a further 24 hash arrivals. These totals exclude failed attempts, recovery probes and earlier successes carried forward by GitHub.

Each successful job identified extension 0.20.0 and the same browser version in the saved comparison, action and live exercises. The live results ran in order from Stage 16 through Stage 20. Each run also covered 24 quick observations with 21 receiver checks and 25 controlled passes with 24 receiver checks. Firefox 140 lacked document identity and kept all eight quick and five controlled verdicts Inconclusive.

All five successful Chrome and Edge jobs withdrew both findings for a deliberately invalid start time, passed a fresh action comparison and verified browser restart and cached Back and Forward navigation.

### Edge timing results

The three failed attempts stopped during the [Stage 12 control exercise](../tests/stage12.mjs#L360), before the Stage 20 comparison. Each had already passed the deliberate future-start test. Later, the [timing probe](../tests/stage12-probe.mjs#L17) recorded a separate 1 ms discrepancy. A request appeared to start after Trace observed it. Trace marked the comparison Inconclusive and the [test requiring a clean result](../tests/stage12.mjs#L203) stopped.

- Current Edge 159 recorded the discrepancy in period 1 on [attempt 1](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716216) and [attempt 2](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159963938605). [Pinned Edge 159](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716553) passed on the same browser version in a separate job. Its separate digest exercise detected the injected timing error, then completed five clean probes and five new passes.
- [Minimum Edge 145](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159960716390) recorded the discrepancy in period 2. Its [second attempt](https://github.com/DJW1080/Transparency-Engine/actions/runs/51743816980/job/159963938172) passed.

## Outstanding checks

The timing discrepancy remains unexplained. The [Windows reliability goal](stage-19-validation.md#outstanding-checks) requires two consecutive independent matrices to pass on their first attempts with identical ZIPs. This run required retries and does not count towards that goal.

Physical Windows 11 accessibility checks and the [Australian comprehension pilot](stage-20-pilot.md#controls-and-rollout) remain pending. The automated tests cannot establish how a screen reader announces the controls or how people interpret the comparison unaided.
