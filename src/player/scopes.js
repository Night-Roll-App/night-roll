// src/player/scopes.js (layer 4) — the Retro Player's Scopes view (retro-player#16,
// docs/plans/2026-12-21-retro-scope.md): one oscilloscope per voice, in the voice's track colour, drawn live while it
// plays. Every device shows one wide row per voice, stacked: the voices, their order, their heights and the scroll are the
// lanes' own (./lanes.js), so a voice stays where it is when the choice changes (to-do #3232). The samples come from an AnalyserNode tap on each track's fader (S.trackGains[ti]) behind a
// DelayNode set to the playhead's output latency (transport.js outputLatencySec), so a wave shows what the ear hears
// now, Bluetooth included. Every source of a voice (console render, stream chunk, synth fallback) meets at that
// fader, so built-in .mid songs, whole renders and streamed songs all draw the same way. No audio-thread code: two
// native nodes per voice, built only while the view shows and the song plays, gone otherwise (AC5).
// A tap on a row mutes or unmutes that voice (player.js playerTrackMute). The choice of view, Lanes, Note grid or Scopes,
// is this device's (localStorage nr-player-notes), never the song's. Everything here is a no-op outside the player edition.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { trackAudible } from "../audio/engine.js";
import { outputLatencySec, OUT_LATENCY_MAX_SEC } from "../audio/transport.js";
import { playerTrackMute } from "./player.js";
import { laneHeight, laneSolo, laneVoices, lanesBar, lanesSongTop, lanesSync, scopesPlace, NOTES_VIEW_KEY } from "./lanes.js";

export const SCOPE_PT_SEC = 0.00008; // a point across is this much time on every device (a phone upright 31 ms, an iPad 95 to 109): a wide row shows more waves, not wider ones
export const SCOPE_SEEK_SEC = 0.05; // the wave read before the drawn window, to find its rising edge in: a whole turn of 20 Hz
export const SCOPE_WAVE_MAX = 160; // a wave is never drawn taller than this, however tall its row
export const SCOPE_HYST = 0.1, SCOPE_SILENCE = 0.002;
export const SCOPE_RELEASE = 0.97, SCOPE_FLOOR = 0.02; // peak hold per drawn frame (about 1 s to a third); the quietest wave drawn full size
export const SCOPE_FRAME_MS = 33; // 30 frames a second, as the Mixer's meters
export const SCOPE_VIEW_OLD_KEY = "nr-player-view"; // "scopes" from when Scopes was a switch of its own; read once, then gone
// the hint in the line over the notes, where the lanes have theirs: about as long as theirs, so that where it wraps
// (larger text) it takes the same lines and the rows do not move
export const SCOPE_HINT_PLAY = "Press Play to see the waves.";
export const SCOPE_HINT_LIVE = "Tap a voice to mute it.";
export const SCOPE_HINT_PAUSED = "Paused. Tap a voice to mute it.";
export const SCOPE_HINT_MIX = "This song is one recording.";
export const SCOPE_MIX_REASON = "One wave for the whole song: it is kept as a single mixed recording, so its voices cannot be shown apart.";

// ---- pure parts (no DOM, no S): tests/scopes.test.mjs

// The steady trigger: the first rising zero crossing (against the window's mean, so a wave with a DC offset still
// triggers) after the wave has gone below -hyst·peak, so noise near zero does not fire it. → {at, found}: the window to
// draw is buf[at .. at + win). No crossing (silence, noise, a wave slower than the buffer): the newest window, free-running.
export function scopeTrigger(buf, win, hyst = SCOPE_HYST) {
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
// how much of the wave a row w points wide shows, and how much to read for it: {win, fft} in samples
export function scopeSpan(w, rate) {
  const win = Math.max(64, Math.round(w * SCOPE_PT_SEC * rate)), need = win + SCOPE_SEEK_SEC * rate;
  let fft = 2048;
  while (fft < need && fft < 32768) fft *= 2; // 32768: an AnalyserNode's most
  return {win: Math.min(win, fft), fft};
}
// where the wave stands in a row h tall under a label that ends at `label`: the rest of the row, but never over
// SCOPE_WAVE_MAX, in its middle; at the largest text the label may not take more than half of a low row
export function scopeWaveBox(h, label) {
  const top = Math.min(label, h * 0.45), room = Math.max(0, h - top - 4), wave = Math.min(SCOPE_WAVE_MAX, room);
  return {y: top + (room - wave) / 2, h: wave};
}
// the one row of a song kept as one recording: a row, not the whole screen
export function scopeMixHeight(h) { return Math.max(56, Math.min(220, Math.round(h * 0.6))); }

// ---- which voices

// the lanes' own voices, so both have the same rows in the same order; a "voiceN kit" is in voiceN's row
export function scopeVoices() { return laneVoices(); }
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
function scopesStructKey(voices) { return [S.songKey, ...voices.map(v => v.tis.join("+") + ":" + v.name + ":" + v.color)].join("|"); }
function scopesSizeKey() { // the box, and the label (the text size)
  const box = document.getElementById("playerscopes"), c = S.scope.cells[0];
  return box ? box.clientWidth + "x" + box.clientHeight + ":" + (c ? c.lblEl.offsetHeight : "") : "";
}
// trackAudible for a voice whose session state may not exist yet (a song still loading)
function scopeAudible(c) { return c.tis.some(ti => S.trackState[ti] ? trackAudible(ti) : true); }
function scopeMuted(c) { return c.tis.every(ti => S.trackState[ti] && S.trackState[ti].muted); }
function scopesStateKey() {
  return S.scope.cells.map(c => c.ti < 0 ? "mix" : (scopeMuted(c) ? "m" : "") + (scopeAudible(c) ? "a" : "")).join(",");
}

// the rows: one button per voice (a tap mutes it), or one plain row for a mixed song; the waves on one canvas over them
export function scopesRender() {
  const grid = document.getElementById("pscopegrid"), note = document.getElementById("pscopenote"), box = document.getElementById("playerscopes");
  if (!grid || !box) return;
  const voices = scopeVoices(), mix = scopeMixReason(voices);
  S.scope.key = scopesStructKey(voices);
  if (note) { note.textContent = mix || ""; note.hidden = !mix; }
  box.classList.toggle("mix", !!mix);
  S.scope.drawn = false; // new cells: flat lines until a frame draws
  const canvas = document.getElementById("pscopecanvas");
  for (const el of [...grid.children]) if (el !== canvas) el.remove();
  S.scope.cells = [];
  const list = mix ? [{ti: -1, tis: [], name: "Whole song", color: voices[0].color}] : voices;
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
    name.textContent = v.name;
    const state = document.createElement("span");
    state.className = "pscopestate";
    lbl.appendChild(sw); lbl.appendChild(name); lbl.appendChild(state);
    cell.appendChild(lbl);
    if (v.ti >= 0) {
      cell.type = "button";
      cell.addEventListener("click", () => scopeTap(v.ti));
    } else {
      cell.setAttribute("role", "img");
      cell.setAttribute("aria-label", "Whole song's wave");
    }
    grid.appendChild(cell);
    S.scope.cells.push({ti: v.ti, tis: v.tis, name: v.name, color: v.color, el: cell, lblEl: lbl, stateEl: state, top: 0, rowH: 0, x: 0, y: 0, w: 0, h: 0});
  }
  lanesSongTop();
  scopesLayout();
  box.scrollTop = S.lanes.top; // where the lanes were scrolled to
  scopesPaintState();
}
// sizes: the rows' height from the box, as the lanes', then each row's wave rect for the canvas (on layout only, never per frame)
export function scopesLayout() {
  const grid = document.getElementById("pscopegrid"), box = document.getElementById("playerscopes"), canvas = document.getElementById("pscopecanvas");
  if (!grid || !box || !canvas) return;
  const cs = S.scope.cells;
  scopesHint(); // first: a hint that wraps makes the box lower
  const vh = S.scope.vh = box.clientHeight || 0;
  grid.style.setProperty("--plane", (cs.length && cs[0].ti < 0 ? scopeMixHeight(vh) : laneHeight(cs.length, vh)) + "px");
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  const W = grid.clientWidth || 0, H = grid.clientHeight || 0; // not scrollHeight: it counts the canvas's old height
  if (canvas.style) { canvas.style.width = W + "px"; canvas.style.height = H + "px"; }
  canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  S.scope.dpr = dpr;
  S.scope.size = scopesSizeKey();
  for (const c of cs) {
    c.top = c.el.offsetTop || 0; c.rowH = c.el.offsetHeight || 0;
    const wave = scopeWaveBox(c.rowH, (c.lblEl.offsetTop || 0) + (c.lblEl.offsetHeight || 0));
    c.x = 0; c.y = c.top + wave.y; c.w = c.el.offsetWidth || 0; c.h = wave.h;
  }
  scopesDrawAll(false); // a held picture survives a rotation; new cells have none and draw flat
}
// labels, aria and dimming: a muted voice says so in words; a voice silenced by a solo elsewhere is dimmed only
export function scopesPaintState() {
  const alone = laneSolo(laneVoices());
  for (const c of S.scope.cells) {
    if (c.ti < 0) continue;
    const muted = scopeMuted(c);
    c.dim = !scopeAudible(c);
    c.el.classList.toggle("muted", c.dim);
    c.el.classList.toggle("on", c.ti === alone);
    c.el.setAttribute("aria-pressed", String(muted));
    c.stateEl.textContent = muted ? "· muted" : c.dim ? "· silent (solo)" : c.ti === alone ? "· alone" : "";
    c.el.setAttribute("aria-label", c.name + (muted ? ", muted. Tap to unmute this voice" : c.dim ? ", silent while another voice is solo. Tap to mute" : (c.ti === alone ? ", playing alone" : "") + ". Tap to mute this voice"));
  }
  S.scope.stateKey = scopesStateKey();
}
export function scopeTap(ti) {
  const c = S.scope.cells.find(x => x.ti === ti); if (!c) return;
  const was = scopeMuted(c);
  for (const t of c.tis) if (!!(S.trackState[t] && S.trackState[t].muted) === was) playerTrackMute(t); // a voice and its drum hits together
  if (!S.scope.running && !was) c.last = null; // paused: a muted voice goes flat at once, as it would playing (what is heard)
  scopesPaintState();
  if (!S.scope.running) scopesDrawAll(false);
}
// the hint in the line over the notes (lanes.js lanesBar shows it): Play first, live, or paused with the last picture
export function scopesHint() {
  if (!S.playing && S.scope.drawn && !(S.player && S.player.pausedAt)) { // stopped (back to the start), not paused: no shape is held
    S.scope.drawn = false;
    for (const c of S.scope.cells) c.last = null;
    scopesDrawAll(true);
  }
  const cs = S.scope.cells;
  S.scope.hint = !cs.length ? "" : cs[0].ti < 0 ? SCOPE_HINT_MIX : S.playing ? SCOPE_HINT_LIVE : S.scope.drawn ? SCOPE_HINT_PAUSED : SCOPE_HINT_PLAY;
  lanesBar();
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
  an.fftSize = S.scope.fft;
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
  Object.assign(S.scope, scopeSpan(S.scope.cells.length ? S.scope.cells[0].w : 0, S.audio.sampleRate || 48000)); // every row is as wide
  S.scope.cells.forEach((c, i) => {
    const tap = S.scope.taps[i] || (S.scope.taps[i] = scopeTapMake());
    if (tap.an.fftSize !== S.scope.fft) tap.an.fftSize = S.scope.fft; // turned, or half a screen
    const want = c.ti >= 0 ? c.tis.map(ti => S.trackGains[ti]).filter(Boolean)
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
  const n = S.scope.fft;
  if (!S.scope.buf || S.scope.buf.length !== n) S.scope.buf = new Float32Array(n);
  const buf = S.scope.buf;
  if (tap.an.getFloatTimeDomainData) { tap.an.getFloatTimeDomainData(buf); return buf; }
  if (!S.scope.bytes || S.scope.bytes.length !== n) S.scope.bytes = new Uint8Array(n);
  tap.an.getByteTimeDomainData(S.scope.bytes);
  for (let i = 0; i < n; i++) buf[i] = (S.scope.bytes[i] - 128) / 128;
  return buf;
}

// ---- drawing

function scopesCtx2d() {
  const canvas = document.getElementById("pscopecanvas");
  return canvas && canvas.getContext ? canvas.getContext("2d") : null;
}
function scopeStroke(g, c, cols, n, scale) {
  const dpr = S.scope.dpr || 1, mid = c.y + c.h / 2, amp = Math.max(0, c.h / 2 - 2);
  g.globalAlpha = c.dim ? 0.35 : 1;
  g.strokeStyle = c.color;
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const x = c.x + (n > 1 ? k * c.w / (n - 1) : 0);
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
  // only the rows in sight are drawn. Of the others one is read each frame, so a row scrolled to, playing or paused, has a picture
  const from = S.lanes.top, to = from + S.scope.vh, sees = c => c.top + c.rowH >= from && c.top <= to;
  const out = S.scope.cells.filter(c => !sees(c)), next = out[S.scope.frames % (out.length || 1)];
  S.scope.cells.forEach((c, i) => {
    const tap = S.scope.taps[i], seen = sees(c);
    if (!tap || !c.w || !c.h || !seen && c !== next) return;
    const buf = scopeRead(tap);
    const tr = scopeTrigger(buf, S.scope.win);
    tap.hold = scopeHold(tap.hold, tr.peak || 0);
    const n = Math.max(2, Math.min(2048, Math.round(c.w)));
    if (!c.last || c.last.length !== n) c.last = new Float32Array(n);
    scopeColumns(buf, tr.at, S.scope.win, n, tr.mean || 0, c.last);
    c.lastScale = Math.max(tap.hold, SCOPE_FLOOR);
    c.found = tr.found;
    if (g && seen) { g.clearRect(c.x * dpr, c.y * dpr, c.w * dpr, c.h * dpr); scopeStroke(g, c, c.last, n, c.lastScale); }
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
  if (S.scope.running) {
    S.scope.running = false;
    try { cancelAnimationFrame(S.scope.raf); } catch (err) { /* no rAF here */ }
    if (S.scope.drawn) scopesDrawAll(false); // the rows out of sight too: paused, a scroll finds each one's picture
  }
  S.scope.raf = 0;
  if (S.scope.taps.length) scopesTeardown();
}

export function initScopes1() {
  if (!PLAYER) return;
  for (const [id, v] of [["pviewlanes", "lanes"], ["pviewgrid", "grid"], ["pviewscopes", "scopes"]]) document.getElementById(id).addEventListener("click", () => notesSetView(v));
  document.addEventListener("visibilitychange", () => scopesSync()); // hidden: stop drawing and drop the taps; shown: start again
  window.addEventListener("pagehide", () => scopesStop());
  window.addEventListener("pageshow", () => scopesSync());
  window.addEventListener("resize", () => { if (S.scope.view === "scopes") scopesSync(); }); // a rotation: the rows are laid out again
  const box = document.getElementById("playerscopes");
  box.addEventListener("scroll", () => { if (!box.hidden) S.lanes.top = box.scrollTop; }, {passive: true}); // one place in the voices for Lanes and Scopes
  notesSetView(notesPrefLoad(), false);
}
