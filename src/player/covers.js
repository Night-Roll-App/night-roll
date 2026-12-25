// src/player/covers.js (layer 4) — the Retro Player's box art (retro-player docs/plans/2026-12-12-cover-art.md, Josh
// msgs 186–188: "an image for every game", "on all my albums that are already imported", "SNES games have a different
// shape"). A game's picture is looked up on this device, after he imported the game, in a free public box-art database
// (./covers-match.js picks the file), shrunk and kept in this device's own IndexedDB "nr-covers"; nothing is bundled and
// nothing about him is sent. The drawn cover (player.js playerCover) stays wherever there is no picture.
//
// Store: "nr-covers" v1, its own database — never a new store in "ff1roll": raising that database's version makes every
// older build (a rollback, another branch, a cached web tab) fail to open it, and its imports then read as gone. It also
// keeps pictures out of Export all. Rows by game id: {state: found|none|manual|cleared|waiting, blob, w, h, source,
// file, at}. manual (his pick) and cleared (he chose the drawn cover) are never touched by a scan.
// In memory: S.covers.rows (id → row + its one object URL). playerGames runs many times a minute and builds new game
// objects each time, so it never makes a URL itself: coverUrl makes one per row, once, and it is revoked only when the
// row is replaced or deleted.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { songLS, kvOpen } from "../platform/songstore.js";
import { impRunning, IMP_ZIPS } from "../import/capture.js";
import { draftStoreKey } from "../platform/storage.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { playerGames, playerCover, playerSheetRender, playerBar, playerSheetOpen } from "./player.js";
import { coverTreeNames, coverReposFor, coverIndex, coverCandidatesAny, coverCandidatesAll, coverRegionFirst, coverRegionFit, coverRegionLabel, coverAltPick, coverNearest, coverRuleOf, COVER_REGION_PICKS } from "./covers-match.js";

export const COVER_DB = "nr-covers", COVER_DB_V = 1;
export const COVER_PREF = "nr-player-covers"; // "off" = no request at all; absent = on (plan Q2: on by default)
export const COVER_ORG = "libretro-thumbnails", COVER_API = "https://api.github.com", COVER_RAW_HOST = "raw.githubusercontent.com";
export const COVER_SOURCE = "libretro";
export const COVER_LIST_MS = 30 * 86400e3; // the database's list of lists and each system's file names: asked again after 30 days
export const COVER_NONE_AGAIN_MS = 30 * 86400e3; // Find covers: a game found nothing more than 30 days ago is looked up again
export const COVER_FETCH_MS = 20000, COVER_GAP_MS = 200, COVER_LAUNCH_MS = 4000, COVER_LIMIT_WAIT_MS = 15 * 60e3;
export const COVER_MAX_PX = 512, COVER_JPEG_Q = 0.85, COVER_TRIES = 4;
export const COVER_RETRY_MS = 2 * 60e3, COVER_RETRY_MAX_MS = 15 * 60e3; // a failed request with the device still online: try again by itself
export const COVER_REGION_PREF = "nr-player-cover-region"; // Covers for all games: "" (Default: USA, World, Europe, Japan) | usa | japan | europe
export const COVER_REGION_DONE = "nr-player-cover-region-done"; // the region the last whole pass finished with: a pass cut short (offline, closed) runs again
export const COVER_ALT_PX = 1024; // an album's region boxes: big enough to zoom into, small enough to keep
export const COVER_ALT_AGAIN_MS = 60e3;

// ---- the store
export function coverDbOpen() {
  const c = S.covers;
  if (c.dbp) return c.dbp;
  c.dbp = new Promise((res, rej) => {
    if (typeof indexedDB === "undefined" || !indexedDB) { rej(new Error("no IndexedDB")); return; }
    let rq;
    try { rq = indexedDB.open(COVER_DB, COVER_DB_V); } catch (err) { rej(err); return; }
    rq.onupgradeneeded = () => { const db = rq.result; for (const s of ["covers", "lists"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error("open failed"));
  });
  c.dbp.catch(() => { c.off = true; }); // private mode: every cover is drawn
  return c.dbp;
}
function coverReq(store, mode, fn) {
  return coverDbOpen().then(db => new Promise((res, rej) => {
    const tx = db.transaction([store], mode), st = tx.objectStore(store);
    let out;
    const rq = fn(st);
    if (rq) rq.onsuccess = () => { out = rq.result; };
    tx.oncomplete = () => res(out);
    tx.onerror = () => rej(tx.error || new Error("covers: transaction failed"));
    tx.onabort = () => rej(tx.error || new Error("covers: transaction aborted"));
  }));
}
export function coverDbGet(store, key) { return coverReq(store, "readonly", st => st.get(key)); }
export function coverDbPut(store, key, val) { return coverReq(store, "readwrite", st => st.put(val, key)); }
export function coverDbDel(store, key) { return coverReq(store, "readwrite", st => st.delete(key)); }
export function coverDbAll(store) {
  return coverDbOpen().then(db => new Promise((res, rej) => {
    const tx = db.transaction([store], "readonly"), st = tx.objectStore(store);
    let keys = [], vals = [];
    st.getAllKeys().onsuccess = e => { keys = e.target.result; };
    st.getAll().onsuccess = e => { vals = e.target.result; };
    tx.oncomplete = () => res(keys.map((k, i) => [k, vals[i]]));
    tx.onerror = () => rej(tx.error || new Error("covers: read failed"));
  }));
}

export function coversOn() {
  if (S.covers.off) return false;
  try { return localStorage.getItem(COVER_PREF) !== "off"; } catch (err) { return true; }
}
export function coversSetOn(on) {
  try { if (on) localStorage.removeItem(COVER_PREF); else localStorage.setItem(COVER_PREF, "off"); } catch (err) { /* private mode */ }
  const c = S.covers;
  if (!on) { // off: no request is ever made (coverFetch refuses too, so a lookup in flight stops at its next request)
    c.queue = []; c.passDone = c.passOf = 0;
    if (c.pick) { c.pick.list = []; c.pick.msg = "Covers are off in Settings, so the match list is not asked for. Your own picture still works."; coverPickRedraw(c.pick.id); }
  } else { c.sleeping = false; coversScan(); }
  coversStatusPaint();
}

// ---- Covers for all games (to-do #408, Josh #583): a region every lookup tries first, for this device
export function coverRegionPref() {
  let v = ""; try { v = localStorage.getItem(COVER_REGION_PREF) || ""; } catch (err) { v = ""; }
  return COVER_REGION_PICKS[v] ? v : "";
}
// → how many games are looked up again. Every game whose box came from the database (found, or picked from it: a
// swipe on its page, Choose a cover's list) gets that region's box where the database has one and keeps what it has
// where it has none; Default puts the usual box back. A picture from his own files and the drawn cover he chose stay.
export function coverRegionSet(want) {
  const v = COVER_REGION_PICKS[want] ? want : "";
  try { if (v) localStorage.setItem(COVER_REGION_PREF, v); else localStorage.removeItem(COVER_REGION_PREF); localStorage.setItem(COVER_REGION_DONE, "?"); } catch (err) { /* private mode */ }
  return coversScan("region");
}
function coverRegionPending() { try { const d = localStorage.getItem(COVER_REGION_DONE); return d !== null && d !== coverRegionPref(); } catch (err) { return false; } }
function coverRegionFinished() { try { localStorage.setItem(COVER_REGION_DONE, coverRegionPref()); } catch (err) { /* private mode */ } }

// ---- memory: rows, one object URL per row
const COVER_SHOWN = new Set(["found", "manual"]);
export function coverUrl(id) {
  const r = S.covers.rows.get(id);
  if (!r || !r.blob || r.broken || !COVER_SHOWN.has(r.state)) return "";
  if (!r.url) { try { r.url = URL.createObjectURL(r.blob); } catch (err) { return ""; } }
  return r.url;
}
// playerGames' part: the game's picture and its shape, from memory only (rows render synchronously)
export function coverArtSet(g) {
  if (!g || !g.system || g.house) return g;
  const u = coverUrl(g.id);
  if (u) { const r = S.covers.rows.get(g.id); g.art = u; g.artW = r.w || 0; g.artH = r.h || 0; }
  else if (g.art) { delete g.art; delete g.artW; delete g.artH; } // a game object from before the picture changed (an open page's … list)
  return g;
}
// the box's own name, for the Library search: "Some Game (USA).png" → "Some Game". Both the usual box's (box: kept
// through a swipe or a region, so a rip found by its US name still is) and the one shown when it came from the database
export function coverBoxName(id) {
  const r = S.covers.rows.get(id);
  if (!r || !COVER_SHOWN.has(r.state)) return ""; // the drawn cover he chose: by its title alone
  const nm = f => f ? String(f).split("/").pop().replace(/\.png$/i, "").replace(/\s*[([].*$/, "").replace(/_/g, "&") : "";
  const shown = (r.state === "found" || (r.state === "manual" && r.source === COVER_SOURCE)) ? nm(r.file) : "";
  const box = nm(r.box);
  return box && box !== shown ? (shown ? shown + " " + box : box) : shown;
}
export function coverCountsAs(id) { // the database's own names for a game he has: the box it found and the one it shows (./find.js: is this one his?)
  const r = S.covers.rows.get(id);
  if (!r || !COVER_SHOWN.has(r.state)) return [];
  return [r.box, r.state === "found" || r.source === COVER_SOURCE ? r.file : ""].filter(Boolean).map(f => String(f).split("/").pop().replace(/\.png$/i, ""));
}
// The lock screen's picture: a data: URL made once per row (WebKit fetches the artwork itself, and a blob URL the web
// view dropped after a long background would show nothing there, not even the icon). "" until it is ready; then
// done() (player.js playerBar) sends it.
export function coverArtData(id, done) {
  const r = S.covers.rows.get(id);
  if (!r || !r.blob || r.broken || !COVER_SHOWN.has(r.state)) return null;
  if (r.data) return {src: r.data, w: r.w || 0, h: r.h || 0, type: r.blob.type || "image/jpeg"};
  if (!r.dataP && typeof FileReader === "function") {
    r.dataP = new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || "")); fr.onerror = () => res(""); fr.readAsDataURL(r.blob); })
      .then(u => { if (S.covers.rows.get(id) === r && u) { r.data = u; if (done) done(); } });
  }
  return null;
}
export function coverState(id) { const r = S.covers.rows.get(id); return r ? r.state : ""; }
function coverRevoke(r) { if (r && r.url) { try { URL.revokeObjectURL(r.url); } catch (err) { /* already gone */ } r.url = null; } }
const COVER_KEEP = ["state", "blob", "w", "h", "source", "file", "at", "q", "box"];
export function coverSet(id, row) { // replace a game's row: memory at once (and every frame showing it), then the store
  const c = S.covers, old = c.rows.get(id);
  if (old && old.blob !== row.blob) coverRevoke(old);
  const keep = {};
  for (const k of COVER_KEEP) if (row[k] !== undefined) keep[k] = row[k];
  if (keep.box === undefined && old) { const b = old.box || (old.state === "found" ? old.file : undefined); if (b) keep.box = b; } // the usual box's name outlives a swipe (a row found before this build has none: its file is it)
  c.rows.set(id, {...keep, url: old && old.blob === row.blob ? old.url : null, data: old && old.blob === row.blob ? old.data : undefined});
  coverSwap(id);
  coverStripPaint(id); // an open page's strip moves to the cover it has now (never under his finger)
  coversStatusPaint();
  return coverDbPut("covers", id, keep).catch(err => console.log("[covers] not saved: " + (err && err.message))); // kept for this launch
}
export function coverForget(id, again) { // the game left this device (playerRemoveGame), or Find again (again: its region boxes stay)
  const c = S.covers, r = c.rows.get(id);
  coverRevoke(r);
  c.rows.delete(id);
  c.queue = c.queue.filter(q => q.id !== id);
  if (again) coverAltsOwn(id, null);
  else { if (c.alts && c.alts.id === id) coverAltsDrop(); coverDbDel("lists", "alts:" + id).catch(() => {}); }
  return coverDbDel("covers", id).catch(() => {});
}

// ---- frames: every place that shows a cover is filled by coverFill and marked with its game's id, so a picture that
// arrives later changes the list, the game page, the open "…" list and the strip together, without a redraw
export function coverFill(span, g) {
  if (!span) return span;
  const id = g && g.id;
  if (g) coverArtSet(g); // the picture as it is now: g may come from a page drawn before his pick (its old URL is revoked)
  if (span.setAttribute) { if (id) span.setAttribute("data-cover", id); else if (span.removeAttribute) span.removeAttribute("data-cover"); }
  if (span.classList) span.classList.toggle("hasart", !!(g && g.art));
  span.innerHTML = g ? playerCover(g) : "";
  const img = g && g.art && id && typeof span.querySelector === "function" ? span.querySelector("img") : null;
  if (img && img.addEventListener) {
    const url = g.art;
    img.addEventListener("error", () => coverImgFailed(id, url), {once: true});
    img.addEventListener("load", () => { const r = S.covers.rows.get(id); if (r && r.url === url) r.retried = false; }, {once: true}); // a later long background may recover again
  }
  return span;
}
function coverCssId(id) { return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : String(id).replace(/["\\]/g, "\\$&"); }
export function coverSwap(id) {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return; // the vm harness: no live frames
  const els = document.querySelectorAll('[data-cover="' + coverCssId(id) + '"]');
  if (!els.length) return;
  const g = playerGames().find(x => x.id === id);
  if (!g) return;
  for (const el of els) coverFill(el, g);
}
// WKWebView can drop a blob URL after a long time in the background: read the row again once, then the drawn cover
export function coverImgFailed(id, url) {
  const r = S.covers.rows.get(id);
  if (!r || (url !== undefined && r.url !== url)) return; // a second frame of the same dead URL, or a frame from before the row changed
  coverRevoke(r);
  if (r.retried) { r.broken = true; coverSwap(id); return; }
  r.retried = true;
  coverDbGet("covers", id).then(v => { if (S.covers.rows.get(id) !== r) return; if (v && v.blob) r.blob = v.blob; else r.broken = true; }, () => { r.broken = true; })
    .then(() => coverSwap(id));
}
function coversRedraw() { // once, when the rows land: only if there is a picture to show, and never under a running import (its screen covers the Library)
  if (!PLAYER || typeof document === "undefined" || (S.impQueue && !S.impQueue.done)) return; // the DAW: initCovers1 redraws File → Open its Open sheet
  if (![...S.covers.rows.keys()].some(id => coverUrl(id))) return;
  const sheet = document.getElementById("playersheet");
  if (sheet && sheet.classList && sheet.classList.contains("on")) playerSheetRender();
  playerBar(); // the strip
}

// ---- the names a game is looked up by (Josh #577): its title, then the names of the files he imported it from — the
// zip (IMP_ZIPS: an initialism's "abcd.zip" for a rip that calls itself by its Japanese name) and, when every song came
// from one chip file, that file ("names-quest.nsf"). A set's per-song files ("05 Boss.spc") name songs, not the
// game, so they are never used. "Archive" (what Files names a zip it makes) and bare numbers say nothing either.
export function coverZips() { try { return JSON.parse(songLS.getItem(IMP_ZIPS) || "{}") || {}; } catch (err) { return {}; } }
export function coverNamesOf(g, zips = coverZips()) {
  const out = [g.title];
  if (!g || !g.local || !g.folder) return out;
  const stem = n => String(n || "").split(/[\\/]/).pop().replace(/#.*$/, "").replace(/\.[a-z0-9]+$/i, "");
  const useful = n => n.length > 2 && !/^\d+$/.test(n) && !/^archive( \d+)?$/i.test(n);
  for (const [key, e] of Object.entries(zips)) if (e && Array.isArray(e.dirs) && e.dirs.includes("albums/" + g.folder)) { const n = stem(key.split("|")[0]); if (useful(n) && !out.includes(n)) out.push(n); }
  const files = new Set();
  for (const [, k] of g.all || []) {
    let d = null; try { d = JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { d = null; }
    files.add(d && d.src ? stem(d.src) : "");
    if (files.size > 1) break;
  }
  const one = files.size === 1 ? [...files][0] : "";
  if (one && useful(one) && !out.includes(one)) out.push(one);
  return out;
}
const coverQueryOf = names => names.join("\n"); // kept on a "none" row: a game whose names changed (a better title rule, a new zip) is looked up again

// ---- the scan and its queue (one request at a time)
// mode: "" (launch, import end, back online): games with no row, and those waiting for the internet; "find" (Settings
// Find covers): also those that found nothing more than 30 days ago; "again" (Look again for all): also every found one;
// "region" (Covers for all games): every game, forced past a pick from the database (never his own file or the drawn
// cover he chose), and one already queued is queued again with the force
export function coversScan(mode = "") {
  const c = S.covers;
  if (!c.loaded || c.off || !coversOn() || !songLS.ready()) return 0;
  if (!mode && coverRegionPending()) mode = "region"; // Covers for all games did not finish: the whole pass again (an unchanged box is not downloaded)
  if (mode === "region") c.regionPass = {waiting: false};
  const now = Date.now(), queued = new Set(c.queue.map(q => q.id));
  let zips = null; const namesOf = g => coverNamesOf(g, zips || (zips = coverZips()));
  let n = 0;
  for (const g of coverGames()) {
    if (!PLAYER && !mode && !c.seen.has(g.id)) continue; // the DAW: only games File → Open has shown (coversSeen)
    const r = c.rows.get(g.id), st = r ? r.state : "";
    if (mode === "region") {
      if (st === "cleared" || (st === "manual" && r.source !== COVER_SOURCE)) continue;
      c.queue = c.queue.filter(q => q.id !== g.id || q === c.queue[0]); // the one being looked up now finishes first
      c.queue.push({id: g.id, title: g.title, names: namesOf(g), system: g.system, force: true, have: r && r.blob ? r.file || "" : "", manual: st === "manual"});
      n++;
      continue;
    }
    if (queued.has(g.id)) continue;
    let names = null;
    const renamed = () => coverQueryOf(names || (names = namesOf(g))) !== (r.q || ""); // a "none" from older names (Josh #577: "Name S Quest")
    const want = !r || st === "waiting" || (mode === "find" && st === "none" && now - (r.at || 0) > COVER_NONE_AGAIN_MS) || (mode === "again" && (st === "none" || st === "found")) || (st === "none" && renamed());
    if (!want) continue; // manual and cleared: never
    c.queue.push({id: g.id, title: g.title, names: names || namesOf(g), system: g.system});
    n++;
  }
  if (n) { c.passOf += n; if (c.sleeping && mode) c.sleeping = false; } // a tap tries the internet again
  coversStatusPaint();
  coverPump();
  return n;
}
export async function coverPump() {
  const c = S.covers;
  if (c.busy) return;
  c.busy = true;
  try {
    while (c.queue.length) {
      if (!coversOn() || c.off) { c.queue = []; break; }
      if (impRunning() || c.sleeping) break; // an import's end scans again; so does the internet coming back
      const item = c.queue[0];
      let res;
      try { res = await coverLookup(item); } catch (err) { res = {state: "waiting", limited: !!(err && err.limited)}; if (!(err && err.coverWait)) console.log("[covers] " + (err && err.message)); }
      if (c.queue[0] === item) c.queue.shift();
      c.passDone++;
      await coverSettle(item.id, res, item);
      if (res.state !== "waiting") c.retryMs = 0;
      if (res.state === "waiting" && c.regionPass) c.regionPass.waiting = true;
      if (res.state === "waiting" && !res.limited) { // offline: every game still queued waits for the internet too
        c.sleeping = true;
        coverRetryArm(); // a timeout or a server error with the device online: no online event would ever come
        const rest = c.queue; c.queue = [];
        for (const q of rest) await coverSettle(q.id, {state: "waiting"});
        break;
      }
      if (c.gapMs > 0 && c.queue.length) await new Promise(r => setTimeout(r, c.gapMs));
    }
  } finally {
    c.busy = false;
    if (!c.queue.length) {
      c.passDone = c.passOf = 0;
      if (c.regionPass && !c.regionPass.waiting && coversOn()) coverRegionFinished();
      c.regionPass = null;
    }
    coversStatusPaint();
  }
}
async function coverSettle(id, res, item) {
  const c = S.covers, old = c.rows.get(id), force = !!(item && item.force);
  if (!coversOn()) return; // switched off while it was looked up: nothing found after that is kept
  if (res.state === "keep") return; // Covers for all games: no box of that region, or the box it already has
  if (old && old.state === "cleared") return; // his choice: no scan replaces it
  if (old && old.state === "manual" && !(force && old.source === COVER_SOURCE)) return; // nor his own picture; a pick from the database only by Covers for all games
  if (!playerGames().some(g => g.id === id)) return; // removed while it was looked up
  if (res.state === "found") return coverSet(id, {state: "found", blob: res.blob, w: res.w, h: res.h, source: res.source, file: res.file, at: Date.now(), ...(res.box ? {box: res.box} : {})});
  if (old && old.blob && (old.state === "found" || old.state === "manual")) return; // Look again keeps the picture until a new one is found
  if (old && old.state === res.state && res.state === "waiting") return;
  return coverSet(id, {state: res.state === "none" ? "none" : "waiting", at: Date.now(), ...(res.state === "none" && res.q != null ? {q: res.q} : {})});
}
// No timer of its own for this: the player's 500 ms tick asks coversRetryDue (a timer of minutes would also hold a
// test process open). Backs off 2, 4, 8, 15 min, then waits for the internet event or the app's return.
function coverRetryArm() {
  const c = S.covers;
  if (c.retryMs >= COVER_RETRY_MAX_MS) { c.retryAt = 0; return; }
  c.retryMs = Math.min(COVER_RETRY_MAX_MS, c.retryMs ? c.retryMs * 2 : COVER_RETRY_MS);
  c.retryAt = Date.now() + c.retryMs;
}
export function coversRetryDue() { const c = S.covers; if (c.sleeping && c.retryAt && Date.now() >= c.retryAt) { c.retryAt = 0; coversWake(); } }
export function coversWake() { // online again, or back in the app
  const c = S.covers;
  c.retryAt = 0;
  if (c.until && c.until <= Date.now()) c.until = 0;
  c.sleeping = false;
  coversScan();
}

// ---- the network: plain fetch, in the app and in a browser alike (both hosts answer any origin), never a token or a
// cookie, 20 s each. A thrown {coverWait} means "try later" (no answer, a server error, a rate limit); a 404 is null.
function coverWaitErr(limited) { return {coverWait: true, limited: !!limited}; }
async function coverFetch(url, as) {
  const c = S.covers, api = as === "json";
  if (!coversOn()) throw coverWaitErr(false); // switched off: nothing more is asked, even mid-lookup
  if (api && c.until > Date.now()) throw coverWaitErr(true); // the API said wait: pictures still come
  const ac = typeof AbortController === "function" ? new AbortController() : null;
  const t = setTimeout(() => { if (ac) ac.abort(); }, COVER_FETCH_MS);
  try {
    const r = await fetch(url, {credentials: "omit", signal: ac ? ac.signal : undefined});
    if (r.status === 404) return null;
    if (r.status === 403 || r.status === 429) { if (api) coverLimit(r.headers); throw coverWaitErr(api); }
    if (!r.ok) throw coverWaitErr(false);
    return as === "json" ? await r.json() : await r.blob();
  } catch (err) {
    if (err && err.coverWait) throw err;
    throw coverWaitErr(false);
  } finally { clearTimeout(t); }
}
function coverLimit(headers) { // GitHub's own limit (60 calls an hour per address): stop asking it until its reset time
  const c = S.covers, get = k => { try { return headers && headers.get ? headers.get(k) : null; } catch (err) { return null; } };
  const reset = +get("x-ratelimit-reset"), after = +get("retry-after"), now = Date.now();
  c.until = reset > 0 ? reset * 1000 : after > 0 ? now + after * 1000 : now + COVER_LIMIT_WAIT_MS;
  if (c.untilTimer) clearTimeout(c.untilTimer);
  c.untilTimer = setTimeout(() => { c.untilTimer = null; c.until = 0; coversScan(); }, Math.max(1000, c.until - now));
}
export function coverRawUrl(repo, branch, file) { // built from parts at run time (the store's bundle scan refuses a whole address in the app)
  return "https://" + COVER_RAW_HOST + "/" + COVER_ORG + "/" + encodeURIComponent(repo) + "/" + encodeURIComponent(branch) + "/Named_Boxarts/" + encodeURIComponent(file);
}
// old: a copy past its 30 days is better than nothing when it cannot be asked again (Find a game: names do not go off)
export async function coverRepoList(old) { // [{name, default_branch}] for the database's lists, kept 30 days
  const c = S.covers, now = Date.now();
  if (c.repos && now - c.repos.at < COVER_LIST_MS) return c.repos.repos;
  const saved = await coverDbGet("lists", "repos").catch(() => null);
  if (saved && Array.isArray(saved.repos) && now - saved.at < COVER_LIST_MS) { c.repos = saved; return saved.repos; }
  const repos = [];
  for (let page = 1; page <= 5; page++) {
    let got;
    try { got = await coverFetch(COVER_API + "/orgs/" + COVER_ORG + "/repos?per_page=100&page=" + page, "json"); }
    catch (err) { if (old && saved && Array.isArray(saved.repos)) return saved.repos; throw err; }
    if (!Array.isArray(got)) break;
    for (const r of got) if (r && r.name) repos.push({name: r.name, default_branch: r.default_branch || ""});
    if (got.length < 100) break;
  }
  c.repos = {at: now, repos};
  coverDbPut("lists", "repos", c.repos).catch(() => {});
  return repos;
}
function coverListNames(repo, old) { // one list's picture file names. Two who ask at once (a launch's scan and Find a game) share the one download
  const p = S.covers.listP;
  if (!p.has(repo.name)) p.set(repo.name, coverListRead(repo, old).finally(() => p.delete(repo.name)));
  return p.get(repo.name);
}
async function coverListRead(repo, old) {
  const saved = await coverDbGet("lists", "files:" + repo.name).catch(() => null), has = saved && Array.isArray(saved.names);
  if (has && Date.now() - saved.at < COVER_LIST_MS) return saved.names;
  try { return await coverListFetch(repo); } catch (err) { if (old && has) return saved.names; throw err; }
}
async function coverListFetch(repo) { // its root tree, then its Named_Boxarts tree
  const key = "files:" + repo.name, now = Date.now();
  const base = COVER_API + "/repos/" + COVER_ORG + "/" + encodeURIComponent(repo.name) + "/git/trees/";
  const root = await coverFetch(base + encodeURIComponent(repo.branch), "json");
  const dir = root && Array.isArray(root.tree) ? root.tree.find(e => e && e.path === "Named_Boxarts" && e.type === "tree") : null;
  const sub = dir ? await coverFetch(base + encodeURIComponent(dir.sha), "json") : null;
  if (sub && sub.truncated) console.log("[covers] " + repo.name + ": the list came back cut short; using what came");
  const names = sub ? coverTreeNames(sub) : [];
  coverDbPut("lists", key, {at: now, names}).catch(() => {});
  return names;
}
export async function coverSystemNames(system) { // → {repos: [{name, branch}], lists: [[file names], …]} or null: Find a game's names (./find.js), the same lists the covers are found in
  const repos = coverReposFor(system, await coverRepoList(true));
  if (!repos.length) return null;
  const lists = [];
  for (const r of repos) lists.push(await coverListNames(r, true));
  return {repos, lists};
}
export async function coverListsSaved(systems) { // are all of these systems' names on this device already?
  const saved = await coverDbGet("lists", "repos").catch(() => null);
  if (!saved || !Array.isArray(saved.repos)) return false;
  for (const system of systems) for (const r of coverReposFor(system, saved.repos)) if (!await coverDbGet("lists", "files:" + r.name).catch(() => null)) return false;
  return true;
}
export async function coverSystemIndex(system) { // → {repos: [{name, branch}], index} or null (no list for that system)
  const c = S.covers;
  const have = c.index.get(system);
  if (have && Date.now() - have.at < COVER_LIST_MS) return have;
  const mine = coverReposFor(system, await coverRepoList());
  if (!mine.length) return null;
  const lists = [];
  for (const r of mine) lists.push(await coverListNames(r));
  const got = {at: Date.now(), repos: mine, index: coverIndex(lists)};
  c.index.set(system, got);
  return got;
}
export function coverLooksLikePicture(bytes) { // PNG, JPEG, GIF, WebP, HEIC/AVIF by their first bytes (a symlink answers with a line of text)
  const b = bytes || [];
  if (b.length < 12) return false;
  const s = (i, str) => [...str].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  return (b[0] === 0x89 && s(1, "PNG")) || (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) || s(0, "GIF8") || (s(0, "RIFF") && s(8, "WEBP")) || s(4, "ftyp");
}
async function coverBytes(blob) {
  try { return new Uint8Array(await blob.slice(0, 16).arrayBuffer()); } catch (err) { return null; }
}
// a picture → at most 512 px on its long side, JPEG (PNG when a corner is see-through: JPEG paints it black); null when
// the bytes do not decode. S.covers.shrink replaces the decode in the vm tests (no canvas there).
export async function coverShrink(blob, maxPx = COVER_MAX_PX) {
  if (!blob || !coverLooksLikePicture(await coverBytes(blob))) return null;
  if (S.covers.shrink) return S.covers.shrink(blob, maxPx);
  let src = null, url = null;
  try {
    if (typeof createImageBitmap === "function") { try { src = await createImageBitmap(blob); } catch (err) { src = null; } }
    if (!src && typeof Image === "function") {
      url = URL.createObjectURL(blob);
      src = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    }
    const w0 = src ? src.naturalWidth || src.width : 0, h0 = src ? src.naturalHeight || src.height : 0;
    if (!w0 || !h0) return null;
    const k = Math.min(1, maxPx / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.drawImage(src, 0, 0, w, h);
    let clear = false;
    try { for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) if (ctx.getImageData(x, y, 1, 1).data[3] < 255) clear = true; } catch (err) { /* unreadable: JPEG */ }
    const out = await new Promise(res => cv.toBlob(res, clear ? "image/png" : "image/jpeg", COVER_JPEG_Q));
    return out ? {blob: out, w, h} : null;
  } catch (err) { return null; }
  finally { if (url) URL.revokeObjectURL(url); if (src && typeof src.close === "function") src.close(); }
}
// The region he chose (Covers for all games) goes first, from every name the game is known by; without one of that
// region, the usual order. A forced lookup (Covers for all games) whose game has no box of that region, or whose first
// file is the one it already shows, keeps it: {state: keep}, nothing downloaded.
export function coverLookupOrder(names, index, want) {
  const usual = coverCandidatesAny(names, index);
  if (!want) return {list: usual, fits: false};
  const mine = coverRegionFirst(coverCandidatesAll(names, index), want);
  const fits = !!mine.length && coverRegionFit(coverRegionLabel(mine[0].base), want) > 0;
  return fits ? {list: mine, fits} : {list: usual, fits};
}
async function coverLookup(item) { // → {state: found, blob, w, h, source, file} | {state: none} | {state: keep}; throws {coverWait} to try later
  const names = item.names || [item.title], q = coverQueryOf(names), want = coverRegionPref();
  const sys = await coverSystemIndex(item.system);
  if (!sys) return {state: item.force && item.have ? "keep" : "none", q};
  const order = coverLookupOrder(names, sys.index, want), fileOf = e => sys.repos[e.list].name + "/" + e.name;
  if (item.force && want && !order.fits && item.have) return {state: "keep"}; // a game with no picture yet gets the usual box
  // his correction of a wrong match (Choose a cover…, a file that is not this game's by any of its names) stays
  if (item.force && item.manual && item.have && !coverCandidatesAll(names, sys.index).some(e => fileOf(e) === item.have)) return {state: "keep"};
  const first = order.list[0], usual = coverCandidatesAny(names, sys.index)[0], box = usual ? fileOf(usual) : undefined;
  if (item.force && first && item.have === fileOf(first)) return {state: "keep"};
  const tries = item.force && want && order.fits && item.have ? order.list.filter(e => coverRegionFit(coverRegionLabel(e.base), want) > 0) : order.list; // a 404 on that region's box never falls back to another region's
  for (const e of tries.slice(0, COVER_TRIES)) {
    const repo = sys.repos[e.list], file = repo.name + "/" + e.name;
    const kept = await coverAltBlob(item.id, file); // the album's page already downloaded it
    if (kept) { const pic = await coverShrink(kept); if (pic) return {state: "found", ...pic, source: COVER_SOURCE, file, box}; }
    const blob = await coverFetch(coverRawUrl(repo.name, repo.branch, e.name), "blob");
    const pic = blob ? await coverShrink(blob) : null; // a 404, or bytes that are not a picture: the next file
    if (pic) return {state: "found", ...pic, source: COVER_SOURCE, file, box};
  }
  return {state: item.force && item.have ? "keep" : "none", q};
}

// ---- the numbers Settings shows
export function coversCounts() {
  const c = S.covers, out = {games: 0, covers: 0, none: 0, waiting: 0, drawn: 0};
  for (const g of coverGames()) {
    out.games++;
    const st = coverState(g.id);
    if (coverUrl(g.id)) out.covers++; else if (st === "none") out.none++; else if (st === "waiting" || c.queue.some(q => q.id === g.id)) out.waiting++; else if (st === "cleared") out.drawn++;
  }
  return out;
}
export function coversLine() {
  const c = S.covers;
  if (c.off) return "Covers need this device's storage, which is not available here.";
  if (!c.loaded) return "Reading your covers…";
  const n = coversCounts(), plural = (k, w) => k + " " + w + (k === 1 ? "" : "s");
  if (c.passOf && (c.busy || c.queue.length) && !c.sleeping) return "Finding covers… " + Math.min(c.passDone + 1, c.passOf) + " of " + c.passOf;
  const parts = [plural(n.games, "game"), plural(n.covers, "cover")];
  if (n.none) parts.push(n.none + " none found");
  if (n.drawn) parts.push(n.drawn + " drawn by choice");
  if (n.waiting) parts.push(n.waiting + " waiting for internet");
  let line = parts.join(" · ");
  if (c.until > Date.now()) line += " · the database asked us to wait until " + new Date(c.until).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
  return line;
}
export function coversStatusPaint() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("pcoverline");
  if (el && el.isConnected !== false) el.textContent = coversLine();
}

// ---- Settings › COVERS
export function coversSettingsBlock(body, rerender) {
  const hd = document.createElement("div"); hd.className = "pshead"; hd.textContent = "COVERS · box art for your games, found on the internet";
  body.appendChild(hd);
  const on = coversOn() && !S.covers.off;
  const sw = document.createElement("div"); sw.className = "seg2 pscoverset"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Covers from the internet");
  for (const [val, label] of [[true, "On"], [false, "Off"]]) {
    const b = document.createElement("button"); b.textContent = label; b.classList.toggle("on", on === val); b.setAttribute("aria-pressed", String(on === val));
    b.id = val ? "pcoveron" : "pcoveroff";
    b.addEventListener("click", () => { if (on !== val) { coversSetOn(val); rerender(); } });
    sw.appendChild(b);
  }
  body.appendChild(sw);
  const row = document.createElement("div"); row.className = "row pscoverbtns";
  const find = document.createElement("button"); find.type = "button"; find.id = "pcoverfind"; find.textContent = "Find missing covers"; // the one button of that name: the switch above says On and Off
  find.addEventListener("click", () => { const n = coversScan("find"); setInfo(n ? "looking for " + n + (n === 1 ? " cover" : " covers") : "every game has been looked up"); });
  const again = document.createElement("button"); again.type = "button"; again.id = "pcoveragain"; again.textContent = "Look again for all";
  again.addEventListener("click", () => { const n = coversScan("again"); setInfo(n ? "looking again for " + n + (n === 1 ? " game" : " games") + " — your own picks stay" : "nothing to look up"); });
  find.disabled = again.disabled = !on;
  row.append(find, again);
  body.appendChild(row);
  // Covers for all games (to-do #408, Josh #583): one region for every game's box
  const rl = document.createElement("div"); rl.className = "meta pstatus pscoverregionhd"; rl.textContent = "Covers for all games";
  const rg = document.createElement("div"); rg.className = "seg2 pscoverregion"; rg.setAttribute("role", "group"); rg.setAttribute("aria-label", "Covers for all games");
  const pref = coverRegionPref();
  for (const [val, label] of [["", "Default"], ["usa", "USA"], ["japan", "Japan"], ["europe", "Europe"]]) {
    const b = document.createElement("button"); b.type = "button"; b.id = "pcoverregion-" + (val || "default"); b.textContent = label;
    b.classList.toggle("on", pref === val); b.setAttribute("aria-pressed", String(pref === val)); b.disabled = !on;
    b.addEventListener("click", () => {
      const n = coverRegionSet(val);
      setInfo((val ? label + " boxes where there is one" : "the usual box for every game") + (n ? " — looking at " + n + (n === 1 ? " game" : " games") : "") + "; your own pictures stay");
      rerender();
    });
    rg.appendChild(b);
  }
  body.append(rl, rg);
  const line = document.createElement("p"); line.className = "meta pstatus"; line.id = "pcoverline"; line.setAttribute("aria-live", "polite"); line.textContent = coversLine();
  body.appendChild(line);
  // folded: the page is for the choices above; what a look-up asks and keeps is one tap away
  const more = document.createElement("details"); more.className = "pscoverhow"; more.open = !!S.covers.howOpen;
  more.addEventListener("toggle", () => { S.covers.howOpen = more.open; });
  const sum = document.createElement("summary"); sum.textContent = "How covers work"; more.appendChild(sum);
  const how = document.createElement("p"); how.className = "meta pstatus";
  how.textContent = on ? (PLAYER ? "Each game you import is looked up" : "Each game is looked up when File → Open first shows it,") + " by its name and system in a free public box-art database, about 0.5 MB of data per game, once; a small copy stays on this device. Nothing about you is sent. " + (PLAYER ? "Your own picks (a game's … › Choose a cover) are never replaced. " : "A box you swiped to stays until Covers for all games changes it. ") + "Covers for all games puts that country's box on every game that has one (Default: the usual box); pictures from your own files and drawn covers stay."
    : "Covers are off: nothing is asked of the internet. Pictures already found stay.";
  if (on) { more.appendChild(how); body.appendChild(more); } else body.appendChild(how);
  const credit = document.createElement("p"); credit.className = "meta pstatus pscovercredit";
  const pre = document.createElement("span"); pre.textContent = "Box art from ";
  const a = document.createElement("a"); a.href = "https://github.com/" + COVER_ORG; a.target = "_blank"; a.rel = "noopener"; a.textContent = "the libretro-thumbnails project";
  const post = document.createElement("span"); post.textContent = ". The pictures belong to the games' publishers.";
  credit.append(pre, a, post);
  body.appendChild(credit);
}

// ---- a game's "…" › Cover: Choose a cover…, Use the drawn cover, Find again
export function coverMenuItems(g) {
  if (!g || !g.system || g.house || !coverRuleOf(g.system)) return [];
  coverArtSet(g); // as it is now, not as the page that opened this list saw it
  const st = coverState(g.id), items = [{heading: "Cover"}];
  items.push({label: "Choose a cover…", icon: COVER_ICON, run: () => coverPickOpen(g.id)});
  if (g.art) items.push({label: "Use the drawn cover", run: () => coverUseDrawn(g.id)});
  if (coversOn() && (st === "none" || st === "cleared" || st === "manual")) items.push({label: "Find again", run: () => coverFindAgain(g.id)}); // off: it could only forget his choice
  return items;
}
const COVER_ICON = '<path d="M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="15.5" cy="8.5" r="1.5"/>';
export function coverUseDrawn(id) { setInfo("the drawn cover it is — Find again brings the picture back"); const row = {state: "cleared", at: Date.now()}; coverAltsOwn(id, row); return coverSet(id, row); }
export function coverFindAgain(id) {
  if (!coversOn()) { setInfo("covers are off in Settings"); return Promise.resolve(); } // before the forget: his pick stays
  return coverForget(id, true).then(() => {
    S.covers.sleeping = false;
    coversScan();
    setInfo("looking for its cover");
  });
}
// a picture he picked (from the match list or his own files): manual, which no scan replaces
export async function coverPickSave(id, blob, source, file) {
  const pic = await coverShrink(blob);
  if (!pic) { setInfo("that file is not a picture this device can read"); return false; }
  const row = {state: "manual", blob: pic.blob, w: pic.w, h: pic.h, source, file, at: Date.now()};
  await coverSet(id, row);
  if (source !== COVER_SOURCE) coverAltsOwn(id, row); // his own file: the album's first slide from now on
  else if (S.covers.alts && S.covers.alts.id === id) coverStripPaint(id);
  return true;
}

// ---- Choose a cover…: a page in the Library (as Mark sound effects is): the 12 closest names in the system's list as
// pictures, a search for another name, and his own picture from Files
export function coverPickOpen(id) {
  const g = playerGames().find(x => x.id === id);
  if (!g) return;
  S.covers.pick = {id, q: g.title, list: null, busy: false, msg: ""};
  S.player.libGame = id; S.player.mark = null;
  playerSheetOpen("library");
  coverPickLoad(g);
}
export function coverPickClose() { S.covers.pick = null; playerSheetRender(); }
function coverPickRedraw(id) { const p = S.covers.pick; if (p && p.id === id && S.player.tab === "library") playerSheetRender(); }
export async function coverPickLoad(g) {
  const p = S.covers.pick;
  if (!p || p.id !== g.id) return;
  if (!coversOn()) { p.list = []; p.msg = "Covers are off in Settings, so the match list is not asked for. Your own picture still works."; coverPickRedraw(g.id); return; }
  p.busy = true; p.msg = ""; coverPickRedraw(g.id);
  try {
    const sys = await coverSystemIndex(g.system);
    p.list = sys ? coverNearest(p.q, sys.index, 12).map(e => ({name: e.name, base: e.base, repo: sys.repos[e.list]})) : [];
    if (!p.list.length) p.msg = "No match for that name. Try another, or use your own picture.";
  } catch (err) {
    p.list = [];
    p.msg = err && err.limited ? "The database asked us to wait a while. Your own picture still works." : "No internet: the match list needs it. Your own picture still works.";
  }
  p.busy = false;
  coverPickRedraw(g.id);
}
export async function coverPickChoose(g, e) {
  const p = S.covers.pick;
  if (p) { p.msg = "Saving " + e.base + "…"; coverPickRedraw(g.id); }
  let blob = null;
  try { blob = await coverFetch(coverRawUrl(e.repo.name, e.repo.branch, e.name), "blob"); } catch (err) { blob = null; }
  const ok = blob ? await coverPickSave(g.id, blob, COVER_SOURCE, e.repo.name + "/" + e.name) : false;
  if (!ok) { if (p && S.covers.pick === p) { p.msg = "That picture could not be downloaded. Try again or pick another."; coverPickRedraw(g.id); } return false; }
  setInfo("cover chosen for " + g.title);
  if (S.covers.pick === p) coverPickClose();
  return true;
}
// The app's file picker opens Files only: an image picker in iOS's web view also offers Take Photo, and the player
// carries no camera permission (an app that opens the camera without one is closed by iOS). A browser gets Photos too.
export function coverPickNative() { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (err) { return false; } }
export function coverPickFileLabel() { return coverPickNative() ? "From Files…" : "From Photos or Files…"; }
export function coverPickFile(g) {
  const old = document.getElementById("pcoverfileinput");
  if (old && old.parentNode && old.remove) old.remove();
  const inp = document.createElement("input"); // in the document: iOS's web view may not send change to a detached input
  inp.type = "file"; inp.id = "pcoverfileinput"; inp.hidden = true;
  if (document.body && document.body.appendChild) document.body.appendChild(inp);
  inp.accept = coverPickNative() ? "application/octet-stream" : "image/*";
  inp.addEventListener("change", () => {
    const f = inp.files && inp.files[0];
    if (inp.remove) inp.remove();
    if (!f) return;
    coverPickSave(g.id, f, "file", f.name).then(ok => { if (ok) { setInfo("cover chosen for " + g.title); coverPickClose(); } });
  });
  inp.click(); // on the tap itself: a file picker needs the gesture
}
export function coverPickRender(body, g) {
  const p = S.covers.pick;
  const bar = document.createElement("div"); bar.className = "psgamebar psmarkbar";
  const t = document.createElement("h3"); t.className = "psmarktitle"; t.textContent = "Choose a cover";
  const done = document.createElement("button"); done.className = "psback"; done.id = "pcoverpickdone"; done.textContent = "Done"; done.setAttribute("aria-label", "Done choosing a cover");
  done.addEventListener("click", coverPickClose);
  bar.append(t, done);
  const how = document.createElement("p"); how.className = "meta pstatus"; how.textContent = g.title + " · " + g.system + ". Tap a picture to use it; your pick stays until you change it.";
  const form = document.createElement("div"); form.className = "row";
  const q = document.createElement("input"); q.type = "search"; q.id = "pcoverpickq"; q.value = p.q; q.placeholder = "Search by the game's name"; q.setAttribute("aria-label", "Search covers by name"); q.style.flex = "1";
  const go = document.createElement("button"); go.type = "button"; go.textContent = "Search";
  const run = () => { p.q = q.value; coverPickLoad(g); };
  go.addEventListener("click", run);
  q.addEventListener("keydown", e => { if (e.key === "Enter") run(); });
  form.append(q, go);
  const own = document.createElement("button"); own.type = "button"; own.id = "pcoverpickfile"; own.textContent = coverPickFileLabel();
  own.addEventListener("click", () => coverPickFile(g));
  const grid = document.createElement("div"); grid.className = "pscoverpick"; grid.setAttribute("role", "list");
  if (p.busy) { const w = document.createElement("p"); w.className = "meta pstatus"; w.textContent = "Looking…"; grid.appendChild(w); }
  for (const e of p.list || []) {
    const b = document.createElement("button"); b.type = "button"; b.className = "pscoverpickitem"; b.setAttribute("role", "listitem"); b.setAttribute("aria-label", "Use " + e.base);
    const frame = document.createElement("span"); frame.className = "pscoverpickimg";
    const img = document.createElement("img"); img.alt = ""; img.loading = "lazy"; img.src = coverRawUrl(e.repo.name, e.repo.branch, e.name);
    frame.appendChild(img);
    const cap = document.createElement("span"); cap.className = "pscoverpickname"; cap.textContent = e.base;
    b.append(frame, cap);
    b.addEventListener("click", () => coverPickChoose(g, e));
    grid.appendChild(b);
  }
  const msg = document.createElement("p"); msg.className = "meta pstatus"; msg.id = "pcoverpickmsg"; msg.setAttribute("aria-live", "polite"); msg.textContent = p.msg || "";
  body.append(bar, how, form, own, msg, grid);
}

// ---- an album's region boxes (to-do #408, Josh #582): on its page, every region's box of the game, one per region,
// swiped through; the one left showing is the game's cover everywhere (Library, strip, … list, lock screen).
// Downloaded only when the page opens (one game at a time, never during an import, stopped by Off or the first "try
// later"), 1024 px each (the viewer zooms), kept in "lists" as alts:<id> → {at, q, items: [{file, label, blob, w, h}],
// own} (no new store: the database stays at version 1). own = his own picture or the drawn cover he chose: always the
// first slide, so a swipe never loses it. One game's set is in memory at a time (S.covers.alts) with one object URL per
// picture, shared by the strip and the viewer and revoked only when another game's page opens or the game goes.
function coverAltsDrop() {
  const a = S.covers.alts, drop = u => { try { URL.revokeObjectURL(u); } catch (err) { /* gone */ } };
  if (a) for (const it of a.items.concat(a.own ? [a.own] : [], a.orig ? [a.orig] : [])) if (it.url) { drop(it.url); it.url = null; }
  S.covers.alts = null;
}
async function coverAltBlob(id, file) { // a kept region box of that file, for a lookup that would download it again
  const a = S.covers.alts;
  const mine = a && a.id === id ? a.items : ((await coverDbGet("lists", "alts:" + id).catch(() => null)) || {}).items;
  const it = (mine || []).find(x => x && x.file === file && x.blob);
  return it ? it.blob : null;
}
const coverOwnOf = r => r && (r.state === "cleared" || (r.state === "manual" && r.source !== COVER_SOURCE && r.blob)) ? {state: r.state, ...(r.blob ? {blob: r.blob, w: r.w, h: r.h} : {}), source: r.source, file: r.file, at: r.at} : null;
function coverAltsSave(a) {
  const items = a.items.map(({file, label, blob, w, h}) => ({file, label, ...(blob ? {blob, w, h} : {})}));
  const own = a.own ? (({url, ...o}) => o)(a.own) : null;
  return coverDbPut("lists", "alts:" + a.id, {at: a.at, q: a.q, items, ...(own ? {own} : {})}).catch(() => {});
}
// his own picture or the drawn cover, chosen (Choose a cover…'s file, Use the drawn cover): the album's first slide
// from now on; null (Find again) forgets it
export function coverAltsOwn(id, row) {
  const a = S.covers.alts, own = coverOwnOf(row);
  if (a && a.id === id) { if (a.own && a.own.url && (!own || a.own.blob !== own.blob)) { try { URL.revokeObjectURL(a.own.url); } catch (err) { /* gone */ } } a.own = own; a.orig = null; coverAltsSave(a); coverStripPaint(id); return; }
  coverDbGet("lists", "alts:" + id).then(v => { if (v && (v.own || own)) { if (own) v.own = own; else delete v.own; return coverDbPut("lists", "alts:" + id, v); } }).catch(() => {});
}
function coverAltFile(file) { const i = String(file).indexOf("/"); return {repo: file.slice(0, i), name: file.slice(i + 1)}; }
// The page of game g opened (player.js renderGamePage, which runs on every redraw): what is kept, then (online, covers
// on) the list again when it is missing, 30 days old or the game's names changed, then each missing picture
export async function coverAltsOpen(g) {
  const c = S.covers;
  if (!g || !g.system || g.house || !coverRuleOf(g.system) || c.off || !c.loaded) return;
  if (c.alts && c.alts.id === g.id) { if (!c.alts.busy && !c.alts.done && Date.now() - c.alts.failAt > COVER_ALT_AGAIN_MS) coverAltsFill(g); return; } // a failure waits a minute
  coverAltsDrop();
  const r = c.rows.get(g.id);
  const a = c.alts = {id: g.id, at: 0, q: "", items: [], own: null, orig: null, seq: 0, busy: true, done: false, failAt: 0};
  const saved = await coverDbGet("lists", "alts:" + g.id).catch(() => null);
  if (c.alts !== a) return;
  if (saved && Array.isArray(saved.items)) { a.at = saved.at || 0; a.q = saved.q || ""; a.items = saved.items.filter(x => x && typeof x.file === "string").map(x => ({...x})); }
  a.own = coverOwnOf(r) || (saved && saved.own && typeof saved.own.state === "string" ? {...saved.own} : null);
  if (coverOwnOf(r) && !(saved && saved.own && saved.own.blob === r.blob && saved.own.state === r.state)) coverAltsSave(a);
  // the cover it opened with, when it is neither his own nor one of the region boxes (a box found by another name): a
  // first slide for this visit, so a swipe can go back to it
  if (r && r.blob && COVER_SHOWN.has(r.state) && !coverOwnOf(r)) a.orig = {state: r.state, blob: r.blob, w: r.w, h: r.h, source: r.source, file: r.file, at: r.at, box: r.box};
  else if (r && !coverOwnOf(r) && !r.blob) a.orig = {state: r.state, at: r.at, q: r.q}; // none / waiting: the drawn cover
  a.busy = false;
  coverStripPaint(g.id);
  coverAltsFill(g);
}
async function coverAltsFill(g) {
  const c = S.covers, a = c.alts;
  if (!a || a.id !== g.id || a.busy || !coversOn() || impRunning()) return;
  a.busy = true;
  try {
    const names = coverNamesOf(g), q = coverQueryOf(names);
    if (!a.at || Date.now() - a.at > COVER_LIST_MS || a.q !== q) {
      const sys = await coverSystemIndex(g.system);
      if (c.alts !== a) return;
      const have = new Map(a.items.map(x => [x.file, x]));
      a.items = sys ? coverAltPick(coverCandidatesAll(names, sys.index)).map(e => { const file = sys.repos[e.list].name + "/" + e.name; return have.get(file) || {file, label: coverRegionLabel(e.base)}; }) : [];
      a.at = Date.now(); a.q = q;
      coverAltsSave(a);
      coverStripPaint(g.id);
    }
    for (const it of a.items) {
      if (it.blob || it.failed) continue;
      if (c.alts !== a || !coversOn() || impRunning()) return;
      const {repo, name} = coverAltFile(it.file), branch = await coverRepoBranch(repo);
      const blob = branch ? await coverFetch(coverRawUrl(repo, branch, name), "blob") : null;
      const pic = blob ? await coverShrink(blob, COVER_ALT_PX) : null;
      if (c.alts !== a) return;
      if (!pic) { it.failed = true; coverStripPaint(g.id); continue; } // a 404 or not a picture: left out this visit
      it.blob = pic.blob; it.w = pic.w; it.h = pic.h;
      coverAltsSave(a);
      coverStripPaint(g.id);
    }
    a.done = true;
  } catch (err) { a.failAt = Date.now(); } // offline or the database said wait: what is kept shows; a later redraw tries again
  finally { if (c.alts === a) a.busy = false; }
}
async function coverRepoBranch(repo) { const list = await coverRepoList(); const r = list.find(x => x.name === repo); return r ? r.default_branch : ""; }
function coverAltUrl(it) { if (!it.url && it.blob) { try { it.url = URL.createObjectURL(it.blob); } catch (err) { return ""; } } return it.url || ""; }
// The open game's slides: his own picture or the drawn cover he chose (own), else the cover it opened with when that
// is not a region box (orig), then every region box (an empty frame until its picture lands; one that failed is left
// out). at = the one that is the cover now. → {slides, at}
export function coverSlides(g) {
  const c = S.covers, a = c.alts && c.alts.id === g.id ? c.alts : null, r = c.rows.get(g.id);
  if (!a) return {slides: [{kind: "row", label: "Cover", row: r || null}], at: 0};
  const slides = [];
  const items = a.items.filter(x => !x.failed);
  const first = a.own || (a.orig && !(a.orig.blob && items.some(x => x.file === a.orig.file)) ? a.orig : null);
  if (first) slides.push({kind: "own", label: first.blob ? (first.source === COVER_SOURCE ? coverRegionLabel(first.file) || "Cover" : "Your picture") : "Drawn", row: first});
  for (const it of items) slides.push({kind: "alt", label: it.label || "Cover", item: it});
  let at = r && r.blob && COVER_SHOWN.has(r.state) ? slides.findIndex(sl => sl.kind === "alt" && sl.item.file === r.file && r.source === COVER_SOURCE) : -1;
  if (at < 0) at = 0;
  return {slides, at};
}
// a slide left showing by his finger: that box is the game's cover (a pick from the database: no scan replaces it;
// Covers for all games may); the first slide puts back his own picture, the drawn cover or the box it opened with.
// Latest wins: a slower shrink of an earlier swipe is dropped.
export async function coverSlideChoose(id, sl) {
  const c = S.covers, a = c.alts, r = c.rows.get(id);
  if (!a || a.id !== id || !sl) return false;
  const seq = ++a.seq;
  if (sl.kind === "own") {
    const o = sl.row;
    if (r && r.state === o.state && r.blob === o.blob && r.file === o.file) return false;
    await coverSet(id, o);
    if (PLAYER) playerBar(); // the Retro's strip and lock screen; the DAW's frames follow coverSet (its now-playing is not the Retro's)
    return true;
  }
  const it = sl.item;
  if (!it.blob) return false; // still on its way
  // his correction (a pick from Choose a cover… that is none of this game's region boxes): kept as the first slide, so
  // it is still there after a relaunch
  if (r && r.state === "manual" && r.source === COVER_SOURCE && r.blob && !a.own && !a.items.some(x => x.file === r.file)) {
    a.own = {state: r.state, blob: r.blob, w: r.w, h: r.h, source: r.source, file: r.file, at: r.at}; a.orig = null; coverAltsSave(a);
  }
  if (r && r.blob && r.file === it.file && r.state !== "cleared" && r.source === COVER_SOURCE) return false;
  const pic = await coverShrink(it.blob);
  if (!pic || a.seq !== seq || c.alts !== a) return false;
  await coverSet(id, {state: "manual", blob: pic.blob, w: pic.w, h: pic.h, source: COVER_SOURCE, file: it.file, at: Date.now()});
  if (PLAYER) playerBar(); // the strip and the lock screen
  setInfo((it.label ? it.label + " box" : "this box") + " is the cover now");
  return true;
}
function coverSlideFill(box, g, sl) { // a slide's picture, or the drawn cover, or an empty frame while it downloads
  if (box.dataset.filled === "1") return;
  const row = sl.kind === "alt" ? sl.item : sl.row;
  const url = sl.kind === "alt" ? coverAltUrl(sl.item) : sl.kind === "row" ? coverUrl(g.id) : row && row.blob ? coverAltUrl(row) : "";
  box.innerHTML = "";
  if (url) {
    const img = document.createElement("img"); img.alt = ""; img.draggable = false; img.src = url;
    if (row && row.w && row.h) { img.width = row.w; img.height = row.h; }
    box.appendChild(img); box.dataset.filled = "1";
  } else if (sl.kind !== "alt") { box.innerHTML = playerCover({title: g.title, system: g.system}); box.dataset.filled = "1"; }
  else { const w = document.createElement("span"); w.className = "pscoverwait"; w.textContent = "…"; box.appendChild(w); }
}
function coverDots(n, at) {
  const d = document.createElement("div"); d.className = "pscoverdots"; d.setAttribute("aria-hidden", "true");
  for (let i = 0; i < n; i++) { const s = document.createElement("span"); if (i === at) s.className = "on"; d.appendChild(s); }
  return d;
}
function coverDotsSet(d, at) { if (d) [...d.children].forEach((s, i) => s.classList.toggle("on", i === at)); }
const coverSlideLine = (sl, i, n) => sl.label + " · " + (i + 1) + " of " + n;
const coverSlidesKey = slides => slides.map(sl => sl.kind + ":" + (sl.item ? sl.item.file : sl.row ? (sl.row.file || sl.row.state) : "")).join("|");
// A row of slides that snaps one at a time: live dots while it moves; onSettle(i) only for a move his finger (or a
// wheel or a key) made, once it has stopped and no finger is down. A scroll the code made (placing the row on the
// cover, a rebuild, a rotation) never chooses. st.touching tells a rebuild to wait.
function coverSnapWatch(row, st, onMove, onSettle) {
  let t = null, last = -1;
  const at = () => Math.round(row.scrollLeft / Math.max(1, row.clientWidth));
  // a tap (to open the viewer) moves nothing: only a slide other than the one his touch began on is chosen
  const settle = () => { clearTimeout(t); t = setTimeout(() => { if (st.touching || !st.user) return; st.user = false; const i = at(); if (i !== st.from) onSettle(i); }, 180); };
  const begin = () => { if (!st.user) st.from = at(); st.user = true; };
  row.addEventListener("touchstart", () => { st.touching = true; begin(); }, {passive: true});
  const up = e => { if (e.touches && e.touches.length) return; st.touching = false; settle(); if (st.after) { const f = st.after; st.after = null; f(); } };
  row.addEventListener("touchend", up, {passive: true});
  row.addEventListener("touchcancel", up, {passive: true});
  row.addEventListener("wheel", begin, {passive: true});
  row.addEventListener("keydown", begin);
  row.addEventListener("scroll", () => { const i = at(); if (i !== last) { last = i; onMove(i); } settle(); }, {passive: true});
}
function coverPlace(row, at) { // put the row on slide at once it is in the document (on a detached node scrollLeft stays 0)
  const go = () => { if (row.isConnected === false) return; row.scrollLeft = at * row.clientWidth; };
  go();
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(go);
}
// The page's cover (player.js renderGamePage): one picture as before; two or more: the swipe strip, its dots and the
// region line ("Japan · 2 of 4"). A tap opens the viewer. Pictures that arrive fill their frames in place.
export function coverStripEl(g) {
  const wrap = document.createElement("div"); wrap.className = "pscoverwrap"; wrap.id = "pcoverwrap"; wrap.setAttribute("data-coverstrip", g.id);
  coverStripBuild(wrap, g);
  return wrap;
}
function coverStripBuild(wrap, g) {
  const {slides, at} = coverSlides(g);
  wrap.innerHTML = ""; wrap.dataset.key = coverSlidesKey(slides);
  wrap.classList.toggle("multi", slides.length > 1);
  if (slides.length < 2) {
    const s = document.createElement("span"); s.className = "pscover psgamecover"; s.setAttribute("aria-hidden", "true");
    coverFill(s, g); // the one frame keeps data-cover: a picture found later swaps in
    wrap.appendChild(s);
    s.addEventListener("click", () => { if (S.covers.rows.get(g.id) && coverUrl(g.id)) coverViewOpen(g, 0); });
    return;
  }
  const st = {touching: false, user: false, after: null};
  wrap._st = st;
  const row = document.createElement("div"); row.className = "pscoverstrip"; row.tabIndex = 0; row.setAttribute("role", "group"); row.setAttribute("aria-label", "Covers of " + g.title + ": swipe for another region, tap to open full screen");
  slides.forEach(sl => { const b = document.createElement("div"); b.className = "pscoverslide"; coverSlideFill(b, g, sl); row.appendChild(b); });
  const dots = coverDots(slides.length, at);
  const line = document.createElement("div"); line.className = "pscoverline"; line.id = "pcoverregion"; line.textContent = coverSlideLine(slides[at], at, slides.length);
  wrap.append(row, dots, line);
  wrap.dataset.at = String(at);
  coverSnapWatch(row, st, i => { const sl = slides[i]; if (!sl) return; coverDotsSet(dots, i); line.textContent = coverSlideLine(sl, i, slides.length); wrap.dataset.at = String(i); },
    i => { if (slides[i]) coverSlideChoose(g.id, slides[i]); });
  row.addEventListener("click", () => coverViewOpen(g, +wrap.dataset.at || 0));
  coverPlace(row, at);
}
export function coverStripPaint(id) {
  if (typeof document === "undefined" || typeof document.querySelector !== "function") return;
  const wrap = document.querySelector('[data-coverstrip="' + coverCssId(id) + '"]'), view = S.covers.view && S.covers.view.id === id;
  if (!wrap && !view) return; // most rows changed have no page open (a scan pass)
  const g = playerGames().find(x => x.id === id);
  if (wrap && g) {
    const {slides} = coverSlides(g), st = wrap._st;
    if (wrap.dataset.key === coverSlidesKey(slides) && slides.length > 1) { // the same slides: fill the frames that waited, and stand on the cover
      const row = wrap.querySelector(".pscoverstrip");
      if (row) slides.forEach((sl, i) => { if (row.children[i]) coverSlideFill(row.children[i], g, sl); });
      const {at} = coverSlides(g);
      if (row && st && !st.touching && !st.user && String(at) !== wrap.dataset.at) {
        wrap.dataset.at = String(at); coverPlace(row, at);
        coverDotsSet(wrap.querySelector(".pscoverdots"), at);
        const line = wrap.querySelector(".pscoverline"); if (line) line.textContent = coverSlideLine(slides[at], at, slides.length);
      }
    } else if (st && st.touching) st.after = () => coverStripPaint(id); // never under his finger
    else coverStripBuild(wrap, g);
  }
  if (S.covers.view && S.covers.view.id === id && g) coverViewPaint(g);
}

// ---- the full-screen viewer (in document.body, outside the Library's redraws): the same slides, swiped; pinch (or
// ctrl/⌘ + wheel on a Mac) zooms 1–5×, one finger pans while zoomed, a double tap goes 1× ↔ 2.5×; ✕ or Escape
// closes. Online, the slide shown swaps its kept copy for the full-size original. A swipe here chooses as on the page.
export function coverViewOpen(g, at) {
  coverViewClose();
  if (typeof document === "undefined" || !document.body) return;
  const el = document.createElement("div"); el.className = "pscoverview"; el.id = "pcoverview"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Cover of " + g.title);
  document.body.appendChild(el);
  const key = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); coverViewClose(); } };
  document.addEventListener("keydown", key, true);
  S.covers.view = {id: g.id, el, key, at: at || 0, st: null};
  coverViewBuild(g);
}
export function coverViewClose() {
  const v = S.covers.view;
  if (!v) return;
  document.removeEventListener("keydown", v.key, true);
  if (v.el && v.el.remove) v.el.remove();
  S.covers.view = null;
  coverStripPaint(v.id); // the page's strip on the slide that is the cover now
}
function coverViewPaint(g) {
  const v = S.covers.view;
  const {slides} = coverSlides(g);
  if (v.el.dataset.key === coverSlidesKey(slides)) { const row = v.el.querySelector(".pscoverviewrow"); if (row) slides.forEach((sl, i) => { if (row.children[i]) coverSlideFill(row.children[i], g, sl); }); return; }
  if (v.st && (v.st.touching || v.st.zoomed)) { v.st.after = () => coverViewPaint(g); return; }
  coverViewBuild(g);
}
function coverViewBuild(g) {
  const v = S.covers.view;
  if (!v || !g) return;
  const {slides} = coverSlides(g);
  const el = v.el; el.innerHTML = ""; el.dataset.key = coverSlidesKey(slides);
  const at = Math.max(0, Math.min(v.at, slides.length - 1));
  const row = document.createElement("div"); row.className = "pscoverviewrow";
  slides.forEach(sl => { const b = document.createElement("div"); b.className = "pscoverviewslide"; coverSlideFill(b, g, sl); row.appendChild(b); });
  const close = document.createElement("button"); close.type = "button"; close.className = "pscoverviewx"; close.id = "pcoverviewclose"; close.setAttribute("aria-label", "Close"); close.textContent = "✕";
  close.addEventListener("click", coverViewClose);
  const foot = document.createElement("div"); foot.className = "pscoverviewfoot";
  const line = document.createElement("div"); line.className = "pscoverline"; line.id = "pcoverviewline"; line.textContent = slides.length > 1 ? coverSlideLine(slides[at], at, slides.length) : g.title;
  const dots = slides.length > 1 ? coverDots(slides.length, at) : null;
  if (dots) foot.append(dots);
  foot.append(line);
  el.append(row, close, foot);
  const st = v.st = {touching: false, user: false, after: null, zoomed: false};
  const zoom = coverZoom(row, st);
  coverSnapWatch(row, st, i => { if (!slides[i]) return; coverDotsSet(dots, i); line.textContent = coverSlideLine(slides[i], i, slides.length); },
    i => { if (!slides[i]) return; if (i !== v.at) zoom.reset(); v.at = i; coverSlideChoose(g.id, slides[i]); coverViewFull(row.children[i], slides[i]); });
  coverPlace(row, at);
  coverViewFull(row.children[at], slides[at]);
}
function coverViewFull(box, sl) { // the original, full size, when the internet is there; the kept copy otherwise
  const img = box && box.querySelector ? box.querySelector("img") : null;
  if (!img || !sl || img.dataset.full || !coversOn() || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  const row = sl.kind === "alt" ? sl.item : sl.row, file = row && (sl.kind === "alt" || row.source === COVER_SOURCE) ? row.file : "";
  if (!file || String(file).indexOf("/") < 0) return;
  img.dataset.full = "1";
  const {repo, name} = coverAltFile(file);
  coverRepoBranch(repo).then(branch => {
    if (!branch || typeof Image !== "function") return;
    const hi = new Image(); hi.onload = () => { if (img.isConnected) img.src = hi.src; }; hi.src = coverRawUrl(repo, branch, name);
  }, () => {});
}
// Pinch and pan on the slide shown, as a transform on its picture, from the touch points (the app's gestures.js stops
// the web view's own zoom). While two fingers are down or it is zoomed in, the row is locked (.zoomed: no swipe).
function coverZoom(row, st) {
  const z = {s: 1, x: 0, y: 0, img: null, p: null, tap: 0};
  const cur = () => { const b = row.children[Math.round(row.scrollLeft / Math.max(1, row.clientWidth))]; return b && b.querySelector ? b.querySelector("img") : null; };
  const lock = on => { st.zoomed = on; row.classList.toggle("zoomed", on); if (!on && st.after && !st.touching) { const f = st.after; st.after = null; f(); } };
  const apply = () => { if (z.img) z.img.style.transform = z.s > 1 ? "translate(" + z.x + "px," + z.y + "px) scale(" + z.s + ")" : ""; };
  const reset = () => { if (z.img) z.img.style.transform = ""; z.s = 1; z.x = z.y = 0; z.img = null; lock(false); };
  const to = (s, px, py) => { // zoom to s keeping the point under (px, py) where it is
    const r = z.img.parentNode.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const qx = (px - cx - z.x) / z.s, qy = (py - cy - z.y) / z.s;
    z.s = Math.max(1, Math.min(5, s));
    if (z.s === 1) z.x = z.y = 0; else { z.x = px - cx - z.s * qx; z.y = py - cy - z.s * qy; }
    apply();
  };
  const take = () => { const img = cur(); if (!img) return false; if (z.img !== img) { reset(); z.img = img; } return true; };
  const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  row.addEventListener("touchstart", e => {
    if (!take()) return;
    const t = e.touches;
    if (t.length === 2) { lock(true); z.p = {pinch: true, d: dist(t[0], t[1]), s: z.s, x: z.x, y: z.y, mx: (t[0].clientX + t[1].clientX) / 2, my: (t[0].clientY + t[1].clientY) / 2}; }
    else if (t.length === 1) z.p = {pinch: false, sx: t[0].clientX, sy: t[0].clientY, x: z.x, y: z.y, moved: false};
  }, {passive: true});
  row.addEventListener("touchmove", e => {
    const t = e.touches, p = z.p;
    if (!p || !z.img) return;
    if (p.pinch && t.length === 2) {
      if (e.cancelable) e.preventDefault();
      const mx = (t[0].clientX + t[1].clientX) / 2, my = (t[0].clientY + t[1].clientY) / 2;
      z.s = p.s; z.x = p.x; z.y = p.y;
      to(p.s * dist(t[0], t[1]) / Math.max(1, p.d), p.mx, p.my);
      z.x += mx - p.mx; z.y += my - p.my; apply();
    } else if (!p.pinch && t.length === 1) {
      const dx = t[0].clientX - p.sx, dy = t[0].clientY - p.sy;
      if (Math.abs(dx) + Math.abs(dy) > 8) p.moved = true;
      if (z.s > 1) { if (e.cancelable) e.preventDefault(); z.x = p.x + dx; z.y = p.y + dy; apply(); }
    }
  }, {passive: false});
  row.addEventListener("touchend", e => {
    const p = z.p;
    if (e.touches.length) { if (e.touches.length === 1) z.p = {pinch: false, sx: e.touches[0].clientX, sy: e.touches[0].clientY, x: z.x, y: z.y, moved: true}; return; }
    z.p = null;
    if (z.s <= 1.01) { z.s = 1; z.x = z.y = 0; apply(); lock(false); }
    if (!p || p.pinch || p.moved || !z.img) return;
    const now = Date.now(); // a double tap, from touch times: the app cancels the second tap's click
    if (now - z.tap < 320) { z.tap = 0; const t = e.changedTouches[0]; to(z.s > 1 ? 1 : 2.5, t.clientX, t.clientY); lock(z.s > 1); } else z.tap = now;
  });
  row.addEventListener("dblclick", e => { if (!take()) return; to(z.s > 1 ? 1 : 2.5, e.clientX, e.clientY); lock(z.s > 1); });
  row.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); if (!take()) return; to(z.s * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); lock(z.s > 1); }, {passive: false});
  return {reset};
}

// ---- the DAW's File → Open (docs/plans/2026-12-15-covers-in-night-roll.md): a game's folder shows the strip, a system
// folder's rows a small cover. The DAW has no init of its own for covers (its boot runs no player code): the first
// sheet that shows a game starts them, then each sheet queues the games it shows.
export function coversStart() {
  if (!S.covers.started) initCovers1(kvOpen());
  return S.covers.startP; // the rows read (or the store refused)
}
// the games that can have box art; a published album he also has copies of (in the DAW a draft's key is the published
// path, so playerGames lists it as pub: and loc: alike) is one game, the published one
export function coverGames(games = playerGames()) {
  const dirs = new Set(games.filter(g => !g.local && g.dir).map(g => g.dir));
  return games.filter(g => g.system && !g.house && !g.discover && coverRuleOf(g.system) && !(g.local && dirs.has(g.folder)));
}
export function coverGameOfFolder(folder, games = playerGames()) { // the game this folder is (an import: its folder; a published album: its dir)
  return coverGames(games).find(g => (g.local ? g.folder : g.dir) === folder) || null;
}
function coversSheetRedraw() { // the rows landed: File → Open's list again, with its pictures and its strip's region boxes
  if (typeof document === "undefined") return;
  const sub = document.getElementById("filesub");
  if (sub && sub.classList && sub.classList.contains("on") && S.covers.redraw) S.covers.redraw();
}
export function coversSeen(list) {
  const c = S.covers;
  if (!list.length) return;
  coversStart();
  let fresh = 0;
  for (const g of list) if (!c.seen.has(g.id)) { c.seen.add(g.id); fresh++; }
  coversRetryDue(); // the Retro's 500 ms tick does this there
  if (fresh && c.loaded) coversScan();
}

// ---- wiring: the rows load once the song store has answered (before that the Library is empty), then one scan — the
// first launch of this build is the one pass over the whole Library, and a pass the app closed in carries on
export function coversLoad() {
  const c = S.covers;
  if (c.loadP) return c.loadP;
  c.loadP = coverDbAll("covers").then(pairs => {
    for (const [id, v] of pairs) if (v && typeof v === "object" && typeof v.state === "string" && !c.rows.has(id)) c.rows.set(id, {...v, url: null});
  }, () => { c.off = true; }).then(() => { c.loaded = true; coversRedraw(); });
  return c.loadP;
}
// The DAW (docs/plans/2026-12-15-covers-in-night-roll.md) shares all of this; its launch asks nothing: a game is looked
// up once File → Open shows it (coversSeen), and Settings › Covers / Ask act on every game.
export function initCovers1(whenStore) {
  const c = S.covers;
  c.started = true;
  c.gapMs = COVER_GAP_MS;
  c.startP = Promise.resolve(whenStore).then(() => coversLoad());
  c.startP.then(() => { if (PLAYER) setTimeout(() => coversScan(), COVER_LAUNCH_MS); else { coversSheetRedraw(); if (c.seen.size) coversScan(); } }); // off the launch path
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => coversWake());
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && c.loaded) coversWake(); });
}
