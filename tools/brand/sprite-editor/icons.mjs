#!/usr/bin/env node
// tools/brand/sprite-editor/icons.mjs — sprite editor mascot candidates S1…S4 (Josh #1656). 32×32, family rules
// in docs/brand/mascots/new-apps.md; outputs (new-apps-kit.mjs emit) in docs/brand/mascots/sprite-editor/.
//   node tools/brand/sprite-editor/icons.mjs
import { Layer, C, sym, art, emit } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
const segs = (l, pal, ss) => { for (const [y, x, s] of ss) l.rows([s], pal, x, y); return l; };
const PINK = "#E0709A", ORANGE = "#D86B3B";
// a 1-px-inked square swatch of colour c, w×w inside
const swatch = (l, x, y, w, c) => l.rect(x - 1, y - 1, w + 2, w + 2, C.k).rect(x, y, w, w, c);

{ // S1 chameleon: a body of palette squares, its tongue placing a pixel
  const G = C.green, DG = "#2B8F6B";
  const P = { g: G, G: DG, w: C.white, p: PINK, d: C.wood, D: "#6B4426", l: "#7FD36B" };
  const m = new Layer();
  segs(m, P, [
    // head (green, casque on top), facing right
    [7, 18, "ggg"], [8, 17, "ggggg"], [9, 16, "gggggggg"], [10, 16, "ggggggggg"], [11, 15, "gggggggggg"],
    [12, 15, "gggggggggg"], [13, 15, "gggggggggg"], [14, 15, "GGGGGGGGG"], [15, 16, "GGGGGG"],
    // body
    [9, 7, "gggggg"], [10, 5, "gggggggggg"], [11, 3, "gggggggggggg"], [12, 2, "ggggggggggggg"], [13, 2, "ggggggggggggg"],
    [14, 2, "ggggggggggggg"], [15, 2, "ggggggggggggggg"], [16, 3, "GGGGGGGGGGGGG"], [17, 4, "GGGGGGGGGG"],
    // legs
    [18, 4, "GG"], [19, 4, "GG"], [20, 3, "GGG"], [18, 14, "GG"], [19, 14, "GG"], [20, 14, "GGG"],
    // tail, curled under the branch end
    [16, 1, "gg"], [17, 0, "gg"], [18, 0, "gg"], [19, 0, "gg"], [20, 0, "ggg"],
    // branch
    [21, 0, "dddddddddddddddddddd"], [22, 0, "DDDDDDDDDDDDDDDDDDDD"], [20, 19, "l"], [19, 20, "ll"],
  ]);
  // the body is a patchwork of palette squares (the head and legs stay chameleon green)
  const sw = [G, C.sky, C.gold, PINK, G, C.lilac, ORANGE];
  for (let y = 9; y <= 15; y++) for (let x = 2; x <= 14; x++) if (m.g[y][x] === G) m.set(x, y, sw[(Math.floor(x / 3) + Math.floor((y - 9) / 3) * 2) % sw.length]);
  const l = new Layer().put(m, 3, 5).outline();
  // turret eye and mouth
  l.rect(23, 14, 3, 3, C.k).set(24, 15, C.white).set(23, 14, DG).set(25, 16, DG);
  l.set(27, 18, C.k).set(28, 18, C.k);
  // tongue out to a gold pixel
  for (const [x, y] of [[29, 17], [29, 16], [29, 15], [28, 14], [28, 13], [28, 12], [27, 11], [27, 10], [27, 9]]) l.set(x, y, PINK);
  swatch(l, 26, 5, 3, C.gold);
  add("S1", "Chameleon", "a chameleon whose body is a patchwork of palette squares, its tongue out to place one gold pixel", l);
}
{ // S2 Coda (sketch #18) in a beret, with palette and a pixel brush
  const P = { f: "#343B60", F: "#252B48", g: C.gold, p: "#E89A8A", r: C.red, R: C.dred, c: C.cream, d: C.wood, s: C.sky };
  const half = [
    "", "", "", "",
    ".......f........",
    ".......ff.......",
    ".......fpf......",
    ".......fppffffff",
    "......ffffffffff",
    "......ffffffffff",
    "......ffffffffff",
    "......fffgggffff",
    "......fffggkffff",
    "......ffffffffff",
    "......fffffffffp",
    ".......ffffffkff",
    "........ffffffff",
    "........rrrrrrrr",
    ".........fffffff",
    "........ffffffff",
    ".......fffffffff",
    ".......fffffffff",
    ".......fffffffff",
    ".......fffffffff",
    ".......fffffffff",
    "........FFF.....",
  ];
  const l = new Layer().rows(sym(half), { k: C.k, ...P });
  // beret, tilted
  segs(l, P, [[2, 17, "r"], [3, 12, "rrrrrrrr"], [4, 10, "rrrrrrrrrrrr"], [5, 10, "rrrrrrrrrrrr"], [6, 11, "RRRRRRRRRR"]]);
  // gold bell on the collar
  l.rect(15, 18, 2, 2, C.gold);
  // palette in the left paw
  segs(l, P, [[18, 2, "cccccccc"], [19, 1, "cccccccccc"], [20, 0, "ccccccccccc"], [21, 0, "cc.cccccccc"], [22, 0, "ccccccccccc"], [23, 0, "ccccccccccc"], [24, 1, "cccccccccc"], [25, 2, "cccccc"], [21, 8, "fff"], [22, 8, "fff"], [23, 9, "f"]]);
  l.set(2, 21, null);
  // brush in the right paw, a pixel-square tip
  segs(l, P, [[20, 23, "ff"], [21, 23, "ff"], [19, 24, "d"], [18, 25, "d"], [17, 25, "d"], [16, 26, "d"], [15, 26, "d"], [14, 27, "g"]]);
  l.outline();
  l.set(2, 21, C.k);
  for (const [x, y, c] of [[3, 19, C.red], [6, 19, C.sky], [4, 22, C.green], [6, 22, C.gold], [2, 23, PINK]]) l.rect(x, y, 2, 2, c);
  swatch(l, 26, 10, 3, C.sky);
  l.set(9, 11, C.white).set(22, 11, C.white);
  add("S2", "Coda, painter", "sketch #18 Coda the cat in a red beret, a palette of paint dots in one paw and a brush in the other, its tip a pixel square", l);
}
{ // S3 peacock: the tail fan is a palette of swatches
  const T = "#2B8F6B", T2 = "#3FBF8F";
  const P = { b: "#3D7BE0", B: "#2A55A8", w: C.white, y: C.gold, g: C.grey, o: C.gold };
  const l = new Layer();
  const cx = 15.5, cy = 17;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= 14.5 && y <= 21) l.set(x, y, d > 12.5 ? T : T2); }
  l.outline();
  // swatches on the fan: an outer ring of seven and an inner ring of four
  const ring = (r, n, a0, a1, cols, w) => cols.slice(0, n).forEach((c, i) => { const a = a0 + (a1 - a0) * i / (n - 1), x = Math.round(cx + r * Math.cos(a) - w / 2), y = Math.round(cy - r * Math.sin(a) - w / 2); swatch(l, x, y, w, c); });
  ring(10.5, 7, Math.PI * 0.94, Math.PI * 0.06, [C.red, ORANGE, C.gold, C.sky, PINK, C.lilac, C.white], 3);
  ring(6, 4, Math.PI * 0.82, Math.PI * 0.18, [C.gold, C.sky, C.red, C.mint], 2);
  const body = art(sym([
    "", "", "",
    "..............o.",
    "..............B.",
    "..............B.",
    ".............bbb",
    "............bbbb",
    "............wkbb",
    "............bbbb",
    ".............bby",
    "..............bb",
    "..............bb",
    ".............bbb",
    "............bbbb",
    "...........bbbbb",
    "..........bbbbbb",
    "..........bBbbbb",
    "..........bBBbbb",
    "..........bBBbbb",
    "...........bBbbb",
    "............bbbb",
    ".............bbb",
    ".............g..",
    "............ggg.",
  ]), P, 0, 4);
  l.put(body);
  add("S3", "Peacock", "a blue peacock whose fanned tail is a colour palette: each eyespot a bordered swatch", l);
}
{ // S4 snail: its shell is a pixel grid, a trail of pixels behind
  const P = { s: "#E8B88A", S: "#B9824A", w: C.white };
  const l = new Layer();
  // round shell: a brown rim round a grid of colour pixels (3-px cells, ink lines between)
  const cols = [C.red, C.gold, C.sky, PINK, C.mint, ORANGE, C.lilac, C.sky, C.gold, C.red, C.mint, PINK];
  for (let y = 5; y <= 21; y++) for (let x = 6; x <= 24; x++) {
    const d = Math.hypot(x - 15, y - 13);
    if (d > 8.2) continue;
    if (d > 6.9) { l.set(x, y, d > 7.7 ? "#6B4426" : C.wood); continue; }
    l.set(x, y, (x - 4) % 4 === 0 || (y - 2) % 4 === 0 ? C.k : cols[(Math.floor((x - 4) / 4) * 3 + Math.floor((y - 2) / 4)) % cols.length]);
  }
  // body: foot along the bottom, head rising at the right, eye stalks up
  segs(l, P, [[20, 6, "sssssssssssssssssssss"], [21, 5, "sssssssssssssssssssssss"], [22, 6, "SSSSSSSSSSSSSSSSSSSSS"]]);
  for (let y = 12; y <= 19; y++) segs(l, P, [[y, 22, "sssss"]]);
  for (let y = 5; y <= 11; y++) segs(l, P, [[y, 23, "s"]]);
  for (let y = 4; y <= 11; y++) segs(l, P, [[y, 26, "s"]]);
  segs(l, P, [[3, 22, "ww"], [4, 22, "ww"], [2, 26, "ww"], [3, 26, "ww"]]);
  l.outline();
  l.set(23, 4, C.k).set(27, 3, C.k).set(23, 15, C.k).set(24, 16, C.k).set(25, 16, C.k).set(26, 15, C.k).set(23, 13, "#F2A7A0");
  // a trail of pixels behind
  swatch(l, 1, 21, 2, C.gold); swatch(l, 2, 17, 1, C.sky);
  add("S4", "Snail", "a smiling snail whose round shell is a grid of colour pixels, eye stalks up, leaving a trail of pixels behind", l);
}

emit("sprite-editor", "Sprite editor mascots", "Candidates for the sprite editor (sprite-editor, story nr#14).", list);
