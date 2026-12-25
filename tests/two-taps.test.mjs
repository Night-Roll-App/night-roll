// tests/two-taps.test.mjs — a music file tapped in Files or sent from a share sheet plays by itself (to-do #2970,
// retro-player#30): the first song starts as soon as it is in and the rest join Up next, the import screen goes, the game
// stands on top of the Library; the same file again makes no double; a file that cannot play says so in plain words; a
// zip built to do harm does none. The songs' capture is a stand-in here; each file type end to end, through the real
// chip readers in a real browser, is tests/e2e/two-taps.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync, gzipSync, inflateRawSync } from "node:zlib";
import { createApp } from "./harness.mjs";
import { unzip, inflateRaw, zipEntries, zipTrap, zipUnpacked } from "../src/import/zip.js";
import { inflateVGM } from "../tools/vgm/vgm.mjs";
import { makeTestNSF } from "../tools/nsf/make-test-nsf.mjs";
import { makeTestPSF, makePSF } from "../tools/psx/make-test-seq.mjs";
import { readFileSync } from "node:fs";
import { zipOf } from "./helpers/zip-of.mjs";

const j = v => JSON.parse(JSON.stringify(v));
const flush = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

// the player with a stand-in capture: song n of a game comes in when the test lets it (__let), playing is written down
const handApp = async (opts = {}) => {
  const app = await createApp({edition: "player", ...opts});
  app.run(`__done = []; __played = []; __gates = {}; __hold = false; __opened = [];
    impSrcPut = async () => true; impSrcGet = async () => null; impSrcDelete = async () => true; impProgPut = async () => true; impProgGet = async () => ({});
    __row = t => ({name: {value: t}, st: {textContent: "", title: ""}, el: {dataset: {}}, ic: {textContent: ""}, open: {style: {}}, cap: {}});
    openChipAlbum = async a => { __opened.push(a.label);
      S.nsfSess = {chip: "nsf", files: [{name: a.label + ".nsf"}], trackList: a.titles.map((t, i) => ({n: i + 1, title: t})), rows: [null, ...a.titles.map(__row)]};
      document.getElementById("impslug").value = a.label; return true; };
    impCapture = async (n, api, i) => { const slug = slugify(document.getElementById("impslug").value), id = slug + " " + n;
      if (__hold) await new Promise(r => { __gates[id] = r; });
      const key = "albums/nes/" + slug + "/song-" + n + ".mid", t = S.nsfSess.trackList[n - 1].title;
      songLS.setItem(draftStoreKey(key), JSON.stringify({capture: true, title: t, order: n, src: S.nsfSess.files[0].name + "#" + n, ppq: 96, timesig: [4, 4], tempos: [], tracks: [], ...(/^noise/.test(t) ? {effectUser: true} : {})}));
      S.nsfSess.rows[n].key = key; api.update(i, {st: "done", pct: 1, key}); return true; };
    impHasNotes = () => true;
    albumPlayIdx = async i => { const r = S.albumRun; r.idx = i; S.currentPath = r.list[i][1]; __played.push(S.currentPath.split("/").slice(2).join("/")); S.playing = true; };
    __let = id => { const g = __gates[id]; delete __gates[id]; g(); };
    __game = (label, titles, more) => ({kind: "nsf", label, count: titles.length, titles, files: [], m3us: [], ...(more || {})});
    __hand = (...games) => { S.impPlayIn = true; const p = impQueueRun(games, openChipAlbum); S.impPlayIn = false; return p; };`);
  return app;
};
const shell = `window.Capacitor = {isNativePlatform: () => true, Plugins: {Import: {done: async a => { __done.push(a.batch); }}}};`;
const screenOn = app => app.run('document.getElementById("importsheet").classList.contains("on")');
const over = async (app, expr) => {
  let done = false, err;
  app.run(expr).then(() => { done = true; }, e => { done = true; err = e; });
  for (let i = 0; i < 3000 && !done; i++) { await new Promise(r => setImmediate(r)); app.tick(5); }
  if (err) throw err;
  assert.ok(done, "ended: " + expr);
  await flush();
};
const TREE = "const __walk = (el, out = []) => { for (const c of (el && el.children) || []) if (c && typeof c === 'object') { out.push(c); __walk(c, out); } return out; };";
const library = app => j(app.run("(() => { " + TREE + ` S.player.tab = "library"; S.player.libGame = null; playerSheetRender();
  return __walk(__walk(document.getElementById("playerbody")).find(e => e.id === "playerlist")).map(e => { const c = String(e.className || "").split(" "); return c[0] === "pshead" ? "# " + e.textContent : c[0] === "psrow" ? __walk(e).filter(x => x.className === "psrowtitle").map(x => x.textContent)[0] : ""; }).filter(Boolean); })()`));

test("handed over: the first song plays as soon as it is in, the import screen goes, the others join Up next in the game's order while they come in", async () => {
  const app = await handApp();
  app.run("__hold = true; __p = __hand(__game('Axe Quest', ['One', 'Two', 'Three']))");
  await flush();
  assert.equal(screenOn(app), true, "the import shows itself until there is something to hear");
  assert.deepEqual(j(app.run("__played")), []);
  app.run("__let('axe-quest 1')"); await flush();
  assert.deepEqual(j(app.run("__played")), ["axe-quest/song-1.mid"], "one song in: it plays");
  assert.equal(screenOn(app), false, "and the player is what he sees");
  app.run("__let('axe-quest 2')"); await flush(); app.run("__let('axe-quest 3')");
  await over(app, "__p");
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["One", "Two", "Three"]);
  assert.equal(app.run("S.albumRun.idx"), 0, "the playing song keeps its place");
  assert.equal(app.run("__played.length"), 1, "nothing starts twice");
  assert.equal(app.run("S.infoFull"), "Axe Quest is in your Library");
});

test("handed over: a noise at the start of a set is not the first song; a picked file still waits for its Play button", async () => {
  const app = await handApp();
  await over(app, "__hand(__game('Bat Cave', ['noise 1', 'Theme', 'Boss']))");
  assert.deepEqual(j(app.run("__played")), ["bat-cave/song-2.mid"]);
  await over(app, "impQueueRun([__game('Cat Town', ['Theme'])], openChipAlbum)");
  assert.equal(app.run("__played.length"), 1, "＋ Import does not play by itself");
  assert.equal(screenOn(app), true);
});

test("handed over while something plays: the new one takes over; one that cannot be read leaves the music on and says why", async () => {
  const app = await handApp();
  await over(app, "__hand(__game('First Game', ['A', 'B']))");
  app.context.__bad = new Blob([new Uint8Array(300)]);
  app.run(shell + "fetch = async () => ({ok: true, status: 200, blob: async () => __bad});");
  await over(app, "nativeIncoming({batch: 'b1-A', handed: true, files: [{name: 'bad.nsf', path: 'bad.nsf', url: 'x/bad.nsf', size: 300}]})");
  assert.equal(app.run("S.playing"), true, "the music plays on");
  assert.equal(screenOn(app), true);
  assert.equal(app.run("S.impQueue.albums[0].msg"), "Damaged, or not the kind of file its name says, so it can't be played. Try getting the file again.");
  assert.deepEqual(j(app.run("__done")).slice(0, 1), ["b1-A"], "the shell's copy is let go");
  app.run("impSheetClose()");
  await over(app, "__hand(__game('Second Game', ['C']))");
  assert.equal(app.run("S.currentPath"), "albums/nes/second-game/song-1.mid", "the person asked for this one");
});

test("the same file again: nothing twice, and it plays: a zip known by its key, a loose file by its songs", async () => {
  const app = await handApp();
  await over(app, "__hand(__game('Deep Sea', ['A', 'B'], {zipKey: 'deep.zip|9|aa', part: 0}))");
  const songs = () => app.run("playerGames().filter(g => g.local).reduce((n, g) => n + g.all.length, 0)");
  assert.equal(songs(), 2);
  assert.deepEqual(j(app.run("impZipKnown('deep.zip|9|aa')")), ["albums/nes/deep-sea"]);
  await over(app, "__hand(__game('Deep Sea', ['A', 'B'], {zipKey: 'deep.zip|9|aa', already: true}))");
  assert.equal(songs(), 2); assert.equal(app.run("__played.length"), 2, "taken to it");
  assert.equal(app.run("S.infoFull"), "Deep Sea was already in your Library");
  assert.equal(screenOn(app), false);
  await over(app, "__hand(__game('Deep Sea', ['A', 'B']))");
  assert.equal(songs(), 2); assert.equal(app.run("__played.length"), 3);
  assert.equal(app.run("S.infoFull"), "Deep Sea was already in your Library");
});

test("two hand-overs: the second waits for the first's songs, then plays; a MIDI plays too, and twice makes no double", async () => {
  const app = await handApp();
  app.context.__mid = new Blob([new Uint8Array([0x4d, 0x54, 0x68, 0x64])]);
  app.run(shell + "fetch = async () => ({ok: true, status: 200, blob: async () => __mid}); parseMidi = () => ({ppq: 96, timesig: [4, 4], tempos: [], tracks: []}); __hold = true; __p1 = __hand(__game('Long Game', ['A', 'B']))");
  await flush(); app.run("__let('long-game 1')"); await flush();
  const tune = id => `nativeIncoming({batch: '${id}', handed: true, files: [{name: 'Tune.mid', path: 'Tune.mid', url: 'x/Tune.mid', size: 4}]})`;
  app.run("__p2 = " + tune("b2-B"));
  await flush();
  assert.equal(app.run("__played.length"), 1);
  assert.equal(app.run("S.infoFull"), "Tune.mid plays when Long Game is in");
  app.run("__let('long-game 2')");
  await over(app, "Promise.all([__p1, __p2])");
  assert.equal(app.run("playerGames().find(g => g.title === 'Long Game').songs.length"), 2);
  assert.equal(app.run("S.currentPath"), "local/tune.mid");
  const n = app.run("draftKeys().length");
  await over(app, tune("b3-C"));
  assert.equal(app.run("draftKeys().length"), n, "the same file: the one that is there plays");
  app.context.__mid = new Blob([new Uint8Array([0x4d, 0x54, 0x68, 0x64, 9])]);
  await over(app, tune("b4-D"));
  assert.equal(app.run("draftKeys().length"), n + 1); assert.equal(app.run("S.currentPath"), "local/tune-2.mid", "another file of that name writes over nothing");
});

test("the Library: what came in last stands on top until something newer comes, also after a relaunch; nothing else moves", async () => {
  const draft = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const app = await handApp({storage: {"ff1roll-draft-albums/nes/aaa/a.mid": draft("A"), "ff1roll-draft-albums/nes/zzz/z.mid": draft("Z")}});
  app.run("S.CATALOG = {}; discoverKeptGames = () => []; S.player.libView = 'list'; recentSongs = () => []");
  assert.deepEqual(library(app), ["Aaa", "Zzz"], "nothing was added yet: the list as it always was");
  await over(app, "__hand(__game('Moon Base', ['Theme']))");
  assert.deepEqual(library(app), ["# JUST ADDED", "Moon Base", "# ALL GAMES", "Aaa", "Moon Base", "Zzz"], "on top, and in its place");
  await over(app, "impQueueRun([__game('Bee Hive', ['Theme'])], openChipAlbum)");
  assert.deepEqual(library(app).slice(0, 2), ["# JUST ADDED", "Bee Hive"], "newer, picked with ＋ Import: it takes the place");
  await over(app, "__hand(__game('Moon Base', ['Theme']))");
  assert.deepEqual(library(app).slice(0, 2), ["# JUST ADDED", "Bee Hive"], "Moon Base was in already: not newer");
  app.run("S.player.added = null; playerPrefsLoad()");
  assert.deepEqual(library(app).slice(0, 2), ["# JUST ADDED", "Bee Hive"], "tomorrow too");
  app.run("S.player.search = 'aaa'"); assert.ok(!library(app).includes("# JUST ADDED"), "a search lists its matches only"); app.run("S.player.search = ''");
  await over(app, "impQueueRun(['V', 'W', 'X', 'Y', 'Q'].map(t => __game(t + ' Game', ['Theme'])), openChipAlbum)");
  const l = library(app); assert.equal(l[0], "# JUST ADDED · 5 GAMES"); assert.equal(l.indexOf("# ALL GAMES"), 5, "four of them, the Library stays in sight");
});

test("what cannot play says so in plain words; a list or a library alone says what to pick with it", async () => {
  const app = await handApp();
  const why = files => { app.context.__f = files; return j(app.run("handedWhy(__f).map(c => [c.label, c.failed])")); };
  const nsf = makeTestNSF(), lib = makePSF(new Uint8Array(64), {});
  assert.deepEqual(why([{name: "a.nsf", bytes: nsf}]), []);
  assert.deepEqual(why([{name: "song.m3u", bytes: new Uint8Array(20)}, {name: "a.nsf", bytes: nsf}]), []);
  assert.match(why([{name: "song.m3u", bytes: new Uint8Array(20)}])[0][1], /^This is only the list of song names\. Tap Done, then ＋ Import in the Library/);
  assert.match(why([{name: "Game.psflib", bytes: lib}])[0][1], /^This only holds the sounds its songs share\. Tap Done, then ＋ Import in the Library/);
  assert.deepEqual(why([{name: "x.psf", bytes: makeTestPSF()}]), []);
  for (const e of ["nsf", "nsfe", "gbs", "spc", "vgm", "vgz", "psf", "minipsf"]) assert.match(why([{name: "x." + e, bytes: new Uint8Array(400)}])[0][1], /^Damaged, or not the kind of file/, e);
  assert.match(why([{name: "x.txt", bytes: new Uint8Array(400)}])[0][1], /^Not a kind of game music/);
  // a file too big, one that never arrived: the shell says their names (ImportPlugin makeBatch)
  app.run(shell);
  await over(app, "nativeIncoming({batch: 'b5-E', handed: true, files: [], tooBig: ['huge.vgm'], failed: ['away.spc']})");
  assert.deepEqual(j(app.run("S.impQueue.albums.map(a => [a.label, a.msg])")).sort(), [["away.spc", "Couldn't be copied from where it is. Try again when it has downloaded."], ["huge.vgm", "Too big to be a song (over 64 MB)."]]);
  assert.equal(screenOn(app), true);
});

test("a zip that unpacks to more than it says is given up as it passes that, one that says gigabytes is not unpacked at all, and an honest one is read", async () => {
  const zeros = new Uint8Array(40 * 1024 * 1024), packed = new Uint8Array(deflateRawSync(zeros));
  const r = await unzip(zipOf([["01.nsf", packed, {method: 8, packed: true, usize: 5000}], ["02.nsf", makeTestNSF(), {method: 8}]]));
  assert.deepEqual(r.files.map(f => f.name), ["02.nsf"]); assert.deepEqual(r.skipped, ["01.nsf"]);
  await assert.rejects(inflateRaw(packed, null, 5000), /more than it says/);
  assert.equal((await inflateRaw(packed, null, zeros.length)).length, zeros.length);
  assert.equal((await inflateRaw(packed, inflateRawSync)).length, zeros.length, "a test's own inflater as before");
  // a hundred entries over the same few KB, each said to be 60 MB: six gigabytes out of a file of 50 KB
  const trap = zipOf(Array.from({length: 100}, (_, i) => [i + ".nsf", i ? new Uint8Array(0) : packed, {method: 8, packed: true, usize: 60e6, offset: 0}]));
  assert.equal(zipUnpacked(zipEntries(trap)), 6e9); assert.equal(zipTrap(zipEntries(trap), trap.length), true);
  await assert.rejects(unzip(trap));
  assert.equal(zipTrap([{usize: 3e9, name: "a.psf"}], 4e8), false, "a big honest set is no trap");
  const app = await handApp(); app.context.__z = new Blob([trap]);
  await assert.rejects(async () => { await app.run("zipPickAlbums(__z, 'trap.zip')"); }, e => e.why === "Unpacks to more than 1 GB, too big to import here.");
  await assert.rejects(inflateVGM(new Uint8Array(gzipSync(zeros)), 1e6), /more than a song can hold/);
});

test("a zip whose paths climb out of its folder: the songs land in the Library under their own names, nothing else", async () => {
  const app = await handApp(), nsf = makeTestNSF();
  app.context.__NSF = {...(await import("../tools/nsf/nsf.mjs"))}; app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __NSF})");
  app.context.__z = new Blob([zipOf([["../../../etc/evil.nsf", nsf], ["/var/mobile/evil2.nsf", nsf], ["..\\..\\evil3.nsf", nsf]])]);
  const got = j(await app.run("zipPickAlbums(__z, '../../climb.zip').then(r => r.albums.map(a => ({files: a.files.map(f => f.name), folder: impDirFor(a.kind) + slugify(a.label)})))"));
  assert.ok(got.length >= 1);
  for (const a of got) { assert.match(a.folder, /^albums\/nes\/[a-z0-9-]+$/); for (const f of a.files) assert.ok(!f.includes("/"), f); }
});

test("the help page: how to bring a file, in under 80 words, with no web address and no site named", () => {
  const html = readFileSync(new URL("../help/help.html", import.meta.url), "utf8");
  const m = /<dt data-player-help="open-in">([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/.exec(html);
  assert.ok(m, "the entry is there");
  const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), n = text.split(" ").filter(w => /[a-z0-9]/i.test(w)).length;
  assert.ok(n < 80, n + " words");
  assert.doesNotMatch(m[0], /https?:|www\.|href|\b[a-z0-9-]+\.(com|org|net|info|io|me|de|fm)\b/i);
  assert.doesNotMatch(text, /nintendo|\bnes\b|\bsnes\b|game ?boy|genesis|mega drive|playstation/i, "console names go through their switch");
  for (const w of ["Files", "Share", "Just added", "zip"]) assert.ok(text.includes(w), w);
});

test("a set numbered 1, 2, 10 comes in that order; a title that begins with a number moves nothing", async () => {
  const app = await handApp();
  const order = names => { app.context.__n = names.map(name => ({name})); return j(app.run("chipTrackOrder(__n).map(f => f.name)")); };
  assert.deepEqual(order(["10 Last.spc", "2 Town.spc", "1 Opening.spc"]), ["1 Opening.spc", "2 Town.spc", "10 Last.spc"]);
  assert.deepEqual(order(["Zoo.spc", "3 AM.spc", "Attic.spc"]), ["3 AM.spc", "Attic.spc", "Zoo.spc"]);
});
