// tests/register-stream.test.mjs — the incremental register-chip cores (docs/plans/2026-11-29-stream-all-chips.md
// steps 1 and 2). The whole-song functions (runNSF, renderApu, …) are rebuilt on the new slice-at-a-time pieces;
// the oracle is a FROZEN copy of the pre-change modules (tests/frozen/), so a bug in the new code cannot hide in
// the oracle too (tests/psx-stream.test.mjs's rule). Every comparison is bit-exact.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { makeTestNSF, makeTestNSFLoopingArpeggio, makeTestNSFVibratoPad, makeTestNSFDpcm, makeScriptNSF } from "../tools/nsf/make-test-nsf.mjs";
import { parseNSF, runNSF, runNSFAsync, createNsfRun, primeLead } from "../tools/nsf/nsf.mjs";
import { renderApu, createApuRenderer, createNsfStream, dmcUsed } from "../tools/nsf/apu-render.mjs";
import { reconstruct as nsfReconstruct } from "../tools/nsf/notes.mjs";
import * as FN from "./frozen/nsf.mjs";
import * as FNA from "./frozen/nsf-apu-render.mjs";

const sameBits = (a, b) => !!a && !!b && a.length === b.length &&
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
const zeros = a => { for (let i = 0; i < a.length; i++) if (a[i] !== 0 || Object.is(a[i], -0)) return false; return true; };
// slices of a part, concatenated; a slice that omits the part (NES dpcm before the song touches it) is zeros
const concat = (slices, name, len) => {
  const out = new Float32Array(len); let o = 0;
  for (const s of slices) { const n = s.__n; if (s[name]) out.set(s[name], o); o += n; }
  return out;
};
const takeSlices = (renderFn, total, sizes) => {
  const slices = []; let done = 0, k = 0;
  while (done < total) { const n = Math.min(sizes[k++ % sizes.length], total - done); const r = renderFn(n); r.__n = n; slices.push(r); done += n; }
  return slices;
};
const RANDOM = [313, 1, 2048, 77, 9001, 5, 640, 15000];
const SIZES = [[1], [7], [4096], RANDOM];

// ---------------------------------------------------------------- NES
const NES_PARTS = ["pulse1", "pulse2", "triangle", "noise", "dpcm"];
const nesCases = [
  ["melody (no DPCM)", () => makeTestNSF(), 1, 4],
  ["looping arpeggio", () => makeTestNSFLoopingArpeggio(), 1, 6],
  ["vibrato pad", () => makeTestNSFVibratoPad(), 1, 4],
  ["DPCM fixture", () => makeTestNSFDpcm(), 1, 4],
  ["$4011 preset once (never a sample)", () => makeScriptNSF([[1, 0x4011, 0x40], [1, 0x4000, 0xBF], [1, 0x4002, 0xFD], [1, 0x4003, 0x08], [60, 0x4003, 0x09]]), 1, 3],
  ["a sample started late", () => makeScriptNSF([[1, 0x4000, 0xBF], [1, 0x4002, 0xFD], [1, 0x4003, 0x08], [100, 0x4010, 0x0F], [100, 0x4012, 0x00], [100, 0x4013, 0x04], [100, 0x4015, 0x1F], [140, 0x4011, 0x20]]), 1, 4],
];
const FF1_NSF = process.env.FF1_NSF || new URL("../albums/nes/final-fantasy-i/reference/ff1.nsf", import.meta.url);
if (existsSync(FF1_NSF)) nesCases.push(["FF1 (real rip), track 2", () => readFileSync(FF1_NSF), 2, 20]);

for (const [label, make, song, secs] of nesCases) {
  const bytes = () => { const b = make(); return b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b; };
  test(`NES ${label}: runNSF / runNSFAsync over createNsfRun equal the frozen capture`, async () => {
    const nsf = parseNSF(bytes()), old = FN.runNSF(FN.parseNSF(bytes()), song, secs);
    for (const now of [runNSF(nsf, song, secs), await runNSFAsync(parseNSF(bytes()), song, secs, () => {}, 0)]) {
      assert.deepEqual(now.apuLog, old.apuLog);
      assert.deepEqual(now.prg.bankLog, old.prg.bankLog);
      assert.equal(now.frames, old.frames); assert.equal(now.frameSec, old.frameSec);
    }
  });
  test(`NES ${label}: renderApu and the renderer in slices equal the frozen whole render, bit-exact`, async () => {
    const cap = FN.runNSF(FN.parseNSF(bytes()), song, secs);
    const oracle = FNA.renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const now = renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const nowAsync = await renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg, chunk: 3001, onProgress: () => {}});
    assert.equal(!!oracle.dpcm, dmcUsed(cap.apuLog));
    for (const name of NES_PARTS) {
      if (!oracle[name]) { assert.equal(now[name], undefined, name); continue; }
      assert.ok(sameBits(now[name], oracle[name]), "renderApu " + name);
      assert.ok(sameBits(nowAsync[name], oracle[name]), "renderApu (chunked async) " + name);
    }
    const writes = [...cap.apuLog, ...(oracle.dpcm ? cap.prg.bankLog : [])].sort((a, b) => a.frame - b.frame || a.order - b.order);
    for (const sizes of SIZES) {
      const r = createApuRenderer({sampleRate: 44100, frameSec: cap.frameSec, prg: cap.prg, dmc: !!oracle.dpcm});
      r.push(writes);
      const slices = takeSlices(n => r.render(n), oracle.pulse1.length, sizes);
      for (const name of NES_PARTS) if (oracle[name]) assert.ok(sameBits(concat(slices, name, oracle[name].length), oracle[name]), "slices " + sizes[0] + " " + name);
    }
  });
  test(`NES ${label}: createNsfStream (emulator and renderer interleaved) equals the two-phase whole render; prime lead == whole lead`, () => {
    const cap = FN.runNSF(FN.parseNSF(bytes()), song, secs);
    const oracle = FNA.renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const ev = nsfReconstruct(cap.apuLog, cap.frames, cap.frameSec);
    const wholeLead = (ev.length ? Math.min(...ev.map(e => e.startFrame)) : 0) * cap.frameSec;
    for (const sizes of [[11025], RANDOM]) {
      const s = createNsfStream(parseNSF(bytes()), song, secs, {sampleRate: 44100, reconstruct: nsfReconstruct});
      assert.equal(s.frames, oracle.pulse1.length);
      assert.equal(s.leadSec, wholeLead, "the prime's lead");
      const slices = takeSlices(n => s.render(n), s.frames, sizes);
      for (const name of ["pulse1", "pulse2", "triangle", "noise"]) assert.ok(sameBits(concat(slices, name, s.frames), oracle[name]), name);
      const dp = concat(slices, "dpcm", s.frames);
      if (oracle.dpcm) assert.ok(sameBits(dp, oracle.dpcm), "dpcm");
      assert.deepEqual(s.capture().apuLog, cap.apuLog, "the capture so far is the whole capture at the end");
      if (!oracle.dpcm && !cap.apuLog.some(w => w.addr === 0x4011 && (w.value & 0x7F))) assert.ok(zeros(dp), "an untouched DMC is exact silence");
    }
  });
}

test("primeLead: an onset late in the song doubles the window until it shows, then looks 2 s past it", () => {
  const asked = [];
  const lead = primeLead(s => asked.push(s), () => (asked[asked.length - 1] >= 9 ? 9 : null), 60);
  assert.equal(lead, 9);
  assert.deepEqual(asked, [2, 4, 8, 16, 11]);
  assert.equal(primeLead(() => {}, () => null, 5), 0, "no note at all: lead 0");
});

test("createNsfRun: step(k) appends exactly what the whole run logs for those frames", () => {
  const nsf = parseNSF(makeTestNSF().buffer);
  const run = createNsfRun(nsf, 1);
  run.step(30); const at30 = run.apuLog.length;
  run.step(30);
  const whole = runNSF(parseNSF(makeTestNSF().buffer), 1, 60 * run.frameSec);
  assert.equal(run.frames, 60);
  assert.deepEqual(run.apuLog, whole.apuLog);
  assert.ok(whole.apuLog.slice(at30).every(w => w.frame > 30));
});
