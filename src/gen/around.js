import { drumRng } from "./drummer.js";

// ---- Around my part (Josh #1296, docs/plans/2026-11-30-drum-generation.md §3):
// "take this as my backbone and turn it into a good drum line". His hits on one
// kit piece are the backbone: never deleted, moved or re-timed. Around them go
// a bass drum, cymbals at arrivals and grace-note ornaments on their own key
// (40, so he sees them in their own lane and a re-roll replaces only them), and
// — when "shape" is on — new loudness for HIS hits (times and lengths kept).
// PURE: aroundPattern(o) → {hits, vel, combo, names, ornKey}. No S, no globals:
// the native app ports it against tests/fixtures/around-goldens.json.
//   o = {beats, qt, ppq, bpm, bars, lo, hi, backbone: [{off, p, v, d}],
//        piece: "snare"|"kick"|"hats", add: ["bass_drum", "cymbals", "shape", "ornaments"],
//        n (take number, 0-based), seed, ornKey?, win?: {bars?: [0-based bar], lo, hi}}
// Offsets are ticks from the range's first bar line; lo/hi clamp every new hit.
// Take n walks every layer's list at once (bass n mod 6, cymbals n mod 4, shape
// n mod 5, ornaments 2n mod 5, from seeded starting points), so consecutive takes
// differ in every layer that is on and the first 60 never repeat.
// The internal reading (grid, home figure, his ending windows) only steers
// placement; it is never shown, written to the song or given to the AI.
export const AROUND_LAYERS = ["bass_drum", "cymbals", "shape", "ornaments"];
export const AROUND_BASS = ["feet on every beat", "feet on 1 and 3", "feet on 1", "1 and 3 with a pickup", "1 and the last &", "alternating bars"];
export const AROUND_CYM = ["crash at the top", "top and halfway", "every 4 bars", "top + soft every 2 bars"];
export const AROUND_SHAPE = ["loud beats, soft taps", "taps rise into the beat", "downbeat only", "backbeat", "phrase swell"];
export const AROUND_ORN = ["flam on 1", "flam on 1, drag mid-bar", "flams on every beat", "drags on the backbeats", "flam on 1 + closing roll"];

export function aroundGrid(offs, qt) { // the smallest step every backbone hit fits (beat divisions)
  for (const s of [1, 2, 3, 4, 6, 8, 12, 16, 24]) {
    const step = qt / s, tol = Math.min(5, step / 4);
    if (offs.every(o => { const r = o % qt; return Math.abs(r - Math.round(r / step) * step) <= tol; })) return s;
  }
  return 4;
}
export function aroundBackbeats(beats) { // 1-based, the Drummer's own meter table
  return beats === 4 ? [2, 4] : beats === 3 ? [3] : beats === 6 ? [4] : [beats];
}
export function aroundPattern(o) {
  const beats = o.beats, qt = o.qt, ppq = o.ppq, bars = o.bars, bt = beats * qt;
  const lo = o.lo ?? 0, hi = o.hi ?? bars * bt;
  const bb = o.backbone || [];
  const add = new Set(o.add || ["bass_drum", "cymbals", "shape", "ornaments"]);
  const piece = o.piece || "snare", ornKey = o.ornKey ?? 40;
  const useBass = add.has("bass_drum") && piece !== "kick";
  const useCym = add.has("cymbals"), useShape = add.has("shape") && bb.length > 0;
  const useOrn = add.has("ornaments") && piece === "snare" && bb.length > 0;
  const win = o.win || null;
  const winBars = win && win.bars && win.bars.length ? new Set(win.bars) : null;
  const inWin = off => {
    if (off < lo || off >= hi) return false;
    if (!win) return true;
    const k = Math.floor(off / bt);
    if (winBars && !winBars.has(k)) return false;
    const r = off - k * bt;
    return r >= (win.lo ?? 0) - 1e-6 && r < (win.hi ?? Infinity) - 1e-6;
  };
  // ---- reading the backbone: grid, home bar, the beats where a bar differs (his endings)
  const grid = aroundGrid(bb.map(h => h.off), qt), step = qt / grid;
  const sigOf = k => { // per beat: the sorted grid positions of his hits in bar k
    const per = Array.from({length: beats}, () => []);
    for (const h of bb) {
      const kk = Math.floor(h.off / bt);
      if (kk !== k) continue;
      const u = Math.round((h.off - k * bt) / step), b = Math.min(beats - 1, Math.floor(u / grid));
      if (!per[b].includes(u - b * grid)) per[b].push(u - b * grid);
    }
    return per.map(a => a.sort((x, y) => x - y).join(","));
  };
  const sigs = [];
  for (let k = 0; k < bars; k++) sigs.push(sigOf(k));
  const tally = new Map();
  let home = null, best = 0;
  sigs.forEach(s => { const key = s.join("|"); if (key.replace(/\|/g, "") === "") return; const c = (tally.get(key) || 0) + 1; tally.set(key, c); if (c > best) { best = c; home = s; } });
  const changed = new Set(); // "k:b" — beat b of bar k is his own variation: no ornament lands there
  if (home) sigs.forEach((s, k) => { if (s.join("|").replace(/\|/g, "") === "") return; s.forEach((x, b) => { if (x !== home[b]) changed.add(k + ":" + b); }); });
  const beatOf = off => { const k = Math.floor(off / bt); return {k, b: Math.min(beats - 1, Math.floor((off - k * bt) / qt))}; };
  const isChanged = off => { const {k, b} = beatOf(off); return changed.has(k + ":" + b); };
  // ---- which take: every layer's list walked together from seeded starts
  const r0 = drumRng((o.seed >>> 0) ^ 0x41524F, 7);
  const st = [Math.floor(r0() * 6), Math.floor(r0() * 4), Math.floor(r0() * 5), Math.floor(r0() * 5)];
  const n = Math.max(0, Math.floor(o.n || 0));
  const combo = {
    bass: useBass ? (st[0] + n) % 6 : -1,
    cymbals: useCym ? (st[1] + n) % 4 : -1,
    shape: useShape ? (st[2] + n) % 5 : -1,
    ornaments: useOrn ? (st[3] + 2 * n + Math.floor(n / 60)) % 5 : -1,
  };
  const hits = [];
  const put = (off, p, v, d) => { off = Math.round(off); if (inWin(off)) hits.push({off, p, v: Math.max(1, Math.min(127, Math.round(v))), d: Math.max(1, Math.round(d))}); };
  const strong = beats >= 4 ? [0, Math.ceil(beats / 2)] : [0];
  const leadIn = grid % 2 === 0 ? qt / 2 : grid % 3 === 0 ? qt / 3 : qt; // "the last &": half a beat, or the last third in a triplet grid
  // ---- bass drum (key 36)
  if (combo.bass >= 0) {
    const dK = Math.round(ppq * 0.15);
    for (let k = 0; k < bars; k++) {
      const bs = k * bt, c = combo.bass;
      if (c === 0) for (let b = 0; b < beats; b++) put(bs + b * qt, 36, b === 0 ? 104 : 90, dK);
      else if (c === 1) strong.forEach((b, i) => put(bs + b * qt, 36, i === 0 ? 102 : 92, dK));
      else if (c === 2) put(bs, 36, 104, dK);
      else if (c === 3) { strong.forEach((b, i) => put(bs + b * qt, 36, i === 0 ? 102 : 92, dK)); put(bs + bt - step, 36, 84, dK); }
      else if (c === 4) { put(bs, 36, 104, dK); put(bs + bt - leadIn, 36, 86, dK); }
      else if (k % 2 === 0) strong.forEach((b, i) => put(bs + b * qt, 36, i === 0 ? 100 : 90, dK));
      else put(bs, 36, 100, dK);
    }
  }
  // ---- cymbals (crash 49) at arrivals only
  if (combo.cymbals >= 0) {
    const dC = 2 * qt, c = combo.cymbals, mid = Math.floor(bars / 2);
    for (let k = 0; k < bars; k++) {
      if (k === 0) put(0, 49, 104, dC);
      else if (c === 1 && k === mid) put(k * bt, 49, 96, dC);
      else if (c === 2 && k % 4 === 0) put(k * bt, 49, 94, dC);
      else if (c === 3 && k % 2 === 0) put(k * bt, 49, 84, dC);
    }
  }
  // ---- shape: new loudness for his hits (same hits, same times)
  const vel = [], shaped = bb.map(h => h.v);
  if (combo.shape >= 0) {
    const sorted = bb.map(h => h.v).sort((x, y) => x - y), base = sorted[Math.floor((sorted.length - 1) / 2)];
    const backs = new Set(aroundBackbeats(beats).map(b => b - 1));
    bb.forEach((h, i) => {
      if (!inWin(h.off)) return;
      const k = Math.floor(h.off / bt), r = h.off - k * bt, b = Math.min(beats - 1, Math.floor(r / qt));
      const onBeat = Math.abs(r - Math.round(r / qt) * qt) <= Math.min(5, step / 4), down = onBeat && Math.round(r / qt) === 0;
      const frac = (r - b * qt) / qt;
      let v;
      switch (combo.shape) {
        case 0: v = down ? base + 16 : onBeat ? base + 10 : base - 14; break;
        case 1: v = down ? base + 14 : onBeat ? base + 8 : base - 22 + Math.round(18 * frac); break;
        case 2: v = down ? base + 20 : onBeat ? base - 2 : base - 8; break;
        case 3: v = onBeat && backs.has(Math.round(r / qt)) ? base + 14 : down ? base + 8 : onBeat ? base + 2 : base - 12; break;
        default: { const sw = [-8, -2, 4, 10][k % 4]; v = (down ? base + 12 : onBeat ? base + 6 : base - 10) + sw; }
      }
      v = Math.max(24, Math.min(127, Math.round(v)));
      shaped[i] = v;
      if (v !== h.v) vel.push({i, v});
    });
  }
  // ---- ornaments: graces placed in milliseconds (a flam ~25 ms, drag strokes ~35 ms apart), on ornKey
  if (combo.ornaments >= 0) {
    const tpm = ppq * (o.bpm || 120) / 60000, c = combo.ornaments;
    const gD = Math.max(8, Math.round(20 * tpm));
    const offs = bb.map(h => h.off);
    const prevGap = i => { let g = Infinity; for (const x of offs) if (x < bb[i].off) g = Math.min(g, bb[i].off - x); return g; };
    const grace = (i, ms, frac) => {
      const at = bb[i].off - Math.round(ms * tpm);
      if (at < lo || prevGap(i) <= Math.round(ms * tpm) + 1) return;
      put(at, ornKey, Math.max(20, Math.round(shaped[i] * frac)), gD);
    };
    const flam = i => grace(i, 25, 0.45);
    const drag = i => { if (prevGap(i) <= Math.round(70 * tpm) + 1) return; grace(i, 70, 0.4); grace(i, 35, 0.45); };
    const mid = beats >= 3 ? (beats % 2 === 0 ? beats / 2 : beats - 1) : -1;
    const backs = new Set(aroundBackbeats(beats).map(b => b - 1));
    bb.forEach((h, i) => {
      if (isChanged(h.off)) return; // his endings are the fills
      const r = h.off - Math.floor(h.off / bt) * bt;
      if (Math.abs(r - Math.round(r / qt) * qt) > Math.min(5, step / 4)) return; // only strokes on the beat get graces
      const b = Math.round(r / qt) % beats;
      if (c === 0 || c === 4) { if (b === 0) flam(i); }
      else if (c === 1) { if (b === 0) flam(i); else if (b === mid) drag(i); }
      else if (c === 2) flam(i);
      else if (backs.has(b)) drag(i);
    });
    if (c === 4) { // a short roll through the last beat of each 4-bar phrase and of the range, where that beat is his home figure
      const gap = tpm * 1000 / 13; // ~13 strokes a second
      for (let k = 0; k < bars; k++) {
        if (!(k % 4 === 3 || k === bars - 1)) continue;
        const b0 = k * bt + (beats - 1) * qt;
        if (changed.has(k + ":" + (beats - 1))) continue;
        const near = t => offs.some(x => Math.abs(x - t) < gap * 0.4);
        const count = Math.max(0, Math.floor((qt - gap / 2) / gap));
        for (let j = 1; j <= count; j++) {
          const t = b0 + j * gap;
          if (t >= b0 + qt - gap / 2 || near(t)) continue;
          put(t, ornKey, 50 + Math.round(40 * j / Math.max(1, count)), Math.round(gap * 0.8));
        }
      }
    }
  }
  hits.sort((a, b) => a.off - b.off || a.p - b.p);
  const names = {
    bass_drum: combo.bass >= 0 ? AROUND_BASS[combo.bass] : null,
    cymbals: combo.cymbals >= 0 ? AROUND_CYM[combo.cymbals] : null,
    shape: combo.shape >= 0 ? AROUND_SHAPE[combo.shape] : null,
    ornaments: combo.ornaments >= 0 ? AROUND_ORN[combo.ornaments] : null,
  };
  return {hits, vel, combo, names, ornKey};
}
// One line naming the take's layers: "bass drum: feet on 1 · cymbals: crash at the top · …".
export function aroundSummary(names) {
  const w = {bass_drum: "bass drum", cymbals: "cymbals", shape: "shape", ornaments: "ornaments"};
  return AROUND_LAYERS.filter(k => names[k]).map(k => w[k] + ": " + names[k]).join(" · ");
}
