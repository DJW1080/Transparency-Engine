/* Manifest V3 worker. Chrome owns enforcement, including when this worker
 * sleeps. The timeline only describes events Chrome or a page reported. */
"use strict";
importScripts("policy.js", "identify.js", "rules.js", "engine.js", "receipts.js");

const dnr = chrome.declarativeNetRequest;
const origins = ["http://*/*", "https://*/*"];
const pages = new Map();
const dirty = new Set();
let mode = "standard", grants = [], ruleWarning = false, storageWarning = false;
let access = false, flushTimer;

// Register listeners synchronously. Preserve delivery order across worker
// startup and serialise edits to Chrome's rule tables.
let queue = initialise();
function run(fn) {
  const task = queue.then(fn);
  queue = task.catch(() => {});
  return task;
}

function changed(tabId) {
  dirty.add(tabId);
  flushTimer ??= setTimeout(() => {
    flushTimer = undefined;
    run(flush);
  }, 60);
}

async function flush() {
  const entries = {}, removed = [];
  for (const id of dirty) {
    if (pages.has(id)) entries["page:" + id] = pages.get(id);
    else removed.push("page:" + id);
  }
  dirty.clear();
  try {
    if (removed.length) await chrome.storage.session.remove(removed);
    if (Object.keys(entries).length) await chrome.storage.session.set(entries);
  } catch {
    storageWarning = true;
    // Do not restore a stale snapshot after a failed update.
    await chrome.storage.session.remove(Object.keys(entries).concat(removed)).catch(() => {});
    for (const page of pages.values()) page.partial = true;
  }
}

function forget(tabId) {
  if (pages.delete(tabId)) changed(tabId);
}

function startPage(tabId, site, partial = false) {
  forget(tabId);
  if (pages.size >= 48) forget(pages.keys().next().value);
  const page = ChromeEngine.page(site, partial || !access || storageWarning);
  pages.set(tabId, page);
  changed(tabId);
  return page;
}

async function readRules() {
  ruleWarning = true;
  const [dynamic, session, enabled] = await Promise.all([
    dnr.getDynamicRules(), dnr.getSessionRules(), dnr.getEnabledRulesets()
  ]);
  grants = session;
  mode = dynamic.some(rule => ChromeRules.same(rule, ChromeRules.strict())) ? "strict" : "standard";
  ruleWarning = !enabled.includes("standard") || dynamic.length !== (mode === "strict" ? 1 : 0);
}

const inTab = (rule, tabId) => rule.condition.tabIds?.includes(tabId);
const grantFor = tabId => grants.find(rule => inTab(rule, tabId));

async function notifyControls() {
  try { await chrome.storage.session.set({ controls: crypto.randomUUID() }); }
  catch { storageWarning = true; }
}

async function changeGrants(remove, add) {
  const removeRuleIds = remove.map(r => r.id);
  if (!add && !remove.length) return;
  try {
    await dnr.updateSessionRules({ removeRuleIds, addRules: add ? [add] : [] });
    await readRules();
    if (grants.some(r => r.id !== add?.id && removeRuleIds.includes(r.id)) ||
        (add && !grants.some(r => ChromeRules.same(r, add)))) {
      throw new Error("The installed exception differs from the requested rule.");
    }
  } catch {
    await readRules().catch(() => {});
    throw new Error("Chrome could not confirm this change. Check the tab exception before continuing.");
  } finally {
    await notifyControls();
  }
}

async function setMode(next) {
  if (!["standard", "strict"].includes(next)) throw new Error("Unknown protection mode.");
  await changeGrants(grants);
  try {
    const strict = ChromeRules.strict();
    await dnr.updateDynamicRules({ removeRuleIds: [strict.id], addRules: next === "strict" ? [strict] : [] });
    await readRules();
    if (next !== mode || ruleWarning) throw new Error();
  } catch {
    await readRules().catch(() => {});
    throw new Error("Chrome could not confirm the protection mode. Check your settings.");
  } finally {
    await notifyControls();
  }
}

async function initialise() {
  access = await chrome.permissions.contains({ origins }).catch(() => false);
  const activeTabs = await chrome.tabs.query({}).catch(() => null);
  const live = activeTabs && new Set(activeTabs.map(t => t.id));
  try {
    const session = await chrome.storage.session.get(null);
    for (const [key, item] of Object.entries(session)) {
      if (!key.startsWith("page:")) continue;
      const id = Number(key.slice(5));
      if (live && !live.has(id)) { changed(id); continue; }
      if (!access) item.partial = true;
      pages.set(id, item);
    }
  } catch { storageWarning = true; }
  try {
    await readRules();
    // Session rules survive worker suspension. Only keep rules we can
    // reconstruct exactly and still associate with an open tab.
    const seen = new Set();
    const obsolete = grants.filter(rule => {
      try {
        const scope = ChromeRules.scope(rule);
        const id = rule.condition.tabIds[0];
        if (!access || seen.has(id) || (live && !live.has(id))) return true;
        const wanted = ChromeRules.allowance(rule.id, id, scope.site,
          { ...scope, method: "GET", kind: "request" }, mode);
        if (!ChromeRules.same(rule, wanted)) return true;
        seen.add(id);
        return false;
      } catch { return true; }
    });
    await changeGrants(obsolete);
  } catch { ruleWarning = true; }
}

chrome.runtime.onInstalled.addListener(() => run(readRules));
chrome.tabs.onRemoved.addListener(tabId => run(async () => {
  forget(tabId);
  await changeGrants(grants.filter(rule => inTab(rule, tabId)));
}));
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url && !Policy.host(change.url)) run(() => forget(tabId));
});

function permissionsChanged() {
  run(async () => {
    access = await chrome.permissions.contains({ origins }).catch(() => false);
    for (const [id, p] of pages) {
      p.partial = true;
      changed(id);
    }
    if (!access) await changeGrants(grants);
    await notifyControls();
  });
}
chrome.permissions.onRemoved.addListener(permissionsChanged);
chrome.permissions.onAdded.addListener(permissionsChanged);

async function currentPage(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const site = !tab.incognito && Policy.host(tab.url);
  if (!site) return null;
  const p = pages.get(tabId);
  return p?.site === site ? p : startPage(tabId, site, true);
}

async function observe(d, phase) {
  const { tabId } = d;
  const host = Policy.host(d.url);
  if (!host) return;
  let p = pages.get(tabId);
  if (phase === "start" && d.type === "main_frame") {
    const previous = p;
    p = startPage(tabId, host);
    RequestInspector.navigation(p, previous, d);
  }
  if (!p && phase === "start") p = await currentPage(tabId);
  if (!p) return;
  if (d.frameId === 0 && d.type !== "main_frame" && d.documentId && p.documentId &&
      d.documentId !== p.documentId) return;
  if (phase === "start") ChromeEngine.begin(p, d, mode);
  // A completion can arrive after Clear, eviction or navigation. Never
  // reconstruct an erased event from a late outcome.
  else if (!ChromeEngine.finish(p, d, phase)) return;
  changed(tabId);
}
for (const [event, phase] of [["onBeforeRequest", "start"], ["onCompleted", "complete"],
    ["onBeforeRedirect", "redirect"], ["onErrorOccurred", "error"]]) {
  chrome.webRequest[event].addListener(d => {
    if (d.tabId >= 0 && !d.incognito) run(() => observe(d, phase));
  }, { urls: origins });
}

async function signal(msg, sender) {
  if (!sender.tab || sender.tab.incognito || sender.documentLifecycle === "cached") return;
  const id = sender.tab.id;
  const host = Policy.host(sender.url);
  if (!host) return;
  let p = pages.get(id);
  if (msg.type === "page" && sender.frameId === 0) {
    if (msg.restored || !p || host !== p.site || (p.documentId && sender.documentId !== p.documentId)) {
      const tab = await chrome.tabs.get(id);
      if (Policy.host(tab.url) !== host) return;
      p = startPage(id, host, true);
    }
    p.instrumented = true;
    p.documentId = sender.documentId;
  } else {
    if (!p || msg.type !== "canvas" || (sender.frameId === 0 && p.documentId !== sender.documentId)) return;
    if (!ChromeEngine.canvas(p, host, msg.api, msg.count)) return;
  }
  changed(id);
}

async function matches(tabId) {
  let rules;
  try {
    ({ rulesMatchedInfo: rules } = await dnr.getMatchedRules({ tabId }));
  } catch {
    throw new Error("Chrome did not provide rule matches. Try reopening the toolbar on this page.");
  }
  const totals = { standard: 0, strict: 0, allow: 0 };
  for (const { rule } of rules) {
    if (rule.rulesetId === "standard") totals.standard++;
    if (rule.rulesetId === dnr.DYNAMIC_RULESET_ID) totals.strict++;
    if (rule.rulesetId === dnr.SESSION_RULESET_ID) totals.allow++;
  }
  return totals;
}

async function allow(tabId, p, eventId) {
  const event = p.events.find(e => e.id === eventId);
  if (!ChromeRules.eligible(p.site, event, mode) || !p.documentId || !access || ruleWarning) {
    throw new Error("This exception is unavailable. Check site access and reload the page.");
  }
  // The same site can have a new document by the time the user confirms.
  // A frozen or navigating page must not stall the worker's command queue.
  let timeout;
  const active = await Promise.race([
    chrome.tabs.sendMessage(tabId, { type: "checkDocument" },
      { documentId: p.documentId, frameId: 0 }).catch(() => false),
    new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); })
  ]).finally(() => clearTimeout(timeout));
  if (!active) throw new Error("The document changed. Reopen the extension.");
  const previous = grantFor(tabId);
  let id = previous?.id ?? 1;
  if (!previous) {
    const taken = new Set(grants.map(r => r.id));
    while (taken.has(id)) id++;
  }
  const rule = ChromeRules.allowance(id, tabId, p.site, event, mode);
  await changeGrants(previous ? [previous] : [], rule);
}

async function command(msg) {
  const { type, tabId } = msg;
  if (!Number.isSafeInteger(tabId) || tabId < 0) throw new Error("Choose a browser tab.");
  if (type === "mode") return setMode(msg.mode);
  if (type === "revoke") return changeGrants(grants.filter(rule => inTab(rule, tabId)));
  if (type === "matches") return matches(tabId);
  const p = await currentPage(tabId);
  if (type === "state") {
    if (ruleWarning) await readRules().catch(() => {});
    const grant = grantFor(tabId);
    const snap = p ? ChromeEngine.snapshot(p, mode) : { site: "", events: [], mode };
    for (const e of snap.events) {
      e.canAllow = Boolean(access && !ruleWarning && p.documentId && ChromeRules.eligible(p.site, e, mode));
    }
    return {
      ...snap, pageId: p?.pageId, access, storageWarning, ruleWarning,
      grant: grant ? ChromeRules.scope(grant) : null
    };
  }
  if (!p || p.site !== msg.site || p.pageId !== msg.pageId) {
    throw new Error("The page changed. Reopen the extension.");
  }
  if (type === "allow") return allow(tabId, p, msg.eventId);
  if (type === "clear") {
    await changeGrants(grants.filter(rule => inTab(rule, tabId)));
    p.events = [];
    p.partial = true;
    p.dropped = 0;
    changed(tabId);
    return flush();
  }
  if (type === "receipt") {
    return Receipts.create({
      ...ChromeEngine.snapshot(p, mode),
      browser: "Chrome", version: chrome.runtime.getManifest().version,
      policyVersion: "chrome-1", fullHostAccess: access,
      partial: p.partial || !access || storageWarning || ruleWarning,
      scope: "Current page, observed HTTP(S) requests and untrusted canvas reports. " +
        "Failures have no confirmed cause. Tab-wide rule matches are excluded."
    });
  }
  throw new Error("Unknown command.");
}

const popup = chrome.runtime.getURL("popup.html");
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!msg || sender.id !== chrome.runtime.id) return;
  if (msg.type === "page" || msg.type === "canvas") {
    run(() => signal(msg, sender));
    return;
  }
  if (sender.url?.split("?")[0] !== popup) return;
  run(() => command(msg)).then(
    value => respond({ ok: true, value }),
    err => respond({ ok: false, error: err.message || "Could not complete this action." })
  );
  return true;
});
