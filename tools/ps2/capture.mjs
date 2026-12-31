// One PSF2 image (already loaded as a merged virtual filesystem via
// psf2.mjs's loadPSF2Chain/mergePSF2) → this song's parsed music, mirroring
// tools/psx/capture.mjs's psfSong. Which driver a set uses is read from
// the files themselves (CLAUDE.md "no one-time hacks in capture engines"):
//
// Sony's stock driver (SQ/HD/BD) names its song, per-mini, in a plain-text
// psf2.ini inside the MINI's own filesystem — literally a command line,
// e.g. Dark Cloud's "sq.irx -r=3 -d=4096 -s=7A3A3752.SQ -h=75A4397E.HD
// -b=7881E461.BD" — so the -s/-h/-b arguments are the file names to pull
// out of the merged (mini + lib) filesystem. No per-game table: any set
// whose mini carries a psf2.ini with -s/-h/-b names is read the same way.
//
// Square Enix's own driver (Final Fantasy X and kin) keeps a "BGM "-tagged
// sequence + a "WD" bank directly in the mini's own filesystem (no ini
// needed to find them — VGMTrans's SquarePS2Scanner just scans for the
// magic). Its opcode table is NOT AKAO's (confirmed by reading VGMTrans's
// SquarePS2Seq.cpp: entirely different, simpler byte codes — 0x10/0x11/
// 0x12/0x13 note-on variants, 0x20 program change, 0x5C pitch bend, no
// degree/length-index encoding at all) — tools/ps2/bgm.mjs and tools/ps2/
// wd.mjs (milestone 3) read it the same way this module reads SQ/HD/BD:
// bgmNotes() plays the same role seqNotes() does below, wd.mjs's toBank()
// the same role hd.mjs's does.
import { findPSF2, readPSF2File } from "./psf2.mjs";
import { parseSQ } from "./sq.mjs";
import { parseHD, toBank } from "./hd.mjs";
import { parseBGM, bgmNotes } from "./bgm.mjs";
import { parseWD, toBank as wdToBank } from "./wd.mjs";
import { seqNotes } from "../psx/notes.mjs";
import { tonesFor } from "../psx/vab.mjs";

async function readIni(files, miniSource, inflate) {
  for (const [, entry] of files) {
    if (entry.source !== miniSource) continue;
    if (!/(^|\/)psf2\.ini$/i.test(entry.path)) continue;
    const bytes = await readPSF2File(miniSource.psf.reserved, entry, inflate);
    return new TextDecoder("latin1").decode(bytes);
  }
  return null;
}

function iniArg(ini, flag) {
  const m = ini.match(new RegExp(flag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=(\\S+)"));
  return m ? m[1] : null;
}

async function readNamed(files, name, inflate) {
  const entry = findPSF2(files, name);
  if (!entry) return null;
  return readPSF2File(entry.source.psf.reserved, entry, inflate);
}

// The bank a Sony set's song plays through when its psf2.ini names another: a ripper writes one line a song and can
// name the wrong bank of the set, and then some instruments are silent. Read from the files only: the named bank lacks a
// program the song has notes on, and exactly one other HD of the set (its BD beside it, under the same name) answers
// every note. Anything else: the named one stays. -> {hd, bd, bank, lacks} | null
export async function bankOfNotes(files, named, notes, inflate) {
  const answers = b => notes.every(n => tonesFor(b, n.program, n.key).length), lacks = [...new Set(notes.map(n => n.program))].filter(p => !named.bank.programs[p]).sort((x, y) => x - y);
  if (!lacks.length) return null;
  const base = s => s.replace(/^.*\//, "").toLowerCase(), fit = [];
  for (const e of files.values()) {
    if (!/\.hd$/i.test(e.path) || base(e.path) === base(named.hd)) continue;
    const bd = [...files.values()].find(f => f.path.toLowerCase() === e.path.toLowerCase().replace(/hd$/, "bd"));
    if (!bd) continue;
    let bank; try { bank = toBank(parseHD(await readPSF2File(e.source.psf.reserved, e, inflate)), await readPSF2File(bd.source.psf.reserved, bd, inflate)); } catch (err) { continue; } // no bank
    if (answers(bank)) fit.push({hd: e.path.replace(/^.*\//, ""), bd: bd.path.replace(/^.*\//, ""), bank, lacks});
  }
  return fit.length === 1 ? fit[0] : null;
}

// readRev: 1 = an older reader played this song otherwise (src/import/read-again.js): a held note stopped after one pass
// of its sample (wd.mjs, loop start), or the bank was the wrong one. 2 = its notes stood at another
// pitch in the roll (psx/vab.mjs rootOfSample, and a sample's own rate).
export async function ps2Song(files, miniSource, {inflate = null} = {}) {
  const warnings = [];
  const ini = await readIni(files, miniSource, inflate);
  if (ini) {
    const sName = iniArg(ini, "-s"), hName = iniArg(ini, "-h"), bName = iniArg(ini, "-b");
    if (sName) {
      const sqBytes = await readNamed(files, sName, inflate);
      if (!sqBytes) throw new Error(`psf2.ini names -s=${sName} but no such file is in this image`);
      const seq = parseSQ(sqBytes);
      let bank = null;
      if (hName) {
        const hdBytes = await readNamed(files, hName, inflate);
        if (hdBytes) {
          const hd = parseHD(hdBytes);
          const bdBytes = bName ? await readNamed(files, bName, inflate) : null;
          if (!bdBytes) warnings.push(`psf2.ini names -h=${hName} but -b=${bName || "(none)"} did not resolve to a file: sample bank has no audio bytes`);
          bank = toBank(hd, bdBytes);
        } else warnings.push(`psf2.ini names -h=${hName} but no such file is in this image`);
      }
      let result = seqNotes(seq, {vab: bank}), readRev = 0, hd = hName, bd = bName;
      const other = bank ? await bankOfNotes(files, {hd: hName, bank}, result.notes, inflate) : null;
      if (other) {
        warnings.push(`bank: psf2.ini names ${hName}, but ${hName} has no program ${other.lacks.join(", ")}; ${other.hd}, the only bank of the set that answers every note, is used`);
        ({hd, bd, bank} = other); readRev = 1;
        result = seqNotes(parseSQ(sqBytes), {vab: bank});
      }
      // PS2 capture v2 (tools/psx/notes.mjs makeMidi): the ini's -r/-d are
      // sq.irx's effect mode and depth — it hands them to libsd as the
      // effect mode and EVOL L/R (disassembly, NIGHT-ROLL.md "PS2 capture v2")
      const num = flag => { const v = iniArg(ini, flag); return v != null && /^-?\d+$/.test(v) ? +v : null; };
      result.ps2 = {kind: "sq", reverb: {mode: num("-r"), depth: num("-d")}};
      (result.seq.warnings || (result.seq.warnings = [])).push(...warnings);
      return {kind: "sq", result, bank, renderable: !!bank, why: bank ? null : "no HD/BD bank in this image", readRev: result.repitched ? 2 : readRev, warnings, source: {sq: sName, hd, bd}};
    }
  }
  // Square Enix's own driver (see module header): a mini carrying a ".bgm"
  // names the sequence directly, no ini needed — the paired ".wd" bank is
  // found by extension too (usually exactly one per merged mini+lib set; if
  // more than one turns up, the one whose own header id matches the BGM's
  // assocWDID wins).
  for (const [path, entry] of files) {
    if (/\.bgm$/i.test(path)) {
      const bgmBytes = await readPSF2File(entry.source.psf.reserved, entry, inflate);
      const seq = parseBGM(bgmBytes);
      const wdCandidates = [...files.values()].filter(e => /\.wd$/i.test(e.path));
      let bank = null, wdName = null;
      if (!wdCandidates.length) {
        warnings.push(`this BGM names WD id ${seq.assocWDID} but no .wd file is in this image: sample bank has no audio bytes`);
      } else {
        let chosen = wdCandidates[0];
        if (wdCandidates.length > 1) {
          let matched = null;
          for (const c of wdCandidates) {
            const b = await readPSF2File(c.source.psf.reserved, c, inflate);
            if (b.length >= 4 && new DataView(b.buffer, b.byteOffset, b.byteLength).getUint16(2, true) === seq.assocWDID) { matched = c; break; }
          }
          chosen = matched || chosen;
          if (!matched) warnings.push(`${wdCandidates.length} .wd files in this image, none named WD id ${seq.assocWDID}: using ${chosen.path}`);
        }
        const wdBytes = await readPSF2File(chosen.source.psf.reserved, chosen, inflate);
        const wd = parseWD(wdBytes);
        if (wd.id !== seq.assocWDID) warnings.push(`this BGM names WD id ${seq.assocWDID}; ${chosen.path} is WD id ${wd.id} (used anyway: the only/best match in this image)`);
        bank = wdToBank(wd);
        wdName = chosen.path;
      }
      const result = bgmNotes(seq, {vab: bank});
      result.ps2 = {kind: "bgm"};
      (result.seq.warnings || (result.seq.warnings = [])).push(...warnings);
      return {kind: "bgm", result, bank, renderable: !!bank, why: bank ? null : "no WD bank in this image", readRev: result.repitched ? 2 : bank && result.notes.some(n => tonesFor(bank, n.program, n.key).some(t => bank.vags[t.vag].loop > 0)) ? 1 : 0, warnings, source: {bgm: entry.path, wd: wdName}};
    }
  }
  throw new Error("no PS2 sequence data found in this image — a driver Night Roll cannot read yet");
}
