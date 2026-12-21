// Playwright serialises this function into the disposable Trace page. Measure
// the original inputs to observe(), without another clock read or any raw log.
export function installActionProbe() {
  const factory = globalThis.ActionCheck;
  if (typeof factory?.create !== "function") throw Error("Trace action check not loaded");
  const originals = new Map();
  let armed = false, bucket = null;
  globalThis.ActionCheck = Object.freeze({
    ...factory,
    create(...args) {
      const check = factory.create(...args);
      const observe = check.observe;
      originals.set(check, observe);
      check.observe = function(id, start, received) {
        const result = observe.call(this, id, start, received);
        if (armed && !bucket && Number.isFinite(start) && Number.isFinite(received)) {
          const lead = Math.floor(start) - received;
          if (lead > 0) bucket = lead === 1 ? "1ms" : lead <= 5 ? "2-5ms" :
            lead <= 20 ? "6-20ms" : "over20ms";
        }
        return result;
      };
      return check;
    }
  });
  return {
    begin() { armed = true; bucket = null; },
    finish() { armed = false; return bucket; },
    restore() {
      globalThis.ActionCheck = factory;
      for (const [check, observe] of originals) check.observe = observe;
      originals.clear();
    }
  };
}
