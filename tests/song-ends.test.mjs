// Where a captured song ends and repeats in the Retro Player (to-do #4298): a loop note stands where the reading the device
// holds ends, in the ruler's 4/4, and a song that repeats from its start does it at its own end, not at the end of a bar.
// Made-up songs, the same beat all through: 120 bpm, a beat is half a second.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp, makeFakeIdb } from "./harness.mjs";
import * as core from "../src/audio/capcore.js"; // whole: a name that is not there fails its own test only

const note = (b1, q1, to) => ({b1, q1, b2: null, q2: null, text: "loop: " + to});
const MARK = {b1: 2, q1: 1, b2: null, q2: null, text: "his own words"};
const song = (beats, timesig = [4, 4]) => ({ppq: 96, timesig, tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "ch 1", notes: Array.from({length: beats}, (_, i) => ({t: i * 96, d: 96, p: 60 + i % 12, v: 90, ch: 0}))}]});

async function player() {
  const app = await createApp({edition: "player", idb: makeFakeIdb()}), C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
  await app.run("kvOpen()");
  return app;
}
// one song as the device holds it, opened → [loops, start, end], and what is stored for it is as it was
async function opened(app, dir, secs, doc, notes) {
  const k = "albums/" + dir + "/x/a.mid", raw = JSON.stringify(notes);
  Object.assign(app.context, {__k: k, __n: raw, __kind: {nes: "nsf", "game-boy": "gbs", ps1: "psf", ps2: "psf2", n64: "usf", snes: "spc"}[dir], __secs: secs, __d: {savedStamp: 0, dirty: true, title: "His", order: 1, capture: true, notesRev: 1, readRev: 9, ...doc}});
  const l = JSON.parse(await app.run(`(async () => {
    draftWrite(__k, __d); songLS.setItem("ff1roll-notes-" + __k, __n); await idbNsfPut("x", null, {a: {n: 1, secs: __secs}}, __kind);
    openDraftDoc(await draftRead(__k), __k); await loadNotes();
    const l = currentLoop(); return JSON.stringify([l.looped, +l.start.toFixed(3), +l.end.toFixed(3)]); })()`));
  assert.equal(app.run('songLS.getItem("ff1roll-notes-" + __k)'), raw, "nothing is written");
  return l;
}

test("PlayStation: a loop note counted in the file's meter brings the song back where the file says", async () => {
  const app = await player(), want = [true, 4, 20]; // beats 8 to 40
  for (const dir of ["ps1", "ps2"]) {
    assert.deepEqual(await opened(app, dir, 20, song(40, [3, 4]), [note(14, 2, "3.3"), MARK]), want, dir + " 3/4");
    assert.deepEqual(await opened(app, dir, 20, song(40, [6, 8]), [note(14, 3, "3.5")]), want, dir + " 6/8");
    assert.deepEqual(await opened(app, dir, 20, song(40), [note(11, 1, "3.1")]), want, dir + " 4/4");
    assert.deepEqual(await opened(app, dir, 20, song(40, [3, 4]), [note(11, 1, "3.1")]), want, dir + ": written in 4/4 by the mended reader");
  }
});

test("PlayStation: a file that opens with a short bar, its note counted in that bar", async () => {
  const app = await player();
  assert.deepEqual(await opened(app, "ps1", 20, song(40), [note(41, 1, "9.1")]), [true, 4, 20]);
  assert.deepEqual(await opened(app, "ps1", 20, song(40), [note(21, 1, "5.1")]), [true, 4, 20]);
  assert.deepEqual(await opened(app, "ps2", 21.5, song(43), [note(41, 1, "9.1")]), [true, 4, 20], "a last note rings on over the repeat");
});

test("one old loop note, left alone and past the song's end, is not followed", async () => {
  const app = await player();
  for (const dir of ["nes", "game-boy", "ps1", "n64"]) assert.deepEqual(await opened(app, dir, 20, song(40), [note(17, 2.5, "3.1.5"), MARK]), [false, 0, 20], dir);
});

test("a song that repeats from its start does so at its own end, in the middle of a bar and after a rest", async () => {
  const app = await player();
  assert.deepEqual(await opened(app, "n64", 19, song(38), []), [false, 0, 19]);
  assert.deepEqual(await opened(app, "nes", 23.5, song(38), []), [false, 0, 23.5]);
  assert.deepEqual(await opened(app, "snes", 19, song(38), []), [false, 0, 20], "a Super Nintendo song's length is its tag's: as before");
  assert.deepEqual(await opened(app, "ps2", 10, song(38), []), [false, 0, 10], "one part runs on past the repeat");
  assert.deepEqual(await opened(app, "ps2", 49, song(38), []), [false, 0, 20], "half a minute of silence is not waited out");
});

test("the PlayStation reader counts its loop note in 4/4, to the tick, whatever meter the file names", async () => {
  const M = {channelGroups: () => [], applySoundingOffsets: () => [], makeMidi: () => new Uint8Array(4)};
  const read = (start, end, last, count = 127) => core.sonySeqCapture(M, "psf", {notes: [{tick: 0, endTick: 48}, {tick: last - 48, endTick: last}], seq: {ppq: 48, tempoMap: [{tick: 0, usq: 500000}], timeSigs: [{tick: 0, num: 3, den: 4}], loop: {start, end, count}}}, 44100, null, null, []);
  const cap = await read(8 * 48, 40 * 48, 40 * 48);
  assert.deepEqual([cap.loopAnchor, cap.loopTarget], [[11, 1], [3, 1]]);
  const odd = await read(8 * 48 + 5, 40 * 48 + 5, 41 * 48), at = a => (a[0] - 1) * 4 + a[1] - 1;
  assert.ok(Math.abs(at(odd.loopTarget) * 48 - 389) < 0.01 && Math.abs(at(odd.loopAnchor) * 48 - 1925) < 0.01);
  const whole = await read(0, 40 * 48, 43 * 48);
  assert.deepEqual([whole.looped, whole.loopAnchor, whole.secs], [true, null, 20], "its last note rings on over the repeat");
  const passage = await read(0, 8 * 48, 40 * 48, 8);
  assert.deepEqual([passage.looped, passage.loopAnchor, passage.secs], [false, null, 20], "a passage played eight times in the middle is not the song's loop");
  assert.equal((await read(0, 40 * 48, 40 * 48, 20)).looped, true);
});

test("a song longer than five minutes: captured to its end, and not cut in an album", async () => {
  assert.equal(core.taggedSecs(683), 684);
  assert.equal(core.taggedSecs(5), 12);
  assert.deepEqual([5, 60, 200, 299, 556].map(core.searchedSecs), [17, 154, 300, 301, 558]);
  const app = await player(), end = (...a) => app.run(`albumEndSec(${JSON.stringify(a).slice(1, -1)})`);
  assert.equal(end({start: 0, end: 684}, 684, false, 2, 300), 684);
  assert.equal(end({start: 20, end: 400}, 400, true, 2, 300), 400, "the repeats are what the cap ends");
  assert.equal(end({start: 0, end: 200}, 200, true, 2, 300), 300);
});

test("a Super Nintendo song that was cut at five minutes is read again; the others are only marked", async () => {
  const app = await player(), C = app.context, asked = [];
  C.__read = s => { asked.push(s); return {bytes: C.__midi, secs: s, looped: false}; };
  const { writeSongMidi } = await import("../tools/nsf/midi-write.mjs");
  C.__midi = writeSongMidi(song(40));
  await app.run(`(async () => {
    chipModules = async kind => ({kind, parseSPC: b => ({tags: {seconds: b[0] * 10}}), spcRepitched: async () => false, runSPCAsync: async () => ({})});
    capWorkerCapture = async () => null; captureChipTrack = async (c, M, p, slot, secs) => __read(secs);
  })()`);
  for (const [name, tag, secs] of [["long", 68, 300], ["short", 12, 121], ["whole", 68, 681]]) {
    C.__d = {savedStamp: 0, dirty: true, title: name, order: 1, capture: true, notesRev: 1, readRev: 1, effectUser: 1, ...song(40)};
    Object.assign(C, {__name: name, __b: Uint8Array.from([tag]), __secs: secs, __n: JSON.stringify([MARK])});
    await app.run(`(async () => { draftWrite("albums/snes/x/" + __name + ".mid", __d); songLS.setItem("ff1roll-notes-albums/snes/x/" + __name + ".mid", __n);
      await idbNsfPut("x", null, {[__name]: {n: 1, secs: __secs, bytes: __b}}, "spc"); })()`);
  }
  await app.run("impReaderBackfill()");
  assert.deepEqual(asked, [681]);
  const rec = JSON.parse(await app.run(`(async () => JSON.stringify(Object.fromEntries(Object.entries((await idbNsfGet("x")).tracks).map(([k, t]) => [k, t.secs]))))()`));
  assert.deepEqual(rec, {long: 681, short: 121, whole: 681});
  const d = JSON.parse(await app.run(`(async () => JSON.stringify(await draftRead("albums/snes/x/long.mid")))()`));
  assert.deepEqual([d.title, d.effectUser, d.readRev], ["long", 1, 2]);
  assert.deepEqual(JSON.parse(app.run(`songLS.getItem("ff1roll-notes-albums/snes/x/long.mid")`)), [MARK]);
});

test("loop count ∞: a song without a loop note comes round too, in the console's stream as in the clock", async () => {
  const app = await createApp({intervals: true}), val = c => JSON.parse(app.run(`JSON.stringify(${c})`));
  app.run(`S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "t", notes: [{t: 0, d: 1920, p: 60, v: 80}]}]};
    S.songKey = "midi/test.mid"; S.rollnotes = []; S.trackState = [{muted: false, solo: false}]; computeSongEnd(); S.song.capEnd = 1680;
    S.albumRun = {album: "T", list: [["a", "x"], ["b", "y"]], idx: 0, passes: Infinity, gen: 0}; globalThis.__p = 0; play(0, {noCountIn: true}).then(() => __p++);`);
  for (let i = 0; i < 40 && val("__p") < 1; i++) { app.tick(50); await new Promise(r => setImmediate(r)); }
  assert.deepEqual(val("[S.albumEndAbs, S.loopSeg.start, S.loopSeg.end]"), [null, 0, 1.75]);
  assert.deepEqual(val("chipSegments(0, S.loopSeg, 1, 0, null, 0).slice(0, 2)"), [{when: 0, tapeFrom: 0, tapeTo: 1.75}, {when: 1.75, tapeFrom: 0, tapeTo: 1.75}]);
  app.run("stop(); S.albumRun = null;");
});
