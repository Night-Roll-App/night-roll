// tests/discover.test.mjs — the Retro Player's Discover tab (retro-player#28, src/player/discover.js, lanes.js): rows by
// system and by composer, Keep (the Library changes only by it), Recently played, one tap to play, the credit strip, one
// voice alone, and that a page with nothing imported opens there.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";
import { catalogueRead } from "../src/platform/catalogue.js";

const FILE = JSON.parse(readFileSync("albums/discover/catalogue.json", "utf8")), CAT = catalogueRead(FILE, "albums/discover/");
const J = (app, expr) => JSON.parse(app.run("JSON.stringify(" + expr + ")"));
async function page(opts = {}) {
  const app = await createApp({edition: "player", ...opts});
  app.context.__cat = JSON.stringify(FILE);
  app.run(`discoverCatalogueSet(JSON.parse(__cat)); S.CATALOG = {Starters: [["Für Elise", "albums/starters/fur-elise.mid"]]}`);
  return app;
}
const A = CAT.tracks[0], B = CAT.tracks.find(t => t.set !== A.set);

test("discover: rows by system and by composer hold every track once", async () => {
  const app = await page();
  for (const f of ["discoverBySystem()", "discoverByMaker()"]) {
    const rows = J(app, f);
    assert.ok(rows.length >= 2, f);
    assert.deepEqual(rows.flatMap(r => r.tracks.map(t => t.path)).sort(), CAT.tracks.map(t => t.path).sort(), f);
  }
  assert.ok(J(app, "discoverBySystem()").every(r => J(app, "PLAYER_SYSTEMS.map(s => s.label)").includes(r.label)), "the Library's own names");
});

test("discover: the Library holds only what is kept, under its system; taken out again it is gone; a relaunch keeps it", async () => {
  const app = await page();
  const lib = () => J(app, "playerGames().map(g => [g.title, g.system, g.songs.map(s => s[1])])");
  const before = lib();
  assert.deepEqual(before, [["Starters", "", ["albums/starters/fur-elise.mid"]]]);
  app.run(`discoverKeep(${JSON.stringify(A.path)}, true)`);
  const set = CAT.sets.find(s => s.id === A.set), label = J(app, "PLAYER_SYSTEMS").find(s => s.dir === set.machine).label;
  assert.deepEqual(lib().find(g => g[0] === set.title), [set.title, label, [A.path]]);
  assert.ok(J(app, `playerFilter(playerGames(), ${JSON.stringify(label)}).map(g => g.title)`).includes(set.title), "the system's name finds it");
  assert.deepEqual(J(app, "JSON.parse(localStorage.getItem(DISCOVER_KEEP_KEY))"), [A.path]);
  app.run(`discoverKeep(${JSON.stringify(A.path)}, false)`);
  assert.deepEqual(lib(), before);
  assert.equal(app.run(`discoverKeep("albums/starters/fur-elise.mid", true)`), false, "only Discover tracks");
});

test("discover: a track not kept still has its set in the bar and in Up next, and its title", async () => {
  const app = await page();
  assert.equal(app.run(`playerGameOf(${JSON.stringify(A.path)}).title`), CAT.sets.find(s => s.id === A.set).title);
  assert.equal(app.run(`songTitleOfImpl(${JSON.stringify(A.path)})`), A.title);
  assert.equal(app.run(`gameOfPath(playerGames(), ${JSON.stringify(A.path)})`), null);
  assert.equal(app.run(`listsResolve(playerAllGames(), [${JSON.stringify(A.path)}]).length`), 1, "a heart or a playlist keeps showing it");
});

test("discover: Recently played is Discover's own, newest first; the Library's Recent is not touched", async () => {
  const app = await page();
  app.run(`songLS.setItem("ff1roll-recent", JSON.stringify([{key: ${JSON.stringify(B.path)}}, {key: "albums/starters/fur-elise.mid"}, {key: ${JSON.stringify(A.path)}}]))`);
  assert.deepEqual(J(app, "discoverRecent().map(t => t.path)"), [B.path, A.path]);
});

test("discover: a tap lines up that row, starting at the track", async () => {
  const app = await page();
  const row = CAT.tracks.filter(t => t.set === A.set), at = row[1];
  app.run(`discoverPlay(discoverTracks().filter(t => t.set === ${JSON.stringify(A.set)}), ${JSON.stringify(at.path)}); 0`);
  assert.deepEqual(J(app, "S.albumRun.list.map(s => s[1])"), row.map(t => t.path));
  assert.equal(app.run("S.albumRun.idx"), 1);
  assert.equal(app.run("S.player.queueSrc.kind"), "one");
});

test("discover: a tap on a voice plays it alone, another moves it there, a second tap brings all back", async () => {
  const app = await page();
  app.run(`S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [0, 1, 2].map(i => ({name: "v" + i, notes: [{t: 0, d: 480, p: 60 + i, v: 80}]}))};
    S.trackState = S.song.tracks.map(() => ({muted: false, solo: false})); S.lanes.cells = [0, 1, 2].map(ti => ({ti, tis: [ti], name: "v" + ti, el: document.createElement("button"), stateEl: document.createElement("span"), lane: laneNotes(S.song, ti), y: 0, h: 60})); S.trackState[1].muted = true;`);
  const heard = () => J(app, "[0, 1, 2].map(i => trackAudible(i))");
  app.run("laneTap(1)"); assert.deepEqual(heard(), [false, true, false]); assert.equal(app.run("laneSolo()"), 1);
  app.run("laneTap(2)"); assert.deepEqual(heard(), [false, false, true]);
  app.run("laneTap(2)"); assert.deepEqual(heard(), [true, false, true], "the one he muted is muted again"); assert.equal(app.run("laneSolo()"), -1);
});

test("discover: the notes in view are found from a long note's reach back", async () => {
  const app = await page();
  app.run(`globalThis.__l = laneNotes({ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{notes: [{t: 0, d: 9600, p: 40}, {t: 960, d: 480, p: 60}, {t: 9600, d: 480, p: 64}, {t: 1920, d: 1, p: 1, gone: true}]}]}, 0)`);
  assert.deepEqual(J(app, "laneInView(__l, 5, 9).map(n => n.p)"), [40]);
  assert.deepEqual(J(app, "laneInView(__l, 0, 2).map(n => n.p)"), [40, 60]);
  assert.deepEqual(J(app, "[__l.lo, __l.hi, lanePitch(__l, 40), lanePitch(__l, 64)]"), [40, 64, 0, 1]);
});

test("discover: the lanes show for every song, the credit for a Discover track only", async () => {
  const app = await page();
  app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: []}; S.songKey = S.currentPath = ${JSON.stringify(A.path)}; discoverStrip()`);
  assert.equal(app.run("lanesWanted()"), true);
  assert.equal(app.el("playercredit").hidden, false);
  const strip = app.el("pcredittitle").textContent + " " + app.el("pcreditlic").textContent + " " + app.el("pcreditsrc").textContent;
  for (const w of [app.run("discoverGameOf(S.currentPath).title"), CAT.sets.find(s => s.id === A.set).maker, CAT.licences[A.licence].short, new URL(A.source).hostname]) assert.ok(strip.includes(w), w + " in " + strip);
  assert.match(app.el("pcreditlic").textContent, /licence ›$/, "says what it opens");
  app.run(`S.songKey = S.currentPath = "albums/starters/fur-elise.mid"; discoverStrip()`);
  assert.equal(app.run("lanesWanted()"), true);
  assert.equal(app.el("playercredit").hidden, true);
});

test("discover: a heart keeps the song, taking it out takes the heart; the Library finds it by its composer, and points to Discover for the others", async () => {
  const app = await page(), maker = CAT.sets.find(s => s.id === A.set).maker, p = JSON.stringify(A.path), q = JSON.stringify(maker.slice(1, 6).toUpperCase());
  assert.ok(J(app, `discoverFind(${q}).map(t => t.path)`).includes(A.path));
  app.run(`playerFavSet(${p}, true)`);
  assert.equal(app.run(`discoverKept(${p})`), true);
  assert.deepEqual(J(app, `playerFilter(playerGames(), ${q}).map(g => g.songs.map(s => s[1]))`), [[A.path]], "by its composer");
  assert.ok(!J(app, `discoverFind(${q}).map(t => t.path)`).includes(A.path), "no longer listed under In Discover");
  app.run(`discoverKeep(${p}, false)`);
  assert.equal(app.run(`listIsFav(${p})`), false);
});

test("discover: the bar's list button goes back to Discover for a song started there, to the Library for the Library's own", async () => {
  const app = await page();
  app.run(`S.currentPath = ${JSON.stringify(A.path)}; playerLibraryOpen()`);
  assert.equal(app.run("S.player.tab"), "discover");
  app.run(`discoverKeep(${JSON.stringify(A.path)}, true); S.player.queueSrc = {kind: "game"}; playerLibraryOpen()`);
  assert.equal(app.run("S.player.tab"), "library", "kept, and played from the Library");
  app.run(`S.currentPath = "albums/starters/fur-elise.mid"; S.player.queueSrc = {kind: "one"}; playerLibraryOpen()`);
  assert.equal(app.run("S.player.tab"), "library");
});

test("discover: voices read as words, numbered ones in order", async () => {
  const app = await page();
  assert.deepEqual(J(app, `["pulse1", "wave", "fm3", "psg2", "Lead guitar"].map(laneName)`), ["Pulse 1", "Wave", "FM 3", "PSG 2", "Lead guitar"]);
  assert.deepEqual(J(app, `laneOrder(["fm3", "fm5", "psg2", "fm1", "psg1"].map(name => ({name}))).map(v => v.name)`), ["fm1", "fm3", "fm5", "psg1", "psg2"]);
});

test("discover: a first launch shows no now-playing strip for a song nobody chose", async () => {
  const app = await page();
  app.run(`S.currentPath = "albums/starters/fur-elise.mid"; S.albumRun = null; S.discover.fresh = true; playerStrip(null, false)`);
  assert.equal(app.el("playerstrip").hidden, true);
  app.run(`playerStrip(null, true)`);
  assert.equal(app.el("playerstrip").hidden, false, "from the first tap on it shows");
});

test("discover: a system's shelf shows six covers, every composer's among them; All shows the rest and a tap lines up the whole shelf", async () => {
  const app = await page();
  const rows = J(app, "discoverBySystem()"), long = rows.find(r => r.tracks.length > 6 && new Set(r.tracks.map(t => t.maker)).size > 2);
  assert.ok(long, "the list has such a shelf");
  assert.deepEqual(new Set(long.tracks.slice(0, 6).map(t => t.maker)), new Set(long.tracks.map(t => t.maker)));
  app.context.__label = long.label;
  const look = () => J(app, `(() => { const all = (e, out = []) => { for (const c of (e && e.children) || []) if (c && typeof c === "object") { out.push(c); all(c, out); } return out; };
    S.player.tab = "discover"; playerSheetRender(); const els = all(document.getElementById("playerbody"));
    return {n: els.filter(e => /^psdcard/.test(e.className || "")).length, more: els.filter(e => /psdmore/.test(e.className || "")).map(e => e.textContent)}; })()`);
  const folded = look(), short = rows.reduce((n, r) => n + Math.min(6, r.tracks.length), 0);
  assert.equal(folded.n, short);
  assert.deepEqual(folded.more, rows.filter(r => r.tracks.length > 6).map(r => "Show all " + r.tracks.length + " songs"));
  app.run("S.discover.shelves = [__label]");
  const open = look();
  assert.equal(open.n, short - 6 + long.tracks.length);
  assert.ok(open.more.includes("Show fewer"));
});
