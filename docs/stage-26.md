# Stage 26 · Keep the open map tied to the right page

An expanded map can stay open in a separate tab while you use a website. Firefox, Chrome and Microsoft Edge now recheck the page when you open a request or drawing report and when the map receives an update or regains focus.

## Try a page change

1. Open the [local test page](stage-22.md#follow-one-request). Select the shield and **Expand**.
2. Request two images on the test page. In the map, choose `127.0.0.1`, select a request and open **Full details**.
3. Leave the details open. Reload the original test page at the same address.
4. Return to the map. **Activity changed** replaces the previous request and its buttons. Choose **Back** to see the new page.

A new document can reuse the same activity number. The map checks the document, tab, hostname, access, protection settings and original row before continuing to display the details. Clearing from another view, losing the selected row from the 200-entry window or failing to read the current state also withdraws the details. Closing the observed tab ends the map.

A newly recorded request on the same page can leave the selection intact. An unfinished request can gain a response or final outcome while you read it. **This host** and **Redirects** reflect the retained rows when the detail was drawn. Reopen **Full details** for the latest count and path. Saved receipts and open export previews remain separate snapshots.

## Clear and Trace

**Clear → Clear activity** checks the reviewed page and protections again before clearing. If they changed, go back and review the current page. Clear covers the current timeline, including new arrivals on that same page. It also revokes the tab allowance. Tab blocks, saved history, exported files and site settings remain.

The **Trace** button checks for an active watch when the map regains focus and before acting. If the label changes, review it before clicking again. A stop request carries the original document's temporary identifier. If the map cannot confirm a stop, open the Trace tab and use **Stop & erase**. Clearing the timeline and stopping a watch are separate operations.

## Reliability checks

The map normally refreshes from browser session storage changes. A failed batch can leave no changed key to notify the map. In that case, the extension sends a local refresh signal containing only the message type. Each open map requests its own tab's state again. The storage warning still applies. Activity lost during an interruption cannot be reconstructed.

The [viewer tests](../tests/stage26-live.test.mjs) check stale rows, late replies, access changes, failed reads and Clear confirmations. The [Firefox](../tests/consent.test.mjs) and [Chromium](../tests/chrome-worker.test.mjs) worker tests simulate recurring storage failures and a new allowance granted after opening Clear. The [installed map exercise](../tests/stage22-review.js) checks navigation with a live request detail open.
