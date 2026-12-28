# Microsoft Edge Add-ons · Submission worksheet

**Transparency Engine 1.0.0** · Desktop candidate · `output/transparency-engine-1.0.0-edge.zip`

This is draft listing copy and a reviewer checklist. Check the live publisher record for status.

Check Edge programme enrollment, publisher role, existing extension ID, listing visibility, markets and public contact in [Partner Center](https://partner.microsoft.com/dashboard). This package targets desktop Microsoft Edge 145+. The [packager](../../tools/package.py) transforms the [Chromium manifest](../../chrome/manifest.json) for Edge and supplies the receipt label `Microsoft Edge` and policy `edge-1`. Use the Edge archive. [Microsoft publishing instructions](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

## Proposed English listing

**Transparency Engine**

> Inspect requests, trace page access, check email aliases and export signed receipts locally in Microsoft Edge.

> Open the live map to see which destinations a page tried to reach. Search by hostname or possible company, follow a redirect or replay the order of recorded activity. Replay sends nothing to the site. Open Full details to see the evidence behind a company suggestion and what remains unknown. A request alone cannot prove that a company received or kept your data.
>
> Once you grant website access, the extension observes requests and counts reported canvas reads on permitted pages even while the shield is closed. Standard blocks selected third-party requests. Strict affects all sites and can interrupt sign-in, payments or video. Review a tab block before applying it. Allow in this tab can let matching GET requests through repeatedly. Revoke it when done. A failure alone cannot identify the cause.
>
> Start an optional five-minute Trace to compare activity before and after an action. In an ordinary watch, you can select canvas, audio buffer or email field reads. Device capabilities and Element layout start off. If selected, those two checks report API names and times without device values or measurements. These calls can support everyday features or fingerprinting. Pages can hide or imitate reports.
>
> On a test page you control, compare requests using fictional addresses. Explore simulated examples offline in Flow lab, or check a forwarding alias against your own notes without inbox access.
>
> Save readable signed receipts locally for 1, 7 or 30 days or export a JSON file. Anyone using the profile can read saved receipts. Trace-only checks stay out of receipts. No account, advertising or automatic uploads.

**Proposed release notes** · Search the live map by hostname or possible company. Filter redirects and failed or cancelled requests. Review the source of a company suggestion. In Trace, choose whether to include checks for device capabilities and element layout. Existing signed receipts still use version 1.

## Privacy and permissions

**Single purpose** · Help people inspect and control a page's requests and check the evidence locally.

**Remote code** · None. Scripts, rules, icons and company references ship in the package.

| Manifest entry | Why the extension needs it |
| --- | --- |
| `storage` | Keep bounded activity in session memory across worker restarts and signal control changes. |
| `webRequest` | Observe URLs, stages and outcomes for the timeline and user-started Trace checks. Header values and message bodies are excluded. |
| `declarativeNetRequestWithHostAccess` | Apply bundled Standard rules, persistent Strict protection and temporary tab blocks and exceptions on permitted sites while the worker sleeps. |
| `activeTab` | After a toolbar action, ask for this tab's recent rule-match counts on demand. Counts can include earlier pages. |
| `http://*/*` and `https://*/*` | A page may load resources from many hosts before you open the shield. Both sides need coverage for observation and protection. Bundled scripts count canvas reads in permitted frames. The optional Trace read checks run only in the selected top document. |

**Data use** · Match the dashboard fields to this local processing and the [privacy notice](../privacy.md) before certifying. The following inventory describes what the extension handles.

| Category to review | Local use and limits |
| --- | --- |
| Web history | Permitted URLs, page and destination hosts, timestamps, stages and outcomes support the map, blocking and receipts. Full URLs are transient. |
| User activity | Canvas reports, optional API calls and read reports, action comparisons and manually added sender observations. Device and layout reports contain the API name and time. They omit measurements, hardware values, elements and script hostnames. |
| Personally identifiable information | A user-entered forwarding alias is compared using a keyed code. Optional query checks can encounter email addresses. Hostnames may contain identifiers. |
| Website content | Local URL and query checks, optional script host hints and reports of data access. The extension skips page text, field values, cookies, header values, pixels, audio samples and live request bodies. |
| Location | Observed hostnames can include literal network IP addresses. The extension does not request geolocation or infer a user's location. Check the dashboard definition for IP addresses. |

No sale, advertising, unrelated reuse or credit assessment. The local profile may retain readable signed receipts and keyed alias comparisons. A user can export files and open external source links. A page can detect active checks and may send a fictional address the user pastes. Review [Microsoft's privacy fields and policy URL instructions](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension#step-6-enter-privacy-information) and [personal information rules](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies#15-personal-information) against the final package.

## Reviewer handoff

- [Build instructions and local checks](reviewer-guide.md) cover the map, exceptions, optional reads and receipt deletion. No login or payment is needed. Record the source revision, ZIP digest, browser, OS and results for the candidate.
- [Icon](../../chrome/shield-128.png) · Preview the 1.0.0 map and selected request in the target browser. The older Microsoft Edge images in `docs/store/images` show a previous interface. Use current captures for listing artwork.
- [Project](https://github.com/DJW1080/Transparency-Engine) · [Public support](https://github.com/DJW1080/Transparency-Engine/issues) · [MIT licence](../../LICENSE) · Copyright (c) 2026 DJW1080. Keep private information out of public issue reports.
- [Candidate privacy notice](../privacy.md) · [Branch URL](https://github.com/DJW1080/Transparency-Engine/blob/codex/stage-27/docs/privacy.md) · [Main URL](https://github.com/DJW1080/Transparency-Engine/blob/main/docs/privacy.md). Check that the chosen URL opens without sign-in and shows the 1.0.0 disclosures. Keep it available for the lifetime of the listing.
