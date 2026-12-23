#!/usr/bin/env node
// tools/brand/drums/round2.mjs — round 2 of the drums mascot (Josh #2065 picked D2, the octopus): D2a…D2d, a grumpy,
// theatrical octopus drummer. The mood of a stage villain, our own design (no game's octopus: no purple, no beak
// mouth, its own props). Family rules in docs/brand/mascots/new-apps.md; outputs in docs/brand/mascots/drums/round2/.
//   node tools/brand/drums/round2.mjs
import { Layer, C, emit, segs, ell, lit, line, path, stick } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
const mx = x => 31 - x;
// mirror a point list about the centre line
const flip = pts => pts.map(([x, y]) => [mx(x), y]);

// the grumpy face: 4-wide white eyes, 2×2 pupils looking in, brows slanting down to the middle, a frown.
// lid: brows sit one row lower, half-closing the eyes (scorn instead of anger)
function face(l, ey, my, { lid = false, glint = true, brow = C.k } = {}) {
  for (const s of [1, -1]) {
    const X = x => (s > 0 ? x : mx(x));
    l.rect(Math.min(X(10), X(13)), ey, 4, 3, C.white);
    l.rect(Math.min(X(12), X(13)), ey + 1, 2, 2, C.k);
    if (glint) l.set(X(12), ey + 1, C.white);
    const b = lid ? [[9, ey], [10, ey], [11, ey], [12, ey], [13, ey]] : [[9, ey - 1], [10, ey - 1], [11, ey], [12, ey], [13, ey + 1]];
    b.forEach(([x, y]) => l.set(X(x), y, brow));
    if (!lid) [[9, ey - 2], [10, ey - 2], [11, ey - 1], [12, ey - 1], [13, ey]].forEach(([x, y]) => l.set(X(x), y, brow));
  }
  [[13, my + 1], [14, my], [15, my], [16, my], [17, my], [18, my + 1]].forEach(([x, y]) => l.set(x, y, C.k));
  return l;
}
// a curled arm tip: the arm path then a 1-px hook
const curl = (l, pts, c) => path(l, pts, c, 2);

{ // D2a coral octopus at the snare: two sticks up, two striking, four arms curled under the drum
  const B = "#E36F5A", S = "#A8443A", L = "#F5A48F";
  const back = new Layer();
  for (const pts of [[[9, 24], [6, 28], [3, 28], [2, 26]], [[13, 25], [12, 29], [9, 30]]]) { curl(back, pts, S); curl(back, flip(pts), S); }
  back.outline();
  const drum = new Layer();
  ell(drum, 15.5, 27, 9.5, 2, C.dred);
  drum.rect(6, 20, 20, 7, C.red);
  for (const x of [8, 13, 18, 23]) drum.rect(x, 22, 1, 3, C.grey);
  drum.rect(6, 25, 20, 1, C.grey);
  ell(drum, 15.5, 20, 9.5, 2, C.cream);
  drum.rect(6, 21, 20, 1, C.grey);
  drum.outline();
  const body = new Layer();
  // raised arms (sticks up) and striking arms
  const up = [[9, 12], [5, 13], [3, 10], [3, 6]], hit = [[9, 14], [6, 16], [5, 18]];
  for (const pts of [up, hit]) { path(body, pts, B); path(body, flip(pts), B); }
  ell(body, 15.5, 8.5, 8.5, 7, lit(B, S, L));
  body.rect(10, 14, 12, 2, B);
  body.outline();
  face(body, 7, 12);
  const l = new Layer().put(back).put(drum).put(body);
  stick(l, 3, 5, 1, 0); stick(l, 28, 5, 29, 0);
  stick(l, 6, 18, 10, 19); stick(l, 25, 18, 20, 19);
  add("D2a", "Grump at the snare", "a coral octopus scowling over a red snare: two sticks raised, two striking the head, four arms curled underneath", l);
}
{ // D2b teal diva in a tilted top hat, lids half shut, one stick flourished high, over a bass drum
  const B = "#3FA9A0", S = "#25706A", L = "#8FDCD2";
  const l = new Layer();
  const back = new Layer();
  for (const pts of [[[8, 25], [4, 28], [2, 26]], [[12, 27], [11, 30], [8, 30]]]) { curl(back, pts, S); curl(back, flip(pts), S); }
  back.outline();
  const drum = new Layer();
  ell(drum, 15.5, 23, 8, 7, C.red);
  ell(drum, 15.5, 23, 6, 5.2, C.cream);
  // gold star on the front head
  segs(drum, { o: C.gold }, [[20, 15, "oo"], [21, 13, "oooooo"], [22, 14, "oooo"], [23, 14, "o..o"]]);
  drum.outline();
  const body = new Layer();
  const flourish = [[9, 12], [5, 11], [4, 8], [5, 5]], low = [[22, 13], [26, 15], [27, 18]], side = [[9, 15], [5, 17], [4, 20]], side2 = flip([[9, 15], [6, 19], [7, 21]]);
  for (const pts of [flourish, low, side, side2]) path(body, pts, B);
  ell(body, 15.5, 10, 8, 6.5, lit(B, S, L));
  body.rect(10, 15, 12, 2, B);
  body.outline();
  face(body, 9, 13, { lid: true });
  // top hat, tilted onto the right of the head
  const hat = new Layer();
  segs(hat, { h: "#262A3A", H: "#4F5570", g: C.gold }, [[0, 16, "Hhhhhhh"], [1, 16, "Hhhhhhh"], [2, 16, "Hhhhhhh"], [3, 16, "ggggggg"], [4, 13, "hhhhhhhhhhhhh"]]);
  hat.outline();
  l.put(back).put(drum).put(body).put(hat);
  stick(l, 5, 4, 7, 0); stick(l, 4, 20, 1, 22); stick(l, 27, 19, 29, 22); stick(l, 7, 22, 10, 24);
  add("D2b", "The diva", "a teal octopus in a tilted top hat, lids half shut in scorn, one stick flourished high over a bass drum with a gold star", l);
}
{ // D2c gold-orange octopus mid-solo: gritted teeth, a crash cymbal each side, sparks and motion arcs
  const B = "#E8954A", S = "#A8622A", L = "#F6C48E";
  const l = new Layer();
  const kit = new Layer();
  // cymbals on stands
  for (const s of [0, 1]) {
    const X = x => (s ? mx(x) : x);
    line(kit, X(4), 11, X(4), 27, C.grey);
    ell(kit, X(4), 10, 4, 1.6, (x, y) => (y > 10 ? C.dgold : C.gold));
  }
  // snare and two toms
  kit.rect(8, 22, 16, 6, C.red).rect(8, 21, 16, 1, C.cream).rect(8, 27, 16, 1, C.dred);
  kit.rect(10, 24, 1, 2, C.grey).rect(21, 24, 1, 2, C.grey).rect(15, 24, 2, 2, C.grey);
  kit.outline();
  // the lower arms stand behind the kit, feet out under it
  const legs = new Layer();
  for (const pts of [[[10, 16], [7, 21], [6, 27], [3, 29]], [[13, 17], [12, 29], [10, 30]]]) { path(legs, pts, S); path(legs, flip(pts), S); }
  legs.outline();
  const body = new Layer();
  for (const pts of [[[9, 13], [6, 12], [5, 8]], [[10, 15], [7, 17], [7, 20]]]) { path(body, pts, B); path(body, flip(pts), B); }
  ell(body, 15.5, 9, 8.5, 7.5, lit(B, S, L));
  body.rect(9, 15, 14, 2, B);
  body.outline();
  face(body, 7, 12, { glint: false });
  // gritted teeth instead of the frown
  body.rect(12, 12, 8, 3, C.k).rect(13, 13, 6, 1, C.white).set(15, 13, C.grey).set(17, 13, C.grey);
  l.put(legs).put(kit).put(body);
  stick(l, 5, 7, 3, 3); stick(l, 26, 7, 28, 3); stick(l, 8, 20, 11, 20); stick(l, 23, 20, 20, 20);
  // sweat drop, sparks off the cymbals, motion arcs
  l.set(25, 3, C.sky).rect(25, 4, 2, 1, C.sky);
  for (const [x, y] of [[0, 6], [2, 5], [31, 6], [29, 5]]) l.set(x, y, C.gold);
  l.set(1, 1, C.sky).set(0, 2, C.sky).set(30, 1, C.sky).set(31, 2, C.sky);
  add("D2c", "Solo fury", "an orange octopus mid-solo, teeth gritted and sweating, crash cymbals either side ringing with sparks, sticks everywhere", l);
}
{ // D2d navy maestro: monocle, red bow tie, a raised baton-stick, playing a copper kettle drum
  const B = "#4F6BC8", S = "#34479A", L = "#8CA2E8";
  const l = new Layer();
  const back = new Layer();
  for (const pts of [[[9, 22], [4, 25], [2, 29]], [[22, 22], [27, 25], [29, 29]]]) curl(back, pts, S);
  back.outline();
  const drum = new Layer();
  // timpani: copper bowl on legs, cream head
  ell(drum, 15.5, 21, 10, 7, (x, y, u, v) => (y < 21 ? null : u + v > 0.6 ? "#8A4E24" : "#C07A40"));
  drum.rect(5, 19, 22, 2, C.cream).rect(5, 21, 22, 1, C.grey);
  line(drum, 9, 27, 7, 30, C.grey); line(drum, 22, 27, 24, 30, C.grey);
  drum.outline();
  const body = new Layer();
  for (const pts of [[[22, 11], [26, 9], [27, 5]], [[9, 14], [5, 15], [4, 18]], [[11, 16], [9, 18]], flip([[11, 16], [9, 18]])]) path(body, pts, B);
  ell(body, 15.5, 9, 8.5, 7.5, lit(B, S, L));
  body.rect(9, 15, 14, 3, B);
  body.outline();
  face(body, 7, 12, { brow: "#C7D0E8" });
  // monocle over the right eye: gold ring, chain down the cheek
  for (const [x, y] of [[17, 6], [18, 6], [19, 6], [20, 6], [21, 7], [21, 8], [21, 9], [20, 10], [19, 10], [18, 10], [17, 10], [16, 9], [16, 8], [16, 7]]) body.set(x, y, C.gold);
  body.set(22, 11, C.gold).set(22, 12, C.gold);
  // red bow tie
  segs(body, { r: C.red, R: C.dred }, [[15, 12, "rr..rr"], [16, 12, "rrRRrr"], [17, 12, "rr..rr"]]);
  l.put(back).put(drum).put(body);
  stick(l, 27, 4, 29, 0); stick(l, 4, 18, 6, 19); stick(l, 9, 18, 12, 19); stick(l, 22, 18, 19, 19);
  add("D2d", "The maestro", "a navy octopus with a gold monocle and red bow tie, glaring over a copper kettle drum, one stick raised like a baton", l);
}

emit("drums/round2", "Drums mascots, round 2", "Round 2 of D2, the octopus drummer (Josh #2065): grumpy and theatrical, our own design.", list, "../../new-apps.md");
