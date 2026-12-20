// The inspector supplies the trusted original. The search keeps references
// only, and re-reads one matching receipt when its evidence is requested.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const plural = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
  const changed = "Saved receipts changed or expired. Reopen local history or choose Find in saved receipts to check again.";
  const storage = "Could not check saved receipts. Check local storage access and try again.";

  function create({make, fmt, evidence, redirectPaths, checkSavedSource, reference, hideHistory}) {
    const panel = $("destinationHistory"), title = $("destinationTitle");
    const status = $("destinationStatus"), results = $("destinationResults"), detail = $("destinationDetail");
    const utc = time => fmt(new Date(time).toISOString()) + " UTC";
    let active, expiry, watching, pendingChange;

    function close() {
      pendingChange = null;
      if (!active) return;
      document.body.classList.remove("discovering");
      active.abort();
      active = null;
      watching = false;
      clearTimeout(expiry);
      panel.hidden = true;
      $("singleReceipt").hidden = results.hidden = false;
      detail.hidden = true;
      $("closeDestination").onclick = null;
      for (const node of [title, status, results, detail]) node.replaceChildren();
    }

    function announce(message) {
      $("historyStatus").textContent = message;
      $("historyStatus").focus();
    }

    async function historyChanged() {
      if (!watching) return checkSavedSource();
      // Withdraw results immediately. The inspector announces a missing source
      // itself, and opening another search cancels the pending retry prompt.
      if (document.body.classList.contains("discovering")) hideHistory();
      close();
      const check = pendingChange = checkSavedSource();
      if (await check && pendingChange === check) announce(changed);
    }

    function warnings(parent, messages) {
      if (!messages.length) return;
      const list = make("ul", undefined, "destinationWarnings");
      for (const text of messages) list.append(make("li", text));
      parent.append(list);
    }

    function times(match) {
      return make("small", "Issued " + utc(match.issued) + " · Expires " + utc(match.expires));
    }

    function provider(host) {
      const box = make("div", undefined, "provider");
      box.append(make("h3", "Who may provide this service"));
      const profile = RequestInspector.company(host);
      if (!profile) {
        box.append(make("p", "No reviewed provider for this hostname. A related name can belong to a different service."));
        return box;
      }
      box.append(make("strong", profile.name), make("p", profile.note),
        make("p", profile.organisation.text),
        make("p", "This is a current directory association. It cannot identify who received an individual request."),
        make("small", "Checked " + profile.checked + " · External sources · "),
        reference(profile), " · ", reference(profile.organisation));
      return box;
    }

    function guide(host, site, entries) {
      const box = make("details", undefined, "guide");
      box.append(make("summary", "How to test on a live page"),
        make("p", "A saved receipt cannot change a live tab. Only test on a page you control."));
      if (entries) {
        const kinds = new Set(entries.map(e => e.method + " " + e.type));
        box.append(make("p", "On " + site + " · " + [...kinds].join(", ")));
      }
      const steps = make("ol");
      for (const step of [
        "Return to the page yourself. Open the shield and choose Find on this page.",
        "Select " + host + " if it appears. Check the page, method and resource type. The guided test uses a GET image.",
        "Review the tab block, check a harmless action, undo and check again. Never repeat a payment or form submission."
      ]) steps.append(make("li", step));
      box.append(steps);
      return box;
    }

    function renderOverview(result, offset, navigate, choose) {
      const {destinations, pageCount} = result;
      title.textContent = "Recurring destinations";
      results.replaceChildren();
      if (!coverage(result)) return;
      if (pageCount < 2) {
        status.textContent += " Save receipts from at least two different page hostnames to check for repeats.";
        return;
      }
      if (!destinations.length) {
        status.textContent += " No destination repeated across page hostnames in the receipts checked.";
        return;
      }
      const end = Math.min(offset + 20, destinations.length);
      status.textContent += " Showing " + (offset+1) + "–" + end + " of " + plural(destinations.length, "destination") + ".";
      results.append(make("p", "Ordered by the number of page hostnames. Two names may belong to one organisation. Overlapping receipts can repeat rows. These counts cannot prove tracking, visits or delivery.", "interpretation"));
      for (const item of destinations.slice(offset, end)) {
        const row = make("div", undefined, "line recurringItem");
        const button = make("button", item.host, "recurringHost");
        const counts = plural(item.pageCount,"page hostname") + " · " + plural(item.matchCount,"receipt") +
          " · " + plural(item.rowCount,"row");
        button.setAttribute("aria-label", item.host + " · " + counts);
        button.onclick = () => choose(item);
        row.append(button, make("span", counts));
        results.append(row);
      }
      if (destinations.length > 20) {
        const nav = make("div", undefined, "line recurringPage");
        for (const [label, next] of [["Previous", offset-20], ["Next", end]]) {
          const button = make("button", label);
          button.disabled = next < 0 || next >= destinations.length;
          button.onclick = () => navigate(next);
          nav.append(button);
        }
        results.append(nav);
      }
    }

    function coverage(result) {
      const {checked, total, partial, duplicates, unavailable} = result;
      if (!total) {
        status.textContent = "No saved receipts in this profile.";
        results.append(make("p", "Close this search and choose Save to history on a live snapshot. Anyone using this browser profile can read saved sites, times and request details."));
        return;
      }
      status.textContent = checked + " of " + total + " receipts checked." + (!checked ? " No usable receipts." : "");
      const notes = [];
      if (unavailable) notes.push(unavailable + " unavailable. These saves could not be verified or have unsupported data.");
      if (duplicates) notes.push(plural(duplicates, "duplicate checkpoint") + " skipped. Only the newest verified copy counts.");
      if (partial) notes.push(plural(partial, "checked receipt") + " with partial coverage.");
      warnings(results, notes.concat(result.warnings));
      return checked;
    }

    function render(result, source, select) {
      const {sites, matchCount, rowCount} = result;
      if (!coverage(result)) return;
      if (!matchCount) status.textContent += " No matching rows in the receipts checked.";
      results.append(make("h3", "What the browser recorded"));
      const counts = make("div", undefined, "destinationCounts");
      for (const [n, label] of [[matchCount,"matching receipt"], [sites.length,"page hostname"], [rowCount,"matching row"]]) {
        const item = make("div");
        item.append(make("strong", String(n)), " " + label + (n === 1 ? "" : "s"));
        counts.append(item);
      }
      results.append(counts, make("p", "Several saves can include the same request. Rows count attempts and redirect steps. They cannot tell us how many visits you made, who received data or whether sites linked your activity.", "interpretation"));
      if (!matchCount) return;
      results.append(provider(result.host), guide(result.host));
      for (const {site, matches} of sites) {
        const group = make("div", undefined, "destinationGroup");
        group.append(make("h3", site));
        for (const match of matches) {
          const item = make("div", undefined, "line destinationMatch");
          const text = make("div");
          const origin = match.checkpoint !== source?.checkpoint ? "" :
            match.id === source.id ? " · Source" : " · Same checkpoint as source";
          text.append(make("strong", "Receipt " + match.id + origin), " · " + RequestEvidence.sourceRows(match.rows), times(match));
          const button = make("button", "View " + plural(match.rows.length, "row"));
          button.setAttribute("aria-label", button.textContent + " in receipt " + match.id + " for " + site);
          button.onclick = () => select(site, match, button);
          item.append(text, button);
          group.append(item);
        }
        results.append(group);
      }
      results.append(make("p", "Local save numbers, expiry and these results are unsigned. Each signature checks only against the key included in that receipt.", "interpretation"));
    }

    async function open(host, source, trigger) {
      close();
      const controller = active = new AbortController();
      const {signal} = controller;
      const discover = !source;
      const saved = source?.id ? source : null;
      document.body.classList.toggle("discovering", discover);
      let result;
      panel.hidden = false;
      $("singleReceipt").hidden = true;
      title.textContent = host || "Recurring destinations";
      title.focus();
      status.textContent = "Checking saved receipts… Close to cancel.";
      $("closeDestination").onclick = () => {
        close();
        if (trigger.isConnected) trigger.focus();
        else $("site").focus();
      };

      function invalidate(message) {
        if (signal.aborted) return;
        if (discover) hideHistory();
        close();
        announce(message);
      }

      function inTime() {
        if (signal.aborted) return false;
        if (!result?.expires || result.expires > Date.now()) return true;
        invalidate(changed);
        return false;
      }

      async function current() {
        if (!inTime()) return false;
        try {
          const state = await SnapshotHistory.validate(result, saved);
          if (signal.aborted) return false;
          if (!state.present) source.withdraw("The source receipt expired or was removed.");
          else if (!state.current) invalidate(changed);
          else return inTime();
        } catch { invalidate(storage); }
        return false;
      }

      function schedule() {
        if (!inTime() || !result.expires) return;
        expiry = setTimeout(schedule, Math.min(86400000, result.expires - Date.now()));
      }

      function showDetail(site, match, button, {entries, allRequests}) {
        const back = make("button", "Back to results");
        back.onclick = async () => {
          back.disabled = true;
          if (!await current()) return;
          detail.hidden = true;
          detail.replaceChildren();
          results.hidden = false;
          status.textContent = summary;
          button.focus();
        };
        const heading = make("h3", site + " · Receipt " + match.id);
        heading.tabIndex = -1;
        detail.append(back, heading, times(match), guide(host, site, entries));
        warnings(detail, match.warnings);
        detail.append(make("p", "Allow records a policy decision. A failed request can still reach a server. A cached response may involve no new transfer. These observations cannot prove delivery.", "interpretation"));
        const refs = make("details");
        refs.append(make("summary", "Check the signature references"),
          make("p", "The signature matches the included key. The save number and expiry are unsigned."),
          make("p", "Checkpoint"), make("code", match.checkpoint),
          make("p", "Signing fingerprint"), make("code", match.fingerprint));
        detail.append(refs);
        redirectPaths(detail, entries, allRequests);
        const table = evidence(entries, allRequests);
        const links = make("div", undefined, "destinationRows");
        for (const row of table.querySelectorAll("tr[data-row]")) {
          row.tabIndex = -1;
          row.id = "destinationRow-" + row.dataset.row;
          const link = make("a", "Row " + row.dataset.row);
          link.href = "#" + row.id;
          link.onclick = async event => {
            event.preventDefault();
            if (await current() && row.isConnected) row.focus();
          };
          links.append(link);
        }
        detail.append(links, make("p", "Scroll the table sideways for all four columns.", "scrollHint"), table);
        status.textContent = plural(entries.length, "matching row") + " in receipt " + match.id + ".";
        heading.focus();
      }

      let summary;
      async function select(site, match, button) {
        if (!inTime() || results.hidden) return;
        summary = status.textContent;
        results.hidden = true;
        detail.hidden = false;
        title.focus();
        status.textContent = "Checking receipt " + match.id + "… Close to cancel.";
        try {
          const data = await SnapshotHistory.readMatch(match.id, match.checkpoint, host, match.rows, {result, signal});
          if (await current()) showDetail(site, match, button, data);
        } catch { invalidate("Could not verify this saved receipt. Check saved receipts again."); }
      }

      // Remove competing actions before yielding. Close stays available.
      async function returnToPage(next, focusHost) {
        results.replaceChildren();
        title.focus();
        if (await current()) showPage(next, focusHost);
      }

      let overview, offset = 0;
      function showPage(next, focusHost) {
        if (!inTime()) return;
        offset = next;
        result = overview;
        host = null;
        renderOverview(result, offset, returnToPage, choose);
        const selected = [...results.querySelectorAll(".recurringHost")].find(b => b.textContent === focusHost);
        (selected || title).focus();
      }

      async function choose(item) {
        if (!inTime() || result !== overview || !results.childElementCount) return;
        results.replaceChildren();
        status.textContent = "Checking saved receipts… Close to cancel.";
        title.focus();
        try {
          const found = await SnapshotHistory.findDestination(item.host, {signal});
          if (!await current()) return;
          if (found.sites.length !== item.pageCount || found.matchCount !== item.matchCount ||
              found.rowCount !== item.rowCount ||
              ["total","checked","partial","duplicates","unavailable"].some(k => found[k] !== overview[k])) {
            return invalidate(changed);
          }
          result = found;
          host = found.host;
          title.textContent = host;
          const back = make("button", "Back to recurring destinations");
          back.id = "backRecurring";
          back.onclick = () => returnToPage(offset, found.host);
          results.append(back);
          render(found, null, select);
          title.focus();
        } catch (error) {
          invalidate(error instanceof SnapshotHistory.HistoryError ? changed : storage);
        }
      }

      try {
        if (discover) {
          overview = result = await SnapshotHistory.recurring({signal});
        } else {
          const record = saved ? await SnapshotHistory.read(saved.id) : source.record;
          if (signal.aborted) return;
          const checked = await ReceiptComparison.inspectOne(record);
          if (signal.aborted) return;
          if (checked.checkpoint !== source.checkpoint || !DestinationHistory.matchingRows(host, checked.requests).length) {
            return invalidate(changed);
          }
          result = await SnapshotHistory.findDestination(host, {signal});
        }
        if (signal.aborted) return;
        // The initial read can purge expired records. Its final membership
        // check includes that purge. From here on, withdraw on every change.
        watching = true;
        window.addEventListener("focus", current, {signal});
        document.addEventListener("visibilitychange", () => { if (!document.hidden) current(); }, {signal});
        if (!await current()) return;
        if (discover) showPage(0);
        else render(result, source, select);
        window.addEventListener("pageshow", current, {signal});
        schedule();
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof SnapshotHistory.HistoryError) {
          if (await current()) invalidate(changed);
        } else if (error instanceof ReceiptComparison.ComparisonError) {
          invalidate("This receipt is viewable in Inspect but cannot start a saved search.");
        } else status.textContent = storage;
      }
    }

    return {open, close, historyChanged};
  }
  globalThis.DestinationHistoryView = Object.freeze({create});
})();
