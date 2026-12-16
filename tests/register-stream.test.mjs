// tests/register-stream.test.mjs — the incremental register-chip cores (docs/plans/2026-11-29-stream-all-chips.md
// steps 1 and 2). The whole-song functions (runNSF, renderApu, …) are rebuilt on the new slice-at-a-time pieces;
// the oracle is a FROZEN copy of the pre-change modules (tests/frozen/), so a bug in the new code cannot hide in
// the oracle too (tests/psx-stream.test.mjs's rule). Every comparison is bit-exact.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { makeTestNSF, makeTestNSFLoopingArpeggio, makeTestNSFVibratoPad, makeTestNSFDpcm, makeScriptNSF } from "../tools/nsf/make-test-nsf.mjs";
import { parseNSF, runNSF, runNSFAsync, createNsfRun, nsfFrames } from "../tools/nsf/nsf.mjs";
import { renderApu, createApuRenderer, createNsfStream, dmcUsed } from "../tools/nsf/apu-render.mjs";
import { reconstruct as nsfReconstruct, primeLead } from "../tools/nsf/notes.mjs";
import { makeTestGBS, makeScriptGBS } from "../tools/gbs/make-test-gbs.mjs";
import { parseGBS, runGBS, runGBSAsync, createGbsRun, gbsFrames } from "../tools/gbs/gbs.mjs";
import { renderApu as gbRenderApu, createGbApuRenderer, createGbsStream } from "../tools/gbs/apu-render.mjs";
import { reconstruct as gbReconstruct } from "../tools/gbs/notes.mjs";
import * as FG from "./frozen/gbs.mjs";
import * as FGA from "./frozen/gbs-apu-render.mjs";
import { makeTestSPC } from "../tools/spc/make-test-spc.mjs";
import { parseSPC, runSPC, runSPCAsync, createSpcRun } from "../tools/spc/spc.mjs";
import { renderApu as spcRenderApu, createDspRenderer, createSpcStream } from "../tools/spc/apu-render.mjs";
import { reconstruct as spcReconstruct } from "../tools/spc/notes.mjs";
import * as FS from "./frozen/spc.mjs";
import * as FSA from "./frozen/spc-apu-render.mjs";
import { RUNNERS, loadM } from "../tools/chip-worker.mjs";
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
    // 2026-12-05: the chip's shared mixers (pulse1+pulse2, triangle+noise+DMC) moved the pulse and noise parts on
    // purpose (tests/nsf.test.mjs "mixer: …"); the triangle and dpcm parts stay frozen-exact (these fixtures never
    // write $4017). The slices below are held to today's whole render, bit for bit.
    const frozen = FNA.renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const oracle = renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const nowAsync = await renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg, chunk: 3001, onProgress: () => {}});
    assert.equal(!!oracle.dpcm, dmcUsed(cap.apuLog));
    assert.equal(!!frozen.dpcm, !!oracle.dpcm);
    for (const name of ["triangle", "dpcm"]) if (frozen[name]) assert.ok(sameBits(oracle[name], frozen[name]), "frozen " + name);
    for (const name of NES_PARTS) {
      if (!oracle[name]) continue;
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
    const oracle = renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, prg: cap.prg});
    const ev = nsfReconstruct(cap.apuLog, cap.frames, cap.frameSec);
    const wholeLead = (ev.length ? Math.min(...ev.map(e => e.startFrame)) : 0) * cap.frameSec;
    for (const sizes of [[11025], RANDOM]) {
      const nsf = parseNSF(bytes()), s = createNsfStream(createNsfRun(nsf, song), nsfFrames(nsf, secs), {sampleRate: 44100, reconstruct: nsfReconstruct, primeLead});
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

// ---------------------------------------------------------------- Game Boy
const GB_PARTS = ["pulse1", "pulse2", "wave", "noise"];
const wavRam = f => Array.from({length: 16}, (_, i) => [f, 0xFF30 + i, (i * 0x11 + 0x37) & 0xFF]);
const gbScript = (t0 = 1) => [
  [t0, 0xFF12, 0xF3], [t0, 0xFF11, 0x80], [t0, 0xFF13, 0x00], [t0, 0xFF14, 0x87],
  [t0 + 30, 0xFF13, 0x80], [t0 + 30, 0xFF14, 0x87], [t0 + 31, 0xFF10, 0x17],
  [t0 + 5, 0xFF17, 0xA4], [t0 + 5, 0xFF16, 0x40], [t0 + 5, 0xFF18, 0x40], [t0 + 5, 0xFF19, 0xC6],
  ...wavRam(t0 + 9), [t0 + 10, 0xFF1A, 0x80], [t0 + 10, 0xFF1C, 0x20], [t0 + 10, 0xFF1D, 0x00], [t0 + 10, 0xFF1E, 0x86],
  [t0 + 20, 0xFF21, 0xF1], [t0 + 20, 0xFF22, 0x55], [t0 + 20, 0xFF23, 0x80], [t0 + 40, 0xFF25, 0x5A], [t0 + 45, 0xFF24, 0x33],
  [t0 + 90, 0xFF26, 0x00], [t0 + 95, 0xFF26, 0x80], [t0 + 96, 0xFF12, 0xA1], [t0 + 96, 0xFF14, 0x86],
];
const gbCases = [
  ["test melody", () => makeTestGBS(), 1, 4],
  ["script: pulses, wave, noise, panning, a power cycle", () => makeScriptGBS(gbScript()), 1, 4],
  ["script: first note 5 s in (the prime doubles its window)", () => makeScriptGBS(gbScript(300)), 1, 9],
];
for (const [label, make, song, secs] of gbCases) {
  const bytes = () => { const b = make(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  test(`GB ${label}: runGBS / runGBSAsync over createGbsRun equal the frozen capture`, async () => {
    const old = FG.runGBS(FG.parseGBS(bytes()), song, secs);
    for (const now of [runGBS(parseGBS(bytes()), song, secs), await runGBSAsync(parseGBS(bytes()), song, secs, () => {}, 0)]) {
      assert.deepEqual(now.apuLog, old.apuLog);
      assert.equal(now.frames, old.frames); assert.equal(now.frameSec, old.frameSec);
    }
  });
  test(`GB ${label}: renderApu, the renderer in slices and createGbsStream equal the frozen whole render, bit-exact`, async () => {
    const cap = FG.runGBS(FG.parseGBS(bytes()), song, secs);
    const oracle = await FGA.renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100});
    const now = await gbRenderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 44100, onProgress: () => {}});
    for (const name of GB_PARTS) assert.ok(sameBits(now[name], oracle[name]), "renderApu " + name);
    for (const sizes of SIZES) {
      const r = createGbApuRenderer({sampleRate: 44100, frameSec: cap.frameSec});
      r.push(cap.apuLog);
      const slices = takeSlices(n => r.render(n), oracle.pulse1.length, sizes);
      for (const name of GB_PARTS) assert.ok(sameBits(concat(slices, name, oracle[name].length), oracle[name]), "slices " + sizes[0] + " " + name);
    }
    const ev = gbReconstruct(cap.apuLog, cap.frames, cap.frameSec);
    const wholeLead = (ev.length ? Math.min(...ev.map(e => e.startFrame)) : 0) * cap.frameSec;
    for (const sizes of [[11025], [1], RANDOM]) {
      const gbs = parseGBS(bytes()), s = createGbsStream(createGbsRun(gbs, song), gbsFrames(gbs, secs), {sampleRate: 44100, reconstruct: gbReconstruct, primeLead});
      assert.equal(s.frames, oracle.pulse1.length);
      assert.equal(s.leadSec, wholeLead, "the prime's lead");
      const slices = takeSlices(n => s.render(n), s.frames, sizes);
      for (const name of GB_PARTS) assert.ok(sameBits(concat(slices, name, s.frames), oracle[name]), "stream " + sizes[0] + " " + name);
      assert.deepEqual(s.capture().apuLog, cap.apuLog);
    }
  });
}
test("GB: the late-note fixture really leads past the first prime window", () => {
  const b = makeScriptGBS(gbScript(300)), cap = runGBS(parseGBS(b.buffer), 1, 9);
  const ev = gbReconstruct(cap.apuLog, cap.frames, cap.frameSec);
  assert.ok(Math.min(...ev.map(e => e.startFrame)) * cap.frameSec > 4);
});

// ---------------------------------------------------------------- SNES
const voiceParts = (r, stereo) => { const out = []; for (let v = 0; v < 8; v++) { const x = r["voice" + v]; if (stereo) out.push(x.l, x.r); else out.push(x); } return out; };
const spcCases = [["test melody", () => makeTestSPC(), 4]];
// Voices that play a sample whose BRR bytes the driver rewrote during the capture (CT "Last Battle" rewrites sample
// 16 at $1DB4): the stream reads them as the CPU leaves them (as the hardware does), the whole render reads the
// capture's end — they differ by design (tools/spc/apu-render.mjs header), so only the other voices must match.
function rewrittenVoices(spc0, cap) {
  const dir = cap.dsp0[0x5D] << 8, out = new Set();
  const touched = (a, z) => { for (let i = a; i < z; i++) if (cap.ram[i & 0xFFFF] !== spc0.ram[i & 0xFFFF]) return true; return false; };
  const bad = srcn => { const at = dir + 4 * srcn, st = cap.ram[at] | cap.ram[at + 1] << 8, lp = cap.ram[at + 2] | cap.ram[at + 3] << 8; return touched(at, at + 4) || touched(Math.min(st, lp), Math.max(st, lp) + 9); };
  for (let v = 0; v < 8; v++) if (bad(cap.dsp0[v * 16 + 4])) out.add(v);
  for (const w of cap.dspLog) if ((w.addr & 0x8F) === 4 && bad(w.value)) out.add(w.addr >> 4);
  return out;
}
const SPC_RIPS = process.env.SPC_RIPS; // a folder of real .spc files: the first two by name, 12 s each (Josh's CPU)
if (SPC_RIPS && existsSync(SPC_RIPS)) {
  const { readdirSync } = await import("node:fs");
  for (const f of readdirSync(SPC_RIPS).filter(x => /\.spc$/i.test(x)).sort().slice(0, 2)) spcCases.push(["rip " + f, () => readFileSync(SPC_RIPS + "/" + f), 12]);
}
const SPC_OPTS = [{sampleRate: 32000}, {sampleRate: 32000, stereo: true}, {sampleRate: 48000, stereo: true}, {sampleRate: 44100}, {sampleRate: 48000, stereo: true, echo: false}];
for (const [label, make, secs] of spcCases) {
  const bytes = () => { const b = make(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  test(`SNES ${label}: runSPC / runSPCAsync over createSpcRun equal the frozen capture`, async () => {
    const old = FS.runSPC(FS.parseSPC(bytes()), secs);
    for (const now of [runSPC(parseSPC(bytes()), secs), await runSPCAsync(parseSPC(bytes()), secs, () => {}, 0)]) {
      assert.deepEqual(now.dspLog, old.dspLog);
      assert.ok(sameBits(now.ram, old.ram));
      assert.equal(now.samples, old.samples); assert.equal(now.cycles, old.cycles);
    }
  });
  test(`SNES ${label}: renderApu and the renderer in uneven slices equal the frozen whole render, bit-exact`, async () => {
    const cap = FS.runSPC(FS.parseSPC(bytes()), secs);
    for (const o of SPC_OPTS) {
      const oracle = await FSA.renderApu(cap, o), now = await spcRenderApu(cap, {...o, onProgress: () => {}});
      const want = voiceParts(oracle, o.stereo);
      voiceParts(now, o.stereo).forEach((a, c) => assert.ok(sameBits(a, want[c]), "renderApu " + JSON.stringify(o) + " ch " + c));
      // chip slices of 1, 7, 4096 and random sizes, outputs drained in random-sized pieces
      for (const sizes of [[1], [7], [4096], [313, 2048, 5, 77, 4000, 1]]) {
        const core = createDspRenderer(cap, {...o, keep: cap.samples});
        const bufs = want.map(a => new Float32Array(a.length));
        let k = 0, q = 0;
        while (core.j < core.N) {
          if (core.drained) { if (core.cw >= cap.samples) { core.tail(bufs, 0, core.N); break; } core.renderChip(Math.min(cap.samples, core.cw + sizes[k++ % sizes.length])); }
          core.resample(bufs, 0, Math.min(core.N, core.j + RANDOM[q++ % RANDOM.length]));
        }
        bufs.forEach((a, c) => assert.ok(sameBits(a, want[c]), "slices " + sizes[0] + " " + JSON.stringify(o) + " ch " + c));
      }
    }
  });
  test(`SNES ${label}: createSpcStream (CPU and S-DSP interleaved) equals the two-phase whole render; prime lead == whole lead`, async () => {
    const cap = FS.runSPC(FS.parseSPC(bytes()), secs);
    const rec = spcReconstruct(runSPC(parseSPC(bytes()), secs), {});
    const wholeLead = (rec.events.length ? Math.min(...rec.events.map(e => e.startFrame)) : 0) * rec.frameSec;
    for (const o of [SPC_OPTS[0], SPC_OPTS[2]]) {
      const oracle = await FSA.renderApu(cap, o), want = voiceParts(oracle, o.stereo);
      for (const sizes of [[8000], RANDOM]) {
        const spc = parseSPC(bytes());
        const s = createSpcStream(createSpcRun(spc), secs, {...o, dsp0: spc.dsp, reconstruct: spcReconstruct, primeLead});
        assert.equal(s.frames, want[0].length);
        assert.equal(s.leadSec, wholeLead, "the prime's lead");
        const slices = takeSlices(n => s.render(n), s.frames, sizes);
        const got = [];
        for (let v = 0; v < 8; v++) {
          if (o.stereo) { got.push(concat(slices.map(x => Object.assign({__n: x.__n}, {p: x["voice" + v].l})), "p", s.frames), concat(slices.map(x => Object.assign({__n: x.__n}, {p: x["voice" + v].r})), "p", s.frames)); }
          else got.push(concat(slices, "voice" + v, s.frames));
        }
        const rewrote = rewrittenVoices(parseSPC(bytes()), cap);
        got.forEach((a, c) => { if (!rewrote.has(o.stereo ? c >> 1 : c)) assert.ok(sameBits(a, want[c]), "stream " + sizes[0] + " " + JSON.stringify(o) + " ch " + c); });
        assert.ok(rewrote.size < 8, "most voices compared");
        const whole = s.capture();
        assert.deepEqual(whole.dspLog, cap.dspLog, "capture() is the whole capture");
      }
    }
  });
}

// ---------------------------------------------------------------- the worker's runners (step 2)
// RUNNERS[kind].streamRun over the module set the page sends (CHIPS[kind].files/shared/own, src/audio/chip.js)
// renders what RUNNERS[kind].run + render do, and leads where lead() does.
const WORKER_SETS = {
  nsf: [["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"], [], [], () => makeTestNSFDpcm(), 1, 44100],
  gbs: [["gbs/gbs", "gbs/notes", "gbs/apu-render"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], () => makeScriptGBS(gbScript()), 1, 44100],
  spc: [["spc/spc", "spc/notes", "?spc/apu-render", "?spc/preview"], ["nsf/notes", "nsf/midi-write"], ["reconstruct", "toNotesTxt"], () => makeTestSPC(), 1, 32000],
};
for (const [kind, [files, shared, own, make, n, rate]] of Object.entries(WORKER_SETS)) {
  test(`worker RUNNERS.${kind}.streamRun equals run + render and lead`, async () => {
    const M = await loadM(files, shared, own, "");
    const R = RUNNERS[kind], secs = 3;
    const bytes = () => { const b = make(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
    const res = await R.run(M, R.parse(M)(bytes()), n, secs, () => {});
    const lead = R.lead(M, res);
    for (const monoOnly of kind === "spc" ? [true, false] : [false]) {
      const whole = await R.render(M, res, {sampleRate: rate, monoOnly, onProgress: () => {}});
      const s = R.streamRun(M, R.parse(M)(bytes()), n, secs, {sampleRate: rate, monoOnly});
      assert.equal(s.leadSec, lead);
      const out = s.render(s.frames);
      for (const name of s.tracks) {
        const w = whole[name], g = out[name];
        if (!w) { assert.ok(!g || zeros(g.l || g)); continue; }
        if (w.l) { assert.ok(sameBits(g.l, w.l) && sameBits(g.r, w.r), kind + " " + name); }
        else assert.ok(sameBits(g, w), kind + " " + name);
      }
    }
  });
}

// ---------------------------------------------------------------- snapshots (step 8)
// A window session seeks a register stream by restoring a snapshot and rendering on: restore(snapshot at k) then
// render must equal what the stream rendered from k the first time, bit-exact, whatever came between (here: the
// rest of the song). dropHistory (the window session empties the logs as it goes) changes no sample.
function renderSpan(s, from, to, sizes, sink) {
  let at = from, k = 0;
  while (at < to) {
    const n = Math.min(sizes[k++ % sizes.length], to - at), r = s.render(n);
    for (const name of s.tracks) {
      const t = r[name]; if (!t) continue;
      const put = (key, a) => { (sink[key] || (sink[key] = new Float32Array(s.frames))).set(a, at); };
      if (t.l) { put(name + ".l", t.l); put(name + ".r", t.r); } else put(name, t);
    }
    at += n;
  }
}
// no prime (reconstruct / primeLead left out): the emulator runs just ahead of the renderer, so a restore must
// rewind it too — a primed stream has the first seconds' writes queued already
const snapCases = [
  ["NES melody", () => { const nsf = parseNSF(makeTestNSF().buffer); return createNsfStream(createNsfRun(nsf, 1), nsfFrames(nsf, 4), {sampleRate: 44100}); }],
  ["NES looping arpeggio", () => { const nsf = parseNSF(makeTestNSFLoopingArpeggio().buffer); return createNsfStream(createNsfRun(nsf, 1), nsfFrames(nsf, 6), {sampleRate: 44100}); }],
  ["NES vibrato pad", () => { const nsf = parseNSF(makeTestNSFVibratoPad().buffer); return createNsfStream(createNsfRun(nsf, 1), nsfFrames(nsf, 4), {sampleRate: 44100}); }],
  ["NES DPCM", () => { const nsf = parseNSF(makeTestNSFDpcm().buffer); return createNsfStream(createNsfRun(nsf, 1), nsfFrames(nsf, 4), {sampleRate: 44100}); }],
  ["NES a sample started late", () => { const nsf = parseNSF(makeScriptNSF([[1, 0x4000, 0xBF], [1, 0x4002, 0xFD], [1, 0x4003, 0x08], [100, 0x4010, 0x0F], [100, 0x4012, 0x00], [100, 0x4013, 0x04], [100, 0x4015, 0x1F], [140, 0x4011, 0x20]]).buffer); return createNsfStream(createNsfRun(nsf, 1), nsfFrames(nsf, 4), {sampleRate: 44100}); }],
  ["GB script (power cycle, wave RAM)", () => { const gbs = parseGBS(makeScriptGBS(gbScript()).buffer); return createGbsStream(createGbsRun(gbs, 1), gbsFrames(gbs, 4), {sampleRate: 44100}); }],
  ["GB test melody", () => { const gbs = parseGBS(makeTestGBS().buffer); return createGbsStream(createGbsRun(gbs, 1), gbsFrames(gbs, 4), {sampleRate: 44100}); }],
  ["SNES mono 32 kHz", () => { const spc = parseSPC(makeTestSPC().buffer); return createSpcStream(createSpcRun(spc), 4, {sampleRate: 32000, stereo: false, dsp0: spc.dsp}); }],
  ["SNES stereo 44.1 kHz", () => { const spc = parseSPC(makeTestSPC().buffer); return createSpcStream(createSpcRun(spc), 4, {sampleRate: 44100, stereo: true, dsp0: spc.dsp}); }],
];
for (const [label, make] of snapCases) {
  test(`${label}: restore(snapshot at k) then render == the first render from k, bit-exact; dropHistory changes nothing`, () => {
    const plain = {}, s0 = make(); renderSpan(s0, 0, s0.frames, [4096], plain);
    const s = make(); s.dropHistory();
    const N = s.frames, cuts = [Math.floor(N * 0.2) + 3, Math.floor(N * 0.55) + 11, N - 1];
    const first = {}, snaps = [];
    let at = 0;
    for (const c of cuts) { renderSpan(s, at, c, RANDOM, first); snaps.push([c, s.snapshot()]); at = c; }
    renderSpan(s, at, N, RANDOM, first);
    assert.deepEqual(Object.keys(first).sort(), Object.keys(plain).sort(), "the same parts");
    for (const key of Object.keys(plain)) assert.ok(sameBits(first[key], plain[key]), "dropHistory: " + key);
    for (const [c, snap] of [...snaps].reverse().concat(snaps)) { // back from the end, then forward from an earlier rewind
      s.restore(snap);
      const again = {};
      renderSpan(s, c, N, [1, 313, 4096], again);
      for (const key of Object.keys(first)) {
        const a = (again[key] || new Float32Array(N)).subarray(c), b = first[key].subarray(c);
        assert.ok(sameBits(a, b), "from " + c + ": " + key);
      }
    }
  });
}
