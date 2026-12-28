# Stage 24 · Device and layout checks

Firefox, Chrome and Microsoft Edge · [Privacy](privacy.md)

**Which browser details did a page ask for?** Open **Trace** from the shield on a permitted site. Choose **Device capabilities**, **Element layout** or both, then **Start 5-minute trace**. Both options start off. Clear **Canvas images** if you only want the new reads.

| Option | API shown in the report | What the page asked for | One everyday use |
| --- | --- | --- | --- |
| Device capabilities | `hardwareConcurrency` | Logical processor count | Choosing how many tasks to run at once |
| Device capabilities | `deviceMemory` | Approximate device memory, where available | Choosing a lighter version of a page |
| Element layout | `getBoundingClientRect` | An element’s enclosing rectangle | Positioning a menu |
| Element layout | `getClientRects` | The rectangles occupied by an element | Finding where a link wraps across lines |

These reads can also contribute to browser fingerprinting. A report alone cannot show why the page made the call, whether it recognised the browser or what a nearby request carried.

## Try it locally

1. Run `python3 -B tests/fixture.py` from the project folder. Open [the local test page](http://localhost:8765/) and start a watch with the two options above.
2. In the test page’s developer console, exercise the APIs. This example discards every result and makes no network requests.

   ```js
   void navigator.hardwareConcurrency;
   if ("deviceMemory" in navigator) void navigator.deviceMemory;
   void document.body.getBoundingClientRect();
   void document.body.getClientRects();
   ```

3. In Trace, select **Device read · hardwareConcurrency** or **Layout read · getBoundingClientRect**. Check the explanation, report count and **Script host not collected** label. Browsers that lack a selected API show an incomplete coverage warning.
4. Choose **Mark & go to tab**, then repeat only the last line. Choose **Compare activity** in Trace. On a quiet page, `getClientRects` has one report in each period. The other available APIs have one before and zero after. The request table remains independent.
5. Choose **Stop & erase**. Both options reset. **Check one action**, **Repeat a test** and **Start controlled test** always leave the page reads off.

## What stays local

- Only the main document of the chosen tab is watched. A successful read produces an API name and a time in the local timeline. Trace skips arguments, values, elements, rectangles, stack traces and script hosts for these four reads. The checks add no permissions and never generate a fingerprint.
- Any read option also enables reports of calls to `fetch`, `XMLHttpRequest.send` and `sendBeacon`. Selecting **Canvas images**, **Email fields** or **Audio buffers** allows script host hints for those older read types and network calls. Browser request rows continue to show destination hosts independently.
- A page can observe, imitate or hide reports. Methods saved before the watch, unavailable or fixed properties, other frames and workers can leave gaps. Stopping restores the original functions where the page still permits it.
- The timeline keeps the latest 200 rows. Losing earlier rows cancels a comparison. The bridge accepts at most 1,000 page reports per watch, then stops reporting and warns when more arrive. A busy page can reach either limit quickly. **Clear rows** keeps the original deadline and report budget.
- Stop, expiry, navigation, closing either tab or loss of access ends the watch. Device and layout reports stay out of history, signed receipts, print and exports.

## Checks for maintainers

Run `node --test tests/stage24-access.test.mjs tests/stage17-review.test.mjs` for option combinations, restoration, expiry, limits, privacy and review. After packaging the extensions, run `python3 -B tests/stage21.py --browser all`. The installed checks exercise the local APIs, verify opt-in defaults and report labels, then check restoration before the page summary tests.
