#!/usr/bin/env node
// One set of tests for both Night Rolls (nr docs/plans/2026-12-24-shared-tests.md, to-do #2640). A test is written once,
// as JSON steps in parity/tests/<id>.json, and a small driver in each version plays it. A step names a control by its row
// in parity/list.json, never by an id, so one test reads the same for the web version and the iPad app.
// This file is the format: what a step may say, how a place, a note and a length are written, how a value is compared,
// the seed songs as .mid files, the pages made for reading, and the rule that a change people can see needs its row and
// its test. It reads files (and git, with --range); no network, no build, under a second.
//
// One file, copied verbatim into both repos' tools/, like parity-check.mjs; everything under parity/ is the same bytes too.
//
//   node tools/shared-tests.mjs check                    the tests, the songs, the made pages, the untested count
//   node tools/shared-tests.mjs check --range A..B       …and: does a change in this range that people can see have its row and test
//   node tools/shared-tests.mjs make                     write parity/TESTS.md, parity/FAILING.md and the songs' .mid files
//                                                        (on the iPad also Tests/UI/SharedUITests.swift, one line a test)
//   node tools/shared-tests.mjs failing                  the tests a version is known to fail
//   node tools/shared-tests.mjs touched <base>           the command that runs the tests a change since <base> touches
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LIST, detectSide, findOther, compareCopies } from "./parity-check.mjs";

export const TESTS = "parity/tests", SONGS = "parity/tests/songs", TESTS_MD = "parity/TESTS.md", FAILING_MD = "parity/FAILING.md";
export const SIDES = { web: "web version", ipad: "iPad app" };
export const PPQ = 480, SIXTEENTH = PPQ / 4;
const TRACKS = ["pulse1", "pulse2", "triangle"]; // the tracks New song makes, on both versions; a seed song's notes are on the first

// ---------------------------------------------------------------- places, notes, lengths
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** "C4" -> 60 (the C in the middle), "F#3" -> 54; null when it is not a note name */
export function pitchOf(s) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
  return m ? (+m[3] + 1) * 12 + STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) : null;
}
export const pitchName = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
const meterOf = song => { const m = /^(\d+)\/(\d+)$/.exec((song && song.meter) || "4/4"); return { beat: PPQ * 4 / +m[2], bar: PPQ * 4 / +m[2] * +m[1] }; };
/** "2.3" (bar 2, beat 3) or "2.3.4" (…its fourth sixteenth) -> ticks from the start; null when it is not a place */
export function tickOf(s, song) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(s)), { beat, bar } = meterOf(song);
  if (!m || +m[1] < 1 || +m[2] < 1 || (+m[2] - 1) * beat >= bar || (m[3] !== undefined && (+m[3] < 1 || (+m[3] - 1) * SIXTEENTH >= beat))) return null;
  return (+m[1] - 1) * bar + (+m[2] - 1) * beat + (m[3] ? (+m[3] - 1) * SIXTEENTH : 0);
}
export function placeName(tick, song) {
  const { beat, bar } = meterOf(song), t = Math.max(0, tick), b = Math.floor(t / bar), q = Math.floor((t - b * bar) / beat), rest = t - b * bar - q * beat;
  const six = Math.floor(rest / SIXTEENTH), over = Math.round(rest - six * SIXTEENTH);
  return `${b + 1}.${q + 1}${six || over ? "." + (six + 1) : ""}${over ? "+" + over : ""}`;
}
/** "1/4" -> 480, "1/8." (dotted) -> 360; null when it is not a length */
export function lengthOf(s) { const m = /^1\/(1|2|4|8|16|32)(\.?)$/.exec(String(s)); return m ? PPQ * 4 / +m[1] * (m[2] ? 1.5 : 1) : null; }
export function lengthName(d) {
  for (const n of [1, 2, 4, 8, 16, 32]) for (const dot of ["", "."]) if (lengthOf(`1/${n}${dot}`) === d) return `1/${n}${dot}`;
  return `${d} ticks`;
}
/** "2.1 E4" -> {t, p} */
export function cellOf(s, song) { const [a, b, more] = String(s).split(" "); const t = tickOf(a, song), p = pitchOf(b || ""); return t === null || p === null || more !== undefined ? null : { t, p }; }
/** "2.1 E4 1/4" -> {t, p, d} */
export function noteOf(s, song) { const w = String(s).split(" "), c = cellOf(w.slice(0, 2).join(" "), song), d = lengthOf(w[2]); return c && d !== null && w.length === 3 ? { ...c, d } : null; }
const byTime = (a, b) => a.t - b.t || a.p - b.p || (a.d || 0) - (b.d || 0);
const listOf = (s, one, song) => { const all = String(s).split(",").map(x => one(x.trim(), song)); return all.every(Boolean) ? all.sort(byTime) : null; };
export const cellName = (c, song) => `${placeName(c.t, song)} ${pitchName(c.p)}`;
export const noteName = (n, song) => `${cellName(n, song)} ${lengthName(n.d)}`;
export const songNotes = song => song.notes.map(n => noteOf(n, song)).sort(byTime);

// ---------------------------------------------------------------- state words: what a test may ask an app
// kind: how the driver gives the value (canonical), how it is written in a test, and which comparisons make sense.
//   place: ticks. span: {a, b} ticks or null. notes: [{t, p, d}]. cells: [{t, p}]. count: a number. length: ticks. a list: one of those words.
const YES = ["yes", "no"], ON = ["on", "off"];
export const WORDS = {
  song: "text", playing: YES, position: "place", metronome: ON, loop: "span", looping: YES, notes: "count", "note list": "notes",
  selected: "cells", tool: ["select", "pencil", "erase", "none"], "note value": "length", "can undo": YES, "can redo": YES,
  panel: ["none", "file menu", "open", "metronome", "settings", "help"], "audible notes": "count", exported: ["none", "midi", "wav", "pdf"], "exported note list": "notes",
};
const OPS = { place: ["past", "before", "between"], span: ["="], count: ["="], length: ["="], text: ["="], notes: ["=", "has", "lacks"], cells: ["=", "has", "lacks"] };
const opsOf = word => Array.isArray(WORDS[word]) ? ["="] : OPS[WORDS[word]];

/** what a test wrote -> the canonical value to compare with; undefined when it is not written right */
export function wanted(word, op, v, song) {
  const kind = WORDS[word], bad = x => x === null ? undefined : x;
  if (Array.isArray(kind)) return kind.includes(v) ? v : undefined;
  if (v === "seed" && kind === "notes") return song ? songNotes(song) : [];
  if (v === "seed" && kind === "count") return song ? song.notes.length : 0;
  if (kind === "text") return typeof v === "string" && v ? v : undefined;
  if (kind === "count") return Number.isInteger(v) && v >= 0 ? v : undefined;
  if (kind === "length") return bad(lengthOf(v));
  if (kind === "place") {
    if (op !== "between") return bad(tickOf(v, song));
    const ends = Array.isArray(v) && v.length === 2 ? v.map(x => tickOf(x, song)) : [null];
    return ends.every(x => x !== null) && ends[0] < ends[1] ? ends : undefined;
  }
  if (kind === "span") {
    if (v === "none") return null;
    const ends = String(v).split("-").map(x => tickOf(x, song));
    return ends.length === 2 && ends.every(x => x !== null) && ends[0] < ends[1] ? { a: ends[0], b: ends[1] } : undefined;
  }
  if (v === "none") return [];
  return bad(listOf(v, kind === "notes" ? noteOf : cellOf, song));
}
/** does the app's value answer the test? Playhead and loop times may be a sixteenth off (the iPad gives seconds to two
 *  decimals, and the playhead wraps); notes are compared exactly. */
export function holds(word, actual, op, v, song) {
  const want = wanted(word, op, v, song), kind = WORDS[word], near = (a, b) => Math.abs(a - b) <= SIXTEENTH;
  if (want === undefined) throw new Error(`"${word}" cannot be compared with ${JSON.stringify(v)}`);
  if (kind === "place") return op === "past" ? actual > want : op === "before" ? actual < want : actual >= want[0] - SIXTEENTH && actual <= want[1] + SIXTEENTH;
  if (kind === "span") return want === null || actual === null ? want === actual : near(actual.a, want.a) && near(actual.b, want.b);
  if (kind === "notes" || kind === "cells") {
    const key = n => kind === "notes" ? `${n.t}:${n.p}:${n.d}` : `${n.t}:${n.p}`, have = actual.map(key).sort(), need = want.map(key).sort();
    if (op === "=") return have.join() === need.join();
    return op === "has" ? need.every(k => have.includes(k)) : need.every(k => !have.includes(k));
  }
  return actual === want;
}
/** the app's value in the words a test uses */
export function say(word, v, song) {
  const kind = WORDS[word];
  if (kind === "place") return placeName(v, song);
  if (kind === "span") return v ? `${placeName(v.a, song)}-${placeName(v.b, song)}` : "none";
  if (kind === "notes" || kind === "cells") return v.slice().sort(byTime).map(n => (kind === "notes" ? noteName : cellName)(n, song)).join(", ") || "none";
  return kind === "length" ? lengthName(v) : String(v);
}

// ---------------------------------------------------------------- controls
/** "Row" or "Row > part" -> {row, part}, or {error} */
export function findControl(list, name) {
  let row = list.rows.find(r => r.name === name), part = null;
  if (!row) {
    const at = String(name).lastIndexOf(" > ");
    row = at > 0 ? list.rows.find(r => r.name === name.slice(0, at)) : null;
    if (!row) return { error: `no row named "${at > 0 ? name.slice(0, at) : name}"` };
    part = name.slice(at + 3);
    if (!row.parts || !row.parts[part]) return { error: `row "${row.name}" has no part "${part}"${row.parts ? ` (it has ${Object.keys(row.parts).join(", ")})` : ""}: add it to the row's parts` };
  }
  if (row.state !== "both") return { error: `row "${row.name}" is ${row.state}, so a test for both versions cannot use it` };
  if (!part && ((row.web ?? []).length !== 1 || (row.ipad ?? []).length !== 1)) return { error: `row "${row.name}" is more than one control (or has no id on one side): name one, as "${row.name} > part"` };
  return { row, part };
}
/** the control's own name on one side: an id, or {in, attr, value} for one with no id inside a container that has one (web) */
export function controlOn(list, name, side) {
  const c = findControl(list, name);
  if (c.error) throw new Error(c.error);
  return c.part ? c.row.parts[c.part][side] : c.row[side][0];
}

// ---------------------------------------------------------------- steps
const isPlace = (v, s) => tickOf(v, s) !== null || `"${v}" is not a place (bar.beat, like 2.1)`;
const isCell = (v, s) => !!cellOf(v, s) || `"${v}" is not a place on the roll (like 2.1 E4)`;
const isLength = v => lengthOf(v) !== null || `"${v}" is not a length (like 1/4, or 1/8. for dotted)`;
const isText = v => (typeof v === "string" && v.length > 0) || "a text is missing";
const isSecs = v => (typeof v === "number" && v > 0 && v <= 30) || `${JSON.stringify(v)} is not a number of seconds from 0 to 30`;
const isTo = v => v === "to" || `the word "to" goes before where it ends`;
const isArgs = v => (v !== null && typeof v === "object" && !Array.isArray(v)) || "an action's arguments are an object";
const CONTROL = "control", CLAIM = "claim";
/** every step: what follows its name, how it reads, and whether it does something (does), checks something (looks) or only sets up */
export const STEPS = {
  tap: { args: [CONTROL], does: true, say: a => `Tap  ${a[0]}.` },
  hold: { args: [CONTROL], does: true, say: a => `Press and hold  ${a[0]}.` },
  type: { args: [CONTROL, isText], does: true, say: a => `Type "${a[1]}" in  ${a[0]}.` },
  choose: { args: [CONTROL, isText], does: true, say: a => `Pick "${a[1]}" from  ${a[0]}.` },
  "tap-roll": { args: [isCell], does: true, say: a => `Tap the roll at ${a[0]}.` },
  "hold-note": { args: [isCell], does: true, say: a => `Press the note ${a[0]} and keep the finger still until its menu opens.` },
  grab: { args: [isCell, isTo, isCell], does: true, say: a => `Grab the note ${a[0]} and drag it to ${a[2]}.` },
  stretch: { args: [isCell, isTo, isLength], does: true, say: a => `Drag the right edge of the note ${a[0]} until it is ${a[2]} long.` },
  "tap-ruler": { args: [isPlace], does: true, say: a => `Tap the ruler at ${a[0]}.` },
  "double-tap-ruler": { args: [isPlace], does: true, say: a => `Tap the ruler twice, quickly, at ${a[0]}.` },
  "drag-ruler": { args: [isPlace, isPlace], does: true, say: a => `Drag along the ruler from ${a[0]} to ${a[1]}.` },
  act: { args: [isText, isArgs], say: a => `Set up: run the action ${a[0]} ${JSON.stringify(a[1])}.` },
  expect: { args: [CLAIM], looks: true, say: a => `${claim(a)}.` },
  until: { args: [CLAIM, isSecs], looks: true, say: a => `within ${a[3]} seconds  ${claim(a)}.` },
  stays: { args: [CLAIM, isSecs], looks: true, say: a => `for ${a[3]} seconds  ${claim(a)}.` },
  shows: { args: [CONTROL], looks: true, say: a => `${a[0]}  is on screen.` },
  hides: { args: [CONTROL], looks: true, say: a => `${a[0]}  is not on screen.` },
  enabled: { args: [CONTROL], looks: true, say: a => `${a[0]}  can be tapped.` },
  disabled: { args: [CONTROL], looks: true, say: a => `${a[0]}  is greyed out.` },
  label: { args: [CONTROL, isText], looks: true, say: a => `${a[0]}  says "${a[1]}".` },
};
const OPWORDS = { "=": "is", has: "has", lacks: "does not have", past: "is past", before: "is before", between: "is between" };
const claim = ([word, op, v]) => `${word}  ${OPWORDS[op]}  ${v === "seed" ? "what the song file says" : Array.isArray(v) ? v.join(" and ") : v}`;

/** what is wrong with one step, in plain words (empty = nothing) */
export function lintStep(step, list, songs, song) {
  if (!Array.isArray(step) || !STEPS[step[0]]) return [`no step named "${Array.isArray(step) ? step[0] : step}" (there are: ${Object.keys(STEPS).join(", ")})`];
  const bad = [], a = step.slice(1);
  let i = 0;
  for (const need of STEPS[step[0]].args) {
    if (need === CONTROL) { const c = findControl(list, a[i++]); if (c.error) bad.push(c.error); }
    else if (need === CLAIM) {
      const [word, op, v] = a.slice(i, i += 3);
      if (!Object.hasOwn(WORDS, word)) bad.push(`no state word "${word}" (there are: ${Object.keys(WORDS).join(", ")})`);
      else if (!opsOf(word).includes(op)) bad.push(`"${word}" cannot be checked with "${op}" (only ${opsOf(word).join(", ")})`);
      else if (wanted(word, op, v, song) === undefined) bad.push(`${JSON.stringify(v)} is not a value "${word}" can have`);
      else if (word === "song" && !songs.has(v)) bad.push(`no song "${v}" in ${SONGS}`);
    } else { const r = need(a[i++], song); if (r !== true) bad.push(r); }
  }
  if (a.length !== i) bad.push(`it takes ${i} value(s) after its name, not ${a.length}`);
  if (step[0] === "choose" && a[0] === "File menu: Open" && !songs.has(a[1])) bad.push(`no song "${a[1]}" in ${SONGS}`);
  return bad;
}
const isDate = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
export function lintTest(id, t, list, songs) {
  const bad = [], at = `test ${id}`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) bad.push(`${at}: a test's file name is small letters, numbers and dashes`);
  if (!t || typeof t !== "object" || Array.isArray(t)) return [`${at}: it is not a test`];
  for (const k of Object.keys(t)) if (!["name", "song", "fails", "steps"].includes(k)) bad.push(`${at}: "${k}" is not part of a test`);
  if (typeof t.name !== "string" || !t.name) bad.push(`${at}: needs a name`);
  const names = [t.song].flat();
  for (const n of names) if (!songs.has(n)) bad.push(`${at}: no song "${n}" in ${SONGS}`);
  if (!Array.isArray(t.steps) || !t.steps.length) return [...bad, `${at}: needs steps`];
  t.steps.forEach((s, i) => { for (const b of lintStep(s, list, songs, songs.get(names[0]))) bad.push(`${at}, step ${i + 1}: ${b}`); });
  if (!t.steps.some(s => STEPS[s[0]]?.does)) bad.push(`${at}: it never taps, drags or types anything`);
  if (!t.steps.some(s => STEPS[s[0]]?.looks)) bad.push(`${at}: it never checks anything`);
  for (const [side, f] of Object.entries(t.fails ?? {})) {
    if (!SIDES[side]) { bad.push(`${at}: fails names "${side}", not web or ipad`); continue; }
    if (!f || !Number.isInteger(f.todo) || f.todo < 1) bad.push(`${at}: marked as failing on the ${SIDES[side]} with no to-do number (todo)`);
    if (!f || !isDate(f.since)) bad.push(`${at}: marked as failing on the ${SIDES[side]} with no date (since, like 2026-12-24)`);
    if (!f || typeof f.why !== "string" || !f.why) bad.push(`${at}: marked as failing on the ${SIDES[side]} with no reason (why)`);
  }
  return bad;
}
export function lintSong(id, s) {
  const bad = [], at = `song ${id}`;
  if (!s || s.name !== id) return [`${at}: its name must be the file's name`];
  if (!(s.tempo > 0)) bad.push(`${at}: needs a tempo`);
  if (!/^\d+\/(1|2|4|8|16)$/.test(s.meter || "")) return [...bad, `${at}: needs a meter like 4/4`];
  if (!Number.isInteger(s.bars) || s.bars < 1) bad.push(`${at}: needs a number of bars`);
  if (!Array.isArray(s.notes) || s.notes.length > 64) return [...bad, `${at}: needs notes, 64 or fewer`];
  for (const n of s.notes) { const x = noteOf(n, s); if (!x) bad.push(`${at}: "${n}" is not a note (like 1.1 C4 1/4)`); else if (x.t + x.d > s.bars * meterOf(s).bar) bad.push(`${at}: "${n}" ends after the last bar`); }
  return bad;
}

// ---------------------------------------------------------------- a seed song as a .mid
const vlq = n => { const b = [n & 127]; while ((n >>= 7) > 0) b.unshift((n & 127) | 128); return b; };
const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255], ascii = s => [...Buffer.from(s, "latin1")];
const meta = (type, bytes) => [0xFF, type, ...vlq(bytes.length), ...bytes];
/** one tempo and meter track that lasts the song's bars, then the three tracks New song makes. keep:1 is both versions'
 *  own mark for a track that holds no notes yet; without it their readers drop the track */
export function writeSongMid(song) {
  const [num, den] = song.meter.split("/").map(Number), end = song.bars * meterOf(song).bar;
  const chunk = evs => { let last = 0; const body = evs.sort((a, b) => a[0] - b[0] || a[1] - b[1]).flatMap(([t, , d]) => { const out = [...vlq(t - last), ...d]; last = t; return out; }); return [...ascii("MTrk"), ...u32(body.length), ...body]; };
  const eot = t => [t, 9, meta(0x2F, [])];
  const chunks = [chunk([[0, 0, meta(0x51, u32(Math.round(60e6 / song.tempo)).slice(1))], [0, 1, meta(0x58, [num, Math.log2(den), 24, 8])], eot(end)])];
  TRACKS.forEach((name, ti) => {
    const notes = ti === 0 ? songNotes(song) : [], evs = [[0, -2, meta(0x03, ascii(name))]];
    if (!notes.length) evs.push([0, -1, meta(0x01, ascii("keep:1"))]);
    for (const n of notes) evs.push([n.t, 1, [0x90 | ti, n.p, 80]], [n.t + n.d, 0, [0x80 | ti, n.p, 64]]);
    chunks.push(chunk([...evs, eot(notes.length ? Math.max(...notes.map(n => n.t + n.d)) : 0)]));
  });
  return Uint8Array.from([...ascii("MThd"), ...u32(6), 0, 1, 0, chunks.length, PPQ >> 8, PPQ & 255, ...chunks.flat()]);
}
/** the notes of a .mid, in this file's ticks (480 to a quarter): [{t, p, d}] in order of time then pitch */
export function readMidNotes(bytes) {
  const b = Uint8Array.from(bytes), str = i => String.fromCharCode(...b.slice(i, i + 4)), len = i => b[i] * 2 ** 24 + (b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]);
  if (str(0) !== "MThd") throw new Error("not a MIDI file");
  const ppq = b[12] << 8 | b[13], out = [];
  for (let at = 8 + len(4); at + 8 <= b.length; at += 8 + len(at + 4)) {
    if (str(at) !== "MTrk") continue;
    const end = at + 8 + len(at + 4), on = new Map();
    let i = at + 8, t = 0, status = 0;
    const num = () => { let n = 0, c; do { c = b[i++]; n = n << 7 | c & 127; } while (c & 128); return n; };
    while (i < end) {
      t += num();
      if (b[i] & 128) status = b[i++];
      if (status === 0xFF) { i++; const n = num(); i += n; continue; }
      if (status === 0xF0 || status === 0xF7) { const n = num(); i += n; continue; }
      const kind = status >> 4, p = b[i], v = b[i + 1], key = (status & 15) + ":" + p;
      i += kind === 0xC || kind === 0xD ? 1 : 2;
      if (kind === 9 && v > 0) { if (!on.has(key)) on.set(key, []); on.get(key).push(t); }
      else if ((kind === 8 || kind === 9) && on.get(key)?.length) { const t0 = on.get(key).shift(); out.push({ t: t0 * PPQ / ppq, p, d: (t - t0) * PPQ / ppq }); }
    }
  }
  return out.sort(byTime);
}

// ---------------------------------------------------------------- the made pages
export function testsPage(tests) {
  const out = ["# The shared tests", "", "Made by `node tools/shared-tests.mjs make` from the files in `parity/tests`. Do not edit this page.", "",
    `${tests.size} tests that the web version and the iPad app must both pass. No test plays a sound: a test checks what the app would play and the file it exports.`,
    "The web's are played without a browser, so its answers about what is on screen, hidden or written on a button come from the page's markup and the app's own changes to it, not from a drawn page."];
  for (const [id, t] of tests) {
    const names = [t.song].flat(), lines = [];
    let n = 0;
    for (const s of t.steps) {
      const d = STEPS[s[0]], text = d.say(s.slice(1));
      if (d.looks) lines.push(n ? `   - Then  ${text}` : `- At the start  ${text}`); else lines.push(...(!n && lines.length ? [""] : []), `${++n}. ${text}`);
    }
    out.push("", `## ${t.name}`, "", `\`${id}\``, "", `Start from the song "${names[0]}".${names.length > 1 ? ` Also there: ${names.slice(1).map(x => `"${x}"`).join(", ")}.` : ""}`, "", ...lines);
    for (const [side, f] of Object.entries(t.fails ?? {})) out.push("", `Known to fail on the ${SIDES[side]} since ${f.since}, to-do #${f.todo}: ${f.why}.`);
  }
  return out.join("\n") + "\n";
}
/** every known failure, oldest first */
export const failures = tests => [...tests].flatMap(([id, t]) => Object.entries(t.fails ?? {}).map(([side, f]) => ({ id, side, name: t.name, ...f })))
  .sort((a, b) => a.since < b.since ? -1 : a.since > b.since ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : a.side < b.side ? -1 : 1);
export function failingPage(tests) {
  const all = failures(tests), rows = all.map(f => `| ${SIDES[f.side]} | ${f.name} (\`${f.id}\`) | #${f.todo} | ${f.since} | ${f.why.replace(/\|/g, "\\|")} |`);
  return ["# Shared tests a version is known to fail", "", "Made by `node tools/shared-tests.mjs make` from the `fails` marks in `parity/tests`. Do not edit this page.",
    "A marked test still runs. When it passes, the run fails until the mark is taken out, so a mark cannot outlive its bug.", "",
    ...(rows.length ? ["| Version | Test | To-do | Since | Why |", "|---|---|---|---|---|", ...rows] : ["None."])].join("\n") + "\n";
}

// ---------------------------------------------------------------- reading a repo
const readJson = (file, bad) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { bad.push(`${path.basename(file)} is not JSON: ${e.message}`); return null; } };
const folder = (root, dir, bad) => {
  const d = path.join(root, dir), names = existsSync(d) ? readdirSync(d).filter(f => f.endsWith(".json")).sort() : [];
  return new Map(names.map(f => [f.slice(0, -5), readJson(path.join(d, f), bad)]).filter(([, v]) => v !== null));
};
export function load(root) {
  const bad = [], list = readJson(path.join(root, LIST), bad) ?? { rows: [] };
  return { list, tests: folder(root, TESTS, bad), songs: folder(root, SONGS, bad), bad };
}
/** the names of the rows a set of tests uses */
export function rowsNamed(list, tests) {
  const out = new Set();
  for (const [, t] of tests) for (const s of t.steps ?? []) if (STEPS[s[0]]?.args[0] === CONTROL) { const c = findControl(list, s[1]); if (c.row) out.add(c.row.name); }
  return out;
}
/** rows that are the same in both versions and that no test names */
export const untested = (list, tests) => { const named = rowsNamed(list, tests); return list.rows.filter(r => r.state === "both" && !r.differs && !named.has(r.name)); };
/** the iPad's test class: one line per shared test, so -only-testing: can name one (Tests/UI/SharedDriver.swift plays it) */
export const swiftTests = tests => ["// Made by `node tools/shared-tests.mjs make` from the files in parity/tests. Do not edit this file.", "", "/// The shared tests (parity/TESTS.md), one method each; SharedDriver plays them.",
  "final class SharedUITests: SharedDriver {", ...[...tests.keys()].map(id => `    func ${swiftName(id)}() throws { try play("${id}") }`), "}"].join("\n") + "\n";
const made = (root, tests, songs) => [...(detectSide(root) === "ipad" && existsSync(path.join(root, DRIVER.ipad)) ? [[IPAD_TESTS, swiftTests(tests)]] : []), [TESTS_MD, testsPage(tests)], [FAILING_MD, failingPage(tests)], ...[...songs].map(([id, s]) => [`${SONGS}/${id}.mid`, Buffer.from(writeSongMid(s))])];

const IPAD_TESTS = "Tests/UI/SharedUITests.swift", DRIVER = { web: "tests/shared/driver.mjs", ipad: "Tests/UI/SharedDriver.swift" }, WEB_CANNOT = "tests/shared/vm-cannot.json", WEB_PAGE_DRIVER = "tests/e2e/shared.spec.mjs";
export function check(root, { other } = {}) {
  const side = detectSide(root), { list, tests, songs, bad } = load(root);
  if (!tests.size) bad.push(`no tests in ${TESTS}`);
  for (const [id, s] of songs) bad.push(...lintSong(id, s));
  const songsOk = !bad.length;
  if (songsOk) for (const [id, t] of tests) bad.push(...lintTest(id, t, list, songs));
  const ok = songsOk && !bad.length, loose = ok ? untested(list, tests).length : 0;
  if (ok) {
    for (const [file, want] of made(root, tests, songs)) {
      const f = path.join(root, file);
      if (!existsSync(f) || !readFileSync(f).equals(Buffer.from(want))) bad.push(`${file} is out of date: run node tools/shared-tests.mjs make`);
    }
    for (const f of existsSync(path.join(root, SONGS)) ? readdirSync(path.join(root, SONGS)).filter(x => x.endsWith(".mid")) : []) if (!songs.has(f.slice(0, -4))) bad.push(`${SONGS}/${f} has no ${f.slice(0, -4)}.json beside it: delete it`);
    if (!Number.isInteger(list.untestedMax)) bad.push(`${LIST} needs untestedMax: the most rows in both versions that no test names`);
    else if (loose > list.untestedMax) bad.push(`${loose} rows are in both versions and no test names them, the list allows ${list.untestedMax}. Write a test in ${TESTS} that uses the new one; never raise the number.`);
  }
  const cannot = existsSync(path.join(root, WEB_CANNOT)) ? readJson(path.join(root, WEB_CANNOT), bad) ?? {} : {};
  if (side === "web") for (const [id, c] of Object.entries(cannot)) {
    if (!tests.has(id)) bad.push(`${WEB_CANNOT} names "${id}", which is not a test`);
    else if (!c || !c.why) bad.push(`${WEB_CANNOT}: "${id}" needs a reason (why)`);
    else if (!existsSync(path.join(root, WEB_PAGE_DRIVER)) && c.until !== "part 6") bad.push(`${WEB_CANNOT}: "${id}" cannot run without a browser and there is no browser driver yet, so nothing plays it on the web`);
  }
  const driver = path.join(root, DRIVER[side] ?? ""), driven = !!side && existsSync(driver);
  if (driven && /\baudible\s*=\s*true/.test(readFileSync(driver, "utf8"))) bad.push(`${DRIVER[side]} turns the sound on: a shared test never makes a sound`);
  const twin = other === undefined ? findOther(root, side) : other;
  if (twin) bad.push(...compareCopies(root, twin));
  return { side, bad, list, tests, songs, untested: loose, driven, cannot: Object.keys(cannot), twin };
}
export function make(root) {
  const { tests, songs, list, bad } = load(root);
  for (const [id, s] of songs) bad.push(...lintSong(id, s));
  if (!bad.length) for (const [id, t] of tests) bad.push(...lintTest(id, t, list, songs));
  if (bad.length) return { bad, wrote: [] };
  const wrote = [];
  for (const [file, want] of made(root, tests, songs)) {
    const f = path.join(root, file), now = Buffer.from(want);
    if (!existsSync(f) || !readFileSync(f).equals(now)) { writeFileSync(f, now); wrote.push(file); }
  }
  return { bad, wrote };
}

// ---------------------------------------------------------------- a change people can see needs its row and its test
export const APP_CODE = { web: [/^src\//, /^css\//, /^index\.html$/], ipad: [/^Sources\//] };
/** a line of a commit message: "Parity: same - <reason>" says the change looks the same to people */
export const saysSame = msg => /^Parity:\s*same\s*[-–—:]\s*\S/im.test(msg);
const VENDOR = /^(AI: vendor claude-bridge|AI library sync: claude-bridge)\b/; // the bridge's change, not this app's (as in changelog-check.mjs)

/** what is wrong between two lists: before (null: no list then) and after. `named`: the rows the tests use now */
export function judgeRows(before, after, named) {
  const bad = [];
  if (!before) return bad;
  const had = { web: new Set(), ipad: new Set() }, names = new Set(before.rows.map(r => r.name));
  // an id that was in any row before (an unsorted one too) is a control people already had: moving it to a better row is not a new control
  for (const r of before.rows) for (const side of ["web", "ipad"]) for (const id of r[side] ?? []) had[side].add(id);
  // a control with no id is new only when its file now draws more controls than before
  const more = w => { const f = w.file.replace(/^Sources\//, ""), n = l => Math.max(0, ...["web", "ipad"].map(s => l.counts?.[s]?.[f] ?? 0)); return n(after) > n(before); };
  for (const r of after.rows) {
    const ids = ["web", "ipad"].flatMap(side => (r[side] ?? []).filter(id => !had[side].has(id)));
    const fresh = ids.length > 0 || (!names.has(r.name) && !(r.web ?? []).length && !(r.ipad ?? []).length && Object.values(r.where ?? {}).some(more));
    if (!fresh) continue;
    const what = `row "${r.name}"${ids.length ? ` (new: ${ids.join(", ")})` : ""}`;
    if (r.state === "both" && !named.has(r.name)) bad.push(`${what} is a new or changed control in both versions and no shared test uses it. Write one in ${TESTS}, or add a step to one that is there, then run: node tools/shared-tests.mjs make`);
    if (r.state === "web-only" && !(r.right === "by-design" && (r.note || r.differs || r.why))) bad.push(`${what} is new on the web and the iPad does not have it. The web gets nothing the iPad lacks: build it on the iPad too, or give the row right: "by-design" and a note that says why.`);
  }
  if (Number.isInteger(before.untestedMax) && after.untestedMax > before.untestedMax) bad.push(`untestedMax went up from ${before.untestedMax} to ${after.untestedMax}: it may only go down. Write the test instead.`);
  return bad;
}
const gitIn = root => (...a) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).trim();
export function checkRange(root, range, side = detectSide(root)) {
  const git = gitIn(root), ok = (...a) => { try { return git(...a); } catch { return null; } };
  const [a, b = "HEAD"] = String(range || "").split("..");
  const head = ok("rev-parse", "--verify", `${b || "HEAD"}^{commit}`);
  if (!head) return [`cannot find the commit ${b}`];
  // where the branch left the main line, so another change merged meanwhile is not blamed on this one
  const base = a && !/^0+$/.test(a) ? ok("merge-base", a, head) : null;
  if (!base) return [`cannot find where ${a || "(nothing)"} and ${head.slice(0, 8)} meet: fetch the whole history, or give --range <base>..<head>`];
  const listAt = sha => { const s = ok("show", `${sha}:${LIST}`); try { return s ? JSON.parse(s) : null; } catch { return null; } };
  const after = listAt(head);
  if (!after) return [`${LIST} is missing or broken at ${head.slice(0, 8)}`];
  const bad = judgeRows(listAt(base), after, rowsNamed(after, load(root).tests));
  const shas = git("rev-list", "--no-merges", `${base}..${head}`).split("\n").filter(Boolean);
  const touched = new Set((ok("diff", "--name-only", base, head) || "").split("\n").filter(Boolean)), app = new Set();
  let same = false;
  for (const sha of shas) {
    const msg = git("log", "-1", "--format=%B", sha);
    if (saysSame(msg)) same = true;
    if (VENDOR.test(msg)) continue;
    for (const f of git("diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha).split("\n")) if (touched.has(f) && APP_CODE[side].some(re => re.test(f))) app.add(f);
  }
  if (app.size && !same && ![...touched].some(f => f.startsWith("parity/"))) {
    const some = [...app].sort();
    bad.push(`the app's code changed (${some.slice(0, 4).join(", ")}${some.length > 4 ? ` and ${some.length - 4} more` : ""}) and nothing in parity/ did. If people can see or feel the change, change its row in ${LIST} and its test in ${TESTS}. If they cannot, put this line in a commit message: Parity: same - <why it looks the same>`);
  }
  return bad;
}
/** the tests that use a row the change since `base` touched: the row itself, the test, or a line of code naming the row's control */
export function touchedTests(root, base, side = detectSide(root)) {
  const git = gitIn(root), { list, tests } = load(root), from = git("merge-base", base, "HEAD");
  let old = null;
  try { old = JSON.parse(git("show", `${from}:${LIST}`)); } catch { /* no list then: every row is new */ }
  const was = new Map((old?.rows ?? []).map(r => [r.name, JSON.stringify(r)])), files = git("diff", "--name-only", from).split("\n");
  const lines = git("diff", "-U0", from, "--", ...(side === "web" ? ["src", "css", "index.html"] : ["Sources"])).split("\n").filter(l => /^[+-](?![+-]{2} )/.test(l)).join("\n");
  const idsOf = v => typeof v === "string" ? [v] : v ? [v.in] : [];
  const hit = r => was.get(r.name) !== JSON.stringify(r) || [...(r[side] ?? []), ...Object.values(r.parts ?? {}).flatMap(p => idsOf(p[side]))].some(id => lines.includes(`"${id}"`) || lines.includes(`#${id}`));
  const rows = new Set(list.rows.filter(hit).map(r => r.name));
  return [...tests.keys()].filter(id => files.includes(`${TESTS}/${id}.json`) || [...rowsNamed(list, new Map([[id, tests.get(id)]]))].some(n => rows.has(n)));
}
export const swiftName = id => "test_" + id.replace(/-/g, "_");
export const runCommand = (side, ids) => !ids.length ? "" : side === "web" ? "node tools/run-tests.mjs shared" : `tools/test.sh ui ${ids.map(id => `-only-testing:NightRollNativeUITests/SharedUITests/${swiftName(id)}`).join(" ")}`;

const isMain = () => { try { return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]); } catch { return false; } };
if (isMain()) {
  const args = process.argv.slice(2), root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), cmd = args[0] ?? "check";
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? "" : undefined; };
  const stop = (what, bad) => { console.error(`✖ shared tests: ${what}`); for (const b of bad.slice(0, 40)) console.error("  - " + b); if (bad.length > 40) console.error(`  … and ${bad.length - 40} more`); process.exit(1); };
  if (cmd === "make") {
    const r = make(root);
    if (r.bad.length) stop("nothing was made, fix these first:", r.bad);
    console.log(r.wrote.length ? "made " + r.wrote.join(", ") : "everything was up to date");
  } else if (cmd === "failing") {
    const all = failures(load(root).tests);
    console.log(all.length ? all.map(f => `${f.since}  #${f.todo}  ${SIDES[f.side]}: ${f.name} (${f.id}). ${f.why}`).join("\n") : "no shared test is known to fail");
  } else if (cmd === "touched") {
    if (!args[1]) stop("say since when:", ["node tools/shared-tests.mjs touched origin/main"]);
    const side = detectSide(root), ids = touchedTests(root, args[1], side);
    console.log(ids.length ? `# ${ids.join(", ")}\n${runCommand(side, ids)}` : "# no shared test uses what this change touches");
  } else if (cmd === "check") {
    const range = flag("--range"), r = check(root, { other: flag("--other") }), bad = [...r.bad, ...(range !== undefined ? checkRange(root, range, r.side) : [])];
    if (bad.length) stop(`${bad.length} thing(s) to fix:`, bad);
    const known = failures(r.tests).filter(f => f.side === r.side), waits = r.driven ? r.cannot : [...r.tests.keys()];
    console.log(`shared tests (${r.side}): ${r.tests.size} tests, ${r.songs.size} songs, all well written. ${known.length} known to fail here${known.length ? ` (${known.map(f => "#" + f.todo).join(", ")})` : ""}. ` +
      `${waits.length ? `No driver runs ${waits.length} of them here yet. ` : ""}${r.untested} rows in both versions have no test (the list allows ${r.list.untestedMax}${r.untested < r.list.untestedMax ? `: lower untestedMax to ${r.untested}` : ""}).`);
  } else stop(`no command "${cmd}"`, ["check, make, failing, touched <base>"]);
}
