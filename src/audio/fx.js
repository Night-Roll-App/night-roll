import { S } from "../state.js";
import { hasNoEffects } from "../model/eras.js";
import { rulesFor } from "../model/provenance.js";
import { MIX_REVSIZE_DEF } from "../model/rollnotes.js";
import { reverbIn } from "./engine.js";
import { reverbImpulse } from "./engine.js";
import { synthLevelNow } from "./engine.js";
import { reverbReturnVal } from "./engine.js";

// ---- Mixer effects (night-roll#62, docs/plans/2026-12-21-mixer-fx.md, NIGHT-ROLL.md "Audio gain stages").
// Per track: a 3-band EQ between the fader and the panner, and a reverb send from the level node into the ONE
// shared reverb bus the file's CC91 already uses. On the master: a limiter stage after the always-on safety
// limiter. Nothing here exists until a value leaves its default, so a song with no effect renders sample-identical
// to before (the e2e spec proves it). Per-track nodes ride on the track's gain node as tg._fx (the way _level and
// _send do: a reorder, a stop or a bounce carries them); the master's stage lives in S.fxMaster, keyed by the
// master node (the way S.reverbBus is). The fields read here (tr.rev, tr.eq, S.song.mix) are set by finalizeNotes
// only on a song you own, so this file never asks about ownership for the sound.
//
// Measured in headless Chromium (tests/e2e/mixer-fx.spec.mjs, 44.1 kHz offline renders, 2026-12-21):
//   limiter: a hot mix (six square tracks at fader 150%, master 200%) peaks at 1.103 (+0.9 dBFS) with the switch
//            off and 0.839 with it on (16-bit WAV peak 27480 of 32767), 0.000% of samples at the ceiling; a quiet
//            mix (peak −10.2 dBFS) moves −0.03 dB RMS;
//   EQ on one A1 square: low +12 → +11.6 dB under 200 Hz, high −12 → −10.6 dB over 5 kHz, mid +12 → +10.6 dB at
//            700 Hz–1.4 kHz; every untouched band within 0.4 dB;
//   send: a 0.25 s note's 0.3–0.8 s tail is silent at send 0, −45.9 dBFS at 0.5, −42.9 at 1 (dry note −16.4);
//            0.6 s and 3.6 s rooms within 0.2 dB wet RMS (−36.1 / −35.9); no effect renders sample-identical (max diff 0).
export const FX_EQ_BANDS = [{type: "lowshelf", freq: 200}, {type: "peaking", freq: 1000, q: 0.8}, {type: "highshelf", freq: 4000}];
// the limiter stage (tuned against T7): a fast compressor does the work, a trim takes back Chromium's make-up
// gain, and a hard ceiling at −0.1 dBFS is the guarantee. The ceiling is a WaveShaper whose curve is clamp(x) at
// every point with oversample "none": per sample its output never passes FX_CEIL, whatever the compressor lets
// through (it overshoots on attacks). 2x/4x oversampling rings past the ceiling, so it stays off.
export const FX_LIM = {threshold: -2, knee: 0, ratio: 20, attack: 0.001, release: 0.1, trimDb: -1.14};
export const FX_CEIL = 0.9886; // −0.1 dBFS
export const FX_SIZE_THROTTLE_MS = 150;
// the send's gain for an amount 0..1: its square root, so the slider's middle is half the power (−3 dB) and 1 is
// unity — the same level a file's CC91 at 127 sends (tuned against T9: send 0.5 leaves a tail over −50 dBFS)
export function fxSendGain(rev) { return rev > 0 ? Math.sqrt(Math.min(1, rev)) : 0; }

export function fxApplies(key = S.songKey) { return !!S.song && !!rulesFor(key).editNotes; } // a song you own: composition, copy, import
export function fxRevsize() { return (S.song && S.song.mix && S.song.mix.revsize) || MIX_REVSIZE_DEF; }
export function fxLimiterOn() { return !!(S.song && S.song.mix && S.song.mix.limiter); }
const eqWanted = tr => !!(tr && Array.isArray(tr.eq) && tr.eq.some(x => x));
const setP = (p, v) => { p.value = v; if (p.setValueAtTime) p.setValueAtTime(v, S.audio.currentTime); };

// the bus input a track send feeds: 1 / synth level, which cancels the return's synth-level factor (that factor
// exists for the pre-level CC91 sends; a track send leaves after the level node, at the track's real loudness)
export function fxIn() {
  const cv = reverbIn();
  if (!cv) return null;
  if (!cv._fxIn) {
    const g = S.audio.createGain();
    g.gain.value = 1 / synthLevelNow();
    g.connect(cv);
    cv._fxIn = g;
  }
  return cv._fxIn;
}
// build what this track's effects need and is not there yet; set every value. Called by trackGain (a fresh node)
// and by fxSync (a slider moved, an undo, a reload).
export function fxTrackWire(ti) {
  const tg = S.trackGains[ti], tr = S.song && S.song.tracks[ti];
  if (!tg || !tr || !S.audio || !tg._level) return;
  const dry = hasNoEffects(ti), eqOn = !dry && eqWanted(tr), rev = dry ? 0 : tr.rev; // the 8-bit version beside a 16-bit one plays without
  let fx = tg._fx;
  if (eqOn && !(fx && fx.eq) && S.audio.createBiquadFilter) {
    const next = S.audio.createStereoPanner && S.trackPanners[ti] ? S.trackPanners[ti] : tg._level; // where the fader feeds today
    const eq = FX_EQ_BANDS.map(b => {
      const f = S.audio.createBiquadFilter();
      f.type = b.type; f.frequency.value = b.freq;
      if (b.q) f.Q.value = b.q;
      f.gain.value = 0;
      return f;
    });
    eq[0].connect(eq[1]); eq[1].connect(eq[2]); eq[2].connect(next);
    tg.disconnect(next); // targeted: the Mixer meter's tap on tg stays
    tg.connect(eq[0]);
    fx = tg._fx = Object.assign(fx || {}, {eq});
  }
  if (rev > 0 && !(fx && fx.send)) {
    const inp = fxIn();
    if (inp) {
      const s = S.audio.createGain();
      s.gain.value = 0;
      tg._level.connect(s); // post-fader, post-EQ, post-pan, post-level: mute, solo and the fader reach it with no extra code
      s.connect(inp);
      fx = tg._fx = Object.assign(fx || {}, {send: s});
    }
  }
  if (!fx) return;
  if (fx.eq) fx.eq.forEach((f, i) => setP(f.gain, eqOn ? tr.eq[i] : 0)); // a band back at 0 stays wired (no rewiring mid-play)
  if (fx.send) setP(fx.send.gain, fxSendGain(rev));
}
// the master's limiter stage: built the first time the switch is on, then switched in and out of the path
export function fxMasterWire() {
  if (!S.audio || !S.master) return;
  const src = S.limiter || S.master; // the safety limiter (or, with no compressor support, the master) feeds the stage
  let st = S.fxMaster.get(S.master);
  const on = fxLimiterOn();
  if (on && !st) {
    const comp = S.audio.createDynamicsCompressor ? S.audio.createDynamicsCompressor() : null;
    if (comp) {
      comp.threshold.value = FX_LIM.threshold; comp.knee.value = FX_LIM.knee; comp.ratio.value = FX_LIM.ratio;
      comp.attack.value = FX_LIM.attack; comp.release.value = FX_LIM.release;
    }
    const trim = S.audio.createGain();
    trim.gain.value = Math.pow(10, FX_LIM.trimDb / 20);
    const ceil = S.audio.createWaveShaper();
    const N = 4097, curve = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = -1 + 2 * i / (N - 1); curve[i] = Math.max(-FX_CEIL, Math.min(FX_CEIL, x)); }
    ceil.curve = curve;
    ceil.oversample = "none";
    if (comp) comp.connect(trim);
    trim.connect(ceil);
    ceil.connect(S.audio.destination);
    st = {comp, trim, ceil, head: comp || trim, on: false};
    S.fxMaster.set(S.master, st);
  }
  if (!st || st.on === on) return;
  const out = src._out || S.audio.destination; // the output's ceiling when it plays live (engine.js masterChain)
  if (on) { src.disconnect(out); src.connect(st.head); }
  else { src.disconnect(st.head); src.connect(out); }
  st.on = on;
}
// the node whose output is what you hear: the ceiling when the limiter stage is on, else the master
// (recordRealtimeAudio taps it)
export function fxOut() {
  const st = S.master && S.fxMaster.get(S.master);
  return st && st.on ? st.ceil : S.master;
}
// every live value back on the nodes (updateTrackGains' last line). throttled: a size slider being dragged
// regenerates the impulse at most every FX_SIZE_THROTTLE_MS; the release (and every other caller) is not throttled.
export function fxSync(throttled) {
  if (!S.audio || !S.song) return;
  S.song.tracks.forEach((_, ti) => { if (S.trackGains[ti]) fxTrackWire(ti); });
  const cv = S.master && S.reverbBus.get(S.master);
  if (cv) {
    if (cv._fxIn) setP(cv._fxIn.gain, 1 / synthLevelNow());
    const sec = fxRevsize();
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (cv._sec !== sec && !(throttled && now - S.fxSizeT < FX_SIZE_THROTTLE_MS)) {
      S.fxSizeT = now;
      cv.buffer = reverbImpulse(S.audio, sec);
      cv._sec = sec;
      if (cv._ret) setP(cv._ret.gain, reverbReturnVal(cv));
    }
  }
  fxMasterWire();
}
// Download audio's tail: 1 s as always, or the room's length when a track sends to it (else the tail is cut)
export function bounceTailSec() {
  const send = !!(S.song && S.song.tracks.some((tr, ti) => tr.rev > 0 && !hasNoEffects(ti)));
  return send ? Math.max(1, fxRevsize() + 0.3) : 1;
}
