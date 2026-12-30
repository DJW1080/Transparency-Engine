import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("Edge builds separately with the same protection and permissions as Chrome", t => {
  const dir = mkdtempSync(join(tmpdir(), "te-build-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  for (const path of ["extension", "chrome", "tools", "docs/trackers.md", "LICENSE"]) {
    cpSync(new URL("../" + path, import.meta.url), join(dir, path), {recursive:true});
  }
  const build = flag => execFileSync(process.env.PYTHON || "python3",
    ["tools/package.py", flag], {cwd:dir, stdio:"pipe"});
  const file = path => readFileSync(join(dir, "output", path));
  build("--chrome");
  const original = file("chrome/manifest.json");
  assert.deepEqual(file("chrome/LICENSE"), readFileSync(join(dir,"LICENSE")));
  const chrome = JSON.parse(original);
  assert.equal(chrome.version, "2.0.0");
  build("--edge");
  assert.equal(readdirSync(join(dir, "output/chrome")).length,62);
  assert.equal(readdirSync(join(dir, "output/edge")).length,62);
  const edge = JSON.parse(file("edge/manifest.json"));
  assert.deepEqual(file("edge/LICENSE"), readFileSync(join(dir,"LICENSE")));
  assert.match(edge.description, /Microsoft Edge/);
  assert.doesNotMatch(edge.description, /Chrome/);
  assert(!("update_url" in edge));
  assert.deepEqual({...edge, description:chrome.description}, chrome);
  assert.deepEqual(file("chrome/manifest.json"), original);
  for (const name of ["standard.json", "rules.js", "background.js", "receipt-insights.js"]) {
    assert.deepEqual(file("edge/" + name), file("chrome/" + name));
  }
  const firefox = name => readFileSync(join(dir, "extension", name));
  const manifest = JSON.parse(firefox("manifest.json"));
  assert.equal(manifest.version,chrome.version);
  const shared = ["history.js","investigation.js","automatic.js"];
  assert.deepEqual(manifest.background.scripts.slice(-4),[...shared,"background.js"]);
  const imports = file("chrome/background.js").toString().match(/importScripts\(([^)]+)\)/);
  assert.deepEqual(JSON.parse("[" + imports[1] + "]").slice(-3),shared);
  for (const html of ["popup.html","receipt.html","trace.html","inspector.html"]) {
    for (const source of [firefox(html),file("chrome/"+html),file("edge/"+html)]) {
      assert.match(source.toString(), /src="identify\.js"[\s\S]+src="evidence\.js"[\s\S]+<script/);
    }
  }
  const traceScripts = ["policy.js","identify.js","evidence.js","repeat-test.js","action-check.js",
    "trace-log.js","trace-review.js","trace-review-view.js","trace.js"];
  for (const name of ["popup-insights.js","popup-insights.css","inspector.js","compare.js","comparison-view.js",
    "map-model.js","live-map.js","live-map.css","action-view.js","action-view.css",
    "destination-history.js","destination-history-view.js",...shared,...traceScripts]) {
    for (const browser of ["chrome","edge"]) assert.deepEqual(file(browser+"/"+name),firefox(name));
  }
  for (const source of [firefox("trace.html"),file("chrome/trace.html"),file("edge/trace.html")]) {
    const scripts = [...source.toString().matchAll(/<script defer src="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(scripts, traceScripts);
  }
  const zip = "transparency-engine-" + chrome.version + "-edge.zip";
  const first = file(zip);
  assert(!first.equals(file(zip.replace("-edge.", "-chrome."))));
  build("--edge");
  assert.deepEqual(file(zip), first);
});

test("Firefox ignores local samples and retains all release assets", t => {
  const root = mkdtempSync(join(tmpdir(), "te-release-"));
  t.after(() => rmSync(root, { recursive:true, force:true }));
  for (const path of ["extension", "chrome", "tools", "docs/trackers.md", "LICENSE"]) {
    cpSync(new URL("../" + path, import.meta.url), join(root, path), {recursive:true});
  }
  const python = (...args) => execFileSync(process.env.PYTHON || "python3", args,
    {cwd:root, stdio:"pipe", encoding:"utf8"});
  const version = JSON.parse(readFileSync(join(root,"extension/manifest.json"))).version;
  const archive = "output/transparency-engine-" + version + "-firefox.zip";
  const build = () => {
    python("tools/package.py");
    return readFileSync(join(root,archive));
  };
  const clean = build();
  for (const file of ["sample.json","scratch.html","debug.js","unused.css","draft.svg"]) {
    writeFileSync(join(root,"extension",file), "local only");
  }
  assert(build().equals(clean), "extra files entered Firefox release");
  const files = JSON.parse(python("-c", "import json, zipfile, sys; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))", archive));
  const expected = readdirSync(join(root,"extension")).filter(name => !/^(sample|scratch|debug|unused|draft)\./.test(name));
  expected.push("LICENSE");
  const license = python("-c", "from zipfile import ZipFile; import sys; sys.stdout.buffer.write(ZipFile(sys.argv[1]).read('LICENSE'))",archive);
  assert.equal(license, readFileSync(join(root,"LICENSE"),"utf8"));
  assert.equal(files.length,55);
  assert.deepEqual(files.sort(),expected.sort());
});

test("each shipped page loads its expected scripts once", () => {
  for (const target of ["extension","chrome"]) {
    const dir = new URL("../"+target+"/",import.meta.url);
    for (const name of readdirSync(dir).filter(n=>n.endsWith(".html"))) {
      const scripts = [...readFileSync(new URL(name,dir),"utf8").matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(new Set(scripts).size,scripts.length, target + "/" + name);
      if (name === "popup.html") {
        const chain = ["identify.js","investigation.js","action-view.js","map-model.js","live-map.js","popup.js"];
        assert.deepEqual(scripts.filter(s => chain.includes(s)),chain);
        assert.match(readFileSync(new URL(name,dir),"utf8"), /href="live-map\.css"/);
      }
      if (name === "inspector.html") {
        const chain = ["policy.js","identify.js","investigation.js","action-view.js","compare.js","destination-history.js",
          "destination-history-view.js","inspector.js"];
        assert.deepEqual(scripts.filter(s => chain.includes(s)),chain);
      }
      if (["popup.html","inspector.html","trace.html","receipt.html"].includes(name)) {
        assert(scripts.includes("evidence.js"), name);
      }
    }
  }
});
