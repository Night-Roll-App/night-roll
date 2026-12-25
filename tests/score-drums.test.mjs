// A drum part reads like a printed one (to-do #3152): a hit is written up to the next one in its beat, not as a
// sixteenth and rests. The beats and what they read as are the iPad's too (fixtures/drums.json, the same bytes in
// night-roll-ipad). Drawn with the real VexFlow. Made-up music only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createApp } from "./harness.mjs";

const { cases } = JSON.parse(readFileSync(new URL("./fixtures/drums.json", import.meta.url), "utf8"));
const vex = createRequire(import.meta.url)("../vendor/vexflow.js");
const open = async (c, extra = []) => {
  const a = await createApp({ storage: { "ff1roll-mode": "learning" }, vex }), ts = c.ts || [4, 4];
  const parts = [...(c.tune ? [["Tune", c.tune]] : []), ["Drums", c.kit]];
  a.run(`song = {ppq: 480, timesig: ${JSON.stringify(ts)}, keysig: null, tempos: [{tick: 0, usq: 500000, sec: 0}], source: {timesigs: [], keysigs: []},
      tracks: ${JSON.stringify(parts.map(([name, ns]) => ({ name, notes: ns.map(([t, d, p]) => ({ t, d, p, v: 90 })) })))}};
    songKey = "midi/test.mid"; playCursor = 0; playing = false; playRate = 1; viewMode = "score";
    trackState = song.tracks.map(() => ({muted: false, solo: false}));
    rollnotes = deriveNoteTypes(${JSON.stringify([{ b1: 1, q1: 1, text: "timesig: " + ts.join("/") }, ...extra])}).map(resolveNote); keyRegions = []; previewSf = null; multiSel = [];
    finalizeNotes(); computeSongEnd();`);
  return a;
};
const read = v => v.map(bar => bar.map((e, i) => {
  const s = (e.rest ? "r" : "") + e.dur + ".".repeat(e.dots);
  return (e.tup && (!i || bar[i - 1].tup !== e.tup) ? "(" : "") + s + (e.tup && (i === bar.length - 1 || bar[i + 1].tup !== e.tup) ? ")" : "");
}).join(" ")).join(" | ");
const kitOf = a => [...a.run(`buildScoreModelFor(null)`).staves].at(-1);
const named = name => cases.find(c => c.name === name);
const engrave = (a, mi = 0) => {
  const seen = { words: 0 }, ctx = new Proxy({}, { get: (_, k) => k === "measureText" ? t => ({ width: String(t).length * 6, height: 9 }) : () => ctx });
  a.run(`globalThis.__draw = (ctx, model) => engraveMeasure(ctx, ${mi}, 0, 0, 700, {ink: "#000", model})`);
  return { ...seen, r: a.run(`__draw`)(ctx, a.run(`buildScoreModelFor(null)`)) };
};

for (const c of cases) test("reads: " + c.name, async () => {
  const st = kitOf(await open(c));
  assert.equal(read([...st.measures]), c.hands);
  assert.equal(read([...st.measuresFeet]), c.feet);
});

test("the feet's rests are not printed, but in a triplet of their own", async () => {
  for (const c of cases) for (const e of [...kitOf(await open(c)).measuresFeet].flat()) if (e.rest) assert.equal(!!e.hidden, c.name !== "a triplet of the foot alone" || !e.tup, c.name);
});

test("beams are by the beat, and a pickup bar counts its beats back from bar 1", async () => {
  const a = await open(named("sixteenth hats"));
  assert.deepEqual(JSON.parse(a.run(`(() => { const st = buildScoreModelFor(null).staves[0]; return JSON.stringify([scoreGroups(st.measures[0], 0, 480, [4, 4]).beams.length, scoreGroups(st.measuresFeet[0], 0, 480, [4, 4]).beams.length]); })()`)), [4, 0]);
  const p = await open({ kit: [[0, 120, 38], [240, 120, 38], [480, 120, 38], [720, 120, 49]] }, [{ b1: 1, q1: 1, text: "pickup: 1.5" }]), st = kitOf(p);
  assert.equal(read([...st.measures]), "8 8 8 | q rq rh");
  p.run(`globalThis.__beams = []; const B = VF.Beam; VF.Beam = function (ns, ...r) { __beams.push(ns.length); return new B(ns, ...r); };`);
  engrave(p);
  assert.deepEqual([...p.run(`__beams`)], [2]);
});

test("a triplet has one 3: the feet under it keep its time and do not print it again", async () => {
  const c = { kit: [[0, 120, 51], [160, 120, 51], [320, 120, 51], [320, 120, 36], [480, 120, 38], [480, 120, 36]] };
  const a = await open(c), st = kitOf(a);
  assert.equal(read([...st.measuresFeet]), "(rq 8) q rh");
  a.run(`globalThis.__threes = 0; const put = VF.Tuplet.prototype.draw; VF.Tuplet.prototype.draw = function () { __threes++; return put.call(this); };`);
  const { r } = engrave(a);
  assert.equal(a.run(`__threes`), 1);
  const at = t => r.geo.filter(g => g.tick === t).map(g => (g.x0 + g.x1) / 2);
  assert.equal(at(320).length, 2, "the ride and the kick of the last third");
});

test("a tap still finds the hit it is on", async () => {
  for (const c of cases) {
    const a = await open(c), bars = a.run(`buildScoreModelFor(null)`).nMeasures, kit = c.tune ? 1 : 0, seen = new Set();
    for (let mi = 0; mi < bars; mi++) for (const g of engrave(a, mi).r.geo) if (g.ti === kit) for (const ref of g.refs) {
      seen.add(ref.ni);
      assert.ok(Math.abs(g.tick - c.kit[ref.ni][0]) <= 41, c.name); // a swung hit is written on the sixteenth it is nearest to
    }
    assert.equal(seen.size, c.kit.length, c.name);
  }
});

test("MusicXML has the same notes, the triplets too, and its bar adds up", async () => {
  const x = (await open(named("a fill of triplets"))).run(`buildExportFiles({parts: "all", tab_for: [], formats: {musicxml: true}})[0].data`), n = s => x.split(s).length - 1;
  assert.match(x, /<divisions>24<\/divisions>/);
  assert.deepEqual([n('<tuplet type="start"'), n('<tuplet type="stop"')], [3, 3]);
  assert.equal(n("<type>16th</type>"), 0);
  assert.equal([...x.matchAll(/<duration>(\d+)<\/duration>/g)].reduce((s, m) => s + +m[1], 0), 3 * 96); // hands, the way back, feet
});

test("bars are narrower: eighth hats no longer need room for a sixteenth and a rest each", async () => {
  assert.equal((await open(named("rock beat, eighth hats"))).run(`buildScoreModelFor(null)`).pxqMin, 96);
});
