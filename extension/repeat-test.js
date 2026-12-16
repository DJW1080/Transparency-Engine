// Trace and the offline lab generate independent, short-lived values.
// No input from a page or the network is ever hashed here.
(() => {
  "use strict";
  const generate = () => "te-" + crypto.randomUUID().replaceAll("-", "") + "@example.invalid";
  async function hash(address) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  }

  async function prepare(baseline = false) {
    const sequence = baseline ? "AABBA" : "ABA";
    let a = generate(), b = generate();
    while (b === a) b = generate();
    let [ha, hb] = await Promise.all([hash(a), hash(b)]);
    function address(pass) {
      const label = sequence[pass - 1];
      return label === "A" ? a : label === "B" ? b : "";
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
    return {sequence, address, check, classify:baseline ? classifyBaseline : classify,
      erase() { a = b = ha = hb = ""; }};
  }

  function classify(passes, gap) {
    if (gap || passes.length !== 3 || !passes.every(p => p.length === 1)) return "inconclusive";
    const [[first], [middle], [last]] = passes;
    if (first !== last) return "inconclusive";
    if (first === "A" && middle === "B") return "literal";
    if (first === "hA" && middle === "hB") return "sha256";
    return first === middle && ["A","B","hA","hB"].includes(first) ? "fixed" : "inconclusive";
  }

  // A repeated baseline can expose variation even when the first, third
  // and last pass alone would suggest a match. Never choose among duplicates.
  function classifyBaseline(passes, gap = false) {
    if (gap || passes.length !== 5) return "inconclusive";
    const [first, repeat, changed, again, last] = passes;
    if (first.length !== repeat.length) return "variable";
    if (first.length !== 1 || [first[0],repeat[0]].some(v => v === "mixed" || v === "skipped")) {
      return "inconclusive";
    }
    if (first[0] !== repeat[0]) return "variable";
    if (again.length !== 1 || again[0] !== changed[0]) return "inconclusive";
    return classify([first, changed, last], false);
  }

  globalThis.RepeatTest = Object.freeze({prepare, classify, classifyBaseline});
})();
