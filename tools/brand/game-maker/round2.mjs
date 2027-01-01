#!/usr/bin/env node
// tools/brand/game-maker/round2.mjs — round 2 of the game maker mascot (Josh #2065 picked G4, the beaver): G4a…G4d,
// the beaver holding a game controller, with bricks or a game-world prop beside him. Family rules in
// docs/brand/mascots/new-apps.md; outputs in docs/brand/mascots/game-maker/round2/.
//   node tools/brand/game-maker/round2.mjs
import { Layer, C, sym, emit, segs, line } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
const star = (l, x, y, c = C.gold) => segs(l, { o: c }, [[y, x + 2, "o"], [y + 1, x + 1, "ooo"], [y + 2, x, "ooooo"], [y + 3, x + 1, "ooo"], [y + 4, x, "oo.oo"]]);
const ORANGE = "#D86B3B";
const P = { f: C.wood, F: "#6B4426", c: C.cream, w: C.white, n: "#3E2A18" };

// the beaver, front on, paws forward (the controller goes over them). Mirror half, 32 wide.
const HALF = [
  "", "", "",
  ".......FF..fffff",
  "......FnFfffffff",
  "......Ffffffffff",
  ".....fffffffffff",
  ".....fffffffffff",
  ".....fffffffffff",
  ".....ffffffccccc",
  ".....Ffffccccccn",
  ".....Ffffcccccck",
  "......Fffccccccw",
  ".......Fffffcccw",
  "........ffffffff",
  ".......fffffffff",
  "......ffffffcccc",
  "......ffffcccccc",
  "......ffffcccccc",
  "......ffffcccccc",
  "......ffffcccccc",
  "......ffffcccccc",
  "......ffffcccccc",
  "......ffffcccccc",
  ".......fffffcccc",
  "........ffffffff",
  "......FFFF......",
];
function beaver({ hat = false } = {}) {
  const l = new Layer();
  // flat tail behind, cross-hatched, out to the left
  for (let y = 22; y <= 28; y++) for (let x = 0; x <= 6; x++) if (!((y === 22 || y === 28) && x === 0)) l.set(x + 1, y, (x + y) % 3 === 0 ? P.n : P.F);
  l.put(new Layer().rows(sym(HALF), { k: C.k, ...P }));
  if (hat) segs(l, { o: C.gold, O: C.dgold }, [[1, 11, "oooooooooo"], [2, 10, "oooooOoooooo"], [3, 10, "oooooOoooooo"], [4, 8, "oooooooooooooooo"]]);
  l.outline();
  // eyes with a glint, cheeks
  for (const x of [10, 20]) l.rect(x, 7, 2, 2, C.k).set(x, 7, C.white);
  return l;
}
// a game pad held in both paws across the belly: grey shell, dark face, white d-pad, a red and a gold button
function pad(x, y) {
  const p = new Layer();
  p.rect(x, y, 18, 7, C.grey).rect(x + 1, y + 1, 16, 5, "#1C2340");
  segs(p, { w: C.white }, [[y + 2, x + 3, ".w."], [y + 3, x + 3, "www"], [y + 4, x + 3, ".w."]]);
  p.rect(x + 7, y + 4, 2, 1, C.grey).rect(x + 9, y + 4, 2, 1, C.grey);
  p.rect(x + 12, y + 3, 2, 2, C.red).rect(x + 15, y + 3, 2, 2, C.gold);
  p.rect(x - 2, y + 2, 2, 3, C.wood).rect(x + 18, y + 2, 2, 3, C.wood);
  return p.outline();
}
// one brick: dark mortar frame, two courses with the joints staggered
const brick = (l, x, y, c, c2, w = 8) => { l.rect(x, y, w + 2, 6, C.k).rect(x + 1, y + 1, w, 4, c); l.rect(x + 1, y + 3, w, 1, c2).set(x + 1 + (w >> 1), y + 1, c2).set(x + 1 + (w >> 1), y + 2, c2).set(x + 3, y + 4, c2); };

{ // G4a: the pad in his paws, a level beside him: red, sky and mint bricks topped by a star block
  const l = new Layer().put(beaver(), -4, 0);
  l.put(pad(3, 18));
  brick(l, 22, 25, C.red, C.dred); brick(l, 22, 20, C.sky, C.blue); brick(l, 22, 15, C.mint, C.green);
  l.rect(23, 8, 8, 7, C.k).rect(24, 9, 6, 5, C.gold).rect(24, 13, 6, 1, C.dgold); star(l, 25, 9, "#FFF1B8");
  l.set(25, 5, C.gold).set(28, 3, C.white).set(30, 6, C.gold);
  add("G4a", "Builder at play", "the beaver holding a game pad, tongue-in-cheek focus; beside him the level he is building: red, sky and mint bricks under a gold star block", l);
}
{ // G4b: sitting on the ground row of a platform level, a coin above, pad in paws
  const l = new Layer();
  const b = beaver(); b.clear(0, 27, 32, 5);
  l.put(b, 0, -2);
  l.put(pad(7, 16));
  for (let x = -2; x < 32; x += 9) brick(l, x, 26, ORANGE, "#8A3F1F");
  // a spinning coin and a floating block
  const coin = new Layer(); segs(coin, { o: C.gold, O: C.dgold }, [[1, 2, "oo"], [2, 1, "oOoo"], [3, 1, "oOoo"], [4, 1, "oOoo"], [5, 2, "oo"]]); coin.outline();
  l.put(coin, 24, 2);
  l.rect(1, 1, 7, 7, C.k).rect(2, 2, 5, 5, C.mint).rect(2, 6, 5, 1, C.green).rect(4, 3, 1, 3, C.white).set(5, 3, C.white);
  add("G4b", "On the ground row", "the beaver sitting on the brick floor of a platform level, game pad in his paws, a gold coin and a floating block above", l);
}
{ // G4c: gold hard hat (the round-1 builder), the pad, and the level's goal flag on a brick
  const l = new Layer().put(beaver({ hat: true }), -4, 0);
  l.put(pad(3, 18));
  brick(l, 21, 26, C.red, C.dred);
  line(l, 26, 6, 26, 25, C.grey);
  const flag = new Layer(); segs(flag, { m: C.mint, g: C.green }, [[6, 27, "mmmm"], [7, 27, "mmmmm"], [8, 27, "mmmg"], [9, 27, "mg"]]); flag.outline();
  l.put(flag); l.rect(25, 4, 3, 2, C.gold);
  add("G4c", "Hard hat and flag", "the beaver in round 1's gold hard hat, holding the game pad, next to the level's goal flag planted on a brick", l);
}
{ // G4d: a little TV beside him showing the level he is making
  const l = new Layer();
  const tv = new Layer();
  tv.rect(20, 10, 12, 11, "#4F5570").rect(21, 11, 8, 8, "#1C2340");
  tv.rect(30, 12, 1, 2, C.gold).rect(30, 16, 1, 1, C.red);
  line(tv, 23, 9, 21, 5, C.grey); line(tv, 27, 9, 29, 5, C.grey);
  tv.rect(21, 21, 2, 2, "#4F5570").rect(29, 21, 2, 2, "#4F5570");
  tv.outline();
  // the level on screen: sky-blue platforms, a hero, a coin
  tv.rect(21, 17, 8, 2, C.sky).rect(25, 14, 3, 1, C.sky).set(23, 15, C.red).set(23, 16, C.red).set(26, 12, C.gold);
  l.put(tv);
  l.put(beaver(), -7, 2);
  l.put(pad(0, 20));
  brick(l, 19, 26, C.red, C.dred, 11);
  add("G4d", "At the TV", "the beaver with his game pad, beside a little TV that shows the level he is making, standing on a brick", l);
}

emit("game-maker/round2", "Retro game maker mascots, round 2", "Round 2 of G4, the beaver (Josh #2065): holding a game controller, with bricks or a game-world prop.", list, "../../new-apps.md");
