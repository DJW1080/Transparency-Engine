# Stage 15 · Check what happened to a request

**0.15.0 unsigned desktop candidates** · [Validation and hashes](stage-15-validation.md) · [Privacy](privacy.md) · [Pilot](stage-15-pilot.md)

When the same destination appears in several receipts, you can now check which pages recorded a failure, a redirect or a response. Each count leads back to the original signed observations. The review runs on your computer without visiting the destination.

## Install in a test profile

Start with a separate profile, sync and autofill off, Standard protection selected and site access granted for the exercise. Use the package for your browser.

| Browser | Install |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.15.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restart removes the temporary installation. |
| [Chrome 145+](../output/transparency-engine-0.15.0-chrome.zip) | Extract to an empty folder. In `chrome://extensions` enable **Developer mode** and **Load unpacked** from that folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.15.0-edge.zip) | Extract to a separate empty folder. In `edge://extensions` enable **Developer mode** and **Load unpacked** from that folder. |

The saved review works on Firefox 140. For the separate live action comparison, use Firefox 153 or later.

## Try two local pages

1. Follow the [two-page exercise](stage-14.md#find-a-repeat-without-knowing-its-name) with the Stage 15 build. Save the image page and the fictional shop in the same test profile. No blocking test is needed.
2. From **Inspect → Local history → Find recurring destinations**, choose **127.0.0.1**. The two page names in this exercise both point to this computer. Anyone looking at the screen can see saved site names.
3. Select **Review request evidence**. Find the **GET image** group for **localhost**. Choose a browser outcome and then a **Receipt · Row** button. Check the recorded status and any send, response or cache observation.
4. Choose **Back to results** to return to that button. Check the other page. You can page through up to 20 groups or 20 row references at a time.
5. Close the search. Remove your two saves in **Local history** and stop both servers.

**Already know the destination?** Expand it in a live or saved Inspector snapshot and choose **Find in saved receipts → Review request evidence**. This route works with one matching saved page. The live snapshot contributes rows only if you saved it. If nothing matches, check the exact hostname and the number of verified saves. A missing match cannot rule out earlier activity.

## Follow a failure to its source

Here is a separate [fictional five-save example](../tests/stage13-fixture.js). The browser recorded four rows for `media.test` in three receipts across two page hostnames. The eight rows for `sub.media.test` belong to a separate destination.

![The failure on other.test opens Receipt 7, Row 5. The three completions are on shop.test.](screenshots/stage-15-evidence.png)

| Page and request | Choose | Original positions | What you can check |
| --- | --- | --- | --- |
| other.test · GET image | **Failed 1** | Receipt 7, row 5 | The browser recorded a failure. Data may already have left. |
| shop.test · GET image | **Completed 3** | Receipt 12, row 3 and receipt 9, rows 2 and 4 | These three rows each show HTTP 200. Other completions can include HTTP errors. |

Read **4 of 5 receipts checked** before drawing conclusions. One save failed verification. Receipt 9 has partial coverage. The time ranges overlap, so separate saves may describe the same request. None of these four rows has a recorded send or response signal.

## Read the two sections separately

- **Browser outcomes** add up to the matching row count. Each row is completed, redirected, cached, failed, cancelled or unconfirmed. A redirect chain can contribute several rows. Unconfirmed means the final outcome is unknown.
- **Other observations** can overlap. A failed POST may also show **Prepared to send** and **Response started**. A cached redirect appears once under **Redirected** and also under **Cache reported**. Preparation cannot establish transmission. A response can come from an intermediary or a local cache.
- **No send or response signal** means neither signal was recorded. Older saves may lack both fields. You cannot infer that the request stopped.

## What the check establishes

The Inspector verifies each save against its included key and counts the newest verified copy of each checkpoint. It checks all saves again before displaying a selected row. If a receipt changes, expires or is deleted, reopen the search. A save number and expiry are local labels outside the signature.

The breakdown stays in the installed Inspector. Closing the search discards it. It never changes a rule, extends retention or adds a field to a receipt. Imported files and the standalone viewer cannot open it. It cannot establish which data reached a server, who received it, why a request occurred or what happened later. A dated provider reference describes a directory association. Opening a source link visits that external site.
