// A game backup's music, found and kept as a small music image
// (music-image.mjs). The console's own loader steps done on bytes found by
// shape: put the cartridge in big-endian order, find the audio files, keep
// only those. The backup never leaves the function that reads it.
//
// Generic by rule (CLAUDE.md "No one-time hacks"): nothing here knows a
// game. The header's name only titles the album. A finder wins only after
// its candidate validates (its sequences parse, its banks read); two
// validated candidates refuse rather than guess. The dialect a song is
// parsed with is measured by trial parse, not looked up.
//
// Stage 1 knows the first EAD table generation (an ALSeqFile sequence file
// followed by its bank-set table, a ctl/tbl pair — the files sit plain in
// the cartridge). The second generation (tables inside a compressed file)
// and the SDK path are later steps: docs/plans/2026-12-01-n64-rom-import.md.
import { plausibleALSeqFile, readALSeqFile, sm64BankSet, locateEAD } from "./ead-usf.mjs";
import { readBank, findAudioFiles } from "./bank.mjs";
import { parseSequence } from "./seq-libultra.mjs";
import { sequenceOfRom } from "./capture.mjs";
import { writeMusicImage, loadMusicImage, MUSIC_IMAGE_EXT } from "./music-image.mjs";

export const MAX_BACKUP_BYTES = 80 * 1024 * 1024;
export const NOT_N64 = "This doesn't look like an N64 game file.";
export const TOO_BIG = "This file is too big to be an N64 game backup.";
export const NO_MUSIC = "No music Night Roll can read was found in this file. Its music engine isn't supported yet.";
export const TWO_LAYOUTS = "This file holds more than one music layout; Night Roll won't guess which is right.";
export const STEERED = "The game steers this song — it can't be read from a backup yet";
export const UNREADABLE = "Couldn't read this song";
export const DIALECT_TIE = "Couldn't tell how this game's songs are written";

// the dialects each table generation allows (seq-libultra.mjs `abi`)
export const DIALECTS = {sm64: ["sm64"], oot: ["oot", "mm"]};

const align16 = v => (v + 15) & ~15;

// The first word says how the backup was dumped; the extension never does.
export function backupOrder(b) {
  if (!b || b.length < 4) return null;
  const w = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  return w === 0x80371240 ? "z64" : w === 0x37804012 ? "v64" : w === 0x40123780 ? "n64" : null;
}

// In place, on the caller's buffer (no second copy of a 64 MB file). Up to
// three stray trailing bytes are ignored. -> {bytes (big-endian view), order}
export function normalizeRom(bytes) {
  const order = backupOrder(bytes);
  if (!order) throw new Error(NOT_N64);
  if (bytes.length > MAX_BACKUP_BYTES) throw new Error(TOO_BIG);
  const d = bytes.subarray(0, bytes.length & ~3), n = d.length;
  if (order === "v64") for (let i = 0; i < n; i += 2) { const t = d[i]; d[i] = d[i + 1]; d[i + 1] = t; }
  else if (order === "n64") for (let i = 0; i < n; i += 4) { let t = d[i]; d[i] = d[i + 3]; d[i + 3] = t; t = d[i + 1]; d[i + 1] = d[i + 2]; d[i + 2] = t; }
  return {bytes: d, order};
}

// The cartridge header: internal name (0x20, 20 bytes), game code (0x3B), version (0x3F).
export function romHeader(d) {
  const text = (a, n) => { let s = ""; for (let i = a; i < a + n && i < d.length; i++) s += d[i] >= 0x20 && d[i] < 0x7F ? String.fromCharCode(d[i]) : " "; return s.replace(/\s+/g, " ").trim(); };
  return {name: text(0x20, 20), code: text(0x3B, 4), version: d.length > 0x3F ? d[0x3F] : 0};
}

// "SOME GAME 64" -> "Some Game 64"
export function titleCase(s) { return String(s || "").toLowerCase().replace(/(^|[\s:(-])([a-z])/g, (m, a, c) => a + c.toUpperCase()); }

// SparseImage's read API over one whole buffer, reading the typed array
// directly: the scans call u8/u16/u32 millions of times on a 64 MB backup,
// and SparseImage allocates a copy per call.
export class DenseImage {
  constructor(bytes) { this.bytes = bytes; this.length = bytes.length; }
  get ranges() { return [{offset: 0, bytes: this.bytes}]; }
  runs() { return [{offset: 0, length: this.length}]; }
  get bytesPresent() { return this.length; }
  coverage(o, n) { if (n <= 0) return 1; const a = Math.max(0, o), b = Math.min(this.length, o + n); return b > a ? (b - a) / n : 0; }
  has(o, n) { return o >= 0 && o + n <= this.length; }
  firstAfter() { return 0; }
  read(o, n, {strict = false, fill = 0} = {}) {
    if (o >= 0 && o + n <= this.length) return this.bytes.slice(o, o + n);
    if (strict) throw new Error(`0x${o.toString(16)}+0x${n.toString(16)}: past the end of the image`);
    const out = new Uint8Array(n).fill(fill), a = Math.max(0, o), b = Math.min(this.length, o + n);
    if (b > a) out.set(this.bytes.subarray(a, b), a - o);
    return out;
  }
  u8(o) { if (o < 0 || o >= this.length) throw new Error(`0x${o.toString(16)}: past the end of the image`); return this.bytes[o]; }
  u16(o) { if (!this.has(o, 2)) throw new Error(`0x${o.toString(16)}: past the end of the image`); const d = this.bytes; return (d[o] << 8) | d[o + 1]; }
  u32(o) { if (!this.has(o, 4)) throw new Error(`0x${o.toString(16)}: past the end of the image`); const d = this.bytes; return ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0; }
}

// Parse every sequence under each dialect the generation allows; the one
// with the most clean parses (no thrown opcode) wins. A tie between two
// dialects is not guessed: `tie` is set and the caller says so on the rows.
export function chooseDialect(seqBytes, dialects, {maxSeconds = 600} = {}) {
  const scores = {};
  for (const abi of dialects) {
    let clean = 0, withNotes = 0;
    for (const b of seqBytes) {
      if (!b) continue;
      try { const r = parseSequence(b, {abi, maxSeconds, stopAtLoop: true}); clean++; if (r.notes.length) withNotes++; } catch { /* not this dialect, or not a sequence */ }
    }
    scores[abi] = {clean, withNotes};
  }
  const ranked = [...dialects].sort((a, b) => scores[b].clean - scores[a].clean || scores[b].withNotes - scores[a].withNotes);
  const best = ranked[0], second = ranked[1];
  const tie = !!second && scores[second].clean === scores[best].clean && scores[second].withNotes === scores[best].withNotes;
  return {dialect: best, scores, tie, clean: scores[best].clean, withNotes: scores[best].withNotes};
}

// the byte past an ALSeqFile's last entry (its entries may repeat, so not the last row's)
function alSeqExtent(f) { let e = 0; for (const x of f.entries) e = Math.max(e, x.offset + x.len); return f.at + e; }

// sm64 bank-set table: u16 offset per sequence into {count, ids}
function bankSetExtent(rom, at, count) {
  let end = at + 2 * count;
  for (let n = 0; n < count; n++) { const off = rom.u16(at + 2 * n); end = Math.max(end, at + off + 1 + rom.u8(at + off)); }
  return end;
}

// every 4-aligned ALSeqFile header; raw bytes are tested before the full shape check
export function alSeqCandidates(rom) {
  const d = rom.bytes, n = d.length, out = [];
  for (let p = 0; p + 12 <= n; p += 4) {
    if (d[p] !== 0 || d[p + 1] > 3 || d[p + 4] !== 0 || d[p + 5] !== 0) continue; // revision <= 3; entry 0's offset < 0x10000
    const count = (d[p + 2] << 8) | d[p + 3];
    if (count < 2 || count > 0x100) continue;
    const hdr = 4 + 8 * count, off0 = (d[p + 6] << 8) | d[p + 7];
    if (off0 !== hdr && off0 !== align16(hdr)) continue;
    const f = plausibleALSeqFile(rom, p);
    if (!f) continue;
    out.push(f);
    p = f.at + hdr - 4;
  }
  return out;
}

// the sample table (tbl) for a ctl: an ALSeqFile header with the ctl's count,
// first right after the ctl (its own order in the cartridge), then anywhere.
// Anywhere finds every such header: more than one is {ambiguous: true} — the
// bank reads only the ctl, so nothing else could tell them apart (never guess).
// skip: the places of files that read as banks (other ctls), never a tbl.
export function sampleTableFor(rom, ctl, skip = new Set()) {
  const d = rom.bytes, n = d.length, cnt = ctl.count, hdr = 4 + 8 * cnt;
  const u32 = o => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  const ok = p => {
    if (p === ctl.at || p + hdr > n || d[p] !== 0 || d[p + 1] > 3 || ((d[p + 2] << 8) | d[p + 3]) !== cnt) return false;
    for (let i = 0; i < cnt; i++) { const off = u32(p + 4 + 8 * i), len = u32(p + 8 + 8 * i); if (off < hdr || len === 0 || p + off + len > n) return false; }
    return true;
  };
  const near = align16(ctl.end);
  for (let p = near; p < Math.min(n, near + 0x1000); p += 16) if (ok(p)) return readALSeqFile(rom, p);
  const far = [];
  for (let p = 0; p + hdr <= n; p += 16) if (!skip.has(p) && ok(p)) far.push(p);
  return far.length === 1 ? readALSeqFile(rom, far[0]) : far.length ? {ambiguous: true, at: far} : null;
}

// sm64 generation: validated {gen, dialect, seqFile, bankSets, bankSetEnd, ctl, tbl} candidates
export function findSm64Music(rom, {maxSeconds = 600} = {}) {
  const files = alSeqCandidates(rom), found = [];
  const seqFiles = files.filter(f => rom.has(f.end, 2) && rom.u16(f.end) === 2 * f.count);
  const ctlFiles = files.filter(f => !seqFiles.includes(f));
  // the ctl candidates whose entry 0 reads as a bank (readBank reads the ctl alone): never someone's tbl
  const banky = new Set(ctlFiles.filter(c => { try { readBank(rom, {ctl: c, tbl: c}, 0); return true; } catch { return false; } }).map(c => c.at));
  for (const f of seqFiles) {
    let bankSetEnd, banks;
    try {
      bankSetEnd = bankSetExtent(rom, f.end, f.count);
      banks = new Set();
      for (let id = 0; id < f.count; id++) for (const b of sm64BankSet(rom, f.end, id)) banks.add(b);
    } catch { continue; }
    const bytes = f.entries.map(e => e.len <= 0x10000 && rom.has(e.rom, e.len) ? rom.read(e.rom, e.len) : null); // a sequence addresses itself with 16-bit offsets: a bigger entry is no sequence, and is never copied
    const dial = chooseDialect(bytes, DIALECTS.sm64, {maxSeconds});
    if (dial.clean < 2 || dial.withNotes < 1) continue;
    const pairs = [];
    for (const ctl of ctlFiles) {
      if ([...banks].some(b => b >= ctl.count)) continue;
      const tbl = sampleTableFor(rom, ctl, banky);
      if (!tbl) continue;
      const probe = tbl.ambiguous ? readALSeqFile(rom, tbl.at[0]) : tbl; // readBank reads the ctl alone: a far tbl's choice cannot change it
      try { readBank(rom, {ctl, tbl: probe}, 0); for (const b of banks) readBank(rom, {ctl, tbl: probe}, b); } catch { continue; }
      pairs.push(tbl.ambiguous ? {ctl, ambiguousTbl: true} : {ctl, tbl});
    }
    if (pairs.some(p => p.ambiguousTbl)) { found.push({gen: "sm64", ambiguous: true, seqFile: f}); continue; }
    let pair = pairs.length === 1 ? pairs[0] : null;
    if (pairs.length > 1) { const direct = pairs.filter(p => p.tbl.at >= p.ctl.at && p.tbl.at < align16(alSeqExtent(p.ctl)) + 0x1000); if (direct.length === 1) pair = direct[0]; }
    if (pairs.length > 1 && !pair) { found.push({gen: "sm64", ambiguous: true, seqFile: f}); continue; }
    if (!pair) continue;
    found.push({gen: "sm64", dialect: dial.dialect, dialectTie: dial.tie, seqFile: f, bankSets: f.end, bankSetEnd, ...pair});
  }
  return found;
}

// the ROM ranges a found layout's image keeps: whole audio files (plan §6)
function sm64Chunks(rom, c) {
  const spans = [[c.seqFile.at, c.bankSetEnd], [c.ctl.at, alSeqExtent(c.ctl)], [c.tbl.at, alSeqExtent(c.tbl)]];
  return spans.map(([a, b]) => ({offset: a, bytes: rom.bytes.subarray(a, Math.min(b, rom.length))}));
}

const GENERATIONS = [{gen: "sm64", find: findSm64Music, chunks: sm64Chunks}];

// One row per distinct sequence, the facts the import shows (plan §4): a
// sequence with no notes and no io reads is a sound-effect player (left
// out, counted); no notes but io reads = the game steers it (listed,
// disabled); a parse that throws is listed, disabled.
export function musicRows(set, {maxSeconds = 600, onRow = null} = {}) {
  const loc = set.loc || (set.loc = locateEAD(set));
  const rows = [], skipped = {effects: 0, steered: 0, unreadable: 0, aliases: 0}, seen = new Set();
  loc.sequences.forEach((q, id) => {
    if (onRow) onRow(id, loc.sequences.length);
    if (!q || !q.size || q.rom == null || q.aliasOf != null) { skipped.aliases++; return; }
    const key = q.rom + ":" + q.size;
    if (seen.has(key)) { skipped.aliases++; return; }
    seen.add(key);
    const row = {id, title: "Sequence " + id};
    try {
      const {res} = sequenceOfRom(set, id, {maxSeconds});
      Object.assign(row, {secs: Math.round((res.seconds || 0) * 10) / 10, loops: !!res.loop, capped: !!res.truncated, notes: res.notes.length, ioReads: res.ioReads || 0});
      if (!res.notes.length && !res.ioReads) { skipped.effects++; return; }
      if (!res.notes.length) { row.status = "steered"; row.reason = STEERED; skipped.steered++; }
      else row.status = "ok";
    } catch (e) { row.status = "unreadable"; row.reason = UNREADABLE; row.error = String(e && e.message || e); skipped.unreadable++; }
    rows.push(row);
  });
  return {rows, skipped};
}

// The whole step, once per backup: bytes (the backup, normalised in place)
// -> {image: Uint8Array (.n64music), meta, log}. Throws with a line the
// import shows as the file's failure.
export function prepareRom(bytes, {fileName = "game", onProgress = null, now = () => Date.now()} = {}) {
  const t0 = now(), srcBytes = bytes.length, step = f => { if (onProgress) onProgress(f); };
  const {bytes: d, order} = normalizeRom(bytes);
  step(0.05);
  const head = romHeader(d), rom = new DenseImage(d);
  const found = [];
  for (const g of GENERATIONS) for (const c of g.find(rom)) found.push({...c, chunks: g.chunks});
  step(0.4);
  if (found.length > 1 || found.some(c => c.ambiguous)) throw new Error(TWO_LAYOUTS);
  if (!found.length) throw new Error(NO_MUSIC);
  const c = found[0];
  const base = String(fileName).split(/[\\/]/).pop().replace(/\.[a-z0-9]+$/i, "");
  const meta = {kind: "n64music", name: titleCase(head.name) || base, code: head.code, version: head.version, gen: c.gen,
                dialect: c.dialect, dialectTie: !!c.dialectTie, source: {name: String(fileName).split(/[\\/]/).pop(), bytes: srcBytes, order}};
  const chunks = c.chunks(rom, c);
  const set = loadMusicImage(writeMusicImage({meta, rom: chunks}));
  // self-check: the image alone must locate to the same files the backup validated
  const loc = set.loc = locateEAD(set);
  if (c.gen === "sm64") {
    let files = null; try { files = findAudioFiles(set.rom, loc); } catch { /* below */ }
    if (loc.gen !== "sm64" || loc.seqFile.at !== c.seqFile.at || !files || files.ctl.at !== c.ctl.at || files.tbl.at !== c.tbl.at)
      throw Object.assign(new Error(NO_MUSIC), {detail: "self-check: the music image does not read back as the files found"}); // he sees the plain line; the log keeps why
  }
  step(0.5);
  const {rows, skipped} = musicRows(set, {onRow: (i, n) => step(0.5 + 0.45 * i / Math.max(1, n))});
  if (!rows.some(r => r.status === "ok")) throw new Error(NO_MUSIC);
  if (meta.dialectTie) for (const r of rows) (r.warnings || (r.warnings = [])).push(DIALECT_TIE);
  meta.rows = rows; meta.skipped = skipped;
  const ms = Math.round(now() - t0);
  meta.source.ms = ms;
  const image = writeMusicImage({meta, rom: chunks});
  step(1);
  const mb = n => (n / 1048576).toFixed(1);
  const log = meta.source.name + ": N64 game file " + mb(srcBytes) + " MB → music image " + mb(image.length) + " MB, " + rows.length + " sequences, prepare " + ms + " ms";
  return {image, meta, log, name: base + MUSIC_IMAGE_EXT};
}
