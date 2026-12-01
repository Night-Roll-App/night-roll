import { drumRng } from "./drummer.js";

// ---- March: a cadence book (Josh #1295, docs/plans/2026-11-30-drum-generation.md §2.3, phase 2).
// Replaces the 2026-10-28 random-cell March: every take is ONE hand-written figure said over and
// over, a changed ending at bar 4 and a bigger one at bar 8, a bass drum line and cymbal spots.
// PURE: marchPattern(o) → {hits, cadence, v, combo, names}. No S, no globals — the native app
// ports it against tests/fixtures/march-goldens.json and reads the same book (MARCH_BOOK is also
// dumped to tests/fixtures/march-book.json; the native copy is checked against it).
// drumRng comes from drummer.js, which imports this file back: the cycle is safe only because
// drumRng is called inside functions, never while either module loads — keep it that way.
//
// A cadence is written per PULSE (a beat; a dotted quarter in 6/8, 9/8, 12/8; two eighths in other
// x/8 meters), `grid` slots a pulse, pulses separated by spaces. The figure is tiled from each bar
// line; e4 / e8 replace the bar's last pulses at the 4-bar and 8-bar phrase ends.
// Slot tokens:
//   .  rest            A  accent        x  stroke        g  soft tap
//   F  accent + flam   f  stroke + flam D  accent + drag (graces placed in ms from the tempo)
//   ~  roll on from the stroke before, into the next slot   (strokes ~13 a second, crescendo)
//   =  the same roll, only at busy 4 and 5
//   2 3 4 5  a tap that appears at busy ≥ that number
// Busy is a sea level — the same take, thinner or thicker, nothing reshuffles:
//   1 the bare figure (letters and ~ rolls; no taps, no graces)   2 + g taps and 2s
//   3 + 3s and the graces (as written)   4 + 4s, = rolls, a tap before each accent
//   5 + 5s and a tap on every free 8th / triplet point.
// fam: "straight" (16ths), "triplet" (thirds / sixths of the beat), "any" (beats and halves only).
// bpm: the pulse tempo band it is written for. meters: only for bars of these many pulses.
// vel: a loudness offset for the whole cadence (the muffled funeral beat).
// bass / cym: the bass drum lines and cymbal plans this cadence may use (indices below).
export const MARCH_BOOK = [
  {name: "street beat", feel: "an 8th and two 16ths on every beat, the classic street beat", fam: "straight", grid: 4, bpm: [85, 140],
    fig: "A.x2 x.x2", e4: ["x.xx A...", "x.x. A.A."], e8: ["x.xx F~~~", "AxAx A..."], bass: [0, 3, 1], cym: [1, 0]},
  {name: "flam street beat", feel: "flams on the strong beats, an accent before the next one", fam: "straight", grid: 4, bpm: [80, 130],
    fig: "F.x3 x.x. F.x3 A.x.", e4: ["F.xx A...", "x.xx F..."], e8: ["F.F. F~~~", "x.xx A.A."], bass: [0, 1], cym: [1, 2]},
  {name: "roll-off", feel: "a short roll into every other beat", fam: "straight", grid: 4, bpm: [70, 130],
    fig: "x.~~ A.x2 x.~~ A.3.", e4: ["x~~~ A..."], e8: ["x.~~ A~~~", "A~~~ ~~~~"], bass: [0, 2], cym: [1, 0]},
  {name: "quick-march singles", feel: "plain 8th-note singles, for quick tempos", fam: "straight", grid: 4, bpm: [110, 200],
    fig: "A.x. x.x2 x.x3 x2x.", e4: ["x.x. A.A."], e8: ["xxxx A...", "A.A. A.xx"], bass: [0, 1], cym: [1, 2]},
  {name: "parade roll cadence", feel: "a roll from each strong beat, answered by singles", fam: "straight", grid: 4, bpm: [80, 130],
    fig: "A~~x x.x. A~~x x.x3", e4: ["A~~x A..."], e8: ["A~~~ ~~~~", "A~~x A.A."], bass: [1, 0], cym: [2, 1]},
  {name: "call and answer", feel: "the snare calls, the bass drum answers in the gaps", fam: "any", grid: 2, bpm: [60, 140],
    fig: "Ax A. .. .3", e4: ["Ax Ax"], e8: ["xx A~", "Ax xx"], bass: [4], cym: [0, 1]},
  {name: "long-short-short-short", feel: "a long stroke, then three quick ones leading into the next beat", fam: "triplet", grid: 6, bpm: [50, 110],
    fig: "A..3xx x..3xx", e4: ["A..xxx A.....", "A.x.x. A....."], e8: ["A..xxx F~~~~~", "A.x.x. x.x.A."], bass: [1, 0, 3], cym: [1, 2]},
  {name: "triplet gallop", feel: "even triplets with the beat accented", fam: "triplet", grid: 6, bpm: [70, 140],
    fig: "A.2.x4 x.2.x4", e4: ["A.x.xx A....."], e8: ["A.x.x. F~~~~~", "x.x.x. A.A.A."], bass: [0, 1, 3], cym: [1, 0]},
  {name: "long-short swing march", feel: "long, short on every beat (a lilt), flam on 1", fam: "triplet", grid: 6, bpm: [60, 130],
    fig: "F...x. x.3.x. A...x. x.3.x.", e4: ["A...x. A....."], e8: ["A...x. x.x.A.", "x.x.x. A~~~~~"], bass: [0, 2, 1], cym: [1, 0]},
  {name: "two-step march", feel: "an 8th and two quick ones, then two 8ths", fam: "triplet", grid: 6, bpm: [80, 140],
    fig: "A.x.xx A.x.x3", e4: ["A.x.x. A....."], e8: ["Axxxxx A.x.A.", "A.xxxx F~~~~~"], bass: [0, 1], cym: [1, 2]},
  {name: "drag pickup", feel: "long, short, then a dragged pickup into the next strong beat", fam: "triplet", grid: 6, bpm: [60, 130],
    fig: "A...x. x...xD", e4: ["A...x. A....."], e8: ["x.x.x. x~~~xD", "A...x. A.x.A."], bass: [0, 1], cym: [1, 0]},
  {name: "slow dirge", feel: "a dragged stroke, a plain one, a long roll into each phrase", fam: "any", grid: 2, bpm: [40, 85],
    fig: "D. .. A. .3", e4: ["A~ ~~"], e8: ["A~ ~~", "D. A."], bass: [1, 2], cym: [3, 0]},
  {name: "triplet dirge", feel: "slow long-short strokes, a roll into the phrase", fam: "triplet", grid: 6, bpm: [40, 90],
    fig: "D...x. ...... A...x. ..2.xx", e4: ["A~~~~~ ~~~~~~"], e8: ["A...x. A~~~~~", "A~~~~~ ~~~~~~"], bass: [1, 2], cym: [3, 0]},
  {name: "muffled funeral beat", feel: "soft drags over a bass drum on every beat", fam: "any", grid: 2, bpm: [40, 90], vel: -16,
    fig: "D. .. x. .2", e4: ["x. A~"], e8: ["A~ ~~", "A. A."], bass: [1], cym: [3]},
  {name: "processional", feel: "a stately walk: a long first stroke, an offbeat answer, a run into the next bar", fam: "straight", grid: 4, bpm: [60, 120], meters: [3],
    fig: "A... x.x3 x.xx", e4: ["x.xx A..."], e8: ["x~~~ ~~~~", "A.A. A..."], bass: [2, 0], cym: [1]},
];
export const MARCH_BASS = ["on the strong beats", "on every beat", "on 1", "on the strong beats with a pickup", "answering the snare"];
export const MARCH_CYM = ["a crash at the top", "a crash every 4 bars", "a crash every 8 bars", "a soft crash at the top"];
export const MARCH_TOKENS = ".AxgFfD~=2345";
export const MARCH_VCAP = 24; // "more like this" stops after this many distinct variations of one cadence

// The pulse frame of a meter: {P (ticks), N (pulses a bar), tail (an odd last eighth), compound}.
export function marchFrame(beats, qt, ppq) {
  const compound = qt < ppq && beats >= 6 && beats % 3 === 0;
  const half = !compound && qt < ppq;
  return {compound, P: compound ? 3 * qt : half ? 2 * qt : qt, N: compound ? beats / 3 : half ? Math.floor(beats / 2) : beats, tail: half && beats % 2 === 1};
}
// What the other notes' starts say about the beat's division — internal only, never shown:
// "triplet" (thirds / sixths), "straight" (16ths) or "any" (only beats and halves, or nothing).
export function marchFeel(offs, qt) {
  const tol = Math.min(5, qt / 24);
  const on = (r, step) => Math.abs(r - Math.round(r / step) * step) <= tol;
  let tri = 0, str = 0;
  for (const o of offs) {
    const r = ((o % qt) + qt) % qt;
    if (on(r, qt / 2)) continue;
    if (on(r, qt / 6)) tri++;
    else if (on(r, qt / 4)) str++;
  }
  return tri > str ? "triplet" : str > tri ? "straight" : "any";
}
// The no-repeat order Next walks: cadences that fit the meter and the feel, the ones written for
// this tempo first, each group shuffled by the seed.
export function marchOrder(seed, o) {
  const {compound, P, N} = marchFrame(o.beats, o.qt, o.ppq);
  const pulseBpm = (o.bpm || 120) * o.ppq / P, feel = compound ? "triplet" : o.feel || "any";
  const ok = MARCH_BOOK.filter(c => (compound ? c.fam === "triplet" : feel === "any" || c.fam === feel || c.fam === "any") && (!c.meters || c.meters.includes(N)));
  const inBand = ok.filter(c => pulseBpm >= c.bpm[0] && pulseBpm <= c.bpm[1]), outBand = ok.filter(c => !inBand.includes(c));
  const rng = drumRng(((seed >>> 0) ^ 0x4D5243) >>> 0, 3);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  return shuffle(inBand.map(c => c.name)).concat(shuffle(outBand.map(c => c.name)));
}
// The meter half of the walk's filter (the cadence menu lists only these): compound meters take the
// triplet cadences; a cadence written for some bar lengths only plays there.
export function marchFitsMeter(c, beats, qt, ppq) {
  const {compound, N} = marchFrame(beats, qt, ppq);
  return (!compound || c.fam === "triplet") && (!c.meters || c.meters.includes(N));
}
export function marchCadence(name) { return MARCH_BOOK.find(c => c.name === name) || null; }

// An "AI take": a cadence the song chat writes in the same notation. Checked here (tokens, slots a
// pulse, lengths); → a cadence object, or throws with the reason. Nothing about the song is judged.
// spec.pulses (optional) = the pulses a bar holds where it will play: a longer figure or ending is refused.
export function marchCustom(spec) {
  const s = spec || {};
  const grid = s.grid === undefined || s.grid === null || s.grid === "" ? 0 : Math.round(+s.grid);
  const norm = x => String(x || "").replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ").trim();
  const fig = norm(s.pattern);
  if (!fig) throw new Error("pattern: write the figure, one group of slots per beat separated by spaces (e.g. \"A.x2 x.x2\")");
  const g = grid || fig.split(" ")[0].length;
  if (![1, 2, 3, 4, 6, 8, 12].includes(g)) throw new Error("grid: " + g + " slots a beat — use 2, 3, 4, 6 or 8 (12 at most)");
  const pulses = Math.floor(+s.pulses || 0);
  const check = (str, what) => {
    const ps = str.split(" ");
    if (ps.length > 8) throw new Error(what + ": " + ps.length + " beats — 8 at most");
    if (pulses > 0 && ps.length > pulses) throw new Error(what + ": " + ps.length + " beats, but a bar here holds " + pulses + " — write " + pulses + " groups at most (the figure repeats from each bar line)");
    for (const p of ps) {
      if (p.length !== g) throw new Error(what + ": \"" + p + "\" has " + p.length + " slots — every beat needs exactly " + g);
      const bad = [...p].filter(ch => !MARCH_TOKENS.includes(ch));
      if (bad.length) throw new Error(what + ": \"" + bad.join("") + "\" — slots are . A x g F f D ~ = 2 3 4 5");
    }
    return str;
  };
  check(fig, "pattern");
  if (/^[. ]*$/.test(fig)) throw new Error("pattern: \"" + fig + "\" is all rests — write at least one stroke (A, x, F, f, D, g, a ~ roll or a tap 2-5)");
  const list = (v, what) => (Array.isArray(v) ? v : v ? [v] : []).map(norm).filter(Boolean).map(x => check(x, what));
  const e4 = list(s.ending4, "ending4"), e8 = list(s.ending8, "ending8");
  const tri = g % 3 === 0, fam = tri ? "triplet" : g === 4 || g === 8 ? "straight" : "any";
  return {name: "AI take", feel: String(s.feel || "written by the song chat").slice(0, 80), fam, grid: g, bpm: [0, 999],
    fig, e4: e4.length ? e4 : [fig.split(" ").slice(-1).join(" ")], e8: e8.length ? e8 : e4.length ? e4 : [fig.split(" ").slice(-1).join(" ")],
    bass: [0, 1, 2], cym: [1, 0]};
}

// "More like this" (plan §2.3): a variation picks each list on its own — the bar-8 ending, the bar-4
// ending, the bass drum line, the cymbal plan (mixed radix over their lengths, the bar-8 ending turning
// fastest) — and an ornament change on the figure (orn): 0 as written, 1 flam <-> plain on its last weak
// accent, 2 a soft tap moved one slot inside its pulse, 3 both. Ordered by how many of the five change
// (one at a time first, then two…; mixed-radix order within), and only combinations whose notes differ
// (compared at busy 5, where every tap and grace plays, in these bars) count, up to MARCH_VCAP;
// variation 0 is always the cadence as written.
export function marchOrnament(fig, orn) {
  const s = [...fig];
  if (orn & 1) for (let i = s.length - 1; i > 0; i--) if (s[i] === "A" || s[i] === "F") { s[i] = s[i] === "A" ? "F" : "A"; break; }
  if (orn & 2) for (let i = 0; i < s.length; i++) {
    if (!(s[i] === "g" || (s[i] >= "2" && s[i] <= "5"))) continue;
    if (s[i + 1] === ".") { s[i + 1] = s[i]; s[i] = "."; break; }
    if (i > 0 && s[i - 1] === ".") { s[i - 1] = s[i]; s[i] = "."; break; }
  }
  return s.join("");
}
function marchCad(o) { return typeof o.cadence === "object" && o.cadence ? o.cadence : marchCadence(o.cadence) || MARCH_BOOK[0]; }
// The distinct variations of o's cadence in o's bars: [{e4, e8, bass, cym, orn}], at most `limit` (≤ MARCH_VCAP).
export function marchSpace(o, limit) {
  const cad = marchCad(o), useBass = o.bass !== false, useCym = o.cymbals !== false;
  const dims = [cad.e8.length, cad.e4.length, useBass ? cad.bass.length : 1, useCym ? cad.cym.length : 1, 4];
  const total = dims.reduce((a, b) => a * b, 1), cap = Math.min(limit || MARCH_VCAP, MARCH_VCAP);
  const all = [];
  for (let i = 0; i < total; i++) { let r = i; all.push(dims.map(n => { const x = r % n; r = Math.floor(r / n); return x; })); }
  const changed = d => d.filter(x => x).length; // fewest changes first: each list alone, then two at once, …
  all.sort((a, b) => changed(a) - changed(b)); // stable: mixed-radix order inside each group
  const out = [], seen = new Set(), o5 = {...o, busy: 5};
  for (const d of all) {
    if (out.length >= cap) break;
    const combo = {e4: d[1], e8: d[0], bass: useBass ? cad.bass[d[2]] : -1, cym: useCym ? cad.cym[d[3]] : -1, orn: d[4]};
    const key = marchHits(cad, o5, combo).map(h => h.off + ":" + h.p + ":" + h.v + ":" + h.d).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(combo);
  }
  return out;
}
// o = {beats, qt, ppq, bpm, bars, lo?, hi?, cadence (a name, or a marchCustom object), v (variation,
//      0 = as written; past the last one it wraps), busy (1..5, 3), bass (bool, true), cymbals (bool, true)}
// Offsets are ticks from the range's first bar line; lo / hi clamp every hit.
export function marchPattern(o) {
  const cad = marchCad(o);
  let v = Math.max(0, Math.floor(o.v || 0)), combo;
  if (v === 0) combo = {e4: 0, e8: 0, bass: o.bass !== false ? cad.bass[0] : -1, cym: o.cymbals !== false ? cad.cym[0] : -1, orn: 0};
  else {
    const sp = marchSpace(o, v + 1);
    v = v % sp.length;
    combo = sp[v];
  }
  return {hits: marchHits(cad, o, combo), cadence: cad.name, v, combo,
    names: {bass: combo.bass >= 0 ? MARCH_BASS[combo.bass] : null, cymbals: combo.cym >= 0 ? MARCH_CYM[combo.cym] : null}};
}
function marchHits(cad, o, combo) {
  const beats = o.beats, qt = o.qt, ppq = o.ppq, bars = o.bars, bt = beats * qt;
  const lo = o.lo ?? 0, hi = o.hi ?? bars * bt;
  const busy = Math.max(1, Math.min(5, Math.round(o.busy ?? 3)));
  const {P, N, tail} = marchFrame(beats, qt, ppq);
  const grid = cad.grid, tpm = ppq * (o.bpm || 120) / 60000, off0 = cad.vel || 0;
  const fig = marchOrnament(cad.fig, combo.orn).split(" ");
  const e4 = cad.e4[combo.e4].split(" "), e8 = cad.e8[combo.e8].split(" ");
  const V = {A: 104 + off0, x: 80 + off0, g: 56 + off0, t: 52 + off0};
  const dMain = Math.round(ppq * 0.1), dSoft = Math.round(ppq * 0.0625), dKick = Math.round(ppq * 0.15);
  const isRoll = ch => ch === "~";
  const isStroke = ch => "AxFfD".includes(ch);
  const free = s => { const st = grid % 3 === 0 ? grid / 3 : grid % 2 === 0 ? grid / 2 : grid; return s > 0 && s % st === 0; };
  // ---- the slots, bar by bar: {t, ch, k, pulse, s}; ch is the written token at this busy
  const slots = [];
  for (let k = 0; k < bars; k++) {
    // the last bar has the big ending; the bar just before it plays the figure (no two endings running)
    const kind = k === bars - 1 ? (bars >= 3 ? 8 : 4) : k === bars - 2 ? 0 : k % 8 === 7 ? 8 : k % 4 === 3 ? 4 : 0;
    const ps = [];
    for (let p = 0; p < N; p++) ps.push(fig[p % fig.length]);
    if (kind) { const e = kind === 8 ? e8 : e4, m = Math.min(e.length, N); for (let i = 0; i < m; i++) ps[N - m + i] = e[e.length - m + i]; }
    for (let p = 0; p < N; p++) for (let s = 0; s < grid; s++)
      slots.push({t: k * bt + p * P + Math.round(s * P / grid), ch: ps[p][s], k, pulse: p, s});
    if (tail) slots.push({t: k * bt + N * P, ch: kind ? "A" : "x", k, pulse: N, s: 0});
  }
  for (let i = 0; i < slots.length; i++) { // the sea level: t = a tap
    const sl = slots[i], ch = sl.ch, nx = i + 1 < slots.length ? slots[i + 1].ch : ".";
    if (ch >= "2" && ch <= "5") sl.e = busy >= +ch ? "t" : ".";
    else if (ch === "=") sl.e = busy >= 4 ? "~" : ".";
    else if (ch === "g") sl.e = busy >= 2 ? "g" : ".";
    else if (ch === ".") sl.e = busy >= 4 && sl.pulse < N && (nx === "A" || nx === "F" || nx === "D") ? "t" : busy >= 5 && sl.pulse < N && free(sl.s) ? "t" : ".";
    else sl.e = ch;
  }
  const snareAt = []; // snareAt[k][p]: that pulse holds a full stroke, not just a tap (the answering bass drum reads it)
  for (const sl of slots) {
    if (!snareAt[sl.k]) snareAt[sl.k] = new Array(N).fill(false);
    if (sl.pulse < N && isStroke(sl.e)) snareAt[sl.k][sl.pulse] = true;
  }
  const endT = bars * bt;
  // ---- strokes; a roll runs from its stroke (or its first ~) to the start of the slot after its last ~
  const snare = [], graces = [];
  let jr = null, jk = -1;
  // the same jitter in every variation: only a real change tells two variations apart
  const jitter = k => { if (k !== jk) { jk = k; jr = drumRng(0x4D4152, k); } return Math.floor(jr() * 7) - 3; };
  for (let i = 0; i < slots.length; i++) {
    const sl = slots[i], ch = sl.e;
    if (ch === ".") continue;
    let vel, kind = "n";
    if (ch === "~") vel = V.g; // a roll with no stroke before it starts here, soft
    else if (ch === "A" || ch === "F" || ch === "D") {
      vel = V.A + (sl.pulse === 0 && sl.s === 0 && sl.k % 4 === 0 ? 6 : 0);
      if (busy >= 3) kind = ch === "F" ? "flam" : ch === "D" ? "drag" : "n";
    } else if (ch === "x" || ch === "f") {
      vel = V.x + jitter(sl.k);
      if (ch === "f" && busy >= 3) kind = "flam";
    } else vel = (ch === "g" ? V.g : V.t) + jitter(sl.k);
    snare.push({off: sl.t, v: vel, d: ch === "g" || ch === "t" ? dSoft : dMain, kind});
    let j = i + 1;
    while (j < slots.length && isRoll(slots[j].e)) j++;
    if (j > i + 1 || ch === "~") {
      const end = j < slots.length ? slots[j].t : endT, dur = end - sl.t;
      const count = Math.max(2, Math.round(dur / tpm * 13 / 1000)), gap = dur / count;
      for (let r = 1; r < count; r++) snare.push({off: sl.t + Math.round(r * gap), v: Math.round(V.g - 2 + 30 * r / count), d: dSoft, kind: "n"});
      i = j - 1;
    }
  }
  // ---- graces in milliseconds: a flam 25 ms before, a drag 70 and 35 ms before; never through the stroke before,
  // never on the stroke itself (under a tick a grace is dropped; the accent stays)
  const offs = snare.map(h => h.off);
  for (let i = 0; i < snare.length; i++) {
    const h = snare[i];
    if (h.kind === "n") continue;
    let prev = -Infinity;
    for (const x of offs) if (x < h.off && x > prev) prev = x;
    const lead = ms => Math.round(ms * tpm), gD = Math.max(1, Math.round(18 * tpm));
    const add = (ms, frac) => { const at = h.off - lead(ms); if (lead(ms) >= 1 && at >= 0 && h.off - prev > lead(ms) + 1) graces.push({off: at, v: Math.max(20, Math.round(h.v * frac)), d: gD}); };
    if (h.kind === "drag" && h.off - prev > lead(70) + 1) { add(70, 0.4); add(35, 0.45); }
    else add(25, 0.45);
  }
  const hits = [];
  const put = (off, p, vv, d) => { off = Math.round(off); if (off >= lo && off < hi) hits.push({off, p, v: Math.max(1, Math.min(127, Math.round(vv))), d: Math.max(1, Math.round(d))}); };
  const sn = snare.concat(graces).sort((a, b) => a.off - b.off);
  for (let i = 0; i < sn.length; i++) { // a stroke ends before the next one starts (same key)
    if (i + 1 < sn.length && sn[i + 1].off === sn[i].off) continue;
    const next = i + 1 < sn.length ? sn[i + 1].off : Infinity;
    put(sn[i].off, 38, sn[i].v, Math.min(sn[i].d, next - sn[i].off - 1));
  }
  // ---- bass drum (36)
  if (combo.bass >= 0) for (let k = 0; k < bars; k++) {
    const bs = k * bt, c = combo.bass, strong = N >= 4 ? [0, Math.ceil(N / 2)] : N === 2 ? [0, 1] : [0];
    const kv = p => (p === 0 ? 100 : 88) + off0;
    if (c === 0 || c === 3) strong.forEach(p => put(bs + p * P, 36, kv(p), dKick));
    if (c === 1) for (let p = 0; p < N; p++) put(bs + p * P, 36, kv(p), dKick);
    if (c === 2) put(bs, 36, kv(0), dKick);
    if (c === 3) put(bs + bt - (grid % 3 === 0 ? P / 3 : P / 2), 36, 80 + off0, dKick); // before the real bar end (7/8's odd eighth included)
    if (c === 4) {
      const empty = []; for (let p = 0; p < N; p++) if (!snareAt[k][p]) empty.push(p);
      empty.forEach(p => put(bs + p * P, 36, kv(p) + 4, dKick));
      if (empty.length) put(bs + empty[empty.length - 1] * P + P / 2, 36, 84 + off0, dKick);
    }
  }
  // ---- cymbals (crash 49) at arrivals only
  if (combo.cym >= 0) for (let k = 0; k < bars; k++) {
    const c = combo.cym, d = 2 * qt;
    if (c === 0 && k === 0) put(0, 49, 100, d);
    if (c === 1 && k % 4 === 0) put(k * bt, 49, k ? 92 : 100, d);
    if (c === 2 && k % 8 === 0) put(k * bt, 49, k ? 94 : 100, d);
    if (c === 3 && k === 0) put(0, 49, 70, d);
  }
  hits.sort((a, b) => a.off - b.off || a.p - b.p);
  return hits;
}
// One line naming the take: "street beat · bass drum on the strong beats · a crash every 4 bars".
export function marchSummary(res) {
  return [res.cadence + (res.v ? " (variation " + (res.v + 1) + ")" : ""), res.names.bass ? "bass drum " + res.names.bass : "", res.names.cymbals || ""].filter(Boolean).join(" · ");
}
