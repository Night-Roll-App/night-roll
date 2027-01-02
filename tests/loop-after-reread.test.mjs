// A song read again by a newer reader plays to its real end (to-do #4292): the old reading's loop note, when it named half a
// beat ("loop: 2.4.5"), stayed beside the new one, and its bars, counted at the old tempo, made the song jump back early.
// Made-up songs; the reader is stood in for.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp, makeFakeIdb } from "./harness.mjs";
import { writeSongMidi } from "../tools/nsf/midi-write.mjs";

const OLD = {b1: 6, q1: 2.5, b2: null, q2: null, text: "loop: 2.4.5"}, NEW = {b1: 11, q1: 1, b2: null, q2: null, text: "loop: 3.3"};
const MARK = {b1: 2, q1: 1, b2: null, q2: null, text: "his own words"}, REAL = [5, 20]; // loop body at 120 bpm: 3.3 to 11.1
const song = bpm => ({ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 6e7 / bpm}], tracks: [{name: "pulse1", notes: Array.from({length: 40}, (_, i) => ({t: i * 96, d: 96, p: 60 + i % 12, v: 90, ch: 0}))}]});

async function player(edition = "player") {
  const app = await createApp({edition, idb: makeFakeIdb()}), C = app.context;
  C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
  C.__put = (k, notes, more) => { C.__d = {savedStamp: 0, dirty: true, title: "His", order: 1, capture: true, notesRev: 1, ...more, ...song(more && more.bpm || 120)}; C.__n = notes;
    app.run(`draftWrite(${JSON.stringify(k)}, __d); songLS.setItem("ff1roll-notes-" + ${JSON.stringify(k)}, JSON.stringify(__n))`); };
  await app.run("kvOpen()");
  return app;
}
const loopOf = async (app, k) => JSON.parse(await app.run(`(async () => { openDraftDoc(await draftRead(${JSON.stringify(k)}), ${JSON.stringify(k)}); await loadNotes(); const l = currentLoop(); return JSON.stringify([l.looped, +l.start.toFixed(3), +l.end.toFixed(3), S.rollnotes.map(n => n.text)]); })()`));
const stored = (app, k) => JSON.parse(app.run(`songLS.getItem("ff1roll-notes-" + ${JSON.stringify(k)})`));

test("read again: the old reading's loop note goes, also with half a beat in it; his own notes stay", async () => {
  const app = await player(), k = "albums/nes/x/a.mid";
  app.context.__put(k, [OLD, MARK], {bpm: 74});
  app.context.__midi = writeSongMidi(song(120));
  await app.run(`(async () => {
    chipModules = async kind => ({kind});
    IMP_READ_AGAIN.nsf = {...IMP_READ_AGAIN.nsf, ready: undefined, again: async () => ({bytes: __midi, secs: 20, looped: true, loopAnchor: [11, 1], loopTarget: [3, 3]})};
    await idbNsfPut("x", Uint8Array.from([1]), {a: {n: 1, secs: 19.9}}, "nsf");
  })()`);
  assert.equal(await app.run("impReaderBackfill()"), 1);
  assert.deepEqual(stored(app, k), [NEW, MARK]);
  assert.deepEqual(await loopOf(app, k), [true, ...REAL, [MARK.text, NEW.text]]);
});

test("a song that already holds both plays to its end; what is stored stays as it is", async () => {
  const app = await player();
  for (const [name, notes] of [["new first", [NEW, OLD, MARK]], ["sorted since", [OLD, MARK, NEW]]]) {
    const k = "albums/nes/x/" + name[0] + ".mid";
    app.context.__put(k, notes, {readRev: 1});
    assert.deepEqual(await loopOf(app, k), [true, ...REAL, [MARK.text, NEW.text]], name);
    assert.deepEqual(stored(app, k), notes, name);
  }
});

test("only the old note left (the new reading loops from the start): the whole song", async () => {
  const app = await player(), k = "albums/game-boy/x/a.mid";
  app.context.__put(k, [OLD, MARK], {readRev: 1});
  assert.deepEqual(await loopOf(app, k), [false, 0, 20, [MARK.text]]);
});

test("a console whose file states its loop keeps a point before the end, and of two the newest reading's", async () => {
  const app = await player(), early = {...OLD, text: "loop: 2"};
  app.context.__put("albums/ps1/x/a.mid", [early], {});
  assert.deepEqual((await loopOf(app, "albums/ps1/x/a.mid")).slice(0, 3), [true, 2, 10.75]);
  app.context.__put("albums/ps1/x/b.mid", [NEW, OLD], {});
  assert.deepEqual((await loopOf(app, "albums/ps1/x/b.mid")).slice(0, 3), [true, ...REAL]);
});

test("Night Roll itself leaves a loop note where it stands: there a person can set it", async () => {
  const app = await player("web"), k = "albums/nes/x/a.mid";
  app.context.__put(k, [OLD], {});
  assert.deepEqual((await loopOf(app, k)).slice(0, 3), [true, 3.75, 10.75]);
});
