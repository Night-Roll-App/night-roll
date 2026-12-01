// Test helper (not shipped): builds a backup-shaped file from our own bytes —
// a cartridge header, deterministic filler, and the first EAD generation's
// audio files (sequence file + bank-set table, ctl, tbl) laid out wherever
// the caller says, plus decoys that pass the shape tests but not the
// content ones. No game data: the sequences are make-test-seq.mjs's and
// hand-written ones, the bank is tests/n64-bank.test.mjs's square wave.
import { makeTestSeq } from "./make-test-seq.mjs";

const be32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const be16 = v => [(v >> 8) & 255, v & 255];
const f32 = v => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); return [...new Uint8Array(d.buffer)]; };
const frame = (scale, pred, nib) => { const f = [(scale << 4) | pred]; for (let i = 0; i < 16; i += 2) f.push(((nib[i] & 15) << 4) | (nib[i + 1] & 15)); return f; };
const align16 = v => (v + 15) & ~15;

// an ALSeqFile: {s16 revision, s16 count, {u32 offset, u32 len}[]} then the bodies, 16-aligned
export function alSeqFile(rev, bodies) {
  const hdr = align16(4 + 8 * bodies.length);
  const offs = []; let p = hdr;
  for (const b of bodies) { offs.push(p); p = align16(p + b.length); }
  const out = new Uint8Array(p);
  out.set([...be16(rev), ...be16(bodies.length)], 0);
  bodies.forEach((b, i) => { out.set([...be32(offs[i]), ...be32(b.length)], 4 + 8 * i); out.set(b, offs[i]); });
  return out;
}

// a two-note jingle on channel 0 (large notes), no loop
export function jingleSeq() {
  const b = [0xD3, 0x20, 0xD7, 0x00, 0x01, 0x90, 0, 0, 0xDD, 120, 0xDB, 0x7F, 0xFD, 96, 0xD6, 0x00, 0x01, 0xFF];
  const ch = b.length; b[6] = ch >> 8; b[7] = ch & 255;
  b.push(0xC4, 0xC1, 0x00, 0x90, 0, 0, 0xFD, 96, 0xFF);
  const ly = b.length; b[ch + 4] = ly >> 8; b[ch + 5] = ly & 255;
  b.push(39, 48, 100, 0, 46, 48, 100, 0, 0xFF);
  return Uint8Array.from(b);
}
// a sound-effect player's shape: a channel that does nothing — no notes, no io reads
export function effectsSeq() {
  const b = [0xD7, 0x00, 0x01, 0x90, 0, 0, 0xFD, 48, 0xFF];
  const ch = b.length; b[4] = ch >> 8; b[5] = ch & 255;
  b.push(0xFF);
  return Uint8Array.from(b);
}
// a song the game steers: its channel reads io port 0 and plays nothing by itself
export function steeredSeq() {
  const b = [0xD7, 0x00, 0x01, 0x90, 0, 0, 0xFD, 48, 0xFF];
  const ch = b.length; b[4] = ch >> 8; b[5] = ch & 255;
  b.push(0x80, 0xFF);
  return Uint8Array.from(b);
}

// one ctl entry (16-byte header + body: one instrument and one drum on a square-wave sample) and its tbl slice
export function testBank() {
  const body = new Uint8Array(0x100);
  const put = (at, bytes) => body.set(bytes, at);
  put(0x00, be32(0xC0)); put(0x04, be32(0x20)); put(0x08, be32(0));
  put(0x20, [0, 0, 127, 208, ...be32(0xB0), ...be32(0), ...f32(0), ...be32(0x40), ...f32(1.0), ...be32(0), ...f32(0)]);
  put(0x40, [0, 0, 0, 0, ...be32(0), ...be32(0x60), ...be32(0x80), ...be32(36)]);
  put(0x60, [...be32(16), ...be32(64), ...be32(0xFFFFFFFF), ...be32(0), ...new Array(32).fill(0)]);
  put(0x80, [...be32(2), ...be32(1), ...new Array(32).fill(0)]);
  put(0xB0, [...be16(2), ...be16(32700), ...be16(1), ...be16(32700), ...be16(32700), ...be16(29430), ...be16(0xFFFF), ...be16(0)]);
  put(0xC0, be32(0xD0));
  put(0xD0, [10, 64, 0, 0, ...be32(0x40), ...f32(0.5), ...be32(0xB0)]);
  const entry = Uint8Array.from([...be32(2), ...be32(1), ...be32(1), ...be32(0x19960319), ...body]);
  const nib = []; for (let i = 0; i < 16; i++) nib.push(i < 8 ? 7 : -7);
  const tbl = Uint8Array.from([...frame(11, 0, nib), ...frame(11, 0, nib), ...frame(11, 0, nib), ...frame(11, 0, nib)]);
  return {entry, tbl};
}

// The ctl (two banks, same bytes) and tbl (repeating entries, as the real one's do;
// monotonic: one copy per entry, so the tbl also passes the ALSeqFile shape test)
export function testCtlTbl({monotonic = false} = {}) {
  const {entry, tbl} = testBank();
  const ctl = alSeqFile(1, [entry, entry]);
  if (monotonic) { const t = alSeqFile(2, [tbl, tbl]); return {ctl, tbl: t}; }
  const hdr = align16(4 + 16);
  const t = new Uint8Array(hdr + align16(tbl.length));
  t.set([...be16(2), ...be16(2), ...be32(hdr), ...be32(tbl.length), ...be32(hdr), ...be32(tbl.length)], 0);
  t.set(tbl, hdr);
  return {ctl, tbl: t};
}

// sequence file + its bank-set table (every sequence plays bank `bank`)
export function testSeqFile(seqs, bank = 0) {
  const f = alSeqFile(3, seqs);
  const n = seqs.length, sets = new Uint8Array(2 * n + 2 * n);
  for (let i = 0; i < n; i++) { sets.set(be16(2 * n + 2 * i), 2 * i); sets.set([1, bank], 2 * n + 2 * i); }
  const out = new Uint8Array(f.length + sets.length);
  out.set(f, 0); out.set(sets, f.length);
  return out;
}

export const TEST_SEQS = () => [makeTestSeq({loop: true}), jingleSeq(), effectsSeq(), steeredSeq(), makeTestSeq()];

// The backup, big-endian (.z64 order). Offsets are the caller's, so every
// test can lay the files somewhere else; `decoys` adds a shape-valid
// sequence file whose entries are not sequences and a shape-valid ctl whose
// entry 0 is not a bank, both before the real ones.
// tblAt: the tbl's own place (before the ctl, or far after it) instead of tblGap after it.
// monotonicTbl: see testCtlTbl. zeroRuns: filler with runs of zeros and ALSeqFile-like
// words every few KB, so the raw-byte pre-filter has candidates to test (a realistic scan).
export function makeTestBackup({size = 0x200000, seqAt = 0x123450, ctlAt = 0x80000, tblGap = 0x40, tblAt: tblAtIn = null, monotonicTbl = false, seqs = TEST_SEQS(), decoys = true,
                                name = "NR TEST ROM", code = "ZZZE", filler = 0x5EED, extra = [], zeroRuns = false} = {}) {
  const d = new Uint8Array(size);
  let x = filler >>> 0;
  for (let i = 0x1000; i < size; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; d[i] = x >>> 24; }
  if (zeroRuns) for (let p = 0x2000; p + 0x100 < size; p += 0x1000) {
    d.fill(0, p, p + 0x80); // a zero run (a real cartridge's padding)
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    const count = 2 + (x >>> 28), hdr = 4 + 8 * count; // a header the pre-filter passes, whose entries then fail the shape test
    d.set([0, 1, 0, count, 0, 0, hdr >> 8, hdr & 255, 0xFF, 0xFF, 0xFF, 0xFF], p + 0x80);
  }
  d.set([0x80, 0x37, 0x12, 0x40], 0);
  for (let i = 0; i < 20; i++) d[0x20 + i] = i < name.length ? name.charCodeAt(i) : 0x20;
  for (let i = 0; i < 4; i++) d[0x3B + i] = code.charCodeAt(i);
  const {ctl, tbl} = testCtlTbl({monotonic: monotonicTbl});
  const tblAt = tblAtIn != null ? tblAtIn : align16(ctlAt + ctl.length + tblGap);
  d.set(ctl, ctlAt); d.set(tbl, tblAt);
  d.set(testSeqFile(seqs), seqAt);
  if (decoys) {
    // shape-valid sequence file + bank-set word: its "sequences" are opcodes no dialect has
    const junk = () => Uint8Array.from({length: 40}, (_, i) => i === 0 ? 0xD7 : 0x0F);
    d.set(testSeqFile([junk(), junk(), junk()]), 0x20000);
    // shape-valid ctl whose entry 0 claims 0xFFFF instruments
    d.set(alSeqFile(1, [Uint8Array.from([...be32(0xFFFF), ...be32(0), ...new Array(24).fill(0)]), new Uint8Array(32)]), 0x40000);
  }
  for (const e of extra) d.set(e.bytes, e.at);
  return {bytes: d, ctlAt, tblAt, seqAt, seqs};
}

// the same backup as another dump style would have written it
export function toOrder(z64, order) {
  const d = z64.slice();
  if (order === "v64") for (let i = 0; i + 1 < d.length; i += 2) { const t = d[i]; d[i] = d[i + 1]; d[i + 1] = t; }
  else if (order === "n64") for (let i = 0; i + 3 < d.length; i += 4) { let t = d[i]; d[i] = d[i + 3]; d[i + 3] = t; t = d[i + 1]; d[i + 1] = d[i + 2]; d[i + 2] = t; }
  return d;
}
