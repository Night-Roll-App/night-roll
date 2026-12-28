// tests/nes-chip.test.mjs — what an NES driver hears back from the machine, when its writes land, and how loud the chip is
// (to-do #3707). Every song here is a made-up program or register log.
import test from "node:test";
import assert from "node:assert/strict";
import { makeRawNSF, makeScriptNSF } from "../tools/nsf/make-test-nsf.mjs";
import { parseNSF, runNSF, createNsfRun, nsfFrames, nsfReadsAgain, createNesChipState, NES_CPU } from "../tools/nsf/nsf.mjs";
import { createApuRenderer, createNsfStream, renderApu } from "../tools/nsf/apu-render.mjs";
import { reconstruct, primeLead } from "../tools/nsf/notes.mjs";
import { RUNNERS } from "../tools/chip-worker.mjs";
import { sameSpeed, compareRenders } from "../tools/import-audit.mjs";
import { createApp, makeFakeIdb } from "./harness.mjs";

const RTS = 0x60, set = (port, v) => [0xA9, v, 0x8D, port, 0x40]; // LDA #v / STA $40port
const parse = b => parseNSF(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const rms = (x, a = 0, b = x.length) => { let e = 0, m = 0; for (let i = a; i < b; i++) m += x[i]; m /= b - a; for (let i = a; i < b; i++) e += (x[i] - m) ** 2; return Math.sqrt(e / (b - a)); };
// a long sample started once; PLAY then writes back what $4015 says, sample bit included
const keepsOn = () => makeRawNSF([...set(0x10, 0x00), ...set(0x12, 0), ...set(0x13, 0xFF), ...set(0x15, 0x1F), ...set(0x00, 0xBF), ...set(0x02, 0xFD), ...set(0x03, 0x08), RTS],
  [0xAD, 0x15, 0x40, 0x29, 0x1F, 0x8D, 0x15, 0x40, RTS], Array.from({length: 4081}, (_, i) => i & 8 ? 0xFF : 0));
const plain = () => makeScriptNSF([[1, 0x4000, 0xBF], [1, 0x4002, 0xFD], [1, 0x4003, 0x08], [60, 0x4002, 0xC0], [60, 0x4003, 0x08]]);

test("a driver that writes back what $4015 says keeps its sample playing until the sample ends", () => {
  const {apuLog} = runNSF(parse(keepsOn()), 1, 12), w = apuLog.filter(x => x.addr === 0x4015 && x.frame > 0);
  const last = w.findLastIndex(x => x.value & 0x10), secs = 4081 * 8 * 428 / NES_CPU;
  assert.ok(w[0].value & 0x10, "still playing at the first call");
  assert.ok(Math.abs(w[last].frame * 16639 / 1e6 - secs) < 0.05, "to its end: " + w[last].frame);
  assert.ok(w.slice(last + 1).every(x => !(x.value & 0x10)));
});

test("$4015 tells a channel's length: on while it runs, off when it has run out, held when the driver holds it", () => {
  const c = createNesChipState(), s = t => t * NES_CPU;
  c.write(0, 0x4015, 0x0F); assert.equal(c.read(0), 0);
  c.write(0, 0x4000, 0x1F); c.write(0, 0x4003, 0x18); // length 2: two half frames
  c.write(0, 0x4004, 0x3F); c.write(0, 0x4007, 0x18);
  assert.equal(c.read(s(0.001)), 3); assert.equal(c.read(s(0.05)), 2);
  c.write(s(0.06), 0x4015, 0x0D); assert.equal(c.read(s(0.061)), 0);
});

test("a sample a driver plays by hand inside one call is heard at the speed it plays it", () => {
  // LDX #0 / loop: STX $4011 / DEX ×4 / CPX #0 / BNE loop
  const b = parse(makeRawNSF([RTS], [0xA2, 0x00, 0x8E, 0x11, 0x40, 0xCA, 0xCA, 0xCA, 0xCA, 0xE0, 0x00, 0xD0, 0xF5, RTS]));
  const {apuLog, frameSec, frames, prg} = runNSF(b, 1, 0.5), w = apuLog.filter(x => x.addr === 0x4011 && x.frame === 5);
  assert.equal(w.length, 64);
  assert.deepEqual([...new Set(w.slice(1).map((x, i) => Math.round(x.cycle - w[i].cycle)))], [17], "17 cycles a step");
  assert.ok(rms(renderApu(apuLog, frames, frameSec, {prg}).dpcm) > 1e-3, "sound, not one step");
});

test("noise at its fastest gives its average over a sample, not the step it ends on; slow noise is as before", () => {
  const level = p => { const r = createApuRenderer({sampleRate: 44100, frameSec: 1}); r.push([[0x4015, 8], [0x400C, 0x3F], [0x400E, p], [0x400F, 8]].map(([addr, value], order) => ({frame: 0, order, addr, value}))); return rms(r.render(44100).noise, 2000); };
  const fast = level(0), slow = level(10);
  assert.ok(fast < slow * 0.6, `${fast} under ${slow}`); assert.ok(fast > slow * 0.1);
});

test("the live player and the whole render are one: a driver that asks, and one that writes for longer than a frame", () => {
  const long = makeRawNSF([...set(0x15, 0x0F), RTS], [0xA0, 40, 0xA2, 0x00, 0x8E, 0x11, 0x40, 0xCA, 0xD0, 0xFA, 0x88, 0xD0, 0xF7, RTS]); // 40 × 256 writes
  const M = {parseNSF, createNsfRun, nsfFrames, createNsfStream, reconstruct, primeLead};
  for (const bytes of [keepsOn(), long]) {
    const n = parse(bytes), st = RUNNERS.nsf.streamRun(M, n, 1, 2, {sampleRate: 32000}), cap = runNSF(n, 1, 2);
    const whole = renderApu(cap.apuLog, cap.frames, cap.frameSec, {sampleRate: 32000, prg: cap.prg}), live = [];
    for (let at = 0; at < st.frames; at += 777) live.push(...(st.render(Math.min(777, st.frames - at)).dpcm || []));
    const w = whole.dpcm.subarray(0, live.length); // plain compare: a diff of two such arrays takes minutes to print
    assert.ok(live.length > 60000 && rms(w) > 1e-3 && w.every((v, i) => v === Math.fround(live[i])));
  }
  const f = runNSF(parse(long), 1, 1).apuLog;
  for (let i = 1; i < f.length; i++) assert.ok(f[i].frame > f[i - 1].frame || (f[i].frame === f[i - 1].frame && f[i].cycle >= f[i - 1].cycle && f[i].order > f[i - 1].order), "time goes forward");
});

test("songs already on a device: only the ones the old reader heard wrong are read again, once", async () => {
  assert.equal(await nsfReadsAgain(parse(plain()), 1, 5), false); assert.equal(await nsfReadsAgain(parse(keepsOn()), 1, 5), true);
  assert.equal(await nsfReadsAgain(parse(plain()), 1, 60, () => true, -1), null, "stopped");
  const app = await createApp({edition: "player", idb: makeFakeIdb()}), M = {};
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  for (const f of ["nsf/nsf", "nsf/notes", "nsf/midi-write", "nsf/apu-render"]) for (const [k, v] of Object.entries(await import("../tools/" + f + ".mjs"))) if (!(k in M)) M[k] = v;
  app.context.__M = M; app.context.__k = keepsOn(); app.context.__p = plain();
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {nsf: __M}); S.capWorkerOff = true");
  await app.run(`(async () => {
    await kvOpen();
    for (const [dir, bytes] of [["asks", __k], ["plain", __p]]) {
      const k = "albums/nes/" + dir + "/a.mid";
      draftWrite(k, {savedStamp: 0, dirty: true, title: "His", order: 3, capture: true, notesRev: 1, ppq: 96, timesig: [4, 4], tempos: [{tick: 0, sec: 0, usq: 500000}], tracks: [{name: "pulse1", notes: [{t: 0, d: 96, p: 60, v: 90, ch: 0}]}]});
      songLS.setItem(loudCacheSlot(k), JSON.stringify({lufs: -9, peak: 1}));
      await idbNsfPut(dir, bytes, {a: {n: 1, secs: 6}}, "nsf");
    }
  })()`);
  assert.equal(await app.run("impReaderBackfill()"), 1);
  const read = async dir => JSON.parse(await app.run(`(async () => { const k = "albums/nes/${dir}/a.mid", d = await draftRead(k); return JSON.stringify([d.title, d.order, d.readRev, d.tracks.map(t => t.name).join(), songLS.getItem(loudCacheSlot(k))]); })()`));
  assert.deepEqual(await read("plain"), ["His", 3, 1, "pulse1", null]);
  const a = await read("asks"); assert.deepEqual([a[0], a[1], a[2], a[4]], ["His", 3, 1, null]); assert.match(a[3], /dpcm|drum|sample/i);
  assert.equal(await app.run("impReaderBackfill()"), 0, "once");
});

test("the comparison plays both at one speed, and with maxLag 0 a repeated bar is no shift", () => {
  const b = plain(); b[0x6E] = 0x1A; b[0x6F] = 0x41;
  assert.equal(sameSpeed("nsf", b)[0x6E], 0x1B); assert.equal(b[0x6E], 0x1A, "the file itself stays"); assert.equal(sameSpeed("nsf", plain())[0x6E], plain()[0x6E]);
  const rate = 32000, tone = new Float32Array(rate * 4).map((_, i) => (i / rate) % 0.45 < 0.3 ? 0.3 * Math.sin(2 * Math.PI * 440 * i / rate) : 0);
  assert.ok(Math.abs(compareRenders({mix: tone, voices: [tone]}, {mix: tone, voices: [tone]}, rate, {maxLag: 0}).offsetMs) < 1);
});
