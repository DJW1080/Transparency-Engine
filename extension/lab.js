(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const buttons = document.querySelectorAll("#cases button");
  const labels = {
    follows: "The match follows the field",
    fixed: "The match stays at A",
    absent: "No request was built",
    unknown: "Connection unknown"
  };
  const examples = {
    query: [
      "The script reads the field and puts its value in a URL parameter.",
      "The middle request changed to B, then the last one returned to A. Try Independent copy to see why a single matching request can mislead."
    ],
    independent: [
      "The script reads the field, then builds the URL from a separate copy of A.",
      "Trial 1 looks just like Field in URL. In trial 2 the field changed to B while the request still used A. The read alone cannot explain the request."
    ],
    digest: [
      "The script hashes the field with SHA-256 and puts the hash in the URL.",
      "The lab recognised the hashes by calculating them from both test addresses. Even when the original address is absent, a repeatable hash can link requests."
    ],
    post: [
      "The script puts the field in a plain-text POST body. The URL contains no marker.",
      "Checking the test body reveals the changing value. This control only applies to these synthetic requests."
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
  let selected = "query", rows, runCount = 0;

  function show() {
    const { trials, result } = rows[selected];
    const [action, explanation] = examples[selected];
    const bodyHidden = selected === "post" && !$("checkBody").checked;
    for (const button of buttons) {
      const active = button.dataset.case === selected;
      button.setAttribute("aria-pressed", String(active));
      if (active) $("title").textContent = button.textContent;
    }
    $("action").textContent = action;
    $("bodyOption").hidden = selected !== "post";
    trials.forEach((trial, index) => {
      const column = index + 1;
      $("reads").cells[column].textContent = trial.reads ? "Yes" : "No";
      $("method").cells[column].textContent = trial.method ?? "None";
      const cell = $("matched").cells[column];
      const text = trial.encoding === "SHA-256" ? "Hash " + trial.match : trial.match;
      cell.textContent = text || (bodyHidden ? "Unchecked" : trial.method ? "Unknown" : "N/A");
      cell.classList.toggle("found", Boolean(trial.match));
    });
    $("finding").dataset.result = result;
    $("result").textContent = labels[result];
    $("explanation").textContent = bodyHidden
      ? "The URL alone cannot establish what is inside the POST body. Enable the check above to compare the synthetic contents."
      : explanation;
  }

  async function run() {
    $("run").disabled = $("checkBody").disabled = true;
    try {
      rows = await FlowLab.run($("checkBody").checked);
      show();
      $("experiment").hidden = false;
      $("status").textContent = "Run " + ++runCount + " · 8 cases · 24 trials · 0 requests sent";
    } catch {
      $("experiment").hidden = true;
      $("status").textContent = "The lab could not complete the test. Try running it again from the extension.";
    } finally {
      $("run").disabled = $("checkBody").disabled = false;
    }
  }
  for (const button of buttons) {
    button.onclick = () => {
      selected = button.dataset.case;
      show();
    };
  }
  $("run").onclick = $("checkBody").onchange = run;
  $("checkBody").checked = false;
  run();
})();
