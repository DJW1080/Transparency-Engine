# Stage 2 · Transparency Engine for Chrome

**Decision draft · 16 December 2026 · Proposed Chrome version 0.2.0**

Build a free Chrome desktop pilot for Windows. A person should be able to explain what a page did, temporarily restore a broken feature, revoke access and verify a receipt offline. Keep the Firefox release working with its existing controls.

**Start with a two-day experiment.** Use the existing [local test page](../tests/fixture.py) to establish which events Chrome actually exposes when a rule blocks an image. This decides the wording and controls before we invest in the popup.

## What the user gets

| Capability | Chrome pilot | What the user should understand |
| --- | --- | --- |
| Standard | Block covered third-party requests to the seven [listed service domains](trackers.md) and their subdomains. | The list is deliberately small. A provider match alone cannot establish why a site contacted it. |
| Strict | Block covered third-party HTTP(S) subresources across sites, as classified by Chrome. Keep top-level navigation open. | Show the global scope and warn about sign-in, payments and video. |
| Activity | Show browser observations, page-reported canvas calls and any available rule matches separately. | A read cannot establish fingerprinting, an upload or a breach. A failed request can have several causes. |
| Allow in this tab | Permit matching GETs of one resource type to one exact destination hostname. Show the scope before activation and keep Revoke visible. | Multiple requests can pass. The exception may apply again on a revisit in this tab. |
| Receipts | Preview and sign JSON locally, verify it offline, and print a readable summary. | The signature covers the exported snapshot. It cannot establish complete capture or what a server retained. |

**Example confirmation** for a fictional site

> Allow image requests to media.example in this tab while you visit shop.example or its subdomains? This includes repeat requests across HTTP and HTTPS, paths and ports. The exception can apply again if you return to this site. Revoke it here or close the tab.

The pilot omits Firefox's **Allow once**, the 60-second countdown and permanent site exceptions. Chrome's [rule conditions](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-RuleCondition) have no atomic one-request limit. Removing a rule after an event can let concurrent requests through. Permanent exceptions need a separate decision about broader subdomain scope. Keep Firefox's existing behaviour. Also defer account registration, eligibility checks, cloud storage, public reporting and system-wide monitoring.

## Build sequence

Allow about 15 working days for one developer to prepare a private beta for submission. Store review, publisher setup, external assessment and tester scheduling are additional. Re-estimate after the experiment.

| When | Work and dependencies | Completion evidence |
| --- | --- | --- |
| Days 1–2 | **Prove the controls.** Use a minimal Manifest V3 build with production permissions, the loopback fixture and a fresh browser profile. Compare server arrivals, passive request events and available rule information with the worker asleep and awake. | A results table for Standard, Strict, allow, revoke and concurrent requests. Record missing events. If no exact destination is visible, omit the exception action for that entry. |
| Days 3–5 | **Separate the builds.** Keep the Firefox manifest and listener in place. Add a Chrome manifest, service worker, PNG icons, rule generator and separate staging directory. Extend [packaging](../tools/package.py) without changing its default output. | A reproducible Chrome ZIP with a root manifest. No Gecko keys or development permissions. The Firefox ZIP and all existing tests still pass. |
| Days 6–9 | **Implement rules and state.** Add the two modes, narrow session allowances, revoke, recovery and clear. Test navigation, frames, competing requests and storage failures. | The server counts and isolation checks below pass. Rules and the visible settings agree after worker suspension, upgrade and failed edits. |
| Days 10–12 | **Explain and export.** Adapt the [popup](../extension/popup.js), [print view](../extension/receipt-view.js) and [receipt tests](../tests/receipts.test.mjs). Show limited coverage and rule provenance consistently. | A Chrome export verifies in Chrome and with the existing [offline verifier](../tools/verify.mjs). An old Firefox receipt still verifies. Neither view assigns blame on timing alone. |
| Days 13–15 | **Qualify the beta.** Automate the fixture, test the actual toolbar on Windows, review storage and traffic, document privacy and prepare the store materials. | A versioned ZIP, checksum, test report, disclosure draft, support link, screenshots and reviewer instructions. A maintainer decides whether to submit for private testing. |

### First experiment

1. Extend the existing loopback fixture with a button that starts two uncached image GETs at once. Give each image a distinct test URL to prevent request coalescing. Count arrivals at the server by test step. Keep test identifiers out of extension records.
2. Open the page on localhost in a fresh profile. Request an image from 127.0.0.1 in Standard so that the unlisted destination is observable. Switch to Strict and repeat. Test the tab allowance against the known destination, then revoke it. Avoid auto-retrying any request.
3. Record the Chrome version, installed rules, counts, observed browser events and missing evidence for each step. Repeat with the worker suspended. If Chrome hides the blocked attempt, keep the earlier observed destination selectable for this page only. Never invent a timeline event.
4. Proceed with the controls only if the server confirms their scope. If the results differ from the targets, investigate before building the interface. Repeat the same experiment with the Store-installed beta.

## Engineering decisions

1. **Two browser adapters.** Reuse the service directory in [policy.js](../extension/policy.js), canvas reporting, redaction, timeline presentation and [receipt signing](../extension/receipts.js). Keep [Firefox's blocking listener](../extension/background.js) and its cancellation logic isolated. Chrome's [webRequest API](https://developer.chrome.com/docs/extensions/reference/api/webRequest) is observational in an ordinary Web Store build. Never treat a local prediction from [engine.js](../extension/engine.js) as a Chrome result.
2. **Chrome 145+ is the proposed minimum.** This allows [topDomains](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-RuleCondition) to constrain a tab exception to the displayed top-level domain and its subdomains. An iframe's initiator can differ from the top page. Test that distinction and requests without a top frame. Use the `chrome.*` APIs, including an explicit asynchronous [message response](https://developer.chrome.com/docs/extensions/develop/concepts/messaging#responses). Accept policy commands only from the extension popup. Treat page signals as untrusted.
3. **Browser-enforced policy.** Generate the Standard static rules from the seven reviewed suffixes. Add a higher-priority dynamic third-party rule for Strict. Limit both to HTTP(S) subresources and exclude main frames. Use the highest priority for a session allow rule with a tab ID, top domain, GET, one resource type and an escaped, anchored exact destination hostname. Reject unsupported matches. Confirm updates against installed rules before changing the UI. Never silently broaden the match. Avoid cross-ruleset priority ties.
4. **Revoke explicitly.** Allow at most one active exception per tab. Verify the selected tab and document before applying it. Remove exceptions on revoke, tab close, clear and mode changes. Reconcile installed session rules on worker wake. If removal fails, keep the warning and revoke control visible. Do not indicate that protection has been restored until the change succeeds.
5. **Keep evidence separate.** The optional user action to check rule matches uses [activeTab and getMatchedRules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#method-getMatchedRules) for the selected tab. It returns rule identity, tab and time without a request ID or URL. Treat it as recent tab activity, which can span pages. Keep it outside the page receipt. Do not poll, infer a match from timestamp proximity, parse [error strings](https://developer.chrome.com/docs/extensions/reference/api/webRequest#event-onErrorOccurred), or depend on unpacked-only debugging. If unavailable, say so and omit the count.
6. **Minimise access and retention.** Start with storage, webRequest, declarativeNetRequestWithHostAccess and HTTP(S) host access for observation and blocking. Include activeTab only if the match check proves useful. Exclude webRequestBlocking, feedback, debugger, history, identity and remote code. Keep incognito disabled. Use [session storage](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session) for up to 200 entries per page in 48 tabs. Keep the signing key in local IndexedDB. Persist no browsing history or raw URLs. Restore state after [worker shutdown](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) and mark coverage gaps through export, even after access returns.
7. **Preserve receipt compatibility.** Keep the [v1 signature envelope](receipts.md). Include the browser, extension version, policy revision, event source, observed outcomes and known gaps in signed metadata or events. Preserve legitimate unknowns. Test old and new fixtures in both verifiers. Present the PDF as a summary of the signed JSON.

## Acceptance tests

Use [Playwright Chromium](https://playwright.dev/docs/chrome-extensions) with a disposable persistent profile for automation. Repeat critical cases in regular Chrome on Windows with the actual toolbar, including the oldest supported build in an isolated environment and current stable. Repeat with a private Store installation before public release. Unpacked-only diagnostics never count as production evidence.

| Test | Pass condition |
| --- | --- |
| Independent request counts | In Standard, one unlisted uncached loopback image reaches the server. Then perform **100 cycles** under Strict. One blocked attempt adds **0**, two concurrent matching attempts while allowed add **2**, and one attempt after confirmed revocation adds **0**. Wait for the rule change before each step. Never use the popup counter as the oracle. |
| Scope and recovery | Under Strict, a second tab, unrelated top site, sibling destination, different type and third-party background POST add zero arrivals while the grant is active. Test matching top subdomains, nested frames, back/forward and tab closure. Worker suspension must preserve the visible rule state. A browser restart must clear the exception. |
| Directory and errors | Test all seven suffixes, their subdomains and deceptive lookalikes with synthetic cases. Test cached and redirected requests, offline failures, a second blocker, revoked access, quota errors and unavailable match data. No false attribution, invented host or false claim of full coverage. |
| Privacy and integrity | Put unique test markers in paths, queries, form fields and headers. Find none in stored activity, exports or extension-originated traffic. No browsing history leaves the device through the extension. Compare PDF counts and gaps with the JSON. Edited, deleted or reordered entries must fail verification against separately saved references. |
| Cross-browser regression | Keep the 22 existing Node tests green and add Chrome cases. Re-run Firefox's original 100-cycle **0 / 1 / 0** test for a genuine one-use exception. Check native popup layout, keyboard navigation and permission prompts in both browsers. |
| Pilot comprehension | At least 9 of 10 Australian Windows testers can explain a failure, describe the scope of an exception, revoke it and verify a receipt unaided. Use synthetic sign-in, checkout and video exercises. Record task outcomes only. |

## Release decision

**Before inviting external testers**, complete a privacy impact assessment and independent review of permissions, exception handling and exports. Confirm the publisher account and any [one-time registration fee](https://developer.chrome.com/docs/webstore/register). Prepare a public privacy policy including the Limited Use disclosure, [permission justifications](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), a single-purpose description, [PNG icon and screenshots](https://developer.chrome.com/docs/webstore/images), support contact and reproducible review steps. [Local processing also requires disclosure](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq).

**Proposed distribution** is a [private Chrome Web Store beta](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution) for named testers. Verify who already has access on the publisher account. After review, test the Store-installed build, run the ten-person pilot and address defects before deciding on public release. If the packaged build lacks match information, remove the optional match view. If grants exceed their stated scope, remove that control and repeat qualification. Stop release for data leakage, false claims of protection or inconsistent receipts.
