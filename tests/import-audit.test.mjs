// tools/import-audit.mjs: the import-vs-real-chip check (Josh #1606). The scoring
// on synthetic signals (CI), then the real SNES sets he heard as wrong —
// Dragon Quest I&II and Castlevania Dracula X — when the rips are on this Mac
// (CHIP_MATCH_RIPS, default his iCloud "Retro albums"; CI has none and skips),
// against the reference emulator when tools/chip-ref/build.sh has built it.
// Run: node tools/run-tests.mjs import-audit
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { compareRenders, consoleFilter, matchFiles, matchSong, REFS } from "../tools/import-audit.mjs";
import { parseSPC, createSpcRun } from "../tools/spc/spc.mjs";
import { createSpcStream } from "../tools/spc/apu-render.mjs";

const RATE = 32000;
// a voice: notes [startSec, durSec, hz] as decaying sines
function voice(notes, secs, {delay = 0, ratio = 1, stretch = 1} = {}) {
  const x = new Float32Array(Math.round(secs * RATE));
  for (const [t0, d, hz] of notes) {
    const a = Math.round((t0 * stretch + delay) * RATE), n = Math.round(d * RATE);
    for (let i = 0; i < n && a + i < x.length; i++) x[a + i] += 0.2 * Math.exp(-i / RATE * 2) * Math.sin(2 * Math.PI * hz * ratio * i / RATE);
  }
  return x;
}
function song(voices) {
  const mix = new Float32Array(voices[0].length);
  for (const v of voices) for (let i = 0; i < mix.length; i++) mix[i] += v[i];
  return {mix, voices};
}
const SECS = 8;
const MEL = Array.from({length: 16}, (_, i) => [i * 0.5, 0.45, 220 * 2 ** ((i % 7) / 12)]);
const BASS = Array.from({length: 8}, (_, i) => [i, 0.9, 110 * 2 ** ((i % 4) / 12)]);

test("import-audit scoring: the same song scores 100 with no reasons; a level difference alone is no fault", () => {
  const ref = song([voice(MEL, SECS), voice(BASS, SECS)]);
  const quieter = song([voice(MEL, SECS).map(x => x * 0.6), voice(BASS, SECS).map(x => x * 0.6)]);
  let r = compareRenders(ref, quieter, RATE);
  assert.equal(r.score, 100);
  assert.deepEqual(r.reasons, []);
  assert.ok(Math.abs(r.gainDb + 4.4) < 0.5, "gain −4.4 dB reported, got " + r.gainDb);
  r = compareRenders(ref, song([voice(MEL, SECS).map(x => x / 4), voice(BASS, SECS).map(x => x / 4)]), RATE);
  assert.equal(r.score, 100, "still the same notes");
  assert.deepEqual(r.reasons, ["loudness"], "−12 dB is a loudness fault");
});

test("import-audit scoring: the same notes on other voices are the same notes where a driver hands its voices out; a missing or a wrong one is not pardoned (#3907)", () => {
  const even = MEL.filter((_, i) => i % 2 === 0), odd = MEL.filter((_, i) => i % 2), swap = (a, b) => a.map((x, i) => i % 3 ? x : b[i]);
  const ref = song([voice(even, SECS), voice(odd, SECS), voice(BASS, SECS)]), opts = {handsOut: true};
  const other = song([voice(swap(even, odd), SECS), voice(swap(odd, even), SECS), voice(BASS, SECS)]);
  let r = compareRenders(ref, other, RATE, opts);
  assert.ok(r.score < 70, "voice by voice it is another song: " + r.score);
  assert.ok(r.anyVoice >= 98, "moment by moment it is the same: " + r.anyVoice);
  assert.equal(compareRenders(ref, other, RATE).anyVoice, undefined, "a console whose voices are fixed is not asked");
  r = compareRenders(ref, song([voice(swap(even, odd), SECS), voice(swap(odd, even).filter((_, i) => i % 2), SECS), voice(BASS, SECS)]), RATE, opts);
  assert.ok(r.anyVoice < 90, "missing notes: " + r.anyVoice);
  r = compareRenders(ref, song([voice(swap(even, odd), SECS, {ratio: 2 ** (1 / 12)}), voice(swap(odd, even), SECS), voice(BASS, SECS)]), RATE, opts);
  assert.ok(r.anyVoice < 90, "a semitone off: " + r.anyVoice);
});

test("consoleFilter: the emulator's own weak filter does not ring on after a note (#3907)", () => {
  // a pulse that stands on one side of zero, as the console's does, through a filter that keeps 255/256
  const n = RATE / 2, end = RATE / 5, dc = Float32Array.from({length: n}, (_, i) => i < end && i % 64 < 32 ? 0.3 : 0), y = new Float32Array(n);
  for (let i = 0, was = 0, o = 0; i < n; i++) { o = o * (1 - 1 / 256) + dc[i] - was; was = dc[i]; y[i] = o; }
  const level = x => { let m = 0; for (let i = end + 640; i < end + 1280; i++) m = Math.max(m, Math.abs(x[i])); return m; };
  const want = Float32Array.from(dc); for (let i = 0, was = 0, o = 0; i < n; i++) { o = Math.exp(-2 * Math.PI * 90 / RATE) * o + dc[i] - was; was = dc[i]; want[i] = o; }
  const got = consoleFilter(y, 90, RATE);
  assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 1e-4), "exactly the console's filter");
  assert.ok(level(got) < 1e-3 * 3, "silent 20 ms after the note: " + level(got));
});

test("Game Boy drums of the fastest noise are no louder than the reference's: the step they begin with is the console's own (#3907)", {skip: !existsSync(REFS.gbs.bin()) && "no reference build (tools/chip-ref/build.sh)"}, async () => {
  const { RUNNERS } = await import("../tools/chip-worker.mjs"), { makeScriptGBS } = await import("../tools/gbs/make-test-gbs.mjs"), M = {};
  for (const m of ["gbs/gbs", "gbs/apu-render", "nsf/midi-write", "nsf/notes", "gbs/notes"]) Object.assign(M, await import("../tools/" + m + ".mjs"));
  const log = [[1, 0xFF25, 0xFF], [1, 0xFF17, 0x80], [1, 0xFF18, 0], [1, 0xFF16, 0x80], [1, 0xFF19, 0x86]];
  for (let f = 5; f < 110; f += 6) log.push([f, 0xFF21, 0x61], [f, 0xFF22, 0x00], [f, 0xFF23, 0x80]);
  const r = await matchSong("gbs", RUNNERS.gbs, M, makeScriptGBS(log), ".gbs", 2, 1), n = r.voices[3];
  assert.ok(Math.abs(n.balanceDb) < 4 && n.match > 0.9, "noise: " + JSON.stringify(n));
});

test("import-audit scoring: dropped notes → missing notes; an octave → octave; late start → offset", () => {
  const ref = song([voice(MEL, SECS), voice(BASS, SECS)]);
  let r = compareRenders(ref, song([voice(MEL.filter((_, i) => i % 2), SECS), voice(BASS, SECS)]), RATE);
  assert.ok(r.score < 90, "half the melody gone scores low, got " + r.score);
  assert.ok(r.reasons.includes("missing notes"), r.reasons.join());
  r = compareRenders(ref, song([voice(MEL, SECS, {ratio: 2}), voice(BASS, SECS)]), RATE);
  assert.ok(r.reasons.includes("octave"), "octave: " + r.reasons.join() + " " + JSON.stringify(r.voices[0]));
  r = compareRenders(ref, song([voice(MEL, SECS, {delay: 0.05}), voice(BASS, SECS, {delay: 0.05})]), RATE);
  assert.ok(Math.abs(r.offsetMs - 50) < 6, "offset 50 ms (± one 220 Hz period), got " + r.offsetMs);
  assert.ok(r.reasons.includes("offset"));
  assert.ok(r.score >= 95, "aligned before scoring, got " + r.score);
  assert.ok(!r.reasons.includes("tempo"), "a constant offset is not a tempo fault");
  r = compareRenders(ref, song([voice(MEL, SECS, {stretch: 1.02}), voice(BASS, SECS, {stretch: 1.02})]), RATE);
  assert.ok(r.reasons.includes("tempo"), "2% slow drifts: " + r.driftMs + " ms, " + r.reasons.join());
});

// ---- the real sets -----------------------------------------------------------
const RIPS = process.env.CHIP_MATCH_RIPS || path.join(homedir(), "Library/Mobile Documents/com~apple~CloudDocs/Retro albums");
const DQ = path.join(RIPS, "dragon-quest-i-ii.zip"), DX = path.join(RIPS, "castlevania-dracula-x.zip");
const unzipOne = (zip, name) => { // -> bytes of the zip entry whose name ends with `name`
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-ia-"));
  try {
    const r = spawnSync("unzip", ["-o", "-q", zip, "-d", tmp]);
    if (r.status !== 0) throw new Error("unzip failed");
    const find = d => { for (const e of readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) { const x = find(f); if (x) return x; } else if (e.name.endsWith(name)) return f; } return null; };
    const f = find(tmp);
    return f ? new Uint8Array(readFileSync(f)) : null;
  } finally { rmSync(tmp, {recursive: true, force: true}); }
};
const frameRms = (x, a, b) => { let e = 0; for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) e += x[i] * x[i]; return Math.sqrt(e / ((b - a) * RATE)); };

test("real rip Dragon Quest I&II 'Tantegel Castle': voice 0's KON under a stale KOFF sounds (1.05-1.40 s), as the reference plays it", {skip: !existsSync(DQ) && "no rip at " + DQ}, () => {
  const bytes = unzipOne(DQ, "202 Tantegel Castle.spc");
  const spc = parseSPC(bytes);
  const st = createSpcStream(createSpcRun(spc), 3, {sampleRate: RATE, stereo: false, dsp0: spc.dsp});
  const v0 = st.render(st.frames).voice0;
  // measured with the reference (blargg snes_spc): −30 to −26 dBFS here; the old engine had exact silence
  assert.ok(frameRms(v0, 1.05, 1.4) > 0.01, "voice 0 sounds, rms " + frameRms(v0, 1.05, 1.4));
  assert.ok(frameRms(v0, 2.9, 3.0) > 0.01, "and its next note at 2.9 s");
});

const REF_BIN = process.env.NR_REF_SPC || REFS.spc.bin();
test("real rips vs the reference emulator: DQ I&II and Dracula X songs score ≥ 95 with no missing notes", {skip: (!existsSync(DQ) || !existsSync(DX)) ? "no rips under " + RIPS : !existsSync(REF_BIN) && "no reference at " + REF_BIN + " (tools/chip-ref/build.sh)"}, async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "nr-ia-"));
  try {
    for (const [zip, names] of [[DQ, ["202 Tantegel Castle.spc", "204 Kingdom of Alefgard.spc", "305 A Lonely Youth.spc"]], [DX, ["01 Overture.spc", "05 Bloody Tears.spc", "11 Cerberus.spc"]]]) {
      spawnSync("unzip", ["-o", "-q", zip, "-d", tmp]);
      const files = [];
      const walk = d => { for (const e of readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (names.includes(e.name)) files.push(f); } };
      walk(tmp);
      assert.equal(files.length, names.length, "found " + files.map(f => path.basename(f)).join());
      const rows = await matchFiles(files, {secs: 12});
      for (const r of rows) {
        assert.ok(!r.error, r.file + ": " + r.error);
        assert.ok(r.score >= 95, r.file + " scored " + r.score + " (" + r.reasons.join(", ") + ")");
        assert.ok(!r.reasons.includes("missing notes"), r.file + ": missing notes");
      }
    }
  } finally { rmSync(tmp, {recursive: true, force: true}); }
});
