# Stage 6 verification and pilot plan

## Local checks on 16 December 2026

Use the [walkthrough](stage-6.md) to interpret the observations. These tests used synthetic data, local receivers and disposable Linux profiles. The minimum-version runs used earlier browser releases only for the controlled test pages.

| Desktop browser | Full run | Minimum major version check |
| --- | --- | --- |
| Firefox | 162.0.1 | 140.0 |
| Chrome for Testing | 151.0.7922.34 | 145.0.7632.117 |
| Microsoft Edge | 159.0.4402.55 | 145.0.3800.82 |

- The Node suite covers redaction, exact endpoint rules, opt-in scope, query classification, timing, redirection, policy, expiry, concurrency, signatures, alias review and packaging. The 90 tests passed.
- Each full browser run exercised 100 protection cycles. Under Strict, the local image server recorded zero arrivals before an exception, one in Firefox or two in Chrome and Edge during the exception, then zero after consumption or revocation. The minimum-version check repeats one cycle and the integration scenarios.
- The new tab rule was checked against the receiver in Standard mode. A matching image failed while the rule was active and resumed after removal. The Chromium runs exercised a different resource type and worker suspension. The ordinary timeline and signed receipt exclude the live flags, test address and request paths.
- All three current browsers ran the separate synthetic flow experiment. Each passed 24 cases with 21 receiver observations. The separate test observer sees the synthetic POST body. The distributed extensions do not have this test observer.
- The inspector tests exercised opt-in save, reopening and deletion. The alias tool compared a manual note with a same-site signed file. The live example differentiated the unrelated counter from the exact synthetic address received by the local fixture. The audio signal came from a silent buffer.
- The package manifests were compared with 0.5.0. Only the version changed. The final archives were compared byte for byte with the builds tested in an isolated copy.
- The desktop runners exercise the popup as a tab. A separate programmatic toolbar check opened the actual extension popup in Chrome for Testing and Edge, confirmed an image block and checked that the confirmation controls did not cover the preceding warning. A genuine toolbar click and its permission flow still need manual testing. Chromium tab-wide match counts were unavailable from automation. The test used the receiving server to measure protection.
- During development an initial Chrome 145 run stalled at restart. The independent rerun passed the restart check. This does not measure reliability over many browser restarts.

## Accessibility

A Chromium development build was reviewed at 360 × 760 and 1060 × 900 using axe-core 4.14.1, keyboard input and width checks. The eight views were popup home and detail, expanded inspector with history, deletion dialog, trace options, live comparison and details, sender notes and receipt comparison. The initial review found a keyboard-inaccessible scroll area and a heading issue. After the fixes, the sweep reported no violations under the selected WCAG A, AA and best-practice checks. Manual keyboard checks covered Tab, Enter, Space, Escape and focus after opening a comparison. This is a limited automated and keyboard review. A screen-reader review and testing with people are still needed.

## Run the suite on Windows

Use a clean Windows test account, a local copy of this project, Python 3.9+, Node 22+, desktop Firefox and Microsoft Edge. Run the commands from the project root in PowerShell. Install Playwright and its test browser in the test checkout following the [Chrome test setup](chrome.md#build-and-test). Set the Firefox and Edge paths to the installed executables if they differ.

```powershell
$env:PYTHON = (Get-Command python.exe).Source
$env:FIREFOX = Join-Path $env:ProgramFiles 'Mozilla Firefox\firefox.exe'
$env:MSEDGE = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
$tests = Get-ChildItem tests -Filter '*.test.mjs' | Select-Object -ExpandProperty FullName
node --test $tests
python tools/package.py
python tools/package.py --chrome
python tools/package.py --edge
python -B tests/firefox.py --addon output/transparency-engine-0.6.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
python -B tests/flow_probe.py --browser all
```

Record each command's exit status, OS version, build hash, browser version and observed discrepancy. The browser runners create disposable profiles. The Firefox test harness enables local automation in its test process. Run only on a trusted development machine. Do not upload user profiles or real receipts.

## Checks still needed before wider distribution

| Check | Procedure and acceptance |
| --- | --- |
| Actual Windows toolbar | Use a clean profile with current Firefox, Chrome and Edge. Repeat on the minimum releases in isolation. Open the shield by hand, withhold and restore site access, check the warning, select the block and test removal. Confirm real toolbar match counts where available or a clear unavailable state. |
| Store builds | Repeat against the signed Firefox and installed store packages when available. Verify prompt text, update from the prior release, offline verification of an earlier JSON receipt, local history expiry and uninstall behaviour. A local ZIP cannot establish store acceptance. |
| Screen readers and scaling | Check NVDA and Narrator, keyboard only, zoom at 200% and high contrast. Check the exact host and method are spoken, controls remain reachable, confirmations announce their scope, the table scrolls and focus returns to the initiating action. |
| Compatibility | Use controlled sign-in, form validation, audio editing, image editing and background measurement examples. Record false positives, unsupported events and breakage separately. Stop the trace, reload and check recovery. No real accounts, passwords or payments are needed. |

## Australian user pilot

Recruit consenting Australian adults with a mix of technical experience and accessibility needs. The proposed first round is five to eight participants. Use throwaway profiles and only the synthetic fixture. No inbox access or personal information is needed. Record anonymised task outcomes and confusion points. Avoid collecting screenshots or signed browsing histories from participants.

1. Show both email cases in alternating order. Ask what the extension observed, which party confirmed delivery and what the user still cannot tell.
2. Ask whether a silent audio read means the page identified them. Ask them to find the suggested provider and explain how certain that identification is.
3. Ask them to block a matching image in one tab, predict which requests can still pass, then restore the image. Check that they understand the difference between a monitoring choice and permission to send.
4. Ask them to choose retention, reopen a snapshot, explain the gaps and delete it. Check whether they expect the trace to be saved automatically.
5. Give them a fictional alias and two signed test cases. Ask what a sender-host match proves and what additional evidence they would seek.

Record completion without help, incorrect inferences and unclear wording per task. Any mistaken claim of proven disclosure, consent, fingerprinting or resale should trigger a copy or design review and another round. These are proposed study tasks. No participants have been contacted and no outcomes are claimed.
