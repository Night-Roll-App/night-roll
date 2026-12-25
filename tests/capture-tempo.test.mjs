// The tempo a capture writes (to-do #2861, tools/nsf/notes.mjs findBeat and fitTiming): read from the notes, never a
// guess near 120 and never a made-up 300; where nothing repeats, the neutral 120 with the notes raw and `tempoSure`
// false. Every capture here is made up in this file: no game's data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { parseNSF } from "../tools/nsf/nsf.mjs";
import { makeScriptNSF } from "../tools/nsf/make-test-nsf.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href)));
const M = Object.assign({}, ...mods);
const FRAME = 1 / 60.0988;
const app = await createApp();
const C = app.context;
C.setTimeout = setTimeout; C.clearTimeout = clearTimeout; C.__M = M;
const val = c => JSON.parse(app.run(`JSON.stringify(${c})`));

// a two-bar tune over a bass, 16 bars, each start rounded to a whole frame as a driver's is
const TUNE = [[0, 0.5, 72], [0.5, 0.5, 74], [1, 1, 76], [2, 0.5, 74], [2.5, 0.5, 72], [3, 1, 67], [4, 1.5, 69], [5.5, 0.5, 71], [6, 2, 72]];
const BASS = [[0, 1, 48], [1, 1, 55], [2, 1, 48], [3, 1, 55], [4, 1, 53], [5, 1, 57], [6, 1, 48], [7, 1, 43]];
function tune(bpm, bars = 16) {
  const f = b => Math.round(b * 60 / bpm / FRAME), out = [];
  for (let r = 0; r < bars / 2; r++) for (const [channel, part] of [["pulse1", TUNE], ["triangle", BASS]])
    for (const [b, d, midi] of part) out.push({channel, startFrame: f(r * 8 + b), endFrame: f(r * 8 + b + d) - 1, midi});
  return out.sort((a, b) => a.startFrame - b.startFrame);
}
// starts with no order in them (a fixed list from a small generator): gaps of 7 to 47 frames
function scattered(n = 1500) {
  let s = 12345, at = 0;
  return Array.from({length: n}, () => { s = (s * 1103515245 + 12345) % 2147483648; const e = {channel: "pulse1", startFrame: at, endFrame: at + 6, midi: 60 + s % 12}; at += 7 + Math.floor(s / 65536) % 41; return e; });
}

test("the made-up 300: where nothing repeats the old cold fit takes 16ths of 3 frames, which any whole-frame starts miss by less; now it is not sure and the notes stay raw", async () => {
  const ev = scattered();
  const miss = u => ev.reduce((a, e) => { const p = e.startFrame / u % 1; return a + Math.min(p, 1 - p); }, 0) / ev.length;
  assert.ok(Math.abs(miss(3) - 2 / 9) < 0.015 && Math.abs(miss(7.5) - 1 / 4) < 0.015, "the cause: " + miss(3) + " of a 16th against " + miss(7.5));
  const old = M.fitBpm(ev, FRAME, 120), grid = 15 / old / FRAME;
  assert.ok(old > 290, "so the guess was " + old);
  assert.ok(ev.every(e => Math.min(e.startFrame % grid, grid - e.startFrame % grid) <= 1.6), "no start can miss such a grid, so the snap gate passed it");
  assert.equal(M.findBeat(ev, FRAME), null);
  assert.deepEqual(await M.fitTiming(ev, FRAME), {bpm: 120, sure: false, snap: false, tempoMap: null, shifts: false});
});

test("a tempo far from 120 is written as it is: the old fit could not leave 102 to 138", async () => {
  for (const [bpm, reads] of [[66, [66]], [80, [80]], [92, [92]], [150, [150, 75]], [164, [164, 82]]]) { // half of a fast one is the same lines
    const t = await M.fitTiming(tune(bpm), FRAME);
    assert.ok(reads.some(r => Math.abs(t.bpm - r) < 0.1), `${bpm} read as ${t.bpm}`);
    assert.ok(t.sure && t.snap && !t.tempoMap, bpm + " bpm: sure, on the lines");
  }
  assert.ok(Math.abs(M.fitBpm(tune(80), FRAME, 120) - 80) > 20, "the case: the seeded fit misses 80");
});

test("a chip effect is not the beat: 1-frame notes back to back on another voice leave the tune's tempo", async () => {
  const ev = tune(92), end = ev[ev.length - 1].startFrame;
  for (let f = 0; f < end; f++) if (f % 40 < 30) ev.push({channel: "pulse2", startFrame: f, endFrame: f + 1, midi: 80 + f % 3});
  const t = await M.fitTiming(ev, FRAME);
  assert.ok(t.sure && Math.abs(t.bpm - 92) < 0.1, "read as " + t.bpm);
  assert.equal(t.snap, false, "the effect's notes sit on no line: the timing stays the chip's");
});

test("fast notes count twice as fast rather than fall off the lines; a driver that speeds up still gets its tempo map", async () => {
  const run = Array.from({length: 256}, (_, k) => ({channel: "pulse1", startFrame: k * 5, endFrame: k * 5 + 4, midi: [60, 64, 67, 72][k % 4]}));
  const t = await M.fitTiming(run.concat(run.filter((_, k) => k % 4 === 0).map(e => ({...e, channel: "triangle", midi: 40, endFrame: e.startFrame + 18}))), FRAME);
  assert.ok(t.snap && t.bpm <= 200.5, "16ths of 5 frames: " + t.bpm);
  const FIX = JSON.parse(readFileSync(path.join(ROOT, "tests", "fixtures", "metal-storm-final-boss.json"), "utf8"));
  const m = await M.fitTiming(FIX.events.map(([channel, startFrame, endFrame, midi]) => ({channel, startFrame, endFrame, midi})), FIX.frameSec);
  assert.deepEqual(m.tempoMap && m.tempoMap.map(k => k.beat), [0, 16, 32, 64, 80, 96]);
  assert.ok(m.sure && m.snap);
});

const PERIOD = [0xFD, 0xD5, 0xA9, 0xE2];
const writes = starts => { const w = starts.flatMap((f, k) => [[f + 10, 0x4000, 0xBF], [f + 10, 0x4002, PERIOD[k % 4]], [f + 10, 0x4003, 0]]); w.push([starts[starts.length - 1] + 30, 0x4000, 0x30]); return w; };
const capture = async starts => { C.__nsf = parseNSF(makeScriptNSF(writes(starts)).buffer); return app.run("captureChipTrack('nsf', __M, __nsf, 1, 40, null)"); };

test("captureChipTrack: a tune at 80 is written at 80 or its double, never 120, with every note on an 8th; nothing repeating is 120, raw, tempoSure false", async () => {
  const beats = []; for (let bar = 0; bar < 8; bar++) for (const b of [0, 0.5, 1, 2, 2.5, 3]) beats.push(bar * 4 + b);
  const cap = await capture(beats.map(b => Math.round(b * 60 / 80 / 0.016639)));
  const times = Math.round(cap.bpm / 80); // the loop kept is a bar or two of plain 8ths: 80 and 160 are both true of it
  assert.ok([1, 2].includes(times) && Math.abs(cap.bpm / times / 80 - 1) < 0.005 && cap.tempoSure && cap.snapped, JSON.stringify({bpm: cap.bpm, sure: cap.tempoSure, snapped: cap.snapped}));
  C.__b = cap.bytes;
  const s = val("(() => { const s = parseMidi(__b.buffer, {trust: true}); return {ppq: s.ppq, usq: s.tempos.map(t => t.usq), t: s.tracks.find(t => t.name === 'pulse1').notes.map(n => n.t)}; })()");
  assert.equal(s.usq.length, 1);
  assert.ok(Math.abs(6e7 / s.usq[0] - cap.bpm) < 0.01);
  assert.deepEqual(s.t, beats.map(b => b * times * s.ppq).slice(0, s.t.length));
  const odd = await capture(scattered(60).map(e => e.startFrame));
  assert.deepEqual([odd.bpm, odd.tempoSure, odd.snapped], [120, false, false]);
});

test("the import row's words: raw timing says the tempo shifts only when it does, else no clear beat", async () => {
  const a = tune(92), at = a[a.length - 1].startFrame + 40, b = tune(101).map(e => ({...e, startFrame: e.startFrame + at, endFrame: e.endFrame + at}));
  assert.ok((await M.fitTiming(a.concat(b), FRAME)).tempoMap, "a clean change gets a tempo map, so no words");
  const fx = l => { const out = l.slice(), end = l[l.length - 1].startFrame; for (let f = l[0].startFrame; f < end; f++) if (f % 40 < 30) out.push({channel: "pulse2", startFrame: f, endFrame: f + 1, midi: 80 + f % 3}); return out; };
  const steady = await M.fitTiming(fx(a), FRAME), changed = await M.fitTiming(fx(a).concat(fx(b)), FRAME); // an effect's notes keep both off the lines
  assert.deepEqual([steady.snap, steady.shifts, changed.snap, changed.shifts], [false, false, false, true], "92 all through, and 92 then 101 bpm");
  const words = c => app.run(`impTimingWords(${JSON.stringify(c)})`);
  assert.equal(words({snapped: false, tempoShifts: true}), " · raw timing (tempo shifts)");
  assert.equal(words({snapped: false, tempoShifts: false}), " · raw timing (no clear beat)");
  assert.equal(words({snapped: true, tempoShifts: false}), "");
  const odd = await capture(scattered(60).map(e => e.startFrame));
  assert.equal(words({snapped: odd.snapped, tempoShifts: odd.tempoShifts}), " · raw timing (no clear beat)", "through the capture");
});

test("a song captured before, and one whose tempo a person set, keep their tempo: only a capture asks for one", () => {
  const src = path.join(ROOT, "src"), users = [];
  for (const f of readdirSync(src, {recursive: true})) if (String(f).endsWith(".js") && /\b(fitTiming|findBeat|fitBpm|tempoSure)\b/.test(readFileSync(path.join(src, String(f)), "utf8"))) users.push(String(f));
  assert.deepEqual(users, [path.join("audio", "capcore.js")], "opening, editing, saving or showing a song never fits a tempo, and no screen reads whether one was sure");
  C.__ev = tune(80);
  C.__old = M.makeMidi(tune(80), {bpm: 300.5, frameSec: FRAME, snap: true}); // what an earlier capture stored
  app.run(`S.song = null; setSong(parseMidi(__old.buffer, {trust: true}), "albums/nes/capture-tempo-test/x.mid");`);
  const stored = () => val("S.song.tempos.map(t => t.usq)");
  const before = stored();
  assert.ok(Math.abs(6e7 / before[0] - 300.5) < 0.1);
  app.run(`S.rollnotes = parseRollnotes("[1.1]\\ntempo: 96").map(resolveNote); finalizeNotes();`);
  assert.equal(val("S.rollnotes[0].tempodir"), 96, "his own tempo stands");
  assert.deepEqual(stored(), before, "and the file's is what it was");
  const again = app.run("parseMidi(writeMidi(S.song).buffer, {trust: true})");
  assert.deepEqual([...again.tempos].map(t => t.usq), before, "saved again: the same tempo");
  app.run(`S.rollnotes = []; finalizeNotes(); S.songKey = null;`);
});
