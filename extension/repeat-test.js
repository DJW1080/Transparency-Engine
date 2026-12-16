// Only the open Trace view generates or holds the test values. No input
// from the page or the network is ever hashed.
(() => {
  "use strict";
  const generate = () => "te-" + crypto.randomUUID().replaceAll("-", "") + "@example.invalid";
  async function hash(address) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  }

  async function prepare() {
    let a = generate(), b = generate();
    while (b === a) b = generate();
    let [ha, hb] = await Promise.all([hash(a), hash(b)]);
    function address(pass) {
      return pass === 1 || pass === 3 ? a : pass === 2 ? b : "";
    }
    function check(url) {
      if (!a || url.length > 8192) return "skipped";
      let match = "none";
      for (const value of new URL(url).searchParams.values()) {
        const category = value === a ? "A" : value === b ? "B" :
          value === ha ? "hA" : value === hb ? "hB" : null;
        if (!category) continue;
        if (match !== "none") return "mixed";
        match = category;
      }
      return match;
    }
    return {address, check, erase() { a = b = ha = hb = ""; }};
  }

  function classify(passes, gap) {
    if (gap || passes.length !== 3 || !passes.every(p => p.length === 1)) return "inconclusive";
    const [[first], [middle], [last]] = passes;
    if (first !== last) return "inconclusive";
    if (first === "A" && middle === "B") return "literal";
    if (first === "hA" && middle === "hB") return "sha256";
    return first === middle && ["A","B","hA","hB"].includes(first) ? "fixed" : "inconclusive";
  }

  globalThis.RepeatTest = Object.freeze({prepare, classify});
})();
