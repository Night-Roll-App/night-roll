// The demo albums' music: Josh's own songs (albums/compositions/, ids are
// paths under it like "nightroll/carnival"; read only — never written) cut at his loop marker and laid out as
// one-note-at-a-time lines for a chip's voices. Pure: a note list in seconds
// in, a note list in seconds out — each console's writer (gb.mjs, nes.mjs,
// spc.mjs) turns the lines into its own register writes.
// Plan: docs/plans/2026-11-29-demo-albums.md.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readSmf } from "../capture-diff.mjs";

export const SONGS = fileURLToPath(new URL("../../albums/compositions/", import.meta.url));
export const MAX_SEC = 90;    // a longer song is cut at the last bar line before this
export const ROLL_SEC = 0.06; // one rolled chord note to the next
const EPS = 0.004;

// Track roles. His songs name their tracks by the chip voice they were
// written for (pulse1 / pulse2 / triangle / drums); any other name falls back
// to pitch: highest mean is the lead, lowest the bass, the next highest the
// second. Tracks left over are "extra": the SNES plays them, the three-voice
// chips leave them out (melody + bass + one inner part).
const NAMED = [[/^pulse ?1$/i, "lead"], [/^pulse ?2$/i, "second"], [/^(triangle|bass|wave)$/i, "bass"]];
const isDrumTrack = t => /drum|perc|kit|noise/i.test(t.name || "") || t.notes.every(n => n.ch === 9);
export function assignRoles(tracks) {
  const out = tracks.map(t => ({...t, role: isDrumTrack(t) ? "drums" : (NAMED.find(([re]) => re.test(t.name || "")) || [])[1] || null}));
  const taken = new Set(out.map(t => t.role));
  const mean = t => t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length;
  const free = () => out.filter(t => !t.role).sort((a, b) => mean(b) - mean(a));
  if (!taken.has("lead") && free().length) free()[0].role = "lead";
  if (!taken.has("bass") && free().length) free().at(-1).role = "bass";
  if (!taken.has("second") && free().length) free()[0].role = "second";
  for (const t of out) if (!t.role || out.some(u => u !== t && u.role === t.role && out.indexOf(u) < out.indexOf(t))) t.role = t.role === "drums" ? "drums" : "extra";
  return out;
}

// Drums on a noise channel: four kinds, one hit at a time (snare wins a
// shared onset, then kick, crash, hat). gm = the key the app's capture names
// the hit after; sec = how long the hit rings.
export const DRUM_KINDS = {
  snare: {gm: 38, sec: 0.14}, kick: {gm: 35, sec: 0.12}, crash: {gm: 42, sec: 0.35}, hat: {gm: 42, sec: 0.05},
};
const KIND_ORDER = ["snare", "kick", "crash", "hat"];
export function drumKind(key) {
  if (key <= 36) return "kick";
  if ([42, 44, 46].includes(key)) return "hat";
  if (key >= 49) return "crash";
  return "snare"; // 37-41, 43, 45, 47, 48: snares, claps, toms
}

// the song's loop: his loop marker says where a pass ends (`at`) and where
// the next one starts (`loop`, "bar.beat"); no marker: the last note's bar
// line, back to bar 1. Never past MAX_SEC.
function loopMarker(id, dir) {
  const f = dir + id + ".rollnotes.json";
  if (!existsSync(f)) return {};
  const notes = JSON.parse(readFileSync(f, "utf8")).notes || [];
  const ts = notes.find(n => n.type === "timesig");
  const loop = notes.find(n => n.type === "loop");
  return {loopAt: loop && loop.at, loopTo: loop && String(loop.loop || "1.1").split(".").map(Number), timesig: ts && ts.timesig};
}

// a song as tracks of notes in seconds: {id, cutSec, loopSec, loopTo: [bar, beat], barSec(bar), tracks: [{name, role, notes: [{start, end, midi, vel}]}]}
// cutSec: one pass ends (intro + body); loopSec: where each later pass starts
export function loadSong(id, dir = SONGS) {
  const smf = readSmf(readFileSync(dir + id + ".mid"));
  const tempos = smf.tempos.length ? smf.tempos.slice().sort((a, b) => a.tick - b.tick) : [{tick: 0, usq: 500000}];
  const sec = tick => { // tempo map walk
    let s = 0, t0 = 0, usq = tempos[0].tick === 0 ? tempos[0].usq : 500000;
    for (const tp of tempos) { if (tp.tick >= tick) break; s += (tp.tick - t0) / smf.ppq * usq / 1e6; t0 = tp.tick; usq = tp.usq; }
    return s + (tick - t0) / smf.ppq * usq / 1e6;
  };
  const mark = loopMarker(id, dir);
  const [num, den] = mark.timesig ? mark.timesig.split("/").map(Number) : smf.timesigs.length ? [smf.timesigs[0].num, smf.timesigs[0].den] : [4, 4];
  const barQ = num * 4 / den;
  const lastQ = Math.max(...smf.tracks.flatMap(t => t.notes.map(n => (n.t + n.d) / smf.ppq)));
  let cutQ = mark.loopAt ? ((mark.loopAt[0] - 1) * num + (mark.loopAt[1] - 1)) * 4 / den : Math.ceil(lastQ / barQ - 0.02) * barQ;
  const qSec = q => sec(Math.round(q * smf.ppq));
  if (qSec(cutQ) > MAX_SEC) { cutQ = Math.floor(cutQ / barQ) * barQ; while (cutQ > barQ && qSec(cutQ) > MAX_SEC) cutQ -= barQ; }
  const to = mark.loopTo || [1, 1];
  let loopQ = ((to[0] - 1) * num + ((to[1] || 1) - 1)) * 4 / den;
  if (!(loopQ > 0 && loopQ < cutQ - 1e-6)) loopQ = 0;
  const tracks = assignRoles(smf.tracks.filter(t => t.notes.length).map(t => ({name: t.name,
    notes: t.notes.map(n => ({start: sec(n.t), end: sec(n.t + n.d), midi: n.p, vel: n.v, ch: n.ch})).sort((a, b) => a.start - b.start || b.midi - a.midi)})));
  return {id, cutSec: qSec(cutQ), cutQ, loopSec: qSec(loopQ), loopQ, loopTo: loopQ ? to : [1, 1], barSec: bar => qSec(bar * barQ), tracks};
}

// The notes a song keeps before the cut (a note crossing it ends there): what
// the chip would play with unlimited voices. A note held across the loop
// start is split there, so the chip is in the same state on every pass.
export function cutNotes(notes, cutSec, loopSec = 0) {
  const out = [];
  for (const n of notes) {
    if (n.start >= cutSec - EPS) continue;
    const m = {...n, end: Math.min(n.end, cutSec)};
    if (loopSec > 0 && m.start < loopSec - EPS && m.end > loopSec + EPS) out.push({...m, end: loopSec}, {...m, start: loopSec, split: true});
    else out.push(m);
  }
  return out.sort((a, b) => a.start - b.start || b.midi - a.midi);
}

const onsetGroups = notes => {
  const groups = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && n.start - g[0].start < EPS) g.push(n); else groups.push([n]);
  }
  return groups;
};

// a pitched track's pick on a single voice: chords of three or more on a
// quarter of its onsets roll (a pad of block chords); otherwise one note each
export const pickFor = (role, notes) => role === "bass" ? "bottom"
  : role === "second" && onsetGroups(notes).filter(g => g.length >= 3).length >= 0.25 * onsetGroups(notes).length ? "roll" : "top";

// One track as ONE voice: a chord keeps its top or bottom note (or rolls),
// and each note ends where the next one starts. Returns the line and how
// many source notes it dropped (the arrangement's thinning).
export function monoLine(notes, pick) {
  const line = [];
  let dropped = 0;
  for (const g of onsetGroups(notes)) {
    if (pick === "roll" && g.length > 1) {
      const up = g.slice().sort((a, b) => a.midi - b.midi);
      up.forEach((n, k) => line.push({...n, start: n.start + k * ROLL_SEC, rolled: true}));
      continue;
    }
    const keep = g.reduce((a, b) => (pick === "bottom" ? b.midi < a.midi : b.midi > a.midi) ? b : a);
    dropped += g.length - 1;
    line.push({...keep});
  }
  line.sort((a, b) => a.start - b.start);
  for (let i = 0; i + 1 < line.length; i++) if (line[i].end > line[i + 1].start) line[i].end = line[i + 1].start;
  return {line: line.filter(n => n.end - n.start > EPS), dropped};
}

// The drum track as ONE noise voice: each onset's strongest kind, ringing its
// kind's length (cut by the next hit). midi = the GM key the capture reports.
export function drumLine(notes, loopSec = 0) {
  const line = [];
  let dropped = 0;
  for (const g of onsetGroups(notes)) {
    const kinds = g.map(n => drumKind(n.midi));
    const kind = KIND_ORDER.find(k => kinds.includes(k));
    dropped += g.length - 1;
    const n0 = g[kinds.indexOf(kind)];
    line.push({start: n0.start, end: n0.start + DRUM_KINDS[kind].sec, midi: DRUM_KINDS[kind].gm, vel: n0.vel, kind, src: n0.midi});
  }
  for (let i = 0; i + 1 < line.length; i++) if (line[i].end > line[i + 1].start) line[i].end = line[i + 1].start;
  for (const n of line) if (loopSec > 0 && n.start < loopSec - EPS && n.end > loopSec) n.end = loopSec; // a ring stops at the loop start
  return {line: line.filter(n => n.end - n.start > EPS), dropped};
}

// The whole song for a three-voice chip plus its noise channel:
// {cutSec, lines: {lead, second, bass, drums}, report, tracks}
export function arrange(id, dir) {
  const p = loadSong(id, dir);
  const lines = {}, report = {source: 0, dropped: 0, leftOut: []};
  for (const t of p.tracks) {
    const notes = t.role === "drums" ? cutNotes(t.notes, p.cutSec) : cutNotes(t.notes, p.cutSec, p.loopSec); // a drum hit is never split
    if (t.role === "extra") { report.leftOut.push(t.name); continue; }
    const {line, dropped} = t.role === "drums" ? drumLine(notes, p.loopSec) : monoLine(notes, pickFor(t.role, notes));
    lines[t.role] = line;
    report.source += notes.length;
    report.dropped += dropped;
  }
  for (const role of ["lead", "second", "bass", "drums"]) lines[role] = lines[role] || [];
  return {id, cutSec: p.cutSec, loopSec: p.loopSec, loopTo: p.loopTo, lines, report,
    tracks: p.tracks.map(t => ({name: t.name, role: t.role, notes: t.role === "drums" ? cutNotes(t.notes, p.cutSec) : cutNotes(t.notes, p.cutSec, p.loopSec)}))};
}

export const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
