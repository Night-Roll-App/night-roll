import { S } from "../state.js";
import { countUndoKind } from "../platform/usage.js";
import { noteToJSON } from "./rollnotes.js";
import { fileIdentity } from "./rollnotes.js";
import { rawTwin } from "./rollnotes.js";
import { trackDirText, resolveNote } from "./rollnotes.js";
import { newTrackEra } from "./eras.js";
import { prof } from "../state.js";
import { notesStoreKey } from "./rollnotes.js";
import { updateSyncBtn } from "../hooks.js";
import { updateSongBtn } from "../hooks.js";
import { editableSong } from "./song.js";
import { scheduleBackupFlush } from "../hooks.js";
import { logDebug } from "../hooks.js";
import { scheduleAnalysisRecompute } from "../gen/analysis.js";
import { isComposition } from "./provenance.js";
import { saveDraft } from "./versions.js";
import { computeSongEnd } from "./song.js";
import { updateSongMeta } from "../hooks.js";
import { scheduleUndoSave } from "./undo-persist.js";
import { songLS } from "../platform/songstore.js";

// ---------------------------------------------------------------- edits
export function editsKey() { return S.songKey ? "ff1roll-edits-" + S.songKey : null; }
// Policy for an overlay found on a local/ song. No build writes one any more,
// so it is an old build's, with no stamp saying which draft it was built on —
// on Josh's iPad (2026-10-02) the draft was older than it; elsewhere the
// draft is newer and already holds it. So keep notes over guessing (a
// doubled note is recoverable, a lost one is not):
//  - an added note goes in unless the song already has a note on that track
//    with the same start, pitch and length (no doubling);
//  - a removed id ("ti:ni") is NOT replayed: it indexes the song as it was
//    then, and after Insert bars or a rewrite of the draft it names a
//    different note. Skipped ids go to the debug log;
//  - the overlay stays until the merged draft is written AND read back
//    holding every note it added; then it moves aside to
//    ff1roll-retired-edits-<key>@<ms> — never deleted.
export function overlayNoteSig(ti, n) { return ti + ":" + n.t + ":" + n.p + ":" + n.d; }
// Clear edits clears the overlay; on a local song the overlay is no edit
// store, only an old build's leftover waiting to be folded — never offered
export function updateClearBtn() {
  const has = editsKey() && !isLocalDraft() && localStorage.getItem(editsKey());
  document.getElementById("clearbtn").style.display = has ? "" : "none";
}
// imported local MIDIs live under local/ — draft-backed and editable on this
// device, but with no repo path: never synced, never committed
export function isLocalDraft() { return !!S.songKey && S.songKey.startsWith("local/"); }

export function pushUndo(entry) { countUndoKind(entry && entry.kind); S.editUndo.push(entry); S.editRedo = []; scheduleUndoSave(); } // a fresh edit forks history
// Track add/delete are undo steps too (Josh, 2026-09-12: a deleted track was
// gone for good). Deleting used to wipe the history because entries hold track
// indexes; LIFO makes that unnecessary — nothing older can be reached until the
// delete itself is undone, which puts the track back at the same index.
export function addTrackUndoable(track) { // push a track and return its index; caller records the undo
  const era = newTrackEra(); // a song with versions: a new track is in the one that is on, and its track: line says so
  if (era && !track.era) {
    track.era = era;
    if (era === "8-bit" && S.song.tracks.some(tr => tr.eraFirst)) track.eraFirst = true;
    const d = {name: track.name || "tr" + (S.song.tracks.length + 1), era, first: track.eraFirst};
    if (!S.rollnotes.some(n => n.trackdir && n.trackdir.name.toLowerCase() === d.name.toLowerCase())) {
      S.rollnotes.push(resolveNote({b1: 1, q1: 1, b2: null, q2: null, text: trackDirText(d), trackdir: d, added: true}));
      saveLocalNotes();
    }
  }
  S.song.tracks.push(track);
  if (S.song.rawNotes) S.song.rawNotes.push([]);
  S.trackState.push({muted: false, solo: false});
  return S.song.tracks.length - 1;
}

// Every new note on the roll goes through here: it joins rawNotes too (the
// chop's source, which Save As copies) with its ri link, so later edits to it
// mirror there. Pushed onto tr.notes alone, a pasted/Drummer/AI note's later
// moves and deletes never reached rawNotes, and Save As undid them (Death
// March, 2026-10-28). syncRawNotes (model/rollnotes.js) is the safety net.
export function addSongNote(ti, n) {
  S.song.tracks[ti].notes.push(n);
  const raw = S.song.rawNotes && S.song.rawNotes[ti];
  if (raw) n.ri = raw.push(rawTwin(n, n.t + S.chopS, n.d, S.song.tracks[ti])) - 1;
  return n;
}

export function annoSnapshot() { // full annotation-layer state, INCLUDING added flags
  return JSON.stringify(S.rollnotes.map(n => {
    const j = noteToJSON(n);
    if (typeof n.fid !== "string" || !S.fileTok) return {j, a: !!n.added};
    return {j, a: !!n.added, f: n.fid === JSON.stringify(j) ? 1 : n.fid, k: S.fileTok}; // the file's identity (fileIdentity): 1 = these bytes
  }));
}
annoSnapshot = prof("annoSnapshot", annoSnapshot); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()
// tombstones (2026-08-19, handoff item): deletions of SYNCED annotations get
// a persistence path — identities recorded per song, subtracted at load,
// cleared when a Sync commits the post-deletion file as the new canon
export function tombKey() { return tombKeyFor(S.songKey); }
export function tombKeyFor(key) { return "ff1roll-tombs-" + key; } // parameterized: publishSong clears a not-open song's tombstones too (Bugs found, docs/provenance-plan.md)
export function noteIdentity(n) { return JSON.stringify(noteToJSON(n)); }
// `frame`: the frame n's anchors are in, when the caller has already changed
// the list's (shiftAnchors' dropped pickup); default = the open list's. The
// identity is always the FILE's (fileIdentity, data-safety B6): loadNotes
// subtracts tombstones from the file as read, before any reframe.
export function tombstone(n, frame) {
  if (!S.songKey || n.added) return; // never-synced notes die with saveLocalNotes
  try {
    const t = JSON.parse(localStorage.getItem(tombKey()) || "[]");
    t.push(fileIdentity(n, frame));
    localStorage.setItem(tombKey(), JSON.stringify(t));
  } catch (err) {}
}

export function saveLocalNotes() {
  if (!notesStoreKey()) return;
  const local = S.rollnotes.filter(n => n.added).map(n =>
    ({b1: n.b1, q1: n.q1, b2: n.b2, q2: n.q2, until: n.until || undefined, text: n.text,
      section: n.section || undefined, chord: n.chord || undefined,
      cnote: n.cnote || undefined, roman: n.roman || undefined, no5: n.no5 || undefined, layer: n.layer || undefined, pedal: n.pedal || undefined, keydir: n.keydir, ai: n.ai || undefined, topic: n.topic || undefined, // ai: the ✦ AI-estimate tag survives a reload like the rest of the note
      extra: n.held ? {...(n.extra || {}), held: n.held} : n.extra || undefined})); // held (to-do #848) rides in extra: a cached older tab keeps only that field of the store; extra: a newer build's fields ride the unsynced store too (model/rollnotes.js ROLLNOTES_FIELDS)
  if (local.length) songLS.setItem(notesStoreKey(), JSON.stringify(local));
  else songLS.removeItem(notesStoreKey());
  scheduleUndoSave(); // an annotation edit saves no draft, but its undo step still follows it to disk
  updateSyncBtn();
  if (typeof updateSongBtn === "function") updateSongBtn(); // the ● counts unpublished annotations (songUnsaved)
  if (editableSong()) scheduleBackupFlush(); // off-device backup (2026-10-02 deploy safeguards)
}
saveLocalNotes = prof("saveLocalNotes", saveLocalNotes); // A new key at a bar REPLACES the key there — never two keys at one point

export function undoTrackAdd(ti, lenBefore) { // fold a generator's own entry (if it pushed one) into the same step
  const own = S.editUndo.length > lenBefore ? S.editUndo.pop() : null;
  pushUndo(own ? {kind: "group", entries: [{kind: "trackRemove", ti}, own]} : {kind: "trackRemove", ti});
}

// The removed/added overlay is the edit store of READ-ONLY songs (captures)
// only. A local/ song (Untitled, a local import) keeps ONE copy — its whole
// draft, rewritten by every edit (saveEdits → saveDraft; see "Local song
// persistence" in NIGHT-ROLL.md). Before 2026-10-02 it had both, they
// disagreed, and replaying the overlay onto a draft that already held it
// doubled notes; dropping it instead (6ad5eee) lost Josh's newest notes —
// on his iPad the draft was the OLDER copy. foldOldOverlay merges what an
// old build left behind.
export function loadEdits() {
  if (!editsKey()) return;
  if (isLocalDraft()) { foldOldOverlay(); updateClearBtn(); return; }
  try {
    const e = JSON.parse(localStorage.getItem(editsKey()) || "null");
    if (!e) return;
    for (const id of e.removed || []) {
      const [ti, ni] = id.split(":").map(Number);
      if (S.song.tracks[ti] && S.song.tracks[ti].notes[ni]) S.song.tracks[ti].notes[ni].gone = true;
    }
    for (const n of e.added || []) {
      if (S.song.tracks[n.ti]) S.song.tracks[n.ti].notes.push({t: n.t, d: n.d, p: n.p, v: 80, added: true});
    }
  } catch (err) { /* corrupted edits: ignore */ }
  updateClearBtn();
}
export function foldOldOverlay() {
  const raw = localStorage.getItem(editsKey());
  if (raw === null) return;
  let e = null; try { e = JSON.parse(raw); } catch (err) { logDebug("old edits on " + S.songKey + " are unreadable — left in place, not applied"); return; }
  if (!e) return;
  const have = new Set();
  S.song.tracks.forEach((tr, ti) => tr.notes.forEach(n => { if (!n.gone) have.add(overlayNoteSig(ti, n)); }));
  const need = [];
  let restored = 0, already = 0;
  for (const n of e.added || []) {
    if (!S.song.tracks[n.ti]) continue;
    const sig = overlayNoteSig(n.ti, n);
    need.push(sig);
    if (have.has(sig)) { already++; continue; }
    have.add(sig);
    S.song.tracks[n.ti].notes.push({t: n.t, d: n.d, p: n.p, v: 80, added: true});
    restored++;
  }
  const skipped = e.removed || [];
  logDebug("old edits on " + S.songKey + ": " + restored + " note(s) restored, " + already + " already in the draft, " +
    skipped.length + " deletion(s) not replayed (notes kept)" + (skipped.length ? ": " + skipped.join(" ") : ""));
  S.song.overlayFold = {key: S.songKey, raw, need};
}
export function saveEdits() {
  if (S.genFrame) return; // a generator is running in its own-beat frame: genOnGrid saves once the ticks are the music's again
  S.editGen++; // a playing song hears the edit without stop/play (audio/transport.js picks it up)
  // label review is on-demand only (Josh, 2026-08-19: unsolicited verdicts are
  // not in the spirit of the project) — edits just retire any review flags
  S.rollnotes.forEach(n => { if (n.stale) delete n.stale; });
  scheduleAnalysisRecompute(); // P6: Normal-only view layer — recompute on note edits, debounced; no-op when off
  if (isComposition() || isLocalDraft()) { // composition or local song: the notes ARE the song — draft it whole
    saveDraft();
    computeSongEnd();
    updateSongMeta();
    return;
  }
  if (!editsKey()) return;
  const removed = [], added = [];
  S.song.tracks.forEach((tr, ti) => tr.notes.forEach((n, ni) => {
    // ticks stored raw (chop is a view); ri keeps ids stable across chops
    if (n.added) { if (!n.gone) added.push({ti, t: n.t + S.chopS, d: n.d, p: n.p}); }
    else if (n.gone) removed.push(ti + ":" + (n.ri !== undefined ? n.ri : ni));
  }));
  if (removed.length || added.length)
    localStorage.setItem(editsKey(), JSON.stringify({removed, added}));
  else localStorage.removeItem(editsKey());
  updateClearBtn();
}
saveEdits = prof("saveEdits", saveEdits); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

// Editing a SYNCED annotation replaces it with a local copy; without a
// tombstone the repo original came back on reload underneath the rename
// (Josh, 2026-09-13: "renaming makes a new one over the top of the old one")
export function retireEdited(n) { tombstone(n); S.rollnotes = S.rollnotes.filter(x => x !== n); }
// `was`: identities of the synced entries live BEFORE an undo/redo restored the
// layer — one no longer live-and-synced afterwards (redo re-moved it) is
// tombstoned again, so redo is as durable as the original action
export function pruneTombstones(was) { // an undo put notes back: their tombstones must not re-kill them on reload
  if (!S.songKey) return;
  try {
    const t = JSON.parse(localStorage.getItem(tombKey()) || "[]"), before = t.length;
    const live = new Set(S.rollnotes.filter(n => !n.added).map(n => fileIdentity(n))); // the tombstones' frame (the file's), not memory's
    for (const id of was || []) if (!live.has(id) && !t.includes(id)) t.push(id);
    const keep = t.filter(id => !live.has(id));
    if (keep.length !== before || t.length !== before) localStorage.setItem(tombKey(), JSON.stringify(keep));
  } catch (err) {}
}
export function clearTombstones() { clearTombstonesFor(S.songKey); }
export function clearTombstonesFor(key) { if (key) localStorage.removeItem(tombKeyFor(key)); }
