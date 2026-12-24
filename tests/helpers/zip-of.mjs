// tests/helpers/zip-of.mjs — a zip built in memory, honest or not: entries are [name, bytes, options].
// options: method 0 (stored, the default) or 8 (deflated); usize: the unpacked size the zip claims, whatever is true;
// packed: bytes are deflated already; offset: where the directory points (several entries over the same data).
import { deflateRawSync } from "node:zlib";

export function zipOf(entries) {
  const enc = new TextEncoder(), parts = [], cd = [];
  let at = 0;
  for (const [name, bytes, o = {}] of entries) {
    const n = enc.encode(name), method = o.method ?? 0, data = method === 8 && !o.packed ? new Uint8Array(deflateRawSync(bytes)) : bytes, usize = o.usize ?? bytes.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, method, true); lh.setUint32(18, data.length, true); lh.setUint32(22, usize, true); lh.setUint16(26, n.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, method, true); ch.setUint32(20, data.length, true); ch.setUint32(24, usize, true); ch.setUint16(28, n.length, true); ch.setUint32(42, o.offset ?? at, true);
    cd.push(new Uint8Array(ch.buffer), n);
    parts.push(new Uint8Array(lh.buffer), n, data);
    at += 30 + n.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cd.reduce((t, p) => t + p.length, 0), true); end.setUint32(16, at, true);
  return new Uint8Array(Buffer.concat([...parts, ...cd, new Uint8Array(end.buffer)]));
}
