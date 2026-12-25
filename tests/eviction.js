// Playwright serialises this function into the disposable loopback page.
// Marionette runs the same source. Keep page data out of every failure.
async function evictionBurst(count) {
  async function hit() {
    const signal = AbortSignal.timeout(5000);
    let response;
    try { response = await fetch("/hits", {cache:"no-store", signal}); }
    catch { return signal.aborted ? "timeout" : "fetch"; }
    if (response.status !== 200) return "status";
    try {
      if (!/^\d+$/.test(await response.text())) return "body";
    } catch { return signal.aborted ? "timeout" : "body"; }
    return null;
  }
  for (let i = 0; i < count; i += 4) {
    const batch = await Promise.all(Array.from({length:Math.min(4, count - i)}, hit));
    const failure = batch.find(Boolean);
    if (failure) return failure;
  }
  return null;
}

// Playwright's action timeout does not bound evaluate() itself.
async function runBurst(page, count) {
  let timer;
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve("timeout"), 20000); });
    const result = await Promise.race([page.evaluate(evictionBurst, count), timeout]);
    return [null, "fetch", "status", "body", "timeout"].includes(result) ? result : "driver";
  } catch {
    return "driver";
  } finally { clearTimeout(timer); }
}

// A prior timing or identity warning may precede the discard count.
function retainedRows({retained, dropped}) {
  const gaps = document.querySelector("#gaps");
  const lost = gaps.textContent.match(/(?:^|\s)(\d+) older entries were discarded\.(?:\s|$)/);
  return document.querySelector("#counts").textContent === retained + " requests" &&
    document.querySelectorAll("#events .request").length === retained &&
    (dropped ? !gaps.hidden && lost?.[1] === String(dropped) : !gaps.textContent.includes("discarded"));
}

function repeatEvidence({links, verdict, dropped}) {
  const headings = document.querySelectorAll("#repeatResults h3");
  const buttons = document.querySelectorAll("#repeatResults button");
  const remaining = links.slice(dropped);
  let expected = dropped ? "Inconclusive" : verdict;
  if (!dropped && verdict !== "Inconclusive") {
    const gaps = document.querySelector("#gaps");
    // Only the fill can introduce a timing warning before the first loss.
    // A warning in the original three passes still fails the clean exercise.
    if (!gaps.hidden && gaps.textContent === "A request start arrived late or its timing was uncertain.") {
      if (document.querySelector("#counts").textContent !== "200 requests" ||
          document.querySelectorAll("#events .request").length !== 200) return false;
      expected = "Inconclusive";
    }
  }
  return links.length === 3 && headings.length === 1 && headings[0].textContent === expected &&
    buttons.length === remaining.length && remaining.every((label, i) =>
      !buttons[i].disabled && buttons[i].textContent === label);
}

if (typeof module !== "undefined") {
  module.exports = evictionBurst;
  module.exports.runBurst = runBurst;
  module.exports.retainedRows = retainedRows;
  module.exports.repeatEvidence = repeatEvidence;
}
