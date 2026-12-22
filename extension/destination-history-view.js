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

    const observationNames = {
      prepared:"Prepared to send", response:"Response started",
      cache:"Cache reported", noStage:"No send or response signal"
    };
    const limits = {
      completed:"A completed request can have an HTTP error. Check each status in its original row.",
      redirected:"Each redirect step counts separately. Its next destination may differ.",
      cached:"A cached response may involve no new transfer.",
      cancelled:"Cancellation cannot tell us whether any data reached a destination.",
      failed:"A failed request may already have reached a server.",
      unconfirmed:"The browser did not record a final outcome.",
      prepared:"Preparation alone cannot establish transmission.",
      response:"A response can come from an intermediary or a local source.",
      cache:"A cached redirect also counts as a redirect. There may have been no new transfer.",
      noStage:"Neither preparation nor a response start was recorded. Older receipts may lack these fields."
    };

    const size = 20;
    const requestName = group => group.method + " " + group.type.replaceAll("_", " ");

    // The breakdown and comparison follow the same signed positions and
    // restore the same expanded count, page and keyboard focus on return.
    function countControls(result, select, current, initial) {
      const matches = new Map();
      for (const site of result.sites) {
        for (const match of site.matches) matches.set(match.id, match);
      }
      let selected, pending = false;

      function onClick(button, update) {
        button.onclick = async () => {
          if (pending || results.hidden || !results.contains(button)) return;
          pending = true;
          try {
            if (await current() && !results.hidden && results.contains(button)) update();
          } finally { pending = false; }
        };
      }

      function pages(parent, offset, length, noun, go) {
        if (length <= size) return;
        const nav = make("div", undefined, "controls evidencePages");
        nav.append(make("span", (offset+1) + "–" + Math.min(offset+size,length) + " of " + length + " " + noun));
        for (const [label, next] of [["Previous", offset-size], ["Next", offset+size]]) {
          const button = make("button", label + " " + noun);
          button.disabled = next < 0 || next >= length;
          onClick(button, () => go(next));
          nav.append(button);
        }
        parent.append(nav);
      }

      function clearCount() {
        if (!selected) return;
        selected.button.setAttribute("aria-expanded", "false");
        selected.button.removeAttribute("aria-controls");
        selected.links.remove();
        selected = null;
      }

      function showLinks(card, button, info, offset) {
        const {group, section, key, label, refs, side} = info;
        const links = make("div");
        links.id = side ? "pairLinks" : "evidenceLinks";
        const caption = side ? side.toUpperCase() + " · Receipt " + group[side].id + " · " + label : label;
        const heading = make("h5", caption + " · " + plural(refs.length, "row"));
        heading.tabIndex = -1;
        links.append(heading, make("p", limits[key] ?? "Each request and redirect step counts once."));
        const choices = make("div", undefined, "controls");
        for (const ref of refs.slice(offset, offset+size)) {
          const {id, row, outcomeLabel} = ref;
          const link = make("button", "Receipt " + id + " · Row " + row, side ? "pairRef" : "evidenceRef");
          link.onclick = () => {
            if (pending || !results.contains(link)) return;
            const selection = {row, method:group.method, type:group.type, section, key:ref.key ?? key};
            if (side) Object.assign(selection, {side, id:group[side].id, outcomeLabel});
            select(group.site, matches.get(id), link, selection);
          };
          choices.append(link);
        }
        links.append(choices);
        pages(links, offset, refs.length, "rows", next => {
          clearCount();
          showLinks(card, button, info, next);
        });
        selected = {button, links};
        button.setAttribute("aria-expanded", "true");
        button.setAttribute("aria-controls", links.id);
        card.append(links);
        const range = refs.length <= size ? plural(refs.length, "row") :
          "Rows " + (offset+1) + "–" + Math.min(offset+size, refs.length) + " of " + refs.length;
        status.textContent = initial + " " + caption + " · " + range + ".";
        heading.focus();
      }

      function countButton(card, summary, info) {
        const {label, refs, key, group, side} = info;
        const button = make("button");
        button.dataset.bucket = key;
        button.append(label, make("strong", String(refs.length)));
        const prefix = side ? side.toUpperCase() + " · Receipt " + group[side].id + " · " : "";
        button.setAttribute("aria-label", prefix + label + " · " + plural(refs.length, "row") +
          " · " + requestName(group) + " on " + group.site);
        button.setAttribute("aria-expanded", "false");
        onClick(button, () => {
          const collapse = selected?.button === button;
          clearCount();
          if (collapse) {
            status.textContent = summary;
            button.focus();
          } else showLinks(card, button, info, 0);
        });
        return button;
      }
      return {onClick, pages, clearCount, countButton};
    }

    function review(result, select, current) {
      const toggle = make("button", "Review request evidence");
      toggle.id = "reviewEvidence";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", "evidenceReview");
      const panel = make("div");
      panel.id = "evidenceReview";
      panel.hidden = true;
      results.append(toggle, panel);
      const initial = status.textContent;
      const {onClick, pages, clearCount, countButton} = countControls(result, select, current, initial);
      const totals = [];
      for (const [key, label] of RequestInspector.outcomes) {
        const count = result.groups.reduce((sum, group) => sum + group.outcomes[key].length, 0);
        if (count) totals.push(count + " " + label.toLowerCase());
      }
      const overview = new Intl.ListFormat("en-AU").format(totals);

      function groupCard(group, summary) {
        const card = make("div", undefined, "evidenceGroup");
        const title = make("div", undefined, "line");
        title.append(make("h4", group.site), make("span", requestName(group)));
        card.append(title);
        for (const section of ["outcomes", "observations"]) {
          const line = make("div", undefined, "controls evidenceCounts");
          line.append(make("span", section === "outcomes" ? "Browser outcomes" : "Other observations"));
          for (const [key, refs] of Object.entries(group[section])) {
            if (!refs.length) continue;
            const label = RequestInspector.outcomes.get(key) ?? observationNames[key];
            line.append(countButton(card, summary, {group, section, key, label, refs}));
          }
          card.append(line);
        }
        return card;
      }

      function showGroups(offset) {
        clearCount();
        const length = result.groups.length;
        const summary = initial + " Showing " + (length <= size ? "" :
          (offset+1) + "–" + Math.min(offset+size,length) + " of ") + plural(length, "request group") + ".";
        const heading = make("h3", "Request evidence");
        heading.tabIndex = -1;
        panel.replaceChildren(heading, make("p", result.host + " · " + overview, "evidenceTotal"),
          make("p", "Choose a count to check its original rows. Only browser outcomes add up to the total. " +
            "Other observations can overlap. A missing signal leaves that stage unknown. These rows cannot confirm delivery.", "interpretation"));
        for (const group of result.groups.slice(offset, offset+size)) panel.append(groupCard(group, summary));
        pages(panel, offset, length, "groups", showGroups);
        status.textContent = summary;
        heading.focus();
      }

      onClick(toggle, () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute("aria-expanded", String(!panel.hidden));
        toggle.textContent = panel.hidden ? "Review request evidence" : "Hide request evidence";
        if (!panel.hidden) return showGroups(0);
        clearCount();
        panel.replaceChildren();
        status.textContent = initial;
        toggle.focus();
      });
    }

    const kinds = {
      onlyA:"Only recorded in A", onlyB:"Only recorded in B",
      changed:"Count or outcome changed", same:"Same count and outcomes"
    };
    const categories = new Map([...RequestInspector.outcomes].map(([key, name]) => [name, key]));

    function pairGroup(group, summary, countButton) {
      const {a,b,kind} = group;
      const card = make("div", undefined, "pairGroup");
      card.dataset.kind = kind;
      const title = make("div", undefined, "line");
      title.append(make("h5", requestName(group)), make("span", kinds[kind], "changeLabel"));
      const difference = b.total - a.total;
      const count = Math.abs(difference);
      const sentence = difference
        ? "B has " + (count === 1 ? "one" : count) + (difference > 0 ? " more" : " fewer") +
          " recorded " + (count === 1 ? "row." : "rows.")
        : kind === "same" ? "A and B have the same number and mix of browser outcomes."
          : "A and B have the same number of rows but different browser outcomes.";
      card.append(title, make("p", sentence));
      const changes = Object.keys(observationNames).filter(key =>
        a.observations[key].length !== b.observations[key].length);
      if (a.total && b.total && changes.length === 1 && changes[0] === "noStage" &&
          [a,b].every(data => data.observations.noStage.length === data.total)) {
        card.append(make("p", "Neither save recorded a send or response signal for these rows.", "observationChange"));
      } else if (changes.length) {
        const labels = new Intl.ListFormat("en-AU").format(changes.map(key => "“" + observationNames[key] + "”"));
        card.append(make("p", "Observation counts differ for " + labels + ".", "observationChange"));
      }
      const sides = make("div", undefined, "pairSides");
      for (const side of ["a","b"]) {
        const data = group[side], column = make("div");
        column.dataset.side = side;
        column.append(make("h6", side.toUpperCase() + " · Receipt " + data.id));
        sides.append(column);
        if (!data.total) {
          column.append(make("p", "No matching rows recorded"));
          continue;
        }
        const counts = make("div", undefined, "evidenceCounts");
        const add = (section, key, label, refs) =>
          counts.append(countButton(card, summary, {group, side, section, key, label, refs}));
        // Keep the exact label and category even when following a total.
        const splits = Object.entries(data.outcomes).map(([outcomeLabel, rows]) => {
          const key = categories.get(outcomeLabel.split(" · ")[0]);
          return {key, outcomeLabel, refs:rows.map(ref => ({...ref, key, outcomeLabel}))};
        });
        add("outcomes","total","Recorded rows",splits.flatMap(s => s.refs).sort((x,y) => x.row - y.row));
        counts.append(make("span", "Browser outcomes"));
        for (const {key,outcomeLabel,refs} of splits) add("outcomes",key,outcomeLabel,refs);
        counts.append(make("span", "Other observations"));
        for (const [key,refs] of Object.entries(data.observations)) {
          if (refs.length) add("observations",key,observationNames[key],refs);
        }
        column.append(counts);
      }
      card.append(sides);
      return card;
    }

    function showPair(output, result, pair, select, current, initial) {
      const {host,site,groups} = pair;
      const {pages, clearCount, countButton} = countControls(result, select, current, initial);
      function show(offset) {
        clearCount();
        const length = groups.length, end = Math.min(length,offset+size);
        const summary = initial + " Comparing A and B. Showing " +
          (length > size ? (offset+1) + "–" + end + " of " : "") + plural(length, "request group") + ".";
        const heading = make("h4", host + " on " + site);
        heading.tabIndex = -1;
        output.replaceChildren(heading, make("strong", "Limits for A and B"));
        warnings(output, pair.warnings);
        output.append(make("p", "A and B are your labels. Saves can cover different pages or accounts. " +
          "They cannot establish separate visits, delivery or a cause. Each redirect step counts once. " +
          "Other observations can overlap. A missing signal leaves that stage unknown.", "interpretation"));
        for (const group of groups.slice(offset,end)) output.append(pairGroup({...group,site}, summary, countButton));
        pages(output, offset, length, "groups", show);
        status.textContent = summary;
        heading.focus();
      }
      show(0);
    }

    function compareControls(result, select, current, session) {
      const initial = status.textContent;
      let toggle, operation;
      const box = make("div", undefined, "saveComparison");
      box.id = "saveComparison";
      function reset() {
        operation?.abort();
        session.selected = null;
        status.textContent = initial;
      }
      session.close = () => {
        if (!toggle) return;
        reset();
        toggle.setAttribute("aria-expanded","false");
        toggle.removeAttribute("aria-controls");
        toggle = null;
        box.replaceChildren();
        box.remove();
      };

      async function check(load, display) {
        reset();
        operation = new AbortController();
        const signal = AbortSignal.any([session.signal,operation.signal]);
        status.textContent = initial + " Checking saves… Close to cancel.";
        try {
          const data = await load({signal});
          if (signal.aborted || !await current() || signal.aborted) return;
          display(data,signal);
        } catch {
          if (!signal.aborted) session.invalidate(changed);
        }
      }

      function form(site, choices) {
        const submit = make("button", "Compare");
        submit.id = "compareSelected";
        const help = make("p", undefined, "interpretation");
        const output = make("div");
        output.id = "pairResults";
        const options = make("div", undefined, "pairSides");
        const fields = {};
        function chosen(side) {
          return choices.find(c => String(c.id) === fields[side].value);
        }
        function update() {
          reset();
          output.replaceChildren();
          const a = chosen("a"), b = chosen("b");
          const reason = choices.length < 2 ? "Only one verified save is available for this page. At least two are needed." :
            !a || !b ? "Choose a save for A and B." :
            a.checkpoint === b.checkpoint ? "Choose two different saves." :
            !a.rows.length && !b.rows.length ? "Choose at least one save with matching rows." : "";
          submit.disabled = Boolean(reason);
          help.textContent = reason || "Choose Compare to check the two saves.";
          status.textContent = initial + " " + help.textContent;
        }
        for (const side of ["a","b"]) {
          const label = make("label", "Save " + side.toUpperCase());
          const field = fields[side] = make("select");
          field.id = "save" + side.toUpperCase();
          field.autocomplete = "off";
          field.disabled = choices.length < 2;
          field.add(new Option("Choose a save", ""));
          for (const c of choices) {
            const count = c.rows.length ? plural(c.rows.length, "matching row") : "No matching rows recorded";
            field.add(new Option("Receipt " + c.id + " · " + count + (c.partial ? " · Partial coverage" : "") +
              " · " + times(c).textContent, String(c.id)));
          }
          const description = make("small");
          field.onchange = () => {
            description.textContent = field.value ? field.selectedOptions[0].textContent : "";
            update();
          };
          label.append(field,description);
          options.append(label);
        }
        submit.onclick = () => {
          const a = chosen("a"), b = chosen("b");
          if (submit.disabled || !a || !b || results.hidden) return;
          submit.disabled = true;
          output.replaceChildren();
          check(options => SnapshotHistory.compareDestination(result,site,a.id,b.id,options), (pair,signal) => {
            if (pair.host !== result.host || pair.site !== site || !pair.groups.length ||
                chosen("a") !== a || chosen("b") !== b || pair.groups.some(g => g.a.id !== a.id || g.b.id !== b.id)) {
              return session.invalidate(changed);
            }
            submit.disabled = false;
            session.selected = {site,a,b,signal};
            showPair(output,result,pair,select,current,initial);
          });
        };
        const scope = "Only verified saves for " + site + " are offered, newest first. " +
          "Unavailable saves and older copies are excluded. A save with no matching rows cannot prove there was no activity.";
        box.replaceChildren(make("p", scope, "interpretation"), options, help, submit, output);
        update();
        (fields.a.disabled ? toggle : fields.a).focus();
      }

      return site => {
        const button = make("button", "Compare two saves", "compareSaves");
        button.setAttribute("aria-label", "Compare two saves on " + site);
        button.setAttribute("aria-expanded","false");
        button.onclick = () => {
          if (!results.contains(button) || results.hidden) return;
          const collapse = toggle === button;
          session.close();
          if (collapse) {
            button.focus();
            current();
            return;
          }
          toggle = button;
          toggle.setAttribute("aria-expanded","true");
          toggle.setAttribute("aria-controls",box.id);
          toggle.after(box);
          check(options => SnapshotHistory.destinationChoices(result,site,options), choices => form(site,choices));
        };
        return button;
      };
    }

    function render(result, source, select, current, session) {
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
      review(result, select, current);
      const compare = compareControls(result, select, current, session);
      results.append(provider(result.host), guide(result.host));
      for (const {site, matches} of sites) {
        const group = make("div", undefined, "destinationGroup");
        const heading = make("div", undefined, "line destinationHeading");
        heading.append(make("h3", site),compare(site));
        group.append(heading);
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
      const session = {signal, invalidate};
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

      function showDetail(site, match, button, {site:verifiedSite, entries, allRequests}, selection) {
        if (site !== verifiedSite) return invalidate(changed);
        if (selection) {
          const {side, id, row, method, type, section, key, outcomeLabel} = selection;
          const entry = entries.find(e => e.row === row);
          if (!entry || entry.host !== host || entry.method !== method || entry.type !== type ||
              !DestinationHistory.inBucket(entry, section, key)) return invalidate(changed);
          if (side) {
            const chosen = session.selected;
            if (!["a","b"].includes(side) || chosen?.site !== site || chosen[side].id !== id ||
                match.id !== id || chosen[side].checkpoint !== match.checkpoint ||
                !chosen[side].rows.includes(row) || !results.contains(button) ||
                (section === "outcomes" && outcomeLabel !== RequestInspector.outcome(entry))) return invalidate(changed);
          }
          entries = [entry];
        }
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
        const prefix = selection?.side ? selection.side.toUpperCase() + " · " : "";
        const heading = make("h3", prefix + site + " · Receipt " + match.id);
        heading.tabIndex = -1;
        detail.append(back, heading, times(match));
        if (selection) {
          const explanation = make("dl", undefined, "rowExplanation");
          const facts = RequestEvidence.explain(entries[0]);
          for (const [question, answer] of [
            ["What did the browser record?", facts.observed],
            ["What could that reveal?", facts.possible],
            ["What is unknown?", facts.unknown],
            ["What can I check?", facts.next]
          ]) explanation.append(make("dt", question), make("dd", answer));
          detail.append(explanation);
        }
        detail.append(guide(host, site, entries));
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
          if (selection) continue; // The only row already receives focus. Keep it out of URLs.
          row.id = "destinationRow-" + row.dataset.row;
          const link = make("a", "Row " + row.dataset.row);
          link.href = "#" + row.id;
          link.onclick = async event => {
            event.preventDefault();
            if (await current() && row.isConnected) row.focus();
          };
          links.append(link);
        }
        if (!selection) detail.append(links);
        detail.append(make("p", "Scroll the table sideways for all four columns.", "scrollHint"), table);
        status.textContent = plural(entries.length, "matching row") + " in receipt " + match.id + ".";
        if (selection) table.querySelector("tr[data-row]").focus();
        else heading.focus();
      }

      let summary;
      async function select(site, match, button, selection) {
        if (!inTime() || results.hidden || !results.contains(button)) return;
        if (!match || (selection?.side && selection.id !== match.id)) return invalidate(changed);
        if (!selection?.side) session.close();
        summary = status.textContent;
        results.hidden = true;
        detail.hidden = false;
        title.focus();
        status.textContent = "Checking receipt " + match.id + "… Close to cancel.";
        try {
          const options = {result, signal:selection?.side ? session.selected?.signal : signal};
          const data = await SnapshotHistory.readMatch(match.id, match.checkpoint, host, match.rows, options);
          if (await current()) showDetail(site, match, button, data, selection);
        } catch { invalidate("Could not verify this saved receipt. Check saved receipts again."); }
      }

      // Remove competing actions before yielding. Close stays available.
      async function returnToPage(next, focusHost) {
        session.close?.();
        session.close = null;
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
          render(found, null, select, current, session);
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
        else render(result, source, select, current, session);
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
