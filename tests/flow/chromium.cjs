// Disposable Chromium driver for flow_probe.py. Keep network logs out of errors.
const { chromium } = require("playwright");

let phase = "launch";
async function run() {
  const [profile, extension, site, name] = process.argv.slice(2);
  const edge = name === "edge";
  const context = await chromium.launchPersistentContext(profile, {
    channel: edge ? "msedge" : "chromium",
    executablePath: edge ? process.env.MSEDGE : process.env.CHROMIUM, headless: true,
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--no-proxy-server"]
  });
  try {
    context.setDefaultTimeout(10000);
    phase = "worker";
    const predicate = w => w.url().endsWith("/observer.js");
    const worker = context.serviceWorkers().find(predicate) ?? await context.waitForEvent("serviceworker", { predicate });
    const page = await context.newPage();
    if (edge && !await page.evaluate(() => navigator.userAgent.includes("Edg/"))) {
      throw new Error("Expected Microsoft Edge");
    }
    const popup = new URL("popup.html", worker.url()).href;
    async function read(url, selector) {
      await page.goto(url);
      await page.waitForSelector(selector + ":not(:empty)", { state: "attached" });
      return JSON.parse(await page.textContent(selector));
    }
    phase = "ready";
    if (await read(popup, "#report") !== "ready") throw new Error("Observer failed to start");
    phase = "page";
    const passes = await read(site, "#result");
    phase = "report";
    const report = await read(popup, "#report");
    process.stdout.write(JSON.stringify({ version: context.browser().version(), passes, report }));
  } finally {
    await context.close();
  }
}

run().catch(error => {
  const kind = error.name === "TimeoutError" ? "timeout" : error instanceof SyntaxError ? "parse" : "driver";
  console.error("Observer failure", phase, kind);
  process.exitCode = 1;
});
