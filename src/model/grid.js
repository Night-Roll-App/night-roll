import { S } from "../state.js";
import { barTicks } from "./rollnotes.js";
import { songLS } from "../platform/songstore.js";
import { originOf } from "./provenance.js";
import { appMode } from "../platform/mode.js";
import { findOwnBeat } from "../theory/own-beat.js";

// grid phase origin, set IN the grid sheet (bar.beat)
export function pencilTicks() { return Math.max(1, Math.round(S.song.ppq * S.pencilDur)); }
export function isTripletDur(d) { // 1/6, 1/3, 2/3 — *6 lands on an integer, *4 doesn't
  return Math.abs(d * 6 - Math.round(d * 6)) < 1e-3 && Math.abs(d * 4 - Math.round(d * 4)) > 1e-3;
}
// cached: does the song contain 32nd-resolution material?
export function songHas32nds() {
  if (S._has32 !== null) return S._has32;
  const q8 = Math.round(S.song.ppq / 8), q4 = Math.round(S.song.ppq / 4);
  S._has32 = S.song.tracks.some((tr, ti) => {
    const drums = trackIsDrums(ti); // a drum HIT's duration is synthesis detail,
    // not rhythm (the fill writes 60-tick hits) — only its onset counts
    return tr.notes.some(n => !n.gone &&
      ((n.t % q4 !== 0 && n.t % q8 === 0) ||
       (!drums && n.d % q4 !== 0 && n.d % q8 === 0 && n.d < q4 * 2)));
  });
  return S._has32;
}
export function moveSnapTicks() { // 16th grid normally; triplet steps while a T duration
  // is active; 32nds ONLY when the song actually CONTAINS them (Josh's final
  // spec: presence is the only trigger — to bootstrap, pencil a 32nd on the
  // beat and the whole grid upgrades so you can drag it to the offbeat)
  if (S.gridDiv) return Math.max(1, Math.round(barTicks() / S.gridDiv)); // custom grid outranks all
  if (isTripletDur(S.pencilDur)) return Math.max(1, Math.round(S.song.ppq / 6)); // the finest triplet step (a 16th-triplet), not the picked length: triplets slide a little at a time (Josh, Terminal #352)
  // picking the 32nd duration upgrades the grid too, same as triplets do
  // (Josh, 2026-10-03: "with 32nd selected, notes still drag only in 16ths")
  if (S.pencilDur > 0 && S.pencilDur <= 0.125 + 1e-6) return Math.max(1, Math.round(S.song.ppq * 0.125));
  return Math.max(1, Math.round(S.song.ppq * (songHas32nds() ? 0.125 : 0.25)));
}
// cursor placement on the ruler/strip (Josh, 2026-10-03): a TAP lands on the
// nearest 8th — the usual target; finer spots are reached by dragging, which
// steps in 32nds (or the triplet/custom grid while one is active)
export function cursorTapSnapTicks() { return Math.max(1, Math.round(S.song.ppq / 2)); }
export function cursorDragSnapTicks() {
  if (S.gridDiv || isTripletDur(S.pencilDur)) return moveSnapTicks();
  return Math.max(1, Math.round(S.song.ppq / 8));
}
export function gridAnchorTick() { // grid phase origin — typed into the grid sheet
  // (Josh's 14.2 case: the figure starts mid-bar, so the cells must run FROM
  // there — bar lines stay drawn but stop being snap targets)
  return Math.max(0, Math.round((S.gridAnchor.b - 1) * barTicks() + (S.gridAnchor.q - 1) * beatTicks()));
}
export function snapTickAbs(tick) { // nearest grid LINE, honoring a custom grid's anchor
  const g = moveSnapTicks();
  if (!S.gridDiv) return Math.max(0, Math.round(tick / g) * g);
  const cell = barTicks() / S.gridDiv, a = gridAnchorTick();
  return Math.max(0, Math.round(a + Math.round((tick - a) / cell) * cell));
}
// "Keep its spot, but lines pull" (Ableton's rule; docs/plans/2026-10-10-note-movement.md M2):
// a dragged point (note start, or an edge) lands on whichever is nearer the
// finger — the nearest grid line (custom grid: from its anchor) or its own
// spot plus whole steps of g. Under half a step of sideways motion it stays
// put: an off-grid point would otherwise jump to a line on a wobble (#358).
// Returns the delta in ticks.
export function snapKeepSpot(orig, rawDelta, g) {
  const k = Math.round(rawDelta / g);
  if (k === 0) return 0;
  const want = orig + rawDelta;
  let line;
  if (S.gridDiv) {
    const cell = barTicks() / S.gridDiv, a = gridAnchorTick();
    line = Math.round(a + Math.round((want - a) / cell) * cell);
  } else line = Math.round(want / g) * g;
  line = Math.max(0, line);
  return Math.abs(line - want) <= Math.abs(orig + k * g - want) ? line - orig : k * g;
}
// Pencil placement off the roll (fall view, score): under a custom grid a tap
// is one CELL — 6/bar gives quarter triplets, 12/bar eighth triplets — the
// same rule the roll pencil already followed (Josh, 2026-09-12)
export function pencilCellAt(tick) {
  if (S.gridDiv) return {t: gridCellStart(tick), snap: moveSnapTicks()};
  const snap = pencilTicks();
  return {t: Math.max(0, Math.round(tick / snap) * snap), snap};
}
// the pencil's own cell: the picked value's grid — 8th picked, taps land on
// 8ths even in a song whose move grid went 32nd-fine (Josh, 2026-10-04: "it's
// always shifted off by a bit"); dotted values use their plain value's grid,
// triplets their triplet step. Drags still fine-tune on moveSnapTicks.
export function pencilGridTicks() {
  if (isTripletDur(S.pencilDur)) return pencilTicks();
  return Math.max(1, Math.round(S.song.ppq * 4 / (S.pencilNV || 4 / S.pencilDur)));
}
export function gridCellStart(tick) { // pencil cell floor — one continuous phase from
  // the anchor, so cells never drift whatever the division
  const g = pencilGridTicks();
  if (!S.gridDiv) return Math.floor(tick / g) * g;
  const cell = barTicks() / S.gridDiv, a = gridAnchorTick();
  return Math.round(a + Math.floor((tick - a) / cell) * cell);
}
// [num, den] from a "timesig: N/D" directive; null = undeclared
// meter is analysis: until the user declares it, everything runs on a
// neutral 4/4 ruler — the MIDI's meter meta drives nothing visible
export function effTs() { return S.declaredTs || [4, 4]; }
export function beatsPerBarEff() { const t = effTs(); return t[0] * 4 / t[1]; }
// bar length in QUARTERS (tick math)
// the displayed/counted beat is the denominator note: eighths in 6/8, so
// anchors read [1.4] = fourth eighth — the way compound meters are counted
export function beatTicks() { return S.song.ppq * 4 / effTs()[1]; }
export function beatsPerBarDisp() { return effTs()[0]; }
// The pickup frame (#1190–#1192, docs/plans/2026-11-27-pickup-bar.md §3): a
// `pickup: P` directive says the song's first P counted beats are the pickup
// (anacrusis) and bar 1 — the first full bar — starts at tick T = P·beatTicks.
// Bar 0 is a full-length virtual bar ending at T (only its last P beats exist),
// so a one-beat pickup in 4/4 puts the first note at bar 0 beat 4. No pickup:
// T = 0 and every formula below is the old one. EVERY tick ↔ bar conversion
// goes through these — a hand-written `(b - 1) * bt` or `floor(t / bt) + 1`
// is wrong the day a pickup exists.
export function pickupBeats() { return S.declaredPickup || 0; }
export function pickupTicks() { return pickupBeats() ? pickupBeats() * beatTicks() : 0; } // 0 without a pickup, and without touching S.song (tools run this before a song is set)
export function barStartTick(b) { return pickupTicks() + (b - 1) * barTicks(); }
export function barAtTick(t) { return Math.floor((t - pickupTicks()) / barTicks()) + 1; }
// [bar, beat] of a tick in a frame whose bar 1 starts at T, with bt/qt given:
// signed floor division, so a tick before T reads bar 0 with a beat in
// 1 … beats — the ONE conversion reframeAnchors, setEndUnits and the readouts share
export function frameBQ(tick, T, bt, qt) {
  const rel = tick - T;
  const bar = Math.floor(rel / bt + 1e-9) + 1;
  return [bar, (rel - (bar - 1) * bt) / qt + 1];
}
export function barBeatAt(tick) { return frameBQ(tick, pickupTicks(), barTicks(), beatTicks()); }
// the song's bar count in the pickup frame: full bars after T (the pickup bar is "and a pickup", never counted)
export function fullBarsCount() { return Math.max(1, Math.ceil((S.songEndTick - pickupTicks()) / barTicks() - 1e-9)); }
// ---- The music's own beat (Josh #1797, #1823; theory/own-beat.js) ----
// A capture's ticks are time: FF2's Waltz beats every ~360 of its 480 ticks, so
// bar lines on the file's quarter drift off the music. For a capture whose notes
// keep one steady beat off the file's grid, the DRAWN grid (roll lines, ruler
// numbers and ticks, the strip band, the fall view) stands on that beat.
// Draw-only: barTicks/beatTicks, snapping, anchors and the readouts keep the
// file's frame — annotations are stored in it (a loop at [18,2]), and moving the
// frame would move them. Learning mode takes the beat and bar 1 only: the bar's
// count is his declared timesig, else the neutral 4 — a bar of the found count
// would tell him the meter. Normal mode counts the bars as found (an estimate,
// like its other analysis). A custom grid (S.gridDiv) keeps the file's lines.
// null = draw the file's grid as always.
//
// The grid is a function of (the song's notes, his declared timesig and pickup,
// the mode), so it is built by one pure function over those (to-do #44 review
// A2): ownBeatGrid(mode) is the open song's wrapper, ownBeatGridFor(song, key,
// frame) any other song's (read_song, Publish all, the query tools). Anything
// written to disk or read by an analysis session passes mode "learning" (review
// A1: Normal's found count never reaches a file), whatever appMode() says.
function ownBeatNotes(song) {
  const notes = [];
  song.tracks.forEach((tr, ti) => {
    if (tr.kind === "audio") return;
    const kit = tr.drumsMark !== undefined ? tr.drumsMark : tr.drums !== undefined ? tr.drums : trackFileDrums(tr);
    for (const x of tr.notes) if (!x.gone) notes.push({tick: x.t, dur: x.d, midi: x.p, voice: ti, isKit: kit});
  });
  return notes.sort((a, b) => a.tick - b.tick || a.voice - b.voice);
}
function noteCount(song) { let n = 0; for (const tr of song.tracks) n += tr.notes.length; return n; }
// found = findOwnBeat's {quarter, barOne, meter}; ts = his declared [n, d] or null;
// pickupT = his declared pickup in ticks (0 = none)
function ownGridFrom(found, ts, pickupT, mode) {
  if (!found) return null;
  const t = ts || (mode === "normal" ? found.meter : [4, 4]);
  const beat = found.quarter * 4 / t[1];
  let origin = found.barOne;
  if (pickupT) origin += Math.round((pickupT - origin) / beat) * beat; // his bar 1 wins, moved onto the music's beat
  return {beat, origin, beatsPerBar: t[0], group: t[1] >= 8 && t[0] % 3 === 0 ? 3 : 0, ts: t};
}
export function ownBeatGrid(mode) {
  if (!S.song || S.gridDiv) return null;
  let c = S._ownBeat;
  // originOf parses the draft: asked again every 2 s, not every frame (album.json's nsf block may land after the song opens)
  if (!c || c.key !== S.songKey || c.song !== S.song || Date.now() - c.at > 2000) {
    const cap = originOf(S.songKey) === "capture";
    c = S._ownBeat = {key: S.songKey, at: Date.now(), cap, song: c && c.song, n: c && c.n, found: c && c.found};
  }
  if (!c.cap) return null; // before the notes are counted: a song that is not a capture never reads its music here
  const n = noteCount(S.song);
  if (c.song !== S.song || c.n !== n) { c.song = S.song; c.n = n; c.found = findOwnBeat(ownBeatNotes(S.song), S.song.ppq); }
  return ownGridFrom(c.found, S.declaredTs, S.declaredPickup ? pickupTicks() : 0, mode || appMode());
}
// the open song's grid as files and analysis sessions see it: always Learning's (review A1)
export function learningGrid() { return ownBeatGrid("learning"); }
// Any song's grid: frame = {ts: declared [n, d] or null, pickup: declared beats or 0,
// mode: "learning" (the default — files) | "normal", gridDiv}. key decides "capture".
export function ownBeatGridFor(song, key, frame = {}) {
  if (!song || frame.gridDiv || originOf(key) !== "capture") return null;
  if (song === S.song && key === S.songKey && frame.ts === undefined && frame.pickup === undefined) return ownBeatGrid(frame.mode || "learning"); // the open song: its own frame and cache
  const n = noteCount(song);
  let c = S._ownBeatDocs.get(key);
  if (!c || c.song !== song || c.n !== n) { c = {song, n, found: findOwnBeat(ownBeatNotes(song), song.ppq)}; S._ownBeatDocs.set(key, c); }
  const ts = frame.ts || null, P = frame.pickup || 0;
  return ownGridFrom(c.found, ts, P ? P * song.ppq * 4 / (ts || [4, 4])[1] : 0, frame.mode || "learning");
}
// ---- The mapping layer (to-do #44, docs/plans/2026-12-04-own-beat-everywhere.md §2) ----
// Stored anchors stay [b.q] in the FILE's frame; these map them to the ruler's
// bars for what a person or the AI reads, and back for what is typed. Every
// function takes the grid `g` explicitly (undefined = the open song's, null =
// no own grid: the file's frame, exactly as before), so a sheet or an Ask turn
// captures one grid and uses it to the end (review A4). The grid is a straight
// line, so both directions are exact.
// [bar, beat] (beat fractional, 1-based) of tick t in the shown frame
export function shownBQ(t, g = ownBeatGrid()) { return g ? frameBQ(t, g.origin, g.beat * g.beatsPerBar, g.beat) : barBeatAt(t); }
// the tick of a shown bar/beat (fractional; callers round where a whole tick is meant)
export function shownToTick(bar, beat = 1, g = ownBeatGrid()) {
  return g ? g.origin + (bar - 1) * g.beat * g.beatsPerBar + (beat - 1) * g.beat : barStartTick(bar) + (beat - 1) * beatTicks();
}
export function shownBarLen(g = ownBeatGrid()) { return g ? g.beat * g.beatsPerBar : barTicks(); }
export function shownBeatLen(g = ownBeatGrid()) { return g ? g.beat : beatTicks(); }
export function shownBeatsPerBar(g = ownBeatGrid()) { return g ? g.beatsPerBar : beatsPerBarDisp(); }
// The ONE way a typed shown position becomes a stored anchor: the whole tick →
// the file's {b, q}, q at the writer's 4 decimals (a q that rounds onto the next
// bar line is that bar's beat 1)
export function anchorFromTick(t) {
  const [b, qRaw] = barBeatAt(Math.round(t));
  const q = +qRaw.toFixed(4);
  return q >= beatsPerBarDisp() + 1 ? {b: b + 1, q: 1} : {b, q};
}
// the file-frame tick of a stored anchor (resolveNote's formula, without touching the note)
export function anchorTick(b, q) { return barStartTick(b) + ((q || 1) - 1) * beatTicks(); }
// an annotation's [start, exclusive end or null] in file ticks
export function annoTicks(n) {
  const start = anchorTick(n.b1, n.q1);
  const end = n.until ? anchorTick(n.until[0], n.until[1]) : hasEnd(n) ? barStartTick(n.b2) + (n.q2 || beatsPerBarDisp()) * beatTicks() : null;
  return [start, end];
}
// shownPosParts with an explicit grid (a captured note sits up to ~16% of a step
// off the found grid: a tenth of a 16th still reads on it)
export function shownPosPartsG(t, g) {
  if (!g) return posParts(t);
  let u = (Math.max(0, t) - g.origin) / (g.beat / 4);
  const near = Math.round(u);
  if (Math.abs(u - near) <= 0.1) u = near;
  return posCount(u, 4 * g.beatsPerBar);
}
// an annotation's anchor text in the shown frame; no grid = posAnchorText, byte for byte.
// The end reads as the file's form does: "–8" (through bar 8), "–8 beat 2" (through
// beat 2), else the exact "until bar 8 beat 2&" — wherever it really falls (Q8).
export function shownAnchorText(n, g = ownBeatGrid()) {
  if (!g || n.chopdir) return posAnchorText(n); // chop anchors are raw capture coordinates
  const [s, e] = annoTicks(n);
  const head = posShort(shownPosPartsG(s, g));
  if (e === null) return head;
  const p = shownPosPartsG(e, g);
  if (!p.syl && !p.pct) {
    if (p.beat === 1) return head + "–" + (p.bar - 1);
    return head + "–" + p.bar + " beat " + (p.beat - 1);
  }
  return head + " until bar " + p.bar + " beat " + posBeatWord(p);
}
// an annotation's first and last bar in the shown frame, {b1, b2 (null = no end)}:
// the band tooltips, subtitle, challenge title and key label. No grid: its own numbers.
export function shownBars(n, g = ownBeatGrid()) {
  if (!g || n.chopdir) return {b1: n.b1, b2: hasEnd(n) ? n.b2 : null};
  const [s0, e0] = annoTicks(n);
  const s = typeof n.start === "number" ? n.start : s0;
  const e = !hasEnd(n) ? null : typeof n.end === "number" ? n.end : e0; // a point note's n.end is finalizeNotes' made-up one (the next note), not its end
  const b1 = shownPosPartsG(s, g).bar;
  if (e === null || e === undefined) return {b1, b2: null};
  const p = shownPosPartsG(e, g);
  return {b1, b2: Math.max(b1, p.beat === 1 && !p.syl && !p.pct ? p.bar - 1 : p.bar)};
}
// a loop target tick → "B.Q" in the shown frame (Q at 2 decimals, the form the
// editor writes); and a loop: entry's text with its target re-read that way
// A typed own-beat target is stored just before its line (ownLoopTarget, below),
// so a target up to half an own 16th early reads as that line; anything else
// reads where it is.
export function shownLoopBQ(tick, g = ownBeatGrid()) {
  if (g) {
    const u = (tick - g.origin) / (g.beat / 4), n = Math.round(u);
    if (n - u >= 0 && n - u < 0.5) tick = g.origin + n * g.beat / 4;
  }
  const [b, qRaw] = shownBQ(tick, g);
  let bar = b, q = +qRaw.toFixed(2);
  if (q >= shownBeatsPerBar(g) + 1) { bar++; q = 1; }
  return [bar, q];
}
export function shownLoopTarget(tick, g = ownBeatGrid()) { const [b, q] = shownLoopBQ(tick, g); return b + "." + q; }
// A loop target typed as a shown bar/beat → the stored "B.Q" (file frame, Q at 2
// decimals as today). On an own grid (review B11) the 2-decimal value is rounded
// DOWN from the earliest onset that belongs to that line (else the line itself),
// so the return never lands just after the downbeat's note and skips it.
export function ownLoopTarget(bar, beat, g = ownBeatGrid()) {
  if (!g) return bar + "." + beat;
  const line = Math.max(0, shownToTick(bar, beat, g)), edge = line - g.beat / 8;
  let t = line;
  if (S.song) for (const tr of S.song.tracks) for (const n of tr.notes) if (!n.gone && n.t >= edge && n.t < t) t = n.t;
  const [fb, fq] = barBeatAt(Math.max(0, t));
  return fb + "." + Math.max(1, Math.floor(fq * 100 + 1e-6) / 100);
}
export function shownLoopText(n, g = ownBeatGrid()) {
  if (!g || n.loopTo === undefined) return n.text;
  return n.text.replace(/^loop:\s*\d+(?:\.\d+(?:\.\d+)?)?/, "loop: " + shownLoopTarget(n.loopTo, g));
}
// Which bar a NOTE belongs to (review A3): captured notes sit a little off the
// ruler's lines, so a note is in the bar of its nearest own 16th, and a span edge
// for notes is the line pulled back half a 16th, as the first whole tick at or
// after it (a note at tick t is in bar b iff noteEdgeTick(b) <= t < noteEdgeTick(b + 1)).
// Cursor landings and anchors keep the line itself. No grid: the bar line.
export function noteEdgeTick(bar, g = ownBeatGrid(), beat = 1) {
  if (!g) return Math.round(shownToTick(bar, beat, null));
  return Math.max(0, Math.ceil(shownToTick(bar, beat, g) - g.beat / 8 - 1e-9));
}
export function noteShownBar(t, g = ownBeatGrid()) {
  if (!g) return barAtTick(t);
  const u = Math.round((t - g.origin) / (g.beat / 4) + 1e-9);
  return Math.floor(u / (4 * g.beatsPerBar)) + 1;
}
// a length in shown beats ↔ ticks (Ask's write_notes lengths, durations in the context)
export function shownBeatsToTicks(beats, g = ownBeatGrid()) { return beats * shownBeatLen(g); }
export function shownTicksToBeats(ticks, g = ownBeatGrid()) { return ticks / shownBeatLen(g); }
// Map a part written on the file's grid onto the own beat (review A8): a generator
// writes N bars as today (file ticks from fileT0), and every onset and length
// goes through the grid's straight line from shownT0. Whole ticks.
export function ownWarpTick(t, fileT0, shownT0, g) {
  if (!g) return t;
  return Math.round(shownT0 + (t - fileT0) * g.beat / beatTicks());
}
// a short stamp naming the frame, so an Ask turn can tell the grid changed under it
export function gridStamp(g = ownBeatGrid()) {
  return g ? "own " + g.beat.toFixed(2) + "@" + g.origin.toFixed(1) + "/" + g.beatsPerBar : "file " + barTicks() + "@" + pickupTicks();
}
// The SHOWN bars (to-do #44, docs/plans/2026-12-04-own-beat-readout.md): what a
// person reads or types as a bar number (LCD, Go to bar, a note's hover line, the
// canvas label) counts the bars the ruler draws. Display only — anchors, the
// annotation editor, generators and Ask keep barAtTick/barStartTick, the frame
// annotations are stored in. No own grid: the file's frame, exactly as before.
export function shownPosParts(t, g = ownBeatGrid()) { return shownPosPartsG(t, g); }
export function shownPosText(t, g = ownBeatGrid()) { const p = shownPosPartsG(t, g); return "bar " + p.bar + " beat " + posBeatWord(p); }
export function shownBarAtTick(t, g = ownBeatGrid()) {
  return g ? Math.floor((t - g.origin) / (g.beat * g.beatsPerBar) + 1e-9) + 1 : barAtTick(t);
}
export function shownBarStartTick(b, g = ownBeatGrid()) {
  return g ? Math.round(g.origin + (b - 1) * g.beat * g.beatsPerBar) : barStartTick(b);
}
export function shownBarsCount(g = ownBeatGrid()) {
  return g ? Math.max(1, Math.ceil((S.songEndTick - g.origin) / (g.beat * g.beatsPerBar) - 1e-9)) : fullBarsCount();
}
// the lowest bar Go to bar reaches: 0 when music (a pickup, or notes before the found bar 1) precedes bar 1
export function shownFirstBar(g = ownBeatGrid()) {
  return g ? (g.origin >= 1 ? 0 : 1) : pickupBeats() ? 0 : 1;
}
// The own grid's lines with t0 <= t < t1, `sub` lines per beat: {t, beat (on a
// beat), bar (its number at a bar line — 0 and below before bar 1 — else null), group}
export function ownGridLines(g, t0, t1, sub = 1) {
  const step = g.beat / sub, out = [];
  for (let k = Math.ceil((t0 - g.origin) / step - 1e-9); ; k++) {
    const t = g.origin + k * step;
    if (t >= t1) break;
    if (((k % sub) + sub) % sub !== 0) { out.push({t, beat: false, bar: null, group: false}); continue; }
    const b = k / sub, onBar = ((b % g.beatsPerBar) + g.beatsPerBar) % g.beatsPerBar === 0;
    out.push({t, beat: true, bar: onBar ? Math.floor(b / g.beatsPerBar) + 1 : null, group: !onBar && !!g.group && b % g.group === 0});
  }
  return out;
}
// The own grid's bar line nearest tick t, a whole tick (the bar magnets of the
// ruler and the cursor, input/gestures.js); null = no own grid.
export function ownNearBarTick(t) {
  const g = ownBeatGrid();
  if (!g) return null;
  const bar = g.beat * g.beatsPerBar;
  return Math.max(0, Math.round(g.origin + Math.round((t - g.origin) / bar) * bar));
}
export function secDepthCap() { // device pref, per song: how many section levels show
  const v = S.songKey ? songLS.getItem("ff1roll-secdepth-" + S.songKey) : null;
  return v === null ? 99 : Math.max(0, +v);
}
// "noise" = the NES noise channel — percussion by hardware definition
export const DRUM_NAME_RE = /drum|percussion|kit|noise|dpcm/i;
// What the FILE says about a track, with no mark of the song's: a kit marker
// (kit:1 — always written on channel 10), channel 10 notes, or a kit name. The
// voice menu's Drums checkbox (#1140) compares the mark against this: a mark
// that only repeats the file is cleared instead of written (back to auto).
export function trackFileDrums(tr) {
  return !!tr.kit || DRUM_NAME_RE.test(tr.name) || tr.notes.some(x => x.ch === 9);
}
export function trackIsDrums(ti) {
  const tr = S.song.tracks[ti];
  if (tr.kind === "audio") return false; // "drums-di.wav" is a take, not a kit
  if (tr.drumsMark !== undefined) return tr.drumsMark; // the Drums checkbox's mark (drums=1 / drums=0): the track: directive's `drums`, finalizeNotes — beats the name and channel 10
  if (tr.drums === undefined) tr.drums = trackFileDrums(tr);
  return tr.drums;
}

// A hand-marked drum track keeps its captured pitches (G4…); tr.kitPlay (finalizeNotes: guessKit over its
// distinct pitches, derived at load and stored nowhere) maps each to the GM drum key it plays and shows as.
export function kitKeyOf(tr, p) { return tr.kitPlay ? (tr.kitPlay.get(p) ?? p) : p; }
// GM percussion key names (35–81). A drum hit's readout names the drum, never a pitch (Josh #1164: "percussion notes should not show up as music notes").
export const GM_DRUM_NAMES = {35: "Acoustic bass drum", 36: "Bass drum", 37: "Side stick", 38: "Snare", 39: "Hand clap", 40: "Electric snare",
  41: "Low floor tom", 42: "Closed hi-hat", 43: "High floor tom", 44: "Pedal hi-hat", 45: "Low tom", 46: "Open hi-hat", 47: "Low-mid tom",
  48: "Hi-mid tom", 49: "Crash cymbal", 50: "High tom", 51: "Ride cymbal", 52: "Chinese cymbal", 53: "Ride bell", 54: "Tambourine",
  55: "Splash cymbal", 56: "Cowbell", 57: "Crash cymbal 2", 58: "Vibraslap", 59: "Ride cymbal 2", 60: "Hi bongo", 61: "Low bongo",
  62: "Mute hi conga", 63: "Open hi conga", 64: "Low conga", 65: "High timbale", 66: "Low timbale", 67: "High agogo", 68: "Low agogo",
  69: "Cabasa", 70: "Maracas", 71: "Short whistle", 72: "Long whistle", 73: "Short guiro", 74: "Long guiro", 75: "Claves",
  76: "Hi wood block", 77: "Low wood block", 78: "Mute cuica", 79: "Open cuica", 80: "Mute triangle", 81: "Open triangle"};
// The name a drum-track note shows as (its kit key, so a hand-marked kit reads like it plays); null on a pitched track.
export function drumHitName(ti, p) {
  if (!trackIsDrums(ti)) return null;
  return GM_DRUM_NAMES[kitKeyOf(S.song.tracks[ti], p)] || "Drum";
}

export function snapBeat(q) { return Math.round((q - 1) / 0.25) * 0.25 + 1; }
// Position words — one formatter for every readout (LCD, note status line,
// clip/Drummer/Bassist messages, annotation list), option B of
// docs/plans/2026-10-07-cursor-position-readout.md: bar, the counted beat
// ("2" "2e" "2&" "2a") and, only off that 16th grid, "+NN%" of the way into
// the 16th. Beat = beatTicks() (the meter's denominator), so 6/8's & is a 16th.
// Display only: stored anchors and file formats never change.
export const POS_SYL = ["", "e", "&", "a"];
// u = 16ths since BAR 1's start (negative inside a pickup bar, #1192 — signed
// floor division, so the pickup reads bar 0 and its own counted beat); perBar
// = 16ths per bar
export function posCount(u, perBar) {
  let n = Math.floor(u + 1e-9), pct = Math.round((u - n) * 100);
  if (pct >= 100) { n++; pct = 0; }
  const bar = Math.floor(n / perBar) + 1, k = n - (bar - 1) * perBar;
  return {bar, beat: Math.floor(k / 4) + 1, syl: POS_SYL[k % 4], pct};
}
export function posParts(t) {
  // per-file ppq: a 16th may be a fractional tick count; a captured note one
  // tick off the grid still reads on it (never "1a +99%")
  const sx = beatTicks() / 4, tol = Math.min(1, sx / 8);
  let u = (Math.max(0, Math.round(t)) - pickupTicks()) / sx;
  const near = Math.round(u);
  if (Math.abs(u - near) * sx <= tol + 1e-9) u = near;
  return posCount(u, 4 * effTs()[0]);
}
export function posAnchor(b, q) { return posCount((b - 1) * 4 * effTs()[0] + ((q || 1) - 1) * 4, 4 * effTs()[0]); } // bar 0 reads "bar 0", never clamped to 1 (#1192 C5)
export function posBeatWord(p) { return p.beat + p.syl + (p.pct ? " +" + p.pct + "%" : ""); }
export function posText(t) { const p = posParts(t); return "bar " + p.bar + " beat " + posBeatWord(p); }
export function posShort(p) { return "bar " + p.bar + (p.beat === 1 && !p.syl && !p.pct ? "" : " beat " + posBeatWord(p)); }
// a band HAS an end when b2 is a number — bar 0 included (#1192: a chord inside the pickup ends in bar 0, and `n.b2 ?` read 0 as "no end")
export function hasEnd(n) { return n.b2 !== null && n.b2 !== undefined; }
export function posAnchorText(n) { // an annotation's b1/q1(–b2/q2) — q2 is the inclusive end beat, absent = the whole bar; `until` (#1179) = the exact exclusive end
  const head = posShort(posAnchor(n.b1, n.q1));
  if (!hasEnd(n)) return head;
  if (n.until) { const u = posAnchor(n.until[0], n.until[1]); return head + " until bar " + u.bar + " beat " + posBeatWord(u); }
  if (n.q2 === null || n.q2 === undefined) return head + "–" + n.b2;
  const e = posAnchor(n.b2, n.q2);
  return head + "–" + e.bar + " beat " + posBeatWord(e);
}
