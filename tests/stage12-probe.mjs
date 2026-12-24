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

// Only the disposable test page wraps the factory. Remember the attempted
// pass independently of the pass (if any) assigned to a request by Trace.
export function installRepeatProbe() {
  const factory = globalThis.TraceLog;
  if (typeof factory?.create !== "function") throw Error("Trace log not loaded");
  let active, attempted;
  globalThis.TraceLog = Object.freeze({
    ...factory,
    create(options) {
      const log = factory.create(options);
      if (options.repeat) active = log;
      return log;
    }
  });
  return {
    begin() {
      if (!active?.pass || active.open) throw Error("Missing repeat pass");
      if (!active.timingGap) attempted = active.pass;
    },
    gap() {
      const reason = active?.timingReason;
      if (reason === null) return null;
      if (!["invalid","future","boundary","late","clock"].includes(reason) ||
          !Number.isInteger(attempted) || attempted < 1 || attempted > active.sequence.length) {
        throw Error("Unexpected repeat timing diagnostic");
      }
      return {pass:attempted, reason};
    },
    restore() {
      globalThis.TraceLog = factory;
      active = null;
    }
  };
}
