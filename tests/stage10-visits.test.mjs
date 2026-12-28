import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";
import "../extension/policy.js";
import "../extension/identify.js";
import "../extension/receipts.js";
import "../extension/compare.js";

const {compare, ComparisonError} = ReceiptComparison;
const signer = new Script(readFileSync(new URL("../extension/receipts.js", import.meta.url), "utf8"));
const makeKey = () => crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"}, false, ["sign","verify"]);
const pair = await makeKey();
const time = n => "2026-10-01T00:00:" + String(n).padStart(2,"0") + ".000Z";
const image = (n, host, status = 200) => ({kind:"request",host,time:time(n),type:"image",
  method:"GET",outcome:"completed",status});

// Sign the three visits with the real receipt code. Only the browser key
// lookup and export clock need to be deterministic in these tests.
async function visit(t, events, fields = {}, key = pair) {
  const indexedDB = {open() {
    const request = {result:{close() {},transaction() {
      const tx = {objectStore:() => ({get() {
        const result = {result:key};
        queueMicrotask(() => { result.onsuccess(); tx.oncomplete(); });
        return result;
      }})};
      return tx;
    }}};
    queueMicrotask(() => request.onsuccess());
    return request;
  }};
  const ctx = {crypto,indexedDB,TextEncoder,Date:class {toISOString() {return time(t);}}};
  signer.runInNewContext(ctx);
  return structuredClone(await ctx.Receipts.create({site:"shop.test", browser:"Firefox",
    version:"0.10.0", policyVersion:"1", identificationVersion:1, mode:"standard",
    partial:false, fullHostAccess:true, instrumented:true, dropped:0, ...fields, events}));
}

test("a repeat separates baseline variation from changes in B and keeps each signed row number", async () => {
  const a = await visit(10,[image(1,"metrics.test"), image(2,"news.test"), image(3,"left.test")]);
  const repeat = await visit(20,[{kind:"canvas",host:"shop.test",api:"toBlob",count:1},
    image(11,"news.test",204), image(12,"metrics.test"), image(13,"left.test"), image(14,"extra.test")]);
  const b = await visit(30,[image(21,"news.test"), image(22,"metrics.test",404), image(23,"right.test")]);
  const {groups, warnings} = await compare(a,b,repeat);
  assert.deepEqual(warnings,[]);
  const rows = entries => entries?.map(e => e.row);
  assert.deepEqual(groups.map(g => [g.host,g.kind,rows(g.a),rows(g.repeat),rows(g.b)]), [
    ["metrics.test","changed",[1],[3],[2]],
    ["right.test","onlyB",[],[],[3]],
    ["left.test","onlyA",[3],[4],[]],
    ["extra.test","varied",[],[5],[]],
    ["news.test","varied",[2],[2],[1]]
  ]);
  assert.equal(groups.at(-1).repeat[0].status,204);
});

test("the repeat checks outcome multiplicity, regardless of sequence or B", async () => {
  const hit = n => image(n,"static.test");
  const fail = n => ({...hit(n),outcome:"failed",status:undefined});
  const a = await visit(10,[hit(1),fail(2)]);
  const b = await visit(30,[fail(21),hit(22)]);
  for (const [events,expected] of [
    [[fail(11),hit(12)],"same"],
    [[fail(11),hit(12),hit(13)],"varied"],
    [[hit(11),hit(12)],"varied"],
    [[fail(11),{...hit(12),outcome:"cached"}],"varied"],
    [[],"varied"]
  ]) {
    const {groups} = await compare(a,b,await visit(20,events));
    assert.equal(groups[0].kind,expected);
  }
});

test("a repeat must be an independent verified receipt for the exact site", async () => {
  const a = await visit(10,[image(1,"test.test")]), b = await visit(30,[image(21,"test.test")]);
  const changed = await visit(20,[image(11,"test.test")]);
  changed.snapshot.events[0].host = "untrusted.test";
  for (const bad of [changed, a, b, null, await visit(20,[],{site:"child.shop.test"}),
    await visit(20,[image(11,"bad.test/account")]), await visit(20,Array(201).fill(image(11,"test.test")))]) {
    await assert.rejects(compare(a,b,bad), e => e instanceof ComparisonError && !e.message.includes("untrusted.test"));
  }
  const repeat = await visit(20,[image(11,"test.test")]);
  const pending = compare(a,b,repeat);
  repeat.snapshot.events[0].host = "replaced.test";
  assert.equal((await pending).groups[0].repeat?.[0].host,"test.test");
});

test("repeat-specific clock, settings, browser, profile and missing rows are disclosed", async () => {
  const a = await visit(10,[image(1,"test.test")]), b = await visit(30,[image(21,"test.test")]);
  const repeat = await visit(31,[image(21,"test.test")],
    {browser:"Chrome",mode:"strict",partial:true,dropped:4},await makeKey());
  const text = (await compare(a,b,repeat)).warnings.join(" ");
  for (const pattern of [/overlap/i,/before Repeat/i,/signing key/i,/browser/i,/mode/i,/Repeat.*omitted.*4/i]) {
    assert.match(text,pattern);
  }
  const early = await visit(9,[image(1,"test.test")]);
  const earlyText = (await compare(a,b,early)).warnings.join(" ");
  assert.match(earlyText,/Repeat was issued before A/);
  assert.match(earlyText,/overlap/i);
});

test("overlapping visits give one caveat naming all affected pairs", async () => {
  const event = image(1,"static.test");
  const {warnings} = await compare(await visit(10,[event]),await visit(30,[event]),await visit(20,[event]));
  const repeated = warnings.filter(s => /overlap/i.test(s));
  assert.equal(repeated.length,1);
  assert.match(repeated[0],/A and Repeat/);
  assert.match(repeated[0],/A and B/);
  assert.match(repeated[0],/Repeat and B/);
});
