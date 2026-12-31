// tools/import-audit.mjs <album dir|zip|file...> [--all] [--secs 30] [--below 90] [--out dir]
//                        [--voices] [--no-cache] [--ref <binary>] [--tools <dir>]
// Does an imported chip song sound like the real chip? One command, no AI in
// the loop (Josh #1606: "Is there any way we can check the import against the
// real sound"; #1619: "a script … as mechanical as possible"). Renders each
// song two ways, scores the match with fixed thresholds, prints a short table
// (songs under the threshold; --all: every song) and writes the full JSON
// report (default ~/.night-roll-ref/reports/). Exit 1 when any song is under
// the threshold (2 on an error). Results are cached by the file's hash plus
// the hash of the engine code and reference binary (~/.night-roll-ref/cache),
// so a re-run after no change costs nothing and a code change re-measures.
// Read the summary lines, never the audio.
//   ours — exactly what the app plays: CHIPS[kind]'s modules (read from the
//          app through the vm harness) driven by the chip worker's own
//          RUNNERS[kind].streamRun, one output per voice;
//   ref  — an independent, accurate emulator of the same chip (REFS below;
//          SNES: blargg's snes_spc from game-music-emu, built by
//          tools/chip-ref/build.sh into ~/.night-roll-ref/; NES and Game Boy:
//          the same project's Nsf_Emu / Gbs_Emu, LGPL 2.1), the mix and each
//          voice alone. A whole-soundtrack file (NES, Game Boy) gives a row a song.
// Facts only: the measurements below and a category per kind of mismatch.
// It never names a key, chord or meter.
//
// Per 20 ms frame, after a global gain match and a time alignment:
//   score    share of sounding voice-frames where ours is within 6 dB of ref
// and the reason categories, each a fixed threshold (reasonsOf):
//   missing notes   ref sounds, ours 12 dB+ under it, > 3% of sounding frames
//   extra notes     the reverse, > 3%
//   missing voice   a voice ref plays that ours never sounds (or the reverse)
//   octave / pitch  per voice, the median log-frequency shift mapping ours onto
//                   ref (±12 semitones = octave; ≥ 0.5 semitone = pitch)
//   tempo           alignment drift between the song's halves ≥ 40 ms
//   offset          ours starts ≥ 20 ms early/late
//   envelope/echo   ≥ 5% of frames 6-12 dB off with nothing missing: note
//                   shapes, release or echo tails
//   balance         a voice's median level ≥ 4 dB off the mix's
//   loudness        the whole mix ≥ 6 dB off (the app's stereo pair is −3 dB
//                   by design, NIGHT-ROLL.md "Console voice: SNES stereo")
//   timbre          mix 1/3-octave band distance > 6 dB
// --tools <dir>: render "ours" from another tools/ tree (an older engine: a
//   git archive of a commit), to measure a fix against the code before it.
// Rips are read in place (a zip is unpacked to a temp dir); nothing is written.
import "./vm-flag.mjs";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "../tests/harness.mjs";
import { gatherFiles } from "./import-set.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const FRAME_SEC = 0.02;
export const MATCH_DB = 6, GONE_DB = 12, FLOOR_BELOW_PEAK_DB = 50;
export const CATEGORY_SHARE = 0.03; // missing/extra frames above this share of sounding frames name the category

// A reference renderer per chip kind: render(path, secs, muteMask) -> {l, r, rate}, or all(bin, path, secs, track) ->
// {mix, voices} from one run. To add a chip: a reference emulator that can mute voices, and its voice count.
// highpass: the console's own output filter, which game-music-emu leaves out: without it every note leaves a rumble under
// 90 Hz behind that counts as sound the app does not have. It has a weak filter of its own instead (every sample keeps
// 255/256 of the sum), and that one alone rang on for 60 ms after a note, 45 dB up: in a song of short notes each third
// frame was "missing" (#3907). consoleFilter undoes it and puts the console's in its place.
const GME_KEEPS = 1 - 1 / 256;
export function consoleFilter(x, highpass, rate, keeps = GME_KEEPS) {
  const k = Math.exp(-2 * Math.PI * highpass / rate);
  let was = 0, y = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; y = k * y + v - keeps * was; was = v; x[i] = y; }
  return x;
}
const gmeRef = (voices, highpass = 0) => ({
  voices, rate: 32000, unpitched: [3], // the noise channel: no pitch to compare
  bin: () => process.env.NR_REF_GME || path.join(homedir(), ".night-roll-ref", "refgme"),
  all(bin, file, secs, track) {
    const tmp = mkdtempSync(path.join(tmpdir(), "nr-ref-"));
    try {
      const out = path.join(tmp, "o.raw");
      execFileSync(bin, [file, String(track), String(secs), "32000", out], {stdio: ["ignore", "pipe", "pipe"]});
      const b = readFileSync(out), n = Math.floor(secs * 32000), parts = [];
      for (let at = 0; at + n * 4 <= b.length; at += n * 4) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (b.readInt16LE(at + i * 4) + b.readInt16LE(at + i * 4 + 2)) / 65536; parts.push(x); }
      if (highpass) for (const x of parts) consoleFilter(x, highpass, 32000);
      return {mix: parts[0], voices: parts.slice(1, 1 + voices)};
    } finally { rmSync(tmp, {recursive: true, force: true}); }
  },
});
export const REFS = {
  // lows: what lies under this many Hz is taken from both sides before they are held against each other. A Game Boy channel
  // swings between nothing and its volume, so every drum begins with a step of half its volume; the emulator swings it
  // evenly about zero and has no step. In noise clocked far above what is heard the step is louder than the hiss, and
  // right drums were "too loud" (#3907).
  // maxLag 0: both start an NES song at the same moment, so a repeated bar is never taken for a shift
  nsf: {...gmeRef(5, 90), maxLag: 0}, gbs: {...gmeRef(4), lows: 120}, // voices in RUNNERS' own order: pulse, pulse, triangle / wave, noise, (samples)
  spc: {
    voices: 8, rate: 32000, handsOut: true, // its drivers give a note to whichever voice is quietest at that moment
    bin: () => process.env.NR_REF_SPC || path.join(homedir(), ".night-roll-ref", "refspc"),
    render(bin, file, secs, mask) {
      const tmp = mkdtempSync(path.join(tmpdir(), "nr-ref-"));
      try {
        const out = path.join(tmp, "o.raw");
        execFileSync(bin, [file, String(secs), out, String(mask)]);
        const b = readFileSync(out), n = b.length >> 2, l = new Float32Array(n), r = new Float32Array(n);
        for (let i = 0; i < n; i++) { l[i] = b.readInt16LE(i * 4) / 32768; r[i] = b.readInt16LE(i * 4 + 2) / 32768; }
        return {l, r, rate: 32000};
      } finally { rmSync(tmp, {recursive: true, force: true}); }
    },
  },
};

// ---- signal facts ------------------------------------------------------------
const mono = s => { if (s instanceof Float32Array) return s; const m = new Float32Array(s.l.length); for (let i = 0; i < m.length; i++) m[i] = (s.l[i] + s.r[i]) / 2; return m; };
const toDb = x => x > 1e-9 ? 20 * Math.log10(x) : -180;
export function frameDb(x, F) {
  const n = Math.floor(x.length / F), out = new Float64Array(n);
  for (let f = 0; f < n; f++) { let e = 0; for (let i = f * F; i < f * F + F; i++) e += x[i] * x[i]; out[f] = toDb(Math.sqrt(e / F)); }
  return out;
}
function fft(re, im) { // in place, length a power of two
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2], xi = im[i + k + len / 2];
        const vr = xr * cr - xi * ci, vi = xr * ci + xi * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const NFFT = 2048;
const HANN = Float64Array.from({length: NFFT}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT));
function power(x, center) { // |X|^2 of the Hann-windowed NFFT samples around `center`
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), s = center - NFFT / 2;
  for (let i = 0; i < NFFT; i++) { const k = s + i; re[i] = k >= 0 && k < x.length ? x[k] * HANN[i] : 0; }
  fft(re, im);
  const p = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return p;
}
// log-frequency spectrum, STEPS bins per semitone from LOG_LO Hz, dB floored 60 under its peak
const STEPS = 3, LOG_LO = 55, LOG_BINS = 84 * STEPS;
function logSpec(p, rate) {
  const out = new Float64Array(LOG_BINS); let mx = -180;
  for (let b = 0; b < LOG_BINS; b++) {
    const f0 = LOG_LO * 2 ** ((b - 0.5) / 12 / STEPS), f1 = LOG_LO * 2 ** ((b + 0.5) / 12 / STEPS);
    let i0 = Math.floor(f0 * NFFT / rate), i1 = Math.max(i0 + 1, Math.ceil(f1 * NFFT / rate)), e = 0;
    for (let i = i0; i < i1 && i < p.length; i++) e += p[i];
    out[b] = 10 * Math.log10(e / (i1 - i0) + 1e-12); if (out[b] > mx) mx = out[b];
  }
  for (let b = 0; b < LOG_BINS; b++) out[b] = Math.max(out[b], mx - 60) - (mx - 60);
  return out;
}
// the shift (in log bins) that best maps ours onto ref, ±MAXSHIFT
const MAXSHIFT = 25 * STEPS;
function bestShift(ref, ours) {
  let best = -Infinity, bs = 0;
  for (let s = -MAXSHIFT; s <= MAXSHIFT; s++) {
    let ab = 0, aa = 0, bb = 0;
    for (let b = Math.max(0, -s); b < LOG_BINS && b + s < LOG_BINS; b++) { const x = ref[b], y = ours[b + s]; ab += x * y; aa += x * x; bb += y * y; }
    const c = ab / Math.sqrt(aa * bb + 1e-12);
    if (c > best + 1e-9) { best = c; bs = s; }
  }
  return bs;
}
function bandsDb(p, rate) { // 1/3-octave bands 50 Hz-12.5 kHz
  const out = [];
  for (let k = 0; k < 25; k++) {
    const fc = 50 * 2 ** (k / 3), i0 = Math.floor(fc * 2 ** (-1 / 6) * NFFT / rate), i1 = Math.max(i0 + 1, Math.ceil(fc * 2 ** (1 / 6) * NFFT / rate));
    let e = 0; for (let i = i0; i < i1 && i < p.length; i++) e += p[i];
    out.push(10 * Math.log10(e + 1e-12));
  }
  return out;
}
function envLag(a, b, maxLag, f0 = 0, f1 = Math.min(a.length, b.length)) { // frame lag of b against a, on linear envelopes
  let best = -Infinity, bl = 0;
  for (let L = -maxLag; L <= maxLag; L++) {
    let ab = 0, aa = 0, bb = 0;
    for (let f = f0; f < f1; f++) { const g = f + L; if (g < 0 || g >= b.length) continue; const x = 10 ** (a[f] / 20), y = 10 ** (b[g] / 20); ab += x * y; aa += x * x; bb += y * y; }
    const c = ab / Math.sqrt(aa * bb + 1e-24);
    if (c > best) { best = c; bl = L; }
  }
  return bl;
}
function sampleLag(a, b, center, maxLag, win) { // sample lag of b against a near `center`
  let best = -Infinity, bl = 0;
  for (let L = -maxLag; L <= maxLag; L++) {
    let ab = 0;
    for (let i = center; i < center + win; i++) { const j = i + L; if (j >= 0 && j < b.length && i < a.length) ab += a[i] * b[j]; }
    if (ab > best) { best = ab; bl = L; }
  }
  return bl;
}
function shiftBy(x, lag) { const y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) { const j = i + lag; y[i] = j >= 0 && j < x.length ? x[j] : 0; } return y; }
const median = xs => { if (!xs.length) return null; const s = [...xs].sort((x, y) => x - y); return s[s.length >> 1]; };

// The same notes on other voices. Some Super Nintendo drivers read every voice's level off the chip and give the next note
// to the quietest. Two voices dying away are often level, and which one is lower then hangs on where the chip's own step
// counter stood when the game was switched on: a console does not hand them out alike twice, and the emulator we compare
// with starts that counter at a place of its own. So where voices disagree, each moment is held against the other as a
// set: a note counts when some voice of ours plays it, at its pitch and within MATCH_DB. A note that is missing, extra,
// at another pitch or another level still finds no partner. → per cent of the notes that found theirs
export function sameNotes(rv, ov, {F, nF, floor, gain, rate}) {
  const rD = rv.map(x => frameDb(x, F)), oD = ov.map(x => frameDb(x, F));
  let act = 0, ok = 0;
  for (let f = 0; f < nF; f += 5) {
    const c = f * F + (F >> 1), rs = rv.map((x, v) => v).filter(v => rD[v][f] > floor), os = ov.map((x, u) => u).filter(u => oD[u][f] - gain > floor);
    if (!rs.length && !os.length) continue;
    const spec = new Map(), at = (x, k) => { if (!spec.has(k)) spec.set(k, logSpec(power(x, c), rate)); return spec.get(k); };
    const fits = rs.map(v => os.filter(u => Math.abs(oD[u][f] - gain - rD[v][f]) <= MATCH_DB && (rD[v][f] <= floor + 10 || Math.abs(bestShift(at(rv[v], "r" + v), at(ov[u], "o" + u))) < STEPS / 2)));
    const held = new Map(), place = (i, seen) => fits[i].some(u => !seen.has(u) && (seen.add(u), !held.has(u) || place(held.get(u), seen)) && (held.set(u, i), true));
    let n = 0; for (let i = 0; i < rs.length; i++) if (place(i, new Set())) n++;
    ok += n; act += rs.length + os.length - n;
  }
  return act ? Math.round(100 * ok / act) : 100;
}

// ref/ours: {mix: Float32Array, voices: [Float32Array|null]} at one rate
export function compareRenders(ref, ours, rate, {unpitched = [], maxLag = 25, handsOut = false} = {}) {
  const F = Math.round(FRAME_SEC * rate);
  const rM = frameDb(ref.mix, F), oM0 = frameDb(ours.mix, F);
  const peak = Math.max(...rM), floor = Math.max(peak - FLOOR_BELOW_PEAK_DB, -90);
  const half = Math.floor(Math.min(rM.length, oM0.length) / 2);
  const lagF = envLag(rM, oM0, maxLag);
  // refine to samples at the loudest frame of the first half
  let loud = 0; for (let f = 1; f < half; f++) if (rM[f] > rM[loud]) loud = f;
  // …within an eighth of a frame of where the whole song's envelope, read eight times as finely, puts it: a held note's
  // wave repeats, and its best match alone was often whole periods away (20 ms: every short note then "missing")
  const E = F >> 3, near = lagF * 8 + envLag(frameDb(ref.mix, E), frameDb(shiftBy(ours.mix, lagF * F), E), maxLag ? 12 : 4);
  const lag = near * E + sampleLag(ref.mix, shiftBy(ours.mix, near * E), Math.max(0, loud * F - F), E, 4 * F);
  // drift: the lag tracked window by window (2 s), each searched ±3 frames from
  // the last — a free search per half locks onto a repeated bar instead
  const track = [];
  for (let f0 = 0, prev = lagF; f0 + 100 <= 2 * half; f0 += 100) {
    let e = 0; for (let f = f0; f < f0 + 100; f++) if (rM[f] > peak - 30) e++;
    if (e < 20) continue;
    let best = -Infinity, bl = prev;
    for (let L = prev - 3; L <= prev + 3; L++) {
      let ab = 0, aa = 0, bb = 0;
      for (let f = f0; f < f0 + 100; f++) { const g = f + L; if (g < 0 || g >= oM0.length) continue; const x = 10 ** (rM[f] / 20), y = 10 ** (oM0[g] / 20); ab += x * y; aa += x * x; bb += y * y; }
      const c = ab / Math.sqrt(aa * bb + 1e-24);
      if (c > best) { best = c; bl = L; }
    }
    track.push(bl); prev = bl;
  }
  const lagA = track.length ? track[0] : lagF, lagB = track.length ? track[track.length - 1] : lagF;
  const shift = x => shiftBy(x, lag);
  const oursMix = shift(ours.mix), oM = frameDb(oursMix, F);
  const nF = Math.min(rM.length, oM.length);
  const gains = []; for (let f = 0; f < nF; f++) if (rM[f] > floor && oM[f] > floor) gains.push(oM[f] - rM[f]);
  const gain = median(gains) ?? 0;
  // mix timbre: 1/3-octave band distance on sounding frames, every 5th frame
  const lsd = [];
  for (let f = 0; f < nF; f += 5) {
    if (rM[f] <= floor + 10) continue;
    const c = f * F + (F >> 1), a = bandsDb(power(ref.mix, c), rate), b = bandsDb(power(oursMix, c), rate);
    let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(b[k] - gain - a[k]); lsd.push(d / a.length);
  }
  const voices = [];
  let act = 0, ok = 0, miss = 0, extra = 0;
  for (let v = 0; v < ref.voices.length; v++) {
    if (!ref.voices[v] || !ours.voices[v]) { voices.push(null); continue; }
    const ov = shift(ours.voices[v]), rv = ref.voices[v];
    const rD = frameDb(rv, F), oD = frameDb(ov, F);
    let a = 0, k = 0, m = 0, x = 0; const ds = [], shifts = [];
    for (let f = 0; f < nF; f++) {
      const rs = rD[f] > floor, os = oD[f] - gain > floor;
      if (!rs && !os) continue;
      a++;
      const d = oD[f] - gain - rD[f];
      if (Math.abs(d) <= MATCH_DB) k++;
      if (rs && d < -GONE_DB) m++;
      if (os && d > GONE_DB) x++;
      if (rs && os) ds.push(d);
      if (rs && os && rD[f] > floor + 10 && f % 5 === 0 && !unpitched.includes(v)) {
        const c = f * F + (F >> 1);
        shifts.push(bestShift(logSpec(power(rv, c), rate), logSpec(power(ov, c), rate)) / STEPS);
      }
    }
    if (!a) { voices.push({voice: v, sounding: 0}); continue; }
    const semis = median(shifts);
    voices.push({voice: v, sounding: a, match: k / a, missing: m / a, extra: x / a,
      balanceDb: ds.length ? +median(ds).toFixed(1) : null,
      pitchSemis: semis, pitchFrames: shifts.length,
      offPitch: shifts.length ? shifts.filter(s => Math.abs(s) >= 0.5).length / shifts.length : 0,
      octave: shifts.length ? shifts.filter(s => Math.abs(Math.abs(s) - 12) <= 0.5).length / shifts.length : 0});
    act += a; ok += k; miss += m; extra += x;
  }
  const res = {
    score: act ? Math.round(100 * ok / act) : 100,
    gainDb: +gain.toFixed(1), offsetMs: +(1000 * lag / rate).toFixed(1),
    driftMs: +((lagB - lagA) * FRAME_SEC * 1000).toFixed(0),
    timbreDb: lsd.length ? +(lsd.reduce((s, x) => s + x, 0) / lsd.length).toFixed(1) : 0,
    missing: act ? miss / act : 0, extra: act ? extra / act : 0, voices,
  };
  if (handsOut && res.score < 90 && ref.voices.every((v, i) => v && ours.voices[i])) res.anyVoice = sameNotes(ref.voices, ours.voices.map(shift), {F, nF, floor, gain, rate});
  res.reasons = reasonsOf(res);
  return res;
}

export function reasonsOf(r) {
  const out = [];
  if (r.missing > CATEGORY_SHARE) out.push("missing notes");
  if (r.extra > CATEGORY_SHARE) out.push("extra notes");
  const vs = r.voices.filter(v => v && v.sounding);
  if (vs.some(v => v.sounding > 25 && (v.missing > 0.95 || v.extra > 0.95))) out.push("missing voice");
  if (1 - r.score / 100 - r.missing - r.extra > 0.05) out.push("envelope/echo");
  if (Math.abs(r.gainDb) >= 6) out.push("loudness");
  if (vs.some(v => v.pitchFrames >= 4 && v.octave > 0.3)) out.push("octave");
  else if (vs.some(v => v.pitchFrames >= 4 && (Math.abs(v.pitchSemis) >= 0.5 || v.offPitch > 0.3))) out.push("pitch");
  if (Math.abs(r.driftMs) >= 40) out.push("tempo");
  if (Math.abs(r.offsetMs) >= 20) out.push("offset");
  if (vs.some(v => v.balanceDb != null && Math.abs(v.balanceDb) > 4 && v.sounding > 25)) out.push("balance");
  if (r.timbreDb > 6) out.push("timbre");
  return out;
}

// ---- the two renders --------------------------------------------------------
export async function chipModules(app, kind, toolsDir) {
  const spec = JSON.parse(app.run("JSON.stringify({files: CHIPS[" + JSON.stringify(kind) + "].files, shared: CHIPS[" + JSON.stringify(kind) + "].shared, own: CHIPS[" + JSON.stringify(kind) + "].own})"));
  const imp = async (f, optional) => {
    const p = path.join(toolsDir, f + ".mjs");
    if (optional && !existsSync(p)) return {};
    return {...(await import(pathToFileURL(p).href))};
  };
  const parts = await Promise.all(spec.files.map(f => f.startsWith("?") ? imp(f.slice(1), true) : imp(f, false)));
  const shared = await Promise.all(spec.shared.map(f => imp(f, false)));
  const M = Object.assign({}, ...parts, ...shared);
  for (const k of spec.own) for (const part of parts) if (part[k]) M[k] = part[k];
  return M;
}
async function renderOurs(R, M, bytes, secs, rate, track) {
  const parsed = R.parse(M)(bytes);
  const st = R.streamRun(M, parsed, track, secs, {sampleRate: rate});
  if (!st) throw new Error("this chip has no streamRun in the worker");
  const out = st.render(st.frames);
  const voices = R.channels.map(c => out[c] ? mono(out[c]) : null);
  const mix = new Float32Array(st.frames);
  for (const v of voices) if (v) for (let i = 0; i < mix.length; i++) mix[i] += v[i];
  return {mix, voices};
}
function renderRef(ref, bin, file, secs, track) {
  if (ref.all) return ref.all(bin, file, secs, track);
  const mix = mono(ref.render(bin, file, secs, 0));
  const voices = [];
  for (let v = 0; v < ref.voices; v++) voices.push(mono(ref.render(bin, file, secs, ((1 << ref.voices) - 1) ^ (1 << v))));
  return {mix, voices};
}

const sha1 = b => createHash("sha1").update(b).digest("hex");
export const CACHE_DIR = process.env.NR_AUDIT_CACHE || path.join(homedir(), ".night-roll-ref", "cache");
// what a result depends on besides the song: every module in the chip's tools/
// folders (CHIPS[kind].files/shared name them), the worker, this script, the
// reference binary — any change there measures again
export function engineHash(app, kind, toolsDir, bin) {
  const spec = JSON.parse(app.run("JSON.stringify({files: CHIPS[" + JSON.stringify(kind) + "].files, shared: CHIPS[" + JSON.stringify(kind) + "].shared})"));
  const dirs = [...new Set([...spec.files, ...spec.shared].map(f => f.replace(/^\?/, "").split("/")[0]))].sort();
  const h = createHash("sha1");
  for (const d of dirs) for (const f of readdirSync(path.join(toolsDir, d)).filter(f => f.endsWith(".mjs")).sort()) h.update(f).update(readFileSync(path.join(toolsDir, d, f)));
  h.update(readFileSync(path.join(toolsDir, "chip-worker.mjs"))).update(readFileSync(fileURLToPath(import.meta.url))).update(readFileSync(bin));
  return h.digest("hex").slice(0, 16);
}

// one song against its reference, uncached. track: the slot in a whole-soundtrack file, undefined for a file of one song
// A NES rip's "60 times a second" is a rounded number: 16666 µs in the header. The app plays what the file says (60.00
// calls a second); game-music-emu alone swaps that one value for the console's exact 60.10. 33 ms apart after 20 s, enough
// to call notes missing that are there. One microsecond more in the reference's copy and both play one speed.
export function sameSpeed(kind, bytes) {
  if (kind !== "nsf" || (bytes[0x6E] | bytes[0x6F] << 8) !== 0x411A) return bytes;
  const b = Uint8Array.from(bytes); b[0x6E] = 0x1B; return b;
}
export async function matchSong(kind, R, M, bytes, ext, secs, track, refBin = null) {
  const ref = REFS[kind], tmp = mkdtempSync(path.join(tmpdir(), "nr-match-"));
  try {
    const p = path.join(tmp, "song" + ext);
    writeFileSync(p, sameSpeed(kind, bytes));
    const r = renderRef(ref, refBin || ref.bin(), p, secs, track), o = await renderOurs(R, M, bytes, secs, ref.rate, track);
    if (ref.lows) for (const x of [r.mix, ...r.voices, o.mix, ...o.voices]) if (x) consoleFilter(x, ref.lows, ref.rate, 1);
    return compareRenders(r, o, ref.rate, ref);
  } finally { rmSync(tmp, {recursive: true, force: true}); }
}

export async function matchFiles(srcs, {secs = 30, toolsDir = path.join(ROOT, "tools"), refBin = null, onSong = null, cache = true} = {}) {
  const app = await createApp();
  const {RUNNERS} = await import(pathToFileURL(path.join(toolsDir, "chip-worker.mjs")).href);
  const mods = new Map(), engines = new Map(), rows = [];
  if (cache) mkdirSync(CACHE_DIR, {recursive: true});
  {
    for (const src of srcs) for (const f of gatherFiles(src)) {
      const kind = app.run("chipKindOf")(f.bytes, f.name);
      if (!kind) continue;
      const album = path.basename(src).replace(/\.zip$/i, ""), ref = REFS[kind];
      if (!ref) { rows.push({album, file: f.name, kind, error: "no reference emulator for " + kind + " yet"}); continue; }
      const bin = refBin || ref.bin();
      if (!existsSync(bin)) throw new Error("reference emulator missing at " + bin + " — run tools/chip-ref/build.sh");
      if (!mods.has(kind)) { mods.set(kind, await chipModules(app, kind, toolsDir)); engines.set(kind, engineHash(app, kind, toolsDir, bin)); }
      const hash = sha1(f.bytes), slots = ref.all ? RUNNERS[kind].parse(mods.get(kind))(f.bytes).songs : 0;
      for (let track = slots ? 1 : undefined; !slots || track <= slots; track++) {
      const name = f.name + (slots ? " #" + track : ""), cfile = path.join(CACHE_DIR, `${hash}${slots ? "-" + track : ""}-${secs}-${engines.get(kind)}.json`);
      let row = null;
      if (cache && existsSync(cfile)) { try { row = {album, file: name, ...JSON.parse(readFileSync(cfile, "utf8")), cached: true}; } catch { row = null; } }
      if (!row) {
        try {
          const res = {kind, hash, ...await matchSong(kind, RUNNERS[kind], mods.get(kind), f.bytes, path.extname(f.name), secs, track, bin)};
          if (cache) writeFileSync(cfile, JSON.stringify(res));
          row = {album, file: name, ...res};
        } catch (err) { row = {album, file: name, kind, hash, error: String(err && err.message || err)}; }
      }
      rows.push(row);
      if (onSong) onSong(row);
      if (!slots) break;
      }
    }
  }
  return rows;
}

const fmtRow = r => r.error ? `  ${r.file}: ERROR ${r.error}` :
  `  ${String(r.score).padStart(3)}  ${r.file}  (timbre ${r.timbreDb} dB, missing ${(100 * r.missing).toFixed(1)}%, extra ${(100 * r.extra).toFixed(1)}%, offset ${r.offsetMs} ms, drift ${r.driftMs} ms, gain ${r.gainDb} dB)${r.reasons.length ? "  — " + r.reasons.join(", ") : ""}`;

const fmtVoice = v => `       v${v.voice}: match ${(100 * v.match).toFixed(0)}%, missing ${(100 * v.missing).toFixed(0)}%, extra ${(100 * v.extra).toFixed(0)}%, balance ${v.balanceDb} dB, pitch ${v.pitchSemis} st (${v.pitchFrames} frames, off ${(100 * v.offPitch).toFixed(0)}%)`;

// the short summary an AI (or Josh) reads: counts, categories, the worst songs
export function summarize(rows, below, worst = 10) {
  const ok = rows.filter(r => !r.error), low = ok.filter(r => r.score < below), errs = rows.filter(r => r.error);
  const cats = {}; for (const r of low) for (const c of (r.reasons.length ? r.reasons : ["unclassified"])) cats[c] = (cats[c] || 0) + 1;
  const lines = [`${ok.length} songs, ${low.length} under ${below}` + (errs.length ? `, ${errs.length} errors` : "") + (ok.length ? `; median score ${median(ok.map(r => r.score))}, lowest ${Math.min(...ok.map(r => r.score))}` : "")];
  if (low.length) lines.push("categories: " + Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => c + " " + n).join(", "));
  const w = [...low].sort((a, b) => a.score - b.score).slice(0, worst);
  if (w.length) { lines.push("worst:"); for (const r of w) lines.push(fmtRow(r)); }
  for (const r of errs) lines.push(fmtRow(r));
  return {lines, songs: ok.length, under: low.length, errors: errs.length, categories: cats};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), srcs = [], o = {secs: 30, below: 90, worst: 10, all: false, cache: true};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--secs") o.secs = +argv[++i];
    else if (a === "--below") o.below = +argv[++i];
    else if (a === "--worst") o.worst = +argv[++i];
    else if (a === "--all") o.all = true;
    else if (a === "--out") o.out = path.resolve(argv[++i]);
    else if (a === "--no-cache") o.cache = false;
    else if (a === "--ref") o.refBin = path.resolve(argv[++i]);
    else if (a === "--tools") o.toolsDir = path.resolve(argv[++i]);
    else if (a === "--voices") o.voices = true;
    else srcs.push(a);
  }
  if (!srcs.length) { console.error("usage: import-audit.mjs <album dir|zip|file...> [--all] [--secs 30] [--below 90] [--worst 10] [--out dir] [--voices] [--no-cache] [--ref bin] [--tools dir]"); process.exit(2); }
  matchFiles(srcs, {secs: o.secs, toolsDir: o.toolsDir, refBin: o.refBin, cache: o.cache, onSong: r => {
    if (!o.all && !r.error && r.score >= o.below) return;
    console.log(fmtRow(r));
    if (o.voices && r.voices) for (const v of r.voices) if (v && v.sounding) console.log(fmtVoice(v));
  }}).then(rows => {
    const s = summarize(rows, o.below, o.worst);
    const out = o.out || path.join(homedir(), ".night-roll-ref", "reports");
    mkdirSync(out, {recursive: true});
    const name = srcs.map(x => path.basename(x).replace(/\.(zip|spc)$/i, "")).join("+").slice(0, 80) || "audit";
    const report = path.join(out, `${name}.json`);
    writeFileSync(report, JSON.stringify({when: new Date().toISOString(), srcs, secs: o.secs, below: o.below, summary: s, rows}, null, 1));
    console.log("\n" + s.lines.join("\n") + "\nreport: " + report);
    process.exit(s.errors ? 2 : s.under ? 1 : 0); // exit() also stops the app's timers
  }, err => { console.error("import-audit: " + (err && err.message || err)); process.exit(2); });
}
