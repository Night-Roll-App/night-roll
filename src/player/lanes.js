// src/player/lanes.js (layer 4) — every voice of the open song on one screen (retro-player#28 AC6, #33 AC5): one lane per
// voice, its notes moving left past a line where they sound; a tap on a lane plays that voice alone, a second tap brings
// the others back. Every song shows them, from Discover or imported, whatever its console. The line over the notes
// (#pviewbar) holds the one choice of three, Lanes, Note grid (the roll, with its bar ruler and note names) or Scopes
// (./scopes.js, which sets it), and Reset zoom while a pinch has left one zoomed. Shown over the roll, as Scopes is; the
// roll is not drawn while they cover it. One canvas under one button per lane; it draws only while it shows, the song
// plays, the page is visible and the sheet is closed.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { tickToSec } from "../midi/parse.js";
import { heardSec } from "../audio/transport.js";
import { trackAudible, updateTrackGains } from "../audio/engine.js";
import { chipSourceName } from "../audio/chip.js";
import { clipEndTick } from "../model/song.js";
import { drawImpl as draw, pxqFloor, rowHFloor, songFitRowH } from "../ui/chrome.js";
import { fitViewWhole } from "../session/song.js";
import { css, trackColor } from "../render/roll.js";

export const LANES_SEC = 6;      // seconds of music across the lanes, unzoomed
export const LANES_SEC_MIN = 1.5, LANES_SEC_MAX = 30;
export const LANES_LINE = 0.25;  // the line's place, a part of the width
export const NOTES_VIEW_KEY = "nr-player-notes"; // the choice of three: "grid" or "scopes"; nothing: the lanes
const LABEL_H = 22, NOTE_MIN_H = 3, NOTE_MAX_H = 12;

// ---- pure parts: tests/discover.test.mjs, tests/retro-lanes.test.mjs

// some tracks' notes (or a recording's pieces) in seconds, with their own pitch range, so a bass and a lead both fill
// their lane. ends[i]: the latest end of notes 0..i, which never falls, so the first note still in view is a binary search
export function laneNotes(song, tis) {
  const notes = [];
  for (const ti of [].concat(tis)) {
    const tr = song.tracks[ti];
    for (const n of tr.notes || []) if (!n.gone) notes.push({a: tickToSec(song, n.t), b: tickToSec(song, n.t + n.d), p: n.p});
    if (tr.kind === "audio") for (const c of tr.clips || []) notes.push({a: tickToSec(song, c.at), b: tickToSec(song, clipEndTick(c)), p: 60});
  }
  notes.sort((x, y) => x.a - y.a);
  let lo = Infinity, hi = -Infinity, end = -Infinity;
  const ends = new Float64Array(notes.length);
  notes.forEach((n, i) => { if (n.p < lo) lo = n.p; if (n.p > hi) hi = n.p; if (n.b > end) end = n.b; ends[i] = end; });
  return {notes, lo, hi, ends};
}
export function laneInView(lane, from, to) { // the notes in view, from .. to seconds
  let i = 0, j = lane.notes.length;
  while (i < j) { const m = (i + j) >> 1; if (lane.ends[m] <= from) i = m + 1; else j = m; }
  const out = [];
  for (; i < lane.notes.length && lane.notes[i].a < to; i++) if (lane.notes[i].b > from) out.push(lane.notes[i]);
  return out;
}
// a voice's place in its lane: 0 = the lane's bottom, 1 = its top; one pitch only: the middle
export function lanePitch(lane, p) { return lane.hi > lane.lo ? (p - lane.lo) / (lane.hi - lane.lo) : 0.5; }
const laneState = c => c.tis.map(ti => S.trackState[ti]).filter(Boolean);
// which voice plays alone, or -1
export function laneSolo(cells = S.lanes.cells) { const on = cells.filter(c => laneState(c).some(s => s.solo)); return on.length === 1 ? on[0].ti : -1; }

// A voice as a person reads it, not as the files name it: "pulse1" → "Pulse 1", "fm3" → "FM 3", "dpcm" → "Samples",
// "voice0" → "Voice 1" (that chip counts from 0), "ch 10 prog 0 kit" → "Part 10 drums". A name someone wrote stays.
const LANE_WORDS = {dpcm: "Samples", dmc: "Samples", dac: "Samples", pcm: "Samples", kit: "Drums"};
export function laneName(name) {
  const s = String(name || "").replace(/_+/g, " ").trim();
  let m = /^voice(\d+)( kit)?$/.exec(s);
  if (m) return "Voice " + (+m[1] + 1) + (m[2] ? " drums" : "");
  m = /^ch (\d+)(?: (prog|inst) [\d, +/-]+| drums)?( kit)?$/.exec(s);
  if (m) return "Part " + (m[2] === "prog" ? +m[1] : +m[1] + 1) + (m[3] || / drums$/.test(s) ? " drums" : ""); // "prog" files count from 1, the others from 0
  m = /^([a-z]+?)[ -]?(\d*)$/i.exec(s);
  if (!m) return s && s[0].toUpperCase() + s.slice(1);
  const w = LANE_WORDS[m[1].toLowerCase()] || (/^(fm|psg)$/i.test(m[1]) ? m[1].toUpperCase() : m[1][0].toUpperCase() + m[1].slice(1));
  return w + (m[2] ? " " + m[2] : "");
}
export function laneNames(song) { // every track's name on screen (the lanes, Scopes and Tracks say the same words), no two alike
  const used = new Set();
  return song.tracks.map((tr, i) => {
    const base = laneName(tr && tr.name) || "Track " + (i + 1);
    let name = base;
    for (let n = 2; used.has(name); n++) name = base + " (" + n + ")";
    used.add(name);
    return name;
  });
}
export function laneOrder(voices) { // FM 1, FM 2 …: numbered voices of one kind together and in order; the kinds as the song has them
  const kind = v => String(v.name).replace(/[ _-]?\d+$/, ""), num = v => +(/\d+$/.exec(v.name) || [0])[0], kinds = [...new Set(voices.map(kind))];
  return voices.slice().sort((a, b) => kinds.indexOf(kind(a)) - kinds.indexOf(kind(b)) || num(a) - num(b));
}
// The song's voices, one per lane: {ti, tis, name, color}. A "voiceN kit" track is voiceN's own drum hits (chip.js
// chipSourceName: one sound on the console), so the two share a lane and are heard, muted and soloed together.
export function laneVoices(song = S.song) {
  if (!song) return [];
  const names = laneNames(song), out = [];
  song.tracks.forEach((tr, ti) => {
    if (!tr || !((tr.notes && tr.notes.length) || (tr.kind === "audio" && (tr.clips || []).length))) return;
    const host = chipSourceName(tr.name), with_ = host !== tr.name && out.find(v => song.tracks[v.ti].name === host);
    if (with_) with_.tis.push(ti); else out.push({ti, tis: [ti], name: names[ti], color: trackColor(ti)});
  });
  return laneOrder(out);
}
// a lane's height, at least 56: with more voices than fit, the last one in sight is cut in half, so it is plain there are more
export function laneHeight(n, h) { return n * 56 <= h || h < 84 ? 56 : h / (Math.floor(h / 56 - 0.5) + 0.5); }
export function lanesZoom(sec, by) { return Math.max(LANES_SEC_MIN, Math.min(LANES_SEC_MAX, sec / by)); } // seconds across after the fingers spread `by` times

// ---- the view

const laneEl = id => document.getElementById(id);
function laneSize() { const g = laneEl("planegrid"), b = laneEl("playerlanes"); return g.clientWidth + "x" + g.clientHeight + "x" + b.clientHeight; }
const songHasVoices = () => !!S.song && S.song.tracks.some(tr => tr && ((tr.notes && tr.notes.length) || tr.kind === "audio"));
// what is on the screen: the choice (S.lanes.view), but the lanes where a song has nothing for Scopes to show; the choice
// itself stays, so Scopes is back with the next song that has voices
export function notesShown() { return S.lanes.view === "scopes" && !songHasVoices() ? "lanes" : S.lanes.view; }
export function lanesWanted() { return PLAYER && !!S.song && notesShown() === "lanes"; }
export function scopesPlace() { // Scopes over the notes, or not: S.scope.view is what shows, S.lanes.view what was chosen
  const on = PLAYER && notesShown() === "scopes", box = laneEl("playerscopes");
  S.scope.view = on ? "scopes" : "roll";
  if (box && box.hidden !== !on) box.hidden = !on; // four times a second, song or no song: the same word again is work for the page (to-do #3977)
}
export function laneTap(ti) { // this voice alone; the one that is already alone: all of them again
  const cells = S.lanes.cells, alone = laneSolo() === ti;
  if (cells.length < 2 && !cells.some(c => c.muted)) return; // the only voice is alone as it is
  for (const c of cells) for (const t of c.tis) { const st = S.trackState[t] || (S.trackState[t] = {muted: false, solo: false}); st.solo = cells.length > 1 && !alone && c.ti === ti; if (cells.length < 2) st.muted = false; } // a muted voice sounds while it is alone, and is muted again after
  updateTrackGains(); draw();
  lanesPaintState(); lanesDraw();
}
// the roll as he would find it, or zoomed into: Reset zoom shows. Its place in time is not a zoom (it follows the song)
export function rollZoomed() {
  if (!S.song || S.viewMode !== "roll") return false;
  const fit = Math.max(rowHFloor(), songFitRowH());
  return S.view.pxq > pxqFloor() * 1.02 || Math.abs(S.view.rowH - fit) > fit * 0.02;
}
export function notesZoomReset() {
  if (notesShown() !== "grid") { S.lanes.sec = LANES_SEC; lanesDraw(); lanesBar(); return; }
  fitViewWhole();
  if (S.player.rollFit) Object.assign(S.player.rollFit, {full: -1, all: true}); // the column under the notes goes: fitted again, not back to the zoom he just left
  S.followFree = false;
  draw(); lanesBar();
}
export function lanesBar() { // the line over the notes: what a tap does or why Scopes is not there, Reset zoom, the choice of three
  const bar = laneEl("pviewbar"); if (!bar) return;
  const shown = notesShown(), lit = S.song ? shown : S.lanes.view; // before a song there is only the choice to light
  const zoomed = !!S.song && (shown === "grid" ? rollZoomed() : shown === "lanes" && S.lanes.sec !== LANES_SEC);
  const why = !S.song ? "Play a song to see its voices." : !songHasVoices() ? "This song has no voices to show." : "";
  const solo = shown === "lanes" ? S.lanes.cells.find(c => c.ti === laneSolo()) : null, n = S.lanes.cells.length;
  const hint = why ? why : shown === "scopes" ? S.scope.hint : shown !== "lanes" || !n ? "" : solo ? "Tap it again to hear them all." : n === 1 ? "This song has one voice." : "Tap a voice to hear it alone.";
  const key = [lit, zoomed, hint].join("|");
  if (key === S.lanes.bar) return;
  S.lanes.bar = key;
  bar.classList.toggle("zoomed", zoomed);
  bar.classList.toggle("why", !!why);
  laneEl("planehint").textContent = hint;
  laneEl("pviewreset").hidden = !zoomed;
  for (const [id, v] of [["pviewlanes", "lanes"], ["pviewgrid", "grid"], ["pviewscopes", "scopes"]]) { const b = laneEl(id); b.classList.toggle("on", lit === v); b.setAttribute("aria-pressed", String(lit === v)); }
  const sc = laneEl("pviewscopes"); // a tap still chooses it, for the next song that has voices
  sc.classList.toggle("off", !!why); sc.setAttribute("aria-label", why ? "Scopes. " + why : "Scopes");
}
export function lanesSync() { // the one place that shows, hides, lays out and runs the lanes (discover.js calls it every 250 ms)
  const box = laneEl("playerlanes"); if (!box) return;
  scopesPlace();
  const want = lanesWanted(), roll = laneEl("roll");
  if (box.hidden !== !want) box.hidden = !want;
  const still = want || S.scope.view === "scopes";
  if (roll && roll.inert !== still) roll.inert = still; // the keyboard and VoiceOver do not land on notes nobody sees
  if (S.lanes.over !== want) { S.lanes.over = want; if (!want) draw(); } // chrome.js draws no roll under the lanes: drawn again when they go
  if (!want) { lanesStop(); S.lanes.key = null; S.lanes.cells = []; lanesBar(); return; }
  const voices = laneVoices(), key = [S.songKey, S.playRate, ...voices.map(v => v.tis.map(t => t + ":" + ((S.song.tracks[t].notes || []).length)).join("+") + v.name + v.color)].join("|");
  if (key !== S.lanes.key) lanesRender(voices, key);
  else if (S.lanes.size !== laneSize()) lanesLayout();
  lanesPaintState();
  const sheet = laneEl("playersheet"), run = S.playing && !document.hidden && !S.blind.on && !(sheet && sheet.classList.contains("on") && !(sheet.dataset && sheet.dataset.side)); // a column beside the notes covers nothing
  if (run && !S.lanes.raf) S.lanes.raf = requestAnimationFrame(lanesFrame);
  else if (!run) { lanesStop(); const k = lanesPicture(); if (k !== S.lanes.drawn) { lanesDraw(); S.lanes.drawn = k; } }
}
// all that the picture of a song at rest hangs on: the same again needs no new one (the page back on screen does: a phone may have dropped it)
function lanesPicture() {
  const L = S.lanes, now = S.player.scrub ? S.player.scrub.sec : S.playing ? heardSec() : S.player.pausedAt || 0;
  return [L.key, L.size, L.state, L.sec, L.top, L.vh, L.dpr, now, css("--text"), document.hidden].join("|");
}
function lanesStop() { if (S.lanes.raf) cancelAnimationFrame(S.lanes.raf); S.lanes.raf = 0; }
function lanesFrame() { S.lanes.raf = requestAnimationFrame(lanesFrame); if (S.playing) lanesDraw(); }
const MUTE_ICON = '<svg class="pico planemute" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5"/></svg>';
export function lanesSongTop() { if (S.lanes.song !== S.songKey) { S.lanes.song = S.songKey; S.lanes.sec = LANES_SEC; S.lanes.top = 0; } } // another song starts at the first voice, not zoomed
function lanesRender(voices, key) {
  const grid = laneEl("planegrid"), canvas = laneEl("planecanvas"), box = laneEl("playerlanes");
  for (const e of [...grid.children]) if (e !== canvas) e.remove();
  lanesSongTop();
  const top = S.lanes.top;
  S.lanes.key = key;
  S.lanes.cells = voices.map(v => {
    const b = document.createElement("button"); b.type = "button"; b.className = "plane";
    const lbl = document.createElement("span"), sw = document.createElement("span"), name = document.createElement("span"), state = document.createElement("span");
    lbl.className = "planelbl"; sw.className = "pscopesw"; sw.style.background = v.color; name.className = "planename"; name.textContent = v.name; state.className = "planestate";
    lbl.append(sw, name, state); b.appendChild(lbl);
    b.addEventListener("click", () => laneTap(v.ti));
    grid.appendChild(b);
    return {ti: v.ti, tis: v.tis, name: v.name, color: v.color, el: b, stateEl: state, lane: laneNotes(S.song, v.tis), y: 0, h: 0, dim: false, muted: false};
  });
  S.lanes.state = "";
  lanesLayout();
  box.scrollTop = top; S.lanes.top = box.scrollTop; // where Scopes was scrolled to; new lanes start the box at its top
  lanesDraw();
}
function lanesLayout() {
  const canvas = laneEl("planecanvas"), grid = laneEl("planegrid"), box = laneEl("playerlanes");
  grid.style.setProperty("--plane", laneHeight(S.lanes.cells.length, box.clientHeight) + "px");
  S.lanes.size = laneSize();
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = grid.clientWidth, H = grid.clientHeight; // not scrollHeight: it counts the canvas's old height
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  Object.assign(S.lanes, {dpr, w: W, h: H, vh: box.clientHeight, top: box.scrollTop});
  for (const c of S.lanes.cells) { c.y = c.el.offsetTop; c.h = c.el.offsetHeight; }
  lanesDraw();
}
function lanesPaintState() { // muted: the word, the crossed speaker and hollow notes; silent because another voice is alone: paler notes
  const solo = laneSolo(), cells = S.lanes.cells, muted = c => { const st = laneState(c); return st.length > 0 && st.every(s => s.muted); };
  const heard = c => c.tis.some(ti => !S.trackState[ti] || trackAudible(ti));
  const key = cells.map(c => (heard(c) ? "a" : "-") + (muted(c) ? "m" : "")).join() + solo;
  if (key !== S.lanes.state) {
    S.lanes.state = key;
    for (const c of cells) {
      const alone = c.ti === solo && cells.length > 1;
      c.dim = !heard(c); c.muted = muted(c) && c.dim;
      c.el.classList.toggle("on", alone); c.el.classList.toggle("dim", c.dim); c.el.classList.toggle("muted", c.muted);
      if (c.muted) c.stateEl.innerHTML = MUTE_ICON + "<span>Muted</span>"; else c.stateEl.textContent = alone ? "Alone" : "";
      c.el.setAttribute("aria-pressed", String(alone));
      c.el.setAttribute("aria-label", c.name + (alone ? ", playing alone. Tap to hear the others again" : c.muted ? (cells.length > 1 ? ", muted. Tap to play this voice alone" : ", muted. Tap to hear it") : cells.length > 1 ? ". Tap to play this voice alone" : ""));
    }
  }
  lanesBar();
}
export function lanesDraw() {
  const canvas = laneEl("planecanvas"), g = canvas && canvas.getContext && canvas.getContext("2d");
  if (!g || !S.song || !S.lanes.cells.length) return;
  S.lanes.drawn = null; // whoever drew it: lanesSync knows only its own picture
  S.lanes.draws++;
  const {dpr, w, h, sec, top: y0, vh} = S.lanes, pps = w / sec, x0 = w * LANES_LINE;
  const now = S.player.scrub ? S.player.scrub.sec : S.playing ? heardSec() : S.player.pausedAt || 0;
  const from = now - x0 / pps, to = now + (w - x0) / pps, seg = S.playing && S.loopSeg && !S.loopSeg.spans && S.loopSeg.looped !== false ? S.loopSeg : null;
  const t = Math.max(0, y0 - vh / 2), b = Math.min(h, y0 + vh * 1.5); // the lanes on screen and half a screen round them: 24 voices scroll
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, t, w, b - t);
  g.strokeStyle = css("--text"); g.lineWidth = 1;
  for (const c of S.lanes.cells) {
    if (c.y + c.h < t || c.y > b) continue;
    const top = c.y + LABEL_H, room = c.h - LABEL_H - 8, nh = Math.max(NOTE_MIN_H, Math.min(NOTE_MAX_H, room / Math.max(1, c.lane.hi - c.lane.lo + 1)));
    g.fillStyle = c.color;
    const bar = (n, shift) => {
      const live = n.a + shift <= now && now < n.b + shift, x = x0 + (n.a + shift - now) * pps, y = top + (1 - lanePitch(c.lane, n.p)) * (room - nh), nw = Math.max(2, (n.b - n.a) * pps - 1);
      if (c.muted) { g.globalAlpha = 0.55; g.strokeRect(x + 0.5, y + 0.5, Math.max(1, nw - 1), Math.max(2, nh - 1)); return; }
      g.globalAlpha = c.dim ? 0.25 : live ? 1 : 0.62;
      const up = live && !c.dim ? 1 : 0;
      g.fillRect(x, y - up, nw, nh + 2 * up);
    };
    for (const n of laneInView(c.lane, from, seg ? Math.min(to, seg.end) : to)) bar(n, 0);
    if (seg && to > seg.end) { const len = seg.end - seg.start; for (const n of laneInView(c.lane, seg.start, to - len)) if (n.a >= seg.start) bar(n, len); } // the loop's start, coming round
  }
  g.globalAlpha = 0.8; g.fillStyle = "#E6EBFA"; g.fillRect(Math.round(x0), t, 1, b - t); g.globalAlpha = 1;
}
function initLanesPinch(box) { // two fingers (or a trackpad's pinch) show more or less of the song; one finger scrolls the voices
  const at = new Map();
  let was = null, eat = false;
  const gap = () => { const [a, b] = [...at.values()]; return Math.max(40, Math.hypot(a.x - b.x, a.y - b.y)); };
  const zoom = sec => { if (sec === S.lanes.sec) return; S.lanes.sec = sec; lanesBar(); if (!S.lanes.raf) lanesDraw(); };
  box.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") { eat = false; return; }
    if (e.isPrimary) { at.clear(); was = null; eat = false; }
    at.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (at.size === 2) { was = {gap: gap(), sec: S.lanes.sec}; eat = true; }
  });
  box.addEventListener("pointermove", e => {
    if (!at.has(e.pointerId)) return;
    at.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (was && at.size === 2) zoom(lanesZoom(was.sec, gap() / was.gap));
  });
  const up = e => { at.delete(e.pointerId); if (at.size < 2) was = null; };
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, up);
  box.addEventListener("click", e => { if (eat) { eat = false; e.preventDefault(); e.stopPropagation(); } }, true); // the pinch's own lift does not solo the voice under it
  box.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(lanesZoom(S.lanes.sec, Math.exp(-e.deltaY / 200))); }, {passive: false});
}
export function initLanes1() {
  if (!PLAYER) return;
  laneEl("pviewreset").addEventListener("click", () => notesZoomReset());
  const box = laneEl("playerlanes");
  box.addEventListener("scroll", () => { if (box.hidden) return; S.lanes.top = box.scrollTop; if (!S.lanes.raf) lanesDraw(); }, {passive: true});
  window.addEventListener("resize", () => lanesSync()); // a turned window: laid out at once, not a quarter second later
  initLanesPinch(box);
  lanesSync();
}
