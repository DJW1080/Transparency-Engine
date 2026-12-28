// Embed the shipped Flow lab with the controlled sequence preselected. Both
// modes use the same sources as the extension, with no installation or network.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = name => readFileSync(new URL("../extension/" + name, import.meta.url), "utf8").replace(/\r\n?/g,"\n");
const hashes = {script:[], style:[]};
function embed(tag, file) {
  const code = source(file);
  if (/<\/(?:script|style)/i.test(code)) throw Error("Unexpected closing tag in " + file);
  hashes[tag].push("'sha256-" + createHash("sha256").update(code).digest("base64") + "'");
  return "<" + tag + ">" + code + "</" + tag + ">";
}

const result = source("lab.html")
  .replace(/(id="quickMode"[^>]*?) checked>/, "$1>")
  .replace(/(id="baselineMode"[^>]*?)>/, "$1 checked>")
  .replace(/<link rel="stylesheet" href="([a-z-]+\.css)">/g, (_, name) => embed("style", name))
  .replace(/<script src="([a-z-]+\.js)"><\/script>/g, (_, name) => embed("script", name))
  .replace('src="shield.svg"', 'src="data:image/svg+xml;base64,' + Buffer.from(source("shield.svg")).toString("base64") + '"')
  .replace("script-src 'self'", "script-src " + hashes.script.join(" "))
  .replace("style-src 'self'", "style-src " + hashes.style.join(" "))
  .replace("img-src 'self'", "img-src data:");
const output = new URL("../output/", import.meta.url);
mkdirSync(output, {recursive:true});
const file = new URL("Controlled-test-demo.html", output);
writeFileSync(file, result);
console.log(fileURLToPath(file));
