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

  function host(url) {
    if (typeof url !== "string") return "";
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      // URL normalises IDNs, IPs and case. Discard credentials, port and all paths.
      return parsed.hostname.replace(/\.$/, "");
    } catch {
      return "";
    }
  }

  function classify(hostname) {
    if (typeof hostname !== "string") return null;
    const name = hostname.toLowerCase().replace(/\.$/, "");
    if (!/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/.test(name)) return null;
    for (const [suffix, owner, category] of directory) {
      if (name === suffix || name.endsWith("." + suffix)) return { owner, category };
    }
    return null;
  }

  // The caller resolves rules for this exact site and destination, and consumes
  // the matching one-use grant. Firefox supplies thirdParty, including for frames.
  function decide({ host, thirdParty, mode, rule, once }) {
    if (once === true) return { action: "allow", reason: "once" };
    if (rule === "allow" || rule === "block") return { action: rule, reason: "site" };
    if (thirdParty === true) {
      if (mode === "strict") return { action: "block", reason: "strict" };
      if (mode === "standard" && classify(host)) return { action: "block", reason: "tracker" };
    }
    return { action: "allow", reason: "default" };
  }

  globalThis.Policy = Object.freeze({ host, classify, decide });
})();
