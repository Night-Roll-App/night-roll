// Dragon-king guitarist icon candidates D1-D8 for the Night Roll family.
// node icons.mjs  -> dragons.json, dragons.png (contact sheet), D*-1024.png, and prints grids.
import { writeFileSync } from "node:fs";
import { build, sheet, ios, cellsLayer, merge, center, grow, poly, spritePng } from "./kit.mjs";
import { wing, HEAD_L } from "./parts.mjs";
import { FRONT, COIL, CLOSE, RAMPANT, MUZZLES, SNOUTS, frontMuzzle, withThroat, SNOUT_J2, frontArms, TINY } from "./poses.mjs";

const N = 32;
const R = (y, x0, x1, c) => [...Array(x1 - x0 + 1)].map((_, i) => [x0 + i, y, c]);

// ---------- profile pose: dragon king facing left, wings raised, guitar neck up-left ----------
const NECK = ["    DDDDD", "     DDDDD", "      BDDDD", "       BDDDD", "        BDDDD"];
const BODY = [
  "   BDDDDDDD", "  BBDDDDDDDD", "  bbDDDDDDDD", " BBBDDDDDDDD", " bbbDDDDDDDD",
  " BBBDDDDDDDD", " bbbDDDDDDDD", "  BBDDDDDDD", "  bbDDDDDDD", "   BDDDDDD",
];
const LEGS = [
  "   DDDDDDD  ", "  DDDDDDDDD ", "  DDDddDDDD ", "   DDDDdDDD ",
  "    DDD DDD ", "    DDD  DD ", "   cDDD cDDD", "   ccc  ccc ",
];
const TAIL = ["           h ", "          hhh", "     DD   DD ", "   DDDDD DD  ", " DDDDDDDDD   ", "DDDDDDDD     "];
const CRESCENT = ["  ggg", " gg  ", "gg   ", "gg   ", "gg   ", " gg  ", "  ggg"];

const NECK_CELLS = [[7, 13], [8, 14], [9, 15], [10, 16], [11, 17], [12, 18], [13, 19]].flatMap(([x, y]) => [[x, y, "o"], [x + 1, y, "o"]]);
const STRAT = [
  [5, 12, "R"], [6, 12, "R"], [6, 13, "R"], ...NECK_CELLS,
  [15, 17, "r"], [15, 18, "r"], [16, 18, "r"], [10, 19, "r"], [11, 19, "r"], ...R(19, 15, 17, "r"),
  ...R(20, 10, 13, "r"), [14, 20, "o"], ...R(20, 15, 18, "r"),
  ...R(21, 9, 19, "r"), ...R(22, 9, 19, "r"), ...R(23, 9, 19, "r"), ...R(24, 10, 19, "r"), ...R(25, 10, 18, "r"), ...R(26, 11, 17, "R"),
  [12, 23, "w"], [13, 22, "w"], [14, 21, "w"], [15, 20, "w"], [13, 23, "w"], [14, 22, "w"], [15, 21, "w"],
  [14, 25, "R"], [15, 24, "R"], [16, 23, "R"], [17, 22, "R"], [19, 23, "R"], [19, 24, "R"], [18, 25, "R"],
];
// sunburst: the same body, dark rim -> amber -> gold core
const SUN = STRAT.map(([x, y, c]) => {
  if (c === "o") return [x, y, c];
  if (y < 14) return [x, y, "e"];
  if (c === "w") return [x, y, "w"];
  const d = Math.hypot(x - 14.2, (y - 22.2) * 1.1);
  return [x, y, d > 4.3 ? "e" : d > 2.4 ? "a" : "Y"];
});
// flying V: vertex at the neck joint, two arms flaring down and right, silver binding on the outer edges
const VEE = (() => {
  // arms as filled cells, then every cell on the body's edge becomes silver binding
  const body = new Map();
  for (let y = 16; y < 32; y++) for (let x = 10; x < 28; x++) {
    const dx = x - 14, dy = y - 20, u = (dx + dy) / Math.SQRT2, v = (dx - dy) / Math.SQRT2;
    if (u >= -0.8 && u <= 9.2 && Math.abs(v) <= u * 0.5 + 2.1 && Math.abs(v) >= (u - 3.0) * 0.5) body.set(x + "," + y, 1);
  }
  const cells = [[5, 12, "S"], [6, 12, "S"], [6, 13, "S"], ...NECK_CELLS];
  const neck = new Set(NECK_CELLS.map(([x, y]) => x + "," + y));
  for (const k of body.keys()) { if (neck.has(k)) continue; const [x, y] = k.split(",").map(Number);
    const edge = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([a, b]) => !body.has(x + a + "," + (y + b)) && !neck.has(x + a + "," + (y + b)));
    cells.push([x, y, edge ? "s" : "v"]); }
  cells.push([16, 22, "w"], [17, 21, "w"]);
  return cells;
})();
const ARMS = [
  [12, 13, "d"], [12, 14, "d"], [10, 13, "D"], [11, 13, "D"], [10, 14, "D"], [11, 14, "D"], [9, 14, "c"], [10, 15, "c"],
  [21, 17, "d"], [20, 18, "d"], [21, 18, "d"], [19, 19, "d"], [20, 19, "d"], [19, 20, "d"], [18, 21, "D"], [19, 21, "D"], [17, 22, "c"], [18, 22, "D"],
];
const disc = (cx, cy, r, ch, craters = []) => {
  const cells = [];
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + r * 0.6) cells.push([x, y, craters.some(([a, b, q]) => (x - a) ** 2 + (y - b) ** 2 <= q * q) ? "l" : ch]);
  return cells;
};
const profile = ({ gtr, back = [[0, 0, CRESCENT]] }) => [
  ...back,
  cellsLayer(N, wing(N, [16, 12], [17, 1], [25, 0], [27, 4], [26, 11], [22, 2], [24, 7], [21, 11], "m", "V"), { ol: true, keep: "." }),
  cellsLayer(N, wing(N, [19, 13], [22, 2], [31, 1], [31, 10], [28, 17], [28, 5], [27, 12], [22, 15], "M", "W"), { ol: true, keep: "." }),
  merge(N, [[20, 22, TAIL], [13, 21, LEGS], [11, 12, BODY], [7, 8, NECK], [0, 1, HEAD_L]], { ol: true, keep: ".k" }),
  cellsLayer(N, gtr, { ol: true }),
  cellsLayer(N, ARMS, { ol: true, keep: ".kDBbrRwoeaYvsS" }),
];

// ---------- palettes ----------
const GTR = {
  red: { r: "#E0243A", R: "#8E1426", w: "#E8ECF8", o: "#9A6338" },
  sun: { e: "#6B2A12", a: "#D9741E", Y: "#F6C752", w: "#F3E7C4", o: "#9A6338" },
  vee: { v: "#23202E", s: "#D5DCEE", S: "#D5DCEE", o: "#5A3320" },
};
const MIDNIGHT = { D: "#2C3A86", d: "#1B2456", B: "#D8B860", b: "#A8843A", H: "#EDE3C8", h: "#E4C36A", y: "#6FF3FF", n: "#0E1330",
  W: "#5A6BC0", M: "#2A2160", m: "#17123A", V: "#2E3570", c: "#EDE3C8", g: "#E4C36A", w: "#E8ECF8" };
const OBSIDIAN = { D: "#463F5E", d: "#2C273E", B: "#E4C36A", b: "#B08A3A", H: "#E4C36A", h: "#FFE28A", y: "#FF5A3C", n: "#121020",
  W: "#C9A24A", M: "#2A1F38", m: "#191324", V: "#3A3350", c: "#F3E7C4", g: "#E4C36A", w: "#F3E7C4" };
const CRIMSON = { D: "#B0262F", d: "#6E1520", B: "#F0C878", b: "#C0954A", H: "#2E2838", h: "#E4C36A", y: "#FFE36A", n: "#3A0A12",
  W: "#E0575A", M: "#4A1222", m: "#2E0A16", V: "#7A1A28", c: "#F3E7C4", g: "#E4C36A", w: "#F3E7C4" };
const SHADOW = { D: "#1C1F36", d: "#141629", B: "#2A2E4E", b: "#22264A", H: "#2A2E4E", h: "#E4C36A", y: "#FF4040", n: "#0E1022",
  W: "#353B66", M: "#20213E", m: "#181A33", V: "#262A48", c: "#3A4068", L: "#EDE6CC", l: "#D3CAA8", w: "#E8ECF8" };

// layer -> cells, mirrored left-right (keeps the layer's outline options)
const toCells = ([x0, y0, lines]) => lines.flatMap((r, y) => [...r].map((ch, x) => [x0 + x, y0 + y, ch]).filter(c => c[2] !== " "));
const flip = layers => layers.map(L => cellsLayer(N, toCells(L).map(([x, y, c]) => [N - 1 - x, y, c]), L[3]));
// crescent: disc minus a shifted disc; stars as single cells
const crescent = (cx, cy, r, ox, oy) => disc(cx, cy, r, "g").filter(([x, y]) => (x - cx - ox) ** 2 + (y - cy - oy) ** 2 > (r - 0.4) ** 2 + r * 0.6);
const STARS = pts => cellsLayer(N, pts.map(([x, y]) => [x, y, "t"]));
const VIOLET = { D: "#4A3A8C", d: "#2E2360", B: "#E4C36A", b: "#B08A3A", H: "#EDE3C8", h: "#FFE28A", y: "#8CFFEA", n: "#160F30",
  W: "#8A7AD8", M: "#2A1E58", m: "#1B1340", V: "#3A2E70", c: "#EDE3C8", g: "#E4C36A", w: "#E8ECF8" };

const out = [];
const add = (id, line, pal, layers, n = N) => {
  const s = center(grow(build(n, pal, layers)));
  out.push({ id, name: "Dragon " + id, line, ...s });
};

add("D1", "Midnight-blue dragon king in profile, wings raised, ivory horns and a gold crown of spikes, shredding a red superstrat; gold crescent moon",
  { ...MIDNIGHT, ...GTR.red }, profile({ gtr: STRAT }));
add("D2", "Obsidian-and-gold dragon king, same pose: gold horns, gold belly, gold-boned wings, ember eyes, sunburst guitar",
  { ...OBSIDIAN, ...GTR.sun }, profile({ gtr: SUN }));
add("D3", "Crimson dragon king with black horns and gold eyes, wings raised, playing a dark flying-V with silver binding",
  { ...CRIMSON, ...GTR.vee }, profile({ gtr: VEE }));
add("D4", "Head-on dragon king in violet: crown of horns, glowing mint eyes, wings spread wide behind him, red superstrat across his chest",
  FRONT.pal, FRONT.layers);
add("D5", "Head-on obsidian-and-gold king with a full moon rising behind his horns like a halo, ember eyes, red superstrat",
  { ...FRONT.pal, ...OBSIDIAN, F: "#8A7A50", W: "#C9A24A", M: "#2A1F38", L: "#DCE4F7", l: "#B4C0DE", ...GTR.red },
  [FRONT.layers[0], cellsLayer(N, disc(15, 8, 9, "L", [[8, 5, 1], [22, 11, 1], [21, 3, 1], [8, 12, 1]]), { ol: true, keep: "." }), ...FRONT.layers.slice(1)]);
add("D6", "Close-up: huge horned head in profile with a burning gold eye, claw gripping the red superstrat's neck under his jaw",
  CLOSE.pal, CLOSE.layers);
add("D7", "Moonlit: the midnight king in profile before a giant gold crescent and stars, playing a dark flying-V",
  { ...MIDNIGHT, ...GTR.vee, t: "#C7D0E8" }, profile({ gtr: VEE, back: [cellsLayer(N, crescent(7, 22, 8, 3, -2)), STARS([[2, 2], [6, 6], [1, 9], [13, 29], [3, 30]])] }));
add("D8", "The king faces right: violet scales, gold belly, wings raised, red superstrat neck up-right",
  { ...VIOLET, ...GTR.red }, flip(profile({ gtr: STRAT, back: [] })));

add("D9", "Josh's pick: D4 exactly (violet, mint eyes, crown of horns, wings spread, red superstrat) with D5's full moon behind his horns as a halo",
  { ...FRONT.pal, L: "#DCE4F7", l: "#B4C0DE" },
  [FRONT.layers[0], cellsLayer(N, disc(15, 8, 9, "L", [[8, 5, 1], [22, 11, 1], [21, 3, 1], [8, 12, 1]]), { ol: true, keep: "." }), ...FRONT.layers.slice(1)]);
const HALO = cellsLayer(N, disc(15, 8, 9, "L", [[8, 5, 1], [22, 11, 1], [21, 3, 1], [8, 12, 1]]), { ol: true, keep: "." });
const D9PAL = { ...FRONT.pal, L: "#DCE4F7", l: "#B4C0DE", O: "#2A0E24", T: "#C2456A", G: "#AEB8D4", w: "#F3F6FF", q: "#2A2160", E: "#6352B0" };
const MZ = { a: "longer, wider snout with a confident closed grin; two upper fangs down over the lower lip",
  b: "open snarl: a row of sharp teeth top and bottom round a dark mouth",
  c: "smirk: one corner raised, a single fang on that side",
  d: "heavy jaw with flared nostril slits and tusks from the lower jaw pointing up",
  e: "roaring mid-riff: jaw dropped open, fangs top and bottom, tongue showing" };
const muzzles = [];
for (const [k, line] of Object.entries(MZ)) {
  const L = frontMuzzle(MUZZLES[k]);
  add("D9" + k, "D9 with a new muzzle — " + line, D9PAL, [L[0], HALO, ...L.slice(1)]);
  muzzles.push(out.pop());
}
const SN = { f: "narrow wedge snout, open roar, two long upper fangs and two short lower",
  g: "the same wedge with the jaw dropped further, more aggressive",
  h: "narrower still, a near-beak snout with the jaw opening under it",
  i: "head turned slightly, the snout drifting to one side so it reads long",
  j: "wedge with cheek scales stepping inward, small teeth between the fangs" };
const snouts = [];
for (const [k, line] of Object.entries(SN)) {
  const L = frontMuzzle(SNOUTS[k]);
  add("D9" + k, "D9e's roar with a new snout — " + line, D9PAL, [L[0], HALO, ...L.slice(1)]);
  snouts.push(out.pop());
}
const AR = { k: "strumming over the pickups", l: "pick hand raised mid-strum above the strings", m: "forearm draped across the guitar body, claws at the bridge" };
const arms = [];
for (const [k, line] of Object.entries(AR)) {
  const L = frontArms(SNOUT_J2, k);
  add("D9" + k, "D9j with sharp lower fangs, a shaped torso and two arms: fretting hand on the neck, " + line, D9PAL, [L[0], HALO, ...L.slice(1)]);
  arms.push(out.pop());
}
const TT = { n: "two 1x2 upper fangs and two 1-px lower teeth", o: "two 1x2 upper fangs only", p: "D9j's mouth exactly, lower teeth cut to 1-px points" };
const tiny = [];
for (const [k, line] of Object.entries(TT)) {
  const L = frontArms(TINY[k], "m");
  add("D9" + k, "D9m's body and arms with a D9j-sized mouth and tiny teeth: " + line, D9PAL, [L[0], HALO, ...L.slice(1)]);
  tiny.push(out.pop());
}
// round 5: moon placement on D9n
const MOONS = {
  q: ["full moon top-right, in front of the wing tip, clear of the horns", cellsLayer(N, disc(26, 4, 4, "L", [[25, 3, 0], [28, 6, 0]]), { ol: true, keep: "." })],
  r: ["full moon top-left, in front of the wing tip, clear of the horns", cellsLayer(N, disc(5, 4, 4, "L", [[4, 3, 0], [7, 6, 0]]), { ol: true, keep: "." })],
  t: ["gold crescent top-right beside the horn", cellsLayer(N, crescent(26, 4, 4, 2, -1).map(([x, y]) => [x, y, "g"]), { ol: true, keep: "." })],
  s: ["no moon: plain night background", null],
};
const moons = [];
for (const [k, [line, M]] of Object.entries(MOONS)) {
  const L = frontArms(TINY.n, "m");
  add("D9" + k, "D9n, " + line, { ...D9PAL, g: "#E4C36A" }, M ? [L[0], M, ...L.slice(1)] : L);
  moons.push(out.pop());
}
out.unshift(out.pop()); // D9 leads the sheet

const d9 = out[0];
sheet([d9, ...muzzles], "d9-muzzles.png", 6, 256);
for (const s of muzzles) ios(s, s.id + "-1024.png");
writeFileSync("d9-muzzles.json", JSON.stringify([d9, ...muzzles], null, 1) + "\n");
{ const e = muzzles.find(m => m.id === "D9e");
  sheet([e, ...snouts], "d9-snouts.png", 6, 256);
  for (const s of snouts) ios(s, s.id + "-1024.png");
  writeFileSync("d9-snouts.json", JSON.stringify([e, ...snouts], null, 1) + "\n"); }
{ const j = snouts.find(m => m.id === "D9j");
  sheet([j, ...arms], "d9-arms.png", 4, 256);
  for (const s of arms) ios(s, s.id + "-1024.png");
  writeFileSync("d9-arms.json", JSON.stringify([j, ...arms], null, 1) + "\n"); }
{ const j = snouts.find(m => m.id === "D9j"), m = arms.find(a => a.id === "D9m");
  sheet([j, m, ...tiny], "d9-teeth.png", 5, 256);
  for (const s of tiny) ios(s, s.id + "-1024.png");
  writeFileSync("d9-teeth.json", JSON.stringify([j, m, ...tiny], null, 1) + "\n"); }
{ const n = tiny.find(t => t.id === "D9n");
  sheet([n, ...moons], "d9-moons.png", 5, 256);
  for (const s of moons) ios(s, s.id + "-1024.png");
  for (const s of [n, ...moons]) spritePng(s, s.id + "-sprite-6x.png", 6);
  writeFileSync("d9-moons.json", JSON.stringify([n, ...moons], null, 1) + "\n"); }
writeFileSync("dragons.json", JSON.stringify(out, null, 1) + "\n");
sheet(out, "dragons.png", 4, 256);
for (const s of out) ios(s, s.id + "-1024.png");
if (process.argv[2]) { const s = out.find(s => s.id === process.argv[2]); sheet([s], "preview.png", 1, 640); console.log(s.px.map((r, i) => String(i).padStart(2) + " " + r).join("\n")); }
