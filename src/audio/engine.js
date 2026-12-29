import { S, prof } from "../state.js";
import { heardEra, trackInEra } from "../model/eras.js";
import { audioSessionType } from "../platform/native.js";
import { audioSessionNow } from "../platform/native.js";
import { logDebug } from "../hooks.js";
import { logErr } from "../hooks.js";
import { setInfo } from "../hooks.js";
import { met } from "./metronome.js";
import { chipPlaced, chipSourceName } from "./chip.js";
import { sfPreloadForSong } from "./voices.js";
import { SYNTH_LEVEL } from "./loudness.js";
import { AUDITION_LEVEL } from "./loudness.js";
import { fxTrackWire } from "./fx.js";
import { fxSync } from "./fx.js";

export function trackAudible(ti) { // what you HEAR: mute and solo (they never hide notes — DAW habit, 2026-09-29)
  if (heardEra()) { // a song in two versions: one is heard, and a solo holds inside its own
    if (!trackInEra(ti)) return false;
    return S.trackState.some((s, i) => s.solo && trackInEra(i)) ? S.trackState[ti].solo : !S.trackState[ti].muted;
  }
  const anySolo = S.trackState.some(s => s.solo);
  return anySolo ? S.trackState[ti].solo : !S.trackState[ti].muted;
}
// ---------------------------------------------------------------- audio (NES-ish voices)
// Gain stages (NIGHT-ROLL.md "Audio gain stages"): source → track fader →
// pan → track LEVEL (the song gain: console voice, synth voice, or unity for
// a recorded clip — audio/levels.js) → master (S.masterVol, 100% = 0 dB) →
// limiter → speakers. The level sits after the fader, so faders, mute/solo
// and the Mixer's track meters (tapped after the fader) keep their meaning.
// The master was a fixed 0.22 (−13 dB) until 2026-10-07; the song gain
// replaced it (docs/plans/2026-10-07-console-loudness.md).
// hold (live playback only, never a file): after the limiter nothing passes OUT_CEIL. The compressor alone does not hold
// the top: 20:1 plus its built-in make-up gain let a signal 24 dB too loud out at +1.5 dBFS (Chromium, tests/e2e/volume-ceiling.spec.mjs; to-do #3674).
export const OUT_CEIL = 0.97; // −0.26 dBFS
export function masterChain(ctx, hold) { // master gain → safety-net limiter → destination; the caller assigns S.master/S.limiter
  const master = ctx.createGain();
  master.gain.value = S.masterVol;
  let limiter = null;
  if (ctx.createDynamicsCompressor) { // a safety net only: a measured song already peaks at −1 dBFS or lower before it
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.001; limiter.release.value = 0.1;
    master.connect(limiter);
    let out = ctx.destination;
    if (hold && ctx.createWaveShaper) {
      const N = 4097, curve = new Float32Array(N);
      for (let i = 0; i < N; i++) curve[i] = Math.max(-OUT_CEIL, Math.min(OUT_CEIL, -1 + 2 * i / (N - 1)));
      out = ctx.createWaveShaper();
      out.curve = curve;
      out.connect(ctx.destination);
    }
    limiter.connect(out);
    limiter._out = out; // where the Mixer's limiter stage joins (fx.js fxMasterWire)
  } else master.connect(ctx.destination);
  return {master, limiter};
}
// the level a track's sound leaves its panner at: a recorded clip at unity (a
// take is not the song's mix), a track the console voice plays at the song
// gain, everything else (synth, sampled and game voices) at the synth level
export function trackLevelVal(ti) {
  const tr = S.song && S.song.tracks[ti];
  if (tr && tr.kind === "audio") return 1;
  const L = S.levels;
  if (!L) return SYNTH_LEVEL;
  return L.chipTracks && L.chipTracks.has(ti) ? L.console : L.synth;
}
export function synthLevelNow() { return S.levels ? S.levels.synth : SYNTH_LEVEL; }
// a one-shot output for a preview that plays outside any track: the synth
// level (the instrument panel's keys) or the audition level (a game-voice /
// sf2 sample normalised to 0.9 peak); the node goes when its source does
export function previewOut(kind) {
  const g = S.audio.createGain();
  g.gain.value = kind === "audition" ? AUDITION_LEVEL : synthLevelNow();
  g.connect(S.master);
  return g;
}
export function warmContext() { // one silent sample: absorbs the fresh context's glitchy first quantum
  const src = S.audio.createBufferSource();
  src.buffer = S.audio.createBuffer(1, 1, S.audio.sampleRate);
  src.connect(S.master);
  src.start();
}
export async function clockAlive() { // don't trust the state string: prove the clock ticks
  if (!S.audio || S.audio.state !== "running") { S.clockProbe = {state: S.audio ? S.audio.state : "none"}; return false; }
  const t0 = S.audio.currentTime, s0 = performance.now();
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setTimeout(r, 50));
    if (!S.audio) break;
    if (S.audio.currentTime > t0) { S.clockProbe = null; return true; }
  }
  S.clockProbe = {state: S.audio ? S.audio.state : "none", t0, t1: S.audio ? S.audio.currentTime : null, ms: Math.round(performance.now() - s0)};
  return false;
}
export function clockProbeText() { // what the probe measured, for the log line
  const p = S.clockProbe || {};
  return "state " + (p.state || (S.audio ? S.audio.state : "none")) + (p.t0 != null ? ", clock " + p.t0.toFixed(3) + "s → " + p.t1.toFixed(3) + "s over " + p.ms + " ms" : "") +
    ", app " + (document.hidden ? "hidden" : "visible") + ", " + (S.playing ? "playing" : "stopped");
}
// The rebuild is the last resort and it is ONLY safe inside a tap. Josh,
// 2026-09-27, after importing on the iPad (Game Boy, then Chrono Trigger):
// the imported song's cursor moved with no sound, and every song after it
// was silent until a relaunch. Import's file picker interrupts the context;
// the visibility handler below then ran resumeAudio with a dead clock and
// rebuilt the context OUTSIDE a gesture — on iOS such a context runs its
// clock but never reaches the speaker, and resume() has nothing left to do.
// Now a dead clock outside a gesture only asks for a tap; play() (a tap)
// rebuilds for real. Every node the app keeps across the rebuild is reset.
export function gestureActive() { return !(typeof navigator !== "undefined" && navigator.userActivation) || navigator.userActivation.isActive; }
export function openMaster() { // declick: ramp the master up instead of snapping on
  const t = S.audio.currentTime;
  S.master.gain.cancelScheduledValues(t);
  S.master.gain.setValueAtTime(S.master.gain.value, t);
  S.master.gain.linearRampToValueAtTime(S.masterVol, t + 0.03);
}
export function trackGain(ti) {
  if (!S.trackGains[ti]) {
    S.trackGains[ti] = S.audio.createGain();
    S.trackGains[ti].gain.value = trackAudible(ti) ? trackVol(ti) : 0; // faders survive the stop/play rebuild
    const lv = S.audio.createGain(); // rides on the gain node (like _send), so a track reorder carries it along
    lv.gain.value = trackLevelVal(ti);
    lv.connect(S.master);
    S.trackGains[ti]._level = lv;
    if (S.audio.createStereoPanner) { // gain → panner → level → master; a chip track's stereo render passes through a centred panner unchanged
      S.trackPanners[ti] = S.audio.createStereoPanner();
      S.trackPanners[ti].pan.value = trackPanNow(ti);
      S.trackGains[ti].connect(S.trackPanners[ti]);
      S.trackPanners[ti].connect(lv);
    } else S.trackGains[ti].connect(lv);
    fxTrackWire(ti); // Mixer effects (#62, audio/fx.js): nothing is built while every value is at its default
  }
  return S.trackGains[ti];
}
export function trackVol(ti) { const v = S.song.tracks[ti] && S.song.tracks[ti].vol; return v === undefined ? 1 : v; }
export function trackPan(ti) { // the track: directive's pan, else the .mid's own (CC10 — a chip capture's channel), else centre
  const tr = S.song.tracks[ti]; if (!tr) return 0;
  return tr.pan !== undefined ? tr.pan : (tr.midiPan !== undefined ? tr.midiPan : 0);
}
// what the track's panner does now: a console part that comes with its own place, left and right, keeps it — the file's
// pan on top of it put every fixed-pan N64, PlayStation and SNES part twice as far out (#3827). His own pan always counts
export function trackPanNow(ti) {
  const tr = S.song.tracks[ti], L = S.levels;
  return tr && tr.pan === undefined && L && L.chipTracks && L.chipTracks.has(ti) && chipPlaced(chipSourceName(tr.name)) ? 0 : trackPan(ti);
}
// ---- the shared reverb bus (CC91, NIGHT-ROLL.md "MIDI support"). ONE
// ConvolverNode per master (the live context's, or a bounce's offline one),
// made lazily the first time a synth note has a reverb send above 0 — a song
// with no CC91 never builds it. No new context (iOS keeps the one it has);
// the impulse is generated (noise × a 1.8 s exponential decay), not fetched.
// Its length is the song's reverb size (mix: revsize, Mixer effects #62; 1.8 s
// when unset). The convolver normalises its impulse, so a longer room would
// come out louder: Chromium scales the impulse to a fixed RMS, so the wet
// energy grows with its length (+3 dB per doubling). The return gain takes
// (1.8 / size) ^ REVERB_SIZE_EXP (the square root) to keep it level
// (tests/e2e/mixer-fx.spec.mjs T9: 0.6 s and 3.6 s rooms within 2 dB).
export const REVERB_SEC = 1.8, REVERB_RETURN = 0.5, REVERB_SIZE_EXP = 0.5;
// The noise is seeded (one fixed seed per channel, so the two sides stay
// decorrelated): the same song exports the same file twice, and a saved song
// renders the same after a reload (Mixer effects #62, T5). Math.random made
// every render's room a different one, a few dB apart on a single low note.
export function reverbNoise(seed) { // mulberry32: 0..1
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function reverbImpulse(ctx, sec = REVERB_SEC) {
  const len = Math.max(1, Math.round(ctx.sampleRate * sec));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), rnd = reverbNoise(0x5EED91 + c);
    for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}
export function reverbReturnVal(cv) { return REVERB_RETURN * synthLevelNow() * Math.pow(REVERB_SEC / ((cv && cv._sec) || REVERB_SEC), REVERB_SIZE_EXP); }
export function reverbIn() {
  if (!S.audio || !S.master || !S.audio.createConvolver) return null;
  const have = S.reverbBus.get(S.master);
  if (have) return have;
  const cv = S.audio.createConvolver();
  const sec = (S.song && S.song.mix && S.song.mix.revsize) || REVERB_SEC; // built at the song's size: the bus is made after fxSync ran (#62 review R1)
  cv.buffer = reverbImpulse(S.audio, sec);
  cv._sec = sec;
  const ret = S.audio.createGain();
  ret.gain.value = reverbReturnVal(cv); // only synth notes send (CC91): the return rides the synth level
  cv.connect(ret);
  ret.connect(S.master);
  cv._ret = ret;
  S.reverbBus.set(S.master, cv);
  return cv;
}
// a track's post-fader send into the bus: hangs off its trackGain node, so a
// stop/reorder/bounce that swaps S.trackGains takes the send with it; the
// fader and mute reach it through updateTrackGains
export function trackSend(ti) {
  const tg = trackGain(ti);
  if (tg._send) return tg._send;
  const inp = reverbIn();
  if (!inp) return null;
  const s = S.audio.createGain();
  s.gain.value = trackAudible(ti) ? trackVol(ti) : 0;
  s.connect(inp);
  tg._send = s;
  return s;
}
// ramp: the song gain moves over that many seconds instead of at once (audio/levels.js, while a song sounds)
export function updateTrackGains(ramp) {
  if (!S.audio) return;
  S.song.tracks.forEach((_, ti) => {
    if (S.trackGains[ti]) S.trackGains[ti].gain.setValueAtTime(trackAudible(ti) ? trackVol(ti) : 0, S.audio.currentTime);
    if (S.trackGains[ti] && S.trackGains[ti]._send) S.trackGains[ti]._send.gain.setValueAtTime(trackAudible(ti) ? trackVol(ti) : 0, S.audio.currentTime);
    if (S.trackPanners[ti]) S.trackPanners[ti].pan.setValueAtTime(trackPanNow(ti), S.audio.currentTime);
    if (S.trackGains[ti] && S.trackGains[ti]._level) {
      const g = S.trackGains[ti]._level.gain, t = S.audio.currentTime;
      g.cancelScheduledValues(t);
      if (ramp > 0) { g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(trackLevelVal(ti), t + ramp); } else g.setValueAtTime(trackLevelVal(ti), t);
    }
  });
  const rv = S.master && S.reverbBus.get(S.master);
  if (rv && rv._ret) rv._ret.gain.setValueAtTime(reverbReturnVal(rv), S.audio.currentTime);
  fxSync(); // Mixer effects (#62): EQ, sends, reverb size and the limiter stage follow the same values
}
updateTrackGains = prof("updateTrackGains", updateTrackGains); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()
export function dutyWave(duty) {
  const N = 32, real = new Float32Array(N), imag = new Float32Array(N);
  for (let n = 1; n < N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  return S.audio.createPeriodicWave(real, imag);
}
export function nesTriWave() {
  const N = 32, H = 32, real = new Float32Array(H), imag = new Float32Array(H);
  const x = Array.from({length: N}, (_, i) => (i < 16 ? 15 - i : i - 16) / 7.5 - 1);
  for (let k = 1; k < H; k++) for (let i = 0; i < N; i++) {
    real[k] += x[i] * Math.cos(2 * Math.PI * k * i / N) * 2 / N;
    imag[k] += x[i] * Math.sin(2 * Math.PI * k * i / N) * 2 / N;
  }
  return S.audio.createPeriodicWave(real, imag);
}
export function makeOsc(type) {
  const o = S.audio.createOscillator();
  if (type === "square25") {
    if (!S.pulse25) S.pulse25 = dutyWave(0.25);
    o.setPeriodicWave(S.pulse25);
  } else if (type === "square12") {
    if (!S.pulse12) S.pulse12 = dutyWave(0.125);
    o.setPeriodicWave(S.pulse12);
  } else if (type === "nesTri") { // the 2A03 triangle: 32 steps, 16 levels (15..0, 0..15), not a smooth ramp
    if (!S.nesTri) S.nesTri = nesTriWave();
    o.setPeriodicWave(S.nesTri);
  } else if (type === "organ") { // drawbar-ish harmonic stack, flat sustain
    if (!S.organWave) {
      const real = new Float32Array([0, 1, 0.55, 0.28, 0.4, 0.1, 0.16, 0, 0.1]);
      S.organWave = S.audio.createPeriodicWave(real, new Float32Array(real.length));
    }
    o.setPeriodicWave(S.organWave);
  } else o.type = type;
  return o;
}
export function pluckBuffer(p) {
  if (S.pluckCache[p]) return S.pluckCache[p];
  if (Object.keys(S.pluckCache).length > 40) S.pluckCache = {}; // runaway-range guard
  const sr = S.audio.sampleRate;
  const f0 = 440 * Math.pow(2, (p - 69) / 12);
  const N = Math.max(2, Math.round(sr / f0));
  const buf = S.audio.createBuffer(1, Math.ceil(sr * 2), sr);
  const ch = buf.getChannelData(0);
  const dl = new Float32Array(N);
  const rnd = reverbNoise(0x9A7C + p); // seeded per pitch: the cache empties past 40 pitches, and a stem's pluck must be the mix's (audio/stems.js)
  for (let i = 0; i < N; i++) dl[i] = rnd() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < ch.length; i++) {
    const cur = dl[idx], nxt = dl[(idx + 1) % N];
    ch[i] = cur;
    dl[idx] = (cur + nxt) * 0.5 * 0.997; // averaging = lowpass; 0.997 = string damping
    idx = (idx + 1) % N;
  }
  S.pluckCache[p] = buf;
  return buf;
}
export const pieceState = new Map();
// session audition: gm pitch -> "solo" | "mute" (tap a gutter label to cycle)
export function pieceAudible(p) { // any solo active = only solos play; else mutes are skipped
  let anySolo = false;
  for (const v of pieceState.values()) if (v === "solo") { anySolo = true; break; }
  const st = pieceState.get(p);
  return anySolo ? st === "solo" : st !== "mute";
}
export const drumNoise = {};
// len -> AudioBuffer (decay-shaped noise, reusable forever)
export function drumNoiseBuf(len) {
  const key = String(len);
  if (drumNoise[key] && drumNoise[key].sampleRate === S.audio.sampleRate) return drumNoise[key];
  const buf = S.audio.createBuffer(1, Math.ceil(S.audio.sampleRate * len), S.audio.sampleRate);
  const ch = buf.getChannelData(0);
  for (let k = 0; k < ch.length; k++) ch[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / ch.length, 1.5);
  return (drumNoise[key] = buf);
}
export const DRUM_LONG_SEC = 1;
// a captured hit this long or longer is a sustained noise voice (e.g. an SPC NON "wash" —
  // tools/spc/notes.mjs classifyNoiseVoices still calls a few genuinely busy/long voices drums), not a tick: sustain it
export const DRUM_SUSTAIN_CAP_SEC = 8;
// bound the noise buffer so a mis-tagged multi-minute hold can't allocate forever
export function drumHit(ti, p, when, vel, durSec) {
  if (!pieceAudible(p)) return; // audition state: the hit is skipped, notes untouched
  const g = S.audio.createGain();
  g.connect(trackGain(ti));
  // kit balance (Josh 2026-08-18: "the hi-hat was dominating" — noise reads
  // far louder than a sine thump at equal amplitude): kick/toms up, hats down
  const v = 0.75 * (0.3 + 0.7 * vel / 127);
  // a long captured duration (Josh, FF4 "Main Theme (Ocean)" voice 6, 2026-10-01):
  // collapsing a ~4s noise swell to the fixed 45ms tick below turned it into a
  // bright click at the swell's onset. Respect the duration instead — decay-shaped
  // noise (drumNoiseBuf already shapes it) sustained over the real length, same
  // highpass cue for the hat-register pitches, no oscillator thump for kick/toms
  // (a swell this long was never a beater hit). Real short hits are untouched —
  // this branch only fires once durSec clears DRUM_LONG_SEC.
  if (durSec != null && durSec >= DRUM_LONG_SEC) {
    const len = Math.min(durSec, DRUM_SUSTAIN_CAP_SEC);
    const buf = drumNoiseBuf(len);
    const src = S.audio.createBufferSource();
    src.buffer = buf;
    g.gain.value = v * 0.5;
    if (p === 42 || p === 44 || p === 46) { // hat-register clock: same brightness cue as a short hat
      const hp = S.audio.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 6500;
      src.connect(hp);
      hp.connect(g);
    } else src.connect(g);
    src.onended = () => { try { g.disconnect(); } catch (err) {} };
    src.start(when);
    src.stop(when + len + 0.05);
    return;
  }
  if (p <= 36 || (p >= 41 && p <= 47 && p !== 42 && p !== 44 && p !== 46)) { // kick & toms: pitched thump
    const o = S.audio.createOscillator();
    o.type = "triangle";
    // kick starts its sweep high (160Hz) so SOMETHING lives in the band small
    // speakers can reproduce — a pure 110→44Hz thump vanishes on an iPad
    // (Josh 2026-08-18: "I can't hear it at all. I should feel it or something")
    const f0 = p <= 36 ? 160 : 150 + (p - 41) * 18;
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(p <= 36 ? 45 : f0 * 0.4, when + 0.12);
    g.gain.setValueAtTime(v, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
    o.connect(g);
    o.onended = () => { try { g.disconnect(); } catch (err) {} };
    o.start(when); o.stop(when + 0.2);
    if (p <= 36) { // beater click: the transient that reads as "kick" on small speakers
      const buf = drumNoiseBuf(0.008); // cached — a fresh buffer per kick was a round-2 miss
      const click = S.audio.createBufferSource();
      click.buffer = buf;
      const cg = S.audio.createGain();
      cg.gain.value = v * 0.55;
      click.connect(cg);
      cg.connect(g);
      click.start(when);
    }
    return;
  }
  // snare / hats / cymbals: noise burst, length by GM pitch. Bursts are CACHED
  // per length — a fresh AudioBuffer noise-filled per hit was pure GC churn
  // (iPad degraded 120fps -> 52 with 75ms pauses as the graph aged, 2026-08-25)
  const len = p === 38 || p === 40 || p === 39 ? 0.11 : (p === 49 || p === 51 || p === 57 ? 0.3 : 0.045);
  const buf = drumNoiseBuf(len);
  const src = S.audio.createBufferSource();
  src.buffer = buf;
  g.gain.value = v * (len < 0.06 ? 0.5 : 0.62); // hats: the 6.5k highpass sheds most of the
  // noise's energy, so the gain compensates — still under snares (Josh: "still too quiet", 2026-08-22)
  if (len < 0.06) { // hats: highpass ABOVE the pulses' energy — masking, not level,
    // is why they vanish under regular instruments (Josh 2026-08-22, same
    // mechanism as the kick: cut through by brightness, not a volume war)
    const hp = S.audio.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6500;
    src.connect(hp);
    hp.connect(g);
  } else src.connect(g);
  src.onended = () => { try { g.disconnect(); } catch (err) {} };
  src.start(when);
  src.stop(when + len + 0.05);
}
drumHit = prof("drumHit", drumHit); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

export function ensureAudio() { // one context for the app's lifetime — iOS Safari
  // glitches the first render quantum of a fresh context. But a context iOS
  // has killed (state "closed") can never come back: rebuild + re-warm.
  if (S.audio && S.audio.state === "closed") { // iOS closes a context under pressure; rebuilding it OUTSIDE a tap gives a mute one until relaunch — leave it, play()'s tap rebuilds
    if (!gestureActive()) return;
    S.audio = null; S.master = null; S.pulse25 = null; S.pulse12 = null; S.nesTri = null; S.trackGains = []; S.trackPanners = []; S.metGain = null; S.organWave = null;
  }
  if (S.audio) return;
  // WebKit picks the page's audio session itself: plain Web Audio gets an
  // "ambient" one, which iOS silences the moment the app leaves the screen
  // (the shell's AVAudioSession .playback and its audio background mode were
  // not enough — Josh, 2026-09-28, Chrono Trigger stopped on leaving).
  // "playback" is a music player's session: it keeps going off-screen.
  // …but only while Night Roll actually PLAYS (Josh, 2026-09-30: switching
  // in from YouTube stopped it at once — "playback" doesn't mix, and the
  // context is made on the first tap anywhere). Idle and note previews:
  // "ambient", which mixes; play() / the metronome ask for "playback".
  audioSessionType("ambient");
  S.audio = new (window.AudioContext || window.webkitAudioContext)();
  S.audio.onstatechange = () => { logDebug("audio state: " + (S.audio && S.audio.state) + (document.hidden ? " (app hidden)" : "")); if (S.audio && S.audio.state === "closed") logErr("audio engine closed by the system — tap ▶ to rebuild it"); };
  ({master: S.master, limiter: S.limiter} = masterChain(S.audio, true));
  S.trackGains = []; S.trackPanners = [];
  warmContext();
}
export function rebuildAudio(why) {
  // the session the caller already asked for survives the rebuild: ensureAudio() starts a context on "ambient", and
  // play() rebuilds AFTER it asked for "playback" — the new engine ran, the playhead moved, and the ring switch muted
  // every note until ⏮'s second play() asked again (Josh #1676, back in the app after a while)
  const session = audioSessionNow();
  try { if (S.audio) S.audio.close().catch(() => {}); } catch (err) { /* already closed */ }
  S.audio = null; S.master = null; S.pulse25 = null; S.pulse12 = null; S.nesTri = null; S.trackGains = []; S.trackPanners = []; S.metGain = null; S.organWave = null;
  ensureAudio(); // rebuilds + re-warms (covers the first-quantum glitch)
  if (session === "playback" || session === "play-and-record") audioSessionType(session); // a mic take's session too (mic record F9)
  logDebug("audio engine rebuilt (" + why + "; gesture " + (gestureActive() ? "active" : "lapsed") + ")");
}
// WebKit leaves resume() pending — never resolved, never rejected — when it won't start the context (no tap; measured in
// iOS Safari 2026-11-28): an unbounded await froze play() before the transport started, silent, no message
export const RESUME_WAIT_MS = 1500;
export function resumeBounded() { return Promise.race([S.audio.resume().catch(() => {}), new Promise(r => setTimeout(r, RESUME_WAIT_MS))]); }
export async function resumeAudio() {
  if (!S.audio) return;
  const tapped = gestureActive(); // read NOW: transient activation lapses during the awaits below
  await resumeBounded();
  if (await clockAlive()) return;
  await resumeBounded();
  if (await clockAlive()) return;
  if (!tapped) { logDebug("audio clock not moving, no tap to wake it (" + clockProbeText() + ")"); return; } // never rebuild here: see above
  rebuildAudio("clock not moving inside a tap: " + clockProbeText());
  await resumeBounded();
  if (!(await clockAlive())) { // a real silence: rebuilt inside a tap and still dead — this one he can act on
    setInfo("audio asleep — tap ▶ again");
    logErr("audio asleep: rebuilt the engine inside your tap and its clock still doesn't move (" + clockProbeText() + ") — tap ▶ again; if it stays silent, relaunch the app");
  }
}

export function initEngine1() {
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("touchstart", () => {}, {passive: true});
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || !S.audio || S.audio.state === "closed" || S.wakeInFlight) return; // a closed one waits for the tap
    if (S.playing && S.audio.state === "running") return;
    // idle: back to the mixing session BEFORE the wake. A tap, ▶ or the click
    // left "playback" behind if the app was hidden when it ended (every revert
    // skips a hidden page), and resuming the context under "playback" stopped
    // YouTube the moment Josh switched back in (2026-10-02)
    if (!S.playing && !S.albumRun && !met.on) audioSessionType("ambient");
    S.wakeInFlight = true;
    try { await resumeAudio(); } finally { S.wakeInFlight = false; }
  });
}

// The iOS silent-switch bypass is GONE (Josh, 2026-08-25). It looped a 2.0s
// silent <audio> forever to hold the tab in the "media playback" category the
// hardware mute switch does not silence. On WebKit every loop wrap is a seek,
// and his recordings put a stall burst on exactly that 2.0s beat — clean for
// 70s, then every other second after one note move, worsening until reload.
// It was added 2026-08-22 for a friend's "it won't play"; the perf collapse
// dates from 08-24. A comfort feature is not worth a third of the frame
// budget. If the mute switch bites someone again: say so in the UI, or hold
// the classification with a MUCH longer buffer so seeks are rare — do not
// re-introduce a 2-second loop.
export function initEngine2() {
  document.addEventListener("pointerdown", function warm() {
    document.removeEventListener("pointerdown", warm);
    ensureAudio();
    resumeAudio();
    if (S.sfPreloadPending) sfPreloadForSong(); // the boot-time preload deferred to this gesture
  }, {capture: true});
}
