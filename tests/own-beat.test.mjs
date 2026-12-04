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

// should-fix 6: Ask's key-state line counts the file's bars like the rest of its context until step 5
test("own beat review 6: Ask's Learning key-state line gives a ranged key in the file's bars; the label keeps the ruler's", () => {
  openWaltz("learning");
  try {
    scratchAnnos([{at: [9, 1], to: [16], type: "key", key: "C"}, {at: [17, 1], type: "key", key: "G"}]);
    const r = val(`(() => { const k = S.keyRegions[0]; return {file: "(" + k.b1 + "–" + k.b2 + ")", sb: shownBars(k)}; })()`);
    assert.notEqual(r.sb.b1, 9, "the ruler's bars differ from the file's on this capture: " + JSON.stringify(r));
    assert.ok(val(`askKeyStateLine()`).includes("C" + r.file), val(`askKeyStateLine()`));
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
