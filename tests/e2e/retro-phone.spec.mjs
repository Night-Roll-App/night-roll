// The Retro Player on an iPhone as a first-time listener meets it (to-do #2969): no word is cut, every button is 44 px and
// has a name, a passing line covers no row, and what says Playing agrees with the button.
// Run by exact path: npx playwright test tests/e2e/retro-phone.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { openApp } from "./helpers.mjs";

test.use({ serviceWorkers: "block", hasTouch: true, isMobile: true });
async function open(page, w, h, tab, root = 16) {
  await page.setViewportSize({ width: w, height: h });
  await page.route("**/src/edition.js", async r => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";') });
  });
  await openApp(page);
  await page.evaluate(px => { document.documentElement.style.fontSize = px + "px"; dispatchEvent(new Event("resize")); }, root);
  await page.evaluate(() => new Promise(r => { const f = () => discover.cat ? r() : setTimeout(f, 50); f(); }));
  if (tab) await page.evaluate(t => playerSheetOpen(t), tab);
}
// words that do not fit their box, and controls too small to touch, among what is on the screen
const faults = (page, root) => page.evaluate(root => {
  const vis = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== "hidden" && c.opacity !== "0"; };
  const box = document.querySelector(root), all = [...box.querySelectorAll("*")].filter(vis);
  const name = e => (e.id || e.className) + " " + e.textContent.trim().slice(0, 24);
  return { small: all.filter(e => e.matches("button, input[type=range]")).filter(e => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(name),
    cut: all.filter(e => e.matches("button, .plbl, #playertitle, .pshead, .psplainnote, .pssongtitle, .psrowtitle")).filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(name),
    out: all.filter(e => e.matches("button")).filter(e => { const r = e.getBoundingClientRect(); return !e.closest("#playertabs, #playerbody") && (r.left < -1 || r.right > innerWidth + 1); }).map(name) };
}, root);

for (const [w, h, root] of [[390, 844, 16], [320, 568, 16], [390, 844, 20], [390, 844, 24], [320, 568, 20]]) test(`${w}×${h}, text ${root}: Settings, Up next, Tracks and Help are whole and big enough to touch`, async ({ page }) => {
  await open(page, w, h, null, root);
  await page.evaluate(() => { currentPath = discoverTracks()[0].path; });
  for (const tab of ["discover", "library", "settings", "queue", "tracks", "help"]) {
    await page.evaluate(t => playerSheetOpen(t), tab);
    await page.waitForTimeout(60);
    const f = await faults(page, "#playerpage");
    expect(f.cut, tab).toEqual([]);
    expect(f.out, tab).toEqual([]);
    if (["settings", "help"].includes(tab)) expect(f.small, tab).toEqual([]);
    const seen = await page.evaluate(() => { // a tab is whole or not drawn; the lit one is always there
      const go = [...document.querySelectorAll(".pstabgo")].map(b => b.getBoundingClientRect()).filter(r => r.width), row = document.getElementById("playertabs").getBoundingClientRect();
      const from = go.length && go[0].left < row.left + 20 ? go[0].right : row.left, last = go[go.length - 1], to = last && last.right > row.right - 20 ? last.left : row.right;
      return [...document.querySelectorAll("#playertabs [role=tab]")].filter(b => getComputedStyle(b).opacity !== "0").map(b => { const r = b.getBoundingClientRect(); return [b.textContent, r.left >= from - 2 && r.right <= to + 2, b.classList.contains("on")]; });
    });
    expect(seen.filter(x => !x[1]), tab).toEqual([]);
    expect(seen.some(x => x[2]), tab + " is lit in the row").toBe(true);
  }
  await page.evaluate(() => playerSheetOpen("settings"));
  const type = await page.evaluate(() => [...document.querySelectorAll("#playerbody :is(button, .meta, .psplain, .psplainnote)")].map(e => { const c = getComputedStyle(e); return [c.fontFamily, parseFloat(c.fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize)]; }));
  expect(type.filter(([f, s]) => /mono/i.test(f.split(",")[0]) || s < 0.87)).toEqual([]);
  expect(await page.locator("#playerbody .pshead").evaluateAll(hs => hs.map(h => h.firstChild.textContent).filter(t => t === t.toUpperCase()))).toEqual([]);
});

test("the row of tabs: the arrow leads to Settings and Help, and back", async ({ page }) => {
  await open(page, 390, 844, "discover");
  await expect(page.locator(".pstabgo.back")).toBeHidden();
  await page.locator(".pstabgo.more").click();
  await expect(page.locator("#ptab-settings")).toHaveCSS("opacity", "1");
  await page.locator("#ptab-settings").click();
  await expect(page.locator("#playertitle")).toHaveText("Settings");
  while (await page.locator(".pstabgo.back").isVisible()) await page.locator(".pstabgo.back").click();
  await expect(page.locator("#ptab-discover")).toHaveCSS("opacity", "1");
});

test("a line in Settings covers no row and moves none; at the page's end the end stays", async ({ page }) => {
  await open(page, 390, 844, "settings");
  const at = () => page.locator("#playerbody .row button").first().evaluate(e => e.getBoundingClientRect().top);
  let before = 0; // the start redraws the page once: a button read in that moment stands nowhere
  await expect.poll(async () => { const was = before; before = await at(); return before > 0 && before === was; }).toBe(true);
  await page.locator("#playerbody .row button").nth(2).click();
  await expect(page.locator("#playersheetstatus")).toHaveText(/plays 3 loops/);
  await expect.poll(at).toBe(before);
  const r = await page.evaluate(() => ["playerbody", "playersheetstatus"].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.top, r.bottom]; }));
  expect(r[0][1]).toBeLessThanOrEqual(r[1][0]);
  await expect(page.locator("#playersheetstatus")).toHaveText("", { timeout: 9000 });
  await page.evaluate(() => { const b = document.getElementById("playerbody"); b.scrollTop = b.scrollHeight; setInfo("a line"); });
  await expect(page.locator("#playersheetstatus")).toHaveText("a line");
  expect(await page.evaluate(() => { const b = document.getElementById("playerbody"); return b.scrollHeight - b.clientHeight - b.scrollTop; })).toBeLessThanOrEqual(1);
});

for (const [w, h, root] of [[390, 844, 16], [320, 568, 16], [390, 844, 24], [390, 844, 32]]) test(`${w}×${h}, text ${root}: the player's buttons have names and 44 px, and Library and Discover agree with ▶`, async ({ page }) => {
  await open(page, w, h, "discover", root);
  await page.locator(".psdplay").click();
  await page.waitForFunction(() => playing, null, { timeout: 25000 });
  for (const root of ["#playerbar", "#playerdock"]) { const f = await faults(page, root); expect(f, root).toEqual({ small: [], cut: [], out: [] }); }
  expect(await page.evaluate(() => [...document.querySelectorAll("#planehint, .planename, #pcredittitle, #pcreditkeep")].filter(e => e.offsetWidth && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)).map(e => e.textContent))).toEqual([]);
  const names = () => page.evaluate(() => [...document.querySelectorAll("#playerbar .plbl, #playertrans .plbl")].filter(e => e.offsetWidth).map(e => e.textContent));
  await expect.poll(names).toEqual(["Discover", "Favorite", "Scopes", "Settings", "Shuffle off", "Repeat all"]);
  await page.evaluate(() => playerSheetOpen("discover"));
  const word = page.locator(".psdcard.on .psrowmeta");
  await expect(word).toHaveText("Playing");
  await page.locator("#playerstripplay").click(); await expect(word).toHaveText("Paused"); await expect(page.locator("#playerstripplay")).toHaveAttribute("aria-label", "Play");
  await page.locator("#playerstripplay").click(); await expect(word).toHaveText("Playing"); await expect(page.locator("#playerstripplay")).toHaveAttribute("aria-label", "Pause");
  await page.evaluate(() => playerNext()); // another song, the page still open
  await expect.poll(() => page.evaluate(() => { const on = document.querySelector(".psdcard.on .psdname"), t = discoverTrack(currentPath); return !!on && albumRun.idx === 1 && on.textContent === t.title; })).toBe(true);
  await page.waitForFunction(() => playing && !albumRun.opening, null, { timeout: 25000 });
  await page.evaluate(async () => { (await import("/src/audio/transport.js")).stop(); playerBar(); }); await expect(word).toHaveCount(0); // stopped, not paused: it has no place to go on from
});
