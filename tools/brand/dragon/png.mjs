// Zero-dependency PNG writer + sprite drawing, same output as tools/brand/app-icon-*.mjs.
import { writeFileSync } from "node:fs";
import zlib from "node:zlib";

export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const table = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

export function canvas(W, H, bg) {
  const buf = Buffer.alloc(W * H * 3);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) buf.set(c, (y * W + x) * 3); };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
  rect(0, 0, W, H, hex(bg));
  const save = file => {
    const raw = Buffer.alloc((W * 3 + 1) * H);
    for (let y = 0; y < H; y++) buf.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
    const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
    writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
  };
  return { buf, put, rect, save, W, H };
}

// sprite on #0D1120 at the largest integer scale fitting `size` (app-icon-sheet framing)
export function icon(cv, s, x0, y0, size) {
  cv.rect(x0, y0, size, size, hex("#0D1120"));
  const sc = Math.floor(size / 24), off = Math.floor((size - 24 * sc) / 2);
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(x0 + off + x * sc, y0 + off + y * sc, sc, sc, hex(s.pal[ch])); }));
}

// tiny 3x5 font for labels
const F = { a: "000011101101011", b: "100100110101110", c: "000011100100011", B: "110101110101110", P: "110101110100100", 0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001010010", 8: "111101111101111", 9: "111101111001111" };
export const label = (cv, text, x, y, sc, c) => [...text].forEach((ch, k) => { const g = F[ch]; if (g) for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === "1") cv.rect(x + k * 16 + q * sc, y + r * sc, sc, sc, hex(c)); });

// contact sheet: each sprite at 180 and 60 px, labelled (same layout as app-icon-sheet.mjs)
export function sheet(list, file, cols = 4) {
  const S180 = 180, S60 = 60, PAD = 16, LABEL = 22, cellW = S180 + PAD * 2, cellH = LABEL + S180 + 10 + S60 + PAD * 2;
  const cv = canvas(cols * cellW, Math.ceil(list.length / cols) * cellH, "#080B16");
  list.forEach((s, i) => {
    const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
    cv.rect(cx + 4, cy + 4, cellW - 8, cellH - 8, hex("#161C30"));
    label(cv, s.id, cx + PAD, cy + PAD, 3, "#E4C36A");
    icon(cv, s, cx + PAD, cy + PAD + LABEL, S180);
    icon(cv, s, cx + PAD, cy + PAD + LABEL + S180 + 10, S60);
  });
  cv.save(file);
}

// 1024 opaque iOS icon, exactly as tools/brand/app-icon-ios.mjs frames it
export function ios(s, file) {
  const SIZE = 1024, sc = Math.floor(SIZE * 0.8 / 24), off = (SIZE - 24 * sc) / 2;
  const cv = canvas(SIZE, SIZE, "#0D1120");
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(off + x * sc, off + y * sc, sc, sc, hex(s.pal[ch])); }));
  cv.save(file);
}
