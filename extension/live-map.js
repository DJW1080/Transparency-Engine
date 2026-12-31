// Local toolbar and graph icons from Tabler Icons v3.63.0.
/*
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => {
  "use strict";
  const icons = {
    Photo: "M15 8h.01 M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12 M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5 M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3",
    World: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0 M3.6 9h16.8 M3.6 15h16.8 M11.5 3a17 17 0 0 0 0 18 M12.5 3a17 17 0 0 1 0 18",
    File: "M14 3v4a1 1 0 0 0 1 1h4 M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2",
    Archive: "M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2 M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-10 M10 12l4 0",
    Activity: "M3 12h4l3 8l4 -16l3 8h4",
    ArrowsMaximize: "M16 4l4 0l0 4 M14 10l6 -6 M8 20l-4 0l0 -4 M4 20l6 -6 M16 20l4 0l0 -4 M14 14l6 6 M8 4l-4 0l0 4 M4 4l6 6",
    PlayerSkipBack: "M20 5v14l-12 -7l12 -7 M4 5l0 14",
    PlayerSkipForward: "M4 5v14l12 -7l-12 -7 M20 5l0 14",
    PlayerPlay: "M7 4v16l13 -8l-13 -8",
    Route: "M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0 M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4 M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5",
    ChevronLeft: "M15 6l-6 6l6 6",
    ChevronRight: "M9 6l6 6l-6 6",
    Code: "M7 8l-4 4l4 4 M17 8l4 4l-4 4 M14 4l-4 16",
  };

  const $ = id => document.getElementById(id);
  const api = globalThis.browser ?? globalThis.chrome;
  const clock = new Intl.DateTimeFormat("en-GB", {hour:"2-digit", minute:"2-digit", second:"2-digit"});
  const total = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  const time = event => clock.format(new Date(event.time));
  function node(tag, text, name) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (name) element.className = name;
    return element;
  }
  function write(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[name]);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.append(path);
    return svg;
  }
  // Keep focused controls attached across updates, including new arrivals
  // above a request, or a response arriving for a previously pending row.
  function reconcile(container, rows, key, update) {
    const focused = document.activeElement;
    const old = new Map([...container.children].map(b => [b.dataset.key, b]));
    let cursor = container.firstElementChild;
    for (const row of rows) {
      const id = String(key(row));
      const button = old.get(id) || node("button");
      button.dataset.key = id;
      old.delete(id);
      update(button, row);
      if (cursor !== button) container.insertBefore(button, cursor);
      cursor = button.nextElementSibling;
    }
    for (const other of old.values()) other.remove();
    if (focused !== document.activeElement && focused?.isConnected && container.contains(focused)) {
      focused.focus({preventScroll:true});
    }
  }

  function endpoint(button, name, host, label, selected) {
    if (button.dataset.icon !== name) {
      const content = node("span");
      content.append(node("strong"), node("span"));
      button.replaceChildren(icon(name), content);
      button.dataset.icon = name;
    }
    const text = button.lastElementChild;
    write(text.firstElementChild, host);
    write(text.lastElementChild, label);
    button.title = host + " · " + label;
    button.setAttribute("aria-pressed", String(selected));
  }

  function describe(requests) {
    const type = requests[0].type;
    if (!requests.every(e => e.type === type)) return ["World", total(requests.length, "request")];
    const picture = type === "image" || type === "imageset";
    const name = type === "main_frame" ? "File" : picture ? "Photo" : type === "script" ? "Code" : "World";
    return [name, total(requests.length, (picture ? "image" : PopupInsights.resource(type)) + " request")];
  }

  function create({detail, tabControls, fail}) {
    const panel = $("liveMap"), graph = $("mapGraph"), search = $("mapSearch");
    const mode = $("mapFilter");
    const root = node("button"), destinations = node("div", "", "map-destinations");
    root.id = "mapRoot";
    const empty = node("p", "", "map-empty");
    graph.append(root, destinations, empty);
    const rootText = new URLSearchParams(location.search).has("tabId") ? "Observed tab" : "Current tab";
    const pageSize = 4;
    let state, model, host, picked, following = false, page = 0, closed = false;
    let replay, timer;
    const actionStory = ActionView.create($("actionStory"), (event, linked) => {
      if (replay || closed || !state?.events.includes(event)) return;
      if (event.kind === "canvas") return detail(event);
      revealActivity();
      resetFilters();
      select(event, linked);
      $("mapDetail").focus({preventScroll:true});
    });
    for (const [id, name] of Object.entries({
      mapHistory:"Archive", mapExpand:"ArrowsMaximize", trace:"Activity", mapReplay:"PlayerPlay",
      mapPrevious:"PlayerSkipBack", mapNext:"PlayerSkipForward", mapPrevPage:"ChevronLeft",
      mapNextPage:"ChevronRight", mapReturn:"ChevronLeft", mapFollow:"Route"
    })) $(id).prepend(icon(name));
    $("mapReportCount").before(icon("Activity"));
    $("mapHistory").onclick = () => api.tabs.create({url:api.runtime.getURL("inspector.html#history")}).catch(fail);

    $("autoSettings").onclick = () => {
      $("settings").click();
      $("autoDays")?.focus();
    };

    function bindTab(tabId, toolbar) {
      if (!toolbar || !Number.isSafeInteger(tabId) || tabId < 0) return;
      const expand = $("mapExpand");
      expand.hidden = false;
      // No hostname, page contents, request IDs or replay state in the URL.
      expand.onclick = () => api.tabs.create({url:api.runtime.getURL("popup.html") + "?tabId=" + tabId}).catch(fail);
    }

    function pause() {
      clearTimeout(timer);
      timer = null;
      if (!closed) write($("mapPlay"), "Play");
    }

    function clearSelection() {
      host = picked = null;
      following = false;
    }

    function resetFilters() {
      search.value = "";
      mode.value = "all";
      page = 0;
    }

    function reset({keepAction = false} = {}) {
      pause();
      replay = null;
      resetFilters();
      $("mapReports").open = false;
      if (!keepAction) actionStory.clear();
      $("autoReview").open = false;
      $("autoReview").hidden = true;
      $("autoFindings").replaceChildren();
      for (const id of ["autoTitle","autoLead","autoStatus","autoScope"]) write($(id), "");
      clearSelection();
      // IDs start over on a new document. Do not recycle old buttons or
      // any handlers bound to a previous protection scope.
      for (const id of ["mapRequests", "mapReportList", "mapAction"]) $(id).replaceChildren();
      destinations.replaceChildren();
      root.replaceChildren();
      root.removeAttribute("title");
      delete root.dataset.icon;
      $("mapDetail").onclick = $("mapFollow").onclick = null;
      $("mapEvidence").hidden = $("mapSelection").hidden = true;
      for (const id of ["mapFacts","mapContext","mapLimit","mapPosition","mapSelectionTitle","mapCompany","mapPage"]) write($(id), "");
      $("home").removeAttribute("data-focused");
      $("home").removeAttribute("data-replay");
    }

    function close() {
      if (closed) return;
      closed = true;
      reset();
      panel.hidden = true;
      panel.replaceChildren();
      state = model = null;
      $("mapHistory").disabled = $("trace").disabled = true;
    }

    // Returning from the rules panel as part of a map action should leave
    // the replay cursor where the user paused it.
    let returning = false;
    function revealActivity() {
      if ($("rules").hidden) return;
      returning = true;
      try { $("activityTab").click(); }
      finally { returning = false; }
    }
    function overview() {
      pause();
      revealActivity();
      clearSelection();
      resetFilters();
      paint();
    }
    root.onclick = overview;
    $("mapShowAll").onclick = () => { overview(); root.focus(); };
    $("activityTab").addEventListener("click", () => {
      if (!returning && model && (host || replay || search.value || mode.value !== "all")) {
        reset({keepAction:true});
        paint();
      }
    });
    function choose(group) {
      pause();
      revealActivity();
      following = false;
      host = group.host;
      picked = null;
      paint();
      $("mapRequests").firstElementChild?.scrollIntoView({block:"nearest"});
    }
    function select(event, route = false) {
      pause();
      if (route) resetFilters();
      host = Policy.canonicalHost(event.host) || event.host;
      picked = event.id;
      following = route;
      paint();
      // Only user selections move the page. A passive update must not
      // steal focus or move the reader away from the current evidence.
      $("mapEvidence").scrollIntoView({block:"nearest"});
    }

    function drawGraph(view, route, groups) {
      const chain = following && route.length > 1;
      following = chain;
      $("mapRoute").hidden = !chain;
      graph.classList.toggle("map-chain", chain);
      root.hidden = chain;
      graph.setAttribute("aria-label", chain ? "Recorded redirect hops" : "Requests grouped by destination");
      $("mapPager").hidden = chain || !view.groups.length;
      if (chain) {
        empty.hidden = true;
        const current = route.findIndex(e => e.id === picked);
        const start = Math.max(0, Math.min(route.length - 3, current - 1));
        write($("mapHopCount"), "Redirect path · " + total(route.length, "recorded hop"));
        reconcile(destinations, route.slice(start, start + 3), e => "hop-" + e.id, (button, e) => {
          button.dataset.hop = e.hop;
          endpoint(button, "World", e.host, "Hop " + e.hop + " · " + RequestInspector.outcome(e), e.id === picked);
          button.onclick = () => select(e, true);
        });
        write($("mapHint"), "Each arrow joins consecutive browser observations in the same redirect chain.");
        return;
      }
      const filtered = Boolean(search.value) || mode.value !== "all";
      const overview = !host && !filtered;
      endpoint(root, "File", view.site, rootText + (overview ? "" : " · Show all"), overview);
      $("mapReset").hidden = !filtered;
      if (host) page = Math.floor(groups.findIndex(group => group.host === host) / pageSize);
      page = Math.max(0, Math.min(page, Math.ceil(groups.length / pageSize) - 1));
      const start = page * pageSize;
      const showing = groups.slice(start, start + pageSize);
      const count = groups.reduce((n, g) => n + g.requests.length, 0);
      const range = groups.length > pageSize ? (start + 1) + "–" + (start + showing.length) + " of " : "";
      $("mapPage").hidden = !filtered && !range && !replay;
      write($("mapPage"), total(count, "request") + " · " + range + total(groups.length, "host"));
      $("mapPrevPage").hidden = $("mapNextPage").hidden = groups.length <= pageSize;
      $("mapPrevPage").disabled = !page;
      $("mapNextPage").disabled = start + showing.length >= groups.length;
      empty.hidden = showing.length > 0;
      write(empty, filtered ? "No matching requests" : "Waiting for a request");
      reconcile(destinations, showing, g => "host-" + g.host, (button, group) => {
        const [name, label] = describe(group.requests);
        button.dataset.host = group.host;
        endpoint(button, name, group.host, label, group.host === host);
        button.onclick = () => choose(group);
      });
      const source = view.site.length > 13 ? "Page · " + view.site + ". " : "";
      const hint = mode.value === "other" ? "Different hostnames may belong to one company." :
        mode.value === "redirect" ? "Select a redirect to follow its recorded hops." :
        mode.value === "failed" ? "A failed request may still have sent data." :
        "Arrows group requests and do not confirm delivery.";
      write($("mapHint"), source + (showing.length ? hint + (filtered ? " Filters apply only to the map." : "") :
        filtered ? "Reset the filters to show all destinations." : "No browser request is visible at this point."));
    }

    // Analyse the whole retained page even with a map filter applied.
    // Replay never shows a finding derived from later evidence.
    function drawInvestigation() {
      const review = state.investigation;
      $("autoReview").hidden = Boolean(replay || !review);
      if (replay || !review) return;
      const {findings, status, days} = review;
      const top = findings[0];
      const retention = days === 1 ? "1 day" : days + " days";
      const messages = {
        off:"Memory only", ready:"Auto-save · " + retention, pending:"Saving soon",
        next:"Auto-save on · Next page", saved:review.awaitingAction ? "Page saved · Watching for an action" : "Signed snapshot saved",
        paused:"Auto-save paused", failed:"Could not save", full:"History full", removed:"Report removed or expired",
        unavailable:"Check auto-save settings"
      };
      write($("autoStatus"), messages[status] || "");
      $("autoStatus").classList.toggle("warning", ["failed","paused","full","unavailable"].includes(status));
      write($("autoTitle"), "Automatic investigation" + (review.total ? " · " + total(review.total, "finding") : ""));
      write($("autoLead"), review.error ? "Could not check activity." :
        top ? top.title + " · " + top.host : state.events.length ? "No matching patterns so far" : "Waiting for activity");
      const coverage = RequestInspector.coverage(state);
      if (state.interactionsAvailable === false) coverage.push("Action timing unavailable on this page.");
      else if (state.interactions?.length && !Investigation.stories(state).length) coverage.push("Action timing is unreliable.");
      const scope = review.total > findings.length ? "Showing the first " + findings.length + " findings." :
        top ? "Open an activity to see the evidence." : "An empty result cannot establish safety.";
      const note = status === "saved" ? (review.awaitingAction ?
        "The next action with a recorded request can add one more signed snapshot." : "Later changes stay live.") :
        status === "full" ? "Remove a saved report to make room for future pages." :
        status === "removed" ? "No more automatic saves for this document. Reload to start a new investigation." :
        status === "pending" ? "Closing or leaving now cancels the save." : "";
      write($("autoScope"), [...coverage, "Checks all retained activity, regardless of filters.", scope, note].join(" ").trim());

      // Reuse buttons on live updates so keyboard focus follows the evidence.
      const list = $("autoFindings");
      const rows = new Map([...list.children].map(row => [row.dataset.key, row]));
      const events = new Map(state.events.map(e => [e.id, e]));
      findings.forEach((finding, index) => {
        const key = finding.kind + "-" + finding.ids.join("-");
        const row = rows.get(key) || node("li");
        rows.delete(key);
        if (!row.dataset.key) {
          row.dataset.key = key;
          const context = RequestInspector.destinationContext(finding.host, state.site);
          row.append(node("strong", finding.title), node("p", finding.host + " · " + context.label, "auto-host"),
            node("p"), node("div", "", "map-tools"));
        }
        const source = events.get(finding.ids.at(-1));
        const info = RequestInspector.assess(source, state.site);
        write(row.children[2], finding.detail + " " + info.next);
        const controls = row.lastElementChild;
        finding.ids.forEach((id, position) => {
          const event = events.get(id);
          if (!event) return;
          const button = controls.children[position] || node("button");
          const canvas = event.kind === "canvas";
          const label = canvas ? "Canvas · " + event.api : event.method + " · " + RequestInspector.outcome(event);
          write(button, "Activity " + id + " · " + label);
          button.title = event.host;
          button.onclick = () => {
            if (replay || !row.isConnected || !state.events.includes(event)) return;
            if (canvas) return detail(event);
            revealActivity();
            resetFilters();
            select(event, finding.kind === "redirect");
            $("mapDetail").focus({preventScroll:true});
          };
          if (!button.parentNode) controls.append(button);
        });
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
      });
      for (const row of rows.values()) row.remove();
    }

    function drawReports(view) {
      $("mapReports").hidden = !view.reports.length;
      write($("mapReportCount"), "Page report · " + total(view.reads, "canvas read"));
      reconcile($("mapReportList"), [...view.reports].reverse(), e => e.id, (button, event) => {
        write(button, time(event) + " · " + event.host + " · " + event.api + " · " + total(event.count, "call"));
        button.onclick = () => detail(event);
      });
    }

    function drawEvidence(event, route) {
      const area = $("mapEvidence");
      area.hidden = !event;
      const actions = $("mapAction");
      if (!event) {
        actions.replaceChildren();
        $("mapFollow").onclick = $("mapDetail").onclick = null;
        for (const id of ["mapFacts", "mapContext", "mapLimit"]) write($(id), "");
        return;
      }
      const evidence = RequestEvidence.explain(event);
      write($("mapFacts"), "Activity " + event.id + " · " + evidence.observed);
      const assessment = RequestInspector.assess(event, state.site);
      write($("mapContext"), ActionView.label(assessment) + ". " + assessment.explanation + " " + assessment.next);
      write($("mapLimit"), evidence.unknown);
      write($("mapDetail"), replay ? "Live details" : "Full details");
      $("mapDetail").onclick = () => detail(event);
      $("mapFollow").hidden = following || !route.length;
      $("mapFollow").onclick = () => {
        select(event, true);
        destinations.querySelector('[aria-pressed="true"]')?.focus();
      };
      // Use the exact same confirmation, eligibility and tab scope as
      // the full detail. No alternate path to changing a browser rule.
      const action = !replay && state.access && tabControls.blockAction(state, event);
      if (!action) {
        actions.replaceChildren();
        return;
      }
      const button = actions.firstElementChild || node("button");
      button.id = "mapProtect";
      write(button, action.label);
      button.onclick = async () => {
        button.disabled = true;
        try { await action.run(); }
        catch (error) { fail(error); }
        finally { button.disabled = false; }
      };
      if (!button.isConnected) actions.append(button);
    }

    function drawRequests(group) {
      $("mapSelection").hidden = !group;
      $("home").toggleAttribute("data-focused", Boolean(group));
      const list = $("mapRequests");
      if (!group) {
        write($("mapSelectionTitle"), "");
        write($("mapCompany"), "");
        list.replaceChildren();
        return;
      }
      write($("mapSelectionTitle"), "Requests to " + group.host);
      const info = RequestInspector.destinationContext(group.host, state.site);
      write($("mapCompany"), info.label + ". " + info.explanation);
      const top = list.scrollTop, height = list.scrollHeight;
      reconcile(list, [...group.requests].reverse(), e => e.id, (button, e) => {
        if (!button.dataset.id) {
          button.dataset.id = e.id;
          button.append(node("time", time(e)), node("span", e.method + " · " + PopupInsights.resource(e.type)),
            node("strong"), icon("ChevronRight"));
        }
        const label = RequestInspector.outcome(e);
        write(button.querySelector("strong"), label);
        button.dataset.outcome = e.outcome;
        button.setAttribute("aria-pressed", String(e.id === picked));
        button.setAttribute("aria-label", ["Activity " + e.id, time(e), e.method, PopupInsights.resource(e.type), label].join(" · "));
        button.onclick = () => select(e);
      });
      if (top > 0) list.scrollTop = top + list.scrollHeight - height;
    }

    function paint() {
      if (!model || closed) return;
      const events = replay ? state.events.slice(0, replay.cursor) : state.events;
      const view = replay ? MapModel.build({...state, events}) : model;
      const groups = MapModel.filter(view, mode.value, search.value);
      const group = groups.find(item => item.host === host);
      if (!group) clearSelection();
      const event = group?.requests.find(e => e.id === picked);
      if (!event) picked = null;
      const route = MapModel.route(view.requests, event);
      $("mapReplay").disabled = !model.requests.length && !model.reports.length;
      $("mapReplay").setAttribute("aria-expanded", String(Boolean(replay)));
      $("mapPlayer").hidden = !replay;
      $("home").toggleAttribute("data-replay", Boolean(replay));
      write($("mapState"), replay ? "Replay" : state.access ? "Live trace map" : "Limited site access");
      if (replay) {
        const row = events.at(-1);
        const label = !row ? "Start" : time(row) + " · " +
          (row.kind === "canvas" ? "Canvas read" : row.method + " · " + row.host);
        const extra = state.events.length - replay.length;
        write($("mapPosition"), replay.cursor + " of " + replay.length + " · " + label +
          (extra ? " · " + extra + " new since replay" : ""));
        $("mapCursor").max = replay.length;
        $("mapCursor").value = replay.cursor;
        $("mapPrevious").disabled = !replay.cursor;
        $("mapNext").disabled = replay.cursor === replay.length;
      }
      drawGraph(view, route, groups);
      if (replay) $("actionStory").hidden = true;
      else actionStory.render(state);
      drawInvestigation();
      drawReports(view);
      drawRequests(group);
      drawEvidence(event, route);
      $("activityTab").setAttribute("aria-pressed", String(!group && $("rules").hidden && !replay));
    }

    function render(next) {
      if (closed) return;
      const fresh = MapModel.build(next);
      // Replay is a prefix of the retained list, never a second history.
      // Eviction, access changes, navigation or clear invalidate its cursor.
      const replaced = fresh && state?.events?.length && (!next.events.length || next.events[0].id > state.events.at(-1).id);
      const changedPage = !fresh || !model || fresh.pageId !== model.pageId || fresh.access !== model.access ||
        fresh.site !== model.site;
      if (changedPage || replaced || (replay && (next.events[0]?.id !== replay.first || next.events.length < replay.length))) {
        // The action picker is independent of the replay cursor. Its render
        // falls back to latest if the pinned marker itself has been evicted.
        reset({keepAction:!changedPage});
      }
      state = next;
      model = fresh;
      panel.hidden = !model;
      $("mapTitle").hidden = !model;
      $("site").hidden = Boolean(model);
      panel.classList.toggle("limited", !next.access);
      paint();
    }

    function step(cursor) {
      if (!replay) return;
      replay.cursor = cursor;
      const e = state.events[cursor - 1];
      clearSelection();
      resetFilters();
      if (e?.kind === "request") {
        host = Policy.canonicalHost(e.host) || e.host;
        picked = e.id;
      }
      paint();
    }
    function play() {
      if (!replay || replay.cursor >= replay.length) return pause();
      write($("mapPlay"), "Pause");
      timer = setTimeout(() => {
        step(replay.cursor + 1);
        play();
      }, 1100);
    }
    $("mapPlay").onclick = () => {
      if (timer) return pause();
      if (replay.cursor === replay.length) step(0);
      play();
    };
    $("mapPrevious").onclick = () => { pause(); step(replay.cursor - 1); };
    $("mapNext").onclick = () => { pause(); step(replay.cursor + 1); };
    $("mapCursor").oninput = e => { pause(); step(e.target.valueAsNumber); };
    $("mapResume").onclick = () => {
      reset({keepAction:true});
      paint();
      $("mapReplay").focus();
    };
    $("mapReplay").onclick = () => {
      if (replay) return $("mapResume").click();
      const length = state.events.length;
      replay = {first:state.events[0].id, length, cursor:length};
      paint();
    };
    $("mapReturn").onclick = () => {
      following = false;
      search.value = "";
      paint();
      destinations.querySelector('[aria-pressed="true"]')?.focus();
    };
    function filter(start) {
      pause();
      page = start;
      clearSelection();
      paint();
    }
    search.oninput = () => filter(0);
    mode.onchange = () => filter(0);
    $("mapReset").onclick = () => { overview(); search.focus(); };
    for (const list of [destinations, $("mapRequests"), $("mapReportList")]) {
      list.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const button = event.target.closest("button");
        if (!button) return;
        const next = event.key === "Home" ? list.firstElementChild :
          event.key === "End" ? list.lastElementChild :
          ["ArrowDown", "ArrowRight"].includes(event.key) ? button.nextElementSibling :
          ["ArrowUp", "ArrowLeft"].includes(event.key) ? button.previousElementSibling : null;
        if (next) {
          event.preventDefault();
          next.focus();
        }
      });
    }
    $("mapPrevPage").onclick = () => filter(page - 1);
    $("mapNextPage").onclick = () => filter(page + 1);
    return {render, bindTab, close, pause};
  }

  globalThis.LiveMap = Object.freeze({create});
})();
