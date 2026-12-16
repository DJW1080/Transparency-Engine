# Desktop verification sheet · 0.8.0

**Pending manual work** · Use one fresh copy per operating system, browser version and reviewer. Keep working notes private. Publish only a non-identifying summary of results and defects.

| Record | Value |
| --- | --- |
| Date and reviewer role | |
| Windows edition, build and display scaling | |
| Browser name and exact version | |
| Install source, candidate SHA-256 and profile type | |
| Input method, assistive technology and version | |
| Result, blocking defect and retest date | |

## Set up

1. Match the browser-specific ZIP against the [candidate fingerprints](stage-8-validation.md#package-verification) with `Get-FileHash <file> -Algorithm SHA256`. Stop for a mismatch. Use current Firefox, Chrome and Edge on Windows 11. Exercise historical browsers only on isolated disposable systems with loopback examples.
2. Load the candidate using the [Firefox](../README.md#firefox-080), [Chrome](../README.md#chrome-080) or [Edge](../README.md#microsoft-edge-080) instructions. Use an empty, unsynchronised profile. Pin the shield. Record the website access prompt before granting access.
3. Run `python -B tests/fixture.py` in the project directory. Open [the local image page](http://localhost:8765/) and [the repeat exercise](http://localhost:8765/repeat). Start each case at the actual toolbar button. Keep the receiver count visible separately. Leave this server running until all the checks are done. Use fictional inputs only.
4. In a second terminal run `python -B tests/practice/server.py`. Open [Check site recovery](http://localhost:8766/) in another tab. It uses a fixed fictional account and draft, a simulated order and a one-second video. No real credentials, payments or personal text are needed.

## Functional checks

For each row record **Pass**, **Fail** or **Pending**. Use a separate defect reference for a failure. A blank cell means the check has not run.

| Action | Expected observation | Result |
| --- | --- | --- |
| Open the shield on each page, switch tabs, reopen and return | The timeline belongs to the selected page. Closing and reopening the popup does not silently change the site or mode. | |
| In Standard click **Request the image**. Repeat in Strict | One new arrival, then zero. Check the reason. In Chromium a failed request alone cannot establish what blocked it. | |
| Inspect the failed GET and authorise a retry. Retry, then end access and try again | Firefox allows one matching request. Chrome and Edge allow repeated matches until revoked. A later retry reaches the receiver zero times. Check another tab stays protected. | |
| Restore Standard, request an image and block its matches in this tab. Repeat the request. Open the repeat exercise in that same tab, go Back and retry the image | The scoped block prevents matching arrivals before and after Back. Remove it and verify the image returns. Check the site, host, method and type in the confirmation. | |
| Revoke site access while tracing, then restore access and reload | The old watch ends and its values disappear. Coverage gaps are visible. A new watch works after access returns. | |
| Follow the [changing and fixed examples](tracing.md#repeat-a-test-with-two-fictional-addresses), leaving the server running after **Stop & erase** | Check the middle row and the receiver separately. Firefox 140–152 must stay inconclusive. A URL match alone cannot confirm delivery. | |
| On the image page request an image. Use **Inspect → Save to history**. Block matching images in that tab. Start a new **Repeat a test** there, choose **Clear rows**, then **Stop & erase**. Return to the image page and use **Clear** in its shield | The next pair changes, the five-minute deadline is preserved and Stop erases the live view. Earlier saved history and tab blocks remain. Check the warning if Stop cannot be confirmed. | |
| Remove the tab block, request an image again and open **Inspect**. Filter away a finding, then select its link | Filters reset. Focus lands on the first original row in that finding. **Clear filters** restores the full table. The same row numbers appear in print. | |
| Export and reopen a synthetic signed file offline. Change a host in a copy and reopen | The original verifies. The edit fails and no previous findings remain. Verify an older signed file too. | |
| Save two snapshots for one day. Delete one manually. For persistent installs, restart. Check the other copy before and after expiry | The remaining copy is available before expiry and removed on the next history check after expiry. Deletion leaves exported copies unchanged. Firefox temporary add-ons unload on restart. Check expiry in the same session there and leave restart pending for a signed install. | |
| On [Check site recovery](http://localhost:8766/), remove any localhost rules, tab blocks and exceptions. Use the shield to set Standard, Strict and then Standard again, pressing the indicated page button once at each step. Keep the same tab open | The local control always succeeds. Simulated sign-in, checkout, video and saving fail only in Strict. The edit survives and the last step confirms recovery. Record any unexpected breakage. | |

## Accessibility pass on current browsers

Use keyboard alone first. Then repeat separately with NVDA and Narrator. Include 200% zoom, high contrast and a narrow window. Record the exact label or announcement if something is confusing. Keep personal text, generated addresses and files out of the report.

- [ ] Reach the shield and all essential controls without a pointer. Tab order is predictable and focus remains visible.
- [ ] Check announcements for the active site, mode, scope, duration, rule confirmation and end of permission.
- [ ] Reach each pass, select and copy the fictional address, start and end, hear the result, select a linked row and hear its outcome.
- [ ] Find the coverage warning before interpreting the findings. Navigate to an original row and return to the full list.
- [ ] Verify, save and delete an example receipt. Confirm errors and success messages are perceivable without relying on colour.
- [ ] Confirm every essential action is reachable without horizontal page scrolling. Check keyboard scrolling inside wide evidence tables.

Stop an outside pilot for a missed block, stale grant, exposed test value, incorrect verdict, wrong row link or inaccessible essential action. Record the affected configuration and repeat the failed task after repair. At the end restore Standard, stop both servers with Ctrl+C, clear the clipboard and discard profiles and test files.
