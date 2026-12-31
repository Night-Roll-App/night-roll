// End-to-end test of the PS1 SEQ/VAB pipeline against synthetic files
// (tools/psx/make-test-seq.mjs — our own bytes): SEQ parse -> notes ->
// .notes.txt / MIDI, with and without a bank; ADPCM decode + root pitch;
// SEP and PSF containers; the dump CLI.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestSEQ, makeTestSEP, makeTestVAB, makeTestPSF, encodeAdpcm, sine, TEST_MELODY, TEST_KIT, TEST_END } from "../tools/psx/make-test-seq.mjs";
import { parseSEQ, isSEQ, secondsAt, barBeat, bpmOf } from "../tools/psx/seq.mjs";
import { parseVAB, isVAB, decodeAdpcm, estimateRoot, tonesFor } from "../tools/psx/vab.mjs";
import { seqNotes, trimSeconds, toNotesTxt, makeMidi, isDrumProgram, channelGroups, kitify } from "../tools/psx/notes.mjs";
import { parsePSF, isPSF, inflatePSF, parseExe, scanMagic } from "../tools/psx/psf.mjs";
import { pitchName } from "../tools/nsf/notes.mjs";

const names = ns => ns.map(n => pitchName(n.pitch));

test("SEQ header + score: tempo map, meter change, loop, running status through a meta", () => {
  const bytes = makeTestSEQ();
  assert.ok(isSEQ(bytes));
  const {kind, sequences} = parseSEQ(bytes);
  assert.equal(kind, "seq");
  const seq = sequences[0];
  assert.equal(seq.ppq, 480);
  assert.equal(bpmOf(seq.tempo), 120);
  assert.deepEqual([seq.tsNum, seq.tsDen], [3, 4]);
  assert.deepEqual(seq.tempoMap, [{tick: 0, usq: 500000}, {tick: 1440, usq: 666667}]);
  assert.deepEqual(seq.timeSigs, [{tick: 0, num: 3, den: 4}, {tick: 1440, num: 4, den: 4}]);
  assert.deepEqual(seq.loop, {start: 0, end: TEST_END, count: 127});
  assert.equal(seq.endTick, TEST_END);
  assert.deepEqual(seq.warnings, []);
  assert.equal(seq.events.filter(e => e.type === "program").length, 2);
  // seconds: bar 1 = 3 beats at 120 (1.5 s), bar 2 = 4 beats at 90 (2.667 s)
  assert.ok(Math.abs(secondsAt(seq, 1440) - 1.5) < 1e-9);
  assert.ok(Math.abs(secondsAt(seq, TEST_END) - (1.5 + 4 * 60 / 90)) < 1e-3);
  // bars follow the meter map: tick 1440 opens bar 2, tick 2880 is its beat 4
  assert.deepEqual(barBeat(seq, 0), {bar: 1, beat: 1, beatsPerBar: 3});
  assert.deepEqual(barBeat(seq, 1440), {bar: 2, beat: 1, beatsPerBar: 4});
  assert.deepEqual(barBeat(seq, 2880), {bar: 2, beat: 4, beatsPerBar: 4});
  assert.equal(barBeat(seq, TEST_END).bar, 3);
});

test("notes without a bank: keys as written, exact onsets and durations", () => {
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const r = seqNotes(seq);
  const mel = r.notes.filter(n => n.ch === 0);
  assert.deepEqual(names(mel), ["C4", "E4", "G4", "D4", "F4", "G4"]);
  assert.deepEqual(mel.map(n => [n.tick, n.key, n.endTick - n.tick]), TEST_MELODY);
  assert.deepEqual(mel.map(n => n.vel), [100, 100, 100, 100, 100, 100]);
  const kit = r.notes.filter(n => n.ch === 1);
  assert.deepEqual(kit.map(n => [n.tick, n.key, n.endTick - n.tick]), TEST_KIT);
  assert.ok(kit.every(n => !n.drum), "no bank: nothing is called a kit");
  assert.deepEqual(r.channels, [0, 1]);

  const txt = toNotesTxt(r, {title: "test"});
  assert.match(txt, /^# test — 3\/4, 120bpm, 2 bars, 480 ticks\/quarter \(from PS1 SEQ\)/);
  assert.match(txt, /# tempo 90bpm from bar 2 beat 1/);
  assert.match(txt, /# meter 4\/4 from bar 2/);
  assert.match(txt, /# loop: bar 1 beat 1 → bar 3 beat 1 \(forever\)/);
  assert.match(txt, /## channel 1 program 0\nbar 1: 1 C4 1 v100, 2 E4 1 v100, 3 G4 1 v100\nbar 2: 1 D4 2 v100, 3 F4 1 v100, 4 G4 1 v100/);
  assert.match(txt, /## channel 2 program 1\nbar 1: 1 C2 0.5 v127, 2 D2 0.5 v127/);
  assert.match(txt, /no key is stated/);
  assert.match(txt, /SEQ key as written/);
});

test("--seconds trims by the tempo map", () => {
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const r = trimSeconds(seqNotes(seq), 2);
  // D4 starts at 1.5 s and stays; F4 at 1.5 + 2×0.667 = 2.83 s goes
  assert.deepEqual(names(r.notes.filter(n => n.ch === 0)), ["C4", "E4", "G4", "D4"]);
});

test("VAB: header tables, tone lookup, kit detection", () => {
  const {vh, vb, vab: whole} = makeTestVAB();
  assert.ok(isVAB(vh));
  const v = parseVAB(vh, vb);
  assert.equal(v.version, 7);
  assert.deepEqual([v.numPrograms, v.numTones, v.numVags], [2, 3, 3]);
  assert.deepEqual(v.warnings, []);
  assert.equal(v.programs.filter(Boolean).length, 2);
  assert.equal(v.programs[0].tones.length, 1);
  assert.equal(v.programs[0].tones[0].center, 53);
  assert.equal(v.programs[1].tones.length, 2);
  assert.deepEqual(v.programs[1].tones.map(t => [t.min, t.max, t.vag]), [[36, 36, 2], [38, 38, 3]]);
  assert.deepEqual(v.vags.slice(1).map(x => x.offset), [0, v.vags[1].size, v.vags[1].size + v.vags[2].size]);
  assert.equal(v.vags[1].size + v.vags[2].size + v.vags[3].size, vb.length);
  assert.equal(tonesFor(v, 0, 72)[0].vag, 1);
  assert.deepEqual(tonesFor(v, 1, 37), []);
  assert.equal(tonesFor(v, 1, 38)[0].vag, 3);
  assert.equal(isDrumProgram(v.programs[0]), false);
  assert.equal(isDrumProgram(v.programs[1]), true);
  // a whole .VAB parses identically and finds its own body
  const w = parseVAB(whole);
  assert.equal(w.body.length, vb.length);
  assert.equal(w.headerSize, vh.length);
  assert.equal(w.programs[0].tones[0].center, 53);
});

test("SPU-ADPCM decode is exact for a filter-0 stream; loop flags; root pitch", () => {
  const src = sine(261.63, 6748);
  const enc = encodeAdpcm(src);
  const dec = decodeAdpcm(enc);
  assert.equal(dec.pcm.length, (Math.ceil(6748 / 28) + 1) * 28);
  for (let i = 0; i < 28; i++) assert.equal(dec.pcm[i], 0, "Sony's zero first block");
  for (let i = 0; i < 6748; i++) {
    const want = Math.max(-8, Math.min(7, Math.round(src[i] / 4096))) * 4096 + 0; // +0: no -0
    assert.equal(dec.pcm[28 + i], want, "sample " + i);
  }
  assert.equal(dec.loopStart, 28);
  assert.equal(dec.loopEnd, dec.pcm.length);
  assert.equal(dec.oneShot, false);
  const root = estimateRoot(dec);
  assert.ok(root, "a sine has a root");
  assert.equal(root.midi, 60);
  assert.ok(Math.abs(root.cents) <= 10, "cents " + root.cents);
  assert.ok(root.confidence > 0.9);
  // one-shot flag, and noise has no root
  const one = decodeAdpcm(encodeAdpcm(sine(440, 200), {loop: false}));
  assert.equal(one.oneShot, true);
  assert.equal(one.loopStart, null);
  const {vh, vb} = makeTestVAB();
  const v = parseVAB(vh, vb);
  assert.equal(estimateRoot(decodeAdpcm(vb, v.vags[2].offset, v.vags[2].size)), null);
});

test("a smooth low sample stands at its own pitch, not at the shortest wave the search knows (#3907)", () => {
  const tone = (hz, parts, n = 11200) => Int16Array.from({length: n}, (_, i) => Math.round(parts.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * hz * (k + 1) * i / 44100), 0)));
  const looped = pcm => ({pcm, loopStart: 0, loopEnd: pcm.length, oneShot: false});
  for (const [name, midi, parts] of [["a bare low wave", 33, [16000]], ["a bass with soft overtones", 36, [14000, 5000, 1500]], ["higher, still smooth", 45, [16000, 2000]]]) {
    const hz = 440 * 2 ** ((midi - 69) / 12), root = estimateRoot(looped(tone(hz, parts)));
    assert.ok(root && root.midi === midi && Math.abs(root.cents) <= 10, name + ": " + JSON.stringify(root));
  }
  // high notes keep their pitch, also over a slow drift that the wave rides on
  assert.equal(estimateRoot(looped(tone(1760, [12000]))).midi, 93);
  const drift = tone(880, [3000], 5600); for (let i = 0; i < drift.length; i++) drift[i] += Math.round(9000 * i / drift.length - 4500);
  assert.equal(estimateRoot({pcm: drift, loopStart: null, loopEnd: null, oneShot: true}).midi, 81);
  // a swell with no wave in it has no pitch
  assert.equal(estimateRoot({pcm: Int16Array.from({length: 5600}, (_, i) => Math.round(12000 * Math.sin(Math.PI * i / 5600))), loopStart: null, loopEnd: null, oneShot: true}), null);
});

test("notes with a bank: center 53 lifts the melody a fifth; kit keeps keys and goes to channel 10", () => {
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const {vh, vb} = makeTestVAB({center: 53});
  const r = seqNotes(seq, {vab: parseVAB(vh, vb)});
  const mel = r.notes.filter(n => n.ch === 0);
  assert.deepEqual(names(mel), ["G4", "B4", "D5", "A4", "C5", "D5"]);
  assert.deepEqual(mel.map(n => n.key), TEST_MELODY.map(m => m[1]), "raw keys kept");
  assert.ok(mel.every(n => Math.abs(n.cents) <= 10));
  assert.equal(mel[0].root.midi, 60);
  const kit = r.notes.filter(n => n.ch === 1);
  assert.ok(kit.every(n => n.drum));
  assert.deepEqual(kit.map(n => n.pitch), [36, 38]);

  const txt = toNotesTxt(r, {title: "test"});
  assert.match(txt, /# program 0: tone center F3, sample root C4 \(detected, r=(1|0\.\d+)\)/);
  assert.match(txt, /bar 1: 1 G4 1 v100, 2 B4 1 v100, 3 D5 1 v100/);
  assert.match(txt, /## channel 2 program 1 \(kit\)\nbar 1: 1 K36 0.5 v127, 2 K38 0.5 v127/);

  // center 60 = no transposition; a header-only bank (no body) assumes C4
  const same = seqNotes(seq, {vab: parseVAB(makeTestVAB({center: 60}).vh)});
  assert.deepEqual(names(same.notes.filter(n => n.ch === 0)), ["C4", "E4", "G4", "D4", "F4", "G4"]);
  assert.match(toNotesTxt(same), /sample root C4 assumed/);
  // forced kit program without a bank
  const forced = seqNotes(seq, {drums: [1]});
  assert.ok(forced.notes.filter(n => n.ch === 1).every(n => n.drum));
});

test("MIDI: PPQ 480, conductor carries both tempi and both meters, kit on channel 10", () => {
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const {vh, vb} = makeTestVAB();
  const mid = makeMidi(seqNotes(seq, {vab: parseVAB(vh, vb)}));
  const hex = [...mid].map(b => b.toString(16).padStart(2, "0")).join(" ");
  assert.equal(hex.slice(0, 41), "4d 54 68 64 00 00 00 06 00 01 00 03 01 e0"); // MThd, type 1, 3 tracks, 480
  assert.match(hex, /ff 58 04 03 02 18 08/);
  assert.match(hex, /ff 58 04 04 02 18 08/);
  assert.match(hex, /ff 51 03 07 a1 20/);
  assert.match(hex, /ff 51 03 0a 2c 2b/);
  assert.match(hex, /90 43 64/, "G4 on channel 1 (0x90)");
  assert.match(hex, /99 24 7f/, "kick on channel 10 (0x99)");
  assert.ok(!/91 24/.test(hex), "kit left channel 2");
  // channel-1 track: first note-on at delta 0, first note-off 480 ticks later (0x83 0x60)
  assert.match(hex, /00 90 43 64 83 60 80 43 40/);
});

test("SEP: two sequences with their own tempo and meter", () => {
  const {kind, sequences} = parseSEQ(makeTestSEP());
  assert.equal(kind, "sep");
  assert.equal(sequences.length, 2);
  assert.deepEqual(sequences.map(s => s.id), [0, 1]);
  assert.equal(sequences[0].endTick, TEST_END);
  assert.equal(bpmOf(sequences[1].tempo), 100);
  assert.deepEqual([sequences[1].tsNum, sequences[1].tsDen], [4, 4]);
  const r = seqNotes(sequences[1]);
  assert.deepEqual(r.notes.map(n => [n.tick, n.key, n.endTick - n.tick]), [[0, 69, 480]]);
});

test("PSF container: tags, CRC, EXE header, embedded SEQ + VAB found by scan", async () => {
  const bytes = makeTestPSF();
  assert.ok(isPSF(bytes));
  const psf = parsePSF(bytes);
  assert.equal(psf.version, 1);
  assert.equal(psf.crcOk, true);
  assert.equal(psf.tags.title, "Night Roll test tune");
  assert.deepEqual(psf.libs, []);
  const exe = await inflatePSF(psf);
  const hdr = parseExe(exe);
  assert.equal(hdr.pc, 0x80010000);
  assert.match(hdr.region, /North America/);
  const found = scanMagic(exe);
  assert.equal(found.seq.length, 1);
  assert.equal(found.vab.length, 1);
  const seq = parseSEQ(exe.subarray(found.seq[0])).sequences[0];
  const vab = parseVAB(exe.subarray(found.vab[0]));
  assert.ok(vab.body.length >= vab.vags[3].offset + vab.vags[3].size);
  assert.deepEqual(names(seqNotes(seq, {vab}).notes.filter(n => n.ch === 0)), ["G4", "B4", "D5", "A4", "C5", "D5"]);
});

test("dump CLI writes .notes.txt and .mid (SEQ+VH/VB, and PSF)", () => {
  const dir = mkdtempSync(join(tmpdir(), "psx-"));
  const {vh, vb} = makeTestVAB();
  writeFileSync(join(dir, "tune.seq"), makeTestSEQ());
  writeFileSync(join(dir, "bank.vh"), vh);
  writeFileSync(join(dir, "bank.vb"), vb);
  writeFileSync(join(dir, "tune.psf"), makeTestPSF());
  const run = (...a) => execFileSync(process.execPath, ["tools/psx/dump.mjs", ...a], {stdio: ["ignore", "pipe", "pipe"]});
  run(join(dir, "tune.seq"), "--vh", join(dir, "bank.vh"), "--vb", join(dir, "bank.vb"), "--title", "cli");
  const txt = readFileSync(join(dir, "tune.notes.txt"), "utf8");
  assert.match(txt, /^# cli — 3\/4, 120bpm/);
  assert.match(txt, /bar 1: 1 G4 1 v100/);
  assert.ok(existsSync(join(dir, "tune.mid")));
  run(join(dir, "tune.seq"), "--seconds", "2", "--out", join(dir, "short"));
  assert.match(readFileSync(join(dir, "short.notes.txt"), "utf8"), /bar 2: 1 D4 2 v100\n/);
  run(join(dir, "tune.psf"));
  assert.match(readFileSync(join(dir, "tune.notes.txt"), "utf8"), /bar 1: 1 G4 1 v100/);
});

test("firstSEQ: a pQES whose version word no Sony tool writes is skipped and named; the next one parses", async () => {
  const { firstSEQ } = await import("../tools/psx/seq.mjs");
  const { makeTestSEQ } = await import("../tools/psx/make-test-seq.mjs");
  const good = makeTestSEQ();
  const ram = new Uint8Array(0x400);
  ram.set([0x70, 0x51, 0x45, 0x53, 0xEB, 0xF0, 0x01, 0x01, 0xE0, 0xFF], 0x11);
  ram.set(good, 0x100);
  const f = firstSEQ(ram, [0x11, 0x100]);
  assert.equal(f.offset, 0x100);
  assert.equal(f.parsed.kind, "seq");
  assert.deepEqual(f.skipped, [{offset: 0x11, error: "SEQ: unknown version ebf00101"}]);
  assert.deepEqual(firstSEQ(ram, [0x11]), {offset: null, parsed: null, skipped: [{offset: 0x11, error: "SEQ: unknown version ebf00101"}]});
  assert.equal(firstSEQ(ram, []), null);
});

test("percussion census: the kitify rule each group came from, and its samples' facts (tools/percussion-census.mjs)", async () => {
  const C = await import("../tools/percussion-census.mjs");
  // the rules, read from pre-kitify notes
  const n = (program, pitch, drum = false) => ({program, pitch, key: pitch, drum});
  const rules = C.kitRules([...Array(12)].map(() => n(5, 40)).concat([n(6, 40), n(6, 41), n(7, 30, true), n(7, 31), n(8, 24, true)]));
  assert.equal(rules.get(5), "one pitch ≥12");
  assert.equal(rules.get(6), null);              // two pitches: an ostinato, not a kit
  assert.equal(rules.get(7), "drum-mode prog");  // in drum mode elsewhere in the song
  assert.equal(rules.get(8), "drum mode");
  assert.equal(C.kitRules([n(8, 36, true)], {vab: {}}).get(8), "VAB kit");

  // the synthetic SEQ through its VAB: ch 1 a looped C4 sine, ch 2 a two-tone kit of one-shot noise
  const {vh, vb} = makeTestVAB();
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const result = seqNotes(seq, {vab: parseVAB(vh, vb)});
  const rows = C.censusRows(result, {song: "tune", lookup: C.sampleLookup(result)});
  assert.deepEqual(rows.map(r => [r.group, r.kit, r.rule, r.notes, r.keys]), [
    ["ch 1 prog 0", false, null, 6, [60, 62, 64, 65, 67]],
    ["ch 2 prog 1", true, "VAB kit", 2, [36, 38]],
  ]);
  const [mel, kit] = rows;
  const [sine1] = mel.programs[0].samples;
  assert.equal(sine1.oneShot, false);
  assert.equal(sine1.root.midi, 60);
  assert.ok(sine1.root.confidence > 0.9 && sine1.harmonicity > 0.9, JSON.stringify(sine1));
  assert.equal(kit.programs[0].samples.length, 2);
  for (const s of kit.programs[0].samples) { assert.equal(s.oneShot, true); assert.equal(s.root, null); }
  assert.deepEqual(C.sampleShape(mel), {"lpR": 1, "lp-": 0, "osR": 0, "os-": 0, none: 0});
  assert.deepEqual(C.sampleShape(kit), {"lpR": 0, "lp-": 0, "osR": 0, "os-": 2, none: 0});
  assert.match(C.formatRow(kit), /^tune \| ch 2 prog 1 \| KIT VAB kit \| 2n \| 2k \{36,38\} \| 1p \| p1\[2n 2k: os r- /);
  assert.throws(() => C.censusRows(result), /before kitify/); // kitify has run: its drum flags are no longer the capture's

  // the pedal tone (Q27): a looped pitched sample held (long notes) at one key ×12 was promoted by rule 2; its facts now keep it melodic
  const held = seqNotes(seq, {vab: parseVAB(vh, vb)});
  const proto = held.notes.find(x => x.program === 0);
  const longNotes = tpl => [...Array(12)].map((_, i) => ({...tpl, tick: i * 48000, endTick: i * 48000 + 40000, key: 60, pitch: 60}));
  const short = seqNotes(seq, {vab: parseVAB(vh, vb)});
  short.notes = [...Array(12)].map((_, i) => ({...proto, tick: i * 480, endTick: i * 480 + 240, key: 60, pitch: 60}));
  assert.equal(C.censusRows(short, {lookup: C.sampleLookup(short)})[0].kit, true, "the same looped sound hit short is not held: still promoted");
  held.notes = longNotes(proto);
  const [row] = C.censusRows(held, {lookup: C.sampleLookup(held)});
  assert.equal(row.kit, false);
  assert.equal(row.rule, null);
  assert.deepEqual(C.sampleShape(row), {"lpR": 1, "lp-": 0, "osR": 0, "os-": 0, none: 0});
  assert.match(held.seq.warnings.join("\n"), /prog 0: one pitch ×12 on a pitched, held sound \(a pedal tone\) → left melodic/);
  // the same one-key ×12 on the unrooted one-shot noise sample (program 1) is still a kit
  const hits = seqNotes(seq, {vab: parseVAB(vh, vb)});
  const hp = hits.notes.find(x => x.program === 1);
  hits.notes = [...Array(12)].map((_, i) => ({...hp, tick: i * 480, endTick: i * 480 + 240, key: 36, pitch: 36, drum: false}));
  hits.vab.programs[1].tones.length = 1;
  assert.equal(C.censusRows(hits, {lookup: C.sampleLookup(hits)})[0].kit, true);
});

test("pedal tone guard (Q27, tools/pedal-tone.mjs): a looped or clearly rooted sound held 1 s+ is pitched; short or unrooted one-shots stay drums; no facts = notes alone", async () => {
  const { isPedalTone } = await import("../tools/pedal-tone.mjs");
  const root = c => ({midi: 60, cents: 0, confidence: c});
  const held = 1.5, short = 0.2;
  assert.equal(isPedalTone({facts: {oneShot: false, root: null, harmonicity: 0.3}, medianSec: held}), true, "looped, held 1.5 s");
  assert.equal(isPedalTone({facts: {oneShot: false, root: root(0.95), harmonicity: 0.95}, medianSec: held}), true, "looped, rooted, held");
  assert.equal(isPedalTone({facts: {oneShot: true, root: root(0.97), harmonicity: 0.99}, medianSec: held}), true, "one-shot, clear root, notes outlast it");
  assert.equal(isPedalTone({facts: {oneShot: false, root: null, harmonicity: 0.3}, medianSec: short}), false, "looped but short");
  assert.equal(isPedalTone({facts: {oneShot: true, root: root(0.98), harmonicity: 0.99}, medianSec: short}), false, "a rooted one-shot hit short is a tonal drum");
  assert.equal(isPedalTone({facts: {oneShot: true, root: root(0.7), harmonicity: 0.95}, medianSec: held}), false, "weak root");
  assert.equal(isPedalTone({facts: {oneShot: true, root: root(0.95), harmonicity: 0.5}, medianSec: held}), false, "rooted but not harmonic");
  assert.equal(isPedalTone({facts: {oneShot: true, root: null, harmonicity: 0.1}, medianSec: 3}), false, "an unrooted one-shot is a drum however long");
  assert.equal(isPedalTone({medianSec: 2.5}), true, "no facts, held 2.5 s");
  assert.equal(isPedalTone({medianSec: 0.3}), false, "no facts, short");
});

test("cymbal wash (step 6, Q-D): one pitch under 12 notes on a looped, rootless, noise-like sample is a kit; rooted, long or many-note parts are not", async () => {
  const { isCymbalLoop } = await import("../tools/pedal-tone.mjs");
  const loopNoise = {oneShot: false, root: null, harmonicity: 0.3};
  assert.equal(isCymbalLoop({facts: loopNoise, medianSec: 2}), true);
  assert.equal(isCymbalLoop({facts: loopNoise, medianSec: 600}), false, "an ambience bed of minutes is a texture");
  assert.equal(isCymbalLoop({facts: {...loopNoise, harmonicity: 0.7}, medianSec: 1}), false, "tonal");
  assert.equal(isCymbalLoop({facts: {oneShot: false, root: {midi: 60, cents: 0, confidence: 0.95}, harmonicity: 0.3}, medianSec: 1}), false, "rooted");
  assert.equal(isCymbalLoop({facts: {...loopNoise, oneShot: true}, medianSec: 1}), false, "a one-shot is not a loop");
  assert.equal(isCymbalLoop({medianSec: 1}), false, "no facts, no verdict");
  const { vh, vb } = makeTestVAB({wash: true});
  const seq = parseSEQ(makeTestSEQ()).sequences[0];
  const mk = (count, step, len) => {
    const r = seqNotes(seq, {vab: parseVAB(vh, vb)});
    const proto = r.notes.find(x => x.program === 0);
    r.notes = [...Array(count)].map((_, i) => ({...proto, tick: i * step, endTick: i * step + len, key: 72, pitch: 72}));
    return r;
  };
  const few = mk(3, 960, 480);
  const [row] = (kitify(few), channelGroups(few));
  assert.equal(row.kit, true, "3 hits of a looped noise wash are percussion");
  assert.match(few.seq.warnings.join("\n"), /prog 0: one pitch ×3 on a looped sound with no root \(noise-like\) → drum kit/);
  const two = mk(3, 960, 480); two.notes[1].pitch = two.notes[1].key = 74;
  assert.equal(channelGroups((kitify(two), two))[0].kit, true, "two pitches: a wash struck by two channels");
  const three = mk(3, 960, 480); three.notes[1].pitch = three.notes[1].key = 74; three.notes[2].pitch = three.notes[2].key = 76;
  assert.equal(channelGroups((kitify(three), three))[0].kit, false, "three pitches: not a wash");
  const many = mk(12, 2400, 1920); // ≥ 12 held notes of a rootless noise loop (a crash on every downbeat): never a pedal tone
  assert.equal(channelGroups((kitify(many), many))[0].kit, true, "12 held notes of a rootless noise loop: a cymbal, not a held pitch");
  assert.match(many.seq.warnings.join("\n"), /prog 0: one pitch ×12 on a looped sound with no root/);
  const chord = mk(12, 2400, 1920); // the ≥ 12 rule needs ONE pitch: six pitches (a chord part) never flips
  [60, 62, 64, 65, 67, 69].forEach((k, i) => { chord.notes[i].pitch = chord.notes[i].key = k; });
  assert.equal(channelGroups((kitify(chord), chord))[0].kit, false, "6 pitches ×12 on a wash sample: a chord part, never a kit");
});

// FF9 The Airship Hilda Garde, program 129: six pitches, a chord part over the whole song — must never flip.
const HILDA = (process.env.NR_PS1_RIPS || "/tmp/recap/rips/ps1") + "/final-fantasy-9/the-airship-hilda-garde.psf";
test("cymbal wash, real rip: FF9 Hilda Garde program 129 (six pitches, chord part) stays melodic", {skip: existsSync(HILDA) ? false : "no rip at " + HILDA, timeout: 60000}, async () => {
  const { captureFile } = await import("../tools/percussion-census.mjs");
  const dir = HILDA.replace(/[^/]+$/, "");
  const lib = readdirSync(dir).find(x => /\.psflib$/.test(x));
  const { result } = await captureFile(HILDA, {readLib: n => { const f = readdirSync(dir).find(x => x.toLowerCase() === n.toLowerCase()); return f ? readFileSync(dir + f) : (lib ? readFileSync(dir + lib) : null); }, name: "the-airship-hilda-garde.psf"});
  const ns = result.notes.filter(n => n.program === 129);
  assert.ok(ns.length && new Set(ns.map(n => n.pitch)).size >= 6, "program 129 plays six or more pitches");
  const groups = channelGroups(result);
  assert.ok(ns.every(n => !groups.find(g => g.notes.includes(n)).kit), "program 129 is not a kit group");
});

const DEAD_END = (process.env.NR_PS1_RIPS || "/tmp/recap/rips/ps1") + "/final-fantasy-8/dead-end.psf";
test("cymbal wash, real rip: FF8 Dead End's program 66 (one pitch ×10, looped noise) is kit", {skip: existsSync(DEAD_END) ? false : "no rip at " + DEAD_END, timeout: 60000}, async () => {
  const { captureFile } = await import("../tools/percussion-census.mjs");
  const dir = DEAD_END.replace(/[^/]+$/, "");
  const lib = readdirSync(dir).find(x => /\.psflib$/.test(x));
  const { result } = await captureFile(DEAD_END, {readLib: () => lib ? readFileSync(dir + lib) : null, name: "dead-end.psf"});
  const groups = channelGroups(result);
  for (const prog of [66]) {
    const ns = result.notes.filter(n => n.program === prog);
    assert.ok(ns.length && ns.every(n => groups.find(g => g.notes.includes(n)).kit), "program " + prog + " is a kit group");
  }
});

// Chrono Cross (PS1 rip, fetched by tools/recapture.mjs into /tmp/recap/rips/ps1 — skipped when absent):
// Zelbess's program 71 plays one pitch ×15 on a rooted, harmonic sample held 1.5 s — a pedal tone, not a kit.
const ZELBESS = "/tmp/recap/rips/ps1/chrono-cross/zelbess.psf";
test("pedal tone, real rip: Chrono Cross Zelbess prog 71 stays a pitched part", {skip: existsSync(ZELBESS) ? false : "no rip at " + ZELBESS, timeout: 60000}, async () => {
  const { captureFile } = await import("../tools/percussion-census.mjs");
  const { result } = await captureFile(ZELBESS);
  const groups = channelGroups(result);
  const p71 = result.notes.filter(n => n.program === 71 && !n.drum);
  assert.ok(p71.length >= 12 && new Set(p71.map(n => n.pitch)).size === 1);
  assert.ok(p71.every(n => !groups.find(g => g.notes.includes(n)).kit), "prog 71 is in a melodic group");
  assert.match(result.seq.warnings.join("\n"), /prog 71: one pitch ×15 on a pitched, held sound \(a pedal tone\) → left melodic/);
});

// ---- SEP read from a RAM image (docs/plans/2026-12-03-ps1-sep-ram.md) ----
// A SEP from a list of block scores, every block at 480 ticks, 120bpm, 4/4.
const sepOf = (...scores) => new Uint8Array([0x70, 0x51, 0x45, 0x53, 0, 0, ...scores.flatMap((s, id) => [
  id >> 8, id & 255, 0x01, 0xE0, 0x07, 0xA1, 0x20, 4, 2, ...[24, 16, 8, 0].map(k => (s.length >>> k) & 255), ...s])]);
const EOT = [0, 0xFF, 0x2F, 0];
const tune = key => [0, 0x90, key, 100, 0x83, 0x60, key, 0, ...EOT];
const ENDLESS = [0, 0xB0, 99, 20, 0, 6, 127, 0, 0x90, 60, 100, 0x60, 60, 0, 0, 0xB0, 99, 30]; // loop start, count 127, one note, loop end
const withTail = (sep, tail) => { const out = new Uint8Array(sep.length + tail.length); out.set(sep); out.set(tail, sep.length); return out; };

test("SEP in RAM: the walk stops at the last real block — zeros, 0x5F fill or a header-shaped stub after it change nothing", () => {
  const clean = sepOf(tune(60), tune(64), tune(67));
  const ref = parseSEQ(clean);
  assert.equal(ref.end, clean.length);
  for (const tail of [new Array(64).fill(0), new Array(64).fill(0x5F), [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0x90, 60, 100, 0, 0, 0, 0]]) {
    const p = parseSEQ(withTail(clean, tail));
    assert.deepEqual(p, ref);
  }
  // headers that continue the id count (next id 1) but fail one other test: ticks 0 (Crash's
  // `00 01` stub), tempo 0, size 0, size past the buffer
  const one = sepOf(tune(60)), oneRef = parseSEQ(one);
  for (const h of [[0, 1, 0, 0, 7, 0xA1, 0x20, 4, 2, 0, 0, 0, 9], [0, 1, 1, 0xE0, 0, 0, 0, 4, 2, 0, 0, 0, 9],
                   [0, 1, 1, 0xE0, 7, 0xA1, 0x20, 4, 2, 0, 0, 0, 0], [0, 1, 1, 0xE0, 7, 0xA1, 0x20, 4, 2, 0, 0, 1, 0]]) {
    const p = parseSEQ(withTail(one, [...h, 0x00, 0x90, 60, 100, 0, 0, 0, 0, 0]));
    assert.deepEqual(p, oneRef, h.join(" "));
  }
});

test("SEP: a block whose score does not read is an error entry; its neighbours are intact", () => {
  const damaged = [0, 0x90, 62, 100, 0x60, 62, 0, 0, 0xFF, 0, 0]; // FF 00 00 where FF 2F 00 belongs
  const {sequences} = parseSEQ(sepOf(tune(60), damaged, tune(67)));
  assert.equal(sequences.length, 3);
  assert.match(sequences[1].error, /unknown meta 0x0/);
  assert.deepEqual(seqNotes(sequences[0]).notes.map(n => n.key), [60]);
  assert.deepEqual(seqNotes(sequences[2]).notes.map(n => n.key), [67]);
  assert.equal(sequences[0].error, undefined);
});

test("SEP: a block with no end-of-track ends at its endless loop end; the padding after it is not read (even and odd tails)", () => {
  for (const tail of [[1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0]]) { // read on: bank-select 0s; odd = cut mid-event
    const [s] = parseSEQ(sepOf([...ENDLESS, ...tail])).sequences;
    assert.equal(s.error, undefined);
    assert.equal(s.endTick, 96);
    assert.deepEqual(s.loop, {start: 0, end: 96, count: 127});
    assert.deepEqual(s.events.at(-1), {tick: 96, type: "cc", ch: 0, ctl: 99, value: 30});
    assert.ok(s.warnings.includes(`no end-of-track; ends at its loop end, ${tail.length} bytes after it not read`), s.warnings.join("; "));
  }
  // without a loop end the old rules stand: a cut event throws (here: the whole SEP has no readable block)
  assert.match(parseSEQ(sepOf([0, 0x90, 60, 100, 0x60, 60])).sequences[0].error, /truncated/);
});

test("SEP: version 0 with no block that passes the walk's test is not a SEP; an odd header meter becomes 4/4 with the bytes named", () => {
  assert.throws(() => parseSEQ(new Uint8Array([0x70, 0x51, 0x45, 0x53, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), /version 0 with no sequence block \(not a SEP\)/);
  const sep = sepOf(tune(60)); sep[6 + 7] = 29; sep[6 + 8] = 7; // 29/128
  const [s] = parseSEQ(sep).sequences;
  assert.deepEqual([s.tsNum, s.tsDen], [4, 4]);
  assert.equal(s.warnings[0], "header meter bytes 29, 7 are out of range; the default meter used");
});

test("firstVAB: a pBAV whose header is not a bank's (a file-directory entry) is skipped and named", async () => {
  const { firstVAB } = await import("../tools/psx/vab.mjs");
  const {vab} = makeTestVAB();
  const ram = new Uint8Array(0x10000);
  ram.set([0x70, 0x42, 0x41, 0x56, 0x06, 0x00, 0x2E, 0x2E], 0x18); // directory entry: "pBAV" then 0x2E2E0006
  ram.set(vab, 0x800);
  const f = firstVAB(ram, [0x18, 0x800]);
  assert.equal(f.offset, 0x800);
  assert.equal(f.vab.numPrograms, 2);
  assert.equal(f.skipped.length, 1);
  assert.match(f.skipped[0].why, /version 2e2e0006/);
  assert.equal(firstVAB(ram, []), null);
});

test("findVB: samples right after the header stay there; a header with zeros after it finds its samples elsewhere by their frames and end flags", async () => {
  const { findVB, parseVAB } = await import("../tools/psx/vab.mjs");
  const {vh, vb, vab} = makeTestVAB();
  const whole = new Uint8Array(0x40000); whole.set(vab, 0x100);
  assert.deepEqual(findVB(whole, 0x100, parseVAB(whole.subarray(0x100))), {offset: 0x100 + vh.length, adjacent: true});
  const apart = new Uint8Array(0x40000); apart.set(vh, 0x100); apart.set(vb, 0x20000);
  assert.deepEqual(findVB(apart, 0x100, parseVAB(apart.subarray(0x100))), {offset: 0x20000, adjacent: false, how: "every sample"});
  const none = new Uint8Array(0x40000); none.set(vh, 0x100);
  assert.equal(findVB(none, 0x100, parseVAB(none.subarray(0x100))), null);
});
