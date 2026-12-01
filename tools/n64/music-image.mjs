// The music image: what a game backup leaves behind once its music has been
// found (rom.mjs prepareRom) — the audio files at their own cartridge
// offsets, any relocated tables in a small RAM space, and the facts prepare
// measured (rows, lengths, dialect). The backup itself is never kept.
//
// One container, one loader: a fresh import and a reload both go through
// loadMusicImage, so a capture can never depend on a prepare-time object.
// Its own magic, not a PSF: nothing that plays USF files should mistake it
// for one, and the kind sniff stays unambiguous.
//
// Layout (big-endian): "NR64MUSI", u32 version, u32 meta length, UTF-8 JSON
// meta, pad to 4; then chunks {u8 space (0 rom, 1 ram), 3 pad, u32 offset,
// u32 length, bytes, pad to 4} until a chunk of length 0.
import { SparseImage } from "./usf.mjs";

export const MUSIC_IMAGE_MAGIC = "NR64MUSI";
export const MUSIC_IMAGE_VERSION = 1;
export const MUSIC_IMAGE_EXT = ".n64music";
const SPACES = ["rom", "ram"];

export function isMusicImage(b) {
  if (!b || b.length < 16) return false;
  for (let i = 0; i < 8; i++) if (b[i] !== MUSIC_IMAGE_MAGIC.charCodeAt(i)) return false;
  return true;
}

const pad4 = n => (n + 3) & ~3;

// {meta, rom: [{offset, bytes}], ram: [{offset, bytes}]} -> Uint8Array
export function writeMusicImage({meta, rom = [], ram = []}) {
  const json = new TextEncoder().encode(JSON.stringify(meta || {}));
  const chunks = [...rom.map(c => ({space: 0, ...c})), ...ram.map(c => ({space: 1, ...c}))].filter(c => c.bytes.length);
  let size = 16 + pad4(json.length) + 12;
  for (const c of chunks) size += 12 + pad4(c.bytes.length);
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) out[i] = MUSIC_IMAGE_MAGIC.charCodeAt(i);
  dv.setUint32(8, MUSIC_IMAGE_VERSION); dv.setUint32(12, json.length);
  out.set(json, 16);
  let p = 16 + pad4(json.length);
  for (const c of chunks) {
    out[p] = c.space; dv.setUint32(p + 4, c.offset >>> 0); dv.setUint32(p + 8, c.bytes.length);
    out.set(c.bytes, p + 12);
    p += 12 + pad4(c.bytes.length);
  }
  return out; // the terminator (length 0) is the zero-filled tail
}

// -> {rom: SparseImage, ram: SparseImage, meta, image: true}; the chunks are
// views into `bytes` (no copy)
export function loadMusicImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isMusicImage(b)) throw new Error("not a Night Roll music image");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const version = dv.getUint32(8);
  if (version !== MUSIC_IMAGE_VERSION) throw new Error("music image version " + version + " is newer than this app reads");
  const metaLen = dv.getUint32(12);
  if (16 + metaLen > b.length) throw new Error("music image: the header runs off the end");
  const meta = JSON.parse(new TextDecoder().decode(b.subarray(16, 16 + metaLen)));
  const rom = new SparseImage(), ram = new SparseImage();
  let p = 16 + pad4(metaLen);
  for (;;) {
    if (p + 12 > b.length) throw new Error("music image: the chunk list runs off the end at " + p);
    const space = b[p], offset = dv.getUint32(p + 4), len = dv.getUint32(p + 8);
    if (len === 0) break;
    if (space >= SPACES.length) throw new Error("music image: unknown space " + space + " at " + p);
    if (p + 12 + len > b.length) throw new Error("music image: chunk at " + p + " runs off the end");
    (space === 0 ? rom : ram).write(offset, b.subarray(p + 12, p + 12 + len));
    p += 12 + pad4(len);
  }
  return {rom, ram, meta, image: true};
}
