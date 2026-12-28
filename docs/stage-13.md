# Stage 13 · Where else did I see this destination?

**0.13.0 unsigned desktop builds** · [Checks and package hashes](stage-13-validation.md) · [Privacy](privacy.md) · [Pilot guide](stage-13-pilot.md)

## Install for testing

Use an empty test profile with sync and autofill off. Allow site access for the local example and leave protection in Standard mode.

| Package | How to load it |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.13.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting removes the temporary add-on. |
| [Chrome 145+](../output/transparency-engine-0.13.0-chrome.zip) | Extract the ZIP to an empty folder. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select that folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.13.0-edge.zip) | Extract the Edge ZIP into its own folder. In `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select that folder. |

## Try two pages on your computer

1. From the project folder run `python3 -B tests/fixture.py`. Open the local address it prints. Choose **Request the image** once and wait for the result.
2. Open the shield and choose **Inspect**. With **Keep for** set to **1 day**, select **Save to history**. Anyone using this profile can read the save.
3. In a second tab, open the same address with `localhost` replaced by `127.0.0.1` and `/cacheable` as the path. For example, `http://localhost:43210/` becomes `http://127.0.0.1:43210/cacheable`. Use the port your server printed. Choose **Request the image** once, then **Inspect** and **Save to history** again.
4. Under **Destinations**, expand **127.0.0.1**. Choose **Find in saved receipts** when it is safe to show the other saved site names on screen. Expect two page hostnames. Both names in this example lead to your own computer.
5. Open the receipt for **localhost** and choose a row number. Check the method, browser outcome and time. **Back to results** returns to that receipt. **Close** returns to the original destination and leaves your filters intact.
6. Open **Local history** and delete the two test saves. Stop the server with Ctrl+C. Discard the test profile when finished.

If you skip saving the second page, its destination can still start a search. Only saved records contribute to the counts. The search stays in this profile and covers up to 30 unexpired saves. You can keep each snapshot for 1, 7 or 30 days. Closing the search clears its results. Changing the saved set invalidates them. You can start the search again after reviewing the change.

## Read a result

![Fictional example showing four rows in three saved receipts on two page hostnames](screenshots/stage-13-destination.png)

In this separate fictional example, five records were saved. Four passed the checks. Three of those include a request to **media.test**. The fourth contains only **sub.media.test**, a different destination. One receipt has partial coverage, and the fifth receipt could not be verified. The four matching rows are references to observations.

- **Page hostnames** group records by where the observation was made. Even two completely different names can serve the same organisation.
- **Receipts** count each verified checkpoint once. Saving two overlapping snapshots can include the same activity twice. For a repeated checkpoint, the newest valid save supplies the reference.
- **Rows** include each redirect step, cached response, failure and unfinished attempt. Some row numbers belong to other destinations or page signals. A failed request may already have reached a server. These counts cannot establish visits, delivery, tracking or later use.

A search uses the exact request hostname, ignoring case and a final dot. It checks every saved row, independent of the open inspector's filters. A page name, initiator or company label alone cannot match. **No matching rows** applies only to the records checked. An unreadable receipt, partial coverage or an expired save can leave gaps.

Use [Compare receipts](receipts.md#compare-receipts-in-090) for changes between visits to the same site. Use [Check one action](tracing.md#check-one-action) for a live observation. Neither adds evidence to this search.
