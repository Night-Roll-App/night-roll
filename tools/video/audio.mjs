// tools/video/audio.mjs — the soundtrack of a how-to video, rendered offline.
// Playwright's recording has no audio, so each song the video plays is rendered
// here from the same chip file the video imported, through the app's own
// emulators and renderers (tools/chip-worker.mjs's RUNNERS — the pipeline the
// app's Worker runs), and laid onto the video's timeline at the moments the
// spec's probe saw it play (segments: from video second `at`, play song second
// `from`, until video second `until`). Song second 0 is the first note, as in
// the app (the runner's lead is skipped).
import { writeFileSync } from "node:fs";
import { RUNNERS } from "../chip-worker.mjs";

const RATE = 44100;
const MODULES = { // mirrors CHIPS[kind].files/shared (src/audio/chip.js) — the chip's own files override the shared ones
  nsf: { files: ["../nsf/nsf.mjs", "../nsf/notes.mjs", "../nsf/apu-render.mjs"], shared: [] },
  gbs: { files: ["../gbs/gbs.mjs", "../gbs/notes.mjs", "../gbs/apu-render.mjs"], shared: ["../nsf/notes.mjs", "../nsf/midi-write.mjs"] },
  spc: { files: ["../spc/spc.mjs", "../spc/notes.mjs", "../spc/apu-render.mjs"], shared: ["../nsf/notes.mjs", "../nsf/midi-write.mjs"] },
};
async function modules(kind) {
  const c = MODULES[kind];
  if (!c) throw new Error("no soundtrack renderer for chip kind " + kind + " (tools/video/audio.mjs MODULES)");
  const load = f => import(new URL(f, import.meta.url).href);
  return Object.assign({}, ...(await Promise.all(c.shared.map(load))), ...(await Promise.all(c.files.map(load))));
}

// bytes of a chip file, its 1-based song number → mono Float32Array at 44.1 kHz, peak-normalised to -3 dBFS
export async function renderChipSong(kind, bytes, n, seconds) {
  const R = RUNNERS[kind], M = await modules(kind);
  const parsed = R.parse(M)(bytes, {});
  const lead0 = 2; // render a little past the end: the lead is only known after the run
  const res = await R.run(M, parsed, n, seconds + lead0, () => {});
  const lead = R.lead(M, res) || 0;
  const r = await R.render(M, res, { sampleRate: kind === "spc" ? 32000 : RATE, onProgress: () => {} });
  const rate = r.sampleRate || (kind === "spc" ? 32000 : RATE);
  const names = R.channels || Object.keys(r);
  let src = null;
  for (const k of names) {
    const v = r[k]; if (!v) continue;
    const parts = v instanceof Float32Array ? [[v, 1]] : v.l instanceof Float32Array ? [[v.l, .5], [v.r, .5]] : [];
    for (const [a, g] of parts) { if (!src) src = new Float32Array(a.length); for (let i = 0; i < Math.min(a.length, src.length); i++) src[i] += a[i] * g; }
  }
  const out = new Float32Array(Math.ceil(seconds * RATE));
  if (src) for (let i = 0; i < out.length; i++) { // resample (SNES 32 kHz) and skip the lead
    const x = (lead + i / RATE) * rate, j = Math.floor(x), f = x - j;
    out[i] = j + 1 < src.length ? src[j] * (1 - f) + src[j + 1] * f : 0;
  }
  let dc = 0; for (const v of out) dc += v; dc /= out.length || 1; // the NES/GB mixers never go below zero
  let peak = 0; for (let i = 0; i < out.length; i++) { out[i] -= dc; peak = Math.max(peak, Math.abs(out[i])); }
  const g = peak ? 0.707 / peak : 0;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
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
