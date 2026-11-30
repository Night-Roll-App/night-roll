// tools/video/ios/verify-audio.mjs <name> — the soundtrack check (an ear proxy): the finished mp4's audio against a
// fresh offline render of each song. For every piece in soundtrack.json (finish-ios.mjs), 0.4 s windows every 0.2 s
// are cross-correlated with the reference at the piece's own song position: one lag for the whole piece and a high
// correlation in every window = continuous (a skip, a repeat or a splice moves the lag or drops the correlation).
// Between pieces the audio must be silent: the music never jumps behind another screen.
// Prints one line per piece + the silent stretches, writes verify-audio.json; exits 1 on a failure.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderChipSong } from "../audio.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const name = process.argv[2];
if (!name) { console.error("usage: node tools/video/ios/verify-audio.mjs <name>"); process.exit(1); }
const dir = path.join(ROOT, "tmp", "video-out", name + "-ios");
const { pieces, jumps } = JSON.parse(readFileSync(path.join(dir, "soundtrack.json"), "utf8"));
const RATE = 44100;
const dec = spawnSync("ffmpeg", ["-v", "error", "-i", path.join(dir, name + ".mp4"), "-ac", "1", "-ar", String(RATE), "-f", "f32le", "pipe:1"], { maxBuffer: 1 << 30 });
if (dec.status !== 0) { console.error(String(dec.stderr)); process.exit(1); }
const buf = dec.stdout, vid = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const total = vid.length / RATE;

const WIN = Math.round(0.4 * RATE), STEP = Math.round(0.2 * RATE);
const corrAt = (ref, r0, v0) => { // normalized correlation of ref[r0…] with vid[v0…] over WIN samples
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < WIN; i++) { const x = ref[r0 + i] || 0, y = vid[v0 + i] || 0; xy += x * y; xx += x * x; yy += y * y; }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
};
const renders = {};
const report = [];
let ok = true;
for (const p of pieces) {
  const need = Math.ceil((p.loop ? p.loop[1] : p.from + (p.until - p.at)) + 1);
  if (!renders[p.song] || renders[p.song].secs < need)
    renders[p.song] = { secs: need, pcm: await renderChipSong(p.kind, new Uint8Array(readFileSync(path.join(ROOT, p.file))), p.n, need) };
  const src = renders[p.song].pcm;
  // the reference as the piece should sound: the song from `from`, wrapped at the loop's end (no fades)
  const n = Math.round((p.until - p.at) * RATE);
  const ref = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let pos = p.from + i / RATE;
    if (p.loop && pos >= p.loop[1]) pos = p.loop[0] + ((pos - p.loop[0]) % (p.loop[1] - p.loop[0]));
    ref[i] = src[Math.round(pos * RATE)] || 0;
  }
  const i0 = Math.round(p.at * RATE);
  const lo = Math.round((Math.max(p.fadeIn, 0.02) + 0.05) * RATE), hi = n - Math.round((Math.max(p.fadeOut, 0.02) + 0.05) * RATE) - WIN;
  const loud = r0 => { let e = 0; for (let i = 0; i < WIN; i += 4) e += ref[r0 + i] * ref[r0 + i]; return Math.sqrt(e / (WIN / 4)) > 0.01; };
  // the piece's lag (the encoder's delay): searched once, ±60 ms, on its first loud window
  let lag = null, best = -2;
  const first = (() => { for (let r0 = lo; r0 <= hi; r0 += STEP) if (loud(r0)) return r0; return -1; })();
  if (first >= 0) for (let L = -Math.round(0.06 * RATE); L <= Math.round(0.06 * RATE); L++) { const c = corrAt(ref, first, i0 + first + L); if (c > best) { best = c; lag = L; } }
  // every window: best lag within ±3 ms of the piece's lag
  const wins = [];
  if (lag !== null) for (let r0 = lo; r0 <= hi; r0 += STEP) {
    if (!loud(r0)) continue;
    let bc = -2, bl = 0;
    for (let d = -132; d <= 132; d += 2) { const c = corrAt(ref, r0, i0 + r0 + lag + d); if (c > bc) { bc = c; bl = d; } }
    wins.push({ t: +(p.at + r0 / RATE).toFixed(2), corr: +bc.toFixed(3), driftMs: +(bl / RATE * 1000).toFixed(2) });
  }
  const minCorr = wins.length ? Math.min(...wins.map(w => w.corr)) : null;
  const maxDrift = wins.length ? Math.max(...wins.map(w => Math.abs(w.driftMs))) : null;
  const pass = wins.length > 0 && minCorr >= 0.9 && maxDrift <= 1;
  if (!pass) ok = false;
  report.push({ song: p.song, at: p.at, until: p.until, from: p.from, loop: p.loop, why: p.why, windows: wins.length, minCorr, maxDriftMs: maxDrift, lagMs: lag === null ? null : +(lag / RATE * 1000).toFixed(1), pass, bad: wins.filter(w => w.corr < 0.9 || Math.abs(w.driftMs) > 1) });
  console.log((pass ? "ok   " : "FAIL ") + p.song + " " + p.at.toFixed(2) + "–" + p.until.toFixed(2) + " s" + (p.loop ? " loop " + p.loop.map(x => x.toFixed(2)).join("–") : "") +
    " (" + p.why + "→" + p.endWhy + "): " + wins.length + " windows, min corr " + minCorr + ", max drift " + maxDrift + " ms");
}
// silence between pieces (0.15 s margins for the fades and the encoder's delay)
const covered = t => pieces.some(p => t >= p.at - 0.15 && t <= p.until + 0.15);
const quiet = [];
let cur = null;
for (let s = 0; s + 0.2 <= total; s += 0.1) {
  const c = !covered(s) && !covered(s + 0.2);
  if (c) { let e = 0; const a = Math.round(s * RATE); for (let i = 0; i < 0.2 * RATE; i++) e += vid[a + i] * vid[a + i]; const rms = Math.sqrt(e / (0.2 * RATE)); if (!cur) cur = { from: s, to: s, maxRms: 0 }; cur.to = s + 0.2; cur.maxRms = Math.max(cur.maxRms, rms); }
  else if (cur) { quiet.push(cur); cur = null; }
}
if (cur) quiet.push(cur);
for (const q of quiet) {
  const pass = q.maxRms < 0.002;
  if (!pass) ok = false;
  console.log((pass ? "ok   " : "FAIL ") + "silent " + q.from.toFixed(1) + "–" + q.to.toFixed(1) + " s: max rms " + q.maxRms.toFixed(4));
}
console.log("jumps (the only position changes): " + jumps.map(j => j.at + " s " + j.what + " " + j.song + " @" + j.from).join("; "));
writeFileSync(path.join(dir, "verify-audio.json"), JSON.stringify({ ok, pieces: report, quiet, jumps }, null, 1));
console.log(ok ? "soundtrack: continuous" : "soundtrack: FAILED");
process.exit(ok ? 0 : 1);
