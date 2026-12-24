# Stage 18 · Where did my test address appear?

**0.18.0 desktop test builds** · [Checks and hashes](stage-18-validation.md) · [Privacy](privacy.md) · [Pilot exercises](stage-18-pilot.md)

Open the shield, choose **Trace** and start a five-minute trace. When the first request appears, choose **Review destinations**. You can see the hostnames and request counts without entering an address or enabling any address checks.

## Install a test build

Use a fresh regular desktop profile, with sync and autofill off. Close personal tabs and use Standard mode with website access for the exercise. The three ZIPs are unsigned development packages.

| Browser | How to load it |
| --- | --- |
| [Firefox 140+](../output/transparency-engine-0.18.0-firefox.zip) | At `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. Restarting removes it. |
| [Chrome 145+](../output/transparency-engine-0.18.0-chrome.zip) | Extract to an empty folder. At `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder. |
| [Microsoft Edge 145+](../output/transparency-engine-0.18.0-edge.zip) | Extract the Edge build into its own folder. At `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select that folder. |

## Try the redirect

Use only a test page you control. The example uses a disposable fictional address. Never enter your real address.

1. From the project root, run `python3 -B tests/fixture.py` or, on Windows, `python -B tests/fixture.py`. Open [the local page](http://localhost:8765/). Both hostnames in this exercise point to your computer.
2. Open **Trace** from the shield. Select **Follow a generated test address** and **Also check its SHA-256 hash**. Leave the other optional checks off. Choose **Start 5-minute trace**.
3. Open [the Replace counter](http://localhost:8765/review-hash-counts) in another tab. Note the `hashed` count. For Keep and Remove use [the address counters](http://localhost:8765/review-counts) in another tab instead. Run one exercise at a time.
4. When ready, choose **Select address** and copy the highlighted text. Paste it into **Generated address checks** on the local page. Choose **Replace address with hash on redirect**.
5. Return to Trace. Choose **Review destinations → localhost → View row → Review redirect steps**. The first step should show **Test address matched** and the next **SHA-256 matched**.
6. Reload the counter tab. Confirm a fresh arrival only if the expected count increased by exactly one. The page reports an image load. Replaying a cached image can show the same message without another arrival. Trace alone cannot confirm delivery.
7. Choose **Stop & erase**. Repeat with a fresh watch and address for each row below, checking the relevant counter before and after each redirect. Replace your clipboard contents and stop the server with Ctrl+C when finished.

| Test page choice | First request to localhost, HTTP 307 | Next request to 127.0.0.1, HTTP 200 | Required counter change |
| --- | --- | --- | --- |
| Keep address on redirect | Address matched | Address matched | `marked` rises by one for the same address |
| Remove address on redirect | Address matched | No match | `unmarked` rises by one for no query |
| Replace address with hash on redirect | Address matched | SHA-256 matched | `hashed` rises by one for the expected hash |
| Replace again with hash checking off | Address matched | No exact address match | `hashed` still rises by one |

Switching off the hash check changes what Trace can recognise. The test page still sends the hash. A missing match does not rule out data transfer.

**Try Keep → Clear rows → first Replace.** Start a fresh watch with both test options on. Copy its address, use **Keep address on redirect** and verify that `marked` rose by one. In the same watch, choose **Clear rows** and wait for the new address. Paste the old address from your clipboard and choose **Replace address with hash on redirect** for the first time with that address. Neither previous form should match. Compare `hashed` before and after Replace to confirm one new arrival.

## Read the review

The screenshots show fictional rows in the packaged review. A page reported an email field read at row 1. Row 2 followed half a second later. Row 3 arrived 5.5 seconds after the read, outside the [nearby view](stage-17.md). The whole-watch review includes both requests, even with the timeline filtered to reads.

![The review counts two requests and two hostnames through row 3. Only media.test has an address match and only cdn.test has a hash match.](screenshots/stage-18-destinations.png)

Open a hostname, select **View row** and follow **Review redirect steps**. Each step has its own result. Only browser-linked requests appear together as a redirect. The same time or hostname alone cannot establish a link.

![Row 2 is a 307 address match at media.test. Row 3 is a 200 SHA-256 match at cdn.test.](screenshots/stage-18-redirect.png)

- Destinations with matches appear first. Within each set, the most frequent appear first, with ties in order of observation. Unrecognised hosts stay separate by row. A hostname alone cannot identify a company.
- The review stops at the row shown at the top. Responses can update existing rows. Choose **Refresh review** to include newer requests. **Back** returns to the same item and **Close review** restores the timeline filter and selection.
- **Show matches** selects the latest matching request. A request containing both forms counts once, even if a value repeats. A possible email shape is separate evidence.
- **Skipped** means a URL exceeded 8,192 characters. **Unchecked** means the comparison was unavailable when the request began. Trace never saves a URL to check later. If preparation fails, choose **Clear rows** for a new address.

## What this can establish

Trace compares whole query values after one decoding pass. A hash match requires the exact lowercase hexadecimal SHA-256 of the generated address. It only calculates the hash of its own fictional address. Names, paths, fragments, headers, bodies, partial values and additional encodings fall outside this check. A match cannot identify the source field, who calculated the hash, why a request was made or what a server kept.

Each watch covers one tab’s main document for up to five minutes. The latest 200 rows are retained. A discard closes an open review. Page reports stop at 1,000, while browser requests can continue. Older Firefox versions without document identifiers display a warning. Restricted access can leave gaps.

**Clear rows** rotates the address without extending the deadline. **Stop & erase**, expiry, losing access, leaving the page or closing either tab ends the watch. Trace-only evidence stays out of history, signed receipts, exports and print. Ordinary request metadata may remain separately. Erasing Trace cannot remove copies made by the page, the receiver or your clipboard.
