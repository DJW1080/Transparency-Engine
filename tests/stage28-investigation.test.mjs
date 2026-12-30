import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/engine.js";
import "../chrome/engine.js";
import "../extension/investigation.js";

const site = "shop.test", host = "cdn.test";
const time = ms => new Date(1780000000000 + ms).toISOString();
const request = (id, changes) => Object.freeze({
  kind:"request", id, host, time:time(id * 100), method:"GET", type:"image",
  outcome:"completed", chain:id, hop:1, ...changes
});
const report = (id, changes) => Object.freeze({
  kind:"canvas", id, host:site, time:time(id * 100), api:"toBlob", count:1, ...changes
});
const check = (events, changes) => Investigation.analyse(Object.freeze({site, events:Object.freeze(events), ...changes}));
const empty = {findings:[], total:0};

test("a single ordinary request, a same-host write or the page load needs no automatic lead", () => {
  assert.deepEqual(check([request(1)]), empty);
  assert.deepEqual(check([request(1,{host:site,method:"POST"}), request(3,{host:"SHOP.test."})]), empty);
  assert.deepEqual(check([request(1,{type:"main_frame",method:"POST"}), request(2)]), empty);
  assert.deepEqual(check([request(1,{host:"accounts.google.com", type:"script", endpoint:"google-signin"})]), empty);
});

test("each destination shows its highest-priority evidence, backed by retained activity IDs", () => {
  const seen = check([
    request(7), request(9),
    request(10,{host:"post.test",method:"POST",outcome:"failed"}),
    request(11,{host:"post.test",method:"PUT",outcome:"unconfirmed"}),
    request(12,{host:"Tenant.Clarity.ms.",outcome:"cancelled"}),
    request(13,{host:"www.google-analytics.com",method:"POST",endpoint:"ga4-collect"}),
    request(14,{host:"www.google-analytics.com",method:"POST"}),
    request(15,{host:"id.rlcdn.com",endpoint:"liveramp-pixel",outcome:"cached"})
  ], {partial:true,dropped:6});
  assert.equal(seen.total, 5);
  assert.deepEqual(seen.findings.map(f => [f.kind,f.host,f.ids]), [
    ["endpoint","id.rlcdn.com",[15]], ["endpoint","www.google-analytics.com",[13]],
    ["write","post.test",[11]], ["listed","tenant.clarity.ms",[12]], ["repeat",host,[7,9]]
  ]);
  assert.match(seen.findings[0].title, /LiveRamp/);
  assert.match(seen.findings[1].title, /Google Analytics/);
  assert.match(seen.findings[2].title, /PUT/);
  assert.doesNotMatch(JSON.stringify(seen), /was sent|safe\b|delivered|third.party|proved|dangerous|blocked by/i);
});

test("timing uses the nearest non-navigation request either side of a batched report, within 5 s", () => {
  for (const [events,ids] of [
    [[report(1),request(2,{time:time(5100)})],[1,2]],
    [[request(1),report(2,{time:time(5100)})],[1,2]],
    [[request(3),report(7),request(8,{host:"near.test"})],[7,8]],
    [[report(6),report(7),request(8)],[7,8]]
  ]) {
    const {findings,total} = check(events);
    assert.equal(total,1);
    assert.equal(findings[0].kind,"nearby");
    assert.deepEqual(findings[0].ids,ids);
    assert.equal(findings[0].host,events.at(-1).kind === "request" ? events.at(-1).host : host);
    assert.match(findings[0].detail,/timing/i);
    assert.match(findings[0].detail,/cannot|unknown|does not/i);
  }
  for (const row of [
    request(2,{time:time(5101)}), request(2,{time:time(99)}),
    request(2,{time:"invalid"}), request(2,{type:"main_frame"})
  ]) {
    const {findings} = check([report(1),row]);
    assert.equal(findings[0].kind,"canvas");
    assert.deepEqual(findings[0].ids,[1]);
  }
  assert.deepEqual(check([report(5),report(8,{count:4})]).findings.map(f=>f.ids),[[8]]);
});

test("redirect evidence needs adjacent hops in the same browser chain with a new hostname", () => {
  const a = request(9,{chain:4,hop:2,outcome:"redirected",fromCache:true});
  const b = {host:"new.test",chain:4,hop:3,outcome:"failed"};
  const lead = check([a, request(10,{host:site}), request(12,b)],{dropped:8}).findings[0];
  assert.deepEqual([lead.kind,lead.host,lead.ids], ["redirect","new.test",[9,12]]);
  for (const override of [{chain:8},{hop:5},{hop:2},{hop:3.5},{type:"main_frame"},{host:"CDN.test."}]) {
    assert.equal(check([a,request(10,{...b,...override})]).findings.some(f=>f.kind === "redirect"),false);
  }
  assert.deepEqual(check([request(9,{...a,outcome:"completed"}),request(12,b)]),empty);
  assert.deepEqual(check([request(12,b)],{dropped:11}),empty);
  const confused = [a,request(12,b),request(13,{...b,host:"other.test"})];
  assert.equal(check(confused).findings.some(f=>f.kind === "redirect"),false);
});

test("each frame hostname gets one canvas sample, independent of the request checks", () => {
  const rows = [
    report(4,{host:"frame.test",api:"toDataURL"}), request(5,{method:"POST"}),
    report(7,{time:time(6700),api:"getImageData"}), report(8,{host:"frame.test",time:time(7000)})
  ];
  const {findings} = check(rows,{partial:true,dropped:3});
  assert.deepEqual(findings.map(f=>[f.kind,f.ids]), [
    ["write",[5]], ["nearby",[4,5]], ["canvas",[7]]
  ]);
  assert.deepEqual(check([rows[1]]).findings,[findings[0]]);
  assert.deepEqual(check([report(1,{time:"2026Z"}),request(2,{time:"2026Z"})]).findings.map(f=>f.kind),["canvas"]);
});

test("bounded priority list reports the complete group count and picks recent ties deterministically", () => {
  const rows = Array.from({length:200},(_,i)=>request(i+1,{method:"PATCH",host:"h"+i+".test"}));
  const top = check(rows);
  assert.equal(top.total,200);
  assert.deepEqual(top.findings.map(f=>f.ids),[[200],[199],[198],[197],[196],[195]]);
  assert.deepEqual(check(rows),top);
  assert.deepEqual(check([...rows,request(201)]),empty);
});

test("untrusted inputs cannot supply explanations, fabricate IDs or leak private route fields", () => {
  const extra = {url:"https://private.test/",path:"/private",host:"example.test",endpoint:"ga4-collect",
    title:"private",detail:"private",purpose:"private",company:"private",action:"private",_request:"private"};
  assert.deepEqual(check([request(8,extra)]),empty);
  for (const change of [{type:"font"},{method:"DELETE"},{endpoint:"private"}]) {
    const f = check([request(1,{...extra,host:"analytics.google.com",...change})]).findings;
    assert(!f.some(x => x.kind === "endpoint"));
  }
  const data = check([report(8,extra),request(9,{...extra,method:"POST"})]);
  assert.deepEqual(data.findings.map(f=>f.kind),["write","nearby"]);
  assert.doesNotMatch(JSON.stringify(data),/private|https:|example\.test\//i);
  for (const field of ["host","title","detail","ids","kind"]) assert(Object.hasOwn(data.findings[0],field));
  for (const val of [null,{}, {site:"https://private.test",events:[report(1)]}]) {
    assert.deepEqual(Investigation.analyse(val),empty);
  }
  for (const rows of [[],[null],[report(1,{api:"private"})],[report(8,{count:0})],[report(8,{count:10001})],
    [report(8,{host:"private@test.test"})],[request(8,{host:"test.test/private",method:"POST"})],
    [request(8,{type:"p".repeat(65),method:"POST"})],[request(8,{type:"",method:"POST"})],
    [report(3),request(3)],[request(9),report(8)],[report(1.5)]]) assert.deepEqual(check(rows),empty);
});

for (const [label,engine] of [["Firefox",Engine],["Chrome and Edge",ChromeEngine]]) {
  test(label + " live snapshot and offline copy resolve to the same redacted evidence", () => {
    const p = engine.page(site);
    const input = {requestId:"private",type:"image",method:"GET",url:"https://id.rlcdn.com/private.gif?email=private"};
    engine.begin(p,input,"standard");
    engine.finish(p,input,"redirect");
    const next = {...input,url:"https://cdn.test/private"};
    engine.begin(p,next,"standard");
    engine.finish(p,next,"complete");
    const snapshot = engine.snapshot(p,"standard");
    const expected = Investigation.analyse(snapshot);
    assert.deepEqual(expected.findings.map(f=>[f.kind,f.ids]),[["endpoint",[1]],["redirect",[1,2]]]);
    assert.doesNotMatch(JSON.stringify(expected),/private|email=|\.gif/);
    assert.deepEqual(Investigation.analyse(JSON.parse(JSON.stringify(snapshot))),expected);
  });
}
