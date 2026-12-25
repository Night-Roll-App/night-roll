// Where a written part plays in threes (to-do #2939). The score's grid is the
// 16th: a triplet eighth (a third of a quarter) used to land on the nearest
// one, 0 - 1/3 - 2/3 became 0 - 1/4 - 3/4, so three even notes printed as two
// 16ths, a rest and a 16th. Pure, over onsets in notation ticks; the iPad's
// ScoreTuplets.swift is the same rules in the same order.
//
// A window is one written triplet: {start, span}, span = a half, a quarter or
// an eighth (quarter-, eighth-, 16th-triplets). Positions inside count in
// sixths of the span.
//
// What does NOT make a triplet, because the page must not turn swing into one:
// a long-short pair (onsets at 0 and 2/3 only) is swing unless the song has at
// least as many real triplets as such pairs; the same for 16ths. Meters
// counted in eighths have their threes already and stay on the 16th grid.
const TUPLET_NEAR = 0.04, TUPLET_EXACT = 0.01; // quarters: the most an onset may stand off its third (19 ticks of 480)

// parts: [[onset, …], …], one list per melodic track; T = where bar 1 starts,
// bt = a bar, all in notation ticks. → one ascending window list per part.
// like: other parts of the song: a long-short pair is a triplet here too where they write theirs so (a kit goes with the tune over it).
export function findTuplets(parts, {ppq, T, bt, ts, like = []}) {
  if (ts[1] > 4) return parts.map(() => []);
  const mine = scanTuplets(parts, {ppq, T, bt}), a = tupletSwings(mine.count), b = tupletSwings(scanTuplets(like, {ppq, T, bt}).count);
  return mine.found.map(ws => ws.filter(w => !a[w.kind] || !b[w.kind]).map(({start, span}) => ({start, span})));
}
function tupletSwings(count) {
  return {
    clear8: false, pair8: count.pair8 > count.clear8 || !count.clear8, part8: count.pair16 > count.clear8 || !count.clear8,
    clear16: false, pair16: count.pair16 > count.clear16 || !count.clear16, part16: !count.clear16,
  };
}
function scanTuplets(parts, {ppq, T, bt}) {
  const perBar = Math.round(bt / ppq);
  const count = {clear8: 0, pair8: 0, clear16: 0, pair16: 0};
  const found = parts.map(onsets => {
    const beats = new Map(); // beat number from bar 1 → [{p: sixth 0–5, off: distance from it}]
    for (const v of onsets) {
      const x = (v - T) / ppq, b = Math.floor(x + 1 / 12), f = x - b, p = Math.max(0, Math.round(f * 6));
      if (!beats.has(b)) beats.set(b, []);
      beats.get(b).push({p, off: p % 3 ? Math.abs(f - p / 6) : 0});
    }
    const has = (b, p) => (beats.get(b) || []).some(o => o.p === p);
    const only = (b, ps) => (beats.get(b) || []).every(o => ps.includes(o.p) && o.off <= TUPLET_NEAR);
    const out = [], done = new Set();
    const add = (kind, start, span) => { out.push({kind, start, span}); if (kind in count) count[kind]++; };
    for (const b of [...beats.keys()].sort((x, y) => x - y)) {
      if (done.has(b) || T + b * ppq < -1e-6) continue;
      const inBar = ((b % perBar) + perBar) % perBar, at = T + b * ppq;
      if (inBar % 2 === 0 && inBar + 1 < perBar && has(b, 4) && has(b + 1, 2) && only(b, [0, 4]) && only(b + 1, [2])) { // three over two beats
        add("clear8", at, 2 * ppq); done.add(b + 1); continue;
      }
      if (only(b, [0, 1, 2, 4, 5]) && has(b, 2) && has(b, 4)) { add("clear8", at, ppq); continue; }
      if (only(b, [0, 2]) && has(b, 2)) { add(beats.get(b).every(o => o.off <= TUPLET_EXACT) ? "clear8" : "part8", at, ppq); continue; }
      if (only(b, [0, 4]) && has(b, 4)) { add("pair8", at, ppq); continue; }
      for (const h of [0, 3]) { // the two eighths, each by itself
        const mine = beats.get(b).filter(o => o.p >= h && o.p < h + 3), r = k => mine.some(o => o.p === h + k);
        if (mine.some(o => o.off > TUPLET_NEAR)) continue;
        if (r(1) && r(2)) add("clear16", at + h * ppq / 6, ppq / 2);
        else if (r(1)) add("part16", at + h * ppq / 6, ppq / 2);
        else if (r(2)) add("pair16", at + h * ppq / 6, ppq / 2);
      }
    }
    return out;
  });
  return {found, count};
}

// The window an onset belongs to (a hair before its line still counts), and the tick it is written at; null = the 16th grid.
export function tupletOnset(windows, v, ppq) {
  const w = windows.find(k => v >= k.start - ppq / 12 && v < k.start + k.span - ppq / 12);
  if (!w) return null;
  const j = w.span === ppq ? Math.round((v - w.start) / w.span * 6) : 2 * Math.round((v - w.start) / w.span * 3);
  return {w, tick: w.start + Math.max(0, j) * w.span / 6};
}

// Where a note written at `s` ends. straight = the end on the 16th grid; end = as played.
export function tupletEnd(windows, s, straight, end, ppq) {
  const inside = v => windows.find(k => v > k.start + 1e-6 && v < k.start + k.span - 1e-6);
  const mine = windows.find(k => s >= k.start - 1e-6 && s < k.start + k.span - 1e-6);
  let e = straight;
  const w = inside(end) || inside(straight);
  if (w) {
    const fine = w === mine && Math.round((s - w.start) / w.span * 6) % 2 === 1 ? 1 : 2;
    e = w.start + Math.min(6, Math.max(0, Math.round((end - w.start) / w.span * 6 / fine) * fine)) * w.span / 6;
  }
  if (e > s + 1e-6) return e;
  return mine ? s + (Math.round((s - mine.start) / mine.span * 6) % 2 === 1 ? 1 : 2) * mine.span / 6 : s + ppq / 4;
}

// Written pieces from `from` to `to` (inside one measure): {start, ticks, dur, dots, tup}. Straight stretches are
// cut by `straightPieces` as ever; inside a window a sixth of the span is the unit.
export function tupletPieces(windows, from, to, ppq, straightPieces) {
  const out = [];
  let f = from;
  while (f < to - 1) {
    const w = windows.find(k => f >= k.start - 1e-6 && f < k.start + k.span - 1);
    if (!w) {
      const next = windows.find(k => k.start > f), stop = next ? Math.min(to, next.start) : to;
      for (const p of straightPieces(stop - f, ppq)) {
        out.push({start: f, ticks: p.ticks, dur: p.dur, dots: p.dots, tup: null});
        f += p.ticks;
        if (f >= stop - 1) break;
      }
      f = Math.max(f, stop);
      continue;
    }
    const at = j => w.start + j * w.span / 6;
    let j = Math.round((f - w.start) / w.span * 6);
    const stop = Math.min(6, Math.round((to - w.start) / w.span * 6));
    while (j < stop) {
      const n = j % 2 ? 1 : stop - j >= 4 ? 4 : stop - j >= 2 ? 2 : 1;
      out.push({start: at(j), ticks: at(j + n) - at(j), dur: {1: "16", 2: "8", 4: "q", 8: "h"}[n * w.span / ppq], dots: 0, tup: w});
      j += n;
    }
    f = Math.max(f + 1, at(stop));
  }
  return out;
}
