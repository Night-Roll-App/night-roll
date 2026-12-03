// Square's second PS1 sound driver: "smds" sequences over "dwds"/"wds "
// sample banks (tools/psx/wds.mjs) — Final Fantasy Tactics, Xenogears.
// Layout and op table from VGMTrans's FFT format (src/main/formats/FFT/,
// zlib licence; read as documentation — the reader is written fresh, the
// only literal carried over is the note-length table, data of the format),
// checked against every song of both games
// (docs/plans/2026-12-02-ps1-square-smds.md).
//   header: magic 0x00; block size u16 0x08; track count u8 0x14; drum
//   entries u8 0x15; bank number u16 0x16 (the wds bank the song plays);
//   title offset u16 0x1E; drum table offset u16 0x20; track offsets u16 ×
//   count from 0x22, relative to the block. Clock: 48 ticks a quarter.
//   A note is an op below 0x80 (its velocity) then one byte d: degree d / 19,
//   length SMDS_LENGTHS[d % 19] (0: one more byte holds it); key = octave × 12 +
//   degree. The track's sounding note ends where the next note or rest
//   starts; 0x81 ties more time onto it.
//   Drum table: `count` entries of 5 bytes {trigger key, record, key it
//   plays, volume, pan}; in drum mode (0xAE) a note plays the entry its key
//   names (checked on Xenogears: the keys the drum-mode notes use are the
//   entries' first bytes). Final Fantasy Tactics has no entries.
// -> the shape akao.mjs's akaoNotes returns ({notes, channels, programs,
// bends, seq, source, vab}), so notes.mjs and spu-render.mjs run unchanged.
import { unrollTrackLoops } from "./akao.mjs";
import { adsrRecord } from "./instr.mjs";

export const SMDS_PPQ = 48;
export const SMDS_LENGTHS = [0, 192, 144, 96, 72, 64, 48, 36, 32, 24, 18, 16, 12, 9, 8, 6, 4, 3, 2];
// operand bytes per op. 0xB3, 0xDA and 0xE6 are not in VGMTrans's table:
// zero operands, from the bytes after them in all 12 uses (every one is
// followed by a well-formed op: `B3 BB FC 00 0E C2 37`, `DA E4 05 14 00`,
// `E6 AC 34`)
export const SMDS_OPLEN = {
  0x80: 1, 0x81: 1, 0x90: 0, 0x91: 0, 0x94: 1, 0x95: 0, 0x96: 0, 0x97: 2, 0x98: 1, 0x99: 0, 0x9A: 0, 0x9C: 3,
  0xA0: 1, 0xA2: 2, 0xA9: 1, 0xAC: 1, 0xAD: 1, 0xAE: 0, 0xAF: 0, 0xB0: 0, 0xB1: 0, 0xB2: 0, 0xB3: 0, 0xB8: 3,
  0xBA: 0, 0xBB: 0, 0xC0: 0, 0xC2: 1, 0xC3: 1, 0xC4: 1, 0xC5: 1, 0xC6: 1, 0xC7: 2, 0xC8: 1, 0xC9: 1, 0xCA: 1,
  0xD0: 1, 0xD1: 1, 0xD2: 1, 0xD4: 2, 0xD6: 1, 0xD7: 1, 0xD8: 3, 0xD9: 3, 0xDA: 0, 0xDB: 0,
  0xE0: 1, 0xE1: 1, 0xE2: 2, 0xE3: 1, 0xE4: 3, 0xE5: 3, 0xE6: 0, 0xE7: 0, 0xE8: 1, 0xE9: 1, 0xEA: 2,
  0xEB: 1, 0xEC: 3, 0xED: 3, 0xEF: 0, 0xF8: 3, 0xF9: 2, 0xFB: 1, 0xFC: 2, 0xFD: 1, 0xFE: 1,
};
// ops whose length is known and whose effect Night Roll does not model yet
// (vibrato, volume/pan wobble, and those VGMTrans leaves unnamed): counted
// in one capture warning
const UNMODELLED = new Set([0x9C, 0xA9, 0xAD, 0xB2, 0xB3, 0xB8, 0xC3, 0xC6, 0xC7, 0xC8, 0xD0, 0xD1, 0xD2, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xDB,
  0xE1, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE9, 0xEB, 0xEC, 0xED, 0xEF, 0xF8, 0xF9, 0xFB, 0xFC, 0xFD]);

const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const s8 = b => (b << 24) >> 24;
// BPM = value × 256 / 218 (VGMTrans; two passes match the tag lengths)
export const smdsBpm = v => v * 256 / 218;

// the header at `o` if it has the shape, else null
export function smdsLayout(buf, o = 0) {
  const d = new Uint8Array(buf);
  if (o + 0x24 > d.length || d[o] !== 0x73 || d[o + 1] !== 0x6D || d[o + 2] !== 0x64 || d[o + 3] !== 0x73) return null;
  const size = u16(d, o + 8), count = d[o + 0x14];
  if (count < 1 || count > 48 || size < 0x22 + 2 * count || o + size > d.length) return null;
  const title = u16(d, o + 0x1E), drumAt = u16(d, o + 0x20);
  const tracks = [];
  for (let t = 0; t < count; t++) tracks.push(u16(d, o + 0x22 + 2 * t));
  if (tracks.some((x, i) => x >= size || x < 0x22 + 2 * count || (i && x < tracks[i - 1]))) return null;
  if (title >= size || drumAt >= size || title > tracks[0] || drumAt > tracks[0]) return null;
  return {size, count, drums: d[o + 0x15], bank: u16(d, o + 0x16), title, drumAt, tracks};
}

// -> {found: [offsets], skipped: [offsets that have the magic, not the shape]}
export function scanSMDS(bytes) {
  const d = new Uint8Array(bytes), found = [], skipped = [];
  for (let o = 0; o + 4 <= d.length; o++) {
    if (d[o] !== 0x73 || d[o + 1] !== 0x6D || d[o + 2] !== 0x64 || d[o + 3] !== 0x73) continue;
    (smdsLayout(d, o) ? found : skipped).push(o);
  }
  return {found, skipped};
}

// Which block a rip plays (pickAKAO's rule, no game names): the one inside
// the song's own file; else the only one; else the first, said so.
// -> {offset, how} | null
export function pickSMDS(ram, ranges, fileName) {
  const {found} = scanSMDS(ram);
  if (!found.length) return null;
  const own = (ranges || []).find(r => r.name === fileName);
  if (own) {
    const lo = own.start & 0x1FFFFF, hi = lo + own.size;
    const inOwn = found.filter(o => o >= lo && o < hi);
    if (inOwn.length === 1) return {offset: inOwn[0], how: "the song's own file"};
    if (inOwn.length) return {offset: inOwn[0], how: `the first of ${inOwn.length} blocks in the song's own file`};
  }
  if (found.length === 1) return {offset: found[0], how: "the only block in the image"};
  return {offset: found[0], how: `the first of ${found.length} blocks in the image (the song's file holds none)`};
}

// -> {offset, size, bank, title, header (bytes 0x18-0x1B, unread), drums:
// [{key, record, plays, vol, pan}], tracks: [{offset}] (block-relative),
// bytes (the block)}
export function parseSMDS(buf, off = 0) {
  const d = new Uint8Array(buf);
  const L = smdsLayout(d, off);
  if (!L) throw new Error("not an smds sequence");
  const bytes = d.subarray(off, off + L.size);
  let title = "";
  for (let i = L.title; i < L.drumAt && bytes[i]; i++) title += String.fromCharCode(bytes[i]);
  const drums = [];
  for (let i = 0; i < L.drums && L.drumAt + 5 * i + 5 <= L.size; i++) {
    const o = L.drumAt + 5 * i;
    drums.push({key: bytes[o], record: bytes[o + 1], plays: bytes[o + 2], vol: bytes[o + 3], pan: bytes[o + 4]});
  }
  return {offset: off, size: L.size, bank: L.bank, title: title.trim(), header: [...bytes.subarray(0x18, 0x1C)], drums,
    tracks: L.tracks.map(offset => ({offset})), bytes};
}

// the offset just past the 0x99 that closes the repeat whose body starts at
// `p` (a 0x9A on a repeat's only pass: its end was never reached)
function repeatEnd(d, p) {
  let depth = 0;
  while (p < d.length) {
    const op = d[p++];
    if (op < 0x80) { const x = d[p++]; if (!SMDS_LENGTHS[x % 19]) p++; continue; }
    if (!(op in SMDS_OPLEN)) return null;
    if (op === 0x98) depth++;
    else if (op === 0x99) { if (!depth) return p; depth--; }
    else if (op === 0x90) return null;
    p += SMDS_OPLEN[op];
  }
  return null;
}

// Play one track. -> {notes, tempos, timeSigs, warnings, endTick, loop, unmodelled}
function runTrack(smds, ti, {maxEvents}) {
  const d = smds.bytes, warnings = [], notes = [], tempos = [], timeSigs = [], unmodelled = new Map();
  const where = at => `track ${ti + 1} at 0x${at.toString(16)}`;
  let pc = smds.tracks[ti].offset, tick = 0, octave = 4, events = 0;
  let record = 0, bank = smds.bank, drum = false, slur = false, rev = false;
  let vol = 127, pan = 64, volFade = null, panFade = null;
  let env = {}; // track envelope overrides (0xC2 …), on top of the record's
  const glides = []; // 0xD4: {tick, len, semitones} — the sounding voice slides
  const stack = [];   // repeats: {begin, count, pass, octave, end, endOctave}
  let loopAt = null, loopTick = 0, loopOctave = 4, loop = null;
  let last = null, stop = false;
  const fade = (f, base) => !f ? base : tick >= f.end ? f.to : f.from + (f.to - f.from) * (tick - f.start) / (f.end - f.start);
  const gains = [{tick: 0, level: 1}];
  const level = () => fade(volFade, vol) / 127;
  for (;;) {
    if (pc >= d.length) { warnings.push(`${where(pc)}: ran off the end of the block; track stopped`); break; }
    if (++events > maxEvents) { warnings.push(`track ${ti + 1}: event budget exceeded; a repeat never exits`); break; }
    const at = pc, op = d[pc++];
    if (op < 0x80) {
      const x = d[pc++];
      let len = SMDS_LENGTHS[x % 19];
      if (!len) len = d[pc++];
      const key = octave * 12 + Math.floor(x / 19);
      const n = {tick, endTick: tick + len, ch: ti, key, vel: op, pitch: key, cents: 0, drum: false, tone: null, root: null, pan: Math.round(fade(panFade, pan)), chVol: level(), bank, record};
      if (slur && last && last.endTick === tick && !last.drum) n.lg = true;
      if (drum) {
        const e = smds.drums.find(e => e.key === key);
        if (e) {
          n.drum = true; n.table = true; n.record = e.record;
          n.tone = {instrument: e.record, key: e.plays, vol: e.vol, pan: e.pan};
          n.pan = e.pan; n.chVol = level() * e.vol / 127;
        } else warnings.push(`${where(at)}: drum key ${key} has no drum-table entry; played on the track's program`);
      }
      if (!n.drum) {
        for (const k in env) { n.envOver = {...env}; break; }
      }
      notes.push(n);
      last = n;
      tick += len;
      continue;
    }
    if (!(op in SMDS_OPLEN)) { warnings.push(`${where(at)}: op 0x${op.toString(16)} is not in the table; track stopped`); break; }
    const n = SMDS_OPLEN[op];
    const a = d[pc], b = d[pc + 1];
    pc += n;
    if (UNMODELLED.has(op)) { unmodelled.set(op, (unmodelled.get(op) || 0) + 1); continue; }
    switch (op) {
      case 0x80: tick += a; last = null; break;
      case 0x81: if (last) last.endTick = tick + a; tick += a; break;
      case 0x90:
        stop = true;
        if (loopAt == null) break;
        if (tick > loopTick) loop = {start: loopTick, end: tick};
        else warnings.push(`track ${ti + 1}: a loop with no length; the track ends there`);
        break;
      case 0x91: loopAt = pc; loopTick = tick; loopOctave = octave; break;
      case 0x94: octave = a; break;
      case 0x95: octave++; break;
      case 0x96: octave--; break;
      case 0x97: if (a && b) timeSigs.push({tick, num: a, den: b}); break;
      // count 0 = 256 and length 0 = 256 (here and below) are readings no song exercises
      case 0x98: stack.push({begin: pc, count: a || 256, pass: 1, octave, end: null, endOctave: null}); break;
      case 0x99: {
        const r = stack[stack.length - 1];
        if (!r) { warnings.push(`${where(at)}: repeat end with no repeat; track stopped`); stop = true; break; }
        if (r.end == null) { r.end = pc; r.endOctave = octave; }
        if (r.pass < r.count) { r.pass++; pc = r.begin; octave = r.octave; } else stack.pop();
        break;
      }
      case 0x9A: {
        const r = stack[stack.length - 1];
        if (!r || r.pass < r.count) break;
        const end = r.end != null ? r.end : repeatEnd(d, pc);
        if (end == null) { warnings.push(`${where(at)}: repeat break with no repeat end; ignored`); break; }
        if (r.endOctave != null) octave = r.endOctave;
        pc = end; stack.pop();
        break;
      }
      case 0xA0: tempos.push({tick, bpm: smdsBpm(a)}); break;
      case 0xA2: { // tempo slide: stepped every 6 ticks, as AKAO's 0xE9
        const len = a || 256, to = smdsBpm(b), from = tempos.length ? tempos[tempos.length - 1].bpm : to;
        for (let t = 6; t < len; t += 6) tempos.push({tick: tick + t, bpm: from + (to - from) * t / len});
        tempos.push({tick: tick + len, bpm: to});
        break;
      }
      case 0xAC: record = a; env = {}; break;
      case 0xFE: bank = a; break;
      case 0xAE: drum = true; break;
      case 0xAF: drum = false; break;
      case 0xB0: slur = true; break;
      case 0xB1: slur = false; break;
      case 0xBA: rev = true; break;
      case 0xBB: rev = false; break;
      case 0xC0: env = {}; break;
      case 0xC2: env.ar = a & 0x7F; break;
      case 0xC4: env.sr = a & 0x7F; break;
      case 0xC5: env.rr = a & 31; break;
      case 0xC9: env.dr = a & 15; break;
      case 0xCA: env.sl = a & 15; break;
      case 0xD4: glides.push({tick, len: a || 256, semitones: s8(b)}); break;
      case 0xE0: { const was = level(); vol = a & 0x7F; volFade = null; gains.push({tick, level: was}, {tick, level: level()}); break; }
      case 0xE2: { const len = a || 256, from = fade(volFade, vol); volFade = {start: tick, end: tick + len, from, to: b & 0x7F}; vol = b & 0x7F;
        gains.push({tick, level: from / 127}, {tick: tick + len, level: vol / 127}); break; }
      case 0xE8: pan = a & 0x7F; panFade = null; break;
      case 0xEA: { const len = a || 256; panFade = {start: tick, end: tick + len, from: fade(panFade, pan), to: b & 0x7F}; pan = b & 0x7F; break; }
      default: break;
    }
    if (stop) break;
  }
  // 0xD4 slides the voice that sounds when it comes, or the note that starts
  // on the same tick (both occur: before a note, and between a note and its
  // tie) — AKAO 0xA4's shape: per note, targets relative to its own pitch.
  // Between two notes the tick is the new note's start, so the new note gets it.
  const used = new Set();
  for (const n of notes) {
    if (n.drum) continue;
    const inside = glides.filter(g => g.tick >= n.tick && g.tick < n.endTick);
    if (!inside.length) continue;
    for (const g of inside) used.add(g);
    let cum = 0;
    n.slide = inside.map(g => { cum += g.semitones; return {t: g.tick - n.tick, len: g.len, to: cum}; });
  }
  // a volume slide under a held note: its loudness at each breakpoint,
  // relative to the note's start (the renderer's n.gain)
  gains.sort((x, y) => x.tick - y.tick);
  const levelAt = t => {
    let l = gains[0].level;
    for (let i = 0; i < gains.length; i++) {
      const g = gains[i], nx = gains[i + 1];
      if (g.tick > t) break;
      l = nx && nx.tick > t && nx.tick > g.tick ? g.level + (nx.level - g.level) * (t - g.tick) / (nx.tick - g.tick) : g.level;
    }
    return l;
  };
  for (const n of notes) {
    const inside = gains.filter(g => g.tick > n.tick && g.tick < n.endTick);
    if (!inside.length) continue;
    const l0 = levelAt(n.tick) || 1e-6, v = n.vel / 127;
    n.gain = [{t: 0, l: v}, ...inside.map(g => ({t: g.tick - n.tick, l: v * g.level / l0})), {t: n.endTick - n.tick, l: v * levelAt(n.endTick) / l0}];
  }
  return {notes, tempos, timeSigs, warnings, endTick: tick, loop, unmodelled, reverb: rev, restGlides: glides.length - used.size};
}

// The banks a song can reach: the one its header names first, then every
// other accepted bank in the image (0xFE switches among them) by number.
// banks: [wds.mjs parseWDS results]. -> [parse results] in program-slot order
export function bankOrder(smds, banks) {
  const own = banks.filter(b => b.bank === smds.bank);
  const rest = banks.filter(b => b.bank !== smds.bank).sort((a, b) => a.bank - b.bank || a.offset - b.offset);
  const seen = new Set(), out = [];
  for (const b of [...own, ...rest]) if (!seen.has(b.bank)) { seen.add(b.bank); out.push(b); }
  return out;
}

// smds: parseSMDS; banks: the order bankOrder gives; vab: wds.mjs wdsToBank of
// those banks (null: notes only). -> the akaoNotes shape
export function smdsNotes(smds, {banks = [], vab = null, maxEvents = 200000} = {}) {
  const runs = smds.tracks.map((_, i) => runTrack(smds, i, {maxEvents}));
  const warnings = [`smds sequence "${smds.title}", bank ${smds.bank}; ${smds.tracks.length} tracks`];
  for (const r of runs) warnings.push(...r.warnings);
  const slot = new Map(banks.map((b, k) => [b.bank, k]));
  const missingBanks = new Set(), missingRecords = new Set();
  // program: the record's slot in the merged bank (wdsToBank: bank slot × 256 + record).
  // A bank the image lacks gets an id past every slot, so no sample answers it.
  const none = Math.max(banks.length, 1) * 256;
  for (const r of runs) for (const n of r.notes) {
    const k = slot.get(n.bank);
    if (k == null) { missingBanks.add(n.bank); n.program = none + n.bank * 256 + n.record; continue; }
    n.program = k * 256 + n.record;
    if (vab && !vab.programs[n.program]) missingRecords.add(`${n.bank}:${n.record}`);
  }
  if (missingBanks.size) {
    const c = runs.reduce((s, r) => s + r.notes.filter(n => missingBanks.has(n.bank)).length, 0);
    warnings.push(`bank(s) ${[...missingBanks].join(", ")} are not in the image; their ${c} note(s) render silent`);
  }
  if (missingRecords.size) warnings.push(`${missingRecords.size} record(s) not in their bank (${[...missingRecords].slice(0, 8).join(", ")}); those notes render silent`);
  // track envelope ops on the record's own envelope -> n.env (spu-render.mjs vabVoices)
  if (vab) {
    const envs = new Map();
    for (const r of runs) for (const n of r.notes) {
      if (!n.envOver) continue;
      const p = vab.programs[n.program], t = p && p.tones[0];
      if (t) {
        const k = n.program + JSON.stringify(n.envOver);
        if (!envs.has(k)) envs.set(k, {...adsrRecord(t.adsr1, t.adsr2), ...n.envOver});
        n.env = envs.get(k);
      }
      delete n.envOver;
    }
  }
  const unmodelled = new Map();
  for (const r of runs) for (const [op, c] of r.unmodelled) unmodelled.set(op, (unmodelled.get(op) || 0) + c);
  const restGlides = runs.reduce((s, r) => s + r.restGlides, 0);
  if (restGlides) warnings.push(`${restGlides} glide(s) (0xd4) fall in a rest, with no note to bend; dropped`);
  if (unmodelled.size) warnings.push("ops read and not modelled (vibrato, wobble, unnamed): " + [...unmodelled].sort((a, b) => a[0] - b[0]).map(([op, c]) => `0x${op.toString(16)}×${c}`).join(", "));
  if (smds.drums.length) warnings.push(`drum table: ${smds.drums.length} entries (trigger key, record, key, volume, pan)`);
  // tempo: any track may state it; the driver has one clock
  const tempoMap = [];
  for (const t of runs.flatMap(r => r.tempos).sort((a, b) => a.tick - b.tick)) {
    const usq = Math.round(6e7 / t.bpm), prev = tempoMap[tempoMap.length - 1];
    if (prev && prev.tick === t.tick) prev.usq = usq;
    else if (!prev || prev.usq !== usq) tempoMap.push({tick: t.tick, usq});
  }
  // tempo and meter stated after an opening rest belong to tick 0 (akaoNotes' rule)
  let firstNote = Infinity; for (const r of runs) for (const n of r.notes) if (n.tick < firstNote) firstNote = n.tick;
  if (tempoMap.length && tempoMap[0].tick > 0 && tempoMap[0].tick <= firstNote) tempoMap[0].tick = 0;
  if (!tempoMap.length || tempoMap[0].tick !== 0) { warnings.push("no tempo at tick 0; 120bpm assumed until the first tempo event"); tempoMap.unshift({tick: 0, usq: 500000}); }
  const timeSigs = [];
  for (const s of runs.flatMap(r => r.timeSigs).sort((a, b) => a.tick - b.tick)) {
    const prev = timeSigs[timeSigs.length - 1];
    if (prev && prev.num === s.num && prev.den === s.den) continue;
    if (prev && prev.tick === s.tick) { prev.num = s.num; prev.den = s.den; continue; }
    timeSigs.push({tick: s.tick, num: s.num, den: s.den});
  }
  if (timeSigs.length && timeSigs[0].tick > 0 && timeSigs[0].tick <= firstNote) timeSigs[0].tick = 0;
  if (!timeSigs.length || timeSigs[0].tick !== 0) { warnings.push("no time signature at tick 0; 4/4 assumed"); timeSigs.unshift({tick: 0, num: 4, den: 4}); }
  const {loop, endTick} = unrollTrackLoops(runs, warnings);
  const notes = runs.flatMap(r => r.notes).sort((a, b) => a.tick - b.tick || a.ch - b.ch || a.key - b.key);
  const seq = {ppq: SMDS_PPQ, tempo: tempoMap[0].usq, tempoMap, timeSigs, tsNum: timeSigs[0].num, tsDen: timeSigs[0].den, loop, endTick, warnings, bank: smds.bank, title: smds.title};
  const channels = [...new Set(notes.map(n => n.ch))].sort((a, b) => a - b);
  const programs = new Map();
  for (const n of notes) if (!programs.has(n.program)) programs.set(n.program, {program: n.program, drum: n.drum});
  return {notes, channels, programs: [...programs.values()], bends: runs.map(() => 0), seq, vab, instr: null,
    source: {kind: "smds", label: "PS1 Square smds", pitchNote: "Pitch is the key as written (octave × 12 + degree). Drum-mode notes keep their trigger key; the drum table names the sample and the key it plays."},
    tracks: runs.map((r, i) => ({ch: i, notes: r.notes.length, endTick: r.endTick, loop: r.loop}))};
}
