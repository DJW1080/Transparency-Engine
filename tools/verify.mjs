#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import { parseArgs } from "node:util";
import "../extension/receipts.js";

globalThis.crypto ??= webcrypto;
const usage = "Usage: node tools/verify.mjs receipt.json [--fingerprint HEX] [--checkpoint HEX]";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      fingerprint: { type: "string" },
      checkpoint: { type: "string" },
      help: { type: "boolean", short: "h" }
    }
  });
  if (values.help) {
    console.log(usage);
  } else if (positionals.length !== 1) {
    throw new Error(usage);
  } else {
    const data = await readFile(positionals[0]);
    const receipt = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
    const { fingerprint, checkpoint } = await Receipts.verify(receipt, values.fingerprint, values.checkpoint);
    console.log("Valid signature and event chain for %d events.", receipt.snapshot.events.length);
    console.log("Fingerprint  %s", fingerprint);
    console.log("Checkpoint   %s", checkpoint);
    if (!values.fingerprint && !values.checkpoint) {
      console.log("Self-contained check only. Compare with an independently saved fingerprint or checkpoint.");
    }
    console.log("A signature cannot establish capture completeness, event truth or who controls the key.");
  }
} catch (error) {
  console.error("Verification failed. %s", error.message);
  process.exitCode = 1;
}
