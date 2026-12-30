// The three local cases contain only the same redacted fields used in the shield.
// Do not load popup.js, connect to a browser API or look up a destination.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const clock = new Intl.DateTimeFormat("en-AU", {hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false});
  const time = offset => new Date(new Date(2026, 8, 10, 10, 27, 24).getTime() + offset).toISOString();
  function request(ms, host, type, extra = {}) {
    const row = {time:time(ms), kind:"request", host, type, method:"GET", mode:"standard",
      outcome:"completed", status:200, sendStage:true, responseStage:true, hop:1, ...extra};
    if (["failed", "cancelled"].includes(row.outcome)) {
      delete row.status;
      delete row.responseStage;
      if (row.outcome === "cancelled") delete row.sendStage;
    }
    return row;
  }
  const examples = {
    article: {
      title:"What followed a click on a news story?",
      note:"Follow the redirect on the map and compare it with the separate analytics request.",
      site:"reader.test",
      interactions:[{kind:"click", time:time(0)}],
      events:[
        request(-2300, "reader.test", "main_frame"),
        {kind:"canvas", api:"toDataURL", count:1, time:time(70), host:"reader.test"},
        request(230, "reader.test", "image", {outcome:"redirected",status:302}),
        request(260, "images.reader.test", "image", {chain:3,hop:2}),
        request(520, "plausible.io", "xmlhttprequest", {endpoint:"plausible-event",method:"POST",status:202})
      ]
    },
    checkout: {
      title:"Which services appeared at checkout?",
      note:"Inspect the payment script and the failed request. Can either confirm a payment?",
      site:"market.test",
      interactions:[{kind:"click", time:time(-4400)}, {kind:"submit", time:time(0)}],
      events:[
        request(-6100, "market.test", "main_frame"),
        request(-4180, "market.test", "xmlhttprequest"),
        request(130, "js.stripe.com", "script"),
        request(340, "pay.market.test", "xmlhttprequest", {method:"POST", outcome:"failed"})
      ]
    },
    quiet: {
      title:"Did the click lead to a request?",
      note:"A reader expanded a paragraph. Compare the earlier page load with the five seconds after the click.",
      site:"garden.test",
      interactions:[{kind:"click", time:time(0)}],
      events:[
        request(-8700, "garden.test", "main_frame"),
        request(-8200, "garden.test", "stylesheet"),
        request(-7850, "pictures.garden.test", "image"),
        request(7600, "garden.test", "xmlhttprequest", {status:204})
      ]
    }
  };
  let state;
  const modal = $("detail");
  $("close").onclick = () => modal.close();
  function detail(event) {
    map.pause();
    const content = $("content");
    content.replaceChildren();
    if (event.kind === "request") {
      PopupInsights.detail(event, state, title => { $("detailTitle").textContent = title; });
      // The offline review does not offer the extension's protection controls.
      $("next").textContent = RequestInspector.assess(event, state.site).next;
    } else {
      $("detailTitle").textContent = "Canvas read";
      const info = RequestInspector.assess(event, state.site);
      for (const line of [event.host + " · " + clock.format(new Date(event.time)),
        event.api + " · " + event.count + (event.count === 1 ? " call" : " calls"), info.explanation, info.next]) {
        const p = document.createElement("p");
        p.textContent = line;
        content.append(p);
      }
    }
    modal.showModal();
    modal.scrollTop = 0;
  }
  const map = LiveMap.create({detail, tabControls:{blockAction:() => null}, fail(error) {
    $("error").textContent = error.message;
    $("error").hidden = false;
  }});
  function activity(event) {
    const row = $("event").content.firstElementChild.cloneNode(true);
    row.dataset.id = event.id;
    row.querySelector("time").textContent = clock.format(new Date(event.time));
    const signal = event.kind === "canvas";
    row.classList.toggle("signal", signal);
    PopupInsights.row(row, event, signal ? "Page report" : RequestInspector.outcome(event));
    row.onclick = () => detail(event);
    return row;
  }
  function load(key) {
    const sample = examples[key];
    state = {pageId:key, site:sample.site, interactions:sample.interactions, interactionsAvailable:true,
      instrumented:true, access:true, partial:false, dropped:0, mode:"standard",
      events:sample.events.map((event, i) => event.kind === "request"
        ? {id:i+1,chain:i+1,thirdParty:event.host !== sample.site, ...event} : {id:i+1,...event})};
    state.investigation = {...Investigation.analyse(state), status:"off", days:0};
    for (const button of $("examples").children) button.setAttribute("aria-pressed", String(button.dataset.example === key));
    $("scenario").textContent = sample.title;
    $("context").textContent = sample.note;
    $("eventCount").textContent = state.events.length + " events · Newest first";
    map.render(state);
    PopupInsights.timeline($("activity"), state, activity);
  }
  for (const button of $("examples").children) button.onclick = () => load(button.dataset.example);
  load("article");
})();
