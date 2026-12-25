// How long a drum hit is written (to-do #3152), on a kit's staff only and only
// on the page: the song's notes keep their own lengths. A hit lasts until the
// next hit of its voice (hands, feet) in the same beat, else to the end of the
// beat, never longer; a beat with no hit is a rest. The beat is the quarter,
// the dotted quarter in 6/8 and its like. Straight hits stand on the 16th grid,
// triplets in their own windows (model/tuplets.js). A hit is one note, never
// two tied. Pure; the iPad's ScoreKit.swift is the same rules in the same
// order, and both apps read tests/fixtures/drums.json.
import { tupletPieces } from "./tuplets.js";

// 1, 2, 3, 4, 6 and 8 sixteenths are one written value.
const VALUE = {1: ["16", 0], 2: ["8", 0], 3: ["8", 1], 4: ["q", 0], 6: ["q", 1], 8: ["h", 0]};

// The kit's triplets that one voice plays in (onsets: its hits). A foot on the beat under a triplet is a plain quarter.
export function kitWindows(windows, onsets) {
  return windows.filter(w => onsets.some(v => v > w.start + 1e-6 && v < w.start + w.span - 1e-6));
}

// One voice of the bar from `ms` to `me`, filled: [{hit, start, ticks, dur, dots, tup}], hit = which of `hits` (its
// onsets, ascending), null = a rest. windows: kitWindows'. short: the pickup bar, whose beats are counted back from its end.
export function kitBar(hits, ms, me, {ppq, ts, windows, short = false}) {
  const grid = ppq / 4;
  const beat = ts[1] === 8 ? (ts[0] % 3 ? ppq : 1.5 * ppq) : ts[1] === 16 && ts[0] % 3 === 0 ? 0.75 * ppq : ppq;
  const pairs = ts[1] <= 4 && ts[0] * 4 / ts[1] % 2 === 0; // two empty beats make a half rest (on beats 1 and 3 of 4)
  const first = short ? me - Math.ceil((me - ms) / beat - 1e-6) * beat : ms;
  const number = t => Math.floor((t - first) / beat + 1e-6), start = b => first + b * beat, units = d => Math.round(d / grid);
  const windowAt = t => windows.find(w => t >= w.start - 1e-6 && t < w.start + w.span - 1);
  const next = t => { const w = windows.find(k => k.start > t); return w ? w.start : Infinity; };
  const out = [];
  const straight = (hit, t, k) => out.push({hit, start: t, ticks: k * grid, dur: VALUE[k][0], dots: VALUE[k][1], tup: null});
  const rests = (from, to) => {
    let f = from;
    while (to - f > grid / 2) {
      const w = windowAt(f);
      if (w) {
        const stop = Math.min(to, w.start + w.span);
        for (const p of tupletPieces([w], f, stop, ppq, null)) out.push({hit: null, ...p});
        f = Math.max(f + 1, stop);
        continue;
      }
      const b = number(f), end = Math.min(me, start(b + 1)), stop = Math.min(to, end, next(f)), at = units(f - start(b)), n = units(stop - f);
      if (n <= 0) { f = Math.max(f + 1, stop); continue; }
      let k = n;
      if (at === 0 && end - stop < 1) { // the whole beat, or two of them
        if (pairs && !short && b % 2 === 0 && start(b + 2) <= Math.min(to, next(f)) + 1) k = 2 * n;
      } else k = [4, 2, 1].find(s => at % s === 0 && s <= n); // inside a beat: each on its own line, no dots
      straight(null, f, k);
      f += k * grid;
    }
  };
  let pos = ms;
  hits.forEach((s, i) => {
    rests(pos, s);
    const to = i + 1 < hits.length ? hits[i + 1] : me, w = windowAt(s);
    if (w) {
      const sixth = t => Math.min(6, Math.round((t - w.start) / w.span * 6)), j = sixth(s), n = sixth(to) - j, k = n >= 4 ? 4 : n >= 2 ? 2 : 1;
      out.push({hit: i, start: s, ticks: k * w.span / 6, dur: {1: "16", 2: "8", 4: "q", 8: "h"}[k * w.span / ppq], dots: 0, tup: w});
      pos = w.start + (j + k) * w.span / 6;
      return;
    }
    const b = number(s), at = units(s - start(b)), n = Math.max(1, units(Math.min(to, me, start(b + 1), next(s)) - s));
    const k = n !== 5 ? n : at % 2 ? 3 : 4; // five sixteenths are no single value: the hit ends on an eighth
    straight(i, s, k);
    pos = s + k * grid;
  });
  rests(pos, me);
  return out;
}
