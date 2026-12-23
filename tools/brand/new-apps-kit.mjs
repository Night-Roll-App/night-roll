// tools/brand/new-apps-kit.mjs — shared kit for the new apps' mascot candidates (Josh #1656: ear trainer E,
// drums D, sprite editor S, game maker G; rules in docs/brand/mascots/new-apps.md). Builds on the piano kit's
// 32×32 Layer and palette. emit() writes, into docs/brand/mascots/<app>/: icons.json, <id>-1024.png (25×, as
// app-icon-ios.mjs frames it), <id>-180.png (5×) and <id>-120.png (3×), <id>.imageset/ (transparent 6×),
// icons.png (contact sheet: 256 px and the 60 px home-screen size) and icons.html (the pick-one page).
import { writeFileSync, mkdirSync } from "node:fs";
import zlib from "node:zlib";
import { Layer, C, N, note, note2 } from "./piano/kit.mjs";
import { canvas, hex } from "./dragon/png.mjs";

export { Layer, C, N, note, note2 };
export const OUT = new URL("../../docs/brand/mascots/", import.meta.url);
const BG = "#0D1120";

// left half (16 wide) → full 32-wide rows, mirrored about the centre
export const sym = half => half.map(r => { const h = r.padEnd(16, ".").slice(0, 16); return h + [...h].reverse().join(""); });
// rows of letters onto a new layer (pal: letter → hex; "." = empty), then the 1-px ink outline
export const art = (rows, pal, x = 0, y = 0) => new Layer().rows(rows, { k: C.k, ...pal }, x, y).outline();
// sound arcs ")" on the right / "(" on the left: 1-px curves of `c`
export function arc(l, x, y, h, dir = 1, c = C.sky) {
  l.set(x, y, c).set(x, y + h - 1, c);
  for (let j = 1; j < h - 1; j++) l.set(x + dir, y + j, c);
  return l;
}

// whole-multiple framing on the night floor
export function draw(cv, s, x0, y0, size, fit = 0.8, scale = 0) {
  cv.rect(x0, y0, size, size, hex(BG));
  const sc = scale || Math.floor(size * fit / N), off = Math.floor((size - N * sc) / 2);
  s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") cv.rect(x0 + off + x * sc, y0 + off + y * sc, sc, sc, hex(s.pal[ch])); }));
}
// box-average shrink of the 1024 icon: what a home screen shows at that size (preview only, never an asset)
export const shrink = (src, S, x0, y0, size, cv) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let r = 0, g = 0, b = 0, n = 0; const a = Math.floor(x * S / size), a2 = Math.floor((x + 1) * S / size), c = Math.floor(y * S / size), c2 = Math.floor((y + 1) * S / size); for (let j = c; j < c2; j += 2) for (let i = a; i < a2; i += 2) { const o = (j * S + i) * 3; r += src[o]; g += src[o + 1]; b += src[o + 2]; n++; } cv.put(x0 + x, y0 + y, [r / n | 0, g / n | 0, b / n | 0]); } };

// tiny 3×5 font for ids and app names
const F = { A: "010101111101101", D: "110101101101110", E: "111100110100111", G: "011100101101011", I: "111010010010111", K: "101101110101101", M: "1000111011101011000110001", N: "110101101101101", O: "010101101101010", P: "110101110100100", R: "110101110101101", S: "011100010001110", T: "111010010010010", U: "101101101101111",
  a: "000011101101011", b: "100100110101110", c: "000011100100011", d: "001001011101011",
  1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001010010", 8: "111101111101111", 9: "111101111001111", 0: "111101101101111" };
// glyphs are 3 wide, except M (5); a–d are the lowercase variant letters (round 2: D2a…)
export const label = (cv, text, x, y, sc = 3, c = "#E4C36A") => { let at = x; for (const ch of text) { const g = F[ch], w = g ? g.length / 5 : 3; if (g) for (let r = 0; r < 5; r++) for (let q = 0; q < w; q++) if (g[r * w + q] === "1") cv.rect(at + q * sc, y + r * sc, sc, sc, hex(c)); at += (w + 1) * sc; } };

export const icon1024 = s => { const cv = canvas(1024, 1024, BG); draw(cv, s, 0, 0, 1024); return cv; };

// rules: link to the family rules from the app's folder (round-2 folders sit one level deeper)
export function emit(app, title, lede, list, rules = "../new-apps.md") {
  const dir = new URL(app + "/", OUT);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("icons.json", dir), JSON.stringify(list, null, 1) + "\n");
  const cols = 4, BIG = 256, PAD = 16, LAB = 22, cellW = BIG + PAD * 2, cellH = LAB + BIG + 10 + 60 + PAD * 2;
  const sheet = canvas(cols * cellW, Math.ceil(list.length / cols) * cellH, "#080B16");
  list.forEach((s, i) => {
    const ios = icon1024(s); ios.save(new URL(`${s.id}-1024.png`, dir));
    for (const [size, sc] of [[180, 5], [120, 3]]) { const cv = canvas(size, size, BG); draw(cv, s, 0, 0, size, 0, sc); cv.save(new URL(`${s.id}-${size}.png`, dir)); }
    const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH;
    sheet.rect(cx + 4, cy + 4, cellW - 8, cellH - 8, hex("#161C30"));
    label(sheet, s.id, cx + PAD, cy + PAD);
    shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB, BIG, sheet);
    shrink(ios.buf, 1024, cx + PAD, cy + PAD + LAB + BIG + 10, 60, sheet);
    const sc = 6, S = N * sc, buf = Buffer.alloc(S * S * 4);
    s.px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === ".") return; const c = [...hex(s.pal[ch]), 255]; for (let j = 0; j < sc; j++) for (let k = 0; k < sc; k++) buf.set(c, ((y * sc + j) * S + x * sc + k) * 4); }));
    const set = new URL(`${s.id}.imageset/`, dir); mkdirSync(set, { recursive: true });
    writeFileSync(new URL("mascot.png", set), rgba(buf, S));
    writeFileSync(new URL("Contents.json", set), JSON.stringify({ images: [{ filename: "mascot.png", idiom: "universal" }], info: { author: "xcode", version: 1 }, properties: { "template-rendering-intent": "original" } }, null, 2) + "\n");
  });
  sheet.save(new URL("icons.png", dir));
  writeFileSync(new URL("icons.html", dir), html(title, lede, list, rules));
  console.log(list.map(s => s.id).join(" "), `→ docs/brand/mascots/${app}/`);
}

const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const CSS = `:root { color-scheme: dark; --bg:#0D1120; --panel:#161C30; --grid:#242C48; --text:#C7D0E8; --dim:#929CC2; --gold:#E4C36A; --mono: ui-monospace,"SF Mono",Menlo,Consolas,monospace; }
  * { box-sizing: border-box; }
  html,body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 var(--mono); -webkit-text-size-adjust:100%; overflow-x:hidden; }
  main { max-width:1240px; margin:0 auto; padding:28px 16px 56px; }
  h1 { margin:0 0 6px; color:var(--gold); font-size:clamp(22px,5vw,32px); }
  h2 { margin:32px 0 12px; color:var(--gold); font-size:18px; }
  p.lede { margin:0 0 24px; color:var(--dim); max-width:70ch; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr)); gap:14px; }
  .card { background:var(--panel); border:1px solid var(--grid); border-radius:10px; padding:12px; display:grid; gap:10px; }
  .lab { font-weight:700; color:var(--gold); font-size:18px; } .lab span { color:var(--text); font-weight:400; font-size:14px; margin-left:8px; }
  .row { display:flex; gap:12px; align-items:flex-end; flex-wrap:wrap; }
  img { image-rendering:pixelated; display:block; background:var(--bg); }
  .big { width:100%; max-width:256px; aspect-ratio:1; border-radius:22.5%; }
  .small { width:60px; height:60px; border-radius:13.5px; image-rendering:auto; }
  .card p { margin:0; font-size:13px; color:#AEB8D4; }
  .strip { display:flex; flex-wrap:wrap; gap:18px; background:#000; border:1px solid var(--grid); border-radius:10px; padding:18px; }
  .strip figure { margin:0; display:grid; justify-items:center; gap:4px; font-size:12px; color:var(--dim); }
  .full img { width:100%; max-width:1024px; margin:0 0 6px; border-radius:22.5%; }`;
export const card = (s, pre = "") => `    <div class="card"><div class="lab">${s.id}<span>${esc(s.name)}</span></div><div class="row"><a href="${pre}${s.id}-1024.png"><img class="big" src="${pre}${s.id}-1024.png" alt="${s.id}: ${esc(s.line)}"></a><img class="small" src="${pre}${s.id}-1024.png" alt=""></div><p>${esc(s.line)}</p></div>`;
const html = (title, lede, list, rules) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  ${CSS}
</style>
<main>
  <h1>${title}</h1>
  <p class="lede">${lede} Each is shown large and at the 60 px home-screen size; the full 1024 px icons are at the bottom of the page. Rules: <a href="${rules}" style="color:#7D95F0">new-apps.md</a>.</p>
  <div class="grid">
${list.map(s => card(s)).join("\n")}
  </div>
  <h2>At 60 px, side by side</h2>
  <div class="strip">
${list.map(s => `    <figure><img class="small" src="${s.id}-1024.png" alt="${s.id} at 60 px"><figcaption>${s.id}</figcaption></figure>`).join("\n")}
  </div>
  <h2>At 1024 px</h2>
  <div class="full">
${list.map(s => `    <div class="lab">${s.id}</div><img src="${s.id}-1024.png" alt="${s.id} at 1024 px" loading="lazy">`).join("\n")}
  </div>
</main>
`;

function rgba(buf, S) {
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) buf.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
  const table = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(S, 0); ih.writeUInt32BE(S, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---- shapes (round 2) ---------------------------------------------------------------------
// rows given as [y, x, "letters"] segments, for drawings that are not mirror-symmetric
export const segs = (l, pal, ss) => { for (const [y, x, s] of ss) l.rows([s], pal, x, y); return l; };
// filled ellipse; c is a colour or (x, y, u, v) → colour, u/v the offsets scaled to −1…1
export const ell = (l, cx, cy, rx, ry, c) => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const u = (x - cx) / rx, v = (y - cy) / ry;
    if (u * u + v * v <= 1) l.set(x, y, typeof c === "function" ? c(x, y, u, v) : c);
  }
  return l;
};
// flat shading for a round body lit from the upper left: base, a shade on the lower-right rim, a light spot
export const lit = (base, shade, light) => (x, y, u, v) => {
  const d = u * u + v * v;
  if (shade && d > 0.55 && u + v > 0.55) return shade;
  if (light && d > 0.12 && d < 0.4 && u < -0.15 && v < -0.25) return light;
  return base;
};
// w×w-pen straight line and polyline
export const line = (l, x0, y0, x1, y1, c, w = 1) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
  for (let i = 0; i <= n; i++) l.rect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), w, w, c);
  return l;
};
export const path = (l, pts, c, w = 2) => { for (let i = 1; i < pts.length; i++) line(l, ...pts[i - 1], ...pts[i], c, w); return l; };
// a drumstick: wood shaft from the grip (x0, y0) to a 2×2 cream bead at (x1, y1)
export const stick = (l, x0, y0, x1, y1) => line(l, x0, y0, x1, y1, C.wood).rect(x1, y1, 2, 2, C.cream);
