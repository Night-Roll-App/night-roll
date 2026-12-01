import { barTicks } from "../model/rollnotes.js";
import { visibleNotes } from "../model/rollnotes.js";
import { S } from "../state.js";
import { trackIsDrums } from "../model/grid.js";
import { barStartTick, barAtTick } from "../model/grid.js";
import { beatTicks } from "../model/grid.js";
import { posParts } from "../model/grid.js";
import { posShort } from "../model/grid.js";
import { setInfo } from "../hooks.js";
import { editableSong } from "../model/song.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { addTrackUndoable } from "../model/edits.js";
import { saveDraft } from "../model/versions.js";
import { renderTrackbar } from "../hooks.js";
import { isComposition } from "../model/provenance.js";
import { pushUndo } from "../model/edits.js";
import { undoTrackAdd } from "../model/edits.js";
import { saveEdits } from "../model/edits.js";
import { addSongNote } from "../model/edits.js";
import { computeSongEnd } from "../model/song.js";
import { buildScoreModel } from "../hooks.js";
import { clampView } from "../hooks.js";
import { draw } from "../hooks.js";
import { aroundPattern } from "./around.js";

// ---- Drummer: context-aware kit generation (advisor-reviewed design, 2026-08-20) ----
// Constrained randomness: a fixed skeleton (kick on 1, meter-table backbeat) that
// seeds NEVER touch; variation only in the negotiable parts (hat texture, bass-
// following kicks, ghosts, fill choice). Every generation is the same idempotent
// operation — replace ALL kit notes in the bar range as ONE group undo — so a
// reroll can't clobber hand edits it can't see, and one undo restores Josh's drums.
export function drumRng(seed, lane) { // per-bar substream: range changes can't scramble liked bars
  let a = (seed ^ ((lane + 1) * 0x9E3779B9)) >>> 0;
  return function() { // mulberry32
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const DR_TOMS = [48, 47, 45, 43, 41];
export function fnv1a32(str) { // stable label hash for section-keyed substreams
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function drFillStep(qt) { // a fill's 16th: ppq/4 in simple meters; in a compound
  // meter (beat = 8th) the beat's quarter, so eight steps still fit the two beats a fill owns
  return Math.min(S.song.ppq / 4, qt / 4);
}
// fill vocabulary — curated by what Josh keeps; each entry owns its window
// (offsets in beats from bar start) and the skeleton yields inside it.
// Contract: hits(rng, qt, beats, ctx) → [{off, p, v, d}], off in ticks from the
// bar start; rng is the FILL substream (run/negative/flam draw nothing — their
// output is frozen by golden tests); ctx = {bs, onsets} where onsets are the
// other tracks' note starts inside the window, relative to the bar. Every fill
// is one idea in one direction on the 16th grid, landing on the next 1
// (docs/plans/2026-10-05-drum-generation-review.md).
export const DR_FILLS = [ // minE: the softest energy this fill may appear at — a
  // full-bar kick/snare riser at energy 1 is wrong (Josh, field report)
  {name: "run", len: 2, minE: 2, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // 16th snare run, crescendo
    const out = [];
    for (let i = 0; i < 8; i++) out.push({off: (beats - 2 + i / 4) * qt, p: 38, v: Math.round(70 + (115 - 70) * i / 7), d: 50});
    return out;
  }},
  {name: "tomdescent", len: 2, minE: 3, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // two per drum down the kit, crescendo, kick under the floor tom
    // (replaced tomdrop, whose 5-over-2-beats spacing was off every grid line)
    const s = drFillStep(qt), w = (beats - 2) * qt;
    const seq = [38, 38, 48, 48, 47, 47, 43, 43];
    if (rng() < 0.5) seq[6] = seq[7] = 41;
    const out = seq.map((p, i) => ({off: w + i * s, p, v: Math.round(84 + 32 * i / 7), d: 45}));
    out.push({off: w + 7 * s, p: 36, v: 104, d: 50});
    return out;
  }},
  {name: "threes", len: 2, minE: 3, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // 3+3+2 over 16ths: accents fight the beat, then resolve on 1
    const s = drFillStep(qt), w = (beats - 2) * qt;
    return [38, 48, 36, 38, 45, 36, 38, 38].map((p, i) =>
      ({off: w + i * s, p, v: i === 7 ? 118 : i % 3 === 0 ? 112 : 86, d: 45}));
  }},
  {name: "accel", len: 99, minE: 4, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // the riser: quarters → 8ths → 16ths, kick under the 8ths
    // (replaced buildup: flat-velocity kick/snare machine-gun that erased the backbeat)
    const s = drFillStep(qt), end = beats * qt - s, out = [];
    const snare = off => {
      const v = Math.round(80 + 40 * off / end);
      out.push({off, p: 38, v, d: 45});
      if (off > 0 && Math.abs(off % (qt / 2)) < 1) out.push({off, p: 36, v, d: 50}); // the skeleton kicks the 1 itself
    };
    for (let b = 0; b < beats - 2; b++) snare(b * qt);
    for (let i = 0; i < 2; i++) snare((beats - 2) * qt + i * qt / 2);
    for (let i = 0; i < 4; i++) snare((beats - 1) * qt + i * s);
    return out;
  }},
  {name: "stabs", len: 2, minE: 2, maxE: 5, weight: 1, hits: (rng, qt, beats, ctx) => { // the band hit: kick + snare together where the other tracks start notes
    const s = drFillStep(qt), w = (beats - 2) * qt, grid = new Set();
    for (const o of (ctx && ctx.onsets) || []) { // on-grid onsets only (8ths, 16ths) — a stray tick is not a hit to play
      const q = Math.round(o / s) * s;
      if (Math.abs(o - q) <= 5 && q >= w && q < beats * qt) grid.add(q);
    }
    let at = [...grid].sort((a, b) => a - b);
    if (at.length < 2 || at.length > 6) at = [w + 2 * s, w + qt]; // nothing to hit with: the "and" of the window's first beat, then its last beat
    const out = [];
    at.forEach((off, i) => {
      const v = Math.round(106 + 12 * i / Math.max(1, at.length - 1));
      out.push({off, p: 36, v, d: 50}, {off, p: 38, v, d: 50});
    });
    return out;
  }},
  {name: "negative", len: 2, minE: 1, maxE: 2, weight: 1, hits: (rng, qt, beats) => // hats drop, one snare, silence into the downbeat
    [{off: (beats - 1) * qt, p: 38, v: 102, d: 60}]},
  {name: "flam", len: 1, minE: 1, maxE: 3, weight: 1, hits: (rng, qt, beats) =>
    [{off: beats * qt - 30 - qt / 4, p: 38, v: 96, d: 40}, {off: beats * qt - qt / 4, p: 38, v: 112, d: 50}]},
  // — the metal tier (fills 4-5): 16th-rate, kit-wide, DENSER than the groove
  // they interrupt (advisor: an 8th-rate tom fill under busy-5 16th hats read
  // as a dropout, which is why max-settings fills felt lackluster)
  {name: "tomrun", len: 2, minE: 4, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // eight 16ths down the kit
    const base = [38, 48, 47, 45, 43, 41];
    const d1 = Math.floor(rng() * 6), d2 = Math.floor(rng() * 6); // which two drums double
    const seq = [];
    base.forEach((p, i) => { seq.push(p); if (i === d1 || i === d2) seq.push(p); });
    while (seq.length < 8) seq.push(41);
    return seq.slice(0, 8).map((p, i) => ({off: (beats - 2) * qt + i * qt / 4, p,
                                           v: Math.round(92 + (118 - 92) * i / 7), d: 45}));
  }},
  {name: "kitfall", len: 99, minE: 4, maxE: 5, weight: 2, hits: (rng, qt, beats) => { // full bar, crash in, walk the toms down
    const out = [{off: 0, p: 49, v: 108, d: 120}]; // skeleton's kick-on-1 lands with it
    for (let sl = 1; sl < 4; sl++) out.push({off: sl * qt / 4, p: 38, v: 96 + sl * 2, d: 45});
    for (let b = 1; b < beats; b++) {
      const tom = DR_TOMS[Math.min(b - 1, DR_TOMS.length - 1)];
      const pat = [tom, tom, 38, tom];
      for (let sl = 0; sl < 4; sl++)
        out.push({off: b * qt + sl * qt / 4, p: pat[sl],
                  v: Math.round(96 + (122 - 96) * (b * 4 + sl) / (beats * 4 - 1)), d: 45});
    }
    return out;
  }},
  {name: "doublekick", len: 2, minE: 4, maxE: 5, weight: 1, hits: (rng, qt, beats) => { // the staple
    const out = [];
    for (let i = 0; i < 8; i++) out.push({off: (beats - 2) * qt + i * qt / 4, p: 36,
                                          v: Math.round(100 + (116 - 100) * i / 7), d: 40});
    out.push({off: (beats - 2) * qt, p: 38, v: 112, d: 50});
    out.push({off: (beats - 1) * qt, p: 38, v: 112, d: 50});
    return out;
  }},
];
// phrase fills (fills 3-5): the "small details" inside a section — ≤ 1 beat,
// never a crash after. flam and negative are the SAME objects as above.
export const DR_SMALL_FILLS = [
  DR_FILLS.find(f => f.name === "flam"), DR_FILLS.find(f => f.name === "negative"),
  {name: "pickup", len: 1, minE: 3, maxE: 5, weight: 1, hits: (rng, qt, beats) => { // snare on the last beat and its "a"
    const s = drFillStep(qt), w = (beats - 1) * qt;
    return [{off: w, p: 38, v: 100, d: 50}, {off: w + 3 * s, p: 38, v: 112, d: 50}];
  }},
  {name: "tomlick", len: 1, minE: 3, maxE: 5, weight: 1, hits: (rng, qt, beats) => { // four 16ths, high tom to mid
    const s = drFillStep(qt), w = (beats - 1) * qt;
    return [48, 48, 45, 45].map((p, i) => ({off: w + i * s, p, v: 90 + 6 * i, d: 45}));
  }},
];
export const DR_MEDIUM_FILLS = DR_FILLS.filter(f => ["run", "tomdescent", "threes"].includes(f.name)); // 8th-bar phrase fills at fills 4-5 may be these too
export function drPickFill(frng, fillAmt, pool, prevName) { // weighted at the top of the knob, even below; never the same fill twice running
  if (!pool.length) return null;
  let fill = null;
  if (fillAmt >= 4) {
    const total = pool.reduce((a, f) => a + (f.weight || 1), 0);
    let roll = frng() * total;
    for (const f of pool) { roll -= (f.weight || 1); if (roll <= 0) { fill = f; break; } }
    if (!fill) fill = pool[pool.length - 1];
  } else fill = pool[Math.floor(frng() * pool.length)];
  if (fill.name === prevName && pool.length > 1) fill = pool[(pool.indexOf(fill) + 1) % pool.length];
  return fill;
}
export function drDeepestSection(bar) { // the shortest declared section holding the bar's downbeat, or null
  const t = (bar - 1) * barTicks();
  let best = null;
  for (const n of visibleNotes()) { // visibleNotes: the Drummer keys on no Learning-hidden ✦ AI section (model/rollnotes.js)
    if (!n.section || !(n.end > n.start)) continue;
    if (n.start <= t && n.end > t && (!best || (n.end - n.start) < (best.end - best.start))) best = n;
  }
  return best;
}
export function drSectionPos(bar) { // {base, k}: the section's label hash (one constant when unsectioned) + the bar's 1-based offset in it
  const best = drDeepestSection(bar);
  if (!best) return {base: 0x2545F491, k: bar};
  return {base: fnv1a32(best.text), k: bar - Math.floor(best.start / barTicks())};
}
export function sectionLane(bar) { // same label = same substream, bar-for-bar (Drummer + Bassist)
  const best = drDeepestSection(bar);
  if (!best) return bar;
  return (fnv1a32(best.text) + (bar - barAtTick(best.start))) >>> 0;
}
export function drBoundaries(t0, t1) { // section starts + loop target inside (t0, t1]
  const bt = barTicks(), out = new Set();
  for (const n of visibleNotes()) {
    if (n.section && n.start >= t0 && n.start <= t1) out.add(barAtTick(n.start));
    if (n.loopTo !== undefined && n.loopTo >= t0 && n.loopTo <= t1) out.add(barAtTick(n.loopTo));
  }
  return out;
}
export function drNormParts(p) { // legacy string | array -> array; 4 groups = "all"
  if (Array.isArray(p)) return p.slice();
  if (!p || p === "all") return ["kick", "snare", "hats", "fills"];
  return [p]; // legacy single-group string: that group, fills off
}
export function drBassTrack() { // named bass/triangle wins; else lowest average pitch
  let byName = S.song.tracks.findIndex((tr, ti) => !trackIsDrums(ti) && tr.kind !== "audio" && /bass|tri/i.test(tr.name || ""));
  if (byName >= 0) return byName;
  let best = -1, bestAvg = 1e9;
  S.song.tracks.forEach((tr, ti) => {
    if (trackIsDrums(ti)) return;
    const live = tr.notes.filter(n => !n.gone);
    if (!live.length) return;
    const avg = live.reduce((a, n) => a + n.p, 0) / live.length;
    if (avg < bestAvg) { bestAvg = avg; best = ti; }
  });
  return best;
}
export function drBackbeats(beats) { // explicit meter table, not "adapted"
  if (beats === 4) return [2, 4];
  if (beats === 3) return [3];
  if (beats === 6) return [4];
  return [beats]; // anything else: last beat of the bar
}
export function fmtBarBeat(t) { return posShort(posParts(t)); } // the shared position words (model/grid.js)

export function drGenerate(seed, energyOrOpts, fromBar, toBar, t0Override, t1Override, fillAmt) {
  // v2 (advisor spec): busy = density, hard = velocity, follow = what the kick
  // listens to, feel = backbeat rate. Legacy positional call maps energy ->
  // busy = hard = energy, and hard 3 / follow bass / feel normal is BIT-
  // IDENTICAL to v1 for the same seed (hard consumes zero rng draws).
  if (energyOrOpts && typeof energyOrOpts === "object" && energyOrOpts.style === "around") return drAroundGenerate(seed, energyOrOpts);
  let busy, hard, follow, feel, parts;
  let march = false, marchBass = false; // style "march": a snare-only cadence (marchPattern) instead of the groove
  let winBars = null, winFrom, winTo; // per-bar window (Josh #1277): only these bars / counted beats are rewritten
  if (typeof energyOrOpts === "object" && energyOrOpts !== null) {
    const o = energyOrOpts;
    if (Array.isArray(o.bars) && o.bars.length) winBars = new Set(o.bars);
    winFrom = o.fromBeat; winTo = o.toBeat;
    busy = o.busy ?? 3; hard = o.hard ?? busy;
    follow = o.follow ?? "bass"; feel = o.feel ?? "normal";
    parts = o.parts ?? "all";
    march = o.style === "march"; marchBass = !!o.bass;
    if (o.followTi !== undefined) follow = "bass"; // an explicit track uses the bass-follow engine
    if (Array.isArray(o.followTis) && o.followTis.length) follow = "bass"; // so does a chosen SET of tracks (Ask's drummer tool)
    fillAmt = o.fillAmt ?? 3;
    fromBar = o.fromBar; toBar = o.toBar;
    t0Override = o.t0; t1Override = o.t1;
  } else {
    busy = energyOrOpts; hard = energyOrOpts; follow = "bass"; feel = "normal"; parts = "all";
    if (fillAmt === undefined) fillAmt = 3;
  }
  // scoped reroll (Josh, 2026-08-22, advisor round 2): parts is a SET of
  // kick/snare/hats (pitch groups) + fills (a ROLE — fills contain snares and
  // kicks, so the fill layer scopes by BAR, not pitch). All four = the
  // literal v1 "all" path, bit-identical. ZERO new rng draws in any path.
  const PIECE_GROUPS = {kick: [36, 35], snare: [38, 40, 37], hats: [42, 44, 46]};
  const partsArr = drNormParts(parts);
  const isAllParts = ["kick", "snare", "hats", "fills"].every(g => partsArr.includes(g));
  const fillsOn = partsArr.includes("fills");
  const grooveGroups = partsArr.filter(g => g !== "fills");
  const scopePcs = isAllParts ? null
    : new Set(grooveGroups.flatMap(g => PIECE_GROUPS[g]));
  if (march) fillAmt = 0; // no fills, crashes or phrase marks: the cadence owns its own endings
  if (!fillsOn) fillAmt = 0;
  if (!isAllParts && !partsArr.length) { setInfo("pick at least one part"); return 0; }
  const HARD_DELTA = march ? 0 : 7 * (hard - 3); // march: energy alone sets the dynamics
  const energy = busy; // density reads below
  if (!editableSong()) { setInfo("the Drummer works on your own songs — captures are locked"); return 0; }
  const bt = barTicks(), qt = beatTicks(), beats = beatsPerBarDisp();
  // sub-bar edges: bar loop still walks whole bars (per-bar substreams stay
  // stable), put() clamps every hit to [t0, t1) — a 2.4 start drops bar 2's
  // hits before beat 4, exactly the drums-enter-late workflow
  const t0 = t0Override !== undefined ? t0Override : barStartTick(fromBar); // the pickup frame (#1192): kicks land on the real downbeats; bar 0 is never a target
  const t1 = t1Override !== undefined ? t1Override : barStartTick(toBar + 1);
  if (S.rollnotes.some(n => n.tsdir && n.start > t0 && n.start < t1)) {
    setInfo("the range crosses a meter change — generate each meter's bars separately");
    return 0;
  }
  // beat window (Josh #1277, "vary beats 3 and 4, keep my 1 and 2"): fromBeat..toBeat
  // are counted beats, toBeat inclusive. A kit note starting outside the window
  // is never erased and no hit lands outside it; the groove itself is generated
  // as for whole bars, so a window shows exactly what the full take plays there.
  const windowed = !!winBars || winFrom !== undefined || winTo !== undefined;
  const winLo = winFrom !== undefined ? (winFrom - 1) * qt : 0, winHi = winTo !== undefined ? winTo * qt : Infinity;
  const inWin = t => {
    const b = barAtTick(t);
    if (winBars && !winBars.has(b)) return false;
    const off = t - barStartTick(b);
    return off >= winLo - 1e-6 && off < winHi - 1e-6;
  };
  let di = S.song.tracks.findIndex((_, ti) => trackIsDrums(ti));
  const madeTrack = di < 0, undoLen = S.editUndo.length;
  if (madeTrack) {
    di = addTrackUndoable({name: "drums", notes: []});
    saveDraft();
    renderTrackbar();
  }
  const tr = S.song.tracks[di], isAdd = !isComposition();
  const oFollowTi = typeof energyOrOpts === "object" && energyOrOpts !== null ? energyOrOpts.followTi : undefined;
  // followTis (2026-10-05, Ask's drummer tool: "match pulse one and pulse two
  // rather than the triangle"): a SET of followed tracks. One entry is the
  // followTi path exactly; two or more merge — one candidate per onset tick
  // (the longest note there — both pulses striking together is one kick, not
  // two), in time order — and every followed track counts as "the bass" for
  // break detection. Absent (the dialog, legacy calls): byte-identical to before.
  const oFollowTis = typeof energyOrOpts === "object" && energyOrOpts !== null && Array.isArray(energyOrOpts.followTis)
    ? energyOrOpts.followTis.filter(ti => S.song.tracks[ti] && !trackIsDrums(ti)) : [];
  const bassTi = oFollowTis.length === 1 ? oFollowTis[0]
    : oFollowTi !== undefined && S.song.tracks[oFollowTi] ? oFollowTi : drBassTrack();
  const followSet = new Set(oFollowTis.length > 1 ? oFollowTis : [bassTi]);
  // context per bar: break = nothing but bass (or nothing at all) SOUNDING there,
  // or a declared section label saying so — a sustained melody note is not a break
  // a break is a DROPOUT: bars where the texture thins to the followed track
  // alone. If no OTHER track plays anywhere in the range (a one-voice
  // passage), nothing dropped out — only a labeled "break" section counts.
  let rangeHasOthers = false;
  S.song.tracks.forEach((mtr, ti) => {
    if (ti === di || followSet.has(ti) || trackIsDrums(ti)) return;
    if (mtr.notes.some(n => !n.gone && n.t < t1 && n.t + n.d > t0)) rangeHasOthers = true;
  });
  // labeled "break" sections silence EXACTLY their span (a Break ending at
  // 14.1 must not mute all of bar 14 — Josh, 2026-08-22); put() enforces it
  const breakSpans = visibleNotes().filter(n => n.section && /break/i.test(n.text))
    .map(n => ({s: n.start, e: n.end || n.start + bt}));
  const inLabeledBreak = t => breakSpans.some(sp => t >= sp.s && t < sp.e);
  const isBreak = bar => {
    const bs = barStartTick(bar), be = bs + bt;
    if (breakSpans.some(sp => sp.s <= bs && sp.e >= be)) return true; // fully covered bar
    if (!rangeHasOthers) return false;
    let melodic = false;
    S.song.tracks.forEach((mtr, ti) => {
      if (ti === di || followSet.has(ti) || trackIsDrums(ti)) return;
      if (mtr.notes.some(n => !n.gone && n.t < be && n.t + n.d > bs)) melodic = true;
    });
    return !melodic;
  };
  // boundaries inside the range: section starts + the loop target — the bar BEFORE gets the fill
  const boundaries = drBoundaries(t0, t1);
  // fill bars (role scope): the bar BEFORE each boundary; boundary/arrival
  // downbeat ticks carry the crash
  const fillBarSet = new Set([...boundaries].map(b => b - 1));
  // phrase bars (every 4th bar of a section) are fill scope whatever the knob
  // says, so a fills-only reroll with fills off strips old phrase fills too
  for (let bar = fromBar; bar <= toBar; bar++) if (drSectionPos(bar).k % 4 === 0) fillBarSet.add(bar);
  const crashTicks = new Set([...boundaries].map(b => barStartTick(b)));
  if (boundaries.has(fromBar)) crashTicks.add(barStartTick(fromBar));
  const inFillScope = t => fillBarSet.has(barAtTick(t)) || crashTicks.has(t);
  const chordStarts = new Set(visibleNotes().filter(n => n.chord && !n.section && !(n.layer > 0) && n.pedal !== true).map(n => n.start)); // layer 0 only, no pedal bands — as the Bassist reads (#1159–#1162, #1177)
  // same label = same drums (the app's own same-label-same-color convention,
  // extended; advisor 2026-08-22): the GROOVE substream keys on the label
  // hash, so identically-labeled sections restate bar-for-bar. EXACT label
  // match — no stemming, that would be inference. The groove REPEATS (B6,
  // 2026-10-05): within a section the stream keys on the bar's place in a
  // 4-bar cycle — A B A C — a 2-bar loop with a turnaround bar, the way a
  // drummer holds a pattern instead of wandering (bass-following kicks still
  // read the actual bass each bar). Unsectioned bars use one constant base.
  // Fills and arrival crashes stay keyed on absolute bars: a fill is
  // commentary on what comes NEXT, and varied fills between identical grooves
  // is what a human drummer does. Revert B6 alone: grooveLane = sectionLane.
  const grooveLane = bar => {
    const {base, k} = drSectionPos(bar);
    return (base + [0, 1, 0, 3][(k - 1) % 4]) >>> 0;
  };
  let bass;
  if (oFollowTis.length > 1) { // the merged follow line (see followTis above)
    const byT = new Map();
    for (const ti of followSet) for (const n of S.song.tracks[ti].notes) {
      if (n.gone || n.t < t0 || n.t >= t1) continue;
      const cur = byT.get(n.t);
      if (!cur || n.d > cur.d) byT.set(n.t, {t: n.t, d: n.d, p: n.p});
    }
    bass = [...byT.values()].sort((a, b) => a.t - b.t);
  } else bass = bassTi >= 0 ? S.song.tracks[bassTi].notes.filter(n => !n.gone && n.t >= t0 && n.t < t1) : [];
  const melodic = S.song.tracks.filter((mtr, ti) => ti !== di && !trackIsDrums(ti) && mtr.kind !== "audio");
  const onsetsIn = (a, b) => { // sorted unique note starts of every non-drum track in [a, b) — what a stabs fill hits with
    const set = new Set();
    for (const mtr of melodic) for (const n of mtr.notes) if (!n.gone && n.t >= a && n.t < b) set.add(n.t);
    return [...set].sort((x, y) => x - y);
  };
  // ---- erase everything the kit holds in the range (idempotent replace) ----
  const erased = [];
  tr.notes.forEach((n, ni) => {
    if (!n.gone && n.t >= t0 && n.t < t1 && (!windowed || inWin(n.t)) &&
        (!scopePcs || scopePcs.has(n.p) || (fillsOn && inFillScope(n.t)))) {
      n.gone = true;
      const rn = S.song.rawNotes && n.ri !== undefined && S.song.rawNotes[di][n.ri];
      if (rn) rn.gone = true;
      erased.push({ti: di, ni});
    }
  });
  // ---- generate ----
  const hits = []; // {t, p, v, d}
  const put = (t, p, v, d, floor) => {
    if (t < t0 || t >= t1) return;
    if (windowed && !inWin(t)) return;
    if (scopePcs && !scopePcs.has(p) && !(fillsOn && inFillScope(t))) return; // out-of-scope pieces are KEPT
    if (inLabeledBreak(t)) return; // a declared Break silences its exact span
    let vv = v + HARD_DELTA; // hard: one uniform shift, applied nowhere else
    if (p === 42) vv = Math.max(40, vv); // hats never fall back into the inaudible zone
    if (floor) vv = Math.max(floor, vv); // ghosts: hard may not push them to nothing
    hits.push({t, p, v: Math.max(1, Math.min(127, Math.round(vv))), d});
  };
  // a boundary AT the range start: this generation owns the arrival — crash it
  // (section-at-a-time workflow: the intro pass plays the fill, this pass lands)
  if (!march && boundaries.has(fromBar) && !isBreak(fromBar)) {
    const arng = drumRng(seed, fromBar * 7919 + 47);
    put(barStartTick(fromBar), 49, 100 + arng() * 12, 120);
  }
  if (march) { // one pure pattern for the whole range; put() clamps to [t0, t1), scopes parts and honors labeled breaks
    const base = barStartTick(fromBar);
    for (const h of marchPattern(seed, {beats, qt, ppq: S.song.ppq, bars: toBar - fromBar + 1, energy: busy, bass: marchBass}))
      if (!isBreak(fromBar + Math.floor(h.off / bt))) put(base + h.off, h.p, h.v, h.d);
  }
  let prevFill = null; // the last fill chosen in THIS take, in bar order — two in a row never match
  for (let bar = fromBar; bar <= toBar && !march; bar++) {
    if (scopePcs && scopePcs.size === 0 && fillsOn && !fillBarSet.has(bar)) continue; // fills-only: touch fill bars alone
    if (isBreak(bar)) continue; // his breaks are sacred: the drummer lays out
    const lane = grooveLane(bar);
    const rng = drumRng(seed, lane);
    const bs = barStartTick(bar);
    // fill window (the fill owns its beats; skeleton and hats yield inside it).
    // Fill substreams key on the ABSOLUTE bar, apart from the groove: a fill
    // is commentary on what comes next, and widening the range never re-rolls
    // a fill in a bar already liked.
    let fill = null, frng = null;
    if (boundaries.has(bar + 1)) { // section fill: before a declared boundary, crash on the arrival
      if (fillAmt > 0) {
        frng = drumRng(seed, bar * 7919 + 13);
        // the FILLS knob (not energy) picks the band and the odds — Logic's
        // Fill Amount/Complexity split, collapsed to one knob (Josh, 2026-08-22)
        const pool = DR_FILLS.filter(f => fillAmt >= f.minE && fillAmt <= f.maxE);
        if (frng() < 0.35 + 0.12 * fillAmt) fill = drPickFill(frng, fillAmt, pool, prevFill);
      }
    } else if (fillAmt >= 3) { // phrase fill: a small lift on the 8th (fills 3) or 4th (fills 4-5) bar of a section, no crash
      const k = drSectionPos(bar).k;
      if (k % 8 === 0 || (fillAmt >= 4 && k % 4 === 0)) {
        frng = drumRng(seed, bar * 7919 + 29);
        if (frng() < 0.25 + 0.1 * fillAmt) {
          const pool = fillAmt >= 4 && k % 8 === 0 ? DR_SMALL_FILLS.concat(DR_MEDIUM_FILLS) : DR_SMALL_FILLS;
          fill = drPickFill(frng, 3, pool, prevFill); // even pick: no fill dominates the middle of a section
        }
      }
    }
    if (fill) prevFill = fill.name;
    const fillStart = fill ? bs + (beats - Math.min(fill.len, beats)) * qt : Infinity;
    // skeleton: kick on 1 (fixed in every feel) — knobs never move the anchor
    put(bs, 36, 104 + rng() * 8, 70);
    let barSnareV = 0; // tracked PRE-delta: the hats-under-snare discipline shifts uniformly
    const backs = feel === "half" ? [Math.floor(beats / 2) + 1] : drBackbeats(beats);
    if (feel === "double") { // skank/D-beat: kick every beat, snare every offbeat 8th
      for (let k = 1; k < beats; k++) {
        const t = bs + k * qt;
        if (t < fillStart) put(t, 36, 96 + rng() * 8, 65);
      }
      for (let k = 0; k < beats; k++) {
        const t = bs + (k + 0.5) * qt;
        if (t >= fillStart) continue;
        const v = 100 + rng() * 16;
        barSnareV = Math.max(barSnareV, v);
        put(t, 38, v, 55);
      }
    } else {
      for (const b of backs) {
        const t = bs + (b - 1) * qt;
        if (t >= fillStart) continue;
        const v = 100 + rng() * 16;
        barSnareV = Math.max(barSnareV, v);
        put(t, 38, v, 60);
      }
    }
    if (!barSnareV) barSnareV = 108;
    if (scopePcs && !grooveGroups.includes("snare")) { // snares kept, not generated: cap under the REAL ones
      let kept = 0;
      for (const n of tr.notes) if (!n.gone && n.t >= bs && n.t < bs + bt && (n.p === 38 || n.p === 40)) kept = Math.max(kept, n.v || 0);
      if (kept) barSnareV = kept;
    }
    // ghost notes: soft snares on the 16th either side of a backbeat — the
    // motion busy promises. Their own substream, keyed like the groove so
    // they repeat with it; none in a fill window, none under double (every
    // slot is owned); a floor of 18 so hard 1 can't erase them
    if (feel !== "double" && busy >= 3) {
      const g = drumRng(seed ^ 0x5BD1E995, lane);
      const prob = [0, 0, 0.5, 0.6, 0.7][busy - 1], cap = [0, 0, 1, 2, 3][busy - 1];
      let ghosts = 0;
      for (const b of backs) for (const sl of [(b - 1) * 4 - 1, (b - 1) * 4 + 1]) {
        if (sl < 1 || sl >= beats * 4 || ghosts >= cap || g() >= prob) continue;
        ghosts++;
        const t = bs + sl * qt / 4;
        if (t < fillStart) put(t, 38, 28 + g() * 12, 30, 18);
      }
    }
    // hats: table by feel + busy; ceiling stays under the bar's snare
    const hatCap = Math.min(88, barSnareV - 12); // under the snare, but audible in the mix
    const hatStep = feel === "half" ? (busy <= 2 ? qt : qt / 2) : qt / 2; // half thins a notch
    for (let t = bs; t < bs + bt; t += hatStep) {
      if (t >= fillStart) break;
      const on = Math.abs((t - bs) % qt) < 1;
      put(t, 42, Math.min(hatCap, on ? 66 + rng() * 16 : 52 + rng() * 12), 40);
      const pairGate = feel === "half" ? busy >= 5 : busy >= 4;
      const pairProb = feel === "half" ? 0.12 * (busy - 1) : 0.12 * busy;
      if (pairGate && !on && rng() < pairProb) put(t + qt / 4, 42, Math.min(hatCap, 50 + rng() * 10), 35);
    }
    if (follow === "bass" && feel !== "double") { // double already owns every slot
      // bass-following kicks: offbeat bass onsets, probability by busy, capped 2/bar
      let extra = 0;
      for (const n of bass) {
        if (n.t < bs || n.t >= bs + bt || n.t >= fillStart) continue;
        const beatPos = (n.t - bs) / qt;
        if (Math.abs(beatPos - Math.round(beatPos)) < 0.01 && (Math.round(beatPos) === 0)) continue; // beat 1 covered
        if (extra >= 2) break;
        if (rng() < 0.12 + 0.1 * busy) { put(n.t, 36, 88 + rng() * 12, 60); extra++; }
      }
      // agogic snare on the bass's LONG notes (Josh's own device)
      for (const n of bass) {
        if (n.t < bs || n.t >= bs + bt || n.t >= fillStart) continue;
        if (n.d >= qt * 1.5 && !backs.some(b => Math.abs(n.t - (bs + (b - 1) * qt)) < 5))
          put(n.t, 38, Math.min(120, barSnareV + 8), 60);
      }
    } else if (follow === "chords") { // declared chord starts get the kick — deterministic
      let ck = 0;
      for (const ct of chordStarts) {
        if (ct < bs || ct >= Math.min(bs + bt, fillStart)) continue;
        if (Math.abs(ct - bs) < 5) continue; // downbeat already kicked
        if (ck >= 4) break; // harmonic-rhythm-compression safety
        put(ct, 36, 92 + rng() * 12, 60);
        ck++;
      }
    }
    // the fill itself, then a crash lands on the boundary downbeat (next bar's put)
    if (fill) for (const h of fill.hits(frng, qt, beats, {bs, onsets: onsetsIn(fillStart, bs + bt).map(t => t - bs)}))
      put(bs + h.off, h.p, h.v, h.d);
    if (boundaries.has(bar + 1) && bar + 1 <= toBar && !isBreak(bar + 1)) {
      put(bs + bt, 49, 100 + rng() * 12, 120);
    }
  }
  // chord-change downbeat accents (+12, capped) — harmonic-rhythm compression
  // densifies these automatically, so his device is honored for free
  if (follow !== "off" && !march) for (const ct of chordStarts) {
    if (ct < t0 || ct >= t1) continue;
    for (const h of hits) if (h.t === ct && (h.p === 36 || h.p === 42)) h.v = Math.min(h.p === 42 ? 76 + HARD_DELTA : 127, h.v + 12);
  }
  hits.sort((a, b) => a.t - b.t || a.p - b.p);
  const added = [];
  for (const h of hits) {
    addSongNote(di, {t: h.t, d: h.d, p: h.p, v: h.v, added: isAdd});
    added.push({ti: di, ni: tr.notes.length - 1});
  }
  pushUndo({kind: "group", entries: [{kind: "eraseBatch", items: erased}, {kind: "addBatch", items: added}]});
  if (madeTrack) undoTrackAdd(di, undoLen); // a kit the Drummer made leaves with its take
  saveEdits();
  computeSongEnd();
  if (S.viewMode === "score") buildScoreModel();
  S.view.y = 1e9;
  clampView();
  draw();
  return added.length;
}

// ---- Around my part (Josh #1296): his hits on one kit piece stay exactly as
// written; aroundPattern (gen/around.js, pure) adds the layers around them.
// One group undo: the shape's loudness changes (mod), the replaced layer keys
// (eraseBatch) and the new hits (addBatch). Never makes a track: with no kit
// notes in the range there is nothing to build around.
export const DR_BACKBONE = {snare: [38, 37], kick: [36, 35], hats: [42, 44, 46]};
export function drBackboneKeys(notesInRange, piece) { // → {keys, ornKey}: a snare part written on 40 alone keeps 40 and takes its ornaments on 38
  if (piece !== "snare") return {keys: DR_BACKBONE[piece], ornKey: 40};
  const main = notesInRange.some(n => n.p === 38 || n.p === 37);
  return main || !notesInRange.some(n => n.p === 40) ? {keys: [38, 37], ornKey: 40} : {keys: [40], ornKey: 38};
}
export function drAutoBackbone(notesInRange) { // the piece with the most hits there (snare first on a tie)
  let best = "snare", bestN = -1;
  for (const piece of ["snare", "kick", "hats"]) {
    const keys = piece === "snare" ? [38, 37, 40] : DR_BACKBONE[piece];
    const k = notesInRange.filter(n => keys.includes(n.p)).length;
    if (k > bestN) { best = piece; bestN = k; }
  }
  return best;
}
function drRefuse(msg) { S.drLast = {refused: msg}; setInfo(msg); return 0; } // the song chat repeats the refusal word for word
export function drAroundGenerate(seed, o) {
  S.drLast = null;
  if (!editableSong()) return drRefuse("the Drummer works on your own songs — captures are locked");
  const bt = barTicks(), qt = beatTicks(), beats = beatsPerBarDisp();
  const fromBar = o.fromBar, toBar = o.toBar;
  const t0 = o.t0 !== undefined ? o.t0 : barStartTick(fromBar), t1 = o.t1 !== undefined ? o.t1 : barStartTick(toBar + 1);
  if (S.rollnotes.some(n => n.tsdir && n.start > t0 && n.start < t1)) return drRefuse("the range crosses a meter change — generate each meter's bars separately");
  const di = S.song.tracks.findIndex((_, ti) => trackIsDrums(ti));
  const where = fmtBarBeat(t0) + "–" + fmtBarBeat(t1);
  if (di < 0) return drRefuse("no kit notes in " + where + " to build around — pencil your part on a drum track first");
  const tr = S.song.tracks[di];
  const live = tr.notes.map((n, ni) => ({n, ni})).filter(({n}) => !n.gone && n.t >= t0 && n.t < t1);
  const piece = o.backbone && DR_BACKBONE[o.backbone] ? o.backbone : drAutoBackbone(live.map(x => x.n));
  const {keys, ornKey} = drBackboneKeys(live.map(x => x.n), piece);
  const bb = live.filter(({n}) => keys.includes(n.p)).sort((a, b) => a.n.t - b.n.t || a.n.p - b.n.p);
  if (!bb.length) return drRefuse("no " + piece + " hits in " + where + " to build around");
  const base = barStartTick(fromBar), bars = toBar - fromBar + 1;
  const winOn = (Array.isArray(o.bars) && o.bars.length) || o.fromBeat !== undefined || o.toBeat !== undefined;
  const win = winOn ? {bars: Array.isArray(o.bars) && o.bars.length ? o.bars.map(b => b - fromBar) : null,
    lo: o.fromBeat !== undefined ? (o.fromBeat - 1) * qt : 0, hi: o.toBeat !== undefined ? o.toBeat * qt : Infinity} : null;
  const tp = S.song.tempos || [], ti0 = tp.reduce((k, e, i) => e.tick <= t0 ? i : k, 0);
  const bpm = tp.length ? Math.round(60e6 / tp[ti0].usq * 1000) / 1000 : 120;
  const add = Array.isArray(o.add) ? o.add : ["bass_drum", "cymbals", "shape", "ornaments"];
  const res = aroundPattern({beats, qt, ppq: S.song.ppq, bpm, bars, lo: t0 - base, hi: t1 - base, piece, add, n: o.n || 0, seed, ornKey, win,
    backbone: bb.map(({n}) => ({off: n.t - base, p: n.p, v: n.v, d: n.d}))});
  const inWinAbs = t => { if (t < t0 || t >= t1) return false; if (!win) return true; const r = t - base, k = Math.floor(r / bt);
    if (win.bars && !win.bars.includes(k)) return false; const x = r - k * bt; return x >= win.lo - 1e-6 && x < win.hi - 1e-6; };
  const eraseKeys = new Set([...(res.combo.bass >= 0 ? [36, 35] : []), ...(res.combo.cymbals >= 0 ? [49, 57] : []), ...(res.combo.ornaments >= 0 ? [ornKey] : [])]);
  const erased = [], mods = [], added = [], isAdd = !isComposition();
  for (const {n, ni} of live) {
    if (keys.includes(n.p) || !eraseKeys.has(n.p) || !inWinAbs(n.t)) continue;
    n.gone = true;
    const rn = S.song.rawNotes && n.ri !== undefined && S.song.rawNotes[di][n.ri];
    if (rn) rn.gone = true;
    erased.push({ti: di, ni});
  }
  for (const {i, v} of res.vel) {
    const {n, ni} = bb[i];
    mods.push({ti: di, ni, ...(n.ri !== undefined ? {ri: n.ri} : {}), t: n.t, d: n.d, p: n.p, v: n.v});
    n.v = v;
    const rn = S.song.rawNotes && n.ri !== undefined && S.song.rawNotes[di][n.ri];
    if (rn) rn.v = v;
  }
  for (const h of res.hits) {
    addSongNote(di, {t: base + h.off, d: h.d, p: h.p, v: h.v, added: isAdd});
    added.push({ti: di, ni: tr.notes.length - 1});
  }
  pushUndo({kind: "group", entries: [{kind: "mod", items: mods}, {kind: "eraseBatch", items: erased}, {kind: "addBatch", items: added}]});
  S.drLast = {style: "around", names: res.names, kept: bb.length, piece, hits: added.length, shaped: mods.length};
  saveEdits();
  computeSongEnd();
  if (S.viewMode === "score") buildScoreModel();
  draw();
  return added.length + mods.length;
}

// ---- March: a snare-only military cadence (Josh, 2026-10-28: "randomly generate
// different kinds of military beats on the snare drum so I can test them") ----
// PURE: marchPattern(seed, {beats, qt, ppq, bars, energy, bass}) → [{off, p, v, d}],
// off in ticks from the range start, sorted. No S, no globals — the native app
// ports it against tests/fixtures/march-goldens.json. Bars are built from one-
// beat cells (a dotted-quarter pulse in compound meters), on a 24-unit grid per
// cell so 16ths, 32nds and triplets share one table. Bars cycle A B A cadence;
// A and B restate across phrases (a cadence repeats), the 4th bar's last cell
// and the range's final stroke vary (accented close).
// Cell tokens: A accent, x normal, g ghost, . rest, F flam on an accent,
// f flam on a normal, D drag on a normal. {roll}/{buzz} cells carry their own spacing.
const MARCH_SIMPLE = [ // [tokens (4 = 16ths of a beat; 8 = a 2-beat cell), weight class]
  ["A...", "acc"], ["x...", "acc"], ["A.x.", "acc"], ["A..x", "acc"], ["x.A.", "acc"], ["A.xx", "acc"],
  ["Axxx", "run"], ["Axgx", "run"], ["AxxA", "run"], ["xxAx", "run"], ["gxAx", "run"], ["AxAx", "run"],
  ["AgxxAgxx", "para"], ["xgAxxgAx", "para"],
  ["F...", "flam"], ["F.x.", "flam"], ["FxFx", "flam"], ["x.F.", "flam"], ["xxxF", "flam"], ["f.xf", "flam"],
  ["D...", "drag"], ["x.D.", "drag"], ["D.xD", "drag"], ["xxxD", "drag"],
  [{roll: 5}, "roll5"], [{roll: 7}, "roll7"],
  [{buzz: 3}, "buzz"], [{buzz: 2}, "buzz"], [{buzz: 3, span: 2}, "buzz"],
  ["....", "rest"],
];
const MARCH_COMPOUND = [ // 6 = 16ths of a dotted-quarter pulse
  ["A.....", "acc"], ["A..x..", "acc"], ["A.x.x.", "acc"], ["x..A..", "acc"], ["A..xx.", "acc"],
  ["AxxAxx", "run"], ["AxxA.x", "run"], ["AgxAgx", "run"], ["Axxxxx", "run"], ["A.xxxx", "run"],
  ["F.....", "flam"], ["F..F..", "flam"], ["x..F..", "flam"], ["f.xf.x", "flam"],
  ["D.....", "drag"], ["x..D..", "drag"], ["D.xD.x", "drag"],
  [{roll: 5}, "roll5"], [{roll: 7}, "roll7"],
  [{buzz: 2}, "buzz"], [{buzz: 2, span: 2}, "buzz"],
  ["......", "rest"],
];
const MARCH_CADENCE = {
  simple: [["xxxA", "run"], ["x.xF", "flam"], [{roll: 5}, "roll5"], [{roll: 7}, "roll7"], ["gxxD", "drag"]],
  compound: [["xxxxxA", "run"], ["x..xxF", "flam"], [{roll: 5}, "roll5"], [{roll: 7}, "roll7"]],
};
const MARCH_W = { // [energy 1..5] weight per class: low = sparse accents and flams, high = runs and rolls
  acc: [5, 4, 2, 1, 1], run: [1, 2, 3, 4, 4], para: [0, 1, 2, 2, 2], flam: [4, 3, 2, 1, 1], drag: [1, 2, 2, 2, 1],
  roll5: [0, 1, 2, 3, 3], roll7: [0, 0, 1, 2, 3], buzz: [0, 0, 1, 2, 3], rest: [1, 1, 1, 0, 0],
};
function marchCellEvents(def, n, rng, V, compound) { // → {span, ev: [{u, v, kind}]}, u in 1/24 cell
  const tok = def[0], ev = [];
  if (typeof tok === "string") {
    const span = tok.length / n, per = 24 / n;
    for (let i = 0; i < tok.length; i++) {
      const c = tok[i];
      if (c === ".") continue;
      const lvl = c === "A" || c === "F" ? "A" : c === "g" ? "g" : "x";
      ev.push({u: i * per, v: V[lvl] + (lvl === "A" ? 0 : Math.floor(rng() * 7)),
               kind: c === "F" || c === "f" ? "f" : c === "D" ? "d" : "n"});
    }
    return {span, ev};
  }
  if (tok.roll) { // an even run of 32nds closed by an accent
    const sp = compound ? 2 : 3, k = tok.roll === 5 ? 4 : 6;
    for (let i = 0; i < k; i++) ev.push({u: i * sp, v: Math.round((V.g + V.x) / 2), kind: "n"}); // even, then the accent on the release
    ev.push({u: k * sp, v: V.A, kind: "n"});
    return {span: 1, ev};
  }
  const span = tok.span || 1, count = Math.round(24 * span / tok.buzz); // buzz: dense and soft, a crescendo
  for (let i = 0; i < count; i++) ev.push({u: i * tok.buzz, v: V.g - 8 + Math.round((V.x - V.g + 8) * i / (count - 1)) + Math.floor(rng() * 5), kind: "n"});
  return {span, ev};
}
export function marchPattern(seed, o) {
  const beats = o.beats, qt = o.qt, ppq = o.ppq, bars = o.bars, e = Math.max(1, Math.min(5, Math.round(o.energy ?? 3)));
  const compound = qt < ppq && beats >= 6 && beats % 3 === 0;
  const half = !compound && qt < ppq; // x/8 simple meters: a cell is two eighths (no 32nd runs); an odd last eighth is a lone stroke
  const cellT = compound ? 3 * qt : half ? 2 * qt : qt, units = compound ? beats / 3 : half ? Math.floor(beats / 2) : beats, n = compound ? 6 : 4;
  const tail = half && beats % 2 === 1;
  const vocab = compound ? MARCH_COMPOUND : MARCH_SIMPLE, cad = compound ? MARCH_CADENCE.compound : MARCH_CADENCE.simple;
  const V = {A: 104 + 6 * (e - 3), x: 78 + 4 * (e - 3), g: 46 + 3 * (e - 3)};
  const grace = Math.max(1, Math.round(ppq / 16)), bt = beats * qt, salt = 0x3A8C17;
  const dMain = Math.round(ppq * 0.1), dSoft = Math.round(ppq * 0.0625), dGrace = Math.round(ppq * 0.05), dKick = Math.round(ppq * 0.15); // lengths scale with ppq
  const pick = (rng, pool, left, first, noGrace) => {
    const ok = pool.filter(d => {
      const span = typeof d[0] === "string" ? d[0].length / n : d[0].span || 1;
      if (span > left) return false;
      if (!first) return true;
      if (d[1] === "rest" || d[1] === "buzz") return false; // a bar opens on a stroke
      if (noGrace && (d[1] === "flam" || d[1] === "drag")) return false;
      return typeof d[0] !== "string" || d[0][0] !== ".";
    });
    const w = d => MARCH_W[d[1]][e - 1];
    const total = ok.reduce((a, d) => a + w(d), 0);
    let r = rng() * total;
    for (const d of ok) { r -= w(d); if (r < 0) return d; }
    return ok[ok.length - 1];
  };
  const barCells = (rng, ending, endRng, first, noGrace) => { // → [{at (cell index), cell}]
    const out = [];
    let u = 0;
    const lim = ending ? units - 1 : units;
    while (u < lim) {
      const d = pick(rng, vocab, lim - u, u === 0 && first, noGrace);
      const c = marchCellEvents(d, n, rng, V, compound);
      out.push({at: u, c}); u += c.span;
    }
    if (ending) {
      const d = cad[Math.floor(endRng() * cad.length)];
      out.push({at: units - 1, c: marchCellEvents(d, n, endRng, V, compound)});
    }
    if (tail) out.push({at: units, c: {span: 0.5, ev: [{u: 0, v: rng() < 0.5 ? V.A : V.x + Math.floor(rng() * 7), kind: "n"}]}});
    return out;
  };
  const hits = [], graces = [];
  for (let k = 0; k < bars; k++) {
    const role = [1, 2, 1, 1][k % 4], phrase = Math.floor(k / 4);
    const isLast = k === bars - 1, ending = k % 4 === 3 || isLast;
    const rng = drumRng((seed ^ salt) >>> 0, role);
    const cells = barCells(rng, ending && units > 1, drumRng((seed ^ salt) >>> 0, 100 + phrase * 4 + (isLast ? 1 : 0)), true, k === 0);
    const bs = k * bt;
    for (const {at, c} of cells) for (const ev of c.ev) {
      const off = bs + at * cellT + Math.round(ev.u * cellT / 24);
      if (ev.kind === "f") graces.push({off: off - grace, p: 38, v: Math.max(1, V.g - 6), d: dGrace});
      if (ev.kind === "d") graces.push({off: off - 2 * grace, p: 38, v: Math.max(1, V.g - 6), d: dGrace}, {off: off - grace, p: 38, v: Math.max(1, V.g - 4), d: dGrace});
      hits.push({off, p: 38, v: Math.max(1, Math.min(127, ev.v)), d: ev.kind === "n" && ev.v < V.g ? dSoft : dMain});
    }
    if (o.bass) for (let b = 0; b < (compound ? 1 : Math.ceil(beats / 2)); b++)
      hits.push({off: bs + (compound ? 0 : b * 2 * qt), p: 36, v: 84, d: dKick}); // alternate beats (1 and 3 in four)
  }
  const snares = hits.filter(h => h.p === 38); // a grace that lands within `grace` ticks of another stroke is dropped, bar lines included
  for (const g of graces) if (!snares.some(h => Math.abs(h.off - g.off) < grace) && !graces.some(o => o !== g && Math.abs(o.off - g.off) < grace) && g.off >= 0) hits.push(g);
  let lastI = -1; // the range closes on an accented stroke
  hits.forEach((h, i) => { if (h.p === 38 && (lastI < 0 || h.off >= hits[lastI].off)) lastI = i; });
  if (lastI >= 0) hits[lastI].v = Math.min(127, V.A + 8);
  return hits.sort((a, b) => a.off - b.off || a.p - b.p);
}
