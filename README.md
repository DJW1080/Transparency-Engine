# Transparency Engine

Open the shield to see a page's network activity and canvas signals, change protection and save a signed receipt. The Firefox, Chrome and Microsoft Edge desktop pilots run locally without an account. Each browser profile has its own settings and signing key.

## Stage 10 in action

[Download v0.10.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.10.0) for Firefox, Chrome and Microsoft Edge. Choose the ZIP for your browser under **Assets**. These unsigned desktop builds are for separate test profiles.

[Screenshot walkthrough](docs/screenshots.md) · [Try the offline demos](docs/screenshots.md#offline-examples) · [Stage 10 source](https://github.com/DJW1080/Transparency-Engine/tree/v0.10.0)

**What happens if you allow one image?** In [Firefox](docs/screenshots.md#firefox), open a blocked image request and choose **Allow once**. Only the second of three attempts reached our local server. The timeline shows the newest request first.

<p align="center">
  <a href="docs/screenshots/firefox-allow-once.png"><img src="docs/screenshots/firefox-allow-once.png" width="366" alt="Firefox shows a cancelled image request to 127.0.0.1 and offers Allow once."></a>
  <a href="docs/screenshots/firefox-activity.png"><img src="docs/screenshots/firefox-activity.png" width="360" alt="Firefox Strict mode blocked the first and third requests. A one-time exception allowed the middle request."></a>
</p>

**Can you spot a hashed email address?** In this [Chrome test](docs/screenshots.md#chrome), the page put a SHA-256 hash in the URL. The hash changed when we switched from fictional address A to B. The original hash returned when we switched back.

![Chrome matched the hashes of A, A, B, B and A in five consecutive requests. Each pass links to its original row.](docs/screenshots/chrome-hash-matches.png)

See how to [follow an image redirect in Edge](docs/screenshots.md#edge) or [find differences between three signed receipts](docs/screenshots.md#compare-receipts).

These screenshots use the [v0.10.0 test builds](https://github.com/DJW1080/Transparency-Engine/blob/v0.10.0/docs/stage-10.md#install-in-an-isolated-desktop-profile). The extension source on `main` is still v0.7.1.

## Stage 7 · Which company and what evidence?

**[Download 0.7.1 on GitHub](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1)** for [Firefox](#firefox-071), [Chrome](#chrome-071) or [Microsoft Edge](#microsoft-edge-071). Choose the ZIP named for your browser under **Assets**. These unsigned desktop test builds share an on-device directory and keep the permissions from 0.6.0.

- **Inspect → Company matches** groups destinations by reviewed provider. Select a company or **No company match**, filter the results by browser stage, then expand a host to check the sources. Search also covers documented parent companies. A host association cannot identify who received the data.
- **Prepared to send** and **Response started** are separate browser observations. When available, these now appear in ordinary signed snapshots, independently of Trace. Older JSON files still verify. Neither signal confirms the contents or server use.
- **Trace ↗ → Follow a generated test address** looks for an exact match in a URL query on a page you control. This separate opt-in keeps the generated address and match results out of signed snapshots. [Try the two local cases](docs/stage-7.md#follow-a-test-address).
- The [directory](docs/stage-7-directory.md) covers 20 endpoint patterns and 12 providers. The [seven Standard blocking rules](docs/trackers.md) are unchanged.

See the [Stage 7 guide](docs/stage-7.md) for privacy limits and an explanation of the evidence. The [0.7.1 retest](docs/stage-7-retest.md) covers the twelve [0.7.0 audit findings](docs/code-audit-0.7.0.md). Use the 0.7.1 packages below for testing.

## Stage 6 · What left the page?

The **0.6.0** development builds add [a guided investigation](docs/stage-6.md) for Firefox, Chrome and Microsoft Edge. Use [the local example](docs/stage-6.md#try-the-two-email-cases) to compare an unrelated counter with a synthetic address that a test server confirms it received.

- **Trace ↗** separates page reports, the browser's preparation to send, responses and possible service purposes. Audio buffer reads and a local check for email-shaped URL query values are separate opt-ins. The check keeps only a category for the live view. A match cannot establish which field it came from or what a remote service received.
- **Block in this tab** stops future matching resources by site, destination, method and type. Review the scope before confirming. Use **Tab blocks** to remove one.
- **Inspect → Save to history** keeps a signed snapshot locally for 1, 7 or 30 days. History holds up to 30 snapshots. Anyone with this profile can read them. Expired entries are removed while history is open or on its next use.
- **Check an alias** compares your sender notes with exact destinations in a verified signed JSON for the same site. This can suggest where to investigate. It cannot establish that the site sold or shared the address.

See the [browser checks and outstanding work](docs/stage-6-validation.md) and the [plans for Windows and public reporting](docs/stage-6-wider-coverage.md). No native monitor or reporting service runs in these builds.

## Stage 5 · Compare requests

The **0.5.0** development builds for Firefox, Chrome and Microsoft Edge let you compare one page before and after an action. Open **Trace ↗**, start a trace and let the page settle. Choose **Mark & go to tab**, try one action, then return to Trace and select **Compare requests**. Select a count to inspect the latest matching request in that period.

The counts show what the browser observed. They cannot identify the cause or the data a request carried. The comparison stays in the trace tab and uses the existing permissions. [Try the local example and see the Stage 5 checklist](docs/stage-5.md). The [Stage 4 prerelease](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.4.0) remains available.

## Stage 4 · Trace my data

Choose **Trace ↗** in the shield. Opening the tools does not start a watch. These tools first shipped in Firefox and Chrome **0.4.0** and are included in the Edge pilot.

- **Live trace** watches a single page for up to five minutes. Select canvas reads, email field reads or both. Email monitoring starts off. Review script calls alongside browser requests, select a request and look back at nearby reports. A read can happen without a transfer.
- **Flow lab** uses synthetic addresses to explore eight scenarios, including a hash, a separate copy and an unrecognised encoding. The simulation sends nothing.
- **Check an alias** remembers a site and a keyed comparison code for a forwarding address you supply. If unexpected mail arrives, check the recipient manually. The extension has no access to your mailbox.

[Try a controlled example and review privacy limits](docs/tracing.md). The new tools share no data with the signed receipt. The existing activity timeline and protection continue independently. The [Stage 3 release](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.3.0) is also available.

## Stage 3 · Request identification

All three pilots share the local request inspector introduced in 0.3.0. Choose a request to see its destination, likely use, requesting context, possible information and browser outcome. An **Endpoint match** uses a documented route. **Known host** describes a service associated with that hostname. **Request type only** means the provider is unknown. These labels leave the seven Standard blocking rules unchanged.

Select **Inspect** to sign a snapshot on this device and open it in a new tab. Expand a host to see the individual rows and references. Search by service or initiating host, or filter for endpoints, redirect chains or completed POSTs. **Export receipt** saves a signed JSON file or shows a printable copy. In Settings, verify a previously saved JSON and choose **Inspect saved receipt**. See the [evidence guide](docs/receipts.md) for examples, privacy limits and how to compare saved references.

To try a redirect safely, run `python3 tests/fixture.py`, open [the local test page](http://localhost:8765/) in Standard mode and click **Load a cacheable image through a redirect**. Choose **Inspect → Redirect chains**. The image should show HTTP 307 followed by HTTP 200 with a shared chain number. Browser caching can change what appears on a repeat visit.

## Microsoft Edge 0.7.1

Extract the [Edge test ZIP](output/transparency-engine-0.7.1-edge.zip) or use the generated `output/edge` folder. In a separate desktop Edge profile, open `edge://extensions`, enable **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`. Reload an ordinary website and open the shield.

Edge shares Chrome’s **Allow in this tab** behaviour. Matching GET requests may repeat until you revoke the exception. Use the Edge package for receipts labelled **Microsoft Edge**. See the [Edge testing guide](docs/edge.md).

## Chrome 0.7.1

Use the [Chrome test ZIP](output/transparency-engine-0.7.1-chrome.zip) for desktop Chrome 145 or later in a separate test profile. This local pilot requires Developer mode.

1. Extract the Chrome ZIP into a folder you can leave in place. If you built the project locally, the ready-to-load folder is `output/chrome`.
2. Go to `chrome://extensions`, turn on **Developer mode** and click **Load unpacked**. Select the folder containing the extracted `manifest.json`.
3. Pin **Transparency Engine** in the Extensions menu. Open or reload a regular website, then click the shield. Check website access if the timeline reports gaps.

Standard blocks listed third-party destinations. Strict expands protection across all sites. **Allow in this tab** can let multiple matching requests through until you revoke it. See the [Chrome guide](docs/chrome.md) for the exact scope, the local test, build steps, and how to interpret failures.

## Firefox 0.7.1

Version 0.7.1 is a local pilot for Firefox desktop 140 or later. Open the toolbar shield to see the current page’s network requests, inspect possible canvas fingerprinting signals, set blocking rules and save a signed activity receipt. No build, account or external service is required.

### Load the Firefox pilot

Use the [Firefox test ZIP](output/transparency-engine-0.7.1-firefox.zip) and leave it compressed. Use a separate test profile to keep the pilot apart from an installed release.

1. Open Firefox and enter `about:debugging#/runtime/this-firefox` in the address bar.
2. Choose **Load Temporary Add-on**. Select `transparency-engine-0.7.1-firefox.zip`. For development, select [extension/manifest.json](extension/manifest.json) instead.
3. Open a regular website in a normal window, or reload a tab that was already open. Use Firefox’s Extensions menu to open **Transparency Engine**. Pin it to the toolbar for easier access.
4. If the panel reports limited coverage, use **Grant website access** to restore the requested permissions. Reload the website. A test profile is a good way to try the pilot away from everyday browsing.

The ZIP is unsigned. Firefox unloads [temporary extensions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) on restart. Some local data, such as settings, can survive temporary removal.

Version 0.1.0 was submitted to Mozilla for signing and public distribution under the [MIT License](https://spdx.org/licenses/MIT.html). Once Mozilla publishes the signed version, you can install it from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/transparency-engine/).

### Try a controlled example in Firefox

From the project directory, run the local fixture with Python 3.9 or later.

```sh
python3 tests/fixture.py
```

On Windows, `py -3 tests/fixture.py` also works if the Python launcher is installed. Open [the local test page](http://localhost:8765/) in Firefox with the extension loaded. It reads a drawing and has a button that requests a separate image from a second hostname on the same computer.

1. Open the shield. Look for **Canvas read**. No image request has been made yet.
2. Choose **Strict**. Return to the page and select **Request the image**. The image should be unavailable and the server count should remain zero.
3. Open the shield, select the blocked `127.0.0.1` request and choose **Allow once**. Click **Request the image** again within 60 seconds without reloading the page. The terminal should report one arrival.
4. Click the page button a third time. The image should be unavailable again. The total at the server should still be one.
5. Open **Export receipt**, review the preview and choose **Save JSON**. Save the fingerprint and checkpoint separately. Use **Print / PDF** on the same screen for a readable copy. The gear menu can check the downloaded JSON offline.
6. Return to **Standard** when finished. Stop the test server with Ctrl+C.

### Firefox controls and evidence

| Control | Effect on future requests |
| --- | --- |
| Standard, the default | Blocks third-party requests matching the seven [listed service domains](docs/trackers.md) and their subdomains. Allows other covered requests by default. |
| Strict | Blocks covered third-party resources by default. This can stop sign-in, payments and video playback. The selector changes the mode for **all** sites. |
| Block here / Always allow here | Saves a rule for this exact top-level hostname and destination hostname. Rules apply across paths, ports and HTTP/HTTPS. A saved rule overrides the mode. Use **Site rules** to remove it. |
| Allow once | Overrides the saved site rule or mode for the next matching GET in this tab, to this hostname and of this resource type. A different path or port may match. One pending grant per tab. It expires on use, after 60 seconds, on a top-level navigation attempt or when revoked. Losing website access, restoring a cached page or suspending the background can also end it early. The extension never resubmits a form. |
| Block in this tab | Takes priority over exceptions. Blocks future matching requests for this exact top site and destination, method and resource type until removal, tab close or session end. All HTTP(S) paths and ports are included. |
| Clear | Stops a live trace for this page and discards its timeline and temporary grant. Tab blocks, saved rules, local history, the signing key and exported files remain. |

**Allowed** records the engine’s decision. Check the event detail for completion, a cache hit, redirection, failure or an unconfirmed outcome. **Blocked** requires a block decision and Firefox reporting cancellation. Another extension or browser protection may also affect a request. The toolbar badge counts confirmed cancellations among retained entries.

A **Canvas read** is a page-reported call to `toDataURL`, `toBlob` or `getImageData`. Reports are batched for about 180 ms per frame, with counts capped at 10,000 per API per batch. Page code can imitate or suppress them. Event times reflect observation on the device. Timing cannot establish that a site sent image data or intended to identify someone.

### Firefox privacy and limits

- Firefox supplies [request events](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest) and destination metadata for permitted sites. Broad HTTP and HTTPS access is necessary to see requests from the page to other hosts. The extension uses blocking permission to cancel covered requests before they proceed. It never substitutes fabricated device values.
- The extension makes no network calls of its own. It has no analytics, server, membership check, public reporting or automatic bypass. It discards full URLs, query strings and paths from records. It does not request headers, cookies, form contents, message bodies or image pixels. Optional email access signals record the category of a script read without collecting the field value.
- Up to 200 entries per current page in up to 48 tabs are kept in memory using [Firefox session storage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session). A new document starts a fresh timeline. A failed navigation or HTTP 204 response leaves the current page in place. Returning to a cached page starts a fresh timeline marked partial. A linked top-level redirect keeps the earlier steps of that same navigation. Closing the tab discards its timeline. Earlier entries can be evicted. The panel indicates known gaps. Capture can also miss events.
- If saved settings cannot be read, Firefox temporarily applies Strict without saved site rules. If session storage cannot be read, saved tab blocks may be unavailable. The shield warns about missing protection. The background retries on later requests and commands.
- Mode and saved hostname rules persist in extension local storage. If you register an alias, the separate local IndexedDB [alias book](docs/tracing.md#check-an-alias) persists until you delete its records. A non-extractable signing key is created in local IndexedDB on first inspection or export. The background keeps each pending preview in memory for up to 15 seconds. Only the designated inspector or print tab can receive it, once. Preview tabs and downloaded files may outlive the timeline. Treat hostnames, times and signed exports as sensitive. The public key can link receipts.
- The signature protects a snapshot at export. The PDF is a readable summary. Use the original JSON and separately saved references to verify integrity. See [offline verification and its limits](docs/receipts.md).
- Scope excludes top-level blocking, private windows, Firefox restricted pages, unsupported protocols, traffic without a tab, other apps and server-side transfers. Standard mode uses a deliberately short list. The opt-in audio signal covers two buffer APIs. Hardware probing and page geometry remain outside this pilot.

### Firefox development

Firefox loads the files in [extension](extension/) directly. The background event page applies [policy](extension/policy.js), correlates request outcomes through the [engine](extension/engine.js), and signs exports through [receipts](extension/receipts.js). Page signals cross an isolated content script. Only the extension popup can issue commands. The popup, inspector and print view use local HTML, CSS and JavaScript. The shared [identification rules](extension/identify.js) run on-device.

Use Node.js 22 or later, Python 3.9 or later and desktop Firefox on PATH. Set the `FIREFOX` environment variable to the executable if needed. No npm packages are required to build or run the tests.

```sh
node --test tests/*.test.mjs
python3 tools/package.py
python3 -B tests/firefox.py --addon output/transparency-engine-0.7.1-firefox.zip --rounds 100
```

The packaging script checks the manifest and ZIP contents. The integration runner uses a temporary profile, loopback server and Firefox’s built-in Marionette driver. It sets `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` only for its temporary Firefox subprocess. Run it on a trusted development computer. It loads the popup document as a tab targeting the fixture, exercises the controls, checks the server counts, and verifies both original and altered receipts. Add `--screenshots /tmp/te-check` on Linux to capture images and an A4 sample PDF. Omit `--addon` to test the source directory.

For optional packaging checks, run `web-ext lint --source-dir=extension` with Mozilla’s web-ext installed. Before wider release, test supported operating systems, assess breakage on representative sites and review the permissions, storage and signing design independently.
