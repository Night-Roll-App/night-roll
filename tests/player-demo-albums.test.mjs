// tests/player-demo-albums.test.mjs — Night Roll's own three chip albums in the Retro Player's default library (Josh,
// 2026-12-03: "Get my music out there… it can serve as music for those systems"): Lantern Keep (NES), Pocket Tides
// (Game Boy), Glass Meridian (SNES), written by tools/demo-albums/bundle.mjs. Read from the real files as the app's
// bundle serves them (no network): listed under their systems, in album order, never a song card in localStorage;
// each song's console file resolves from the bundle; the song picked is the song that plays; a device that imported
// the same zip itself lists the album once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const j = x => JSON.parse(JSON.stringify(x));
const ALBUMS = [
  {title: "Lantern Keep", system: "NES", dir: "albums/nes/lantern-keep/", chip: "nsf", file: () => "lantern-keep.nsf",
    songs: [["Graveyard", "graveyard"], ["Ambush", "ambush"], ["Threnody", "threnody"]]},
  {title: "Pocket Tides", system: "Game Boy", dir: "albums/game-boy/pocket-tides/", chip: "gbs", file: () => "pocket-tides.gbs",
    songs: [["Carnival", "carnival"], ["Borrowed Tears", "borrowed-tears"], ["Threnody II", "threnody-ii"]]},
  {title: "Glass Meridian", system: "SNES", dir: "albums/snes/glass-meridian/", chip: "spc", file: base => base + ".spc",
    songs: [["Blades Under a Red Moon", "blades-under-a-red-moon"], ["Baseball Beach Song", "baseball-beach-song"], ["Night Black", "night-black"]]},
];
const DIRS = ["albums/starters/", ...ALBUMS.map(a => a.dir)];
const pathOf = (a, i) => a.dir + a.songs[i][1] + ".mid";

// the bundle: the checkout's files, with the manifest cut to what tools/package.mjs ships; the network fails
function bundleFetch() {
  return async u => {
    const url = String(u).split("?")[0];
    if (/^[a-z]+:/i.test(url)) throw new TypeError("Load failed");
    const f = path.join(root, url);
    if (!existsSync(f)) return {ok: false, status: 404, text: async () => "", json: async () => null, arrayBuffer: async () => new ArrayBuffer(0)};
    let b = readFileSync(f);
    if (url === "albums/manifest.json") b = Buffer.from(JSON.stringify(JSON.parse(b.toString("utf8")).filter(a => a.songs.length && a.songs.every(s => DIRS.some(d => s.path.startsWith(d))))));
    return {ok: true, status: 200, text: async () => b.toString("utf8"), json: async () => JSON.parse(b.toString("utf8")),
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)};
  };
}
async function player(storage) {
  const app = await createApp({edition: "player", ...(storage ? {storage} : {})});
  app.context.fetch = bundleFetch();
  for (let i = 0; i < 400 && !app.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5));
  assert.ok(app.run("S.songKey"), "the launch opened a song");
  // the catalog as a launch builds it from the bundle's manifest, and every album's album.json (initCatalog warms them)
  await app.run("initCatalog()");
  for (let i = 0; i < 400 && !app.run(`${JSON.stringify(ALBUMS.map(a => a.dir.slice(0, -1)))}.every(d => albumMetaCache[d])`); i++) await new Promise(r => setTimeout(r, 5));
  app.run("S.played = []; play = async () => { S.played.push(S.songKey); }; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}");
  return app;
}
const drafts = app => j(app.run(`Object.keys(localStorage).filter(k => k.startsWith("ff1roll-draft-")).sort()`));
const pick = (app, a, p) => app.run(`(() => { const g = playerGames().find(x => x.id === ${JSON.stringify("pub:" + a.title)}); return playerQueueStart(g.songs, g.songs.findIndex(s => s[1] === ${JSON.stringify(p)})); })()`);

test("demo albums: the files on disk are what the bundle needs (album.json, the songs, the console files)", () => {
  for (const a of ALBUMS) {
    const meta = JSON.parse(readFileSync(path.join(root, a.dir, "album.json"), "utf8"));
    assert.equal(meta.title, a.title);
    assert.equal(meta.artist, "Night Roll");
    assert.equal(meta.composer, "Josh Cough");
    assert.equal(meta.nsf.local, true, "the console file is read from the album's own folder");
    assert.deepEqual(Object.keys(meta.nsf.tracks).sort(), a.songs.map(s => s[1]).sort());
    a.songs.forEach(([, base], i) => {
      assert.equal(meta.nsf.tracks[base].track, i + 1, base + " keeps its place in the album");
      assert.ok(existsSync(path.join(root, a.dir, base + ".mid")), base + ".mid");
      assert.ok(existsSync(path.join(root, a.dir, a.file(base))), a.file(base));
    });
  }
  const starters = JSON.parse(readFileSync(path.join(root, "albums/starters/album.json"), "utf8"));
  assert.deepEqual(Object.keys(starters.composers).sort(), Object.keys(starters.songs).sort(), "every starter names its composer");
});

test("demo albums: a fresh library lists the three albums and their nine songs under their systems, in album order, and writes no song card", async () => {
  const app = await player();
  const games = j(app.run("playerGames().map(g => ({id: g.id, title: g.title, system: g.system, artist: g.artist, local: g.local, songs: g.songs, effects: g.effects.length}))"));
  assert.deepEqual(games.map(g => g.title), ["Glass Meridian", "Lantern Keep", "Pocket Tides", "Starters"]);
  for (const a of ALBUMS) {
    const g = games.find(x => x.title === a.title);
    assert.equal(g.id, "pub:" + a.title);
    assert.equal(g.system, a.system);
    assert.equal(g.artist, "Night Roll");
    assert.equal(g.local, false, "part of the app, like the Starters: nothing to remove, nothing stored");
    assert.deepEqual(g.songs, a.songs.map(([t], i) => [t, pathOf(a, i)]), a.title + ": its songs, in album order");
    assert.equal(g.effects, 0);
    assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === ${JSON.stringify(a.title)}), false, true)`), "Night Roll · " + a.system + " sound · 3 songs");
    assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === ${JSON.stringify(a.title)}), false)`), "Night Roll · " + a.system + " sound · 3 songs", "the list's line names the console's sound, never a bare console");
  }
  assert.equal(games.reduce((n, g) => n + (g.title === "Starters" ? 0 : g.songs.length), 0), 9);
  assert.deepEqual(j(app.run("playerBySystem(playerGames()).map(s => [s.label, s.games.map(g => g.title)])")),
    [["Other", ["Starters"]], ["Night Roll Originals", ["Glass Meridian", "Lantern Keep", "Pocket Tides"]]], "his albums in the house section, not under the systems; the Starters where they were");
  assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === "Starters"), false)`), "4 songs", "the Starters' line is unchanged");
  assert.deepEqual(j(app.run(`playerFilter(playerGames(), "snes").map(g => g.title)`)), ["Glass Meridian"]);
  assert.deepEqual(j(app.run(`playerFilter(playerGames(), "nes").map(g => g.title)`)), ["Lantern Keep"], "the console is still its own field");
  assert.deepEqual(j(app.run(`playerFilter(playerGames(), "gb").map(g => g.title)`)), ["Pocket Tides"]);
  assert.deepEqual(j(app.run(`playerFilter(playerGames(), "originals").map(g => g.title)`)), ["Glass Meridian", "Lantern Keep", "Pocket Tides"]);
  assert.deepEqual(drafts(app), [], "no song card in localStorage");
  for (const a of ALBUMS) {
    assert.equal(app.run(`isCaptureKey(${JSON.stringify(pathOf(a, 0))})`), true, "a capture: read-only");
    assert.equal(app.run(`canEditMusic(${JSON.stringify(pathOf(a, 0))})`), false);
    assert.equal(app.run(`bundledPath(${JSON.stringify(pathOf(a, 0))})`), true);
  }
});

test("demo albums: the song picked is the song that plays — A, then B, then B again, across the three albums — and its console file comes from the bundle", async () => {
  const app = await player();
  const all = ALBUMS.flatMap(a => a.songs.map((s, i) => ({a, i, p: pathOf(a, i), base: s[1], title: s[0]})));
  const one = ALBUMS.map(a => all.find(x => x.a === a && x.i === 1)); // one song from each album, against every song
  for (const A of one) for (const B of all) for (const x of [A, B, B]) {
    app.run("S.infoFull = ''");
    await pick(app, x.a, x.p);
    assert.doesNotMatch(app.run("S.infoFull || ''"), /couldn't/, x.title + ": no failure said");
    assert.equal(app.run("S.songKey"), x.p, "the open song is the picked one");
    assert.equal(app.run("S.currentPath"), x.p);
    assert.equal(app.run("S.played.at(-1)"), x.p, "play() started the picked song");
    assert.equal(app.run("songTitleOf(S.songKey)"), x.title);
    assert.ok(app.run("S.song.tracks.reduce((n, t) => n + t.notes.length, 0)") > 50, x.title + " has its notes");
  }
  // the console voice: each song's own chip file, its own track in it, straight from the album's folder
  app.run("globalThis.__puts = 0; idbNsfPut = () => { __puts++; }");
  for (const x of all) {
    await pick(app, x.a, x.p);
    const src = j(await app.run("chipSource().then(s => s && ({chip: s.chip, n: s.n, secs: s.secs, bytes: Array.from(s.bytes.subarray(0, 64)), len: s.bytes.length}))"));
    assert.ok(src, x.title + ": a console file resolves (" + JSON.stringify(app.run("chip.fail && chip.fail.why")) + ")");
    assert.equal(src.chip, x.a.chip);
    assert.equal(src.n, x.a.chip === "spc" ? 1 : x.i + 1, "its own track in the file");
    const disk = readFileSync(path.join(root, x.a.dir, x.a.file(x.base)));
    assert.equal(src.len, disk.length);
    assert.deepEqual(src.bytes, Array.from(disk.subarray(0, 64)), "the bundled file's own bytes");
    assert.ok(src.secs > 10 && src.secs < 91);
  }
  assert.equal(app.run("__puts"), 0, "no device copy of a bundled console file: a rebuilt album never plays a stale one");
  assert.deepEqual(drafts(app), [], "playing them wrote no song card");
  assert.equal(app.run("S.currentPath && gameOfPath(playerGames(), S.currentPath).artist"), "Night Roll");
});

test("demo albums: an install that already has imports gets them once; an album the user imported himself is listed once, as his", async () => {
  const stub = (t, order) => JSON.stringify({capture: true, title: t, order, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]});
  const storage = {};
  for (let i = 1; i <= 40; i++) storage["ff1roll-draft-albums/snes/wild-guns/track-" + String(i).padStart(2, "0") + ".mid"] = stub("Stage " + i, i);
  ["Graveyard", "Ambush", "Threnody"].forEach((t, i) => { storage["ff1roll-draft-albums/nes/lantern-keep/track-0" + (i + 1) + ".mid"] = stub(t, i + 1); }); // the same zip, imported on this device
  const app = await player(storage);
  const before = Object.keys(storage).sort();
  assert.deepEqual(drafts(app), before);
  const games = j(app.run("playerGames().map(g => ({id: g.id, title: g.title, system: g.system, n: g.songs.length}))"));
  assert.deepEqual(games, [
    {id: "pub:Glass Meridian", title: "Glass Meridian", system: "SNES", n: 3},
    {id: "loc:nes/lantern-keep", title: "Lantern Keep", system: "NES", n: 3},
    {id: "pub:Pocket Tides", title: "Pocket Tides", system: "Game Boy", n: 3},
    {id: "pub:Starters", title: "Starters", system: "", n: 4},
    {id: "loc:snes/wild-guns", title: "Wild Guns", system: "SNES", n: 40},
  ]);
  // a second launch's catalog changes nothing: still once each, still no new card
  await app.run("initCatalog()");
  assert.deepEqual(j(app.run("playerGames().map(g => g.title)")), games.map(g => g.title));
  await pick(app, ALBUMS[1], pathOf(ALBUMS[1], 0));
  assert.equal(app.run("S.played.at(-1)"), pathOf(ALBUMS[1], 0));
  assert.deepEqual(drafts(app), before, "his own cards, none added");
  // his own import in that folder keeps its own record for the console voice: the bundled album's info is not read for it
  const k = "albums/nes/lantern-keep/track-01.mid";
  app.run("globalThis.__asked = []; idbNsfGet = async slug => { __asked.push(slug); return null; }");
  await app.run(`(() => { const g = playerGames().find(x => x.id === "loc:nes/lantern-keep"); return playerQueueStart(g.songs, 0); })()`);
  assert.equal(app.run("S.songKey"), k);
  await app.run("chipSource()");
  assert.deepEqual(j(app.run("__asked")), ["lantern-keep"]);
  // removed, the bundled album is back
  app.run(`playerRemoveGame(playerGames().find(x => x.id === "loc:nes/lantern-keep"))`);
  assert.ok(j(app.run("playerGames().map(g => g.id)")).includes("pub:Lantern Keep"));
});

// Josh, 2026-12-03: his own albums under NES / Game Boy / SNES "might look sketchy" as fake games — one house section,
// "Night Roll Originals", last; the Starters stay under Other.
test("demo albums: By system lists them in the Night Roll Originals section, last — its own chip, an albums count, a fold that is remembered by a fixed id; a console search finds them there; imports sit above it", async () => {
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const view = a => ({
    heads: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssys").map(h => [h.textContent, h.getAttribute("aria-expanded")]); })()`)),
    rows: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrow").map(r => [find(r, "psrowtitle")[0].textContent, find(r, "psrowmeta")[0].textContent]); })()`)),
    tap: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pssys").find(h => h.textContent.startsWith(${JSON.stringify(label)})).click(); })()`),
    chips: () => j(a.run(`(() => { ${walk} const bar = find(document.getElementById("playerbody"), "psjump")[0]; return {shown: bar.style.display !== "none", chips: find(bar, "psjumpchip").map(c => [c.textContent, c.getAttribute("aria-label")])}; })()`)),
    jump: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psjumpchip").find(c => c.textContent === ${JSON.stringify(label)}).click(); })()`),
  });
  const open = a => a.run('S.currentPath = null; S.player.search = ""; S.player.libGame = null; playerSetBySystem(true); playerSheetOpen("library")');
  const OURS = [["Glass Meridian", "Night Roll · SNES sound · 3 songs"], ["Lantern Keep", "Night Roll · NES sound · 3 songs"], ["Pocket Tides", "Night Roll · Game Boy sound · 3 songs"]];
  // an empty library: Other (the Starters) and the house section
  const app = await player(); open(app);
  const v = view(app);
  assert.deepEqual(v.heads(), [["Other · 1 game", "true"], ["Night Roll Originals · 3 albums", "true"]]);
  assert.deepEqual(v.rows(), [["Starters", "4 songs"], ...OURS]);
  assert.deepEqual(v.chips(), {shown: true, chips: [["Other", "Jump to Other"], ["Originals", "Jump to Night Roll Originals"]]});
  v.tap("Night Roll Originals");
  assert.deepEqual(v.heads()[1], ["Night Roll Originals · 3 albums", "false"]);
  assert.deepEqual(v.rows(), [["Starters", "4 songs"]]);
  assert.equal(app.run('localStorage.getItem("nr-player-folded")'), '["originals"]', "the fold's key is the fixed id, not the wording");
  app.run("S.player.folded = []; playerPrefsLoad()");
  assert.deepEqual(j(app.run("S.player.folded")), ["originals"], "and it loads back");
  v.jump("Originals");
  assert.deepEqual(v.heads()[1], ["Night Roll Originals · 3 albums", "true"], "its chip unfolds it");
  v.tap("Night Roll Originals");
  // a console's name finds its album, in the house section, whatever is folded
  app.run('S.player.search = "nes"; playerSheetRender()');
  assert.deepEqual(v.heads().map(h => h[0]), ["Night Roll Originals · 1 album"]);
  assert.deepEqual(v.rows(), [OURS[1]]);
  // the playing album's section opens when the Library is come back to
  app.run(`S.player.search = ""; S.currentPath = ${JSON.stringify(pathOf(ALBUMS[0], 0))}; playerSheetOpen("library")`);
  assert.deepEqual(v.heads()[1], ["Night Roll Originals · 3 albums", "true"]);
  // A–Z: one list, the same lines
  app.run('S.currentPath = null; playerSetBySystem(false); playerSheetRender()');
  assert.deepEqual(v.rows(), [OURS[0], OURS[1], OURS[2], ["Starters", "4 songs"]]);
  // with imports: the systems first, the house section last; his own import of Lantern Keep is an NES game of his
  const stub = (t, order) => JSON.stringify({capture: true, title: t, order, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]});
  const storage = {"ff1roll-draft-albums/snes/wild-guns/track-01.mid": stub("Stage 1", 1), "ff1roll-draft-albums/nes/lantern-keep/track-01.mid": stub("Graveyard", 1)};
  const mine = await player(storage); open(mine);
  const v2 = view(mine);
  assert.deepEqual(v2.heads().map(h => h[0]), ["NES · 1 game", "SNES · 1 game", "Other · 1 game", "Night Roll Originals · 2 albums"]);
  assert.deepEqual(v2.chips().chips.map(c => c[0]), ["NES", "SNES", "Other", "Originals"]);
  assert.deepEqual(v2.rows(), [["Lantern Keep", "NES · 1 song"], ["Wild Guns", "SNES · 1 song"], ["Starters", "4 songs"], OURS[0], OURS[2]]);
  assert.deepEqual(j(mine.run(`playerFilter(playerGames(), "snes").map(g => g.title)`)), ["Glass Meridian", "Wild Guns"]);
});
