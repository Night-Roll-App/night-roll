// The Retro Player's blind test (retro-player#25) on a real page with made-up games: a round of ten at the sizes of a phone
// and of an iPad both ways, hints, leaving in the middle, the ten songs after it, the keyboard, reduced motion, and that
// nothing on the page names the tune while its question is open.
// Run by exact path: npx playwright test tests/e2e/blind-test.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { openApp } from "./helpers.mjs";

test.use({ serviceWorkers: "block" }); // a reload would come from its cache, as the web edition
const GAMES = [["nes", "castle-quest"], ["nes", "rocket-garden"], ["nes", "pixel-harbor"], ["nes", "dragon-bakery"], ["snes", "sky-quest"], ["snes", "moon-road"]];
const SONGS = ["Zither March", "Zither Waltz", "Zither Jig"];
async function openDiscover(page, width, height, { games = GAMES, motion = "no-preference" } = {}) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: motion });
  await page.addInitScript(([games, titles]) => {
    if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1");
    const v = (name, base, step, n) => ({ name, notes: Array.from({ length: n }, (_, k) => ({ t: 384 + k * step, d: step - 8, p: base + (k * 5) % 12, v: 90, ch: 0 })) }); // two seconds of silence first
    for (const [d, g] of games) titles.forEach((title, i) => localStorage.setItem("ff1roll-draft-albums/" + d + "/" + g + "/track-0" + (i + 1) + ".mid", JSON.stringify({ capture: true, title, order: i + 1, composer: "Ada Lark", creditV: 9, ppq: 96, timesig: [4, 4], tempos: [{ tick: 0, usq: 500000, sec: 0 }], tracks: [v("pulse1", 64, 48, 200), v("pulse2", 52, 96, 100), v("triangle", 36, 96, 100)] })));
  }, [games, SONGS]);
  await page.route("**/src/edition.js", async r => { const res = await r.fetch(); await r.fulfill({ contentType: "text/javascript", headers: { "cache-control": "no-store" }, body: (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";') }); });
  await page.route("**/albums/manifest.json*", r => r.fulfill({ json: [{ title: "Starters", songs: [{ title: "Für Elise", path: "albums/starters/fur-elise.mid" }] }] })); // the player's own bundle, not the repo's albums
  await openApp(page); await seeS(page);
  await page.waitForSelector("#playersheet.on"); // a start shows the first page
  await page.click("#ptab-discover");
}
const seeS = page => page.evaluate(async () => { window.S = (await import("/src/state.js")).S; }); // devtools.js mirrors S's fields, not S
const start = async page => { await page.click(".psblindcard"); await page.click("#pblindday"); await page.waitForSelector("#pblindpage.pbask"); };
const rightAt = page => page.evaluate(() => { const r = S.blind.round, x = r.items[r.at]; return x.picks.findIndex(p => p.id === x.game); });
const answer = async (page, ok) => { const i = await rightAt(page); await page.locator(".pbpick").nth(ok ? i : (i + 1) % 4).click(); };
const next = async page => { await page.click("#pblindnext"); await page.waitForSelector("#pblindpage.pbask"); };

for (const [w, h] of [[390, 844], [820, 1180], [1366, 1024]]) test(`a round of ten ${w}×${h}: all of it on one screen, a hint, the score, the ten songs`, async ({ page }) => {
  test.setTimeout(90000);
  const outside = []; page.on("request", r => { if (!r.url().startsWith("http://localhost")) outside.push(r.url()); });
  await openDiscover(page, w, h);
  const before = await page.evaluate(() => S.currentPath);
  await start(page);
  outside.length = 0; // from the first question on
  const look = () => page.evaluate(() => { const box = document.getElementById("playerblind"), b = [...box.querySelectorAll("button")].filter(e => !e.disabled).map(e => e.getBoundingClientRect());
    return { sideways: box.scrollWidth - box.clientWidth, down: box.scrollHeight - box.clientHeight, small: b.filter(r => r.width < 44 || r.height < 44).length, off: b.filter(r => r.bottom > innerHeight || r.right > innerWidth).length }; });
  const fine = { sideways: 0, down: 0, small: 0, off: 0 };
  expect(await look()).toEqual(fine);
  await expect(page.locator(".pbpick")).toHaveCount(4);
  expect(await page.evaluate(() => S.playing && S.blind.from)).toBeCloseTo(2, 1); // past the silence
  // one voice, then all, then who wrote it; nothing jumps under the finger
  const picksAt = () => page.locator(".pbpicks").evaluate(e => Math.round(e.getBoundingClientRect().top)), at = await picksAt();
  await page.click("#pblindhint"); await expect(page.locator(".pbworth")).toHaveText("Worth 7 points"); await expect(page.locator("#pblindcanvas")).toBeVisible();
  await page.click("#pblindhint"); await expect(page.locator(".pbworth")).toHaveText("Worth 4 points");
  await page.click("#pblindhint"); await expect(page.locator(".pbworth")).toHaveText("Worth 2 points"); await expect(page.locator(".pbhints")).toContainText("Music by Ada Lark");
  expect(await picksAt()).toBe(at);
  // each hint makes a new canvas, drawn in the frame that shows it: WebKit was asked before that frame
  await expect.poll(() => page.locator("#pblindcanvas").evaluate(c => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some(x => x)), "notes are drawn").toBe(true);
  await answer(page, true); await expect(page.locator("#pblindq")).toHaveText("Right, 2 points"); expect(await look()).toEqual(fine);
  await next(page); await answer(page, false); await expect(page.locator("#pblindq")).toHaveText("Not this one"); await expect(page.locator(".pbpick.good")).toHaveCount(1); expect(await look()).toEqual(fine);
  for (let i = 2; i < 10; i++) { await next(page); await answer(page, true); }
  await page.click("#pblindnext");
  await expect(page.locator(".pbbigscore")).toHaveText("82 of 100"); await expect(page.locator(".pbrow")).toHaveCount(10);
  expect((await look()).sideways).toBe(0);
  expect(await page.evaluate(() => [S.currentPath, S.playing])).toEqual([before, false]);
  const second = await page.evaluate(() => S.blind.round.items[1].path);
  await page.locator(".pbrow").nth(1).click();
  await expect.poll(() => page.evaluate(() => [S.currentPath, S.playing, S.albumRun && S.albumRun.list.length])).toEqual([second, true, 10]);
  expect(outside.filter(u => !/fur-elise|libretro-thumbnails/.test(u)), "no request for the test (the site's own song, open before, is put back; the Library's cover finder looks on its own clock)").toEqual([]);
  await page.click("#pblindclose"); await expect(page.locator("#playerblind")).toBeHidden();
});

test("nothing on the page, in its title or its address names the tune while the question is open", async ({ page }) => {
  await openDiscover(page, 390, 844); await start(page);
  for (let i = 0; i < 3; i++) await page.click("#pblindhint");
  const seen = await page.evaluate(() => { const all = [document.title, location.href, document.body.innerText]; for (const e of document.querySelectorAll("*")) for (const a of ["aria-label", "title", "alt", "data-path"]) if (e.hasAttribute(a) && !e.closest("#playerbody")) all.push(e.getAttribute(a)); const m = navigator.mediaSession && navigator.mediaSession.metadata; if (m) all.push(m.title, m.artist, m.album); return all.join("\n"); });
  expect(seen.split("\n").filter(l => /zither|track-0/i.test(l))).toEqual([]); expect(seen).toContain("Question 1 of 10");
  const right = await rightAt(page), labels = await page.locator(".pbpick").evaluateAll(b => b.map(e => e.getAttribute("aria-label")));
  labels.forEach((l, i) => expect(l).toMatch(new RegExp("^Answer " + (i + 1) + ": ")));
  const html = await page.locator(".pbpick").evaluateAll(b => b.map(e => [e.className, Object.keys(e.dataset).join()].join("|"))); expect(new Set(html).size, "the right one is built like the rest: " + right).toBe(1);
  await answer(page, true); expect(await page.title()).toMatch(/Zither/);
});

test("left in the middle: the song from before is back, and the round goes on where it was, after a reload too", async ({ page }) => {
  await openDiscover(page, 820, 1180); const before = await page.evaluate(() => S.currentPath);
  await start(page); await answer(page, true); await next(page); await page.click("#pblindhint");
  const path = await page.evaluate(() => S.currentPath);
  await page.click("#pblindclose");
  await expect.poll(() => page.evaluate(() => [S.currentPath, S.playing, S.blind.quiet])).toEqual([before, false, false]);
  await expect(page.locator(".psblindcard")).toContainText("question 2 is waiting");
  await page.goto("/index.html"); await page.waitForFunction(() => { try { return !!song; } catch (e) { return false; } }); await seeS(page);
  await page.evaluate(() => playerSheetOpen("discover")); await start(page);
  expect(await page.evaluate(() => S.currentPath)).toBe(path);
  await expect(page.locator(".pbworth")).toHaveText("Worth 7 points"); await expect(page.locator(".pbscore")).toHaveText("10 points");
});

test("left while the tune is still opening: the song from before is what is open", async ({ page }) => {
  await openDiscover(page, 390, 844); const before = await page.evaluate(() => S.currentPath);
  await page.click(".psblindcard"); await page.evaluate(() => { blindBegin("day"); blindClose(); });
  await page.evaluate(() => S.blind.putting.then(() => {})); // the tune has landed and the song from before is open again over it
  expect(await page.evaluate(() => [S.currentPath, S.songKey, S.playing, S.blind.on, S.blind.secret])).toEqual([before, before, false, false, false]);
});

test("something else plays: the test goes away and the round is kept", async ({ page }) => {
  await openDiscover(page, 390, 844); await start(page);
  await page.evaluate(() => { const g = playerGames().find(x => x.title === "Sky Quest"); playerQueueStart(g.all, 0, { kind: "game" }); });
  await expect(page.locator("#playerblind")).toBeHidden();
  expect(await page.evaluate(() => [S.blind.on, S.blind.quiet, S.currentPath, blindStore().daily.at])).toEqual([false, false, "albums/snes/sky-quest/track-01.mid", 0]);
});

test("the keyboard alone: 1 to 4, H, Space, Return, Escape; the focus stays in the test", async ({ page }) => {
  await openDiscover(page, 1366, 1024); await start(page);
  await page.keyboard.press("h"); await expect(page.locator(".pbworth")).toHaveText("Worth 7 points");
  await page.keyboard.press("Space"); await expect.poll(() => page.evaluate(() => S.playing)).toBe(false);
  for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest("#playerblind"))).toBe(true); }
  await page.keyboard.press(String(1 + await rightAt(page))); await expect(page.locator("#pblindq")).toHaveText("Right, 7 points");
  await page.keyboard.press("Enter"); await expect(page.locator(".pbdot.now")).toHaveText("2");
  await page.keyboard.press("Escape"); await expect(page.locator("#playerblind")).toBeHidden(); await expect(page.locator(".psblindcard")).toBeFocused();
});

test("reduced motion: the bars and the notes hold still", async ({ page }) => {
  await openDiscover(page, 390, 844, { motion: "reduce" }); await start(page);
  expect(await page.locator(".pbeq i").first().evaluate(e => getComputedStyle(e).animationName)).toBe("none");
  await page.click("#pblindhint"); // looked at on every frame, over two of the test's own 250 ms ticks: none of them asks for another frame
  const moved = await page.evaluate(async () => { let n = 0; for (const t = performance.now(); performance.now() - t < 600;) { await new Promise(r => requestAnimationFrame(r)); if (S.blind.raf) n++; } return n; });
  expect(moved).toBe(0);
});

test("too few games: it says how many are missing, and does not start", async ({ page }) => {
  await openDiscover(page, 390, 844, { games: GAMES.slice(0, 3) }); await page.click(".psblindcard");
  await expect(page.locator("#pblindpage")).toContainText("A round needs 4 games. There are 3 in your Library, so 1 more is missing.");
  await expect(page.locator("#pblindday, #pblindfree")).toHaveCount(0);
  const picker = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Import games" }).click(); await picker; await expect(page.locator("#ptab-library")).toHaveAttribute("aria-selected", "true");
});
