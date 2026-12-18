#!/usr/bin/env node
// tools/brand/drums/icons.mjs — drums app (night-roll-drums) mascot candidates D1…D4 (Josh #1656). 32×32, family
// rules in docs/brand/mascots/new-apps.md; outputs (new-apps-kit.mjs emit) in docs/brand/mascots/drums/.
//   node tools/brand/drums/icons.mjs
import { Layer, C, sym, art, note, emit } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
// rows given as [y, x, "letters"] segments, for drawings that are not mirror-symmetric
const segs = (l, pal, ss) => { for (const [y, x, s] of ss) l.rows([s], pal, x, y); return l; };
// drum shell rows: red with a gold rope zigzag (rows y0…y0+3), plain below
const zig = (x, y) => { const t = (x + 1) % 8, v = t < 4 ? t : 7 - t; return v === y; };

{ // D1 Thump, sketch #13 redrawn: the squire with the war drum
  const P = { h: C.grey, H: "#5E6788", s: C.skin, b: C.blue, c: C.cream, w: C.white, r: C.red, R: C.dred, o: C.gold, d: C.wood };
  const half = [
    "", "", "",
    "..........HHHHHH",
    "........HHhhhhhh",
    ".......Hhhhhhhhh",
    "......Hhhhhhhhhh",
    ".cc...Hhhhhhhhhh",
    ".cc..HHHHHHHHHHH",
    "..d...Hsssssssss",
    "..d...Hsssskksss",
    "..d...Hsssskksss",
    "...d...sssssssss",
    "...d...ssssssskk",
    "..ss....ssssssss",
    "..ssbbbbbbbbbbbb",
    "....cccccccccccc",
    "...ccccccccccccc",
    "...wwwwwwwwwwwww",
    "...rrrrrrrrrrrrr",
    "...rrrrrrrrrrrrr",
    "...rrrrrrrrrrrrr",
    "...rrrrrrrrrrrrr",
    "...Rrrrrrrrrrrrr",
    "...Rrrrrrrrrrrrr",
    "...wwwwwwwwwwwww",
    "....RRRRRRRRRRRR",
    "........dd......",
    ".......ddd......",
  ];
  const rows = sym(half).map((r, y) => y >= 19 && y <= 22 ? [...r].map((ch, x) => ch === "r" && zig(x, y - 19) ? "o" : ch).join("") : r);
  const l = art(rows, P);
  l.set(11, 10, C.white).set(19, 10, C.white);
  add("D1", "Thump, the squire", "sketch #13 Thump redrawn: a little squire in a steel cap, both sticks up over a red war drum with a gold rope, mid-shout", l);
}
{ // D2 octopus: a stick in every arm it can spare
  const P = { m: "#E0709A", M: "#A84470", l: "#F5A8C4", w: C.white, c: C.cream, d: C.wood, r: C.red, R: C.dred, g: C.grey };
  const half = [
    ".cc.............",
    ".cc.............",
    "..d.......mmmmmm",
    "..d.....mmmmmmmm",
    "..d....mmmmlmmmm",
    "..d...mmmmllmmmm",
    "..d...mmmmmmmmmm",
    ".mdm..mmmmmmmmmm",
    ".mmm..mmmmmmmmmm",
    "..mm..mwwwmmmmmm",
    "...mm.mwkkmmmmmm",
    "....mmmwkkmmmmmm",
    ".....mMmmmmmmmmm",
    "......MMmmmmkmmm",
    "....mmmMMmmmmkkk",
    "..mmm..mmmmmmmmm",
    ".mm...wwwwwwwwww",
    ".m...wwwwwwwwwww",
    ".mm..ggggggggggg",
    "..mm.rrgrrrrgrrr",
    "...m.rrgrrrrgrrr",
    "..mm.rrrrrrrrrrr",
    ".mm..RRRRRRRRRRR",
    ".m...ggggggggggg",
    "........mm...mm.",
    ".......mm...mm..",
  ];
  const l = art(sym(half), P, 0, 3);
  add("D2", "Octopus drummer", "a pink octopus over a red snare: two arms raise the sticks, the rest curl round the drum; eight arms, never short of a hand", l);
}
{ // D3 gorilla on a bass drum with the Night Roll moon on its head
  const P = { F: "#262A3A", f: "#4F5570", e: "#9C8878", E: "#C4AE98", g: "#7A8098", w: C.white, p: "#E0709A", c: C.cream, d: C.wood, r: C.red, R: C.dred, o: C.gold };
  const half = [
    "",
    ".cc.............",
    ".cc........FFFFF",
    "..d......FFfffff",
    "..d.....Fffffff",
    "..d....Fffffffff",
    "..d...Ffffffffff",
    ".fdf..ffeeeeeeee",
    ".fff.ffFFFFFFFee",
    ".fff.ffewwkeeeee",
    "..ff.ffewkkeeeee",
    "..ffffffeeeeeeee",
    "..fffffEEEEEEEEE",
    "..fffffEEEEEEkEE",
    "..fffffEEEEkkkkk",
    "...ffffEEEEkpppp",
    "...fffffEEEEEEEE",
    "..ffffffgggggggg",
    "...rrrrrrrrrrrrr",
    "..rrrrcccccccccc",
    "..rrcccccccccccc",
    "..rccccccccccccc",
    "..rccccccccccccc",
    "..rccccccccccccc",
    "..rccccccccccccc",
    "..rccccccccccccc",
    "..rrcccccccccccc",
    "..rrrrcccccccccc",
    "...RRRRRRRRRRRRR",
  ];
  const l = art(sym(half), P, 0, 1);
  // gold crescent on the drum head: a disc less an offset disc
  for (let y = 20; y <= 28; y++) for (let x = 10; x <= 22; x++) { const a = (x - 15.5) ** 2 + (y - 24.5) ** 2, b = (x - 17.5) ** 2 + (y - 23.5) ** 2; if (a <= 17 && b > 11) l.set(x, y, C.gold); }
  add("D3", "Gorilla on the kick", "a laughing gorilla (heavy brow, round eyes, big muzzle) behind a big bass drum, sticks up; the drum's front head carries the Night Roll crescent moon", l);
}
{ // D4 woodpecker: nature's drummer, clinging to a floor tom as to a tree
  const P = { R: C.red, n: C.blue, w: C.white, y: "#D8C08A", Y: "#9C8455", c: C.cream, g: C.grey, r: C.red, D: C.dred, o: "#D86B3B" };
  const l = new Layer();
  // the tom, standing: hoops top and bottom, shell between
  segs(l, P, [[4, 21, "ccccccccc"], [5, 20, "ggggggggggg"], [26, 20, "ggggggggggg"], [27, 21, "ccccccccc"]]);
  for (let y = 6; y <= 25; y++) segs(l, P, [[y, 21, "rrrrrrrDD"]]);
  l.rect(24, 9, 2, 3, C.grey).rect(24, 20, 2, 3, C.grey);
  // the bird: navy back, white front against the drum, red head, beak on the shell
  segs(l, P, [
    [4, 13, "RRRR"], [5, 12, "RRRRRR"], [6, 11, "RRRRRRRR"], [7, 11, "RRRRRRRR"], [8, 11, "RRRRRRRR"], [9, 12, "RRRRRR"], [10, 13, "RRRRR"],
    [7, 19, "yy"], [8, 19, "YY"],
    [11, 12, "nnnwww"], [12, 11, "nnnnwwww"], [13, 10, "nnnnnwwww"], [14, 10, "nnnnnwwww"], [15, 10, "nnnnnwwww"], [16, 10, "nnnnnwwww"],
    [17, 10, "nnnnnwwww"], [18, 10, "nnnnnwwww"], [19, 10, "nnnnnwwww"], [20, 10, "nnnnnwwww"], [21, 10, "nnnnwwww"], [22, 11, "nnnwww"],
    [23, 11, "nnn"], [24, 11, "nnn"], [25, 12, "nnn"], [26, 12, "nnn"], [27, 13, "nn"],
    [19, 19, "o"], [20, 19, "o"], [22, 18, "oo"], [23, 19, "o"],
  ]);
  l.rect(11, 14, 2, 1, C.white).rect(11, 17, 2, 1, C.white);
  l.outline();
  l.rect(15, 6, 2, 2, C.white).set(16, 7, C.k);
  // strike: sparks off the shell and a motion arc behind the head
  for (const [x, y] of [[20, 4], [19, 3], [20, 10], [19, 11]]) l.set(x, y, C.gold);
  l.set(9, 5, C.sky).set(8, 6, C.sky).set(8, 7, C.sky).set(9, 8, C.sky);
  l.put(note(), 2, 1);
  add("D4", "Woodpecker", "nature's drummer: a red-headed woodpecker clinging to a floor tom like a tree trunk, beak striking the shell, gold sparks", l);
}

emit("drums", "Drums mascots", "Candidates for the drums app (night-roll-drums, story nr#8).", list);
