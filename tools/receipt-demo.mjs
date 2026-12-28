// Build a self-contained, offline example with the real Inspector and v1
// signatures. Only the three fixed examples below are available to the demo.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";

const source = name => readFileSync(new URL("../extension/" + name, import.meta.url), "utf8");
const out = new URL("../output/", import.meta.url);
const version = JSON.parse(source("manifest.json")).version;
const key = await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);

// Use a fresh in-memory key in place of a person's profile and set the
// example times explicitly. The private key never enters the output.
const indexedDB = {open() {
  const req = {result:{close() {}, transaction() {
    const tx = {objectStore:() => ({get() {
      const response = {result:key};
      queueMicrotask(() => { response.onsuccess(); tx.oncomplete(); });
      return response;
    }})};
    return tx;
  }}};
  queueMicrotask(() => req.onsuccess());
  return req;
}};

async function example(day, changed) {
  const stamp = n => "2026-12-" + day + "T09:00:0" + n + ".000Z";
  const ctx = {crypto, indexedDB, TextEncoder, Date:class {toISOString() {return stamp(9);}}};
  runInNewContext(source("receipts.js"), ctx);
  const row = (n,host,type,status) => ({
    kind:"request", time:stamp(n), host, type, method:"GET", mode:"standard",
    ...(n > 1 ? {initiator:"shop.test", initiatorSource:"initiator"} : {}),
    ...(status ? {outcome:"completed",status,sendStage:true,responseStage:true} : {outcome:"failed"})
  });
  const events = [
    row(1,"shop.test","main_frame",200),
    row(2,"assets.test","stylesheet",200),
    row(3,"metrics.test","image",changed ? 0 : 204),
    row(4,changed ? "offers.test" : "media.test","script",day === 15 ? 0 : 200),
    row(5,"metrics.test","image",changed ? 0 : 204)
  ];
  if (!changed) events.splice(2,0,{kind:"canvas", time:stamp(2), host:"shop.test",api:"toBlob",count:1});
  const receipt = await ctx.Receipts.create({site:"shop.test", browser:"Chrome", version, mode:"standard",
    fullHostAccess:true,instrumented:true,partial:false,identificationVersion:1,dropped:0,
    policyVersion:"chrome-1",scope:"Fictional, locally generated demonstration",events});
  await ctx.Receipts.verify(receipt);
  return receipt;
}
const a = await example(14,false);
const repeat = await example(15,false);
const b = await example(16,true);

function demo(first, second, unchanged) {
  const $ = id => document.getElementById(id);
  const select = (id, data) => {
    const holder = new DataTransfer();
    holder.items.add(new File([JSON.stringify(data)],"example.json",{type:"application/json"}));
    $(id).files = holder.files;
    $(id).dispatchEvent(new Event("change"));
  };
  const original = () => select("compareFile",second);
  $("compareToggle").addEventListener("click",original);
  $("addRepeat").onclick = () => {
    $("repeatBaseline").open = true;
    select("baselineFile",unchanged);
  };
  $("originalB").onclick = original;
  $("editedB").onclick = () => {
    const altered = structuredClone(second);
    altered.snapshot.events[2].outcome = "completed";
    select("compareFile",altered);
  };
  const observer = new MutationObserver(() => {
    if ($("report").hidden || $("compareToggle").disabled) return;
    observer.disconnect();
    $("compareToggle").click();
    window.scrollTo(0,0);
  });
  observer.observe($("report"),{attributes:true,subtree:true,attributeFilter:["hidden","disabled"]});
  select("file",first);
}

const hashes = [];
function inline(code) {
  if (/<\/script/i.test(code)) throw Error("Unsafe script source");
  code = code.replace(/\r\n?/g,"\n");
  hashes.push("'sha256-" + createHash("sha256").update(code).digest("base64") + "'");
  return "<script>" + code + "</script>";
}
const init = inline("(" + demo.toString() + ")(" + [a,b,repeat].map(record => JSON.stringify(record)).join(",") + ");");
const result = source("inspector.html")
  .replace('<link rel="stylesheet" href="inspector.css">',() => "<style>" + source("inspector.css") +
    "#open,#chooseComparison,#chooseBaseline,#repeatBaseline summary,#empty,#limits a {display:none} " +
    "#comparisonPanel:has(#baselineGuide[hidden]) #repeatBaseline, " +
    "#comparisonPanel:has(#baselineGuide:not([hidden]),#comparisonResult[hidden]) #addRepeat {display:none} " +
    "#editedB{color:#89391e} #originalB{color:#075bbd} #addRepeat{color:white;background:#086459} " +
    ".example{color:#05584b;background:#dff6ef;border-radius:5px;padding:5px 9px;font-size:14px;font-weight:650}</style>")
  .replace("<title>Request inspector","<title>Offline example")
  .replace('<button id="showHistory"', '<span class="example">Local example · Fictional visits</span><button id="showHistory"')
  .replace(/A is the receipt you opened\.[^<]+/, "Each fictional visit recorded five requests. Add a repeat of A to see which request already varied before the change. Try editing one recorded outcome to see the integrity check fail.")
  .replace(/Choose a separate receipt made between A and B\.[^<]+/, "The media.test script failed on the repeat. Its behaviour already varied across the two baseline visits. Open row 5 to check.")
  .replace('<input id="compareFile"', '<button id="addRepeat">Add repeat of A</button><button id="editedB">Try an edited copy of B</button><button id="originalB">Restore signed B</button><input id="compareFile"')
  .replace(/<footer>[^<]+<\/footer>/, "<footer>Built from the Transparency Engine " + version + " inspector. Fictional records, demonstration key, no real browsing. No extension installation or connection required.</footer>")
  .replace(/<script src="([a-z-]+\.js)"><\/script>/g, (_, name) => inline(source(name)))
  .replace('script-src \'self\'', "script-src " + hashes.join(" "))
  .replace("</body>", () => init + "</body>");
mkdirSync(out,{recursive:true});
const file = new URL("Compare-receipts-demo.html",out);
writeFileSync(file,result);
console.log(fileURLToPath(file));
