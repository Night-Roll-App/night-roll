// Guitar tab for Export score / tab (docs/plans/2026-11-27-score-tab-export.md
// §6, review blocker 5; phase 3): string/fret assignment over the score model's
// events by the guitar app's fingering model, the tunings and capo, and the
// ASCII tab text. Pure — imports nothing, so render/instrument.js (layer 3)
// takes its fretboard numbers from here rather than the other way round
// (tools/split/check.mjs: export is layer 2).
//
// Learning mode: the text carries frets, bar lines where the ruler puts them,
// the track name and the file's own tempo — a meter line only when declared,
// never a key or a chord name (his own section and chord annotations only when
// the export's switch asks for them; off by default).

// high e first — tab convention (the top line of a tab is the high string)
export const TAB_TUNING = [64, 59, 55, 50, 45, 40];
export const TAB_STRING_NAMES = ["e", "B", "G", "D", "A", "E"];
export const TAB_FRETS = 24;
export const TAB_CAPO_MAX = 12;
// The tunings Export score / tab offers (phase 3): the guitar app's list
// (GuitarTheory InstrumentProfile.guitar.tuningIDs, same ids and order).
// open = MIDI of each open string, high first; names in the same order (the
// high string lower-case, as tab writes it).
export const TAB_TUNINGS = [
  {id: "standard", label: "Standard", open: [64, 59, 55, 50, 45, 40], names: ["e", "B", "G", "D", "A", "E"]},
  {id: "half-step-down", label: "Half step down", open: [63, 58, 54, 49, 44, 39], names: ["eb", "Bb", "Gb", "Db", "Ab", "Eb"]},
  {id: "full-step-down", label: "Full step down", open: [62, 57, 53, 48, 43, 38], names: ["d", "A", "F", "C", "G", "D"]},
  {id: "drop-d", label: "Drop D", open: [64, 59, 55, 50, 45, 38], names: ["e", "B", "G", "D", "A", "D"]},
  {id: "drop-c-sharp", label: "Drop C#", open: [63, 58, 54, 49, 44, 37], names: ["d#", "A#", "F#", "C#", "G#", "C#"]},
  {id: "drop-c", label: "Drop C", open: [62, 57, 53, 48, 43, 36], names: ["d", "A", "F", "C", "G", "C"]},
  {id: "open-g", label: "Open G", open: [62, 59, 55, 50, 43, 38], names: ["d", "B", "G", "D", "G", "D"]},
  {id: "open-d", label: "Open D", open: [62, 57, 54, 50, 45, 38], names: ["d", "A", "F#", "D", "A", "D"]},
  {id: "open-e", label: "Open E", open: [64, 59, 56, 52, 47, 40], names: ["e", "B", "G#", "E", "B", "E"]},
  {id: "dadgad", label: "DADGAD", open: [62, 57, 55, 50, 45, 38], names: ["d", "A", "G", "D", "A", "D"]},
];
export function tabTuningOf(id) { return TAB_TUNINGS.find(t => t.id === id) || TAB_TUNINGS[0]; }
// A capo request → a whole fret 0…TAB_CAPO_MAX (junk → 0).
export function tabCapoOf(c) { const n = Math.round(+c); return Number.isFinite(n) ? Math.max(0, Math.min(TAB_CAPO_MAX, n)) : 0; }

// Octave-fold a pitch into the neck's range; shift = octaves moved (0 = on
// the neck as written). The fold is what lets an NES line two octaves above
// the neck still print; the `*` in the text says it was moved.
export function tabFold(p, tuning = TAB_TUNING, frets = TAB_FRETS) {
  const lo = Math.min(...tuning), hi = Math.max(...tuning) + frets;
  let shift = 0;
  while (p > hi) { p -= 12; shift--; }
  while (p < lo) { p += 12; shift++; }
  return {p, shift};
}

// Every string/fret where a (folded) pitch lies on the neck; string is
// 1-based from the high e (MusicXML's numbering, and the tab's top line).
export function tabCandidates(p, tuning = TAB_TUNING, frets = TAB_FRETS) {
  const out = [];
  tuning.forEach((open, i) => { const f = p - open; if (f >= 0 && f <= frets) out.push({string: i + 1, fret: f}); });
  return out;
}

// A chord's voicings: every way to put its pitches on distinct strings. Kept:
// the hand-sized ones (fretted span <= 3, i.e. four fingers) when any exist,
// else all; the 16 cheapest by (fret sum, span). More notes than strings → no
// voicing (the caller places what fits).
function tabChordVoicings(candLists) {
  const n = candLists.length, all = [], used = new Set(), pick = new Array(n);
  const dfs = i => {
    if (all.length > 4000) return;
    if (i === n) {
      const fr = pick.filter(c => c.fret > 0).map(c => c.fret);
      all.push({pos: pick.slice(), sum: pick.reduce((a, c) => a + c.fret, 0), span: fr.length ? Math.max(...fr) - Math.min(...fr) : 0});
      return;
    }
    for (const c of candLists[i]) {
      if (used.has(c.string)) continue;
      used.add(c.string); pick[i] = c; dfs(i + 1); used.delete(c.string);
    }
  };
  dfs(0);
  const hand = all.filter(v => v.span <= 3);
  return (hand.length ? hand : all).sort((a, b) => a.sum - b.sum || a.span - b.span).slice(0, 16);
}

// The fingering model (plan phase 3: a port of the guitar app's
// GuitarTheory Fingering.assign — its string/fret half; tab carries no finger
// numbers). One Viterbi pass over the staff's struck events: a state is (the
// event's candidate, the fret of the last FRETTED note so far, -1 = none — an
// open string in between does not hide a leap). Costs, as the Swift: the fret
// (+2 for an open string), 2 per string crossed between neighbours, 10 per
// fret beyond a stretch of 3 from the hand to this fretted note. Ties: the
// candidates in (fret, low string first) order and states in key order; the
// first minimum wins, as there. A chord (the Swift places lines only) is one
// step whose candidates are its voicings: cost = its lowest fretted fret (+2
// if every string is open) + 10 per fret its own span passes 3; its string for
// the crossing is the top note's; the hand goes to its lowest fretted fret.
function tabCandOne(c, nStrings) { return {pos: [c], fret: c.fret, low: c.fret, high: c.fret, string: c.string, key: [c.fret, nStrings - c.string]}; }
function tabCandChord(v, nStrings) {
  const fr = v.pos.filter(c => c && c.fret > 0).map(c => c.fret);
  const top = v.pos.reduce((a, c) => (!a || (c && c.string < a.string) ? c : a), null);
  return {pos: v.pos, fret: fr.length ? Math.min(...fr) : 0, low: fr.length ? Math.min(...fr) : 0, high: fr.length ? Math.max(...fr) : 0,
          string: top ? top.string : 1, span: v.span, key: [v.sum, v.span]};
}
function tabNodeCost(c) {
  if (c.pos.length === 1) return c.fret + (c.fret === 0 ? 2 : 0);
  return c.low + (c.high === 0 ? 2 : 0) + 10 * Math.max(0, (c.span || 0) - 3);
}
function tabStretch(h, c) { // 10 per fret beyond a reach of 3 from the hand to the farthest fretted note of this step
  if (h <= 0 || c.high === 0) return 0;
  return 10 * Math.max(0, Math.max(Math.abs(h - c.low), Math.abs(h - c.high)) - 3);
}

// Positions for one staff: `measures` is the model's (score.js
// buildScoreModelFor), events in time order, melodic only. opts = {tuning
// (open MIDI, high first), frets, capo}. Returns a Map event →
// [{string, fret, folded}|null] aligned with e.pitches; with a capo the frets
// count from the capo (as tab is read) and the neck above it is frets - capo.
// A tied continuation (e.tieFrom) keeps the position of the note it continues.
export function tabAssign(measures, opts = {}) {
  const capo = tabCapoOf(opts.capo || 0);
  const tuning = (opts.tuning || TAB_TUNING).map(p => p + capo);
  const frets = (opts.frets === undefined ? TAB_FRETS : opts.frets) - capo;
  const nS = tuning.length;
  const out = new Map();
  const steps = []; // {e, folds, cands, fixed}
  for (const bar of measures) for (const e of bar) {
    if (e.rest || e.tieFrom) continue;
    const folds = e.pitches.map(p => tabFold(p, tuning, frets));
    const candLists = folds.map(f => tabCandidates(f.p, tuning, frets).sort((a, b) => a.fret - b.fret || b.string - a.string));
    let cands;
    if (e.pitches.length === 1) cands = candLists[0].map(c => tabCandOne(c, nS));
    else {
      const vs = candLists.every(l => l.length) ? tabChordVoicings(candLists) : [];
      cands = vs.map(v => tabCandChord(v, nS));
    }
    if (!cands.length && e.pitches.length > 1) { // more notes than strings (or one off the neck): place what fits, in pitch order — the rest unplaced
      const taken = new Set();
      const pos = candLists.map(l => { const c = l.find(x => !taken.has(x.string)) || null; if (c) taken.add(c.string); return c; });
      out.set(e, pos.map((c, i) => c ? {string: c.string, fret: c.fret, folded: folds[i].shift !== 0} : null));
      continue;
    }
    if (!cands.length) { out.set(e, e.pitches.map(() => null)); continue; }
    steps.push({e, folds, cands});
  }
  if (steps.length) {
    const key = (j, h) => j * 64 + (h + 1);
    const layers = [];
    const first = new Map();
    steps[0].cands.forEach((c, j) => first.set(key(j, c.high > 0 ? c.low : -1), {cost: tabNodeCost(c), back: -1}));
    layers.push(first);
    for (let k = 1; k < steps.length; k++) {
      const prev = layers[k - 1], prevKeys = [...prev.keys()].sort((a, b) => a - b);
      const layer = new Map();
      steps[k].cands.forEach((b, j) => {
        for (const pk of prevKeys) {
          const pj = Math.floor(pk / 64), h = pk % 64 - 1;
          const a = steps[k - 1].cands[pj];
          const t = prev.get(pk).cost + 2 * Math.abs(a.string - b.string) + tabNodeCost(b) + tabStretch(h, b);
          const nk = key(j, b.high > 0 ? b.low : h);
          const have = layer.get(nk);
          if (have && have.cost <= t) continue;
          layer.set(nk, {cost: t, back: pk});
        }
      });
      layers.push(layer);
    }
    const last = layers[layers.length - 1];
    let state = -1, best = Infinity;
    for (const k of [...last.keys()].sort((a, b) => a - b)) if (last.get(k).cost < best) { best = last.get(k).cost; state = k; }
    for (let k = steps.length - 1; k >= 0; k--) {
      const s = steps[k], c = s.cands[Math.floor(state / 64)];
      s.chosen = c;
      state = layers[k].get(state).back;
    }
    for (const s of steps) s.e && out.set(s.e, s.chosen.pos.map((c, i) => c ? {string: c.string, fret: c.fret, folded: s.folds[i].shift !== 0} : null));
  }
  // tied continuations: the position of the note they continue (in time order, so a chain resolves)
  for (const bar of measures) for (const e of bar) if (!e.rest && e.tieFrom && out.has(e.tieFrom)) out.set(e, out.get(e.tieFrom));
  return out;
}

// Bars per system: meter-aware so a line never passes ~64 columns of 16ths
// (a 7/4 bar is 28 columns wide — two to a line; 4/4 → four; 3/4 → five).
export function tabBarsPerSystem(sixteenthsPerBar) { return Math.max(1, Math.floor(64 / Math.max(1, sixteenthsPerBar))); }

// The text. One column per 16th of the grid; a cell wider than one character
// (a two-digit fret, a `*` fold mark) or a note followed by a note on the
// next 16th widens that column on EVERY string, so the six rows stay aligned. `|` at bar lines; bar numbers above each system;
// the header is the track name (and the song's), the meter only when declared,
// the tempo from the file's own map, the tuning and capo; a legend line only
// when something folded. `annotations` ([{v, kind: "section"|"chord", text}],
// v in the model's ticks — his own, only when the export's switch is on) print
// on a line above each system's bar numbers at their 16th's column: a section
// as [label], a chord as its name.
export function asciiTab({title, track, measures, bt, ppq, positions, tempoBpm, declaredTs, tuning, names, tuningLabel, capo, frets, pickup, first, annotations} = {}) {
  const tun = tuning || TAB_TUNING;
  const nm0 = names || (tuning ? tun.map((p, i) => { const n = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][((p % 12) + 12) % 12]; return i === 0 ? n.toLowerCase() : n; }) : TAB_STRING_NAMES);
  const nw = Math.max(...nm0.map(n => n.length)), nm = nm0.map(n => n.padEnd(nw, " ")); // names of unequal width (Eb, B) pad so the rows stay aligned
  const cp = tabCapoOf(capo || 0), fr = frets === undefined ? TAB_FRETS : frets;
  const grid = ppq / 4;
  const perBar = Math.max(1, Math.round(bt / grid));
  const T = pickup > 0 ? pickup : 0; // the pickup (#1192): measure 0 is [0, T) — narrower (its own 16th count) and numbered 0
  const mStart = mi => T > 0 ? (mi === 0 ? 0 : T + (mi - 1) * bt) : mi * bt;
  const mCols = mi => T > 0 && mi === 0 ? Math.max(1, Math.round(T / grid)) : perBar;
  const pos = positions || tabAssign(measures, {tuning: tun, frets: fr, capo: cp});
  let folded = 0, dropped = 0;
  const bars = measures.map((bar, mi) => {
    const cols = mCols(mi);
    // a bar with triplets gets their places too, between the 16ths, or two of them would land in one column
    const at = [...new Set([...Array(cols).keys()].concat(bar.filter(e => e.tup && !e.rest && !e.tieFrom).map(e => Math.round((e.start - mStart(mi)) / grid * 12) / 12)))].sort((a, b) => a - b);
    const cells = at.map(() => tun.map(() => ""));
    for (const e of bar) {
      if (e.rest || e.tieFrom) continue; // a tied continuation is not re-struck
      const place = (e.start - mStart(mi)) / grid, k = at.indexOf(e.tup ? Math.round(place * 12) / 12 : Math.round(place));
      if (k < 0) continue;
      const ps = pos.get(e) || [];
      e.pitches.forEach((p, i) => {
        const c = ps[i];
        if (!c) { dropped++; return; }
        if (c.folded) folded++;
        cells[k][c.string - 1] = String(c.fret) + (c.folded ? "*" : "");
      });
    }
    // a note on the very next 16th gets a dash between them ("8-8", never "88" — a reader would see fret 88); the extra column
    // pushes every row together, like a two-digit fret does
    const struck = cells.map(col => col.some(s => s));
    const widths = cells.map((col, k) => Math.max(1, ...col.map(s => s.length)) + (struck[k] && struck[k + 1] ? 1 : 0));
    const colX = [];
    widths.reduce((x, w) => { colX.push(x); return x + w; }, 0);
    const rows = tun.map((_, si) => cells.map((col, k) => col[si].padEnd(widths[k], "-")).join(""));
    rows.colX = colX.filter((_, k) => Number.isInteger(at[k])); // by 16th, for the names printed above
    return rows;
  });
  const annos = (annotations || []).filter(a => a && a.text).slice().sort((a, b) => a.v - b.v);
  const annoAt = []; // per bar: [{x (column offset in the bar), text}]
  for (const a of annos) {
    const mi = measures.findIndex((_, i) => a.v >= mStart(i) && a.v < mStart(i) + (T > 0 && i === 0 ? T : bt));
    if (mi < 0) continue;
    const k = Math.min(mCols(mi) - 1, Math.max(0, Math.round((a.v - mStart(mi)) / grid)));
    (annoAt[mi] = annoAt[mi] || []).push({x: bars[mi].colX[k], text: a.kind === "section" ? "[" + a.text + "]" : a.text});
  }
  const perSystem = tabBarsPerSystem(perBar);
  const lines = [];
  lines.push((title ? title + " — " : "") + (track || "track"));
  const meta = [];
  if (declaredTs) meta.push(declaredTs[0] + "/" + declaredTs[1]);
  if (tempoBpm) meta.push("♩ = " + tempoBpm);
  const tl = (tuningLabel || (tuning ? "custom" : "standard")).replace(/ \(.*\)$/, "").replace(/^Standard$/, "standard");
  meta.push(tl + " tuning (" + nm0.slice().reverse().join(" ") + "), " + fr + " frets" + (cp ? ", capo " + cp + " (frets counted from the capo)" : ""));
  lines.push(meta.join(" · "));
  for (let b0 = 0; b0 < bars.length; b0 += perSystem) {
    const sys = bars.slice(b0, b0 + perSystem);
    lines.push("");
    // bar numbers: each at its bar's first column (rows are "e|" + bar + "|" + bar …)
    const lead = nw + 1, barX = j => lead + sys.slice(0, j).reduce((a, r) => a + r[0].length + 1, 0);
    let annLine = "";
    sys.forEach((rows, j) => {
      for (const a of annoAt[b0 + j] || []) annLine = annLine.padEnd(Math.max(lead + 0, barX(j) + a.x, annLine.length ? annLine.length + 1 : 0), " ") + a.text;
    });
    if (annLine) lines.push(annLine);
    let numLine = " ".repeat(lead);
    sys.forEach((rows, j) => {
      const label = String(b0 + j + (T > 0 ? first || 0 : 1)); // with a pickup the first measure is 0 (or −1, … as the ruler counts)
      numLine = numLine.padEnd(barX(j), " ") + label;
    });
    lines.push(numLine);
    tun.forEach((_, si) => lines.push(nm[si] + "|" + sys.map(rows => rows[si]).join("|") + "|"));
  }
  if (folded || dropped) {
    lines.push("");
    if (folded) lines.push("* " + folded + (folded === 1 ? " note" : " notes") + " moved by an octave to fit the neck");
    if (dropped) lines.push("(" + dropped + (dropped === 1 ? " note" : " notes") + " of a chord had no free string and " + (dropped === 1 ? "is" : "are") + " left out)");
  }
  return lines.join("\n") + "\n";
}
