// The count and the pickup of a MIDI file (to-do #4206): read as the iPad app reads them (the cases are its own, MidiPickupTests), and written
// into the file another program opens. Made-up songs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = c => app.run(c), val = c => JSON.parse(run(`JSON.stringify(${c})`));
const { cases } = JSON.parse(readFileSync(new URL("./fixtures/midi-pickup-cases.json", import.meta.url), "utf8"));
const NOTES = Array.from({length: 12}, (_, i) => ({t: i * 241, d: 100, p: 60 + i, v: 90})); // on no grid: nothing may pull them onto one
const KEY = "local/pickup-made-up.mid";

const vlq = n => { const b = [n & 127]; while ((n >>= 7) > 0) b.unshift((n & 127) | 128); return b; };
const chunk = evs => { // [tick, bytes] in order
  let last = 0; const body = [];
  for (const [t, d] of evs) { body.push(...vlq(t - last), ...d); last = t; }
  body.push(0, 0xFF, 0x2F, 0);
  return [0x4D, 0x54, 0x72, 0x6B, 0, 0, body.length >> 8, body.length & 255, ...body];
};
function file(c) { // the counts in file order, a new track where they go back in time
  const tracks = [[]];
  for (const [t, n, d] of c.counts) {
    const l = tracks.at(-1).at(-1);
    if (l && l[0] > t) tracks.push([]);
    tracks.at(-1).push([t, [0xFF, 0x58, 4, n, Math.log2(d), 24, 8]]);
  }
  tracks.push(NOTES.flatMap(n => [[n.t, [0x90, n.p, n.v]], [n.t + n.d, [0x80, n.p, 64]]]));
  return [0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, c.ppq >> 8, c.ppq & 255, ...tracks.flatMap(chunk)];
}
const parsed = (bytes, foreign = true) => `parseMidi(new Uint8Array(${JSON.stringify(bytes)}).buffer, {trust: true, foreign: ${foreign}})`;
const clear = key => run(`for (const p of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-"]) songLS.removeItem(p + ${JSON.stringify(key)}); S.song = null; S.songKey = null; S.rollnotes = []; S.declaredTs = null; S.declaredPickup = null;`);
const settle = async () => { for (let i = 0; i < 20; i++) { app.tick(20); await new Promise(r => setImmediate(r)); } };

test("the count and the pickup of every case, as in the app; no note moves", () => {
  for (const c of cases) for (const foreign of [true, false]) {
    const s = val(parsed(file(c), foreign));
    assert.deepEqual(s.timesig, c.timesig, c.name);
    assert.equal(s.pickup || 0, c.pickup, c.name);
    assert.deepEqual(s.tracks.map(t => t.notes.map(({t, d, p, v}) => ({t, d, p, v}))), [NOTES], c.name);
  }
});

test("an import keeps the pickup as an annotation and declares no count; set the file's count, and its bars are the file's", async () => {
  for (const c of cases) {
    clear(KEY);
    assert.equal(run(`localMidiKeep(${parsed(file(c))}, "Pickup made up.mid")`), KEY);
    const fits = c.pickup > 0 && c.pickup <= 4 * c.ppq, notes = val(`JSON.parse(songLS.getItem("ff1roll-notes-${KEY}") || "[]")`);
    assert.equal(notes.length, fits ? 1 : 0, c.name);
    if (!fits || c.name.includes("no whole tick")) continue;
    await run(`openDraft("${KEY}")`); await settle();
    assert.equal(run("S.songKey"), KEY);
    assert.equal(val("S.declaredTs"), null, "the count is his to find"); assert.deepEqual(val("effTs()"), [4, 4]);
    assert.ok(Math.abs(run("barStartTick(1)") - c.pickup) < 0.05, c.name);
    assert.deepEqual(val("S.song.tracks[0].notes.map(n => n.t)"), NOTES.map(n => n.t), c.name);
  }
  clear(KEY);
});

test("an import over a song with annotations leaves them as they are", () => {
  clear(KEY);
  const his = JSON.stringify([{b1: 2, q1: 1, text: "mine"}]);
  run(`songLS.setItem("ff1roll-notes-${KEY}", ${JSON.stringify(his)})`);
  run(`localMidiKeep(${parsed(file(cases[0]))}, "Pickup made up.mid")`);
  assert.equal(run(`songLS.getItem("ff1roll-notes-${KEY}")`), his);
  clear(KEY);
});

test("an album of MIDI files: each song has its own pickup", async () => {
  const keys = ["albums/made-up-pickups/one.mid", "albums/made-up-pickups/two.mid"];
  keys.forEach(clear);
  run(`S.pendingMidis = [{name: "One.mid", parsed: ${parsed(file(cases[0]))}}, {name: "Two.mid", parsed: ${parsed(file({ppq: 480, counts: [[0, 3, 4]]}))}}];
       document.getElementById("midalbum").value = "made-up-pickups"; document.getElementById("midcreate").dispatchEvent({type: "click"});`);
  await settle();
  assert.deepEqual(val(`JSON.parse(songLS.getItem("ff1roll-notes-${keys[0]}")).map(n => n.text)`), ["pickup: 1"]);
  assert.equal(run(`songLS.getItem("ff1roll-notes-${keys[1]}")`), null);
  keys.forEach(clear);
});

// ---- out
const song = (ts, pickup, key = "local/out-made-up.mid", ppq = 480) => run(`
  S.song = {ppq: ${ppq}, timesig: [5, 4], tempos: [{tick: 0, usq: 500000, sec: 0}, {tick: ${ppq}, usq: 400000, sec: 0.5}], tracks: [{name: "tune", notes: ${JSON.stringify(NOTES)}}]};
  S.song.rawNotes = null; S.chopS = 0; S.chopE = null; S.appliedChop = null; S.songKey = ${JSON.stringify(key)}; S.rollnotesOrigin = null;
  S.trackState = [{muted: false, solo: false}];
  S.rollnotes = deriveNoteTypes(${JSON.stringify([...(ts ? [{b1: 1, q1: 1, b2: null, q2: null, text: "timesig: " + ts.join("/")}] : []), ...(pickup ? [{b1: 1, q1: 1, b2: null, q2: null, text: "pickup: " + pickup}] : [])])}).map(resolveNote);
  finalizeNotes();`);
const out = () => val(`[...buildExportFiles({parts: "all", formats: {midi: true}}, {engrave: () => []})[0].data]`);
const plain = () => val("[...writeMidi(S.song)]");

test("a count that was set leaves with the file, and its pickup as a short first bar; the notes and the tempos stay", () => {
  for (const ppq of [480, 96]) for (const [ts, beats] of [[[4, 4], [0, 1, 2, 3, 0.5, 1.5, 0.25]], [[3, 4], [0, 1, 2, 0.5]], [[6, 8], [0, 1, 2, 3, 5]]]) for (const p of beats) {
    const what = ts + " after " + p + " at " + ppq;
    song(ts, p, undefined, ppq);
    for (const bytes of [out(), val("[...writeMidi(midiOut())]")]) { // Export, and Download .mid
      const s = val(parsed(bytes));
      assert.deepEqual(s.timesig, ts, what); assert.equal(s.pickup || 0, p * ppq * 4 / ts[1], what);
      assert.deepEqual(s.tracks[0].notes.map(({t, d, p, v}) => ({t, d, p, v})), NOTES, what);
      assert.deepEqual(s.tempos.map(t => [t.tick, t.usq]), [[0, 500000], [ppq, 400000]], what);
    }
  }
  clear("local/out-made-up.mid");
});

test("no count set, a count no MIDI file can state, and a capture: the bytes of before", () => {
  for (const [ts, p, key] of [[null, 0], [null, 1], [[3, 4], 1, "albums/imports/made-up.mid"]]) { song(ts, p, key); assert.deepEqual(out(), plain()); }
  assert.equal(val("midiCountsOut([4, 6], 1, 480)"), null);
  clear("albums/imports/made-up.mid");
});

test("what no count can say, and the short bar as the app writes it", () => {
  const at = (...a) => val(`midiCountsOut(${a.map(x => JSON.stringify(x)).join()}).map(c => [c.tick, c.num, c.den])`);
  assert.deepEqual(at([4, 4], 0.3333, 480), [[0, 4, 4]], "a third of a beat is left out");
  assert.deepEqual(at([4, 4], 4, 480), [[0, 4, 4]]);
  assert.deepEqual(at([4, 4], 2, 480), [[0, 1, 2], [960, 4, 4]]);
  assert.deepEqual(at([4, 4], 3, 480), [[0, 3, 4], [1440, 4, 4]]);
});

test("a count set on an imported file wins over the file's own, which stays in the song", () => {
  song([3, 4], 1);
  run(`S.song.source = {timesigs: [{tick: 0, num: 5, den: 4}], keysigs: []}`);
  const s = val(parsed(out()));
  assert.deepEqual([s.timesig, s.pickup], [[3, 4], 480]);
  assert.deepEqual(val("S.song.source.timesigs"), [{tick: 0, num: 5, den: 4}]);
  clear("local/out-made-up.mid");
});
