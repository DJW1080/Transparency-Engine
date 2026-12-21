# Stage 14 validation

21 December 2026 · 0.14.0 unsigned desktop candidates · [Walkthrough](stage-14.md) · [Engineering checklist](superpowers/plans/2026-12-21-stage-14-destination-investigation.md)

## What the tests establish

The combined test in [stage14.py](../tests/stage14.py) installs the packaged extension in a disposable profile. It saves an image request on one page and the first stock check in the fictional shop. It opens the repeat from **Local history**, checks the unknown provider and follows the shop evidence to an original row. Both page names point to this one computer.

The tester then independently selects the live image in the shop tab, ticks the safety confirmation and cancels. The driver checks for zero tab blocks and an unchecked box on reopening. It confirms, checks stock, undoes the block and checks stock once more. The server must count **1 / 0 / 1** optional image requests and **1 / 1 / 1** stock checks. Firefox reports cancellation. Chrome and Edge report failure. Only the instrumented shop can establish arrivals.

The fictional five-save exercise uses the extension signer. One altered receipt is excluded, four are checked and one is partial. Exact hostnames stay separate. The two qualifying names have four and eight original rows respectively. This exercise also checks return focus, local-only operation, stale results, expiry and the standalone viewer.

## Linux browser results

The same three final ZIPs passed Stages 11, 13 and 14 on all seven configurations. The Stage 12 live comparison remained deliberately inconclusive on Firefox 140, which lacks the required document identity. Both Edge builds withdrew claims during the injected timing fault and passed a separate clean comparison.

| Browser | Stage 14 | Stage 12 | One destination, ms | 3,000 destinations, ms |
| --- | --- | --- | ---: | ---: |
| Firefox 140.0 | Passed | Limited | 1344 + 161 | 1118 + 107 |
| Firefox 153.0 | Passed | Full | 384 + 27 | 395 + 39 |
| Firefox 162.0.1 | Passed | Full | 302 + 27 | 294 + 30 |
| Chrome for Testing 145.0.7632.117 | Passed | Full | 830 + 80 | 786 + 98 |
| Chrome for Testing 151.0.7922.34 | Passed | Full | 738 + 56 | 661 + 41 |
| Microsoft Edge 145.0.3800.97 | Passed | Full | 927 + 47 | 927 + 76 |
| Microsoft Edge 159.0.4402.55 | Passed | Full | 697 + 136 | 907 + 72 |

Each pair gives **scan time + time to insert the first page of results** for 30 signed saves with 200 rows each. The second interval includes the final saved-set check and DOM updates. It excludes screen paint. Signing and saving were separate. These are individual observations under concurrent test load. They are unsuitable for comparing browser speeds. The spread case checked pagination, return focus and deletion while viewing results.

A separate Chrome run checked keyboard confirmation, a 320 CSS pixel viewport, print emulation, removal from another inspector and same-site reload with a checked box. The reload dismissed the consent control and left zero tab rules. The screenshot in the walkthrough matches the final Chrome build.

The larger protection suite passed 100 cycles apiece in Firefox 162, Chrome for Testing 151 and Edge 159. Chrome required the driver recheck described below. After the harness change, Chrome completed a full 100-cycle run and Edge repeated its broader suite at one cycle on the identical ZIPs. Both passed worker shutdown, rule persistence and restart checks.

The independent observer passed 24 cases and 21 receiver checks per engine on the current local builds. Chrome and Edge passed cached Back and Forward restoration. Edge 159 treated the injected digest timing gap as inconclusive, then passed all five fresh checks.

## Reproduction

Use the [desktop test setup](chrome.md#build-and-test) with Firefox, Chrome for Testing, Edge, Python, Node, Playwright and web-ext available. Keep all three 0.13.0 reference ZIPs. Run from the project root in a development environment.

```sh
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p test_windows.py
web-ext lint --source-dir=extension --no-input
python3 -B tests/stage14.py --browser all
python3 -B tests/stage13.py --browser all
python3 -B tests/stage12.py --browser all
python3 -B tests/stage11.py --browser all
python3 -B tests/firefox.py --addon output/transparency-engine-0.14.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

## Package verification

The 274 Node tests and 11 local Windows runner tests passed. Firefox lint reported zero errors, warnings or notices. Two isolated rebuilds per package matched the candidate bytes. The inventories, MIT licence and manifest fields other than version match 0.13.0. The package check also rejects altered, missing, extra and previous-version files.

| ZIP | Files | SHA-256 |
| --- | ---: | --- |
| [Firefox](../output/transparency-engine-0.14.0-firefox.zip) | 46 | `35b7877c864de79eed60eea80bda78ae39f4160af4a248b4d58af0747a30a595` |
| [Chrome](../output/transparency-engine-0.14.0-chrome.zip) | 53 | `6f4a5ed84c706df2cd222c753161817cfe5ecc41f2d96ad598e64c82fd2e0b14` |
| [Edge](../output/transparency-engine-0.14.0-edge.zip) | 53 | `4f6ce5b2775cf24061910b9d95680bd592e6f6970a777ae0e54b50b5cdf64458` |

## Development findings

- The 0.13.0 package lacked the new overview, as expected. The first Firefox guided run timed out before Inspect. A separate check found three stored events behind an empty shield. The popup constructed the new controls before initialising its message function. Moving that construction fixed startup.
- A review reproduced stale coverage when a different payload replaced a save without changing its claimed signature or checkpoint. The view now checks transient fingerprints of the detached contents as well as identifiers and expiry. Opening evidence still verifies the receipt. Navigation removes competing actions before an asynchronous set check.
- A new Firefox test reproduced an old confirmation during a same-host navigation before the new document was announced. Guided edits reject that state. Replacing an active comparison with a manual block now requires the current comparison token and a warning. Eviction of an unrelated older request leaves a still-current selected image usable.
- One combined Linux regression process stopped after the three main browser checks, during the Edge restoration exercise. Separate runs completed both restoration checks, the independent receiver and the Edge recovery exercise.
- On the reviewed ZIPs, Chrome completed 100 cycles and then timed out waiting for a worker stop after a tab block. Two driver tests reproduced a missed stop followed by immediate restart and an unrelated version incorrectly satisfying the wait. The driver now requires the requested version’s stopped event, even if the next poll sees a running worker. The timeout stays at ten seconds. The first log did not capture worker events, so the exact cause of that timeout remains unknown. The Windows jobs that reached worker shutdown completed that check.
- The previous [Windows timing and driver failures](stage-13-validation.md#first-failures-and-retries) remain open. Diagnostics distinguish save state, timing scenario and observer phase with fixed labels. The existing inconclusive outcomes and timing guards remain in place.

## Windows verification

[Stage 14 Windows](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686) · Windows Server 2025 · [Tested commit 89f5e6a](https://github.com/DJW1080/Transparency-Engine/commit/89f5e6ae5c5c1a646565bd0d7495d0e82e2f5b90) · 21 December 2026 in Melbourne

**All eight configurations passed the Stage 14 investigation and guided undo on their first attempt.** Five finished the full suite on that attempt. Chrome 159 passed on its second attempt, current Edge on its third and pinned Edge on its fourth. Only failed jobs ran again, using the same commit and packages.

| Browser and version | Track | Stage 14 | Stage 12 | Cycles | Full suite by attempt |
| --- | --- | --- | --- | ---: | --- |
| Firefox 162.0 | Current | Passed | Full | 100 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114114) |
| Firefox 153.0 | Document identity | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114159) |
| Firefox 140.0 | Minimum | Passed | Limited | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114104) |
| Chrome for Testing 159.0.8154.112 | Current | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114187) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156317532068) |
| Chrome for Testing 145.0.7632.117 | Minimum | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114303) |
| Microsoft Edge 159.0.4402.55 | Current | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315113951) → [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156317532379) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156319340266) |
| Microsoft Edge 159.0.4402.55 | Pinned 159 | Passed | Full | 100 | [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114316) → [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156317532249) → [Failed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156319340592) → [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156321353252) |
| Microsoft Edge 145.0.3800.97 | Minimum | Passed | Full | 1 | [Passed](https://github.com/DJW1080/Transparency-Engine/actions/runs/50658283686/job/156315114155) |

Every job checked all three ZIPs against the source, rebuilt its target twice and confirmed that the installed extension was 0.14.0. The logged hashes matched the [package hashes above](#package-verification). Counting each successful configuration once gives **404 protection cycles, 192 independent observer cases and 168 receiver checks**. The shop recorded 1 / 0 / 1 optional images and 1 / 1 / 1 stock checks before, during and after the block.

Firefox 140 completed Stage 14. Its Stage 12 live comparison and all 13 fictional-address tests stayed inconclusive as expected because it lacks document identity. Firefox 153 and 162 completed the full comparisons. The earlier Firefox save timeout did not recur.

### Failures and retries

- **Chrome for Testing 159** completed 100 cycles, worker shutdown, restart and cached navigation on its first attempt. The independent observer then [rejected an incomplete three-pass result](https://github.com/DJW1080/Transparency-Engine/blob/89f5e6ae5c5c1a646565bd0d7495d0e82e2f5b90/tests/flow_probe.py#L211-L212). The driver returned, but the fixture reports only `null` for a page error. The log does not identify the operation that failed. The Windows retry passed. Five separate Linux runs on Chrome for Testing 159.0.8154.112 each passed 24 observer cases and 21 receiver checks.
- **Both Edge 159 tracks** ran the same browser build. On each attempt, the extension withdrew both findings for the deliberately injected future start. The driver restored the clock, closed that Trace page and [opened a new one for the control](https://github.com/DJW1080/Transparency-Engine/blob/89f5e6ae5c5c1a646565bd0d7495d0e82e2f5b90/tests/stage12.mjs#L278-L283). The browser then reported a request start later than the callback's clock reading. The extension marked the comparison inconclusive and the clean control failed. Current Edge first stopped in quiet period 2 and pinned Edge in quiet period 1. Both stopped in quiet period 1 on the second attempt. A separate Linux run of the same Edge version passed the injected and clean checks.
- **Edge recovery** succeeded on current Edge's third attempt. Pinned Edge again stopped in quiet period 1 on attempt three, then completed the suite on attempt four. Both successful runs withheld the injected findings and passed a fresh comparison. The pinned run also withheld the result after a deliberate timing gap in the digest test. Five loopback probes counted zero future or invalid starts, followed by five successful fresh passes. The separate Linux digest check gave the same result.

The [Stage 14 workflow](https://github.com/DJW1080/Transparency-Engine/blob/v0.14.0/.github/workflows/stage-14-windows.yml) also reported that GitHub ran checkout and setup actions on Node.js 24 because they declared Node.js 20.

**Release assessment** · Keep 0.14.0 as a test candidate under the [Stage 14 release criteria](superpowers/specs/2026-12-20-stage-14-destination-investigation-design.md). The retries show the checks can complete. The logs do not establish why Edge 159 reported future timestamps or why Chrome's observer fixture failed. Both issues remain open.

## Outstanding checks

The hosted tests open the shield in a tab. Physical Windows 11 toolbar, keyboard and screen-reader checks and the [consent-based pilot](stage-14-pilot.md) are pending.
