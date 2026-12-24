// The page reads as a musician writes it (to-do #2939): triplets are triplets, a beamed note has neither a flag nor a
// second stem, a system is closed by a bar line and a staff's name stands clear of the notes. Drawn with the real
// VexFlow on a context that writes down what it is told. Made-up music only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createApp } from "./harness.mjs";

const { cases } = JSON.parse(readFileSync(new URL("./fixtures/triplets.json", import.meta.url), "utf8"));
const vex = createRequire(import.meta.url)("../vendor/vexflow.js");
const open = async (parts, ts = [4, 4], names = []) => {
  const a = await createApp({ storage: { "ff1roll-mode": "learning" }, vex, ...(process.env.NR_TREE ? { root: process.env.NR_TREE } : {}) });
  a.run(`song = {ppq: 480, timesig: ${JSON.stringify(ts)}, keysig: null, tempos: [{tick: 0, usq: 500000, sec: 0}], source: {timesigs: [], keysigs: []},
      tracks: ${JSON.stringify(parts.map((p, i) => ({ name: names[i] || "part " + (i + 1), notes: p.map(([t, d, p]) => ({ t, d, p, v: 90 })) })))}};
    songKey = "midi/test.mid"; playCursor = 0; playing = false; playRate = 1; viewMode = "score";
    trackState = song.tracks.map(() => ({muted: false, solo: false}));
    rollnotes = deriveNoteTypes([{b1: 1, q1: 1, text: "timesig: ${ts.join("/")}"}]).map(resolveNote); keyRegions = []; previewSf = null; multiSel = [];
    finalizeNotes(); computeSongEnd();`);
  return a;
};
const read = st => st.measures.map(bar => bar.map((e, i) => {
  const s = (e.tieFrom ? "~" : "") + (e.rest ? "r" : "") + e.dur + ".".repeat(e.dots);
  return (e.tup && (!i || bar[i - 1].tup !== e.tup) ? "(" : "") + s + (e.tup && (i === bar.length - 1 || bar[i + 1].tup !== e.tup) ? ")" : "");
}).join(" ")).join(" | ");

for (const c of cases) test("reads: " + c.name, async () => {
  const a = await open(c.parts, c.ts);
  assert.deepEqual([...a.run(`buildScoreModelFor(null)`).staves].map(read), c.read);
});

// A drawing context that keeps groups (stem, beam), glyph fills, lines and words.
function recorder() {
  const seen = { stems: [], beams: 0, words: [], rects: [], flags: 0 };
  let group = "";
  const ctx = new Proxy(seen, { get(_, k) {
    if (k === "seen") return seen;
    if (k === "openGroup") return cls => { group = cls; if (cls === "beam") seen.beams++; };
    if (k === "closeGroup") return () => { group = ""; };
    if (k === "moveTo") return x => { if (group === "stem") seen.stems.push(x); return ctx; };
    if (k === "fillText") return (t, x, y) => { seen.words.push([t, x, y]); return ctx; };
    if (k === "fillRect") return (x, y, w, h) => { seen.rects.push([x, y, w, h]); return ctx; };
    if (k === "measureText") return t => ({ width: String(t).length * 6, height: 9 });
    return () => ctx;
  } });
  return ctx;
}
// Flags VexFlow really renders, counted where it renders them.
const flags = { n: 0 }, F = vex.Flow, draw = F.Glyph.prototype.render;
F.Glyph.prototype.render = function (...args) { if (/^flag/.test(this.code)) flags.n++; return draw.apply(this, args); };
const engrave = (a, mi, opts = "{}") => {
  flags.n = 0;
  const ctx = recorder();
  a.run(`globalThis.__draw = (ctx, model) => engraveMeasure(ctx, ${mi}, 0, 0, 700, {ink: "#000", model, ...${opts}})`);
  const r = a.run(`__draw`)(ctx, a.run(`buildScoreModelFor(null)`));
  return { ...ctx.seen, flags: flags.n, r };
};
const stemsAt = s => { const m = new Map(); for (const x of s.stems) m.set(Math.round(x), (m.get(Math.round(x)) || 0) + 1); return [...m.values()]; };

test("a beamed note has no flag and one stem", async () => {
  // the shapes the review saw: high-low-low-high runs, whose beam turns some of the stems around
  const tune = [72, 67, 63, 67, 77, 67, 72, 67, 84, 60, 60, 60, 77, 76, 77, 80].map((p, i) => [i * 120, 120, p]);
  const s = engrave(await open([tune]), 0);
  assert.equal(s.beams, 4);
  assert.equal(s.flags, 0);
  assert.deepEqual(stemsAt(s), Array(16).fill(1), "sixteen notes, one stem each");
});

test("a note alone keeps its flag, a triplet with a rest in the middle keeps two", async () => {
  const straight = engrave(await open([[[0, 240, 72], [480, 480, 72], [960, 960, 72]]]), 0);
  assert.deepEqual([straight.beams, straight.flags], [0, 1]);
  const trip = engrave(await open([cases[1].parts[0]]), 0);
  assert.deepEqual([trip.beams, trip.flags], [3, 2]);
});

test("beams and brackets: by the beat, a rest ends a beam, a bracket where one beam does not hold the triplet", async () => {
  const a = await open(cases[1].parts), groups = a.run(`(() => { const m = buildScoreModelFor(null); return JSON.stringify(scoreGroups(m.staves[0].measures[0], 0, 480, [4, 4])); })()`);
  assert.deepEqual(JSON.parse(groups), { beams: [[0, 1, 2], [7, 8], [9, 10]], tuplets: [{ idx: [0, 1, 2], bracket: false }, { idx: [3, 4, 5], bracket: true }, { idx: [6, 7, 8], bracket: true }, { idx: [9, 10, 11], bracket: true }] });
  const mixed = await open(cases[2].parts); // six sixteenths in two triplets, then a triplet and a straight eighth
  assert.deepEqual(JSON.parse(mixed.run(`JSON.stringify(scoreGroups(buildScoreModelFor(null).staves[0].measures[0], 0, 480, [4, 4]))`)),
    { beams: [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9]], tuplets: [{ idx: [0, 1, 2], bracket: false }, { idx: [3, 4, 5], bracket: false }, { idx: [6, 7, 8], bracket: true }] });
  const six = await open([Array.from({ length: 6 }, (_, i) => [i * 240, 240, 72])], [6, 8]);
  assert.deepEqual(JSON.parse(six.run(`JSON.stringify(scoreGroups(buildScoreModelFor(null).staves[0].measures[0], 0, 480, [6, 8]).beams)`)), [[0, 1, 2], [3, 4, 5]]);
});

test("two sixteenth triplets under one beam: the second beam opens between them", async () => {
  const a = await open([Array.from({ length: 6 }, (_, i) => [i * 80, 80, 72])]);
  a.run(`globalThis.__broke = []; const put = VF.Beam.prototype.breakSecondaryAt; VF.Beam.prototype.breakSecondaryAt = function (at) { __broke.push(...at); return put.call(this, at); };`);
  engrave(a, 0);
  assert.deepEqual([...a.run(`__broke`)], [2]);
});

test("a triplet's thirds stand under the notes they sound with", async () => {
  const a = await open([cases[0].parts[0], [[0, 480, 48], [480, 480, 50], [960, 480, 52], [1440, 480, 53]]]);
  const { r } = engrave(a, 0), xs = r.geo.filter(g => g.ti === 0).map(g => g.tick);
  assert.deepEqual([...xs], Array.from({ length: 12 }, (_, i) => i * 160));
  const x = (ti, tick) => r.timeMap.find(m => m.tick === tick).x;
  assert.ok(x(1, 480) > x(0, 320) && x(1, 480) < x(0, 640));
});

test("the bar line that closes a system is on the paper, in every staff", async () => {
  const a = await open([[[0, 7680, 72]], [[0, 7680, 48]]]);
  const lines = engrave(a, 1).rects.filter(([x, , w, h]) => w <= 1 && h > 38 && x >= 698);
  assert.equal(lines.length, 2);
  const over = Math.max(...lines.map(([x, , w]) => x + w)) - 700; // how far the line stands past its bar's own width
  for (const paper of ["letter", "a4"]) {
    const l = a.run(`scorePageLayout(buildScoreModelFor(null), 480, "${paper}")`);
    assert.ok(l.measureW * l.measuresPerSystem + a.run(`SCORE_INTRO_W`) + over <= l.svgW, paper);
  }
});

test("a staff's name stands left of every note of its system; a long one is cut at a word", async () => {
  const a = await open([[[0, 480, 56]], [[0, 1920, 37]]], [4, 4], ["Right hand", "Left hand"]);
  const { r } = engrave(a, 0, "{intro: {time: true}, noteStart: 90}");
  assert.ok(r.noteStartX >= 90);
  assert.equal(a.run(`fitScoreName("Left hand", t => t.length * 6)`), "Left hand");
  assert.equal(a.run(`fitScoreName("Second soprano saxophone", t => t.length * 6)`), "Second soprano…");
});

test("MusicXML: a triplet says 3 in the time of 2 and its bar adds up; a song without one keeps its numbers", async () => {
  const xmlOf = a => a.run(`buildExportFiles({parts: "all", tab_for: [], formats: {musicxml: true}})[0].data`);
  const x = xmlOf(await open(cases[1].parts));
  assert.match(x, /<divisions>24<\/divisions>/);
  assert.equal((x.match(/<time-modification><actual-notes>3<\/actual-notes><normal-notes>2<\/normal-notes><\/time-modification>/g) || []).length, 12);
  assert.equal((x.match(/<tuplet type="start"/g) || []).length, 4);
  assert.equal((x.match(/<tuplet type="stop"/g) || []).length, 4);
  assert.equal([...x.matchAll(/<duration>(\d+)<\/duration>/g)].reduce((s, m) => s + +m[1], 0), 96);
  assert.match(xmlOf(await open(cases[15].parts)), /<divisions>8<\/divisions>/);
});

test("the text tab keeps every note of a fast triplet, in order", async () => {
  const text = (await open([Array.from({ length: 6 }, (_, i) => [i * 80, 80, 64 + i]).concat([[480, 1440, 64]])])).run(`buildExportFiles({parts: "all", formats: {tab: true}})[0].data`);
  assert.deepEqual(text.split("\n").find(l => l.startsWith("e|")).match(/\d/g).map(Number), [0, 1, 2, 3, 4, 5, 0]);
});
