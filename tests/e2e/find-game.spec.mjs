// The Retro Player's Find a game (retro-player#28) on a real page at the sizes of a phone and of an iPad both ways round: typing
// stays on the page, his own game plays, another one's page leads to the browser's search, and the file he then opens (a real
// import, of a free song) lands under that game. The name lists are the saved ones; nothing is asked of the internet.
// Run by exact path: npx playwright test tests/e2e/find-game.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp } from "./helpers.mjs";

test.use({ serviceWorkers: "block", hasTouch: true, isMobile: true }); // a finger: 44 px
const file = f => new Uint8Array(readFileSync(new URL("../fixtures/" + f, import.meta.url)));
const fix = f => JSON.parse(readFileSync(new URL("../fixtures/covers/" + f, import.meta.url), "utf8"));
const NAMES = { "Nintendo_-_Nintendo_Entertainment_System": fix("nes-boxarts.json"), "Nintendo_-_Super_Nintendo_Entertainment_System": fix("snes-boxarts.json"), "Nintendo_-_Game_Boy": fix("gb-boxarts.json"), "Nintendo_-_Game_Boy_Color": fix("gbc-boxarts.json") };
// a file handed over by the shell (ImportPlugin makeBatch), as in two-taps.spec.mjs: a spec cannot import another
let seq = 0;
async function hand(page, [name, bytes]) {
  const id = "b" + ++seq + "-A", base = "http://localhost:8735/_capacitor_file_/incoming/" + id + "/";
  await page.route(base + "**", r => { const m = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || ""); return r.fulfill({ status: m ? 206 : 200, body: Buffer.from(m ? bytes.subarray(+m[1], +m[2] + 1) : bytes) }); });
  await page.evaluate(batch => {
    window.__done = window.__done || [];
    window.Capacitor = { isNativePlatform: () => true, Plugins: { Import: { ready: async () => ({}), done: async a => { window.__done.push(a.batch); } } } };
    nativeIncoming(batch);
  }, { batch: id, handed: true, files: [{ name, path: name, url: base + "0/" + encodeURIComponent(name), size: bytes.length }] });
  await page.waitForFunction(b => window.__done.includes(b), id, { timeout: 90000 });
}
async function open(page, w, h, { games = [["nes", "castlevania-iii"], ["snes", "super-metroid"]], net = { on: true } } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(games => {
    if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1");
    const v = (name, base) => ({ name, notes: Array.from({ length: 100 }, (_, k) => ({ t: k * 48, d: 40, p: base + (k * 5) % 12, v: 90, ch: 0 })) });
    for (const [d, g] of games) localStorage.setItem("ff1roll-draft-albums/" + d + "/" + g + "/track-01.mid", JSON.stringify({ capture: true, title: "Opening", order: 1, creditV: 9, ppq: 96, timesig: [4, 4], tempos: [{ tick: 0, usq: 500000, sec: 0 }], tracks: [v("pulse1", 64), v("pulse2", 52)] }));
  }, games);
  await page.route("**/src/edition.js", async r => { const res = await r.fetch(); await r.fulfill({ contentType: "text/javascript", headers: { "cache-control": "no-store" }, body: (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";') }); });
  await page.route("**/albums/manifest.json*", r => r.fulfill({ json: [{ title: "Starters", songs: [{ title: "Für Elise", path: "albums/starters/fur-elise.mid" }] }] }));
  const asked = [];
  page.on("request", r => { if (!r.url().startsWith("http://localhost")) asked.push(r.url()); });
  await openApp(page);
  await page.route("https://api.github.com/**", r => {
    if (!net.on) return r.abort();
    const u = new URL(r.request().url()), headers = { "access-control-allow-origin": "*" };
    if (/^\/orgs\//.test(u.pathname)) return r.fulfill({ headers, json: u.searchParams.get("page") === "1" ? fix("repos.json").filter(x => NAMES[x.name]) : [] });
    const m = /^\/repos\/[^/]+\/([^/]+)\/git\/trees\/(.+)$/.exec(u.pathname);
    return r.fulfill({ headers, json: m[2].startsWith("box-") ? NAMES[m[1]] : { tree: [{ path: "Named_Boxarts", type: "tree", mode: "040000", sha: "box-" + m[1] }] } });
  });
  await page.evaluate(async () => { window.S = (await import("/src/state.js")).S; });
  await page.waitForSelector("#playersheet.on"); // a start shows the first page
  await page.click("#ptab-discover");
  return asked;
}
const whole = async page => expect(await page.evaluate(() => { // nothing past the edges, nothing too small, no button's words cut
  const b = document.getElementById("playerbody"), all = [...b.querySelectorAll("button, input, a, .psrow")].filter(e => e.offsetWidth), box = b.getBoundingClientRect(), name = e => e.id + " " + e.textContent.slice(0, 30);
  return { sideways: Math.max(0, b.scrollWidth - b.clientWidth), doc: Math.max(0, document.documentElement.scrollWidth - innerWidth), out: all.filter(e => { const r = e.getBoundingClientRect(); return !e.closest("#playerfindsys") && (r.left < box.left - 1 || r.right > box.right + 1); }).map(name),
    small: all.filter(e => e.matches("button, input, a") && e.getBoundingClientRect().height < 43.5).map(name), cut: all.filter(e => e.matches("button:not(.psrowmain), a") && e.scrollWidth > e.clientWidth + 1).map(name) }; })).toEqual({ sideways: 0, doc: 0, out: [], small: [], cut: [] });

for (const [w, h] of [[390, 844], [820, 1180], [1180, 820]]) test(`${w}×${h}: type, tap his own, look at another one's page and come back`, async ({ page }) => {
  const asked = await open(page, w, h), box = page.locator("#playerfind"), rows = page.locator("#playerfindout .psrowmain");
  await box.click(); await page.keyboard.type("casltevania 3", { delay: 15 });
  await expect(rows.first()).toContainText("Castlevania III"); await expect(rows.nth(1)).toBeVisible();
  await expect(box).toBeFocused(); await expect(page.locator("#ptab-discover")).toHaveAttribute("aria-selected", "true");
  await whole(page);
  expect(asked.filter(u => /castle|vania/i.test(decodeURIComponent(u)) && !/\/Named_Boxarts\/.*\.png$/.test(decodeURIComponent(u))), "what he types goes nowhere").toEqual([]);
  await box.fill("chrono triger"); await expect(rows.first()).toContainText("Chrono Trigger");
  await rows.first().click();
  const go = page.locator("a.psfindweb");
  await expect(go).toHaveAttribute("target", "_blank");
  expect(await go.evaluate(e => getComputedStyle(e).color !== getComputedStyle(e).backgroundColor), "its words can be read").toBe(true);
  expect(new URL(await go.getAttribute("href")).searchParams.get("q")).toBe("Chrono Trigger Super NES music spc");
  await whole(page);
  await page.click("#playerback"); await expect(box).toHaveValue("chrono triger");
  await box.fill("super metroid"); await expect(rows.first()).toContainText("Super Metroid"); await rows.first().click();
  await page.waitForFunction(() => S.currentPath === "albums/snes/super-metroid/track-01.mid");
  await expect(page.locator("#playersheet")).not.toHaveClass(/\bon\b/);
});

test("the way back: a downloaded file opened with Retro Player lands under the game he looked for; Not this game undoes it; another file does not", async ({ page }) => {
  test.setTimeout(200000);
  await open(page, 390, 844);
  await page.fill("#playerfind", "mega man 3"); await page.locator("#playerfindout .psrowmain").first().click();
  await expect(page.locator("a.psfindweb")).toBeVisible();
  const mine = () => page.evaluate(() => playerGames().filter(g => g.local).map(g => g.title).sort());
  await hand(page, ["megaman3.nsf", file("free/nsf/Cave.nsf")]);
  await expect.poll(mine).toEqual(["Castlevania III", "Mega Man 3", "Super Metroid"]);
  const stored = () => page.evaluate(() => Object.values(findLinks()).map(l => l.name));
  expect(await stored()).toEqual(["Mega Man 3"]);
  await page.evaluate(() => { const g = playerGames().find(g => g.title === "Mega Man 3"); S.player.libGame = g.id; playerSheetOpen("library"); });
  await expect(page.locator("#playernotthis")).toBeVisible(); await page.click("#playernotthis");
  await expect.poll(async () => (await mine()).includes("Mega Man 3")).toBe(false); expect((await mine()).length).toBe(3);
  await hand(page, ["BattleTheme.nsf", file("free/nsf/BattleTheme.nsf")]);
  await expect.poll(async () => (await mine()).length).toBe(4); expect(await stored()).toEqual([]);
});

test("no connection, and an empty library: each says what to do, and one tap still plays a song", async ({ page }) => {
  await open(page, 390, 844, { games: [], net: { on: false } });
  await expect(page.locator(".psdtry")).toBeVisible(); await whole(page);
  await page.fill("#playerfind", "zelda");
  await expect(page.locator("#playerfindsay")).toContainText("No connection"); await whole(page);
  await page.click("#playerfindclear"); await page.locator(".psdplay").click();
  await page.waitForFunction(() => playing, null, { timeout: 25000 });
});
