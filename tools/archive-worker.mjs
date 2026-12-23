// tools/archive-worker.mjs — a .7z, .rar or .rsn unpacked OFF the page's thread (story retro-player#15,
// docs/plans/2026-12-18-archives.md). libarchive (BSD 2-Clause, built for WebAssembly by libarchive.js 2.0.2, MIT;
// vendor/libarchive/LICENSES.md) does the reading; only its emscripten glue and .wasm are vendored, driven here
// through the C wrapper's own exports. A solid RAR 4 (the usual .rsn), which libarchive refuses, is read by
// tools/rar-solid.mjs (plain JS) instead. The page side is src/import/archive.js: one worker per archive read, ended
// with terminate() (which frees the whole WASM heap).
//
//   {open: {size}}                 → {opened: true} | {error, code: "load" | "memory"}
//       the heap takes the archive's size once; the pieces below fill it in order
//   {piece: {at, bytes}}           → {got: at + bytes.length} | {error, code: "memory"}
//   {list: {req, maxEntries}}      → {req, entries: [{path, size, file, enc}]} | {req, error, code}
//       data skipped, nothing unpacked; more than maxEntries entries → code "entries"
//   {extract: {req, paths}}        → {req, progress: 0..1}*, {req, file: {path, bytes}}* (bytes' buffer transferred),
//                                    {req, done: true} | {req, error, code}
// codes: "password" (an entry flagged encrypted, or libarchive asking for a passphrase), "damaged" (any other read
// error, or an archive with no entry at all), "memory" (no room in the heap, or the WASM aborted), "entries", "load".
// Nothing here touches IndexedDB, localStorage or the DOM.

import { solidRar4 } from "./rar-solid.mjs";

export function createArchiveState() { return {M: null, fn: null, ptr: 0, size: 0, filled: 0, openError: null}; }

const PASSWORD_TEXT = /encrypt|passphrase|password|decrypt/i;
const MEMORY_TEXT = /memory|out of bounds|abort|allocat/i;
const AE_IFREG = 0o100000, AE_IFMT = 0o170000;

// archive_entry_size returns an int64. This build has no BigInt, so the "number" cwrap carries only its low 32 bits as
// a signed int: an entry of 2 GB to 4 GB came back negative (read as an empty file, skipped), and one over 4 GB wraps
// (the high word is not exported, so that cannot be seen here). >>> 0 gives the right size below 4 GB; the listing's
// limit then refuses what is over the unpacked cap (1 GB) by its real size.
export const entrySize = n => Number(n) >>> 0;
export function bind(M) {
  return {
    open: M.cwrap("archive_open", "number", ["number", "number", "string", "string"]),
    next: M.cwrap("get_next_entry", "number", ["number"]),
    data: M.cwrap("get_filedata", "number", ["number", "number"]),
    skip: M.cwrap("archive_read_data_skip", "number", ["number"]),
    close: M.cwrap("archive_close", null, ["number"]),
    size: (cw => e => entrySize(cw(e)))(M.cwrap("archive_entry_size", "number", ["number"])),
    path: M.cwrap("archive_entry_pathname", "string", ["number"]),
    type: M.cwrap("archive_entry_filetype", "number", ["number"]),
    enc: M.cwrap("archive_entry_is_encrypted", "number", ["number"]),
    error: M.cwrap("archive_error_string", "string", ["number"]),
    malloc: M.cwrap("malloc", "number", ["number"]),
    free: M.cwrap("free", null, ["number"]),
  };
}

// the error's code from libarchive's own words (or an exception the WASM threw)
export function archiveErrorCode(text) {
  const t = String(text || "");
  if (PASSWORD_TEXT.test(t)) return "password";
  if (MEMORY_TEXT.test(t)) return "memory";
  return "damaged";
}

export async function handleOpen(st, o, post, loadGlue) {
  try {
    const factory = loadGlue ? await loadGlue() : (await import("../vendor/libarchive/libarchive.js")).default;
    st.M = await factory({print() {}, printErr() {}});
    st.fn = bind(st.M);
  } catch (err) {
    st.M = st.fn = null;
    st.openError = String(err && err.message || err);
    post({error: st.openError, code: "load"});
    return;
  }
  st.size = Math.max(0, o.size | 0);
  st.filled = 0;
  try { st.ptr = st.fn.malloc(Math.max(1, st.size)); } catch (err) { st.ptr = 0; }
  if (!st.ptr) { post({error: "no room for the archive (" + st.size + " bytes)", code: "memory"}); return; }
  post({opened: true});
}

export function handlePiece(st, p, post) {
  const bytes = p.bytes instanceof Uint8Array ? p.bytes : new Uint8Array(p.bytes);
  if (!st.ptr || p.at !== st.filled || p.at + bytes.length > st.size) { post({error: "piece out of order", code: "damaged"}); return; }
  st.M.HEAPU8.set(bytes, st.ptr + p.at);
  st.filled += bytes.length;
  post({got: st.filled});
}

// an entry's path in a zip's shape: bsdtar writes "./game/01.nsf" (and a "./" entry), some tools a leading "/";
// uncut, the "(^|/)\." hidden-file test drops every entry and the folders differ from the same files' zip
export function archivePath(p) { return String(p || "").replace(/^(\.?\/)+/, ""); }
export const ARCHIVE_BLOCK = 4 * 1024 * 1024;

// walks the archive's entries: each(entry, a) is called with {path, size, file, enc}; it reads or skips
// the entry's data itself and returns false to stop. Throws {code, message} for a read error.
function walk(st, each) {
  const f = st.fn;
  if (!st.ptr || st.filled !== st.size) throw Object.assign(new Error("the archive did not arrive whole"), {code: "damaged"});
  const a = f.open(st.ptr, st.size, null, "en_US.UTF-8");
  if (!a) throw Object.assign(new Error("could not open the archive"), {code: "memory"});
  let count = 0;
  try {
    for (;;) {
      const e = f.next(a);
      if (!e) break;
      count++;
      const type = f.type(e) & AE_IFMT;
      const raw = f.path(e) || "", path = archivePath(raw);
      // a regular file, or an entry with no type at all that is not a folder (an archive made with odd attributes);
      // links, folders and the "./" entry are never kept
      const en = {path, size: f.size(e), file: !!path && (type === AE_IFREG || (type === 0 && !raw.endsWith("/"))), enc: f.enc(e) > 0};
      if (each(en, a) === false) return count;
    }
    const why = f.error(a);
    if (why) throw Object.assign(new Error(why), {code: archiveErrorCode(why)});
    if (!count) throw Object.assign(new Error("no entries in the archive"), {code: "damaged"});
    return count;
  } finally {
    try { f.close(a); } catch (err) { /* already gone */ }
  }
}

function fail(req, err, post) {
  const message = String(err && err.message || err);
  post({req, error: message, code: err && err.code || archiveErrorCode(message)});
}

// libarchive 3.7.2 cannot read an encrypted RAR 5 and does not flag it either (its data error is "Unsupported block
// header size"): the RAR 5 headers are read here for an archive encryption header (type 4) or a file's encryption
// record (extra record type 1). b: the archive's bytes. Stops at anything it cannot follow (false: not known).
export function rar5Encrypted(b) {
  const sig = [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x01, 0x00];
  if (b.length < 8 || sig.some((x, i) => b[i] !== x)) return false;
  let p = 8;
  const vint = () => { let n = 0, mul = 1; for (let i = 0; i < 10 && p < b.length; i++) { const x = b[p++]; n += (x & 0x7F) * mul; mul *= 128; if (!(x & 0x80)) return n; } return -1; };
  for (let guard = 0; guard < 100000 && p + 7 <= b.length; guard++) {
    p += 4; // CRC32
    const size = vint();
    if (size < 1) return false;
    const start = p, end = p + size;
    const type = vint(), flags = vint();
    if (type === 4) return true; // the headers themselves are encrypted
    const extra = flags & 1 ? vint() : 0, data = flags & 2 ? vint() : 0;
    if ((type === 2 || type === 3) && extra > 0 && extra <= size) {
      let q = end - extra;
      while (q < end) {
        p = q;
        const rsize = vint(), rstart = p;
        if (rsize < 1) break;
        if (vint() === 1) return true; // a file encryption record
        q = rstart + rsize;
      }
    }
    if (type === 5 || end > b.length || start >= end) return false; // end of archive
    p = end + data;
  }
  return false;
}

// A solid RAR 4 (the usual .rsn) is read by tools/rar-solid.mjs instead: libarchive refuses every file flagged solid.
// Its bytes are read straight from the heap (nothing in that path calls the WASM, so the heap cannot grow under it).
const heapBytes = st => st.M.HEAPU8.subarray(st.ptr, st.ptr + st.filled);
function solidRar(st) {
  if (!st.ptr || st.filled !== st.size) throw Object.assign(new Error("the archive did not arrive whole"), {code: "damaged"});
  return solidRar4(heapBytes(st));
}

// Listing skips each entry's data (names and sizes come back right); extracting never does (below).
export function handleList(st, l, post) {
  if (rar5Encrypted(heapBytes(st))) { post({req: l.req, error: "encrypted RAR 5 archive", code: "password"}); return; }
  const req = l.req, max = l.maxEntries || Infinity, entries = [];
  try {
    const rar = solidRar(st);
    if (rar) {
      for (const en of rar.entries) {
        if (!en.path) continue;
        if (entries.length >= max) throw Object.assign(new Error("more than " + max + " entries"), {code: "entries"});
        entries.push({path: en.path, size: en.size, file: en.file, enc: en.enc});
      }
      if (!entries.length) throw Object.assign(new Error("no entries in the archive"), {code: "damaged"});
      st.list = entries;
      post({req, entries});
      return;
    }
    walk(st, (en, a) => {
      st.fn.skip(a);
      if (!en.path) return true;
      if (entries.length >= max) throw Object.assign(new Error("more than " + max + " entries"), {code: "entries"});
      entries.push({path: en.path, size: en.size, file: en.file, enc: en.enc});
    });
  } catch (err) { fail(req, err, post); return; }
  st.list = entries;
  post({req, entries});
}

// one entry's data in ARCHIVE_BLOCK blocks (each call carries on where the last stopped): a big entry is not one
// long synchronous call (the page's silence limit) and the heap holds a block beside the archive, not the entry.
// keep: false reads and throws the data away. onBlock(n) after each block. → the bytes, or null when not kept.
function readEntry(st, a, en, keep, onBlock) {
  const out = keep ? new Uint8Array(en.size) : null;
  for (let at = 0; at < en.size; ) {
    const n = Math.min(ARCHIVE_BLOCK, en.size - at);
    const ptr = st.fn.data(a, n);
    if (ptr === 0) throw Object.assign(new Error("no room to unpack " + en.path), {code: "memory"});
    if (ptr < 0) { const why = st.fn.error(a) || "could not read " + en.path; throw Object.assign(new Error(why), {code: archiveErrorCode(why)}); }
    if (out) out.set(st.M.HEAPU8.subarray(ptr, ptr + n), at); // HEAPU8 read again: the malloc may have grown the heap
    st.fn.free(ptr);
    at += n;
    onBlock(n);
  }
  return out;
}

// In a compressed solid 7z, once an entry of about 1 MB or more is SKIPPED, every later read fails "Truncated 7-Zip
// file body" (libarchive 3.7.2, checked in the plan review): so an entry before the last wanted one is read and
// thrown away, never skipped, and the walk stops after the last wanted one. Progress is bytes read over the bytes
// up to the last wanted entry (the listing's order).
export function handleExtract(st, x, post) {
  const req = x.req, want = new Set(x.paths || []);
  const list = st.list || [];
  let last = -1;
  list.forEach((en, i) => { if (en.file && want.has(en.path)) last = i; });
  const total = list.slice(0, last + 1).reduce((t, en) => t + (en.file ? en.size : 0), 0);
  let read = 0, shown = -1;
  const onBlock = n => {
    read += n;
    const whole = total ? Math.floor(read / total * 100) : 100;
    if (whole !== shown) { shown = whole; post({req, progress: whole / 100}); }
  };
  try {
    const rar = solidRar(st);
    if (rar) {
      // every file up to the last wanted one is decoded (each continues the one before it), in one pass
      for (const en of list) if (want.has(en.path) && en.enc) throw Object.assign(new Error("encrypted entry " + en.path), {code: "password"});
      rar.extract(want, (path, bytes) => { want.delete(path); post({req, file: {path, bytes}}, [bytes.buffer]); }, onBlock);
    } else walk(st, (en, a) => {
      if (!en.path) { st.fn.skip(a); return true; }
      if (!en.file) { st.fn.skip(a); return want.size > 0; } // a folder or link: no data to read
      const mine = want.has(en.path);
      if (mine && en.enc) throw Object.assign(new Error("encrypted entry " + en.path), {code: "password"}); // its data error is "Prefix found"
      if (!mine) { if (en.enc) st.fn.skip(a); else readEntry(st, a, en, false, onBlock); return want.size > 0; }
      want.delete(en.path);
      const bytes = readEntry(st, a, en, true, onBlock);
      post({req, file: {path: en.path, bytes}}, [bytes.buffer]);
      return want.size > 0;
    });
  } catch (err) { fail(req, err, post); return; }
  if (want.size) { post({req, error: "missing from the archive: " + [...want][0], code: "damaged"}); return; }
  post({req, done: true});
}

if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  const st = createArchiveState();
  const post = (m, transfer) => self.postMessage(m, transfer || []);
  let chain = Promise.resolve();
  self.onmessage = e => {
    const m = e.data || {};
    chain = chain.then(async () => {
      try {
        if (m.open) await handleOpen(st, m.open, post);
        else if (m.piece) handlePiece(st, m.piece, post);
        else if (m.list) handleList(st, m.list, post);
        else if (m.extract) handleExtract(st, m.extract, post);
      } catch (err) { fail(m.list ? m.list.req : m.extract ? m.extract.req : null, Object.assign(err instanceof Error ? err : new Error(String(err)), {code: "memory"}), post); }
    });
  };
}
