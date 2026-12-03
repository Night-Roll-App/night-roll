// tools/brand/piano/kit.mjs — the drawing kit behind the Keywing (piano) and Halloo (chat) icon candidates:
// a 32×32 colour layer with rows/rect/outline, a keyboard, notes and note bars, and emit(), which writes
// <name>-icons.json, <name>-icons.png (contact sheet), <name>/<id>-1024.png and <name>/<id>.imageset/
// (transparent in-app mascot, the shape of Fretworks'/Tuner's Mascot.imageset) into docs/brand/mascots/.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import zlib from "node:zlib";
import { canvas, hex } from "../dragon/png.mjs";

export const OUT = new URL("../../../docs/brand/mascots/", import.meta.url);
export const read = f => JSON.parse(readFileSync(new URL(f, OUT), "utf8"));
export const N = 32;
export const C = { k: "#080B16", blue: "#2E4A8A", skin: "#EFC9A0", white: "#E8ECF8", wood: "#9A6338", gold: "#E4C36A", red: "#E0243A", dred: "#8E1426",
  grey: "#8C96B4", violet: "#3B3566", lilac: "#6B62A3", sky: "#7FA8F5", mint: "#9FE0C3", green: "#3FBF8F", dgold: "#B08A3A", dviolet: "#2E2360", dking: "#4A3A8C", cream: "#EDE3C8" };

// a layer is a 32×32 grid of hex colours (null = transparent)
export class Layer {
  constructor() { this.g = [...Array(N)].map(() => Array(N).fill(null)); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < N && y < N) this.g[y][x] = c; return this; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); return this; }
  clear(x, y, w, h) { return this.rect(x, y, w, h, null); }
  // rows of palette letters ('.' = skip); pal maps letter → hex
  rows(rows, pal, x = 0, y = 0) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== ".") this.set(x + i, y + j, pal[ch]); })); return this; }
  // 1-px dark outline around everything drawn so far
  outline(c = C.k) {
    const add = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!this.g[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => this.g[y + b]?.[x + a] && this.g[y + b][x + a] !== c)) add.push([x, y]);
    add.forEach(([x, y]) => this.set(x, y, c)); return this;
  }
  put(l, dx = 0, dy = 0) { l.g.forEach((r, y) => r.forEach((c, x) => { if (c) this.set(x + dx, y + dy, c); })); return this; }
  encode() {
    const pal = {}, by = {}, pool = "kbswogrhvmuynaedcDWMHTqEFBpRxz";
    let n = 0;
    const px = this.g.map(r => r.map(c => { if (!c) return "."; if (!by[c]) { by[c] = pool[n++]; pal[by[c]] = c; } return by[c]; }).join(""));
    return { pal, px };
  }
}

// ---- parts -------------------------------------------------------------------------------
// keyboard: n white keys of `pitch` px (incl. the 1-px gap), black keys over the gaps a piano has
export function keys(l, x, y, n, pitch, h, bh, { lit = {}, bw = pitch >= 5 ? 3 : 2, octave = 0 } = {}) {
  const W = n * pitch + 1;
  l.rect(x, y, W, h + 1, C.k);
  for (let i = 0; i < n; i++) { l.rect(x + i * pitch + 1, y, pitch - 1, h, lit[i] || C.white); l.rect(x + i * pitch + 1, y + h - 1, pitch - 1, 1, lit[i] ? C.dgold : C.grey); }
  for (let i = 0; i < n - 1; i++) if ([0, 1, 3, 4, 5].includes((i + octave) % 7)) l.rect(x + (i + 1) * pitch - (bw >> 1), y, bw, bh, C.k);
  return W;
}
export const note = (c = C.gold) => new Layer().rows([".gg", ".g.", ".g.", "gg.", "gg."], { g: c }, 1, 1).outline();
export const note2 = (c = C.gold) => new Layer().rows(["..ggg", "..g.g", "..g.g", "gggg.", "gg.gg", "...gg"], { g: c }, 1, 1).outline();
export const bar = (h, c) => new Layer().rect(1, 1, 3, h, c).outline();

// ---- outputs -----------------------------------------------------------------------------
const draw = (cv, s, x0, y0, size, fit = 1) => {
  cv.rect(x0, y0, size, size, hex("#0D1120"));
  const sc = Math.floor(size * fit / N), off = Math.floor((size - N * sc) / 2);
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(x0 + off + x * sc, y0 + off + y * sc, sc, sc, hex(s.pal[ch])); }));
};
// nearest-neighbour shrink of the 1024 icon, so the sheet's small tile is what a home screen shows
const shrink = (src, S, x0, y0, size, cv) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let r = 0, g = 0, b = 0, n = 0; const a = Math.floor(x * S / size), a2 = Math.floor((x + 1) * S / size), c = Math.floor(y * S / size), c2 = Math.floor((y + 1) * S / size); for (let j = c; j < c2; j += 2) for (let i = a; i < a2; i += 2) { const o = (j * S + i) * 3; r += src[o]; g += src[o + 1]; b += src[o + 2]; n++; } cv.put(x0 + x, y0 + y, [r / n | 0, g / n | 0, b / n | 0]); } };

// tiny 3×5 label font (ids only)
const F = { C: "111100100100111", P: "110101110100100", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001010010", 8: "111101111101111", 9: "111101111001111", 0: "111101101101111" };
const label = (cv, text, x, y) => [...text].forEach((ch, k) => { const g = F[ch]; if (g) for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === "1") cv.rect(x + k * 16 + q * 3, y + r * 3, 3, 3, hex("#E4C36A")); });

export function emit(name, list, parts = {}) {
  mkdirSync(new URL(name + "/", OUT), { recursive: true });
  writeFileSync(new URL(name + "-icons.json", OUT), JSON.stringify(list, null, 1) + "\n");
  const cols = 4, BIG = 256, PAD = 16, LAB = 22, cellW = BIG + PAD * 2, cellH = LAB + BIG + 10 + 60 + PAD * 2;
  const sheet = canvas(cols * cellW, Math.ceil(list.length / cols) * cellH, "#080B16");
  list.forEach((s, i) => {
    const ios = canvas(1024, 1024, "#0D1120"); draw(ios, s, 0, 0, 1024, 0.8); // same framing as app-icon-ios.mjs
    ios.save(new URL(`${name}/${s.id}-1024.png`, OUT));
    const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
    sheet.rect(cx + 4, cy + 4, cellW - 8, cellH - 8, hex("#161C30"));
    label(sheet, s.id, cx + PAD, cy + PAD);
    shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB, BIG, sheet);
    shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB + BIG + 10, 60, sheet);
    // transparent in-app mascot (×6 = 192 px, the Tuner's size)
    const sc = 6, S = N * sc, buf = Buffer.alloc(S * S * 4);
    s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === ".") return; const c = [...hex(s.pal[ch]), 255]; for (let j = 0; j < sc; j++) for (let k = 0; k < sc; k++) buf.set(c, ((y * sc + j) * S + x * sc + k) * 4); }));
    const dir = new URL(`${name}/${s.id}.imageset/`, OUT); mkdirSync(dir, { recursive: true });
    writeFileSync(new URL("mascot.png", dir), rgba(buf, S));
    writeFileSync(new URL("Contents.json", dir), JSON.stringify({ images: [{ filename: "mascot.png", idiom: "universal" }], info: { author: "xcode", version: 1 }, properties: { "template-rendering-intent": "original" } }, null, 2) + "\n");
  });
  sheet.save(new URL(name + "-icons.png", OUT));
  // extra sheets of part of the set, e.g. { "chat-icons-horn.png": s => … }
  for (const [file, pick] of Object.entries(parts)) {
    const part = list.filter(pick), sh = canvas(cols * cellW, Math.ceil(part.length / cols) * cellH, "#080B16");
    part.forEach((s, i) => {
      const ios = canvas(1024, 1024, "#0D1120"); draw(ios, s, 0, 0, 1024, 0.8);
      const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
      sh.rect(cx + 4, cy + 4, cellW - 8, cellH - 8, hex("#161C30"));
      label(sh, s.id, cx + PAD, cy + PAD);
      shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB, BIG, sh);
      shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB + BIG + 10, 60, sh);
    });
    sh.save(new URL(file, OUT));
  }
  console.log(list.map(s => s.id).join(" "), `→ docs/brand/mascots/${name}-icons.{json,png}, ${name}/`);
}

function rgba(buf, S) {
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) buf.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
  const table = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(S, 0); ih.writeUInt32BE(S, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
