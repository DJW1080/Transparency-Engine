# Transparency Engine

Open the shield to see a page's network activity and canvas signals, change protection and save a signed receipt. The Firefox, Chrome and Microsoft Edge desktop pilots run locally without an account. Each browser profile has its own settings and signing key.

## 2.0.1 · Desktop review

[Download the review kit](output/Transparency-Engine-2.0.1-Review-Kit.zip) · [Offline examples](output/Transparency-Engine-2.0.1-Review.html) · [14 fixes and verification](docs/v2.0.1.md) · [Privacy](docs/privacy.md)

A deleted automatic report can no longer be saved again by a pending follow-up. The map uses request start times to decide which requests followed a click, and active investigations survive downloads. The Trace panel explains which activity its erase control clears. Upgrading from 2.0.0 keeps your automatic saving preference.

[Firefox ZIP](output/transparency-engine-2.0.1-firefox.zip) · [Chrome ZIP](output/transparency-engine-2.0.1-chrome.zip) · [Edge ZIP](output/transparency-engine-2.0.1-edge.zip). These are unsigned desktop review builds.

[Windows results](docs/v2.0.1.md#windows-verification) · Both runs passed all eight configurations with the corrected observer. Run 1 needed two job retries. Run 2 passed on the first attempt.

## 2.0.0 · Desktop review

[Download the review kit](output/Transparency-Engine-2.0.0-Review-Kit.zip) · [Try the offline examples](output/Transparency-Engine-2.0.0-Review.html) · [Install and test](docs/stage-31.md) · [Privacy](docs/privacy.md)

Open the extracted **Open review.html** file in a browser. Follow a redirect from a fictional news article, compare two checkout actions or inspect a click with no immediate request. The demo uses the extension’s map and local analysis without accessing live sites.

The desktop extensions now group requests and canvas reports around clicks and submit events. Select a destination to see the original evidence and what the provider match means. Findings stay in memory by default. Optional signed reports can include action times and readable site history.

[Firefox ZIP](output/transparency-engine-2.0.0-firefox.zip) · [Chrome ZIP](output/transparency-engine-2.0.0-chrome.zip) · [Edge ZIP](output/transparency-engine-2.0.0-edge.zip). These are unsigned review builds.

[Windows results](docs/stage-31.md#windows-verification) · Both runs passed all eight configurations after one retry each. Fourteen of the sixteen jobs passed on the first attempt, including all four Edge 159 jobs.

![The expanded extension shows the destination map alongside a click, its nearby activity and original evidence links.](docs/screenshots/stage-31-map.png)

## 1.1.0 · Stage 28 · Automatic investigations

**Unsigned desktop test builds** · [Firefox](output/transparency-engine-1.1.0-firefox.zip) · [Chrome](output/transparency-engine-1.1.0-chrome.zip) · [Edge](output/transparency-engine-1.1.0-edge.zip) · [Walkthrough and checks](docs/stage-28.md) · [Privacy](docs/privacy.md)

Browse a permitted page. The extension checks activity locally even with the shield closed. Open **Automatic investigation** under the live map to see what stood out and go straight to each original event. A canvas read near a request, for example, shows timing alone. It cannot establish that the request contained the drawing.

Findings stay in memory by default. For automatic signed reports, choose **Settings and privacy → Save signed reports**, select 1, 7 or 30 days and choose **Apply auto-save**. This affects new or reloaded pages across permitted sites. **Saved receipts** shows manual and automatic snapshots together. Anyone using the same browser profile can read them. Optional Trace watches still require a start, and their findings stay out of reports.

[See an automatic investigation on a local test page](docs/screenshots/stage-28-investigation.png)

## 1.0.0 · Stages 23–27

[Firefox](output/transparency-engine-1.0.0-firefox.zip) · [Chrome](output/transparency-engine-1.0.0-chrome.zip) · [Edge](output/transparency-engine-1.0.0-edge.zip) · [Installation and local test](docs/store/reviewer-guide.md) · [Checks and hashes](docs/stage-27.md) · [Privacy](docs/privacy.md)

[Install Firefox 1.0.0 from Mozilla](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/). The ZIPs above are unsigned desktop builds. Open the shield and choose **Expand**. [Filter the live map](docs/stage-23.md) by hostname, possible company, redirect or failure. Pick a request to see the browser response, [why a provider might match](docs/stage-25.md) and what to check next. [Open details follow the reviewed page](docs/stage-26.md).

**Trace** offers two new [optional checks](docs/stage-24.md) for device capabilities and element layout. Both start off. Reports identify the API and time. Ordinary layout code can trigger these calls, so a read alone cannot establish fingerprinting.

![The map shows the selected image request, a separate canvas report and what remains unknown.](docs/screenshots/stage-27-evidence.png)

## Stage 22 · Live trace map

**0.22.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.22.0-firefox.zip) · [Chrome](output/transparency-engine-0.22.0-chrome.zip) · [Edge](output/transparency-engine-0.22.0-edge.zip)

Open the shield to see the current tab’s requests grouped by destination. Choose **Expand** to keep watching the original tab while you use the site. Select a hostname and a request to see the evidence, follow a recorded redirect or review a tab block. **Replay** steps through retained events without repeating an action.

The map separates page reports from browser requests. A nearby request cannot establish that a page sent a drawing or a field value.

[Install and try the local example](docs/stage-22.md) · [Checks and hashes](docs/stage-22-validation.md) · [Windows results](docs/stage-22-validation.md#windows) · [Privacy](docs/privacy.md)

![The live trace map groups browser requests and shows the selected image request’s evidence.](docs/screenshots/stage-22-map.png)

## Stage 21 · What happened on this page?

**0.21.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.21.0-firefox.zip) · [Chrome](output/transparency-engine-0.21.0-chrome.zip) · [Edge](output/transparency-engine-0.21.0-edge.zip)

Open the shield and choose **Page summary**. See what the page reported reading and which hosts appeared in browser requests. Choose a destination to check the original rows, possible company matches and available tab controls.

In the local example, the page reported reading a drawing. The browser recorded one page load and two image requests. Nothing in those counts shows that the drawing was sent.

In **Trace → Check one action**, a request that appears to start after its receipt stops the check. You can inspect the [timing warning](docs/stage-21-timing.md) and the unassigned request before choosing **Clear rows and restart**. Trace never repeats your action.

[Try the example](docs/stage-21.md) · [Checks and hashes](docs/stage-21-validation.md) · [Windows results](docs/stage-21-validation.md#windows-verification) · [Usability pilot](docs/stage-21-pilot.md) · [Privacy](docs/privacy.md)

![The page summary separates a drawing read from three requests across two hosts.](docs/screenshots/stage-21-summary.png)

## Stage 20 · What did the page do around my action?

**0.20.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.20.0-firefox.zip) · [Chrome](output/transparency-engine-0.20.0-chrome.zip) · [Edge](output/transparency-engine-0.20.0-edge.zip)

In **Trace**, enable a read option and start a watch. Choose **Mark & go to tab**, try one action, then choose **Compare activity**. Page reports and browser requests appear separately. **Inspect first** points to a change worth checking. Open any nonzero count to see its original rows and nearby activity.

This local example shows a field read and a fetch call on both sides of the mark. The browser saw one request each time. Only the second matched the generated test address. Timing cannot identify the source field or prove delivery.

[Try both examples](docs/stage-20.md) · [Checks and hashes](docs/stage-20-validation.md) · [Windows results](docs/stage-20-validation.md#windows-verification) · [Pilot guide](docs/stage-20-pilot.md) · [Privacy](docs/privacy.md)

![One request on each side of the mark. The generated test address matches only after the mark.](docs/screenshots/stage-20-comparison.png)

## Stage 19 · What changed after the mark?

**0.19.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.19.0-firefox.zip) · [Chrome](output/transparency-engine-0.19.0-chrome.zip) · [Edge](output/transparency-engine-0.19.0-edge.zip)

In **Trace**, choose **Mark & go to tab**, do one thing on the page, then choose **Compare requests**. Select a nonzero count to inspect every contributing request and its redirect steps. The comparison includes rows hidden by the timeline filter.

In this local example the browser reported one request to `127.0.0.1` in each period. Before the mark, a query value matched a fictional address. After the mark, a query value matched its SHA-256 hash. The counts alone would have hidden that difference. Only the local receiver can confirm what arrived.

[Try the example](docs/stage-19.md) · [Checks and hashes](docs/stage-19-validation.md) · [Windows results](docs/stage-19-validation.md#windows-verification) · [Pilot guide](docs/stage-19-pilot.md) · [Privacy](docs/privacy.md)

![Two destinations each have one request before and after the mark. At the second destination an address match changes to a SHA-256 match.](docs/screenshots/stage-19-comparison.png)

## Stage 18 · Where did my test address appear?

**0.18.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.18.0-firefox.zip) · [Chrome](output/transparency-engine-0.18.0-chrome.zip) · [Edge](output/transparency-engine-0.18.0-edge.zip)

Start a five-minute **Trace** and choose **Review destinations** to see every retained request grouped by hostname, even when the timeline is filtered. Select a destination to open its original rows and follow redirects.

On a test page you control, turn on **Follow a generated test address** and **Also check its SHA-256 hash** before starting. In this fictional example, one request contained the address and the next contained its hash. Only the separate local receiver can confirm what arrived in the exercise.

[Try the local example](docs/stage-18.md) · [Test results and checksums](docs/stage-18-validation.md) · [Windows results](docs/stage-18-validation.md#windows-verification) · [Pilot guide](docs/stage-18-pilot.md) · [Privacy](docs/privacy.md)

![Fictional Trace watch with an address match at media.test and a SHA-256 match at cdn.test](docs/screenshots/stage-18-destinations.png)

## Stage 17 · What happened around this read?

**0.17.0 unsigned desktop test builds** · [Firefox](output/transparency-engine-0.17.0-firefox.zip) · [Chrome](output/transparency-engine-0.17.0-chrome.zip) · [Edge](output/transparency-engine-0.17.0-edge.zip)

Open **Trace** and start an ordinary five-minute watch. Select a reported read, choose **Review nearby requests** and open a destination. Or select a request to review nearby reads and script calls. **Review redirect steps** shows each browser-linked request with its own query result. A match can locate a generated test address in a URL. It cannot establish the source field or confirm delivery.

[Try the two local examples](docs/stage-17.md) · [Verification and limits](docs/stage-17-validation.md) · [Windows results](docs/stage-17-validation.md#windows-verification) · [Pilot guide](docs/stage-17-pilot.md)

![Fictional example with one exact match at the first redirect step only](docs/screenshots/stage-17-redirect.png)

## Stage 16 · What changed at this destination?

[Install Firefox 0.16.0 from Mozilla](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/) · [GitHub prerelease](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.16.0) · [Windows results](docs/stage-16-validation.md#windows-verification)

**0.16.0 unsigned desktop builds** · [Firefox](output/transparency-engine-0.16.0-firefox.zip) · [Chrome](output/transparency-engine-0.16.0-chrome.zip) · [Edge](output/transparency-engine-0.16.0-edge.zip)

Choose a destination in **Inspect → Find in saved receipts**, then **Compare two saves** for one page hostname. Follow a difference back to its signed rows. Each explanation separates what the browser recorded, what the request could reveal and what remains unknown.

To check a live page, open **Tab protections** in the shield. Review its blocks and temporary allowance together. Choosing a saved receipt never changes a rule.

[Try the local example](docs/stage-16.md) · [Validation](docs/stage-16-validation.md) · [Pilot guide](docs/stage-16-pilot.md) · [Privacy](docs/privacy.md)

![Comparing media.test on shop.test. Save 9 has two image rows and save 12 has one. The time ranges overlap and save 9 is partial.](docs/screenshots/stage-16-comparison.png)

## Stage 15 · Check what happened to a request

**0.15.0 unsigned desktop candidates** · [Firefox](output/transparency-engine-0.15.0-firefox.zip) · [Chrome](output/transparency-engine-0.15.0-chrome.zip) · [Edge](output/transparency-engine-0.15.0-edge.zip)

In **Inspect → Local history → Find recurring destinations**, choose a hostname and select **Review request evidence**. You can also start from **Find in saved receipts** on a destination you recognise.

In this example, the browser recorded three completions on one page and a failure on another. Choose **Failed 1 → Receipt 7 · Row 5** to see the original observation. A request can fail after data leaves the browser. Completion alone cannot establish who received it.

[Install and try it](docs/stage-15.md) · [Checks and hashes](docs/stage-15-validation.md) · [Pilot guide](docs/stage-15-pilot.md) · [Privacy](docs/privacy.md)

[Windows results](docs/stage-15-validation.md#windows-verification) · All eight Firefox, Chrome and Edge configurations passed the full 0.15.0 suite on the first attempt. The earlier Edge 159 timing and Chrome 159 observer failures did not recur. Their causes remain open.

![Request evidence for media.test with one failure on other.test and three completions on shop.test](docs/screenshots/stage-15-evidence.png)

## Stage 14 · Investigate a recurring destination

**0.14.0 unsigned desktop builds** · [Firefox](output/transparency-engine-0.14.0-firefox.zip) · [Chrome](output/transparency-engine-0.14.0-chrome.zip) · [Edge](output/transparency-engine-0.14.0-edge.zip)

Choose **Inspect → Local history → Find recurring destinations** to see which exact hosts appear under more than one saved page hostname. Check the original rows and the source for any provider association. Repeated requests alone cannot prove tracking or delivery.

On your own test page, choose **Find on this page** in the shield to select a current GET image, try a tab block and undo it. The extension never applies a rule from a saved receipt.

[Install and try the fictional shop](docs/stage-14.md) · [Checks and hashes](docs/stage-14-validation.md) · [Pilot guide](docs/stage-14-pilot.md) · [Privacy](docs/privacy.md)

[Windows results](docs/stage-14-validation.md#windows-verification) · All eight configurations passed the Stage 14 checks on the first attempt. The full suite passed after retries on Chrome 159 and Edge 159. The observer and timing failures remain under investigation.

![Two recurring destinations in four verified receipts](docs/screenshots/stage-14-recurring.png)

## Stage 13 · Where else did I see this destination?

**0.13.0 unsigned desktop builds** · [Firefox](output/transparency-engine-0.13.0-firefox.zip) · [Chrome](output/transparency-engine-0.13.0-chrome.zip) · [Edge](output/transparency-engine-0.13.0-edge.zip)

Open **Inspect**, expand a destination and choose **Find in saved receipts**. See which pages in this profile’s saved history made requests to the exact same hostname. Select a receipt and a row number to check what the browser observed. You decide which snapshots to save. Searching changes no protection settings.

In this fictional example four rows match across three receipts from two page hostnames. Two saves can contain the same request. The result cannot tell you how many times you visited, whether a server received data or whether anyone linked the activity.

[Install and try two local pages](docs/stage-13.md) · [Validation and checksums](docs/stage-13-validation.md) · [Pilot guide](docs/stage-13-pilot.md) · [Privacy](docs/privacy.md)

[Windows results](docs/stage-13-validation.md#windows-verification) · All eight configurations passed the new search on the first attempt. The full suite passed after retries on Firefox 162 and Edge 159.

![Saved destination search for media.test showing a partial receipt and an excluded save](docs/screenshots/stage-13-destination.png)

## Stage 12 · What changed during one action?

**0.12.0 unsigned desktop builds** · [Firefox](output/transparency-engine-0.12.0-firefox.zip) · [Chrome](output/transparency-engine-0.12.0-chrome.zip) · [Edge](output/transparency-engine-0.12.0-edge.zip)

[Load the matching ZIP](docs/stage-12.md#install-for-testing) in a separate test profile. Use Firefox 153+ for the full comparison, or Chrome or Edge 145+. Firefox 140 can show observations with an inconclusive result.

Choose **Trace → Check one action**. Watch two quiet periods, then try one harmless action on the same page. Select a count to inspect the original requests. The comparison separates patterns that were already varying from changes during your action. A difference in timing cannot prove cause or delivery.

[Try the fictional shop](docs/tracing.md#check-one-action) · [Read the results](docs/stage-12.md#how-to-decide-what-changed) · [Validation and checksums](docs/stage-12-validation.md) · [Pilot guide](docs/stage-12-pilot.md) · [Privacy](docs/privacy.md)

[Windows results](docs/stage-12-validation.md#windows-verification) · All eight configurations passed on Windows Server 2025. Edge 145 passed on retry after timing warnings in the five-pass address test.

![The local shop showed a single image and a single stock request only during the action period.](docs/screenshots/stage-12-check.png)

## Stage 11 · Try a tab block and check the result

[Download v0.11.0](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.11.0) for [Firefox](https://github.com/DJW1080/Transparency-Engine/releases/download/v0.11.0/transparency-engine-0.11.0-firefox.zip), [Chrome](https://github.com/DJW1080/Transparency-Engine/releases/download/v0.11.0/transparency-engine-0.11.0-chrome.zip) or [Edge](https://github.com/DJW1080/Transparency-Engine/releases/download/v0.11.0/transparency-engine-0.11.0-edge.zip). These unsigned desktop builds are for separate test profiles.

[Install and try the local exercise](docs/stage-11.md) · [Screenshots](docs/stage-11.md#reading-the-shield) · [ZIP checksums](docs/stage-11.md#package-checks)

Before entering details, choose a request in the shield and review its destination. **Block in this tab** lets you limit future matches. Try a harmless action again and reopen the shield. Open the matching rows, then choose **Undo block** to remove the rule. The extension never replays a request for you.

In our fictional shop the image arrived once before the block, zero times during it and once after undo. The shop could still check stock each time. Only the local test server could confirm those counts. **A failed request can still reach a server.**

[Advanced Trace checks](docs/tracing.md) now flag route changes. [Check an alias](docs/tracing.md#check-an-alias) can draft a private follow-up for you to review. The [signed receiver experiment](docs/receiver-lab.md) runs separately. [Test results](docs/stage-11-validation.md) · [Pilot guide](docs/stage-11-pilot.md) · [Privacy](docs/privacy.md)

[Windows results](docs/stage-11-validation.md#windows-verification) · All eight configurations passed on Windows Server 2025. The two Edge 159 jobs needed a retry after timing warnings.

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

## Stage 10 · Does the change repeat?

[Installation and examples](docs/stage-10.md) · [ZIP checksums](docs/stage-10.md#local-verification) · [Windows results](docs/stage-10.md#windows-verification) · [Privacy](docs/privacy.md)

- **Trace → Start controlled test** checks five passes on a page you control. Repeat fictional address A twice, try B twice and return to A. See which request patterns follow the value or its SHA-256 digest, which vary at baseline and which remain unclear. Open a row for its destination, outcome and available company evidence.
- **Inspect → Compare receipts → Check an unchanged visit** adds a second unchanged visit between A and B. The inspector verifies each signature locally and separates ordinary variation from changes in B.
- [Practise offline](output/Controlled-test-demo.html) or [compare three fictional receipts](output/Compare-receipts-demo.html). Open these HTML files locally. The simulations make no external requests.

## Stage 9 · Compare two signed receipts

**0.9.0 previous candidate** · [Stage 9 ZIPs and instructions](docs/stage-9.md). The previous GitHub release was [v0.7.1](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1).

Choose **Inspect → Compare receipts** to see how two records for the same site differ. Select a count on either side to open the original signed rows. Matching totals can hide a new destination or a changed outcome. The comparison cannot establish cause, consent or delivery.

- [Walkthrough, scope and test results](docs/stage-9.md) · [Original brief and product research](docs/stage-9-research.md)
- Run `node tools/receipt-demo.mjs` and open `output/Compare-receipts-demo.html` for a self-contained example with fictional data. The demo works offline without installation.
- To examine your own signed JSON files offline, open [the Inspector](extension/inspector.html) directly from your local copy.

## Stage 8 · Does the request change with the address?

**0.8.0 test candidate** for [Firefox](#firefox-080), [Chrome](#chrome-080) and [Microsoft Edge](#microsoft-edge-080). These unsigned builds are for desktop test profiles. For the full repeat comparison use Firefox 153+, Chrome 145+ or Edge 145+.

- **Shield → Trace ↗ → Repeat a test** compares three passes using fictional addresses A, B and A again. It can distinguish a changing query value or SHA-256 digest from an unchanged copy. [Try the local exercise](docs/tracing.md#repeat-a-test-with-two-fictional-addresses).
- **Shield → Inspect** shows missing coverage, totals and up to three findings. **View rows** opens the original evidence, even after filtering or sorting. The same numbers appear in print and verified saved receipts.
- A browser match cannot establish delivery or later use. The local exercise has a separate receiver for confirmation. Live test values and matches stay out of signed receipts.

![Example result from the local exercise](docs/store/images/chrome-repeat.png)

[Validation and ZIP checksums](docs/stage-8-validation.md) · [Privacy](docs/privacy.md) · [Australian pilot](docs/stage-8-pilot.md) · [Implementation plan](docs/stage-8.md)

## Stage 7 · Which company and what evidence?

- **Inspect → Company matches** groups destinations by reviewed provider. Select a company or **No company match**, filter the results by browser stage, then expand a host to check the sources. Search also covers documented parent companies. A host association cannot identify who received the data.
- **Prepared to send** and **Response started** are separate browser observations. When available, these now appear in ordinary signed snapshots, independently of Trace. Older JSON files still verify. Neither signal confirms the contents or server use.
- **Trace ↗ → Follow a generated test address** looks for an exact match in a URL query on a page you control. This separate opt-in keeps the generated address and match results out of signed snapshots. [Try the two local cases](docs/stage-7.md#follow-a-test-address).
- The [directory](docs/stage-7-directory.md) covers 20 endpoint patterns and 12 providers. The [seven Standard blocking rules](docs/trackers.md) are unchanged.

See the [Stage 7 guide](docs/stage-7.md) for privacy limits and an explanation of the evidence. The [0.7.1 retest](docs/stage-7-retest.md) covers the twelve [0.7.0 audit findings](docs/code-audit-0.7.0.md).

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

## Microsoft Edge 0.8.0

Extract the [Edge test ZIP](output/transparency-engine-0.8.0-edge.zip) or use the generated `output/edge` folder. In a separate desktop Edge profile, open `edge://extensions`, enable **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`. Reload an ordinary website and open the shield.

Edge shares Chrome’s **Allow in this tab** behaviour. Matching GET requests may repeat until you revoke the exception. Use the Edge package for receipts labelled **Microsoft Edge**. See the [Edge testing guide](docs/edge.md).

## Chrome 0.8.0

Use the [Chrome test ZIP](output/transparency-engine-0.8.0-chrome.zip) for desktop Chrome 145 or later in a separate test profile. This local pilot requires Developer mode.

1. Extract the Chrome ZIP into a folder you can leave in place. If you built the project locally, the ready-to-load folder is `output/chrome`.
2. Go to `chrome://extensions`, turn on **Developer mode** and click **Load unpacked**. Select the folder containing the extracted `manifest.json`.
3. Pin **Transparency Engine** in the Extensions menu. Open or reload a regular website, then click the shield. Check website access if the timeline reports gaps.

Standard blocks listed third-party destinations. Strict expands protection across all sites. **Allow in this tab** can let multiple matching requests through until you revoke it. See the [Chrome guide](docs/chrome.md) for the exact scope, the local test, build steps, and how to interpret failures.

## Firefox 0.8.0

Use **Firefox 153 or newer** for the full three-pass result. Firefox 140–152 can show matching rows but must report **Inconclusive** because the browser cannot supply the document identity this test requires. [Mozilla introduced this in Firefox 153](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/153).

Version 0.8.0 is a local pilot for Firefox desktop 140 or later. Open the toolbar shield to see the current page’s network requests, inspect possible canvas fingerprinting signals, set blocking rules and save a signed activity receipt. No build, account or external service is required.

### Load the Firefox pilot

Use the [Firefox test ZIP](output/transparency-engine-0.8.0-firefox.zip) and leave it compressed. Use a separate test profile to keep the pilot apart from an installed release.

1. Open Firefox and enter `about:debugging#/runtime/this-firefox` in the address bar.
2. Choose **Load Temporary Add-on**. Select `transparency-engine-0.8.0-firefox.zip`. For development, select [extension/manifest.json](extension/manifest.json) instead.
3. Open a regular website in a normal window, or reload a tab that was already open. Use Firefox’s Extensions menu to open **Transparency Engine**. Pin it to the toolbar for easier access.
4. If the panel reports limited coverage, use **Grant website access** to restore the requested permissions. Reload the website. A test profile is a good way to try the pilot away from everyday browsing.

The ZIP is unsigned. Firefox unloads [temporary extensions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) on restart. Some local data, such as settings, can survive temporary removal.

The [0.8.0 submission worksheet](docs/store/firefox.md) is historical. Mozilla now distributes [the signed Firefox extension](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/).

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
- Mode, saved hostname rules and the automatic report preference persist in extension local storage. If you register an alias, the separate local IndexedDB [alias book](docs/tracing.md#check-an-alias) persists until you delete its records. A non-extractable signing key is created in local IndexedDB on first inspection, export or automatic signing. The background keeps each pending preview in memory for up to 15 seconds. Only the designated inspector or print tab can receive it, once. Preview tabs and downloaded files may outlive the timeline. Treat hostnames, times and signed exports as sensitive. The public key can link receipts.
- The signature protects the snapshot as it was signed. The PDF is a readable summary. Use the original JSON and separately saved references to verify integrity. See [offline verification and its limits](docs/receipts.md).
- Scope excludes top-level blocking, private windows, Firefox restricted pages, unsupported protocols, traffic without a tab, other apps and server-side transfers. Standard mode uses a deliberately short list. The opt-in audio signal covers two buffer APIs. Hardware probing and page geometry remain outside this pilot.

### Firefox development

Firefox loads the files in [extension](extension/) directly. The background event page applies [policy](extension/policy.js), correlates request outcomes through the [engine](extension/engine.js), and signs exports through [receipts](extension/receipts.js). Page signals cross an isolated content script. Only the extension popup can issue commands. The popup, inspector and print view use local HTML, CSS and JavaScript. The shared [identification rules](extension/identify.js) run on-device.

Use Node.js 22 or later, Python 3.9 or later and desktop Firefox on PATH. Set the `FIREFOX` environment variable to the executable if needed. No npm packages are required to build or run the tests.

```sh
node --test tests/*.test.mjs
python3 tools/package.py
python3 -B tests/firefox.py --addon output/transparency-engine-0.11.0-firefox.zip --rounds 100
```

The packaging script checks the manifest and ZIP contents. The integration runner uses a temporary profile, loopback server and Firefox’s built-in Marionette driver. It sets `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` only for its temporary Firefox subprocess. Run it on a trusted development computer. It loads the popup document as a tab targeting the fixture, exercises the controls, checks the server counts, and verifies both original and altered receipts. Add `--screenshots /tmp/te-check` on Linux to capture images and an A4 sample PDF. Omit `--addon` to test the source directory.

For optional packaging checks, run `web-ext lint --source-dir=extension` with Mozilla’s web-ext installed. Before wider release, test supported operating systems, assess breakage on representative sites and review the permissions, storage and signing design independently.

## Licence

Copyright (c) 2026 DJW1080. The [MIT License](LICENSE) applies to this project and is included in the Firefox, Chrome and Edge packages for 0.8.0, 0.9.0, 0.10.0 and 0.11.0.
