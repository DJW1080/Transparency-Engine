# Chrome desktop pilot

For Chrome 145+, [download 0.21.0](../output/transparency-engine-0.21.0-chrome.zip) and follow the [Stage 21 installation and page summary guide](stage-21.md). For a local build, load `output/chrome` unpacked. [Review the test results](stage-21-validation.md).

## Archived 0.8.0 instructions

This is a local development build for desktop Chrome 145 or later. It uses Chrome's [declarative network rules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) for blocking. The browser can keep enforcing rules while the background worker sleeps.

The 0.8.0 test candidate adds [Repeat a test](tracing.md#repeat-a-test-with-two-fictional-addresses) and [linked findings](receipts.md) in Inspect and print. Check the [validation record](stage-8-validation.md) before testing. The previous published release remains [0.7.1](https://github.com/DJW1080/Transparency-Engine/releases/tag/v0.7.1).

[Stage 7](stage-7.md) adds company filters and dated sources, two optional browser observations in signed receipts and a separate opt-in test address in Trace. The same seven Standard rules apply.

## Load the extension

1. Extract the [Chrome ZIP](../output/transparency-engine-0.8.0-chrome.zip) into an empty folder. If you built from source, use the generated `output/chrome` folder directly. The source folder named `chrome` needs the packaging step below.
2. In a separate desktop Chrome profile, go to `chrome://extensions` and enable **Developer mode**. Click **Load unpacked** and select the folder containing the extracted manifest.
3. Pin the shield from the Extensions menu. Allow website access for the sites you want to test. Open or reload a normal HTTP or HTTPS page.
4. Click the shield. Select an event for details. Use the gear to check a previously downloaded receipt. To uninstall, choose **Remove** on the extension card. Exported files stay on disk.

## What the controls mean

- **Block in this tab** blocks future matching resources to the exact destination by HTTP method and type while visiting the selected site or its subdomains. It covers all HTTP(S) paths and ports. It overrides exceptions, removes matching temporary allowances and survives mode changes and clearing activity. Remove it in **Tab blocks**, close the tab or end the session.
- **Stage 6** adds optional URL checks and audio signals, retained counts and advice, sender comparisons and opt-in [local history](receipts.md#local-history). Anyone using this profile can read saved snapshots. [Try the investigation](stage-6.md) and review the [test record](stage-6-validation.md).
- **Standard** blocks covered third-party requests to the seven [listed domains](trackers.md) and their subdomains. Chrome classifies third parties relative to the origin making the request. An embedded frame can differ from the top page.
- **Strict** blocks covered third-party HTTP and HTTPS subresources across all sites. Sign-in, video and payments can break. Both modes leave main page navigation open. Changing modes removes all tab exceptions.
- **Allow in this tab** is available for eligible GET requests. Check the destination, resource type and site before confirming. Repeat matching requests may pass in the same tab while visiting the named site or its subdomains, including return visits. The destination hostname must match exactly. The rule covers HTTP and HTTPS, all paths and all ports. It never replays the request. Retry the action yourself.
- **Revoke** removes that exception. So do clearing the page timeline, closing the tab, replacing its exception or ending the browser session. A browser restart preserves Strict and discards tab allowances.
- **Page activity** shows completed, cached, failed, redirected or unconfirmed requests. A failure has no confirmed cause. A canvas read is a page report that can be imitated or suppressed. It cannot establish that a drawing was sent or a person identified.
- **Rule matches** asks Chrome for recent counts on demand. Chrome can include earlier pages in the tab. Its [match summary](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-MatchedRuleInfo) lacks a request ID. Counts can be unavailable, including if the extension was opened without a toolbar click. Clearing page activity does not erase Chrome's own match data.
- **Trace ↗** opens the [tracing tools](tracing.md). Start a temporary watch to [compare requests before and after an action](stage-5.md), explore the offline lab or check a forwarding alias you previously registered. Live trace events and alias matches stay out of signed receipts.
- **Inspect** opens a signed snapshot in a separate tab. Find a service or requesting host, inspect endpoint evidence, and follow observed redirects. The [evidence guide](receipts.md) explains when a name is an estimate. Select **Inspect saved receipt** after verifying an earlier JSON file in Settings.
- **Export receipt** signs the current page snapshot locally. Save the JSON and keep its fingerprint and checkpoint separately. The printed summary can be saved as PDF. The original JSON supports [offline verification](receipts.md). Tab-wide rule counts are excluded.

## Try the controls on your computer

From the repository root, run `python3 tests/fixture.py` or `py -3 tests/fixture.py` on Windows. Open [the test page](http://localhost:8765/) after loading the extension. The page draws a canvas and requests an image from a second local hostname only when asked. The terminal counts arrivals.

| Step | Action | New arrivals | Running total |
| --- | --- | ---: | ---: |
| 1 | In Standard, click **Request the image**. | 1 | 1 |
| 2 | Switch to Strict. Click **Request the image** again. | 0 | 1 |
| 3 | Select a `127.0.0.1` image entry in the shield. Choose **Allow in this tab**, confirm, then click **Request two images together**. | 2 | 3 |
| 4 | Click **Revoke** in the shield. Request one more image. | 0 | 3 |

Export a receipt, check it in Settings and return to Standard. Press Ctrl+C to stop the local server.

## Data and permissions

The extension makes no network requests of its own. It has no analytics, accounts, remote code or cloud history. HTTP and HTTPS host access enables page signals and observation of requests between sites. Withheld access can limit observation and blocking. The extension uses the following permissions.

| Permission | Use |
| --- | --- |
| `declarativeNetRequestWithHostAccess` | Enforce the bundled list, Strict mode and tab-specific exceptions on permitted sites. |
| `webRequest` | Observe available browser events without modifying requests. |
| `storage` | Keep the bounded timeline in session memory. The inspector and print preview receive their snapshots directly from the worker. |
| `activeTab` | Request the selected tab's recent rule matches following a toolbar action. |

Activity stays in memory for up to 200 entries per page across 48 tabs. Navigation can replace it, and closing a tab discards it. Older entries may be dropped. The signing key is generated locally in IndexedDB on first inspection or export. A receipt can include sensitive initiating and destination hostnames, endpoint labels and times, and its public key can link exports. Review it before sharing. Stored events exclude URL paths, queries, request bodies, cookies, headers, form values and canvas pixels.

A live trace keeps up to 200 additional rows in the open trace tab. Closing the trace, leaving the page or expiry discards those rows. Optional alias records persist separately in IndexedDB. These include a non-extractable comparison key, keyed codes, hostnames and dates. Delete them using **Check an alias → Clear all**. The extension does not save the forwarding addresses or read mail.

The pilot excludes incognito windows, restricted pages, other apps and server-side transfers. Website service workers, caches, permissions and other extensions can affect visibility and enforcement. A valid signature covers the exported data and cannot prove complete capture.

## Build and test

Use Python 3.9+ and Node 22+. Packaging uses the standard libraries, shared Firefox files and the reviewed service list. The Chrome manifest, background worker and popup are maintained in [chrome](../chrome/). Running the packager without a flag still builds Firefox.

```sh
python3 tools/package.py --chrome
node --test tests/*.test.mjs
```

The Chrome integration runner and the Chromium portion of the [controlled flow test](tracing.md#run-the-independent-browser-test) need Playwright. In a test checkout with npm available, install the test dependencies and run the suite.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node tests/chrome.mjs --rounds 100
```

The runner uses a disposable browser profile, a temporary copy of the extension and loopback-only websites. Use `--addon PATH` for an extracted Chrome package and `--screenshots PATH` for test images and a print sample. Set `PYTHON` to an alternative Python executable if needed. The runner opens the popup as an extension tab and uses unpacked-only diagnostics to check synthetic rule matches. Those diagnostics are absent from the shipping code.

## Stage 3 verification on 16 December 2026

On Linux, the packaged 0.3.0 builds passed 100 protection cycles in Firefox 162.0.1 and Chromium 151.0.7922.34. The tests checked the signed initiating hostname, link between redirect steps, cached redirects, local request inspector, printed summary, signature integrity and rejection of modified data. The loopback server counted two image requests on the cold redirect chain and zero on the repeat in both browsers.

The Chromium toolbar opened programmatically at 424 × 500 pixels with synthetic request records and launched the inspector. The test environment did not supply the tab-wide rule counts that may be available after a genuine toolbar click. The checks used disposable profiles and synthetic or loopback traffic. They do not measure the accuracy of service attribution on arbitrary websites.

## Earlier 0.2.0 verification on 16 December 2026

On Linux, the extracted 0.2.0 ZIP passed 100 cycles in Chrome for Testing 151.0.7922.34. The local server saw zero requests under Strict, both concurrent image requests during the exception and zero after revocation in each cycle. All 42 synthetic directory checks passed. The suite also checked tab isolation, worker restarts, browser restarts, signed JSON, rejection of an edited receipt and the print summary. The original Firefox ZIP passed its separate 100-cycle test on Firefox 162.0.1.

Opening the real toolbar programmatically verified the popup layout at two window heights. Chrome did not grant access to rule-match counts during automation. The unavailable state worked. A simulated API response tested the count display logic. A genuine toolbar click still needs verification.

The [Stage 6 checklist](stage-6-validation.md) tracks remaining checks for general release.
