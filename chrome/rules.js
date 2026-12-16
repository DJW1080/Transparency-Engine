// Chrome enforces these rules independently of the service worker. Chrome's
// domain matching includes subdomains, so use a second, exact destination test.
(() => {
  "use strict";
  const STRICT_ID = 1;
  const thirdParty = {
    domainType: "thirdParty", regexFilter: "^https?://", excludedResourceTypes: ["main_frame"]
  };
  const types = new Set(["sub_frame", "stylesheet", "script", "image", "font", "object",
    "xmlhttprequest", "ping", "media", "csp_report", "other"]);
  const validHost = host => typeof host === "string" && host.length <= 253 &&
    host.split(".").every(label => /^[a-z0-9_][a-z0-9_-]{0,62}$/.test(label));

  function standard(domains) {
    if (!domains.length || !domains.every(validHost)) throw new Error("Invalid service directory.");
    return [{ id: 1, priority: 10, action: { type: "block" },
      condition: { ...thirdParty, requestDomains: domains } }];
  }

  function strict() {
    return { id: STRICT_ID, priority: 20, action: { type: "block" }, condition: { ...thirdParty } };
  }

  function eligible(site, event, mode) {
    return validHost(site) && event?.kind === "request" && event.method === "GET" &&
      types.has(event.type) && validHost(event.host) && site !== event.host &&
      (mode === "strict" || Boolean(Policy.classify(event.host)));
  }

  function allowance(id, tabId, site, event, mode) {
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(tabId) || tabId < 0 ||
        !eligible(site, event, mode)) throw new Error("Choose an eligible GET request on this page.");
    const { host, type } = event;
    return {
      id, priority: 30, action: { type: "allow" },
      condition: {
        tabIds: [tabId], topDomains: [site], requestDomains: [host], requestMethods: ["get"],
        resourceTypes: [type], domainType: "thirdParty",
        regexFilter: "^https?://" + host.replaceAll(".", "\\.") + "(:[0-9]+)?/"
      }
    };
  }

  function scope(rule) {
    const c = rule.condition;
    return { site: c.topDomains[0], host: c.requestDomains[0], type: c.resourceTypes[0] };
  }

  // Compare the installed rule with its intended shape, regardless of object key order.
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
        Array.isArray(a) !== Array.isArray(b)) return false;
    return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => same(a[k], b[k]));
  }

  globalThis.ChromeRules = Object.freeze({ standard, strict, eligible, allowance, scope, same });
})();
