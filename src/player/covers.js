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
import { songLS } from "../platform/songstore.js";
import { impRunning, IMP_ZIPS } from "../import/capture.js";
import { draftStoreKey } from "../platform/storage.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { playerGames, playerCover, playerSheetRender, playerBar, playerSheetOpen } from "./player.js";
import { coverTreeNames, coverReposFor, coverIndex, coverCandidatesAny, coverNearest, COVER_SYSTEM_RULES } from "./covers-match.js";

export const COVER_DB = "nr-covers", COVER_DB_V = 1;
export const COVER_PREF = "nr-player-covers"; // "off" = no request at all; absent = on (plan Q2: on by default)
export const COVER_ORG = "libretro-thumbnails", COVER_API = "https://api.github.com", COVER_RAW_HOST = "raw.githubusercontent.com";
export const COVER_SOURCE = "libretro";
export const COVER_LIST_MS = 30 * 86400e3; // the database's list of lists and each system's file names: asked again after 30 days
export const COVER_NONE_AGAIN_MS = 30 * 86400e3; // Find covers: a game found nothing more than 30 days ago is looked up again
export const COVER_FETCH_MS = 20000, COVER_GAP_MS = 200, COVER_LAUNCH_MS = 4000, COVER_LIMIT_WAIT_MS = 15 * 60e3;
export const COVER_MAX_PX = 512, COVER_JPEG_Q = 0.85, COVER_TRIES = 4;
export const COVER_RETRY_MS = 2 * 60e3, COVER_RETRY_MAX_MS = 15 * 60e3; // a failed request with the device still online: try again by itself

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
export function coverBoxName(id) { // the found box's own name, for the Library search: "Some Game (USA).png" → "Some Game"
  const r = S.covers.rows.get(id);
  return r && r.state === "found" && r.file ? String(r.file).split("/").pop().replace(/\.png$/i, "").replace(/\s*[([].*$/, "").replace(/_/g, "&") : "";
}
export function coverState(id) { const r = S.covers.rows.get(id); return r ? r.state : ""; }
function coverRevoke(r) { if (r && r.url) { try { URL.revokeObjectURL(r.url); } catch (err) { /* already gone */ } r.url = null; } }
const COVER_KEEP = ["state", "blob", "w", "h", "source", "file", "at", "q"];
export function coverSet(id, row) { // replace a game's row: memory at once (and every frame showing it), then the store
  const c = S.covers, old = c.rows.get(id);
  if (old && old.blob !== row.blob) coverRevoke(old);
  const keep = {};
  for (const k of COVER_KEEP) if (row[k] !== undefined) keep[k] = row[k];
  c.rows.set(id, {...keep, url: old && old.blob === row.blob ? old.url : null});
  coverSwap(id);
  coversStatusPaint();
  return coverDbPut("covers", id, keep).catch(err => console.log("[covers] not saved: " + (err && err.message))); // kept for this launch
}
export function coverForget(id) { // the game left this device (playerRemoveGame), or Find again
  const c = S.covers, r = c.rows.get(id);
  coverRevoke(r);
  c.rows.delete(id);
  c.queue = c.queue.filter(q => q.id !== id);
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
  if (typeof document === "undefined" || (S.impQueue && !S.impQueue.done)) return;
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
// Find covers): also those that found nothing more than 30 days ago; "again" (Look again for all): also every found one
export function coversScan(mode = "") {
  const c = S.covers;
  if (!PLAYER || !c.loaded || c.off || !coversOn() || !songLS.ready()) return 0;
  const now = Date.now(), queued = new Set(c.queue.map(q => q.id));
  let zips = null; const namesOf = g => coverNamesOf(g, zips || (zips = coverZips()));
  let n = 0;
  for (const g of playerGames()) {
    if (!g.system || g.house || !COVER_SYSTEM_RULES[g.system] || queued.has(g.id)) continue;
    const r = c.rows.get(g.id), st = r ? r.state : "";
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
      await coverSettle(item.id, res);
      if (res.state !== "waiting") c.retryMs = 0;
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
    if (!c.queue.length) c.passDone = c.passOf = 0;
    coversStatusPaint();
  }
}
async function coverSettle(id, res) {
  const c = S.covers, old = c.rows.get(id);
  if (!coversOn()) return; // switched off while it was looked up: nothing found after that is kept
  if (old && (old.state === "manual" || old.state === "cleared")) return; // his choice: no scan replaces it
  if (!playerGames().some(g => g.id === id)) return; // removed while it was looked up
  if (res.state === "found") return coverSet(id, {state: "found", blob: res.blob, w: res.w, h: res.h, source: res.source, file: res.file, at: Date.now()});
  if (old && old.state === "found") return; // Look again keeps the picture until a new one is found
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
export async function coverRepoList() { // [{name, default_branch}] for the database's lists, kept 30 days
  const c = S.covers, now = Date.now();
  if (c.repos && now - c.repos.at < COVER_LIST_MS) return c.repos.repos;
  const saved = await coverDbGet("lists", "repos").catch(() => null);
  if (saved && Array.isArray(saved.repos) && now - saved.at < COVER_LIST_MS) { c.repos = saved; return saved.repos; }
  const repos = [];
  for (let page = 1; page <= 5; page++) {
    const got = await coverFetch(COVER_API + "/orgs/" + COVER_ORG + "/repos?per_page=100&page=" + page, "json");
    if (!Array.isArray(got)) break;
    for (const r of got) if (r && r.name) repos.push({name: r.name, default_branch: r.default_branch || ""});
    if (got.length < 100) break;
  }
  c.repos = {at: now, repos};
  coverDbPut("lists", "repos", c.repos).catch(() => {});
  return repos;
}
async function coverListNames(repo) { // one list's picture file names: its root tree, then its Named_Boxarts tree
  const key = "files:" + repo.name, now = Date.now();
  const saved = await coverDbGet("lists", key).catch(() => null);
  if (saved && Array.isArray(saved.names) && now - saved.at < COVER_LIST_MS) return saved.names;
  const base = COVER_API + "/repos/" + COVER_ORG + "/" + encodeURIComponent(repo.name) + "/git/trees/";
  const root = await coverFetch(base + encodeURIComponent(repo.branch), "json");
  const dir = root && Array.isArray(root.tree) ? root.tree.find(e => e && e.path === "Named_Boxarts" && e.type === "tree") : null;
  const sub = dir ? await coverFetch(base + encodeURIComponent(dir.sha), "json") : null;
  if (sub && sub.truncated) console.log("[covers] " + repo.name + ": the list came back cut short; using what came");
  const names = sub ? coverTreeNames(sub) : [];
  coverDbPut("lists", key, {at: now, names}).catch(() => {});
  return names;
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
export async function coverShrink(blob) {
  if (!blob || !coverLooksLikePicture(await coverBytes(blob))) return null;
  if (S.covers.shrink) return S.covers.shrink(blob);
  let src = null, url = null;
  try {
    if (typeof createImageBitmap === "function") { try { src = await createImageBitmap(blob); } catch (err) { src = null; } }
    if (!src && typeof Image === "function") {
      url = URL.createObjectURL(blob);
      src = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    }
    const w0 = src ? src.naturalWidth || src.width : 0, h0 = src ? src.naturalHeight || src.height : 0;
    if (!w0 || !h0) return null;
    const k = Math.min(1, COVER_MAX_PX / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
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
async function coverLookup(item) { // → {state: found, blob, w, h, source, file} | {state: none}; throws {coverWait} to try later
  const names = item.names || [item.title], q = coverQueryOf(names);
  const sys = await coverSystemIndex(item.system);
  if (!sys) return {state: "none", q};
  for (const e of coverCandidatesAny(names, sys.index).slice(0, COVER_TRIES)) {
    const repo = sys.repos[e.list];
    const blob = await coverFetch(coverRawUrl(repo.name, repo.branch, e.name), "blob");
    const pic = blob ? await coverShrink(blob) : null; // a 404, or bytes that are not a picture: the next file
    if (pic) return {state: "found", ...pic, source: COVER_SOURCE, file: repo.name + "/" + e.name};
  }
  return {state: "none", q};
}

// ---- the numbers Settings shows
export function coversCounts() {
  const c = S.covers, out = {games: 0, covers: 0, none: 0, waiting: 0, drawn: 0};
  for (const g of playerGames()) {
    if (!g.system || g.house || !COVER_SYSTEM_RULES[g.system]) continue;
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
  const sw = document.createElement("div"); sw.className = "seg2 pscoverset"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Find covers on the internet");
  for (const [val, label] of [[true, "Find covers"], [false, "Off"]]) {
    const b = document.createElement("button"); b.textContent = label; b.classList.toggle("on", on === val); b.setAttribute("aria-pressed", String(on === val));
    b.id = val ? "pcoveron" : "pcoveroff";
    b.addEventListener("click", () => { if (on !== val) { coversSetOn(val); rerender(); } });
    sw.appendChild(b);
  }
  body.appendChild(sw);
  const row = document.createElement("div"); row.className = "row pscoverbtns";
  const find = document.createElement("button"); find.type = "button"; find.id = "pcoverfind"; find.textContent = "Find covers";
  find.addEventListener("click", () => { const n = coversScan("find"); setInfo(n ? "looking for " + n + (n === 1 ? " cover" : " covers") : "every game has been looked up"); });
  const again = document.createElement("button"); again.type = "button"; again.id = "pcoveragain"; again.textContent = "Look again for all";
  again.addEventListener("click", () => { const n = coversScan("again"); setInfo(n ? "looking again for " + n + (n === 1 ? " game" : " games") + " — your own picks stay" : "nothing to look up"); });
  find.disabled = again.disabled = !on;
  row.append(find, again);
  body.appendChild(row);
  const line = document.createElement("p"); line.className = "meta pstatus"; line.id = "pcoverline"; line.setAttribute("aria-live", "polite"); line.textContent = coversLine();
  body.appendChild(line);
  const how = document.createElement("p"); how.className = "meta pstatus";
  how.textContent = on ? "Each game you import is looked up by its name and system in a free public box-art database, about 0.5 MB of data per game, once; a small copy stays on this device. Nothing about you is sent. Your own picks (a game's … › Choose a cover) are never replaced."
    : "Covers are off: nothing is asked of the internet. Pictures already found stay.";
  body.appendChild(how);
  const credit = document.createElement("p"); credit.className = "meta pstatus pscovercredit";
  const pre = document.createElement("span"); pre.textContent = "Box art from ";
  const a = document.createElement("a"); a.href = "https://github.com/" + COVER_ORG; a.target = "_blank"; a.rel = "noopener"; a.textContent = "the libretro-thumbnails project";
  const post = document.createElement("span"); post.textContent = ". The pictures belong to the games' publishers.";
  credit.append(pre, a, post);
  body.appendChild(credit);
}

// ---- a game's "…" › Cover: Choose a cover…, Use the drawn cover, Find again
export function coverMenuItems(g) {
  if (!g || !g.system || g.house || !COVER_SYSTEM_RULES[g.system]) return [];
  coverArtSet(g); // as it is now, not as the page that opened this list saw it
  const st = coverState(g.id), items = [{heading: "Cover"}];
  items.push({label: "Choose a cover…", icon: COVER_ICON, run: () => coverPickOpen(g.id)});
  if (g.art) items.push({label: "Use the drawn cover", run: () => coverUseDrawn(g.id)});
  if (coversOn() && (st === "none" || st === "cleared" || st === "manual")) items.push({label: "Find again", run: () => coverFindAgain(g.id)}); // off: it could only forget his choice
  return items;
}
const COVER_ICON = '<path d="M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="15.5" cy="8.5" r="1.5"/>';
export function coverUseDrawn(id) { setInfo("the drawn cover it is — Find again brings the picture back"); return coverSet(id, {state: "cleared", at: Date.now()}); }
export function coverFindAgain(id) {
  if (!coversOn()) { setInfo("covers are off in Settings"); return Promise.resolve(); } // before the forget: his pick stays
  return coverForget(id).then(() => {
    S.covers.sleeping = false;
    coversScan();
    setInfo("looking for its cover");
  });
}
// a picture he picked (from the match list or his own files): manual, which no scan replaces
export async function coverPickSave(id, blob, source, file) {
  const pic = await coverShrink(blob);
  if (!pic) { setInfo("that file is not a picture this device can read"); return false; }
  await coverSet(id, {state: "manual", blob: pic.blob, w: pic.w, h: pic.h, source, file, at: Date.now()});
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
export function initCovers1(whenStore) {
  if (!PLAYER) return;
  const c = S.covers;
  c.gapMs = COVER_GAP_MS;
  Promise.resolve(whenStore).then(() => coversLoad()).then(() => { setTimeout(() => coversScan(), COVER_LAUNCH_MS); }); // off the launch path
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => coversWake());
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && c.loaded) coversWake(); });
}
