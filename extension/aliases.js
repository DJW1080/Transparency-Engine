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

  let matched, pending, busy = false;
  const changes = new BroadcastChannel("transparency-engine-alias-change");

  function clearMatch() {
    matched = null;
    $("match").textContent = "";
    $("result").hidden = true;
    $("note").reset();
  }

  async function run(action) {
    if (busy) return;
    busy = true;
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
      busy = false;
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
  }

  async function updated(message) {
    clearMatch();
    changes.postMessage("changed");
    await refresh();
    $("status").textContent = message;
    $("status").scrollIntoView({ block: "nearest" });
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
      const checking = AliasBook.check($("recipient").value);
      $("recipient").value = "";
      matched = await checking;
      if (!matched) {
        $("status").textContent = "No match in this profile. Check the exact spelling and capitalisation.";
        $("status").scrollIntoView({ block: "nearest" });
        return;
      }
      $("match").textContent = "Saved for " + matched.site + " on " + displayDate(matched.saved);
      $("date").max = $("date").value = AliasBook.today();
      $("result").hidden = false;
      $("match").focus();
      $("result").scrollIntoView({ block: "nearest" });
    });
  };

  $("note").onsubmit = event => {
    event.preventDefault();
    if (!matched) return;
    run(async () => {
      await AliasBook.addNote(matched, $("sender").value, $("date").value);
      await updated("Note saved for " + matched.site + ".");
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

  changes.onmessage = () => run(async () => {
    clearMatch();
    await refresh();
  });
  addEventListener("pagehide", () => {
    $("register").reset();
    $("lookup").reset();
    clearMatch();
  });
  addEventListener("pageshow", event => { if (event.persisted) run(refresh); });
  run(refresh);
})();
