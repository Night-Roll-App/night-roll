// Stage 2 for SNES: DSP register log -> note events per voice. Same
// discovery-mode rules as tools/nsf/notes.mjs (pitch, time, duration,
// channel; nothing interpretive) with one unavoidable extra: a PITCH value
// is a playback rate, so every note is RELATIVE to its sample's root, and
// the root is an ESTIMATE (or the user's override). Events carry the
// instrument so a corrected root moves every note on it together.
import { snapBeat } from "../nsf/midi-write.mjs";
import { pitchName } from "../nsf/notes.mjs";
import { microYield } from "../nsf/nsf.mjs";
import { DspVoices, OFF, ATTACK, RELEASE, ENV_MAX } from "./dsp-state.mjs";

export { pitchName };
export const SAMPLE_RATE = 32000;
// "frame" for the SNES log: 2 ms ticks. Below any driver's timer grid (the
// fastest common timer-0 targets run ~2 ms), fine enough that the NSF loop
// detector's ±3-frame fuzz stays musically small (6 ms).
export const TICK_SEC = 0.002;
const SAMPLES_PER_TICK = SAMPLE_RATE * TICK_SEC; // 64
const SILENCE_ENV = 0x20;   // ~-36 dB: a sustain/GAIN fade below this is the note ending
const PHANTOM_SEC = 0.01;   // a fade-born split note shorter than this is a driver's pitch preload, not a note
const VIBRATO_CENTS = 70;   // as in the NSF pipeline: within this of the note's start pitch = the same note singing
// smallest pan move a capture records, in CC10 units (of 63 per side): FF4
// "Another Moon"'s quiet lead (VOL 15) reads 74–77 every few ticks from the
// driver rounding VOL L and R separately while the pan stands still
export const PAN_STEP = 4;

const DEFAULT_ROOT_MIDI = 72; // the "PITCH $1000 = C5" folklore, used only when estimation fails

// ---- root estimation ------------------------------------------------------
// Period of the decoded sample in source samples -> the pitch it plays at
// PITCH = $1000 (32 kHz). Two estimators, combined:
//  - loop constraint: a looped sample's loop holds an integer number of
//    periods, so period = loopLength / k — a short discrete candidate set;
//  - NSDF autocorrelation (McLeod & Wyvill 2005) on the steady state,
//    which ranks those candidates and stands alone for one-shot samples.
// Confidence is reported, never hidden: "high" when both agree, "medium"
// for a clean single estimate, "low" for a weak peak, "none" for noise.
// A root that readers before 2027 read otherwise carries `was`, the MIDI root they gave it (spcRepitched).
export function estimateRoot(inst) {
  const pcm = inst.pcm;
  const none = {periodSamples: null, rootHz: null, rootMidi: DEFAULT_ROOT_MIDI, confidence: "none", clarity: 0};
  if (!pcm || pcm.length < 16) return none; // one block: the 16-sample single-cycle synth patch is legitimate
  // analysis segment: the loop (tiled if short — exact for a loop) or the
  // body of a one-shot after its attack
  let seg;
  if (inst.looped && inst.loopLength >= 2) {
    const loop = Array.from(pcm.subarray(inst.loopStart, inst.loopStart + inst.loopLength));
    seg = [];
    while (seg.length < 4096) seg.push(...loop);
    seg = seg.slice(0, Math.max(4096, loop.length));
  } else {
    const skip = Math.floor(pcm.length * 0.1);
    seg = Array.from(pcm.subarray(skip, Math.min(pcm.length, skip + 8192)));
  }
  const N = seg.length;
  let mean = 0;
  for (const s of seg) mean += s;
  mean /= N;
  const x = new Float64Array(N);
  let energy = 0;
  for (let i = 0; i < N; i++) { x[i] = seg[i] - mean; energy += x[i] * x[i]; }
  if (energy < 1e-3) return none; // digital silence
  const maxLag = Math.min(Math.floor(N / 2), 2000); // 16 Hz floor
  if (maxLag < 2) return none;
  const nsdf = nsdfOf(x, maxLag);
  const at = (lag) => { // nsdf at a fractional lag
    const lo = Math.floor(lag), hi = Math.ceil(lag);
    if (lo < 1 || hi > maxLag) return -1;
    return lo === hi ? nsdf[lo] : nsdf[lo] + (nsdf[hi] - nsdf[lo]) * (lag - lo);
  };
  // free estimate: McLeod's peak picking — first peak above 0.8 × the tallest
  const peaks = nsdfPeaks(nsdf);
  const refine = p => refinePeak(nsdf, p);
  let free = null;
  if (peaks.length) {
    const tallest = Math.max(...peaks.map(p => p.val));
    const p = peaks.find(p => p.val >= 0.8 * tallest);
    free = {period: refine(p), clarity: p.val};
  }
  // loop-constrained estimate: a peak counts only if the loop holds a whole
  // number k of it (period = L/k within tolerance) — a smooth wave
  // correlates ~1 at any tiny lag, so "high NSDF" alone would pick lag 2
  // for a sine. Two lessons from real rips (FF4/FF5/FF6/CT/ALttP,
  // 2026-09-27): (1) the long multi-period loops of string/choir samples
  // (4-15k samples) hold HUNDREDS of cycles, so k is bounded by the peak,
  // never by a fixed count — a cap of 64 forced the period up to L/64, a
  // twelfth or more too low at "high" confidence; (2) once k² > L the grid
  // of L/k is finer than a sample and says nothing about the period, so
  // the refined peak lag is the estimate (snapping to the grid biased
  // Terra's lead sample a semitone sharp). Among the candidates the pick is
  // McLeod's: the SHORTEST period whose peak reaches 0.8 of the tallest. A
  // tiled loop correlates perfectly with itself at L and at L/2 (a loop cut
  // as two identical halves), so "tallest peak" alone names the loop, not
  // the note.
  let looped = null;
  if (inst.looped && inst.loopLength >= 2 && peaks.length) {
    const L = inst.loopLength;
    const cands = [];
    for (const p of peaks) {
      const k = Math.round(L / p.lag);
      if (k < 1) continue;
      const grid = L / k;
      if (Math.abs(grid - p.lag) > Math.max(1.5, p.lag * 0.02)) continue;
      cands.push({period: k * k > L ? refine(p) : grid, k, val: Math.max(p.val, at(grid))});
    }
    if (cands.length) {
      const top = Math.max(...cands.map(c => c.val));
      const pick = cands.filter(c => c.val >= 0.8 * top && c.val >= 0.5).sort((a, b) => a.period - b.period)[0];
      if (pick) looped = {period: pick.period, clarity: pick.val, k: pick.k};
    }
  }
  let period, clarity, confidence;
  if (looped && free && Math.abs(Math.log2(looped.period / free.period)) < 0.043) { // within ~3%
    period = looped.period; clarity = Math.max(looped.clarity, free.clarity); confidence = "high";
  } else if (looped) {
    period = looped.period; clarity = looped.clarity; confidence = looped.clarity >= 0.9 ? "high" : "medium";
  } else if (free) {
    period = free.period; clarity = free.clarity;
    confidence = free.clarity >= 0.9 ? "medium" : free.clarity >= 0.6 ? "low" : "none";
  } else return none;
  // Two measurements that are real but rarely a NOTE, so their confidence is
  // capped (the estimate is still reported and used — the person decides):
  //  - a k = 1 pick on a loop longer than 1024 samples says only "the loop
  //    repeats itself" — every tiled loop correlates 1.0 at lag L — and a
  //    root under 31 Hz is a wind/cymbal loop, not a bass (FF5 "Fate in
  //    Haze": 24.4 Hz at "high", ALttP pads at 17.7 Hz);
  //  - a period under 12 samples (> 2.7 kHz) is a bright or metallic sample
  //    whose fundamental is not what the ear calls its pitch (FF5's 3.5 kHz
  //    shaker loop): the octave will be off.
  if (looped && looped.k === 1 && inst.loopLength > 1024) confidence = "low";
  if (period < 12 && confidence === "high") confidence = "medium";
  if (confidence === "none") return {...none, clarity};
  const midiOfPeriod = p => 69 + 12 * Math.log2(SAMPLE_RATE / p / 440);
  const inner = looped && looped.k === 1 ? periodInLoop(inst) : null, was = midiOfPeriod(period);
  if (inner) { period = inner.period; clarity = inner.clarity; confidence = "medium"; }
  return {periodSamples: period, rootHz: SAMPLE_RATE / period, rootMidi: midiOfPeriod(period), confidence, clarity, ...(inner ? {was} : {})};
}

const nsdfOf = (x, maxLag) => {
  const out = new Float64Array(maxLag + 1), N = x.length;
  for (let tau = 1; tau <= maxLag; tau++) {
    let acf = 0, m = 0;
    for (let i = 0; i + tau < N; i++) { acf += x[i] * x[i + tau]; m += x[i] * x[i] + x[i + tau] * x[i + tau]; }
    out[tau] = m > 0 ? 2 * acf / m : 0;
  }
  return out;
};
const nsdfPeaks = nsdf => { // the top of every positive stretch after the zero-lag lobe
  const peaks = [], end = nsdf.length - 1;
  let i = 1;
  while (i < end && nsdf[i] > 0) i++;
  while (i < end) {
    while (i < end && nsdf[i] <= 0) i++;
    let best = -1, bi = -1;
    while (i < end && nsdf[i] > 0) { if (nsdf[i] > best) { best = nsdf[i]; bi = i; } i++; }
    if (bi > 0) peaks.push({lag: bi, val: best});
  }
  return peaks;
};
const refinePeak = (nsdf, p) => { // parabolic refinement around the integer peak
  const a = nsdf[p.lag - 1] ?? p.val, b = p.val, c = nsdf[p.lag + 1] ?? p.val;
  const denom = a - 2 * b + c, shift = denom ? 0.5 * (a - c) / denom : 0;
  return p.lag + (Math.abs(shift) < 1 ? shift : 0);
};

// The loop taken for one period of the wave (k = 1) though it holds many. A loop need not close on a whole number of
// cycles: 896 samples of a 66-sample wave are 13.6 of them. Every pass then jumps in the wave, so a cycle in the tiled
// loop is less like the next one than the loop is like itself (always exactly 1), no L/k is near the peak, and the loop
// length was all that was left: a melody stood in the roll 45 semitones low, half of it under the lowest MIDI note.
// So ONE pass is asked, which has no jump in it. The traps, each seen in real sets:
//  - a loop that IS one cycle, with a loud overtone in it, resembles itself at that overtone too (a set of
//    80-sample waves: 0.98 at lag 17). A cycle that long would be far below any melody only from LONG_CYCLE on (62 Hz);
//    a shorter loop is one cycle unless it holds a broken number of them and the sound before the loop repeats at the
//    same lag (a 176-sample loop is 0.92 like itself at 40, and the sound before it says 172: it stays);
//  - hiss is like itself a few samples later (lag 5 to 7), noise and struck metal weakly everywhere, a chord of no
//    common period likewise: under INNER_MIN_PERIOD or INNER_LIKE nothing is claimed and the loop length stands. A
//    wave comes back the time after too, a cymbal's band of noise hardly: INNER_TWICE is the mean of both.
const LONG_CYCLE = 512, INNER_MIN_PERIOD = 12, INNER_LIKE = 0.7, INNER_TWICE = 0.6, INNER_SHORT = 0.8, INNER_FIRST = 0.85;
function periodInLoop({pcm, loopStart, loopLength: L}) {
  const centred = (from, to) => { const a = Float64Array.from(pcm.subarray(from, to)), m = a.reduce((s, v) => s + v, 0) / a.length; return a.map(v => v - m); };
  const first = ps => { const top = Math.max(...ps.map(p => p.val)); return ps.find(p => p.val >= INNER_FIRST * top); };
  const most = Math.min(Math.floor(L / 3), 2000), one = nsdfOf(centred(loopStart, loopStart + Math.min(L, 8192)), Math.ceil(2.04 * most) + 1);
  const p = first(nsdfPeaks(one.subarray(0, most + 1))); // three cycles at least
  if (!p || p.lag < INNER_MIN_PERIOD || p.val < INNER_LIKE) return null;
  const period = refinePeak(one, p);
  const next = Math.max(...one.subarray(Math.floor(2 * period * 0.98), Math.ceil(2 * period * 1.02) + 1)); // there: period is a third of the loop at most
  if (!((p.val + next) / 2 >= INNER_TWICE)) return null;
  if (L < LONG_CYCLE) {
    if (p.val < INNER_SHORT) return null;
    if (Math.abs(L / period - Math.round(L / period)) < 0.1 || loopStart < 3 * period) return null;
    const before = nsdfOf(centred(Math.max(0, loopStart - 2048), loopStart), Math.min(loopStart, 2048) >> 1);
    const top = Math.max(0.5, ...nsdfPeaks(before).map(q => q.val)), near = before.slice(Math.floor(period * 0.96), Math.ceil(period * 1.04) + 1);
    if (Math.max(...near) < INNER_FIRST * top) return null;
  }
  return {period, clarity: p.val};
}

// Did a reader before 2027 write notes of this song at another pitch? For the songs a device already holds
// (src/import/read-again.js): only those are captured again. capture: runSPC's.
export async function spcRepitched(capture) {
  let any = false;
  for (const inst of capture.instruments.values()) { if (estimateRoot(inst).was != null) { any = true; break; } await microYield(); }
  if (!any) return false; // most songs: the notes need not be made
  const {events, instruments} = await reconstructAsync(capture), was = new Map(instruments.filter(i => i.root.was != null).map(i => [i.key, i.root.was - i.root.rootMidi]));
  return events.some(e => e.noiseClock === undefined && was.has(e.instrument) && Math.round(e.midi + e.cents / 100 + was.get(e.instrument)) !== e.midi);
}

// Attach a root to every captured instrument: user override first
// (roots: {key -> midi} or {srcn -> midi}), estimate otherwise.
export function resolveRoots(instruments, roots = {}) {
  const out = [];
  for (const inst of instruments.values()) {
    const override = roots[inst.key] ?? roots[inst.srcn] ?? roots[inst.id];
    const est = estimateRoot(inst);
    inst.root = override != null
      ? {...est, rootMidi: +override, rootHz: 440 * 2 ** ((+override - 69) / 12), confidence: "user"}
      : est;
    out.push(inst);
  }
  return out.sort((a, b) => a.id - b.id);
}

// noise clock (FLG bits 0-4, 0 slow .. 31 fast) -> GM drum: kick / snare / hat
function noiseDrum(clock) { return clock < 12 ? 35 : clock < 22 ? 38 : 42; }

// A NON (hardware noise generator) voice is not automatically a drum: FF4
// "Main Theme (Ocean)" keys voice 6's NOISE bit once at init and plays it as
// a ~4 s, near-silent "ocean wash" swell — a texture voice, not percussion.
// Classified the same way tools/kit-guess.mjs reads a sequence chip's drum
// channel: many hits, short relative to a beat, is a kit; few and/or long is
// a sustained/melodic voice. Named and documented here (and in
// tools/spc/INTEGRATION.md / NIGHT-ROLL.md) so the thresholds are a fact to
// check, not a buried magic number.
export const DRUM_MIN_HITS = 8;            // tools/kit-guess.mjs's own busiest-voice (hat/ride) threshold
export const DRUM_MAX_MEDIAN_DUR_SEC = 0.5; // a kit hit decays well under a beat; FF4 voice 6's median is 4.0s
// Classify every NON voice's events after the fact (needs every onset/duration
// for the voice, not just the one in hand): voices below the threshold keep
// their onset-time `drum` GM number (unchanged); voices that read as a swell
// or texture lose it — `e.drum` goes back to undefined, so toNotesTxt prints
// the pitch (same clock-derived note the drum path already computed — "pitch
// from the noise clock", per spec) and makeMidi keeps the voice on its own
// voiceN track/channel instead of folding it into a merged "drums" track.
function classifyNoiseVoices(events) {
  const byVoice = new Map();
  for (const e of events) {
    if (e.drum === undefined) continue; // not a NON voice
    (byVoice.get(e.voice) || byVoice.set(e.voice, []).get(e.voice)).push(e);
  }
  for (const evs of byVoice.values()) {
    const durs = evs.map(e => (e.endSample - e.startSample) / SAMPLE_RATE).sort((a, b) => a - b);
    const median = durs[Math.floor(durs.length / 2)];
    const percussive = evs.length >= DRUM_MIN_HITS && median < DRUM_MAX_MEDIAN_DUR_SEC;
    if (!percussive) for (const e of evs) e.drum = undefined;
  }
}

// ---- sampled drums (docs/plans/2026-10-13-snes-drums-and-track-tools.md) ----
// Josh #429, final: one drum track per game voice (Q28) and drum notes
// rewritten to General MIDI drum keys (Q29). Not switches: tests pin both.
export const SPC_KIT_PER_VOICE = true;
export const SPC_KIT_GM_KEYS = true;
export const SPC_KIT_MAX_KEYS = 2; // a drum sample plays at most this many distinct keys; more is a melodic one-shot (FF5 "The Fierce Battle" voice 0, 10 keys)

// A (voice, sample) group is a kit group when every note is a one-shot with no
// clear pitch (`unpitched`), there are at least DRUM_MIN_HITS of them, their
// median length is under DRUM_MAX_MEDIAN_DUR_SEC and they play at most
// SPC_KIT_MAX_KEYS keys. Generic: it reads the sample and the notes, never
// the game. n = notes in the group, unpitched = how many are unpitched.
export function isSpcKitGroup({n, unpitched, medianSec, keys}) {
  return n >= DRUM_MIN_HITS && unpitched === n && medianSec < DRUM_MAX_MEDIAN_DUR_SEC && keys <= SPC_KIT_MAX_KEYS;
}

// Mark the notes of kit groups `e.kit = true` (makeMidi writes them as a kit
// track on channel 10 with GM keys; `e.midi` keeps the captured key). A noise
// voice that survived classifyNoiseVoices is a kit too (one track per voice,
// Q-C). Returns the decisions as facts for the capture's warnings (ⓘ, on
// demand only — they name a sound, never a key or a chord).
export function markSpcKits(events) {
  const warnings = [];
  const groups = new Map();
  for (const e of events) {
    if (e.noiseClock !== undefined) { if (e.drum !== undefined) e.kit = true; continue; }
    const id = e.voice + ":" + e.srcn;
    (groups.get(id) || groups.set(id, []).get(id)).push(e);
  }
  for (const evs of groups.values()) {
    const durs = evs.map(e => (e.endSample - e.startSample) / SAMPLE_RATE).sort((a, b) => a - b);
    const g = {n: evs.length, unpitched: evs.filter(e => e.unpitched).length, medianSec: durs[Math.floor(durs.length / 2)], keys: new Set(evs.map(e => e.midi)).size};
    const label = `voice${evs[0].voice} sample ${evs[0].srcn}`;
    if (isSpcKitGroup(g)) {
      for (const e of evs) e.kit = true;
      warnings.push(`${label}: one-shot, no clear pitch, ${g.n} hits, ${g.keys} key${g.keys === 1 ? "" : "s"} → drum kit`);
    } else if (g.unpitched === g.n && g.n >= DRUM_MIN_HITS && g.medianSec < DRUM_MAX_MEDIAN_DUR_SEC) {
      warnings.push(`${label}: one-shot, no clear pitch, ${g.n} hits, but ${g.keys} keys → left melodic`);
    }
  }
  return warnings;
}

// Reconstruct per-voice note events from a capture (runSPC's result).
// onset = a KON bit (the dump's own KON register included, at sample 0); end = KOFF bit, the next KON, volume zeroed, one-shot
// sample END, or the envelope model fading below SILENCE_ENV; pitch =
// PITCH at onset relative to the instrument's root; velocity = VOL level
// × the envelope's peak (ADSR peaks at full scale; direct GAIN at its
// level). A PITCH move beyond ±70 cents mid-note splits it (legato).
//
// SNES capture v2 (NIGHT-ROLL.md "SNES capture v2"): each note also carries
// what the DSP did to it while it sounded, as series keyed by 2 ms ticks
// from the note's start (relative, like the NES series, so a rebin or a
// timing shift carries them):
//   volSeries  [[tick, level]]  VOL (louder of L/R) × the DSP's own envelope
//              (ADSR/GAIN, dsp-state's env ÷ ENV_MAX), 0–127, polled every tick
//   bendSeries [[tick, cents]]  PITCH moves under the 70-cent guard, in cents
//              from the note's starting PITCH — never from the estimated
//              root, so a root estimate's constant error never becomes a bend
//   panSeries  [[tick, cc10]]   VOL L vs R as a MIDI pan value (64 centre)
//   echoSeries [[tick, cc91]]   the voice's echo send: EON bit × the louder
//              EVOL side, 0 while FLG bit 5 disables echo writes
// The notes themselves (start, end, pitch, velocity) are decided exactly as
// before; nothing here moves a note.
// reconstructSteps is the work itself as a generator that pauses ("yield") every
// few thousand log entries: reconstruct() drains it in one go (Node, tests, the
// worker), reconstructAsync() hands the thread back between slices — on a phone
// a 3-minute song's log (800k writes) was 2-3 s as ONE block, and a tap on the
// import sheet's Close waited behind it (Josh, iPhone, 2026-11-28).
export function reconstruct(capture, opts) {
  const g = reconstructSteps(capture, opts);
  let r; while (!(r = g.next()).done);
  return r.value;
}
export async function reconstructAsync(capture, opts, budgetMs = 12) {
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const g = reconstructSteps(capture, opts);
  let r, last = now();
  while (!(r = g.next()).done) if (now() - last >= budgetMs) { await microYield(); last = now(); }
  return r.value;
}
function* reconstructSteps(capture, {roots = {}} = {}) {
  const {dspLog, dsp0, samples, instruments, ram} = capture;
  const insts = [];
  for (const inst of instruments.values()) { insts.push(...resolveRoots([inst], roots)); yield; } // one sample's root estimate per step
  insts.sort((x, y) => x.id - y.id);
  const byKey = new Map(insts.map(i => [i.key, i]));
  const regs = Uint8Array.from(dsp0);
  const dsp = new DspVoices(ram, regs);
  const events = [];
  const open = new Array(8).fill(null);
  const pending = new Array(8).fill(false); // voice had PITCH/VOL writes this sample: settle at the next sample
  // a PITCH byte written without its partner: the driver writes PITCHL and PITCHH
  // as two stores, and they can land a sample apart. Read in between, a vibrato
  // crossing 0x0fff/0x1000 looks like a 2-semitone jump and split one held note
  // into keyless pieces (Josh #1143, FF4 Red Wings voice0). {col, sample} or null.
  const pitchHalf = new Array(8).fill(null);
  const PITCH_PAIR_SAMPLES = 2;
  const toTick = s => Math.round(s / SAMPLES_PER_TICK);

  const pitchOf = v => regs[v * 16 + 2] | ((regs[v * 16 + 3] & 0x3F) << 8);
  const levelOf = v => Math.max(Math.abs((regs[v * 16] << 24) >> 24), Math.abs((regs[v * 16 + 1] << 24) >> 24));
  const peakOf = v => (regs[v * 16 + 5] & 0x80) ? 1 : (regs[v * 16 + 7] & 0x80) ? 1 : ((regs[v * 16 + 7] & 0x7F) << 4) / 0x7FF;
  const instOf = v => {
    const srcn = regs[v * 16 + 4];
    const base = ((regs[0x5D] << 8) + srcn * 4) & 0xFFFF;
    const start = ram[base] | (ram[(base + 1) & 0xFFFF] << 8);
    return byKey.get(srcn + "@" + start.toString(16)) || null;
  };
  const panOf = v => { // VOL L/R -> CC10 (parseMidi reads (cc − 64) / 63 back)
    const l = Math.abs((regs[v * 16] << 24) >> 24), r = Math.abs((regs[v * 16 + 1] << 24) >> 24);
    return l + r ? Math.max(0, Math.min(127, Math.round(64 + 63 * (r - l) / (l + r)))) : 64;
  };
  // the pan a capture records: a move of PAN_STEP or more from the value in
  // force (VOL L and R are rounded separately, so a quiet voice's ratio
  // jitters ±3 with no move at all), else that value — across notes too, so a
  // still voice's next note doesn't restate its pan one step off
  const lastPan = new Array(8).fill(null);
  const panNear = (v, ref) => { const p = panOf(v); return ref != null && Math.abs(p - ref) < PAN_STEP ? ref : p; };
  const echoOf = v => (regs[0x4D] & (1 << v)) && !(regs[0x6C] & 0x20)
    ? Math.min(127, Math.max(Math.abs((regs[0x2C] << 24) >> 24), Math.abs((regs[0x3C] << 24) >> 24))) : 0;
  // one series point: a change at an existing point's tick overwrites it (at
  // tick 0 that is the note's setup), and an unchanged value adds nothing
  const mark = (sr, tick, val) => {
    const last = sr[sr.length - 1];
    if (last[0] === tick) { last[1] = val; if (sr.length > 1 && sr[sr.length - 2][1] === val) sr.pop(); }
    else if (last[1] !== val) sr.push([tick, val]);
  };
  const relTick = (e, sample) => toTick(sample) - toTick(e.startSample);
  const midiOf = (v, pitch) => {
    const inst = instOf(v);
    const root = inst ? inst.root.rootMidi : DEFAULT_ROOT_MIDI;
    return pitch > 0 ? root + 12 * Math.log2(pitch / 4096) : null;
  };

  const close = (v, sample) => {
    const e = open[v];
    if (!e) return;
    e.endSample = sample;
    open[v] = null;
  };
  const start = (v, sample, legato) => {
    const inst = instOf(v);
    const noise = !!(regs[0x3D] & (1 << v));
    const pitch = pitchOf(v);
    const exact = noise ? null : midiOf(v, pitch);
    const level = Math.round(levelOf(v) * peakOf(v));
    const e = {
      channel: "voice" + v, voice: v,
      startSample: sample, endSample: null,
      pitch, midi: exact == null ? (noise ? noiseDrum(regs[0x6C] & 0x1F) : null) : Math.round(exact),
      cents: exact == null ? 0 : Math.round((exact - Math.round(exact)) * 100),
      instrument: inst ? inst.key : null, instrumentId: inst ? inst.id : null, srcn: regs[v * 16 + 4],
      vol: level, volEnd: level, legato,
      drum: noise ? noiseDrum(regs[0x6C] & 0x1F) : undefined, noiseClock: noise ? (regs[0x6C] & 0x1F) : undefined,
      confidence: inst ? inst.root.confidence : "none",
      // a one-shot sample with no usable root is a drum hit for every
      // practical purpose (FF6 Strago's voice 7 read as MIDI 117): the pitch
      // stays relative to the default root, and this flag lets an import
      // route the voice to the drum channel instead
      unpitched: !!inst && !inst.looped && (inst.root.confidence === "none" || inst.root.confidence === "low"),
      volSeries: [[0, 0]], panSeries: [[0, panNear(v, lastPan[v])]], echoSeries: [[0, echoOf(v)]],
      ...(noise ? {} : {bendSeries: [[0, 0]]}),
    };
    lastPan[v] = e.panSeries[0][1];
    open[v] = e;
    events.push(e);
  };
  // no ENVX-based "already sounding" pass: the dumped KON register arrives
  // as a logged KON at sample 0 (spc.mjs), the player convention

  // the voice's envelope is on its way out: RELEASE, KOFF held, or GAIN in a decrease mode (linear 0, exponential 1)
  const fadeBorn = new Set(); // legato notes opened by a pitch move while their voice faded out
  const fading = v => {
    const b = v * 16, g = regs[b + 7];
    return dsp.voices[v].stage === RELEASE || !!(regs[0x5C] & (1 << v)) || (!(regs[b + 5] & 0x80) && !!(g & 0x80) && ((g >> 5) & 3) < 2);
  };
  const settle = (v) => { // PITCH/VOL writes landed: same-sample-as-onset = setup, later = vibrato/slide/fade
    pending[v] = false;
    const e = open[v];
    if (!e) return;
    const pitch = pitchOf(v);
    if (e.drum === undefined && pitch !== e.pitch) {
      if (e.pitch === 0 || e.startSample === lastSample) { // setup: adopt
        const exact = midiOf(v, pitch);
        e.pitch = pitch; e.midi = Math.round(exact); e.cents = Math.round((exact - Math.round(exact)) * 100);
      } else if (Math.abs(1200 * Math.log2(pitch / e.pitch)) >= VIBRATO_CENTS) {
        const fade = fading(v);
        close(v, lastSample); start(v, lastSample, true);
        if (fade) fadeBorn.add(open[v]);
      } else mark(e.bendSeries, relTick(e, lastSample), Math.round(1200 * Math.log2(pitch / e.pitch)));
    } else if (e.bendSeries && e.bendSeries.length > 1) mark(e.bendSeries, relTick(e, lastSample), 0); // back on its starting pitch
    if (open[v]) { // pan: compared with the value in force before this tick (the voice's last note's, at a note's setup)
      const sr = open[v].panSeries, tick = relTick(open[v], lastSample), last = sr[sr.length - 1];
      const before = last[0] !== tick ? last[1] : sr.length > 1 ? sr[sr.length - 2][1] : lastPan[v];
      const p = panNear(v, before);
      if (last[0] === tick || p !== last[1]) mark(sr, tick, p);
      lastPan[v] = sr[sr.length - 1][1];
    }
    const level = Math.round(levelOf(v) * peakOf(v));
    if (level === 0) { close(v, lastSample); return; }
    if (e.startSample === lastSample) { e.vol = level; e.volEnd = level; }
    else if (level < e.volEnd) e.volEnd = level; // software fade during the note
  };

  let lastSample = 0, nextPoll = SAMPLES_PER_TICK;
  const advanceTo = (sample) => {
    for (let v = 0; v < 8; v++) {
      if (!pending[v]) continue;
      const h = pitchHalf[v];
      const setup = open[v] && open[v].startSample === lastSample; // a note's setup adopts its pitch now, half or not
      if (h && !setup && sample - h.sample <= PITCH_PAIR_SAMPLES) continue; // its partner byte may still come: settle after it
      pitchHalf[v] = null;
      settle(v);
    }
    while (dsp.sample < sample) {
      dsp.tick();
      if (dsp.sample >= nextPoll) {
        nextPoll += SAMPLES_PER_TICK;
        for (let v = 0; v < 8; v++) {
          const e = open[v];
          if (!e) continue;
          const vc = dsp.voices[v];
          if (vc.stage === OFF) close(v, vc.endSample >= 0 ? vc.endSample : dsp.sample);
          else if (vc.stage !== ATTACK && vc.env < SILENCE_ENV && dsp.sample - e.startSample > SAMPLES_PER_TICK) close(v, dsp.sample);
          else mark(e.volSeries, relTick(e, dsp.sample), Math.round(levelOf(v) * vc.env / ENV_MAX)); // what the voice puts out: VOL × envelope
        }
      }
    }
    lastSample = sample;
  };

  let step = 0;
  for (const w of dspLog) {
    if ((++step & 1023) === 0) yield;
    if (w.sample > lastSample) advanceTo(w.sample);
    const {addr: reg, value} = w;
    const col = reg & 0x0F, v = reg >> 4;
    if (col !== 8 && col !== 9 && reg !== 0x7C) regs[reg] = value;
    if (reg === 0x4C) {
      for (let vv = 0; vv < 8; vv++) if (value & (1 << vv)) { close(vv, w.sample); }
      dsp.write(reg, value);
      for (let vv = 0; vv < 8; vv++) if (value & (1 << vv)) { start(vv, w.sample, false); pending[vv] = true; }
      continue;
    }
    if (reg === 0x5C) { for (let vv = 0; vv < 8; vv++) if (value & (1 << vv)) close(vv, w.sample); continue; }
    if (reg === 0x6C && (value & 0x80)) { for (let vv = 0; vv < 8; vv++) close(vv, w.sample); dsp.write(reg, value); continue; }
    if (reg === 0x7C) { dsp.write(reg, value); continue; }
    if (reg === 0x4D || reg === 0x2C || reg === 0x3C || reg === 0x6C) // the echo send: EON, EVOL L/R, FLG's echo-write bit
      for (let vv = 0; vv < 8; vv++) if (open[vv]) mark(open[vv].echoSeries, relTick(open[vv], w.sample), echoOf(vv));
    if (v < 8 && (col === 2 || col === 3)) {
      const h = pitchHalf[v];
      pitchHalf[v] = h && h.col !== col ? null : {col, sample: w.sample}; // the partner landed: whole again
    }
    if (v < 8 && (col <= 3)) pending[v] = true; // VOL L/R, PITCH L/H
  }
  advanceTo(samples);
  for (let v = 0; v < 8; v++) close(v, samples);
  yield;

  // Phantom notes (Q20, docs/plans/2026-10-07-capture-audit-2-and-glide.md): a
  // driver preloads the NEXT note's PITCH while the voice is still fading out
  // (GAIN decreasing, release, KOFF), and the split above opened a note for
  // it. Born in a fade and shorter than PHANTOM_SEC, it was never keyed and
  // is not audible: it goes. Short splits of a held voice (a static sample's
  // pitch wobble) and longer ones in a fade (a real slide) stay.
  for (let i = events.length - 1; i >= 0; i--)
    if (fadeBorn.has(events[i]) && events[i].endSample - events[i].startSample < PHANTOM_SEC * SAMPLE_RATE) events.splice(i, 1);

  classifyNoiseVoices(events);
  const warnings = rootFallback(insts, events);

  for (const e of events) {
    e.startFrame = toTick(e.startSample);
    e.endFrame = toTick(e.endSample);
  }
  const kept = events.filter(e => e.midi != null && e.endFrame > e.startFrame);
  warnings.push(...markSpcKits(kept));
  return {
    events: kept,
    instruments: insts,
    frames: toTick(samples),
    frameSec: TICK_SEC,
    warnings,
  };
}

// A root estimated at "low" (or "none") confidence that puts any of its
// instrument's notes outside MIDI 0–127 is not a usable root: EarthBound's
// Giygas' Static holds sample #24 (static: no period to find) at PITCH 0x3E1
// and 0x3A9, its 28.6 Hz estimate put both notes at MIDI −3/−4, and the MIDI
// writer dropped them. Such an instrument falls back to DEFAULT_ROOT_MIDI (as
// "none" already does), its notes are re-pitched from their PITCH, and the
// capture says so. Pitches stay relative to the root, as with every SPC note.
// Only when the capture would otherwise be empty (Josh #224, Q21): a static or
// noise sample beside real pitched notes has no pitch to guess, so its notes
// stay dropped (Belch's Factory: 6,611 notes, not 20,340 of guessed static).
export function rootFallback(insts, events) {
  const warnings = [];
  if (events.some(e => e.noiseClock === undefined && e.midi != null && e.midi >= 0 && e.midi <= 127)) return warnings;
  for (const inst of insts) {
    if (inst.root.confidence !== "low" && inst.root.confidence !== "none") continue;
    const evs = events.filter(e => e.instrument === inst.key && e.noiseClock === undefined && e.pitch > 0);
    if (!evs.some(e => e.midi < 0 || e.midi > 127)) continue;
    const was = inst.root;
    inst.root = {periodSamples: null, rootHz: null, rootMidi: DEFAULT_ROOT_MIDI, confidence: "none", clarity: was.clarity, estimateHz: was.rootHz};
    for (const e of evs) {
      const exact = DEFAULT_ROOT_MIDI + 12 * Math.log2(e.pitch / 4096);
      e.midi = Math.round(exact); e.cents = Math.round((exact - e.midi) * 100);
    }
    warnings.push(`instrument ${inst.id} (sample #${inst.srcn}): its root estimate (${was.rootHz == null ? "none" : was.rootHz.toFixed(1) + " Hz"}, ${was.confidence}) put notes outside MIDI 0–127, so it uses the default root ${pitchName(DEFAULT_ROOT_MIDI)}`);
  }
  return warnings;
}

// How makeMidi turns an SNES note's volSeries into its shape (n.env): every
// movement, falls included (FF4 holds VOL still and shapes with ADSR — v1
// wrote no `ve` at all there), thinned to corners within 2 of 127, levels
// down to 0, a slow attack's low start kept one tick after the onset.
export const SPC_SHAPE = {falls: true, tol: 2, floor: 0, attack: true};

// The app's capture rebins the 2 ms ticks to coarser frames (k ticks each:
// chip.js CHIPS.spc.run, 10 ms, so the NES loop/tempo stages see the frame
// count they were tuned for). Notes round exactly as they always did; each
// v2 series is re-keyed to the new frames, still relative to the note's new
// start, the later value winning when two land in one frame.
export function spcRebin(events, k) {
  const rekey = (sr, s0, a) => {
    const out = [];
    for (const [f, v] of sr) {
      const t = Math.max(0, Math.round((s0 + f) / k) - a), last = out[out.length - 1];
      if (last && last[0] === t) { last[1] = v; if (out.length > 1 && out[out.length - 2][1] === v) out.pop(); }
      else if (!last || last[1] !== v) out.push([t, v]);
    }
    return out;
  };
  return events.map(e => {
    const a = Math.round(e.startFrame / k);
    const o = {...e, midi: Math.round(e.midi), startFrame: a, endFrame: Math.max(a + 1, Math.round(e.endFrame / k))};
    for (const key of ["volSeries", "bendSeries", "panSeries", "echoSeries"]) if (e[key]) o[key] = rekey(e[key], e.startFrame, a);
    return o;
  });
}

export function rootLabel(root) {
  if (!root || root.rootHz == null) return "root unknown (" + (root ? root.confidence : "none") + ")";
  const m = Math.round(root.rootMidi), c = Math.round((root.rootMidi - m) * 100);
  return `root ≈ ${pitchName(m)}${c ? (c > 0 ? "+" : "") + c + "c" : ""} (${root.rootHz.toFixed(1)} Hz, ${root.confidence})`;
}

// Stage 3: the repo's .notes.txt, with a per-instrument header so a root can
// be checked and corrected (--root k=NOTE re-dumps with every note on that
// sample shifted together).
export function toNotesTxt({events, instruments, frames, frameSec}, {bpm, tsNum = 4, tsDen = 4, title = "spc", snap = true}) {
  const beatSec = 60 / bpm;
  const beatsPerBar = tsNum * 4 / tsDen;
  const q = snap ? snapBeat : (x => Math.round(x * 100) / 100);
  const L = [];
  L.push(`# ${title} — ${tsNum}/${tsDen}, ${bpm}bpm, ${Math.ceil(frames * frameSec / (beatSec * beatsPerBar))} bars (from SPC capture)`);
  L.push("# Format: bar N: beat pitch duration-in-quarter-notes [vN = voice level 0-127 (VOL × envelope peak); iN = instrument when a voice uses several]");
  L.push("# Pitches are RELATIVE to each instrument's estimated root (the sample's own pitch at PITCH=$1000).");
  L.push("# A wrong root moves every note on that instrument by the same interval — correct it with --root <instrument>=<NOTE>.");
  L.push("# Voice identity is hardware fact. Pitches use sharp spelling; no key is stated.");
  for (const inst of instruments) {
    const loop = inst.looped ? `loop ${inst.loopLength} @${inst.loopStart}` : "one-shot";
    L.push(`# instrument ${inst.id}: sample #${inst.srcn} @$${inst.start.toString(16).padStart(4, "0")}, ${inst.pcm.length} samples, ${loop}, ${rootLabel(inst.root)}, used by voice ${[...inst.voices].sort().join(",")}`);
  }
  const byVoice = {};
  for (const e of events) (byVoice[e.channel] = byVoice[e.channel] || []).push(e);
  for (const name of Object.keys(byVoice).sort()) {
    const evs = byVoice[name];
    const used = [...new Set(evs.map(e => e.instrumentId).filter(x => x != null))].sort((a, b) => a - b);
    L.push("");
    L.push(`## ${name.replace("voice", "voice ")} — instrument${used.length === 1 ? " " + used[0] : "s " + used.join(", ")}`);
    const rows = {};
    for (const e of evs) {
      const qb = q(e.startFrame * frameSec / beatSec);
      const durBeats = q((e.endFrame - e.startFrame) * frameSec / beatSec);
      if (durBeats <= 0) continue;
      const bar = Math.floor(qb / beatsPerBar + 1e-9) + 1;
      const beat = qb - (bar - 1) * beatsPerBar + 1;
      const label = e.drum !== undefined ? "N" + e.noiseClock : pitchName(e.midi);
      (rows[bar] = rows[bar] || []).push(
        (+beat.toFixed(2)) + " " + label + " " + (+durBeats.toFixed(2)) +
        (e.vol != null ? " v" + e.vol : "") +
        (used.length > 1 && e.instrumentId != null ? " i" + e.instrumentId : ""));
    }
    for (const bar of Object.keys(rows).map(Number).sort((a, b) => a - b)) L.push("bar " + bar + ": " + rows[bar].join(", "));
  }
  return L.join("\n") + "\n";
}
