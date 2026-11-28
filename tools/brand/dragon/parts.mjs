// Reusable dragon + guitar parts (ascii, space = transparent). Guitars are drawn neck
// up-right; mirror() them for neck up-left.
import { poly, line } from "./kit.mjs";

export const wing = (N, S, Wr, T1, T2, T3, m1, m2, m3, M, W) => [
  ...poly(N, [S, Wr, T1, m1, T2, m2, T3, m3], M),
  ...line([S, Wr], W), ...line([Wr, T1], W), ...line([Wr, T2], W), ...line([Wr, T3], W),
];

// profile head facing left: D scales, d shade, H horns, h crown spikes, y glowing eye, n nostril, w fangs
export const HEAD_L = [
  "           HH ",
  "         HHH  ",
  "   h h hHH  H ",
  "   ddddDDDHHH ",
  " DDDDyyDDDDD  ",
  "DDDDDDDDDDDDD ",
  "nDDDDDDDDDDDD ",
  " wkkwkkkDDDDD ",
  " ddddddddDDD  ",
  "  ddddddDDD   ",
];

export const SUPERSTRAT = [
  "               RR",
  "              rR ",
  "             rr  ",
  "            oo   ",
  "           oo    ",
  "          oo     ",
  "         oo      ",
  "        oo       ",
  "  rr   oo        ",
  "  rrr oo  r      ",
  "  rrrrowrrr      ",
  " rrrrwwrrr       ",
  "rrrrwwrrrr       ",
  "rrrwwrrrr        ",
  "rrrrrrrrr        ",
  " rrrrrrR         ",
  "  RRRRR          ",
];
export const FLYING_V = [
  "               ss",
  "              sS ",
  "             ss  ",
  "            oo   ",
  "           oo    ",
  "          oo     ",
  "         oo      ",
  "        oo       ",
  "       vv        ",
  "      vvvv       ",
  "     vvwvv       ",
  "   vvvwvvv       ",
  " vvvvv vvv       ",
  "vvvv   vvv       ",
  "vv    vvv        ",
  "      vvv        ",
  "      vv         ",
];
// sunburst: superstrat body recoloured edge e -> a -> Y core; headstock in e
export const SUNBURST = (() => {
  const g = SUPERSTRAT.map(r => [...r.replace(/R/g, "r")]);
  const body = (x, y) => g[y]?.[x] === "r" || g[y]?.[x] === "w";
  return g.map((r, y) => r.map((ch, x) => {
    if (ch !== "r") return ch;
    if (y < 4) return "e";
    let d = 9;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!body(x + i, y + j) && g[y + j]?.[x + i] !== "o") d = Math.min(d, Math.max(Math.abs(i), Math.abs(j)));
    return d <= 1 ? "e" : d === 2 ? "a" : "Y";
  }).join(""));
})();

export const GUITAR_PAL = {
  red: { r: "#E0243A", R: "#8E1426", w: "#E8ECF8", o: "#9A6338" },
  v: { v: "#23202E", s: "#C7D0E8", S: "#7A86AE", w: "#C7D0E8", o: "#5A3320" },
  sun: { e: "#6B2A12", a: "#D2691E", Y: "#F2C14E", w: "#F3E7C4", o: "#9A6338" },
};

// Procedural guitar: body centre (cx, cy), neck at 45° up-left (dir -1) or up-right (dir 1),
// neck length L cells. kind: "strat" (red superstrat), "v" (flying V), "sun" (sunburst strat).
// Keys: strat r body, R shade/bridge, w pickguard; v body v, s/S silver edge+headstock;
// sun e edge, a mid, Y core. o neck, t frets/inlay.
export function guitar(kind, cx, cy, dir = -1, L = 9, scale = 1) {
  const cells = [], at = {};
  const put = (x, y, c) => { at[x + "," + y] = c; };
  for (let y = cy - 16; y <= cy + 10; y++) for (let x = cx - 16; x <= cx + 16; x++) {
    const X = x + 0.5 - (cx + 0.5), Y = y + 0.5 - (cy + 0.5);
    const u = (dir * X - Y) / Math.SQRT2 / scale, v = (X * 1 + dir * Y) / Math.SQRT2 / scale;
    let c = null;
    if (kind === "v") {
      const lo = u > -7 && u < 1.2, half = (1.2 - u) * 0.55 + 1.3, notch = (-u - 2.6) * 0.55;
      if (lo && Math.abs(v) <= half && Math.abs(v) >= notch) c = (Math.abs(v) > half - 1 || u < -6) ? "s" : "v";
      if (c === "v" && Math.abs(u + 2.6) < 0.6 && Math.abs(v) < 1.6) c = "w";
    } else {
      const b = u < 0 ? 4.7 : 4.2, a = u < 0 ? 5.4 : 5.4;
      const inBody = (u / a) ** 2 + (v / b) ** 2 <= 1;
      const notch = u > 0.6 && Math.abs(v) < 2.0 + (u - 0.6) * 0.3;
      if (inBody && !notch) {
        if (kind === "sun") { const r = Math.sqrt((u / a) ** 2 + (v / b) ** 2); c = r > 0.8 ? "e" : r > 0.5 ? "a" : "Y"; }
        else c = (u / a) ** 2 + ((v - 0.9) / b) ** 2 > 1 && v > 0 ? "R" : "r";
        if (Math.abs(u + 0.9) < 0.9 && Math.abs(v) < 2.4) c = "w";
        if (Math.abs(u + 2.9) < 0.5 && Math.abs(v) < 1.6) c = kind === "sun" ? "e" : "R";
      }
    }
    if (u >= 0.5 && u <= L && Math.abs(v) <= 0.72) c = "o";
    if (u > L && u <= L + 2.6 && v >= -0.75 && v <= 1.6) c = kind === "v" ? "S" : kind === "sun" ? "e" : "R";
    if (c) put(x, y, c);
  }
  for (const [k, c] of Object.entries(at)) { const [x, y] = k.split(",").map(Number); cells.push([x, y, c]); }
  return cells;
}

// Same guitars at any neck angle (degrees; 0 = neck pointing right, 90 = up, 135 = up-left).
export function guitarAt(kind, cx, cy, deg, L = 10, scale = 1.15) {
  const t = deg * Math.PI / 180, dx = Math.cos(t), dy = -Math.sin(t), nx = -dy, ny = dx;
  const cells = [];
  for (let y = cy - 22; y <= cy + 12; y++) for (let x = cx - 22; x <= cx + 22; x++) {
    const X = x - cx, Y = y - cy, u = (X * dx + Y * dy) / scale, v = (X * nx + Y * ny) / scale;
    let c = null;
    if (kind === "v") {
      if (u >= -0.8 * 0 - 7.5 && u <= 0.8 && Math.abs(v) <= (-u + 0.8) * 0.5 + 1.2 && Math.abs(v) >= (-u - 3.2) * 0.5) c = "v";
    } else {
      const b = u < 0 ? 4.7 : 4.2, a = 5.4;
      const inBody = (u / a) ** 2 + (v / b) ** 2 <= 1, notch = u > 0.6 && Math.abs(v) < 2.0 + (u - 0.6) * 0.3;
      if (inBody && !notch) {
        if (kind === "sun") { const r = Math.sqrt((u / a) ** 2 + (v / b) ** 2); c = r > 0.8 ? "e" : r > 0.5 ? "a" : "Y"; }
        else c = (u / a) ** 2 + ((v - 0.9) / b) ** 2 > 1 && v > 0 ? "R" : "r";
        if (Math.abs(u + 0.9) < 0.9 && Math.abs(v) < 2.4) c = "w";
        if (Math.abs(u + 2.9) < 0.5 && Math.abs(v) < 1.6) c = kind === "sun" ? "e" : "R";
      }
    }
    if (u >= 0.5 && u <= L && Math.abs(v) <= 0.72) c = "o";
    if (u > L && u <= L + 2.6 && v >= -1.6 && v <= 0.75) c = kind === "v" ? "S" : kind === "sun" ? "e" : "R";
    if (c) cells.push([x, y, c]);
  }
  if (kind === "v") { // silver binding on the V's edge
    const has = new Set(cells.filter(c => c[2] === "v").map(([x, y]) => x + "," + y));
    for (const c of cells) if (c[2] === "v" && [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([a, b]) => !has.has(c[0] + a + "," + (c[1] + b)) && !cells.some(d => d[0] === c[0] + a && d[1] === c[1] + b && d[2] === "o"))) c[2] = "s";
  }
  return cells;
}
