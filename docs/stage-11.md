# Stage 11 · Check a tab block

**0.11.0 desktop development builds** · [Privacy and storage](privacy.md) · [Validation record](stage-11-validation.md) · [Pilot guide](stage-11-pilot.md) · [Receiver lab](receiver-lab.md)

Start in the shield before entering details. Choose a request to see its destination, the browser's observations and what the request could reveal. To limit a repeat, review the proposed rule. A tab block affects future requests and cannot take back information already shared.

## Install for testing

Use an isolated desktop profile with synchronisation and autofill turned off. These are unsigned development packages. The extension needs website access to observe HTTP and HTTPS activity. Its permissions and signed receipt format have not changed since 0.10.0.

| Browser | Local package | How to load it |
| --- | --- | --- |
| Firefox | [Firefox ZIP](../output/transparency-engine-0.11.0-firefox.zip) | Open `about:debugging#/runtime/this-firefox`. Choose **Load Temporary Add-on** and select the ZIP. Use Firefox 153+ for document identification in Trace. Restarting unloads the extension. |
| Chrome | [Chrome ZIP](../output/transparency-engine-0.11.0-chrome.zip) | Extract into an empty folder. Open `chrome://extensions`, enable **Developer mode** and **Load unpacked**. |
| Microsoft Edge | [Edge ZIP](../output/transparency-engine-0.11.0-edge.zip) | Extract into a different folder. Open `edge://extensions`, enable **Developer mode** and **Load unpacked**. |

## Try the fictional shop

From the project folder, run `python3 -B tests/stage11.py --serve`. Open the temporary local link it prints once, in a fresh profile with **Standard** selected. Leave the server running. Each stock check requests one optional image from another host on this computer, then looks up stock at the shop.

1. Choose **Check stock**. Open the shield, select the **127.0.0.1** image request and read **What it could reveal**. The activity ID identifies the row on this page.
2. Choose **Block in this tab**. Read which requests this would affect, then confirm. Return to the shop and check stock again on the same page. Never replay a payment, sign-up or form submission as a test.
3. Reopen the shield. Choose **Selected** and **Block on** in turn to see the original row and the latest matching row. Select **Back** after each. A number in brackets indicates multiple matches. Other actions on the page may have produced them.
4. Choose **Undo block**. Check stock once more, then open **After undo**. Compare all three browser results with **Image arrivals** in the shop. Choose **Done** to dismiss the comparison.
5. Close the test tab and stop the server with Ctrl+C. Restart it for a new exercise. Opening the HTML directly cannot run the receiver.

| Attempt | Firefox | Chrome and Edge | Image arrivals at the test server | Stock result |
| --- | --- | --- | --- | --- |
| Selected | Completed | Completed | 1 | In stock |
| Block on | Cancelled | Failed | 0 | In stock |
| After undo | Completed | Completed | 1 | In stock |

The last two columns describe this controlled exercise. Firefox reported cancellation under a tab rule. Chromium cannot attribute a failed row to a particular rule. **Only the local receiver counted arrivals.** A real server can read a request and close the connection without replying. A missing match can mean there was no retry, a cache was used, a different request was made or observation was incomplete.

### Reading the shield

These screenshots show the packaged Chrome popup on the local exercise. The buttons open the underlying rows. The coverage warning remains visible because this run had partial page history.

<p>
  <img src="screenshots/stage-11-block.png" width="370" alt="Tab block added. The selected image completed and a later image failed. The shield explains delivery is uncertain.">
  <img src="screenshots/stage-11-undo.png" width="370" alt="After undo the next matching image completed. Both earlier results remain available.">
</p>

## What changes when you choose a rule

- The rule covers the selected HTTP method, resource type and exact destination host across HTTP and HTTPS, including other paths and ports. It applies while visiting the selected site in this tab. Chrome and Edge also include its subdomains. It has priority over allowances. Blocking a useful resource may break the page.
- A change to **Standard** or **Strict** asks for confirmation because it affects every tab and ends temporary allowances. Firefox's **Allow once** covers a matching GET for up to 60 seconds. Chrome and Edge's **Allow in this tab** can cover repeated matching GETs. Undoing a block never creates or restores an allowance.
- The shield compares the last tab block added on this page, using recorded request starts. It ignores later completions of older starts. Undo refers to that specific change. A later rule for the same pattern cannot be undone with the previous check's button. An empty period provides no evidence of delivery.
- The comparison disappears when the selected row leaves the 200-entry timeline, a new page replaces it, you clear activity, or you dismiss it after undo. **Manage** or **Tab blocks** still lists active rules, including on return visits. Remove them there, close the tab or end the session. Clearing activity does not remove tab blocks.
- The comparison is a local view. Normal signed activity can still include the underlying rows. Inspect's **Show matching groups** means only that recorded counts and outcomes match. Other details may differ.

## When the question is about a specific piece of information

Use [Trace](tracing.md) only with fictional data on a page you control. The three- and five-pass tools compare routes for otherwise matching query values and display browser outcomes next to each match. They warn about skipped checks. They cannot identify the originating field, examine POST bodies, or see service-to-service transfers.

For a later message, [check an alias](tracing.md#check-an-alias) and review the draft information request. It never sends anything. An alias match is a reason to ask the organisation how it handled the data. It cannot establish a sale. The [separate receiver lab](receiver-lab.md) shows how a cooperating test service could acknowledge a specific random challenge. No extension contacts it.

This is a different controlled case. Our local server read the synthetic value and then closed the connection on each of five attempts. The browser recorded five failures. Select a row in Trace to see the individual browser stages.

![Chrome Trace shows five matching addresses with five failed requests. Each may have arrived.](screenshots/stage-11-trace.png)

## Reproduce the checks

Use Node 22+, Python 3.9+, Firefox, Playwright with Chromium, and Edge as in the [desktop test setup](chrome.md#build-and-test). Keep the 0.10.0 ZIPs for the inventory comparison. Run from the project root.

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p test_windows.py
web-ext lint --source-dir=extension --no-input
python3 -B tools/package.py
python3 -B tools/package.py --chrome
python3 -B tools/package.py --edge
python3 -B tests/candidate.py
python3 -B tests/stage11.py --browser all
node tools/receiver-lab.mjs
python3 -B tests/firefox.py --addon output/transparency-engine-0.11.0-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
node tests/chrome.mjs --edge --digest-recovery
python3 -B tests/flow_probe.py --browser all
```

Automated tests run on controlled pages in temporary profiles. Firefox automation uses privileged Marionette in the test profile. The popup document opens in its own tab. Check the physical toolbar separately.

All eight configurations in the [Windows workflow](../.github/workflows/stage-11-windows.yml) passed on Windows Server 2025. See the [job logs and results](stage-11-validation.md#windows-verification) for the two Edge 159 retries and the limits of these checks.

## Package checks

Two builds produced identical ZIPs for each target. File inventories and manifest permissions match 0.10.0. The packages include the MIT licence. The receiver, pilot pages and test drivers stay outside the extensions.

| Target | Files | ZIP SHA-256 |
| --- | --- | --- |
| Firefox | 43 | `3371ec42cc45a79035190a07e832d962a67accdad1dad4080f9805040bba44d8` |
| Chrome | 50 | `e833198a98f192af909359d0832588921cfabd2f19f30e7a750c002c4f2df639` |
| Edge | 50 | `d1308a9eafb63c006a543273d7b1c0513f6507ef58a5f88cf9934bb7bea62d3c` |
