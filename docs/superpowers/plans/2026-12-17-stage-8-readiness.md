# Stage 8.3 · Pilot and store readiness implementation plan

> For current results, limitations and remaining manual checks, see the [candidate validation record](../../stage-8-validation.md).

**Goal** — Prepare a Windows-tested candidate, assess whether Australian testers understand it and document a submission decision for each browser.

**Architecture** — Test one reproducible candidate per browser. Separate local verification, participant outcomes, store preparation and subsequent store-installed testing. Never substitute a previous release's result.

**Tech stack** — Windows 11 and Linux desktop, Node 22+, Python 3.9+, Playwright, Marionette, Mozilla web-ext, NVDA and Narrator.

**Spec** — [Stage 8.3](../../stage-8.md#83--can-people-use-and-trust-it)

## Global constraints

- Current Firefox, Chrome and Edge plus isolated Firefox 140, Chrome 145 and Edge 145. Use synthetic data and disposable profiles.
- No new browser permissions or automatic reporting. Never publish a profile, participant record, receipt, test marker or signing key.
- Record Pass, Fail or Pending with build, platform, date, reviewer and supporting evidence. Keep pending items visible.

## Review focus

1. A packaged build may differ from the source tested. Rebuild and compare digests.
2. A simulated toolbar may miss permission prompts. Use real Windows toolbar clicks.
3. A cached navigation or background restart can alter protection. Count arrivals at the receiver.
4. Participants may confuse URL observations with delivery. Ask them to explain both cases unaided.
5. A duplicate listing or new add-on ID could break the update path. Resolve identity before packaging an update.

### Task 1 · Qualify the release candidate

**Files and interface** — Modify `extension/manifest.json` and `chrome/manifest.json` to 0.8.0 when integrating. Create `docs/stage-8-validation.md` with one row per browser, OS, version and case. Use the [Windows setup](../../stage-6-validation.md#run-the-suite-on-windows) with the current versioned ZIP.

- [x] Record the open checks as Pending. First confirm the candidate inventory check fails for a missing or altered ZIP in a disposable directory. Compare privileges with v0.7.1 and reject any increase.
- [x] Build twice from the same clean source. Match SHA-256 digests, manifest versions, inventories and package targets. Run the commands below. Commit version changes and the test matrix separately from any eventual release.
- [x] On Linux and hosted Windows, run 100 protection cycles per current browser. On Windows run at least one full scenario pass with one protection cycle on each minimum version in isolation. Expected image arrivals before, during and after a grant are 0/1/0 for Firefox and 0/2/0 for Chrome and Edge. Retest Back, Forward, 204, failures and Clear. Chromium also covered startup and restart. Firefox 140 requires inconclusive comparisons. See the [tested versions](../../stage-8-validation.md#results-by-browser).
- [ ] Click the actual shield in all six Windows configurations and check permission removal and recovery. Exercise controlled sign-in, checkout, media and editing pages, including recovery after disabling a rule. On current versions check keyboard, NVDA, Narrator, 200% zoom, high contrast, narrow layout, visible focus and spoken rule scope. Hold on any inaccessible essential action.
- [x] Verify earlier signed JSON offline, signature tamper rejection and manual deletion in the local drivers.
- [ ] Verify elapsed history expiry and deletion on installed builds. Review all stored data, scopes, network traffic, third-party assets and signing assumptions independently. Require zero unresolved critical or high-impact findings before outside testing. Record failures as regression cases and retest each changed package.

#### Candidate commands

From the project root in a Linux test environment with [browser prerequisites](../../chrome.md#build-and-test). On Windows use the PowerShell test-file expansion and environment settings in the Windows setup above. Run cached restoration checks separately.

```sh
node --test tests/*.test.mjs
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/firefox.py --addon output/transparency-engine-0.8.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
python3 -B tests/flow_probe.py --browser all
```

Require zero failing or skipped mandatory checks. Separate the new 72 packaged pass observations from the 72 independent laboratory cases. The separate test-only POST observer must never appear in a release.

### Task 2 · Run a small comprehension study

**Files and interface** — Create `docs/stage-8-pilot.md` with the participant script, fictional scenarios, opt-out instructions and aggregate scoring template. Keep identifiable recruitment information out of the repository.

- [x] Dry-run the tasks internally. Check both example orders, the no-request control and the distinction between a browser match and receiver confirmation. Record instructions that inadvertently give away an answer, then revise.
- [ ] With recruitment authorised and participant consent, run supervised sessions with 5–8 Australian adults of mixed experience, including accessibility needs. Cover all three browsers. Alternate whether the changing or fixed case comes first.
- [ ] Ask “What changed and which row shows it?”, “What confirms arrival?” and “What remains unknown?” Have each tester retry a blocked image, end the permission, verify an older receipt and delete a saved copy. Ask whether the trace was saved.
- [ ] Record counts of unaided success, help required, incorrect inference and incomplete tasks. Use no real accounts or participant recordings. Discard profiles after each session. Review misleading wording and repeat the task after each correction. Commit only the protocol and non-identifying aggregate conclusions.
- [ ] Record any follow-up as a distinct round. The wider rollout target is at least 9 of 10 completing the core tasks unaided. Five to eight exploratory sessions cannot satisfy that target.

### Task 3 · Prepare three submission packs

**Files and interface** — Create `docs/store/{firefox,chrome,edge}.md` and `docs/privacy.md`. For each pack include publisher access status, package hash, intended audience, listing text, synthetic screenshots, permission explanations, privacy and support links, reviewer steps and hold reasons.

- [x] Check the earlier Firefox 0.1.0 submission and add-on ID before preparing an update. Verify the MIT licensing record and whether a repository licence file is needed. Include build instructions and relevant source for reviewers. Follow [Mozilla guidance](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/).
- [x] Prepare Chrome's single purpose, privacy answers, distribution selection and test instructions against the [Chrome Web Store checklist](https://developer.chrome.com/docs/webstore/publish).
- [x] Check the Edge manifest branding, Partner Center access prompt, proposed availability, privacy responses and listing against [Microsoft's steps](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension). Sign-in and publisher identity remain pending.
- [ ] Have a reviewer follow each pack from a clean profile. Record **Ready for submission**, **Hold** or **Pending** per browser, with evidence. Commit the reviewed public documentation. Keep store credentials, private notes and personal data out of Git.
- [ ] Treat submission, approval and installed-build verification as separate later decisions. Once signed packages exist, retest install, upgrades where available, settings and local history, existing receipt verification, expiry, uninstall and recovery before recommending wider deployment.
