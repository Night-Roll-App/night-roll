// tests/retro-front.test.mjs — the Retro Player's front page (retro-player#24, src/player/front.js): its rows, the day's
// pick, one tap to play, what a start shows, the empty library, and that nothing it keeps leaves the device.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const J = (app, expr) => JSON.parse(app.run("JSON.stringify(" + expr + ")"));
const DAY = 864e5, NOW = Date.UTC(2026, 11, 25, 12);
const TREE = "const __all = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __all(c, out); } return out; };";
// made-up games in the store as an import leaves them: {folder: songs}
const stubs = games => Object.fromEntries(Object.entries(games).flatMap(([dir, n]) => Array.from({length: n}, (_, i) =>
  ["ff1roll-draft-albums/" + dir + "/s" + (i + 1) + ".mid", JSON.stringify({title: "Song " + (i + 1), capture: true, order: i + 1, composer: "Ada Kessler", creditV: 1})])));
const K = (dir, i) => "albums/" + dir + "/s" + i + ".mid";
const heard = songs => ({"nr-listen": JSON.stringify({v: 1, songs})});
async function player(storage = {}) {
  const app = await createApp({edition: "player", storage});
  app.context.__cat = JSON.parse(read("albums/discover/catalogue.json"));
  app.run('discoverCatalogueSet(__cat); S.player.tab = "discover"');
  return app;
}
const draw = (app, expr) => J(app, "(() => { " + TREE + ' playerSheetRender(); return __all(document.getElementById("playerbody")).' + expr + "; })()");
const G = (id, n, more) => ({id, title: id, local: true, songs: Array.from({length: n}, (_, i) => ["Song " + (i + 1), id + i]), ...more});

test("front rows: recent by the last listen, most by plays then time, new by date; each from plain data", async () => {
  const app = await player();
  app.context.g = [G("A", 3), G("B", 2), G("C", 1), G("D", 1)];
  app.context.h = {A0: [60, 2, 100], A2: [10, 0, 300], B1: [500, 2, 200], C0: [40, 7, 50], gone: [9, 9, 999]};
  app.context.a = {D: 5, A: 9, gone: 99};
  const rows = J(app, "frontRows(frontHeard(g, h), a).map(r => [r.id, r.items.map(x => [x.g.id, x.at, x.plays])])");
  assert.deepEqual(rows, [["recent", [["A", 2, 2], ["B", 1, 2], ["C", 0, 7]]], ["most", [["C", 0, 7], ["B", 1, 2], ["A", 2, 2]]], ["new", [["A", 2, 2], ["D", -1, 0]]]].filter(r => r[0] !== "most"));
});

test("front rows: an empty row and one that only repeats the rows above are left out; at most twelve covers", async () => {
  const app = await player();
  app.context.g = Array.from({length: 30}, (_, i) => G("G" + i, 1));
  assert.deepEqual(J(app, "frontRows(frontHeard(g, {}), {}).length"), 0);
  assert.deepEqual(J(app, "frontRows(frontHeard(g, {}), {G3: 1}).map(r => r.id)"), ["new"]);
  assert.deepEqual(J(app, "frontRows(frontHeard(g, {G30: [9, 0, 9]}), {G3: 1}, 'G3').map(r => r.id)"), ["new"], "the open game alone says nothing");
  app.context.h = Object.fromEntries(app.context.g.map((x, i) => [x.id + "0", [i, 30 - i, i + 1]]));
  assert.deepEqual(J(app, "frontRows(frontHeard(g, h), {}).map(r => [r.id, r.items.length, r.items[0].g.id])"), [["recent", 12, "G29"], ["most", 12, "G0"]]);
});

test("front rows: old data without counts keeps the order of the songs opened last, without the app's own songs; damaged data is empty", async () => {
  const app = await player();
  app.context.g = [G("A", 2), G("B", 2), G("Starters", 1, {local: false})];
  assert.deepEqual(J(app, `frontRecent(frontHeard(g, {}, ["Starters0", "B1", null, "A0", "B0"])).map(x => [x.g.id, x.at])`), [["B", 1], ["A", 0]]);
  assert.deepEqual(J(app, `frontMost(frontHeard(g, {}, ["B1"])).length`), 0);
  const bad = await player({...stubs({"nes/cave": 1}), "nr-listen": "{{", "nr-player-new": "7", "nr-player-today": "[]", "nr-imported-zips": "x"});
  assert.equal(draw(bad, "filter(e => e.className === 'psdhero psftoday').length"), 1);
});

test("today's pick: the same all day whatever is imported or the order; another the next day; with one game, that one", async () => {
  const app = await player(), ids = Array.from({length: 40}, (_, i) => "g" + i);
  app.context.ids = ids;
  const pick = (list, day, was) => { app.context.l = list; app.context.w = was || null; return J(app, `frontPick(l, ${JSON.stringify(day)}, w)`); };
  const one = pick(ids, "2026-12-25");
  assert.deepEqual(pick(ids.slice().reverse(), "2026-12-25"), one);
  assert.deepEqual(pick(ids.concat("new1", "new2", "new3"), "2026-12-25", one), one);
  assert.notEqual(pick(ids.filter(x => x !== one.id), "2026-12-25", one).id, one.id, "removed: another");
  let was = one; const seen = new Set([one.id]);
  for (let d = 1; d <= 60; d++) { const day = new Date(NOW + d * DAY).toISOString().slice(0, 10), now = pick(ids, day, was); assert.notEqual(now.id, was.id, day); seen.add(now.id); was = now; }
  assert.ok(seen.size > 20, "over two months it goes round the Library: " + seen.size);
  for (let d = 0, w = null; d < 10; d++) { const n = pick(["x", "y"], "d" + d, w); if (w) assert.notEqual(n.id, w.id); w = n; }
  assert.equal(pick(["x"], "b", {day: "a", id: "x"}).id, "x");
  assert.equal(pick([], "b"), null);
});

test("today's pick is kept on the device: the same after a relaunch", async () => {
  const store = {...stubs(Object.fromEntries(Array.from({length: 9}, (_, i) => ["nes/game-" + i, 1])))};
  const a = await player(store), ids = J(a, "frontOwn(playerGames()).map(g => g.id)"); a.context.ids = ids;
  const id = a.run("frontToday(ids, new Date(2026, 11, 25, 0, 5))");
  assert.equal(a.run("frontToday(ids, new Date(2026, 11, 25, 23, 55))"), id);
  const b = await player({...store, "nr-player-today": a.run('localStorage.getItem("nr-player-today")')}); b.context.ids = ids.slice(0, 4).includes(id) ? ids : ids.concat("loc:x");
  assert.equal(b.run("frontToday(ids, new Date(2026, 11, 25, 12))"), id);
  assert.notEqual(b.run("frontToday(ids, new Date(2026, 11, 26, 12))"), id);
});

test("the page: own covers above Discover's rows; one tap plays the song heard last, the notes show, and the bar's button leads back", async () => {
  const app = await player({...stubs({"nes/cave": 3, "snes/moon": 2}), ...heard({[K("nes/cave", 2)]: [90, 3, NOW]}), "nr-player-new": JSON.stringify({"loc:snes/moon": NOW})});
  assert.deepEqual(draw(app, "filter(e => e.className === 'pshead').map(e => e.textContent).slice(0, 3)"), ["RECENTLY PLAYED", "NEWLY ADDED", "MUSIC THAT COMES WITH THE APP"]);
  assert.equal(draw(app, "filter(e => /primary/.test(e.className || '')).length"), 1, "one main button: the day's pick");
  assert.equal(draw(app, "filter(e => e.id === 'playerbring').length"), 0);
  assert.equal(app.run('S.front.cards[0].b.getAttribute("aria-label")'), "Play Cave, Song 2");
  app.run('playerSheetOpen("discover"); S.front.cards[0].b.click()');
  assert.deepEqual(J(app, "[S.albumRun.list.map(s => s[1]), S.albumRun.idx]"), [[1, 2, 3].map(i => K("nes/cave", i)), 1]);
  assert.equal(app.run('document.getElementById("playersheet").classList.contains("on")'), false, "the notes are in view");
  app.run(`S.currentPath = ${JSON.stringify(K("nes/cave", 2))}; playerLibraryOpen()`);
  assert.equal(app.run("S.player.tab"), "discover");
  app.run("S.playing = true; playerBar()");
  assert.equal(app.run("S.front.cards[0].line.textContent"), "Playing");
  app.run(`S.playing = false; if (S.albumRun) S.albumRun.opening = 0; S.player.pausedAt = 9; S.player.posKey = S.currentPath; playerBar()`);
  assert.equal(app.run("S.front.cards[0].line.textContent"), "Paused");
  app.run("S.player.pausedAt = 0; playerBar()");
  assert.equal(app.run("S.front.cards[0].line.textContent"), "Song 2", "only open: neither plays nor waits (to-do #2969)");
  app.run("S.playing = false; S.albumRun = null; S.player.queueSrc = {kind: 'game'}; frontPlay(S.front.cards[0].x); discoverStrip()");
  assert.deepEqual(J(app, "[S.albumRun.idx, S.albumRun.list.length, S.player.queueSrc.home]"), [1, 3, true], "open since a relaunch: its whole game plays on from it");
  assert.equal(app.run('document.getElementById("playerliblbl").textContent'), "Discover", "the bar's button says where it leads");
  app.run("frontPlay(S.front.cards[1].x)");
  assert.deepEqual(J(app, "[S.albumRun.list[S.albumRun.idx][1], S.albumRun.list.length]"), [K("snes/moon", 1), 2], "never heard: its first song");
  app.run(`playerQueueStart([["Song 1", ${JSON.stringify(K("nes/cave", 1))}]], 0); S.currentPath = ${JSON.stringify(K("nes/cave", 1))}; playerLibraryOpen()`);
  assert.equal(app.run("S.player.tab"), "library", "started in the Library: back to the Library");
});

test("an empty library: the free tune first, how to bring files, and no row of nothing", async () => {
  const app = await player();
  const heads = draw(app, "filter(e => e.className === 'pshead').map(e => e.textContent)");
  assert.ok(!heads.some(h => /RECENTLY|MOST PLAYED|NEWLY|COMES WITH/.test(h)), heads.join());
  const order = draw(app, "filter(e => /psdplay|psbringbtn/.test(e.className || '')).map(e => e.className)");
  assert.deepEqual(order, ["primary psdplay", "psbringbtn"]);
});

test("one search: the front page's field is the Library's, and it finds a game, a song and a composer", async () => {
  const app = await player(stubs({"nes/cave": 2, "snes/moon": 2}));
  app.run('playerSheetOpen("discover")');
  draw(app, "filter(e => e.id === 'playerfrontsearch').map(e => { e.click(); return 1; })");
  assert.equal(app.run("S.player.tab"), "library");
  for (const [q, n] of [["moon", 1], ["song 2", 2], ["kessler", 2]]) assert.equal(app.run(`playerFilter(playerGames(), ${JSON.stringify(q)}).length`), n, q);
});

test("a start: the front page, or the Library or Playlists when it was left open", async () => {
  const at = async store => { const app = await player({...stubs({"nes/cave": 1}), "ff1roll-lastsong": K("nes/cave", 1), ...store}); app.run("S.bootMarks.catalog = 1"); for (let i = 0; i < 60; i++) { app.tick(100); await new Promise(r => setImmediate(r)); } return [app.run('document.getElementById("playersheet").classList.contains("on")'), app.run("S.player.tab"), app]; };
  assert.deepEqual((await at({})).slice(0, 2), [true, "discover"]);
  assert.deepEqual((await at({"nr-player-at": "settings"})).slice(0, 2), [true, "discover"]);
  const strip = async (key, more) => (await at({"ff1roll-lastsong": key, ...more}))[2].run('S.discover.fresh');
  assert.equal(await strip(K("nes/cave", 1)), false, "his own song waits in the strip");
  const [on, tab, app] = await at({"nr-player-at": "library"});
  assert.deepEqual([on, tab], [true, "library"]);
  app.run("playerSheetClose()"); assert.equal(app.run('localStorage.getItem("nr-player-at")') || "", "", "left at the notes: the front page next time");
  app.run('playerSheetOpen("library")'); assert.equal(app.run('localStorage.getItem("nr-player-at")'), "library");
});

test("on this device only: what the page keeps is in no iCloud list, and an import is dated", async () => {
  const cloud = read("src/player/cloud-state.js") + read("src/player/cloud.js");
  for (const k of ["nr-listen", "nr-player-today", "nr-player-new", "nr-player-at", "FRONT_", "LISTEN_KEY"]) assert.ok(!cloud.includes(k), k);
  assert.doesNotMatch(read("src/player/front.js"), /\bfetch\(|XMLHttpRequest|sendBeacon|countUsage/);
  const app = await player({"nr-imported-zips": JSON.stringify({"a.zip|1": {dirs: ["albums/nes/cave"], at: 5}, "b.zip|2": {dirs: ["albums/nes/old"], at: 3}})});
  app.run('frontAddedNote("loc:nes/cave", 9)');
  assert.deepEqual(J(app, "frontAdded()"), {"loc:nes/cave": 9, "loc:nes/old": 3});
  app.run('for (let i = 1; i < 100; i++) frontAddedNote("loc:g" + i, 100 + i)');
  assert.equal(J(app, "Object.keys(JSON.parse(localStorage.getItem(FRONT_NEW_KEY))).length"), 60);
});

test("a blind test's tune is no play; a song counts once, at 30 s", async () => {
  const src = read("src/player/player.js");
  assert.match(src, /listenTick\(S\.blind\.quiet \? \{\.\.\.snap, playing: false\} : snap\)/);
  const app = await player(), p = K("nes/cave", 1);
  const plays = quiet => J(app, `(() => { S.listen = {rows: {}, early: {}, cur: null, dirty: false, lastSave: 0}; for (let t = 0; t <= 70; t++) listenTick({playing: ${!quiet}, path: ${JSON.stringify(p)}, t0: 0, offset: 0, clock: t, vol: 1, len: 120, now: 1}); return (S.listen.rows[${JSON.stringify(p)}] || [0, 0])[1]; })()`);
  assert.equal(plays(false), 1); assert.equal(plays(true), 0);
});
