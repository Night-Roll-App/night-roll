// src/session/save-audit.js — the read-only "saved copies" audit (Step A of
// docs/plans/2026-12-01-data-safety.md). For every draft on this device it
// reports what the newer-save fix (bug 1, Step B) and the chopped-draft fix
// (bug 2) would do to it, BEFORE either changes any behaviour. It writes
// nothing: no localStorage key, no IndexedDB record. That is why it does not
// call lastSyncPrefer, draftFingerprint, pubCompareDraft, draftRead's local
// path or annotationsFor — each of those writes (review M4). The repo reads
// are cache-busted (review B1); in the iPad app's bundle a busted read also
// refreshes the app's copy of the PUBLISHED file (repoCopy), never a draft.
// Settings → Other → Check saved copies runs it: the table goes to the ⚠
// sheet's debug lines and the clipboard. (legacyChopRepair, at the end, is
// not the audit: it is bug 2's open-time repair and it writes — it lives here
// to share the evidence test.)
import { readData } from "../platform/folder.js";
import { idbDraftGet, draftStoreKey, draftInIdb } from "../platform/storage.js";
import { draftKeys } from "../model/versions.js";
import { rollnotesStamp, parseRollnotes, subtractTombstones, midHashOf, rollnotesMidHash } from "../model/rollnotes.js";
import { carveNotes, listFrame } from "../model/rollnotes.js";
import { isCompositionKey } from "../model/provenance.js";
import { draftWriteMarked, pushVersionDoc, readVersionsRaw, tracksSig } from "../model/versions.js";
import { parseMidi, ctlCopy } from "../midi/parse.js";
import { writeMidi } from "../midi/write.js";
import { cmpDiff, cmpTrackKey } from "../render/compare.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { askCopyText } from "../ui/sheets.js";
import { songLS } from "../platform/songstore.js";

export const AUDIT_CHOP_RE = /^chop:\s*(start|end)\s*$/i;
export const AUDIT_TS_RE = /^timesig:\s*(\d+)\s*\/\s*(\d+)/i;

// applyChop's carve, pure: what the view of `notes` is under a chop [cs, ce)
export function auditCarve(notes, cs, ce) { return carveNotes(notes, cs, ce); }
// the chop a song's list declares, in raw ticks — the app's rule (code
// review M1): the meter is the declared one, else 4/4 (effTs(); never the
// file's own label); a local meter or chop entry REPLACES the published one
// of its kind (mergeLocalAdditions); a published chop entry is measured in
// the file's meter, a local one in the meter memory has (listFrame)
export function auditChop(fileNotes, local, ppq) {
  const ff = listFrame(fileNotes, ppq), lf = listFrame(local, ppq);
  const ts = lf.hasTs ? lf.ts : ff.ts;
  const at = (n, m) => { const beat = ppq * 4 / m[1]; return Math.max(0, Math.round((n.b1 - 1) * m[0] * beat + ((n.q1 || 1) - 1) * beat)); };
  const kind = n => ((AUDIT_CHOP_RE.exec(n.text || "") || [])[1] || "").toLowerCase();
  let mine = false; // any part of the chop from this device's own (unpublished) entries
  const pick = k => { const l = local.find(n => kind(n) === k); if (l) { mine = true; return at(l, ts); } const f = fileNotes.find(n => kind(n) === k); return f ? at(f, ff.ts) : null; };
  const start = pick("start") || 0, e = pick("end");
  const end = e !== null && e > start ? e : null;
  return {start, end, active: !!(start || end !== null), ts, src: mine ? "local" : "file"};
}
// draft tracks vs published tracks, the way Publish's sheet compares (notes by tick+pitch, length, velocity; ppq-scaled)
export function auditMusicDiff(draftTracks, draftPpq, pub) {
  const scale = draftPpq / pub.ppq;
  const repo = pub.tracks.map(t => ({name: t.name, notes: t.notes.map(n => scale === 1 ? n : {...n, t: Math.round(n.t * scale), d: Math.round(n.d * scale)})}));
  return cmpDiff(repo, draftTracks);
}
// What a track carries beside its notes' place, length and loudness (those are
// auditMusicDiff's): its controllers (bend, pan, volume, pedal, program), its
// pan, its drum flag, and each note's channel and shape (duty, envelope,
// glide). A newer publish that changed only these was "same music" to the
// notes compare: the older draft stayed, marked published, and its next
// Publish put the old sound back over the other device's. Both sides go
// through the one writer and reader first, so only what a Publish of this
// draft would write differently counts. → the names of the tracks that differ.
const SOUND_NOTE_FIELDS = ["ch", "duty", "ve", "env", "duties", "lg"];
function soundTracks(tracks, ppq) {
  const plain = tracks.map(t => ({name: t.name, ...(t.midiPan !== undefined ? {midiPan: t.midiPan} : {}), ...(t.kit ? {kit: true} : {}), ...ctlCopy(t),
    notes: t.notes.filter(n => !n.gone).map(n => ({...n}))}));
  let out = plain;
  try {
    const b = writeMidi({ppq, timesig: [4, 4], tempos: [{tick: 0, usq: 500000}], tracks: plain.map(t => ({...t, notes: t.notes.map(n => ({...n}))}))});
    const back = parseMidi(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).tracks;
    if (back.length === plain.length) out = back; // the writer keeps every track; if it ever did not, compare as stored
  } catch (err) { out = plain; }
  return new Map(out.map((t, i) => [cmpTrackKey(plain[i], i), JSON.stringify([t.midiPan === undefined ? null : t.midiPan, !!t.kit,
    (t.ctl || []).map(e => [e.t, e.ch, e.c, e.v]),
    t.notes.filter(n => !n.gone).map(n => [n.t, n.p, ...SOUND_NOTE_FIELDS.map(k => n[k] === undefined ? null : n[k])]).sort((a, b) => a[0] - b[0] || a[1] - b[1])])]));
}
export function auditSoundDiff(draftTracks, draftPpq, pub) {
  const scale = draftPpq / pub.ppq, sc = t => Math.round(t * scale);
  const repo = scale === 1 ? pub.tracks : pub.tracks.map(t => ({...t, ...(t.ctl ? {ctl: t.ctl.map(e => ({...e, t: sc(e.t)}))} : {}), notes: t.notes.map(n => ({...n, t: sc(n.t), d: sc(n.d)}))}));
  const a = soundTracks(repo, draftPpq), b = soundTracks(draftTracks, draftPpq);
  return [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k));
}
// The one "is this draft the published music?" of the newer-save check, the
// Publish guard, the Publish sheet's compare and the audit: the notes, then
// the sound. → {same, diff (auditMusicDiff's), sound (track names)}
export function auditSameMusic(d, pub) {
  const diff = auditMusicDiff(d.tracks, d.ppq, pub);
  const sound = diff.tracks.length ? [] : auditSoundDiff(d.tracks, d.ppq, pub);
  return {same: !diff.tracks.length && !sound.length, diff, sound};
}
// An "assumed" draft (an older build's chopped copy the repair could not
// place) that equals the PUBLISHED song's view under the song's chop holds
// nothing the published copy lacks. Asked about, its gold "Keep" kept a
// cut-down copy as the song; the newer save is the whole of the same music.
export function auditIsPublishedView(key, d, rollText, pub) {
  let fileNotes = [], local = [];
  try { fileNotes = rollText ? parseRollnotes(rollText) : []; } catch (err) { return false; }
  try { local = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { local = []; }
  const chop = auditChop(subtractTombstones(fileNotes, key), Array.isArray(local) ? local : [], d.ppq || 480);
  return chop.active && /^VIEW/.test(auditChopEvidence({...d, whole: 0}, chop, pub, key));
}
// The published .mid that a rollnotes stamp belongs to (newer-save check,
// docs/plans/2026-12-12-newer-save-step-b.md): a busted read, refused when it
// is a cache answer in place of the network's, or when the header names a
// different .mid (Publish writes the rollnotes after the .mid, and a CDN can
// serve the new rollnotes beside the old .mid). {ok, bytes, pub} or {ok:
// false, why}; a failed read decides nothing.
export async function readPublishedMid(key, rollText) {
  let r;
  try { r = await readData("songs", key, true); } catch (err) { return {ok: false, why: "offline"}; }
  if (!r || !r.ok) return {ok: false, why: r && r.status === 404 ? "no published .mid" : "HTTP " + (r && r.status)};
  if (r.stale) return {ok: false, why: "a cached copy answered"};
  let bytes, pub;
  try { bytes = new Uint8Array(await r.arrayBuffer()); pub = parseMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); }
  catch (err) { return {ok: false, why: "unreadable .mid"}; }
  const want = rollText ? rollnotesMidHash(rollText) : null;
  if (want && want !== midHashOf(bytes)) return {ok: false, why: "the .mid is older than its annotations (deploy lag)"};
  return {ok: true, bytes, pub};
}
// B3's evidence test for a legacy (no `whole` marker) draft under an active chop
export function auditChopEvidence(d, chop, pub, key) {
  if (!chop.active) return "no chop";
  if (d.whole === "assumed") return "unknown (an older version's chopped copy, kept as found)";
  if (d.whole) return "whole (marked)";
  if (chop.end !== null && d.tracks.some(tr => tr.notes.some(n => !n.gone && n.t >= chop.end - chop.start))) return "whole (a note past the chop's length)";
  if (!pub) return "unknown (no published copy to compare)";
  // equal to the published copy proves whole only when the chop is his own,
  // unpublished one: under a PUBLISHED chop an older build published the
  // view itself, and a view draft equals it (code review M3). Only Publish
  // rewrites a .mid, and only a composition's: a capture's is whole
  if (!auditMusicDiff(d.tracks, d.ppq, pub).tracks.length)
    return chop.src === "file" && (!key || isCompositionKey(key)) ? "unknown (equals the published copy, which was published while chopped)" : "whole (equals the published copy)";
  const carved = {ppq: pub.ppq, tracks: pub.tracks.map(t => ({name: t.name, notes: auditCarve(t.notes, Math.round(chop.start * pub.ppq / d.ppq), chop.end === null ? null : Math.round(chop.end * pub.ppq / d.ppq))}))};
  if (!auditMusicDiff(d.tracks, d.ppq, carved).tracks.length) return "VIEW (equals the published copy's carve)";
  return "unknown (matches neither the published copy nor its carve)";
}
// what Step B (the revised plan's bug-1 fix) would do at this draft's next open
export function auditStepB(r) {
  if (!r.key.startsWith("albums/")) return "nothing (local song, no published copy)";
  if (r.repo === "failed" || r.music === "read failed") return "opens the draft (check failed; asked at a later open)";
  if (!r.repoStamp) return "nothing (no published stamp)";
  if (r.savedStamp >= r.repoStamp) return "nothing (draft is as new as the publish)";
  if (r.music === "no published copy") return "opens the draft (no published .mid)";
  if (r.music === "same") return "adopts the stamp, no question";
  if (!r.dirty) return "opens the newer save; this copy set aside";
  return r.savedStamp ? "ASKS once (this copy is older)" : "ASKS once (unknown which is newer)";
}
export async function auditOne(key) {
  const row = {key, store: key.startsWith("local/") ? "local" : draftInIdb(key) ? "idb" : "ls"};
  let d = null;
  try { d = JSON.parse(songLS.getItem(draftStoreKey(key))); } catch (err) { d = null; }
  if (!d) return {...row, error: "draft unreadable"};
  if (d.tracksRef && !d.tracks) {
    const v = await idbDraftGet(key);
    d.tracks = v ? (Array.isArray(v) ? v : v.tracks) || [] : [];
  }
  Object.assign(row, {savedStamp: d.savedStamp || 0, dirty: !!d.dirty, whole: d.whole === "assumed" ? "assumed" : !!d.whole,
    notes: (d.tracks || []).reduce((a, tr) => a + (tr.notes || []).filter(n => !n.gone).length, 0),
    lastSync: localStorage.getItem("ff1roll-lastsync-" + key) !== null});
  const base = key.replace(/\.mid$/, "");
  let fileNotes = [];
  row.repo = "none"; row.repoStamp = 0;
  if (key.startsWith("albums/")) {
    try {
      const r = await readData("analysis", base + ".rollnotes.json", true);
      if (r.ok) { const text = await r.text(); row.repo = "ok"; row.repoStamp = rollnotesStamp(text); fileNotes = parseRollnotes(text); }
      else if (r.status !== 404) row.repo = "failed";
    } catch (err) { row.repo = "failed"; }
  }
  let local = [];
  try { local = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { local = []; }
  const chop = auditChop(subtractTombstones(fileNotes, key), Array.isArray(local) ? local : [], d.ppq || 480);
  row.chop = chop.active ? "start " + chop.start + (chop.end !== null ? ", end " + chop.end : "") + " (ticks, " + chop.ts.join("/") + ")" : "none";
  let pub = null;
  if (!key.startsWith("albums/")) row.music = "local only";
  else if (d.tracksRef && !d.tracks.length) row.music = "read failed"; // an empty IndexedDB read is a failed read, not different music (review M8)
  else {
    try {
      const r = await readData("songs", key, true);
      if (!r.ok) row.music = r.status === 404 ? "no published copy" : "read failed";
      else {
        row.from = r.fromFolder ? "folder" : r.fromCopy ? "app copy" : "network";
        pub = parseMidi(await r.arrayBuffer());
        const {diff, sound} = auditSameMusic(d, pub);
        row.music = diff.tracks.length ? "differs +" + diff.added + " −" + diff.removed + " ~" + diff.changed : sound.length ? "differs (same notes; controllers or note shapes: " + sound.join(", ") + ")" : "same";
      }
    } catch (err) { row.music = "read failed"; }
  }
  row.chopEvidence = auditChopEvidence(d, chop, pub, key);
  row.stepB = auditStepB(row);
  return row;
}
export async function newerSaveAudit() {
  const rows = [];
  for (const key of draftKeys()) {
    try { rows.push(await auditOne(key)); } catch (err) { rows.push({key, error: err && err.message || String(err)}); }
  }
  return rows;
}
export function auditText(rows) {
  const asks = rows.filter(r => /^ASKS/.test(r.stepB || "")).length;
  const views = rows.filter(r => /^VIEW/.test(r.chopEvidence || "")).length;
  const lines = ["saved copies on this device: " + rows.length + " drafts; " + asks + " would ask; " + views + " chopped view(s)"];
  for (const r of rows) {
    if (r.error) { lines.push(r.key + " — " + r.error); continue; }
    lines.push(r.key + " — draft stamp " + r.savedStamp + (r.dirty ? ", edited" : ", clean") + (r.whole === "assumed" ? ", whole assumed" : r.whole ? ", whole" : "") + ", " + r.notes + " notes (" + r.store + ")" +
      "; published stamp " + r.repoStamp + " (" + r.repo + ")" + (r.lastSync ? ", publish bridge pending" : "") +
      "; music " + r.music + (r.from ? " via " + r.from : "") +
      "; chop " + r.chop + " → " + r.chopEvidence +
      "; Step B: " + r.stepB);
  }
  return lines.join("\n");
}
// ---- bug 2's open-time repair (review B3) — the one writer in this module,
// sharing the audit's evidence test. A draft from before `whole: 1` may hold
// the chopped VIEW (old builds stored it). Evidence only, never the missing
// marker: whole → the marker is added; VIEW → a safety Version keeps the
// draft verbatim, then every note moves back by the chop start; unknown →
// the music is left exactly as it is, a safety Version is kept (once), and
// the line says so. A read that fails (offline) changes nothing: asked again
// at a later open. Mutates d in place; returns the info line or null.
export const REPAIR_READ_MS = 4000; // the song is waiting to show: a bad link gives up sooner (M5); an unread copy = checked next open
export const LEGACY_CHOP_LABEL = "Saved while chopped (older build)";
export async function legacyChopRepair(key, d, rollText) { // rollText: the published rollnotes the caller already read ("" = none), so it is not read twice (M5)
  if (!d || d.whole || !Array.isArray(d.tracks)) return null;
  if (d.tracksRef && !d.tracks.length) return null; // an empty IndexedDB read is a failed read (M8)
  const repo = key.startsWith("albums/"), base = key.replace(/\.mid$/, "");
  let fileNotes = [];
  if (repo) {
    if (typeof rollText === "string") fileNotes = rollText ? parseRollnotes(rollText) : [];
    else try {
      const r = await readData("analysis", base + ".rollnotes.json", true, REPAIR_READ_MS);
      if (r.ok) fileNotes = parseRollnotes(await r.text());
      else if (r.status !== 404) return null;
    } catch (err) { return null; }
  }
  let local = [];
  try { local = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { local = []; }
  const chop = auditChop(subtractTombstones(fileNotes, key), Array.isArray(local) ? local : [], d.ppq || 480);
  // the stub alone: the stored notes are already right (code review H2)
  const mark = async () => { d.whole = 1; await draftWriteMarked(key, d, false); return null; };
  if (!chop.active) return mark();
  let pub = null;
  if (repo && !(chop.end !== null && d.tracks.some(tr => tr.notes.some(n => !n.gone && n.t >= chop.end - chop.start)))) {
    try {
      const r = await readData("songs", key, true, REPAIR_READ_MS);
      if (r.ok) pub = parseMidi(await r.arrayBuffer());
      else if (r.status !== 404) return null;
    } catch (err) { return null; }
  }
  const ev = auditChopEvidence(d, chop, pub, key);
  if (/^whole/.test(ev)) return mark();
  const title = key.split("/").pop().replace(/\.midi?$/i, "");
  const verbatim = JSON.parse(JSON.stringify(d));
  // the notes decide whether this copy is already kept, not the header (H3)
  const sig = tracksSig(verbatim.tracks);
  const kept = readVersionsRaw(key).some(v => v.safety && v.label === LEGACY_CHOP_LABEL && (v.sig ? v.sig === sig : v.draft && JSON.stringify(v.draft.tracks) === JSON.stringify(verbatim.tracks)));
  if (!kept && !(await pushVersionDoc(key, LEGACY_CHOP_LABEL, verbatim, true)))
    return title + ": saved while chopped by an older version — left as it is (no room to keep a copy first)";
  if (!/^VIEW/.test(ev)) {
    d.whole = "assumed"; // kept as found, and named so: every later save keeps "assumed", the audit reports it (M4)
    await draftWriteMarked(key, d, false);
    return title + ": this song was saved while chopped by an older version; it was left as it is — check it, and File → Versions… has the copy";
  }
  for (const tr of d.tracks) for (const n of tr.notes) n.t += chop.start;
  d.whole = 1;
  // marked only once the notes landed; a failed put leaves the stored draft
  // unmarked — the song still opens repaired, the next open checks again
  if (!(await draftWriteMarked(key, d, true))) logDebug("chop repair on " + key + ": notes not stored yet — the draft stays unmarked");
  return title + ": saved while chopped by an older version — its notes were moved back into the whole song (same view); the old copy is in File → Versions…";
}
// The repair is best-effort and must never keep him out of a song (code
// review H1): anything it throws opens the draft exactly as it was read —
// restored from a copy taken first — with a line, and it is tried again at
// the next open (the draft is still unmarked).
// Not async: a marked draft (every draft this build wrote) answers at once,
// adding no turn to the open — callers that don't await the open (the iPad
// hand-over) rely on that.
export function legacyChopRepairSafe(key, d, rollText) {
  if (!d || d.whole) return null;
  const failed = err => {
    logDebug("chop check on " + key + " failed: " + (err && err.message || err));
    return key.split("/").pop().replace(/\.midi?$/i, "") + ": couldn't check how this song was saved — opened as it is";
  };
  let before;
  try { before = JSON.stringify(d); } catch (err) { return failed(err); }
  return legacyChopRepair(key, d, rollText).catch(err => {
    const back = JSON.parse(before);
    for (const k of Object.keys(d)) delete d[k];
    Object.assign(d, back);
    return failed(err);
  });
}
export async function runSaveAudit() {
  setInfo("checking saved copies…");
  const text = auditText(await newerSaveAudit());
  for (const line of text.split("\n")) logDebug("[saved copies] " + line);
  const copied = await askCopyText(text);
  setInfo(text.split("\n")[0] + (copied ? " — copied" : "") + " (⚠ sheet, debug lines)");
  return text;
}
export function initSaveAudit1() {
  const b = document.getElementById("cfgsaveaudit"); // Settings → Other → Check saved copies
  if (b) b.addEventListener("click", () => { runSaveAudit(); });
}
