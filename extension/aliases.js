(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const element = (type, text) => {
    const el = document.createElement(type);
    if (text) el.textContent = text;
    return el;
  };
  const displayDate = value => new Date(value + "T12:00:00").toLocaleDateString("en-AU",
    { year: "numeric", month: "short", day: "numeric" });

  let matched, pending, busy = false, refreshPending = false, lookup = 0, review = 0;
  const changes = new BroadcastChannel("transparency-engine-alias-change");

  function forgetReceipt() {
    review++;
    $("aliasReceipt").value = "";
    $("receiptReview").replaceChildren();
    $("forgetReceipt").hidden = true;
  }

  function clearMatch() {
    lookup++;
    discardDraft();
    forgetReceipt();
    matched = null;
    $("match").textContent = "";
    $("chronology").replaceChildren();
    $("result").hidden = true;
    $("note").reset();
  }

  function showMatch(match) {
    matched = match;
    $("match").textContent = "Saved for " + match.site + " on " + displayDate(match.saved);
    $("date").max = $("date").value = AliasBook.today();
    $("review").hidden = !match.senders.length;
    for (const { sender, first, last, count } of match.senders) {
      const item = element("li");
      const dates = count === 1 ? "1 note · " + displayDate(first) :
        count + " notes · " + displayDate(first) + " to " + displayDate(last);
      item.append(element("strong", sender), element("span", dates +
        (first < match.saved ? " · First note predates this saved mapping" : "")));
      $("chronology").append(item);
    }
    $("result").hidden = false;
    $("match").focus();
    $("result").scrollIntoView({ block: "nearest" });
  }

  // Use only the presence of notes to choose the questions. No alias, site,
  // sender, date or receipt data is copied into the editable text.
  function requestText(hasNotes) {
    return [
      "Hello privacy team,",
      "Please provide a copy of the personal information you hold about me for [site or service]. My reference is [account ID or email alias].",
      "How did you obtain and use this information? If recorded, who accessed or received it, when and for what purpose?",
      hasNotes && "I received an email on [date] showing [sender domain]. Was it from you or a provider acting for you?",
      "Please explain any gaps and how I can verify my identity securely if needed.",
      "Thank you"
    ].filter(Boolean).join("\n\n");
  }

  function discardDraft() {
    $("draftText").value = "";
    $("copyHint").textContent = "";
    if ($("draftDialog").open) $("draftDialog").close();
  }

  $("draftRequest").onclick = () => {
    if (!matched || $("draftDialog").open) return;
    $("draftText").value = requestText(matched.senders.length > 0);
    $("draftText").setSelectionRange(0, 0);
    $("draftDialog").showModal();
  };
  $("selectDraft").onclick = () => {
    const text = $("draftText");
    text.focus();
    text.select();
    $("copyHint").textContent = text.value ?
      "Use your browser’s Copy command. Closing this draft cannot clear your clipboard." : "Enter text to select.";
  };
  $("draftText").oninput = () => { $("copyHint").textContent = ""; };
  $("discardDraft").onclick = discardDraft;
  $("draftDialog").onclose = () => {
    // Escape can close the dialog without the button. Ignore a late close
    // event if the user has already started another draft.
    if (!$("draftDialog").open) discardDraft();
  };

  function showComparison({ matches, gaps }) {
    const panel = $("receiptReview");
    const total = matches.length === 1 ? "1 exact sender match" : matches.length + " exact sender matches";
    panel.replaceChildren(element("strong", "Signature verified · " + total + " by hostname"),
      element("p", "The signature matches the key in the file. Compare its fingerprint with a trusted copy to check the origin."));
    if (gaps) panel.append(element("p", "The receipt reports gaps in coverage."));
    for (const { sender, noteDate, firstRequest, rows, outcomes } of matches) {
      const item = element("div");
      item.className = "observation";
      const date = new Date(firstRequest).toLocaleDateString("en-AU", {year:"numeric", month:"short", day:"numeric"});
      const counts = Object.entries(outcomes).map(([name, n]) => n + " " + name).join(" · ");
      item.append(element("strong", sender),
        element("small", "Earliest request in file " + date + " · First sender note " + displayDate(noteDate)),
        element("small", counts + " · Receipt " + (rows.length === 1 ? "row " : "rows ") + rows.join(", ")));
      panel.append(item);
    }
    panel.append(element("p", matches.length
      ? "Dates use local time. The same hostname and even a completed request cannot establish delivery of the alias, the sender’s identity or your consent."
      : "No exact overlap here. Mail services can use other hosts, and a receipt covers only part of a visit."));
  }

  $("dismiss").onclick = () => { clearMatch(); $("recipient").focus(); };
  $("forgetReceipt").onclick = () => { forgetReceipt(); $("compareReceipt").focus(); };
  $("compareReceipt").onclick = () => $("aliasReceipt").click();
  $("aliasReceipt").onchange = async () => {
    const file = $("aliasReceipt").files[0];
    if (!file) return;
    forgetReceipt();
    if (!matched?.senders.length) return;
    // A slow verification must never resurrect a closed or replaced review.
    const current = review;
    $("forgetReceipt").hidden = false;
    $("receiptReview").textContent = "Checking file on this device…";
    try {
      const result = await AliasBook.compareReceipt(matched, file);
      if (current === review) showComparison(result);
    } catch (error) {
      if (current === review) $("receiptReview").textContent = error instanceof AliasBook.BookError ?
        error.message : "Could not check this receipt. Recheck the alias and try again.";
    }
  };

  async function run(action) {
    if (busy) return;
    // Initial IndexedDB setup can outlast form entry. Keep the submit
    // controls unavailable until the book can accept another operation.
    busy = $("save").disabled = $("check").disabled = $("addNote").disabled = true;
    $("notice").hidden = true;
    $("status").textContent = "";
    try {
      await action();
    } catch (error) {
      $("notice").textContent = error instanceof AliasBook.BookError ? error.message :
        "Could not access local alias records. Check browser storage and reload this page.";
      $("notice").hidden = false;
      $("notice").scrollIntoView({ block: "nearest" });
    } finally {
      busy = $("save").disabled = $("check").disabled = $("addNote").disabled = false;
      if (refreshPending) {
        refreshPending = false;
        run(refresh);
      }
    }
  }

  function confirm(title, description, action) {
    pending = action;
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = description;
    $("confirmDialog").showModal();
  }

  async function refresh() {
    const { rows, version } = await AliasBook.list();
    $("empty").hidden = Boolean(rows.length);
    $("clear").hidden = !rows.length;
    $("clear").onclick = () => confirm("Clear all saved aliases?",
      "This removes every saved mapping, note and the local comparison key from this profile.",
      () => AliasBook.clear(version));
    $("records").replaceChildren();
    for (const { site, saved, notes } of rows) {
      const item = element("li");
      const line = element("div");
      line.className = "line";
      const name = element("div");
      name.append(element("strong", site), element("small", "Saved " + displayDate(saved)));
      const remove = element("button", "Remove");
      remove.setAttribute("aria-label", "Remove " + site);
      remove.onclick = () => confirm("Remove " + site + "?", "This also removes its notes from this profile.",
        () => AliasBook.remove(site, version));
      line.append(name, remove);
      item.append(line);
      notes.forEach(({ sender, date }, index) => {
        const row = element("div");
        row.className = "observation line";
        const forget = element("button", "Remove note");
        forget.setAttribute("aria-label", "Remove note for " + sender + " on " + displayDate(date));
        forget.onclick = () => confirm("Remove note?", site + " · " + sender + " · " + displayDate(date),
          () => AliasBook.remove(site, version, index));
        row.append(element("span", "Reported sender · " + sender + " · " + displayDate(date)), forget);
        item.append(row);
      });
      $("records").append(item);
    }
    return version;
  }

  async function updated(message, next) {
    clearMatch();
    const current = lookup;
    changes.postMessage("changed");
    const version = await refresh();
    $("status").textContent = message;
    $("status").scrollIntoView({ block: "nearest" });
    if (next && lookup === current && next.version === version) showMatch(next);
  }

  $("register").onsubmit = event => {
    event.preventDefault();
    run(async () => {
      clearMatch();
      const saving = AliasBook.save($("site").value, $("alias").value);
      $("alias").value = "";
      const site = await saving;
      $("register").reset();
      await updated("Alias saved for " + site + ".");
    });
  };

  $("recipient").oninput = clearMatch;
  $("lookup").onsubmit = event => {
    event.preventDefault();
    run(async () => {
      clearMatch();
      const current = lookup;
      const checking = AliasBook.check($("recipient").value);
      $("recipient").value = "";
      const match = await checking;
      if (lookup !== current) return;
      if (!match) {
        $("status").textContent = "No match in this profile. Check the exact spelling and capitalisation.";
        $("status").scrollIntoView({ block: "nearest" });
        return;
      }
      showMatch(match);
    });
  };

  $("note").onsubmit = event => {
    event.preventDefault();
    if (!matched) return;
    run(async () => {
      const previous = matched;
      const next = await AliasBook.addNote(previous, $("sender").value, $("date").value);
      await updated("Note saved for " + previous.site + ".", matched === previous ? next : null);
    });
  };

  $("cancel").onclick = () => $("confirmDialog").close();
  $("confirmDialog").onclose = () => {
    pending = null;
    $("confirmTitle").textContent = "";
    $("confirmText").textContent = "";
  };
  $("confirm").onclick = () => {
    const action = pending;
    $("confirmDialog").close();
    if (action) run(async () => {
      await action();
      $("register").reset();
      $("lookup").reset();
      await updated("Removed from this browser.");
    });
  };
  if (history.length > 1) {
    $("back").hidden = false;
    $("back").onclick = () => history.back();
  }

  // Another tab may delete the mapping while the recipient check is running.
  changes.onmessage = () => {
    clearMatch();
    if (busy) refreshPending = true;
    else run(refresh);
  };
  addEventListener("pagehide", () => {
    $("register").reset();
    $("lookup").reset();
    clearMatch();
  });
  addEventListener("pageshow", event => { if (event.persisted) run(refresh); });
  run(refresh);
})();
