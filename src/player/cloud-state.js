// src/player/cloud-state.js (layer 4) — Settings › iCloud, slice 8 (nr docs/plans/2026-12-04-icloud-sync.md §4.5): his
// loop points, Song/Effect marks, a game's sound-effects choice and the prefs that follow him, kept in step on his devices.
// The Retro shell's Cloud.state does the iCloud side: each device appends dated lines to its own state journal
// (Library/devices/<device>/state-*.jsonl, CloudSync DeviceJournal; never another device's) and reads every device's; the
// newest line per key wins (later time, then the larger line id, so every device picks the same one). Nothing is deleted:
// a value a newer one replaced stays in its device's journal.
//
// One sync (cloudStateSync): the page's own values go first (the shell writes only lines it does not have yet), then
// the winners come back and are applied. So a value of his is always in his journal before anything replaces it; a value
// whose line the shell could not write is left as it is ("waiting") until it is.
//
// Keys: pref|<name> · fx|<set id> · mark|<set id>|<source> · loop|<set id>|<source>. A game is its set id (the shell's
// Cloud.known ids: Library folder → set id), a song its file inside the game (cloudSongSrc of its draft.src), never its
// path: the same game can sit in another folder on the other device. A song with no recorded file, or two songs of one
// game with one file, is not synced.
//
// What follows him: the loop count, the fade, sound effects (Settings and each game's own), By system / A–Z, his
// Song/Effect marks, and loop points set by hand. What stays on this device: repeat and shuffle (the queue's, as the
// queue itself, Recent and the last song are), List | Grid (by the screen), folded systems, the open game page and the
// list's place.
//
// Loop points: a capture writes the song's own loop ("loop: B.Q" at the jump), and each device's capture is its own
// reading of the file — another app version can read a song a little differently, and bars are that reading's. So the
// capture's loop never travels: the first time the sync sees a song its loop is recorded as that song's base (never
// sent). A loop changed after that (by hand, or by a later reading) goes up as {loop, base}: base is the capture's
// reading it was changed from. It is applied on another device only when that
// device's song is the same reading (its loop is base, or it took a line of the same base before), never while that song
// is open, and never from a line with no date. Retro has no loop editor today: these lines come from a later version
// that has one.
//
// Bookkeeping (CLOUD_STATE_KEY through songLS: IndexedDB "nr-kv" in the Player, never localStorage, which has been full
// on his phone; device-local, never song state): per key the value last known here, its time, whether it was this
// device's own, and a loop's base (one entry per song with a loop); sets: the set ids a sync has already seen, so a value
// first seen with its game (a game that just went up) is undated, not "now".
import { S } from "../state.js";
import { songLS } from "../platform/songstore.js";
import { draftStoreKey } from "../platform/storage.js";
import { draftSetEffectUser } from "../model/album-order.js";
import { cloudName, cloudPlugin } from "./cloud.js";
import { playerGames, playerPrefsSave, playerSetPasses, playerSetFade, playerSetBySystem, playerQueueResync, playerBar, playerSheetRender } from "./player.js";

export const CLOUD_STATE_KEY = "nr-cloud-state";
export const CLOUD_STATE_SOON_MS = 2000;
// No date known (his value from before this device joined): older than any change made since.
export const CLOUD_STATE_UNDATED = 1;
// pref|<name>: get() → the text sent, def: the text of the default (a default never seen changed is not his choice and
// is not sent), set(text) → applied (false: not a value this app knows)
export const CLOUD_STATE_PREFS = {
  passes: {def: "2", get: () => S.player.passes === Infinity ? "inf" : String(S.player.passes),
    set: v => { const n = v === "inf" ? Infinity : +v; if (n !== Infinity && !(Number.isInteger(n) && n >= 1 && n <= 9)) return false; playerSetPasses(n); return true; }},
  fade: {def: "1.5", get: () => String(S.player.fade),
    set: v => { const n = +v; if (!(v !== "" && Number.isFinite(n) && n >= 0 && n <= 10)) return false; playerSetFade(n); return true; }},
  fx: {def: "skip", get: () => S.player.fx === "play" ? "play" : "skip",
    set: v => { if (v !== "skip" && v !== "play") return false; S.player.fx = v; playerPrefsSave(); return true; }},
  libby: {def: "az", get: () => S.player.bySystem ? "system" : "az",
    set: v => { if (v !== "system" && v !== "az") return false; playerSetBySystem(v === "system"); return true; }},
};
const SET_ID = /^[0-9a-f]{32}$/;

// A song's file inside its game, as both devices name it: the file's own name (no folder), made safe as the upload names
// it (cloudName), any case; the soundtrack slot kept ("alpha quest.nsf#3"). "" when the draft records none.
export function cloudSongSrc(src) {
  const s = String(src == null ? "" : src), h = s.lastIndexOf("#");
  const slot = h > 0 && /^\d+$/.test(s.slice(h + 1)) ? s.slice(h) : "";
  const file = (slot ? s.slice(0, h) : s).split(/[\\/]/).pop();
  return file ? cloudName(file).toLowerCase() + slot : "";
}
// A notes record's loop point as one text: "b1:q1>B.Q" (the jump's bar and quarter, then where it returns; a colon, as a
// quarter can be fractional), "" none, null when there is
// more than one (not one value: never synced).
export function cloudLoopOf(raw) {
  let list;
  try { list = JSON.parse(raw || "[]"); } catch (err) { return null; }
  if (!Array.isArray(list)) return null;
  const loops = list.filter(n => n && /^loop:/.test(String(n.text || "")));
  if (loops.length > 1) return null;
  if (!loops.length) return "";
  const n = loops[0];
  return (+n.b1 || 0) + ":" + (+n.q1 || 0) + ">" + String(n.text).replace(/^loop:\s*/, "").trim();
}
function loopWrite(key, loop) { // his notes stay; only the one loop note changes
  let list;
  try { list = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { return false; }
  if (!Array.isArray(list)) return false;
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)>(\S.*)$/.exec(loop);
  if (loop && !m) return false;
  const old = list.find(n => n && /^loop:/.test(String(n.text || "")));
  const out = list.filter(n => !(n && /^loop:/.test(String(n.text || ""))));
  if (m) out.push({...(old || {b2: null, q2: null}), b1: +m[1], q1: +m[2], text: "loop: " + m[3]});
  if (out.length) songLS.setItem("ff1roll-notes-" + key, JSON.stringify(out)); else songLS.removeItem("ff1roll-notes-" + key);
  return true;
}

// This device's values now: key → {v, to: where it applies}. ids: Library folder → set id (Cloud.known).
export function cloudStateLocal(ids) {
  const out = new Map(), bad = new Set();
  const add = (k, v, to) => {
    if (bad.has(k)) return;
    const e = out.get(k);
    if (!e) { out.set(k, {v, to: [to]}); return; }
    if (e.v !== v) { out.delete(k); bad.add(k); return; } // the same game twice, differing: not one value
    e.to.push(to);
  };
  for (const [name, p] of Object.entries(CLOUD_STATE_PREFS)) add("pref|" + name, p.get(), name);
  const fxGame = S.player.fxGame || {};
  for (const g of playerGames()) {
    const sid = g.local && g.folder && ids && ids[g.folder];
    if (!sid || !SET_ID.test(sid)) continue;
    const gid = "loc:" + g.folder, own = fxGame[gid];
    add("fx|" + sid, own === "skip" || own === "play" ? own : null, gid);
    const songs = new Map();
    for (const [, key] of g.songs.concat(g.effects || [])) {
      let d = null;
      try { d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { d = null; }
      const src = cloudSongSrc(d && d.src);
      if (!src) continue;
      songs.set(src, songs.has(src) ? null : {key, d}); // one file, two songs: neither
    }
    for (const [src, s] of songs) {
      if (!s) continue;
      add("mark|" + sid + "|" + src, s.d.effectUser === true ? "effect" : s.d.effectUser === false ? "song" : null, s.key);
      const loop = cloudLoopOf(songLS.getItem("ff1roll-notes-" + s.key));
      if (loop != null) add("loop|" + sid + "|" + src, loop, s.key);
    }
  }
  return out;
}

const kindOf = k => k.slice(0, k.indexOf("|"));
const loopValue = (loop, base) => JSON.stringify({loop, base});
function bookLoad() {
  try {
    const b = JSON.parse(songLS.getItem(CLOUD_STATE_KEY) || "null");
    if (b && b.v === 1 && b.keys && typeof b.keys === "object") { if (!b.sets || typeof b.sets !== "object") b.sets = {}; return b; }
  } catch (err) { /* damaged: start again */ }
  return null;
}
function bookSave(b) { try { songLS.setItem(CLOUD_STATE_KEY, JSON.stringify(b)); } catch (err) { /* full or private: worked out again next time */ } }
const setOf = k => k.split("|")[1];

// What to send (pure): every value of this device's own with a date — changes since the last sync stamped now, his values
// from before this device joined stamped CLOUD_STATE_UNDATED. Sent again each time (the shell writes a line once), so
// iCloud data deleted in Settings is written again. book: the bookkeeping (changed in place); joined: an earlier sync ran.
export function cloudStatePlan(local, book, now, joined) {
  const send = [], sets = book.sets || (book.sets = {});
  for (const k of Object.keys(book.keys)) if (!local.has(k) && kindOf(k) !== "pref") delete book.keys[k]; // its game left: a return starts afresh
  const here = new Set([...local.keys()].filter(k => kindOf(k) !== "pref").map(setOf));
  for (const sid of Object.keys(sets)) if (!here.has(sid)) delete sets[sid];
  for (const [k, {v: cur}] of local) {
    const kind = kindOf(k), b = book.keys[k];
    // dated only when this device had already synced and (for a game's value) had already seen the game: a value first
    // seen as its game went up is from before, and must not beat a dated change on the other device
    const dated = joined && (kind === "pref" || !!sets[setOf(k)]);
    if (!b) {
      if (kind === "loop") { if (cur != null) book.keys[k] = {v: cur, at: 0, own: false, base: cur}; continue; } // the capture's own reading: its base, never sent
      if (cur == null) continue;
      if (kind === "pref" && cur === CLOUD_STATE_PREFS[k.slice(5)].def) { book.keys[k] = {v: cur, at: 0, own: true}; continue; }
      book.keys[k] = {v: cur, at: dated ? now : CLOUD_STATE_UNDATED, own: true};
    } else if (b.v !== cur) {
      if (cur == null && kind === "mark") continue; // a mark is never taken off by hand: its song went (a replace) — nothing to say
      book.keys[k] = {v: cur, at: dated ? Math.max(now, (b.at || 0) + 1) : Math.max(CLOUD_STATE_UNDATED, b.at || 0), own: true, ...(kind === "loop" ? {base: b.base} : {})};
    }
    const e = book.keys[k];
    if (e.own && e.at >= CLOUD_STATE_UNDATED) send.push({key: k, value: kind === "loop" ? loopValue(e.v, e.base) : e.v, at: e.at});
  }
  for (const sid of here) sets[sid] = 1;
  return send;
}

// What to apply (pure): each winner that differs from this device's value, unless that value is his own and not yet in
// his journal (waiting), a loop of another reading (kept), or a loop on the open song (waiting). → [{key, v, to}]
export function cloudStateDecide(local, book, ans, openKey) {
  const apply = [];
  let kept = 0, waiting = 0;
  const own = (ans && ans.own) || {};
  for (const [k, w] of Object.entries((ans && ans.winners) || {})) {
    const l = local.get(k);
    if (!l || !w) continue;
    const kind = kindOf(k), b = book.keys[k], cur = l.v;
    if (b && w.at < b.at && !(b.own && b.v === cur && b.at >= CLOUD_STATE_UNDATED)) continue; // older than what this device already has (a journal file not down yet): never back
    let v = w.value == null ? null : String(w.value);
    let base;
    if (kind === "loop") {
      if (!(w.at >= CLOUD_STATE_UNDATED)) continue; // a dateless line is a capture's reading, logged: never applied
      let p = null;
      try { p = JSON.parse(v); } catch (err) { p = null; }
      if (!p || typeof p.loop !== "string" || typeof p.base !== "string") continue;
      v = p.loop; base = b ? b.base : cur;
      if (v === cur) { if (!b || b.v !== cur) book.keys[k] = {v: cur, at: w.at, own: !!w.mine, base: b ? b.base : p.base}; continue; }
      if (p.base !== base) { kept++; continue; }
    } else {
      if (v === cur) { if (!b || b.v !== cur) book.keys[k] = {v: cur, at: w.at, own: !!w.mine}; continue; }
      if (kind === "mark" && v !== "song" && v !== "effect") continue;
      if (kind === "fx" && v !== null && v !== "skip" && v !== "play") continue;
      if (kind === "pref" && (v == null || !CLOUD_STATE_PREFS[k.slice(5)])) continue;
    }
    if (b && b.own && b.v === cur && b.at >= CLOUD_STATE_UNDATED) {
      const o = own[k], ov = o ? (o.value == null ? null : o.value) : undefined;
      const same = o && (kind === "loop" ? ov === loopValue(b.v, b.base) : ov === b.v);
      if (same && o.at !== b.at) b.at = o.at; // his value is in the journal under another time (bookkeeping lost): that line is the one
      if (!same) {
        if (o && o.at >= b.at) b.at = o.at + 1; // his own older line holds another value: the next send must be his newest
        waiting++; continue; // his, and not in his journal yet: never replaced
      }
      if (w.at < b.at) continue;
    }
    if (kind === "loop" && openKey && l.to.includes(openKey)) { waiting++; continue; }
    apply.push({key: k, v, to: l.to, at: w.at, mine: !!w.mine, base});
  }
  return {apply, kept, waiting};
}

function applyOne(a) {
  const kind = kindOf(a.key);
  if (kind === "pref") return CLOUD_STATE_PREFS[a.key.slice(5)].set(a.v);
  if (kind === "fx") {
    const m = S.player.fxGame || (S.player.fxGame = {});
    for (const gid of a.to) { if (a.v == null) delete m[gid]; else m[gid] = a.v; }
    playerPrefsSave();
    return true;
  }
  if (kind === "mark") return a.to.map(key => draftSetEffectUser(key, a.v === "effect")).every(Boolean);
  if (kind === "loop") return a.to.map(key => loopWrite(key, a.v)).every(Boolean);
  return false;
}

// One sync. null: nothing ran (no shell, switch off, the Library not read yet, or one already running — it runs again).
export async function cloudStateSync() {
  const p = cloudPlugin(), c = S.cloud;
  if (!p || typeof p.state !== "function" || typeof p.known !== "function" || !songLS.ready()) return null;
  if (!(c.status && c.status.on && c.status.state === "ready")) return null; // off or iCloud away: the shell is not asked
  if (c.stateBusy) { c.stateAgain = true; return null; }
  c.stateBusy = true;
  try {
    const k = await p.known({clean: false});
    const ids = (k && k.ids && typeof k.ids === "object") ? k.ids : {};
    const local = cloudStateLocal(ids);
    const prior = bookLoad(), book = prior || {v: 1, keys: {}};
    const send = cloudStatePlan(local, book, Date.now(), !!prior);
    const ans = await p.state({lines: send});
    if (!ans || !ans.on) return null; // off or iCloud away: nothing recorded, the next sync starts from the same place
    const d = cloudStateDecide(local, book, ans, S.songKey || null);
    // a change of his made while the shell answered is not in his journal yet: nothing replaces it; the next sync sends it
    const now2 = cloudStateLocal(ids);
    const moved = a => { const x = now2.get(a.key), y = local.get(a.key); return !x || !y || x.v !== y.v; };
    if (d.apply.some(moved)) { d.apply = d.apply.filter(a => !moved(a)); c.stateAgain = true; }
    let applied = 0;
    c.stateApplying = true;
    try {
      for (const a of d.apply) {
        let ok = false;
        try { ok = applyOne(a); } catch (err) { ok = false; }
        if (!ok) continue;
        applied++;
        book.keys[a.key] = {v: a.v, at: a.at, own: a.mine, ...(kindOf(a.key) === "loop" ? {base: a.base} : {})};
      }
    } finally { c.stateApplying = false; }
    bookSave(book);
    c.statePrefs = cloudStatePrefsSig();
    const last = c.stateLast || {applied: 0};
    c.stateLast = {applied: last.applied + applied, kept: d.kept, waiting: d.waiting, sent: send.length, written: +ans.written || 0, at: Date.now()};
    if (applied) {
      playerQueueResync();
      if (typeof document !== "undefined" && document.getElementById("playersheet") && document.getElementById("playersheet").classList.contains("on")) playerSheetRender();
      playerBar();
    }
    return c.stateLast;
  } catch (err) {
    c.pageError = "settings and marks could not be compared with iCloud: " + (err && err.message || err);
    return null;
  } finally {
    c.stateBusy = false;
    if (c.stateAgain) { c.stateAgain = false; cloudStateSoon(); }
  }
}
export function cloudStatePrefsSig() { return Object.values(CLOUD_STATE_PREFS).map(p => p.get()).join("|") + "|" + JSON.stringify(S.player.fxGame || {}); }
// After a change of his (a pref that follows him, a game's sound effects, a mark), on a wake, a game come in, and each
// minute: one sync CLOUD_STATE_SOON_MS later. prefs: called from playerPrefsSave, which also saves the screen prefs —
// only a change of the ones that follow him counts. Never while a sync applies its own changes.
export function cloudStateSoon(prefs) {
  const c = S.cloud;
  if (!cloudPlugin() || c.stateApplying || !(c.status && c.status.on && c.status.state === "ready")) return;
  if (prefs) { const sig = cloudStatePrefsSig(); if (sig === c.statePrefs) return; c.statePrefs = sig; }
  if (c.stateTimer) return;
  c.stateTimer = setTimeout(() => { c.stateTimer = 0; cloudStateSync(); }, CLOUD_STATE_SOON_MS);
}
// the page's lines under the shell's report: counts only
export function cloudStateReport(l) {
  if (!l) return "settings, marks and loop points: not compared on this launch";
  return "settings, marks and loop points: " + l.applied + " taken from your other devices this launch, " + l.kept + " loop points left as they were (another reading of the song), " + l.waiting + " waiting";
}
