# Firefox Add-ons · Submission worksheet

**Transparency Engine 1.0.0** · Desktop candidate · `output/transparency-engine-1.0.0-firefox.zip`

This is draft listing copy and a reviewer checklist. Check the live publisher record for status.

Keep the existing [add-on identity](https://addons.mozilla.org/en-US/firefox/addon/transparency-engine/) and the [manifest](../../extension/manifest.json) ID `transparency-engine@technification.org.au`. Use the matching record in [Developer Hub](https://addons.mozilla.org/developers/addons) for an update. Check the channel, current review messages and platform selection. This worksheet covers desktop Firefox 140+ only. The manifest also includes an Android minimum. Mobile testing is outside this worksheet. [Mozilla update instructions](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)

Full comparisons that need document identity require Firefox 153+. Earlier supported versions can still show observations. [Firefox 153 developer notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/153)

## Proposed English listing

**Transparency Engine**

> Inspect requests, trace page access, check email aliases and export signed receipts locally in Firefox.

> Open the live map to see which destinations a page tried to reach. Search by hostname or possible company, follow a redirect or replay the order of recorded activity. Replay sends nothing to the site. Open Full details to see the evidence behind a company suggestion and what remains unknown. A request alone cannot prove that a company received or kept your data.
>
> Once you grant website access, the extension observes requests and counts reported canvas reads on permitted pages even while the shield is closed. Standard blocks selected third-party requests. Strict affects all sites and can interrupt sign-in, payments or video. Review a tab block before applying it. Use Allow once for the next matching GET within 60 seconds, or save a site rule.
>
> Start an optional five-minute Trace to compare activity before and after an action. In an ordinary watch, you can select canvas, audio buffer or email field reads. Device capabilities and Element layout start off. If selected, those two checks report API names and times without device values or measurements. These calls can support everyday features or fingerprinting. Pages can hide or imitate reports.
>
> On a test page you control, compare requests using fictional addresses. Explore simulated examples offline in Flow lab, or check a forwarding alias against your own notes without inbox access. Use Firefox 153 or later for full comparison results.
>
> Save readable signed receipts locally for 1, 7 or 30 days or export a JSON file. Anyone using the profile can read saved receipts. Trace-only checks stay out of receipts. No account, advertising or automatic uploads.

**Proposed release notes** · Search the live map by hostname or possible company. Filter redirects and failed or cancelled requests. Review the source of a company suggestion. In Trace, choose whether to include checks for device capabilities and element layout. Existing signed receipts still use version 1.

## Privacy and permissions

**Single purpose** · Help people inspect and control a page's requests and check the evidence locally.

**Remote code** · None. Scripts, rules, icons and company references ship in the package.

| Manifest entry | Why the extension needs it |
| --- | --- |
| `storage` | Keep bounded activity and temporary controls in the browser session. Save the mode and site rules locally. |
| `webRequest` | Observe URLs, stages and outcomes for the timeline and user-started Trace checks. Header values and message bodies are excluded. |
| `webRequestBlocking` | Cancel covered requests according to the bundled list, protection mode, site rules and tab controls. |
| `http://*/*` and `https://*/*` | A page may load resources from many hosts before you open the shield. Both sides need coverage for observation and protection. Bundled scripts count canvas reads in permitted frames. The optional Trace read checks run only in the selected top document. |

The Manifest V3 declaration `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]` reflects local processing. The add-on has no developer service for receiving user data. Explain local website access and saved records to users even with this declaration. Check the candidate against [Firefox consent guidance](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) and [Mozilla's data transmission policy](https://extensionworkshop.com/documentation/publish/add-on-policies/).

Permitted URLs can include sensitive values. The shield retains request metadata and reported canvas counts in the session. Optional Trace reports stay in memory. Device and layout rows omit actual readings and script hostnames. A page can detect the checks. A page or clipboard may retain any fictional address the user copies. The local profile can retain site rules, readable signed history, signing keys and keyed alias comparisons. Files, prints and opening external source links are separate user choices.

The ZIP includes the readable extension source and MIT notice. Include the matching source revision and build instructions for review. [Mozilla source submission guidance](https://extensionworkshop.com/documentation/publish/source-code-submission/)

## Reviewer handoff

- [Build instructions and local checks](reviewer-guide.md) cover the map, exceptions, optional reads and receipt deletion. No login or payment is needed. Record the source revision, ZIP digest, browser, OS and results for the candidate.
- [Icon](../../extension/shield.svg) · [Version 1.0.0 map](images/firefox-map-1.0.0.png) · [Selected request](images/firefox-evidence-1.0.0.png). The older Firefox images in `docs/store/images` show a previous interface. Use current captures for listing artwork.
- [Project](https://github.com/DJW1080/Transparency-Engine) · [Public support](https://github.com/DJW1080/Transparency-Engine/issues) · [MIT licence](../../LICENSE) · Copyright (c) 2026 DJW1080. Keep private information out of public issue reports.
- [Candidate privacy notice](../privacy.md) · [Branch URL](https://github.com/DJW1080/Transparency-Engine/blob/codex/stage-27/docs/privacy.md) · [Main URL](https://github.com/DJW1080/Transparency-Engine/blob/main/docs/privacy.md). Check that the chosen URL opens without sign-in and shows the 1.0.0 disclosures. Keep it available for the lifetime of the listing.
