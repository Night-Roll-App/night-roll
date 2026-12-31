// Songs an older reader read wrong (src/import/read-again.js, #3827): the album he opens or plays is read again first,
// before its song sounds; then albums that are one tune, the other N64 albums, the rest. And what the player does with
// a song whose notes are still the old ones. Made-up albums; the reader itself is stood in for (tests/n64-rare,
// gbs-chip, nes-chip and psx-voices run the real ones through the same pass).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp, makeFakeIdb } from "./harness.mjs";
import { writeSongMidi } from "../tools/nsf/midi-write.mjs";

const S = JSON.stringify, key = (dir, i) => "albums/" + dir + "/song-" + i + ".mid";
// albums: {folder: {n: songs, same: one tune for all, chip, tables: the reader reads this album differently now}}
async function player(albums, more = "") {
  const app = await createApp({edition: "player", idb: makeFakeIdb()});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__albums = albums; app.context.__log = [];
  await app.run(`(async () => {
    await kvOpen();
    chipModules = async kind => ({kind});
    for (const c of ["usf", "psf", "psf2"]) IMP_READ_AGAIN[c] = {...IMP_READ_AGAIN[c], ready: undefined, rev: async (M, f) => { const a = __albums[__by[f.bytes[0]]]; return a.tables ? a.rev || (M.kind === "usf" ? 2 : 1) : null; }};
    globalThis.__by = Object.keys(__albums); globalThis.__slow = 0; globalThis.__bad = new Set();
    capWorkerCapture = async (sess, src, prog, abort) => {
      const dir = __by[src.bytes[0]], i = src.bytes[1]; __log.push(dir + " " + i);
      for (let t = 0; t < __slow; t++) { prog(t / __slow); await new Promise(r => setTimeout(r, 20)); if (abort()) { __log.push("dropped " + dir + " " + i); throw new Error("stopped"); } }
      if (__bad.has(dir)) throw new Error("cannot read");
      return {cap: {bytes: __midi(40 + i), secs: 2, looped: false}};
    };
    capWorkerStop = () => {};
    for (const [d, a] of Object.entries(__albums)) for (let i = 1; i <= a.n; i++) {
      const k = "albums/" + d + "/song-" + i + ".mid", p = a.same ? 60 : 60 + i;
      draftWrite(k, {savedStamp: 0, dirty: true, title: "His " + i, order: i, capture: true, notesRev: 1, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "old part", notes: [{t: 0, d: 96, p, v: 90, ch: 0}]}]});
      await idbNsfPut(d.split("/").pop(), null, {["song-" + i]: {n: 1, secs: 9, bytes: Uint8Array.from([__by.indexOf(d), i])}}, a.chip || "usf", {});
    }
    ${more}
  })()`);
  return app;
}
const midi = p => writeSongMidi({ppq: 96, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: [{name: "ch 0 inst 1", notes: [{t: 0, d: 96, p, v: 90, ch: 0}]}]});
const start = async (albums, more) => { const app = await player(albums, more); app.context.__midi2 = midi; app.run("__midi = __midi2"); return app; };
const until = async f => { for (const t0 = Date.now(); !f();) { if (Date.now() - t0 > 15000) throw new Error("waited in vain: " + S(log(f.app))); await new Promise(r => setTimeout(r, 5)); } };
const log = app => JSON.parse(app.run("JSON.stringify(__log)"));
const stub = async (app, dir, i) => JSON.parse(await app.run(`(async () => JSON.stringify(await draftRead(${S(key(dir, i))})))()`));

test("order: albums that are one tune first, then the other N64 albums, then the rest; an album read right is only marked", async () => {
  const app = await start({"ps1/aaa": {n: 1, chip: "psf", tables: true}, "n64/bbb": {n: 3, tables: true}, "n64/ccc": {n: 3, same: true, tables: true}, "n64/right": {n: 2}});
  assert.equal(await app.run("impReaderBackfill()"), 7);
  assert.deepEqual(log(app).map(x => x.split(" ")[0]).filter((x, i, a) => x !== a[i - 1]), ["n64/ccc", "n64/bbb", "ps1/aaa"]);
  assert.equal((await stub(app, "n64/right", 1)).readRev, 3);
  assert.equal(app.run(`impReadSay("n64/right")`), "", "nothing is said of an album that was read right");
});

test("the song he taps is read before it sounds, with its progress in words; the album in hand is dropped and done later; titles and order stay", async () => {
  const app = await start({"n64/bbb": {n: 3, same: true, tables: true}, "n64/his": {n: 4, tables: true}});
  app.run(`__slow = 40; globalThis.__said = []; setInfo = t => { __said.push(t); };
    loadSong = async p => { __log.push("opened " + p.split("/").pop() + " rev " + (JSON.parse(songLS.getItem("ff1roll-draft-" + p)).readRev || 0)); S.songKey = p; S.song = {tracks: []}; return true; };
    play = Object.assign(async () => { __log.push("sounds"); }, play);`);
  const pass = app.run("impReaderBackfill()");
  await until(Object.assign(() => log(app).length, {app}));
  app.run(`playerQueueStart([1, 2, 3, 4].map(i => ["", "albums/n64/his/song-" + i + ".mid"]), 2)`);
  await until(Object.assign(() => log(app).includes("sounds"), {app}));
  assert.deepEqual(log(app).slice(0, 5), ["n64/bbb 1", "dropped n64/bbb 1", "n64/his 3", "opened song-3.mid rev 3", "sounds"]);
  assert.ok(JSON.parse(app.run("JSON.stringify(__said)")).some(t => t === "Reading this song again with the new version… 0 of 4 songs done."));
  assert.equal(app.run(`impReadSay("n64/his")`), "Reading this game’s songs again with the new version: 1 of 4.");
  app.run("__slow = 0"); await pass;
  assert.deepEqual(log(app).filter(x => /^n64/.test(x)), ["n64/bbb 1", "n64/his 3", "n64/his 4", "n64/his 1", "n64/his 2", "n64/bbb 1", "n64/bbb 2", "n64/bbb 3"], "the song after it next, then the rest of his album");
  const d = await stub(app, "n64/his", 3);
  assert.deepEqual([d.title, d.order, d.tracks[0].name, d.tracks[0].notes[0].p], ["His 3", 3, "ch 0 inst 1", 43]);
  assert.equal(app.run(`impReadSay("n64/his")`), "All 4 songs were read again.");
});

test("opening a game's page puts its album next; with nothing to read again nothing starts", async () => {
  const app = await start({"n64/bbb": {n: 3, same: true, tables: true}, "n64/his": {n: 2, tables: true}});
  app.run(`impReadWant("n64/his")`); await app.run("S.readAgain.run");
  assert.deepEqual(log(app).slice(0, 2), ["n64/his 1", "n64/his 2"]);
  app.run(`impReadWant("n64/his")`); assert.equal(app.run("S.readAgain.run"), null);
});

test("a song that cannot be read again plays as it was, and nothing says it was read", async () => {
  const app = await start({"n64/his": {n: 2, tables: true}}, `__bad.add("n64/his");`);
  assert.equal(await app.run(`impReadFirst(${S(key("n64/his", 1))})`), true); await app.run("S.readAgain.run");
  const d = await stub(app, "n64/his", 1);
  assert.deepEqual([d.tracks[0].name, d.title], ["old part", "His 1"]);
  assert.equal(app.run(`impReadSay("n64/his")`), "");
  assert.equal(app.run("play.waiting"), false);
});

test("the count is of the whole game, also after a second start; one that could not be read is named then too", async () => {
  const app = await start({"n64/his": {n: 4, tables: true}});
  app.run(`__slow = 10; for (const i of [1, 2]) { const k = "ff1roll-draft-albums/n64/his/song-" + i + ".mid"; songLS.setItem(k, JSON.stringify({...JSON.parse(songLS.getItem(k)), readRev: 2, ...(i === 1 ? {readBad: 1} : {})})); } globalThis.__p = impReaderBackfill()`);
  await until(Object.assign(() => app.run(`impReadSay("n64/his")`), {app}));
  assert.match(app.run(`impReadSay("n64/his")`), /: [23] of 4\.$/); await app.run("__p");
  assert.equal(app.run(`impReadSay("n64/his")`), "3 songs were read again. 1 could not be read again and plays as before.");
});

test("the tap draws the new song's bar at 0, also when the song is read again first: never the last song's spot, playing or paused", async () => {
  for (const was of ["S.playing = true; S.playOffset = 40; S.playT0 = S.audio.currentTime; S.loopSeg = {start: 0, end: 100}", "S.playing = false; S.player.pausedAt = 40"]) {
    const app = await start({"n64/his": {n: 2, tables: true}}, "__slow = 30;"), last = "albums/originals/x/long.mid", his = key("n64/his", 1);
    app.run(`S.song = {ppq: 480, tempos: [{tick: 0, usq: 500000, sec: 0}], timesig: [4, 4], tracks: []}; S.songEndTick = 480 * 200; S.currentPath = S.songKey = ${S(last)}; ensureAudio(); ${was}; playerProgress()`);
    assert.ok(app.run("S.player.shown.sec") >= 40, "the last song's spot is on the bar");
    app.run(`playerQueueStart([["", ${S(last)}], ["", ${S(his)}]], 1)`);
    assert.deepEqual(JSON.parse(app.run("JSON.stringify([S.player.shown, play.waiting])")), [{key: his, sec: 0}, true], was);
    app.run("playCancel(); __slow = 0"); await app.run("S.readAgain.run");
  }
});

test("a second tap while it is read takes the play back; another song tapped meanwhile wins", async () => {
  const app = await start({"n64/his": {n: 2, tables: true}}, "__slow = 30;");
  const go = app.run(`S.currentPath = ${S(key("n64/his", 1))}; impReadFirst(S.currentPath)`);
  await until(Object.assign(() => log(app).length, {app})); assert.equal(app.run("play.waiting"), true); app.run("playCancel()"); // it is in hand
  assert.equal(await go, false); assert.equal(app.run("!!S.readAgain.cover"), true, "the old notes stay off the screen while it is still read"); app.run("__slow = 0"); await app.run("S.readAgain.run");
  assert.equal((await stub(app, "n64/his", 1)).readRev, 3, "it is read all the same");
});

test("the next start goes on where this one stopped; an import holds it up and the tick starts it again", async () => {
  const app = await start({"n64/his": {n: 4, tables: true}});
  app.run(`globalThis.__busy = impRunning; impRunning = () => __log.length >= 2`);
  await app.run("impReaderBackfill()"); assert.equal(log(app).length, 2); assert.equal(app.run("S.readAgain.held"), true);
  assert.match(app.run(`impReadSay("n64/his")`), /^After the import, /);
  app.run("impReadTick()"); assert.equal(app.run("S.readAgain.run"), null, "still importing");
  app.run("impRunning = __busy; impReadTick()"); await app.run("S.readAgain.run");
  assert.deepEqual(log(app), ["n64/his 1", "n64/his 2", "n64/his 2", "n64/his 3", "n64/his 4"], "the song it was stopped in once more, the one before it not");
});

test("a song's measured loudness is kept by its file: that one is forgotten too", async () => {
  const app = await start({"n64/his": {n: 1, tables: true}});
  app.run(`globalThis.__slot = loudCacheSlot(loudFileHash(Uint8Array.from([0, 1])) + ":1"); songLS.setItem(__slot, '{"lufs":-9.6,"peak":5.8}')`);
  await app.run("impReaderBackfill()");
  assert.equal(app.run("songLS.getItem(__slot)"), null);
});

test("notes from an older reading: every part of the game's sound is heard and no old note on a synth voice; Night Roll and a fixed-channel chip are as they were", async () => {
  const at = async edition => {
    const app = await createApp(edition ? {edition} : {});
    app.run(`S.songKey = chip.key = "x"; chip.kind = "usf"; S.song = {tracks: [{name: "ch 0 drums", notes: []}, {name: "ch 1 inst 2", notes: []}]}; chip.buffers = {"ch 0 inst 4": {numberOfChannels: 2}, "ch 1 inst 2": {numberOfChannels: 2}}`);
    return app;
  };
  const app = await at("player");
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify([chipStrange(), chipPartTrack("ch 0 inst 4"), chipPartTrack("ch 1 inst 2")])`)), [true, 0, 1]);
  app.run(`S.song = {tracks: [{name: "ch 0 inst 4", notes: []}, {name: "ch 1 inst 2", notes: []}]}`);
  assert.equal(app.run("chipStrange()"), false, "read again: each part on its own track");
  app.run(`chip.kind = "nsf"; S.song = {tracks: [{name: "pulse1", notes: []}]}; chip.buffers = {pulse1: {}, noise: {}}`);
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify([chipStrange(), chipPartTrack("noise")])`)), [false, -1], "a silent channel has no track by right");
  const roll = await at(null);
  assert.deepEqual(JSON.parse(roll.run(`JSON.stringify([chipStrange(), chipPartTrack("ch 0 inst 4")])`)), [false, -1]);
});

test("a part that comes with its place, left and right, is not moved there twice; his own pan counts; a synth voice keeps the file's", async () => {
  const app = await createApp({edition: "player"});
  app.run(`S.songKey = chip.key = "x"; chip.kind = "usf"; S.song = {tracks: [{name: "a", midiPan: 0.5, notes: []}, {name: "b", midiPan: 0.5, pan: -0.25, notes: []}, {name: "c", midiPan: 0.5, notes: []}, {name: "d", midiPan: 0.5, notes: []}]}; chip.buffers = {a: {numberOfChannels: 2}, b: {numberOfChannels: 2}, d: {numberOfChannels: 1}}; S.levels = {chipTracks: new Set([0, 1, 3])}`);
  assert.deepEqual(JSON.parse(app.run(`JSON.stringify([0, 1, 2, 3].map(trackPanNow))`)), [0, -0.25, 0.5, 0.5]);
});

test("a song that was read again once is read again when the reader's answer is higher, and only then (#3837)", async () => {
  const at1 = `for (const d of ["n64/sdk", "n64/ead", "n64/once"]) for (const i of [1, 2]) { const k = "ff1roll-draft-albums/" + d + "/song-" + i + ".mid"; songLS.setItem(k, JSON.stringify({...JSON.parse(songLS.getItem(k)), readRev: 1})); }`;
  const app = await start({"n64/sdk": {n: 2, tables: true}, "n64/ead": {n: 2}, "n64/once": {n: 2, tables: true, rev: 1}}, at1);
  assert.equal(await app.run("impReaderBackfill()"), 2);
  assert.deepEqual(log(app), ["n64/sdk 1", "n64/sdk 2"]);
  for (const d of ["n64/sdk", "n64/ead", "n64/once"]) assert.equal((await stub(app, d, 1)).readRev, 3, d);
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
  // revision 3 (#3863): of the albums read at 2 only the one whose reader answers 3; its measured loudness is forgotten though its notes are the same
  const two = await start({"n64/sides": {n: 2, tables: true, rev: 3}, "n64/sdk": {n: 2, tables: true}}, at1.replace('["n64/sdk", "n64/ead", "n64/once"]', '["n64/sides", "n64/sdk"]').replace("readRev: 1", "readRev: 2") + `const slot = loudCacheSlot("albums/n64/sides/song-1.mid"); songLS.setItem(slot, "{}"); globalThis.__slot = slot;`);
  await two.run("impReaderBackfill()");
  assert.deepEqual(log(two), ["n64/sides 1", "n64/sides 2"]);
  assert.equal(two.run("songLS.getItem(__slot)"), null);
  assert.equal((await stub(two, "n64/sdk", 1)).readRev, 3);
});

test("PlayStation songs read at an older revision are asked once more and read again when the reader answers a later one; PlayStation 2 songs too", async () => {
  const at1 = `for (const [d, readRev] of [["ps1/torn", 1], ["ps1/fine", 1], ["ps1/low", 2], ["ps2/bass", 1]]) for (const i of [1, 2]) { const k = "albums/" + d + "/song-" + i + ".mid"; draftWrite(k, {...JSON.parse(songLS.getItem("ff1roll-draft-" + k)), readRev}); }`;
  const app = await start({"ps1/torn": {n: 2, chip: "psf", tables: true, rev: 2}, "ps1/fine": {n: 2, chip: "psf", tables: true, rev: 1}, "ps1/low": {n: 2, chip: "psf", tables: true, rev: 3}, "ps2/held": {n: 2, chip: "psf2", tables: true}, "ps2/right": {n: 2, chip: "psf2"}, "ps2/bass": {n: 2, chip: "psf2", tables: true, rev: 2}}, at1);
  assert.equal(await app.run("impReaderBackfill()"), 8);
  assert.deepEqual(log(app).sort(), ["ps1/low 1", "ps1/low 2", "ps1/torn 1", "ps1/torn 2", "ps2/bass 1", "ps2/bass 2", "ps2/held 1", "ps2/held 2"]);
  for (const [d, rev] of [["ps1/torn", 3], ["ps1/fine", 3], ["ps1/low", 3], ["ps2/held", 2], ["ps2/right", 2], ["ps2/bass", 2]]) assert.equal((await stub(app, d, 1)).readRev, rev, d);
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
});

test("only what is opened or played is read again: the rest of the library waits, and the start of the app reads nothing (#3849)", async () => {
  const app = await start({"n64/bbb": {n: 3, same: true, tables: true}, "n64/his": {n: 3, tables: true}});
  app.run(`impReadWant("n64/his")`); await app.run("S.readAgain.run");
  assert.deepEqual(log(app), ["n64/his 1", "n64/his 2", "n64/his 3"]);
  assert.equal(app.run("S.readAgain.run"), null);
  app.run("impReadTick()"); assert.equal(app.run("S.readAgain.run"), null);
  app.run(`impReadWant("n64/bbb")`); await app.run("S.readAgain.run");
  assert.deepEqual(log(app).slice(3), ["n64/bbb 1", "n64/bbb 2", "n64/bbb 3"], "the other album when it is opened");
  assert.doesNotMatch(readFileSync(new URL("../src/player/player.js", import.meta.url), "utf8").replace(/^import .*$/gm, ""), /impReaderBackfill/, "the player never starts the whole library");
});
