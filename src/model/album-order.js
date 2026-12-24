import { S } from "../state.js";
import { albumMetaCache } from "./provenance.js";
import { folderOf } from "./catalog.js";
import { draftStoreKey } from "../platform/storage.js";
import { songLS } from "../platform/songstore.js";

// "game" the moment an album HAS track data (albumHasTrackData gates it)
export function setAlbumOrderPref(mode) {
  S.albumOrderPref = mode === "az" ? "az" : "game";
  try { localStorage.setItem("ff1roll-albumorder", S.albumOrderPref); } catch (err) { /* full or private: this launch only */ }
}
export function slugOfPath(path) { return path.split("/").pop().replace(/\.mid$/i, ""); }
export function albumTrackMap(album) { // slug -> {track, disc} for this album's songs, from the warmed album.json cache (albumMetaFor, at boot) — or null if it hasn't loaded yet / has none
  const songs = S.CATALOG[album];
  if (!songs || !songs.length) return null;
  const meta = albumMetaCache["albums/" + folderOf(songs[0][1])];
  return (meta && ((meta.nsf && meta.nsf.tracks) || meta.tracks)) || null; // meta.tracks: an album with no console file that still has an order (albums/originals)
}
export function albumHasTrackData(album) { // gates the switch: hidden when the album has no track numbers at all
  const tracks = albumTrackMap(album);
  return !!tracks && Object.values(tracks).some(t => t && t.track != null);
}
// songs: [[title, path], ...] for ONE album; returns a NEW array, reordered.
// mode "game": disc, then track (tools/album-order.mjs's own sort key); a
// song with no track number sorts after every numbered one. mode "az" (or
// an album with no track data at all): alphabetical by title, same as before
// this feature shipped.
// Disc first only where each disc numbers its own tracks (two discs both have a track 1). An album.json whose track
// numbers run through the whole soundtrack keeps them as one sequence: Chrono Trigger's 22 extras carry tracks 71-92
// and no disc, and "no disc" = 0 put them before disc 1's track 1 (Josh #1629: screams first, the game order gone).
export function albumDiscNumbered(tracks) {
  const discOf = new Map();
  for (const t of Object.values(tracks || {})) {
    if (!t || t.track == null) continue;
    const d = t.disc || 0, seen = discOf.get(t.track);
    if (seen == null) discOf.set(t.track, d); else if (seen !== d) return true;
  }
  return false;
}
export function albumOrder(album, songs, mode) {
  const tracks = mode === "game" ? albumTrackMap(album) : null;
  const perDisc = albumDiscNumbered(tracks);
  const key = ([, p]) => {
    const t = tracks && tracks[slugOfPath(p)];
    return t && t.track != null ? [0, perDisc ? (t.disc || 1e9) : 0, t.track] : [1, 0, 0];
  };
  return songs.slice().sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a[0].localeCompare(b[0]); // ties (both untracked, or same track number) fall back to title
  });
}
export function albumEffectiveOrder(album) { // CATALOG[album], reordered per the current pref — "az" when the album has no track data, so the order never silently changes
  const songs = S.CATALOG[album];
  if (!songs) return songs;
  return albumOrder(album, songs, albumHasTrackData(album) ? S.albumOrderPref : "az");
}
export function albumOrderControl(album, onChange) { // the "Game order | A–Z" segmented switch — only built when albumHasTrackData(album) is true
  const seg = document.createElement("div");
  seg.className = "seg albumorderseg";
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Song order");
  seg.style.margin = "6px 4px";
  for (const [mode, label] of [["game", "Game order"], ["az", "A–Z"]]) {
    const b = document.createElement("button");
    b.textContent = label;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(S.albumOrderPref === mode));
    b.classList.toggle("active", S.albumOrderPref === mode);
    b.addEventListener("click", () => { if (S.albumOrderPref !== mode) { setAlbumOrderPref(mode); onChange(); } });
    seg.appendChild(b);
  }
  return seg;
}
// An album imported on this device keeps its game order in each draft: draft.order, the song's place in the album
// as the import listed it (impCaptureCommit — playlist, then track numbers, then A–Z). The same "Game order | A–Z"
// pref picks between that and the titles (Josh #1408). Imports from before draft.order: no order, so A–Z.
export function draftOrderOf(key) {
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return d && d.order > 0 ? d.order : null; } catch (err) { return null; }
}
export function localHasOrder(keys) { return keys.some(k => draftOrderOf(k) != null); }
// keys in the pref's order: "game" = recorded places first, unrecorded after; ties and "az" by title — a capture with
// nothing recorded by key, as the list always was
export function localAlbumOrder(keys, mode, titleOf, capture) {
  const ord = new Map(keys.map(k => [k, mode === "az" ? null : draftOrderOf(k)]));
  const byTitle = (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, {numeric: true, sensitivity: "base"});
  return keys.slice().sort((a, b) => {
    const x = ord.get(a), y = ord.get(b);
    if (x != null || y != null) { if (x == null) return 1; if (y == null) return -1; if (x !== y) return x - y; }
    return mode === "az" ? byTitle(a, b) : capture ? a.localeCompare(b, undefined, {numeric: true}) : titleOf(a).localeCompare(titleOf(b));
  });
}

// ---- Sound effects (Josh #1629): a rip carries its game's noises beside its music — Chrono Trigger's set has an
// "Ozzie Scream", a 2 s laugh, an earthquake. Each capture is classified once and the verdict kept with the song:
// draft.effect (an import on this device) or album.json nsf.tracks[slug].effect (a published album), the same shape
// {isEffect, reason, v}. Nothing is ever dropped: the Retro Player lists effects in a folded "Sound effects" part
// at the end of the game, and Play, Shuffle, Next and Up next skip them. How a listener chooses to keep them in
// the song list is a separate design (open-items #1630).
// facts: {secs: the rip's own length, else the capture's; looped: a loop was found; title; comment: the rip tag's;
//   ost: the file carries a soundtrack disc/track tag; listed: a one-file rip's playlist names this song (an NSF's
//   .m3u lists the music among its slots — TMNT2: 25 of 120; its 3 s "Game Over" is music); offOst: the rest of its
//   set carries a soundtrack tag and this file does not}.
// The order: a soundtrack tag or a one-file rip's playlist says song (the ripper put it on the album); under 8 s with no loop is a sound; a
// sound word in the title or comment under 60 s ("Strong Wind" 28 s is, "Wind Scene" 183 s is not); a file the
// set's tags leave off the soundtrack, under 30 s with no loop. Generic: no game's name, no per-game list.
export const EFFECT_V = 1;
export const EFFECT_WORDS = /\b(sfx|sound ?effects?|effects?|screams?|laugh(?:s|ing)?|roars?|voices?|explosions?|earthquakes?|thunder|rain|waves?|wind|tsunami|footsteps?|noises?|ambien(?:ce|t)|jingles?)\b/i;
export function effectOf(f) {
  const secs = Math.max(0, +(f && f.secs) || 0), looped = !!(f && f.looped), s = Math.round(secs) + " s";
  const out = (isEffect, reason) => ({isEffect, reason, v: EFFECT_V});
  if (f && f.ost) return out(false, "on the soundtrack (the rip's track tag)");
  if (f && f.listed) return out(false, "in the rip's playlist of its music");
  if (secs > 0 && secs < 8 && !looped) return out(true, "short: " + s + ", no loop");
  const w = EFFECT_WORDS.exec(String((f && f.title) || "") + " " + String((f && f.comment) || ""));
  if (w && secs > 0 && secs < 60) return out(true, "named \"" + w[1].toLowerCase() + "\", " + s);
  if (f && f.offOst && secs > 0 && secs < 30 && !looped) return out(true, "not on the soundtrack its set tags, " + s + ", no loop");
  return out(false, looped ? "loops" : secs ? s : "length unknown");
}
// What a stub keeps of a verdict: an effect whole (its reason is shown under it); a song its version alone. The reason
// of a song is never read, and "isEffect":false,"reason":"loops" on each of 13,198 stubs took the last 0.9 MB of an
// iPhone's 10 MB localStorage (Josh, Retro Dev, 2026-12-03) — after which no song opened.
export function effectStub(e) { return e && e.isEffect ? e : {v: e && e.v != null ? e.v : EFFECT_V}; }
export function draftEffectOf(key) { // the stored verdict, or null (not classified yet: a song)
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return d && d.effect && typeof d.effect === "object" ? d.effect : null; } catch (err) { return null; }
}
export function albumEffectOf(album, path) { const t = albumTrackMap(album); const e = t && t[slugOfPath(path)] && t[slugOfPath(path)].effect; return e && typeof e === "object" ? e : null; }
// A track's kind (Josh #1630, app-player docs/plans/2026-12-03-sound-effects-choice.md §3.1): the listener's own mark if
// there is one, else the verdict. draft.effectUser (true / false / absent) is written only by his tap — a later, better
// verdict rewrites draft.effect and never touches it. A move changes that one track; it teaches nothing.
export function effectRule(verdict, user) { return user === true || user === false ? user : !!(verdict && verdict.isEffect); }
export function draftIsEffect(key) { // one read of the stub: both fields
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return !!d && effectRule(d.effect, d.effectUser); } catch (err) { return false; }
}
export function draftAlbumOf(key) { // the game's own title, kept with its songs when the folder's slug cannot spell it (import/capture.js impAlbumStub)
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return d && typeof d.album === "string" ? d.album : ""; } catch (err) { return ""; }
}
export function draftEffectUserOf(key) {
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return d && (d.effectUser === true || d.effectUser === false) ? d.effectUser : null; } catch (err) { return null; }
}
export function draftSetEffectUser(key, on) { // the one write of a move: this stub's effectUser, nothing else in it
  try {
    const raw = songLS.getItem(draftStoreKey(key)); if (raw == null) return false;
    const d = JSON.parse(raw); if (!d || typeof d !== "object") return false;
    d.effectUser = !!on;
    songLS.setItem(draftStoreKey(key), JSON.stringify(d));
    return true;
  } catch (err) { return false; }
}
// his own composer text for a song (Retro Player "Composer…", docs/plans/2026-12-03-retro-composers.md §4.5): a string
// ("" = he says no one), or null = follow the file. Wins over the file's `composer`; the backfill and a re-import keep it.
export function draftComposerUserOf(key) {
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return d && typeof d.composerUser === "string" ? d.composerUser : null; } catch (err) { return null; }
}
export function draftSetComposerUser(key, text) { // the one write of a hand edit: this stub's composerUser (null drops it), nothing else in it
  try {
    const raw = songLS.getItem(draftStoreKey(key)); if (raw == null) return false;
    const d = JSON.parse(raw); if (!d || typeof d !== "object") return false;
    if (text == null) delete d.composerUser; else d.composerUser = String(text).trim();
    songLS.setItem(draftStoreKey(key), JSON.stringify(d));
    return true;
  } catch (err) { return false; }
}
// [[title, path]] → {songs, effects}, each in the order given; isEffectPath(path) → bool
export function splitEffects(list, isEffectPath) {
  const songs = [], effects = [];
  for (const s of list) (isEffectPath(s[1]) ? effects : songs).push(s);
  return {songs, effects};
}
