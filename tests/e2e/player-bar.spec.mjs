// The Retro Player's bar on a 390 pt phone (to-do #1896): with the heart, Scopes and Settings beside the title, the line
// under it ("Starters · 3 of 4 · 2:03 / 5:06") cut the time to "0:3". The time must show whole; the game gives way.
// Run by exact path: npx playwright test tests/e2e/player-bar.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { openApp } from "./helpers.mjs";

async function openPlayer(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.route("**/src/edition.js", async r => {
    const res = await r.fetch();
    const body = (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";');
    await r.fulfill({ response: res, body });
  });
  await openApp(page);
  await expect(page.locator("body")).toHaveAttribute("data-edition", "player");
}

// how much of the time line the title button hides: its right edge past the button's inner edge, and whether the line
// itself overflows (scrollWidth > clientWidth)
async function measure(page, game, pos, time) {
  return page.evaluate(([g, p, t]) => {
    document.getElementById("playergame").textContent = g;
    document.getElementById("playerpos").textContent = p;
    document.getElementById("playertime").textContent = t;
    const btn = document.getElementById("playernowbtn"), sub = btn.querySelector(".psub"), el = document.getElementById("playertime");
    const inner = btn.getBoundingClientRect().right - parseFloat(getComputedStyle(btn).paddingRight);
    // "3 of 4" is cut when its box is any narrower than unshrunk: Chromium draws the ellipsis for a hundredth of a pixel,
    // which scrollWidth (whole pixels) never shows
    const pe = document.getElementById("playerpos");
    const posW = pe.getBoundingClientRect().width;
    pe.style.flex = "none"; const posNeed = pe.getBoundingClientRect().width; pe.style.flex = "";
    return { over: el.getBoundingClientRect().right - inner, subOver: sub.scrollWidth - sub.clientWidth,
      timeW: el.getBoundingClientRect().width, timeNeed: el.scrollWidth, posCut: posW < posNeed - 0.001 };
  }, [game, pos, time]);
}

for (const [w, h] of [[390, 844], [375, 667]]) {
  test(`phone ${w}×${h}: the bar's time line shows whole beside the heart, Scopes and Settings`, async ({ page }) => {
    await openPlayer(page, w, h);
    for (const b of ["#playerlib", "#playerfav", "#playerview", "#playersettings"]) await expect(page.locator(b)).toBeVisible();
    // past what fits (the long case anywhere, the middle one at 375 pt) the game is gone and "12 of 61" gives way too,
    // the time still whole
    for (const [g, p, t, posWhole] of [["Starters", "3 of 4", "2:03 / 5:06", true], ["Chrono Trigger", "12 of 61", "3:41 / 4:07", w >= 390],
                                      ["Final Fantasy VI", "12 of 61", "10:41 / 12:07", false]]) {
      const m = await measure(page, g, p, t);
      expect(m.over, `${g} · ${p} · ${t}: time past the button by ${m.over} px`).toBeLessThanOrEqual(0.5);
      expect(m.subOver, `${g} · ${p} · ${t}: the line overflows`).toBeLessThanOrEqual(0);
      expect(m.timeW + 0.5).toBeGreaterThanOrEqual(m.timeNeed);
      if (posWhole) expect(m.posCut, `${g} · ${p}: "${p}" cut while the game could give way`).toBe(false);
    }
  });
}

test("iPad 1024×768: the time line shows whole", async ({ page }) => {
  await openPlayer(page, 1024, 768);
  const m = await measure(page, "Starters", "3 of 4", "2:03 / 5:06");
  expect(m.over).toBeLessThanOrEqual(0.5);
  expect(m.subOver).toBeLessThanOrEqual(0);
});
