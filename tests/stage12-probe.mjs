// Playwright serialises this function into the disposable Trace page.
// Only the original arguments to observe() determine the lead.
export function installActionProbe() {
  const factory = globalThis.ActionCheck;
  if (typeof factory?.create !== "function") throw Error("Trace action check not loaded");
  const originals = new Map();
  const originalNow = Date.now;
  let armed = false, bucket = null, clocks = null;

  // Sample once, after the original decision. The estimate may have advanced
  // since receipt. Its order is diagnostic only, even if the clocks disagree.
  function sampleOrder(received, start) {
    try {
      const sample = Math.floor(performance.timeOrigin + performance.now());
      if (!Number.isFinite(sample)) return "unavailable";
      if (sample < received) return "before-receipt";
      if (sample === received) return "at-receipt";
      if (sample < start) return "between";
      return sample === start ? "at-start" : "after-start";
    } catch { return "unavailable"; }
  }

  globalThis.ActionCheck = Object.freeze({
    ...factory,
    create(...args) {
      const check = factory.create(...args);
      const observe = check.observe;
      originals.set(check, observe);
      check.observe = function(id, start, received) {
        const result = observe.call(this, id, start, received);
        if (armed && !bucket && Number.isFinite(start) && Number.isFinite(received)) {
          const time = Math.floor(start), lead = time - received;
          if (lead > 0) {
            bucket = lead === 1 ? "1ms" : lead <= 5 ? "2-5ms" :
              lead <= 20 ? "6-20ms" : "over20ms";
            clocks = {wall:Date.now === originalNow ? "original" : "replaced",
              monotonic:sampleOrder(received, time)};
          }
        }
        return result;
      };
      return check;
    }
  });
  return {
    begin() { armed = true; bucket = clocks = null; },
    finish() { armed = false; return bucket; },
    get clocks() { return clocks; },
    get originalClock() { return Date.now === originalNow; },
    restore() {
      armed = false;
      bucket = clocks = null;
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
  const originalNow = Date.now;
  let active, attempted, diagnostic = null, originalNetwork;

  // Playwright serialises this function by itself. As in installActionProbe,
  // sample only after the original decision, without changing the verdict.
  function sampleOrder(received, start) {
    try {
      const sample = Math.floor(performance.timeOrigin + performance.now());
      if (!Number.isFinite(sample)) return "unavailable";
      if (sample < received) return "before-receipt";
      if (sample === received) return "at-receipt";
      if (sample < start) return "between";
      return sample === start ? "at-start" : "after-start";
    } catch { return "unavailable"; }
  }

  function detach() {
    if (active) active.network = originalNetwork;
    active = originalNetwork = diagnostic = null;
  }
  globalThis.TraceLog = Object.freeze({
    ...factory,
    create(options) {
      if (!options.repeat) return factory.create(options);
      detach();
      let received;
      const log = factory.create({...options, requestNow() {
        // Use the same reading as passFor. A later Date.now() could miss
        // a one-tick lead, particularly on a busy Windows runner.
        const now = Date.now();
        if (active === log) received = now;
        return now;
      }});
      active = log;
      const network = originalNetwork = log.network;
      log.network = function(details, phase) {
        const hadFuture = log.futureStart;
        try {
          const added = network.call(this, details, phase);
          if (!hadFuture && log.futureStart) {
            const start = Math.floor(details.timeStamp), lead = start - received;
            if (!Number.isFinite(lead) || lead <= 0) throw Error("Invalid repeat timing diagnostic");
            diagnostic = {
              lead:lead === 1 ? "1ms" : lead <= 5 ? "2-5ms" : lead <= 20 ? "6-20ms" : "over20ms",
              wall:Date.now === originalNow ? "original" : "replaced",
              monotonic:sampleOrder(received, start)
            };
          }
          return added;
        } finally { received = undefined; }
      };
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
    diagnostic() {
      return active?.futureStart ? {...diagnostic} : null;
    },
    restore() {
      globalThis.TraceLog = factory;
      detach();
    }
  };
}
