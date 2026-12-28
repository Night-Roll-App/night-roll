// src/audio/volume-log.js — the volume record (to-do #3674): what level each song played at and why, every change of
// level while it plays, and the loudest output of each second. "The volume spikes at random" (Josh, 2026-12-27) could
// not be answered from any log. Retro Dev's shell reads window.nrVolumeLog() every 10 s and appends it to
// Documents/volume.log (retro-player AppDelegate.swift VolumeLog, Debug builds only). The first read turns the record
// on: a store build and a browser never ask, so nothing is measured or kept there. Nothing is sent anywhere.
//
// Lines: "play <album/song> level +4.3 dB (cache, song -20.3 LUFS peak -5.1)", "level a -> b …: reason",
// "out <song second> <loudest LUFS of each of the next ≤ 10 seconds> peak <dBFS> limiter <dB it took off>".
// A sudden rise carries the word JUMP: search for that.
import { S } from "../state.js";
import { linToDb } from "./loudness.js";

export const VOL_READ_MS = 500; // two looks a second at the last 0.7 s (hidden, the system allows about one)
export const VOL_JUMP_DB = 8, VOL_JUMP_ABOVE = -14; // a second this much louder than the 10 before it, and louder than a song's normal level
const VOL_LINES_MAX = 2000; // a shell that stopped reading

export function volumeEvent(text) { // one line, stamped; free when the record is off
  const v = S.volLog;
  if (!v.on) return;
  v.lines.push(new Date().toISOString().slice(0, 19) + "Z " + text);
  if (v.lines.length > VOL_LINES_MAX) v.lines.shift();
}
// {lufs, peak} of a mono window: its loudest 400 ms (unweighted; the tap is (L + R) / 2)
export function volumeOf(buf, rate) {
  const W = Math.max(1, Math.round(rate / 5));
  let peak = 0, best = 0, prev = -1, acc = 0, n = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i], a = x < 0 ? -x : x;
    if (a > peak) peak = a;
    acc += x * x;
    if (++n === W) { const e = acc / W; if (prev >= 0) best = Math.max(best, (prev + e) / 2); prev = e; acc = 0; n = 0; }
  }
  return {lufs: best > 0 ? Math.max(-99, -0.691 + 10 * Math.log10(2 * best)) : -99, peak: Math.max(-99, linToDb(peak))};
}
function volumeTap() { // an analyser on what goes to the speaker (one per audio engine; it feeds nothing)
  const v = S.volLog, out = S.limiter && S.limiter._out, src = out && S.audio && out !== S.audio.destination ? out : S.limiter || S.master;
  if (!src || !S.audio || !S.audio.createAnalyser) return null;
  if (v.tap && v.tapOf === src) return v.tap;
  const a = S.audio.createAnalyser();
  a.fftSize = 32768;
  src.connect(a);
  v.tap = a; v.tapOf = src; v.buf = new Float32Array(a.fftSize);
  return a;
}
export function volumeRead() { // the timer
  const v = S.volLog;
  if (!S.playing || !S.audio || S.audio.state !== "running") { volumeFlush(); return; }
  const a = volumeTap();
  if (!a || !a.getFloatTimeDomainData) return;
  a.getFloatTimeDomainData(v.buf);
  volumeSecond(S.audio.currentTime, volumeOf(v.buf, S.audio.sampleRate), S.limiter ? Number(S.limiter.reduction) || 0 : 0);
}
// one look, into its second; a second that is over is kept, compared with the ten before it, and written ten to a line
export function volumeSecond(t, now, reduction) {
  const v = S.volLog, sec = Math.floor(t);
  if (v.cur && v.cur.sec !== sec) {
    const c = v.cur;
    if (v.recent.length && c.sec - v.recent[v.recent.length - 1].sec > 60) v.recent = []; // after a long pause nothing is sudden
    const before = v.recent.reduce((m, x) => Math.max(m, x.lufs), -99);
    if (v.recent.length >= 3 && c.lufs > VOL_JUMP_ABOVE && c.lufs - before > VOL_JUMP_DB)
      volumeEvent("JUMP output " + before.toFixed(1) + " -> " + c.lufs.toFixed(1) + " LUFS at " + c.at + " s, song gain " + (S.levels && S.levels.gainDb !== null ? S.levels.gainDb.toFixed(1) : "0") + " dB");
    v.recent.push(c); if (v.recent.length > 10) v.recent.shift();
    v.secs.push(c); if (v.secs.length >= 10) volumeFlush();
    v.cur = null;
  }
  if (!v.cur) v.cur = {sec, at: Math.max(0, Math.round(t - S.playT0 + S.playOffset)), lufs: -99, peak: -99, red: 0};
  v.cur.lufs = Math.max(v.cur.lufs, now.lufs); v.cur.peak = Math.max(v.cur.peak, now.peak); v.cur.red = Math.min(v.cur.red, reduction);
}
function volumeFlush() {
  const v = S.volLog;
  if (!v.secs.length) return;
  const max = k => v.secs.reduce((m, x) => Math.max(m, x[k]), -99);
  volumeEvent("out " + v.secs[0].at + " " + v.secs.map(x => Math.round(x.lufs)).join(" ") + " peak " + max("peak").toFixed(1) + " limiter " + v.secs.reduce((m, x) => Math.min(m, x.red), 0).toFixed(1));
  v.secs = [];
}
export function volumeLogRead() { // window.nrVolumeLog (session/boot.js): the lines since the last read
  const v = S.volLog;
  if (!v.on) {
    v.on = true;
    v.timer = setInterval(volumeRead, VOL_READ_MS);
    volumeEvent("record on");
  }
  return v.lines.splice(0).join("\n");
}
