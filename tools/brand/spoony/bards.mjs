// Spoony the bard: 8 sprite designs (B1-B8) in the sprites.json style.
// Sprites are painted as layers (space = transparent) then auto-outlined in k.
import { writeFileSync } from "node:fs";
import { sheet } from "./png.mjs";

const DIR = new URL("./", import.meta.url);
export const blank = () => [...Array(24)].map(() => [...".".repeat(24)]);
export const paint = (g, x0, y0, lines) => lines.forEach((r, y) => [...r].forEach((ch, x) => {
  const X = x0 + x, Y = y0 + y;
  if (ch !== " " && X >= 0 && Y >= 0 && X < 24 && Y < 24) g[Y][X] = ch === "_" ? "." : ch;
}));
// k around every coloured cell, into empty cells only (4-neighbour, like the originals)
export const outline = g => {
  const add = [];
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (g[y][x] !== "." && g[y][x] !== "k")
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < 24 && Y < 24 && g[Y][X] === ".") add.push([X, Y]); }
  add.forEach(([x, y]) => g[y][x] = "k");
  return g;
};
export const rows = g => g.map(r => r.join(""));

// shared head + body; hats, instruments and poses are layered over it
export const HEAD = [ // x=7 y=8
  "dsssssssd",
  "dsksssksd",
  "dpssssspd",
  "dsssksssd",
  " dsssssd ",
];
export const WINK = [ // x=7 y=8
  "dsssssssd",
  "dskssskkd",
  "dpssssspd",
  "dssskkssd",
  " dsssssd ",
];
export const SING = [
  "dsssssssd",
  "dsksssksd",
  "dpssssspd",
  "dsssskssd",
  " dssksssd",
];
export const BODY = [ // x=6 y=13
  " nnnnsnnnn ",
  "nnnnnnnnnnn",
  "nnnnnnnnnnn",
  "nnnnnnnnnnn",
  "mmmmmgmmmmm",
  "nnnnnnnnnnn",
  "nnnnnnnnnnn",
  " kkkkkkkkk ",
  "  ee   ee  ",
];

const BASE = { k: "#080B16", s: "#EFC9A0", p: "#E89A8A", g: "#E4C36A", w: "#F3E7C4", e: "#5A3320" };
const out = [];
export const SPECS = {};
export function build(pal, layers) {
  const g = blank();
  for (const [x, y, l] of layers) paint(g, x, y, l);
  const s = { pal: { ...BASE, ...pal }, px: rows(outline(g)) };
  const miss = [...new Set(s.px.join("").replace(/\./g, ""))].filter(c => !s.pal[c]);
  if (miss.length) throw new Error("missing palette " + miss);
  for (const k of Object.keys(s.pal)) if (!s.px.join("").includes(k)) delete s.pal[k];
  return s;
}
function bard(id, line, pal, layers) {
  SPECS[id] = { pal, layers };
  const g = blank();
  for (const [x, y, l] of layers) paint(g, x, y, l);
  const s = { id, name: "Spoony " + id, line, pal: { ...BASE, ...pal }, px: rows(outline(g)) };
  const miss = [...new Set(s.px.join("").replace(/\./g, ""))].filter(c => !s.pal[c]);
  if (miss.length) throw new Error(id + " missing palette " + miss);
  for (const k of Object.keys(s.pal)) if (!s.px.join("").includes(k)) delete s.pal[k];
  out.push(s);
}

const STRIPES = [
  " nnnnsnnnn ",
  "mmmmmmmmmmm",
  "nnnnnnnnnnn",
  "mmmmmmmmmmm",
  "nnnnnnnnnnn",
  "mmmmmmmmmmm",
  "nnnnnnnnnnn",
  " kkkkkkkkk ",
  "  ee   ee  ",
];

// B1 crimson feathered cap, teal tunic, strumming a round-backed lute (neck up-right)
bard("B1", "crimson cap with a long gold plume, strumming a round lute, neck up to the right", {
  d: "#7A4A2E", n: "#2B6F8F", m: "#1D4C63", r: "#D23A3A", h: "#8E1426", a: "#C98A4B", e: "#6B3A1E",
}, [
  [6, 13, BODY], [7, 8, HEAD],
  [0, 1, [
    "w                ",
    "gg               ",
    " gg    rrrr      ",
    "  gg rrrrrrrr    ",
    "   ggrrrrrrrrr   ",
    "    grrrrrrrrrr  ",
    "     hhhhhhhhhhh ",
  ]],
  [1, 8, [
    "                     g g",
    "                    eee ",
    "                  aaee  ",
    "                aaa     ",
    "              aaa       ",
    "            aaa         ",
    "   aaaa   aaa           ",
    "  aaaaaa aa             ",
    " aaaaaaaaa              ",
    " aaakkaass              ",
    " aaakkaass              ",
    " aaaaaaaa               ",
    "  aaaaaa                ",
    "   aaaa                 ",
  ]],
  [15, 12, ["ss", "ss"]],
]);

// B2 floppy plum beret, breton stripes, winking, mandolin neck up-left
bard("B2", "floppy plum beret with a gold stalk, striped shirt, winking over a sunburst mandolin", {
  d: "#B5562B", n: "#E8ECF8", m: "#2E4A8A", v: "#7B3FA6", u: "#4E2775", o: "#B8452A", a: "#E39A4A", e: "#5A3320",
}, [
  [6, 13, STRIPES], [7, 8, WINK],
  [5, 2, [
    "     g       ",
    "   vvvvvv    ",
    " vvvvvvvvvvv ",
    "vvvvvvvvvvvvvv",
    " uuuuuuuuuuvvv",
    "           vv",
  ]],
  [0, 9, [
    " g g        ",
    " eeee       ",
    "    eee     ",
    "      ee    ",
    "       eee  ",
    "         eee",
    "           e",
  ]],
  [12, 14, [
    "  ooo    ",
    " ooaaoo  ",
    "ooaaaaoo ",
    "oaaakaaao",
    "oaaassaao",
    " oaaaaao ",
    "  ooooo  ",
  ]],
  [7, 12, ["s", "s"]],
]);

// B3 wine hood with a capelet, eyes shut, playing a pan flute
bard("B3", "deep wine hood and capelet, eyes closed, blowing a gold pan flute", {
  d: "#3A2A22", n: "#4A5684", m: "#333D63", v: "#8A2B4F", u: "#5E1C36", a: "#E4C36A", c: "#A8813A", e: "#7A4A2E",
}, [
  [6, 13, BODY],
  [7, 8, ["dsssssssd", "dskkskksd", "dpssssspd", "dsssssssd", " dsssssd "]],
  [5, 2, [
    "    vvvv     ",
    "  vvvvvvvv   ",
    " vvvvvvvvvvv ",
    "vvvvvvvvvvvvv",
    "vvvvvvvvvvvvv",
    "vvuuuuuuuuuvv",
    "vv         vv",
    "vv         vv",
    "vv         vv",
    "vv         vv",
    "vvv       vvv",
    "uvvvv   vvvvu",
    " uuvvvvvvvuu ",
  ]],
  [8, 11, [
    "acacaca",
    "eeeeeee",
    "acacaca",
    "acacac ",
    "acac   ",
    "ac     ",
  ]],
  [7, 12, ["s", "s"]], [15, 12, ["s", "s"]],
]);

// B4 wide cavalier hat with a white plume, winking, plucking a tall harp
bard("B4", "wide cavalier hat with a curling white plume, winking, plucking a tall harp", {
  d: "#4A2E22", n: "#8E2A3A", m: "#5E1C28", h: "#1F2D57", u: "#2E4A8A", a: "#9A6338", w: "#F3E7C4",
}, [
  [7, 13, BODY], [8, 8, WINK],
  [3, 1, [
    "            www    ",
    "        hhhhwwwwww ",
    "       hhhhhhh  www",
    "       hhhhhhh   ww",
    "       ggggggg    w",
    "  hhhhhhhhhhhhhhhh ",
    "    uuuuuuuuuuu    ",
  ]],
  [0, 7, [
    "gg      ",
    "gggggg  ",
    "g wkwkga",
    "g wkwkaa",
    "g wkwaa ",
    "g wkaa  ",
    "g waa   ",
    "g wa    ",
    "g aa    ",
    "gaa     ",
    "gaa     ",
    "aa      ",
    "aa      ",
    "aa      ",
  ]],
  [6, 12, ["ss", "ss"]],
]);

// B5 gold laurel wreath, sky-blue tunic with a white sash, a lyre in hand
bard("B5", "gold laurel wreath in curly hair, sky-blue tunic and sash, strumming a lyre", {
  d: "#3A2A22", n: "#5B8DEF", m: "#3D6BC4", a: "#9A6338", w: "#F3E7C4",
}, [
  [6, 13, [
    " nnnnsnnnn ",
    "nwwnnnnnnnn",
    "nnnwwnnnnnn",
    "nnnnnwwnnnn",
    "nnnnnnnwwnn",
    "nnnnnnnnnww",
    "nnnnnnnnnnn",
    " kkkkkkkkk ",
    "  ee   ee  ",
  ]],
  [7, 8, SING],
  [6, 4, [
    "  ddddddd  ",
    " ggggggggg ",
    "ggdddddddgg",
    "dd       dd",
  ]],
  [14, 8, [
    "g       g",
    "gg     gg",
    " ggggggg ",
    " gwkwkwg ",
    " gwkwkwg ",
    " gwkwkwg ",
    " gwkwkwg ",
    " aaaaaaa ",
    " aaaaaaa ",
    "  aaaaa  ",
  ]],
  [17, 13, ["s"]], [14, 16, ["s"]],
]);

// B6 striped nightcap with a pompom, singing up at a crescent moon, lute neck raised to it
bard("B6", "striped nightcap with a pompom, singing up to a crescent moon, lute raised toward it", {
  d: "#7A4A2E", n: "#A8323E", m: "#6E1F2A", c: "#3F63B8", b: "#7FA8F5", a: "#C98A4B", e: "#6B3A1E", w: "#F3E7C4",
}, [
  [6, 13, BODY],
  [7, 8, ["dsssssssd", "dskssskd ", "dpssssspd", "dsssssssd", " dssksssd"].map(r => r.padEnd(9, " "))],
  [1, 0, [
    "  ggg",
    " gg  ",
    "gg   ",
    "gg   ",
    "gg   ",
    " gg  ",
    "  ggg",
  ]],
  [6, 1, [
    "         cc   ",
    "      cbccbc  ",
    "    ccbccbccc ",
    "   cbccbccb cc",
    "  ccbccbccc  c",
    " cbccbccbcc  w",
    "bbbbbbbbbbb ww",
  ]],
  [0, 9, [
    " g g        ",
    " eeee       ",
    "    aaa     ",
    "      aa    ",
    "       aaa  ",
    "         aaa",
  ]],
  [12, 14, [
    "  aaa    ",
    " aaaaaa  ",
    "aaaaaaaa ",
    "aaaakaaaa",
    "aaaassaaa",
    " aaaaaaa ",
    "  aaaaa  ",
  ]],
  [6, 12, ["s"]],
]);

// B7 orange bycocket with a blue feather, mid-bow on a fiddle tucked under the chin
bard("B7", "peaked orange bycocket with a blue feather, mid-stroke with the bow on a fiddle", {
  d: "#5A3A2A", n: "#2E7F86", m: "#1E5459", r: "#D86B3B", h: "#9C4527", b: "#7FA8F5", a: "#B8642E", e: "#5A3320", w: "#E8ECF8",
}, [
  [6, 13, BODY], [7, 8, HEAD],
  [3, 1, [
    "              b   ",
    "        rrr  bb   ",
    "      rrrrrrbb    ",
    "     rrrrrrrbr    ",
    "    rrrrrrrrrrh   ",
    "hhhhhhhhhhhhhhhh  ",
  ]],
  [13, 9, [
    "         e",
    "        ee",
    "  aaa eee ",
    " aaaaee   ",
    "aakaaa    ",
    "aaaaaa    ",
    " aaaa     ",
  ]],
  [4, 8, [
    "                   w",
    "                  w ",
    "                 w  ",
    "                w   ",
    "               w    ",
    "              w     ",
    "             w      ",
    "            w       ",
    "           w        ",
    "          w         ",
    "         s          ",
    "        ss          ",
  ]],
]);

// B8 auburn hair, red bandana, an oversized lute standing beside him like a staff
bard("B8", "red bandana with trailing tails, grinning beside a lute as tall as he is", {
  d: "#B5562B", n: "#2E4A8A", m: "#1F2D57", r: "#E0243A", a: "#C98A4B", e: "#6B3A1E", w: "#E8ECF8",
}, [
  [3, 13, BODY],
  [4, 8, ["dsssssssd", "dsksssksd", "dpssssspd", "dskwwwksd", " dskkksd "]],
  [3, 4, [
    "    d d    ",
    "  dddddddd ",
    " ddddddddddd",
    "rrrrrrrrrrr",
  ]],
  [0, 6, ["r  ", " rr", "r  "]],
  [15, 0, [
    "  g g  ",
    "  eee  ",
    "  eee  ",
    "  eee  ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "  aaa  ",
    " aaaaa ",
    "aaaaaaa",
    "aaaaaaa",
    "aaakaaa",
    "aaakaaa",
    "aaaaaaa",
    "aaaaaaa",
    " aaaaa ",
    "  aaa  ",
  ]],
  [14, 15, ["ss"]],
]);

// B4 face fixes (Josh: the wink read as a black eye). Only the face layer changes.
const B4FACE = (id, line, face) => bard(id, line, SPECS.B4.pal, SPECS.B4.layers.map((l, i) => i === 1 ? [8, 8, face] : l));
// eyelids in dark brown (e) and mouths in his tunic red (n) read softer than k, which looked like bruises
B4FACE("B4a", "B4 with both eyes open and a small friendly smile", ["dsssssssd", "dsksssksd", "dpssssspd", "dssnnnssd", " dsssssd "]);
B4FACE("B4b", "B4 with a clean wink (right eye a brown lid, level with the open eye) and the same smile", ["dsssssssd", "dsksseesd", "dpssssspd", "dssnnnssd", " dsssssd "]);
B4FACE("B4c", "B4 singing: both eyes closed as brown lids, small open mouth", ["dsssssssd", "dseesseed", "dpssssspd", "dsssksssd", " dssnssd "]);
B4FACE("B4d", "B4 with B4a's open eyes and B4c's small open singing mouth", ["dsssssssd", "dsksssksd", "dpssssspd", "dsssksssd", " dssnssd "]);

export const BARDS = out;
if (process.argv[1] === new URL(import.meta.url).pathname) {
writeFileSync(new URL("bards.json", DIR), JSON.stringify(out, null, 1) + "\n");
sheet(out, new URL("bards.png", DIR).pathname);
console.log(out.map(s => s.id + "\n" + s.px.join("\n")).join("\n\n"));
}
