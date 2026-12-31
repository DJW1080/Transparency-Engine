// Isolated content script, shared by all three browsers. Only a name and a
// bounded count can cross from the untrusted canvas event to the background.
(() => {
  const runtime = (globalThis.browser ?? chrome).runtime;
  let pageId;
  const send = async data => {
    if (!runtime?.id) return;
    try {
      const reply = await runtime.sendMessage(data);
      if (data.type === "page") pageId = reply;
    } catch {
      // The extension may have been reloaded or disabled.
    }
  };
  const topFrame = window === window.top;
  const counts = new Map();
  const last = new Map();
  let active = topFrame;
  let timer, started, epoch;
  function reset(next) {
    clearTimeout(timer);
    timer = undefined;
    counts.clear();
    last.clear();
    epoch = next;
  }
  if (topFrame) {
    send({type:"page"});
    // Observe only browser-dispatched event categories. Do not inspect
    // targets, form values, keystrokes, labels, coordinates or event details.
    for (const kind of ["click", "submit"]) {
      window.addEventListener(kind, event => {
        if (!active || !event.isTrusted) return;
        const now = Date.now();
        if (now - (last.get(kind) ?? -Infinity) < 250) return;
        last.set(kind, now);
        send({type:"interaction", kind, started:now, epoch});
      }, {capture:true, passive:true});
    }
  }
  window.addEventListener("pagehide", e => {
    if (!e.isTrusted) return;
    active = false;
    pageId = undefined;
    reset();
  }, true);
  window.addEventListener("pageshow", e => {
    if (e.isTrusted && e.persisted && topFrame) {
      active = true;
      send({type:"page", restored:true});
    }
  });
  runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== runtime.id || sender.tab) return;
    if (msg?.type === "checkDocument" && topFrame) reply(active);
    if (msg?.type === "checkPage" && topFrame) reply(active && pageId);
    if (msg?.type === "resetCanvas") {
      reset(msg.epoch);
      reply(true);
    }
  });
  document.addEventListener("te:canvas", event => {
    const api = event.detail;
    if (!["toDataURL", "toBlob", "getImageData"].includes(api)) return;
    counts.set(api, Math.min(10000, (counts.get(api) || 0) + 1));
    if (timer) return;
    started = Date.now();
    timer = setTimeout(() => {
      for (const [method, count] of counts) send({type:"canvas", api:method, count, started, epoch});
      counts.clear();
      timer = undefined;
    }, 180);
  });
})();
