(() => {
  "use strict";

  // Service associations, not evidence of a particular transfer. See docs/trackers.md.
  const directory = [
    ["google-analytics.com", "Google", "Analytics"],
    ["googleadservices.com", "Google", "Advertising"],
    ["googlesyndication.com", "Google", "Advertising"],
    ["doubleclick.net", "Google", "Advertising"],
    ["clarity.ms", "Microsoft", "Analytics"],
    ["bat.bing.com", "Microsoft", "Advertising"],
    ["px.ads.linkedin.com", "LinkedIn", "Advertising"],
  ];

  // Hostnames in browser observations have already been converted to ASCII
  // by URL. Only a supported bare name may be used for an association. A
  // second pass on an unsupported name must never make it a valid match.
  function canonicalHost(value) {
    if (typeof value !== "string" || !value || value.length > 254) return "";
    if (/^\[[a-f0-9:]+\]$/i.test(value)) {
      try { return new URL("https://" + value).hostname; }
      catch { return ""; }
    }
    const name = value.replace(/\.$/, "");
    return name.length <= 253 && /^[a-z0-9_-]{1,63}(?:\.[a-z0-9_-]{1,63})*$/i.test(name) ? name.toLowerCase() : "";
  }

  function host(url) {
    if (typeof url !== "string") return "";
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      // URL normalises IDNs, IPs and case. Discard credentials, port and all paths.
      // Keep malformed browser destinations intact for the timeline and
      // Strict mode. In particular, do not strip dots from an empty label.
      return canonicalHost(parsed.hostname) || parsed.hostname;
    } catch {
      return "";
    }
  }

  function classify(hostname) {
    const name = canonicalHost(hostname);
    if (!name) return null;
    for (const [suffix, owner, category] of directory) {
      if (name === suffix || name.endsWith("." + suffix)) return { owner, category };
    }
    return null;
  }

  // Derive a tab block from a retained observation, never arbitrary popup
  // fields. OTHER can stand for multiple methods, so it is ineligible.
  const blockMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "CONNECT"]);
  function blockScope(site, event) {
    if (event?.kind !== "request" || event.type === "main_frame" || !blockMethods.has(event.method)) return null;
    return { site, host: event.host, type: event.type, method: event.method };
  }

  function matchesBlock(block, site, event, subdomains = false) {
    return block.host === event?.host && block.type === event.type && block.method === event.method &&
      (site === block.site || (subdomains && site.endsWith("." + block.site)));
  }

  // Keep just a cursor in the bounded page session. A late response to an
  // earlier request must never count as a new observation. A separate token
  // prevents a stale Undo from removing a later, identical rule.
  function startCheck(page, source) {
    if (!page.events.includes(source)) return;
    page.check = {source:source.id, from:page.next, token:crypto.randomUUID()};
  }

  function checkScope(page) {
    if (!page?.check) return null;
    const source = page.events.find(e => e.id === page.check.source);
    return blockScope(page.site, source);
  }

  // A second rule can leave the first active without its original Undo.
  // Require the popup to have disclosed that exact pending comparison.
  function confirmReplacement(page, msg) {
    if (!page.check?.undo && checkScope(page) && page.check.token !== msg.replaceCheck) {
      throw new Error("A tab check is active. Reopen the shield and review it before replacing it.");
    }
  }

  function guidedImage(page, target) {
    if (!page?.pageId || page.pageId !== target?.pageId || page.site !== target.site || checkScope(page)) return null;
    const event = page.events.find(e => e.id === target.eventId);
    return event?.kind === "request" && event.method === "GET" && event.type === "image" ? event : null;
  }

  function undoScope(page, msg) {
    const scope = checkScope(page);
    if (!scope || page.pageId !== msg.pageId || page.check.token !== msg.token || page.check.undo) {
      throw new Error("The check changed. Reopen the shield to review your tab blocks.");
    }
    return scope;
  }

  function endCheck(page, block) {
    const scope = checkScope(page);
    if (scope && !page.check.undo && matchesBlock(block, page.site, scope)) {
      page.check.undo = page.next;
    }
  }

  // The caller resolves rules for this exact site and destination, and consumes
  // the matching one-use grant. Firefox supplies thirdParty, including for frames.
  function decide({ host, thirdParty, mode, rule, once, tabBlock }) {
    if (tabBlock) return { action: "block", reason: "tab" };
    if (once === true) return { action: "allow", reason: "once" };
    if (rule === "allow" || rule === "block") return { action: rule, reason: "site" };
    if (thirdParty === true) {
      if (mode === "strict") return { action: "block", reason: "strict" };
      if (mode === "standard" && classify(host)) return { action: "block", reason: "tracker" };
    }
    return { action: "allow", reason: "default" };
  }

  globalThis.Policy = Object.freeze({ host, canonicalHost, classify, decide, blockScope, matchesBlock,
    startCheck, checkScope, confirmReplacement, guidedImage, undoScope, endCheck });
})();
