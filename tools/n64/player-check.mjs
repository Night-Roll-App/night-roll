// tools/n64/player-check.mjs <album.zip | folder of zips> [--only a,b] [--songs 0] [--pick 3,7] [--secs 120] [--out file.json] [--list]
// Compares what the Retro Player puts out for an N64 song with what the game's own sound code puts out, start to end.
//
// Every earlier check stopped short of that: the library test measures the render before the player's graph, the notes
// check compared the capture alone. A part the player drops, a pan applied twice or a wrong song passes both (#3827).
//
//   ours    the file goes through the app's own import (tools/library-test.mjs openApp), its render through the app's own
//           rules for which part sounds, on which track, panned how and at what gain (chipPartTrack, trackPanNow,
//           songGainDb) — in memory; nothing is played.
//   theirs  a program outside this repo runs the game's code: NR_USF_PCM=<program>, called as
//           <program> <seconds> <out.s16> <flags> <section files…>, prints the sample rate. lazyusf2 does (it holds
//           GPL-2 code, so it stays outside). Flags: c = _enablecompare, f = _enableFIFOfull, l = low-level sound, i = a task of
//           the RSP ends at once (lazyusf2: g_delay_sp = 0 after the first usf_render; see gameSound).
//
// One line a song: like (0..1, the notes over time: both spectra in semitones), other (the best of the album's other
// songs), drift (ms the two run apart by the end), level (dB, ours before the song gain; the emulator's own scale is
// about 6 dB below), swing (how far the level difference moves within the song), tone (dB, the colour of the sound:
// octave bands), side (dB, left against right), lost (rendered parts that no track of the song plays). Songs the emulator cannot play
// are "not compared", never good. tools/library-test.mjs exact runs the same comparison over a library.
import "../vm-flag.mjs";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { openApp, zipFiles } from "../library-test.mjs";
import { RUNNERS } from "../chip-worker.mjs";
import { spread } from "../../src/import/song-check.js";
import { loudMeter, songGainDb } from "../../src/audio/loudness.js";
import { tickSeconds } from "./seq-libultra.mjs";

const RATE = 32000, N = 8192, HOP = 2048, BANDS = 84, LOW = 32.7;
// A song outside any of these is named. lead: it must be this much more like its own song than like any other, but for a
// song the game itself plays so alike (twin: the game's two are as like each other as ours is to the other, less this).
// drift: ms, and driftBy: more for each second compared. The SDK's player keeps a tick as a whole number of µs, rounded
// down, so the game runs up to 0.15 % ahead of the written tempo: 90 ms a minute, which nobody hears.
export const GOOD = {like: 0.7, lead: 0.1, twin: 0.05, drift: 60, driftBy: 1.5, swing: 6, tone: 9, side: 4};
const lead = like => Math.min(GOOD.lead, 2 * (1 - like)); // a song that is its own to 0.98 leaves no room for another
const apart = r => Math.abs(r.drift) > GOOD.drift + GOOD.driftBy * (r.heard || 0);

// ---- the picture of a sound: per hop the strength of each semitone, its level, left and right
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= N; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < N; i += len) for (let k = 0, c = 1, s = 0; k < h; k++) {
      const p = i + k, q = p + h, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
      const n = c * wr - s * wi; s = c * wi + s * wr; c = n;
    }
  }
}
const WIN = Float64Array.from({length: N}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
export function picture(L, R, rate) {
  const band = new Int16Array(N / 2).map((_, k) => { const m = k ? Math.round(12 * Math.log2(k * rate / N / LOW)) : -1; return m >= 0 && m < BANDS ? m : -1; });
  const rows = [], el = [], er = [];
  for (let at = 0; at + N <= L.length; at += HOP) {
    const re = new Float64Array(N), im = new Float64Array(N), b = new Float64Array(BANDS);
    let l = 0, r = 0;
    for (let i = 0; i < N; i++) { re[i] = L[at + i] * WIN[i]; im[i] = R[at + i] * WIN[i]; }
    for (let i = 0; i < HOP; i++) { l += L[at + i] ** 2; r += R[at + i] ** 2; }
    fft(re, im);
    for (let k = 1; k < N / 2; k++) if (band[k] >= 0) b[band[k]] += re[k] ** 2 + im[k] ** 2 + re[N - k] ** 2 + im[N - k] ** 2; // |left|² + |right|²
    rows.push(b); el.push(l / HOP); er.push(r / HOP);
  }
  return {rows, l: el, r: er, hop: HOP / rate, env: envelope(L, R, rate)};
}
function envelope(L, R, rate) { // attacks, every 5 ms: for the time between the two
  const w = Math.round(rate / 200), out = [];
  let was = 0;
  for (let at = 0; at + w <= L.length; at += w) { let e = 0; for (let i = 0; i < w; i++) e += L[at + i] ** 2 + R[at + i] ** 2; e = Math.sqrt(e / w); out.push(Math.max(0, e - was)); was = e; }
  return out;
}
const flat = row => { const v = Array.from(row, x => Math.sqrt(x)); let m = 0; for (const x of v) m += x; m /= v.length; return v.map(x => x - m); };
export function likeness(a, b, lag, from = 0, to = Infinity) { // lag: hops b is late
  let xy = 0, xx = 0, yy = 0;
  a.flat = a.flat || a.rows.map(flat); b.flat = b.flat || b.rows.map(flat);
  for (let i = from; i < Math.min(to, a.rows.length); i++) { const u = a.flat[i], v = b.flat[i + lag]; if (!v) continue; for (let k = 0; k < BANDS; k++) { xy += u[k] * v[k]; xx += u[k] ** 2; yy += v[k] ** 2; } }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}
export function bestLag(a, b, lo = -8, hi = 60) { let best = -1, at = 0; for (let lag = lo; lag <= hi; lag++) { const c = likeness(a, b, lag, 0, 400); if (c > best) { best = c; at = lag; } } return {lag: at, like: likeness(a, b, at)}; }
function attackLag(a, b, from, to, about, reach) { // ×5 ms, around `about`
  let best = -1, at = about;
  for (let lag = about - reach; lag <= about + reach; lag++) { let xy = 0, xx = 0, yy = 0; for (let i = from; i < to; i++) { const u = a[i], v = b[i + lag]; if (u === undefined || v === undefined) continue; xy += u * v; xx += u * u; yy += v * v; } const c = xx && yy ? xy / Math.sqrt(xx * yy) : 0; if (c > best) { best = c; at = lag; } }
  return at;
}
const dB = x => x > 0 ? 10 * Math.log10(x) : -Infinity, sum = a => a.reduce((x, y) => x + y, 0), mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
export function compare(ours, game) {
  const {lag, like} = bestLag(ours, game), from = Math.max(0, -lag);
  const o = i => ours.l[i] + ours.r[i], g = i => game.l[i + lag] + game.r[i + lag];
  let n = Math.min(ours.rows.length, game.rows.length - lag);
  // the rest after the last note is no music: the time between the two and their levels are not read from it
  { let a = 0, b = 0; for (let i = from; i < n; i++) { a += o(i); b += g(i); } while (n > from + 1 && o(n - 1) * (n - from) < a * 10 ** -3.5 && g(n - 1) * (n - from) < b * 10 ** -3.5) n--; }
  let eo = 0, eg = 0; for (let i = from; i < n; i++) { eo += o(i); eg += g(i); }
  // the level second by second, where the game is within 25 dB of its own average
  const step = Math.round(1 / ours.hop), diffs = [];
  for (let i = from; i + step <= n; i += step) { let a = 0, b = 0; for (let j = i; j < i + step; j++) { a += o(j); b += g(j); } if (dB(b / step) > dB(eg / (n - from)) - 25) diffs.push(dB(a + 1e-12) - dB(b + 1e-12)); }
  const m = diffs.length ? mid(diffs) : 0, off = diffs.map(d => Math.abs(d - m)).sort((x, y) => x - y);
  // its colour: seven octaves, each against the whole
  const oct = (p, s, lagged) => { const t = new Float64Array(7); for (let i = from; i < n; i++) { const r = p.rows[i + (lagged ? lag : 0)]; for (let k = 0; k < BANDS; k++) t[Math.floor(k / 12)] += r[k]; } const all = sum([...t]); return [...t].map(x => dB(x / all)); };
  const A = oct(ours, 0, false), B = oct(game, 0, true), tones = A.map((x, i) => Math.max(x, B[i]) > -25 ? Math.abs(x - B[i]) : 0);
  const bal = (p, l) => { let a = 0, b = 0; for (let i = from; i < n; i++) { a += p.l[i + l]; b += p.r[i + l]; } return dB(a) - dB(b); };
  const five = ours.hop / 0.005, w = Math.min(3000, Math.floor(ours.env.length / 2)), start = Math.max(0, Math.round(from * five)), about = Math.round(lag * five);
  const l0 = attackLag(ours.env, game.env, start, start + w, about, 20), rows = Math.round(w / five), tail = Math.max(from, n - rows);
  // where the end fits, to a hop; its attacks say it finer. Another place than the start's only when it fits clearly
  // better: a drum roll or a held chord fits as well a second away, and two sounds that agree were called
  // 1 s apart. No further than 6 % of what was compared, for the same reason
  let end = lag, best = likeness(ours, game, lag, tail, n) + 0.03; const far = Math.min(16, 1 + Math.ceil(0.06 * n)); for (let k = lag - far; k <= lag + far; k++) { const c = likeness(ours, game, k, tail, n); if (c > best) { best = c; end = k; } }
  const l1 = attackLag(ours.env, game.env, Math.max(start, Math.round(n * five) - w), Math.round(n * five), l0 + Math.round((end - lag) * five), 12);
  return {like, lag: +(lag * ours.hop).toFixed(2), drift: (l1 - l0) * 5, level: dB(eo) - dB(eg), swing: off.length ? off[Math.floor(off.length * 0.9)] : 0, tone: Math.max(...tones), side: Math.abs(bal(ours, 0) - bal(game, lag)), left: +bal(ours, 0).toFixed(1), gameLeft: +bal(game, lag).toFixed(1), heard: n * ours.hop};
}

// Nintendo's own drivers (EAD) count the picture's frames, and the emulator lets them come about 5 % slow (measured in
// docs/plans/2026-12-02-n64-ead-family.md): such a song is compared along a stretched time, and the line says so.
export function stretched(p, by) {
  const at = (a, f) => Array.from({length: Math.floor(a.length / by)}, (_, i) => a[Math.min(a.length - 1, Math.round(i * by))]);
  return {rows: at(p.rows), l: at(p.l), r: at(p.r), hop: p.hop, env: at(p.env)};
}
export function bestCompare(a, b, ead = false) {
  let c = compare(a, b);
  if (!ead || (c.like >= GOOD.like && !apart(c))) return c; // any other driver at another speed is our fault
  const plain = c;
  for (let by = 1.03; by < 1.0605; by += 0.0025) { const q = compare(a, stretched(b, by)); if (q.like > c.like + 0.1) c = {...q, slow: +((by - 1) * 100).toFixed(2)}; else if (c.slow && q.like > c.like) c = {...q, slow: +((by - 1) * 100).toFixed(2)}; }
  // a jingle of Nintendo's own driver is too short for the 5 % to spoil its likeness: there it is enough that the
  // stretch these songs all have (4 to 5.5 %) brings the end together and fits no worse
  if (c === plain && c.like >= GOOD.like) for (let by = 1.04; by < 1.0555; by += 0.0025) { const q = compare(a, stretched(b, by)); if (!apart(q) && q.like >= c.like) c = {...q, slow: +((by - 1) * 100).toFixed(2)}; }
  return c;
}

// A stretched picture keeps the pitches the emulator made at its own speed, and a roll of quick strikes is a sound of
// its own there: each strike cuts the one before at another place, so the notes that ring out of it are others (the
// strikes come 16 a second, in the emulator 15.3). Such a song is played by us as slowly as the emulator plays it, and
// the two sounds are compared as they are, against the same limits. render(by) → our picture, `by` times as slow.
export const PACES = [1.03, 1.035, 1.04, 1.045, 1.05, 1.055];
export async function atItsPace(c, b, render) {
  const fine = q => q.like >= GOOD.like && q.swing <= GOOD.swing && q.tone <= GOOD.tone && q.side <= GOOD.side && !(apart(q) && !q.slow);
  if (fine(c)) return c;
  let best = c;
  for (const by of PACES) { const q = compare(await render(by), b); if (q.like > best.like && !apart(q)) best = {...q, slow: +((by - 1) * 100).toFixed(2), replayed: true}; }
  return best;
}

// A song that draws its next section by lot (the reader's answer says where: res.picks): we play every section once, in
// order, the game in an order of its own. Each section the game played is looked for among ours and the two are compared
// against the same limits; what the song gets is its worst section. at: the rows of ours where a section starts, and the
// end. → compare's answer with sections: which of ours the game drew, in turn; null when there is nothing to go by.
export function bySections(ours, game, at) {
  const five = ours.hop / 0.005, cut = (p, from, to) => ({rows: p.rows.slice(from, to), l: p.l.slice(from, to), r: p.r.slice(from, to), hop: p.hop, env: p.env.slice(Math.round(from * five), Math.round(to * five))});
  const parts = at.slice(0, -1).map((f, i) => cut(ours, f, at[i + 1])).map((p, i) => ({p, i, n: p.rows.length})).filter(x => x.n * ours.hop >= 2), got = [];
  for (let g = 0; parts.length > 1;) {
    const from = Math.max(0, g - 6);
    let best = null;
    for (const x of parts) { if (from + x.n > game.rows.length) continue; const b = cut(game, from, from + x.n + 60), c = bestLag(x.p, b, 0); if (!best || c.like > best.like) best = {...c, x, b}; }
    if (!best) break;
    got.push({...compare(best.x.p, best.b), i: best.x.i, n: best.x.n});
    g = from + best.lag + best.x.n;
  }
  if (got.length < 2) return null;
  const worst = k => Math.max(...got.map(q => Math.abs(q[k])));
  return {...got[0], like: Math.min(...got.map(q => q.like)), drift: worst("drift"), level: mid(got.map(q => q.level)), swing: worst("swing"), tone: worst("tone"), side: worst("side"), heard: Math.min(...got.map(q => q.heard)), sections: got.map(q => q.i)};
}

// ---- ours: the song as the player mixes it. app: the vm; r: impCaptureRun's answer; a part no track plays is not heard
// slow: every tick that many times as long (atItsPace)
export async function playerMix(app, M, {bytes, libs, slot, tracks, secs, slow = 1}) {
  const run = RUNNERS.usf, res = await run.run(M, run.parse(M)(bytes, libs), slot, secs, () => {});
  if (slow !== 1) res.result = {...res.result, tempos: res.result.tempos.map(t => ({...t, bpm: t.bpm / slow}))};
  const st = run.stream(M, res, {sampleRate: RATE});
  const names = st.tracks, C = app.context;
  C.__names = names; C.__tracks = tracks;
  C.__stereo = !!run.stereo; // the app asks its rendered buffers whether a part has its place already (chipPlaced); with none it panned every part twice
  const how = JSON.parse(app.run(`(() => { S.song = {tracks: __tracks}; const at = __names.map(n => chipPartTrack(n)); S.levels = {console: 1, synth: 1, chipTracks: new Set(at.filter(i => i >= 0))}; chip.pcm = __stereo ? Object.fromEntries(__names.map(n => [n, {l: 1}])) : null; return JSON.stringify(at.map(i => i < 0 ? null : {ti: i, pan: (typeof trackPanNow === "function" ? trackPanNow : trackPan)(i)})); })()`));
  const len = Math.min(st.frames, Math.round((secs + (st.leadSec || 0)) * RATE)), L = new Float32Array(len), R = new Float32Array(len), lost = new Set(), heard = new Set(), all = loudMeter(RATE);
  for (let at = 0; at < len;) {
    const n = Math.min(RATE, len - at), got = st.render(n), wl = new Float32Array(n), wr = new Float32Array(n);
    names.forEach((name, i) => {
      const x = got[name]; if (!x) return;
      const l = x.l || x, r = x.r || x, g = x.l ? 1 : Math.SQRT1_2, h = how[i];
      let any = 0; for (let k = 0; k < n; k += 13) any = Math.max(any, Math.abs(l[k]), Math.abs(r[k]));
      if (any > 1e-4) (h ? heard : lost).add(name);
      for (let k = 0; k < n; k++) { wl[k] += l[k] * g; wr[k] += r[k] * g; }
      if (!h) return;
      const p = h.pan, c = Math.cos((p <= 0 ? p + 1 : p) * Math.PI / 2), s = Math.sin((p <= 0 ? p + 1 : p) * Math.PI / 2); // StereoPanner over a stereo source
      for (let k = 0; k < n; k++) { const a = l[k] * g, b = r[k] * g; if (p <= 0) { L[at + k] += a + b * c; R[at + k] += b * s; } else { L[at + k] += a * c; R[at + k] += b + a * s; } }
    });
    all.push(wl, wr); at += n; // the level the player measures: every rendered part, whether it plays or not
  }
  const m = all.result(), out = loudMeter(RATE); out.push(L, R);
  const picks = res.result && res.result.picks || [];
  return {L, R, ead: !!(res.result && res.result.gen), picks: picks.map(t => tickSeconds(res.result.tempos, t)), lost: [...lost], heard: [...heard], song: m, gain: songGainDb(m), out: +(out.result().lufs + songGainDb(m)).toFixed(1)};
}

// ---- theirs
const sections = b => { const d = Buffer.from(b.buffer, b.byteOffset, b.byteLength); return d.subarray(16, 16 + d.readUInt32LE(4)); };
// A song that hangs is tried once more with flag i. One set hangs without it, every song: the emulator lets a graphics
// task last a while, the game's scheduler then finds it running when the sound's turn comes and asks whether it gave way
// (osSpTaskYielded) — which never happened while the rip was made, so that function is not in it, and the scheduler
// stops for good. rip: what is known of this rip, {hangs: true} after the first such song.
export function gameSound(prog, dir, song, rip = {}, wait = 60000) {
  if (rip.hangs) return runGame(prog, dir, song, "i", wait);
  try { return runGame(prog, dir, song, "", wait); } catch (err) { if (err.code !== "ETIMEDOUT") throw err; }
  const r = runGame(prog, dir, song, "i", wait);
  rip.hangs = true;
  return r;
}
function runGame(prog, dir, {bytes, libs, secs, tags}, more, wait) {
  const files = [...Object.values(libs), bytes].map((b, i) => { const f = path.join(dir, "s" + i); writeFileSync(f, sections(b)); return f; }), out = path.join(dir, "o.s16");
  const has = k => Object.keys(tags || {}).some(t => t.toLowerCase() === k && tags[t] !== "0"), flags = "-" + (has("_enablecompare") ? "c" : "") + (has("_enablefifofull") ? "f" : "") + (process.env.NR_USF_LOW ? "l" : "") + more;
  const rate = +execFileSync(prog, [String(secs), out, flags, ...files], {stdio: ["ignore", "pipe", "ignore"], timeout: wait}).toString().trim() || 0, b = readFileSync(out), n = b.length >> 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = b.readInt16LE(i * 4) / 32768; R[i] = b.readInt16LE(i * 4 + 2) / 32768; }
  return {L: atRate(L, rate), R: atRate(R, rate), rate: RATE};
}
// the pictures are compared row by row, and a row is a number of samples: both sounds at one rate (many games mix at 22 kHz)
export function atRate(x, rate) {
  if (rate === RATE) return x;
  const n = Math.floor(x.length * RATE / rate), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * rate / RATE, k = p | 0, f = p - k; o[i] = x[k] * (1 - f) + (x[k + 1] || 0) * f; }
  return o;
}
export function verdict(r) {
  if (r.error) return "refused";
  const bad = [];
  if (r.lost.length) bad.push(r.lost.length + " of " + (r.lost.length + r.parts) + " parts not played");
  if (r.like < GOOD.like) bad.push("not the same music");
  if (r.other > r.like - lead(r.like)) bad.push("as much like " + r.otherAt);
  if (!r.slow && apart(r)) bad.push("runs apart");
  if (r.swing > GOOD.swing) bad.push("loudness moves differently");
  if (r.tone > GOOD.tone) bad.push("other colour of sound");
  if (r.side > GOOD.side) bad.push("left and right differ");
  return bad.join(", ") || "good";
}

const f1 = (x, d = 1) => Number.isFinite(x) ? x.toFixed(d) : "-";
export const sayRow = r => r.say + (r.error ? " (" + r.error + ")" : ` | like ${f1(r.like, 2)} other ${f1(r.other, 2)} drift ${r.drift} ms${r.slow ? " (the emulator plays it " + r.slow + " % slow)" : ""}${r.sections ? " (drawn by lot; the game played our sections " + r.sections.join(", ") + ")" : ""} level ${f1(r.level)} swing ${f1(r.swing)} tone ${f1(r.tone)} side ${f1(r.side)} parts ${r.parts} lost ${r.lost.length} | song ${r.song} LUFS gain ${r.gain} plays at ${r.out}`);
// One open album (openApp's open): songs `pick` (row numbers) compared. → rows {n, title, say, …}; say: "good", what is
// wrong, or, with none: true, why there is nothing to compare with (the emulator gave up or stayed silent).
export async function compareAlbum(app, o, {prog, dir, secs: max = 120, pick = [...o.list.keys()], name = ""}) {
  const M = o.sess.M, rows = [], pics = [], rip = {};
  let stuck = 0; // songs in a row the emulator hung in: after three it plays none of this rip (a minute each to find out)
  for (const j of pick) {
    const e = o.list[j], bytes = o.sess.rows[e.n].bytes, r = {album: name, n: j + 1, title: e.title};
    rows.push(r);
    let theirs = false;
    if (stuck >= 3) { Object.assign(r, {none: true, error: "the emulator does not play this game's rip"}); continue; }
    try {
      app.app.context.__n = e.n;
      const cap = await app.app.run("impCaptureRun(S.nsfSess, __n)");
      if (!cap) throw new Error("silent");
      const secs = Math.max(1, Math.min(max, cap.cap.secs)), mix = await playerMix(app.app, M, {bytes, libs: o.libs, slot: 1, tracks: cap.tracks, secs}), u = M.parseUSF(bytes);
      theirs = true;
      const game = gameSound(prog, dir, {bytes, libs: o.libs, secs: secs + 4, tags: {...Object.assign({}, ...Object.values(o.libs).map(b => M.parseUSF(b).tags)), ...u.tags}}, rip);
      theirs = false; stuck = 0;
      if (!game.L.some(x => Math.abs(x) > 1e-3)) { Object.assign(r, {none: true, error: "the game's code gave no sound in the emulator"}); continue; }
      const a = picture(mix.L, mix.R, RATE), b = picture(game.L, game.R, game.rate);
      pics.push({r, a, b});
      Object.assign(r, {secs: +secs.toFixed(1), parts: mix.heard.length, lost: mix.lost, song: mix.song.lufs, gain: +mix.gain.toFixed(1), out: mix.out}, bestCompare(a, b, mix.ead));
      if (mix.ead) Object.assign(r, await atItsPace(r, b, async slow => { const m = await playerMix(app.app, M, {bytes, libs: o.libs, slot: 1, tracks: cap.tracks, secs, slow}); return picture(m.L, m.R, RATE); }));
      if (mix.picks.length > 1 && verdict({...r, other: 0}) !== "good") {
        const slow = 1 + (r.slow || 4.5) / 100, m = await playerMix(app.app, M, {bytes, libs: o.libs, slot: 1, tracks: cap.tracks, secs: cap.cap.secs * slow, slow}), p = picture(m.L, m.R, RATE);
        const c = bySections(p, b, [0, ...m.picks.map(t => Math.round(t / p.hop)), p.rows.length].filter((x, i, all) => i === 0 || x > all[i - 1]));
        if (c && c.like > r.like) Object.assign(r, c, {slow: +((slow - 1) * 100).toFixed(2)});
      }
    } catch (err) { r.error = theirs ? "the emulator did not finish this song" : String(err && err.message || err).slice(0, 200); if (theirs) { r.none = true; stuck++; } }
  }
  for (const p of pics) { p.r.other = 0; for (const q of pics) if (q !== p) {
    const c = bestLag(p.a, q.b, -8, 40).like;
    if (c > p.r.other && c > p.r.like - lead(p.r.like) && bestLag(p.b, q.b, -40, 40).like > c - GOOD.twin) { (p.r.twins = p.r.twins || []).push(q.r.title); continue; } // the game's own two are as alike
    if (c > p.r.other) { p.r.other = c; p.r.otherAt = q.r.title; }
  } }
  for (const r of rows) r.say = r.none ? "not compared" : verdict(r);
  return rows;
}

async function main() {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf("--" + k); return i < 0 ? d : args[i + 1]; };
  const prog = process.env.NR_USF_PCM, at = args[0], max = +opt("secs", 120), some = +opt("songs", 0), pickN = opt("pick", "").split(",").filter(Boolean).map(Number), only = (opt("only", "") || "").split(",").filter(Boolean);
  if (!at || !prog) { console.log("usage: NR_USF_PCM=<program> node tools/n64/player-check.mjs <album.zip | folder> [--only a,b] [--songs n] [--pick 3,7] [--secs s] [--out file.json] [--list]"); process.exit(2); }
  const zips = (statSync(at).isDirectory() ? readdirSync(at).filter(f => /\.zip$/i.test(f)).sort().map(f => path.join(at, f)) : [at]).filter(f => !only.length || only.includes(path.basename(f).replace(/\.zip$/i, "")));
  const app = await openApp(), dir = mkdtempSync(path.join(tmpdir(), "nr-usf-")), all = [];
  try {
    for (const z of zips) {
      const name = path.basename(z).replace(/\.zip$/i, ""), albums = await app.albumsOf(await zipFiles(z));
      for (let i = 0; i < albums.length; i++) {
        if (albums[i].kind !== "usf") continue;
        const o = await app.open(i), pick = pickN.length ? pickN.filter(n => n <= o.list.length).map(n => n - 1) : some ? spread(o.list.length, some) : [...o.list.keys()];
        const rows = await compareAlbum(app, o, {prog, dir, secs: max, pick, name}), none = rows.filter(r => r.none).length, ok = rows.filter(r => r.say === "good").length;
        for (const r of rows) if (args.includes("--list") || r.say !== "good") console.log(`${name} ${r.n} ${r.title}: ${sayRow(r)}`);
        console.log(`${name}: ${rows.length - none} of ${o.list.length} songs compared, ${ok} good, ${rows.length - none - ok} not${none ? ", " + none + " with nothing to compare" : ""}`);
        all.push(...rows);
      }
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
  if (opt("out")) writeFileSync(opt("out"), JSON.stringify(all, null, 1));
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) await main();
