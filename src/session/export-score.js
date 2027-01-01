import { S } from "../state.js";
import { trackIsDrums, filesGrid } from "../model/grid.js";
import { sfDeclaredAtRaw } from "../model/song.js";
import { SHARP_SPELL } from "../theory/chords.js";
import { spellFor } from "../theory/chords.js";
import { buildScoreModelFor } from "../render/score.js";
import { scorePageLayout, engraveScorePages, scoreHtmlDocument, scoreAlbumLine } from "../render/score-print.js";
import { trackShown } from "../render/roll.js";
import { trackColor } from "../render/roll.js";
import { writeMidi, midiCountsOut } from "../midi/write.js";
import { originOf } from "../model/provenance.js";
import { musicXmlDocument } from "../export/musicxml.js";
import { asciiTab, tabTuningOf, tabCapoOf, TAB_TUNINGS, TAB_CAPO_MAX } from "../export/tab.js";
import { deliverFiles } from "../audio/bounce.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js"; // layer 4 → the impls, not the hooks.js ports (check.mjs rule 10)
import { logErrImpl as logErr } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { closeFileMenus } from "../ui/chrome.js";
import { countUsage } from "../platform/usage.js";
import { tabAssign } from "../export/tab.js";
import { notesTxtForDoc } from "../ask/tools.js";
import { zipWriter } from "../platform/zip-write.js";
import { toBytes, sha256Hex } from "../platform/export-core.js";
import { albumEffectiveOrder, albumHasTrackData } from "../model/album-order.js";
import { groupOf, folderOf, segTitle } from "../model/catalog.js";
import { localFolders } from "./files.js";
import { loadSong } from "./song.js";
import { jobStart } from "../ui/sheets.js";
import { JOB_KINDS } from "../model/jobs.js";
import { setControl } from "../ui/controls.js";
import { drawImpl as draw } from "../ui/chrome.js";

// ------------------------------------------- Export score / tab
// File ▾ → Export score / tab… (docs/plans/2026-11-27-score-tab-export.md §3,
// §5, §6): a part filter, five formats — pages (the printable HTML of SVGs
// Export score already made, optionally with a TAB staff under each tab part),
// MusicXML with a TAB staff, ASCII tab (one .txt per melodic part), MIDI, the
// .notes.txt dump — for the open song, its album or its local folder. One file
// goes out as itself; more than one is ONE zip (Josh, 2026-11-29: "multiple
// export types at once … just give me a zip file with everything"). Albums and
// folders run as a ⏳ job through the live loader (phase 2). Read-only: nothing
// here writes to a song.
//
// Learning mode (plan §4): the pages are what the score view draws; MusicXML
// and tab take key only from sfDeclaredAtRaw (never sfAt's Normal-mode
// estimate, never the key dial's preview), meter digits only when
// S.declaredTs; chord and section names only HIS (never an ✦ estimate) and
// only when the sheet's "My annotations" switch is on — off by default and
// not remembered, so every export starts without them (story #27, plan phase
// 3); the notes text states no key and labels an undeclared meter as such.

export const EXPORT_PREFS_KEY = "ff1roll-export"; // device prefs: formats + split + inStaff; paper keeps Export score's own key
export const EXPORT_FORMATS = ["pages", "musicxml", "tab", "midi", "notes"];
export const EXPORT_MIME = {pages: "text/html", musicxml: "application/vnd.recordare.musicxml+xml", tab: "text/plain", midi: "audio/midi", notes: "text/plain", zip: "application/zip"};

export function exportPrefs() { // {pages, musicxml, tab, midi, notes, split, inStaff, paper, tuning, capo}
  let p = {};
  try { p = JSON.parse(localStorage.getItem(EXPORT_PREFS_KEY) || "{}") || {}; } catch (err) { p = {}; }
  let paper = "letter";
  try { paper = localStorage.getItem("ff1roll-score-paper") || "letter"; } catch (err) { /* private mode */ }
  return {pages: p.pages !== false, musicxml: p.musicxml !== false, tab: p.tab !== false, midi: p.midi === true, notes: p.notes === true, // Q8: MIDI (and the notes text) off by default
          split: p.split === "per_part" ? "per_part" : "together", inStaff: p.inStaff === true, paper: paper === "a4" ? "a4" : "letter",
          tuning: tabTuningOf(p.tuning).id, capo: tabCapoOf(p.capo || 0)};
}
export function exportPrefsSave(patch) {
  const p = {...exportPrefs(), ...(patch || {})};
  try { localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify({pages: p.pages, musicxml: p.musicxml, tab: p.tab, midi: p.midi, notes: p.notes, split: p.split, inStaff: p.inStaff, tuning: p.tuning, capo: p.capo})); } catch (err) {}
  try { localStorage.setItem("ff1roll-score-paper", p.paper); } catch (err) {}
  return p;
}

// Which tracks a parts word means: "shown" = the score view's own set (H
// flag, hide-drums), "all" = every note track, or explicit indices. Audio
// clips never have a staff.
export function exportPartsOf(parts) {
  const all = S.song.tracks.map((tr, ti) => ti).filter(ti => S.song.tracks[ti].kind !== "audio");
  if (parts === "all") return all;
  if (Array.isArray(parts)) return all.filter(ti => parts.includes(ti));
  return all.filter(ti => trackShown(ti));
}
export function exportTabTracksOf(tabFor, parts) { // melodic = every chosen non-drum track; drums never get tab
  const melodic = parts.filter(ti => !trackIsDrums(ti));
  return Array.isArray(tabFor) ? melodic.filter(ti => tabFor.includes(ti)) : melodic;
}
export function exportSafeName(s) { // a title into a file name: fileNameFor only encodes / % |; Files tolerates the rest, a picked Windows folder doesn't
  return String(s == null ? "" : s).replace(/[\/\\:?"*<>|%]+/g, "-").replace(/\s+/g, " ").trim() || "part";
}
export function exportFileBase() { return S.songKey ? S.songKey.split("/").pop().replace(/\.midi?$/i, "") : "song"; }
export function exportTrackName(ti) { const tr = S.song.tracks[ti]; return (tr && tr.name) || "Track " + (ti + 1); }
// His own section and chord annotations on the open song (never an ✦
// estimate, in either mode), in time order: [{tick (file), kind, text}].
export function exportAnnotations() {
  return (S.rollnotes || []).filter(n => !n.ai && (n.section || n.chord) && Number.isFinite(n.start) && n.text)
    .map(n => ({tick: n.start, kind: n.section ? "section" : "chord", text: String(n.text).split("\n")[0].trim()}))
    .filter(a => a.text).sort((a, b) => a.tick - b.tick);
}

// The files for a request, from S (the open song): [{name, mime, data}].
// req = {parts: "shown"|"all"|[ti…], split: "together"|"per_part",
// formats: {pages, musicxml, tab, midi}, tab_for: "melodic"|[ti…], paper,
// tuning: TAB_TUNINGS id, capo: 0…12, annotations: bool (his sections/chords)}.
// `engrave` is the SVG step (VexFlow — absent in the vm harness, which hands
// in a stand-in); throws an Error whose message is the refusal line.
export function buildExportFiles(req, {engrave = engraveScorePages} = {}) {
  if (!S.song) throw new Error("open a song first");
  if (!S.song.tracks.some(tr => tr.notes && tr.notes.some(n => !n.gone))) throw new Error("nothing to export — the song has no notes yet");
  const formats = req.formats || {pages: true, musicxml: true, tab: true};
  if (!EXPORT_FORMATS.some(f => formats[f])) throw new Error("pick at least one format");
  const parts = exportPartsOf(req.parts || "shown");
  if (!parts.length) throw new Error("no parts chosen — the score view shows no track");
  const tabTracks = exportTabTracksOf(req.tab_for || "melodic", parts);
  const groups = req.split === "per_part" ? parts.map(ti => [ti]) : [parts];
  const title = S.songKey ? songTitleOf(S.songKey) : "Untitled";
  const album = scoreAlbumLine(S.songKey);
  const base = exportFileBase();
  const ppq = S.song.ppq;
  // Files count the Learning grid's bars (to-do #44 step 6, review B12): on a
  // capture's own beat the measures, the time and the tempo are the music's, his
  // declared count else 4 — never Normal mode's found one, never the device's
  // custom grid. The model's notation ticks (v) stand in for ticks in the files;
  // keys are looked up at the matching file tick. No own grid: v = the file's ticks.
  const g = exportNotesGrid();
  const tempoBpm = S.song.tempos && S.song.tempos.length ? Math.round(exportBpm(6e7 / S.song.tempos[0].usq, g)) : null;
  const tun = tabTuningOf(req.tuning), capo = tabCapoOf(req.capo || 0);
  const annos = req.annotations === true ? exportAnnotations() : [];
  const files = [];
  for (const group of groups) {
    const set = new Set(group);
    const model = buildScoreModelFor(set, g);
    const keyAt = v => sfDeclaredAtRaw(model.tickOf(v)); // committed declarations only — review blocker 3
    const spellAt = v => { const sf = sfDeclaredAtRaw(model.tickOf(v)); return sf === null ? SHARP_SPELL : spellFor(sf); }; // as engraveMeasure spells
    const tempos = g ? (S.song.tempos || []).map(tp => ({...tp, tick: Math.max(0, Math.round(model.toV(tp.tick))), usq: 6e7 / exportBpm(6e7 / tp.usq, g)})) : S.song.tempos;
    if (!model.staves.length) continue;
    const vAnnos = annos.map(a => ({...a, v: model.toV(a.tick)}));
    const suffix = req.split === "per_part" ? " — " + exportSafeName(exportTrackName(group[0])) : "";
    const trackNames = model.staves.map(st => exportTrackName(st.ti));
    if (formats.pages) {
      // TAB under the staff: the same window-rule frets the .txt and the MusicXML TAB staff carry
      const tabSet = req.in_staff ? new Set(model.staves.filter(st => !st.drums && tabTracks.includes(st.ti)).map(st => st.ti)) : null;
      const tab = tabSet && tabSet.size ? {tracks: tabSet, positions: new Map(model.staves.filter(st => tabSet.has(st.ti)).map(st => [st.ti, tabAssign(st.measures, {tuning: tun.open, capo})]))} : null;
      const layout = scorePageLayout(model, ppq, req.paper || "letter", tab ? tab.tracks : null);
      const pages = engrave(layout, model, tab, annos.length ? annos : null);
      files.push({name: base + suffix + "-score.html", mime: EXPORT_MIME.pages,
                  data: scoreHtmlDocument({title, subtitle: album, paper: layout.paper, pages})});
    }
    if (formats.musicxml) {
      files.push({name: base + suffix + ".musicxml", mime: EXPORT_MIME.musicxml,
                  data: musicXmlDocument({title, album, ppq, bt: model.vbt, pickup: model.vHead, first: model.first, ts: model.ts, declaredTs: S.declaredTs, staves: model.staves, trackNames,
                                          tempos, keyAt, spellAt, tab: {tracks: new Set(tabTracks), tuning: tun.open, capo}, annotations: vAnnos})});
    }
    if (formats.tab) {
      for (const st of model.staves) {
        if (st.drums || !tabTracks.includes(st.ti)) continue;
        files.push({name: base + "-" + exportSafeName(exportTrackName(st.ti)) + "-tab.txt", mime: EXPORT_MIME.tab,
                    data: asciiTab({title, track: exportTrackName(st.ti), measures: st.measures, bt: model.vbt, ppq, pickup: model.vHead, first: model.first, tempoBpm, declaredTs: S.declaredTs,
                                    tuning: tun.open, names: tun.names, tuningLabel: tun.label, capo, annotations: vAnnos})});
      }
    }
    if (formats.midi) {
      files.push({name: base + suffix + ".mid", mime: EXPORT_MIME.midi,
                  data: writeMidi({...midiOut(), tracks: S.song.tracks.filter((tr, ti) => set.has(ti))})});
    }
    if (formats.notes) { // the .notes.txt dump (tools/dump_notes.mjs's shape): no key stated, sharp spelling, his declared meter or "not declared"
      files.push({name: base + suffix + ".notes.txt", mime: EXPORT_MIME.notes,
                  data: notesTxtForDoc({...S.song, tracks: S.song.tracks.filter((tr, ti) => set.has(ti))}, title + suffix, 0, 0, 0, S.songKey, exportNotesGrid()) + "\n"});
    }
  }
  if (!files.length) throw new Error("nothing to export — no staff for those parts");
  return files;
}

// The open song as writeMidi takes it for another program: with the count he set
// and its pickup in it (midiCountsOut). Not a capture, whose bars are on the
// music's own beat and not on the file's.
export function midiOut() {
  const timesigs = originOf(S.songKey) === "capture" ? null : midiCountsOut(S.declaredTs, S.declaredPickup, S.song.ppq);
  return timesigs ? {...S.song, timesigs} : S.song;
}

// ---- one zip for more than one file
// the .notes.txt's grid: the WHOLE song's (a parts export re-finding the beat on its
// subset counted other bars), Learning's, with his declared meter and pickup — a
// file, so never the device-local custom grid toggle (step 5 review 8)
// a file tempo (bpm of the file's quarters) as the music's beat counts it: × the
// file's beat / the own beat, in the grid's beat unit (askBpm's factor, the files' grid)
export function exportBpm(fileBpm, g) { return g ? fileBpm * (S.song.ppq * 4 / g.ts[1]) / g.beat : fileBpm; }
export function exportNotesGrid() { return filesGrid(); }
export function exportZipName(name) { return exportSafeName(name) + " – export.zip"; }
// files → ONE {name, mime, data: Blob} zip: every file under `folder/` (the
// zip opens to one folder, not loose files). Deflated where the platform can.
export async function exportBundle(files, name, {now, deflate = true} = {}) {
  const zw = zipWriter({deflate, now});
  const folder = exportSafeName(name);
  for (const f of files) await zw.add(folder + "/" + f.name, f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data);
  return {name: exportZipName(name), mime: EXPORT_MIME.zip, data: new Blob(zw.parts(), {type: EXPORT_MIME.zip}), count: files.length};
}

// The whole flow for one song: build, then one file as itself or one zip of
// all of them, through deliverFiles (share sheet / download), the status line.
// Returns {files: [names], zip: name|null, line} or null after a refusal.
export async function runScoreExport(req, {engrave = engraveScorePages} = {}) {
  let files;
  try { files = buildExportFiles(req, {engrave}); }
  catch (err) { setInfo(err && err.message || String(err)); return null; }
  const names = files.map(f => f.name);
  let zip = null;
  try {
    if (files.length > 1) zip = await exportBundle(files, S.songKey ? songTitleOf(S.songKey) : "Untitled");
    await deliverFiles(zip ? [zip] : files);
  } catch (err) { logErr("Export score / tab: " + (err && err.message || err)); return null; }
  countUsage("export.score-tab");
  const line = zip ? "exported " + zip.name + " (" + names.length + " files: " + names.join(", ") + ")" : "exported 1 file: " + names[0];
  setInfo(line);
  return {files: names, zip: zip ? zip.name : null, line};
}

// ---- album / folder (phase 2): where the songs come from
// An album = the catalog's list in its shown order (albumEffectiveOrder); a
// song folder is numbered "<nn> " only when that order is the game's own
// (track data + Game order) — A–Z numbers would mean nothing. A folder = this
// device's own copies in the open local song's folder (localFolders), A–Z.
export function exportAlbumSource(name) {
  let album = null;
  if (name !== undefined && name !== null && String(name).trim()) {
    const q = String(name).trim().toLowerCase(), names = Object.keys(S.CATALOG || {});
    const exact = names.filter(n => n.toLowerCase() === q);
    const hits = exact.length ? exact : names.filter(n => n.toLowerCase().includes(q));
    if (!hits.length) return {error: "no album named \"" + name + "\""};
    if (hits.length > 1) return {error: "\"" + name + "\" matches " + hits.length + " albums: " + hits.slice(0, 8).join(", ") + (hits.length > 8 ? ", …" : "") + " — say which"};
    album = hits[0];
  } else {
    if (!S.songKey) return {error: "open a song first, or say which album"};
    album = groupOf(S.songKey);
    if (!album) return {error: "this song isn't in an album — export its folder, or say which album"};
  }
  const list = albumEffectiveOrder(album) || [];
  if (!list.length) return {error: album + " has no songs"};
  return {scope: "album", name: album, list, numbered: albumHasTrackData(album) && S.albumOrderPref === "game"};
}
export function exportFolderSource() {
  if (!S.songKey) return {error: "open a song first"};
  const album = groupOf(S.songKey);
  if (album) return {error: "this song is in the album " + album + " — export the album"};
  const folder = folderOf(S.songKey), keys = (localFolders()[folder] || []).slice();
  if (!keys.length) return {error: "this song's folder has no songs on this device"};
  const list = keys.map(k => [songTitleOf(k), k]).sort((a, b) => a[0].localeCompare(b[0]));
  return {scope: "folder", name: segTitle(folder) || "Songs", list, numbered: false};
}
export function exportScopes() { // what the sheet's What row offers for the open song
  const a = S.songKey ? exportAlbumSource() : {error: "no song"}, f = S.songKey ? exportFolderSource() : {error: "no song"};
  return {album: a.error ? null : a, folder: f.error ? null : f};
}
export function exportSongFolder(i, n, title, numbered) {
  return (numbered ? String(i + 1).padStart(Math.max(2, String(n).length), "0") + " " : "") + exportSafeName(title);
}
export function exportFileLabel(name) { // an index.html link's words, from the file name phase 1 writes
  if (/-score\.html$/.test(name)) return "Pages";
  if (/\.musicxml$/.test(name)) return "MusicXML";
  if (/\.notes\.txt$/.test(name)) return "Notes";
  if (/\.mid$/.test(name)) return "MIDI";
  const t = name.match(/-([^-]*)-tab\.txt$/);
  return t ? "Tab — " + t[1] : name;
}
const htmlEsc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function exportAlbumIndexHtml(name, songs, created) { // self-contained: no external reference, opens from Files with no network
  const day = String(created || "").slice(0, 10);
  const rows = songs.map(s => {
    const per = s.files.map(f => {
      const href = f.path.split("/").map(encodeURIComponent).join("/");
      const nm = f.path.split("/").pop();
      return `<a href="${htmlEsc(href)}">${htmlEsc(exportFileLabel(nm))}${/ — /.test(nm) && !/-tab\.txt$/.test(nm) ? " (" + htmlEsc(nm.split(" — ").pop().replace(/(-score\.html|\.musicxml|\.mid|\.notes\.txt)$/, "")) + ")" : ""}</a>`;
    }).join(" · ");
    return `<li><span class="t">${htmlEsc(s.title)}</span> ${s.problem ? `<span class="skip">skipped — ${htmlEsc(s.problem)}</span>` : per}</li>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEsc(name)} — scores</title>
<style>
body { margin: 0 auto; max-width: 820px; padding: 24px 16px; font-family: Georgia, "Times New Roman", serif; color: #111; background: #fff; }
h1 { font-size: 22pt; font-weight: 600; margin: 0 0 4px; }
p { margin: 0 0 18px; color: #444; }
li { margin: 6px 0; line-height: 1.5; }
.t { font-weight: 600; margin-right: 8px; }
a { color: #1a4fb5; }
.skip { color: #8a4b00; }
</style>
</head>
<body>
<h1>${htmlEsc(name)}</h1>
<p>${songs.length} song${songs.length === 1 ? "" : "s"} · exported ${htmlEsc(day)}</p>
<ol>
${rows}
</ol>
</body>
</html>
`;
}
export function exportAlbumManifest({src, req, songs, created}) {
  const files = songs.reduce((a, s) => a + s.files.length, 0), bytes = songs.reduce((a, s) => a + s.files.reduce((b, f) => b + f.size, 0), 0);
  return {format: "nightroll-score-export", version: 1, created, scope: src.scope, name: src.name,
    request: {parts: req.parts || "shown", split: req.split || "together", formats: EXPORT_FORMATS.filter(f => (req.formats || {})[f]), tab_for: req.tab_for || "melodic", paper: req.paper || "letter", in_staff: !!req.in_staff,
      tuning: tabTuningOf(req.tuning).id, capo: tabCapoOf(req.capo || 0), annotations: req.annotations === true},
    totals: {songs: songs.length, files, bytes, errors: songs.filter(s => s.problem).length}, songs};
}

// The album/folder run, with its collaborators injected (the tests hand in a
// fake loader): per song, `load(key)` opens it (the live loader — the
// annotation resolver runs only on the open song, plan §6 phase 2), `build`
// makes its files, they go into ONE zip under `<name>/<nn> <Song>/`; then
// index.html + manifest.json at the root. A song that fails is recorded and
// skipped. ✕ (api.aborted) stops after the current song and writes nothing.
// → {cancelled, name, blob, manifest}.
export async function exportAlbumRun(req, src, {load, build = r => buildExportFiles(r), api = null, now = new Date(), deflate = true} = {}) {
  const root = exportSafeName(src.name), n = src.list.length, created = now.toISOString();
  const zw = zipWriter({deflate, now});
  const songs = [];
  for (let i = 0; i < n; i++) {
    if (api && api.aborted) {
      for (let k = i; k < n; k++) api.update(k, {st: "cancelled"});
      return {cancelled: true, songs};
    }
    const [title, key] = src.list[i];
    const folder = exportSongFolder(i, n, title, src.numbered);
    const rec = {n: i + 1, title, key, folder, files: []};
    if (api) api.update(i, {st: "running"});
    try {
      await load(key);
      for (const f of build({...req, parts: Array.isArray(req.parts) ? "shown" : req.parts, tab_for: "melodic"})) {
        const bytes = toBytes(f.data);
        await zw.add(root + "/" + folder + "/" + f.name, bytes);
        rec.files.push({path: folder + "/" + f.name, size: bytes.length, sha256: await sha256Hex(bytes)});
      }
      if (api) api.update(i, {st: "done"});
    } catch (err) {
      rec.problem = String(err && err.message || err);
      rec.files = [];
      if (api) api.update(i, {st: "failed", msg: rec.problem});
    }
    songs.push(rec);
  }
  const manifest = exportAlbumManifest({src, req, songs, created});
  await zw.add(root + "/index.html", exportAlbumIndexHtml(src.name, songs, created));
  await zw.add(root + "/manifest.json", JSON.stringify(manifest, null, 1));
  return {cancelled: false, name: exportZipName(src.name), blob: new Blob(zw.parts(), {type: EXPORT_MIME.zip}), manifest};
}
// the live loader for one song of the run: loadSong never asks under
// S.exportRun; its refusal (it returns false and says why) becomes the song's problem
export async function exportLoadSong(key) {
  const ok = await loadSong(key);
  if (ok === false) throw new Error((S.statusHistory.length && S.statusHistory[S.statusHistory.length - 1].text) || "couldn't open it");
  if (S.song && S.song.notesReady) await S.song.notesReady; // the annotations (key:, timesig:, track:) resolve before the files are built
}
// The ⏳ job: flips through the songs, then back to the song (and view) that
// was open, then one zip through deliverFiles. Returns the job, or null.
export function exportAlbumStart(req, src) {
  if (S.exportRun) { setInfo("an export is already running — ⏳ shows it"); return null; }
  const prev = S.songKey ? {key: S.songKey, view: {...S.view}} : null;
  S.exportRun = {name: src.name};
  return jobStart("export", src.name, src.list.map(([t, k]) => ({label: t, key: k})), async api => {
    api.note("the app opens each song in turn until it finishes");
    let out = null;
    try { out = await exportAlbumRun(req, src, {load: exportLoadSong, api}); }
    finally {
      try {
        if (prev && S.songKey !== prev.key) { await loadSong(prev.key); Object.assign(S.view, prev.view); draw(); }
      } finally { S.exportRun = null; }
    }
    if (out.cancelled) { api.note("cancelled — nothing was written"); setInfo("export cancelled — nothing was written"); api.cancel(); return; }
    await deliverFiles([{name: out.name, mime: EXPORT_MIME.zip, data: out.blob}]);
    countUsage("export.score-tab-" + src.scope);
    const t = out.manifest.totals;
    const line = "exported " + out.name + " (" + (t.songs - t.errors) + " songs, " + t.files + " files" + (t.errors ? "; " + t.errors + " skipped — see manifest.json" : "") + ")";
    api.note(line);
    setInfo(line);
  }, {scope: src.scope});
}
// The Ask action's (and the sheet's) one entry: req.what = song | album | folder.
// → {line, …} or null after a refusal (said on the status line).
export async function runExportRequest(req, opts) {
  const what = req.what || "song";
  if (what === "song") return runScoreExport(req, opts);
  const refuse = msg => { setInfo(msg); return {refused: msg}; }; // the Ask action throws this text (the status line may be another's by then)
  if (Array.isArray(req.parts) || Array.isArray(req.tab_for)) return refuse("track names pick parts of one song — an album or folder takes parts shown or all");
  const src = what === "album" ? exportAlbumSource(req.album) : exportFolderSource();
  if (src.error) return refuse(src.error);
  if (S.exportRun) return refuse("an export is already running — ⏳ shows it");
  const job = exportAlbumStart(req, src);
  if (!job) return null;
  return {job, line: "exporting " + src.list.length + " songs of " + src.name + " as a ⏳ job — the app opens each song in turn, then hands over " + exportZipName(src.name)};
}

// The Ask action's words → a request (the registry's `export`): lists may
// come as arrays or comma/space-separated strings; track names resolve
// through `findTrack` (askFindTrackIndex — an unknown name is its error).
export function exportReqFromWords(a, findTrack) {
  const words = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : String(v).split(/[,;]+|\s+and\s+/).map(x => x.trim()).filter(Boolean);
  const given = v => v !== undefined && v !== null && v !== "";
  let what = given(a.what) ? String(a.what).trim().toLowerCase().replace(/^(this |the |its |whole )+/, "") : (given(a.album) ? "album" : "song");
  if (what === "track" || what === "file") what = "song";
  if (!/^(song|album|folder)$/.test(what)) throw new Error("what must be song, album or folder");
  if (what === "song" && !S.song) throw new Error("open a song first — or say what: album with the album's name");
  const p = exportPrefs();
  const req = {what, parts: "shown", split: p.split, formats: {pages: p.pages, musicxml: p.musicxml, tab: p.tab, midi: p.midi, notes: p.notes}, tab_for: "melodic", in_staff: p.inStaff, paper: p.paper,
               tuning: p.tuning, capo: p.capo, annotations: false};
  if (what === "album" && given(a.album)) req.album = String(a.album).trim();
  const many = what !== "song";
  if (given(a.formats)) {
    const fs = words(a.formats).map(w => w.toLowerCase().replace(/^music ?xml$/, "musicxml").replace(/^(score|sheet music|html)$/, "pages").replace(/^(mid|midi file)$/, "midi").replace(/^(notes ?text|notes\.txt|notes txt|text)$/, "notes"));
    const bad = fs.filter(f => !EXPORT_FORMATS.includes(f));
    if (bad.length) throw new Error("formats must be from pages, musicxml, tab, midi, notes — not " + bad.join(", "));
    req.formats = {pages: fs.includes("pages"), musicxml: fs.includes("musicxml"), tab: fs.includes("tab"), midi: fs.includes("midi"), notes: fs.includes("notes")};
  }
  if (given(a.parts)) {
    const w = Array.isArray(a.parts) ? a.parts : String(a.parts).trim();
    const one = typeof w === "string" ? w.toLowerCase() : null;
    if (one === "shown" || one === "as shown") req.parts = "shown";
    else if (one === "all") req.parts = "all";
    else if (many) throw new Error("track names pick parts of one song — an album or folder takes parts shown or all");
    else req.parts = words(w).map(findTrack);
  }
  if (given(a.in_staff)) req.in_staff = a.in_staff === true || /^(true|yes|on|1)$/i.test(String(a.in_staff).trim());
  if (given(a.split)) {
    const s = String(a.split).trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!/^(together|per_part|each|separate|per_track)$/.test(s)) throw new Error("split must be together or per_part");
    req.split = s === "together" ? "together" : "per_part";
  }
  if (given(a.tab_for)) {
    const w = Array.isArray(a.tab_for) ? a.tab_for : String(a.tab_for).trim();
    if (typeof w === "string" && /^(melodic|all)$/i.test(w)) req.tab_for = "melodic";
    else if (many) throw new Error("tab_for track names pick parts of one song — an album or folder gets tab for every melodic part");
    else req.tab_for = words(w).map(findTrack);
  }
  if (given(a.annotations)) req.annotations = a.annotations === true || /^(true|yes|on|1|include|with)$/i.test(String(a.annotations).trim());
  if (given(a.tuning)) {
    const q = String(a.tuning).trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/♯/g, "-sharp").replace(/#/g, "-sharp").replace(/--+/g, "-");
    const hit = TAB_TUNINGS.find(t => t.id === q || t.label.toLowerCase().replace(/\s+/g, "-").replace(/#/g, "-sharp") === q || (q === "eadgbe" && t.id === "standard") || (q === "half-step" && t.id === "half-step-down") || (q === "whole-step-down" && t.id === "full-step-down"));
    if (!hit) throw new Error("tuning must be one of " + TAB_TUNINGS.map(t => t.id).join(", "));
    req.tuning = hit.id;
  }
  if (given(a.capo)) {
    const n = +String(a.capo).trim().replace(/^(none|no|off)$/i, "0");
    if (!Number.isInteger(n) || n < 0 || n > TAB_CAPO_MAX) throw new Error("capo must be a fret from 0 (none) to " + TAB_CAPO_MAX);
    req.capo = n;
  }
  if (given(a.paper)) {
    const pp = String(a.paper).trim().toLowerCase();
    if (pp !== "letter" && pp !== "a4") throw new Error("paper must be letter or a4");
    req.paper = pp;
  }
  return req;
}

// ---- the sheet (#exportsheet, an .overlay like #stemssheet): the usual run is
// two taps — open, Export. Formats/split/in-staff/paper are device prefs; what,
// parts and tab-for are per song (S.exportSheet), reset to "this song, as
// shown" on open. For an album or folder the chips give way to one line —
// parts are chosen per song (as shown, or all), tab for every melodic part.
export function exportSheetOpen() {
  if (!S.song) { setInfo("open a song first"); return; }
  const p = exportPrefs();
  const parts = exportPartsOf("shown");
  S.exportSheet = {what: "song", many: "shown", scopes: exportScopes(), parts: new Set(parts), tab: new Set(exportTabTracksOf("melodic", parts)), split: p.split};
  document.getElementById("exTitle").textContent = S.songKey ? songTitleOf(S.songKey) : "Untitled";
  document.getElementById("exFmtPages").checked = p.pages;
  document.getElementById("exFmtMusicxml").checked = p.musicxml;
  document.getElementById("exFmtTab").checked = p.tab;
  document.getElementById("exFmtMidi").checked = p.midi;
  document.getElementById("exFmtNotes").checked = p.notes;
  document.getElementById("exInStaff").checked = p.inStaff;
  document.getElementById("exPaper").value = p.paper;
  const tsel = document.getElementById("exTuning");
  if (!tsel.options.length) for (const t of TAB_TUNINGS) { const o = document.createElement("option"); o.value = t.id; o.textContent = t.label; tsel.appendChild(o); }
  tsel.value = p.tuning;
  document.getElementById("exCapo").value = String(p.capo);
  document.getElementById("exAnnos").checked = false; // off by default, every time (never a remembered pref): his chord and section names leave the app only when he asks
  exportSheetRender();
  document.getElementById("exportsheet").classList.add("on");
}
export function exportSheetClose() { document.getElementById("exportsheet").classList.remove("on"); }
export function exportSheetRender() { // the What row, the chips (every note track; ticked = included; drums say kit; tab chips = the chosen melodic tracks), the button
  const sh = S.exportSheet;
  if (!sh || !S.song) return;
  const {album, folder} = sh.scopes;
  const whatBtn = (id, on, show) => {
    const b = document.getElementById(id);
    b.hidden = !show;
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
  };
  whatBtn("exWhatSong", sh.what === "song", true);
  whatBtn("exWhatAlbum", sh.what === "album", !!album);
  whatBtn("exWhatFolder", sh.what === "folder", !!folder);
  const songs = n => n + (n === 1 ? " song" : " songs");
  if (album) setControl("exWhatAlbum", {label: "This album (" + album.name + ", " + songs(album.list.length) + ")"});
  if (folder) setControl("exWhatFolder", {label: "This folder (" + folder.name + ", " + songs(folder.list.length) + ")"});
  const src = sh.what === "album" ? album : sh.what === "folder" ? folder : null;
  setControl("exGo", {label: src ? "Export " + songs(src.list.length) + "…" : "Export"});
  // built as elements (not one innerHTML string) so each chip owns its tap — the same shape the Mixer renders with
  const note = (box, text) => { box.innerHTML = ""; const s = document.createElement("span"); s.className = "lbl"; s.textContent = text; box.appendChild(s); };
  const fill = (box, tis, set, cls, onTap, empty) => {
    box.innerHTML = "";
    if (!tis.length) { note(box, empty); return; }
    for (const ti of tis) {
      const on = set.has(ti);
      const b = document.createElement("button");
      b.className = "chip " + cls + (on ? " selected" : " off");
      b.dataset.ti = String(ti);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.innerHTML = '<span class="dot" style="background:' + trackColor(ti) + '"></span>' + (on ? "✓ " : "") + exportTrackName(ti).replace(/&/g, "&amp;").replace(/</g, "&lt;") + (trackIsDrums(ti) ? " · kit" : "");
      b.addEventListener("click", () => onTap(ti));
      box.appendChild(b);
    }
  };
  if (src) {
    note(document.getElementById("exParts"), "parts are chosen per song: " + (sh.many === "all" ? "all" : "as shown"));
    note(document.getElementById("exTab"), "every melodic part of each song");
  } else {
    const all = exportPartsOf("all");
    fill(document.getElementById("exParts"), all, sh.parts, "expart", ti => {
      if (sh.parts.has(ti)) { sh.parts.delete(ti); sh.tab.delete(ti); }
      else { sh.parts.add(ti); if (!trackIsDrums(ti)) sh.tab.add(ti); }
      exportSheetRender();
    }, "no note tracks");
    const melodic = all.filter(ti => sh.parts.has(ti) && !trackIsDrums(ti));
    fill(document.getElementById("exTab"), melodic, sh.tab, "extab", ti => {
      if (sh.tab.has(ti)) sh.tab.delete(ti); else sh.tab.add(ti);
      exportSheetRender();
    }, "no melodic part chosen");
  }
  const tun = tabTuningOf(document.getElementById("exTuning").value), capo = tabCapoOf(document.getElementById("exCapo").value);
  // the line names the tuning (its strings, low to high) and capo, and says where tab goes from the formats ticked now
  const fTab = document.getElementById("exFmtTab").checked, fXml = document.getElementById("exFmtMusicxml").checked;
  const fPages = document.getElementById("exFmtPages").checked && document.getElementById("exInStaff").checked;
  const where = [fTab ? "one .txt file per part" : "", fXml ? "a TAB staff inside the MusicXML" : "", fPages ? "TAB under the staff on the pages" : ""].filter(Boolean);
  const anyTab = where.length > 0;
  document.getElementById("exTuningRow").classList.toggle("off", !anyTab);
  document.getElementById("exTuning").disabled = !anyTab; document.getElementById("exCapo").disabled = !anyTab;
  document.getElementById("exTabNote").textContent = anyTab
    ? "Tab: " + tun.label + " tuning (" + tun.names.slice().reverse().join(" ") + "), 24 frets" + (capo ? ", capo " + capo + " (frets counted from the capo)" : "") + " — " + where.join(", ").replace(/, ([^,]*)$/, " and $1") + "."
    : "No tab in this export — tick Tab, MusicXML or TAB under the staff to get one.";
  const nA = src ? null : exportAnnotations().length;
  document.getElementById("exAnnosN").textContent = src ? "(each song's own sections and chords)" : nA ? "(sections and chords — " + nA + " on this song)" : "(this song has none)";
  document.getElementById("exSplit").classList.toggle("on", sh.split === "per_part");
  document.getElementById("exSplit").setAttribute("aria-pressed", sh.split === "per_part" ? "true" : "false");
}
export function exportSheetRead() { // the request the sheet describes; saves the device prefs as it goes
  const sh = S.exportSheet || {what: "song", many: "shown", scopes: {album: null, folder: null}, parts: new Set(exportPartsOf("shown")), tab: new Set(), split: "together"};
  const p = exportPrefsSave({
    pages: document.getElementById("exFmtPages").checked, musicxml: document.getElementById("exFmtMusicxml").checked,
    tab: document.getElementById("exFmtTab").checked, midi: document.getElementById("exFmtMidi").checked,
    notes: document.getElementById("exFmtNotes").checked, inStaff: document.getElementById("exInStaff").checked,
    split: sh.split, paper: document.getElementById("exPaper").value === "a4" ? "a4" : "letter",
    tuning: tabTuningOf(document.getElementById("exTuning").value).id, capo: tabCapoOf(document.getElementById("exCapo").value)});
  const formats = {pages: p.pages, musicxml: p.musicxml, tab: p.tab, midi: p.midi, notes: p.notes};
  const more = {tuning: p.tuning, capo: p.capo, annotations: document.getElementById("exAnnos").checked};
  if (sh.what !== "song") {
    const src = sh.what === "album" ? sh.scopes.album : sh.scopes.folder;
    return {what: sh.what, album: src && sh.what === "album" ? src.name : undefined, parts: sh.many, split: sh.split, formats, tab_for: "melodic", in_staff: p.inStaff, paper: p.paper, ...more};
  }
  return {what: "song", parts: [...sh.parts], split: sh.split, formats, tab_for: [...sh.tab], in_staff: p.inStaff, paper: p.paper, ...more};
}
export function initExport1() {
  JOB_KINDS.export = {label: j => "Export · " + j.title};
  document.getElementById("filedlscore").addEventListener("click", () => { closeFileMenus(); exportSheetOpen(); });
  for (const [id, what] of [["exWhatSong", "song"], ["exWhatAlbum", "album"], ["exWhatFolder", "folder"]]) {
    document.getElementById(id).addEventListener("click", () => { if (!S.exportSheet) return; S.exportSheet.what = what; exportSheetRender(); });
  }
  document.getElementById("exShown").addEventListener("click", () => {
    if (!S.exportSheet) return;
    const parts = exportPartsOf("shown");
    S.exportSheet.many = "shown";
    S.exportSheet.parts = new Set(parts); S.exportSheet.tab = new Set(exportTabTracksOf("melodic", parts));
    exportSheetRender();
  });
  document.getElementById("exAll").addEventListener("click", () => {
    if (!S.exportSheet) return;
    const parts = exportPartsOf("all");
    S.exportSheet.many = "all";
    S.exportSheet.parts = new Set(parts); S.exportSheet.tab = new Set(exportTabTracksOf("melodic", parts));
    exportSheetRender();
  });
  document.getElementById("exSplit").addEventListener("click", () => {
    if (!S.exportSheet) return;
    S.exportSheet.split = S.exportSheet.split === "per_part" ? "together" : "per_part";
    exportPrefsSave({split: S.exportSheet.split});
    exportSheetRender();
  });
  for (const id of ["exTuning", "exCapo"]) document.getElementById(id).addEventListener("change", () => { // remembered as soon as picked, not only on Export
    exportPrefsSave({tuning: tabTuningOf(document.getElementById("exTuning").value).id, capo: tabCapoOf(document.getElementById("exCapo").value)});
    exportSheetRender();
  });
  for (const id of ["exFmtTab", "exFmtMusicxml", "exFmtPages", "exInStaff"]) document.getElementById(id).addEventListener("change", () => exportSheetRender());
  document.getElementById("exGo").addEventListener("click", async () => {
    const req = exportSheetRead();
    exportSheetClose();
    await runExportRequest(req);
  });
}
