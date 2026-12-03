#!/usr/bin/env node
// tools/brand/chat/icons.mjs — NR Chat icon candidates C1…C8: all Halloo (sprites.json #14, the hooded
// ranger whose horn calls notes), redrawn on a 32×32 grid with speech bubbles for the chat app.
// Outputs (see ../piano/kit.mjs) go to docs/brand/mascots/: chat-icons.json/.png, chat/.
//   node tools/brand/chat/icons.mjs && node tools/brand/piano/html.mjs chat
import { Layer, C, read, note, emit } from "../piano/kit.mjs";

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
emit("chat", list);
