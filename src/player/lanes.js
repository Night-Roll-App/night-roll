// src/player/lanes.js (layer 4) — every voice of a Discover track on one screen (retro-player#28 AC6): one lane per voice,
// its notes moving left past a line where they sound; a tap on a lane plays that voice alone, a second tap brings the
// others back. Shown over the roll, as the Scopes view is (./scopes.js), and only for Discover tracks. One canvas under one
// button per lane; it draws only while it shows, the song plays, the page is visible and the sheet is closed.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { tickToSec } from "../midi/parse.js";
import { heardSec } from "../audio/transport.js";
import { trackAudible, updateTrackGains } from "../audio/engine.js";
import { drawImpl as draw } from "../ui/chrome.js";
import { trackColor } from "../render/roll.js";
import { scopeVoices } from "./scopes.js";
import { discoverPath } from "./discover.js";

export const LANES_SEC = 6;      // seconds of music across the lanes
export const LANES_LINE = 0.25;  // the line's place, a part of the width
const LABEL_H = 22, NOTE_MIN_H = 3, NOTE_MAX_H = 12;

// ---- pure parts: tests/discover.test.mjs

// one voice's notes in seconds, with its own pitch range, so a bass and a lead both fill their lane
export function laneNotes(song, ti) {
  const notes = (song.tracks[ti].notes || []).filter(n => !n.gone).map(n => ({a: tickToSec(song, n.t), b: tickToSec(song, n.t + n.d), p: n.p})).sort((x, y) => x.a - y.a);
  let lo = Infinity, hi = -Infinity, long = 0;
  for (const n of notes) { if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; if (n.b - n.a > long) long = n.b - n.a; }
  return {notes, lo, hi, long};
}
// the notes in view: from .. to seconds, by a binary search from the longest note's reach back
export function laneInView(lane, from, to) {
  let i = 0, j = lane.notes.length;
  while (i < j) { const m = (i + j) >> 1; if (lane.notes[m].a < from - lane.long) i = m + 1; else j = m; }
  const out = [];
  for (; i < lane.notes.length && lane.notes[i].a < to; i++) if (lane.notes[i].b > from) out.push(lane.notes[i]);
  return out;
}
// a voice's place in its lane: 0 = the lane's bottom, 1 = its top; one pitch only: the middle
export function lanePitch(lane, p) { return lane.hi > lane.lo ? (p - lane.lo) / (lane.hi - lane.lo) : 0.5; }
// which voice plays alone, or -1
export function laneSolo(cells = S.lanes.cells) { const on = cells.filter(c => S.trackState[c.ti] && S.trackState[c.ti].solo); return on.length === 1 ? on[0].ti : -1; }

// "pulse1" → "Pulse 1", "fm3" → "FM 3": the voices as a person reads them, not as the files name them
export function laneName(name) {
  const m = /^([a-z]+?)[ _-]?(\d*)$/i.exec(name || ""); if (!m) return name || "";
  const w = /^(fm|psg|pcm|dac|dmc|dpcm)$/i.test(m[1]) ? m[1].toUpperCase() : m[1][0].toUpperCase() + m[1].slice(1);
  return w + (m[2] ? " " + m[2] : "");
}
export function laneOrder(voices) { // FM 1, FM 2 …: numbered voices of one kind together and in order; the kinds as the song has them
  const kind = v => String(v.name).replace(/[ _-]?\d+$/, ""), num = v => +(/\d+$/.exec(v.name) || [0])[0], kinds = [...new Set(voices.map(kind))];
  return voices.slice().sort((a, b) => kinds.indexOf(kind(a)) - kinds.indexOf(kind(b)) || num(a) - num(b));
}

// ---- the view

const laneEl = id => document.getElementById(id);
function laneSize() { const g = laneEl("planegrid"); return g.clientWidth + "x" + g.clientHeight; } // the grid, not the box: the line over it may wrap and take a row
export function lanesWanted() { return PLAYER && discoverPath(S.currentPath) && S.songKey === S.currentPath && !!S.song && S.scope.view !== "scopes"; }
export function laneTap(ti) { // this voice alone; the one that is already alone: all of them again
  const alone = laneSolo() === ti;
  for (const c of S.lanes.cells) { const st = S.trackState[c.ti] || (S.trackState[c.ti] = {muted: false, solo: false}); st.solo = !alone && c.ti === ti; if (st.solo) st.muted = false; }
  updateTrackGains(); draw();
  lanesPaintState(); lanesDraw();
}
export function lanesSync() { // the one place that shows, hides, lays out and runs the lanes (discover.js calls it every 250 ms)
  const box = laneEl("playerlanes"); if (!box) return;
  const want = lanesWanted();
  if (box.hidden === want) box.hidden = !want;
  if (!want) { lanesStop(); S.lanes.key = null; return; }
  const voices = scopeVoices(), key = [S.songKey, ...voices.map(v => v.ti + ":" + v.name + ":" + v.color + ":" + S.song.tracks[v.ti].notes.length)].join("|");
  if (key !== S.lanes.key) lanesRender(voices, key);
  else if (S.lanes.size !== laneSize()) lanesLayout();
  lanesPaintState();
  const sheet = laneEl("playersheet"), run = S.playing && !document.hidden && !(sheet && sheet.classList.contains("on") && !(sheet.dataset && sheet.dataset.side)); // a column beside the notes covers nothing
  if (run && !S.lanes.raf) S.lanes.raf = requestAnimationFrame(lanesFrame);
  else if (!run) { lanesStop(); lanesDraw(); }
}
function lanesStop() { if (S.lanes.raf) cancelAnimationFrame(S.lanes.raf); S.lanes.raf = 0; }
function lanesFrame() { S.lanes.raf = requestAnimationFrame(lanesFrame); if (S.playing) lanesDraw(); }
function lanesRender(voices, key) {
  const grid = laneEl("planegrid"), canvas = laneEl("planecanvas");
  for (const e of [...grid.children]) if (e !== canvas) e.remove();
  S.lanes.key = key;
  S.lanes.cells = laneOrder(voices).map(v => {
    const b = document.createElement("button"); b.type = "button"; b.className = "plane";
    const lbl = document.createElement("span"), sw = document.createElement("span"), name = document.createElement("span");
    lbl.className = "planelbl"; sw.className = "pscopesw"; sw.style.background = v.color; name.textContent = laneName(v.name);
    lbl.append(sw, name); b.appendChild(lbl);
    b.addEventListener("click", () => laneTap(v.ti));
    grid.appendChild(b);
    return {ti: v.ti, name: laneName(v.name), color: v.color, el: b, nameEl: name, lane: laneNotes(S.song, v.ti), y: 0, h: 0};
  });
  S.lanes.state = "";
  lanesLayout();
}
function lanesLayout() {
  const canvas = laneEl("planecanvas"), grid = laneEl("planegrid");
  S.lanes.size = laneSize();
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = grid.clientWidth, H = grid.scrollHeight;
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  Object.assign(S.lanes, {dpr, w: W, h: H});
  for (const c of S.lanes.cells) { c.y = c.el.offsetTop; c.h = c.el.offsetHeight; }
  lanesDraw();
}
function lanesPaintState() {
  const solo = laneSolo(), key = S.lanes.cells.map(c => (S.trackState[c.ti] ? trackAudible(c.ti) : true) ? "a" : "-").join("") + solo;
  if (key === S.lanes.state) return;
  S.lanes.state = key;
  for (const c of S.lanes.cells) {
    c.dim = S.trackState[c.ti] ? !trackAudible(c.ti) : false;
    c.el.classList.toggle("on", c.ti === solo); c.el.classList.toggle("dim", c.dim);
    c.el.setAttribute("aria-pressed", String(c.ti === solo));
    c.el.setAttribute("aria-label", c.name + (c.ti === solo ? ", playing alone. Tap for all voices" : ". Tap to play this voice alone"));
  }
  const on = S.lanes.cells.find(c => c.ti === solo);
  laneEl("planehint").textContent = on ? "Only " + on.name + " plays. Tap it again for all voices." : "Tap a voice to hear it alone.";
}
export function lanesDraw() {
  const canvas = laneEl("planecanvas"), g = canvas && canvas.getContext && canvas.getContext("2d");
  if (!g || !S.song || !S.lanes.cells.length) return;
  const {dpr, w, h} = S.lanes, pps = w / LANES_SEC, x0 = w * LANES_LINE;
  const now = S.player.scrub ? S.player.scrub.sec : S.playing ? heardSec() : S.player.pausedAt || 0;
  const from = now - x0 / pps, to = now + (w - x0) / pps, seg = S.playing && S.loopSeg && !S.loopSeg.spans && S.loopSeg.looped !== false ? S.loopSeg : null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  for (const c of S.lanes.cells) {
    const top = c.y + LABEL_H, room = c.h - LABEL_H - 8, nh = Math.max(NOTE_MIN_H, Math.min(NOTE_MAX_H, room / Math.max(1, c.lane.hi - c.lane.lo + 1)));
    g.fillStyle = c.color;
    const bar = (n, shift) => {
      const live = n.a + shift <= now && now < n.b + shift;
      g.globalAlpha = (c.dim ? 0.25 : 1) * (live ? 1 : 0.62);
      const x = x0 + (n.a + shift - now) * pps, y = top + (1 - lanePitch(c.lane, n.p)) * (room - nh);
      g.fillRect(x, y - (live ? 1 : 0), Math.max(2, (n.b - n.a) * pps - 1), nh + (live ? 2 : 0));
    };
    for (const n of laneInView(c.lane, from, seg ? Math.min(to, seg.end) : to)) bar(n, 0);
    if (seg && to > seg.end) { const len = seg.end - seg.start; for (const n of laneInView(c.lane, seg.start, to - len)) if (n.a >= seg.start) bar(n, len); } // the loop's start, coming round
  }
  g.globalAlpha = 0.8; g.fillStyle = "#E6EBFA"; g.fillRect(Math.round(x0), 0, 1, h); g.globalAlpha = 1;
}
