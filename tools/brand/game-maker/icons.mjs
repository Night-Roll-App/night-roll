#!/usr/bin/env node
// tools/brand/game-maker/icons.mjs — retro game maker mascot candidates G1…G4 (Josh #1656; story nr#15, no repo
// yet). 32×32, family rules in docs/brand/mascots/new-apps.md; outputs in docs/brand/mascots/game-maker/.
//   node tools/brand/game-maker/icons.mjs
import { Layer, C, sym, art, emit } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
const segs = (l, pal, ss) => { for (const [y, x, s] of ss) l.rows([s], pal, x, y); return l; };
const swatch = (l, x, y, w, c) => l.rect(x - 1, y - 1, w + 2, w + 2, C.k).rect(x, y, w, w, c);
// a 5-px star in gold, top point at (x, y)
const star = (l, x, y, c = C.gold) => segs(l, { o: c }, [[y, x + 2, "o"], [y + 1, x + 1, "ooo"], [y + 2, x, "ooooo"], [y + 3, x + 1, "ooo"], [y + 4, x, "oo.oo"]]);

{ // G1 Hoard (sketch #2) redrawn: the little dragon curled round a game cartridge
  const P = { n: "#3FBF8F", d: "#23795A", m: C.mint, g: C.gold, c: "#8C96B4", C: "#5D667F", w: "#F3E7C4", s: C.sky, r: C.red };
  const l = new Layer();
  // cartridge
  segs(l, P, [[6, 8, "cccccccccccc"], [7, 8, "ccccccccccccC"]]);
  for (let y = 8; y <= 24; y++) segs(l, P, [[y, 8, "ccccccccccccC"]]);
  l.rect(10, 9, 8, 8, C.k).rect(11, 10, 6, 6, "#1C2340");
  // on the label screen: a tiny hero on a platform, a coin above
  segs(l, P, [[11, 15, "g"], [12, 12, "gg"], [13, 12, "gg"], [14, 12, "r."], [15, 11, "ssssss"]]);
  for (let x = 10; x <= 18; x += 2) l.rect(x, 19, 1, 4, "#5D667F");
  // dragon: head over the cartridge's top right corner, body round the bottom, tail up the left
  segs(l, P, [
    [1, 20, "g...g"], [2, 20, "gg.gg"], [3, 19, "nnnnnnn"], [4, 18, "nnnnnnnnn"], [5, 18, "nnnnnnnnnn"], [6, 18, "nnnnnnnnnnn"],
    [7, 18, "nnnnnnnnnnn"], [8, 19, "nnnnnnnnn"], [9, 20, "nmmmnnn"], [10, 21, "nnnnn"],
    [11, 22, "nnnn"], [12, 22, "nnnn"], [13, 21, "nnnn"], [14, 20, "nnnn"], [15, 21, "nnnn"], [16, 22, "nnnn"], [17, 22, "nnnn"],
    [18, 22, "nnnn"], [19, 22, "nnnn"], [20, 22, "nnnnn"], [21, 22, "nnnnn"], [22, 22, "nnnnnn"], [23, 22, "nnnnnn"],
    [24, 20, "nnnnnnn"], [25, 4, "nnnnnnnnnnnnnnnnnnnnnnn"], [26, 4, "dddddddddddddddddddddd"], [27, 5, "ddd....ddd....ddd"],
    [24, 3, "nnn"], [23, 3, "nn"], [22, 3, "nn"], [21, 3, "nn"], [20, 3, "nn"], [19, 3, "nn"], [18, 3, "nn"], [17, 3, "nn"],
    [16, 2, "nnnn"], [15, 2, "nnnn"], [14, 3, "nn"],
    [13, 19, "mm"], [14, 18, "mmm"],
  ]);
  l.outline();
  l.rect(21, 5, 2, 2, C.white).set(22, 6, C.k).rect(25, 5, 2, 2, C.white).set(26, 6, C.k).set(23, 9, C.k).set(24, 9, C.k);
  add("G1", "Hoard", "sketch #2 Hoard redrawn: a small green dragon curled round a game cartridge, chin on its corner; the label is a little game screen", l);
}
{ // G2 robot builder with a game pad
  const P = { b: C.sky, B: C.blue, d: "#1C2340", m: C.mint, g: C.grey, o: C.gold, w: C.white };
  const half = [
    "",
    "...............o",
    "...............o",
    "...............g",
    "...............g",
    ".......bbbbbbbbb",
    "......bbbbbbbbbb",
    "......bBBBBBBBBB",
    "....ggbBdddddddd",
    "....ggbBddmmdddd",
    "....ggbBddmmdddd",
    "....ggbBdddddddd",
    "......bBdmdddddd",
    "......bBddmmmmmm",
    "......bBBBBBBBBB",
    "......bbbbbbbbbb",
    "............gggg",
    ".......bbbbbbbbb",
    ".....bbbbbbbbbbb",
    "....bbBbbbbbbbbb",
    "....bbBbbbbbbbbb",
    "....bbBbbbbbbbbb",
    "....bbBbbbbbbbbb",
    ".....bbbbbbbbbbb",
    ".......BBBBBBBBB",
    "......gggggggggg",
    "......gBgBgBgBgB",
    ".......ggggggggg",
  ];
  const l = art(sym(half), P, 0, 2);
  l.rect(15, 1, 2, 2, C.gold);
  // game pad held in front
  const pad = new Layer();
  segs(pad, { w: C.white, g: C.grey }, [[21, 9, "wwwwwwwwwwwwww"], [22, 8, "wwwwwwwwwwwwwwww"], [23, 8, "wwwwwwwwwwwwwwww"], [24, 8, "wwwwwwwwwwwwwwww"], [25, 8, "gggg........gggg"], [26, 9, "gg..........gg"]]);
  pad.outline();
  pad.rect(10, 23, 3, 1, C.k).rect(11, 22, 1, 3, C.k);
  pad.set(20, 22, C.red).set(22, 23, C.red).set(19, 24, C.gold);
  pad.rect(15, 23, 1, 1, C.grey).rect(16, 23, 1, 1, C.grey);
  l.put(pad);
  l.rect(6, 22, 2, 2, C.sky).rect(24, 22, 2, 2, C.sky);
  add("G2", "Robot", "a little builder robot with a screen face (mint eyes and smile) and a gold antenna light, holding a game pad", l);
}
{ // G3 Mimi (sketch #19): the chest, open, game pieces spilling up
  const P = { d: C.wood, D: "#6B4426", o: C.gold, O: C.dgold, v: C.dviolet, w: C.white, s: C.sky, r: C.red, m: C.mint };
  const l = new Layer();
  // open lid, tipped back
  segs(l, P, [[8, 5, "oddddddddddddddddddddo"], [9, 4, "oddddddddddddddddddddddo"], [10, 4, "oDDDDDDDDDDDDDDDDDDDDDDo"], [11, 4, "vvvvvvvvvvvvvvvvvvvvvvvv"], [12, 4, "vvvvvvvvvvvvvvvvvvvvvvvv"]]);
  l.outline();
  // what comes out: three blocks and a star
  swatch(l, 7, 9, 4, C.sky); swatch(l, 21, 9, 4, C.mint); swatch(l, 13, 7, 6, C.red);
  l.rect(14, 8, 4, 1, "#F07A88").rect(14, 8, 1, 4, "#F07A88");
  const s = new Layer(); star(s, 13, 1); s.rect(13, 2, 0, 0, C.gold); l.put(s.outline());
  l.set(10, 2, C.gold).set(9, 4, C.white).set(22, 3, C.gold).set(23, 5, C.white);
  // chest body with gold bands and a face
  const b = new Layer();
  segs(b, P, [[14, 3, "oooooooooooooooooooooooooo"], [15, 3, "oddddddddddddddddddddddddo"]]);
  for (let y = 16; y <= 26; y++) segs(b, P, [[y, 3, "oddddddddddddddddddddddddo"]]);
  segs(b, P, [[27, 3, "oDDDDDDDDDDDDDDDDDDDDDDDDo"], [28, 3, "oooooooooooooooooooooooooo"]]);
  b.outline();
  b.rect(8, 18, 3, 3, C.white).rect(9, 19, 2, 2, C.k).rect(21, 18, 3, 3, C.white).rect(22, 19, 2, 2, C.k);
  b.rect(14, 15, 4, 4, C.k).rect(15, 16, 2, 2, C.gold);
  b.set(12, 23, C.k).rect(13, 24, 6, 1, C.k).set(19, 23, C.k);
  l.put(b);
  add("G3", "Mimi", "sketch #19 Mimi, the singing treasure chest, open and smiling; game blocks and a gold star pop out of it", l);
}
{ // G4 beaver builder in a hard hat, stacking level blocks
  const P = { f: C.wood, F: "#6B4426", c: C.cream, w: C.white, o: C.gold, O: C.dgold };
  const half = [
    "", "", "", "",
    "..........oooooo",
    ".........ooooooo",
    "........oooooOoo",
    "........oooooOoo",
    "......oooooooooo",
    ".......Fffffffff",
    ".......ffkkfffff",
    ".......ffkkfffff",
    ".......fffffcccc",
    ".......ffffcccck",
    ".......Fffcccccc",
    "........Ffccccww",
    "........ffccccww",
    ".........fffffff",
    "........ffffffff",
    ".......Fffcccccc",
    "......Fffccccccc",
    "......Fffccccccc",
    "......Fffccccccc",
    "......Fffccccccc",
    ".......ffccccccc",
    ".......Fffffffff",
    "........FFF.....",
  ];
  const l = new Layer();
  // the flat tail behind, cross-hatched
  for (let y = 22; y <= 28; y++) for (let x = 0; x <= 5; x++) if (!(y === 22 && x === 0) && !(y === 28 && x === 0)) l.set(x, y, (x + y) % 3 === 0 ? "#3E2A18" : "#6B4426");
  l.put(new Layer().rows(sym(half), { k: C.k, ...P }), -6, 2);
  // gold block held in front of the belly
  l.rect(6, 19, 8, 7, C.k).rect(7, 20, 6, 5, C.gold).rect(7, 24, 6, 1, C.dgold);
  star(l, 8, 20, "#FFF1B8");
  l.rect(4, 21, 2, 2, C.wood).rect(14, 21, 2, 2, C.wood);
  // the level so far: bricks
  const brick = (x, y, c, c2) => { l.rect(x, y, 10, 5, C.k).rect(x + 1, y + 1, 8, 3, c); l.set(x + 5, y + 1, c2).set(x + 3, y + 3, c2).set(x + 7, y + 3, c2).rect(x + 1, y + 2, 8, 1, c2); };
  l.outline();
  brick(20, 24, C.red, C.dred); brick(20, 19, C.sky, C.blue); brick(21, 14, C.mint, "#3FBF8F");
  l.set(26, 10, C.gold).set(28, 12, C.gold).set(24, 11, C.white);
  add("G4", "Beaver", "a beaver in a gold hard hat holding a star block, next to the level it is stacking: red, blue and mint bricks", l);
}

emit("game-maker", "Retro game maker mascots", "Candidates for the retro game maker (story nr#15, no repo yet).", list);
