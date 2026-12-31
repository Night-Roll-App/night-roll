// One PSF image → this song's parsed music and what its render needs. The
// app's capture, its chip render and the worker used to carry three copies
// of the find-the-song steps; one function now, as tools/n64/capture.mjs.
// The driver is recognised from the image (Sony's SEQ/VAB, or Square's AKAO
// in whichever header layout the file carries); the song is the one the mini
// names (pickAKAO: its own block, or the index its patch loads). Square's
// smds/wds driver (Final Fantasy Tactics, Xenogears; tools/psx/smds.mjs) is
// tried only after SEQ and AKAO both found nothing, so no album that reads
// through those can change route.
import { scanMagic } from "./psf.mjs";
import { firstSEQ, allSEQ } from "./seq.mjs";
import { firstVAB, allVAB, findVB, findPlayedVB, parseVAB, tonesFor, wordsNaming } from "./vab.mjs";
import { seqNotes, findInstrDat, LIBSND_PROGRAMS } from "./notes.mjs";
import { parseAKAO, akaoNotes, pickAKAO } from "./akao.mjs";
import { findSampleBank } from "./spu-render.mjs";
import { pickSMDS, parseSMDS, smdsNotes, bankOrder, scanSMDS } from "./smds.mjs";
import { scanWDS, parseWDS, wdsToBank } from "./wds.mjs";

export function psfSong(ram, ranges, fileName) {
  const found = scanMagic(ram);
  const warnings = [];
  if (found.seq.length) {
    const f = firstSEQ(ram, found.seq);
    if (f && f.parsed) {
      const named = f.parsed.kind === "seq" ? pickSEQ(ram, found) : null; // more than one SEQ in the image: which one plays
      const parsed = named ? named.parsed : f.parsed;
      const seqs = parsed.sequences, sep = parsed.kind === "sep";
      const pick = sep ? pickSEP(ram, seqs) : {index: 0, notes: []};
      const seq = seqs[pick.index];
      if (seq.error) throw new Error(`SEP sequence ${pick.index} (the one that plays) does not read: ${seq.error}`);
      const fv = pickVAB(ram, found.vab, seq, named && named.bank);
      let vab = fv ? fv.vab : null;
      const vbNote = vab ? placeVB(ram, fv, sep, seq) : null;
      if (vbNote && vbNote.vab) vab = vbNote.vab;
      const w = seq.warnings;
      if (pick.how) w.push("song: " + pick.how, ...pick.notes);
      if (named) w.push("song: " + named.how, ...named.notes);
      if (vbNote) w.push(vbNote.warning);
      if (vbNote && vbNote.none) vab = null; // the bank's samples are not in this file: other bytes are not played as if they were
      // notes without instruments are not the song: refused in words the import shows (capture.js impPlainSong)
      if (!vab) throw new Error("this file has the notes but no instruments the app can read, so this song was left out");
      const result = seqNotes(seq, {vab, programs: LIBSND_PROGRAMS}), dropped = dropUnheard(result, vab);
      // an older reader took another song, another bank or other bytes for the samples: read-again.js impReaderBackfill reads these again
      const past = (ranges || []).some(r => r.past); // psf.mjs parseExe: the bank lay past the size the file states, and the song was refused
      const set = new Set(), asOpened = seq.events.some(e => e.type === "program" ? (set.add(e.ch), false) : e.type === "on" && e.ch > 0 && !set.has(e.ch)); // notes before their channel's first program
      const readRev = result.repitched ? 3 : past || asOpened ? 2 : named || dropped || (vbNote && !sep) || (fv && fv.offset !== firstVAB(ram, found.vab).offset) ? 1 : 0;
      if (f.skipped.length) w.push(`${f.skipped.length} "pQES" magic(s) that are not a SEQ/SEP skipped (${f.skipped.slice(0, 4).map(k => `0x${k.offset.toString(16)}: ${k.error}`).join("; ")})`);
      if (fv && fv.skipped.length) w.push(`${fv.skipped.length} "pBAV" magic(s) without a bank's header skipped (${fv.skipped.slice(0, 4).map(k => `0x${k.offset.toString(16)}: ${k.why}`).join("; ")})`);
      return {kind: "seq", result, renderable: true, why: null, readRev, warnings};
    }
  }
  const pick = pickAKAO(ram, ranges, fileName);
  if (!pick) {
    const sm = pickSMDS(ram, ranges, fileName);
    if (sm) return smdsSong(ram, sm, warnings);
    throw new Error("no SEQ, AKAO or smds music data in this file — a driver Night Roll cannot read yet");
  }
  const table = findInstrDat(ram);
  const result = akaoNotes(parseAKAO(ram, pick.offset), {instr: {ram, offset: table ? table.offset : null}});
  if (pick.how) (result.seq.warnings || (result.seq.warnings = [])).push("song: " + pick.how);
  const bank = result.instr && result.instr.kind === "instr-dat" && table ? findSampleBank(ram, table) : null;
  const renderable = !!result.instr && !(result.instr.kind === "instr-dat" && !bank);
  // 2: an older reader took a copy of the sample set that is half overwritten; those instruments were silent (akao.mjs)
  return {kind: "akao", result, table, bank, renderable, readRev: result.instr && result.instr.torn ? 2 : 0, why: renderable ? null : "no instrument table or sample bank in this rip", warnings};
}

// smds: the song's block, every accepted dwds/wds bank in the image keyed by
// its number (the header names one, 0xFE switches), merged into one
// VAB-shaped bank on result.vab — the SEQ path's render (vabVoices)
function smdsSong(ram, pick, warnings) {
  const smds = parseSMDS(ram, pick.offset);
  const {banks: found, skipped} = scanWDS(ram);
  const banks = bankOrder(smds, found.map(h => parseWDS(ram, h.offset)));
  const vab = banks.length ? wdsToBank(banks, ram) : null;
  const result = smdsNotes(smds, {banks, vab});
  const w = result.seq.warnings;
  w.push("song: " + pick.how);
  const extra = scanSMDS(ram).skipped;
  if (extra.length) w.push(`${extra.length} "smds" magic(s) without the block's shape skipped (0x${extra.slice(0, 4).map(o => o.toString(16)).join(", 0x")})`);
  if (skipped.length) w.push(`${skipped.length} bank magic(s) without the bank's shape skipped (0x${skipped.slice(0, 4).map(s => s.offset.toString(16)).join(", 0x")})`);
  if (vab) { w.push(`banks: ${banks.map(b => `${b.dialect} ${b.bank} (${b.count + 1} records)`).join(", ")}`); w.push(...vab.warnings); }
  if (!banks.some(b => b.bank === smds.bank)) w.push(`the song names bank ${smds.bank}, which is not in the image`);
  return {kind: "smds", result, renderable: !!vab, why: vab ? null : "an smds sequence with no dwds/wds bank in the image", warnings};
}

// Rip drivers that state which sequence of a SEP they play: a ripper's stub,
// recognised by its own text, and the RAM byte its play call reads. Keyed on
// the stub, never the game (CLAUDE.md, capture engines). "psf driver v1.0"
// (Breath of Fire III and IV sets): the byte at 0x80090000 reaches the play
// call as its sequence number; the bytes after it are the stub's other
// parameters (reverb among them), reported, not applied.
// `code`: the stub's code range must load the parameter block's upper half
// (`lui rX, 0x8009`), so another stub with the same text but its numbers
// elsewhere falls through to sequence 0 instead of reading a wrong byte.
const SEP_RIP_DRIVERS = [
  {text: "psf driver v1.0", from: 0x80000, to: 0x80100, seqAt: 0x90000, params: 4, code: [0x80000, 0x81000]},
];

const hasText = (ram, text, from, to) => {
  const t = [...text].map(c => c.charCodeAt(0));
  for (let o = from; o + t.length <= to; o++) if (t.every((c, i) => ram[o + i] === c)) return true;
  return false;
};
const loadsUpper = (ram, [from, to], addr) => {
  const hi = (0x80000000 + addr) >>> 16;
  for (let o = from; o + 4 <= Math.min(to, ram.length); o += 4) {
    const w = (ram[o] | ram[o + 1] << 8 | ram[o + 2] << 16 | ram[o + 3] << 24) >>> 0;
    if (w >>> 26 === 0x0F && (w & 0xFFFF) === hi) return true;
  }
  return false;
};
const noteOns = s => s.error ? 0 : s.events.reduce((n, e) => n + (e.type === "on"), 0);

const hex = o => "0x" + (0x80000000 + o).toString(16);

// A note no tone of its program answers (or whose tone has no sample): the
// driver starts no voice for it, so the console is silent there (checked
// against the games' own code), and the capture holds what is heard: left out
// and counted. When most of the song finds no tone the bank is the wrong one:
// then every note stays.
function dropUnheard(result, vab) {
  const heard = n => tonesFor(vab, n.program, n.key).some(t => vab.vags[t.vag] && vab.vags[t.vag].size > 0);
  const keep = result.notes.filter(heard), gone = result.notes.length - keep.length;
  if (!gone || keep.length < gone) return false;
  result.notes = keep;
  result.channels = result.channels.filter(c => keep.some(n => n.ch === c));
  result.seq.warnings.push(`${gone} notes that no tone of the bank answers left out: the console plays nothing for them`);
  return true;
}

// Which of several SEQs plays. An image can hold the song beside others: the
// game's own one-note test sequences inside its program, the other songs of
// an area, a piece of the last game file the ripper left in. In order:
//   1. the one SEQ the rip's own parameters name: a word holding its address,
//      the next word a bank header's (the play stub's block: song, header,
//      samples) — only when they name exactly one;
//   2. when the first SEQ is a stub (two notes at most) and a longer one
//      follows: the SEQ that starts right where a bank's samples end (a bundle:
//      header, samples, songs), else the first longer one.
// Else null: the first SEQ, as always. -> {offset, parsed, bank: offset|null,
// how, notes} | null
const STUB_NOTES = 2, SONG_NOTES = 8, BUNDLE_GAP = 0x20;
export function pickSEQ(ram, found) {
  const {read} = allSEQ(ram, found.seq);
  const songs = read.filter(r => r.parsed.kind === "seq").map(r => ({...r, ons: noteOns(r.parsed.sequences[0])}));
  if (songs.length < 2) return null;
  const heads = new Map(allVAB(ram, found.vab).map(b => [b.offset, b])), withNotes = songs.filter(s => s.ons > 0);
  const named = withNotes.map(s => ({...s, bank: wordsNaming(ram, s.offset).map(o => word(ram, o + 4)).filter(w => w >>> 24 === 0x80 && heads.has(w & 0xFFFFFF)).map(w => w & 0xFFFFFF)})).filter(s => s.bank.length);
  if (named.length === 1) return {...named[0], bank: named[0].bank[0], how: `the SEQ at ${hex(named[0].offset)}, 1 of ${withNotes.length} (the rip's parameters name it)`, notes: []};
  if (songs[0].ons > STUB_NOTES || !songs.some(s => s.ons >= SONG_NOTES)) return null;
  for (const b of heads.values()) {
    const end = b.offset + b.vab.headerSize + b.vab.vags.reduce((n, v) => n + (v ? v.size : 0), 0);
    const s = songs.find(s => s.offset >= end && s.offset <= end + BUNDLE_GAP && s.ons > 0);
    if (!s) continue;
    const {pick, notes} = bundleSong(ram, songs.filter(x => x.offset >= s.offset && x.ons > 0));
    return {...pick, bank: b.offset, how: `the SEQ at ${hex(pick.offset)}, in the bundle of the bank at ${hex(b.offset)}`, notes};
  }
  const s = songs.find(s => s.ons >= SONG_NOTES);
  return {...s, bank: null, how: `the SEQ at ${hex(s.offset)} (the first with a song's notes)`, notes: []};
}

// Which song of a bundle: the game keeps a table with one row a song number,
// and a row holds the bundle's number and the song's byte offset from the
// bundle's first song (two half words). The table is found by those offsets
// (one bundle number, one row length for all of them), its first row by the
// address the code forms (lui + addiu), and the number is a byte in the first
// 16 of the image that the code loads (not a byte of an address). Anything
// else: the first song, and a warning says so.
function bundleSong(ram, songs) {
  const n = songs.length;
  if (n === 1) return {pick: songs[0], notes: []};
  const d = songs.map(s => s.offset - songs[0].offset), half = o => ram[o] | (ram[o + 1] << 8);
  const first = {pick: songs[0], notes: [`the bundle holds ${n} songs and nothing says which plays; the first one taken`]};
  if (d[n - 1] > 0xFFFF) return first;
  const targets = codeTargets(ram), numbers = [...targets.loads].filter(a => a - targets.start < 16 && a >= targets.start && ram[a | 3] !== 0x80).map(a => ram[a]);
  const at = d.map(() => []);
  for (let o = 2; o + 2 <= ram.length; o += 2) { const k = d.indexOf(half(o), 1); if (k > 0) at[k].push(o); }
  const hits = new Set();
  for (const p of at[1]) for (let row = 4; row <= 32; row += 4) {
    const same = o => o >= 2 && Math.abs(o - p) <= row * 256 && (o - p) % row === 0 && half(o - 2) === half(p - 2);
    if (!at.slice(1).every(list => list.some(same))) continue;
    const zero = []; for (let i = -255; i < 256; i++) { const o = p + i * row; if (same(o) && half(o) === 0) zero.push(o); }
    if (!zero.length) continue;
    for (const v of numbers) [zero, ...at.slice(1).map(list => list.filter(same))].forEach((list, k) => {
      for (const o of list) for (let a = o - row * v; a > o - row * (v + 1); a--) if (targets.forms.has(a)) hits.add(k + ":" + v);
    });
  }
  if (hits.size !== 1) return first;
  const [k, v] = [...hits][0].split(":").map(Number);
  return {pick: songs[k], notes: [`song number ${v} of the game's table: song ${k + 1} of ${n} in the bundle`]};
}
const word = (d, o) => o + 4 <= d.length ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0 : 0;
// The addresses the image's code forms with two neighbouring instructions
// (lui rX; addiu rX, rX) and those it loads from (lui rX; l* rY, n(rX)), as
// offsets into the image; start: its first byte that is not zero.
function codeTargets(ram) {
  const forms = new Set(), loads = new Set();
  let start = 0; while (start < ram.length && !ram[start]) start += 4;
  for (let o = 0; o + 8 <= ram.length; o += 4) {
    if ((ram[o + 3] & 0xFC) !== 0x3C || ram[o + 1] !== 0x80) continue;
    const reg = ram[o + 2] & 31;
    for (let i = 1; i <= 3; i++) {
      const w = word(ram, o + 4 * i), op = w >>> 26, base = (w >>> 21) & 31;
      if (base !== reg || !(op === 9 || (op >= 32 && op <= 37))) { if (((op ? w >>> 16 : w >>> 11) & 31) === reg) break; continue; } // the register is changed on the way (an index added): no plain address
      const a = ((ram[o] << 16) + ((w << 16) >> 16)) & 0x1FFFFF;
      if (op === 9) forms.add(a); else loads.add(a);
      break;
    }
  }
  return {forms, loads, start};
}

// what a score plays: {program * 128 + key -> how often}
function playedKeys(seq) {
  const program = LIBSND_PROGRAMS.slice(), used = new Map();
  for (const e of seq.events) {
    if (e.type === "program") program[e.ch] = e.program;
    else if (e.type === "on") { const k = program[e.ch] * 128 + e.key; used.set(k, (used.get(k) || 0) + 1); }
  }
  return used;
}

// Which of several banks the song plays through: the one the bundle names; the
// one whose header's address stands in the image right before its samples'
// (the rip's own parameters); else the first, unless another answers clearly
// more of the song's notes (a leftover header from the game's last file).
// -> firstVAB's {offset, vab, skipped} | null
function pickVAB(ram, offsets, seq, bundle) {
  const first = firstVAB(ram, offsets);
  if (!first || !first.vab) return first;
  const all = allVAB(ram, offsets);
  if (all.length < 2) return first;
  const as = b => ({...b, skipped: first.skipped});
  if (bundle != null) return as(all.find(b => b.offset === bundle));
  const stated = all.filter(b => (findVB(ram, b.offset, b.vab) || {}).how === "stated");
  if (stated.length === 1) return as(stated[0]);
  const used = playedKeys(seq);
  let total = 0; for (const n of used.values()) total += n;
  const answers = b => { let n = 0; for (const [k, c] of used) if (tonesFor(b.vab, k >> 7, k & 127).length) n += c; return n; };
  let best = as(first), most = answers(first);
  for (const b of all) { const n = answers(b); if (n > most + total * 0.1) { best = as(b); most = n; } }
  return best;
}

// The bank's samples where the image keeps them (vab.mjs findVB). ->
// {vab | null (keep the header's own), none, warning} | null when they follow
// the header. Nothing in the image fits: a SEP keeps reading after the header,
// as it always did (named); for a SEQ `none` says the samples are not here.
function placeVB(ram, fv, sep, seq) {
  let r = findVB(ram, fv.offset, fv.vab);
  if (!r) { // a ripper's tool blanks the samples a song never plays: then only those it does play can say where they are
    const vags = new Set(); for (const k of playedKeys(seq).keys()) for (const t of tonesFor(fv.vab, k >> 7, k & 127)) vags.add(t.vag);
    const at = findPlayedVB(ram, [...vags].map(i => fv.vab.vags[i]).filter(v => v && v.size));
    if (at != null) r = {offset: at, how: "the samples the song plays"};
  }
  if (r && r.adjacent) return null;
  const need = fv.vab.vags.reduce((s, v) => s + (v ? v.size : 0), 0);
  if (!r) return {vab: null, none: !sep && need > 0, warning: `bank at ${hex(fv.offset)}: no sample body in the image fits its sample table${sep ? "; read from after the header" : ""}`};
  const why = r.how === "stated" ? "where the rip's own parameters say" : r.how === "every sample" ? "every sample's frames and end flag fit there" : r.how + " fit there";
  return {vab: parseVAB(ram.subarray(fv.offset, fv.offset + fv.vab.headerSize), ram.subarray(r.offset, r.offset + need)), warning: `bank at ${hex(fv.offset)}: samples at ${hex(r.offset)}, not after the header (${why})`};
}

// A SEP is a bundle (an area's field theme, battle theme, jingle); which one
// plays is not in the SEP. In order: its only sequence; the number a known
// rip driver states; else sequence 0, the one Sony's play call gets when the
// code passes no number (Resident Evil's lib plays 0), saying which others
// hold notes. -> {index, how, notes: [warning]}
export function pickSEP(ram, seqs) {
  const n = seqs.length, notes = [];
  const unread = seqs.map((s, i) => s.error ? i : -1).filter(i => i >= 0);
  const named = i => unread.filter(k => k !== i).forEach(k => notes.push(`SEP sequence ${k} does not read (${seqs[k].error}); not the one that plays`));
  if (n === 1) return {index: 0, how: "sequence 0 of 1 (the SEP's only one)", notes};
  for (const drv of SEP_RIP_DRIVERS) {
    if (!hasText(ram, drv.text, drv.from, drv.to)) continue;
    if (!loadsUpper(ram, drv.code, drv.seqAt)) { notes.push(`rip driver text "${drv.text}" found, but its code never loads 0x${(0x80000000 + drv.seqAt).toString(16)}; its number not used`); continue; }
    const i = ram[drv.seqAt], at = (0x80000000 + drv.seqAt).toString(16);
    if (i >= n) throw new Error(`the rip's driver ("${drv.text}") plays sequence ${i} (byte at 0x${at}), but the SEP holds ${n}`);
    named(i);
    notes.push(`rip driver parameters after the sequence number: ${[...ram.subarray(drv.seqAt + 1, drv.seqAt + 1 + drv.params)].join(", ")} (reverb among them; not applied)`);
    return {index: i, how: `sequence ${i} of ${n} (the number the rip's driver "${drv.text}" plays, byte at 0x${at})`, notes};
  }
  named(0);
  const others = seqs.map((s, i) => ({i, k: noteOns(s)})).filter(x => x.i > 0 && x.k > 0);
  if (others.length) notes.push(`SEP holds ${n} sequences; playing sequence 0; sequences ${others.map(x => x.i).join(", ")} also hold notes (${others.map(x => x.k).join(", ")})`);
  return {index: 0, how: `sequence 0 of ${n} (no rip driver names one; the driver's first)`, notes};
}
