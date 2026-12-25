import { LETTER_PC } from "../theory/chords.js";
import { S, prof } from "../state.js";
import { barTicks } from "../model/rollnotes.js";
import { sfAt } from "../model/song.js";
import { trackIsDrums } from "../model/grid.js";
import { trackShown } from "./roll.js";
import { isComposition } from "../model/provenance.js";
import { trackColor } from "./roll.js";
import { SF_MAJOR } from "../theory/chords.js";
import { pxPerTick } from "./roll.js";
import { sfDeclaredAt } from "../model/song.js";
import { SHARP_SPELL } from "../theory/chords.js";
import { spellFor } from "../theory/chords.js";
import { effTs } from "../model/grid.js";
import { drawRangeTints } from "./roll.js";
import { ctx } from "./roll.js";
import { css } from "./roll.js";
import { drawLasso } from "./roll.js";
import { secToTick } from "../midi/parse.js";
import { heardSec } from "../audio/transport.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { findTuplets, tupletOnset, tupletEnd, tupletPieces } from "../model/tuplets.js";
import { kitBar, kitWindows } from "../model/kit-notes.js";
import { CLEFS, partClef } from "../model/part-clef.js";
import { pickupTicks, beatTicks, ownBeatGrid, gridStamp } from "../model/grid.js";

// ---------------------------------------------------------------- score view
export const VF = (() => {
  try { return Vex.Flow.Stave ? Vex.Flow : Vex; } catch (e) { return null; }
})();
// cached clef/key/time column
export const STAVE_H = 100, SCORE_TOP = 18, SCORE_PAD = 50, SCORE_INTRO_W = 100;
// Drum-chart conventions (handoff spec): staff positions are ROLES, not
// pitches — kick bottom space, snare 3rd space, toms by size, hats above the
// top line; x-heads for metal; stems up = hands, down = feet.
export const DRUM_SCORE = {
  35: {key: "f/4", x: false, hand: false}, 36: {key: "f/4", x: false, hand: false}, // kicks
  44: {key: "d/4", x: true,  hand: false},                                          // hat pedal
  37: {key: "c/5", x: true,  hand: true},                                           // side stick
  38: {key: "c/5", x: false, hand: true}, 40: {key: "c/5", x: false, hand: true},   // snares
  41: {key: "a/4", x: false, hand: true}, 43: {key: "a/4", x: false, hand: true},   // floor toms
  45: {key: "d/5", x: false, hand: true}, 47: {key: "d/5", x: false, hand: true},   // mid toms
  48: {key: "e/5", x: false, hand: true}, 50: {key: "e/5", x: false, hand: true},   // high toms
  42: {key: "g/5", x: true,  hand: true}, 46: {key: "g/5", x: true,  hand: true},   // hats
  49: {key: "a/5", x: true,  hand: true},                                           // crash
  51: {key: "f/5", x: true,  hand: true},                                           // ride
};
export function drumScoreRole(gm) { return DRUM_SCORE[gm] || {key: "c/5", x: true, hand: true}; }
// The 8 below a clef is small and stands under it, clear of the staff.
function addClef(stave, clef) { stave.addClef(CLEFS[clef].vex, "default", CLEFS[clef].octave ? "8vb" : undefined); }
export function vexKey(pitch, spell) {
  const s = spell[pitch % 12];
  const naturalPc = LETTER_PC[s.letter];
  const accSemis = s.acc === "#" ? 1 : s.acc === "b" ? -1 : s.acc === "##" ? 2 : s.acc === "bb" ? -2 : 0;
  // octave of the *letter*: derive from the letter's natural pitch nearest this note
  const letterMidi = pitch - accSemis;
  const octave = Math.floor(letterMidi / 12) - 1;
  return s.letter.toLowerCase() + (s.acc || "") + "/" + octave;
}
// duration decomposition: ticks -> notated pieces (greedy, tied)
export function durationPieces(ticks, ppq) {
  const table = [
    [4 * ppq, "w", 0], [3 * ppq, "h", 1], [2 * ppq, "h", 0], [1.5 * ppq, "q", 1],
    [ppq, "q", 0], [0.75 * ppq, "8", 1], [0.5 * ppq, "8", 0],
    [0.375 * ppq, "16", 1], [0.25 * ppq, "16", 0],
  ];
  const out = [];
  let rem = ticks;
  let guard = 0;
  while (rem >= 0.25 * ppq - 1 && guard++ < 32) {
    const hit = table.find(([tk]) => tk <= rem + 1);
    if (!hit) break;
    out.push({dur: hit[1], dots: hit[2], ticks: hit[0]});
    rem -= hit[0];
  }
  return out.length ? out : [{dur: "16", dots: 0, ticks: 0.25 * ppq}];
}
export function buildScoreModelImpl() {
  S.scoreModel = null;
  S.scoreCache.clear();
  S.scoreIntro = null;
  if (!VF || !S.song) return;
  S.scoreModel = buildScoreModelFor(null);
}
// The model over a track set, pure over S.song — no VexFlow anywhere in the
// body, so Export score / tab (session/export-score.js) builds it in the vm
// harness and for any part filter without touching S.scoreModel (the view's
// own, always the shown set). trackSet: a Set of track indices, or null =
// the tracks the score view shows (trackShown: H flag, hide-drums).
export function buildScoreModelFor(trackSet, g = ownBeatGrid()) {
  const inSet = ti => trackSet ? trackSet.has(ti) : trackShown(ti);
  const grid = S.song.ppq / 4; // 16th grid
  // The frame the measures are cut in (to-do #44 §6). Everything below works in
  // NOTATION ticks v: no own grid = the file's ticks (the pickup frame, #1192
  // review C6: measure 0 = [0, T) when a pickup exists). On a capture's own beat
  // (g: the view passes the ruler's, exports the Learning grid) the time axis is
  // warped so an own beat is a file-length beat, v = vT + (t − origin)·qv/g.beat,
  // starts and lengths quantized there; measure 0 exists only when tick 0 sits at
  // least half a 16th before bar 1. Each piece keeps its file tick (tickOf) for the
  // tick-linear layout, the playhead and hit-testing, so measure k starts at the
  // ruler's bar k. obRegridded is the same straight line (theory/own-beat.js).
  const qv = g ? S.song.ppq * 4 / g.ts[1] : beatTicks();
  const sc = g ? qv / g.beat : 1;
  const vT = g ? Math.max(0, -Math.round(-g.origin * sc / grid) * grid) : pickupTicks();
  const bt = g ? qv * g.beatsPerBar : barTicks(); // notation ticks per measure
  const toV = g ? t => vT + (t - g.origin) * sc : t => t;
  const tickOf = g ? v => Math.max(0, Math.round(g.origin + (v - vT) / sc)) : v => v;
  let lastV = 0;
  S.song.tracks.forEach(tr => tr.notes.forEach(n => { if (!n.gone) lastV = Math.max(lastV, toV(n.t + n.d)); }));
  // the music before bar 1 is cut as the ruler cuts it (steps 6–7 review 8): a
  // declared count shorter than that stretch gives bars 0, −1, … — P measures, the
  // first (index 0) partial, `head` long; no own grid: one pickup measure, [0, T)
  const T = vT, P = T > 0 ? (g ? Math.ceil(T / bt - 1e-9) : 1) : 0, H = T - Math.max(0, P - 1) * bt;
  const nMeasures = P ? P + Math.max(1, Math.ceil((lastV - T) / bt - 0.05)) : Math.max(1, Math.ceil(lastV / bt - 0.05));
  const vStart = mi => P ? (mi === 0 ? 0 : H + (mi - 1) * bt) : mi * bt;
  const vLen = mi => P && mi === 0 ? H : bt;
  const vIndex = v => P ? (v < H ? 0 : Math.floor((v - H) / bt) + 1) : Math.floor(v / bt);
  // the measures in FILE ticks (layout, playhead, taps): the ruler's lines
  const fBar = g ? g.beat * g.beatsPerBar : bt, fT = g ? g.origin : T, fH = fT - Math.max(0, P - 1) * fBar;
  const mStart = !g ? vStart : mi => P ? (mi === 0 ? 0 : fH + (mi - 1) * fBar) : fT + mi * fBar;
  const mLen = !g ? vLen : mi => P && mi === 0 ? fH : fBar;
  const mIndex = !g ? vIndex : t => P ? (t < fH ? 0 : Math.floor((t - fH) / fBar + 1e-9) + 1) : Math.max(0, Math.floor((t - fT) / fBar + 1e-9));
  const sf0 = sfAt(0);
  const staves = [];
  // the triplets, found over every melodic part, so a part printed alone reads as it does in the score
  const melodic = S.song.tracks.map((tr, ti) => trackIsDrums(ti) || tr.kind === "audio" ? [] : tr.notes);
  const tuplets = findTuplets(melodic.map(ns => ns.filter(n => !n.gone).map(n => toV(n.t))), {ppq: S.song.ppq, T, bt, ts: g ? g.ts : effTs()});
  S.song.tracks.forEach((tr, ti) => {
    if (trackIsDrums(ti) || !inSet(ti) || tr.kind === "audio") return; // no staff for a clip
    // compositions keep empty tracks visible — the stave must exist before
    // its first note can be entered on it
    if (!tr.notes.length && !isComposition()) return;
    // quantize + chord-group
    const tups = tuplets[ti];
    const byStart = new Map();
    for (let ni = 0; ni < tr.notes.length; ni++) {
      const n = tr.notes[ni];
      if (n.gone) continue;
      const v = toV(n.t), on = tupletOnset(tups, v, S.song.ppq);
      const qt = on ? on.tick : Math.max(0, Math.round(v / grid) * grid);
      const straight = on ? Math.round((v + n.d * sc) / grid) * grid : qt + Math.max(grid, Math.round(n.d * sc / grid) * grid);
      const qd = tups.length ? tupletEnd(tups, qt, straight, v + n.d * sc, S.song.ppq) - qt : straight - qt;
      const cur = byStart.get(qt);
      if (cur) {
        if (!cur.pitches.includes(n.p)) { cur.pitches.push(n.p); cur.refs.push({ti, ni}); }
        cur.dur = Math.max(cur.dur, qd);
      } else byStart.set(qt, {start: qt, dur: qd, pitches: [n.p], refs: [{ti, ni}]});
    }
    const evs = [...byStart.values()].sort((a, b) => a.start - b.start);
    for (let k = 0; k + 1 < evs.length; k++) {
      if (evs[k].start + evs[k].dur > evs[k+1].start) evs[k].dur = evs[k+1].start - evs[k].start;
    }
    const clean = evs.filter(e => e.dur > 0);
    // the clef its player reads (model/part-clef.js); an unknown instrument's by how high it is
    const clef = partClef(tr, clean.length ? clean.reduce((a, e) => a + e.pitches[0], 0) / clean.length : null);
    // split into measures, fragments tied across barlines, gaps become rests
    const measures = Array.from({length: nMeasures}, () => []);
    let pos = 0; // rest-fill position
    const pushRest = (from, to) => {
      let f = from;
      while (f < to - 1) {
        const mi = vIndex(f);
        if (mi >= nMeasures) break;
        const mEnd = Math.min(to, vStart(mi) + vLen(mi));
        for (const p of tupletPieces(tups, f, mEnd, S.song.ppq, durationPieces)) measures[mi].push({rest: true, start: p.start, dur: p.dur, dots: p.dots, tup: p.tup});
        f = Math.max(f, mEnd);
      }
    };
    for (const e of clean) {
      if (e.start > pos) pushRest(pos, e.start);
      let f = e.start;
      const endT = e.start + e.dur;
      let prevPiece = null;
      while (f < endT - 1) {
        const mi = vIndex(f);
        if (mi >= nMeasures) break;
        const mEnd = Math.min(endT, vStart(mi) + vLen(mi));
        for (const p of tupletPieces(tups, f, mEnd, S.song.ppq, durationPieces)) {
          const piece = {rest: false, start: p.start, dur: p.dur, dots: p.dots, tup: p.tup,
                         pitches: e.pitches.slice().sort((a, b) => a - b), refs: e.refs,
                         tieFrom: prevPiece};
          measures[mi].push(piece);
          prevPiece = piece;
        }
        f = Math.max(f, mEnd);
      }
      pos = Math.max(pos, endT);
    }
    const open = tups.find(w => pos > w.start + 1 && pos < w.start + w.span - 1); // the last triplet is written whole
    if (open) pushRest(pos, open.start + open.span);
    staves.push({ti, clef, color: trackColor(ti), measures});
  });
  // the kit staff — ALWAYS at the bottom (Josh's ruling), percussion clef,
  // hands and feet as separate voices so stems read up/down at a glance
  const onsets = kit => S.song.tracks.map((tr, ti) => trackIsDrums(ti) !== kit || tr.kind === "audio" ? [] : tr.notes.filter(n => !n.gone).map(n => toV(n.t)));
  const kitTuplets = findTuplets(onsets(true), {ppq: S.song.ppq, T, bt, ts: g ? g.ts : effTs(), like: onsets(false)});
  S.song.tracks.forEach((tr, ti) => {
    if (!trackIsDrums(ti) || !inSet(ti)) return;
    if (!tr.notes.length) return;
    const streams = {hands: new Map(), feet: new Map()};
    for (let ni = 0; ni < tr.notes.length; ni++) {
      const n = tr.notes[ni];
      if (n.gone) continue;
      const role = drumScoreRole(n.p), v = toV(n.t), on = tupletOnset(kitTuplets[ti], v, S.song.ppq);
      const qt = on ? on.tick : Math.max(0, Math.round(v / grid) * grid);
      const lane = role.hand ? streams.hands : streams.feet;
      const cur = lane.get(qt);
      const key = role.key + (role.x ? "/x2" : "");
      if (cur) { if (!cur.keys.includes(key)) { cur.keys.push(key); cur.refs.push({ti, ni}); } }
      else lane.set(qt, {start: qt, keys: [key], refs: [{ti, ni}]});
    }
    // written by model/kit-notes.js: a hit lasts to the next one in its beat
    const above = kitWindows(kitTuplets[ti], [...streams.hands.keys()]); // the triplets the hands play in
    const last = Math.min(nMeasures, 1 + vIndex(Math.max(...streams.hands.keys(), ...streams.feet.keys()))); // the bars up to the last hit
    const toMeasures = (lane, low) => {
      const evs = [...lane.values()].sort((a, b) => a.start - b.start), windows = kitWindows(kitTuplets[ti], evs.map(e => e.start));
      const ms = Array.from({length: nMeasures}, () => []);
      for (let at = 0; at < evs.length;) {
        const mi = vIndex(evs[at].start);
        if (mi >= nMeasures) break;
        const bar = evs.slice(at).filter(e => vIndex(e.start) === mi);
        for (const p of kitBar(bar.map(e => e.start), vStart(mi), vStart(mi) + vLen(mi), {ppq: S.song.ppq, ts: g ? g.ts : effTs(), windows, short: P > 0 && mi === 0})) {
          const ev = {rest: p.hit === null, start: p.start, dur: p.dur, dots: p.dots, tup: p.tup};
          if (p.hit !== null) { ev.keys = bar[p.hit].keys; ev.refs = bar[p.hit].refs; }
          if (low && p.tup && above.includes(p.tup)) ev.threeAbove = true; // the hands' triplet has the 3, the feet's is not printed again
          if (low && ev.rest && (!p.tup || ev.threeAbove)) ev.hidden = true; // the feet's rests only space the voice, but in a triplet of their own they show
          ms[mi].push(ev);
        }
        at += bar.length;
      }
      for (let mi = 0; mi < last; mi++) // a bar where this voice has no hit
        if (!ms[mi].length) { let f = vStart(mi); for (const p of durationPieces(vLen(mi), S.song.ppq)) { ms[mi].push({rest: true, start: f, dur: p.dur, dots: p.dots, hidden: low}); f += p.ticks; } }
      return ms;
    };
    staves.push({ti, clef: "percussion", drums: true, color: trackColor(ti),
                 measures: toMeasures(streams.hands, false),
                 measuresFeet: toMeasures(streams.feet, true)});
  });
  staves.forEach((st, si) => { st.lift = staveLift(staves[si - 1], st); });
  // zoom floor from the densest measure: VexFlow treats the justify width as
  // a suggestion, so a bar needs ~20px per glyph or it spills past its barline
  let maxEv = 1;
  for (const st of staves) for (let k = 0; k < st.measures.length; k++) {
    const n = st.measures[k].length + (st.measuresFeet ? st.measuresFeet[k].length : 0);
    maxEv = Math.max(maxEv, n);
  }
  const quartersPerBar = fBar / S.song.ppq; // the zoom is px per FILE quarter
  const pxqMin = Math.min(140, Math.max(24, Math.ceil((maxEv * 24 + 72) / quartersPerBar)));
  // bt/T: file ticks (the view); vbt/vT: notation ticks (the exports' measures, the
  // pages' spacing); vHead: measure 0's length in notation ticks (the exports'
  // pickup measure, never longer than a bar); ts: the voices' count; first: the
  // bar number of measure 0; beatT: a counted beat in file ticks; stamp: the ruler it was cut on
  return {nMeasures, bt: fBar, T: g ? (T > 0 ? fT : 0) : T, vbt: bt, vT: T, vHead: P ? H : 0, mStart, mLen, mIndex, vStart, tickOf, toV, ts: g ? g.ts : effTs(),
          first: P ? 1 - P : 1, beatT: g ? g.beat : beatTicks(), stamp: gridStamp(g),
          sf: sf0, keyName: SF_MAJOR[sf0] || "C", staves, pxqMin};
}
buildScoreModelImpl = prof("buildScoreModel", buildScoreModelImpl); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

// the ruler moved under the model (Learning ↔ Normal, a re-found beat, a declared
// meter): its measures no longer stand on the bars drawn above them
export function scoreModelStale() { return !!S.scoreModel && S.scoreModel.stamp !== gridStamp(); }
export function scoreContentH() {
  return S.scoreModel ? SCORE_TOP + scoreStaffOffsets(S.scoreModel).height + 30 : 0;
}
export function renderMeasure(mi) {
  const key = mi;
  if (S.scoreCache.has(key)) return S.scoreCache.get(key);
  const m = S.scoreModel;
  const ppt = pxPerTick();
  const mw = m.mLen(mi) * ppt; // measure 0 is as wide as the pickup when one exists
  const c = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.ceil((mw + SCORE_PAD * 2) * dpr);
  c.height = Math.ceil(scoreContentH() * dpr);
  const renderer = new VF.Renderer(c, VF.Renderer.Backends.CANVAS);
  const ctx2 = renderer.getContext();
  ctx2.scale(dpr, dpr);
  ctx2.setFillStyle("#C7D0E8");
  ctx2.setStrokeStyle("#C7D0E8");
  const {geo, timeMap, noteStartX, keyChanged} = engraveMeasure(ctx2, mi, SCORE_PAD, 0, mw);
  const entry = {canvas: c, geo, timeMap, mw, noteStartX, keyChanged};
  S.scoreCache.set(key, entry);
  if (S.scoreCache.size > 60) S.scoreCache.delete(S.scoreCache.keys().next().value);
  return entry;
}
// The ONE engraver — the view's cached measure canvases (renderMeasure) and
// Export score's SVG pages (render/score-print.js) both come through here, so
// paper can never disagree with the screen. Engraves measure `mi` of
// S.scoreModel onto a VexFlow context: staves stacked from (x0, y0), each
// `mw` wide. opts.ink paints staves, notes, beams and ties one colour (print:
// black on white) instead of the view's stave grey + track colours;
// opts.intro adds the clef/key column the view keeps in renderIntro (plus the
// declared time signature when intro.time) — a printed system's first bar
// carries its own; opts.model engraves a model other than the view's (Export
// score / tab's part filter — same song, so key, meter and spelling are the
// view's). Returns notehead geometry (context coordinates) and the tick→x
// anchors the playhead glides between.
// TAB under the staff (Export score / tab phase 2, pages only — the view never
// passes opts.tab): a staff with tab is STAVE_H + TAB_STAVE_H tall. Offsets of
// each staff's top from the system's SCORE_TOP, and the stack's height; with
// no tab set they are the view's own: si·STAVE_H, and more over a high guitar
// (st.lift, staveLift below).
export const TAB_STAVE_H = 90, TAB_STAVE_DY = 88; // the 6-line tab stave's y, under its notation stave's bottom line (y + 80)
// A guitar is written an octave above its sound, so a high solo stands far over
// its staff: the px it needs beyond STAVE_H so that no note, stem and all,
// meets one of the staff over it in the same bar (the iPad's ScoreEngraver.lift).
// And any staff under a guitar's keeps 8 px for the 8 below that clef: the printed names stand there.
export function staveLift(over, st) {
  const least = over && over.clef === "treble8" ? 8 : 0;
  if (!over || over.drums || st.clef !== "treble8") return least;
  const steps = (s, p) => { const [l, o] = vexKey(p, SHARP_SPELL).split("/"); return +o * 7 + "cdefgab".indexOf(l[0]) - CLEFS[s.clef].top; }; // from the top line
  const reach = (s, bar, up) => Math.max(0, ...bar.filter(e => !e.rest).map(e => {
    const at = e.pitches.map(p => steps(s, p)), lo = Math.min(...at), hi = Math.max(...at);
    const stem = e.dur !== "w" && (lo + hi < -8) === up ? 7 : 0;
    return up ? hi + stem : stem - lo - 8;
  }));
  let most = 0;
  st.measures.forEach((bar, mi) => { if (bar.some(e => !e.rest)) most = Math.max(most, reach(over, over.measures[mi] || [], false) + reach(st, bar, true) + 2); });
  return Math.min(70, Math.max(least, most * 5 + 12 - 60)); // 5 px a step, 60 between two staves, a staff space and a bit between the notes
}
export function scoreStaffOffsets(model, tabTracks) {
  const offs = [];
  let y = 0;
  for (const st of model.staves) {
    y += st.lift || 0;
    offs.push(y);
    y += STAVE_H + (tabTracks && !st.drums && tabTracks.has(st.ti) ? TAB_STAVE_H : 0);
  }
  return {offs, height: y};
}
// What stands under one beam and what is one triplet, by event index. Beams: 8ths and 16ths next to each other in one
// beat (three eighths in 3/8, 6/8 and their like), a rest between them ends it — the iPad's rule (ScoreEngraver.voices).
// A triplet needs its bracket unless one beam holds all of its notes and no straight one: under a beam with a straight
// eighth beside them the 3 would read as a triplet of four. quiet: a kit's hands have the 3 of it, it is for the time only.
// lead: what a kit's pickup bar lacks of its first beat (its beats are counted back from bar 1).
export function scoreGroups(events, mStart, ppq, ts, lead = 0) {
  const beat = ppq * 4 / ts[1] * (ts[1] === 8 ? (ts[0] % 3 === 0 ? 3 : 2) : 1);
  const beams = [], tuplets = [];
  let cur = [], curBeat = null;
  const flush = () => { if (cur.length > 1) beams.push(cur); cur = []; };
  events.forEach((e, i) => {
    if (e.tup) {
      const last = tuplets[tuplets.length - 1];
      if (last && last.tup === e.tup) last.idx.push(i); else tuplets.push({tup: e.tup, idx: [i], quiet: e.threeAbove});
    }
    if (e.rest || (e.dur !== "8" && e.dur !== "16")) { flush(); return; }
    const b = Math.floor((e.start - mStart + lead) / beat + 1e-6);
    if (b !== curBeat) { flush(); curBeat = b; }
    cur.push(i);
  });
  flush();
  return {beams, tuplets: tuplets.map(({idx, quiet}) => ({idx, ...(quiet ? {quiet} : {}), bracket: !beams.some(bm => idx.every(i => bm.includes(i)) && bm.every(i => events[i].tup))}))};
}
export function engraveMeasure(ctx2, mi, x0, y0, mw, opts = {}) {
  const m = opts.model || S.scoreModel;
  const geo = [], timeMap = [];
  let noteStartXc = x0;
  const sfM = sfAt(m.mStart(mi));
  const spell = sfDeclaredAt(m.mStart(mi)) === null ? SHARP_SPELL : spellFor(sfM);
  const sfPrev = mi > 0 ? sfAt(m.mStart(mi - 1)) : sfM;
  const keyChanged = mi > 0 && sfM !== sfPrev;
  const built = []; // per-stave build products, formatted together below
  // opts.tab = {tracks: Set ti, positions: Map ti → tabAssign's Map}: those staves get a TabStave under them
  const tab = opts.tab || null;
  const {offs} = scoreStaffOffsets(m, tab && tab.tracks);
  const staveOf = [], tabStaves = new Map(); // si → VF.TabStave
  // every stave with its modifiers first, drawn after: with tab staves the note
  // columns must be aligned (formatBegModifiers) before anything is drawn
  m.staves.forEach((st, si) => {
    const y = y0 + SCORE_TOP + offs[si];
    const stave = new VF.Stave(x0, y, mw, {fill_style: opts.ink || "#3A4569"});
    if (opts.intro) addClef(stave, st.clef);
    if (keyChanged && !st.drums) {
      // cancelKey draws naturals for the outgoing signature (essential when
      // the new key is C, whose own signature is empty)
      try { stave.addKeySignature(SF_MAJOR[sfM] || "C", SF_MAJOR[sfPrev] || "C"); }
      catch (e) { stave.addKeySignature(SF_MAJOR[sfM] || "C"); }
    } else if (opts.intro && !st.drums && sfM !== 0) stave.addKeySignature(SF_MAJOR[sfM] || "C"); // roles, not pitches, on the kit staff
    if (opts.intro && opts.intro.time && S.declaredTs) stave.addTimeSignature(S.declaredTs[0] + "/" + S.declaredTs[1]);
    if (opts.noteStart) stave.setNoteStartX(Math.max(stave.getNoteStartX(), x0 + opts.noteStart)); // clear of the staff's name on paper
    staveOf.push(stave);
    if (tab && !st.drums && tab.tracks.has(st.ti)) {
      const ts = new VF.TabStave(x0, y + TAB_STAVE_DY, mw, {fill_style: opts.ink || "#3A4569", space_above_staff_ln: 1});
      if (opts.intro) ts.addClef("tab");
      tabStaves.set(si, ts);
    }
  });
  if (tabStaves.size) { try { VF.Stave.formatBegModifiers([...staveOf, ...tabStaves.values()]); } catch (e) { /* no aligner: columns as each stave puts them */ } }
  m.staves.forEach((st, si) => {
    const stave = staveOf[si];
    stave.setContext(ctx2).draw();
    const tabStave = tabStaves.get(si) || null;
    if (tabStave) tabStave.setContext(ctx2).draw();
    if (si === 0) noteStartXc = stave.getNoteStartX();
    const both = st.drums && (st.measuresFeet[mi] || []).some(e => !e.rest); // a kit's hands and feet: the rests of each keep clear of the other's notes
    const mkVoice = (events, stemDir) => { // stemDir null = melodic auto
      const vnotes = [];
      for (const e of events) {
        let vn;
        // dots MUST ride the constructor: Dot.buildAndAttach draws the glyph but
        // adds NO ticks, so every dotted figure ran a beat ahead of its stave-
        // mates and the playhead (Josh: notes engraved well before 2.4)
        if (e.rest) {
          vn = new VF.StaveNote({clef: CLEFS[st.clef].vex,
                                 keys: [st.drums && e.dur === "w" ? (both ? "f/5" : "d/5") : both ? (stemDir > 0 ? "d/5" : "c/4") : CLEFS[st.clef].rest],
                                 duration: e.dur + "r", dots: e.dots || 0});
          if (e.hidden) vn.setStyle({fillStyle: "rgba(0,0,0,0)", strokeStyle: "rgba(0,0,0,0)"});
        } else if (st.drums) {
          vn = new VF.StaveNote({clef: "percussion", keys: e.keys, duration: e.dur, stem_direction: stemDir, dots: e.dots || 0});
        } else {
          vn = new VF.StaveNote({clef: CLEFS[st.clef].vex, octave_shift: CLEFS[st.clef].octave, keys: e.pitches.map(p => vexKey(p, spell)), duration: e.dur, auto_stem: true, dots: e.dots || 0});
        }
        if (!e.hidden) vn.setStyle({fillStyle: opts.ink || st.color, strokeStyle: opts.ink || st.color});
        for (let dd = 0; dd < e.dots; dd++) VF.Dot.buildAndAttach([vn], {all: true});
        e.vn = vn;
        vnotes.push(vn);
      }
      // Beams and triplets before anything is laid out or drawn: a note that knows its beam draws no flag and no stem of
      // its own (the beam draws the stems), and a triplet's notes take two thirds of their written time.
      const beat = S.song.ppq * 4 / m.ts[1] * (m.ts[1] === 8 ? (m.ts[0] % 3 ? 2 : 3) : 1), over = m.vHead % beat;
      const {beams, tuplets} = scoreGroups(events, m.vStart(mi), S.song.ppq, m.ts, st.drums && mi === 0 && over > 1 ? beat - over : 0);
      const vfBeams = beams.map(idx => {
        const b = new VF.Beam(idx.map(i => vnotes[i]), !stemDir); // the kit's hands and feet keep their own direction
        b.breakSecondaryAt(idx.map((i, k) => k && events[i].tup !== events[idx[k - 1]].tup ? k - 1 : -1).filter(k => k >= 0)); // VexFlow breaks after the note it is given
        b.setStyle({fillStyle: opts.ink || st.color, strokeStyle: opts.ink || st.color});
        return b;
      });
      const vfTuplets = tuplets.flatMap(({idx, bracket, quiet}) => {
        const ns = idx.map(i => vnotes[i]);
        if (quiet) { new VF.Tuplet(ns, {num_notes: 3, notes_occupied: 2}); return []; }
        const up = ns.filter((n, k) => !events[idx[k]].rest && n.getStemDirection() > 0).length * 2 >= idx.filter(i => !events[i].rest).length;
        const t = new VF.Tuplet(ns, {num_notes: 3, notes_occupied: 2, ratioed: false, bracketed: bracket,
          y_offset: bracket && ns[ns.length - 1].hasBeam() && ns[0].hasBeam() ? (up ? -6 : 6) : 0}); // a slanting beam that goes on past the triplet: the hooks stay clear of it
        return [t.setTupletLocation(up ? VF.Tuplet.LOCATION_TOP : VF.Tuplet.LOCATION_BOTTOM)];
      });
      const voice = new VF.Voice({num_beats: m.ts[0], beat_value: m.ts[1]});
      voice.setMode(VF.Voice.Mode.SOFT);
      voice.addTickables(vnotes);
      return {voice, marks: [...vfBeams, ...vfTuplets]};
    };
    if (st.drums) { // hands (stems up) + feet (stems down), two voices, one staff
      const hands = st.measures[mi] || [], feet = (st.measuresFeet && st.measuresFeet[mi]) || [];
      if (!hands.length && !feet.length) { timeMap.push({tick: m.mStart(mi), x: x0}); return; }
      const vH = mkVoice(hands, 1), vF = mkVoice(feet, -1);
      built.push({st, si, stave, voice: vH.voice, voice2: vF.voice,
                  marks: vH.marks.concat(vF.marks), events: hands.concat(feet)});
      return;
    }
    const events = st.measures[mi] || [];
    if (!events.length) { timeMap.push({tick: m.mStart(mi), x: x0}); return; }
    const {voice, marks} = mkVoice(events, null);
    VF.Accidental.applyAccidentals([voice], SF_MAJOR[sfM] || "C");
    let tabVoice = null;
    if (tabStave) { // the same events as frets; a rest or a tied continuation is a blank (GhostNote) that keeps the time
      const posMap = tab.positions && tab.positions.get(st.ti);
      const tnotes = events.map(e => {
        const pos = !e.rest && !e.tieFrom && posMap ? (posMap.get(e) || []).filter(Boolean) : [];
        if (!pos.length) return new VF.GhostNote({duration: e.dur, dots: e.dots || 0});
        const tn = new VF.TabNote({positions: pos.map(p => ({str: p.string, fret: String(p.fret) + (p.folded ? "*" : "")})), duration: e.dur, dots: e.dots || 0});
        tn.setStyle({fillStyle: opts.ink || st.color, strokeStyle: opts.ink || st.color});
        return tn;
      });
      for (const {idx} of scoreGroups(events, m.vStart(mi), S.song.ppq, m.ts).tuplets) new VF.Tuplet(idx.map(i => tnotes[i]), {num_notes: 3, notes_occupied: 2}); // for the time only
      tabVoice = new VF.Voice({num_beats: m.ts[0], beat_value: m.ts[1]});
      tabVoice.setMode(VF.Voice.Mode.SOFT);
      tabVoice.addTickables(tnotes);
    }
    built.push({st, si, stave, voice, marks, events, tabStave, tabVoice});
  });
  // ONE formatter across every stave: shared tick contexts mean the same
  // beat gets the same x column on all staves — simultaneous notes line up
  // with each other, the playhead's anchors agree between staves, and note
  // geometry stops interleaving (which also confused the lasso)
  if (built.length) {
    // softmaxFactor > default skews spacing toward duration-proportional,
    // shrinking the playhead's crawl-then-sprint across dotted figures
    const fmt = new VF.Formatter({softmaxFactor: 10});
    for (const b of built) { fmt.joinVoices(b.voice2 ? [b.voice, b.voice2] : [b.voice]); if (b.tabVoice) fmt.joinVoices([b.tabVoice]); }
    fmt.format(built.flatMap(b => (b.voice2 ? [b.voice, b.voice2] : [b.voice]).concat(b.tabVoice ? [b.tabVoice] : [])),
               mw - (built[0].stave.getNoteStartX() - x0) - 14);
  }
  for (const {st, si, stave, voice, voice2, marks, events, tabStave, tabVoice} of built) {
    const color = opts.ink || st.color;
    voice.draw(ctx2, stave);
    if (voice2) voice2.draw(ctx2, stave);
    if (tabVoice) tabVoice.draw(ctx2, tabStave);
    if (marks.length) { ctx2.save(); ctx2.setFillStyle(color); ctx2.setStrokeStyle(color); marks.forEach(k => k.setContext(ctx2).draw()); ctx2.restore(); }
    // ties within the measure
    for (const e of events) {
      if (!e.rest && e.tieFrom && e.tieFrom.vn && events.includes(e.tieFrom)) {
        const idx = e.pitches.map((_, k) => k);
        const tie = new VF.StaveTie({first_note: e.tieFrom.vn, last_note: e.vn, first_indices: idx, last_indices: idx});
        if (tie.setStyle) tie.setStyle({fillStyle: color, strokeStyle: color});
        tie.setContext(ctx2).draw();
      }
    }
    // geometry + time map
    for (const e of events) {
      if (!e.vn) continue;
      const bx = e.vn.getBoundingBox();
      if (!e.rest && bx) {
        geo.push({tick: m.tickOf(e.start), x0: bx.x - 2, x1: bx.x + bx.w + 2, y0: bx.y - 2, y1: bx.y + bx.h + 2,
                  refs: e.refs, ti: st.ti,
                  pitches: e.pitches || e.refs.map(r => S.song.tracks[r.ti].notes[r.ni].p)});
      }
      const tk = m.tickOf(e.start); // the piece's FILE tick: the playhead glides in the roll's time
      if (si === 0 || !timeMap.some(tm => tm.tick === tk)) {
        timeMap.push({tick: tk, x: e.vn.getAbsoluteX()});
      }
      delete e.vn;
    }
  }
  timeMap.sort((a, b) => a.tick - b.tick);
  // noteheads from different staves/voices at nearby ticks can engrave a few
  // px out of order. The old fix clamped x flat, which froze the playhead
  // across the zero-width segment (Josh caught it stalling at dotted eighths).
  // Instead: dedupe same-tick anchors (leading stave's x), then force x
  // STRICTLY increasing — never backwards, never flat
  const dedup = [];
  for (const tm of timeMap) {
    const last = dedup[dedup.length - 1];
    if (last && last.tick === tm.tick) last.x = Math.min(last.x, tm.x);
    else dedup.push(tm);
  }
  let hx = -Infinity;
  const xCap = x0 + mw - 4; // dense bars can engrave past their barline
  for (const tm of dedup) { tm.x = Math.min(Math.max(tm.x, hx + 0.5), xCap); hx = tm.x; }
  // the cap can flatten the tail; re-spread the flattened run backwards so
  // motion stays strictly forward into the next measure
  for (let i = dedup.length - 2; i >= 0; i--)
    if (dedup[i].x >= dedup[i + 1].x) dedup[i].x = dedup[i + 1].x - 0.5;
  return {geo, timeMap: dedup, noteStartX: noteStartXc, keyChanged};
}
export function renderIntro() { // pinned-at-start clef / key / time column
  if (S.scoreIntro) return S.scoreIntro;
  const m = S.scoreModel;
  const c = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.ceil(SCORE_INTRO_W * dpr);
  c.height = Math.ceil(scoreContentH() * dpr);
  const renderer = new VF.Renderer(c, VF.Renderer.Backends.CANVAS);
  const ctx2 = renderer.getContext();
  ctx2.scale(dpr, dpr);
  ctx2.setFillStyle("#C7D0E8");
  ctx2.setStrokeStyle("#C7D0E8");
  const {offs} = scoreStaffOffsets(m);
  m.staves.forEach((st, si) => {
    const y = SCORE_TOP + offs[si];
    const stave = new VF.Stave(0, y, SCORE_INTRO_W, {fill_style: "#3A4569"});
    addClef(stave, st.clef);
    if (m.sf !== 0 && !st.drums) stave.addKeySignature(m.keyName); // roles, not pitches
    if (S.declaredTs) stave.addTimeSignature(S.declaredTs[0] + "/" + S.declaredTs[1]);
    stave.setContext(ctx2).draw();
  });
  S.scoreIntro = c;
  return c;
}
export function scoreTickToX(tick) {
  // piecewise-linear between engraved noteheads at their attack ticks — the
  // line touches each notehead exactly when it sounds and glides between
  // them, across barlines too, so pads and signature glyphs are absorbed
  // into the glide instead of hopped (notation-app style)
  if (!S.scoreModel) return S.RULER_W + tick * pxPerTick() - S.view.x;
  const m = S.scoreModel;
  const ppt = pxPerTick();
  const mOrigin = k => S.RULER_W + m.mStart(k) * ppt - S.view.x - SCORE_PAD;
  const mi = Math.min(m.nMeasures - 1, Math.max(0, m.mIndex(tick)));
  const entry = S.scoreCache.get(mi);
  if (!entry) return S.RULER_W + tick * ppt - S.view.x;
  let a = null, b = null; // surrounding anchors, screen coords
  for (const p of entry.timeMap) {
    if (p.tick <= tick) a = {tick: p.tick, x: mOrigin(mi) + p.x};
    else { b = {tick: p.tick, x: mOrigin(mi) + p.x}; break; }
  }
  if (!a) { // before this measure's first note: reach back to the previous one
    const prev = mi > 0 ? S.scoreCache.get(mi - 1) : null;
    const lp = prev && prev.timeMap.length ? prev.timeMap[prev.timeMap.length - 1] : null;
    a = lp ? {tick: lp.tick, x: mOrigin(mi - 1) + lp.x}
           : {tick: m.mStart(mi), x: mOrigin(mi) + (entry.keyChanged ? entry.noteStartX : SCORE_PAD)};
  }
  if (!b) { // after this measure's last note: reach ahead to the next one
    const nxt = mi + 1 < m.nMeasures ? S.scoreCache.get(mi + 1) : null;
    const np = nxt && nxt.timeMap.length ? nxt.timeMap[0] : null;
    b = np ? {tick: np.tick, x: mOrigin(mi + 1) + np.x}
           : {tick: m.mStart(mi) + m.mLen(mi), x: mOrigin(mi) + SCORE_PAD + entry.mw};
  }
  const f = b.tick === a.tick ? 0 : (tick - a.tick) / (b.tick - a.tick);
  return a.x + f * (b.x - a.x);
}
export function scoreXToTick(x) { // inverse, coarse: linear within measure
  const t = (x - S.RULER_W + S.view.x) / pxPerTick();
  return Math.max(0, t);
}
export function drawScore(W, H, skipCursor) { // skipCursor: playbackFrame's cached scene — the overlay draws the playhead
  if (scoreModelStale()) buildScoreModelImpl();
  const m = S.scoreModel;
  if (!m) return;
  const ppt = pxPerTick();
  // during a pinch, keep the stale-zoom cache and blit it scaled — a full
  // VexFlow re-engrave per pointermove melts the iPad; rebuild once at gesture end
  if (S.scoreZoom !== S.view.pxq && !S.pinch) { S.scoreCache.clear(); S.scoreZoom = S.view.pxq; }
  const first = Math.max(0, m.mIndex(S.view.x / ppt) - 1);
  const last = Math.min(m.nMeasures - 1, m.mIndex((S.view.x + W) / ppt) + 1);
  drawRangeTints(W, H);
  const dpr = window.devicePixelRatio || 1;
  for (let mi = first; mi <= last; mi++) {
    const entry = renderMeasure(mi);
    const s = (m.mLen(mi) * ppt) / entry.mw; // ≠1 only mid-pinch (entry from old zoom)
    const x = S.RULER_W + m.mStart(mi) * ppt - S.view.x - SCORE_PAD * s;
    ctx.drawImage(entry.canvas, 0, 0, entry.canvas.width, entry.canvas.height,
                  x, S.RULER_H + 4 - (S.view.y || 0), entry.canvas.width / dpr * s, entry.canvas.height / dpr);
  }
  { // intro column (clef/key/time) lives just left of bar 1
    const intro = renderIntro();
    const x = S.RULER_W - SCORE_INTRO_W - S.view.x;
    if (x + SCORE_INTRO_W > S.RULER_W - 4) {
      ctx.drawImage(intro, 0, 0, intro.width, intro.height,
                    x, S.RULER_H + 4 - (S.view.y || 0), intro.width / dpr, intro.height / dpr);
    }
  }
  // lasso-selected noteheads (gold) + pitch-class finder hits (accent)
  if (S.multiSelKey.size || S.findPc !== null) {
    ctx.lineWidth = 2;
    for (let mi = first; mi <= last; mi++) {
      const entry = S.scoreCache.get(mi);
      if (!entry) continue;
      const mx = S.RULER_W + m.mStart(mi) * ppt - S.view.x - SCORE_PAD;
      const my = S.RULER_H + 4 - (S.view.y || 0);
      for (const g of entry.geo) {
        const sel = g.refs.some(rf => S.multiSelKey.has(rf.ti + ":" + rf.ni));
        const hit = S.findPc !== null &&
                    g.refs.some(rf => S.song.tracks[rf.ti].notes[rf.ni].p % 12 === S.findPc);
        if (sel || hit) {
          ctx.strokeStyle = sel ? css("--gold") : css("--accent");
          ctx.strokeRect(mx + g.x0, my + g.y0, g.x1 - g.x0, g.y1 - g.y0);
        }
      }
    }
    ctx.lineWidth = 1;
  }
  drawScorePencilGuides(W, H);
  drawLasso();
  // playhead / cursor — both interpolate notehead-to-notehead (scoreTickToX),
  // the line only, gold while rolling; the handle is the strip's tag
  // (drawStripPlayhead, drawn after drawRuler in drawFull)
  if (skipCursor) return; // a playhead baked into the cache stayed as a second gold line (Josh, 2026-09-29, score view)
  if (S.playing) {
    const x = scoreTickToX(secToTick(S.song, heardSec()));
    ctx.fillStyle = css("--gold");
    ctx.fillRect(x, 0, 1.5, H);
  } else {
    const x = scoreTickToX(S.playCursor);
    ctx.fillStyle = css("--accent");
    ctx.fillRect(x - 1, 0, 2.5, H);
  }
}
drawScore = prof("drawScore", drawScore); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

// Score-side note entry (2026-08-15, the promised follow-up to composition
// mode): the tapped STAVE picks the track, the vertical position picks the
// staff step (calibrated from VexFlow's own line geometry — no magic
// constants), the key signature supplies the accidental unless the ♮♯♭
// segment overrides it, and x snaps to the pencil-duration grid.
export function scoreMeasureAnchors(mi) { // how many real x→time anchors this measure has
  const entry = S.scoreCache.get(mi) || renderMeasure(mi);
  return entry ? entry.timeMap.length : 0;
}
export function drawScorePencilGuides(W, H) { // faint beat lines wherever the linear map governs
  if (!S.editOn || S.mode !== "pencil" || !S.scoreModel) return;
  const ppt = pxPerTick();
  const m = S.scoreModel;
  const first = Math.max(0, m.mIndex(S.view.x / ppt));
  const last = Math.min(m.nMeasures - 1, m.mIndex((S.view.x + W) / ppt));
  ctx.fillStyle = css("--accent");
  for (let mi = first; mi <= last; mi++) {
    if (scoreMeasureAnchors(mi) >= 2) continue; // engraved anchors govern there
    const entry = S.scoreCache.get(mi);
    const nsx = entry ? entry.noteStartX : SCORE_PAD;
    const mw = m.mLen(mi) * ppt, bpb = Math.max(1, Math.round(m.mLen(mi) / m.beatT)); // measure 0 has the pickup's beats only
    const x0 = S.RULER_W + m.mStart(mi) * ppt - S.view.x - SCORE_PAD;
    const usable = mw + SCORE_PAD - nsx;
    ctx.globalAlpha = 0.25;
    for (let b = 0; b < bpb; b++) {
      const bx = x0 + nsx + (b / bpb) * usable;
      ctx.fillRect(bx, S.RULER_H + 4, 1, scoreContentH());
    }
    ctx.globalAlpha = 1;
  }
}
