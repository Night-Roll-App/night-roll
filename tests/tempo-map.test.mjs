// A driver that changes its own speed (Josh #1931, Retro Player: Metal Storm's final boss "gets faster and
// faster … but our bar numbers remain equally spaced … instead of cramming more in each bar there would just be
// tempo increases"). The capture follows the rows with a tempo map (tools/nsf/notes.mjs fitTempoMap), so each
// bar holds the same music and the bars pass faster. Fixtures: tests/fixtures/metal-storm-final-boss.json (the
// rip's reconstructed events, derived data, no ROM bytes) and a register script built here (makeScriptNSF).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "./harness.mjs";
import { parseNSF } from "../tools/nsf/nsf.mjs";
import { makeScriptNSF } from "../tools/nsf/make-test-nsf.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mods = await Promise.all(["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"].map(f => import(pathToFileURL(path.join(ROOT, "tools", f + ".mjs")).href)));
const M = Object.assign({}, ...mods);
const FIX = JSON.parse(readFileSync(path.join(ROOT, "tests", "fixtures", "metal-storm-final-boss.json"), "utf8"));
const fixEvents = () => FIX.events.map(([channel, startFrame, endFrame, midi]) => ({channel, startFrame, endFrame, midi}));

const app = await createApp();
const C = app.context;
C.setTimeout = setTimeout; C.clearTimeout = clearTimeout;
const val = c => JSON.parse(app.run(`JSON.stringify(${c})`));

test("Metal Storm final boss: the rows speed up 15 → 12 → 10 → 9 → 8 → 7 frames; the tempo map has a knot at each, on a beat", () => {
  const events = fixEvents();
  const bpm = M.fitBpm(events, FIX.frameSec, 120);
  const map = M.fitTempoMap(events, FIX.frameSec, bpm);
  assert.ok(map, "a tempo map, not one tempo");
  assert.deepEqual(map.map(k => k.frame), [0, 480, 864, 1504, 1792, 2048], "each speed starts where the driver changed it");
  assert.deepEqual(map.map(k => k.beat), [0, 16, 32, 64, 80, 96], "each change lands on a beat: the same music per section, played faster");
  const rows = [15, 12, 10, 9, 8, 7];
  map.forEach((k, i) => assert.ok(Math.abs(k.bpm / map[0].bpm - rows[0] / rows[i]) < 0.002, `knot ${i}: ${k.bpm} bpm is ${rows[0]}/${rows[i]} of the first`));
  for (const e of events) { // every knot's line puts each onset back within a frame of a 16th
    const b = M.beatsAtFrame(map, e.startFrame, FIX.frameSec);
    const k = [...map].reverse().find(m => m.frame <= e.startFrame);
    assert.ok(Math.abs(b * 4 - Math.round(b * 4)) * 60 / k.bpm / FIX.frameSec / 4 <= 1.0, `${e.channel} at frame ${e.startFrame} sits on a 16th`);
  }
});

test("Metal Storm final boss → MIDI: the bass plays one note per eighth in every section, and the tempo map plays each at its frame", async () => {
  const events = fixEvents();
  const bpm = M.fitBpm(events, FIX.frameSec, 120);
  const map = M.fitTempoMap(events, FIX.frameSec, bpm);
  C.__b = M.makeMidi(events, {bpm, tempoMap: map, frameSec: FIX.frameSec, snap: true});
  const song = val("(() => { const s = parseMidi(__b.buffer, {trust: true}); return {ppq: s.ppq, tempos: s.tempos, tri: s.tracks.find(t => t.name === 'triangle').notes.map(n => n.t)}; })()");
  assert.equal(song.tempos.length, 6, "six tempos");
  const gaps = new Set(song.tri.slice(1).map((t, i) => t - song.tri[i]));
  assert.deepEqual([...gaps], [song.ppq / 2], "every bass onset is an eighth after the last, slow section or fast");
  C.__s = song;
  const fr = events.filter(e => e.channel === "triangle").map(e => e.startFrame).sort((a, b) => a - b);
  const secs = val("__s.tri.map(t => tickToSec(__s, t))");
  secs.forEach((s, i) => assert.ok(Math.abs(s - fr[i] * FIX.frameSec) < FIX.frameSec, `bass note ${i} plays at its frame (${s.toFixed(3)} s vs ${(fr[i] * FIX.frameSec).toFixed(3)} s)`));
  // the own-beat finder (to-do #44) sees the file's grid holding, so the ruler's bars are the file's: they follow the map
  assert.equal(val("findOwnBeat(ownBeatNotes(parseMidi(__b.buffer, {trust: true})), 480)"), null, "no own beat: the file's bars are the music's");
});

test("one steady tempo, or a 4:3 switch (triplets at the same speed), keeps no tempo map", () => {
  const steady = Array.from({length: 64}, (_, k) => ({channel: "pulse1", startFrame: k * 12, endFrame: k * 12 + 10, midi: 60 + (k % 3)}));
  assert.equal(M.fitTempoMap(steady, 1 / 60.0988, M.fitBpm(steady, 1 / 60.0988, 120)), null);
  const trip = [...Array.from({length: 40}, (_, k) => k * 6), ...Array.from({length: 40}, (_, k) => 240 + k * 8)]
    .map((f, k) => ({channel: "pulse1", startFrame: f, endFrame: f + 4, midi: 60 + (k % 3)}));
  assert.equal(M.fitTempoMap(trip, 1 / 60.0988, 150), null, "a 4:3 change is read as triplets: raw timing, as before");
  const dbl = [...Array.from({length: 40}, (_, k) => k * 16), ...Array.from({length: 60}, (_, k) => 640 + k * 8)]
    .map((f, k) => ({channel: "pulse1", startFrame: f, endFrame: f + 4, midi: 60 + (k % 3)}));
  assert.equal(M.fitTempoMap(dbl, 1 / 60.0988, 56.25), null, "twice as many notes is finer notes at the same speed, not a doubled tempo");
});

// a pulse line whose rows speed up: 24 notes 15 frames apart, 24 at 12, 32 at 10 (the Irem driver's steps)
function speedUpWrites() {
  const w = [];
  let f = 10, k = 0;
  for (const [n, step] of [[24, 15], [24, 12], [32, 10]]) for (let i = 0; i < n; i++, k++, f += step) {
    w.push([f, 0x4000, 0xBF], [f, 0x4002, [0xFD, 0xD5, 0xA9][k % 3]], [f, 0x4003, 0x00]);
  }
  w.push([f, 0x4000, 0x30]);
  return w;
}

test("captureChipTrack: a driver speeding up captures as a tempo map — bars pass faster, never fill up", async () => {
  C.__M = M;
  C.__nsf = parseNSF(makeScriptNSF(speedUpWrites()).buffer);
  const cap = await app.run("captureChipTrack('nsf', __M, __nsf, 1, 20, null)");
  assert.ok(cap.snapped, "on the grid, not raw timing");
  assert.deepEqual(cap.tempoMap && cap.tempoMap.map(b => Math.round(b / cap.tempoMap[0] * 100) / 100), [1, 1.25, 1.5], "three speeds: 15, 12, 10 frames a row");
  C.__b = cap.bytes;
  const s = val("(() => { const s = parseMidi(__b.buffer, {trust: true}); return {ppq: s.ppq, tempos: s.tempos.length, t: s.tracks.find(t => t.name === 'pulse1').notes.map(n => n.t)}; })()");
  assert.equal(s.tempos, 3);
  const gaps = new Set(s.t.slice(1).map((t, i) => t - s.t[i]));
  assert.equal(gaps.size, 1, "every row is the same note value in every section: " + [...gaps]);
});
