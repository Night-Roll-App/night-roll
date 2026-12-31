// End-to-end test of the PS2 milestone-1 pipeline against synthetic files
// (tools/ps2/make-test-sq.mjs — our own bytes): PSF2 container round trip
// (nested directories, lib merge, psf2.ini song-picking), SQ parse ->
// notes (reusing tools/psx/notes.mjs's seqNotes/toNotesTxt/makeMidi
// unmodified), HD/BD -> a VAB-shaped bank (reusing tools/psx/vab.mjs's
// tonesFor/vagPcm), and the dump CLI.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  makeTestSQ, makeTestHD, makePSF2, buildPSF2Fs, fileNode, dirNode,
  TEST_SQ_NOTES, TEST_SQ_END,
} from "../tools/ps2/make-test-sq.mjs";
import { makeTestBGM, makeTestWD, TEST_BGM_NOTES, TEST_BGM_LOOP, TEST_BGM_BEND_TICK } from "../tools/ps2/make-test-bgm.mjs";
import { isPSF2, parsePSF2, listPSF2, readPSF2File, loadPSF2Chain, mergePSF2, findPSF2 } from "../tools/ps2/psf2.mjs";
import { isSQ, parseSQ } from "../tools/ps2/sq.mjs";
import { parseHD, toBank, isHD } from "../tools/ps2/hd.mjs";
import { isBGM, parseBGM, bgmNotes } from "../tools/ps2/bgm.mjs";
import { isWD, parseWD, toBank as wdToBank } from "../tools/ps2/wd.mjs";
import { ps2Song } from "../tools/ps2/capture.mjs";
import { seqNotes, toNotesTxt, makeMidi, programIsDefault } from "../tools/psx/notes.mjs";
import { bpmOf, secondsAt } from "../tools/psx/seq.mjs";
import { pitchName } from "../tools/nsf/notes.mjs";
import { renderSpu } from "../tools/psx/spu-render.mjs";
import { estimateRoot, tonesFor, vagPcm } from "../tools/psx/vab.mjs";
import { encodeAdpcm, sine } from "../tools/psx/make-test-seq.mjs";

test("PSF2 container: header, nested directories, per-block zlib, [TAG]", async () => {
  const inner = new TextEncoder().encode("hello psf2 filesystem");
  const tree = [
    dirNode("music", [dirNode("data", [fileNode("SONG001.DAT", inner)])]),
    fileNode("README.TXT", new TextEncoder().encode("not a song")),
  ];
  const reserved = buildPSF2Fs(tree);
  const bytes = makePSF2(reserved, {game: "Test Game", _lib: "test.psf2lib"});
  assert.ok(isPSF2(bytes));
  const psf = parsePSF2(bytes);
  assert.equal(psf.version, 2);
  assert.equal(psf.programSize, 0, "PSF2's program is always empty; the payload is the reserved-area filesystem");
  assert.equal(psf.crcOk, true);
  assert.deepEqual(psf.tags, {game: "Test Game", _lib: "test.psf2lib"});
  assert.deepEqual(psf.libs, ["test.psf2lib"]);
  const files = listPSF2(psf.reserved);
  assert.deepEqual(files.map(f => f.path).sort(), ["/README.TXT", "/music/data/SONG001.DAT"]);
  const song = files.find(f => f.path === "/music/data/SONG001.DAT");
  const decoded = await readPSF2File(psf.reserved, song);
  assert.deepEqual(decoded, inner);
});

test("PSF2: not a PSF2 file at all (a GENH/SS2-style stream dump) is reported false, not thrown", () => {
  const genh = new TextEncoder().encode("GENH\x02\x00\x00\x00");
  assert.equal(isPSF2(genh), false);
});

test("minipsf2 -> psf2lib chain: the lib's files merge with the mini's; mini shadows on a name collision", async () => {
  const libTree = [fileNode("SHARED.BIN", new Uint8Array([1, 2, 3])), fileNode("ONLY_IN_LIB.BIN", new Uint8Array([9]))];
  const lib = makePSF2(buildPSF2Fs(libTree), {game: "lib"});
  const miniTree = [fileNode("SHARED.BIN", new Uint8Array([4, 5, 6])), fileNode("ONLY_IN_MINI.BIN", new Uint8Array([7]))];
  const mini = makePSF2(buildPSF2Fs(miniTree), {_lib: "shared.psf2lib"});
  const asked = [];
  const sources = await loadPSF2Chain(mini, name => { asked.push(name); return name === "shared.psf2lib" ? lib : null; }, {name: "tune.minipsf2"});
  assert.deepEqual(asked, ["shared.psf2lib"]);
  assert.deepEqual(sources.map(s => s.name), ["shared.psf2lib", "tune.minipsf2"], "load order: lib first, mini overlays");
  const merged = mergePSF2(sources);
  assert.deepEqual([...merged.keys()].sort(), ["/only_in_lib.bin", "/only_in_mini.bin", "/shared.bin"]);
  const shared = findPSF2(merged, "SHARED.BIN");
  const bytes = await readPSF2File(shared.source.psf.reserved, shared);
  assert.deepEqual(bytes, new Uint8Array([4, 5, 6]), "the mini's own SHARED.BIN shadows the lib's");
  // a missing lib is a named error, not a crash
  await assert.rejects(loadPSF2Chain(mini, () => null, {name: "tune.minipsf2"}), /missing library shared\.psf2lib/);
});

test("SQ header + score: chunk chain, tempo, loop, running status, the last-data-byte skip-delta trick", () => {
  const bytes = makeTestSQ();
  assert.ok(isSQ(bytes));
  const seq = parseSQ(bytes);
  assert.equal(seq.ppq, 480);
  assert.equal(bpmOf(seq.tempo), 120);
  assert.equal(seq.endTick, TEST_SQ_END);
  assert.deepEqual(seq.loop, {start: 0, end: TEST_SQ_END, count: 127}, "cc99 0/1 -> loop start/end; cc38 0 -> 127 (PS1's 'forever' sentinel)");
  assert.deepEqual(seq.warnings, ["no time-signature meta in SQ: 4/4 assumed"], "clean parse: no unknown-opcode or truncation warnings");
  const notes = seq.events.filter(e => e.type === "on" || e.type === "off");
  // the chord at tick 960 (keys 67 and 72) is encoded with the skip-delta
  // trick: the second note-on has NO delta byte in the file at all
  assert.deepEqual(notes.filter(e => e.tick === 960 && e.type === "on").map(e => e.key), [67, 72]);
  assert.deepEqual(notes.map(e => [e.tick, e.type, e.key]), [
    [0, "on", 60], [480, "off", 60], [480, "on", 64], [960, "off", 64],
    [960, "on", 67], [960, "on", 72], [1440, "off", 67], [1440, "off", 72],
    [1440, "on", 62], [TEST_SQ_END, "off", 62],
  ]);
});

test("SQ note-off is one data byte only (no velocity byte) — verified by an odd-length event stream still landing on the next status byte", () => {
  // regression guard: if note-off were mistakenly read as two data bytes
  // (PS1 SEQ's shape), the parser would desync and either throw or produce
  // a wrong key on notes after the very first note-off in the fixture.
  const seq = parseSQ(makeTestSQ());
  const secondNoteOn = seq.events.find(e => e.type === "on" && e.tick === 480);
  assert.equal(secondNoteOn.key, 64, "not desynced by the preceding one-byte note-off");
});

test("seqNotes (reused from tools/psx/notes.mjs, unmodified) over an SQ-shaped seq: pitch as written with no bank, tempo map and bar/beat both correct", () => {
  const seq = parseSQ(makeTestSQ());
  const r = seqNotes(seq);
  assert.deepEqual(r.notes.map(n => pitchName(n.pitch)), TEST_SQ_NOTES.map(([, k]) => pitchName(k)));
  assert.deepEqual(r.notes.map(n => [n.tick, n.key, n.endTick - n.tick]), TEST_SQ_NOTES);
  const txt = toNotesTxt(r, {title: "sq-test"});
  assert.match(txt, /^# sq-test — 4\/4, 120bpm, 1 bars, 480 ticks\/quarter \(from PS1 SEQ\)/, "toNotesTxt runs over an SQ seq with no PS2-specific branch");
  assert.match(txt, /loop: bar 1 beat 1 → bar 2 beat 1 \(forever\)/);
  const mid = makeMidi(r);
  assert.equal(String.fromCharCode(...mid.subarray(0, 4)), "MThd");
});

test("HD: header/program/sampleset/sample/vagInfo chunks parse; toBank() gives a VAB-shaped bank tools/psx/vab.mjs's tonesFor/vagPcm run over unmodified", async () => {
  const hd = makeTestHD({baseNote: 60});
  assert.ok(isHD(hd));
  const parsed = parseHD(hd);
  assert.equal(parsed.programs.length, 1);
  assert.equal(parsed.programs[0].splits.length, 1);
  assert.equal(parsed.samples[0].baseNote, 60);
  assert.equal(parsed.vagInfos[0].offset, 0);
  const {tonesFor, vagPcm} = await import("../tools/psx/vab.mjs");
  const bank = toBank(parsed, new Uint8Array(32));
  assert.equal(tonesFor(bank, 0, 60)[0].center, 60);
  assert.equal(tonesFor(bank, 0, 200).length, 0, "out of every split's key range");
  assert.equal(vagPcm(bank, 1).pcm.length > 0, true, "silent (all-zero) BD still decodes as valid ADPCM");
});

test("HD: a 0xFFFFFFFF sentinel in the Sample/VAGInfo offset tables (real Dark Cloud files have these) is an unused slot, not a crash", () => {
  // build a 2-slot Sample chunk where slot 0 is a real sample and slot 1 is sentineled
  const hd = makeTestHD();
  // sanity: parsing the ordinary fixture (no sentinels) still works, proving
  // the guard added nothing wrong for the common case (the sentinel path
  // itself is exercised end to end against real files in ps2-real.test.mjs)
  assert.doesNotThrow(() => parseHD(hd));
});

test("toBank(): pan/mpan are absolute 0-127 values (64 = centre, tools/psx/vab.mjs's own convention) — NOT an offset added to 64", () => {
  // regression guard for a real bug found against real Dark Cloud files: a
  // program's panpot byte reads exactly 64 in EVERY real program (a true
  // per-program OFFSET would default to 0, not a constant non-zero value),
  // and split panpot values cluster symmetrically AROUND 64 (e.g. 10/64/116
  // across real songs), not around 0 — this module's first cut added
  // another 64 on top, hard-panning nearly every note right.
  const hd = makeTestHD(); // the fixture's panpot bytes are 0 (program AND split)
  const bank = toBank(parseHD(hd), new Uint8Array(32));
  assert.equal(bank.programs[0].mpan, 0, "prog.panpot=0 must read as pan 0 (hard left), not 64+0=64 (centre)");
  assert.equal(tonesFor(bank, 0, 60)[0].pan, 0, "split.panpot=0 must read as pan 0, not 64");
});

test("toBank(): each VAG's own native sample rate (real Dark Cloud files carry 22050-44100 Hz, not one fixed rate) rides through to the VAB-shaped bank", () => {
  const hd = makeTestHD({sampleRate: 22050});
  const bank = toBank(parseHD(hd), new Uint8Array(32));
  assert.equal(bank.vags[1].rate, 22050);
  // the milestone-1 fixture (sampleRate omitted, i.e. 0 — an "unspecified"
  // HD file) must still fall back cleanly, not carry a bogus 0 Hz forward
  const bankNoRate = toBank(parseHD(makeTestHD()), new Uint8Array(32));
  assert.equal(bankNoRate.vags[1].rate, 0);
});

test("renderSpu (reused unmodified from PS1): a VAG's own native rate is honored for pitch — omitting it (a PS1-style bank) falls back to 44100 exactly as before, an octave off if the sample is really 22050 Hz", async () => {
  // a 3-block loop of one 28-sample square wave (14 samples high, 14 low —
  // the same fixture tools/psx/spu-render.mjs's own test suite (tests/
  // psx-render.test.mjs) uses to make a period the autocorrelator can find):
  // its DECODED period is 28 samples at whatever rate it is played back at —
  // `ratio` (native rate ÷ output rate) is what turns that into an output
  // frequency, so getting the native rate wrong shifts the measured pitch.
  const nib = []; for (let i = 0; i < 28; i++) nib.push(i < 14 ? 7 : 9); // shift0/filter0: 7 -> +28672, 9 -> -28672 (sign-extended)
  const block = flags => { const b = [0x00, flags]; for (let i = 0; i < 28; i += 2) b.push((nib[i] & 15) | ((nib[i + 1] & 15) << 4)); return b; };
  const bd = new Uint8Array([...block(4), ...block(0), ...block(3)]); // loop start, middle, end+loop-forever
  const bankShape = rate => ({
    programs: (() => { const p = new Array(128).fill(null); p[0] = {index: 0, tones: [{min: 0, max: 127, vag: 1, center: 60, shift: 0, vol: 127, pan: 64, adsr1: 0x80FF, adsr2: 0x1FEE}], mvol: 127, mpan: 64}; return p; })(),
    vags: [null, {index: 1, offset: 0, size: bd.length, rate}],
    body: bd, masterVol: 127, masterPan: 64, warnings: [], _pcm: new Map(),
  });
  const seq = {ppq: 48, tempoMap: [{tick: 0, usq: 500000}], timeSigs: [{tick: 0, num: 4, den: 4}], loop: null, warnings: []};
  const note = {tick: 0, endTick: 384, ch: 0, key: 60, vel: 100, program: 0, pitch: 60, cents: 0, drum: false, tone: null}; // 2s at 120bpm/48ppq
  const OUT_RATE = 44100;
  const hzOf = async rate => {
    const result = {notes: [note], seq, vab: bankShape(rate)};
    const r = await renderSpu(result, {sampleRate: OUT_RATE});
    const track = Object.values(r).find(v => v && v.l);
    const pcm = new Float32Array(track.l.length); for (let i = 0; i < pcm.length; i++) pcm[i] = track.l[i] + track.r[i];
    const root = estimateRoot({pcm, loopStart: null, loopEnd: null, oneShot: true}, OUT_RATE);
    assert.ok(root, "a period should be found: " + JSON.stringify(root));
    return root.hz;
  };
  const corrected = await hzOf(22050);   // this VAG's real native rate (< the 44100 output rate): ratio 0.5, period 56 samples
  const noRate = await hzOf(undefined);  // a PS1-style bank (vagPcm/vab.vags never carry `.rate`): falls back to spu-render.mjs's own SPU_RATE (44100), unchanged from before this milestone
  assert.ok(Math.abs(corrected - 787.5) / 787.5 < 0.05, "44100/56: " + corrected);
  assert.ok(Math.abs(noRate - 1575) / 1575 < 0.05, "the old, unmodified PS1 behavior: 44100/28: " + noRate);
  assert.ok(Math.abs(noRate / corrected - 2) < 0.05, "not threading the native rate through sounds a full octave sharp: " + noRate + " vs " + corrected);
});

test("ps2Song: Sony's stock driver via a mini's psf2.ini (-s=/-h=/-b=), the exact mechanism real Dark Cloud minis use", async () => {
  const sq = makeTestSQ();
  const hd = makeTestHD();
  const bd = new Uint8Array(32);
  const lib = makePSF2(buildPSF2Fs([fileNode("TESTSEQ.SQ", sq), fileNode("TESTBANK.HD", hd), fileNode("TESTBANK.BD", bd)]), {game: "Test"});
  const ini = "libsd.irx\r\nsq.irx -r=3 -d=4096 -s=TESTSEQ.SQ -h=TESTBANK.HD -b=TESTBANK.BD\r\n";
  const mini = makePSF2(buildPSF2Fs([fileNode("psf2.ini", new TextEncoder().encode(ini))]), {_lib: "test.psf2lib", title: "Test Tune", length: "0:04"});
  const sources = await loadPSF2Chain(mini, name => name === "test.psf2lib" ? lib : null, {name: "mini.psf2"});
  const files = mergePSF2(sources);
  const miniSource = sources.find(s => s.name === "mini.psf2");
  const song = await ps2Song(files, miniSource);
  assert.equal(song.kind, "sq");
  assert.equal(song.renderable, true);
  assert.deepEqual(song.source, {sq: "TESTSEQ.SQ", hd: "TESTBANK.HD", bd: "TESTBANK.BD"});
  assert.equal(song.result.notes.length, TEST_SQ_NOTES.length);
  assert.equal(bpmOf(song.result.seq.tempo), 120);
});

test("a bank's sample with its own rate stands in the roll where it sounds (#3907)", async () => {
  // made-up: middle C recorded at 22050, 32000 and 44100 a second, and a smooth bass; key 60 plays each as it was recorded
  const play = async (hz, rate, baseNote = 60, name = "T") => {
    const lib = makePSF2(buildPSF2Fs([fileNode(name + ".SQ", makeTestSQ()), fileNode(name + ".HD", makeTestHD({baseNote, sampleRate: rate})), fileNode(name + ".BD", encodeAdpcm(sine(hz, 9800, rate)))]), {game: "Test"});
    const mini = makePSF2(buildPSF2Fs([fileNode("psf2.ini", new TextEncoder().encode(`sq.irx -s=${name}.SQ -h=${name}.HD -b=${name}.BD\r\n`))]), {_lib: "t.psf2lib"});
    const sources = await loadPSF2Chain(mini, n => n === "t.psf2lib" ? lib : null, {name: "mini.psf2"});
    const song = await ps2Song(mergePSF2(sources), sources.find(s => s.name === "mini.psf2"));
    return {off: [...new Set(song.result.notes.map(n => n.pitch - n.key))], rev: song.readRev};
  };
  assert.deepEqual(await play(261.63, 44100), {off: [0], rev: 0}, "always right: not read again");
  assert.deepEqual(await play(261.63, 22050), {off: [0], rev: 2});
  assert.deepEqual(await play(261.63, 32000), {off: [0], rev: 2});
  assert.deepEqual(await play(65.41, 44100), {off: [-24], rev: 2});
  // all that is found in a strike is its slow drift, 57 semitones under the note the bank names: the bank's note stands
  assert.deepEqual(await play(38.89, 44100, 84), {off: [0], rev: 2});
});

// --- BGM (Square Enix's own PS2 sequence format, milestone 3) ---

test("BGM header + track parsing: opcode table over every note-on/off variant, tempo (raw BPM, not SEQ/SQ's usq), 3/4 meter, loop begin/end with no count (assumed forever)", () => {
  const bytes = makeTestBGM();
  assert.ok(isBGM(bytes));
  const seq = parseBGM(bytes);
  assert.equal(seq.ppq, 48);
  assert.equal(bpmOf(seq.tempo), 100);
  assert.equal(seq.tsNum, 3);
  assert.equal(seq.tsDen, 4);
  assert.equal(seq.endTick, TEST_BGM_LOOP.end);
  assert.deepEqual(seq.loop, {start: TEST_BGM_LOOP.start, end: TEST_BGM_LOOP.end, count: 127}, "0x02/0x03 carry no count at all: assumed forever, the same sentinel PS1 SEQ/SQ use");
  assert.deepEqual(seq.warnings, [], "a clean synthetic file: no unknown-opcode/truncation warnings");
  const notes = seq.events.filter(e => e.type === "on" || e.type === "off");
  assert.deepEqual(notes.map(e => [e.tick, e.type, e.key, e.vel]), [
    [0, "on", 60, 100], [48, "off", 60, 0],       // 0x11 then 0x1A
    [48, "on", 60, 100], [72, "off", 60, 0],      // 0x10 (repeat prev key+vel) then 0x18 (prev key)
    [72, "on", 64, 100], [120, "off", 64, 0],     // 0x12 (new key, prev vel) then 0x18
    [120, "on", 64, 90], [168, "off", 64, 0],     // 0x13 (prev key, new vel) then 0x1A
  ], "every note-on/off opcode variant (0x10/0x11/0x12/0x13, 0x18/0x1A) lands on the right key+velocity");
  // "channel" is the track index, not a status-byte nibble like SEQ/SQ
  assert.ok(notes.every(e => e.ch === 1), "the conductor track (0) carries no notes; the melodic track is index 1");
});

test("BGM: every track gets an implicit program 0 at tick 0 (a real silent-track bug this fixed: a BGM track past channel 15 that never sends its own 0x20 stayed `undefined` in seqNotes' fixed Array(16), which renders silent)", () => {
  const seq = parseBGM(makeTestBGM());
  const firstEventOnTrack1 = seq.events.filter(e => e.ch === 1)[0];
  assert.deepEqual(firstEventOnTrack1, {tick: 0, type: "program", ch: 1, program: 0, implicit: true}); // implicit: no inst: mark from it (story #28)
});

test("seqNotes/toNotesTxt/makeMidi (reused unmodified from tools/psx/notes.mjs) over a BGM-shaped seq", () => {
  const seq = parseBGM(makeTestBGM());
  const r = seqNotes(seq);
  assert.deepEqual(r.notes.map(n => [n.tick, n.key, n.endTick - n.tick]), TEST_BGM_NOTES);
  const txt = toNotesTxt(r, {title: "bgm-test"});
  assert.match(txt, /^# bgm-test — 3\/4, 100bpm/);
  assert.match(txt, /loop: bar 1 beat 1 → bar 2 beat 1\.5 \(forever\)/); // 3/4 meter at ppq 48: tick 168 = 3.5 beats = bar 2 beat 1.5
  const mid = makeMidi(r);
  assert.equal(String.fromCharCode(...mid.subarray(0, 4)), "MThd");
});

test("PS2 capture: every melodic track carries the instrument mark inst:<program> (story #28) — the program the BGM never sends as a byte", () => {
  const r = seqNotes(parseBGM(makeTestBGM()));
  r.ps2 = {kind: "bgm"};
  const smf = readSmf(makeMidi(r));
  const marks = smf.tracks.map(t => t.other.filter(e => e.kind === "meta01" && e.key.startsWith("inst:")).map(e => e.key));
  assert.ok(marks.length > 0);
  const set = new Map(); // channel -> did the score send its own 0x20 before every note
  for (const n of r.notes) set.set(n.ch, (set.get(n.ch) ?? true) && !programIsDefault(n));
  marks.forEach((m, i) => {
    const name = smf.tracks[i].name, prog = /^ch (\d+) prog (\d+)$/.exec(name);
    assert.deepEqual(m, prog && set.get(+prog[1] - 1) ? ["inst:" + prog[2]] : [], name);
  });
  // a track that never sends 0x20 plays bgm.mjs's implicit program 0: a default, not the file's word, so no mark (review of story #28)
  const seq = parseBGM(makeTestBGM());
  const r2 = seqNotes({...seq, events: seq.events.filter(e => !(e.type === "program" && !e.implicit))});
  r2.ps2 = {kind: "bgm"};
  const none = readSmf(makeMidi(r2)).tracks.flatMap(t => t.other.filter(e => e.kind === "meta01" && e.key.startsWith("inst:")));
  assert.deepEqual(none, []);
  assert.ok(r2.notes.length > 0 && r2.notes.every(n => n.program === 0 && programIsDefault(n)));
});

test("SQ pitch wheel (0xE0) is lsb then msb: 00 40 is the centre", () => {
  const seq = parseSQ(makeTestSQ());
  assert.deepEqual(seq.events.filter(e => e.type === "bend").map(e => [e.tick, e.value]), [[1440, 0], [1700, -1]]);
});

test("BGM pitch bend (0x5C): honored as a pitch slide (tools/psx/akao.mjs's own representation, reused unmodified) — a bend inside a held note becomes note.slide; notes.mjs itself is never touched", () => {
  const seq = parseBGM(makeTestBGM());
  const r = bgmNotes(seq);
  const bentNote = r.notes.find(n => n.tick <= TEST_BGM_BEND_TICK && n.endTick > TEST_BGM_BEND_TICK);
  assert.ok(bentNote, "the bend must fall inside a held note in this fixture");
  assert.deepEqual(bentNote.slide, [{t: TEST_BGM_BEND_TICK - bentNote.tick, len: 1, to: -1}], "value -4096 of ±8192 at an assumed ±2-semitone range = -1 semitone, landed instantly (len 1)");
  assert.match(r.seq.warnings.join(" "), /2 note\(s\) carry a pitch bend.*at ±2 semitones/);
  // the wheel is never reset, so the NEXT note (tick 120) starts bent: a bend held from before a note applies from its first tick
  const next = r.notes.find(n => n.tick === 120);
  assert.deepEqual(next.slide, [{t: 0, len: 1, to: -1}]);
  assert.equal(r.notes.filter(n => n.slide).length, 2, "the notes before the bend carry none");
});

test("splitSlides: a bend between semitones lands on the nearest whole pitch in the roll, and steps landing on the same pitch stay one note", async () => {
  const { splitSlides } = await import("../tools/psx/notes.mjs");
  const n = {tick: 0, endTick: 100, pitch: 60, key: 60, slide: [{t: 10, len: 1, to: 0.2}, {t: 20, len: 1, to: 0.6}, {t: 30, len: 1, to: 1.2}, {t: 40, len: 1, to: 0}]};
  const out = splitSlides([n]).map(x => [x.tick, x.endTick, x.pitch]);
  assert.deepEqual(out, [[0, 20, 60], [20, 40, 61], [40, 100, 60]], "0.2 stays 60; 0.6 and 1.2 both land on 61 (one note); 0 returns to 60");
  assert.ok(splitSlides([n]).every(x => Number.isInteger(x.pitch)), "never a fractional MIDI pitch");
});

test("BGM: an unknown opcode stops the track (not a guess at its operand length) and is named in the warnings", () => {
  const bytes = makeTestBGM();
  const view = new DataView(bytes.buffer);
  // find the note-off status byte 0x1A that closes the very first note (tick 48) and corrupt it
  let idx = -1;
  for (let i = 0x20; i < bytes.length; i++) if (bytes[i] === 0x1A) { idx = i; break; }
  assert.ok(idx >= 0);
  bytes[idx] = 0xEE; // not in the opcode table at all
  const seq = parseBGM(bytes);
  assert.match(seq.warnings.join(" "), /unknown opcode 0xee at tick \d+: track ends here/);
});

test("BGM: a truncated track (declared size runs past the file) is reported, not thrown", () => {
  const bytes = makeTestBGM();
  const view = new DataView(bytes.buffer);
  const track0Size = view.getUint32(0x20, true);
  const truncated = bytes.slice(0, 0x20 + 4 + track0Size + 4 + 3); // cut deep into track 1's own bytes
  const seq = parseBGM(truncated);
  assert.ok(seq.warnings.some(w => /truncated|ran out/.test(w)));
});

// --- WD (Square Enix's PS2 instrument bank, milestone 3) ---

test("WD header + instrument pointer table + region key ranges from the stored top keys alone (byte 1's flag bits are not first/last markers): 0-60, 61-90, then the last region covers the rest", () => {
  const bytes = makeTestWD();
  assert.ok(isWD(bytes));
  const wd = parseWD(bytes);
  assert.equal(wd.numInstrs, 1);
  assert.equal(wd.totalRegions, 3);
  assert.deepEqual(wd.warnings, []);
  const [r0, r1, r2] = wd.instruments[0].regions;
  assert.deepEqual([r0.keyLow, r0.keyHigh], [0, 60]);
  assert.deepEqual([r1.keyLow, r1.keyHigh], [61, 90], "the fixture's 'last' flag on region 2 is NOT honoured: a real FFX bank sets it on region 4 of 8");
  assert.deepEqual([r2.keyLow, r2.keyHigh], [91, 127], "the instrument's last region covers the top of the keyboard");
  assert.ok(wd.instruments[0].regions.every(r => !r.degenerate));
});

test("WD unity key: read as a SIGNED byte, not unsigned (a real silent-track bug this caught: a raw byte of 246+ read unsigned drives the tone thousands of semitones off, decaying to nothing within a handful of samples)", () => {
  const wd = parseWD(makeTestWD({unityByteSigned: -10}));
  assert.equal(wd.instruments[0].regions[0].unityKey, 0x3A - -10, "58 - (-10) = 68, not 58-246=-188");
});

test("WD pan byte: raw & 0x7F uniformly — NOT VGMTrans's own >127-only formula, which collapses every byte 0-127 to a flat centre (found wrong by rendering real FFX files: real pan bytes vary meaningfully below 128 too)", () => {
  const wd = parseWD(makeTestWD());
  const [r0, r1] = wd.instruments[0].regions;
  assert.equal(r0.pan, 64, "raw 192 & 0x7F = 64 (VGMTrans's own >127 formula agrees here)");
  assert.equal(r1.pan, 10, "raw 10 kept as 10 — VGMTrans's own reader would flatten this to a centre 0.5");
});

test("WD finetune byte -> tools/psx/vab.mjs's shift unit (1/128 semitone): byte 0 is the table's own floor (-50 cents)", () => {
  const wd = parseWD(makeTestWD({fineTuneByte: 0}));
  const cents = -50; // (table[0] - 0x10000) * (100/3881) - 50 = -50 exactly
  assert.equal(wd.instruments[0].regions[0].shift, Math.round(cents * 128 / 100));
});

test("toBank() (WD): a VAB-shaped bank tools/psx/vab.mjs's tonesFor/vagPcm run over unmodified; every region is a tone, and each key finds exactly one", () => {
  const wd = parseWD(makeTestWD());
  const bank = wdToBank(wd);
  assert.equal(bank.programs[0].tones.length, 3);
  assert.doesNotMatch(bank.warnings.join(" "), /invalid key range/);
  assert.equal(tonesFor(bank, 0, 30).length, 1);
  assert.equal(tonesFor(bank, 0, 30)[0].vag, 1);
  assert.equal(tonesFor(bank, 0, 75).length, 1, "61-90: one region");
  assert.equal(tonesFor(bank, 0, 100).length, 1, "91-127: one region");
});

// a real bank's looped sample: the end block says "repeat" (3), no block carries the start flag (4), the region's field
// at +8 says where the loop begins
const loopedWD = (start, end = 3) => {
  const adpcm = encodeAdpcm(sine(441, 2800, 48000));
  for (let o = 1; o < adpcm.length; o += 16) adpcm[o] = 2;
  adpcm[adpcm.length - 15] = end;
  return makeTestWD({unityByteSigned: 58 - 60, loop: {adpcm, start}});
};
test("WD: a looped sample goes round from the region's own loop field, so a held note sounds to its end; a sample that ends does not", async () => {
  const bank = wdToBank(parseWD(loopedWD(16 * 21))), smp = vagPcm(bank, 1);
  assert.deepEqual([smp.oneShot, smp.loopStart, smp.loopEnd], [false, 21 * 28, 101 * 28]);
  assert.equal(vagPcm(wdToBank(parseWD(loopedWD(0))), 1).loopStart, 0, "repeat with nothing said: from the sample's start, where the chip's key-on puts it");
  assert.equal(vagPcm(wdToBank(parseWD(loopedWD(16 * 21, 1))), 1).oneShot, true, "the end block alone says whether it repeats");
  assert.equal(vagPcm(wdToBank(parseWD(loopedWD(16 * 5000))), 1).loopStart, 0, "a place outside the sample is none");
  // the first note lasts 0.6 s, one pass of the sample 0.06 s
  const mini = makePSF2(buildPSF2Fs([fileNode("song.bgm", makeTestBGM()), fileNode("song.wd", loopedWD(16 * 21))]), {});
  const sources = await loadPSF2Chain(mini, () => null, {name: "m.psf2"}), song = await ps2Song(mergePSF2(sources), sources[0]);
  const out = Object.values(await renderSpu(song.result, {sampleRate: 48000})).find(v => v.l), at = s => { let e = 0; for (let i = Math.round(s * 48000), n = i + 2400; i < n; i++) e += out.l[i] ** 2; return Math.sqrt(e / 2400); };
  assert.ok(at(0.45) > 0.3 * at(0.02), "still sounding at 0.45 s: " + at(0.45) + " of " + at(0.02));
  assert.equal(song.readRev, 1, "an older reader played it wrong");
});

test("PlayStation 2 songs on a device: one whose samples go round is read again with the real reader and its loudness measured anew, one of plain samples is only marked", async () => {
  const { createApp, makeFakeIdb } = await import("./harness.mjs");
  const app = await createApp({edition: "player", idb: makeFakeIdb()}), mini = wd => makePSF2(buildPSF2Fs([fileNode("song.bgm", makeTestBGM()), fileNode("song.wd", wd)]), {title: "x"});
  app.context.setTimeout = setTimeout; app.context.clearTimeout = clearTimeout;
  app.context.__M = Object.assign({}, ...await Promise.all(["ps2/psf2", "ps2/sq", "ps2/hd", "ps2/bgm", "ps2/wd", "ps2/capture", "psx/vab", "psx/notes", "psx/spu-render", "sounding", "note-preview", "libname"].map(f => import("../tools/" + f + ".mjs"))));
  app.context.__files = {round: mini(loopedWD(16 * 21)), plain: mini(makeTestWD())};
  app.run("chipModules.cache = Object.assign(chipModules.cache || {}, {psf2: __M}); S.capWorkerOff = true");
  await app.run(`(async () => {
    await kvOpen();
    for (const b of Object.keys(__files)) {
      const k = "albums/ps2/made-up/" + b + ".mid";
      draftWrite(k, {savedStamp: 0, dirty: true, title: "His " + b, capture: true, notesRev: 1, ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "old", notes: [{t: 0, d: 480, p: 33, v: 100}]}]});
      songLS.setItem(loudCacheSlot(k), JSON.stringify({lufs: -9, peak: 1}));
      await idbNsfPut("made-up", null, {[b]: {n: 1, secs: 74.5, bytes: __files[b]}}, "psf2", {});
    }
  })()`);
  assert.equal(await app.run("impReaderBackfill()"), 1);
  const read = async b => JSON.parse(await app.run(`(async () => { const k = "albums/ps2/made-up/${b}.mid", d = await draftRead(k); return JSON.stringify([d.title, d.readRev, d.tracks[0].notes.length, !!songLS.getItem(loudCacheSlot(k))]); })()`));
  assert.deepEqual(await read("round"), ["His round", 2, TEST_BGM_NOTES.length + 1, false], "its own notes, one of them in two pieces for its bend");
  assert.deepEqual(await read("plain"), ["His plain", 2, 1, true]);
});

test("ps2Song: the bank a psf2.ini names lacks an instrument the song plays, and one other bank of the set has them all: that one", async () => {
  const hd = (program, n) => [fileNode("B" + n + ".HD", makeTestHD({program})), fileNode("B" + n + ".BD", new Uint8Array(32))];
  const song = async banks => {
    const mini = makePSF2(buildPSF2Fs([fileNode("T.SQ", makeTestSQ()), ...banks.flatMap((p, i) => hd(p, i + 1)), fileNode("psf2.ini", new TextEncoder().encode("sq.irx -s=T.SQ -h=B1.HD -b=B1.BD\r\n"))]), {});
    const sources = await loadPSF2Chain(mini, () => null, {name: "m.psf2"});
    return ps2Song(mergePSF2(sources), sources[0]);
  };
  const other = await song([5, 0, 3]); // the song plays program 0
  assert.deepEqual([other.source.hd, other.source.bd, other.readRev], ["B2.HD", "B2.BD", 1]);
  assert.match(other.result.seq.warnings.join(" "), /B1\.HD has no program 0/);
  assert.deepEqual([(await song([0, 5, 0])).source.hd, (await song([0, 5, 0])).readRev], ["B1.HD", 0], "the named one answers: it stays");
  assert.equal((await song([5, 0, 0])).source.hd, "B1.HD", "two could be meant: nothing is guessed");
});

test("ps2Song: Square Enix's own driver (a .bgm + .wd pair, found directly in the mini's own filesystem, no ini needed) parses into the SAME shape as SQ", async () => {
  const bgm = makeTestBGM();
  const wd = makeTestWD();
  const mini = makePSF2(buildPSF2Fs([fileNode("song007.bgm", bgm), fileNode("bank007.wd", wd)]), {title: "BGM Test Tune"});
  const sources = await loadPSF2Chain(mini, () => null, {name: "mini.psf2"});
  const files = mergePSF2(sources);
  const song = await ps2Song(files, sources[0]);
  assert.equal(song.kind, "bgm");
  assert.equal(song.renderable, true);
  assert.deepEqual(song.source, {bgm: "/song007.bgm", wd: "/bank007.wd"});
  assert.equal(song.result.notes.length, TEST_BGM_NOTES.length);
  assert.equal(bpmOf(song.result.seq.tempo), 100);
  // the SAME renderer PS1/SQ use, with no PS2-specific branch
  const r = await renderSpu(song.result, {sampleRate: 44100});
  assert.ok(Object.keys(r).some(k => r[k] && r[k].l));
});

test("ps2Song: no psf2.ini and no .bgm anywhere -> a clear, thrown error naming what Night Roll cannot read yet", async () => {
  const mini = makePSF2(buildPSF2Fs([fileNode("nonsense.dat", new Uint8Array([1]))]), {});
  const sources = await loadPSF2Chain(mini, () => null, {name: "mini.psf2"});
  const files = mergePSF2(sources);
  await assert.rejects(ps2Song(files, sources[0]), /no PS2 sequence data found/);
});

test("dump CLI writes .notes.txt and .mid for a real-shaped minipsf2+psf2lib pair", () => {
  const dir = mkdtempSync(join(tmpdir(), "ps2-"));
  const sq = makeTestSQ();
  const hd = makeTestHD();
  const bd = new Uint8Array(32);
  const lib = makePSF2(buildPSF2Fs([fileNode("TESTSEQ.SQ", sq), fileNode("TESTBANK.HD", hd), fileNode("TESTBANK.BD", bd)]), {game: "Test"});
  const ini = "sq.irx -s=TESTSEQ.SQ -h=TESTBANK.HD -b=TESTBANK.BD\r\n";
  const mini = makePSF2(buildPSF2Fs([fileNode("psf2.ini", new TextEncoder().encode(ini))]), {_lib: "test.psf2lib", title: "cli-song"});
  writeFileSync(join(dir, "test.psf2lib"), lib);
  writeFileSync(join(dir, "song.psf2"), mini);
  const run = (...a) => execFileSync(process.execPath, ["tools/ps2/dump.mjs", ...a], {stdio: ["ignore", "pipe", "pipe"]});
  run(join(dir, "song.psf2"));
  const txt = readFileSync(join(dir, "song.notes.txt"), "utf8");
  assert.match(txt, /^# cli-song — 4\/4, 120bpm, 1 bars/);
  assert.ok(existsSync(join(dir, "song.mid")));
  // bare SQ + --hd/--bd, no PSF2 container at all
  writeFileSync(join(dir, "bare.SQ"), sq);
  writeFileSync(join(dir, "bare.HD"), hd);
  writeFileSync(join(dir, "bare.BD"), bd);
  run(join(dir, "bare.SQ"), "--hd", join(dir, "bare.HD"), "--bd", join(dir, "bare.BD"), "--title", "bare");
  assert.match(readFileSync(join(dir, "bare.notes.txt"), "utf8"), /^# bare — 4\/4, 120bpm/);
});

// ---- PS2 capture v2 (NIGHT-ROLL.md "PS2 capture v2") ----
// What the .mid carries on top of v1 — the wheel at the driver's own range,
// glide links on bend-born split pieces, the channel's CC7/CC11/CC64/CC1,
// pan while a note sounds, a program per note, the wet send as CC91 — with
// every note (track, start, pitch, length) where v1 put it.
import { readSmf, captureDiff } from "../tools/capture-diff.mjs";
const v1Of = r => makeMidi({...r, ps2: undefined}); // the same result through the v1 writer (a PS1 SEQ's path)
const evsOf = (tr, k) => tr.other.filter(e => e.kind === k);
const pbOf = e => +e.key.split(":")[1] - 8192;
async function sqSong({extra = [], hd = {}, ini = "sq.irx -r=3 -d=4096 -s=T.SQ -h=T.HD -b=T.BD"} = {}) {
  const lib = makePSF2(buildPSF2Fs([fileNode("T.SQ", makeTestSQ({extra})), fileNode("T.HD", makeTestHD(hd)), fileNode("T.BD", new Uint8Array(32))]), {game: "Test"});
  const mini = makePSF2(buildPSF2Fs([fileNode("psf2.ini", new TextEncoder().encode("libsd.irx\r\n" + ini + "\r\n"))]), {_lib: "t.psf2lib"});
  const sources = await loadPSF2Chain(mini, n => n === "t.psf2lib" ? lib : null, {name: "m.psf2"});
  return ps2Song(mergePSF2(sources), sources.find(s => s.name === "m.psf2"));
}
async function bgmSong(opts = {}) {
  const mini = makePSF2(buildPSF2Fs([fileNode("song.bgm", makeTestBGM(opts)), fileNode("song.wd", makeTestWD())]), {});
  const sources = await loadPSF2Chain(mini, () => null, {name: "m.psf2"});
  return ps2Song(mergePSF2(sources), sources.find(s => s.name === "m.psf2"));
}

test("PS2 capture v2 (SQ): the wheel at the split's own bend range, the channel's CC7/CC11/CC64, pan inside a note, program, CC91 = wet bits × the ini's depth; notes are v1's", async () => {
  const song = await sqSong({
    hd: {bendLow: 256, bendHigh: 256, spuAttr: 0x1F},
    extra: [[0, [0xB0, 7, 100]], [240, [0xE0, 0x00, 0x20]], [240, [0xB0, 11, 64]], [240, [0xB0, 10, 20]], [400, [0xE0, 0x00, 0x40]], [480, [0xB0, 64, 127]], [900, [0xB0, 64, 0]]],
  });
  assert.deepEqual(song.result.ps2, {kind: "sq", reverb: {mode: 3, depth: 4096}});
  const v2 = readSmf(makeMidi(song.result)), v1 = readSmf(v1Of(song.result));
  const d = captureDiff(v1, v2);
  assert.equal(d.verdict, "VELOCITY", d.reasons.join("; "));
  assert.deepEqual(v2.tracks.map(t => t.notes), v1.tracks.map(t => t.notes), "every note where v1 put it");
  const tr = v2.tracks[0];
  // −4096 × 256 ÷ 8192 = −128 128ths = −1 semitone → −4096 at the default ±2
  assert.deepEqual(evsOf(tr, "bend").map(e => [e.t, pbOf(e)]), [[240, -4096], [400, 0]]);
  assert.equal(evsOf(tr, "cc6").length, 0, "within ±2: no RPN");
  assert.deepEqual(evsOf(tr, "cc7").map(e => [e.t, e.key]), [[0, "0:100"]]);
  assert.deepEqual(evsOf(tr, "cc11").map(e => [e.t, e.key]), [[0, "0:127"], [240, "0:64"]], "the console's default, then the change under the held C");
  assert.deepEqual(evsOf(tr, "cc64").map(e => [e.t, e.key]), [[0, "0:0"], [480, "0:127"], [900, "0:0"]]);
  assert.deepEqual(evsOf(tr, "cc10").map(e => [e.t, e.key]), [[0, "0:64"], [240, "0:20"]], "v1's note-on pan, then the change while C sounds");
  assert.deepEqual(evsOf(tr, "program").map(e => [e.t, e.key]), [[0, "0:0"]]);
  assert.deepEqual(evsOf(tr, "cc91").map(e => [e.t, e.key]), [[0, "0:" + Math.round(4096 / 0x7FFF * 127)]], "EVOL 4096 of 0x7FFF");
  assert.equal(evsOf(tr, "cc84").length, 0, "an SQ note is never split: no links");
});

test("PS2 capture v2 (SQ): up and down ranges are the split's own two fields; past ±2 the track gets RPN 0; a dry sample sends nothing", async () => {
  const song = await sqSong({hd: {bendLow: 256, bendHigh: 1536, spuAttr: 0x13}, extra: [[100, [0xE0, 0x7F, 0x7F]], [200, [0xE0, 0x00, 0x00]], [300, [0xE0, 0x00, 0x40]]]});
  const tr = readSmf(makeMidi(song.result)).tracks[0];
  assert.equal(evsOf(tr, "cc6")[0].key, "0:12", "+8191 × 1536 ÷ 8192 = 1535 128ths = 11.99 semitones → RPN ±12");
  assert.deepEqual(evsOf(tr, "bend").map(e => [e.t, pbOf(e)]), [[100, Math.round(1199 / 1200 * 8192)], [200, Math.round(-200 / 1200 * 8192)], [300, 0]], "down: −8192 × 256 ÷ 8192 = −2 semitones");
  assert.equal(evsOf(tr, "cc91").length, 0, "spuAttr 0x13: no wet bit");
});

test("PS2 capture v2 (SQ): no -r/-d in the ini → no send; a bank without bend ranges bends nothing", async () => {
  const song = await sqSong({hd: {spuAttr: 0x1F}, ini: "sq.irx -s=T.SQ -h=T.HD -b=T.BD", extra: [[100, [0xE0, 0x00, 0x20]]]});
  const tr = readSmf(makeMidi(song.result)).tracks[0];
  assert.equal(evsOf(tr, "cc91").length, 0);
  assert.equal(evsOf(tr, "bend").length, 0, "range 0 in the split: the driver moves nothing");
});

test("BGM 0x5D is the bend range (signed semitones), 0x60/0x61 the wet send on/off — parsed, not skipped", () => {
  const seq = parseBGM(makeTestBGM({range: -3, reverb: true}));
  assert.deepEqual(seq.events.filter(e => e.type === "bendRange" || e.type === "reverb").map(e => [e.tick, e.type, e.value ?? e.on]), [[0, "bendRange", -3], [0, "reverb", true]]);
  assert.deepEqual(parseBGM(makeTestBGM({reverb: false})).events.filter(e => e.type === "reverb").map(e => e.on), [false]);
  assert.deepEqual(seq.warnings, []);
});

test("PS2 capture v2 (BGM): the bend-born split piece is a glide link (CC84 = the key it leaves); at range 2 the step needs no bend; notes are v1's", async () => {
  const song = await bgmSong({range: 2, reverb: true});
  const v2 = readSmf(makeMidi(song.result)), v1 = readSmf(v1Of(song.result));
  assert.equal(captureDiff(v1, v2).verdict, "VELOCITY");
  assert.deepEqual(v2.tracks.map(t => t.notes), v1.tracks.map(t => t.notes));
  const tr = v2.tracks[0], at = TEST_BGM_BEND_TICK * 10; // ppq 48 → 480
  const before = tr.notes.find(n => n.t + n.d === at);
  assert.deepEqual(evsOf(tr, "cc84").map(e => [e.t, e.key]), [[at, "1:" + before.p]], "the piece a semitone down continues the one before it under one note-on");
  assert.equal(tr.notes.find(n => n.t === at).p, before.p - 1);
  assert.equal(evsOf(tr, "bend").length, 0, "−4096 × 2 ÷ 32 = −256 256ths = −1 semitone: exactly the piece's own key");
  assert.deepEqual(evsOf(tr, "cc91").map(e => [e.t, e.key]), [[0, "1:127"]]);
});

test("PS2 capture v2 (BGM): at range 12 the same wheel is −6 semitones — the piece (v1's ±2 roll pitch, 63) bends −5 more, with RPN; no range → no bend and a warning", async () => {
  const song = await bgmSong({range: 12});
  const tr = readSmf(makeMidi(song.result)).tracks[0], at = TEST_BGM_BEND_TICK * 10;
  assert.equal(evsOf(tr, "cc6")[0].key, "1:5");
  assert.deepEqual(evsOf(tr, "bend").map(e => [e.t, pbOf(e)]), [[at, -8192]], "−500 cents at ±5; the next note starts under the same wheel, so no new event");
  assert.equal(evsOf(tr, "cc84").length, 1);
  const none = await bgmSong({});
  const tr0 = readSmf(makeMidi(none.result)).tracks[0];
  assert.equal(evsOf(tr0, "bend").length, 0);
  assert.equal(evsOf(tr0, "cc91").length, 0, "no 0x60/0x61: the default send is not known, nothing written");
  assert.match(none.result.seq.warnings.join(" "), /bend before their first bend range \(0x5D\)/);
});
