import { S } from "../state.js";
import { effTs, ownBeatGrid, pickupTicks } from "../model/grid.js";
import { seamSpanNow } from "./seam.js";
import { playSec } from "./transport.js";
import { secToTick } from "../midi/parse.js";
import { tickToSec } from "../midi/parse.js";
import { audioSessionType } from "../platform/native.js";
import { ensureAudio } from "./engine.js";
import { resumeAudio } from "./engine.js";

// ---------------------------------------------------------------- metronome (⏱)
// Standalone and feature-rich: any meter, per-beat accent editing (tap a cell:
// accent → normal → silent), subdivisions, tap tempo. Plays through its own
// gain straight to the destination, so it survives song stop()'s master fade
// and can click OVER a playing song — a poor man's meter audition.
export const met = metLoad();
function metLoad() {
  const m = Object.assign({bpm: 120, num: 4, den: 4, sub: 1, accents: [2, 1, 1, 1], on: false,
                           follow: "follow", nudge: 0, countIn: false}, // follow the song by default (Josh, 2026-09-29: a free 120 clicked out of time with the song)
                          JSON.parse(localStorage.getItem("ff1roll-met") || "{}"));
  // the default was once "song", which no #metfollow option carries: the mode box read blank and
  // the follow lock never applied. Anything that is not free or trial is follow (the native app reads it so too)
  if (m.follow !== "free" && m.follow !== "trial") m.follow = "follow";
  return m;
}
// a device pref: a full store (QuotaExceededError) keeps it for this session only, never fails the song that set it
export const metSave = () => { try { localStorage.setItem("ff1roll-met",
  JSON.stringify({bpm: met.bpm, num: met.num, den: met.den, sub: met.sub, accents: met.accents,
                  follow: met.follow, nudge: met.nudge, countIn: met.countIn})); } catch (err) { /* full: this session only */ } };
export function metDefaultAccents() { // beat 1 accented; compound meters accent each group of 3
  return Array.from({length: met.num}, (_, i) =>
    i === 0 ? 2 : (met.den >= 8 && met.num % 3 === 0 && i % 3 === 0) ? 2 : 1);
}
export function metBuildCells() {
  const row = document.getElementById("metbeats");
  row.innerHTML = "";
  met.accents.forEach((lv, i) => {
    const b = document.createElement("button");
    b.className = "metbeat l" + lv;
    b.textContent = String(i + 1);
    b.addEventListener("click", () => {
      met.accents[i] = (met.accents[i] + 2) % 3; // 2 → 1 → 0 → 2
      metSave();
      metBuildCells();
    });
    row.appendChild(b);
  });
}
export function metClick(when, level) { // natural wood click: bandpassed noise tick.
  // v1 squares were squeaky; v2's pitch glide read as sci-fi (Josh) — the
  // fix is NO pitch movement at all, just a short filtered transient whose
  // ring dies on its own, like a physical metronome.
  const dur = 0.03;
  const buf = S.audio.createBuffer(1, Math.ceil(S.audio.sampleRate * dur), S.audio.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2);
  const src = S.audio.createBufferSource();
  src.buffer = buf;
  const bp = S.audio.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = level === 2 ? 1500 : level === 1 ? 1000 : 2000;
  bp.Q.value = 8;
  const g = S.audio.createGain();
  g.gain.value = (level === 2 ? 2.8 : level === 1 ? 1.8 : 0.8); // narrowband eats energy
  src.connect(bp);
  bp.connect(g);
  g.connect(S.metGain);
  src.start(when);
  return src;
}
// Follow/trial modes (Josh, 2026-08-15): clicks derive from the SONG's own
// tick grid through tickToSec — phase-true by construction, tempo map and
// speed slider included, loop wraps handled by chasing the next beat inside
// the loop segment. Follow clicks the declared meter; trial clicks a meter
// of Josh's choosing over the real music (the honest meter audition:
// accents supplied, verdict his), with "shift accents" cycling the pattern's
// starting beat — a candidate meter can be right but offset.
// The beats the click sounds on are the ruler's (#4186, the native app's ClickGrid):
// game music whose own beat was found clicks on that one (its ticks are time, so the
// file's quarter runs away from the lines), every other song on the file's beat with
// bar 1 at the pickup's end. ts = the count the ruler shows, quarter/origin in ticks.
export function metGrid() {
  const g = ownBeatGrid();
  return g ? {ts: g.ts, quarter: g.beat * g.ts[1] / 4, origin: g.origin} : {ts: effTs(), quarter: S.song.ppq, origin: pickupTicks()};
}
export function metFollowBeatTicks(g = metGrid()) {
  return g.quarter * 4 / (met.follow === "trial" ? met.den : g.ts[1]);
}
export function metFollowNum() { return met.follow === "trial" || !S.song ? met.num : metGrid().ts[0]; }
const MET_LATE = 0.015; // a line this many seconds back still sounds, at once: Play from exactly on a beat begins with its click (#4190)
// Clicks are asked for this far ahead, so a page that is busy (or hidden: its timers come once a second) loses none (#4197, the native
// app's ClickFeed). Every pump works the beats out again: one that moved or sounds otherwise now is taken back and asked for anew.
const MET_AHEAD = 1.2, MET_NEAR = 0.03, MET_SAME = 0.005, MET_MOST = 24; // nearer than MET_NEAR a click counts as sounded
function metBack(list) {
  for (const c of list) {
    clearTimeout(c.cell);
    if (c.src) try { c.src.stop(); } catch (err) { /* it has ended */ }
  }
}
// Play, a jump, Stop or another mode: what waits belongs to the place before, and a beat right here sounds
function metPlace(at) {
  if (S.metPlay === at) return;
  S.metPlay = at;
  metBack(S.metAsked.filter(c => c.when > S.audio.currentTime));
  S.metAsked = [];
  S.metNext = S.audio.currentTime + 0.05; S.metIdx = 0; S.metGap = 0;
}
// beats: [{k, delta: seconds from now, apart: half the way to its next turn, lv: 2 1 0 or null (silent), cell: the panel's cell or null}]
function metFeed(beats) {
  const now = S.audio.currentTime, heard = S.metAsked.filter(c => c.when <= now + MET_NEAR);
  let waiting = S.metAsked.filter(c => c.when > now + MET_NEAR), last = -1;
  const next = [];
  for (const b of beats) {
    const when = now + Math.max(0.005, b.delta);
    if (last >= 0 && when - last < MET_NEAR) continue;
    if (heard.some(c => Math.abs(when - c.when) < (c.k === b.k ? Math.max(MET_NEAR, b.apart) : MET_NEAR))) continue; // it has sounded
    const same = waiting.find(c => c.k === b.k && c.lv === b.lv && Math.abs(c.when - when) <= MET_SAME);
    if (same) { waiting = waiting.filter(c => c !== same); next.push(same); last = same.when; continue; }
    if (b.delta > MET_AHEAD) continue;
    const c = {k: b.k, lv: b.lv, when, src: b.lv === null ? null : metClick(when, b.lv), cell: 0};
    if (b.cell !== null) c.cell = setTimeout(() => {
      if (!met.on) return;
      document.querySelectorAll("#metbeats .metbeat").forEach((el, j) => el.classList.toggle("now", j === b.cell));
    }, (when - now) * 1000);
    next.push(c); last = when;
  }
  metBack(waiting);
  S.metAsked = heard.slice(-4).concat(next).sort((x, y) => x.when - y.when);
}
const metLevel = i => { const lv = met.accents[i] !== undefined ? met.accents[i] : 1; return lv > 0 ? lv : null; };
export function metPumpFollow() {
  metMirrorSong(); // the ruler may count otherwise now (the mode, a custom grid): the cells show its bars
  metPlace(S.playing ? S.playT0 : null);
  const grid = metGrid(), tb = metFollowBeatTicks(grid), num = met.follow === "trial" ? met.num : grid.ts[0];
  // song stopped: click its own tempo + meter from the cursor, so ⏱ Start is
  // never silent (Josh, 2026-10-03: "I hit start and … I don't hear anything")
  if (!S.playing) {
    const t0 = S.playCursor || 0;
    metPumpSteady(Math.max(0.05, tickToSec(S.song, t0 + tb) - tickToSec(S.song, t0)), num, 1);
    return;
  }
  const now = playSec(), lead = Math.max(0, S.playT0 - S.audio.currentTime); // the song starts a moment after Play, or after the count-in
  const T = grid.origin; // the beat grid's phase and the downbeat accent follow bar 1 (#1192)
  const line = sec => Math.ceil((secToTick(S.song, sec) - T) / tb - 1e-6); // the first beat at or after song second sec
  const at = k => tickToSec(S.song, T + k * tb);
  const round = S.loopSeg ? S.loopSeg.spans || [S.loopSeg] : [];
  let cur = S.loopSeg && seamSpanNow(S.loopSeg, S.audio.currentTime, S.playT0); // a seam: the span sounding now; else the loop body
  if (cur && !(cur.end > cur.start)) cur = null;
  const loop = cur && round.length === 1 ? cur.end - cur.start : Infinity; // a loop of one beat comes back to the same line
  let k = line(Math.max(0, now - MET_LATE, cur && now >= cur.start ? cur.start : 0)); // a beat before the loop is not in it
  let start = now, gone = lead, turns = 0;
  const beats = [];
  while (beats.length < MET_MOST) {
    if (cur && at(k) >= cur.end - 1e-4) { // past the jump point: chase it into the next pass
      gone += cur.end - start;
      if (gone > MET_AHEAD + 0.1 || ++turns > 200) break;
      cur = round[(round.indexOf(cur) + 1) % round.length];
      start = cur.start; k = line(start);
      continue;
    }
    const delta = gone + at(k) - start;
    if (delta > MET_AHEAD + 0.1) break;
    const cell = metAccentIdx(k, num);
    beats.push({k, delta, apart: Math.min(at(k + 1) - at(k), loop) / 2, lv: metLevel(cell), cell});
    k++;
  }
  metFeed(beats);
}
// beat k's accent cell; shift accents is trial's own control (hidden in follow, so a
// nudge left from trial must not move follow's downbeat — the native app ignores it too)
export function metAccentIdx(k, num) {
  const nudge = met.follow === "trial" ? met.nudge : 0;
  return (((k + nudge) % num) + num) % num;
}
export function metPump() {
  if (met.follow !== "free") { metPumpFollow(); return; }
  metPlace("free " + met.sub);
  metPumpSteady(60 / met.bpm, met.num, met.sub); // seconds per counted (denominator) beat
}
// a steady click: S.metNext = when beat S.metIdx (counted in sub-clicks) comes, the first one that has not sounded
function metPumpSteady(spb, num, sub) {
  const gap = spb / sub, now = S.audio.currentTime;
  if (S.metGap && S.metNext < now - MET_LATE) { // whole beats on, so a wait of the page moves nothing
    const n = Math.ceil((now - MET_LATE - S.metNext) / S.metGap);
    S.metNext += n * S.metGap; S.metIdx += n;
  }
  if (S.metGap && gap !== S.metGap && S.metIdx > 0) S.metNext = Math.max(S.metNext - S.metGap + gap, now + MET_NEAR); // another tempo counts from the beat just heard
  S.metGap = gap;
  const beats = [];
  for (let n = 0; n < MET_MOST && S.metNext + n * gap - now <= MET_AHEAD + 0.1; n++) {
    const k = S.metIdx + n, cell = k % sub ? null : k / sub % num;
    beats.push({k, delta: S.metNext + n * gap - now, apart: gap / 2, lv: cell === null ? 0 : metLevel(cell), cell}); // sub-clicks, quiet
  }
  metFeed(beats);
}
export function ensureMetGain() {
  if (!S.metGain || S.metGain.context !== S.audio) {
    S.metGain = S.audio.createGain();
    S.metGain.gain.value = 1;
    S.metGain.connect(S.audio.destination); // not master: song stop()'s fade can't silence the click
  }
}
export function metHalt() {
  met.on = false;
  if (!S.playing && !document.hidden) audioSessionType("ambient");
  clearInterval(S.metTimer);
  if (S.audio) metPlace("off"); // what waits is taken back
  document.getElementById("metgo").textContent = "▶ Start";
  document.getElementById("metbtn").classList.remove("active");
  document.querySelectorAll("#metbeats .metbeat").forEach(el => el.classList.remove("now"));
}
// with the song the clicks take its tempo: the panel's own number would be a wrong one there
export function metBpmLabel() { document.getElementById("metbpmlbl").textContent = met.follow === "free" ? met.bpm + " bpm" : "the song's tempo"; }
export function applyMetMode() {
  const f = met.follow;
  document.getElementById("metnudgewrap").style.display = f === "trial" ? "" : "none";
  document.getElementById("metbpm").disabled = f !== "free";
  metBpmLabel();
  document.getElementById("metnum").disabled = f === "follow";
  document.getElementById("metden").disabled = f === "follow";
  document.getElementById("metsub").disabled = f !== "free"; // subs are free-run only
  if (f === "follow" && S.song) { // cells mirror the declared meter
    [met.num, met.den] = metGrid().ts;
    document.getElementById("metnum").value = String(met.num);
    document.getElementById("metden").value = String(met.den);
    met.accents = metDefaultAccents();
    metBuildCells();
  }
  metSave();
}
// Follow mode: the meter boxes and beat cells show THIS song's meter (they were set once at
// boot, before any song, and kept the last song's meter, so a 6/8 song after a 4/4 one clicked
// with no accent on 4). Runs when the notes declare a meter and when the panel opens. An edited
// pattern of the same meter is kept; another meter gets its default accents.
export function metMirrorSong() {
  if (met.follow !== "follow" || !S.song) return;
  const [n, d] = metGrid().ts;
  if (n === met.num && d === met.den && met.accents.length === n) return;
  met.num = n; met.den = d;
  met.accents = metDefaultAccents();
  metSave();
  const num = typeof document !== "undefined" && document.getElementById("metnum");
  if (!num) return; // query tools load songs with no panel
  num.value = String(n);
  document.getElementById("metden").value = String(d);
  metBuildCells();
}

export async function metStart() {
  ensureAudio();
  audioSessionType("playback");
  await resumeAudio();
  ensureMetGain();
  met.on = true;
  metPlace("off");
  S.metTimer = setInterval(metPump, 30);
  metPump();
  document.getElementById("metgo").textContent = "■ Stop";
  document.getElementById("metbtn").classList.add("active"); // ⏱ shows it's running even with the panel closed
}

// The count-in from song second sec: {clicks: seconds after the first one, beats: how many make a bar, lead: seconds to the song's start}.
// With a pickup (#1192, Q3/R10): one full bar of clicks, then a click on every whole beat of bar 0 that precedes the pickup, so the
// pickup lands on its own count ("1 2 3 4 · 1 2 3" then the pickup on 4). Game music on its own beat rarely begins exactly on a line:
// the count runs on into the ruler's first bar line (the native app's Metronome.countIn).
export function metCountIn(sec) {
  const g = metGrid(), own = !!ownBeatGrid(), beats = g.ts[0], tb = g.quarter * 4 / g.ts[1], t0 = secToTick(S.song, sec);
  const beatSec = tickToSec(S.song, t0 + tb) - tickToSec(S.song, t0); // the tempo where it starts
  const into = g.origin / tb; // beats from the song's start to bar 1
  let gap = 0;
  if (sec < 1e-6 && into) {
    const ahead = own ? into - Math.floor(into / beats) * beats : into;
    gap = own && ahead < 0.125 ? -ahead : beats - ahead;
  }
  const n = beats + Math.max(0, Math.floor(gap + 1e-9));
  return {clicks: Array.from({length: n}, (_, b) => b * beatSec), beats, lead: (beats + gap) * beatSec};
}
