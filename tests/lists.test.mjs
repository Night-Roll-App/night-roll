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
// boot() goes on after createApp and ends by saying that there is no catalog (no network here). On a slow machine that line
// came late, over the one a test was reading: a test that reads S.infoFull after a wait lets boot end first.
const booted = async app => { for (let k = 0; k < 500 && !/^catalog failed to load/.test(app.run("S.infoFull") || ""); k++) await settle(); assert.match(app.run("S.infoFull"), /^catalog failed to load/, "boot has ended"); };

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

const capStub = (title, order, src, zip) => JSON.stringify({capture: true, title, order, src, ...(zip ? {zip} : {}), ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
const drafts = (dir, list, zip) => Object.fromEntries(list.map(([file, title, src], i) => ["ff1roll-draft-" + dir + "/" + file + ".mid", capStub(title, i + 1, src, zip)]));
const OLD = ["a", "b", "c"].map(x => "albums/nes/old/" + x + ".mid"), NEW = ["a", "b"].map(x => "albums/nes/new/" + x + ".mid");

test("lists: a changed zip replaces its album and the lists follow each song to its successor; no successor = hidden, back on Undo; a launch finishing a cut-short move moves them too", async () => {
  const app = await createApp({edition: "player", storage: drafts("albums/nes/old", [["a", "A", "s.nsf#1"], ["b", "B", "s.nsf#2"], ["c", "C", "s.nsf#3"]], "s.zip")});
  app.run(CAT);
  const id = app.run(`listsFavSet("${OLD[0]}", true); listsFavSet("${OLD[2]}", true); const id = listCreate("Mix"); for (const p of ${JSON.stringify([OLD[0], D, OLD[1], OLD[2], NEW[0]])}) listAdd(id, p); id`);
  // a playlist plays, on the song that will be replaced
  const run = [["A", OLD[0]], ["Zone", D], ["B", OLD[1]], ["C", OLD[2]]];
  app.run(`S.albumRun = {album: "queue", list: ${JSON.stringify(run)}, idx: 2, passes: 2, gen: 0}; S.player.queueOrig = ${JSON.stringify(run)}; S.currentPath = "${OLD[1]}"; S.playing = true`);
  app.run(`__plan = impReplacePlan("s.zip|3|c", "albums/nes/", ["s.nsf#1", "s.nsf#2"])`);
  app.run(`songLS.setItem("ff1roll-draft-${NEW[0]}", ${JSON.stringify(capStub("A2", 1, "s.nsf#1", "s.zip"))}); songLS.setItem("ff1roll-draft-${NEW[1]}", ${JSON.stringify(capStub("B2", 2, "s.nsf#2", "s.zip"))})`);
  // the run already holds A2 too (it was in the playlist): the replace must not put it in twice
  app.run(`S.albumRun.list.push(["A2", "${NEW[0]}"]); S.player.queueOrig.push(["A2", "${NEW[0]}"])`);
  const r = j(app.run(`impReplaceFinish(__plan, [{key: "${NEW[0]}", order: 1, src: "s.nsf#1"}, {key: "${NEW[1]}", order: 2, src: "s.nsf#2"}])`));
  assert.deepEqual(r.moved, {[OLD[0]]: NEW[0], [OLD[1]]: NEW[1]});
  assert.deepEqual(j(app.run(`listById("${id}").songs`)), [NEW[0], D, NEW[1], OLD[2]], "each song's successor in its place; the duplicate dropped, first place kept; C (no successor) stays");
  assert.deepEqual(j(app.run("listsFavPaths()")), [OLD[2], NEW[0]]);
  assert.deepEqual(j(app.run(`listsResolve(playerGames(), listById("${id}").songs)`)).map(x => x.title), ["A2", "Zone", "B2"], "C is hidden: not in the Library now");
  for (const key of ["S.albumRun.list", "S.player.queueOrig"]) {
    const paths = j(app.run(key)).map(s => s[1]);
    assert.equal(new Set(paths).size, paths.length, key + ": no path twice");
  }
  assert.equal(app.run("S.albumRun.list[S.albumRun.idx][1]"), NEW[1], "Up next stays on the playing song (now its successor)");
  // twice is harmless (the launch may run the move again)
  app.run(`listsMove(${JSON.stringify(r.moved)}, ${JSON.stringify(r.removed)})`);
  assert.deepEqual(j(app.run(`listById("${id}").songs`)), [NEW[0], D, NEW[1], OLD[2]]);
  // Undo: the old songs come back beside the new; C shows again, the moved entries stay on the successors
  app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`);
  assert.deepEqual(j(app.run(`listsResolve(playerGames(), listById("${id}").songs)`)).map(x => x.title), ["A2", "Zone", "B2", "C"]);
  assert.equal(await app.run("songLS.flush()"), true);

  // a launch finishing a move a crash cut short moves the lists too
  const two = await createApp({edition: "player", storage: {...drafts("albums/nes/old", [["a", "A", "s.nsf#1"]], "s.zip"), ...drafts("albums/nes/new", [["a", "A2", "s.nsf#1"]], "s.zip")}});
  two.run(`listsFavSet("${OLD[0]}", true)`);
  const raw = two.run(`songLS.getItem("ff1roll-draft-${OLD[0]}")`);
  const rec = {at: Date.now(), zip: "s.zip|2|b", dir: "albums/nes/old/", prev: {}, songs: [[OLD[0], raw]], moved: {[OLD[0]]: NEW[0]}, done: 0};
  two.run(`songLS.setItem("nr-imp-trash-2026-12-21-x1", ${JSON.stringify(JSON.stringify(rec))})`); // written, then the app died before the move
  two.run("impTrashPurge()");
  assert.deepEqual(j(two.run("listsFavPaths()")), [NEW[0]], "the launch moved the favorite");
  two.run("impTrashPurge()");
  assert.deepEqual(j(two.run("listsFavPaths()")), [NEW[0]], "and a second run changes nothing");
});

// a node of the open sheet by id, or every node with a class (the harness's querySelectorAll answers [])
const FIND = `globalThis.__byId = id => { let hit = null; const w = el => { if (hit || !el) return; if (el.id === id) { hit = el; return; } for (const c of el.children || []) w(c); }; w(document.getElementById("playerbody")); w(document.getElementById("playermenubody")); return hit; };
  globalThis.__byCls = (cls, root) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root || document.getElementById("playerbody")); return out; };`;
const runPaths = app => j(app.run("S.albumRun ? S.albumRun.list.map(s => s[1]) : null"));
const playing = app => app.run("S.albumRun.list[S.albumRun.idx][1]");

test("lists: a playlist across games is the queue: Next, Previous, Shuffle and Repeat stay in it, from nr-remote-command and the car's hooks too", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  const id = app.run(`const id = listCreate("Trip"); for (const p of ${JSON.stringify([A, C, D, B])}) listAdd(id, p); id`);
  app.run(`playerPlayList("${id}", 0)`);
  await settle();
  assert.deepEqual(runPaths(app), [A, C, D, B], "three games, in the playlist's order");
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "list", id});
  assert.equal(app.store.get("nr-player-qsrc"), JSON.stringify({kind: "list", id}), "kept for a relaunch");
  app.run("playerBar()");
  assert.deepEqual([app.el("playerpos").textContent, app.el("playerposlist").textContent], ["1 of 4", "in Trip"], "the count never shrinks; the list name is its own span");
  app.run("playerNext()"); await settle();
  assert.equal(app.run("S.currentPath"), C, "Next: the playlist's next song, another game's");
  app.winDispatch({type: "nr-remote-command", name: "next"}); await settle();
  assert.equal(app.run("S.currentPath"), D, "the lock screen's next");
  app.winDispatch({type: "nr-remote-command", name: "prev"}); await settle();
  assert.equal(app.run("S.currentPath"), C, "the lock screen's previous");
  app.run('S.player.repeat = "all"; S.albumRun.idx = 3; albumAdvanceImpl()'); await settle();
  assert.equal(app.run("S.currentPath"), A, "Repeat all wraps inside the playlist");
  app.run('S.player.repeat = "one"; albumAdvanceImpl()'); await settle();
  assert.equal(app.run("S.currentPath"), A, "Repeat one");
  app.run('S.player.repeat = "off"; S.albumRun.idx = 3; albumAdvanceImpl()'); await settle();
  assert.equal(app.run("S.albumRun"), null, "Repeat off stops after its last song");
  app.run('S.player.repeat = "all"');
  // Up next says where it came from
  app.run(`playerPlayList("${id}", 1)`); await settle();
  app.run('S.player.tab = "queue"; playerSheetRender()');
  assert.match(app.run('__byId("playerqwhy").textContent'), /^Playing from Trip\./);
  app.run("playerSetShuffle(true)");
  assert.equal(playing(app), C, "Shuffle keeps the song playing");
  assert.deepEqual(runPaths(app).slice().sort(), [A, B, C, D].sort(), "Shuffle stays inside the playlist");
  app.run("playerSetShuffle(false)");
  assert.deepEqual(runPaths(app), [A, C, D, B]);
  // the car: Favorites and the playlists, and a play by "list:<id>"
  app.run(`listsFavSet("${D}", true)`);
  assert.deepEqual(j(JSON.parse(app.run("window.nrCarPlayLists()"))), [{id: "fav", title: "Favorites", songs: ["Zone"]}, {id: "list:" + id, title: "Trip", songs: ["Title", "Cave", "Zone", "Town"]}]);
  assert.equal(app.run(`window.nrCarPlayPlay("list:${id}", 2)`), true); await settle();
  assert.equal(app.run("S.currentPath"), D);
  assert.deepEqual(runPaths(app), [A, C, D, B]);
  assert.equal(app.run(`window.nrCarPlayPlay("fav", 0)`), true); await settle();
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "fav"});
  assert.equal(app.run(`window.nrCarPlayPlay("list:nope", 0)`), false);
  assert.equal(app.run(`window.nrCarPlayPlay("pub:Cave Run", 1)`), true, "a game's id still plays the game"); await settle();
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "game"});
  // Next with no run (a relaunch): the playlist it came from, while it holds the song
  app.run(`playerPlayList("${id}", 2)`); await settle();
  app.run("S.albumRun = null; S.loadCalls = []; playerNext()"); await settle();
  assert.deepEqual(runPaths(app), [A, C, D, B], "rebuilt from the playlist");
  assert.equal(app.run("S.currentPath"), B);
  app.run(`S.albumRun = null; S.currentPath = "${E}"; playerNext()`); await settle();
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "game"}, "a song the list does not hold: its game");
  assert.deepEqual(runPaths(app).sort(), [C, E].sort(), "its game");
});

test("lists: a lock-screen Next or Previous right after a relaunch, before the lists are read, stays in the playlist (retro-player#14 AC4)", async () => {
  const idb = makeFakeIdb();
  const first = await createApp({edition: "player", idb});
  first.run(CAT); quiet(first);
  const id = first.run(`const id = listCreate("Trip"); for (const p of ${JSON.stringify([A, C, D, B])}) listAdd(id, p); id`);
  first.run(`playerPlayList("${id}", 1)`); await settle();
  assert.equal(await first.run("songLS.flush()"), true);
  for (const [cmd, want] of [["next", D], ["prev", A]]) {
    // relaunch: the song it was on (Cave, whose game is Cave Run) and the stored source, the store still opening
    const app = await createApp({edition: "player", idb, awaitStore: false, storage: Object.fromEntries(first.store)});
    app.run(CAT); quiet(app);
    app.run(`S.albumRun = null; S.currentPath = "${C}"`);
    assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "list", id}, "the stored source");
    app.winDispatch({type: "nr-remote-command", name: cmd});
    await app.run("kvOpen()"); await settle(20);
    assert.deepEqual(runPaths(app), [A, C, D, B], cmd + ": the run is the playlist, never Cave Run");
    assert.equal(app.run("S.currentPath"), want, cmd + ": the playlist's " + (cmd === "next" ? "next" : "previous") + " song");
    assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "list", id});
    app.run("playerSetShuffle(true)");
    assert.deepEqual(runPaths(app).slice().sort(), [A, B, C, D].sort(), cmd + ": Shuffle stays inside the playlist");
    app.run("playerSetShuffle(false)");
  }
});

test("lists: a one-game playlist is not turned into the whole game by a resync; an edit while it plays follows without a restart", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app);
  const id = app.run(`const id = listCreate("Sky"); listAdd(id, "${B}"); id`);
  app.run(`playerPlayList("${id}", 0)`); await settle();
  app.run("playerQueueResync()"); // an effects move or a mode change
  assert.deepEqual(runPaths(app), [B], "still the playlist, not Sky Quest");
  app.run("S.loadCalls = []");
  assert.equal(app.run(`playerListAdd("${id}", "${A}")`), "added");
  assert.deepEqual(runPaths(app), [B, A], "an add joins Up next");
  assert.equal(app.run("S.infoFull"), "Added Title to Sky");
  assert.equal(app.run(`playerListAdd("${id}", "${A}")`), "already");
  assert.equal(app.run("S.infoFull"), "Title is already in Sky");
  app.run(`playerListAdd("${id}", "${D}")`);
  assert.equal(app.run(`playerListReorder("${id}", 2, 0)`), true);
  assert.deepEqual(runPaths(app), [D, B, A], "a reorder: Up next in the new order");
  assert.equal(playing(app), B, "the same song still playing");
  assert.equal(app.run(`playerListRemove("${id}", "${B}")`), true, "the playing song taken out");
  assert.match(app.run("S.infoFull"), /^Removed Town from Sky\. It is still in your Library\.$/);
  assert.equal(playing(app), B, "it plays on");
  assert.deepEqual(j(app.run("S.loadCalls")), [], "nothing restarted");
  assert.deepEqual(j(app.run("S.player.queueOrig")).map(s => s[1]), [D, A]);
  app.run("playerSetShuffle(true)");
  assert.equal(playing(app), B, "Shuffle on: NOW PLAYING stays that song");
  app.run("playerSetShuffle(false)");
  assert.equal(playing(app), B, "Shuffle off: still that song");
  assert.deepEqual(runPaths(app), [B, D, A], "first, where Shuffle on had put it");
  app.run('S.player.repeat = "all"; albumAdvanceImpl()'); await settle();
  assert.equal(app.run("S.currentPath"), D);
  assert.equal(app.run("listQueuePrune()"), true, "the tick takes the removed song out once it stopped");
  assert.deepEqual(runPaths(app), [D, A]);
  app.run("albumAdvanceImpl()"); await settle();
  app.run("albumAdvanceImpl()"); await settle();
  assert.ok(!j(app.run("S.loadCalls")).includes(B), "a whole lap of Repeat all never plays it again");
  // the dock heart off while Favorites plays: the same rule
  app.run(`listsFavSet("${A}", true); listsFavSet("${C}", true)`);
  app.run(`playerPlayList("fav", 0)`); await settle();
  assert.equal(app.run("S.currentPath"), C, "newest first");
  app.run(`playerFavSet("${C}", false); playerSetShuffle(true)`);
  assert.equal(playing(app), C);
  app.run("playerSetShuffle(false)");
  // deleting the playing playlist leaves the queue as it stands, and nothing rebuilds it
  app.run(`playerPlayList("${id}", 0)`); await settle();
  assert.equal(app.run(`playerListDelete("${id}")`), true);
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "one"});
  assert.deepEqual(runPaths(app), [D, A]);
  app.run("playerQueueResync()");
  assert.deepEqual(runPaths(app), [D, A], "a leftover is not turned into a game");
  assert.equal(app.run("playerGames().length"), 3, "no song left the Library");
});

const EVIL = `Mix <img src=x onerror="alert(1)">`;
test("lists: a playlist name is text, never markup", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); app.run(FIND);
  // a sheet line built from a name: set as text, the whole name read back, tag and all
  app.run(`playerMenuShow([], [{text: ${JSON.stringify(EVIL)}, meta: "3 songs", checked: true, run: () => {}}], "Add to playlist")`);
  const item = `__byCls("psmenuitem", document.getElementById("playermenubody"))[0]`;
  assert.equal(app.run(`__byCls("psmilbl", ${item})[0].textContent`), EVIL);
  assert.equal(app.run(`__byCls("psmimeta", ${item})[0].textContent`), "3 songs");
  assert.equal(app.run(`${item}.getAttribute("aria-label")`), EVIL + ", 3 songs");
  assert.ok(!/<img/.test(app.run(`${item}.innerHTML`)), "no markup from the name");
  // a real playlist with that name: the Add sheet, the tab, its page, its "…" sheet, Up next
  const id = app.run(`const id = listCreate(${JSON.stringify(EVIL)}); listAdd(id, "${A}"); id`);
  app.run(`playerAddToListOpen(playerGames().find(g => g.title === "Sky Quest"), "${B}", null)`);
  assert.equal(app.run(`__byCls("psmilbl", ${item})[0].textContent`), EVIL, "the Add sheet");
  app.run(`playerSheetOpen("playlists")`);
  assert.equal(app.run(`__byCls("psrowtitle", __byCls("psplrow")[1])[0].textContent`), EVIL, "the tab");
  app.run(`playerListMenu(listById("${id}"), null)`);
  assert.equal(app.run(`__byCls("psmenutitle", document.getElementById("playermenuhead"))[0].textContent`), EVIL, "its … sheet's head");
  app.run(`playerPlaylistsOpen("${id}")`);
  assert.equal(app.run(`__byId("playerlistname").textContent`), EVIL, "its page");
  quiet(app);
  app.run(`playerPlayList("${id}", 0); playerSheetOpen("queue")`); await settle();
  assert.equal(app.run('__byId("playerqwhy").textContent'), "Playing from " + EVIL + ". These play after this song; tap one to jump to it.");
});

test("lists: a heart adds and removes a favorite on a song row, the dock and Up next; Library › Favorites plays and shuffles them", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  // the game page: a heart and a "…" beside every song, a bundled game's too
  app.run(`S.player.libGame = "pub:Sky Quest"; playerSheetOpen("library")`);
  const hearts = () => j(app.run(`__byCls("psheart").map(b => [b.getAttribute("aria-pressed"), b.getAttribute("aria-label")])`));
  assert.deepEqual(hearts(), [["false", "Add Title to favorites"], ["false", "Add Town to favorites"]]);
  assert.deepEqual(j(app.run(`__byCls("pssongmore").map(b => b.getAttribute("aria-label"))`)), ["More for Title", "More for Town"]);
  app.run(`__byCls("psheart")[0].click()`);
  assert.equal(app.run(`listIsFav("${A}")`), true);
  assert.deepEqual(hearts()[0], ["true", "Remove Title from favorites"], "updated in place");
  assert.notEqual(app.run("S.infoFull"), "added to Favorites", "no status line from a heart: the filled heart is the answer");
  // the dock: the playing song's heart; no song open = shown, disabled
  app.run(`S.currentPath = ""; playerBar()`);
  assert.equal(app.el("playerfav").disabled, true);
  app.run(`S.currentPath = "${A}"; playerBar()`);
  assert.equal(app.el("playerfav").disabled, false);
  assert.equal(app.el("playerfav").getAttribute("aria-pressed"), "true");
  assert.equal(app.el("playerfav").getAttribute("aria-label"), "Remove Title from favorites");
  app.el("playerfav").click();
  assert.equal(app.run(`listIsFav("${A}")`), false, "the dock's heart takes it off");
  assert.deepEqual(hearts()[0], ["false", "Add Title to favorites"], "and the row's heart on screen follows, no redraw");
  app.el("playerfav").click();
  // Up next: the playing song's row has its heart
  app.run(`playerQueueStart(playerGames().find(g => g.title === "Sky Quest").songs, 0)`); await settle();
  app.run(`playerSheetOpen("queue")`);
  assert.equal(app.run(`__byCls("psqnowrow").length`), 1);
  assert.equal(app.run(`__byCls("psheart", __byCls("psqnowrow")[0])[0].getAttribute("aria-pressed")`), "true");
  app.run(`__byCls("psheart", __byCls("psqnowrow")[0])[0].click()`);
  assert.equal(app.el("playerfav").getAttribute("aria-pressed"), "false", "Up next's heart: the dock follows");
  // press and hold / "…" on a bundled song: the favorite line
  app.run(`playerTrackMenu(playerGames().find(g => g.title === "Sky Quest"), "${B}", null)`);
  assert.equal(app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0].textContent`), "Add to favorites");
  app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0].click()`);
  assert.equal(app.run(`listIsFav("${B}")`), true);
  // Library › Favorites: the button beside Most played opens the page; newest first
  app.run(`listsFavSet("${D}", true); S.player.libGame = null; playerSheetOpen("library")`);
  assert.equal(app.run(`__byId("playerfavs").textContent`), "Favorites");
  app.run(`__byId("playerfavs").click()`);
  assert.equal(app.run("S.player.libGame"), "fav");
  assert.equal(app.store.get("nr-player-libgame"), "fav", "reopens after a relaunch");
  assert.equal(app.run(`__byId("playerlistname").textContent`), "Favorites");
  assert.equal(app.run(`__byId("playerlistmeta").textContent`), "2 songs · kept on this device");
  assert.deepEqual(j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`)), ["Zone", "Town"], "newest first");
  assert.deepEqual(j(app.run(`__byCls("pssongsub").map(t => t.textContent)`)), ["Blue Blur", "Sky Quest"], "the game under each");
  app.run(`__byId("playerlistplay").click()`); await settle();
  assert.deepEqual(runPaths(app), [D, B], "Play: Favorites in their order");
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "fav"});
  app.run(`playerSheetOpen("queue")`);
  assert.match(app.run('__byId("playerqwhy").textContent'), /^Playing from Favorites\./);
  app.run(`playerSheetOpen("library")`);
  app.run(`__byCls("pssong")[1].click()`); await settle();
  assert.equal(app.run("S.currentPath"), B, "a row plays from that song");
  app.run(`__byId("playerlistshuffle").click()`); await settle();
  assert.equal(app.run("S.player.shuffle"), true, "Shuffle");
  assert.deepEqual(runPaths(app).slice().sort(), [B, D].sort());
  app.run("playerSetShuffle(false)");
  // the heart tapped off on this page: the song leaves the page and stays on its game's
  app.run(`playerSheetOpen("library")`);
  app.run(`__byCls("psheart")[0].click()`);
  assert.deepEqual(j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`)), ["Town"]);
  assert.equal(app.run(`playerGames().find(g => g.title === "Blue Blur").songs.length`), 1);
  app.run(`listsFavSet("${B}", false); playerSheetRender()`);
  assert.equal(app.run(`__byCls("pslistnote").map(h => h.textContent).pop()`), "No favorites yet. Tap the heart on a song.");
  app.run(`__byId("playerback").click()`);
  assert.equal(app.run("S.player.libGame"), null, "‹ Library");
});

test("lists: press and hold or … › Add to playlist picks one or makes a new one; the Playlists tab lists them with their song counts", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  const menuItems = () => j(app.run(`__byCls("psmenuitem", document.getElementById("playermenubody")).map(b => [(__byCls("psmilbl", b)[0] || b).textContent, b.getAttribute("aria-checked")])`));
  const tapItem = i => app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[${i}].click()`);
  const tabRows = () => j(app.run(`__byCls("psplrow").map(r => __byCls("psrowtitle", r)[0].textContent + " · " + __byCls("psrowmeta", r)[0].textContent)`));
  app.run(`playerSheetOpen("playlists")`);
  assert.equal(app.el("ptab-playlists").getAttribute("aria-selected"), "true");
  assert.deepEqual(tabRows(), ["Favorites · 0 songs"]);
  assert.match(app.run(`__byCls("pslistnote").map(h => h.textContent).join("|")`), /No playlists yet\. Press and hold a song, or tap its …, then Add to playlist\./);
  // New playlist: empty = Create shown but disabled, the reason under the field
  app.run(`__byId("playerplnew").click()`);
  assert.equal(app.run(`__byId("playerplnamego").textContent`), "Create");
  assert.equal(app.run(`__byId("playerplnamego").disabled`), true);
  assert.match(app.run(`__byId("playerplnamehint").textContent`), /Type a name/);
  app.run(`__byId("playerplname").value = "Road trip"; __byId("playerplname").dispatchEvent({type: "input"})`);
  assert.equal(app.run(`__byId("playerplnamego").disabled`), false);
  app.run(`__byId("playerplnamego").click()`);
  assert.equal(app.run("S.infoFull"), "Made Road trip");
  assert.deepEqual(tabRows(), ["Favorites · 0 songs", "Road trip · 0 songs"]);
  // a song's … › Add to playlist…: a tick per playlist, then New playlist…
  const g = `playerGames().find(g => g.title === "Sky Quest")`;
  app.run(`playerTrackMenu(${g}, "${A}", null)`);
  assert.deepEqual(menuItems().map(x => x[0]), ["Add to favorites", "Add to playlist…", "Open in Night Roll"], "a bundled song: Favorites, playlists and Night Roll");
  tapItem(1);
  assert.deepEqual(menuItems(), [["Road trip", "false"], ["New playlist…", null]]);
  assert.equal(app.run(`__byCls("psmimeta", document.getElementById("playermenubody"))[0].textContent`), "0 songs");
  tapItem(0);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false, "the sheet closes");
  assert.equal(app.run("S.infoFull"), "Added Title to Road trip");
  app.run(`playerAddToListOpen(${g}, "${A}", null)`);
  assert.deepEqual(menuItems()[0], ["Road trip", "true"], "ticked: the song is in it");
  assert.deepEqual([app.run(`__byCls("psmenutitle", document.getElementById("playermenuhead"))[0].textContent`), app.run(`__byCls("psmenumeta", document.getElementById("playermenuhead"))[0].textContent`)], ["Add to playlist", "Title · Sky Quest"], "headed Add to playlist, the song under it");
  assert.equal(app.run(`__byCls("psmimeta", document.getElementById("playermenubody"))[0].textContent`), "In this playlist · tap to remove", "a ticked line says what a tap does");
  assert.equal(app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0].getAttribute("role")`), "menuitemcheckbox");
  // New playlist… from a song: Create and add; a taken name (any case) is refused
  tapItem(1);
  assert.equal(app.run(`__byId("playerplnamego").textContent`), "Create and add");
  app.run(`__byId("playerplname").value = "ROAD TRIP"; __byId("playerplname").dispatchEvent({type: "input"})`);
  assert.equal(app.run(`__byId("playerplnamego").disabled`), true);
  assert.match(app.run(`__byId("playerplnamehint").textContent`), /already have a playlist called that/);
  app.run(`__byId("playerplname").value = "Night drive"; __byId("playerplname").dispatchEvent({type: "input"}); __byId("playerplname").dispatchEvent({type: "keydown", key: "Enter"})`); // Return = Create and add
  assert.equal(app.run("S.infoFull"), "Added Title to Night drive");
  app.run(`playerTrackMenu(playerGames().find(g => g.title === "Cave Run"), "${C}", null)`); tapItem(1); tapItem(0); // Cave → Night drive (A–Z: the first line)
  app.run(`playerSheetOpen("playlists")`);
  assert.deepEqual(tabRows(), ["Favorites · 0 songs", "Night drive · 2 songs", "Road trip · 1 song"], "Favorites first, then A–Z with counts");
  // a ticked line taken out again
  app.run(`playerAddToListOpen(${g}, "${A}", null)`); tapItem(1);
  assert.equal(app.run("S.infoFull"), "Removed Title from Road trip. It is still in your Library.");
  assert.deepEqual(tabRows()[2], "Road trip · 0 songs");
  // a playlist's page opens from its row and reopens after a relaunch
  app.run(`__byCls("psrowmain", __byCls("psplrow")[1])[0].click()`);
  const night = app.run(`listsSorted()[0].id`);
  assert.equal(app.run("S.player.plOpen"), night);
  assert.equal(app.store.get("nr-player-plopen"), night);
  assert.equal(app.run(`__byId("playerlistname").textContent`), "Night drive");
  assert.equal(app.run(`__byId("playerlistmeta").textContent`), "2 songs · 2 games");
  app.run(`__byId("playerback").click()`);
  assert.equal(app.run("S.player.plOpen"), null, "‹ Playlists");
  // the playlist's … on the tab: Play, Shuffle, Rename…
  app.run(`__byCls("psmore", __byCls("psplrow")[1])[0].click()`);
  assert.deepEqual(menuItems().slice(0, 3).map(x => x[0]), ["Play", "Shuffle", "Rename…"]);
  tapItem(0); await settle();
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "list", id: night});
});

test("lists: rename, reorder (drop index, the arrows, the keyboard), remove a song; delete asks first in an in-app sheet and no song leaves the Library", async () => {
  const app = await createApp({edition: "player"});
  await booted(app);
  app.run(CAT); quiet(app); app.run(FIND);
  app.run("document.querySelector = () => null"); // no other sheet is open (the harness has none, on purpose); the player's own key handler asks
  const X = "albums/nes/not-here/x.mid";
  const id = app.run(`const id = listCreate("Mix"); for (const p of ${JSON.stringify([A, C, D, B, X])}) listAdd(id, p); id`);
  const menuTexts = () => j(app.run(`__byCls("psmenuitem", document.getElementById("playermenubody")).map(b => b.textContent)`));
  const tapItem = i => app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[${i}].click()`);
  const titles = () => j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`));
  app.run(`playerPlaylistsOpen("${id}")`);
  assert.equal(app.run(`__byId("playerlistmeta").textContent`), "4 songs · 3 games");
  assert.equal(app.run(`__byId("playerlisthidden").textContent`), "1 song is not on this device. It returns when its game is imported again.");
  assert.deepEqual(titles(), ["Title", "Cave", "Zone", "Town"]);
  // its "…": Rename…, Delete playlist… (Play and Shuffle are buttons on the page)
  app.run(`__byId("playerlistmore").click()`);
  assert.deepEqual(menuTexts(), ["Rename…", "Delete playlist…"]);
  assert.ok(!j(app.run(`__byCls("psmenuitem", document.getElementById("playermenubody")).map(b => b.className)`)).some(c => /danger/.test(c)), "red never at rest");
  tapItem(0);
  assert.equal(app.run(`__byId("playerplnamego").textContent`), "Save");
  assert.equal(app.run(`__byId("playerplname").value`), "Mix");
  assert.equal(app.run(`__byId("playerplnamego").disabled`), false, "its own name is no clash");
  app.run(`__byId("playerplname").value = "Long drive"; __byId("playerplname").dispatchEvent({type: "input"}); __byId("playerplnamego").click()`);
  assert.equal(app.run(`__byId("playerlistname").textContent`), "Long drive");
  assert.equal(app.run("S.infoFull"), "Renamed to Long drive");
  // Edit: Edit becomes Done; per row a grip, Move up / Move down (disabled at the ends), Remove
  app.run(`__byId("playerlistedit").click()`);
  assert.equal(app.run(`__byId("playerlistedit").textContent`), "Done");
  assert.equal(app.run(`__byCls("pseditrow").length`), 4);
  assert.deepEqual([app.run(`__byId("plup-0").disabled`), app.run(`__byId("pldown-0").disabled`), app.run(`__byId("plup-3").disabled`), app.run(`__byId("pldown-3").disabled`)], [true, false, false, true]);
  assert.equal(app.run(`__byId("plrm-1").getAttribute("aria-label")`), "Remove Cave from this playlist");
  app.run(`__byId("pldown-0").click()`); // Move down
  assert.deepEqual(titles(), ["Cave", "Title", "Zone", "Town"]);
  assert.equal(app.run(`__byId("playerlistlive").textContent`), "Title moved to 2 of 4", "said in the live line");
  assert.deepEqual(j(app.run(`listById("${id}").songs`)), [C, A, D, B, X], "the hidden entry keeps its place");
  app.run(`__byId("plgrip-3").dispatchEvent({type: "keydown", key: "ArrowUp"})`); // the keyboard: Town up one
  assert.deepEqual(titles(), ["Cave", "Title", "Town", "Zone"]);
  assert.equal(app.run(`__byId("playerlistlive").textContent`), "Town moved to 3 of 4");
  // a drag on the grip: rows 50 tall; Cave held at its middle (25) and let go at 130 = past the next two middles
  const lay = `__byCls("pseditrow").forEach((r, k) => { r.getBoundingClientRect = () => ({top: k * 50, height: 50, left: 0, width: 300}); })`;
  app.run(lay);
  app.run(`const g = __byId("plgrip-0"); g.dispatchEvent({type: "pointerdown", pointerId: 1, clientY: 25, button: 0}); g.dispatchEvent({type: "pointermove", pointerId: 1, clientY: 130}); g.dispatchEvent({type: "pointerup", pointerId: 1, clientY: 130})`);
  assert.deepEqual(titles(), ["Title", "Town", "Cave", "Zone"], "dropped third");
  app.run(lay);
  app.run(`const g = __byId("plgrip-0"); g.dispatchEvent({type: "pointerdown", pointerId: 2, clientY: 25, button: 0}); g.dispatchEvent({type: "pointermove", pointerId: 2, clientY: 180})`);
  app.docDispatch({type: "keydown", key: "Escape"});
  app.run(`__byId("plgrip-0").dispatchEvent({type: "pointerup", pointerId: 2, clientY: 180})`);
  assert.deepEqual(titles(), ["Title", "Town", "Cave", "Zone"], "Escape puts it back");
  // an iPad's page: Escape goes one step back (‹ Playlists), but never while a row is held: it puts the row back and the page stays
  app.run(lay);
  app.run(`S.player.sheetMode = "page"; S.__backs = 0; document.getElementById("playerback").click = () => S.__backs++; const g = __byId("plgrip-0"); g.dispatchEvent({type: "pointerdown", pointerId: 4, clientY: 25, button: 0}); g.dispatchEvent({type: "pointermove", pointerId: 4, clientY: 180})`);
  app.docDispatch({type: "keydown", key: "Escape"});
  assert.equal(app.run("S.__backs"), 0, "the page stays");
  app.run(`__byId("plgrip-0").dispatchEvent({type: "pointerup", pointerId: 4, clientY: 180})`);
  assert.deepEqual(titles(), ["Title", "Town", "Cave", "Zone"], "and the row is back");
  app.docDispatch({type: "keydown", key: "Escape"});
  assert.equal(app.run("S.__backs"), 1, "with nothing held, Escape goes back");
  app.run(`S.player.sheetMode = ""`);
  app.run(lay);
  app.run(`const g = __byId("plgrip-1"); g.dispatchEvent({type: "pointerdown", pointerId: 3, clientY: 75, button: 0}); g.dispatchEvent({type: "pointermove", pointerId: 3, clientY: 180}); g.dispatchEvent({type: "pointercancel", pointerId: 3})`);
  assert.deepEqual(titles(), ["Title", "Town", "Cave", "Zone"], "a cancelled touch puts it back");
  // Remove: out of the playlist at once, still in the Library
  app.run(`__byId("plrm-0").click()`);
  assert.deepEqual(titles(), ["Town", "Cave", "Zone"]);
  assert.equal(app.run(`__byId("playerlistlive").textContent`), "Removed Title from Long drive. It is still in your Library.", "one message, in Edit mode's own line");
  assert.doesNotMatch(app.run("S.infoFull"), /^Removed/, "not twice");
  assert.equal(app.run(`playerGames().find(g => g.title === "Sky Quest").songs.length`), 2, "the song is still in its game");
  app.run(`__byId("playerlistedit").click()`);
  assert.equal(app.run(`__byId("playerlistedit").textContent`), "Edit", "Done ends Edit mode");
  // Delete: asked first in the app's own sheet; Keep keeps it
  app.run(`__byId("playerlistmore").click()`); tapItem(1);
  assert.equal(app.el("cfTitle").textContent, "Delete Long drive?");
  assert.equal(app.el("cfBody").textContent, "Its 3 songs stay in your Library; only the playlist is deleted from this device.");
  assert.equal(app.el("cfOk").textContent, "Delete playlist");
  app.el("cfCancel").onclick(); await settle();
  assert.ok(app.run(`listById("${id}")`), "Keep: still there");
  app.run(`__byId("playerlistmore").click()`); tapItem(1);
  app.el("cfOk").onclick(); await settle();
  assert.equal(app.run(`listById("${id}")`), null);
  assert.equal(app.run("S.player.plOpen"), null, "back on the tab");
  assert.match(app.run("S.infoFull"), /^Deleted Long drive\. Its songs stay in your Library\.$/);
  assert.equal(app.run(`__byCls("psplrow").length`), 1, "only Favorites left");
  assert.deepEqual(j(app.run("playerGames()")).map(g => g.songs.length), [1, 2, 2], "no song left the Library");
});

test("lists: the Ask action playlist {op, name} — favorite, add, new, play, shuffle, list, show; names whole and case-blind; refusals say why", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  const act = async d => j(await app.run(`askAct({do: [${JSON.stringify(d)}]}).then(r => r && r.final !== undefined ? r.final : r)`));
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "favorite"}]})`), /no song is playing/);
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "dance"}]})`), /op must be/);
  assert.equal(await act({action: "playlist", op: "new", name: "Road trip"}), "made Road trip (empty)");
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "new", name: "road TRIP"}]})`), /already have a playlist called that/);
  app.run(`playerQueueStart(playerGames().find(g => g.title === "Sky Quest").songs, 1)`);
  assert.equal(app.run("S.currentPath"), B);
  assert.equal(await act({action: "playlist", op: "favorite"}), "added to Favorites");
  assert.equal(app.run(`listIsFav(${JSON.stringify(B)})`), true);
  assert.equal(await act({action: "playlist", op: "add", name: "road trip"}), "added to Road trip");
  assert.equal(await act({action: "playlist", op: "add", name: "Road trip"}), "already in Road trip");
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "add", name: "Gym"}]})`), /no playlist is called "Gym"; there are: Favorites, Road trip/);
  assert.equal(await act({action: "playlist", op: "list"}), "Favorites · 1\nRoad trip · 1");
  assert.equal(await act({action: "playlist", op: "play", name: "Road trip"}), "playing Road trip");
  assert.equal(app.run("S.player.queueSrc.kind"), "list");
  assert.equal(await act({action: "playlist", op: "unfavorite"}), "removed from Favorites");
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "play"}]})`), /no favorites to play/);
  assert.equal(await act({action: "playlist", op: "show", name: "Road trip"}), "showing Road trip");
  assert.equal(app.run(`__byId("playerlistname").textContent`), "Road trip");
  assert.equal(await act({action: "playlist", op: "show"}), "showing Playlists");
  assert.equal(app.run("S.player.plOpen"), null);
});

test("lists (review 1): a row plays the song it shows — the open page and Up next are drawn again after a heart or Ask, and a row drawn before the change still finds its song by path", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  app.run(`listsFavSet("${A}", true); listsFavSet("${C}", true)`); // Favorites = [Cave, Title]
  app.run(`playerQueueStart(playerGames().find(g => g.title === "Blue Blur").songs, 0)`); await settle();
  assert.equal(app.run("S.currentPath"), D, "Zone plays from its game");
  app.run(`playerFavOpen()`);
  assert.deepEqual(j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`)), ["Cave", "Title"]);
  app.run(`globalThis.__oldCave = __byCls("pssong")[0]`);
  app.el("playerfav").click(); // the dock's heart: Zone joins, newest first
  assert.deepEqual(j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`)), ["Zone", "Cave", "Title"], "the page is drawn again");
  app.run(`__oldCave.click()`); await settle();
  assert.equal(app.run("S.currentPath"), C, "a row drawn before the heart still plays Cave, not Zone");
  // Ask changes draw the open page too
  app.run(`playerFavOpen()`);
  await app.run(`askAct({do: [{action: "playlist", op: "unfavorite"}]})`);
  assert.deepEqual(j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`)), ["Zone", "Title"], "Ask unfavorite: Cave leaves the open page");
  // Up next: Favorites in order, Title playing; its heart off and back on moves it first (resync), the open Up next follows
  app.run(`listsFavSet("${D}", false)`); // Favorites = [Title]
  app.run(`listsFavSet("${C}", true)`); // [Cave, Title]
  app.run(`playerPlayList("fav", 1)`); await settle();
  assert.equal(app.run("S.currentPath"), A);
  assert.deepEqual(runPaths(app), [C, A]);
  app.run(`playerSheetOpen("queue")`);
  app.run(`globalThis.__oldNext = __byCls("fitem").find(b => /Cave/.test(b.textContent))`);
  assert.ok(app.run("!!__oldNext"), "Cave is in Up next (repeat all wraps to it, or it is listed)");
  app.run(`playerFavTap("${A}", "Title")`); // off: Title plays on
  app.run(`playerFavTap("${A}", "Title")`); // on again: newest first → [Title, Cave]
  assert.deepEqual(runPaths(app), [A, C], "the run follows the list");
  assert.deepEqual(j(app.run(`__byCls("fitem").map(b => b.textContent)`)).filter(t => /^\d+\. /.test(t)), ["1. Cave"], "Up next is drawn again");
  app.run(`__oldNext.click()`); await settle();
  assert.equal(app.run("S.currentPath"), C, "the row drawn before still plays Cave, not Title");
});

test("lists (review 2, AC4): Next before the lists load waits for them and plays the stored playlist, never the game", async () => {
  const idb = makeFakeIdb();
  const first = await createApp({edition: "player", idb});
  first.run(CAT); quiet(first);
  const id = first.run(`const id = listCreate("Mix"); listAdd(id, "${C}"); listAdd(id, "${A}"); id`);
  first.run(`playerPlayList("${id}", 1)`); await settle();
  assert.equal(first.store.get("nr-player-qsrc"), JSON.stringify({kind: "list", id}));
  assert.equal(await first.run("songLS.flush()"), true);
  const app = await createApp({edition: "player", idb, awaitStore: false, storage: Object.fromEntries(first.store)});
  app.run(CAT); quiet(app);
  assert.equal(app.run("listsLoaded()"), false, "the store is still opening");
  app.run(`S.albumRun = null; S.currentPath = "${A}"; playerNext()`);
  assert.equal(app.run("S.albumRun"), null, "no run built from the game while the lists are unread");
  await settle();
  assert.deepEqual(runPaths(app), [C, A], "once they are read: the playlist");
  assert.deepEqual(j(app.run("S.player.queueSrc")), {kind: "list", id});
  assert.equal(app.store.get("nr-player-qsrc"), JSON.stringify({kind: "list", id}), "the stored source is not overwritten");
  await app.run("kvOpen()"); await settle();
  assert.ok(app.run("listsLoaded()"));
  app.run(`S.albumRun = null; S.currentPath = "${A}"; S.player.queueSrc = JSON.parse(localStorage.getItem("nr-player-qsrc")); playerNext()`); await settle();
  assert.deepEqual(runPaths(app), [C, A], "once loaded, the playlist again");
});

test("lists (review 3): a playlist cannot be called Favorites; Ask list counts only the songs on this device", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  assert.match(app.run(`listNameCheck("favorites")`), /Favorites is already a list here/);
  assert.match(app.run(`listNameCheck(" FAVORITES ")`), /pick another name/);
  assert.equal(app.run(`listCreate("Favorites")`), null);
  await assert.rejects(app.run(`askAct({do: [{action: "playlist", op: "new", name: "Favorites"}]})`), /Favorites is already a list here/);
  app.run(`playerSheetOpen("playlists"); __byId("playerplnew").click()`);
  app.run(`__byId("playerplname").value = "Favorites"; __byId("playerplname").dispatchEvent({type: "input"})`);
  assert.equal(app.run(`__byId("playerplnamego").disabled`), true);
  assert.match(app.run(`__byId("playerplnamehint").textContent`), /Favorites is already a list here/, "the hint line says why");
  const id = app.run(`const id = listCreate("Mix"); listAdd(id, "${A}"); listAdd(id, "albums/nes/gone/x.mid"); id`);
  app.run(`listsFavSet("albums/nes/gone/y.mid", true); listsFavSet("${C}", true)`);
  const r = await app.run(`askAct({do: [{action: "playlist", op: "list"}]}).then(r => r.final)`);
  assert.equal(r, "Favorites · 1\nMix · 1", "hidden entries are not counted");
});

test("lists (UI review 1): the now-playing line recounts after every edit and names the list only while it holds the song; Up next never claims a game over a deleted list's songs; the hold's lift picks nothing; the name field takes focus", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  const id = app.run(`const id = listCreate("Road trip"); for (const p of ${JSON.stringify([A, C, D, B])}) listAdd(id, p); id`);
  app.run(`playerPlayList("${id}", 0)`); await settle();
  const pos = () => { app.run("playerBar()"); return [app.el("playerpos").textContent, app.el("playerposlist").textContent].filter(Boolean).join(" "); }; // "1 of 4" never shrinks; "in Road trip" is its own span // the run draws the dock on its own state changes; drawn here for the read
  assert.equal(pos(), "1 of 4 in Road trip");
  app.run(`playerListRemove("${id}", "${D}")`);
  assert.equal(pos(), "1 of 3 in Road trip", "a song taken out: counted again at once");
  app.run(`playerListRemove("${id}", "${A}")`);
  assert.equal(app.run("S.currentPath"), A, "the playing song plays on");
  assert.match(pos(), /^\d+ of \d+$/, "taken out of the list: no longer \"in Road trip\"");
  app.run(`playerSheetOpen("queue")`);
  assert.equal(app.run('__byId("playerqwhy").textContent'), "These play after this song; tap one to jump to it.");
  app.run(`playerListAdd("${id}", "${A}")`);
  assert.match(pos(), / in Road trip$/);
  app.run(`playerListDelete("${id}")`);
  assert.doesNotMatch(pos(), / in /, "deleted: no list named");
  app.run(`playerSheetOpen("queue")`);
  assert.equal(app.run('__byId("playerqwhy").textContent'), "These play after this song; tap one to jump to it.", "no game claimed over songs from several games");
  // Favorites: un-hearting the playing favorite drops "in Favorites"
  app.run(`listsFavSet("${C}", true); listsFavSet("${A}", true); playerPlayList("fav", 0)`); await settle();
  assert.equal(pos(), "1 of 2 in Favorites");
  app.el("playerfav").click();
  assert.equal(pos(), "1 of 2", "the playing song is not a favorite now");
  // press and hold: the sheet's lines ignore the hold's own lift, then work
  app.run(`playerSheetOpen("library"); S.player.libGame = null; playerSheetRender()`);
  app.run(`S.player.holdLift = {down: true, at: 0, start: performance.now()}`); // the hold fired; the finger is still down
  app.run(`playerTrackMenu(playerGames().find(g => g.title === "Cave Run"), "${C}", null)`);
  const first = () => app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0]`);
  assert.ok(first());
  app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0].dispatchEvent({type: "click", detail: 1})`);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), true, "the lift picked nothing");
  app.docDispatch({type: "pointerup"}); // (the watch is only armed by a real hold; set it by hand above)
  app.run(`S.player.holdLift = {down: false, at: performance.now() - 1000, start: 0}`);
  app.run(`__byCls("psmenuitem", document.getElementById("playermenubody"))[0].dispatchEvent({type: "click", detail: 1})`);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false, "a later tap works");
  // the hold's lift over the backdrop is not a dismiss either (UI review 2); a later tap there closes the sheet
  app.run(`S.player.holdLift = {down: true, at: 0, start: performance.now()}`);
  app.run(`playerTrackMenu(playerGames().find(g => g.title === "Cave Run"), "${C}", null)`);
  app.run(`const ov = document.getElementById("playermenu"); ov.dispatchEvent({type: "click", detail: 1, target: ov})`);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), true, "the lift on the backdrop closes nothing");
  app.run(`S.player.holdLift = {down: false, at: performance.now() - 1000, start: 0}`);
  app.run(`const ov = document.getElementById("playermenu"); ov.dispatchEvent({type: "click", detail: 1, target: ov})`);
  assert.equal(app.run(`document.getElementById("playermenu").classList.contains("on")`), false, "a later tap on the backdrop closes it");
  // New playlist / Rename: the field has focus; Rename selects its text
  app.run(`globalThis.__mk = document.createElement; globalThis.__seen = []; document.createElement = t => { const el = __mk.call(document, t); if (t === "input") { el.focus = () => __seen.push("focus:" + el.id); el.select = () => __seen.push("select:" + el.id); } return el; }`); // the harness keeps no focus: record the calls
  app.run(`playerListNameOpen({}, null)`);
  assert.deepEqual(j(app.run("__seen")), ["focus:playerplname"], "New playlist: the field has focus, nothing to select");
  const rid = app.run(`listCreate("Mix")`);
  app.run(`__seen.length = 0; playerListNameOpen({id: "${rid}"}, null)`);
  assert.deepEqual(j(app.run("__seen")), ["focus:playerplname", "select:playerplname"], "Rename: focus, its text selected");
  app.run(`document.createElement = __mk`);
});

test("lists (UI review 2): a drag that starts inside the bottom edge zone and moves up lands one row up; the edge scrolls only toward where the finger went, the row stays under it", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT); quiet(app); app.run(FIND);
  const id = app.run(`const id = listCreate("Mix"); for (const p of ${JSON.stringify([A, C, D, B])}) listAdd(id, p); id`);
  app.tick(2000); // the launch's own timers (the Library sheet opening) run first, not in the middle of the drag
  app.run(`playerPlaylistsOpen("${id}"); __byId("playerlistedit").click()`);
  const titles = () => j(app.run(`__byCls("pssongtitle").map(t => t.textContent)`));
  assert.deepEqual(titles(), ["Title", "Cave", "Zone", "Town"]);
  // a short scroller: 110 px tall at the top of the screen (two rows show); rows 50 tall; the frames run on the fake clock
  const lay = `requestAnimationFrame = cb => setTimeout(cb, 16); cancelAnimationFrame = () => {};
    const body = document.getElementById("playerbody"); body.scrollTop = 0; body.getBoundingClientRect = () => ({top: 0, height: 110, left: 0, width: 300});
    __byCls("pseditrow").forEach((r, k) => { r.getBoundingClientRect = () => ({top: k * 50 - body.scrollTop, height: 50, left: 0, width: 300}); })`;
  app.run(lay);
  // Cave's grip at y 75: inside the bottom 48 px; the finger goes up 50 px in 10 steps, frames running between them
  app.run(`__byId("plgrip-1").dispatchEvent({type: "pointerdown", pointerId: 1, clientY: 75, button: 0})`);
  app.tick(100);
  assert.equal(app.run(`document.getElementById("playerbody").scrollTop`), 0, "no scroll while the finger has not moved down");
  app.run(`globalThis.__g1 = __byId("plgrip-1")`);
  for (let k = 1; k <= 10; k++) { app.run(`__g1.dispatchEvent({type: "pointermove", pointerId: 1, clientY: ${75 - 5 * k}})`); app.tick(32); }
  assert.equal(app.run(`document.getElementById("playerbody").scrollTop`), 0, "moving up never scrolls the page down");
  app.run(`__g1.dispatchEvent({type: "pointerup", pointerId: 1, clientY: 25})`);
  assert.deepEqual(titles(), ["Cave", "Title", "Zone", "Town"], "one row up");
  // a drag down into the bottom edge scrolls, and the row stays under the finger while it does
  app.run(lay);
  app.run(`__byId("plgrip-0").dispatchEvent({type: "pointerdown", pointerId: 2, clientY: 25, button: 0}); __byId("plgrip-0").dispatchEvent({type: "pointermove", pointerId: 2, clientY: 100})`);
  app.tick(64);
  const sc = app.run(`document.getElementById("playerbody").scrollTop`);
  assert.ok(sc > 0, "moving down into the edge scrolls: " + sc);
  const ty = +app.run(`/translateY\\((-?[\\d.]+)px\\)/.exec(__byCls("pseditrow")[0].style.transform)[1]`);
  assert.equal(0 + ty - sc, 100 - 25, "on screen the row moved exactly as far as the finger");
  app.run(`__byId("plgrip-0").dispatchEvent({type: "pointercancel", pointerId: 2})`);
  assert.deepEqual(titles(), ["Cave", "Title", "Zone", "Town"], "cancelled: unchanged");
});

test("lists: the Ask playlist action is offered in the Retro Player only (the site's menu never pays for it); the Help page lists it everywhere", async () => {
  const player = await createApp({edition: "player"});
  assert.equal(player.run(`askActIndex(false).split("\\n").some(l => l.startsWith("playlist "))`), true, "the player's song chat");
  assert.equal(player.run(`askActIndex(true).split("\\n").some(l => l.startsWith("playlist "))`), true, "the player's general chat");
  const web = await createApp();
  assert.equal(web.run(`askActIndex(false).split("\\n").some(l => l.startsWith("playlist "))`), false, "not on the site");
  assert.equal(web.run(`askActFind("playlist", false)`), null, "nor found by name there");
  assert.ok(web.run(`askHelpCommandsHTML()`).includes("(act: playlist op name?)"), "the Help page's AI commands still list it");
});
