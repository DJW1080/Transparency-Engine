// Build only from the reviewed list, cross-checking each entry with the
// Firefox classifier. No provider lookups or rule downloads at runtime.
import { readFileSync } from "node:fs";
import "../extension/policy.js";
import "../chrome/rules.js";

const directory = readFileSync(new URL("../docs/trackers.md", import.meta.url), "utf8");
const domains = [];
for (const line of directory.split("\n")) {
  if (!line.startsWith("| `")) continue;
  const [, name, owner, category] = line.split("|").map(s => s.trim());
  const domain = name.slice(1, -1);
  const entry = Policy.classify(domain);
  if (entry?.owner !== owner || entry.category !== category || domains.includes(domain)) {
    throw new Error("Review the service directory entry for " + domain);
  }
  domains.push(domain);
}
if (domains.length !== 7) throw new Error("Review the Chrome Standard rule list before packaging.");
console.log(JSON.stringify(ChromeRules.standard(domains), null, 2));
