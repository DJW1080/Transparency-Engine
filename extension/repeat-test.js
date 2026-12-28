// Trace and the offline lab generate independent, short-lived values.
// Only generated addresses feed the dictionary of literal and SHA-256 values.
(() => {
  "use strict";
  const generate = () => "te-" + crypto.randomUUID().replaceAll("-", "") + "@example.invalid";
  async function hash(address) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  }

  // An ordinary watch only needs one value, with no passes or route keys.
  async function prepareMarker() {
    let address = generate();
    let digest = await hash(address);
    return {
      address: () => address,
      matchesHash: value => digest !== "" && value === digest,
      erase() { address = digest = ""; }
    };
  }

  // Use a fresh, non-extractable key for each experiment. The only purpose
  // of this code is equality inside one trial. Never include query values,
  // other argument names, credentials or fragments in the route comparison.
  function tag(key, request, name) {
    const fields = [request.protocol, request.port, request.pathname, name];
    const bytes = new TextEncoder().encode(JSON.stringify(fields));
    try {
      return crypto.subtle.sign("HMAC", key, bytes)
        .then(code => new Uint8Array(code).join(".")).catch(() => null);
    } finally {
      bytes.fill(0);
    }
  }

  async function prepare(baseline = false) {
    const sequence = baseline ? "AABBA" : "ABA";
    let a = generate(), b = generate();
    while (b === a) b = generate();
    let [ha, hb, routeKey] = await Promise.all([hash(a), hash(b),
      crypto.subtle.generateKey({name:"HMAC", hash:"SHA-256"}, false, ["sign"])]);
    const routes = new Map();
    let ready;
    function address(pass) {
      const label = sequence[pass - 1];
      return label === "A" ? a : label === "B" ? b : "";
    }
    function check(url, row) {
      if (!a || url.length > 8192) return "skipped";
      const request = new URL(url);
      let match = "none", matchedName;
      for (const [name, value] of request.searchParams) {
        const category = value === a ? "A" : value === b ? "B" :
          value === ha ? "hA" : value === hb ? "hB" : null;
        if (!category) continue;
        if (match !== "none") return "mixed";
        match = category;
        matchedName = name;
      }
      // Live Trace supplies an ephemeral row number. The synthetic lab
      // checks values only. Ambiguous UTF-8 cannot establish a stable name.
      if (routeKey && Number.isInteger(row) && matchedName !== undefined && !matchedName.includes("\ufffd")) {
        routes.set(row, tag(routeKey, request, matchedName));
      }
      return match;
    }
    function finishRoutes() {
      if (ready) return ready;
      routeKey = null;
      const ids = [...routes.keys()];
      // Replace each temporary code with the number of the first matching
      // row. A pending operation cannot put an erased or evicted row back.
      ready = Promise.all(routes.values()).then(codes => {
        const first = new Map();
        codes.forEach((code, i) => {
          const id = ids[i];
          if (!routes.has(id)) return;
          if (!code) return routes.delete(id);
          if (!first.has(code)) first.set(code, id);
          routes.set(id, first.get(code));
        });
      });
      return ready;
    }
    function compareRoutes(ids) {
      const rows = ids.map(id => routes.get(id));
      if (rows.length !== sequence.length || !rows.every(Number.isInteger)) return "unknown";
      if (baseline && rows[0] !== rows[1]) return "baseline";
      return rows.every(row => row === rows[0]) ? "same" : "changed";
    }
    return {sequence, address, check, classify:baseline ? classifyBaseline : classify,
      finishRoutes, compareRoutes, forgetRoute:id => routes.delete(id),
      erase() { a = b = ha = hb = ""; routeKey = null; routes.clear(); }};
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

  globalThis.RepeatTest = Object.freeze({prepare, prepareMarker, classify, classifyBaseline});
})();
