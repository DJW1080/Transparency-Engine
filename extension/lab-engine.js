// Local experiment only. The source and requests are synthetic. No page context,
// network transport or storage is available to the lab through this interface.
(() => {
  "use strict";
  const target = "https://lab.invalid/example";
  const hash = async value => {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
  };
  function query(value) {
    const url = new URL(target);
    url.searchParams.set("test", value);
    return new Request(url);
  }

  function commonCases(a) {
    return {
      query: field => query(field.value),
      independent: field => { void field.value; return query(a); },
      digest: async field => query(await hash(field.value)),
      post: field => new Request(target, { method: "POST", body: field.value })
    };
  }

  async function build(marker, prepare, pass) {
    let reads = 0;
    const field = Object.freeze({ get value() { reads++; return marker; } });
    const request = await prepare(field, pass);
    return { reads, request };
  }

  // The analyser sees the observed reads and request, without knowing which
  // branch built it. A miss cannot distinguish unrelated data from an encoding
  // outside its dictionary.
  async function trial(marker, prepare, known, checkBody) {
    const {reads, request} = await build(marker, prepare);
    let value;
    if (request?.method === "GET") value = new URL(request.url).searchParams.get("test");
    if (request?.method === "POST" && checkBody) value = await request.text();
    const [match, encoding] = known.get(value) || [null, null];
    return { reads, method: request?.method ?? null, match, encoding };
  }

  function compare(trials) {
    if (!trials.some(t => t.method)) return "absent";
    if (trials.every((t, i) => t.match === "ABA"[i])) return "follows";
    if (trials.every(t => t.match && t.match === trials[0].match)) return "fixed";
    return "unknown";
  }

  async function baseline(checkBody) {
    const control = await RepeatTest.prepare(true);
    try {
      const cases = commonCases(control.address(1));
      cases.variable = (field, pass) => pass === 2 ? cases.digest(field) : cases.query(field);
      const rows = {};
      for (const [id, prepare] of Object.entries(cases)) {
        const trials = [], passes = [];
        for (let pass = 1; pass <= control.sequence.length; pass++) {
          const {reads, request} = await build(control.address(pass), prepare, pass);
          let category = control.check(request.url);
          // Only this lab can reveal the contents of its own synthetic POST.
          if (checkBody && request.method === "POST") {
            const body = await request.text();
            category = body === control.address(1) ? "A" : body === control.address(3) ? "B" : "none";
          }
          passes.push([category]);
          const match = {A:"A", B:"B", hA:"A", hB:"B"}[category] ?? null;
          const encoding = !match ? null : category === match ? "literal" : "SHA-256";
          trials.push({input:control.sequence[pass - 1], reads, method:request.method, match, encoding});
        }
        rows[id] = {trials, result:control.classify(passes)};
      }
      return rows;
    } finally {
      control.erase();
    }
  }

  async function run(checkBody = false, mode = "quick") {
    if (mode === "baseline") return baseline(checkBody === true);
    const a = crypto.randomUUID() + "@lab.invalid";
    const b = crypto.randomUUID() + "@lab.invalid";
    const known = new Map([
      [a, ["A", "literal"]], [b, ["B", "literal"]],
      [await hash(a), ["A", "SHA-256"]], [await hash(b), ["B", "SHA-256"]]
    ]);
    const cases = {
      ...commonCases(a),
      noRead: () => query(a),
      readOnly: field => { void field.value; },
      unrelated: field => { void field.value; return query("unrelated"); },
      otherEncoding: field => query(btoa(field.value))
    };
    const rows = {};
    for (const [id, prepare] of Object.entries(cases)) {
      const trials = [];
      for (const marker of [a, b, a]) trials.push(await trial(marker, prepare, known, checkBody === true));
      rows[id] = { trials, result: compare(trials) };
    }
    // Only categories leave the experiment. Never return identifiers or requests.
    return rows;
  }
  globalThis.FlowLab = Object.freeze({ run });
})();
