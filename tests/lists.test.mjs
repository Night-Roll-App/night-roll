// tests/lists.test.mjs — the Retro Player's favorites and playlists (src/player/lists.js and its screens in
// player.js; docs/plans/2026-12-21-retro-playlists.md, retro-player#14).
import test from "node:test";
import assert from "node:assert/strict";
import { createApp, makeFakeIdb } from "./harness.mjs";

const j = x => JSON.parse(JSON.stringify(x)); // values from the vm realm: plain data for deepEqual
const A = "albums/snes/sky-quest/title.mid", B = "albums/snes/sky-quest/town.mid", C = "albums/nes/cave-run/cave.mid", D = "albums/genesis/blue-blur/zone.mid", E = "albums/nes/cave-run/boss.mid";
const CAT = `S.CATALOG = {"Sky Quest": [["Title", "${A}"], ["Town", "${B}"]], "Cave Run": [["Cave", "${C}"], ["Boss", "${E}"]], "Blue Blur": [["Zone", "${D}"]]}`;
const kvRows = idb => Object.fromEntries([...idb.rows("nr-kv", "kv").values()].map(r => [r.k, r.v]));
const settle = (ms = 5) => new Promise(r => setTimeout(r, ms));
const stored = app => j(JSON.parse(app.run(`songLS.getItem("nr-lists")`) || "null"));
// a player whose songs "load" and "play" at once (nothing to decode in the vm)
const quiet = app => app.run("S.loadCalls = []; loadSong = async p => { S.loadCalls.push(p); S.currentPath = p; }; play = async () => {}; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}");

test("lists: the model — favorites newest first, a playlist holds a song once, names are checked, reorder and drop index, entries resolve to the Library's titles", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT);
  app.run(`listsFavSet("${A}", true); listsFavSet("${C}", true); listsFavSet("${D}", true); listsFavSet("${C}", false)`);
  assert.deepEqual(j(app.run("listsFavPaths()")), [D, A], "newest first; the one taken off is gone");
  assert.equal(app.run(`listsFavToggle("${A}")`), false);
  assert.equal(app.run(`listIsFav("${A}")`), false);
  const id = app.run(`listCreate("  Road trip ")`);
  assert.equal(app.run(`listById("${id}").name`), "Road trip", "trimmed");
  assert.equal(app.run(`listCreate("road TRIP")`), null, "a name in use, any case, is refused");
  assert.match(app.run(`listNameCheck("Road Trip")`), /already/);
  assert.match(app.run(`listNameCheck("   ")`), /Type a name/);
  assert.match(app.run(`listNameCheck("${"x".repeat(61)}")`), /60/);
  assert.equal(app.run(`listNameCheck("Road trip", "${id}")`), "", "its own name is fine for a rename");
  assert.equal(app.run(`listAdd("${id}", "${A}")`), "added");
  assert.equal(app.run(`listAdd("${id}", "${A}")`), "already", "a song once per playlist");
  app.run(`listAdd("${id}", "${C}"); listAdd("${id}", "${D}"); listAdd("${id}", "albums/gone/x/y.mid")`);
  assert.deepEqual(j(app.run(`listById("${id}").songs`)), [A, C, D, "albums/gone/x/y.mid"]);
  assert.equal(app.run(`listReorder("${id}", 0, 2)`), true);
  assert.deepEqual(j(app.run(`listById("${id}").songs`)), [C, D, A, "albums/gone/x/y.mid"], "the song lands where the one at `to` was");
  assert.equal(app.run(`listReorder("${id}", 0, 9)`), false, "out of range: nothing moves");
  assert.equal(app.run(`listRemove("${id}", "${D}")`), true);
  assert.deepEqual(j(app.run(`listsResolve(playerGames(), listById("${id}").songs)`)).map(x => [x.title, x.path, x.g.title]), [["Cave", C, "Cave Run"], ["Title", A, "Sky Quest"]], "a song not in the Library is hidden, not dropped");
  assert.equal(app.run(`listById("${id}").songs.length`), 3, "the hidden entry is still stored");
  assert.equal(app.run(`listRename("${id}", "Long drive")`), true);
  assert.equal(app.run(`listById("${id}").name`), "Long drive");
  // drop index: rows 40 tall at 0, 40, 80, 120; row 1 dragged
  const tops = "[0, 40, 80, 120]", hs = "[40, 40, 40, 40]";
  assert.equal(app.run(`listDropIndex(${tops}, ${hs}, 60, 1)`), 1, "not past a middle: stays");
  assert.equal(app.run(`listDropIndex(${tops}, ${hs}, 101, 1)`), 2, "past row 2's middle: takes its place");
  assert.equal(app.run(`listDropIndex(${tops}, ${hs}, 10, 1)`), 0, "above row 0's middle: first");
  assert.equal(app.run(`listDropIndex(${tops}, ${hs}, 500, 1)`), 3, "below the last: last");
  assert.equal(app.run(`listDelete("${id}")`), true);
  assert.equal(app.run(`listById("${id}")`), null);
  assert.equal(app.run("playerGames().length"), 3, "no song left the Library");
});

test("lists: stored through songLS as nr-lists, nothing written before the store answers, back after a relaunch", async () => {
  const idb = makeFakeIdb();
  const first = await createApp({edition: "player", idb});
  const id = first.run(`listsFavSet("${A}", true); const id = listCreate("Road trip"); listAdd(id, "${C}"); id`);
  assert.equal(first.run(`kvMoves("nr-lists")`), true, "a moved key: IndexedDB, never localStorage");
  assert.equal(first.store.has("nr-lists"), false);
  assert.equal(await first.run("songLS.flush()"), true);
  assert.deepEqual(j(JSON.parse(kvRows(idb)["nr-lists"])).fav, [A]);
  // relaunch, changes made before the store answers
  const app = await createApp({edition: "player", idb, awaitStore: false, storage: Object.fromEntries(first.store)});
  assert.equal(app.run("songLS.ready()"), false, "the store is still opening");
  assert.equal(app.run(`listIsFav("${A}")`), false, "before the load a heart reads off");
  app.run(`listsFavSet("${A}", true)`); // tapped on again: a result, not a flip
  app.run(`listsFavSet("${B}", true)`);
  const id2 = app.run(`const id2 = listCreate("Night drive"); listAdd(id2, "${D}"); id2`);
  assert.equal(app.run(`listIsFav("${B}")`), true, "an early change shows at once");
  assert.equal(app.run("S.lists.data"), null);
  assert.equal(app.run(`S.kv.earlyOps.some(o => o[0] === "nr-lists")`), false, "nothing written before the store answers");
  await app.run("kvOpen()");
  await settle();
  assert.ok(app.run("S.lists.data"), "loaded once the store answers");
  assert.deepEqual(j(app.run("listsView().fav")), [A, B], "the stored favorite stays a favorite");
  assert.deepEqual(j(app.run("listsView().lists")).map(l => [l.id, l.name, l.songs]), [[id, "Road trip", [C]], [id2, "Night drive", [D]]], "the early playlist keeps its id");
  assert.equal(await app.run("songLS.flush()"), true);
  // a second relaunch reads it all back
  const again = await createApp({edition: "player", idb, storage: Object.fromEntries(app.store)});
  await settle();
  assert.deepEqual(j(again.run("listsView()")).lists.map(l => l.name), ["Road trip", "Night drive"]);
  assert.deepEqual(j(again.run("listsFavPaths()")), [B, A]);
  // a damaged copy starts empty
  again.run(`songLS.setItem("nr-lists", "{oops"); S.lists.data = null; listsLoad()`);
  assert.deepEqual(j(again.run("listsView()")), {v: 1, fav: [], lists: []});
  assert.equal(again.run(`listsParse(JSON.stringify({fav: ["a", "a", 3], lists: [{id: "x", name: " N ", songs: ["p", "p"]}, {id: "x", name: "dup"}, {name: "no id"}]})).lists.length`), 1);
});
