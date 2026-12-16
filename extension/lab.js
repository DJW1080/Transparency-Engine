(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const buttons = document.querySelectorAll("#cases button");
  const labels = {
    follows: "The match follows the field",
    fixed: "The match stays at A",
    absent: "No request was built",
    unknown: "Connection unknown",
    literal: "Address followed the changes",
    sha256: "SHA-256 followed the changes",
    variable: "Baseline varied",
    inconclusive: "Inconclusive"
  };
  const examples = {
    query: [
      "The script reads the field and puts its value in a URL parameter.",
      "The request changed to B and returned to A. Try Independent copy to see why a single match can mislead."
    ],
    independent: [
      "The script reads the field, then builds the URL from a separate copy of A.",
      "Even when the field changes to B, the request still uses A. Seeing the field read alone would miss this distinction."
    ],
    variable: [
      "The script hashes the address on the second pass only.",
      "The first two inputs are identical, yet the second match is a hash. Passes 1, 3 and 5 alone would hide this variation. Check the baseline before linking a change to the field."
    ],
    digest: [
      "The script hashes the field with SHA-256 and puts the hash in the URL.",
      "The lab recognised the hashes by calculating them from both test addresses. Even when the original address is absent, a repeatable hash can link requests."
    ],
    post: [
      "The script puts the field in a plain-text POST body. The URL contains no marker.",
      "The lab can inspect the POST bodies it built. Live Trace skips request bodies, so it would miss these matches."
    ],
    noRead: [
      "The script puts a separate copy of A in each URL without reading the field.",
      "Trials 1 and 3 happen to match the field. Here the value came from elsewhere, even though the address was identical."
    ],
    readOnly: [
      "The script reads the field and stops.",
      "A field read can be local. It gives no evidence of a transfer by itself."
    ],
    unrelated: [
      "The script reads the field, then puts unrelated text in each URL.",
      "We know the text was unrelated because we built this example. The matcher can only say it found no known marker. Try Unknown encoding for the same result with a different cause."
    ],
    otherEncoding: [
      "The script encodes the field as Base64. The lab deliberately checks only plain values and SHA-256 hashes.",
      "The URLs contain a transformed version of the field in all three trials. The matcher misses it every time. An unknown result leaves that possibility open."
    ]
  };
  let selected = "query", rows, runCount = 0, generation = 0;

  function show() {
    const { trials, result } = rows[selected];
    const [action, explanation] = examples[selected];
    const bodyHidden = selected === "post" && !$("checkBody").checked;
    for (const button of buttons) {
      button.hidden = !Object.hasOwn(rows, button.dataset.case);
      const active = button.dataset.case === selected;
      button.setAttribute("aria-pressed", String(active));
      if (active) $("title").textContent = button.textContent;
    }
    $("action").textContent = action;
    $("bodyOption").hidden = selected !== "post";
    for (const id of ["passHead", "inputRow", "reads", "method", "matched"]) {
      const row = $(id);
      row.replaceChildren(row.cells[0]);
    }
    trials.forEach((trial, index) => {
      const header = document.createElement("th");
      header.scope = "col";
      header.textContent = index + 1;
      $("passHead").append(header);
      $("inputRow").insertCell().textContent = trial.input ?? "ABA"[index];
      $("reads").insertCell().textContent = trial.reads ? "Yes" : "No";
      $("method").insertCell().textContent = trial.method ?? "None";
      const cell = $("matched").insertCell();
      if (bodyHidden && trial.input) {
        cell.textContent = "—";
        cell.setAttribute("aria-label", "Body unchecked");
        return;
      }
      const text = trial.encoding === "SHA-256" ? "Hash " + trial.match : trial.match;
      cell.textContent = text || (bodyHidden ? "Unchecked" : trial.method ? "Unknown" : "N/A");
      cell.classList.toggle("found", Boolean(trial.match));
    });
    $("finding").dataset.result = result;
    $("result").textContent = labels[result];
    const controlledQuery = selected === "query" && result === "literal";
    $("explanation").textContent = bodyHidden ?
      "Live Trace skips request bodies. Enable the lab check to reveal what the synthetic requests contain." :
      controlledQuery ?
        "Both baseline requests matched A. The next two matched B and the last returned to A. Try Varying baseline to see how three passes could miss a change." :
        explanation;
  }

  async function run() {
    const current = ++generation;
    const baseline = $("baselineMode").checked;
    $("run").disabled = $("checkBody").disabled = true;
    try {
      const next = await FlowLab.run($("checkBody").checked, baseline ? "baseline" : "quick");
      if (current !== generation) return;
      rows = next;
      $("experiment").classList.toggle("baseline", baseline);
      $("intro").textContent = baseline ?
        "Use A twice to check the baseline, switch to B twice, then return to A." :
        "Change a test email from A to B and back to A. Which requests change with it?";
      show();
      $("experiment").hidden = false;
      const count = Object.keys(rows).length;
      $("status").textContent = "Run " + ++runCount + " · " + count + " cases · " +
        count * rows.query.trials.length + " trials · 0 requests sent";
    } catch {
      if (current !== generation) return;
      $("experiment").hidden = true;
      $("status").textContent = "The lab could not complete the test. Try running it again from the extension.";
    } finally {
      if (current === generation) $("run").disabled = $("checkBody").disabled = false;
    }
  }
  for (const button of buttons) {
    button.onclick = () => {
      selected = button.dataset.case;
      show();
    };
  }
  $("run").onclick = $("checkBody").onchange = run;
  $("quickMode").onchange = $("baselineMode").onchange = () => {
    $("experiment").hidden = true;
    selected = "query";
    $("checkBody").checked = false;
    run();
  };
  $("baselineMode").checked = $("baselineMode").defaultChecked;
  $("checkBody").checked = false;
  run();
})();
