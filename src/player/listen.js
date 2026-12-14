// src/player/listen.js (layer 4) — the Retro Player's listening time and plays (docs/plans/2026-12-14-retro-listening.md,
// Josh #568: "Track how long you've listened to certain songs and albums"). Per song, on this device only: seconds
// listened, plays, last played. A game's numbers are its tracks' sums (player.js draws them).
//
// Counted only while the song really rolls: S.playing, a song open, master volume above 0, measured on the audio clock
// (S.audio.currentTime) — a pause, a play still loading its voices, a suspended context or a seek's gap add nothing, and
// a timer throttled under the lock screen still adds the real time. Speed does not scale it.
//
// Store: one key, LISTEN_KEY, through songLS (KV_NAMES): IndexedDB "nr-kv" in the Player, never localStorage (full on
// his phone). Keyed by the song's path, the id Recent uses. Nothing is written before the stored copy has been read
// (a write then would replace it): time heard earlier waits in S.listen.early and is added in when it loads.
import { S } from "../state.js";
import { songLS, kvOpen } from "../platform/songstore.js";

export const LISTEN_KEY = "nr-listen";
export const LISTEN_PLAY_SEC = 30; // a play counts at 30 s, or half the song when that is shorter
export const LISTEN_TOP_START_SEC = 1; // a play started this close to the song's top after the listen counted is a new listen
export const LISTEN_MAX_STEP_SEC = 600; // one tick never adds more than this (a clock that jumps never adds hours)
export const LISTEN_SAVE_MS = 20000;

// ---- the rows: path → [seconds, plays, lastMs]
export function listenRows() { if (!S.listen.rows) listenLoad(); return S.listen.rows || S.listen.early; } // the first read after the store answers loads it (review R1)
export function listenRow(path) { const r = listenRows()[path]; return r ? {sec: r[0], plays: r[1], last: r[2]} : null; }
function listenAdd(rows, path, sec, plays, at) {
  const r = rows[path] || (rows[path] = [0, 0, 0]);
  r[0] += sec; r[1] += plays; if (at > r[2]) r[2] = at; // seconds unrounded in memory: each tick's remainder is kept (rounded where written, listenSave)
}
export function listenParse(text) { // → {path: [sec, plays, last]} of the well-formed rows only
  const out = {};
  try {
    const j = JSON.parse(text || "null");
    const songs = j && typeof j === "object" && j.songs && typeof j.songs === "object" ? j.songs : {};
    for (const [p, r] of Object.entries(songs)) {
      if (!Array.isArray(r)) continue;
      const sec = +r[0], plays = +r[1], last = +r[2];
      if (Number.isFinite(sec) && sec >= 0) out[p] = [sec, Number.isFinite(plays) && plays >= 0 ? Math.floor(plays) : 0, Number.isFinite(last) && last > 0 ? last : 0];
    }
  } catch (err) { /* damaged: starts empty (the old text stays until the next write) */ }
  return out;
}
export function listenLoad() {
  const L = S.listen;
  if (L.rows) return;
  if (!songLS.ready()) return; // "not known yet": nothing may be written over it
  let text = null;
  try { text = songLS.getItem(LISTEN_KEY); } catch (err) { /* private mode */ }
  const rows = listenParse(text);
  for (const [p, r] of Object.entries(L.early)) listenAdd(rows, p, r[0], r[1], r[2]);
  const had = Object.keys(L.early).length > 0;
  L.early = {}; L.rows = rows;
  if (had) listenSave(true);
}
export function listenSave(force) {
  const L = S.listen;
  if (!L.rows || !L.dirty) return false;
  const now = Date.now();
  if (!force && now - L.lastSave < LISTEN_SAVE_MS) return false;
  L.lastSave = now; L.dirty = false;
  const songs = {}; for (const [p, r] of Object.entries(L.rows)) songs[p] = [Math.round(r[0] * 10) / 10, r[1], r[2]];
  try { songLS.setItem(LISTEN_KEY, JSON.stringify({v: 1, songs})); } catch (err) { L.dirty = true; return false; }
  return true;
}

// ---- the tick: snap = {playing, path, t0, offset, clock, vol, len} — the transport as the Player's 500 ms tick sees it
export function listenSnap(len) { // len: the song's length in seconds (player.js playerSongLen), 0 = not known
  return {playing: !!S.playing && !!S.currentPath && !!S.audio, path: S.currentPath || "", t0: S.playT0, offset: S.playOffset || 0,
    clock: S.audio ? S.audio.currentTime : 0, vol: S.masterVol, len: +len || 0, now: Date.now()};
}
export function listenTick(snap) {
  const L = S.listen, was = L.cur;
  const rolling = snap.playing && snap.vol > 0;
  if (!rolling) {
    if (was && was.rolling) { was.rolling = false; listenSave(true); } // a pause or a stop: written now
    if (was && was.path !== snap.path) L.cur = null;
    return 0;
  }
  let cur = was;
  if (!cur || cur.path !== snap.path) { // another song: a new listen (the last one's numbers go to the store)
    if (cur) listenSave(true);
    cur = L.cur = {path: snap.path, t0: snap.t0, clock: snap.t0, heard: 0, counted: false, rolling: true};
  } else if (cur.t0 !== snap.t0) { // a new play of the same song: counts from its own start
    if (cur.counted && snap.offset < LISTEN_TOP_START_SEC) { cur.heard = 0; cur.counted = false; } // repeat one, ⏮ restart, a seek to the top
    cur.t0 = snap.t0; cur.clock = snap.t0;
  } else if (!cur.rolling) cur.clock = Math.max(cur.clock, snap.clock); // rolling again without a new play: never the paused gap
  cur.rolling = true;
  const from = Math.max(cur.clock, snap.t0);
  const step = Math.min(LISTEN_MAX_STEP_SEC, Math.max(0, snap.clock - from));
  cur.clock = Math.max(cur.clock, snap.clock);
  if (!step) return 0;
  cur.heard += step;
  const need = snap.len > 0 ? Math.min(LISTEN_PLAY_SEC, snap.len / 2) : LISTEN_PLAY_SEC;
  let plays = 0;
  if (!cur.counted && cur.heard >= need) { cur.counted = true; plays = 1; }
  listenAdd(listenRows(), snap.path, step, plays, snap.now);
  L.dirty = true;
  if (plays) listenSave(true); else listenSave(false);
  return step;
}

// ---- reading it
export function listenLoaded() { if (!S.listen.rows) listenLoad(); return !!S.listen.rows; } // a reset waits for this: before it the load would add the stored numbers back (review R2)
export function listenOf(paths) { // → {sec, plays, last} summed over the paths
  const rows = listenRows();
  let sec = 0, plays = 0, last = 0;
  for (const p of paths) { const r = rows[p]; if (!r) continue; sec += r[0]; plays += r[1]; if (r[2] > last) last = r[2]; }
  return {sec: Math.round(sec * 10) / 10, plays, last};
}
export function listenFmt(sec) { // 45 s · 12 min · 3 h 12 min
  sec = Math.max(0, Math.floor(+sec || 0));
  if (sec < 60) return sec + " s";
  const min = Math.floor(sec / 60);
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return h + " h" + (m ? " " + m + " min" : "");
}
export function listenPlaysWord(n) { return n + (n === 1 ? " play" : " plays"); }
export function listenWhen(ms, now = Date.now()) { // today · yesterday · the short local date
  if (!(ms > 0)) return "";
  const day = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((day(now) - day(ms)) / 86400e3);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return new Date(ms).toLocaleDateString(undefined, {month: "short", day: "numeric", year: new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric"});
}
export function listenLine(n) { return n && n.sec > 0 ? listenFmt(n.sec) + " · " + listenPlaysWord(n.plays) : ""; } // "12 min · 5 plays"
export function listenTotal() { return listenOf(Object.keys(listenRows())); }
// games → [{g, sec, plays, last}] most time first (ties: A–Z as given), games never heard left out
export function listenTopGames(games) {
  return games.map(g => ({g, ...listenOf(g.all.map(([, p]) => p))})).filter(x => x.sec > 0).sort((a, b) => b.sec - a.sec);
}
// games → [{g, title, path, sec, plays, last}] most time first; every track of the Library heard at least once
export function listenTopSongs(games) {
  const rows = listenRows(), out = [];
  for (const g of games) for (const [title, path] of g.all) { const r = rows[path]; if (r && r[0] > 0) out.push({g, title, path, sec: r[0], plays: r[1], last: r[2]}); }
  return out.sort((a, b) => b.sec - a.sec);
}
// a game's tracks ranked by time, ties in game order (the list given is game order)
export function listenRanked(list) {
  const rows = listenRows();
  return list.map((s, i) => ({s, i, sec: rows[s[1]] ? rows[s[1]][0] : 0})).sort((a, b) => b.sec - a.sec || a.i - b.i).map(x => x.s);
}
// paths: those songs' rows go; null: every row. The listen in progress starts again from zero.
export function listenReset(paths) {
  const L = S.listen;
  const rows = listenRows();
  if (paths === null) { for (const k of Object.keys(rows)) delete rows[k]; }
  else for (const p of paths) delete rows[p];
  if (L.cur && (paths === null || paths.includes(L.cur.path))) { L.cur.heard = 0; L.cur.counted = false; }
  L.dirty = true;
  if (L.rows) listenSave(true);
}

export function initListen1() {
  kvOpen().then(listenLoad, () => {}).then(() => { if (!S.listen.rows) listenLoad(); });
  const hide = () => { listenSave(true); try { songLS.flush(); } catch (err) { /* off */ } };
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") hide(); });
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", hide);
}
