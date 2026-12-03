#!/usr/bin/env node
// tools/brand/piano/icons.mjs — Night Roll Piano icon candidates P1…P8: all Keywing (sprites.json #4,
// the drake whose wings are keyboards; Josh's pick for the piano app, 2026-12-02), redrawn on a 32×32
// grid: poses, at the keys, with falling notes. Outputs (see kit.mjs) go to docs/brand/mascots/.
//   node tools/brand/piano/icons.mjs && node tools/brand/piano/html.mjs piano
import { Layer, C, N, read, keys, note, note2, bar, emit } from "./kit.mjs";

const sprites = read("sprites.json");
const KEYWING = sprites.find(s => s.name === "Keywing");
const G = C.green, Y = C.mint, O = "#D86B3B", DG = "#2B8F6B";
const KP = { n: G, y: Y, o: O, w: C.white, k: C.k, d: DG };
// Keywing redrawn for the 32 grid (front view, 12 wide): orange horns, big eyes, mint belly with orange spots
const HEAD = [
  ".o........o.",
  ".oo......oo.",
  "..nnnnnnnn..",
  ".nnnnnnnnnn.",
  "nnwwnnnnwwnn",
  "nnwknnnnkwnn",
  "nnnnnnnnnnnn",
  ".nnnkyyknnn.",
  "..nnyyyynn..",
];
// the same face at 20 wide for the close-ups
const FACE = [
  "..oo............oo..",
  "..ooo..........ooo..",
  "...oonnnnnnnnnnoo...",
  "...nnnnnnnnnnnnnn...",
  "..nnnnnnnnnnnnnnnn..",
  ".nnnwwwwnnnnwwwwnnn.",
  ".nnnwwkknnnnkkwwnnn.",
  ".nnnwwkknnnnkkwwnnn.",
  ".nnnnwwnnnnnnwwnnnn.",
  ".nnnnnnnnnnnnnnnnnn.",
  "..nnnnnykyykynnnnn..",
  "..nnnnnyyyyyynnnnn..",
  "...nnnnnyyyynnnnn...",
  ".....nnnnnnnnnn.....",
];
const BODY = [
  "...dnnnnd...",
  "..nnyyyynn..",
  ".nnyyoyyynn.",
  ".nnyyyyoynn.",
  ".nnyoyyyynn.",
  "..nnyyyynn..",
];
const LEGS = ["..nnn..nnn..", ".ooo....ooo."];
// a wing = a run of piano keys hanging from a green wing bone; lens = each key's length, tip first
function wing(lens, { x = 0, y: y0 = 6, pitch = 4, lit = {}, bh, rise = [] } = {}) {
  const l = new Layer(), n = lens.length;
  if (!rise.length) l.rect(x, y0 - 2, n * pitch + 1, 2, G);
  l.rect(x, y0 + (rise[0] || 0) - 3, 2, 2, O);
  lens.forEach((h, i) => { const y = y0 + (rise[i] || 0); if (rise.length) l.rect(x + i * pitch, y - 2, pitch + 1, 2 + Math.max(0, (rise[i + 1] || 0) - rise[i]), G); l.rect(x + i * pitch, y, pitch + 1, h, C.k); l.rect(x + i * pitch + 1, y, pitch - 1, h - 1, lit[i] || C.white); l.rect(x + i * pitch + 1, y + h - 2, pitch - 1, 1, lit[i] ? C.dgold : C.grey); });
  for (let i = 0; i < n - 1; i++) l.rect(x + (i + 1) * pitch - (pitch > 3 ? 1 : 0), y0 + Math.max(rise[i] || 0, rise[i + 1] || 0), pitch > 3 ? 2 : 1, bh ?? Math.ceil(Math.min(lens[i], lens[i + 1]) * 0.5), C.k);
  return l.outline();
}
const mirror = l => { const m = new Layer(); l.g.forEach((r, y) => r.forEach((c, x) => { if (c) m.set(N - 1 - x, y, c); })); return m; };
const both = (l, w) => l.put(w).put(mirror(w));
const drake = (y, parts = [HEAD, BODY, LEGS]) => new Layer().rows(parts.flat(), KP, 10, y).outline();
// Scale2x (EPX): doubles a sprite and rounds its stair-steps, so a doubled face isn't blocky
const big = (rows, pal, x, y) => {
  const l = new Layer(), at = (i, j) => { const ch = rows[j]?.[i]; return ch && ch !== "." ? pal[ch] : null; };
  rows.forEach((r, j) => [...r].forEach((_, i) => {
    const P = at(i, j), A = at(i, j - 1), B = at(i + 1, j), Cc = at(i - 1, j), D = at(i, j + 1);
    [[Cc === A && Cc !== D && A !== B ? A : P, 0, 0], [A === B && A !== Cc && B !== D ? B : P, 1, 0], [D === Cc && D !== B && Cc !== A ? Cc : P, 0, 1], [B === D && B !== A && D !== Cc ? D : P, 1, 1]].forEach(([c, a, b]) => { if (c) l.set(x + i * 2 + a, y + j * 2 + b, c); });
  }));
  return l;
};

// ---- candidates --------------------------------------------------------------------------
const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });

{ // P1 wings spread, the classic pose redrawn
  const l = both(new Layer(), wing([7, 10, 12], { y: 9 })).put(drake(5));
  l.put(note2(), 1, 0).put(note(), 26, 0);
  add("P1", "Keywing, wings spread", "the classic pose redrawn bigger: facing you, each wing three full piano keys with black keys, mint belly, gold notes above", l);
}
{ // P2 at the keys
  const l = both(new Layer(), wing([5, 7], { x: 2, y: 6, pitch: 4 })).put(drake(3, [HEAD, BODY]));
  l.rows(["nnn..............nnn", "non..............non"], KP, 6, 19); l.rect(5, 19, 1, 2, C.k).rect(9, 19, 1, 2, C.k).rect(22, 19, 1, 2, C.k).rect(26, 19, 1, 2, C.k).rect(6, 18, 3, 1, C.k).rect(23, 18, 3, 1, C.k);
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 1: C.gold, 4: C.gold } });
  add("P2", "Keywing at the keys", "sitting behind a big keyboard, claws down on two keys that light gold, small key-wings raised behind him", l);
}
{ // P3 flying over a keyboard
  const l = both(new Layer(), wing([6, 8, 10], { y: 5 })).put(drake(1, [HEAD, BODY]));
  l.rows(["nn..nn", "o....o"], KP, 13, 16).rect(12, 16, 1, 2, C.k).rect(15, 16, 2, 1, C.k).rect(19, 16, 1, 2, C.k);
  l.put(note(), 3, 16).put(note(), 24, 16);
  keys(l, 0, 24, 6, 5, 7, 4, { lit: { 0: C.gold, 5: C.gold } });
  add("P3", "Keywing in flight", "flying over a keyboard, wings spread; a gold note drops from each wing onto the key below, which lights gold", l);
}
{ // P4 face close-up over the keys
  const l = new Layer().rows([
    "...oo..................oo...",
    "...ooo................ooo...",
    "....ooo..............ooo....",
    "....oonnnnnnnnnnnnnnnnoo....",
    "...nnnnnnnnnnnnnnnnnnnnnn...",
    "..nnnnnnnnnnnnnnnnnnnnnnnn..",
    ".nnnnnwwwwwnnnnnnwwwwwnnnnn.",
    ".nnnnwwwwwwwnnnnwwwwwwwnnnn.",
    ".nnnnwwwkkkwnnnnwkkkwwwnnnn.",
    ".nnnnwwwkkkwnnnnwkkkwwwnnnn.",
    ".nnnnwwwkkkwnnnnwkkkwwwnnnn.",
    ".nnnnnwwwwwnnnnnnwwwwwnnnnn.",
    ".nnnnnnnnnnnnnnnnnnnnnnnnnn.",
    "..nnnnnnnnykkyykkynnnnnnnn..",
    "..nnnnnnnnyyyyyyyynnnnnnnn..",
    "...nnnnnnnnyyyyyynnnnnnnn...",
    "....nnnnnnnnnnnnnnnnnnnn....",
  ], KP, 2, 1).outline();
  l.set(10, 9, C.white).set(19, 9, C.white);
  l.rows(["nnn...............nnn", "non...............non"], KP, 5, 18).rect(4, 18, 1, 2, C.k).rect(8, 18, 1, 2, C.k).rect(22, 18, 1, 2, C.k).rect(26, 18, 1, 2, C.k);
  keys(l, 0, 20, 6, 5, 11, 7);
  add("P4", "Keywing close-up", "just the face, drawn large, peeking over a keyboard with both claws on its edge; the simplest read at icon size", l);
}
{ // P5 wings raised in an arch
  const l = both(new Layer(), wing([9, 9, 9], { y: 12, rise: [-8, -5, -2] })).put(drake(9));
  l.put(note2(), 13, 0);
  add("P5", "Keywing, wings up", "wings thrown up: the keys step upward to each wing tip, like a fanfare, one gold note over his head", l);
}
{ // P6 falling notes land on his wings
  const lit = { 0: C.sky, 2: C.gold };
  const l = new Layer().put(wing([7, 9, 10], { y: 18, lit })).put(mirror(wing([7, 9, 10], { y: 18, lit: { 1: O } }))).put(drake(13, [HEAD, BODY, LEGS]));
  l.put(bar(6, C.sky), 0, 3).put(bar(9, C.gold), 8, 0).put(bar(4, O), 22, 6).put(bar(3, Y), 27, 0);
  add("P6", "Keywing catching notes", "the app's falling note bars come down onto his wing keys, which light in each bar's colour", l);
}
{ // P7 the original sketch
  const l = new Layer().rows(KEYWING.px, KEYWING.pal, 4, 6);
  l.put(note2(), 1, 0).put(note(), 26, 1);
  add("P7", "Keywing, original", "sketch #4 exactly as first drawn (24×24), for comparison", l);
}
{ // P8 hatchling
  const l = both(new Layer(), wing([5, 7, 8], { x: 0, y: 17, pitch: 3 }));
  l.put(new Layer().rows(["..nnyyyynn..", ".nnyyoyyynn.", ".nnyoyyoynn.", ".nnyyyyyynn.", "..nnn..nnn..", ".ooo....ooo."], KP, 10, 16).outline());
  l.put(new Layer().rows(FACE, KP, 6, 1).outline());
  l.put(note(), 0, 3).put(note(), 27, 5);
  add("P8", "Keywing hatchling", "a baby Keywing: big head and eyes, small body, two little key-wings out at the sides", l);
}


// ---- P9…P14: P2 (piano underneath, wings a little raised) + P3's feet and notes (Josh #1464) ----
// two feet under the body: green ankle, orange toes turned out; pose = [dxL, dyL, dxR, dyR] nudges
const feet = (y, [al = 0, bl = 0, ar = 0, br = 0] = []) => new Layer().rect(13 + al, y + bl, 2, 1, KP.n).rect(12 + al, y + 1 + bl, 3, 1, KP.o).rect(17 + ar, y + br, 2, 1, KP.n).rect(17 + ar, y + 1 + br, 3, 1, KP.o).outline();
const claws = l => { l.rows(["nnn..............nnn", "non..............non"], KP, 6, 19); l.rect(5, 19, 1, 2, C.k).rect(9, 19, 1, 2, C.k).rect(22, 19, 1, 2, C.k).rect(26, 19, 1, 2, C.k).rect(6, 18, 3, 1, C.k).rect(23, 18, 3, 1, C.k); return l; };
const p2 = (w, by = 3) => both(new Layer(), wing(w.lens || [5, 7], { x: 2, y: 6, pitch: 4, ...w })).put(drake(by, [HEAD, BODY]));

{ // P9 P2 as it was, plus the feet and a note each side
  const l = claws(p2({})).put(feet(18));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 1: C.gold, 4: C.gold } });
  l.put(note(), 0, 11).put(note(), 27, 11);
  add("P9", "P2 + feet + notes", "P2 unchanged (claws on two gold keys, wings as they were) with P3's little orange feet under him and a gold note beside each wing", l);
}
{ // P10 standing on the keys, notes dropping from the wings as in P3
  const l = p2({}).put(feet(19));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 2: C.gold, 3: C.gold } });
  l.put(feet(19));
  l.put(note(), 3, 13).put(note(), 24, 13);
  add("P10", "Standing on the keys", "no arms: he stands on the keyboard on his two feet, the keys under them lit gold; a note drops from each wing, as in P3", l);
}
{ // P11 wings higher, notes above
  const l = p2({ y: 4, rise: [-2, 0] }).put(feet(18, [-1, 0, 1, 0]));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 0: C.gold, 5: C.gold } });
  l.put(note(), 1, 14).put(note2(), 25, 13);
  add("P11", "Wings higher", "wing tips lifted higher, feet turned out, a note on the left and a double note on the right falling onto the outer keys", l);
}
{ // P12 bigger wings, three keys each
  const l = p2({ lens: [5, 7, 8], x: 0, y: 7, rise: [-3, -1, 0] }).put(feet(18));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 1: C.gold, 4: C.gold } });
  l.put(note(), 1, 13).put(note(), 26, 13);
  add("P12", "Bigger wings", "three keys in each wing instead of two, stepping up a little toward the tips; feet and side notes as in P10", l);
}
{ // P13 sitting on the piano, feet over the keys
  const l = p2({ y: 8 }, 5);
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 2: C.gold, 3: C.gold } });
  l.put(feet(21, [0, 0, 0, 0]));
  l.put(note2(), 1, 0).put(note(), 26, 1).put(note(), 3, 14).put(note(), 24, 14);
  add("P13", "Sitting on the piano", "lower in the frame, sitting on the keyboard's edge with his feet hanging over the keys; four notes, two up by his horns and two by the wings", l);
}
{ // P14 one foot tapping
  const l = p2({ y: 5, rise: [-1, 0] }).put(feet(18, [0, -1, 0, 1]));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 3: C.gold } });
  l.put(feet(18, [0, -1, 0, 1]));
  l.put(note(), 0, 12).put(note(), 4, 15).put(note2(), 25, 12);
  add("P14", "Tapping a key", "one foot lifted, the other down on a key that lights gold; notes in a little run on the left and a double note on the right", l);
}

// a clean beamed pair: two stems under a flat beam, a 2×2 head at the foot of each
const pair = (c = C.gold) => new Layer().rows([".ggggg", ".g...g", ".g...g", ".g...g", "gg..gg", "gg..gg"], { g: c }, 1, 1).outline();
{ // P15 = P14 with the bottom-right note redrawn (Josh #1465)
  const l = p2({ y: 5, rise: [-1, 0] }).put(feet(18, [0, -1, 0, 1]));
  keys(l, 0, 21, 6, 5, 10, 6, { lit: { 3: C.gold } });
  l.put(feet(18, [0, -1, 0, 1]));
  l.put(note(), 0, 12).put(note(), 4, 15).put(pair(), 24, 12);
  add("P15", "Tapping a key, clean notes", "P14 with only the note on the right redrawn as a clean beamed pair", l);
}

emit("piano", list, { "piano-icons-p2.png": s => +s.id.slice(1) >= 9 });
