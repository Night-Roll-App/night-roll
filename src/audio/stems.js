import { trackInEra } from "../model/eras.js";
import { S } from "../state.js";
import { chip } from "./chip.js";
import { chipPartTrack } from "./chip.js";
import { chipSoundingTracks } from "./levels.js";
import { trackAudible } from "./engine.js";
import { masterChain } from "./engine.js";
import { fxMasterWire } from "./fx.js";
import { bounceTailSec } from "./fx.js";
import { renderSongOffline } from "./bounce.js";
import { wavEncode } from "./bounce.js";
import { wavEncodeFloat } from "./bounce.js";
import { exportFileSink } from "./bounce.js";
import { zipWriter } from "../platform/zip-write.js";
import { tickToSec } from "../midi/parse.js";
import { yieldTask } from "../model/jobs.js";
import { hearMidi } from "./chip.js";
import { keepPitch } from "./clips.js";
import { audioBufCache } from "./clips.js";
import { pieceState } from "./engine.js";
import { gameLibSync } from "./voices.js";
import { sf2Sync } from "./voices.js";
import { sfBank } from "./voices.js";

// ---- Stems (night-roll#60, docs/plans/2026-12-24-stems-export.md, NIGHT-ROLL.md "Audio export"): one WAV per track,
// or per console voice, all as long as the full mix and starting with it, that add up to the full mix file.
// Everything on a track is linear and rendered with it (fader, pan, EQ, level, its own reverb send). What acts on the
// SUM is not: the master's safety compressor and the Mixer's limiter stage. A stem run through those by itself would be
// turned down by its own peaks, not the mix's, so the mix is rendered once with the sound before and after them, and
// every stem (rendered before them) gets the gain they gave the mix, sample by sample.
export const STEMS_MAX_BYTES = 1024 * 1024 * 1024; // the mix pass's peak: four channels and the gain curve
const GAIN_FLOOR = 1e-4; // −80 dBFS: under it a ratio of two samples says more about rounding than about gain

// what can be exported, in track order: [{ti, part?, name, file, why}]. why: null = in the mix you see and hear, else
// "muted" | "hidden" | "not soloed" (left out unless All tracks). A track with nothing on it is not listed.
export function stemList() {
  if (!S.song) return [];
  const console_ = chipSoundingTracks(), parts = Object.keys(chip.buffers || chip.pcm || {});
  const anySolo = S.trackState.some((s, i) => s.solo && trackInEra(i));
  const pad = Math.max(2, String(S.song.tracks.length).length), out = [];
  S.song.tracks.forEach((tr, ti) => {
    if (!trackInEra(ti)) return; // a song in two versions: the one that is on is what is exported
    const st = S.trackState[ti] || {};
    const why = !trackAudible(ti) ? (anySolo ? "not soloed" : "muted") : st.hidden ? "hidden" : null;
    // console parts that play through this track without being it (the NES sample channel on an older capture): a voice
    // of the chip, so a file of its own
    const guests = console_.has(ti) ? parts.filter(n => n !== tr.name && chipPartTrack(n) === ti) : [];
    const own = console_.has(ti) ? parts.includes(tr.name) || !guests.length
      : tr.kind === "audio" ? (tr.clips || []).length > 0 : (tr.notes || []).some(n => !n.gone);
    const add = (name, part) => out.push({ti, part, name, why, file: String(ti + 1).padStart(pad, "0") + " " + stemSafeName(name) + ".wav"});
    if (own) add(tr.name || "Track " + (ti + 1), guests.length ? {skip: guests} : undefined);
    for (const g of guests) add(g, {only: g});
  });
  return out;
}
export function stemSafeName(s) { // a track name into a file name every system takes
  return String(s == null ? "" : s).replace(/[\u0000-\u001f\/\\:?"*<>|%]+/g, "-").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim() || "track";
}
export function stemsBytes(sec, rate) { return sec * rate * 4 * 5; }

// how many frames the master's stages hold the sound back (a compressor looks ahead), and their gain on a quiet sound:
// measured with an impulse through the same nodes, since the figure is the browser's own
export async function masterDelay(rate) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const at = Math.round(rate / 4), oac = new OAC(2, at * 2, rate);
  const saved = {audio: S.audio, master: S.master, limiter: S.limiter};
  try {
    S.audio = oac;
    ({master: S.master, limiter: S.limiter} = masterChain(oac));
    S.master.gain.value = 1;
    fxMasterWire();
    const b = oac.createBuffer(2, 1, rate), src = oac.createBufferSource();
    for (let c = 0; c < 2; c++) b.getChannelData(c)[0] = 0.1;
    src.buffer = b; src.connect(S.master); src.start(at / rate);
  } finally { ({audio: S.audio, master: S.master, limiter: S.limiter} = saved); }
  const d = (await oac.startRendering()).getChannelData(0);
  let best = at, max = 0;
  for (let i = at; i < d.length; i++) if (Math.abs(d[i]) > max) { max = Math.abs(d[i]); best = i; }
  return {delay: best - at, gain: max > 0 ? max / 0.1 : 1};
}
// the gain the master gave the mix, per frame: post[n] / pre[n − delay], post held to full scale as the 16-bit file
// holds it. → [left, right], one shared array unless the two sides ever differ (the ceiling or full scale cut one side)
export function stemGainCurve([postL, postR], [preL, preR], delay, quietGain) {
  const N = postL.length, L = new Float32Array(N);
  let R = null, held = quietGain;
  const cut = x => x > 1 ? 1 : x < -1 ? -1 : x;
  for (let n = 0; n < N; n++) {
    const i = n - delay, a = i >= 0 ? preL[i] : 0, b = i >= 0 ? preR[i] : 0, A = Math.abs(a), B = Math.abs(b);
    if (A < GAIN_FLOOR && B < GAIN_FLOOR) { L[n] = held; if (R) R[n] = held; continue; }
    const loudL = A >= B, g = loudL ? cut(postL[n]) / a : cut(postR[n]) / b;
    const other = loudL ? b : a, want = cut(loudL ? postR[n] : postL[n]);
    // the quieter side follows the louder one, unless that would miss its own output
    const g2 = Math.abs(other) >= GAIN_FLOOR && Math.abs(other * g - want) > 4e-6 ? want / other : g;
    if (g2 !== g && !R) R = L.slice();
    L[n] = loudL ? g : g2;
    if (R) R[n] = loudL ? g2 : g;
    held = g;
  }
  return [L, R || L];
}
// a stem as its file's bytes: moved by the delay, times the curve, in place. Over full scale (two tracks that cancel in
// the mix, or a loud one that is muted in it) it is a 32-bit float WAV: cutting it would break the sum
export function stemWav(chans, rate, delay, curve) {
  let peak = 0;
  chans.forEach((d, c) => {
    const g = curve[c] || curve[0];
    for (let n = d.length - 1; n >= 0; n--) {
      const v = n >= delay ? d[n - delay] * g[n] : 0;
      d[n] = v;
      if (v > peak) peak = v; else if (-v > peak) peak = -v;
    }
  });
  return (peak > 1 ? wavEncodeFloat : wavEncode)(chans.length, rate, chans);
}
// everything the sound is made of: a run renders the song many times, and an edit between two passes would give stems
// of two different songs
export function stemsFingerprint() {
  if (!S.song) return "";
  return JSON.stringify([S.songKey, S.playRate, S.masterVol, S.songEndTick, hearMidi(), keepPitch(), [...pieceState], S.song.mix || null, S.song.tempos,
    S.trackState.map(s => [!!s.muted, !!s.solo, !!s.hidden]),
    S.song.tracks.map(tr => {
      let h = 0;
      for (const n of tr.notes || []) if (!n.gone) h = (Math.imul(h, 31) + n.t * 7 + n.d * 131 + n.p * 8209 + n.v) | 0;
      return [tr.name, tr.voice, tr.vol, tr.pan, tr.midiPan, tr.rev, tr.eq, tr.drumsMark, tr.offset, h,
              (tr.clips || []).map(c => [c.file, c.at, c.offset, c.len])];
    })]);
}
// which sounds are loaded: the synth stands in for one that is not, so a voice arriving after the mix's pass would be
// in its stem and not in the mix
export function stemsLoaded() {
  const st = chip.stream;
  return JSON.stringify([chip.key, Object.keys(chip.buffers || chip.pcm || {}), st ? [st.key, [...st.silent]] : null,
    [...gameLibSync].map(([k, e]) => [k, Object.keys(e.samples).length]), [...sf2Sync.keys()], [...audioBufCache].map(([k, e]) => [k, e.status]), Object.entries(sfBank).map(([k, b]) => [k, Object.keys(b.buffers).length])]);
}
// The run. opts: {all, name (the zip's and its folder's), onProgress(frac, line), cancelled()}.
// → {ok: true, name, count, size} | {ok: false, cancelled?, why}. Nothing in the song is written: every pass works on
// copies of the engine's state and puts it back (renderSongOffline).
export async function stemsExportRun({all = false, name = "song", onProgress = () => {}, cancelled = () => false} = {}) {
  if (!S.song) return {ok: false, why: "no song open"};
  const song = S.song, mark = stemsFingerprint(), folder = stemSafeName(name) + " stems";
  let sink = null, loaded = null, done = 0, passes = stemList().filter(s => all || !s.why).length + 1, line = "Measuring the full mix";
  const tick = frac => { onProgress((done + frac) / passes, line); return !cancelled(); };
  const stopped = () => cancelled() ? {ok: false, cancelled: true, why: "cancelled"}
    : S.song !== song || stemsFingerprint() !== mark ? {ok: false, why: "the song changed while its stems were rendering — export them again"}
    : stemsLoaded() !== loaded ? {ok: false, why: "an instrument finished loading while the stems were rendering — export them again"} : null;
  const quit = async out => { if (sink) await sink.drop(); return out; };
  try {
    tick(0);
    const mix = await renderSongOffline({tap: "both", assetMs: 30000, onTick: tick});
    if (!mix.ok) return mix;
    loaded = stemsLoaded();
    const list = stemList().filter(s => all || !s.why); // after the first pass: only now is every console voice in
    if (!list.length) return {ok: false, why: "every track is muted, hidden or empty"};
    const rate = mix.buffer.sampleRate, {delay, gain} = await masterDelay(rate);
    const ch = c => mix.buffer.getChannelData(c);
    const curve = stemGainCurve([ch(0), ch(1)], [ch(2), ch(3)], delay, gain);
    const like = {rate, frames: mix.buffer.length, levels: mix.levels};
    mix.buffer = null;
    passes = Math.max(passes, list.length + 1); done = 1; // a console part first heard in the mix pass may add one
    sink = exportFileSink(folder + ".zip", "application/zip");
    const zw = zipWriter({deflate: true});
    for (const s of list) {
      line = "Rendering " + s.file.replace(/\.wav$/, "") + " (" + done + " of " + list.length + ")";
      const bad = stopped();
      if (bad) return await quit(bad);
      const r = await renderSongOffline({only: s.ti, part: s.part, tap: "pre", like, assetMs: 30000, onTick: tick});
      if (!r.ok) return await quit(r);
      if (done === list.length) { onProgress((done + 1) / passes, "Making the zip"); await yieldTask(); }
      const wav = stemWav([r.buffer.getChannelData(0), r.buffer.getChannelData(1)], rate, delay, curve);
      await yieldTask();
      await zw.add(folder + "/" + s.file, wav);
      await sink.append(zw.take());
      done++;
    }
    const bad = stopped();
    if (bad) return await quit(bad);
    await sink.append(zw.parts());
    onProgress(1, "Handing over the zip");
    await sink.deliver();
    return {ok: true, name: folder + ".zip", count: list.length, size: sink.size};
  } catch (err) { return await quit({ok: false, why: String(err && err.message || err)}); }
  finally { chip.kp = null; } // the stretched chunks every pass shared
}
// too long to hold on this device? → a reason, or null
export function stemsTooLong() {
  if (!S.song) return null;
  const sec = tickToSec(S.song, S.songEndTick) + bounceTailSec(), rate = (S.audio && S.audio.sampleRate) || 48000;
  if (stemsBytes(sec, rate) <= STEMS_MAX_BYTES) return null;
  return "too long for stems (" + Math.round(sec / 60) + " minutes; the most is " + Math.floor(STEMS_MAX_BYTES / stemsBytes(60, rate)) + ") — Full mix still works";
}
