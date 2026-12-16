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

  // The analyser sees the observed reads and request, without knowing which
  // branch built it. A miss cannot distinguish unrelated data from an encoding
  // outside its dictionary.
  async function trial(marker, prepare, known, checkBody) {
    let reads = 0;
    const field = Object.freeze({ get value() { reads++; return marker; } });
    const request = await prepare(field);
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

  async function run(checkBody = false) {
    const a = crypto.randomUUID() + "@lab.invalid";
    const b = crypto.randomUUID() + "@lab.invalid";
    const known = new Map([
      [a, ["A", "literal"]], [b, ["B", "literal"]],
      [await hash(a), ["A", "SHA-256"]], [await hash(b), ["B", "SHA-256"]]
    ]);
    const cases = {
      query: field => query(field.value),
      independent: field => { void field.value; return query(a); },
      digest: async field => query(await hash(field.value)),
      post: field => new Request(target, { method: "POST", body: field.value }),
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
