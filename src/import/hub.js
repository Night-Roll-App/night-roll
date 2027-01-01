import { FOLDER_NAMES } from "../model/catalog.js";
import { S } from "../state.js";
import { expandZips, isZip, zipName, zipEntries, zipEocdOf, zipCdEntries, zipLocalHeaderLength, zipJunk, zipTrap, zipUnpacked, inflateRaw, ZIP_TAIL } from "./zip.js";
import { archiveName, packName, packBase, isArchive, archiveOpen, archiveJunk, archiveLimits, archiveSize, archiveHasChip, unarchive, archiveError } from "./archive.js";
import { renameImportDraft, impDirTitle } from "./capture.js";
import { impRowId } from "./capture.js";
import { chipVaultFileSlug } from "../audio/chip.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { albumMetaFor } from "../model/provenance.js";
import { isCaptureKey } from "../model/provenance.js";
import { idbNsfGet, impSrcGet } from "../platform/storage.js";
import { draftStoreKey } from "../platform/storage.js";
import { catalogHas } from "../model/catalog.js";
import { appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { writeToken } from "../sync/publish.js";
import { renameRepoTitles } from "../sync/publish.js";
import { ghHeaders } from "../audio/chip.js";
import { songsheet } from "../ui/chrome.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { saveCfg } from "../platform/storage.js";
import { cfg, rawBase } from "../platform/storage.js";
import { chipKindOf } from "./capture.js";
import { sf2Magic } from "./capture.js";
import { audioMagic } from "./capture.js";
import { streamedAudioMagic } from "./capture.js";
import { createComposition } from "../session/files.js";
import { CHIPS } from "../audio/chip.js";
import { openChipImport } from "./capture.js";
import { impQueuePaint } from "./capture.js";
import { impQueueRun, impTrackPlan, impTrackLabel, chipTrackOrder, impResumeBoot, impZipKey, impZipHash, impZipKnown, impNotesRefresh, impTrashPurge, impBatchHeld, impQueueName } from "./capture.js";
import { impRunning, impBatchDone, impInboxResults, impInboxItemsOf } from "./capture.js";
import { cloudImported, cloudHolding } from "../player/cloud.js";
import { chipModules } from "../audio/chip.js";
import { importSf2File } from "./capture.js";
import { parseMidi, midiPickupBeats } from "../midi/parse.js";
import { nativeFs } from "../platform/folder.js";
import { stop } from "../audio/transport.js";
import { closeFileMenus } from "../ui/chrome.js";
import { isComposition } from "../model/provenance.js";
import { isLocalDraft } from "../model/edits.js";
import { barTicks } from "../model/rollnotes.js";
import { AUDIO_SIZE_GATE } from "./capture.js";
import { monoWavBytes } from "./capture.js";
import { decodeAudioBytes } from "../audio/clips.js";
import { slugFile } from "./capture.js";
import { forEachClip } from "../audio/clips.js";
import { idbAudioPut } from "../platform/storage.js";
import { writeClips } from "../audio/clips.js";
import { audioBufCache } from "../audio/clips.js";
import { fmtBarBeat } from "../gen/drummer.js";
import { annoSnapshot } from "../model/edits.js";
import { addTrackUndoable } from "../model/edits.js";
import { pushUndo } from "../model/edits.js";
import { audioDirText } from "../model/rollnotes.js";
import { setAnchorBQImpl as setAnchorBQ } from "../ui/note-editor.js";
import { resolveNote } from "../model/rollnotes.js";
import { deriveNoteTypes, pickupDirText } from "../model/rollnotes.js";
import { finalizeNotesImpl as finalizeNotes } from "../session/song.js";
import { saveLocalNotes } from "../model/edits.js";
import { saveDraft } from "../model/versions.js";
import { renderTrackbarImpl as renderTrackbar } from "../ui/trackbar.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { updateTrackGains } from "../audio/engine.js";
import { computeSongEnd } from "../model/song.js";
import { drawImpl as draw } from "../ui/chrome.js";
import { slugify } from "../model/provenance.js";
import { draftWrite, draftKeys } from "../model/versions.js";
import { openDraft } from "../session/song.js";
import { iconSvg } from "../ui/icons.js";
import { filesub } from "../ui/chrome.js";
import { playerGames, playerHandMidi, playerDeviceWord } from "../player/player.js";
import { coverGames, coverGameOfFolder, coversSeen, coverStripEl, coverAltsOpen, coverFill } from "../player/covers.js";
import { subfolderKeys } from "../model/catalog.js";
import { segTitle } from "../model/catalog.js";
import { nodeCount } from "../model/catalog.js";
import { nodeAt } from "../model/catalog.js";
import { parentFolder } from "../model/catalog.js";
import { folderTitle } from "../model/catalog.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { draftRow } from "../ui/chrome.js";
import { songListTree, songListRows, songListLabel, hasLocalCopy, openListSong } from "../ui/chrome.js";
import { songStatus } from "../ui/chrome.js";
import { albumHasTrackData } from "../model/album-order.js";
import { albumOrderControl, localAlbumOrder, localHasOrder } from "../model/album-order.js";
import { albumStart } from "../session/album.js";
import { albumClear } from "../session/album.js";
import { folderOf } from "../model/catalog.js";
import { importDraftKeys } from "./capture.js";
import { publishLabel } from "../ui/sheets.js";
import { publishDest } from "../ui/sheets.js";
import { jobsFind } from "../model/jobs.js";
import { titleCaseSlug } from "../model/catalog.js";
import { publishImportAsk } from "../sync/publish.js";
import { openPubJobSheet } from "../ui/sheets.js";
import { jobsOnChange, yieldTask } from "../model/jobs.js";
import { idbDraftDelete } from "../platform/storage.js";
import { fileStatus } from "../ui/chrome.js";
import { folderFromInput } from "../model/provenance.js";
import { ctlCopy } from "../midi/parse.js";
import { PLAYER } from "../edition.js";
import { songLS, kvOpen } from "../platform/songstore.js";

// ---- Import hub (docs/import-hub-design.md): File → Import… opens one screen,
// one section per format, instead of the old <label for="fileinput"> that just
// listed every extension in a row. Every section's Choose files… calls the SAME
// #fileinput.click() — a data-kind on the button only changes the status line's
// wording before the native picker opens; a file picked from the "wrong" section
// still falls through to openPickedFiles' own byte-sniff and routes correctly.
// a function, not a const object literal: FOLDER_NAMES is declared later in
// this same script (below the folders/save-form code) — evaluating its
// lookups here at top-level, at parse time, would hit the TDZ; a function
// body only reads FOLDER_NAMES once actually called, well after boot
export function importHubLabel(kind) {
  return {midi: "MIDI", nes: FOLDER_NAMES.nes, gb: FOLDER_NAMES["game-boy"],
    snes: FOLDER_NAMES.snes, genesis: FOLDER_NAMES.genesis, ps1: FOLDER_NAMES.ps1, ps2: FOLDER_NAMES.ps2,
    n64: FOLDER_NAMES.n64, sf2: "SoundFont", audio: "recording"}[kind];
}

// .m3u track-name playlists (the emu-scene convention: NSF rips ship with
// one). Zero-typing names (Josh, 2026-08-17 — hands hurt; data entry that a
// file already did is theft): pick the m3u with the NSF, or alone while an
// import session is open, and every row gets its real title.
// Zophar's playlists are latin-1, not UTF-8: the © in "©1989-12-15 Square" is
// one byte (0xA9). A plain UTF-8 decode turns it into U+FFFD, which defeated
// the copyright test below and made every FFL row read the same (Josh,
// 2026-09-27). Strict UTF-8 first — real UTF-8 rips keep working — else 1252.
export function decodeM3u(bytes) {
  try { return new TextDecoder("utf-8", {fatal: true}).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
export function parseM3u(text) { // ordered [{file, n, title, len}] — playlist order IS album order
  const list = [];
  for (const line of text.split(/\r?\n/)) {
    // NSF and GBS rips share the line shape; the length is M:SS (Game Boy rips)
    // or H:MM:SS(.fff) (every Zophar NES rip). Read as M:SS, "0:01:16" was 1 s:
    // every track a "jingle", captured 12 s, never retried (2026-09-27, the
    // Castlevania batch — Stalker came back 12 s of a 64 s song).
    // The part before "::" is the chip file the line belongs to. A rip can
    // hold more than one (Zophar's GB Tetris: DMG-TRA-0.gbs v1.0 and
    // DMG-TRA-1.gbs v1.1, with ONE line naming the second) — dropping it
    // applied that line to the first file's slot 2, over the v1.0 title
    // (docs/investigations/2026-10-04-gb-tetris-korobeiniki.md).
    const m = line.match(/^(.*?)::(?:NSF|GBS),(\d+),(.+?),(?:(\d+):)?(\d+):(\d\d(?:\.\d+)?)/);
    if (!m) continue;
    const raw = m[3].replace(/\\,/g, ",");
    // split only OUTSIDE brackets: "Bloody Tears (Street - Day time BGM)" is
    // one title, not "Bloody Tears (Street" + "Day time BGM)" (Castlevania II,
    // 2026-09-29 — the song came out as "Day time BGM)")
    const parts = []; let depth = 0, cur = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth = Math.max(0, depth - 1);
      if (depth === 0 && raw.startsWith(" - ", i)) { parts.push(cur); cur = ""; i += 2; continue; }
      cur += ch;
    }
    parts.push(cur);
    // two scenes, two layouts (the real FFL1 rip, 2026-09-27): NSF lines are
    // "Game - Artist - Title" with 1-based tracks; GBS lines are "Title -
    // Artist - Game - ©1989-12-15 Square" with 0-BASED tracks (gbsplay's
    // numbering, 0-16 for 17 subsongs) — title first, and +1 to the app's
    // rows. Keyed on the ::GBS marker, so a single picked per-track file
    // (no track 0 in sight) still lands on the right subsong.
    const gb = m[0].includes("::GBS,");
    const title = (gb && parts.length >= 2 ? parts[0] : parts.length >= 3 ? parts.slice(2).join(" - ") : parts[parts.length - 1]).trim();
    if (title) list.push({file: m[1].trim() || null, n: +m[2] + (gb ? 1 : 0), title, len: (+m[4] || 0) * 3600 + +m[5] * 60 + +m[6]});
  }
  return list;
}
// A plain playlist (Josh #1408 — "album order versus alphabetical order"): one file name per line, # lines are
// comments, a relative path names the file at its end. It orders a one-file-per-song set (SPC, PSF, PSF2, USF…):
// chipTrackOrder puts the files it names first, in its order. An NSF/GBS playlist (parseM3u's ::NSF lines) is not
// one: [] for any text holding such a line, so those keep their own path.
export function parsePlaylist(text) {
  const lines = String(text || "").split(/\r?\n/).map(l => l.replace(/^\uFEFF/, "").trim()).filter(l => l && !l.startsWith("#"));
  if (lines.some(l => /::(?:NSF|GBS),/.test(l))) return [];
  return lines.map(l => l.split(/[\\/]/).pop()).filter(Boolean);
}
export function playlistOfM3us(m3us) { return [].concat(...(m3us || []).map(m => parsePlaylist(decodeM3u(m.bytes)))); }
// A playlist line's file, as a slug ("DMG-TRA-1.gbs" → "dmg-tra-1"): the
// half of chipExtraVault's name that identifies a set's non-first file, so a
// line can be matched to the album track whose nsf.tracks[base].vault ends
// in ".dmg-tra-1.gbs". Null when the line names no file.
export function m3uFileSlug(file) { return file ? slugify(file.replace(/\.[a-z0-9]+$/i, "")) : null; }
// album.json's (or the device record's) nsf.tracks → the two lookups a
// playlist line resolves through: a line naming a non-first file matches a
// track with that file's slug in its own vault; every other line matches a
// track with no vault of its own. Lets the same n live once per chip file.
export function m3uTrackKeys(tracks) {
  const byN = {}, byFile = {};
  for (const [base, t] of Object.entries(tracks)) {
    const n = typeof t === "number" ? t : t && t.n;
    if (n == null) continue;
    const fs = chipVaultFileSlug(t && t.vault);
    if (fs) { if (byFile[fs + "::" + n] === undefined) byFile[fs + "::" + n] = base; }
    else if (byN[n] === undefined) byN[n] = base;
  }
  return {byN, byFile};
}
export function m3uTrackFor(keys, line) { const fs = m3uFileSlug(line.file); return (fs && keys.byFile[fs + "::" + line.n]) || keys.byN[line.n] || null; }
export function applyM3uNames(list) {
  if (!S.nsfSess) return 0;
  let applied = 0;
  for (const e of list) {
    const {title} = e;
    const row = S.nsfSess.rows[impRowId(e, list)];
    if (!row) continue;
    row.name.value = title;
    if (row.key) { // captured already: rename the draft in place
      const nk = renameImportDraft(row.key, title);
      if (nk !== null) row.key = nk;
    }
    applied++;
  }
  return applied;
}
// A playlist picked AFTER the import (Josh, 2026-09-28: Zelda and Super Mario
// Bros. 3 arrived as track-01…): the open song's album is the target; each
// playlist line names the song whose chip slot number matches — local drafts
// are renamed in place (file and title, as the import session does), a
// published album gets its titles in one album.json write.
export async function applyM3uToAlbum(list) {
  if (!S.songKey || !S.songKey.startsWith("albums/")) { setInfo("⚠ that is a track-name playlist — open a song from the album it names first"); return 0; }
  const dir = S.songKey.replace(/\/(?:songs\/)?[^/]+\.mid$/, "");
  const meta = await albumMetaFor(S.songKey);
  let tracks = meta && meta.nsf && meta.nsf.tracks;
  if (!tracks && isCaptureKey(S.songKey)) { const rec = await idbNsfGet(dir.split("/").pop()); tracks = rec && rec.tracks; } // unpublished: the device record
  if (!tracks) { setInfo("⚠ this album has no chip slot numbers to match the playlist against"); return 0; }
  const keys = m3uTrackKeys(tracks);
  const local = {}, published = {};
  for (const e of list) {
    const base = m3uTrackFor(keys, e), title = e.title;
    if (!base || !title) continue;
    const key = dir + "/" + base + ".mid";
    const draft = songLS.getItem(draftStoreKey(key));
    if (draft !== null && !(JSON.parse(draft) || {}).savedStamp) local[key] = title; else if (catalogHas(key)) published[key] = title;
  }
  const count = Object.keys(local).length + Object.keys(published).length;
  if (!count) { setInfo("⚠ no playlist line matched a song of this album (slot numbers differ?)"); return 0; }
  const ok = await appConfirm("NAME " + count + " SONG" + (count === 1 ? "" : "S") + "?",
    "From the playlist, by chip slot number: " + Object.keys(local).length + " local, " + Object.keys(published).length + " published" +
    (Object.keys(published).length ? " (one album.json write on GitHub)" : "") + ".", "Name them", "Cancel");
  if (!ok) return 0;
  let done = 0;
  for (const [key, title] of Object.entries(local)) { if (renameImportDraft(key, title) !== null) done++; }
  if (Object.keys(published).length) {
    const token = writeToken();
    if (!token) { setInfo("✓ " + done + " local song(s) named; the published ones need a GitHub token (File → Settings)"); return done; }
    setInfo("naming " + Object.keys(published).length + " published song(s)…");
    await renameRepoTitles(published, ghHeaders(token));
    for (const [key, title] of Object.entries(published)) { for (const songs of Object.values(S.CATALOG)) { const e = songs.find(x => x[1] === key); if (e) e[0] = title; } done++; } // the manifest write is done; the CDN copy lags
  }
  if (songsheet.classList.contains("on") && S.songViewRedraw) S.songViewRedraw();
  updateSongBtn();
  setInfo("✓ " + done + " song" + (done === 1 ? "" : "s") + " named from the playlist");
  return done;
}
// "create mine": a public <login>/night-roll-archive for this user's game files
// and instruments. A user on their own songs repo started with none, so their
// published imports played only on the importing device (Josh, 2026-09-28).
// Reuses an existing repo of that name; creating needs a token allowed to
// create repositories, and the status line says so when GitHub refuses.
export async function createGameFilesRepo(say) {
  const token = writeToken();
  if (!token) { say("Add your token (step 2) first."); return null; }
  const h = ghHeaders(token);
  const me = await fetch("https://api.github.com/user", {headers: h});
  if (!me.ok) { say("GitHub didn't accept the token (HTTP " + me.status + ")."); return null; }
  const login = (await me.json()).login, name = "night-roll-archive", full = login + "/" + name;
  const have = await fetch("https://api.github.com/repos/" + full, {headers: h});
  if (!have.ok) {
    const r = await fetch("https://api.github.com/user/repos", {method: "POST", headers: h,
      body: JSON.stringify({name, description: "Game files and instruments for Night Roll", private: false, auto_init: true})});
    if (!r.ok) { say("GitHub wouldn't create " + full + " (HTTP " + r.status + "). The token needs permission to create repositories — or create it on github.com and type its name here."); return null; }
  }
  saveCfg({nsfRepo: full, nsfBase: rawBase(full)}); cfg.c = null;
  say("✓ " + full + (have.ok ? " (already there) " : " created ") + "— your game files and instruments go there from now on. If your token only lists some repos, add this one to it.");
  return full;
}
// ---- which picked files make one album (Josh, 2026-11-28: two SNES zips and an
// NSF picked together on his iPhone became ONE album named after the first zip's
// game, the NSF dropped; then "one album per file — but what if you just select
// multiple single song files? Be careful."). The rule, by what the files ARE:
//  · a zip is one album — one per game folder when it holds several (folders whose
//    songs share one game tag, Disc 1/Disc 2, stay one); two zips never merge
//  · a whole-soundtrack chip file (NSF, GBS) is one album, unless a picked playlist
//    names it together with another picked file or both carry one game name (two ROM
//    revisions of one rip — the Game Boy Tetris shape, tests/multi-file-chip)
//  · loose one-song-per-file chips (SPC, VGM, PSF, USF…) group by the game tag in
//    the files, untagged ones by their folder, else together — one game's loose
//    songs never split
//  · a set's library (.psflib) rides with every album whose songs name it (all of
//    its source's albums of that kind when none does); a playlist with the album
//    holding a file it names, else its source's first album
// Pure: items are importTagged's {name, bytes, zip, dir, kind, game, lib, libRefs,
// m3u: lower-cased file names a playlist names | null, parsed: {name} | {songs} | null}; albums come in pick order,
// each with its song titles (importAlbumTitles).
export function importAlbums(items) {
  const norm = x => String(x || "").trim().toLowerCase().replace(/\s+/g, " ");
  const groups = [], byKey = new Map();
  const srcOf = it => it.zip ? "z:" + it.zip : "loose";
  for (const it of items.filter(x => x.kind && !x.lib)) {
    const per = !!(CHIPS[it.kind] && CHIPS[it.kind].perFile);
    const sub = it.zip ? "d:" + (it.dir || "") : per ? (it.game ? "g:" + norm(it.game) : "d:" + (it.dir || "")) : "n:" + (norm(it.game) || norm(it.name));
    const key = srcOf(it) + "|" + it.kind + "|" + sub;
    let g = byKey.get(key);
    if (!g) { g = {src: srcOf(it), kind: it.kind, zip: it.zip || "", dirs: new Set(), games: new Map(), files: [], m3us: [], libs: []}; byKey.set(key, g); groups.push(g); }
    g.files.push(it); g.dirs.add(it.dir || "");
    if (it.game) g.games.set(norm(it.game), it.game);
  }
  const merge = (a, b) => { a.files.push(...b.files); for (const d of b.dirs) a.dirs.add(d); for (const [k, v] of b.games) a.games.set(k, v); groups.splice(groups.indexOf(b), 1); };
  for (let i = 0; i < groups.length; i++) for (let j = groups.length - 1; j > i; j--) { // one zip's folders of one game are one album
    const a = groups[i], b = groups[j];
    if (a.zip && a.src === b.src && a.kind === b.kind && a.games.size === 1 && b.games.size === 1 && [...a.games.keys()][0] === [...b.games.keys()][0]) merge(a, b);
  }
  const holds = (g, f) => g.files.some(x => x.name.toLowerCase() === f);
  { // a source's playlists, together, naming two of its whole-soundtrack files: one rip (Game Boy rips ship one .m3u per track)
    const named = new Map();
    for (const m of items.filter(x => x.m3u)) { const set = named.get(srcOf(m)) || new Set(); m.m3u.forEach(f => set.add(f)); named.set(srcOf(m), set); }
    for (const [src, files] of named) {
      const hit = groups.filter(g => g.src === src && !(CHIPS[g.kind] && CHIPS[g.kind].perFile) && [...files].some(f => holds(g, f)));
      for (const b of hit.slice(1)) if (b.kind === hit[0].kind) merge(hit[0], b);
    }
  }
  if (!groups.length) return [];
  for (const m of items.filter(x => x.m3u)) {
    const mine = groups.filter(g => g.src === srcOf(m));
    (mine.find(g => m.m3u.some(f => holds(g, f))) || mine[0] || groups[0]).m3us.push(m);
  }
  for (const l of items.filter(x => x.kind && x.lib)) {
    const kin = groups.filter(g => g.src === srcOf(l) && g.kind === l.kind);
    const named = kin.filter(g => g.files.some(f => (f.libRefs || []).includes(l.name.toLowerCase())));
    for (const g of named.length ? named : kin.length ? kin : groups.filter(g => g.kind === l.kind)) g.libs.push(l);
  }
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, {numeric: true});
  return groups.map(g => {
    const base = packBase(g.zip), dir = [...g.dirs][0] || "";
    const multiDir = g.zip && groups.some(o => o !== g && o.src === g.src);
    const label = g.games.size === 1 ? [...g.games.values()][0] : g.zip ? base + (multiDir && dir ? " — " + dir.split("/").pop() : "") : g.files[0].name.replace(/\.[a-z0-9]+$/i, "");
    const per = !!(CHIPS[g.kind] && CHIPS[g.kind].perFile);
    const files = g.files.slice().sort(byName), m3us = g.m3us.slice().sort(byName);
    const titles = importAlbumTitles(files, per, m3us);
    const twins = files.filter(f => f.twinLeft).map(f => "left alone: " + f.twinLeft); // nsfeExpand's dropped .nsf twin
    const note = [importPlaylistNote(files, per, m3us, titles)].concat(twins).filter(Boolean).join(" · ");
    // several games' files in one zip folder, no playlist making them one rip: no file's own name is the album's, so it
    // keeps the name the pick gives it (openChipAlbum), and not the first file's (starter-nes.zip came in as "Battle")
    const named = !per && !!g.zip && g.games.size > 1 && !m3us.length;
    return {kind: g.kind, label, ...(named ? {named: true} : {}), zip: g.zip, count: per ? g.files.length : 0, titles, note,
            files: files.concat(g.libs).map(f => ({name: f.name, bytes: f.bytes})),
            m3us: m3us.map(f => ({name: f.name, bytes: f.bytes}))};
  });
}
// A whole-soundtrack file whose playlist names fewer songs than the file holds: the import takes only the listed
// ones (impTrackPlan), so the import screen says so — "22 songs in file · playlist lists 5". The numbers are the
// file's own slot count and the plan's length, never a per-game table. A one-song-file set never drops a file
// (chipTrackOrder puts the unlisted ones after), so it gets no note.
export function importPlaylistNote(files, per, m3us, titles) {
  if (per || !m3us.length || !titles) return "";
  const read = files.filter(f => f.parsed);
  const inFile = read.reduce((n, f) => n + (f.parsed.songs || 0), 0);
  return inFile > titles.length ? inFile + " songs in file" + (read.length > 1 ? "s" : "") + " · playlist lists " + titles.length : "";
}
// An album's song titles before it opens, in capture order, as the capture's job will name them: openChipImport's
// own list (impTrackPlan) over what importTagged already read — a one-song file's tag title (SPC ID666/xid6, PSF
// [TAG], VGM GD3) or its file name, a whole soundtrack's slot count and its playlist's titles. No file is read
// again. null when nothing could be read (the queue then shows the count, the game's line says what failed).
export function importAlbumTitles(files, per, m3us) {
  try {
    if (per) { const set = chipTrackOrder(files.filter(f => f.parsed), playlistOfM3us(m3us)); return set.length ? impTrackPlan(null, set).map(impTrackLabel) : null; }
    const fileSet = [];
    let off = 0;
    for (const f of files) if (f.parsed) { fileSet.push({name: f.name, parsed: f.parsed, offset: off}); off += f.parsed.songs || 0; }
    if (!files.length || !files[0].parsed) return null; // the first file names the album: unreadable, the album does not open
    const lines = m3us.length ? [].concat(...m3us.map(m => parseM3u(decodeM3u(m.bytes)))) : null;
    return impTrackPlan(null, null, fileSet, lines).map(impTrackLabel);
  } catch (err) { return null; }
}
// the picked files with what importAlbums groups by: each chip file's kind and
// game (a one-song file's game tag; a whole soundtrack's own name), a library's
// flag, the libraries a song names, the files a playlist names
export async function importTagged(loaded) {
  const out = [];
  let last = performance.now(); // every file of the pick is parsed here: hand the thread back each 8 ms of it (a 92-file album was one block)
  for (const f of loaded) {
    if (performance.now() - last >= 8) { await yieldTask(); last = performance.now(); }
    const it = {name: f.name, bytes: f.bytes, zip: f.zip || "", dir: f.dir || "", kind: null, game: "", lib: false, libRefs: [], m3u: null, ...(f.twinLeft ? {twinLeft: f.twinLeft} : {})};
    out.push(it);
    if (/\.m3u8?$/i.test(f.name)) { const text = decodeM3u(f.bytes); it.m3u = parseM3u(text).map(e => String(e.file || "").toLowerCase()).filter(Boolean).concat(parsePlaylist(text).map(x => x.toLowerCase())); continue; }
    it.kind = chipKindOf(f.bytes, f.name);
    if (!it.kind) continue;
    const c = CHIPS[it.kind];
    it.lib = !!(c.libFile && c.libFile(f.name));
    if (it.lib) continue;
    try {
      const M = await chipModules(it.kind);
      const p = c.tagsAsync ? await c.tagsAsync(M)(f.bytes, f.name) : c.parseAsync ? await c.parseAsync(M)(f.bytes, f.name) : c.parse(M)(f.bytes); // tagsAsync: a kind whose full parse is big reads only what grouping needs (openChipImport parses it in full)
      const g = String((c.perFile ? p.game : p.name) || "").trim();
      it.game = g === "<?>" ? "" : g;
      it.libRefs = (p.libs || []).map(x => String(x).toLowerCase());
      const t = c.perFile && M.parseTrackName ? M.parseTrackName(f.name) : null; // what importAlbumTitles lists before the album opens: the title openChipImport gives the song
      it.parsed = c.perFile ? {name: p.name || (t && t.title) || "", ...(p.ext ? {ext: p.ext} : {})} : {songs: p.songs || 0}; // ext: the tag's track number orders the list (chipTrackOrder)
    } catch (err) { /* unreadable here — openChipImport says so for its album */ }
  }
  return out;
}
// one album from importAlbums into the import sheet; true once its session is open
export async function openChipAlbum(a) {
  if (a.zipFile) { // a game of a many-zip pick (openPickedFileList): its zip is read again now, on its own
    const r = await zipPickAlbums(a.zipFile, a.zipName, a.zipChunk); // a zip too big to read whole: only this game's piece
    a = r.albums[a.zipChunk != null ? a.chunkPart || 0 : a.part || 0];
    if (!a) throw new Error("its files could not be read");
  } else if (a.folderFiles) { // a game of a folder pick (folderFeed): its files are read again now, on their own
    const albums = await folderGameAlbums(a.folderFiles, a.folder.key, a.folder.multi, a.folder.suffix);
    a = albums[a.part || 0];
    if (!a) throw new Error("its files could not be read");
  }
  const names = a.m3us.length ? [].concat(...a.m3us.map(x => parseM3u(decodeM3u(x.bytes)))) : null;
  const ok = !!(await openChipImport(a.kind, a.files[0].bytes, a.files[0].name, names, a.files, playlistOfM3us(a.m3us), a.m3us.map(x => decodeM3u(x.bytes)))); // the texts: their "# Music by" comment is the album's credit (capture.js impCredit)
  if (ok && S.nsfSess && PLAYER && a.named) document.getElementById("impslug").value = a.label;
  if (ok && S.nsfSess) S.nsfSess.cloudFiles = a.files.concat(a.m3us); // the files that made this game (its libraries and playlists too): what player/cloud.js puts in iCloud once it is in
  return ok;
}
// NSFe in a pick: each becomes the plain NSF the import takes plus a
// playlist beside it, written in the Zophar line shape parseM3u reads, so
// its titles/lengths/order ride the M3U path (the game name from auth is
// the NSF header's, which names the album). Track lengths: time, fade kept
// in the fade field as m3u lines do.
// An .nsf beside the .nsfe of the same game (For Claude #47: one album, every song twice) is left alone and the
// .nsfe kept (names, lengths). Twins only when they match: the same name and song count, or the same song count,
// header title, load and init address. Same zip/folder only. Two different games never pair.
export function nsfTwinHead(b) {
  if (!(b && b.length >= 0x80 && String.fromCharCode(...b.subarray(0, 5)) === "NESM\x1a")) return null;
  return {songs: b[6], load: b[8] | b[9] << 8, init: b[10] | b[11] << 8, title: String.fromCharCode(...b.subarray(0x0E, 0x2E)).replace(/\0[\s\S]*$/, "").trim().toLowerCase()};
}
export function nsfTwins(nsf, nsfe) { // nsf, nsfe: {name, zip, dir, head}
  if ((nsf.zip || "") !== (nsfe.zip || "") || (nsf.dir || "") !== (nsfe.dir || "") || !nsf.head || !nsfe.head || nsf.head.songs !== nsfe.head.songs) return false;
  const a = nsf.head, b = nsfe.head;
  return nsf.name.replace(/\.nsf$/i, "").toLowerCase() === nsfe.name.replace(/\.nsfe$/i, "").toLowerCase() || (!!a.title && a.title === b.title && a.load === b.load && a.init === b.init);
}
export async function nsfeExpand(loaded) {
  const isNsfe = f => f.bytes.length > 8 && String.fromCharCode(...f.bytes.subarray(0, 4)) === "NSFE";
  if (!loaded.some(isNsfe)) return loaded;
  const M = await chipModules("nsf"), out = [];
  const made = new Map(loaded.filter(isNsfe).map(f => [f, M.nsfeToNsf(f.bytes)]));
  const twin = new Map(), taken = new Set(); // a plain .nsf → the .nsfe it is the twin of
  for (const f of loaded) {
    const h = !isNsfe(f) && nsfTwinHead(f.bytes);
    if (!h) continue;
    const e = [...made.keys()].find(x => !taken.has(x) && nsfTwins({...f, head: h}, {...x, head: nsfTwinHead(made.get(x).bytes)}));
    if (e) { twin.set(f, e); taken.add(e); }
  }
  const leftOf = new Map([...twin].map(([n, e]) => [e, n.name + " (same game as " + e.name + ")"]));
  for (const f of loaded) {
    if (twin.has(f)) continue;
    if (!isNsfe(f)) { out.push(f); continue; }
    const e = made.get(f), base = f.name.replace(/\.nsfe$/i, "");
    out.push({...f, name: base + ".nsf", bytes: e.bytes, ...(leftOf.has(f) ? {twinLeft: leftOf.get(f)} : {})});
    if (!e.listed) continue;
    const clean = s => String(s || "?").replace(/ - /g, " – ").replace(/,/g, "\\,");
    const hms = ms => { const t = Math.max(0, ms) / 1000; return Math.floor(t / 3600) + ":" + String(Math.floor(t / 60) % 60).padStart(2, "0") + ":" + (t % 60).toFixed(3).padStart(6, "0"); };
    const lines = e.tracks.map(t => base + ".nsf::NSF," + t.n + "," + clean(e.game) + " - " + clean(e.artist) + " - " + String(t.title || "Track " + t.n).replace(/,/g, "\\,") + "," + hms(t.ms) + ",," + (t.fadeMs >= 0 ? Math.round(t.fadeMs / 1000) : ""));
    // the auth chunk's whole artist rides as the comment line a ripped playlist carries (the header above holds 31 characters of it)
    if (e.credit) lines.unshift("# Music by " + e.credit);
    out.push({...f, name: base + ".m3u", bytes: new TextEncoder().encode(lines.join("\n") + "\n")});
  }
  return out;
}
// A file that came inside a folder (＋ Folder…, a folder handed over, a browser's folder input) carries its place under
// that folder: "Set/Disc 1/01.nsf". The folder plays the part a zip's name plays (hub.js importAlbums groups by
// zip + dir), so the folder Files makes by unpacking a set imports as the same albums the set's zip does.
export function pickedFolderOf(f) {
  const parts = String((f && (f.nrPath || f.webkitRelativePath)) || "").split("/").filter(Boolean);
  return parts.length > 1 ? {zip: parts[0], dir: parts.slice(1, -1).join("/")} : {};
}
// A drop (import-folder plan step 5): a dropped folder is one unreadable entry in dataTransfer.files, so a drop holding a
// folder is read from its entry tree instead, each file carrying its place under the folder (nrPath, as a folder input's
// webkitRelativePath), and then goes where a folder pick goes. Hidden files are the system's; 8 folders deep is the
// last level read, as the native walk's. The entries are taken before the first await: a drop's items die after it.
export const DROP_MAX_ENTRIES = 200000;
export async function droppedFiles(dt) {
  const entries = [...((dt && dt.items) || [])].map(i => (i && i.kind === "file" && i.webkitGetAsEntry) ? i.webkitGetAsEntry() : null);
  if (!entries.some(e => e && e.isDirectory)) return [...((dt && dt.files) || [])];
  // 200,000 entries looked at is the native walk's own stop (FolderLimits.maxVisited): a File is a handle, not its bytes, and
  // the folder pick's 5,000-file / 4 GB cut still applies to the music in what was listed
  const out = [];
  let seen = 0;
  const fileOf = e => new Promise((ok, no) => e.file(ok, no));
  const kidsOf = async d => {
    const r = d.createReader(), all = [];
    for (;;) { const got = await new Promise((ok, no) => r.readEntries(ok, no)); if (!got.length) return all; all.push(...got); }
  };
  const walk = async (e, at, depth) => {
    if (!e || /^\./.test(e.name) || ++seen > DROP_MAX_ENTRIES) return;
    if (e.isFile) {
      try { const f = await fileOf(e); if (at.includes("/")) try { f.nrPath = at; } catch (err) { /* a frozen File keeps its name */ } out.push(f); }
      catch (err) { /* a file the browser cannot hand over is left out */ }
      return;
    }
    if (!e.isDirectory || depth >= 8) return;
    let kids = [];
    try { kids = await kidsOf(e); } catch (err) { return; }
    kids.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
    for (const k of kids) await walk(k, at + "/" + k.name, depth + 1);
  };
  for (const e of entries) await walk(e, e ? e.name : "", 0);
  return out;
}
// A lone archive is listed before the import screen: "Opening X…" with a Stop on the info line (a big one is not a dead
// pause that cannot be ended). Stop ends the unpacker (archive.js isAborted). → whether it holds chip music, or null when stopped.
async function listedChip(file, name) {
  let stopped = false;
  setInfo("Opening " + name + "…", null, () => { stopped = true; });
  try { return await archiveHasChip(file, name, (a, b) => pickedRange(file, a, b), NOT_CHIP, () => stopped); }
  catch (err) { if (stopped) { setInfo("Stopped opening " + name + "."); return null; } throw err; }
}
// a picked file that opens as a game of its own: a zip, or a .7z/.rar/.rsn (src/import/archive.js), by name or first bytes
export function isPack(f) { return !!f && (packName(f.name) || (f.bytes ? isZip(f.bytes) || isArchive(f.bytes) : false)); }
// Stop import ends an unpack in the middle: tied to the queue that started it (a newer pick or a resume taking S.impQueue
// over, or the queue ending, stops it too)
const packAborter = () => { const q = S.impQueue; return () => S.impQueue !== q || !!(q && q.stop); };
// An archive that cannot be read is a game card of its own with ✗ and why (impQueueRun: never opened; impInboxResults:
// its Import-folder item goes to Couldn't import with that line). A zip that cannot be read says so the same way.
function packFailed(f, name, err, extra) {
  const why = err && err.archive ? err.why : "Couldn't be read (" + (err && err.message || "unknown") + ").";
  return {kind: null, label: name, count: 0, titles: null, files: [], m3us: [], failed: why, ...(f && f.nrItem ? {inboxItems: [f.nrItem]} : {}), ...(extra || {})};
}
// ...and one that opens but has no chip music in it: the same card, never a zip that comes in and is not mentioned (Retro
// review, 2026-12-24: it vanished from a mixed pick). why: packHolds' word for what it does hold.
function packEmpty(f, name, why, extra) { return {...packFailed(f, name, {archive: true, why}, extra), ...(why === PACK_SHUT ? {} : {empty: true})}; } // empty: opened, nothing to import (capture.js impUnopened counts it apart)
const PACK_EMPTY = "No music files in it.";
const PACK_MIDI = "Only MIDI files in it. Import it by itself to add them.", PACK_OTHER = "Only recordings or a SoundFont in it, no game music.";
const PACK_SHUT = "Damaged or incomplete, so its files couldn't be read.";
function packHolds(names, shut) { // what a pack with no chip music holds, by its entries' names
  return shut ? PACK_SHUT : names.some(n => /\.(midi?|smf|kar|rmi)$/i.test(n)) ? PACK_MIDI : names.some(n => /\.(wav|mp3|m4a|aac|ogg|flac|aiff?|caf|opus|sf2)$/i.test(n)) ? PACK_OTHER : PACK_EMPTY;
}
// A pick of several zips (Josh #1383: all 58 of his game zips, 166 MB, on the iPhone) used to be read whole, every
// file at once, before the import screen came — it was slow to come and then went (the web view ran out of memory
// and reloaded). Now the screen opens at once and the zips are read one at a time: each one to list its games and
// their songs (the same reading as a single pick's, so the screen names them the same), its bytes let go before
// the next; and once more when its game's turn comes. The queue holds each game as its zip's File and its place
// among that zip's games, never the bytes. Anything else (one file, or loose files) is read as it always was.
export async function openPickedFileList(files) { // File objects from the picker, a drop, a folder or a hand-over
  // an import picked while the song store is still opening would see no stubs and no zip record and write over them
  if (!songLS.ready()) await kvOpen();
  // a game from iCloud holds its claim (S.impCloudIn, cloudGameImport) until its queue takes it (capture.js impQueueRun):
  // his pick waits here meanwhile, so it is never taken for that game
  while (S.impCloudIn) await new Promise(r => setTimeout(r, 300));
  // a folder: a game at a time (folderFeed). The Player only: the editor's folder pick still takes SoundFonts,
  // recordings and MIDI by their header (code review 13)
  if (PLAYER && files.some(f => pickedFolderOf(f).zip)) return openFolderPick(files);
  const packs = files.length > 0 && files.every(f => packName(f.name));
  const bigZip = PLAYER && files.length === 1 && zipName(files[0].name) && (files[0].size || 0) >= importPartBytes(); // read in pieces, below
  const shellZips = PLAYER && files.length > 0 && files.every(isRef); // the Retro shell's copy by address (nativeIncoming): the queue keeps the address, never the bytes
  let queue = packs && (files.length >= 2 || bigZip || shellZips);
  // one .7z/.rar/.rsn picked alone is listed first: chip music goes through the queue, as a zip of it does; an archive
  // of only MIDI, SoundFonts or recordings is read whole (as such a zip is); one that cannot be read gets its ✗ card there
  if (PLAYER && packs && !queue && archiveName(files[0].name)) {
    try { queue = await listedChip(files[0], files[0].name); if (queue === null) return; } // Stop on the line: the unpacker is ended, nothing opens
    catch (err) { if (!err.archive) { setInfo(files[0].name + ": couldn't read it (" + err.message + ")"); return; } queue = true; } // one that cannot be opened gets its card (✗ and why) on the import screen, as in a folder
    if (/^Opening /.test(S.infoFull || "")) setInfo(""); // the listing is over: no stale "Opening …" over the Library
  }
  if (!queue) {
    let loaded = [];
    const tooBig = [];
    for (const f of files) {
      if (pickedFolderOf(f).zip && /^\./.test(f.name)) continue; // a folder's hidden files (.DS_Store, ._x) are the system's, not his
      // an archive read whole here sits on the page and again in the unpacker: over a game's cap it is not read at all
      if (archiveName(f.name) && (f.size || 0) > importPartBytes()) { tooBig.push(archiveError(files.length > 1 ? "part" : "whole", f.name, importPartBytes()).message); continue; }
      loaded.push({name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), ...pickedFolderOf(f)});
    }
    if (tooBig.length) setInfo(tooBig.join(" · "));
    if (!loaded.length) return;
    if (files.some(f => pickedFolderOf(f).zip)) { // a folder holds covers, notes and the like beside its music: those are left out, quietly
      loaded = loaded.filter(f => isPack(f) || isMusicFile(f));
      if (!loaded.length) { setInfo("nothing to import in that folder — no music files in it"); return; }
    }
    await openPickedFiles(loaded);
    return;
  }
  const skipped = [];
  let found = 0;
  await impQueueRun([], openChipAlbum, null, async (add, at) => {
    await impNotesRefresh(); // impZipKnown: a zip whose songs lost their notes imports again
    for (let i = 0; i < files.length; i++) {
      at(i, files.length);
      let zipKey = null; try { zipKey = await impZipKey(files[i].name, pickedBlob(files[i])); } catch (err) { zipKey = null; }
      const known = zipKey && impZipKnown(zipKey);
      if (known) { // imported before and unchanged (#1415): listed, not read
        for (const d of known) if (!add({kind: null, label: impDirTitle(d), count: 0, titles: null, files: [], m3us: [], already: true, zipKey})) return;
        found++;
        continue;
      }
      let r;
      try { r = await zipPickAlbums(files[i], files[i].name); }
      catch (err) {
        if (err.message === "cancelled") return; // Stop import while it unpacked
        if (!add(packFailed(files[i], files[i].name, err, {zipKey}))) return; // a card of its own, ✗ and why
        found++;
        continue;
      }
      skipped.push(...r.skipped);
      if (!r.albums.length) { // no chip music: a card of its own too, ✗ and why
        if (!add(packEmpty(files[i], files[i].name, packHolds(r.names || [], !(r.names || []).length && r.skipped.length), {zipKey}))) return;
        found++;
      }
      for (let k = 0; k < r.albums.length; k++) {
        const a = r.albums[k];
        if (!add({kind: a.kind, label: a.label, count: a.count, titles: a.titles, note: a.note || "", files: [], m3us: [], zipFile: files[i], zipName: files[i].name, part: k, zipKey, ...zipChunkOf(a)})) return;
        found++;
      }
      r = null;
      await yieldTask();
    }
    if (!found) setInfo("nothing to import in those archives — no music files in them");
    else if (skipped.length) setInfo("skipped " + skipped.length + " entr" + (skipped.length === 1 ? "y" : "ies") + " (" + skipped.slice(0, 3).join(", ") + (skipped.length > 3 ? ", …" : "") + ")");
  });
}
// ---- Import a folder (nr plans/2026-12-04-import-folder.md, review change 3 — Retro's slice). A folder pick used to
// read every file it held into memory before the import screen came (the #1383 failure, on the folder path). Now the
// screen opens at once and the pick goes through the queue a game at a time, as many zips do: each game's files are
// read to list its songs and let go, then read again when its turn comes. The queue holds File references (or, from
// the Retro shell, the address of its copy — nativeIncoming), never the bytes. The same rule as the shell's
// FolderPick.swift makes the games:
//  · a folder that directly holds music files is one game; a "Disc 1"/"CD 2" folder is part of its parent's game
//  · a zip in the folder is a game of its own (several, when it holds several)
//  · a set library (.psflib, .psf2lib, .usflib) in a folder above goes with every game below it
//  · only the kinds the import reads are taken (FOLDER_IMPORT_EXTS; a file with no extension is tried); every other
//    file is left alone and counted; a .7z/.rar/.rsn is a game of its own, as a zip is (src/import/archive.js)
// A flat folder of many one-song files stays one game, the way a pick of those files is one (in parts, past importPartBytes).
// The list the Retro shell copies (app-player FolderPick.swift exts — its unit test and check-release.sh compare them).
export const FOLDER_IMPORT_EXTS = ["zip", "7z", "rar", "rsn", "nsf", "nsfe", "gbs", "spc", "vgm", "vgz", "psf", "minipsf", "psflib", "psf2", "minipsf2", "psf2lib", "usf", "miniusf", "usflib", "m3u", "m3u8", "mid", "midi"];
const PACK_EXTS = new Set(["zip", "7z", "rar", "rsn"]); // a game of its own in a folder (archive.js PACK_NAME)
export const FOLDER_LIB = /\.(psflib|psf2lib|usflib)$/i;
export const FOLDER_DISC = /^(disc|disk|cd)[ _-]*[0-9a-z]{1,2}$/i;
export const FOLDER_MAX_FILES = 5000, FOLDER_MAX_BYTES = 4 * 1024 * 1024 * 1024;
// What one game may read into the page at once (code review 2, #1383: a pick read whole reloaded the page). A game
// bigger than this is split into parts ("Game (part 2)"), each with the game's libraries and playlists; one file
// bigger than this on its own is left out and said (the shell does not copy it: FolderPick.swift maxFileBytes); a zip
// bigger than this is read in ranges, a folder of it at a time (zipPickAlbums).
export const IMPORT_PART_BYTES = 64 * 1024 * 1024;
export function importPartBytes() { return S.impPartBytes || IMPORT_PART_BYTES; }
export function folderPathOf(f) { return String((f && (f.nrPath || f.webkitRelativePath)) || (f && f.name) || ""); }
const folderShared = p => FOLDER_LIB.test(p) || /\.m3u8?$/i.test(p); // what every part of a split game carries
// one game's files → its parts, each under cap; a file that cannot fit (with the game's libraries) goes in big
export function folderParts(files, cap, big) {
  const sz = f => f.size || 0, name = f => folderPathOf(f).split("/").pop();
  const shared = files.filter(f => folderShared(folderPathOf(f))), rest = files.filter(f => !folderShared(folderPathOf(f)));
  const base = shared.reduce((t, f) => t + sz(f), 0);
  if (base > cap) { big.push(...shared.filter(f => FOLDER_LIB.test(folderPathOf(f))).map(name)); return []; }
  const parts = [];
  let cur = [], n = base;
  for (const f of rest) {
    if (sz(f) + base > cap) { big.push(name(f)); continue; }
    if (cur.length && n + sz(f) > cap) { parts.push(cur); cur = []; n = base; }
    cur.push(f); n += sz(f);
  }
  if (cur.length) parts.push(cur);
  return parts.map(p => p.concat(shared));
}
// pure: the picked files → {groups: [{key, files, zipFile?, suffix?}], midis, other, cut, big}
export function folderGroups(files, limits) {
  const lim = limits || {files: FOLDER_MAX_FILES, bytes: FOLDER_MAX_BYTES};
  const cap = lim.part || importPartBytes();
  const cmp = (a, b) => a.localeCompare(b, undefined, {numeric: true});
  const kept = [], midis = [], big = [];
  let other = 0;
  for (const f of files) {
    const p = folderPathOf(f), parts = p.split("/").filter(Boolean), name = parts[parts.length - 1] || f.name || "";
    if (parts.some(x => x.startsWith(".") || x === "__MACOSX")) continue; // the system's files (.DS_Store, ._x), not his
    const m = /\.([a-z0-9]+)$/i.exec(name), ext = m ? m[1].toLowerCase() : "";
    if (ext && !FOLDER_IMPORT_EXTS.includes(ext)) { other++; continue; }
    if (ext === "mid" || ext === "midi") { midis.push(f); continue; }
    kept.push({f, p, dir: parts.slice(0, -1).join("/"), ext});
  }
  kept.sort((a, b) => cmp(a.p, b.p));
  const keyOf = k => {
    if (PACK_EXTS.has(k.ext)) return k.p;
    const parts = k.dir.split("/");
    return parts.length > 1 && FOLDER_DISC.test(parts[parts.length - 1]) ? parts.slice(0, -1).join("/") : k.dir;
  };
  const libs = kept.filter(k => FOLDER_LIB.test(k.p)), order = [], by = new Map();
  for (const k of kept) {
    if (FOLDER_LIB.test(k.p)) continue;
    const key = keyOf(k);
    if (!by.has(key)) { by.set(key, []); order.push(key); }
    by.get(key).push(k);
  }
  const libsFor = dir => libs.filter(l => dir === l.dir || dir.startsWith(l.dir + "/"));
  const groups = [], seen = new Set();
  let n = 0, bytes = 0, cut = false;
  for (const key of order) {
    const own = by.get(key);
    const zip = PACK_EXTS.has(own[0].ext);
    const dirs = [...new Set(own.map(k => k.dir))];
    const mine = zip ? own : own.concat(libs.filter(l => dirs.includes(l.dir) || key === l.dir || key.startsWith(l.dir + "/"))); // its own folders' libraries, and those above
    const fresh = mine.filter(k => !seen.has(k.p));
    const b = fresh.reduce((t, k) => t + (k.f.size || 0), 0);
    if (n + fresh.length > lim.files || bytes + b > lim.bytes) { cut = true; break; } // at a game's edge, never half a game
    n += fresh.length; bytes += b;
    for (const k of fresh) seen.add(k.p);
    if (zip) { groups.push({key, files: [mine[0].f], zipFile: mine[0].f}); continue; }
    // Disc folders join their game, unless two of them hold a library or playlist of the same name: then the second
    // would be renamed and its songs would load the first disc's (code review 15) — each disc is its own game
    const named = new Map();
    for (const k of mine) if (folderShared(k.p) && k.dir !== key && dirs.includes(k.dir)) { const nm = k.p.split("/").pop().toLowerCase(); named.set(nm, (named.get(nm) || 0) + 1); }
    const split = dirs.length > 1 && [...named.values()].some(c => c > 1);
    const sets = split ? dirs.map(d => ({key: d, suffix: " — " + d.split("/").pop(), files: own.filter(k => k.dir === d).concat(libsFor(d)).map(k => k.f)}))
      : [{key, suffix: "", files: mine.map(k => k.f)}];
    for (const s of sets) {
      const parts = folderParts(s.files, cap, big);
      parts.forEach((p, i) => groups.push({key: s.key, files: p, ...(s.suffix || parts.length > 1 ? {suffix: s.suffix + (parts.length > 1 ? " (part " + (i + 1) + ")" : "")} : {})}));
    }
  }
  return {groups, midis, other, cut, big};
}
// a folder game's import key, from its files' paths and sizes (nothing read): impZipKnown says "already in" for a
// folder imported whole before, unchanged, its songs still here
export function folderKey(g) {
  let h = 2166136261, size = 0;
  const list = g.files.map(f => folderPathOf(f) + ":" + (f.size || 0)).sort();
  for (const line of list) for (let i = 0; i < line.length; i++) { h ^= line.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  for (const f of g.files) size += f.size || 0;
  return "folder:" + String(g.key.split("/").pop()).toLowerCase().replace(/\|/g, " ") + (g.suffix ? String(g.suffix).toLowerCase().replace(/\|/g, " ") : "") + "|" + size + "|" + h.toString(16);
}
// A file of the Retro shell's copy is held by address ({nrUrl}, nativeIncoming's folderRef) and by its place under the
// shell's incoming folder ({nrRel}: "<batch>/<slot>/<name>"). The address names the app's container, which an app
// update can change, so a resume rebuilds it from the shell's incoming folder as this page sees it (code review 6).
// A file claimed from the Import folder is served where it is ({nrWork}: "<item>/<name>" under Import/.working), rebuilt the
// same way from the base ready() says.
export async function pickedUrl(f) {
  if ((f.nrRel && !S.impIncomingBase || f.nrWork && !S.impWorkingBase) && S.impReadyP) await S.impReadyP;
  if (f.nrWork && S.impWorkingBase) return S.impWorkingBase.replace(/\/+$/, "") + "/" + f.nrWork;
  return f.nrRel && S.impIncomingBase ? S.impIncomingBase.replace(/\/+$/, "") + "/" + f.nrRel : f.nrUrl;
}
const isRef = f => !!(f && (f.nrUrl || f.nrRel || f.nrWork) && typeof f.arrayBuffer !== "function");
// A file of the shell's copy is read in 4 MB Range requests into one buffer of its size. Fetched whole, the shell's file
// handler reads all of it into the app's memory first and the page holds the response and its copy (iCloud step 0: a
// 300 MB file took the web view past 2 GB); in pieces the app stays flat and the page holds the file once.
export const PICKED_PIECE = 4 * 1024 * 1024;
// a picked file's bytes: a File/Blob, or the Retro shell's copy by its address
export async function pickedBytes(f) {
  if (!isRef(f)) return new Uint8Array(await f.arrayBuffer());
  const url = await pickedUrl(f), size = +f.size || 0;
  if (!size) { // size unknown (an older batch): whole, as before
    const r = await fetch(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  let out = null; // made once the first piece is a 206: a handler that sends the whole file is not held twice
  for (let a = 0; a < size; a += PICKED_PIECE) {
    const b = Math.min(size, a + PICKED_PIECE);
    const r = await fetch(url, {headers: {Range: "bytes=" + a + "-" + (b - 1)}});
    if (!r.ok) throw new Error("HTTP " + r.status);
    const u = new Uint8Array(await r.arrayBuffer());
    if (r.status !== 206) { // a handler that ignores Range sent it whole: that is the file, read once
      if (u.length !== size) throw new Error("the file is not the size it was handed over at");
      return u;
    }
    if (u.length !== b - a) throw new Error("the file is not the size it was handed over at");
    if (!out) out = new Uint8Array(size);
    out.set(u, a);
    // the Retro shell's Debug simulator flag -nrStallRead: the read never ends here, so CloudSyncUITests can kill the
    // web view's process in the middle of a read (the crash-safe resume, iCloud code review 5). Never set in a real app.
    if (typeof window !== "undefined" && window.__NR_STALL_READ) await new Promise(() => {});
  }
  return out;
}
// bytes a to b of a picked file, without reading the rest (the shell's copy: a Range request, which Capacitor's file
// handler answers with 206; one that sends the whole file is cut here)
export async function pickedRange(f, a, b) {
  if (b <= a) return new Uint8Array(0);
  if (isRef(f)) {
    const r = await fetch(await pickedUrl(f), {headers: {Range: "bytes=" + a + "-" + (b - 1)}});
    if (!r.ok) throw new Error("HTTP " + r.status);
    const u = new Uint8Array(await r.arrayBuffer());
    return r.status === 206 ? u : u.slice(a, b);
  }
  return new Uint8Array(await f.slice(a, b).arrayBuffer());
}
// a picked file as impZipKey reads it (its two ends): the shell's copy by ranges, never whole (code review 14)
export function pickedBlob(f) {
  if (!isRef(f)) return f;
  return {name: f.name, size: f.size || 0, slice: (a, b) => ({arrayBuffer: async () => { const u = await pickedRange(f, a, b); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }})};
}
// one folder game, read now and on its own: its chip albums (bytes and all). The game's files share one folder (its
// key) so a Disc 1/Disc 2 game and a library from above make one album; a name that repeats inside it gets " 2".
// multi: the pick holds other games beside it under the same top folder (the label names its folder, as a zip's does);
// suffix: " (part 2)" for a part of a game too big to read at once, " — Disc 2" for a disc read on its own
export async function folderGameAlbums(files, key, multi, suffix) {
  const parts = String(key).split("/"), top = parts[0], dir = parts.slice(1).join("/");
  const loaded = [], used = new Set();
  for (const f of files) {
    let name = f.name || folderPathOf(f).split("/").pop();
    for (let i = 2; used.has(name.toLowerCase()); i++) name = (f.name || "").replace(/(\.[a-z0-9]+)?$/i, " " + i + "$1");
    used.add(name.toLowerCase());
    loaded.push({name, bytes: await pickedBytes(f), zip: top, dir});
  }
  const all = await nsfeExpand(loaded);
  const chips = all.filter(x => /\.m3u8?$/i.test(x.name) || chipKindOf(x.bytes, x.name));
  const albums = chips.some(x => chipKindOf(x.bytes, x.name)) ? importAlbums(await importTagged(chips)) : [];
  if (multi && dir) for (const a of albums) if (a.label === top) a.label = top + " — " + dir.split("/").pop();
  if (suffix) for (const a of albums) a.label += suffix;
  return albums;
}
const listOf = (xs, n) => xs.slice(0, n).join(", ") + (xs.length > n ? " and " + (xs.length - n) + " more" : "");
// the lines a folder pick ends with: what was left alone, cut or stopped (info: the shell's batch fields)
export function folderNotes(fg, info) {
  const i = info || {}, out = [];
  const other = (fg.other || 0) + (i.other || 0);
  if (i.space) out.push("Not enough free space for this folder: it needs about " + Math.ceil(i.space / 1048576) + " MB free. Free some space or pick a smaller folder.");
  if (i.offline) out.push("Stopped: the files were not arriving (no connection?). Pick the folder again for the rest (games already in are skipped).");
  else if (i.stopped) out.push("Stopped: the games copied before Stop were imported. Pick the folder again for the rest (games already in are skipped).");
  if (fg.cut || i.cut) out.push("This folder is very large: importing the first " + FOLDER_MAX_FILES.toLocaleString("en-US") + " files. Pick a smaller folder for the rest.");
  const failed = i.failed || [];
  if (failed.length) out.push("couldn't copy " + listOf(failed, 3));
  const big = (fg.big || []).concat(i.tooBig || []);
  if (big.length) out.push("left out, too big to read at once (over " + Math.round(importPartBytes() / 1048576) + " MB): " + listOf([...new Set(big)], 3));
  if (other) out.push(other + " other file" + (other === 1 ? "" : "s") + " left alone");
  if (fg.midis && fg.midis.length && fg.groups.length) out.push("MIDI files: pick them separately");
  return out;
}
const zipChunkOf = a => a.chunk != null ? {zipChunk: a.chunk, chunkPart: a.chunkPart} : {};
// a game of an Import-folder batch the feed could not read: its item's reason (capture.js impInboxResults)
// Written into the batch's kept answers (inbox.pre, which the kept record holds): a page that reloads after the
// listing still answers the item with its reason, not an empty Couldn't import (plan review R8). Once per line, so a
// listing that runs again does not say it twice.
function inboxUnread(g, line) {
  const q = S.impQueue, f = g.zipFile || (g.files && g.files[0]);
  if (!(q && q.inbox && f && f.nrItem)) return;
  const pre = q.inbox.pre = q.inbox.pre || {};
  const p = pre[f.nrItem] = pre[f.nrItem] || {songs: 0, already: 0, reason: ""};
  if (!p.reason.split("\n").includes(line)) p.reason += (p.reason ? "\n" : "") + line;
}
// an "already in" game is listed without its files (nothing to keep or read), so it names the Import-folder items it came
// in: with none, impInboxResults could not answer it and the shell filed the item under Couldn't import. A picked game
// (no items) gets nothing.
function inboxItemsOf(g) {
  const its = impInboxItemsOf({zipFile: g.zipFile, folderFiles: g.files});
  return its.length ? {inboxItems: its} : {};
}
// the queue's feed for a folder pick: every game listed (read once, let go), "already in" ones not read at all
export async function folderFeed(fg, add, at) {
  await impNotesRefresh(); // impZipKnown: a game whose songs lost their notes imports again
  const tops = new Map();
  for (const g of fg.groups) if (!g.zipFile) { const t = g.key.split("/")[0]; tops.set(t, (tops.get(t) || 0) + 1); }
  let found = 0;
  const skipped = [];
  for (let i = 0; i < fg.groups.length; i++) {
    at(i, fg.groups.length);
    const g = fg.groups[i];
    if (g.zipFile) {
      let zipKey = null; try { zipKey = await impZipKey(g.zipFile.name, pickedBlob(g.zipFile)); } catch (err) { zipKey = null; }
      const known = zipKey && impZipKnown(zipKey);
      if (known) { for (const d of known) if (!add({kind: null, label: impDirTitle(d), count: 0, titles: null, files: [], m3us: [], already: true, zipKey, ...inboxItemsOf(g)})) return found; found++; continue; }
      let r;
      try { r = await zipPickAlbums(g.zipFile, g.zipFile.name); }
      catch (err) {
        if (err.message === "cancelled") return found; // Stop import while it unpacked
        if (!add(packFailed(g.zipFile, g.zipFile.name, err, {zipKey}))) return found; // a card of its own, ✗ and why
        found++;
        continue;
      }
      if (!r.albums.length) { // no chip music: its card says so, and answers its Import-folder item (impInboxResults)
        if (!add(packEmpty(g.zipFile, g.zipFile.name, packHolds(r.names || [], !(r.names || []).length && r.skipped.length), {zipKey}))) return found;
        found++;
      }
      for (let k = 0; k < r.albums.length; k++) {
        const a = r.albums[k];
        if (!add({kind: a.kind, label: a.label, count: a.count, titles: a.titles, note: a.note || "", files: [], m3us: [], zipFile: g.zipFile, zipName: g.zipFile.name, part: k, zipKey, ...zipChunkOf(a)})) return found;
        found++;
      }
      r = null;
      await yieldTask();
      continue;
    }
    const zipKey = folderKey(g), known = impZipKnown(zipKey);
    if (known) { for (const d of known) if (!add({kind: null, label: impDirTitle(d), count: 0, titles: null, files: [], m3us: [], already: true, zipKey, ...inboxItemsOf(g)})) return found; found++; continue; }
    const multi = (tops.get(g.key.split("/")[0]) || 0) > 1;
    let albums;
    try { albums = await folderGameAlbums(g.files, g.key, multi, g.suffix); } catch (err) { skipped.push(g.key.split("/").pop() + " (" + err.message + ")"); inboxUnread(g, g.key.split("/").pop() + ": couldn't read it (" + err.message + ")"); continue; }
    for (let k = 0; k < albums.length; k++) {
      const a = albums[k];
      if (!add({kind: a.kind, label: a.label, count: a.count, titles: a.titles, note: a.note || "", files: [], m3us: [], folderFiles: g.files, folder: {key: g.key, multi, ...(g.suffix ? {suffix: g.suffix} : {})}, part: k, zipKey})) return found;
      found++;
    }
    albums = null;
    await yieldTask();
  }
  if (skipped.length) setInfo("couldn't read " + listOf(skipped, 3));
  return found;
}
// a folder pick (the browser's folder input, a folder dropped or handed over, or the Retro shell's copy of one).
// keepIn: {batch} — the shell batch it came in (a resume that lists the games again: folderRelist)
export async function openFolderPick(files, info, copy, keepIn) {
  if (!songLS.ready()) await kvOpen();
  let fg = copy ? null : folderGroups(files);
  let notes = fg ? folderNotes(fg, info) : [];
  if (fg && !fg.groups.length) return folderEnd(fg, notes);
  await impQueueRun([], openChipAlbum, null, async (add, at, keep) => {
    const q = S.impQueue;
    if (copy) { // the Retro shell is still copying the folder: the screen shows that (impPlayerPaint), Stop reaches it
      q.copy = copy;
      const got = await copy.arrived;
      if (q.copy === copy) q.copy = null;
      files = got.files; info = got.info;
      // an Import-folder batch the shell copied a folder of: its batch too, so a pick with no game in it still answers
      // the shell (Retro inbox review must-fix 1: else the shell stays busy until a relaunch)
      if (got.inbox) { q.inbox = got.inbox; got.inbox.ran = true; if (!q.batch) q.batch = got.inbox.batch; }
      fg = folderGroups(files);
      notes = folderNotes(fg, info);
    }
    q.folderNote = notes.join(" · ");
    // kept before any game is read (code review 1): a page that reloads while the games are listed carries on by
    // listing them again (impResumeBoot → folderRelist), and the shell's copy is let go once that is over
    if (fg.groups.length && keep) await keep({batch: (copy && copy.batch) || (keepIn && keepIn.batch) || null, relist: {files: files.map(f => ({f, p: folderPathOf(f)})), info: info || null}});
    const found = fg.groups.length ? await folderFeed(fg, add, at) : 0;
    if (!found && !(fg.midis.length && !fg.groups.length)) setInfo(notes.length ? notes.join(" · ") : "nothing to import in that folder — no music files in it");
    else if (notes.length) setInfo(notes.join(" · "));
  });
  if (fg && !fg.groups.length) await folderEnd(fg, notes);
}
// a kept folder pick the page reloaded in while its games were being listed: listed again, from the same files
export async function folderRelist(rec) {
  const r = (rec && rec.relist) || {};
  const files = (r.files || []).map(x => { const f = x && x.f; if (f && x.p && !f.nrPath) try { f.nrPath = x.p; } catch (err) { /* a frozen object keeps its own path */ } return f; }).filter(Boolean);
  if (!files.length) return false;
  // an Import-folder batch keeps its items: the relisted queue still answers them (review must-fix 2: else they all
  // went to Couldn't import though the songs came in)
  S.impInboxIn = rec.inbox || null;
  try { await openFolderPick(files, r.info || null, null, {batch: rec.batch || null}); } finally { S.impInboxIn = null; }
  return true;
}
async function folderEnd(fg, notes) { // no game in the pick: its MIDI files the old way, else the line that says why
  if (fg.midis.length) {
    const loaded = [];
    for (const f of fg.midis) loaded.push({name: f.name, bytes: await pickedBytes(f)});
    await openPickedFiles(loaded);
    if (notes.length) setInfo(notes.join(" · "));
    return;
  }
  setInfo(notes.length && !(notes.length === 1 && / left alone$/.test(notes[0])) ? notes.join(" · ") : "nothing to import in that folder — no music files in it");
}
// one zip of a pick, read on its own: its chip albums (bytes and all) and the entries it skipped. A zip under
// importPartBytes() is read whole, as openPickedFiles reads a pick; a bigger one in ranges (zipStreamAlbums), and
// chunk (its album's zipChunk) reads only that piece of it
export async function zipPickAlbums(file, name, chunk) {
  if (archiveName(name || file.name)) return archivePickAlbums(file, name || file.name, chunk);
  if ((file.size || 0) >= importPartBytes()) return zipStreamAlbums(file, name || file.name, chunk);
  const bytes = await pickedBytes(file);
  // a small zip can hold a lot: over a game's share it is read a piece at a time as a big zip is, and one that states
  // gigabytes out of nearly nothing is not unpacked at all
  let entries = []; try { entries = isZip(bytes) ? zipEntries(bytes) : []; } catch (err) { /* no directory: expandZips says so */ }
  if (zipTrap(entries, bytes.length)) throw archiveError("unpacked", name || file.name);
  if (zipUnpacked(entries) > importPartBytes()) return zipStreamAlbums(file, name || file.name, chunk);
  const z = await expandZips([{name: name || file.name, bytes}]);
  const files = await nsfeExpand(z.files);
  const chips = files.filter(x => /\.m3u8?$/i.test(x.name) || chipKindOf(x.bytes, x.name));
  return {albums: chips.some(x => chipKindOf(x.bytes, x.name)) ? importAlbums(await importTagged(chips)) : [], skipped: z.skipped, names: files.map(f => f.name)};
}
// a big zip, a piece at a time: its directory is read from its end, its entries cut into pieces under the cap the
// way a folder's games are (one folder of it, split into parts when it is bigger, its libraries and playlists in
// each), and only the entries of one piece are read and inflated at once. Each album says its piece (chunk) and its
// place in it (chunkPart), so its turn reads that piece alone.
export async function zipStreamAlbums(file, name, only) {
  const cap = importPartBytes(), size = file.size || 0;
  const eo = zipEocdOf(await pickedRange(file, Math.max(0, size - ZIP_TAIL), size));
  const entries = zipCdEntries(await pickedRange(file, eo.cdOff, eo.cdOff + eo.cdSize), 0, eo.count);
  if (zipTrap(entries, size)) throw archiveError("unpacked", name);
  const skipped = [], kept = [];
  for (const en of entries) {
    if (zipJunk(en)) { if (!en.dir && en.usize) skipped.push(en.name); continue; }
    if (en.method !== 0 && en.method !== 8) { skipped.push(en.name); continue; }
    if (en.usize > cap) { skipped.push(en.name + " (too big to read at once)"); continue; }
    kept.push({en, p: en.name, dir: en.name.split("/").slice(0, -1).join("/")});
  }
  const pieces = packPieces(kept, cap, skipped);
  const albums = [];
  for (let c = 0; c < pieces.length; c++) {
    if (only != null && c !== only) continue;
    const loaded = [];
    for (const k of pieces[c].items) {
      try {
        const head = await pickedRange(file, k.en.offset, k.en.offset + 30), at = k.en.offset + zipLocalHeaderLength(head);
        const raw = await pickedRange(file, at, at + k.en.csize);
        loaded.push({name: k.p.split("/").pop(), bytes: k.en.method === 0 ? raw : await inflateRaw(raw, null, k.en.usize), dir: k.dir, zip: name});
      } catch (err) { skipped.push(k.p); }
    }
    const all = await nsfeExpand(loaded);
    const chips = all.filter(x => /\.m3u8?$/i.test(x.name) || chipKindOf(x.bytes, x.name));
    const as = chips.some(x => chipKindOf(x.bytes, x.name)) ? importAlbums(await importTagged(chips)) : [];
    as.forEach((a, k) => { a.chunk = c; a.chunkPart = k; a.label += pieces[c].suffix; albums.push(a); });
    await yieldTask();
  }
  return {albums, skipped, names: kept.map(k => k.p)};
}
// pure: a big zip's or archive's entries ({en: {usize}, p, dir}) cut into pieces under cap, as a folder's games are:
// one folder at a time, split into parts when it is bigger, its libraries (from that folder or above) and its own
// playlists in every part. → [{items, suffix}]; what cannot fit goes in skipped
export function packPieces(kept, cap, skipped) {
  const lib = k => FOLDER_LIB.test(k.p), shared = k => folderShared(k.p);
  const dirs = [...new Set(kept.filter(k => !shared(k)).map(k => k.dir))].sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
  const pieces = [];
  for (const d of dirs) {
    const common = kept.filter(k => (lib(k) && (k.dir === "" || d === k.dir || d.startsWith(k.dir + "/"))) || (!lib(k) && shared(k) && k.dir === d));
    const base = common.reduce((t, k) => t + k.en.usize, 0);
    if (base > cap) { skipped.push(d + "/ (too big to read at once)"); continue; }
    const mine = [];
    let cur = [], n = base;
    for (const k of kept) {
      if (shared(k) || k.dir !== d) continue;
      if (cur.length && n + k.en.usize > cap) { mine.push(cur); cur = []; n = base; }
      cur.push(k); n += k.en.usize;
    }
    if (cur.length) mine.push(cur);
    mine.forEach((m, i) => pieces.push({items: m.concat(common), suffix: mine.length > 1 ? " (part " + (i + 1) + ")" : ""}));
  }
  return pieces;
}
// One .7z/.rar/.rsn of a pick, read on its own (src/import/archive.js; off the page's thread): its chip albums and the
// entries it skipped, in the shape zipPickAlbums gives for a zip of the same files. Its listing comes first (nothing
// unpacked) and the limits are checked from it. What it unpacks to under importPartBytes() is read whole and goes the
// small zip's own way; a bigger one in packPieces' pieces, as a big zip is (chunk: only that piece). While it unpacks,
// the import screen shows how far (q.unpack). Throws archiveError (✗ and why) or "cancelled" (Stop import).
export async function archivePickAlbums(file, name, only) {
  const cap = importPartBytes();
  const a = await archiveOpen(file, name, (x, y) => pickedRange(file, x, y), packAborter());
  const q = S.impQueue, shown = p => { if (q && S.impQueue === q) { q.unpack = p; impQueuePaint(); } };
  try {
    const skipped = [], kept = [];
    for (const en of a.entries) {
      if (archiveJunk(en)) { if (en.file && en.size) skipped.push(en.path); continue; }
      kept.push({en: {usize: en.size}, p: en.path, dir: en.path.split("/").slice(0, -1).join("/")});
    }
    const total = kept.reduce((t, k) => t + k.en.usize, 0);
    if (total > archiveLimits().unpacked) throw archiveError("unpacked", name);
    const whole = total <= cap;
    const pieces = whole ? [{items: kept, suffix: ""}] : packPieces(kept.filter(k => k.en.usize <= cap || !skipped.push(k.p + " (too big to read at once)")), cap, skipped);
    // One walk of the archive for every piece wanted (each extract walks it from the start, so a piece at a time was
    // quadratic): the files arrive in the archive's order and a piece is built as soon as all of its files are in.
    const todo = pieces.map((p, c) => c).filter(c => whole || only == null || c === only);
    const wantBy = new Map(), box = new Map(), built = new Map();
    for (const c of todo) {
      box.set(c, {files: [], left: new Set(pieces[c].items.map(k => k.p)).size});
      for (const k of pieces[c].items) { if (!wantBy.has(k.p)) wantBy.set(k.p, []); wantBy.get(k.p).push(c); }
    }
    const build = async (c, got) => {
      const loaded = got.map(f => ({name: f.path.split("/").pop(), bytes: f.bytes, dir: f.path.split("/").slice(0, -1).join("/"), zip: name}));
      const all = await nsfeExpand(loaded);
      const chips = all.filter(x => /\.m3u8?$/i.test(x.name) || chipKindOf(x.bytes, x.name));
      const as = chips.some(x => chipKindOf(x.bytes, x.name)) ? importAlbums(await importTagged(chips)) : [];
      if (!whole) as.forEach((al, k) => { al.chunk = c; al.chunkPart = k; al.label += pieces[c].suffix; });
      built.set(c, as);
      await yieldTask();
    };
    let chain = Promise.resolve(), failed = null;
    const queueBuild = c => { const got = box.get(c).files; box.delete(c); chain = chain.then(() => failed ? null : build(c, got)).catch(err => { failed = failed || err; }); };
    shown(0);
    for (const c of todo) if (!box.get(c).left) queueBuild(c);
    if (wantBy.size) await a.extract([...wantBy.keys()], shown, f => {
      for (const c of wantBy.get(f.path) || []) { const bx = box.get(c); if (!bx) continue; bx.files.push(f); if (--bx.left === 0) queueBuild(c); }
    });
    await chain;
    if (failed) throw failed;
    const albums = [];
    for (const c of todo) albums.push(...(built.get(c) || []));
    return {albums, skipped, names: kept.map(k => k.p)};
  } finally {
    a.close();
    if (q && q.unpack != null) { q.unpack = null; if (S.impQueue === q) impQueuePaint(); }
  }
}
// the whole-read path's packs (a mixed pick, the DAW, an archive of only MIDI): each zip or archive becomes its files,
// tagged with its name, as zip.js expandZips does; an archive that cannot be read is said, the rest go on
export async function expandPacks(loaded) {
  const zips = [], out = [], skipped = [], notes = [], failed = []; // failed: what the Player shows as cards (openPickedFiles)
  const q = S.impQueue, stopOf = () => !!(q && q.stop); // the whole-read path: only a Stop of the queue it runs in
  for (const f of loaded) {
    if (!(archiveName(f.name) || isArchive(f.bytes))) { zips.push(f); continue; }
    try { const r = await unarchive(f.bytes, f.name, null, importPartBytes(), stopOf); for (const x of r.files) out.push({...x, zip: f.name}); skipped.push(...r.skipped); }
    catch (err) { failed.push(packFailed(null, f.name, err)); notes.push(err.code === "part" && loaded.length === 1 ? archiveError("whole", f.name, importPartBytes()).message : err.archive ? err.message : f.name + ": couldn't read it (" + err.message + ")"); }
  }
  const z = await expandZips(zips);
  return {files: z.files.concat(out), skipped: z.skipped.concat(skipped), notes, failed, shut: z.shut};
}
// what counts as music in a pick: a chip file, a playlist, a SoundFont, audio, or a MIDI header anywhere in it
export function isMusicFile(f) {
  return !!(chipKindOf(f.bytes, f.name) || /\.(nsfe|m3u8?)$/i.test(f.name) || String.fromCharCode(...f.bytes.subarray(0, 4)) === "NSFE" ||
    sf2Magic(f.bytes) || audioMagic(f.bytes) || streamedAudioMagic(f.bytes) || f.bytes.some((b, i) => b === 0x4d && f.bytes[i + 1] === 0x54 && f.bytes[i + 2] === 0x68 && f.bytes[i + 3] === 0x64));
}
export async function openPickedFiles(loaded) { // [{name, bytes}] from the picker, a drop, or a file handed to the iPad app
  if (!songLS.ready()) await kvOpen(); // the hand-over path comes here directly (see openPickedFileList)
  let cards = []; // the Player: the pick's packs that bring in nothing, each a card with ✗ and why
  const zipKeys = {}; // a zip's name → its import key (#1415: a zip imported before, unchanged, is skipped)
  if (PLAYER) for (const f of loaded) if (isPack(f)) try { zipKeys[f.name] = await impZipKey(f.name, f.bytes); } catch (err) { /* no key: it imports */ }
  if (loaded.some(isPack)) { // a zip or archive (how rips ship: chip files + .m3u) becomes its files first (src/import/zip.js, archive.js); no pack, no await (the sf2/MIDI paths stay synchronous up to their own awaits)
    const anyArchive = loaded.some(f => archiveName(f.name) || isArchive(f.bytes));
    const picked = loaded, z = await expandPacks(loaded);
    loaded = z.files;
    if (PLAYER) {
      cards = z.failed.concat(picked.filter(f => isPack(f) && !z.failed.some(c => c.label === f.name) && !loaded.some(x => x.zip === f.name && isMusicFile(x)))
        .map(f => packEmpty(null, f.name, packHolds(loaded.filter(x => x.zip === f.name).map(x => x.name), z.shut.includes(f.name)))));
      if (cards.length && !loaded.some(isMusicFile)) { await impQueueRun(cards, openChipAlbum); return; } // nothing else in the pick: the import screen says why, by name
    }
    const lines = z.notes.slice();
    if (z.skipped.length) lines.push((anyArchive ? "skipped " : "zip: skipped ") + z.skipped.length + " entr" + (z.skipped.length === 1 ? "y" : "ies") + " (" + z.skipped.slice(0, 3).join(", ") + (z.skipped.length > 3 ? ", …" : "") + ")");
    if (lines.length) setInfo(lines.join(" · "));
    if (!loaded.length && z.notes.length) return; // the only archive could not be read: its note says why
    // an archive with no music in it says so, not "not a MIDI file" from the MIDI route below
    if (!loaded.some(isMusicFile)) { setInfo("nothing to import in that archive — no music files in it"); return; }
  }
  if (loaded.some(f => /\.nsfe$/i.test(f.name) || String.fromCharCode(...f.bytes.subarray(0, 4)) === "NSFE")) try { loaded = await nsfeExpand(loaded); } catch (err) { setInfo("⚠ " + err.message); return; }
  {
    const isM3u = x => /\.m3u8?$/i.test(x.name);
    const m3us = loaded.filter(isM3u);
    const rest = loaded.filter(x => !isM3u(x));
    // Game Boy rips (Zophar) ship ONE .m3u per track — "02 Main Theme.m3u" —
    // so every picked playlist merges, in file-name order (Josh, from the
    // Final Fantasy Legend zip, 2026-09-27)
    const names = m3us.length
      ? [].concat(...m3us.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true})).map(x => parseM3u(decodeM3u(x.bytes))))
      : null;
    const nsfs = rest.filter(x => chipKindOf(x.bytes, x.name));
    const sf2s = rest.filter(x => sf2Magic(x.bytes));
    const audios = rest.filter(x => audioMagic(x.bytes));
    // PS2 rips that are only streamed audio, not sequence data (Zophar's Ico
    // is GENH-tagged, XIII is Ubisoft's own SShd/SSbd — docs/plans/ps2.md
    // "Findings, milestone 1"): refused by name at import, not a MIDI parse
    // error. Format identification only (no game table — CLAUDE.md).
    const streamed = nsfs.length ? [] : rest.filter(x => streamedAudioMagic(x.bytes));
    if (audios.length && audios.length === rest.length && !m3us.length) { // recordings → a new song (Import hub's "New song from a recording", no song open) or a track on the open one (the ＋∿ chip's own #audioinput never reaches here)
      const freshSong = !S.song;
      if (freshSong) createComposition(120, 4, 4);
      S.audioReplaceTi = null;
      await importAudioFiles(audios.map(x => ({name: x.name, bytes: x.bytes, type: ""})));
      if (freshSong) setInfo("new song — Edit → Pencil to write notes against the recording. It lives on this device until Save.");
    } else if (nsfs.length) { // chip music: every album the pick holds (importAlbums), one after another
      if (PLAYER && S.impPlayIn) cards = cards.concat(rest.filter(f => !f.zip && !isMusicFile(f)).map(f => handedCard(f.name, HAND_BAD))); // handed over beside music: said, not dropped
      const albums = importAlbums(await importTagged(loaded.filter(x => isM3u(x) || chipKindOf(x.bytes, x.name))));
      await impNotesRefresh(); // impZipKnown: a zip whose songs lost their notes imports again
      for (const a of albums) { // a zip imported before, unchanged, with its songs still here: "already in, skipped"
        const k = a.zip && zipKeys[a.zip];
        if (k) { a.zipKey = k; if (impZipKnown(k)) a.already = true; }
      }
      if (rest.length > nsfs.length && !(PLAYER && rest.every(f => nsfs.includes(f) || !isMusicFile(f)))) setInfo("importing the chip-music files; pick other formats separately");
      if (albums.length > 1 || PLAYER) await impQueueRun(albums.concat(cards), openChipAlbum);
      else { S.impQueue = null; await openChipAlbum(albums[0]); }
    } else if (sf2s.length) { // a SoundFont: parse, keep a device copy (nothing is sent: #4070) — its presets become track voices, no song open needed
      if (sf2s.length < rest.length) setInfo("importing the SoundFont" + (sf2s.length === 1 ? "" : "s") + "; pick other formats separately");
      for (const f of sf2s) await importSf2File(f);
    } else if (m3us.length && !rest.length) { // playlist alone: name the open session's tracks/drafts — or, with no session, the open song's album
      if (!S.nsfSess) await applyM3uToAlbum(names);
      else setInfo("✓ " + applyM3uNames(names) + " tracks named from the playlist" +
                   " — captured drafts renamed in place.");
    } else if (streamed.length && streamed.length === rest.length) {
      setInfo("this is streamed audio, not note data — Night Roll reads sequence data (notes), not pre-rendered streams");
    } else {
      S.pendingMidis = loaded.map(x => ({name: x.name, parsed: parseMidi(x.bytes.buffer, {trust: true, foreign: true})})); // sniffed: MThd found anywhere; foreign: carries its own source (declared-vs-learner-spec.md C2)
      document.getElementById("miditle").textContent =
        "IMPORT " + loaded.length + " MIDI FILE" + (loaded.length === 1 ? "" : "S");
      document.getElementById("midlocal").style.display = loaded.length === 1 ? "" : "none";
      const guess = loaded[0].name.replace(/\.(midi?|smf|kar|rmi)$/i, "").replace(/[-_ ]*\d+$/, "");
      document.getElementById("midalbum").value = loaded.length === 1 ? "" : guess;
      document.getElementById("midisheet").classList.add("on");
    }
  }
}
// The iPad app is registered for .mid and chip files: one tapped in Files,
// or handed over from another app's share sheet, arrives as a file: URL
// (iOS copies it into Documents/Inbox — documents are not opened in place).
// Read it through the Filesystem plugin, open it like a picked file, drop
// the Inbox copy. A lone MIDI skips the import sheet and becomes a local
// draft straight away: one tap from Files to the roll (hands hurt). A zip
// goes to openPickedFiles like one picked in ＋ Import files… (it used to be
// parsed as a MIDI and fail — Retro 1.0, a zip from the share sheet).
export async function nativeOpenUrl(url) {
  const fs = nativeFs();
  if (!fs || !url || !/^file:/i.test(url)) return false;
  const name = decodeURIComponent(url.split("/").pop() || "file");
  let bytes;
  try {
    const r = await fs.readFile({path: url});
    bytes = typeof r.data === "string" ? Uint8Array.from(atob(r.data), c => c.charCodeAt(0)) : new Uint8Array(await r.data.arrayBuffer());
  } catch (err) { setInfo("couldn't read " + name + ": " + err.message); return false; }
  stop();
  closeFileMenus();
  try {
    if (!isPack({name, bytes}) && !chipKindOf(bytes, name) && !/\.nsfe$/i.test(name) && !audioMagic(bytes) && !streamedAudioMagic(bytes) && !/\.m3u8?$/i.test(name)) localMidiOpen(parseMidi(bytes.buffer, {trust: true, foreign: true}), name);
    else await nativeOpenBatch({name, bytes});
  } catch (err) { setInfo("could not import " + name + ": " + err.message); return false; }
  if (/\/Inbox\//.test(url)) fs.deleteFile({path: url}).catch(() => {});
  return true;
}
// Hand-overs that arrive together (several zips shared at once: iOS opens each
// URL in turn) are one pick, so each zip is its own album in ONE import queue —
// a pick per URL would take the queue over from the album before it.
function nativeOpenBatch(file) {
  let b = S.nativeOpenBatch;
  if (!b) {
    b = S.nativeOpenBatch = {files: [], timer: 0, go: null};
    b.done = new Promise((res, rej) => { b.go = () => { S.nativeOpenBatch = null; openPickedFiles(b.files).then(res, rej); }; });
  }
  b.files.push(file);
  clearTimeout(b.timer);
  b.timer = setTimeout(b.go, 400);
  return b.done;
}
export function nativeOpenHook() { // boot, after the first song: the cold-start hand-over, then every later one
  try {
    const c = typeof window !== "undefined" && window.Capacitor;
    const app = c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.App;
    if (!app) return;
    const imp = nativeImport();
    if (imp) { // the Retro Player shell's own path (1.1): files come as nr-incoming batches, file: URLs on appUrlOpen are the same files again
      // Capacitor's triggerEvent copies the batch's fields onto the event itself (e.batch, e.files), not e.detail
      window.addEventListener("nr-incoming", e => { nativeIncoming(e && {batch: e.batch, files: e.files, cloud: e.cloud, folder: e.folder, other: e.other, cut: e.cut, stopped: e.stopped, failed: e.failed, space: e.space, tooBig: e.tooBig, offline: e.offline, inbox: e.inbox, items: e.items, handed: e.handed}); });
      window.addEventListener("nr-incoming-progress", e => { nativeProgress(e); });
      // the Import folder (shell RetroInbox): the waiting line, and the line of what the last items did
      window.addEventListener("nr-inbox-waiting", e => { inboxWaitingSet(e && e.n, e && e.line); });
      window.addEventListener("nr-inbox-note", e => { inboxNoteSet(e && e.line); });
      window.retroInboxMayStart = inboxMayStart;
      window.retroInboxKept = inboxKept;
      inboxNoteSet(null);
      // ready: the shell sends what it holds (again, after a page reload: code review 3) and says where its copies are
      S.impReadyP = imp.ready().then(r => {
        if (r && r.incoming) S.impIncomingBase = String(r.incoming);
        if (r && r.working) S.impWorkingBase = String(r.working);
      }).catch(() => {});
    }
    const open = url => { if (imp && /^file:/i.test(url || "")) return; nativeOpenUrl(url); };
    app.addListener("appUrlOpen", e => { open(e && e.url); });
    if (app.getLaunchUrl) app.getLaunchUrl().then(r => { if (r && r.url) open(r.url); }).catch(() => {});
  } catch (err) { /* the web: no shell */ }
}
// ＋ Folder…: the shell's folder picker (what the folder holds comes back as an nr-incoming batch), else a browser's
// folder input (webkitdirectory; each File knows its webkitRelativePath). Neither: the button is not shown.
export function folderPickable() {
  if (nativeImport()) return true;
  const i = typeof document !== "undefined" && document.getElementById("folderinput");
  return !!(i && "webkitdirectory" in i);
}
export function pickFolder() {
  const imp = nativeImport();
  if (imp) { imp.pickFolder().catch(err => setInfo("couldn't open the folder picker: " + err.message)); return; }
  const i = document.getElementById("folderinput");
  if (i) i.click();
}
// The Retro Player shell's Import plugin (app-player ImportPlugin): every file handed to the app — "Open in", the
// share sheet, AirDrop, a folder picked with ＋ Folder… — arrives as one batch {batch, files: [{name, path, url, size}]}
// (nr-incoming). Zips of chip music stay in the shell's copy, held by address (folderRef) and read in ranges at their
// turn; anything else is fetched from it as a Blob (nativeOpenUrl's base64 string through the bridge made a 300 MB zip
// a 400 MB string plus copies). Either way it goes the picker's own way, openPickedFileList: "already in, skipped", one
// zip at a time, resume. The shell's copy goes (Import.done) when the import is over, failed or not, a resumed one too
// (impBatchDone); for zips it is the import's one copy (#1134: the kept record holds their address, not their bytes).
// A shell without the plugin still hands over through appUrlOpen → nativeOpenUrl.
export function nativeImport() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return (c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Import) || null;
}
function incomingFile(blob, e) {
  const name = String(e.name || "file");
  const f = typeof File === "function" ? new File([blob], name) : Object.assign(blob, {name});
  const path = String(e.path || "");
  if (path.includes("/")) f.nrPath = path;
  return f;
}
// the shell is listing or copying a folder (ImportPlugin nr-incoming-progress): the first event of a batch opens the
// import screen, which shows it ("Copying game 3 of 40") with Stop until the batch itself comes (nativeIncoming)
export function nativeProgress(p) {
  if (!p || !p.batch) return;
  let c = S.impCopy;
  if (!c || c.batch !== p.batch) {
    c = S.impCopy = {batch: p.batch, phase: "", found: 0, game: 0, games: 0, copied: 0, of: 0, name: "", stop: false, over: false};
    c.arrived = new Promise(res => { c.arrive = res; });
    if (!p.inbox) stop(); // a folder from the Import folder: the music plays on
    closeFileMenus();
    c.finished = openFolderPick([], null, c).catch(err => setInfo("could not import: " + err.message)).finally(() => { c.over = true; });
  }
  for (const k of ["phase", "found", "game", "games", "copied", "of", "name"]) if (p[k] != null) c[k] = p[k];
  impQueuePaint();
}
// a lone file that is none of the music kinds is a MIDI: it opens as a local draft, as nativeOpenUrl does
function handedOverMidi(bytes, name) {
  return !isPack({name, bytes}) && !chipKindOf(bytes, name) && !/\.nsfe$/i.test(name) && !audioMagic(bytes) && !streamedAudioMagic(bytes) && !/\.m3u8?$/i.test(name);
}
// A folder (batch.folder): the files stay in the shell's copy, held by address ({name, nrPath, size, nrUrl}) and read
// a game at a time (folderFeed); the copy goes once the import is over. While the shell copies, its
// nr-incoming-progress events open the import screen (nativeProgress) and this batch is handed to it.
export function folderRef(e) {
  const url = String(e.url || ""), m = /\/incoming\/(b[0-9]+-[0-9A-Fa-f-]+\/.+)$/.exec(url), w = /\/Import\/\.working\/(.+)$/.exec(url);
  return {name: String(e.name || "file"), nrPath: String(e.path || e.name || ""), size: +e.size || 0, nrUrl: url, ...(m ? {nrRel: m[1]} : {}), ...(w ? {nrWork: w[1]} : {}), ...(e.item ? {nrItem: String(e.item)} : {})};
}
// a zip of the shell's copy that may hold chip music, from its directory alone (two Range reads): false when it holds only
// MIDI, SoundFonts, recordings or notes (the picker's way reads those), or when its directory cannot be read (the picker's
// way says why)
const NOT_CHIP = /\.(midi?|smf|kar|rmi|sf2|wav|mp3|m4a|aac|flac|ogg|opus|aiff?|caf|txt|md|nfo|pdf|jpe?g|png|gif)$/i;
export async function shellZipIsChip(ref) {
  try {
    const size = ref.size || 0;
    if (!size) return false;
    const eo = zipEocdOf(await pickedRange(ref, Math.max(0, size - ZIP_TAIL), size));
    const entries = zipCdEntries(await pickedRange(ref, eo.cdOff, eo.cdOff + eo.cdSize), 0, eo.count);
    return entries.some(en => !zipJunk(en) && !NOT_CHIP.test(en.name));
  } catch (err) { return false; }
}
// ---- The Import folder (Retro Player; nr plans/2026-12-04-import-folder.md step 7). The shell (RetroInbox) claims what he
// put in Files › On My iPad › Retro Player › Import (or dropped on the app's name from a Mac) and sends it as one batch:
// inbox: true, every file with its item, items: every claim. It imports as a folder pick does (a loose file is a game of
// its own), with the music left playing, a MIDI kept as a draft and never opened over the song he is in; once the queue
// is over the shell gets one answer per item (Import.inboxDone, sent by capture.js impBatchDone before done) and moves
// each to Imported, Couldn't import (with the queue's reason) or back into Import.
// The shell asks first (window.retroInboxMayStart): nothing plays, no import runs or waits to resume. If not, it says
// how many wait (nr-inbox-waiting) and the Library shows "N new files in your Import folder — Import".
export function inboxMayStart() {
  const c = S.impCopy;
  return !S.playing && !impRunning() && !S.impResumeCheck && !S.impHeld && !S.impCloudIn && !(c && !c.over);
}
// After the app was killed, the shell recovers the claims of its journal; the ones this page's kept import holds are
// adopted (its resume reads them where they are and answers them), never put back into Import from under it (Retro inbox
// review must-fix 3). {batch, items: [claim id]} or null.
export async function inboxKept() {
  try {
    if (!songLS.ready()) await kvOpen();
    const rec = await impSrcGet();
    const x = rec && rec.inbox;
    if (!x || !Array.isArray(x.items)) return null;
    const batch = rec.batch || x.batch;
    return batch ? {batch: String(batch), items: x.items.map(i => String(i.item))} : null;
  } catch (err) { return null; }
}
export function inboxWaitingSet(n, line) {
  n = Math.max(0, +n || 0);
  S.inboxWaiting = n ? {n, line: String(line || "")} : null;
  inboxRepaint();
}
const INBOX_NOTE = "nr-inbox-note";
// the line of what the last items did (the shell's InboxRun.line), shown in the Library until OK; null: read it back
export function inboxNoteSet(line) {
  try {
    if (line === null) { S.inboxNote = localStorage.getItem(INBOX_NOTE) || null; inboxRepaint(); return; }
    S.inboxNote = line ? String(line) : null;
    if (S.inboxNote) localStorage.setItem(INBOX_NOTE, S.inboxNote); else localStorage.removeItem(INBOX_NOTE);
  } catch (err) { /* private mode: shown until the app closes */ }
  inboxRepaint();
}
function inboxRepaint() { try { if (typeof window !== "undefined" && window.dispatchEvent && typeof CustomEvent === "function") window.dispatchEvent(new CustomEvent("nr-inbox-changed")); } catch (err) { /* no window */ } }
// look now: the Library line's Import (force: starts while music plays, after stopping it) and Settings › Check now
export function inboxScan(force) {
  const imp = nativeImport();
  if (!imp || !imp.inboxScan) return false;
  if (force) stop();
  imp.inboxScan({force: !!force}).catch(() => { /* an older shell */ });
  return true;
}
const INBOX_MIDI = /\.(midi?)$/i;
async function inboxMidi(ref) { // a MIDI of the Import folder: kept as a local draft, not opened
  try {
    const key = localMidiKey(ref.name);
    if (draftKeys().includes(key)) return {already: 1};
    const bytes = await pickedBytes(ref);
    localMidiKeep(parseMidi(bytes.buffer, {trust: true, foreign: true}), ref.name);
    return {songs: 1};
  } catch (err) { return {reason: ref.name + ": couldn't read it (" + err.message + ")"}; }
}
// Loose files of the Import folder (each its own item) → the game folder each is read under (Retro review item 7). The
// folder pick's rules, as if the loose files were one folder: a set's mini files (.minipsf, .minipsf2, .miniusf) and its
// library (.psflib, .psf2lib, .usflib) are one game; a playlist (.m3u) and the files it names are one game. Any other
// loose file is a game of its own. The name: the playlist's, else the library's, else the file's; one used twice gets " 2".
// names: the loose files' names in batch order; lists: {lower-case playlist name: its text}; used: names already taken
const LOOSE_FAMILY = {minipsf: "psf", psflib: "psf", minipsf2: "psf2", psf2lib: "psf2", miniusf: "usf", usflib: "usf"};
export function inboxLooseTops(names, lists, used) {
  const n = names.length, up = names.map((_, i) => i);
  const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[Math.max(a, b)] = Math.min(a, b); };
  const ext = s => { const m = /\.([a-z0-9]+)$/i.exec(s); return m ? m[1].toLowerCase() : ""; };
  const stem = s => s.replace(/\.[^.]+$/, "") || s;
  const family = new Map(), byName = new Map();
  names.forEach((s, i) => {
    const f = LOOSE_FAMILY[ext(s)];
    if (f) { if (family.has(f)) join(family.get(f), i); else family.set(f, i); }
    if (!byName.has(s.toLowerCase())) byName.set(s.toLowerCase(), i);
  });
  names.forEach((s, i) => {
    if (!/^m3u8?$/.test(ext(s))) return;
    for (const line of String((lists || {})[s.toLowerCase()] || "").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const k = byName.get(t.split("::")[0].split(/[\\/]/).pop().trim().toLowerCase());
      if (k != null) join(i, k);
    }
  });
  const pick = new Map(); // a game → the file it is named by
  const rank = s => /^m3u8?$/.test(ext(s)) ? 0 : /lib$/.test(ext(s)) ? 1 : 2;
  for (let i = 0; i < n; i++) { const r = root(i), p = pick.get(r); if (p == null || rank(names[i]) < rank(names[p])) pick.set(r, i); }
  const taken = new Set(used || []), top = new Map(), out = [];
  for (let i = 0; i < n; i++) {
    const r = root(i);
    if (!top.has(r)) {
      const base = stem(names[pick.get(r)]);
      let t = base;
      for (let k = 2; taken.has(t.toLowerCase()); k++) t = base + " " + k;
      taken.add(t.toLowerCase());
      top.set(r, t);
    }
    out.push(top.get(r));
  }
  return out;
}
const INBOX_LIST_MAX = 1024 * 1024; // a playlist is a few lines: one bigger than this is not read to group by
export async function nativeInboxIncoming(batch, list) {
  const id = batch.batch, c0 = S.impCopy, copying = !!(c0 && c0.batch === id && !c0.over);
  const inbox = {batch: id, items: (Array.isArray(batch.items) ? batch.items : []).map(x => ({item: String(x.item), name: String(x.name || "")})), pre: {}};
  // a kept import goes first (it was there before these): the items wait for it, they are claimed already
  if (!copying) while ((impRunning() || S.impResumeCheck) && !S.impHeld) await new Promise(r => setTimeout(r, 500));
  const refs = list.map(folderRef);
  for (const r of refs) if (!inbox.items.some(x => x.item === r.nrItem) && r.nrItem) inbox.items.push({item: r.nrItem, name: r.name});
  // a held game waits for his Retry or OK, which may never come: the items go back to Import now (review should-fix 6)
  if (!copying && S.impHeld) { inbox.said = true; impBatchDone(id, impInboxResults(inbox, [], [], true)); return false; }
  // a loose file goes in a game folder of its own, shared only with the loose files it belongs with (inboxLooseTops)
  const used = new Set(refs.filter(r => r.nrPath.includes("/")).map(r => r.nrPath.split("/")[0].toLowerCase()));
  const loose = refs.filter(r => !r.nrPath.includes("/") && !packName(r.name) && !INBOX_MIDI.test(r.name));
  const lists = {};
  for (const r of loose) {
    if (!/\.m3u8?$/i.test(r.name) || (r.size || 0) > INBOX_LIST_MAX) continue;
    try { lists[r.name.toLowerCase()] = new TextDecoder().decode(await pickedBytes(r)); } catch (err) { /* read again with its game, which says why */ }
  }
  inboxLooseTops(loose.map(r => r.name), lists, used).forEach((top, i) => { loose[i].nrPath = top + "/" + loose[i].name; });
  const pre = (item, o) => { const p = inbox.pre[item] = inbox.pre[item] || {songs: 0, already: 0, reason: ""}; p.songs += o.songs || 0; p.already += o.already || 0; if (o.reason) p.reason += (p.reason ? "\n" : "") + o.reason; };
  for (const r of refs) if (INBOX_MIDI.test(r.name)) pre(r.nrItem || "", await inboxMidi(r));
  const rest = refs.filter(r => !INBOX_MIDI.test(r.name));
  const info = {other: batch.other || 0, cut: !!batch.cut, stopped: !!batch.stopped, failed: batch.failed || [], space: batch.space || 0, tooBig: batch.tooBig || [], offline: !!batch.offline};
  try {
    const c = S.impCopy;
    if (c && c.batch === id && !c.over) { c.arrive({files: rest, info, inbox}); await c.finished; }
    else if (rest.length) {
      closeFileMenus();
      S.impInboxIn = inbox; // the queue keeps it (impQueueRun), so a resume still answers the shell
      try { await openFolderPick(rest, info, null, {batch: id}); } finally { S.impInboxIn = null; }
    }
    return true;
  } catch (err) { setInfo("could not import: " + err.message); return false; }
  finally {
    if (S.impCopy && S.impCopy.batch === id) S.impCopy = null;
    // no queue answered it (all MIDI, no game in it, a queue cut off by another): answered here
    if (!inbox.said) { inbox.said = true; impBatchDone(id, impInboxResults(inbox, [], [], inbox.ran)); }
  }
}
// Files tapped in Files or Safari, or sent from a share sheet (batch.handed): the first song plays as soon as it is in
// (player.js playerImportArrived). One hand-over at a time, and never on top of an import that is running: that one's
// games would be lost. The music goes on until the new song takes its place, so a file that cannot be read stops nothing.
export function nativeIncoming(batch) {
  if (!batch || !batch.handed || !PLAYER) return nativeTake(batch);
  const before = S.impHand;
  const mine = (async () => {
    if (before) await before;
    for (let said = false; (impRunning() || S.impResumeCheck) && !S.impHeld; said = true) {
      const f = (batch.files || [])[0];
      if (!said && f && impRunning()) setInfo(f.name + " plays when " + impQueueName(S.impQueue) + " is in");
      await new Promise(r => setTimeout(r, 300));
    }
    S.impPlayIn = true;
    try { return await nativeTake(batch); } finally { S.impPlayIn = false; }
  })();
  const over = S.impHand = mine.catch(() => {});
  over.then(() => { if (S.impHand === over) S.impHand = null; });
  return mine;
}
// what was handed over and cannot play: the import screen with ✗, its name and why in plain words
function handedCard(name, why) { return packFailed(null, name, {archive: true, why}); }
const HAND_BAD = "Damaged, or not the kind of file its name says, so it can't be played. Try getting the file again.", HAND_KIND = "Not a kind of game music this app plays.";
const handedPlays = f => isPack(f) || (/\.nsfe$/i.test(f.name) ? String.fromCharCode(...f.bytes.subarray(0, 4)) === "NSFE" : isMusicFile(f)); // an .nsfe goes by its first bytes here: isMusicFile takes the name's word
// (never "share both": iOS opens an app from Files' share sheet with the first of the files only, seen 2026-12-25)
export function handedWhy(files) { // files: {name, bytes}. [] = there is something to play, or a MIDI, recording or SoundFont
  const list = files.filter(f => /\.m3u8?$/i.test(f.name)), rest = files.filter(f => !list.includes(f)), libs = rest.filter(f => FOLDER_LIB.test(f.name) && chipKindOf(f.bytes, f.name));
  if (rest.some(f => !libs.includes(f) && handedPlays(f))) return [];
  return files.map(f => handedCard(f.name, list.includes(f) ? "This is only the list of song names. Tap Done, then ＋ Import in the Library, and pick it together with the music file."
    : libs.includes(f) ? "This only holds the sounds its songs share. Tap Done, then ＋ Import in the Library, and pick it together with the songs."
    : FOLDER_IMPORT_EXTS.includes((/\.([a-z0-9]+)$/i.exec(f.name) || [])[1]?.toLowerCase()) ? HAND_BAD : HAND_KIND));
}
const HAND_MIDI = "nr-hand-midi"; // {draft key: hash of the MIDI file it came from}: the same file again makes no double, another of that name gets " 2"
function handMidiKey(name, bytes) { // → {key, name, had}
  let was = {}; try { was = JSON.parse(localStorage.getItem(HAND_MIDI) || "{}") || {}; } catch (err) { /* damaged: nothing known */ }
  const hash = impZipHash(bytes, new Uint8Array(0)), stem = name.replace(/\.[^.]*$/, ""), have = draftKeys();
  for (let i = 1; ; i++) {
    const n = i > 1 ? stem + " " + i + ".mid" : name, key = localMidiKey(n), had = have.includes(key);
    if (had && was[key] && was[key] !== hash) continue;
    if (!had) try { localStorage.setItem(HAND_MIDI, JSON.stringify({...was, [key]: hash})); } catch (err) { /* private mode */ }
    return {key, name: n, had};
  }
}
async function nativeTake(batch) {
  const handed = !!(batch && batch.handed) && PLAYER;
  const imp = nativeImport(), list = batch && Array.isArray(batch.files) ? batch.files : [];
  const files = [], bad = [], tooBig = [];
  // the shell sends a batch again after a page reload until the page says done (code review 3): one the kept import
  // already holds is carried on by impResumeBoot, never imported twice — and its copy stays until that is over
  if (batch && batch.batch && await impBatchHeld(batch.batch)) return true;
  if (batch && batch.inbox) return nativeInboxIncoming(batch, list);
  if (batch && batch.cloud) return nativeCloudIncoming(batch, list);
  if (batch && batch.folder) {
    const info = {other: batch.other || 0, cut: !!batch.cut, stopped: !!batch.stopped, failed: batch.failed || [], space: batch.space || 0, tooBig: batch.tooBig || [], offline: !!batch.offline};
    const refs = list.map(folderRef);
    try {
      const c = S.impCopy;
      if (c && c.batch === batch.batch && !c.over) { c.arrive({files: refs, info}); await c.finished; }
      else { if (!handed) stop(); closeFileMenus(); await openFolderPick(refs, info, null, {batch: batch.batch}); }
      return true;
    } catch (err) { setInfo("could not import: " + err.message); return false; }
    finally {
      if (S.impCopy && S.impCopy.batch === batch.batch) S.impCopy = null;
      if (imp && batch.batch) try { await imp.done({batch: batch.batch}); } catch (err) { /* the 7-day sweep takes it */ }
    }
  }
  // files shared or opened in the app are read before the import keeps anything: a page that dies there is sent the same
  // batch again after Capacitor's reload, and would die again, until he force-quits (Fable review of the crash-safe
  // resume, must-fix 3). A second arrival of a batch nothing holds is let go and said, never read again by itself.
  if (batch && batch.batch && impArrived(batch.batch) > 1) {
    impArrivedClear(batch.batch);
    setInfo("⚠ couldn't import what was shared — the app closed while reading it. Share it again to try once more.");
    if (imp) try { await imp.done({batch: batch.batch}); } catch (err) { /* the 7-day sweep takes it */ }
    return false;
  }
  try {
    // zips of chip music (#1134): held by address, as a folder's files are (folderRef). The queue reads each from the shell's
    // copy at its turn and its kept record holds the address, so an import keeps ONE copy of the zips (the shell's, until
    // done), not that copy plus the same bytes again in IndexedDB. A zip of only MIDI, SoundFonts or recordings goes the
    // picker's way below, as before.
    // A .7z/.rar/.rsn goes the same way (src/import/archive.js): one shared alone is listed first, and one that cannot be
    // read gets its ✗ card on the import screen.
    const refs = list.length && list.every(e => packName(e.name)) ? list.map(e => folderRef({...e, path: e.name})) : null;
    let chip = false;
    if (refs && refs.length === 1 && archiveName(refs[0].name)) {
      try { chip = await listedChip(refs[0], refs[0].name); if (chip === null) return false; }
      catch (err) { if (!err.archive) { setInfo(refs[0].name + ": couldn't read it (" + err.message + ")"); return false; } chip = true; } // the import screen shows its card, ✗ and why
      if (/^Opening /.test(S.infoFull || "")) setInfo("");
    } else if (refs) chip = refs.length > 1 || await shellZipIsChip(refs[0]);
    if (chip) {
      if (!handed) stop();
      closeFileMenus();
      S.impBatchIn = batch && batch.batch || null;
      try { await openPickedFileList(refs); } finally { S.impBatchIn = null; }
      return true;
    }
    for (const e of list) {
      // an archive too big to read whole is refused from its size, before it is fetched into memory (plan R6)
      if (archiveName(e.name || "") && (+e.size || 0) > importPartBytes()) { tooBig.push(archiveError(list.length > 1 ? "part" : "whole", e.name, importPartBytes()).message); continue; }
      try {
        const r = await fetch(e.url);
        if (!r.ok) throw new Error("HTTP " + r.status);
        files.push(incomingFile(await r.blob(), e));
      } catch (err) { bad.push(String(e.name || "a file")); }
    }
    const badLine = [bad.length ? "couldn't read " + bad.slice(0, 3).join(", ") + (bad.length > 3 ? " and " + (bad.length - 3) + " more" : "") : "", ...tooBig].filter(Boolean).join(" · ");
    const cards = !handed ? [] : [...bad, ...(batch.failed || []).map(f => String((f && f.name) || f))].map(n => handedCard(n, "Couldn't be copied from where it is. Try again when it has downloaded."))
      .concat((batch.tooBig || []).map(n => handedCard(String(n), "Too big to be a song (over " + archiveSize(importPartBytes()) + ").")), batch.space ? [handedCard("Not enough room", "This needs " + archiveSize(batch.space) + " free on this " + playerDeviceWord() + ".")] : []);
    if (!files.length && cards.length) { closeFileMenus(); await impQueueRun(cards, openChipAlbum); return false; }
    if (!files.length) { setInfo(badLine || "nothing came in — no files in what was shared"); return false; }
    if (!handed) stop();
    closeFileMenus();
    if (handed) {
      const held = [];
      for (const f of files) held.push({name: f.name, bytes: new Uint8Array(await f.arrayBuffer())});
      const why = handedWhy(held);
      if (why.length) { await impQueueRun(why.concat(cards), openChipAlbum); return false; }
    }
    if (files.length === 1 && !files[0].nrPath && !packName(files[0].name)) {
      const bytes = new Uint8Array(await files[0].arrayBuffer());
      if (handed && handedOverMidi(bytes, files[0].name)) { // a MIDI plays too; one that is in already is not written over
        const m = handMidiKey(files[0].name, bytes);
        if (!m.had) localMidiKeep(parseMidi(bytes.buffer, {trust: true, foreign: true}), m.name);
        playerHandMidi(m.key, m.had);
        return true;
      }
      if (handedOverMidi(bytes, files[0].name)) { localMidiOpen(parseMidi(bytes.buffer, {trust: true, foreign: true}), files[0].name); return true; }
    }
    S.impBatchIn = batch && batch.batch || null; // the queue keeps it with the pick (impQueueRun), so a resume lets the copy go
    try { await openPickedFileList(files); } finally { S.impBatchIn = null; }
    if (badLine) setInfo(badLine);
    return true;
  } catch (err) { setInfo("could not import: " + err.message); return false; }
  finally {
    if (batch && batch.batch) impArrivedClear(batch.batch);
    if (imp && batch && batch.batch) try { await imp.done({batch: batch.batch}); } catch (err) { /* the 7-day sweep takes it */ }
  }
}
// how many times a shared batch reached this page (localStorage nr-imp-arrived {batch: n}, device-local bookkeeping):
// counted on arrival, cleared when its import ends
export const IMP_ARRIVED_KEY = "nr-imp-arrived";
function impArrivedLoad() { try { const t = JSON.parse(localStorage.getItem(IMP_ARRIVED_KEY) || "{}"); return t && typeof t === "object" ? t : {}; } catch (err) { return {}; } }
function impArrivedSave(t) { try { if (Object.keys(t).length) localStorage.setItem(IMP_ARRIVED_KEY, JSON.stringify(t)); else localStorage.removeItem(IMP_ARRIVED_KEY); } catch (err) { /* private mode: this launch only */ } }
function impArrived(id) { const t = impArrivedLoad(); t[id] = (t[id] || 0) + 1; const keys = Object.keys(t); for (const k of keys.slice(0, Math.max(0, keys.length - 10))) delete t[k]; impArrivedSave(t); return t[id]; }
function impArrivedClear(id) { const t = impArrivedLoad(); if (t[id] != null) { delete t[id]; impArrivedSave(t); } }
// A game coming down from iCloud (the Retro shell's Cloud plugin: a batch with cloud: <set id>, its files copied whole
// and checked against game.json). It waits for an import of his to end, then goes in quietly (capture.js impQueueRun,
// S.impCloudIn): the music is not stopped, no menu is closed, no screen opens. impQueueRun answers the shell
// (Cloud.imported); a batch that never reaches it (no music in it, a file that would not read) is answered here as failed.
// Its files stay in the shell's copy, held by address as a folder's are (folderRef): nothing is read up front, its turn
// reads them in 4 MB ranges (pickedBytes), and the kept record a resume reads holds the addresses, never the bytes (the
// slice 3 review: a 300 MB game read whole as Blobs, then copied into the kept record, took the web view past 2 GB).
function nativeCloudIncoming(batch, list) { // one at a time, in the order they came
  const run = (S.cloud.inChain || Promise.resolve()).then(() => nativeCloudOne(batch, list));
  S.cloud.inChain = run.catch(() => false);
  return run;
}
async function nativeCloudOne(batch, list) {
  const imp = nativeImport(), id = String(batch.cloud);
  S.cloud.said.delete(id); // a game tried again this launch (a tap after it failed) is answered again
  try {
    const refs = list.map(e => folderRef({...e, path: e.name})); // loose files, never a folder pick
    if (!refs.length) throw new Error("no files");
    await cloudGameImport(refs, {id, batch: batch.batch || null});
    return true;
  } catch (err) { return false; }
  finally {
    if (!S.cloud.said.has(id)) cloudImported(id, false, "", batch.batch || null);
    if (imp && batch.batch) try { await imp.done({batch: batch.batch}); } catch (err) { /* the 7-day sweep takes it */ }
  }
}
// One game from iCloud through the queue as one folder game named by its title (the cloud row's, else its first file's
// name): folderGameAlbums reads its files at its turn and groups them as one source, so a game that was one album where
// it was imported (a zip, a folder) is one album here — loose files would split one-song files by their game tags and
// only the first album would come in (code review 1). The shell is told the page holds it from now (cloudHolding), also
// while it waits behind an import of his. The claim (S.impCloudIn) is taken by impQueueRun.
export async function cloudGameImport(refs, cloud) {
  const id = String(cloud.id);
  let over = false;
  cloudHolding(id, () => !over, cloud.batch || null);
  try {
    if (!songLS.ready()) await kvOpen();
    while (S.impCloudIn) await new Promise(r => setTimeout(r, 300));
    S.impCloudIn = {id, batch: cloud.batch || null};
    try {
      const row = (S.cloud.rows || []).find(r => r && r.id === id);
      const base = String(refs[0].name || "").replace(/\.[^.]*$/, "");
      const title = (String((row && row.title) || "").trim() || base || "iCloud game").replace(/[\/\\]+/g, " ").trim();
      await impQueueRun([{kind: null, label: title, count: 0, titles: null, note: "", files: [], m3us: [], folderFiles: refs, folder: {key: title}, part: 0}], openChipAlbum);
    } finally { if (S.impCloudIn && S.impCloudIn.id === id) S.impCloudIn = null; }
  } finally { over = true; }
}
// opts (all optional; none = a picked file, unchanged): the mic take (input/mic.js) IS this import —
//   at: the exact anchor tick (already one an anchor can hold) instead of the cursor's bar
//   ontoTi: an audio track to add the piece to (one anno undo step) instead of a new track
//   key: the song the recording belongs to (the take's own; a song opened since gets nothing)
//   noAlign: no lead-in trim (a take's timing is exact); noGate: no size question (already 16-bit mono)
//   trackName: the new track's name instead of the file's stem
export async function importAudioFiles(items, opts = {}) { // items: {name, bytes: Uint8Array, type}
  if (opts.key && opts.key !== S.songKey) { setInfo("the song changed before the take was stored — nothing was added (stop recording before opening another song)"); return; }
  if (!S.song) return;
  if (!(isComposition() || isLocalDraft())) {
    setInfo("this song is locked — File → Save As… makes an editable copy, then add the recording there");
    return;
  }
  const cursorBar = Number.isFinite(opts.at) ? Math.max(0, opts.at) : Math.floor(S.playCursor / barTicks()) * barTicks();
  // the song this import started on: every await below (the size confirm, the
  // mono decode, the IDB put) is a window in which he — or a finishing job —
  // can open another song; a recording lands on the song it was meant for or
  // nowhere (stems review 2026-10-30), never on whatever is open afterwards
  const key0 = opts.key || S.songKey;
  const switched = () => { if (S.songKey === key0 && S.song) return false; setInfo("the song changed while the recording was being stored — nothing was added; add it again on the song you mean"); return true; };
  let lastTi = -1;
  for (const it of items) {
    let bytes = it.bytes;
    if (!audioMagic(bytes)) { setInfo(it.name + " isn't an audio file this browser knows"); continue; }
    if (bytes.length > AUDIO_SIZE_GATE && !opts.noGate) {
      const mb = (bytes.length / 1e6).toFixed(0);
      const mono = await appConfirm("BIG RECORDING — " + mb + " MB",
        "A 3-minute stereo WAV is ~30 MB; the same take as 16-bit mono WAV is half that, and lossless for a guitar or a voice. It stays this size on every device and in every Save.",
        "Store as 16-bit mono WAV", "Import as-is (" + mb + " MB)");
      if (mono) {
        setInfo("converting " + it.name + " to mono…");
        try { bytes = monoWavBytes((await decodeAudioBytes(bytes.buffer)).buffer); }
        catch (err) { setInfo("couldn't decode " + it.name + " — importing as-is"); }
        it.name = it.name.replace(/\.[^.]+$/, "") + ".wav";
      }
      if (switched()) return;
    }
    // unique slug and track name within the song
    let file = slugFile(it.name), k = 2;
    // a name an undone clip had is still taken: its decoded buffer stays in audioBufCache under it (and says where it
    // was saved), so reusing it would play — and skip saving — the OLD recording (mic record review F2)
    const taken = f => { let t = audioBufCache.has(key0 + "|" + f); forEachClip(c => { if (c.file === f) t = true; }); return t; };
    while (taken(file)) { file = slugFile(it.name).replace(/(\.[^.]+)?$/, "-" + k++ + "$1"); }
    const stem = opts.trackName || file.replace(/\.[^.]+$/, "");
    let name = stem, j = 2;
    while (S.song.tracks.some(t => (t.name || "").toLowerCase() === name.toLowerCase())) name = stem + "-" + j++;
    const stored = await idbAudioPut(key0 + "|" + file, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), it.type || "");
    if (switched()) return; // the stored copy is keyed to key0 and harmless there; S.song is not touched
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const onto = Number.isInteger(opts.ontoTi) ? S.song.tracks[opts.ontoTi] : null;
    if (onto && onto.kind === "audio") { // before the replace target: a stale one must never swallow a take
      const had = onto.clips.length;
      writeClips(opts.ontoTi, [...onto.clips, {file, at: cursorBar, offset: 0, len: null}], "the take on " + (onto.name || "the track")); // one anno undo step
      saveDraft();
      lastTi = opts.ontoTi;
      S.selTrack = opts.ontoTi;
      setInfo("added a take to " + (onto.name || "the track") + " at " + fmtBarBeat(cursorBar) +
              (had ? " — it plays along with the " + (had === 1 ? "piece" : had + " pieces") + " already there" : "") +
              (stored ? "" : " — ⚠ this browser wouldn't store the bytes; the take lives for this session only") + " · one undo removes it");
      continue;
    }
    // a take (opts.at) never replaces: a stale "Replace file…" target must not swallow it
    if (!Number.isFinite(opts.at) && S.audioReplaceTi !== null && S.song.tracks[S.audioReplaceTi] && S.song.tracks[S.audioReplaceTi].kind === "audio") {
      const ti = S.audioReplaceTi; S.audioReplaceTi = null;
      // every piece of the old file swaps to the new one, placement kept
      const old = (S.song.tracks[ti].clips[0] || {}).file;
      writeClips(ti, S.song.tracks[ti].clips.map(c => c.file === old ? {...c, file, offset: 0, len: null} : c));
      lastTi = ti;
      setInfo("replaced the recording on " + (S.song.tracks[ti].name || "the track") + " — one undo brings the old one back");
      continue;
    }
    const before = annoSnapshot();
    if (!opts.noAlign) S.autoAlignFiles.add(file);
    const ti = addTrackUndoable({name, notes: []});
    pushUndo({kind: "group", entries: [{kind: "trackRemove", ti}, {kind: "anno", json: before}], what: (Number.isFinite(opts.at) ? "the take on " : "the recording ") + name + " (a new track)"});
    const n = {b1: 1, q1: 1, b2: null, q2: null, text: audioDirText({track: name, file, offset: 0, local: false}), added: true};
    setAnchorBQ(n, cursorBar);
    S.rollnotes.push(resolveNote(deriveNoteTypes([n])[0]));
    finalizeNotes();
    saveLocalNotes();
    saveDraft();
    lastTi = ti;
    S.selTrack = ti; S.selClip = ti; S.trackExpand = true;
    if (Number.isFinite(opts.at)) setInfo("added a take on a new track, " + name + ", at " + fmtBarBeat(cursorBar) + // the take: mic.js shows the Tracks view
            (stored ? "" : " — ⚠ this browser wouldn't store the bytes; the take lives for this session only") + " · tap its chip again to move or trim it");
    else setInfo("added " + name + " ∿ at bar " + (cursorBar / barTicks() + 1) +
            (stored ? "" : " — ⚠ this browser wouldn't store the bytes; the take lives for this session only") +
            (S.viewMode === "tracks" ? "" : " — the Tracks view shows the waveform") +
            " · tap its chip again to nudge it");
  }
  if (lastTi < 0) return;
  renderTrackbar(); buildScoreModel(); updateTrackGains(); computeSongEnd(); draw();
  requestAnimationFrame(renderTrackbar);
}
// The Normal auto-seed that used to write the file's own meter/key straight
// into a real annotation at import (P2, 2026-09-29) is GONE
// (docs/declared-vs-learner-spec.md C5, superseding that ruling): the file's
// own labels now live apart, in source (see parseMidi/checkKeyVsFile/
// checkMeterVsFile), never written as his answer just because Normal mode is
// on. An import writes one annotation in either mode, and only for a file that
// opens with a pickup: `pickup: N`, where the music's bar 1 begins (#4206; the
// app does the same). Its count is not declared: he finds the meter.
function keepMidiPickup(key, parsed) {
  const P = midiPickupBeats(parsed);
  if (!P || catalogHas(key) || songLS.getItem("ff1roll-notes-" + key) !== null) return; // what is annotated already is his, and stays as it is
  songLS.setItem("ff1roll-notes-" + key, JSON.stringify([{b1: 1, q1: 1, b2: null, q2: null, text: pickupDirText(P)}]));
}
export function localMidiOpen(parsed, name) {
  // a local MIDI becomes a device-local draft (Josh's report 2026-08-15:
  // switching songs used to lose it with no way back) — reopen from
  // Open → drafts; ✕ there to let it go; never synced to the repo
  const key = localMidiKeep(parsed, name);
  openDraft(key);
  setInfo(name + " imported — edits stay on this device; reopen from Open");
}
export const localMidiKey = name => "local/" + slugify(String(name).replace(/\.(midi?|smf|kar|rmi)$/i, "")) + ".mid";
// the draft a local MIDI becomes, written and not opened (the Import folder keeps the song on that plays: inboxMidi)
export function localMidiKeep(parsed, name) {
  const key = localMidiKey(name);
  draftWrite(key, {
    savedStamp: 0, dirty: true, whole: 1, title: name, ppq: parsed.ppq, timesig: parsed.timesig || [4, 4], // whole: a fresh import is the whole file (bug 2)
    ...(parsed.source ? {source: parsed.source} : {}), // the file's OWN meter/key history, kept apart from what he later declares (docs/declared-vs-learner-spec.md)
    tempos: parsed.tempos,
    tracks: parsed.tracks.map(tr => ({name: tr.name,
      ...(tr.midiPan !== undefined ? {midiPan: tr.midiPan} : {}), // CC10 in the dropped file — survives to the republished copy
      ...(tr.kit ? {kit: true} : {}),
      ...(tr.kitFrom ? {kitFrom: tr.kitFrom} : {}), // the capture's kitmap: GM key -> the game's captured key
      ...(tr.inst != null ? {inst: tr.inst} : {}), // the capture's instrument mark (inst:<n>): what PS1 / PS2 automatic groups read
      ...ctlCopy(tr), // its bends, volumes, sustain, reverb sends, programs too
      ...(tr.offset ? {offset: tr.offset} : {}),
      ...(tr.srcIndex !== undefined ? {srcIndex: tr.srcIndex} : {}), // docs/declared-vs-learner-spec.md phase 2: how the raw metas in source.metas reattach after edits
      notes: tr.notes.map(nt => {
      const o = {t: nt.t, d: nt.d, p: nt.p, v: nt.v};
      if (nt.ch !== undefined) o.ch = nt.ch; // drums live on ch 9 — must survive the round-trip
      if (nt.duty !== undefined) o.duty = nt.duty; // chip timbre survives too
      if (nt.ve !== undefined) o.ve = nt.ve; // decay target survives
      if (nt.env) o.env = nt.env.map(q => ({...q})); // volume shape survives
      if (nt.duties) o.duties = nt.duties.map(q => ({...q})); // duty changes inside the note survive
      if (nt.lg) o.lg = 1; // glide link (CC84): plays on from the note before it
      return o;
    })}))});
  keepMidiPickup(key, parsed);
  return key;
}
export function fsubItem(label, onTap, dim, icon) { // icon: an ICON table name — label is always a hardcoded string, never user text, so innerHTML is safe here
  const b = document.createElement("button");
  b.className = "fitem";
  if (dim) b.style.color = "var(--dim)";
  if (icon) b.innerHTML = iconSvg(icon) + "  " + label;
  else b.textContent = label;
  b.addEventListener("click", onTap);
  filesub.appendChild(b);
}
export function fsubHeader(text) {
  const h = document.createElement("div");
  h.className = "meta";
  h.style.cssText = "padding:8px 10px 2px;letter-spacing:.1em;white-space:normal";
  h.textContent = text;
  filesub.appendChild(h);
}
export function fsubAlbums() { // File → Open, top: the one list's top-level folders (chrome.js songListTree)
  filesub.innerHTML = "";
  const root = songListTree();
  for (const seg of subfolderKeys(root)) fsubItem(segTitle(root.sub[seg].path) + "  (" + nodeCount(root.sub[seg]) + ")  ›", () => fsubFolder(root.sub[seg].path));
  { // build stamp: which deploy THIS tab is actually running (stale-cache tell)
    // ONE stamp: this runs on every open and every "‹ back", and each run
    // appended another line (Josh, 2026-09-27: "there's two of them … earlier three")
    const old = document.getElementById("fsubbuild"); if (old) old.remove();
    const d = document.createElement("div");
    d.id = "fsubbuild";
    d.className = "meta";
    d.style.cssText = "padding:6px 10px;opacity:.6;white-space:normal";
    const installed = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches;
    d.textContent = "build " + (document.lastModified || "unknown") + (installed ? " · installed" : "") + (typeof navigator !== "undefined" && navigator.onLine === false ? " · offline" : "");
    document.getElementById("filesheet").appendChild(d);
  }
}
// The Retro Player's box art in File → Open (player/covers.js; docs/plans/2026-12-15-covers-in-night-roll.md): a game's
// folder opens on its covers (swipe for another region's box, tap for full screen), a system folder's games carry a small
// one. games.shown = the games this menu shows, looked up once each (coversSeen).
export function fsubCoverStrip(folder) {
  const games = coverGames(playerGames()), me = coverGameOfFolder(folder, games);
  games.shown = me ? [me] : [];
  if (me) { const strip = coverStripEl(me); strip.classList.add("nrsongcovers"); filesub.appendChild(strip); coverAltsOpen(me); }
  return games;
}
export function fsubRowCover(folder, games) {
  const g = coverGameOfFolder(folder, games), b = filesub.children[filesub.children.length - 1]; // the row fsubItem just added
  if (!g || !b) return;
  const pic = document.createElement("span"); pic.className = "pscover nrsongcover"; pic.setAttribute("aria-hidden", "true");
  coverFill(pic, g); b.prepend(pic); if (b.classList) b.classList.add("hascover");
  games.shown.push(g);
}
export function fsubCoversShown(games, redraw) { S.covers.redraw = games.shown.length ? redraw : null; coversSeen(games.shown); }
export function fsubFolder(folder) { // one level: subfolders, then this folder's songs, one row each
  const node = nodeAt(songListTree(), folder);
  if (!node) return fsubAlbums();
  if (node.songs.length && node.songs.every(k => hasLocalCopy(k) && isCaptureKey(k)) && !subfolderKeys(node).length)
    return fsubImportAlbum(folder.split("/").pop()); // captures: publish-all + per-track rows
  filesub.innerHTML = "";
  const up = parentFolder(folder);
  fsubItem("‹ " + (up ? segTitle(up) : "All folders"), () => up ? fsubFolder(up) : fsubAlbums(), true);
  fsubHeader(folderTitle(folder).toUpperCase());
  const games = fsubCoverStrip(folder);
  for (const seg of subfolderKeys(node)) { fsubItem(segTitle(node.sub[seg].path) + "  (" + nodeCount(node.sub[seg]) + ")  ›", () => fsubFolder(node.sub[seg].path)); fsubRowCover(node.sub[seg].path, games); }
  fsubCoversShown(games, () => fsubFolder(folder));
  const {group, album, songs} = songListRows(node);
  if (group ? albumHasTrackData(group) : localHasOrder(songs)) filesub.appendChild(albumOrderControl(group, () => fsubFolder(folder)));
  if (group) { // play follows the SAME order the list just showed (Josh: WYSIWYG); songs the album does not list yet are not in the run
    const here = album.indexOf(S.currentPath);
    const from = here >= 0 ? here : 0;
    fsubItem("Play album" + (here >= 0 ? " from " + (here + 1) + "/" + album.length : ""),
             () => { closeFileMenus(); albumStart(group, from); }, false, "album");
  }
  const rerender = () => fsubFolder(folder); // a ✕ that removed the last song here falls back to the top (nodeAt is null)
  for (const path of songs) {
    if (hasLocalCopy(path)) { draftRow(path, songListLabel(path), rerender); continue; }
    fsubItem(songTitleOf(path) + (path === S.currentPath ? "   ✓" : ""), () => {
      closeFileMenus();
      albumClear(); // picking a song by hand ends an album run
      openListSong(path);
    });
  }
}
export function fsubSongs(group) { fsubFolder(folderOf(S.CATALOG[group][0][1])); } // an album is its folder
export function fsubLocalFolder(folder) { return fsubFolder(folder); }
export function fsubImportAlbum(slug) {
  filesub.innerHTML = "";
  { const f = folderOf(importDraftKeys().find(k => k.split("/")[2] === slug) || "albums/imports/" + slug + "/x.mid");
    fsubItem("‹ " + (parentFolder(f) ? segTitle(parentFolder(f)) : "All folders"), () => parentFolder(f) ? fsubFolder(parentFolder(f)) : fsubAlbums(), true);
    fsubHeader(folderTitle(f).toUpperCase());
    const games = fsubCoverStrip(f); fsubCoversShown(games, () => fsubImportAlbum(slug)); }
  const keys = localAlbumOrder(importDraftKeys().filter(k => k.split("/")[2] === slug), S.albumOrderPref, songTitleOf, true); // the list in the pref's order (Josh #1408)
  const all = document.createElement("button"); // whole folder in one publish
  all.className = "fitem";
  all.style.color = "var(--gold)";
  all.dataset.impcommit = slug;
  all.textContent = publishLabel("folder (" + keys.length + " track" + (keys.length === 1 ? "" : "s") + ")", true);
  all.disabled = !publishDest();
  { const live = jobsFind("publish", slug, true); if (live) { all.disabled = true; all.textContent = "⏳ " + (live.note || "publishing…"); } } // reopened mid-run: the job carries the line
  all.addEventListener("click", async () => {
    const status = s => { // the button if the menu shows it, and the footer strip always
      const b = filesub.querySelector('[data-impcommit="' + slug + '"]');
      if (b) b.textContent = s;
      setInfo("⇪ " + titleCaseSlug(slug) + ": " + s);
    };
    const job = await publishImportAsk(slug, keys, titleCaseSlug(slug), status);
    if (!job) return;
    all.disabled = true;
    closeFileMenus(); // Josh's ask (3a): starting a folder publish from File → Open opens the dialog, not a bare status line
    openPubJobSheet(job);
    const off = jobsOnChange(() => { if (job.state === "running") return; off(); importDraftKeys().some(k => k.split("/")[2] === slug) ? fsubImportAlbum(slug) : fsubAlbums(); });
  });
  filesub.appendChild(all);
  { // the folder's ✕ (tap twice) discards the WHOLE album's captures at once (Josh 2026-08-16)
    const del = document.createElement("button");
    del.className = "fitem";
    del.style.cssText = "color:var(--dim)";
    del.textContent = "✕ Discard this folder's captures";
    del.addEventListener("click", () => {
      if (!del.dataset.armed) { del.dataset.armed = "1"; del.textContent = "✕ Discard all " + keys.length + "? Tap again"; del.style.color = "#e66767"; return; }
      for (const k of importDraftKeys().filter(k => k.split("/")[2] === slug)) {
        for (const pre of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-", "ff1roll-edits-"])
          songLS.removeItem(pre + k);
        idbDraftDelete(k);
      }
      fsubAlbums();
    });
    filesub.appendChild(del);
  }
  for (const key of keys) {
    const up = document.createElement("button"); // single track -> same album, top level
    up.className = "fitem";
    up.style.cssText = "flex:none;width:auto;color:var(--dim)";
    up.textContent = "⇪";
    up.setAttribute("aria-label", "Publish this track");
    up.disabled = !publishDest();
    up.addEventListener("click", async () => {
      const job = await publishImportAsk(slug, [key], songTitleOf(key), s => fileStatus(s));
      if (!job) return;
      up.disabled = true;
      const off = jobsOnChange(() => { if (job.state === "running") return; off(); importDraftKeys().some(k => k.split("/")[2] === slug) ? fsubImportAlbum(slug) : fsubAlbums(); });
    });
    if (key === keys[0] && localHasOrder(keys)) filesub.appendChild(albumOrderControl(slug, () => fsubImportAlbum(slug)));
    draftRow(key, songTitleOf(key) + "  · " + songStatus(key),
             () => { importDraftKeys().some(k => k.split("/")[2] === slug) ? fsubImportAlbum(slug) : fsubAlbums(); },
             up);
  }
}

// [{name, parsed}] awaiting a destination choice
export function initHub1() {
  if (PLAYER) { // an import the app was closed in carries on by itself (capture.js impResumeBoot) — after jobsLoad (initSheets9, later in main.js) and boot's own song open
    S.impResumeCheck = true;
    // both read and remove stubs: never before the song store has answered (an absent stub then is "not known yet"), and
    // not at all on a read-only old copy (what they wrote would last this launch only; what they miss is not gone)
    setTimeout(() => kvOpen().then(() => songLS.absentIsGone() ? impResumeBoot(openChipAlbum, folderRelist) : null).catch(err => setInfo("⚠ the import could not carry on: " + err.message)), 1500);
    setTimeout(() => kvOpen().then(() => { if (!songLS.absentIsGone()) return; try { impTrashPurge(); } catch (err) { setInfo("⚠ old versions could not be tidied: " + err.message); } }), 1400); // replace's moved songs: a cut-short move finished, 14-day-old ones purged
  }
  document.getElementById("cfgnsfcreate").addEventListener("click", async e => {
    const btn = e.currentTarget, out = document.getElementById("cfgnsfstatus");
    btn.disabled = true;
    try { const full = await createGameFilesRepo(t => { out.textContent = t; }); if (full) document.getElementById("cfgnsfrepo").value = full; }
    catch (err) { out.textContent = "⚠ " + err.message; }
    finally { btn.disabled = false; }
  });
  document.getElementById("fileinput").addEventListener("change", async e => {
    const files = [...e.target.files];
    if (!files.length) return;
    stop();
    closeFileMenus();
    try { await openPickedFileList(files); } catch (err) { setInfo("could not import: " + err.message); }
    e.target.value = ""; // allow re-picking the same file
  });
  document.getElementById("folderinput").addEventListener("change", async e => {
    const files = [...e.target.files];
    if (!files.length) return;
    stop();
    closeFileMenus();
    try { await openPickedFileList(files); } catch (err) { setInfo("could not import: " + err.message); }
    e.target.value = "";
  });
  document.getElementById("fileimporthub").addEventListener("click", () => {
    closeFileMenus();
    document.getElementById("importhubstatus").textContent = "Drop files anywhere on this panel, or use a section's Choose files… above.";
    document.getElementById("importhub").classList.add("on");
  });
  // by id, not document.querySelectorAll("[data-kind]") — the vm harness's
  // document stub has no querySelectorAll, only getElementById (NIGHT-ROLL.md/
  // CLAUDE.md: the harness strings-match the hub's markup instead)
  for (const [id, kind] of [["ihMidi", "midi"], ["ihNes", "nes"], ["ihGb", "gb"], ["ihSnes", "snes"],
                            ["ihGenesis", "genesis"], ["ihPs1", "ps1"], ["ihPs2", "ps2"], ["ihN64", "n64"],
                            ["ihSf2", "sf2"], ["ihAudio", "audio"]]) {
    document.getElementById(id).addEventListener("click", () => {
      document.getElementById("importhubstatus").textContent = "choose your " + importHubLabel(kind) + " file(s)…";
      document.getElementById("fileinput").click();
    });
  }
  // the drop target (phase 2 of the design): dragover/drop on #importhub only,
  // feeding the dropped files to the same openPickedFiles the picker uses —
  // its own comment above already anticipated a drop.
  document.getElementById("importhub").addEventListener("dragover", e => {
    e.preventDefault();
    document.getElementById("importhub").classList.add("dragover");
  });
  document.getElementById("importhub").addEventListener("dragleave", e => {
    if (e.target === document.getElementById("importhub")) document.getElementById("importhub").classList.remove("dragover");
  });
  document.getElementById("importhub").addEventListener("drop", async e => {
    e.preventDefault();
    document.getElementById("importhub").classList.remove("dragover");
    // a folder: its files, as Import a folder… gives them. Not in Retro's shell: its own drop (app-player FolderDrop) takes a
    // folder already, and both would import it
    const files = nativeImport() ? [...((e.dataTransfer && e.dataTransfer.files) || [])] : await droppedFiles(e.dataTransfer);
    if (!files.length) return;
    stop();
    try { await openPickedFileList(files); } catch (err) { setInfo("could not import: " + err.message); }
    closeFileMenus();
  });
  document.getElementById("midcancel").addEventListener("click", () => {
    S.pendingMidis = null;
    document.getElementById("midisheet").classList.remove("on");
  });
   document.getElementById("audioinput").addEventListener("change", async e => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    stop();
    try {
      const items = [];
      for (const f of files) items.push({name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), type: f.type});
      await importAudioFiles(items);
    } catch (err) { setInfo("could not import: " + err.message); }
  });
  document.getElementById("midlocal").addEventListener("click", () => {
    if (!S.pendingMidis || !S.pendingMidis.length) return;
    const {name, parsed} = S.pendingMidis[0];
    S.pendingMidis = null;
    document.getElementById("midisheet").classList.remove("on");
    localMidiOpen(parsed, name);
  });
  document.getElementById("midcreate").addEventListener("click", () => {
    if (!S.pendingMidis || !S.pendingMidis.length) return;
    const alb = document.getElementById("midalbum").value.trim();
    if (!alb) { setInfo("⚠ name the album first"); return; }
    const slug = folderFromInput(alb) || slugify(alb);
    let firstKey = null;
    for (const {name, parsed} of S.pendingMidis) {
      const base = slugify(name.replace(/\.(midi?|smf|kar|rmi)$/i, ""));
      const key = "albums/" + slug + "/" + base + ".mid"; // MIDI files: a folder of the user's own, editable, published like any song
      if (!firstKey) firstKey = key;
      draftWrite(key, {
        savedStamp: 0, dirty: true, title: name.replace(/\.(midi?|smf|kar|rmi)$/i, ""),
        ppq: parsed.ppq, timesig: parsed.timesig || [4, 4],
        ...(parsed.source ? {source: parsed.source} : {}), // the file's OWN meter/key history, kept apart from what he later declares (docs/declared-vs-learner-spec.md)
        tempos: parsed.tempos,
        tracks: parsed.tracks.map(tr => ({name: tr.name,
          ...(tr.midiPan !== undefined ? {midiPan: tr.midiPan} : {}),
          ...(tr.kit ? {kit: true} : {}),
      ...(tr.kitFrom ? {kitFrom: tr.kitFrom} : {}), // the capture's kitmap: GM key -> the game's captured key
      ...(tr.inst != null ? {inst: tr.inst} : {}), // the capture's instrument mark (inst:<n>): what PS1 / PS2 automatic groups read
          ...ctlCopy(tr),
          ...(tr.offset ? {offset: tr.offset} : {}),
          ...(tr.srcIndex !== undefined ? {srcIndex: tr.srcIndex} : {}), // docs/declared-vs-learner-spec.md phase 2: how the raw metas in source.metas reattach after edits
          notes: tr.notes.map(nt => {
          const o = {t: nt.t, d: nt.d, p: nt.p, v: nt.v};
          if (nt.ch !== undefined) o.ch = nt.ch;
          if (nt.duty !== undefined) o.duty = nt.duty;
          if (nt.ve !== undefined) o.ve = nt.ve;
          if (nt.env) o.env = nt.env.map(q => ({...q})); // volume shape survives
          if (nt.duties) o.duties = nt.duties.map(q => ({...q})); // duty changes inside the note survive
          if (nt.lg) o.lg = 1; // glide link (CC84): plays on from the note before it
          return o;
        })}))});
      keepMidiPickup(key, parsed);
    }
    const count = S.pendingMidis.length;
    S.pendingMidis = null;
    document.getElementById("midisheet").classList.remove("on");
    stop();
    openDraft(firstKey);
    setInfo(count + " song" + (count === 1 ? "" : "s") + " in album \"" + alb +
            "\" — find it in Open to audition/rename, ⇪ Publish sends it to the songs repo.");
  });
}
