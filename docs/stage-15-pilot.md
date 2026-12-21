# Stage 15 · Desktop pilot

**Planned checks** · [Build and example](stage-15.md) · [Automated coverage](stage-15-validation.md)

## Physical Windows 11 check

Use separate, disposable Firefox, Chrome and Edge profiles. Record the Windows build, browser version, candidate hash and pass or fail for each task. Use the real toolbar and a keyboard. Keep sync and autofill off. Use only fictional sites and receipts.

1. Open the Inspector from the toolbar. Save the [two local pages](stage-15.md#try-two-local-pages) and reach the same request group by both saved-search routes.
2. Use Tab, Shift+Tab, Enter and Space. Check that opening a count announces the outcome, group, row count and expanded state. Check the status is spoken once with a screen reader. Follow a row, return, close and verify focus at each step.
3. Check long names at 320 CSS pixels and 200% browser zoom. Text must wrap. Verify that the original evidence table can be scrolled by keyboard. Check the selected count without relying on colour.
4. Check actual print preview and an exported receipt for private search data. Reopen an imported receipt and the standalone viewer. Neither should offer this review.
5. Delete a save in another Inspector while the evidence is open. Verify withdrawal and the spoken explanation. Reopen history, check the new totals and remove the remaining exercise data.

Stop on an incorrect row, a stale result, a disclosure or an inaccessible step. Record the failing task and browser, then correct and repeat it before participant testing.

## Comprehension with fictional data

Invite 5–8 consenting Australian adults with varied technical experience. Rotate browsers. Explain the voluntary tasks, the option to skip or withdraw before aggregation, and the anonymous totals. Use a prepared, disposable test profile with the [five fictional saves](../tests/stage13-fixture.js) from the packaged test. The facilitator should confirm four verified saves and one unavailable save, then close the results before starting. Keep test fixtures out of personal profiles.

Ask the participant to think through each task without suggesting an answer. Record only aggregate counts. Do not collect names, personal browsing information, recordings, screenshots or individual responses.

| Task | Unaided | With help | Incomplete | Skipped |
| --- | --- | --- | --- | --- |
| Find a destination seen under two different page hostnames. | | | | |
| Show which page had the failed image and open the original row. | | | | |
| Return to the same result and find the three completed images. | | | | |
| Explain what a completion, a failure and an HTTP status establish. | | | | |
| Identify the missing information and explain the partial and excluded saves. | | | | |
| Explain why adding the observations to the outcomes would double count. | | | | |
| Close the review and remove the exercise data. | | | | |

The facilitator checks for **other.test → Receipt 7 · Row 5**, three HTTP 200 rows on **shop.test**, unknown send and response stages, incomplete coverage and possible overlap. Stop immediately on withdrawal or exposure of personal information. Explain any misunderstanding before the participant leaves. Confirm consent to include anonymous totals and discard the test profile.

If anyone treats failure as proof of prevention or completion as proof of delivery, revise the wording and repeat the exercise before expanding the pilot.
