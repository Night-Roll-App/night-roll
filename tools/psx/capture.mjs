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
import { parseVAB } from "./vab.mjs";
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
      const vab = found.vab.length ? parseVAB(ram.subarray(found.vab[0])) : null;
      const result = seqNotes(f.parsed.sequences[0], {vab});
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
