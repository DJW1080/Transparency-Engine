// Local capture and interpretation for v1 snapshots. This is separate from the
// blocking policy. Only public service names and references belong here.
(() => {
  "use strict";
  const googleTags = "https://developers.google.com/tag-platform/security/guides/csp";
  const redditPixel = "https://business.reddithelp.com/articles/Knowledge/reddit-pixel";
  const redditAssets = "https://developers.reddit.com/apps/sublounge";
  const redditImages = "https://developers.reddit.com/apps/cm-devvit";
  const recaptcha = "https://developers.google.com/recaptcha/docs/faq";
  const directory = new Map();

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

  function applicable(rule, host, request) {
    return rule && rule.hosts.includes(host) && rule.types.includes(request.type) &&
      rule.methods.includes(request.method);
  }

  function matchEndpoint(request, host) {
    for (const [code, rule] of endpoints) {
      if (!applicable(rule, host, request)) continue;
      const parsed = new URL(request.url);
      if (parsed.port || parsed.protocol !== "https:") return;
      if (typeof rule.path === "string" ? parsed.pathname === rule.path : rule.path.test(parsed.pathname)) return code;
    }
  }

  function priorStep(page, request) {
    if (!page || !request.requestId) return;
    return page.events.findLast(e => e._request === request.requestId && e.outcome === "redirected" &&
      (e.type === "main_frame") === (request.type === "main_frame") && e.chain && e.hop);
  }

  // A fresh top-level navigation must not carry a previous page's history.
  // Preserve only already observed main-frame redirects from this same request.
  function navigation(next, previous, request) {
    const prior = priorStep(previous, request);
    if (!prior || request.type !== "main_frame") return;
    next.events = previous.events.filter(e => e.type === "main_frame" && e.chain === prior.chain &&
      e.outcome === "redirected").map(e => ({ ...e }));
    next.next = previous.next;
    if (next.events[0].hop > 1 || previous.partial) next.partial = true;
  }

  function capture(page, request, host, browser) {
    const prior = priorStep(page, request);
    const fields = prior ? { chain: prior.chain, hop: prior.hop + 1 } : { chain: page.next, hop: 1 };
    if (prior) delete prior._request;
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

  function finish(event, details, phase) {
    if (event.outcome !== "redirected") delete event._request;
    if (Number.isInteger(details.statusCode) && details.statusCode > 0) event.status = details.statusCode;
    if ((phase === "redirect" || phase === "complete") && typeof details.fromCache === "boolean") {
      event.fromCache = details.fromCache;
    }
  }

  function identify(host) {
    const match = directory.get(host);
    if (match) return match;
    const service = Policy.classify(host);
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
    return { ...info, note, basis: unknown ? "Request type only" : "Known host", possible: possible(event, info.area) };
  }

  function context(event) {
    if (event.type === "main_frame") return "Top-level navigation";
    if (!event.initiator) return "Initiator unavailable";
    return event.initiatorSource === "documentUrl" ? "Document · " + event.initiator :
      "Initiator · " + event.initiator;
  }

  function outcome(event) {
    const parts = [outcomes.get(event.outcome) || "Unconfirmed"];
    if (event.outcome === "redirected" && event.fromCache === true) parts.push("cached");
    if (Number.isInteger(event.status) && event.status > 0) parts.push("HTTP " + event.status);
    return parts.join(" · ");
  }

  function chain(event, events) {
    if (!Number.isSafeInteger(event.chain) || event.chain < 1 || !event.hop) return "";
    const steps = events.filter(e => e.kind === "request" && e.chain === event.chain);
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

  // The URL contains only a random one-use key. The inspector removes the
  // temporary copy immediately and verifies the signature before rendering.
  async function open(record, live = false) {
    const api = globalThis.browser ?? globalThis.chrome;
    const id = (live ? "live-" : "") + crypto.randomUUID();
    const key = "inspect:" + id;
    await api.storage.session.set({ [key]: record });
    try {
      await api.tabs.create({ url: api.runtime.getURL("inspector.html#" + id) });
    } catch (error) {
      await api.storage.session.remove(key);
      throw error;
    }
  }

  // A valid signature does not guarantee that an imported file follows the schema.
  function summarise(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.events) || snapshot.events.length > 200 ||
        typeof snapshot.site !== "string" || !snapshot.site || snapshot.site.length > 255) {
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
      if (event?.kind !== "request" || !outcomes.has(event.outcome) ||
          typeof event.host !== "string" || event.host.length > 255 ||
          !/^(?:[a-z0-9_.-]+|\[[a-f0-9:]+\])$/i.test(event.host) ||
          ![event.method, event.type, event.time].every(s => typeof s === "string" && s.length <= 64)) {
        throw new Error("Unsupported request entry.");
      }
      const host = event.host.toLowerCase().replace(/\.$/, "");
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
    version: 1, navigation, capture, finish, summarise, outcomes, count, explain,
    describe, context, outcome, chain, open
  });
})();
