#!/usr/bin/env node
// tools/brand/chat/icons.mjs — NR Chat icon candidates C1…C8: all Halloo (sprites.json #14, the hooded
// ranger whose horn calls notes), redrawn on a 32×32 grid with speech bubbles for the chat app.
// Outputs (see ../piano/kit.mjs) go to docs/brand/mascots/: chat-icons.json/.png, chat/.
//   node tools/brand/chat/icons.mjs && node tools/brand/piano/html.mjs chat
import { Layer, C, N, read, note, emit } from "../piano/kit.mjs";

const HALLOO = read("sprites.json").find(s => s.name === "Halloo");
const HP = { ...HALLOO.pal, w: C.white, h: C.dgold, e: "#6E2F1B" }; // n hood, d dark leather, s skin, g gold, b blue; e = hood shadow
const BUST = [
  "......nnnnnn......",
  "....nnnnnnnnnn....",
  "...nnnnnnnnnnnn...",
  "..nnnneeeeeennnn..",
  "..nnnessssssennn..",
  "..nnessssssssenn..",
  "..nnesksssskseen..",
  "..nnesksssskseen..",
  "..nnessssssssenn..",
  "..nnnessssssennn..",
  "...nnneesseennn...",
  "..nnnnnneennnnnn..",
  ".nnnnnnnnnnnnnnnn.",
  "nnnnnnnnnnnnnnnnnn",
  "nnnnnnnnnnnnnnnnnn",
  "ddddddddgggddddddd",
  "nnnnnnnnnnnnnnnnnn",
  ".nnnnnnnnnnnnnnnn.",
];
const LEGS = ["...dddd....dddd...", "...dddd....dddd..."];
// hunting horn: mouthpiece at the left, bell flaring up to the right
const HORN = [
  "........hhh",
  ".......gggg",
  "......ggggh",
  "....gggghh.",
  "sggggghhh..",
  ".hhhhh.....",
];
const big = (rows, x, y, pal = HP) => { const l = new Layer(); rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== ".") l.rect(x + i * 2, y + j * 2, 2, 2, pal[ch]); })); return l; };
const halloo = (x, y, legs = true) => new Layer().rows(legs ? [...BUST, ...LEGS] : BUST, HP, x, y).outline();
const horn = (x, y) => new Layer().rows(HORN, HP, x, y).outline();
// speech bubble with a tail at the bottom (tail = x of the tail, dir = which way it leans)
function bubble(x, y, w, h, c, { tail = x + 3, dir = -1, dots = null, dotC = C.k, ts = 3 } = {}) {
  const l = new Layer().rect(x + 1, y, w - 2, h, c).rect(x, y + 1, w, h - 2, c);
  for (let i = 0; i < ts; i++) l.rect(tail + (dir < 0 ? 0 : i), y + h + i, ts - i, 1, c);
  l.outline();
  if (dots) { const n = dots, dw = 2, gap = Math.floor((w - n * dw) / (n + 1)); for (let i = 0; i < n; i++) l.rect(x + gap + i * (dw + gap) + (w - n * dw - (n + 1) * gap >> 1), y + (h >> 1) - 1, dw, 2, dotC); }
  return l;
}
const arcs = (l, x, y) => { [[0, 0], [1, 1], [1, 2], [0, 3]].forEach(([a, b]) => l.set(x + a, y + b, C.sky)); return l; };

const list = [];
const add = (id, name, line, l) => list.push({ id, name, line, ...l.encode() });

{ // C1 the original
  add("C1", "Halloo, original", "sketch #14 exactly as first drawn (24×24): the icon on the app now", new Layer().rows(HALLOO.px, HALLOO.pal, 4, 4));
}
{ // C2 redrawn, calling
  const l = halloo(2, 6).put(horn(14, 10));
  arcs(l, 26, 9); l.rect(30, 8, 1, 6, C.sky).set(29, 7, C.sky).set(29, 14, C.sky);
  l.put(note(), 21, 0);
  add("C2", "Halloo calling", "redrawn bigger: deeper hood, larger eyes, belt buckle, a proper flared horn at his lips, blue sound arcs and a gold note", l);
}
{ // C3 the horn blows a speech bubble
  const l = halloo(0, 11, false).put(horn(12, 15));
  l.put(bubble(13, 1, 18, 9, C.white, { tail: 20, dir: -1, dots: 3 }));
  add("C3", "Halloo's call is a message", "Halloo lower left, horn up; what comes out of the bell is a white speech bubble with three dots", l);
}
{ // C4 face close-up
  const l = big(BUST.slice(0, 12).map(r => r.slice(2, 16)), 0, 3).outline();
  l.put(big(HORN, 10, 18).outline());
  l.put(bubble(21, 2, 10, 7, C.white, { tail: 23, dir: -1, dots: 2 }));
  add("C4", "Halloo close-up", "the hood and face filling the icon, the horn across the corner, a small speech bubble above the bell", l);
}
{ // C5 Halloo inside a speech bubble
  const l = bubble(1, 1, 30, 23, C.white, { tail: 6, dir: -1, ts: 6 });
  l.put(new Layer().rows(BUST.slice(0, 15), HP, 4, 5).outline()).put(horn(17, 10));
  add("C5", "Halloo in a bubble", "a big white speech bubble with Halloo and his horn inside it: reads as a chat app first, the mascot second", l);
}
{ // C6 horn and bubble only
  const l = big(HORN, 1, 16).outline();
  l.put(bubble(11, 2, 20, 11, C.white, { tail: 16, dir: -1, dots: 3 }));
  arcs(l, 25, 18); arcs(l, 28, 17);
  add("C6", "The horn speaks", "no character: Halloo's gold horn, large, with a speech bubble rising from the bell", l);
}
{ // C7 a conversation
  const l = halloo(0, 13, false).put(horn(12, 17));
  l.put(bubble(1, 1, 14, 8, C.sky, { tail: 9, dir: 1, dots: 3, dotC: C.white }));
  l.put(bubble(17, 6, 14, 8, C.white, { tail: 26, dir: 1 })).put(note(), 21, 6);
  add("C7", "Call and answer", "two bubbles: Halloo's blue one going out, a white reply coming back with a gold note in it", l);
}
{ // C8 the original with a bubble
  const l = new Layer().rows(HALLOO.px.map(r => r.slice(0, 19)), HALLOO.pal, 0, 8);
  l.put(bubble(16, 2, 15, 9, C.white, { tail: 19, dir: -1, dots: 3 }));
  add("C8", "Original + bubble", "the smallest change: the original drawing, its blue sound marks swapped for a speech bubble", l);
}

// ---- C9…C16: Halloo is not human; his mouth IS the horn (Josh #1460) ----------------------
const R = HP.n, SK = HP.s, GD = HP.g, DG = C.dgold, LE = HP.d, SH = HP.e;
const disc = (l, cx, cy, r, c) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.3) l.set(x, y, c); return l; };
const bez = pts => t => { let p = pts.map(q => [...q]); while (p.length > 1) p = p.slice(1).map((q, i) => [p[i][0] + (q[0] - p[i][0]) * t, p[i][1] + (q[1] - p[i][1]) * t]); return p[0]; };
// the horn-snout: a tube along path(t), skin where it leaves the face, gold after, flaring into a bell with a cream rim
function snout(path, { r0 = 1, r1 = 3.5, skin = 0.18, flare = 3, rim = true } = {}) {
  const l = new Layer();
  for (let i = 0; i <= 200; i++) { const t = i / 200, [x, y] = path(t); disc(l, x, y, r0 + (r1 - r0) * t ** flare, t < skin ? SK : GD); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (l.g[y][x] === GD && !l.g[y + 1]?.[x]) l.g[y][x] = DG;
  if (rim) { const [x, y] = path(1), [a, b] = path(0.97), m = Math.hypot(x - a, y - b) || 1, dx = (x - a) / m, dy = (y - b) / m; for (let k = -r1 - 0.5; k <= r1 + 0.5; k += 0.25) l.set(Math.round(x + dx * 0.6 - dy * k), Math.round(y + dy * 0.6 + dx * k), C.cream); }
  return l.outline();
}
// eyes go on last (the snout's outline would cut them): eye() queues, add9() draws them over the finished layer
const pend = [];
const eyeNow = (l, x, y, r = 1.2) => { if (r < 1.6) l.rect(x - 1, y - 1, 2, 3, C.white).set(x, y, C.k); else { disc(l, x, y, r, C.white); l.rect(x, y, 2, 2, C.k); } return l; };
const eye = (_, x, y, r) => pend.push([x, y, r]);
const add9 = (id, name, line, l) => { pend.splice(0).forEach(e => eyeNow(l, ...e)); add(id, name, line, l); };

{ // C9 the original, taken at its word
  const b = new Layer();
  disc(b, 9, 10, 6, R); b.rect(3, 16, 14, 10, R).rect(2, 18, 16, 6, R).rect(2, 21, 16, 1, LE).rect(9, 21, 2, 1, GD).rect(5, 26, 3, 2, LE).rect(12, 26, 3, 2, LE);
  disc(b, 10, 11, 3.6, SK); b.outline(); eye(b, 8, 10, 1.2); eye(b, 12, 10, 1.2);
  const l = new Layer().put(b).put(snout(bez([[11, 13], [22, 17], [24, 9]]), { r1: 3.6 }));
  arcs(l, 21, 1); arcs(l, 24, 0); l.set(27, 2, C.sky).set(28, 3, C.sky).set(28, 4, C.sky);
  add9("C9", "Horn-mouth Halloo", "the original taken at its word: same cowl, belt and boots, but no mouth; his face runs straight out into a gold horn that curls up to a bell", l);
}
{ // C10 same creature, a message coming out
  const b = new Layer();
  disc(b, 8, 16, 6, R); b.rect(2, 22, 14, 7, R).rect(1, 24, 16, 4, R).rect(1, 26, 16, 1, LE).rect(4, 29, 3, 2, LE).rect(11, 29, 3, 2, LE);
  disc(b, 9, 17, 3.6, SK); b.outline(); eye(b, 7, 16, 1.2); eye(b, 11, 16, 1.2);
  const l = new Layer().put(b).put(snout(bez([[10, 19], [22, 24], [24, 15]]), { r1: 3.6 }));
  l.put(bubble(13, 1, 18, 8, C.white, { tail: 22, dir: 1, dots: 3 }));
  add9("C10", "Horn-mouth, speaking", "the same creature lower in the frame; a white speech bubble with three dots comes out of the bell", l);
}
{ // C11 long S-curve trumpet snout, tall thin body
  const b = new Layer();
  disc(b, 6, 7, 4.5, R); b.rect(4, 11, 5, 14, R).rect(3, 15, 7, 8, R).rect(3, 19, 7, 1, LE).rect(4, 25, 1, 5, LE).rect(8, 25, 1, 5, LE).rect(3, 30, 3, 1, LE).rect(8, 30, 3, 1, LE);
  b.rect(4, 1, 1, 2, R).rect(6, 0, 1, 3, R).rect(8, 1, 1, 2, R);
  disc(b, 7, 8, 2.6, SK); b.outline(); eye(b, 5, 6, 1.6); eye(b, 9, 6, 1.6);
  const l = new Layer().put(b).put(snout(bez([[8, 10], [14, 24], [20, 26], [24, 16], [26, 12]]), { r0: 1, r1: 4, flare: 4 }));
  l.put(note(), 19, 2).put(note(), 26, 0);
  add9("C11", "The long snout", "a tall thin creature with a tuft and stalk legs; the snout droops, swoops along the ground and rises to a big bell, notes coming out", l);
}
{ // C12 the snout loops once, like a french horn
  const b = new Layer();
  disc(b, 7, 9, 5.5, R); b.rect(2, 14, 11, 12, R).rect(1, 17, 13, 7, R).rect(1, 20, 13, 1, LE).rect(3, 26, 3, 2, LE).rect(9, 26, 3, 2, LE);
  disc(b, 8, 10, 3.2, SK); b.outline(); eye(b, 6, 9, 1.2); eye(b, 10, 9, 1.2);
  const loop = t => t < 0.2 ? [9 + t * 5 * 8, 12 + t * 5 * 3] : t < 0.8 ? (a => [20 + Math.sin(a) * 5 - 3, 20 - Math.cos(a) * 5])(Math.PI + (t - 0.2) / 0.6 * Math.PI * 2 - Math.PI * 0.9) : bez([[18.5, 15.2], [24, 14], [27, 7]])((t - 0.8) / 0.2);
  const l = new Layer().put(b).put(snout(loop, { r0: 1, r1: 3.6, flare: 5 }));
  arcs(l, 23, 0); arcs(l, 26, 0);
  add9("C12", "The curly snout", "the snout ties one full loop, like a French horn, before it flares into the bell", l);
}
{ // C13 head only, giant bell
  const b = new Layer();
  disc(b, 9, 13, 8.5, R); b.rect(6, 2, 2, 3, R).rect(10, 1, 2, 4, R);
  disc(b, 10, 14, 6, SK); b.outline(); eye(b, 7, 11, 2.2); eye(b, 13, 11, 2.2);
  const l = new Layer().put(b).put(snout(bez([[11, 17], [20, 30], [28, 24], [25, 14]]), { r0: 2, r1: 5.5, flare: 3 }));
  l.put(bubble(15, 1, 16, 7, C.white, { tail: 22, dir: 1, dots: 3 }));
  add9("C13", "Close-up", "just the head: big round eyes, a tuft, and the snout swinging under the chin to a giant bell with a speech bubble over it", l);
}
{ // C14 the bell faces you
  const b = new Layer();
  disc(b, 15.5, 14, 11, R); b.rect(7, 22, 17, 8, R).rect(5, 25, 21, 4, R).rect(10, 30, 4, 2, LE).rect(18, 30, 4, 2, LE);
  disc(b, 15.5, 15, 8.5, SK); b.outline(); eye(b, 11, 9, 2.2); eye(b, 20, 9, 2.2);
  const l = new Layer().put(b);
  const m = new Layer(); disc(m, 15.5, 18, 6.5, C.cream); disc(m, 15.5, 18, 5.5, GD); disc(m, 15.5, 18, 3.6, DG); disc(m, 15.5, 18, 2, "#2A1608"); m.outline(); l.put(m);
  [[4, 14], [3, 15], [3, 16], [4, 17], [1, 13], [0, 14], [0, 15], [0, 16], [1, 17]].forEach(([x, y]) => l.set(x, y, C.sky).set(31 - x, y, C.sky));
  add9("C14", "Bell-face", "front view: under two round eyes his whole mouth is the horn's bell, pointed straight at you, sound marks either side", l);
}
{ // C15 two of them, calling to each other
  const one = (flip) => { const b = new Layer(); disc(b, 6, 15, 4.5, R); b.rect(2, 19, 9, 8, R).rect(2, 23, 9, 1, LE).rect(3, 27, 2, 2, LE).rect(8, 27, 2, 2, LE); disc(b, 7, 16, 2.6, SK); b.outline(); b.put(snout(bez([[8, 18], [13, 21], [13, 13]]), { r0: 0.8, r1: 2.6 })); eyeNow(b, 5, 15); eyeNow(b, 9, 15); if (!flip) return b; const m = new Layer(); b.g.forEach((r, y) => r.forEach((c, x) => { if (c) m.set(N - 1 - x, y, c); })); return m; };
  const l = new Layer().put(one(false)).put(one(true));
  l.put(bubble(2, 1, 12, 7, C.sky, { tail: 9, dir: 1, dots: 3, dotC: C.white })).put(bubble(18, 3, 12, 7, C.white, { tail: 20, dir: -1, dots: 3 }));
  add9("C15", "Two Halloos", "a pair facing each other, horn-mouths raised, each with its own bubble: a chat", l);
}
{ // C16 no hood: a furry Seuss beast
  const b = new Layer();
  disc(b, 9, 13, 6, SK); b.rect(5, 18, 9, 9, SK).rect(4, 20, 11, 5, SK).rect(6, 27, 2, 3, SK).rect(11, 27, 2, 3, SK).rect(5, 30, 4, 1, LE).rect(10, 30, 4, 1, LE);
  b.rect(6, 4, 2, 4, R).rect(9, 3, 2, 5, R).rect(12, 5, 2, 3, R).rect(4, 6, 1, 2, R).rect(4, 20, 11, 2, R).rect(5, 19, 9, 1, R);
  for (let x = 4; x < 15; x += 2) b.set(x, 22, R);
  b.outline(); eye(b, 7, 11, 1.9); eye(b, 12, 11, 1.9);
  const l = new Layer().put(b).put(snout(bez([[10, 15], [16, 26], [26, 22], [24, 10]]), { r0: 1.4, r1: 4.2, flare: 3.5 }));
  l.put(bubble(16, 0, 15, 6, C.white, { tail: 22, dir: 1, dots: 3 }));
  add9("C16", "No hood", "furthest from human: bare cream beast with a rust tuft and ruff where the cowl was, the same horn-mouth and bubble", l);
}

// ---- C17…C24: the horn is his MOUTH and it is skin (Josh #1462) ----------------------------
const SS = "#C9976B", IN = "#7A4A30"; // skin shade, inside of the bell
// a skin horn growing out of the face: no outline where it meets face skin, darker underside, dark bell mouth
function mouthHorn(l, path, { r0 = 1.6, r1 = 4.2, flare = 6 } = {}) {
  const h = new Layer();
  for (let i = 0; i <= 240; i++) { const t = i / 240, [x, y] = path(t); disc(h, x, y, r0 + (r1 - r0) * t ** flare, SK); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (h.g[y][x] === SK && !h.g[y + 1]?.[x]) h.g[y][x] = SS;
  const [x, y] = path(1), [a, b] = path(0.96), m = Math.hypot(x - a, y - b) || 1, dx = (x - a) / m, dy = (y - b) / m;
  // the bell's open end: a skin rim around a dark oval, seen a little from the front
  const oval = (rk, rf, c) => { for (let k = -rk; k <= rk; k += 0.25) for (let f = -rf; f <= rf; f += 0.25) if ((k / rk) ** 2 + (f / rf) ** 2 <= 1) h.set(Math.round(x + dx * (f + 0.5) - dy * k), Math.round(y + dy * (f + 0.5) + dx * k), c); };
  oval(r1 + 0.6, 1.9, SK); oval(r1 - 0.6, 1.1, IN);
  const o = new Layer().put(h).outline();
  o.g.forEach((r, yy) => r.forEach((c, xx) => { if (c && !(c === C.k && !h.g[yy][xx] && l.g[yy][xx] === SK)) l.set(xx, yy, c); }));
  return l;
}
const nose = (l, x, y) => l.rect(x, y, 2, 1, SS);
// cowled body like C1's: head, robe, belt, boots; face patch with eyes high and a nose, leaving the low face for the mouth
function body(hx, hy, { hr = 6, fr = 4, robe = true } = {}) {
  const b = new Layer(); disc(b, hx, hy, hr, R);
  if (robe) { const y = Math.round(hy + hr); b.rect(hx - 6, y, 14, 10, R).rect(hx - 7, y + 2, 16, 6, R).rect(hx - 7, y + 5, 16, 1, LE).rect(hx, y + 5, 2, 1, GD).rect(hx - 4, y + 10, 3, 2, LE).rect(hx + 3, y + 10, 3, 2, LE); }
  disc(b, hx + 1, hy + 1, fr, SK); b.outline();
  eye(b, hx - 1, hy - 1); eye(b, hx + 3, hy - 1); nose(b, hx + 1, hy + 1);
  return b;
}

{ // C17 the original, recoloured only
  const pal = { ...HALLOO.pal, g: SK, h: SS, i: IN };
  const px = HALLOO.px.map((r, y) => [...r].map((ch, x) => ch !== "g" ? ch : y <= 5 && x === 17 ? "i" : (HALLOO.px[y + 1]?.[x] !== "g" && y >= 9) ? "h" : "g").join(""));
  add9("C17", "The original, one colour", "C1 pixel for pixel, with the horn in his skin colour and a dark bell: the picture Josh described", new Layer().rows(px, pal, 4, 4));
}
{ // C18 redrawn bigger, mouth low on the face
  const l = body(9, 9);
  mouthHorn(l, bez([[10.5, 13], [15, 20], [25, 19], [24, 9]]));
  arcs(l, 21, 1); arcs(l, 24, 0); l.set(27, 2, C.sky).set(28, 3, C.sky).set(28, 4, C.sky);
  add9("C18", "Horn-mouth, redrawn", "the original's pose, bigger: eyes and a small nose up high, and below them his mouth stretches out and curls up into a bell, all one skin", l);
}
{ // C19 with a message
  const l = body(8, 14, { hr: 6 });
  mouthHorn(l, bez([[9.5, 18], [14, 26], [25, 25], [24, 15]]));
  l.put(bubble(13, 1, 18, 8, C.white, { tail: 22, dir: 1, dots: 3 }));
  add9("C19", "Horn-mouth, speaking", "the same creature with a speech bubble coming out of the bell", l);
}
{ // C20 a straight megaphone mouth
  const l = body(8, 10, { hr: 6.5, fr: 4.5 });
  mouthHorn(l, bez([[10, 14.5], [18, 15], [25, 14]]), { r0: 1.6, r1: 6, flare: 1.8 });
  [[30, 11], [31, 12], [31, 13], [31, 14], [31, 15], [30, 16]].forEach(([x, y]) => l.set(x, y, C.sky));
  add9("C20", "Megaphone mouth", "his lips push straight out into a cone, like a megaphone: the plainest mouth read", l);
}
{ // C21 the long snout becomes a long mouth
  const b = new Layer();
  disc(b, 6, 7, 5, R); b.rect(4, 12, 5, 13, R).rect(3, 15, 7, 8, R).rect(3, 19, 7, 1, LE).rect(4, 25, 1, 5, LE).rect(8, 25, 1, 5, LE).rect(3, 30, 3, 1, LE).rect(8, 30, 3, 1, LE);
  b.rect(4, 0, 1, 3, R).rect(6, 0, 1, 2, R).rect(8, 0, 1, 3, R);
  disc(b, 7, 8, 3.6, SK); b.outline(); eye(b, 5, 6); eye(b, 9, 6); nose(b, 7, 8);
  mouthHorn(b, bez([[7.5, 10.5], [12, 26], [20, 27], [24, 16], [26, 12]]), { r0: 1.5, r1: 4.2, flare: 6 });
  b.put(note(), 19, 2).put(note(), 26, 0);
  add9("C21", "The long mouth", "tall thin creature with a tuft; the mouth droops off his chin, swoops low and rises to a big bell, notes coming out", b);
}
{ // C22 the mouth loops once
  const l = body(7, 8, { hr: 5.5, fr: 3.8 });
  const loop = t => t < 0.2 ? [8.5 + t * 5 * 7.5, 11.5 + t * 5 * 4] : t < 0.8 ? (a => [17 + Math.sin(a) * 5, 20 - Math.cos(a) * 5])(Math.PI + (t - 0.2) / 0.6 * Math.PI * 2 - Math.PI * 0.9) : bez([[18.5, 15.2], [24, 14], [27, 7]])((t - 0.8) / 0.2);
  mouthHorn(l, loop, { r0: 1.4, r1: 4, flare: 7 });
  arcs(l, 23, 0); arcs(l, 26, 0);
  add9("C22", "The curly mouth", "the mouth ties one loop, like a French horn, before it flares", l);
}
{ // C23 close-up
  const b = new Layer();
  disc(b, 9, 12, 8.5, R); b.rect(6, 1, 2, 3, R).rect(10, 0, 2, 4, R);
  disc(b, 10, 13, 6.5, SK); b.outline(); eye(b, 7, 9, 2.2); eye(b, 13, 9, 2.2); nose(b, 10, 13);
  mouthHorn(b, bez([[10.5, 17.5], [18, 31], [29, 25], [25, 15]]), { r0: 2.2, r1: 5.5, flare: 5 });
  b.put(bubble(15, 1, 16, 7, C.white, { tail: 22, dir: 1, dots: 3 }));
  add9("C23", "Close-up", "just the head: big eyes, a nose, and the whole lower face running out into a giant bell with a speech bubble over it", b);
}
{ // C24 the bell faces you
  const b = new Layer();
  disc(b, 15.5, 13, 11, R); b.rect(7, 21, 17, 9, R).rect(5, 25, 21, 4, R).rect(10, 30, 4, 2, LE).rect(18, 30, 4, 2, LE);
  disc(b, 15.5, 14, 8.5, SK); b.outline(); eye(b, 11, 8, 2.2); eye(b, 20, 8, 2.2);
  const l = new Layer().put(b); nose(l, 15, 11);
  const m = new Layer(); disc(m, 15.5, 19, 6.5, SK); disc(m, 15.5, 19.6, 5.6, SS); disc(m, 15.5, 19, 4.4, IN); disc(m, 15.5, 19, 2.2, "#3A1E12");
  mouthHorn(l, () => [15.5, 19], { r0: 6.5, r1: 6.5 }); l.put(m);
  [[4, 15], [3, 16], [3, 17], [4, 18], [1, 14], [0, 15], [0, 16], [0, 17], [1, 18]].forEach(([x, y]) => l.set(x, y, C.sky).set(31 - x, y, C.sky));
  add9("C24", "Bell-face", "front view: eyes, a nose, and under them a round open mouth that is the bell, in skin with a dark throat, pointed at you", l);
}
emit("chat", list, { "chat-icons-horn.png": s => +s.id.slice(1) >= 9 && +s.id.slice(1) <= 16, "chat-icons-mouth.png": s => +s.id.slice(1) >= 17 });
