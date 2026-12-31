// Inspector only. Neither source nor the derived comparison is saved here.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const labels = {changed:"Changed", onlyA:"Only in A", onlyB:"Only in B", same:"Same recorded counts and outcomes"};
  const withRepeat = {...labels, changed:"Changed in B", onlyA:"Absent in B", varied:"Baseline varied"};
  const sourceName = side => side === "Repeat" ? "Repeat of A" : "Receipt " + side;
  const inExtension = SnapshotHistory.extension(location.protocol);

  function create({make, fmt, evidence, readFile, checkSavedSource, onOpen}) {
    let source, sourceId, second, generation = 0, panelId = 0, expiry, checkInputs;
    const picker = $("compareSaved");
    const baseline = $("baselineSaved");
    const repeatPanel = $("repeatBaseline");
    const panel = $("comparisonPanel");
    const result = $("comparisonResult");
    const toggle = $("compareToggle");

    function clearResult() {
      result.hidden = true;
      result.classList.remove("withRepeat");
      $("baselineGuide").hidden = true;
      $("comparisonError").hidden = true;
      $("comparisonRefs").open = false;
      $("includeSame").checked = false;
      $("includeSame").onchange = null;
      for (const id of ["comparisonStatus", "comparisonError", "comparisonRows", "comparisonSources",
        "comparisonWarnings", "comparisonSummary", "comparisonKeys", "noChanges"]) $(id).replaceChildren();
    }

    function resetSecond() {
      second = null;
      repeatPanel.hidden = true;
      repeatPanel.open = false;
      baseline.value = $("baselineFile").value = "";
      $("removeBaseline").hidden = $("useBaseline").disabled = true;
    }

    function close() {
      panelId++;
      generation++;
      clearTimeout(expiry);
      checkInputs = null;
      panel.hidden = true;
      toggle.hidden = $("singleReceipt").hidden = false;
      toggle.setAttribute("aria-expanded", "false");
      resetSecond();
      picker.replaceChildren();
      baseline.replaceChildren();
      $("compareFile").value = "";
      $("compareHistory").hidden = $("baselineHistory").hidden = true;
      clearResult();
    }

    function error(message) {
      clearResult();
      $("comparisonError").textContent = message;
      $("comparisonError").hidden = false;
    }

    function updateBaselineChoices() {
      let available = false;
      for (const option of baseline.options) {
        if (!option.value) continue;
        option.disabled = option.dataset.checkpoint === second?.checkpoint;
        if (!option.disabled) available = true;
      }
      $("baselineHistory").hidden = !available;
    }

    async function open() {
      if (!source) return;
      close();
      onOpen();
      const active = panelId;
      panel.hidden = false;
      $("singleReceipt").hidden = toggle.hidden = true;
      toggle.setAttribute("aria-expanded", "true");
      $("comparisonTitle").focus();
      if (!inExtension) return;
      try {
        const rows = await SnapshotHistory.list();
        if (active !== panelId) return;
        let others = rows.filter(r => r.site && Number.isSafeInteger(r.id) && Number.isFinite(r.expires) &&
          r.checkpoint !== source.checkpoint &&
          Policy.canonicalHost(r.site) === Policy.canonicalHost(source.snapshot.site));
        if (!others.length) return;
        for (const menu of [picker,baseline]) {
          menu.add(new Option("Choose from local history", ""));
          for (const {id, issuedAt, checkpoint} of others) {
            const option = new Option("#" + id + " · " + fmt(issuedAt) + " UTC", id);
            option.dataset.checkpoint = checkpoint;
            menu.add(option);
          }
        }
        $("compareHistory").hidden = false;
        $("useComparison").disabled = true;
        // Selection and panel lifetime are independent. Do not clear an
        // unrelated file comparison when a saved option disappears.
        function prune(saved) {
          if (active !== panelId) return;
          clearTimeout(expiry);
          const now = Date.now();
          let next = Infinity;
          others = others.filter(row => {
            const expired = row.expires <= now;
            if (!expired && (saved === undefined || saved?.some(r => r.id === row.id &&
                r.checkpoint === row.checkpoint && r.expires === row.expires))) {
              next = Math.min(next, row.expires);
              return true;
            }
            const reason = expired ? "expired" : saved ? "was removed or changed" : "could not be checked";
            if (Number(picker.value) === row.id) {
              generation++;
              picker.value = "";
              resetSecond();
              error("Receipt B " + reason + ". Choose another signed receipt.");
              $("useComparison").disabled = true;
            } else if (Number(baseline.value) === row.id) {
              generation++;
              baseline.value = "";
              error("The repeat " + reason + ". Choose another receipt or remove the repeat.");
              $("useBaseline").disabled = true;
            }
            picker.querySelector('option[value="' + row.id + '"]')?.remove();
            baseline.querySelector('option[value="' + row.id + '"]')?.remove();
            return false;
          });
          updateBaselineChoices();
          $("compareHistory").hidden = !Number.isFinite(next);
          if (Number.isFinite(next)) expiry = setTimeout(prune, Math.min(86400000, next - now));
          else checkInputs = null;
        }
        checkInputs = prune;
        // List verification may have overlapped a change notification.
        await checkSavedSource();
      } catch {
        if (active === panelId && result.hidden) $("comparisonStatus").textContent = "History unavailable. You can still choose a file.";
      }
    }

    function summary(record, side, n) {
      const {snapshot, issuedAt, checkpoint, fingerprint} = record;
      const box = make("div");
      box.append(make("strong", sourceName(side) + " · " + n + (n === 1 ? " request" : " requests")),
        make("span", [snapshot.browser, snapshot.mode, fmt(issuedAt) + " UTC"].filter(Boolean).join(" · ")));
      $("comparisonSources").append(box);
      const keys = make("div");
      keys.append(make("strong",sourceName(side)), make("p","Fingerprint"), make("code", fingerprint),
        make("p","Checkpoint"), make("code", checkpoint));
      $("comparisonKeys").append(keys);
    }

    function showEvidence(container, button, entries, all, side) {
      const old = $("comparisonEvidence");
      if (old) old.remove();
      const block = make("div");
      block.id = "comparisonEvidence";
      const heading = make("h4", sourceName(side) + " · " + entries[0].host);
      heading.tabIndex = -1;
      const back = make("button", "Close rows");
      back.onclick = () => { block.remove(); button.focus(); };
      const title = make("div", undefined, "line");
      title.append(heading, back);
      block.append(title, evidence(entries, all));
      container.append(block);
      heading.focus();
    }

    function groupCard(group, requests) {
      const card = make("article", undefined, "comparisonGroup");
      card.dataset.kind = group.kind;
      const name = make("div");
      const label = requests.Repeat ? withRepeat : labels;
      name.append(make("span", label[group.kind], "changeLabel"), make("strong", group.host),
        make("small", group.method + " · " + group.type.replaceAll("_", " ")));
      if (requests.Repeat) {
        const company = RequestInspector.company(group.host);
        name.append(make("small", company ? "Associated company · " + company.name : "Company unknown"));
      }
      card.append(name);
      for (const side of Object.keys(requests)) {
        const entries = group[side.toLowerCase()];
        const cell = make("div", undefined, "comparisonCount");
        cell.append(make("strong", side + " · " + (entries.length || "None recorded")));
        if (entries.length) {
          const outcomes = new Map();
          for (const entry of entries) {
            const label = RequestInspector.outcome(entry);
            outcomes.set(label, (outcomes.get(label) || 0) + 1);
          }
          const notes = [...outcomes].map(([label,n]) => (n > 1 ? n + " × " : "") + label);
          cell.append(make("small", notes.join(" / ")));
          const button = make("button", RequestEvidence.sourceRows(entries.map(e => e.row)));
          button.dataset.side = side;
          button.setAttribute("aria-label", sourceName(side) + " · " + group.host + " · " + button.textContent);
          button.onclick = () => showEvidence(card, button, entries, requests[side], side);
          cell.append(button);
        }
        card.append(cell);
      }
      return card;
    }

    function display({groups, warnings}, a, b, repeat) {
      const records = repeat ? {A:a, Repeat:repeat, B:b} : {A:a, B:b};
      const requests = {};
      for (const [side, record] of Object.entries(records)) {
        requests[side] = RequestInspector.summarise(record.snapshot).requests;
        summary(record, side, requests[side].length);
      }
      result.classList.toggle("withRepeat", Boolean(repeat));
      $("baselineGuide").hidden = !repeat;
      const gaps = $("comparisonWarnings");
      for (const warning of warnings) gaps.append(make("li", warning));
      gaps.hidden = !warnings.length;
      const count = kind => groups.filter(group => group.kind === kind).length;
      $("comparisonSummary").textContent = repeat ?
        (count("changed") + count("onlyA") + count("onlyB")) + " different in B · " +
        count("varied") + " varied at baseline" :
        count("changed") + " changed · " + count("onlyA") + " only in A · " + count("onlyB") + " only in B";
      const include = $("includeSame");
      include.parentElement.hidden = !count("same");
      include.onchange = () => {
        const visible = groups.filter(g => g.kind !== "same" || include.checked);
        $("comparisonRows").replaceChildren(...visible.map(g => groupCard(g, requests)));
        $("noChanges").hidden = visible.length > 0;
        $("noChanges").textContent = groups.length ?
          "Same recorded counts and outcomes. Other details may differ. Show matching groups to inspect the rows." : "No request rows were recorded.";
      };
      include.onchange();
      result.hidden = false;
      $("comparisonStatus").textContent = (repeat ? "All three" : "Both") +
        " signatures match their included keys. Counts use the full receipts, regardless of filters.";
      $("comparisonSummary").focus();
    }

    // Re-read every history selection on each comparison, including when
    // adding or removing a repeat. Closing or replacing B drops the repeat.
    async function compare(readB, readRepeat) {
      if (!source || panel.hidden || (!readB && !second)) return;
      const active = ++generation;
      if (readB) resetSecond();
      $("removeBaseline").hidden = !readRepeat;
      clearResult();
      $("comparisonStatus").textContent = readRepeat ? "Checking all three receipts…" : "Checking both receipts…";
      try {
        const id = Number(picker.value);
        const [a,b,repeat] = await Promise.all([
          sourceId ? SnapshotHistory.read(sourceId) : source,
          readB ? readB() : id ? SnapshotHistory.read(id) : second.record,
          readRepeat?.()
        ]);
        if (active !== generation) return;
        if (source.checkpoint !== a.checkpoint || (!readB && second.checkpoint !== b.checkpoint) ||
            (id && picker.selectedOptions[0]?.dataset.checkpoint !== b.checkpoint) ||
            (baseline.value && baseline.selectedOptions[0]?.dataset.checkpoint !== repeat?.checkpoint)) throw new Error();
        const data = await ReceiptComparison.compare(a,b,repeat);
        if (active !== generation) return;
        if (sourceId || id || baseline.value) await checkSavedSource();
        if (active !== generation) return;
        second = {checkpoint:b.checkpoint, record:id ? null : b};
        updateBaselineChoices();
        repeatPanel.hidden = false;
        display(data, a, b, repeat);
      } catch (err) {
        if (active === generation) error(err instanceof ReceiptComparison.ComparisonError ? err.message :
          "Could not check the receipts. Use an original signed JSON file up to 2 MB or reopen local history.");
      }
    }

    toggle.onclick = open;
    $("closeComparison").onclick = () => { close(); toggle.focus(); };
    $("chooseComparison").onclick = () => $("compareFile").click();
    $("compareFile").onchange = () => {
      const file = $("compareFile").files[0];
      $("compareFile").value = "";
      if (!file) return;
      picker.value = "";
      $("useComparison").disabled = true;
      compare(() => readFile(file));
    };
    picker.onchange = () => {
      generation++;
      resetSecond();
      clearResult();
      $("useComparison").disabled = !picker.value;
    };
    $("useComparison").onclick = () => {
      const id = Number(picker.value);
      if (inExtension && id) compare(() => SnapshotHistory.read(id));
    };
    $("chooseBaseline").onclick = () => $("baselineFile").click();
    $("baselineFile").onchange = () => {
      const file = $("baselineFile").files[0];
      $("baselineFile").value = "";
      if (!file) return;
      baseline.value = "";
      $("useBaseline").disabled = true;
      compare(null, () => readFile(file));
    };
    baseline.onchange = () => {
      generation++;
      clearResult();
      $("removeBaseline").hidden = false;
      $("useBaseline").disabled = !baseline.value;
    };
    $("useBaseline").onclick = () => {
      const id = Number(baseline.value);
      if (inExtension && id) compare(null, () => SnapshotHistory.read(id));
    };
    $("removeBaseline").onclick = () => {
      baseline.value = "";
      $("useBaseline").disabled = true;
      compare();
    };
    return {close, reset() { close(); source = sourceId = null; },
      get checkInputs() { return checkInputs; },
      setSource(record,id) { source = record; sourceId = id; }};
  }
  globalThis.ComparisonView = Object.freeze({create});
})();
