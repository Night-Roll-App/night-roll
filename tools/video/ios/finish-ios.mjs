// tools/video/ios/finish-ios.mjs <name> — tmp/video-out/<name>-ios/ (recording.mp4 from `simctl io recordVideo`,
// recording.json {recStart}, timeline-ios.json from the UI test) → the upload set in the same folder:
//   <name>.mp4  H.264 + AAC, 1080×1920, 60 fps: cut to the intro, dead waits removed (a play waiting on the console's
//               voice), the import screen sped up; title cards, captions and finger dots burned in (an .ass overlay)
//   <name>.txt  title + description + chapter steps for the upload page
//   audio.wav   the soundtrack alone (each song rendered offline, laid as the test's music() events say: one
//               continuous piece per song, jumps only at seeks the video shows) + soundtrack.json (verify-audio.mjs)
// Captions are burned in only — there is no .srt.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderChipSong, writeWav } from "../audio.mjs";
import { demoSongs } from "../fixtures.mjs";
import { META } from "./videos.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const name = process.argv[2];
if (!name) { console.error("usage: node tools/video/ios/finish-ios.mjs <name>"); process.exit(1); }
const meta = META[name];
if (!meta) { console.error("no META for " + name + " in tools/video/ios/videos.mjs"); process.exit(1); }
const dir = path.join(ROOT, "tmp", "video-out", name + "-ios");
const tl = JSON.parse(readFileSync(path.join(dir, "timeline-ios.json"), "utf8"));
const { recStart } = JSON.parse(readFileSync(path.join(dir, "recording.json"), "utf8"));
const recFile = path.join(dir, "recording.mp4");

// ---- the recording's size → the 1080×1920 frame. The status bar is cropped off the top (it shows nothing the
// viewer needs), then the rest is fitted by height and centered on the app's own background.
const W = 1080, H = 1920, FPS = 60;
const vinfo = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", recFile], { encoding: "utf8" }).stdout);
const RW = vinfo.streams[0].width, RH = vinfo.streams[0].height, recDur = +vinfo.format.duration;
const scale = tl.scale || 3; // points → recorded pixels
const CROP_TOP = Math.round((meta.cropTopPt ?? 62) * scale);
const CROP_BOT = Math.round((meta.cropBottomPt ?? 0) * scale);
const k = Math.min(W / RW, H / (RH - CROP_TOP - CROP_BOT));
const SW = Math.round(RW * k / 2) * 2, SH = Math.round((RH - CROP_TOP - CROP_BOT) * k / 2) * 2;
const OX = Math.round((W - SW) / 2), OY = Math.round((H - SH) / 2);
const P = (x, y) => [Math.round(OX + x * scale * k), Math.round(OY + (y * scale - CROP_TOP) * k)]; // screen point → output pixel

// ---- time: wall clock → recording seconds → video seconds
const ev = tl.events.map(e => ({ ...e, r: e.t - recStart }));
const markR = n => { const e = ev.find(e => e.type === "mark" && e.name === n); return e ? e.r : undefined; };
const startR = markR("start") ?? 0, endR = Math.min(markR("end") ?? recDur, recDur);
// cuts: a play that waited on the console's voice (waitFrom … the probe's first sound after it)
const runs = (tl.probe || []).map(p => ({ ...p, at: p.at / 1000 - recStart, until: p.until / 1000 - recStart }));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const songs = demoSongs();
// by its title in the song's key; a track imported without its playlist has only a number (…/lantern-keep/…03…)
const numbered = key => {
  const m = /(\d+)\D*$/.exec(String(key).split("/").pop());
  const mine = m ? songs.filter(s => slug(key).includes(slug(s.album))) : [];
  return mine[+m?.[1] - 1] || null;
};
// the key's own album first, then the longest title ("Threnody" is inside "Threnody II", another album's song)
const songOf = key => songs.filter(s => slug(key).includes(slug(s.title)))
  .sort((x, y) => (slug(key).includes(slug(y.album)) - slug(key).includes(slug(x.album))) || y.title.length - x.title.length)[0] || numbered(key) || null;
// a song's opening silence (Graveyard rests 1.9 s before its first note): measured on the offline render, and cut
// with the wait before it — dead air after a tap reads as a broken play
const leadCache = {};
async function leadOf(key) {
  const song = songOf(key);
  if (!song) return 0;
  if (leadCache[song.title] === undefined) {
    const pcm = await renderChipSong(song.kind, new Uint8Array(readFileSync(path.join(ROOT, song.file))), song.n || 1, 6);
    let i = 0; while (i < pcm.length && Math.abs(pcm[i]) < 0.02) i++;
    leadCache[song.title] = Math.max(0, i / 44100 - 0.12);
  }
  return leadCache[song.title];
}
// ---- the music program (recording seconds): pieces of one song each, continuous from `from`; `loop` [a, b) repeats.
// Built from the test's music events ONLY (Video.swift music()): the position changes where the video shows a seek and
// nowhere else. The probe's runs say when and where each change landed; any other jump in them (the player re-seeking
// itself, a stream restart, a song carrying on behind the Library) is ignored. Josh, 2026-11-30: "the music … is
// skipping around weirdly" — the old soundtrack followed every run and was cut with every picture cut.
const songRuns = runs.filter(r => songOf(r.key) && r.until - r.at >= 0.4);
const pieces = [], jumps = [];
{
  let cur = null;
  const end = (t, fade, why) => { if (cur) { cur.until = Math.max(cur.at, t); cur.fadeOut = fade; cur.endWhy = why; pieces.push(cur); cur = null; } };
  for (const e of ev.filter(e => e.type === "music").sort((x, y) => x.r - y.r)) {
    if (e.do === "start" || e.do === "loop") {
      const r = songRuns.find(r => r.at >= e.r - 0.1);
      if (!r) { console.warn("music " + e.do + " at " + e.r.toFixed(1) + ": no run after it"); continue; }
      const change = cur && cur.key !== r.key;
      end(r.at, change ? 0.3 : 0.01, e.do);
      cur = { key: r.key, at: r.at, from: r.from, fadeIn: change ? 0.3 : 0.01, why: e.do };
      if (e.do === "loop") { cur.loop = [e.a, e.b]; cur.from = e.a + Math.max(0, r.from - e.a); }
      jumps.push({ r: r.at, what: e.do, song: songOf(r.key).title, from: +cur.from.toFixed(2) });
    } else if (e.do === "seek") {
      const w = e.window ?? 1.5;
      const r = songRuns.filter(r => r.at >= e.r - 0.1 && r.at <= e.r + w).pop();
      if (!r || !cur) { console.warn("music seek at " + e.r.toFixed(1) + ": " + (cur ? "no run in its window" : "nothing playing")); continue; }
      end(r.at, 0.01, "seek");
      cur = { key: r.key, at: r.at, from: r.from, fadeIn: 0.01, why: "seek" };
      jumps.push({ r: r.at, what: "seek", song: songOf(r.key).title, from: +r.from.toFixed(2) });
    } else if (e.do === "pause") {
      const r = songRuns.find(r => r.at <= e.r + 0.3 && r.until >= e.r - 0.1);
      end(r ? Math.min(r.until + 0.05, e.r + 1) : e.r, 0.03, "pause");
    } else if (e.do === "fade") end(e.r + 0.3, 0.3, "fade");
  }
  end(endR, 0.01, "end");
}
const musicOn = (a, b) => pieces.some(p => a < p.until && b > p.at);
const cuts = [];
for (const e of ev.filter(e => e.type === "mark" && e.name === "waitFrom")) {
  const to = ev.find(x => x.type === "mark" && x.name === "waitTo" && x.r > e.r);
  if (!to) continue;
  const sound = pieces.find(p => p.at > e.r - 0.2 && p.at < to.r + 2) || runs.find(r => r.at > e.r - 0.2 && r.at < to.r + 2);
  const lead = sound && sound.from < 0.1 ? Math.min(await leadOf(sound.key), sound.until - sound.at - 0.5) : 0;
  // the player shows the new title only once it sounds: a cut ending before the first sound shows the old song's
  // title for a few frames (2026-11-30) — unless the song's silent lead covers it
  const b = sound ? sound.at + Math.max(lead - 0.15, 0.08) : to.r - 0.15;
  // from a little before the mark: the recording's clock and the test's run up to ~0.1 s apart, and a mark at the
  // touch (playTrack) otherwise lets one frame of the player's previous song through (scrub-and-loop, 2026-11-30)
  if (b - e.r > 0.6) cuts.push({ a: e.r - 0.12, b, speed: Infinity });
}
// dropped stretches (dropFrom … dropTo): a tap the app swallowed, before the test's retry — gone, finger dot and all
const drops = [];
for (const e of ev.filter(e => e.type === "mark" && e.name === "dropFrom")) {
  const to = ev.find(x => x.type === "mark" && x.name === "dropTo" && x.r > e.r);
  if (to && !musicOn(e.r, to.r)) { drops.push({ a: e.r, b: to.r }); cuts.push({ a: e.r, b: to.r, speed: Infinity }); }
}
const dropped = r => drops.some(d => r >= d.a && r < d.b);
// the import screen filling in: shown at most FAST_MAX seconds
const FAST_MAX = meta.importMaxSec ?? 5;
const ia = markR("importStart"), ib = markR("importEnd");
if (ia !== undefined && ib !== undefined && ib - ia > FAST_MAX && !musicOn(ia, ib)) cuts.push({ a: ia, b: ib, speed: (ib - ia) / FAST_MAX });
// quiet gaps: between two events, keep the deliberate holds (pause() in the test) plus a little, cut the rest — the
// time XCUITest spent finding elements and waiting for the app to idle
const SLACK = meta.gapSlack ?? 0.08;
const covered = (a, b) => cuts.some(c => a < c.b && b > c.a);
const evs = ev.filter(e => e.r >= startR && e.r <= endR).sort((x, y) => x.r - y.r);
for (let i = 0; i + 1 < evs.length; i++) {
  const a = evs[i].r, b = evs[i + 1].r;
  const held = evs[i].type === "hold" ? evs[i].s : 0; // a hold runs from its own event to the next one
  const keepTo = a + held + SLACK;
  // a drag is logged when its call returns: the gesture itself is the call's last hold + move + hold
  const nx = evs[i + 1], tail = nx.type === "drag" ? 2 * nx.hold + nx.seconds + 0.15 : 0.05;
  if (b - tail - keepTo > 0.25 && !covered(keepTo, b - tail) && !musicOn(keepTo, b - tail)) cuts.push({ a: keepTo, b: b - tail, speed: Infinity });
}
cuts.sort((x, y) => x.a - y.a);
// segments kept, in order: [a, b) at speed
const segs = [];
let at = startR;
for (const c of cuts) { if (c.a > at) segs.push({ a: at, b: c.a, speed: 1 }); if (c.speed !== Infinity) segs.push({ a: c.a, b: c.b, speed: c.speed }); at = Math.max(at, c.b); }
if (endR > at) segs.push({ a: at, b: endR, speed: 1 });
let off = 0;
for (const s of segs) { s.off = off; off += (s.b - s.a) / s.speed; }
const total = off;
const T = r => { // recording second → video second (inside a cut: the cut's point)
  for (const s of segs) { if (r < s.a) return s.off; if (r < s.b) return s.off + (r - s.a) / s.speed; }
  return total;
};
const inFast = (a, b) => segs.some(s => s.speed !== 1 && b > s.a && a < s.b);
console.log("cut: " + segs.map(s => s.a.toFixed(1) + "–" + s.b.toFixed(1) + (s.speed !== 1 ? " ×" + s.speed.toFixed(1) : "")).join(", ") + " → " + total.toFixed(1) + " s");

// ---- soundtrack: each piece of the program is ONE continuous slice of its song's offline render (a loop wraps
// exactly at its end). Cuts never fall inside a piece (they skip music, above); a piece that starts inside a play's
// wait cut starts where the cut ends, from the song's start (its silent lead skipped)
const RATE = 44100, pcm = new Float32Array(Math.ceil(total * RATE));
const rendered = {}, laid = [];
for (const p of pieces) {
  let at = p.at, from = p.from;
  const c = cuts.find(c => c.speed === Infinity && at >= c.a && at < c.b);
  if (c) { from += Math.max(0, c.b - at - 0.08); at = c.b; }
  const inside = cuts.filter(c => c.a > at + 0.01 && c.a < p.until - 0.01);
  if (inside.length) console.warn("music: a cut inside " + songOf(p.key).title + " at " + inside.map(c => c.a.toFixed(1)).join(", "));
  const o = T(at), len = T(p.until) - o;
  if (len <= 0.05) continue;
  const song = songOf(p.key), need = Math.ceil((p.loop ? p.loop[1] : from + len) + 1);
  if (!rendered[song.title] || rendered[song.title].secs < need)
    rendered[song.title] = { secs: need, pcm: await renderChipSong(song.kind, new Uint8Array(readFileSync(path.join(ROOT, song.file))), song.n || 1, need) };
  const src = rendered[song.title].pcm, i0 = Math.round(o * RATE), n = Math.min(pcm.length - i0, Math.round(len * RATE));
  const fi = Math.max(1, p.fadeIn * RATE), fo = Math.max(1, p.fadeOut * RATE);
  for (let i = 0; i < n; i++) {
    let pos = from + i / RATE;
    if (p.loop && pos >= p.loop[1]) pos = p.loop[0] + ((pos - p.loop[0]) % (p.loop[1] - p.loop[0]));
    const j = Math.round(pos * RATE);
    if (j >= 0 && j < src.length) pcm[i0 + i] += src[j] * Math.min(1, i / fi, (n - i) / fo);
  }
  laid.push({ key: p.key, song: song.title, file: song.file, kind: song.kind, n: song.n || 1, at: +o.toFixed(3), from: +from.toFixed(3), until: +(o + len).toFixed(3), loop: p.loop, fadeIn: p.fadeIn, fadeOut: p.fadeOut, why: p.why, endWhy: p.endWhy });
}
writeFileSync(path.join(dir, "soundtrack.json"), JSON.stringify({ pieces: laid, jumps: jumps.map(j => ({ ...j, at: +T(j.r).toFixed(2) })) }, null, 1));
const fadeOut = Math.round(1.8 * RATE);
for (let i = Math.max(0, pcm.length - fadeOut); i < pcm.length; i++) pcm[i] *= (pcm.length - i) / fadeOut;
writeWav(path.join(dir, "audio.wav"), pcm);

// ---- the overlay (.ass, drawn by libass at 1080×1920)
const ass = [];
const ts = s => { s = Math.max(0, s); const cs = Math.round(s * 100); return Math.floor(cs / 360000) + ":" + String(Math.floor(cs / 6000) % 60).padStart(2, "0") + ":" + String(Math.floor(cs / 100) % 60).padStart(2, "0") + "." + String(cs % 100).padStart(2, "0"); };
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, "\\N");
const line = (layer, a, b, style, text) => { if (b > a) ass.push("Dialogue: " + layer + "," + ts(a) + "," + ts(b) + "," + style + ",,0,0,0,," + text); };
// a circle drawn in 0…2r: libass aligns a drawing by the box from its origin, so a circle drawn around (0,0) sat
// r px up and left of its \pos — every finger dot was off by its radius (Josh, v2: "between Import files and Settings")
const circle = r => {
  const c = 0.5523 * r, p = (x, y) => (x + r).toFixed(1) + " " + (y + r).toFixed(1);
  return "m " + p(0, -r) + " b " + p(c, -r) + " " + p(r, -c) + " " + p(r, 0) + " b " + p(r, c) + " " + p(c, r) + " " + p(0, r) +
    " b " + p(-c, r) + " " + p(-r, c) + " " + p(-r, 0) + " b " + p(-r, -c) + " " + p(-c, -r) + " " + p(0, -r);
};
const tapLog = []; // every tap's video second and output pixel, for verify-taps.mjs
const rect = (w, h) => "m 0 0 l " + w + " 0 " + w + " " + h + " 0 " + h;
const DOT = 46;
// a dot: from its "dot" event to the next "lift"; a tap ripples; a drag moves it
const order = ev.slice().sort((x, y) => x.t - y.t);
for (let i = 0; i < order.length; i++) {
  const e = order[i];
  if (e.type !== "dot" || dropped(e.r) || e.r < startR) continue; // a tap before the video's start (off camera) has no dot
  const lift = order.slice(i + 1).find(x => x.type === "lift") || { r: endR };
  const drag = order.slice(i + 1).find(x => x.type === "drag" && x.r <= lift.r);
  const [x, y] = P(e.x, e.y);
  const a = T(e.r), b = T(lift.r) + 0.15;
  const fill = "{\\an5\\bord3\\shad0\\1c&HFFFFFF&\\1a&H70&\\3c&HFFFFFF&\\3a&H10&\\fad(120,150)";
  // a dark ring just outside the white one: the dot stays visible on a white file icon (track-names, take 6)
  const ring = "{\\an5\\bord3\\shad0\\1a&HFF&\\3c&H202020&\\3a&H50&\\fad(120,150)";
  if (drag) {
    const [x1, y1] = P(drag.x1, drag.y1);
    const m0 = Math.round((T(drag.r) - drag.hold - drag.seconds - a) * 1000), m1 = Math.round((T(drag.r) - drag.hold - a) * 1000);
    const mv = "\\move(" + x + "," + y + "," + x1 + "," + y1 + "," + Math.max(0, m0) + "," + Math.max(1, m1) + ")\\p1}";
    line(2, a, b, "Dot", ring + mv + circle(DOT + 5) + "{\\p0}");
    line(3, a, b, "Dot", fill + mv + circle(DOT) + "{\\p0}");
  } else {
    const ps = "\\pos(" + x + "," + y + ")\\p1}";
    line(2, a, b, "Dot", ring + ps + circle(DOT + 5) + "{\\p0}");
    line(3, a, b, "Dot", fill + ps + circle(DOT) + "{\\p0}");
  }
  const tap = order.slice(i + 1).find(x => x.type === "tap" && x.r <= lift.r);
  // the finger touches when the dot's own hold ends; the wait XCUITest's tap call spends after that is cut, so the
  // logged tap (when the call returned) already shows the next screen — ripple and check frame go by the touch
  const h = order[i + 1] && order[i + 1].type === "hold" ? order[i + 1] : null;
  const touch = tap ? T(Math.min(h ? h.r + h.s : tap.r, tap.r)) : a;
  if (tap) tapLog.push({ at: +Math.max(a + 0.15, touch - 0.3).toFixed(3), // the dot is down, the tap not yet landed: the screen still shows its target
    x, y, pt: [e.x, e.y], box: e.frame ? [...P(e.frame[0], e.frame[1]), ...P(e.frame[0] + e.frame[2], e.frame[1] + e.frame[3])] : null });
  if (drag) tapLog.push({ at: +(T(drag.r) - drag.hold - 0.05).toFixed(3), x: P(drag.x1, drag.y1)[0], y: P(drag.x1, drag.y1)[1], pt: [drag.x1, drag.y1], drag: true });
  if (tap) { const t0 = touch - 0.08; line(4, t0, t0 + 0.6, "Dot", "{\\an5\\bord5\\shad0\\1a&HFF&\\3c&HFFFFFF&\\pos(" + x + "," + y + ")\\t(0,600,\\fscx250\\fscy250\\3a&HFF&)\\p1}" + circle(DOT) + "{\\p0}"); }
}
// captions: one at a time, in the band the video names (meta.captionY: the caption's center, as a share of the height)
const capEvents = order.filter(e => ["caption", "captionOff", "card", "panel", "mark"].includes(e.type));
for (let i = 0; i < capEvents.length; i++) {
  const e = capEvents[i];
  if (e.type !== "caption") continue;
  const next = capEvents.slice(i + 1).find(x => x.type === "caption" || x.type === "captionOff" || x.type === "card" || x.type === "panel" || (x.type === "mark" && x.name === "end"));
  const a = T(e.r), b = T(next ? next.r : endR);
  const yc = Math.round(H * (e.y ?? meta.captionY ?? 0.7));
  line(5, a, b, "Cap", "{\\an5\\pos(540," + yc + ")\\fad(200,200)}" + esc(e.text) + (e.sub ? "\\N{\\fs40\\b0\\alpha&H28&}" + esc(e.sub) : ""));
}
// title cards: an opaque panel over everything, faded
for (const e of order.filter(e => e.type === "card")) {
  const a = T(e.r), b = Math.min(T(e.r + e.seconds) + (e.keep ? 0 : 0.5), total);
  const fade = "\\fad(" + (a < 0.05 ? 0 : 300) + "," + (b >= total - 0.05 ? 0 : 500) + ")";
  line(6, a, b, "Card", "{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H291212&" + fade + "\\p1}" + rect(W, H) + "{\\p0}");
  line(7, a, b, "Card", "{\\an5\\pos(540,760)\\fs40\\fsp9\\1c&H6AC2E2&\\b1" + fade + "}" + esc(e.kicker.toUpperCase()));
  line(7, a, b, "Card", "{\\an5\\pos(540,900)\\fs96\\b1" + fade + "}" + esc(e.title));
  line(7, a, b, "Card", "{\\an5\\pos(540,1060)\\fs50\\b0\\alpha&H30&" + fade + "}" + esc(e.sub));
}
// explainer panels: the card's opaque ground, a title, rows fading in one after another (head · files · note)
for (const e of order.filter(e => e.type === "panel")) {
  const a = T(e.r), b = Math.min(T(e.r + e.seconds) + 0.4, total);
  const out = "\\fad(" + (a < 0.05 ? 0 : 300) + ",400)";
  line(6, a, b, "Card", "{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H291212&" + out + "\\p1}" + rect(W, H) + "{\\p0}");
  line(7, a, b, "Card", "{\\an5\\pos(540,230)\\fs40\\fsp9\\1c&H6AC2E2&\\b1" + out + "}" + esc(e.kicker.toUpperCase()));
  line(7, a, b, "Card", "{\\an5\\pos(540,380)\\fs56\\b1" + out + "}" + esc(e.title));
  e.rows.forEach((row, i) => {
    const ra = a + i * e.every, y = 600 + i * 300, f = "\\fad(250,400)";
    if (row.length === 1) { line(7, ra, b, "Card", "{\\an5\\pos(540," + (y + 60) + ")\\fs50\\b1\\1c&H6AC2E2&" + f + "}" + esc(row[0])); return; }
    line(7, ra, b, "Card", "{\\an8\\pos(540," + y + ")\\fs58\\b1" + f + "}" + esc(row[0]));
    line(7, ra, b, "Card", "{\\an8\\pos(540," + (y + 78) + ")\\fs44\\b0\\fnMenlo\\1c&HB8E0F0&" + f + "}" + esc(row[1]));
    line(7, ra, b, "Card", "{\\an8\\pos(540," + (y + 190) + ")\\fs38\\b0\\alpha&H40&" + f + "}" + esc(row[2]));
  });
}
writeFileSync(path.join(dir, "taps.json"), JSON.stringify(tapLog));
const FONT = meta.font || "Helvetica Neue";
writeFileSync(path.join(dir, "overlay.ass"), [
  "[Script Info]", "ScriptType: v4.00+", "PlayResX: " + W, "PlayResY: " + H, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  // Cap: BorderStyle 4 (libass) = one box behind the whole caption; Outline is its padding
  "Style: Cap," + FONT + ",54,&H00FFFFFF,&H00FFFFFF,&H1A200E0C,&H1A200E0C,1,0,0,0,100,100,0,0,4,26,0,5,60,60,0,1",
  "Style: Dot," + FONT + ",20,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,&H00000000,0,0,0,0,100,100,0,0,1,3,0,5,0,0,0,1",
  "Style: Card," + FONT + ",60,&H00FFF1F4,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,60,60,0,1",
  "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", ...ass, ""].join("\n"));

// ---- the mp4: constant 60 fps first (the recording only has frames where the screen changed), then the kept
// segments remapped onto the video's clock, cropped/fitted, the overlay on top
const keep = segs.map(s => "gte(t," /* select's clock is t; setpts's is T */ + s.a.toFixed(3) + ")*lt(t," + s.b.toFixed(3) + ")").join("+");
const remap = segs.map(s => "gte(T," + s.a.toFixed(3) + ")*lt(T," + s.b.toFixed(3) + ")*(" + s.off.toFixed(4) + "+(T-" + s.a.toFixed(3) + ")/" + s.speed.toFixed(4) + ")").join("+");
const bg = meta.background || "0x0b0b18";
const vf = "fps=" + FPS + ",select='" + keep + "',setpts='(" + remap + ")/TB',fps=" + FPS +
  ",crop=" + RW + ":" + (RH - CROP_TOP - CROP_BOT) + ":0:" + CROP_TOP + ",scale=" + SW + ":" + SH + ":flags=lanczos" +
  ",pad=" + W + ":" + H + ":" + OX + ":" + OY + ":color=" + bg + ",ass=overlay.ass,format=yuv420p";
const mp4 = path.join(dir, name + ".mp4");
const ff = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", "recording.mp4", "-i", "audio.wav", "-filter_complex", "[0:v]" + vf + "[v]",
  "-map", "[v]", "-map", "1:a:0", "-t", total.toFixed(3), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-r", String(FPS),
  "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-movflags", "+faststart", name + ".mp4"], { cwd: dir, stdio: "inherit" });
if (ff.status !== 0) { console.error("ffmpeg failed"); process.exit(1); }
const probe = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height,r_frame_rate", "-of", "json", mp4], { encoding: "utf8" }).stdout || "{}");

// ---- the upload page's words
const caps = order.filter(e => e.type === "caption" || e.type === "panel").map(e => ({ at: T(e.r), text: e.type === "panel" ? e.kicker : e.text }));
const chapters = caps.map(c => { const s = Math.floor(c.at); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " " + c.text; });
writeFileSync(path.join(dir, name + ".txt"), "TITLE\n" + meta.title + "\n\nDESCRIPTION\n" + meta.description + "\n\nSTEPS\n" + chapters.join("\n") + "\n");
console.log(JSON.stringify({ mp4, seconds: +(+probe.format.duration).toFixed(2), streams: probe.streams, soundtrack: laid.map(s => ({ song: songOf(s.key).title, at: +s.at.toFixed(2), from: +s.from.toFixed(2), until: +s.until.toFixed(2) })) }, null, 1));
