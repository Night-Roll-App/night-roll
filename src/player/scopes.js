// src/player/scopes.js (layer 4) — the Retro Player's Scopes view (retro-player#16,
// docs/plans/2026-12-21-retro-scope.md): one small oscilloscope per voice, in the voice's track colour, drawn live
// while it plays. The samples come from an AnalyserNode tap on each track's fader (S.trackGains[ti]) behind a
// DelayNode set to the playhead's output latency (transport.js outputLatencySec), so a wave shows what the ear hears
// now, Bluetooth included. Every source of a voice (console render, stream chunk, synth fallback) meets at that
// fader, so built-in .mid songs, whole renders and streamed songs all draw the same way. No audio-thread code: two
// native nodes per voice, built only while the view shows and the song plays, gone otherwise (AC5).
// A tap on a scope mutes or unmutes that voice (player.js playerTrackMute). The choice of view, Lanes, Note grid or Scopes,
// is this device's (localStorage nr-player-notes), never the song's. Everything here is a no-op outside the player edition.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { trackAudible } from "../audio/engine.js";
import { outputLatencySec, OUT_LATENCY_MAX_SEC } from "../audio/transport.js";
import { chipActive, chipSourceName, chipHas } from "../audio/chip.js";
import { trackColor } from "../render/roll.js";
import { playerTrackMute } from "./player.js";
import { laneNames, laneSolo, laneVoices, lanesSync, scopesPlace, NOTES_VIEW_KEY } from "./lanes.js";

export const SCOPE_FFT = 2048, SCOPE_WIN = 1024, SCOPE_HYST = 0.1, SCOPE_SILENCE = 0.002;
export const SCOPE_RELEASE = 0.97, SCOPE_FLOOR = 0.02; // peak hold per drawn frame (about 1 s to a third); the quietest wave drawn full size
export const SCOPE_FRAME_MS = 33; // 30 frames a second, as the Mixer's meters
export const SCOPE_VIEW_OLD_KEY = "nr-player-view"; // "scopes" from when Scopes was a switch of its own; read once, then gone
// the line over the cells (UI review: tap-to-mute was invisible, flat lines before Play looked broken, a paused picture
// had no cue). Plain words; the state is also in each cell's own label.
// each fits one row on a 390 px phone, so the grid does not move on play and pause
export const SCOPE_HINT_PLAY = "Press Play to see the waves. Tap one to mute it.";
export const SCOPE_HINT_LIVE = "Tap a wave to mute or unmute it.";
export const SCOPE_HINT_PAUSED = "Paused. Tap a wave to mute or unmute it.";
export const SCOPE_MIX_REASON = "One wave for the whole song: it is kept as a single mixed recording, so its voices cannot be shown apart.";
const SCOPE_LABEL_H = 38; // the label at a cell's top (up to two lines: "· silent (solo)" wraps on a phone); the wave gets the rest
const SCOPE_MIN_CELL_H = 80;

// ---- pure parts (no DOM, no S): tests/scopes.test.mjs

// The steady trigger: the first rising zero crossing (against the window's mean, so a wave with a DC offset still
// triggers) after the wave has gone below -hyst·peak, so noise near zero does not fire it. → {at, found}: the window to
// draw is buf[at .. at + win). No crossing (silence, noise, a wave slower than the buffer): the newest window, free-running.
export function scopeTrigger(buf, win = SCOPE_WIN, hyst = SCOPE_HYST) {
  const n = buf.length, last = n - win;
  if (last <= 0) return {at: 0, found: false};
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i];
  const mean = sum / n;
  let peak = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(buf[i] - mean); if (a > peak) peak = a; }
  if (peak < SCOPE_SILENCE) return {at: last, found: false, mean, peak};
  const h = peak * hyst;
  let armed = false;
  for (let i = 1; i <= last; i++) {
    const v = buf[i] - mean;
    if (v < -h) armed = true;
    else if (armed && buf[i - 1] - mean <= 0 && v > 0) return {at: i, found: true, mean, peak};
  }
  return {at: last, found: false, mean, peak};
}
// n values for n pixel columns: buf[at .. at + win) picked at an even stride, less the mean
export function scopeColumns(buf, at, win, n, mean = 0, out = null) {
  if (!out) out = new Float32Array(n);
  for (let k = 0; k < n; k++) out[k] = buf[Math.min(buf.length - 1, at + Math.floor(k * win / n))] - mean;
  return out;
}
// the peak a wave is scaled to: rises at once, falls by SCOPE_RELEASE a frame
export function scopeHold(hold, peak) { return Math.max(peak, hold * SCOPE_RELEASE); }
// the drawing cost of the frames in `cost` (ms each, S.scope.cost): {n, median, p95, max}, nulls when none (AC5:
// tests/scopes.test.mjs and tools/scope-bench.mjs read it the same way)
export function scopeCostStats(cost) {
  const s = Array.from(cost || []).filter(x => typeof x === "number").sort((a, b) => a - b), n = s.length;
  const q = p => n ? s[Math.min(n - 1, Math.floor(p * n))] : null;
  return {n, median: q(0.5), p95: q(0.95), max: n ? s[n - 1] : null};
}
// cells for `count` voices in a w×h box: 1 column for up to 3 voices, else 2 under 480 px, 3 under 900, then 4;
// rows share the height, never under SCOPE_MIN_CELL_H (the box scrolls past that)
export function scopeGrid(count, w, h, gap = 8, pad = false) { // pad: an iPad, where a column may leave the voices a low box
  const n = Math.max(1, count);
  const cols = n <= 3 ? 1 : n === 4 && (h >= w || pad && w < 900) ? 2 : /* upright, or beside a column: two by two, not three and an orphan */ Math.min(n, w < 480 ? 2 : w < 900 ? 3 : 4);
  const rows = Math.ceil(n / cols);
  const cellW = Math.max(1, (w - gap * (cols - 1)) / cols);
  const cellH = Math.max(SCOPE_MIN_CELL_H, (h - gap * (rows - 1)) / rows);
  return {cols, rows, cellW, cellH};
}

// ---- which voices

// tracks that sound: notes, or a recording. A SNES "voiceN kit" track has no sound of its own while the console voice
// plays it (chip.js chipSourceName): voiceN's scope already holds it.
export function scopeVoices() {
  if (!S.song) return [];
  const out = [];
  const chipOn = chipActive();
  S.song.tracks.forEach((tr, ti) => {
    if (!tr || !((tr.notes && tr.notes.length) || tr.kind === "audio")) return;
    if (chipOn && chipSourceName(tr.name) !== tr.name && chipHas(tr.name)) return;
    out.push({ti, name: tr.name || "track " + (ti + 1), color: trackColor(ti)});
  });
  return out;
}
// A song kept as one mixed file (its only sounding track is one recording) has no voices to show apart: one scope for
// the mix, and this sentence says why. Every other song: null.
export function scopeMixReason(voices = scopeVoices()) {
  if (voices.length !== 1 || !S.song) return null;
  const tr = S.song.tracks[voices[0].ti];
  return tr && tr.kind === "audio" ? SCOPE_MIX_REASON : null;
}

// ---- the view

function notesPrefSave(v) { try { if (v === "lanes") localStorage.removeItem(NOTES_VIEW_KEY); else localStorage.setItem(NOTES_VIEW_KEY, v); } catch (err) { /* private mode: this session only */ } }
function notesPrefLoad() {
  try {
    const old = localStorage.getItem(SCOPE_VIEW_OLD_KEY);
    if (old === "scopes") notesPrefSave("scopes"); // Scopes lay over either of the others: it is what he saw
    if (old !== null) localStorage.removeItem(SCOPE_VIEW_OLD_KEY);
    return localStorage.getItem(NOTES_VIEW_KEY);
  } catch (err) { return null; }
}
export function notesSetView(v, save = true) { // the choice of three, for every song: "lanes", "grid" or "scopes"
  v = v === "grid" || v === "scopes" ? v : "lanes";
  S.lanes.view = v;
  if (save) notesPrefSave(v);
  if (S.scope.timer) { clearInterval(S.scope.timer); S.scope.timer = 0; }
  if (v === "scopes") {
    S.scope.key = null; // lay out again: the box had no size while hidden
    S.scope.timer = setInterval(scopesSync, 250);
  }
  scopesSync();
  lanesSync(); // the lanes or the roll, and the line over them, change with the choice
}

function scopesSheetOpen() {
  const sh = document.getElementById("playersheet");
  return !!(sh && sh.classList && sh.classList.contains("on") && !(sh.dataset && sh.dataset.side)); // an iPad's column beside the notes covers nothing
}
function scopesStructKey(voices) { return [S.songKey, ...voices.map(v => v.ti + ":" + v.name + ":" + v.color)].join("|"); }
function scopesSizeKey() { // the box, and the hint's words (a longer line may wrap and take a row from the cells)
  const box = document.getElementById("playerscopes"), hint = document.getElementById("pscopehint");
  return box ? box.clientWidth + "x" + box.clientHeight + ":" + (hint ? hint.textContent : "") : "";
}
// trackAudible for a voice whose session state may not exist yet (a song still loading)
function scopeAudible(ti) { return S.trackState[ti] ? trackAudible(ti) : true; }
function scopesStateKey() {
  return S.scope.cells.map(c => c.ti < 0 ? "mix" : (S.trackState[c.ti] && S.trackState[c.ti].muted ? "m" : "") + (scopeAudible(c.ti) ? "a" : "")).join(",");
}

// the cells: one button per voice (a tap mutes it), or one plain cell for a mixed song; the waves on one canvas over them
export function scopesRender() {
  const grid = document.getElementById("pscopegrid"), note = document.getElementById("pscopenote"), box = document.getElementById("playerscopes");
  if (!grid || !box) return;
  const voices = scopeVoices(), mix = scopeMixReason(voices);
  S.scope.key = scopesStructKey(voices);
  if (note) { note.textContent = mix || ""; note.hidden = !mix; }
  S.scope.drawn = false; // new cells: flat lines until a frame draws
  const canvas = document.getElementById("pscopecanvas");
  for (const el of [...grid.children]) if (el !== canvas) el.remove();
  S.scope.cells = [];
  const names = S.song ? laneNames(S.song) : []; // the words the lanes and Tracks use
  const list = mix ? [{ti: -1, name: "Whole song", color: voices[0].color}] : voices;
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "pscopeempty meta";
    empty.textContent = S.song ? "This song has no voices to show." : "Play a song to see its voices.";
    grid.appendChild(empty);
  }
  for (const v of list) {
    const cell = document.createElement(v.ti < 0 ? "div" : "button");
    cell.className = "pscope";
    const lbl = document.createElement("span");
    lbl.className = "pscopelbl";
    const sw = document.createElement("span");
    sw.className = "pscopesw";
    sw.style.background = v.color;
    const name = document.createElement("span");
    name.className = "pscopename";
    const said = v.ti < 0 ? v.name : names[v.ti];
    name.textContent = said;
    lbl.appendChild(sw); lbl.appendChild(name);
    cell.appendChild(lbl);
    if (v.ti >= 0) {
      cell.type = "button";
      cell.addEventListener("click", () => scopeTap(v.ti));
    } else {
      cell.setAttribute("role", "img");
      cell.setAttribute("aria-label", "Whole song's wave");
    }
    grid.appendChild(cell);
    S.scope.cells.push({ti: v.ti, name: said, color: v.color, el: cell, nameEl: name, x: 0, y: 0, w: 0, h: 0});
  }
  scopesLayout();
  scopesPaintState();
}
// sizes: the grid's columns and rows from the box, then each cell's wave rect for the canvas (on layout only, never per frame)
export function scopesLayout() {
  const grid = document.getElementById("pscopegrid"), box = document.getElementById("playerscopes"), canvas = document.getElementById("pscopecanvas");
  if (!grid || !box || !canvas) return;
  const pad = 12, cs = S.scope.cells;
  scopesHint();
  let noteH = 0;
  for (const id of ["pscopenote", "pscopehint"]) { const n = document.getElementById(id); if (n && !n.hidden) noteH += (n.offsetHeight || 0) + 8; } // + its bottom margin (css/app.css)
  const g = scopeGrid(cs.length, Math.max(1, box.clientWidth - 2 * pad), Math.max(1, box.clientHeight - 2 * pad - noteH), 8, S.player.layout === "tablet");
  if (grid.style) { grid.style.gridTemplateColumns = "repeat(" + g.cols + ", minmax(0, 1fr))"; grid.style.gridAutoRows = Math.floor(g.cellH) + "px"; }
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  if (canvas.style) canvas.style.height = "0px"; // the old size must not count in the grid's own height (it would only grow)
  const W = grid.clientWidth || 0, H = grid.scrollHeight || grid.clientHeight || 0;
  if (canvas.style) { canvas.style.width = W + "px"; canvas.style.height = H + "px"; }
  canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  S.scope.dpr = dpr;
  S.scope.size = scopesSizeKey();
  for (const c of cs) {
    const el = c.el;
    c.x = el.offsetLeft || 0; c.y = (el.offsetTop || 0) + SCOPE_LABEL_H; c.w = el.offsetWidth || 0; c.h = Math.max(0, (el.offsetHeight || 0) - SCOPE_LABEL_H - 4);
  }
  scopesDrawAll(false); // a held picture survives a rotation; new cells have none and draw flat
}
// labels, aria and dimming: a muted voice says so in words; a voice silenced by a solo elsewhere is dimmed only
export function scopesPaintState() {
  const alone = laneSolo(laneVoices());
  for (const c of S.scope.cells) {
    if (c.ti < 0) continue;
    const muted = !!(S.trackState[c.ti] && S.trackState[c.ti].muted);
    c.dim = !scopeAudible(c.ti);
    c.el.classList.toggle("muted", c.dim);
    c.el.setAttribute("aria-pressed", String(muted));
    c.nameEl.textContent = c.name + (muted ? " · muted" : c.dim ? " · silent (solo)" : c.ti === alone ? " · alone" : "");
    c.el.setAttribute("aria-label", c.name + (muted ? ", muted. Tap to unmute this voice" : c.dim ? ", silent while another voice is solo. Tap to mute" : (c.ti === alone ? ", playing alone" : "") + ". Tap to mute this voice"));
  }
  S.scope.stateKey = scopesStateKey();
}
export function scopeTap(ti) {
  playerTrackMute(ti);
  if (!S.scope.running) { // paused: a muted voice goes flat at once, as it would playing (what is heard)
    const c = S.scope.cells.find(x => x.ti === ti);
    if (c && S.trackState[ti] && S.trackState[ti].muted) c.last = null;
  }
  scopesPaintState();
  if (!S.scope.running) scopesDrawAll(false);
}
// the one line over the cells: Play first, live, or paused with the last picture; a one-mix song's reason is its own line
export function scopesHint() {
  const el = document.getElementById("pscopehint"); if (!el) return;
  if (!S.playing && S.scope.drawn && !(S.player && S.player.pausedAt)) { // stopped (back to the start), not paused: no shape is held
    S.scope.drawn = false;
    for (const c of S.scope.cells) c.last = null;
    scopesDrawAll(true);
  }
  const t = !S.scope.cells.length ? "" : S.playing ? SCOPE_HINT_LIVE : S.scope.drawn ? SCOPE_HINT_PAUSED : SCOPE_HINT_PLAY;
  if (el.textContent !== t) el.textContent = t;
  el.hidden = !t;
}

// ---- the taps

function scopesCtxOk() {
  if (!S.audio || S.audio.state === "closed") return false;
  if (typeof OfflineAudioContext !== "undefined" && S.audio instanceof OfflineAudioContext) return false; // an offline bounce: never tap it
  return true;
}
function scopeTapMake() {
  const delay = S.audio.createDelay(OUT_LATENCY_MAX_SEC);
  const an = S.audio.createAnalyser();
  an.fftSize = SCOPE_FFT;
  delay.connect(an);
  return {delay, an, srcs: [], hold: 0, lat: -1};
}
function scopeTapUnwire(tap) {
  for (const s of tap.srcs) { try { s.disconnect(tap.delay); } catch (err) { /* stop() already disconnected the old gain */ } }
  tap.srcs = [];
}
function scopeTapFree(tap) {
  if (!tap) return;
  scopeTapUnwire(tap);
  try { tap.delay.disconnect(); } catch (err) { /* already gone */ }
  try { tap.an.disconnect(); } catch (err) { /* already gone */ }
}
export function scopesTeardown() {
  S.scope.taps.forEach(scopeTapFree);
  S.scope.taps = [];
  S.scope.ctx = null;
}
// wire each cell's tap to its voice's fader (or, for a mixed song, every track's level), following stop()'s rebuilt gains
// and the output latency; a voice with no fader yet stays unwired (never trackGain(ti): that would build one)
export function scopesEnsureTaps() {
  if (!scopesCtxOk()) { scopesTeardown(); return; }
  if (S.scope.ctx && S.scope.ctx !== S.audio) scopesTeardown();
  S.scope.ctx = S.audio;
  const lat = outputLatencySec();
  S.scope.cells.forEach((c, i) => {
    const tap = S.scope.taps[i] || (S.scope.taps[i] = scopeTapMake());
    const want = c.ti >= 0 ? (S.trackGains[c.ti] ? [S.trackGains[c.ti]] : [])
      : S.trackGains.filter(Boolean).map(g => g._level || g);
    if (want.length !== tap.srcs.length || want.some((s, k) => s !== tap.srcs[k])) {
      scopeTapUnwire(tap);
      for (const s of want) { try { s.connect(tap.delay); tap.srcs.push(s); } catch (err) { /* a node of another context */ } }
      tap.hold = 0;
    }
    if (Math.abs(lat - tap.lat) > 0.01) {
      const p = tap.delay.delayTime;
      if (p.setValueAtTime) p.setValueAtTime(lat, S.audio.currentTime || 0); else p.value = lat;
      tap.lat = lat;
    }
  });
  while (S.scope.taps.length > S.scope.cells.length) scopeTapFree(S.scope.taps.pop());
}
// one read into the shared buffer: float where the browser has it, else bytes (the vm fake, old WebKit) converted
export function scopeRead(tap) {
  if (!S.scope.buf) S.scope.buf = new Float32Array(SCOPE_FFT);
  const buf = S.scope.buf;
  if (tap.an.getFloatTimeDomainData) { tap.an.getFloatTimeDomainData(buf); return buf; }
  if (!S.scope.bytes) S.scope.bytes = new Uint8Array(SCOPE_FFT);
  tap.an.getByteTimeDomainData(S.scope.bytes);
  for (let i = 0; i < SCOPE_FFT; i++) buf[i] = (S.scope.bytes[i] - 128) / 128;
  return buf;
}

// ---- drawing

function scopesCtx2d() {
  const canvas = document.getElementById("pscopecanvas");
  return canvas && canvas.getContext ? canvas.getContext("2d") : null;
}
function scopeStroke(g, c, cols, n, scale) {
  const dpr = S.scope.dpr || 1, mid = c.y + c.h / 2, amp = c.h / 2 * 0.8;
  g.globalAlpha = c.dim ? 0.35 : 1;
  g.strokeStyle = c.color;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const x = c.x + (n > 1 ? k * (c.w - 8) / (n - 1) : 0) + 4;
    const y = mid - (cols ? Math.max(-1, Math.min(1, cols[k] / scale)) : 0) * amp;
    if (k) g.lineTo(x * dpr, y * dpr); else g.moveTo(x * dpr, y * dpr);
  }
  g.stroke();
}
// every cell at once: flat lines on layout (nothing heard yet), else the last picture is left as it is; dimming redrawn
export function scopesDrawAll(flat) {
  const g = scopesCtx2d(); if (!g) return;
  const dpr = S.scope.dpr || 1;
  g.lineWidth = 1.5 * dpr; g.lineJoin = "round";
  for (const c of S.scope.cells) {
    if (!c.w || !c.h) continue;
    if (flat || !c.last) {
      g.clearRect(c.x * dpr, c.y * dpr, c.w * dpr, c.h * dpr);
      scopeStroke(g, c, null, 2, 1);
    } else {
      g.clearRect(c.x * dpr, c.y * dpr, c.w * dpr, c.h * dpr);
      scopeStroke(g, c, c.last, c.last.length, c.lastScale);
    }
  }
  g.globalAlpha = 1;
}
export function scopesFrame(ts) {
  if (!S.scope.running) return;
  S.scope.raf = requestAnimationFrame(scopesFrame); // first: one throw below cannot end the loop
  if (!S.playing) return; // stopped since the last sync: keep the last picture (stop() drops the faders; reading now would draw silence)
  if (ts !== undefined && ts - S.scope.lastT < SCOPE_FRAME_MS) return;
  S.scope.lastT = ts || 0;
  const t0 = performance.now();
  scopesEnsureTaps();
  const g = scopesCtx2d();
  const dpr = S.scope.dpr || 1;
  if (g) { g.lineWidth = 1.5 * dpr; g.lineJoin = "round"; }
  S.scope.cells.forEach((c, i) => {
    const tap = S.scope.taps[i];
    if (!tap || !c.w || !c.h) return;
    const buf = scopeRead(tap);
    const tr = scopeTrigger(buf);
    tap.hold = scopeHold(tap.hold, tr.peak || 0);
    const n = Math.max(2, Math.min(512, Math.round(c.w)));
    if (!c.last || c.last.length !== n) c.last = new Float32Array(n);
    scopeColumns(buf, tr.at, SCOPE_WIN, n, tr.mean || 0, c.last);
    c.lastScale = Math.max(tap.hold, SCOPE_FLOOR);
    c.found = tr.found;
    if (g) { g.clearRect(c.x * dpr, c.y * dpr, c.w * dpr, c.h * dpr); scopeStroke(g, c, c.last, n, c.lastScale); }
  });
  S.scope.drawn = true;
  if (g) g.globalAlpha = 1;
  const cost = performance.now() - t0;
  S.scope.cost[S.scope.frames % 600] = cost;
  S.scope.frames++;
}
// the one place that decides whether the scopes run: the view is Scopes, the page is visible, the song plays and the
// player sheet is not over it. Not running = no rAF and no taps (the last picture stays). Also lays the cells out again
// when the song or its voices change, and repaints labels when mute or solo changed elsewhere (the Tracks tab).
export function scopesSync() {
  if (!PLAYER) return;
  scopesPlace(); // a song without voices, or none, has no Scopes to show
  if (S.scope.view !== "scopes") { scopesStop(); return; }
  const voices = scopeVoices();
  scopesHint();
  if (scopesStructKey(voices) !== S.scope.key) scopesRender();
  else if (scopesSizeKey() !== S.scope.size) scopesLayout();
  else if (scopesStateKey() !== S.scope.stateKey) { scopesPaintState(); if (!S.scope.running) scopesDrawAll(false); }
  const want = !(typeof document !== "undefined" && document.hidden) && S.playing && !scopesSheetOpen();
  if (want && !S.scope.running) {
    S.scope.running = true;
    S.scope.lastT = -1e9;
    S.scope.raf = requestAnimationFrame(scopesFrame);
  } else if (!want) scopesStop();
}
export function scopesStop() {
  if (S.scope.running) { S.scope.running = false; try { cancelAnimationFrame(S.scope.raf); } catch (err) { /* no rAF here */ } }
  S.scope.raf = 0;
  if (S.scope.taps.length) scopesTeardown();
}

export function initScopes1() {
  if (!PLAYER) return;
  for (const [id, v] of [["pviewlanes", "lanes"], ["pviewgrid", "grid"], ["pviewscopes", "scopes"]]) document.getElementById(id).addEventListener("click", () => notesSetView(v));
  document.addEventListener("visibilitychange", () => scopesSync()); // hidden: stop drawing and drop the taps; shown: start again
  window.addEventListener("pagehide", () => scopesStop());
  window.addEventListener("pageshow", () => scopesSync());
  window.addEventListener("resize", () => { if (S.scope.view === "scopes") scopesSync(); }); // a rotation: the cells are laid out again
  notesSetView(notesPrefLoad(), false);
}
