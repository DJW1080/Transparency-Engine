// External browser exercise. Mount the shipped component on an idle Trace
// page, without starting a watch, patching browser APIs or sending traffic.
(pause = false) => {
  const check = (ok, label) => { if (!ok) throw Error("Stage 17 exercise · " + label); };
  const root = document.getElementById("traceReview");
  const status = document.getElementById("reviewStatus");
  const live = document.getElementById("live");
  check(live.hidden && root.hidden, "use a fresh idle Trace");
  const shell = document.createElement("div");
  shell.style.cssText = "width:288px;max-width:100%;margin:auto";
  const saved = document.createComment("return review");
  root.before(saved);
  shell.append(status, root);
  document.querySelector("main").append(shell);
  const image = id => ({
    id, time:20000 + (id-1)*100, kind:"request", type:"image", method:"GET",
    host:"media.test", outcome:"completed", status:200, chain:id, hop:1, testHint:"none"
  });
  const read = {id:1, time:20000, kind:"read", api:"email", script:""};
  const example = [read, ...[2,3,4,5,6].map(image),
    {...image(7), outcome:"redirected", status:307, testHint:"exact"},
    {...image(8), host:"cdn.test", chain:7, hop:2}];
  const session = events => ({until:Date.now()+300000, log:{events, dropped:0},
    reviewOptions:{email:true, test:true}});
  let watch = session(example);
  const view = TraceReviewView.create(root, {
    status, read:() => watch,
    name:e => e.kind === "request" ? e.method + " · " + e.host : "Email field read",
    script:() => "Script host unavailable", resource:type => type,
    showRow(id, panel) {
      const row = watch.log.events.find(e => e.id === id);
      check(row, "unretained row");
      const title = document.createElement("h3");
      title.textContent = "Row " + id + " · " + (row.host || "Email field read");
      panel.append(title);
    },
    restore() {}
  });
  const $ = selector => root.querySelector(selector);
  const action = name => '[data-review="' + name + '"]';
  const pick = id => '[data-row="' + id + '"]';
  const click = selector => {
    const el = $(selector);
    check(el && !el.disabled && el.getClientRects().length, "missing control " + selector);
    el.focus();
    el.click();
  };
  const says = text => root.innerText.includes(text);
  const fits = () => check(root.scrollWidth <= root.clientWidth + 1, "overflow at narrow width");
  const gone = () => check(root.hidden && root.childElementCount === 0, "withdrawal");
  try {
    view.open(1, "nearby");
    if (pause) {
      shell.style.width = "100%";
      setTimeout(() => { view.close(); saved.replaceWith(status, root); shell.remove(); }, 300000);
      return true;
    }
    check(says("7 requests") && says("2 destinations") && says("1 exact test-address match"), "busy page");
    click('[data-host="media.test"]');
    check(root.querySelectorAll("[data-row]").length === 6 && $(pick(7)).closest("li").innerText.includes("Test address matched"), "hidden sixth match");
    fits();
    click(pick(7));
    click(action("steps"));
    check(says("HTTP 307") && says("HTTP 200") && says("No exact query match"), "per-step evidence");
    click(pick(8));
    click(action("back"));
    check(document.activeElement === $(pick(8)), "return to step");
    click(action("back"));
    check(document.activeElement === $(action("steps")), "return to request");
    click(action("back"));
    check(document.activeElement === $(pick(7)), "return to original result");

    view.close();
    const longName = "subdomain".repeat(6) + ".test";
    const many = Array.from({length:199}, (_, i) => ({...image(i+2), time:20000,
      host:i < 25 ? longName : "s" + i + ".test"}));
    watch = session([read, ...many]);
    view.open(1, "nearby");
    fits();
    click(action("hosts1"));
    const group21 = '[data-group="20"]';
    click(group21);
    click(action("back"));
    check(document.activeElement === $(group21), "destination 21 focus");
    click(action("hosts-1"));
    click("[data-group='0']");
    click(action("requests1"));
    check(says("Same recorded time") && !!$(pick(22)), "tied 21st row");
    click(pick(22));
    click(action("back"));
    check(document.activeElement === $(pick(22)), "request 21 focus");
    const old = $(pick(22));
    watch.log.events.shift();
    watch.log.events.push(image(201));
    watch.log.dropped++;
    old.click();
    gone();
    check(status.innerText.includes("Earlier rows were discarded"), "withdrawal warning");
    view.open(2, "nearby");
    check(says("Earlier rows were discarded"), "partial reopen");

    view.close();
    watch = session([read, {...image(2), outcome:"unconfirmed", status:undefined, testHint:"skipped"}]);
    watch.limited = watch.partial = true;
    view.open(1, "nearby");
    check(says("Coverage was incomplete") && says("1,000") && says("skipped"), "limits");
    click("[data-host]");
    const stable = $(pick(2));
    stable.focus();
    watch.log.events[1].outcome = "completed";
    watch.log.events[1].status = 204;
    watch.log.events.push({...image(3), testHint:"exact"});
    view.update();
    view.open(1, "nearby");
    view.open(2, "steps");
    check(says("HTTP 204") && says("New activity available") && !$(pick(3)) &&
      document.activeElement === stable && stable === $(pick(2)), "only Refresh can replace an open review");
    click(action("refresh"));
    check(says("2 requests") && says("1 exact test-address match"), "fresh review");
    stable.click();
    check(!$(".reviewDetail"), "retired button");
    const another = $("[data-host]");
    watch = session([...example]);
    another.click();
    gone();
    view.open(1, "nearby");
    watch.until = Date.now()-1;
    click("[data-host]");
    gone();

    watch = session([read, {...image(2), time:19999, outcome:"redirected", status:307}]);
    view.open(1, "nearby");
    check(says("Could not compare times") && !$("[data-host]"), "clock gap");
    view.close();
    view.open(2, "steps");
    check(says("Next step unknown") && !says("Received earlier"), "unknown next step");
    view.close();
    watch = session([read, {...image(2), hop:2, outcome:"redirected", status:307, fromCache:true},
      {...image(3), host:"other.test", time:25100, chain:2, hop:3}]);
    view.open(1, "nearby");
    check(says("1 request") && !$('[data-host="other.test"]'), "outside-window totals");
    click("[data-host]");
    click(pick(2));
    click(action("steps"));
    check(says("Outside nearby window") && says("Missing steps") && says("cached"), "partial chain");
    view.close();
    watch = session([image(1)]);
    watch.reviewOptions = {};
    view.open(1, "nearby");
    check(says("Read checks were off"), "disabled read reports");
    view.close();
    watch.reviewOptions.email = true;
    view.open(1, "nearby");
    check(says("No reports observed"), "enabled and empty");
    view.close();
    for (const key of ["action","repeat"]) {
      watch = {...session([...example]), [key]:true};
      view.open(1, "nearby");
      gone();
    }
    return true;
  } finally {
    if (!pause) {
      view.close();
      saved.replaceWith(status, root);
      shell.remove();
    }
  }
}
