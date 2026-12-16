# Transparency Engine privacy notice

Desktop Microsoft Edge, Chrome and Firefox · Version 0.8.0 · 17 December 2026

**Transparency Engine checks web activity on your device.** The extension sends no browsing records, receipts, aliases or diagnostics to its developer or any third party. It has no account, cloud sync, analytics, advertising or remote code. We do not sell this information, use it for credit decisions or use it for purposes outside the features below.

**Website access starts working before you open the shield.** On permitted HTTP and HTTPS pages, the extension uses browser events to show requests and apply your blocking choices. A page can contact many other hosts, so it asks for access across sites. Restrict access or disable the extension in your browser's extensions manager to limit this. Some observations and protection may be lost. Private windows and restricted browser pages are excluded.

**What the page can see.** A script running on a permitted page or frame can detect the canvas instrumentation. It can observe the page event naming the canvas API used. That event contains no drawing pixels, stored records or signing key. A page can also imitate, suppress or interfere with these signals.

## Microsoft Edge

Manage Transparency Engine in `edge://extensions`. Edge keeps the selected protection mode between sessions. A temporary allowance can apply again when you revisit the site or a subdomain in that tab. Use **Revoke** in the shield to end it. **Rule matches** asks Edge for counts for this tab after a toolbar action. Counts may include earlier pages. They are outside receipts and clearing activity does not erase the browser's own counts. Edge keeps its own local profile data and keys. The data and deletion controls below apply in full.

## Other desktop browsers

Chrome has the same controls in `chrome://extensions` and the same limits on tab counts. In Firefox use `about:addons`. Firefox uses a one-use allowance and can save site rules. Each browser uses separate storage.

## What happens to your data

| Feature | Information and use | Storage and removal |
| --- | --- | --- |
| Page activity | The browser supplies URLs. The extension checks hostnames and known endpoint patterns in memory. The timeline can include the site, frame, initiating and destination hosts (including IP addresses), times, request methods, resource types, redirect steps, stage, status, cache, outcome, protection mode, Firefox decisions and coverage gaps. It also records page reports of canvas reads by API and count. | Session memory holds up to 200 entries per page across 48 active tabs. A separate memory pool can hold up to 48 pending page navigations and their redacted requests until resolved, displaced or discarded. Request, frame and page identifiers help link events during the session. Older entries can be dropped. A new document normally replaces the timeline. Close the tab or use **Clear → Clear activity** for the active timeline. If the popup cannot confirm a live watch stopped, choose **Stop & erase** in Trace. Later activity can appear again. |
| Protection | **Standard** and **Strict** apply across sites. Firefox also offers saved rules for a site and destination. | Firefox stores the mode and saved rules locally. Remove rules in **Site rules**. Chrome and Edge retain the mode through browser network rules. Change it in the shield. |
| Temporary changes | Tab ID, site, destination, resource type and method determine which requests to allow or block. The rules can apply across paths and ports. | **Tab blocks → Remove** ends a block. Firefox **Allow once** covers one matching GET for up to 60 seconds. Chrome and Edge **Allow in this tab** can cover repeated matching requests including on return visits. Use **Revoke** or **Clear** to end an allowance. Tab blocks survive Clear. Closing the tab or ending the browser session ends both. |
| Trace | Only after you start a watch. Optional page reports describe canvas, audio buffer and email field reads, network API calls and a possible script host. Optional URL checks look for email-shaped query values or a generated test address. **Repeat a test** compares whole query values with two fictional addresses and their SHA-256 hashes. It hashes only the generated addresses. URL checks skip URLs longer than 8,192 characters. | One top document for up to five minutes, at most 200 live rows. Comparisons, row references, match categories and generated values stay in Trace. **Clear rows** resets the experiment without extending the timer. **Stop & erase**, expiry, losing access, leaving the page or closing either tab ends the watch and discards the live log. The ordinary timeline is separate. |
| Check an alias | You enter a forwarding address to compare it locally. The extension stores a keyed comparison code, site, date and any sender hostnames and dates you add. It can compare destinations in a signed file you select. It saves no raw alias and has no inbox access. | The alias book and a separate, non-extractable comparison key stay in the profile's IndexedDB until you delete them. **Check an alias → Clear all** or deleting the last record removes the key too. This leaves your forwarding service unchanged. |
| Inspect and export | Your first inspection of live activity or export creates a local signing key pair. The signed snapshot contains ordinary activity, browser and policy information, issue time, public key, fingerprint, checkpoint and signature. Local company labels and explanations can change. Trace-only results and alias notes are excluded. | The non-extractable private signing key persists in the profile's IndexedDB, independently of history. An unopened preview expires after 15 seconds. Open previews and locally verified imports can remain visible until you close them. |
| Local history | **Save to history** stores a signed snapshot with a number and expiry. Opening an imported file does not automatically save it. | Up to 30 snapshots in the profile's IndexedDB. Select 1, 7 or 30 days. Cleanup runs while history is open or on its next use, so an expired copy can remain on disk until then. Use **Local history → Delete** or **Clear history** to remove listed copies sooner. |

The extension omits URL paths and query strings from activity records. It does not request cookies, headers, message bodies, form contents, keystrokes, canvas pixels or audio samples. A URL or hostname can itself contain sensitive information.

## Copies you control

- **Test only on a page you control.** The extension never fills or submits a form. If you copy a fictional address into a page, your clipboard, that page or its server may keep it. Stopping Trace cannot remove those copies. Flow lab simulates requests offline.
- **Check before sharing.** Anyone using the profile may read saved data. Receipts are signed, readable files. The public key can link different exports. A signature checks integrity and cannot establish delivery, consent or later use. Delete downloads, printouts, PDFs and backups separately. Clearing activity leaves saved settings, keys, history and exports in place.
- **For a full local reset**, close extension views and remove the extension's stored data in that profile, including IndexedDB, or discard the disposable test profile. This loses the signing key. Files already exported can still be verified using their included public key and any separate references. Temporary removal can leave data behind.
- **Links and retries** open normal website connections under your browser settings. A reference link visits its publisher. Allowing a request lets the page contact its destination. Those sites have their own privacy practices.

For questions, see the [project support page](https://github.com/DJW1080/Transparency-Engine/issues). Public reports should use fictional examples. Keep receipts, addresses, hostnames, keys and browsing records private.

For technical details, see [Trace](tracing.md), [receipts and local verification](receipts.md) and the [blocking list](trackers.md).
