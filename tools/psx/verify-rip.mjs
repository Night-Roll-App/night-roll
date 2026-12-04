// CLI: our PS1 capture against a recording of the rip made by a reference
// player — numbers only, never a key, chord or meter. One JSON line per song.
//   node tools/psx/verify-rip.mjs --player <bin> --out <wav dir> <album dir> <song file>...
// <bin> is called as `<bin> in.psf out.wav seconds` (a 44.1 kHz 16-bit stereo
// WAV; a sexypsf wrapper built outside the repo, never played aloud). WAVs are
// cached in --out. Checks, thresholds fixed before any run
// (docs/plans/2026-12-03-ps1-sep-ram.md §5):
//  block    every SEP block with notes, rendered, vs the recording (semitone
//           spectrogram, no shift, lag -1..+4 s): the picked block scores highest
//  matrix   our render of song i vs the recording of song j: row i's best is j = i
//  pitch    best transposition over -12..+12 semitones is 0
//  channel  leaving out a channel with >= 5% of the notes lowers the score (listed if not)
//  tempo    note-chroma fit over time scales 0.5..2 step 0.01: peak within 0.99..1.01
//  loop     the recording's self-similarity over periods 0.9..1.1 x ours peaks within 1%
//           of ours, measured from the loop start (so it repeats from there, not the top)
//  control  another song's render and ours shifted 7 s must score < true - 0.10;
//           else that check says "cannot tell" and is not a pass
import { readFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { loadPSFChain, assembleRam, scanMagic, libKey } from "./psf.mjs";
import { psfSong } from "./capture.mjs";
import { firstSEQ, secondsAt } from "./seq.mjs";
import { seqNotes } from "./notes.mjs";
import { renderSpu } from "./spu-render.mjs";

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf("--" + n); return i >= 0 ? args.splice(i, 2)[1] : null; };
const player = opt("player"), out = opt("out"), SECS = +(opt("seconds") || 40);
const [dir, ...songs] = args;
if (!player || !out || !dir || !songs.length) { console.error("usage: node tools/psx/verify-rip.mjs --player <bin> --out <wav dir> [--seconds 40] <album dir> <song>..."); process.exit(1); }
mkdirSync(out, {recursive: true});

const FR = 0.2, RATE = 22050;
const r2 = x => +x.toFixed(2);
const names = readdirSync(dir);
async function load(file) {
  const chain = await loadPSFChain(readFileSync(join(dir, file)), n => { const k = libKey(names, n); return k === undefined ? null : readFileSync(join(dir, k)); }, {name: file});
  return assembleRam(chain);
}
function readWav(p) {
  const b = readFileSync(p), s = new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) >> 1);
  const mono = new Float32Array(s.length >> 1);
  for (let i = 0; i < mono.length; i++) mono[i] = (s[2 * i] + s[2 * i + 1]) / 65536;
  // 44.1 kHz -> 22.05 kHz, pairwise mean
  const half = new Float32Array(mono.length >> 1);
  for (let i = 0; i < half.length; i++) half[i] = (mono[2 * i] + mono[2 * i + 1]) / 2;
  return half;
}
function recording(file, secs) {
  const w = join(out, basename(file).replace(/\W+/g, "_") + "-" + secs + ".wav");
  if (!existsSync(w)) execFileSync("nice", ["-n", "15", player, join(dir, file), w, String(secs)], {stdio: "pipe", timeout: 600000});
  return readWav(w);
}
// semitone magnitudes per frame (Goertzel, MIDI lo..hi-1), folded to 12 when asked
function semis(mono, fold = false, lo = 36, hi = 96) {
  const N = Math.round(FR * RATE), F = Math.floor(mono.length / N), C = [];
  for (let f = 0; f < F; f++) {
    const v = new Float64Array(fold ? 12 : hi - lo);
    for (let m = lo; m < hi; m++) {
      const c = 2 * Math.cos(2 * Math.PI * 440 * 2 ** ((m - 69) / 12) / RATE);
      let s1 = 0, s2 = 0;
      for (let i = f * N; i < (f + 1) * N; i++) { const s0 = mono[i] + c * s1 - s2; s2 = s1; s1 = s0; }
      v[fold ? m % 12 : m - lo] += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2));
    }
    C.push(v);
  }
  return norm(C);
}
function norm(C) { return C.map(v => { const s = Math.hypot(...v); return s > 0 ? v.map(x => x / s) : v; }); }
// mean frame cosine at the best lag in -1..+4 s; `sh` shifts B's bins
function fit(A, B, sh = 0) {
  let best = {r: -1, lag: 0};
  for (let lag = Math.round(-1 / FR); lag <= Math.round(4 / FR); lag++) {
    let s = 0, n = 0;
    for (let f = 0; f < A.length; f++) {
      const k = f - lag; if (k < 0 || k >= B.length) continue;
      let d = 0; const L = A[f].length;
      for (let j = 0; j < L; j++) { const jj = j - sh; if (jj >= 0 && jj < L) d += A[f][j] * B[k][jj]; }
      s += d; n++;
    }
    const r = n ? s / n : 0;
    if (r > best.r) best = {r, lag: +(lag * FR).toFixed(1)};
  }
  return best;
}
// fit over our time scaled by k = ours/theirs in 0.85..1.15: a tempo error
// must not pass for a wrong block or song -> {r, lag, k}
const scaled = (B, k) => { const out = []; for (let f = 0; Math.round(f * k) < B.length; f++) out.push(B[Math.round(f * k)]); return out; };
function fitS(A, B, sh = 0) {
  let best = {r: -1};
  for (let k = 0.85; k <= 1.1501; k += 0.01) { const q = fit(A, scaled(B, k), sh); if (q.r > best.r) best = {...q, k: r2(k)}; }
  return best;
}
// note chroma over F frames, the loop unrolled; time scaled by `sc`, delayed by `delay` s
function noteChroma(seq, notes, F, {sc = 1, drop = -1, delay = 0} = {}) {
  const C = Array.from({length: F}, () => new Float64Array(12)), W = F * FR;
  const L = seq.loop && seq.loop.end > seq.loop.start ? seq.loop : null;
  const t0 = L ? secondsAt(seq, L.start) : 0, P = L ? secondsAt(seq, L.end) - t0 : 0;
  for (const n of notes) {
    if (n.drum || n.ch === drop) continue;
    const a = secondsAt(seq, n.tick), b = secondsAt(seq, Math.max(n.tick + 1, n.endTick ?? n.tick + 1));
    const reps = L && n.tick >= L.start && n.tick < L.end ? Math.ceil(W / Math.max(P, 0.5)) + 1 : 1;
    for (let r = 0; r < reps; r++) {
      const s = sc * (a + r * P) + delay, e = sc * (b + r * P) + delay;
      if (s >= W) break;
      for (let f = Math.max(0, Math.floor(s / FR)); f <= Math.min(F - 1, Math.floor(e / FR)); f++) C[f][((n.pitch % 12) + 12) % 12] += n.vel / 127;
    }
  }
  return norm(C);
}
async function ourAudio(result, secs) {
  const o = await renderSpu(result, {sampleRate: RATE, keepSeconds: secs});
  const mono = new Float32Array(Math.round(secs * RATE));
  for (const t of Object.values(o)) if (t && t.l) for (let i = 0; i < t.l.length && i < mono.length; i++) mono[i] += (t.l[i] + t.r[i]) / 2;
  return mono;
}

const caps = [];
for (const file of songs) {
  const {ram, ranges} = await load(file);
  const song = psfSong(ram, ranges, file), seq = song.result.seq;
  const pickLine = seq.warnings.find(w => w.startsWith("song: ")) || "song: (a SEQ)";
  const pick = +(/sequence (\d+) of/.exec(pickLine) || [0, 0])[1];
  const L = seq.loop, intro = L ? secondsAt(seq, L.start) : 0, P = L ? secondsAt(seq, L.end) - intro : 0;
  const secs = Math.min(150, Math.max(SECS, L && P > 2 ? Math.ceil(intro + 2 * P + 3) : SECS));
  caps.push({file, ram, song, seq, pick, pickLine, intro, P, rec: recording(file, secs)});
}
for (const c of caps) { c.A12 = semis(c.rec.subarray(0, SECS * RATE), true); c.A = semis(c.rec.subarray(0, SECS * RATE)); c.ours = semis(await ourAudio(c.song.result, SECS * 1.2)); }

for (const [i, c] of caps.entries()) {
  const row = {song: c.file, pick: c.pickLine.slice(6), notes: c.song.result.notes.length};
  const F = c.A12.length, mine = noteChroma(c.seq, c.song.result.notes, F);
  // block identity
  if (+(/of (\d+)/.exec(c.pickLine) || [0, 1])[1] > 1) {
    const f = firstSEQ(c.ram, scanMagic(c.ram).seq);
    row.block = {};
    for (const [k, s] of f.parsed.sequences.entries()) {
      if (s.error) continue;
      const res = seqNotes(s, {vab: c.song.result.vab}); // the bank the capture placed
      if (!res.notes.length) continue;
      const q = fitS(c.A, semis(await ourAudio(res, SECS * 1.2)));
      row.block[k] = r2(q.r); row.block["k" + k] = q.k;
    }
    const best = Object.entries(row.block).filter(e => !e[0].startsWith("k")).sort((a, b) => b[1] - a[1])[0];
    row.block.pass = !!best && +best[0] === c.pick;
  }
  // matrix row
  row.matrix = caps.map(o => r2(fitS(o.A, c.ours).r));
  row.matrixPass = row.matrix.indexOf(Math.max(...row.matrix)) === i;
  // pitch
  let bp = {r: -1, sh: 0};
  const truth = fitS(c.A, c.ours), K = truth.k;
  for (let sh = -12; sh <= 12; sh++) { const q = fit(c.A, scaled(c.ours, K), sh); if (q.r > bp.r) bp = {r: q.r, sh}; }
  const ctrlAudio = caps.length > 1 ? fitS(c.A, caps[(i + 1) % caps.length].ours).r : null;
  const shifted = fit(c.A, scaled([...Array(Math.round(7 / FR)).fill(new Float64Array(60)), ...c.ours], K)).r;
  const telling = (ctrlAudio == null || ctrlAudio < truth.r - 0.1) && shifted < truth.r - 0.1;
  row.pitch = {shift: bp.sh, r: r2(truth.r), lag: truth.lag, audioScale: K, control: ctrlAudio == null ? null : r2(ctrlAudio), shifted7s: r2(shifted), pass: telling ? bp.sh === 0 : "cannot tell"};
  // channels
  const a = fit(c.A12, mine).r, cnt = new Map();
  for (const n of c.song.result.notes) if (!n.drum) cnt.set(n.ch, (cnt.get(n.ch) || 0) + 1);
  const tot = [...cnt.values()].reduce((x, y) => x + y, 0), flat = [];
  for (const [ch, k] of cnt) { if (k < 0.05 * tot) continue; if (fit(c.A12, noteChroma(c.seq, c.song.result.notes, F, {drop: ch})).r >= a - 0.005) flat.push(ch); }
  const ctrlNotes = caps.length > 1 ? fit(c.A12, noteChroma(caps[(i + 1) % caps.length].seq, caps[(i + 1) % caps.length].song.result.notes, F)).r : null;
  const shiftedNotes = fit(c.A12, noteChroma(c.seq, c.song.result.notes, F, {delay: 7})).r;
  const notesTell = (ctrlNotes == null || ctrlNotes < a - 0.1) && shiftedNotes < a - 0.1;
  row.channel = {r: r2(a), control: ctrlNotes == null ? null : r2(ctrlNotes), shifted7s: r2(shiftedNotes), noEffect: flat, pass: notesTell ? flat.length === 0 : "cannot tell"};
  // tempo sweep
  let bs = {r: -1, sc: 1};
  for (let sc = 0.5; sc <= 2.0001; sc += 0.01) { const q = fit(c.A12, noteChroma(c.seq, c.song.result.notes, F, {sc})); if (q.r > bs.r) bs = {r: q.r, sc: r2(sc)}; }
  row.tempo = {peak: bs.sc, pass: notesTell ? bs.sc >= 0.99 && bs.sc <= 1.01 : "cannot tell"};
  // loop
  if (c.P > 2) {
    const C = semis(c.rec, true), sim = p => { const k = Math.round(p / FR); let s = 0, n = 0; for (let f = Math.round(c.intro / FR); f + k < C.length; f++) { let d = 0; for (let j = 0; j < 12; j++) d += C[f][j] * C[f + k][j]; s += d; n++; } return n ? s / n : 0; };
    let best = {s: -1, p: c.P};
    for (let x = 0.9; x <= 1.1001; x += 0.0025) { const s = sim(c.P * x); if (s > best.s) best = {s, p: c.P * x}; }
    row.loop = {intro: r2(c.intro), period: r2(c.P), peakAt: r2(best.p), sim: r2(sim(c.P)), pass: Math.abs(best.p / c.P - 1) <= 0.01 || Math.abs(best.p - c.P) <= FR};
  }
  console.log(JSON.stringify(row));
}
