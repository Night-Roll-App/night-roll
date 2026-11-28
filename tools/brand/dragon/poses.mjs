// The non-profile poses: head-on (FRONT), coiled round the moon (COIL), close-up head (CLOSE),
// rampant facing right (RAMPANT). Each exports { pal, layers } for kit.build at N = 32.
import { cellsLayer, merge, mirror, poly, line } from "./kit.mjs";
import { wing, guitarAt } from "./parts.mjs";
const N = 32;
const stub = { pal: { g: "#E4C36A" }, layers: [[10, 10, ["gg"]]] };
const RED = { r: "#E0243A", R: "#8E1426", w: "#E8ECF8", o: "#9A6338" };
const SUN = { e: "#6B2A12", a: "#D9741E", Y: "#F6C752", w: "#F3E7C4", o: "#9A6338" };
const VEE = { v: "#23202E", s: "#D5DCEE", S: "#D5DCEE", o: "#5A3320" };
const flipX = cells => cells.map(([x, y, c]) => [N - 1 - x, y, c]);

// ---------- FRONT: head-on bust, wings spread wide ----------
const F_HEAD = [
  "HH          HH",
  " HH        HH ",
  "  HH h  h HH  ",
  "  HHhDhhDhHH  ",
  "   DDDDDDDD   ",
  "  DdddDDdddD  ",
  "  DyyDDDDyyD  ",
  " FDDyyDDyyDDF ",
  "FFDDDDDDDDDDFF",
  "   DDDDDDDD   ",
  "   DDddddDD   ",
  "    DnDDnD    ",
  "    wDDDDw    ",
  "     dddd     ",
];
const F_BODY = [
  "      DDDDDDDD      ",
  "      DDDBBDDD      ",
  "     DDDDBBDDDD     ",
  "   DDDDDBBBBDDDDD   ",
  " DDDDDDBBBBBBDDDDDD ",
  "DDDDDDDbbbbbbDDDDDDD",
  "DDDDDDDBBBBBBDDDDDDD",
  "DDDDDDDbbbbbbDDDDDDD",
  "DDDDDDDBBBBBBDDDDDDD",
  "DDDDDDDbbbbbbDDDDDDD",
  "DDDDDDDBBBBBBDDDDDDD",
  "DDDDDDDbbbbbbDDDDDDD",
  "DDDDDDDBBBBBBDDDDDDD",
  "DDDDDDDbbbbbbDDDDDDD",
  "DDDDDDDBBBBBBDDDDDDD",
  "DDDDDDDbbbbbbDDDDDDD",
];
const fWingL = wing(N, [9, 17], [5, 3], [0, 1], [0, 12], [3, 21], [3, 5], [2, 15], [7, 20], "M", "W");
export const FRONT = {
  pal: { D: "#4A3A8C", d: "#2E2360", B: "#E4C36A", b: "#B08A3A", H: "#EDE3C8", h: "#FFE28A", y: "#8CFFEA", n: "#160F30",
    F: "#7A6AC8", W: "#8A7AD8", M: "#2A1E58", c: "#EDE3C8", ...RED },
  layers: [
    cellsLayer(N, [...fWingL, ...flipX(fWingL)], { ol: true, keep: "." }),
    merge(N, [[6, 14, F_BODY], [9, 1, F_HEAD]], { ol: true, keep: ".k" }),
    cellsLayer(N, guitarAt("strat", 9, 25, 28, 13), { ol: true }),
    // fret hand from his left shoulder (viewer's right) onto the neck; pick hand on the body
    [19, 19, [" dd", "DDd", "cDd"], { ol: true, keep: ".kDBbrRwo" }],
    [10, 22, ["dd ", "dDD", " Dc"], { ol: true, keep: ".kDBbrRwo" }],
  ],
};

// ---------- COIL: perched on the full moon, tail wrapped round it ----------
export const HEAD_L2 = [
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
const moon = (cx, cy, r, craters) => {
  const cells = [];
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + r * 0.6) cells.push([x, y, craters.some(([a, b, q]) => (x - a) ** 2 + (y - b) ** 2 <= q * q + 0.5) ? "l" : "L"]);
  return cells;
};
const tailRing = (cx, cy, R, a0, a1, w0, w1) => {
  const at = new Map();
  for (let k = 0; k <= 200; k++) {
    const t = k / 200, a = (a0 + (a1 - a0) * t) * Math.PI / 180, w = w0 + (w1 - w0) * t;
    const px = cx + R * Math.cos(a), py = cy + R * Math.sin(a);
    for (let y = Math.floor(py - w); y <= py + w; y++) for (let x = Math.floor(px - w); x <= px + w; x++)
      if ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= w * w) at.set(x + "," + y, Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R - 0.4 ? "B" : "D");
  }
  return [...at].map(([k, c]) => [...k.split(",").map(Number), c]);
};
const C_TORSO = [
  "  DDDDDD  ",
  " BDDDDDDD ",
  "BBDDDDDDDD",
  "bbDDDDDDDD",
  "BBDDDDDDDD",
  "bbDDDDDDDD",
  "BBDDDDDDDD",
  "bbDDDDDDDD",
  " BDDDDDDD ",
  "  DDDDDD  ",
];
export const COIL = {
  pal: { D: "#3A2F86", d: "#241C5A", B: "#C9A24A", b: "#9A7832", H: "#EDE3C8", h: "#E4C36A", y: "#6FF3FF", n: "#0E0C26",
    W: "#7A6AD0", M: "#3A2A78", c: "#EDE3C8", L: "#F3E3A8", l: "#D8C27E", ...RED },
  layers: [
    cellsLayer(N, moon(11, 21, 8, [[7, 18, 2], [14, 25, 1], [6, 24, 1]])),
    cellsLayer(N, wing(N, [24, 12], [25, 1], [31, 1], [31, 9], [30, 15], [29, 4], [30, 12], [26, 15], "M", "W"), { ol: true, keep: "." }),
    cellsLayer(N, tailRing(11, 21, 10, 25, 200, 2.1, 0.7), { ol: true, keep: "." }),
    cellsLayer(N, [[0, 16, "h"], [0, 15, "h"], [1, 15, "h"], [1, 14, "h"], [0, 14, "h"]], { ol: true, keep: "." }),
    merge(N, [[19, 13, C_TORSO], [19, 9, ["  DDDDD", " DDDDDD", "BDDDDD ", "BDDDD  "]], [11, 1, HEAD_L2]], { ol: true, keep: ".kL" }),
    cellsLayer(N, guitarAt("strat", 22, 23, 152, 13), { ol: true }),
    [11, 17, ["DD", "cD"], { ol: true }],
    [23, 19, [" dd", "DDd", "cD "], { ol: true, keep: ".kDBb" }],
  ],
};

// ---------- CLOSE: big profile head, guitar neck under the jaw ----------
const C_HEAD = [
  "                          H ",
  "                        HHH ",
  "                      HHHH  ",
  "                     HHH    ",
  "        h  h  h     HHH     ",
  "       hh hh hh    HHH   H  ",
  "      EEEEEEEEEEEEEHHEEDHH  ",
  "    EEdddddDDEDDDEDDDEDHH   ",
  "   EDDDyykyDDDDDDDDDDDDD    ",
  "  EDDDDyykyDDDDEDDDEDDDD    ",
  " EDDDDDDDDDDDDDDDDDDDDDD   ",
  "nDDDDDDDDDDDDDDEDDDEDDDDD   ",
  "nnDDDDDDDDDDDDDDDDDDDDDDDD  ",
  "DDDDDDDDDDDDDdDDDdDDDdDDDD  ",
  " kkkkkkkkkkkkkkkkDDDDDDDDD  ",
  " wdwdddwddddddddkDDDDDDDDFF ",
  "  dddddddddddddddDDDDDDDFFF ",
  "   ddddddddddddddDDDDDDDDFF ",
  "     ddddddddddDDDDDDDDD    ",
  "          dddddDDDDDDDD     ",
];
const C_NECK = [
  "BBDDDDDDDDD  ",
  "BBDDDDDDDDDh ",
  " bbDDDDDDDDhh",
  " BBDDDDDDDDD ",
  "  bbDDDDDDDD ",
  "  BBDDDDDDDDh",
  "   bbDDDDDDDhh",
  "   BBDDDDDDDD ",
  "    bbDDDDDDD ",
  "    BBDDDDDDDh",
];
const crescent = [[0, 0, ["  ggg", " gg  ", "gg   ", "gg   ", "gg   ", " gg  ", "  ggg"]]];
export const CLOSE = {
  pal: { D: "#2C3A86", d: "#1B2456", E: "#4357B0", B: "#D8B860", b: "#A8843A", H: "#EDE3C8", h: "#E4C36A", y: "#FFD24A", n: "#0E1330",
    F: "#5A6BC0", W: "#5A6BC0", M: "#2A2160", c: "#EDE3C8", g: "#E4C36A", ...RED },
  layers: [
    ...crescent,
    cellsLayer(N, wing(N, [25, 20], [29, 6], [31, 4], [31, 14], [31, 22], [31, 9], [31, 18], [28, 22], "M", "W"), { ol: true, keep: "." }),
    merge(N, [[13, 22, C_NECK], [0, 3, C_HEAD]], { ol: true, keep: ".k" }),
    cellsLayer(N, guitarAt("strat", 27, 25, 188, 18), { ol: true }),
    [9, 26, ["c c", "DDD", "DDD", " dd", " dd", " dd"], { ol: true, keep: ".kroRw" }],
  ],
};

export const RAMPANT = stub;

// ---------- D9 muzzle variants: F_HEAD rows 0-8 kept, rows 9+ replaced ----------
// k mouth line / nostril slits, w teeth, O open mouth, T tongue, d lower jaw
export const MUZZLES = {
  a: [ // longer, wider snout; closed grin, corners up; two upper fangs down over the lower lip
    "   DDDDDDDD   ",
    "  DkkDDDDkkD  ",
    "  DDDDDDDDDD  ",
    "  kDDDDDDDDk  ",
    "   kkkkkkkk   ",
    "   dwddddwd   ",
    "    dddddd    ",
  ],
  b: [ // open snarl: rows of sharp teeth round a dark mouth
    "   DDDDDDDD   ",
    "  DkkDDDDkkD  ",
    "  DDDDDDDDDD  ",
    "  wwOwwwwOww  ",
    "  OOOOOOOOOO  ",
    "  wOwOOOOwOw  ",
    "   dddddddd   ",
  ],
  c: [ // smirk: right side of the mouth raised, one fang hanging from it
    "   DDDDDDDD   ",
    "  DkkDDDDkkD  ",
    "  DDDDDDDDDD  ",
    "  DDDDDDDkkk  ",
    "  kkkkkkkdwd  ",
    "   ddddddwdd  ",
    "    ddddddd   ",
  ],
  d: [ // heavy jaw wider than the snout, flared slits, tusks from the lower jaw pointing up
    "   DDDDDDDD   ",
    "  DkkDDDDkkD  ",
    "  DwDDDDDDwD  ",
    " kkwkkkkkkwkk ",
    " ddwddddddwdd ",
    " dddddddddddd ",
    "  dddddddddd  ",
  ],
  e: [ // roaring mid-riff: jaw dropped wide open, fangs top and bottom, tongue
    "   DDDDDDDD   ",
    "  DkkDDDDkkD  ",
    "  DwOOOOOOwD  ",
    "  dOOOOOOOOd  ",
    "  dOOTTTTOOd  ",
    "   dwddddwd   ",
    "    dddddd    ",
  ],
};
// round 2 (D9f-D9j): narrow tapered snouts on D9e's open roar; G = fang shade
export const SNOUTS = {
  f: [ // wedge tapering 8 -> 2, slit nostrils near the tip; fangs sit inside the dark mouth
    "  qDDDDDDDDq  ",
    "  qqDDDDDDqq  ",
    "  qqDnDDnDqq  ",
    "  qwwDDDDwwq  ",
    "  qOwODDOwOq  ",
    "  qOGOOOOGOq  ",
    "  qOOOTTOOOq  ",
    "   qGOTTOGq   ",
    "   qwwddwwq   ",
    "    qddddq    ",
  ],
  g: [ // same wedge, jaw dropped further
    "  qDDDDDDDDq  ",
    "  qqDDDDDDqq  ",
    "  qqDnDDnDqq  ",
    "  qwwDDDDwwq  ",
    "  qOwODDOwOq  ",
    "  qOGOOOOGOq  ",
    "  qOOOOOOOOq  ",
    "  qOOOTTOOOq  ",
    "   qGOTTOGq   ",
    "   qwwTTwwq   ",
    "    qddddq    ",
  ],
  h: [ // narrower still: a beak-like ridge
    "  qqDDDDDDqq  ",
    "  qqqDDDDqqq  ",
    "  qqqnDDnqqq  ",
    "  qwwqDDqwwq  ",
    "  qOwOODOwOq  ",
    "  qOGOOOOGOq  ",
    "  qOOOTTOOOq  ",
    "   qGOTTOGq   ",
    "   qwwddwwq   ",
    "    qddddq    ",
  ],
  i: [ // head turned a touch: wedge drifts right, near cheek wider
    "  qqDDDDDDDq  ",
    "  qqqDDDDDDq  ",
    "  qqqDnDDnDq  ",
    "  qqwwDDDDwq  ",
    "  qqOwODDOwq  ",
    "  qqOGOOOOGq  ",
    "   qOOOTTOOq  ",
    "    qGOTTOGq  ",
    "    qwwddwwq  ",
    "     qddddq   ",
  ],
  j: [ // f with cheek scales stepping in and small teeth along the upper jaw
    "  FDDDDDDDDF  ",
    "  qFDDDDDDFq  ",
    "  qqDnDDnDqq  ",
    "  qwwDDDDwwq  ",
    "  qOwGDDGwOq  ",
    "  qOGOOOOGOq  ",
    "  qOOOTTOOOq  ",
    "   qGOTTOGq   ",
    "   qwwddwwq   ",
    "    qddddq    ",
  ],
};
// fill beside a narrow snout with dark throat (q), a k line hugging the snout, so the
// moon doesn't show through under the cheeks and the wedge reads against shadow
export const withThroat = rows => rows.map((r, i) => {
  const a = [...r.padEnd(14)], cells = a.map((c, x) => c !== " " ? x : -1).filter(x => x >= 0);
  if (!cells.length) return r;
  const lo = Math.min(...cells), hi = Math.max(...cells), t0 = 2 + Math.floor(i / 3), t1 = 11 - Math.floor(i / 3);
  if (lo - 1 >= t0) a[lo - 1] = "k"; if (hi + 1 <= t1) a[hi + 1] = "k";
  for (let x = t0; x <= t1; x++) if (a[x] === " ") a[x] = "q";
  return a.join("");
});
export const frontMuzzle = rows => {
  const head = [...F_HEAD.slice(0, 9), ...rows];
  return [FRONT.layers[0], merge(N, [[6, 14, F_BODY], [9, 1, head]], { ol: true, keep: ".k" }), ...FRONT.layers.slice(2)];
};

// ---------- round 3 (D9k-D9m): sharp lower fangs, shaped torso, two real arms ----------
export const SNOUT_J2 = [ // fangs: upper 2-2-1 px pointing down, lower 1-2-2 px pointing up, grey on the shaded side
  "  FDDDDDDDDF  ",
  "  qFDDDDDDFq  ",
  "  qqDnDDnDqq  ",
  "  qwwDDDDwwq  ",
  "  qwGODDOGwq  ",
  "  qwOOOOOOwq  ",
  "  qOOwOOwOOq  ",
  "  qOGwOOwGOq  ",
  "   qwwTTwwq   ",
  "    qddddq    ",
];
// torso with a chest, a waist and hips instead of a 20-px block; far flank shaded
const F_BODY2 = [
  "      DDDDDDDD      ",
  "      DDDBBDDD      ",
  "     DDDDBBDDDD     ",
  "   DDDDDBBBBDDDDD   ",
  " DDDDDDBBBBBBDDDDDd ",
  "DDDDDDDbbbbbbDDDDDdd",
  "DDDDDDDBBBBBBDDDDDd ",
  " DDDDDDbbbbbbDDDDd  ",
  "  DDDDDBBBBBBDDDd   ",
  "   DDDDbbbbbbDDd    ",
  "   DDDDBBBBBBDDd    ",
  "  DDDDDbbbbbbDDDd   ",
  "  DDDDDBBBBBBDDDDd  ",
  " DDDDDDbbbbbbDDDDDd ",
  " DDDDDDBBBBBBDDDDDd ",
  " dDDDDDbbbbbbDDDDDd ",
];
// his left arm (viewer's right): shoulder, upper arm down to the elbow, forearm up to the neck
const KEEP = ".krRwoesS";
const rowsAt = spec => { const c = []; for (const [y, x0, str] of spec) [...str].forEach((ch, i) => { if (ch !== " ") c.push([x0 + i, y, ch]); }); return c; };
const UPPER_R = rowsAt([[15, 22, "dDDd"], [16, 22, "dDEDd"], [17, 23, "dEDd"], [18, 23, "dEDd"], [19, 23, "dEDd"], [20, 23, "dEDd"],
  [21, 23, "dEDd"], [22, 23, "dDDd"], [23, 22, "dDDDd"], [24, 22, "dddd"]]);
const FORE_R = rowsAt([[19, 18, "c c"], [20, 18, "DDD"], [21, 19, "DEEd"], [22, 20, "dDEd"], [23, 21, "dDE"]]);
export const PICK_ARMS = {
  k: rowsAt([[15, 7, "dDDd"], [16, 6, "dDEDd"], [17, 5, "dEDd"], [18, 4, "dEDd"], [19, 3, "dEDd"], [20, 3, "dDDd"],
    [21, 3, "dDDDd"], [22, 4, "dDDDDd"], [23, 6, "dDDDc"], [24, 8, "c c"]]),
  l: rowsAt([[15, 7, "dDDd"], [16, 5, "dDEDd"], [17, 3, "dEDd"], [17, 10, "DDD"], [18, 2, "dDDDDDDDDDc"], [19, 2, "dddd"], [19, 11, "c c"]]),
  m: rowsAt([[15, 7, "dDDd"], [16, 5, "dDEDd"], [17, 4, "dEDd"], [18, 3, "dEDd"], [19, 3, "dDDDd"], [20, 4, "dDDDd"],
    [21, 5, "dDDDd"], [22, 6, "dDDDd"], [23, 7, "dDDDd"], [24, 8, "dDDDc"], [25, 9, "cDc"]]),
};
export const frontArms = (snout, arm) => [
  FRONT.layers[0],
  merge(N, [[6, 14, F_BODY2], [9, 1, [...F_HEAD.slice(0, 9), ...snout]]], { ol: true, keep: ".k" }),
  cellsLayer(N, UPPER_R, { ol: true, keep: ".k" }),
  cellsLayer(N, PICK_ARMS[arm].filter(c => c[1] <= PICK_SPLIT[arm]), { ol: true, keep: ".k" }),
  FRONT.layers[2],
  cellsLayer(N, FORE_R, { ol: true, keep: KEEP }),
  cellsLayer(N, PICK_ARMS[arm].filter(c => c[1] > PICK_SPLIT[arm]), { ol: true, keep: KEEP }),
];
const PICK_SPLIT = { k: 21, l: 16, m: 19 };

// ---------- round 4 (D9n-D9p): D9m's body and arms, D9j-sized mouth, tiny teeth ----------
const TOP3 = ["  FDDDDDDDDF  ", "  qFDDDDDDFq  ", "  qqDnDDnDqq  "];
export const TINY = {
  n: [...TOP3, // two 1x2 upper fangs, two 1-px lower teeth
    "  qOwDDDDwOq  ",
    "  qOwODDOwOq  ",
    "  qOOOOOOOOq  ",
    "  qOOOTTOOOq  ",
    "   qOwTTwOq   ",
    "   qddddddq   ",
    "    qddddq    "],
  o: [...TOP3, // upper fangs only
    "  qOwDDDDwOq  ",
    "  qOwODDOwOq  ",
    "  qOOOOOOOOq  ",
    "  qOOOTTOOOq  ",
    "   qOOTTOOq   ",
    "   qddddddq   ",
    "    qddddq    "],
  p: [...TOP3, // D9j's mouth exactly, lower teeth cut to 1-px points
    "  qwwDDDDwwq  ",
    "  qOwGDDGwOq  ",
    "  qOGOOOOGOq  ",
    "  qOOOTTOOOq  ",
    "   qOwTTwOq   ",
    "   qdGddGdq   ",
    "    qddddq    "],
};
