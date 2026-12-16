// src/player/space.js (layer 4) — Settings › STORAGE in the Retro Player (night-roll#25: a full import of about 1 GB of
// zips grew the app past 4.6 GB). What each kind of thing the app keeps takes on this device, and Clear caches.
//
// Kinds (tools/storage-measure.mjs measures the same kinds for a whole library off the device):
//   games    IndexedDB "ff1roll" › "nsf": every imported game's music files (the originals)
//   songs    "ff1roll" › "drafts" (each song's notes and its undo history) + the song list in "nr-kv"
//   covers   "nr-covers" › "covers": box art, found or picked
//   imports  "ff1roll" › "impsrc" + the shell's Caches/incoming: copies an import keeps while it runs; they go when it ends
//   caches   rendered audio handed to the share sheet (audio/bounce.js, the files at the top of Caches; capped there at
//            EXPORT_CACHE_LIMIT, oldest first) and the cover look-up lists ("nr-covers" › "lists": the box-art
//            database's file names and a game's other region boxes, asked for again when needed)
// Clear caches deletes those two and nothing else: never a game, a song's notes, a mark, a cover (a box he chose is a
// "covers" row; another-region boxes he opened as his own keep their "own" list entry), nor an import's copies.
// Measuring reads every record once (a cursor, one record in memory at a time), so it runs only when Settings shows it,
// at most once a minute, and never while an import runs.
import { S } from "../state.js";
import { idbOpen } from "../platform/storage.js";
import { kvState } from "../platform/songstore.js";
import { nativeCall } from "../platform/native.js";
import { exportCacheFiles, exportCacheDrop, nativeFsHere } from "../audio/bounce.js";
import { coverDbOpen } from "./covers.js";

export const SPACE_AGAIN_MS = 60000;

// what a stored value takes, near enough: bytes of binary data, characters of text, 8 a number
export function spaceValueBytes(v, depth = 0) {
  if (v == null) return 0;
  if (typeof v === "string") return v.length;
  if (typeof v === "number" || typeof v === "boolean") return 8;
  if (typeof v !== "object" || depth > 12) return 0;
  if (v instanceof ArrayBuffer) return v.byteLength;
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (typeof Blob !== "undefined" && v instanceof Blob) return v.size;
  let n = 0;
  if (Array.isArray(v)) { for (const x of v) n += spaceValueBytes(x, depth + 1); return n; }
  if (v instanceof Map) { for (const [k, x] of v) n += spaceValueBytes(k, depth + 1) + spaceValueBytes(x, depth + 1); return n; }
  for (const k of Object.keys(v)) n += k.length + spaceValueBytes(v[k], depth + 1);
  return n;
}
// {bytes, count} of one object store, a record at a time; keyFilter(key) → false leaves a record out
function spaceStoreBytes(db, store, keyFilter) {
  return new Promise(res => {
    const out = {bytes: 0, count: 0};
    let tx;
    try { if (!db.objectStoreNames.contains(store)) { res(out); return; } tx = db.transaction(store); } catch (err) { res(out); return; }
    const rq = tx.objectStore(store).openCursor();
    rq.onsuccess = () => {
      const c = rq.result;
      if (!c) return;
      if (!keyFilter || keyFilter(c.key)) { out.bytes += spaceValueBytes(c.value) + spaceValueBytes(c.key); out.count++; }
      c.continue();
    };
    tx.oncomplete = () => res(out);
    tx.onerror = tx.onabort = () => res(out);
  });
}
async function spaceDirBytes(path, depth = 0) { // a folder of the app's Caches, through the Filesystem plugin
  if (depth > 6) return 0;
  try {
    const r = await nativeCall("Filesystem", "readdir", {path, directory: "CACHE"});
    let n = 0;
    for (const f of (r && r.files) || []) n += f.type === "directory" ? await spaceDirBytes(path + "/" + f.name, depth + 1) : (+f.size || 0);
    return n;
  } catch (err) { return 0; }
}
const coverListKept = (key, v) => typeof key === "string" && key.startsWith("alts:") && v && v.own; // his own region box's list

export async function spaceMeasure() {
  const r = {games: 0, songs: 0, covers: 0, imports: 0, audio: 0, lists: 0, caches: 0, at: Date.now()};
  try {
    const db = await idbOpen();
    r.games = (await spaceStoreBytes(db, "nsf")).bytes;
    r.songs = (await spaceStoreBytes(db, "drafts")).bytes;
    r.imports = (await spaceStoreBytes(db, "impsrc")).bytes;
    db.close();
  } catch (err) { /* no IndexedDB: nothing kept there */ }
  const kv = kvState();
  if (kv && kv.map) for (const [k, v] of kv.map) r.songs += k.length + (typeof v === "string" ? v.length : 0);
  try {
    const cdb = await coverDbOpen();
    r.covers = (await spaceStoreBytes(cdb, "covers")).bytes;
    r.lists = (await spaceStoreBytes(cdb, "lists")).bytes;
  } catch (err) { /* covers off or no IndexedDB */ }
  if (nativeFsHere()) {
    r.audio = (await exportCacheFiles()).reduce((n, f) => n + f.size, 0);
    r.imports += await spaceDirBytes("incoming");
  }
  r.caches = r.audio + r.lists;
  return r;
}
// Clear caches: the rendered audio in Caches and the cover look-up lists. → bytes freed (as measured before)
export async function spaceClearCaches() {
  const files = await exportCacheFiles();
  let freed = await exportCacheDrop(files);
  try {
    const cdb = await coverDbOpen();
    freed += await new Promise(res => {
      let n = 0;
      const tx = cdb.transaction("lists", "readwrite"), st = tx.objectStore("lists"), rq = st.openCursor();
      rq.onsuccess = () => {
        const c = rq.result;
        if (!c) return;
        if (!coverListKept(c.key, c.value)) { n += spaceValueBytes(c.value) + spaceValueBytes(c.key); c.delete(); }
        c.continue();
      };
      tx.oncomplete = () => res(n);
      tx.onerror = tx.onabort = () => res(0);
    });
  } catch (err) { /* no covers database */ }
  if (S.covers) S.covers.repos = null; // the in-memory copy of the lists' list: asked for again like the stored one
  return freed;
}

export function spaceFmt(n) {
  if (!(n > 0)) return "0 MB";
  if (n < 1048576) return (n < 102400 ? "under 0.1" : (n / 1048576).toFixed(1)) + " MB";
  if (n < 1073741824) return (n < 10485760 ? (n / 1048576).toFixed(1) : Math.round(n / 1048576)) + " MB";
  return (n / 1073741824).toFixed(2) + " GB";
}
// the measure Settings shows: kept in S.player.space {res, busy, err}; a fresh one at most once a minute
export function spaceRefresh(force, after) {
  const sp = S.player.space || (S.player.space = {res: null, busy: false});
  if (sp.busy) return sp.busy;
  if (!force && sp.res && Date.now() - sp.res.at < SPACE_AGAIN_MS) return Promise.resolve(sp.res);
  sp.busy = spaceMeasure().then(res => { sp.res = res; return res; }, () => sp.res).finally(() => { sp.busy = false; if (after) after(); });
  return sp.busy;
}
