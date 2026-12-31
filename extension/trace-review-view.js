// A review belongs to one ordinary live Trace. Only row numbers and the
// reader's place survive between renders. New starts wait for Refresh.
(() => {
  "use strict";
  const pageSize = 20;
  function make(tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    return node;
  }
  const count = (n, noun, plural = noun + "s") => n + " " + (n === 1 ? noun : plural);
  const destination = group => group.host || "Unrecognised host · Row " + group.refs[0].id;
  function offset(ms, signed = false) {
    if (!ms) return "Same recorded time · 0 ms";
    const sign = signed ? (ms < 0 ? "−" : "+") : "";
    return (Math.abs(ms) > 5000 ? "Outside nearby window · " : "") +
      (ms < 0 ? "Received earlier" : "Received later") + " · " + sign + Math.abs(ms) + " ms";
  }
  function checkLabels(test, query, options) {
    const labels = [];
    if (options.test) labels.push(({exact:"Test address matched", sha256:"SHA-256 matched",
      both:"Address and SHA-256 matched", none:options.hashTest ? "No match in checked query values" : "No exact query match",
      skipped:"Test address check skipped"})[test] || "Test address unchecked");
    if (options.query) labels.push(({possibleEmail:"Possible email in URL", none:"No email shape found",
      skipped:"Email check skipped"})[query] || "Email shape unchecked");
    return labels.join(" · ");
  }

  function testCounts({exact, sha256, both, none, skipped, off, unchecked}, hashTest, marked = false) {
    const notes = [];
    if (exact) notes.push(hashTest || marked ? count(exact, "address match", "address matches") :
      count(exact, "exact test-address match", "exact test-address matches"));
    if (sha256) notes.push(count(sha256, "SHA-256 match", "SHA-256 matches"));
    if (both) notes.push(marked ? "Both forms matched · " + both : count(both, "combined match", "combined matches"));
    if (none) notes.push(marked && !hashTest ? "No exact query match · " + none : none + " checked without a match");
    if (skipped) notes.push(skipped + " skipped");
    if (off + unchecked) notes.push((off + unchecked) + " unchecked");
    return notes;
  }

  function periodNotes({test, query}, options) {
    const notes = options.test ? testCounts(test, options.hashTest, true) : [];
    if (options.query) {
      if (query.possibleEmail) notes.push(count(query.possibleEmail, "possible email"));
      if (query.none) notes.push("No email shape · " + query.none);
      if (query.skipped) notes.push("Email check skipped · " + query.skipped);
      if (query.off) notes.push("Email unchecked · " + query.off);
    }
    return notes;
  }

  function comparisonScope({test, hashTest, query}) {
    if (!test && !query) return "Query checks were off.";
    const address = !test ? "Test address off" : hashTest ? "Test address and SHA-256" : "Exact address only";
    return address + " · " + (query ? "Email shapes checked separately" : "Email shape check off");
  }

  function coverage({log, partial, limited, accessWarning}, through, guide) {
    const notes = [];
    if (accessWarning) notes.push(accessWarning);
    if (log.dropped) notes.push("Earlier rows were discarded.");
    if (partial || log.missingId) notes.push("Coverage was incomplete. Some page hooks or document identifiers were unavailable.");
    if (limited) notes.push("The 1,000 page report limit was reached.");
    if (guide && notes.length) {
      notes.unshift("Watch coverage ·");
      notes.push("These limits can apply outside the comparison.");
    }
    if (log.events.some(e => e.id <= through && (e.testHint === "skipped" || e.queryHint === "skipped"))) {
      notes.push("Some long URLs were skipped.");
    }
    if (guide?.checkGap) notes.push("Some query values were not checked. Compare the original rows.");
    if (guide?.methodGap) notes.push("OTHER combines redacted HTTP methods. Equal counts can hide a change in method.");
    return notes.join(" ");
  }

  const periodLabel = side => side === "before" ? "Before the mark" : "After the mark";
  const duration = ms => ms < 100 ? "under 0.1 s" : (ms / 1000).toFixed(1) + " s";
  const groupName = group => group.host || "Unrecognised host · Row " + group.firstId;

  // Preserve the original log for browser callbacks. A noncanonical name
  // has no shared identity in either the comparison or its linked steps.
  function comparisonRow(row) {
    if (row.kind !== "request") return row;
    const host = Policy.canonicalHost(row.host) === row.host ? row.host : "Unrecognised host · Row " + row.id;
    const initiator = row.initiator && Policy.canonicalHost(row.initiator);
    return host === row.host && initiator === row.initiator ? row : {...row, host, initiator};
  }

  function create(root, {read, showRow, restore, restoreDestinations, restoreComparison, invalidComparison,
    expire, status, name, script, resource}) {
    let state;
    function close(message = "") {
      const inside = root.contains(document.activeElement);
      state = null;
      root.hidden = true;
      root.setAttribute("aria-label", "Review live observations");
      root.replaceChildren();
      status.textContent = message;
      if (inside && message) status.focus();
    }
    function active() {
      if (!state) return false;
      const watch = read();
      if (!watch || watch !== state.watch || watch.action || watch.repeat) {
        close();
        return false;
      }
      if (Date.now() >= watch.until) {
        close();
        expire?.();
        return false;
      }
      const {events, dropped} = watch.log;
      if (state.comparison) {
        const {comparison, firstId, side} = state;
        const result = !dropped && watch.log.comparison === comparison && TraceReview.compared(events, comparison);
        const group = result.groups?.find(g => g.firstId === firstId) || result.reports?.find(g => g.firstId === firstId);
        if (!group?.[side].ids.length) {
          close("The comparison is no longer available.");
          if (dropped || result.state === "missing") invalidComparison?.();
          return false;
        }
        state.guide ??= TraceReview.guide(result, watch.reviewOptions);
        return group;
      }
      if (dropped !== state.dropped || (state.anchor !== null && !events.some(e => e.id === state.anchor)) ||
          !events.some(e => e.id === state.through)) {
        close(dropped > state.dropped ? "Earlier rows were discarded. Select a retained row to review again." :
          "The selected observations are no longer available.");
        return false;
      }
      return true;
    }

    // Compare already chose the cutoff. Opening a count later must not
    // extend either period or let a new redirect step enter its details.
    function openComparison(comparison, firstId, side) {
      const watch = read();
      if (state || !comparison || !watch?.log || watch.log.comparison !== comparison ||
          watch.log.dropped || !["before","after"].includes(side)) return;
      state = {watch, mode:"comparison", comparison, firstId, side, through:comparison.throughId,
        anchor:null, dropped:0, pages:{}, group:null, detail:null, chain:null};
      draw();
    }

    function open(anchor, mode) {
      // An external entry cannot refresh the cutoff or replace a stale review.
      if (state) {
        active();
        return;
      }
      begin(anchor, mode);
    }
    function begin(anchor, mode) {
      const watch = read();
      if (!watch?.log || watch.action || watch.repeat || Date.now() >= watch.until) return close();
      const {events, dropped} = watch.log;
      const row = events.find(e => e.id === anchor);
      if (mode === "destinations") {
        if (anchor !== null || !events.some(e => e.kind === "request")) return close();
      } else if (!row || (mode === "steps" && row.kind !== "request")) return close();
      state = {watch, anchor, mode, dropped, through:events.at(-1).id,
        pages:{}, group:null, detail:null, chain:mode === "steps" ? anchor : null};
      draw();
    }

    // Bind each action to this screen. Removed controls, even from a previous
    // page of the same review, must never replay against a later session.
    function button(text, key, action) {
      const el = make("button", text);
      const screen = state.screen;
      el.type = "button";
      el.dataset.review = key;
      el.onclick = () => {
        if (state?.screen === screen && root.contains(el) && active()) action();
      };
      return el;
    }
    function back(text, action) {
      return button(text, "back", action);
    }

    function page(items, key, label, render) {
      const index = state.pages[key] || 0;
      const list = make("ol");
      list.setAttribute("aria-label", label);
      for (const item of items.slice(index * pageSize, (index + 1) * pageSize)) {
        const li = make("li");
        render(li, item);
        list.append(li);
      }
      root.append(list);
      if (items.length <= pageSize) return;
      const total = Math.ceil(items.length / pageSize);
      const nav = make("div", "", "controls reviewPages");
      const move = (text, change) => {
        const target = index + change;
        const control = button(text, key + change, () => {
          state.pages[key] = target;
          draw();
          status.textContent = label + " · Page " + (target + 1) + " of " + total;
        });
        control.setAttribute("aria-label", text + " · " + label);
        control.disabled = target < 0 || target >= total;
        return control;
      };
      nav.append(move("Previous", -1), make("span", "Page " + (index + 1) + " of " + total), move("Next", 1));
      root.append(nav);
    }

    function item(li, row, timing, step) {
      if (step?.missingBefore) li.append(make("strong", "Missing steps", "attention"));
      const line = make("div", "", "reviewEntry");
      const body = make("div");
      const period = state.comparison ? periodLabel(row.id < state.comparison.markId ? "before" : "after") : "";
      const title = (step ? "Step " + step.hop + " · " : "") + (period ? period + " · " : "") +
        name(row) + " · Row " + row.id;
      body.append(make("strong", title));
      if (row.kind === "request") {
        const outcome = make("span");
        outcome.dataset.outcome = row.id;
        body.append(outcome);
        const labels = checkLabels(step?.test ?? row.testHint, step?.query ?? row.queryHint, state.watch.reviewOptions);
        if (labels) body.append(make("span", labels, TraceReview.isMatch(row.testHint) ? "reviewMatch" : ""));
      } else if (!state.comparison) body.append(make("span", script(row)));
      if (timing) body.append(make("small", timing));
      const id = row.id;
      const view = button("View row", "row", () => { state.detail = id; draw(); });
      view.dataset.row = id;
      view.setAttribute("aria-label", "View row " + id + " · " + name(row) + (period ? " · " + period : ""));
      line.append(body, view);
      li.append(line);
    }

    function destinations(result, rows) {
      const {groups, total} = result;
      const options = state.watch.reviewOptions;
      if (!total) {
        root.append(make("p", "No requests observed in this window. Coverage can be incomplete."));
        return;
      }
      if (state.group !== null) {
        const group = groups[state.group];
        root.append(back("Back to destinations", () => {
          const from = state.group;
          state.group = null;
          draw('[data-group="' + from + '"]');
        }), make("h3", (group.host || "Unrecognised host") + " · " + count(group.refs.length, "request")));
        page(group.refs, "requests", "Requests", (li, ref) =>
          item(li, rows.get(ref.id), ref.deltaMs === undefined ? "" : offset(ref.deltaMs, Boolean(state.context))));
        return;
      }
      const known = groups.filter(g => g.host).length;
      const unknown = groups.length - known;
      root.append(make("h3", count(total, "request") + " · " + count(known, "destination") +
        (unknown ? " · " + count(unknown, "unrecognised host") : "")));
      if (state.mode === "destinations" && options.test && groups.length > 1) {
        const totals = {...groups[0].checks};
        for (const group of groups.slice(1)) {
          for (const key of Object.keys(totals)) totals[key] += group.checks[key];
        }
        const breakdown = make("div", "", "watchChecks");
        for (const note of testCounts(totals, options.hashTest)) breakdown.append(make("span", note));
        root.append(breakdown);
      }
      page(groups, "hosts", "Destinations", (li, group) => {
        const index = groups.indexOf(group);
        const pick = button("", "host", () => {
          state.group = index;
          state.pages.requests = 0;
          draw();
        });
        pick.dataset.group = index;
        if (group.host) pick.dataset.host = group.host;
        const {exact, sha256, both, possibleEmail} = group.checks;
        const notes = [count(group.refs.length, "request")];
        if (options.test) notes.push(...testCounts(group.checks, options.hashTest));
        if (options.query) {
          if (possibleEmail) notes.push(count(possibleEmail, "possible email"));
          if (!options.test) {
            const skippedEmail = group.refs.filter(ref => rows.get(ref.id).queryHint === "skipped").length;
            if (skippedEmail) notes.push(skippedEmail + " skipped");
          }
        }
        pick.append(make("strong", destination(group)),
          make("span", notes.join(" · "), options.test && (exact || sha256 || both) ? "reviewMatch" : ""));
        li.append(pick);
      });
    }

    function reports(result, rows) {
      const {email, canvas, audio, device, geometry} = state.watch.reviewOptions;
      if (!email && !canvas && !audio && !device && !geometry) {
        root.append(make("p", "Read checks were off. Trace did not ask the page to report reads or script calls."));
        return;
      }
      if (!result.total) root.append(make("p", "No reports observed in this window. Coverage can be incomplete."));
      for (const [label, key] of [["Reads", "reads"], ["Script calls", "calls"]]) {
        root.append(make("h3", label + " · " + result[key].length));
        if (result[key].length) page(result[key], key, label, (li, ref) =>
          item(li, rows.get(ref.id), offset(ref.deltaMs, Boolean(state.context))));
      }
    }

    function chain(rows, clockOK) {
      const {watch, through, chain:id} = state;
      const anchor = state.context?.anchor ?? state.anchor;
      const result = TraceReview.steps(watch.log.events, id, through);
      if (state.mode !== "steps") {
        root.append(back("Back to request", () => {
          state.detail = id;
          state.chain = null;
          draw("[data-review=steps]");
        }));
      }
      if (result.state !== "ok") {
        root.append(make("p", "Redirect details unavailable."));
        item(root, rows.get(id));
        return;
      }
      root.append(make("p", "The browser linked these steps. Each query check applies only to its own request. " +
        "A match cannot confirm delivery. A cached response may involve no new server visit."));
      page(result.steps, "steps", "Redirect steps", (li, step) => {
        const row = rows.get(step.id);
        const delta = clockOK ? row.time - rows.get(anchor).time : 0;
        const timing = clockOK ? offset(delta, Boolean(state.context)) : "";
        item(li, row, timing, step);
      });
      const last = make("strong", "Next step unknown", "attention");
      last.dataset.lastHop = result.steps.at(-1).id;
      last.hidden = !result.nextUnknown;
      root.append(last);
    }

    function detail(row, origin) {
      const id = state.detail;
      const panel = make("div", "", "reviewDetail");
      root.append(back("Back to review", () => {
        state.detail = null;
        draw('[data-row="' + id + '"]');
      }));
      if (state.context && origin) {
        root.append(make("p", offset(row.time - origin.time, true) + " relative to row " + origin.id, "periodSummary"));
      }
      root.append(panel);
      if (state.comparison && !state.context && !state.chain) {
        const title = row.kind === "request" ? "Nearby page reports" : "Nearby requests";
        root.append(button(title, "nearby", () => {
          state.context = {anchor:id, pages:state.pages, focus:"[data-review=nearby]"};
          state.pages = {};
          state.detail = null;
          draw();
        }));
      }
      if (row.kind !== "request" || state.chain) return;
      const steps = button("Review redirect steps", "steps", () => {
        state.chain = id;
        state.pages.steps = 0;
        state.detail = null;
        draw();
      });
      steps.hidden = true;
      root.append(steps);
    }

    function periodTitle(group) {
      return group.api ? name(group) : groupName(group) + " · " + group.method + " · " + resource(group.type);
    }
    function periodRows(group, rows) {
      const {comparison, side, watch} = state;
      const period = group[side];
      root.append(make("h3", periodTitle(group)));
      if (group.api) {
        root.append(make("p", count(period.ids.length, "report") + " in " + duration(comparison[side + "Ms"])),
          make("p", "Includes reports hidden by the filter. The page can hide or imitate reports. " +
            "A read or call alone cannot establish a transfer.", "reviewLimit"));
        page(period.ids, "reports", "Page reports", (li, id) => item(li, rows.get(id)));
        return;
      }
      const notes = periodNotes(period, watch.reviewOptions);
      root.append(make("p", count(period.ids.length, "request") + " in " + duration(comparison[side + "Ms"]) +
          " · " + comparisonScope(watch.reviewOptions)));
      if (notes.length) root.append(make("p", notes.join(" · "), "periodSummary"));
      root.append(make("p", "Includes requests hidden by the filter. Each redirect step counts once. " +
        "The mark cannot establish cause. A match cannot confirm delivery.", "reviewLimit"));
      page(period.ids, "requests", "Requests", (li, id) => item(li, rows.get(id)));
    }

    function draw(focus) {
      const current = active();
      if (!current) return;
      const {watch, through, comparison, side, context} = state;
      const anchor = context?.anchor ?? state.anchor;
      const rows = new Map(watch.log.events.filter(e => e.id <= through).map(e => [e.id, comparison ? comparisonRow(e) : e]));
      const origin = rows.get(anchor);
      const whole = state.mode === "destinations";
      const primary = comparison && !context;
      const result = primary ? {state:"ok"} : whole ? TraceReview.destinations(watch.log.events, through) :
        TraceReview.nearby(watch.log.events, anchor, through);
      if (result.state === "missing" || (state.detail && !rows.has(state.detail)) || (state.chain && !rows.has(state.chain))) {
        return close("The selected observations are no longer available.");
      }
      state.screen = {};
      status.textContent = "";
      root.hidden = false;
      const top = make("div", "", "line");
      const title = make("div");
      const request = origin?.kind === "request";
      const heading = state.detail ? "Original observation" : state.chain ? "Browser redirect steps" :
        primary ? periodLabel(side) : whole ? "Destinations in this watch" : request ? "Nearby page reports" : "Nearby requests";
      const selected = rows.get(state.detail ?? state.chain ?? anchor);
      const group = !state.detail && !state.chain && result.groups?.[state.group];
      const label = group ? destination(group) : selected ? "Row " + selected.id + " · " + name(selected) :
        primary ? periodTitle(current) :
        "Through row " + through;
      root.setAttribute("aria-label", heading + " · " + label);
      if (comparison) {
        title.append(make("h2", heading), make("div", "Comparison · Through row " + through, "label"));
      } else {
        title.append(make("div", whole ? "Retained requests · Through row " + through :
          "Starting point · " + name(origin) + " · Trace row " + anchor, "label"), make("h2", heading));
      }
      top.append(title, button("Close review", "close", () => {
        const {anchor, mode, firstId} = state;
        close();
        if (comparison) restoreComparison(firstId, side);
        else if (whole) restoreDestinations();
        else restore(anchor, mode);
      }));
      root.replaceChildren(top);
      if (!comparison) {
        const more = make("div", "", "controls reviewNew");
        more.append(make("strong", "New activity available"), button("Refresh review", "refresh", () => {
          begin(state.anchor, state.mode);
          status.textContent = "Review refreshed.";
        }));
        root.append(more);
      }
      root.append(make("div", "", "reviewWarning"));
      if (context && !state.detail && !state.chain) {
        if (state.group === null) root.append(back("Back to row " + anchor, () => {
          state.context = null;
          state.detail = anchor;
          state.pages = context.pages;
          draw(context.focus);
        }));
        root.append(make("p", "Around row " + anchor + " · " + name(origin) + " · " +
          periodLabel(anchor < comparison.markId ? "before" : "after"), "periodSummary"));
      }
      if (result.state === "clock") root.append(make("p", "Could not compare times. The recorded clock was inconsistent."));
      if (state.detail) detail(rows.get(state.detail), result.state === "ok" ? origin : null);
      else if (state.chain) chain(rows, !whole && !primary && result.state === "ok");
      else if (primary) periodRows(current, rows);
      else if (whole) {
        const summary = watch.reviewOptions.test ? count(result.matched, "matching request") +
          " across the watch. A match cannot confirm delivery." : "A request cannot confirm delivery.";
        root.append(make("p", "Includes requests hidden by the filter. Each redirect step counts once. " +
          summary, "reviewLimit"));
        destinations(result, rows);
      }
      else if (result.state === "ok") {
        root.append(make("p", "Within 5 seconds either side · Trace arrival times, including rows hidden by the filter." +
          (context ? " The window ends at Compare and may include less than 5 seconds on either side." : ""), "subtle"),
          make("p", "Reports can arrive out of order. Timing cannot tell us which request, if any, used a field. " +
            "A page can omit or imitate a report.", "reviewLimit"));
        if (request) reports(result, rows);
        else destinations(result, rows);
      }
      update();
      if (!state) return;
      const target = focus && root.querySelector(focus);
      if (target && !target.hidden) target.focus();
      else {
        root.focus({preventScroll:true});
        root.scrollIntoView({block:"start"});
      }
    }

    // New starts never rebuild an open list. An outcome can change, so
    // refresh its text in place without replacing the focused control.
    function update() {
      if (!active()) return;
      const {watch, through, detail:id} = state;
      const {log} = watch;
      const find = id => log.events.find(row => row.id === id);
      if (!state.comparison) root.querySelector(".reviewNew").hidden = log.events.at(-1).id <= through;
      const warning = root.querySelector(".reviewWarning");
      const message = coverage(watch, through, state.guide);
      if (warning.textContent !== message) warning.textContent = message;
      for (const node of root.querySelectorAll("[data-outcome]")) {
        const row = find(Number(node.dataset.outcome));
        if (!row) return close("The selected observations are no longer available.");
        const next = resource(row.type) + " · " + RequestInspector.outcome(row);
        if (node.textContent !== next) node.textContent = next;
      }
      const last = root.querySelector("[data-last-hop]");
      if (last) last.hidden = find(Number(last.dataset.lastHop))?.outcome !== "redirected";
      if (!id) return;
      const row = find(id);
      if (!row) return close("The selected observations are no longer available.");
      const panel = root.querySelector(".reviewDetail");
      const replacement = document.createDocumentFragment();
      showRow(id, replacement, through, state.comparison?.markId);
      if (panel.textContent !== replacement.textContent || !panel.childElementCount) {
        // Only the observation changes on a late send, response or redirect.
        // Keep the static reference links attached, including keyboard focus.
        const live = panel.querySelector(".liveEvidence");
        const next = replacement.querySelector(".liveEvidence");
        if (live && next) live.replaceChildren(...next.children);
        else panel.replaceChildren(replacement);
      }
      const steps = root.querySelector("[data-review=steps]");
      if (steps) steps.hidden = row.outcome !== "redirected" && !(row.hop > 1);
    }

    return {open, openComparison, openDestinations:() => open(null, "destinations"), update, close,
      closeComparison() {
        if (!state?.comparison) return false;
        const focused = root.contains(document.activeElement);
        close();
        return focused;
      }};
  }
  globalThis.TraceReviewView = Object.freeze({create, checkLabels, periodLabel, periodNotes, comparisonScope,
    coverage, duration, groupName, comparisonRow});
})();
