import { coachRead } from "../model/coach-comments.js";
import { coachSerialize } from "../model/coach-comments.js";
import { S } from "../state.js";
import { folderActive } from "../platform/folder.js";
import { folderWrite } from "../platform/folder.js";
import { repoApi, idbRepoPut } from "../platform/storage.js";
import { BUNDLED, SITE_REPO, SITE_URL } from "../edition.js";
import { forEachClip } from "../audio/clips.js";
import { idbAudioGet } from "../platform/storage.js";
import { audioDirFor } from "../audio/clips.js";
import { audioBufCache } from "../audio/clips.js";
import { audioCacheKey } from "../audio/clips.js";
import { readData } from "../platform/folder.js";
import { parseMidi } from "../midi/parse.js";
import { auditChop, auditChopEvidence, readPublishedMid, auditSameMusic } from "../session/save-audit.js";
import { writeMidi } from "../midi/write.js";
import { midiBase64 } from "../audio/bounce.js";
import { folderDelete } from "../platform/folder.js";
import { fsDirFor } from "../platform/folder.js";
import { songShareURL } from "../platform/base.js";
import { LINK_SONGS, MOVED_SONGS } from "../platform/base.js";
import { cfg } from "../platform/storage.js";
import { linkRepoLabel } from "../platform/base.js";
import { apiError } from "../platform/storage.js";
import { albumTitleFor } from "../model/provenance.js";
import { titleCaseSlug } from "../model/catalog.js";
import { importDraftKeys } from "../import/capture.js";
import { jobsFind } from "../model/jobs.js";
import { jobStart } from "../ui/sheets.js";
import { commitImports } from "../import/capture.js";
import { draftStoreKey } from "../platform/storage.js";
import { sweepStrandedClones } from "../model/selection.js";
import { saveDraft } from "../model/versions.js";
import { isComposition } from "../model/provenance.js";
import { isCompositionKey } from "../model/provenance.js";
import { annotationsFor } from "../model/rollnotes.js";
import { draftRead } from "../model/versions.js";
import { resolveForBake } from "../model/rollnotes.js";
import { annoFrame, liftHeld, sameHeld } from "../model/rollnotes.js";
import { bakeTempos } from "../model/rollnotes.js";
import { bakesMeter } from "../model/provenance.js";
import { bakeMeter } from "../model/rollnotes.js";
import { musicSig } from "../model/versions.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { declaredTsForKey } from "../model/rollnotes.js";
import { serializeNotesList, midHashOf, rollnotesStamp } from "../model/rollnotes.js";
import { originFor } from "../model/provenance.js";
import { notesTxtFor, declaredPickupOf } from "../model/rollnotes.js";
import { askCommitLog } from "../ask/bridge.js";
import { filesMirror } from "../model/versions.js";
import { filesMirrorFor } from "../model/versions.js";
import { finalizeNotesImpl as finalizeNotes } from "../session/song.js";
import { drawImpl as draw } from "../ui/chrome.js";
import { cmpExit } from "../ui/chrome.js";
import { updateSyncBtnImpl as updateSyncBtn } from "../ui/chrome.js";
import { renderSyncPending } from "../ui/sheets.js";
import { clearTombstonesFor } from "../model/edits.js";
import { saveLocalNotes } from "../model/edits.js";
import { serializeRollnotes } from "../model/rollnotes.js";
import { draftWrite } from "../model/versions.js";
import { updateSubtitleImpl as updateSubtitle } from "../ui/chrome.js";
import { initCatalog } from "../model/catalog.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { fsRoot } from "../platform/folder.js";
import { saveSongAs } from "../session/files.js";
import { fileStatus } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { ghHeaders } from "../audio/chip.js";
import { pendingSongs } from "../ui/chrome.js";
import { pendingChats } from "../ui/chrome.js";
import { pendingAll } from "../ui/chrome.js";
import { draftKeys } from "../model/versions.js";
import { syncable } from "../ui/chrome.js";
import { pubCheck, publishDest } from "../ui/sheets.js";
import { pubCompareDraft } from "../ui/sheets.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { JOB_KINDS } from "../model/jobs.js";
import { openPubJobSheet } from "../ui/sheets.js";
import { pubJobOneMotion } from "../ui/sheets.js";
import { setInfoImpl as setInfo, appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { ctlCopy } from "../midi/parse.js";
import { countUsage } from "../platform/usage.js";
import { songLS } from "../platform/songstore.js";

export async function putSongsText(path, text, h) { // text sibling files in the songs repo
  if (folderActive()) { await folderWrite(path, text); return {ok: true, status: 200}; }
  const putOnce = async () => {
    let sha = null;
    const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
    if (g.ok) sha = (await g.json()).sha;
    const body = {message: "Save " + path + " from Night Roll", branch: "main",
                  content: btoa(unescape(encodeURIComponent(text)))};
    if (sha) body.sha = sha;
    return fetch(repoApi("songs") + path, {method: "PUT", headers: h, body: JSON.stringify(body)});
  };
  let r = await putOnce();
  if (r.status === 409) r = await putOnce();
  return r;
}
// audio clips whose bytes exist only on this device go up with the song, to
// <song>.audio/<file> (folder or repo). Marked "someone else's recording"
// (local=1) = never — see docs/design/wave-tracks-design.md §14 (DMCA: GitHub removes
// content on notice; a public Pages URL is distribution).
export async function uploadAudioClips(h, report) {
  if (!S.song) return;
  const files = new Map(); // one upload per file, however many pieces use it
  forEachClip(c => { if (!files.has(c.file)) files.set(c.file, c); });
  for (const [file, c] of files) {
    if (c.local) { report(file + ": kept local (someone else's recording)"); continue; }
    if (c.where === "folder" || c.where === "repo") continue; // already with the song
    const rec = await idbAudioGet(S.songKey + "|" + file);
    if (!rec || !rec.bytes) continue; // nothing on this device to send
    const bytes = new Uint8Array(rec.bytes);
    report((folderActive() ? "writing " : "uploading ") + file + " (" + (bytes.length / 1e6).toFixed(1) + " MB)…");
    const r = await putMidAt(audioDirFor(S.songKey) + "/" + file, h, bytes); // same PUT shape: any bytes
    if (!r.ok) throw new Error(file + " HTTP " + r.status);
    const where = folderActive() ? "folder" : "repo";
    forEachClip(x => { if (x.file === file) x.where = where; });
    const e = audioBufCache.get(audioCacheKey(file));
    if (e) e.where = where;
  }
}
// same job, for a song that is NOT open (Publish all's other-song leg —
// Bugs found, docs/provenance-plan.md: Publish all used to skip recordings
// entirely for a song that wasn't open). No live clip cache to consult for
// "already uploaded" here, so it asks the destination directly; `notes` is
// this song's annotations (annotationsFor(key)), read for their audio:
// directives instead of a live song's tracks.
export async function uploadAudioClipsFor(key, notes, h, report) {
  if (key === S.songKey && S.song) return uploadAudioClips(h, report);
  const files = new Map();
  for (const n of notes) if (n.audiodir && n.audiodir.file && !files.has(n.audiodir.file)) files.set(n.audiodir.file, n.audiodir);
  for (const [file, d] of files) {
    if (d.local) { report(file + ": kept local (someone else's recording)"); continue; }
    try { const r = await readData("songs", audioDirFor(key) + "/" + file, true); if (r.ok) continue; } // already with the song
    catch (err) { /* treat as not-yet-uploaded */ }
    const rec = await idbAudioGet(key + "|" + file);
    if (!rec || !rec.bytes) continue; // nothing on this device to send
    const bytes = new Uint8Array(rec.bytes);
    report((folderActive() ? "writing " : "uploading ") + file + " (" + (bytes.length / 1e6).toFixed(1) + " MB)…");
    const r2 = await putMidAt(audioDirFor(key) + "/" + file, h, bytes);
    if (!r2.ok) throw new Error(file + " HTTP " + r2.status);
  }
}
export async function putMidAt(path, h, bytes) { // PUT a .mid (current song unless bytes given), one stale-sha retry
  if (folderActive()) { await folderWrite(path, bytes || writeMidi(S.song)); return {ok: true, status: 200}; }
  bytes = bytes || writeMidi(S.song);
  const data = midiBase64(bytes);
  const putOnce = async () => {
    let sha = null;
    const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
    if (g.ok) sha = (await g.json()).sha;
    const body = {message: "Save " + path + " from Night Roll", branch: "main",
                  content: data};
    if (sha) body.sha = sha;
    return fetch(repoApi("songs") + path, {method: "PUT", headers: h, body: JSON.stringify(body)});
  };
  let r = await putOnce();
  if (r.status === 409) r = await putOnce();
  if (r.ok && BUNDLED) await idbRepoPut("songs:" + path, new Uint8Array(bytes).buffer); // device copy = what was just published (see putRollnotes)
  return r;
}
// Returns true if the file is gone (deleted, or never there). A failed DELETE
// used to be invisible: Move reported "Moved ✓" while the old copy survived, so
// a half-move and a clean move looked identical from the UI. That happened to
// Josh on 2026-09-06 and left two copies of test-sad-progression in the repo.
export async function deleteRepoFile(path, h) { // tolerate absence: never-synced drafts have no repo file
  if (folderActive()) return folderDelete(path);
  const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
  if (!g.ok) return true; // nothing there to delete
  const sha = (await g.json()).sha;
  const del = () => fetch(repoApi("songs") + path, {method: "DELETE", headers: h,
    body: JSON.stringify({message: "Move " + path + " from Night Roll", sha, branch: "main"})});
  let r = await del();
  if (r.status === 409) r = await del(); // same one-retry shape as putMidAt
  return r.ok;
}
// filenames under <key>.audio/, folder or repo; [] if the dir doesn't exist
// (a song with no clips, or one never published). fsDirFor is the existing
// folder helper — its "parent dir of a path's last segment" shape gives us
// the .audio/ dir handle itself when the path we hand it ends in a throwaway
// segment; repo mode reads the same GitHub contents API putMidAt/deleteRepoFile
// use, un-PUT/DELETEd, which lists a directory's entries when given one.
export async function audioDirFiles(key, h) {
  const dir = audioDirFor(key);
  if (folderActive()) {
    try {
      const {dir: dh} = await fsDirFor(dir + "/x", false);
      const out = [];
      for await (const [name, fh] of dh.entries()) if (fh.kind === "file") out.push(name);
      return out;
    } catch (err) { return []; } // no .audio/ dir yet
  }
  try {
    const r = await fetch(repoApi("songs") + dir + "?ref=main", {headers: h, cache: "no-store"});
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j) ? j.filter(e => e.type === "file").map(e => e.name) : [];
  } catch (err) { return []; }
}
// The link = this player + this song + where the song lives. Songs on this
// site need nothing more (the path form); a song from another repo — a link
// you followed, or your own Settings pointing elsewhere — carries songs=.
export const APP_REPO = SITE_REPO;
// the repo this site is served from: its songs need no songs= in a link
// a link someone ELSE can open: inside the iPad app the page lives at
// capacitor://localhost, which is no address at all off this device
export const PUBLIC_BASE = SITE_URL;
export function publicBase() { return /^https?:/.test(S.APP_BASE) ? S.APP_BASE : PUBLIC_BASE; }
// "" when there is no public player to link to (the store build: SITE_URL is blank there)
export function shareLinkFor(path, repo, era) { // era: the version it opens with, for a song that has two (model/eras.js); left out, the song's one address
  if (!publicBase()) return "";
  const u = new URL(songShareURL(path, publicBase()));
  const base = LINK_SONGS || (cfg().songsBase ? cfg().songsBase.replace(/\/+$/, "") : null);
  const where = repo || (base ? linkRepoLabel(base) : (cfg().songsRepo !== APP_REPO ? cfg().songsRepo : null)); // published elsewhere → say where
  if (where && where !== APP_REPO) u.searchParams.set("songs", where);
  if (era) u.searchParams.set("v", era);
  return u.href;
}
// The songs repo's README lists its songs as player links, so the repo page IS
// the share page (Josh, 2026-09-26: "people … go to that repo … hit the play
// button"). The app owns only the block between the markers: a README with no
// markers gets the block appended, one with them gets it replaced, and
// everything else in the file is left exactly as it was.
export const README_OPEN = "<!-- night-roll:songs -->", README_CLOSE = "<!-- /night-roll:songs -->";
export function songsReadmeBlock(albums, repo) {
  const L = [README_OPEN, "## Songs — open in Night Roll", ""];
  for (const a of albums || []) {
    if (!a.songs || !a.songs.length) continue;
    L.push("**" + a.title + "**", "");
    for (const s of a.songs) L.push("- [" + s.title + "](" + shareLinkFor(s.path, repo) + ")");
    L.push("");
  }
  L.push("Made in [Night Roll](" + S.APP_BASE + "). Links open the song in the player, from this repo.", README_CLOSE);
  return L.join("\n");
}
export function spliceReadme(existing, block) {
  if (!existing) return block + "\n";
  const i = existing.indexOf(README_OPEN), j = existing.indexOf(README_CLOSE);
  if (i >= 0 && j > i) return existing.slice(0, i) + block + existing.slice(j + README_CLOSE.length);
  return existing.replace(/\s*$/, "") + "\n\n" + block + "\n";
}
export async function writeSongsReadme(h) { // after the manifest is current; never fatal for the publish itself
  if (folderActive()) return;
  const repo = cfg().songsRepo;
  const g = await fetch(repoApi("songs") + "albums/manifest.json?ref=main", {headers: h, cache: "no-store"});
  if (!g.ok) return;
  const albums = JSON.parse(decodeURIComponent(escape(atob((await g.json()).content.replace(/\n/g, "")))));
  const block = songsReadmeBlock(albums, repo);
  const putOnce = async () => {
    let sha = null, existing = "";
    const r = await fetch(repoApi("songs") + "README.md?ref=main", {headers: h, cache: "no-store"});
    if (r.ok) { const j = await r.json(); sha = j.sha; existing = decodeURIComponent(escape(atob((j.content || "").replace(/\n/g, "")))); }
    const next = spliceReadme(existing, block);
    if (next === existing) return {ok: true};
    const body = {message: "Update the song list from Night Roll", branch: "main", content: btoa(unescape(encodeURIComponent(next)))};
    if (sha) body.sha = sha;
    return fetch(repoApi("songs") + "README.md", {method: "PUT", headers: h, body: JSON.stringify(body)});
  };
  let r = await putOnce();
  if (r.status === 409) r = await putOnce();
  if (!r.ok) throw new Error("README HTTP " + r.status);
}
// baseStamp (Publish, night-roll#19 AC4): the stamp of the published text this
// content was merged from. The read behind it is the site's copy, minutes
// behind another device's publish; the copy this PUT replaces is the repo's
// own. If that one is newer than what was merged (another device's, or this
// device's own publish of a song that was not open), writing would drop its
// annotations: refuse — on the retry after a 409 too, never a blind
// overwrite. The site catches up in a few minutes and the next Publish merges it.
export async function putRollnotes(path, content, headers, baseStamp) { // PUT with one stale-sha retry
  if (folderActive()) { await folderWrite(path, content); return {ok: true, status: 200}; }
  const putOnce = async () => {
    let sha = null;
    const g = await fetch(repoApi("analysis") + path + "?ref=main", {headers, cache: "no-store"});
    if (g.ok) {
      const j = await g.json();
      sha = j.sha;
      if (baseStamp !== undefined && typeof j.content === "string") {
        let there = "";
        try { there = decodeURIComponent(escape(atob(j.content.replace(/\s/g, "")))); } catch (err) { there = ""; }
        if (rollnotesStamp(there) > baseStamp) throw new Error(path.split("/").pop().replace(/\.rollnotes\.json$/, "") + ": a newer save was published a moment ago — try Publish again in a few minutes");
      }
    }
    const body = {
      message: "Update " + path + " from Night Roll",
      content: btoa(unescape(encodeURIComponent(content))),
      branch: "main",
    };
    if (sha) body.sha = sha;
    return fetch(repoApi("analysis") + path, {method: "PUT", headers, body: JSON.stringify(body)});
  };
  let r = await putOnce();
  if (r.status === 409) r = await putOnce();
  // the app's repoCopy falls back to its device copy when GitHub is slow (>4 s):
  // keep that copy exactly what this device just published, never older
  if (r.ok && BUNDLED) await idbRepoPut("analysis:" + path, new TextEncoder().encode(content).buffer);
  return r;
}
// opts.keepDraft: annotations went up without the .mid
export function recordLastSync(key, text) {
  try { localStorage.setItem("ff1roll-lastsync-" + key, JSON.stringify({t: Date.now(), text})); }
  catch (err) { /* storage full: the bridge is best-effort */ }
}
// folder mode needs no token: the write helpers never reach GitHub. The
// placeholder keeps every guard and ghHeaders() call shape-compatible.
export function writeToken() { return localStorage.getItem("ff1roll-ghtoken") || (folderActive() ? "folder" : null); }
// "connected" (Model B, 2026-09-29): a GitHub token or a local folder —
// anything Publish could actually send to. Not connected: the footer
// Publish button and the ● both hide (a local-only user's work is always
// kept regardless; Versions are the save points), and File → Publish…
// still opens, explaining how to connect.
export function connected() { return !!writeToken(); }
export function takeToken(status) {
  const token = document.getElementById("ghtoken").value.trim() ||
                localStorage.getItem("ff1roll-ghtoken") || "";
  if (!token && folderActive()) return "folder";
  if (!token) { status.textContent = "No token — paste one in File → Settings first."; return null; }
  localStorage.setItem("ff1roll-ghtoken", token);
  return token;
}

export async function updateManifest(h, mutate) { // GET manifest.json, mutate, PUT — keeps the dropdown honest
  if (folderActive()) return; // the folder has no manifest: initCatalog rescans it
  const path = "albums/manifest.json";
  const putOnce = async () => {
    const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
    if (!g.ok) throw apiError("songs", g, "manifest GET");
    const j = await g.json();
    const albums = JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g, "")))));
    if (!mutate(albums)) return {ok: true};
    return fetch(repoApi("songs") + path, {method: "PUT", headers: h, body: JSON.stringify({
      message: "Update manifest from Night Roll", branch: "main", sha: j.sha,
      content: btoa(unescape(encodeURIComponent(JSON.stringify(albums, null, 1) + "\n"))),
    })});
  };
  let r = await putOnce();
  if (r.status === 409) r = await putOnce();
  if (!r.ok) throw new Error("manifest PUT " + r.status);
}
export function manifestPlace(albums, dropPath, addPath) { // remove one path, add another; returns changed
  let changed = false, kept = null; // a re-save of an existing path keeps its title: a rename lives in the manifest entry (renameRepoTitles) and must survive the next Publish
  for (const a of albums) {
    const i = a.songs.findIndex(s => s.path === dropPath || s.path === addPath);
    if (i >= 0) { if (a.songs[i].path === addPath) kept = a.songs[i].title; a.songs.splice(i, 1); changed = true; }
  }
  if (addPath) {
    const title = albumTitleFor(addPath);
    let album = albums.find(a => a.title === title);
    if (!album) { album = {title, songs: []}; albums.push(album); }
    album.songs.push({title: kept || titleCaseSlug(addPath.split("/").pop().replace(/\.mid$/, "")), path: addPath});
    album.songs.sort((a, b) => a.title.localeCompare(b.title));
    changed = true;
  }
  return changed;
}

// A running "Commit album" outlives the menu: the File menu is rebuilt on
// every open, so its progress must live outside the button (Josh,
// 2026-09-27, minutes into the Chrono Trigger commit: "I didn't know if I
// could click away"). The footer strip carries the same line everywhere.
// A publish of captures is a job too: one per folder at a time, its note is
// commitImports' status line, ↻ re-runs it for the drafts still there
// (commitImports deletes drafts only after success, so a retry is safe).
const publishRunning = slug => jobsFind("publish", slug, true) || (slug ? null : jobsFind("publish", null, true));
// Every button that publishes captures goes through publishImportAsk; only Retry, whose run had its yes, starts the job itself.
export function publishJobStart(slug, keys, statusFn) {
  countUsage("publish");
  keys = keys || importDraftKeys();
  if (!keys.length) { statusFn && statusFn("No captures to publish."); return null; }
  const live = publishRunning(slug);
  if (live) { statusFn && statusFn("a publish is running: " + live.title + " — tap ⏳"); return null; }
  const title = slug ? titleCaseSlug(slug) : keys.length + " tracks";
  return jobStart("publish", title, [{label: keys.length + " track" + (keys.length === 1 ? "" : "s")}], async api => {
    api.update(0, {st: "running"});
    await commitImports(s => { api.note(s); statusFn && statusFn(s); }, keys);
    const left = keys.filter(k => songLS.getItem(draftStoreKey(k)) !== null && importDraftKeys().includes(k));
    api.update(0, {st: left.length ? "failed" : "done", msg: left.length ? left.length + " not published" : ""});
    if (left.length) throw new Error(left.length + " of " + keys.length + " not published");
  }, {slug, keys});
}
// The question before captures go to GitHub: the buttons name only the songs, and the game's own files go up with them.
// Words as on the iPad (CapturePublishAsk.words); `notes` is the annotations' own place, where that is another one.
export function publishImportWords(songs, notes, games) {
  const place = songs || "your place", may = " Put there only what you may share.";
  const split = !!notes && notes !== songs, places = [...new Set([place, ...(split ? [notes] : []), ...(games ? [games] : [])])];
  const all = split ? "The songs and the list of albums go to " + place + " at GitHub, their annotations to " + notes
    : "The songs, their annotations and the list of albums go to " + place + " at GitHub";
  const seen = places.length === 1 ? "Anybody who knows the name of that place, or follows it in Night Roll, can use them."
    : "Anybody who knows the names of these " + (places.length === 2 ? "two" : "three") + " places, or follows them in Night Roll, can use what is there.";
  if (!games) return all + ". " + seen + " The game files they come from stay on this device: no place is chosen for them." + may;
  if (games === songs && !split) return all + ", and so do the game files they come from. " + seen + may;
  return all + ". The game files they come from go to " + games + ". " + seen + may;
}
// -> the job, or null (Cancel, or nothing to do). Songs saved in a folder go nowhere: no question there.
export async function publishImportAsk(slug, keys, label, statusFn) {
  const waiting = () => keys.filter(k => importDraftKeys().includes(k)), n = waiting().length;
  if (n && publishDest() === "github" && !publishRunning(slug)) {
    const c = cfg(), from = document.activeElement;
    if (!await appConfirm("Publish " + n + " song" + (n === 1 ? "" : "s") + " from " + label + "?", publishImportWords(c.songsRepo, c.analysisRepo, c.nsfRepo),
      "Publish", "Cancel", {plain: true, cancelFirst: true, focusCancel: true})) { if (from && typeof from.focus === "function") from.focus(); return null; } // Cancel: back on the button
  }
  return publishJobStart(slug, waiting(), statusFn);
}
export async function renameRepoTitle(key, title, h) { return renameRepoTitles({[key]: title}, h); }
export async function renameRepoTitles(titles, h) { // {key: title} for songs of ONE album: album.json songs overrides + manifest entries, one write each
  const keys = Object.keys(titles);
  if (!keys.length) return;
  const key = keys[0];
  const parts = key.split("/");
  const file = parts.pop();
  if (parts[parts.length - 1] === "songs") parts.pop(); // FF1-style albums keep songs/ nested
  const path = parts.join("/") + "/album.json";
  const base = file.replace(/\.midi?$/i, "");
  let meta = {title: titleCaseSlug(parts[parts.length - 1]), songs: {}}, sha = null;
  if (folderActive()) { // folder: the album.json there (or the site's, copied in) gets the override
    const r = await readData("songs", path, true);
    if (r.ok) { try { meta = await r.json(); } catch (err) { /* rewrite */ } }
    if (Array.isArray(meta.songs)) meta.songs = {};
    for (const k of keys) meta.songs[k.split("/").pop().replace(/\.midi?$/i, "")] = titles[k];
    await folderWrite(path, JSON.stringify(meta, null, 1) + "\n");
    return;
  }
  const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
  if (g.ok) { // preserve every existing field (FF1's album.json carries notes/order)
    const j = await g.json();
    sha = j.sha;
    try { meta = JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g, ""))))); } catch (err) { /* rewrite */ }
  }
  if (Array.isArray(meta.songs)) meta.songs = {}; // ancient shape guard
  meta.songs = {...(meta.songs || {})};
  for (const k of keys) meta.songs[k.split("/").pop().replace(/\.midi?$/i, "")] = titles[k];
  const body = {message: keys.length === 1 ? "Rename " + base + " to \"" + titles[key] + "\" from Night Roll" : "Name " + keys.length + " songs of " + (meta.title || base) + " from Night Roll", branch: "main",
    content: btoa(unescape(encodeURIComponent(JSON.stringify(meta, null, 1) + "\n")))};
  if (sha) body.sha = sha;
  const r = await fetch(repoApi("songs") + path, {method: "PUT", headers: h, body: JSON.stringify(body)});
  if (!r.ok) throw apiError("songs", r, "album.json");
  await updateManifest(h, albums => {
    let changed = false;
    for (const a of albums) {
      let hit = false;
      for (const k of keys) { const s = a.songs.find(x => x.path === k); if (s) { s.title = titles[k]; hit = true; } }
      if (hit) { a.songs.sort((x, y) => x.title.localeCompare(y.title)); changed = true; }
    }
    return changed;
  });
}
// ---- ONE publish function per song (Josh's ruling, 2026-09-30,
// docs/provenance-plan.md P2: "Publish all must behave exactly like
// publishing the open song — one publish function per song"). Both the
// Publish button (ghsave, below) and Publish all (publishAllJobStart) call
// this, for every song, open or not — it is the only place that writes a
// .mid or a .rollnotes.json for Publish. doc = the open song, after
// saveDraft flushes it to its draft (so both paths read the SAME shape back
// out of storage below) — or a not-open song's existing draft — or null for
// an analyzed song with no music draft to publish (annotations only; its
// .mid is never touched here, per Josh's ruling in the plan: captures and
// starters write their .mid once, at capture commit, never again).
// A chopped composition publishes whole, its chop annotation with it: the
// iPad app shows a chop as a view of the whole song (night-roll-ipad#18).
// bug 2 before any write: the song's chop (raw ticks, the list's meter), or
// null. A NOT-open draft from an older build (no `whole`
// marker) under a chop publishes only on evidence that it is whole (B3) —
// the open song was repaired when it opened.
export async function chopPublishCheck(key, d, notes, isOpen) {
  const chop = auditChop(notes, [], d.ppq || 480);
  if (!chop.active) return null;
  const title = songTitleOf(key);
  if (!isOpen && !d.whole) {
    let pub = null;
    try { const r = await readData("songs", key, true); if (r.ok) pub = parseMidi(await r.arrayBuffer()); } catch (err) { pub = null; }
    if (!/^whole/.test(auditChopEvidence(d, chop, pub, key))) throw new Error(title + " was saved while chopped by an older version — open it once first");
  }
  return {start: chop.start, end: chop.end};
}
// Before a .mid goes up: another device's newer publish with different music
// must not be overwritten by this device's older draft (data-safety B2). The
// open song was asked when it opened; a not-open draft (Publish all) never
// was. A read that can't be trusted refuses too (review H6).
export async function newerSaveGuard(key, d) {
  const title = songTitleOf(key);
  // an unreachable or missing file decides nothing (a folder publish works
  // offline; a GitHub one fails on its own write); a cache stand-in might be
  // hiding a newer stamp, so it refuses (review H6)
  let r = null, text = null;
  try { r = await readData("analysis", key.replace(/\.midi?$/i, "") + ".rollnotes.json", true); } catch (err) { return; }
  if (!r || !r.ok) return;
  if (r.stale) throw new Error(title + ": couldn't check for a newer save from another device — try again");
  try { text = await r.text(); } catch (err) { return; }
  if (rollnotesStamp(text) <= (d.savedStamp || 0)) return;
  const got = await readPublishedMid(key, text);
  if (!got.ok) {
    if (got.why === "no published .mid") return;
    throw new Error(title + ": couldn't check for a newer save from another device — try again");
  }
  if (!auditSameMusic(d, got.pub).same) // the notes, or only what they sound through
    throw new Error(title + ": another device published a newer save — reopen the song to choose which copy to keep");
}
export async function publishSong(key, h, report) {
  report = report || (() => {});
  // a retired path (base.js MOVED_SONGS) is never written again: a draft left
  // under one would put a second copy of the song back in the repo
  if (Object.prototype.hasOwnProperty.call(MOVED_SONGS, key)) throw new Error(songTitleOf(MOVED_SONGS[key]) + " moved in the repo — open it from Open… and publish it there");
  const isOpen = key === S.songKey && !!S.song;
  if (isOpen) {
    if (S.cmp && S.cmp.showing === "repo") throw new Error("You are hearing the published copy — switch back to your version first (the compare bar).");
    sweepStrandedClones(); // never publish invisible stacks
    saveDraft(false); // the open song's edits land in its draft, same as any other song's, before it's read back below
  }
  const hisMusic = isOpen ? isComposition() : isCompositionKey(key); // never local/ — it has no repo path to publish a .mid to (bakesTempo, playback-only, is the wider one)
  const notes = await annotationsFor(key, {strict: true}); // repo file + local additions, tombstones subtracted (Bugs found: a tombstoned note republished); strict: never a stand-in or a failed read (AC4)
  let stored = null;
  try { stored = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { stored = null; }

  let doc = null, chop = null;
  if (hisMusic && stored) {
    const d = await draftRead(key); // whole draft, notes included (tracksRef drafts read through to IndexedDB)
    if (d && d.tracks) chop = await chopPublishCheck(key, d, notes, isOpen);
    if (d && d.tracks) await newerSaveGuard(key, d);
    if (d && d.tracks) {
      const ts = d.timesig || [4, 4];
      const resolved = resolveForBake(notes, d); // the list's OWN meter and pickup — never the globally open song's
      doc = {ppq: d.ppq, timesig: d.timesig, ...(d.source ? {source: d.source} : {}),
             tempos: bakeTempos(d.tempos, resolved, d.ppq), // d.tempos is the un-baked base (draftDoc's convention) — baked fresh every publish, never accumulated, so removing a tempo: note removes its baked event
             // Q9 (docs/provenance-plan.md): a declared meter bakes wherever
             // tempo bakes. Base = d's OWN [num,den] as a one-event list (the
             // file's own label, or his declared default on a fresh
             // composition — "one meter per song" today, so that's always
             // the whole un-baked base); bakeMeter returns it UNCHANGED when
             // there's no timesig: note (Q6: an import's own label written
             // back verbatim), or the declared meter's event otherwise —
             // baked fresh every publish, never accumulated, same as tempo.
             ...(bakesMeter(key) ? {timesigs: bakeMeter([{tick: 0, num: ts[0], den: ts[1]}], resolved)} : {}),
             tracks: d.tracks.map(tr => ({name: tr.name,
               ...(tr.midiPan !== undefined ? {midiPan: tr.midiPan} : {}),
               ...(tr.kit ? {kit: true} : {}),
      ...(tr.kitFrom ? {kitFrom: tr.kitFrom} : {}), // the capture's kitmap: GM key -> the game's captured key
      ...(tr.inst != null ? {inst: tr.inst} : {}), // the capture's instrument mark (inst:<n>): what PS1 / PS2 automatic groups read
               ...ctlCopy(tr),
               ...(tr.offset ? {offset: tr.offset} : {}),
               ...(tr.srcIndex !== undefined ? {srcIndex: tr.srcIndex} : {}), // docs/declared-vs-learner-spec.md phase 2: how source.metas reattaches after edits
               notes: tr.notes.map(n => ({...n}))}))};
    }
  }

  let wroteMid = false, midSig = null, midBytes = null;
  const stamp = Date.now();
  if (doc) {
    midSig = musicSig(doc); // now includes the baked tempo map: a tempo-only change republishes (Bugs found)
    if (!stored.midSig || stored.midSig !== midSig) { // never published, or music/baked-tempo changed since
      report("writing the .mid…");
      midBytes = writeMidi(doc); // hashed into the rollnotes header: only bytes this publish wrote are vouched for (an unchanged .mid may be another writer's bytes)
      const r1 = await putMidAt(key, h, midBytes);
      if (!r1.ok) throw new Error(".mid HTTP " + r1.status);
      wroteMid = true;
    }
  }

  const beats = isOpen ? beatsPerBarDisp() : ((declaredTsForKey(key) || [4])[0]);
  const base = key.replace(/\.midi?$/i, ""), title = base.split("/").pop();
  // P4 (docs/annotations-v2.md): the v2 header's origin — whatever's already
  // on disk for this song (never re-derived once set), else what this
  // device stashed at creation (fork/move/composition never yet published)
  const content = serializeNotesList(notes, beats, title, stamp, originFor(key, notes), wroteMid ? midHashOf(midBytes) : null); // midHash: the .mid this stamp belongs to (newer-save check, B1)
  report("publishing annotations…");
  const r2 = await putRollnotes(base + ".rollnotes.json", content, h, notes.baseStamp || 0);
  if (!r2.ok) throw new Error(".rollnotes.json HTTP " + r2.status);

  const coach = coachRead(key); // hers, in her own sidecar beside the song (Q30-36): published only when a device holds some, never touching the .rollnotes
  if (coach.length) {
    const r4 = await putRollnotes(base + ".comments.json", coachSerialize(coach, title, stamp), h);
    if (!r4.ok) throw new Error(".comments.json HTTP " + r4.status);
  }

  if (hisMusic && doc) {
    const r3 = await putSongsText(base + ".notes.txt", notesTxtFor(doc, key, chop, isOpen ? undefined : declaredPickupOf(notes) || 0), h); // the displayed frame + a chop header (H3); its own pickup
    if (!r3.ok) throw new Error(".notes.txt HTTP " + r3.status);
  }

  await askCommitLog(h, isOpen ? undefined : key, hisMusic); // the ✦ AI chat since the last save, appended to <song>.ask.md

  if (hisMusic) await uploadAudioClipsFor(key, notes, h, report); // recordings ride along, next to the .mid; "local" ones never (Bugs found: Publish all skipped this for a not-open song)
  if (wroteMid) await updateManifest(h, albums => manifestPlace(albums, null, key));
  if (hisMusic && doc) { if (isOpen) await filesMirror(); else await filesMirrorFor(key, doc, content, chop, declaredPickupOf(notes) || 0).catch(() => {}); } // the iPad app: the Files copy follows every Publish, not just the open song's (Bugs found)

  markPublished(key, stamp, content, {midSig: doc ? midSig : undefined});
  if (isOpen) cmpExit(); // published: the saved copy is now yours, nothing left to compare (Josh, Terminal #390)
  return {wroteMid};
}
// clips are addressed only by filename — audioDirFor(key) derives WHERE they
// live from the song's own key, so a moved song's clips must physically move
// with it or every audio: reference resolves against an empty new directory
// (Bugs found 2026-09-30, moveComposition — the clip stayed at the old dir).
// Runs after publishSong, which may already have uploaded a locally-held clip
// straight to the new path (from this device's IndexedDB, via renameLocal's
// idbAudioMove) — skip those, never double-upload. Must throw on any failure
// BEFORE the caller's delete loop runs: the old clips are never removed out
// from under a song that still needs them (same "old song stays whole" rule
// as the publishSong failure path above).
export async function copyAudioClips(oldKey, newKey, h, report) {
  const files = await audioDirFiles(oldKey, h);
  for (const file of files) {
    try {
      const there = await readData("songs", audioDirFor(newKey) + "/" + file, true);
      if (there.ok) continue; // publishSong's uploadAudioClipsFor already put this one at the new path
    } catch (err) { /* not there yet — copy it below */ }
    const src = await readData("songs", audioDirFor(oldKey) + "/" + file, true);
    if (!src.ok) throw new Error(file + ": couldn't read the clip to copy it");
    const bytes = new Uint8Array(await src.arrayBuffer());
    report((folderActive() ? "writing " : "uploading ") + file + " (" + (bytes.length / 1e6).toFixed(1) + " MB)…");
    const r = await putMidAt(audioDirFor(newKey) + "/" + file, h, bytes); // same PUT shape: any bytes
    if (!r.ok) throw new Error(file + " HTTP " + r.status);
  }
  return files; // every clip that was at the old dir — the caller's delete loop removes them all next
}
export function discardPending(key, idx) { // drop one never-synced note from the stash
  let notes = [];
  try { notes = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); }
  catch (err) {}
  const [gone] = notes.splice(idx, 1);
  if (notes.length) songLS.setItem("ff1roll-notes-" + key, JSON.stringify(notes));
  else songLS.removeItem("ff1roll-notes-" + key);
  if (gone && key === S.songKey) { // it may be live in the open song — drop there too
    liftHeld(gone);
    const k = S.rollnotes.findIndex(n => n.added && n.b1 === gone.b1 &&
      n.q1 === gone.q1 && n.text === gone.text && sameHeld(n, gone)); // two of one name waiting before the start chop share an anchor
    if (k >= 0) { S.rollnotes.splice(k, 1); finalizeNotes(); draw(); }
  }
  updateSyncBtn();
  renderSyncPending();
}
// The post-publish state update, for the open song and any other, alike
// (docs/provenance-plan.md P2 — Bugs found: Publish all never did any of
// this for a song that wasn't open, so its tombstones never cleared and its
// draft never learned it had been published). opts.keepDraft: annotations
// went up without the .mid (an analyzed song). opts.midSig: publishSong's
// baked signature of what it just wrote (or would have written) — stored
// separately from the legacy (un-baked) pubSig below, which several OTHER
// comparisons (draftDoc, pubCompareDraft, draftFingerprint) already agree on.
export function markPublished(key, stamp, content, opts) {
  opts = opts || {};
  clearTombstonesFor(key); // the pushed file IS the post-deletion state
  if (key === S.songKey && S.song) {
    S.rollnotes.forEach(n => { n.added = false; delete n.fid; }); // now canonical in the repo — as the pushed file has them, in memory's frame: the old file's identities are void
    S.fileTok = null;
    S.fileFrame = annoFrame(); // the pushed file is in memory's frame now: later tombstones are written in it (data-safety B6)
    saveLocalNotes();
    // Pages deploys lag the commit by ~1 min; a reload in that window fetches
    // the PRE-sync file and the notes look gone. Keep the EXACT pushed content
    // as a bridge — loadNotes prefers it while fresh and the CDN disagrees.
    recordLastSync(key, content || serializeRollnotes());
    if (stamp) {
      S.song.savedStamp = stamp; // cross-device freshness beacon
      if (isComposition() && !opts.keepDraft) saveDraft(true); // draft now clean, based on this save
    }
    if (opts.midSig !== undefined) { // patch in the baked signature saveDraft(true) doesn't know about
      let d = null; try { d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { d = null; }
      if (d) { d.midSig = opts.midSig; try { draftWrite(key, d); } catch (err) {} }
    }
    S.lastSubtitle = undefined;
    updateSubtitle();
    draw();
  } else {
    recordLastSync(key, content || "");
    songLS.removeItem("ff1roll-notes-" + key); // this device's local additions are now canonical in the repo file
    let d = null;
    try { d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { d = null; }
    if (d) {
      d.dirty = false;
      if (stamp) d.savedStamp = stamp;
      d.pubSig = musicSig({ppq: d.ppq, tracks: d.tracks, tempos: d.tempos}); // legacy, un-baked convention (see musicSig) — matters the next time this song is opened (openDraftDoc reads it)
      if (opts.midSig !== undefined) d.midSig = opts.midSig;
      try { draftWrite(key, d); } catch (err) { /* full: the next edit writes it */ }
    }
  }
}
export function markCurrentSongSynced(content, stamp, opts) { markPublished(S.songKey, stamp, content, opts); } // The ONE "ship everything" publish for the OPEN song, once it has a real
// folder path and hisMusic is true (isComposition()): ghsave's writing-mode
// branch below, and Publish-on-an-unsaved-song's continuation (fsgo, mode
// "publish", above) after saveSongAs has given it one. Returns the final
// status line; throws on failure (the .mid/annotations write itself) — the
// README/catalog refresh after are best-effort and never fail the publish.
export async function publishOpenComposition(h, report) {
  await publishSong(S.songKey, h, report);
  let readmeNote = "";
  try { await writeSongsReadme(h); } catch (err) { readmeNote = " (the repo's song list didn't update: " + err.message + ")"; } // the song is published either way
  await initCatalog().catch(() => {});
  updateSongBtn();
  renderSyncPending();
  return folderActive() ? "Published ✓ to " + fsRoot.name + " — song and annotations together."
                        : "Published ✓ — song and annotations together (Pages takes ~1 min)." + readmeNote;
}
// Publish on a song with no folder yet (lotion, 2026-10-03: Josh published
// "lotion" and only its annotations went anywhere — publishSong's hisMusic
// check is false for local/, which has no repo path to write a .mid to).
// Names it FIRST, via the SAME saveSongAs Save Version's first save already
// uses (renameLocalKeys carries the draft/notes/versions/origin — the one
// tested rename path, not a new one), THEN ships via publishOpenComposition
// — one publish function either way. A failure after the rename still
// leaves the song safely under its new name; Publish can just be tapped
// again. Called from fsgo's "publish"-mode branch (openSaveForm/below), and
// directly testable the same way saveSongAs already is.
export async function publishUnsavedSong(folder, name) {
  if (!(await saveSongAs(folder, name))) return false; // saveSongAs already explained why (e.g. a declined name clash) — nothing else happened, same as Save Version's own silent no-op here
  const token = writeToken(); // re-checked: openSyncSheet's gate already confirmed one before this sheet ever opened
  if (!token) { fileStatus("No GitHub token stored yet — add one in File → Settings. (Saved as " + songTitleOf(S.songKey) + " — Publish again once connected.)"); return false; }
  fileStatus("Publishing " + S.songKey + " (.mid + annotations)…");
  try {
    fileStatus(await publishOpenComposition(ghHeaders(token), m => fileStatus(m)));
    return true;
  } catch (err) {
    fileStatus("Publish failed: " + err.message + " (the song is saved under " + S.songKey + " — Publish again to retry)");
    return false;
  }
}
// sync every song with unsynced local notes, not just the loaded one — a key
// sweep touches many songs in one sitting and shouldn't strand work per-song.
// Publish all as a job (Josh's ask 4, 2026-09-29): one item per pending song
// — the exact same per-song flow, just wrapped so it reports progress and
// can be cancelled between songs; the publish dialog is the same one folder
// publishes use. One Publish-all job at a time. Publish all is SONGS only
// (Terminal #111, 2026-10-04): chats ride a job only when named in
// onlyKeys — the Chats section's "Publish chats" button, or one chat row.
export function pendingChatLabel(key) { return key === "general" ? "Front Desk chat" : key === "terminal" ? "Worker chat" : songTitleOf(key) + " chat"; } // a chat item's name in the job dialog and the Chats section
export function publishAllJobStart(statusFn, onlyKeys) { // onlyKeys: one row's Publish, or the chats — the same flow for just those keys
  const chats = pendingChats();
  const pending = onlyKeys ? pendingAll().filter(k => onlyKeys.includes(k)) : pendingSongs();
  if (!pending.length) { statusFn && statusFn("Nothing pending on this device."); return null; }
  if (jobsFind("publishall", null, true)) { statusFn && statusFn("A publish is already running — tap ⏳"); return null; }
  const items = pending.map(key => ({label: chats.includes(key) ? pendingChatLabel(key) : songTitleOf(key), key}));
  const jobTitle = onlyKeys && pending.length === 1 ? "Publish " + items[0].label : onlyKeys && pending.every(k => chats.includes(k)) ? "Publish chats" : "Publish all";
  return jobStart("publishall", jobTitle, items, async api => {
    try { await publishAllRun(api, pending, chats, items, statusFn); }
    finally { S._ownBeatDocs.clear(); } // the not-open songs' own-beat cache holds every parsed song it saw (step 1–4 review)
  }, {keys: onlyKeys ? onlyKeys.slice() : null}); // the selection stays with the job: Retry re-runs these keys, not everything pending
}
async function publishAllRun(api, pending, chats, items, statusFn) {
  const token = writeToken();
  if (!token) throw new Error("No GitHub token stored yet — add one in File → Settings.");
  const h = ghHeaders(token);
  let failed = 0, anyPublished = false;
  for (let i = 0; i < pending.length; i++) {
    if (api.aborted) { for (let j = i; j < pending.length; j++) api.update(j, {st: "cancelled"}); api.cancel(); return; }
    const key = pending[i], short = items[i].label;
    api.update(i, {st: "running", pct: 0});
    api.note("Publishing " + short + "…");
    try {
      if (chats.includes(key)) await askCommitLog(h, key); // a chat: the log only, never publishSong — general/terminal have no song (publishSong on "terminal" once wrote terminal.rollnotes.json), and a chat-only song has no music or annotations to write
      else { await publishSong(key, h, m => api.note(short + ": " + m)); anyPublished = true; }
      api.update(i, {st: "done", pct: 1});
    } catch (err) {
      failed++;
      api.update(i, {st: "failed", msg: err.message});
    }
  }
  if (anyPublished) try { await writeSongsReadme(h); } catch (err) { /* never fatal for the publish itself — the README is best-effort */ } // once per job, not once per song (Bugs found, docs/provenance-plan.md)
  await initCatalog().catch(() => {});
  updateSyncBtn();
  updateSongBtn();
  renderSyncPending();
  const msg = failed ? failed + " of " + pending.length + " failed to publish" : "Published " + (pending.length === 1 ? items[0].label : pending.length) + " ✓";
  api.note(msg);
  statusFn && statusFn(msg);
  if (failed) throw new Error(msg);
}
export async function fingerprintOldDrafts() {
  if (S.pubCheckRunning || LINK_SONGS) return;
  S.pubCheckRunning = true;
  let changed = false;
  const sheetOn = () => document.getElementById("syncsheet").classList.contains("on");
  if (sheetOn() && S.song) renderSyncPending(); // shows the "checking…" line
  try {
    for (const key of draftKeys()) {
      if (!syncable(key)) continue;
      let d = null; try { d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); } catch (err) { d = null; }
      if (!d || !d.dirty) { pubCheck.delete(key); continue; }
      if (!d.tracks) { pubCheck.set(key, "not checked: its notes live in this device's database (an import)"); continue; }
      const r = await pubCompareDraft(key, d);
      changed = true;
      if (r.same) {
        pubCheck.delete(key);
        if (key === S.songKey && S.song) { S.song.pubSig = d.pubSig; S.song.savedStamp = d.savedStamp || S.song.savedStamp; updateSongBtn(); }
      } else pubCheck.set(key, r.text);
      logDebug("publish check " + key.split("/").pop() + ": " + (r.same ? "matches the published copy — off the list" : r.text));
    }
  } finally { S.pubCheckRunning = false; }
  updateSyncBtn();
  if (sheetOn() && S.song) renderSyncPending(); // the list as checked (and the "checking…" line gone)
}

// once per launch, a few seconds in (after the boot's own fetches): the
// Publish (N) count is right before the sheet is ever opened
export function initPublish1() {
  if (typeof window !== "undefined" && !LINK_SONGS) setTimeout(() => { fingerprintOldDrafts().catch(() => {}); }, 4000);
}

export function initPublish2() {
  JOB_KINDS.publish = {
    label: j => "Publish · " + j.title,
    open: j => openPubJobSheet(j), // the publish dialog (Josh, 2026-09-29: the old jump to File → Open → folder "brought me to a weird page")
    retry: j => { const keys = (j.keys || []).filter(k => importDraftKeys().includes(k)); if (!keys.length) { setInfo(j.title + ": nothing left to publish"); return; } const job = publishJobStart(j.slug, keys, setInfo); if (job) openPubJobSheet(job); },
  };
}

export function initPublish3() {
  JOB_KINDS.publishall = {
    label: j => j.title,
    open: j => openPubJobSheet(j),
    retry: j => { // what is left of the job's own selection; a Publish all (no keys) is everything pending again
      const job = publishAllJobStart(setInfo, j.keys || undefined);
      if (!job) return;
      openPubJobSheet(job);
      if (job.keys && job.keys.length === 1) pubJobOneMotion(job); // a one-song retry is one motion too
    },
  };
}
