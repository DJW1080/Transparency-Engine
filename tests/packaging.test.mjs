import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("Edge builds separately with the same protection and permissions as Chrome", t => {
  const dir = mkdtempSync(join(tmpdir(), "te-build-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  for (const path of ["extension", "chrome", "tools", "docs/trackers.md"]) {
    cpSync(new URL("../" + path, import.meta.url), join(dir, path), {recursive:true});
  }
  const build = flag => execFileSync(process.env.PYTHON || "python3",
    ["tools/package.py", flag], {cwd:dir, stdio:"pipe"});
  const file = path => readFileSync(join(dir, "output", path));
  build("--chrome");
  const original = file("chrome/manifest.json");
  const chrome = JSON.parse(original);
  build("--edge");
  const edge = JSON.parse(file("edge/manifest.json"));
  assert.match(edge.description, /Microsoft Edge/);
  assert.doesNotMatch(edge.description, /Chrome/);
  assert(!("update_url" in edge));
  assert.deepEqual({...edge, description:chrome.description}, chrome);
  assert.deepEqual(file("chrome/manifest.json"), original);
  for (const name of ["standard.json", "rules.js", "trace.js", "trace-log.js", "background.js"]) {
    assert.deepEqual(file("edge/" + name), file("chrome/" + name));
  }
  const zip = "transparency-engine-" + chrome.version + "-edge.zip";
  const first = file(zip);
  assert(!first.equals(file(zip.replace("-edge.", "-chrome."))));
  build("--edge");
  assert.deepEqual(file(zip), first);
});
