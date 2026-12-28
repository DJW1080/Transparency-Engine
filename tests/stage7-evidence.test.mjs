import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/trace-log.js";

const scope = {tabId:3, documentId:"doc", browser:"Firefox"};
const request = {...scope, frameId:0, method:"GET", type:"xmlhttprequest", requestId:"r",
  url:"https://analytics.google.com/g/collect"};
const marked = log => ({...request, url:request.url + "?a=1&a=" + encodeURIComponent(log.testAddress)});

test("a fresh fictional marker is independent of real field monitoring and the general query check", () => {
  for (const options of [{}, {email:true}, {query:true}, {email:true, query:true}]) {
    const log = TraceLog.create({...scope,...options});
    assert.equal(log.testAddress, "");
    log.network(request,"start");
    assert(!("testHint" in log.events[0]));
  }
  const log = TraceLog.create({...scope,test:true});
  const address = log.testAddress;
  assert.match(address,/^te-[a-f0-9]{32}@example[.]invalid$/);
  assert(!log.signal({api:"email",script:"shop.test"}));
  assert(!log.signal({api:"fetch",script:"shop.test"}));
  const hit = marked(log);
  assert(!log.network({...hit,tabId:7},"start"));
  assert(!log.network({...hit,documentId:"elsewhere"},"start"));
  assert(!log.network({...hit,frameId:1},"start"));
  assert(!log.network({...hit,incognito:true},"start"));
  log.network(hit,"start");
  assert.equal(log.events[0].testHint,"exact");
  assert.equal(log.events[0].queryHint,undefined);
  assert(log.mark());
  assert(log.finishComparison());
  const info = TraceLog.explain(log.events[0],log.events);
  assert.match(info.data,/matched/);
  assert.match(info.data,/confirm delivery/);
  assert.doesNotMatch(JSON.stringify([log.events,log.comparison,info]),/te-[a-f0-9]{32}|@example|%40|[?]a=/);
  log.clear();
  assert.notEqual(log.testAddress,address);
  assert.equal(log.comparison,null);
  log.network(hit,"start");
  assert.equal(log.events[0].testHint,"none");
  log.erase();
  assert.equal(log.testAddress,"");
  assert.deepEqual(log.events,[]);
});

test("exact matching checks a whole decoded query value on each redirect step", () => {
  const log = TraceLog.create({...scope, query:true, test:true});
  const address = log.testAddress;
  const val = encodeURIComponent(address);
  const hit = marked(log);
  log.network(hit,"start");
  log.network({...hit,statusCode:307},"redirect");
  log.network({...request,url:"https://shop.test/?ref=other%40example.invalid"},"start");
  assert.deepEqual(log.events.map(r=>[r.hop,r.queryHint,r.testHint]),
    [[1,"possibleEmail","exact"],[2,"possibleEmail","none"]]);
  for (const part of [address, "?"+val+"=1","#?p="+address,"?x=a"+val,"?x="+val+".",
    "?x="+encodeURIComponent(val),"?x="+address.toUpperCase(),"?x=https://shop.test/?id="+val]) {
    log.network({...request,url:"https://shop.test/"+part},"start");
    assert.equal(log.events.at(-1).testHint,"none");
  }
  log.network({...request,url:"https://shop.test/?l="+"0".repeat(8200)+"&a="+val},"start");
  assert.equal(log.events.at(-1).testHint,"skipped");
  assert(!JSON.stringify(log.events).includes(address.slice(0,30)));
});

test("an exact URL observation cannot create a send or response event", () => {
  const log = TraceLog.create({...scope,test:true});
  const step = marked(log);
  const stages = () => RequestEvidence.stages(log.events[0]);
  log.network(step,"start");
  assert.deepEqual(stages(),[]);
  assert(log.network(step,"send"));
  assert.deepEqual(stages(),["Prepared to send"]);
  assert(!log.network({...step,requestId:"other"},"response"));
  assert(!log.network({...step,tabId:99},"response"));
  assert(log.network({...step,fromCache:false},"response"));
  assert.deepEqual(stages(),["Prepared to send","Response started"]);
  log.network(step,"error");
  assert.match(TraceLog.explain(log.events[0],log.events).delivery,/failed after a response/);
  assert(!log.network(step,"response"));
  assert(!("_pending" in log.events[0]));
});

test("only explicit true flags on request rows count as stages, including partial and legacy records", () => {
  const old = {kind:"request",outcome:"completed",status:200};
  assert.deepEqual(RequestEvidence.stages(old),[]);
  assert.deepEqual(RequestEvidence.stages({...old,sendStage:"yes",responseStage:1}),[]);
  assert.deepEqual(RequestEvidence.stages({kind:"canvas",sendStage:true}),[]);
  assert.deepEqual(RequestEvidence.stages({...old,responseStage:true}),["Response started"]);
  assert.match(RequestEvidence.delivery({...old,fromCache:true,responseStage:true}),/cache/);
  assert.match(RequestEvidence.delivery({...old,outcome:"redirected",fromCache:true}),/redirect.*cache/);
  assert.match(RequestEvidence.delivery({...old,outcome:"unconfirmed",responseStage:true}),/unknown/);
  assert.match(RequestEvidence.delivery({...old,outcome:"failed",sendStage:true}),/may already/);
  assert.match(RequestEvidence.delivery({...old,outcome:"cancelled"}),/cancelled/);
});

const explain = fields => RequestEvidence.explain({
  kind:"request", host:"objects.test", type:"xmlhttprequest", method:"POST", ...fields
});

test("a failed POST after a response is still uncertain", () => {
  const result = explain({outcome:"failed", sendStage:true, responseStage:true, body:"private-body"});
  assert.match(result.observed, /POST.*objects\.test.*Prepared to send.*Response started.*Failed/i);
  assert.match(result.possible, /form fields/i);
  assert.match(result.unknown, /data may have passed/i);
  assert.match(result.unknown, /contents.*unknown/i);
  assert.match(result.next, /shield/i);
  assert.doesNotMatch(JSON.stringify(result), /private-body|nothing left|prevented/i);
});

test("cache, HTTP errors and missing stage information retain their own limits", () => {
  const hop = explain({outcome:"redirected", method:"GET", status:307, fromCache:true});
  assert.match(hop.observed, /Redirected.*cached.*307/);
  assert.match(hop.unknown, /no new transfer/);
  assert.match(hop.next, /redirect/i);
  const pending = explain({outcome:"unconfirmed", fromCache:true, responseStage:true});
  assert.match(pending.observed, /Cache reported/i);
  assert.match(pending.unknown, /final outcome is unknown/i);
  const old = explain({outcome:"completed", status:404, sendStage:"yes"});
  assert.match(old.observed, /Completed.*404/);
  assert.doesNotMatch(old.observed, /Prepared to send/);
  assert.match(old.unknown, /HTTP error/);
  assert.match(old.unknown, /send or response signal/i);
  assert.equal(RequestEvidence.explain({kind:"canvas"}), null);
});

test("an identified loader and a measurement request have separate possible uses", () => {
  const loader = explain({host:"www.googletagmanager.com", method:"GET",
    type:"script", endpoint:"gtm-loader", outcome:"completed"});
  const report = explain({host:"analytics.google.com", endpoint:"ga4-collect", outcome:"completed"});
  assert.match(loader.possible, /container ID/i);
  assert.match(loader.unknown, /whether.*ran/i);
  assert.match(report.possible, /event name/i);
  assert.doesNotMatch(report.unknown, /whether.*ran/i);
});

test("a cached HTTP error keeps both the status explanation and the cache limit", () => {
  for (const flags of [{outcome:"cached"}, {outcome:"cached", fromCache:true},
                       {outcome:"completed", fromCache:true}]) {
    const result = explain({...flags, status:404, method:"GET"});
    assert.match(result.observed, /HTTP 404/);
    assert.match(result.unknown, /HTTP error/);
    assert.match(result.unknown, /no new transfer/);
  }
});
