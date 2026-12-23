// src/import/archive.js (layer 4) — a .7z, .rar or .rsn (an .rsn is a RAR of a Super Nintendo set's .spc files)
// opened like a zip (story retro-player#15, docs/plans/2026-12-18-archives.md). The page never unpacks:
// tools/archive-worker.mjs does, off the page's thread, with libarchive built for WebAssembly (vendor/libarchive). One
// worker per archive read, ended when the read is over (terminate frees its whole heap). The archive goes over in
// 4 MB pieces, so the page never holds it whole; its listing comes first (names and sizes, nothing unpacked), and the
// limits are checked from it before anything is unpacked. Everything above the reader treats an archive as a zip
// (hub.js zipPickAlbums), so grouping, order, already-in and replace are the zip's own.
// No main-thread fallback: with no worker the archive is not read, and the note says so.
import { S } from "../state.js";
import { chipBuster } from "../audio/chip.js";

// About's line (player.js, and the editor's credits in index.html say the same): the libraries the .wasm links, and the
// OpenSSL acknowledgment its licence asks every copy to carry. The full texts: vendor/libarchive/LICENSES.md.
export const ARCHIVE_CREDIT = "Opening .7z, .rar and .rsn files: libarchive (BSD 2-Clause) with zlib, bzip2, liblzma and OpenSSL, built for the web by libarchive.js (Nika Begiashvili, MIT); solid RAR sets by a JavaScript port of rardecode (Nicholas Waples, BSD 2-Clause) and PPMd var.H (Dmitry Shkarin and Igor Pavlov, public domain). This product includes software developed by the OpenSSL Project for use in the OpenSSL Toolkit (www.openssl.org), and cryptographic software written by Eric Young.";
export const ARCHIVE_NAME = /\.(7z|rar|rsn)$/i;
export const PACK_NAME = /\.(zip|7z|rar|rsn)$/i; // what opens as a game of its own: a zip or an archive
export function archiveName(name) { return ARCHIVE_NAME.test(String(name || "")); }
export function packName(name) { return PACK_NAME.test(String(name || "")); }
export function packBase(name) { return String(name || "").replace(PACK_NAME, ""); }
export function isArchive(b) { // 7z's and RAR's own first bytes, whatever the name
  if (!b || b.length < 6) return false;
  if (b[0] === 0x37 && b[1] === 0x7A && b[2] === 0xBC && b[3] === 0xAF && b[4] === 0x27 && b[5] === 0x1C) return true;
  return b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21 && b[4] === 0x1A && b[5] === 0x07;
}

// The archive sits whole in the worker's heap (WASM: 2 GB at most, far less on a phone), so it has a cap of its own;
// what it unpacks to is capped as a folder pick is (FOLDER_MAX_FILES files), and the page reads it a piece at a time.
// The packed cap is lower in the iPhone and iPad shells: a web view that dies holding too much gives no note at all
// (the #1383 crash was 166 MB of zips held), and 256 MB is not proved on a phone yet (plan review R7).
export const ARCHIVE_MAX_BYTES = 256 * 1024 * 1024, ARCHIVE_MAX_BYTES_SHELL = 128 * 1024 * 1024;
export const ARCHIVE_MAX_UNPACKED = 1024 * 1024 * 1024;
export const ARCHIVE_MAX_ENTRIES = 5000;
export const ARCHIVE_PIECE = 4 * 1024 * 1024;
export const ARCHIVE_SILENT_MS = 60000; // the worker posts after every 4 MB it unpacks
const archNow = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()); // the page's clock (the tests' fake one)
function inShell() { const c = typeof window !== "undefined" && window.Capacitor; return !!(c && c.isNativePlatform && c.isNativePlatform()); }
export function archiveLimits() {
  return {bytes: S.impArchMaxBytes || (inShell() ? ARCHIVE_MAX_BYTES_SHELL : ARCHIVE_MAX_BYTES), unpacked: S.impArchMaxUnpacked || ARCHIVE_MAX_UNPACKED, entries: S.impArchMaxEntries || ARCHIVE_MAX_ENTRIES};
}
export function archiveSize(n) { const g = 1024 * 1048576; return n >= g ? +(n / g).toFixed(1) + " GB" : Math.round(n / 1048576).toLocaleString("en-US") + " MB"; }

// One plain sentence per way an archive cannot be read (its card's line under the name; the Import folder's reason)
export function archiveWhy(code, n) {
  const lim = archiveLimits();
  switch (code) {
    case "password": return "Password-protected, so it can't be opened here.";
    case "bytes": return "Too big to unpack here (over " + archiveSize(lim.bytes) + ").";
    case "unpacked": return "Unpacks to more than " + archiveSize(lim.unpacked) + ", too big to import here.";
    case "whole": return "Too big to read in one go here (over " + archiveSize(n || 0) + ").";
    case "part": return "Too big to read in one go with other files (over " + archiveSize(n || 0) + "). Pick it by itself.";
    case "entries": return "Holds more than " + lim.entries.toLocaleString("en-US") + " files, too many to import here.";
    case "memory": return "Needs more memory than this device has free, so it couldn't be unpacked.";
    case "load": return "The unpacker didn't load, so it couldn't be unpacked. Try again.";
    default: return "Damaged or incomplete, so it couldn't be unpacked.";
  }
}
// the same with the file's name, where nothing else names it (the info line)
export function archiveNote(code, name, n) { return String(name || "This archive") + ": " + archiveWhy(code, n); }
export function archiveError(code, name, n) { return Object.assign(new Error(archiveNote(code, name, n)), {code, why: archiveWhy(code, n), archive: true}); }

// src: bytes, a File/Blob, or anything readRange(a, b) reads (the Retro shell's copy by address). isAborted: Stop.
// → {entries: [{path, size, file}], extract(paths, onProgress) → [{path, bytes}], close()}. Throws archiveError.
export async function archiveOpen(src, name, readRange, isAborted) {
  const size = ArrayBuffer.isView(src) ? src.length : +(src && src.size) || 0;
  const lim = archiveLimits();
  if (size > lim.bytes) throw archiveError("bytes", name);
  if (typeof Worker === "undefined") throw archiveError("load", name);
  let w;
  try { w = new Worker(new URL("tools/archive-worker.mjs" + chipBuster(), S.APP_BASE).href, {type: "module"}); }
  catch (err) { throw archiveError("load", name); }
  const aw = {w, pending: null, opened: false, lastMsg: archNow(), tick: archNow(), watch: null, closed: false, err: null};
  const close = () => {
    if (aw.closed) return;
    aw.closed = true;
    clearInterval(aw.watch);
    try { w.terminate(); } catch (err) { /* gone */ }
    if (S.archWork === aw) S.archWork = null;
  };
  const end = err => { if (!aw.err && !aw.closed) aw.err = err; const p = aw.pending; aw.pending = null; close(); if (p) p.reject(err); };
  S.archWork = aw;
  w.onmessage = e => {
    const m = e.data || {};
    aw.lastMsg = archNow();
    const p = aw.pending;
    if (!p) return;
    if (isAborted && isAborted()) { end(new Error("cancelled")); return; }
    if (m.error) { end(archiveError(m.code || "damaged", name)); return; }
    try { p.on(m); } catch (err) { end(err); }
  };
  w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); end(archiveError(aw.opened ? "damaged" : "load", name)); };
  w.onmessageerror = () => end(archiveError("damaged", name));
  aw.watch = setInterval(() => {
    if (!aw.pending) return;
    if (isAborted && isAborted()) { end(new Error("cancelled")); return; }
    // a gap in the ticks is the page itself frozen (the app in the background): the worker was frozen too, not silent
    const now = archNow(); if (now - aw.tick > 2000) aw.lastMsg = now; aw.tick = now;
    if (now - aw.lastMsg > ARCHIVE_SILENT_MS) end(archiveError("damaged", name));
  }, 250);
  // one request at a time: on(m) answers each message, calling done(value) when the request is over
  const ask = (msg, transfer, on) => new Promise((resolve, reject) => {
    if (aw.closed) { reject(aw.err || new Error("cancelled")); return; }
    aw.lastMsg = archNow();
    aw.pending = {reject, on: m => on(m, v => { aw.pending = null; resolve(v); })};
    w.postMessage(msg, transfer || []);
  });
  let req = 0;
  try {
    await ask({open: {size}}, [], (m, done) => { if (m.opened) { aw.opened = true; done(); } });
    for (let at = 0; at < size; at += ARCHIVE_PIECE) {
      const b = Math.min(size, at + ARCHIVE_PIECE);
      const raw = ArrayBuffer.isView(src) ? src.slice(at, b) : await readRange(at, b);
      const bytes = raw.byteOffset || raw.byteLength !== raw.buffer.byteLength ? raw.slice() : raw;
      if (bytes.length !== b - at) throw archiveError("damaged", name);
      await ask({piece: {at, bytes}}, [bytes.buffer], (m, done) => { if ("got" in m) done(); });
    }
    const listed = await ask({list: {req: ++req, maxEntries: lim.entries}}, [], (m, done) => { if (m.entries) done(m.entries); });
    if (listed.some(en => en.enc)) throw archiveError("password", name);
    const entries = listed.map(en => ({path: en.path, size: en.size, file: en.file}));
    // onFile(file): each file as it arrives (nothing is kept here), so a caller reading several pieces of the archive
    // asks once and the worker walks the archive once
    const extract = (paths, onProgress, onFile) => {
      const got = [];
      return ask({extract: {req: ++req, paths}}, [], (m, done) => {
        if (m.file) { if (onFile) onFile(m.file); else got.push(m.file); }
        else if ("progress" in m) { if (onProgress) onProgress(m.progress); }
        else if (m.done) done(got);
      });
    };
    return {entries, extract, close};
  } catch (err) { close(); throw err; }
}

// what of an archive is skipped before it is read: folders, empty files, the system's files (zip.js zipJunk's rule)
export function archiveJunk(en) { return !en.file || !en.size || /(^|\/)(__MACOSX\/|\.)/.test(en.path); }

// an archive read whole, in the shape zip.js unzip gives: {files: [{name, bytes, dir}], skipped}. cap: the most it
// may unpack to at once (the whole-read path holds every file of it on the page).
// does the archive hold chip music (anything but MIDI, SoundFonts, recordings and notes)? Listed, nothing unpacked.
export async function archiveHasChip(src, name, readRange, notChip, isAborted) {
  const a = await archiveOpen(src, name, readRange, isAborted);
  try { return a.entries.some(en => !archiveJunk(en) && !notChip.test(en.path)); } finally { a.close(); }
}

export async function unarchive(src, name, readRange, cap, isAborted) {
  const a = await archiveOpen(src, name, readRange, isAborted);
  try {
    const skipped = [], kept = [];
    for (const en of a.entries) {
      if (archiveJunk(en)) { if (en.file && en.size) skipped.push(en.path); continue; }
      kept.push(en);
    }
    const total = kept.reduce((t, en) => t + en.size, 0);
    if (total > archiveLimits().unpacked) throw archiveError("unpacked", name);
    if (cap && total > cap) throw archiveError("part", name, cap);
    const got = kept.length ? await a.extract(kept.map(en => en.path)) : [];
    const files = got.map(f => ({name: f.path.split("/").pop(), bytes: f.bytes, dir: f.path.split("/").slice(0, -1).join("/")}));
    return {files, skipped};
  } finally { a.close(); }
}
