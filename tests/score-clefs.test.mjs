// A part has the clef its player reads (to-do #3179). The table and the cases are the iPad's too (fixtures/clefs.json,
// the same bytes in night-roll-ipad). Drawn with the real VexFlow. Made-up music only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createApp } from "./harness.mjs";
import { CLEFS, clefOfProgram, partClef } from "../src/model/part-clef.js";

const { programs, places, cases } = JSON.parse(readFileSync(new URL("./fixtures/clefs.json", import.meta.url), "utf8"));
const vex = createRequire(import.meta.url)("../vendor/vexflow.js");
const track = (c, ch = 0) => ({ name: c.track || "Part", voice: c.voice, ...(c.inst === undefined ? {} : { inst: c.inst }),
  notes: c.notes.map((p, i) => ({ t: i * 480, d: 480, p, v: 90, ch })), ctl: (c.program || []).map((v, i) => ({ t: i * 480, ch, c: "pg", v })) });
const open = async parts => {
  const a = await createApp({ storage: { "ff1roll-mode": "learning" }, vex });
  a.run(`song = {ppq: 480, timesig: [4, 4], keysig: null, tempos: [{tick: 0, usq: 500000, sec: 0}], source: {timesigs: [], keysigs: []}, tracks: ${JSON.stringify(parts.map(track))}};
    songKey = "midi/test.mid"; playCursor = 0; playing = false; playRate = 1; viewMode = "score";
    trackState = song.tracks.map(() => ({muted: false, solo: false})); rollnotes = deriveNoteTypes(${JSON.stringify(parts.filter(c => c.voice).map(c => ({ b1: 1, q1: 1, text: `track: ${c.track} voice=${c.voice}` })))}).map(resolveNote); keyRegions = []; previewSf = null; multiSel = [];
    finalizeNotes(); computeSongEnd();`);
  return a;
};
const five = [["treble", { voice: "sf-violin" }], ["treble8", { program: [27] }], ["alto", { voice: "sf-viola" }], ["bass", { voice: "sf-cello" }], ["bass8", { program: [33] }]]
  .map(([clef, c]) => ({ ...c, clef, track: "p-" + clef, notes: places[clef] }));

test("every General MIDI program has its clef", () => {
  assert.equal(programs.length, 128);
  programs.forEach((want, p) => assert.equal(clefOfProgram(p) || "height", want, "program " + p));
});
test("every part has the clef its player reads", () => {
  assert.equal(cases.length, 34);
  for (const c of cases) assert.equal(partClef(track(c), c.notes.length ? c.notes.reduce((a, b) => a + b, 0) / c.notes.length : null), c.clef, c.name);
});
test("the staff has it, and every note stands on the line that is its pitch", async () => {
  const a = await open(five), seen = {};
  assert.deepEqual([...a.run(`buildScoreModelFor(null).staves.map(s => s.clef)`)], five.map(c => c.clef));
  const ctx = new Proxy({}, { get: (_, k) => k === "measureText" ? t => ({ width: String(t).length * 6, height: 9 }) : () => ctx });
  a.run(`globalThis.__draw = (ctx, model) => engraveMeasure(ctx, 0, 0, 0, 700, {ink: "#000", model, intro: {time: true}})`);
  for (const g of a.run(`__draw`)(ctx, a.run(`buildScoreModelFor(null)`)).geo) (seen[g.ti] ||= []).push(g);
  const probe = new vex.Flow.Stave(0, 0, 100), line = n => probe.getYForLine(n);
  const offs = [...a.run(`scoreStaffOffsets(buildScoreModelFor(null)).offs`)];
  five.forEach((c, si) => c.notes.forEach((p, k) => {
    const g = seen[si].find(x => x.pitches[0] === p), y = 18 + offs[si] + line([4, 3, 2, 0][k]); // SCORE_TOP
    assert.ok(g.y0 <= y && g.y1 >= y, `${c.clef}: ${p} is drawn across its line`);
    const n = CLEFS[c.clef].top - 2 * [4, 3, 2, 0][k];
    assert.equal((Math.floor(n / 7) + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][n % 7], p, `${c.clef}: and that line is ${p}`);
  }));
});
test("a high guitar under another part has its room, on the page and for a tap; no other part gets any", async () => {
  const a = await open([{ program: [27], notes: [40, 45, 52, 55] }, { program: [29], notes: [74, 81, 83, 86] }, { program: [73], notes: [74, 81, 83, 86] }]);
  a.run(`viewMode = "roll"; buildScoreModel(); view.y = 0`);
  const [o0, o1, o2] = [...a.run(`scoreStaffOffsets(scoreModel).offs`)];
  assert.equal(o0, 0); assert.ok(o1 >= 140 && o1 <= 170, "more than the usual 100: " + o1); assert.equal(o2, o1 + 108, "a staff under a guitar's: 8 px for the 8 below its clef");
  assert.equal(a.run(`scoreStaveAt({x: 0, y: RULER_H + 4 + SCORE_TOP + ${o1 - 10}}).si`), 1, "a tap up among its ledger lines is on its staff");
  assert.equal(a.run(`scoreStaveAt({x: 0, y: RULER_H + 4 + SCORE_TOP + ${o1 + 60}}).sy`), 60);
});
test("the pencil on a guitar staff writes the pitch a guitarist reads there", async () => {
  const a = await open([{ program: [27], notes: [40, 45, 52, 55] }]);
  a.run(`viewMode = "roll"; buildScoreModel(); editOn = true; mode = "pencil"; pencilAcc = "key"; view.x = 0; view.y = 0;`);
  const probe = new vex.Flow.Stave(0, 0, 100), half = (probe.getYForLine(1) - probe.getYForLine(0)) / 2;
  const write = up => { // steps above the bottom line -> the pitch it wrote
    const n0 = a.run(`song.tracks[0].notes.length`);
    a.run(`for (let k = 0; k < 9; k++) scoreCache.set(k, {noteStartX: 50, timeMap: [], geo: []}); scorePencil({x: RULER_W + 1500, y: RULER_H + 4 + SCORE_TOP + ${probe.getYForLine(4) - up * half}})`);
    assert.equal(a.run(`song.tracks[0].notes.length`), n0 + 1);
    return a.run(`song.tracks[0].notes.at(-1).p`);
  };
  assert.equal(write(2), 55); assert.equal(write(-7), 40, "the low E string, three ledger lines down");
});
test("MusicXML: the octave is in the clef, the pitches are the ones that sound", async () => {
  const a = await open([{ track: "Guitar", program: [27], notes: [40, 45, 52, 55] }, { track: "Second", voice: "sf-viola", notes: [48, 55, 60, 62] }]);
  const xml = tab => a.run(`(() => { const m = buildScoreModelFor(null); return musicXmlDocument({title: "T", ppq: 480, bt: m.vbt, ts: m.ts, staves: m.staves, trackNames: ["Guitar", "Second"], keyAt: () => null, spellAt: () => SHARP_SPELL, tab: ${tab ? "{tracks: new Set([0])}" : "null"}}); })()`);
  const [guitar, viola] = xml(false).split('<part id="').slice(1);
  assert.ok(guitar.includes("<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>"));
  assert.ok(guitar.includes("<step>E</step><octave>2</octave>")); assert.ok(!guitar.includes("<transpose>"));
  assert.ok(viola.includes("<clef><sign>C</sign><line>3</line></clef>")); assert.ok(viola.includes("<step>C</step><octave>3</octave>"));
  assert.ok(xml(true).includes('<clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign>'));
});
