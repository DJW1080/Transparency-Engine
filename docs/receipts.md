# Checking a saved receipt

## Compare one destination in 0.16.0

Choose **Compare two saves** under a page hostname in either installed destination search. Only unexpired, verified local saves for that exact page hostname are eligible. The newest verified copy of each checkpoint counts once. A verified save with zero matching rows can be compared with a matching save. An unavailable save cannot supply a zero.

The Inspector compares both complete receipts, preserves coverage warnings and displays only the chosen destination. It groups signed rows by method and resource type. The outcome mix includes recorded HTTP statuses and cached redirects. Other observations can differ even when outcomes match. Follow a count to its original signed row. The [worked example](stage-16.md#interpret-a-difference) shows why counts do not measure deliveries.

These labels and explanations are calculated locally and are outside the signature. Closing the search clears the comparison. The original receipts keep their own expiry. Use **Tab protections** separately to check the controls on a live page.

## Review request evidence in 0.15.0

From either saved search below, choose one exact hostname and **Review request evidence**. Find the page hostname, HTTP method and resource type. Select a count and then a **Receipt · Row** button. The Inspector checks the saved set again, verifies the selected receipt and focuses that original row. **Back to results** restores your selection. If a save changed or expired, run the search again.

Each row has one browser outcome. **Other observations** can overlap. For example, a cached redirect counts once under **Redirected** and also appears under **Cache reported**. Missing send and response signals leave those stages unknown. The [worked example](stage-15.md#follow-a-failure-to-its-source) explains the limits.

The breakdown is temporary and unsigned. The original signed request keeps its event position, including gaps for page signals. The local save number and expiry are outside the signature. Neither the breakdown nor your selection appears in exports or printouts.

## Find recurring destinations in 0.14.0

In the installed inspector choose **Local history → Find recurring destinations**. This checks all unexpired saves in this profile, including rows outside your current filters. Two distinct recorded page hostnames must contain the same exact request hostname. Sort order uses page hostname count and then the destination name, with 20 results per page. The overview is temporary and unsigned. Select a destination and open a receipt to inspect the original signed rows. [Walkthrough and limits](stage-14.md#read-the-counts).

## Find one destination in 0.13.0

In the installed inspector, expand a destination from a live snapshot or a saved receipt and select **Find in saved receipts**. This searches unexpired local saves across page hostnames, including any matching saved source. It does not search imported files, aliases, Trace or other profiles. No search is available from an imported file or the standalone viewer.

Each result identifies an original signed array position within a checkpoint. The local save number and expiry are unsigned. The signature only checks integrity against the included key. A missing request hostname makes the whole receipt invalid. A readable receipt can fail the stricter search checks if the page hostname is unsupported. If a request hostname is readable but unsupported, the search skips that row and can still use the receipt’s other valid rows. Review the coverage notes before drawing conclusions.

A search leaves the signed data unchanged. To share evidence, review the original receipt separately. It can contain other site names, times and request details. [Try two local pages and read the counts](stage-13.md).

## Reading a comparison in 0.11.0

**Show matching groups** reveals groups labelled **Same recorded counts and outcomes**. Two observations can agree on these measures and differ in other ways. Open the original signed rows to check. The shield’s live comparison, Trace’s route checks and the alias draft stay out of receipts.

## Check an unchanged visit in 0.10.0

After comparing A and B, expand **Check an unchanged visit**. Choose a different signed file or saved record for a repeat of A made before B. Each receipt must have a distinct checkpoint and the same site hostname. **Baseline varied** marks a request group whose counts or browser outcomes already differed in the first two records. Open the row numbers under **Repeat** to inspect that evidence. **Remove repeat** returns to the pair. [See the three-visit example](stage-10.md#compare-separate-visits).

## Compare receipts in 0.9.0

Open a signed snapshot in **Inspect** and choose **Compare receipts**. Choose B from another signed JSON file or the same site's saved history. A is the open receipt even if B was issued earlier. Open a row number under A or B to check that side’s original position and outcome. [See how the comparison works](stage-9.md#what-counts-as-a-change).

## Local history

Since 0.6.0, select **Inspect** on the current page, choose a retention period and **Save to history**. Saved snapshots stay in this profile and are readable by anyone using it. Use **Settings → Open local history** to review or delete them. The list holds 30 signed snapshots. Expiry runs while history is open or on the next access. Imported and previously saved files are view-only. See [history limits](stage-6.md#3-keep-only-the-evidence-you-choose).

Each signature covers an individual snapshot. A local sequence number, retention setting or gap between saves has no independent signature. Trace-only URL results, generated addresses, field reads and audio reads stay out of the receipt. From 0.7.0, the ordinary timeline records the browser stages described below, even with Trace off. A Firefox decision marked **tab block** records a tab-specific policy choice. Chrome and Edge still cannot assign a particular failure to a rule.

## Browser stages and company references since 0.7.0

Use **Company matches** in the inspector to group destinations by their association with a provider. Expand a destination to see its sources and any documented parent or operator. The [Stage 7 directory](stage-7-directory.md) adds ten patterns to the ten listed below. The installed directory supplies the descriptions at viewing time. The signature covers the recorded fields. Company names and corporate relationships come from the installed directory and remain outside the signature.

On a request row, `sendStage: true` means the browser reached its pre-send event. `responseStage: true` means a response started. Either can be missing. These optional fields are part of the existing signed v1 snapshot and can be present even if a later failure interrupts the operation. A cached response may involve no new network transfer. A missing field, especially in an older file, gives no assurance that nothing was sent. See [the Stage 7 evidence guide](stage-7.md#read-one-request) for details.

## Investigate the destinations

Open the shield and select **Inspect** to view the current page as a signed snapshot. For a saved file use Settings, or open [the request inspector](../extension/inspector.html) in a browser from a local copy of this repository. Choose **Open signed JSON** and select an original Firefox, Chrome or Microsoft Edge receipt. The inspector checks the signature against the included key before displaying the file. Use the verifier below for comparison with separately saved references. The inspector cannot verify a printout or import a PDF.

The signed browser label identifies the build that created the receipt. The Edge build records **Microsoft Edge** and policy `edge-1`. The Chrome build records **Chrome** and policy `chrome-1`. The two builds share the same rules. Installing a ZIP in a different browser will still show the package label.

### Follow a finding to the evidence

Read the warnings first. Limited website access, omitted entries or missing page signals can leave gaps. Earlier receipts may lack initiating hosts and redirect links. **No requests observed in this snapshot** gives no assurance that the page was safe.

The summary counts request entries and distinct destination hosts across the whole snapshot, even while you filter the tables. Attempts, cached responses and each redirect step count separately. A cached response may involve no new transfer. Unsupported hostnames count as observed destinations and stay unresolved. The summary counts each canvas batch separately from network requests. The printed timeline also shows how many reads the page reported in each batch.

Inspect shows up to three findings, in this order when available.

1. A Firefox cancellation needs both a block decision and a cancelled outcome on the same entry. **Tab block** applies only if every cited cancellation used that rule.
2. **Failed, cause unknown** means the browser could not complete the request. A Chrome or Edge failure alone cannot identify a blocking rule.
3. A documented endpoint match describes a request pattern. It cannot show which data arrived or how a service used it.
4. An unresolved purpose means the local directory cannot explain what the request was for.

One row can support multiple findings. Select **View row 2** or press Enter on the button to clear competing filters, open the matching destinations and focus the first cited row. Choose **Clear filters** to see every request again. Numbers follow the signed event list, including canvas batches. If a batch comes first, the first request is row 2. Printed receipts use the same numbers. A range such as **Rows 3–5** includes every row from 3 through 5.

Inspect verifies current, saved and imported snapshots before showing the summary. Opening a file that fails verification clears the previous findings. The signature covers the recorded fields. The locally generated explanations and the printout remain unsigned.

Select a browser outcome, filter for completed POSTs or search by provider. Expand a destination to see the original row numbers, request types, any recorded decisions, status codes and the evidence behind the label. Signal entries stay separate. Opening a reference link visits an external site. Analysis itself runs locally without uploading the receipt.

The [service descriptions](../extension/identify.js) match exact hostnames, with a fallback to the [seven-domain directory](trackers.md). They describe possible uses of a service. A provider can use one host for many features, and even a first-party host can receive measurements. The wider descriptions have no effect on blocking. An unlisted host has no assurance of safety.

## Live traces and saved evidence

Since 0.4.0, [Trace](tracing.md) has been a temporary investigation view. It never adds field access, suspected script hosts, call stacks, [comparison markers and counts](stage-5.md), lab markers or alias notes to the signed record. The ordinary activity timeline still includes its own browser request metadata and batched canvas counts, including during a watch. Stopping the watch clears its separate rows. Use the shield’s **Clear** to discard the ordinary timeline too. A receipt cannot reconstruct a past field read or confirm which value a request used.

## What the entries establish

An entry represents one observed step. In a local Firefox 162 test with the 0.1.0 pilot, an image redirected through HTTP 307 to a cacheable PNG. Counts below exclude the page itself.

| Test | Image entries in the signed receipt | Image requests reaching the test server |
| --- | --- | --- |
| First display | 307 redirected, 200 completed | 2 |
| Same image again on the same page | No additional entries | 0 |
| Same image on a fresh page | 307 redirected, 200 cached | 0 |
| Fresh redirect URL to the cached image | 307 redirected, 200 cached | 1 |

The last two cases produced identical outcomes. Version 0.3.0 keeps the redirect cache flag supplied by [Firefox](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRedirect) or [Chrome](https://developer.chrome.com/docs/extensions/reference/api/webRequest#event-onBeforeRedirect). A missing flag means the browser’s cache status is unknown. Completion can include an HTTP error. A cancellation alone cannot establish whether any data reached a service.

## Stage 3 evidence

Firefox and Chrome 0.3.0 keep the existing signed v1 format. A new snapshot has `identificationVersion: 1`. The signature covers the evidence fields. The inspector and printable summary add plain-language explanations using the installed directory. A file from the earlier pilots still verifies, but its missing fields cannot be recovered.

| Recorded evidence | Meaning and limits |
| --- | --- |
| `initiator`, `initiatorSource` | A hostname from [Chrome initiator](https://developer.chrome.com/docs/extensions/reference/api/webRequest#event-onBeforeRequest) or [Firefox originUrl](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRequest). Firefox can fall back to the containing document, labelled **Document**. These fields are optional. Top-level requests omit them to avoid recording the site just left. A host cannot identify the exact script or person. |
| `chain`, `hop` | A number local to the page and a step starting at 1. Each request starts a chain. A following step joins only when its browser request ID matches an observed redirect in that page. A top-level redirect carries forward only earlier steps of the same navigation. A missing step stays unknown. No links are inferred from timing. |
| `fromCache` | The browser’s cache flag on a completion or redirect when available. The inspector reports a cached redirect as part of the redirect count. It counts a cached completion separately. |
| `endpoint` | A fixed local code for a recognised request pattern. The browser gives the extension a URL. It checks the hostname, HTTPS port, path, method and request type in memory and omits the URL from storage. This can establish a match to a documented pattern without revealing identifiers from the path or query. |

The extensions use browser request IDs temporarily in session memory for pending requests and redirects. Snapshots omit them. A pending inspector or print preview stays in background memory for up to 15 seconds. Only the designated tab can receive it, once. Closing that tab or a failure to open it discards the pending copy. The inspector verifies the signed JSON before rendering. Inspection creates a local signing key on first use. Previously opened tabs and downloaded receipts can outlive a cleared timeline.

The inspector keeps a browser-reported hostname with an empty label or other unsupported format visible as unresolved. It shows a coverage warning and skips company and endpoint matches for that hostname. Other valid rows remain available. These display choices leave the signed JSON intact.

### Endpoint rules in version 1

A **Known host** entry carries less evidence than an **Endpoint match**. For example, an unrelated script from Reddit’s static host receives a general host description. Only the reviewed pixel script path gets the pixel code. **Request type only** explains what the browser asked for when there is no provider match. Possible data examples describe what such requests can carry. The extensions do not read request bodies, cookie values or headers.

| Code | Documented use |
| --- | --- |
| `ga4-collect` | [Google Analytics event collection](https://developers.google.com/analytics/devguides/collection/ga4/troubleshoot) |
| `plausible-event` | [Plausible Events API](https://plausible.io/docs/events-api) on the documented POST route |
| `cloudflare-beacon` | [Cloudflare Web Analytics script](https://developers.cloudflare.com/web-analytics/faq/) on the documented GET route |
| `gtm-loader` | [Google Tag Manager container](https://developers.google.com/tag-platform/security/guides/csp) |
| `google-tag` | [Google tag library](https://developers.google.com/tag-platform/tag-manager/gateway/setup-guide?setup=manual) |
| `reddit-pixel` | [Reddit Pixel library](https://business.reddithelp.com/articles/Knowledge/manual-conversion-events-with-the-reddit-pixel) |
| `liveramp-pixel` | [LiveRamp identity pixel format](https://docs.liveramp.com/identity/en/implementing-liveramp-s-real-time-identity-service-tag.html) |
| `recaptcha` | [Google reCAPTCHA library](https://developers.google.com/recaptcha/docs/faq) |
| `google-signin` | [Sign in with Google library](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) |
| `apple-signin` | [Sign in with Apple library](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple) |

These rules cover a small set of public endpoints. They can miss customised routes, other providers and server-side activity. A library request does not establish that code executed, and an identity pixel cannot confirm that a person was identified. Changes to the recognition directory do not add any blocking rules.

## Verify the signature and saved references

Use a trusted copy of this project and Node.js 22 or newer. The verifier runs offline. It needs only the JSON file and the project’s `tools/verify.mjs` and `extension/receipts.js` files.

```sh
node tools/verify.mjs receipt.json
node tools/verify.mjs receipt.json --fingerprint SAVED_HEX --checkpoint SAVED_HEX
```

Replace each `SAVED_HEX` with the corresponding 64-character lowercase value saved separately at export. Both options are optional. A failed check returns a nonzero exit status.

- With no saved reference, the verifier can check only whether the file is internally consistent. Someone could generate a different key and replace the whole file.
- The **fingerprint** identifies the public key. Comparing it with a trusted copy detects a substitute signing key. Receipts from the same key can be linked. Reinstalling the extension or clearing its key store can change this value.
- The **checkpoint** commits to this particular snapshot, including event order and metadata. A separately saved copy can distinguish two valid receipts signed by the same key.

The extension signs when you choose Inspect or Export receipt. A valid signature cannot establish what happened before export, what the browser missed, whether the device clock was correct or which person controlled the device. Page-reported signals can be wrong. Treat the receipt as sensitive. It can include sites, destinations and times. The JSON is readable by anyone with the file.

## Format v1

The envelope contains exactly seven fields. The format identifier is `transparency-engine/receipt/v1`. The extension records `issuedAt` in UTC at export. The `snapshot` object holds an ordered `events` array and any associated metadata. The user’s local signing key is an ECDSA P-256 [non-extractable private key](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey) held in [IndexedDB](https://www.w3.org/TR/webcrypto/). If the key store is unavailable, export fails. Public binary fields are lowercase hexadecimal.

1. `publicKey` encodes the 65-byte uncompressed point. `fingerprint` is SHA-256 of the public key bytes.
2. Let `metadata` contain every snapshot property except `events`. Initialise the chain with the SHA-256 digest of the serialised object `{format, issuedAt, fingerprint, metadata, count}`, where `count` is the number of events.
3. For each event, in order, replace the digest with SHA-256 of the serialised pair `[previousDigestHex, event]`. The final digest is `checkpoint`. An empty history uses the initial digest.
4. `signature` is the 64-byte concatenation of the two 32-byte signature components. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign) signs the raw 32 checkpoint bytes with ECDSA and SHA-256.

Serialisation uses UTF-8, no extra whitespace, JavaScript `JSON.stringify` for keys and primitive values, recursively sorted object keys in UTF-16 code unit order, and unchanged array order. The verifier checks the values parsed by JavaScript, so indentation and equivalent representations of those values do not affect the check. Use unique property names and represent exact large identifiers as strings.
