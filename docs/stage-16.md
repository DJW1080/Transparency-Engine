# Stage 16 · What changed at this destination?

**0.16.0 desktop pilot** · [Checks and hashes](stage-16-validation.md) · [Privacy](privacy.md) · [Pilot guide](stage-16-pilot.md)

Use **Inspect** to compare earlier observations. Open the shield on the actual page to review controls that apply now. The two tools work independently.

## Install in a separate profile

Turn off sync and autofill. Start in Standard mode with site access for the exercise. Keep other websites closed. Changing protection mode affects every tab in this profile.

On Firefox desktop, [install the signed extension from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/). For a temporary Firefox installation or manual testing on Chrome and Edge, use the unsigned ZIPs below.

| Browser | Load the test build |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.16.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and choose the ZIP. Restarting Firefox removes the temporary installation. |
| [Chrome 145+](../output/transparency-engine-0.16.0-chrome.zip) | Extract into an empty folder. Enable **Developer mode** at `chrome://extensions` and choose **Load unpacked**. |
| [Microsoft Edge 145+](../output/transparency-engine-0.16.0-edge.zip) | Extract into a different empty folder. Enable **Developer mode** at `edge://extensions` and choose **Load unpacked**. |

Firefox 140 supports the full saved comparison. The [separate live action check](stage-12.md) has limited results on Firefox versions without document identity.

## Compare one image with two

1. In the project folder run `python3 -B tests/fixture.py`. Open the localhost address it prints. This page and its image server both run on your computer.
2. Choose **Request the image**. Once the page reports the result, open the shield, select **Inspect** and **Save to history**. Note the save number.
3. Reload the original page. Choose **Request two images together** and save this page through **Inspect** again.
4. In the Inspector expand **127.0.0.1**, select **Find in saved receipts**, then **Compare two saves** under **localhost**. Choose the first save for A and the second for B. Compare them.
5. Find **GET image**. Expect one recorded row in A and two in B. Choose a positive count, then a receipt and row. Read the browser observation and the limits beside the original evidence. **Back to results** returns to the selected row button.
6. Close the search. Remove the exercise saves from **Local history**. Stop the server with Ctrl+C when finished.

A second route starts with **Local history → Find recurring destinations**. It needs a destination seen under at least two different page hostnames. Once you choose a destination, each pair still uses one exact page hostname. [Try two local pages](stage-15.md#try-two-local-pages) to explore that route.

## Interpret a difference

The [fictional example](../tests/stage13-fixture.js) records the exact destination `media.test` on `shop.test`.

| Save | What the browser recorded |
| --- | --- |
| 9 | Two completed GET images with HTTP 200, rows 2 and 4. Coverage is partial. |
| 12 | One completed GET image with HTTP 200, row 3. Its time range overlaps save 9. |
| 13 | No exact match. Its request to `sub.media.test` belongs to a different hostname. |
| 14 | Unavailable because the signature did not verify. This save cannot be selected. |

In this example B has one fewer recorded row than A. There is no reliable percentage reduction in traffic. Two saves may include the same activity. The page hostname alone cannot identify an account or a particular page. A and B follow the order you chose.

Within a group, an HTTP 404 differs from 200 even if both requests completed. A cached redirect contributes one outcome and one cache observation. Other observations can overlap. A missing send or response signal leaves that stage unknown. A failed POST can still have a response signal, and some data may already have left. The extension cannot see message contents or establish what anyone received or kept.

Each side must be a different verified save and at least one must contain the destination. If a save changes or expires, reopen the search. [How the signed evidence is checked](receipts.md).

## Review two live controls

Use only the local test page above. Start in Standard mode on a fresh page. Avoid repeating a real submission to test a rule.

1. Select **Send an empty test POST**. In the shield choose the POST to **127.0.0.1**, review **Block in this tab** and confirm.
2. Switch to Strict and confirm. Select **Request the image** on the same page. Open its GET image entry in the shield. In Firefox choose **Allow once**. In Chrome or Edge choose **Allow in this tab** and confirm.
3. Open **Tab protections**. Check the two entries for the same destination. The POST block applies to a different method and resource type from the GET allowance.
4. Choose **Revoke allowance** and check the POST block remains. Choose **Remove block** to return to normal evaluation. Restore Standard, close the tab and stop the test server.

![Chrome shows a POST block and a separate GET image allowance for the same destination in one tab.](screenshots/stage-16-protections.png)

Firefox covers the next matching GET for up to 60 seconds. Chrome and Edge can allow repeated matching third-party GETs on return visits, including page subdomains. Tab blocks survive navigation, clearing activity and mode changes. They end when removed, when the tab closes or when the session ends. They cannot take back information already shared. A stale control requires a fresh review. If the extension cannot confirm a change, refresh and check the current rules before taking any further action.

**Could not check** means the extension cannot confirm that section. Choose **Refresh** to try again. If Chrome or Edge reports an unknown protection mode, you can still revoke an allowance or remove a block when the browser can verify that specific rule.
