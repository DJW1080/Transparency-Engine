import test from "node:test";
import assert from "node:assert/strict";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/receipts.js";
import "../extension/compare.js";
import "../extension/destination-history.js";

const key = () => crypto.subtle.generateKey({name:"ECDSA", namedCurve:"P-256"}, false, ["sign", "verify"]);
const pair = await key();
const canvas = {kind:"canvas", host:"shop.test", api:"toBlob", count:2};
const request = (host = "media.test", changes) => ({kind:"request", host, method:"GET", type:"image",
  outcome:"completed", time:"2025-01-01T00:00:01.000Z", ...changes});

// Node has no IndexedDB. Return the supplied key for the real extension signer.
async function save(id, events, fields = {}, signer = pair) {
  globalThis.indexedDB = {open() {
    const request = {result:{close() {}, transaction() {
      const tx = {objectStore:() => ({get() {
        const result = {result:signer};
        queueMicrotask(() => { result.onsuccess(); tx.oncomplete(); });
        return result;
      }})};
      return tx;
    }}};
    queueMicrotask(() => request.onsuccess());
    return request;
  }};
  try {
    const receipt = await Receipts.create({site:"shop.test", browser:"Firefox", mode:"standard",
      version:"0.13.0", policyVersion:"1", identificationVersion:1, instrumented:true,
      fullHostAccess:true, partial:false, dropped:0, ...fields, events});
    return {id, expires:Date.now() + 86400000, receipt};
  } finally {
    delete globalThis.indexedDB;
  }
}

test("five saves, two page hosts count only verified receipts and original matching positions", async () => {
  const other = request("static.test");
  const fiveSaves = [
    await save(7, [other,other,other,other,request("media.test",{outcome:"failed"})], {site:"other.test"}),
    await save(9, [canvas,request(),other,request("MEDIA.test.")], {partial:true}),
    await save(12, [other,other,request()], {site:"SHOP.TEST."}),
    await save(13, [request("sub.media.test")]),
    await save(14, [request()])
  ];
  fiveSaves[4].receipt.snapshot.site = "rejected.test";
  const r = await DestinationHistory.find("MEDIA.test.", fiveSaves);
  assert.deepEqual([r.total, r.checked, r.unavailable, r.partial], [5, 4, 1, 1]);
  assert.deepEqual([r.sites.length, r.matchCount, r.rowCount], [2, 3, 4]);
  assert.deepEqual(r.sites.flatMap(s => s.matches.map(m => [m.id, m.rows])),
    [[7, [5]], [12, [3]], [9, [2, 4]]]);
  assert.equal(r.groups.length, 2);
  const [otherGroup, shop] = r.groups;
  assert.deepEqual(r.groups.map(g => g.site), ["other.test", "shop.test"]);
  assert.deepEqual(shop.outcomes.completed, [{id:12,row:3},{id:9,row:2},{id:9,row:4}]);
  assert.deepEqual(otherGroup.outcomes.failed, [{id:7,row:5}]);
  assert.equal(shop.observations.noStage.length, 3);
  assert.equal(shop.observations.response.length, 0);
  assert.equal(r.groups.flatMap(g => Object.values(g.outcomes).flat()).length, r.rowCount);
  assert.equal(r.host, "media.test");
  assert.deepEqual(r.sites.map(s => s.site), ["other.test", "shop.test"]);
  const match = r.sites[1].matches[1], {receipt, expires} = fiveSaves[1];
  assert.deepEqual([match.checkpoint, match.fingerprint, match.issued, match.expires],
    [receipt.checkpoint, receipt.fingerprint, Date.parse(receipt.issuedAt), expires]);
  assert.match(match.warnings.join(" "), /partial/i);
  assert.doesNotMatch(JSON.stringify(r), /rejected|static\.test|sub\.media|publicKey|snapshot|signature/i);

  const choices = await DestinationHistory.choices(r.host, "shop.test", fiveSaves);
  assert.deepEqual(choices.map(c => [c.id, c.rows]), [[13, []], [12, [3]], [9, [2, 4]]]);
  assert.deepEqual(choices[2], {id:9, checkpoint:receipt.checkpoint, issued:Date.parse(receipt.issuedAt),
    expires, partial:true, rows:[2,4]});
  const pairResult = await ReceiptComparison.compare(fiveSaves[1].receipt, fiveSaves[2].receipt);
  const view = DestinationHistory.projectPair(r.host, 9, 12, pairResult);
  assert.equal(view.groups.length, 1);
  assert.deepEqual(view.warnings, pairResult.warnings);
  const [group] = view.groups;
  assert.deepEqual([group.kind, group.a.total, group.b.total], ["changed", 2, 1]);
  assert.deepEqual(group.a.observations.noStage, [{id:9, row:2}, {id:9, row:4}]);
  assert.doesNotMatch(JSON.stringify(view), /sub\.media|static\.test|snapshot|signature|initiator/i);
});

test("pair preserves status and independently compares stage signals", async () => {
  const host = "media.test";
  const pairOf = async (before, after) => {
    const a = await save(1,[canvas, ...before.map(e => request(host,e))]);
    const b = await save(2,[...after.map(e => request(host,e)), canvas]);
    const result = await ReceiptComparison.compare(a.receipt,b.receipt);
    return DestinationHistory.projectPair(host,1,2,result).groups[0];
  };
  const ok = {status:200}, missing = {status:404}, redirect = {outcome:"redirected",status:307};
  const status = await pairOf([ok],[missing]);
  assert.equal(status.kind,"changed");
  assert.deepEqual(status.a.outcomes, {"Completed · HTTP 200":[{id:1,row:2}]});
  assert.deepEqual(status.b.outcomes, {"Completed · HTTP 404":[{id:2,row:1}]});
  const swapped = await pairOf([ok, missing],[missing, ok]);
  assert.equal(swapped.kind,"same");
  assert.deepEqual(swapped.b.outcomes["Completed · HTTP 200"],[{id:2,row:2}]);
  const response = await pairOf([ok],[{...ok,responseStage:true}]);
  assert.equal(response.kind,"same");
  assert.deepEqual(response.a.observations.response,[]);
  assert.deepEqual(response.b.observations.response,[{id:2,row:1}]);
  const cached = await pairOf([{...redirect,fromCache:true}],[{...redirect,fromCache:false}]);
  assert.equal(cached.kind,"changed");
  assert.deepEqual(cached.a.outcomes, {"Redirected · cached · HTTP 307":[{id:1,row:2}]});
  assert.deepEqual(cached.a.observations.cache,[{id:1,row:2}]);
  assert.deepEqual(cached.b.observations.cache,[]);
  assert.equal((await pairOf([{...redirect,fromCache:false}],[redirect])).kind,"same");
  const failed = await pairOf([{outcome:"failed"}],[{outcome:"failed",fromCache:true}]);
  assert.equal(failed.kind,"same");
  assert.deepEqual(failed.b.observations.cache,[{id:2,row:1}]);
  assert.deepEqual(failed.b.outcomes, {Failed:[{id:2,row:1}]});
  const implicit = await pairOf([{outcome:"cached"}],[{outcome:"cached",fromCache:true}]);
  assert.deepEqual(implicit.a.observations.cache,[{id:1,row:2}]);
  assert.deepEqual(implicit.b.observations.cache,[{id:2,row:1}]);
});

test("groups separate exact method and type while leaving HTTP status and context in the receipt", async () => {
  const hit = changes => request("media.test", changes);
  const row = await save(3, [
    hit({method:"POST",type:"xmlhttprequest",outcome:"failed",sendStage:true,responseStage:true}),
    hit({type:"script"}),
    hit({status:404, initiator:"private.test", initiatorSource:"originUrl"}),
    hit({status:200, sendStage:false, responseStage:false}),
    hit({method:"POST",outcome:"cancelled"})
  ]);
  const {groups} = await DestinationHistory.find("media.test", [row]);
  assert.deepEqual(groups.map(g => [g.method,g.type]), [
    ["GET","image"], ["GET","script"], ["POST","image"], ["POST","xmlhttprequest"]
  ]);
  assert.deepEqual(groups[0].outcomes.completed, [{id:3,row:3},{id:3,row:4}]);
  assert.deepEqual(groups[0].observations.noStage, [{id:3,row:3},{id:3,row:4}]);
  assert.deepEqual(groups[2].outcomes.cancelled, [{id:3,row:5}]);
  assert.deepEqual(groups[3].outcomes.failed, [{id:3,row:1}]);
  assert.deepEqual(groups[3].observations, {
    prepared:[{id:3,row:1}], response:[{id:3,row:1}], cache:[], noStage:[]
  });
  assert.doesNotMatch(JSON.stringify(groups), /status|404|200|private|initiator|time|media\.test/i);
});

test("a cached redirect has one outcome and independent observations without double counting cache", async () => {
  const hit = changes => request("media.test", changes);
  const row = await save(4, [
    hit({outcome:"cached", fromCache:true}),
    hit({outcome:"redirected", fromCache:true, sendStage:true, responseStage:true}),
    hit({outcome:"unconfirmed", sendStage:true}),
    hit({outcome:"cached", responseStage:true}),
    hit({outcome:"completed", sendStage:1, responseStage:"true"})
  ]);
  const {groups:[g]} = await DestinationHistory.find("media.test", [row]);
  assert.deepEqual(g.outcomes, {
    cached:[{id:4,row:1},{id:4,row:4}], redirected:[{id:4,row:2}], unconfirmed:[{id:4,row:3}],
    completed:[{id:4,row:5}], failed:[], cancelled:[]
  });
  assert.deepEqual(g.observations, {
    cache:[{id:4,row:1},{id:4,row:2},{id:4,row:4}], prepared:[{id:4,row:2},{id:4,row:3}],
    response:[{id:4,row:2},{id:4,row:4}], noStage:[{id:4,row:1},{id:4,row:5}]
  });
});

test("a re-read row must match the requested section and an actual supported bucket", () => {
  const e = request("media.test", {outcome:"redirected",fromCache:true,responseStage:true});
  const {inBucket} = DestinationHistory;
  assert.equal(inBucket(e,"outcomes","redirected"), true);
  assert.equal(inBucket(e,"outcomes","cached"), false);
  assert.equal(inBucket(e,"observations","cache"), true);
  assert.equal(inBucket(e,"observations","noStage"), false);
  for (const [section, key] of [["outcomes","cache"],["observations","cached"],["other","cache"],
    ["observations","toString"],["observations","__proto__"],["observations",["cache"]]]) {
    assert.equal(inBucket(e,section,key), false);
  }
  assert.equal(inBucket(null,"observations","noStage"), false);
  assert.equal(inBucket(canvas,"observations","noStage"), false);
  assert.equal(inBucket({...e,outcome:"private"},"outcomes","private"), false);
});

test("parent, child, sibling, lookalike, page, initiator and same-company names cannot match", async () => {
  const rows = [await save(1, [request("test"), request("sub.media.test"), request("images.test"),
    request("media.test.invalid"), request("m3dia.test"), request("assets.test",{initiator:"media.test"}),
    request("www.googletagmanager.com")], {site:"media.test"})];
  for (const target of ["media.test", "analytics.google.com"]) {
    const r = await DestinationHistory.find(target, rows);
    assert.deepEqual([r.checked, r.matchCount, r.rowCount, r.sites], [1,0,0,[]]);
    assert.deepEqual(r.groups, []);
  }
});

test("malformed page hosts, invalid UTC and over-limit receipts stay unavailable and unnamed", async () => {
  const rows = [
    await save(1, [request()], {site:"secret..test"}),
    await save(2, [request("media.test", {time:"2026-02-30T00:00:00Z"})], {site:"private.test"}),
    await save(3, Array(201).fill(request())),
    await save(4, [request()], {extra:"é".repeat(1_000_000)}),
    await save(5, [request()], {site:"127.1"})
  ];
  const r = await DestinationHistory.find("media.test", rows);
  assert.deepEqual([r.total, r.checked, r.unavailable, r.matchCount, r.sites], [5,0,5,0,[]]);
  assert.doesNotMatch(JSON.stringify(r), /secret|private|2026|127\.1/);
});

test("only supported bare names round-trip, unsupported observations preserve readable evidence", async () => {
  for (const name of ["", "media.test..", "https://media.test", "media.test:443", "media.test/x", "127.1"]) {
    await assert.rejects(DestinationHistory.find(name, []), /hostname/i);
  }
  for (const [unsupported, target] of [["media.test..","media.test"], ["127.1","127.0.0.1"]]) {
    const rows = [await save(2,[request(unsupported), request(target)])];
    const r = await DestinationHistory.find(target, rows);
    assert.deepEqual(r.sites[0].matches[0].rows, [2]);
    assert.deepEqual(r.groups[0].outcomes.completed, [{id:2,row:2}]);
    assert.match(r.warnings.join(" "), /unsupported/i);
    assert.doesNotMatch(JSON.stringify(r), /media\.test\.\.|127\.1/);
  }
});

test("only newest verified checkpoint copies count, overlapping records and differing keys stay visible", async () => {
  const first = await save(1, [request()], {fullHostAccess:false});
  const second = await save(2, [request()], {}, await key());
  const newest = {...first, id:8};
  const altered = {...structuredClone(first), id:9};
  altered.receipt.snapshot.partial = true;
  const expired = {...first, id:11, expires:Date.now()};
  const choices = await DestinationHistory.choices("media.test","shop.test",[first,second,altered,newest,expired]);
  assert.deepEqual(choices.map(c => c.id),[8,2]);
  const pending = DestinationHistory.find("media.test", [first,second,altered,newest]);
  second.receipt.snapshot.site = "changed.test";
  newest.id = 10;
  const r = await pending;
  assert.deepEqual([r.total, r.checked, r.duplicates, r.unavailable, r.partial], [4,2,1,1,1]);
  assert.deepEqual([r.matchCount, r.rowCount, r.sites[0].matches.map(m => m.id)], [2,2,[8,2]]);
  assert.deepEqual(r.groups[0].outcomes.completed, [{id:8,row:1},{id:2,row:1}]);
  assert.match(r.warnings.join(" "), /overlap/i);
  assert.match(r.warnings.join(" "), /signing keys/i);
});

test("coverage and clock warnings survive even without a match", async () => {
  const row = await save(1, [request("other.test",{time:"2025-01-01T00:00:02Z"}),request("other.test")],
    {access:false, dropped:3, version:undefined});
  const r = await DestinationHistory.find("media.test", [row]);
  assert.deepEqual([r.checked, r.partial, r.matchCount], [1,1,0]);
  for (const pattern of [/omitted.*3/i, /clock/i, /unknown/i]) assert.match(r.warnings.join(" "), pattern);
});

test("same-host cache hits, failures, pending responses and every redirect step have separate rows", async () => {
  const hit = (outcome, extra) => request("media.test", {outcome,...extra});
  const row = await save(1, [hit("cached"), hit("failed"), hit("unconfirmed"),
    hit("redirected", {chain:1,hop:1}), hit("redirected", {chain:1,hop:2}),
    hit("completed", {chain:1,hop:3})], {site:"media.test"});
  const r = await DestinationHistory.find("media.test", [row]);
  assert.equal(r.rowCount, 6);
  assert.deepEqual(r.sites[0].matches[0].rows, [1,2,3,4,5,6]);
});

test("empty history is distinct from bad save metadata and an out-of-bounds read", async () => {
  const row = await save(1, [request()]);
  const empty = await DestinationHistory.find("media.test", []);
  assert.deepEqual([empty.total, empty.checked, empty.unavailable, empty.sites], [0,0,0,[]]);
  const broken = await DestinationHistory.find("media.test", [null, {...row,id:"hidden"}, {...row,expires:"hidden"}]);
  assert.deepEqual([broken.total, broken.checked, broken.unavailable, broken.sites], [3,0,3,[]]);
  assert.doesNotMatch(JSON.stringify(broken), /hidden/);
  await assert.rejects(DestinationHistory.find("media.test", Array(31).fill(row)), /30/);
});

test("changing the caller's list during verification cannot change totals or group unrelated warnings", async () => {
  const rows = [await save(1, [request()], {partial:true}),
    await save(2, [request("other.test",{time:"2025-01-01T00:00:02Z"})], {partial:true})];
  const pending = DestinationHistory.find("media.test", rows);
  rows.length = 0;
  const r = await pending;
  assert.deepEqual([r.total, r.checked, r.unavailable, r.partial], [2,2,0,2]);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /2, 1.*partial/i);
});

test("repeats count distinct page names and verified checkpoints without retaining raw evidence", async () => {
  const a = await save(1, [request(),request("MEDIA.test."),request("sub.media.test"),request("127.1"),canvas]);
  const b = await save(2, [request("sub.media.test"),request(),request("127.1")], {site:"other.test",partial:true});
  const c = await save(3, [request("media.test"), request("lone.test")], {site:"SHOP.test."});
  const bad = structuredClone(b);
  bad.id = 5;
  bad.receipt.snapshot.site = "secret.test";
  const result = await DestinationHistory.recurring([a,b,c,{...b,id:4},bad]);
  assert.deepEqual([result.pageCount,result.total,result.checked,result.partial,result.duplicates,result.unavailable],
    [2,5,3,1,1,1]);
  assert.deepEqual(result.destinations, [
    {host:"media.test",pageCount:2,matchCount:3,rowCount:4},
    {host:"sub.media.test",pageCount:2,matchCount:2,rowCount:2}
  ]);
  assert.doesNotMatch(JSON.stringify(result), /shop\.test|secret|127\.1|snapshot|publicKey|lone\.test/);
  assert.match(result.warnings.join(" "), /unsupported/i);
  assert.deepEqual((await DestinationHistory.recurring([a,c])).destinations, []);
  const d = await save(6, [request("sub.media.test")], {site:"third.test"});
  assert.equal((await DestinationHistory.recurring([a,b,c,d])).destinations[0].host,"sub.media.test");
  await assert.rejects(DestinationHistory.recurring(Array(31).fill(a)), /30/);
});

test("recurrence keeps all 3000 exact destinations at the limit", async () => {
  const saves = [];
  for (let i=0; i<30; i++) {
    saves.push(await save(i+1, Array.from({length:200}, (_,n) =>
      request("h" + (i%15*200+n) + ".test")), {site:"page"+i+".test"}));
  }
  const result = await DestinationHistory.recurring(saves);
  assert.equal(result.destinations.length,3000);
  assert(result.destinations.every(d => d.pageCount === 2 && d.matchCount === 2 && d.rowCount === 2));
});
