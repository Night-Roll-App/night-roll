// The music's own beat in a capture (Josh #1797, #1823): a game capture's ticks are
// time, so its quarter is whatever the chip's tempo made it (FF2's Waltz beats every
// ~360 of its 480 ticks) and the file's bars drift off the music. A JS port of
// night-roll-ear KeyMeterCore v3's MeterFinder (6cd60b1, 0379d92) — only the path that
// hands out KMResult.beat: the steady step from the gaps between onsets, the notes moved
// onto a grid at that step, the meter read there (BarFinder's compound rule, else the
// weight-line wider read: the tuned meterChange and meterKit weights are 0), bar 1 by
// the phase rule, and one straight line from the moved ticks back to the file's.
// Pure: notes in, {quarter, barOne, meter} or null out. The meter is for Normal mode's
// bar length only — Learning mode never shows or uses it (model/grid.js ownBeatGrid).
// Keep in step with the Swift: a change there is a change here.

const OB_MIN_NOTES = 24, OB_SIMPLE_RATIO = 3.0, OB_COMPOUND_RATIO = 1.5;
const OB_GRID_SLACK = 0.16, OB_GRID_SHARE = 0.9;
const OB_TUNING = {meterAuto: 0.5, meterTemp: 0.05, barCost: 0.008, meterCuts: {sure: 0.90, likely: 0.60}};
// Swift's .rounded(): half away from zero
const obRound = x => Math.sign(x) * Math.round(Math.abs(x));
const obMod = (a, m) => ((a % m) + m) % m;
// loops, not Math.max(...a): a big capture's note list overflows the call stack
const obMin = a => { let v = Infinity; for (const x of a) if (x < v) v = x; return v; };
const obMax = a => { let v = -Infinity; for (const x of a) if (x > v) v = x; return v; };

// notes: [{tick, dur, midi, voice, isKit}] — each pitched note's length capped at a
// whole note, the lowest voice (by median pitch) counted twice
function obWeights(notes, ppq) {
  const byVoice = new Map();
  for (const n of notes) if (!n.isKit) { if (!byVoice.has(n.voice)) byVoice.set(n.voice, []); byVoice.get(n.voice).push(n.midi); }
  const voices = [...byVoice.keys()].sort((a, b) => a - b);
  const median = v => { const p = byVoice.get(v).slice().sort((a, b) => a - b); return p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2; };
  let bass = null;
  if (voices.length > 1) { bass = voices[0]; for (const v of voices) if (median(v) < median(bass)) bass = v; }
  return notes.filter(n => !n.isKit).map(n => ({tick: n.tick, w: Math.min(n.dur, 4 * ppq) * (n.voice === bass ? 2 : 1)}));
}

// BarFinder's phase rule; `assume` = a compound meter the wider read already found
function obPhase(notes, ppq, meter, meterPicked, assume) {
  const pitched = notes.filter(n => !n.isKit);
  const e = Math.trunc(ppq / 2);
  if (!(e > 0) || ppq % 2 !== 0 || pitched.length < OB_MIN_NOTES || pitched.some(n => n.tick < 0)) return null;
  const w = obWeights(pitched, ppq);
  const at = (p, period) => { let s = 0; for (const x of w) if (obMod(x.tick - p, period) === 0) s += x.w; return s; };
  let found = assume || null;
  if (!found && !meterPicked && meter.length >= 2 && meter[0] === 4 && meter[1] === 4) {
    const total = w.reduce((s, x) => s + x.w, 0);
    const r = [0, 0, 0, 0, 0, 0]; let grid = 0;
    for (const x of w) if (x.tick % e === 0) { r[Math.trunc(x.tick / e) % 6] += x.w; grid += x.w; }
    const third = Math.max(...[0, 1, 2].map(q => [0, 1, 2, 3, 4, 5].filter(j => j % 3 === q).reduce((s, j) => s + r[j], 0)));
    const second = Math.max(...[0, 1].map(q => [0, 1, 2, 3, 4, 5].filter(j => j % 2 === q).reduce((s, j) => s + r[j], 0)));
    const c = third / Math.max(1, grid), s = second / Math.max(1, grid);
    if (grid >= 0.7 * total && c >= 0.85 && c - s >= 0.2) found = [6, 8];
  }
  const m = found || meter;
  const unit = m.length > 1 && m[1] > 0 ? m[1] : 4;
  const beat = Math.trunc(ppq * 4 / unit);
  const beats = m[0] || 4;
  let bar = beat * Math.max(1, beats);
  const compound = unit === 8 && beats >= 6 && beats % 3 === 0;
  const pulse = compound ? beat * 3 : beat;
  if (!(bar > 0) || !(pulse > 0) || bar % pulse !== 0) return null;
  let b = 0;
  if (found) {
    let best = null;
    for (let o = 0; o < pulse; o += e) { const v = at(o, pulse); if (!best || v > best[1]) best = [o, v]; }
    if (best && best[0] !== 0 && best[1] >= 1.5 * at(0, pulse)) b = best[0];
  }
  const scores = [];
  for (let o = b; o < bar; o += pulse) scores.push([o, at(o, bar)]);
  scores.sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  if (!scores.length) return null;
  let p = scores[0][0];
  const rival = Math.max(scores.length > 1 ? scores[1][1] : 0, p === 0 ? 0 : at(0, bar));
  const strength = scores[0][1] / Math.max(1, rival);
  if (found) {
    const a = at(p, 2 * bar), c = at(p + bar, 2 * bar);
    if (a >= 1.5 * c) found = [12, 8]; else if (c >= 1.5 * a) { found = [12, 8]; p += bar; }
    if (found[0] === 12 && found[1] === 8) bar *= 2;
  }
  const need = found || compound ? OB_COMPOUND_RATIO : OB_SIMPLE_RATIO;
  const first = w.length ? obMin(w.map(x => x.tick)) : 0;
  const ok = p !== 0 && (b === 0 || !!found) && strength >= need && (first % e === 0 || !!found);
  return {found, phase: p, bar, strength, need, accepted: ok, first};
}

function obDownbeat(phase, bar, first) { return Math.max(0, phase + Math.ceil((first - phase) / bar) * bar); }

// meter, shape over one bar of eighths, reported family, rare (never the answer)
const OB_CANDIDATES = [
  [[4, 4], [4, 1, 2, 1, 3, 1, 2, 1], 0, false], [[2, 4], [3, 1, 2, 1], 0, false],
  [[3, 4], [3, 1, 2, 1, 2, 1], 2, false], [[6, 8], [3, 1, 1, 2, 1, 1], 3, false],
  [[12, 8], [4, 1, 1, 2, 1, 1, 3, 1, 1, 2, 1, 1], 3, false], [[9, 8], [3, 1, 1, 2, 1, 1, 2, 1, 1], 5, false],
  [[5, 4], [4, 1, 2, 1, 2, 1, 3, 1, 2, 1], 6, true], [[7, 8], [3, 1, 2, 1, 2, 1, 1], 7, true],
].map(([meter, shape, family, rare]) => ({meter, shape, family, rare}));

// the weight line on the eighth grid, scaled to sum 1 (the tuned change and kit lines weigh 0)
function obEvidence(notes, ppq) {
  const e = Math.trunc(ppq / 2);
  const last = notes.length ? obMax(notes.map(n => n.tick)) : 0;
  const n = Math.min(500000, Math.trunc(Math.max(0, last) / e) + 1);
  const weight = new Array(n).fill(0);
  for (const x of obWeights(notes, ppq)) if (x.tick >= 0 && x.tick % e === 0 && x.tick / e < n) weight[x.tick / e] += x.w;
  const s = weight.reduce((a, v) => a + v, 0);
  return s > 0 ? weight.map(v => v / s) : weight;
}

function obScores(ev) {
  const total = ev.reduce((a, v) => a + v, 0);
  if (!(total > 0) || ev.length < 24) return OB_CANDIDATES.map(() => ({score: 0, phase: 0}));
  const fold = new Array(72).fill(0);
  ev.forEach((v, i) => { fold[i % 72] += v; });
  const mean = total / 72;
  const sd = Math.sqrt(fold.reduce((a, v) => a + (v - mean) * (v - mean), 0) / 72);
  if (!(sd > 0)) return OB_CANDIDATES.map(() => ({score: 0, phase: 0}));
  const mu = total / ev.length;
  const spread = ev.reduce((a, v) => a + (v - mu) * (v - mu), 0);
  const alike = lag => {
    if (!(spread > 0) || lag >= ev.length) return 0;
    let v = 0;
    for (let i = 0; i < ev.length - lag; i++) v += (ev[i] - mu) * (ev[i + lag] - mu);
    return v / spread;
  };
  return OB_CANDIDATES.map(c => {
    const b = c.shape.length;
    const auto = (alike(c.meter[1] === 8 && c.meter[0] % 3 === 0 ? 3 : 2) + alike(b)) / 2;
    const h = new Array(b).fill(0);
    ev.forEach((v, i) => { h[i % b] += v; });
    const m = c.shape.reduce((a, v) => a + v, 0) / b;
    const s = Math.sqrt(c.shape.reduce((a, v) => a + (v - m) * (v - m), 0) / b);
    let top = -Infinity, arg = 0;
    for (let p = 0; p < b; p++) {
      let v = 0;
      for (let j = 0; j < b; j++) v += h[(j + p) % b] * (c.shape[j] - m) / s;
      if (v > top) { top = v; arg = p; }
    }
    return {score: top / 72 / sd + OB_TUNING.meterAuto * auto - OB_TUNING.barCost * b, phase: arg};
  });
}

function obRanking(sc) {
  const top = obMax(sc.map(x => x.score));
  const ex = sc.map(x => Math.exp((x.score - top) / OB_TUNING.meterTemp));
  const sum = ex.reduce((a, v) => a + v, 0);
  const by = new Map();
  OB_CANDIDATES.forEach((c, i) => by.set(c.family, (by.get(c.family) || 0) + ex[i] / sum));
  const out = [], seen = new Set();
  for (const c of OB_CANDIDATES) if (!seen.has(c.family)) { seen.add(c.family); out.push([c.meter, by.get(c.family) || 0]); }
  return out.sort((x, y) => y[1] - x[1] || x[0][0] - y[0][0]);
}

// the largest step nearly every gap between onsets is a whole number of, refined; the
// quarter read from it (null = the notes keep no one step)
function obOwnGrid(pitched, ppq) {
  const at = new Map();
  for (const x of obWeights(pitched, ppq)) at.set(x.tick, (at.get(x.tick) || 0) + x.w);
  const ticks = [...at.keys()].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < ticks.length; i++) gaps.push({d: ticks[i] - ticks[i - 1], w: at.get(ticks[i])});
  if (!(ppq > 0) || gaps.length < OB_MIN_NOTES / 2) return null;
  const total = gaps.reduce((a, g) => a + g.w, 0);
  if (!(total > 0)) return null;
  const fit = u => { let v = 0; for (const g of gaps) { const r = g.d / u, k = obRound(r); if (k >= 1 && Math.abs(r - k) <= OB_GRID_SLACK) v += g.w; } return v / total; };
  let u = ppq * 1.5, found = 0;
  while (u >= ppq / 8) { if (fit(u) >= OB_GRID_SHARE) { found = u; break; } u /= 1.003; }
  if (!(found > 0)) return null;
  let step = found;
  for (let it = 0; it < 4; it++) {
    let num = 0, den = 0;
    for (const g of gaps) { const r = g.d / step, k = obRound(r); if (k >= 1 && Math.abs(r - k) <= OB_GRID_SLACK) { num += g.w * k * g.d; den += g.w * k * k; } }
    if (!(den > 0)) return null;
    step = num / den;
  }
  if (fit(step) < OB_GRID_SHARE) return null;
  const q = ppq;
  const fits = [1, 2, 3, 4, 6, 8, 12].some(k => Math.abs(q / k / step - 1) <= 0.01 || Math.abs(q * k / step - 1) <= 0.01);
  let nearest = step;
  for (const l of [step, 2 * step, 4 * step]) if (Math.abs(Math.log(l / q)) < Math.abs(Math.log(nearest / q))) nearest = l;
  return {unit: step, quarter: fits ? q : nearest};
}

// the notes moved onto the file's grid at the music's own quarter (same order as `notes`)
function obRegridded(notes, ppq, g) {
  const scale = ppq / g.quarter, ratio = g.quarter / g.unit;
  const sub = ratio >= 1 ? ppq / obRound(ratio) : ppq * obRound(1 / ratio);
  const ticks = [...new Set(notes.filter(n => !n.isKit).map(n => n.tick))].sort((a, b) => a - b);
  const place = new Map();
  let steps = 0;
  ticks.forEach((t, i) => {
    steps = i === 0 ? obRound(Math.max(0, t) / g.unit) : steps + obRound((t - ticks[i - 1]) / g.unit);
    place.set(t, obRound(steps * sub));
  });
  const at = t => {
    if (place.has(t)) return place.get(t);
    let lo = 0, hi = ticks.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ticks[mid] <= t) lo = mid + 1; else hi = mid; }
    const base = lo > 0 ? ticks[lo - 1] : 0, from = lo > 0 ? place.get(base) || 0 : 0;
    return Math.max(0, from + obRound(obRound((t - base) / g.unit) * sub));
  };
  return notes.map(n => ({...n, tick: at(n.tick), dur: Math.max(1, obRound(n.dur * scale))}));
}

// the meter as read on notes already on their grid (MeterFinder.read with own: false);
// null = unsure
function obGriddedMeter(notes, ppq) {
  const pitched = notes.filter(n => !n.isKit && n.tick >= 0);
  const e = Math.trunc(ppq / 2);
  if (!(e > 0) || ppq % 2 !== 0 || pitched.length < OB_MIN_NOTES) return null;
  const floor = obPhase(notes, ppq, [4, 4], false, null);
  if (floor && floor.found && floor.found.length >= 2) return floor.found;
  const w = obWeights(pitched, ppq), total = w.reduce((a, x) => a + x.w, 0);
  const on = g => g > 0 ? w.reduce((a, x) => x.tick % g === 0 ? a + x.w : a, 0) / Math.max(1, total) : 0;
  const grids = [e, ppq % 3 === 0 ? ppq / 3 : 0, ppq % 4 === 0 ? ppq / 4 : 0, ppq % 6 === 0 ? ppq / 6 : 0];
  if (!grids.some(g => on(g) >= 0.9)) return null;
  const ev = obEvidence(notes, ppq);
  const ranked = obRanking(obScores(ev));
  const top = ranked[0][0], share = ranked[0][1];
  if (share < OB_TUNING.meterCuts.likely) return null;
  if (OB_CANDIDATES.find(c => c.meter[0] === top[0] && c.meter[1] === top[1]).rare) return null;
  const span = 8 * (top[1] === 8 ? top[0] : 2 * top[0]);
  if (ev.length >= 3 * span) {
    let windows = 0, other = 0;
    for (let s = 0; s + span <= ev.length; s += span) {
      const r = obRanking(obScores(ev.slice(s, s + span)));
      windows++;
      if ((r[0][0][0] !== top[0] || r[0][0][1] !== top[1]) && r[0][1] >= 0.8) other++;
    }
    if (4 * other > windows) return null;
  }
  let meter = top;
  if (share >= OB_TUNING.meterCuts.sure && !(top[0] === 4 && top[1] === 4)) {
    const r = obPhase(notes, ppq, top, true, top[0] === 6 && top[1] === 8 ? [6, 8] : null);
    if (r && r.found && r.found.length >= 2) meter = r.found;
  }
  return meter;
}

// {quarter, barOne, meter}: the music's quarter and bar 1's downbeat in fractional file
// ticks, and the count read on that beat — or null when the file's own grid holds (or no
// one beat holds the whole song: a pause or a tempo change)
export function findOwnBeat(notes, ppq) {
  const pitched = notes.filter(n => !n.isKit && n.tick >= 0);
  const e = Math.trunc(ppq / 2);
  if (!(e > 0) || ppq % 2 !== 0 || pitched.length < OB_MIN_NOTES) return null;
  const floor = obPhase(notes, ppq, [4, 4], false, null);
  if (floor && floor.found) return null; // the file's grid already says compound
  const w = obWeights(pitched, ppq), total = w.reduce((a, x) => a + x.w, 0);
  const on = g => g > 0 ? w.reduce((a, x) => x.tick % g === 0 ? a + x.w : a, 0) / Math.max(1, total) : 0;
  const grids = [e, ppq % 3 === 0 ? ppq / 3 : 0, ppq % 4 === 0 ? ppq / 4 : 0, ppq % 6 === 0 ? ppq / 6 : 0];
  if (grids.some(g => on(g) >= 0.9)) return null; // on the file's grid: its bars are the music's
  const g = obOwnGrid(pitched, ppq);
  if (!g) return null;
  const moved = obRegridded(notes, ppq, g);
  const m = obGriddedMeter(moved, ppq);
  if (!m) return null;
  const compound = m[1] === 8 && m[0] % 3 === 0 && m[0] >= 6;
  const ph = obPhase(moved, ppq, m, true, compound ? [6, 8] : null);
  if (!ph) return null;
  const xs = [], ys = [];
  notes.forEach((a, i) => { if (!a.isKit && a.tick >= 0) { xs.push(moved[i].tick); ys.push(a.tick); } });
  if (xs.length < OB_MIN_NOTES) return null;
  const n = xs.length, mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) * (xs[i] - mx); }
  if (!(sxx > 0)) return null;
  const slope = sxy / sxx, cut = my - slope * mx;
  if (!(slope > 0)) return null;
  let near = 0;
  for (let i = 0; i < n; i++) if (Math.abs(cut + slope * xs[i] - ys[i]) <= 0.2 * slope * ppq) near++;
  if (near < OB_GRID_SHARE * n) return null;
  const first = obMin(moved.filter(x => !x.isKit && x.tick >= 0).map(x => x.tick));
  const down = obDownbeat(ph.phase, ph.bar, first);
  return {quarter: slope * ppq, barOne: cut + slope * down, meter: m};
}
