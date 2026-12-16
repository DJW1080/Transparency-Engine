# Built-in service directory

The extension ships a short, manually reviewed list in [policy.js](../extension/policy.js).
Firefox supplies [the third-party flag](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRequest)
for each covered request. Standard mode blocks a listed third-party destination unless the user
grants an exception. Strict mode also blocks unlisted third-party destinations. An explicit site
rule takes priority over either mode, and a matching one-time allowance takes priority over the saved rule.
From 0.6.0 a [tab block](stage-6.md#2-choose-what-to-monitor-and-allow) has the highest priority.

Stage 7 also has a separate [company directory](stage-7-directory.md) for interpreting evidence. Adding a company there never adds a blocking rule.

## Sources

Reviewed on 15 December 2026. Each entry matches the named host and subdomains at a whole
DNS label boundary. A lookup uses only the hostname on the device. The extension never
contacts these sources for a lookup.

| Host suffix | Provider | Category | Provider documentation |
| --- | --- | --- | --- |
| `google-analytics.com` | Google | Analytics | [Google Analytics tag endpoints](https://developers.google.com/tag-platform/security/guides/csp) |
| `googleadservices.com` | Google | Advertising | [Google Ads tag endpoints](https://developers.google.com/tag-platform/security/guides/csp) |
| `googlesyndication.com` | Google | Advertising | [Google Ads setup verification](https://developers.google.com/tag-platform/gtagjs) |
| `doubleclick.net` | Google | Advertising | [Google Ads and Floodlight endpoints](https://developers.google.com/tag-platform/security/guides/csp) |
| `clarity.ms` | Microsoft | Analytics | [Clarity data collection hosts](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-csp) |
| `bat.bing.com` | Microsoft | Advertising | [Universal Event Tracking tag](https://help.ads.microsoft.com/apex/index/3/en/56686) |
| `px.ads.linkedin.com` | LinkedIn | Advertising | [LinkedIn Insight Tag troubleshooting](https://www.linkedin.com/help/linkedin/answer/a425696) |

## How to interpret a match

The owner field names the service provider associated with the hostname. A match cannot
establish who initiated a request, what it contained, its purpose, or who ultimately received
any data. A single provider may serve several functions from one domain. Blocking a host can
also prevent a feature from working.

The list omits general-purpose parent domains such as `bing.com` and `linkedin.com`.
Unlisted services, first-party collection and server-side transfers may escape these rules.
An unknown host has no assigned category. It carries no assurance of safety.

To revise the list, check the provider documentation, update the table and matching
tests, then run `node --test tests/policy.test.mjs` before distributing an updated build.
