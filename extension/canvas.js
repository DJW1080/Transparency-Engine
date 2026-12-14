// Runs in the page's JavaScript world. This signal is inherently untrusted.
// Report API names only. Never read, serialise or replace pixel values.
(() => {
  const notify = document.dispatchEvent.bind(document);
  const EventType = CustomEvent;
  const wrap = (prototype, name) => {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
    if (typeof descriptor?.value !== "function" || !descriptor.configurable) return;
    const value = new Proxy(descriptor.value, {
      apply(original, receiver, args) {
        const result = Reflect.apply(original, receiver, args);
        try {
          notify(new EventType("te:canvas", { detail: name }));
        } catch { /* Signals must never change the return value. */ }
        return result;
      }
    });
    Object.defineProperty(prototype, name, { ...descriptor, value });
  };
  for (const [prototype, name] of [
    [HTMLCanvasElement.prototype, "toDataURL"],
    [HTMLCanvasElement.prototype, "toBlob"],
    [CanvasRenderingContext2D.prototype, "getImageData"]
  ]) {
    try { wrap(prototype, name); } catch { /* A site can freeze these methods. */ }
  }
})();
