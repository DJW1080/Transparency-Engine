# Stage 16 · Can people explain the difference?

**Proposed pilot, no sessions conducted** · [Design](superpowers/specs/2026-12-22-stage-16-destination-review-design.md) · [Build and verification checklist](superpowers/plans/2026-12-22-stage-16-destination-review.md)

## Aim

Check whether someone can compare one destination, verify a row, explain uncertainty and make one intended change in the correct tab. The participant exercises below need a Stage 16 test build. Hosted tests open the shield in a tab. They cannot answer these usability questions.

## Prepare the exercise

Use a fresh disposable profile for each participant, with sync and autofill off. Use only the extension under test, local servers and fictional data. Keep personal sites closed. Have the facilitator prepare these examples and close the results before handing over.

1. In an empty installed Inspector, use the test harness's [five fictional saves](../tests/stage13-fixture.js) with the correct browser label. Confirm four verified saves and one unavailable. Leave the Inspector at Local history. Do not install test code in the distributed package.
2. Use a separate disposable example for the mixed rows on `first.test`. Prepare the test data from `mixed(browser)` before its automated clicks and cleanup. Keep the example distinct from the five saves so their totals do not change. Use the isolated fixture helper `stage13.seedMixed(browser)` for this step.
3. For live rules, use the [local controls exercise](stage-16.md#review-two-live-controls). Create a block on its harmless empty POST to `127.0.0.1`. In Strict mode request one image from the same destination. Create the GET image allowance from that row just before the exercise. Do not reload or request another image. Check both controls are present. If the Firefox allowance ends during setup, recreate it and restart that task without a penalty.
4. Keep the participant prompts separate from the answer key. Close all profiles and stop the server after each session. Never ask anyone to reproduce a purchase, sign-up or form submission.

## Physical Windows 11 checks

Before inviting participants, run every check below on Firefox, Chrome and Edge using the real toolbar. Record the Windows build, browser version, package SHA-256, input method, screen reader and pass or fail per task. Keep this technical record separate from participant results.

- [ ] Use only the keyboard to open the Inspector, reach the same page through both destination routes, select A and B, switch their order and inspect an original row. Verify Back restores focus to the initiating button. Check collapsed states and that a status is spoken once.
- [ ] Check long hostnames at 320 CSS pixels and at 200% zoom. Verify A and B stay distinguishable when stacked. Confirm the evidence table scrolls by keyboard. No result should depend on colour.
- [ ] Delete a different save in a second Inspector mid-comparison. Check the result disappears with a spoken explanation. Repeat for expiry and close. Check print preview, exported JSON, imported receipts and the standalone viewer for comparison data.
- [ ] Open the shield with just an allowance, with both controls and with neither. Test expiry, revoke, remove, a site change, Back, focus recovery and the separate guided Undo. Verify that a rule replaced while the view is open cannot be removed by an old button. Compare a second tab before and after.
- [ ] Confirm dynamic updates leave focus usable. Do not announce every second of the Firefox countdown. Check keyboard access to refresh on an unavailable read and verify closing the shield clears any review state.

Stop on incorrect evidence, unintended changes, disclosure or an inaccessible step. Fix and repeat affected checks before participant testing.

## Participant prompts

Invite 5–8 consenting adults in Australia with varied technical experience. Rotate the primary browser across participants so all three are represented. Offer their usual accessibility settings. Explain that the exercise tests the extension and that participants may skip any task or stop. Obtain consent before starting and again before adding their tallies to totals. Keep only anonymous aggregate counts. No names, raw answers, screenshots, audio, video or personal browsing information.

Read each prompt as written. Give the person time to explain their reasoning. If they request help, offer one navigation hint and mark a successful attempt **With help**. Do not supply the answer. If the test setup fails, correct it and retry the task. Respect withdrawal and discard unaggregated marks.

| Task | Unaided | With help | Incomplete | Skipped |
| --- | --- | --- | --- | --- |
| 1. What changed for media.test on shop.test between saves 9 and 12? Show how you know. | | | | |
| 2. Open the original evidence for the second image in save 9. What limits the comparison? | | | | |
| 3. Compare 12 with 13. How does save 13 differ from save 14 as evidence about media.test? | | | | |
| 4. In the other example, what can you tell about the failed POST and the cached redirect? What remains unknown? | | | | |
| 5. On the local page, what controls are in effect in this tab? What might happen if the image is requested twice? | | | | |
| 6. End the temporary allowance while keeping the other control. Show that the change worked. | | | | |
| 7. Remove the remaining tab block and the exercise saves. Which actions changed a live rule? | | | | |

## Facilitator answer key

1. Receipt 9 has two GET image rows, receipt 12 has one. All three show completed HTTP 200. Completion alone cannot establish what reached a destination.
2. Receipt 9, row 4. The first image is row 2. Coverage is partial, times overlap and no send or response flags appear. The saves cannot establish that traffic halved or identify a cause.
3. Receipt 13 verified and has no exact match. Its `sub.media.test` row belongs to a different hostname. Receipt 14 could not be verified. Neither establishes that nothing was sent.
4. `first.test` row 2 failed after preparation and a response signal. Some data may already have left. Row 1 records one cached HTTP 307 redirect. The cache observation is about that same row. Payload, recipient and subsequent handling are unknown.
5. A POST block and GET image allowance can coexist. Firefox allows the next matching GET for at most 60 seconds. Chrome and Edge can allow repeated matching third-party GETs. These settings cannot promise a successful load.
6. Verify the POST block remains and the grant is gone. If the Firefox grant expires before they can revoke, reset once to test intentional revocation. Record a repeated inability to complete as incomplete.
7. Removing a block restores normal evaluation. Deleting receipts leaves live controls alone. Confirm cleanup in all profiles.

## Decision after the pilot

For each task require at least five attempts and at least **80% unaided**. Divide unaided successes by unaided, assisted and incomplete attempts together. Report skips separately. Four of five qualifies, four of six does not. Too few attempts means insufficient evidence. Report counts and browser coverage without identifying people. Do not infer population-wide success from this small exercise.

A single dangerous misunderstanding overrides the percentage. Examples include treating failure as proof of prevention, completion as confirmed delivery, zero as proof of safety, a repeated allowance as one-use or a historical selection as a live setting. Stop an unintended change immediately. Explain the limits before the person leaves. Revise the affected interaction and retest before recommending broader use. Keep first and repeat totals separate.
