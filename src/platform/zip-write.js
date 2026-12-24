// src/platform/zip-write.js (layer 1) — a small zip WRITER, the counterpart of
// import/zip.js's reader: Export everything's zip sink and Export score / tab's
// one-zip delivery (Josh, 2026-11-29: "multiple export types at once … just give
// me a zip file with everything") both come through here. No library: stored
// (0) entries, or deflated (8) ones through the platform's own
// CompressionStream("deflate-raw") when it exists and the bytes shrink. UTF-8
// names (flag 0x0800), folders implied by the paths, no zip64 (an entry or the
// archive past 4 GB is refused), no encryption.
import { toBytes } from "./export-core.js";

export const ZIP_CRC_TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function zipCrc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = ZIP_CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export function zipDosTime(d) { // [time, date] in the DOS fields; a Date before 1980 (or none) → 1980-01-01 00:00
  if (!(d instanceof Date) || isNaN(d) || d.getFullYear() < 1980) return [0, (1 << 5) | 1];
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}
export async function zipDeflateRaw(bytes) { // null where the platform has no CompressionStream
  if (typeof CompressionStream === "undefined") return null;
  const cs = new CompressionStream("deflate-raw");
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer());
}
const hdr = (n, f) => { const b = new DataView(new ArrayBuffer(n)); f(b); return new Uint8Array(b.buffer); };

// zipWriter({deflate, now}) → {add(path, data), count, size, parts(), bytes()}. add() is async (deflate);
// call it one entry at a time. deflate: true = the platform's deflate-raw, a function = that deflater
// (tests), false/absent = stored. parts() is what a Blob wants (no copy); bytes() joins them.
export function zipWriter(opts = {}) {
  const parts = [], central = [];
  let offset = 0;
  const [dtime, ddate] = zipDosTime(opts.now || new Date());
  const deflater = opts.deflate === true ? zipDeflateRaw : typeof opts.deflate === "function" ? opts.deflate : null;
  const end = () => {
    const cd = [];
    let cdSize = 0;
    for (const e of central) {
      const h = hdr(46, v => {
        v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, e.method, true);
        v.setUint16(12, dtime, true); v.setUint16(14, ddate, true);
        v.setUint32(16, e.crc, true); v.setUint32(20, e.csize, true); v.setUint32(24, e.usize, true); v.setUint16(28, e.name.length, true); v.setUint32(42, e.offset, true);
      });
      cd.push(h, e.name); cdSize += 46 + e.name.length;
    }
    const eocd = hdr(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, central.length, true); v.setUint16(10, central.length, true); v.setUint32(12, cdSize, true); v.setUint32(16, offset, true); });
    return [...cd, eocd];
  };
  return {
    get count() { return central.length; },
    get size() { return offset; },
    async add(path, data) {
      const bytes = toBytes(data), name = new TextEncoder().encode(String(path).replace(/^\/+/, "")), crc = zipCrc32(bytes);
      if (central.length >= 0xFFFF) throw new Error("too many files for one zip (65535)");
      let body = bytes, method = 0;
      if (deflater && bytes.length > 64) {
        const z = await deflater(bytes);
        if (z && z.length < bytes.length) { body = z; method = 8; }
      }
      if (offset + 30 + name.length + body.length > 0xFFFFFFFF) throw new Error("the zip would pass 4 GB");
      const local = hdr(30, v => {
        v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, method, true);
        v.setUint16(10, dtime, true); v.setUint16(12, ddate, true);
        v.setUint32(14, crc, true); v.setUint32(18, body.length, true); v.setUint32(22, bytes.length, true); v.setUint16(26, name.length, true);
      });
      parts.push(local, name, body);
      central.push({name, crc, csize: body.length, usize: bytes.length, offset, method});
      offset += 30 + name.length + body.length;
    },
    take() { return parts.splice(0); }, // the bytes so far, handed over (a big zip written as it is made); parts() is then what is left plus the directory
    parts() { return [...parts, ...end()]; },
    bytes() {
      const all = this.parts(), out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
      let o = 0;
      for (const p of all) { out.set(p, o); o += p.length; }
      return out;
    },
  };
}
