// src/import/song-check.js — the check of a song and of an album, with no emulator beside it: what is measured
// (songFacts) and what is called a fault (songFaults, albumFaults, sureFault). Pure: arrays in, plain objects out, no page
// and no Node in it. Two users: tools/library-test.mjs over a folder of albums, and the app after an import
// (./import-check.js on the page, tools/check-worker.mjs off it).
//
// Facts are stored per song; every threshold lives in LIMITS and is applied when the report is made, so a threshold
// changes without measuring one song again. Facts only: never a key, a chord or a meter.
import { measureLoudness, songGainDb, LOUD_TARGET } from "../audio/loudness.js";

export const FRAME = 0.2;       // seconds per level frame
export const SILENT_DB = -65;   // a frame of the mix (or a voice) under this is silence
export const FACTS_VERSION = 2; // bump when songFacts measures something else: every song is measured again

export const LIMITS = {
  gapSec: 8,            // nothing sounds this long although notes are written there
  gapStarts: 3,         // … and this many notes begin in it (one held note that has died away is no fault)
  restSec: 30,          // nothing sounds and nothing is written this long, the end of the song apart
  fewNotes: 2,          // a song of 15 s or more with this many notes or fewer is no tune …
  strikes: 3,           // … unless each of them sounds like this many strikes: a recording the game keeps as one long sample
  sameSongs: 3,         // this many songs of an album with the very same notes
  sameShare: 0.25,      // and this share of the album
  lengthOver: 1.6,      // longer than the file says by this factor (and 15 s)
  loopOver: 3,          // … when it loops: a rip may fade a long tune out before it has played once
  lengthUnder: 0.3,     // shorter than the file says by this factor (and 15 s): one pass of a tune the file counts twice, with its fade, is 0.4 or more
  lengthSlack: 15,
  loudOff: 6.5,           // LU from the level every song is brought to
  faintDb: -36,         // the middle level of a song after its gain
  overDb: 0.5,          // dB over full scale after the song's gain
  flatShare: 0.002,     // share of samples stuck at the voice's own ceiling
  jumpDb: 8,           // a sudden change of level with the same voices playing the same strength
  voiceNotes: 8,        // a voice with this many notes …
  voiceSilentSec: 5,    // … over this much time, and never a sound
  voiceShare: 0.05,     // … that holds this share of the song's notes
  noteless: 0.6,       // share of the sounding time with no note written (an echo rings on after its note)
  badShare: 0.25,       // an album is bad when this share of its songs is wrong
  sameNotes: 90,        // … unless this much of it is there on other voices (tools/import-audit.mjs sameNotes)
  exactScore: 70,       // a song that agrees with the exact emulator less than this (per cent of its sounding time) differs
};

const db = x => x > 1e-9 ? 20 * Math.log10(x) : -180;
const median = xs => { if (!xs.length) return null; const s = Float64Array.from(xs).sort(); return s[s.length >> 1]; };
// SHA-1 of an ASCII string, its first 16 hex digits. In plain code: crypto.subtle answers later, and not at all on a page
// without https; SHA-1 because the results tools/library-test.mjs keeps are named with it.
export function shortSha(str) {
  const len = str.length, w = new Uint32Array(((len + 8 >> 6) + 1) * 16), x = new Uint32Array(80), rol = (v, n) => v << n | v >>> 32 - n;
  for (let i = 0; i < len; i++) w[i >> 2] |= str.charCodeAt(i) << 24 - 8 * (i & 3);
  w[len >> 2] |= 0x80 << 24 - 8 * (len & 3); w[w.length - 2] = Math.floor(len / 0x20000000); w[w.length - 1] = len << 3;
  let h = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
  for (let at = 0; at < w.length; at += 16) {
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      x[i] = i < 16 ? w[at + i] : rol(x[i - 3] ^ x[i - 8] ^ x[i - 14] ^ x[i - 16], 1);
      const t = (rol(a, 5) + e + x[i] + (i < 20 ? (b & c | ~b & d) + 0x5A827999 : i < 40 ? (b ^ c ^ d) + 0x6ED9EBA1 : i < 60 ? (b & c | b & d | c & d) + 0x8F1BBCDC : (b ^ c ^ d) + 0xCA62C1D6)) | 0;
      e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    h = [h[0] + a | 0, h[1] + b | 0, h[2] + c | 0, h[3] + d | 0, h[4] + e | 0];
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("").slice(0, 16);
}
// a tick of a song {ppq, tempos: [{tick, sec, usq}]} in seconds at its own speed (midi/parse.js tickToSec answers at the speed he plays it)
export function songSec(song, tick) { let k = song.tempos[0]; for (const t of song.tempos) if (t.tick <= tick) k = t; else break; return k.sec + (tick - k.tick) / song.ppq * k.usq / 1e6; }
// what makes two songs the same tune: when each note starts and its pitch. notes: [{t (seconds), p}]
export const tuneHash = notes => notes.length ? shortSha(notes.map(n => Math.round(n.t * 20) + ":" + n.p).sort().join(" ")) : "";

function levels(x, rate) { // RMS per FRAME, dB
  const F = Math.round(FRAME * rate), n = Math.ceil(x.length / F), out = new Float64Array(n);
  for (let f = 0; f < n; f++) { const a = f * F, b = Math.min(x.length, a + F); let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; out[f] = db(Math.sqrt(e / Math.max(1, b - a))); }
  return out;
}
// samples in runs of 4 or more stuck at the signal's own highest value, near full scale: a clipped sampled voice.
// (Square-wave chips are flat by nature: the caller does not ask for them.)
function flatRuns(x) {
  let mx = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > mx) mx = a; }
  if (mx < 0.98) return 0;
  let n = 0, run = 0;
  for (let i = 0; i < x.length; i++) { if (Math.abs(x[i]) >= mx * 0.9999) run++; else { if (run >= 4) n += run; run = 0; } }
  return n + (run >= 4 ? run : 0);
}
// The largest sudden change of level the notes do not explain. Sudden: inside two frames. A change of level and not a
// swell or a dying chord: steady for 2 s before and after. Not the music's own doing: the same voices sound on both
// sides, and each one's written strength (note velocity, volume shape inside the note, the track's volume and
// expression) is taken off its level first.
export function levelJump(mixDb, voices) {
  const W = Math.round(2 / FRAME), n = mixDb.length, half = W / 2;
  let best = {db: 0, at: 0};
  const side = (a, f0, f1) => { const xs = []; for (let f = f0; f < f1; f++) xs.push(a[f]); xs.sort((x, y) => x - y); return {mid: xs[xs.length >> 1], spread: xs[Math.floor(xs.length * 0.85)] - xs[Math.floor(xs.length * 0.15)]}; };
  for (let f = W; f + W < n; f++) {
    const a = side(mixDb, f - W, f), b = side(mixDb, f + 1, f + 1 + W), step = b.mid - a.mid;
    if (a.mid < SILENT_DB || b.mid < SILENT_DB || Math.abs(step) < 6 || Math.max(a.spread, b.spread) > Math.min(8, Math.abs(step))) continue;
    if (Math.abs(mixDb[f - 1] - a.mid) > 5 || Math.abs(mixDb[f + 1] - b.mid) > 5) continue; // on its way before or after: a fade, a chord dying away
    const steps = [];
    let alone = 0;
    for (const v of voices) {
      const la = [], lb = [], hits = (f0, f1) => { let n = 0; for (let g = f0; g < f1; g++) n += v.on[g]; return n; };
      for (let g = f - W; g < f; g++) if (v.vel[g] > 0) la.push(v.db[g] - db(v.vel[g] / 127));
      for (let g = f + 1; g <= f + W; g++) if (v.vel[g] > 0) lb.push(v.db[g] - db(v.vel[g] / 127));
      if (la.length < half && lb.length < half) continue;
      if (la.length < half || lb.length < half || hits(f - W, f) < 2 || hits(f + 1, f + 1 + W) < 2) alone++; // this voice came in, left, or holds one note: the notes explain it
      else steps.push(median(lb) - median(la));
    }
    if (!steps.length || alone > steps.length / 2) continue;
    if (steps.filter(s => Math.sign(s) === Math.sign(step) && Math.abs(s) >= 5).length < 0.75 * steps.length) continue;
    const size = Math.sign(step) * Math.min(Math.abs(step), Math.abs(median(steps)));
    if (Math.abs(size) > Math.abs(best.db)) best = {db: +size.toFixed(1), at: +(f * FRAME).toFixed(1)};
  }
  return best;
}

// One song. mix: {L, R}; voices: [{name, pcm: mono Float32Array}] (the mix's parts); notes: [{track, t, d, p, v, level?}] in
// seconds from the song's start (level(sec): the written strength at that moment, 0-127, where it moves inside the note); rate: samples a second. flat: look for clipped samples (sampled consoles only).
export function songFacts({mix, voices, notes, rate, flat = false}) {
  const secs = mix.L.length / rate, F = Math.ceil(secs / FRAME);
  const loud = measureLoudness(mix.L, mix.R, rate);
  const mono = new Float32Array(mix.L.length); for (let i = 0; i < mono.length; i++) mono[i] = (mix.L[i] + mix.R[i]) / 2;
  const m = levels(mono, rate);
  { const l = levels(mix.L, rate), r = levels(mix.R, rate); for (let f = 0; f < m.length; f++) m[f] = Math.max(m[f], l[f], r[f]); } // a "surround" voice is silent in mono
  const inside = notes.filter(n => n.t < secs - 0.05);
  const any = new Uint8Array(F), byName = new Map();
  for (const v of voices) byName.set(v.name, {name: v.name, notes: 0, vel: new Float64Array(F), on: new Uint8Array(F), db: levels(v.pcm, rate), flat: flat ? flatRuns(v.pcm) : 0});
  const stray = new Map(); // notes of a track no voice carries
  for (const n of inside) {
    const v = byName.get(n.track) || byName.get(n.track.replace(/ kit$/, "")); // the drum hits of a sampled voice are a track of their own: "voice3 kit"
    if (v) { v.notes++; v.on[Math.min(F - 1, Math.max(0, Math.floor(n.t / FRAME)))] = 1; } else stray.set(n.track, (stray.get(n.track) || 0) + 1);
    const a = Math.floor(n.t / FRAME), b = Math.min(F - 1, Math.floor((n.t + n.d) / FRAME));
    for (let f = a; f <= b; f++) { any[f] = 1; if (v) v.vel[f] = Math.max(v.vel[f], n.level ? n.level(Math.max(n.t, (f + 0.5) * FRAME)) : n.v); }
  }
  let sound = 0, noteless = 0, last = -1;
  for (let f = 0; f < F; f++) if (m[f] > SILENT_DB) { sound++; last = f; }
  for (let f = 0; f <= last; f++) if (m[f] > SILENT_DB + 15 && !any[f] && !any[f - 1] && !any[Math.min(F - 1, f + 1)]) noteless++;
  // silences: the longest with notes written in it, and the longest rest before the song's last sound
  let gap = {sec: 0, at: 0}, rest = {sec: 0, at: 0};
  for (let f = 0; f < F;) {
    if (m[f] > SILENT_DB) { f++; continue; }
    let e = f, w = 0; while (e < F && m[e] <= SILENT_DB) { w += any[e]; e++; }
    if (w * FRAME > gap.sec) gap = {sec: +(w * FRAME).toFixed(1), at: +(f * FRAME).toFixed(1), starts: inside.filter(n => n.t >= f * FRAME && n.t < e * FRAME).length};
    if (e < F && f > 0 && (e - f) * FRAME > rest.sec) rest = {sec: +((e - f) * FRAME).toFixed(1), at: +(f * FRAME).toFixed(1)};
    f = e;
  }
  const vs = [...byName.values()];
  return {
    v: FACTS_VERSION, tested: +secs.toFixed(1), lufs: loud.lufs, peak: loud.peak, notes: inside.length,
    soundSec: +(sound * FRAME).toFixed(1), notelessSec: +(noteless * FRAME).toFixed(1), gap, rest,
    flat: flat ? +(vs.reduce((s, v) => s + v.flat, 0) / Math.max(1, mix.L.length)).toFixed(5) : 0,
    jump: levelJump(m, vs), noteHash: tuneHash(inside), soundHash: sound ? shortSha(Array.from(m, x => Math.round(Math.max(-90, x))).join(" ")) : "",
    voices: vs.filter(v => v.notes || v.db.some(x => x > SILENT_DB)).map(v => {
      let noteF = 0, heard = 0, own = 0;
      for (let f = 0; f < F; f++) { const on = v.vel[f] > 0, s = v.db[f] > SILENT_DB; if (on) { noteF++; if (s) heard++; } if (s) own++; }
      return {name: v.name, notes: v.notes, noteSec: +(noteF * FRAME).toFixed(1), heardSec: +(heard * FRAME).toFixed(1), soundSec: +(own * FRAME).toFixed(1)};
    }),
    stray: Object.fromEntries(stray), env: Array.from(m, x => Math.round(Math.max(-90, x))), // the level, frame by frame: what a person looks at when a fault is doubted
  };
}

// Faults the exact comparison can judge: when the console's own sound is the same there, they are the music.
export const CHECKABLE = new Set(["jump", "gap", "mute-voice", "quiet"]);
export function cleared(fault, row, x, L = LIMITS) {
  if (!x || x.error || !(x.score >= L.exactScore)) return false;
  const f = row.facts, to = Math.min(x.secs || 0, row.secs);
  // as far from the console's own level as the rest of its album (usual: their middle one): as quiet in the game
  if (fault.id === "quiet") return Number.isFinite(x.gainDb) && Number.isFinite(x.usual) && Math.abs(x.gainDb - x.usual) <= GAME_LEVEL;
  if (fault.id === "jump") return f.jump.at + 2 <= to;
  if (fault.id === "gap") return f.gap.at + f.gap.sec <= to;
  return fault.id === "mute-voice" && !x.voices.some(v => v && v.missing > 0.2);
}

// The same for a Nintendo 64 song: row.game is its row of the comparison with the game's own sound code (compareAlbum),
// with usual = the album's middle level difference. A song that code plays as we do from its first second to its last is
// as long as we say, whatever length the ripper wrote in the file (one says 12 s of a tune that comes round after 53);
// one as far from the game's own level as the rest of its album is as quiet in the game.
export const GAME_LEVEL = 3; // dB
export function clearedByGame(fault, row) {
  const g = row.game;
  if (!g || g.error || g.say !== "good") return false;
  if (fault.id === "quiet" || fault.id === "loud") return Math.abs(g.level - g.usual) <= GAME_LEVEL;
  return fault.id === "long" && g.heard >= row.secs - 1;
}

// One or two notes, and a whole piece in them: some PlayStation 2 songs are a recording that one note starts. It sounds
// nearly all the time, and its level rises again and again, which a held tone, a wind or a jingle's last chord does not.
const isRecording = (f, L) => { const e = f.env || []; let n = 0; for (let i = 1; i < e.length; i++) if (e[i] > SILENT_DB && e[i] - e[i - 1] >= 3) n++; return n >= L.strikes * f.notes && f.soundSec >= 0.8 * f.tested; };
// The file states the very length we play, and it is a short one: a sound the ripper kept on purpose, not a stub taken for a song.
const shortAsStated = r => r.stated > 0 && r.stated < 15 && Math.abs(r.secs - r.stated) <= 1;

// What is wrong with one song. row: {title, stated (the file's own length, s), secs (the import's length), looped,
// effect, error?, silent?, facts?}. Returns [{id, detail}] — id is one of FAULTS.
export const songFaults = (row, L = LIMITS) => faultsOf(row, L).filter(f => !cleared(f, row, row.exact, L) && !clearedByGame(f, row));
function faultsOf(row, L) {
  const out = [], f = row.facts, add = (id, detail) => out.push({id, detail});
  if (row.error) { add("error", row.error); return out; }
  // notes and no console sound: the player falls back to its plain synthesizer for them (chip.js chipPublish), a whole
  // song here, one voice of it further down
  if (row.noSound || (f && f.notes && !f.soundSec)) { add("synth", row.noSound || f.notes + " notes, no sound of the console"); return out; }
  if (row.silent || (f && !f.soundSec)) { add("silent", "no sound and no notes"); return out; }
  if (!f) return out;
  if (!f.notes) add("no-notes", f.soundSec + " s of sound, no note");
  else if (f.notes <= L.fewNotes && !row.effect && row.secs >= 15 && !isRecording(f, L)) add("few-notes", f.notes + " note" + (f.notes === 1 ? "" : "s"));
  if (f.gap.sec >= L.gapSec && f.gap.starts !== undefined && f.gap.starts >= L.gapStarts) add("gap", f.gap.sec + " s at " + f.gap.at + " s, with notes");
  else if (f.rest.sec >= L.restSec) add("gap", f.rest.sec + " s at " + f.rest.at + " s");
  const over = f.peak + songGainDb(f);
  if (Number.isFinite(over) && over > L.overDb) add("clip", "+" + over.toFixed(1) + " dB over");
  else if (f.flat > L.flatShare) add("clip", (100 * f.flat).toFixed(1) + "% of samples stuck at the top");
  if (row.effect || row.secs < 3) return out; // a sound effect has no length, level or line to hold it to
  if (row.stated > 0 && row.secs > 0 && !row.default && !roundLength(row.stated)) {
    if (row.secs > row.stated * (row.looped ? L.loopOver : L.lengthOver) && row.secs > row.stated + L.lengthSlack) add("long", Math.round(row.secs) + " s, the file says " + Math.round(row.stated));
    if (!row.looped && row.secs < row.stated * L.lengthUnder && row.secs < row.stated - L.lengthSlack) add("short", Math.round(row.secs) + " s, the file says " + Math.round(row.stated));
  }
  // the loudness a whole song is brought to counts its loud parts only: one hard hit, and the rest stays faint. So the
  // middle level of what sounds counts too (about -20 dB in a song at the target)
  const mid = median((f.env || []).filter(x => x > SILENT_DB)), faint = mid != null && f.soundSec > 5 ? mid + songGainDb(f) : 0;
  if (faint < L.faintDb) add("quiet", "most of it at " + faint.toFixed(0) + " dB");
  const at = f.lufs + songGainDb(f);
  if (faint >= L.faintDb && Number.isFinite(at) && f.soundSec > 5 && Math.abs(at - LOUD_TARGET) > L.loudOff) add(at < LOUD_TARGET ? "quiet" : "loud", (at - LOUD_TARGET).toFixed(1) + " dB from the others");
  if (Math.abs(f.jump.db) >= L.jumpDb) add("jump", f.jump.db + " dB at " + f.jump.at + " s");
  const dumb = f.voices.filter(v => v.notes >= L.voiceNotes && v.noteSec >= L.voiceSilentSec && v.heardSec < 0.05 * v.noteSec);
  if (dumb.reduce((n, v) => n + v.notes, 0) >= L.voiceShare * f.notes && dumb.length) add("mute-voice", dumb.map(v => v.name + " (" + v.notes + " notes)").join(", "));
  if (f.notes && f.notelessSec > 5 && f.notelessSec > L.noteless * f.soundSec) add("unwritten", f.notelessSec + " of " + f.soundSec + " s of sound with no note");
  return out;
}

// 2, 3, 5 minutes to the second: what a ripper writes when he does not know, not a length somebody measured
export const roundLength = s => s >= 120 && (s % 60 === 0 || s === 150);

// What is wrong with an album as a whole, and which of its songs. album: {error?, unread: [names]}, rows as above.
// → {faults: [{id, detail, songs}], songs: [[fault…] per row], wrong, tested, verdict: "good" | "some" | "bad"}
export function albumFaults(album, rows, L = LIMITS) {
  const faults = [], songs = rows.map(r => r.skipped || r.pending || (r.silent && !r.stated) ? [] : songFaults(r, L));
  if (album.error || !rows.length) return {faults: [{id: "no-open", detail: album.error || "no song in it", songs: 0}], songs, wrong: rows.length, tested: 0, verdict: "bad"};
  if (album.unread && album.unread.length) faults.push({id: "unread", detail: album.unread.length + " files", songs: album.unread.length});
  // one stated length for nearly every song is the ripper's default, not a fact about them
  const st = new Map(); for (const r of rows) if (r.stated > 0) st.set(r.stated, (st.get(r.stated) || 0) + 1);
  for (const [x, n] of st) if (n >= 5 && n >= 0.5 * rows.length) for (let i = 0; i < rows.length; i++) if (rows[i].stated === x && songs[i].length) songs[i] = songFaults({...rows[i], default: true}, L);
  const done = rows.map((r, i) => i).filter(i => !rows[i].pending && !rows[i].skipped && !(rows[i].silent && !rows[i].stated)); // an empty slot nobody listed: the import leaves it out
  const tunes = done.filter(i => rows[i].facts && !rows[i].effect && rows[i].facts.notes > L.fewNotes);
  const groups = (idx, key) => { const m = new Map(); for (const i of idx) { const k = key(rows[i]); if (k) m.set(k, (m.get(k) || []).concat(i)); } return [...m.values()].sort((a, b) => b.length - a.length); };
  const any = done.filter(i => rows[i].facts && rows[i].facts.notes > 7), names = g => new Set(g.map(i => rows[i].title || i)).size;
  const same = groups(any, r => r.facts.noteHash).filter(g => g.length < L.sameSongs || names(g) >= L.sameSongs || names(g) === names(any))[0] || []; // one song in the rip three times under one name is a copy
  if (same.length >= L.sameSongs && same.length >= L.sameShare * any.length) {
    faults.push({id: "same", detail: same.length + " of " + any.length + " tested songs have the very same notes", songs: same.length});
    for (const i of same) songs[i].push({id: "same", detail: "the same notes as " + (same.length - 1) + " other songs"});
  } else {
    // one length for songs that are different: the import cut them all at one place (a length the file itself states
    // for them is the file's own)
    const long = tunes.filter(i => rows[i].secs >= 20 && !(rows[i].stated > 0 && Math.abs(rows[i].secs - rows[i].stated) <= 2.5));
    const one = groups(long, r => r.secs.toFixed(1))[0] || [];
    if (one.length >= Math.max(4, 0.4 * tunes.length)) {
      faults.push({id: "same-length", detail: one.length + " of " + tunes.length + " tested songs are all " + rows[one[0]].secs.toFixed(0) + " s", songs: one.length});
      for (const i of one) songs[i].push({id: "same-length", detail: rows[i].secs.toFixed(0) + " s like " + (one.length - 1) + " others"});
    }
  }
  // songs, and not one tune among them: one or two notes each
  const thin = done.filter(i => rows[i].facts && rows[i].facts.notes <= L.fewNotes);
  if (done.length >= 3 && thin.length === done.length && !thin.every(i => shortAsStated(rows[i]))) { faults.push({id: "no-tune", detail: "every one of its " + rows.length + " songs is one or two notes", songs: thin.length}); for (const i of thin) if (!songs[i].length) songs[i].push({id: "no-tune", detail: rows[i].facts.notes + " notes"}); }
  const wrong = done.filter(i => songs[i].length).length;
  const count = new Map(); for (const i of done) for (const f of songs[i]) if (f.id !== "same" && f.id !== "same-length" && f.id !== "no-tune") count.set(f.id, (count.get(f.id) || 0) + 1);
  for (const [id, n] of [...count].sort((a, b) => b[1] - a[1])) faults.push({id, songs: n, detail: ""});
  faults.sort((a, b) => b.songs - a.songs);
  // a song with a heavy fault counts whole, one with only light ones (an instrument, the level) half
  const weight = done.reduce((n, i) => n + (songs[i].some(f => HEAVY.has(f.id)) ? 1 : songs[i].length ? 0.5 : 0), 0);
  return {faults, songs, wrong, tested: done.length, weight, verdict: weight && weight >= L.badShare * done.length ? "bad" : wrong || faults.length ? "some" : "good"};
}
export const HEAVY = new Set(["error", "silent", "synth", "same", "same-length", "no-tune", "no-notes", "gap", "clip", "long", "unwritten"]);

// The songs compared with an exact emulator (import-audit's compareRenders). names: the voices in its order.
// → null when nothing was compared, else {score: the median, low: songs under LIMITS.exactScore, n, why: the kinds of
// difference in those songs, most songs first: [{id, songs}], bad: the album does not sound like the console}
export function exactFaults(list, names, L = LIMITS) {
  const rows = list.filter(r => r && !r.error);
  if (!rows.length) return null;
  // The Super Nintendo's reference is exact. The one for the Nintendo and the Game Boy plays the right notes but mixes the
  // channels in a straight line, where the Nintendo's own noise and triangle come out 3 to 7 dB louder, and its timing
  // slides by a frame: from it only a lost voice, a wrong pitch and a wrong speed count, and on the Game Boy loud noise.
  const nes = names.includes("dpcm"), exact = names[0] === "voice0", lost = exact ? 0.2 : 0.35;
  let low = 0, unsure = 0;
  const under = rows.filter(r => r.score < L.exactScore && !(r.anyVoice >= L.sameNotes)), count = new Map(), add = id => count.set(id, (count.get(id) || 0) + 1);
  for (const r of under) {
    const vs = r.voices.filter(v => v && v.sounding > 25), tuned = vs.filter(v => !/noise|dpcm/.test(names[v.voice])), hits = vs.filter(v => /noise|dpcm/.test(names[v.voice]));
    let named = false; const say = id => { add(id); named = true; };
    if (Math.abs(r.driftMs) >= 300) say("x-tempo");
    if (tuned.some(v => v.pitchFrames >= 8 && v.offPitch > 0.5 && Math.abs(v.pitchSemis) >= 0.5) && (exact || Math.abs(r.driftMs) < 60)) say("x-pitch");
    if (!nes && hits.some(v => v.match < 0.6 && v.balanceDb >= 5)) say("x-drums-loud");
    else if (exact && hits.some(v => v.match < 0.6)) say("x-drums");
    if (tuned.some(v => v.missing > 0.9)) say("x-voice");
    else if (tuned.some(v => v.missing > lost)) say("x-missing");
    if (exact && tuned.some(v => v.extra > 0.2)) say("x-extra");
    if (!named && exact) say("x-level");
    if (named) low++; else unsure++;
  }
  return {n: rows.length, low, unsure, score: median(rows.map(r => r.score)), why: [...count].sort((a, b) => b[1] - a[1]).map(([id, songs]) => ({id, songs})), bad: low >= 2 && low >= 0.5 * rows.length};
}

// The songs of an N64 album next to the game's own sound code (tools/n64/player-check.mjs compareAlbum's rows), null =
// never compared, or with an older reader. → {n: songs compared, low: songs that differ, none: songs with nothing to
// compare with, left: songs nobody compared yet, why: [{id: what differs, songs}], bad}
export function gameFaults(rows, tested, L = LIMITS) {
  if (!rows) return {n: 0, low: 0, none: 0, left: tested, why: [], bad: false};
  const refused = rows.filter(r => r.error && !r.none).length, done = rows.filter(r => !r.error), off = done.filter(r => r.say !== "good"), none = rows.filter(r => r.none).length, count = new Map();
  for (const r of off) for (const w of r.say.split(", ")) { const id = /parts not played/.test(w) ? "parts" : /^as much like/.test(w) ? "not the same music" : w; count.set(id, (count.get(id) || 0) + 1); }
  return {n: done.length, low: off.length, none, left: Math.max(0, tested - done.length - none - refused), why: [...count].sort((a, b) => b[1] - a[1]).map(([id, songs]) => ({id, songs})), bad: off.length > 0 && off.length >= L.badShare * done.length};
}

// N songs spread over the album, the first and the last among them; 0 = all
export function spread(n, count) {
  if (!count || count >= n) return Array.from({length: n}, (_, i) => i);
  return [...new Set(Array.from({length: count}, (_, i) => Math.round(i * (n - 1) / Math.max(1, count - 1))))];
}

// ---- what the app says by itself after an import: one fault of the album, or none. Sure faults only: over his library of
// 400 albums "quiet", "gap", "mute-voice" and "few-notes" were mostly the music (a cave, a pause, a jingle), so they are
// for the report of the tool, where a person listens. Quiet counts here when half of the album is.
export const SURE = {
  same: {all: true}, "no-tune": {all: true}, // of the album as a whole
  synth: {songs: 1}, silent: {songs: 1}, // one song is enough: it was rendered, and the console's sound is not there
  short: {songs: 2, share: 0.25},
  quiet: {songs: 3, share: 0.5},
};
// rows as in albumFaults (untested ones pending: true) → {id, at: [row numbers], tested} or null. The heaviest comes first.
export function sureFault(rows, L = LIMITS) {
  const r = albumFaults({}, rows, L);
  for (const [id, need] of Object.entries(SURE)) {
    const at = rows.map((x, i) => i).filter(i => r.songs[i].some(f => f.id === id));
    if (at.length && (need.all || (at.length >= need.songs && at.length >= (need.share || 0) * r.tested))) return {id, at, tested: r.tested};
  }
  return null;
}
// One plain sentence for it. names: the wrong songs' titles; tested: how many were tested; total: the album's songs.
export function faultSentence(id, names, tested, total) {
  const n = names.length, every = n >= tested, all = every && n >= total, list = n <= 3 ? names.map(x => "\u201c" + x + "\u201d") : [];
  const who = (one, many) => all && total > 1 ? "Every song in this album " + one : every && total > 1 ? "The songs in this album " + many
    : n === 1 ? list[0] + " " + one : list.length ? list.slice(0, -1).join(", ") + " and " + list[n - 1] + " " + many : n + " songs in this album " + many;
  const it = all || every ? "this game" : n === 1 ? "that song" : "those songs";
  switch (id) {
    case "same": return (every ? "Every song in this album plays the same tune." : n + " of the " + total + " songs in this album play the same tune.") + " Retro can\u2019t read " + (every ? "this game" : "all of this game") + " yet.";
    case "no-tune": return "The songs in this album are only one or two notes long. Retro may not read this game right yet.";
    case "synth": return who("plays", "play") + " with plain beeps. Retro can\u2019t find the instruments of " + it + " yet.";
    case "silent": return who("makes", "make") + " no sound. Retro can\u2019t play " + it + " yet.";
    case "short": return who("stops", "stop") + " much too early. Retro can\u2019t read all of " + it + " yet.";
    case "quiet": return who("is", "are") + " much too quiet. Retro can\u2019t play " + it + " at the right level yet.";
  }
  return "";
}
