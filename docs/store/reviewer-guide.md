# Transparency Engine 1.0.0 · Desktop reviewer guide

The [Firefox](firefox.md), [Chrome](chrome.md) and [Microsoft Edge](edge.md) worksheets give the listing text and the permissions for each build. These checks use a local server and a fresh, signed-out browser profile. No subscription, account, payment, real email address or access to an inbox is needed.

## Reproduce the package

Use the source revision matching the candidate ZIP, including the [MIT notice](../../LICENSE), [shared extension files](../../extension/) and [packager](../../tools/package.py). Chrome and Edge also use the [Chromium source](../../chrome/) and the [rule generator](../../tools/chrome-rules.mjs). The packager assembles the selected browser files, applies the target browser label and generates Chromium rules locally. The local server and test tools stay outside the ZIP.

Run the relevant package command from the project root with Python 3.9+ and, for Chrome or Edge, Node.js 22+. On Windows use `py -3` in place of `python3`.

| Browser | Package command | Local installation |
| --- | --- | --- |
| Firefox 140+ | `python3 -B tools/package.py` | In `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the Firefox ZIP. Restarting Firefox removes this temporary installation. |
| Chrome 145+ | `python3 -B tools/package.py --chrome` | In `chrome://extensions`, enable **Developer mode** and **Load unpacked** from `output/chrome`. |
| Microsoft Edge 145+ | `python3 -B tools/package.py --edge` | In `edge://extensions`, enable **Developer mode** and **Load unpacked** from `output/edge`. |

Check the browser, version, manifest permissions and printed SHA-256 against the exact candidate being reviewed. For a supplied Chromium ZIP, extract it to a fresh folder and load the folder containing the root manifest. Keep the original unsigned ZIP and any store-distributed build separate in test records.

## Check the live map and controls

1. Run `python3 -B tests/fixture.py`. Pin the shield, allow website access in the test profile, use **Standard** and open [the local example](http://localhost:8765/). It reads a test drawing once.
2. Select **Request two images together**. Open the shield, then **Expand**. Find `127.0.0.1` under **Other hosts**. Both this address and `localhost` refer to the same computer. Select an image request and open **Full details**. Expect **Company unknown**, the request outcome and an explanation of what remains uncertain.
3. Return to the map. Reset filters and select **Load a cacheable image through a redirect** on the local page. In **Redirects**, select the redirect and **Follow redirect**. On a cold run, look for separate 307 and 200 observations. **Replay** should use existing events without increasing the local server count. Select **Back to live**.
4. Choose an ordinary GET image request on `127.0.0.1`. Confirm **Block in this tab**, then select **Request the image** on the local page. Check that the receiver count stays unchanged. Use **Undo block** or **Tab protections → Remove block**, then request another image and check for one arrival. A failure in Chrome or Edge alone cannot establish the cause.
5. Choose **Strict** and request the ordinary image again. In Firefox, **Allow once** applies to the next matching GET for up to 60 seconds. Request one image twice without reloading and check for one new arrival in total. In Chrome or Edge confirm **Allow in this tab**, request two images and check for two new arrivals. **Revoke** the exception and check that a new attempt adds none. Restore **Standard**.

## Check the optional reports

1. Open **Trace** from the shield on the local example. **Device capabilities** and **Element layout** start off. Clear **Canvas images**, select just the two new options and choose **Start 5-minute trace**.
2. In the local example's developer console, request the following reads. They discard the results. Leave out the optional memory read when unavailable.

   ```js
   void navigator.hardwareConcurrency;
   if ("deviceMemory" in navigator) void navigator.deviceMemory;
   void document.body.getBoundingClientRect();
   void document.body.getClientRects();
   ```

3. Return to Trace. Look for device and layout API names and times. These rows should omit values, element details and script hostnames. Availability varies by browser. Page reports may be missing or imitated. The [device and layout guide](../stage-24.md) covers the comparison view. [Automated checks](../../tests/stage24-access.test.mjs) test the individual options and restoration on stop.
4. Export an ordinary receipt from the watched page's shield. Confirm that the new read reports stay out of it. Choose **Stop & erase** in Trace. Check that the live rows disappear and the two options reset. A fresh watch with only **Canvas images** should omit the four optional reports.
5. For the action and fictional-address exercises, use the [Trace guide](../tracing.md) and [local three-pass example](http://localhost:8765/repeat). Use Firefox 153+ for a full verdict. With limited coverage expect **Inconclusive**. The extension never submits the example for you. Use only the generated address on a page you control.
6. In **Trace**, open **Flow lab** to inspect synthetic examples offline. Under **Check an alias**, register a fictional forwarding address, check it again and choose **Clear all**.

## Check retention and removal

From the shield, open **Inspect**, **Save to history** for one day and reopen the entry in **Local history**. Delete that entry. Use **Export receipt → Save JSON** and open the file in Inspect. Change a hostname in a copy and verify that the signature check rejects the edited copy. Inspect the original for hostnames, times and browser outcomes. Full paths, query values, alias notes and Trace-only results should be absent.

Use **Clear → Clear activity** to clear the active timeline. It leaves saved history and exported files alone. Stop the server with Ctrl+C. Discard the disposable profile and any test files, printouts or clipboard copies. See the [privacy notice](../privacy.md) for retained settings, keys, limits and deletion controls.
