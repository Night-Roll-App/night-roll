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
import { firstSEQ } from "./seq.mjs";
import { firstVAB, findVB, parseVAB } from "./vab.mjs";
import { seqNotes, findInstrDat } from "./notes.mjs";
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
      const fv = firstVAB(ram, found.vab);
      let vab = fv ? fv.vab : null;
      const seqs = f.parsed.sequences, sep = f.parsed.kind === "sep";
      const pick = sep ? pickSEP(ram, seqs) : {index: 0, notes: []};
      const seq = seqs[pick.index];
      if (seq.error) throw new Error(`SEP sequence ${pick.index} (the one that plays) does not read: ${seq.error}`);
      // SEP images only, so SEQ albums stay byte-identical (open-items: some
      // SEQ images keep their samples apart too)
      const vbNote = sep && vab ? placeVB(ram, fv) : null;
      if (vbNote && vbNote.vab) vab = vbNote.vab;
      const result = seqNotes(seq, {vab});
      const w = seq.warnings;
      if (pick.how) w.push("song: " + pick.how, ...pick.notes);
      if (vbNote) w.push(vbNote.warning);
      if (f.skipped.length) w.push(`${f.skipped.length} "pQES" magic(s) that are not a SEQ/SEP skipped (${f.skipped.slice(0, 4).map(k => `0x${k.offset.toString(16)}: ${k.error}`).join("; ")})`);
      if (fv && fv.skipped.length) w.push(`${fv.skipped.length} "pBAV" magic(s) without a bank's header skipped (${fv.skipped.slice(0, 4).map(k => `0x${k.offset.toString(16)}: ${k.why}`).join("; ")})`);
      return {kind: "seq", result, renderable: !!vab, why: vab ? null : "a SEQ with no VAB bank in the image", warnings};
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
  return {kind: "akao", result, table, bank, renderable, why: renderable ? null : "no instrument table or sample bank in this rip", warnings};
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

// The bank's samples where the image keeps them (vab.mjs findVB). ->
// {vab | null (keep the header's own), warning} | null when they follow the header.
function placeVB(ram, fv) {
  const r = findVB(ram, fv.offset, fv.vab);
  if (r && r.adjacent) return null;
  const at = o => "0x" + (0x80000000 + o).toString(16);
  if (!r) return {vab: null, warning: `bank at ${at(fv.offset)}: no sample body in the image fits its sample table; read from after the header`};
  const need = fv.vab.vags.reduce((s, v) => s + (v ? v.size : 0), 0);
  return {vab: parseVAB(ram.subarray(fv.offset), ram.subarray(r.offset, r.offset + need)), warning: `bank at ${at(fv.offset)}: samples at ${at(r.offset)}, not after the header (every sample's frames and end flag fit there)`};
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
