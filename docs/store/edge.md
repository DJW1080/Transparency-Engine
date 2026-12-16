# Microsoft Edge Add-ons · Submission worksheet

**Hold** · Transparency Engine 0.8.0 · 17 December 2026

**Candidate** · `output/transparency-engine-0.8.0-edge.zip` · [SHA-256 and test record](../stage-8-validation.md) for this exact file. Unsigned desktop candidate. No submission or approval is recorded for this version.

**Licence** · [MIT](../../LICENSE) · Copyright (c) 2026 DJW1080. The notice is included in the ZIP and must accompany the source.

## Publisher and availability

On 17 December 2026 the Microsoft Partner Center required sign-in. Edge programme registration, Partner Center role, public contact details and existing extension ID are **Pending**. Check the account's Edge workspace before creating a listing. Follow [Microsoft's submission steps](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension).

- Intended for adults using Microsoft Edge desktop 145+ to inspect web activity and test a page they control. Propose English, [Productivity](https://microsoftedge.microsoft.com/addons/category/Productivity), no mature content and no payment.
- Proposed initial market **Australia**, visibility **Hidden**. Hidden removes discovery in search and browsing. Anyone with the listing link in an eligible market may still obtain it. Confirm the choice before submission. Certification can lead directly to publication.
- Reviewed the packaged root manifest. Its description names Microsoft Edge and `target.js` sets `Microsoft Edge` and `edge-1`. The [shared source manifest](../../chrome/manifest.json) is transformed by the packager. The compatibility field `minimum_chrome_version` is 145. Verify the imported name and description, then use the longer English text below. Supply the 128 × 128 icon and three 1280 × 800 screenshots.

## Proposed English listing

**Transparency Engine**

> Inspect requests, trace page access, check email aliases and export signed receipts locally in Microsoft Edge.

> See where a page tries to send requests and decide which ones to block. Once you grant website access, Transparency Engine records request details and canvas read reports locally, even when the shield is closed. Open Inspect to follow each finding back to the original rows and see where the evidence is incomplete.
>
> Standard blocks selected third-party destinations. Strict affects all sites and can break sign-in or video. Review a tab block before applying it. Allow in this tab can let matching GET requests through repeatedly. Revoke the exception when you're done. A failed request alone doesn't tell you why it failed.
>
> Start a five-minute Trace on a page you control. Check whether scripts report reading a drawing, audio buffer or email field. Or compare fictional addresses across three attempts. A URL match cannot prove delivery, consent or resale. Try the offline Flow lab, or compare a forwarding alias you enter with your own local records. No inbox access is needed.
>
> Save a signed snapshot for 1, 7 or 30 days or export a readable signed JSON file. Anyone using your profile can read saved history. Live comparisons stay out of receipts. No account, advertising or automatic uploads.

**Listing assets** · [Shield icon](../../chrome/shield-128.png) · [Inspect a local redirect](images/edge-inspect.png) · [Review an image block in this tab](images/edge-shield.png) · [Compare three passes in Trace](images/edge-repeat.png). These examples use synthetic loopback traffic. Confirm dimensions and preview the crops in the store before use.

**Links** · [Project](https://github.com/DJW1080/Transparency-Engine) · [Support](https://github.com/DJW1080/Transparency-Engine/issues) · [Privacy notice](../privacy.md). Proposed [public policy URL](https://github.com/DJW1080/Transparency-Engine/blob/main/docs/privacy.md#microsoft-edge) requires publication and a signed-out check. GitHub Issues is public. Confirm who monitors it and provide a private contact before release.

## Permission justifications

| Manifest entry | Why the extension needs it |
| --- | --- |
| `storage` | Keep the bounded per-page activity list in session memory across worker restarts and signal control changes. |
| `webRequest` | Observe URLs and browser stages for the activity list and user-started Trace checks, without requesting header values or bodies. |
| `declarativeNetRequestWithHostAccess` | Apply built-in Standard rules, the persistent Strict rule and tab-specific blocks and exceptions on permitted sites, even while the worker sleeps. |
| `activeTab` | After a toolbar click, request the selected tab's recent rule-match counts on demand. Counts cannot assign a cause to a particular failure. |
| `http://*/*` and `https://*/*` | A page can request resources from many other sites before you click the shield. Access to both sides supports observation and blocking. Bundled scripts report canvas calls in permitted frames. Optional Trace reads apply only to the selected top document. Page scripts can see the event naming a canvas API in permitted frames. This event contains no pixels or saved records. |

## Proposed privacy answers

**Single purpose** · Help people inspect and control a web page's network activity and check the evidence locally.

**Remote code** · No. All extension scripts, rules, icons and service descriptions ship in the package. Opening a source link visits a website in the browser.

**Data use** · Disclose local processing under the applicable categories in the dashboard. Confirm the final mapping with the publisher against the [privacy notice](../privacy.md) before certifying.

| Category | Feature and limits |
| --- | --- |
| Web history | Permitted page URLs, requesting and destination hosts, timestamps, stages and outcomes support the timeline, controls and receipts. Full URLs are transient. |
| User activity | Canvas API reports, optional script and field-access reports, before/after comparisons and manual sender observations. No keystrokes, pixels or audio samples. |
| Personally identifiable information | A user-entered alias is compared locally using a keyed code. Optional URL checks may encounter email addresses. Hosts can include IP addresses or identifiers. |
| Website content | Local URL and query checks and script-host hints. No page text scraping, cookies, header values, form values or live message bodies. |

There is no inbox, payment, medical, location or account feature. URLs can incidentally contain sensitive details. Check how the live form classifies IP literals, sender notes and incidental data. No sale, third-party transfer by the extension, advertising, unrelated use or credit assessment. Review the installation disclosures, consent, readable local files and storage controls against [Microsoft's personal information rules](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies#15-personal-information). Confirm that the Edge-specific policy section and the local processing model meet the current requirements before certification.

## Build and test instructions

**Notes for certification** · No login or payment. Version 0.8.0 adds an optional three-pass test and links findings to their original rows. Existing receipts still use the v1 format. Use a disposable profile and only the local examples below.

Match the source and ZIP to [candidate validation](../stage-8-validation.md). Provide the reviewer with that source, including the root [LICENSE](../../LICENSE), [chrome](../../chrome/), shared [extension](../../extension/) code, [Standard rule source](../trackers.md) and [rule generator](../../tools/chrome-rules.mjs), the [packager](../../tools/package.py), [test server](../../tests/fixture.py) and [exercise](../../tests/repeat.html). The packager assembles the browser files, writes the target label and generates Standard rules locally. No test server or test-only POST observer belongs in the ZIP.

From the root with Python 3.9+ and Node.js 22+, run the following. No npm dependencies are needed. On Windows replace `python3` with `py -3`.

```sh
python3 -B tools/package.py --edge
python3 -B tests/fixture.py
```

Compare the printed SHA-256 with the recorded Microsoft Edge digest. Stop if it differs. For a supplied ZIP, run `sha256sum <file>` on Linux or `Get-FileHash <file> -Algorithm SHA256` on Windows, replacing `<file>` with its path. Use only local examples and a fresh, signed-out profile. No credentials or payment needed.

1. Extract the ZIP to a fresh directory. In `edge://extensions`, enable **Developer mode → Load unpacked** and choose the directory containing the root manifest. Pin the shield, allow website access in this test profile and load [the local test page](http://localhost:8765/) in Standard.
2. Click the shield. Check for a canvas read. Choose **Strict** for all sites and click **Request the image** on the page. Select the `127.0.0.1` image in the shield. Check for a failure of unknown cause. Select **Allow in this tab**, read and confirm the scope, then **Request two images together**. **Revoke** in the shield and request one more. The terminal must show 0, 2 and 0 new arrivals respectively. Matching GETs can repeat on the site and its subdomains in this tab until revoked. Return to Standard.
3. Request one image, choose **Block in this tab** on its row, confirm and retry. Expect no new arrival. In **Tab blocks**, remove the block and retry. Expect one arrival. Load a cacheable image through a redirect and choose **Inspect**. Follow **View row** or **View rows**, check the numbered evidence, then **Clear filters**. On a cold run look for HTTP 307 and 200 as separate steps.
4. **Save to history** for one day, reopen in **Local history** and delete that entry. From the page's shield choose **Export receipt → Save JSON**. Check the browser label Microsoft Edge and policy `edge-1`. Verify under **Settings and privacy → Verify a receipt** and choose **Inspect saved receipt**. Edit a destination hostname in a copy. **Open signed JSON** in Inspect should reject the copy and remove prior findings.
5. Open [the three-pass example](http://localhost:8765/repeat). Select **Address in query** in **Facilitator controls**. In the shield choose **Trace → Repeat a test**. For each pass copy the displayed address, choose **Start pass**, paste in **Test address**, choose **Perform action** once and wait for the page. Return to Trace and **End pass**. Expect A, B, A and **Address followed the changes**. Open the middle row. Only the page's receiver check confirms arrival. While the watch is active, export an ordinary receipt. It should contain browser activity without test addresses, their hashes or pass results.
6. **Stop & erase**. Select **Read and send first copy**, **Reset example** and repeat with a new watch. Expect A, A, A and **Same value each time**. Repeat with **Read only**. Expect **No request observed** with full coverage. Stop the watch.
7. In **Trace**, open **Flow lab** and compare the simulated scenarios offline. Open **Check an alias**. Register a fictional address using a reserved example domain, check the same address and **Clear all**. No mailbox is needed. Stop the server with Ctrl+C, clear the clipboard and discard the profile and temporary files.

## Decision record

- **Hold** until publisher access, support, public privacy link, distribution and reviewer checks are resolved. Rebuild, rehash and retest if the package changes.
- **Pending** · Independent clean-profile walkthrough, privacy and security review, [pilot](../stage-8-pilot.md) and outstanding [validation checks](../stage-8-validation.md). Record reviewer role, date, OS, browser, ZIP digest, result and evidence there. No unresolved high-impact or critical findings may remain before outside testing.
- **Later decisions** · Authorise submission separately. Track store review and publication independently. Before wider use, verify an actual store install and any available upgrade. Check prompts, settings, history retention and deletion, older JSON, reinstall, uninstall and recovery. Verify the signed build separately from this ZIP.
