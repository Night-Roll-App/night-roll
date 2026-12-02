#!/usr/bin/env node
// Ten seconds of each demo-album track as a .wav, through the app's own chip
// code (each console's CPU runs the built file, its renderer makes the
// sound), for an ear check; prints each file's level so a silent one shows.
// Usage: node tools/demo-albums/preview.mjs [outDir] [seconds]
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildGbs, GB_ALBUM } from "./gb.mjs";
import { buildNsf, NES_ALBUM } from "./nes.mjs";
import { buildSpcAlbum } from "./spc.mjs";
import { parseGBS, runGBS } from "../gbs/gbs.mjs";
import { renderApu as gbRender } from "../gbs/apu-render.mjs";
import { parseNSF, runNSF } from "../nsf/nsf.mjs";
import { renderApu as nesRender } from "../nsf/apu-render.mjs";
import { parseSPC, runSPC } from "../spc/spc.mjs";
import { renderApu as spcRender } from "../spc/apu-render.mjs";

const out = process.argv[2] || fileURLToPath(new URL("../../tmp/demo-previews/", import.meta.url));
const SECS = Number(process.argv[3]) || 10;
const RATE = 22050;
mkdirSync(out, {recursive: true});

// every per-channel array the renderer returned, summed and normalized to -1 dBFS peak (level printed before)
function wav(r) {
  const chans = Object.values(r).filter(v => v instanceof Float32Array);
  const N = Math.min(...chans.map(c => c.length), Math.round(SECS * RATE));
  const mix = new Float32Array(N);
  for (const c of chans) for (let i = 0; i < N; i++) mix[i] += c[i];
  let peak = 0, sq = 0;
  for (const v of mix) { peak = Math.max(peak, Math.abs(v)); sq += v * v; }
  const rms = Math.sqrt(sq / Math.max(1, N));
  const g = peak > 0 ? 0.89 / peak : 0;
  const b = Buffer.alloc(44 + 2 * N);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * N, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(2 * RATE, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * N, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mix[i] * g * 32767))), 44 + 2 * i);
  const silent = chans.filter(c => { let s = 0; for (let i = 0; i < N; i++) s += c[i] * c[i]; return Math.sqrt(s / N) < 1e-4; }).length;
  return {bytes: b, rms, peak, silentChannels: silent, channels: chans.length, secs: N / RATE};
}
const put = (name, w) => {
  writeFileSync(out + "/" + name, w.bytes);
  console.log(name.padEnd(44), w.secs.toFixed(1) + " s", "rms", w.rms.toFixed(4), "peak", w.peak.toFixed(3), w.rms < 0.002 ? "SILENT" : "ok");
};
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const nes = buildNsf(), n = parseNSF(nes.nsf.buffer);
for (let i = 0; i < NES_ALBUM.songs.length; i++) {
  const r = runNSF(n, i + 1, SECS);
  put("lantern-keep-" + (i + 1) + "-" + slug(NES_ALBUM.titles[i]) + ".wav", wav(nesRender(r.apuLog, r.frames, r.frameSec, {sampleRate: RATE})));
}
const gb = buildGbs(), g = parseGBS(gb.gbs.buffer);
for (let i = 0; i < GB_ALBUM.songs.length; i++) {
  const r = runGBS(g, i + 1, SECS);
  put("pocket-tides-" + (i + 1) + "-" + slug(GB_ALBUM.titles[i]) + ".wav", wav(await gbRender(r.apuLog, r.frames, r.frameSec, {sampleRate: RATE})));
}
const snes = buildSpcAlbum();
for (const [i, f] of snes.files.entries()) {
  put("glass-meridian-" + (i + 1) + "-" + slug(f.name.replace(/^\d+ |\.spc$/g, "")) + ".wav", wav(await spcRender(runSPC(parseSPC(f.bytes.buffer), SECS), {sampleRate: RATE})));
}
