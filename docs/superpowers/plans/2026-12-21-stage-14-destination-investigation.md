# Stage 14 destination investigation implementation plan

> **For agentic workers** — Use superpowers:executing-plans to implement this plan task by task.

**Goal** — Find a repeat, assess the source for a provider and test a reversible change on a live page.

**Architecture** — Share the verified history scan and reuse the existing evidence viewer for a selected match. Keep the live shield separate, deriving its choices from the current tab only.

**Tech stack** — WebExtensions MV3, native JS, IndexedDB, Node, Marionette, Python and Playwright.

**Spec** — [Stage 14 design](../specs/2026-12-20-stage-14-destination-investigation-design.md)

## Global constraints

0.14.0 for Firefox 140+, Chrome and Edge 145+. No added permissions, saved fields, telemetry, automatic site contact or rule changes. Only user-selected local saves, with existing retention and 30 × 200 limits. Preserve signed formats, version floors and Firefox 140's limited live Trace.

## Review focus

1. Two related hostnames stay separate and multiple saves on one page cannot qualify.
2. Changing a nonmatching save invalidates the whole overview, including when returning from details.
3. A reviewed provider is distinct from a suffix rule, recipient or specific operation.
4. Consent and a selected activity cannot survive page replacement or be applied to another row.
5. Cancellation and failure cannot be treated as proof of prevention.

## 1 · Test and implement saved discovery

- [x] Extend tests/stage13-destination.test.mjs and tests/history.test.mjs. Run both with node --test and observe missing discovery.
- [x] Share a single inspection pass in extension/destination-history.js. DestinationHistory.recurring(rows) returns coverage, pageCount and destinations with host, pageCount, matchCount and rowCount. Assert exact counts, order, duplicates, unsupported names, partial saves and full capacity.
- [x] Add SnapshotHistory.recurring({signal}) in extension/history.js with saved-set freshness and expiry. Recheck the whole set at selection and validate the matching positions at opening.
- [x] Run the focused tests and commit.

## 2 · Present discovery and sourced attribution

- [x] Check official documentation for three new exact hosts and exercise them in tests/stage7-directory.test.mjs before updating extension/identify.js. Document dates and limits.
- [x] Test the packaged flow with the five signed saves and no open source. Exercise paging, return focus, invalidation and empty states. Check the control is absent on 0.13.0.
- [x] Update extension/inspector.html, inspector.css, inspector.js and destination-history-view.js. Keep results separate from individual reports and reuse the existing detail renderer. Include a live-page guide and dated references.
- [x] Check no network, printing or access from imports, and commit.

## 3 · Guide a reversible block

- [x] Test selection and stale confirmation in tests/stage11-protection.test.mjs. Exercise cancellation and explicit confirmation with the local shop.
- [x] Add a shield picker in extension/popup-insights.js, popup-insights.css and both popup variants. Show current activity only, require an eligible GET image and fresh confirmation for the exercise, and preserve manual controls and undo tokens.
- [x] Test stock 1/1/1, images 1/0/1, failure wording and no change on cancel. Commit.

## 4 · Qualify local candidates and prepare Windows checks

- [x] Update tests/test_windows.py first. Require a 0.14.0 banner, a distinct Stage 14 marker and safe diagnostic output in tools/windows.py. Add phase diagnostics to tests/firefox.py, stage12.mjs and flow_probe.py. Scope the Windows workflow to Stage 14.
- [x] Update extension/manifest.json, chrome/manifest.json and tests/candidate.py. Build twice with python3 -B tools/package.py for default, --chrome and --edge. Verify against 0.13.0.
- [x] Run node --test tests/*.test.mjs and python3 -B -m unittest discover -s tests -p test_windows.py, lint, packaged Stage 11–14 and regression drivers. Log actual platforms, measurements and any failures.
- [x] Write the walkthrough, privacy changes, validation and pilot. Commit only the Stage 14 files.
- [x] Run all eight hosted Windows configurations and [record each attempt](../../stage-14-validation.md#windows-verification).
- [ ] Complete physical Windows 11 toolbar and screen-reader checks.
- [ ] Conduct the [participant pilot](../../stage-14-pilot.md).
