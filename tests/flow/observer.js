// Test extension only. Python supplies a fresh port and unpredictable route.
// Only the loopback POST fixture is eligible for the extra body listener.
const api = globalThis.browser ?? chrome;
const config = __CONFIG__;
const events = Object.create(null);
const bodies = [];
let labels;

function eligible(d) {
  return labels && !d.incognito && d.tabId >= 0 && d.url.startsWith(config.events);
}

api.webRequest.onBeforeRequest.addListener(d => {
  if (!eligible(d)) return;
  const url = new URL(d.url);
  const name = url.pathname.split("/").pop();
  const evidence = RequestInspector.capture({ events: [], next: 1 }, d, url.hostname, config.browser);
  // Exercise the actual export boundary while the browser correlation is live.
  // Only field names and a pass/fail result leave this test-only observer.
  const engine = config.browser === "Firefox" ? Engine : ChromeEngine;
  const page = engine.page("localhost");
  const before = Date.now();
  engine.begin(page, d, "standard");
  const snapshot = engine.snapshot(page, "standard");
  // Only report a boolean. Do not export the browser clock or raw event.
  const {startedAt} = snapshot.events[0];
  const start = Math.floor(d.timeStamp);
  const validStart = Number.isFinite(d.timeStamp) && start > 0;
  const startMatches = startedAt === null ? !validStart || start > before :
    validStart && start <= Date.now() && startedAt === new Date(start).toISOString();
  const raw = JSON.stringify(snapshot);
  (events[name] ??= []).push({
    pendingKeys: Object.keys(evidence._pending || {}).sort(),
    snapshotKeys: Object.keys(snapshot.events[0]).sort(),
    startMatches,
    redacted: !/(_request|_pending|requestId|documentId|frameId|https?:|@test|%40test)/i.test(raw) &&
      !raw.includes(url.pathname) && ![...labels.keys()].some(value => raw.includes(value)),
    method: d.method,
    query: labels.get(url.searchParams.get("v")) ?? "none",
    defaultBody: Boolean(d.requestBody),
    pageInitiator: evidence.initiator === "localhost",
    source: evidence.initiatorSource,
    keys: Object.keys(evidence).sort()
  });
}, { urls: [config.pattern + "*"] });

api.webRequest.onBeforeRequest.addListener(d => {
  if (!eligible(d) || d.method !== "POST" || d.url !== config.events + "post") return;
  const bytes = d.requestBody?.raw?.[0]?.bytes;
  bodies.push(bytes ? labels.get(new TextDecoder().decode(bytes)) ?? "none" : "unavailable");
}, { urls: [config.pattern + "post"] }, ["requestBody"]);

api.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== api.runtime.id || sender.url !== api.runtime.getURL("popup.html") || msg !== "probe") return;
  if (labels) {
    // Compare the shipped lab's predictions to the independent browser run.
    // Neither call to FlowLab sees this experiment's markers or observations.
    Promise.all([FlowLab.run(false), FlowLab.run(true)])
      .then(lab => reply({ events, bodies, lab }))
      .catch(() => reply(null));
    return true;
  }
  // Provision the synthetic markers in memory before the first request. A lost
  // worker will reply "ready" again, which cannot pass as a finished run.
  fetch(config.setup, { cache: "no-store", credentials: "omit", redirect: "error" })
    .then(response => response.json())
    .then(entries => { labels = new Map(entries); reply("ready"); })
    .catch(() => reply(null));
  return true;
});
