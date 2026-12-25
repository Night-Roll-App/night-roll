// tests/player-demo-albums.test.mjs — Night Roll's own three albums in the Retro Player's default library (Josh,
// 2026-12-03: "Get my music out there"): Lantern Keep, Pocket Tides, Glass Meridian, written by
// tools/demo-albums/bundle.mjs into albums/originals/. Read from the real files as the app's bundle serves them (no
// network): listed in the Night Roll Originals section, in album order, never a song card in localStorage; the song
// picked is the song that plays; and each one plays exactly as Night Roll plays Josh's own song — the same bytes, the
// same voice on every track and note, the same track volumes and mutes, the same loop and level (Josh, 2026-12-03:
// "I was expecting to hear the exact same stuff that I hear in Night Roll"; the first build's chip files were not).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createApp } from "./harness.mjs";
import { voicesUsed, soundfontFiles } from "../tools/demo-albums/voices.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const j = x => JSON.parse(JSON.stringify(x));
// songs: [title, file name, the source song under albums/compositions/ (read only)]
const ALBUMS = [
  {title: "Lantern Keep", dir: "albums/originals/lantern-keep/",
    songs: [["Graveyard", "graveyard", "nightroll/graveyard-2"], ["Ambush", "ambush", "nightroll/ambush"], ["Threnody", "threnody", "threnody"]]},
  {title: "Pocket Tides", dir: "albums/originals/pocket-tides/",
    songs: [["Carnival", "carnival", "nightroll/carnival"], ["Borrowed Tears", "borrowed-tears", "nightroll/borrowed-tears"], ["Threnody II", "threnody-ii", "nightroll/threnody-2"]]},
  {title: "Glass Meridian", dir: "albums/originals/glass-meridian/",
    songs: [["Blades Under a Red Moon", "blades-under-a-red-moon", "nightroll/blades-under-a-red-moon"], ["Baseball Beach Song", "baseball-beach-song", "CM6-G7b9"], ["Night Black", "night-black", "nightroll/night-black"]]},
];
const DIRS = ["albums/starters/", ...ALBUMS.map(a => a.dir)];
const pathOf = (a, i) => a.dir + a.songs[i][1] + ".mid";

// the bundle: the checkout's files, with the manifest cut to what tools/package.mjs ships; the network fails
function bundleFetch(whole) { // whole: the checkout as the site serves it (Night Roll itself), not the packaged bundle
  return async u => {
    const url = String(u).split("?")[0];
    if (/^[a-z]+:/i.test(url)) throw new TypeError("Load failed");
    const f = path.join(root, url);
    if (!existsSync(f)) return {ok: false, status: 404, text: async () => "", json: async () => null, arrayBuffer: async () => new ArrayBuffer(0)};
    let b = readFileSync(f);
    if (url === "albums/manifest.json" && !whole) b = Buffer.from(JSON.stringify(JSON.parse(b.toString("utf8")).filter(a => a.songs.length && a.songs.every(s => DIRS.some(d => s.path.startsWith(d))))));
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

test("demo albums: the files on disk are what the bundle needs (album.json, each song and its sound annotations) and no console file", () => {
  for (const a of ALBUMS) {
    const meta = JSON.parse(readFileSync(path.join(root, a.dir, "album.json"), "utf8"));
    assert.equal(meta.title, a.title);
    assert.equal(meta.artist, "Night Roll");
    assert.equal(meta.composer, "Josh Cough");
    assert.equal(meta.nsf, undefined, "no console file: the synth plays these, as Night Roll does");
    assert.deepEqual(Object.keys(meta.tracks).sort(), a.songs.map(s => s[1]).sort());
    a.songs.forEach(([title, base], i) => {
      assert.equal(meta.tracks[base].track, i + 1, base + " keeps its place in the album");
      assert.equal(meta.songs[base], title);
      assert.ok(existsSync(path.join(root, a.dir, base + ".mid")), base + ".mid");
      assert.ok(existsSync(path.join(root, a.dir, base + ".rollnotes.json")), base + ".rollnotes.json");
    });
    for (const f of readdirSync(path.join(root, a.dir))) assert.match(f, /^album\.json$|\.mid$|\.rollnotes\.json$/, a.dir + f + ": no chip file, nothing else");
  }
  const starters = JSON.parse(readFileSync(path.join(root, "albums/starters/album.json"), "utf8"));
  assert.deepEqual(Object.keys(starters.composers).sort(), Object.keys(starters.songs).sort(), "every starter names its composer");
});

// The bundled copy against Josh's own file (albums/compositions/, read only). A rebuilt song changes both together
// (tools/demo-albums/bundle.mjs); app-player's check-release.sh pins the same nine SHA-256s.
test("demo albums: each song is Josh's own .mid byte for byte, with every annotation that decides its sound and none of his analysis", () => {
  const sha = f => createHash("sha256").update(readFileSync(f)).digest("hex");
  const SOUND = ["track", "tempo", "timesig", "loop", "lane", "pickup"];
  for (const a of ALBUMS) for (const [title, base, src] of a.songs) {
    assert.equal(sha(path.join(root, a.dir, base + ".mid")), sha(path.join(root, "albums/compositions", src + ".mid")), title + ": the same bytes as his song");
    const mine = JSON.parse(readFileSync(path.join(root, a.dir, base + ".rollnotes.json"), "utf8"));
    const his = JSON.parse(readFileSync(path.join(root, "albums/compositions", src + ".rollnotes.json"), "utf8")).notes.filter(n => SOUND.includes(n.type));
    assert.deepEqual(mine.origin, {kind: "starter"}, "part of the app: read-only");
    assert.ok(mine.notes.every(n => SOUND.includes(n.type)), title + ": no key, chord, section or note of his is copied");
    assert.equal(mine.notes.length, his.length);
    his.forEach((n, i) => {
      if (typeof n.voice === "string" && /^(game|sf2):/.test(n.voice)) { assert.deepEqual(mine.notes[i], {...n, voice: "sf-abass"}, title + ": a game's sample cannot ship: the track plays its measured stand-in; the rest of the line is his"); assert.equal(n.track, "triangle"); }
      else assert.deepEqual(mine.notes[i], n, title + ": " + n.type + " copied whole");
    });
  }
  // the strings he wrote Threnody on (his report: "threnody is not using string instruments like it should")
  const voiceOf = (a, base, track) => JSON.parse(readFileSync(path.join(root, a.dir, base + ".rollnotes.json"), "utf8")).notes.find(n => n.type === "track" && n.track === track).voice;
  assert.equal(voiceOf(ALBUMS[0], "threnody", "violin 1"), "sf-violin");
  assert.equal(voiceOf(ALBUMS[0], "threnody", "violin 2"), "sf-violin");
  assert.equal(voiceOf(ALBUMS[0], "threnody", "cello"), "sf-cello");
  assert.equal(voiceOf(ALBUMS[1], "threnody-ii", "cello"), "sf-cello");
  // every sampled voice the bundled albums name has its file, and its family is the one the app's table says
  const used = voicesUsed(DIRS.map(d => d.slice(0, -1)));
  assert.deepEqual(used.map(v => [v.voice, v.file]), [["sf-abass", "acoustic_bass"], ["sf-piano", "acoustic_grand_piano"], ["sf-cello", "cello"], ["sf-contrabass", "contrabass"], ["sf-tuba", "tuba"], ["sf-violin", "violin"]]);
  assert.equal(soundfontFiles()["sf-violin"], "violin");
  for (const v of used) assert.ok(existsSync(path.join(root, "vendor/soundfonts", v.file + ".json")), v.file + ".json");
  const notice = readFileSync(path.join(root, "vendor/soundfonts/LICENSE.md"), "utf8");
  for (const w of ["FluidR3_GM", "Frank Wen", "midi-js-soundfonts", "Benjamin Gleitzman", "I hereby release Fluid under the MIT license", "Copyright (c) 2000-2002, 2008 Frank Wen", "Permission is hereby granted, free of charge", "Changes:"]) assert.ok(notice.includes(w), "the samples' notice names " + w);
});

// The proof of "the exact same stuff that I hear in Night Roll": Night Roll (the web edition, his own file) and the
// Retro Player (the packaged bundle's copy) run the same synth (src/audio/ has no edition switch), so the same sound
// plan in is the same sound out. The plan is everything scheduleNote reads: per track its voice, volume, pan, whether
// it is heard, its level and drum kit; per note its tick, length, key, velocity, voice and time in seconds; the loop;
// the song level. Before this, the same nine songs were chip files: on Ambush the noise channel sat 2.9 LU under the
// pitched channels where his mix has the drums 9.3 LU under (6.4 LU too loud); Threnody's violins and cello were two
// pulse waves and a triangle; the SNES album's every track was one of three made-up sine instruments.
const PLAN = `(() => ({ppq: S.song.ppq, tempos: S.song.tempos, loop: currentLoop(), synth: synthLevelNow(), console: chipActive(),
  tracks: S.song.tracks.map((t, ti) => ({name: t.name, voice: trackVoice(ti), vol: trackVol(ti), pan: trackPan(ti), heard: trackAudible(ti), level: trackLevelVal(ti), drums: trackIsDrums(ti),
    notes: t.notes.map(n => [n.t, n.d, n.p, n.v, noteVoice(ti, n), Math.round(tickToSec(S.song, n.t) * 1e6), Math.round(tickToSec(S.song, n.t + n.d) * 1e6)])}))}))()`;
test("demo albums: every song plays in the Retro Player exactly as Night Roll plays Josh's own file — the same voice, volume and level on every track and note", async () => {
  const daw = await createApp();
  daw.context.fetch = bundleFetch(true);
  for (let i = 0; i < 400 && !daw.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5)); // the launch's own song first: a load racing it loses
  await new Promise(r => setTimeout(r, 50));
  const ret = await player();
  let notes = 0;
  for (const a of ALBUMS) for (const [title, base, src] of a.songs) {
    await daw.run(`loadSong(${JSON.stringify("albums/compositions/" + src + ".mid")})`);
    assert.equal(daw.run("S.songKey"), "albums/compositions/" + src + ".mid", title + ": his own song is open in Night Roll");
    const lines = app => app.run("S.rollnotes.filter(n => n.trackdir).length");
    const want = JSON.parse(readFileSync(path.join(root, a.dir, base + ".rollnotes.json"), "utf8")).notes.length;
    const settled = async app => { for (let i = 0; i < 400 && app.run("S.rollnotes.length") < want; i++) await new Promise(r => setTimeout(r, 5)); }; // the annotations land after the notes
    await settled(daw);
    daw.run("applyLevels()");
    const his = j(daw.run(PLAN));
    assert.equal(daw.run("S.songKey"), "albums/compositions/" + src + ".mid");
    assert.equal(lines(daw), JSON.parse(readFileSync(path.join(root, "albums/compositions", src + ".rollnotes.json"), "utf8")).notes.filter(n => n.type === "track").length, title + ": his track lines are read");
    await pick(ret, a, a.dir + base + ".mid");
    assert.equal(ret.run("S.songKey"), a.dir + base + ".mid");
    await settled(ret);
    assert.equal(ret.run("S.rollnotes.length"), want, title + ": the bundled annotations are read, all of them");
    assert.equal(lines(ret), lines(daw), title + ": as many track lines as his");
    ret.run("applyLevels()");
    const ours = j(ret.run(PLAN));
    assert.ok(his.tracks.length >= 2 && his.tracks.every(t => t.voice), title + ": the plan read his tracks");
    // the one difference, said in album.json: a voice sampled from a game file cannot ship; that track plays its stand-in
    const leftOut = (JSON.parse(readFileSync(path.join(root, a.dir, "album.json"), "utf8")).voicesLeftOut || []).filter(v => v.song === base && v.kind === "game" && v.plays === "sf-abass").map(v => v.track);
    assert.deepEqual(leftOut, title === "Ambush" ? ["triangle"] : [], title + ": voices left out");
    for (const name of leftOut) {
      const h = his.tracks.find(t => t.name === name), o = ours.tracks.find(t => t.name === name);
      assert.match(h.voice, /^game:/);
      assert.equal(o.voice, "sf-abass", "the stand-in: the closest shippable voice by measurement (bundle.mjs STAND_INS)");
      assert.equal(ret.run(`sfFileFor(${JSON.stringify(o.voice)})`), "acoustic_bass");
      for (const t of [h, o]) { t.voice = "*"; t.notes.forEach(n => { n[4] = "*"; }); }
    }
    assert.deepEqual(ours, his, title + ": the same sound plan");
    assert.equal(ours.console, false, title + ": no console emulation");
    assert.equal(ours.synth, 0.55, "the synth's own level, as in Night Roll");
    assert.equal(ret.run(`isCaptureKey(${JSON.stringify(a.dir + base + ".mid")})`), false);
    assert.equal(j(await ret.run("chipSource()")), null, title + ": no console file is looked for");
    notes += ours.tracks.reduce((n, t) => n + t.notes.length, 0);
  }
  assert.ok(notes > 4000, "all nine songs compared (" + notes + " notes)");
  // his report, as numbers: Threnody's three tracks are strings, at his levels
  await pick(ret, ALBUMS[0], ALBUMS[0].dir + "threnody.mid");
  assert.deepEqual(j(ret.run(PLAN)).tracks.map(t => [t.name, t.voice, t.vol, t.heard]), [["violin 1", "sf-violin", 1, true], ["violin 2", "sf-violin", 1, true], ["cello", "sf-cello", 1, true]]);
  assert.deepEqual(j(ret.run(`S.song.tracks.map((t, ti) => sfFileFor(trackVoice(ti)))`)), ["violin", "violin", "cello"], "the sample sets Night Roll plays them from");
  // Ambush's and Graveyard's drums are the synth's kit at the song's own velocities, under the same level as every other track
  for (const base of ["ambush", "graveyard"]) {
    await pick(ret, ALBUMS[0], ALBUMS[0].dir + base + ".mid");
    const p = j(ret.run(PLAN)), d = p.tracks.find(t => t.drums);
    assert.ok(d && d.heard && d.vol === 1, base + ": one drum track, at its own volume");
    assert.ok(p.tracks.every(t => t.level === d.level || t.vol !== 1), base + ": drums and pitched tracks share one level");
  }
});

test("demo albums: a fresh library lists the three albums and their nine songs under their systems, in album order, and writes no song card", async () => {
  const app = await player();
  const games = j(app.run("playerGames().map(g => ({id: g.id, title: g.title, system: g.system, house: g.house, artist: g.artist, local: g.local, songs: g.songs, effects: g.effects.length}))"));
  assert.deepEqual(games.map(g => g.title), ["Glass Meridian", "Lantern Keep", "Pocket Tides", "Starters"]);
  for (const a of ALBUMS) {
    const g = games.find(x => x.title === a.title);
    assert.equal(g.id, "pub:" + a.title);
    assert.equal(g.system, "", "no console's: his songs, played by the synth");
    assert.equal(g.house, true);
    assert.equal(g.artist, "Night Roll");
    assert.equal(g.local, false, "part of the app, like the Starters: nothing to remove, nothing stored");
    assert.deepEqual(g.songs, a.songs.map(([t], i) => [t, pathOf(a, i)]), a.title + ": its songs, in album order");
    assert.equal(g.effects, 0);
    assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === ${JSON.stringify(a.title)}), false, true)`), "Night Roll · 3 songs");
    assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === ${JSON.stringify(a.title)}), false)`), "Night Roll · 3 songs", "the list's line names no console");
  }
  assert.equal(games.reduce((n, g) => n + (g.title === "Starters" ? 0 : g.songs.length), 0), 9);
  assert.deepEqual(j(app.run("playerBySystem(playerGames()).map(s => [s.label, s.games.map(g => g.title)])")),
    [["Other", ["Starters"]], ["Night Roll Originals", ["Glass Meridian", "Lantern Keep", "Pocket Tides"]]], "his albums in the house section, not under the systems; the Starters where they were");
  assert.equal(app.run(`playerGameMeta(playerGames().find(x => x.title === "Starters"), false)`), "4 songs", "the Starters' line is unchanged");
  for (const q of ["snes", "nes", "gb"]) assert.deepEqual(j(app.run(`playerFilter(playerGames(), ${JSON.stringify(q)}).map(g => g.title)`)), [], q + ": they are no console's games");
  assert.deepEqual(j(app.run(`playerFilter(playerGames(), "originals").map(g => g.title)`)), ["Glass Meridian", "Lantern Keep", "Pocket Tides"]);
  assert.deepEqual(drafts(app), [], "no song card in localStorage");
  for (const a of ALBUMS) {
    assert.equal(app.run(`isCaptureKey(${JSON.stringify(pathOf(a, 0))})`), false);
    assert.equal(app.run(`originOf(${JSON.stringify(pathOf(a, 0))})`), "starter", "part of the app: read-only");
    assert.equal(app.run(`canEditMusic(${JSON.stringify(pathOf(a, 0))})`), false);
    assert.equal(app.run(`bundledPath(${JSON.stringify(pathOf(a, 0))})`), true);
  }
});

test("demo albums: the song picked is the song that plays — A, then B, then B again, across the three albums — and nothing is stored", async () => {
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
    assert.equal(app.run("S.songKey && canEditMusic(S.songKey)"), false);
  }
  assert.deepEqual(drafts(app), [], "playing them wrote no song card");
  assert.equal(app.run("S.currentPath && gameOfPath(playerGames(), S.currentPath).artist"), "Night Roll");
});

test("demo albums: an install that already has imports gets them once, and keeps its own imports beside them (a chip album of the same name is a different thing)", async () => {
  const stub = (t, order) => JSON.stringify({capture: true, title: t, order, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]});
  const storage = {};
  for (let i = 1; i <= 40; i++) storage["ff1roll-draft-albums/snes/wild-guns/track-" + String(i).padStart(2, "0") + ".mid"] = stub("Stage " + i, i);
  ["Graveyard", "Ambush", "Threnody"].forEach((t, i) => { storage["ff1roll-draft-albums/nes/lantern-keep/track-0" + (i + 1) + ".mid"] = stub(t, i + 1); }); // the demo videos' NES file, imported on this device
  const app = await player(storage);
  const before = Object.keys(storage).sort();
  assert.deepEqual(drafts(app), before);
  const games = j(app.run("playerGames().map(g => ({id: g.id, title: g.title, system: g.system, n: g.songs.length}))"));
  assert.deepEqual(games.slice().sort((x, y) => x.id.localeCompare(y.id)), [
    {id: "loc:nes/lantern-keep", title: "Lantern Keep", system: "NES", n: 3},
    {id: "loc:snes/wild-guns", title: "Wild Guns", system: "SNES", n: 40},
    {id: "pub:Glass Meridian", title: "Glass Meridian", system: "", n: 3},
    {id: "pub:Lantern Keep", title: "Lantern Keep", system: "", n: 3},
    {id: "pub:Pocket Tides", title: "Pocket Tides", system: "", n: 3},
    {id: "pub:Starters", title: "Starters", system: "", n: 4},
  ]);
  // a second launch's catalog changes nothing: still once each, still no new card
  await app.run("initCatalog()");
  assert.deepEqual(j(app.run("playerGames().map(g => g.id)")), games.map(g => g.id));
  await pick(app, ALBUMS[1], pathOf(ALBUMS[1], 0));
  assert.equal(app.run("S.played.at(-1)"), pathOf(ALBUMS[1], 0));
  assert.deepEqual(drafts(app), before, "his own cards, none added");
});

// Josh, 2026-12-03: his own albums under NES / Game Boy / SNES "might look sketchy" as fake games — one house section,
// "Night Roll Originals", last; the Starters stay under Other.
test("demo albums: By system lists them in the Night Roll Originals section, last — its own chip, an albums count, a fold that is remembered by a fixed id; a search for originals finds them; imports sit above it", async () => {
  const walk = `const find = (root, cls) => { const out = []; const w = el => { if (!el || !el.classList) return; if (String(el.className || "").split(" ").includes(cls) || el.classList.contains(cls)) out.push(el); for (const c of el.children || []) w(c); }; w(root); return out; };`;
  const view = a => ({
    heads: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "pssys").map(h => [h.textContent, h.getAttribute("aria-expanded")]); })()`)),
    rows: () => j(a.run(`(() => { ${walk} return find(document.getElementById("playerbody"), "psrow").map(r => [find(r, "psrowtitle")[0].textContent, find(r, "psrowmeta")[0].textContent]); })()`)),
    tap: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "pssys").find(h => h.textContent.startsWith(${JSON.stringify(label)})).click(); })()`),
    chips: () => j(a.run(`(() => { ${walk} const bar = find(document.getElementById("playerbody"), "psjump")[0]; return {shown: bar.style.display !== "none", chips: find(bar, "psjumpchip").map(c => [c.textContent, c.getAttribute("aria-label")])}; })()`)),
    jump: label => a.run(`(() => { ${walk} find(document.getElementById("playerbody"), "psjumpchip").find(c => c.textContent === ${JSON.stringify(label)}).click(); })()`),
  });
  const open = a => a.run('S.currentPath = null; S.player.search = ""; S.player.libGame = null; playerSetBySystem(true); playerSheetOpen("library")');
  const OURS = [["Glass Meridian", "Night Roll · 3 songs"], ["Lantern Keep", "Night Roll · 3 songs"], ["Pocket Tides", "Night Roll · 3 songs"]];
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
  // "originals" finds the section's albums, whatever is folded; an album's own name finds it there
  app.run('S.player.search = "originals"; playerSheetRender()');
  assert.deepEqual(v.heads().map(h => h[0]), ["Night Roll Originals · 3 albums"]);
  assert.deepEqual(v.rows(), OURS);
  app.run('S.player.search = "lantern"; playerSheetRender()');
  assert.deepEqual(v.heads().map(h => h[0]), ["Night Roll Originals · 1 album"]);
  assert.deepEqual(v.rows(), [OURS[1]]);
  // the playing album's section opens when the Library is come back to
  app.run(`S.player.search = ""; S.currentPath = ${JSON.stringify(pathOf(ALBUMS[0], 0))}; playerSheetOpen("library")`);
  assert.deepEqual(v.heads()[1], ["Night Roll Originals · 3 albums", "true"]);
  // A–Z: one list, the same lines
  app.run('S.currentPath = null; playerSetBySystem(false); playerSheetRender()');
  assert.deepEqual(v.rows(), [OURS[0], OURS[1], OURS[2], ["Starters", "4 songs"]]);
  // with imports: the systems first, the house section last; an NES file of the same name he imported is an NES game of his
  const stub = (t, order) => JSON.stringify({capture: true, title: t, order, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]});
  const storage = {"ff1roll-draft-albums/snes/wild-guns/track-01.mid": stub("Stage 1", 1), "ff1roll-draft-albums/nes/lantern-keep/track-01.mid": stub("Graveyard", 1)};
  const mine = await player(storage); open(mine);
  const v2 = view(mine);
  assert.deepEqual(v2.heads().map(h => h[0]), ["NES · 1 game", "SNES · 1 game", "Other · 1 game", "Night Roll Originals · 3 albums"]);
  assert.deepEqual(v2.chips().chips.map(c => c[0]), ["NES", "SNES", "Other", "Originals"]);
  assert.deepEqual(v2.rows(), [["Lantern Keep", "NES · 1 song"], ["Wild Guns", "SNES · 1 song"], ["Starters", "4 songs"], ...OURS]);
  assert.deepEqual(j(mine.run(`playerFilter(playerGames(), "snes").map(g => g.title)`)), ["Wild Guns"]);
});
