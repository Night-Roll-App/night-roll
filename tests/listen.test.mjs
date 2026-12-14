// tests/listen.test.mjs — the Retro Player's listening time and plays (src/player/listen.js;
// docs/plans/2026-12-14-retro-listening.md): what counts, when a play counts, the store, and the screens.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const j = s => JSON.parse(s);
const A = "albums/snes/sky-quest/title.mid", B = "albums/snes/sky-quest/town.mid", C = "albums/nes/cave-run/cave.mid";
const CAT = `S.CATALOG = {"Sky Quest": [["Title", "${A}"], ["Town", "${B}"]], "Cave Run": [["Cave", "${C}"]]}`;
const walk = `const byId = id => { let hit = null; const w = el => { if (hit || !el) return; if (el.id === id) { hit = el; return; } for (const c of el.children || []) w(c); }; w(document.getElementById("playerbody")); return hit; }; const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;

// a transport the tick reads: snap(clock, {playing, path, t0, offset, vol, len})
function ticker(app) {
  const base = {playing: true, path: A, t0: 100, offset: 0, vol: 1, len: 120, now: Date.UTC(2026, 11, 14, 12)};
  return (clock, o = {}) => app.run(`listenTick(${JSON.stringify({...base, ...o, clock})})`);
}
const row = (app, p) => j(app.run(`JSON.stringify(listenRow(${JSON.stringify(p)}))`));

test("listen: counted on the audio clock while rolling — 40 s is 40 s and one play; paused, loading or volume 0 add nothing", async () => {
  const app = await createApp({edition: "player"});
  const t = ticker(app);
  for (let c = 100; c <= 140; c += 0.5) t(c);
  assert.deepEqual([row(app, A).sec, row(app, A).plays], [40, 1]);
  assert.equal(row(app, A).last, Date.UTC(2026, 11, 14, 12), "last played: the time of the latest listening second");
  t(160, {playing: false}); // paused 20 s: nothing
  t(170, {playing: false});
  assert.equal(row(app, A).sec, 40);
  t(200, {t0: 200, offset: 40}); t(210, {t0: 200, offset: 40}); // resumed mid-song (a new play): its own 10 s, still one play
  assert.deepEqual([row(app, A).sec, row(app, A).plays], [50, 1]);
  t(220, {t0: 200, offset: 40, vol: 0}); t(230, {t0: 200, offset: 40, vol: 0}); // volume 0: not listening
  assert.equal(row(app, A).sec, 50);
  t(240, {t0: 200, offset: 40}); // back up, same play: counts from this tick, never the silent stretch
  t(245, {t0: 200, offset: 40});
  assert.equal(row(app, A).sec, 55);
});

test("listen: a play counts at 30 s or half a short song; repeat one / a restart at the top is a new play; a seek is not; a clock jump is capped", async () => {
  const app = await createApp({edition: "player"});
  const t = ticker(app);
  t(100, {len: 10}); t(104, {len: 10});
  assert.equal(row(app, A).plays, 0, "4 s of a 10 s song: not yet");
  t(105, {len: 10});
  assert.equal(row(app, A).plays, 1, "half of a 10 s song");
  t(106, {len: 10}); assert.equal(row(app, A).plays, 1, "counted once per listen");
  t(110, {len: 10, t0: 110, offset: 0}); t(116, {len: 10, t0: 110, offset: 0}); // repeat one: a new play from the top
  assert.equal(row(app, A).plays, 2);
  t(120, {len: 10, t0: 120, offset: 3}); t(130, {len: 10, t0: 120, offset: 3}); // a seek mid-song: the same listen
  assert.equal(row(app, A).plays, 2);
  const before = row(app, A).sec;
  t(5000, {len: 10, t0: 120, offset: 3});
  assert.equal(row(app, A).sec - before, 600, "one tick adds at most 10 minutes");
  t(5001, {path: B, t0: 5001, len: 0}); t(5031, {path: B, t0: 5001, len: 0});
  assert.deepEqual([row(app, B).sec, row(app, B).plays], [30, 1], "another song: its own listen; unknown length → 30 s");
});

test("listen: stored through songLS as nr-listen (IndexedDB in the Player), time before the store answered is added in, a reset empties it", async () => {
  const app = await createApp({edition: "player"});
  app.run(`songLS.setItem("nr-listen", JSON.stringify({v: 1, songs: {"${C}": [100, 3, 1]}})); S.listen.rows = null; S.listen.early = {}; listenLoad()`);
  assert.equal(row(app, C).sec, 100);
  // before the store answers: kept in memory, never written over it
  app.run(`S.listen.rows = null; S.listen.early = {}; S.listen.cur = null; S.kv.mode = "opening"`);
  const t = ticker(app);
  t(100, {path: C}); t(140, {path: C});
  assert.equal(app.run(`songLS.getItem("nr-listen") === null ? "absent" : "?"`), "absent", "opening: the store reads as not known");
  app.run(`S.kv.mode = "live"; listenLoad()`);
  assert.deepEqual([row(app, C).sec, row(app, C).plays], [140, 4], "the stored 100 s + 40 s heard while it opened");
  assert.deepEqual(j(app.run(`songLS.getItem("nr-listen")`)).songs[C].slice(0, 2), [140, 4], "written once loaded");
  assert.equal(app.store.has("nr-listen"), false, "never in localStorage");
  app.run(`listenReset(["${C}"])`);
  assert.equal(row(app, C), null);
  assert.deepEqual(j(app.run(`songLS.getItem("nr-listen")`)).songs, {});
  assert.equal(app.run(`listenFmt(45) + "|" + listenFmt(720) + "|" + listenFmt(3 * 3600 + 12 * 60) + "|" + listenFmt(7200)`), "45 s|12 min|3 h 12 min|2 h");
});

test("listen screens: the game page's line and Most played order, Library › Most played (games and songs), the resets ask first", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT);
  app.run(`listenLoad(); listenReset(null)`);
  const now = Date.now();
  app.run(`Object.assign(S.listen.rows, {"${A}": [60, 1, ${now}], "${B}": [600, 4, ${now}], "${C}": [30, 1, ${now}]})`);
  app.run(`S.player.bySystem = false; S.player.search = ""; S.currentPath = null; S.player.libGame = null; playerSheetOpen("library")`);
  // the Library's Most played button
  app.run(`(() => { ${walk} return byId("playermost").click(); })()`);
  assert.equal(app.run("S.player.libGame"), "most");
  const games = () => j(app.run(`(() => { ${walk} return JSON.stringify(find(byId("playermostlist"), "psrowmain").map(b => find(b, "psrowtitle")[0].textContent + find(b, "psrowmeta")[0].textContent)); })()`));
  assert.deepEqual(games(), ["Sky QuestSNES · 11 min · 5 plays", "Cave RunNES · 30 s · 1 play"], "games by time");
  assert.match(app.run(`(() => { ${walk} return byId("playermosttotal").textContent; })()`), /^All together: 11 min · 6 plays/);
  app.run(`S.player.mostView = "songs"; playerSheetRender()`);
  const songs = j(app.run(`(() => { ${walk} return JSON.stringify(find(byId("playermostlist"), "pssong").map(b => [b.children[0].textContent, b.children[1].textContent, b.children[2].textContent])); })()`));
  assert.deepEqual(songs, [["1", "Town", "Sky Quest · 10 min · 4 plays"], ["2", "Title", "Sky Quest · 1 min · 1 play"], ["3", "Cave", "Cave Run · 30 s · 1 play"]]);
  // a game from Most played: its page, and ‹ goes back to Most played
  app.run(`S.player.mostView = "games"; playerSheetRender(); (() => { ${walk} find(byId("playermostlist"), "psrowmain")[0].click(); })()`);
  assert.equal(app.run("S.player.libGame"), "pub:Sky Quest");
  assert.match(app.run(`(() => { ${walk} return byId("playergamelisten").textContent; })()`), /^Listened 11 min · 5 plays · last played today$/);
  const order = () => j(app.run(`(() => { ${walk} return JSON.stringify(find(document.getElementById("playerbody"), "pssong").map(b => b.children[1].textContent + "|" + (b.children[2] ? b.children[2].textContent : ""))); })()`));
  assert.deepEqual(order(), ["Title|1 min · 1 play", "Town|10 min · 4 plays"], "game order, each song's time under it");
  app.run(`S.player.songSort = "most"; playerSheetRender()`);
  assert.deepEqual(order(), ["Town|10 min · 4 plays", "Title|1 min · 1 play"], "Most played: by time");
  app.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pssong")[1].click(); })()`); // Title, ranked second
  assert.deepEqual(j(app.run("JSON.stringify(S.albumRun.list.map(x => x[0]))")), ["Title", "Town"], "the queue keeps game order");
  assert.equal(app.run("S.albumRun.idx"), 0);
  app.run(`playerSheetOpen("library"); S.player.libGame = "pub:Sky Quest"; S.player.libFrom = "most"; playerSheetRender(); (() => { ${walk} byId("playerback").click(); })()`);
  assert.equal(app.run("S.player.libGame"), "most", "‹ goes back to Most played");
  app.run(`(() => { ${walk} return byId("playerback").click(); })()`);
  assert.equal(app.run("S.player.libGame"), null, "and from there to the Library");
  // a game's … › Reset listening time…: asked first
  app.run("S.asks = []; appConfirm = (...a) => new Promise(res => S.asks.push({a, res}))");
  const g = `playerGames().find(x => x.id === "pub:Sky Quest")`;
  assert.ok(j(app.run(`JSON.stringify(playerMenuItems(${g}).map(i => i.label))`)).includes("Reset listening time…"));
  assert.ok(!j(app.run(`JSON.stringify(playerMenuItems(playerGames().find(x => x.id === "pub:Starters") || {all: [], songs: []}).map(i => i.label || ""))`)).includes("Reset listening time…"), "nothing heard: no reset");
  app.run(`playerListenResetGame(${g})`);
  assert.deepEqual(j(app.run("JSON.stringify(S.asks.map(x => x.a))")), [["Reset listening for Sky Quest?", "Its 11 min and 5 plays go back to zero on this device. Your songs are not touched.", "Reset", "Keep"]]);
  app.run("S.asks[0].res(false)"); await new Promise(r => setTimeout(r, 0));
  assert.equal(row(app, B).sec, 600, "Keep keeps it");
  app.run(`playerListenResetGame(${g})`); app.run("S.asks[1].res(true)"); await new Promise(r => setTimeout(r, 0));
  assert.equal(row(app, B), null); assert.equal(row(app, C).sec, 30, "another game's numbers stay");
  // Settings › LISTENING › Reset all…
  app.run(`playerSheetOpen("settings")`);
  assert.match(app.run(`(() => { ${walk} return byId("playerlistentotal").textContent; })()`), /^30 s · 1 play\./);
  app.run(`(() => { ${walk} return byId("playerlistenreset").click(); })()`); app.run("S.asks[2].res(true)"); await new Promise(r => setTimeout(r, 0));
  assert.equal(app.run("JSON.stringify(listenTotal())"), JSON.stringify({sec: 0, plays: 0, last: 0}));
  assert.match(app.run(`(() => { ${walk} return byId("playerlistentotal").textContent; })()`), /^Nothing played yet/);
});

test("listen review R1/R2: a page drawn first after the store answers shows the stored numbers; no reset before they load; a reset mid-play never re-credits the play", async () => {
  const app = await createApp({edition: "player"});
  app.run(CAT);
  app.run(`songLS.setItem("nr-listen", JSON.stringify({v: 1, songs: {"${B}": [600, 4, ${Date.now()}]}})); S.listen.rows = null; S.listen.early = {}; S.listen.cur = null`);
  app.run(`S.player.libGame = "most"; S.player.mostView = "games"; playerSheetOpen("library")`);
  assert.equal(app.run("S.player.libGame"), "most", "reopens Most played");
  assert.match(app.run(`(() => { ${walk} return find(byId("playermostlist"), "psrowmeta")[0].textContent; })()`), /10 min · 4 plays/, "the stored numbers, read on the first draw");
  // not loaded yet (store opening): no reset offered
  app.run(`S.listen.rows = null; S.kv.mode = "opening"`);
  assert.ok(!j(app.run(`JSON.stringify(playerMenuItems(playerGames().find(x => x.id === "pub:Sky Quest")).map(i => i.label || ""))`)).includes("Reset listening time…"));
  app.run(`S.kv.mode = "live"`);
  // a reset while the song plays: only time after it counts
  const t = ticker(app);
  t(100, {path: B, t0: 100}); t(140, {path: B, t0: 100});
  assert.equal(row(app, B).sec, 640);
  app.run(`listenReset(["${B}"])`);
  t(141, {path: B, t0: 100});
  assert.deepEqual([row(app, B).sec, row(app, B).plays], [1, 0], "1 s since the reset, not the whole play again");
});
