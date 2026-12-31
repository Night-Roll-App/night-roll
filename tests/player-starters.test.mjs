// tests/player-starters.test.mjs — every bundled Starters song opens and plays from the Retro Player's Library, read
// from the real files as the app's bundle serves them (GitHub unreachable), and a song that cannot open never leaves
// the one before it playing under the new pick (Josh, Retro Dev, 2026-12-03: "could not open Gymnopédie No. 1", then
// Für Elise played for Gymnopédie and for Moonlight Sonata).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "./harness.mjs";

const root = path.dirname(new URL("./", import.meta.url).pathname.replace(/\/$/, ""));
const album = JSON.parse(readFileSync(path.join(root, "albums/starters/album.json"), "utf8"));
const STARTERS = Object.entries(album.songs).map(([slug, title]) => [title, "albums/starters/" + slug + ".mid"]);
const j = x => JSON.parse(JSON.stringify(x));

// the bundle: a relative path is a file of this checkout; anything on the network fails (no signal)
function bundleFetch(missing = []) {
  return async u => {
    const url = String(u).split("?")[0];
    if (/^[a-z]+:/i.test(url)) throw new TypeError("Load failed");
    const f = path.join(root, url);
    if (missing.includes(url) || !existsSync(f)) return {ok: false, status: 404, text: async () => "", json: async () => null, arrayBuffer: async () => new ArrayBuffer(0)};
    const b = readFileSync(f);
    return {ok: true, status: 200, text: async () => b.toString("utf8"), json: async () => JSON.parse(b.toString("utf8")),
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)};
  };
}
async function playerWithStarters(missing) {
  const app = await createApp({edition: "player"});
  app.context.fetch = bundleFetch(missing);
  // boot is still on its way to its first fetch: let it list the bundle and open its first song, as a launch does
  for (let i = 0; i < 400 && !app.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(app.run("S.songKey"), "albums/starters/moonlight-sonata-1.mid", "the launch opened the player's first song from the bundle");
  app.run(`S.CATALOG = {Starters: ${JSON.stringify(STARTERS)}}`); // the package ships the Starters alone (tools/package.mjs --player)
  // sound is not under test: record which song play() was asked to start
  app.run("S.played = []; play = async () => { S.played.push(S.songKey); }; stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}");
  return app;
}
const pick = (app, p) => app.run(`(() => { const g = playerGames().find(x => x.id === "pub:Starters"); return playerQueueStart(g.songs, g.songs.findIndex(s => s[1] === ${JSON.stringify(p)})); })()`);

test("player starters: the Library lists every bundled starter under its own path", async () => {
  const app = await playerWithStarters();
  const g = j(app.run(`playerGames().find(x => x.id === "pub:Starters")`));
  assert.deepEqual(g.songs.map(s => s[1]).sort(), STARTERS.map(s => s[1]).sort());
  assert.equal(new Set(g.songs.map(s => s[1])).size, STARTERS.length, "no two rows share a file");
});

test("player starters: every starter opens and is the song that plays — A, then B, then B again, for every pair", async () => {
  const app = await playerWithStarters();
  for (const [, a] of STARTERS) for (const [tb, b] of STARTERS) {
    for (const p of [a, b, b]) {
      app.run("S.infoFull = ''");
      await pick(app, p);
      assert.doesNotMatch(app.run("S.infoFull || ''"), /couldn't/, tb + ": no failure said");
      assert.equal(app.run("S.songKey"), p, "the open song is the picked one");
      assert.equal(app.run("S.currentPath"), p);
      assert.equal(app.run("S.played.at(-1)"), p, "play() started the picked song");
      assert.equal(app.run("songTitleOf(S.songKey)"), app.run(`songTitleOf(${JSON.stringify(p)})`));
    }
  }
});

test("player starters: a song that cannot open says so and the song before it does NOT play under the new pick", async () => {
  const bad = STARTERS[1][1], good = STARTERS[0][1];
  const app = await playerWithStarters([bad]);
  await pick(app, good);
  assert.equal(app.run("S.played.at(-1)"), good);
  const n = app.run("S.played.length");
  app.run("S.player.repeat = 'off'");
  await pick(app, bad);
  assert.ok(!j(app.run("S.played")).slice(n).includes(good) || app.run("S.currentPath") !== bad, "the old song never plays while the bar names the new one");
  if (app.run("S.currentPath") === bad) assert.equal(app.run("S.played.length"), n, "nothing started for a song that did not open");
  else assert.equal(app.run("S.played.at(-1)"), app.run("S.currentPath"), "it skipped on: what plays is what the bar names");
  assert.equal(app.run("S.songKey"), app.run("S.played.at(-1)"), "the open song and the playing song agree");
});

test("launch line: store, catalog, first song and the Library's first full list, in ms since the page started", async () => {
  // the Library is built for the line only with the debug log on (a whole build every launch otherwise)
  const off = await createApp({edition: "player"});
  off.context.fetch = bundleFetch();
  for (let i = 0; i < 400 && off.run("S.bootMarks.song") == null; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(off.run("S.bootMarks.libraryMs"), undefined, "debug log off: no Library build at launch");
  assert.match(off.run("window.nrStorageLine()"), / \| launch: .* library [\d,]+ songs listed \d+ ms \(build \d+ ms\)$/, "the Debug storage line measures it when asked");
  const app = await createApp({edition: "player", storage: {"ff1roll-debuglog": "1"}});
  app.context.fetch = bundleFetch();
  app.run("globalThis.__dbg = []; logDebugImpl = m => { __dbg.push(m); }");
  for (let i = 0; i < 400 && app.run("S.bootMarks.library") == null; i++) await new Promise(r => setTimeout(r, 5));
  const m = j(app.run("S.bootMarks"));
  for (const k of ["catalog", "song", "library", "libraryMs"]) assert.equal(typeof m[k], "number", k + " marked");
  assert.ok(m.songs >= STARTERS.length, "the Library's list counted every song");
  const line = j(app.run("__dbg")).find(x => /^launch: /.test(x));
  assert.match(line, /^launch: store ready (\d+ ms|—), catalog \d+ ms, first song open \d+ ms, library [\d,]+ songs listed \d+ ms \(build \d+ ms\)$/);
});

// ---- a full localStorage (Josh's iPhone, 2026-12-03: 10,465,742 of 10,485,760 bytes used, 13,198 song stubs — the
// effects backfill had written a verdict into stub after stub until the store refused). Every write is refused here.
const fillStore = app => app.run(`globalThis.__refused = []; localStorage.setItem = k => { __refused.push(k); const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }`);

test("full storage: every starter still opens and plays — A, then B, then B again; nothing says couldn't", async () => {
  const app = await playerWithStarters();
  fillStore(app);
  for (const [, a] of STARTERS) for (const [tb, b] of STARTERS) for (const p of [a, b, b]) {
    app.run("S.infoFull = ''");
    await pick(app, p);
    assert.doesNotMatch(app.run("S.infoFull || ''"), /couldn't|quota/i, tb + ": no failure said");
    assert.equal(app.run("S.songKey"), p, "the open song is the picked one");
    assert.equal(app.run("S.played.at(-1)"), p, "play() started the picked song");
    assert.equal(app.run("S.trackState.length"), app.run("S.song.tracks.length"), "the open finished: the roll's own state is this song's");
  }
  assert.ok(app.run("__refused.length") > 0, "writes were refused all along");
});

for (const [mode, extra] of [["store off", {idb: false}], ["song store live", {}]]) test("full storage (" + mode + "): an imported game's song opens too (its stub is on the device; the store takes nothing more)", async () => {
  const stub = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "sq1", notes: [{t: 0, d: 96, p: 60, v: 90}]}]});
  const keys = ["albums/snes/wild-guns/track-01.mid", "albums/snes/wild-guns/track-02.mid"];
  const app = await createApp({edition: "player", ...extra, storage: {["ff1roll-draft-" + keys[0]]: stub("Opening"), ["ff1roll-draft-" + keys[1]]: stub("Stage 1")}});
  assert.equal(app.run("kvState().mode"), extra.idb === false ? "off" : "live");
  app.context.fetch = bundleFetch();
  for (let i = 0; i < 400 && !app.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5));
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout; // the song is asked first whether it must be read again, and that waits on a clock
  app.run("S.played = []; play = Object.assign(async () => { S.played.push(S.songKey); }, {gen: 0}); stop = () => {}; updateChipBtnImpl = async () => {}; playGateWait = async () => {}"); // gen: the app's own play counts its starts, and readFirst counts with it
  fillStore(app);
  const g = () => app.run(`playerGames().find(x => x.id === "loc:snes/wild-guns")`);
  assert.equal(g().songs.length, 2);
  for (const k of [keys[0], keys[1], keys[1], STARTERS[0][1], keys[0]]) {
    app.run("S.infoFull = ''");
    if (k.startsWith("albums/starters/")) await app.run(`(() => { const g = playerGames().find(x => x.id === "pub:Starters"); return playerQueueStart(g.songs, g.songs.findIndex(s => s[1] === ${JSON.stringify(k)})); })()`);
    else await app.run(`(() => { const g = playerGames().find(x => x.id === "loc:snes/wild-guns"); return playerQueueStart(g.songs, g.songs.findIndex(s => s[1] === ${JSON.stringify(k)})); })()`);
    assert.doesNotMatch(app.run("S.infoFull || ''"), /couldn't|quota/i);
    assert.equal(app.run("S.songKey"), k);
    assert.equal(app.run("S.played.at(-1)"), k);
  }
});

// a localStorage with a size limit, counted as WebKit counts it (keys + values, in characters). The tests below run with
// the song store off (idb: false) — the song list in localStorage, where its room is what they measure; in live mode the
// stubs are in IndexedDB and impStoreHasRoom is always true (songstore tests)
const limitStore = (app, chars) => app.run(`{
  const real = localStorage.setItem.bind(localStorage);
  globalThis.__used = () => { let n = 0; for (const k of Object.keys(localStorage)) { const v = localStorage.getItem(k); if (typeof v === "string") n += k.length + v.length; } return n; };
  globalThis.__limit = ${chars};
  localStorage.setItem = (k, v) => { const old = localStorage.getItem(k); const next = __used() - (old == null ? 0 : k.length + old.length) + k.length + String(v).length; if (next > __limit) { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; } real(k, v); };
}`);

test("effects backfill never fills the store: a song's verdict is its version alone, whole ones are shortened, and it stops while room is left", async () => {
  const N = 60, storage = {};
  const stub = (i, effect) => JSON.stringify({capture: true, title: "Track " + i, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1, ...(effect ? {effect} : {})});
  for (let i = 0; i < N; i++) storage["ff1roll-draft-albums/snes/big-game/track-" + String(i).padStart(2, "0") + ".mid"] =
    stub(i, i < 30 ? {isEffect: false, reason: "loops", v: 1} : i === 30 ? {isEffect: true, reason: "short: 3 s, no loop", v: 1} : null); // 30 written whole by the first build, one effect, 29 not classified yet
  const app = await createApp({edition: "player", idb: false, storage});
  const key = i => "ff1roll-draft-albums/snes/big-game/track-" + String(i).padStart(2, "0") + ".mid";
  const eff = i => JSON.parse(app.run(`localStorage.getItem(${JSON.stringify(key(i))})`)).effect;
  // the store is full to the last character, as the first build left it
  limitStore(app, 0); app.run("__limit = __used()");
  const before = app.run("__used()");
  const n = await app.run("impEffectsBackfill()");
  assert.deepEqual(eff(0), {v: 1}, "a song's whole verdict is shortened to its version");
  assert.deepEqual(eff(30), {isEffect: true, reason: "short: 3 s, no loop", v: 1}, "an effect keeps its reason");
  assert.equal(n, 0, "no room for the reserve: nothing new is written");
  assert.equal(eff(45), undefined, "…the unclassified wait");
  assert.ok(app.run("__used()") < before, "the store has room again: " + before + " → " + app.run("__used()"));
  assert.equal(app.run(`draftIsEffect(${JSON.stringify(key(0).slice("ff1roll-draft-".length))})`), false);
  assert.equal(app.run(`draftIsEffect(${JSON.stringify(key(30).slice("ff1roll-draft-".length))})`), true);
  assert.equal(app.run(`draftIsEffect(${JSON.stringify(key(45).slice("ff1roll-draft-".length))})`), false, "not classified yet: a song");
  // room for the reserve and more: the rest are classified, compactly, and the reserve is still free after
  app.run("__limit = __used() + IMP_FX_RESERVE + 5000");
  const m = await app.run("impEffectsBackfill()");
  assert.equal(m, 29, "the 29 unclassified songs get their verdict");
  assert.ok(eff(45) && eff(45).v === 1);
  assert.ok(app.run("__limit - __used()") >= app.run("IMP_FX_RESERVE") - 29 * 120, "what it kept free is still free");
  assert.equal(await app.run("impEffectsBackfill()"), 0, "nothing left to do");
  // a store with less than the reserve free: a new unclassified song adds nothing
  app.run(`{ const k = ${JSON.stringify(key(99))}; localStorage.setItem(k, ${JSON.stringify(stub(99, null))}); } __limit = __used() + 2000`);
  assert.equal(await app.run("impEffectsBackfill()"), 0);
  assert.equal(eff(99), undefined);
});

test("effects backfill, song store live: localStorage full to the last character changes nothing — whole verdicts shortened, every song classified, nothing written to localStorage", async () => {
  const N = 60, storage = {};
  const stub = (i, effect) => JSON.stringify({capture: true, title: "Track " + i, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1, ...(effect ? {effect} : {})});
  const key = i => "ff1roll-draft-albums/snes/big-game/track-" + String(i).padStart(2, "0") + ".mid";
  for (let i = 0; i < N; i++) storage[key(i)] = stub(i, i < 30 ? {isEffect: false, reason: "loops", v: 1} : i === 30 ? {isEffect: true, reason: "short: 3 s, no loop", v: 1} : null);
  const app = await createApp({edition: "player", storage});
  assert.equal(app.run("kvState().mode"), "live");
  const eff = i => JSON.parse(app.run(`songLS.getItem(${JSON.stringify(key(i))})`)).effect;
  fillStore(app); // localStorage refuses every write
  app.lsWrites.length = 0;
  assert.equal(app.run("impStoreHasRoom(IMP_FX_RESERVE)"), true, "the song list's room is the store's, not localStorage's");
  assert.equal(await app.run("impEffectsBackfill()"), 29, "the 29 unclassified songs get their verdict at once");
  assert.deepEqual(eff(0), {v: 1});
  assert.deepEqual(eff(30), {isEffect: true, reason: "short: 3 s, no loop", v: 1});
  assert.ok(eff(45) && eff(45).v === 1);
  assert.equal(await app.run("songLS.flush()"), true);
  assert.deepEqual(app.lsWrites.filter(k => k.startsWith("ff1roll-draft-")), [], "no stub written to localStorage");
  assert.deepEqual(j(app.run("__refused")).filter(k => k.startsWith("ff1roll-draft-")), [], "…nor tried");
  for (let i = 0; i < N; i++) assert.equal(app.store.get(key(i)), storage[key(i)], "the old copy as it was: " + i);
  assert.equal(await app.run("impEffectsBackfill()"), 0, "nothing left to do");
});

test("storage report: what fills localStorage, by family of keys, largest first — in the debug log at launch", async () => {
  const storage = {"ff1roll-mode": "learning"};
  for (let i = 0; i < 20; i++) storage["ff1roll-draft-albums/nes/g/track-" + i + ".mid"] = JSON.stringify({capture: true, title: "T" + i, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1, effect: {v: 1}});
  for (let i = 0; i < 5; i++) storage["ff1roll-notes-albums/nes/g/track-" + i + ".mid"] = "[]";
  const app = await createApp({edition: "player", idb: false, storage});
  const r = j(app.run("storageReport()"));
  assert.equal(r.families[0].name, "ff1roll-draft");
  assert.equal(r.families[0].count, 20);
  assert.equal(r.families.find(f => f.name === "ff1roll-notes").count, 5);
  assert.equal(r.used, r.families.reduce((a, f) => a + f.chars, 0));
  assert.match(app.run("storageReportLine()"), /^storage: .* of about 5120 K characters used \(\d+%\), \d+ keys — ff1roll-draft 20 × = /);
  limitStore(app, 0); app.run("__limit = __used() + 100");
  app.run("globalThis.__dbg = []; globalThis.__real = logDebugImpl; logDebugImpl = m => { __dbg.push(m); }");
  await app.run("impEffectsBackfill()");
  assert.ok(j(app.run("__dbg")).some(m => /^storage: .*NEARLY FULL/.test(m)), "the launch says the store is nearly full, with the measure");
});

// ---- the real play path, no play() stub (QUEUE 0a, Josh 2026-12-03 18:30: every starter played Für Elise and the screen
// stayed on the old song). The transport runs on the harness's audio clock (silent), the 500 ms poll draws the bar: after
// each tap the bar names the picked song, the roll holds that file's notes, and the playhead moves forward.
async function playingPlayer(storage) {
  const app = await createApp({edition: "player", intervals: true, ...(storage ? {storage} : {})});
  app.context.fetch = bundleFetch();
  for (let i = 0; i < 400 && !app.run("S.songKey"); i++) await new Promise(r => setTimeout(r, 5));
  app.run(`S.CATALOG = {Starters: ${JSON.stringify(STARTERS)}}`);
  app.run("{ const t0 = Date.now() - performance.now(); Date.now = () => t0 + performance.now(); }"); // the waits' deadlines (Date.now) on the harness clock, as the timers are
  return app;
}
const fileNotes = p => { // the picked file's own notes, parsed apart from the app: what the roll must hold
  const app = playingPlayer.parser; const b = readFileSync(path.join(root, p));
  app.context.__buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  return app.run("parseMidi(__buf).tracks.reduce((n, t) => n + t.notes.length, 0)");
};
async function tapAndListen(app, p) {
  const title = app.run(`songTitleOf(${JSON.stringify(p)})`);
  const done = pick(app, p);
  let settled = false; done.then(() => { settled = true; }, () => { settled = true; });
  for (let i = 0; i < 2000 && !(settled && app.run("S.playing")); i++) { app.tick(20); await new Promise(r => setImmediate(r)); }
  assert.equal(app.run("S.playing"), true, title + ": playing " + app.run("JSON.stringify({info: S.infoFull, loading: S.songLoading, key: S.songKey})"));
  app.tick(600); // the poll draws the bar
  const at0 = app.run("playSec()"), bar0 = Number(app.el("playerprog").getAttribute("aria-valuenow"));
  for (let i = 0; i < 30; i++) app.tick(100); // three seconds of the audio clock
  const at1 = app.run("playSec()"), bar1 = Number(app.el("playerprog").getAttribute("aria-valuenow"));
  return {title, at0, at1, bar0, bar1,
    shown: app.run("document.getElementById('playernow').textContent"), strip: app.run("document.getElementById('playerstripsong').textContent"),
    key: app.run("S.songKey"), path: app.run("S.currentPath"), playing: app.run("S.playing"),
    notes: app.run("S.song.tracks.reduce((n, t) => n + t.notes.length, 0)"), said: app.run("S.infoFull || ''")};
}
const assertPlays = (r, p) => {
  assert.doesNotMatch(r.said, /couldn't|quota/i, r.title + ": no failure said");
  assert.equal(r.key, p, r.title + ": the open song is the picked one");
  assert.equal(r.path, p);
  assert.equal(r.shown, r.title, "the bar names the picked song");
  assert.equal(r.strip, r.title, "…and so does the now-playing strip");
  assert.equal(r.notes, fileNotes(p), r.title + ": the roll holds this file's notes");
  assert.equal(r.playing, true, r.title + ": still playing three seconds on");
  assert.ok(r.at1 > r.at0 + 2, r.title + ": the transport moves (" + r.at0 + " → " + r.at1 + " s over 3 s)");
  assert.ok(r.bar1 >= r.bar0 + 2, r.title + ": the playhead on screen moves (" + r.bar0 + " → " + r.bar1 + ")");
};

test("play A, then B, then B again — real transport: the bar's title, the loaded track and a moving playhead are the picked song's each time", async () => {
  playingPlayer.parser = await createApp({edition: "player"});
  const A = STARTERS.find(s => /fur-elise/.test(s[1]))[1], B = STARTERS.find(s => /gymnopedie/.test(s[1]))[1];
  const app = await playingPlayer();
  for (const p of [A, B, B]) assertPlays(await tapAndListen(app, p), p);
});

test("3-starter play check (Retro install gate): three starters in a row each play as themselves — on a fresh device and on one whose localStorage is full", async () => {
  playingPlayer.parser = await createApp({edition: "player"});
  const three = STARTERS.filter(s => !/fur-elise/.test(s[1])).slice(0, 2).map(s => s[1]).concat(STARTERS.find(s => /fur-elise/.test(s[1]))[1]); // Für Elise last: it was the one every pick played
  assert.equal(three.length, 3);
  const app = await playingPlayer();
  for (const p of three) assertPlays(await tapAndListen(app, p), p);
  const full = await playingPlayer();
  fillStore(full);
  for (const p of three) assertPlays(await tapAndListen(full, p), p);
});
