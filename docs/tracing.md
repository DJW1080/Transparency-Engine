# Trace my data

In **0.7.1**, [follow a generated test address](stage-7.md#follow-a-test-address) on your own test page, or try the [two local email cases](stage-6.md#try-the-two-email-cases). Trace can check request URLs for email-shaped query values in memory without saving the values. This is separate from email field monitoring. It also supports optional audio buffer reports and shows when the browser prepared to send. From 0.7.0, the ordinary timeline independently records preparation to send and the start of a response when available. These flags can appear in signed snapshots and local history. The URL results and audio reports remain live only.

Version 0.4.0 introduced three local tools to the [Firefox and Chrome pilots](../README.md). Click the shield on a regular website, then choose **Trace ↗**. Check the site shown before starting. You can use **Flow lab** and **Check an alias** without starting a watch.

In version 0.5.0, all three tools are also available in [Microsoft Edge](edge.md). You can [compare requests before and after one action](stage-5.md) during a watch in all three browsers. The marker and comparison stay in the trace tab and clear with the live rows.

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
| Script call | A page reported a call to `fetch`, `XMLHttpRequest.send` or `sendBeacon`. The hook leaves arguments and return values alone. A call need not result in a network transfer. |
| Possible script host | The first recognised web hostname on a reported JavaScript stack. Bundles, wrappers and inline code can all point to the same host. Page reports can be forged, missed or suppressed. A hostname identifies neither an individual nor the actual owner of remote code. |
| Browser request | The existing permissions allow a separate listener to observe request metadata in the selected tab. It checks the main frame and the document ID when available. Redirects use browser request IDs held only in memory. Cached, failed, redirected and completed outcomes have the [same limits as the inspector](receipts.md). |
| Nearby reports | Up to five observations received within five seconds on either side of the selection. This window is a browsing aid. It does not establish a causal link, contents, disclosure, intent or retention. |

The trace starts after you click Start. It cannot recover earlier activity. It covers the top document only. It can miss embedded frames, workers, restricted pages, cached references to original APIs and calls made while permissions were withheld. Firefox versions without document IDs show a coverage warning. The temporary wrappers can affect site compatibility. Stop the watch and reload the site if it behaves differently.

The most recent 200 events stay in the trace tab. After 1,000 page reports, page instrumentation stops and browser requests can still appear. **Clear rows** empties the view while watching continues. **Stop & erase**, expiry, closing either tab or leaving the watched page ends the watch and removes its log. The separate Stage 3 timeline continues normally. Its existing request metadata and canvas counts can appear in signed receipts. Trace-only observations, alias records and lab results never enter them.

## Flow lab

No site or account is required. The lab constructs requests in memory from two random test addresses, first A, then B, then A. It makes no network calls. Compare **Field in URL** with **Independent copy**. Both start at A. Changing the field causes only the first result to become B. A match in one trial alone can mislead.

The other cases cover a SHA-256 digest, a synthetic POST body, a copy used without reading the field, an isolated read, an unrelated request and an unsupported encoding. The optional body check operates only on simulated requests. A missed match is inconclusive. The extensions never request live request bodies or send test values to real services.

## Check an alias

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
