# Which company is associated with this request?

Firefox, Chrome and Edge use the same [local directory](../extension/identify.js). Stage 7 recognises 20 request patterns, including [the 10 earlier patterns](receipts.md#endpoint-rules-in-version-1). Stage 7 associated selected hosts with 12 service providers. See the [Stage 14 additions](#stage-14-provider-additions). Reference links open external sites only when selected.

## Reading the evidence

- **Associated company** means a reviewed source links this exact hostname to a provider. For example, [Google provides YouTube in Australia](https://au.youtube.com/t/terms). The site embedding the player, the publisher of the video and the company supplying the player can all differ. A separate source documents an operator, parent or other relationship where available. Neither source identifies the ultimate recipient of a particular request.
- **Endpoint match** means the browser reported the documented HTTPS host, path, method and resource type. A request for a script can be blocked, served from cache or completed without the script ever running. An analytics POST can fail. Inspect the browser evidence for that row.
- **Known host** covers a less specific service match. A host can serve unrelated features. A receipt without an endpoint code cannot gain a route match through a directory update.
- **No company match** leaves the provider open. An unreviewed subdomain can still fall under a [Standard rule](trackers.md). Conversely, the LinkedIn script host `snap.licdn.com` has a provider match while Standard only lists `px.ads.linkedin.com` and its subdomains for LinkedIn. The seven Standard rules are unchanged.

## Ten new patterns

References checked on 16 December 2026. The two POST patterns accept the browser resource types `xmlhttprequest`, `beacon` and `ping`. A stylesheet and a script are distinct types. Optional query values never determine a match. The Sentry filename must consist of 32 lowercase hexadecimal characters followed by `.min.js`.

| Recorded code | Required browser observation | Source and possible use |
| --- | --- | --- |
| `amplitude-event` | POST to `/2/httpapi` at `api2.amplitude.com` or `api.eu.amplitude.com` | [Amplitude event ingestion](https://www.amplitude.com/docs/apis/analytics/http-v2) can record multiple actions in one request. |
| `cloudflare-rum` | POST to `cloudflareinsights.com/cdn-cgi/rum` | [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/faq/) accepts page performance reports. The same path on another site is insufficient. |
| `microsoft-uet` | GET script `bat.bing.com/bat.js` | [Microsoft Universal Event Tracking](https://help.ads.microsoft.com/apex/index/3/en/56686) can measure activity following an ad. |
| `linkedin-insight` | GET script `snap.licdn.com/li.lms-analytics/insight.min.js` | [LinkedIn Insight Tag setup, page 13](https://business.linkedin.com/content/dam/lem/business/en/advertise/ads/targeting/linkedIn-matched-audiences-final.pdf#page=13) describes the advertising script. |
| `sentry-loader` | GET script `js.sentry-cdn.com/<project key>.min.js` | [Sentry’s client key example](https://docs.sentry.io/api/projects/list-a-projects-client-keys/) identifies a project-specific monitoring script. The project key is discarded. |
| `paypal-sdk` | GET script `www.paypal.com/sdk/js` | [PayPal checkout controls](https://developer.paypal.com/sdk/js/configuration/) can load before a purchase. |
| `google-fonts-css2` | GET stylesheet `fonts.googleapis.com/css2` | [Google Fonts CSS](https://developers.google.com/fonts/docs/css2) can select a typeface and individual characters. |
| `youtube-player` | GET script `www.youtube.com/iframe_api` | [Google’s YouTube player API](https://developers.google.com/youtube/iframe_api_reference) lets a page control an embedded player. |
| `vimeo-player` | GET script `player.vimeo.com/api/player.js` | [Vimeo Player SDK](https://developer.vimeo.com/player/sdk/basics) also provides playback controls. |
| `cloudflare-turnstile` | GET script `challenges.cloudflare.com/turnstile/v0/api.js` | [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/) helps a site check for bots. |

## Who operates or owns the service?

The directory records the business relationship each source supports, checked on 16 December 2026. Search for **Alphabet** in Inspect to find associated Google hosts, for example. This does not establish that Alphabet handled the request. Names, dates and links come from the installed directory and can change independently of the signed observations.

| Provider | Corporate information | Source |
| --- | --- | --- |
| Amplitude | Amplitude’s terms name Amplitude, Inc. as the service provider. | [Amplitude terms](https://amplitude.com/terms) |
| Apple | Apple lists Apple Pty Limited as an affiliate for Australia and New Zealand. | [Apple affiliates](https://www.apple.com/legal/privacy/en-ww/affiliated-company/) |
| Cloudflare | Cloudflare, Inc. describes its role and its customers’ roles in its privacy policy. | [Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/) |
| Google | Alphabet Inc. lists Google LLC as a subsidiary in its 2025 filing. | [Alphabet subsidiary list](https://www.sec.gov/Archives/edgar/data/1652044/000165204426000018/googexhibit2101q42025.htm) |
| LinkedIn | LinkedIn Corporation names Microsoft Corporation as its parent. | [LinkedIn company data sheet (PDF)](https://legal.linkedin.com/documents/LinkedIn_Corporation_Data_Sheet_2025.pdf#page=1) |
| LiveRamp | MMS USA Holdings, Inc. acquired LiveRamp Holdings, Inc. in November 2026. | [LiveRamp acquisition filing (PDF)](https://investors.liveramp.com/static-files/cfd70e83-1058-41e9-bb43-08802abc4503#page=2) |
| Microsoft | Microsoft Corporation publishes the group’s annual report. | [Microsoft 2026 annual report](https://www.microsoft.com/investor/reports/ar26/index.html) |
| PayPal | PayPal Holdings, Inc. describes the PayPal business. Local service providers can vary. | [PayPal corporate announcement](https://investor.pypl.com/news-and-events/news-details/2026/PayPal-Announces-Strategic-Reorganization-to-Accelerate-Growth/default.aspx) |
| Plausible | Plausible Insights OÜ operates Plausible Analytics. | [Plausible vendor information](https://plausible.io/procurement) |
| Reddit | Reddit, Inc. reports on the Reddit business. The contracting entity can vary by region. | [Reddit corporate report](https://investor.redditinc.com/news-events/news-releases/news-details/2026/Reddit-Reports-Third-Quarter-2026-Results/default.aspx) |
| Sentry | Functional Software, Inc. trades as Sentry. | [Sentry terms](https://sentry.io/terms/index.html) |
| Vimeo | Bending Spoons acquired Vimeo, Inc. in November 2025. | [Bending Spoons filing](https://www.sec.gov/Archives/edgar/data/2004711/000200471126000027/bsp_ex99-2.htm) |

## How company labels are selected

Each company profile has a name, an explanation, separate host and organisation references and the date they were checked. The date applies to the installed directory. A provider may have changed since an older receipt was created. The remaining profile sources include the following.

- Google documents [measurement and advertising domains](https://developers.google.com/tag-platform/gtagjs), [tag destinations](https://developers.google.com/tag-platform/security/guides/csp), [sign-in tools](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [reCAPTCHA](https://developers.google.com/recaptcha/docs/faq) and [Play Store links](https://developer.android.com/distribute/marketing-tools/linking-to-google-play).
- [Microsoft Clarity](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-csp) lists the web host and single-letter subdomains. [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a425696) lists additional advertising hosts.
- [Reddit](https://redditinc.com/policies/user-agreement) distinguishes its site from [Pixel resources](https://business.reddithelp.com/s/article/reddit-pixel). Community software lists and third-party reports can inform a service description without qualifying for company attribution.
- [Apple sign-in](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple), [Plausible](https://plausible.io/docs/events-api) and [LiveRamp](https://docs.liveramp.com/identity/en/implementing-liveramp-s-real-time-identity-service-tag.html) describe separate uses for their documented hosts.

Lookups ignore case and a single terminal DNS dot. There is no company lookup by arbitrary domain suffix, IP address or text supplied in a receipt. An observed destination and a fixed endpoint code can enter a signed record. Company labels and links are local interpretations. The directory keeps no request paths or query values. Custom proxies, changed routes, other regional hosts and non-default ports can miss an endpoint match.

To check changes offline, run `node --test tests/stage7-directory.test.mjs`. The tests use synthetic addresses and make no requests to these services.

## Stage 14 provider additions

These exact host associations were checked on 21 December 2026. They extend the original 12 providers to 15. They add no endpoint codes or blocking rules. Loading a resource cannot prove that code ran, data arrived or a specific organisation handled a transaction.

| Host | Documented use | Separate organisational source |
| --- | --- | --- |
| js.stripe.com | [Stripe pricing tables](https://docs.stripe.com/payments/checkout/pricing-table) use scripts on this host. A match does not establish a payment. | [Stripe agreement](https://stripe.com/legal/ssa) lists its Australian entity. |
| cdn.segment.com | [Twilio Segment](https://www.twilio.com/docs/segment/connections/sources/catalog/libraries/website/javascript/custom-proxy) documents its library and CDN separately from tracking calls. | [Twilio reported the Segment acquisition](https://www.twilio.com/en-us/press/releases/twilio-announces-fourth-quarter-and-full-year-2020-results0). |
| connect.facebook.net | [Facebook SDK setup](https://developers.facebook.com/docs/javascript/quickstart/v2.2) uses this host. The hostname alone cannot establish a login or tracking event. | [Meta explains its company brand](https://about.fb.com/news/2021/10/facebook-company-is-now-meta/). |
