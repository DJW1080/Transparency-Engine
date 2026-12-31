// Shared by the live map and verified local reports. Provider explanations
// come from this installation. Never render a label supplied by a website.
(() => {
  "use strict";
  const methods = new Set(["GET","POST","HEAD","PUT","DELETE","PATCH","OPTIONS","CONNECT","TRACE"]);
  const clock = new Intl.DateTimeFormat("en-GB", {hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  const name = item => item.kind === "click" ? "Click" : "Submit event";
  const key = item => item.kind + item.time;
  function el(tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    return node;
  }
  function label(assessment) {
    const {company, service, category, basis} = assessment;
    return [category, service && service !== category ? service : "", company ? "Possible provider · " + company : "", basis]
      .filter(Boolean).join(" · ");
  }
  function create(panel, open, saved = false) {
    let selected = null, more = false, latest;
    const displayTime = item => saved ? new Date(item.ms).toISOString().slice(0,19).replace("T"," ") + " UTC" :
      clock.format(item.ms) + " local";
    const heading = el("div", "", "story-bar");
    const title = el("strong");
    const picker = el("select");
    picker.setAttribute("aria-label", "Choose a recent action");
    const stats = el("div", "", "story-stats");
    const list = el("div", "", "story-list");
    const expand = el("button", "", "story-more");
    const note = el("p", "", "story-note");
    const id = panel.id + "Rows";
    list.id = id;
    expand.setAttribute("aria-controls", id);
    heading.append(title, picker);
    picker.onchange = () => {
      selected = picker.value || null;
      more = false;
      render(latest);
    };
    expand.onclick = () => { more = !more; render(latest); };
    function clear() {
      selected = latest = null;
      more = false;
      panel.hidden = true;
      panel.replaceChildren();
      list.replaceChildren();
      picker.replaceChildren();
      delete picker.dataset.choices;
    }
    function render(snapshot) {
      const stories = Investigation.stories(snapshot);
      if (!stories.length) return clear();
      latest = snapshot;
      const item = stories.find(s => key(s) === selected) || stories.at(-1);
      if (selected && key(item) !== selected) selected = null;
      if (!panel.hasChildNodes()) panel.append(heading, stats, list, expand, note);
      panel.hidden = false;
      title.textContent = name(item) + " · " + displayTime(item);
      picker.hidden = stories.length < 2;
      const selection = stories.map(key).join("/");
      if (picker.dataset.choices !== selection) {
        picker.dataset.choices = selection;
        const options = [new Option(saved ? "Last recorded action" : "Follow latest", "")];
        stories.slice().reverse().forEach((s,i) => {
          options.push(new Option((stories.length-i) + " · " + name(s) + " · " + displayTime(s), key(s)));
        });
        picker.replaceChildren(...options);
      }
      picker.value = selected || "";
      const summary = [count(item.requests.length,"request"), count(item.destinations.length,"host")];
      if (item.links.length) summary.push(count(item.links.length, "redirect"));
      if (item.reports.length) summary.push(count(item.reports.length, "canvas report"));
      stats.textContent = summary.join(" · ");

      // Keep distinct hostnames in order of first observation. Use a real
      // request as the example for each group, preferably a linked hop.
      const rows = [];
      for (const group of item.destinations) {
        const link = item.links.find(entry => entry.host === group.host);
        const source = link && item.requests.find(e => e.id === link.ids[0]);
        const event = (link && group.rows.find(e => e.id === link.ids[1])) ||
          group.rows.find(e => e.endpoint) || group.rows[0];
        const info = RequestInspector.assess(event, snapshot.site);
        const subtitle = [methods.has(event.method) ? event.method : "Other", RequestInspector.outcome(event)];
        if (source) subtitle.push("Redirect from " + Policy.canonicalHost(source.host));
        if (group.rows.length > 1) subtitle.push("1 of " + group.rows.length + " requests");
        rows.push({event, title:group.host, detail:subtitle.join(" · "), hint:label(info), linked:!!link});
      }
      for (const event of item.reports) {
        const pos = snapshot.events.indexOf(event) + 1;
        rows.push({event, title:"Canvas read reported · " + event.host,
          detail:event.api + " · " + count(event.count,"call") + (saved ? " · Row " + pos : ""),
          hint:"Page report · May be delayed or imitated"});
      }
      rows.sort((a,b) => a.event.id - b.event.id);
      const shown = more ? rows : rows.slice(0,3);
      expand.hidden = rows.length <= 3;
      expand.textContent = more ? "Show fewer" : "Show all " + rows.length + " entries";
      expand.setAttribute("aria-expanded", String(more));
      const old = new Map([...list.children].map(b => [b.dataset.row, b]));
      const focused = document.activeElement;
      shown.forEach(({event,title,detail,hint,linked}, index) => {
        const rowId = String(event.id), canvas = event.kind === "canvas";
        const button = old.get(rowId) || el(saved && canvas ? "div" : "button", "", "story-row");
        old.delete(rowId);
        if (!button.dataset.row) {
          button.dataset.row = rowId;
          button.append(el("span","","story-time"),el("strong"),el("span","","story-result"),el("span","","story-basis"));
          if (!canvas) button.dataset.requestId = rowId;
        }
        const delta = Investigation.observedAt(event) - item.ms;
        const text = ["+" + delta + " ms", title, detail, hint];
        text.forEach((value,i) => {
          if (button.children[i].textContent !== value) button.children[i].textContent = value;
        });
        if (button.tagName === "BUTTON") {
          button.title = saved ? "View signed request" : "View activity " + rowId;
          button.onclick = () => {
            if (button.isConnected && latest?.events.includes(event)) open(event,linked);
          };
        }
        if (list.children[index] !== button) list.insertBefore(button, list.children[index] || null);
      });
      for (const row of old.values()) row.remove();
      if (focused !== document.activeElement && focused?.isConnected && list.contains(focused)) focused.focus({preventScroll:true});
      const coverage = RequestInspector.coverage(snapshot);
      const evidence = rows.length ? "Timing alone cannot show cause or delivery." :
        "No matching activity so far. Other activity may be invisible.";
      note.textContent = [...coverage, "Up to 5 seconds after this event, until the next action.", evidence].join(" ");
    }
    return {render,clear};
  }
  globalThis.ActionView = Object.freeze({create, label});
})();
