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
// sheet's debug lines and the clipboard.
import { readData } from "../platform/folder.js";
import { idbDraftGet, draftStoreKey, draftInIdb } from "../platform/storage.js";
import { draftKeys } from "../model/versions.js";
import { rollnotesStamp, parseRollnotes, subtractTombstones } from "../model/rollnotes.js";
import { parseMidi } from "../midi/parse.js";
import { cmpDiff } from "../render/compare.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { askCopyText } from "../ui/sheets.js";

export const AUDIT_CHOP_RE = /^chop:\s*(start|end)\s*$/i;
export const AUDIT_TS_RE = /^timesig:\s*(\d+)\s*\/\s*(\d+)/i;

// applyChop's carve, pure: what the view of `notes` is under a chop [cs, ce)
export function auditCarve(notes, cs, ce) {
  return notes.filter(n => !n.gone && n.t + n.d > cs && (ce === null || n.t < ce)).map(n => {
    let t = n.t, d = n.d;
    if (t < cs) { d -= cs - t; t = cs; }
    t -= cs;
    if (ce !== null && t + d > ce - cs) d = ce - cs - t;
    return {...n, t, d};
  });
}
// the chop a song's list declares, in raw ticks — finalizeNotes' rule: the
// first meter and the first start/end entry of the merged list (file minus
// tombstones, then this device's additions), meter from the LIST (review H5)
export function auditChop(fileNotes, local, ppq) {
  const list = [...fileNotes, ...local];
  let ts = [4, 4];
  for (const n of list) { const m = AUDIT_TS_RE.exec(n.text || ""); if (m) { ts = [+m[1], +m[2]]; break; } }
  const bar = ts[0] * 4 / ts[1] * ppq, beat = ppq * 4 / ts[1];
  const at = n => Math.max(0, Math.round((n.b1 - 1) * bar + (n.q1 - 1) * beat));
  const kind = n => ((AUDIT_CHOP_RE.exec(n.text || "") || [])[1] || "").toLowerCase();
  const cs = list.find(n => kind(n) === "start"), ce = list.find(n => kind(n) === "end");
  const start = cs ? at(cs) : 0;
  const end = ce && at(ce) > start ? at(ce) : null;
  return {start, end, active: !!(start || end !== null), ts};
}
// draft tracks vs published tracks, the way Publish's sheet compares (notes by tick+pitch, length, velocity; ppq-scaled)
export function auditMusicDiff(draftTracks, draftPpq, pub) {
  const scale = draftPpq / pub.ppq;
  const repo = pub.tracks.map(t => ({name: t.name, notes: t.notes.map(n => scale === 1 ? n : {...n, t: Math.round(n.t * scale), d: Math.round(n.d * scale)})}));
  return cmpDiff(repo, draftTracks);
}
// B3's evidence test for a legacy (no `whole` marker) draft under an active chop
export function auditChopEvidence(d, chop, pub) {
  if (!chop.active) return "no chop";
  if (d.whole) return "whole (marked)";
  if (chop.end !== null && d.tracks.some(tr => tr.notes.some(n => !n.gone && n.t >= chop.end - chop.start))) return "whole (a note past the chop's length)";
  if (!pub) return "unknown (no published copy to compare)";
  if (!auditMusicDiff(d.tracks, d.ppq, pub).tracks.length) return "whole (equals the published copy)";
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
  try { d = JSON.parse(localStorage.getItem(draftStoreKey(key))); } catch (err) { d = null; }
  if (!d) return {...row, error: "draft unreadable"};
  if (d.tracksRef && !d.tracks) {
    const v = await idbDraftGet(key);
    d.tracks = v ? (Array.isArray(v) ? v : v.tracks) || [] : [];
  }
  Object.assign(row, {savedStamp: d.savedStamp || 0, dirty: !!d.dirty, whole: !!d.whole,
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
  try { local = JSON.parse(localStorage.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { local = []; }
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
        const diff = auditMusicDiff(d.tracks, d.ppq, pub);
        row.music = diff.tracks.length ? "differs +" + diff.added + " −" + diff.removed + " ~" + diff.changed : "same";
      }
    } catch (err) { row.music = "read failed"; }
  }
  row.chopEvidence = auditChopEvidence(d, chop, pub);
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
    lines.push(r.key + " — draft stamp " + r.savedStamp + (r.dirty ? ", edited" : ", clean") + (r.whole ? ", whole" : "") + ", " + r.notes + " notes (" + r.store + ")" +
      "; published stamp " + r.repoStamp + " (" + r.repo + ")" + (r.lastSync ? ", publish bridge pending" : "") +
      "; music " + r.music + (r.from ? " via " + r.from : "") +
      "; chop " + r.chop + " → " + r.chopEvidence +
      "; Step B: " + r.stepB);
  }
  return lines.join("\n");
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
