# Trace my data

In **0.20.0**, [compare page reports and browser requests](stage-20.md) around one mark. Enable a read option before starting, choose **Mark & go to tab**, try one action, then choose **Compare activity**. **Inspect first** focuses one suggested change per source. Choose a nonzero total, **View row**, then **Nearby requests** or **Nearby page reports**. These views stop at Compare and can span the mark. Timing cannot prove a connection. With all read options off, the control remains **Compare requests**.

In **0.19.0**, [compare what matched before and after a mark](stage-19.md). Choose **Mark & go to tab**, try one action, then choose **Compare requests**. Each count opens the complete list for that period. **Close review** returns to the count, keeping the timeline filter and selection. For another comparison from scratch, choose **Clear rows**.

In **0.18.0**, choose [**Review destinations**](stage-18.md) during an ordinary watch to group every retained request by hostname. This includes requests hidden by filters and requests outside the nearby window. The counts stop at the displayed row until you refresh. Each step of a redirect counts separately.

To look for a fictional address on a page you control, enable **Follow a generated test address**. You can also select **Also check its SHA-256 hash** before starting. Both choices start off. Only the generated address is hashed. The check never hashes form contents or captured query values. Use the [local redirect exercise](stage-18.md#try-the-redirect) to see why the same request can arrive with or without a visible match.

In **0.17.0**, [review an ordinary live trace](stage-17.md) in either direction. Choose a read or a script call and select **Review nearby requests**, or open a request and choose **Review nearby page reports**. Choose **Review redirect steps** to compare query evidence across one browser-linked chain. These views use the same active watch and original Trace row numbers.

To see which destinations change while you do something on one page, [check one action](#check-one-action). To check a rule, [try a reversible tab block](stage-11.md). For an experiment with fictional data, choose **Start controlled test** for five passes on a single test page. The extra A and B passes check whether the observations repeat with identical input. [Run the guided exercise](stage-10.md#run-a-live-test) or use **Flow lab → Controlled test** to try it offline. The three-pass **Repeat a test** remains available.

From **0.7.1**, [follow a generated test address](stage-7.md#follow-a-test-address) on your own test page, or try the [two local email cases](stage-6.md#try-the-two-email-cases). Trace can check request URLs for email-shaped query values in memory without saving the values. This is separate from email field monitoring. It also supports optional audio buffer reports and shows when the browser prepared to send. From 0.7.0, the ordinary timeline independently records preparation to send and the start of a response when available. These flags can appear in signed snapshots and local history. The URL results and audio reports remain live only.

Version 0.4.0 introduced three local tools to the [Firefox and Chrome pilots](../README.md). Click the shield on a regular website, then choose **Trace ↗**. Check the site shown before starting. You can use **Flow lab** and **Check an alias** without starting a watch.

In version 0.5.0, all three tools are also available in [Microsoft Edge](edge.md). You can [compare requests before and after one action](stage-5.md) during a watch in all three browsers. The marker and comparison stay in the trace tab and clear with the live rows.

## Check one action

Use this comparison to decide which destination to inspect. Pick a harmless action that stays on one page, such as opening a panel. Avoid payments, sign-ups and form submissions. The watch has a five-minute limit. Use a fresh desktop profile for the following local exercise.

1. Run `python3 -B tests/stage11.py --pilot` from the repository root. Open the one-time local link in Standard mode. The page should say **Blue desk lamp**. Leave the stock button alone for now.
2. Open the shield and choose **Trace → Check one action**. Check the page hostname and select 10 or 30 seconds per period before starting the watch. The same duration applies to all three periods.
3. Start **Quiet 1**. Leave the watched page in front for the full period. Switch back only when the tab title says **Return to Trace**. Repeat for **Quiet 2**. These checks let you see what the page does without your action.
4. Start **Action** and choose **Check stock** once on the watched page. Leave the page open and in front until the period ends. Return to Trace. Answer the confirmation honestly. If unsure, clear the rows or stop.
5. Compare the GET image to `127.0.0.1` with the GET data request to `localhost`. For a clean run on a supported browser both should appear only in the action period. Select a nonzero count to inspect the requests behind it. Both hosts here run on one machine. The shop counts arrivals independently. The on-page reveal belongs to the three-attempt exercise and stays hidden here.
6. Choose **Stop & erase**. Stop the local server with Ctrl+C. To try a rule separately, start the [block and undo exercise](stage-11.md#try-the-fictional-shop) from the beginning.

Each count includes visible request starts for the same hostname, HTTP method and resource type. Redirects count by step. Distinct paths, ports and operations can share one pattern. Two quiet periods with different counts or browser outcomes already show variation. A difference in the action period may reflect a timer or cache. It cannot identify the cause, contents, recipient or later use. An apparently failed request may still have reached a server.

An incomplete comparison has no reliable verdict. Check the stated reason. Missing document identity on Firefox 140 is expected. For full comparisons use Firefox 153+ or Chrome or Edge 145+ with website access. **Clear rows** starts over without extending the five-minute watch. The ordinary shield timeline uses separate row numbers. Find the same host, method and type there and review the scope yourself before blocking anything.

## Repeat a test with two fictional addresses

**Firefox users** · Use Firefox 153 or later for a change or fixed-value verdict. Earlier versions lack the [document identity supplied by newer Firefox versions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId). The observed rows remain inspectable, but Trace has to report **Inconclusive**. This can also happen on newer browsers when coverage is incomplete.

Start this short exercise in a disposable Firefox, Chrome or Edge desktop profile with the 0.8.0 test build loaded. It requires no account. Keep it on a page you control. A website, its server and your clipboard can retain a copy of anything you paste.

1. In the project folder run `python3 -B tests/fixture.py` (on Windows, `python -B tests/fixture.py`). Open [the local exercise](http://localhost:8765/repeat). The default example sends the address as a query value to a receiver on this computer.
2. Open the shield, then **Trace ↗ → Repeat a test**. The five-minute clock starts. Use **Select address** and copy the highlighted text. The extension never fills in or submits the page for you.
3. Choose **Start pass → Go to watched tab**. Paste into **Test address** and choose **Perform action** once. Wait for the fixture’s message. Switch back to Trace and choose **End pass**.
4. Repeat step 3 with the newly displayed address B, then with the original A, copying each address from Trace. **View row 2** opens the middle request. Check the destination, pass and browser outcome.
5. For a useful control, open **Facilitator controls** on the exercise page, select **Read and send first copy**, then **Reset example**. Use **Clear rows** in Trace to rotate both addresses and repeat the three passes. The second pass now carries A even though you entered B. Restart the watch if time runs short.
6. Choose **Stop & erase**, reset and close the local page, replace the clipboard contents and stop the server with Ctrl+C. Clearing Trace leaves the ordinary activity timeline and previously saved files alone.

If Trace warns that a request started late or its timing was uncertain, check the rows, then choose **Clear rows** and repeat the three passes with the fresh pair. Wait until Trace says **Recording** before acting. Wait for the page to finish before ending each pass.

![A changing example with links to three observations](store/images/firefox-repeat.png)

| What Trace reports | What it means in this exercise |
| --- | --- |
| Address followed the changes | A whole query value matched A, B and A in order. |
| SHA-256 followed the changes | A whole query value matched the corresponding lowercase hexadecimal digest each time. |
| Same value each time | All three carried the same recognised value. A separate copy can produce this result even if the page never reads the test field. |
| No request observed | Trace saw no eligible request. Some activity can be missed. |
| Inconclusive | There was insufficient, ambiguous or incomplete evidence. Try the unrelated counter, POST body or Base64 examples. The local receiver can confirm data that Trace cannot see. |

The browser sees a request start. The exercise page separately checks a digest returned by the receiver. Only the second observation confirms what reached that receiver. Neither establishes how another service uses, stores or shares data.

### What the comparison checks

Trace groups requests by host, method, resource type, known endpoint and redirect step. Different paths can share a group. A positive result requires one unambiguous request per pass and a consistent representation. Only complete, once-decoded query values are compared, case sensitively. Trace checks for the fictional addresses or their SHA-256 digests. Fragments, nested encodings, bodies, headers and other transformations are outside this check.

In 0.11.0, Trace also checks whether the protocol, normalised port, URL path and decoded name of the matching parameter stayed the same. A fresh key for this test produces temporary comparison codes for those four fields. Other parameters can still vary. The codes become row references when the final pass ends. A change between the first two A passes of an otherwise matching five-pass sequence gives **Baseline varied**. A later change or missing comparison gives **Inconclusive**. Groups with skipped checks and gaps may be incomplete.

Read each browser outcome alongside its match. A failed request might have arrived. The same address could come from a different copy, even when the route stayed consistent. Delivery, onward transfers and later access need separate evidence.

This mode watches requests for the selected top document. It does not activate page read hooks. Each pass is assigned by browser start time. Uncertain timing, missing coverage or loss of rows can invalidate a result. Trace retains up to 200 rows, skips checking URLs over 8,192 characters and erases the test on expiry, stop, document change, loss of access or tab closure. **Clear rows** starts a new pair without extending the clock. Generated values and matches stay out of activity receipts, saved history and printing. Ordinary request metadata such as a host and time may still appear there.

See the [validation results](stage-8-validation.md) and [privacy notice](privacy.md).

## Try it with a test address

1. From the project root run `python3 tests/fixture.py` and open [the test page](http://localhost:8765/) in a separate browser profile with the extension installed.
2. Open **Trace ↗**, select **Email fields** alongside **Canvas images**, then **Start 5-minute trace**. Click **Go to watched tab**.
3. Click **Read test email and fetch counter**, then **Read the drawing again**. Return to the trace tab and select **GET · localhost**. Select a nearby page report to see its possible script host. The filters show reads, script calls or requests independently.
4. Here the page reads a synthetic address, discards the result and fetches an unrelated counter. Both appear together. The address never enters this request. This is why the trace leaves request contents unknown.
5. Choose **Stop & erase** or **Stop trace** in the shield on the watched page. To start a new trace, choose your categories again. Stop the local server with Ctrl+C.

## What the live view can show

| Observation | What it means |
| --- | --- |
| Email field read | A page script reportedly accessed the value getter of an input whose type was email. The trace never logs its value or watches keystrokes. Custom controls, autofill, form serialisation and reads through other paths can be missed. |
| Canvas read | A page reported a call to `toDataURL`, `toBlob` or `getImageData`. Many legitimate graphics operations use these methods. No pixels are collected. |
| Audio read | A page reported a call to `getChannelData` or `copyFromChannel`. Ordinary audio processing can trigger these calls. No sample values or microphone access are requested. |
| Possible email in URL | An optional in-memory check found a whole query value resembling an email address. It never compares it with a form, saves the address or confirms receipt. [Read the limits](stage-6.md#2-choose-what-to-monitor-and-allow). |
| Test address matched | One complete decoded query value exactly matched the temporary address generated for this watch. An independent receiver can check delivery in the [local exercise](stage-7.md#follow-a-test-address). |
| SHA-256 matched | A complete query value matched the lowercase hexadecimal SHA-256 hash of the fictional address. The match cannot identify who calculated it. |
| Address and SHA-256 matched | One request contained both forms. It counts as one matching request, even when parameters repeat. |
| Skipped or unchecked | A URL exceeded 8,192 characters, or the test pair was unavailable when the request started. Neither result rules out a match. |
| Script call | A page reported a call to `fetch`, `XMLHttpRequest.send` or `sendBeacon`. The hook leaves arguments and return values alone. A call need not result in a network transfer. |
| Possible script host | The first recognised web hostname on a reported JavaScript stack. Bundles, wrappers and inline code can all point to the same host. Page reports can be forged, missed or suppressed. A hostname identifies neither an individual nor the actual owner of remote code. |
| Browser request | The existing permissions allow a separate listener to observe request metadata in the selected tab. It checks the main frame and the document ID when available. Redirects use browser request IDs held only in memory. Cached, failed, redirected and completed outcomes have the [same limits as the inspector](receipts.md). |
| Nearby reports | Up to five quick links and a review of every retained observation from the other source received within five seconds on either side of the selection. This window is a browsing aid. It does not establish a causal link, contents, disclosure, intent or retention. |

The trace starts after you click Start. It cannot recover earlier activity. It covers the top document only. It can miss embedded frames, workers, restricted pages, cached references to original APIs and calls made while permissions were withheld. Firefox versions without document IDs show a coverage warning. The temporary wrappers can affect site compatibility. Stop the watch and reload the site if it behaves differently.

The most recent 200 events stay in the trace tab. After 1,000 page reports, page instrumentation stops and browser requests can still appear. **Clear rows** empties the view while watching continues. **Stop & erase**, expiry, closing either tab or leaving the watched page ends the watch and removes its log. The separate Stage 3 timeline continues normally. Its existing request metadata and canvas counts can appear in signed receipts. Trace-only observations, alias records and lab results never enter them.

## Flow lab

No site or account is required. The lab constructs requests in memory from two random test addresses, first A, then B, then A. It makes no network calls. Compare **Field in URL** with **Independent copy**. Both start at A. Changing the field causes only the first result to become B. A match in one trial alone can mislead.

The other cases cover a SHA-256 digest, a synthetic POST body, a copy used without reading the field, an isolated read, an unrelated request and an unsupported encoding. The optional body check operates only on simulated requests. A missed match is inconclusive. The extensions never request live request bodies or send test values to real services.

## Check an alias

After **Check alias** finds a saved address, choose **Draft a request**. Review the questions. If there are sender notes, the draft also asks whether a provider sent a message. The extension fills in no personal details. Use **Select text** and your normal copy command if you wish to keep it. **Discard and close**, Escape, changing the match, changes from another alias tab or leaving the page erase the draft. Clipboard copies remain.

Contact the organisation only through a channel you have verified separately. Supply only what is necessary to identify the record. There is no automatic contact or promise of a full access history. A new sender alone cannot establish disclosure.

After a match, record a sender and date. **Choose signed JSON** compares the observed sender hostnames with a signed snapshot from the same site. [Review the comparison](stage-6.md#4-investigate-a-later-message) before attributing a message to anyone.

Use an existing working forwarding address you control, unique to one site. Enter a hostname and the alias, then choose **Save in this browser**. Keep the actual address separately with your forwarding provider. This tool cannot create aliases or recover an address. It accepts ordinary unquoted ASCII addresses and preserves case, dots and plus tags before the @ sign.

If mail arrives, manually check the **recipient** alias in the same profile. A match shows which site you registered for that address. Optionally record the sender hostname and date. A mail provider may send on a site's behalf. A different sender cannot establish resale or identify who accessed a database. No incoming mail does not rule out other use.

Only the hostname, dates, a keyed HMAC-SHA-256 comparison code and optional sender hostnames are saved with a separate non-extractable key in extension IndexedDB. Names and dates remain readable to anyone using the profile. These records are sensitive. They do not sync between browsers. Removing the last record or choosing **Clear all** also removes the comparison key. Deleting a mapping does not change your forwarding service. The tool does not access your inbox or contact a server.

## Run the independent browser test

Use a trusted development machine with Python 3.9+, Firefox, Node.js 22+ and [Playwright with Chromium](chrome.md#build-and-test). Run from the repository root.

```sh
python3 -B tests/flow_probe.py
```

The default runs Firefox and Chromium. With Microsoft Edge installed, use `--browser all` for all three or `--browser edge` for Edge alone. The runner also accepts `--browser firefox` or `--browser chromium`. It uses disposable profiles, the Firefox automation driver described in the [development guide](../README.md#firefox-development), and a separate observer restricted to loopback hosts. Eight cases across three passes yield 24 cases and 21 receiver observations per browser. An extra listener requests body access on one random local route for the synthetic POST only. This observer is excluded from the packages. The test compares the actual receiver, URL and POST observations against both lab settings. It checks that values and hashes are excluded from the result.

The design draws on [Leaky Forms](https://www.usenix.org/conference/usenixsecurity22/presentation/senol) for distinguishing reads from transmissions, [Agrigento](https://conand.me/publication/continella-17-agrigento/) for changing one input under controlled conditions and [CanaryTrap](https://petsymposium.org/popets/2020/popets-2020-0076.php) for investigating later use of distinctive addresses. Following every transformation inside JavaScript would require deeper instrumentation like [Foxhound](https://github.com/SAP/project-foxhound). Browser-side evidence cannot reveal later internal access at a recipient.
