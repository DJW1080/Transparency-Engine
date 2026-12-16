// An isolated script validates names only. Treat page events as untrusted.
(() => {
  const send = data => {
    if (chrome.runtime?.id) chrome.runtime.sendMessage(data).catch(() => {});
  };
  const topFrame = window === window.top;
  if (topFrame) {
    send({ type: "page" });
    window.addEventListener("pageshow", e => {
      if (e.isTrusted && e.persisted) send({ type: "page", restored: true });
    });
    chrome.runtime.onMessage.addListener((msg, sender, respond) => {
      if (sender.id === chrome.runtime.id && msg?.type === "checkDocument") respond(true);
    });
  }
  const counts = new Map();
  let timer;
  document.addEventListener("te:canvas", event => {
    const api = event.detail;
    if (!["toDataURL", "toBlob", "getImageData"].includes(api)) return;
    counts.set(api, Math.min(10000, (counts.get(api) || 0) + 1));
    if (!timer) timer = setTimeout(() => {
      for (const [method, count] of counts) send({ type: "canvas", api: method, count });
      counts.clear();
      timer = null;
    }, 180);
  });
})();
