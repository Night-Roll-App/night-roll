import { S } from "../state.js";
import { isComposition } from "./provenance.js";
import { draftStoreKey } from "../platform/storage.js";
import { effTs } from "./grid.js";
import { draftInIdb } from "../platform/storage.js";
import { idbDraftPut } from "../platform/storage.js";
import { logErr } from "../hooks.js";
import { isLocalDraft } from "./edits.js";
import { editableSong } from "./song.js";
import { scheduleBackupFlush } from "../hooks.js";
import { baseName } from "./rollnotes.js";
import { setInfo } from "../hooks.js";
import { updateSongBtn } from "../hooks.js";
import { updateSyncBtn } from "../hooks.js";
import { prof } from "../state.js";
import { overlayNoteSig } from "./edits.js";
import { logDebug } from "../hooks.js";
import { updateClearBtn } from "./edits.js";
import { idbDraftGet } from "../platform/storage.js";
import { idbDraftDelete } from "../platform/storage.js";
import { fnv1a32 } from "../gen/drummer.js";
import { nativeFs } from "../platform/folder.js";
import { nativeDirHandle } from "../platform/folder.js";
import { folderWrite } from "../platform/folder.js";
import { writeMidi } from "../midi/write.js";
import { serializeRollnotesStamped } from "./rollnotes.js";
import { syncRawNotes } from "./rollnotes.js";
import { notesTxtFor } from "./rollnotes.js";
import { readData } from "../platform/folder.js";
import { parseMidi } from "../midi/parse.js";
import { bakesMeter } from "./provenance.js";
import { bakesTempo } from "./provenance.js";
import { annotationsFor } from "./rollnotes.js";
import { resolveForBake } from "./rollnotes.js";
import { bakeTempos } from "./rollnotes.js";
import { bakeMeter } from "./rollnotes.js";
import { ctlCopy } from "../midi/parse.js";
import { fileKey } from "../midi/parse.js";
import { scheduleUndoSave } from "./undo-persist.js";
import { songLS } from "../platform/songstore.js";

export function songDirtyFlag() { // the draft records dirty; a clean Save clears it
  if (!S.song || !isComposition()) return false;
  try {
    const d = JSON.parse(songLS.getItem(draftStoreKey(S.songKey)) || "null");
    return !!(d && d.dirty);
  } catch (e) { return false; }
}
export function draftTracks(tracks) { // the notes as a draft stores them (and as the published fingerprint reads them)
  return tracks.map(tr => {
    const o = {name: tr.name,
      notes: tr.notes.filter(n => !n.gone).map(n => {
        const on = {t: n.t, d: n.d, p: fileKey(tr, n), v: n.v}; // "Not drums" shows the captured keys in memory (pKit holds the file's GM key); a draft keeps the file's
        if (n.ch !== undefined) on.ch = n.ch; // drum channel survives edit re-saves
        if (n.duty !== undefined) on.duty = n.duty;
        if (n.ve !== undefined) on.ve = n.ve;
        if (n.env) on.env = n.env.map(q => ({...q})); // volume shape survives
        if (n.duties) on.duties = n.duties.map(q => ({...q})); // duty changes inside the note survive
        if (n.lg) on.lg = 1; // glide link (CC84): plays on from the note before it
        return on;
      })};
    if (tr.midiPan !== undefined) o.midiPan = tr.midiPan; // the .mid's own CC10 (a chip capture's channel) — writeMidi re-emits it
    if (tr.kit) o.kit = true;
    if (tr.kitFrom) o.kitFrom = tr.kitFrom; // the capture's kitmap (GM key -> the game's captured key)
    if (tr.ctl && tr.ctl.length) o.ctl = ctlCopy(tr).ctl; // channel controllers (bend, CC7/11/64/1/91, pan events, program)
    if (tr.offset) o.offset = tr.offset; // tools/sounding.mjs
    if (tr.srcIndex !== undefined) o.srcIndex = tr.srcIndex; // docs/declared-vs-learner-spec.md phase 2: how source.metas reattaches after edits
    return o;
  });
}
// The published music's fingerprint (pubSig): "edited since last save" is a
// comparison with it, not a flag that any edit sets for good — an added note
// then undone left songs "edited" that were not (Josh, 2026-09-29).
// Signs whatever tempo map it's given — it does NOT bake one itself (it has
// no notes to bake from). A caller comparing a draft's un-baked base against
// the published .mid's baked map must bake the base first (see
// draftFingerprint) or the two sides disagree about nothing that changed —
// that was the Cool B Major Progression bug (Josh, 2026-09-29): 60 in the
// draft's base vs 75 published and heard. Every OTHER caller here signs the
// SAME (un-baked) convention on both sides of its own comparison, so this
// stayed safe to widen to include tempo (docs/provenance-plan.md P2: a
// tempo-only edit must republish the .mid, which needs tempo IN the sig).
export function musicSig(d) { return JSON.stringify([d.ppq, d.tracks, d.tempos, d.timesigs]); }
// The whole song, never the chopped view (data-safety bug 2: the draft held
// the view and every reopen carved it again). With a chop on, rawNotes —
// synced from the view first — is the song; otherwise the tracks are. A
// track with no raw list (tests set rawNotes null; M1) keeps its view.
// The copies drop kitSwapped: raw notes already hold the file's keys.
export function wholeTracks() {
  if (!S.song.rawNotes || S.appliedChop === null || !(S.chopS || S.chopE !== null)) return S.song.tracks;
  syncRawNotes();
  return S.song.tracks.map((tr, ti) => {
    const raw = S.song.rawNotes[ti];
    if (!raw) return tr;
    const {kitSwapped, ...rest} = tr;
    return {...rest, notes: raw.filter(n => !n.gone)};
  });
}
export function draftDoc(clean) { // the song as this device stores it (the working copy, or a Save checkpoint)
  const d = {savedStamp: S.song.savedStamp || 0,
    ppq: S.song.ppq, timesig: S.song.timesig || effTs(), tempos: S.song.baseTempos || S.song.tempos,
    ...(S.song.source ? {source: S.song.source} : {}), // the file's OWN meter/key history rides along with every save (docs/declared-vs-learner-spec.md)
    tracks: draftTracks(wholeTracks()),
    // the whole song in raw ticks; a draft without it is from an older build
    // (legacyChopRepair). "assumed": an older build's chopped copy the repair
    // could not prove whole or a view — kept as found, and the audit says so
    // (code review M4)
    whole: S.song.wholeAssumed ? "assumed" : 1};
  const sig = musicSig(d);
  if (clean) S.song.pubSig = sig; // clean = this IS the published music (a copy just made, or just published)
  d.dirty = clean ? false : S.song.pubSig ? sig !== S.song.pubSig : true; // no fingerprint yet: any edit counts, as before
  d.pubSig = S.song.pubSig || null;
  return d;
}
// ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()
// ---- Versions (Model B, Josh picked 2026-09-29: "always kept, plus
// versions" — Logic/GarageBand style; A was "every single thing you do is
// always saved, that kind of sucks … not the way it works in Logic" turned
// into a smaller first step, then this). Autosave is no longer a choice —
// autosaveOn() stays only so a stray caller still reads "on". The working
// copy already follows every edit (crash-proof); File → Save Version (⌘S)
// additionally snapshots music AND annotations, dated, into this device's
// own history for the song; File → Versions… lists them (newest last on
// disk, newest FIRST on screen) plus the published copy; going back to any
// of them pushes the CURRENT state as a version first ("Before going back"),
// so nothing is ever thrown away. The gold ● means "not published yet" —
// only Publish clears it (songUnsaved, below); Save Version never does.
export function autosaveOn() { return true; }
export function versionsStoreKey(key) { return "ff1roll-versions-" + key; }
export function readVersionsRaw(key) {
  try { const v = JSON.parse(localStorage.getItem(versionsStoreKey(key)) || "[]"); return Array.isArray(v) ? v : []; }
  catch (err) { return []; }
}
// the 20 newest plain versions, and EVERY safety copy (`safety: 1`: one the
// app made before changing his song on its own) — no push evicts one, an AI
// "Before update" burst included (data-safety Q8); only his ✕ removes one
export function writeVersionsRaw(key, list) {
  const keep = new Set(list.filter(v => !v.safety).slice(-20));
  localStorage.setItem(versionsStoreKey(key), JSON.stringify(list.filter(v => v.safety || keep.has(v))));
}
// a version from a doc in hand (the whole draft, tracks included — a stub's
// IndexedDB tracks would not come along through pushVersion); true once it
// reads back. A draft whose notes live in IndexedDB (tracksRef) keeps their
// copy there too, under its own record, read back before the entry is
// written; the entry holds the stub plus `safetyRec` (code review H3). No
// entry may add more than VERSION_DOC_CAP chars to localStorage — the store
// is shared by every song, and safety copies are never trimmed (Q8).
export const VERSION_DOC_CAP = 300000;
export function tracksSig(tracks) { const s = JSON.stringify(tracks || []); return s.length + ":" + fnv1a32(s).toString(16); }
export async function pushVersionDoc(key, label, doc, safety) {
  const at = Date.now();
  let notes = null; try { const n = songLS.getItem("ff1roll-notes-" + key); notes = n ? JSON.parse(n) : null; } catch (err) { notes = null; }
  let draft = doc, rec = null;
  if (doc.tracksRef) {
    rec = "safety:" + key + "@" + at;
    const {tracks, ...head} = doc;
    if (await idbDraftPut(rec, tracks) !== true) return false;
    const held = await idbDraftGet(rec);
    if (JSON.stringify(held) !== JSON.stringify(tracks)) { idbDraftDelete(rec); return false; }
    draft = {...head, safetyRec: rec};
  }
  const entry = {at, label, draft, notes, ts: songLS.getItem("ff1roll-ts-" + key) || null, ...(safety ? {safety: 1, sig: tracksSig(doc.tracks)} : {})};
  const fail = () => { if (rec) idbDraftDelete(rec); return false; };
  if (JSON.stringify(entry).length > VERSION_DOC_CAP) return fail();
  try {
    const list = migrateVersions(key);
    list.push(entry);
    writeVersionsRaw(key, list);
  } catch (err) { return fail(); }
  const back = readVersionsRaw(key).find(v => v.at === at && v.label === label);
  return !!back && JSON.stringify(back.draft) === JSON.stringify(draft) || fail();
}
// a Version's draft with its notes in hand: a safetyRec copy is read from
// IndexedDB (null when it can't be — nothing may be restored then)
export async function versionDraft(v) {
  if (!v || !v.draft) return null;
  if (!v.draft.safetyRec) return v.draft;
  const tracks = await idbDraftGet(v.draft.safetyRec);
  if (!Array.isArray(tracks)) return null;
  const {safetyRec, ...head} = v.draft;
  return {...head, tracks};
}
// Migration (additive — nothing is dropped before it is copied over): the
// first time this device reads or writes a song's versions, an old Save
// checkpoint (ff1roll-save-<key>, MUSIC ONLY) becomes a version, and a
// stashed working copy (ff1roll-stash-<key>) becomes one too; then both
// retire. Runs every time (cheap: two localStorage reads when there is
// nothing left to migrate) so a key touched before Versions shipped is
// caught whenever it is next opened.
export function migrateVersions(key) {
  const list = readVersionsRaw(key);
  let changed = false;
  const saveRaw = localStorage.getItem("ff1roll-save-" + key);
  if (saveRaw !== null) {
    try {
      const d = JSON.parse(saveRaw);
      list.push({at: d.savedAt || Date.now(), label: "Saved (before versions)",
                 draft: {ppq: d.ppq, timesig: d.timesig, tempos: d.tempos, tracks: d.tracks}, notes: null});
    } catch (err) { /* corrupt checkpoint: nothing worth carrying over */ }
    changed = true;
  }
  const stashRaw = localStorage.getItem("ff1roll-stash-" + key);
  if (stashRaw !== null) {
    try {
      const st = JSON.parse(stashRaw);
      let draft = null; try { draft = st.draft ? JSON.parse(st.draft) : null; } catch (err) { draft = null; }
      if (draft) {
        let notes = null; try { notes = st.notes ? JSON.parse(st.notes) : null; } catch (err) { notes = null; }
        list.push({at: st.at || Date.now(), label: "Unsaved copy (before versions)", draft, notes});
      }
    } catch (err) { /* corrupt stash: nothing worth carrying over */ }
    changed = true;
  }
  // the list lands FIRST; the old keys go only once it has (a full store
  // throws here and they stay, to migrate next time — code review H1)
  if (changed) {
    writeVersionsRaw(key, list);
    localStorage.removeItem("ff1roll-save-" + key);
    localStorage.removeItem("ff1roll-stash-" + key);
  }
  return list;
}
export function readVersions(key) { return migrateVersions(key); }
// newest LAST (disk order); callers reverse for display
// snapshot THIS DEVICE's current draft + annotations for key, under label;
// false when there is nothing local to snapshot (no draft — an unedited
// published song, or a capture with no music draft at all)
export function pushVersion(key, label) {
  const list = migrateVersions(key); // legacy checkpoint/stash join the list first, so a fresh push never outranks or drops them
  const draftRaw = songLS.getItem(draftStoreKey(key));
  if (draftRaw === null) return false;
  let draft = null; try { draft = JSON.parse(draftRaw); } catch (err) { return false; }
  let notes = null; try { const n = songLS.getItem("ff1roll-notes-" + key); notes = n ? JSON.parse(n) : null; } catch (err) { notes = null; }
  list.push({at: Date.now(), label, draft, notes, ts: songLS.getItem("ff1roll-ts-" + key) || null});
  writeVersionsRaw(key, list);
  return true;
}
export function songUnsaved() { // what the ● means: "not published yet" — only Publish clears it; Save Version never does
  if (!S.song || !isComposition()) return false;
  return songDirtyFlag() || songLS.getItem("ff1roll-notes-" + S.songKey) !== null; // unpublished annotations count too: a tempo note changes what Publish bakes into the .mid
}
export function draftKeys() {
  return songLS.keys().filter(k => k.startsWith("ff1roll-draft-"))
    .map(k => k.slice("ff1roll-draft-".length)).sort();
}

const WHOLE_MARK_RE = /"whole":(1|"assumed")[,}]/; // a stored stub already carries the marker
export function draftWrite(key, doc) { // synchronous for the caller; the notes follow through the queue
  if (key.startsWith("local/")) return localDraftWrite(key, doc);
  if (draftInIdb(key)) {
    const {tracks, ...stub} = doc;
    stub.tracksRef = 1;
    const landed = idbDraftPut(key, tracks), sk = draftStoreKey(key);
    // `whole: 1` must not reach a stored stub before its notes have (code
    // review H2): a stub that was not yet marked is written unmarked and
    // marked once the put answers true — if it is still the newest stub
    const mark = stub.whole;
    if (mark && !WHOLE_MARK_RE.test(songLS.getItem(sk) || "")) {
      delete stub.whole;
      const plain = JSON.stringify(stub);
      songLS.setItem(sk, plain);
      Promise.resolve(landed).then(ok => {
        if (ok === true && songLS.getItem(sk) === plain) try { songLS.setItem(sk, JSON.stringify({...stub, whole: mark})); } catch (err) { /* the next edit marks it */ }
      });
    } else songLS.setItem(sk, JSON.stringify(stub));
  } else songLS.setItem(draftStoreKey(key), JSON.stringify(doc));
}
// The chop repair's write (code review H2): the `whole: 1` marker vouches
// for the notes, so it never lands ahead of them. Where the notes live in
// IndexedDB the stub carrying the marker is written only once the put
// answered true; otherwise the stored draft stays unmarked and the next open
// checks again. notesChanged false (a draft found whole): only the stub is
// rewritten — its notes are already right. Answers true once marked.
export async function draftWriteMarked(key, doc, notesChanged) {
  const sk = draftStoreKey(key), local = key.startsWith("local/");
  let stored = null; try { stored = JSON.parse(songLS.getItem(sk) || "null"); } catch (err) { stored = null; }
  const inIdb = local ? !!(stored && stored.tracksRef) : draftInIdb(key);
  const {tracks, seq: oldSeq, ...head} = doc;
  try {
    if (!inIdb) { // one synchronous write: marker and notes land together
      const seq = local ? {seq: ((stored && stored.seq) || 0) + 1} : {}; // local: seq stays the last key (localDraftWrite)
      songLS.setItem(sk, JSON.stringify({...head, tracks, ...seq}));
      return true;
    }
    let seq = stored && stored.seq;
    if (notesChanged || !stored || !stored.tracksRef) {
      if (local) seq = (seq || 0) + 1;
      if (await idbDraftPut(key, local ? {seq, tracks} : tracks) !== true) return false;
    }
    songLS.setItem(sk, JSON.stringify({...head, tracksRef: 1, ...(local ? {seq} : {})}));
    return true;
  } catch (err) { return false; }
}
// Local/ songs (2026-10-02 — see "Local song persistence" in NIGHT-ROLL.md):
// every edit rewrites the whole draft (saveEdits), and the app can be killed
// right after one (an install relaunch). The IndexedDB put is queued, so a
// stub alone in localStorage could claim notes that never landed. So a
// local draft is written WHOLE to localStorage — synchronous, the copy load
// reads — whenever it fits (500k chars; local songs are usually far
// smaller), and its notes go to IndexedDB too, so a song that later grows
// past the cap loses at most the edits in flight, not everything since it
// last fit. Every write carries seq (stored seq + 1); the IndexedDB record
// is {seq, tracks}. Past the cap, or when the store is full: stub + IDB as
// before, logged once — the last edit is crash-safe only once the put lands.
// Returns true (stored) or the put's promise (true once landed).
export function localDraftWrite(key, doc) {
  // seq is the LAST key written (below), so the last "seq": in the stored
  // JSON is it — no parse of a whole song on every edit (a "seq": inside a
  // string would be escaped, \"seq\")
  const old = songLS.getItem(draftStoreKey(key)) || "", at = old.lastIndexOf('"seq":');
  const prev = at < 0 ? 0 : parseInt(old.slice(at + 6), 10) || 0;
  doc = {...doc, seq: prev + 1};
  const idb = typeof indexedDB !== "undefined";
  const landed = idb ? idbDraftPut(key, {seq: doc.seq, tracks: doc.tracks}) : true;
  const whole = JSON.stringify(doc);
  if (!idb || whole.length <= 500000) {
    try { songLS.setItem(draftStoreKey(key), whole); return true; }
    catch (err) { if (!idb) throw err; } // full: the stub below is smaller
  }
  if (localDraftWrite.warned !== key) { localDraftWrite.warned = key; logErr(key.split("/").pop() + " is too big to keep whole on this device — its newest edit is safe only a moment after you make it (IndexedDB)"); }
  const {tracks, ...stub} = doc;
  stub.tracksRef = 1;
  const mark = stub.whole;
  if (mark && !WHOLE_MARK_RE.test(old)) { // as draftWrite: the marker waits for the notes (code review H2)
    delete stub.whole;
    const plain = JSON.stringify(stub), sk = draftStoreKey(key);
    songLS.setItem(sk, plain);
    return Promise.resolve(landed).then(ok => {
      if (ok === true && songLS.getItem(sk) === plain) try { songLS.setItem(sk, JSON.stringify({...stub, whole: mark})); } catch (err) { /* the next edit marks it */ }
      return ok;
    });
  }
  songLS.setItem(draftStoreKey(key), JSON.stringify(stub));
  return landed;
}

// Josh's guard (#1371: Graveyard 2 grew from 22 to 42 bars in one step, with
// no Version to go back to) — the native app's SafetyCheck. One change that
// adds or removes SAFETY_BARS bars or more, or changes more than
// SAFETY_FRACTION of the notes (SAFETY_MIN_NOTES at least: a pencil note in a
// four-note sketch is no rewrite), first keeps the song as it was as a safety
// Version, which no push evicts (writeVersionsRaw). A song with no notes
// before has nothing to keep.
export const SAFETY_BARS = 4, SAFETY_FRACTION = 0.25, SAFETY_MIN_NOTES = 16;
export function docBars(doc, barTicks) { // bars the doc's notes reach, the last note's end rounded up
  let end = 0;
  for (const tr of doc.tracks || []) for (const n of tr.notes) end = Math.max(end, n.t + n.d);
  return barTicks > 0 ? Math.ceil(end / barTicks) : 0;
}
export function safetyReason(before, after, barTicks) { // why the step needs a safety Version first, or null
  const id = (ti, n) => ti + ":" + n.t + ":" + n.d + ":" + n.p + ":" + n.v;
  const count = new Map();
  let n0 = 0;
  (before.tracks || []).forEach((tr, ti) => tr.notes.forEach(n => { n0++; const k = id(ti, n); count.set(k, (count.get(k) || 0) + 1); }));
  if (!n0) return null;
  const b0 = docBars(before, barTicks), b1 = docBars(after, barTicks);
  if (Math.abs(b1 - b0) >= SAFETY_BARS) return b1 > b0 ? "adds " + (b1 - b0) + " bars" : "removes " + (b0 - b1) + " bars";
  let added = 0, removed = 0;
  (after.tracks || []).forEach((tr, ti) => tr.notes.forEach(n => { const k = id(ti, n), c = count.get(k) || 0; if (c > 0) count.set(k, c - 1); else added++; }));
  for (const c of count.values()) removed += c;
  const changed = Math.max(removed, added);
  return changed >= SAFETY_MIN_NOTES && changed > SAFETY_FRACTION * n0 ? "changes " + changed + " of " + n0 + " notes" : null;
}
// saveDraft's check: `doc` is the draft about to be written; the base moves
// to it either way. The line follows the action's own ("kept 158 notes…").
export function safetyGuard(doc) {
  const base = S.safetyBase;
  S.safetyBase = {song: S.song, key: S.songKey, doc};
  if (S.safetyQuiet || !base || base.song !== S.song || base.key !== S.songKey) return null;
  const ts = effTs(), why = safetyReason(base.doc, doc, Math.round(S.song.ppq * 4 * ts[0] / ts[1]));
  if (!why) return null;
  const key = S.songKey;
  return pushVersionDoc(key, "Before a big change (" + why + ")", base.doc, true).then(ok => {
    if (!ok) { setInfo("⚠ could not keep a safety version before this change (" + why + ") — File → Save Version keeps one by hand"); return false; }
    if (S.songKey !== key) return true;
    const note = "Saved a version before this change (it " + why + ") — File → Versions… has it", prev = S.infoFull || "";
    setInfo(!prev || prev.startsWith("Saved a version") ? note : prev + " · " + note);
    return true;
  });
}
export function safetyBaseHere() { S.safetyBase = S.song ? {song: S.song, key: S.songKey, doc: draftDoc()} : null; } // the song as opened: the first change is guarded too

export function saveDraft(clean) { // clean=true right after a successful Publish; the working copy follows every edit regardless (crash recovery)
  if (!isComposition() && !isLocalDraft()) return;
  if (S.genFrame) return; // a generator is running in its own-beat frame: genOnGrid saves once the ticks are the music's again
  if (S.cmp && S.cmp.showing === "repo") return; // the saved copy is swapped in: writing it over the draft would destroy his edits
  if (S.restoringVersion === S.songKey) return; // a Version is being put back: the song on screen is about to be replaced (M5)
  try {
    const doc = draftDoc(clean);
    safetyGuard(doc);
    const landed = draftWrite(S.songKey, doc);
    if (S.song.overlayFold) retireOldOverlay(S.song.overlayFold, landed);
    if (editableSong()) scheduleBackupFlush(); // off-device backup (2026-10-02 deploy safeguards) — only an actual write schedules one
  } catch (err) { // a full localStorage must never throw out of an edit: say so, loudly, once per song
    if (saveDraft.warned !== S.songKey) { saveDraft.warned = S.songKey; logErr("this device's storage is full — the last edit to " + baseName() + " is NOT saved. Publish, or ✕ some drafts under Open → drafts, then edit again."); }
    setInfo("⚠ storage full — edit not saved (see ⚠)");
  }
  updateSongBtn(); // the unsaved dot tracks every edit
  updateSyncBtn(); // and the Publish (N) count: an undo back to the published music takes a song off it
  scheduleUndoSave(); // the undo history follows the draft to disk (model/undo-persist.js)
  filesMirrorSoon(); // the Files copy follows, once the edits settle — every edit is kept, always (Model B)
}
saveDraft = prof("saveDraft", saveDraft);
// saveDraft calls this after a write while song.overlayFold is pending;
// landed is draftWrite's answer (true, or the IndexedDB put's promise)
export function retireOldOverlay(f, landed) {
  return Promise.resolve(landed).then(ok => ok ? draftRead(f.key) : null).then(d => {
    if (!d || !d.tracks) return false;
    const have = new Set();
    d.tracks.forEach((tr, ti) => tr.notes.forEach(n => have.add(overlayNoteSig(ti, n))));
    const missing = f.need.filter(sig => !have.has(sig)).length;
    if (missing) { logDebug("old edits on " + f.key + " kept: the saved draft lacks " + missing + " of their notes"); return false; }
    const live = "ff1roll-edits-" + f.key;
    if (localStorage.getItem(live) !== f.raw) return false; // changed since the load: not ours to move
    localStorage.setItem("ff1roll-retired-edits-" + f.key + "@" + Date.now(), f.raw); // a full store throws here: the overlay stays
    localStorage.removeItem(live);
    if (S.song && S.song.overlayFold === f) delete S.song.overlayFold;
    updateClearBtn();
    return true;
  }).catch(err => { logDebug("old edits on " + f.key + " kept: " + (err && err.message || err)); return false; });
}
export function filesMirrorSoon() { clearTimeout(S.filesMirrorT); S.filesMirrorT = setTimeout(filesMirror, 2000); }
export async function draftRead(key) { // the whole draft, notes included, or null
  const raw = songLS.getItem(draftStoreKey(key));
  if (raw === null) return null;
  let d = null; try { d = JSON.parse(raw); } catch (err) { return null; }
  if (d && d.tracksRef && !d.tracks) {
    if (key.startsWith("local/")) return localDraftTracks(key, d);
    d.tracks = (await idbDraftGet(key)) || [];
  }
  return d;
}
// The iPad app shows a published .mid as is: it never carves a chop. A whole
// .mid under a chop would put every annotation one chop length early there
// (review H3), so Publish refuses a chopped composition and the Files mirror
// holds until it does — this returns true in the commit that follows that
// native release (night-roll-ipad docs/plans/2026-12-01-chop-as-view.md).
export function nativeHonoursChop() { return false; }
export async function filesMirror() {
  const fs = nativeFs();
  if (!fs || !S.song || !S.songKey || !isComposition()) return false;
  const root = nativeDirHandle(fs, "");
  const base = S.songKey.replace(/\.mid$/, "");
  // Under a chop the mirror follows Publish's rule (code review M2): nothing
  // is written until the iPad app carves a whole .mid itself (Q10) — the
  // Files copy keeps its last unchopped state. When it does, the .mid is the
  // whole song with tempo baked from the list in raw ticks, as publishSong
  // bakes it (S.song.tempos were baked in the DISPLAYED frame).
  const chopped = !!(S.song.rawNotes && S.appliedChop !== null && (S.chopS || S.chopE !== null));
  if (chopped && !nativeHonoursChop()) {
    if (filesMirror.held !== S.songKey) { filesMirror.held = S.songKey; logDebug("Files copy of " + S.songKey + " not updated while chopped (the iPad app can't trim yet)"); }
    return false;
  }
  try {
    let song = S.song;
    if (chopped) {
      const d = draftDoc();
      song = {...S.song, tempos: bakeTempos(d.tempos, resolveForBake(await annotationsFor(S.songKey), d), d.ppq)};
    }
    await folderWrite(S.songKey, writeMidi({...song, tracks: wholeTracks()}), root); // the whole song (bug 2); notes.txt below stays in the displayed frame
    await folderWrite(base + ".rollnotes.json", serializeRollnotesStamped(Date.now()), root);
    await folderWrite(base + ".notes.txt", notesTxtFor(), root);
    return true;
  } catch (err) {
    if (filesMirror.warned !== S.songKey) { filesMirror.warned = S.songKey; setInfo("⚠ couldn't write the song into Files: " + err.message); }
    return false;
  }
}
// a local draft whose localStorage copy is only the stub: its notes from the
// IndexedDB record ({seq, tracks}; an old build's is the bare tracks array).
// A whole localStorage copy never consults IndexedDB — it was written
// synchronously with the newest seq.
export async function localDraftTracks(key, d) {
  const v = await idbDraftGet(key);
  const tracks = v ? (Array.isArray(v) ? v : v.tracks) : null, seq = v && !Array.isArray(v) ? v.seq || 0 : 0;
  if (d.seq && seq < d.seq) logErr(key.split("/").pop() + ": the app closed before its last edit was stored — opening the copy before it");
  d.tracks = tracks || [];
  return d;
}

// auto-save: after the edits settle
// same job, for a song that is NOT open (Publish all's other-song leg —
// Bugs found, docs/provenance-plan.md: Publish all skipped the iPad Files
// mirror for every song but the open one). doc/content are what publishSong
// just built and wrote to the repo — reused here rather than rebuilt so the
// two copies can't drift. Best-effort like filesMirror, but quietly: this
// runs inside a batch job, not a single song's own status line.
export async function filesMirrorFor(key, doc, content, chop, pickup) { // pickup: that song's declared beats (its notes'), so .notes.txt counts its bar 1
  const fs = nativeFs();
  if (!fs || !key) return false;
  const root = nativeDirHandle(fs, "");
  const base = key.replace(/\.mid$/, "");
  try {
    await folderWrite(key, writeMidi(doc), root);
    await folderWrite(base + ".rollnotes.json", content, root);
    await folderWrite(base + ".notes.txt", notesTxtFor(doc, key, chop, pickup), root);
    return true;
  } catch (err) { return false; }
}

// d.timesigs: Q9's baked meter (docs/provenance-plan.md) — undefined on anything that doesn't bake one, so this widens musicSig exactly the way adding tempos did (Bugs found): a meter-only change now republishes the .mid too
// A draft from before the fingerprint: read the published .mid once and let
// "edited" follow the comparison — "edited" means "differs from what is
// published". Not when the repo is NEWER than the draft's base (that is the
// newer-save question, asked elsewhere). The first cut also demanded equal
// stamps, and Threnody's never were: it stayed "edited" with Compare showing
// +0 −0 ~0 (Josh, 2026-09-29). true when the draft changed.
export async function draftFingerprint(path, d, repoStamp) {
  if (!d || !d.dirty || d.pubSig || !repoStamp || !d.tracks) return false;
  const unstamped = !d.savedStamp; // "never saved" on a song the repo HAS (Carnival, Josh 2026-09-29)
  if (!unstamped && repoStamp > d.savedStamp) return false;
  let sig;
  try {
    const r = await readData("songs", path);
    if (!r.ok) return false;
    const pub = parseMidi(await r.arrayBuffer());
    // pub.timesig is parseMidi's singular field (the FIRST 0x58 event) — for
    // a non-foreign file that's the whole story, since a composition/copy/
    // import bakes at most one meter for the whole song (bakeMeter's own
    // comment: "one meter per song"); same one-event shape bakeMeter
    // produces, so it lines up with dTimesigs below. Only compared when
    // this song's origin bakes a meter at all (bakesMeter) — the same gate
    // publishSong itself uses for whether timesigs gets written.
    sig = musicSig({ppq: pub.ppq, tempos: pub.tempos, tracks: draftTracks(pub.tracks),
      ...(bakesMeter(path) ? {timesigs: [{tick: 0, num: pub.timesig[0], den: pub.timesig[1]}]} : {})});
  } catch (err) { return false; } // offline: stays "edited" until later
  // pub.tempos is already baked (it's what's in the file); d.tempos is the
  // draft's un-baked base (see draftDoc) — bake it the same way before
  // comparing, or a song with an active tempo: annotation always disagrees
  // with itself here (the Cool B Major Progression bug, one level up). Same
  // idea for meter (Q9, docs/provenance-plan.md): d.timesig is the draft's
  // un-baked base pair — bake it with the SAME notes fetch (bakesTempo and
  // bakesMeter always agree per RULES, so one annotationsFor covers both).
  let dTempos = d.tempos, dTimesigs;
  if (bakesTempo(path) || bakesMeter(path)) {
    try {
      const ts = d.timesig || [4, 4];
      const notes = resolveForBake(await annotationsFor(path), d); // the list's own meter and pickup, as publishSong bakes
      if (bakesTempo(path)) dTempos = bakeTempos(d.tempos, notes, d.ppq);
      if (bakesMeter(path)) dTimesigs = bakeMeter([{tick: 0, num: ts[0], den: ts[1]}], notes);
    } catch (err) { /* fetch hiccup: compare on the un-baked base — worst case, the newer-save question gets asked once more */ }
  }
  const same = musicSig({ppq: d.ppq, tracks: d.tracks, tempos: dTempos, timesigs: dTimesigs}) === sig;
  // an unstamped draft adopts the repo's stamp only when its music IS the
  // published music; otherwise which is newer is unknown, and the newer-save
  // question must still be asked — nothing here may mask another device's save
  if (unstamped) { if (!same) return false; d.savedStamp = repoStamp; }
  d.pubSig = sig;
  d.dirty = !same;
  try { draftWrite(path, d); } catch (err) { /* full: the next edit writes it */ }
  return true;
}
