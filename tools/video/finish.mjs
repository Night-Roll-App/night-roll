// tools/video/finish.mjs <name> — turns one recorded spec's tmp/video-out/<name>/ (frames/*.jpg + timeline.json)
// into the upload set, in tmp/video-out/<name>/:
//   <name>.mp4  H.264 + AAC, 30 fps, cut to start at the intro card; captions are already burned in (the page overlay)
//   <name>.srt  the same captions as a subtitle file
//   <name>.txt  title + description for the upload page
//   audio.wav   the soundtrack alone (the song rendered offline, laid where the probe saw it play)
// Needs ffmpeg + ffprobe on PATH (the workflow installs them).
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { OUT_ROOT, ROOT } from "./helpers.mjs";
import { renderChipSong, layTrack, writeWav } from "./audio.mjs";

const name = process.argv[2];
if (!name) { console.error("usage: node tools/video/finish.mjs <name>"); process.exit(1); }
const dir = path.join(OUT_ROOT, name);
const tl = JSON.parse(readFileSync(path.join(dir, "timeline.json"), "utf8"));
const start = tl.marks.start || 0;
// Recorded seconds → video seconds: cut before the intro, and a long import (importStart…importEnd) is sped up
// to at most FAST_MAX seconds — nothing plays there, only the import screen filling in.
const FAST_MAX = 9;
const fa = tl.marks.importStart, fb = tl.marks.importEnd;
const fast = fa !== undefined && fb !== undefined && fb - fa > FAST_MAX ? { a: fa, b: fb, k: (fb - fa) / FAST_MAX } : null;
const T = r => !fast || r <= fast.a ? r - start : r >= fast.b ? r - start - (fast.b - fast.a - FAST_MAX) : fast.a - start + (r - fast.a) / fast.k;
const total = T(tl.marks.end);
if (fast) console.log("import screen: " + (fb - fa).toFixed(1) + " s shown in " + FAST_MAX + " s (" + fast.k.toFixed(1) + "×)");
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---- soundtrack: the probe's samples → runs of steady playback → segments of one song
const songOf = key => (tl.meta.songs || []).find(s => slug(key).includes(slug(s.title))) || null;
const runs = [];
let cur = null, prev = null;
for (const [ms, key, on, sec] of tl.probe) {
  const t = ms / 1000; // recorded time; mapped below
  const steady = cur && prev && on && key === prev[1] && Math.abs((sec - prev[3]) - (t - prev.t)) < 0.25;
  if (!steady) { if (cur) runs.push(cur); cur = on && songOf(key) ? { key, at: t, from: sec, until: t } : null; }
  if (cur) cur.until = t + 0.05;
  prev = [ms, key, on, sec]; prev.t = t;
}
if (cur) runs.push(cur);
const inFast = r => fast && r.until > fast.a && r.at < fast.b; // sped-up picture: its sound would not match, so none
const segs = runs.filter(r => !inFast(r)).map(r => ({ ...r, at: T(r.at), until: T(r.until) })).filter(r => r.until - r.at > 0.2 && r.until > 0);
const pcm = new Float32Array(Math.ceil(total * 44100));
const rendered = {};
for (const s of segs) {
  const song = songOf(s.key);
  const need = Math.ceil(s.from + (s.until - s.at) + 1);
  const id = song.title;
  if (!rendered[id] || rendered[id].secs < need) rendered[id] = { secs: need, pcm: await renderChipSong(song.kind || "nsf", new Uint8Array(readFileSync(path.join(ROOT, song.file || song.nsf))), song.n || 1, need) };
  const laid = layTrack(rendered[id].pcm, [{ at: s.at, from: s.from, until: Math.min(s.until, total) }], total);
  for (let i = 0; i < pcm.length; i++) pcm[i] += laid[i];
}
const fadeOut = Math.round(1.8 * 44100); // under the outro card
for (let i = Math.max(0, pcm.length - fadeOut); i < pcm.length; i++) pcm[i] *= (pcm.length - i) / fadeOut;
writeWav(path.join(dir, "audio.wav"), pcm);

// ---- captions
const stamp = s => { s = Math.max(0, s); const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0") + "," + String(ms % 1000).padStart(3, "0"); };
const caps = tl.captions.map(c => ({ ...c, start: T(c.start), end: T(c.end ?? tl.marks.end) })).filter(c => c.end > 0);
writeFileSync(path.join(dir, name + ".srt"), caps.map((c, i) => (i + 1) + "\n" + stamp(c.start) + " --> " + stamp(c.end) + "\n" + c.text + "\n").join("\n"));

// ---- the mp4
// the recorded frames (each shown until the next arrives) → a concat list, cut at the start mark
const shots = tl.frames.map(([file, ms]) => ({ file, t: T(ms / 1000) }));
let first = 0;
for (let i = 0; i < shots.length; i++) if (shots[i].t <= 0) first = i;
const kept = shots.slice(first);
if (!kept.length) { console.error("no frames recorded"); process.exit(1); }
kept[0].t = 0;
const lines = [];
kept.forEach((s, i) => {
  const next = i + 1 < kept.length ? kept[i + 1].t : total;
  lines.push("file 'frames/" + s.file + "'", "duration " + Math.max(0.001, Math.min(next, total) - s.t).toFixed(4));
});
lines.push("file 'frames/" + kept[kept.length - 1].file + "'"); // the concat demuxer drops the last entry's duration without this
writeFileSync(path.join(dir, "frames.txt"), lines.join("\n") + "\n");
const mp4 = path.join(dir, name + ".mp4");
const ff = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "frames.txt"), "-i", path.join(dir, "audio.wav"),
  "-t", total.toFixed(3), "-map", "0:v:0", "-map", "1:a:0", "-vf", "fps=30,scale=1080:1920:flags=lanczos,format=yuv420p",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-movflags", "+faststart", mp4], { stdio: "inherit" });
if (ff.status !== 0) { console.error("ffmpeg failed"); process.exit(1); }
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height", "-of", "json", mp4], { encoding: "utf8" });
const info = JSON.parse(probe.stdout || "{}");

// ---- the upload page's words
const chapters = caps.filter(c => c.end - c.start > 1.5).map(c => { const s = Math.floor(c.start); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " " + c.text.split("\n")[0]; });
writeFileSync(path.join(dir, name + ".txt"), "TITLE\n" + tl.meta.title + "\n\nDESCRIPTION\n" + tl.meta.description + "\n\nSTEPS\n" + chapters.join("\n") + "\n");
console.log(JSON.stringify({ mp4, seconds: +(+info.format.duration).toFixed(2), streams: info.streams, soundtrack: segs.map(s => ({ song: songOf(s.key).title, at: +s.at.toFixed(2), from: +s.from.toFixed(2), until: +s.until.toFixed(2) })) }, null, 1));
