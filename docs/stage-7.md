# Stage 7 · Which company and what evidence?

The 0.7.1 desktop test builds for Firefox, Chrome and Microsoft Edge run locally. They add ways to investigate three separate questions.

| Question | Where to look | Evidence available |
| --- | --- | --- |
| Which provider is associated with this destination? | **Inspect → Company matches** | A reviewed host and a dated organisation reference. |
| How far did a request get? | **Activity**, **Inspect**, printed receipt or **Trace** | The browser may report preparation to send, a response starting and a final outcome for the same request step. |
| Was a particular test value present? | **Trace → Follow a generated test address** | An exact match in a whole URL query value. Only the separate local test receiver can confirm arrival in the exercise below. |

## Find the company

Open the shield on a regular page and select **Inspect**. The company buttons show distinct host and request row counts for the entire signed snapshot. Failed attempts and cached responses count too. Choose a company, then filter by outcome or browser stage. **Clear filters** restores the whole list. Search also matches the organisation notes, so searching for a parent can reveal an associated service. An unreviewed hostname stays in **No company match**.

Expand one destination. The first source documents the association with that host. The second explains the business behind the service, such as an operator, parent, acquisition or local affiliate. Both come from the installed [local directory](stage-7-directory.md). Opening a reference takes you to an external website. Lookups run without contacting the provider. A parent, the website using a service and the party that handled a specific request can all differ.

The directory recognises 20 specific request patterns. It checks the HTTPS host, default port, path, method and browser resource type in memory. A known host that fails one of those checks can still have a company association. It cannot gain a specific endpoint match on the strength of its hostname alone. The seven Standard blocking domains stay unchanged.

## Read one request

Select a request in the shield for its destination, likely use and outcome. In **Inspect**, filter by **Prepared to send** or **Response started**. Counts above the destination list apply to the filtered rows. A row may appear under both filters.

- **Prepared to send** records the browser's pre-send event. A destination appearing in an address cannot confirm that the service received the request.
- **Response started** records the browser reporting the start of a response. Check cache status and the final outcome. A response can come from cache, an intermediary or a local service. A later failure is possible.
- **Redirected** describes one step only. Check the next destination separately. A redirected request can lose its original query parameters.
- **Missing stages** are inconclusive. Earlier receipts, blocked requests and incomplete browser coverage can all lack these signals. A failed request can still have sent data.

The ordinary timeline records these stages even with Trace off. The two new flags appear in [signed JSON](receipts.md) only when the browser reports the corresponding stage. The original v1 signature and offline verifier still work. Company labels and corporate facts are interpretations generated when viewing the file. This matters when examining an old receipt after an acquisition.

Implementation references include Mozilla's [pre-send event](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onSendHeaders), [response start](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onResponseStarted) and the [Chromium request lifecycle](https://developer.chrome.com/docs/extensions/reference/api/webRequest). The listeners request no header values or message bodies.

## Follow a test address

Use a separate profile and [install the test build](../README.md). Use only a test page you control. The generated address is fictional and unique to an experiment. A site can retain it if you enter it.

1. From the project folder run `python3 tests/fixture.py` or `py -3 tests/fixture.py` on Windows. Open [the local page](http://localhost:8765/) in Standard mode.
2. Open the shield and choose **Trace ↗**. Turn off **Canvas images** and choose **Follow a generated test address** alone. Start the five-minute watch. This works without page read monitoring.
3. Choose **Select address**, copy the selection and paste it under **Follow a generated test address** on the local page. Use only the address shown by Trace. The extension never fills a field or sends the value.
4. Choose **Read only and fetch counter**. The test page reads the address, then fetches an unrelated counter. Trace should show a request to localhost and zero matches.
5. Choose **Send test address locally**. This time the page sends the address as a query value to the local test server. The server computes a SHA-256 digest of the address it received and returns the digest. The fixture compares it with its own result and displays confirmation if they agree.
6. In Trace choose **Show matches**. The highlighted request should show **Test address matched**. A match establishes what was present in the URL observed by the browser. The separate confirmation on the test page is the evidence of delivery in this example.
7. **Clear rows** starts a fresh experiment with another address. **Stop & erase** ends the watch and removes the generated address. Stop the local server with Ctrl+C. Clear any copies on your clipboard or test page separately.

The match is case-sensitive. It checks whole query values decoded once, including repeated parameters. It skips URLs longer than 8,192 characters. It does not search paths, fragments, nested links, transformed values, request bodies or headers. The exact check and the general possible-email check are independent. Missing a match cannot rule out a transfer. Trace covers the selected main document, with the [existing time and row limits](tracing.md#what-the-live-view-can-show).

The generated address and query results stay in the live view. They are excluded from extension storage, signed receipts and saved history. Clearing a watch cannot erase a copy made by another program, site, server or the user.

## Reproduce the checks

The [0.7.1 retest](stage-7-retest.md) lists the audit repairs, results and test boundaries. Keep the independent Flow Lab comparison in the release checks.

Use Node.js 22+, Python 3.9+, Firefox, Microsoft Edge, Mozilla web-ext and the [Chrome testing setup](chrome.md#build-and-test). Run from the project root with disposable browser profiles. The two `--restore` commands require real back-forward cache restorations. They fail if the browser reloads either page.

```sh
node --test tests/*.test.mjs
python3 tools/package.py
python3 tools/package.py --chrome
python3 tools/package.py --edge
python3 -B tests/firefox.py --addon output/transparency-engine-0.7.1-firefox.zip --rounds 100
node tests/chrome.mjs --rounds 100
node tests/chrome.mjs --edge --rounds 100
node tests/chrome.mjs --restore
node tests/chrome.mjs --edge --restore
python3 -B tests/flow_probe.py --browser all
web-ext lint --source-dir=extension --no-input
```

## Historical test record for 0.7.0

On 16 December 2026, the 112 offline tests passed. All three packages reproduced byte for byte after a second build. Compared with 0.6.0, only the version changed in each manifest. The Standard blocking policy was unchanged.

In temporary Linux profiles, the local server counted image arrivals over 100 permission cycles per browser. The numbers below are arrivals per cycle.

| Browser | Blocked | Permission active | Permission spent or revoked |
| --- | ---: | ---: | ---: |
| Firefox 162.0.1 | 0 | 1 | 0 |
| Chrome for Testing 151.0.7922.34 | 0 | 2 | 0 |
| Microsoft Edge 159.0.4402.55 | 0 | 2 | 0 |

Firefox grants one request. The Chrome and Edge tests each attempted two requests while the tab allowance was active, then revoked it. In a separate redirect test the local server saw two requests on the first visit and zero on the cached visit.

Each browser also ran the test-address exercise once per full run. Reading the address and fetching a counter produced no matches. Sending the address to the local test server produced one match and independent confirmation. The checks covered signature verification, rejection of modified receipts, stage filters, address removal and exclusion from extension storage and receipts. Company and endpoint checks use synthetic observations, so no test addresses go to the named providers.

The browser tests open extension pages directly. Chrome and Edge reported that tab rule-match counts were unavailable, so the checks used the independent server counts. These runs do not cover a physical toolbar click, Windows, minimum supported versions, public store installation or a field trial on real sites.
