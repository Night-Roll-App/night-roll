// The Retro Player's Tracks, Settings and list of free songs at the sizes of a big iPad, a small one and a phone (to-do #2848): the page's
// whole width is used, nothing is cut off, nothing scrolls sideways, and the sliders are 44 px to touch.
// Run by exact path: npx playwright test tests/e2e/retro-wide.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { openApp } from "./helpers.mjs";

async function openTab(page, width, height, tab) {
  await page.setViewportSize({ width, height });
  await page.route("**/src/edition.js", async r => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";') });
  });
  await openApp(page);
  await page.waitForFunction(() => discover.cat && lists.data); // a start draws the open page again when each of these has been read
  await page.waitForSelector("#playersheet.on"); // a start shows the first page
  await page.click("#ptab-" + tab);
}
// what the page looks like, in its own coordinates (0 = the left edge of its content, 1 = the right edge)
const look = page => page.evaluate(() => {
  const b = document.getElementById("playerbody"), cs = getComputedStyle(b), r = b.getBoundingClientRect();
  const left = r.left + parseFloat(cs.paddingLeft), right = r.left + b.clientWidth - parseFloat(cs.paddingRight);
  const rect = e => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width, h: x.height }; };
  const all = s => [...b.querySelectorAll(s)];
  return { left, right, sideways: b.scrollWidth - b.clientWidth, docSideways: document.documentElement.scrollWidth - innerWidth,
    out: all("button, input, .psdcard, .psdhero, .psrow, .pshead").map(rect).filter(x => x.w && (x.l < left - 4 || x.r > right + 4)).length,
    cut: all(".psdname, .psrowtitle, .psrowmeta, button").filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(e => e.textContent),
    lines: all("p, .psrowmeta").map(rect).filter(x => x.w > right - left + 1).length };
});

for (const [w, h] of [[1366, 1024], [390, 844]]) test(`Tracks ${w}×${h}: a voice's slider never lies over its Mute and Solo`, async ({ page }) => {
  await openTab(page, w, h, "discover");
  await page.locator(".psdplay").click();
  if (w > 480) await page.click("#playerqueue"); else await page.click("#playerlib");
  await page.click("#ptab-tracks");
  await expect(page.locator(".pstrack").first()).toBeVisible();
  const hits = await page.evaluate(() => [...document.querySelectorAll(".pstrack button")].map(b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.bottom - 3) === b; }));
  expect(hits.length).toBeGreaterThan(0);
  expect(hits.every(Boolean), "the lower edge of Mute or Solo belongs to the slider").toBe(true);
});

for (const [w, h] of [[1366, 1024], [1024, 1366], [820, 1180], [390, 844]]) {
  test(`Composers and licences ${w}×${h}: every song, nothing cut off, no sideways scroll, and its page`, async ({ page }) => {
    await openTab(page, w, h, "settings");
    await page.click("#pfreesongs");
    const all = page.locator("#playerbody .psrowmain"); expect(await all.count()).toBe(await page.evaluate(() => discoverTracks().length));
    for (const one of [false, true]) {
      if (one) { await all.first().click(); await expect(page.locator("#playerbody .psdlic")).toBeVisible(); }
      const v = await look(page);
      expect(v.sideways).toBeLessThanOrEqual(0); expect(v.docSideways).toBeLessThanOrEqual(0);
      expect(v.out, "something past the page's edges").toBe(0); expect(v.lines).toBe(0);
    }
  });

  test(`Settings ${w}×${h}: sliders 44 px to touch and the same in light and dark, one Find covers button`, async ({ page }) => {
    await openTab(page, w, h, "settings");
    const v = await look(page);
    expect(v.sideways).toBeLessThanOrEqual(0);
    expect(v.out).toBe(0);
    await expect(page.locator("#playerbody button", { hasText: /^Find/ })).toHaveText(["Find missing covers"]);
    const sl = page.locator("#playerbody input[type=range]");
    await expect(sl).toHaveCount(3);
    for (const b of await sl.evaluateAll(es => es.map(e => e.getBoundingClientRect().height))) expect(b).toBeGreaterThanOrEqual(44);
    await page.emulateMedia({ colorScheme: "light" });
    const light = await sl.first().screenshot();
    await page.emulateMedia({ colorScheme: "dark" });
    expect((await sl.first().screenshot()).equals(light), "light and dark differ").toBe(true);
    // the lit part follows the thumb
    await sl.first().fill("5");
    expect(await sl.first().evaluate(e => e.style.getPropertyValue("--pval"))).toBe("0.5");
  });
}
