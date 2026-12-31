// Sony VAB sound bank: header (VH) -> program/tone tables, body (VB) ->
// SPU-ADPCM samples. Layouts in tools/psx/RESEARCH.md §3. Little-endian.
// The header is enough for pitch bookkeeping (center note per tone); the
// body is decoded for root-pitch estimation now and WebAudio playback later.

export function isVAB(buf) {
  const d = new Uint8Array(buf);
  return d.length >= 0x20 && d[0] === 0x70 && d[1] === 0x42 && d[2] === 0x41 && d[3] === 0x56; // "pBAV"
}

// vh: a .VH or a whole .VAB; vb: the .VB body when split.
export function parseVAB(vh, vb = null) {
  const d = new Uint8Array(vh);
  if (!isVAB(d)) throw new Error("not a VAB header (no pBAV magic)");
  const u16 = o => d[o] | (d[o + 1] << 8);
  const u32 = o => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const numPrograms = u16(0x12), numTones = u16(0x14), numVags = u16(0x16);
  const warnings = [];
  const programs = new Array(128).fill(null);
  let block = 0;
  for (let slot = 0; slot < 128; slot++) {
    const pa = 0x20 + slot * 16;
    const count = d[pa];
    if (!count) continue;
    // one 512-byte tone block per NON-EMPTY program, in slot order
    if (block >= numPrograms) { warnings.push(`program ${slot} has tones but the header counts only ${numPrograms} programs`); break; }
    const base = 0x820 + block++ * 0x200;
    if (base + 0x200 > d.length) { warnings.push("tone table runs past the header"); break; }
    const tones = [];
    for (let t = 0; t < Math.min(count, 16); t++) {
      const o = base + t * 32;
      tones.push({
        index: t,
        prior: d[o], mode: d[o + 1], vol: d[o + 2], pan: d[o + 3],
        center: d[o + 4], shift: d[o + 5], min: d[o + 6], max: d[o + 7],
        vibW: d[o + 8], vibT: d[o + 9], porW: d[o + 10], porT: d[o + 11],
        pbmin: d[o + 12], pbmax: d[o + 13],
        adsr1: u16(o + 16), adsr2: u16(o + 18),
        prog: u16(o + 20), vag: u16(o + 22), // vag is 1-based; 0 = none
      });
    }
    programs[slot] = {index: slot, tones, mvol: d[pa + 1], prior: d[pa + 2], mode: d[pa + 3], mpan: d[pa + 4], attr: u16(pa + 6)};
  }
  const vagTable = 0x820 + numPrograms * 0x200;
  const headerSize = vagTable + 0x200;
  const vags = [null]; // 1-based like the tone's vag field
  let off = 0;
  for (let i = 1; i <= Math.min(numVags, 255); i++) {
    const size = u16(vagTable + i * 2) * 8; // table stores size >> 3
    vags.push({index: i, offset: off, size});
    off += size;
  }
  const body = vb ? new Uint8Array(vb) : d.length > headerSize ? d.subarray(headerSize) : null;
  if (body && off > body.length) warnings.push(`VAG table wants ${off} body bytes, body has ${body.length}`);
  return {
    version: u32(4), vabId: u32(8), totalSize: u32(0x0C),
    numPrograms, numTones, numVags, masterVol: d[0x18], masterPan: d[0x19],
    programs, vags, body, headerSize, warnings, _pcm: new Map(),
  };
}

// The first "pBAV" in `offsets` whose header is a bank's (version <= 7, at
// most 128 programs, at most 254 samples) -> {offset, vab, skipped:
// [{offset, why}]} | null. The magic alone is not a bank: Breath of Fire's
// images start with a file directory whose entry for the bank holds the
// letters "pBAV" ahead of a version word 0x2E2E0006.
export function firstVAB(ram, offsets) {
  const skipped = [];
  for (const o of offsets) {
    const d = ram.subarray(o);
    if (!isVAB(d)) { skipped.push({offset: o, why: "no pBAV header"}); continue; }
    const version = (d[4] | (d[5] << 8) | (d[6] << 16) | (d[7] << 24)) >>> 0;
    const programs = d[0x12] | (d[0x13] << 8), vags = d[0x16] | (d[0x17] << 8);
    if (version > 7 || programs > 128 || vags > 254) { skipped.push({offset: o, why: `version ${version.toString(16)}, ${programs} programs, ${vags} samples: not a bank header`}); continue; }
    return {offset: o, vab: parseVAB(d), skipped};
  }
  return skipped.length ? {offset: null, vab: null, skipped} : null;
}

// Every "pBAV" in `offsets` that is a bank's header -> [{offset, vab}]
export function allVAB(ram, offsets) {
  return offsets.map(o => firstVAB(ram, [o])).filter(f => f && f.vab).map(f => ({offset: f.offset, vab: f.vab}));
}

// Does a VB body start at `base`? Every sample's 16-byte frames carry a valid
// header (shift <= 12, filter <= 4), its last frame has the end flag, and the
// body is not all zero. -> number of samples whose first frame is 16 zero
// bytes (Sony's tools open each sample with one), or -1 when it does not fit.
export function vbScore(ram, base, vags) {
  let zeroFirst = 0, any = false;
  const ok = vags.filter(v => v && v.size && v.size % 16 === 0);
  // end flags first: one byte per sample rejects almost every offset (the scan runs per song)
  for (const v of ok) { const e = base + v.offset + v.size; if (base + v.offset < 0 || e > ram.length || !(ram[e - 15] & 1)) return -1; }
  for (const v of ok) {
    const s = base + v.offset, e = s + v.size;
    for (let f = s; f < e; f += 16) { const h = ram[f]; if ((h & 15) > 12 || (h >> 4) > 4) return -1; }
    let z = true;
    for (let i = s; i < s + 16; i++) if (ram[i]) { z = false; break; }
    if (z) zeroFirst++;
    if (!any) for (let i = s; i < e; i++) if (ram[i]) { any = true; break; }
  }
  return any ? zeroFirst : -1;
}

// How many of the bank's samples fit when its body starts at `base`: a sample
// fits when its first frame is a frame that is no end (the frame before it
// ended the last sample) and its last frame is one (header in range, flags
// below 8, end flag set; one byte pair in 250 looks like that by chance).
// Unlike vbScore one odd sample does not reject the place: real banks hold a
// sample whose table size runs past its end flag, or one the game cut.
// -> {fit, zero: samples opening on a zero frame}
export function vbFit(ram, base, vags) {
  let fit = 0, zero = 0;
  for (const v of vags) {
    const s = base + v.offset, l = s + v.size - 16;
    if (s < 0 || l + 16 > ram.length) continue;
    const f = ram[l + 1];
    if (!(f & 1) || f > 7 || (ram[l] & 15) > 12 || ram[l] >> 4 > 4) continue;
    if (v.size > 16 && ((ram[s + 1] & 1) || ram[s + 1] > 7 || (ram[s] & 15) > 12 || ram[s] >> 4 > 4)) continue;
    fit++;
    let z = true;
    for (let i = s; i < s + 16; i++) if (ram[i]) { z = false; break; }
    if (z) zero++;
  }
  return {fit, zero};
}

// Where the bank's samples (VB) are in a RAM image. Sony's lib uploads the
// VB from wherever the game loaded it, so it need not follow the header:
// Resident Evil's minis keep the header at +0x6488 and the samples at
// 0x801A0000, Crash 2's lib leaves other data after the header, and most rips
// load the .VH and the .VB to round addresses of their own. In order:
//   1. right after the header, when every sample fits there;
//   2. the place the rip states: a word holding the header's address, the next
//      word the body's (the play stub's two parameters; the low two bits of a
//      DMA address do not count);
//   3. the 16-byte-aligned offset where every frame of every sample fits
//      (most samples opening on a zero frame, then the first);
//   4. the offset where most samples fit (vbFit): 16-byte steps through the
//      image, and 4-byte steps in the 64 bytes after the header (a rip that
//      kept the body's size word between the two). At least four samples
//      must fit, and three in four of them; a smaller bank stays after its
//      header when sample data starts there.
// -> {offset, adjacent: bool, how} | null when nothing in the image fits.
export function findVB(ram, headerAt, vab) {
  const adj = headerAt + vab.headerSize, vags = vab.vags.filter(v => v && v.size && v.size % 16 === 0);
  if (vbScore(ram, adj, vab.vags) >= 0) return {offset: adj, adjacent: true};
  const enough = fit => fit > 0 && fit >= vags.length * 0.75;
  const stated = wordsNaming(ram, headerAt).map(o => u32At(ram, o + 4)).filter(w => w >>> 24 === 0x80 && (w & 0xFFFFFF) < ram.length).map(w => w & 0x1FFFFC);
  // a bank of a few samples, cut short by the ripper, may hold no end flag at all: its place is stated, that is enough when sample data starts there
  const data = o => vags.length && (ram[o] & 15) <= 12 && ram[o] >> 4 <= 4 && ram[o + 1] < 8 && ram.subarray(o, o + vags[0].size).some(x => x);
  for (const o of stated) if (enough(vbFit(ram, o, vags).fit) || (vags.length < 4 && data(o))) return {offset: o, adjacent: false, how: "stated"};
  let best = null, bestScore = -1;
  for (let b = 0; b + 16 <= ram.length; b += 16) {
    const s = vbScore(ram, b, vab.vags);
    // a body one frame early or late also passes when the samples end on two end frames: the start frames tell
    const r = s < 0 ? null : vbFit(ram, b, vags), rank = r ? r.fit * 256 + s : -1;
    if (rank > bestScore) { best = b; bestScore = rank; }
  }
  if (best != null) return {offset: best, adjacent: false, how: "every sample"};
  let top = {fit: 3, zero: 0};
  const look = o => { const r = vbFit(ram, o, vags); if (r.fit > top.fit || (r.fit === top.fit && r.zero > top.zero)) { top = r; best = o; } };
  for (let o = adj; o <= adj + 64; o += 4) look(o);
  for (let o = 0; o + 16 <= ram.length; o += 16) look(o);
  if (best != null && enough(top.fit)) return {offset: best, adjacent: false, how: `${top.fit} of ${vags.length} samples`};
  return vags.length < 4 && data(adj) ? {offset: adj, adjacent: true} : null; // too few samples to be sure of: where Sony's own file has them
}

// The one place in the image where every one of these samples stands whole: ADPCM blocks from its first to its last, the
// end flag on the last (Sony's own files: on the last two) and on no other, and a sound in it. Two places, or none: null.
export function findPlayedVB(ram, vags) {
  const whole = (b, v) => {
    const s = b + v.offset, l = s + v.size - 16;
    if (l + 16 > ram.length || !(ram[l + 1] & 1)) return false;
    let sound = false;
    for (let o = s; o <= l; o += 16) {
      if (ram[o] >> 4 > 4 || (ram[o] & 15) > 12 || ram[o + 1] > 7 || (o < l - 16 && ram[o + 1] & 1)) return false;
      if (!sound) for (let i = o + 2; i < o + 16; i++) if (ram[i]) { sound = true; break; }
    }
    return sound;
  };
  let at = null;
  if (vags.length) for (let b = 0; b + 16 <= ram.length; b += 16) if (vags.every(v => whole(b, v))) { if (at != null) return null; at = b; }
  return at;
}
const u32At = (d, o) => o + 4 <= d.length ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0 : 0;
// the word-aligned places in the image that hold the address of `offset` (KSEG0): a rip's parameters, or the game's own table
export function wordsNaming(ram, offset) {
  const out = [], a = offset & 255, b = (offset >> 8) & 255, c = (offset >> 16) & 255;
  for (let o = 0; o + 4 <= ram.length; o += 4) if (ram[o + 3] === 0x80 && ram[o + 2] === c && ram[o + 1] === b && ram[o] === a) out.push(o);
  return out;
}

// tones of `program` that answer to `key` (layers overlap); [] if none
export function tonesFor(vab, program, key) {
  const p = vab.programs[program];
  return p ? p.tones.filter(t => t.vag > 0 && key >= t.min && key <= t.max) : [];
}

// SPU-ADPCM -> 16-bit PCM. Stops at the block carrying the end flag (bit 0),
// as the SPU does; loop points come back as sample indices.
const K0 = [0, 60, 115, 98, 122], K1 = [0, 0, -52, -55, -60];
export function decodeAdpcm(bytes, offset = 0, length = bytes.length - offset) {
  const blocks = Math.floor(length / 16);
  const pcm = new Int16Array(blocks * 28);
  let old = 0, older = 0, n = 0, loopStart = null, loopEnd = null, oneShot = true;
  for (let b = 0; b < blocks; b++) {
    const o = offset + b * 16;
    const shift = Math.min(bytes[o] & 0x0F, 12), filter = Math.min(bytes[o] >> 4, 4), flags = bytes[o + 1];
    if (flags & 4) loopStart = n;
    for (let i = 0; i < 28; i++) {
      const nib = (bytes[o + 2 + (i >> 1)] >> ((i & 1) * 4)) & 0x0F;
      let s = ((nib << 28) >> 28) * (1 << 12) >> shift; // sign-extend, then scale
      s += (old * K0[filter] + older * K1[filter] + 32) >> 6;
      s = s > 32767 ? 32767 : s < -32768 ? -32768 : s;
      older = old; old = s;
      pcm[n++] = s;
    }
    if (flags & 1) { loopEnd = n; oneShot = !(flags & 2); break; }
  }
  return {pcm: n === pcm.length ? pcm : pcm.subarray(0, n), loopStart, loopEnd, oneShot};
}

// loop: the place a bank's own table states, in bytes from the sample's start (ps2/wd.mjs), for a sample that repeats
// and has no start flag. Outside the sample: its start, where the chip's key-on leaves the loop register.
export function tableLoop(dec, v) {
  if (dec && v.loop != null && !dec.oneShot && dec.loopStart == null) { const at = Math.floor(v.loop / 16) * 28; dec.loopStart = at < dec.loopEnd ? at : 0; }
  return dec;
}

export function vagPcm(vab, vagIndex) {
  if (vab._pcm.has(vagIndex)) return vab._pcm.get(vagIndex);
  const v = vab.vags[vagIndex];
  const out = v && vab.body && v.offset + v.size <= vab.body.length
    ? decodeAdpcm(vab.body, v.offset, v.size) : null;
  tableLoop(out, v);
  vab._pcm.set(vagIndex, out);
  return out;
}

// Root pitch of a sample by normalized autocorrelation: the note it sounds
// at 44100 Hz (SPU pitch 0x1000). Short looped instrument samples (one or
// two periods long) are tiled from their loop region first. null when no
// period stands out (drums, noise, silence) — callers then assume C4 and say
// so, rather than invent a pitch.
export const estimateRoot = (decoded, sampleRate = 44100) => rootOfSample(decoded, sampleRate).root;
// → {root, was}: was = what readers before revision 3 of the PlayStation (2 of the PlayStation 2) answered, so that the
// songs they wrote otherwise can be told from the ones they had right (notes.mjs seqNotes, src/import/read-again.js)
export function rootOfSample(decoded, sampleRate = 44100) {
  const none = {root: null, was: null};
  if (!decoded || !decoded.pcm.length) return none;
  let x = decoded.pcm;
  let first = 0;
  while (first < x.length && x[first] === 0) first++;
  x = x.subarray(first);
  if (decoded.loopStart != null && decoded.loopEnd != null && !decoded.oneShot && x.length < 4096) {
    const ls = Math.max(0, decoded.loopStart - first), le = decoded.loopEnd - first;
    if (le > ls) {
      const tiled = new Int16Array(4096);
      for (let i = 0; i < tiled.length; i++) tiled[i] = i < le ? x[i] : x[ls + ((i - ls) % (le - ls))];
      x = tiled;
    }
  }
  const maxLag = Math.min(1600, Math.floor(x.length / 2)); // ≥ 27.5 Hz
  const minLag = 20;                                        // ≤ 2205 Hz
  if (maxLag <= minLag) return none;
  const W = Math.min(2048, x.length - maxLag);
  const f = new Float64Array(W + maxLag);
  let mean = 0;
  for (let i = 0; i < f.length; i++) mean += x[i];
  mean /= f.length;
  for (let i = 0; i < f.length; i++) f[i] = x[i] - mean;
  let e0 = 0;
  for (let i = 0; i < W; i++) e0 += f[i] * f[i];
  if (e0 < 1) return none;
  const r = new Float64Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0, e1 = 0;
    for (let i = 0; i < W; i++) { s += f[i] * f[i + lag]; e1 += f[i + lag] * f[i + lag]; }
    r[lag] = e1 > 0 ? s / Math.sqrt(e0 * e1) : 0;
  }
  // A wave is always like itself a moment later. A smooth low one still is at minLag, on its way down from lag 0: that
  // was taken for a peak, and a bass stood in the roll at 2205 Hz, octaves too high. So the search starts where the
  // likeness first ends (or, in a sample that drifts and never gets there, where it first rises again).
  let start = 1;
  while (start <= maxLag && r[start] > 0) start++;
  if (start > maxLag) for (start = minLag; start <= maxLag && r[start] <= r[start - 1];) start++;
  const pick = (from, edge) => {
    let best = 0;
    for (let lag = from; lag <= maxLag; lag++) if (r[lag] > best) best = r[lag];
    if (best < 0.5) return null;
    // first lag that is a local max near the global max: guards the octave-
    // down error (2x period correlates as well as 1x)
    let lag = from;
    for (; lag <= maxLag; lag++) if (r[lag] >= 0.9 * best && (r[lag] >= r[lag - 1] || (edge && lag === from)) && r[lag] >= (r[lag + 1] || 0)) break;
    if (lag > maxLag) return null;
    let refined = lag;
    if (lag > minLag && lag < maxLag) { // parabolic peak
      const a = r[lag - 1], b = r[lag], c = r[lag + 1], den = a - 2 * b + c;
      if (den !== 0) refined = lag + 0.5 * (a - c) / den;
    }
    const hz = sampleRate / refined;
    const exact = 69 + 12 * Math.log2(hz / 440);
    const midi = Math.round(exact);
    return {midi, cents: Math.round((exact - midi) * 100), hz: Math.round(hz * 100) / 100, confidence: Math.round(best * 100) / 100};
  };
  return {root: pick(Math.max(minLag, start), false), was: pick(minLag, true)};
}

// standalone .VAG (a VB sample with a 48-byte big-endian header)
export function parseVAG(buf) {
  const d = new Uint8Array(buf);
  if (String.fromCharCode(d[0], d[1], d[2], d[3]) !== "VAGp") throw new Error("not a VAG file");
  const u32 = o => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  let name = "";
  for (let i = 0x20; i < 0x30 && d[i]; i++) name += String.fromCharCode(d[i]);
  return {version: u32(4), size: u32(0x0C), sampleRate: u32(0x10), name, data: d.subarray(0x30)};
}
