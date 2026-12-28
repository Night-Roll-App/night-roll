// Square's smds/wds PS1 driver (tools/psx/smds.mjs, tools/psx/wds.mjs) on
// our own bytes (tools/psx/make-test-seq.mjs) — no rip needed; the real
// sets are in tests/psx-real.test.mjs (PSX_PSF_DIR).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scanSMDS, parseSMDS, smdsNotes, pickSMDS, smdsBpm, SMDS_OPLEN, bankOrder } from "../tools/psx/smds.mjs";
import { scanWDS, parseWDS, wdsToBank, packAdsr } from "../tools/psx/wds.mjs";
import { adsrRecord } from "../tools/psx/instr.mjs";
import { psfSong } from "../tools/psx/capture.mjs";
import { loadPSFChain, assembleRam } from "../tools/psx/psf.mjs";
import { renderSpu, vabVoices } from "../tools/psx/spu-render.mjs";
import { makeMidi, channelGroups } from "../tools/psx/notes.mjs";
import { makeTestSMDS, makeTestWDS, makeTestSmdsPSF, makeTestAKAO, makeTestSEQ, makeTestVAB, sine } from "../tools/psx/make-test-seq.mjs";

// a note: velocity, then degree × 19 + the length's slot (6 = 48 ticks, 9 = 24, 1 = 192; 0 = a byte follows)
const N = (vel, degree, slot, extra) => extra != null ? [vel, degree * 19, extra] : [vel, degree * 19 + slot];
const notesOf = (r, ch) => r.notes.filter(n => n.ch === ch && !n.unrolled).map(n => [n.tick, n.endTick, n.key]);

test("smds header: shape checks accept our block, refuse a magic without the shape", () => {
  const blk = makeTestSMDS({tracks: [[0x94, 4, ...N(100, 0, 6), 0x90]], bank: 7, title: "tune"});
  const ram = new Uint8Array(0x4000);
  ram.set(blk, 0x100);
  ram.set([0x73, 0x6D, 0x64, 0x73, 0xFF, 0xFF], 0x2000); // "smds" then garbage
  const s = scanSMDS(ram);
  assert.deepEqual(s.found, [0x100]);
  assert.deepEqual(s.skipped, [0x2000]);
  const p = parseSMDS(ram, 0x100);
  assert.equal(p.bank, 7); assert.equal(p.title, "tune"); assert.equal(p.tracks.length, 1);
  assert.deepEqual(pickSMDS(ram, [], "x.psf"), {offset: 0x100, how: "the only block in the image"});
});

test("smds score: notes, the length table and its escape byte, rests, ties, octave set/up/down, tempo and meter after an opening rest, program, volume, pan", () => {
  const tr = [0x80, 12, 0xA0, 109, 0x97, 3, 4, 0x94, 4, 0xAC, 5, 0xE0, 100, 0xE8, 20,
    ...N(90, 0, 6),            // C4 48 ticks at 12
    ...N(80, 2, 0, 30),        // D4, 30 ticks (escape byte)
    0x81, 10,                  // tie: D4 holds 10 more
    0x80, 24,                  // rest
    0x95, ...N(70, 4, 9),      // octave up: E5 24 ticks
    0x96, 0x96, ...N(60, 11, 1), // down two: B3 192 ticks
    0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.deepEqual(notesOf(r, 0), [[12, 60, 48], [60, 100, 50], [124, 148, 64], [148, 340, 47]]);
  const n0 = r.notes[0];
  assert.equal(n0.vel, 90); assert.equal(n0.record, 5); assert.equal(n0.pan, 20); assert.ok(Math.abs(n0.chVol - 100 / 127) < 1e-9);
  assert.equal(r.seq.ppq, 48);
  assert.deepEqual(r.seq.tempoMap, [{tick: 0, usq: Math.round(6e7 / smdsBpm(109))}]); // stated at tick 12, before any note: the song's tempo
  assert.equal(smdsBpm(109), 128);
  assert.deepEqual(r.seq.timeSigs, [{tick: 0, num: 3, den: 4}]);
  assert.equal(r.seq.loop, null); assert.equal(r.seq.endTick, 340);
  assert.equal(r.source.kind, "smds");
});

test("smds repeats: count passes, nested, the octave restored each pass, a last-pass break jumps past the repeat end", () => {
  const tr = [0x94, 4,
    0x98, 2, 0x95, ...N(100, 0, 6),          // octave 5 (key 60) on both passes: restored to 4 before the up
      0x98, 3, ...N(100, 2, 9), 0x99,          // inner: D × 3
      0x9A, ...N(100, 4, 9),                   // E only on the first pass (the break leaves on the last)
    0x99,
    ...N(100, 7, 9), 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.deepEqual(notesOf(r, 0).map(n => n[2]), [60, 62, 62, 62, 64, 60, 62, 62, 62, 67]);
  assert.equal(r.seq.warnings.filter(w => /stopped/.test(w)).length, 0);
});

test("smds loops: each track loops on its own; the song loop starts at the latest track start, one longest period long; shorter ones unroll", () => {
  const a = [0x94, 4, ...N(100, 0, 6), 0x91, ...N(100, 2, 6), ...N(100, 4, 6), 0x90];   // loop 48..144
  const b = [0x94, 4, 0x80, 96, 0x91, ...N(100, 7, 6), 0x90];                       // loop 96..144
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [a, b]})));
  assert.deepEqual(r.seq.loop, {start: 96, end: 192, count: 127});
  assert.ok(r.notes.some(n => n.ch === 1 && n.tick === 144 && n.unrolled));
  assert.ok(r.seq.warnings.some(w => /different periods \(48, 96 ticks\)/.test(w)));
});

test("smds ops: the three VGMTrans leaves out (0xB3, 0xDA, 0xE6) take no operand; an op outside the table stops its track with a warning naming it", () => {
  for (const op of [0xB3, 0xDA, 0xE6]) assert.equal(SMDS_OPLEN[op], 0);
  const tr = [0x94, 4, 0xB3, 0xDA, 0xE6, 0xE4, 5, 20, 0, ...N(100, 0, 6), 0xF0, ...N(100, 2, 6), 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.equal(r.notes.length, 1);
  assert.ok(r.seq.warnings.some(w => /op 0xf0 is not in the table; track stopped/.test(w)));
  assert.ok(r.seq.warnings.some(w => /not modelled.*0xb3×1.*0xda×1.*0xe4×1.*0xe6×1/.test(w)));
});

test("smds drum mode: a note plays the drum-table entry its key names (record, key, volume, pan), kept on its trigger key", () => {
  const tr = [0x94, 4, 0xE0, 127, 0xAC, 0, 0xAE, ...N(100, 2, 6), ...N(100, 4, 6), 0xAF, ...N(100, 0, 6), 0x90];
  const drums = [{key: 50, record: 3, plays: 60, vol: 64, pan: 10}, {key: 52, record: 4, plays: 62, vol: 127, pan: 100}];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr], drums})));
  const [d1, d2, m] = r.notes;
  assert.equal(d1.key, 50); assert.equal(d1.record, 3); assert.deepEqual(d1.tone, {instrument: 3, key: 60, vol: 64, pan: 10}); assert.equal(d1.pan, 10);
  assert.ok(Math.abs(d1.chVol - 64 / 127) < 1e-9);
  assert.equal(d2.record, 4); assert.ok(d1.table && d1.drum);
  assert.equal(m.drum, false); assert.equal(m.record, 0);
});

test("wds banks: dwds (byte offsets, envelope bytes and modes) and wds (× 8, packed envelope) read to the same record; the SPU registers round-trip", () => {
  const recs = [{pcm: sine(440, 2800), unity: 69, fine: 64, ar: 20, dr: 9, sl: 12, sr: 70, rr: 12, am: 5, sm: 7, rm: 7}, {pcm: sine(220, 2800)}];
  for (const dialect of ["dwds", "wds"]) {
    const bytes = makeTestWDS({dialect, bank: 9, records: recs});
    const ram = new Uint8Array(0x10000); ram.set(bytes, 0x800);
    const {banks} = scanWDS(ram);
    assert.equal(banks.length, 1, dialect); assert.equal(banks[0].dialect, dialect); assert.equal(banks[0].bank, 9);
    const w = parseWDS(ram, 0x800), r = w.records[0];
    assert.equal(w.records.length, 2);
    assert.equal(r.unity, 69); assert.equal(r.fine, 64);
    assert.deepEqual([r.ar, r.dr, r.sl, r.sr, r.rr, r.am, r.sm, r.rm], [20, 9, 12, 70, 12, 1, 3, 1], dialect); // modes 5/7/7: exponential; sustain decreasing
    const {adsr1, adsr2} = packAdsr(r), back = adsrRecord(adsr1, adsr2);
    for (const k of ["ar", "am", "dr", "sl", "sr", "sm", "rr", "rm"]) assert.equal(back[k], r[k], k);
    const bank = wdsToBank([w], ram);
    assert.equal(bank.programs[0].tones[0].center, 69); assert.equal(bank.programs[0].tones[0].shift, 32);
    assert.equal(bank.vags.length, 3);
  }
});

test("smds bank switch: 0xFE picks a bank by number; programs are slot × 256 + record, the song's own bank first", () => {
  const tr = [0x94, 4, 0xAC, 1, ...N(100, 0, 6), 0xFE, 3, 0xAC, 0, ...N(100, 0, 6), 0x90];
  const smds = parseSMDS(makeTestSMDS({tracks: [tr], bank: 5}));
  const mk = bank => { const ram = new Uint8Array(0x8000); ram.set(makeTestWDS({bank, records: [{pcm: sine(440, 560)}, {pcm: sine(220, 560)}]}), 0); return parseWDS(ram, 0); };
  const banks = bankOrder(smds, [mk(3), mk(5)]);
  assert.deepEqual(banks.map(b => b.bank), [5, 3]);
  const r = smdsNotes(smds, {banks});
  assert.deepEqual(r.notes.map(n => n.program), [1, 256]);
});

test("smds end to end: a single-file PSF imports through psfSong, renders through vabVoices, a track's envelope op reaches the note (n.env)", async () => {
  const tr = [0xA0, 109, 0x94, 5, 0xAC, 0, 0xE0, 127, ...N(100, 9, 1), 0xC2, 40, 0xC5, 20, ...N(100, 9, 1), 0xC0, ...N(100, 9, 1), 0x90];
  const smds = makeTestSMDS({tracks: [tr], bank: 2, title: "e2e"});
  const wds = makeTestWDS({dialect: "wds", bank: 2, records: [{pcm: sine(440, 28 * 200), unity: 69}]});
  const psf = makeTestSmdsPSF(smds, [wds]);
  const {ram, ranges} = assembleRam(await loadPSFChain(psf, () => null, {name: "e2e.psf"}));
  const song = psfSong(ram, ranges, "e2e.psf");
  assert.equal(song.kind, "smds"); assert.ok(song.renderable);
  const r = song.result;
  assert.equal(r.notes.length, 3);
  assert.equal(r.notes[0].env, undefined);
  assert.equal(r.notes[1].env.ar, 40); assert.equal(r.notes[1].env.rr, 20);
  assert.equal(r.notes[2].env, undefined); // 0xC0: back to the record's
  const v = vabVoices(r, 44100)(r.notes[0]);
  assert.equal(v.length, 1); assert.ok(Math.abs(v[0].ratio - 1) < 1e-9); // A4 on a unity-69 sample plays it as recorded
  assert.equal(vabVoices(r, 44100)(r.notes[1])[0].env, r.notes[1].env);
  const out = await renderSpu(r, {sampleRate: 44100});
  const t = Object.values(out).find(x => x && x.l);
  let peak = 0; for (const x of t.l) peak = Math.max(peak, Math.abs(x));
  assert.ok(peak > 0.05, "renders sound: " + peak);
  const midi = makeMidi(r); assert.ok(midi.length > 50);
  assert.equal(channelGroups(r).length, 1);
});

test("psfSong: an AKAO image that also holds the bytes `smds` stays on the AKAO path", () => {
  const ram = new Uint8Array(0x200000);
  ram.set(makeTestAKAO({voices: {0: [0xA5, 5, 0x02, 0xA0]}}), 0x1000);
  ram.set(makeTestSMDS({tracks: [[0x94, 4, ...N(100, 0, 6), 0x90]]}), 0x40000);
  assert.equal(psfSong(ram, [], "x.psf").kind, "akao");
});

test("smds glide (0xD4 length, signed semitones): slides the note starting with it, or the note still sounding through a tie", () => {
  const tr = [0x94, 4, 0xD4, 12, 2, ...N(100, 0, 6), ...N(100, 2, 9), 0xD4, 8, 0xFA, 0x81, 24, 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.deepEqual(r.notes[0].slide, [{t: 0, len: 12, to: 2}]);
  assert.deepEqual(r.notes[1].slide, [{t: 24, len: 8, to: -6}]);
  assert.equal(r.notes[1].endTick, 48 + 48);
});

test("smds tempo slide (0xA2 length, target): steps every 6 ticks from the last tempo to the target", () => {
  const tr = [0xA0, 109, 0x94, 4, 0xA2, 24, 218, ...N(100, 0, 6), 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.deepEqual(r.seq.tempoMap.map(t => [t.tick, Math.round(6e7 / t.usq)]), [[0, 128], [6, 160], [12, 192], [18, 224], [24, 256]]);
});

test("smds volume slide (0xE2) under a held note gives n.gain; pan slide (0xEA) sets each later note's pan from where the slide stands", () => {
  const plain = smdsNotes(parseSMDS(makeTestSMDS({tracks: [[0x94, 4, 0xE0, 127, ...N(100, 0, 1), 0x90]]})));
  assert.equal(plain.notes[0].gain, undefined); // no slide: no gain curve
  const held = [0x94, 4, 0xE0, 127, 0xE8, 0, 0xE2, 96, 0, ...N(127, 0, 1), 0x90];
  const g = smdsNotes(parseSMDS(makeTestSMDS({tracks: [held]}))).notes[0].gain;
  assert.deepEqual(g.map(x => x.t), [0, 96, 192]);
  assert.ok(Math.abs(g[0].l - 1) < 1e-9 && Math.abs(g[1].l) < 1e-9 && Math.abs(g[2].l) < 1e-9, JSON.stringify(g));
  const pans = [0x94, 4, 0xE8, 0, 0xEA, 96, 96, ...N(100, 0, 6), ...N(100, 0, 6), ...N(100, 0, 1), 0x90];
  assert.deepEqual(smdsNotes(parseSMDS(makeTestSMDS({tracks: [pans]}))).notes.map(n => n.pan), [0, 48, 96]);
});

test("smds repeat break (0x9A) on the first time round: the walker finds the repeat end itself, past a nested repeat", () => {
  const tr = [0x94, 4, 0x98, 1, ...N(100, 0, 9), 0x9A, 0x98, 2, ...N(100, 2, 9), 0x99, 0x99, ...N(100, 4, 9), 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.deepEqual(notesOf(r, 0).map(n => n[2]), [48, 52]);
  assert.equal(r.seq.warnings.filter(w => /repeat|stopped/.test(w)).length, 0);
});

test("pickSMDS: the song's own file wins; two blocks in it take the first and say how many; none in it: the first in the image, counted", () => {
  const blk = makeTestSMDS({tracks: [[0x94, 4, ...N(100, 0, 6), 0x90]]});
  const ram = new Uint8Array(0x10000);
  for (const o of [0x1000, 0x8000, 0xC000]) ram.set(blk, o);
  assert.deepEqual(pickSMDS(ram, [{name: "song.psf", start: 0x80008000, size: 0x2000}], "song.psf"), {offset: 0x8000, how: "the song's own file"});
  assert.deepEqual(pickSMDS(ram, [{name: "song.psf", start: 0x80008000, size: 0x8000}], "song.psf"), {offset: 0x8000, how: "the first of 2 blocks in the song's own file"});
  assert.deepEqual(pickSMDS(ram, [{name: "song.psf", start: 0x80002000, size: 0x1000}], "song.psf"), {offset: 0x1000, how: "the first of 3 blocks in the image (the song's file holds none)"});
});

test("smds missing bank or record: notes on a bank the image lacks get no program any bank answers, so they render silent as the warning says", () => {
  const tr = [0x94, 4, 0xAC, 0, ...N(100, 0, 6), 0xFE, 9, ...N(100, 0, 6), 0xFE, 5, 0xAC, 7, ...N(100, 0, 6), 0x90];
  const smds = parseSMDS(makeTestSMDS({tracks: [tr], bank: 5}));
  const ram = new Uint8Array(0x8000);
  ram.set(makeTestWDS({bank: 5, records: [{pcm: sine(440, 560)}]}), 0);
  const banks = bankOrder(smds, [parseWDS(ram, 0)]), vab = wdsToBank(banks, ram);
  const r = smdsNotes(smds, {banks, vab});
  assert.equal(r.notes.length, 3);
  const voices = vabVoices({...r, vab}, 44100);
  assert.equal(voices(r.notes[0]).length, 1);
  assert.deepEqual(voices(r.notes[1]), [], "bank 9 is not in the image");
  assert.deepEqual(voices(r.notes[2]), [], "record 7 is not in bank 5");
  assert.notEqual(r.notes[1].program, r.notes[0].program);
  assert.ok(r.seq.warnings.some(w => /bank\(s\) 9 are not in the image; their 1 note\(s\) render silent/.test(w)), r.seq.warnings.join("\n"));
  assert.ok(r.seq.warnings.some(w => /1 record\(s\) not in their bank \(5:7\)/.test(w)));
});

test("wds: an all-zero record is no program (it would play the bank's first sample); a bank at an odd offset is still found", () => {
  const ram = new Uint8Array(0x8000);
  const b = makeTestWDS({bank: 1, records: [{pcm: sine(440, 560)}, {pcm: sine(220, 560)}]});
  b.fill(0, 0x40, 0x50); // record 1 emptied
  ram.set(b, 0x101);
  const s = scanWDS(ram);
  assert.deepEqual(s.banks.map(x => x.offset), [0x101]);
  const vab = wdsToBank([parseWDS(ram, 0x101)], ram);
  assert.ok(vab.programs[0]); assert.equal(vab.programs[1], undefined);
});

test("smds glide in a rest has no note to bend: dropped and counted", () => {
  const tr = [0x94, 4, 0x80, 24, 0xD4, 12, 2, 0x80, 24, ...N(100, 0, 6), 0x90];
  const r = smdsNotes(parseSMDS(makeTestSMDS({tracks: [tr]})));
  assert.equal(r.notes[0].slide, undefined);
  assert.ok(r.seq.warnings.includes("1 glide(s) (0xd4) fall in a rest, with no note to bend; dropped"), r.seq.warnings.join("\n"));
});

test("psfSong: a SEQ image that also holds the bytes `smds` stays on the SEQ path", () => {
  const ram = new Uint8Array(0x200000);
  ram.set(makeTestSEQ(), 0x1000);
  ram.set(makeTestVAB().vab, 0x8000); // a SEQ without a bank is refused
  ram.set(makeTestSMDS({tracks: [[0x94, 4, ...N(100, 0, 6), 0x90]]}), 0x40000);
  assert.equal(psfSong(ram, [], "x.psf").kind, "seq");
});
