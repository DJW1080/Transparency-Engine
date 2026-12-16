import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/evidence.js";
import "../extension/trace-log.js";

const opts = {tabId:5, documentId:"example", browser:"Chrome", canvas:true};
const base = {tabId:5, frameId:0, documentId:"example", requestId:"id1",
  url:"https://plausible.io/api/event?probe=pilot%2Btest%40example.invalid&key=private",
  initiator:"https://store.test/path", method:"POST", type:"xmlhttprequest"};

test("only a separate opt-in can flag a whole email-shaped query value, never a field or a raw parameter", () => {
  for (const consent of [{}, {email:true}, {query:false,email:true}, {query:true}]) {
    const log = TraceLog.create({...opts, ...consent});
    log.network(base, "start");
    log.network(base, "complete");
    const row = log.events[0];
    assert.equal(row.queryHint, consent.query ? "possibleEmail" : undefined);
    assert.doesNotMatch(JSON.stringify(row),/probe|private|invalid|pilot|path|@|%40/);
  }
});

test("query check excludes keys, fragments, substrings, malformed values and oversize addresses", () => {
  const log = TraceLog.create({...opts, query:true});
  const run = path => {
    log.network({...base, url:"https://example.test/" + path}, "start");
    return log.events.at(-1).queryHint;
  };
  for (const path of ["abc@foo.test", "?abc@foo.test=1", "?a=abc@foo", "?a=%20a@foo.test",
    "?a=//abc@foo.test", "#?a=abc@foo.test", "?a=abc%ZZ%40foo.test", "?a=abc@gmail..com",
    "?a=one@foo.test%00", "?a=abc%2540foo.test", "?a=abc@foo.test%0A"]) {
    assert.equal(run(path), "none", path);
  }
  assert.equal(run("?a=1&a=pilot%40example.test"), "possibleEmail");
  assert.equal(run("?a=" + "x".repeat(9000) + "&b=a@foo.test"), "skipped");
});

test("network send boundary is scoped to a pending hop, never confirms delivery and never stores headers", () => {
  const log = TraceLog.create({...opts, query:true});
  assert.equal(log.network(base,"send"),false);
  log.network(base,"start");
  for (const patch of [{requestId:"wrong"}, {documentId:"wrong"}, {tabId:7}, {frameId:2},
    {url:"https://other.test"}, {incognito:true}]) assert.equal(log.network({...base,...patch},"send"),false);
  assert.equal(log.network({...base,requestHeaders:[{value:"secret"}]}, "send"), true);
  assert.equal(log.events.length,1);
  assert.equal(log.events[0].sendStage,true);
  assert.equal(log.events[0].outcome,"unconfirmed");
  log.network({...base,statusCode:307,fromCache:false},"redirect");
  log.network({...base,url:"https://other.test/"},"start");
  assert.equal(log.events[1].sendStage,undefined);
  assert.equal(log.events[1].queryHint,"none");
  log.network({...base,url:"https://other.test/"},"error");
  assert.equal(log.network({...base,url:"https://other.test/"},"send"),false);
  assert.doesNotMatch(JSON.stringify(log.events),/secret|requestHeaders|private|pilot|invalid/);
  log.clear();
  assert.equal(log.network(base,"send"),false);
});

test("explanations distinguish possible disclosure, server receipt, cached responses and failed attempts", () => {
  const log = TraceLog.create({...opts, email:true, query:true});
  log.signal({api:"email",script:"widget.test"});
  log.network(base,"start");
  log.network(base,"send");
  log.network({...base,statusCode:202, fromCache:false},"complete");
  log.network({...base,requestId:"id2"},"start");
  log.network({...base,requestId:"id2"},"error");
  log.network({...base,requestId:"id3",method:"GET"},"start");
  const info = TraceLog.explain(log.events[1], log.events);
  assert.equal(info.frequency,2);
  assert.match(info.delivery,/response/i);
  assert.match(info.data,/email/i);
  assert.match(info.limit,/unknown|cannot/i);
  assert.doesNotMatch(JSON.stringify(info),/pilot|widget|private|invalid|id1/);
  assert.match(TraceLog.explain(log.events[2],log.events).delivery,/failed/i);
  assert.match(TraceLog.explain({...log.events[1],outcome:"redirected",fromCache:true},[]).delivery,/cache/i);
  assert.match(TraceLog.explain({...log.events[1],status:500},[]).delivery,/error/i);
  assert.match(TraceLog.explain({...log.events[1],outcome:"unconfirmed"},[]).delivery,/prepar/i);
  assert.match(TraceLog.explain(log.events[0],log.events).limit,/page|report/i);
});

test("a coincident email read cannot change the classification of an unrelated request", () => {
  const log = TraceLog.create({...opts, email:true, query:true});
  log.network({...base, url:"https://store.test/hits"},"start");
  const before = TraceLog.explain(log.events[0],log.events);
  log.signal({api:"email",script:"shop.test"});
  log.signal({api:"getChannelData",script:"shop.test"});
  assert.deepEqual(TraceLog.explain(log.events[0],log.events),before);
  assert.equal(log.events.length,2);
  assert.equal(TraceLog.explain(log.events[1],log.events).frequency,1);
  const audio = TraceLog.create({...opts, audio:true});
  assert(audio.signal({api:"getChannelData",script:"shop.test"}));
  assert(audio.signal({api:"copyFromChannel",script:"shop.test"}));
  assert.match(TraceLog.explain(audio.events[0],audio.events).data,/audio/i);
  assert.equal(audio.events[0].kind,"read");
});

test("added providers require a reviewed exact path, method and type without broadening blocking", () => {
  for (const [host,path,method,type,expected] of [
    ["plausible.io","/api/event","POST","xmlhttprequest","plausible-event"],
    ["static.cloudflareinsights.com","/beacon.min.js","GET","script","cloudflare-beacon"]
  ]) {
    const capture = (server,route,verb,kind) => {
      const event = {host:server, method:verb, type:kind};
      const fields = RequestInspector.capture({events:[],next:1},{...event, url:"https://"+server+route+"?private"},server,"Chrome");
      return RequestInspector.describe({...event,...fields}).basis === "Endpoint match" ? fields.endpoint : undefined;
    };
    assert.equal(capture(host,path,method,type),expected);
    assert.equal(capture(host,path,method==="GET"?"POST":"GET",type),undefined);
    assert.equal(capture(host,path,method,"font"),undefined);
    assert.equal(capture(host,path+"/more",method,type),undefined);
    assert.equal(capture(host+".example",path,method,type),undefined);
    assert.equal(Policy.classify(host),null);
  }
});
