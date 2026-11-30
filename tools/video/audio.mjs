// tools/video/audio.mjs — the soundtrack of a how-to video, rendered offline.
// Playwright's recording has no audio, so the song the video plays is rendered
// here from the same NSF the video imported, through the app's own emulator
// and APU renderer (tools/nsf/), and laid onto the video's timeline at the
// moments the spec logged (timeline.json "audio" segments: from video second
// `at`, play song second `from`, until `until`).
import { readFileSync, writeFileSync } from "node:fs";
import { parseNSF, runNSF } from "../nsf/nsf.mjs";
import { renderApu } from "../nsf/apu-render.mjs";
import { reconstruct } from "../nsf/notes.mjs";

const RATE = 44100;

export function renderNsfSong(file, song1Based, seconds) { // → Float32Array, mono, peak-normalised to -3 dBFS
  const nsf = parseNSF(readFileSync(file));
  const res = runNSF(nsf, song1Based, seconds);
  const r = renderApu(res.apuLog, res.frames, res.frameSec, { sampleRate: RATE, prg: res.prg });
  const mix = new Float32Array(Math.ceil(seconds * RATE));
  for (const k of ["pulse1", "pulse2", "triangle", "noise", "dpcm"]) {
    const a = r[k]; if (!a) continue;
    for (let i = 0; i < Math.min(a.length, mix.length); i++) mix[i] += a[i];
  }
  let dc = 0; for (const v of mix) dc += v; dc /= mix.length || 1; // the APU's output never goes below zero
  let peak = 0; for (let i = 0; i < mix.length; i++) { mix[i] -= dc; peak = Math.max(peak, Math.abs(mix[i])); }
  const g = peak ? 0.707 / peak : 0;
  for (let i = 0; i < mix.length; i++) mix[i] *= g;
  return { pcm: mix, notes: reconstruct(res.apuLog, res.frames, res.frameSec).length };
}

// segments: [{at, from, until}] in seconds (video time, song time, video time)
export function layTrack(song, segments, totalSec, fadeSec = 0.04) {
  const out = new Float32Array(Math.ceil(totalSec * RATE));
  for (const s of segments) {
    const a = Math.max(0, Math.round(s.at * RATE)), b = Math.min(out.length, Math.round(s.until * RATE));
    const src = Math.round(s.from * RATE), fade = Math.round(fadeSec * RATE);
    for (let i = a; i < b; i++) {
      const j = src + (i - a);
      if (j < 0 || j >= song.length) continue;
      const env = Math.min(1, (i - a) / fade, (b - i) / fade); // no clicks at a cut
      out[i] += song[j] * env;
    }
  }
  return out;
}

export function writeWav(file, pcm) { // 16-bit mono PCM
  const buf = Buffer.alloc(44 + pcm.length * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + pcm.length * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  writeFileSync(file, buf);
}
