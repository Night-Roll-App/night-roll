import { eraWord } from "./eras.js";
import { beatsPerBarEff } from "./grid.js";
import { S } from "../state.js";
import { fileKey } from "../midi/parse.js";
import { keyNameToSf } from "../theory/key.js";
import { romanPretty } from "../theory/chords.js";
import { beatTicks } from "./grid.js";
import { beatsPerBarDisp } from "./grid.js";
import { snapBeat } from "./grid.js";
import { pickupTicks, frameBQ, hasEnd } from "./grid.js";
import { effTs } from "./grid.js";
import { ownBeatGrid, anchorTick, annoTicks, ownBeatGridFor, noteEdgeTick, shownFirstBar, shownTempoText } from "./grid.js";
import { tombKeyFor, tombstone } from "./edits.js";
import { noteIdentity } from "./edits.js";
import { retireEdited } from "./edits.js";
import { saveLocalNotes } from "./edits.js";
import { LINK_SONGS } from "../platform/base.js";
import { readData, folderActive } from "../platform/folder.js";
import { setAnchorBQ } from "../hooks.js";
import { appMode } from "../platform/mode.js";
import { songLS } from "../platform/songstore.js";

// ---------------------------------------------------------------- rollnotes
export function barTicks() { return beatsPerBarEff() * S.song.ppq; }
export function applyChop(cStart, cEnd) { // docs/split-plan.md §4 step 1 deviation: params
  // were named S/E pre-split, a coincidental collision with the state
  // container's name promote-state.mjs introduces — renamed here (pure local
  // rename, no behavior change) so `S.song`/`S.appliedChop`/etc. below
  // resolve to the real state object instead of being shadowed by this
  // function's own parameter. See "Deviations (1)" in docs/split-plan.md.
  if (!S.song || !S.song.rawNotes) return false;
  const sig = cStart + ":" + (cEnd === null ? "" : cEnd);
  if (S.appliedChop === sig) return false;
  if (S.cmp && S.cmp.showing === "repo") return false; // comparing: the roll is the published copy; carve once his version is back
  const uncarved = S.appliedChop === null;
  // the uncarved view IS the whole song, and an edit made before loadNotes
  // finished lives only there (syncRawNotes can't reach it: nothing carries
  // ri yet) — it becomes rawNotes, view index = raw index (data-safety H4)
  if (uncarved) S.song.rawNotes = S.song.tracks.map(tr => tr.notes.map((n, ri) => { n.ri = ri; return rawTwin(n, n.t, n.d, tr); }));
  syncRawNotes(); // the old view's edits go back first, or the new carve drops them
  const oldViews = S.song.tracks.map(tr => tr.notes);
  S.appliedChop = sig; S.chopS = cStart; S.chopE = cEnd;
  S.song.tracks.forEach((tr, ti) => {
    let notes = S.song.rawNotes[ti].map((n, ri) => ({...n, ri})); // ri: raw index, keeps edit ids stable
    if (cStart || cEnd !== null) {
      notes = notes.filter(n => n.t + n.d > cStart && (cEnd === null || n.t < cEnd));
      for (const n of notes) {
        if (n.t < cStart) { n.d -= cStart - n.t; n.t = cStart; } // clip notes straddling the cut
        n.t -= cStart;
        if (cEnd !== null && n.t + n.d > cEnd - cStart) n.d = cEnd - cStart - n.t;
      }
    }
    tr.notes = notes;
    delete tr.kitSwapped; // fresh from rawNotes: the file's keys again; finalizeNotes swaps them back if "Not drums" still says so
  });
  remapNoteRefs(oldViews, uncarved);
  return true;
}
// A carve rebuilds every track's notes array, so a {ti, ni} kept across it
// (undo/redo entries, the selection, a record take) named whatever note now
// sits at that index — ⌘Z after a chop change hit the wrong note. Each ref
// learns its note's ri (the identity a carve keeps) and its ni follows it;
// a note outside the new window gets ni -1 (every reader skips a missing
// note) and keeps its ri, so the carve that brings it back finds it again.
// uncarved: setSong's view, not yet linked — there view index = raw index.
export function remapNoteRefs(oldViews, uncarved) {
  const where = S.song.tracks.map(tr => { const m = new Map(); tr.notes.forEach((n, ni) => m.set(n.ri, ni)); return m; });
  const fix = it => {
    if (!it || typeof it.ti !== "number" || typeof it.ni !== "number") return;
    if (it.ri === undefined) { const o = oldViews[it.ti] && oldViews[it.ti][it.ni]; it.ri = o && o.ri !== undefined ? o.ri : uncarved && o ? it.ni : undefined; }
    const ni = where[it.ti] && it.ri !== undefined ? where[it.ti].get(it.ri) : undefined;
    it.ni = ni === undefined ? -1 : ni;
  };
  const walk = e => {
    if (!e) return;
    if (e.kind === "group") { (e.entries || []).forEach(walk); return; }
    if (e.kind === "trackInsert" || e.kind === "trackRemove" || e.kind === "trackReorder" || e.kind === "anno") return;
    if (e.items) e.items.forEach(fix); else fix(e);
  };
  S.editUndo.forEach(walk); S.editRedo.forEach(walk); walk(S.editInFlight);
  S.multiSel.forEach(fix); S.multiSel = S.multiSel.filter(m => m.ni >= 0);
  S.multiSelKey = new Set(S.multiSel.map(m => m.ti + ":" + m.ni));
  if (S.selNote) { fix(S.selNote); if (S.selNote.ni < 0) S.selNote = null; }
  (S.recTake || []).forEach(fix);
}
// rawNotes is the chop's source; a re-carve (applyChop) and Save As
// (forkCurrentSong) read it, so first it takes back every edit made to the
// view since the last carve — not every edit site mirrors through ri
// (velocity lane, shapes, …), and a note pushed without addSongNote has no
// ri at all. Linked notes overwrite their twin (t/d only when they differ
// from what the carve made of it, so an untouched note straddling a cut
// isn't clipped for good); unlinked ones join raw; a raw note inside the
// window that no view note claims was spliced out of the view: gone.
export function syncRawNotes() {
  if (!S.song || !S.song.rawNotes || S.appliedChop === null) return; // setSong → first finalizeNotes (loadNotes is async): the view isn't carved yet and IS the whole song — applyChop's first run takes it into rawNotes (H4)
  if (S.cmp && S.cmp.showing === "repo") return; // comparing: the roll holds the published notes (cmpShow's clones), not his — writing them back would bury his
  const cs = S.chopS || 0, ce = S.chopE === undefined ? null : S.chopE;
  S.song.tracks.forEach((tr, ti) => {
    if (!S.song.rawNotes[ti]) { // a track with no raw list: its view is all there is
      S.song.rawNotes[ti] = tr.notes.map((n, ri) => { n.ri = ri; return rawTwin(n, n.t + cs, n.d, tr); });
      return;
    }
    const raw = S.song.rawNotes[ti], claimed = new Set();
    for (const n of tr.notes) {
      const r = n.ri !== undefined && !claimed.has(n.ri) ? raw[n.ri] : null; // a {...n} clone shares its source's ri: the first one keeps it
      if (!r) { n.ri = raw.push(rawTwin(n, n.t + cs, n.d, tr)) - 1; claimed.add(n.ri); continue; }
      claimed.add(n.ri);
      let t = r.t, d = r.d; // what applyChop made of r
      if (t < cs) { d -= cs - t; t = cs; }
      t -= cs;
      if (ce !== null && t + d > ce - cs) d = ce - cs - t;
      const same = n.t === t && n.d === d;
      const twin = rawTwin(n, same ? r.t : n.t + cs, same ? r.d : n.d, tr);
      for (const k of Object.keys(r)) delete r[k];
      Object.assign(r, twin);
    }
    raw.forEach((r, ri) => { if (!claimed.has(ri) && !r.gone && r.t + r.d > cs && (ce === null || r.t < ce)) r.gone = true; });
  });
}
// applyChop's carve, pure: the view of `notes` under a chop [cs, ce) — Compare,
// notes.txt and the saved-copies evidence carve a whole song with it
export function carveNotes(notes, cs, ce) {
  return notes.filter(n => !n.gone && n.t + n.d > cs && (ce === null || n.t < ce)).map(n => {
    let t = n.t, d = n.d;
    if (t < cs) { d -= cs - t; t = cs; }
    t -= cs;
    if (ce !== null && t + d > ce - cs) d = ce - cs - t;
    return {...n, t, d};
  });
}
export function rawTwin(n, t, d, tr) { // a view note as rawNotes keeps it: raw ticks, the file's GM key, no link, its own shape arrays
  const r = {...n, t, d, p: fileKey(tr, n)};
  delete r.ri; delete r.pKit;
  if (n.env) r.env = n.env.map(q => ({...q}));
  if (n.duties) r.duties = n.duties.map(q => ({...q}));
  return r;
}
export function notesBase() { return S.songKey ? S.songKey.replace(/\.midi?$/i, "") : null; }
// path minus extension
export function baseName() { return notesBase() ? notesBase().split("/").pop() : "notes"; }
export function notesStoreKey() { return S.songKey ? "ff1roll-notes-" + S.songKey : null; }
// .rollnotes is JSON (version 1, 2026-08-15 — see NIGHT-ROLL.md). The legacy
// text grammar parses forever: both formats reduce to the same raw shape and
// run through the SAME directive derivation, so they cannot disagree.
export function parseRollnotes(text) {
  if ((text || "").trimStart().startsWith("{")) return parseRollnotesJSON(text);
  const out = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\[\s*(\d+)(?:\.(\d+(?:\.\d+)?))?\s*(?:-\s*(\d+)(?:\.(\d+(?:\.\d+)?))?\s*)?\]/);
    if (m) {
      if (cur) out.push(cur);
      cur = {b1: +m[1], q1: m[2] ? +m[2] : 1, b2: m[3] ? +m[3] : null, q2: m[4] ? +m[4] : null, text: ""};
    } else if (cur && !line.startsWith("#")) {
      cur.text += (cur.text ? "\n" : "") + line;
    }
  }
  if (cur) out.push(cur);
  return deriveNoteTypes(out);
}
// Every per-note field this build's writer (noteToJSONBase/noteToJSON) can
// produce. Anything else on an entry is a field a NEWER build wrote (or an
// older one spelled differently): jsonToRawNote keeps it on n.extra and
// noteToJSON writes it back, so a stale client (an iPad bundle not yet
// rebuilt, a service-worker-cached tab) that publishes never strips it.
// Same for a whole TYPE this build doesn't know — kept verbatim as
// n.opaque (docs/annotations-v2.md "Forward compatibility", review of the
// analysis-sheet plan 2026-10-05: the old default: branch read j.text,
// got "", and deriveNoteTypes dropped the entry — a silent delete).
export const ROLLNOTES_FIELDS = new Set(["at", "to", "type", "text", "note", "label", "chord", "key", "timesig", "bpm",
  "track", "voice", "color", "vol", "pan", "mute", "solo", "hide", "loop", "file", "offset", "len", "local", "chop", "lane",
  "until", "item", "done", "ai", "title", "kind", "roman", "no5", "layer", "pedal", "drums", "group", "topic", "pickup",
  "rev", "eq", "revsize", "limiter"]); // Mixer effects (night-roll#62): track: rev/eq, mix: revsize/limiter
// "File under" chips (docs/plans/2026-10-05-analysis-sheet.md §3b): the
// Analysis-sheet prompts a bar note can be listed under — the located ones
// (form, harmony, melody; the song-level prompts take an answer instead).
// `id` is a STUDY_GROUPS prompt id (a test holds the two tables together).
export const FILE_UNDER = [
  {id: "form.sections", label: "Sections"}, {id: "form.phrases", label: "Phrases"}, {id: "form.pairing", label: "Pairing"},
  {id: "harmony.chords", label: "Chords"}, {id: "harmony.numerals", label: "Numerals"}, {id: "harmony.cadences", label: "Cadences"},
  {id: "harmony.bass", label: "Bass"}, {id: "harmony.tension", label: "Tension"},
  {id: "melody.degrees", label: "Degrees"}, {id: "melody.shape", label: "Shape"}, {id: "melody.motifs", label: "Motifs"},
];
export const ROLLNOTES_TYPES = new Set(["section", "chord", "key", "timesig", "tempo", "track", "loop", "audio", "chop", "lane", "analysis", "songnote", "pickup", "mix"]);
// `pickup` (Josh #1190–#1192, docs/plans/2026-11-27-pickup-bar.md): ONE entry
// per song, {"at":[1,1],"type":"pickup","pickup":P} — P = the pickup's length
// in the ruler's counted beats (0 < P ≤ beats per bar; fractions on the 16th
// grid). It DEFINES the frame every other anchor is written in: bar 1 starts
// at tick P·beatTicks, the notes before it are bar 0 (model/grid.js). Anchored
// at [1,1] like the song-level entries and treated like them by every bar
// edit (isSongLevelAnno): a frame directive, not a thing at a place. Legacy
// text form `pickup: 1`, parsed forever. A file holding one is version 4.
export const PICKUP_RE = /^pickup:\s*(\d+(?:\.\d+)?)\s*$/i;
export function pickupDirText(p) { return "pickup: " + (+(+p).toFixed(4)); }
export function declaredPickupOf(list) { // the pickup the LIST declares (last wins, as dedupedNotesWithIndex keeps it), else null
  let p = null;
  for (const n of list) if (n.pickup !== undefined && n.pickup !== null) p = n.pickup;
  return p;
}
export function isChopAnno(n) { return !!(n.chopdir || /^chop:\s*(start|end)\s*$/i.test(n.text || "")); } // chopdir is derived in finalizeNotes; a not-yet-finalized list is read by its text
// A chord band's own fields beside its symbol (Josh, Terminal #228/#230):
// `roman` — the Roman numeral HE entered, a string as typed; `no5` — his
// "no fifth" mark. Absent = none. Only ever what he (or the AI on his
// dictation) wrote: nothing derives either from the notes or a key.
// `layer` (docs/plans/2026-11-27-layered-chords.md, #1159–#1162): an
// integer ≥ 1 on a chord he wrote OVER another chord with the identical
// span — "chords within chords". Absent = layer 0 = every chord before it.
// The number is an identity, never a position: deleting a layer renumbers
// nothing, and the ruler row comes from the layers present (finalizeNotes).
// `pedal` (Josh #1177): true on a chord band that marks a bass pedal point —
// label "<root> ped." (theory/chords.js pedalLabel). Absent = an ordinary
// chord. No version bump: an older build ignores the field and draws a chord
// band; here it draws on its own row(s) UNDER every chord row (finalizeNotes),
// never supersedes a chord nor is superseded by one (dropSupersededBy), spells
// only its root and yields to any chord covering the note (chordBandAt), and
// the Bassist, the Drummer and Check labels pass it by.
export function chordExtrasFrom(o) {
  const x = {};
  const r = typeof o.roman === "string" ? o.roman.trim() : "";
  if (r) x.roman = r;
  if (o.no5 === true || o.no5 === 1) x.no5 = true;
  if (Number.isInteger(o.layer) && o.layer >= 1) x.layer = o.layer;
  if (o.pedal === true || o.pedal === 1) x.pedal = true;
  return x;
}
export function isPedal(n) { return !!(n && n.chord && n.pedal === true); }
export function chordLayer(n) { return n.layer > 0 ? n.layer : 0; }
// the layer "Another chord here" / Ask's stack:true gives a chord written
// over `fresh`'s exact span: one above the highest already there; undefined
// (= layer 0, no field) when no chord sits on that span yet
export function nextChordLayer(fresh) {
  let top = -1;
  for (const n of S.rollnotes) if (n.chord && sameChordSpan(n, fresh)) top = Math.max(top, chordLayer(n));
  return top >= 0 ? top + 1 : undefined;
}
// To-do #44 review A6: on a capture with an own grid, a spot typed on the ruler
// (4-decimal file beats) and one made by a drag (file-snapped) are the same place
// to him: compared by tick, within a tenth of an own 16th. File-frame songs keep
// exact equality.
export function sameSpot(b1, q1, b2, q2) {
  if (b1 === b2 && (q1 || 1) === (q2 || 1)) return true;
  const g = ownBeatGrid();
  return !!g && Math.abs(anchorTick(b1, q1) - anchorTick(b2, q2)) <= g.beat / 40;
}
export function sameChordSpan(n, fresh) {
  const g = ownBeatGrid();
  if (g && !(n.chopdir || fresh.chopdir)) {
    const [s1, e1] = annoTicks(n), [s2, e2] = annoTicks(fresh), tol = g.beat / 40;
    return Math.abs(s1 - s2) <= tol && (e1 === null) === (e2 === null) && (e1 === null || Math.abs(e1 - e2) <= tol);
  }
  return n.b1 === fresh.b1 && (n.q1 || 1) === (fresh.q1 || 1) && (hasEnd(n) ? n.b2 : null) === (hasEnd(fresh) ? fresh.b2 : null) && (n.q2 || null) === (fresh.q2 || null) &&
         (n.until ? n.until.join() : "") === (fresh.until ? fresh.until.join() : ""); // #1179: an exact end is part of the span
}
export function chordBandText(n) { // the band's readout everywhere it is shown: "F# · ♭VII · no5"
  if (n.tempodir !== undefined) return shownTempoText(n); // the music's bpm on a capture's own beat (the LCD's)
  return n.text + (n.chord && n.roman ? " · " + romanPretty(n.roman) : "") + (n.chord && n.no5 ? " · no5" : "");
}
// Does a list of schema entries declare a pickup (#1192)? Read BEFORE the
// entries are converted: it decides whether bar 0 in an anchor means anything.
export function jsonListDeclaresPickup(entries) {
  return entries.some(e => e && typeof e === "object" && (e.type === "pickup" ? +e.pickup > 0 : typeof e.text === "string" && PICKUP_RE.test(e.text.split("\n")[0])));
}
// bar0 (#1192, review C1 + the web/native reconcile): bar 0 is a real anchor
// ONLY in a list that declares a pickup — then `at`, `to` and `until` may all
// name the pickup bar, and `to: [0, q]` is a real end. Without a pickup the
// reading is the one every build before had: `at` bar 0 → 1, `to` bar 0 → no
// end, an `until` in bar 0 dropped — so no file written without a pickup
// changes meaning (its writer could never produce bar 0 on purpose). Native
// `Rollnotes.raw(_:bar0:)` is the same rule.
export function jsonToRawNote(j, bar0 = false) { // schema entry -> the raw shape the deriver expects
  const at = Array.isArray(j.at) ? j.at : [1];
  const minBar = bar0 ? 0 : 1;
  const b1 = +at[0], b2 = j.to ? +j.to[0] : NaN;
  const n = {b1: Number.isFinite(b1) && (b1 !== 0 || bar0) ? b1 : 1, q1: at[1] !== undefined ? +at[1] : 1,
             b2: Number.isFinite(b2) && (b2 !== 0 || bar0) ? b2 : null,
             q2: j.to && j.to[1] !== undefined ? +j.to[1] : null, text: ""};
  if (n.b2 === null) n.q2 = null;
  // `until` (Josh #1179): the band's EXCLUSIVE end, [bar, beat], written only
  // when the end is off a whole beat; `to` beside it is the beat the end falls
  // in, for a build that doesn't read this. Present → the end is that exact
  // tick (resolveNote); absent → today's inclusive-`to` rule.
  if (Array.isArray(j.until) && j.until.length === 2 && Number.isFinite(+j.until[0]) && Number.isFinite(+j.until[1]) && +j.until[0] >= minBar && +j.until[1] >= 1) {
    n.until = [+j.until[0], +j.until[1]];
    if (!hasEnd(n)) { n.b2 = n.until[0]; n.q2 = Math.max(1, Math.floor(n.until[1])); } // `until` without `to`: derive the fallback, so every b2 reader still sees a span
  }
  if (typeof j.type === "string" && j.type && !ROLLNOTES_TYPES.has(j.type)) {
    // a type from a newer build: the whole entry rides along untouched and
    // is written back as-is (noteToJSONBase); the text is only a label for
    // All notes — isDirective keeps it off the roll and out of the subtitle
    n.opaque = JSON.parse(JSON.stringify(j));
    const v = j[j.type];
    n.text = j.type + ":" + (typeof v === "string" || typeof v === "number" ? " " + v : "");
    return n;
  }
  const att = j.note ? "\n" + j.note : "";
  switch (j.type) {
    case "section": n.text = "section: " + (j.label || "") + att; break;
    case "chord": n.text = "chord: " + (j.chord || "") + att; Object.assign(n, chordExtrasFrom(j)); break;
    case "key": n.text = "key: " + (j.key || "") + att; break;
    case "timesig": n.text = "timesig: " + (j.timesig || "") + att; break;
    case "tempo": n.text = "tempo: " + j.bpm + att; break;
    case "track": n.text = trackDirText({name: j.track || "", voice: j.voice, color: j.color, vol: j.vol, pan: j.pan, mute: j.mute, solo: j.solo, hide: j.hide, drums: j.drums === true || j.drums === 1 ? true : j.drums === false || j.drums === 0 ? false : undefined, group: typeof j.group === "string" ? j.group : undefined, rev: fxRevClamp(j.rev), eq: fxEqClamp(j.eq) || undefined, era: eraWord(j.era), first: j.first === true || j.first === 1}) + att; break;
    case "mix": { const t = mixDirText({revsize: j.revsize, limiter: j.limiter === true || j.limiter === 1}); n.text = (t === "mix:" ? "mix: limiter=0" : t) + att; break; } // all defaults still reads back as mix:
    case "loop": n.text = "loop: " + (j.loop || "") + att; break;
    case "audio": n.text = audioDirText({track: j.track || "", file: j.file || "", offset: j.offset || 0, len: j.len || null, local: !!j.local}) + att; break;
    case "chop": n.text = "chop: " + (j.chop || ""); break;
    case "lane": n.text = "lane: " + j.lane; break;
    case "pickup": n.text = pickupDirText(Number.isFinite(+j.pickup) ? +j.pickup : 0) + att; break; // a junk value reads "pickup: 0" — the deriver drops it below, never a frame from garbage
    // the Analysis sheet's entry (docs/plans/2026-10-05-analysis-sheet.md §3a):
    // item + tick, body in `note` — tolerated in `text` too, so an entry
    // from a build that spelled the body the other way is never read as
    // empty and dropped
    case "analysis": n.text = studyDirText({item: j.item || "", done: j.done === true || j.done === 1 || j.done === "1"}) +
                              (j.note ? att : j.text ? "\n" + j.text : ""); break;
    case "songnote": n.text = songNoteDirText(songNoteCleanTitle(j.title) || "untitled", songNoteCleanKind(j.kind)) + (j.note ? att : j.text ? "\n" + j.text : ""); break;
    default: n.text = j.text || "";
  }
  if (j.ai && typeof j.ai === "object") n.ai = {model: String(j.ai.model || ""), at: String(j.ai.at || "")}; // ✦ Annotate this song: the AI-estimate tag rides the file, the local store and the undo snapshot (src/ask/annotate.js)
  if (typeof j.topic === "string" && j.topic) n.topic = j.topic; // "File under": the Analysis-sheet prompt this note is listed under (an unknown id rides along, listed nowhere)
  const held = heldFrom(j.held); // to-do #848: the true place of an entry waiting before a start chop; anything else under that name rides along below
  if (held) n.held = held;
  for (const k of Object.keys(j)) {
    if (ROLLNOTES_FIELDS.has(k) || (k === "held" && held) || (j.type === "track" && (k === "era" && eraWord(j.era) || k === "first" && (j.first === true || j.first === 1)))) continue; // era: a word this build does not know rides along below
    (n.extra || (n.extra = {}))[k] = JSON.parse(JSON.stringify(j[k])); // a newer build's field (e.g. a future filing tag): carried, written back, never interpreted
  }
  return n;
}
// .rollnotes v2 (docs/annotations-v2.md, P3 2026-10-01): same top-level
// shape as v1 ({version, song, notes}) plus a header carried as extra top-
// level fields — format, origin, stamp. Only the header is new; "notes" is
// the SAME per-entry schema v1 already writes (noteToJSON/jsonToRawNote), so
// a v2 file runs through the exact same deriver as v1 — this function below
// returns identical in-memory notes for a v1/v2 twin. origin.from/movedFrom
// is where a v2 file states what a "forked from"/"moved from" NOTE used to
// (hasProvenanceNote/originOf, below, read it off the returned array).
// Writer is v2 as of P4 (docs/provenance-plan.md) — serializeNotesList below.
export const ROLLNOTES_FORMAT = "night-roll-annotations";
export const ROLLNOTES_MAX_VERSION = 4;
// highest version this app can read/write; higher = refuse to publish/overwrite (the version guard)
// v3 = v2 + a chord's `layer` (2026-11-27). The writer says 3 ONLY for a list
// that holds a layered chord (rollnotesVersionFor): every un-layered song keeps
// writing version 2 byte-for-byte, and an older build — whose dropSupersededBy
// would silently delete the sibling chord — locks a layered song instead of
// corrupting it (docs/plans/2026-11-27-layered-chords.md §2.1).
// v4 = a `pickup` entry (2026-11-27, #1192): every anchor in such a file is
// in the pickup frame (bar 0 allowed), so an older build would show them all
// T early and write new ones in the wrong frame — it locks instead. The
// version stays a pure function of the list: pickup → 4, else layer → 3,
// else 2 (native RollnotesWriter.version(for:) agrees, byte for byte).
export function rollnotesVersionFor(list) { return declaredPickupOf(list) !== null ? 4 : list.some(n => n.chord && chordLayer(n) > 0) ? 3 : 2; }
export const ROLLNOTES_LOCK_MSG = "⚠ this song's annotations were written by a newer Night Roll — update the app before editing";
export function parseRollnotesJSON(text) {
  let doc;
  try { doc = JSON.parse(text); } catch (err) { return []; }
  if (!doc || typeof doc !== "object") return [];
  const version = typeof doc.version === "number" ? doc.version : 1;
  // v2+ declares its format explicitly; an unrecognized format at version 2+
  // is exactly as untrustworthy as a too-high version number — both lock it.
  // Checked BEFORE the notes-array shape (below), so a future format that
  // doesn't even carry a "notes" array still locks instead of silently
  // reading as empty.
  const unknownFormat = version >= 2 && doc.format !== undefined && doc.format !== ROLLNOTES_FORMAT;
  const tooNew = version > ROLLNOTES_MAX_VERSION || unknownFormat;
  const bar0 = Array.isArray(doc.notes) && jsonListDeclaresPickup(doc.notes); // bar 0 means the pickup bar only in a list that has one (jsonToRawNote)
  const out = Array.isArray(doc.notes) ? deriveNoteTypes(doc.notes.map(e => jsonToRawNote(e, bar0))) : [];
  out.version = version;
  out.origin = (doc.origin && typeof doc.origin === "object") ? doc.origin : null;
  out.readOnly = tooNew;
  out.lockReason = tooNew ? ROLLNOTES_LOCK_MSG : null;
  return out;
}
export function deriveNoteTypes(out) {
  out.forEach(n => {
    n.text = n.text.trim();
    // EVERY typed annotation may carry an attached note: first line is the
    // value, remaining lines are the note — where doubt and reasoning live
    // (web-handoff 2026-08-18; generalizes what chords always had)
    // mix: only when its first line is a real key=value entry — "Mix: bring up the bass" is his text note, whole (#62 review)
    const typed = /^(section|chord|key|timesig|tempo|track|loop|audio|analysis|pickup|songnote(?:\([^)\n]*\))?):/i.test(n.text) || MIX_RE.test(n.text.split("\n")[0].trim());
    if (typed && n.text.includes("\n")) {
      const body = n.text.split("\n");
      n.text = body[0].trim();
      const note = body.slice(1).join("\n").trim();
      if (note) n.cnote = note;
    }
    const m = n.text.match(/^section:\s*(.+)/s);
    if (m) { n.section = true; n.text = m[1].trim(); }
    const cm = n.text.match(/^chord:\s*(.+)/s);
    if (cm) {
      n.chord = true;
      n.text = cm[1].trim();
    }
    const kp = n.text.match(/^key:\s*([A-G][#b]?(?:\/[A-G][#b]?)?)\s*\?\s*$/i);
    if (kp) { // partial: tonic stored, mode pending — never applied to the staff
      n.keypartial = kp[1];
      n.text = "key: " + kp[1] + "?";
    } else {
      const km = n.text.match(/^key:\s*(\S+(?:\s+[a-z]+)?)/i); // "Gm" or "D dorian"
      if (km) {
        const sf = keyNameToSf(km[1].trim());
        if (sf !== null) { n.keydir = sf; n.text = "key: " + km[1].trim(); }
      }
    }
    const tm = n.text.match(/^timesig:\s*(\d+)\s*\/\s*(\d+)/i);
    if (tm) { n.tsdir = [+tm[1], +tm[2]]; n.text = "timesig: " + tm[1] + "/" + tm[2]; }
    else delete n.tsdir;
    const bm = n.text.match(/^tempo:\s*(\d+(?:\.\d+)?)\s*$/i);
    if (bm) { n.tempodir = +bm[1]; n.text = "tempo: " + bm[1]; }
    else delete n.tempodir;
    const pm = n.text.match(PICKUP_RE); // `pickup: P` — a positive length only; 0 or junk is no directive (the entry is dropped as empty text would be)
    if (pm && +pm[1] > 0) { n.pickup = +pm[1]; n.text = pickupDirText(n.pickup); n.b1 = 1; n.q1 = 1; n.b2 = null; n.q2 = null; delete n.until; }
    else if (pm) { n.text = ""; delete n.pickup; }
    else delete n.pickup;
    const trm = n.text.match(/^track:\s*(.+?)((?:\s+\w+=(?:"[^"]*"|\S+))*)\s*$/i); // name may contain spaces
    if (trm) {
      const d = {name: trm[1].trim()};
      for (const [k, v] of trackKVs(trm[2])) {
        if (k === "voice") d.voice = v;
        if (k === "color") d.color = v;
        if (k === "vol") d.vol = Math.min(1.5, Math.max(0, parseFloat(v)));
        if (k === "pan") d.pan = Math.min(1, Math.max(-1, parseFloat(v))); // −1 left … +1 right; overrides the .mid's CC10
        if (k === "mute" || k === "solo" || k === "hide") d[k] = v === "1"; // saved with the song, the DAW way (2026-09-29)
        if (k === "drums" && (v === "1" || v === "0")) d.drums = v === "1"; // These are drums (1) / Not drums (0); absent = what the .mid says
        if (k === "group" && v) d.group = v; // track groups (model/groups.js): one word; "none" = kept out of the automatic Drums group
        if (k === "rev") { const r = fxRevClamp(v); if (r !== undefined) d.rev = r; } // Mixer effects (#62): reverb send 0..1
        if (k === "eq") { const e = fxEqClamp(String(v).split(",")); if (e) d.eq = e; } // low,mid,high dB; not three numbers = ignored
        if (k === "era" && eraWord(v)) d.era = v; // which version of the song it is in: 8-bit or 16-bit (model/eras.js)
        if (k === "first" && v === "1") d.first = true; // the song started as this one
      }
      n.trackdir = d;
      n.text = trackDirText(d);
    } else delete n.trackdir;
    const mx = n.text.match(MIX_RE); // `mix: revsize=2.4 limiter=1` — the master's effects, one per song, at 1.1 (#62)
    if (mx) {
      const d = mixFromKVs(trackKVs(mx[1]));
      const canon = mixDirText(d); // every value at its default: keep the text as written, so it still parses as mix: (a bare "mix:" is a text note)
      n.mixdir = d; n.text = canon === "mix:" ? n.text : canon; n.b1 = 1; n.q1 = 1; n.b2 = null; n.q2 = null; delete n.until;
    } else delete n.mixdir;
    // "audio: <track> file=<slug> offset=<sec> local=1" — a clip on a named
    // track; the anchor is where file second `offset` sounds (see NIGHT-ROLL.md
    // "Audio tracks"). local=1 = someone else's recording: never uploaded.
    const am = n.text.match(/^audio:\s*(.+?)((?:\s+\w+=\S+)*)\s*$/i);
    if (am) {
      const d = {track: am[1].trim(), file: "", offset: 0, len: null, local: false};
      for (const kv of am[2].trim().split(/\s+/).filter(Boolean)) {
        const [k, v] = kv.split("=");
        if (k === "file") d.file = v;
        if (k === "offset") d.offset = parseFloat(v) || 0;
        if (k === "len") { const l = parseFloat(v); d.len = isFinite(l) && l > 0 ? l : null; }
        if (k === "local") d.local = v === "1" || v === "true";
      }
      n.audiodir = d;
      n.text = audioDirText(d);
    } else delete n.audiodir;
    const st = studyFromText(n.text);
    if (st) { n.study = st; n.text = studyDirText(st); } else delete n.study;
    const sn = songNoteFromText(n.text);
    if (sn) { n.songnote = sn; n.text = songNoteDirText(sn.title, sn.kind); } else delete n.songnote;
  });
  return out.filter(n => n.text);
}
// ---- the Analysis sheet's own note type (docs/plans/2026-10-05-analysis-
// sheet.md §3a; stored as type "analysis", text line "analysis: <item>
// done=1", body as the attached note). Code names use the `study` stem on
// purpose: `analysis*` in src/ is the Normal-only ESTIMATE layer
// (S.analysisOn, analysisAvailable, gen/analysis.js) and these entries are
// the opposite thing — his own answers, in every mode. One entry per item;
// anchored at 1.1 only because a note needs an anchor: never drawn, never
// a subtitle, never moved by bar edits, never counted by hasNotes.
export function studyDirText(d) { return "analysis: " + d.item + (d.done ? " done=1" : ""); }
export function studyFromText(text) { // {item, done} or null — the ONE parser (deriveNoteTypes, mergeLocalAdditions)
  const m = (text || "").match(/^analysis:\s*(\S+)((?:\s+\w+=\S+)*)\s*$/i);
  if (!m) return null;
  const d = {item: m[1], done: false};
  for (const kv of m[2].trim().split(/\s+/).filter(Boolean)) {
    const [k, v] = kv.split("=");
    if (k === "done") d.done = v === "1" || v === "true";
  }
  return d;
}
export function studyEntryFor(item) { return S.rollnotes.find(n => n.study && n.study.item === item) || null; }
// The sheet's one write path (S2 ticks/answers, S5's Ask kind): replaces
// this item's entry, RETIRING a synced one with a tombstone — dropping it
// from S.rollnotes alone brought the old answer back on reload, and
// mergeLocalAdditions then skipped the new one (review finding 1). An
// unticked entry with nothing to say is removed, not written as an empty
// line. Undo is the caller's: snapshot (annoSnapshot) before calling.
export function putStudyEntry(item, {done = false, text = ""} = {}) {
  if (S.rollnotesReadOnly) throw new Error(S.rollnotesLockReason || ROLLNOTES_LOCK_MSG); // version guard, docs/annotations-v2.md P3
  const body = (text || "").trim();
  const st = {item, done: !!done};
  const fresh = {b1: 1, q1: 1, b2: null, q2: null, text: studyDirText(st), study: st, added: true};
  if (body) fresh.cnote = body;
  dropSupersededBy(fresh);
  if (st.done || body) S.rollnotes.push(resolveNote(fresh));
  saveLocalNotes();
  return st.done || body ? fresh : null;
}
// ---- song notes (Josh, 2026-10-06; docs/plans/2026-10-06-song-notes-many-
// vs-one.md): his own titled ideas about the whole song ("Sway"), many per
// song. Stored as type "songnote" {at:[1,1], title, note}; in memory the
// text line is "songnote: <title>" and the body is the attached note
// (cnote) — the same shape as `analysis`, with a free title where that has a
// fixed prompt id. The title is the identity: unique per song, compared
// without case. Anchored at 1.1 only because a note needs an anchor: never
// drawn, never a subtitle, never moved by bar edits (isSongLevelAnno).
export function songNoteCleanTitle(t) { return String(t === undefined || t === null ? "" : t).replace(/\s+/g, " ").trim(); }
// What a song note IS (Josh, Terminal #225): a field inside the note, not a
// new type. Absent = general — notes written before kinds existed are never
// rewritten. Adding a kind is one row here; a kind this build doesn't list
// (a newer build's) is kept and written back, shown with its id as label.
export const SONGNOTE_KINDS = [
  {id: "general", label: "General", glyph: ""},
  {id: "question", label: "Open question", glyph: "?"},
];
export function songNoteCleanKind(k) { // "" for general/absent/junk, else the kind id
  const v = String(k === undefined || k === null ? "" : k).trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{0,31}$/.test(v) && v !== "general" ? v : "";
}
export function songNoteKind(n) { return (n && n.songnote && n.songnote.kind) || "general"; }
export function songNoteKindInfo(kind) {
  const id = songNoteCleanKind(kind) || "general";
  return SONGNOTE_KINDS.find(k => k.id === id) || {id, label: id, glyph: ""};
}
// the in-memory text line carries the kind (the unsynced store and the
// deriver only see text): "songnote: T" for general, "songnote(question): T"
export function songNoteDirText(title, kind) { const k = songNoteCleanKind(kind); return "songnote" + (k ? "(" + k + ")" : "") + ": " + title; }
export function songNoteFromText(text) { // {title, kind?} or null — the ONE parser (deriveNoteTypes, mergeLocalAdditions)
  const m = (text || "").match(/^songnote(?:\(([^)\n]*)\))?:[ \t]*([^\n]*\S)[ \t]*$/i);
  if (!m) return null;
  const d = {title: songNoteCleanTitle(m[2])};
  const k = songNoteCleanKind(m[1]);
  if (k) d.kind = k;
  return d;
}
export function songNoteKey(title) { return songNoteCleanTitle(title).toLowerCase(); }
export function songNoteFor(title, list) { // the song note with this title (any case), or null
  const k = songNoteKey(title);
  return (list || S.rollnotes).find(n => n.songnote && songNoteKey(n.songnote.title) === k) || null;
}
export function isSongLevelAnno(n) { return !!(n.study || n.songnote || n.pickup !== undefined || n.mixdir); } // bar edits, chop shifts and re-barring leave these at 1.1 (the pickup is the frame itself, #1192)
// The one write path for song notes (the editor's Song chip, Ask's
// song_note): `prev` is the note being edited (any type — a text note
// switched to Song is retired too), null for a new one. A title already
// used by ANOTHER song note throws, nothing changed. The old note is RETIRED
// (tombstoned if synced) — dropping it alone brought it back on reload, the
// analysis entries' finding 1. Undo is the caller's: snapshot first.
export function putSongNote(prev, {title, text = "", kind} = {}) { // kind undefined = keep prev's (general for a new note)
  if (S.rollnotesReadOnly) throw new Error(S.rollnotesLockReason || ROLLNOTES_LOCK_MSG); // version guard, docs/annotations-v2.md P3
  const t = songNoteCleanTitle(title);
  if (!t) throw new Error("a song note needs a title");
  const clash = S.rollnotes.find(n => n !== prev && n.songnote && songNoteKey(n.songnote.title) === songNoteKey(t));
  if (clash) throw new Error("this song already has a song note called \u201c" + clash.songnote.title + "\u201d — pick another title, or edit that one");
  const k = songNoteCleanKind(kind === undefined ? (prev && prev.songnote && prev.songnote.kind) : kind);
  if (prev) retireEdited(prev);
  const sn = {title: t};
  if (k) sn.kind = k;
  const fresh = {b1: 1, q1: 1, b2: null, q2: null, text: songNoteDirText(t, k), songnote: sn, added: true};
  const body = String(text || "").trim();
  if (body) fresh.cnote = body;
  S.rollnotes.push(resolveNote(fresh));
  saveLocalNotes();
  return fresh;
}
// one PIECE of a recording: anchor = where it starts in the song; offset = where
// in the file it starts; len = how much of the file it plays (absent = the rest)
export function audioDirText(d) {
  return "audio: " + d.track + " file=" + d.file + (d.offset ? " offset=" + (+(+d.offset).toFixed(3)) : "") +
    (d.len ? " len=" + (+(+d.len).toFixed(3)) : "") + (d.local ? " local=1" : "");
}
export function noteToJSON(n) { // enriched-or-stashed note -> schema entry (text prefixes are truth)
  const j = noteToJSONBase(n);
  if (n.held && !n.opaque) j.held = {place: [n.held.place[0], n.held.place[1]], as: [n.held.as[0], n.held.as[1]]}; // written back as carried, never judged here (heldFrom); after the entry's own fields, before a newer build's
  if (n.extra) for (const k of Object.keys(n.extra)) if (!(k in j)) j[k] = n.extra[k]; // a newer build's fields, back where they were (jsonToRawNote)
  if (n.ai) j.ai = {model: String(n.ai.model || ""), at: String(n.ai.at || "")}; // the ✦ AI tag on every type alike (jsonToRawNote reads it back)
  if (n.topic) j.topic = n.topic; // the "File under" tag, same reasoning (docs/plans/2026-10-05-analysis-sheet.md §3b)
  return j;
}
export function noteToJSONBase(n) {
  const j = {at: n.q1 !== 1 ? [n.b1, n.q1] : [n.b1, 1]};
  if (hasEnd(n)) j.to = (n.q2 !== null && n.q2 !== undefined) ? [n.b2, n.q2] : [n.b2];
  if (hasEnd(n) && Array.isArray(n.until)) j.until = [n.until[0], n.until[1]]; // #1179: the exact end, after `to` (its fallback), before type
  if (n.opaque) { // a type this build doesn't know: the stashed entry verbatim, only the anchors re-read (bar edits may have moved it)
    const o = {};
    for (const k of Object.keys(n.opaque)) o[k] = k === "at" ? j.at : k === "to" ? (j.to || n.opaque.to) : n.opaque[k];
    return o;
  }
  const t = n.text || "";
  let m;
  const withNote = j2 => { if (n.cnote) j2.note = n.cnote; return j2; };
  if (n.study || studyFromText(t)) {
    const st = n.study || studyFromText(t);
    j.type = "analysis"; j.item = st.item;
    if (st.done) j.done = true;
    return withNote(j);
  }
  if (n.songnote || songNoteFromText(t)) {
    const sn = n.songnote || songNoteFromText(t);
    j.type = "songnote"; j.title = sn.title;
    if (sn.kind) j.kind = sn.kind; // absent = general: old notes stay byte-identical
    return withNote(j);
  }
  if (n.section) { j.type = "section"; j.label = t; return withNote(j); }
  if (n.chord) { j.type = "chord"; j.chord = t; Object.assign(j, chordExtrasFrom(n)); return withNote(j); }
  if ((m = t.match(/^key:\s*(.+)$/is))) { j.type = "key"; j.key = m[1].trim(); return withNote(j); }
  if ((m = t.match(/^timesig:\s*(.+)$/is))) { j.type = "timesig"; j.timesig = m[1].trim(); return withNote(j); }
  if ((m = t.match(/^tempo:\s*(\d+(?:\.\d+)?)\s*$/i))) { j.type = "tempo"; j.bpm = +m[1]; return withNote(j); }
  if ((m = t.match(/^track:\s*(.+?)((?:\s+\w+=(?:"[^"]*"|\S+))*)\s*$/i))) {
    j.type = "track"; j.track = m[1].trim();
    for (const [k, v] of trackKVs(m[2])) {
      if (k === "voice") j.voice = v;
      if (k === "color") j.color = v;
      if (k === "vol") j.vol = parseFloat(v);
      if (k === "pan") j.pan = parseFloat(v);
      if ((k === "mute" || k === "solo" || k === "hide") && v === "1") j[k] = true;
      if (k === "drums" && (v === "1" || v === "0")) j.drums = v === "1";
      if (k === "group" && v) j.group = v;
      if (k === "rev") { const r = fxRevClamp(v); if (r) j.rev = r; }
      if (k === "eq") { const e = fxEqClamp(String(v).split(",")); if (e && e.some(x => x)) j.eq = e; }
      if (k === "era" && eraWord(v)) j.era = v;
      if (k === "first" && v === "1") j.first = true;
    }
    return withNote(j);
  }
  if ((m = t.match(MIX_RE))) {
    const d = mixFromKVs(trackKVs(m[1]));
    j.type = "mix";
    if (d.revsize !== undefined) j.revsize = d.revsize;
    if (d.limiter) j.limiter = true;
    return withNote(j);
  }
  if ((m = t.match(/^loop:\s*(.+)$/is))) { j.type = "loop"; j.loop = m[1].trim(); return withNote(j); }
  if ((m = t.match(/^audio:\s*(.+?)((?:\s+\w+=\S+)*)\s*$/i))) {
    j.type = "audio"; j.track = m[1].trim();
    for (const kv of m[2].trim().split(/\s+/).filter(Boolean)) {
      const [k, v] = kv.split("=");
      if (k === "file") j.file = v;
      if (k === "offset") j.offset = parseFloat(v) || 0;
      if (k === "len" && parseFloat(v) > 0) j.len = parseFloat(v);
      if (k === "local" && (v === "1" || v === "true")) j.local = true;
    }
    return withNote(j);
  }
  if ((m = t.match(/^chop:\s*(start|end)\s*$/i))) { j.type = "chop"; j.chop = m[1].toLowerCase(); return j; }
  if ((m = t.match(/^lane:\s*(-?\d+)\s*$/))) { j.type = "lane"; j.lane = +m[1]; return j; }
  if ((m = t.match(PICKUP_RE))) { j.type = "pickup"; j.pickup = +m[1]; return withNote(j); } // #1192: the length in beats, a number
  j.text = t;
  return j;
}
export function resolveNote(n) { // anchors → ticks in the open song's frame (meter + pickup, #1192: T = pickupTicks(), bar 0 lands before it)
  const bt = barTicks(), qt = beatTicks(), T = pickupTicks();
  n.start = T + (n.b1 - 1) * bt + (n.q1 - 1) * qt;
  n.end = n.until ? T + (n.until[0] - 1) * bt + (n.until[1] - 1) * qt // #1179: the exclusive end, exactly
        : hasEnd(n) ? T + (n.b2 - 1) * bt + (n.q2 || beatsPerBarDisp()) * qt : null;
  return n;
}
// Duplicate track: directives are dropped HERE, on the write side, last-wins
// per track name. finalizeNotes has done the same on the read side since
// 2026-08-18, but the repo file kept accumulating anyway (Josh found
// sf-organ2 and square25 both live for pulse2, 2026-09-06) — the resurrection
// path was never pinned down. Deduping at serialization makes the mechanism
// moot: every writer goes through here (commit, Move, Copy, Download, and
// annotationsFor, which merges another song's repo copy with local notes
// and is itself a plausible source), so no path can emit two. Factored out
// (P5, 2026-09-30) so the ✦ AI context block can list this SAME set, each
// entry tagged with its index into `list` — askFindAnnotation's id.
export function dedupedNotesWithIndex(list) {
  const lastFor = new Map();
  for (const n of list) if (n.trackdir) lastFor.set(n.trackdir.name.toLowerCase(), n);
  const lastStudy = new Map(); // one Analysis-sheet entry per item, last wins — same safety net as track:
  for (const n of list) if (n.study) lastStudy.set(n.study.item, n);
  const lastSongNote = new Map(); // one song note per title (any case), last wins — the same net
  for (const n of list) if (n.songnote) lastSongNote.set(songNoteKey(n.songnote.title), n);
  const seenAudio = new Set(); // audio: pieces — many per track; only an exact twin drops
  let lastPickup = null; // one pickup per song, last wins (#1192) — the frame cannot be two things
  for (const n of list) if (n.pickup !== undefined) lastPickup = n;
  let lastMix = null; // one mix: per song, last wins (#62)
  for (const n of list) if (n.mixdir) lastMix = n;
  return list.map((n, i) => ({n, i})).filter(({n}) => {
    if (n.pickup !== undefined) return lastPickup === n;
    if (n.mixdir) return lastMix === n;
    if (n.trackdir) return lastFor.get(n.trackdir.name.toLowerCase()) === n;
    if (n.study) return lastStudy.get(n.study.item) === n;
    if (n.songnote) return lastSongNote.get(songNoteKey(n.songnote.title)) === n;
    if (n.audiodir) { const k = n.b1 + ":" + n.q1 + ":" + n.text; if (seenAudio.has(k)) return false; seenAudio.add(k); }
    return true;
  });
}
// ✦ Annotate this song (src/ask/annotate.js) writes Normal-mode estimates
// INTO rollnotes, tagged n.ai. CLAUDE.md: nothing from Normal mode may leak
// into Learning mode's UI, AI context or repo files — so in Learning those
// entries are HIDDEN, never deleted. Every reader that PRESENTS or FORWARDS
// annotations goes through here (band/flag drawing, All notes, the
// subtitle/LCD/key lookups via finalizeNotes' lanes and keyRegions, the
// ✦ Ask context and tools, the generators, the lasso clipboard); storage,
// sync, undo and the anchor-moving edits read S.rollnotes whole, so flipping
// back to Normal shows them again. Reads appMode() live — nothing cached to
// refresh on a flip beyond what applyMode already re-derives (finalizeNotes
// + draw). annoShown is the per-note form for readers that must keep
// S.rollnotes indices (askAnnotationsText's ids).
export function annoShown(n) { return !n.ai || appMode() === "normal"; }
export function visibleNotes() { return appMode() === "normal" ? S.rollnotes : S.rollnotes.filter(n => !n.ai); }
// P4 (docs/annotations-v2.md): the writer. Always v2 now — format + version
// + an optional origin header, same per-note "notes" array v1 always wrote
// (byte-identical per-entry shape; only the header is new). `origin`, when
// given, is written verbatim as the header's "origin" field — callers pass
// the open song's rollnotesOrigin (serializeRollnotes/Stamped, below) or
// whatever publishSong resolved for a not-open song (annotationsFor's own
// disk-read origin, falling back to a locally-pending one — see originFor).
// Pure function: same list/stamp/origin in, byte-identical JSON out, every
// time (round-trip tests, docs/annotations-v2.md "byte stability") — no
// comparison against any previously-published file happens here or in any
// caller, same as v1's "saved" stamp always was.
export function serializeNotesList(list, beatsPerBar, base, stamp, origin, midHash) { // midHash: the published .mid's (midHashOf), when Publish has one
  // one note per line: valid JSON that git-diffs like the old text format.
  // stamp (epoch ms) marks WHEN this state was saved — the cross-device
  // freshness beacon (Josh, 2026-08-16); omitted for pure serialization.
  const rows = dedupedNotesWithIndex(list).map(({n}) => "  " + JSON.stringify(noteToJSON(n)));
  return '{ "format": ' + JSON.stringify(ROLLNOTES_FORMAT) + ', "version": ' + rollnotesVersionFor(list) + ', "song": ' + JSON.stringify(base) +
         (origin ? ', "origin": ' + JSON.stringify(origin) : "") +
         (stamp ? ', "stamp": ' + stamp : "") + (midHash ? ', "midHash": ' + JSON.stringify(midHash) : "") + ', "notes": [\n' +
         rows.join(",\n") + "\n] }\n";
}
export function serializeRollnotes() { return serializeNotesList(S.rollnotes, beatsPerBarDisp(), baseName(), undefined, S.rollnotesOrigin); }
export function serializeRollnotesStamped(stamp) { return serializeNotesList(S.rollnotes, beatsPerBarDisp(), baseName(), stamp, S.rollnotesOrigin); }
// the one spelling of a "track:" directive — parse, JSON import, rename and
// save all build it here, so a new field can't be dropped by one of them
// key=value words of a track: directive; a value with whitespace is "double-quoted" (group="Lead Guitar")
export function trackKVs(str) {
  const out = [];
  for (const m of String(str || "").matchAll(/(\w+)=(?:"([^"]*)"|(\S+))/g)) out.push([m[1], m[2] !== undefined ? m[2] : m[3]]);
  return out;
}
export function trackDirText(d) {
  return "track: " + d.name + (d.voice && d.voice !== "auto" ? " voice=" + d.voice : "") + (d.color ? " color=" + d.color : "") +
    (d.vol !== undefined && isFinite(d.vol) ? " vol=" + d.vol : "") + (d.pan !== undefined && isFinite(d.pan) ? " pan=" + d.pan : "") +
    (d.rev > 0 ? " rev=" + d.rev : "") + (Array.isArray(d.eq) && d.eq.some(x => x) ? " eq=" + d.eq.join(",") : "") +
    (d.mute ? " mute=1" : "") + (d.solo ? " solo=1" : "") + (d.hide ? " hide=1" : "") +
    (d.drums === true ? " drums=1" : d.drums === false ? " drums=0" : "") + (d.group ? " group=" + (/\s/.test(d.group) ? '"' + d.group + '"' : d.group) : "") + (d.era ? " era=" + d.era : "") + (d.first ? " first=1" : "");
}

// ---- Mixer effects (night-roll#62, docs/plans/2026-12-21-mixer-fx.md). Per track on track:
// rev=<0..1> (reverb send) and eq=<low>,<mid>,<high> (dB, −12..12, 0.5 steps); the master on
// one song-level `mix: revsize=<s> limiter=1` (0.3..4.0 s, default 1.8; limiter off by
// default). Every value at its default writes nothing, so a song with no effect keeps its bytes.
export const FX_EQ_MAX = 12, MIX_REVSIZE_DEF = 1.8, MIX_REVSIZE_MIN = 0.3, MIX_REVSIZE_MAX = 4;
export const MIX_RE = /^mix:((?:\s+\w+=(?:"[^"]*"|\S+))+)\s*$/i; // at least one key=value: "mix: louder" stays a text note
export function fxRevClamp(v) { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(Math.min(1, Math.max(0, x)) * 100) / 100 : undefined; }
export function fxEqClamp(a) { // three finite numbers → clamped to ±12 on the 0.5 grid; anything else → null
  if (!Array.isArray(a) || a.length !== 3) return null;
  const v = a.map(x => typeof x === "string" && !x.trim() ? NaN : +x);
  if (!v.every(Number.isFinite)) return null;
  return v.map(x => Math.round(Math.min(FX_EQ_MAX, Math.max(-FX_EQ_MAX, x)) * 2) / 2 || 0);
}
export function mixRevsizeClamp(v) { const x = parseFloat(v); return Number.isFinite(x) ? Math.round(Math.min(MIX_REVSIZE_MAX, Math.max(MIX_REVSIZE_MIN, x)) * 10) / 10 : undefined; }
export function mixFromKVs(kvs) {
  const d = {};
  for (const [k, v] of kvs) {
    if (k === "revsize") { const r = mixRevsizeClamp(v); if (r !== undefined && r !== MIX_REVSIZE_DEF) d.revsize = r; else delete d.revsize; }
    if (k === "limiter") d.limiter = v === "1" || v === "true";
  }
  return d;
}
export function mixDirText(d) {
  const r = d && d.revsize !== undefined ? mixRevsizeClamp(d.revsize) : undefined;
  return "mix:" + (r !== undefined && r !== MIX_REVSIZE_DEF ? " revsize=" + r : "") + (d && d.limiter ? " limiter=1" : "");
}
export function isDirective(n) { // anything that isn't a plain text note
  return !!(n.section || n.chord || n.chopdir || n.keydir !== undefined || n.study || n.songnote || n.opaque || n.pickup !== undefined || n.mixdir ||
            n.loopTo !== undefined || n.tempodir !== undefined || n.trackdir || n.audiodir || /^(timesig|key|tempo|track|lane|audio|analysis|pickup|songnote(?:\([^)\n]*\))?):/i.test(n.text));
}
// Song-level entries never draw: no ruler flag (render/roll.js), no flag
// tap (input/gestures.js — a 1.1 entry otherwise shadowed the key marker's
// tap there), and no subtitle (isDirective above). One predicate so the two
// loops can't drift apart. The pickup's mark is the bar-1 line itself (#1192).
export function isUndrawnAnno(n) { return !!(n.study || n.songnote || n.opaque || n.pickup !== undefined || n.mixdir); }
// {t0, t1, y0, y1} when the last lasso reached INTO the ruler — only then are its bands "lasso'd"
export const isCopyableAnno = n => n.chord || n.section || !isDirective(n);

export function setEndBQ(n, tick) { setEndUnits(n, tick, barTicks(), beatTicks(), pickupTicks()); }
// A band's end from its EXCLUSIVE end tick, to the 16th. q2 is the INCLUSIVE
// end beat (resolveNote adds one). A CHORD band whose end is off a whole beat
// (Josh #1179: an Am7 meant for 4.3.5 to 4.4 drew to 4.4.5 — `to` always adds
// the whole beat) gets `until` = [bar, beat] of the exact end, and `to` = the
// beat that end falls in, the fallback an older build draws; an end on a beat
// clears `until`, so such a band is written byte-for-byte as before. Sections
// keep the inclusive rule alone (native does the same). T = where bar 1 starts
// (#1192 C5): an end inside the pickup bar is written as bar 0, never clamped.
// the earliest end a frame can write: one beat after the frame's first bar
// starts (bar 1 without a pickup, bar 0 with one) — a band is at least a beat
// long from there, and never a bar before bar 0
export function minEndTick(T, bt, qt) { return T > 0 ? T - bt + qt : qt; }
// snap: the beat rounding — the 16th (snapBeat) everywhere, except a position typed
// on a capture's own beat, which is kept exactly at 4 decimals (to-do #44)
export function setEndUnits(n, tick, bt, qt, T = 0, snap = snapBeat) {
  const e = Math.max(minEndTick(T, bt, qt), tick);
  const beats = bt / qt, exact = snap !== snapBeat;
  // the exact path: a beat that rounds onto the next bar line is that bar's (float ticks sit a hair under the line)
  const norm = (b, q) => exact && q >= beats + 1 - 1e-9 ? [b + 1, +(q - beats).toFixed(4)] : [b, q];
  const [ub, uq] = norm(...(([b, q]) => [b, snap(q)])(frameBQ(e, T, bt, qt)));
  if (n.chord && Math.abs(uq - Math.round(uq)) > 1e-9) {
    n.until = [ub, uq];
    n.b2 = ub; n.q2 = Math.max(1, Math.floor(uq));
    return;
  }
  delete n.until;
  const [b2, q2] = norm(...(([b, q]) => [b, snap(q)])(frameBQ(e - qt, T, bt, qt)));
  n.b2 = b2;
  n.q2 = q2;
}
// Editing an annotation used to leave the old one sitting beside the new one:
// airship ended up with two keys at 1.1, two chord bands on 15.1–15.4, and the
// same tritone note at two anchors — invisible in the roll, because duplicate
// bands draw on top of each other (Josh, 2026-08-26: "something feels wrong
// with the annotation sometimes"). Call this before pushing a new annotation.
// Josh's rules, per type:
//   chord — one band per exact span. A new band REPLACES whatever was on that
//           span, whatever its label; that is what re-labelling a bar means.
//   note  — several notes at one anchor are legitimate and stay. Only a
//           byte-identical text at the same anchor is a duplicate.
//   key   — handled by dropLocalKeyAt (anchor-level).
// Sections are deliberately left alone: nesting is by containment and he has
// not asked for a rule there.
//   analysis — one entry per item (the sheet's prompt id), whatever its
//           anchor. The old one is RETIRED (tombstoned if synced), not just
//           filtered: filtering alone resurrected it on reload (review 2026-
//           10-05 finding 1). putStudyEntry is the write path; this is the
//           net under any other caller.
export function dropSupersededBy(fresh) {
  const sameAnchor = n => sameSpot(n.b1, n.q1, fresh.b1, fresh.q1);
  // chords: the identical span AND the same layer — a chord he stacked over
  // another (layer ≥ 1) stands beside it, never in its place (#1159–#1162);
  // a pedal and a chord never replace each other either (#1177) — only a
  // pedal replaces a pedal on the exact span
  const sameSpan = n => sameChordSpan(n, fresh) && chordLayer(n) === chordLayer(fresh) && isPedal(n) === isPedal(fresh);
  if (fresh.study) { for (const n of S.rollnotes.filter(x => x.study && x.study.item === fresh.study.item)) retireEdited(n); return; }
  if (fresh.songnote) { for (const n of S.rollnotes.filter(x => x.songnote && songNoteKey(x.songnote.title) === songNoteKey(fresh.songnote.title))) retireEdited(n); return; } // one per title; putSongNote refuses a clash before it gets here
  // an entry waiting at the view's start for the chop to go (isWaiting) is not on this span or at this anchor: never replaced
  if (fresh.chord) { for (const n of S.rollnotes.filter(x => x.chord && sameSpan(x) && !isWaiting(x))) retireEdited(n); } // retire, not just filter: a published chord with no tombstone comes back stacked under the new one on reload
  else if (!isDirective(fresh)) {
    const t = (fresh.text || "").trim();
    S.rollnotes = S.rollnotes.filter(n => !(!isDirective(n) && sameAnchor(n) && (n.text || "").trim() === t && !isWaiting(n)));
  }
}

// HIS declared meter for a song that may not be the one open right now
// (Publish all's other-song draft, the ✦ AI read_song tool) — NEVER the
// file's own label (docs/declared-vs-learner-spec.md C8: that leaked into
// notes.txt's header even in Learning). Preference: the "ff1roll-ts-<key>"
// stash tsStashWrite() keeps from finalizeNotes (covers a timesig: that lives
// only in the published sidecar), else a stored "timesig:" annotation for that
// key; neither exists = undeclared, same as a fresh song. The stash reads only
// "declared N/D": before 2026-12-03 setSong wrote the ruler's meter there as a
// plain "N/D" for every song opened (4/4 when he declared nothing), so a plain
// value says nothing about him.
export function tsStashWrite(key, ts) {
  if (!key) return;
  try {
    if (ts) songLS.setItem("ff1roll-ts-" + key, "declared " + ts[0] + "/" + ts[1]);
    else songLS.removeItem("ff1roll-ts-" + key);
  } catch (err) { /* private mode */ }
}
export function declaredTsForKey(key) {
  if (!key) return null;
  const stash = songLS.getItem("ff1roll-ts-" + key);
  if (stash) { const m = /^declared (\d+)\/(\d+)$/.exec(stash); if (m) return [+m[1], +m[2]]; }
  let local = null;
  try { local = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "null"); } catch (err) { local = null; }
  if (Array.isArray(local)) {
    const tsNote = local.find(n => /^timesig:\s*\d+\s*\/\s*\d+/.test(n.text || ""));
    if (tsNote) { const m = /^timesig:\s*(\d+)\s*\/\s*(\d+)/.exec(tsNote.text); if (m) return [+m[1], +m[2]]; }
  }
  return null;
}
// notesTxtForDoc on a capture's own beat (to-do #44 §5): bars of the music's beat from its bar 1,
// a note in the bar of its nearest own 16th, beats and lengths in its own beats, the tempo scaled
export function notesTxtForDocOwn(doc, name, fromBar, toBar, maxChars, g, tsLabel) {
  const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const pn = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
  const barLen = g.beat * g.beatsPerBar, line = b => g.origin + (b - 1) * barLen;
  let end = 0;
  doc.tracks.forEach(t => t.notes.forEach(n => { if (!n.gone) end = Math.max(end, n.t + n.d); }));
  const nBars = Math.max(1, Math.ceil((end - g.origin) / barLen - 1e-9)), first = shownFirstBar(g); // the context's count (shownBarsCount)
  const b0 = Math.max(first, fromBar === undefined || fromBar === null || fromBar === "" ? first : Math.round(+fromBar)), b1 = Math.min(nBars, toBar || nBars);
  const fmt = x => x.toFixed(2).replace(/\.?0+$/, "");
  const beatIn = (t, b) => { let u = (t - line(b)) / (g.beat / 4); if (Math.abs(u - Math.round(u)) <= 0.1) u = Math.round(u); return u / 4 + 1; };
  const bpm = 6e7 / doc.tempos[0].usq * (doc.ppq * 4 / g.ts[1]) / g.beat;
  const L = ["# " + name + " — " + tsLabel + ", " + Math.round(bpm) + "bpm, " + nBars + " bars on the music's own beat" + (b0 > first || b1 < nBars ? " (bars " + b0 + "–" + b1 + " shown)" : ""),
             "# bars count the ruler: the music's own beat from its first downbeat, " + g.beatsPerBar + " beats a bar (the declared count, else four)",
             "# Format: bar N: beat pitch duration-in-beats; duration is GATE TIME, rhythm comes from onset spacing; sharp spelling, no key stated"];
  let size = L.join("\n").length, cut = null;
  doc.tracks.forEach((tr, ti) => {
    const rows = [];
    for (let b = b0; b <= b1; b++) {
      if (cut !== null && b > cut) break;
      const e0 = Math.max(0, noteEdgeTick(b, g)), e1 = noteEdgeTick(b + 1, g);
      const ns = tr.notes.filter(n => !n.gone && n.t >= e0 && n.t < e1);
      if (!ns.length) continue;
      const row = "bar " + b + ": " + ns.map(n => fmt(beatIn(n.t, b)) + " " + pn(n.p) + " " + fmt(n.d / g.beat)).join(", ");
      if (maxChars && size + row.length + 40 > maxChars) { cut = b; break; }
      rows.push(row); size += row.length + 1;
    }
    if (rows.length) { L.push("", "## track " + (ti + 1) + (tr.name ? " (" + tr.name + ")" : "")); L.push(...rows); }
  });
  if (cut !== null) L.push("# (cut at bar " + cut + " to fit — the rest: from_bar " + cut + (b1 < nBars ? ", to_bar " + b1 : "") + ")");
  return L.join("\n");
}
// chop {start, end} (raw ticks): the song is chopped. notes.txt stays in the
// DISPLAYED frame so its bar numbers match the annotations beside it (review
// H3); a passed doc is the whole song (the draft) and is carved here, the open
// song (no doc) is the view already. A header line names the chop.
// pickup: that song's declared pickup in beats (declaredPickupOf its notes, as
// tools/dump_notes.mjs reads it); omitted = the open song's, else none
export function notesTxtFor(doc, key, chop, pickup) { // defaults to the open song; Publish all passes another song's draft // the web-session dump: claude.ai reads text, not .mid binaries
  if (!doc && S.song && (S.chopS || S.chopE !== null)) chop = {start: S.chopS || 0, end: S.chopE};
  else if (doc && chop) doc = {...doc, tracks: doc.tracks.map(tr => ({...tr, notes: carveNotes(tr.notes, chop.start, chop.end)}))};
  doc = doc || S.song; key = key || S.songKey;
  const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const pn = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
  // the meter HE declared, never doc.timesig (the file's own raw label) —
  // the live variable for the song that's actually open, else the best
  // record this device has for a different one (see declaredTsForKey)
  const declared = (S.song && key === S.songKey) ? S.declaredTs : declaredTsForKey(key);
  const ts = declared || [4, 4];
  const tsLabel = declared ? declared[0] + "/" + declared[1] : "4/4? (not declared)";
  // a capture on its own beat (to-do #44 step 7): the Learning ruler's bars — his
  // declared meter and pickup, never Normal mode's found count, never the device's
  // custom grid (review A1: this file is what analysis sessions read)
  const P = pickup !== undefined && pickup !== null ? pickup : S.song && key === S.songKey ? S.declaredPickup || 0 : 0;
  const og = ownBeatGridFor(doc, key, {ts: declared || null, pickup: P, mode: "learning"});
  if (og) {
    const txt = notesTxtForDocOwn(doc, (key || "song").split("/").pop(), undefined, undefined, 0, og, tsLabel).split("\n");
    if (chop) txt.splice(1, 0, "# chop: part of the whole song shown, counted from its own first downbeat; the .mid holds the whole song");
    return txt.join("\n") + "\n";
  }
  const bt = ts[0] * 4 / ts[1] * doc.ppq;
  let end = 0;
  doc.tracks.forEach(t => t.notes.forEach(n => { if (!n.gone) end = Math.max(end, n.t + n.d); }));
  const nBars = Math.ceil(end / bt - 0.05);
  const fmt = x => x.toFixed(2).replace(/\.?0+$/, "");
  const L = [];
  L.push("# " + (key || "song").split("/").pop() + " — " + tsLabel + ", " +
         Math.round(6e7 / doc.tempos[0].usq) + "bpm, " + nBars + " bars");
  if (chop) {
    const qt = doc.ppq * 4 / ts[1], at = t => { const b = Math.floor(t / bt); const q = (t - b * bt) / qt + 1; return "bar " + (b + 1) + (q === 1 ? "" : " beat " + fmt(q)); };
    L.push("# chop: " + (chop.end === null ? at(chop.start) + " on" : at(chop.start) + " through bar " + Math.ceil(chop.end / bt - 1e-9)) +
           " of the whole song shown, as bars 1 through " + nBars + " here; the .mid holds the whole song");
  }
  L.push("# Format: bar N: beat pitch duration-in-quarter-notes");
  // gate-vs-notated: the 08-25 web session read 0.33 gates as triplets and
  // asserted it to Josh twice. Onset spacing is the evidence for rhythm.
  L.push("# duration is GATE TIME (how long the chip held the note), NOT a notated value.");
  L.push("# RHYTHM comes from ONSET SPACING (the beat column), never from duration:");
  L.push("# staccato eighths gate at ~0.33 and are still eighths, not triplets.");
  L.push("# Pitches use sharp spelling; the true key is Josh's to discover — this file states no key.");
  doc.tracks.forEach((tr, ti) => {
    L.push("");
    L.push("## track " + (ti + 1) + (tr.name ? " (" + tr.name + ")" : ""));
    for (let b = 0; b < nBars; b++) {
      const ns = tr.notes.filter(n => !n.gone && n.t >= b * bt && n.t < (b + 1) * bt);
      if (!ns.length) continue;
      L.push("bar " + (b + 1) + ": " + ns.map(n =>
        fmt((n.t - b * bt) / doc.ppq + 1) + " " + pn(n.p) + " " + fmt(n.d / doc.ppq)).join(", "));
    }
  });
  return L.join("\n") + "\n";
}

// (Josh's rule, 2026-08-25, after setting "F mixolydian" over airship's
// committed "key F" produced both). Two defects were in the old predicate:
//   n.added        — only this session's annotations carry it (it isn't
//                    serialized), so the dedupe was structurally unable to
//                    replace a key that had ever been synced. That is the
//                    exact case he hit.
//   n.keydir       — the tonic-only form stores keypartial and leaves keydir
//                    unset, so an "F?" marker survived a real key being set.
//                    Everywhere else in this file tests both forms.
// ANCHOR-level, not bar-level (Josh's ruling, 2026-08-26): a key at 3.1 and a
// key at 3.3 are two different keys and both stand — a modulation gets its
// true beat. Only an exact anchor collision is a replacement. The keyset
// button always sets q1:1, so it still replaces the bar's downbeat key.
export function dropLocalKeyAt(bar, q = 1) {
  const isHit = n => (n.keydir !== undefined || n.keypartial) && sameSpot(n.b1, n.q1, bar, q);
  // a PUBLISHED key (no `added`) dropped without a tombstone came straight back
  // from the repo file on the next load/Publish — two keys at one anchor in a
  // real song. tombstone() skips never-synced notes (they die with saveLocalNotes).
  S.rollnotes.filter(isHit).forEach(n => tombstone(n)); // not .forEach(tombstone): its second argument is a frame
  S.rollnotes = S.rollnotes.filter(n => !isHit(n));
}

// subtract tombstoned deletions (docs/provenance-plan.md P2: factored out of
// loadNotes so publishSong can build the same merge for a song that is not
// open — Bugs found: Publish all re-published a deleted synced note because
// it never subtracted tombstones for a not-open song)
export function subtractTombstones(notes, key) {
  try {
    const tombs = new Set(JSON.parse(localStorage.getItem(tombKeyFor(key)) || "[]"));
    if (tombs.size) {
      const out = notes.filter(n => !tombs.has(noteIdentity(n)));
      // .filter returns a plain new array — carry the custom properties
      // parseRollnotesJSON hangs off the array (version/origin/readOnly/
      // lockReason) along with it, so a not-open annotationsFor(key) (P4,
      // docs/annotations-v2.md) still sees the file's own origin header
      // after tombstones are subtracted, not just when nothing was dropped.
      out.version = notes.version; out.origin = notes.origin;
      out.readOnly = notes.readOnly; out.lockReason = notes.lockReason;
      return out;
    }
  } catch (err) {}
  return notes;
}
// The loop note a capture writes by itself: "loop: 3", "loop: 3.3", and with half a beat "loop: 2.4.5".
export const CAPTURE_LOOP = /^loop: \d+(?:\.\d+){0,2}$/;
// The loop note of a captured song on a player's device, as played: one, and only where the song ends (to-dos #4292, #4298).
// A song read again by a newer reader could keep the old reading's note, beside the new one or alone, and its bars, counted
// at the old tempo, lie somewhere else. And a PlayStation note was counted in the meter its file names, while the ruler is
// 4/4 until a person says otherwise, so a song in 3/4 came back a third too far on.
// list: stored order, resolved (start in ticks); the newest reading stands first. song: the open one (ppq, timesig).
// endTick: where the reading the store holds ends (null: not known): no loop note stands after it. lastTick: where the last
// of its notes ends, for a console whose captures end where they loop (NES, Game Boy): none stands before it. 0 for the
// others. counted: its reader wrote the note in the file's own meter (PlayStation 1 and 2, until 2027-01-02). Of a file that
// opens with a short bar the song keeps the meter after it, while the note was counted in the short one: then the meter
// that puts the note at the end is the one it was counted in.
// → the list with that one loop note, in the ruler's 4/4. Nothing is stored: the record stays as it is.
const LOOP_METERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].flatMap(num => [4, 8, 2, 16, 32].map(den => [num, den]));
export function captureLoopsOne(list, lastTick, endTick = null, {song = S.song, counted = false} = {}) {
  const ppq = song ? song.ppq : 0, slack = ppq / 2; // half a beat: the note stands on a 16th
  const ts = song && song.timesig || [4, 4], frames = counted && endTick !== null ? [[4, 4], ts] : [[4, 4]];
  let had = false;
  const out = [];
  for (const n of list) {
    const m = CAPTURE_LOOP.test(String(n.text || "")) && String(n.text).match(/^loop: (\d+)(?:\.(\d+(?:\.\d+)?))?$/);
    if (!m) { out.push(n); continue; }
    if (had) continue;
    const beats = (bar, q, [num, den]) => ((bar - 1) * num + q - 1) * 4 / den;
    const read = f => ({at: beats(n.b1, n.q1 || 1, f), to: beats(+m[1], m[2] ? +m[2] : 1, f), plain: f[0] === 4 && f[1] === 4});
    const off = r => endTick === null ? 0 : Math.abs(r.at * ppq - endTick), nearest = rs => rs.reduce((x, r) => !x || off(r) < off(x) - 1e-6 ? r : x, null);
    let best = nearest(frames.map(read).filter(r => endTick === null || r.at * ppq <= endTick + slack));
    if (!best && frames.length > 1) {
      const all = LOOP_METERS.map(f => ({...read(f), den: f[1]})), before = r => endTick - r.at * ppq;
      best = nearest(all.filter(r => off(r) <= slack))
        || nearest(all.filter(r => r.den !== 2 && r.den < 16 && before(r) >= -slack && before(r) <= 4.5 * ppq)); // a last note rings on over the repeat, and the reading ends with it
    }
    if (!best || best.at * ppq < lastTick - slack) continue;
    had = true;
    if (best.plain) { out.push(n); continue; }
    const bq = b => [Math.floor(b / 4 + 1e-9) + 1, +(b - Math.floor(b / 4 + 1e-9) * 4 + 1).toFixed(4)], [b1, q1] = bq(best.at), [tb, tq] = bq(best.to);
    out.push({...n, b1, q1, start: best.at * ppq, text: "loop: " + tb + "." + tq});
  }
  return out;
}
// this device's local (never-synced) additions, merged onto `notes` in place
// (and returned) — factored out of loadNotes' local-notes loop, same re-
// derivation (track:/audio:/tempo:/timesig: directives, key: flag) so an
// unsynced audio: note isn't silently missing its clip when built for a
// song that isn't open
export function mergeLocalAdditions(notes, key, fileFrame, ppq = 480) {
  let local = [];
  try { local = LINK_SONGS ? [] : JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); }
  catch (err) { /* corrupted local notes */ }
  // The frame (#1192 review C2, data-safety plan §3). A re-bar, a start chop
  // and a pickup re-express every SYNCED anchor in memory only; the local
  // store keeps added entries alone. So the published layer arrives in the
  // FILE's frame (fileFrame — the caller read it before tombstones dropped a
  // deleted directive; a number = the file's pickup alone, the older call)
  // and must be re-expressed into the frame memory had: the local store's
  // directive when it holds one, else what survives tombstones, else neutral
  // (4/4, no chop, no pickup). reframeList replays the editor's own pure
  // functions (meter, then chop, then pickup), clamp included, BEFORE the
  // (b1, q1, text) dedup below, so every twin matches and nothing stands
  // beside its old-frame self. Pure: a pickup the chop eats is dropped here,
  // never tombstoned (B6.3 — the editor already did, under the right key).
  // A local meter / chop / pickup directive REPLACES the published one of
  // its kind, as the editor's "one per song" filters do.
  const surv = listFrame(notes, ppq);
  const from = fileFrame && typeof fileFrame === "object" ? fileFrame
    : {...surv, P: fileFrame !== undefined && fileFrame !== null ? +fileFrame || 0 : surv.P};
  const lf = listFrame(local, ppq);
  const ts = lf.hasTs ? lf.ts : surv.ts;
  const to = {ts,
    chopS: lf.hasChop ? listFrame(local, ppq, ts).chopS : surv.hasChop ? listFrame(notes, ppq, from.ts).chopS : 0, // a published chop entry is in the file's meter
    P: lf.hasP ? lf.P : surv.hasP ? undefined : 0}; // undefined: the published pickup survives and is re-derived the way the editor's shifts derive it
  if (frameDiffers(from, to)) reframeList(notes, from, to, ppq);
  const dropKind = re => { for (let i = notes.length - 1; i >= 0; i--) if (re.test(notes[i].text || "")) notes.splice(i, 1); };
  if (lf.hasTs) dropKind(/^timesig:/i);
  if (local.some(n => /^chop:\s*start\s*$/i.test(n.text || ""))) dropKind(/^chop:\s*start\s*$/i);
  if (local.some(n => /^chop:\s*end\s*$/i.test(n.text || ""))) dropKind(/^chop:\s*end\s*$/i);
  if (lf.hasP) for (let i = notes.length - 1; i >= 0; i--) if (notes[i].pickup !== undefined) notes.splice(i, 1);
  for (const n of local) {
    liftHeld(n);
    const st = studyFromText(n.text);
    if (st) {
      // an Analysis-sheet entry: its text is the SAME for every answer to one
      // item ("analysis: summary.what done=1"), so the generic text match
      // below would call a re-dictated answer a duplicate of the published
      // one and drop it (review 2026-10-05 finding 1). The body counts; and
      // the local copy is by construction the newer answer, so it replaces
      // a published entry for the same item instead of standing beside it.
      const same = r => r.study && r.study.item === st.item;
      if (notes.some(r => same(r) && r.text === n.text && (r.cnote || "") === (n.cnote || ""))) continue;
      for (let i = notes.length - 1; i >= 0; i--) if (same(notes[i])) notes.splice(i, 1);
      notes.push(deriveNoteTypes([{...n, added: true}])[0] || {...n, added: true});
      continue;
    }
    const sn = songNoteFromText(n.text);
    if (sn) { // a song note: same reasoning as the sheet entry above, keyed by title — the local copy is the newer one
      const same = r => r.songnote && songNoteKey(r.songnote.title) === songNoteKey(sn.title);
      if (notes.some(r => same(r) && r.text === songNoteDirText(sn.title, sn.kind) && (r.cnote || "") === (n.cnote || ""))) continue;
      for (let i = notes.length - 1; i >= 0; i--) if (same(notes[i])) notes.splice(i, 1);
      notes.push(deriveNoteTypes([{...n, added: true}])[0] || {...n, added: true});
      continue;
    }
    if (notes.some(r => r.b1 === n.b1 && r.q1 === n.q1 && r.text === n.text && sameHeld(r, n))) continue; // two chords of one name waiting at the view's start are two chords
    const km = (n.text || "").match(/^key:\s*(\S+(?:\s+[a-z]+)?)/i); // re-derive flag (older saves lack it)
    if (km && n.keydir === undefined) {
      const sf = keyNameToSf(km[1].trim());
      if (sf !== null) n.keydir = sf;
    }
    const derived = deriveNoteTypes([{...n, added: true}])[0] || {...n, added: true};
    notes.push(derived);
  }
  return notes;
}
// repo file + this device's local additions, minus tombstones — the same
// merge loadNotes does for the open song, for any key (docs/provenance-
// plan.md P2: publishSong builds every pending song's annotations this way,
// open or not). No CDN-bridge/stamp-adoption here (those only matter for
// the song actually being opened right now); a caller that needs those uses
// loadNotes instead.
// deploy-lag bridge: a publish from THIS device younger than 10 min beats a
// disagreeing CDN copy (Pages ~10 min, raw.githubusercontent ~5 min). Every
// reader of the repo file goes through it — loadNotes AND annotationsFor:
// publish read past it and wrote the stale copy back (ex-battle-theme,
// 2026-10-13: five sections lost two minutes after they were published)
export function rollnotesStamp(text) { // when a rollnotes file was saved: v2 "stamp", v1 "saved"; 0 = unstamped or not JSON
  try { const j = JSON.parse(text); return (j && (+j.stamp || +j.saved)) || 0; } catch (err) { return 0; }
}
// the published .mid's bytes, hashed: Publish writes it into the rollnotes
// header ("midHash") so a reader can tell the .mid it fetched is the one that
// stamp belongs to, not an older copy from a cache (data-safety B1)
export function midHashOf(bytes) {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); }
  return a.length + ":" + (h >>> 0).toString(16);
}
export function rollnotesMidHash(text) { // the header's midHash, or null (older files, native publishes, annotation-only songs)
  try { const j = JSON.parse(text); return j && typeof j.midHash === "string" ? j.midHash : null; } catch (err) { return null; }
}
export function lastSyncPrefer(key, text) {
  if (LINK_SONGS) return text;
  try {
    const ls = JSON.parse(localStorage.getItem("ff1roll-lastsync-" + key) || "null");
    if (!ls) return text;
    // published at the song's OLD path (base.js movedSongValue): the file at
    // the new path only gets that text by another publish, so the clock means
    // nothing here — the stamps decide. Never an older text over a newer file.
    if (ls.moved) {
      if (text !== null && rollnotesStamp(text) >= rollnotesStamp(ls.text)) { localStorage.removeItem("ff1roll-lastsync-" + key); return text; }
      return typeof ls.text === "string" && ls.text ? ls.text : text;
    }
    // another device published AFTER this device's last publish: the repo copy is the newer save, never hidden behind the bridge (night-roll#19 AC4)
    if (text !== null && rollnotesStamp(text) > rollnotesStamp(ls.text)) { localStorage.removeItem("ff1roll-lastsync-" + key); return text; }
    if (text === ls.text || Date.now() - ls.t > 10 * 60e3) { localStorage.removeItem("ff1roll-lastsync-" + key); return text; } // CDN caught up (or bridge expired)
    return ls.text;
  } catch (err) { return text; } // corrupt bridge: ignore
}
// opts.strict (Publish, night-roll#19 AC4): the list about to be merged and
// written back must be the published one. A cache stand-in may hide another
// device's newer save, and a read that failed for any reason but "not found"
// is not "no annotations yet" (it was read as that, and Publish wrote his
// additions alone over the published list): both refuse, in the music guard's
// words. A folder with no network decides nothing, as there (a folder publish
// works offline). → notes.baseStamp: the stamp of the text that was merged.
export async function annotationsFor(key, opts = {}) {
  const base = key.replace(/\.midi?$/i, "");
  const refuse = () => Object.assign(new Error(base.split("/").pop() + ": couldn't check for a newer save from another device — try again"), {nrRefuse: true});
  let notes = [], baseStamp = 0;
  try {
    let res = await readData("analysis", base + ".rollnotes.json", true);
    if (!res.ok) {
      if (opts.strict && res.status !== 404) throw refuse();
      res = await readData("analysis", base + ".rollnotes", true); // legacy
      if (opts.strict && !res.ok && res.status !== 404) throw refuse();
    }
    if (opts.strict && res.stale) throw refuse();
    const text = lastSyncPrefer(key, res.ok ? await res.text() : null);
    if (opts.strict && text !== null && /^\s*\{/.test(text)) { try { JSON.parse(text); } catch (err) { throw refuse(); } } // a cut-off body parses to no notes at all
    if (text !== null) { notes = parseRollnotes(text); baseStamp = rollnotesStamp(text); }
  } catch (err) {
    if (err && err.nrRefuse) throw err;
    if (opts.strict && !folderActive()) throw refuse(); // the network failed: not "no sidecar yet"
    /* no sidecar yet */
  }
  // version guard (docs/annotations-v2.md P3): this is the ONE place every
  // publish/move reads a not-necessarily-open song's existing annotations
  // before writing — refusing here, before any merge or write, is what
  // "refuses to publish/overwrite" means for a file a newer Night Roll wrote
  if (notes.readOnly) throw new Error(notes.lockReason || ROLLNOTES_LOCK_MSG);
  const fileFrame = listFrame(notes, 480); // the FILE's frame, read before a tombstoned directive is subtracted (#1192 C2); 480: any ppq gives the same bars and beats
  notes = subtractTombstones(notes, key); // tombstones name notes as the FILE has them (B6), so they are subtracted before the reframe
  notes = mergeLocalAdditions(notes, key, fileFrame, 480);
  notes.sort((a, b) => (a.b1 - b.b1) || (a.q1 - b.q1));
  notes.baseStamp = baseStamp;
  return notes; // NOT resolved: resolveNote reads the OPEN song's meter (barTicks/beatTicks), which may not be key's own — a caller that needs .start (bakeTempos) resolves against key's own ppq/timesig itself (resolveNoteWith)
}
// resolveNote, but against an explicit ppq/timesig instead of the globally
// open song's — for filling in a NOT-open song's own .start/.end (bakeTempos
// needs it to place tempo: directives; annotationsFor itself never resolves,
// since serialization doesn't need ticks at all).
// a not-open song's list resolved for baking (publishSong, draftFingerprint):
// under the list's OWN frame — its declared meter (else the file label ts, as
// before) and its pickup. Called with no pickup, a tempo: under a pickup baked
// P beats early (review of the data-safety plan). A start chop: the draft is
// the whole song (bug 2) and the anchors are in the displayed frame, so every
// directive bakes at display + chopS, chopS at its raw tick under the LIST's
// meter, as finalizeNotes carves (review H5) — never d.timesig, the file label.
export function resolveForBake(list, d) {
  // the meter playback uses: declared, else 4/4 (effTs()) — never the
  // file's own label d.timesig, which playback ignores (code review M1)
  const f = listFrame(list, d.ppq);
  const ts = f.ts;
  const cs = f.hasChop ? f.chopS : 0;
  const hf = {ts, chopS: cs, P: f.P, ppq: d.ppq};
  return list.map(n => {
    const r = resolveNoteWith({...n}, d.ppq, ts, f.P);
    if (cs && !/^chop:/i.test(n.text || "")) { r.start += cs; if (r.end !== null) r.end += cs; }
    if (cs && n.held && isHeld(n, hf)) { // waiting before the cut: it bakes at its true tick, not at the cut (the published .mid lost the tempo of the hidden bars)
      r.start = n.held.place[0] * d.ppq;
      if (r.end !== null && n.held.place[1] !== null) r.end = n.held.place[1] * d.ppq;
    }
    return r;
  });
}
export function resolveNoteWith(n, ppq, ts, pickupBeats = 0) { // pickupBeats: that song's own `pickup` (declaredPickupOf its list, #1192 C9) — bar 1 starts P beats in
  const bt = ts[0] * 4 / ts[1] * ppq, qt = ppq * 4 / ts[1], T = (pickupBeats || 0) * qt;
  n.start = T + (n.b1 - 1) * bt + (n.q1 - 1) * qt;
  n.end = n.until ? T + (n.until[0] - 1) * bt + (n.until[1] - 1) * qt : hasEnd(n) ? T + (n.b2 - 1) * bt + (n.q2 || ts[0]) * qt : null;
  return n;
}

// Pure: base tempo events (un-baked — the file's own, before any tempo:
// annotation) + resolved notes (only n.tempodir/n.start are read) + ppq ->
// a new tempo map with sec offsets filled in. Lifted out of finalizeNotes
// (docs/provenance-plan.md P2) so playback (finalizeNotes, below) and
// publish (publishSong) bake the SAME way from the SAME base every time —
// recomputed from scratch on every call, never accumulated, so removing a
// tempo: annotation removes its baked event instead of leaving it behind
// (the "ratchet" bug).
export function bakeTempos(base, notes, ppq) {
  const dirs = notes.filter(n => n.tempodir !== undefined).sort((a, b) => a.start - b.start);
  if (!dirs.length) return base.map(t => ({...t}));
  const evs = base.filter(t => t.tick < dirs[0].start).map(t => ({tick: t.tick, usq: t.usq}));
  if (!evs.length) evs.push({tick: 0, usq: Math.round(6e7 / dirs[0].tempodir)});
  for (const d of dirs) evs.push({tick: Math.max(0, Math.round(d.start)), usq: Math.round(6e7 / d.tempodir)});
  const byTick = new Map();
  for (const e of evs) byTick.set(e.tick, e); // same tick: the directive wins
  const sorted = [...byTick.values()].sort((a, b) => a.tick - b.tick);
  let sec = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) sec += (sorted[i].tick - sorted[i - 1].tick) / ppq * sorted[i - 1].usq / 1e6;
    sorted[i].sec = sec;
  }
  return sorted;
}
// Pure, same shape as bakeTempos (docs/provenance-plan.md Q9 — a declared
// meter bakes wherever tempo bakes): base timesig events (the file's own,
// un-declared) + resolved notes (only n.tsdir/n.start are read) -> a new
// [{tick, num, den}] list, baked fresh from the same base every publish,
// never accumulated. Today there's only ever ONE timesig: annotation (the
// editor keeps "one meter per song" — declaring a new one replaces it,
// re-barring), so in practice this returns either the base unchanged (no
// declaration: "written back verbatim", Q6) or one event at the
// declaration's own tick — written as a list, not a single pair, so a
// future multi-meter song and an import's own pre-declaration history
// (base) both round-trip correctly.
export function bakeMeter(base, notes) {
  const dirs = notes.filter(n => n.tsdir).sort((a, b) => a.start - b.start);
  if (!dirs.length) return base.map(t => ({...t}));
  const evs = base.filter(t => t.tick < dirs[0].start).map(t => ({tick: t.tick, num: t.num, den: t.den}));
  if (!evs.length) evs.push({tick: 0, num: dirs[0].tsdir[0], den: dirs[0].tsdir[1]});
  for (const d of dirs) evs.push({tick: Math.max(0, Math.round(d.start)), num: d.tsdir[0], den: d.tsdir[1]});
  const byTick = new Map();
  for (const e of evs) byTick.set(e.tick, e); // same tick: the directive wins
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
}

export function annoRestore(str) {
  const arr = JSON.parse(str);
  const bar0 = jsonListDeclaresPickup(arr.map(e => e.j));
  S.rollnotes = deriveNoteTypes(arr.map(e => jsonToRawNote(e.j, bar0))).map(resolveNote);
  S.rollnotes.forEach((n, i) => {
    n.added = arr[i].a;
    // the file identity rides the undo step (annoSnapshot), kept only for the file it was read from
    if (arr[i].f && S.fileTok && arr[i].k === S.fileTok) n.fid = arr[i].f === 1 ? JSON.stringify(arr[i].j) : arr[i].f;
  });
}
// Each entry of a list just read from the published file gets `fid`: its
// identity as the file has it (what a tombstone must name, fileIdentity).
// Memory only — no writer emits it. `text` names the file (S.fileTok).
export function markFileIds(list, text) {
  S.fileTok = rollnotesStamp(text).toString(36) + ":" + String(text || "").length.toString(36);
  for (const n of list) n.fid = noteIdentity(n);
}
// Re-express every bar-anchored entry of `list` from the frame whose bar 1
// starts at oldT to the one starting at newT, through absolute time: the
// music under each annotation does not move by one tick, only its number
// changes (#1192 §3.2). PURE over the list it is given (review C2: the merge
// reframes a published list before it meets the local store), with bt/qt
// passed in so a not-open song can be reframed in beat units (bt = beats per
// bar, qt = 1). Skips the chop directives (RAW coordinates) and the song-level
// entries (the pickup itself among them); opaque entries MOVE — an unknown
// type is a thing at a place (web shiftAnchors already moved them; native's
// reframe drops its opaque skip for this function only). A chord's end goes
// through setEndUnits (#1179's one to/until rule); loop text is rewritten and
// may name bar 0 (C8: a loop back to the pickup is `loop: 0.4`). Round trip
// is exact: T is on the 16th grid and beats may be fractional.
export function reframeAnchors(list, oldT, newT, bt, qt) {
  if (oldT === newT) return list;
  return remapAnchors(list, oldT, newT, bt, qt, t => t);
}
// the one anchor rewrite: each entry's ticks in the OLD frame → f(tick) in
// absolute time → [bar, beat] in the NEW frame (reframeAnchors: f = identity;
// shiftAnchors: f = a clamped shift)
export function remapAnchors(list, oldT, newT, bt, qt, f, src) { // src: Map(entry → {start, end}) — its place in the old frame when that is not its anchors (an entry waiting before a start chop)
  const beats = bt / qt;
  const tickOf = (b, q) => oldT + (b - 1) * bt + (q - 1) * qt;
  const conv = (b, q) => frameBQ(f(tickOf(b, q)), newT, bt, qt);
  const fmtQ = q => +q.toFixed(4);
  for (const n of list) {
    if (isChopAnno(n) || isSongLevelAnno(n)) continue;
    const o = src && src.get(n);
    const endTick = !hasEnd(n) ? null : o && o.end !== null ? o.end : (n.until ? tickOf(n.until[0], n.until[1]) : tickOf(n.b2, (n.q2 || beats) + 1)); // the EXCLUSIVE end
    const [b1, q1] = o ? frameBQ(f(o.start), newT, bt, qt) : conv(n.b1, n.q1 || 1);
    n.b1 = b1; n.q1 = fmtQ(q1);
    if (hasEnd(n) && n.chord) setEndUnits(n, f(endTick), bt, qt, newT); // #1179: a chord's end slides exactly and is re-expressed as to/until by the one rule
    else if (hasEnd(n)) { const [b2, q2] = frameBQ(Math.max(minEndTick(newT, bt, qt), f(endTick)) - qt, newT, bt, qt); n.b2 = b2; n.q2 = fmtQ(q2); } // inclusive last beat, as `to` stores it
    const lm = (n.text || "").match(/^loop:\s*(\d+)(?:\.(\d+(?:\.\d+)?))?/);
    if (lm) {
      const [lb, lq] = conv(+lm[1], lm[2] ? +lm[2] : 1);
      n.text = "loop: " + lb + "." + (+lq.toFixed(2)); // always the explicit B.Q the editor writes, so set → remove gives the bytes back
    }
  }
  return list;
}
// Two-tap confirmation for meter changes that move annotations: re-express
// every annotation's anchors under a new meter so they stay glued to the
// MUSIC (bar.beat is a coordinate system; changing the meter re-bars).
// shiftAnchors: shift every non-chop annotation in DISPLAYED space (start-chop
// add/remove). The downbeat Josh marked is a place in the music like every
// other anchor (#1192 review C4): the pickup LENGTH is re-derived so bar 1
// stays on the same music — P' = (T + delta) / qt. A P' that falls to ≤ 0
// (the chop ate the pickup) or past one bar (the chop's removal put more than
// a bar before the downbeat) removes the pickup; the caller's warning names
// it (pickupAfterShift, below, is what the warning reads).
export function pickupAfterShift(deltaTicks) { // → the pickup length (beats) a shift leaves, or 0 = removed
  return pickupAfterShiftIn(pickupTicks(), deltaTicks, beatTicks(), beatsPerBarDisp());
}
function pickupAfterShiftIn(T, deltaTicks, qt, beats) {
  const P = (T + deltaTicks) / qt;
  return P > 1e-9 && P <= beats + 1e-9 ? +P.toFixed(4) : 0;
}
// The open song's start-chop shift. Returns the pickup entries the shift
// removed: the CALLER tombstones them (review B6.3), in the frame it read
// before the shift — the pure shiftAnchorsIn below also runs inside a load.
export function shiftAnchors(deltaTicks) {
  const r = shiftAnchorsIn(S.rollnotes, deltaTicks, effTs(), S.song.ppq, S.declaredPickup || 0, S.chopS || 0);
  S.declaredPickup = r.P || null; // resolveNote reads it; finalizeNotes re-derives it from the list the same way
  return r.dropped;
}
// ---- Annotations waiting before a start chop (to-do #848,
// docs/plans/2026-12-16-start-chop-held-annotations.md). The clamp below is
// not reversible, so an entry it catches keeps the clamped at/to/until (what
// every older build reads) and carries its TRUE place beside them:
//   held: {place: [start, end], as: [start, end]}
// quarter notes from tick 0 of the WHOLE song (raw, like the chop directive):
// independent of the chop, the meter, the pickup and the ppq. place's end is
// exclusive, null = no end. `as` is where the clamp put the entry (heldSpan).
// held COUNTS only while the entry still resolves to `as` in its list's own
// frame (isHeld): an entry an older build moved or resized after the clamp
// keeps the place that build gave it. Native: Held.swift, the same numbers.
const HELD_TOL = 0.01; // a 16th is 0.25; the 4-decimal beats every build writes are within 0.0002
const heldR6 = x => x === null ? null : +(+x).toFixed(6);
export function heldFrom(v) { // a file's or the local store's value, or null for anything else
  const pair = p => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && Number.isFinite(p[0]) && (p[1] === null || (typeof p[1] === "number" && Number.isFinite(p[1])));
  return v && typeof v === "object" && pair(v.place) && pair(v.as) ? {place: [v.place[0], v.place[1]], as: [v.as[0], v.as[1]]} : null;
}
// a local-store entry: an older tab keeps only `extra`, so the store holds held there (saveLocalNotes)
export function liftHeld(n) {
  if (n.held || !n.extra || !n.extra.held) return n;
  const h = heldFrom(n.extra.held);
  if (!h) return n;
  n.held = h;
  n.extra = {...n.extra}; delete n.extra.held;
  if (!Object.keys(n.extra).length) delete n.extra;
  return n;
}
export function sameHeld(a, b) {
  if (!a.held || !b.held) return !a.held === !b.held;
  const eq = (x, y) => x === null ? y === null : y !== null && Math.abs(x - y) <= HELD_TOL;
  return eq(a.held.place[0], b.held.place[0]) && eq(a.held.place[1], b.held.place[1]);
}
// fr = {ts, chopS (raw ticks), P, ppq}: the frame the entry's anchors are in.
// → [start, end] where the anchors put it, in quarter notes from the whole
// song's start. The end is what every build's re-bar, chop shift and pickup
// change keep on its tick: a chord's exclusive end; for any other entry the
// START of its inclusive last beat (the `to` anchor itself — a beat-long end
// changes length when a re-bar changes the beat). From the bars and beats,
// never from rounded ticks: any ppq gives the same numbers.
export function heldSpan(n, fr) {
  const unit = 4 / fr.ts[1], beats = fr.ts[0], cutQ = (fr.chopS || 0) / fr.ppq, P = fr.P || 0;
  const q = (b, k) => cutQ + (P + (b - 1) * beats + (k - 1)) * unit;
  const end = !hasEnd(n) ? null : n.chord ? (n.until ? q(n.until[0], n.until[1]) : q(n.b2, (n.q2 || beats) + 1)) : q(n.b2, n.q2 || beats);
  return [q(n.b1, n.q1 || 1), end];
}
export function isHeld(n, fr) { // the guard: the entry still sits where the clamp put it
  if (!n.held || n.opaque) return false;
  const [s, e] = heldSpan(n, fr), [as, ae] = n.held.as;
  return Math.abs(s - as) <= HELD_TOL && (e === null ? ae === null : ae !== null && Math.abs(e - ae) <= HELD_TOL);
}
// the open song's: an entry that only waits at the view's start for the chop to go
export function isWaiting(n) { return !!(n && n.held && S.song && S.song.ppq && isHeld(n, {...annoFrame(), ppq: S.song.ppq})); }
// an edit that left the place alone (a re-worded chord) goes on waiting
export function keepHeld(fresh, orig) {
  if (!orig || !orig.held || fresh.held) return fresh;
  const u = n => Array.isArray(n.until) ? n.until.join() : "";
  if (fresh.b1 === orig.b1 && (fresh.q1 || 1) === (orig.q1 || 1) && (hasEnd(fresh) ? fresh.b2 : null) === (hasEnd(orig) ? orig.b2 : null) &&
      (fresh.q2 || null) === (orig.q2 || null) && u(fresh) === u(orig)) fresh.held = {place: [...orig.held.place], as: [...orig.held.as]};
  return fresh;
}
// Pure over `list` (data-safety plan §3): every non-chop anchor shifts by
// deltaTicks in DISPLAYED space under meter ts; a pickup P is re-derived so
// bar 1 stays on its music, and its entries are spliced out when the shift
// leaves none. An anchor that lands before the view is still WRITTEN at the
// view's start, as every build reads it, and gets `held` (above), so the
// shift is reversible: the source of each entry is held.place while its guard
// holds, else its own anchors. cutOld = the start chop's raw tick the list is
// in before the shift. → {P: the pickup after, dropped: entries removed}
export function shiftAnchorsIn(list, deltaTicks, ts, ppq, P, cutOld = 0) {
  const unit = ppq * 4 / ts[1], bt = ts[0] * unit, oldT = (P || 0) * unit;
  const P2 = P ? pickupAfterShiftIn(oldT, deltaTicks, unit, ts[0]) : 0;
  const frOld = {ts, chopS: cutOld || 0, P: P || 0, ppq}, frNew = {ts, chopS: (cutOld || 0) - deltaTicks, P: P2, ppq};
  const src = new Map(), was = new Map(), from = new Map();
  for (const n of list) {
    if (isChopAnno(n) || isSongLevelAnno(n)) continue;
    if (n.held && isHeld(n, frOld)) {
      was.set(n, n.held);
      src.set(n, {start: n.held.place[0] * ppq - frOld.chopS, end: n.held.place[1] === null ? null : n.held.place[1] * ppq - frOld.chopS});
    }
    delete n.held; // a stale one ends here: the entry's own anchors are its place
    if (n.opaque) continue; // an unknown type moves by its anchors alone, as before
    if (src.has(n)) from.set(n, src.get(n));
    else { const r = resolveNoteWith({...n}, ppq, ts, P || 0); from.set(n, {start: r.start, end: hasEnd(n) ? r.end : null}); }
  }
  remapAnchors(list, oldT, P2 * unit, bt, unit, t => Math.max(0, t + deltaTicks), src);
  if (frNew.chopS > 0) for (const [n, o] of from) {
    if (o.start + deltaTicks >= -1e-6) continue;
    const w = was.get(n);
    n.held = {place: w ? [...w.place] : [heldR6((o.start + frOld.chopS) / ppq), o.end === null ? null : heldR6((o.end + frOld.chopS) / ppq)],
              as: heldSpan(n, frNew).map(heldR6)};
  }
  const dropped = [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (!P || list[i].pickup === undefined) continue;
    if (P2) { list[i].pickup = P2; list[i].text = pickupDirText(P2); }
    else dropped.unshift(...list.splice(i, 1));
  }
  return {P: P2, dropped};
}
// The meter changes, the downbeat does not (#1192 §3.3): the pickup is
// rewritten so T in TICKS is preserved (P' = T / qt'). A P' longer than the
// new bar is the caller's refusal (meterFitsPickup) — nothing moves then.
export function meterFitsPickup(newTs) { // null = fine, else the plain reason the re-bar is refused
  if (!S.declaredPickup) return null;
  const newUnit = S.song.ppq * 4 / newTs[1], P = pickupTicks() / newUnit;
  return P <= newTs[0] + 1e-9 ? null : "the pickup is longer than a " + newTs[0] + "/" + newTs[1] + " bar — remove the pickup first";
}
export function convertAnchors(oldTs, newTs) {
  const P = convertAnchorsIn(S.rollnotes, oldTs, newTs, S.song.ppq, S.declaredPickup || 0);
  if (S.declaredPickup) S.declaredPickup = P;
}
// Pure over `list` (data-safety plan §3): every anchor re-expressed from
// oldTs to newTs through absolute time; bar 1's tick T (pickup P counted
// beats of oldTs) is kept, so the pickup entries are rewritten to T in the
// new beat. Beats are rounded as remapAnchors rounds them, so a conversion
// and its inverse give the file's bytes back (a tombstone must match them).
// → the pickup after (0 = none).
export function convertAnchorsIn(list, oldTs, newTs, ppq, P) {
  const oldUnit = ppq * 4 / oldTs[1], newUnit = ppq * 4 / newTs[1];
  const oldBt = oldTs[0] * oldUnit, newBt = newTs[0] * newUnit;
  const T = (P || 0) * oldUnit; // bar 1's tick, kept
  const conv = (b, q) => { const [b2, q2] = frameBQ(T + (b - 1) * oldBt + (q - 1) * oldUnit, T, newBt, newUnit); return [b2, +q2.toFixed(4)]; };
  // an entry waiting before a start chop stays where the clamp put it; its `as` follows the re-bar (held.place is absolute and does not move)
  const cut = listFrame(list, ppq, oldTs).chopS;
  const waiting = list.filter(n => n.held && isHeld(n, {ts: oldTs, chopS: cut, P: P || 0, ppq}));
  const reHold = P2 => { for (const n of waiting) n.held = {place: [...n.held.place], as: heldSpan(n, {ts: newTs, chopS: cut, P: P2, ppq}).map(heldR6)}; };
  for (const n of list) {
    if (isSongLevelAnno(n)) continue;
    const endTick = hasEnd(n) ? (n.until ? T + (n.until[0] - 1) * oldBt + (n.until[1] - 1) * oldUnit : T + (n.b2 - 1) * oldBt + (n.q2 || oldTs[0]) * oldUnit) : null;
    [n.b1, n.q1] = conv(n.b1, n.q1 || 1);
    if (hasEnd(n) && n.chord) setEndUnits(n, endTick, newBt, newUnit, T); // #1179: re-barred, still exact, same to/until rule
    else if (hasEnd(n)) [n.b2, n.q2] = conv(n.b2, n.q2 || oldTs[0]);
    const lm = (n.text || "").match(/^loop:\s*(\d+)(?:\.(\d+(?:\.\d+)?))?/);
    if (lm) {
      const [lb, lq] = conv(+lm[1], lm[2] ? +lm[2] : 1);
      n.text = "loop: " + lb + "." + (+lq.toFixed(2)); // the explicit B.Q form (the editor's), stable across conversions
    }
  }
  if (!P) { reHold(0); return 0; }
  const P2 = +(T / newUnit).toFixed(4); // the length in the NEW counted beat; T itself did not move
  reHold(P2);
  for (const n of list) if (n.pickup !== undefined) { n.pickup = P2; n.text = pickupDirText(P2); }
  return P2;
}
// A list's frame, as finalizeNotes derives it: the first timesig: (else
// neutral 4/4), the first `chop: start` as a RAW tick under that meter (or
// under `ts` when given: a published chop read after its meter was
// tombstoned is still in the file's meter), the last pickup. The has* flags
// tell "declared" from "neutral" for the merge.
const FRAME_TS_RE = /^timesig:\s*(\d+)\s*\/\s*(\d+)/i;
export function listFrame(list, ppq, tsOver) {
  let ts = null, cs = null, P = 0, hasP = false;
  for (const n of list) {
    const t = n.text || "";
    if (!ts) { const m = FRAME_TS_RE.exec(t); if (m) ts = [+m[1], +m[2]]; }
    if (!cs && /^chop:\s*start\s*$/i.test(t)) cs = n;
    const pm = n.pickup !== undefined && n.pickup !== null ? +n.pickup : (t.match(PICKUP_RE) ? +t.match(PICKUP_RE)[1] : null);
    if (pm !== null) { P = pm > 0 ? pm : 0; hasP = pm > 0; }
  }
  const hasTs = !!ts;
  ts = ts || [4, 4];
  const m = tsOver || ts, unit = ppq * 4 / m[1], bt = m[0] * unit;
  const chopS = cs ? Math.max(0, Math.round((cs.b1 - 1) * bt + ((cs.q1 || 1) - 1) * unit)) : 0;
  return {ts, chopS, P, hasTs, hasChop: !!cs, hasP};
}
// the frame the open song's anchors are in: what finalizeNotes last derived
// (meter, carve offset, pickup) — not re-read from the list, which the editor
// changes (a retired directive, a filter) before finalizeNotes runs again
export function annoFrame() { return {ts: effTs(), chopS: S.chopS || 0, P: S.declaredPickup || 0}; }
function frameDiffers(a, b) {
  return a.ts[0] !== b.ts[0] || a.ts[1] !== b.ts[1] || (a.chopS || 0) !== (b.chopS || 0) ||
    (b.P !== undefined && b.P !== null && Math.abs((a.P || 0) - b.P) > 1e-9);
}
// Re-express `list` from frame `from` to frame `to` (both {ts, chopS, P};
// to.P undefined = re-derive it, as the editor's chop shift does) by the
// editor's own pure functions: the meter (T kept), then the start chop
// (clamp and pickup re-derivation included), then the pickup through
// absolute time. Raw ticks are kept throughout, so the order is free; this
// one is the order a re-derived pickup needs. → {P, dropped: pickup entries
// removed}. Never writes storage (review B6.3).
export function reframeList(list, from, to, ppq) {
  let P = from.P || 0;
  const dropped = [];
  if (from.ts[0] !== to.ts[0] || from.ts[1] !== to.ts[1]) P = convertAnchorsIn(list, from.ts, to.ts, ppq, P);
  if ((from.chopS || 0) !== (to.chopS || 0)) { const r = shiftAnchorsIn(list, (from.chopS || 0) - (to.chopS || 0), to.ts, ppq, P, from.chopS || 0); P = r.P; dropped.push(...r.dropped); }
  if (to.P !== undefined && to.P !== null && Math.abs(P - to.P) > 1e-9) {
    const unit = ppq * 4 / to.ts[1];
    reframeAnchors(list, P * unit, to.P * unit, to.ts[0] * unit, unit);
    P = to.P;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].pickup === undefined) continue;
      if (P) { list[i].pickup = P; list[i].text = pickupDirText(P); }
      else dropped.unshift(...list.splice(i, 1));
    }
  }
  return {P, dropped};
}
// A synced note's identity AS THE PUBLISHED FILE HAS IT (review B6.2): after
// an unpublished re-bar / chop / pickup the note in memory is in the new
// frame, the file still in the old; a tombstone of the new-frame bytes
// matched nothing and the note came back on reload. `from` = the frame the
// note's anchors are in now (default: the open list's); S.fileFrame is set
// by loadNotes from the file before tombstones, and by markPublished.
// The frame alone cannot always answer: a start chop holds every anchor
// before the cut at the view's start, so two places in the file are one in
// memory and the way back is lost — a deleted or re-typed entry from before
// the cut left a tombstone that matched nothing and came back on reload
// (to-do #829). So a synced entry carries the file's own bytes, `fid`
// (markFileIds, at load); the frame arithmetic is the fallback for an entry
// without one (published in this session, or restored by an older undo step).
export function fileIdentity(n, from) {
  if (typeof n.fid === "string") return n.fid;
  const to = S.fileFrame;
  if (!to || !S.song || !S.song.ppq) return noteIdentity(n);
  from = from || annoFrame();
  if (!frameDiffers(from, to)) return noteIdentity(n);
  const c = {...n};
  if (Array.isArray(n.until)) c.until = [...n.until];
  reframeList([c], from, to, S.song.ppq);
  return noteIdentity(c);
}
// "The song start" for a directive (#1192 review C3): tick 0 — [0, beats − P + 1]
// with a pickup, [1, 1] without — so a meter/key/tempo declared "at the start"
// governs the pickup too and bakeMeter keeps writing its one event at tick 0.
export function songStartAnchor(ts) { // ts: the meter the anchor is written in (a re-bar passes the NEW one — effTs() still holds the old until finalizeNotes)
  const unit = ts ? S.song.ppq * 4 / ts[1] : beatTicks(), bt = ts ? ts[0] * unit : barTicks();
  const [b, q] = frameBQ(0, (S.declaredPickup || 0) * unit, bt, unit);
  return {b1: b, q1: +q.toFixed(4)};
}
// The pickup's one write path (the note editor, the Go to bar sheet, Ask):
// P = the new length in counted beats (0 = remove). Re-expresses every other
// anchor through absolute time (reframeAnchors), replaces the entry (a synced
// one is retired with a tombstone), returns the fresh entry (null on remove).
// No two-tap here — the callers own the warning (pickupOthersCount is its N)
// and the undo step (annoSnapshot before, one `anno` entry). Throws in plain
// words on a bad length; nothing changed then.
export function pickupOthersCount() { return S.rollnotes.filter(n => !isChopAnno(n) && !isSongLevelAnno(n)).length; }
// P is counted in the beats the ruler shows: on a capture's own beat (g) its beats,
// snapped to its 16ths and held under its bar, returned in the FILE's beats (what
// `pickup:` stores, 4 decimals); no grid: the file's beats, as always
export function pickupCheck(P, g = null) { // → the snapped length in file beats, or throws
  const beats = g ? g.beatsPerBar : beatsPerBarDisp();
  if (!Number.isFinite(P) || P < 0) throw new Error("a pickup is a length in beats — 1, 1.5, 0.5…");
  const snapped = Math.round(P * 4) / 4; // the editor's 16th grid
  if (snapped > beats + 1e-9) throw new Error("a pickup is less than a bar — for a longer intro, label it a section");
  return g ? +(snapped * g.beat / beatTicks()).toFixed(4) : snapped;
}
export function applyPickup(P, cnote) { return applyPickupLen(pickupCheck(+P), cnote); } // P in the file's beats, checked and snapped
// Pn: a length pickupCheck(P, g) already returned, or a stored one kept as is —
// never re-snapped (an own-beat length is off the file's 16ths)
export function applyPickupLen(Pn, cnote) {
  if (S.rollnotesReadOnly) throw new Error(S.rollnotesLockReason || ROLLNOTES_LOCK_MSG); // version guard, docs/annotations-v2.md P3
  Pn = +(+Pn).toFixed(4);
  if (!Number.isFinite(Pn) || Pn < 0) throw new Error("a pickup is a length in beats — 1, 1.5, 0.5…");
  const bt = barTicks(), qt = beatTicks(), oldT = pickupTicks(), newT = Pn * qt;
  reframeAnchors(S.rollnotes, oldT, newT, bt, qt);
  for (const n of S.rollnotes.filter(n => n.pickup !== undefined)) retireEdited(n); // one per song; a synced one needs the tombstone to stay gone
  S.declaredPickup = Pn || null;
  if (!Pn) { S.rollnotes.forEach(resolveNote); return null; }
  const fresh = {b1: 1, q1: 1, b2: null, q2: null, text: pickupDirText(Pn), pickup: Pn, added: true};
  if (cnote) fresh.cnote = cnote;
  S.rollnotes.push(fresh);
  S.rollnotes.forEach(resolveNote);
  return fresh;
}

export function stampChordBand(tick, durTicks, sym) { // the matching ruler annotation
  // end via setEndBQ (inclusive last beat): deriving it from the last tick
  // rounded every band up a beat, so bar-long chords overlapped (Josh, 2026-09-12)
  const fresh = {text: sym, chord: true, added: true};
  setAnchorBQ(fresh, tick);
  setEndBQ(fresh, tick + durTicks);
  dropSupersededBy(fresh); // one band per span, same as the dialog path
  S.rollnotes.push(resolveNote(fresh));
}
