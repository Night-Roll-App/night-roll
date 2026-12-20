// src/player/lists.js (layer 4, no DOM) — the Retro Player's favorites and playlists (retro-player#14,
// docs/plans/2026-12-21-retro-playlists.md): the model and the store. The screens are player.js's.
//
// A song is its path, the id the queue, Recent and the listening rows use. Titles and games are never stored: they are
// looked up on every draw (listsResolve), so a renamed or re-imported song shows its current title. An entry whose song
// is not in the Library now stays in the store, hidden (not listed, counted or queued), and is back when the song is.
//
// Store: one key, LISTS_KEY, through songLS (KV_NAMES): IndexedDB "nr-kv" in the Player, never localStorage. Device
// only (no iCloud). Nothing is written before the stored copy has been read (a write then would replace it): a change
// made earlier waits in S.lists.early as its RESULT (on / off, add / remove, never a flip — before the load every
// heart reads off, and a replayed toggle would take a stored favorite out) and is replayed onto it when it loads.
import { S } from "../state.js";
import { songLS, kvOpen } from "../platform/songstore.js";

export const LISTS_KEY = "nr-lists";
export const LIST_NAME_MAX = 60;

function listsEmpty() { return {v: 1, fav: [], lists: []}; }
const strList = a => Array.isArray(a) ? [...new Set(a.filter(p => typeof p === "string" && p))] : []; // a song once per list
export function listsParse(text) { // → {v, fav, lists} of the well-formed parts only
  const out = listsEmpty();
  try {
    const j = JSON.parse(text || "null");
    if (!j || typeof j !== "object") return out;
    out.fav = strList(j.fav);
    const seen = new Set();
    for (const l of Array.isArray(j.lists) ? j.lists : []) {
      if (!l || typeof l.id !== "string" || !l.id || seen.has(l.id) || typeof l.name !== "string" || !l.name.trim()) continue;
      seen.add(l.id);
      out.lists.push({id: l.id, name: l.name.trim().slice(0, LIST_NAME_MAX), at: Number.isFinite(+l.at) ? +l.at : 0, songs: strList(l.songs)});
    }
  } catch (err) { /* damaged: starts empty (the old text stays until the next write) */ }
  return out;
}
// one change, as its result: ["fav", path, on] · ["new", id, name, at] · ["rename", id, name] · ["delete", id] ·
// ["add", id, path] · ["remove", id, path] · ["order", id, [paths]] · ["move", {old: new}, [gone paths]]
function listsApply(d, op) {
  const kind = op[0];
  if (kind === "fav") { const i = d.fav.indexOf(op[1]); if (op[2] && i < 0) d.fav.push(op[1]); else if (!op[2] && i >= 0) d.fav.splice(i, 1); return; }
  if (kind === "new") { if (!d.lists.some(l => l.id === op[1])) d.lists.push({id: op[1], name: op[2], at: op[3], songs: []}); return; }
  if (kind === "move") { listsMoveIn(d, op[1], new Set(op[2])); return; }
  const l = d.lists.find(x => x.id === op[1]);
  if (!l) return;
  if (kind === "rename") l.name = op[2];
  else if (kind === "delete") d.lists.splice(d.lists.indexOf(l), 1);
  else if (kind === "add") { if (!l.songs.includes(op[2])) l.songs.push(op[2]); }
  else if (kind === "remove") { const i = l.songs.indexOf(op[2]); if (i >= 0) l.songs.splice(i, 1); }
  else if (kind === "order") { const want = op[2].filter(p => l.songs.includes(p)); l.songs = want.concat(l.songs.filter(p => !want.includes(p))); }
}
// the successor takes each gone song's place (once: a successor already in that list drops the duplicate, first place
// kept); a gone song with no successor stays as it is, hidden — back if Undo puts it back
function listsMoveIn(d, moved, gone) {
  const fix = arr => { const out = []; for (const p of arr) { const to = gone.has(p) && moved[p] ? moved[p] : p; if (!out.includes(to)) out.push(to); } return out; };
  d.fav = fix(d.fav);
  for (const l of d.lists) l.songs = fix(l.songs);
}

export function listsLoad() {
  const L = S.lists;
  if (L.data) return;
  if (!songLS.ready()) return; // "not known yet": nothing may be written over it
  let text = null;
  try { text = songLS.getItem(LISTS_KEY); } catch (err) { /* private mode */ }
  const d = listsParse(text);
  for (const op of L.early) listsApply(d, op);
  const had = L.early.length > 0;
  L.early = []; L.data = d;
  if (had) listsSave();
}
export function listsLoaded() { if (!S.lists.data) listsLoad(); return !!S.lists.data; } // the first use after the store answers loads it
export function listsSave() {
  if (!S.lists.data) return false;
  try { songLS.setItem(LISTS_KEY, JSON.stringify(S.lists.data)); } catch (err) { return false; }
  try { songLS.flush(); } catch (err) { /* written at the next flush */ }
  return true;
}
// what the screens read: the store, or before it loads the changes made so far over an empty one
export function listsView() {
  if (listsLoaded()) return S.lists.data;
  const d = listsEmpty();
  for (const op of S.lists.early) listsApply(d, op);
  return d;
}
function listsDo(op) {
  if (listsLoaded()) { listsApply(S.lists.data, op); listsSave(); }
  else S.lists.early.push(op);
}

// ---- favorites
export function listIsFav(path) { return !!path && listsView().fav.includes(path); }
export function listsFavSet(path, on) { if (path) listsDo(["fav", path, !!on]); return !!on; }
export function listsFavToggle(path) { return listsFavSet(path, !listIsFav(path)); }
export function listsFavPaths() { return listsView().fav.slice().reverse(); } // newest first: the page's order and the play order

// ---- playlists
export function listNewId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
export function listById(id) { return listsView().lists.find(l => l.id === id) || null; }
export function listsSorted() { return listsView().lists.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true, sensitivity: "base"}) || a.at - b.at); }
// "" when the name can be used; else the reason, for the line under the field
export function listNameCheck(name, exceptId) {
  const n = String(name || "").trim();
  if (!n) return "Type a name for the playlist.";
  if (n.length > LIST_NAME_MAX) return "At most " + LIST_NAME_MAX + " characters.";
  const low = n.toLowerCase();
  if (low === "favorites") return "Favorites is already a list here: pick another name."; // the heart's list has that name (two Favorites rows, and Ask could reach only one)
  if (listsView().lists.some(l => l.id !== exceptId && l.name.toLowerCase() === low)) return "You already have a playlist called that.";
  return "";
}
export function listCreate(name) { // → the new list's id, or null when the name cannot be used
  if (listNameCheck(name)) return null;
  const id = listNewId();
  listsDo(["new", id, String(name).trim(), Date.now()]);
  return id;
}
export function listRename(id, name) {
  if (!listById(id) || listNameCheck(name, id)) return false;
  listsDo(["rename", id, String(name).trim()]);
  return true;
}
export function listDelete(id) { if (!listById(id)) return false; listsDo(["delete", id]); return true; } // the list goes; no song does
export function listHas(id, path) { const l = listById(id); return !!l && l.songs.includes(path); }
export function listAdd(id, path) { // → "added" | "already" | null (no such list)
  const l = listById(id);
  if (!l || !path) return null;
  if (l.songs.includes(path)) return "already";
  listsDo(["add", id, path]);
  return "added";
}
export function listRemove(id, path) { if (!listHas(id, path)) return false; listsDo(["remove", id, path]); return true; }
// from, to: places in the list's stored songs (hidden ones included). The song lands where the one at `to` was.
export function listReorder(id, from, to) {
  const l = listById(id);
  if (!l || from === to || from < 0 || to < 0 || from >= l.songs.length || to >= l.songs.length) return false;
  const songs = l.songs.slice(), [p] = songs.splice(from, 1);
  songs.splice(to, 0, p);
  listsDo(["order", id, songs]);
  return true;
}
// where a dragged row lands: tops and heights of the rows as laid out (the dragged one at its old place `from`), y the
// dragged row's centre now → the index it takes (the rows whose middle it has passed)
export function listDropIndex(tops, heights, y, from) {
  let n = 0;
  for (let k = 0; k < tops.length; k++) if (k !== from && tops[k] + heights[k] / 2 < y) n++;
  return n;
}
// paths → [{title, path, g}] of the songs in the Library now, in the order given (games: player.js playerGames())
export function listsResolve(games, paths) {
  const at = new Map();
  for (const g of games) for (const [title, p] of g.all) if (!at.has(p)) at.set(p, {title, g});
  const out = [];
  for (const p of paths) { const x = at.get(p); if (x) out.push({title: x.title, path: p, g: x.g}); }
  return out;
}

// ---- a changed zip replaced its album (capture.js impTrashApply): the store only, never the queue (the replace moves
// the run itself, and a launch finishing a cut-short move has none). Safe to run twice: a successor is never gone.
export function listsMove(moved, gone) {
  const g = [...(gone || [])];
  if (!g.length) return;
  listsDo(["move", {...(moved || {})}, g]);
}

export function initLists1(onLoad) {
  kvOpen().then(listsLoad, () => {}).then(() => { if (!S.lists.data) listsLoad(); if (onLoad) onLoad(); });
}
