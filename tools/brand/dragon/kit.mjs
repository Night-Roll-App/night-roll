// Sprite kit for the dragon icons: an N×N grid painted as layers (space = transparent),
// optional per-layer outline (k drawn around the layer, over whatever is under it),
// then a global auto-outline into empty cells, like bards.mjs.
import { canvas, hex } from "./png.mjs";

export const K = "#080B16";
export const pad = (lines, w) => lines.map(r => r.padEnd(w, " "));
export const mirror = lines => { const w = Math.max(...lines.map(r => r.length)); return pad(lines, w).map(r => [...r].reverse().join("")); };

export function build(N, pal, layers) {
  const g = [...Array(N)].map(() => [...".".repeat(N)]);
  for (const L of layers) {
    const [x0, y0, lines, opt = {}] = L;
    const mine = new Set();
    lines.forEach((r, y) => [...r].forEach((ch, x) => {
      const X = x0 + x, Y = y0 + y;
      if (ch !== " " && X >= 0 && Y >= 0 && X < N && Y < N) { g[Y][X] = ch === "_" ? "." : ch; if (ch !== "_") mine.add(Y * N + X); }
    }));
    if (opt.ol) {
      const add = [];
      for (const i of mine) { const x = i % N, y = (i / N) | 0;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b;
          if (X >= 0 && Y >= 0 && X < N && Y < N && !mine.has(Y * N + X) && !(opt.keep || "").includes(g[Y][X])) add.push([X, Y]); } }
      add.forEach(([x, y]) => g[y][x] = "k");
    }
  }
  const add = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y][x] !== "." && g[y][x] !== "k" && !(pal.noOutline || "").includes(g[y][x]))
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N && g[Y][X] === ".") add.push([X, Y]); }
  add.forEach(([x, y]) => g[y][x] = "k");
  const px = g.map(r => r.join(""));
  const P = { k: K, ...pal }; delete P.noOutline;
  const miss = [...new Set(px.join("").replace(/\./g, ""))].filter(c => !P[c]);
  if (miss.length) throw new Error("missing palette " + miss);
  for (const k of Object.keys(P)) if (!px.join("").includes(k)) delete P[k];
  return { pal: P, px };
}

const BG = "#0D1120";
export function drawAt(cv, s, x0, y0, size) {
  cv.rect(x0, y0, size, size, hex(BG));
  const N = s.px.length, sc = Math.floor(size / N), off = Math.floor((size - N * sc) / 2);
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(x0 + off + x * sc, y0 + off + y * sc, sc, sc, hex(s.pal[ch])); }));
}
// 1024 opaque icon, sprite at 80% like tools/brand/app-icon-ios.mjs
export function ios(s, file) {
  const SIZE = 1024, N = s.px.length, sc = Math.floor(SIZE * 0.8 / N), off = Math.floor((SIZE - N * sc) / 2);
  const cv = canvas(SIZE, SIZE, BG);
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(off + x * sc, off + y * sc, sc, sc, hex(s.pal[ch])); }));
  cv.save(file);
}
const F = { D: "110101101101110", a: "000011101101011", b: "100100110101110", c: "000011100100011", d: "001001011101011", e: "000111111100011", f: "011100110100100", g: "011101011001110", h: "100100110101101", i: "010000010010010", j: "001000001001110", k: "100101110101101", l: "110010010010111", m: "000111111101101", n: "000110101101101", o: "000010101101010", p: "000110101110100", q: "000011101011001", r: "000011100100100", s: "000011110001110", t: "010111010010011", 0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001010010", 8: "111101111101111", 9: "111101111001111" };
const label = (cv, text, x, y, sc, c) => [...text].forEach((ch, k) => { const g = F[ch]; if (g) for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === "1") cv.rect(x + k * 16 + q * sc, y + r * sc, sc, sc, hex(c)); });
// contact sheet: each at 256 px and at 60 px, labelled
export function sheet(list, file, cols = 4, BIG = 256) {
  const S60 = 60, PAD = 16, LABEL = 22, cellW = BIG + PAD * 2, cellH = LABEL + BIG + 10 + S60 + PAD * 2;
  const cv = canvas(cols * cellW, Math.ceil(list.length / cols) * cellH, "#080B16");
  list.forEach((s, i) => {
    const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
    cv.rect(cx + 4, cy + 4, cellW - 8, cellH - 8, hex("#161C30"));
    label(cv, s.id, cx + PAD, cy + PAD, 3, "#E4C36A");
    drawAt(cv, s, cx + PAD, cy + PAD + LABEL, BIG);
    drawAt(cv, s, cx + PAD, cy + PAD + LABEL + BIG + 10, S60);
  });
  cv.save(file);
}

// vector helpers that return layers of cells: [0, 0, lines]
const toLayer = (N, cells) => { const g = [...Array(N)].map(() => [..." ".repeat(N)]); for (const [x, y, ch] of cells) if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = ch; return g.map(r => r.join("")); };
export const poly = (N, pts, ch) => {
  const cells = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x + 0.5, py = y + 0.5; let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) cells.push([x, y, ch]);
  }
  return cells;
};
export const line = (pts, ch) => {
  const cells = [];
  for (let k = 0; k < pts.length - 1; k++) {
    let [x0, y0] = pts[k]; const [x1, y1] = pts[k + 1];
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (;;) { cells.push([x0, y0, ch]); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  return cells;
};
export const cellsLayer = (N, cells, opt) => [0, 0, toLayer(N, cells), opt];
// merge ascii layers [x, y, lines] into one cells layer (so a body outlines as one piece)
export const merge = (N, parts, opt) => {
  const cells = [];
  for (const [x0, y0, lines] of parts) lines.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== " ") cells.push([x0 + x, y0 + y, ch]); }));
  return cellsLayer(N, cells, opt);
};
export const shift = (cells, dx, dy) => cells.map(([x, y, c]) => [x + dx, y + dy, c]);
// shift the drawing so its bounding box sits centred in the grid
export const center = s => {
  const N = s.px.length; let x0 = N, x1 = -1, y0 = N, y1 = -1;
  s.px.forEach((r, y) => [...r].forEach((c, x) => { if (c !== ".") { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }));
  const dx = Math.floor((N - 1 - x1 - x0) / 2), dy = Math.floor((N - 1 - y1 - y0) / 2);
  s.px = [...Array(N)].map((_, y) => [...Array(N)].map((_, x) => s.px[y - dy]?.[x - dx] ?? ".").join(""));
  return s;
};
// grow the grid by `p` cells on every side and outline anything that touched the old edge
export const grow = (s, p = 1) => {
  const N = s.px.length + 2 * p;
  const g = [...Array(N)].map((_, y) => [...Array(N)].map((_, x) => s.px[y - p]?.[x - p] ?? "."));
  const add = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y][x] !== "." && g[y][x] !== "k")
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N && g[Y][X] === ".") add.push([X, Y]); }
  add.forEach(([x, y]) => g[y][x] = "k");
  s.px = g.map(r => r.join(""));
  return s;
};

// transparent sprite PNG at `sc`× ('.' = transparent), RGBA
import { writeFileSync as _wfs } from "node:fs";
import _zlib from "node:zlib";
export function spritePng(s, file, sc = 6) {
  const N = s.px.length, W = N * sc, H = N * sc, raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = s.px[(y / sc) | 0][(x / sc) | 0], o = y * (W * 4 + 1) + 1 + x * 4;
    if (ch !== ".") { const h = s.pal[ch]; raw[o] = parseInt(h.slice(1, 3), 16); raw[o + 1] = parseInt(h.slice(3, 5), 16); raw[o + 2] = parseInt(h.slice(5, 7), 16); raw[o + 3] = 255; }
  }
  const T = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6;
  _wfs(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", _zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
}
