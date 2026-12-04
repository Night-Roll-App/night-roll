// src/session/export-all.js — File → "Export everything…": the real wiring for platform/export-core.js
// (docs/plans/2026-10-21-native-ipad.md P0). READ ONLY on every stored thing: localStorage is only
// listed and read, IndexedDB is opened with no version (no upgrade) and only read in readonly
// transactions, and no song is loaded into the editor.
import { runExport, exportFolderName, summaryLine } from "../platform/export-core.js";
import { zipWriter } from "../platform/zip-write.js";
import { writeMidi } from "../midi/write.js";
import { serializeNotesList, declaredTsForKey, dedupedNotesWithIndex } from "../model/rollnotes.js";
import { nsfURL } from "../platform/storage.js";
import { nativeFs, nativeDirHandle, folderWrite } from "../platform/folder.js";
import { USAGE_KEY } from "../platform/usage.js";
import { songLS } from "../platform/songstore.js";

export const exportState = {running: false}; // one export at a time

function lsAdapter() {
  return {
    keys() { return songLS.keys().filter(k => k !== USAGE_KEY); }, // the usage counter is a dev log, not data to carry off
    get(k) { return songLS.getItem(k); },
  };
}
function idbAdapter() { // read-only: open the current version as-is (never onupgradeneeded), readonly transactions
  if (typeof indexedDB === "undefined") return null;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const rq = indexedDB.open("ff1roll"); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }));
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    async stores() { return Array.from((await db()).objectStoreNames); },
    async keys(store) { return req((await db()).transaction(store, "readonly").objectStore(store).getAllKeys()); },
    async get(store, key) { return req((await db()).transaction(store, "readonly").objectStore(store).get(key)); },
    async close() { if (dbp) (await dbp).close(); },
  };
}

// ---- sinks: write(path, data) one entry at a time
export function nativeSink(folder) { // the iPad: Documents/<folder>/ via the Files-mirror code (Capacitor Filesystem, base64)
  const root = nativeDirHandle(nativeFs(), "");
  return {where: "Files → Night Roll → " + folder, write: (path, data) => folderWrite(folder + "/" + path, data, root)};
}
export async function pickedFolderSink(folder) { // desktop Chrome/Edge: the user picks a parent folder; must be called from the click
  const parent = await window.showDirectoryPicker({mode: "readwrite"});
  const dir = await parent.getDirectoryHandle(folder, {create: true});
  return {where: parent.name + "/" + folder, write: (path, data) => folderWrite(path, data, dir)};
}
export function zipSink(folder) { // everything else: a store-only .zip (platform/zip-write.js), downloaded at the end
  const zw = zipWriter();
  return {
    where: folder + ".zip (Downloads)",
    write: (path, data) => zw.add(folder + "/" + path, data),
    finish() {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(zw.parts(), {type: "application/zip"}));
      a.download = folder + ".zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };
}

// versions.js draftRead, read-only: the same two shapes (a whole localStorage copy, or a tracksRef stub whose notes are in
// IndexedDB "drafts" — a bare tracks array for imports, {seq, tracks} for local/ drafts), through the readonly adapter above,
// so no versioned open (a possible upgrade) and no shared write queue.
async function readDraft(key, idb, ls) {
  const raw = ls.get("ff1roll-draft-" + key);
  if (raw == null) return null;
  let d = null; try { d = JSON.parse(raw); } catch (err) { return null; }
  if (d && d.tracksRef && !d.tracks) {
    let v = null;
    try { v = idb ? await idb.get("drafts", key) : null; } catch (err) { v = null; }
    d.tracks = (v ? (Array.isArray(v) ? v : v.tracks) : null) || [];
  }
  return d;
}

export async function exportEverythingRun(sink, onProgress, now) {
  const idb = idbAdapter(), ls = lsAdapter();
  try {
    return await runExport({
      ls, idb, sink, onProgress, now: now || new Date(),
      draftRead: key => readDraft(key, idb, ls), writeMidi, serializeNotesList, uniqueCount: l => dedupedNotesWithIndex(l).length, nsfUrl: nsfURL,
      beatsFor: key => (declaredTsForKey(key) || [4])[0],
    });
  } finally { if (idb) await idb.close(); }
}

// the File-menu row: pick the destination (the picker needs the click's gesture), run; resolves to the one-line result (chrome.js shows it in the info line)
export async function exportEverythingUI(statusEl) {
  if (exportState.running) return;
  exportState.running = true;
  const say = s => { if (statusEl) { statusEl.style.display = ""; statusEl.textContent = s; } };
  try {
    const now = new Date(), folder = exportFolderName(now);
    let sink;
    if (nativeFs()) sink = nativeSink(folder);
    else if (typeof window.showDirectoryPicker === "function") sink = await pickedFolderSink(folder);
    else sink = zipSink(folder);
    say("exporting…");
    const m = await exportEverythingRun(sink, p => say("exporting " + p.phase + (p.total > 1 ? " " + p.done + "/" + p.total : "") + " — " + p.files + " files written"), now);
    if (sink.finish) sink.finish();
    const msg = "Export done → " + sink.where + ": " + summaryLine(m);
    say(msg);
    return msg;
  } catch (err) {
    if (err && err.name === "AbortError") { say("export cancelled"); return null; }
    const msg = "⚠ export failed: " + (err && err.message || err);
    say(msg);
    return msg;
  } finally { exportState.running = false; }
}
