import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const fixture = await readFile(new URL("./flow/library.js", import.meta.url), "utf8");

// Exercise the actual page script. Only the DOM and its receiver are simulated.
async function run(fault) {
  const result = {};
  const world = {
    URL, TextEncoder, crypto, btoa, field: {}, control: {reads: fault === "inline" ? 0 : 1},
    document: {currentScript: {src: "http://127.0.0.1/library.js"}, querySelector: () => result},
    __MARKERS__: ["a@test.invalid", "b@test.invalid"],
    async fetch(url) {
      if (fault === "fetch" && url.searchParams.get("v") === "b@test.invalid") {
        throw new Error("Private failure " + url);
      }
      return {status: fault === "status" && url.pathname === "/event/post" ? 400 : 204};
    }
  };
  if (fault === "operation") world.crypto = {subtle: {digest() { throw new Error("private"); }}};
  await vm.runInNewContext(fixture, world);
  return JSON.parse(result.textContent);
}

test("the receiver fixture returns only the failing stage, pass and case", async () => {
  assert.deepEqual(await run("inline"), {failure:"inline", pass:0, example:"setup"});
  assert.deepEqual(await run("fetch"), {failure:"fetch", pass:2, example:"query"});
  assert.deepEqual(await run("status"), {failure:"status", pass:1, example:"post"});
  assert.deepEqual(await run("operation"), {failure:"operation", pass:1, example:"digest"});
});
