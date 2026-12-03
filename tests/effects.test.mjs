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
  assert.equal(heads()[0].textContent, "▸ Sound effects (2)");
  heads()[0].click();
  assert.equal(heads()[0].textContent, "▾ Sound effects (2)");
  // an effect outside its fold (review S3): Next from it stays in the effects; a Recent row of one plays it
  app.run(`S.albumRun = null; S.currentPath = ${JSON.stringify(ct + "ozzie-scream.mid")}; playerQueueFromCurrent()`);
  assert.deepEqual(j(app.run("S.albumRun.list.map(s => s[0])")), ["Ozzie Scream", "Earthquake"], "an effect's queue is the effects");
  assert.equal(app.run("S.albumRun.idx"), 0, "at the effect, not at song 1");
  app.run(`localStorage.setItem("ff1roll-recent", JSON.stringify([{key: ${JSON.stringify(ct + "earthquake.mid")}, title: "Earthquake"}])); S.currentPath = null; S.player.libGame = null; S.player.search = ""; playerSheetOpen("library")`);
  app.run("S.starts = []; { const q = playerQueueStart; playerQueueStart = (songs, i) => S.starts.push([songs.map(s => s[0]), i]); }");
  app.run(`(() => { const out = []; const w = n => { if (!n) return; if (String(n.className || "").split(" ").includes("psrecent") || (n.classList && n.classList.contains("psrecent"))) out.push(n); for (const c of n.children || []) w(c); }; w(document.getElementById("playerbody")); out[0].click(); })()`);
  assert.deepEqual(j(app.run("S.starts")), [[["Ozzie Scream", "Earthquake"], 1]], "a Recent effect plays, in the effects");
  // Remove counts what goes (review S2)
  app.run("S.asks = []; appConfirm = (...a) => new Promise(res => S.asks.push({a, res}))");
  app.run(`playerMenuRemove(playerGames().find(g => g.id === "loc:snes/chrono-trigger"))`);
  assert.match(app.run("S.asks[0].a[1]"), /and its 2 songs and 2 sound effects leave this/);
  // removing the game: its effects go with it
  app.run(`S.player.shuffle = false; playerRemoveGame(playerGames().find(g => g.id === "loc:snes/chrono-trigger"))`);
  assert.equal(app.run(`localStorage.getItem("ff1roll-draft-${ct}earthquake.mid")`), null);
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
  const got = b => JSON.parse(app.run(`localStorage.getItem("ff1roll-draft-${ct}${b}.mid")`));
  const verdict = Object.fromEntries(Object.keys(songs).map(b => [b, got(b).effect.isEffect]));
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
    return JSON.parse(app.run(`localStorage.getItem("ff1roll-draft-albums/nes/tmnt/game-over.mid")`)).effect.isEffect;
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
