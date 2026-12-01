// The door for N64 game backups he owns (#1352; docs/plans/2026-12-01-n64-rom-import.md §5, review B4).
// A backup is 8–64 MB; its music is a few MB. It is turned into a music image ONCE, here, before
// anything else sees it: the picker sniffs four bytes with File.slice, hands the File itself to a
// dedicated short-lived worker (a second chip-worker, terminated after), and gets the small image
// back. Everything after the door — importTagged, importAlbums, openChipImport, IndexedDB, the
// archive — sees a normal one-file kind (CHIPS.n64music). The page never holds the backup unless it
// came out of a zip (expandZips inflates on the page; then the inflated copy is handed over).
import { CHIPS, chipModules, chipWorkerAvailable } from "../audio/chip.js";
import { S } from "../state.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";

export const BACKUP_MAX_BYTES = 80 * 1024 * 1024; // tools/n64/rom.mjs MAX_BACKUP_BYTES: refused before reading
export const BACKUP_NATIVE_MAX = 32 * 1024 * 1024; // a file handed over by the iPad app arrives as base64 (nativeOpenUrl)
// z64 (big-endian), v64 (byte-swapped), n64 (little-endian words): the first word, never the extension
export function isBackupHead(b) {
  if (!b || b.length < 4) return false;
  const w = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  return w === 0x80371240 || w === 0x37804012 || w === 0x40123780;
}
// one backup -> {name: "<base>.n64music", bytes: image}. src: a File/Blob (handed to the worker
// unread) or a Uint8Array (transferred when it owns its buffer, copied when it is a view)
export async function prepareBackup(src, name, onProgress) {
  const size = ArrayBuffer.isView(src) ? src.length : src.size;
  if (size > BACKUP_MAX_BYTES) throw new Error("This file is too big to be an N64 game backup.");
  const r = chipWorkerAvailable() ? await prepareBackupInWorker(src, name, onProgress) : null;
  const out = r || await prepareBackupInline(src, name, onProgress);
  logDebug(out.log);
  return {name: out.name, bytes: out.image};
}
export function prepareBackupInWorker(src, name, onProgress) {
  return new Promise((resolve, reject) => {
    let w, workerUrl;
    try { workerUrl = new URL("tools/chip-worker.mjs?v=" + Date.now(), S.APP_BASE).href; w = new Worker(workerUrl, {type: "module"}); }
    catch (err) { resolve(null); return; } // no module workers: inline
    const end = () => { try { w.terminate(); } catch (err) { /* gone */ } };
    w.onmessage = e => {
      const m = e.data || {};
      if (typeof m.progress === "number") { if (onProgress) onProgress(m.progress); return; }
      if (m.error) { end(); reject(new Error(m.error)); return; }
      if (m.n64done) { end(); resolve(m.n64done); }
    };
    w.onerror = err => { end(); reject(new Error((err && err.message) || "the game file's worker failed")); };
    const c = CHIPS.n64music, msg = {n64prepare: {name, files: c.files, shared: c.shared, own: c.own, v: "?v=" + Date.now()}}, transfer = [];
    if (ArrayBuffer.isView(src)) {
      const own = src.byteOffset === 0 && src.byteLength === src.buffer.byteLength ? src : src.slice();
      msg.n64prepare.bytes = own; transfer.push(own.buffer);
    } else msg.n64prepare.file = src;
    w.postMessage(msg, transfer);
  });
}
export async function prepareBackupInline(src, name, onProgress) {
  const M = await chipModules("n64music");
  const bytes = ArrayBuffer.isView(src) ? src : new Uint8Array(await src.arrayBuffer());
  return M.prepareRom(bytes, {fileName: name, onProgress});
}
// the picker's / a drop's Files -> [{name, bytes}] for openPickedFiles: a backup becomes its image at
// the door, one at a time; every other file is read whole as before. say(text): the progress line.
export async function readPickedFiles(files, say) {
  const out = [];
  for (const f of files) {
    const head = typeof f.slice === "function" ? new Uint8Array(await f.slice(0, 4).arrayBuffer()) : null;
    if (head && isBackupHead(head)) {
      try { out.push(await prepareBackup(f, f.name, p => say("Reading the game file " + f.name + "… " + Math.round(p * 100) + " %"))); }
      catch (err) { say("⚠ " + f.name + ": " + err.message); }
      continue;
    }
    out.push({name: f.name, bytes: new Uint8Array(await f.arrayBuffer())});
  }
  return out;
}
// files already in memory (a zip's entries): each backup among them becomes its image, the rest pass through
export async function prepareBackupsIn(loaded, say) {
  const out = [];
  for (const f of loaded) {
    if (!isBackupHead(f.bytes)) { out.push(f); continue; }
    try { const r = await prepareBackup(f.bytes, f.name, p => say("Reading the game file " + f.name + "… " + Math.round(p * 100) + " %")); out.push({...f, name: r.name, bytes: r.bytes}); }
    catch (err) { say("⚠ " + f.name + ": " + err.message); }
  }
  return out;
}
