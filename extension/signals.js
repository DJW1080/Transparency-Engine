// Isolated content script. A page can imitate a signal, never a policy command.
(() => {
  const send = message => browser.runtime.sendMessage(message).catch(() => {});
  if (window === window.top) send({ type: "page" });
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
