# Where Transparency Engine stands

17 December 2026 · Product research and development review

## What can a person check for themselves?

**Lead with a question someone can answer from the evidence.** When I change what I enter, does a browser request change with it? When I return another day, what changed in the record? Can I show someone the rows behind that answer without sending them the contents of my form?

Transparency Engine connects three activities in Firefox, Chrome and Edge. Each has precedents. The case for this product is the way a person can move between them, including knowing when the evidence runs out.

### Three checks, three different conclusions

1. **Test a value.** On a controlled page, enter fictional address A, then B, then A. Trace distinguishes a changing whole query value or its SHA-256 digest from a stale copy that stays at A. A request can follow the value even when another script supplied it.
2. **Inspect the record.** Open a finding and read the numbered request, browser outcome and available context. An ordinary receipt signs these observations. Live addresses, matches and pass labels stay outside it.
3. **Revisit a claim.** The new 0.9.0 comparison verifies two signed snapshots for the same top hostname. It highlights changes and opens the original rows on either side. The comparison itself is an interpretation.

### Why the distinction matters

[Formspill](https://chromewebstore.google.com/detail/formspill-website-privacy/nfmikodhbmphogmllefhefjgldhagikk) already tests made-up form values and hashes. [SiteEgress](https://siteegress.com/siteegress/docs/) already compares privacy choices and exports receipts. [TCAudit](https://chromewebstore.google.com/detail/tcaudit/bagnpiloiiofadcmiglhooebiidogipb) already documents signed browser evidence. “First privacy receipt”, “first leak detector” and “proof of sale” would all be poor claims.

**Suggested product wording.** Test a fictional email address, see which requests follow it, and check what changed between two signed browser records. Your records stay on your device unless you share them.

**Method.** Reviewed the seven-page project brief, Stage 8 code, local Stage 9 changes and tests, product documentation, store descriptions, regulator findings and research papers. Competitor capabilities are documented claims. No competitor was installed or benchmarked. The sample is targeted and cannot prove exclusivity or market demand.

## How the build compares with the brief

Page numbers count the cover as page 1. The printed footer starts one page later. The cover is dated 19 May 2026. The comparison separates the Stage 8 candidate from the changes made in this review.

| Brief | Evidence in the project | What remains open |
| --- | --- | --- |
| Choice and control · p. 2 | Standard and Strict modes, scoped tab blocks, explicit exceptions and revocation. No automatic fabrication of page data. | No universal control over all data leaving the device. An allow decision records a policy action. It cannot demonstrate informed consent. |
| Capture · p. 3 | Per-page request metadata, host, method, type, outcome, redirect steps and available browser stages. A live timeline remains visible alongside blocking. | No system-wide traffic or production body inspection. A sender, recipient, downstream transfer or purpose may still be unknown. |
| Techniques · pp. 3–4 | Canvas reports, optional audio and email-field observations, live request comparison and the A/B/A test. Observed API calls may have legitimate uses. | No hardware or layout monitoring, general behavioural profiling detector or proof of identity matching. Page signals can be imitated or missed. |
| Explain · pp. 4–5 | Company associations, local sources, caveats and links to supporting rows. Stage 9 compares outcome counts across two receipts. | The directory has 20 reviewed endpoint patterns and 12 providers. Standard has seven blocking rules. No validated risk score or complete ownership map. |
| Record · pp. 2, 5 | Ordered events are hash-linked inside a signed snapshot. Users can keep up to 30 snapshots for 1, 7 or 30 days and verify JSON offline. | The 200-entry timeline can drop older rows. Saved snapshots expire or can be deleted. No continuous append-only log or independent timestamp. |
| Public service · pp. 2, 4–5 | Local, account-free browser builds and a proposed Australian pilot. No automatic report uploads. | No Windows proxy, public dashboard, registration, Australian access gate or inactivity bypass. Each changes the trust model and needs a separate decision. |
| Usability · pp. 6–7 | Plain-language summaries, source links, print views, keyboard checks and controlled examples. | Screen-reader sessions, physical Windows 11 checks, independent review and the proposed Australian study are outstanding. |

**A tension to resolve.** The brief promises truthful information and also calls for greater control. Keep the test clearly labelled, manual and limited to pages under the tester’s control. Never silently substitute invented identity data in real transactions.

## The closest alternatives

These tools address the same practical questions. A tick for “reports” would hide meaningful differences in what is recorded, where it goes and how it can be checked.

| Tool and first-party source | What the provider describes | What that changes for us |
| --- | --- | --- |
| [Formspill](https://chromewebstore.google.com/detail/formspill-website-privacy/nfmikodhbmphogmllefhefjgldhagikk) | Made-up data in a private test window, form and hash detection, timing and attempts to block matched transmissions. | Its advertised field coverage and containment are stronger. Our manual reversal tests whether a value changes back. A test page can actually send the marker. |
| [SiteEgress](https://siteegress.com/siteegress/docs/) | Local service intelligence, privacy checkpoints before and after a choice, sanitised parameter names and an HTML receipt. | The closest overlap in consumer workflow. Our opt-in test matches whole synthetic query values. Our comparison rechecks both source signatures and links to their original rows. |
| [TCAudit](https://chromewebstore.google.com/detail/tcaudit/bagnpiloiiofadcmiglhooebiidogipb) | An account and draft audit, consent and storage capture, optional debugger collection and device-signed evidence sent to the connected organisation. | Better fit for a managed audit. Our smaller record can be reviewed offline with no account or central collection. It has no independent organisational witness. |
| [Privacy Inspector for Firefox](https://addons.mozilla.org/en-US/firefox/addon/privacy-inspector1/) | Local consent snapshots, cookie and storage changes, selected request headers, hashes and document exports. | More state detail for consent investigations. Our signed snapshots exclude those values, so unchanged request groups cannot establish unchanged storage. |
| [Maris Stella](https://marisstella.app/consent-change-record/) | Local comparison of two supplied browser traces for added or removed requests and storage keys, with a separate HAR comparison tool. | Local comparison itself is established. We start with signed, reduced records and can identify an outcome change even when counts match. We cannot reconstruct full HAR detail. |
| [Site Behavior Lab](https://sitebehavior.org/methodology/) | Fresh Chromium contexts, optional fictional typing, consent choices and evidence for requests and storage. The [project](https://github.com/iAnonymous3000/site-behavior-lab) links findings to records. | Automated visits support repeatability. Two user-selected receipts may differ in cache, timing, page or session. We should flag those limits before attributing a change. |
| [Cloak](https://www.cloak.build/blog/privacy-receipts-explained) | Local protection receipts describing selected blocks, removed URL tags and browser warnings. | Explain the scope of the record. Our receipts include visible requests beyond our block list, including failed and unresolved activity. |

## Where other products lead

A person may reasonably choose one of these products for its specialist strengths. These comparisons define the limits of the current product and the value of building further.

| Product or project | Documented capability | Decision for Transparency Engine |
| --- | --- | --- |
| [uBlock Origin logger](https://github.com/gorhill/uBlock/wiki/The-logger) and [AdGuard MV3](https://adguard.com/kb/adguard-browser-extension/mv3-version/) | Full uBO identifies network and DOM filtering, matching rules and redirects. AdGuard explains when MV3 rule attribution is inferred. | Visibility already exists in blockers. Keep Chromium failures separate from confirmed cancellations. The full uBO logger is a distinct comparison from uBO Lite. |
| [Ghostery TrackerDB](https://www.ghostery.com/blog/introducing-trackerdb) and [WhoTracks.Me](https://www.ghostery.com/whotracksme) | Patterns link services to organisations. Public statistics cover tracker type, reach and affiliation. | Competing on directory size would be difficult. Prioritise evidence for high-frequency unknown hosts, publish review dates and keep the raw observations separate. |
| [Privacy Badger](https://privacybadger.org/) and [DuckDuckGo](https://duckduckgo.com/duckduckgo-help-pages/privacy/web-tracking-protections) | Behaviour-informed blocking, canvas detection, tracker-loading controls and protections such as CNAME cloaking defence, depending on product and platform. | Seven Standard rules cannot support a claim of equivalent protection. Measure breakage and verified outcomes separately from discovery. |
| [WhoGetsMyData](https://whogetsmydata.com/extension/) | Local company grouping and optional reports of visited sites that can inform public rescanning. | A precedent for the dashboard. Prefer a separate controlled scanner first. Public results need a sampling method and a process to correct mistakes. |
| [Apple App Privacy Report](https://support.apple.com/en-au/102188) and [TrackerControl](https://trackercontrol.org/) | Apple shows seven days of app and sensor activity and contacted domains. TrackerControl uses Android’s VPN interface for local traffic analysis. | These explain device activity outside a desktop browser. Domain contact alone is insufficient to connect a particular sensor read to a transmission. |
| [Portmaster](https://safing.io/) | A desktop application firewall with live network visibility and per-application rules. | This is closer to the Windows part of the brief. Start a separate feasibility study for per-app metadata before considering a proxy. |
| [PageWitness](https://sentinelforensic.app/how-it-works?lang=en) | The provider describes preserving page captures, network archives, signatures, external timestamps and offline checks. | A browser-profile signature is weaker for independent time and custody. Compare known fingerprints and checkpoints. Avoid calling a local record tamper-proof. |

## What the research actually supports

### Varying a value has a long history

[Privacy Oracle, 2008](https://homes.cs.washington.edu/~yoshi/papers/PrivacyOracle/privacyoracle-ccs2008.pdf) varied program inputs and examined output differences. [Agrigento, 2017](https://www.ndss-symposium.org/ndss2017/ndss-2017-programme/obfuscation-resilient-privacy-leak-detection-mobile-apps-through-differential-analysis/) studied repeated runs of mobile apps to separate background variation from changes to private inputs. Neither study validates this extension. Both support using controls.

[Blacklight, 2020](https://themarkup.org/blacklight/2020/09/22/how-we-built-a-real-time-privacy-inspector) tested predefined form strings and multiple transformations. [LeakInspector](https://github.com/leaky-forms/leak-inspector) documents field-level logs and POST details. [OpenWPM](https://openwpm.readthedocs.io/en/latest/Configuration.html#instruments) supports richer research instrumentation. These can observe things the production extension intentionally misses.

### Why a negative result needs a warning

[Leaky Forms, USENIX Security 2022](https://www.usenix.org/conference/usenixsecurity22/presentation/senol) examined a top-100,000-site population. Researchers observed pre-submission email transmission to tracking, marketing or analytics destinations on 1,844 sites in the EU crawl and 2,950 in the US crawl. The two crawls are separate. Neither measures prevalence in Australia.

In our local fixture the receiver confirmed A, B and A inside POST bodies while the installed extension returned **Inconclusive**. It also abstained on Base64. The separate test observer can inspect bodies. It is deliberately excluded from all three ZIPs. [Chrome’s API documentation](https://developer.chrome.com/docs/extensions/reference/api/webRequest) also explains that some requests are served from memory without a visible network event.

### Why Australia is a credible place to test

The [OAIC](https://www.oaic.gov.au/news/blog/your-life,-pixelated-how-tracking-pixels-watch-your-every-click) scanned 50 health-service provider websites in October and November 2024. Of those sites, 52% used a third-party tracking pixel. Among the organisations using one, 77% omitted it from their privacy policy. The second percentage has a different denominator. The sample cannot describe all Australian websites or prove demand.

The [Australian Ad Observatory](https://www.admscentre.org.au/adobservatory/) reports 1,909 participants and 328,107 unique Facebook ads in its first phase, completed March 2024. This supports considering a consented research partnership. The study measured ads. It cannot establish extension coverage.

## A comparison you can reproduce

The offline example uses two fictional, separately signed records from shop.test. Both have five request entries. **Three groups differ even though the totals match.** In A, a canvas observation takes up one position in the signed order. That is why the first image appears at row 4 in A and row 3 in B.

| Request group | Receipt A | Receipt B |
| --- | --- | --- |
| metrics.test · GET image | Rows 4 and 6 completed with HTTP 204 | Rows 3 and 5 failed. Cause unknown. |
| media.test · GET script | Row 5 completed with HTTP 200 | No matching entry |
| offers.test · GET script | No matching entry | Row 4 completed with HTTP 200 |
| shop.test and assets.test | Document and stylesheet at rows 1 and 2 | Same counts and outcomes. Other attributes may differ. |

Choose **Try an edited copy of B**. The signature check fails and the earlier comparison disappears. Choose **Restore signed B** to recover. A fabricated receipt signed by a new key is a different problem. Keep the original key fingerprint and checkpoint separately if substitution matters.

### What to build after this review

1. **Make comparisons fairer.** Guide the user through two unchanged visits and then one changed visit on a controlled page. Record the visible observation interval, protection mode and omissions. Classify natural variation separately. Never infer causation from timing.
2. **Measure understanding.** With consent, give 5–8 Australian adults a changing case, a stale copy, a POST blind spot and a failed request. Record whether they can find the row and say who could confirm delivery. Revise any wording that leads to an unsupported claim.
3. **Expand carefully.** Rank unresolved patterns in a controlled fixture set. Review primary evidence and dataset terms before adding providers. [Tracker Radar](https://github.com/duckduckgo/tracker-radar) has its own data licence. Prototype hardware and layout API names and counts without values, with a benign control and explicit opt-in.
4. **Defer wider collection.** Keep registration, automatic bypass, public reporting and native monitoring as separate decisions. Desktop checks, accessibility, independent review and store sign-off remain prerequisites for recommending a wider pilot.

## What the development build passed

**0.9.0 · Local test candidate.** The full Linux run passed 178 automated tests, 100 protection cycles per browser and Mozilla’s extension lint. ZIP contents and permissions were checked against Stage 8. Two clean package builds produced identical bytes.

Firefox 162.0.1 exercised saved comparisons. Chrome for Testing 151.0.7922.34 and Edge 159.0.4402.55 checked file imports, tamper rejection and expiry with history hidden. All three ran the interactive fictional example and the 24-pass address exercise in disposable profiles.

**Limits.** These are controlled browser tests. The Windows results for 0.8.0 do not qualify 0.9.0. No independent privacy review, participant study, store approval or production monitoring was conducted for this build.
