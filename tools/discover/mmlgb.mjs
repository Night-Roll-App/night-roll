// tools/discover/mmlgb.mjs — a .mml song for the Game Boy (the mmlgb format) → a one-song .gbs our import and player
// read. A port of the parser and the driver of github.com/SimonLarsen/mmlgb (commit aa0864d4), MIT, Copyright (c)
// Simon Larsen: the same commands become the same register writes, tick by tick; the .gbs then plays that list through
// the small SM83 player of tools/demo-albums/gb.mjs, called at the song's own tick rate. The notes, volumes, waves and
// timing are the maker's; nothing is arranged here.
import { encodeStream } from "../demo-albums/stream.mjs";
import { gbStreamPlayer } from "../demo-albums/gb.mjs";

const CMD = ["LENGTH", "OCTAVE", "OCT_UP", "OCT_DOWN", "VOL", "ENV", "WAVEDUTY", "PAN", "PORTAMENTO", "SLIDE", "VIBRATO", "VIBRATO_DELAY", "REP_START", "REP_END", "LOOP",
  "PITCH_OFFSET", "TEMPO", "NOISE_STEP", "WAVE", "MACRO", "EOF"];
const T = Object.fromEntries(CMD.map((n, i) => [n, i]));
T.C = CMD.length; T.B = T.C + 11; T.REST = T.C + 12; T.WAIT = T.C + 13;
const HAS_LENGTH = 0x80, BAR = 192, BEAT = 48, TIMA_HZ = 4096;
const WAVE_VOLUMES = [0, 96, 64, 32];

// ---- the parser (Lexer.java, Parser.java)
const TOKEN = /(;.*)|(\d+)|([ABCD])|([cdefgab])|([#+])|(-)|([rwo<>lvtysL])|(\.)|(,)|(\^)|(@@|@po|@p|@s|@ns|@ve|@v|@wave|@wd)|(=)|(\{)|(\})|(\[)|(\])|(\n)|[ \t\f\r]+/g;
const KIND = [null, "comment", "num", "chan", "note", "sharp", "dash", "cmd", "dot", "comma", "tie", "macro", "assign", "lcurly", "rcurly", "lbracket", "rbracket", "nl"];
function lex(text) {
  const out = [];
  for (const m of text.matchAll(TOKEN)) { const k = m.slice(1).findIndex(x => x !== undefined) + 1; if (k > 1) out.push({k: KIND[k], v: m[0]}); }
  out.push({k: "nl", v: "\n"}, {k: "eof", v: ""});
  return out;
}
export function parseMml(text) { // → {channels: [4 byte lists], waves: [32 samples], macros: [byte lists]}
  let toks = lex(text), at = 0, inMacro = false;
  const waves = [], waveIx = new Map(), macros = [], macroIx = new Map();
  let chans = [[], [], [], []];
  const cur = () => toks[at], eat = k => { const t = toks[at]; if (k && t.k !== k) throw new Error("expected " + k + ", got " + t.k + " " + JSON.stringify(t.v)); at++; return t; };
  const num = () => +eat("num").v;
  const signed = () => { let neg = false; if (cur().k === "dash") { eat(); neg = true; } return {neg, n: num()}; };
  const skipNl = () => { while (cur().k === "nl") eat(); };
  const length = required => {
    let len = 0;
    if (cur().k === "num") {
      const n = num();
      if (n < 1 || BAR % n) throw new Error("bad note length " + n);
      len = BAR / n;
      for (let dot = len >> 1; cur().k === "dot"; dot >>= 1) { eat(); len += dot; }
    } else if (cur().k === "assign") { eat(); len = num(); }
    else if (required) throw new Error("expected a note length");
    if (cur().k === "tie") { eat(); len += length(true); }
    return len;
  };
  const commands = act => {
    const add = (...v) => act.forEach((on, i) => { if (on) chans[i].push(...v.map(x => x & 0xFF)); });
    const wait = len => { for (let i = 0; i < Math.floor(len / 255); i++) add(T.WAIT | HAS_LENGTH, 255); };
    while (cur().k !== "nl" && cur().k !== "eof") {
      const t = eat();
      if (t.k === "note") {
        let n = T.C + [0, 2, 4, 5, 7, 9, 11]["cdefgab".indexOf(t.v)];
        if (cur().k === "sharp") { eat(); n++; } else if (cur().k === "dash") { eat(); n--; }
        if (n < T.C) n = T.B; else if (n > T.B) n = T.C;
        const len = length(false);
        if (!len) add(n); else { add(n | HAS_LENGTH, len % 255); wait(len); }
      } else if (t.k === "cmd") {
        if (t.v === "r" || t.v === "w") {
          const c = t.v === "r" ? T.REST : T.WAIT, len = length(false);
          if (!len) add(c); else { add(c | HAS_LENGTH, len); wait(len); }
        } else if (t.v === "o") add(T.OCTAVE, num());
        else if (t.v === "<") add(T.OCT_DOWN);
        else if (t.v === ">") add(T.OCT_UP);
        else if (t.v === "l") add(T.LENGTH, length(true));
        else if (t.v === "v") { const v = num(); act.forEach((on, i) => { if (on) chans[i].push(T.VOL, i === 2 ? WAVE_VOLUMES[v] : v << 4); }); }
        else if (t.v === "t") add(T.TEMPO, 255 - Math.round(TIMA_HZ / (num() / 60 * BEAT)));
        else if (t.v === "y") { const {neg, n} = signed(); add(T.PAN, n === 0 ? 0x11 : neg ? 0x10 : 0x01); }
        else if (t.v === "L") add(T.LOOP);
        else throw new Error("unknown command " + t.v);
      } else if (t.k === "tie") { const len = length(false); if (!len) add(T.WAIT); else add(T.WAIT | HAS_LENGTH, len); }
      else if (t.k === "macro") {
        if (t.v === "@wave") { const id = num(); if (!waveIx.has(id)) throw new Error("no wave " + id); add(T.WAVE, waveIx.get(id)); }
        else if (t.v === "@ve") { const {neg, n} = signed(); add(T.ENV, neg ? n : n | 8); }
        else if (t.v === "@wd") add(T.WAVEDUTY, num() << 6);
        else if (t.v === "@p") add(T.PORTAMENTO, num());
        else if (t.v === "@s") { const {neg, n} = signed(); add(T.SLIDE, (neg ? -n : n) + 128); }
        else if (t.v === "@po") { const {neg, n} = signed(); add(T.PITCH_OFFSET, (neg ? -n : n) + 128); }
        else if (t.v === "@v") {
          const speed = num(); eat("comma"); const depth = num(); let delay = 0;
          if (cur().k === "comma") { eat(); delay = length(true); }
          if (delay) add(T.VIBRATO_DELAY, speed | depth << 4, delay); else add(T.VIBRATO, speed | depth << 4);
        } else if (t.v === "@ns") add(T.NOISE_STEP, num());
        else if (t.v === "@@") { const id = num(); if (!macroIx.has(id)) throw new Error("no macro " + id); if (inMacro) add(...macros[macroIx.get(id)]); else add(T.MACRO, macroIx.get(id)); }
      } else if (t.k === "lbracket") add(T.REP_START);
      else if (t.k === "rbracket") add(T.REP_END, num());
      else throw new Error("unexpected " + t.k + " " + JSON.stringify(t.v));
    }
  };
  while (cur().k !== "eof") {
    if (cur().k === "nl") { eat(); continue; }
    if (cur().k === "chan") { const act = [false, false, false, false]; while (cur().k === "chan") act["ABCD".indexOf(eat().v)] = true; commands(act); continue; }
    const t = eat("macro"), id = num(); eat("assign"); eat("lcurly");
    if (t.v === "@wave") { const s = []; while (s.length < 32) { skipNl(); s.push(num()); } skipNl(); eat("rcurly"); waveIx.set(id, waves.length); waves.push(s); continue; }
    if (t.v !== "@@") throw new Error("unexpected " + t.v);
    const body = []; while (cur().k !== "rcurly") { const x = eat(); if (x.k !== "nl") body.push(x); }
    eat("rcurly");
    const keep = {toks, at, chans};
    toks = body.concat({k: "nl", v: "\n"}); at = 0; chans = [[], [], [], []]; inMacro = true;
    commands([true, false, false, false]);
    const data = chans[0];
    ({toks, at, chans} = keep); inMacro = false;
    macroIx.set(id, macros.length); macros.push(data);
  }
  return {channels: chans.map(c => c.concat(T.EOF)), waves, macros: macros.map(m => m.concat(T.EOF))};
}

// ---- the driver (music.c, freq.c, noisefreq.c, vib.c)
const FREQ = [[], [], [44, 157, 263, 363, 458, 547, 631, 711, 786, 856, 923, 986], [1046, 1102, 1155, 1205, 1253, 1297, 1340, 1379, 1417, 1452, 1486, 1517],
  [1547, 1575, 1602, 1627, 1650, 1673, 1694, 1714, 1732, 1750, 1767, 1783], [1798, 1812, 1825, 1837, 1849, 1860, 1871, 1881, 1890, 1899, 1907, 1915],
  [1923, 1930, 1936, 1943, 1949, 1954, 1959, 1964, 1969, 1974, 1978, 1982], [1985, 1989, 1992, 1995, 1998, 2001, 2004, 2006, 2009, 2011, 2013, 2015],
  [2017, 2018, 2020, 2022, 2023, 2025, 2026, 2027, 2028, 2029, 2030, 2031]];
const NOISE_FIRST_OCTAVE = 1;
const noiseFreq = (oct, n) => { const row = oct - NOISE_FIRST_OCTAVE; return row < 0 || row > 7 ? 0 : 247 - row - 16 * n; };
const runs = pairs => pairs.flatMap(([v, n]) => Array(n).fill(v));
const VIB = [
  runs([[1, 6], [2, 21], [1, 11], [0, 21], [1, 5]]),
  runs([[2, 3], [3, 6], [4, 15], [3, 6], [2, 5], [1, 6], [0, 15], [1, 6], [2, 2]]),
  runs([[4, 2], [5, 2], [6, 3], [7, 4], [8, 11], [7, 4], [6, 3], [5, 2], [4, 3], [3, 2], [2, 3], [1, 4], [0, 11], [1, 4], [2, 3], [3, 2], [4, 1]]),
  [8, 9, 10, 10, 11, 12, 12, 13, 14, 14, 15, 15, 15, 16, 16, 16, 16, 16, 16, 16, 15, 15, 15, 14, 14, 13, 12, 12, 11, 10, 10, 9, 8, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7]];

// mus_init, then `ticks` mus_updates → {setup: [[reg, value]], ticks: [[[reg, value]…] per tick], tma: [every tempo set], wraps: [per channel, the ticks its song came round]}
export function runMml(song, ticks) {
  let out = [];
  const reg = {}, w = (r, v) => { reg[r] = v & 0xFF; out.push([r, v & 0xFF]); };
  const tma = [];
  w(0x26, 0x80); w(0x25, 0xFF); w(0x24, 0xFF);
  for (const r of [0x10, 0x12, 0x17, 0x1A, 0x1C, 0x21]) w(r, 0);
  const setup = out;
  const ch = song.channels.map((data, i) => ({i, data, pos: 0, loop: 0, back: null, wait: 0, oct: 4, len: 48, vol: i === 2 ? 32 : 0xF0, env: 3, depth: -1, reps: [0, 0, 0, 0], repAt: [0, 0, 0, 0],
    freq: 0, target: 0, slide: 0, porta: 0, vibSpeed: 0, vibPos: 0, vibDelay: 0, vib: VIB[0], po: 128, step: 0, wraps: []}));
  // NRx2/3/4 of a pulse channel; the wave and the noise channel have their own
  const R = [{env: 0x12, lo: 0x13, hi: 0x14, duty: 0x11, pan: [0xEE, 0]}, {env: 0x17, lo: 0x18, hi: 0x19, duty: 0x16, pan: [0xDD, 1]}, {env: 0x1C, lo: 0x1D, hi: 0x1E, pan: [0xBB, 2]}, {env: 0x21, lo: 0x22, hi: 0x23, pan: [0x77, 3]}];
  let step = 0;
  const update = (c, t) => {
    const r = R[c.i], pitched = c.i < 2;
    if (c.i !== 2 && c.slide && !(step & 3)) {
      if (c.target > c.freq) c.freq = Math.min(c.target, c.freq + c.slide); else if (c.target < c.freq) c.freq = Math.max(c.target, c.freq - c.slide);
      if (pitched) { w(r.lo, c.freq); w(r.hi, c.freq >> 8); } else w(r.lo, c.freq | c.step);
    }
    if (pitched) {
      if (c.vibDelay) c.vibDelay--;
      else if (c.vibSpeed) { c.vibPos = (c.vibPos + c.vibSpeed) & 63; const f = c.freq - c.vib[0] + c.vib[c.vibPos]; w(r.lo, f); w(r.hi, f >> 8); }
    }
    if (c.wait) { c.wait--; if (c.wait) return; }
    for (let guard = 0; guard < 100000; guard++) {
      let n = c.data[c.pos++];
      if (n >= T.C) {
        if (n & HAS_LENGTH) { n ^= HAS_LENGTH; c.wait = c.data[c.pos++]; } else c.wait = c.len;
        if (n === T.WAIT) return;
        if (n === T.REST) { c.freq = 0; w(r.env, 0); }
        else if (c.i === 3) { const f = noiseFreq(c.oct, n - T.C); if (c.porta) c.target = f; else c.freq = f; w(r.env, c.vol | c.env); }
        else { const f = (FREQ[c.oct] || [])[n - T.C] + c.po - 128; if (!Number.isFinite(f)) throw new Error("no such octave: " + c.oct); if (c.porta) c.target = f; else c.freq = f; w(r.env, c.i === 2 ? c.vol : c.vol | c.env); }
        if (c.i === 2) { w(0x1A, 0); w(0x1A, 0x80); }
        if (c.i === 3) { w(r.lo, c.freq | c.step); w(r.hi, 0x80); } else { w(r.lo, c.freq); w(r.hi, 0x80 | c.freq >> 8); }
        return;
      }
      switch (n) {
        case T.LENGTH: c.len = c.data[c.pos++]; break;
        case T.OCTAVE: c.oct = c.data[c.pos++]; break;
        case T.OCT_UP: c.oct++; break;
        case T.OCT_DOWN: c.oct--; break;
        case T.VOL: c.vol = c.data[c.pos++]; if (c.i !== 2) w(r.env, c.vol | c.env); break;
        case T.ENV: c.env = c.data[c.pos++]; if (c.i !== 2) w(r.env, c.vol | c.env); break;
        case T.WAVEDUTY: { const d = c.data[c.pos++]; if (pitched) w(r.duty, d); break; }
        case T.PAN: w(0x25, (reg[0x25] & r.pan[0]) | c.data[c.pos++] << r.pan[1]); break;
        case T.PORTAMENTO: c.slide = c.porta = c.data[c.pos++]; break;
        case T.SLIDE: { const s = c.data[c.pos++]; c.porta = 0; if (s >= 128) { c.target = c.i === 3 ? 0xFF : 0xFFFF; c.slide = s - 128; } else { c.target = 0; c.slide = 128 - s; } break; }
        case T.VIBRATO: case T.VIBRATO_DELAY: { const v = c.data[c.pos++]; c.vibPos = 0; c.vibSpeed = v & 15; c.vib = VIB[[1, 2, 3].includes(v >> 4) ? (v >> 4) - 1 : 3]; c.vibDelay = n === T.VIBRATO ? 0 : c.data[c.pos++]; break; }
        case T.REP_START: c.depth++; c.repAt[c.depth] = {pos: c.pos}; break;
        case T.REP_END: {
          const k = c.data[c.pos++];
          if (!c.reps[c.depth]) { c.reps[c.depth] = k; c.pos = c.repAt[c.depth].pos; }
          c.reps[c.depth]--;
          if (c.reps[c.depth]) c.pos = c.repAt[c.depth].pos; else c.depth--;
          break;
        }
        case T.LOOP: c.loop = c.pos; break;
        case T.PITCH_OFFSET: c.po = c.data[c.pos++]; break;
        case T.TEMPO: tma.push(c.data[c.pos++]); break;
        case T.NOISE_STEP: c.step = c.data[c.pos++] << 3; break;
        case T.WAVE: { const s = song.waves[c.data[c.pos++]]; w(0x1A, 0); for (let i = 0; i < 16; i++) w(0x30 + i, s[2 * i] << 4 | s[2 * i + 1]); w(0x1A, 0x80); break; }
        case T.MACRO: { const m = song.macros[c.data[c.pos++]]; c.back = {data: c.data, pos: c.pos}; c.data = m; c.pos = 0; break; }
        case T.EOF:
          if (c.back) { c.data = c.back.data; c.pos = c.back.pos; c.back = null; break; }
          c.pos = c.loop; c.wraps.push(t);
          if (c.data[c.pos] === T.EOF) { c.wait = 255; return; }
          break;
        default: throw new Error("bad byte " + n);
      }
    }
    throw new Error("the song never waits");
  };
  const list = [];
  for (let t = 0; t < ticks; t++) { out = []; for (const c of ch) update(c, t); step = (step + 1) & 0xFF; list.push(out); }
  return {setup, ticks: list, tma, wraps: ch.map(c => c.wraps)};
}

// one song's .gbs: {gbs, seconds: one pass, loopSeconds: where every later pass starts}
export function mmlToGbs(text, {title, artist, copyright}) {
  const song = parseMml(text);
  const run = runMml(song, 60000);
  const rate = new Set(run.tma);
  if (rate.size !== 1) throw new Error("a song with " + rate.size + " tempos: the .gbs header holds one");
  const [tma] = rate;
  // the loop: every voice comes round with the same period (or a part of it); a voice that ended for good has none
  const per = run.wraps.map(x => x.length > 2 ? x[2] - x[1] : 0), P = Math.max(...per);
  if (!P || per.some(p => p && P % p)) throw new Error("the voices do not come round together: " + per.join(", "));
  const key = t => JSON.stringify(run.ticks[t]);
  let from = 0; // the first tick after which the writes repeat for a whole pass
  const last = run.ticks.length - P;
  for (let t = Math.min(last, 2 * P + 20000) - 1; t >= 0; t--) if (key(t) !== key(t + P)) { from = t + 1; break; }
  if (from + 2 * P > run.ticks.length) throw new Error("no repeat found");
  const events = [];
  let seq = 0;
  for (let t = 0; t < from + P; t++) if (run.ticks[t].length) events.push({f: t, w: run.ticks[t], seq: seq++});
  const s = encodeStream(run.setup, events, from + P, from);
  const hz = TIMA_HZ / (256 - tma);
  return {gbs: gbStreamPlayer([s], {title, artist, copyright, tma, tac: 0x04}), seconds: (from + P) / hz, loopSeconds: from / hz};
}
