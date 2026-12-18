// tests/helpers/rar-store.mjs — a stored (uncompressed) RAR 5 archive built in memory, so the archive tests can put
// free or synthetic chip files in a .rar or .rsn without a RAR tool (there is none on the Mac, and no game set is
// ever committed). Only what libarchive needs to read it back: the signature, a main header, one file header per
// entry (CRC32 of the data, method 0 "store") and the end header. Paths keep their folders ("Game/01.spc").
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function vint(n) { // RAR 5's variable-length integer: 7 bits a byte, low first, high bit = more
  const out = [];
  do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 0x80; out.push(b); } while (n);
  return out;
}
const u32 = n => [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF];
function block(fields) { // CRC32, header size, then the header (type, flags, …)
  const size = vint(fields.length);
  const body = Uint8Array.from([...size, ...fields]);
  return Uint8Array.from([...u32(crc32(body)), ...body]);
}
// files: [{path, bytes}] → the .rar's bytes
export function rarStore(files) {
  const parts = [Uint8Array.from([0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x01, 0x00]), block([1, 0, 0])];
  const enc = new TextEncoder();
  for (const f of files) {
    const name = enc.encode(f.path), data = f.bytes;
    parts.push(block([
      2, 0x02, ...vint(data.length), // file header, a data area follows
      0x04, ...vint(data.length), ...vint(0x20), ...u32(crc32(data)), // file flags: CRC32 present; unpacked size; attributes
      0, 0, ...vint(name.length), ...name, // compression info 0 (version 0, method 0 = store); host Windows (attributes 0x20: a file); name
    ]), data);
  }
  parts.push(block([5, 0, 0]));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
