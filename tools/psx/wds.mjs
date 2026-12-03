// Square's second PS1 sample bank, the one its "smds" sequences play
// (tools/psx/smds.mjs): magic `dwds` (Final Fantasy Tactics) or `wds `
// (Xenogears). Layout from VGMTrans's FFT format (src/main/formats/FFT/,
// zlib licence; read as documentation, nothing copied), checked against the
// real banks of both games (docs/plans/2026-12-02-ps1-square-smds.md §5):
//   header 0x30: magic; header size u32 0x10 (= 0x30 + 16 × (count + 1));
//   sample-section size u32 0x14; record count u32 0x1C (the table holds
//   count + 1 records); bank number u32 0x20. Samples (SPU-ADPCM) start at
//   bank + header size, with the 16 zero bytes every SPU sample set opens with.
//   record 16 bytes: sample offset u32 (bytes in dwds, × 8 in wds), loop
//   offset u16 (same unit; the block flags carry the loop, as every bank
//   here), fine tune u8 (256 to a semitone), semitone tune s8 (unity key =
//   60 − it), then the envelope:
//     dwds: attack rate, decay rate, sustain rate, release rate, sustain
//           level, then the attack, sustain and release modes (0x0D-0x0F);
//     wds:  u32 at 0x08 (attack 7 bits, decay 4, sustain level 4, sustain
//           rate 7, release 5) and the three modes at 0x0C (bits 0-2, 4-6, 8-10).
//   A mode is libspu's voice-envelope code: 1/2 linear up, 3/4 linear down,
//   5/6 exponential up, 7 exponential down. VGMTrans reads dwds as fixed
//   modes; the real FFT records carry the same codes wds does (1/3/3 on the
//   common records, 1/3/7 on others), so they are read from the record.
// wdsToBank -> the VAB-shaped bank tools/psx/vab.mjs makes (programs[].tones[],
// 1-based vags, body, _pcm), so spu-render.mjs's vabVoices plays it unchanged.

const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const u32 = (d, o) => (u16(d, o) | (u16(d, o + 2) << 16)) >>> 0;
const s8 = b => (b << 24) >> 24;
const MAX_BODY = 0x100000; // 1 MiB: the SPU has 512 KiB, a bank never more

// the header at `o` if it has the shape (null otherwise) — magic, the header
// size the record count implies, a sample section inside the image whose
// first 16 bytes are zero
export function wdsHeader(d, o) {
  if (o + 0x30 > d.length) return null;
  const m = String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]);
  if (m !== "dwds" && m !== "wds ") return null;
  const hdr = u32(d, o + 0x10), body = u32(d, o + 0x14), count = u32(d, o + 0x1C), bank = u32(d, o + 0x20);
  if (count > 4096 || hdr !== 0x30 + 16 * (count + 1)) return null;
  if (body > MAX_BODY || o + hdr + body > d.length) return null;
  for (let i = 0; i < 16; i++) if (d[o + hdr + i]) return null;
  return {offset: o, dialect: m.trim(), headerSize: hdr, bodySize: body, count, bank};
}

// every bank in the image -> {banks: [header], skipped: [{offset, magic}]}
export function scanWDS(bytes) {
  const d = new Uint8Array(bytes), banks = [], skipped = [];
  for (let o = 0; o + 4 <= d.length; o++) { // every byte: an odd offset must still show as found or skipped
    const w = d[o] === 0x64 && d[o + 1] === 0x77 && d[o + 2] === 0x64 && d[o + 3] === 0x73;   // "dwds"
    const v = d[o] === 0x77 && d[o + 1] === 0x64 && d[o + 2] === 0x73 && d[o + 3] === 0x20;   // "wds "
    if (!w && !v) continue;
    const h = wdsHeader(d, o);
    if (h) banks.push(h); else skipped.push({offset: o, magic: w ? "dwds" : "wds "});
  }
  return {banks, skipped};
}

// libspu mode code -> {exp, dec}
const mode = m => ({exp: m >= 5 ? 1 : 0, dec: m === 3 || m === 4 || m === 7 ? 1 : 0});

// -> {offset, dialect, bank, count, records: [{index, sample (image offset),
// loop, unity, fine, ar, dr, sl, sr, rr, am, sm, rm}]}; sm keeps
// tools/psx/instr.mjs's sense (bit1 decrease, bit0 exponential)
export function parseWDS(bytes, off) {
  const d = new Uint8Array(bytes);
  const h = wdsHeader(d, off);
  if (!h) throw new Error("not a dwds/wds bank at 0x" + off.toString(16));
  const body = off + h.headerSize, unit = h.dialect === "wds" ? 8 : 1;
  const records = [];
  for (let i = 0; i <= h.count; i++) {
    const o = off + 0x30 + 16 * i;
    const r = {index: i, sample: body + u32(d, o) * unit, loop: u16(d, o + 4) * unit, fine: d[o + 6], unity: 60 - s8(d[o + 7])};
    let am, sm, rm;
    if (h.dialect === "dwds") {
      Object.assign(r, {ar: d[o + 8] & 0x7F, dr: d[o + 9] & 15, sr: d[o + 10] & 0x7F, rr: d[o + 11] & 31, sl: d[o + 12] & 15});
      am = d[o + 13]; sm = d[o + 14]; rm = d[o + 15];
    } else {
      const w = u32(d, o + 8), m = u16(d, o + 12);
      Object.assign(r, {ar: w & 0x7F, dr: (w >> 8) & 15, sl: (w >> 12) & 15, sr: (w >> 16) & 0x7F, rr: (w >>> 24) & 31});
      am = m & 7; sm = (m >> 4) & 7; rm = (m >> 8) & 7;
    }
    const a = mode(am), s = mode(sm), z = mode(rm);
    r.am = a.exp; r.sm = (s.dec << 1) | s.exp; r.rm = z.exp;
    r.inBody = u32(d, o) * unit < h.bodySize;
    r.empty = d.subarray(o, o + 16).every(x => x === 0);
    records.push(r);
  }
  return {...h, records};
}

// the record's envelope as the SPU's two registers (instr.mjs adsrRecord
// unpacks them back to these fields)
export function packAdsr(r) {
  const adsr1 = ((r.am & 1) << 15) | ((r.ar & 0x7F) << 8) | ((r.dr & 15) << 4) | (r.sl & 15);
  const adsr2 = ((r.sm & 1) << 15) | (((r.sm >> 1) & 1) << 14) | ((r.sr & 0x7F) << 6) | ((r.rm & 1) << 5) | (r.rr & 31);
  return {adsr1, adsr2};
}

// banks: [parseWDS result] in program-slot order (slot k's record i is
// program k × 256 + i); ram: the image they sit in.
// -> {programs, vags, body, warnings, _pcm, slots: [{bank, dialect, base}]}
export function wdsToBank(banks, ram) {
  const d = new Uint8Array(ram);
  const lo = Math.min(...banks.map(b => b.offset + b.headerSize));
  const hi = Math.max(...banks.map(b => b.offset + b.headerSize + b.bodySize));
  const body = d.subarray(lo, hi);
  const programs = [], vags = [null], warnings = [];
  let outside = 0;
  banks.forEach((b, k) => {
    for (const r of b.records) {
      if (r.empty) continue; // all-zero record: no sound, not the bank's first sample
      if (!r.inBody) { outside++; continue; }
      const vag = vags.length;
      vags.push({index: vag, offset: r.sample - lo, size: hi - r.sample});
      const {adsr1, adsr2} = packAdsr(r);
      const id = k * 256 + r.index;
      while (programs.length < id) programs.push(null);
      programs[id] = {index: id, tones: [{min: 0, max: 127, vag, center: r.unity, shift: r.fine / 2, vol: 127, pan: 64, adsr1, adsr2}], mvol: 127, mpan: 64};
    }
  });
  if (outside) warnings.push(`${outside} bank record(s) point past their sample section and are left out`);
  return {programs, vags, body, warnings, _pcm: new Map(), slots: banks.map((b, k) => ({bank: b.bank, dialect: b.dialect, base: k * 256}))};
}
