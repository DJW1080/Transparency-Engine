# Firefox Add-ons · Submission worksheet

This worksheet covers 0.8.0 only. See the [0.16.0 publication record](../stage-16-validation.md#firefox-add-ons) and [public listing](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/) for the signed release.

**Hold** · Transparency Engine 0.8.0 · 17 December 2026

**Candidate** · `output/transparency-engine-0.8.0-firefox.zip` · [SHA-256 and test record](../stage-8-validation.md) for this exact file. Unsigned desktop candidate. No submission or approval is recorded for this version.

## Publisher and existing item

**Checked 17 December 2026** · The [Developer Hub](https://addons.mozilla.org/developers/addons) showed the existing Transparency Engine listing at version 0.1.0 **Awaiting Review**. The owner role, MIT selection, add-on ID and [support link](https://github.com/DJW1080/Transparency-Engine/issues) were visible. No later version was listed. Recheck review messages and status before attempting an update. No store changes were made.

The [0.1.0 manifest](https://github.com/DJW1080/Transparency-Engine/blob/1b0374b9b385a6bf16672d70775ffd4cff59bbb4/extension/manifest.json), [current manifest](../../extension/manifest.json) and packaged ZIP use `transparency-engine@technification.org.au`. The [submission record](https://github.com/DJW1080/Transparency-Engine/commit/01109b52b52b46f3a3d77c05af38ad6cb4342e45) documents a submission for public distribution. Keep the ID. When cleared for an update, use **Upload New Version** on that same item in line with [Mozilla's update guidance](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/). Stop for any mismatch, unresolved review or missing record. Avoid creating a duplicate.

Proposed audience is adults inspecting activity on Firefox desktop 140+ and testing a page they control. Confirm the existing distribution channel. For a listed pilot, propose **Experimental**, English, **Privacy & Security**, no payment or paid services. Select desktop only. The manifest also includes an Android minimum. Mobile remains outside validation.

## Licence evidence

The Mozilla listing specifies MIT. The [project licence](../../LICENSE) carries **Copyright (c) 2026 DJW1080**. All three 0.8.0 ZIPs contain exactly the same notice. Preserve the licence when providing source or copies to reviewers.

## Proposed English listing

**Transparency Engine**

> Inspect requests, trace page access, check email aliases and export signed receipts locally in Firefox.

> For a three-pass comparison use Firefox 153 or newer. Earlier versions show the observations with an inconclusive result.
>
> See where a page tries to send requests and decide which ones to block. Once you grant website access, Transparency Engine records request details and canvas read reports locally, even when the shield is closed. Open Inspect to follow each finding back to the original rows and see where the evidence is incomplete.
>
> Standard blocks selected third-party destinations. Strict affects all sites and can break sign-in or video. Review a tab block before applying it. Use Allow once to retry an eligible GET within 60 seconds, or save a site rule for future visits.
>
> Start a five-minute Trace on a page you control. Check whether scripts report reading a drawing, audio buffer or email field. Or compare fictional addresses across three attempts. A URL match cannot prove delivery, consent or resale. Try the offline Flow lab, or compare a forwarding alias you enter with your own local records. No inbox access is needed.
>
> Save a signed snapshot for 1, 7 or 30 days or export a readable signed JSON file. Anyone using your profile can read saved history. Live comparisons stay out of receipts. No account, advertising or automatic uploads.

**Listing assets** · [Shield icon](../../extension/shield.svg) · [Inspect a local redirect](images/firefox-inspect.png) · [Review an image block in this tab](images/firefox-shield.png) · [Compare three passes in Trace](images/firefox-repeat.png). These examples use synthetic loopback traffic. Confirm dimensions and preview the crops in the store before use.

**Links** · [Project](https://github.com/DJW1080/Transparency-Engine) · [Support](https://github.com/DJW1080/Transparency-Engine/issues) · [Privacy notice](../privacy.md). Proposed [public policy URL](https://github.com/DJW1080/Transparency-Engine/blob/main/docs/privacy.md) requires publication and a signed-out check. GitHub Issues is public. Confirm who monitors it and provide a private contact before release.

## Permission justifications

| Manifest entry | Why the extension needs it |
| --- | --- |
| `storage` | Keep bounded activity and tab blocks in the browser session, and the selected mode and saved site rules locally. |
| `webRequest` | Observe browser request URLs, stages and outcomes for the activity list and user-started Trace checks. Header values and message bodies are excluded. |
| `webRequestBlocking` | Cancel covered subresources before they proceed according to the bundled list, mode, site rules and tab controls. |
| `http://*/*` and `https://*/*` | A page can request resources from many other sites before you click the shield. Access to both sides supports observation and blocking. Bundled scripts report canvas calls in permitted frames. Optional Trace reads apply only to the selected top document. Page scripts can see the event naming a canvas API in permitted frames. This event contains no pixels or saved records. |

## Privacy and reviewer notes

The packaged Manifest V3 declaration is `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`. The extension performs its analysis locally. Check the final binary against Mozilla's [consent guidance](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) and [data transmission policy](https://extensionworkshop.com/documentation/publish/add-on-policies/). The declaration concerns transmission outside the add-on or local browser. Describe local access in the listing and provide the privacy notice.

There are no remote scripts, account, tracking service or automatic uploads. Test values remain in Trace unless the user copies them. A page can send pasted values. User-selected files, prints, downloads and external reference links are separate actions. Saved history, hostname rules, keyed alias comparisons and signing keys persist locally. Signed receipts can link activity through a public key.

**Proposed release notes** · Compare three manual attempts with fictional addresses in Trace. Open the recorded rows behind a finding in Inspect. Existing signed receipts still use the v1 format. No new permissions since 0.7.1.

## Build and test instructions

Match the source and ZIP to [candidate validation](../stage-8-validation.md). Provide the reviewer with that source, including the root [LICENSE](../../LICENSE), [extension](../../extension/), the [packager](../../tools/package.py), [test server](../../tests/fixture.py) and [exercise](../../tests/repeat.html). The ZIP contains readable, unminified source copied directly from the extension directory. See Mozilla’s [source submission guidance](https://extensionworkshop.com/documentation/publish/source-code-submission/). No test server or test-only POST observer belongs in the ZIP.

From the root with Python 3.9+, run the following. No npm dependencies are needed. On Windows replace `python3` with `py -3`.

```sh
python3 -B tools/package.py
python3 -B tests/fixture.py
```

Compare the printed SHA-256 with the recorded Firefox digest. Stop if it differs. For a supplied ZIP, run `sha256sum <file>` on Linux or `Get-FileHash <file> -Algorithm SHA256` on Windows, replacing `<file>` with its path. Use only local examples and a fresh, signed-out profile. No credentials or payment needed.

1. On Firefox 153+, load the compressed ZIP with **Load Temporary Add-on** at `about:debugging#/runtime/this-firefox`. Temporary add-ons unload on restart. Pin the shield, allow website access in this test profile and load [the local test page](http://localhost:8765/) in Standard.
2. Click the shield. Check for a canvas read. Choose **Strict** for all sites and click **Request the image** on the page. Select the `127.0.0.1` image in the shield. Check a block decision and cancellation in Firefox. Use **Allow once**, retry **Request the image** within 60 seconds without reloading and check the allowance is spent. Request once more. The terminal must show 0, 1 and 0 new arrivals respectively. Return to Standard.
3. Request one image, choose **Block in this tab** on its row, confirm and retry. Expect no new arrival. In **Tab blocks**, remove the block and retry. Expect one arrival. Load a cacheable image through a redirect and choose **Inspect**. Follow **View row** or **View rows**, check the numbered evidence, then **Clear filters**. On a cold run look for HTTP 307 and 200 as separate steps.
4. **Save to history** for one day, reopen in **Local history** and delete that entry. From the page's shield choose **Export receipt → Save JSON**. Check the browser label Firefox. Verify under **Settings and privacy → Verify a receipt** and choose **Inspect saved receipt**. Edit a destination hostname in a copy. **Open signed JSON** in Inspect should reject the copy and remove prior findings.
5. Open [the three-pass example](http://localhost:8765/repeat). Select **Address in query** in **Facilitator controls**. In the shield choose **Trace → Repeat a test**. For each pass copy the displayed address, choose **Start pass**, paste in **Test address**, choose **Perform action** once and wait for the page. Return to Trace and **End pass**. Expect A, B, A and **Address followed the changes**. Open the middle row. Only the page's receiver check confirms arrival. While the watch is active, export an ordinary receipt. It should contain browser activity without test addresses, their hashes or pass results.
6. **Stop & erase**. Select **Read and send first copy**, **Reset example** and repeat with a new watch. Expect A, A, A and **Same value each time**. Repeat with **Read only**. Expect **No request observed** with full coverage. Stop the watch.
7. In **Trace**, open **Flow lab** and compare the simulated scenarios offline. Open **Check an alias**. Register a fictional address using a reserved example domain, check the same address and **Clear all**. No mailbox is needed. Stop the server with Ctrl+C, clear the clipboard and discard the profile and temporary files.

## Decision record

- **Hold** until review of 0.1.0, the update path, support, public privacy link, distribution and reviewer checks are resolved. Rebuild, rehash and retest if the package changes.
- **Pending** · Independent clean-profile walkthrough, privacy and security review, [pilot](../stage-8-pilot.md) and outstanding [validation checks](../stage-8-validation.md). Record reviewer role, date, OS, browser, ZIP digest, result and evidence there. No unresolved high-impact or critical findings may remain before outside testing.
- **Later decisions** · Authorise submission separately. Track store review and publication independently. Before wider use, verify an actual store install and any available upgrade. Check prompts, settings, history retention and deletion, older JSON, reinstall, uninstall and recovery. Verify the signed build separately from this ZIP.
