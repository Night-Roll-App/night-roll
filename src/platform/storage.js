import { S } from "../state.js";
import { BUNDLED, SITE_REPO, SITE_NSF_REPO, SITE_OLD_OWNER } from "../edition.js";
import { LINK_SONGS } from "./base.js";
import { logErr } from "../hooks.js";
import { kvRawScan, kvState, kvMoves, kvFamily } from "./songstore.js";

// bytes: this device's IndexedDB first (written at import, BEFORE decode —
// Safari's decodeAudioData detaches the input buffer), then the song's
// .audio/ directory wherever the song lives (folder, then site).
export async function idbAudioPut(key, bytes, mime) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction("audio", "readwrite");
      tx.objectStore("audio").put({bytes, mime, t: Date.now()}, key);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
    return true;
  } catch (err) { return false; }
}
export async function idbAudioGet(key) {
  try {
    const db = await idbOpen();
    const rec = await new Promise(res => {
      const r = db.transaction("audio").objectStore("audio").get(key);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
    db.close();
    return rec;
  } catch (err) { return null; }
}
export async function idbAudioDelete(key) {
  try {
    const db = await idbOpen();
    await new Promise(res => { const tx = db.transaction("audio", "readwrite"); tx.objectStore("audio").delete(key); tx.oncomplete = res; tx.onerror = res; });
    db.close();
  } catch (err) { /* nothing to drop */ }
}
// a rename carries the song's recordings (keys "<songKey>|<file>") to the new key;
// without this an unpublished take was orphaned under the old name
export async function idbAudioMove(oldKey, newKey) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction("audio", "readwrite"), st = tx.objectStore("audio");
      const r = st.openCursor(IDBKeyRange.bound(oldKey + "|", oldKey + "|\uffff"));
      r.onsuccess = () => { const c = r.result; if (!c) return; st.put(c.value, newKey + c.key.slice(oldKey.length)); c.delete(); c.continue(); };
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch (err) { /* nothing stored */ }
}
// an imported SoundFont's raw bytes, keyed by slug — same shape/reasons as idbAudioPut/Get
// ("Game instrument libraries" step 4): this device's copy, so an sf2: voice keeps working
// offline and without GitHub even after the tab reloads.
export async function idbSf2Put(slug, bytes) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => { const tx = db.transaction("sf2", "readwrite"); tx.objectStore("sf2").put(bytes, slug); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
    return true;
  } catch (err) { return false; }
}
export async function idbSf2Get(slug) {
  try {
    const db = await idbOpen();
    const bytes = await new Promise(res => { const r = db.transaction("sf2").objectStore("sf2").get(slug); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
    db.close();
    return bytes;
  } catch (err) { return null; }
}
export function draftStoreKey(key) { return "ff1roll-draft-" + key; }
// What fills this device's localStorage, measured (Josh, Retro Dev, 2026-12-03: a full store stopped every song from
// opening and nothing said the store was full): characters of key + value per family of keys ("ff1roll-draft",
// "ff1roll-notes", …), largest first. WebKit and Chromium allow about 5.2 million characters a site.
export const STORE_LIMIT_CHARS = 5242880;
// The Player's song store (platform/songstore.js) adds `store` (what it holds, the move's record, writes waiting after
// an error, what navigator.storage.persist() answered) and `kept` (the old copy: moved-family keys still in
// localStorage, never read since the move). Runs off the launch path (the backfill's line, 3 s in; window.nrStorageLine).
const familyAdd = (fam, k, v) => {
  const n = k.length + v.length, name = kvFamily(k);
  const f = fam.get(name) || {name, count: 0, chars: 0};
  f.count++; f.chars += n; fam.set(name, f);
  return n;
};
const famList = fam => [...fam.values()].sort((x, y) => y.chars - x.chars);
// raw: a previous report's `raw` (localStorage's part), reused instead of scanning every key again
export function storageReport(raw = null) {
  const st = kvState();
  if (!raw) {
    const fam = new Map(), kept = {keys: 0, chars: 0};
    let used = 0, keys = 0;
    try {
      kvRawScan((k, v) => { // localStorage itself, the old copy included: what fills this store
        if (typeof v !== "string") return;
        const n = familyAdd(fam, k, v);
        used += n; keys++;
        if (st.mode !== "off" && kvMoves(k)) { kept.keys++; kept.chars += n; }
      });
    } catch (err) { /* private mode: nothing to count */ }
    raw = {used, keys, families: famList(fam), kept};
  }
  const r = {used: raw.used, keys: raw.keys, families: raw.families};
  Object.defineProperty(r, "raw", {value: raw, enumerable: false}); // not part of the report's JSON
  if (st.mode === "off") return r;
  const kept = raw.kept;
  const sfam = new Map();
  let schars = 0;
  if (st.map) for (const [k, v] of st.map) schars += familyAdd(sfam, k, v);
  r.store = {mode: st.mode, reason: st.reason || "", keys: st.map ? st.map.size : 0, chars: schars, families: famList(sfam),
    moved: st.moved, early: st.early, failed: st.failed, persist: st.persist, persisted: st.persisted};
  r.kept = kept;
  return r;
}
export function storageReportLine(r = storageReport()) {
  const kb0 = n => n >= 10240 ? Math.round(n / 1024) + " K" : (n / 1024).toFixed(1) + " K"; // the localStorage-only line, as it was
  const s = r.store, persist = s ? "persist: " + (s.persist || "unknown") + (s.persisted == null ? "" : ", persisted " + s.persisted) : "";
  const kb = s && s.mode === "live" ? n => n >= 10240 ? Math.round(n / 1024).toLocaleString("en-US") + " K" : kb0(n) : kb0;
  const top = fams => fams.slice(0, 6).map(f => f.name + " " + f.count + " × = " + kb(f.chars));
  const ls = kb(r.used) + " of about " + kb(STORE_LIMIT_CHARS) + " characters";
  const pct = " (" + Math.round(100 * r.used / STORE_LIMIT_CHARS) + "%)";
  if (s && s.mode === "live") {
    const n = x => x.toLocaleString("en-US");
    const mv = s.moved ? "moved " + String(new Date(s.moved.at).toISOString()).slice(0, 10) + ", " + n(s.moved.count) + " of " + n(s.moved.count) + " verified, sha " + String(s.moved.sha).slice(0, 8) : "move not recorded";
    return "storage: song list in IndexedDB, " + n(s.keys) + " keys, " + kb(s.chars) + " characters (" + top(s.families).join(", ") + "); " + mv +
      (s.failed ? "; " + s.failed + " change" + (s.failed === 1 ? "" : "s") + " waiting to be saved" : "") +
      (s.early && s.early.n ? "; " + s.early.n + " touched before the store was ready (" + s.early.families.join(", ") + ")" : "") +
      "; localStorage " + ls + pct + ", of it " + kb(r.kept.chars) + " is the old copy kept (" + n(r.kept.keys) + " keys); " + persist;
  }
  const line = "storage: " + kb(r.used) + " of about " + kb(STORE_LIMIT_CHARS) + " characters used" + pct + ", " + r.keys + " keys — " + top(r.families).join(", ");
  if (s) return line + " — song list still in localStorage (" + (s.mode === "opening" ? "the store is still opening" : s.reason || s.mode) + ")" + (s.persist ? "; " + persist : "");
  return line;
}
// ---------------------------------------------------------------- NSF import
// Import… byte-sniffs the picked file: MIDI loads as before; an NSF (NESM
// header) opens the capture panel instead. Capture runs the ROM's play
// routine through the SAME 6502/APU pipeline that dumped the FF1 album
// (tools/nsf/*.mjs, dynamically imported off Pages — one code path, zero
// drift), loop-detects, trims to intro + one pass, grid-fits a tempo, and
// stashes each track as a LOCAL draft under albums/imports/<album>/.
// Nothing touches the repo until Commit (Josh's ruling 2026-08-15: audition
// first — a bad capture never gets committed). ✕ the duds in Open → drafts;
// Commit pushes the keepers: .mid + loop rollnotes + album.json + manifest.
// Expansion-chip NSFs (VRC6/VRC7/FDS/MMC5/N163/5B) are refused by parseNSF:
// their lead voices live on the extra chip, so a 2A03-only capture is half
// a song (Lagrange Point: 12 of 31 tracks silent, 2026-09-27).
export const IMP_DIR = "albums/imports/";
// legacy: where captures landed before the console folders (2026-09-27); still read-only
export const CONSOLE_OF = {nsf: "nes", gbs: "game-boy", spc: "snes", vgm: "genesis", psf: "ps1", psf2: "ps2", usf: "n64"};
// NSFs are NEVER committed (.gitignore *.nsf — ROM music stays out of the
// public repo). For chip audio across reloads, the bytes persist in THIS
// device's IndexedDB at import time instead: private, offline, zero
// redistribution. Each device imports the NSF once.
export function idbOpen() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open("ff1roll", 7); // v2: "fs" holds the local-folder handle; v3: "audio" clip bytes; v4: "drafts" = import drafts' notes; v5: "sf2" = imported SoundFont bytes; v6: "repo" = the app's device copies of published files (folder.js readData); v7: "impsrc" = a running import's picked files (impSrcPut)
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains("impsrc")) db.createObjectStore("impsrc");
      if (!db.objectStoreNames.contains("nsf")) db.createObjectStore("nsf");
      if (!db.objectStoreNames.contains("fs")) db.createObjectStore("fs");
      if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio");
      if (!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts");
      if (!db.objectStoreNames.contains("sf2")) db.createObjectStore("sf2");
      if (!db.objectStoreNames.contains("repo")) db.createObjectStore("repo");
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
// A Retro Player import's picked files, kept while it runs so an import the app was closed in can carry on by itself
// at the next launch (Josh #1258: Chrono Trigger stopped at 44 of 92). {id, started, albums: [{kind, label, count,
// titles, files: [{name, bytes}], m3us}]} under its id (a zip or folder from the Retro shell: its address, never its bytes). One at a time: a new import replaces whatever was kept. Only
// ever a copy of what he picked — deleted when the import finishes or is stopped; his songs are never in here.
export async function impSrcPut(rec) {
  try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("impsrc", "readwrite"), st = tx.objectStore("impsrc"); st.clear(); st.put(rec, rec.id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch (err) { return false; }
}
export async function impSrcGet() { // the kept import, or null (its per-song progress records are not one)
  try { const db = await idbOpen(); const all = await new Promise(res => { const r = db.transaction("impsrc").objectStore("impsrc").getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); }); db.close(); return all.filter(r => r && Array.isArray(r.albums)).sort((a, b) => (b.started || 0) - (a.started || 0))[0] || null; } catch (err) { return null; }
}
export async function impSrcDelete(id) {
  try { const db = await idbOpen(); await new Promise(res => { const tx = db.transaction("impsrc", "readwrite"), st = tx.objectStore("impsrc"); st.delete(id); st.delete(impProgRange(id)); tx.oncomplete = res; tx.onerror = res; }); db.close(); return true; } catch (err) { return false; }
}
// How far each album of the kept import got, song by song (#1402): a small record per album beside the kept pick, under
// "prog:<id>:<album>" — {songs: {n: {st, key, msg}}, run: {n, hits} (the song being captured), end: {ok, bad}}. Written
// once per song (capture.js impProgStart), so the next launch resumes at the next song even when the jobs mirror lost
// the last one. impSrcPut's clear and impSrcDelete take them with the pick.
const impProgRange = id => IDBKeyRange.bound("prog:" + id + ":", "prog:" + id + ":\uffff");
export async function impProgPut(id, album, rec) {
  try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("impsrc", "readwrite"); tx.objectStore("impsrc").put(rec, "prog:" + id + ":" + album); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch (err) { return false; }
}
export async function impProgGet(id) { // {album: rec} for kept import id; {} when there are none
  try {
    const db = await idbOpen();
    const out = await new Promise(res => {
      const r = db.transaction("impsrc").objectStore("impsrc").openCursor(impProgRange(id)), o = {};
      r.onsuccess = () => { const c = r.result; if (!c) { res(o); return; } o[String(c.key).split(":").pop()] = c.value; c.continue(); };
      r.onerror = () => res(o);
    });
    db.close(); return out;
  } catch (err) { return {}; }
}
// The app's device copy of a published file (.mid, album.json, annotations):
// {bytes: ArrayBuffer, t} under "songs:<path>" / "analysis:<path>". A copy of
// what the repo holds, never the only copy of anything (the repo is).
export async function idbRepoGet(key) {
  try { const db = await idbOpen(); const v = await new Promise(res => { const r = db.transaction("repo").objectStore("repo").get(key); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); db.close(); return v; } catch (err) { return null; }
}
export async function idbRepoPut(key, bytes) {
  try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("repo", "readwrite"); if (bytes) tx.objectStore("repo").put({bytes, t: Date.now()}, key); else tx.objectStore("repo").delete(key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch (err) { return false; }
}
export function idbNsfPut(slug, bytes, trackPatch, chipKind, libs) { // libs: {name: bytes} — a set's shared library (PS1 .psflib), merged in
  // serialized: rapid captures fired concurrent read-modify-writes and lost
  // track entries — only 9 of TMNT's 24 songs reached the committed chip map
  const p = S._idbQueue.then(() => idbNsfPutNow(slug, bytes, trackPatch, chipKind, libs));
  S._idbQueue = p.catch(() => { /* keep the queue alive */ });
  return p;
}
export async function idbNsfPutNow(slug, bytes, trackPatch, chipKind, libs) {
  try {
    const db = await idbOpen();
    const cur = await new Promise(res => {
      const r = db.transaction("nsf").objectStore("nsf").get(slug);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
    const rec = {bytes: bytes || (cur && cur.bytes), tracks: {...(cur ? cur.tracks : {}), ...(trackPatch || {})}, chip: chipKind || (cur && cur.chip) || "nsf"};
    if ((cur && cur.libs) || libs) rec.libs = {...((cur && cur.libs) || {}), ...(libs || {})};
    await new Promise((res, rej) => {
      const tx = db.transaction("nsf", "readwrite");
      tx.objectStore("nsf").put(rec, slug);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch (err) { /* private mode etc: chip audio stays session-only */ }
}
// an album's stored chip entries for songs that are gone (a replaced import, capture.js impReplaceFinish): their
// records — and a per-file set's own file bytes in them — go; the album's other entries and bytes stay
export function idbNsfDropTracks(slug, bases) {
  const p = S._idbQueue.then(async () => {
    try {
      const db = await idbOpen();
      const cur = await new Promise(res => { const r = db.transaction("nsf").objectStore("nsf").get(slug); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
      if (cur && cur.tracks) {
        for (const b of bases) delete cur.tracks[b];
        await new Promise((res, rej) => { const tx = db.transaction("nsf", "readwrite"); tx.objectStore("nsf").put(cur, slug); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      }
      db.close();
    } catch (err) { /* no IndexedDB: nothing stored */ }
  });
  S._idbQueue = p.catch(() => {});
  return p;
}
// ---- big drafts (2026-09-27; Josh imported Chrono Trigger's 92 songs on the
// iPad: "quota has been exceeded", and the album vanished). localStorage
// holds ~5 MB per site and 92 captured SNES songs are 6 MB of notes. An
// import's or local MIDI's draft keeps a small STUB in localStorage
// (flags, title, tempo, meter — everything the lists and Publish read
// synchronously) with tracksRef: 1, and its tracks in IndexedDB "drafts"
// under the same key. His own compositions stay whole in localStorage:
// small, synchronous, proven. Reads that need notes (open, load, commit)
// go through draftRead; every writer goes through draftWrite; ✕/rename/
// revert keep the store in step. All IDB traffic rides _idbQueue so a
// put, a rename and the open that follows land in order.
export function draftInIdb(key) { // big drafts (captures, imported files) keep their notes in IndexedDB; compositions stay whole in localStorage
  return typeof indexedDB !== "undefined" && (key.startsWith(IMP_DIR) || key.startsWith("local/") ||
    Object.values(CONSOLE_OF).some(c => key.startsWith("albums/" + c + "/")));
}
export function idbDraftOp(fn) { const p = S._idbQueue.then(fn); S._idbQueue = p.catch(() => { /* keep the queue alive */ }); return p; }
// true once the notes landed
export function idbDraftGet(key) { return idbDraftOp(async () => { try { const db = await idbOpen(); const v = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").get(key); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); db.close(); return v; } catch (err) { return null; } }); }
// A song's saved undo history (src/model/undo-persist.js) lives in the SAME
// "drafts" store under "undo:<song key>" — no schema bump — as one JSON string.
// It dies with the draft (idbDraftDelete) and follows a rename (idbDraftMove).
// No IndexedDB (the vm harness) = no persisted history, never a localStorage
// copy: that store is small, enumerated by the backup, and holds the draft.
export function undoRecKey(key) { return "undo:" + key; }
export function idbUndoGet(key) { return idbDraftOp(async () => { try { const db = await idbOpen(); const v = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").get(undoRecKey(key)); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); db.close(); return typeof v === "string" ? v : null; } catch (err) { return null; } }); }
export function idbUndoPut(key, json) { return idbDraftOp(async () => { try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(json, undoRecKey(key)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch (err) { return false; } }); }
export function idbUndoDelete(key) { return idbDraftOp(async () => { try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").delete(undoRecKey(key)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch (err) { /* nothing stored */ } }); }
// Read through the queue, so every put queued before has landed (or failed): does key's notes record exist; every
// key that has one. null = no IndexedDB here (the vm, private mode) — the caller trusts the stub as before.
export function idbDraftHas(key) { return idbDraftOp(async () => { try { const db = await idbOpen(); const n = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").count(key); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); db.close(); return n == null ? null : n > 0; } catch (err) { return null; } }); }
export function idbDraftKeys() { return idbDraftOp(async () => { try { const db = await idbOpen(); const keys = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").getAllKeys(); r.onsuccess = () => res(r.result || []); r.onerror = () => res(null); }); db.close(); return keys ? new Set(keys.map(String)) : null; } catch (err) { return null; } }); }
export function idbDraftDelete(key) { return idbDraftOp(async () => { try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").delete(key); tx.objectStore("drafts").delete(undoRecKey(key)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch (err) { /* nothing stored */ } }); }
export function idbDraftMove(oldKey, newKey) { return idbDraftOp(async () => { try { const db = await idbOpen(); const v = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").get(oldKey); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); const u = await new Promise(res => { const r = db.transaction("drafts").objectStore("drafts").get(undoRecKey(oldKey)); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); if (u !== null) await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(u, undoRecKey(newKey)); tx.objectStore("drafts").delete(undoRecKey(oldKey)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); if (v !== null) await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(v, newKey); tx.objectStore("drafts").delete(oldKey); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch (err) { /* nothing stored */ } }); }
export async function idbNsfGet(slug) {
  try {
    const db = await idbOpen();
    const rec = await new Promise(res => {
      const r = db.transaction("nsf").objectStore("nsf").get(slug);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
    db.close();
    return rec;
  } catch (err) { return null; }
}
// ---------------------------------------------------- data-location config
// Josh's design (2026-08-17, advisor-reviewed): the app is CONFIGURED with
// where songs, analysis (rollnotes + docs), and NSFs live, so another analyst
// can point their own analysis repo at a shared songs corpus. Read locations
// are BASE URLS ("" = this origin, relative — today's behavior; or any
// https://raw.githubusercontent.com/<owner>/<repo>/<branch> or local server);
// write targets are owner/repo for the GitHub Contents API. One fine-grained
// token (ff1roll-ghtoken) granted per-repo covers all writes.
export function cfg() {
  if (!cfg.c) {
    let c = {};
    try { c = JSON.parse(localStorage.getItem("ff1roll-cfg") || "{}"); } catch (err) { /* corrupt: defaults */ }
    // 2026-09-29: the repos moved to the Night-Roll-App organization. A
    // device's saved settings name the old home; read them as the new one
    // (GitHub redirects old paths for a while, but not forever, and not every
    // write) — one pass, persisted by the next saveCfg.
    // (The old owner's name is derived from the site's repos so that the
    // store build, where those are blank, carries no name of either.)
    for (const now of [SITE_REPO, SITE_NSF_REPO]) if (now && SITE_OLD_OWNER) {
      const old = new RegExp(SITE_OLD_OWNER + "/" + now.split("/")[1].replace(/[.]/g, "\\.") + "(?![\\w.-])", "g");
      for (const k of Object.keys(c)) if (typeof c[k] === "string") c[k] = c[k].replace(old, now);
    }
    // The app edition: "this site" is the app bundle (starters only), so reads
    // default to the repo the user configured — the same place Publish writes
    // (Josh, 2026-09-27, in the app: "why didn't it show the songs that I
    // currently have up there since I put my repo in"). Starters still come
    // from the bundle (readData falls back to it).
    // The derived base is NOT stored (saveCfg persists cfg() whole; a stored
    // base would outlive a repo change) — readBase() computes it per read.
    cfg.c = {
      songsBase: c.songsBase || "",
      analysisBase: c.analysisBase || "",
      // SITE_REPO is "" in the store build: a new user starts with no repo at
      // all (reads come from the bundled starters) until Settings names one.
      songsRepo: c.songsRepo || SITE_REPO,
      analysisRepo: c.analysisRepo || c.songsRepo || SITE_REPO, // a new user's annotations go where their songs go
      // the chip archive is Josh's (public, separate so a takedown can't touch the
      // songs repo); anyone whose songs repo is not this site's starts with none —
      // imported NSFs then stay on the device (Josh, 2026-09-26)
      nsfRepo: c.nsfRepo !== undefined ? c.nsfRepo : (SITE_REPO && (c.songsRepo || SITE_REPO) === SITE_REPO ? SITE_NSF_REPO : ""),
      nsfBase: c.nsfBase || rawBase(c.nsfRepo || (SITE_REPO ? SITE_NSF_REPO : "")),
      // ✦ AI: flat fields (saveCfg is a shallow merge); the key lives apart, like the token
      aiBackend: c.aiBackend === "browser" ? "browser" : "remote",
      aiBrowserModel: c.aiBrowserModel || "Llama-3.2-1B-Instruct-q4f16_1-MLC",
      aiUrl: c.aiUrl || "http://localhost:1234",
      aiModel: c.aiModel || "",
      aiWindow: +c.aiWindow || 8192,
      // Connect your AI (src/ask/connect.js): the company, its model and whether it answers the Ask chat now;
      // the key is never here (localStorage nr-ai-connect-key, this device only)
      aiConnect: {provider: String((c.aiConnect && c.aiConnect.provider) || ""), model: String((c.aiConnect && c.aiConnect.model) || ""), on: !!(c.aiConnect && c.aiConnect.on)},
    };
  }
  return cfg.c;
}
export function saveCfg(patch) {
  const c = {...cfg(), ...patch};
  localStorage.setItem("ff1roll-cfg", JSON.stringify(c));
  cfg.c = null;
}
export function baseJoin(base, path) { return base ? base.replace(/\/+$/, "") + "/" + path : path; }
// what tools/package.mjs ships (ALLOWED_ALBUM_DIRS)
export async function idbFsGet() {
  try {
    const db = await idbOpen();
    const rec = await new Promise(res => {
      const r = db.transaction("fs").objectStore("fs").get("root");
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
    db.close();
    return rec;
  } catch (err) { return null; }
}
export async function idbFsPut(handle) { // null forgets the folder
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction("fs", "readwrite");
      if (handle) tx.objectStore("fs").put(handle, "root"); else tx.objectStore("fs").delete("root");
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch (err) { /* private mode: the folder lasts this session */ }
}
export function readBase(which) { // "songs" | "analysis": the explicit base, else (app edition) the configured repo, else this site
  const c = cfg(), explicit = which === "analysis" ? c.analysisBase : c.songsBase;
  if (explicit) return explicit;
  if (BUNDLED) return rawBase(which === "analysis" ? c.analysisRepo : c.songsRepo); // no repo named: "" = the bundle (starters only)
  return "";
}
// GitHub's raw file host for an owner/repo's main branch; "" for no repo
export function rawBase(repo) { return repo ? "https://raw.githubusercontent.com/" + repo + "/main" : ""; }
export function songsURL(path) { return baseJoin(LINK_SONGS || readBase("songs"), path); }
// .mid, album.json, manifest.json
export function analysisURL(path) { return baseJoin(LINK_SONGS || readBase("analysis"), path); }
// .rollnotes.json + docs (mirror tree: same base)
export function nsfURL(file) { return baseJoin(cfg().nsfBase, file); }
export function repoName(which) { return cfg()[which + "Repo"]; }
export function repoApi(which) { return "https://api.github.com/repos/" + repoName(which) + "/contents/"; }
// Contents-API failure -> an error that names the repo; fine-grained tokens
// make invisible repos 404, so that reads as a scope problem, not a bug
export function apiError(which, r, what) {
  if (r.status === 404 || r.status === 403)
    return new Error(what + ": token can't see " + repoName(which) + " (HTTP " + r.status +
                     ") — edit the token on GitHub and add that repo to it");
  return new Error(what + " → " + repoName(which) + " HTTP " + r.status);
}

export function idbDraftPut(key, tracks) { return idbDraftOp(async () => { try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(tracks, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); return true; } catch (err) { logErr("draft notes could not be stored for " + key.split("/").pop() + ": " + (err && err.message || err)); return false; } }); }
