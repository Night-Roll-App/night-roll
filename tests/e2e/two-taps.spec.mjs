// A music file handed to the Retro Player (tapped in Files, sent from a share sheet): every kind, through the real chip
// readers and capture workers in a real browser, plays its first song by itself, stands on top of the Library and comes
// in once (to-do #2970, retro-player#30). Files: our own demo albums and files made by the test tools; nobody's game.
// Run by exact path: npx playwright test tests/e2e/two-taps.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { openApp } from "./helpers.mjs";
import { zipOf } from "../helpers/zip-of.mjs";
import { rarStore } from "../helpers/rar-store.mjs";
import { makeTestSPC } from "../../tools/spc/make-test-spc.mjs";
import { makeTestVGM } from "../../tools/vgm/make-test-vgm.mjs";
import { makeTestAKAO, makeTestMiniPSF, makeTestPSF } from "../../tools/psx/make-test-seq.mjs";

test.use({ serviceWorkers: "block" }); // the page fetches the shell's copies itself, as in the app
const file = f => new Uint8Array(readFileSync(new URL("../../" + f, import.meta.url)));
const FREE = "tests/fixtures/free/nsf/";
const spc = (game, title) => { // an ID666 text tag: title at 0x2E, game at 0x4E
  const d = new Uint8Array(makeTestSPC()); d[0x23] = 26;
  const put = (o, n, s) => { for (let i = 0; i < n; i++) d[o + i] = i < s.length ? s.charCodeAt(i) : 0; };
  put(0x2E, 32, title); put(0x4E, 32, game); put(0xA9, 3, "8");
  return d;
};

export async function openPlayer(page, w = 390, h = 844) {
  await page.setViewportSize({ width: w, height: h });
  await page.route("**/src/edition.js", async r => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace('export const EDITION = "web";', 'export const EDITION = "player";') });
  });
  await openApp(page);
}
// what the shell does with files it is handed (ImportPlugin makeBatch): copies served by address, one batch
let seq = 0;
export async function hand(page, files, more = {}) {
  const id = "b" + ++seq + "-A", base = "http://localhost:8735/_capacitor_file_/incoming/" + id + "/";
  await page.route(base + "**", r => {
    const f = files[+r.request().url().slice(base.length).split("/")[0]][1], m = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || "");
    r.fulfill({ status: m ? 206 : 200, body: Buffer.from(m ? f.subarray(+m[1], +m[2] + 1) : f) });
  });
  await page.evaluate(([batch]) => {
    window.__done = window.__done || [];
    window.Capacitor = { isNativePlatform: () => true, Plugins: { Import: { ready: async () => ({}), done: async a => { window.__done.push(a.batch); } } } };
    window.__t0 = performance.now(); window.__first = 0;
    const iv = setInterval(() => { if (playing && albumRun && impQueue && impQueue.run === albumRun) { window.__first = performance.now() - window.__t0; clearInterval(iv); } }, 20);
    nativeIncoming(batch);
  }, [{ batch: id, handed: true, files: files.map(([name, b], i) => ({ name, path: name, url: base + i + "/" + encodeURIComponent(name), size: b.length })), ...more }]);
  return id;
}
const state = page => page.evaluate(() => ({
  playing: !!playing, path: currentPath, screen: document.getElementById("importsheet").classList.contains("on"),
  queue: albumRun ? albumRun.list.map(s => s[0]) : [], over: !!(impQueue && impQueue.done), said: infoFull,
  games: playerGames().filter(g => g.local).map(g => [g.title, g.all.length]), added: (player.added || { ids: [] }).ids, first: Math.round(window.__first) }));
const finished = (page, id, timeout = 150000) => page.waitForFunction(b => window.__done.includes(b), id, { timeout });

const KINDS = {
  "a .nsf": () => [["Cave.nsf", file(FREE + "Cave.nsf")]],
  "an .nsfe": () => [["lantern-keep.nsfe", file("albums-demo/lantern-keep.nsfe")]],
  "a .nsf with its .m3u": () => [["lantern-keep.nsf", file("albums-demo/lantern-keep.nsf")], ["lantern-keep.m3u", file("albums-demo/lantern-keep.m3u")]],
  "a .gbs": () => [["pocket-tides.gbs", file("albums-demo/pocket-tides.gbs")]],
  "a .spc": () => [["01 Opening.spc", spc("Test Quest", "Opening")]],
  "a .vgm": () => [["01 Test.vgm", new Uint8Array(makeTestVGM())]],
  "a .vgz": () => [["01 Test.vgz", new Uint8Array(gzipSync(makeTestVGM()))]],
  "a .psf": () => [["Test.psf", new Uint8Array(makeTestPSF())]],
  "a .minipsf with its .psflib": () => { const p = makeTestMiniPSF(makeTestAKAO({ voices: { 0: [0xA5, 5, 0x02, 0xA0] } })); return [["Tune.minipsf", new Uint8Array(p.mini)], [p.libName, new Uint8Array(p.lib)]]; },
  "an .rsn": () => [["test-quest.rsn", rarStore([{ path: "01 Opening.spc", bytes: spc("Test Quest", "Opening") }, { path: "02 Town.spc", bytes: spc("Test Quest", "Town") }])]],
  "a .zip": () => [["pocket-tides.zip", file("albums-demo/pocket-tides.zip")]],
};
test.describe("every kind of file plays by itself", () => {
  test.describe.configure({ timeout: 200000 });
  for (const [what, make] of Object.entries(KINDS)) test(what, async ({ page }) => {
    await openPlayer(page);
    const id = await hand(page, make());
    await finished(page, id);
    await expect.poll(async () => (await state(page)).playing).toBe(true);
    await expect.poll(async () => (await state(page)).said).toMatch(/ in your Library$/);
    const s = await state(page);
    console.log(`${what}: first note asked for after ${s.first} ms · ${s.queue.length} in Up next · "${s.said}"`);
    expect(s.screen, "the player shows, not the import").toBe(false);
    expect(s.games.length).toBe(1); expect(s.games[0][1]).toBeGreaterThan(0);
    expect(s.queue.length).toBeGreaterThan(0);
    expect(s.added.length, "on top of the Library").toBe(1);
    // the same file once more: no double, and it plays
    await page.evaluate(() => stop());
    const again = await hand(page, make());
    await finished(page, again);
    await expect.poll(async () => (await state(page)).playing).toBe(true);
    await expect.poll(async () => (await state(page)).said).toMatch(/was already in your Library$/);
    const t = await state(page);
    expect(t.games, "nothing twice").toEqual(s.games);
    expect(t.path).toBe(s.path);
  });
});

test("a zip with many songs is one game, its songs in their order; a zip with several games is as many games", async ({ page }) => {
  test.setTimeout(200000);
  await openPlayer(page);
  const id = await hand(page, [["set.zip", zipOf([["10 Last.spc", spc("Test Quest", "Last"), { method: 8 }], ["2 Town.spc", spc("Test Quest", "Town"), { method: 8 }], ["1 Opening.spc", spc("Test Quest", "Opening"), { method: 8 }]])]]);
  await finished(page, id);
  let s = await state(page);
  expect(s.games).toEqual([["Test Quest", 3]]);
  expect(s.queue).toEqual(["Opening", "Town", "Last"]);
  const two = await hand(page, [["both.zip", zipOf([["A/1 A.spc", spc("Alpha Quest", "A")], ["B/1 B.spc", spc("Beta Quest", "B")]])]]);
  await finished(page, two);
  s = await state(page);
  expect(s.games.map(g => g[0]).sort()).toEqual(["Alpha Quest", "Beta Quest", "Test Quest"]);
  expect(s.path).toContain("alpha-quest");
  await expect.poll(async () => (await state(page)).said).toBe("2 games are in your Library");
});
