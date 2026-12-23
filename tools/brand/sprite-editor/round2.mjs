#!/usr/bin/env node
// tools/brand/sprite-editor/round2.mjs — round 2 of the sprite editor mascot (Josh #2065 picked S1, the chameleon):
// S1a…S1d, a chameleon that changes colour, with a pixel brush or its tongue as the tool. Family rules in
// docs/brand/mascots/new-apps.md; outputs in docs/brand/mascots/sprite-editor/round2/.
//   node tools/brand/sprite-editor/round2.mjs
import { Layer, C, emit, segs, ell, line, path } from "../new-apps-kit.mjs";

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });
const PINK = "#E0709A", ORANGE = "#D86B3B", G = C.green, DG = "#2B8F6B", LG = "#7FD36B";
const swatch = (l, x, y, w, c) => l.rect(x - 1, y - 1, w + 2, w + 2, C.k).rect(x, y, w, w, c);

// side-on chameleon facing right. skin(x, y) colours the body, head and tail; legs and the casque follow it.
// tail: a spiral point list from the rump. Returns the outlined layer; the eye is drawn on top by eye().
// keep(x, y) false leaves that pixel out (S1d's half-drawn tail end).
function chameleon(skin, { dx = 0, dy = 0, tail, keep = () => true } = {}) {
  const m = new Layer();
  const at = (x, y) => skin(x + dx, y + dy);
  path(m, tail || [[7, 17], [4, 19], [2, 22], [2, 26], [4, 28], [7, 28], [8, 26], [6, 25]], "t", 2);
  path(m, [[10, 19], [9, 23]], "t", 2); path(m, [[19, 19], [20, 23]], "t", 2);
  ell(m, 14, 16, 8, 5.5, "t");
  for (let x = 8; x <= 20; x += 3) m.set(x, 10, "t");
  ell(m, 23, 15.5, 4.5, 4, "t");
  segs(m, { t: "t" }, [[9, 20, "tt"], [10, 19, "tttt"], [11, 19, "ttttt"]]);
  m.rect(26, 15, 3, 2, "t");
  const l = new Layer();
  m.g.forEach((r, y) => r.forEach((c, x) => { if (c && keep(x, y)) l.set(x + dx, y + dy, at(x, y)); }));
  // grip toes
  if (keep(9, 23)) l.rect(8 + dx, 23 + dy, 3, 1, at(9, 23));
  l.rect(19 + dx, 23 + dy, 3, 1, at(20, 23));
  l.outline();
  line(l, 23 + dx, 18 + dy, 27 + dx, 17 + dy, C.k);
  return l;
}
// the turret eye: a ring of skin shade round a gold iris and a pupil looking ahead
const eye = (l, x, y, ring) => l.rect(x - 1, y - 1, 4, 4, ring).rect(x, y, 2, 2, C.gold).set(x + 1, y, C.k).set(x, y - 2, C.k).set(x + 1, y - 2, C.k).set(x - 2, y, C.k).set(x - 2, y + 1, C.k);
const branch = l => l.rect(0, 24, 32, 2, C.wood).rect(0, 26, 32, 1, "#6B4426").set(27, 23, LG).set(28, 22, LG).set(29, 22, LG);

{ // S1a mid-change: colour bands sweep from head to tail; the tongue reaches up for a gold pixel
  const bands = [PINK, ORANGE, C.gold, LG, G];
  const skin = (x, y) => bands[Math.max(0, Math.min(4, Math.floor((x + (y >> 2) - 4) * 5 / 17)))];
  const l = new Layer(); branch(l); l.outline();
  l.put(chameleon(skin));
  eye(l, 23, 13, DG);
  path(l, [[28, 16], [30, 14], [30, 10]], PINK, 1);
  swatch(l, 29, 7, 2, C.gold);
  add("S1a", "Mid-change", "a chameleon caught changing colour: bands of pink, orange, gold and green sweep from tail to head; its tongue reaches up for a gold pixel", l);
}
{ // S1b painter: a pixel brush in its curled tail, the body a grid of pixels where the brush has been
  const cells = [C.sky, PINK, C.gold, C.lilac];
  const skin = (x, y) => (x <= 15 ? cells[((x >> 1) + (y >> 1)) % 2 + ((x >> 3) & 1) * 2] : G);
  const tail = [[7, 16], [4, 14], [3, 10], [4, 7], [7, 6], [9, 8], [8, 10], [6, 10]];
  const l = new Layer(); branch(l); l.outline();
  const c = chameleon(skin, { tail });
  l.put(c);
  eye(l, 23, 13, DG);
  // brush held in the tail's curl: handle up-left, a square gold tip, two dropped pixels
  const br = new Layer(); line(br, 8, 7, 11, 4, C.wood); br.rect(12, 3, 1, 1, C.grey).rect(12, 1, 3, 2, C.gold).rect(13, 3, 2, 1, C.gold); br.outline(); l.put(br);
  swatch(l, 18, 2, 1, C.sky); swatch(l, 20, 6, 1, PINK);
  add("S1b", "The painter", "a chameleon holding a pixel brush in its curled tail; the half of it the brush has painted is a grid of colour pixels", l);
}
{ // S1c on the palette: standing on an artist's palette, each foot over a paint, its body matching
  const skin = (x, y) => (x < 11 ? C.sky : x < 17 ? C.gold : PINK);
  const l = new Layer();
  // palette: cream kidney with a thumb hole and paint dots
  ell(l, 15.5, 27, 15, 4, C.cream);
  l.rect(24, 28, 3, 2, null);
  l.outline();
  for (const [x, c] of [[3, C.sky], [8, C.red], [14, C.gold], [20, PINK]]) l.rect(x, 28, 3, 2, c);
  const c = chameleon(skin, { dy: 1, tail: [[7, 17], [4, 19], [2, 21], [1, 19], [2, 17]] });
  l.put(c);
  eye(l, 23, 14, "#B04A78");
  add("S1c", "On the palette", "a chameleon standing on an artist's palette, turning the colour of the paints under it: sky at the tail, gold at the middle, pink at the head", l);
}
{ // S1d half-drawn: the head end is a finished chameleon, the tail end still loose pixels on the grid
  const blocks = [C.sky, PINK, C.gold, LG, C.lilac, ORANGE];
  const loose = (x, y) => x % 3 !== 2 && y % 3 !== 2 && (x > 6 || (x + y) % 6 < 4);
  const skin = (x, y) => (x >= 14 ? G : blocks[(Math.floor(x / 3) + Math.floor(y / 3) * 2) % blocks.length]);
  const l = new Layer();
  l.rect(14, 24, 18, 2, C.wood).rect(14, 26, 18, 1, "#6B4426").outline();
  l.put(chameleon(skin, { keep: (x, y) => x >= 14 || loose(x, y) }));
  eye(l, 23, 13, DG);
  // the tongue holds a pixel cursor, pointing at the next square to draw
  path(l, [[28, 16], [30, 14], [30, 11]], PINK, 1);
  const cur = new Layer();
  segs(cur, { w: C.white }, [[3, 25, "w"], [4, 25, "ww"], [5, 25, "www"], [6, 25, "wwww"], [7, 25, "ww"], [8, 26, "w"]]);
  cur.outline();
  l.put(cur);
  add("S1d", "Half-drawn", "a chameleon still being drawn: its head end finished in green, its tail end loose colour pixels on the grid; its tongue holds the pixel cursor", l);
}

emit("sprite-editor/round2", "Sprite editor mascots, round 2", "Round 2 of S1, the chameleon (Josh #2065): it changes colour.", list, "../../new-apps.md");
