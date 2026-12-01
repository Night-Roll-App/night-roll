// Music from a game backup (tools/n64/rom.mjs + music-image.mjs), on
// backup-shaped files built from our own bytes (tools/n64/make-test-rom.mjs).
// No game data is read here. The real-backup check is the guarded test at
// the end (N64_ROM_DIR), and the USF answer key the one before it
// (N64_USF_DIR); both skip without his files.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { prepareRom, normalizeRom, backupOrder, romHeader, titleCase, DenseImage, chooseDialect, findSm64Music, alSeqCandidates, musicRows, MAX_BACKUP_BYTES,
         NOT_N64, TOO_BIG, NO_MUSIC, TWO_LAYOUTS, STEERED, UNREADABLE } from "../tools/n64/rom.mjs";
import { writeMusicImage, loadMusicImage, isMusicImage, MUSIC_IMAGE_MAGIC } from "../tools/n64/music-image.mjs";
import { makeTestBackup, toOrder, testSeqFile, testCtlTbl, TEST_SEQS } from "../tools/n64/make-test-rom.mjs";
import { sequenceOfRom, sequenceOfSet } from "../tools/n64/capture.mjs";
import { parseSequence } from "../tools/n64/seq-libultra.mjs";
import { toMidi } from "../tools/n64/notes.mjs";
import { renderN64 } from "../tools/n64/render.mjs";
import { SparseImage, loadUSF, ramOf } from "../tools/n64/usf.mjs";
import { locateEAD, readALSeqFile } from "../tools/n64/ead-usf.mjs";
import { findAudioFiles } from "../tools/n64/bank.mjs";
import { makeTestSeq } from "../tools/n64/make-test-seq.mjs";

const T0 = {now: () => 0}; // prepare's timing out of the image, so images compare byte for byte
const prep = (bytes, o = {}) => prepareRom(bytes, {fileName: "test.z64", ...T0, ...o});

test("byte order: the first word decides; v64 and n64 dumps (and 1-3 stray trailing bytes) normalise to the same image", () => {
  const {bytes} = makeTestBackup();
  assert.equal(backupOrder(bytes), "z64");
  assert.equal(backupOrder(toOrder(bytes, "v64")), "v64");
  assert.equal(backupOrder(toOrder(bytes, "n64")), "n64");
  assert.equal(backupOrder(Uint8Array.from([1, 2, 3, 4])), null);
  const ref = prep(bytes.slice()).image;
  for (const order of ["v64", "n64"]) assert.deepEqual(prep(toOrder(bytes, order), {fileName: "test.z64"}).image.subarray(0, 64), ref.subarray(0, 64));
  const a = prep(toOrder(bytes, "v64")), b = prep(toOrder(bytes, "n64"));
  assert.equal(a.meta.source.order, "v64"); assert.equal(b.meta.source.order, "n64");
  // the source order is in the meta; everything the music is made of is identical
  const strip = r => { const s = loadMusicImage(r.image); return s.rom.ranges.map(x => [x.offset, Buffer.from(x.bytes).toString("hex")]); };
  assert.deepEqual(strip(a), strip(prep(bytes.slice())));
  assert.deepEqual(strip(b), strip(prep(bytes.slice())));
  for (const extra of [1, 2, 3]) {
    const t = new Uint8Array(bytes.length + extra); t.set(bytes);
    assert.deepEqual(strip(prep(t)), strip(prep(bytes.slice())), extra + " trailing byte(s) ignored");
  }
  // normalise works in place: no second copy of the backup
  const v = toOrder(bytes, "v64"), n = normalizeRom(v);
  assert.equal(n.bytes.buffer, v.buffer);
});

test("header: internal name and game code read; the album title is the name title-cased, the file name when empty", () => {
  const {bytes} = makeTestBackup();
  assert.deepEqual(romHeader(bytes), {name: "NR TEST ROM", code: "ZZZE", version: 0});
  assert.equal(titleCase("NR TEST ROM"), "Nr Test Rom");
  assert.equal(prep(bytes).meta.name, "Nr Test Rom");
  const blank = makeTestBackup({name: ""}).bytes;
  assert.equal(prep(blank, {fileName: "/x/My Backup.v64"}).meta.name, "My Backup");
});

test("refusals: wrong magic, too big (no read), no music, two validated layouts", () => {
  assert.throws(() => prep(new Uint8Array(64)), {message: NOT_N64});
  // too big: refused from the size alone (a 4-byte head carries the magic; the length is faked, nothing is allocated)
  const big = Uint8Array.from([0x80, 0x37, 0x12, 0x40]);
  Object.defineProperty(big, "length", {value: MAX_BACKUP_BYTES + 4});
  assert.throws(() => normalizeRom(big), {message: TOO_BIG});
  const none = new Uint8Array(0x10000); none.set([0x80, 0x37, 0x12, 0x40]);
  assert.throws(() => prep(none), {message: NO_MUSIC});
  // a second, complete sequence file elsewhere also validates: refuse, never guess
  const two = makeTestBackup({extra: [{at: 0x180000, bytes: testSeqFile(TEST_SEQS())}]}).bytes;
  assert.throws(() => prep(two), {message: TWO_LAYOUTS});
});

test("finding: decoys pass the shape tests but not the content ones; the image keeps only the validated files", () => {
  const {bytes, ctlAt, tblAt, seqAt} = makeTestBackup();
  assert.deepEqual(alSeqCandidates(new DenseImage(bytes)).map(f => f.at), [0x20000, 0x40000, ctlAt, seqAt], "both decoys pass the shape scan");
  const found = findSm64Music(new DenseImage(bytes));
  assert.equal(found.length, 1, "the decoy sequence file and decoy ctl do not validate");
  assert.deepEqual([found[0].seqFile.at, found[0].ctl.at, found[0].tbl.at], [seqAt, ctlAt, tblAt]);
  const {image, meta} = prep(bytes.slice());
  const set = loadMusicImage(image);
  assert.deepEqual(set.rom.runs().map(r => r.offset), [ctlAt, tblAt, seqAt].sort((a, b) => a - b));
  assert.equal(set.rom.coverage(0x20000, 0x40), 0, "decoy sequence file left at the door");
  assert.equal(set.rom.coverage(0x40000, 0x40), 0, "decoy ctl left at the door");
  assert.ok(image.length < 4096, "a few KB of music from a 2 MB backup: " + image.length);
  const loc = locateEAD(set), files = findAudioFiles(set.rom, loc);
  assert.deepEqual([loc.gen, loc.seqFile.at, files.ctl.at, files.tbl.at], ["sm64", seqAt, ctlAt, tblAt]);
  assert.equal(meta.gen, "sm64"); assert.equal(meta.dialect, "sm64"); assert.equal(meta.dialectTie, false);
  // other offsets, no decoys: still found (no remembered address)
  const moved = makeTestBackup({size: 0x300000, seqAt: 0x2A0004, ctlAt: 0x1000, tblGap: 0x400, decoys: false, filler: 77});
  const m = loadMusicImage(prep(moved.bytes).image);
  assert.deepEqual(m.rom.runs().map(r => r.offset), [moved.ctlAt, moved.tblAt, moved.seqAt]);
});

test("rows: 'Sequence N' with lengths; the effects player left out and counted; the steered one listed, disabled", () => {
  const {meta} = prep(makeTestBackup().bytes);
  assert.deepEqual(meta.rows.map(r => [r.id, r.title, r.status]), [[0, "Sequence 0", "ok"], [1, "Sequence 1", "ok"], [3, "Sequence 3", "steered"], [4, "Sequence 4", "ok"]]);
  assert.deepEqual(meta.skipped, {effects: 1, steered: 1, unreadable: 0, aliases: 0});
  const [loop, jingle, steered, plain] = meta.rows;
  assert.equal(loop.loops, true); assert.equal(loop.secs, 4, "8 beats at 120 to the loop end");
  assert.equal(jingle.loops, false); assert.equal(jingle.secs, 1);
  assert.equal(plain.loops, false); assert.equal(plain.secs, 4);
  assert.equal(steered.reason, STEERED); assert.ok(steered.ioReads > 0); assert.equal(steered.notes, 0);
});

test("dialect: measured by trial parse; a tie is reported, not guessed", () => {
  const sm = [makeTestSeq(), makeTestSeq({loop: true})], oot = [makeTestSeq({abi: "oot"}), makeTestSeq({abi: "oot", loop: true})];
  assert.equal(chooseDialect(sm, ["sm64"]).dialect, "sm64");
  const c = chooseDialect(oot, ["sm64", "oot"]);
  assert.equal(c.dialect, "oot"); assert.equal(c.tie, false);
  assert.ok(c.scores.oot.clean > c.scores.sm64.clean);
  const t = chooseDialect([Uint8Array.from([0xFF])], ["oot", "mm"]);
  assert.equal(t.tie, true, "one empty script parses the same under both");
});

test("round trip (one loader): a capture from the fresh image and from the stored-and-reloaded one are identical; no ducking, io or mini id", () => {
  const {image} = prep(makeTestBackup().bytes);
  const stored = Uint8Array.from(image); // what IndexedDB / the archive hand back
  const a = loadMusicImage(image), b = loadMusicImage(stored);
  assert.equal(a.image, true); assert.equal(a.state, undefined, "no save state: a music image is not a USF set");
  for (const id of [0, 1, 4]) {
    const x = sequenceOfRom(a, id), y = sequenceOfRom(b, id);
    assert.deepEqual(Buffer.from(toMidi(x.res)), Buffer.from(toMidi(y.res)));
    assert.deepEqual(x.res.ducked, []); assert.equal(x.res.io, null); assert.equal(x.game, null);
  }
  assert.equal(ramOf(a), a.ram, "ramOf: the image's own RAM space");
  assert.throws(() => sequenceOfRom(a, 99), /not in this music image/);
  assert.throws(() => sequenceOfRom({rom: a.rom}, 0), /not a music image set/);
  assert.equal(isMusicImage(image), true); assert.equal(isMusicImage(Uint8Array.from([0x50, 0x53, 0x46, 0x21, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), false);
  assert.throws(() => loadMusicImage(new Uint8Array(32)), /not a Night Roll music image/);
});

test("answer key: the backup path's notes and MIDI equal the USF path's on the same synthetic sequence", () => {
  const {bytes, seqAt} = makeTestBackup();
  const set = loadMusicImage(prep(bytes.slice()).image);
  // a USF-shaped set over the same ROM bytes: the state parks the CPU before `addiu a1, zero, 0` (li-a1)
  const rom = new SparseImage(); for (const r of set.rom.ranges) rom.write(r.offset, r.bytes);
  const state = new SparseImage(), le = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  state.write(4, Uint8Array.from(le(0x800000)));
  state.write(0x4c, Uint8Array.from(le(0x80001000)));
  state.write(0x75C + 0x1004, Uint8Array.from(le(0x24050000))); // RDRAM is little-endian words in the state
  const usf = sequenceOfSet({rom, state, order: [], top: {rom: []}});
  const rom0 = sequenceOfRom(set, 0);
  assert.equal(usf.id, 0); assert.equal(rom0.seq.rom, usf.seq.rom);
  assert.deepEqual(Buffer.from(toMidi(rom0.res)), Buffer.from(toMidi(usf.res)));
  assert.deepEqual(Buffer.from(toMidi(rom0.res)), Buffer.from(toMidi(parseSequence(makeTestSeq({loop: true}), {stopAtLoop: true}))));
  assert.equal(readALSeqFile(set.rom, seqAt).count, 5);
});

test("render: a backup's sequence sounds through its own bank, dry (no saved reverb), without a save state", async () => {
  const set = loadMusicImage(prep(makeTestBackup().bytes).image);
  const {res, seq} = sequenceOfRom(set, 1);
  const out = await renderN64(res, {set, banks: seq.banks, sampleRate: 32000, keepSeconds: 2});
  const tracks = out.tracks || out;
  const pcm = Object.values(tracks).find(t => t && t.l);
  assert.ok(pcm, "a track rendered");
  let peak = 0; for (let i = 0; i < pcm.l.length; i++) peak = Math.max(peak, Math.abs(pcm.l[i]));
  assert.ok(peak > 0.01, "audible: " + peak);
});

test("image container: chunks in two spaces round-trip; a newer version is refused", () => {
  const img = writeMusicImage({meta: {a: 1}, rom: [{offset: 0x100, bytes: Uint8Array.from([1, 2, 3])}], ram: [{offset: 0x2000, bytes: Uint8Array.from([9, 8, 7, 6, 5])}]});
  assert.equal(String.fromCharCode(...img.subarray(0, 8)), MUSIC_IMAGE_MAGIC);
  const s = loadMusicImage(img);
  assert.deepEqual(s.meta, {a: 1});
  assert.deepEqual([...s.rom.read(0x100, 3)], [1, 2, 3]); assert.deepEqual([...s.ram.read(0x2000, 5)], [9, 8, 7, 6, 5]);
  const newer = img.slice(); newer[11] = 9;
  assert.throws(() => loadMusicImage(newer), /newer than this app reads/);
});

// review T1: the finder's branches the first fixtures never reached
test("tbl placement: right after its ctl, before it, or far after it is found; two far candidates refuse (L2)", () => {
  const before = makeTestBackup({tblAt: 0x60000, decoys: false});
  assert.equal(findSm64Music(new DenseImage(before.bytes))[0].tbl.at, 0x60000, "a tbl before its ctl (the far scan)");
  const far = makeTestBackup({tblAt: 0x90000, decoys: false});
  assert.equal(findSm64Music(new DenseImage(far.bytes))[0].tbl.at, 0x90000, "a tbl more than 0x1000 after its ctl");
  const m = loadMusicImage(prep(far.bytes).image);
  assert.deepEqual(m.rom.runs().map(r => r.offset), [far.ctlAt, 0x90000, far.seqAt], "the image keeps the far tbl, not the gap");
  // the same far tbl twice: nothing tells them apart (readBank reads the ctl alone) — refuse
  const {tbl} = testCtlTbl();
  const two = makeTestBackup({tblAt: 0x90000, decoys: false, extra: [{at: 0xA0000, bytes: tbl}]});
  assert.equal(findSm64Music(new DenseImage(two.bytes))[0].ambiguous, true);
  assert.throws(() => prep(two.bytes), {message: TWO_LAYOUTS});
  // a tbl right after its ctl is taken by place, a copy elsewhere never asked about
  const near = makeTestBackup({decoys: false, extra: [{at: 0xA0000, bytes: tbl}]});
  assert.equal(findSm64Music(new DenseImage(near.bytes))[0].tbl.at, near.tblAt);
});

test("ctl/tbl pairs: a tbl whose entries do not repeat is a ctl candidate that never validates; a second ctl without its own tbl loses to the direct pair; two direct pairs refuse", () => {
  const mono = makeTestBackup({monotonicTbl: true, decoys: false});
  assert.ok(alSeqCandidates(new DenseImage(mono.bytes)).some(f => f.at === mono.tblAt), "the tbl passes the ALSeqFile shape test");
  const f = findSm64Music(new DenseImage(mono.bytes));
  assert.equal(f.length, 1); assert.deepEqual([f[0].ctl.at, f[0].tbl.at], [mono.ctlAt, mono.tblAt]);
  // a second copy of the ctl, no tbl after it: its far scan finds the real tbl (the real ctl reads as a bank, so it is never a tbl);
  // two validated pairs, one of them direct (tbl right after its ctl) — the direct one wins
  const {ctl, tbl} = testCtlTbl();
  const stray = makeTestBackup({decoys: false, extra: [{at: 0x100000, bytes: ctl}]});
  const g = findSm64Music(new DenseImage(stray.bytes));
  assert.equal(g.length, 1); assert.equal(g[0].ambiguous, undefined);
  assert.deepEqual([g[0].ctl.at, g[0].tbl.at], [stray.ctlAt, stray.tblAt]);
  // a second complete ctl + tbl pair of the same count: both direct — refuse, never guess
  const pair = new Uint8Array(0x1000); pair.set(ctl, 0); pair.set(tbl, (ctl.length + 0x40 + 15) & ~15);
  const both = makeTestBackup({decoys: false, extra: [{at: 0x100000, bytes: pair}]});
  assert.equal(findSm64Music(new DenseImage(both.bytes))[0].ambiguous, true);
  assert.throws(() => prep(both.bytes), {message: TWO_LAYOUTS});
});

test("musicRows: an alias (same bytes, or aliasOf) is left out and counted; a sequence the image cannot read is listed, unreadable", () => {
  const set = loadMusicImage(prep(makeTestBackup().bytes).image);
  const loc = set.loc = locateEAD(set), q = loc.sequences;
  q.push({...q[0], id: q.length}, {...q[1], id: q.length + 1, aliasOf: 1}, {id: q.length + 2, rom: 0x3000000, size: 32});
  const {rows, skipped} = musicRows(set);
  assert.deepEqual(skipped, {effects: 1, steered: 1, unreadable: 1, aliases: 2});
  const bad = rows[rows.length - 1];
  assert.deepEqual([bad.id, bad.status, bad.reason], [7, "unreadable", UNREADABLE]);
  assert.match(bad.error, /not in this music image/);
});

test("speed: a 64 MB backup prepares in a bounded time with allocation-free scans (generated in memory, never committed)", () => {
  // two fillers: LCG noise (the scan alone) and noise with a zero run + a header the raw pre-filter passes every
  // 4 KB (16k candidates that reach the shape test — nearer a cartridge's padding and tables). The time is printed;
  // the bound is loose (a loaded CI runner), the log line is the assertion.
  for (const zeroRuns of [false, true]) {
    const {bytes} = makeTestBackup({size: 64 * 1024 * 1024, seqAt: 0x3F00000, ctlAt: 0x2000000, zeroRuns});
    const now = () => performance.now();
    const t0 = now(); const r = prepareRom(bytes, {fileName: "big.z64", now}); const t = now() - t0;
    assert.equal(r.meta.rows.length, 4);
    assert.match(r.log, /^big\.z64: N64 game file 64\.0 MB → music image 0\.0 MB, 4 sequences, prepare \d+ ms$/);
    assert.ok(t < 30000, "64 MB in " + Math.round(t) + " ms");
    console.log("ℹ " + (zeroRuns ? "pre-filter hits every 4 KB: " : "noise only: ") + r.log);
  }
});

// ---- the answer key from his own USF sets (guarded: N64_USF_DIR, read only) ----
// A backup laid out from the set's own ROM pages (zero between them) must
// find the same sequence file, the same count and the same sequence bytes as
// the USF path. Proves the backup finder on real tables; not the true
// cartridge (that is the N64_ROM_DIR check below).
const RIPS = process.env.N64_USF_DIR;
function sm64LibDir() {
  if (!RIPS || !existsSync(RIPS)) return null;
  for (const d of [RIPS, join(RIPS, "sm64"), join(RIPS, "super-mario-64")]) if (existsSync(d) && readdirSync(d).some(n => /^nus-nsme-usa\.usflib$/i.test(n))) return d;
  return null;
}
const SM64 = sm64LibDir();
test("answer key (his SM64 USF set): a backup built from the set's ROM pages finds the same 35 sequences and bytes", {skip: !SM64 && "no N64_USF_DIR SM64 set"}, () => {
  const lib = readdirSync(SM64).find(n => /\.usflib$/i.test(n));
  const set = loadUSF([{name: lib, bytes: new Uint8Array(readFileSync(join(SM64, lib)))}]);
  const loc = locateEAD(set);
  let end = 0; for (const r of set.rom.ranges) end = Math.max(end, r.offset + r.bytes.length);
  const d = new Uint8Array((end + 3) & ~3); d.set([0x80, 0x37, 0x12, 0x40]);
  for (const r of set.rom.ranges) d.set(r.bytes, r.offset);
  const img = loadMusicImage(prep(d).image), l2 = locateEAD(img);
  assert.equal(l2.sequences.length, loc.sequences.length);
  assert.equal(l2.seqFile.at, loc.seqFile.at);
  for (const q of loc.sequences) if (q.coverage === 1) assert.deepEqual(img.rom.read(q.rom, q.size), set.rom.read(q.rom, q.size), "sequence " + q.id);
});

// ---- the merge gate: backups he owns (guarded: N64_ROM_DIR; no session fetches one) ----
// Counts from the USF sets (INTEGRATION.md §8.2); with N64_USF_DIR too, every
// fully-present sequence must hash-equal the USF copy.
const ROMS = process.env.N64_ROM_DIR;
const EXPECT = {35: "sm64"};
test("real backups (N64_ROM_DIR): each prepares, its count matches a known set, its sequences hash-equal the USF copy", {skip: !(ROMS && existsSync(ROMS)) && "no N64_ROM_DIR"}, () => {
  const names = readdirSync(ROMS).filter(n => /\.(z64|n64|v64)$/i.test(n) && statSync(join(ROMS, n)).size <= MAX_BACKUP_BYTES);
  assert.ok(names.length, "N64_ROM_DIR holds no backups");
  for (const n of names) {
    const r = prepareRom(new Uint8Array(readFileSync(join(ROMS, n))), {fileName: n});
    console.log("ℹ " + r.log);
    const set = loadMusicImage(r.image), loc = locateEAD(set);
    assert.ok(EXPECT[loc.sequences.length], n + ": " + loc.sequences.length + " sequences is not a recorded count");
    assert.equal(r.meta.dialect, EXPECT[loc.sequences.length], n + ": dialect");
    if (SM64 && loc.gen === "sm64") {
      const lib = readdirSync(SM64).find(x => /\.usflib$/i.test(x));
      const u = loadUSF([{name: lib, bytes: new Uint8Array(readFileSync(join(SM64, lib)))}]), ul = locateEAD(u);
      const h = b => createHash("sha1").update(b).digest("hex");
      for (const q of ul.sequences) if (q.coverage === 1) assert.equal(h(set.rom.read(loc.sequences[q.id].rom, q.size)), h(u.rom.read(q.rom, q.size)), n + " sequence " + q.id);
    }
  }
});
