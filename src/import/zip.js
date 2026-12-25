// src/import/zip.js (layer 4) — a zip archive picked in the Import hub
// becomes its loose files (docs/plans/2026-11-28-retro-player.md): rips ship
// as one zip holding the chip file(s) and their .m3u, and a listener should
// not have to unpack one first. Only what a rip needs: stored (0) and
// deflated (8) entries, read from the central directory, inflated by the
// browser's own DecompressionStream("deflate-raw") — no vendored library.
// Folders, zero-length entries and entries we cannot read are skipped (said
// in the returned `skipped` list); names keep their basename only, since the
// hub routes files by name and bytes — the folder rides beside it as `dir`
// and the archive's own name as `zip`, so the hub can tell one game's files
// from another's (hub.js importAlbums). No encryption, no zip64.

export function isZip(bytes) { return bytes.length > 22 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04; }
export function zipName(name) { return /\.zip$/i.test(name || ""); }

function findEocd(b) { // the end-of-central-directory record: scan back from the end for its signature
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06) return i;
  return -1;
}
// pure: the central directory's entries — {name, method, csize, usize, offset, dir}
export function zipEntries(bytes) {
  const b = bytes, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const e = findEocd(b);
  if (e < 0) throw new Error("not a zip archive (no central directory)");
  const count = dv.getUint16(e + 10, true), cdOff = dv.getUint32(e + 16, true);
  return zipCdEntries(b, cdOff, count);
}
// A zip too big to hold whole (hub.js zipPickAlbums, a game at a time) is read in ranges: its last 64 KB for the
// end record (where the central directory is and how big), then the directory, then each entry's own bytes.
export const ZIP_TAIL = 65557;
export function zipEocdOf(tail) { // the end record in the zip's last bytes: {count, cdOff, cdSize}
  const e = findEocd(tail);
  if (e < 0) throw new Error("not a zip archive (no central directory)");
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  return {count: dv.getUint16(e + 10, true), cdSize: dv.getUint32(e + 12, true), cdOff: dv.getUint32(e + 16, true)};
}
export function zipLocalHeaderLength(head) { // a local header's own length (its name and extra field), from its first 30 bytes
  const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (head.length < 30 || dv.getUint32(0, true) !== 0x04034b50) throw new Error("bad local header");
  return 30 + dv.getUint16(26, true) + dv.getUint16(28, true);
}
// the entries of a central directory held at b[p…] (the whole zip, or the directory alone with p = 0)
export function zipCdEntries(b, p, count) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count && p + 46 <= b.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    out.push({name, method, csize, usize, offset, dir: name.endsWith("/")});
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
export function zipLocalData(bytes, entry) { // the entry's compressed bytes, past its local header
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const p = entry.offset;
  if (dv.getUint32(p, true) !== 0x04034b50) throw new Error("bad local header for " + entry.name);
  const nlen = dv.getUint16(p + 26, true), xlen = dv.getUint16(p + 28, true);
  const start = p + 30 + nlen + xlen;
  return bytes.subarray(start, start + entry.csize);
}
// max: the entry's own stated size. A zip can state 40 KB and unpack to gigabytes: what comes out is counted as it
// comes and the entry is given up the moment it passes what it stated, never held whole first.
export async function inflateRaw(data, inflater, max = Infinity) { // inflater: a test override (node:zlib); the browser's DecompressionStream otherwise
  if (inflater) { const out = await inflater(data); if (out.length > max) throw new Error("unpacks to more than it says"); return out; }
  if (typeof DecompressionStream === "undefined") throw new Error("this browser cannot inflate zip entries");
  const rd = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const {done, value} = await rd.read();
    if (done) break;
    n += value.length;
    if (n > max) { rd.cancel().catch(() => {}); throw new Error("unpacks to more than it says"); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
// what a zip's directory says it unpacks to, and whether that is a trap: over 1 GB out of less than a hundredth of it.
// Chip music is small and packs badly (a real set is 2 to 20 times its zip), so a big honest set passes.
export const ZIP_TRAP_BYTES = 1024 * 1024 * 1024, ZIP_TRAP_RATIO = 100;
export function zipUnpacked(entries) { return entries.reduce((t, en) => t + (zipJunk(en) ? 0 : en.usize), 0); }
export function zipTrap(entries, size) { const n = zipUnpacked(entries); return n > ZIP_TRAP_BYTES && n > size * ZIP_TRAP_RATIO; }
export function zipJunk(en) { return en.dir || !en.usize || /(^|\/)(__MACOSX\/|\.)/.test(en.name); } // folders, empty entries, the system's files
// [{name, bytes}] for every readable file in the archive (basenames only), plus `skipped` names
export async function unzip(bytes, inflater) {
  const files = [], skipped = [], entries = zipEntries(bytes);
  if (zipTrap(entries, bytes.length)) throw new Error("unpacks to too much");
  for (const en of entries) {
    if (zipJunk(en)) { if (!en.dir && en.usize) skipped.push(en.name); continue; }
    try {
      const raw = zipLocalData(bytes, en);
      const out = en.method === 0 ? raw.slice() : en.method === 8 ? await inflateRaw(raw, inflater, en.usize) : null;
      if (!out) { skipped.push(en.name); continue; }
      files.push({name: en.name.split("/").pop(), bytes: out, dir: en.name.split("/").slice(0, -1).join("/")});
    } catch (err) { skipped.push(en.name); }
  }
  return {files, skipped};
}
// the hub's picked list with every zip replaced by its contents, each tagged with its zip (a zip inside a zip is left alone)
export async function expandZips(loaded, inflater) {
  const out = [], skipped = [], shut = []; // shut: the zips none of whose files could be read
  for (const f of loaded) {
    if (!(isZip(f.bytes) || zipName(f.name))) { out.push(f); continue; }
    try { const r = await unzip(f.bytes, inflater); for (const x of r.files) out.push({...x, zip: f.name}); skipped.push(...r.skipped); if (r.skipped.length && !r.files.length) shut.push(f.name); }
    catch (err) { skipped.push(f.name + " (" + err.message + ")"); shut.push(f.name); }
  }
  return {files: out, skipped, shut};
}
