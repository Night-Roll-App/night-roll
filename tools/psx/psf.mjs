// PSF container (Corlett): header, zlib'd PS-X EXE, [TAG] block. This does
// NOT play a PSF — that needs an R3000 + SPU (RESEARCH.md §5). It gets the
// EXE out and scans it for SEQ/VAB data, which libsnd-based games carry
// verbatim in RAM; those feed the SEQ pipeline with no emulation at all.
// No top-level node import: the browser dynamic-imports this file like the
// NSF modules and inflates with DecompressionStream("deflate") instead.
import { psfTagCredit } from "../credit.mjs";
export { CREDIT_V, cleanCredit, psfFileCredit } from "../credit.mjs"; // as tools/nsf/nsf.mjs; psfFileCredit reads a library's credit for a song with none

export function isPSF(buf) {
  const d = new Uint8Array(buf);
  return d.length >= 16 && d[0] === 0x50 && d[1] === 0x53 && d[2] === 0x46; // "PSF"
}

export function parsePSF(buf) {
  const d = new Uint8Array(buf);
  if (!isPSF(d)) throw new Error("not a PSF file");
  const u32 = o => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const reservedSize = u32(4), programSize = u32(8), crc = u32(12);
  const program = d.subarray(16 + reservedSize, 16 + reservedSize + programSize);
  const tags = {};
  let credit = ""; // this song's composer credit: composer= then artist= (tools/credit.mjs)
  const tagAt = 16 + reservedSize + programSize;
  if (d.length >= tagAt + 5 && String.fromCharCode(...d.subarray(tagAt, tagAt + 5)) === "[TAG]") {
    const text = new TextDecoder("utf-8").decode(d.subarray(tagAt + 5));
    for (const line of text.split("\n")) {
      const i = line.indexOf("=");
      if (i < 0) continue;
      const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
      tags[k] = k in tags ? tags[k] + "\n" + v : v; // repeated keys = multi-line
    }
    credit = psfTagCredit(d.subarray(tagAt + 5));
  }
  const libs = Object.keys(tags).filter(k => /^_lib\d*$/.test(k)).sort().map(k => tags[k]);
  return {
    version: d[3], // 0x01 PS1, 0x02 PS2, others: RESEARCH.md §5
    reserved: d.subarray(16, 16 + reservedSize),
    program, programSize, crc, crcOk: crc32(program) === crc,
    tags, libs, credit,
  };
}

// PSF1 program -> PS-X EXE header fields + text bytes
export function parseExe(bytes) {
  const d = new Uint8Array(bytes);
  if (String.fromCharCode(...d.subarray(0, 8)) !== "PS-X EXE") throw new Error("PSF program is not a PS-X EXE");
  const u32 = o => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  let region = "";
  for (let i = 0x4C; i < 0x800 && d[i]; i++) region += String.fromCharCode(d[i]);
  // A ripper's tool can leave the header's size as it was and append the song's bank after it (#3700): data past the
  // stated size is loaded with the rest (past: how much), zeros there are padding and are not.
  let size = u32(0x1C), end = d.length;
  while (end > 0x800 + size && !d[end - 1]) end--;
  const past = Math.max(0, end - 0x800 - size);
  size += past;
  return {pc: u32(0x10), gp: u32(0x14), textStart: u32(0x18), textSize: size, past, sp: u32(0x30), region, text: d.subarray(0x800, 0x800 + size)};
}

// inflate: (Uint8Array zlib stream) -> Uint8Array | Promise<Uint8Array>;
// defaults to Node's zlib, loaded only when needed
export async function inflatePSF(psf, inflate = null) {
  if (!inflate) { const z = await import("node:zlib"); inflate = b => z.inflateSync(b); }
  return new Uint8Array(await inflate(psf.program));
}

// minipsf → psflib chain (Corlett §"PSF1 libraries", checked against the
// FF7 set): load `_lib` first — recursively, it sets PC and SP — then this
// file's own EXE on top, then `_lib2`..`_libN` in order. readLib(name) ->
// bytes | Promise<bytes> for a lib named in a tag (the name is relative to
// the minipsf's own directory; the caller resolves that). Returns the
// executables in load order: [{name, psf, exe}].
export async function loadPSFChain(bytes, readLib, {name = "", inflate = null, seen = new Set()} = {}) {
  const psf = parsePSF(bytes);
  if (psf.version !== 1) throw new Error(`PSF version 0x${psf.version.toString(16)} is not PS1`);
  const key = name.toLowerCase();
  if (seen.has(key)) throw new Error(`_lib cycle at ${name}`);
  seen.add(key);
  const out = [];
  const lib = async n => {
    const b = await readLib(n);
    if (!b) throw new Error(`missing library ${n} (named by ${name || "the minipsf"}'s _lib tag)`);
    return loadPSFChain(b, readLib, {name: n, inflate, seen});
  };
  if (psf.libs[0]) out.push(...await lib(psf.libs[0]));
  out.push({name, psf, exe: await inflatePSF(psf, inflate)});
  for (const n of psf.libs.slice(1)) out.push(...await lib(n));
  return out;
}

// Overlay PS-X EXEs into a 2 MiB RAM image by their text start/size
// (never relocated). PC/SP come from the first executable loaded — the
// lib's; a minipsf's own header carries placeholders (FF7: PC 0x80010000
// in every mini, the driver's real entry 0x800110C0 in the lib).
export const RAM_SIZE = 0x200000;
export function assembleRam(chain) {
  const ram = new Uint8Array(RAM_SIZE);
  const ranges = [];
  let pc = null, sp = null, gp = null, region = "";
  for (const {name, exe} of chain) {
    const h = parseExe(exe);
    const start = h.textStart & 0x1FFFFF;
    if (start + h.textSize > RAM_SIZE) throw new Error(`${name || "PSF"}: text 0x${h.textStart.toString(16)}+0x${h.textSize.toString(16)} does not fit in RAM`);
    ram.set(h.text.subarray(0, h.textSize), start);
    ranges.push({name, start: h.textStart >>> 0, size: h.textSize, ...(h.past ? {past: h.past} : {})});
    if (pc === null) { pc = h.pc; sp = h.sp; gp = h.gp; region = h.region; }
  }
  return {ram, pc, sp, gp, region, ranges};
}

// offsets of every "pQES" (SEQ/SEP) and "pBAV" (VAB) in a byte range
export function scanMagic(bytes) {
  const d = new Uint8Array(bytes);
  const seq = [], vab = [];
  for (let i = 0; i + 4 <= d.length; i++) {
    if (d[i] !== 0x70) continue;
    if (d[i + 1] === 0x51 && d[i + 2] === 0x45 && d[i + 3] === 0x53) seq.push(i);
    else if (d[i + 1] === 0x42 && d[i + 2] === 0x41 && d[i + 3] === 0x56) vab.push(i);
  }
  return {seq, vab};
}

let TABLE = null;
export function crc32(bytes) {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      TABLE[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export { libKey, libLookup } from "../libname.mjs"; // shared _lib tag resolution (exact, case, loose)
