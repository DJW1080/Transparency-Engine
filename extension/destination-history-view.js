// The inspector supplies the trusted original. The search keeps references
// only, and re-reads one matching receipt when its evidence is requested.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const plural = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
  const changed = "Saved receipts changed or expired. Choose Find in saved receipts to check again.";
  const storage = "Could not check saved receipts. Check local storage access and try again.";

  function create({make, fmt, evidence, redirectPaths, checkSavedSource}) {
    const panel = $("destinationHistory"), title = $("destinationTitle");
    const status = $("destinationStatus"), results = $("destinationResults"), detail = $("destinationDetail");
    const utc = time => fmt(new Date(time).toISOString()) + " UTC";
    let active, expiry, watching, pendingChange;

    function close() {
      pendingChange = null;
      if (!active) return;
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

    function render(result, source, select) {
      const {checked, total, partial, duplicates, unavailable, sites, matchCount, rowCount} = result;
      if (!total) {
        status.textContent = "No saved receipts in this profile.";
        results.append(make("p", "Close this search and choose Save to history on a live snapshot. Anyone using this browser profile can read saved sites, times and request details."));
        return;
      }
      const coverage = checked + " of " + total + " receipts checked.";
      status.textContent = coverage + (!checked ? " No usable receipts." :
        !matchCount ? " No matching rows in the receipts checked." : "");
      const notes = [];
      if (unavailable) notes.push(unavailable + " unavailable. These saves could not be verified or have unsupported data.");
      if (duplicates) notes.push(plural(duplicates, "duplicate checkpoint") + " skipped. Only the newest verified copy counts.");
      if (partial) notes.push(plural(partial, "checked receipt") + " with partial coverage.");
      warnings(results, notes.concat(result.warnings));
      if (!checked) return;
      const counts = make("div", undefined, "destinationCounts");
      for (const [n, label] of [[matchCount,"matching receipt"], [sites.length,"page hostname"], [rowCount,"matching row"]]) {
        const item = make("div");
        item.append(make("strong", String(n)), " " + label + (n === 1 ? "" : "s"));
        counts.append(item);
      }
      results.append(counts, make("p", "Several saves can include the same request. Rows count attempts and redirect steps. They cannot tell us how many visits you made, who received data or whether sites linked your activity.", "interpretation"));
      if (!matchCount) return;
      for (const {site, matches} of sites) {
        const group = make("div", undefined, "destinationGroup");
        group.append(make("h3", site));
        for (const match of matches) {
          const item = make("div", undefined, "line destinationMatch");
          const text = make("div");
          const origin = match.checkpoint !== source.checkpoint ? "" :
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
      const saved = source.id ? source : null;
      let result;
      panel.hidden = false;
      $("singleReceipt").hidden = true;
      title.textContent = host;
      title.focus();
      status.textContent = "Checking saved receipts… Close to cancel.";
      $("closeDestination").onclick = () => {
        close();
        if (trigger.isConnected) trigger.focus();
        else $("site").focus();
      };

      function invalidate(message) {
        if (signal.aborted) return;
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
          if (!await current()) return;
          detail.hidden = true;
          detail.replaceChildren();
          results.hidden = false;
          status.textContent = summary;
          button.focus();
        };
        const heading = make("h3", site + " · Receipt " + match.id);
        heading.tabIndex = -1;
        detail.append(back, heading, times(match));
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

      try {
        const record = saved ? await SnapshotHistory.read(saved.id) : source.record;
        if (signal.aborted) return;
        const checked = await ReceiptComparison.inspectOne(record);
        if (signal.aborted) return;
        if (checked.checkpoint !== source.checkpoint || !DestinationHistory.matchingRows(host, checked.requests).length) {
          return invalidate(changed);
        }
        result = await SnapshotHistory.findDestination(host, {signal});
        if (signal.aborted) return;
        // The initial read can purge expired records. Its final membership
        // check includes that purge. From here on, withdraw on every change.
        watching = true;
        window.addEventListener("focus", current, {signal});
        document.addEventListener("visibilitychange", () => { if (!document.hidden) current(); }, {signal});
        if (!await current()) return;
        render(result, source, select);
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
