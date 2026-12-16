# Stage 6 · What left the page?

The v0.6.0 desktop pilots bring the same investigation tools to Firefox, Chrome and Microsoft Edge. The aim is to tell apart an access report, a browser request, and independent evidence of delivery. They run locally, use the same permissions as Stage 5 and do not require an account.

## Try the two email cases

Use a separate profile and the [installation steps](../README.md). Run `python3 tests/fixture.py` from the project directory or `py -3 tests/fixture.py` on Windows. Open [the local test page](http://localhost:8765/) in Standard mode.

1. Open the shield, choose **Trace ↗** and check **Email fields** and **Check request URLs for possible email addresses**. Optionally check **Audio buffers**. Start the five-minute trace.
2. Choose **Mark & go to tab**, click **Read test email and fetch counter**, then return to the trace and compare. Open the **1** in the After column. The page reports an email read. The counter has no email-shaped query value. Its timing alone could mislead you.
3. Choose **Clear rows**, mark again and click **Send the example to the local receiver**. The local server returns confirmation only if it received the expected synthetic address. The trace shows **Possible email in URL** and a response. Open the request and check the destination, evidence, unknowns and next step. Only the server check confirms the exact address.
4. Try **Read a silent audio buffer** with audio enabled. This is an ordinary local read. It needs no microphone and triggers no network request. A read alone cannot establish fingerprinting.
5. Choose **Stop & erase**. Stop the local server with Ctrl+C. The shield’s ordinary timeline runs independently and can be cleared separately.

Both email cases can produce identical 0 before and 1 after counts. The browser records only the query classification in the open trace. The extension never sends a probe of its own. The deliberate transfer uses a fixed test address on the local fixture only. Do not use real personal details for this exercise.

## 1. Read the evidence

| Evidence | What it establishes | What remains open |
| --- | --- | --- |
| Page report | A script reported a read or a call. A stack may suggest a script host. | Pages can imitate or suppress reports. Intent, the caller's identity and a connection to a nearby request are unknown. |
| Request start | The browser saw a destination, method and resource type. | It may be cancelled, served from cache or handled locally. |
| Preparing to send | The browser reached its pre-send event. The trace retains a flag without requesting header values. | This event occurs before transmission. Its absence also cannot rule out a transfer. |
| Possible email in URL | An entire decoded query value resembled an address. | It may belong to a different person, be synthetic or have an unrelated source. The trace never compares it to field contents. |
| Response, redirect or failure | The browser reported an outcome for one step. A cached response may require no network transfer. | Even an HTTP success cannot prove server processing. Failure can follow transmission. A redirect is a separate observation for each hop. |
| Independent receiver | In the example, the local receiver checked the exact expected value. | A remote service would need to provide its own trustworthy records for equivalent evidence. |

The live view counts retained requests with the same destination, method and resource type. Page report counts use the same API. These counts update as the trace continues. The [before and after comparison](stage-5.md) freezes at the comparison boundary. Dropped rows invalidate it.

The send flag uses [Firefox onSendHeaders](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onSendHeaders) and [Chromium webRequest events](https://developer.chrome.com/docs/extensions/reference/api/webRequest). The post-start events must match an open browser request in this watch. The trace never reads headers, cookies or request bodies.

## 2. Choose what to monitor and allow

- **Canvas images**, **Audio buffers** and **Email fields** are independent. When any are enabled, the trace also observes calls to fetch, XHR and sendBeacon. The audio check covers [getChannelData](https://developer.mozilla.org/en-US/docs/Web/API/AudioBuffer/getChannelData) and [copyFromChannel](https://developer.mozilla.org/en-US/docs/Web/API/AudioBuffer/copyFromChannel). It records no audio samples. Only canvas starts selected.
- **Check request URLs** is a separate choice. Use it alone to skip page read and script-call instrumentation in the live trace. During that watch the extension inspects query parameters already present in permitted browser events. It discards their names and values immediately and keeps only a category. Request URLs longer than 8,192 characters are skipped. The simple match can miss encoded, nested, internationalised or otherwise transformed addresses, paths and POST bodies. A negative result carries no assurance that personal data stayed on the device.
- **Review the service**. The [directory](receipts.md#endpoint-rules-in-version-1) distinguishes a documented route from a hostname or a request type. The new Plausible event and Cloudflare script rules leave the seven Standard blocking rules unchanged. A possible contact detail gets priority for review. Service categories suggest questions to ask. Neither is a calibrated risk score.
- **Block in this tab**. Open the shield on the watched page, select the corresponding Activity request and check the site, destination, method and type. Confirm to block future matches. Try the fixture's image button, block that GET image, retry, then use **Tab blocks → Remove** and retry. The server count should change by 1, 0 and 1 respectively in Standard. This can also block unrelated features sharing the same pattern.

A tab block covers the exact destination over HTTP and HTTPS on any path and port. Firefox matches the exact top site. Chrome and Edge include that site's subdomains. Only eligible resources are offered. Top-level visits stay accessible. The block outranks allowances, revokes matching temporary exceptions, survives timeline clearing and mode changes, and ends on removal, tab close or session end. Existing Firefox site rules resume after removal. A network exception lets the matching request proceed under this extension's rules. It does not approve individual fields or the recipient's later use.

## 3. Keep only the evidence you choose

**Inspect → Save to history** appends a fresh, locally signed snapshot. Choose 1, 7 or 30 days per save. The list holds 30 snapshots and refuses a 31st until space is available. **Local history** in Trace or Settings opens the list. Reopen to verify the signature, inspect the saved evidence, delete one entry or clear the listed entries. Expired copies are removed while history is open or when it is next accessed. Closing the browser defers cleanup.

Each signed snapshot covers the ordinary activity timeline, including any recorded gaps. History has no background recording. It omits live URL hints, send flags, field and audio reports, comparisons, lab results and alias notes. Uploaded files and reopened entries cannot be added as fresh captures. A signature covers one snapshot. It does not certify completeness, retention metadata or continuity between saves. Deletions can leave gaps in local numbering. Anyone with access to this profile can read the saved sites and times. Open views and downloaded files may survive deletion.

## 4. Investigate a later message

Use a working, unique alias that you control. In **Check an alias**, save its site, check the recipient manually and record the sender hostname and date. The sender history shows first and last observations. Select **Choose signed JSON** and open a receipt exported for the same site. The tool verifies the signature, then compares exact destination hosts to sender notes. It reports matching row numbers, outcomes and dates. **Clear comparison** forgets that view. It never opens an inbox or uploads the file.

Check the file fingerprint against an independent reference. A shared hostname could belong to a mail processor. A missing match can reflect a different host or a gap. Ask the site for records of purpose, recipients and access before drawing conclusions. An alias, matching hostname or time sequence cannot prove resale or identify a person who accessed a server.

## 5. Verify the pilots and plan wider coverage

See the [test record and release checklist](stage-6-validation.md) for the browser matrix, Windows procedure and Australian user study. The [Windows monitoring and public dashboard plans](stage-6-wider-coverage.md) describe two separate projects. Neither service runs in these builds.
