import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";
import "../extension/investigation.js";
import "../extension/receipts.js";

const {stories, relevantInteractions, analyse} = Investigation;
const site = "shop.test";
const stamp = ms => new Date(Date.UTC(2026, 11, 30) + ms).toISOString();
const click = ms => Object.freeze({kind:"click", time:stamp(ms)});
const submit = ms => Object.freeze({kind:"submit", time:stamp(ms)});
const request = (id, ms, extra) => Object.freeze({
  kind:"request", host:"assets.test", method:"GET", type:"image", outcome:"completed",
  chain:id, hop:1, id, time:stamp(ms), ...extra
});
const canvas = (id, ms, extra) => Object.freeze({
  kind:"canvas", host:site, api:"toBlob", count:1, id, time:stamp(ms), ...extra
});
const page = (interactions, events) => Object.freeze({site,
  interactions:Object.freeze(interactions), events:Object.freeze(events)});
const ids = rows => rows.map(r => r.id);

test("earlier receipts, missing markers and invalid marker fields do not create action evidence", () => {
  const events = [request(1, 50)];
  for (const markers of [undefined, null, false, {}, [], [null], [1], [{}],
    [{kind:"change",time:stamp(0)}], [{kind:"click"}], [{time:stamp(0)}],
    [{...click(0), target:"private"}], [{...submit(0), value:"private"}],
    [click(0), {kind:"click",time:"2026-02-30T00:00:00.000Z"}],
    [{kind:"click",time:"2026-12-30T00:00:00.000+00:00"}]]) {
    const input = page(markers, events);
    assert.deepEqual(stories(input), []);
    assert.deepEqual(relevantInteractions(input), []);
    assert.deepEqual(analyse(input), {findings:[], total:0});
  }
  assert.deepEqual(stories({...page([click(0)],events), site:"https://shop.test/private"}), []);
  assert.deepEqual(stories({site, events}), []);
  assert.deepEqual(stories(null), []);
});

test("out-of-order clocks or IDs suppress timing and preserve ordinary independent findings", () => {
  const post = request(3, 1000, {method:"POST",type:"xmlhttprequest"});
  for (const input of [
    page([click(300), submit(200)], [post]),
    page([click(0)], [request(1, 1001), post]),
    page([click(0)], [request(1, 100, {time:"invalid"}), post]),
    page([click(0)], [request(1, 100, {time:"2026-12-30T24:00:00.000Z"}), post])
  ]) {
    assert.deepEqual(stories(input), []);
    assert.deepEqual(relevantInteractions(input), []);
    assert.equal(analyse(input).findings[0].kind, "write");
  }
  for (const id of [0, -1, 1.5, 3, 4, "1", Number.MAX_SAFE_INTEGER+1]) {
    assert.deepEqual(stories(page([click(0)], [request(id, 100), post])), []);
  }
});

test("five seconds is inclusive, the next action owns ties and late events stay out", () => {
  const input = page([click(100), submit(100), click(4000), submit(12000)], [
    request(40,99), request(41,100), canvas(42,100), request(43,3999),
    request(44,4000), canvas(45,9000), request(46,9001), request(47,11999),
    canvas(48,12000), request(49,17000), request(50,17001)
  ]);
  const result = stories(input);
  assert.deepEqual(result.map(s => ids(s.requests)), [[],[41,43],[44],[49]]);
  assert.deepEqual(result.map(s => ids(s.reports)), [[],[42],[45],[48]]);
  assert.deepEqual(result.map(s => s.kind), ["click","submit","click","submit"]);
  assert.deepEqual(relevantInteractions(input), [submit(100),click(4000),submit(12000)]);
  assert.equal(result[1].requests[0], input.events[1]);
  assert.equal(result[3].ms, Date.parse(stamp(12000)));
});

test("a quiet action remains visible without saving it or carrying earlier rows forwards", () => {
  const quiet = page([click(0)], []);
  assert.equal(stories(quiet).length, 1);
  assert.deepEqual(stories(quiet)[0].destinations, []);
  assert.deepEqual(relevantInteractions(quiet), []);
  assert.equal(analyse(quiet).total, 0);
  const input = page([click(0), submit(500), click(8000)], [request(23,50), request(24,6000)]);
  assert.deepEqual(stories(input).map(s => ids(s.requests)), [[23],[],[]]);
  const kept = relevantInteractions(input);
  assert.deepEqual(kept, [click(0)]);
  assert.deepEqual(stories({...input,interactions:kept}), [stories(input)[0]]);
});

test("only eligible resource steps and bounded page reports populate a story", () => {
  const input = page([click(0)], [
    request(1,0,{type:"main_frame"}), request(2,1,{host:"private@shop.test"}),
    request(3,2,{outcome:"guessed"}), request(4,3,{method:""}), request(5,4,{type:"x".repeat(65)}),
    canvas(6,5,{api:"secret"}), canvas(7,6,{count:0}), canvas(8,7,{count:10001}),
    canvas(9,8,{count:10000}), request(10,9,{host:"ASSETS.TEST."}),
    request(11,10,{host:"assets.test",outcome:"failed"}), request(12,11,{host:"other.test",outcome:"cancelled"})
  ]);
  const [item] = stories(input);
  assert.deepEqual(ids(item.reports), [9]);
  assert.deepEqual(ids(item.requests), [10,11,12]);
  assert.deepEqual(item.destinations.map(group => [group.host, ids(group.rows)]),
    [["assets.test",[10,11]],["other.test",[12]]]);
  assert.deepEqual(relevantInteractions(page([click(0)], [canvas(5,14)])), [click(0)]);
});

test("one ordinary request can support a finding only after a recorded marker", () => {
  const row = request(52,200,{host:site});
  for (const marker of [click(200),submit(200)]) {
    const input = page([marker], [row]);
    const {findings,total} = analyse(input);
    assert.equal(total,1);
    assert.equal(findings[0].kind,"action");
    assert.deepEqual(findings[0].ids,[52]);
    assert.equal(findings[0].host,site);
    assert.match(findings[0].title, new RegExp(marker.kind));
    assert.match(findings[0].detail,/timing.*cannot/i);
  }
  assert.equal(analyse(page([click(201)],[row])).total,0);
  assert.equal(analyse(page([click(0)],[request(1,5001)])).total,0);
  const input = page([click(0),submit(500)], [row, request(57,501), request(58,502,{host:"other.test"})]);
  assert.deepEqual(analyse(input).findings[0].ids, [57]);
  const stronger = analyse(page([click(0)], [row,request(53,203,{method:"POST",type:"xmlhttprequest"})]));
  assert.deepEqual(stronger.findings.map(f => f.kind), ["write"]);
});

test("only consecutive linked redirects within one action produce a journey", () => {
  const from = request(60,5,{host:"first.test",chain:6,hop:4,outcome:"redirected",fromCache:true});
  const middle = request(63,10,{host:"second.test",chain:6,hop:5,outcome:"redirected"});
  const to = request(66,20,{host:"last.test",chain:6,hop:6});
  const firstLink = {host:"second.test",ids:[60,63]}, secondLink = {host:"last.test",ids:[63,66]};
  const rows = [from,canvas(61,7),request(62,9),middle,to];
  assert.deepEqual(stories(page([click(0)], rows))[0].links,[firstLink,secondLink]);
  assert.deepEqual(stories(page([click(0),submit(10)], rows)).map(s => s.links),[[],[secondLink]]);
  assert.deepEqual(stories(page([click(0),submit(20)], rows)).map(s => s.links),[[firstLink],[]]);
  for (const altered of [{chain:8},{hop:6},{hop:4},{hop:0},{host:"first.test"},{type:"main_frame"},{time:stamp(5001)}]) {
    assert.deepEqual(stories(page([click(0)], [from,{...middle,...altered}]))[0].links,[]);
  }
  for (const outcome of ["completed","cached","failed","unconfirmed","cancelled"]) {
    assert.deepEqual(stories(page([click(0)], [{...from,outcome},middle]))[0].links,[]);
  }
});

test("redirects compare canonical hostnames and link to the same destination keys used by the view", () => {
  const first = request(12,0,{host:"CDN.test.",outcome:"redirected"});
  const second = request(13,1,{host:"cdn.test",chain:12,hop:2,outcome:"redirected"});
  const third = request(14,2,{host:"NEXT.test.",chain:12,hop:3});
  const [story] = stories(page([click(0)], [first,second,third]));
  assert.equal(story.destinations.length,2);
  assert.deepEqual(story.links,[{host:story.destinations[1].host,ids:[13,14]}]);
});

test("bounded review accepts eight markers and two hundred retained rows, rejecting oversize records", () => {
  const markers = Array.from({length:8}, (_,i) => click(i*1000));
  const events = Array.from({length:200}, (_,i) => request(i+67,i*40));
  const input = page(markers,events);
  const result = stories(input);
  assert.equal(result.length,8);
  assert.deepEqual(result.flatMap(s => ids(s.requests)),ids(events));
  assert.ok(result.every(s => s.destinations.length === 1));
  assert.deepEqual(relevantInteractions(input),markers);
  assert.deepEqual(stories(page([...markers,click(8000)],events)),[]);
  assert.deepEqual(stories(page(markers,[...events,request(267,8000)])),[]);
});

test("redacted Firefox and Chromium action reports reproduce the same source references offline", async t => {
  // Stand in for a profile that already has a local key. The extension
  // performs the full signing and verification with Web Crypto.
  const pair = await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);
  const db = {
    close() {},
    transaction() {
      const tx = {objectStore:() => ({get() {
        const request = {result:pair};
        queueMicrotask(() => { request.onsuccess(); tx.oncomplete(); });
        return request;
      }})};
      return tx;
    }
  };
  globalThis.indexedDB = {open() {
    const request = {result:db};
    queueMicrotask(() => request.onsuccess());
    return request;
  }};
  t.after(() => { delete globalThis.indexedDB; });
  for (const engine of [Engine, ChromeEngine]) {
    const p = engine.page(site);
    const details = {url:"https://assets.test/private?secret=value", method:"GET", type:"image",
      timeStamp:Date.now()-6000,requestId:"real-request-id",thirdParty:true,frameId:0};
    engine.begin(p,details,"standard");
    assert(engine.finish(p,{...details,statusCode:200},"complete"));
    const snapshot = engine.snapshot(p,"standard");
    const epoch = Date.parse(snapshot.events[0].startedAt);
    const marker = {kind:"click",time:new Date(epoch-5000).toISOString()};
    const quiet = {kind:"submit",time:new Date(epoch+100).toISOString()};
    const live = {...snapshot, interactions:[marker,quiet]};
    const kept = relevantInteractions(live);
    assert.deepEqual(kept,[marker]);
    const report = {...snapshot, interactions:kept, investigation:{version:1,automatic:true,...analyse(live)}};
    const exported = JSON.stringify(await Receipts.create(report));
    assert.doesNotMatch(exported,/secret|private|real-request-id|pageId|target|documentId|_request/);
    const signed = JSON.parse(exported);
    await Receipts.verify(signed);
    const offline = signed.snapshot;
    assert.deepEqual(stories(offline), [stories(live)[0]]);
    assert.deepEqual(analyse(offline),analyse(live));
    assert.deepEqual(Object.keys(offline.interactions[0]).sort(),["kind","time"]);
    assert.equal(offline.investigation.findings[0].kind,"action");
    assert.equal("interactions" in snapshot,false);
    for (const mutate of [
      snapshot => { snapshot.events[0].startedAt = snapshot.events[0].time; },
      snapshot => { snapshot.interactions[0].kind = "submit"; },
      snapshot => { snapshot.interactions[0].time = stamp(0); },
      snapshot => { delete snapshot.interactions; },
      snapshot => { snapshot.investigation.findings[0].ids[0]++; }
    ]) {
      const modified = structuredClone(signed);
      mutate(modified.snapshot);
      await assert.rejects(Receipts.verify(modified), /checkpoint/i);
    }
  }
});

test("browser start times select the right action independently of processing order", () => {
  const events = [99, 100, 400, 399, 5400, 5401].map((start,i) =>
    request(i+1,6000+i,{startedAt:stamp(start)}));
  const input = page([click(100),submit(400)], events);
  assert.deepEqual(stories(input).map(s => ids(s.requests)), [[2,4],[3,5]]);
  assert.deepEqual(analyse(page([click(100)],[events[0]])).findings, []);
  for (const startedAt of [null, false, 20, stamp(6100), "broken", stamp(300).replace("Z","+00:00")]) {
    const row = request(1,6000,{startedAt});
    assert(Number.isNaN(Investigation.observedAt(row)));
    assert.deepEqual(relevantInteractions(page([click(1500)],[row])), []);
  }
  assert.equal(Investigation.observedAt(request(1,500)), Date.parse(stamp(500)));
});

test("a completed request queued before a click creates no action finding in either engine", () => {
  const now = Date.now();
  const marker = {kind:"click", time:new Date(now-10).toISOString()};
  for (const engine of [Engine, ChromeEngine]) {
    for (const timeStamp of [now-100+0.75, null, undefined, -1, Infinity, now+60000]) {
      const p = engine.page(site);
      const details = {url:"https://assets.test/", method:"GET", type:"image",
        requestId:"queued", frameId:0, thirdParty:true, timeStamp};
      engine.begin(p,details,"standard");
      engine.finish(p,{...details,timeStamp:now-80,statusCode:200},"complete");
      const snap = {...engine.snapshot(p,"standard"),interactions:[marker]};
      assert.equal(snap.events[0].startedAt, timeStamp > 0 && timeStamp < now ?
        new Date(now-100).toISOString() : null);
      assert.deepEqual(relevantInteractions(snap), []);
      assert.equal(analyse(snap).total, 0);
    }
  }
});

test("Inspector rejects contradictory redirects and labels a genuine gap", () => {
  const from = request(1,0,{host:"start.test",outcome:"redirected"});
  const to = request(2,1,{chain:1,hop:2});
  assert.equal(RequestInspector.chain(to,[from,to]), "start.test → assets.test");
  assert.equal(RequestInspector.chain(from,[from,{...to,hop:3}]), "start.test → Missing steps → assets.test");
  for (const [first,second] of [[{...from,outcome:"completed"},to], [from,{...to,hop:1}],
    [from,{...to,id:1}], [from,{...to,hop:0}], [from,{...to,type:"main_frame"}], [to,from]]) {
    for (const row of [first,second]) assert.equal(RequestInspector.chain(row,[first,second]), "");
  }
});
