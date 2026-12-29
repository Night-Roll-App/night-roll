import { CONSOLE_OF } from "../platform/storage.js";
import { draftKeys } from "../model/versions.js";
import { isCaptureKey } from "../model/provenance.js";
import { S } from "../state.js";
import { sysWord } from "../systems.js";
import { titleCaseSlug, folderOf, slugTitle } from "../model/catalog.js";
import { sf2Module } from "../audio/voices.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { slugify } from "../model/provenance.js";
import { idbSf2Put } from "../platform/storage.js";
import { sf2Fonts } from "../audio/voices.js";
import { sf2RegistryAdd } from "../ui/sheets.js";
import { folderActive } from "../platform/folder.js";
import { cfg } from "../platform/storage.js";
import { writeToken } from "../sync/publish.js";
import { appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { nsfURL } from "../platform/storage.js";
import { repoApi } from "../platform/storage.js";
import { ghHeaders } from "../audio/chip.js";
import { midiBase64 } from "../audio/bounce.js";
import { chipModules } from "../audio/chip.js";
import { CHIPS } from "../audio/chip.js";
import { captureTrackCore, psfInflater } from "../audio/capcore.js";
import { capWorkerCapture, capWorkerStop } from "./capwork.js";
import { impCheckAdd, impCheckStale, impCheckSay, impCheckBad } from "./import-check.js";
import { logErrImpl as logErr } from "../ui/chrome.js";
import { askCopyText } from "../ui/sheets.js";
import { draftStoreKey, storageReportLine } from "../platform/storage.js";
import { effectOf, effectStub, EFFECT_V, draftEffectUserOf, draftSetEffectUser, draftIsEffect, draftComposerUserOf, draftSetComposerUser, draftAlbumOf } from "../model/album-order.js";
import { idbDraftMove } from "../platform/storage.js";
import { rememberLastSong } from "../platform/base.js";
import { reflectSongURL, loadSong } from "../session/song.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { readData } from "../platform/folder.js";
import { stop, play, albumStrip } from "../audio/transport.js";
import { albumClear } from "../session/album.js";
import { openDraft, openDraftDoc } from "../session/song.js";
import { songRegionRight } from "../ui/chrome.js";
import { publishLabel } from "../ui/sheets.js";
import { publishDest } from "../ui/sheets.js";
import { parseMidi } from "../midi/parse.js";
import { draftWrite } from "../model/versions.js";
import { chip } from "../audio/chip.js";
import { updateChipBtnImpl as updateChipBtn } from "../ui/chrome.js";
import { idbNsfPut } from "../platform/storage.js";
import { jobsFind } from "../model/jobs.js";
import { jobProgress } from "../model/jobs.js";
import { jobStart } from "../ui/sheets.js";
import { folderWrite } from "../platform/folder.js";
import { repoName } from "../platform/storage.js";
import { apiError } from "../platform/storage.js";
import { draftRead, draftWriteMarked, pushVersionDoc, readVersionsRaw, tracksSig } from "../model/versions.js";
import { writeMidi } from "../midi/write.js";
import { setOrigin } from "../model/provenance.js";
import { LINK_SONGS } from "../platform/base.js";
import { serializeNotesList } from "../model/rollnotes.js";
import { idbNsfGet } from "../platform/storage.js";
import { loudCacheSlot, loudCacheSlotOld } from "../audio/levels.js";
import { chipVaultFile } from "../audio/chip.js";
import { chipExtraVault } from "../audio/chip.js";
import { albumMetaCache } from "../model/provenance.js";
import { manifestPlace } from "../sync/publish.js";
import { albumTitleFor } from "../model/provenance.js";
import { initCatalog } from "../model/catalog.js";
import { updateSyncBtnImpl as updateSyncBtn } from "../ui/chrome.js";
import { JOB_KINDS } from "../model/jobs.js";
import { jobsOnChange } from "../model/jobs.js";
import { publishJobStart } from "../sync/publish.js";
import { fileStatus } from "../ui/chrome.js";
import { ctlCopy } from "../midi/parse.js";
import { PLAYER } from "../edition.js";
import { jobFraction, jobBarSet, yieldTask, jobsSave, jobsNotify } from "../model/jobs.js";
import { impSrcPut, impSrcGet, impSrcDelete, impProgPut, impProgGet } from "../platform/storage.js";
import { idbDraftHas, idbDraftKeys, draftInIdb, idbDraftDelete, idbNsfDropTracks, idbDraftPut, idbDraftGet } from "../platform/storage.js";
import { recentSongs, saveRecentSongsRaw, RECENT_KEY } from "../platform/base.js";
import { listsMove } from "../player/lists.js";
import { nativeCall } from "../platform/native.js";
import { PERF_FLAGS } from "../platform/base.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { jobCancel } from "../ui/sheets.js";
import { setControl } from "../ui/controls.js";
import { songLS, kvState, kvOpen } from "../platform/songstore.js";
import { cloudAfterImport, cloudImported, cloudHolding } from "../player/cloud.js";
import { coversScan } from "../player/covers.js";
import { playerImportArrived } from "../player/player.js";

// "Replace file…" from a clip sheet targets this track
// Streamed-audio containers Night Roll cannot read as notes, by name only —
// no game table (CLAUDE.md): GENH (vgmstream's generic-header wrapper around
// a raw PCM/ADPCM stream, e.g. Zophar's Ico "PSF2" pack) and Ubisoft's own
// SShd/SSbd stream container (XIII) — both settled against real files,
// docs/plans/ps2.md "Findings (milestone 1)". Neither carries sequence
// (note) data at all, so a mini/lib PSF2 reader would never help here.
export function streamedAudioMagic(b) {
  const s = (o, n) => b.length >= o + n && String.fromCharCode(...b.subarray(o, o + n));
  return s(0, 4) === "GENH" || s(0, 4) === "SShd";
}
export function audioMagic(b) { // wav / aiff / mp3 / m4a-mp4 / flac / ogg by their first bytes
  const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length < 12) return false;
  if (s(0, 4) === "RIFF" && s(8, 4) === "WAVE") return true;
  if (s(0, 4) === "FORM" && /^AIF[FC]$/.test(s(8, 4))) return true;
  if (s(0, 3) === "ID3") return true;
  if (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0) return true; // MPEG frame sync
  if (s(4, 4) === "ftyp") return true;
  if (s(0, 4) === "fLaC" || s(0, 4) === "OggS") return true;
  return false;
}
// SoundFont 2: RIFF + 'sfbk' at byte 8 (a WAV is RIFF + 'WAVE' — the same container,
// a different four-char type tag right after the size, so this must run before
// audioMagic would otherwise be tempted to guess by RIFF alone)
export function sf2Magic(b) {
  if (b.length < 12) return false;
  const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  return s(0, 4) === "RIFF" && s(8, 4) === "sfbk";
}
export function impDirFor(kind) { return "albums/" + (CONSOLE_OF[kind] || "imports") + "/"; }
// a capture's folder: albums/<console>/<game>/
export function importDraftKeys() { return draftKeys().filter(isCaptureKey); }
export function impTrackKey(slug, n) { return impDirFor(S.nsfSess && S.nsfSess.chip) + slug + "/track-" + String(n).padStart(2, "0") + ".mid"; }
// display name for a committed import: the typed title verbatim ("Dr. Wily's
// Castle") — a bare slug just gets prettified ("airship" -> "Airship")
export function impDisplayTitle(d, base) {
  const t = d && d.title;
  if (!t) return titleCaseSlug(base);
  return /^[a-z0-9-]+$/.test(t) ? titleCaseSlug(t) : t;
}
// ---- captures as jobs: Capture all and a single row both run inside one;
// the panel keeps painting its rows (hidden or not), the ⏳ list shows the
// same items, and a reload marks a dead run interrupted with its counts.
export function impTrackLabel(e) { return (e && (e.title || e.name)) || ("track " + (e ? e.n : "?")); }
// Session rows are keyed by ONE number everywhere (impCapture, chipTrackNo,
// the jobs list, applyM3uNames). A set with several chip files repeats slot
// numbers, so the row id is offset(file) + slot, the first file's offset
// being 0 — a one-file set's ids ARE its slots, as they always were. A
// playlist line resolves to a row through its own file name. A line naming
// a file that was not picked is FOREIGN (-1, no row) when the playlist
// names any picked file at all — the GB Tetris shape: pick DMG-TRA-0.gbs
// with all 18 m3us and line 03 (DMG-TRA-1.gbs) used to land on slot 2 over
// the v1.0 title. A playlist that names none of the picked files (a rip
// whose m3u spells the file name differently) applies to the first file as
// it always did; a line naming no file is the first file's.
export function impFileIndex(fileName, list) { return impFileIndexIn(S.nsfSess && S.nsfSess.files, fileName, list); }
export function impFileIndexIn(files, fileName, list) {
  if (!files || !fileName) return 0;
  const i = files.findIndex(f => f.name.toLowerCase() === fileName.toLowerCase());
  if (i >= 0) return i;
  const known = f => files.some(x => x.name.toLowerCase() === String(f || "").toLowerCase());
  return list && list.some(e => known(e.file)) ? -1 : 0;
}
export function impRowId(line, list) { const files = S.nsfSess && S.nsfSess.files; const fi = impFileIndex(line.file, list); return fi < 0 ? -1 : (files && files[fi] ? files[fi].offset : 0) + line.n; }

export const SF2_SIZE_WARN = 50e6, SF2_SIZE_REFUSE = 95e6; // GitHub itself warns over 50 MB, rejects over 100 MB in the Contents API
// File → Import…'s .sf2 route: parse it (tools/instruments/sf2.mjs), keep a copy on
// this device (IndexedDB, so it plays offline and even with no GitHub token at all),
// and — a song depends on it, so it has to live somewhere every device can reach —
// push it to the game files & instruments repo's soundfonts/<slug>.sf2, check-before-
// PUT like every other archive file this app writes.
export async function importSf2File({name, bytes}) {
  let font;
  try { font = (await sf2Module()).parseSf2(bytes); }
  catch (err) { setInfo("⚠ " + name + " didn't load: " + err.message); return; }
  const slug = slugify(font.name || name.replace(/\.sf2$/i, "")) || "soundfont";
  const mb = bytes.length / 1e6;
  await idbSf2Put(slug, bytes);
  sf2Fonts.set(slug, Promise.resolve(font));
  sf2RegistryAdd(slug, font.name || name.replace(/\.sf2$/i, ""));
  setInfo("✓ " + (font.name || name) + ": " + font.presets.length + " preset" + (font.presets.length === 1 ? "" : "s") + " — pick them in a track's voice menu under Soundfonts");
  if (mb > SF2_SIZE_REFUSE) { setInfo("⚠ " + (font.name || name) + " is " + mb.toFixed(0) + " MB — over the archive's 95 MB limit, so it stays on this device only (still usable there)"); return; }
  if (folderActive() || !cfg().nsfRepo) { if (!folderActive()) setInfo("(" + (font.name || name) + " stays on this device — set a game files & instruments repo in Settings → GitHub → advanced to share it with your other devices)"); return; }
  const token = writeToken();
  if (!token) { setInfo("(" + (font.name || name) + " stays on this device — add a GitHub token in Settings to share it)"); return; }
  if (mb > SF2_SIZE_WARN) {
    const go = await appConfirm("LARGE SOUNDFONT — " + mb.toFixed(0) + " MB", "GitHub warns about files over 50 MB in the archive. It plays fine on this device either way; uploading just makes it reach your other devices too.", "Upload to the archive", "Keep on this device only");
    if (!go) return;
  }
  const file = "soundfonts/" + slug + ".sf2";
  try {
    const chk = await fetch(nsfURL(file) + "?t=" + Date.now(), {cache: "no-cache"});
    if (chk.ok) return; // already there (a previous import, or another device's) — nothing to do
    setInfo("uploading " + (font.name || name) + " (" + mb.toFixed(1) + " MB) to the archive…");
    const put = await fetch(repoApi("nsf") + file, {method: "PUT", headers: ghHeaders(token), body: JSON.stringify({
      message: "SoundFont " + slug + " (" + font.presets.length + " presets)", branch: "main", content: midiBase64(bytes)})});
    if (!put.ok) throw new Error("HTTP " + put.status);
    const verify = await fetch(nsfURL(file) + "?t=" + Date.now(), {cache: "no-cache"});
    const verifyBytes = verify.ok ? new Uint8Array(await verify.arrayBuffer()) : null;
    if (!verifyBytes || verifyBytes.length !== bytes.length)
      setInfo("⚠ " + (font.name || name) + " uploaded, but the archive copy's size doesn't match yet (CDN lag?) — it should catch up shortly");
    else setInfo("✓ " + (font.name || name) + " is in the archive — your other devices can play it now");
  } catch (err) { setInfo("⚠ soundfont upload failed (" + err.message + ") — " + (font.name || name) + " stays on this device only"); }
}
export function slugFile(name) { // the kv grammar is \S+: no spaces, no weirdness
  const m = name.match(/^(.*?)(\.[A-Za-z0-9]+)?$/);
  const base = slugify(m[1] || "take"), ext = (m[2] || "").toLowerCase();
  return base + ext;
}
export function monoWavBytes(buffer) { // 16-bit PCM mono WAV: lossless for a mono source, half a stereo bounce
  const sr = buffer.sampleRate, data = buffer.getChannelData(0), n = data.length;
  const out = new ArrayBuffer(44 + n * 2), v = new DataView(out);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, data[i])); v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true); }
  return new Uint8Array(out);
}
export const AUDIO_SIZE_GATE = 20e6; // bytes: RAM is paid at import, git at Save — nudge, don't wall
// A file's own tag numbers it when its name does not: SPC's extended ID666 carries the soundtrack's disc and track
// (Chrono Trigger's set names its files by title only, so a name-only order was A–Z — Josh #1257). Track 0 = none.
export function chipTagTrack(parsed) {
  const x = parsed && parsed.ext;
  return x && x.ostTrack > 0 ? {disc: x.ostDisc || 0, track: x.ostTrack, part: x.ostTrackChar || ""} : null;
}
// Sound effects (Josh #1629, model/album-order.js effectOf): what the verdict reads of one row — the rip's own length
// (its tag, a playlist line), the capture's loop, the title, the file's tag comment, and whether the set's soundtrack
// tags leave this file out (sess.ostShare: the share of the set's files that carry one)
// A file is on the soundtrack when its name numbers it ("216 Frog's Theme.spc"; 99/999 = unlisted, off it) or its tag
// does; impOstOf → true (on), false (named unlisted), null (nothing says)
export function impOstOf(name, parsed) {
  const M = chipModules.cache && chipModules.cache.spc; // the set-name grammar lives in the SPC module (chipTrackOrder reads it the same way)
  const t = name && M && M.parseTrackName ? M.parseTrackName(String(name).split(/[\\/]/).pop().split("#")[0]) : null;
  if (t) return !t.unlisted;
  return parsed && chipTagTrack(parsed) ? true : null;
}
export function impEffectFacts(sess, n, title, looped, capSecs) {
  const e = (sess.trackList || []).find(x => x.n === n), row = sess.rows && sess.rows[n], p = (row && row.parsed) || null;
  const set = sess.set || [], file = set.length && n >= 1 && n <= set.length ? set[n - 1] : null;
  if (sess.ostShare == null) sess.ostShare = set.length ? set.filter(f => impOstOf(f.name, f.parsed)).length / set.length : 0;
  const on = file ? impOstOf(file.name, file.parsed) : null, tags = (p && p.tags) || {};
  const listed = !sess.set && !!sess.m3uTitled; // a one-file rip's playlist lists its music (a set's playlist only orders its files)
  return {secs: (e && e.len) || capSecs || 0, looped: !!looped, title, comment: tags.comment || "", ost: on === true, listed, offOst: !!file && on !== true && sess.ostShare >= 0.5};
}
export function impLoopNoted(key) { // the capture found a loop: its note says where ("loop: b.q")
  try { const a = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); return Array.isArray(a) && a.some(x => x && /^loop:/.test(String(x.text || ""))); } catch (err) { return false; }
}
// A plain playlist's file names → each picked file's place in it (Josh #1408: FF7 came in A–Z, "A Great Success" first).
// A line names a file by its base name: exactly, then ignoring case, then loosely (case folded, runs of
// non-alphanumerics dropped, same extension — tools/libname.mjs's rule), the loose match only when it is the one
// file that fits. Map name → index; a file the playlist does not name is absent.
export function chipPlaylistRank(names, playlist) {
  const rank = new Map();
  if (!playlist || !playlist.length) return rank;
  const loose = n => { const m = /^(.*?)(\.[a-z0-9]+)?$/.exec(String(n).toLowerCase()); return m[1].replace(/[^a-z0-9]+/g, "") + (m[2] || ""); };
  playlist.forEach((want, i) => {
    const free = names.filter(n => !rank.has(n));
    let hit = free.find(n => n === want);
    if (hit === undefined) { const lc = free.filter(n => n.toLowerCase() === want.toLowerCase()); if (lc.length === 1) hit = lc[0]; }
    if (hit === undefined) { const lo = free.filter(n => loose(n) === loose(want)); if (lo.length === 1) hit = lo[0]; }
    if (hit !== undefined) rank.set(hit, i);
  });
  return rank;
}
// playlist: a plain playlist's file names (parsePlaylist) — the files it names come first, in its order; the rest follow
export function chipTrackOrder(files, playlist) { // a set's files in disc/track/part order (the name's number, else the tag's), unlisted (99/999) last; anything unnumbered by name
  const M = chipModules.cache && chipModules.cache.spc;
  const rank = chipPlaylistRank(files.map(f => f.name), playlist);
  // "1 Opening", "2 Town", "10 Boss": the set-name grammar wants two digits, so 10 would stand before 1. A set whose every
  // name starts with a number is in the order of those numbers (every name: "3 AM" in an unnumbered set is a title)
  const base = f => f.name.split("/").pop(), plain = files.every(f => /^\d{1,3}[ ._-]/.test(base(f))) && files.some(f => /^\d[ ._-]/.test(base(f)));
  const key = f => {
    if (rank.has(f.name)) return [-1, 0, rank.get(f.name), ""];
    if (plain) return [0, 0, parseInt(base(f), 10), ""];
    const t = M && M.parseTrackName ? M.parseTrackName(f.name) : null;
    if (t) return [t.unlisted ? 1 : 0, t.disc || 0, t.track, t.part || ""];
    const g = chipTagTrack(f.parsed);
    return g ? [0, g.disc, g.track, g.part] : [2, 0, 0, f.name];
  };
  return files.slice().sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 4; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; } return a.name.localeCompare(b.name, undefined, {numeric: true}); });
}
export function chipKindOf(bytes, name) { for (const k of Object.keys(CHIPS)) if (bytes.length > 8 && CHIPS[k].magic(bytes, name)) return k; return null; }
export function chipVaultMeta(slug, kind) { // album.json's nsf: block for an import — one file per album, or a folder of one file per track
  const c = CHIPS[kind] || CHIPS.nsf;
  // the archive mirrors albums/: a console folder, then the album (Josh,
  // 2026-09-29: "why is the NSF repository not following the same directory
  // structure") — also what kept tetris.nsf and tetris.gbs from colliding
  const dir = (CONSOLE_OF[kind || "nsf"] || "other") + "/";
  const m = {vault: dir + (c.perFile ? slug + "/" : slug + c.ext), tracks: {}};
  if (kind && kind !== "nsf") m.chip = kind;
  if (c.perFile) m.perFile = true;
  return m;
}
export function nsfModules() { return chipModules("nsf"); }
export function impSummary(text, fails) { // the progress/finished line at the top of the import dialog; fails: one line each
  const el = document.getElementById("impsummary");
  el.textContent = text;
  for (const f of fails || []) { const d = document.createElement("div"); d.textContent = "✗ " + f; el.appendChild(d); }
  el.style.display = text ? "" : "none";
}
export const impStatus = s => {
  const err = /⚠|failed|error|can't|cannot/i.test(s);
  if (err) logErr(s);
  document.getElementById("impstatus").textContent = s;
  const cp = document.getElementById("impstatuscopy"); // read-only status line, easy to lose on the iPad — Copy when it's an error
  if (cp) {
    cp.style.display = err ? "" : "none";
    cp.onclick = ev => { ev.stopPropagation(); askCopyText(s, cp); };
  }
};
export function renameImportDraft(oldKey, raw) { // returns the new key; null = name collision
  const base = slugify(raw);
  const dir = oldKey.slice(0, oldKey.lastIndexOf("/") + 1);
  const newKey = dir + base + ".mid";
  if (newKey !== oldKey && songLS.getItem(draftStoreKey(newKey)) !== null) return null;
  if (newKey !== oldKey) {
    for (const pre of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-", "ff1roll-edits-"]) {
      const v = songLS.getItem(pre + oldKey);
      if (v !== null) { songLS.setItem(pre + newKey, v); songLS.removeItem(pre + oldKey); }
    }
    idbDraftMove(oldKey, newKey); // the notes follow the stub
    if (S.songKey === oldKey) { // renamed the song being auditioned — follow it
      S.songKey = newKey;
      S.currentPath = newKey;
      rememberLastSong(newKey);
      reflectSongURL(newKey);
      updateSongBtn();
    }
  }
  try { // the typed name (punctuation intact) rides the draft into Commit
    const d = JSON.parse(songLS.getItem(draftStoreKey(newKey)));
    d.title = raw.trim();
    songLS.setItem(draftStoreKey(newKey), JSON.stringify(d));
  } catch (err) { /* draft absent — nothing to title */ }
  return newKey;
}
export function impRename(n) { // typed a name in a row: rename its captured draft in place
  const row = S.nsfSess && S.nsfSess.rows[n];
  if (!row) return;
  const raw = row.name.value.trim() || "track-" + String(n).padStart(2, "0");
  if (!row.key) return; // not captured yet — the name simply applies at capture time
  const newKey = renameImportDraft(row.key, raw);
  if (newKey === null) {
    impStatus("⚠ a captured track is already named \"" + slugify(raw) + "\" — pick another");
    row.name.value = row.key.split("/").pop().replace(/\.mid$/, "");
    return;
  }
  row.key = newKey;
  impStatus("renamed → " + newKey.split("/").pop());
}
export async function computeImportAlbumJson(slug, h, songTitles, nsfTracks, chipKind, dir, libs) { // libs: [{name, file}] in the archive folder
  // album.json keeps build_manifest.mjs honest offline; NSF link = vault
  // file + track map (pure metadata — ROM data lives in the private
  // archive). GET current, merge, return content for the batch commit.
  const path = (dir || impDirFor(chipKind) + slug) + "/album.json";
  let meta = {title: titleCaseSlug(slug), order: 50, songs: {}};
  if (folderActive()) {
    const r = await readData("songs", path, true);
    if (r.ok) { try { meta = await r.json(); } catch (err) { /* rewrite */ } }
  } else {
    const g = await fetch(repoApi("songs") + path + "?ref=main", {headers: h, cache: "no-store"});
    if (g.ok) { // second batch into the same album: merge, don't clobber earlier titles
      try { meta = JSON.parse(decodeURIComponent(escape(atob((await g.json()).content.replace(/\n/g, ""))))); } catch (err) { /* rewrite */ }
    }
  }
  meta.songs = {...(meta.songs || {}), ...(songTitles || {})};
  if (nsfTracks && Object.keys(nsfTracks).length) {
    meta.nsf = meta.nsf || chipVaultMeta(slug, chipKind);
    meta.nsf.tracks = {...meta.nsf.tracks, ...nsfTracks};
    if (libs && libs.length) meta.nsf.libs = libs;
  }
  return {path, text: JSON.stringify(meta, null, 1) + "\n"};
}

// ?perf=1: where one song's import time goes (docs/plans/2026-11-29-capture-worker.md 0.1). impStage times a
// stage of the song being captured into S.impPerf — a sync stage's time is one block of the main thread; an async
// stage (emulate, reconstruct, loop, fit) is timed until its promise settles, yields included. impCapture writes
// them as ONE [imp-perf] debug line per song. Off (S.impPerf null): the stage runs bare.
export function impPerfOn() { return S.impPerfForce != null ? !!S.impPerfForce : PERF_FLAGS.get("perf") === "1"; }
export function impStage(name, fn) {
  const rec = S.impPerf;
  if (!rec) return fn();
  const t = performance.now();
  const end = () => { rec[name] = (rec[name] || 0) + performance.now() - t; };
  let r;
  try { r = fn(); } catch (err) { end(); throw err; }
  if (r && typeof r.then === "function") return r.then(v => { end(); return v; }, err => { end(); throw err; });
  end();
  return r;
}
export function impPerfLine(label, rec, totalMs) {
  logDebug("[imp-perf] " + label + ": " + Object.entries(rec).map(([k, ms]) => k + " " + Math.round(ms)).join(" · ") + " · total " + Math.round(totalMs) + " ms");
}
export async function captureChipTrack(kind, M, nsf, track, seconds, onProgress, statedSecs = 0) { // dump-all.mjs recipe, minus the FF1 reference data; statedSecs: the file's own length for this song (its playlist / NSFE time), 0 = none
  return captureTrackCore(CHIPS[kind || "nsf"], M, nsf, track, seconds, onProgress, statedSecs, impStage); // tools/capture-worker.mjs runs the same core off the page's thread (src/import/capwork.js)
}
// An album's songs in the order the capture runs them, with their titles: set (one file per song, ordered by
// chipTrackOrder) or fileSet (whole-soundtrack files, each with parsed.songs and its offset) with the playlist's
// lines. Pure: openChipImport lists the album with it, and the hub (importAlbums) lists every picked album
// with it at queue start, from the tags importTagged already read — the Retro Player's import screen shows a
// waiting game's songs by name before its turn, and the names it shows are the ones the capture will use.
export function impTrackPlan(M, set, fileSet, m3uList, strays) {
  const fileBase = f => f.name.replace(/\.[a-z0-9]+$/i, "");
  if (set) return set.map((f, i) => { const t = M && M.parseTrackName ? M.parseTrackName(f.name) : null; return {n: i + 1, slot: 1, title: f.parsed.name || (t && t.title) || fileBase(f), len: f.parsed.tags && f.parsed.tags.seconds || 0}; });
  if (m3uList && m3uList.length) return m3uList.map(e => {
    const fi = impFileIndexIn(fileSet, e.file, m3uList);
    if (fi < 0) { if (strays) strays.add(e.file); return null; }
    return {n: fileSet[fi].offset + e.n, slot: e.n, file: fi, title: e.title, len: e.len};
  }).filter(e => e && e.slot >= 1 && e.slot <= fileSet[e.file].parsed.songs);
  return fileSet.flatMap((f, fi) => Array.from({length: f.parsed.songs}, (_, i) => ({n: f.offset + i + 1, slot: i + 1, file: fi, title: fi ? fileBase(f) + " track-" + String(i + 1).padStart(2, "0") : null})));
}
// The composer credit a song's own rip states (docs/plans/2026-12-03-retro-composers.md §2); "" when it states none —
// a blank is never filled from a company, a ripper or a table of games. A one-song file: its own tag (the reader's
// `credit`: composer= then artist=, xid6 then ID666, the GD3 author), else the tag of a library it names (a PS1
// set's .psflib). A whole-soundtrack file: its header's name, or the album playlist's "# Music by" line when that
// says more — the header stops at 31 characters, and an .nsfe's whole name arrives as that line (hub.js nsfeExpand).
export function impCredit(sess, n) {
  const M = sess.M || {}, row = (sess.rows && sess.rows[n]) || {};
  if (!M.cleanCredit) return "";
  const own = M.cleanCredit((row.parsed || sess.nsf || {}).credit);
  if (sess.set) {
    if (own || !M.psfFileCredit || !M.libLookup) return own;
    for (const lib of (row.parsed && row.parsed.libs) || []) {
      const f = M.libLookup(sess.libs, lib), c = f && f.bytes ? M.psfFileCredit(f.bytes) : "";
      if (c) return c;
    }
    return "";
  }
  const by = M.cleanCredit(sess.musicBy);
  return by.length > own.length ? by : own;
}
// The stub's two fields: composer (absent when the file has none) and creditV — "this song's file has been read for
// a credit", the mark the backfill (impCreditsBackfill) skips. A reader module too old to read credits marks nothing.
// On since the IndexedDB stub store (platform/songstore.js) holds the Player's stubs: these fields add ~35 characters
// a song, which the old localStorage had no room for (2026-12-03). The DAW's stubs stay in localStorage; it writes
// them too (plan Q7), and the Player's song lines, lock screen and search read them (player.js playerSongCredit).
export const IMP_CREDIT_STUBS = true;
export function impCreditStub(sess, n) {
  const M = sess.M || {};
  if (!IMP_CREDIT_STUBS || !M.cleanCredit || !M.CREDIT_V) return {};
  const composer = impCredit(sess, n);
  return {...(composer ? {composer} : {}), creditV: M.CREDIT_V};
}
// m3uTexts: the album's playlists as text, for their "# Music by" comment (impCredit)
export async function openChipImport(kind, bytes, name, m3uList, files, playlist, m3uTexts) {
  kind = kind || "nsf";
  const M = await chipModules(kind);
  const perFile = !!CHIPS[kind].perFile;
  // Opening a 92-file album parsed every file and built every row in one block. Now the thread is handed back
  // whenever 8 ms have gone by (breathe); a newer open that started in such a gap wins, and this one stops.
  const seq = ++S.impOpenSeq;
  let last = performance.now();
  const breathe = async () => {
    if (performance.now() - last < 8) return true;
    await yieldTask();
    last = performance.now();
    return S.impOpenSeq === seq;
  };
  let set = null, nsf;
  if (perFile) { // one file per track: parse them all, order the set, the first one names the album
    const parsedFiles = [], libs = {};
    for (const f of files || []) {
      if (!(await breathe())) return false;
      if (CHIPS[kind].libFile && CHIPS[kind].libFile(f.name)) { libs[f.name.toLowerCase()] = f; continue; } // a set's shared library rides beside the songs, not as a row
      let parsed = null; try { parsed = CHIPS[kind].parseAsync ? await CHIPS[kind].parseAsync(M)(f.bytes, f.name) : CHIPS[kind].parse(M)(f.bytes); } catch (err) { parsed = null; }
      parsedFiles.push({name: f.name, bytes: f.bytes, parsed});
    }
    set = chipTrackOrder(parsedFiles.filter(f => f.parsed), playlist);
    var libFiles = libs;
    if (!set.length) { setInfo("⚠ none of those " + CHIPS[kind].label + " files could be read"); return false; }
    const first = set[0].parsed;
    nsf = {name: first.game || name.replace(/\.[a-z0-9]+$/i, ""), artist: first.artist, songs: set.length};
  } else nsf = CHIPS[kind].parse(M)(bytes);
  // a one-file kind whose rip has several files (two ROM revisions): every
  // file parsed, the first (the album's vault, parsed above — its refusal
  // still throws) at offset 0, each next file's rows after the previous
  // file's slots (impRowId). One file: fileSet is [that file], offset 0.
  let fileSet = null;
  if (!perFile) {
    fileSet = [];
    for (const f of (files && files.length ? files : [{name, bytes}])) {
      if (f.bytes === bytes) { fileSet.push({name: f.name, bytes, parsed: nsf}); continue; }
      if (!(await breathe())) return false;
      try { fileSet.push({name: f.name, bytes: f.bytes, parsed: CHIPS[kind].parse(M)(f.bytes)}); }
      catch (err) { setInfo("⚠ " + f.name + " not imported: " + err.message); }
    }
    let off = 0; for (const f of fileSet) { f.offset = off; off += f.parsed.songs; }
  }
  const musicBy = M.musicByCredit && Array.isArray(m3uTexts) ? m3uTexts.map(t => M.musicByCredit(t)).sort((a, b) => b.length - a.length)[0] || "" : "";
  S.nsfSess = {chip: kind, M, nsf, bytes: perFile ? null : bytes, set, files: fileSet, libs: perFile ? libFiles : null, musicBy, rows: []};
  document.getElementById("imptitle").textContent =
    ((nsf.name || name) + (nsf.artist && nsf.artist !== "<?>" ? " — " + nsf.artist : "")).toUpperCase();
  document.getElementById("impslug").value = impNameCaps(nsf.name || name.replace(/\.(nsf|gbs|spc)$/i, "")); // the title the library shows ("Name's Quest", "A.B.C.D.", not "Name S Quest", "A B C D"); slugify() of it gives the folder slug back
  impSummary("");
  if (!S.impQueue || S.impQueue.done) impKeepDrop(); // a fresh import outside a queue: nothing is held
  const list = document.getElementById("implist");
  list.innerHTML = "";
  list.onpointerdown = list.onscroll = () => { S.impTouchAt = Date.now(); }; // impBrowsing: he is in this list
  // an m3u names the MUSIC tracks — an NSF like TMNT2 carries 120 slots of
  // which 95 are sound effects; with a playlist we list only the songs, in
  // album order, pre-named. Without one: every slot, as before. A per-file
  // set is its own list: one row per file, the tag's title, its tagged length.
  // Several chip files: a playlist line lands on the file it names (a
  // foreign line — impFileIndex — is dropped and the status names its file);
  // without a playlist each file lists its own slots, the non-first files'
  // rows titled by their file so two "track-02"s never collide. Row entries
  // carry {n: row id, slot, file: index into fileSet}.
  const strays = new Set();
  S.nsfSess.trackList = impTrackPlan(M, set, fileSet, m3uList, strays);
  S.nsfSess.m3uTitled = !!(m3uList && m3uList.length); // a playlist's titles rename the songs a re-import keeps
  const sess = S.nsfSess;
  // rows go in 24 at a time (one fragment, one layout) with a breath between batches; Capture all waits for the
  // last of them — the session's rows and trackList are complete before this function returns
  const all = document.getElementById("impall");
  all.disabled = true;
  if (sess.trackList.length > 24) impStatus("listing " + sess.trackList.length + " tracks…");
  let frag = document.createDocumentFragment ? document.createDocumentFragment() : null, held = 0; // the vm harness's document has no fragments: its rows go straight in
  for (const e of sess.trackList) {
    if (held >= 24) {
      if (frag) list.appendChild(frag);
      held = 0;
      if (!(await breathe()) || S.nsfSess !== sess) return false;
    }
    held++;
    const {n, title} = e;
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.st = "queued";
    const lbl = document.createElement("input"); // editable: type the real name once you recognize the tune
    lbl.type = "text";
    lbl.className = "rname";
    lbl.value = title || ("track-" + String(n).padStart(2, "0"));
    lbl.setAttribute("aria-label", "Track name");
    if (PLAYER) { lbl.readOnly = true; lbl.tabIndex = -1; lbl.addEventListener("click", () => impRowToggle(row)); } // a listener's row: a tap opens its details, no keyboard
    lbl.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); lbl.blur(); } });
    lbl.addEventListener("change", () => { if (S.nsfSess === sess) impRename(n); });
    const st = document.createElement("span");
    st.className = "st";
    st.textContent = "—";
    st.addEventListener("click", () => { if (st.title) setInfo("ⓘ " + st.title.split("\n").join(" · ")); }); // touch has no tooltip: a tap shows the warnings in the footer
    // a phone's row is one line — name + this icon; the details, ↻ and open fold under … (Josh, iPhone, 2026-11-28)
    const ic = document.createElement("span");
    ic.className = "ic";
    ic.textContent = "·";
    ic.setAttribute("aria-hidden", "true");
    const more = document.createElement("button");
    more.className = "more";
    more.type = "button";
    more.textContent = "…";
    more.setAttribute("aria-label", "Details, re-capture and open");
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => impRowToggle(row));
    row.impMore = more;
    const cap = document.createElement("button");
    cap.className = "rcap";
    cap.textContent = "capture";
    cap.addEventListener("click", () => { if (S.nsfSess === sess) captureJobStart([n], impStatus); }); // one row = a one-item job; a held album's row (impKeep) is no longer the session
    const open = document.createElement("button");
    open.className = "ropen";
    open.style.display = "none";
    open.textContent = "open";
    open.addEventListener("click", () => { // key pinned at capture time — slug edits later don't orphan it
      const k = sess.rows[n] && sess.rows[n].key; // the row's own session: a held album's row (impKeep) outlives S.nsfSess
      if (!k) return;
      stop();
      openDraft(k);
    });
    row.append(lbl, ic, more, st, cap, open);
    (frag || list).appendChild(row);
    // a row of a non-first file carries that file (parsed, bytes, name) so
    // capture and chip audio run it, not the album's; first-file rows leave
    // parsed/bytes null and fall through to S.nsfSess.nsf/.bytes as always
    const extra = e.file ? fileSet[e.file] : null;
    S.nsfSess.rows[n] = {el: row, ic, more, name: lbl, st, open, cap, slot: e.slot != null ? e.slot : n, file: e.file || 0, srcName: extra ? extra.name : null,
      parsed: set ? set[n - 1].parsed : extra ? extra.parsed : null, bytes: set ? set[n - 1].bytes : extra ? extra.bytes : null};
  }
  if (frag) list.appendChild(frag);
  all.textContent = "Capture all"; // fresh import, fresh verb
  all.disabled = false;
  const slotsOf = fileSet && fileSet.length > 1 ? fileSet.map(f => f.name + " (" + f.parsed.songs + ")").join(" + ") : nsf.songs + " NSF slots";
  if (PLAYER && !(m3uList && m3uList.length && strays.size)) {} // the import screen says it all; only a playlist naming files that are not there is worth a line
  else if (m3uList && m3uList.length) setInfo(S.nsfSess.trackList.length + " songs listed from the playlist (of " + slotsOf + ") — names loaded." +
    (strays.size ? " ⚠ the playlist also names " + [...strays].join(", ") + ", not among the picked files — those lines were skipped (pick that file too to import its songs)." : ""));
  else if (fileSet && fileSet.length > 1) setInfo(fileSet.length + " " + CHIPS[kind].label + " files, no playlist: every slot of each is listed on its own (" + slotsOf + ").");
  const sheet = document.getElementById("importsheet");
  sheet.classList.add("on");
  requestAnimationFrame(() => {
    const w = sheet.offsetWidth;
    sheet.style.left = Math.max(6, (songRegionRight() - w) / 2) + "px";
    sheet.style.top = "56px";
  });
  // a timer-driven GBS runs PLAY at up to 4 kHz: same seconds, a longer emulation
  const libNames = set ? [...new Set(set.flatMap(f => f.parsed.libs || []))] : [];
  const missingLibs = libNames.filter(n => !(S.nsfSess.libs && M.libLookup && M.libLookup(S.nsfSess.libs, n)));
  const pace = kind === "gbs" ? (nsf.timerMode ? " · " + sysWord("gb.long") + ", timer " + Math.round(nsf.playRateHz) + " Hz" : " · " + sysWord("gb.long")) : kind === "spc" ? " · " + sysWord("snes.full") + " (synth voices; no console audio yet)" : kind === "vgm" ? " · " + sysWord("genesis.long") + " (synth voices; no console audio yet)" : kind === "psf" ? " · " + sysWord("ps1.long") + " (synth voices; no console audio yet)" + (missingLibs.length ? " — ⚠ pick the library file too: " + missingLibs.join(", ") : "") : kind === "psf2" ? " · " + sysWord("ps2.long") + " (synth voices; no console audio yet)" + (missingLibs.length ? " — ⚠ pick the library file too: " + missingLibs.join(", ") : "") : kind === "usf" ? " · " + sysWord("n64.long") + " (synth voices; no console audio yet)" + (missingLibs.length ? " — ⚠ pick the library file too: " + missingLibs.join(", ") : "") : "";
  { const b = document.getElementById("impcommit"); b.textContent = publishLabel("kept tracks"); b.disabled = !publishDest(); }
  impStatus((fileSet && fileSet.length > 1 ? fileSet.reduce((a, f) => a + f.parsed.songs, 0) + " tracks in " + fileSet.length + " files" : nsf.songs + " tracks") + pace + (PLAYER ? "" : " — Capture all, audition, then publish the keepers."));
  return true;
}
// The queue moves on while he is still in the album that just finished (Josh, iPhone, 2026-11-28: the sheet jumped
// to the next album under his finger). Browsing = the sheet is up and a row is open, or the list was touched or
// scrolled in the last 20 s. Then impKeep moves that album's rows into #impkeep, shown in the list's place under a
// bar that names it, and the next album builds its rows in the hidden #implist; the album list (impQueuePaint)
// shows its progress. "Now importing" on the bar, Close, or a new pick drops the held rows.
export function impBrowsing() {
  const sheet = document.getElementById("importsheet"), list = document.getElementById("implist");
  if (!sheet.classList.contains("on") || !list.querySelector(".row")) return false;
  return !!list.querySelector(".row.open") || Date.now() - S.impTouchAt < 20000;
}
export function impKeep(label) {
  if (document.getElementById("impkeep")) return; // already holding an earlier album: he is still in it
  const list = document.getElementById("implist");
  const keep = document.createElement("div");
  keep.id = "impkeep";
  const bar = document.createElement("div"); bar.className = "keepbar";
  const nm = document.createElement("span"); nm.className = "kn"; nm.textContent = label + " — imported";
  const go = document.createElement("button"); go.type = "button"; go.textContent = "Now importing ›";
  go.addEventListener("click", impKeepDrop);
  bar.append(nm, go);
  keep.append(bar, ...list.children);
  for (const inp of keep.querySelectorAll(".rname")) inp.readOnly = true; // its session is over: no rename
  list.before(keep);
  document.getElementById("importsheet").classList.add("keeping");
}
export function impSheetClose() { // Close: the sheet goes, the queue and its captures run on; a held album is let go
  if (PLAYER && impRunning()) return; // the player's import screen leaves by Stop import or Done, nothing else
  document.getElementById("importsheet").classList.remove("on");
  impModal(false);
  impKeepDrop();
}
export function impKeepDrop() {
  const keep = document.getElementById("impkeep");
  if (keep) keep.remove();
  document.getElementById("importsheet").classList.remove("keeping");
}
export function impRowToggle(row) {
  const on = row.classList.toggle("open");
  if (row.impMore) row.impMore.setAttribute("aria-expanded", on ? "true" : "false");
}
// a row's one-glance state: the icon a phone shows (data-st drives its colour and the spinner)
// A captured row's words when its notes keep the console's own timing: why they do.
export function impTimingWords(cap) { return cap.snapped ? "" : cap.tempoShifts ? " · raw timing (tempo shifts)" : " · raw timing (no clear beat)"; }
export function impRowState(row, st, icon) {
  if (row.el) row.el.dataset.st = st;
  if (row.ic) row.ic.textContent = icon;
}
export function openNsfImport(bytes, name, m3uList) { return openChipImport("nsf", bytes, name, m3uList); }
// One track, in two halves (docs/plans/2026-11-29-capture-worker.md 2.1). impCaptureRun is the work that needs
// no name: the emulation, the MIDI, its parse and the draft's tracks. impCaptureCommit names the song and stores
// it. Both hand the thread back between their blocks (yieldTask), so a tap on the sheet lands between two of
// them rather than after all of them.
export async function impCapture(n, api, i) { // api/i: the capture job and this track's item, when run as one
  if (!S.nsfSess) return;
  const sess = S.nsfSess;
  const item = patch => { if (api) api.update(i, patch); };
  const perf = S.impPerf = impPerfOn() ? {} : null, began = performance.now();
  try {
    const res = await impCaptureRun(sess, n, api, i);
    if (!res) return;
    await impCaptureCommit(sess, n, res, api, i);
    return true;
  } catch (err) {
    const row = sess.rows[n];
    const cancelled = /cancelled/.test(err.message);
    row.st.textContent = cancelled ? "cancelled" : "failed: " + err.message;
    impRowState(row, cancelled ? "cancelled" : "failed", cancelled ? "–" : "✗");
    item({st: cancelled ? "cancelled" : "failed", msg: cancelled ? "" : err.message});
  } finally {
    if (perf) { impPerfLine(impTrackLabel((sess.trackList || []).find(e => e.n === n)), perf, performance.now() - began); if (S.impPerf === perf) S.impPerf = null; }
  }
  return false;
}
// A capture's parsed .mid as the draft stores its tracks (impCaptureRun; the seam re-read, seamReread)
export function impDraftTracks(parsed) {
  return parsed.tracks.map(tr => ({name: tr.name,
    ...(tr.offset ? {offset: tr.offset} : {}), // tools/sounding.mjs: the roll shows the sounding pitch — carried through so a tap keeps sounding right, and so commitImports' re-serialized .mid keeps it
    ...(tr.midiPan !== undefined ? {midiPan: tr.midiPan} : {}), // CC10 — the capture's own channel pan (open-items.md "FORMATS AUDIT" #1: commitImports used to drop this)
    ...(tr.kit ? {kit: true} : {}),
    ...(tr.kitFrom ? {kitFrom: tr.kitFrom} : {}), // the capture's kitmap: GM key -> the game's captured key // the capture's "kit:1" marker: a kit group ("ch 8 prog 7") keeps channel 10 whatever its name
    ...(tr.inst != null ? {inst: tr.inst} : {}), // the capture's instrument mark (inst:<n>): what PS1 / PS2 automatic groups read
    ...ctlCopy(tr), // bend, CC7/11/64/1/91, pan events, programs (capture audit §3: the publish re-encode used to drop them)
    notes: tr.notes.map(nt => {
      const o = {t: nt.t, d: nt.d, p: nt.p, v: nt.v};
      if (nt.ch !== undefined) o.ch = nt.ch; // noise rides ch 9 — dropping it made drums play as pitched tones
      if (nt.duty !== undefined) o.duty = nt.duty; // chip timbre (per-note duty) survives
      if (nt.ve !== undefined) o.ve = nt.ve; // decay target survives
      if (nt.env) o.env = nt.env.map(q => ({...q})); // volume shape survives
      if (nt.duties) o.duties = nt.duties.map(q => ({...q})); // duty changes inside the note survive
      if (nt.lg) o.lg = 1; // glide link (CC84): plays on from the note before it
      return o;
    })}));
}
// → {cap, parsed, tracks, secs, tagged, slug}, or null for a silent slot (the row already says so)
export async function impCaptureRun(sess, n, api, i) {
  const slug = slugify(document.getElementById("impslug").value) || "import";
  sess.slug = slug; // the job's Open/↻ find this session by slug
  const item = patch => { if (api) api.update(i, patch); };
  let secs = Math.max(10, Math.min(300, +document.getElementById("impsecs").value || 75));
  // the playlist knows each track's length: size the capture to it (a 10s
  // jingle should not produce a 300s draft), and skip the 300s no-loop
  // retry for known-short jingles — they are through-composed by nature
  const meta = (sess.trackList || []).find(e => e.n === n);
  const isJingle = meta && meta.len && meta.len <= 22;
  const tagged = !!CHIPS[sess.chip || "nsf"].tagged;
  if (meta && meta.len) secs = tagged ? Math.max(12, Math.min(300, Math.ceil(meta.len + 1))) : Math.max(12, Math.min(300, Math.ceil(meta.len * 2.5 + 4)));
  const row = sess.rows[n];
  const slot = row.slot != null ? row.slot : n; // the song index inside the row's own chip file (impRowId: the row id is offset + slot)
  // a row of a set's non-first file: its own archive path (chipExtraVault),
  // fixed here because the slug is typed before capture, not at listing
  row.vault = row.file ? chipExtraVault(chipVaultMeta(slug, sess.chip), row.srcName) : null;
  row.st.textContent = "capturing…";
  impRowState(row, "running", "");
  row.open.style.display = "none";
  item({st: "running", pct: 0, msg: "capturing…"});
  await new Promise(r => setTimeout(r)); // let the label paint before the CPU burn
  // progress goes to the row (the panel may be hidden — it still exists) and
  // to the job (the ⏳ list, the mirror a reload reads); ✕ on the job aborts
  // at the next tick, inside the emulation
  // The emulators report progress every slice (a thousand times a song): the row and the job change only when
  // the whole percent does, so the sheet repaints a hundred times a song, not a thousand.
  const tick = (label) => {
    let shown = -1;
    return p => {
      if (api && api.aborted) throw new Error("cancelled");
      if (p === "scan") { row.st.textContent = label + "detecting loop…"; item({msg: label + "detecting loop…"}); return; }
      const whole = Math.round(p * 100);
      if (whole === shown) return;
      shown = whole;
      row.st.textContent = label + "capturing… " + whole + "%"; item({pct: p, msg: label + "capturing…"});
    };
  };
  const pct = tick("");
  {
    const own = CHIPS[sess.chip || "nsf"].capture; // a sequence reader (PSF) writes its MIDI itself
    const stated = meta && meta.len || 0; // the playlist's length for this song: the capture's ceiling (captureChipTrack)
    // the worker first (src/import/capwork.js: the page's thread stays free); null = it cannot start, so inline as before
    const capOne = async (s, prog) => {
      const w = await capWorkerCapture(sess, {bytes: row.bytes || sess.bytes, fileName: row.parsed && row.parsed.fileName || "", slot, secs: s, stated}, prog, () => !!(api && api.aborted));
      if (w) { if (S.impPerf && w.timing) for (const [k, ms] of Object.entries(w.timing)) S.impPerf[k === "total" ? "worker" : k] = (S.impPerf[k === "total" ? "worker" : k] || 0) + ms; return w.cap; }
      return own ? own(sess.M, row.parsed, s, prog, sess) : captureChipTrack(sess.chip, sess.M, row.parsed || sess.nsf, slot, s, prog, stated);
    };
    let cap = await capOne(secs, pct);
    // the detector needs intro + TWO full passes in frame — a 35s loop with an
    // intro already busts 75s. No loop found? ONE retry straight at the 300s
    // ceiling (a doubling ladder just re-emulates the same song extra times)
    if (cap && !cap.looped && secs < 300 && !isJingle && !tagged && !own) {
      secs = 300;
      cap = await capOne(secs, tick("no loop — 300s: "));
    }
    if (!cap) { row.st.textContent = "silent — nothing to keep"; impRowState(row, "silent", "–"); item({st: "silent", msg: "silent"}); return null; }
    await yieldTask();
    const parsed = impStage("parse", () => parseMidi(cap.bytes.buffer, {trust: true})); // our own bytes: the corrupt-file guards (8-bar notes, 32-bar tacets) must not cut real music
    await yieldTask();
    const tracks = impStage("draft", () => impDraftTracks(parsed));
    await yieldTask();
    return {cap, parsed, tracks, secs, tagged, slug};
  }
}
// Names the song and stores it. The name is read HERE, after the capture: a title typed while the song was
// capturing is the one it is saved under. A yield sits between the draft, the annotations + chip files, and the
// row; after one, the row's key is read again (a rename in that gap moved the draft — impRename).
export async function impCaptureCommit(sess, n, res, api, i) {
  const {cap, parsed, tracks, secs, tagged, slug} = res;
  const item = patch => { if (api) api.update(i, patch); };
  const row = sess.rows[n];
  const slot = row.slot != null ? row.slot : n;
  {
    let raw = row.name.value.trim() || "track-" + String(n).padStart(2, "0");
    let base = slugify(raw) || "track-" + String(n).padStart(2, "0");
    // two rows of THIS import with one title are two songs, not a mistake:
    // real rips name many different pieces alike (Ocarina of Time has 20
    // "Hyrule Field"s, Banjo-Kazooie 18 "Gruntilda's Lair"s). The old guard
    // failed the second one "name taken" and it was silently missing from
    // the album (49 songs across three games — docs/release-sweep-2026-09-29.md).
    // Number them instead: "Hyrule Field", "Hyrule Field (2)", …, by row
    // order, so a re-import names them the same way. A draft left by an
    // earlier import of the same album is still simply overwritten — that's
    // what re-importing means (Josh 2026-08-16).
    const dir = impDirFor(sess.chip) + slug + "/";
    const taken = k => sess.rows.some((r, j) => r && j !== n && r.key === k);
    if (taken(dir + base + ".mid")) {
      let i = 2;
      while (taken(dir + base + "-" + i + ".mid")) i++;
      base = base + "-" + i; raw = raw + " (" + i + ")";
    }
    const key = dir + base + ".mid";
    row.key = key;
    songLS.removeItem("ff1roll-notes-" + key); // stale loop note dies with the old capture
    // order: the row's place in the album as listed (file/tag numbers, the playlist, the slots) — the Retro Player's
    // library lists a local album by it; the key alone is the title, i.e. A–Z (Josh #1257)
    const order = (sess.trackList || []).findIndex(e => e.n === n) + 1;
    // src: the file the song came from — a re-import of that file skips its capture (impHaveSkip)
    const userMark = draftEffectUserOf(key); // his own Song / Effect mark outlives a re-import of the same file (#1630 §3.6)
    const userComposer = draftComposerUserOf(key); // and so does his own composer text (Composer…, plan §4.5)
    impStage("write", () => draftWrite(key, {
      savedStamp: 0, dirty: true, title: raw, capture: true, notesRev: NOTES_REV, ...(order > 0 ? {order} : {}), effect: effectStub(effectOf(impEffectFacts(sess, n, raw, cap.looped || !!cap.loopAnchor, cap.secs))), ...(userMark != null ? {effectUser: userMark} : {}), ...(impSrcName(sess, n) ? {src: impSrcName(sess, n)} : {}), ...(sess.zipName ? {zip: sess.zipName} : {}), ...impAlbumStub(slug), ...(IMP_READ_AGAIN[sess.chip] ? {readRev: IMP_READ_REV} : {}), ...impCreditStub(sess, n), ...(userComposer != null ? {composerUser: userComposer} : {}), ppq: parsed.ppq, timesig: parsed.timesig || [4, 4], // capture: read-only wherever its folder sits
      tempos: parsed.tempos,
      tracks}));
    await yieldTask();
    impStage("store", () => { // capture-time annotations: the hardware loop point (same rule as the FF1
      // dumps) and, for sequence chips with no sound of their own, a soft voice
      // for pad tracks — every note 8+ quarters long, a handful of them — so a
      // held chord hums on a sine instead of buzzing on a saw (Josh, FF7 "You
      // Can Hear the Cry of the Planet": three detuned D2 drones, 2026-09-27)
      const anns = [];
      if (cap.loopAnchor) anns.push({b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], b2: null, q2: null, text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]});
      if (!CHIPS[sess.chip || "nsf"].render) parsed.tracks.forEach((tr, ti) => {
        if (tr.notes.length && tr.notes.length <= 6 && tr.notes.every(x => x.d >= parsed.ppq * 8) && !tr.notes.some(x => x.ch === 9))
          anns.push({b1: 1, q1: 1, b2: null, q2: null, text: "track: tr" + (ti + 1) + " voice=sine"});
      });
      if (anns.length) songLS.setItem("ff1roll-notes-" + row.key, JSON.stringify(anns)); // row.key: where the draft is NOW
    row.secs = cap.secs; // chip-audio render length for this track
    if (chip.key === row.key) { chip.key = null; updateChipBtn(); } // re-capture invalidates rendered audio
    // NSF bytes + track number persist on this device so chip audio outlives
    // the session (never the repo — *.nsf is gitignored ROM music).
    // A one-file album's bytes go in with the session's first track only: idbNsfPutNow keeps the record's bytes
    // when handed none, and re-sending the whole file with every track was a full copy of it each time.
    const first = sess.bytesStored !== slug, len = (((sess.trackList || []).find(e => e.n === n)) || {}).len, said = len && !cap.looped && !cap.loopAnchor ? {stated: len} : {}; // stated: how long the file says it is, for import-check.js (a song cut short); a song that loops ends where its loop is found, so its file's word says nothing
    if (row.vault) idbNsfPut(slug, null, {[base]: {n: slot, secs: cap.secs, ...said, vault: row.vault, bytes: row.bytes}}, sess.chip); // a non-first file's track: its file rides in its entry, the album's record bytes stay the first file's
    else if (sess.bytes) { sess.bytesStored = slug; idbNsfPut(slug, first ? sess.bytes : null, {[base]: {n: slot, secs: cap.secs, ...said}}, sess.chip); }
    else if (row.bytes && CHIPS[sess.chip || "nsf"].keepBytes) idbNsfPut(slug, null, {[base]: {n: 1, secs: cap.secs, ...said, bytes: row.bytes}}, sess.chip); // a per-file set with a renderer: the track's own file rides in its entry (64 KB an .spc)
    if (sess.libs && Object.keys(sess.libs).length && sess.libsStored !== slug) { // the set's shared library, once: chip audio after a reload needs it too
      const libs = {}; for (const [k, f] of Object.entries(sess.libs)) libs[k] = f.bytes;
      sess.libsStored = slug;
      idbNsfPut(slug, null, {}, sess.chip, libs);
    }
    });
    await yieldTask();
    // the song is in only once its notes are: the stub above is written at once, the notes and the chip file ride the
    // IndexedDB queue. Marked done before they landed, a phone that closed the app mid-import kept stubs with no
    // notes and the resume skipped them as imported — Mega Man 2, Mega Man V, Zelda, 92 of Majora's Mask, all empty
    if (draftInIdb(row.key)) {
      const has = await idbDraftHas(row.key);
      if (has === false) throw new Error("its notes could not be stored on this device");
      if (has && S.impNotes) S.impNotes.add(row.key);
    }
    // …and its stub and loop note: in the Player's song store they are queued, and a song marked done must have landed
    if (!(await songLS.flush())) throw new Error("its entry in the song list could not be saved on this device");
    row.st.textContent = "✓ saved · " + cap.secs.toFixed(1) + "s · " + (cap.tempoMap ? cap.tempoMap[0] + "→" + cap.tempoMap[cap.tempoMap.length - 1] : cap.bpm) + "bpm · " +
                         (cap.looped ? "loop" : tagged ? "tagged length" : "no loop ≤" + secs + "s") +
                         impTimingWords(cap) +
                         (cap.warnings && cap.warnings.length ? " · " + cap.warnings.length + " warning" + (cap.warnings.length === 1 ? "" : "s") + (PLAYER ? "" : " (tap to read)") : ""); // the player shows no capture words at all: nothing there to tap // "1 note" read as one musical note (Josh, 2026-09-27)
    if (cap.warnings && cap.warnings.length) { row.st.title = cap.warnings.join("\n"); console.log("[import] " + raw + ":\n" + cap.warnings.join("\n")); }
    impRowState(row, cap.warnings && cap.warnings.length ? "warn" : "done", cap.warnings && cap.warnings.length ? "⚠ " + cap.warnings.length : "✓");
    row.open.style.display = "";
    row.cap.textContent = "↻"; // captured: tapping again re-runs and overwrites this draft
    row.cap.setAttribute("aria-label", "Re-capture this track");
    item({st: "done", pct: 1, msg: "", key: row.key});
  }
}
// skip: Map track number -> {st, key, msg}: how an earlier, interrupted run of this album ended that song (impResumePlan;
// a bare key string = done). Those songs are listed as they ended and not captured again; a done row holds its key,
// so a same-named song later in the album still numbers itself as it did the first time ("Hyrule Field (2)").
export function captureJobStart(ns, statusFn, skip) { // ns: track numbers to capture, in order
  if (!S.nsfSess) return null;
  const live = jobsFind("capture", null, true);
  if (live) { statusFn && statusFn("a capture is running: " + live.title + " " + jobProgress(live) + " — tap ⏳"); return null; }
  const slug = slugify(document.getElementById("impslug").value) || "import";
  S.nsfSess.slug = slug;
  const sess = S.nsfSess, list = sess.trackList || [];
  const ended = n => { const s = skip && skip.get(n); return typeof s === "string" ? {st: "done", key: s} : s || null; };
  const items = ns.map(n => ({label: impTrackLabel(list.find(e => e.n === n)) || ("track " + n), ...(ended(n) || {})}));
  if (skip) for (const n of skip.keys()) {
    const row = sess.rows[n], e = ended(n);
    if (!row) continue;
    if (e.st === "done") { row.key = e.key; row.st.textContent = "✓ saved"; impRowState(row, "done", "✓"); row.open.style.display = ""; }
    else if (e.st === "silent") { row.st.textContent = "silent — nothing to keep"; impRowState(row, "silent", "–"); }
    else { row.st.textContent = "failed: " + (e.msg || "failed"); impRowState(row, "failed", "✗"); }
  }
  return jobStart("capture", slugTitle(slug), items, async api => { try { await captureJobRun(api); } finally { capWorkerStop(); } }, {slug, ns, chip: sess.chip || "nsf", ...(sess.impSrc || {})}); // the job's capture worker ends with it (capwork.js)
  async function captureJobRun(api) {
    let saved = 0;
    for (let i = 0; i < ns.length; i++) {
      if (skip && skip.has(ns[i])) { if (ended(ns[i]).st === "done") saved++; continue; }
      if (api.aborted) { for (let j = i; j < ns.length; j++) api.update(j, {st: "cancelled"}); api.cancel(); return; }
      statusFn && statusFn("capturing " + (i + 1) + "/" + ns.length + "…" + (PLAYER ? "" : " (close this panel any time — ⏳ in the footer keeps the progress)")); // the player has no footer
      await impProgStart(api.job.src, api.job.album, ns[i]);
      if (await impCapture(ns[i], api, i)) saved++;
      impProgEnd(api.job.src, api.job.album, ns[i], api.job.items[i]);
      if (api.aborted && api.job.items[i].st !== "done") { for (let j = i + 1; j < ns.length; j++) api.update(j, {st: "cancelled"}); api.cancel(); return; }
    }
    api.note(saved + " saved");
    statusFn && statusFn(saved + " track" + (saved === 1 ? "" : "s") + " saved as local drafts — folder \"" + slugTitle(slug) + "\" in Open. Re-capturing overwrites them.");
  } // impSrc above: {src, album} — which kept pick and which of its albums (impQueueRun)
}
// One commit for many files: blobs -> tree -> commit -> ref (Git Data API).
// The per-file Contents API made a commit (and a Pages build) per song —
// Josh's 46-file import took minutes and errored 30 Pages builds.
export async function batchCommit(which, files, message, h, status) {
  if (folderActive()) { // the batch is just files: write each one
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      status("writing " + (i + 1) + "/" + files.length + ": " + f.path.split("/").pop() + "…");
      if (f.b64 !== undefined) {
        const bin = atob(f.b64);
        const bytes = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
        await folderWrite(f.path, bytes);
      } else await folderWrite(f.path, f.text);
    }
    return;
  }
  const api = "https://api.github.com/repos/" + repoName(which);
  const attempt = async () => {
    const refR = await fetch(api + "/git/ref/heads/main", {headers: h, cache: "no-store"});
    if (!refR.ok) throw apiError(which, refR, "ref");
    const baseSha = (await refR.json()).object.sha;
    const baseC = await (await fetch(api + "/git/commits/" + baseSha, {headers: h})).json();
    const tree = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      status("packing " + (i + 1) + "/" + files.length + ": " + f.path.split("/").pop() + "…");
      const br = await fetch(api + "/git/blobs", {method: "POST", headers: h,
        body: JSON.stringify(f.b64 !== undefined ? {content: f.b64, encoding: "base64"}
                                                 : {content: f.text, encoding: "utf-8"})});
      if (!br.ok) throw apiError(which, br, "blob " + f.path);
      tree.push({path: f.path, mode: "100644", type: "blob", sha: (await br.json()).sha});
    }
    status("committing " + files.length + " files in one commit…");
    const tr = await fetch(api + "/git/trees", {method: "POST", headers: h,
      body: JSON.stringify({base_tree: baseC.tree.sha, tree})});
    if (!tr.ok) throw apiError(which, tr, "tree");
    const cr = await fetch(api + "/git/commits", {method: "POST", headers: h,
      body: JSON.stringify({message, tree: (await tr.json()).sha, parents: [baseSha]})});
    if (!cr.ok) throw apiError(which, cr, "commit");
    const newSha = (await cr.json()).sha;
    const ur = await fetch(api + "/git/refs/heads/main", {method: "PATCH", headers: h,
      body: JSON.stringify({sha: newSha, force: false})});
    return {ok: ur.ok, retry: !ur.ok && (ur.status === 409 || ur.status === 422), r: ur};
  };
  let a = await attempt();
  if (!a.ok && a.retry) a = await attempt(); // someone pushed mid-flight: rebuild on the new tip
  if (!a.ok) throw apiError(which, a.r, "ref update");
}
export async function commitImports(status, keys) { // ONE commit for the whole batch
  keys = keys || importDraftKeys();
  if (!keys.length) { status("No import drafts to commit."); return; }
  const token = writeToken();
  if (!token) { status("No GitHub token stored yet — add one in File → Settings."); return; }
  const h = ghHeaders(token);
  try {
    const titles = {}, songFiles = [], analysisFiles = [], bridges = [];
    for (const key of keys) {
      const d = await draftRead(key);
      if (!d) throw new Error("draft missing on this device: " + key);
      const base = key.split("/").pop().replace(/\.mid$/, "");
      titles[key] = impDisplayTitle(d, base);
      songFiles.push({path: key,
        b64: midiBase64(writeMidi({ppq: d.ppq, timesig: d.timesig, ...(d.source ? {source: d.source} : {}), tempos: d.tempos, tracks: d.tracks}))});
      // P4 (docs/annotations-v2.md): stash the origin regardless of whether
      // this commit writes a .rollnotes.json below (no local notes yet) —
      // publishSong's originFor falls back to this for the song's first
      // EVER annotations publish, whenever that happens.
      const importOrigin = {kind: "import", at: new Date().toISOString()};
      setOrigin(key, importOrigin);
      let local = [];
      try { local = LINK_SONGS ? [] : JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]"); } catch (err) { /* none */ }
      if (local.length) {
        const stamp = Date.now();
        const content = serializeNotesList(local, 4, base, stamp, importOrigin);
        analysisFiles.push({path: key.replace(/\.mid$/, "") + ".rollnotes.json", text: content});
        bridges.push({key, stamp, content});
      }
    }
    const slugs = [...new Set(keys.map(k => k.split("/")[2]))];
    for (const slug of slugs) {
      const overrides = {}; // only names the filename can't spell need album.json
      for (const k of keys) {
        const base = k.split("/").pop().replace(/\.mid$/, "");
        if (k.split("/")[2] === slug && titles[k] !== titleCaseSlug(base)) overrides[base] = titles[k];
      }
      const rec = await idbNsfGet(slug);
      const nsfTracks = {};
      if (rec && rec.tracks) for (const k of keys) {
        const base = k.split("/").pop().replace(/\.mid$/, "");
        const t = rec.tracks[base];
        if (k.split("/")[2] === slug && t !== undefined) nsfTracks[base] = typeof t === "object" && t && t.bytes ? {n: t.n, secs: t.secs, ...(t.vault ? {vault: t.vault} : {})} : t; // the file itself never enters album.json; a non-first file's track keeps its own archive path
      }
      const chipKind = (rec && rec.chip) || "nsf";
      const perFile = !!(CHIPS[chipKind] && CHIPS[chipKind].perFile);
      const trackFiles = perFile && rec && rec.tracks ? Object.entries(rec.tracks).filter(([b, t]) => nsfTracks[b] && t && t.bytes) : [];
      const dir = keys.find(k => k.split("/")[2] === slug).replace(/\/[^/]+\.mid$/, "");
      const libFiles = rec && rec.libs ? Object.entries(rec.libs).map(([name, bytes]) => ({name, file: slugify(name.replace(/\.[a-z0-9]+$/i, "")) + (name.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase(), bytes})) : [];
      songFiles.push(await computeImportAlbumJson(slug, h, overrides, nsfTracks, chipKind, dir, libFiles.map(l => ({name: l.name, file: l.file}))));
      // the archive: every file this batch's chip audio reads, at the path the
      // reader fetches (chipVaultMeta / chipVaultFile / nsf.tracks[].vault —
      // console folder + slug since the 2026-09-29 reorganization; these
      // uploads went to the archive ROOT until 2026-10-04, where no reader
      // looked). Check-before-PUT: a second publish of the album skips what is
      // there; one list, one loop, so a set's second chip file and a per-file
      // set's tracks and a library all take the same road. Folder mode: the
      // chip files stay in this device's IndexedDB.
      const vmeta = chipVaultMeta(slug, chipKind), uploads = [];
      const upload = (file, bytes, label) => { if (file && bytes && !uploads.some(u => u.file === file)) uploads.push({file, bytes, label}); };
      if (rec && rec.bytes) upload(vmeta.vault, rec.bytes, CHIPS[chipKind].label);
      for (const [b, t] of trackFiles) upload(chipVaultFile(vmeta, b), t.bytes, CHIPS[chipKind].label + " " + b);
      if (rec && rec.tracks) for (const [b, t] of Object.entries(rec.tracks)) if (nsfTracks[b] && t && t.vault) upload(t.vault, t.bytes, CHIPS[chipKind].label + " " + t.vault.split("/").pop());
      for (const l of libFiles) upload(vmeta.vault + l.file, l.bytes, "the set's library " + l.file + " (" + Math.round(l.bytes.length / 1024) + " KB)");
      if (uploads.length && !folderActive() && !cfg().nsfRepo) status("No game files & instruments repo in Settings → GitHub — the game files stay on this device (the game's own sound here; synth voices elsewhere). Settings → GitHub → create mine sets one up.");
      if (uploads.length && !folderActive() && cfg().nsfRepo) {
        let up = 0, failed = 0;
        for (const u of uploads) {
          try {
            const chk = await fetch(nsfURL(u.file) + "?t=" + Date.now(), {cache: "no-cache"});
            if (chk.ok) continue;
            status("Uploading " + u.label + " to the archive (" + (++up) + "/" + uploads.length + ")…");
            const put = await fetch(repoApi("nsf") + u.file, {method: "PUT", headers: h, body: JSON.stringify({
              message: CHIPS[chipKind].label + " for " + slug + " (chip audio)", branch: "main",
              content: midiBase64(u.bytes instanceof Uint8Array ? u.bytes : new Uint8Array(u.bytes))})});
            if (!put.ok) throw new Error("HTTP " + put.status);
          } catch (err) { failed++; status("⚠ " + u.label + " upload failed (" + err.message + ") — chip audio for it stays device-local"); }
        }
        if (failed > 1) status("⚠ " + failed + " archive uploads failed — chip audio for those stays device-local");
      }
      for (const d of Object.keys(albumMetaCache)) if (d.endsWith("/" + slug)) delete albumMetaCache[d];
    }
    let manifestNow = null; // the manifest as this publish writes it: the dropdown applies it directly (Pages serves the old one for a minute)
    if (!folderActive()) { // manifest: GET repo truth, apply the same mutation updateManifest would
      // (the folder has no manifest — initCatalog rescans it)
      const mg = await fetch(repoApi("songs") + "albums/manifest.json?ref=main", {headers: h, cache: "no-store"});
      if (!mg.ok) throw apiError("songs", mg, "manifest GET");
      const albums = JSON.parse(decodeURIComponent(escape(atob((await mg.json()).content.replace(/\n/g, "")))));
      manifestNow = albums;
      for (const k of keys) {
        manifestPlace(albums, null, k);
        const album = albums.find(a => a.title === albumTitleFor(k));
        const entry = album && album.songs.find(x => x.path === k);
        if (entry && titles[k]) entry.title = titles[k];
      }
      for (const a of albums) a.songs.sort((x, y) => x.title.localeCompare(y.title));
      songFiles.push({path: "albums/manifest.json", text: JSON.stringify(albums, null, 1) + "\n"});
    }
    const msg = "Import " + slugs.join(", ") + ": " + keys.length + " song" +
                (keys.length === 1 ? "" : "s") + " from Night Roll";
    if (repoName("songs") === repoName("analysis")) {
      await batchCommit("songs", songFiles.concat(analysisFiles), msg, h, status);
    } else { // split repos: one commit each
      await batchCommit("songs", songFiles, msg, h, status);
      if (analysisFiles.length) await batchCommit("analysis", analysisFiles, msg + " (annotations)", h, status);
    }
    for (const b of bridges)
      localStorage.setItem("ff1roll-lastsync-" + b.key, JSON.stringify({t: b.stamp, text: b.content}));
    for (const key of keys) { // repo owns them now; drafts + note stashes retire
      songLS.removeItem(draftStoreKey(key));
      songLS.removeItem("ff1roll-notes-" + key);
      if (key === S.songKey && S.song) S.song.savedStamp = Date.now();
    }
    // the site serves the OLD manifest for about a minute after the commit, so
    // initCatalog alone brought back a list without the album just published
    // (Josh, 2026-09-27: "I published Final Fantasy V … I don't see it in Open";
    // FF4 'worked' only because he looked later). Apply what we wrote, on top.
    const applyNow = () => { if (manifestNow) for (const a of manifestNow) S.CATALOG[a.title] = a.songs.map(x => [x.title, x.path]); };
    applyNow();
    await initCatalog().catch(() => { /* Pages lag; dropdown refreshes next boot */ });
    applyNow();
    updateSongBtn();
    updateSyncBtn();
    status("Published " + keys.length + " track" + (keys.length === 1 ? "" : "s") +
           " in one commit ✓ (Pages takes ~1 min to serve them).");
  } catch (err) { status("Publish failed: " + err.message); }
}

// "Capture all" for the open album: the job, and the sheet's progress line + bar
// and the primary button's verb kept in step with it. Inside a queue
// (impQueueRun) the queue says Done once its last album is over.
// ---- A zip imported before (Josh #1415: all 58 zips picked again). Its key — name, size, and a hash of its first and
// last 64 KB, read without reading the rest — is kept with the album folders it made (localStorage, this device).
// The same zip again, with its albums still in the library, is listed "already in, skipped". A changed zip has another
// key: it replaces its album (impReplacePlan, Josh #1581). impHaveSkip is for every other re-import of an album.
export const IMP_ZIPS = "nr-imported-zips";
export function impZipHash(head, tail) { // FNV-1a over both ends, hex
  let h = 0x811c9dc5;
  for (const b of [head, tail]) for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
export async function impZipKey(name, file) { // file: a File/Blob, or bytes
  const size = file.size != null ? file.size : file.length, K = 65536;
  const part = async (a, b) => typeof file.subarray === "function" ? file.subarray(a, b) : new Uint8Array(await file.slice(a, b).arrayBuffer());
  const head = await part(0, Math.min(K, size)), tail = await part(Math.max(0, size - K), size);
  return String(name).split(/[\\/]/).pop().toLowerCase() + "|" + size + "|" + impZipHash(head, tail);
}
function impZipsRead() { try { return JSON.parse(songLS.getItem(IMP_ZIPS) || "{}") || {}; } catch (err) { return {}; } }
// part/of (review F5): which album of the zip this is, of how many — a zip of 5 games is known only once all 5 came
// in whole (stopped after game 1, the next pick imports games 2-5 again instead of "already in")
export function impZipRemember(key, dir, part, of) {
  if (!key || !dir || /\/$/.test(dir)) return;
  const all = impZipsRead(), e = all[key] || {}, dirs = new Set(e.dirs || []), parts = new Set(e.parts || []);
  dirs.add(dir);
  if (part != null) parts.add(part);
  all[key] = {dirs: [...dirs], at: Date.now(), ...(of > 1 ? {parts: [...parts], of} : {})};
  try { songLS.setItem(IMP_ZIPS, JSON.stringify(all)); } catch (err) { /* full: the zip imports again next time */ }
}
// ---- A changed zip of an album already here REPLACES it (Josh #1581: 38 zips rebuilt with corrected titles left the
// old, badly named songs beside the new ones) — in the Retro Player only: the DAW keeps every song (its captures carry
// his annotations). Review 2026-12-03 (app-player docs/plans/2026-12-02-easy-legal-import-review-0-3.md, R1-R8):
//  - the album is found by CONTENT, the files its songs came from (draft.src) — never by title or folder (both come
//    from the tags a rebuilt zip corrects), never by the zip's file name alone ("Archive.zip" is every zip Files
//    makes): the name only NOMINATES a folder (IMP_ZIPS #1415, draft.zip on each song #1581);
//  - a nominated folder is confirmed when at least half of its songs' files are in the new album AND at least half of
//    the new album's files are among them; a legacy folder (no song names any zip) needs over half both ways and 3
//    files whose names are not just a number ("01.spc", "track 07.vgm" are every game's song 1);
//  - one plan is one album and at most one folder (a game of a many-game zip replaces only its own songs; two
//    candidates = replace neither);
//  - old = the folder's songs from this zip (draft.zip), or untagged whose file is in the new album — never the whole
//    folder, never a song with annotations (notes / time signature / edits stay, and the song with them);
//  - nothing is deleted at replace time: the old stubs MOVE to a dated trash record, written before anything moves
//    (impTrash*). Undo on the finished screen puts them back; a launch finishes a move a crash cut short and purges
//    records older than 14 days — the only delete, notes in IndexedDB and the stored chip entry with it.
// Recent, the last song open, Up next (both orders) move to each song's successor: the new song from the same file,
// else at the same place in the album. A stopped or failed import moves nothing.
// On since the third pass (app-player docs/plans/2026-12-02-easy-legal-import-third-pass.md: FLAG ON). Still
// Player-only: impReplacePlan returns null without PLAYER, so the DAW never replaces. The hook below stays for tests.
const IMP_REPLACE_ON = true;
// the simulator's UI test (shell: -nrReplace, simulator builds only) and vm tests can also set it per run
const impReplaceOn = () => IMP_REPLACE_ON || (typeof window !== "undefined" && window.__NR_REPLACE_ON === true);
export const IMP_TRASH = "nr-imp-trash-", IMP_PLANS = "nr-imp-plans", IMP_TRASH_DAYS = 14, IMP_TRASH_SEEN = 3;
const IMP_NUMBERED = /^(?:track|song|tr|t)?[\s._-]*\d+$/i; // a file name that is only a number names no game
const impSrcId = s => String(s || "").toLowerCase();
const impSrcNamed = s => !IMP_NUMBERED.test(String(s).split("#")[0].split(/[\\/]/).pop().replace(/\.[^.]*$/, "").trim());
// Annotated = something he added (review F1): an edits record, or a notes record holding anything a capture did not
// write itself (its loop point "loop: b.q" and a pad track's "track: trN voice=sine", capture.js impStage "store").
// ff1roll-ts- counts only as "declared N/D" (model/rollnotes.js tsStashWrite: a meter he declared, night-roll#21): devices
// from before 2026-12-03 hold a plain "4/4" there for every song merely opened — a song he only played would never be
// replaced (the simulator's ReplaceAlbumUITests caught it). An unreadable record counts as his.
const IMP_CAPTURE_NOTE = /^(?:loop: \d+(?:\.\d+)*|track: tr\d+ voice=sine)$/;
export function impHasAnnotations(key) {
  try {
    if (localStorage.getItem("ff1roll-edits-" + key) != null) return true;
    if (/^declared \d+\/\d+$/.test(songLS.getItem("ff1roll-ts-" + key) || "")) return true;
    const raw = songLS.getItem("ff1roll-notes-" + key);
    if (raw == null) return false;
    const list = JSON.parse(raw);
    return !Array.isArray(list) || list.some(n => !n || !IMP_CAPTURE_NOTE.test(String(n.text || "").trim()));
  } catch (err) { return true; }
}
// One read of the library per import (S.impIdx): folder → its capture keys, each stub parsed once, when first asked.
// impIndexStale after an album wrote or moved songs: the key list is read again, those stubs parsed again. Outside an
// import every call reads afresh (nothing would tell a kept copy that the library changed).
export function impIndex() {
  const x = S.impIdx || {dirs: null, stubs: new Map()};
  if (S.impQueue && !S.impQueue.done) S.impIdx = x;
  if (!x.dirs) { x.dirs = {}; for (const k of importDraftKeys()) { const f = k.slice(0, k.lastIndexOf("/") + 1); (x.dirs[f] = x.dirs[f] || []).push(k); } }
  return x;
}
export function impIndexStale(keys) { if (!S.impIdx) return; S.impIdx.dirs = null; for (const k of keys || []) S.impIdx.stubs.delete(k); }
function impStub(x, k) {
  if (!x.stubs.has(k)) { let d = null; try { d = JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { d = null; } x.stubs.set(k, d); }
  return x.stubs.get(k);
}
// files: the new album's sources as its songs' draft.src says them ("x.nsf#3", "01 Title.spc")
export function impReplacePlan(zipKey, consoleDir, files) {
  if (!PLAYER || !zipKey) return null;
  const want = new Set((files || []).map(impSrcId).filter(Boolean));
  if (!want.size) return null;
  const name = String(zipKey).split("|")[0], zips = impZipsRead(), x = impIndex();
  const named = new Set(), prevOf = {};
  for (const [k, e] of Object.entries(zips)) if (k !== zipKey && k.split("|")[0] === name) for (const d of e.dirs || []) { named.add(d + "/"); (prevOf[d + "/"] = prevOf[d + "/"] || []).push(k); }
  const nominated = [], legacy = [];
  for (const [f, keys] of Object.entries(x.dirs)) {
    if (!f.startsWith(consoleDir) || f.indexOf("/", consoleDir.length) !== f.length - 1) continue; // this console's albums
    const songs = [];
    for (const k of keys) { const d = impStub(x, k); if (d && d.capture) songs.push({key: k, d}); }
    if (!songs.length) continue;
    const nom = named.has(f) || songs.some(s => s.d.zip === name);
    if (!nom && songs.some(s => s.d.zip)) continue; // an album of another zip
    const cand = songs.filter(s => !s.d.zip || s.d.zip === name);
    const theirs = new Set(cand.map(s => impSrcId(s.d.src)).filter(Boolean)), hit = [...theirs].filter(s => want.has(s));
    const inNew = cand.filter(s => want.has(impSrcId(s.d.src))).length, real = hit.filter(impSrcNamed);
    const named3 = real.length, files = new Set(real.map(x => x.split("#")[0])).size; // a one-file soundtrack's slots are one name (F6)
    const ok = nom ? inNew * 2 >= cand.length && hit.length * 2 >= want.size && named3 >= Math.min(3, want.size, theirs.size)
      : inNew * 2 > cand.length && hit.length * 2 > want.size && (files >= 3 || (files >= 1 && cand.length === want.size && inNew === want.size));
    if (ok) (nom ? nominated : legacy).push({dir: f, songs: cand});
  }
  const pick = nominated.length ? nominated : legacy;
  if (pick.length !== 1) return null; // none, or two folders it could be: replace neither
  const {dir, songs} = pick[0];
  const old = songs.filter(s => (s.d.zip === name || want.has(impSrcId(s.d.src))) && !impHasAnnotations(s.key))
    .map(s => ({key: s.key, dir, order: s.d.order || 0, src: s.d.src || "", title: s.d.title || ""}));
  return old.length ? {zip: zipKey, dir, dirs: [dir], prev: prevOf[dir] || [], old} : null;
}
// A plan outlives a crash between the capture and its finish: kept by import + album, a resumed album finishes it.
function impPlansRead() { try { return JSON.parse(songLS.getItem(IMP_PLANS) || "{}") || {}; } catch (err) { return {}; } }
function impPlansWrite(all) { try { if (Object.keys(all).length) songLS.setItem(IMP_PLANS, JSON.stringify(all)); else songLS.removeItem(IMP_PLANS); } catch (err) { /* full: a crash then leaves both versions, nothing lost */ } }
export function impPlanKeep(id, i, plan) { if (!id) return; const all = impPlansRead(); all[id + ":" + i] = {...plan, at: Date.now()}; impPlansWrite(all); }
export function impPlanFor(id, i) { return id ? impPlansRead()[id + ":" + i] || null : null; }
export function impPlanDrop(id, i) { if (!id) return; const all = impPlansRead(); if (all[id + ":" + i]) { delete all[id + ":" + i]; impPlansWrite(all); } }
// written: [{key, order, src}] the songs the new import wrote. Returns {removed, moved, trash} — trash: the record's
// key (Undo), null when nothing moved or the safety copy could not be written (then nothing moves).
export function impReplaceFinish(plan, written) {
  const keep = new Set(written.map(w => w.key)), moved = {}, songs = [];
  let stayed = 0; // annotated since the plan: they stay beside the new songs (the finished screen says so)
  for (const o of plan.old) {
    if (keep.has(o.key)) continue;
    const raw = songLS.getItem(draftStoreKey(o.key));
    if (raw == null) continue; // gone already
    if (impHasAnnotations(o.key)) { stayed++; continue; } // annotated since the plan: it stays
    const next = (o.src && written.find(w => w.src === o.src)) || (o.order && written.find(w => w.order === o.order)) || null;
    if (next) {
      moved[o.key] = next.key;
      // his Song / Effect mark goes to the successor (#1630 §3.6); the trashed copy keeps its own, untouched
      try { const u = JSON.parse(raw).effectUser; if ((u === true || u === false) && draftEffectUserOf(next.key) == null) draftSetEffectUser(next.key, u); } catch (err) { /* not JSON: nothing to carry */ }
      try { const c = JSON.parse(raw).composerUser; if (typeof c === "string" && draftComposerUserOf(next.key) == null) draftSetComposerUser(next.key, c); } catch (err) { /* not JSON: nothing to carry */ } // his composer text too
    }
    songs.push([o.key, raw]);
  }
  if (!songs.length) return {removed: [], moved, trash: null, stayed};
  const at = Date.now(), zips = impZipsRead(), prev = {};
  for (const k of plan.prev || []) if (zips[k]) prev[k] = zips[k];
  const id = IMP_TRASH + new Date(at).toISOString().slice(0, 10) + "-" + at.toString(36) + Math.random().toString(36).slice(2, 5);
  const rec = {at, zip: plan.zip || "", dir: plan.dir || "", prev, songs, moved, done: 0};
  const recText = JSON.stringify(rec);
  if (!impStoreHasRoom(recText.length + IMP_FX_RESERVE)) return {removed: [], moved: {}, trash: null, full: true}; // the copy would take the store's last room (then no song opens): nothing moves (both versions stay)
  try { songLS.setItem(id, recText); } catch (err) { return {removed: [], moved: {}, trash: null, full: true}; } // no room for the safety copy: nothing moves (both versions stay)
  const gone = new Set(songs.map(s => s[0]));
  impTrashApply(id, rec);
  // what is open and queued here (a launch finishing a cut-short move has none of it)
  const fix = p => gone.has(p) ? moved[p] || null : p;
  const requeue = list => { // a song once: a playlist may already hold a successor (player/lists.js), the first place kept
    const seen = new Set();
    return list.map(([t, p]) => { const to = fix(p); return to ? [to === p ? t : songTitleFor(to), to] : null; }).filter(x => x && !seen.has(x[1]) && seen.add(x[1]));
  };
  if (S.albumRun && S.albumRun.list) {
    const run = S.albumRun, cur = run.list[run.idx] && run.list[run.idx][1], to = cur ? fix(cur) : null;
    run.list = requeue(run.list);
    if (S.player && S.player.queueOrig) S.player.queueOrig = requeue(S.player.queueOrig);
    const at2 = to ? run.list.findIndex(([, p]) => p === to) : -1;
    run.idx = at2 >= 0 ? at2 : Math.max(0, Math.min(run.idx, run.list.length - 1));
    if (!run.list.length && !S.playing) albumClear(); else albumStrip();
  }
  if (chip.key && gone.has(chip.key)) chip.key = null; // its rendered audio goes with it
  if (gone.has(S.currentPath) && moved[S.currentPath]) {
    // the open song: its successor opens in its place (only the path changing left the old notes on screen under the
    // new key — a save would have written them there). While it plays it plays on; paused or ended, it swaps (impSwapDue)
    if (S.playing || play.waiting) S.impSwap = {from: S.currentPath, to: moved[S.currentPath]};
    else impOpenSuccessor(moved[S.currentPath]);
  }
  impIndexStale([...gone, ...keep]);
  return {removed: [...gone], moved, trash: id};
}
function impOpenSuccessor(to) { S.currentPath = to; rememberLastSong(to); reflectSongURL(to); updateSongBtn(); loadSong(to).catch(err => setInfo("couldn't open " + songTitleFor(to) + ": " + err.message)); }
export function impSwapDue() { // the player's tick: a replaced song that was playing swaps once it is paused or done (never while a run moves on)
  const w = S.impSwap;
  if (!w) return;
  if (S.currentPath !== w.from) { S.impSwap = null; return; }
  if (S.playing || play.waiting || (S.albumRun && !(S.player && S.player.pausedAt > 0))) return;
  S.impSwap = null;
  impOpenSuccessor(w.to);
}
// ---- the loop seam, for songs imported before it was right (Josh 2026-12-03, Bloody Tears: the second half of bar 20 was
// heard every time round and never drawn). The capture cut a looping song's onsets at its loop scan's end while the loop
// runs to the cut (7705b0e4). A NES or Game Boy capture whose stub has no notesRev reads its notes once more when it
// opens (Piano's SongBuilder.ensureSeamNotes, piano 6342a5d). The new notes replace the old only when the capture comes
// back with the same track names, length, tempo map, meter and loop note — so every annotation still lands where it
// did; the old notes are kept first (a safety Version, File → Versions…; else a record beside the draft), never
// deleted. Only the stub's notes and notesRev change: the annotations (the loop note included) are never written.
// A read that cannot run (no chip file on this device, an import running, a throw) leaves the song unmarked — asked
// again next open; a read that differs is not used and not asked again.
export const NOTES_REV = 1; // a capture stub's notesRev: 1 = every onset up to the loop's cut (7705b0e4); none = before
export const SEAM_KEEP_LABEL = "Before its notes were read again (loop seam)";
export const SEAM_KINDS = ["nsf", "gbs"]; // the loop-scanned chips; a tagged set (SNES, PS1…) never had the scan's cut
export function seamRereadDue(key, d) {
  if (!key || !d || !d.capture || (d.notesRev || 0) >= NOTES_REV || !Array.isArray(d.tracks) || !d.tracks.length) return false;
  if (key.startsWith("local/") || /^albums\/(compositions|starters|originals)\//.test(key)) return false; // his songs and the bundled ones: never
  return key.startsWith("albums/imports/") || SEAM_KINDS.some(k => key.startsWith("albums/" + CONSOLE_OF[k] + "/"));
}
function seamLoopNote(key) { // the capture's own loop note in the song's annotations: {b1, q1, text} or null
  try {
    const a = JSON.parse(songLS.getItem("ff1roll-notes-" + key) || "[]");
    const x = Array.isArray(a) ? a.find(n => n && /^loop:/.test(String(n.text || ""))) : null;
    return x ? {b1: x.b1, q1: x.q1, text: String(x.text).trim()} : null;
  } catch (err) { return null; }
}
// The capture again, sized as the import sized it: no playlist (75 s, one 300 s retry when no loop), then the playlist's
// sizing from the kept length (a playlist's track length was not kept) — the first whose draft fits the old one wins.
// → {doc, why}: doc = the draft with the new notes, or null (why says what differed); null = could not run
export async function seamReread(key, d, abortIf) {
  const base = key.slice(key.lastIndexOf("/") + 1).replace(/\.mid$/i, "");
  const slug = key.replace(/\/[^/]+\.mid$/i, "").split("/").pop();
  const rec = await idbNsfGet(slug);
  const tr = rec && rec.tracks && rec.tracks[base];
  const kind = (rec && rec.chip) || "nsf";
  if (!tr || !SEAM_KINDS.includes(kind)) return null;
  const bytes = tr.bytes || rec.bytes;
  if (!bytes) return null;
  const M = await chipModules(kind);
  const parsedFile = CHIPS[kind].parse(M)(bytes);
  const slot = tr.n != null ? tr.n : 1;
  const tick = () => { if (abortIf && abortIf()) throw new Error("cancelled"); };
  const loop0 = seamLoopNote(key);
  const names0 = JSON.stringify(d.tracks.map(t => t.name));
  let why = "no capture";
  const fits = cap => {
    const parsed = parseMidi(cap.bytes.buffer, {trust: true});
    const loop1 = cap.loopAnchor ? {b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]} : null;
    if (tr.secs != null && Math.abs(cap.secs - tr.secs) > 0.005) { why = "length " + cap.secs.toFixed(2) + "s, was " + (+tr.secs).toFixed(2) + "s"; return null; }
    if (JSON.stringify(loop1) !== JSON.stringify(loop0)) { why = "loop " + (loop1 ? loop1.text + " at " + loop1.b1 + "." + loop1.q1 : "none") + ", was " + (loop0 ? loop0.text + " at " + loop0.b1 + "." + loop0.q1 : "none"); return null; }
    if (parsed.ppq !== d.ppq || JSON.stringify(parsed.tempos) !== JSON.stringify(d.tempos) || JSON.stringify(parsed.timesig || [4, 4]) !== JSON.stringify(d.timesig || [4, 4])) { why = "tempo map or meter"; return null; }
    const tracks = impDraftTracks(parsed);
    if (JSON.stringify(tracks.map(t => t.name)) !== names0) { why = "tracks " + tracks.map(t => t.name).join(","); return null; }
    return tracks;
  };
  const sizes = [[75, true], [Math.max(12, Math.min(300, Math.ceil((+tr.secs || 0) * 2.5 + 4))), false]];
  const tried = new Set();
  for (const [secs0, retry] of sizes) {
    if (tried.has(secs0 + ":" + retry)) continue;
    tried.add(secs0 + ":" + retry);
    let cap = await captureChipTrack(kind, M, parsedFile, slot, secs0, tick);
    if (cap && !cap.looped && retry && secs0 < 300) cap = await captureChipTrack(kind, M, parsedFile, slot, 300, tick);
    if (!cap) continue;
    const tracks = fits(cap);
    if (tracks) return {doc: {...d, tracks, notesRev: NOTES_REV}, why: ""};
    await yieldTask();
  }
  return {doc: null, why};
}
// Keeps the old notes before the new ones go in: a safety Version (its notes in IndexedDB when the draft's are), else
// a record of its own beside the draft ("seam-before:<key>", read back). The kept copy carries notesRev, so going back
// to it is not read again. → true once kept
export async function seamKeepOld(key, d) {
  const old = JSON.parse(JSON.stringify({...d, notesRev: NOTES_REV}));
  const sig = tracksSig(old.tracks);
  if (readVersionsRaw(key).some(v => v.safety && v.label === SEAM_KEEP_LABEL && v.sig === sig)) return true;
  if (await pushVersionDoc(key, SEAM_KEEP_LABEL, old, true)) return true;
  if (typeof indexedDB === "undefined") return false;
  const rk = "seam-before:" + key;
  if (await idbDraftPut(rk, old) !== true) return false;
  const back = await idbDraftGet(rk);
  return !!back && tracksSig(back.tracks) === sig;
}
// The open's hook (openDraftDoc): one read at a time, never while an import runs; the open itself is not held up.
// S.seamRead: {key, p} — the read in flight (tests await p). → p, or null when nothing is due
export function seamRereadSoon(key, d) {
  if (!seamRereadDue(key, d)) return null;
  if (S.seamRead || jobsFind("capture", null, true)) return null; // asked again next open
  const p = (async () => {
    const res = await seamReread(key, d, () => !!jobsFind("capture", null, true));
    if (!res) return "no-source";
    const now = await draftRead(key); // the stored draft, as it is now: a song changed meanwhile is left for next open
    if (!now || JSON.stringify(now.tracks) !== JSON.stringify(d.tracks) || (now.notesRev || 0) >= NOTES_REV) return "changed";
    if (!res.doc) { // differs: not used, not asked again
      logDebug("loop seam: " + key + " kept as it was — the new capture differs (" + res.why + ")");
      await draftWriteMarked(key, {...now, notesRev: NOTES_REV}, false);
      return "differs";
    }
    if (JSON.stringify(res.doc.tracks) === JSON.stringify(now.tracks)) { await draftWriteMarked(key, {...now, notesRev: NOTES_REV}, false); return "same"; }
    if (!(await seamKeepOld(key, now))) { logDebug("loop seam: " + key + " not read again — no room to keep its old notes first"); return "no-room"; }
    if (!(await draftWriteMarked(key, {...now, tracks: res.doc.tracks, notesRev: NOTES_REV}, true))) return "not-stored";
    const before = now.tracks.reduce((a, t) => a + t.notes.length, 0), after = res.doc.tracks.reduce((a, t) => a + t.notes.length, 0);
    logDebug("loop seam: " + key + " read again — " + before + " → " + after + " notes; the old notes are kept (" + SEAM_KEEP_LABEL + ")");
    if (S.songKey === key) { // the song on screen: shown now, or once it stops (the player's tick, impSwapDue)
      if (S.playing || play.waiting) S.impSwap = {from: key, to: key};
      else { const fresh = await draftRead(key); if (fresh && S.songKey === key && !S.playing) openDraftDoc(fresh, key); }
    }
    return "replaced";
  })().catch(err => { logDebug("loop seam: " + key + " not read again (" + (err && err.message || err) + ") — next open tries again"); return "error"; });
  S.seamRead = {key, p};
  p.then(() => { if (S.seamRead && S.seamRead.p === p) S.seamRead = null; });
  return p;
}
// the move itself — safe to run twice (a launch finishes one a crash cut short): a stub goes only while it is still
// the copy in the record; Recent and the last song follow; the zip records lose the folders left without songs
function impTrashApply(id, rec) {
  const gone = new Set();
  for (const [k, raw] of rec.songs) { try { if (songLS.getItem(draftStoreKey(k)) === raw) songLS.removeItem(draftStoreKey(k)); } catch (err) { /* private mode */ } gone.add(k); }
  const moved = rec.moved || {};
  try { // Recent: the successor takes the old song's place (once), a song with none leaves the list
    const seen = new Set(), list = [];
    for (const r of recentSongs()) {
      const k = r && (typeof r === "string" ? r : r.key);
      const to = gone.has(k) ? moved[k] : k;
      if (!to || seen.has(to)) continue;
      seen.add(to);
      list.push(typeof r === "string" ? to : {...r, key: to, ...(gone.has(k) ? {title: songTitleFor(to)} : {})});
    }
    saveRecentSongsRaw(list);
  } catch (err) { /* Recent is a convenience */ }
  // favorites and playlists (player/lists.js): the successor takes each song's place; a song with none stays there,
  // hidden, and is back on Undo (unlike Recent above). The store only: the queue is moved by impReplaceFinish
  try { listsMove(moved, gone); } catch (err) { /* the lists keep the old paths: hidden, never lost */ }
  try { const last = localStorage.getItem("ff1roll-lastsong"); if (gone.has(last)) { if (moved[last]) localStorage.setItem("ff1roll-lastsong", moved[last]); else localStorage.removeItem("ff1roll-lastsong"); } } catch (err) { /* private mode */ }
  const zips = impZipsRead(), live = importDraftKeys();
  for (const k of Object.keys(rec.prev || {})) {
    if (!zips[k]) continue;
    zips[k].dirs = (zips[k].dirs || []).filter(d => live.some(s => s.startsWith(d + "/")));
    if (!zips[k].dirs.length) delete zips[k];
  }
  try { songLS.setItem(IMP_ZIPS, JSON.stringify(zips)); songLS.setItem(id, JSON.stringify({...rec, done: 1})); } catch (err) { /* full: the launch tries again */ }
}
// Undo: the moved songs come back beside the new ones, the old zip's record with them. A song that could not come back
// (storage full) stays in its record, marked undone — the launch never moves the others away again (F4).
// Returns {back, of, left: [ids not fully put back]}.
export function impTrashUndo(ids) {
  let back = 0, of = 0;
  const zips = impZipsRead(), left = [];
  for (const id of ids || []) {
    let rec = null; try { rec = JSON.parse(songLS.getItem(id) || "null"); } catch (err) { rec = null; }
    if (!rec || !Array.isArray(rec.songs)) continue;
    if (!rec.done && !rec.undone) { // a move the launch would finish (night-roll#21): marked undone BEFORE a song comes back
      try { rec = {...rec, undone: 1}; songLS.setItem(id, JSON.stringify(rec)); } catch (err) { of += rec.songs.length; left.push(id); continue; } // no mark, no put back: the record keeps them, still undoable
    }
    const still = [];
    for (const [k, raw] of rec.songs) {
      of++;
      if (songLS.getItem(draftStoreKey(k)) != null) { back++; continue; } // already here
      try { songLS.setItem(draftStoreKey(k), raw); back++; } catch (err) { still.push([k, raw]); }
    }
    for (const [k, e] of Object.entries(rec.prev || {})) zips[k] = {...e, dirs: [...new Set([...((zips[k] && zips[k].dirs) || []), ...(e.dirs || [])])]};
    try {
      if (!still.length) songLS.removeItem(id);
      else { songLS.setItem(id, JSON.stringify({...rec, songs: still, undone: 1})); left.push(id); } // smaller than before: it fits
    } catch (err) { left.push(id); }
  }
  try { songLS.setItem(IMP_ZIPS, JSON.stringify(zips)); } catch (err) { /* full */ }
  impIndexStale();
  return {back, of, left};
}
// The records still kept (Settings › Old versions): [{id, at, dir, songs}] newest first
export function impTrashList() {
  const out = [];
  try { for (const id of songLS.keys()) if (id.startsWith(IMP_TRASH)) { const r = JSON.parse(songLS.getItem(id) || "null"); if (r && Array.isArray(r.songs)) out.push({id, at: r.at || 0, dir: r.dir || "", songs: r.songs.length}); } } catch (err) { /* unreadable: not listed */ }
  return out.sort((a, b) => b.at - a.at);
}
// At launch (Player): a move a crash cut short is finished (never one Undo started); a record is purged only after
// 14 days by the clock AND 3 different days the app was opened, and never while the clock reads earlier than the
// record (F3: a wrong clock delays, never hurries, the one delete). The purge removes the songs' notes in IndexedDB,
// their capture-only notes record and stored chip entries — never a song that is back, never one he annotated.
export function impTrashPurge(now) {
  const t = now || Date.now(), today = new Date(t).toISOString().slice(0, 10);
  let ids = []; try { ids = songLS.keys().filter(k => k.startsWith(IMP_TRASH)); } catch (err) { return; }
  const recs = new Map();
  for (const id of ids) { let rec = null; try { rec = JSON.parse(songLS.getItem(id) || "null"); } catch (err) { rec = null; } recs.set(id, rec); }
  // a key a newer record also holds (a title changed, changed back and changed again inside 14 days, night-roll#21):
  // its notes and chip entry are what that record's Put back needs. An unreadable record may hold any key: none purges
  const newer = (id, rec, k) => [...recs].some(([id2, r2]) => id2 !== id && (!r2 || !Array.isArray(r2.songs) || (((r2.at || 0) > (rec.at || 0) || ((r2.at || 0) === (rec.at || 0) && id2 > id)) && r2.songs.some(s => s[0] === k))));
  for (const id of ids) {
    const rec = recs.get(id);
    if (!rec || !Array.isArray(rec.songs)) continue; // unreadable: left as it is
    if (!rec.done && !rec.undone) { impTrashApply(id, rec); continue; }
    if (t < rec.at) continue;
    const seen = Array.isArray(rec.seen) ? rec.seen : [];
    if (!seen.includes(today)) { seen.push(today); rec.seen = seen; try { songLS.setItem(id, JSON.stringify(rec)); } catch (err) { /* full: counted next time */ } }
    if (t - rec.at < IMP_TRASH_DAYS * 864e5 || seen.length < IMP_TRASH_SEEN) continue;
    const bases = {}, kept = [];
    for (const [k, raw] of rec.songs) {
      if (songLS.getItem(draftStoreKey(k)) != null) continue; // back: it is a song again
      if (impHasAnnotations(k)) { kept.push([k, raw]); continue; } // his notes: the record keeps it
      if (newer(id, rec, k)) { kept.push([k, raw]); continue; } // a newer record's song: kept until that record goes
      idbDraftDelete(k);
      try { songLS.removeItem("ff1roll-notes-" + k); songLS.removeItem("ff1roll-ts-" + k); } catch (err) { /* private mode */ } // the capture's own loop note, the meter stash of a song opened
      const dir = k.slice(0, k.lastIndexOf("/")), slug = dir.split("/").pop();
      (bases[slug] = bases[slug] || []).push(k.slice(dir.length + 1).replace(/\.mid$/, ""));
    }
    for (const [slug, list] of Object.entries(bases)) idbNsfDropTracks(slug, list);
    try { if (kept.length) songLS.setItem(id, JSON.stringify({...rec, songs: kept})); else songLS.removeItem(id); } catch (err) { /* private mode */ }
  }
  const plans = impPlansRead(); // a plan whose import never came back
  for (const [k, p] of Object.entries(plans)) if (!p.at || t - p.at > IMP_TRASH_DAYS * 864e5) delete plans[k];
  impPlansWrite(plans);
}
function songTitleFor(key) { try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); return (d && d.title) || key.split("/").pop().replace(/\.mid$/, ""); } catch (err) { return key; } }
export function impZipKnown(key) { // the folders this zip made, every one still holding songs here, each with its notes — else null
  const e = impZipsRead()[key];
  if (!e || !e.dirs || !e.dirs.length) return null;
  const x = impIndex();
  if (e.of > 1 && (e.parts || []).length < e.of) return null; // not every game of the zip came in whole (F5)
  return e.dirs.every(d => { const mine = x.dirs[d + "/"] || []; return mine.length && mine.every(impHasNotes); }) ? e.dirs : null;
}
// A song is on this device when its stub is AND, for a stub whose notes live in IndexedDB (tracksRef), its notes are
// (S.impNotes, read by impNotesRefresh). A stub left without notes — an app closed before they landed — imports again.
export async function impNotesRefresh() { S.impNotes = await idbDraftKeys(); }
export function impHasNotes(key) {
  const stub = songLS.getItem(draftStoreKey(key));
  if (stub == null) return false;
  return !S.impNotes || !/"tracksRef":1[,}]/.test(stub) || S.impNotes.has(key);
}
// The file a row's song comes from: a per-file set's own file, else "<file>#<slot>" of a whole-soundtrack file
export function impSrcName(sess, n) {
  const e = (sess.trackList || []).find(x => x.n === n);
  if (!e) return null;
  if (sess.set) { const f = sess.set[n - 1]; return f ? f.name : null; }
  const f = sess.files && sess.files[e.file || 0];
  return f ? f.name + "#" + (e.slot != null ? e.slot : n) : null;
}
// Re-importing an album the library already holds (Josh #1414 — 29 zips again only to get their order): a song
// already captured from the same file is not captured again. Its draft only takes its new place in the album (and a
// playlist's title). Match by the file each capture records (draft.src); a capture from before draft.src matches by
// its key — the row's title as a file name — only when that title is the album's only one of that name (two
// "Hyrule Field"s are numbered by row order, which a new order changes, so those are captured again). Map n → key.
export function impHaveSkip(sess, slug, skip) {
  const out = new Map(skip || []);
  const dir = impDirFor(sess.chip) + slug + "/";
  const stubs = new Map();
  for (const k of importDraftKeys()) if (k.startsWith(dir) && k.indexOf("/", dir.length) < 0) {
    try { const d = JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); if (d && d.capture && impHasNotes(k)) stubs.set(k, d); } catch (err) { /* unreadable: captured again */ }
  }
  if (!stubs.size) return out;
  const list = sess.trackList || [];
  const bySrc = new Map(); for (const [k, d] of stubs) if (d.src) bySrc.set(d.src, k);
  const names = list.map(e => slugify((sess.rows[e.n] && sess.rows[e.n].name.value.trim()) || impTrackLabel(e) || ""));
  const used = new Set([...out.values()].map(v => typeof v === "string" ? v : v && v.key).filter(Boolean)); // a resume's skip: a key, or {st, key}
  list.forEach((e, i) => {
    if (out.has(e.n)) return;
    const src = impSrcName(sess, e.n);
    let key = src && bySrc.get(src);
    if (!key && names[i] && names.indexOf(names[i]) === names.lastIndexOf(names[i])) { const k = dir + names[i] + ".mid"; if (stubs.has(k) && !stubs.get(k).src) key = k; }
    if (!key || used.has(key)) return;
    used.add(key);
    const d = stubs.get(key), row = sess.rows[e.n];
    const title = row && row.name.value.trim();
    const next = {...d, order: i + 1, ...(src ? {src} : {}), ...(title && sess.m3uTitled ? {title} : {})};
    if (!(d.effect && d.effect.v === EFFECT_V)) next.effect = effectStub(effectOf(impEffectFacts(sess, e.n, next.title || title || "", impLoopNoted(key), 0)));
    try { songLS.setItem(draftStoreKey(key), JSON.stringify(next)); } catch (err) { return; }
    out.set(e.n, key);
  });
  return out;
}
export function impCaptureAll(skip, fresh) { // skip: captureJobStart's — songs a resumed import already has; fresh: capture every song again (an album being replaced, impReplacePlan)
  const btn = document.getElementById("impall");
  const list = S.nsfSess.trackList || [];
  if (!fresh) skip = impHaveSkip(S.nsfSess, slugify(document.getElementById("impslug").value) || "import", skip);
  // re-capture skips what this session already saved (Josh's rule: a re-run overwrites only what it captures)
  const job = captureJobStart(list.map(x => x.n), impStatus, skip);
  if (!job) return null;
  btn.disabled = true;
  impProgress(job);
  const off = jobsOnChange(() => {
    const sess = S.nsfSess;
    if (job.state === "running" || job.state === "queued") { impPaintSoon(job); return; }
    btn.disabled = false; off();
    if (S.impQueue && !S.impQueue.done) return; // the queue moves on to its next album and closes the run itself
    impBar(null);
    if (!sess || job.state === "interrupted") { btn.textContent = "↻ Re-capture all"; return; }
    const ok = job.items.filter(x => x.st === "done").length, bad = job.items.filter(x => x.st === "failed");
    if (job.state === "cancelled") { btn.textContent = "↻ Re-capture all"; impSummary("Cancelled — " + ok + " of " + job.items.length + " imported"); return; }
    sess.allDone = true; btn.textContent = "Done"; // the whole import is over: the primary button now closes the dialog
    impSummary("Done — " + ok + (ok === 1 ? " song" : " songs") + " imported" + (bad.length ? ", " + bad.length + " failed" : ""), bad.map(x => x.label + ": " + (x.msg || "failed")));
  });
  return job;
}
// A running capture changes its job a hundred times a song. The sheet's progress — the summary line, the bar,
// the button's count, the album list (impQueuePaint rebuilds it) — is painted once per frame from the job as it
// is then, not once per change. A timer stands behind the frame: a hidden page gets no frames. A job that has
// ended is not painted: its last word is the listener's (impCaptureAll), which runs at once.
export function impPaintSoon(job) {
  S.impPaintJob = job;
  if (S.impPaintDue) return;
  S.impPaintDue = true;
  const paint = () => {
    if (!S.impPaintDue) return;
    S.impPaintDue = false;
    const j = S.impPaintJob;
    S.impPaintJob = null;
    if (!j || (j.state !== "running" && j.state !== "queued")) return;
    document.getElementById("impall").textContent = "⏳ " + jobProgress(j).split(" · ")[0];
    impProgress(j);
  };
  requestAnimationFrame(paint);
  setTimeout(paint, 100);
}
export function impBar(frac) { // the thin progress bar under the sheet's header; null hides it
  const bar = document.getElementById("impbar");
  if (!bar) return;
  bar.style.display = frac == null ? "none" : "";
  if (frac != null) jobBarSet(bar, frac);
}
// "Importing Chrono Trigger · 12 of 92 · album 2 of 3" and the bar: the whole pick's progress
export function impProgress(job) {
  if (PLAYER && impRunning() && S.impQueue.albums[S.impQueue.cur]) S.impQueue.albums[S.impQueue.cur].job = job; // the player's screen reads each game's own job
  const q = S.impQueue && S.impQueue.albums.length > 1 && !S.impQueue.done ? S.impQueue : null;
  const N = job.items.length, n = job.items.filter(x => x.st && x.st !== "running" && x.st !== "queued").length;
  const title = (document.getElementById("impslug").value || "").trim() || "album";
  impSummary("Importing " + title + " · " + Math.min(n + 1, N) + " of " + N + (q ? " · album " + (q.cur + 1) + " of " + q.albums.length : ""));
  const f = jobFraction(job);
  impBar(q ? (q.cur + f) / q.albums.length : f);
  if (q && q.albums[q.cur]) { q.albums[q.cur].ok = job.items.filter(x => x.st === "done").length; impQueuePaint(); }
  else impPlayerPaint();
}
// The title a game imports under: its folder slug spelled out (slugTitle), with the capitals the file itself wrote put
// back in a word that has its own ("Spring OST", not "Spring Ost"). A name all in capitals says nothing about its words.
export function impNameCaps(name) {
  const title = slugTitle(slugify(name)), raw = String(name || "");
  if (!PLAYER || !/[a-z]/.test(raw)) return title;
  const own = new Map((raw.match(/[A-Za-z0-9]+/g) || []).filter(w => /^[A-Z][A-Z0-9]*[A-Z][A-Z0-9]*$|[a-z][A-Z]/.test(w)).map(w => [w.toLowerCase(), w]));
  return title.split(" ").map(w => own.get(w.toLowerCase()) || w).join(" ");
}
// what the album's songs keep of its title when the folder slug alone would not give it back (the draft's `album`)
export function impAlbumStub(slug) {
  const t = (document.getElementById("impslug").value || "").trim();
  return PLAYER && t && slugify(t) === slug && t !== slugTitle(slug) ? {album: t} : {};
}
export function impDirTitle(dir) { // an album that is already in, by its folder
  const at = String(dir).replace(/\/$/, "") + "/", key = importDraftKeys().find(k => k.startsWith(at));
  return (key && draftAlbumOf(key)) || slugTitle(at.split("/").slice(-2)[0]);
}
// Several albums in one pick (hub.js importAlbums): each opens in the sheet and
// captures in turn; the list above the tracks shows every album — waiting,
// importing, done or failed — so a listener is never left looking at one of them.
// resume: {id} of the kept pick (impResumeBoot) — its albums are these, and each one's earlier job says how far it got
// feed (a pick of many zips, hub.js openPickedFileList): the screen opens first and each game joins the list as its
// zip is read — feed(add, at) calls add(album) per game (false: stop reading, the pick was stopped or replaced) and
// at(i, n) per zip; the songs start once every zip is listed.
export function impLabelCmp(a, b) { // game names A–Z, "The " ignored, numbers in number order ("Mega Man 2" before "Mega Man 10")
  const k = s => String(s || "").replace(/^the\s+/i, "");
  return k(a).localeCompare(k(b), undefined, {numeric: true, sensitivity: "base"});
}
export async function impQueueRun(albums, openAlbum, resume, feed) {
  const batchIn = S.impBatchIn, playIn = !resume && S.impPlayIn; // read before any wait: the next pick sets its own
  if (!songLS.ready()) await kvOpen(); // every import path ends here: none starts before the song store answers
  // A game coming down from iCloud (hub.js nativeIncoming, a batch with cloud: <set id>; player/cloud.js) imports quietly:
  // no screen, nothing made inert, no wake lock, the music plays on. His own pick never takes its place mid-way (the
  // capture it started would refuse the next): it waits for that game to finish, then shows its screen as always.
  // The claim (hub.js cloudGameImport) is taken once, here: a pick of his after this line never reads it. The iCloud
  // game in turn waits for any import running, right up to taking S.impQueue (nothing async between the wait and that).
  const claim = !feed && S.impCloudIn ? S.impCloudIn : null;
  if (claim) S.impCloudIn = null;
  const cloud = (claim && claim.id) || (resume && resume.cloud) || null;
  // ...and for a held pick (Retry / OK) and, while boot has not looked yet (30 s at most: a read-only old copy never
  // looks), for a kept pick of his: its own kept record would replace theirs (impSrcPut keeps one), wiping his choice
  // and the reads mark (Fable review of the crash-safe resume, must-fix 1). The sync checks come last, after any await.
  if (cloud) for (let looks = 0; ; looks++) {
    const kept = S.impResumeCheck && looks < 60 ? await impSrcGet() : null;
    if (impRunning() || S.impHeld || (kept && !kept.cloud)) { await new Promise(r => setTimeout(r, 500)); continue; }
    break;
  }
  else for (let said = false; S.impQueue && !S.impQueue.done && S.impQueue.quiet; said = true) {
    if (!said && S.impQueue.play) setInfo("Your import starts when " + impQueueName(S.impQueue) + " is in"); // that one shows no screen: say why nothing opens
    await new Promise(r => setTimeout(r, 500));
  }
  // a.failed: a zip or archive that could not be read (hub.js packFailed): a card with ✗ and why, never opened
  const entry = a => ({label: a.label, count: (a.titles && a.titles.length) || a.count || 0, titles: a.titles || null, note: a.note || "", st: a.already ? "already" : a.failed ? "failed" : "waiting", ok: 0, bad: [], msg: a.failed || "", src: a});
  const q = {albums: albums.map(entry), cur: -1, done: false,
    id: resume ? resume.id : PLAYER ? "imp-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : null, resumed: !!resume,
    batch: (resume && resume.batch) || (claim ? claim.batch : batchIn) || null, // the Retro shell's batch this pick came in: let go when the queue ends (impBatchDone)
    cloud, quiet: !!cloud, cloudSaid: false,
    // play: handed over from Files, Safari or a share sheet. Its first song starts as soon as it is in
    // (player.js playerImportArrived); then the queue goes on quietly, as a game from iCloud does
    play: PLAYER && !!playIn && !claim, run: null};
  // an Import-folder batch (hub.js nativeInboxIncoming): answered item by item when the queue ends (impInboxSay)
  const inbox = (resume && resume.inbox) || (!claim && feed && S.impInboxIn) || null;
  if (inbox) { q.inbox = inbox; inbox.ran = true; }
  if (resume && resume.note) q.folderNote = resume.note; // a folder pick's lines (stopped, left alone…), kept with it
  S.impQueue = q;
  if (q.cloud && resume) cloudHolding(q.cloud, () => S.impQueue === q && !q.done, q.batch); // a resumed game from iCloud: the page still holds it (hub.js cloudGameImport holds a new one)
  S.impIdx = null; // read the library once for this import (impIndex)
  impKeepDrop();
  if (!q.quiet) {
    document.getElementById("importsheet").classList.add("on");
    impModal(true);
    impWake(true);
  }
  impQueuePaint();
  if (feed) {
    q.reading = {at: 0, of: 0};
    await feed(a => {
      if (S.impQueue !== q || q.stop) return false;
      // A–Z by game name as they arrive (#1395): the picker's order is file names, not the names the list shows.
      // Nothing captures until every zip is listed (cur stays -1), so moving cards changes no running index.
      const e = entry(a), at = q.albums.findIndex(x => impLabelCmp(x.label, e.label) > 0);
      if (at < 0) q.albums.push(e); else q.albums.splice(at, 0, e);
      const box = PLAYER && q.lines && document.getElementById("impplist");
      const top = box ? box.scrollTop : 0;
      if (box) q.lines = false; // redrawn whole, in the new order
      impQueuePaint();
      if (box) box.scrollTop = top;
      return true;
    }, (i, n) => { q.reading = {at: i, of: n}; impQueuePaint(); }, async extra => {
      // keep(extra): the pick is kept BEFORE its games are listed (code review 1): a page that reloads while
      // "Reading game 3 of 40" carries on at the next launch by listing them again (extra.relist, impResumeBoot)
      if (S.impQueue !== q || !q.id) return;
      if (extra && extra.batch) q.batch = extra.batch;
      impSrcEnd(null);
      impHeldGone(q.id);
      q.kept = await impSrcPut({id: q.id, started: Date.now(), albums: [], ...(extra || {}), batch: q.batch, ...(q.inbox ? {inbox: impInboxKept(q.inbox)} : {}), ...(S.impListTries ? {listTries: S.impListTries} : {})}); // listTries: impResumeBoot's count of listings that died
    });
    q.reading = null;
    if (S.impQueue !== q) return;
    if (!q.albums.length) { // no music in any of the zips: no screen to stay on (the hub says why)
      if (q.kept) impSrcDelete(q.id);
      impBatchDone(q.batch || (q.inbox && q.inbox.batch), impInboxSay(q));
      S.impQueue = null;
      document.getElementById("importsheet").classList.remove("on");
      impModal(false);
      impWake(false);
      return;
    }
  }
  // the Player keeps a copy of the picked files until the import is over (impSrcPut): closed or killed mid-way, the
  // next launch carries on from the next song by itself. Kept before the first song, so no song comes in uncovered.
  S.impListTries = 0; // listed: a kill from here on resumes by its games, not by listing again
  if (q.id && !resume) { impHeldGone(q.id); impSrcEnd(null); S.impProg = {id: q.id, albums: {}}; await impSrcPut({id: q.id, started: Date.now(), albums: q.albums.map(a => impSrcAlbum(a.src)), batch: q.batch, note: q.folderNote || "", ...(q.cloud ? {cloud: q.cloud} : {}), ...(q.inbox ? {inbox: impInboxKept(q.inbox)} : {})}); }
  else if (q.id && !(S.impProg && S.impProg.id === q.id)) S.impProg = {id: q.id, albums: await impProgGet(q.id)};
  const ended = resume ? impSrcEnded(q.id) : {};
  // a game from iCloud cut off by a newer queue: its kept record goes too, or the next launch resumes it from a hand-over
  // folder the shell has already let go (nativeCloudOne answers it as failed; code review 9)
  const cutOff = () => { if (q.cloud && q.id && !(S.impQueue && S.impQueue.id === q.id)) impSrcDelete(q.id); };
  for (let i = 0; i < q.albums.length; i++) {
    if (S.impQueue !== q) { cutOff(); return; } // a newer pick took the sheet over
    const a = q.albums[i];
    if (q.stop) { for (const b of q.albums.slice(i)) if (b.st !== "already" && !b.src.failed) b.st = "skipped"; break; } // Stop import between two albums: no job to cancel, the rest never start
    if (a.st === "already" || a.src.failed) continue; // a zip imported before, unchanged (impZipKnown), or one that could not be read: nothing to do
    const before = resume ? impResumeJob(q.id, i) : null, pa = resume ? impProgOf(q.id, i) : null;
    if (ended[i] || (pa && pa.end) || (before && before.state === "done")) { // this album came in before the app closed: shown as it ended, not imported again
      const e = ended[i] || (pa && pa.end) || {ok: before.items.filter(x => x.st === "done").length, bad: before.items.filter(x => x.st === "failed").map(x => x.label + ": " + (x.msg || "failed"))};
      if (before) a.job = before;
      a.ok = e.ok || 0; a.bad = e.bad || []; a.st = a.ok ? "done" : "failed";
      if (!a.ok) a.msg = "no songs captured";
      if (q.cloud && a.ok && !q.cloudSaid) { q.cloudSaid = true; cloudImported(q.cloud, true, impCloudFolder(before), q.batch); } // came in before the reload: answered as in
      impQueuePaint();
      continue;
    }
    a.resumed = !!(before || (pa && (pa.run || Object.keys(pa.songs || {}).length)));
    q.cur = i; a.st = "importing"; impQueuePaint();
    let opened = false;
    const shown = document.getElementById("importsheet").classList.contains("on");
    if (i && !PLAYER && impBrowsing()) impKeep(q.albums[i - 1].label); // he is in the finished album: it stays in view
    // a game the page dies in while its files are read (too big for this device) must never be read again by itself at
    // every launch (iCloud code review 5): the attempt is counted in the kept progress before the read and marked read
    // after it; impResumeBoot holds a game whose last read never ended (impResumeHold)
    const rd = q.id ? impProgOf(q.id, i, true) : null;
    if (rd) { rd.reads = (rd.reads || 0) + 1; await impProgPut(q.id, i, rd); }
    try { opened = await openAlbum(a.src); } catch (err) { a.msg = err.message; }
    if (rd && S.impQueue === q) { rd.readOk = rd.reads; await impProgPut(q.id, i, rd); }
    if (!shown) document.getElementById("importsheet").classList.remove("on"); // closed stays closed: opening the next album must not bring the sheet back
    if (S.impQueue !== q) { cutOff(); return; }
    if (q.stop) { for (const b of q.albums.slice(i)) if (!b.src.failed) b.st = "skipped"; break; }
    if (!opened || !S.nsfSess) { a.st = "failed"; a.msg = a.msg || "its files could not be read"; a.gone = a.resumed; impQueuePaint(); continue; } // gone: the kept files of a game cut off mid-way no longer read (the Library's ⚠ note asks for them again)
    a.label = (document.getElementById("impslug").value || "").trim() || a.label;
    a.count = (S.nsfSess.trackList || []).length;
    S.nsfSess.playerAuto = true; // the queue starts each capture itself (player.js would otherwise click Capture all too)
    if (q.id) S.nsfSess.impSrc = {src: q.id, album: i};
    impQueuePaint();
    await impNotesRefresh(); // which songs already here have their notes (impHaveSkip, impResumePlan)
    if (S.impQueue !== q) { cutOff(); return; }
    S.nsfSess.zipName = a.src && a.src.zipKey ? String(a.src.zipKey).split("|")[0] : ""; // each song records its zip (draft.zip): what a changed zip finds its album by
    // Replace stays off until Fable re-reviews the fixes (docs/plans/2026-12-02-easy-legal-import-review-0-3.md in
    // app-player). A resumed album finishes the plan it made before the app closed (impPlanKeep).
    const replace = !(PLAYER && impReplaceOn() && S.nsfSess.zipName) ? null : a.resumed ? impPlanFor(q.id, i)
      : impReplacePlan(a.src.zipKey, impDirFor(S.nsfSess.chip), (S.nsfSess.trackList || []).map(e => impSrcName(S.nsfSess, e.n) || "").filter(Boolean));
    if (replace && !a.resumed) impPlanKeep(q.id, i, replace);
    const job = impCaptureAll(a.resumed ? impResumePlan(before, pa, S.nsfSess, q.id, i) : null, !!replace); // replacing: every song captured again under its new title
    if (!job) { a.st = "failed"; a.msg = "another capture was running"; impQueuePaint(); continue; }
    if (before) impResumeRetire(q.id, i, job);
    a.had = job.items.filter(x => x.st === "done").length; // songs that were in the Library before this import
    const arrived = over => { if (PLAYER && !q.cloud && S.impQueue === q) playerImportArrived(q, a, job, over); };
    const offArrived = jobsOnChange(() => arrived(false));
    if (q.stop) jobCancel(job.id);
    await new Promise(res => {
      if (job.state !== "running" && job.state !== "queued") { res(); return; }
      const off = jobsOnChange(() => { if (job.state === "running" || job.state === "queued") return; off(); res(); });
    });
    offArrived();
    arrived(true);
    a.ok = job.items.filter(x => x.st === "done").length;
    a.bad = job.items.filter(x => x.st === "failed").map(x => x.label + ": " + (x.msg || "failed"));
    if (job.state === "cancelled" || job.state === "interrupted") { if (replace && job.state === "cancelled") impPlanDrop(q.id, i); a.st = "cancelled"; for (const b of q.albums.slice(i + 1)) if (!b.src.failed) b.st = "skipped"; break; }
    a.st = a.ok ? "done" : "failed";
    if (!a.ok) a.msg = "no songs captured";
    if (replace && a.st === "done" && !a.bad.length && job.state === "done") {
      const sess = S.nsfSess, list = (sess && sess.trackList) || [];
      const written = list.map((e, k) => ({key: sess.rows[e.n] && sess.rows[e.n].key, order: k + 1, src: impSrcName(sess, e.n) || ""})).filter(w => w.key);
      const r = impReplaceFinish(replace, written);
      impReplaceNote(a, r);
      if (r.trash) { (q.trash = q.trash || []).push(r.trash); (q.replacedNames = q.replacedNames || []).push(a.label + " replaced " + slugTitle(replace.dir.replace(/\/$/, "").split("/").pop())); } // Undo on the finished screen, and what it would undo
    }
    if (replace) impPlanDrop(q.id, i); // finished, stopped or failed: a stopped or failed album moves nothing
    impIndexStale(Object.values((S.nsfSess && S.nsfSess.rows) || {}).map(r => r && r.key).filter(Boolean)); // the next album's plan reads what this one wrote
    if (a.st === "done" && q.cloud) { // a game from iCloud: the shell makes it this device's (it is in iCloud already: never staged again)
      const key = Object.values((S.nsfSess && S.nsfSess.rows) || {}).map(r => r && r.key).find(Boolean);
      if (!q.cloudSaid) { q.cloudSaid = true; cloudImported(q.cloud, true, key ? folderOf(key) : "", q.batch); }
    } else if (a.st === "done") cloudAfterImport(S.nsfSess, a); // Settings › iCloud on: the files that made this game go up (player/cloud.js)
    if (a.st === "done") impCheckAdd(impCloudFolder(job)); // tested once the import is over and nothing plays (./import-check.js)
    if (a.st === "done" && !a.bad.length && !a.keptOld && a.src && a.src.zipKey) impZipRemember(a.src.zipKey, impDirFor(job.chip) + (job.slug || ""), a.src.part != null ? a.src.part : a.label, q.albums.filter(b => b.src && b.src.zipKey === a.src.zipKey).length);
    if (q.id) { impSrcEnd(q.id, i, a); impProgFinish(q.id, i, a); }
    impQueuePaint();
  }
  if (S.impQueue !== q) { cutOff(); return; }
  S.impIdx = null;
  q.done = true; q.cur = -1;
  if (q.cloud && !q.cloudSaid) { q.cloudSaid = true; cloudImported(q.cloud, false, "", q.batch); } // nothing came in: the shell lets it wait for a tap
  impWake(false);
  if (q.quiet) S.nsfSess = null; // a game from iCloud: no screen shows its session, and its bytes would stay held into the next game (code review 4)
  if (q.id) { impSrcDelete(q.id); impSrcEnd(null); if (S.impProg && S.impProg.id === q.id) S.impProg = null; } // finished or stopped: the kept copy of the picked files goes (the songs it made stay)
  coversScan(); // box art for what came in (player/covers.js): never during an import, so it starts here
  impBatchDone(q.batch || (q.inbox && q.inbox.batch), impInboxSay(q)); // and the shell's copy (a resumed import has no nativeIncoming left to say so: code review 4)
  impInboxNudge();
  const albumsOk = q.albums.filter(a => a.st === "done").length, songs = q.albums.reduce((t, a) => t + a.ok, 0);
  const lost = q.albums.filter(a => a.st !== "done" && a.st !== "already").length, already = q.albums.filter(a => a.st === "already").length;
  const fails = q.albums.filter(a => a.st !== "already").flatMap(a => a.st === "done" ? a.bad.map(b => a.label + " — " + b) : [a.label + ": " + (a.st === "skipped" ? "not imported (cancelled)" : a.st === "cancelled" ? "cancelled" : a.msg)]);
  if (PLAYER && q.play) playerImportArrived(q, null, null, true); // everything was in already: it plays; and what did not come in is said (the screen has gone)
  impSummary("Done — " + albumsOk + " album" + (albumsOk === 1 ? "" : "s") + ", " + songs + " song" + (songs === 1 ? "" : "s") + (lost ? " · " + lost + " not imported" : "") + (already ? " · " + already + " already in, skipped" : ""), fails);
  impBar(1);
  document.getElementById("imptitle").textContent = "IMPORT — " + q.albums.length + " ALBUMS";
  const btn = document.getElementById("impall");
  btn.textContent = "Done"; btn.disabled = false;
  if (S.nsfSess) S.nsfSess.allDone = true;
  impQueuePaint();
}
// ---- Resume (Josh #1258: the phone closed the app at Chrono Trigger's 44th of 92 songs and nothing carried on).
// impQueueRun keeps the pick's files (impSrcPut) and tags each album's capture job {src: the pick's id, album: i};
// the jobs mirror (localStorage, jobsSave) is the record of how far each album got. At the next launch
// (impResumeBoot, from initHub1 after jobsLoad) a kept pick runs again: an album whose job finished is shown done,
// the album that was cut off skips every song its job saved (impResumeSkip) and goes on from the next one, the rest
// import as usual. The song that was cut off is captured again from its start — what a killed page left of it is
// overwritten under the same name. No kept copy (an older build, a failed write): the Library's ⚠ note asks for the
// files again (player.js playerStoppedLine).
export function impSrcAlbum(a) { // one album of the pick as kept: its own bytes (a view into a whole zip would keep the whole zip)
  const own = f => ({name: f.name, bytes: f.bytes && f.bytes.buffer && f.bytes.byteLength !== f.bytes.buffer.byteLength ? f.bytes.slice() : f.bytes});
  const zip = a.zipFile ? {zipFile: a.zipFile, zipName: a.zipName || a.zipFile.name, part: a.part || 0, ...(a.zipChunk != null ? {zipChunk: a.zipChunk, chunkPart: a.chunkPart || 0} : {})} : {}; // a game of a many-zip pick: its zip file as picked (IndexedDB keeps a File on disk, not in memory), or the Retro shell's copy by address (hub.js nativeIncoming, #1134: no second copy)
  // a game of a folder pick: its files as picked (Files), or the Retro shell's copy by address — that copy stays until
  // the import is over (hub.js nativeIncoming), so a launch that carries on reads it again
  const folder = a.folderFiles ? {folderFiles: a.folderFiles, folder: a.folder, part: a.part || 0} : {};
  return {kind: a.kind, label: a.label, ...(a.named ? {named: true} : {}), count: a.count || 0, titles: a.titles || null, note: a.note || "", files: (a.files || []).map(own), m3us: (a.m3us || []).map(own), ...zip, ...folder, ...(a.already ? {already: true} : {}), ...(a.failed ? {failed: a.failed} : {}), ...(a.empty ? {empty: true} : {}), ...(a.inboxItems ? {inboxItems: a.inboxItems} : {}), ...(a.zipKey ? {zipKey: a.zipKey} : {})};
}
// The albums of a kept pick that are over, as they ended: {id, albums: {i: {ok, bad}}} in localStorage. A finished
// job leaves the jobs list after 10 s (jobsAutoClear), so it cannot be what says album 1 is in when album 2 is cut off.
export const IMP_SRC_ENDED = "ff1roll-impsrc";
export function impSrcEnded(id) {
  try { const r = JSON.parse(songLS.getItem(IMP_SRC_ENDED) || "null"); return r && r.id === id && r.albums ? r.albums : {}; } catch (err) { return {}; }
}
export function impSrcEnd(id, i, a) { // id null: forget it
  try {
    if (!id) { songLS.removeItem(IMP_SRC_ENDED); return; }
    const albums = impSrcEnded(id);
    albums[i] = {ok: a.ok, bad: a.bad};
    songLS.setItem(IMP_SRC_ENDED, JSON.stringify({id, albums}));
  } catch (err) { /* private mode: the jobs still say most of it */ }
}
export function impResumeJob(id, i) { // the newest capture job of album i of kept pick id
  return S.jobs.filter(j => j.kind === "capture" && j.src === id && j.album === i).pop() || null;
}
// track number -> key for every song the earlier job saved whose draft is still on the device (one he deleted since
// is captured again); only numbers this album's list still has
export function impResumeSkip(job, sess) {
  const skip = new Map(), have = new Set(((sess && sess.trackList) || []).map(e => e.n));
  (job.ns || []).forEach((n, i) => {
    const it = job.items && job.items[i];
    if (it && it.st === "done" && it.key && have.has(n) && impHasNotes(it.key)) skip.set(n, it.key);
  });
  return skip;
}
// ---- Song by song (#1402): the jobs mirror is written 250 ms after a change and lives in localStorage beside every
// draft, so the last song in can be missing from it. The kept pick's own progress (impProgPut, IndexedDB) is written
// as each song starts — the song before it marked as it ended, the new one marked in progress with its attempt
// count. A launch that finds a song still in progress knows the app died during it: it is captured again once, and
// found in progress a second time it is skipped as failed (a song that kills the app would otherwise kill every launch).
export const IMP_CRASH_MSG = "skipped: the app closed twice while importing this song";
export function impProgOf(id, i, make) { // album i's progress record of the running kept import (make: start one)
  const p = S.impProg;
  if (!id || !p || p.id !== id) return null;
  const a = p.albums[i];
  if (a || !make) return a || null;
  return (p.albums[i] = {songs: {}, run: null, end: null});
}
export async function impProgStart(id, i, n) { // song n of album i is about to be captured: one write, awaited before it starts
  const a = impProgOf(id, i, true);
  if (!a) return;
  a.songs = a.songs || {};
  a.run = {n, hits: (a.run && a.run.n === n ? a.run.hits || 0 : 0) + 1};
  await impProgPut(id, i, a);
}
export function impProgEnd(id, i, n, it) { // how song n ended, kept in memory: the next song's start (or the album's end) writes it
  const a = impProgOf(id, i);
  if (!a) return;
  if (a.run && a.run.n === n) a.run = null;
  if (it && (it.st === "done" || it.st === "failed" || it.st === "silent")) a.songs[n] = it.st === "done" ? {st: "done", key: it.key} : {st: it.st, msg: it.msg || ""};
}
export function impProgFinish(id, i, a) {
  const p = impProgOf(id, i, true);
  if (!p) return;
  p.run = null; p.end = {ok: a.ok, bad: a.bad};
  impProgPut(id, i, p);
}
// the resume's skip map for album i: the jobs mirror's done songs (impResumeSkip) and the kept progress, which also
// holds songs that failed or were silent, and the song the app died in (in progress twice: failed, IMP_CRASH_MSG)
export function impResumePlan(job, pa, sess, id, i) {
  const skip = job ? impResumeSkip(job, sess) : new Map(), have = new Set(((sess && sess.trackList) || []).map(e => e.n));
  if (!pa) return skip;
  for (const [k, e] of Object.entries(pa.songs || {})) {
    const n = +k;
    if (!e || !have.has(n) || skip.has(n)) continue;
    if (e.st !== "done") skip.set(n, {st: e.st, msg: e.msg || ""});
    else if (e.key && impHasNotes(e.key)) skip.set(n, {st: "done", key: e.key}); // deleted since, or its notes never landed: captured again
  }
  const r = pa.run;
  if (r && have.has(r.n) && !skip.has(r.n) && r.hits >= 2) {
    skip.set(r.n, {st: "failed", msg: IMP_CRASH_MSG});
    (pa.songs = pa.songs || {})[r.n] = {st: "failed", msg: IMP_CRASH_MSG}; pa.run = null;
    impProgPut(id, i, pa);
  }
  return skip;
}
// a resumed album's new job carries what the interrupted one had: the old one leaves the list (once the new one is
// done and cleared, the old one would bring the Library's "import the same files again" note back)
export function impResumeRetire(id, i, job) {
  const n = S.jobs.length;
  S.jobs = S.jobs.filter(j => j === job || !(j.kind === "capture" && j.src === id && j.album === i && j.state === "interrupted"));
  if (S.jobs.length !== n) { jobsSave(true); jobsNotify(); }
}
// relist(rec): a pick kept before its games were listed (rec.relist, a folder: hub.js folderRelist) lists them again
export async function impResumeBoot(openAlbum, relist) {
  try {
    if (!PLAYER || impRunning()) return false;
    const rec = await impSrcGet();
    if (!rec || !Array.isArray(rec.albums) || impRunning()) return false;
    if (!rec.albums.length) {
      if (rec.relist && relist) {
        // a listing the page died in is listed again once by itself (iOS often ends a long listing in the background);
        // a second death while listing holds it (listTries rides in the record keep() writes again)
        if ((rec.listTries || 0) >= 1) { impResumeHold(rec, -1, null, relist); return false; }
        S.impListTries = 1;
        S.impResumeCheck = false;
        try { if (await relist(rec)) return true; } finally { S.impListTries = 0; }
      }
      impSrcDelete(rec.id); impBatchDone(rec.batch); return false;
    }
    const ended = impSrcEnded(rec.id);
    S.impProg = {id: rec.id, albums: await impProgGet(rec.id)};
    // a game whose files the page died in while reading them: not read again by itself (iCloud code review 5)
    const died = rec.albums.findIndex((a, i) => { const p = impProgOf(rec.id, i); return !ended[i] && !!p && !p.end && (p.reads || 0) > (p.readOk || 0); });
    if (died >= 0) { impResumeHold(rec, died, openAlbum, relist); return false; }
    if (rec.albums.every((a, i) => { const j = impResumeJob(rec.id, i), p = impProgOf(rec.id, i); return ended[i] || (p && p.end) || (j && j.state === "done"); })) { // it had finished as the app closed
      if (rec.cloud) { // a game from iCloud: the shell is told how it ended (its answer may not have gone out)
        const i = rec.albums.findIndex((a, k) => { const p = impProgOf(rec.id, k), j = impResumeJob(rec.id, k); return ((ended[k] || (p && p.end) || {}).ok) || (j && j.state === "done" && j.items.some(x => x.st === "done")); });
        cloudImported(rec.cloud, i >= 0, i >= 0 ? impCloudFolder(impResumeJob(rec.id, i)) : "", rec.batch);
      }
      const fin = rec.inbox ? impInboxResults(rec.inbox, rec.albums.map((a, i) => { const e = ended[i] || (impProgOf(rec.id, i) || {}).end, j = impResumeJob(rec.id, i);
        const ok = e ? e.ok || 0 : j ? j.items.filter(x => x.st === "done").length : 0;
        return {src: a, label: a.label, st: a.already ? "already" : ok ? "done" : "failed", ok, bad: (e && e.bad) || [], msg: ok ? "" : "no songs captured"}; }), []) : null;
      impSrcDelete(rec.id); impSrcEnd(null); S.impProg = null; impBatchDone(rec.batch, fin); return false;
    }
    S.impResumeCheck = false;
    await impQueueRun(rec.albums, openAlbum, {id: rec.id, batch: rec.batch || null, note: rec.note || "", cloud: rec.cloud || null, inbox: rec.inbox || null});
    return true;
  } finally {
    if (S.impResumeCheck) { S.impResumeCheck = false; jobsNotify(); impInboxNudge(); } // nothing to carry on: the Library may show its ⚠ note now (and the Import folder may start)
  }
}
// ---- Crash-safe resume (iCloud code review 5): a game that kills the page while its files are read would resume, and
// die, at every launch — on a quiet import from iCloud he cannot even see or stop. One death while reading is enough:
// the app launches normally and the game waits. A game from iCloud is answered as not in (its cloud row says it
// couldn't come in; a tap tries again), its kept record and the shell's copy go. A pick of his keeps its files and the
// Library says the game couldn't import, with Retry (one more try, on screen) and OK (lets the kept files go).
// impResumeBoot finds the same death at every launch until he chooses, so the line is back after a relaunch.
function impResumeHold(rec, i, openAlbum, relist) {
  if (rec.cloud) {
    cloudImported(rec.cloud, false, "", rec.batch);
    impBatchDrop(rec.batch);
    impSrcDelete(rec.id); impSrcEnd(null); S.impProg = null; impBatchDone(rec.batch);
    return;
  }
  // only what names it: Retry reads the record again (the record's albums can hold a pick's bytes, never pinned here)
  S.impHeld = {id: rec.id, label: i >= 0 ? String(rec.albums[i].label || "A game") : "Your folder import", batch: rec.batch || null,
    open: openAlbum, relist, listing: i < 0};
}
export function impHeldLine(h) { return "⚠ " + h.label + " couldn't import — the app closed while reading its files."; }
export async function impHeldRetry() {
  const h = S.impHeld;
  if (!h) return false;
  if (impRunning()) { setInfo("another import is running — Retry once it is over"); return false; }
  S.impHeld = null;
  jobsNotify();
  const rec = await impSrcGet();
  let ran = false;
  if (rec && rec.id === h.id) {
    if (h.listing) { S.impListTries = (rec.listTries || 0) + 1; try { ran = !!(h.relist && await h.relist(rec)); } finally { S.impListTries = 0; } }
    else { S.impProg = {id: rec.id, albums: await impProgGet(rec.id)}; await impQueueRun(rec.albums, h.open, {id: rec.id, batch: rec.batch || null, note: rec.note || "", inbox: rec.inbox || null}); ran = true; }
  }
  if (!ran) { impSrcDelete(h.id); impSrcEnd(null); impBatchDrop(h.batch); impBatchDone(h.batch); setInfo("⚠ " + h.label + ": its files can no longer be read — import them again"); }
  return ran;
}
export function impHeldDismiss() {
  const h = S.impHeld;
  if (!h) return;
  S.impHeld = null;
  impSrcDelete(h.id); impSrcEnd(null); impBatchDrop(h.batch); impBatchDone(h.batch);
  jobsNotify();
}
// a new pick replaces the kept one (impSrcPut keeps one): the held batch is let go for good too, or the shell's re-send
// after the next reload would import the game that killed the page by itself (must-fix 2)
function impHeldGone(id) {
  const h = S.impHeld;
  if (!h || h.id === id) return;
  S.impHeld = null;
  impBatchDrop(h.batch); impBatchDone(h.batch);
}
// A batch let go while the shell may still send it again after a reload (its ledger hears done a moment later): never
// imported again from that send. localStorage, the last few batch ids: device-local bookkeeping, never song state.
export const IMP_DROPPED_KEY = "nr-imp-dropped";
function impBatchDrop(id) {
  if (!id) return;
  try { const l = JSON.parse(localStorage.getItem(IMP_DROPPED_KEY) || "[]"); localStorage.setItem(IMP_DROPPED_KEY, JSON.stringify((Array.isArray(l) ? l : []).filter(x => x !== id).concat(id).slice(-10))); } catch (err) { /* private mode: this launch's queue is gone anyway */ }
}
function impBatchDropped(id) {
  try { const l = JSON.parse(localStorage.getItem(IMP_DROPPED_KEY) || "[]"); return Array.isArray(l) && l.includes(id); } catch (err) { return false; }
}
// The app is going to the background mid-import: the jobs mirror is written NOW, not 250 ms later (jobsSave), so a
// kill in the background leaves every finished song marked done and the one in hand marked running — the resume
// skips the first and captures the second again from its start
export function impCheckpoint() {
  if (impRunning()) jobsSave(true);
}
const IMPQ_WORD = {waiting: "waiting", importing: "importing", done: "done", failed: "failed", cancelled: "cancelled", skipped: "skipped", already: "already in, skipped"};
// ---- The Retro Player's import screen (Josh, 2026-11-29, after importing FF4 + FF5 on the device). The player
// shows none of the editor's panel: every pick goes through the queue (hub.js), and the queue is drawn here as
// one screen — one thin line and bar for the whole pick, then a card per game: its header (name, "12 of 65", its
// own bar) and under it its songs, each with its own bar, in a window of their own that scrolls inside the card
// (Josh, round 4: "see the progress of all albums on the main page"). The game being imported is open and its
// window follows the song coming in; a finished game folds to its header, a waiting one shows only its header;
// a tap on a header opens or folds it. Stop import while it runs, Done after. Nothing behind it takes a tap (css:
// the whole window; impModal makes the bars inert), and nothing closes it while songs come in (impSheetClose).
// The rows are built once — every game's songs with its line, at queue start, from the titles the hub read out of
// the files' tags and playlists ("Song 12" where only the count is known) so a waiting game lists its songs with
// empty bars — and after that only what changed is written: a placeholder's name is replaced in its own node when
// the game's job names it, and this paints every frame of a capture; a node replaced between finger-down and
// finger-up loses its tap. All rows go in at once, before the list is on screen: built later, a waiting game's rows
// would push the headings under them down while he taps them. Taps reach one listener on #impplist (initCapture1, impPlayerTap), a node of the markup that never moves.
// Only real failures are shown, in plain words: a song that could not be read, a silent one, a missing library
// file. The capture's own words (length, tempo, timing, warnings) are the editor's (Josh: "unless there's an
// error importing a song, we should just get rid of all this").
// the Library folder a capture job made ("nes/castlevania"), for the shell's record of a game from iCloud; "" unknown
function impCloudFolder(job) { return job && job.chip && job.slug ? (impDirFor(job.chip) + job.slug).replace(/^albums\//, "") : ""; }
export function impQueueName(q) { // "Chrono Trigger", "3 games", or "the other import" while its files are still being read
  const n = q ? q.albums.length : 0;
  return n === 1 ? q.albums[0].label : n ? n + " games" : "the other import";
}
// The import screen goes while songs still come in (a hand-over whose first song is in: it plays): from here on the
// queue is quiet, the Library's own line says it is importing
export function impScreenLeave(q) {
  if (!q || S.impQueue !== q) return;
  q.quiet = true;
  document.getElementById("importsheet").classList.remove("on");
  impModal(false);
}
export function impRunning() { const q = S.impQueue; return !!(q && !q.done); }
// The Retro shell's copy of a batch (Caches/incoming/<batch>) goes once its import is over, resumed or not
// inbox: an Import-folder batch's answers (impInboxResults), sent first: a done with none first sends its items to
// Couldn't import (the shell's two-strikes rule for a batch the page let go)
export function impBatchDone(id, inbox) {
  const C = typeof window !== "undefined" && window.Capacitor, imp = C && C.Plugins && C.Plugins.Import;
  if (!id || !imp || !imp.done) return;
  const done = () => imp.done({batch: id}).catch(() => { /* the 7-day sweep takes it */ });
  if (inbox && imp.inboxDone) imp.inboxDone({batch: id, results: inbox}).catch(() => {}).then(done);
  else done();
}
// ---- the Import folder's answers (hub.js nativeInboxIncoming; the shell's RetroInbox.result reads them)
// The items of an album: the file(s) it was made from, each carrying the item it was claimed in (hub.js folderRef nrItem)
export function impInboxItemsOf(src) {
  if (src && src.inboxItems) return src.inboxItems; // an "already in" game, listed without its files (hub.js inboxItemsOf)
  const files = src ? (src.zipFile ? [src.zipFile] : src.folderFiles || []) : [];
  return [...new Set(files.map(f => f && f.nrItem).filter(Boolean))];
}
// pure: one answer per item — {item, ok, songs, already, reason, notNow?}. An album's songs go to its first item (another
// item whose files it used is ok with none); one stopped or never started puts its item back (notNow); a failed one gives
// its line. ran: a queue took it but never answered (cut off by another): everything not answered goes back.
export function impInboxResults(inbox, albums, unread, ran) {
  const by = new Map((inbox.items || []).map(x => [x.item, {item: x.item, ok: false, songs: 0, already: 0, reason: [], notNow: false}]));
  for (const [item, p] of Object.entries(inbox.pre || {})) {
    const r = by.get(item);
    if (!r) continue;
    r.songs += p.songs || 0; r.already += p.already || 0;
    if (p.songs || p.already) r.ok = true;
    if (p.reason) r.reason.push(p.reason);
  }
  const seen = new Set();
  for (const a of albums || []) {
    const its = impInboxItemsOf(a.src), r = by.get(its[0]);
    if (!r) continue;
    seen.add(r.item);
    if (a.st === "done" || a.st === "already") for (const it of its.slice(1)) { const o = by.get(it); if (o) { o.ok = true; seen.add(it); } }
    if (a.st === "done") { r.ok = true; r.songs += a.ok || 0; for (const b of a.bad || []) r.reason.push(a.label + " — " + b); }
    else if (a.st === "already") { r.ok = true; r.already++; }
    // a game made of several items (a set and its library, a playlist and its files: hub.js inboxLooseTops) goes the same
    // way for all of them: each says why it failed, or all go back to Import together, never split
    else if (a.st === "failed") for (const it of its) { const o = by.get(it); if (o) { o.reason.push(a.label + ": " + (a.msg || "couldn't import it")); seen.add(it); } }
    else for (const it of its) { const o = by.get(it); if (o) { o.notNow = true; seen.add(it); } } // skipped, cancelled, or never reached
  }
  for (const u of unread || []) { const r = by.get(u.item); if (r) { r.reason.push(u.line); seen.add(u.item); } }
  if (ran) for (const r of by.values()) if (!seen.has(r.item) && !(inbox.pre || {})[r.item]) r.notNow = true;
  return [...by.values()].map(r => ({item: r.item, ok: r.ok, songs: r.songs, already: r.already, reason: r.reason.join("\n"), ...(r.notNow ? {notNow: true} : {})}));
}
// the queue's answers, once (a queue cut off before its end answers nothing: hub.js answers for it)
export function impInboxSay(q) {
  if (!q || !q.inbox || q.inbox.said) return null;
  q.inbox.said = true;
  return impInboxResults(q.inbox, q.albums, q.unread, !!q.stop); // stopped while listing: items never reached go back (review 4)
}
const impInboxKept = x => ({batch: x.batch, items: x.items, pre: x.pre}); // what the kept record holds of it
// an import of his ended (or a resume found nothing): items that waited in the Import folder may start now
export function impInboxNudge() {
  const C = typeof window !== "undefined" && window.Capacitor, imp = C && C.Plugins && C.Plugins.Import;
  if (S.inboxWaiting && S.inboxWaiting.n && imp && imp.inboxScan) imp.inboxScan({auto: true}).catch(() => {}); // auto: a watcher-level look (a Stop's hold stays)
}
// a batch the shell sent again after a page reload: true when this page's import or the kept one already holds it
export async function impBatchHeld(id) {
  const q = S.impQueue;
  if (q && !q.done && q.batch === id) return true;
  if (id && impBatchDropped(id)) return true;
  const rec = await impSrcGet();
  return !!(rec && rec.batch === id);
}
// Stop while the Retro shell copies a folder (its Import plugin's cancelIncoming): the game being copied finishes
export function impCopyStop(c) {
  if (!c || c.stop) return;
  c.stop = true;
  const C = typeof window !== "undefined" && window.Capacitor, imp = C && C.Plugins && C.Plugins.Import;
  if (imp && imp.cancelIncoming) imp.cancelIncoming({batch: c.batch}).catch(() => { /* an older shell: the copy runs to its end */ });
}
// the shell's folder copy, before the games are read (hub.js nativeProgress): "Looking in Rips… 212 files", then
// "Copying game 3 of 40 · Axelay/01 Axelay.spc"
export function impCopyLine(c) {
  if (c.stop) return "Stopping after this game…";
  if (c.phase !== "copying") return "Looking in " + (c.name || "the folder") + "…" + (c.found ? " " + c.found + " music file" + (c.found === 1 ? "" : "s") : "");
  return "Copying game " + Math.min((c.game || 0) + 1, c.games || 1) + " of " + (c.games || 1) + (c.name ? " · " + c.name.split("/").slice(-2).join("/") : "");
}
// The player's own sheet (#playersheet) is a modal dialog too: left live, WebKit picks it (the first in the page) as
// THE modal and hides the import screen from VoiceOver and the UI tests while it is drawn on top. Inert, it is out.
export function impModal(on) {
  if (!PLAYER) return;
  for (const id of ["playerbar", "playerdock", "trackrow", "playersheet"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
  }
}
// The screen stays awake while songs come in (Wake Lock: WKWebView from iOS 16.4). Refused or missing, the
// import runs on. The system drops the lock when the page is hidden; initCapture1 asks again when it is back.
// The app shell also turns the idle timer off (its KeepAwake plugin, app-player AppDelegate.swift): a web wake
// lock inside an app's web view is not one iOS always honours. An older shell without it: the web lock alone.
export function impKeepAwake(on) {
  try {
    const C = typeof window !== "undefined" && window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform()) nativeCall("KeepAwake", "set", {on: !!on}).catch(() => { /* an older shell */ });
  } catch (err) { /* not the app */ }
}
export async function impWake(on) {
  if (!PLAYER) return;
  impKeepAwake(on);
  if (!on) {
    const w = S.impWakeLock;
    S.impWakeLock = null;
    if (w && w.release) try { await w.release(); } catch (err) { /* already let go */ }
    return;
  }
  if (S.impWakeLock || typeof navigator === "undefined" || !navigator.wakeLock) return;
  const hold = S.impWakeLock = {}; // stands in while the request is out: a second ask makes no second lock
  try {
    const w = await navigator.wakeLock.request("screen");
    if (S.impWakeLock === hold) S.impWakeLock = w; else w.release().catch(() => { /* gone */ });
  } catch (err) { if (S.impWakeLock === hold) S.impWakeLock = null; }
}
export const impPut = (el, text) => { if (el.textContent !== text) el.textContent = text; };
export const impShow = (el, on) => { const v = on ? "" : "none"; if (el.style.display !== v) el.style.display = v; };
export const impSongs = n => n + (n === 1 ? " song" : " songs");
export const impEffectsWord = n => n + (n === 1 ? " sound effect" : " sound effects");
// a finished game's sound effects (#1630 §3.5), counted once: the tracks its stubs call effects (his mark or the
// verdict); a game that is all effects plays them as songs (playerFxSplit), so it counts none
export function impAlbumFx(a) {
  if (a.fxN != null) return a.fxN;
  const keys = a.job ? a.job.items.filter(x => x.st === "done" && x.key).map(x => x.key) : [];
  const n = keys.filter(draftIsEffect).length;
  if (a.st === "done" || a.st === "failed" || a.st === "cancelled") a.fxN = n === keys.length ? 0 : n; // settled: the stubs no longer change under it
  return n === keys.length ? 0 : n;
}
export function impFxLine(q) { // the finished screen's one line about effects, or "" when none came in
  if (!q || !q.done) return "";
  let fx = 0, games = 0;
  for (const a of q.albums) { if (a.st !== "done") continue; const n = impAlbumFx(a); if (n) { fx += n; games++; } }
  if (!fx) return "";
  const where = q.albums.length > 1 ? ", in " + games + " of the games" : "";
  return S.player && S.player.fx === "play" ? "Also " + impEffectsWord(fx) + where + " — they play with the songs. Change it in Settings."
    : "Also " + impEffectsWord(fx) + where + ". They are at the bottom of " + (q.albums.length > 1 ? "each game" : "the game") + ", and Play, Next and Shuffle skip them.";
}
export const impResumeAt = a => { const N = a.job.items.length; return Math.min(impSeen(a) + 1, N) + " of " + N; }; // "45 of 92": the song coming in
export const impSeen = a => a.job ? a.job.items.filter(x => x.st === "done" || x.st === "failed" || x.st === "silent").length : 0;
// a failure in plain words: the one cause he can fix himself is named (a library file left out of the pick)
export function impPlainLib(msg) { const m = /needs its library file (\S+)/.exec(msg || ""); return m ? "Missing its library file " + m[1] + " — pick it together with the songs" : ""; }
export function impPlainSong(msg) { return msg === IMP_CRASH_MSG ? "Skipped — the app closed twice while importing this song" : impPlainLib(msg) || (/^this .*so this song was left out$/.test(msg || "") ? msg[0].toUpperCase() + msg.slice(1) : "") || "Couldn't read this song"; } // a reader that refuses a song says why itself
export function impPlainGame(a) {
  if (a.src && a.src.failed) return a.src.failed; // a zip or archive that could not be read: why, in its own words
  if (a.gone) return "Its files can no longer be read — import the same files again to bring in the rest";
  const items = a.job ? a.job.items : [];
  if (items.some(x => x.st === "failed")) return ""; // its songs say why, each on its own row
  if (items.length && items.every(x => x.st === "silent")) return "No music in this game — nothing imported";
  if (/another capture/.test(a.msg || "")) return "Another import was running — pick this game again after it";
  return impPlainLib(a.msg) || "This game couldn't be read";
}
const mkEl = (tag, cls) => { const el = document.createElement(tag); el.className = cls; return el; };
export function impPlayerLine(a, gi) { // one game's card: its header (a button: a tap opens or folds its songs, with its own bar), a playlist that leaves songs out (importPlaylistNote), a failure of the game itself, its songs' window
  const row = mkEl("div", "ipg"), head = mkEl("button", "ipgh"), name = mkEl("span", "ipgn"), count = mkEl("span", "ipgc"), mark = mkEl("span", "ipgm");
  const bar = mkEl("div", "impbar ipgbar"), note = mkEl("div", "ipgnote"), err = mkEl("div", "ipgerr"), wrong = mkEl("div", "ipgwrong"), songs = mkEl("div", "ipgsongs");
  note.textContent = a.note || "";
  note.style.display = a.note ? "" : "none";
  head.type = "button";
  head.dataset.act = "fold";
  head.dataset.g = String(gi);
  mark.setAttribute("aria-hidden", "true");
  bar.setAttribute("aria-hidden", "true");
  err.style.display = "none";
  wrong.style.display = "none";
  head.append(name, count, mark, bar);
  row.append(head, note, err, wrong, songs);
  const n = a.titles ? a.titles.length : a.count || 0;
  const rows = Array.from({length: n}, (_, i) => impPlayerSong({label: (a.titles && a.titles[i]) || "Song " + (i + 1)}));
  for (const r of rows) songs.appendChild(r.row);
  a.ui = {row, head, name, count, mark, bar, err, wrong, songs, rows: n ? rows : null, named: false, painted: null, w: -1};
  return row;
}
// open: the game being imported; folded: every other one. A tap holds his choice until the game's state changes
// (a game he opened while it waited folds when it is done, like the rest)
export function impOpen(a) { return a.open != null && a.openSt === a.st ? a.open : a.st === "importing"; }
// the game's job is here: its songs as the capture names them, written into the rows already there (same nodes);
// a song the queue did not know of gets a row, a row the capture has no song for is hidden
export function impPlayerNames(a) {
  const u = a.ui, items = a.job.items, rows = u.rows || [];
  items.forEach((it, i) => {
    if (rows[i]) { impPut(rows[i].name, it.label || ""); return; }
    const r = impPlayerSong(it);
    rows.push(r);
    u.songs.appendChild(r.row);
  });
  for (const r of rows.splice(items.length)) impShow(r.row, false);
  u.rows = rows;
  u.named = true;
}
export function impPlayerSong(it) { // one song: its name, its mark, its own bar, and what went wrong if anything did
  const row = mkEl("div", "ips"), top = mkEl("div", "ipstop"), name = mkEl("span", "ipsn"), mark = mkEl("span", "ipsm"), bar = mkEl("div", "impbar ipsbar"), err = mkEl("div", "ipserr");
  name.textContent = it.label || "";
  mark.setAttribute("aria-hidden", "true");
  bar.setAttribute("aria-hidden", "true");
  err.style.display = "none";
  top.append(name, mark);
  row.append(top, bar, err);
  return {row, name, mark, bar, err, st: null, w: -1, msg: ""};
}
const IMPP_ST = {running: "importing", done: "done", failed: "failed", silent: "silent", cancelled: "skipped", interrupted: "skipped"};
const IMPP_MARK = {waiting: "waiting", importing: "", done: "✓", failed: "✗", silent: "–", skipped: "not imported"};
export function impPlayerSongPaint(r, it) { // writes only what changed since the last frame
  const st = IMPP_ST[it.st] || "waiting";
  if (r.st !== st) { r.st = st; r.row.dataset.st = st; r.mark.textContent = IMPP_MARK[st]; }
  const w = st === "importing" ? Math.round((it.pct || 0) * 100) : st === "waiting" || st === "skipped" ? 0 : 100;
  if (r.w !== w) { r.w = w; jobBarSet(r.bar, w / 100); }
  const msg = st === "failed" ? impPlainSong(it.msg) : st === "silent" ? "This song is silent — skipped" : "";
  if (r.msg !== msg) { r.msg = msg; r.err.textContent = msg; r.err.style.display = msg ? "" : "none"; }
}
export function impPlayerAlbum(a) {
  const u = a.ui, items = a.job ? a.job.items : [], N = items.length || a.count || 0, seen = impSeen(a);
  const ok = items.filter(x => x.st === "done").length, bad = items.filter(x => x.st === "failed").length;
  const badText = bad ? ok + " of " + N + " · " + bad + " couldn't be read" : "";
  if (u.row.dataset.st !== a.st) u.row.dataset.st = a.st;
  impPut(u.name, a.label);
  impPut(u.count, a.st === "importing" ? (a.job ? seen + " of " + N : "reading…") : a.st === "done" ? badText || (impAlbumFx(a) ? impSongs(ok - impAlbumFx(a)) + " · " + impEffectsWord(impAlbumFx(a)) : impSongs(ok))
    : a.st === "cancelled" ? "stopped at " + ok + " of " + N : a.st === "skipped" ? "not imported" : a.st === "failed" ? badText
    : a.st === "waiting" ? "Waiting" + (a.count ? " · " + impSongs(a.count) : "") : a.st === "already" ? "already in, skipped" : "");
  impPut(u.mark, a.st === "done" || a.st === "already" ? "✓" : a.st === "failed" ? "✗" : a.st === "cancelled" || a.st === "skipped" ? "–" : "");
  const w = Math.round(100 * (a.st === "importing" ? (a.job ? jobFraction(a.job) : 0) : a.st === "done" || a.st === "already" ? 1 : a.job && N ? seen / N : 0));
  if (u.w !== w) { u.w = w; jobBarSet(u.bar, w / 100); }
  if (a.job && !u.named) impPlayerNames(a);
  if (u.rows && (a.st === "importing" || u.painted !== a.st)) { // a finished game is painted once more, then left alone
    u.painted = a.st;
    const none = {st: a.st === "skipped" || a.st === "cancelled" ? "cancelled" : a.st === "done" || a.st === "already" ? "done" : ""}; // a game that never opened: its songs wait, or were not imported; done = in before the app closed (impQueueRun's resume)
    u.rows.forEach((r, i) => impPlayerSongPaint(r, a.job ? items[i] : none));
  }
  const wrong = a.st === "done" && S.impQueue && S.impQueue.done ? impCheckSay(impCloudFolder(a.job)) : ""; // what the test of it found (./import-check.js); a good album: nothing
  impPut(u.wrong, wrong); impShow(u.wrong, !!wrong);
  if (wrong) { impPut(u.mark, "⚠"); (u.rows || []).forEach((r, i) => { if (items[i] && impCheckBad(impCloudFolder(a.job), items[i].key)) { impPut(r.mark, "⚠"); r.row.dataset.wrong = "1"; } }); }
  if (!!wrong !== (u.row.dataset.wrong === "1")) u.row.dataset.wrong = wrong ? "1" : "";
  const gerr = a.st === "failed" ? impPlainGame(a) : "";
  impPut(u.err, gerr);
  impShow(u.err, !!gerr);
  const open = impOpen(a);
  impShow(u.songs, open && !(a.st === "failed" && !a.job)); // a game that could not be opened lists nothing: its line says why
  const exp = open ? "true" : "false";
  if (u.head.getAttribute("aria-expanded") !== exp) u.head.setAttribute("aria-expanded", exp);
}
// The songs' window: as many rows as leave room for every game's header beside the open game's window — ten at
// most, four at least (a small phone scrolls the cards themselves). Worked out again when the screen's height changes.
export const IMP_ROW = 39, IMP_HEAD = 58, IMP_GAP = 10;
export function impWindow(q, box) {
  const H = box.clientHeight || 0, n = q.albums.length;
  if (!H || (q.winH === H && q.winN === n)) return;
  q.winH = H; q.winN = n;
  const avail = H - n * IMP_HEAD - (n - 1) * IMP_GAP - 20;
  q.winRows = Math.max(4, Math.min(10, Math.floor(avail / IMP_ROW)));
  box.style.setProperty("--ipwin", q.winRows * IMP_ROW + 4 + "px");
}
// the song being imported stays in view in its game's window — until he scrolls that window away; scrolled back
// to it, it follows again. The page itself is not scrolled for a song: only the window is.
export function impActiveRow(q) {
  const a = q.albums[q.cur];
  if (!a || !a.ui || !a.ui.rows || !a.job || !impOpen(a)) return null;
  const i = a.job.items.findIndex(x => x.st === "running");
  return i < 0 || !a.ui.rows[i] ? null : {a, key: i, row: a.ui.rows[i].row};
}
export function impInView(box, row) {
  const top = row.offsetTop || 0, h = row.offsetHeight || 0, at = box.scrollTop || 0;
  return top >= at && top + h <= at + (box.clientHeight || 0);
}
export function impFollow(q) {
  const act = impActiveRow(q);
  if (!act) return;
  const a = act.a, box = a.ui.songs;
  if (a.followKey === act.key) return;
  a.followKey = act.key;
  if (a.follow === false) return;
  // the current song rides a third of the way down, one row per song, gliding: waiting until it fell out of
  // view and then moving it a third of a window read as a jump (Josh, iPhone)
  const target = Math.max(0, Math.round((act.row.offsetTop || 0) - (box.clientHeight || 0) / 3));
  if (Math.abs(target - (box.scrollTop || 0)) < 2) return;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!still && typeof box.scrollTo === "function") {
    a.glideUntil = Date.now() + 700; // a smooth scroll fires many scroll events; they are ours, not his
    box.scrollTo({top: target, behavior: "smooth"});
    a.scrollSet = target;
  } else {
    box.scrollTop = target;
    a.scrollSet = box.scrollTop; // the scroll event this raises is ours, not his (read back: the browser clamps it)
  }
}
// a game's window scrolled (scroll does not bubble: #impplist hears it in the capture phase); the list itself
// scrolling is no song's business
export function impPlayerScroll(e) {
  const q = S.impQueue, box = e && e.target;
  if (!PLAYER || !q || q.done || !box) return;
  const a = q.albums.find(x => x.ui && x.ui.songs === box);
  if (!a) return;
  if (a.glideUntil && Date.now() < a.glideUntil) return;
  if (a.scrollSet != null && Math.abs((box.scrollTop || 0) - a.scrollSet) <= 2) { a.scrollSet = null; return; }
  a.scrollSet = null;
  const act = impActiveRow(q);
  if (act && act.a === a) a.follow = impInView(box, act.row);
}
// every tap in the list lands here (delegated: a song's row is never a button, a game's header is)
export function impPlayerTap(e) {
  const q = S.impQueue, t = e && e.target && (e.target.closest ? e.target.closest("[data-act]") : e.target);
  if (!PLAYER || !q || !t || !t.dataset || t.dataset.act !== "fold") return;
  const a = q.albums[+t.dataset.g];
  if (!a || !a.ui || a.ui.head !== t) return;
  a.open = !impOpen(a); a.openSt = a.st;
  if (a.open) { a.follow = true; a.followKey = null; } // opened again: it shows the song coming in
  impPlayerPaint();
}
export function impPlayerPaint() {
  if (!PLAYER) return;
  const q = S.impQueue, box = document.getElementById("impplist");
  if (!q || !box) return;
  if (!q.lines) { q.lines = true; box.innerHTML = ""; box.scrollTop = 0; q.albums.forEach((a, i) => box.appendChild(impPlayerLine(a, i))); }
  impWindow(q, box);
  let total = 0, seen = 0, weight = 0, ok = 0, bad = 0;
  for (const a of q.albums) {
    impPlayerAlbum(a);
    const N = a.job ? a.job.items.length : a.st === "waiting" || a.st === "importing" ? a.count || 0 : 0, s = impSeen(a); // a game that never opened has no songs to count
    total += N; seen += s;
    weight += a.st === "importing" && a.job ? jobFraction(a.job) * N : a.st === "done" || a.st === "failed" ? N : s;
    if (a.job) { ok += a.job.items.filter(x => x.st === "done").length; bad += a.job.items.filter(x => x.st === "failed").length; }
  }
  const cur = q.albums[q.cur], n = q.albums.length;
  const vague = q.albums.some(a => a.st === "waiting" && !a.count); // a file that only says how many songs it holds once it is opened
  const stopped = !!q.stop || q.albums.some(a => a.st === "cancelled");
  const lead = cur && n > 1 ? "Album " + (q.cur + 1) + " of " + n + " · " : "";
  impPut(document.getElementById("impptitle"), q.done ? (stopped ? "Import stopped" : ok ? "Import finished"
    : q.albums.length && q.albums.every(a => a.src && a.src.failed && !a.src.empty) ? (n === 1 ? "Couldn't open it" : "Couldn't open any of them") // archives or zips that could not be read
    : q.albums.length && q.albums.every(a => a.st === "already") ? "Everything was already in" : "Nothing was imported")
    : q.stop ? "Stopping…"
    : cur && cur.resumed && cur.job ? lead + "Resuming " + cur.label + " import — " + impResumeAt(cur) // the album the app closed in, carrying on (impResumeBoot)
    : cur && cur.resumed ? lead + "Resuming " + cur.label + " import…"
    : cur && cur.job ? (lead || "Importing ") + (vague ? "song " + (seen + 1) : seen + " of " + impSongs(total))
    : cur && q.unpack != null ? lead + (lead ? "unpacking " : "Unpacking ") + cur.label + "… " + Math.round(q.unpack * 100) + "%" // an archive (hub.js archivePickAlbums)
    : cur ? lead + (lead ? "reading " : "Reading ") + cur.label + "…"
    : q.copy ? impCopyLine(q.copy)
    : q.reading && q.reading.of ? (q.unpack != null ? "Unpacking " : "Reading ") + (q.folderNote != null ? "game " : "file ") + Math.min(q.reading.at + 1, q.reading.of) + " of " + q.reading.of + "…" + (q.unpack != null ? " " + Math.round(q.unpack * 100) + "%" : "") : "Getting ready…");
  const game = document.getElementById("imppgame"); // after the import: what it left in the Library (while it runs the cards say it)
  const named = q.replacedNames || []; // what a replace moved aside, while Undo is there to see it (F6)
  impPut(game, q.done ? [impTally(q), q.folderNote || "", q.undone ? "old versions back" : named.length ? named.slice(0, 3).join(", ") + (named.length > 3 ? " and " + (named.length - 3) + " more" : "") : "", ok ? impSongs(ok) + " in your Library" + (bad ? " · " + bad + " couldn't be read" : "") : "", impUnopened(q)].filter(Boolean).join(" · ") : "");
  impShow(game, !!q.done);
  const fxLine = impFxLine(q), fxBox = document.getElementById("imppfx");
  if (fxBox) { impPut(document.getElementById("imppfxtext"), fxLine); impShow(fxBox, !!fxLine); impShow(document.getElementById("imppfxplay"), !!fxLine && !(S.player && S.player.fx === "play")); }
  jobBarSet(document.getElementById("imppbar"), q.done && !stopped ? 1
    : q.copy ? (q.copy.of ? q.copy.copied / q.copy.of : 0)
    : vague ? (Math.max(0, q.cur) + (cur && cur.job ? jobFraction(cur.job) : 0)) / n : total ? weight / total : 0);
  const stopping = q.stop || (q.copy && q.copy.stop);
  const stop = document.getElementById("imppstop"), label = stopping ? "Stopping…" : "Stop import";
  if (q.stopLabel !== label) { q.stopLabel = label; setControl("imppstop", {label}); }
  stop.disabled = !!stopping;
  impShow(stop, !q.done);
  impShow(document.getElementById("imppdone"), !!q.done);
  impShow(document.getElementById("imppundo"), !!(q.done && q.trash && q.trash.length)); // a replace moved old songs aside: they can come back
  const play = q.done ? impPlayTarget(q) : null; // ▶ Play (player.js playerPlayImported) when something came in to play
  impShow(document.getElementById("imppplay"), !!play);
  document.getElementById("imppdone").classList.toggle("primary", !play);
  if (cur && cur.ui && q.cardCur !== q.cur) { // the next game's turn: its card is brought into view once, if it is below the fold
    q.cardCur = q.cur;
    const r = cur.ui.row, top = r.offsetTop || 0, at = box.scrollTop || 0;
    if (top < at || top + (r.offsetHeight || 0) > at + (box.clientHeight || 0)) box.scrollTop = top;
  }
  if (!q.done) impFollow(q);
}
// Stop import: asked first, in the app's own confirm. Yes cancels the game being imported through its job (the
// capture stops at its next step; songs already in keep their drafts) and the queue starts none of the rest.
export async function impStopAsk() {
  const q = S.impQueue;
  if (!q || q.done || q.stop) return;
  if (q.copy) { // the Retro shell is still copying a folder: the game being copied finishes, and what came in imports
    const c = q.copy;
    if (c.stop) return;
    if (!(await appConfirm("Stop copying?", "The game being copied finishes. Games copied so far are imported; the rest are left in the folder.", "Stop", "Keep going"))) return;
    if (q.copy !== c) { if (!q.done && !q.stop) return impStopAsk(); return; } // the copy ended while the question was up: it is the import now
    impCopyStop(c);
    impPlayerPaint();
    return;
  }
  if (!(await appConfirm("Stop importing?", "Songs already imported stay in your Library.", "Stop import", "Keep importing"))) return;
  if (S.impQueue !== q || q.done) return; // it finished while the question was up
  q.stop = true;
  const a = q.albums[q.cur];
  if (a && a.job && (a.job.state === "running" || a.job.state === "queued")) jobCancel(a.job.id);
  impPlayerPaint();
}
// ▶ Play on the finished import screen: the folder of the first game that came in, in the screen's order; when none
// did because each was "already in, skipped", the first of those. Nothing came in (all failed, or stopped before the
// first game finished): null, and no Play.
export function impPlayTarget(q) {
  if (!q || !q.done) return null;
  for (const a of q.albums) if (a.st === "done" && a.ok > 0 && a.job) return impDirFor(a.job.chip) + (a.job.slug || "");
  for (const a of q.albums) if (a.st === "already" && a.src && a.src.zipKey) { const d = impZipKnown(a.src.zipKey); if (d && d.length) return d[0]; }
  return null;
}
export function impReplaceNote(a, r) { // what a finished replace tells the tally (impTally)
  if (r.full) a.keptOld = true; // the safety copy could not be written: nothing moved, and the zip is not remembered (F8)
  else if (r.removed.length) a.replaced = r.removed.length; // "updated" only when old songs moved aside (night-roll#21)
  else if (r.stayed) a.keptNoted = true; // none moved: every old song left has his notes, the new ones came in beside them
}
// the finished pick's archives or zips that could not be opened (hub.js packFailed), counted in the summary line
export function impUnopened(q) {
  const n = q.albums.filter(a => a.src && a.src.failed && !a.src.empty).length, none = q.albums.filter(a => a.src && a.src.empty).length;
  return [n ? n + (n === 1 ? " file" : " files") + " couldn't be opened" : "", none ? none + (none === 1 ? " file has" : " files have") + " no game music" : ""].filter(Boolean).join(" · ");
}
// the finished pick in games (Josh #1584, a whole library picked again): "38 updated, 359 unchanged", new games first
export function impTally(q) {
  const n = st => q.albums.filter(st).length;
  const done = q.albums.filter(a => a.st === "done");
  const kept = done.filter(a => a.keptOld).length; // F8: the safety copy did not fit, the old songs are still beside the new (nothing moved: not "updated")
  const noted = done.filter(a => !a.keptOld && !(a.replaced > 0) && a.keptNoted).length; // nothing moved: the old songs left all have his notes
  const upd = done.filter(a => !a.keptOld && a.replaced > 0).length, fresh = done.length - kept - noted - upd, same = n(a => a.st === "already");
  if (!upd && !same && !kept && !noted) return "";
  const beside = (k, why1, whyN) => k + " added, " + (k === 1 ? "old version kept (" + why1 + ")" : "old versions kept (" + whyN + ")");
  return [fresh ? fresh + " new" : "", upd ? upd + " updated" : "", kept ? beside(kept, "storage full", "storage full") : "",
    noted ? beside(noted, "it has your notes", "they have your notes") : "", same ? same + " unchanged" : ""].filter(Boolean).join(", ");
}
export function impUndoReplaced() { // Undo updates: the songs a replace moved aside come back beside the new ones
  const q = S.impQueue;
  if (!q || !q.done || !q.trash || !q.trash.length) return;
  const r = impTrashUndo(q.trash);
  q.trash = r.left; // what did not come back stays undoable (F4)
  if (!r.left.length) q.undone = true;
  setInfo(r.left.length ? r.back + " of " + r.of + " put back — storage is full" : "the old versions are back beside the new ones");
  impQueuePaint();
}
export function impPlayerDone() { // Done: the screen goes and the Library — where the songs landed — opens
  if (impRunning()) return;
  impSheetClose();
  S.player.libToList = true; // the list, where the new games are — not the open song's game page (#1621)
  const lib = document.getElementById("playerlib");
  if (lib) lib.click();
}
export function impQueuePaint() {
  if (PLAYER) { impPlayerPaint(); return; } // the player's own screen; the editor's album list is not shown there
  const box = document.getElementById("impqueue");
  if (!box) return;
  const q = S.impQueue;
  box.innerHTML = "";
  box.style.display = q && q.albums.length > 1 ? "" : "none";
  if (!q || q.albums.length < 2) return;
  q.albums.forEach((a, i) => {
    const r = document.createElement("div");
    r.className = "iq";
    r.dataset.st = a.st;
    if (i === q.cur) r.setAttribute("aria-current", "true");
    const nm = document.createElement("span"); nm.className = "iqn"; nm.textContent = a.label;
    const ct = document.createElement("span"); ct.className = "iqc";
    ct.textContent = a.st === "done" ? a.ok + (a.ok === 1 ? " song" : " songs") : a.st === "importing" && a.count ? a.ok + " of " + a.count : a.count ? a.count + " tracks" : "";
    const st = document.createElement("span"); st.className = "iqs"; st.textContent = IMPQ_WORD[a.st] || a.st;
    if (a.st === "failed" && a.msg) st.title = a.msg;
    r.append(nm, ct, st);
    box.appendChild(r);
  });
}
export function initCapture1() {
  JOB_KINDS.capture = {
    label: j => "Capture · " + j.title,
    open: j => { // the panel, if this session is still the one; else say what a retry needs
      if (S.nsfSess && S.nsfSess.slug === j.slug) { document.getElementById("importsheet").classList.add("on"); return; }
      setInfo(j.title + ": " + jobProgress(j) + " — the files are no longer open; Import them again to continue (captured tracks are kept)");
    },
    retry: j => { // what is not done, in the same session; a re-import of the same set attaches by slug
      if (!(S.nsfSess && S.nsfSess.slug === j.slug)) { setInfo(j.title + ": Import the same files again, then Capture all — tracks already captured are skipped"); return; }
      const left = (j.ns || []).filter((n, i) => !(j.items[i] && j.items[i].st === "done"));
      if (!left.length) { setInfo(j.title + ": nothing left to capture"); return; }
      document.getElementById("importsheet").classList.add("on");
      captureJobStart(left, impStatus);
    },
  };
  document.getElementById("impall").addEventListener("click", e => { // e unused; kept so tools/split/boot-order's snapshot line is unchanged
    if ((S.nsfSess && S.nsfSess.allDone) || (S.impQueue && S.impQueue.done)) { document.getElementById("importsheet").classList.remove("on"); return; }
    if (!S.nsfSess) return;
    impCaptureAll();
  });
  document.getElementById("impclose").addEventListener("click", () =>
    impSheetClose()); // captures live on as drafts
  document.getElementById("imppstop").addEventListener("click", () => { impStopAsk(); });
  document.getElementById("imppdone").addEventListener("click", () => impPlayerDone());
  document.getElementById("imppundo").addEventListener("click", () => impUndoReplaced());
  document.getElementById("impplist").addEventListener("click", e => impPlayerTap(e));
  document.getElementById("impplist").addEventListener("scroll", e => impPlayerScroll(e), true);
  if (PLAYER) document.addEventListener("visibilitychange", () => { // back on screen mid-import: the system let the wake lock go while the page was hidden
    if (document.visibilityState === "visible" && impRunning()) { S.impWakeLock = null; impWake(true); }
    if (document.visibilityState === "hidden") impCheckpoint(); // going to the background: iOS may end the app there
  });
  document.getElementById("impcommit").addEventListener("click", e => {
    const btn = e.currentTarget;
    const slug = S.nsfSess && S.nsfSess.slug;
    const job = publishJobStart(slug || null, slug ? importDraftKeys().filter(k => k.split("/")[2] === slug) : importDraftKeys(), impStatus);
    if (!job) return;
    btn.disabled = true;
    const off = jobsOnChange(() => { if (job.state === "running") return; off(); btn.disabled = false; });
  });
   document.getElementById("fileimpcommit").addEventListener("click", e => {
    const btn = e.currentTarget;
    const job = publishJobStart(null, importDraftKeys(), fileStatus);
    if (!job) return;
    btn.disabled = true;
    const off = jobsOnChange(() => {
      if (job.state === "running") return;
      off();
      btn.disabled = false;
      const n = importDraftKeys().length;
      btn.style.display = n ? "" : "none";
      btn.textContent = publishLabel("import (" + n + ")");
    });
  });
}

// One chip file's composer credit, through the reader the chip loads for playback (tools/credit.mjs is the rule):
// a PSF family file by its tags alone, any other by its reader's `credit`. "" when it names no one or will not read.
export function impFileCredit(M, kind, bytes) {
  try {
    if (M.psfFileCredit && /^(psf|psf2|usf)$/.test(kind)) return M.psfFileCredit(bytes);
    const c = CHIPS[kind], parse = c && c.parse ? c.parse(M) : null;
    const p = parse ? parse(bytes) : null;
    const s = p && typeof p.credit === "string" ? p.credit : "";
    return M.cleanCredit ? M.cleanCredit(s) : s.trim();
  } catch (err) { return ""; }
}
// Songs imported before IMP_CREDIT_STUBS get their credit once (docs/plans/2026-12-03-retro-composers.md §6), from the
// chip file the device kept for chip audio: a one-file album's header, or each song's own file (a PS1 set's song with
// no tag of its own: its library's). Headers only, no emulation. Runs ONLY while the song store is live: elsewhere the
// stubs are in localStorage, which has no room for the names (plan §3); it tries again next launch. One album per
// turn, yielding between albums, stopping when an import starts; an album done is never read again (creditV). The
// stub gains composer (when the file names someone) + creditV and nothing else changes; composerUser is never touched.
// Not kept on the device (no record, a Genesis .vgm): left unmarked, for a re-import. → how many songs were marked.
export const IMP_CREDIT_V = 1; // = tools/credit.mjs CREDIT_V (tests/credit.test.mjs holds the two equal)
export async function impCreditsBackfill() {
  if (kvState().mode !== "live") return 0;
  const stubOf = k => { try { return JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { return null; } };
  const due = d => !!d && !!d.capture && !(d.creditV >= IMP_CREDIT_V);
  const dirs = {};
  for (const k of importDraftKeys()) if (due(stubOf(k))) { const f = k.slice(0, k.lastIndexOf("/") + 1); (dirs[f] = dirs[f] || []).push(k); }
  let done = 0;
  for (const [dir, keys] of Object.entries(dirs)) {
    if (impRunning() || kvState().mode !== "live") return done;
    await new Promise(r => setTimeout(r, 0)); // one album a turn: the Library stays live while it reads
    const slug = dir.replace(/\/$/, "").split("/").pop();
    let rec = null; try { rec = await idbNsfGet(slug); } catch (err) { rec = null; }
    const kind = rec && rec.chip, c = kind && CHIPS[kind];
    if (!c) continue;
    let M = null; try { M = await chipModules(kind); } catch (err) { M = null; }
    if (!M || !M.cleanCredit || impRunning()) continue;
    const seen = new Map(); // a one-file album: one header for every song
    const fileCredit = b => { if (!seen.has(b)) seen.set(b, impFileCredit(M, kind, b)); return seen.get(b); };
    let lib = null;
    const libCredit = () => { if (lib === null) lib = (rec.libs && M.psfFileCredit ? Object.values(rec.libs).map(b => b ? M.psfFileCredit(b) : "").find(Boolean) : "") || ""; return lib; };
    const marks = [];
    for (const k of keys) {
      const base = k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, ""), t = rec.tracks && rec.tracks[base];
      const bytes = c.perFile ? t && typeof t === "object" && t.bytes : rec.bytes;
      if (!bytes) continue; // its file is gone: nothing to read, the stub is left as it is
      let composer = fileCredit(bytes);
      if (!composer && c.perFile && rec.libs) composer = libCredit();
      marks.push([k, composer]);
    }
    for (const [k, composer] of marks) {
      const d = stubOf(k);
      if (!due(d)) continue; // written since the read (a re-import): it keeps what it has
      const next = {...d, creditV: IMP_CREDIT_V};
      if (composer) next.composer = composer; else delete next.composer;
      try { songLS.setItem(draftStoreKey(k), JSON.stringify(next)); done++; } catch (err) { return done; }
    }
    if (marks.length && S.player && S.player.credits) delete S.player.credits["loc:" + folderOf(keys[0])]; // the game's lines read again
  }
  return done;
}
// N64 songs read again after the reader learned their game's song table (#3675): Mario Party 2 and 3 came in as one song
// over and over — the one left in the rip's memory. A stub without this readRev has not been looked at since; the
// reader itself says whether a set needs it (sequenceOfSet's res.readRev: the revision that first read that kind of
// table), so no game is named here and every other N64 album is only marked. From the chip files kept for chip audio,
// one song a turn, never beside an import. A song read again gets its new notes, tempo, length and loop note, its
// measured loudness is forgotten and its effect verdict asked again; its key, title, place, composer, his own marks,
// annotations and lists stay. The stub is written last, so a song cut short is read again. → how many songs changed.
// PlayStation songs the same way since #3698 (beeps for instruments, one tune for a whole album): there the reader
// answers for each song (psfSong's readRev), one album can hold both kinds.
// Game Boy songs too (#3699): the reader told every driver that all channels play, so some never started an instrument,
// and played one speed whatever the driver set. gbsReadsAgain runs the song and says whether it heard anything else;
// the others are only marked. Every Game Boy song's measured loudness is forgotten: the drums sound different. NES songs
// (#3707) the same way: a driver that asks $4015 for its samples was told there are none, and cut them itself.
export const IMP_READ_REV = 1;
const impReadOnce = async (sess, bytes, parsed, slot, secs, stated, abort) => {
  const w = await capWorkerCapture(sess, {bytes, fileName: "", slot, secs, stated}, () => {}, abort);
  return w ? w.cap : captureChipTrack(sess.chip, sess.M, parsed, slot, secs, null, stated);
};
// one song of a one-file album for impReaderBackfill: "same" when the reader hears what it always did, else its new
// capture. The length its file stated is not kept: a song that did not loop ends where it ended, one that did finds its
// loop again.
async function impReadSlotAgain(sess, tr, key, abort) {
  const M = sess.M, bytes = tr.bytes || sess.bytes, parsed = CHIPS[sess.chip].parse(M)(bytes), was = Math.max(1, tr.secs || 75);
  const again = await M[sess.chip === "gbs" ? "gbsReadsAgain" : "nsfReadsAgain"](parsed, tr.n, Math.min(300, was), abort);
  if (again === null) throw new Error("stopped");
  if (!again) return "same";
  const read = (secs, stated) => impReadOnce(sess, bytes, parsed, tr.n, secs, stated, abort);
  const secs = Math.max(12, Math.min(300, Math.ceil(was * 2.5 + 4))), looped = /"loop: \d/.test(songLS.getItem("ff1roll-notes-" + key) || "");
  const cap = looped ? await read(secs, 0) : null;
  return cap && cap.looped ? cap : read(secs, was);
}
// The songs of a one-file album the old reader heard nothing in (#3706): left out by the import, or by the playlist in the
// zip, whose maker listened with the same reader. The album keeps its whole file, so they are read from it now, in the
// Retro Player only (in the DAW a person picks the songs to capture).
//  - A song he deleted stays deleted: its slot stays in the record's tracks, and the old reader heard it. A song a
//    playlist leaves out on purpose was heard too. Sounds (effectOf) are not added.
//  - Its place is its number in the file: after the nearest lower number that is there. The others keep their order.
//  - The file names no songs: "Track 12". An import of a zip whose playlist does gives it that name (impHaveSkip, by src).
// The stub is written before the record: cut short, the song is read once more into the same key. → how many were added.
async function impReadLeftOut(sess, dir, slug, rec, abort) {
  const M = sess.M, bytes = rec.bytes, parsed = CHIPS[sess.chip].parse(M)(bytes), have = new Map(), taken = new Map();
  for (const [base, t] of Object.entries(rec.tracks)) if (!(t && (t.bytes || t.vault))) have.set(t && t.n != null ? t.n : t, base);
  for (const k of importDraftKeys()) if (k.startsWith(dir) && k.indexOf("/", dir.length) < 0) { try { taken.set(k, JSON.parse(songLS.getItem(draftStoreKey(k)))); } catch (err) { taken.set(k, null); } }
  const keyOf = base => dir + base + ".mid", there = [...have].filter(([, b]) => taken.get(keyOf(b))).sort((a, b) => a[0] - b[0]);
  if (!there.length || have.size >= parsed.songs) return 0;
  const like = taken.get(keyOf(there[0][1])), file = String(like.src || "").replace(/#\d+$/, ""), placed = there.some(([, b]) => taken.get(keyOf(b)).order > 0);
  let added = 0;
  for (let n = 1; n <= parsed.songs; n++) {
    if (have.has(n)) continue;
    const left = await M.gbsLeftOut(parsed, n, M.reconstruct, abort);
    if (left === null || abort()) throw new Error("stopped");
    if (!left) continue;
    let cap = null;
    try { cap = await impReadOnce(sess, bytes, parsed, n, 75, 0, abort); if (cap && !cap.looped) cap = await impReadOnce(sess, bytes, parsed, n, 300, 0, abort); } catch (err) { if (abort()) throw err; cap = null; }
    if (abort()) throw new Error("stopped");
    const effect = cap && effectOf({secs: cap.secs, looped: !!(cap.looped || cap.loopAnchor), title: ""});
    if (!cap || effect.isEffect) continue;
    const name = "track-" + String(n).padStart(2, "0"), src = file ? file + "#" + n : null;
    let base = name;
    for (let i = 2; taken.has(keyOf(base)) && !(src && taken.get(keyOf(base)) && taken.get(keyOf(base)).src === src); i++) base = name + "-" + i;
    const key = keyOf(base), song = parseMidi(cap.bytes.buffer, {trust: true}), tracks = impDraftTracks(song);
    const at = there.filter(([m]) => m < n).pop(), order = placed ? (at && taken.get(keyOf(at[1])).order || 0) + (n - (at ? at[0] : 0)) / (parsed.songs + 1) : 0;
    if (cap.loopAnchor) songLS.setItem("ff1roll-notes-" + key, JSON.stringify([{b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], b2: null, q2: null, text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]}])); else songLS.removeItem("ff1roll-notes-" + key);
    const doc = {savedStamp: 0, dirty: true, title: name, capture: true, notesRev: NOTES_REV, readRev: IMP_LEFT_REV, ...(order ? {order} : {}), effect: effectStub(effect), ...(src ? {src} : {}),
      ...Object.fromEntries(["zip", "album", "composer", "creditV"].filter(f => like[f] != null).map(f => [f, like[f]])),
      ppq: song.ppq, timesig: song.timesig || [4, 4], tempos: song.tempos, tracks};
    if (!(await draftWriteMarked(key, doc, true))) throw new Error("no room for " + key);
    await idbNsfPut(slug, null, {[base]: {n, secs: cap.secs}}, sess.chip);
    if (S.impNotes) S.impNotes.add(key);
    taken.set(key, doc); added++;
    await yieldTask();
  }
  return added;
}
export const IMP_LEFT_REV = 2; // a Game Boy song of an album whose left-out songs were looked for; a new import writes 1, and is looked at next launch
export const IMP_READ_AGAIN = { // chip → how its stored songs are asked. rev: the reader's own word on one song, the revision that first read its kind right, 0 = always was;
  // again: the song's new capture, or "same"; left: the songs its import left out, to: the revision a song has after both; ready: false = an older module still in the browser's cache, asked next launch
  usf: {ext: ".miniusf", libs: true, whole: true, rev: async (M, x, libs) => M.sequenceOfSet(M.loadUSF([x, ...Object.values(libs)])).res.readRev || 0},
  psf: {ext: ".minipsf", ready: M => !!M.pickSEQ, rev: async (M, x, libs) => {
    const chain = await M.loadPSFChain(x.bytes, n => { const f = M.libLookup(libs, n); if (!f) throw new Error("no library file " + n); return f.bytes; }, {name: x.name, inflate: psfInflater()});
    const {ram, ranges} = M.assembleRam(chain);
    return M.psfSong(ram, ranges, x.name).readRev || 0;
  }},
  gbs: {album: true, ready: M => !!(M.gbsReadsAgain && M.gbsLeftOut), again: impReadSlotAgain, left: impReadLeftOut, to: IMP_LEFT_REV}, // album: the songs share the album's one file
  nsf: {album: true, ready: M => !!M.nsfReadsAgain, again: impReadSlotAgain},
};
export async function impReaderBackfill() {
  const stubOf = k => { try { return JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { return null; } };
  const gbHome = "albums/" + CONSOLE_OF.gbs + "/";
  let to = IMP_READ_REV; // the revision this album's songs end at
  const due = d => !!d && !!d.capture && !(d.readRev >= to);
  const busy = () => impRunning() || !!jobsFind("capture", null, true);
  const quietOff = k => { songLS.removeItem(loudCacheSlot(k)); songLS.removeItem(loudCacheSlotOld(k)); impCheckStale(folderOf(k)); };
  const mark = k => { const d = stubOf(k); if (due(d)) songLS.setItem(draftStoreKey(k), JSON.stringify({...d, readRev: to})); };
  const dirs = {};
  const homes = Object.keys(IMP_READ_AGAIN).map(c => "albums/" + CONSOLE_OF[c] + "/").concat("albums/imports/");
  for (const k of importDraftKeys()) if (homes.some(h => k.startsWith(h)) && (to = k.startsWith(gbHome) ? IMP_LEFT_REV : IMP_READ_REV) && due(stubOf(k))) { const f = folderOf(k); (dirs[f] = dirs[f] || []).push(k); }
  let done = 0;
  // N64 first: there a whole album is one wrong song over and over (Mario Party), and one song says whether an album needs it.
  // The other systems' albums take hours in a big library, and the app is open for minutes (Josh #3728).
  const n64Home = "albums/" + CONSOLE_OF.usf + "/", late = d => d.startsWith(n64Home) ? 0 : 1;
  for (const [dir, keys] of Object.entries(dirs).sort((a, b) => late(a[0]) - late(b[0]))) {
    if (busy()) return done;
    await yieldTask();
    const slug = dir.replace(/\/$/, "").split("/").pop(), baseOf = k => k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, "");
    let rec = null, asked = true; try { rec = await idbNsfGet(slug); } catch (err) { asked = false; }
    const kind = rec && rec.chip, R = IMP_READ_AGAIN[kind];
    if (PLAYER && asked && keys[0].startsWith(gbHome)) { // its game page says so (player/player.js renderGamePage)
      const gone = S.player.noFile || (S.player.noFile = new Set());
      if (!rec || (!rec.bytes && !Object.values(rec.tracks || {}).some(t => t && (t.bytes || t.vault)))) gone.add(dir); else gone.delete(dir);
    }
    if (!R || (R.libs && !rec.libs) || (R.album && !rec.tracks)) continue; // no files kept: a re-import reads it right
    to = R.to || IMP_READ_REV;
    let M = null; try { M = await chipModules(kind); } catch (err) { continue; } // the other systems' songs are still read
    if (R.ready && !R.ready(M)) continue;
    const sess = {chip: kind, M, ...(R.album ? {bytes: rec.bytes} : {}), libs: Object.fromEntries(Object.entries(rec.libs || {}).map(([name, bytes]) => [name, {name, bytes}]))};
    const songs = keys.map(k => ({k, base: baseOf(k)})).map(x => ({...x, tr: rec.tracks && rec.tracks[x.base]})).filter(x => x.tr && (x.tr.bytes || (R.album && rec.bytes && x.tr.n)));
    // R.whole: one song the reader can read says what kind of set this is; else each song is asked
    let rev = null;
    const ask = x => R.rev(M, {name: x.base + R.ext, bytes: x.tr.bytes}, sess.libs);
    if (R.whole) for (const x of songs.slice(0, 4)) { try { rev = await ask(x); break; } catch (err) { /* the next one */ } }
    try {
      if (R.left && PLAYER && rec.bytes) done += await R.left(sess, keys[0].slice(0, keys[0].lastIndexOf("/") + 1), slug, rec, busy);
      if (R.whole && !rev) { for (const x of songs) mark(x.k); continue; }
      for (const {k, base, tr} of songs) {
        if (busy()) return done;
        if ((stubOf(k) || {}).readRev >= IMP_READ_REV) { mark(k); continue; } // read right already: only its album's left-out songs were due
        if (R.again) quietOff(k); // every one of its songs sounds different now
        else if (!R.whole) {
          let r = 0; try { r = await ask({base, tr}); } catch (err) { r = 0; } // refused: it stays as it is
          if (!r) { mark(k); await yieldTask(); continue; }
          quietOff(k); // its sound is another one even where its notes are the same
        }
        let cap = null;
        const fileName = base + R.ext, abort = () => busy();
        try {
          const w = R.again ? {cap: await R.again(sess, tr, k, abort)} : await capWorkerCapture(sess, {bytes: tr.bytes, fileName, slot: 1, secs: 0}, () => {}, abort);
          cap = w ? w.cap : await CHIPS[kind].capture(M, await CHIPS[kind].parseAsync(M)(tr.bytes, fileName), 0, null, sess);
        } catch (err) {
          if (busy()) return done;
          logDebug("read again: " + k + " kept as it was (" + (err && err.message || err) + ")");
          mark(k); continue;
        }
        if (!cap || cap === "same") { mark(k); await yieldTask(); continue; }
        const parsed = parseMidi(cap.bytes.buffer, {trust: true}), tracks = impDraftTracks(parsed);
        const now = await draftRead(k); // as it is now: a song deleted or imported again meanwhile is left alone
        if (busy()) return done;
        if (!due(now)) continue;
        if (tr.secs != null && Math.abs(cap.secs - tr.secs) < 0.005 && JSON.stringify(tracks) === JSON.stringify(now.tracks)) { mark(k); continue; }
        // the capture's own loop note (its place is the old song's) goes; every other annotation stays
        let anns = []; try { anns = JSON.parse(songLS.getItem("ff1roll-notes-" + k) || "[]"); } catch (err) { anns = null; }
        if (Array.isArray(anns)) {
          const at = anns.findIndex(n => n && /^loop: \d+(\.\d+)?$/.test(String(n.text || "")));
          if (at >= 0) anns.splice(at, 1);
          if (cap.loopAnchor) anns.unshift({b1: cap.loopAnchor[0], q1: cap.loopAnchor[1], b2: null, q2: null, text: "loop: " + cap.loopTarget[0] + "." + cap.loopTarget[1]});
          if (anns.length) songLS.setItem("ff1roll-notes-" + k, JSON.stringify(anns)); else songLS.removeItem("ff1roll-notes-" + k);
        }
        quietOff(k); // the old slot too, still read as a fallback: it measured the wrong song
        await idbNsfPut(slug, null, {[base]: {...tr, secs: cap.secs}}, kind);
        const latest = await draftRead(k); // a title or a mark he changed while the files were saved stays; a deleted song stays gone
        if (!due(latest)) continue;
        const {effect, ...rest} = latest; // its verdict came from the wrong song's length (impEffectsBackfill gives it a new one)
        if (!(await draftWriteMarked(k, {...rest, ppq: parsed.ppq, timesig: parsed.timesig || [4, 4], tempos: parsed.tempos, tracks, readRev: to}, true))) return done;
        done++;
        if (chip.key === k) { chip.key = null; updateChipBtn(); }
        if (S.songKey === k) { // on screen: shown now, or once it stops (impSwapDue)
          if (S.playing || play.waiting) S.impSwap = {from: k, to: k};
          else { const fresh = await draftRead(k); if (fresh && S.songKey === k && !S.playing) openDraftDoc(fresh, k); }
        }
        await yieldTask();
      }
    } catch (err) { logDebug("read again: " + dir + " stopped (" + (err && err.message || err) + ") — next launch goes on"); return done; }
    finally { if (S.capWorker && S.capWorker.sess === sess) capWorkerStop(); }
  }
  return done;
}
// Songs imported before the effect verdict (Josh #1629) get it once, from what the device kept: the stub's title, its
// loop note, and the chip file stored for chip audio (its tags: length, comment, soundtrack number; a one-file album's
// track: the capture's length, and a playlist chose its songs when the file has more slots than the album has songs). The stub gains its effect field and nothing else changes; nothing is removed. A
// stub written since the read keeps whatever it has. → how many songs were classified.
// It never fills the store: a song's verdict is kept as its version alone (effectStub), verdicts written whole by the
// first build are shortened first (each such write shrinks its stub, so it lands even in a full store), and new ones are
// added only while IMP_FX_RESERVE characters stay free — the rest wait for room (those songs list as songs meanwhile).
// The first build wrote until the store refused, every launch: nothing else could be written, and setSong's own small
// write then failed every open.
export const IMP_FX_RESERVE = 150000, IMP_FX_PROBE_EVERY = 500; // characters kept free; a probe covers that many small writes (≈ 40 characters each)
export function impStoreHasRoom(chars) { // can localStorage take this much more? (no API says: a scratch write does)
  if (kvState().mode === "live") return true; // the song list is in the song store (platform/songstore.js): its writes never need this room
  const k = "nr-room-probe";
  try { localStorage.setItem(k, "x".repeat(chars)); localStorage.removeItem(k); return true; }
  catch (err) { try { localStorage.removeItem(k); } catch (e) { /* nothing written */ } return false; }
}
export async function impEffectsBackfill() {
  const dirs = {};
  const stubOf = k => { try { return JSON.parse(songLS.getItem(draftStoreKey(k)) || "null"); } catch (err) { return null; } };
  const due = d => d && d.capture && !(d.effect && d.effect.v === EFFECT_V);
  for (const k of importDraftKeys()) {
    const d = stubOf(k);
    if (d && d.effect && typeof d.effect === "object" && !d.effect.isEffect && Object.keys(d.effect).length > 1) { // a song's verdict stored whole: its version alone
      try { songLS.setItem(draftStoreKey(k), JSON.stringify({...d, effect: effectStub(d.effect)})); } catch (err) { /* stays as it is */ }
    }
    if (due(d)) { const f = k.slice(0, k.lastIndexOf("/") + 1); (dirs[f] = dirs[f] || []).push(k); }
  }
  let done = 0, room = 0; // room: writes left before the next probe
  const tight = !impStoreHasRoom(IMP_FX_RESERVE);
  logDebug(storageReportLine() + (tight ? " — NEARLY FULL: less than " + IMP_FX_RESERVE + " characters free" : "")); // once a launch, after the shortening above
  if (tight) logErr("This device's storage for the song list is nearly full. Songs still open and play; new imports and changed settings may not be kept. Nothing was removed.");
  for (const [dir, keys] of Object.entries(dirs)) {
    const slug = dir.replace(/\/$/, "").split("/").pop();
    let rec = null; try { rec = await idbNsfGet(slug); } catch (err) { rec = null; }
    const kind = rec && rec.chip, c = kind && CHIPS[kind];
    let M = null;
    if (c && c.perFile && keys.some(k => { const t = rec.tracks && rec.tracks[k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, "")]; return t && t.bytes; })) { try { M = await chipModules(kind); } catch (err) { M = null; } }
    const rows = [];
    for (const k of keys) {
      const base = k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, ""), t = (rec && rec.tracks && rec.tracks[base]) || null;
      let p = null;
      if (M && t && t.bytes) { try { p = c.parseAsync ? await c.parseAsync(M)(t.bytes, base + (c.ext || "")) : c.parse(M)(t.bytes); } catch (err) { p = null; } }
      rows.push({k, t, p});
    }
    for (const r of rows) { const d = stubOf(r.k); r.on = impOstOf(d && d.src, r.p); }
    const read = rows.filter(r => r.p || r.on != null), share = read.length ? read.filter(r => r.on).length / read.length : 0;
    // a one-file rip (NSF, GBS) whose album holds fewer songs than the file has slots: a playlist chose them — music
    let listed = false;
    if (c && !c.perFile && rec.bytes) { try { const m = await chipModules(kind), f = c.parse(m)(rec.bytes); listed = !!(f && f.songs > keys.length); } catch (err) { listed = false; } }
    for (const {k, t, p, on} of rows) {
      const d = stubOf(k);
      if (!due(d)) continue;
      const tags = (p && p.tags) || {};
      const effect = effectOf({secs: tags.seconds || (t && t.secs) || 0, looped: impLoopNoted(k), title: d.title || k.slice(k.lastIndexOf("/") + 1).replace(/\.mid$/i, ""), comment: tags.comment || "", ost: on === true, listed, offOst: (!!p || on != null) && on !== true && share >= 0.5});
      if (room <= 0) { if (!impStoreHasRoom(IMP_FX_RESERVE)) return done; room = IMP_FX_PROBE_EVERY; } // short of room: the rest when there is some
      try { songLS.setItem(draftStoreKey(k), JSON.stringify({...d, effect: effectStub(effect)})); done++; room--; } catch (err) { return done; }
    }
  }
  return done;
}
