// Verify the self-contained preview without browser extension privileges.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8"));
const url = new URL(`../output/Transparency-Engine-${manifest.version}-Review.html`, import.meta.url).href;
const browser = await chromium.launch({channel:"chromium", headless:true, executablePath:process.env.CHROMIUM});
try {
  const page = await browser.newPage({viewport:{width:1300,height:888}});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',e=>{if (e.type()==='error') errors.push(e.text())});
  page.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))errors.push(r.url())});
  await page.goto(url);
  assert.deepEqual(errors,[]);
  const noOverflow = async() => {
    const overflow = await page.evaluate(() => [...document.querySelectorAll(
        "body,main,#liveMap,.demo-overview,.demo-story,#actionStory,#mapGraph,#mapSelection,#mapEvidence,#mapReports,#autoReview,#activity,dialog,#content"
    )].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.className || e.tagName));
    assert.deepEqual(overflow,[]);
  }
  for (const width of [1300,600,320]) {
    await page.setViewportSize({width,height:888});
    await noOverflow();
    assert.match(await page.locator('#actionStory').innerText(),/Click/);
    await page.locator('.story-more').click();
    await page.locator('[data-request-id="5"]').click();
    await page.locator('#mapDetail').click();
    assert.match(await page.locator('dialog').innerText(),/Plausible/);
    await noOverflow();
    await page.keyboard.press('Escape');
    await page.locator('#mapShowAll').click();
    await page.locator('#mapReports summary').click();
    await page.locator('#mapReportList button').click();
    assert.match(await page.locator('dialog').innerText(),/Canvas/);
    await page.locator('#close').click();
    await page.locator('#autoReview summary').click();
    await page.locator('#autoFindings button').first().click();
    await page.locator('#mapShowAll').click();
    await page.locator('#mapSearch').fill('plausible');
    assert.equal(await page.locator('#mapGraph button[data-host]').count(),1);
    await page.locator('#mapReset').click();
    await page.locator('#mapFilter').selectOption('redirect');
    await page.locator('#mapGraph button[data-host]').first().click();
    await page.locator('#mapRequests button').first().click();
    await page.locator('#mapFollow').click();
    assert.equal(await page.locator('#mapGraph button[data-hop]').count(),2);
    await noOverflow();
    await page.locator('#mapReturn').click();
    await page.locator('#mapReplay').click();
    await page.locator('#mapPrevious').click();
    await page.locator('#mapNext').click();
    await page.locator('#mapPlay').click();
    assert.equal(await page.locator('#actionStory').isVisible(),false);
    await page.locator('#mapResume').click();
    await page.locator('[data-example="checkout"]').click();
    await noOverflow();
    assert.match(await page.locator('#actionStory').innerText(),/Stripe/);
    await page.locator('.story-bar select').selectOption({index:2});
    assert.match(await page.locator('#actionStory').innerText(),/Click/);
    await page.locator('[data-example="quiet"]').click();
    assert.match(await page.locator('#actionStory').innerText(),/0 request/);
    await page.locator('#activity button').first().click();
    await page.locator('#close').click();
    await page.locator('[data-example="article"]').click();
    await page.evaluate(()=>window.scrollTo(0,0));
    assert.deepEqual(errors,[]);
    console.log('Offline review passed at',width,'CSS pixels');
  }
  // High contrast mode should preserve keyboard access to the original evidence.
  await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
  const link = page.locator("#actionStory button[data-request-id]").first();
  await link.focus();
  await page.keyboard.press("Enter");
  assert(await page.locator("#mapEvidence").isVisible());
  assert(await page.locator("#mapDetail").evaluate(button => document.activeElement === button));
  await noOverflow();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
