// The demo albums' music: the four starters (albums/starters/*.mid, our own
// arrangements of public-domain scores) cut to a loop length and laid out as
// one-note-at-a-time lines for a chip's voices. Pure: a note list in seconds
// in, a note list in seconds out — each console's writer (gb.mjs, nes.mjs,
// spc.mjs) turns the lines into its own register writes.
// Plan: docs/plans/2026-11-29-demo-albums.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readSmf } from "../capture-diff.mjs";

export const STARTERS = fileURLToPath(new URL("../../albums/starters/", import.meta.url));

// Each piece: where it is cut (quarter notes from the start, a bar line; the
// loop goes back to bar 1 there) and which of its tracks plays on which kind
// of line. pick: "top" / "bottom" keep one note of a chord; "roll" plays a
// chord's notes one after another on one voice, the last one held.
export const PIECES = [
  {id: "fur-elise", cutQ: 31 * 1.5, parts: {melody: {role: "lead", pick: "top"}, bass: {role: "bass", pick: "bottom"}}},
  {id: "gymnopedie-no-1", cutQ: 39 * 3, parts: {melody: {role: "lead", pick: "top"}, chords: {role: "second", pick: "roll"}, bass: {role: "bass", pick: "bottom"}}},
  {id: "moonlight-sonata-1", cutQ: 22 * 4, parts: {melody: {role: "lead", pick: "top"}, triplets: {role: "second", pick: "top"}, bass: {role: "bass", pick: "bottom"}}},
  {id: "bach-prelude-in-c", cutQ: 18 * 4, parts: {arpeggio: {role: "lead", pick: "top"}, tenor: {role: "second", pick: "top"}, bass: {role: "bass", pick: "bottom"}}},
];
export const ROLL_SEC = 0.06; // one rolled chord note to the next

// a .mid as tracks of notes in seconds: [{name, notes: [{start, end, midi, vel}]}], plus the cut
export function loadPiece(piece, dir = STARTERS) {
  const smf = readSmf(readFileSync(dir + piece.id + ".mid"));
  const tempos = smf.tempos.length ? smf.tempos.slice().sort((a, b) => a.tick - b.tick) : [{tick: 0, usq: 500000}];
  const sec = tick => { // tempo map walk
    let s = 0, t0 = 0, usq = tempos[0].tick === 0 ? tempos[0].usq : 500000;
    for (const tp of tempos) { if (tp.tick >= tick) break; s += (tp.tick - t0) / smf.ppq * usq / 1e6; t0 = tp.tick; usq = tp.usq; }
    return s + (tick - t0) / smf.ppq * usq / 1e6;
  };
  const cutSec = sec(Math.round(piece.cutQ * smf.ppq));
  const tracks = smf.tracks.filter(t => t.notes.length).map(t => ({name: t.name,
    notes: t.notes.map(n => ({start: sec(n.t), end: sec(n.t + n.d), midi: n.p, vel: n.v})).sort((a, b) => a.start - b.start || b.midi - a.midi)}));
  return {id: piece.id, cutSec, tracks};
}

// The notes a piece keeps before the cut (a note crossing it ends there): what
// the chip would play with unlimited voices — what the SNES writer plays as is
const EPS = 0.004;
export function cutNotes(notes, cutSec) {
  return notes.filter(n => n.start < cutSec - EPS).map(n => ({...n, end: Math.min(n.end, cutSec)}));
}

// One track as ONE voice: a chord keeps its top or bottom note (or rolls),
// and each note ends where the next one starts. Returns the line and how
// many source notes it dropped (the arrangement's thinning).
export function monoLine(notes, pick) {
  const groups = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && n.start - g[0].start < EPS) g.push(n); else groups.push([n]);
  }
  const line = [];
  let dropped = 0;
  for (const g of groups) {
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

// The whole piece for a three-voice chip: {cutSec, lines: {lead, second, bass}, kept, dropped, source}
export function arrange(piece, dir) {
  const p = loadPiece(piece, dir);
  const lines = {}, report = {source: 0, dropped: 0, truncated: 0};
  for (const t of p.tracks) {
    const part = piece.parts[t.name];
    if (!part) throw new Error(piece.id + ": no part for track " + t.name);
    const notes = cutNotes(t.notes, p.cutSec);
    const {line, dropped} = monoLine(notes, part.pick);
    lines[part.role] = (lines[part.role] || []).concat(line).sort((a, b) => a.start - b.start);
    report.source += notes.length;
    report.dropped += dropped;
    report.truncated += line.filter(n => { const src = notes.find(s => s.midi === n.midi && Math.abs(s.start - n.start) < EPS); return src && src.end - n.end > 0.05; }).length;
  }
  return {id: piece.id, cutSec: p.cutSec, lines, report, tracks: p.tracks.map(t => ({name: t.name, notes: cutNotes(t.notes, p.cutSec)}))};
}

export const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
