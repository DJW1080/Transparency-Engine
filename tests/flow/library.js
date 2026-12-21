// Cross-origin test script executed by the page on localhost. The server supplies
// two disposable markers in memory. They never come from the user.
// Fetch errors can include the full URL. Expose only a fixed phase and case.
const setup = { failure: "inline", pass: 0, example: "setup" };
let diagnostic = setup;

async function run() {
  const library = document.currentScript.src;
  const [a, b] = __MARKERS__;
  const passes = [];
  if (control.reads !== 1 || control.scriptFrame) throw new Error("Inline control failed");

  async function example(name, operation) {
    diagnostic = { failure: "operation", pass: passes.length, example: name };
    sample = { reads: 0, scriptFrame: false };
    passes.at(-1)[name] = sample;
    const value = await operation();
    if (value === undefined) return;

    const destination = new URL("event/" + name, library);
    const options = { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", redirect: "error" };
    if (name === "post") {
      options.method = "POST";
      options.body = value;
    } else {
      destination.searchParams.set("v", value);
    }
    diagnostic.failure = "fetch";
    const response = await fetch(destination, options);
    diagnostic.failure = "status";
    if (response.status !== 204) throw new Error("Receiver failed");
  }

  async function sha256(value) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  for (const marker of [a, b, a]) {
    diagnostic = setup;
    passes.push({});
    field.value = marker;
    await example("readOnly", () => { void field.value; });
    await example("unrelated", () => { void field.value; return "unrelated"; });
    await example("query", () => field.value);
    await example("digest", () => sha256(field.value));
    await example("post", () => field.value);
    // The separate copy is fixed at A even during the middle pass with field B.
    await example("noRead", () => a);
    await example("independent", () => { void field.value; return a; });
    // The receiver recognises this transformation. Our matcher deliberately cannot.
    await example("otherEncoding", () => btoa(field.value));
  }
  return passes;
}

const result = document.querySelector("#result");
run().catch(() => diagnostic).then(data => { result.textContent = JSON.stringify(data); });
