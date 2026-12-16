// Only the background holds a pending receipt. Opening a viewer can close the
// toolbar popup before the viewer starts, so the popup cannot serve it directly.
(() => {
  "use strict";
  const { runtime, tabs } = globalThis.browser ?? chrome;
  const pending = new Map();
  const lifetime = 15000;

  function discard(id) {
    const item = pending.get(id);
    if (!item) return;
    clearTimeout(item.timer);
    pending.delete(id);
    item.record = null;
  }

  async function open({record, view, live}) {
    if (!record || !["inspector", "receipt"].includes(view)) return false;
    const id = (view === "inspector" && live === true ? "live-" : "") + crypto.randomUUID();
    const page = runtime.getURL(view + ".html");
    const item = {record, page, until:Date.now() + lifetime};
    pending.set(id, item);
    item.timer = setTimeout(() => discard(id), lifetime);
    try {
      // The page may connect before tabs.create resolves.
      item.tab = tabs.create({url:page + "#" + id}).then(tab => tab.id);
      await item.tab;
      return true;
    } catch {
      discard(id);
      return false;
    }
  }

  async function take(id, sender) {
    const item = pending.get(id);
    if (!item || sender.url?.split("#")[0] !== item.page ||
        !Number.isInteger(sender.tab?.id) || sender.frameId !== 0 || sender.tab.incognito) return null;
    if (sender.tab.id !== await item.tab || pending.get(id) !== item) return null;
    const record = Date.now() < item.until ? item.record : null;
    discard(id);
    return record;
  }

  tabs.onRemoved.addListener(tabId => {
    for (const [id, item] of pending) {
      item.tab.then(created => { if (tabId === created) discard(id); }, () => discard(id));
    }
  });

  runtime.onConnect.addListener(port => {
    const { sender, name } = port;
    if (sender?.id !== runtime.id) return;
    const fromPopup = sender.url?.split("?")[0] === runtime.getURL("popup.html");
    if (name !== (fromPopup ? "open-preview" : "take-preview")) return;
    const receive = async message => {
      port.onMessage.removeListener(receive);
      let result = null;
      try { result = fromPopup ? await open(message) : await take(message, sender); }
      catch { /* Failed creation or an expired viewer. */ }
      try { port.postMessage(result); }
      catch { /* The popup can close when the new tab takes focus. */ }
    };
    port.onMessage.addListener(receive);
  });
})();
