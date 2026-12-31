/* Shared Manifest V3 worker. The browser enforces the rules while this
 * worker sleeps. Activity describes events the browser or a page reported. */
"use strict";
importScripts("target.js", "policy.js", "identify.js", "rules.js", "engine.js", "receipts.js", "previews.js", "navigation.js", "history.js", "investigation.js", "automatic.js");

const dnr = chrome.declarativeNetRequest;
const origins = ["http://*/*", "https://*/*"];
const pages = new Map();
// Never persist the revision with a page or a rule. The browser can keep
// both through worker suspension, but an old popup must choose again.
const controlRevisions = new Map();
function revisionFor(tabId) {
  if (!controlRevisions.has(tabId)) controlRevisions.set(tabId, crypto.randomUUID());
  return controlRevisions.get(tabId);
}
function invalidateRule(rule) {
  for (const id of rule?.condition?.tabIds || []) controlRevisions.delete(id);
}
// Browser starts can queue behind an asynchronous rule edit. Exclude
// callbacks already received by the time the browser confirms the edit.
let startSerial = 0;
const editedAt = new WeakMap();
const navigation = TabNavigation.create(ChromeEngine, {tabs:chrome.tabs, pages, changed});
const dirty = new Set();
let mode = "standard", sessionRules = [], storageWarning = false;
let modeWarning = false, sessionWarning = false, ruleWarning = false;
let access = false, flushTimer;

// Register listeners synchronously. Preserve delivery order across worker
// startup and serialise edits to Chrome's rule tables.
function capture(p, includeInteractions = false) {
  return {
    ...ChromeEngine.snapshot(p, mode),
    ...(includeInteractions && automatic.interactionsAvailable(p) && p.interactions?.length
      ? {interactions:p.interactions.slice()} : {}),
    browser: BuildTarget.browser, version: chrome.runtime.getManifest().version,
    policyVersion: BuildTarget.policyVersion, fullHostAccess: access,
    partial: p.partial || !access || storageWarning || ruleWarning,
    scope: "Current page, observed HTTP(S) requests and untrusted canvas reports. " +
      "Failures have no confirmed cause. Tab-wide rule matches are excluded."
  };
}
const automatic = AutoReview.create({api:chrome, pages, changed, snapshot:p => capture(p, true),
  allowed:() => access && !storageWarning && !ruleWarning});
let queue = Promise.all([initialise(), automatic.ready]).then(async () => {
  await automatic.reconcile();
  for (const [id, page] of pages) {
    if (!navigation.has(id) && page.autoEpoch && (!page.autoResult || page.awaitingAction)) automatic.batch(id, page);
  }
});
function run(fn) {
  const task = queue.then(fn);
  queue = task.catch(() => {});
  return task;
}

function changed(tabId) {
  automatic.invalidate(pages.get(tabId));
  dirty.add(tabId);
  flushTimer ??= setTimeout(() => {
    flushTimer = undefined;
    run(flush);
  }, 60);
}

function writeFailed() {
  storageWarning = true;
  // Once the stale key is gone, another failed batch can leave no
  // storage event. Ask open views to reread their own tab without
  // broadcasting any activity, hostnames or tab identifiers.
  chrome.runtime.sendMessage?.({type:"activityChanged"}).catch(() => {});
}

async function flush() {
  const entries = {}, removed = [];
  for (const id of dirty) {
    if (pages.has(id)) {
      const page = pages.get(id);
      if (!navigation.has(id)) automatic.batch(id, page);
      entries["page:" + id] = page;
    } else removed.push("page:" + id);
  }
  dirty.clear();
  try {
    if (removed.length) await chrome.storage.session.remove(removed);
    if (Object.keys(entries).length) await chrome.storage.session.set(entries);
  } catch {
    writeFailed();
    for (const page of pages.values()) page.partial = true;
    // Deleting a stale snapshot is a valid fallback. Let Clear know if
    // that also fails, so it cannot acknowledge an unconfirmed deletion.
    await chrome.storage.session.remove(Object.keys(entries).concat(removed));
  }
}

function forget(tabId) {
  automatic.discard(pages.get(tabId));
  controlRevisions.delete(tabId);
  if (pages.delete(tabId)) changed(tabId);
}

function startPage(tabId, site, partial = false, candidate = null) {
  forget(tabId);
  if (pages.size >= 48) forget(pages.keys().next().value);
  const page = candidate || ChromeEngine.page(site, partial);
  page.partial ||= !access || storageWarning;
  pages.set(tabId, page);
  changed(tabId);
  return page;
}

async function readRules() {
  // Mode and session controls have independent sources. A failed mode read
  // must not conceal a verified rule or prevent the user removing it.
  const [{value:dynamic}, {value:session}, {value:enabled}] = await Promise.allSettled([
    dnr.getDynamicRules(), dnr.getSessionRules(), dnr.getEnabledRulesets()
  ]);
  const previousMode = mode, previousModeWarning = modeWarning, previousSessionWarning = sessionWarning;
  if (Array.isArray(dynamic)) {
    mode = dynamic.some(rule => ChromeRules.same(rule, ChromeRules.strict())) ? "strict" : "standard";
  }
  modeWarning = !Array.isArray(dynamic) || dynamic.length !== (mode === "strict" ? 1 : 0) ||
    !Array.isArray(enabled) || enabled.length !== 1 || enabled[0] !== "standard";
  sessionWarning = !Array.isArray(session);
  ruleWarning = modeWarning || sessionWarning;
  if (previousMode !== mode || previousModeWarning !== modeWarning || previousSessionWarning !== sessionWarning) {
    controlRevisions.clear();
  }
  if (sessionWarning) return;
  // Include installed rule IDs and conditions. An identical displayed scope
  // may belong to a replacement, and DNR need not return rules in order.
  if (controlRevisions.size) {
    const previous = new Map(sessionRules.map(rule => [rule.id, rule]));
    for (const rule of session) {
      const old = previous.get(rule.id);
      if (!ChromeRules.same(old, rule)) {
        invalidateRule(old);
        invalidateRule(rule);
      }
      previous.delete(rule.id);
    }
    for (const removed of previous.values()) invalidateRule(removed);
  }
  sessionRules = session;
}

const inTab = (rule, tabId) => rule.condition.tabIds?.includes(tabId);
const isGrant = rule => rule.action.type === "allow";
const grantsFor = tabId => sessionRules.filter(rule => inTab(rule, tabId) && isGrant(rule));
const blocksFor = tabId => sessionRules.filter(rule => inTab(rule, tabId) && rule.action.type === "block");
const overlaps = (block, site, event) => Policy.matchesBlock(block, site, event, true) ||
  (block.site.endsWith("." + site) && Policy.matchesBlock(block, block.site, event));

async function notifyControls() {
  try { await chrome.storage.session.set({ controls: crypto.randomUUID() }); }
  catch { writeFailed(); }
}

async function editRules(remove, add) {
  const removeRuleIds = remove.map(r => r.id);
  if (!add && !remove.length) return;
  try {
    await dnr.updateSessionRules({ removeRuleIds, addRules: add ? [add] : [] });
    await readRules();
    if (sessionWarning || (add && modeWarning) ||
        sessionRules.some(r => r.id !== add?.id && removeRuleIds.includes(r.id)) ||
        (add && !sessionRules.some(r => ChromeRules.same(r, add)))) {
      throw new Error("The installed rule differs from the requested rule.");
    }
  } catch {
    for (const rule of remove) invalidateRule(rule);
    invalidateRule(add);
    await readRules().catch(() => {});
    throw new Error("The browser could not confirm this change. Check tab blocks and exceptions before continuing.");
  } finally {
    await notifyControls();
  }
}

async function setMode(next) {
  if (!["standard", "strict"].includes(next)) throw new Error("Unknown protection mode.");
  await editRules(sessionRules.filter(isGrant));
  try {
    const strict = ChromeRules.strict();
    await dnr.updateDynamicRules({ removeRuleIds: [strict.id], addRules: next === "strict" ? [strict] : [] });
    await readRules();
    if (next !== mode || ruleWarning) throw new Error();
  } catch {
    await readRules().catch(() => {});
    throw new Error("The browser could not confirm the protection mode. Check your settings.");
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
      if (!access) {
        item.partial = true;
        if (item.autoEpoch || item.interactions?.length) {
          automatic.discard(item);
          changed(id);
        }
      }
      pages.set(id, item);
    }
  } catch { storageWarning = true; }
  try {
    await readRules();
    if (sessionWarning) return;
    // Session rules survive worker suspension. Only keep rules we can
    // reconstruct exactly and still associate with an open tab.
    const seen = new Set();
    const obsolete = sessionRules.filter(rule => {
      try {
        const scope = ChromeRules.scope(rule);
        const id = rule.condition.tabIds[0];
        if (live && !live.has(id)) return true;
        if (rule.action.type === "block") {
          return !ChromeRules.same(rule, ChromeRules.block(rule.id, id, scope.site, {...scope,kind:"request"}));
        }
        if (!access || seen.has(id)) return true;
        // An unreadable mode cannot establish that a Strict grant is obsolete.
        const wanted = ChromeRules.allowance(rule.id, id, scope.site,
          { ...scope, method: "GET", kind: "request" }, modeWarning ? "strict" : mode);
        if (!ChromeRules.same(rule, wanted)) return true;
        seen.add(id);
        return false;
      } catch { return true; }
    });
    await editRules(obsolete);
  } catch { ruleWarning = true; }
}

chrome.runtime.onInstalled.addListener(() => run(readRules));
chrome.tabs.onRemoved.addListener(tabId => {
  controlRevisions.delete(tabId);
  return run(async () => {
    navigation.discard(tabId);
    forget(tabId);
    await editRules(sessionRules.filter(rule => inTab(rule, tabId)));
  });
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url || change.status === "loading") controlRevisions.delete(tabId);
  if (change.status === "complete") run(() => navigation.checkCompleted(tabId));
  if (change.url && !Policy.host(change.url)) run(() => { navigation.discard(tabId); forget(tabId); });
});

function permissionsChanged() {
  for (const page of pages.values()) automatic.discard(page);
  controlRevisions.clear();
  run(async () => {
    access = await chrome.permissions.contains({ origins }).catch(() => false);
    controlRevisions.clear();
    navigation.markGap();
    for (const [id, p] of pages) {
      automatic.discard(p);
      p.partial = true;
      changed(id);
    }
    if (!access) await editRules(sessionRules.filter(isGrant));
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
  return p?.site === site ? p : startPage(tabId, site, true, navigation.take(tabId,site));
}

async function observe(d, phase, serial) {
  const { tabId } = d;
  const host = Policy.host(d.url);
  if (!host) return;
  let p = pages.get(tabId);
  if (phase === "start" && d.type === "main_frame") {
    controlRevisions.delete(tabId);
    automatic.pause(p);
    navigation.start(d, host, mode, !access || storageWarning, automatic.epoch());
    return;
  }
  if (phase === "start") {
    const early = navigation.resource(d,p);
    if (early) {
      ChromeEngine.begin(early, d, mode);
      return;
    }
    if (!p || navigation.has(tabId)) p = await currentPage(tabId);
  } else if (navigation.observe(d, phase)) return;
  if (!p) return;
  if (TabNavigation.conflicts(p, d)) return;
  if (phase === "start") {
    ChromeEngine.begin(p, d, mode);
    if (p.check && serial <= editedAt.get(p)) {
      if (p.check.undo) {
        p.check.end ??= p.check.undo;
        p.check.undo = p.next;
      } else p.check.from = p.next;
    }
  }
  // A completion can arrive after Clear, eviction or navigation. Never
  // reconstruct an erased event from a late outcome.
  else if (!ChromeEngine.finish(p, d, phase)) return;
  changed(tabId);
}
for (const [event, phase] of [["onBeforeRequest", "start"], ["onSendHeaders", "send"],
    ["onResponseStarted", "response"], ["onCompleted", "complete"],
    ["onBeforeRedirect", "redirect"], ["onErrorOccurred", "error"]]) {
  chrome.webRequest[event]?.addListener(d => {
    if (d.tabId >= 0 && !d.incognito) {
      // Navigation may arrive while the queued command awaits rule readback.
      if (phase === "start" && d.type === "main_frame") controlRevisions.delete(d.tabId);
      const serial = phase === "start" ? ++startSerial : 0;
      run(() => observe(d, phase, serial));
    }
  }, { urls: origins });
}

async function signal(msg, sender) {
  if (!sender.tab || sender.tab.incognito || sender.documentLifecycle === "cached") return;
  const id = sender.tab.id;
  const host = Policy.host(sender.url);
  if (!host) return;
  let p = pages.get(id);
  if (msg.type === "page" && sender.frameId === 0) {
    const tab = await chrome.tabs.get(id);
    if (Policy.host(tab.url) !== host) return;
    if (msg.restored) navigation.discard(id);
    const candidate = navigation.take(id, host, sender.documentId);
    if (candidate || msg.restored || !p || host !== p.site || (p.documentId && sender.documentId !== p.documentId)) {
      p = startPage(id, host, true, candidate);
    }
    p.instrumented = true;
    if (p.documentId !== sender.documentId) controlRevisions.delete(id);
    p.documentId = sender.documentId;
  } else if (msg.type === "interaction") {
    if (!automatic.interaction(p, msg, sender)) return;
    navigation.checkCompleted(id);
  } else {
    if (!p || msg.type !== "canvas" || (sender.frameId === 0 && p.documentId !== sender.documentId)) return;
    if (!TabNavigation.currentBatch(p,msg) || !ChromeEngine.canvas(p, host, msg.api, msg.count)) return;
  }
  changed(id);
}

async function matches(tabId) {
  let rules;
  try {
    ({ rulesMatchedInfo: rules } = await dnr.getMatchedRules({ tabId }));
  } catch {
    throw new Error("The browser did not provide rule matches. Try reopening the toolbar on this page.");
  }
  const totals = { standard: 0, strict: 0, allow: 0 };
  for (const { rule } of rules) {
    if (rule.rulesetId === "standard") totals.standard++;
    if (rule.rulesetId === dnr.DYNAMIC_RULESET_ID) totals.strict++;
    if (rule.rulesetId === dnr.SESSION_RULESET_ID) {
      if (rule.ruleId >= ChromeRules.FIRST_BLOCK_ID) totals.block = (totals.block || 0) + 1;
      else totals.allow++;
    }
  }
  return totals;
}

async function requireDocument(tabId, p) {
  // The same site can have a new document by the time the user confirms.
  // A frozen or navigating page must not stall the worker's command queue.
  let timeout;
  const active = await Promise.race([
    chrome.tabs.sendMessage(tabId, { type: "checkDocument" },
      { documentId: p.documentId, frameId: 0 }).catch(() => false),
    new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); })
  ]).finally(() => clearTimeout(timeout));
  if (!active) throw new Error("The document changed. Reopen the extension.");
}

async function setTabRule(tabId, p, eventId, block) {
  const event = p.events.find(e => e.id === eventId);
  const eligible = block ? ChromeRules.canBlock(p.site, event) : ChromeRules.eligible(p.site, event, mode);
  if (!eligible || !p.documentId || !access || ruleWarning) {
    throw new Error("This rule is unavailable. Check site access and reload the page.");
  }
  if (blocksFor(tabId).some(r => block ? Policy.matchesBlock(ChromeRules.scope(r), p.site, event, true)
      : overlaps(ChromeRules.scope(r), p.site, event))) {
    throw new Error("A tab block already covers these requests. Check Tab blocks.");
  }
  await requireDocument(tabId, p);
  const taken = new Set(sessionRules.map(r => r.id));
  let id = block ? ChromeRules.FIRST_BLOCK_ID : 1;
  while (taken.has(id)) id++;
  const previous = grantsFor(tabId);
  if (block) {
    const rule = ChromeRules.block(id, tabId, p.site, event);
    const matching = previous.filter(grant => {
      const scope = ChromeRules.scope(grant);
      return overlaps(ChromeRules.scope(rule), scope.site, {...scope, method:"GET"});
    });
    await editRules(matching, rule);
    Policy.startCheck(p, event);
    editedAt.set(p, startSerial);
    changed(tabId);
    return;
  }
  return editRules(previous, ChromeRules.allowance(id, tabId, p.site, event, mode));
}

async function command(msg) {
  if (msg.type === "autoSave") return automatic.configure(msg);
  const { type, tabId } = msg;
  if (!Number.isSafeInteger(tabId) || tabId < 0) throw new Error("Choose a browser tab.");
  // Clear and a mode change also revoke allowances. Never remove a cached
  // rule or report success from an empty cache after a failed startup read.
  if (["mode", "clear", "revoke", "removeBlock", "undoBlock"].includes(type)) {
    await readRules();
    if (sessionWarning) throw new Error("Could not check the current tab protections. Refresh and choose again.");
  }
  if (type === "mode") return setMode(msg.mode);
  if (type === "revoke" || type === "removeBlock" || type === "undoBlock") {
    const undo = type === "undoBlock", revoke = type === "revoke";
    const page = await currentPage(tabId);
    if (!undo) {
      if (access && page?.documentId) await requireDocument(tabId, page);
      if (!msg.controlRevision || msg.controlRevision !== controlRevisions.get(tabId) ||
          msg.site !== (page?.site ?? "") || msg.pageId !== (page?.pageId ?? null)) {
        throw new Error("The page or tab protections changed. Refresh and choose again.");
      }
    }
    const scope = undo ? Policy.undoScope(page, msg) : revoke ? msg.grant : msg.block;
    const installed = revoke ? grantsFor(tabId) : blocksFor(tabId);
    const existing = installed.find(r => ChromeRules.same(ChromeRules.scope(r), scope));
    if (!existing) throw new Error("The tab protections changed. Refresh and choose again.");
    await editRules([existing]);
    if (revoke) return;
    const ongoing = page?.check && !page.check.undo;
    Policy.endCheck(page, scope);
    if (ongoing && page.check.undo) editedAt.set(page, startSerial);
    changed(tabId);
    return;
  }
  if (type === "matches") return matches(tabId);
  if (type === "state") await automatic.reconcile();
  const p = await currentPage(tabId);
  if (type === "state") {
    if (msg.reviewProtections === true || ruleWarning) await readRules();
    const [grant] = sessionWarning ? [] : grantsFor(tabId);
    const blocks = sessionWarning ? [] : blocksFor(tabId).map(ChromeRules.scope);
    const snap = p ? ChromeEngine.snapshot(p, mode) : { site: "", events: [], mode };
    snap.interactionsAvailable = automatic.interactionsAvailable(p);
    snap.interactions = snap.interactionsAvailable && p.interactions ? p.interactions.slice() : [];
    for (const e of snap.events) {
      const enabled = access && !ruleWarning && Boolean(p.documentId);
      e.canAllow = enabled && ChromeRules.eligible(p.site, e, mode) && !blocks.some(b => overlaps(b, p.site, e));
      e.canBlock = enabled && ChromeRules.canBlock(p.site, e);
    }
    return {
      ...snap, tabId, investigation:automatic.view(p, snap), controlRevision:revisionFor(tabId), pageId:p?.pageId ?? null,
      access, storageWarning, ruleWarning, modeWarning, sessionWarning, blocks, check:p?.check,
      grant: grant ? ChromeRules.scope(grant) : null
    };
  }
  if (!p || p.site !== msg.site || p.pageId !== msg.pageId) {
    throw new Error("The page changed. Reopen the extension.");
  }
  if (type === "blockMatch") Policy.confirmReplacement(p, msg);
  if (type === "blockMatch" && msg.guided && !Policy.guidedImage(p, msg)) {
    throw new Error("This test changed. Reopen the shield and check your tab blocks.");
  }
  if (type === "allow" || type === "blockMatch") return setTabRule(tabId, p, msg.eventId, type === "blockMatch");
  if (type === "dismissCheck" && p.check?.undo && p.check.token === msg.token) {
    delete p.check;
    changed(tabId);
    return;
  }
  if (type === "clear") {
    if (!msg.controlRevision || msg.controlRevision !== controlRevisions.get(tabId)) {
      throw new Error("The page or tab protections changed. Refresh and choose again.");
    }
    await editRules(grantsFor(tabId));
    controlRevisions.delete(tabId);
    TabNavigation.resetCanvas(chrome.tabs, tabId, p);
    automatic.discard(p);
    p.events = [];
    delete p.check;
    p.partial = true;
    p.dropped = 0;
    changed(tabId);
    try {
      await flush();
    } catch {
      throw new Error("Could not confirm that session activity was cleared. Retry or close this browser session.");
    }
    return;
  }
  if (type === "receipt") {
    return Receipts.create(capture(p));
  }
  throw new Error("Unknown command.");
}

const popup = chrome.runtime.getURL("popup.html");
const trace = chrome.runtime.getURL("trace.html");
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!msg || sender.id !== chrome.runtime.id) return;
  if (msg.type === "traceMode" && sender.url?.split("#")[0] === trace) {
    run(() => ruleWarning ? null : mode).then(respond, () => respond(null));
    return true;
  }
  if (msg.type === "page" || msg.type === "canvas" || msg.type === "interaction") {
    if (msg.type === "page" && sender.frameId === 0 && sender.tab && !sender.tab.incognito &&
        sender.documentLifecycle !== "cached" && (msg.restored || sender.documentId !== pages.get(sender.tab.id)?.documentId)) {
      controlRevisions.delete(sender.tab.id);
    }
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
