// tests/effects.test.mjs — Josh #1629 (Retro Dev, Chrono Trigger): the album lost its game order and was "full of
// noises" — screams, an earthquake — so he pressed Next past them to reach a song.
//  - order: album.json numbers Chrono Trigger's 22 extras 71-92 with no disc; "no disc" sorted as disc 0, before
//    disc 1's track 1 (model/album-order.js albumOrder, and the playlist built from it that rode in his zip);
//  - effects: each capture carries a verdict (draft.effect / album.json nsf.tracks[slug].effect, {isEffect, reason,
//    v}); the Retro Player lists effects in a folded "Sound effects" part, and Play, Shuffle, Next skip them;
//  - songs imported before the verdict get it once at launch (impEffectsBackfill), from the stored chip file's tags.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./harness.mjs";
import { parseSPC, parseTrackName } from "../tools/spc/spc.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const j = x => JSON.parse(JSON.stringify(x));

// a minimal real-format SPC: header, text ID666 (title, seconds, comment), and an xid6 OST disc/track when given
function spc({title, secs, comment = "", disc, track}) {
  const xid = [];
  if (track) { xid.push(0x12, 0, 0, track & 0xFF); if (disc) xid.push(0x11, 0, disc, 0); }
  const b = new Uint8Array(0x10200 + (xid.length ? 8 + xid.length : 0));
  const put = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  put(0, "SNES-SPC700 Sound File Data v0.30"); b[0x21] = 26; b[0x22] = 26; b[0x23] = 26; b[0x24] = 30;
  put(0x2E, title); put(0x4E, "Test Game"); put(0x7E, comment); put(0xA9, String(secs).padStart(3, "0")); put(0xAC, "00000");
  if (xid.length) { put(0x10200, "xid6"); b[0x10204] = xid.length; b.set(xid, 0x10208); }
  return b;
}

test("effectOf: a soundtrack tag or a one-file rip's playlist line is a song; under 8 s with no loop, a sound word under 60 s, or off the set's soundtrack under 30 s is an effect", async () => {
  const app = await createApp({edition: "player"});
  const e = f => j(app.run("effectOf(" + JSON.stringify(f) + ")"));
  assert.deepEqual(e({secs: 3, title: "Fanfare 3", ost: true}), {isEffect: false, reason: "on the soundtrack (the rip's track tag)", v: 1}, "a 3 s jingle the soundtrack lists stays a song");
  assert.equal(e({secs: 2, title: "Ozzie Laugh"}).isEffect, true);
  assert.deepEqual(e({secs: 3, title: "Game Over", listed: true}), {isEffect: false, reason: "in the rip's playlist of its music", v: 1}, "an NSF playlist's 3 s jingle is music");
  assert.equal(e({secs: 2, title: "Ozzie Laugh"}).reason, "short: 2 s, no loop");
  assert.equal(e({secs: 4, looped: true, title: "Tick"}).isEffect, false, "a short loop is music");
  assert.deepEqual(e({secs: 28, title: "Strong Wind"}), {isEffect: true, reason: "named \"wind\", 28 s", v: 1});
  assert.equal(e({secs: 183, title: "Wind Scene"}).isEffect, false, "a long piece with a sound word stays a song");
  assert.equal(e({secs: 12, title: "Leene's Bell", offOst: true}).isEffect, true);
  assert.equal(e({secs: 52, title: "Prison Tower", offOst: true}).isEffect, false, "off the soundtrack but song-length");
  assert.equal(e({secs: 12, title: "Leene's Bell"}).isEffect, false, "no soundtrack tags in the set: 12 s alone decides nothing");
  assert.equal(e({secs: 0, title: "Scream"}).isEffect, false, "no length known: never an effect");
});

test("album order (#1629): track numbers that run through the whole album are one sequence — the disc-less extras come after disc 3, not before track 1; an album numbered per disc still sorts disc first", async () => {
  const app = await createApp({edition: "player"});
  const dir = "albums/snes/ct-test";
  const tracks = {presentiment: {track: 1, disc: 1}, "ruined-world": {track: 26, disc: 2}, "to-far-away-times": {track: 70, disc: 3}, "ozzie-scream": {track: 82}, "blackbird-inside": {track: 71}};
  app.context.__songs = Object.keys(tracks).sort().map(s => [s, dir + "/" + s + ".mid"]);
  app.context.__tracks = tracks;
  app.run(`albumMetaCache[${JSON.stringify(dir)}] = {nsf: {tracks: __tracks}}; S.CATALOG = {"CT Test": __songs}; S.albumOrderPref = "game"`);
  assert.deepEqual(j(app.run(`albumEffectiveOrder("CT Test").map(s => s[0])`)), ["presentiment", "ruined-world", "to-far-away-times", "blackbird-inside", "ozzie-scream"]);
  // per disc: two discs each have a track 1 — disc first, a disc-less song after every disc
  app.context.__tracks2 = {a: {track: 1, disc: 2}, b: {track: 1, disc: 1}, c: {track: 2, disc: 1}, d: {track: 1}};
  app.context.__songs2 = ["a", "b", "c", "d"].map(s => [s, "albums/snes/pd/" + s + ".mid"]);
  app.run(`albumMetaCache["albums/snes/pd"] = {nsf: {tracks: __tracks2}}; S.CATALOG["PD"] = __songs2`);
  assert.deepEqual(j(app.run(`albumEffectiveOrder("PD").map(s => s[0])`)), ["b", "c", "a", "d"]);
});

test("player (#1629): a game's effects leave the song list for a folded 'Sound effects' part; Play, Shuffle and Next skip them; a tap on one plays the effects; removing the game takes them too", async () => {
  const d = (t, order, effect) => JSON.stringify({capture: true, title: t, order, ...(effect != null ? {effect: {isEffect: effect, reason: "test", v: 1}} : {}), ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  const ct = "albums/snes/chrono-trigger/";
  const app = await createApp({edition: "player", storage: {
    ["ff1roll-draft-" + ct + "ozzie-scream.mid"]: d("Ozzie Scream", 1, true),
    ["ff1roll-draft-" + ct + "presentiment.mid"]: d("Presentiment", 2, false),
    ["ff1roll-draft-" + ct + "earthquake.mid"]: d("Earthquake", 3, true),
    ["ff1roll-draft-" + ct + "zeal-palace.mid"]: d("Zeal Palace", 4), // from before the verdict: a song
  }});
  app.run("S.CATALOG = {}");
  const g = () => app.run(`playerGames().find(g => g.id === "loc:snes/chrono-trigger")`);
  assert.deepEqual(j(g().songs.map(s => s[0])), ["Presentiment", "Zeal Palace"]);
  assert.deepEqual(j(g().effects.map(s => s[0])), ["Ozzie Scream", "Earthquake"]);
  app.run(`S.player.shuffle = false; albumPlayIdx = async () => {}`);
  app.run(`playerQueueStart(playerGames().find(g => g.id === "loc:snes/chrono-trigger").songs, 0)`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Presentiment", "Zeal Palace"], "Up next holds no effect");
  app.run(`S.player.shuffle = true; playerQueueStart(playerGames().find(g => g.id === "loc:snes/chrono-trigger").songs, 1)`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0]).sort()")), ["Presentiment", "Zeal Palace"], "shuffle draws from the songs only");
  assert.equal(app.run(`gameOfPath(playerGames(), ${JSON.stringify(ct + "earthquake.mid")}).id`), "loc:snes/chrono-trigger", "an effect still belongs to its game");
  // the game page (#1621): the part is there at the end, folded, with its count; a tap on its heading opens it
  app.run(`S.player.tab = "library"; S.player.libGame = "loc:snes/chrono-trigger"; playerSheetOpen("library")`);
  const heads = () => app.run(`(() => { const out = []; const walk = n => { if (!n) return; if (n.className === "pseffectshead") out.push(n); for (const c of n.children || []) walk(c); }; walk(document.getElementById("playerbody")); return out; })()`);
  assert.equal(heads().length, 1);
  assert.equal(heads()[0].getAttribute("aria-label"), "Sound effects, 2, skipped by Play, Next and Shuffle");
  assert.equal(heads()[0].getAttribute("aria-expanded"), "false");
  heads()[0].click();
  assert.equal(heads()[0].getAttribute("aria-expanded"), "true");
  // an effect outside its fold (review S3): Next from it stays in the effects; a Recent row of one plays it
  app.run(`S.albumRun = null; S.currentPath = ${JSON.stringify(ct + "ozzie-scream.mid")}; playerQueueFromCurrent()`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Ozzie Scream", "Earthquake"], "an effect's queue is the effects");
  assert.equal(app.run("S.albumRun.idx"), 0, "at the effect, not at song 1");
  app.run(`songLS.setItem("ff1roll-recent", JSON.stringify([{key: ${JSON.stringify(ct + "earthquake.mid")}, title: "Earthquake"}])); S.currentPath = null; S.player.libGame = null; S.player.search = ""; playerSheetOpen("library")`);
  app.run("S.starts = []; { const q = playerQueueStart; playerQueueStart = (songs, i) => S.starts.push([songs.map(s => s[0]), i]); }");
  app.run(`(() => { const out = []; const w = n => { if (!n) return; if (String(n.className || "").split(" ").includes("psrecent") || (n.classList && n.classList.contains("psrecent"))) out.push(n); for (const c of n.children || []) w(c); }; w(document.getElementById("playerbody")); out[0].click(); })()`);
  assert.deepEqual(j(app.run("S.starts")), [[["Ozzie Scream", "Earthquake"], 1]], "a Recent effect plays, in the effects");
  // Remove counts what goes (review S2)
  app.run("S.asks = []; appConfirm = (...a) => new Promise(res => S.asks.push({a, res}))");
  app.run(`playerMenuRemove(playerGames().find(g => g.id === "loc:snes/chrono-trigger"))`);
  assert.match(app.run("S.asks[0].a[1]"), /and its 2 songs and 2 sound effects leave this/);
  // removing the game: its effects go with it
  app.run(`S.player.shuffle = false; playerRemoveGame(playerGames().find(g => g.id === "loc:snes/chrono-trigger"))`);
  assert.equal(app.run(`songLS.getItem("ff1roll-draft-${ct}earthquake.mid")`), null);
});

test("backfill (#1629): songs imported before the verdict get it once from the stored chip file's tags; only the effect field is added, nothing removed; a second run does nothing", async () => {
  const ct = "albums/snes/chrono-trigger/";
  const stub = (t, order) => ({capture: true, title: t, order, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1, src: t + ".spc"});
  const songs = {
    presentiment: [stub("Presentiment", 1), {title: "Presentiment", secs: 32, disc: 1, track: 1}],
    goodnight: [stub("Goodnight", 2), {title: "Goodnight", secs: 6, disc: 1, track: 10}],
    "peaceful-days": [stub("Peaceful Days", 6), {title: "Peaceful Days", secs: 151, disc: 1, track: 4}],
    "ozzie-scream": [stub("Ozzie Scream", 3), {title: "Ozzie Scream", secs: 4}],
    "leene-s-bell": [stub("Leene's Bell", 4), {title: "Leene's Bell", secs: 12}],
    "prison-tower": [stub("Prison Tower", 5), {title: "Prison Tower", secs: 52}],
  };
  const storage = {};
  for (const [b, [s]] of Object.entries(songs)) storage["ff1roll-draft-" + ct + b + ".mid"] = JSON.stringify(s);
  const app = await createApp({edition: "player", storage});
  app.context.__rec = {chip: "spc", tracks: Object.fromEntries(Object.entries(songs).map(([b, [, f]]) => [b, {n: 1, secs: 12, bytes: spc(f)}]))};
  app.context.__parseSPC = parseSPC;
  app.run(`idbNsfGet = async slug => slug === "chrono-trigger" ? __rec : null; chipModules.cache = Object.assign(chipModules.cache || {}, {spc: {parseSPC: __parseSPC}})`);
  assert.equal(await app.run("impEffectsBackfill()"), 6);
  const got = b => JSON.parse(app.run(`songLS.getItem("ff1roll-draft-${ct}${b}.mid")`));
  const verdict = Object.fromEntries(Object.keys(songs).map(b => [b, !!got(b).effect.isEffect]));
  assert.deepEqual(verdict, {presentiment: false, goodnight: false, "peaceful-days": false, "ozzie-scream": true, "leene-s-bell": true, "prison-tower": false});
  assert.equal(got("leene-s-bell").effect.reason, "not on the soundtrack its set tags, 12 s, no loop");
  for (const [b, [s]] of Object.entries(songs)) { const {effect, ...rest} = got(b); assert.deepEqual(rest, s, b + ": every other field as it was"); }
  assert.equal(await app.run("impEffectsBackfill()"), 0, "classified once");
});

// The real Chrono Trigger set (the rip his zip was built from; local only — never in git). Facts only, no capture: the
// tags' lengths decide (an SPC capture never finds a loop — the tag states its length).
const CT = [ROOT, path.join(homedir(), "work/night-roll/night-roll-daw")].map(r => path.join(r, "scratch/instruments/rips/snes/chrono-trigger")).find(existsSync) || "";
test("real Chrono Trigger set (#1629): the import's own verdicts — 18 effects, every soundtrack-tagged track a song", {skip: !CT && "no local Chrono Trigger rip"}, async () => {
  const { gatherFiles, openImportSession } = await import("../tools/import-set.mjs");
  const {app} = await openImportSession(gatherFiles(CT), {out: "/nonexistent"});
  const rows = j(app.run(`S.nsfSess.trackList.map(e => [e.title, effectOf(impEffectFacts(S.nsfSess, e.n, e.title, false, 0))])`));
  const fx = rows.filter(([, v]) => v.isEffect).map(([t]) => t).sort();
  assert.deepEqual(fx, ["Blackbird (Inside)", "Blackbird (Outside)", "Breath of Lavos", "Earthquake", "Lavos Stirs", "Lavos Stirs (Faster)", "Leene's Bell", "Mystic Chanting", "Ocean Waves", "Ozzie Laugh", "Ozzie Scream", "Rain and Flowing Water", "Rat-a-Tat-Tat It's... Mitsuda", "Strong Wind", "Truce Canyon", "Tsunami", "Unknown Fanfare", "Voice of Lavos"]);
  assert.equal(rows[0][0], "Presentiment", "the set's own order (no playlist): soundtrack track 1 first");
});

test("backfill (#1629): a one-file rip's album that holds fewer songs than its file has slots was chosen by a playlist — its 3 s jingle stays a song; with every slot, a 3 s slot is an effect", async () => {
  const stub = t => JSON.stringify({capture: true, title: t, ppq: 96, timesig: [4, 4], tempos: [], tracksRef: 1});
  const run = async slots => {
    const app = await createApp({edition: "player", storage: {"ff1roll-draft-albums/nes/tmnt/game-over.mid": stub("Game Over"), "ff1roll-draft-albums/nes/tmnt/stage-1.mid": stub("Stage 1")}});
    app.context.__slots = slots;
    app.run(`idbNsfGet = async () => ({chip: "nsf", bytes: new Uint8Array(8), tracks: {"game-over": {n: 5, secs: 3}, "stage-1": {n: 2, secs: 90}}});
      chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: {parseNSF: () => ({songs: __slots})}})`);
    await app.run("impEffectsBackfill()");
    return JSON.parse(app.run(`songLS.getItem("ff1roll-draft-albums/nes/tmnt/game-over.mid")`)).effect.isEffect === true;
  };
  assert.equal(await run(120), false, "2 songs of 120 slots: a playlist listed them");
  assert.equal(await run(2), true, "every slot imported: nothing vouches for a 3 s slot");
});

test("on the soundtrack (#1629): a numbered file name says so as a tag does; 99/999 names say it is not", async () => {
  const app = await createApp({edition: "player"});
  app.context.__ptn = parseTrackName;
  app.run(`chipModules.cache = Object.assign(chipModules.cache || {}, {spc: {parseTrackName: __ptn}})`);
  assert.equal(app.run(`impOstOf("110 Goodnight.spc", null)`), true);
  assert.equal(app.run(`impOstOf("chrono-trigger/999 Good Night.spc", null)`), false);
  assert.equal(app.run(`impOstOf("goodnight.spc", {ext: {ostTrack: 10, ostDisc: 1}})`), true);
  assert.equal(app.run(`impOstOf("goodnight.spc", {ext: {}})`), null);
});

// ---- the choice (Josh #1630; app-player docs/plans/2026-12-03-sound-effects-choice.md §5): skip by default, his own
// mark (draft.effectUser) over the verdict, one switch for the device, one per game, nothing asked at import
const FX = "albums/snes/fx-quest/";
function fxGame(nSongs, nFx) { // songs and effects interleaved in game order: song 1, effect 1, song 2, …
  const st = {}, d = (t, order, isEffect) => JSON.stringify({capture: true, title: t, order, effect: {isEffect, reason: isEffect ? "short: 2 s, no loop" : "loops", v: 1}, ppq: 96, timesig: [4, 4], tempos: [], tracks: []});
  let order = 0;
  for (let i = 1; i <= Math.max(nSongs, nFx); i++) {
    if (i <= nSongs) st["ff1roll-draft-" + FX + "song-" + i + ".mid"] = d("Song " + i, ++order, false);
    if (i <= nFx) st["ff1roll-draft-" + FX + "fx-" + i + ".mid"] = d("Fx " + i, ++order, true);
  }
  return st;
}
const fxApp = async (storage) => { const app = await createApp({edition: "player", storage}); app.run(`S.CATALOG = {}; S.player.shuffle = false; S.player.fx = "skip"; S.player.fxGame = {}; albumPlayIdx = async i => { S.albumRun.idx = i % S.albumRun.list.length; S.currentPath = S.albumRun.list[S.albumRun.idx][1]; }`); return app; };
const G = `playerGames().find(g => g.id === "loc:snes/fx-quest")`;

test("sound effects rule (#1630 §3.1): his mark beats the verdict either way; no mark, the verdict", async () => {
  const app = await fxApp({});
  assert.equal(app.run(`effectRule({isEffect: true}, false)`), false);
  assert.equal(app.run(`effectRule({isEffect: false}, true)`), true);
  assert.equal(app.run(`effectRule({isEffect: true}, null)`), true);
  assert.equal(app.run(`effectRule({isEffect: false}, undefined)`), false);
  assert.equal(app.run(`effectRule(null, undefined)`), false);
});

test("sound effects split (#1630): 14 songs + 9 effects → 14 / 9; a game whose every track is an effect plays them all as songs", async () => {
  const app = await fxApp({...fxGame(14, 9), "ff1roll-draft-albums/nes/noise-pack/a.mid": JSON.stringify({capture: true, title: "A", order: 1, effect: {isEffect: true, reason: "x", v: 1}}), "ff1roll-draft-albums/nes/noise-pack/b.mid": JSON.stringify({capture: true, title: "B", order: 2, effect: {isEffect: true, reason: "x", v: 1}})});
  assert.equal(app.run(`${G}.songs.length`), 14);
  assert.equal(app.run(`${G}.effects.length`), 9);
  assert.equal(app.run(`playerGameMeta(${G}, false, true)`), "SNES · 14 songs · 9 sound effects", "the game page counts both");
  assert.equal(app.run(`playerGameMeta(${G}, false)`), "SNES · 14 songs", "the Library row: songs only");
  const pack = `playerGames().find(g => g.id === "loc:nes/noise-pack")`;
  assert.equal(app.run(`${pack}.songs.length`), 2);
  assert.equal(app.run(`${pack}.effects.length`), 0);
});

test("sound effects skip (#1630 §5.3–4): Play, Shuffle ×50, Next past the last song, Next with no run — never an effect; a tapped effect plays in the effects and Next stays there", async () => {
  const app = await fxApp(fxGame(6, 4));
  const fxPaths = j(app.run(`${G}.effects.map(s => s[1])`));
  const noFx = (what) => { for (const p of j(app.run("S.albumRun.list.map(s => s[1])"))) assert.ok(!fxPaths.includes(p), what + ": " + p); };
  app.run(`playerQueueStart(${G}.songs, 0)`); noFx("Play");
  for (let i = 0; i < 50; i++) { app.run(`S.player.shuffle = true; playerQueueStart(${G}.songs, ${i % 6})`); noFx("Shuffle"); }
  app.run(`S.player.shuffle = false; playerQueueStart(${G}.songs, 5)`);
  for (let i = 0; i < 8; i++) { app.run("playerNext()"); assert.ok(!fxPaths.includes(app.run("S.currentPath")), "Next from the last song"); }
  app.run(`S.albumRun = null; S.currentPath = ${JSON.stringify(FX + "song-3.mid")}; playerQueueFromCurrent()`); noFx("Next with no run");
  app.run(`playerQueueStart(${G}.effects, 3)`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Fx 1", "Fx 2", "Fx 3", "Fx 4"], "a tapped effect: the effects only");
});

test("sound effects modes (#1630 §3.3, §5.5): Play with the songs puts them in game order, tagged; a game's own choice beats the device's; the device's value clears it; both prefs round-trip", async () => {
  const app = await fxApp(fxGame(3, 2));
  app.run(`playerSetFx("play")`);
  assert.deepEqual(j(app.run(`${G}.songs.map(s => s[0])`)), ["Song 1", "Fx 1", "Song 2", "Fx 2", "Song 3"]);
  assert.deepEqual(j(app.run(`${G}.tagged`)), [FX + "fx-1.mid", FX + "fx-2.mid"]);
  assert.equal(app.run(`playerGameMeta(${G}, false, true)`), "SNES · 5 tracks");
  app.run(`playerSetFxGame("loc:snes/fx-quest", "skip")`);
  assert.equal(app.run(`${G}.songs.length`), 3, "the game's own Skip beats the device's Play");
  assert.equal(app.run(`songLS.getItem("nr-player-fxgame")`), JSON.stringify({"loc:snes/fx-quest": "skip"}));
  app.run(`playerSetFxGame("loc:snes/fx-quest", "play")`);
  assert.equal(app.run(`songLS.getItem("nr-player-fxgame")`), null, "the device's own value: the entry goes");
  app.run(`playerSetFxGame("loc:snes/fx-quest", "skip"); S.player.fx = "skip"; S.player.fxGame = {}; playerPrefsLoad()`);
  assert.equal(app.run("S.player.fx"), "play");
  assert.deepEqual(j(app.run("S.player.fxGame")), {"loc:snes/fx-quest": "skip"});
  // a running queue follows a change of mode: the song playing plays on
  app.run(`S.player.fxGame = {}; playerSetFx("skip"); playerQueueStart(${G}.songs, 1); playerSetFx("play")`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Song 1", "Fx 1", "Song 2", "Fx 2", "Song 3"]);
  assert.equal(app.run("S.albumRun.list[S.albumRun.idx][0]"), "Song 2");
});

test("sound effects move (#1630 §3.4, §5.6): a move writes effectUser on that one track; no other stub changes; the playing track plays on and leaves Up next", async () => {
  const app = await fxApp(fxGame(4, 2));
  const stubs = () => Object.fromEntries(j(app.run(`${G}.all.map(s => s[1])`)).map(k => [k, app.run(`songLS.getItem(${JSON.stringify("ff1roll-draft-" + k)})`)]));
  app.run(`playerQueueStart(${G}.songs, 1)`); // Song 2 playing
  const before = stubs();
  app.run(`playerMoveTrack(${G}, ${JSON.stringify(FX + "song-2.mid")}, true)`);
  const after = stubs();
  for (const k of Object.keys(before)) {
    if (k === FX + "song-2.mid") assert.deepEqual(JSON.parse(after[k]), {...JSON.parse(before[k]), effectUser: true});
    else assert.equal(after[k], before[k], k + " untouched");
  }
  assert.deepEqual(j(app.run(`${G}.effects.map(s => s[0])`)), ["Fx 1", "Song 2", "Fx 2"], "it sits in the effects, in game order");
  assert.equal(app.run("S.currentPath"), FX + "song-2.mid", "still playing");
  assert.equal(app.run("S.albumRun.list[S.albumRun.idx][0]"), "Song 2");
  assert.deepEqual(j(app.run("S.player.queueOrig.map(s => s[0])")), ["Song 1", "Song 3", "Song 4"], "Up next holds the songs");
  app.run("playerNext()");
  assert.equal(app.run("S.currentPath"), FX + "song-3.mid", "Next goes on to the next song");
  // the Song button: back the other way, and an effect the verdict made becomes a song
  app.run(`playerMoveTrack(${G}, ${JSON.stringify(FX + "fx-1.mid")}, false)`);
  assert.deepEqual(j(app.run(`${G}.songs.map(s => s[0])`)), ["Song 1", "Fx 1", "Song 3", "Song 4"]);
  assert.equal(JSON.parse(app.run(`songLS.getItem("ff1roll-draft-${FX}fx-1.mid")`)).effect.isEffect, true, "the verdict stays as it was");
  // a published (bundled) game cannot be moved: it has no stub
  assert.equal(app.run(`playerMoveTrack({local: false}, "x", true)`), false);
  // press and hold: the one line, the way that track is not
  assert.deepEqual(j(app.run(`playerTrackMenuItems(${G}, ${JSON.stringify(FX + "song-2.mid")}).map(i => i.label)`)), ["Move to songs"]);
  assert.deepEqual(j(app.run(`playerTrackMenuItems(${G}, ${JSON.stringify(FX + "song-1.mid")}).map(i => i.label)`)), ["Move to sound effects", "Composer…"], "a song also: its composer (an effect carries none)");
});

test("sound effects replace (#1630 §3.6, §5.7): the successor carries his mark; the trashed copy keeps its own; Put back returns it with its flags", async () => {
  const old = FX + "battle.mid", neu = FX + "battle-theme.mid";
  const stub = (t, extra) => JSON.stringify({capture: true, title: t, order: 1, src: "battle.spc", effect: {isEffect: false, reason: "loops", v: 1}, ...extra});
  const app = await fxApp({["ff1roll-draft-" + old]: stub("Battle", {effectUser: true, composerUser: "His Own Name"}), ["ff1roll-draft-" + neu]: stub("Battle Theme")});
  const r = j(app.run(`impReplaceFinish({old: [{key: ${JSON.stringify(old)}, order: 1, src: "battle.spc"}], dir: "snes/fx-quest/", zip: "fx.zip", prev: []}, [{key: ${JSON.stringify(neu)}, order: 1, src: "battle.spc"}])`));
  assert.deepEqual(r.moved, {[old]: neu});
  assert.equal(JSON.parse(app.run(`songLS.getItem("ff1roll-draft-${neu}")`)).effectUser, true, "the successor carries it");
  assert.equal(JSON.parse(app.run(`songLS.getItem("ff1roll-draft-${neu}")`)).composerUser, "His Own Name", "and his composer text (Composer…)");
  assert.equal(app.run(`songLS.getItem("ff1roll-draft-${old}")`), null, "the old one went to the trash");
  const rec = JSON.parse(app.run(`songLS.getItem(${JSON.stringify(r.trash)})`));
  assert.equal(JSON.parse(rec.songs[0][1]).effectUser, true, "the trashed copy keeps its own");
  app.run(`impTrashUndo([${JSON.stringify(r.trash)}])`);
  assert.equal(JSON.parse(app.run(`songLS.getItem("ff1roll-draft-${old}")`)).effectUser, true, "Put back: with its flags");
});

test("sound effects import (#1630 §3.5, §5.8): no effects, no line; some, the two numbers; the button's setting changes the words; ▶ Play starts a song", async () => {
  const app = await fxApp(fxGame(3, 2));
  const keys = j(app.run(`${G}.all.map(s => s[1])`));
  app.context.__q = {done: true, albums: [
    {st: "done", job: {items: keys.map(key => ({st: "done", key}))}},
    {st: "done", job: {items: [{st: "done", key: FX + "song-1.mid"}]}},
  ]};
  assert.equal(app.run("impFxLine(__q)"), "Also 2 sound effects, in 1 of the games. They are at the bottom of each game, and Play, Next and Shuffle skip them.");
  assert.equal(app.run("impAlbumFx(__q.albums[0])"), 2);
  app.context.__q0 = {done: true, albums: [{st: "done", job: {items: [{st: "done", key: FX + "song-1.mid"}]}}]};
  assert.equal(app.run("impFxLine(__q0)"), "");
  app.run(`playerSetFx("play")`);
  assert.match(app.run("impFxLine(__q)"), /they play with the songs\. Change it in Settings\.$/);
  app.run(`playerSetFx("skip"); impPlayTarget = () => "albums/snes/fx-quest"; impSheetClose = () => {}; playerPlayImported()`);
  assert.equal(app.run("S.currentPath"), FX + "song-1.mid");
});

test("sound effects menus (#1630 §5.9): the group shows for an imported game with effects; Mark sound effects… for every imported game; the Mark page has a worded button per track", async () => {
  const app = await fxApp({...fxGame(2, 1), "ff1roll-draft-albums/nes/plain/a.mid": JSON.stringify({capture: true, title: "A", order: 1, effect: {isEffect: false, reason: "loops", v: 1}})});
  const labels = g => j(app.run(`playerMenuItems(${g}).map(i => i.heading ? "# " + i.heading : i.label + (i.checked ? " ✓" : ""))`));
  assert.deepEqual(labels(G).slice(-7), ["# Sound effects · 1", "Skip ✓", "Play with the songs", "# Cover", "Choose a cover…", "Mark sound effects…", "Remove from this device…"]); // the Cover lines (./covers.js) sit before Mark
  assert.deepEqual(labels(`playerGames().find(g => g.id === "loc:nes/plain")`).slice(-2), ["Mark sound effects…", "Remove from this device…"]);
  app.run(`playerMarkOpen("loc:snes/fx-quest")`);
  const btns = j(app.run(`(() => { const out = []; const w = n => { if (!n) return; if (n.className === "psfxmove") out.push(n.getAttribute("aria-label")); for (const c of n.children || []) w(c); }; w(document.getElementById("playerbody")); return out; })()`));
  assert.deepEqual(btns, ["Move Song 1 to sound effects", "Move Fx 1 to songs", "Move Song 2 to sound effects"]);
  app.run(`playerMarkDone()`);
  assert.equal(app.run("S.player.mark"), null);
});
