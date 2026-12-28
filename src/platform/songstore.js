// src/platform/songstore.js — the Retro Player's per-song records out of localStorage (docs/plans/2026-12-03-retro-
// stub-store.md). Josh's iPhone held 13,198 import stubs in localStorage, 10,465,742 of its 10,485,760 bytes, and
// when it filled every song open failed. In the Player those records now live in IndexedDB database "nr-kv" (store
// "kv": rows {k, v}, the same key and the same string as before; store "meta": the migration's marker), read through
// one in-memory Map so every read stays synchronous.
//
// songLS is the one door: getItem / setItem / removeItem / keys / flush / ready. A key kvMoves() does not claim goes
// straight to localStorage, so a caller never has to know which store a key is in. Modes (S.kv.mode):
//   off     — not the Player, no indexedDB, or window.__NR_KV_OFF: localStorage's own calls, throwing as they throw.
//   opening — the Player before kvOpen() settles: moved keys read as absent and writes to them are queued. An absent
//             answer here means "not known yet", never "gone": nothing may delete or prune on it (songLS.ready()).
//   live    — the Map answers; changes go to IndexedDB in one transaction per turn, in order (a failed batch blocks
//             every later one, so the store always holds a prefix of what the Map saw).
//   legacy  — IndexedDB could not be opened or the copy not verified: localStorage, as before the move. If the list
//             had moved on an earlier launch (the hint nr-kv), the old copy is read-only and changes last this launch.
//
// The old localStorage keys are never written or removed once copied: before the marker they are the truth, after it
// the store is, and an eviction of the store copies them again.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { logErr, setInfo, updateSyncBtn } from "../hooks.js";
import { sha256Hex } from "./export-core.js";

export const KV_DB = "nr-kv", KV_HINT = "nr-kv";
// where an import's stub lives: storage.js IMP_DIR and every CONSOLE_OF folder (tests/songstore.test.mjs holds the two equal)
export const KV_DRAFT_DIRS = ["albums/imports/", "albums/nes/", "albums/game-boy/", "albums/snes/", "albums/genesis/", "albums/ps1/", "albums/ps2/", "albums/n64/"];
export const KV_PREFIXES = ["ff1roll-notes-", "ff1roll-ts-", "ff1roll-view-", "ff1roll-range-", "ff1roll-secdepth-", "ff1roll-loud:", "nr-imp-trash-"];
export const KV_NAMES = ["nr-imported-zips", "nr-imp-plans", "ff1roll-impsrc", "nr-cloud-state", "nr-listen", "nr-lists", "nr-import-checks"]; // nr-cloud-state: iCloud slice 8 bookkeeping (one entry per song with a loop); nr-listen: listening time and plays (player/listen.js); nr-lists: favorites and playlists (player/lists.js); nr-import-checks: what the test of each import found (import/import-check.js)
export const KV_CHUNK = 500;
export const KV_OPEN_MS = 5000, KV_LIMIT_MS = 30000, KV_WRITE_MS = 10000;
// Which keys live in nr-kv. A draft moves only when it is an import's stub (its notes are in IndexedDB already); a
// local/ draft or a whole one stays in localStorage, written at once (versions.js localDraftWrite relies on that).
export function kvMoves(k) {
  if (typeof k !== "string") return false;
  if (k.startsWith("ff1roll-draft-")) { const p = k.slice(14); return KV_DRAFT_DIRS.some(d => p.startsWith(d)); }
  for (const p of KV_PREFIXES) if (k.startsWith(p)) return true;
  return KV_NAMES.includes(k);
}
export function kvFamily(k) { const m = /^[\w.]+?-[a-z]+/i.exec(k); return m ? m[0] : k; }

export function kvState() {
  if (S.kv) return S.kv;
  let off = !PLAYER || typeof indexedDB === "undefined", chunk = KV_CHUNK;
  // __NR_KV_OFF: the Debug app's -nrKvOff (an old build's storage, for MigrateStoreUITests); __NR_KV_CHUNK: the vm's
  // kill-point tests copy in small chunks
  try { if (typeof window !== "undefined") { if (window.__NR_KV_OFF) off = true; if (+window.__NR_KV_CHUNK > 0) chunk = +window.__NR_KV_CHUNK; } } catch (err) { /* no window */ }
  S.kv = {mode: off ? "off" : "opening", reason: off ? "off" : "", map: null, overlay: null, collect: null, batches: [], writing: false,
    failed: 0, failSaid: false, waiters: [], nextId: 1, done: 0, db: null, early: {n: 0, families: []}, earlyOps: [],
    chunk, moved: null, persist: null, persisted: null, readyMs: null, migrated: false, restored: false, channel: null, onRemote: [], opening: null, rawDepth: 0};
  return S.kv;
}

// ---- the door
function kvEarly(st, k) { st.early.n++; const f = kvFamily(k); if (st.early.families.length < 5 && !st.early.families.includes(f)) st.early.families.push(f); }
export const songLS = {
  getItem(k) {
    const st = kvState();
    if (st.mode === "off" || !kvMoves(k)) return localStorage.getItem(k);
    if (st.mode === "live") return st.map.has(k) ? st.map.get(k) : null;
    if (st.mode === "opening") { kvEarly(st, k); return null; }
    if (st.overlay && st.overlay.has(k)) return st.overlay.get(k);
    return localStorage.getItem(k);
  },
  setItem(k, v) {
    const st = kvState();
    v = String(v);
    if (st.mode === "off" || !kvMoves(k)) return localStorage.setItem(k, v);
    if (st.mode === "live") { st.map.set(k, v); kvQueue(st, k, v); return; }
    if (st.mode === "opening") { kvEarly(st, k); st.earlyOps.push([k, v]); return; }
    if (st.overlay) { st.overlay.set(k, v); return; }
    localStorage.setItem(k, v);
  },
  removeItem(k) {
    const st = kvState();
    if (st.mode === "off" || !kvMoves(k)) return localStorage.removeItem(k);
    if (st.mode === "live") { st.map.delete(k); kvQueue(st, k, null); return; }
    if (st.mode === "opening") { kvEarly(st, k); st.earlyOps.push([k, null]); return; }
    if (st.overlay) { st.overlay.set(k, null); return; }
    localStorage.removeItem(k);
  },
  // every key a caller can read: the store's plus localStorage's own (moved families excluded while the store answers)
  keys() {
    const st = kvState();
    if (st.mode === "opening") kvEarly(st, "keys()"); // a scan before the store answers misses every moved key
    if (st.mode === "off" || (st.mode === "legacy" && !st.overlay)) return Object.keys(localStorage);
    const ls = Object.keys(localStorage);
    if (st.mode === "legacy") {
      const out = new Set(ls);
      for (const [k, v] of st.overlay) { if (v === null) out.delete(k); else out.add(k); }
      return [...out];
    }
    const own = ls.filter(k => !kvMoves(k));
    return st.mode === "live" ? [...st.map.keys(), ...own] : own;
  },
  // false while the store is opening: an absent moved key is then "not known yet"
  ready() { return kvState().mode !== "opening"; },
  // false while an absent moved key may still exist: the store is opening, or the old copy is shown read-only after a
  // failed open (songs imported after the move are not in it). Nothing prunes, purges or resumes on "absent" then.
  absentIsGone() { const st = kvState(); return st.mode === "off" || st.mode === "live" || (st.mode === "legacy" && !st.overlay); },
  flush() { return kvFlush(); },
};
// The old copy in localStorage, read on purpose: the report's "kept" count and the perf report. The one reader of moved
// keys outside the door (with initBase2's path waves and mode.js's first-run scan, which run before the store opens).
export function kvRawScan(fn) {
  const st = kvState();
  st.rawDepth++;
  try { for (const k of Object.keys(localStorage)) fn(k, localStorage.getItem(k)); }
  finally { st.rawDepth--; }
}
export function songLSOnRemote(fn) { kvState().onRemote.push(fn); }

// ---- writes (live)
function kvQueue(st, k, v) {
  if (!st.collect) {
    st.collect = new Map();
    Promise.resolve().then(() => kvSeal(st));
  }
  st.collect.delete(k); // a later change of the same key in this turn wins, and keeps its place last
  st.collect.set(k, v);
}
function kvSeal(st) {
  if (!st.collect || !st.collect.size) { st.collect = null; return; }
  st.batches.push({id: st.nextId++, ops: [...st.collect]});
  st.collect = null;
  kvPump(st);
}
function kvWaitersSettle(st, failed) {
  const keep = [];
  for (const w of st.waiters) {
    if (failed) w.res(false);
    else if (st.done >= w.upto) w.res(true);
    else keep.push(w);
  }
  st.waiters = keep;
}
function kvPump(st) {
  if (st.writing || !st.batches.length || st.mode !== "live") return;
  const b = st.batches[0];
  st.writing = true;
  // a write that never answers (WebKit can leave a transaction hanging after the app was suspended) is a failed one:
  // the connection is dropped, flush() answers false, and the batch is tried again on a fresh connection
  let over = false, dog = null;
  const once = fn => x => { if (over) return; over = true; clearTimeout(dog); fn(x); };
  const failed = once(err => {
    st.writing = false;
    st.failed = st.batches.length;
    try { if (st.db) st.db.close(); } catch (e) { /* already closed */ }
    st.db = null; // the next try opens it again
    if (!st.failSaid) { st.failSaid = true; logErr("⚠ The song list could not save a change (" + (err && err.message || err) + "). It is kept for now and tried again with the next change."); }
    kvWaitersSettle(st, true);
  });
  dog = setTimeout(() => failed(new Error("the save did not finish in " + KV_WRITE_MS / 1000 + " s")), KV_WRITE_MS);
  kvDbGet(st).then(db => new Promise((res, rej) => {
    const tx = db.transaction(["kv"], "readwrite"), kv = tx.objectStore("kv");
    for (const [k, v] of b.ops) { if (v === null) kv.delete(k); else kv.put({k, v}); }
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error || new Error("write failed"));
    tx.onabort = () => rej(tx.error || new Error("write aborted"));
  })).then(once(() => {
    st.writing = false;
    st.batches.shift();
    st.done = b.id;
    if (st.failed) { st.failed = 0; st.failSaid = false; }
    kvPost(st, b.ops);
    kvWaitersSettle(st, false);
    kvPump(st);
  }), failed);
}
// true once every change made so far has landed in IndexedDB; false when a write failed (it is kept and retried)
export function kvFlush() {
  const st = kvState();
  if (st.mode !== "live") return Promise.resolve(true);
  kvSeal(st);
  if (!st.batches.length) return Promise.resolve(true);
  const upto = st.batches[st.batches.length - 1].id;
  return new Promise(res => { st.waiters.push({upto, res}); if (!st.writing) kvPump(st); });
}
function kvDbGet(st) {
  if (st.db) return Promise.resolve(st.db);
  return kvDbOpen().then(db => { st.db = db; return db; });
}
export function kvDbOpen() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open(KV_DB, 1);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", {keyPath: "k"});
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error("open failed"));
  });
}

// ---- two tabs of the web player: each tells the others what it changed (the iOS app has one page)
function kvPost(st, ops) { try { if (st.channel) st.channel.postMessage({ops}); } catch (err) { /* channel closed */ } }
export function kvApplyRemote(ops) {
  const st = kvState();
  if (st.mode !== "live" || !Array.isArray(ops)) return;
  for (const [k, v] of ops) { if (!kvMoves(k)) continue; if (v === null) st.map.delete(k); else st.map.set(k, String(v)); }
  for (const fn of st.onRemote) { try { fn(ops); } catch (err) { /* a redraw failed: the Map is right */ } }
}

// ---- opening and the move (§5.1)
// One transaction over both stores. fn issues its requests with plain callbacks (no promise awaited inside a
// transaction: WebKit may end it at a microtask boundary) and may return one request, whose result the promise
// resolves with once the transaction has committed.
function kvTx(db, mode, fn) {
  return new Promise((res, rej) => {
    let tx, r;
    try { tx = db.transaction(["kv", "meta"], mode); r = fn(tx.objectStore("kv"), tx.objectStore("meta")); }
    catch (e) { try { if (tx) tx.abort(); } catch (err) { /* finished */ } rej(e); return; }
    tx.oncomplete = () => res(r ? r.result : undefined);
    tx.onerror = () => rej(tx.error || new Error("transaction failed"));
    tx.onabort = () => rej(tx.error || new Error("transaction aborted"));
  });
}
const kvVerified = rec => !!(rec && rec.phase === "verified");
function kvLoad(db) {
  return kvTx(db, "readonly", kv => kv.getAll()).then(rows => new Map(rows.map(r => [r.k, r.v])));
}
function kvHintRead() { try { return localStorage.getItem(KV_HINT); } catch (err) { return null; } }
// the hint: the move's date, 10 characters (a full localStorage refusing it changes nothing but the restored line's date)
function kvHintWrite(at) { try { localStorage.setItem(KV_HINT, kvDateOf(at)); return true; } catch (err) { return false; } }
export function kvDateOf(at) { const d = new Date(at); return isNaN(d) ? String(at) : d.toISOString().slice(0, 10); }

// Opens the store, moving the song list into it on the first launch that can (copy, verify, then mark). Resolves
// with the mode it ended in. Never writes to localStorage except the one-word hint, inside try.
export function kvOpen(opts = {}) {
  const st = kvState();
  if (typeof opts.progress === "function") st.progress = opts.progress; // whichever caller came first, boot's line is shown
  if (st.mode !== "opening") return Promise.resolve(st.mode);
  if (st.opening) return st.opening;
  const run = {cancelled: false, settled: false};
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  st.opening = new Promise(resolve => {
    const finish = (mode, why, map) => {
      if (run.settled) return;
      run.settled = true; run.cancelled = true;
      clearTimeout(run.limit);
      st.readyMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
      S.bootMarks.store = typeof performance !== "undefined" ? performance.now() : null;
      if (mode === "live") kvGoLive(st, map);
      else kvGoLegacy(st, why);
      kvSettled();
      resolve(st.mode);
    };
    run.limit = setTimeout(() => finish("legacy", "the move took over " + KV_LIMIT_MS / 1000 + " s"), KV_LIMIT_MS);
    kvRun(st, run, opts).then(r => finish(r.mode, r.why, r.map), e => finish("legacy", e && e.message || String(e)));
  });
  return st.opening;
}
async function kvRun(st, run, opts) {
  const hint = st.hintAt = kvHintRead(); // read before this run writes it: the date of the copy a restore comes from
  let db;
  try {
    db = await Promise.race([kvDbOpen(), new Promise((res, rej) => setTimeout(() => rej(new Error("the store did not open in " + KV_OPEN_MS / 1000 + " s")), KV_OPEN_MS))]);
  } catch (e) { return {mode: "legacy", why: e && e.message || String(e)}; }
  st.db = db;
  let rec;
  try { rec = await kvTx(db, "readonly", (kv, meta) => meta.get("state")); }
  catch (e) { return {mode: "legacy", why: "the marker could not be read: " + (e && e.message || e)}; } // nothing cleared
  if (kvVerified(rec)) {
    st.moved = {at: rec.at, count: rec.count, sha: rec.sha};
    const tl = Date.now();
    const map = await kvLoad(db);
    st.times = {load: Date.now() - tl};
    if (!hint) kvHintWrite(rec.at);
    return {mode: "live", map};
  }
  // not moved yet, or a run that was cut short, or the store was lost since: copy from localStorage's old keys
  if (run.cancelled) return {mode: "legacy", why: "cancelled"};
  const times = st.times = {}, t0 = Date.now(); // wall clock, for the report and the replay
  const snap = new Map();
  let chars = 0;
  for (const k of Object.keys(localStorage)) {
    if (!kvMoves(k)) continue;
    const v = localStorage.getItem(k);
    if (typeof v !== "string") continue;
    snap.set(k, v); chars += k.length + v.length;
  }
  const keys = [...snap.keys()].sort();
  const sha = await kvHash(keys, snap);
  const N = keys.length;
  times.snapshot = Date.now() - t0;
  const progress = (d, n) => { if (typeof st.progress === "function") st.progress(d, n); };
  // another tab may have finished the move: every step first reads the marker, in the same transaction, and stops
  let other = false;
  const guarded = body => (kv, meta) => { const r = meta.get("state"); r.onsuccess = () => { if (kvVerified(r.result)) other = true; else body(kv, meta); }; };
  try {
    if (run.cancelled) return {mode: "legacy", why: "cancelled"};
    await kvTx(db, "readwrite", guarded(kv => { kv.clear(); }));
    for (let i = 0; i < N && !other; i += st.chunk) {
      if (run.cancelled) return {mode: "legacy", why: "cancelled"};
      const part = keys.slice(i, i + st.chunk);
      await kvTx(db, "readwrite", guarded(kv => { for (const k of part) kv.put({k, v: snap.get(k)}); }));
      progress(Math.min(N, i + st.chunk), N);
    }
    times.copy = Date.now() - t0 - times.snapshot;
    let bad = "";
    if (!other) {
      // Verify and mark in ONE read-write transaction over both stores: no other tab's clear or chunk can land between
      // the read-back and the marker (IndexedDB runs read-write transactions on overlapping stores one at a time)
      const at = new Date().toISOString();
      const mark = {v: 1, phase: "verified", count: N, chars, sha, at, build: (typeof window !== "undefined" && window.__NR_BUILD) || ""};
      let marked = false;
      await kvTx(db, "readwrite", guarded((kv, meta) => {
        const g = kv.getAll();
        g.onsuccess = () => {
          const rows = g.result;
          bad = rows.length !== N ? "rows " + rows.length + " of " + N : (() => { for (const r of rows) if (!snap.has(r.k) || snap.get(r.k) !== r.v) return "a row differs"; return ""; })();
          if (bad || run.cancelled) return; // the 30 s limit ended this run: it never marks (R6)
          meta.put(mark, "state"); meta.put(keys, "lsKeys"); marked = true;
        };
      }));
      times.verify = Date.now() - t0 - times.snapshot - times.copy;
      if (marked) {
        st.moved = {at, count: N, sha};
        st.migrated = true;
        st.restored = !!hint; // the hint says the list had moved before, yet no marker was here: the store was lost
        kvHintWrite(at);
        return {mode: "live", map: snap};
      }
      if (run.cancelled && !bad && !other) return {mode: "legacy", why: "cancelled"};
    }
    // another tab verified the move first (seen by a guarded step, or the reason this copy did not verify): use its store
    const r = await kvTx(db, "readonly", (kv, meta) => meta.get("state"));
    if (!kvVerified(r)) return {mode: "legacy", why: "the copy did not verify (" + (bad || "no marker") + ")"};
    st.moved = {at: r.at, count: r.count, sha: r.sha};
    return {mode: "live", map: await kvLoad(db)};
  } catch (e) {
    return {mode: "legacy", why: e && e.message || String(e)};
  }
}
// SHA-256 over the moved keys, sorted, each as key \0 value \0 — the short token the report and the replay compare
export function kvHash(keys, map) {
  const parts = [];
  for (const k of keys) parts.push(k, "\0", map.get(k), "\0");
  return sha256Hex(new TextEncoder().encode(parts.join("")));
}
function kvGoLive(st, map) {
  st.map = map;
  st.mode = "live";
  st.reason = "";
  if (st.restored) logErr("⚠ The song list was restored from " + (/^\d{4}-\d\d-\d\d/.test(st.hintAt || "") ? "the copy of " + kvDateOf(st.hintAt) : "the copy from before the move") + ". Songs imported since then need importing again.");
  const ops = st.earlyOps; st.earlyOps = [];
  for (const [k, v] of ops) { if (v === null) songLS.removeItem(k); else songLS.setItem(k, v); }
  try {
    if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then(ok => { st.persist = ok ? "granted" : "denied"; }, () => { st.persist = "error"; });
      if (navigator.storage.persisted) navigator.storage.persisted().then(ok => { st.persisted = !!ok; }, () => {});
    } else st.persist = "unsupported";
  } catch (err) { st.persist = "error"; }
}
function kvGoLegacy(st, why) {
  st.mode = "legacy";
  st.reason = why || "unknown";
  if (kvHintRead()) { // the list had moved before: the old copy is shown as it was, nothing is written to it
    st.overlay = new Map();
    logErr("⚠ The song list could not be opened (" + st.reason + "). Showing the copy from before the move; changes last until the app closes.");
  } else logErr("⚠ The song list could not be moved to roomier storage (" + st.reason + "). Nothing was changed; the app tries again at the next launch.");
  const ops = st.earlyOps; st.earlyOps = [];
  for (const [k, v] of ops) { try { if (v === null) songLS.removeItem(k); else songLS.setItem(k, v); } catch (err) { /* full: this launch only */ } }
}
// what waited for the store to answer is counted now (the Publish button's count skips its scan while it opens)
function kvSettled() { try { if (S.hooks && S.hooks.updateSyncBtn) updateSyncBtn(); } catch (err) { /* no button: nothing to count */ } }
// the first launch's line under the bar while the list moves
export function kvProgressLine(done, n) {
  setInfo("Moving your library: " + done.toLocaleString("en-US") + " of " + n.toLocaleString("en-US"));
}

// ---- wiring: the hide flush and the two-tab channel (main.js)
export function initSongstore1() {
  const st = kvState();
  if (st.mode === "off") return;
  const hide = () => { kvFlush(); };
  try {
    if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") hide(); });
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", hide);
  } catch (err) { /* no document: nothing hides */ }
  try {
    if (typeof BroadcastChannel === "function") {
      st.channel = new BroadcastChannel("nr-kv");
      st.channel.onmessage = e => kvApplyRemote(e && e.data && e.data.ops);
    }
  } catch (err) { st.channel = null; }
}
