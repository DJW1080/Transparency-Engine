// Local capture and interpretation for v1 snapshots. This is separate from the
// blocking policy. Only public service names and references belong here.
(() => {
  "use strict";
  const googleTags = "https://developers.google.com/tag-platform/security/guides/csp";
  const redditPixel = "https://business.reddithelp.com/s/article/reddit-pixel";
  const redditAssets = "https://developers.reddit.com/apps/sublounge";
  const redditImages = "https://developers.reddit.com/apps/cm-devvit";
  const recaptcha = "https://developers.google.com/recaptcha/docs/faq";
  const directory = new Map();
  // The blocking list matches domain suffixes. This separate lookup requires
  // an exact, reviewed hostname and never uses a label from an imported file.
  const companies = new Map();
  // A host reference supports a service association. The second source
  // documents an organisation, separately from any network observation.
  const organisations = new Map([
    ["Stripe", ["Stripe’s agreement lists Stripe Payments Australia Pty Ltd for Australia.",
      "Stripe services agreement", "https://stripe.com/legal/ssa"]],
    ["Twilio Segment", ["Twilio reported completing its acquisition of Segment in 2020.",
      "Twilio annual results", "https://www.twilio.com/en-us/press/releases/twilio-announces-fourth-quarter-and-full-year-2020-results0"]],
    ["Meta", ["Meta describes Facebook as one of the products under its company brand.",
      "Meta company announcement", "https://about.fb.com/news/2021/10/facebook-company-is-now-meta/"]],
    ["Google", ["Alphabet Inc. lists Google LLC as a subsidiary in its 2025 filing.",
      "Alphabet subsidiary list", "https://www.sec.gov/Archives/edgar/data/1652044/000165204426000018/googexhibit2101q42025.htm"]],
    ["LinkedIn", ["LinkedIn Corporation names Microsoft Corporation as its parent.",
      "LinkedIn company data sheet (PDF)", "https://legal.linkedin.com/documents/LinkedIn_Corporation_Data_Sheet_2025.pdf#page=1"]],
    ["Microsoft", ["Microsoft Corporation publishes the group’s annual report.",
      "Microsoft 2026 annual report", "https://www.microsoft.com/investor/reports/ar26/index.html"]],
    ["Apple", ["Apple lists Apple Pty Limited as an affiliate for Australia and New Zealand.",
      "Apple affiliates", "https://www.apple.com/legal/privacy/en-ww/affiliated-company/"]],
    ["LiveRamp", ["MMS USA Holdings, Inc. acquired LiveRamp Holdings, Inc. in November 2026.",
      "LiveRamp acquisition filing (PDF)", "https://investors.liveramp.com/static-files/cfd70e83-1058-41e9-bb43-08802abc4503#page=2"]],
    ["Cloudflare", ["Cloudflare, Inc. describes its role and its customers’ roles in its privacy policy.",
      "Cloudflare privacy policy", "https://www.cloudflare.com/privacypolicy/"]],
    ["Reddit", ["Reddit, Inc. reports on the Reddit business. The contracting entity can vary by region.",
      "Reddit corporate report", "https://investor.redditinc.com/news-events/news-releases/news-details/2026/Reddit-Reports-Third-Quarter-2026-Results/default.aspx"]],
    ["Plausible", ["Plausible Insights OÜ operates Plausible Analytics.",
      "Plausible vendor information", "https://plausible.io/procurement"]],
    ["Sentry", ["Functional Software, Inc. trades as Sentry.",
      "Sentry terms", "https://sentry.io/terms/index.html"]],
    ["Amplitude", ["Amplitude’s terms name Amplitude, Inc. as the service provider.",
      "Amplitude terms", "https://amplitude.com/terms"]],
    ["Vimeo", ["Bending Spoons acquired Vimeo, Inc. in November 2025.",
      "Bending Spoons filing", "https://www.sec.gov/Archives/edgar/data/2004711/000200471126000027/bsp_ex99-2.htm"]],
    ["PayPal", ["PayPal Holdings, Inc. describes the PayPal business. Local service providers can vary.",
      "PayPal corporate announcement", "https://investor.pypl.com/news-and-events/news-details/2026/PayPal-Announces-Strategic-Reorganization-to-Accelerate-Growth/default.aspx"]]
  ]);

  function associate(hosts, name, note, source, url, checked = "2026-12-16") {
    const [text, title, link] = organisations.get(name);
    const organisation = Object.freeze({ text, source:title, url:link });
    const profile = Object.freeze({ name, note, source, url, organisation, checked });
    for (const host of hosts) companies.set(host, profile);
  }

  function company(host) {
    return companies.get(Policy.canonicalHost(host)) || null;
  }

  // Keep page comparison, an exact provider reference and a broader blocking
  // rule independent. None identifies the party handling an individual request.
  function destinationContext(host, site) {
    const name = Policy.canonicalHost(host);
    const page = Policy.canonicalHost(site);
    const relation = !name || !page ? "unknown" : name === page ? "same" : "different";
    const provider = companies.get(name)?.name || null;
    const label = provider ? "Possible company match · " + provider : "Company unknown";
    const result = (basis, explanation) => Object.freeze({company:provider, label, explanation, relation, basis});
    if (!name) return result("unsupported", "This hostname cannot be checked in the local directory.");
    const same = relation === "same" ? "This is the page’s hostname. " : "";
    if (provider) {
      const shared = relation === "different" && companies.get(page)?.name === provider;
      const match = shared ? "Both hostnames match the same provider in the local directory." :
        "The local directory links this exact hostname to a provider.";
      return result("reviewed", same + match + " The recipient is unknown.");
    }
    if (directory.has(name)) {
      return result("service", same + "The local directory suggests a service here. Its operator is unverified.");
    }
    if (Policy.classify(name)) {
      return result("listed", same + "Only a broader domain rule matches. It cannot identify this host’s operator.");
    }
    return result("unknown", same + "No local company match." +
      (relation === "different" ? " Different hostnames can belong to one company." : ""));
  }

  function add(hosts, name, area, note, source, url) {
    for (const host of hosts) directory.set(host, { name, area, note, source, url });
  }

  add(["plausible.io"], "Plausible", "Unresolved",
    "Plausible hosts web analytics and documentation here. The host alone cannot distinguish them.",
    "Plausible Events API", "https://plausible.io/docs/events-api");
  add(["static.cloudflareinsights.com"], "Cloudflare", "Page resources",
    "Cloudflare serves a Web Analytics script here. A visit to the host alone does not identify the file.",
    "Cloudflare Web Analytics FAQ", "https://developers.cloudflare.com/web-analytics/faq/");

  add(["id.rlcdn.com"], "LiveRamp", "Identity matching",
    "LiveRamp uses this host for an image pixel that can match a browser cookie to a cross-device ID. The service can redirect to a partner. A redirect alone cannot establish a match or a shared ID.",
    "LiveRamp identity service", "https://docs.liveramp.com/identity/en/implementing-liveramp-s-real-time-identity-service-tag.html");
  add(["analytics.google.com"], "Google Analytics", "Measurement",
    "Google collects analytics events here. This host falls outside the pilot’s google-analytics.com rule because the domain is different. The receipt cannot confirm which event was measured.",
    "Google Analytics setup", "https://developers.google.com/analytics/devguides/collection/ga4/troubleshoot");
  add(["alb.reddit.com"], "Reddit Pixel host", "Measurement",
    "Reddit lists this host for image and data requests made by its ad measurement pixel. A matching hostname alone cannot establish that a particular conversion occurred.",
    "Reddit Pixel setup", redditPixel);
  add(["googleads.g.doubleclick.net"], "Google Ads", "Advertising",
    "Google uses this host for ad conversion and remarketing tags. An attempt alone cannot establish that a tag reached Google or that someone joined an audience.",
    "Google Ads endpoints", googleTags);
  add(["w3-reporting.reddit.com"], "Reddit reporting", "Reporting",
    "A public copy of Reddit’s reporting configuration lists this destination. A beacon is a background submission. The report could concern site behaviour or diagnostics. Its contents are unknown.",
    "Public copy of Reddit’s Report-To header", "https://dnsgurus.com/headers/reddit.com");
  add(["pi.reddit.com"], "Reddit", "Unresolved",
    "uBlock Origin lists this host in its privacy filters. That is a reason to investigate. The list does not say what the endpoint received or why.",
    "uBlock Origin privacy filters", "https://github.com/uBlockOrigin/uAssets/blob/master/filters/privacy.txt#L84");
  add(["www.googletagmanager.com"], "Google tag library", "Tag loading",
    "This host serves code for Google tags. Loading a script does not show which tags ran or whether they caused another request.",
    "Google Tag Manager setup", googleTags);
  add(["accounts.google.com"], "Google Accounts", "Sign-in tools",
    "Google serves sign-in scripts and embedded prompts here. Loading them does not establish a sign-in or reveal an account.",
    "Google Identity Services", "https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid");
  add(["appleid.cdn-apple.com"], "Apple", "Sign-in tools",
    "Apple serves its Sign in with Apple library here. A script request alone does not show that someone signed in.",
    "Apple sign-in setup", "https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple");
  add(["www.google.com", "www.google.com.au"], "Google", "Unresolved",
    "Google uses these general domains for multiple services, including ads. The host and resource type cannot identify which service handled this request.",
    "Examples of Google tag destinations", googleTags);
  add(["play.google.com"], "Google", "Unresolved",
    "The hostname identifies a Google service. A background POST here does not establish a purchase, an app install or the contents of a log.");
  add(["www.gstatic.com"], "Google resources", "Page resources",
    "Google hosts shared resources here, including scripts for reCAPTCHA. No specific library can be identified from this host alone.",
    "Google reCAPTCHA example", recaptcha);
  add(["www.reddit.com"], "Reddit website", "Site activity",
    "This host serves Reddit pages and background requests. A POST here could support a site feature or send measurements. Its purpose is unresolved.");
  add(["www.redditstatic.com"], "Reddit resources", "Page resources",
    "Reddit serves scripts and images here. It also distributes its ad pixel library from the same host. The host alone cannot tell which script was requested.",
    "Reddit’s example script", "https://business.reddithelp.com/articles/Knowledge/manual-conversion-events-with-the-reddit-pixel");
  add(["i.redd.it", "preview.redd.it"], "Reddit images", "Page resources",
    "These hosts serve images and previews. An image request does not reveal which post was viewed.",
    "Reddit developer app documentation", redditImages);
  add(["styles.redditmedia.com", "b.thumbs.redditmedia.com", "emoji.redditmedia.com"],
    "Reddit media", "Page resources",
    "The hostname and image resource type suggest visual assets such as styling, thumbnails or emoji. The specific content is unknown.",
    "Reddit developer app documentation", redditAssets);

  // Identify the organisation documenting the service. Neither the customer
  // using it nor the legal recipient of a particular request is identified.
  associate(["js.stripe.com"], "Stripe",
    "Stripe documents scripts here for embedded pricing tables. This request cannot establish a purchase or payment.",
    "Stripe pricing tables", "https://docs.stripe.com/payments/checkout/pricing-table", "2026-12-21");
  associate(["cdn.segment.com"], "Twilio Segment",
    "Segment distributes its analytics library here. Loading a library cannot establish which events were reported.",
    "Segment delivery documentation", "https://www.twilio.com/docs/segment/connections/sources/catalog/libraries/website/javascript/custom-proxy", "2026-12-21");
  associate(["connect.facebook.net"], "Meta",
    "Meta documents the Facebook JavaScript SDK here. The hostname alone cannot establish a login or a tracking event.",
    "Facebook SDK quickstart", "https://developers.facebook.com/docs/javascript/quickstart/v2.2", "2026-12-21");

  associate(["analytics.google.com", "www.googletagmanager.com", "google-analytics.com",
    "googleadservices.com", "googlesyndication.com", "doubleclick.net"], "Google",
    "Google lists these domains for its measurement or advertising tools. The customer is unknown.",
    "Google tag verification", "https://developers.google.com/tag-platform/gtagjs");
  associate(["www.google-analytics.com", "region1.google-analytics.com", "www.googleadservices.com",
    "pagead2.googlesyndication.com", "googleads.g.doubleclick.net", "ad.doubleclick.net",
    "www.google.com", "www.google.com.au"], "Google",
    "Google lists this host or domain family in its tag guidance. These hosts can serve several purposes.",
    "Google tag destinations", googleTags);
  associate(["www.recaptcha.net", "www.gstatic.com"], "Google",
    "Google documents these hosts for reCAPTCHA. They can also serve other resources.",
    "Google reCAPTCHA FAQ", recaptcha);
  associate(["play.google.com"], "Google",
    "Google hosts its app store here. Individual app publishers can be independent.",
    "Google Play links", "https://developer.android.com/distribute/marketing-tools/linking-to-google-play");
  associate(["clarity.ms", "www.clarity.ms", ...Array.from("abcdefghijklmnopqrstuvwxyz", c => c + ".clarity.ms")],
    "Microsoft", "Microsoft lists the hosts used by Clarity. The site’s configuration is unknown.",
    "Microsoft Clarity hosts", "https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-csp");
  associate(["px.ads.linkedin.com", "px4.ads.linkedin.com", "dc.ads.linkedin.com"], "LinkedIn",
    "LinkedIn lists these hosts for its Insight Tag. This does not identify the advertiser.",
    "LinkedIn Insight Tag troubleshooting", "https://www.linkedin.com/help/linkedin/answer/a425696");
  associate(["alb.reddit.com", "www.redditstatic.com", "pixel-config.reddit.com", "ads.reddit.com"], "Reddit",
    "Reddit lists this host for its advertising pixel. Some hosts also provide ordinary page resources.",
    "Reddit Pixel hosts", redditPixel);
  associate(["www.reddit.com"], "Reddit",
    "Reddit provides the website. Posts and links can come from its users.",
    "Reddit website and terms", "https://redditinc.com/policies/user-agreement");
  for (const [host, name, note] of [
    ["accounts.google.com", "Google", "Google supplies the sign-in tools. The account and service using them are unknown."],
    ["appleid.cdn-apple.com", "Apple", "Apple supplies this sign-in library. The requesting app may belong to someone else."],
    ["static.cloudflareinsights.com", "Cloudflare", "Cloudflare distributes the analytics script independently of the site using it."],
    ["plausible.io", "Plausible", "Plausible documents this hostname for its hosted service. Self-hosted installations may differ."],
    ["id.rlcdn.com", "LiveRamp", "LiveRamp documents this host for its identity service. The partner is unknown."]
  ]) {
    const {source, url} = directory.get(host);
    associate([host], name, note, source, url);
  }

  // Paths are checked transiently against fixed rules. No captures, query
  // values, filenames, browser IDs or URLs enter the exported evidence.
  const endpoints = new Map();
  const loaders = ["script"];
  function register(code, hosts, types, path, name, area, note, possible, source, url, methods = ["GET"]) {
    const reference = directory.get(hosts[0]);
    endpoints.set(code, {
      hosts, types, path, name, area, note, possible, methods,
      source: source || reference.source, url: url || reference.url
    });
  }

  register("ga4-collect", ["analytics.google.com", "google-analytics.com", "www.google-analytics.com",
    "region1.google-analytics.com"], ["xmlhttprequest", "image", "ping", "beacon", "other"], "/g/collect",
    "Google Analytics 4", "Measurement",
    "This collection route is used to measure visits and events. The specific event is unknown.",
    "A site may include an event name, page details or a browser identifier.",
    "Google Analytics troubleshooting", "https://developers.google.com/analytics/devguides/collection/ga4/troubleshoot",
    ["GET", "POST"]);
  register("plausible-event", ["plausible.io"], ["xmlhttprequest", "ping", "beacon"], "/api/event",
    "Plausible Analytics", "Measurement",
    "This route accepts page views and custom events. A response alone cannot tell us if the event counted.",
    "A report can include a page address, event name and site details.", undefined, undefined, ["POST"]);
  register("cloudflare-beacon", ["static.cloudflareinsights.com"], loaders, "/beacon.min.js",
    "Cloudflare Web Analytics", "Tag loading",
    "This loads a script for measuring visits and page performance. It may never run.",
    "The script request can identify the site. Performance reports would be separate requests.");
  register("gtm-loader", ["www.googletagmanager.com"], loaders, "/gtm.js",
    "Google Tag Manager", "Tag loading",
    "This script loads a container that can run other tags. Loading it does not tell us which tags ran.",
    "The request can specify a site’s container ID.");
  register("google-tag", ["www.googletagmanager.com"], loaders, "/gtag/js",
    "Google tag", "Tag loading",
    "This script loads Google’s measurement library. Analytics and advertising can both use it.",
    "The request can specify a site’s tag ID. Event reports use separate requests.",
    "Google tag setup", "https://developers.google.com/tag-platform/tag-manager/gateway/setup-guide?setup=manual");
  register("reddit-pixel", ["www.redditstatic.com"], loaders, "/ads/pixel.js",
    "Reddit Pixel", "Advertising",
    "This script can measure actions after an ad. Loading it does not establish that an action was reported.",
    "A pixel ID can identify an advertiser. Later event requests may contain details of site activity.");
  register("liveramp-pixel", ["id.rlcdn.com"], ["image"], /^\/[A-Za-z0-9_-]{1,64}\.gif$/,
    "LiveRamp identity pixel", "Identity matching",
    "The image path matches LiveRamp’s identity service format. The service can redirect to a partner. A match to a person remains unconfirmed.",
    "The service can use an eligible browser cookie, a site tag ID and partner-supplied information.");
  register("recaptcha", ["www.google.com", "www.recaptcha.net"], loaders, "/recaptcha/api.js",
    "Google reCAPTCHA", "Bot checks",
    "Sites load this script to help distinguish visitors from automated traffic. The result of any check is unknown.",
    "A site key or language preference can be included in the script request.",
    "Google reCAPTCHA setup", recaptcha);
  register("google-signin", ["accounts.google.com"], loaders, "/gsi/client",
    "Sign in with Google", "Sign-in tools",
    "This loads Google’s sign-in library. It can display an account prompt before anyone chooses to sign in.",
    "Loading the library can expose network and browser details. It does not establish an account exchange.");
  register("apple-signin", ["appleid.cdn-apple.com"], loaders,
    /^\/appleauth\/static\/jsapi\/appleid\/1\/[a-z]{2}_[A-Z]{2}\/appleid\.auth\.js$/,
    "Sign in with Apple", "Sign-in tools",
    "This loads Apple’s sign-in library. It does not establish that anyone signed in.",
    "The library request can indicate a language or region.");

  // Keep the service pattern and the provider's published example together.
  // A different path or verb can identify the host but cannot claim the route.
  const reports = ["xmlhttprequest", "ping", "beacon"];
  function service({ code, hosts, path, provider, association, source, url, name, area, note, possible,
    types = loaders, methods = ["GET"] }) {
    associate(hosts, provider, association, source, url);
    register(code, hosts, types, path, name, area, note, possible, source, url, methods);
  }

  service({
    code: "cloudflare-rum", hosts: ["cloudflareinsights.com"], path: "/cdn-cgi/rum",
    methods: ["POST"], types: reports, provider: "Cloudflare",
    association: "Cloudflare documents this destination for performance reports from sites using its analytics script.",
    source: "Cloudflare Web Analytics FAQ", url: "https://developers.cloudflare.com/web-analytics/faq/",
    name: "Cloudflare performance report", area: "Measurement",
    note: "This route accepts page performance measurements. The browser cannot tell which metrics were included.",
    possible: "Reports can describe load times, page layout changes and responsiveness."
  });
  service({
    code: "amplitude-event", hosts: ["api2.amplitude.com", "api.eu.amplitude.com"], path: "/2/httpapi",
    methods: ["POST"], types: reports, provider: "Amplitude",
    association: "Amplitude lists these event collection hosts. A hostname alone cannot establish where data was stored.",
    source: "Amplitude HTTP V2 API", url: "https://www.amplitude.com/docs/apis/analytics/http-v2",
    name: "Amplitude events", area: "Measurement",
    note: "This route accepts analytics events. A request may contain several events or be rejected.",
    possible: "An event can describe an action and include a user or device identifier."
  });
  service({
    code: "microsoft-uet", hosts: ["bat.bing.com"], path: "/bat.js", provider: "Microsoft",
    association: "Microsoft documents this host for advertising tags. The advertiser is unknown.",
    source: "Microsoft Universal Event Tracking", url: "https://help.ads.microsoft.com/apex/index/3/en/56686",
    name: "Microsoft advertising tag", area: "Advertising",
    note: "This script can measure actions following an ad. A script request cannot show whether an action was reported.",
    possible: "Loading a tag can expose network details. Event reports require separate requests."
  });
  service({
    code: "linkedin-insight", hosts: ["snap.licdn.com"], path: "/li.lms-analytics/insight.min.js",
    provider: "LinkedIn", association: "LinkedIn distributes the Insight Tag for sites that use its advertising tools.",
    source: "LinkedIn Insight Tag setup (PDF, p. 13)",
    url: "https://business.linkedin.com/content/dam/lem/business/en/advertise/ads/targeting/linkedIn-matched-audiences-final.pdf#page=13",
    name: "LinkedIn Insight Tag", area: "Advertising",
    note: "This script can measure visits and conversions. Loading it does not establish a match to a LinkedIn member.",
    possible: "Network details may be visible when an external script is requested. Visit reports are separate."
  });
  service({
    code: "sentry-loader", hosts: ["js.sentry-cdn.com"], path: /^\/[a-f0-9]{32}\.min\.js$/,
    provider: "Sentry", association: "Sentry provides a script for each configured project. The project owner is unknown.",
    source: "Sentry client key and loader example", url: "https://docs.sentry.io/api/projects/list-a-projects-client-keys/",
    name: "Sentry monitoring script", area: "Diagnostics",
    note: "This pattern matches Sentry’s script loader. It does not show that an error occurred or a report was sent.",
    possible: "The file name can identify a project. The extension discards the file name."
  });
  service({
    code: "paypal-sdk", hosts: ["www.paypal.com"], path: "/sdk/js", provider: "PayPal",
    association: "PayPal supplies checkout tools to merchants. This match does not identify a merchant or customer.",
    source: "PayPal JavaScript SDK configuration", url: "https://developer.paypal.com/sdk/js/configuration/",
    name: "PayPal checkout script", area: "Payments",
    note: "A page can request this script to display payment controls before a customer decides to buy.",
    possible: "The address can specify a merchant app and currency. A script request does not establish a payment."
  });
  service({
    code: "google-fonts-css2", hosts: ["fonts.googleapis.com"], path: "/css2", types: ["stylesheet"],
    provider: "Google", association: "Google supplies font stylesheets here. Individual typefaces can have other creators.",
    source: "Google Fonts CSS API", url: "https://developers.google.com/fonts/docs/css2",
    name: "Google Fonts stylesheet", area: "Page resources",
    note: "This route supplies instructions for displaying fonts. The font files can require further requests.",
    possible: "The address can specify a typeface and particular characters to display."
  });
  service({
    code: "youtube-player", hosts: ["www.youtube.com"], path: "/iframe_api", provider: "Google",
    association: "Google documents the YouTube player on this host. The video publisher is unknown.",
    source: "YouTube player API", url: "https://developers.google.com/youtube/iframe_api_reference",
    name: "YouTube player script", area: "Media",
    note: "This script allows a page to control an embedded video. A request alone cannot establish playback.",
    possible: "A script request may expose network details even before you press play."
  });
  service({
    code: "vimeo-player", hosts: ["player.vimeo.com"], path: "/api/player.js", provider: "Vimeo",
    association: "Vimeo supplies the player. The publisher of an embedded video can be a different organisation.",
    source: "Vimeo Player SDK", url: "https://developer.vimeo.com/player/sdk/basics",
    name: "Vimeo player script", area: "Media",
    note: "This script can control a video player. The request does not indicate which video, if any, played.",
    possible: "Network details can accompany a script request before a video starts."
  });
  service({
    code: "cloudflare-turnstile", hosts: ["challenges.cloudflare.com"], path: "/turnstile/v0/api.js",
    provider: "Cloudflare", association: "Cloudflare supplies the challenge widget. The site chooses when to use it.",
    source: "Cloudflare Turnstile setup", url: "https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/",
    name: "Cloudflare Turnstile", area: "Bot checks",
    note: "This script helps a site check for bots. Requesting it does not tell us whether a check ran or passed.",
    possible: "The request can include widget options. A later check may involve additional browser signals."
  });

  function applicable(rule, host, request) {
    return rule && rule.hosts.includes(host) && rule.types.includes(request.type) &&
      rule.methods.includes(request.method);
  }

  // Only a compatible captured route supports advice about a specific feature.
  // A host can serve unrelated features, even under the same provider.
  const featureChecks = new Map([
    ["Identity matching", "A reused identifier could link visits. Check each redirect for a change of destination."],
    ["Measurement", "A service may measure visits or actions. Compare requests before and after changing a privacy setting."],
    ["Advertising", "An ad tag could associate actions with a visit. Look for a separate event request after the script."],
    ["Tag loading", "Tags can load more scripts. Look for later requests, keeping in mind that timing alone cannot link them."],
    ["Sign-in tools", "Blocking this script could hide sign-in options. Check whether the prompt appeared before you chose to sign in."],
    ["Payments", "Blocking this script could interrupt checkout. Check whether it appeared before you chose a payment method."],
    ["Bot checks", "Blocking the challenge script could prevent a form from working. Avoid resubmitting the form to test."],
    ["Media", "Check whether the player was requested before you pressed play. Blocking it could disable video controls."],
    ["Diagnostics", "Look for a later error report. The script request alone cannot establish that an error was reported."],
    ["Page resources", "Check for later font requests. Blocking the stylesheet could change how text appears."]
  ]);

  function reviewGuidance(event) {
    if (event.type === "main_frame") return "Check the navigation and any redirect steps before judging the final destination.";
    const rule = endpoints.get(event.endpoint);
    if (applicable(rule, event.host, event) && featureChecks.has(rule.area)) return featureChecks.get(rule.area);
    if (event.type === "beacon" || event.type === "ping") {
      return "Compare when background reports appear with and without a harmless action. Timing alone cannot establish a cause.";
    }
    if (["POST", "PUT", "PATCH", "DELETE"].includes(event.method)) {
      return "This method can change site data. Compare saved activity without submitting a form again.";
    }
    if (event.type === "script") return "Check for later requests. Blocking a script can also disable a page feature.";
    if (event.type === "image" || event.type === "imageset") {
      return "A visible image and a tracking pixel can look alike here. Check whether the request repeats on other pages.";
    }
    return "Compare saved visits for this hostname. Repetition alone cannot establish tracking.";
  }

  // Short explanations for the investigation. Derive these afresh from the
  // local references. Match type describes the source, never the level of risk.
  const routeUses = new Map([
    ["Identity matching", ["Identity matching", "This pattern can link visits across devices. A match to a person is unknown."]],
    ["Measurement", ["Audience measurement", "This route accepts measurements of visits or events. The details are unknown."]],
    ["cloudflare-rum", ["Performance measurement", "This route accepts page performance reports. The metrics are unknown.",
      "Compare the timing of these reports with page loads."]],
    ["Advertising", ["Advertising", "The requested script can help measure ads. It may never run."]],
    ["Tag loading", ["Tag loading", "The requested code can load or run measurement tools. Execution is unknown."]],
    ["Sign-in tools", ["Sign-in tools", "The page requested a sign-in library. A login is unconfirmed."]],
    ["Payments", ["Checkout tools", "The requested script can display payment options before a purchase."]],
    ["Bot checks", ["Bot checks", "This script can check for automated visits. The result is unknown."]],
    ["Media", ["Video player", "The requested script controls a player. Playback is unconfirmed."]],
    ["Diagnostics", ["Error reporting", "The requested tool can report errors. An error report is unconfirmed."]],
    ["Page resources", ["Page display", "This stylesheet tells the page how to display fonts."]]
  ]);

  // Service names from the exact-host associate() references above. Do not
  // turn a provider's other hosts or a suffix rule into a product match.
  const hostServices = new Map([
    ["js.stripe.com", "Stripe pricing tables"], ["cdn.segment.com", "Segment analytics"],
    ["connect.facebook.net", "Facebook JavaScript tools"],
    ["px.ads.linkedin.com", "LinkedIn Insight Tag"], ["px4.ads.linkedin.com", "LinkedIn Insight Tag"],
    ["dc.ads.linkedin.com", "LinkedIn Insight Tag"]
  ]);
  function outcomeLimit(event) {
    if (event.outcome === "redirected") return event.fromCache === true ?
      "The browser reported a cached redirect." : "The browser saw a redirect.";
    if (event.outcome === "cancelled") return event.action === "block" ?
      "A block decision and cancellation were recorded. Delivery is unknown." :
      "The request was cancelled. Some data may have left.";
    if (event.outcome === "failed") return "The request failed. Some data may have left.";
    if (event.outcome === "cached" || event.fromCache === true) return "A cached response may involve no new transfer.";
    if (event.outcome !== "completed") return "The outcome is still unconfirmed.";
    if (Number.isInteger(event.status) && event.status >= 400) return "An HTTP error can still follow a transfer.";
    return "Completion cannot confirm what anyone received.";
  }

  function requestCategory(event) {
    if (event.type === "main_frame") return "Page visit";
    if (["ping", "beacon"].includes(event.type)) return "Background report";
    if (["POST", "PUT", "PATCH", "DELETE"].includes(event.method)) return event.method + " request";
    if (["image", "imageset"].includes(event.type)) return "Image request";
    if (event.type === "script") return "Script request";
    if (["stylesheet", "font"].includes(event.type)) return "Page display";
    if (event.type === "media") return "Media request";
    if (event.type === "sub_frame") return "Embedded page";
    return "Web request";
  }

  function assess(event, site) {
    if (event?.kind === "canvas" && ["toDataURL", "toBlob", "getImageData"].includes(event.api)) {
      return {company:null, service:null, category:"Canvas read", basis:"Page report",
        explanation:"A page reported reading a drawing. Pages can imitate these reports.",
        next:"Inspect nearby requests. Timing alone cannot show that the drawing was sent."};
    }
    if (event?.kind !== "request") return {company:null, service:null, category:"Unknown activity",
      basis:"Page report", explanation:"This record has no recognised evidence.", next:"Check the original activity."};

    const host = Policy.canonicalHost(event.host);
    const match = destinationContext(host, site);
    const rule = endpoints.get(event.endpoint);
    const route = applicable(rule, host, event) && (routeUses.get(event.endpoint) || routeUses.get(rule.area));
    const listed = Policy.classify(host);
    const info = directory.get(host);
    const category = requestCategory(event);
    const present = (basis, service, role, detail) => ({
      company:match.company, service, category:role, basis,
      explanation:detail + " " + outcomeLimit(event),
      next:event.outcome === "redirected" ? "Follow the redirect and check the next destination separately." :
        route?.[2] || reviewGuidance({host, method:event.method, type:event.type, endpoint:event.endpoint})
    });
    if (route) return present("Route match", rule.name, route[0], route[1]);
    if (match.company || info) {
      const clarity = match.company === "Microsoft" && listed?.category === "Analytics";
      const service = hostServices.get(host) || (clarity ? "Microsoft Clarity" : info?.name);
      const shared = match.relation === "different" && match.company && company(site)?.name === match.company;
      const detail = shared ? "Both hosts match the same provider. The operation is unknown." :
        match.company ? "The hostname has a provider reference. The operation is unknown." :
        "A service reference matches the hostname. The operator is unknown.";
      return present("Known hostname", service === match.company ? null : service || null, category, detail);
    }
    if (listed) return present("Domain rule", null, category,
      "A broader " + listed.category.toLowerCase() + " rule matches. The operator is unknown.");
    const detail = category === "Image request" ? "A picture and a tracking pixel can look alike here." :
      match.relation === "same" ? "The page uses the same hostname. Its purpose is unknown." :
      "The request alone cannot identify the provider or its purpose.";
    return present("Request only", null, category, detail);
  }

  function matchEndpoint(request, host) {
    for (const [code, rule] of endpoints) {
      if (!applicable(rule, host, request)) continue;
      let parsed;
      try { parsed = new URL(request.url); }
      catch { return; }
      if (parsed.port || parsed.protocol !== "https:" || Policy.canonicalHost(parsed.hostname) !== host) return;
      if (typeof rule.path === "string" ? parsed.pathname === rule.path : rule.path.test(parsed.pathname)) return code;
    }
  }

  function priorStep(page, request) {
    if (!page || !request.requestId) return;
    return page.events.findLast(e => e._request === request.requestId);
  }

  function followsRedirect(prior, request) {
    return prior?.outcome === "redirected" && prior.chain && prior.hop &&
      (prior.type === "main_frame") === (request.type === "main_frame");
  }

  // A fresh top-level navigation must not carry a previous page's history.
  // Preserve only already observed main-frame redirects from this same request.
  function navigation(next, previous, request) {
    const prior = priorStep(previous, request);
    if (request.type !== "main_frame" || !followsRedirect(prior, request)) return;
    next.events = previous.events.filter(e => e.type === "main_frame" && e.chain === prior.chain &&
      e.outcome === "redirected").map(e => ({ ...e }));
    next.next = previous.next;
    if (next.events[0].hop > 1 || previous.partial) next.partial = true;
  }

  function capture(page, request, host, browser) {
    const prior = priorStep(page, request);
    const fields = followsRedirect(prior, request) ?
      { chain: prior.chain, hop: prior.hop + 1 } : { chain: page.next, hop: 1 };
    // The browser can reuse an ID on a retry. A late callback must never
    // fall back to a superseded row after the latest one finishes.
    if (prior) {
      delete prior._request;
      delete prior._pending;
    }
    // Keep just enough context in the pending row to reject a stale callback
    // after a same-host redirect. Neither field enters a snapshot.
    fields._pending = {};
    if (Number.isInteger(request.frameId)) fields._pending.frameId = request.frameId;
    if (Number.isFinite(request.timeStamp)) fields._pending.start = request.timeStamp;
    if (request.type === "main_frame") return fields;
    const sources = browser === "Chrome" ? ["initiator"] : ["originUrl", "documentUrl"];
    for (const key of sources) {
      const origin = Policy.host(request[key]);
      if (origin && origin.length <= 255) {
        fields.initiator = origin;
        fields.initiatorSource = key;
        break;
      }
    }
    const endpoint = matchEndpoint(request, host);
    if (endpoint) fields.endpoint = endpoint;
    return fields;
  }

  // The caller scopes the lookup to one tab. Reject contradictions when the
  // API supplies context, without depending on optional fields or preserving
  // custom method tokens. Older pending rows have only the ID and hostname.
  function matchesStep(event, details) {
    if (event?.kind !== "request" || details.incognito || !details.requestId ||
        event._request !== details.requestId || event.host !== Policy.host(details.url)) return false;
    const pending = event._pending;
    if (pending?.frameId !== undefined && Number.isInteger(details.frameId) && pending.frameId !== details.frameId) return false;
    if (pending?.start !== undefined && Number.isFinite(details.timeStamp) && details.timeStamp < pending.start) return false;
    if (details.type && details.type !== event.type) return false;
    if (details.method && event.method !== "OTHER" && details.method !== event.method) return false;
    return true;
  }

  // Informational browser events are independent of the eventual outcome.
  function recordStage(event, details, phase) {
    if (!event?._pending || !matchesStep(event, details)) return false;
    if (phase === "send" && !event.sendStage && !event.responseStage) {
      event.sendStage = true;
      return true;
    }
    if (phase === "response" && !event.responseStage) {
      event.responseStage = true;
      if (typeof details.fromCache === "boolean") event.fromCache = details.fromCache;
      return true;
    }
    return false;
  }

  function finish(event, details, phase) {
    delete event._pending;
    if (event.outcome !== "redirected") delete event._request;
    if (Number.isInteger(details.statusCode) && details.statusCode > 0) event.status = details.statusCode;
    if ((phase === "redirect" || phase === "complete") && typeof details.fromCache === "boolean") {
      event.fromCache = details.fromCache;
    }
  }

  function identify(host) {
    if (!Policy.canonicalHost(host)) return {
      name: "Unresolved hostname", area: "Unresolved",
      note: "The browser reported an unsupported hostname. This row has no company or endpoint match."
    };
    const match = directory.get(host);
    if (match) return match;
    const service = Policy.classify(host);
    const operator = company(host);
    if (operator) return {
      name: operator.name, area: service?.category || "Unresolved", source: operator.source, url: operator.url,
      note: "The host matches a documented provider. The available evidence does not identify the operation."
    };
    if (service) return {
      name: service.owner, area: service.category, source: "Project service directory",
      url: "https://github.com/DJW1080/Transparency-Engine/blob/main/docs/trackers.md",
      note: "The service directory recognises this domain. A match cannot establish the purpose or contents of an individual request."
    };
    return {
      name: "Unidentified service", area: "Unresolved",
      note: "No reviewed service match. The browser recorded the destination and request type. Privacy implications remain unknown."
    };
  }

  // Interpret just the visible rows. A filtered-out response must never turn
  // a redirect or a cancelled attempt into a claim about a completed request.
  function explain(group, events) {
    if (group.host === "analytics.google.com" &&
        events.some(e => e.type === "image" && e.outcome === "completed" && e.status === 204)) {
      return "The browser asked for an image and received no content. That fits a measurement pixel. The pilot’s google-analytics.com rule misses this domain. The exact event remains unknown.";
    }
    return group.note;
  }

  const outcomes = new Map([
    ["completed", "Completed"], ["redirected", "Redirected"], ["cached", "Cached"],
    ["cancelled", "Cancelled"], ["failed", "Failed"], ["unconfirmed", "Unconfirmed"]
  ]);
  const count = (events, field) => {
    const counts = new Map();
    for (const event of events) counts.set(event[field], (counts.get(event[field]) || 0) + 1);
    return counts;
  };

  function possible(event, area) {
    if (area === "Identity matching") return "An eligible browser cookie may be used to link visits across devices.";
    if (["Measurement", "Analytics", "Advertising"].includes(area)) {
      return "A site can include event details and identifiers in an address or message.";
    }
    if (event.type === "beacon" || event.type === "ping") {
      return "A background report can include interactions, link clicks or diagnostic details.";
    }
    if (["POST", "PUT", "PATCH"].includes(event.method)) {
      return "A request body can contain form fields, site activity or other data.";
    }
    if (event.type === "image" || event.type === "imageset") {
      return "An image address can include identifiers. An image request alone does not indicate an upload.";
    }
    if (event.type === "script") return "The request may include site or library identifiers. Loading code does not prove it ran.";
    return "A site may include identifiers in the request address. Browser settings affect whether cookies accompany it.";
  }

  function describe(event) {
    const rule = endpoints.get(event.endpoint);
    if (applicable(rule, event.host, event)) {
      const { name, area, source, url, note, possible } = rule;
      return { name, area, source, url, note, possible, basis: "Endpoint match" };
    }
    const info = identify(event.host);
    const unknown = info.name === "Unidentified service";
    let note = explain({ ...info, host: event.host }, [event]);
    if (unknown) {
      const reason = new Map([
        ["image", "The page requested an image. A picture and a tracking pixel can look alike here."],
        ["imageset", "The browser selected an image for the display. The picture and its use are unknown."],
        ["script", "The page requested code that can add features or measure activity."],
        ["main_frame", "This is a top-level page navigation."],
        ["sub_frame", "The page requested an embedded document, such as a widget or sign-in frame."],
        ["xmlhttprequest", "A page or frame requested data in the background using fetch or XMLHttpRequest."],
        ["beacon", "A page attempted a background report. Its purpose is unknown."],
        ["ping", "This may be a link notification or background report."],
        ["stylesheet", "The page requested styling instructions."],
        ["font", "The page requested a font to display text."],
        ["media", "The page requested a media resource, such as audio or video."]
      ]).get(event.type);
      if (reason) note = reason + " No reviewed provider match.";
    }
    return { ...info, note, basis: unknown || info.name === "Unresolved hostname" ? "Request type only" : "Known host",
      possible: possible(event, info.area) };
  }

  function context(event) {
    if (event.type === "main_frame") return "Top-level navigation";
    const host = observedHost(event.initiator);
    if (!host) return "Initiator unavailable";
    return event.initiatorSource === "documentUrl" ? "Document · " + host :
      "Initiator · " + host;
  }

  function outcome(event) {
    const parts = [outcomes.get(event.outcome) || "Unconfirmed"];
    if (event.outcome === "redirected" && event.fromCache === true) parts.push("cached");
    if (Number.isInteger(event.status) && event.status > 0) parts.push("HTTP " + event.status);
    return parts.join(" · ");
  }

  // The browser clock refers to the start of the request. The background
  // may have been busy, so its append time is only an upper bound.
  function requestStart({timeStamp}) {
    if (!Number.isFinite(timeStamp) || timeStamp < 1 || Math.floor(timeStamp) > Date.now()) return null;
    return new Date(Math.floor(timeStamp)).toISOString();
  }

  function validChain(steps) {
    const main = steps[0]?.type === "main_frame";
    return steps.length > 0 && steps.every((step, i) => {
      const prev = steps[i - 1];
      return Number.isSafeInteger(step.id) && step.id > 0 &&
        Number.isSafeInteger(step.hop) && step.hop > 0 &&
        (step.type === "main_frame") === main &&
        (!prev || (prev.id < step.id && prev.hop < step.hop && prev.outcome === "redirected"));
    });
  }

  function chain(event, events) {
    if (!Number.isSafeInteger(event.chain) || event.chain < 1 || !event.hop) return "";
    const steps = events.filter(e => e.kind === "request" && e.chain === event.chain);
    if (!validChain(steps) || !steps.some(e => e.id === event.id && e.hop === event.hop)) return "";
    if (steps.length === 1 && event.hop === 1 && event.outcome !== "redirected") return "";
    const path = [];
    let expected = 1;
    for (const step of steps) {
      if (expected !== step.hop) path.push("Missing steps");
      path.push(step.host);
      expected = step.hop + 1;
    }
    if (steps.at(-1)?.outcome === "redirected") path.push("Next step unknown");
    return path.join(" → ");
  }

  // Send a receipt only to the background. The matching extension tab
  // redeems a random one-use ticket. No preview enters browser storage.
  function preview(name, message) {
    const { runtime } = globalThis.browser ?? chrome;
    return new Promise((resolve, reject) => {
      const port = runtime.connect({name});
      const timeout = setTimeout(() => finish(null), 15000);
      function finish(result) {
        clearTimeout(timeout);
        port.disconnect();
        if (result) resolve(result);
        else reject(new Error("This preview is unavailable. Open it again from the shield."));
      }
      port.onMessage.addListener(finish);
      port.onDisconnect.addListener(() => {
        void runtime.lastError;
        finish(null);
      });
      port.postMessage(message);
    });
  }

  function open(record, live = false, view = "inspector") {
    return preview("open-preview", {record, live, view});
  }

  function takePreview() {
    return preview("take-preview", location.hash.slice(1));
  }

  // Missing legacy flags are unknown. Preserve explicit coverage gaps across
  // every viewer, including when website access has since been restored.
  function coverage(snapshot) {
    const warnings = [];
    if (snapshot.partial || snapshot.fullHostAccess === false || snapshot.access === false) {
      warnings.push("Partial coverage.");
    }
    if (snapshot.instrumented === false) warnings.push("Page signals unavailable.");
    if (snapshot.interactions?.length &&
        snapshot.events?.some(e => e?.kind === "request" && e.type !== "main_frame" && e.startedAt === null)) {
      warnings.push("Some requests have no reliable start time and cannot be linked to actions.");
    }
    if (snapshot.dropped) warnings.push("Older entries omitted · " + snapshot.dropped + ".");
    if ((snapshot.site && !Policy.canonicalHost(snapshot.site)) ||
        snapshot.events?.some(e => e?.kind === "request" && !Policy.canonicalHost(e.host))) {
      warnings.push("Some hostnames are unsupported. Their identities remain unresolved.");
    }
    return warnings;
  }

  // Keep unsupported, browser-observable hostnames as separate evidence.
  // Reject URLs, credentials and paths masquerading as an imported hostname.
  function observedHost(value) {
    const name = Policy.canonicalHost(value);
    if (name) return name;
    if (typeof value !== "string" || !value || !/^[\x21-\x7e]+$/.test(value)) return "";
    const raw = value.toLowerCase();
    return Policy.host("https://" + raw) === raw ? raw : "";
  }

  // A valid signature does not guarantee that an imported file follows the schema.
  function summarise(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.events) || snapshot.events.length > 200 ||
        !observedHost(snapshot.site)) {
      throw new Error("Unsupported snapshot.");
    }
    const hosts = new Map();
    const requests = [];
    let signals = 0;
    for (const [i, event] of snapshot.events.entries()) {
      if (event?.kind === "canvas") {
        signals++;
        continue;
      }
      const host = observedHost(event?.host);
      if (event?.kind !== "request" || !outcomes.has(event.outcome) || !host ||
          (event.initiator !== undefined && (event.initiator?.length > 255 || !observedHost(event.initiator))) ||
          ![event.method, event.type, event.time].every(s => typeof s === "string" && s.length <= 64)) {
        throw new Error("Unsupported request entry.");
      }
      if (!hosts.has(host)) {
        hosts.set(host, { host, ...identify(host), events: [], listed: Boolean(Policy.classify(host)) });
      }
      const entry = { ...event, host, row: i + 1 };
      hosts.get(host).events.push(entry);
      requests.push(entry);
    }
    const posts = requests.filter(e => e.outcome === "completed" && e.method === "POST");
    const redirects = requests.filter(e => e.outcome === "redirected");
    const order = ["Identity matching", "Measurement", "Advertising", "Analytics", "Reporting",
      "Unresolved", "Tag loading", "Sign-in tools", "Site activity", "Page resources"];
    const rank = group => order.indexOf(group.area);
    return {
      requests, signals, counts: count(requests, "outcome"),
      groups: [...hosts.values()].sort((a, b) => rank(a) - rank(b) || a.host.localeCompare(b.host)),
      posts: posts.length, postHosts: count(posts, "host").size,
      noStatus: redirects.filter(e => !(e.status > 0)).length
    };
  }
  globalThis.RequestInspector = Object.freeze({
    version: 1, navigation, capture, matchesStep, recordStage, finish, summarise, coverage, outcomes, count, explain,
    describe, company, destinationContext, reviewGuidance, assess, context, outcome, requestStart, validChain, chain, open, takePreview
  });
})();
