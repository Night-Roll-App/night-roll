// Bars on the music's own beat (Josh #1797, #1823): a capture's ticks are time,
// so FF2's Waltz (NES) beats every ~360 of its 480 ticks and the file's bar
// lines drift off its bass. theory/own-beat.js (a port of night-roll-ear
// KeyMeterCore v3's MeterFinder) finds the beat; model/grid.js ownBeatGrid draws
// the roll, ruler, strip and fall-view lines on it, draw-only. The capture is
// read only: albums/nes/final-fantasy-ii/waltz.mid (a game capture, not his
// music); nothing is written back.
import nodeTest from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createApp } from "./harness.mjs";

const app = await createApp();
const run = (c) => app.run(c);
const val = (c) => JSON.parse(run(`JSON.stringify(${c})`));
const test = nodeTest;
const WALTZ = new URL("../albums/nes/final-fantasy-ii/waltz.mid", import.meta.url);
const KEY = "albums/nes/final-fantasy-ii/waltz.mid";
const BYTES = [...readFileSync(WALTZ)];

function openWaltz(mode) {
  app.context._waltz = BYTES;
  run(`albumMetaCache["albums/nes/final-fantasy-ii"] = {nsf: true};
       setAppMode(${JSON.stringify(mode)});
       setSong(parseMidi(new Uint8Array(_waltz).buffer, {trust: true}), ${JSON.stringify(KEY)});
       S.declaredTs = null; S.declaredPickup = null; S.gridDiv = null; S._ownBeat = null; S.viewMode = "roll";`);
}
function closeWaltz() {
  run(`S.declaredTs = null; S.declaredPickup = null; S.gridDiv = null; S._ownBeat = null; delete albumMetaCache["albums/nes/final-fantasy-ii"]; setAppMode("learning");`);
}

// the bass (the lowest track by average pitch: the waltz's "oom") and how its
// notes sit on the bar lines `bars` (ticks): on-line count and the weight
// (note lengths) on beat 1, 2, 3 of each bar
function bassOnBars(g) {
  return val(`(() => {
    const g = ${JSON.stringify(g)};
    const tr = S.song.tracks.filter(t => t.notes.length).map(t => ({avg: t.notes.reduce((s, n) => s + n.p, 0) / t.notes.length, notes: t.notes}))
      .sort((a, b) => a.avg - b.avg)[0].notes;
    const end = Math.max(...S.song.tracks.flatMap(t => t.notes.map(n => n.t + n.d)));
    const lines = ownGridLines(g, 0, end), bars = lines.filter(l => l.bar !== null && l.bar >= 1);
    const near = t => tr.filter(n => Math.abs(n.t - t) <= 0.2 * g.beat);
    const hits = bars.filter(l => near(l.t).length).length;
    const w = [0, 1, 2].map(s => lines.filter(l => l.beat && l.t >= g.origin - 1 && Math.round((l.t - g.origin) / g.beat) % 3 === s)
      .reduce((a, l) => a + near(l.t).reduce((b, n) => b + n.d, 0), 0));
    return {bars: bars.length, hits, w, before: tr.filter(n => n.t < g.origin - 0.2 * g.beat).length};
  })()`);
}

test("own beat: the FF2 Waltz capture's beat is the music's (359.65 ticks, bar 1 at tick 5.9 — night-roll-ear's numbers), and Normal mode's bar lines land on the bass downbeats", () => {
  assert.ok(existsSync(WALTZ));
  openWaltz("normal");
  try {
    const g = val(`ownBeatGrid()`);
    assert.ok(g, "a capture off its file's grid gets its own beat");
    assert.ok(Math.abs(g.beat - 359.65) < 0.05, "the beat: " + g.beat);
    assert.ok(Math.abs(g.origin - 5.9) < 0.05, "bar 1: " + g.origin);
    assert.equal(g.beatsPerBar, 3, "Normal mode counts the bars as found");
    const r = bassOnBars(g);
    assert.ok(r.bars >= 16, "the whole song's bars: " + r.bars);
    assert.ok(r.hits >= 0.9 * r.bars, `bar lines on a bass note: ${r.hits}/${r.bars}`);
    assert.ok(r.w[0] > r.w[1] && r.w[0] > r.w[2], "the bass weighs most on beat 1: " + r.w.map(x => x.toFixed(0)).join(" / "));
    assert.ok(r.before < 3, "no pickup longer than a bar: " + r.before);
    // on the file's quarter the bar lines drift off the bass: the fix is the beat
    const file = bassOnBars({beat: 480, origin: 0, beatsPerBar: 3, group: 0});
    assert.ok(file.hits / file.bars < r.hits / r.bars && file.w[0] < r.w[0], `the file's bars: ${file.hits}/${file.bars}, beat-1 weight ${file.w[0]} vs ${r.w[0]}`);
    console.log(`OWNBEAT waltz: beat ${g.beat.toFixed(2)} ticks, bar 1 at ${g.origin.toFixed(1)}; ${r.hits}/${r.bars} bar lines on a bass note; bass weight beats 1/2/3 ${r.w.join(" / ")}; file's bars ${file.hits}/${file.bars}`);

    // the roll draws its bar lines there (the 1.5 px lines under the ruler)
    run(`globalThis.__rects = []; globalThis.__fr = ctx.fillRect; ctx.fillRect = (x, y, w, h) => { __rects.push([x, y, w, h]); }; S.view.x = 0; draw();`);
    const drawn = val(`__rects.filter(r => r[2] === 1.5 && r[1] === S.RULER_H).map(r => +r[0].toFixed(2))`);
    const want = val(`(() => { const ppt = pxPerTick(), W = wrap.clientWidth || 800;
      return ownGridLines(ownBeatGrid(), 0, W / ppt).filter(l => l.bar !== null).map(l => S.RULER_W + l.t * ppt).filter(x => x >= S.RULER_W && x < W).map(x => +x.toFixed(2)); })()`);
    assert.ok(want.length >= 2, "bars on screen: " + want.length);
    for (const x of want) assert.ok(drawn.includes(x), "a bar line drawn at " + x);

    // stored state is the file's: the bar frame, the notes, the bytes
    assert.equal(val(`barTicks()`), 1920, "barTicks keeps the file's frame (annotations are stored in it)");
    assert.equal(val(`beatTicks()`), 480);
    assert.deepEqual(val(`Array.from(writeMidi(S.song))`), BYTES, "the song writes back byte-identical");
    // the bar magnet pulls to the drawn bar, never a file bar the roll no longer shows
    assert.equal(val(`ownNearBarTick(1100)`), Math.round(g.origin + 3 * g.beat));
  } finally { run(`if (globalThis.__fr) ctx.fillRect = __fr; delete globalThis.__fr; delete globalThis.__rects;`); closeWaltz(); }
});

test("own beat, Learning mode: the beat and bar 1 only — four beats a bar unless he declared a count, no meter text drawn; a declared 3/4 lands on the downbeats", () => {
  openWaltz("learning");
  try {
    const g = val(`ownBeatGrid()`);
    assert.ok(Math.abs(g.beat - 359.65) < 0.05, "the beat (tempo) applies");
    assert.equal(g.beatsPerBar, 4, "the neutral four: a 3-beat bar would tell him the meter");
    // everything the canvas writes: bar numbers, nothing else of a meter
    run(`globalThis.__txt = []; globalThis.__ft = ctx.fillText; ctx.fillText = (t, ...a) => { __txt.push(String(t)); }; S.view.x = 0; draw();`);
    const txt = val(`__txt`);
    assert.ok(txt.includes("1") && txt.includes("2"), "bar numbers drawn: " + txt.slice(0, 8).join(","));
    for (const t of txt) assert.doesNotMatch(t, /\d\s*\/\s*\d|meter|time sig|waltz|estimate|3 beats/i, "no meter text on the canvas: " + t);
    run(`ctx.fillText = __ft; delete globalThis.__ft; delete globalThis.__txt;`);
    // his own count (a timesig: annotation) is what the bars hold
    run(`S.declaredTs = [3, 4];`);
    const g3 = val(`ownBeatGrid()`);
    assert.equal(g3.beatsPerBar, 3);
    const r = bassOnBars(g3);
    assert.ok(r.hits >= 0.9 * r.bars, `his 3/4 on the music's beat: ${r.hits}/${r.bars} bar lines on a bass note`);
    // gates: a custom grid keeps the file's lines; a song that is not a capture never runs the finder
    run(`S.gridDiv = 6;`);
    assert.equal(val(`ownBeatGrid()`), null, "a custom grid keeps its own lines");
    run(`S.gridDiv = null; S.songKey = "local/own-beat-scratch.mid"; S._ownBeat = null;`);
    assert.equal(val(`ownBeatGrid()`), null, "not a capture: the file's grid as always");
  } finally { closeWaltz(); }
});

test("own beat: a capture on its file's grid gets none (its bars are already the music's)", () => {
  run(`setAppMode("normal");
       S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
         tracks: [{name: "pulse1", notes: Array.from({length: 64}, (_, i) => ({t: i * 240, d: 200, p: 60 + (i % 5), v: 90}))},
                  {name: "triangle", notes: Array.from({length: 16}, (_, i) => ({t: i * 960, d: 900, p: 40, v: 90}))}]};
       S.songKey = "albums/nes/own-beat-grid/x.mid"; albumMetaCache["albums/nes/own-beat-grid"] = {nsf: true}; S._ownBeat = null; S.gridDiv = null;`);
  try {
    assert.equal(val(`originOf(S.songKey)`), "capture");
    assert.equal(val(`ownBeatGrid()`), null);
  } finally { run(`delete albumMetaCache["albums/nes/own-beat-grid"]; S._ownBeat = null; S.songKey = null; setAppMode("learning");`); }
});

// To-do #44 (docs/plans/2026-12-04-own-beat-readout.md): what a person READS or
// TYPES as a bar number counts the ruler's bars; anchors stay in the file's.
test("own beat, readouts: the LCD, Go to bar, a note's line and the canvas label count the ruler's bars; anchors keep the file's frame", () => {
  openWaltz("normal");
  try {
    const g = val(`ownBeatGrid()`);
    const line9 = val(`ownGridLines(ownBeatGrid(), 0, S.songEndTick).find(l => l.bar === 9)`);
    assert.ok(line9, "the ruler draws a bar 9");
    // the cursor a hair past the ruler's bar 9 line: the LCD says bar 9 beat 1
    run(`S.playing = false; S.playCursor = ${Math.round(line9.t) + 1}; S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdbar").textContent`), "9", "the LCD's bar is the ruler's");
    assert.match(val(`document.getElementById("lcdbeat").textContent`), /^1/, "beat 1 on the bar line");
    assert.equal(val(`document.getElementById("lcdmeter").textContent`), "3/4~", "Normal: the count the bars hold, flagged as an estimate");
    // the file's frame says something else there — the mismatch this fixes — and is what anchors use
    assert.notEqual(val(`barAtTick(S.playCursor)`), 9, "the file's bar differs on this capture");
    assert.equal(val(`barStartTick(9)`), 8 * 1920, "barStartTick (anchors) keeps the file's frame");
    // a beat later: beat 2 of the same bar
    run(`S.playCursor = ${Math.round(line9.t + g.beat) + 1}; S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdbar").textContent`), "9");
    assert.match(val(`document.getElementById("lcdbeat").textContent`), /^2/);
    // Go to bar: prefill and landing on the ruler's lines
    run(`openBarJump();`);
    assert.equal(val(`document.getElementById("bjbar").value`), "9", "prefilled with the ruler's bar");
    assert.equal(val(`document.getElementById("bjof").textContent`), "of " + val(`shownBarsCount()`));
    run(`document.getElementById("bjbar").value = "5"; barJumpGo();`);
    const line5 = val(`ownGridLines(ownBeatGrid(), 0, S.songEndTick).find(l => l.bar === 5).t`);
    assert.equal(val(`S.playCursor`), Math.round(line5), "Go to bar 5 lands on the ruler's bar 5 line");
    // a note's tap/hover line
    const ni = val(`S.song.tracks.findIndex(t => t.notes.length)`);
    const nt = val(`S.song.tracks[${ni}].notes[0].t`);
    assert.match(val(`noteLabel(${ni}, 0)`), new RegExp(" · bar " + val(`shownPosParts(${nt}).bar`) + " beat "));
    // the canvas label's bar range
    run(`S.view.x = ${line9.t} * pxPerTick(); updateCanvasA11y();`);
    assert.match(val(`canvas.getAttribute("aria-label")`), /bars 9–/);
    // nothing stored moved
    assert.deepEqual(val(`Array.from(writeMidi(S.song))`), BYTES);
  } finally { run(`S.view.x = 0; S.playCursor = 0; document.getElementById("barjumpsheet").classList.remove("on");`); closeWaltz(); }
});

test("own beat, readouts in Learning mode: the LCD counts the ruler's four-beat bars and shows no found meter", () => {
  openWaltz("learning");
  try {
    const g = val(`ownBeatGrid()`);
    assert.equal(g.beatsPerBar, 4);
    const l = val(`ownGridLines(ownBeatGrid(), 0, S.songEndTick).find(l => l.bar === 6)`);
    run(`S.playing = false; S.playCursor = ${Math.round(l.t + 3 * g.beat) + 1}; S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdbar").textContent`), "6");
    assert.match(val(`document.getElementById("lcdbeat").textContent`), /^4/, "four beats a bar: beat 4 exists");
    assert.equal(val(`document.getElementById("lcdmeter").textContent`), "4/4?", "the undeclared default, never the found count");
    run(`S.declaredTs = [3, 4]; S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdmeter").textContent`), "3/4", "his declared count");
  } finally { run(`S.playCursor = 0;`); closeWaltz(); }
});

test("own beat, readouts: a song with no own grid reads exactly as before", () => {
  run(`setAppMode("normal"); S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "p", notes: [{t: 0, d: 480, p: 60, v: 90}]}]};
       S.songKey = "local/own-beat-readout-scratch.mid"; S._ownBeat = null; S.gridDiv = null; S.declaredTs = null; S.declaredPickup = null; S.songEndTick = 4 * 1920;`);
  try {
    assert.equal(val(`ownBeatGrid()`), null);
    for (const t of [0, 1, 479, 480, 1920, 2400, 5000]) {
      assert.deepEqual(val(`shownPosParts(${t})`), val(`posParts(${t})`));
      assert.equal(val(`shownBarAtTick(${t})`), val(`barAtTick(${t})`));
    }
    assert.equal(val(`shownBarStartTick(3)`), val(`barStartTick(3)`));
    assert.equal(val(`shownBarsCount()`), val(`fullBarsCount()`));
  } finally { run(`S.songKey = null; S._ownBeat = null; setAppMode("learning");`); }
});

// To-do #44 part 2 (docs/plans/2026-12-04-own-beat-everywhere.md §2): the one
// mapping layer, pure over (song, grid). Stored anchors stay in the file's frame.
test("own beat, mapping layer: shown ↔ tick round-trips on the Waltz, a typed ruler bar becomes the file anchor on that line, notes belong to the bar of their nearest own 16th", () => {
  openWaltz("normal");
  try {
    const g = val(`ownBeatGrid()`);
    for (const [b, q] of [[1, 1], [5, 2], [9, 1], [12, 3.5], [0, 3]]) {
      const t = val(`shownToTick(${b}, ${q})`);
      const [b2, q2] = val(`shownBQ(${t})`);
      assert.equal(b2, b); assert.ok(Math.abs(q2 - q) < 1e-9, `beat ${q} → ${q2}`);
    }
    // a typed ruler bar 9 → the file anchor whose tick is the ruler's line 9 within half a tick
    const a = val(`anchorFromTick(shownToTick(9, 1))`);
    assert.ok(Math.abs(val(`anchorTick(${a.b}, ${a.q})`) - val(`shownBarStartTick(9)`)) <= 0.5, JSON.stringify(a));
    assert.equal(String(a.q).replace(/^\d+\.?/, "").length <= 4, true, "q at 4 decimals: " + a.q);
    assert.notEqual(a.b, 9, "stored in the file's frame (the file's bar differs on this capture)");
    // its text reads the ruler's bar 9
    assert.equal(val(`shownAnchorText({b1: ${a.b}, q1: ${a.q}, b2: null, q2: null, text: "x"})`), "bar 9");
    // a span: start on ruler 5, exclusive end on ruler 9 → "bar 5–8"
    const s = val(`anchorFromTick(shownToTick(5)).b`), sq = val(`anchorFromTick(shownToTick(5)).q`);
    const u = val(`anchorFromTick(shownToTick(9))`);
    assert.equal(val(`shownAnchorText({b1: ${s}, q1: ${sq}, b2: ${u.b}, q2: ${u.q}, until: [${u.b}, ${u.q}], chord: true, text: "C"})`), "bar 5–8");
    // the Learning grid is pinned whatever the mode (review A1)
    assert.equal(val(`learningGrid().beatsPerBar`), 4);
    assert.equal(val(`ownBeatGridFor(S.song, S.songKey).beatsPerBar`), 4, "files and tools: Learning's bars");
    assert.equal(val(`ownBeatGridFor(S.song, S.songKey, {mode: "normal"}).beatsPerBar`), 3);
    assert.ok(Math.abs(val(`ownBeatGridFor(S.song, "albums/nes/final-fantasy-ii/x-other.mid", {ts: null}).beat`) - g.beat) < 1e-9, "another key's grid: the same pure function");
    // note membership (review A3): bar b = [noteEdgeTick(b), noteEdgeTick(b + 1))
    const r = val(`(() => { const out = {bad: 0, n: 0, diff: 0}; const e9 = noteEdgeTick(9), e10 = noteEdgeTick(10);
      for (const tr of S.song.tracks) for (const n of tr.notes) { const inSpan = n.t >= e9 && n.t < e10; if (inSpan) out.n++;
        if (inSpan !== (noteShownBar(n.t) === 9)) out.bad++; if (noteShownBar(n.t) === 9 && shownPosParts(n.t).bar !== 9) out.diff++; }
      return out; })()`);
    assert.ok(r.n > 0, "bar 9 has notes"); assert.equal(r.bad, 0, "span edges and nearest-16th membership agree");
    assert.equal(r.diff, 0, "a note's readout bar is its membership bar on the Waltz");
    assert.equal(val(`gridStamp()`).startsWith("own "), true);
  } finally { closeWaltz(); }
});

test("own beat, mapping layer: no own grid = the file's frame exactly", () => {
  run(`setAppMode("normal"); S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "p", notes: [{t: 0, d: 480, p: 60, v: 90}]}]};
       S.songKey = "local/own-beat-map-scratch.mid"; S._ownBeat = null; S.gridDiv = null; S.declaredTs = null; S.declaredPickup = null; S.songEndTick = 8 * 1920;`);
  try {
    assert.equal(val(`ownBeatGrid()`), null);
    for (const t of [0, 1, 479, 480, 1920, 2400, 5000]) {
      assert.deepEqual(val(`shownBQ(${t})`), val(`barBeatAt(${t})`));
      assert.equal(val(`noteShownBar(${t})`), val(`barAtTick(${t})`));
    }
    assert.equal(val(`shownToTick(3, 2)`), val(`barStartTick(3) + beatTicks()`));
    assert.equal(val(`noteEdgeTick(4)`), val(`barStartTick(4)`));
    for (const n of [`{b1: 2, q1: 1, b2: null, q2: null, text: "a"}`, `{b1: 2, q1: 2.5, b2: 4, q2: null, text: "s", section: true}`,
                     `{b1: 3, q1: 1, b2: 3, q2: 3, text: "C", chord: true}`, `{b1: 1, q1: 1.25, b2: 2, q2: 2, until: [2, 2.75], text: "D", chord: true}`])
      assert.equal(val(`shownAnchorText(${n})`), val(`posAnchorText(${n})`), n);
    assert.deepEqual(val(`anchorFromTick(barStartTick(5) + 720)`), {b: 5, q: 2.5});
    run(`S.declaredPickup = 1;`);
    assert.deepEqual(val(`anchorFromTick(0)`), {b: 0, q: 4}, "a pickup's bar 0");
    assert.equal(val(`gridStamp()`).startsWith("file "), true);
  } finally { run(`S.songKey = null; S._ownBeat = null; S.declaredPickup = null; setAppMode("learning");`); }
});

test("own beat: a capture with no clean beat (a tempo change halfway) gets no own grid — the file's frame", () => {
  run(`setAppMode("normal");
       const notes = []; let t = 0; for (let i = 0; i < 48; i++) { notes.push({t, d: 200, p: 60 + (i % 7), v: 90}); t += i < 24 ? 359 : 517; }
       S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "pulse1", notes}]};
       S.songKey = "albums/nes/own-beat-unclean/x.mid"; albumMetaCache["albums/nes/own-beat-unclean"] = {nsf: true}; S._ownBeat = null; S.gridDiv = null; S.declaredTs = null;`);
  try {
    assert.equal(val(`originOf(S.songKey)`), "capture");
    assert.equal(val(`ownBeatGrid()`), null);
    assert.equal(val(`shownAnchorText({b1: 2, q1: 1, b2: null, q2: null, text: "a"})`), "bar 2");
  } finally { run(`delete albumMetaCache["albums/nes/own-beat-unclean"]; S._ownBeat = null; S.songKey = null; setAppMode("learning");`); }
});

// the ☰ Notes list's rows as text (the harness DOM: walk the children)
function noteRows() {
  return val(`(() => { const out = [], txt = e => (e.textContent || "") + (e.children || []).map(txt).join("");
    (function walk(e) { if (e.className === "noterow") out.push(txt(e)); else for (const c of (e.children || [])) walk(c); })(document.getElementById("notelistrows"));
    return out; })()`);
}
// scratch annotations written by the test, in memory only, on the Waltz
function scratchAnnos(list) {
  app.context._annos = JSON.stringify({format: "night-roll-annotations", version: 2, song: "waltz", notes: list});
  run(`S.rollnotes = parseRollnotesJSON(_annos).map(resolveNote); finalizeNotes();`);
}

test("own beat, display: the ☰ Notes list, band tooltip and subtitle read the ruler's bars; Learning ↔ Normal changes the numbers, never the stored bytes", () => {
  openWaltz("normal");
  try {
    const a9 = val(`anchorFromTick(shownToTick(9))`), a5 = val(`anchorFromTick(shownToTick(5))`), a7 = val(`anchorFromTick(shownToTick(7))`);
    const back = val(`shownToTick(3, 2)`);
    scratchAnnos([{at: [a9.b, a9.q], text: "B part"}, {at: [a5.b, a5.q], to: [a7.b, a7.q], until: [a7.b, a7.q], type: "chord", chord: "C"},
                  {at: [a9.b, a9.q], type: "loop", loop: (() => { const x = val(`anchorFromTick(${back})`); return x.b + "." + x.q; })()}]);
    const bytes0 = val(`serializeRollnotes()`);
    run(`renderNoteList();`);
    const rows = noteRows();
    assert.ok(rows.some(r => r.startsWith("bar 9") && r.includes("B part")), "the text note on the ruler's 9: " + rows.join(" | "));
    assert.ok(rows.some(r => r.startsWith("bar 5–6") && r.includes("C")), "the chord band 5 through 6: " + rows.join(" | "));
    assert.ok(rows.some(r => r.includes("loop: 3.2")), "the loop target in the ruler's bars: " + rows.join(" | "));
    // the band tooltip / subtitle bars
    assert.deepEqual(val(`shownBars(S.rollnotes.find(n => n.chord))`), {b1: 5, b2: 6});
    run(`S.subOn = true; S.playCursor = Math.round(shownToTick(9)) + 2; S.lastSubtitle = undefined; updateSubtitle();`);
    assert.match(val(`(document.getElementById("subtitle").children || []).map(c => c.textContent || "").join("|")`), /^bar 9(?![–\d])/);
    // Learning: four-beat bars renumber; the stored list is the same bytes
    run(`setAppMode("learning"); S._ownBeat = null; renderNoteList();`);
    const rowsL = noteRows();
    assert.ok(!rowsL.some(r => r.startsWith("bar 9") && r.includes("B part")), "Learning counts four-beat bars: " + rowsL.join(" | "));
    for (const r of rowsL) assert.doesNotMatch(r, /\d\/\d|meter|3 beats/i);
    assert.equal(val(`serializeRollnotes()`), bytes0, "mode switch: same stored bytes");
    assert.deepEqual(val(`Array.from(writeMidi(S.song))`), BYTES);
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0;`); closeWaltz(); }
});

// Read-only sweep (review C): every FF1 and FF2 capture that has annotations:
// load → show every annotation → write gives the file's bytes back, in both modes.
test("own beat, display: load → show → save is byte-identical for every FF1 and FF2 capture with annotations (both modes)", async () => {
  const { readdirSync } = await import("node:fs");
  const dirs = ["albums/nes/final-fantasy-ii", "albums/nes/final-fantasy-i/songs"];
  app.context._waltz = BYTES;
  let n = 0, own = 0;
  for (const d of dirs) {
    const abs = new URL("../" + d + "/", import.meta.url);
    for (const f of readdirSync(abs).filter(x => x.endsWith(".rollnotes.json"))) {
      const mid = new URL(f.replace(".rollnotes.json", ".mid"), abs);
      if (!existsSync(mid)) continue;
      const text = readFileSync(new URL(f, abs), "utf8"), doc = JSON.parse(text);
      app.context._m = [...readFileSync(mid)]; app.context._t = text;
      for (const mode of ["normal", "learning"]) {
        run(`albumMetaCache["albums/nes/final-fantasy-ii"] = {nsf: true}; setAppMode("${mode}");
             setSong(parseMidi(new Uint8Array(_m).buffer, {trust: true}), ${JSON.stringify(d + "/" + f.replace(".rollnotes.json", ".mid"))});
             S._ownBeat = null; S.gridDiv = null; S.rollnotes = parseRollnotesJSON(_t).map(resolveNote); finalizeNotes();
             for (const x of S.rollnotes) { shownAnchorText(x); shownBars(x); shownLoopText(x); } renderNoteList();`);
        if (mode === "normal" && val(`!!ownBeatGrid()`)) own++;
        const out = val(`serializeNotesList(S.rollnotes, beatsPerBarDisp(), ${JSON.stringify(doc.song)}, ${doc.stamp || "undefined"}, ${JSON.stringify(doc.origin || null)} || undefined)`);
        assert.equal(out, text, `${d}/${f} (${mode})`);
        n++;
        // the same list over the Waltz (an own grid): showing it still writes nothing
        run(`setSong(parseMidi(new Uint8Array(_waltz).buffer, {trust: true}), ${JSON.stringify(KEY)}); S._ownBeat = null; S.gridDiv = null;
             S.rollnotes = parseRollnotesJSON(_t).map(resolveNote); finalizeNotes();
             for (const x of S.rollnotes) { shownAnchorText(x); shownBars(x); shownLoopText(x); } renderNoteList();`);
        if (val(`!!ownBeatGrid()`)) own++;
        assert.equal(val(`serializeNotesList(S.rollnotes, beatsPerBarDisp(), ${JSON.stringify(doc.song)}, ${doc.stamp || "undefined"}, ${JSON.stringify(doc.origin || null)} || undefined)`), text, `${d}/${f} over the Waltz (${mode})`);
      }
    }
  }
  run(`S.rollnotes = []; delete albumMetaCache["albums/nes/final-fantasy-ii"]; S._ownBeat = null; setAppMode("learning");`);
  assert.ok(n >= 20, "files swept: " + n);
  console.log(`OWNBEAT sweep: ${n / 2} annotation files byte-identical in both modes; ${own} on an own grid`);
});

// Step 3 (review A4, A5): the annotation editor shows the ruler's bars and Save
// re-encodes only a pair he changed.
const entryLines = () => val(`serializeRollnotes().split("\\n").filter(l => l.startsWith("  {")).map(l => l.trim().replace(/,$/, "")).sort()`);
const SCRATCH = [{at: [6, 2.4321], text: "off the grid"}, {at: [3, 2], to: [4, 1], until: [4, 1.75], type: "chord", chord: "C"},
  {at: [2, 1], to: [5], type: "section", label: "A"}, {at: [8, 4.5], type: "loop", loop: "2.4.5"}, {at: [1, 1], type: "key", key: "C"},
  {at: [7, 3], text: "his words: B part from bar 9"}];
function openSave(i, edits = "") {
  run(`if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];`); // the chord chips' lookup; the harness document has none
  run(`openEditor(S.rollnotes[${i}]); ${edits} document.getElementById("nsave").dispatchEvent(new Event("click"));`);
}

test("own beat, editor: open → Save with no edit writes the same bytes for every kind (both modes, and on a song with no own grid); the fields show the ruler's bars", () => {
  for (const mode of ["normal", "learning"]) {
    openWaltz(mode);
    try {
      scratchAnnos(SCRATCH);
      const before = entryLines();
      for (let k = 0; k < SCRATCH.length; k++) {
        // the entry may have moved to the end after an earlier Save: find it by its own text
        const want = before[k];
        const i = val(`S.rollnotes.findIndex(n => JSON.stringify(noteToJSON(n)) === ${JSON.stringify(want)})`);
        assert.ok(i >= 0, "found " + want);
        openSave(i);
        assert.deepEqual(entryLines(), before, `${mode}: open → Save of ${want}`);
      }
      assert.deepEqual(val(`Array.from(writeMidi(S.song))`), BYTES);
      // the fields: the ruler's bars and its count of beats (Learning: 4, Normal: the found 3)
      const ni = val(`S.rollnotes.findIndex(n => n.text === "off the grid")`);
      run(`openEditor(S.rollnotes[${ni}]);`);
      assert.equal(val(`document.getElementById("nb1").value`), String(val(`edBQ(S.rollnotes[${ni}].start)[0]`)));
      assert.equal(val(`document.getElementById("nq1").children.length`), mode === "normal" ? 3 : 4, "beats a bar in the select");
      run(`document.getElementById("noteeditor").classList.remove("on");`);
    } finally { run(`S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
  }
  // no own grid: the off-16th anchor is no longer re-rounded by an untouched Save
  run(`setAppMode("learning"); S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "p", notes: [{t: 0, d: 480, p: 60, v: 90}]}]};
       S.songKey = "local/own-beat-editor-scratch.mid"; S._ownBeat = null; S.gridDiv = null; S.declaredTs = null; S.declaredPickup = null; S.songEndTick = 12 * 1920;`);
  try {
    scratchAnnos(SCRATCH);
    const before = entryLines();
    const i = val(`S.rollnotes.findIndex(n => n.text === "off the grid")`);
    openSave(i);
    assert.deepEqual(entryLines(), before, "no grid: open → Save keeps [6, 2.4321]");
  } finally { run(`S.rollnotes = []; S.songKey = null; S._ownBeat = null;`); }
});

test("own beat, editor: text-only edit keeps the anchor; a typed ruler bar 9 stores the file anchor on the ruler's line; a deleted note between open and Save changes nothing stored; a typed loop target never lands after its downbeat's note", () => {
  openWaltz("normal");
  try {
    scratchAnnos(SCRATCH);
    const at0 = val(`noteToJSON(S.rollnotes.find(n => n.text === "off the grid")).at`);
    openSave(val(`S.rollnotes.findIndex(n => n.text === "off the grid")`), `document.getElementById("ntext").value = "new words";`);
    assert.deepEqual(val(`noteToJSON(S.rollnotes.find(n => n.text === "new words")).at`), at0, "text only: same anchor");
    // ruler bar 9 beat 1 typed
    openSave(val(`S.rollnotes.findIndex(n => n.text === "new words")`), `document.getElementById("nb1").value = "9"; setBeatPair("nq1", "ns1", 1);`);
    const n9 = val(`(() => { const n = S.rollnotes.find(n => n.text === "new words"); return {t: anchorTick(n.b1, n.q1), j: noteToJSON(n)}; })()`);
    assert.ok(Math.abs(n9.t - val(`shownBarStartTick(9)`)) <= 0.5, `stored at ${n9.t}, ruler 9 at ${val(`shownBarStartTick(9)`)}`);
    assert.equal(val(`shownAnchorText(S.rollnotes.find(n => n.text === "new words"))`), "bar 9");
    // his free text naming a bar is never rewritten
    assert.ok(val(`S.rollnotes.some(n => n.text === "his words: B part from bar 9")`));
    // open the editor, delete a song note (the grid is re-found on the next read), Save unchanged: same bytes
    const before = entryLines();
    const ci = val(`S.rollnotes.findIndex(n => n.chord)`);
    run(`if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];`);
    run(`openEditor(S.rollnotes[${ci}]); const tr = S.song.tracks.find(t => t.notes.length > 5); tr.notes.splice(3, 1); S._ownBeat = null; ownBeatGrid();`);
    run(`document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    assert.deepEqual(entryLines(), before, "the grid held from open to Save");
    run(`S.song = parseMidi(new Uint8Array(_waltz).buffer, {trust: true}); S._ownBeat = null;`); // the capture back as it was
    // a typed loop target on ruler bar 3 beat 1: at or before the line and before every onset that belongs to it
    const li = val(`S.rollnotes.findIndex(n => n.loopTo !== undefined)`);
    openSave(li, `document.getElementById("nlb").value = "3"; setBeatPair("nlq", "nls", 1);`);
    const lp = val(`(() => { const n = S.rollnotes.find(n => n.loopTo !== undefined); const line = shownToTick(3, 1), e = noteEdgeTick(3);
      const first = Math.min(line, ...S.song.tracks.flatMap(t => t.notes.filter(x => x.t >= e && x.t <= line).map(x => x.t)));
      return {to: n.loopTo, line, first, text: n.text, shown: shownLoopText(n)}; })()`);
    assert.ok(lp.to <= lp.first + 1e-9 && lp.to >= lp.first - 5, JSON.stringify(lp));
    assert.equal(lp.shown, "loop: 3.1", "it reads the ruler's 3.1");
  } finally { run(`S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

// Step 4 (review A3, B14): Insert / Delete bars count the ruler's bars.
test("own beat, bar sheets: delete ruler bar 9 removes exactly the notes that belong to bar 9; insert 2 bars then delete them gives the same bytes back", () => {
  openWaltz("normal");
  try {
    scratchAnnos([{at: [7, 1], text: "later"}]);
    // a capture's music is locked in the app today (✎ Edit makes a copy); the sheets' own-beat path is proved by unlocking it here, in the harness only
    run(`songLS.setItem(draftStoreKey(S.songKey), "{}"); RULES.capture.editNotes = true;`);
    assert.ok(val(`editableSong()`), "the capture's music is editable here");
    const all = () => val(`S.song.tracks.flatMap((t, ti) => t.notes.filter(n => !n.gone).map(n => ({ti, t: n.t, p: n.p, d: n.d})))`);
    const before = all();
    const g = val(`ownBeatGrid()`);
    const in9 = before.filter(n => val(`noteShownBar(${n.t})`) === 9);
    assert.ok(in9.length > 0);
    const len = val(`noteEdgeTick(10) - noteEdgeTick(9)`), e9 = val(`noteEdgeTick(9)`);
    run(`S.playCursor = Math.round(shownToTick(9)); openDeleteBars(); document.getElementById("delb").value = "9"; document.getElementById("deln").value = "1";
         document.getElementById("delgo").dispatchEvent(new Event("click"));`);
    const after = all();
    const key = n => n.ti + ":" + n.p + ":" + n.t;
    const want = before.filter(n => !in9.includes(n)).map(n => ({...n, t: n.t >= e9 ? n.t - len : n.t}));
    assert.deepEqual(after.map(key).sort(), want.map(key).sort(), `bar 9 (${in9.length} notes) out, the rest ${len} ticks earlier; beat ${g.beat}`);
    // insert → delete: the same bytes (fresh copy)
    run(`setSong(parseMidi(new Uint8Array(_waltz).buffer, {trust: true}), ${JSON.stringify(KEY)}); S._ownBeat = null;`);
    scratchAnnos([{at: [7, 1], text: "later"}, {at: [3, 2], to: [8, 1], type: "section", label: "A"}]);
    const notes0 = all(), lines0 = entryLines();
    run(`S.playCursor = Math.round(shownToTick(5)); S.insUnit = "bars"; openInsertBars(); document.getElementById("insb").value = "5"; document.getElementById("insq").value = "1"; document.getElementById("insn").value = "2";
         document.getElementById("insgo").dispatchEvent(new Event("click"));`);
    assert.notDeepEqual(all(), notes0, "the insert moved notes");
    run(`openDeleteBars(); document.getElementById("delb").value = "5"; document.getElementById("deln").value = "2"; document.getElementById("delgo").dispatchEvent(new Event("click"));`);
    // every note back where it was; one sounding ACROSS the cut is clipped by Delete as on any song (closeGap), so its length is not compared
    const e5 = val(`noteEdgeTick(5)`), crossK = new Set(notes0.filter(n => n.t < e5 && n.t + n.d > e5).map(key));
    const mask = n => ({...n, d: crossK.has(key(n)) ? 0 : n.d});
    assert.deepEqual(all().map(mask), notes0.map(mask), "insert 2 → delete 2: the same notes");
    assert.deepEqual(entryLines(), lines0, "and the same annotation bytes");
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0; songLS.removeItem(draftStoreKey(${JSON.stringify(KEY)})); RULES.capture.editNotes = false;`); closeWaltz(); }
});

// #2750: Drum pattern counts the ruler's bars and beats as Insert / Delete bars do.
test("own beat, Drum pattern: the sheet offers the ruler's beats, and the pattern lands on the ruler's bars and beats, not the file's", () => {
  for (const mode of ["normal", "learning"]) {
    openWaltz(mode);
    try {
      run(`songLS.setItem(draftStoreKey(S.songKey), "{}"); RULES.capture.editNotes = true; document.getElementById("dpdiv").value = "2"; S.dpPattern = null;
           S.playCursor = Math.round(shownToTick(4)); document.getElementById("drumfillbtn").dispatchEvent(new Event("click"));`);
      const beats = val(`shownBeatsPerBar(ownBeatGrid())`);
      assert.equal(val(`+document.getElementById("dpfromb").value`), 4, mode + ": opens on the ruler's bar");
      assert.equal(val(`S.dpPattern[0].length`), beats * 2, mode + ": one square per half beat of the ruler's bar");
      const want = val(`[4, 5].flatMap(b => [Math.round(shownToTick(b)), Math.round(shownToTick(b, 2))])`);
      run(`globalThis._dpn = S.song.tracks.map(t => t.notes.length); S.dpPattern = S.dpPattern.map(r => r.map(() => false)); S.dpPattern[2][0] = S.dpPattern[2][2] = true;
           document.getElementById("dptob").value = "6"; document.getElementById("dpfill").dispatchEvent(new Event("click"));`);
      const got = val(`S.song.tracks.flatMap((t, ti) => t.notes.slice(_dpn[ti] || 0)).map(n => n.t).sort((a, b) => a - b)`);
      assert.equal(got.length, want.length, mode);
      got.forEach((t, i) => assert.ok(Math.abs(t - want[i]) <= 1, mode + ": " + got + " on the lines " + want));
    } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0; S.dpPattern = null; S.dpGrid = null; songLS.removeItem(draftStoreKey(${JSON.stringify(KEY)})); RULES.capture.editNotes = false;`); closeWaltz(); }
  }
});

// Code review of steps 1-4 (docs/plans/2026-12-04-own-beat-everywhere.md), must-fix 1:
// a kept end is checked against a moved start, on every song.
function plainScratch(key) {
  run(`setAppMode("learning"); S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}], tracks: [{name: "p", notes: [{t: 0, d: 480, p: 60, v: 90}]}]};
       S.song.rawNotes = null; S.chopS = 0; S.chopE = null; S.appliedChop = null; S.rollnotesReadOnly = false;
       S.songKey = ${JSON.stringify(key)}; S._ownBeat = null; S.gridDiv = null; S.declaredTs = null; S.declaredPickup = null; S.songEndTick = 16 * 1920; S.rebarArmed = false;`);
}
test("own beat review 1: moving a section's start past its kept end is refused and the entry's bytes stay", () => {
  plainScratch("local/own-beat-inverted-scratch.mid");
  try {
    scratchAnnos([{at: [5, 1], to: [8], type: "section", label: "A"}]);
    const before = entryLines();
    run(`document.getElementById("nstatus").textContent = "";`);
    openSave(0, `document.getElementById("nb1").value = "12"; setBeatPair("nq1", "ns1", 1);`);
    assert.match(val(`document.getElementById("nstatus").textContent`), /end has to come after the start/);
    assert.deepEqual(entryLines(), before, "the section is unchanged");
    // a start moved inside the kept span still saves
    openSave(0, `document.getElementById("nb1").value = "6"; setBeatPair("nq1", "ns1", 1);`);
    const j = val(`noteToJSON(S.rollnotes.find(n => n.section))`);
    assert.deepEqual([j.at, j.to], [[6, 1], [8]]);
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.songKey = null; S._ownBeat = null; document.getElementById("noteeditor").classList.remove("on");`); }
});

// must-fix 2: a text note retyped as Chop with its start left alone reads its
// shown position, so the raw cut is that tick plus the existing start chop.
test("own beat review 2: a note at bar 3 retyped as a start Chop, start untouched, cuts at the shown tick + the existing chop", () => {
  plainScratch("local/own-beat-chop-scratch.mid");
  try {
    run(`S.chopS = 1920;`);
    scratchAnnos([{at: [3, 1], text: "cut here"}, {at: [6, 1], text: "other"}]);
    run(`S.chopS = 1920;`);
    const i = val(`S.rollnotes.findIndex(n => n.text === "cut here")`);
    const retype = `document.getElementById("ntype").value = "chop"; applyEditorType(); document.getElementById("nchopmode").value = "start";`;
    openSave(i, retype);
    run(`document.getElementById("nsave").dispatchEvent(new Event("click"));`); // the two-tap: annotations shift
    const c = val(`(() => { const c = S.rollnotes.find(n => n.chopdir === "start"); return c ? {b1: c.b1, q1: c.q1, raw: (c.b1 - 1) * barTicks() + ((c.q1 || 1) - 1) * beatTicks()} : null; })()`);
    assert.ok(c, "the chop is written");
    assert.equal(c.raw, 2 * 1920 + 1920, "raw = shown bar 3 + the existing chop: " + JSON.stringify(c));
  } finally { run(`S.rollnotes = []; S.chopS = 0; finalizeNotes(); S.songKey = null; S._ownBeat = null; S.rebarArmed = false; document.getElementById("noteeditor").classList.remove("on");`); }
});

// should-fix 3: a point note reads one bar on an own grid (finalizeNotes' made-up end is not its end)
test("own beat review 3: point notes, chords and sections read one bar on the Waltz", () => {
  openWaltz("normal");
  try {
    const a9 = val(`anchorFromTick(shownToTick(9))`), a11 = val(`anchorFromTick(shownToTick(11))`);
    scratchAnnos([{at: [a9.b, a9.q], text: "point"}, {at: [a11.b, a11.q], text: "next"}, {at: [a9.b, a9.q], type: "chord", chord: "C"}]);
    assert.deepEqual(val(`shownBars(S.rollnotes.find(n => n.text === "point"))`), {b1: 9, b2: null});
    assert.deepEqual(val(`shownBars(S.rollnotes.find(n => n.chord))`), {b1: 9, b2: null});
    assert.equal(val(`annoLabel(S.rollnotes.find(n => n.text === "point"))`).includes("bar 9–"), false);
    run(`S.subOn = true; S.playCursor = Math.round(shownToTick(9)) + 2; S.lastSubtitle = undefined; updateSubtitle();`);
    assert.match(val(`(document.getElementById("subtitle").children || []).map(c => c.textContent || "").join("|")`), /^bar 9(?![–\d])/);
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0;`); closeWaltz(); }
});

// should-fix 9: a cancelled band edge drag (a second finger) puts the stored anchor back as it was, not re-snapped to the file's 16ths
test("own beat review 9: a band edge drag cancelled by a second finger keeps the ruler-typed anchors byte for byte", () => {
  openWaltz("normal");
  try {
    const a5 = val(`anchorFromTick(shownToTick(5))`), a7 = val(`anchorFromTick(shownToTick(7))`);
    scratchAnnos([{at: [a5.b, a5.q], to: [a7.b, a7.q], until: [a7.b, a7.q], type: "chord", chord: "C"}]);
    const before = entryLines();
    run(`(() => { const n = S.rollnotes.find(n => n.chord);
      S.drag = {id: 1, ptype: "touch", x: 0, y: 0, bandEdge: {n, side: "end", s0: n.start, e0: n.end, pre: annoSnapshot(), orig: {...n}}};
      setAnchorBQ(n, n.start + 200); setEndBQ(n, n.end + 300); resolveNote(n); })()`);
    assert.notDeepEqual(entryLines(), before, "the drag moved it");
    app.dispatch("roll", {type: "pointerdown", pointerId: 2, isPrimary: false, pointerType: "touch", clientX: 10, clientY: 10, button: 0});
    assert.deepEqual(entryLines(), before, "cancel: the same bytes");
  } finally { run(`S.drag = null; S.pinch = null; S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

// should-fix 6, then step 5: Ask's key-state line counts the ruler's bars like the rest of its context
test("own beat review 6 / step 5: Ask's Learning key-state line gives a ranged key in the ruler's bars, as the label does", () => {
  openWaltz("learning");
  try {
    scratchAnnos([{at: [9, 1], to: [16], type: "key", key: "C"}, {at: [17, 1], type: "key", key: "G"}]);
    const r = val(`(() => { const k = S.keyRegions[0]; return {file: "(" + k.b1 + "–" + k.b2 + ")", sb: shownBars(k)}; })()`);
    assert.notEqual(r.sb.b1, 9, "the ruler's bars differ from the file's on this capture: " + JSON.stringify(r));
    // the Ask line writes the span out, never with a dash (Josh #1137); the footer's label keeps its short form
    assert.ok(val(`askKeyStateLine()`).includes("C (bars " + r.sb.b1 + " through " + r.sb.b2 + ")"), val(`askKeyStateLine()`));
    assert.ok(!val(`askKeyStateLine()`).includes("C (bars " + val(`S.keyRegions[0].b1`) + " through"), "never the file's bars: " + val(`askKeyStateLine()`));
    assert.doesNotMatch(val(`askKeyStateLine()`), /\d–\d/, "no dash between bar numbers");
    assert.ok(val(`keyLabelState().text`).includes("C(" + r.sb.b1 + "–" + r.sb.b2 + ")"), val(`keyLabelState().text`));
  } finally { run(`S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

// the review's "older bug" check: Insert bars no longer writes a point note's made-up end as a real one
test("own beat review: inserting a bar before a point text note moves it and gives it no `to` (plain 4/4 scratch)", () => {
  plainScratch("local/own-beat-insert-scratch.mid");
  try {
    scratchAnnos([{at: [6, 1], text: "point"}, {at: [9, 1], text: "next"}]);
    assert.ok(val(`!!editableSong()`), "the scratch song is editable");
    run(`S.playCursor = barStartTick(3); S.insUnit = "bars"; openInsertBars(); document.getElementById("insb").value = "3"; document.getElementById("insq").value = "1"; document.getElementById("insn").value = "1";
         document.getElementById("insgo").dispatchEvent(new Event("click"));`);
    const j = val(`noteToJSON(S.rollnotes.find(n => n.text === "point"))`);
    assert.deepEqual(j.at, [7, 1]);
    assert.equal(j.to, undefined, JSON.stringify(j));
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.songKey = null; S._ownBeat = null; S.playCursor = 0;`); }
});

// ---- Step 5 (to-do #44 §5 + review A4, A5, A7, B10): Ask reads and writes the
// ruler's bars. Its frame is the LEARNING grid whatever the mode (review A1:
// Normal's found count never reaches the AI context), held for one act call.
test("own beat step 5: src/ask does no bar maths of its own — every bar and beat goes through model/grid.js's ask* boundary (review B10)", async () => {
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../src/ask/", import.meta.url), bad = [];
  // the code of a line: strings blanked, a // comment dropped (a "//" inside a string is code)
  const codeOf = l => {
    let out = "", q = null;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === "\\") { i++; continue; } if (c === q) { q = null; out += c; } continue; }
      if (c === "/" && l[i + 1] === "/") break;
      if (c === "\"" || c === "'" || c === "`") { q = c; out += c; continue; }
      out += c;
    }
    return out;
  };
  // every shown*() in model/grid.js whose grid parameter is `g`: a call in src/ask must pass it
  // (a defaulted g follows the live mode's ruler — Normal's found count, the leak the boundary stops)
  const gridSrc = readFileSync(new URL("../src/model/grid.js", import.meta.url), "utf8"), gAt = {};
  for (const m of gridSrc.matchAll(/export function (shown\w+)\(([^)]*)\)/g)) {
    const i = m[2].split(",").map(s => s.trim().split(/\s|=/)[0]).indexOf("g");
    if (i >= 0) gAt[m[1]] = i;
  }
  const argCount = (s, from) => { // top-level args of the call whose "(" is at s[from]
    let depth = 0, n = 0, any = false;
    for (let i = from; i < s.length; i++) {
      const c = s[i];
      if (c === "(" || c === "[" || c === "{") { depth++; if (depth === 1) continue; }
      else if (c === ")" || c === "]" || c === "}") { depth--; if (depth === 0) return any ? n + 1 : 0; }
      else if (c === "," && depth === 1) { n++; continue; }
      if (depth >= 1 && !/\s/.test(c)) any = true;
    }
    return Infinity; // runs past the line: not judged
  };
  const PPQ_OK = [/\bdoc\.ppq\b/, /marchFrame\(/]; // another song's own frame (read_song); the generators, still on the file's grid until the A8 warp
  for (const f of readdirSync(dir).filter(x => x.endsWith(".js"))) {
    readFileSync(new URL(f, dir), "utf8").split("\n").forEach((l, i) => {
      if (/^\s*import\b/.test(l)) return;
      const code = codeOf(l), where = f + ":" + (i + 1) + ": " + l.trim().slice(0, 110);
      if (/\b(barStartTick|barBeatAt|barAtTick|fullBarsCount|pickupTicks|pickupBeats|beatsPerBarDisp|effTs|ownBeatGrid|learningGrid)\b|\bbarTicks\(\)|\bbeatTicks\(\)/.test(code)) bad.push(where);
      if (/\.ppq\b/.test(code) && !PPQ_OK.some(r => r.test(code))) bad.push(where + " (ppq)");
      for (const m of code.matchAll(/\b(shown\w+)\(/g)) if (gAt[m[1]] !== undefined && argCount(code, m.index + m[0].length - 1) <= gAt[m[1]]) bad.push(where + " (" + m[1] + " with no grid)");
    });
  }
  assert.deepEqual(bad, []);
  // the guard itself: each kind of slip is caught
  assert.ok(/\bpickupBeats\b/.test(codeOf(`x = pickupBeats(); // "a"`)));
  assert.equal(codeOf(`a = "http://x"; b = barTicks()`).includes("barTicks()"), true, "a // inside a string does not hide the code after it");
  assert.equal(argCount("shownBQ(t)", 7) <= gAt.shownBQ, true, "shownBQ(t) has no grid");
  assert.equal(argCount("shownBQ(t, askGrid())", 7) <= gAt.shownBQ, false);
});

test("own beat step 5: the Ask context on the Waltz counts the ruler's bars (Learning's, in both modes), its rows hold the notes that belong to each bar, the tempo is the music's, and no meter is named", () => {
  for (const mode of ["learning", "normal"]) {
    openWaltz(mode);
    try {
      run(`S.askCaps.bridge = false; S.playCursor = Math.round(shownToTick(9, 1, learningGrid()));
           S.rangeSel = {a: Math.round(shownToTick(9, 1, learningGrid())), b: Math.round(shownToTick(11, 1, learningGrid())), cycle: false};`);
      const ctx = val(`askContext(askSpan(), askBudget())`);
      assert.match(ctx, /cursor: bar 9 beat 1\b/, mode);
      assert.match(ctx, /ruler selection: from bar 9 beat 1 up to bar 11 beat 1/, mode);
      assert.match(ctx, /notes in bars 9 through 10/, mode);
      assert.match(ctx, /meter: 4\/4/, mode);
      assert.doesNotMatch(ctx, /3\/4|\b3 beats/, mode + ": no found meter");
      assert.match(ctx, /ruler: the music's own beat/, mode);
      const want = val(`Math.round(6e7 / S.song.tempos[0].usq * beatTicks() / learningGrid().beat)`);
      assert.match(ctx, new RegExp("tempo: " + want + " bpm"), mode + ": the music's tempo");
      assert.notEqual(want, val(`Math.round(6e7 / S.song.tempos[0].usq)`));
      const rows = ctx.split("\n").filter(l => l.startsWith("bar 9: "));
      const count = rows.reduce((a, l) => a + l.slice(7).split(", ").length, 0);
      assert.equal(count, val(`S.song.tracks.flatMap(t => t.notes.filter(n => !n.gone && noteShownBar(n.t, learningGrid()) === 9)).length`), mode + ": " + rows.join(" | "));
      assert.ok(rows.some(l => /^bar 9: 1 /.test(l)), "a downbeat note reads beat 1: " + rows.join(" | "));
      // read_bars gives the same rows as the compact context
      assert.match(val(`askReadBars({from_bar: 9, to_bar: 9})`), /\n9\|1/);
    } finally { run(`S.rangeSel = null; S.playCursor = 0;`); closeWaltz(); }
  }
});

test("own beat step 5: go_to, select and the annotation actions count the ruler's bars on the Waltz; a typed key at bar 1 beat 1 is the song start (review C5)", async () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes();`);
    const line = (b, q = 1) => val(`shownToTick(${b}, ${q}, learningGrid())`);
    await app.run(`askAct({do: [{action: "go_to", bar: 9}]})`);
    assert.equal(val(`S.playCursor`), Math.round(line(9)), "go_to 9 = the ruler's line 9");
    await app.run(`askAct({do: [{action: "select", from_bar: 9, to_bar: 10, cycle: false}]})`);
    assert.deepEqual(val(`[S.rangeSel.a, S.rangeSel.b]`), [Math.round(line(9)), Math.round(line(11))]);
    // add at ruler bar 9: the same anchor the editor stores for a typed 9
    await app.run(`askAct({do: [{action: "add_annotation", kind: "note", bar: 9, beat: 1, text: "B part"}]})`);
    const a = val(`(() => { const n = S.rollnotes.find(n => n.text === "B part"); return {b: n.b1, q: n.q1, t: anchorTick(n.b1, n.q1), shown: shownAnchorText(n, learningGrid())}; })()`);
    assert.ok(Math.abs(a.t - line(9)) <= 0.5, JSON.stringify(a));
    assert.deepEqual({b: a.b, q: a.q}, val(`anchorFromTick(shownToTick(9, 1, learningGrid()))`));
    assert.equal(a.shown, "bar 9");
    // a section through ruler bar 12 (end_bar inclusive, whole bars)
    await app.run(`askAct({do: [{action: "add_annotation", kind: "section", bar: 9, end_bar: 12, text: "B"}]})`);
    const s = val(`(() => { const n = S.rollnotes.find(n => n.section && n.text === "B"); return {e: n.end, sh: shownBars(n, learningGrid())}; })()`);
    assert.deepEqual(s.sh, {b1: 9, b2: 12});
    assert.ok(Math.abs(s.e - line(13)) <= 1, "ends on the ruler's 13: " + JSON.stringify(s));
    // the context lists them in the ruler's bars
    const ctx = val(`askAnnotationsTextCompact()`);
    assert.match(ctx, /\[9\.1\] note: B part/);
    assert.match(ctx, /\[9\.1-12\.4\] section: B/);
    // edit / delete find it by the ruler's bar
    await app.run(`askAct({do: [{action: "edit_annotation", bar: 9, beat: 1, match_text: "B part", text: "B part (edited)"}]})`);
    assert.ok(val(`S.rollnotes.some(n => n.text === "B part (edited)" && Math.abs(anchorTick(n.b1, n.q1) - ${line(9)}) <= 0.5)`), "edited in place");
    await app.run(`askAct({do: [{action: "delete_annotation", bar: 9, beat: 1, match_text: "edited"}]})`);
    assert.ok(!val(`S.rollnotes.some(n => /edited/.test(n.text))`));
    // a key typed at the ruler's 1.1 covers the song (bar 1's line is a few ticks in on the Waltz)
    assert.ok(line(1) > 0.5);
    await app.run(`askAct({do: [{action: "add_annotation", kind: "key", bar: 1, beat: 1, text: "C"}]})`);
    assert.deepEqual(val(`(() => { const n = S.rollnotes.find(n => n.keydir !== undefined); return [n.b1, n.q1 || 1]; })()`), [1, 1]);
    // the act call held its grid: nothing in it read a live Normal grid
    assert.equal(val(`S.askGrid === undefined`), true);
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.rangeSel = null; S.playCursor = 0;`); closeWaltz(); }
});

test("own beat step 5: a song with no own grid gets the file's bars from every Ask boundary function, exactly as before", () => {
  plainScratch("local/own-beat-ask-nogrid.mid");
  try {
    run(`S.declaredPickup = 1;`);
    const r = val(`[askAt(3, 2), barStartTick(3) + beatTicks(), askEdge(5), barStartTick(5), askBQ(5000), barBeatAt(5000), askBarsCount(), fullBarsCount(), askBeatIn(barStartTick(4) + 240, 4), askPosText(5000), askFrameId()]`);
    assert.equal(r[0], r[1]); assert.equal(r[2], r[3]); assert.deepEqual(r[4], r[5]); assert.equal(r[6], r[7]);
    assert.equal(r[8], 1.5); assert.equal(r[9], r[5][0] + "." + Math.round(r[5][1] * 100) / 100); assert.equal(r[10], null);
  } finally { run(`S.declaredPickup = null; S.songKey = null; S._ownBeat = null;`); }
});

// review C5 in the editor: "1 / 1" typed on the Waltz stores the song start
test("own beat step 5 (review C5): a key typed in the editor at the ruler's bar 1 beat 1 is stored at the song start", () => {
  openWaltz("normal");
  try {
    run(`S.rollnotes = []; finalizeNotes(); if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];
         S.playCursor = Math.round(shownToTick(4)); openEditor(null, "key");
         document.getElementById("nb1").value = "1"; setBeatPair("nq1", "ns1", 1);
         document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    assert.deepEqual(val(`(() => { const n = S.rollnotes.find(n => n.keydir !== undefined || n.keypartial); return n ? [n.b1, n.q1 || 1] : null; })()`), [1, 1]);
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0; document.getElementById("noteeditor").classList.remove("on");`); closeWaltz(); }
});

// review C7: an editor (or bar sheet) held across a ruler he can see change
test("own beat step 5 (review C7): after a Learning ↔ Normal switch a clean editor refills from the new ruler; a typed one refuses to Save in the old frame", () => {
  openWaltz("normal");
  try {
    const a9 = val(`anchorFromTick(shownToTick(9))`);
    scratchAnnos([{at: [a9.b, a9.q], text: "nine"}]);
    run(`if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];`);
    run(`openEditor(S.rollnotes.find(n => n.text === "nine"));`);
    assert.equal(val(`document.getElementById("nb1").value`), "9");
    run(`setAppMode("learning"); applyMode();`);
    const learn = val(`String(shownBQ(S.rollnotes.find(n => n.text === "nine").start)[0])`);
    assert.notEqual(learn, "9");
    assert.equal(val(`document.getElementById("nb1").value`), learn, "clean: refilled from the Learning ruler");
    // typed, then the ruler changes: Save refuses and nothing is stored
    const before = entryLines();
    run(`document.getElementById("nb1").value = "5"; setBeatPair("nq1", "ns1", 1); setAppMode("normal"); applyMode();
         document.getElementById("nstatus").textContent = ""; document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    assert.match(val(`document.getElementById("nstatus").textContent`), /ruler changed/i);
    assert.deepEqual(entryLines(), before);
  } finally { run(`S.rollnotes = []; finalizeNotes(); document.getElementById("noteeditor").classList.remove("on");`); closeWaltz(); }
});

// review C4 + C8: Insert bars on an own grid leaves a band that ends on the cut line alone
test("own beat step 5 (review C4, C8): a section through ruler bar 8 keeps its bytes when 2 bars are inserted at 9; the movers take exact/snapped from the caller", () => {
  openWaltz("normal");
  try {
    const a5 = val(`anchorFromTick(shownToTick(5))`), a9 = val(`anchorFromTick(shownToTick(9))`);
    scratchAnnos([{at: [a5.b, a5.q], type: "section", label: "A"}]);
    run(`(() => { const n = S.rollnotes.find(n => n.section); setEndUnits(n, Math.round(shownToTick(9)), barTicks(), beatTicks(), pickupTicks(), q => +q.toFixed(4)); n.added = true; resolveNote(n); finalizeNotes(); })()`);
    run(`songLS.setItem(draftStoreKey(S.songKey), "{}"); RULES.capture.editNotes = true;`);
    const sec = () => val(`JSON.stringify(noteToJSON(S.rollnotes.find(n => n.section)))`);
    const before = sec();
    run(`S.playCursor = Math.round(shownToTick(9)); S.insUnit = "bars"; openInsertBars(); document.getElementById("insb").value = "9"; document.getElementById("insq").value = "1"; document.getElementById("insn").value = "2";
         document.getElementById("insgo").dispatchEvent(new Event("click"));`);
    assert.equal(sec(), before, "ends on the cut line: stays put");
    // C8: the grid gone by Go — the held one still decides exact vs snapped
    run(`openDeleteBars(); document.getElementById("delb").value = "9"; document.getElementById("deln").value = "2"; S.gridDiv = 4;`);
    run(`document.getElementById("delgo").dispatchEvent(new Event("click"));`);
    assert.match(val(`S.statusHistory[S.statusHistory.length - 1].text`), /ruler changed/i, "a sheet whose ruler changed refuses");
  } finally { run(`S.gridDiv = null; S.rollnotes = []; finalizeNotes(); songLS.removeItem(draftStoreKey(${JSON.stringify(KEY)})); RULES.capture.editNotes = false; S.playCursor = 0;`); closeWaltz(); }
});

// ---- Step 5 code review (2026-12-04): the VALUES that were still in the file's units
test("own beat step 5 review 1: a tempo the AI reads and writes is the music's — the header's number stored back is the file's tempo, 'slower' is slower, an untouched one keeps its bytes", async () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false;`);
    const file = val(`6e7 / S.song.tempos[0].usq`);
    const hdr = +val(`askContext(askSpan(), askBudget())`).match(/tempo: (\d+(?:\.\d+)?) bpm/)[1];
    assert.ok(Math.abs(hdr - file) > 10, "the header is scaled on the Waltz: " + hdr + " vs " + file);
    const r = await app.run(`askAct({do: [{action: "add_annotation", kind: "tempo", bar: 1, beat: 1, text: "${hdr}"}]})`);
    assert.match(String(r), new RegExp("tempo: " + hdr + "\\b"), "the reply says the AI's number: " + r);
    assert.ok(Math.abs(val(`S.rollnotes.find(n => n.tempodir !== undefined).tempodir`) - file) < 0.5, "the header's number is the file's tempo");
    assert.match(val(`askAnnotationsTextCompact()`), new RegExp("tempo: " + hdr + "\\b"), "listed in the music's bpm");
    assert.equal(val(`JSON.parse(askAnnotationsText().split("\\n").find(l => /"tempo"/.test(l))).bpm`), hdr, "the JSON block too");
    const before = val(`S.rollnotes.find(n => n.tempodir !== undefined).text`);
    await app.run(`askAct({do: [{action: "edit_annotation", bar: 1, beat: 1, match_text: "tempo", text: "${hdr}", comment: "kept"}]})`);
    assert.equal(val(`S.rollnotes.find(n => n.tempodir !== undefined).text`), before, "an untouched value keeps its stored text");
    await app.run(`askAct({do: [{action: "edit_annotation", bar: 1, beat: 1, match_text: "tempo", text: "${hdr - 10}"}]})`);
    assert.ok(val(`S.rollnotes.find(n => n.tempodir !== undefined).tempodir`) < file, "slower is slower");
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0;`); closeWaltz(); }
});

test("own beat step 5 review 2: a pickup the AI writes as 1 reads back as 1 in the context, the list and the reply; 5 is more than a ruler bar and refused; pickupCheck rounds in the grid's beats", async () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false;`);
    await assert.rejects(app.run(`askAct({do: [{action: "add_annotation", kind: "pickup", text: "5"}]})`), /less than a bar/);
    const r = await app.run(`askAct({do: [{action: "add_annotation", kind: "pickup", text: "1"}]})`);
    assert.match(String(r), /pickup: 1\b/, String(r));
    assert.match(val(`askAddPickup({text: "1"}, 1, 1, "1").note`), /starts 1 beat in/);
    assert.match(val(`askContext(askSpan(), askBudget())`), /\npickup: 1 beat —/);
    assert.match(val(`askAnnotationsTextCompact()`), /pickup: 1\b/);
    assert.equal(val(`JSON.parse(askAnnotationsText().split("\\n").find(l => /"pickup"/.test(l))).pickup`), 1);
    assert.ok(Math.abs(val(`S.declaredPickup * beatTicks()`) - val(`learningGrid().beat`)) < 0.5, "stored: one own beat in the file's beats");
    // a capture beating every 400 ticks: a typed 1 is 400 ticks, not a file quarter's 0.75
    assert.equal(val(`pickupCheck(1, {beat: 400, beatsPerBar: 4})`), +(400 / 480).toFixed(4));
    assert.throws(() => run(`pickupCheck(4.5, {beat: 400, beatsPerBar: 4})`), /less than a bar/);
    assert.equal(val(`pickupCheck(3.5, {beat: 600, beatsPerBar: 4})`), +(3.5 * 600 / 480).toFixed(4), "a beat longer than the file's: 3.5 is legal");
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0;`); closeWaltz(); }
});

test("own beat step 5 review 3: a chop the AI adds at the ruler's 12.1 cuts on that line; the list shows it where it sits and finds it there", async () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false;`);
    const want = Math.round(val(`shownToTick(12, 1, learningGrid())`));
    await app.run(`askAct({do: [{action: "add_annotation", kind: "chop", bar: 12, beat: 1, text: "end"}]})`);
    const raw = val(`(() => { const n = S.rollnotes.find(n => n.chopdir); return (n.b1 - 1) * barTicks() + ((n.q1 || 1) - 1) * beatTicks(); })()`);
    assert.ok(Math.abs(raw - want) <= 0.5, "cut at " + raw + ", the ruler's 12.1 is " + want);
    assert.ok(val(`!!learningGrid()`), "the cut song keeps its own beat");
    assert.deepEqual(val(`JSON.parse(askAnnotationsText().split("\\n").find(l => /"chop"/.test(l))).at`), [12, 1]);
    await app.run(`askAct({do: [{action: "delete_annotation", bar: 12, beat: 1, match_text: "chop"}]})`);
    assert.ok(!val(`S.rollnotes.some(n => n.chopdir)`), "found by the ruler's bar");
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.playCursor = 0;`); closeWaltz(); }
});

test("own beat step 5 review 6: go_to, play and select at bar 1 land on the song start, not the ruler's line a few ticks in", async () => {
  openWaltz("learning");
  try {
    assert.ok(val(`shownToTick(1, 1, learningGrid())`) > 0.5);
    await app.run(`askAct({do: [{action: "go_to", bar: 1}]})`);
    assert.equal(val(`S.playCursor`), 0);
    await app.run(`askAct({do: [{action: "select", from_bar: 1, to_bar: 2, cycle: false}]})`);
    assert.equal(val(`S.rangeSel.a`), 0);
    assert.equal(val(`askActBarBeat({bar: 1}, "bar", "beat", 99).tick`), 0, "play's landing");
  } finally { run(`S.rangeSel = null; S.playCursor = 0;`); closeWaltz(); }
});

test("own beat step 5 review 8: read_song of the open song and the notes export count the bars the context counts — pickup kept, whole-song grid for a parts export", () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false; S.declaredPickup = learningGrid().beat / beatTicks(); S._ownBeat = null;`);
    const ctxBars = +val(`askContext(askSpan(), askBudget())`).match(/(\d+) bars/)[1];
    const doc = `parseMidi(new Uint8Array(_waltz).buffer)`;
    const rs = val(`askReadSongText(${doc}, ${JSON.stringify(KEY)}, {})`);
    assert.equal(+rs.split("\n")[0].match(/(\d+) bars/)[1], ctxBars, rs.split("\n")[0]);
    assert.match(rs, /\nbar 0: /, "the pickup bar is bar 0, as in the context");
    // a parts export (one track) counts the song's bars, not a grid re-found on that track
    const files = val(`buildExportFiles({formats: {notes: true}, parts: [S.song.tracks.findIndex(t => t.notes.length)], split: "per_part"}, {engrave: () => []}).map(f => f.data)`);
    const all = val(`notesTxtForDoc(S.song, "w", 0, 0, 0, S.songKey, exportNotesGrid())`);
    assert.equal(files[0].split("\n")[0].match(/(\d+) bars/)[1], all.split("\n")[0].match(/(\d+) bars/)[1]);
    assert.match(files[0], /\nbar 0: |own beat/, files[0].split("\n")[0]);
  } finally { run(`S.declaredPickup = null; S._ownBeat = null; S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

// ---- Step 6: the score view and the exports on the ruler's own beat
// the bar number of the model's measure index mi (index 0 is bar 0 when the model has a pickup measure)
function scoreBars(mode) {
  openWaltz(mode);
  return val(`(() => {
    const m = buildScoreModelFor(null), g = ownBeatGrid(), first = m.first !== undefined ? m.first : m.T > 0 ? 0 : 1;
    const Q = {w: 4, h: 2, q: 1, "8": 0.5, "16": 0.25}, beats = [], starts = [], wrong = [];
    for (let k = 1; k <= 12; k++) starts.push([k, m.mStart(k - first), shownBarStartTick(k, g)]);
    for (let mi = 0; mi < m.nMeasures; mi++) {
      let most = 0;
      for (const st of m.staves) {
        if (st.drums) continue;
        let q = 0;
        for (const e of st.measures[mi] || []) {
          q += Q[e.dur] * (e.dots ? 1.5 : 1);
          if (!e.rest && !e.tieFrom) for (const r of e.refs) { const n = S.song.tracks[r.ti].notes[r.ni]; if (noteShownBar(n.t, g) !== mi + first) wrong.push([mi + first, n.t]); }
        }
        most = Math.max(most, q);
      }
      beats.push(most);
    }
    return {ts: m.ts || null, starts, beats, wrong: wrong.slice(0, 5), nWrong: wrong.length, beatsPerBar: g.beatsPerBar};
  })()`);
}
test("own beat step 6: the score's measure k starts at the ruler's bar k; a Waltz measure holds 3 beats in Normal and 4 in Learning; every note sits in the measure of its ruler bar", () => {
  try {
    for (const mode of ["normal", "learning"]) {
      const r = scoreBars(mode);
      for (const [k, got, want] of r.starts) assert.ok(Math.abs(got - want) <= 0.5, mode + ": measure for bar " + k + " starts at " + got + ", the ruler's line is " + want);
      assert.equal(Math.max(...r.beats), r.beatsPerBar, mode + ": the fullest measure holds the ruler's count: " + r.beats.slice(0, 12).join(","));
      assert.equal(r.nWrong, 0, mode + ": notes in another bar than the ruler's: " + JSON.stringify(r.wrong));
      assert.deepEqual(r.ts, mode === "normal" ? [3, 4] : [4, 4], "the voices' count is the grid's");
    }
  } finally { closeWaltz(); }
});

test("own beat step 6: the score model follows a ruler that changes (Learning ↔ Normal); no own grid = the file's measures as before", () => {
  openWaltz("normal");
  try {
    run(`S.scoreModel = buildScoreModelFor(null);`);
    assert.equal(val(`scoreModelStale()`), false);
    run(`setAppMode("learning");`);
    assert.equal(val(`scoreModelStale()`), true, "a mode switch moves the ruler: the score rebuilds");
    run(`S.scoreModel = buildScoreModelFor(null);`);
    assert.equal(val(`scoreModelStale()`), false);
    run(`S.songKey = "local/own-beat-scratch.mid"; S._ownBeat = null;`);
    const m = val(`(m => ({s: [m.mStart(0), m.mStart(3)], l: m.mLen(2), i: m.mIndex(1920 * 3 + 5), first: m.first, ts: m.ts}))(buildScoreModelFor(null))`);
    assert.deepEqual(m, {s: [0, 5760], l: 1920, i: 3, first: 1, ts: [4, 4]}, "not a capture: the file's bars");
  } finally { run(`S.scoreModel = null;`); closeWaltz(); }
});

test("own beat step 6: a score tap finds the note in a measure that does not start at a multiple of the bar (a pickup), and on the Waltz's own bars", () => {
  run(`setAppMode("learning"); S.song = {ppq: 480, timesig: [4, 4], tempos: [{tick: 0, usq: 500000, sec: 0}],
         tracks: [{name: "pulse1", notes: Array.from({length: 20}, (_, i) => ({t: i * 480, d: 400, p: 60 + (i % 5), v: 90}))}]};
       S.songKey = "local/own-beat-score-tap.mid"; S.declaredPickup = 1; S.declaredTs = null; S._ownBeat = null; S.view.x = 0; S.view.y = 0;
       S.scoreModel = buildScoreModelFor(null); S.scoreCache.clear();`);
  try {
    const tap = mi => val(`(() => {
      const m = S.scoreModel, ppt = pxPerTick(), mi = ${mi}, want = m.mStart(mi) + 7;
      S.scoreCache.set(mi, {geo: [{x0: 0, x1: 1e5, y0: -1e5, y1: 1e5, tick: want, refs: [{ti: 0, ni: 0}], ti: 0, pitches: [60]}], timeMap: [], mw: m.mLen(mi) * ppt, noteStartX: 0});
      S.playCursor = -1;
      scoreTap({x: S.RULER_W + m.mStart(mi) * ppt - S.view.x + 3, y: 200});
      return [S.playCursor, want];
    })()`);
    const [got, want] = tap(3);
    assert.equal(got, want, "measure 3 (bar 3 after the pickup) is the one tapped");
  } finally { run(`S.scoreModel = null; S.scoreCache.clear(); S.declaredPickup = null; S.selNote = null; S.playCursor = 0; S.songKey = null;`); }
});

test("own beat step 6: MusicXML and the .txt tab count the Learning grid's bars whatever the mode — same bytes from Normal and Learning, 4 beats a measure, the tempo the music's", () => {
  try {
    const files = mode => { openWaltz(mode); return val(`buildExportFiles({formats: {musicxml: true, tab: true}, parts: "all"}, {engrave: () => []}).map(f => [f.name, f.data])`); };
    const normal = files("normal"), learning = files("learning");
    assert.deepEqual(normal, learning, "files never carry Normal mode's found count");
    const xml = learning.find(f => /\.musicxml$/.test(f[0]))[1];
    assert.match(xml, /<time print-object="no"><beats>4<\/beats><beat-type>4<\/beat-type><\/time>/, "Learning: four, hidden — no meter told");
    const bpm = val(`6e7 / S.song.tempos[0].usq * beatTicks() / learningGrid().beat`);
    const per = +xml.match(/<per-minute>([\d.]+)<\/per-minute>/)[1];
    assert.ok(Math.abs(per - bpm) < 0.6, "the tempo of the music's beat: " + per + " vs " + bpm.toFixed(2));
    const nMeasures = val(`buildScoreModelFor(new Set(S.song.tracks.map((t, i) => i)), learningGrid()).nMeasures`);
    const first = xml.slice(0, xml.indexOf("</part>"));
    assert.equal((first.match(/<measure /g) || []).length, nMeasures, "one measure per ruler bar");
    for (const m of first.split("<measure ").slice(1)) {
      const sum = [...m.split("<backup>")[0].matchAll(/<note>(?!<chord\/>)[\s\S]*?<duration>(\d+)<\/duration>/g)].reduce((a, x) => a + +x[1], 0);
      assert.ok(sum <= 4 * 8, "a measure holds at most four beats: " + sum);
    }
    const tab = learning.find(f => /-tab\.txt$/.test(f[0]));
    if (tab) assert.match(tab[1], new RegExp("♩ = " + Math.round(bpm) + "\\b"), "the tab's tempo is the music's");
    for (const [, d] of learning) assert.doesNotMatch(String(d), /3\/4|beats>3</, "no found meter in a file");
  } finally { closeWaltz(); }
});

// ---- Step 7: the query tools and .notes.txt on the Learning grid (review A1: files and analysis sessions never see Normal's count)
test("own beat step 7: the published .notes.txt counts the Learning ruler's bars on the Waltz — same bytes in Normal and Learning and with a custom grid on; no meter found, no key", () => {
  try {
    const txt = (mode, gridDiv) => { openWaltz(mode); run(`S.gridDiv = ${gridDiv || null}; S.rollnotes = []; finalizeNotes();`); return val(`notesTxtFor()`); };
    const learning = txt("learning"), normal = txt("normal"), custom = txt("learning", 6);
    assert.equal(normal, learning, "Normal mode's found count never reaches the file");
    assert.equal(custom, learning, "the device's custom grid toggle never reaches the file");
    assert.match(learning.split("\n")[0], /bars on the music's own beat/, learning.split("\n")[0]);
    assert.match(learning, /\n# bars count the ruler\b/, "the one header line Q9 asks for");
    assert.doesNotMatch(learning, /3\/4|~|key:/, "no found meter, no key");
    // a row's beats sit on the ruler: the bass's downbeat in bar 9 reads beat 1
    openWaltz("learning");
    const want = val(`(() => { const g = learningGrid(), e0 = noteEdgeTick(9, g), e1 = noteEdgeTick(10, g); return S.song.tracks.map(t => t.notes.filter(n => n.t >= e0 && n.t < e1).length); })()`);
    const tracks = learning.split("\n## track ").slice(1);
    tracks.forEach((block, i) => {
      const row = block.split("\n").find(l => /^bar 9: /.test(l));
      assert.equal(row ? row.split(", ").length : 0, want[i], "track " + (i + 1) + " bar 9 holds the notes that belong to ruler bar 9");
    });
  } finally { run(`S.gridDiv = null;`); closeWaltz(); }
});

test("own beat step 7: the query tools read the Learning ruler's bars on a capture (one header line, no meter), an FF1 capture on its file's grid exactly as before", async () => {
  const q = await import("../tools/query-lib.mjs");
  const doc = await q.loadSong("albums/nes/final-fantasy-ii/waltz.mid");
  assert.ok(doc.grid, "the Waltz has its own beat in the tools");
  assert.equal(doc.grid.beatsPerBar, 4, "Learning's count (nothing declared): four");
  openWaltz("learning");
  try {
    const line9 = val(`shownToTick(9, 1, learningGrid())`);
    assert.ok(Math.abs(q.parseBQ(doc, "9.1") - line9) < 0.5, "9.1 is the ruler's line");
    assert.equal(q.fmtBQ(doc, Math.round(line9) - 2), "9.1", "a note a hair early reads on its line");
    assert.equal(q.fmtBQ(doc, line9 + doc.grid.beat * 1.5), "9.2.5");
  } finally { closeWaltz(); }
  // the CLI: a header line, the onset of the bar-9 downbeat on 9.1
  const { execFileSync } = await import("node:child_process");
  const at = execFileSync(process.execPath, ["tools/at.mjs", "albums/nes/final-fantasy-ii/waltz.mid", "9.1"], {cwd: new URL("..", import.meta.url), encoding: "utf8"});
  assert.match(at, /^# bars count the ruler/m, at.split("\n")[0]);
  assert.match(at, /onset 9\.1 .*starts here/, at);
  assert.doesNotMatch(at, /\d\/\d|meter|key/i, "no meter, no key");
  // FF1: no own grid, the file's frame byte for byte
  const ff1 = await q.loadSong("albums/nes/final-fantasy-i/songs/overworld.mid");
  assert.equal(ff1.grid, null);
  assert.equal(q.fmtBQ(ff1, ff1.barTicks * 8 + ff1.beatTicks), "9.2");
  assert.equal(q.parseBQ(ff1, "9.2"), ff1.barTicks * 8 + ff1.beatTicks + (ff1.pickupTicks || 0));
});

// ---- The tempo on screen agrees with the AI (step 5 review 1's open question): the music's beat
test("own beat: the LCD, the song's bpm label and the tempo field read the music's bpm, as ✦ Ask does; a typed one is stored in the file's, an untouched one keeps its bytes; no own grid = the file's", () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false; S.playRate = 1; if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];`);
    const file = val(`6e7 / S.song.tempos[0].usq`), music = val(`askBpmShown(6e7 / S.song.tempos[0].usq)`);
    assert.ok(Math.abs(music - file) > 10);
    run(`S.lcdCache = null; updateLCD(); updateSongMeta();`);
    assert.equal(val(`document.getElementById("lcdtempo").textContent`), String(music), "the LCD says what the AI says");
    assert.match(val(`document.getElementById("songmeta").textContent`), new RegExp("^" + music + "bpm"));
    run(`openEditor(null, "tempo", {atStart: true});`);
    assert.equal(val(`document.getElementById("ntempo").value`), String(music), "the field prefills the music's bpm");
    run(`document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    assert.ok(Math.abs(val(`S.rollnotes.find(n => n.tempodir !== undefined).tempodir`) - file) < 0.5, "stored in the file's quarters: playback unchanged");
    // an existing one: shown scaled, Save untouched = same bytes, a typed slower one is slower
    scratchAnnos([{at: [1, 1], type: "tempo", bpm: 132}]);
    const before = val(`S.rollnotes.find(n => n.tempodir !== undefined).text`);
    run(`openEditor(S.rollnotes.find(n => n.tempodir !== undefined));`);
    assert.equal(val(`document.getElementById("ntempo").value`), String(+val(`askBpm(132)`).toFixed(2)), "2 decimals, so retyping it is a no-op");
    run(`document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    assert.equal(val(`S.rollnotes.find(n => n.tempodir !== undefined).text`), before, "open → Save keeps the stored text");
    run(`openEditor(S.rollnotes.find(n => n.tempodir !== undefined)); document.getElementById("ntempo").value = "${music - 20}"; document.getElementById("nsave").dispatchEvent(new Event("click"));`);
    const slower = val(`S.rollnotes.find(n => n.tempodir !== undefined).tempodir`);
    assert.ok(slower < 132 && Math.abs(slower - (music - 20) * val(`learningGrid().beat / beatTicks()`)) < 0.01, "typed in the music's bpm: " + slower);
    // no own grid: the file's bpm, as before
    run(`S.songKey = "local/own-beat-scratch.mid"; S._ownBeat = null; S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdtempo").textContent`), String(Math.round(file)));
  } finally { run(`S.rollnotes = []; finalizeNotes(); document.getElementById("noteeditor").classList.remove("on");`); closeWaltz(); }
});

// steps 6–7 review, must-fix 1: the field shows the stored tempo exactly when there is no own grid
test("own beat review 6-7 (1): a stored tempo 112.5 on a plain song opens as 112.5, not 113", () => {
  plainScratch("local/own-beat-tempo-scratch.mid");
  try {
    run(`if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];`);
    scratchAnnos([{at: [1, 1], type: "tempo", bpm: 112.5}]);
    run(`openEditor(S.rollnotes.find(n => n.tempodir !== undefined));`);
    assert.equal(val(`document.getElementById("ntempo").value`), "112.5");
  } finally { run(`S.rollnotes = []; finalizeNotes(); document.getElementById("noteeditor").classList.remove("on"); S.songKey = null;`); }
});

test("own beat review 6-7 (3): Normal mode with a found x/8 — the LCD and the tempo field say Ask's bpm (the quarter), and a typed one round-trips", () => {
  openWaltz("normal");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.askCaps.bridge = false; S.playRate = 1; if (typeof document.querySelectorAll !== "function") document.querySelectorAll = () => [];
         ownBeatGrid(); S._ownBeat.found = {...S._ownBeat.found, meter: [6, 8]};`);
    assert.equal(val(`ownBeatGrid().ts[1]`), 8, "the case: Normal's grid counts eighths");
    const ask = val(`askBpmShown(6e7 / S.song.tempos[0].usq)`);
    run(`S.lcdCache = null; updateLCD();`);
    assert.equal(val(`document.getElementById("lcdtempo").textContent`), String(ask), "the LCD says what the AI says");
    assert.ok(Math.abs(val(`fileBpmFromShown(shownBpm(132))`) - 132) < 0.01, "shown → stored is the same line");
  } finally { run(`S._ownBeat = null; S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

test("own beat review 6-7 (2): the ☰ Notes list and band text of a tempo entry show the music's bpm on an own grid; the stored text is untouched", () => {
  openWaltz("learning");
  try {
    scratchAnnos([{at: [1, 1], type: "tempo", bpm: 132}]);
    const n = `S.rollnotes.find(x => x.tempodir !== undefined)`;
    assert.equal(val(`shownTempoText(${n})`), "tempo: " + val(`Math.round(shownBpm(132))`));
    assert.equal(val(`${n}.text`), "tempo: 132", "stored text kept");
    run(`S.songKey = "local/own-beat-scratch.mid"; S._ownBeat = null;`);
    assert.equal(val(`shownTempoText(${n})`), "tempo: 132", "no own grid: the stored text");
  } finally { run(`S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

test("own beat review 6-7 (4): the .notes.txt of a song that is not open counts its declared pickup, as the open song's does", () => {
  openWaltz("learning");
  try {
    run(`S.rollnotes = []; finalizeNotes(); S.declaredPickup = 2; S._ownBeat = null;`);
    const open = val(`notesTxtFor()`);
    run(`S.declaredPickup = null; S._ownBeat = null; S._ownBeatDocs.clear();`);
    const doc = `{...S.song}`; // the same notes, handed in as Publish all hands another song's draft
    assert.equal(val(`notesTxtFor(${doc}, ${JSON.stringify(KEY)}, null, 2)`), open, "same bar 1 as the open song");
    assert.notEqual(val(`notesTxtFor(${doc}, ${JSON.stringify(KEY)}, null, 0)`), open, "the pickup matters here");
  } finally { run(`S.declaredPickup = null; S._ownBeat = null;`); closeWaltz(); }
});

test("own beat review 6-7 (6): the tools put a note up to half a 16th early in the bar its .notes.txt row does", async () => {
  const q = await import("../tools/query-lib.mjs");
  const doc = await q.loadSong("albums/nes/final-fantasy-ii/waltz.mid");
  const line9 = q.parseBQ(doc, "9.1"), early = Math.round(line9 - doc.grid.beat / 4 * 0.3);
  assert.match(q.fmtBQ(doc, early), /^9\.0\.9/, "bar 9 at beat 0.9x, as the row reads it: " + q.fmtBQ(doc, early));
  assert.match(q.fmtBQ(doc, Math.round(line9 - doc.grid.beat / 4 * 0.7)), /^8\.4\.8/, "past half a 16th: the bar before");
  assert.equal(q.lenUnit(doc), "b");
  assert.deepEqual(q.frameTag(doc), {frame: "ruler"});
});

test("own beat review 6-7 (8): a declared count shorter than the music before bar 1 cuts it as the ruler does — no measure longer than a bar, measure 0's number is the ruler's", () => {
  openWaltz("learning");
  try {
    run(`S.declaredTs = [2, 4]; S.declaredPickup = 2.5; S._ownBeat = null;`);
    const r = val(`(() => {
      const g = ownBeatGrid(), m = buildScoreModelFor(null, g), Q = {w: 4, h: 2, q: 1, "8": 0.5, "16": 0.25};
      const lens = [], starts = [];
      for (let mi = 0; mi < 6; mi++) lens.push(m.staves.reduce((a, st) => Math.max(a, (st.measures[mi] || []).reduce((s, e) => s + Q[e.dur] * (e.dots ? 1.5 : 1), 0)), 0));
      for (let k = m.first + 1; k <= 4; k++) starts.push([k, m.mStart(k - m.first), shownToTick(k, 1, g)]);
      return {first: m.first, lens, starts, bpb: g.beatsPerBar, origin: g.origin, bar: g.beat * g.beatsPerBar, head: m.vHead, vbt: m.vbt};
    })()`);
    assert.ok(r.origin > r.bar, "the case: bar 1 is more than a bar in (" + r.origin + " vs " + r.bar + ")");
    assert.equal(r.first, -1, "bars −1, 0, 1 … as the ruler draws them");
    assert.ok(r.head > 0 && r.head <= r.vbt, "measure 0 at most a bar: " + r.head);
    for (const l of r.lens) assert.ok(l <= r.bpb, "no measure overfills: " + r.lens.join(","));
    for (const [k, got, want] of r.starts) assert.ok(Math.abs(got - want) <= 0.5, "measure for bar " + k + " starts on the ruler's line: " + got + " vs " + want);
    const xml = val(`buildExportFiles({formats: {musicxml: true}, parts: "all"}, {engrave: () => []}).map(f => f.data)[0]`);
    assert.match(xml, /<measure number="-1" implicit="yes">/);
    assert.match(xml, /<measure number="0" implicit="yes">/);
    assert.match(xml, /<measure number="1">/);
  } finally { run(`S.declaredTs = null; S.declaredPickup = null; S._ownBeat = null;`); closeWaltz(); }
});

// ---- Cheap leftovers from the step 5 review (open-items)
test("own beat leftover: seamParsePos takes beat 3 of a 3-beat own bar whose length divides to a hair under 3", () => {
  const beat = 341.33975, bar = beat * 3;
  assert.ok(Math.floor(bar / beat) < 3, "the float case this guards");
  const t = val(`seamParsePos("5.3", ${bar}, ${beat}, 5)`);
  assert.ok(t !== null && Math.abs(t - (5 + 4 * bar + 2 * beat)) < 1e-6, "beat 3 is in the bar: " + t);
  assert.equal(val(`seamParsePos("5.4", ${bar}, ${beat}, 5)`), null, "beat 4 still is not");
});

test("own beat leftover (step 5 review 7): an annotation typed ON the ruler's bar 10 moves with its music when 2 bars are inserted there", () => {
  openWaltz("normal");
  try {
    const a10 = val(`anchorFromTick(shownToTick(10))`);
    scratchAnnos([{at: [a10.b, a10.q], text: "ten"}]);
    const A = val(`Math.round(shownToTick(10))`);
    const start = val(`S.rollnotes.find(n => n.text === "ten").start`);
    assert.ok(start < A, "the typed anchor sits a hair under the rounded line (the case): " + start + " vs " + A);
    run(`openGapShift(noteEdgeTick(10), Math.round(2 * shownBarLen()), {exact: true, line: ${A}}); finalizeNotes();`);
    assert.equal(val(`shownBars(S.rollnotes.find(n => n.text === "ten")).b1`), 12, "it reads bar 12, with its music");
  } finally { run(`S.rollnotes = []; finalizeNotes();`); closeWaltz(); }
});

// ---- To-do #44 web leftovers (open-items "Bars on the music's own beat")
test("own beat leftover: ✦ Annotate counts the ruler's bars on the Waltz — its windows, the NOTES it sends, his annotations it lists and clashes with, and the anchors it writes; Learning still refuses it", () => {
  openWaltz("normal");
  try {
    run(`S.rollnotes = []; finalizeNotes();`);
    const g = val(`learningGrid()`), line = (b, q = 1) => val(`shownToTick(${b}, ${q}, learningGrid())`);
    assert.ok(g, "the Waltz has an own grid");
    assert.equal(val(`annotateBarCosts().length`), val(`shownBarsCount(learningGrid())`), "one window cost per ruler bar");
    assert.notEqual(val(`annotateBarCosts().length`), val(`fullBarsCount()`), "not the file's bar count (the case)");
    const req = val(`annotateRequest({from: 9, to: 10, nBars: shownBarsCount(learningGrid()), bpb: 4, kinds: {sections: true, chords: true, keys: true}, budget: askBudget(), title: "t"})`);
    const notes = req.slice(req.indexOf("NOTES:\n") + 7);
    assert.equal(notes, val(`askSpanNotesCompact(noteEdgeTick(9, learningGrid()), noteEdgeTick(11, learningGrid()), askBudget().span + 400)`), "the NOTES are the ruler's bars 9 through 10");
    assert.match(req, /meter: 4 beats per bar/);
    assert.doesNotMatch(req, /3 beats|3\/4/, "no found meter");
    // his own section on ruler bars 9 through 10 (stored in the file's frame)
    const a9 = val(`anchorFromTick(shownToTick(9, 1, learningGrid()))`), a11 = val(`anchorFromTick(shownToTick(11, 1, learningGrid()))`);
    scratchAnnos([{at: [a9.b, a9.q], until: [a11.b, a11.q], type: "section", label: "His"}]);
    assert.match(val(`annotateTheirs(9, 10, 4).join("\\n")`), /^\[9\.1 - 10\.4\] section: His/, "listed in the ruler's bars");
    const items = [{kind: "section", bar: 9, beat: 1, endBar: 10, endBeat: null, text: "B"}, {kind: "section", bar: 13, beat: 1, endBar: 16, endBeat: null, text: "C"},
                   {kind: "chord", bar: 13, beat: 2, endBar: 13, endBeat: 3, text: "G"}];
    const r = val(`(() => { const r = annotateOverlaps(${JSON.stringify(items)}, S.rollnotes, 4); return {acc: r.accepted.map(x => x.text), skip: r.skipped.map(x => x.text)}; })()`);
    assert.deepEqual(r, {acc: ["C", "G"], skip: ["B"]}, "his section on the ruler's 9 through 10 wins over an estimate there");
    run(`annotateWrite(${JSON.stringify(items.slice(1))}, {model: "m", at: "x"});`);
    const w = val(`(() => { const s = S.rollnotes.find(n => n.ai && n.section), c = S.rollnotes.find(n => n.ai && n.chord);
      return {s: annoTicks(s), sb: shownBars(s, learningGrid()), c: annoTicks(c)}; })()`);
    assert.deepEqual(w.sb, {b1: 13, b2: 16});
    assert.ok(Math.abs(w.s[0] - line(13)) <= 0.5 && Math.abs(w.s[1] - line(17)) <= 1, "section C on the ruler's 13 up to 17: " + JSON.stringify(w.s));
    assert.ok(Math.abs(w.c[0] - line(13, 2)) <= 0.5 && Math.abs(w.c[1] - line(13, 4)) <= 1, "chord G from 13.2 through beat 3: " + JSON.stringify(w.c));
    run(`annotateWrite(${JSON.stringify(items.slice(1))}, {model: "m", at: "y"});`);
    assert.equal(val(`S.rollnotes.filter(n => n.ai).length`), 2, "a re-run replaces its own estimates on the same ruler span");
    // Learning: still never reachable
    run(`setAppMode("learning");`);
    assert.match(val(`annotateGate()`), /Normal mode only/);
  } finally { run(`S.rollnotes = []; finalizeNotes(); songLS.removeItem(notesStoreKey());`); closeWaltz(); }
});

test("own beat leftover: ✦ Annotate on a song with no own grid sends and writes the file's bars exactly as before", () => {
  plainScratch("local/own-beat-annotate-nogrid.mid");
  try {
    run(`setAppMode("normal"); S.rollnotes = []; finalizeNotes();`);
    assert.equal(val(`annotateBarCosts().length`), val(`fullBarsCount()`));
    run(`annotateWrite([{kind: "chord", bar: 3, beat: 2, endBar: 3, endBeat: 3, text: "G"}], {model: "m", at: "x"});`);
    assert.deepEqual(val(`(() => { const j = noteToJSON(S.rollnotes[0]); return [j.at, j.to]; })()`), [[3, 2], [3, 3]]);
  } finally { run(`S.rollnotes = []; finalizeNotes(); songLS.removeItem(notesStoreKey()); setAppMode("learning"); S.songKey = null; S._ownBeat = null;`); }
});

// the Waltz with its music unlocked (the harness only: a capture's notes are locked in the app)
function unlockWaltz() { run(`songLS.setItem(draftStoreKey(S.songKey), "{}"); RULES.capture.editNotes = true;`); }
function relockWaltz() { run(`songLS.removeItem(draftStoreKey(${JSON.stringify(KEY)})); localStorage.removeItem("ff1roll-edits-" + ${JSON.stringify(KEY)}); RULES.capture.editNotes = false; drTakes = []; bsTakes = [];`); }
const allNotes = () => val(`S.song.tracks.map(t => t.notes.map(n => [n.t, n.d, n.p, !!n.gone]))`);
function addedSince(before) { return val(`S.song.tracks.flatMap((t, ti) => t.notes.slice(${JSON.stringify(before.map(t => t.length))}[ti] || 0).filter(n => !n.gone).map(n => ({ti, t: n.t, d: n.d})))`); }
// onsets: the song's own note onsets — a kick that follows the bass lands on the captured bass note itself
function onOwnSixteenths(hits, g, from, to, onsets = []) {
  const s = g.beat / 4;
  for (const h of hits) {
    const u = (h.t - g.origin) / s;
    assert.ok(Math.abs(u - Math.round(u)) * s <= 1.5 || onsets.some(t => Math.abs(t - h.t) <= 1), "on an own 16th or on his note: " + h.t + " (" + (u - Math.round(u)).toFixed(3) + " of a 16th off)");
    assert.ok(h.t >= from && h.t < to, "inside the ruler's bars: " + h.t + " in [" + from + ", " + to + ")");
  }
}
test("own beat leftover (review A8): the Drummer and the Bassist on the ruler's bars 9 through 10 write on the music's beat — every onset on an own 16th inside those bars, lengths in own beats; his notes keep their ticks; one undo; the stored overlay holds the real ticks", async () => {
  openWaltz("learning");
  unlockWaltz();
  try {
    // read before the call: the take's notes change the note count, and the grid is found again from them
    const g = val(`learningGrid()`), from = val(`noteEdgeTick(9, learningGrid())`), to = val(`noteEdgeTick(11, learningGrid())`), line9 = val(`shownToTick(9, 1, learningGrid())`);
    const before = allNotes();
    await app.run(`askAct({do: [{action: "drummer", from_bar: 9, to_bar: 10, seed: 7, fills: 0}]})`);
    const dr = addedSince(before);
    assert.ok(dr.length >= 8, "the Drummer wrote hits: " + dr.length);
    onOwnSixteenths(dr, g, from, to, before.flat().map(n => n[0]));
    const grid16 = dr.filter(h => { const u = (h.t - g.origin) / (g.beat / 4); return Math.abs(u - Math.round(u)) * g.beat / 4 <= 1.5; });
    assert.ok(grid16.length >= dr.length - 4, "all but the bass-following kicks on own 16ths: " + grid16.length + " of " + dr.length);
    assert.ok(dr.some(h => Math.abs(h.t - line9) <= 1.5), "a hit on the ruler's bar 9 downbeat");
    assert.deepEqual(allNotes().slice(0, before.length).map((t, i) => t.slice(0, before[i].length)), before, "his notes untouched");
    const ov = val(`JSON.parse(localStorage.getItem(editsKey())).added.map(n => n.t).sort((a, b) => a - b)`);
    assert.deepEqual(ov, dr.map(h => h.t + val(`S.chopS`)).sort((a, b) => a - b), "the saved overlay holds the real ticks");
    run(`editUndoPop();`);
    assert.deepEqual(addedSince(before), [], "one undo takes the take (and its kit track) away");
    // the Bassist: chug eighths on the music's beat, each under half an own beat
    const b2 = allNotes();
    await app.run(`askAct({do: [{action: "bassist", from_bar: 9, to_bar: 10, track: "new", style: "chug", seed: 3}]})`);
    const bs = addedSince(b2);
    assert.ok(bs.length >= 8, "the Bassist wrote notes: " + bs.length);
    onOwnSixteenths(bs, g, from, to);
    for (const h of bs) assert.ok(h.d <= g.beat * 0.5 + 1, "an eighth's length in own beats: " + h.d);
    assert.deepEqual(allNotes().slice(0, b2.length).map((t, i) => t.slice(0, b2[i].length)), b2, "his notes untouched");
  } finally { run(`while (S.editUndo.length) editUndoPop();`); relockWaltz(); closeWaltz(); }
});

test("own beat leftover (review A4): a Write part take is read on the grid its request was made on, though the ruler changed while the writer worked", () => {
  openWaltz("learning");
  try {
    const ti = val(`S.song.tracks.findIndex((t, i) => t.notes.length && !trackIsDrums(i))`);
    const line9 = val(`Math.round(shownToTick(9, 1, learningGrid()))`);
    run(`globalThis.__pw = pwRequest({ti: ${ti}, fromBar: 9, toBar: 10, writer: "claude-sonnet"});`);
    run(`S.declaredTs = [3, 4]; S._ownBeat = null;`);
    assert.notEqual(val(`Math.round(shownToTick(9, 1, learningGrid()))`), line9, "the ruler moved (the case)");
    const take = val(`pwTakeOf("claude-sonnet", {notes: [{bar: 9, beat: 1, dur_beats: 1, pitch: "C4"}]}, __pw.win)`);
    assert.ok(take.hits && take.hits.length === 1, JSON.stringify(take));
    assert.equal(take.hits[0].t, line9, "bar 9 of the ruler the request counted");
  } finally { run(`delete globalThis.__pw;`); closeWaltz(); }
});

test("own beat leftover (step 5 review notes): askDrummerRange pulls a section's end back half a 16th only on an own grid — a file-frame section reaching into bar 4 covers bar 4", () => {
  plainScratch("local/own-beat-drrange.mid");
  try {
    scratchAnnos([{at: [3, 1], to: [4, 1], until: [4, 1.1], type: "section", label: "Z"}]);
    assert.ok(val(`S.rollnotes[0].end - barStartTick(4)`) < 60, "the end is less than half a 16th into bar 4 (the case): " + val(`S.rollnotes[0].end`));
    assert.deepEqual(val(`askDrummerRange({section: "Z"})`), {fromBar: 3, toBar: 4});
  } finally { run(`S.rollnotes = []; finalizeNotes(); S.songKey = null; S._ownBeat = null;`); }
});

test("own beat leftover (step 1–4 review): Publish all clears the not-open songs' own-beat cache when it ends, also when it fails", async () => {
  run(`S._ownBeatDocs.set("x", {song: null, n: 0, found: null});
       globalThis.__real = {pendingSongs, writeToken}; pendingSongs = () => ["albums/x/y.mid"]; writeToken = () => null;
       jobs = jobs.filter(j => j.kind !== "publishall"); globalThis.__job = publishAllJobStart(() => {});`);
  try {
    for (let i = 0; i < 50 && val(`__job.state`) === "running"; i++) await new Promise(r => setImmediate(r));
    assert.notEqual(val(`__job.state`), "running");
    assert.equal(val(`S._ownBeatDocs.size`), 0);
  } finally { run(`pendingSongs = __real.pendingSongs; writeToken = __real.writeToken; jobs = jobs.filter(j => j.id !== __job.id); localStorage.removeItem("ff1roll-jobs"); delete globalThis.__job;`); }
});
