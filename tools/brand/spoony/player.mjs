// Night Roll Retro Player icon candidates (P1-P27) built from the three strongest Spoony
// bards (B1, B6, B8) in bards.mjs. Writes player-icons.json/.png and P*-1024.png.
import { writeFileSync } from "node:fs";
import { SPECS, build } from "./bards.mjs";
import { sheet, ios } from "./png.mjs";

const DIR = new URL("./", import.meta.url);
const without = (id, ...drop) => SPECS[id].layers.filter((_, i) => !drop.includes(i));
const NOTE = [" gg", " g ", "gg ", "gg "];
// gold right-pointing play triangle: back edge at x0, rows y0..y0+2h, tip at x0+w-1
const play = (x0, y0, h, w, ch = "g") => {
  const lines = [];
  for (let i = 0; i <= 2 * h; i++) { const n = Math.max(1, Math.round((h - Math.abs(i - h) + 0.5) * w / (h + 1))); lines.push(ch.repeat(n)); }
  return [x0, y0, lines];
};
const PHONES = { b: "#7FA8F5", q: "#3F63B8" };

const out = [];
const icon = (id, line, base, pal, layers) => out.push({ id, name: "Spoony " + id, line, ...build({ ...SPECS[base].pal, ...pal }, layers) });

// P1: B1 with headphones worn over the cap (plume dropped so the band reads)
icon("P1", "Spoony (B1) in big blue headphones worn over his crimson cap, still strumming", "B1", PHONES, [
  ...without("B1", 2),
  [0, 1, [
    "                 ",
    "                 ",
    "        rrrr      ",
    "     rrrrrrrr    ",
    "     rrrrrrrrr   ",
    "     rrrrrrrrrr  ",
    "     hhhhhhhhhhh ",
  ]],
  [4, 2, [
    "   bbbbbb    ",
    " bb      bb  ",
    "b          b ",
    "b           b",
    "b           b",
    "b            b",
  ]],
  [4, 8, ["bbb", "bwb", "bbb", "qqq"]], [16, 8, ["bbb", "bwb", "bbb", "qqq"]],
]);

// P2: B6 with notes rising off the lute into the night sky, stars out
icon("P2", "Spoony (B6) in his nightcap serenading the moon, gold notes rising into a starry sky", "B6", {}, [
  ...SPECS.B6.layers,
  [20, 0, NOTE], [20, 9, NOTE], [9, 0, ["w"]], [22, 6, ["w"]], [1, 9, ["w"]],
]);

// P3: B8 with a big gold play triangle where his tall lute stood
icon("P3", "Spoony (B8) leaning on a big gold play button where his tall lute stood", "B8", {}, [
  ...without("B8", 4, 5),
  play(15, 5, 8, 9),
  [14, 15, ["ss"]],
]);

// P4: B8's tall lute with a play-shaped soundhole and a note floating off the headstock
icon("P4", "Spoony (B8) beside his tall lute, its soundhole cut as a play triangle, a note drifting up", "B8", {}, [
  ...without("B8", 4, 5),
  [15, 3, [
    "  g g  ",
    "  eee  ",
    "  eee  ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "   a   ",
    "  aaa  ",
    " aaaaa ",
    "aaaaaaa",
    "aawaaaa",
    "aawwaaa",
    "aawwwaa",
    "aawwaaa",
    "aawaaaa",
    " aaaaa ",
    "  aaa  ",
  ]],
  [20, 0, NOTE],
  [14, 15, ["ss"]],
]);

// P5: B6 with the moon swapped for a gold play triangle he sings up to
icon("P5", "Spoony (B6) in his nightcap singing up to a play-button moon", "B6", {}, [
  ...without("B6", 2),
  play(0, 0, 4, 5),
  [20, 9, NOTE],
]);

// ---- round 2: variants of P1 (Josh's favourite) ----
const P1L = out.find(s => s.id === "P1") && [
  ...without("B1", 2),
  [0, 1, ["", "", "        rrrr", "     rrrrrrrr", "     rrrrrrrrr", "     rrrrrrrrrr", "     hhhhhhhhhhh"]],
];
const BAND = ch => [4, 2, [
  `   ${ch.repeat(6)}`, ` ${ch}${ch}      ${ch}${ch}`, `${ch}          ${ch}`, `${ch}           ${ch}`, `${ch}           ${ch}`, `${ch}            ${ch}`,
]];
const CUPS = (c, d) => [[4, 8, [c + c + c, c + "w" + c, c + c + c, d + d + d]], [16, 8, [c + c + c, c + "w" + c, c + c + c, d + d + d]]];
const MOON_TR = [18, 0, ["ggg  ", "  gg ", "   gg", "   gg", "   gg", "  gg ", "ggg  "]];
const P1FULL = [...P1L, BAND("b"), ...CUPS("b", "q")];

icon("P6", "P1 plus a crescent moon in the top-right corner of the night sky", "B1", PHONES, [...P1FULL, MOON_TR]);
icon("P7", "P1 plus two gold notes rising off the lute", "B1", PHONES, [...P1FULL, [20, 13, NOTE], [0, 1, NOTE]]);
icon("P8", "P1 with the crescent moon top-right and a gold note rising off the lute", "B1", PHONES, [...P1FULL, MOON_TR, [20, 13, NOTE]]);

// P9: B4's navy cavalier hat (plume dropped: it fought the headband) + headphones + lute + moon
icon("P9", "B4's navy cavalier hat (plume dropped) under blue headphones, strumming, moon behind", "B1",
  { ...PHONES, h: "#2E4A8A", u: "#1F2D57", b: "#9CC0FF", q: "#5B8DEF" }, [
  ...without("B1", 2),
  [3, 2, ["      hhhhh", "     hhhhhhh", "     hhhhhhh", "     ggggggg", "hhhhhhhhhhhhhhhhh", "   uuuuuuuuuuu"]],
  [7, 1, ["  bbbbb", " b     b", "b       b", "b       b", "b       b"]],
  ...CUPS("b", "q"),
  MOON_TR,
]);

// P10: B6's nightcap, simplified (one stripe, white cuff), tip flopped left to a pompom,
// red headphones arcing above it with big cups, a note on the right
icon("P10", "B6's blue nightcap (tip flopped left, one stripe) under red headphones, strumming, a note", "B1",
  { c: "#3F63B8", b: "#7FA8F5", w: "#F3E7C4", r: "#E0243A", h: "#8E1426" }, [
  ...without("B1", 2),
  [1, 1, [
    "        ccc",
    "      cccccc",
    "wwwcccccccccc",
    "www   bbbbbbbb",
    "www   ccccccccc",
    "      ccccccccc",
    "     wwwwwwwwwww",
  ]],
  [8, 0, ["rrrrr"]], [7, 1, ["r     r"]], [6, 2, ["r       r"]], [5, 3, ["r         r"]],
  [4, 4, ["r            r", "r            r", "r            r", "r            r"]],
  [3, 8, ["rrrr", "rwrr", "rrrr", "hhhh"]], [16, 8, ["rrrr", "rrwr", "rrrr", "hhhh"]],
  [20, 13, NOTE],
]);

// P11: P1 recoloured: blue cap, red headphones, moon top-right, a note rising off the lute
icon("P11", "P1 recoloured: royal-blue cap under red headphones, moon top-right, a note rising", "B1",
  { r: "#3F63B8", h: "#1F2D57", b: "#E0243A", q: "#8E1426" }, [...P1FULL, MOON_TR, [20, 13, NOTE]]);

// ---- round 3: P8 with a striped nightcap whose tail comes out behind the headphones ----
const P8REST = l => [...without("B1", 2), l, BAND("b"), ...CUPS("b", "q"), MOON_TR, [20, 13, NOTE]];
const X = { x: "#F08A7A" };
icon("P12", "P8 with a striped red nightcap: tail out the top behind the band, flopping left to a pompom", "B1", { ...PHONES, ...X }, P8REST(
  [0, 0, [
    "       rrxr",
    "    xrrr rrx",
    "wwwrr",
    "www    rxrrxr",
    "www  rrxrrxrr",
    "     rxrrxrrxr",
    "     xrrxrrxrrr",
    "     hhhhhhhhhhh",
  ]]));
icon("P13", "P12 with a longer tail hanging down the left side to cheek height", "B1", { ...PHONES, ...X }, P8REST(
  [0, 0, [
    "     rrrxr",
    "   rrx   rrx",
    "  rx",
    "  rr    rxrrxr",
    "  xr   rrxrrxrr",
    "  rr  rxrrxrrxr",
    " www xrrxrrxrrr",
    " www hhhhhhhhhhh",
    " www",
  ]]));
icon("P14", "P12 with bold 2-px cream stripes, for 60 px", "B1", PHONES, P8REST(
  [0, 0, [
    "       rwwr",
    "    wrrw rrw",
    "wwwrw",
    "www    wwrrww",
    "www  rwwrrwwr",
    "     wwrrwwrrw",
    "     wrrwwrrwwr",
    "     hhhhhhhhhhh",
  ]]));

// ---- round 4: P15 = P12 above the headphone band (hat top, tail, pompom) + P13 below it.
// Rows 0-2 and P12's tail/pompom columns 0-4 come from P12; the rest is P13. The splice
// needs no seam fixes: both share the band, and P13's cone continues P12's under it.
{
  const a = out.find(s => s.id === "P12"), b = out.find(s => s.id === "P13");
  const g = b.px.map(r => [...r]);
  for (let y = 0; y < 3; y++) g[y] = [...a.px[y]];
  for (let y = 3; y < 10; y++) for (let x = 0; x < 5; x++) g[y][x] = a.px[y][x];
  const px = g.map(r => r.join(""));
  const pal = Object.fromEntries(Object.entries({ ...a.pal, ...b.pal }).filter(([k]) => px.join("").includes(k)));
  out.push({ id: "P15", name: "Spoony P15", line: "P12's hat top, tail and pompom above the headphone band; P13's hat stripes and everything below it", pal, px });
}

// ---- round 5: P15 with P5's nightcap tip (leans right, tail drops to a pompom) in place
// of the Santa-looking P12 tip, in three hat colours. The tail stops at the pompom left of
// the moon. Hat keys: r body, x stripe, h brim, P pompom.
{
  const base = out.find(s => s.id === "P15").px.map(r => [...r]);
  const clear = (x0, x1, y0, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) base[y][x] = "."; };
  clear(0, 16, 0, 1); clear(0, 4, 2, 2); clear(0, 3, 3, 6);
  const tip = { 0: [10, 13], 1: [8, 15], 2: [15, 16] };
  for (const [y, [a, b]] of Object.entries(tip)) for (let x = a; x <= b; x++) base[y][x] = (x + +y) % 3 === 0 ? "x" : "r";
  for (const [x, y] of [[16, 3], [17, 3], [16, 4], [17, 4]]) base[y][x] = "P";
  const add = [];
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (base[y][x] !== "." && base[y][x] !== "k")
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < 24 && Y < 24 && base[Y][X] === ".") add.push([X, Y]); }
  add.forEach(([x, y]) => base[y][x] = "k");
  const px = base.map(r => r.join(""));
  const p15 = out.find(s => s.id === "P15").pal;
  const mk = (id, line, hat) => {
    const pal = Object.fromEntries(Object.entries({ ...p15, ...hat }).filter(([k]) => px.join("").includes(k)));
    out.push({ id, name: "Spoony " + id, line, pal, px });
  };
  mk("P16", "P15 with P5's nightcap tip; hat in his tunic teal, lighter-teal stripes, cream pompom", { r: "#2B6F8F", x: "#5FB0CC", h: "#1D4C63", P: "#F3E7C4" });
  mk("P17", "P15 with P5's nightcap tip; hat in B6's blue, mid-blue stripes, cream pompom", { r: "#3F63B8", x: "#6A92E6", h: "#1F2D57", P: "#F3E7C4" });
  mk("P18", "P15 with P5's nightcap tip; red hat with gold stripes and a gold pompom, no cream", { r: "#D23A3A", x: "#E4C36A", h: "#8E1426", P: "#E4C36A" });
}

// ---- round 6: P19 = P17 with the tip and pompom removed; the hat ends under the band.
// Cells outside the band above the hat are taken back from P8, which had no tip.
{
  const p17 = out.find(s => s.id === "P17"), p8 = out.find(s => s.id === "P8").px;
  const g = p17.px.map(r => [...r]);
  const from8 = (x0, x1, y) => { for (let x = x0; x <= x1; x++) g[y][x] = p8[y][x]; };
  from8(0, 16, 0); from8(0, 16, 1); from8(13, 19, 2); from8(15, 19, 3); from8(16, 19, 4);
  const px = g.map(r => r.join(""));
  const pal = Object.fromEntries(Object.entries(p17.pal).filter(([k]) => px.join("").includes(k)));
  out.push({ id: "P19", name: "Spoony P19", line: "P17 with the tip and pompom removed: the blue striped hat ends cleanly under the headphone band", pal, px });
}

// ---- round 7: P20 = P17 with only the pompom removed; the tail ends in hat colour.
{
  const p17 = out.find(s => s.id === "P17"), p8 = out.find(s => s.id === "P8").px;
  const g = p17.px.map(r => [...r]);
  for (const [y, x0, x1] of [[3, 16, 19], [4, 16, 19], [5, 17, 19]]) for (let x = x0; x <= x1; x++) g[y][x] = p8[y][x];
  g[2][16] = "r"; g[3][16] = "k";
  const px = g.map(r => r.join(""));
  const pal = Object.fromEntries(Object.entries(p17.pal).filter(([k]) => px.join("").includes(k)));
  out.push({ id: "P20", name: "Spoony P20", line: "P17 with only the pompom removed: the striped tail ends cleanly in the hat blue", pal, px });
}

// ---- round 8: P20 with a sleeve to the picking hand (P21), strings (P22), lute tidy (P23).
{
  const p20 = out.find(s => s.id === "P20");
  const edit = (id, line, cells) => {
    const g = p20.px.map(r => [...r]);
    for (const [x, y, ch] of cells) g[y][x] = ch;
    const px = g.map(r => r.join(""));
    const pal = Object.fromEntries(Object.entries(p20.pal).filter(([k]) => px.join("").includes(k)));
    out.push({ id, name: "Spoony " + id, line, pal, px });
  };
  // sleeve from his right shoulder down across the lute body to the picking hand, dark edge outside
  const ARM = [[6, 13, "n"], [6, 14, "m"], [7, 14, "n"], [8, 14, "n"], [7, 15, "m"], [8, 15, "n"], [9, 15, "n"], [8, 16, "m"], [9, 16, "n"], [10, 16, "n"]];
  // one cream string from the hand down over the soundhole to a dark bridge
  const BODY_STR = [[8, 17, "w"], [7, 18, "w"], [6, 18, "w"], [5, 19, "w"], [4, 19, "w"], [3, 20, "e"], [4, 20, "e"]];
  // cream string along the neck's upper edge
  const NECK_STR_UNUSED = [[11, 14, "w"], [12, 14, "w"], [13, 13, "w"], [14, 13, "w"], [17, 12, "w"], [19, 11, "w"], [19, 10, "w"], [20, 10, "w"]];
  edit("P21", "P20 with a teal sleeve from his shoulder down to the picking hand", ARM);
  // the neck is a 1-px staircase, so a string on it replaces the neck (tried: it turns into a
  // cream stick); strings go over the body only
  edit("P22", "P21 plus a cream string over the lute body, from the hand across the soundhole to a dark bridge", [...ARM, ...BODY_STR]);
  // tidy: dark rosette on the soundhole's top and left (gold pegs tried: they read as a bar)
  edit("P23", "P22 plus a dark rosette ringing the soundhole's top and left", [...ARM, ...BODY_STR,
    [5, 16, "e"], [6, 16, "e"], [4, 17, "e"], [4, 18, "e"]]);
}

// ---- round 9: B4 (cavalier hat, plume, harp) with the fixed faces. The plume fills the
// top-right, so the moon sits just under it on the right edge and the note below that.
for (const [id, bid, what] of [["P24", "B4a", "eyes open, small smile"], ["P25", "B4b", "a clean wink and a smile"], ["P26", "B4c", "eyes closed, singing"], ["P27", "B4d", "eyes open, singing"]])
  icon(id, `Spoony (${bid}) in the navy cavalier hat with the white plume, plucking his harp, ${what}; moon and a note on the right`, bid, {},
    [...SPECS[bid].layers, [19, 8, ["ggg  ", "  gg ", "   gg", "   gg", "   gg", "  gg ", "ggg  "]], [20, 17, NOTE]]);

writeFileSync(new URL("player-icons.json", DIR), JSON.stringify(out, null, 1) + "\n");
sheet(out, new URL("player-icons.png", DIR).pathname);
for (const s of out) ios(s, new URL(s.id + "-1024.png", DIR).pathname);
console.log(out.map(s => s.id + "\n" + s.px.join("\n")).join("\n\n"));
