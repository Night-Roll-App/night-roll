// src/player/player.js (layer 4) — the Night Roll Retro Player
// (docs/plans/2026-11-28-retro-player.md): what the "player" edition adds on
// top of the DAW's engine. Everything editor-shaped is hidden by css/app.css
// under body[data-edition="player"]; this module gives the listener a front
// door (the Library), a queue over album play (S.albumRun with the queue as
// its list — pass counting, fade, prev/next and wrap already live there),
// shuffle/repeat, a loop count and fade, per-track mute/solo/volume for the
// SESSION (never a track: annotation — a listener does not edit a song), and
// the lock-screen controls (./nowplaying.js). The visual is the roll only (the
// falling-keys view was removed here, Josh #1229: a narrow band he could not
// scroll). Every init here is a no-op outside the player edition.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { SYS_DIRS, sysText, sysWord } from "../systems.js";
import { setInfoImpl as setInfo, drawImpl as draw, logDebugImpl as logDebug } from "../ui/chrome.js";
import { loadSong, songErrRaw, songErrLost, SONG_CANT_PLAY, SONG_NOT_LOADED } from "../session/song.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { stop, play, heardSec, outputLatencySec, albumStrip, playCancel } from "../audio/transport.js";
import { tickToSec, secToTick } from "../midi/parse.js";
import { clampViewImpl as clampView, dispPitchExtent, pxqFloor, rowHFloor, songFitRowH, ROLL_AIR } from "../ui/chrome.js";
import { canvas, pxPerTick } from "../render/roll.js";
import { countUsage } from "../platform/usage.js";
import { setControl } from "../ui/controls.js";
import { updateTrackGains } from "../audio/engine.js";
import { CHIPS, chipModules, vaultFetch, chipVaultFile } from "../audio/chip.js";
import { albumPlayIdx, albumClear, albumNext, albumPrev } from "../session/album.js";
import { localFolders } from "../session/files.js";
import { albumEffectiveOrder, albumHasTrackData, setAlbumOrderPref, draftOrderOf, localAlbumOrder, localHasOrder, splitEffects, draftEffectOf, albumEffectOf, draftIsEffect, draftEffectUserOf, draftSetEffectUser, draftComposerUserOf, draftSetComposerUser, draftAlbumOf } from "../model/album-order.js";
import { appConfirmImpl as appConfirm, softFocus } from "../ui/chrome.js"; // same layer: the body, not the hooks.js port
import { segTitle, titleCaseSlug, folderOf, slugTitle } from "../model/catalog.js";
import { isCaptureKey, albumMetaCache, albumMetaFor } from "../model/provenance.js";
import { bundledPath } from "../platform/folder.js";
import { coverBoxName } from "./covers.js";
import { recentSongs } from "../platform/base.js";
import { idbDraftDelete, impSrcDelete, idbNsfGet, draftStoreKey } from "../platform/storage.js";
import { jobsOnChange, jobsFind, jobsSave, jobsNotify } from "../model/jobs.js";
import { nowPlayingUpdate, nowPlayingHandlers, nowPlayingCarPlayHooks, nowPlayingLatencyWatch } from "./nowplaying.js";
import { trackColor, topRow } from "../render/roll.js";
import { HELP_URL } from "../ui/notes.js";
import { nrAppsBlock } from "../ui/more-apps.js";
import { folderPickable, pickFolder } from "../import/hub.js";
import { inboxScan, inboxNoteSet, nativeImport } from "../import/hub.js";
import { ARCHIVE_CREDIT } from "../import/archive.js";
import { levelAheadTick, levelAheadWant } from "../import/level-ahead.js";
import { impReadDue, impReadFirst, impReadRoom, impReadSay, impReadTick, impReadWant } from "../import/read-again.js";
import { impCheckTick, impCheckBoot, impCheckNow, impCheckSay, impCheckLine } from "../import/import-check.js";
import { impScreenLeave, impPlainGame, impPlayTarget, impRunning, impSheetClose, impSwapDue, impTrashList, impTrashUndo, impEffectsBackfill, impCreditsBackfill, impFileCredit, impPlayerPaint, impHeldLine, impHeldRetry, impHeldDismiss } from "../import/capture.js";
import { playerHelpParse, playerHelpSearch } from "./help-corpus.js";
import { playerHelpBuild, playerHelpSourceBlocked, playerHelpFailedLine, PLAYER_HELP_SOURCE_ANSWER, PLAYER_HELP_PLACEHOLDER, PLAYER_HELP_FOOTNOTE, PLAYER_HELP_UNAVAILABLE } from "./help-prompt.js";
import { playerHelpStatus, playerHelpAsk, initPlayerHelpModel } from "./help-model.js";
import { songLS, kvOpen, songLSOnRemote } from "../platform/songstore.js";
import { cloudSettingsBlock, cloudPlugin, initCloud1, cloudForget, cloudRowsShown, cloudRowLine, cloudRowTap, cloudSystemLabel } from "./cloud.js";
import { cloudStateSoon } from "./cloud-state.js";
import { spaceRefresh, spaceClearCaches, spaceFmt } from "./space.js";
import { initRating1, ratingTick } from "./rating.js";
import { initListen1, listenLoaded, listenTick, listenSnap, listenOf, listenRow, listenLine, listenFmt, listenPlaysWord, listenWhen, listenTotal, listenTopGames, listenTopSongs, listenRanked, listenReset } from "./listen.js";
import { initLists1, listsLoaded, listsView, listIsFav, listsFavToggle, listsFavSet, listsFavPaths, listById, listsSorted, listNameCheck, listCreate, listRename, listDelete, listHas, listAdd, listRemove, listReorder, listDropIndex, listsResolve, LIST_NAME_MAX } from "./lists.js";
import { discoverGames, discoverGameOf, discoverKeptGames, discoverTrack, discoverKept, discoverKeep, discoverKeepTap, discoverOpenCredit, discoverPlays, discoverMaker, discoverSettingsBlock, renderCredits } from "./discover.js";
import { renderFind, findRedraw, findTyping, findClose, findArrived, findTitleOf, findUnlink, findMenuItem, findLandedLine } from "./find.js";
import { laneNames } from "./lanes.js";
import { blindYield, blindOpen } from "./blind.js";
import { openInMenuItem, openInCurrent } from "./open-in.js";
import { frontAddedNote, frontStart, frontLeft, frontLeave } from "./front.js";
import { coverArtSet, coverFill, coverForget, coverMenuItems, coversSettingsBlock, coversScan, coverPickRender, initCovers1, coversRetryDue, coverStripEl, coverAltsOpen, coverArtData } from "./covers.js";

const PREF = "nr-player-"; // device-local prefs: loop count, fade, repeat, shuffle (UI toggles, never song state)
export const PLAYER_TABS = ["discover", "library", "playlists", "queue", "tracks", "settings", "help"];
export function playerTabOf(t) { return t === "about" ? "help" : PLAYER_TABS.includes(t) ? t : "library"; } // "about" was this tab's name: anything that still holds it opens Help
export const PLAYER_SIDE_TABS = ["queue", "tracks"]; // on an iPad these are a column beside the notes, the other tabs a full page
export const REPEAT_MODES = ["all", "one", "off"];
export const FORMATS = "NSF · NSFe · GBS · SPC · VGM · VGZ · PSF · PSF2 · USF · MIDI · zip · 7z · rar · rsn";

export function playerPrefsLoad() {
  const p = S.player;
  try {
    const passes = localStorage.getItem(PREF + "passes"); if (passes) p.passes = passes === "inf" ? Infinity : Math.max(1, Math.min(9, +passes || 2));
    const fade = localStorage.getItem(PREF + "fade"); if (fade !== null && Number.isFinite(+fade)) p.fade = Math.max(0, Math.min(10, +fade));
    const rep = localStorage.getItem(PREF + "repeat"); if (REPEAT_MODES.includes(rep)) p.repeat = rep;
    p.shuffle = localStorage.getItem(PREF + "shuffle") === "1";
    p.bySystem = localStorage.getItem(PREF + "libby") === "system";
    p.libGame = localStorage.getItem(PREF + "libgame") || null; // the game page that was open (Josh #441: reopen what was open)
    p.libAt = localStorage.getItem(PREF + "libat") || null; // the list's place: the game row last opened
    const lv = localStorage.getItem(PREF + "libview"); p.libView = lv === "list" || lv === "grid" ? lv : null; // stored once he picks; until then by the window
    p.fx = localStorage.getItem(PREF + "fx") === "play" ? "play" : "skip"; // sound effects (#1630): how this device plays them
    const fg = JSON.parse(localStorage.getItem(PREF + "fxgame") || "{}"); p.fxGame = {}; // a game's own choice, by game id
    if (fg && typeof fg === "object") for (const [k, v] of Object.entries(fg)) if (v === "skip" || v === "play") p.fxGame[k] = v;
  } catch (err) { /* private mode: defaults */ }
  try { // where Up next came from, and the Playlists tab's open page (reopen what was open): their own try, a damaged one costs only itself
    const q = JSON.parse(localStorage.getItem(PREF + "qsrc") || "null");
    p.queueSrc = q && ["game", "list", "fav", "one"].includes(q.kind) ? {kind: q.kind, ...(typeof q.id === "string" ? {id: q.id} : {}), ...(q.home === true ? {home: true} : {})} : {kind: "game"};
    p.plOpen = localStorage.getItem(PREF + "plopen") || null;
    const side = localStorage.getItem(PREF + "side"); p.side = PLAYER_SIDE_TABS.includes(side) ? side : null;
  } catch (err) { p.queueSrc = {kind: "game"}; }
  try { // what was imported last (playerAdded)
    const a = JSON.parse(localStorage.getItem(PREF + "added") || "null");
    p.added = a && Array.isArray(a.ids) ? {q: String(a.q), ids: a.ids.map(String)} : null;
  } catch (err) { p.added = null; }
  try { // its own try: a damaged list costs the folds, never the prefs above
    const f = JSON.parse(localStorage.getItem(PREF + "folded") || "[]");
    p.folded = Array.isArray(f) ? playerSystemIds().filter(id => f.includes(id)) : [];
  } catch (err) { p.folded = []; }
}
export function playerPrefsSave() {
  const p = S.player;
  try {
    localStorage.setItem(PREF + "passes", p.passes === Infinity ? "inf" : String(p.passes));
    localStorage.setItem(PREF + "fade", String(p.fade));
    localStorage.setItem(PREF + "repeat", p.repeat);
    localStorage.setItem(PREF + "shuffle", p.shuffle ? "1" : "0");
    localStorage.setItem(PREF + "libby", p.bySystem ? "system" : "az");
    if (p.libGame) localStorage.setItem(PREF + "libgame", p.libGame); else localStorage.removeItem(PREF + "libgame");
    if (p.libAt) localStorage.setItem(PREF + "libat", p.libAt); else localStorage.removeItem(PREF + "libat");
    if (p.libView) localStorage.setItem(PREF + "libview", p.libView); else localStorage.removeItem(PREF + "libview");
    localStorage.setItem(PREF + "fx", p.fx === "play" ? "play" : "skip");
    if (p.fxGame && Object.keys(p.fxGame).length) localStorage.setItem(PREF + "fxgame", JSON.stringify(p.fxGame)); else localStorage.removeItem(PREF + "fxgame");
  } catch (err) { /* private mode */ }
  cloudStateSoon(true); // Settings › iCloud: the prefs that follow him go to his other devices (only when one of those changed)
}

// ---- the library model: games → tracks, from the bundled catalog and this device's imports
// A game's system is its console folder (albums/<console>/<game>/): an import lands there by its file's chip
// (capture.js impDirFor), a published album sits there in the repo. Order = the Library's By system sections (Josh
// #1391); words = what a search for the system alone matches (a bare "nes" must not also list every SNES game).
export const PLAYER_SYSTEMS = SYS_DIRS.map(([key, dir]) => ({dir, label: sysWord(key), words: sysWord(key + ".search").split("|")})); // the names: src/systems.js
export const PLAYER_OTHER_SYSTEM = "Other"; // MIDI imports and the starters: no console
// The house section (Josh, 2026-12-03: his own albums under NES / Game Boy / SNES "might look sketchy" as fake games):
// Night Roll's three albums that ship in the app (albums/originals/) list in one section of their own, last; the
// Starters are not originals and stay under Other. A house album is no console's: his songs with the voices he wrote
// them on, played by the synth as Night Roll plays them (Josh, 2026-12-03: "I was expecting to hear the exact same
// stuff that I hear in Night Roll" — the first build's chip files were three channels and made-up instruments), so
// it has no system and its line names the artist alone.
// The wording is Josh's (he picked "Night Roll Originals"): only here. The id is the fold pref's key and never
// follows the wording.
export const PLAYER_HOUSE = {id: "originals", label: "Night Roll Originals", chip: "Originals", artist: "Night Roll", dir: "albums/originals/"};
export function playerHouseLine(g) { return g.artist || PLAYER_HOUSE.artist; } // "Night Roll"
export function playerSystemOf(path) {
  const top = folderOf(path || "").split("/")[0];
  const sys = PLAYER_SYSTEMS.find(x => x.dir === top);
  return sys ? sys.label : "";
}
// Sound effects (Josh #1629, #1630; app-player docs/plans/2026-12-03-sound-effects-choice.md): a game's mode is its own
// choice if set, else this device's ("skip" by default). Skip: songs = the music (Play, Shuffle, Next, Up next, the lock
// screen all build from it), effects = a folded part at the end, its own queue. Play: every track in game order, the
// effects tagged. A game whose every track is an effect plays them all as songs (plan Q5): hiding all of it leaves nothing.
export const PLAYER_FX_MODES = ["skip", "play"];
export function playerFxMode(id) { const own = S.player.fxGame && S.player.fxGame[id]; return own === "skip" || own === "play" ? own : S.player.fx === "play" ? "play" : "skip"; }
export function playerFxSplit(all, isFx, mode) { // → {all, songs, effects, marked: [effect paths], tagged: [paths tagged among the songs], fx: count}
  const {songs, effects} = splitEffects(all, isFx);
  const marked = effects.map(([, p]) => p);
  if (!songs.length || !effects.length) return {all, songs: all, effects: [], marked, tagged: [], fx: 0};
  if (mode === "play") return {all, songs: all, effects: [], marked, tagged: marked, fx: marked.length};
  return {all, songs, effects, marked, tagged: [], fx: marked.length};
}
// a game named only by its folder: catalog.js slugTitle (Roman numerals, small words, the marks a slug lost); a real
// name (an album's folder name, FOLDER_NAMES) is shown as given
export function playerDisplayTitle(slug) { return slugTitle(slug); }
export function playerGames() {
  const out = [];
  for (const [album, list] of Object.entries(S.CATALOG)) {
    if (!list || !list.length) continue;
    const id = "pub:" + album, fxMode = playerFxMode(id);
    const split = playerFxSplit(albumEffectiveOrder(album).map(([t, p]) => [t, p]), p => { const e = albumEffectOf(album, p); return !!(e && e.isEffect); }, fxMode);
    const meta = albumMetaCache["albums/" + folderOf(list[0][1])];
    out.push({id, title: album, system: playerSystemOf(list[0][1]), artist: (meta && typeof meta.artist === "string" && meta.artist) || "", local: false, bundled: bundledPath(list[0][1]), house: bundledPath(list[0][1]) && list[0][1].startsWith(PLAYER_HOUSE.dir), dir: folderOf(list[0][1]), ordered: albumHasTrackData(album), fxMode, ...split});
  }
  const folders = localFolders();
  for (const [folder, keys] of Object.entries(folders)) {
    if (!keys.length) continue;
    const capture = keys.every(isCaptureKey);
    const id = "loc:" + folder, fxMode = playerFxMode(id);
    const split = playerFxSplit(playerLocalOrder(keys, capture).map(k => [songTitleOf(k), k]), draftIsEffect, fxMode); // his mark, else the import's verdict
    const seg = folder.split("/").pop(), named = segTitle(folder);
    out.push({id, folder, title: findTitleOf(id, named && named !== titleCaseSlug(seg) ? named : draftAlbumOf(keys[0]) || playerDisplayTitle(seg)), system: playerSystemOf(keys[0]), local: true, ordered: localHasOrder(keys), fxMode, ...split});
  }
  out.push(...discoverKeptGames()); // Discover tracks he kept, a game per set
  // a bundled console album the user also imported (the same zip: same folder, or the same title on the same system)
  // lists once, as the import — theirs to reorder, mark and remove; the bundled copy returns when the import goes
  const mine = out.filter(g => g.local);
  const same = (a, b) => a.folder === b.dir || (a.system === b.system && a.title.toLowerCase() === b.title.toLowerCase());
  return out.filter(g => !(g.bundled && g.system && mine.some(m => same(m, g))))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, {numeric: true, sensitivity: "base"}))
    .map(coverArtSet); // its box art (./covers.js): from memory, the object URL made once per picture, never here
}
// the launch's "library listed" mark (session/boot.js launchLine): one full Library build, timed
export function playerLaunchMeasure() {
  const t0 = performance.now();
  let n = 0;
  try { for (const g of playerGames()) n += g.all.length; } catch (err) { return; }
  const t1 = performance.now();
  Object.assign(S.bootMarks, {library: t1, libraryMs: t1 - t0, songs: n});
}
// An import the app was closed or reloaded in the middle of (jobsLoad marks it "interrupted") stops where it was and
// nothing resumes it — the Library said nothing, and Chrono Trigger looked complete at 44 of 92 (Josh #1257).
// Listed until dismissed or until a later import of the same game.
// Since #1258 a kept copy of the picked files lets the import carry on by itself (capture.js impResumeBoot); the note
// is left for an import with no copy, and waits while boot looks for one. A copy being imported again says nothing
// either; once it is over, a game it carried on has retired its old job (impResumeRetire), so what is still listed is
// a game whose kept files no longer read — the one case where picking the same files again is the answer (#1402).
export function playerStoppedImports() {
  if (S.impResumeCheck) return [];
  const q = S.impQueue, live = q && !q.done ? q.id : null, held = S.impHeld ? S.impHeld.id : null; // a held pick has its own line (impHeldLine)
  return S.jobs.filter(j => j.kind === "capture" && j.state === "interrupted" && !(live && j.src === live) && !(held && j.src === held) && !S.jobs.some(o => o !== j && o.kind === "capture" && o.slug === j.slug && o.started > j.started));
}
export function playerStoppedDismiss(id) { // = sheets.js jobsDismiss; a kept copy of its files goes too (OK = he is done with that import)
  const j = S.jobs.find(x => x.id === id);
  if (j && j.src) impSrcDelete(j.src);
  S.jobs = S.jobs.filter(x => x.id !== id); jobsSave(true); jobsNotify();
}
export function playerStoppedLine(j) {
  const items = j.items || [], done = items.filter(it => it.st === "done").length;
  return "⚠ " + j.title + ": the import stopped at " + done + " of " + items.length + " songs — the app closed while it ran. Import the same files again to bring in the rest.";
}
// A local album in its game's order: the place each capture recorded (draft.order — impCaptureCommit), unrecorded
// songs after the recorded ones; A–Z (by key for a capture, by title otherwise) only where nothing records one
export function playerDraftOrder(key) { return draftOrderOf(key); }
export function playerLocalOrder(keys, capture) { return localAlbumOrder(keys, S.albumOrderPref, songTitleOf, capture); }
export function playerSystemQuery(q) { // the system a search names outright ("snes", "super nintendo", "gb"), else null
  q = (q || "").trim().toLowerCase().replace(/\s+/g, " ");
  return PLAYER_SYSTEMS.find(x => x.words.includes(q) || x.label.toLowerCase() === q) || null;
}
export function playerFilter(games, q) { // a search hits the game, its system, its box's name, or a track title; a hit on the game keeps every track
  q = (q || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return games;
  const sys = playerSystemQuery(q);
  if (sys) return games.filter(g => g.system === sys.label); // a system's name alone: that system's games, all of them
  const out = [];
  for (const g of games) {
    const words = (PLAYER_SYSTEMS.find(x => x.label === g.system) || {words: []}).words;
    const house = g.house ? " " + PLAYER_HOUSE.label + " " + playerHouseLine(g) : "";
    if ((g.title + " " + g.system + " " + words.join(" ") + house + " " + coverBoxName(g.id)).toLowerCase().includes(q)) { out.push(g); continue; } // the box: a rip that calls itself by its Japanese name is found by its US one (Josh #577)
    // a composer (plan §4.3): every credited song his → the whole game; some of them → those songs, under the game
    const cr = playerCreditPeek(g), hit = cr ? playerCreditHits(g, cr, q) : null;
    if (hit && hit.all) { out.push({...g, creditAll: cr.text}); continue; } // the row says why: "Music by …"
    const creditHits = hit ? hit.paths : new Set();
    const songs = g.songs.filter(([t, p]) => t.toLowerCase().includes(q) || creditHits.has(p)), effects = (g.effects || []).filter(([t]) => t.toLowerCase().includes(q));
    if (songs.length || effects.length) out.push({...g, songs, effects, ...(creditHits.size ? {creditHits, creditOf: cr.songs} : {})});
  }
  return out;
}
// the music songs whose credit names q ({all: every credited song does, paths}), or null when none does
function playerCreditHits(g, cr, q) {
  const credited = playerCreditMusic(g).filter(([, p]) => String(cr.songs[p] || "").trim());
  const paths = new Set(credited.filter(([, p]) => String(cr.songs[p]).toLowerCase().includes(q)).map(([, p]) => p));
  return paths.size ? {all: paths.size === credited.length, paths} : null;
}
export function playerBySystem(games) { // [{id, label, chip, unit, games}] A–Z by name, Other then the house section last; empty ones left out (Josh #1400)
  const order = PLAYER_SYSTEMS.map(x => x.label).sort((a, b) => a.localeCompare(b, "en", {numeric: true})).concat(PLAYER_OTHER_SYSTEM);
  const groups = new Map(order.map(l => [l, []])), house = [];
  for (const g of games) (g.house ? house : groups.get(g.system || PLAYER_OTHER_SYSTEM)).push(g);
  const out = order.filter(l => groups.get(l).length).map(label => ({id: playerSystemId(label), label, chip: label, unit: "game", games: groups.get(label)}));
  if (house.length) out.push({id: PLAYER_HOUSE.id, label: PLAYER_HOUSE.label, chip: PLAYER_HOUSE.chip, unit: "album", games: house});
  return out;
}
export function playerSetBySystem(on) { S.player.bySystem = !!on; playerPrefsSave(); }
// Folded systems (Josh, 2026-12-03: "I have to scroll way around"): a heading folds its games away. The list of folded
// ids is one small device pref; a search shows every match whatever is folded. The write is its own guarded one (his
// phone's localStorage was full, a734fcb0): refused, the fold still holds until the app closes.
export function playerSystemIds() { return PLAYER_SYSTEMS.map(x => x.dir).concat("other", PLAYER_HOUSE.id); }
export function playerGroupId(g) { return g.house ? PLAYER_HOUSE.id : playerSystemId(g.system); } // the By system section a game lists in
export function playerSystemId(label) { const sys = PLAYER_SYSTEMS.find(x => x.label === label); return sys ? sys.dir : "other"; }
export function playerIsFolded(id) { return (S.player.folded || []).includes(id); }
export function playerSetFolded(ids) {
  S.player.folded = playerSystemIds().filter(id => ids.includes(id));
  try {
    if (S.player.folded.length) localStorage.setItem(PREF + "folded", JSON.stringify(S.player.folded)); else localStorage.removeItem(PREF + "folded");
  } catch (err) { /* full or private: folded for this launch only */ }
}
export function playerFoldToggle(id) { const f = S.player.folded || []; playerSetFolded(f.includes(id) ? f.filter(x => x !== id) : f.concat(id)); }
export function playerFoldAll(ids) { playerSetFolded((S.player.folded || []).concat(ids)); } // the systems in the list now; one that arrives later comes open
export function playerUnfoldAll() { playerSetFolded([]); }
export function playerUnfoldPlaying(games) { // back at the list: the playing song's system is open, so its Playing mark shows
  const cur = S.currentPath ? gameOfPath(games || playerGames(), S.currentPath) : null;
  const id = cur ? playerGroupId(cur) : null;
  if (id && playerIsFolded(id)) playerSetFolded(S.player.folded.filter(x => x !== id));
}
// List | Grid (plan step 5, Q1): his pick on this device, else List on a phone and Grid on an iPad — the iPad test is the
// sheet's own (css/app.css: the 900 pt sheet). Columns are CSS (auto-fill, cells ≥ 150 pt): a pure function of the
// list's width, so no script reacts to a resize and nothing can loop.
export const PLAYER_WIDE = "(min-width: 700px) and (min-height: 501px)";
export function playerLibView() {
  const v = S.player.libView;
  if (v === "list" || v === "grid") return v;
  return typeof window !== "undefined" && window.matchMedia && window.matchMedia(PLAYER_WIDE).matches ? "grid" : "list";
}
export function playerSetLibView(v) { S.player.libView = v === "grid" ? "grid" : "list"; playerPrefsSave(); }
export function playerListOf(g, path) { // the queue a path plays in: its game's songs, or its effects (they are their own queue)
  return (g.effects || []).some(([, p]) => p === path) ? g.effects : g.songs;
}
// the game a playing, recent or listed song belongs to: the Library's, else its Discover set (a track not kept)
export function playerGameOf(path) { return gameOfPath(playerGames(), path) || discoverGameOf(path); }
export function playerAllGames() { return playerGames().concat(discoverGames()); } // for lists of paths: a kept track's Library game comes first
// ---- what plays now, the one source of every Playing and Paused on a page: a game's row and page, a song's row, a Discover
// card, Up next. "playing": it sounds. "loading": it starts by itself once its file and voices are in. "paused": it has a
// place to go on from. "": anything else, also a song that is only open (after a relaunch, a first launch, at its end).
export const PLAYER_STATE_WORD = {playing: "Playing", loading: "Loading", paused: "Paused"};
export function playerSongState(path) {
  if (!path || path !== S.currentPath || S.blind.secret) return "";
  if (S.playing) return "playing";
  if (play.waiting || S.albumRun && S.albumRun.opening) return "loading";
  return S.player.pausedAt > 0 && S.player.posKey === path ? "paused" : ""; // posKey: the song pausedAt is a place in; for half a second after a change it is the last one's
}
function playerNowMark() { // {path, state, id: the Library game that holds it}
  const path = S.currentPath || "", state = playerSongState(path);
  if (!S.player.now || S.player.now.path !== path) { const g = path ? gameOfPath(playerGames(), path) : null; S.player.now = {path, state, id: g ? g.id : null}; }
  S.player.now.state = state;
  return S.player.now;
}
export function playerMark(paint) { S.player.marks.push(paint); paint(playerNowMark()); } // paint({path, state, id}): called now, and again whenever what plays changes while the page is open
export function playerMarksSync() { // playerBar and the 500 ms tick call it: nothing is redrawn unless the song or its state changed
  const key = (S.currentPath || "") + "|" + playerSongState(S.currentPath);
  if (S.player.markKey === key) return;
  S.player.markKey = key;
  if (S.blind.on) return;
  const now = playerNowMark();
  for (const paint of S.player.marks) paint(now);
}
export function gameOfPath(games, path) { return games.find(g => g.songs.some(([, p]) => p === path) || (g.effects || []).some(([, p]) => p === path)) || null; }
// After a move or a change of mode the queue follows, without a restart: the track playing plays on (even one just
// moved out of the list), the rest of Up next becomes the list it was (the songs, or the effects) as it is now —
// shuffled order kept, a newcomer at the end. A queue of one track (a search hit) is left as it is.
export function playerQueueResync() {
  const kind = (S.player.queueSrc || {}).kind || "game";
  if (kind === "list" || kind === "fav") { listQueueResync(); return; } // a playlist is never turned into the whole game
  if (kind !== "game") return; // "one": what was left of a deleted playlist stays as it is
  const run = S.albumRun;
  if (!run || run.album !== "queue" || !S.player.queueOrig) return;
  const cur = run.list[run.idx] && run.list[run.idx][1];
  const g = cur && gameOfPath(playerGames(), cur);
  if (!g) return;
  const inGame = new Set(g.all.map(([, p]) => p));
  const others = S.player.queueOrig.filter(([, p]) => p !== cur);
  if (!others.length || !others.every(([, p]) => inGame.has(p))) return;
  const fxSet = new Set(g.effects.map(([, p]) => p));
  const nFx = others.filter(([, p]) => fxSet.has(p)).length;
  const base = g.effects.length && nFx > others.length - nFx ? g.effects : g.songs;
  const want = new Set(base.map(([, p]) => p));
  const orig = g.all.filter(([, p]) => want.has(p));
  const withCur = g.all.filter(([, p]) => want.has(p) || p === cur);
  let list;
  if (S.player.shuffle) { const have = new Set(run.list.map(([, p]) => p)); list = run.list.filter(([, p]) => want.has(p) || p === cur).concat(orig.filter(([, p]) => !have.has(p))); }
  else list = withCur.map(s => [s[0], s[1]]);
  S.player.queueOrig = orig.map(s => [s[0], s[1]]);
  run.list = list; run.idx = Math.max(0, list.findIndex(([, p]) => p === cur));
  albumStrip();
}
// a move (#1630 §3.4): his mark on that one track (draft.effectUser), an imported game's only — nothing else changes
export function playerMoveTrack(g, path, toEffect) {
  if (!g || !g.local || !draftSetEffectUser(path, toEffect)) { setInfo("couldn't move that track"); return false; }
  const title = songTitleOf(path);
  const mode = playerFxMode(g.id);
  setInfo(toEffect ? title + " moved to sound effects" + (mode === "skip" ? " — bottom of this game" : "") : title + " moved to songs");
  cloudStateSoon(); // his mark goes to his other devices (Settings › iCloud)
  playerQueueResync();
  if ($("playersheet") && $("playersheet").classList.contains("on")) playerSheetRender();
  playerBar();
  return true;
}
export function playerSetFx(mode) { // Settings › Sound effects: every game without its own choice
  S.player.fx = mode === "play" ? "play" : "skip";
  playerPrefsSave();
  playerQueueResync();
  setInfo(S.player.fx === "play" ? "sound effects play with the songs" : "sound effects skipped — at the bottom of each game");
  if ($("playersheet") && $("playersheet").classList.contains("on")) playerSheetRender();
  playerBar();
}
export function playerSetFxGame(id, mode) { // a game's "…" › Sound effects; the device's own choice clears the game's (it follows Settings again)
  const m = S.player.fxGame || (S.player.fxGame = {});
  if (mode === (S.player.fx === "play" ? "play" : "skip")) delete m[id]; else m[id] = mode;
  playerPrefsSave();
  playerQueueResync();
  if ($("playersheet") && $("playersheet").classList.contains("on")) playerSheetRender();
  playerBar();
}
// the plain words under an effect (never a number that reads as a score): his own move, else the verdict's reason
export function playerFxReason(g, path) {
  if (g && g.local && draftEffectUserOf(path) === true) return "you moved it here";
  const e = g && g.local ? draftEffectOf(path) : g ? albumEffectOf(g.title, path) : null;
  const r = String((e && e.reason) || "");
  const named = /^named "([^"]+)"/.exec(r);
  return /^short/.test(r) ? "short, no loop" : named ? "its name says \u201c" + named[1] + "\u201d" : /^not on the soundtrack/.test(r) ? "not on the soundtrack" : "";
}

// ---- the queue ("Up next" on screen): an album run whose list is ours. Starting ANY track lines up its whole game
// (playerQueueStart(g.songs, i)) so the music carries on after the song — the sheet says so in words
export function shuffled(list, firstPath) { // Fisher–Yates; the song that is playing stays first so the ear hears no jump
  const rest = list.filter(([, p]) => p !== firstPath);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const first = list.find(([, p]) => p === firstPath);
  return first ? [first, ...rest] : rest;
}
// src: where the songs came from — {kind: "game"} (the default: every older caller), {kind: "list", id}, {kind: "fav"}
export function playerQueueStart(songs, idx, src) {
  if (!songs || !songs[idx]) return;
  if (S.blind.quiet) blindYield(); // something else plays: the blind test goes, its round kept
  const path = songs[idx][1];
  playerQueueSrcSet(src || {kind: "game"});
  S.player.queueOrig = songs.map(s => [s[0], s[1]]);
  const list = S.player.shuffle ? shuffled(S.player.queueOrig, path) : S.player.queueOrig.slice();
  const at = list.findIndex(([, p]) => p === path);
  S.albumRun = {album: "queue", list, idx: Math.max(0, at), passes: S.player.passes, gen: 0};
  albumStrip();
  playerSheetClose();
  const p = albumPlayIdx(Math.max(0, at)).catch(playerPlayFailed);
  playerProgress(); // the tap draws the new song's top at once: see playerProgress
  return p;
}
// a play that throws must say so: the player's ▶ and its library rows are the only controls, and a swallowed rejection
// left a tap with no sound, no moving cursor and no message
// ▶ Play on the finished import screen (Retro plan 2026-12-02 step 2): the screen goes and the game that just came in
// starts at its first song, in game order, the rest of it as Up next. Nothing plays by itself: only this tap.
export function playerPlayImported() {
  if (impRunning()) { setInfo("the import is still running"); return false; }
  const folder = impPlayTarget(S.impQueue);
  if (!folder) { setInfo("nothing from this import to play"); return false; }
  impSheetClose();
  const want = folder.replace(/^albums\//, ""); // a draft's folder (localFolders) is named without albums/
  const g = playerGames().find(x => x.local && x.folder === want);
  if (!g || !g.songs.length) { setInfo("that game has no songs to play"); return false; }
  playerQueueStart(g.songs, 0);
  return true;
}
// ---- A file handed over (tapped in Files, sent from Safari or a share sheet; to-do #2970) plays by itself: he chose the
// app for that file, so that tap is the play tap. The import queue (capture.js impQueueRun) calls this for every song
// that comes in, once more when an album is over, and with no album when the queue is. The first song that is music
// starts at once in place of whatever played, the import screen goes, and the game's other songs join Up next as they
// come in. Every import of his (not a game from iCloud) also puts its new games on top of the Library.
export function playerImportArrived(q, a, job, over) {
  if (!a) { playerHandOver(q); return; }
  const done = job.items.filter(x => x.st === "done" && x.key);
  if (!done.length || (!over && done.length === a.arrived)) return; // a job changes a hundred times a song
  a.arrived = done.length;
  const folder = folderOf(done[0].key);
  if (done.length > (a.had || 0)) playerAdded(q.id, "loc:" + folder);
  if (!a.had) findArrived(q.id, "loc:" + folder, [a.label, a.src && a.src.zipKey ? String(a.src.zipKey).split("|")[0] : "", ...(a.src && Array.isArray(a.src.files) && a.src.files.length === 1 ? [a.src.files[0].name] : [])].map(n => String(n || "").replace(/\.[a-z0-9]{2,6}$/i, ""))).catch(() => {}); // new here: the game he looked for? (./find.js)
  if (!q.play) return;
  if (q.run) { if (q.runFolder === folder) playerRunGrow(q.run, folder); return; }
  const first = done.find(x => !draftIsEffect(x.key)) || (over ? done[0] : null); // a set can open with a one-second noise
  if (first) playerHandPlay(q, folder, first.key);
}
function playerHandPlay(q, folder, path) {
  const g = playerGames().find(x => x.local && x.folder === folder);
  const list = g ? playerListOf(g, path) : [], i = list.findIndex(([, p]) => p === path);
  if (i < 0) return false;
  if (q) impScreenLeave(q);
  const started = playerQueueStart(list, i);
  if (q) { q.run = S.albumRun; q.runFolder = folder; q.title = g.title; q.started = Promise.resolve(started).catch(() => {}); }
  return true;
}
function playerRunGrow(run, folder) { // the songs that came in since: Up next is the whole game again, the playing song where it was
  if (S.albumRun !== run) return; // he plays something else by now
  const cur = run.list[run.idx] && run.list[run.idx][1], g = playerGames().find(x => x.local && x.folder === folder);
  const orig = g && cur ? playerListOf(g, cur).map(s => [s[0], s[1]]) : [];
  if (!orig.some(([, p]) => p === cur)) return;
  S.player.queueOrig = orig;
  const have = new Set(run.list.map(([, p]) => p));
  run.list = S.player.shuffle ? run.list.concat(shuffled(orig.filter(([, p]) => !have.has(p)))) : orig.slice();
  run.idx = run.list.findIndex(([, p]) => p === cur);
  albumStrip(); playerBar();
}
function playerHandOver(q) { // the queue of a hand-over is through: what was in already plays, and what did not come in is said
  if (!q.run) {
    const folder = String(impPlayTarget(q) || "").replace(/^albums\//, ""), g = folder && playerGames().find(x => x.local && x.folder === folder);
    if (!g || !g.songs.length || !playerHandPlay(q, folder, g.songs[0][1])) return; // nothing came in: the import screen stays and says why
  }
  const line = playerHandLine(q);
  if (line) q.started.then(() => { if (S.impQueue === q) setInfo(line); }); // after the song's own opening line
}
export function playerHandLine(q) {
  const came = q.albums.filter(a => a.st === "already" || a.ok > 0), fresh = came.filter(a => a.st !== "already" && a.ok > (a.had || 0));
  const lost = q.albums.filter(a => a.st === "failed" && !(a.ok > 0)), bad = came.reduce((n, a) => n + (a.bad || []).length, 0);
  const s = (n, one) => n + " " + one + (n === 1 ? "" : "s");
  return [!fresh.length ? (q.title || "It") + " was already in your Library" : came.length === 1 ? (q.title || came[0].label) + " is in your Library" : s(came.length, "game") + " are in your Library",
    bad ? s(bad, "song") + " couldn't be read" : "",
    lost.length === 1 ? lost[0].label + ": " + impPlainGame(lost[0]) : lost.length ? s(lost.length, "file") + " couldn't be read" : "",
    q.trash && q.trash.length ? "the old version is in Settings" : ""].filter(Boolean).join(" · ");
}
// a MIDI handed over: it is kept already (hub.js localMidiKeep), so it plays. had: it was in the Library before
export function playerHandMidi(key, had) { if (!had) playerAdded("midi " + key, "loc:" + folderOf(key)); return playerHandPlay(null, folderOf(key), key); }
function playerAdded(q, id) { // the Library's JUST ADDED: this import's games, in place of the last one's
  const was = S.player.added;
  if (was && was.q === q && was.ids.includes(id)) return;
  frontAddedNote(id); // the front page's Newly added
  S.player.added = was && was.q === q ? {q, ids: was.ids.concat(id)} : {q, ids: [id]};
  try { localStorage.setItem(PREF + "added", JSON.stringify(S.player.added)); } catch (err) { /* private mode: until the app closes */ }
}
export function playerPlayFailed(err) {
  if (songErrRaw(err)) { logDebug("play failed: " + err.message); setInfo("This song " + (songErrLost(err) ? SONG_NOT_LOADED : SONG_CANT_PLAY)); return; }
  setInfo("couldn't play: " + (err && err.message || err));
}
export function playerQueueFromCurrent() { // Prev/Next with no run (after a relaunch): the playlist it came from when that still holds the song, else its game
  const g = playerGameOf(S.currentPath);
  if (!g) return null;
  const fromList = playerSrcSongs(S.player.queueSrc);
  const listed = !!fromList && fromList.some(([, p]) => p === S.currentPath);
  // the lists not read yet (Next right after a relaunch): this run is the game's, but the stored source stays — the
  // playlist is still his once the store answers (review: a Next before kvOpen forgot it for good)
  if (!listed) { const src = {kind: "game", ...((S.player.queueSrc || {}).home ? {home: true} : {})}; if (listsLoaded()) playerQueueSrcSet(src); else S.player.queueSrc = src; }
  const songs = listed ? fromList : playerListOf(g, S.currentPath); // an effect: the effects (from song 1 skipped song 1, review S3)
  const at = songs.findIndex(([, p]) => p === S.currentPath);
  S.player.queueOrig = songs.map(s => [s[0], s[1]]);
  const list = S.player.shuffle ? shuffled(S.player.queueOrig, S.currentPath) : S.player.queueOrig.slice();
  S.albumRun = {album: "queue", list, idx: Math.max(0, list.findIndex(([, p]) => p === S.currentPath)), passes: S.player.passes, gen: 0};
  albumStrip();
  return at;
}
// ---- a playlist or Favorites as the queue (retro-player#14; the store is ./lists.js)
export function playerQueueSrcSet(src) {
  S.player.queueSrc = src && ["game", "list", "fav", "one"].includes(src.kind) ? {kind: src.kind, ...(src.id ? {id: src.id} : {}), ...(src.home ? {home: true} : {})} : {kind: "game"}; // home: started from the front page (./front.js), where the bar's list button goes back to
  try { localStorage.setItem(PREF + "qsrc", JSON.stringify(S.player.queueSrc)); } catch (err) { /* full or private: this launch only */ }
}
// the songs a source plays now, [[title, path]] in its order (hidden entries left out); null for a game, or a playlist that went
export function playerSrcSongs(src) {
  if (!src || (src.kind !== "fav" && src.kind !== "list")) return null;
  const paths = src.kind === "fav" ? listsFavPaths() : (listById(src.id) || {}).songs;
  return paths ? listsResolve(playerAllGames(), paths).map(x => [x.title, x.path]) : null;
}
export function playerSrcName(src) { // "Favorites", the playlist's name, or "" (a game: Up next names the game itself)
  if (!src) return "";
  if (src.kind === "fav") return "Favorites";
  const l = src.kind === "list" ? listById(src.id) : null;
  return l ? l.name : "";
}
export function playerSrcOf(id) { return id === "fav" ? {kind: "fav"} : {kind: "list", id}; } // a page's id ("fav" or a playlist's) → a queue source
// Play / Shuffle / a row on a playlist's page: that list, in its order, is Up next. shuffle: a random first song
export function playerPlayList(id, idx, shuffle) {
  const src = playerSrcOf(id), songs = playerSrcSongs(src);
  if (!songs || !songs.length) { setInfo(id === "fav" ? "No favorites to play" : "Nothing in this playlist to play"); return false; }
  if (shuffle) { playerSetShuffle(true); idx = Math.floor(Math.random() * songs.length); }
  playerQueueStart(songs, Math.max(0, Math.min(songs.length - 1, idx || 0)), src);
  return true;
}
// After an add, remove, reorder or delete while that list plays: the song playing plays on (even one just taken out),
// the rest of Up next becomes the list as it is now — in order, the playing song kept where it was if it left; shuffled,
// the run's order minus what left, newcomers at the end. A deleted list leaves the queue as it stands ("one").
export function listQueueResync() {
  const run = S.albumRun, src = S.player.queueSrc;
  if (!src || (src.kind !== "list" && src.kind !== "fav")) return;
  const songs = playerSrcSongs(src);
  if (!songs) { playerQueueSrcSet({kind: "one"}); playerBar(); return; }
  if (!run || run.album !== "queue") return;
  const was = run.list[run.idx], cur = was && was[1];
  const want = new Set(songs.map(([, p]) => p));
  let list;
  if (S.player.shuffle) { const have = new Set(run.list.map(([, p]) => p)); list = run.list.filter(([, p]) => want.has(p) || p === cur).concat(songs.filter(([, p]) => !have.has(p))); }
  else { list = songs.map(s => [s[0], s[1]]); if (cur && !want.has(cur)) list.splice(Math.min(run.idx, list.length), 0, [was[0], cur]); }
  S.player.queueOrig = songs.map(s => [s[0], s[1]]);
  if (!list.length) { albumClear(); return; }
  run.list = list; run.idx = Math.max(0, list.findIndex(([, p]) => p === cur));
  albumStrip();
}
// the 500 ms tick, a list's queue only: a song taken out of the list while it played leaves the run once it is no longer
// the one playing — else Repeat all played it again on the next lap (review 3)
export function listQueuePrune() {
  const run = S.albumRun, kind = (S.player.queueSrc || {}).kind;
  if (!run || run.album !== "queue" || !S.player.queueOrig || (kind !== "list" && kind !== "fav")) return false;
  const cur = run.list[run.idx] && run.list[run.idx][1], keep = new Set(S.player.queueOrig.map(([, p]) => p));
  const list = run.list.filter(([, p]) => keep.has(p) || p === cur);
  if (list.length === run.list.length) return false;
  run.list = list; run.idx = Math.max(0, list.findIndex(([, p]) => p === cur));
  albumStrip();
  return true;
}
// every change to a list goes through these: the store (./lists.js), then the queue when that list is playing
function playerListsChanged(id) { // id: "fav" or a playlist's id
  const src = S.player.queueSrc;
  if (src && ((id === "fav" && src.kind === "fav") || (src.kind === "list" && src.id === id))) listQueueResync();
  playerBar(); // the dock and the strip count from the live run ("1 of 3", "in <list>" only while the song is in it)
  playerListsRedraw(id);
}
// The open sheet shows what changed (the heart, Add to playlist and Ask all come through playerListsChanged): Up next,
// the Playlists tab, or that list's page, drawn again with the scroll kept. Rows also find their song by path when
// tapped, so a draw that lags never plays another song
function playerListsRedraw(id) {
  const sh = $("playersheet"), body = $("playerbody");
  if (!sh || !sh.classList.contains("on") || !body) return;
  const t = S.player.tab;
  const shows = t === "queue" || (t === "playlists" && (!S.player.plOpen || S.player.plOpen === id)) || (t === "library" && id === PLAYER_FAV && S.player.libGame === PLAYER_FAV);
  if (!shows) return;
  const top = body.scrollTop || 0;
  playerSheetRender();
  body.scrollTop = top;
}
export function playerFavSet(path, on) {
  listsFavSet(path, on);
  if (on && discoverTrack(path) && !discoverKept(path)) discoverKeep(path, true); // one meaning of saved: a Discover song with a heart is in the Library too
  playerListsChanged("fav");
  return !!on;
}
// the status line names the song and the list, in sentence case (UI review 1); quiet: Edit mode says it in its own line
function playerSongName(path) { const g = playerGameOf(path); return g ? playerSongTitle(g, path) : songTitleOf(path); }
export function playerListAdd(id, path) { // → "added" | "already" | null
  const r = listAdd(id, path), l = listById(id);
  if (r === "added") playerListsChanged(id);
  if (r && l) setInfo(r === "added" ? "Added " + playerSongName(path) + " to " + l.name : playerSongName(path) + " is already in " + l.name);
  return r;
}
export function playerListRemove(id, path, quiet) {
  const l = listById(id);
  if (!listRemove(id, path)) return false;
  playerListsChanged(id);
  if (!quiet) setInfo("Removed " + playerSongName(path) + " from " + l.name + ". It is still in your Library.");
  return true;
}
export function playerListReorder(id, from, to) { // places in the list's stored songs (playerListMove maps a visible row to them)
  if (!listReorder(id, from, to)) return false;
  playerListsChanged(id);
  return true;
}
export function playerListDelete(id) { // after the question (playerListDeleteAsk); never a song
  const l = listById(id);
  if (!l || !listDelete(id)) return false;
  playerListsChanged(id);
  if (S.player.plOpen === id) playerPlOpenSet(null);
  setInfo("Deleted " + l.name + ". Its songs stay in your Library.");
  return true;
}
export function playerPlOpenSet(id) { // the Playlists tab's open page, kept so it reopens after a relaunch
  S.player.plOpen = id || null; S.player.plEdit = false;
  try { if (id) localStorage.setItem(PREF + "plopen", id); else localStorage.removeItem(PREF + "plopen"); } catch (err) { /* full or private: this launch only */ }
}
// the car's list of lists (nowplaying.js nrCarPlayLists): Favorites first, then the playlists A–Z, visible songs only
export function playerCarPlayLists() {
  const out = [{id: "fav", title: "Favorites", songs: (playerSrcSongs({kind: "fav"}) || []).map(([t]) => t)}];
  for (const l of listsSorted()) out.push({id: "list:" + l.id, title: l.name, songs: (playerSrcSongs({kind: "list", id: l.id}) || []).map(([t]) => t)});
  return out;
}
export function playerCarPlayPlay(id, i) {
  if (id === "fav" || /^list:/.test(id)) {
    const src = id === "fav" ? {kind: "fav"} : {kind: "list", id: id.slice(5)}, songs = playerSrcSongs(src);
    if (!songs || !songs[i]) return false;
    playerQueueStart(songs, i, src);
    return true;
  }
  const g = playerGames().find(x => x.id === id);
  if (!g || !g.songs[i]) return false;
  playerQueueStart(g.songs, i);
  return true;
}
// Prev/Next with no run while the playlist it came from is not read yet (the lock screen's or the car's ⏭ right after
// a relaunch): wait for the store, then build the run from the playlist — built at once it was the song's game
// (retro-player#14 AC4). → true when it waits; go runs once, unless another song started meanwhile
function playerNoRunWait(go) {
  const kind = (S.player.queueSrc || {}).kind;
  if (S.albumRun || (kind !== "list" && kind !== "fav") || listsLoaded()) return false;
  const path = S.currentPath;
  kvOpen().then(() => {}, () => {}).then(() => { if (!S.albumRun && S.currentPath === path) go(); });
  return true;
}
export function playerNext() { if (S.blind.quiet) return; /* a headphone's or the lock screen's ⏭ does not skip a blind test's tune */ if (!playerNoRunWait(playerNextNow)) playerNextNow(); }
function playerNextNow() { if (!S.albumRun && playerQueueFromCurrent() === null) return; albumNext(); playerProgress(); playerBar(); }
// ⏮ (the button and the lock screen's previous-track): a music player's rule — past the first 3 s of the song it
// restarts the song (paused stays paused, at the start); inside them it goes to the previous song (Josh, 2026-11-29:
// it always went back a song)
export const PLAYER_PREV_RESTART_SEC = 3;
export function playerSongPos() { // seconds into this listen of the song (a loop's later passes count on)
  if (S.playing && S.audio) return Math.max(0, S.audio.currentTime - S.playT0) + S.playOffset;
  return play.waiting ? 0 : S.player.pausedAt || 0;
}
export function playerPrev() {
  if (S.blind.quiet) return;
  if (S.currentPath && S.song && playerSongPos() > PLAYER_PREV_RESTART_SEC) {
    if (S.playing) { stop(); play(0, {noCountIn: true}).catch(playerPlayFailed); }
    else { S.player.pausedAt = 0; S.playCursor = 0; draw(); }
    playerProgress(); playerBar();
    return;
  }
  if (!playerNoRunWait(playerPrevNow)) playerPrevNow();
}
function playerPrevNow() {
  if (!S.albumRun && playerQueueFromCurrent() === null) return;
  albumPrev(); playerProgress(); playerBar();
}
export function playerToggle() { // play/pause: inside a run that is pause/resume (the run stays); a paused song keeps its place
  if (!S.currentPath && S.song) return; // a song still loaded but nothing open: its album was removed, so ▶ has nothing to play
  if (play.waiting && !S.playing) { playCancel(); playerBar(); return; } // a play still waiting on the console's voice: this tap is the stop
  if (S.playing) { S.player.pausedAt = heardSec() || 0.001; S.player.posKey = S.currentPath; stop(); } // where the ear is, as ■ parks (#1921 follow-up); never 0, which means "not paused": a tap before the first sound is heard pauses too
  else if (impReadDue(S.currentPath)) playerReadPlay(S.currentPath); // the song a start opened, not read again yet
  else { const at = S.player.pausedAt || 0; S.player.pausedAt = 0; play(at, {noCountIn: true}).catch(playerPlayFailed); } // the player has no other ▶ to say why. (pausedAt was zeroed on the pause too, so a resume restarted the song.)
  playerBar();
}
async function playerReadPlay(path) {
  if (S.albumRun) { albumPlayIdx(S.albumRun.idx).catch(playerPlayFailed); return; }
  const go = await impReadFirst(path, () => S.currentPath !== path);
  if (S.currentPath !== path || (await loadSong(path)) === false || !go || S.currentPath !== path) return;
  if (S.song && S.song.notesReady) await S.song.notesReady;
  if (S.currentPath === path) play(0, {noCountIn: true}).catch(playerPlayFailed);
}
export function playerSetShuffle(on) {
  S.player.shuffle = !!on;
  const run = S.albumRun;
  if (run && S.player.queueOrig) {
    const was = run.list[run.idx], cur = was && was[1], at = run.idx;
    run.list = on ? shuffled(S.player.queueOrig, cur) : S.player.queueOrig.map(s => [s[0], s[1]]);
    // a playing song taken out of its playlist is in the run, not in the list: it stays the one playing (shuffled:
    // first; in order: where it was) — else the index fell to 0 and Up next named another song as playing (review 3)
    if (cur && !run.list.some(([, p]) => p === cur)) { if (on) run.list.unshift([was[0], cur]); else run.list.splice(Math.min(at, run.list.length), 0, [was[0], cur]); }
    run.idx = Math.max(0, run.list.findIndex(([, p]) => p === cur));
    albumStrip();
  }
  playerPrefsSave();
  playerBar();
  if (S.player.tab === "queue") playerSheetRender();
}
export function playerCycleRepeat() {
  S.player.repeat = REPEAT_MODES[(REPEAT_MODES.indexOf(S.player.repeat) + 1) % REPEAT_MODES.length];
  playerPrefsSave();
  playerBar();
  setInfo(S.player.repeat === "all" ? "repeat all: after the last song it starts over" : S.player.repeat === "one" ? "repeat: this song" : "repeat off: stops after the last song up next");
}
export function playerSetPasses(n) { // 1…9 or Infinity; a running queue takes it from its next song
  S.player.passes = n;
  if (S.albumRun) S.albumRun.passes = n;
  playerPrefsSave();
}
export function playerSetFade(sec) { S.player.fade = Math.max(0, Math.min(10, +sec || 0)); playerPrefsSave(); }
// ---- per-track mute / solo / volume: this session only
export function playerTrackMute(ti) { const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false}); st.muted = !st.muted; updateTrackGains(); draw(); }
export function playerTrackSolo(ti) { const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false}); st.solo = !st.solo; updateTrackGains(); draw(); }
export function playerTrackVol(ti, v) { const tr = S.song && S.song.tracks[ti]; if (!tr) return; tr.vol = +v === 1 ? undefined : Math.max(0, Math.min(1.5, +v)); updateTrackGains(); }

// ---- removing an imported game: the device's captures of it, nothing else (the user's own import; asked first —
// the "…" sheet's Remove opens an appConfirm, playerMenuRemove)
export function playerRemoveGame(game) {
  if (!game || !game.local) return;
  const keys = game.songs.concat(game.effects || []).map(([, k]) => k); // its sound effects go with it
  if (S.currentPath && keys.includes(S.currentPath)) { // the open song goes with its album: stop, drop the run, leave nothing open (never a jump to another album's song)
    stop(); albumClear(); playerQueueSrcSet({kind: "game"});
    S.currentPath = ""; S.player.pausedAt = 0; S.player.np = null;
  } else if (S.albumRun) { // another album: the open song plays on, its tracks leave Up next
    const run = S.albumRun, cur = run.list[run.idx] && run.list[run.idx][1];
    run.list = run.list.filter(([, p]) => !keys.includes(p));
    run.idx = Math.max(0, run.list.findIndex(([, p]) => p === cur));
    if (S.player.queueOrig) S.player.queueOrig = S.player.queueOrig.filter(([, p]) => !keys.includes(p));
    if (!run.list.length) albumClear(); else albumStrip();
  }
  for (const k of keys) {
    for (const pre of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-", "ff1roll-edits-"]) { try { songLS.removeItem(pre + k); } catch (err) { /* private mode */ } }
    idbDraftDelete(k);
  }
  cloudForget(game.folder); // Settings › iCloud: nothing of it starts going up now (what is already in iCloud stays)
  coverForget(game.id); // its picture and its object URL go with it
  findUnlink(game.id);
  listQueueResync(); // a playlist playing: its songs from this game are hidden now (they come back with the game)
  setInfo("Removed " + game.title + " from this device");
}

// ---- the bar under the transport and the sheet
const $ = id => document.getElementById(id);
export function playerSheetOpen(tab) {
  if (tab) S.player.tab = playerTabOf(tab);
  const body = $("playerbody"); if (body) body.scrollTop = 0; // every tab opens at its top; the Library then scrolls to its row (review S1)
  S.player.libAtFocus = true; // an opening list lands on its game row (once; a redraw while open does not scroll)
  if (S.player.tab === "help") S.player.help.stale = true;
  $("playersheet").classList.add("on");
  playerSheetSync(); // an iPad: page or column, before anything is measured
  playerSheetRender();
}
// a phone's line stands under the page, not over a row, and the page's end stays in sight when the line takes its room
function playerSheetSay(text) {
  const b = $("playerbody"), end = S.player.layout !== "tablet" && b.scrollTop > 0 && b.scrollTop + b.clientHeight >= b.scrollHeight - 1;
  $("playersheetstatus").textContent = text;
  if (end) b.scrollTop = b.scrollHeight;
}
export function playerSheetClose() { playerMenuClose(); const el = $("playersheet"); if (el) el.classList.remove("on"); playerSheetSync(); } // the "…" list is inside the sheet: it never outlives it
// ---- the sheet on an iPad (retro-player#33 AC2, AC3): Discover, Library, Playlists, Settings and Help are a page that
// fills the screen; Up next and Tracks are a column beside the notes while the song goes on. #playersheet[data-side] is the
// column ("beside" | "below" | "over"), and css/app.css does the rest. A page over an open column gives it back when it
// closes; ✕, Escape and the bar's own button put the column away. A phone has neither: its sheet is the screen.
export function playerSidePlace(w, h) { return w >= 740 ? "beside" : h >= 560 ? "below" : "over"; } // the notes' box: wide enough for both, tall enough for both, or neither
export function playerSideSize(place, w, h, big) { // the column's width, or its height under the notes
  return place === "beside" ? Math.round(Math.max(big ? 420 : 320, Math.min(big ? 520 : 400, w * 0.3))) : place === "below" ? Math.round(h * 0.52) : 0;
}
function playerSideSet(tab) { if (S.player.side === tab) return; S.player.side = tab; try { if (tab) localStorage.setItem(PREF + "side", tab); else localStorage.removeItem(PREF + "side"); } catch (err) { /* private mode */ } }
export function playerSideToggle(tab) { // the bar's Up next, Tracks and title
  if (S.player.sheetMode === "side" && S.player.tab === tab) { playerSheetClose(); return; }
  playerSheetOpen(tab);
}
export function playerSheetSync() { // safe to call at any time; an observer calls it too: wm.js's Escape closes the sheet by its class alone
  const sh = $("playersheet"), box = $("songcenter"); if (!sh || !sh.dataset || !box || !box.dataset) return;
  const was = S.player.sheetMode, on = sh.classList.contains("on"), tablet = S.player.layout === "tablet";
  const mode = !on || !tablet ? "" : PLAYER_SIDE_TABS.includes(S.player.tab) ? "side" : "page";
  S.player.sheetMode = mode;
  if (S.player.started && mode !== "side") frontLeave(on ? S.player.tab : ""); // the next start comes back to the Library when he left it open
  sh.dataset.tab = S.player.tab;
  if (tablet && mode === "side") playerSideSet(S.player.tab);
  else if (tablet && !on && was === "side") playerSideSet(null); // put away by hand
  if (mode === "side") playerSideMeasure();
  else { delete sh.dataset.side; delete box.dataset.side; if (tablet) playerRollFit(); }
  if (on && was !== mode) sh.setAttribute("aria-modal", mode === "side" ? "false" : "true"); // a column leaves the player in reach
  for (const [id, tab] of [["playerqueue", "queue"], ["playertracks", "tracks"]]) {
    const b = $(id), lit = mode === "side" && (S.player.tab === tab || tab === "queue" && $("playertracks").offsetWidth === 0); if (!b) continue; // a bar too narrow for Tracks: Up next is the way to both
    b.classList.toggle("on", lit);
    if (tablet) b.setAttribute("aria-expanded", String(lit)); else b.removeAttribute("aria-expanded");
  }
  if (tablet && !on && was === "page" && S.player.side) playerSheetOpen(S.player.side); // the page goes, the column under it is back
}
function playerSideMeasure() { // where the column goes: the end of the notes' box, which makes room for it by its padding
  const sh = $("playersheet"), box = $("songcenter"), r = box.getBoundingClientRect();
  if (!r.width) return;
  const place = playerSidePlace(r.width, r.height), n = playerSideSize(place, r.width, r.height, !!(document.body && document.body.classList && document.body.classList.contains("psbigtext")));
  const at = place === "beside" ? [r.right - n, r.top, n, r.height] : place === "below" ? [r.left, r.bottom - n, r.width, n] : [r.left, r.top, r.width, r.height];
  ["--psx", "--psy", "--psw", "--psh"].forEach((v, i) => sh.style.setProperty(v, at[i] + "px"));
  box.style.setProperty("--pside", n + "px");
  $("playerbar").style.setProperty("--pside", (place === "beside" ? n : 0) + "px"); // its line of news stays over the notes
  sh.dataset.side = place; box.dataset.side = place;
  playerRollFit();
}
// The notes box changes size: the device is turned, or a column opens under the notes. A song's roll that showed every voice
// goes on showing every voice, and one that showed the whole song across goes on showing it (one he zoomed or scrolled into
// is left alone when turned). The view from before a column
// under the notes comes back when it goes. A Discover song's voices and Scopes fit themselves.
export function playerRollAll(v, h, ruler, hiRow, loRow) { return hiRow * v.rowH - v.y >= -1 && (loRow + 1) * v.rowH - v.y <= h - ruler + 1; } // the rows of the highest and lowest note, both in sight
function playerRollFit() {
  const wrap = $("rollwrap"), h = (wrap && wrap.clientHeight) || 0, w = (wrap && wrap.clientWidth) || 0, was = S.player.rollFit, seen = S.player.rollSeen;
  if (S.viewMode !== "roll" || !S.song || !h || !w) { S.player.rollFit = S.player.rollSeen = null; return; }
  const top = topRow(), {lo, hi} = dispPitchExtent(), key = S.songKey, mine = !!was && was.key === key;
  const all = () => playerRollAll(S.view, h, S.RULER_H, top - hi, top - lo);
  const across = !!seen && seen.key === key && seen.w !== w && seen.wide;
  if (across) { S.view.pxq = pxqFloor(); S.view.x = 0; }
  const note = () => { S.player.rollSeen = {key, h, w, ruler: S.RULER_H, all: all(), wide: S.view.pxq <= pxqFloor() * 1.02}; };
  const fit = max => { S.view.rowH = Math.max(rowHFloor(), Math.min(max, songFitRowH())); S.view.y = (top - hi - ROLL_AIR) * S.view.rowH; };
  const below = S.player.sheetMode === "side" && $("songcenter").dataset.side === "below", turned = !!seen && seen.key === key && (seen.h !== h || seen.ruler !== S.RULER_H); // the ruler's rows are counted after a song's first fit
  if (below) {
    if (mine && was.h === h && !(turned && seen.all)) { if (across) { clampView(); draw(); note(); } return; }
    const from = mine ? was : {rowH: S.view.rowH, y: S.view.y, full: turned ? seen.h : h, all: turned ? seen.all : all()};
    S.player.rollFit = {...from, key, h};
    fit(from.rowH);
  } else if (mine) {
    S.player.rollFit = null;
    if (was.full === h || !was.all) { S.view.rowH = was.rowH; S.view.y = was.y; } else fit(Infinity);
  } else if (turned && seen.all) fit(Infinity);
  else { S.player.rollFit = null; if (across) { clampView(); draw(); } note(); return; }
  clampView(); draw();
  note();
}
// what the column shows, but for a volume being dragged: drawn again when a tap somewhere else changed it (shuffle, a voice
// muted in Scopes, the song itself)
function playerSideKey() {
  const run = S.albumRun, q = S.player.tab === "queue";
  return S.player.tab + "|" + S.currentPath + "|" + (q ? S.player.repeat + S.player.shuffle + (run ? run.idx + ":" + run.list.map(x => x[1]).join() : "")
    : S.song ? S.songKey + S.song.tracks.map((t, i) => { const st = S.trackState[i] || {}; return (t.name || "") + (st.muted ? "m" : "") + (st.solo ? "s" : ""); }).join() : "");
}
function playerSideRefresh() {
  playerRollFit(); // another song, or a window that turned
  if (S.player.sheetMode !== "side" || S.player.menuFrom || S.player.sideKey === playerSideKey()) return;
  const body = $("playerbody"), top = body.scrollTop, had = body.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
  playerSheetRender();
  body.scrollTop = top;
  if (had) { const b = [...body.querySelectorAll("button")].find(x => x.getAttribute("aria-label") === had); if (b) b.focus({preventScroll: true}); }
}
export function playerBar() {
  const run = S.albumRun;
  const now = $("playernow"); if (!now) return;
  const secret = S.blind.secret, game = S.currentPath && !secret ? playerGameOf(S.currentPath) : null; // a blind test's question: no title, game, maker or cover, here or on the lock screen
  now.textContent = secret ? "Blind test" : S.currentPath ? songTitleOf(S.currentPath) : "Night Roll Retro Player";
  $("playergame").textContent = game ? game.title : "";
  $("playermaker").textContent = game ? (S.currentPath && discoverTrack(S.currentPath) ? discoverMaker(discoverTrack(S.currentPath)) : playerNowArtist(game, S.currentPath)) : ""; // an iPad's bar: game · maker
  coverOnce($("playernowcover"), game);
  $("playerpos").textContent = run ? (run.idx + 1) + " of " + run.list.length : ""; // never shrinks (UI review 2)
  const inName = run ? playerPosLine(run).slice(String($("playerpos").textContent).length) : "";
  $("playerposlist").textContent = inName.trim(); // "in Road trip": shrinks with the game name
  $("playerdockpos").textContent = run ? playerPosLine(run) : ""; // an iPad says it beside the transport
  const pct = playerSpeed();
  $("playerspeedlbl").textContent = pct + "%";
  $("playerspeed").classList.toggle("on", pct !== 100);
  setControl("playerspeed", {aria: "Speed: " + pct + " percent"});
  const fav = $("playerfav");
  if (fav) { // the playing song's heart; no song open: shown, disabled
    const on = !!S.currentPath && !secret && listIsFav(S.currentPath), t = S.currentPath && !secret ? songTitleOf(S.currentPath) : "";
    fav.disabled = !S.currentPath || secret;
    fav.setAttribute("aria-pressed", String(on));
    setControl("playerfav", {aria: !S.currentPath || secret ? "Favorite: no song is open" : on ? "Remove " + t + " from favorites" : "Add " + t + " to favorites"});
  }
  $("playershuffle").classList.toggle("on", S.player.shuffle);
  $("playershuffle").setAttribute("aria-pressed", String(S.player.shuffle));
  const rep = $("playerrepeat");
  rep.classList.toggle("on", S.player.repeat !== "off");
  rep.classList.toggle("one", S.player.repeat === "one");
  $("playerrepeatlbl").textContent = "Repeat " + (S.player.repeat === "all" ? "all" : S.player.repeat === "one" ? "one" : "off"); // a phone's dock names its buttons
  $("playershufflelbl").textContent = "Shuffle " + (S.player.shuffle ? "on" : "off");
  setControl("playerrepeat", {aria: "Repeat: " + (S.player.repeat === "all" ? "all" : S.player.repeat === "one" ? "this song" : "off")});
  const pb = $("playerplay");
  const waiting = !S.playing && !!play.waiting; // tapped, still loading the console's voice: shows as started at once (the tap took), and a tap now cancels
  pb.classList.toggle("on", !!S.playing || waiting);
  pb.classList.toggle("loading", waiting);
  setControl("playerplay", {aria: S.playing ? "Pause" : waiting ? "Loading — tap to cancel" : "Play"});
  $("playerplayglyph").setAttribute("d", S.playing || waiting ? PAUSE_D : PLAY_D);
  playerStrip(game, waiting);
  playerMarksSync();
  playerSideRefresh();
  if (secret) { S.player.np = null; nowPlayingUpdate({...S.blind.np, playing: !!S.playing}); return; } // its length would be a hint nobody paid for
  const times = playerNowTimes();
  S.player.np = {key: S.currentPath, playing: !!S.playing, duration: times ? times.duration : 0, position: times ? times.position : 0, at: Date.now()};
  const art = game ? coverArtData(game.id, playerBar) : null; // the game's cover on the lock screen, the app's icon until it is ready
  nowPlayingUpdate({title: S.currentPath ? songTitleOf(S.currentPath) : "", artist: playerNowArtist(game, S.currentPath), album: game ? game.title : "Night Roll Retro Player", playing: !!S.playing, ...(art ? {art} : {}), ...(times || {})});
}
// "3 of 8", and the playlist it plays from: "3 of 8 in Favorites"
export function playerPosLine(run) {
  const name = playerSrcHolds(S.player.queueSrc, run.list[run.idx] && run.list[run.idx][1]) ? playerSrcName(S.player.queueSrc) : "";
  return (run.idx + 1) + " of " + run.list.length + (name ? " in " + name : "");
}
// the list the queue plays from still holds this song (it was not taken out, un-hearted, or the list deleted)
export function playerSrcHolds(src, path) {
  if (!src || !path) return false;
  if (src.kind === "fav") return listIsFav(path);
  return src.kind === "list" && listHas(src.id, path);
}
// a cover that stays on screen (the strip's, an iPad's bar): drawn again only when the game or its picture changes
function coverOnce(cov, game) {
  const key = game ? game.id + "|" + game.title + "|" + game.system + "|" + (game.art || "") : "";
  if (cov && cov.dataset && cov.dataset.game !== key) { cov.dataset.game = key; coverFill(cov, game); }
}
// the Library's now-playing strip (plan §3.1, step 6): small cover, song, game, play/pause — the sheet covers the
// whole phone, bar and all, so this is the only pause in reach while he browses. Hidden when no song is open. The
// cover is redrawn only when the game or its picture changes (playerBar runs on every state change); a picture that
// lands while it shows is swapped in place (covers.js coverSwap, by data-cover).
export function playerStrip(game, waiting) {
  const strip = $("playerstrip"); if (!strip) return;
  if (S.playing || waiting || S.albumRun) S.discover.fresh = false;
  if (!S.currentPath || S.blind.secret) { strip.hidden = true; return; }
  strip.hidden = S.discover.fresh; // fresh: a first launch, nothing played yet — the song behind the sheet is not one he chose
  const song = songTitleOf(S.currentPath), run = S.albumRun;
  $("playerstripsong").textContent = song;
  $("playerstripgame").textContent = [game ? game.title : "", run ? playerPosLine(run) : ""].filter(Boolean).join(" · ");
  coverOnce($("playerstripcover"), game);
  const on = !!S.playing || !!waiting;
  $("playerstripglyph").setAttribute("d", on ? PAUSE_D : PLAY_D);
  setControl("playerstripplay", {aria: S.playing ? "Pause" : waiting ? "Loading — tap to cancel" : "Play"});
  setControl("playerstripmain", {aria: "Now playing: " + song + (game ? ", " + game.title : "") + " — back to the music"});
}
// The lock screen's progress bar and length (Josh #1233: "no progress bar or song length"). Seconds, at the speed in
// force (a speed change rescales the song's own clock, so the rate the system counts at stays 1).
//   in a run with a loop count: the whole listen — every pass, to where the next song starts (S.albumEndAbs)
//   otherwise (one song, or ∞ loops): the song to its loop end; the position wraps with the loop
//   paused: where ▶ resumes (S.player.pausedAt), on the length last shown for this song
// null = no song, or no length known: the lock screen then shows the title alone.
export function playerNowTimes() {
  if (!S.song || !S.currentPath) return null;
  const whole = S.songEndTick > 0 ? tickToSec(S.song, S.songEndTick) : 0;
  const fit = (duration, position) => Number.isFinite(duration) && duration > 0 ? {duration, position: Math.max(0, Math.min(duration, position || 0))} : null;
  if (!S.playing) { const np = S.player.np; return fit(np && np.key === S.currentPath && np.duration > 0 ? np.duration : whole, S.player.pausedAt); }
  if (S.albumRun && S.albumEndAbs !== null) return fit(S.albumEndAbs + S.playOffset, Math.max(0, S.audio.currentTime - outputLatencySec() - S.playT0) + S.playOffset);
  const seg = S.loopSeg;
  return fit(seg && !seg.spans && seg.end > seg.start ? seg.end : whole, heardSec());
}
// the system counts the position forward by itself from the last report; a loop wrap, a seek or a length that
// arrived late (the run's end is set when play really starts) puts it wrong, and only then is it told again
export function playerNowDrifted() {
  if (S.blind.secret) return false;
  const np = S.player.np, t = playerNowTimes();
  if (!np || !t) return !!t !== !!(np && np.duration);
  const expected = np.position + (np.playing ? (Date.now() - np.at) / 1000 : 0);
  return Math.abs(t.duration - np.duration) > 0.5 || Math.abs(t.position - Math.min(expected, np.duration)) > 1.5;
}
const PLAY_D = "M7 4.5v15L20 12z", PAUSE_D = "M6 4.5h4v15H6zM14 4.5h4v15h-4z";
export function fmtClock(sec) { sec = Math.max(0, Math.floor(sec || 0)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); }
// the scrubber and "0:41 / 2:10": the song's own length, whatever the roll's zoom (a looping song's later passes wrap
// the bar); while a finger holds the thumb, the finger's spot
export const PLAYER_BAR_SLIDE_SEC = 2.5; // more than one poll's step at the fastest speed: past it the bar snaps
// no transition for this change: the class holds through the next style pass (two frames), then the slide is back
export function playerBarSnap(bar) {
  bar.classList.add("snap");
  const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : f => setTimeout(f, 16);
  raf(() => raf(() => bar.classList.remove("snap")));
}
export function playerSongLen() { return S.song && S.songEndTick > 0 ? tickToSec(S.song, S.songEndTick) : 0; }
export function playerProgress() {
  const el = $("playertime"); if (!el) return;
  const dur = playerSongLen();
  const scrub = S.player.scrub;
  const pos = !S.song ? 0 : scrub ? scrub.sec : S.playing ? heardSec() : (S.player.pausedAt || 0);
  const at = dur ? Math.max(0, Math.min(pos, dur)) : 0;
  // only what changed is written: this runs twice a second also while nothing plays, and writing the same words again made
  // the page lay itself out and paint each time, behind the Library too (to-do #3977)
  sayOnce(el, dur ? fmtClock(at) + " / " + fmtClock(dur) : "");
  const f = dur ? at / dur : 0;
  const bar = $("playerprog"), lp = $("pscrubpos"), lr = $("pscrubrem");
  // the bar slides (.5 s, css) only for the step a playing song makes between polls; a new song, a loop wrap or a seek
  // snaps there — sliding back to the top while the next song already played read as a jump (Josh, 2026-12-03). A song
  // tap, ⏭ and ⏮ draw here at once too: left to the 500 ms poll, the last song's half-second slide ran on after the
  // tap (15 px measured in Brave) before the snap home — "only moves by a tiny bit now at the beginning" (2026-12-03)
  const was = S.player.shown, key = S.currentPath || "";
  if (bar && was && (was.key !== key || at < was.sec - 0.05 || at > was.sec + PLAYER_BAR_SLIDE_SEC)) playerBarSnap(bar);
  S.player.shown = {key, sec: at};
  const st = document.body && document.body.style, frac = f.toFixed(4);
  if (st && !(st.getPropertyValue && st.getPropertyValue("--pprog") === frac)) st.setProperty("--pprog", frac);
  if (lp) sayOnce(lp, fmtClock(at));
  if (lr) sayOnce(lr, dur ? "−" + fmtClock(dur - Math.floor(at)) : "");
  if (bar) {
    attrOnce(bar, "aria-valuemax", String(Math.floor(dur)));
    attrOnce(bar, "aria-valuenow", String(Math.floor(at)));
    attrOnce(bar, "aria-valuetext", dur ? fmtClock(at) + " of " + fmtClock(dur) : "no song");
  }
}
function sayOnce(el, text) { if (el.textContent !== text) el.textContent = text; }
function attrOnce(el, name, v) { if (el.getAttribute(name) !== v) el.setAttribute(name, v); }
// ---- the scrubber (Josh, iPhone, 2026-11-29: "a circle on the head that I could grab and drag forward or
// backwards"): the dock's bar is a slider over the whole song. Drag the thumb or tap anywhere on the bar; the song
// seeks once, where the finger lifts — a seek per move would restart the console's render on every pixel. While the
// finger is down only the bar, its times and the roll's view follow it. A seek past what a fill session has rendered
// holds in play() (chip-stream.js chipFillWait), never synth.
export const SCRUB_KEY_SEC = 5;
export function scrubFrac(clientX, rect) { return rect && rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0; }
export function playerSeek(sec) {
  if (!S.song) return false;
  const dur = playerSongLen();
  sec = Math.max(0, Math.min(dur > 0 ? dur - 0.25 : Infinity, +sec || 0)); // the very end would end the song: the album would move on
  countUsage("player.seek");
  S.player.pausedAt = sec; // where ▶ resumes, and what the bar shows while a held play waits
  const rolling = S.playing || !!play.waiting;
  if (S.playing) stop(); else if (play.waiting) playCancel(); // a play still waiting on the console's voice restarts at the new spot
  if (rolling) play(sec, {fromHere: true, noCountIn: true}).catch(playerPlayFailed);
  else { S.playCursor = secToTick(S.song, sec); draw(); }
  scrubView(sec);
  playerProgress();
  playerBar();
  return true;
}
function scrubView(sec) { // bring the spot into the roll's view a third of the way in (the transport's follow rule); a scroll and a draw
  if (!S.song || !S.view) return;
  const x = secToTick(S.song, sec) * pxPerTick(), W = ((canvas && canvas.clientWidth) || 800) - S.RULER_W;
  if (x < S.view.x || x > S.view.x + W) { S.view.x = Math.max(0, x - W * 0.3); S.followFree = !!S.playing; clampView(); draw(); }
}
function scrubMove(sec) {
  const sc = S.player.scrub; if (!sc) return;
  sc.sec = sec;
  if (!S.playing) { S.playCursor = secToTick(S.song, sec); }
  scrubView(sec);
  if (!S.playing) draw();
  playerProgress();
}
export function initPlayerScrub() {
  const bar = $("playerprog"), track = $("pscrubtrack");
  if (!bar || !track) return;
  const secAt = e => scrubFrac(e.clientX, track.getBoundingClientRect()) * playerSongLen();
  const end = (e, commit) => {
    const sc = S.player.scrub;
    if (!sc || sc.id !== e.pointerId) return;
    S.player.scrub = null;
    bar.classList.remove("scrubbing");
    if (commit) playerSeek(sc.sec);
    else { if (!S.playing) { S.playCursor = sc.cursor; draw(); } playerProgress(); } // a cancelled touch (a system gesture) leaves the song where it was
  };
  bar.addEventListener("pointerdown", e => {
    if (!S.song || !(playerSongLen() > 0) || S.player.scrub) return;
    e.preventDefault();
    try { bar.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    S.player.scrub = {id: e.pointerId, sec: 0, cursor: S.playCursor};
    bar.classList.add("scrubbing");
    scrubMove(secAt(e));
  });
  bar.addEventListener("pointermove", e => { const sc = S.player.scrub; if (sc && sc.id === e.pointerId) scrubMove(secAt(e)); });
  bar.addEventListener("pointerup", e => end(e, true));
  bar.addEventListener("pointercancel", e => end(e, false));
  bar.addEventListener("keydown", e => { // an iPad keyboard: ←/→ five seconds, Home the start
    const step = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -SCRUB_KEY_SEC : e.key === "ArrowRight" || e.key === "ArrowUp" ? SCRUB_KEY_SEC : 0;
    if (!step && e.key !== "Home") return;
    e.preventDefault(); e.stopPropagation(); // the DAW's arrows move the cursor by bars
    if (!S.song) return;
    const now = S.playing ? heardSec() : (S.player.pausedAt || 0);
    playerSeek(e.key === "Home" ? 0 : Math.min(now, playerSongLen()) + step);
  });
}
// the transport is at the bottom like a music app's, near the thumb; only a landscape phone keeps it in the one bar
// (decided from the window's size against fixed limits — moving it never changes that size, so no loop). Until
// retro-player#33 an iPad played from Night Roll's own transport row (Stop, bar, beat, tempo), an editor's controls over
// a player: that row is gone from the player at every size, and an iPad has its own bar and dock (css/app.css, the same
// query). A window of an iPad narrower than that is a phone's portrait layout.
export const PLAYER_PORTRAIT_PHONE = "(max-width: 480px) and (min-height: 501px)";
export const PLAYER_TABLET = "(min-width: 481px) and (min-height: 501px)";
// the bar's children in the order they are read and tabbed through, per layout
export const PLAYER_BAR_ORDER = {
  tablet: ["playernowbtn", "playercredit", "playerfav", "playertracks", "playerqueue", "playerlib", "playersettings", "playerstatus"],
  phone: ["playerlib", "playernowbtn", "playerfav", "playertracks", "playerqueue", "playersettings", "playerstatus"],
  strip: ["playerlib", "playernowbtn", "playerfav", "playertrans", "playertracks", "playerqueue", "playersettings", "playerstatus"],
};
export function playerLayout() {
  const trans = $("playertrans"), dock = $("playerdock"), bar = $("playerbar");
  if (!trans || !dock || !bar || typeof window === "undefined" || !window.matchMedia) return;
  const layout = window.matchMedia(PLAYER_TABLET).matches ? "tablet" : window.matchMedia(PLAYER_PORTRAIT_PHONE).matches ? "phone" : "strip";
  // big text (the root size from Settings → Text size, or the system's 150%+ font scale): the floating Library sheet may
  // grow to the window (css/app.css body.psbigtext); at 82% of it the header and tabs left the list a sliver at 200%
  // from a step above the usual size a phone's bar gives the song's name a line of its own (body.pslargetext)
  if (document.body && document.documentElement && window.getComputedStyle) {
    const px = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
    document.body.classList.toggle("psbigtext", px >= 22); document.body.classList.toggle("pslargetext", px >= 18);
  }
  if (S.player.layout === layout) { if (S.player.sheetMode === "side") playerSideMeasure(); return; }
  const from = S.player.layout, sheet = $("playersheet"), up = !!sheet && sheet.classList.contains("on");
  S.player.layout = layout;
  playerSpeedClose();
  const had = document.activeElement, credit = $("playercredit");
  if (layout !== "strip") dock.insertBefore(trans, $("playerspeed"));
  if (credit && layout !== "tablet") bar.parentNode.insertBefore(credit, bar.nextSibling);
  for (const id of PLAYER_BAR_ORDER[layout]) { const e = $(id); if (e) bar.appendChild(e); }
  setControl("playerclose", {aria: layout === "tablet" ? "Close" : "Back to the player"}); // a phone's says where it leads: "Close" did not say what it closed
  const page = $("playerpage"), tabs = $("playertabs"), close = $("playerclose"), title = $("playerhead");
  if (page && tabs && close && title && page.insertBefore) { // an iPad's page reads tabs, search, Import, Close; a phone's Close, title, tabs
    if (layout === "tablet") { page.insertBefore(tabs, title); page.insertBefore(close, title.nextSibling); }
    else if (from === "tablet") { page.insertBefore(close, page.firstChild); page.insertBefore(title, close.nextSibling); page.insertBefore(tabs, title.nextSibling); }
  }
  if (had && had !== document.activeElement && had.focus) had.focus({preventScroll: true}); // a moved element loses focus
  if (!from || layout !== "tablet" && from !== "tablet") return;
  // the window crossed between a phone's shape and an iPad's: a column does not turn into a phone's full screen, and comes back
  if (from === "tablet" && S.player.sheetMode === "side") { S.player.sheetMode = ""; sheet.classList.remove("on"); playerMenuClose(); }
  playerSheetSync();
  if (up && sheet.classList.contains("on")) playerSheetRender(); else if (layout === "tablet" && S.player.side) playerSheetOpen(S.player.side);
}
// ---- the iPad's speed button (the dock's right end): steps that play at once; Settings has the whole range. Both turn
// the same hidden slider, #speedsl
export const PLAYER_SPEEDS = [50, 75, 100, 125, 150];
export function playerSpeed() { const s = $("speedsl"); return (s && Math.round(+s.value)) || 100; }
export function playerSpeedSet(pct) {
  const s = $("speedsl"); if (!s) return;
  const rest = S.song && !S.playing && S.player.pausedAt ? secToTick(S.song, S.player.pausedAt) : null; // a speed rescales the song's seconds: a paused song keeps its place in the music
  s.value = String(pct); s.dispatchEvent(new Event("change"));
  if (rest !== null) S.player.pausedAt = tickToSec(S.song, rest);
  playerProgress();
  playerBar();
}
export function playerSpeedClose() {
  const pop = $("playerspeedpop"); if (!pop || pop.hidden) return;
  pop.hidden = true; $("playerspeed").setAttribute("aria-expanded", "false");
}
function playerSpeedOpen() {
  const pop = $("playerspeedpop");
  pop.innerHTML = "";
  for (const v of PLAYER_SPEEDS) {
    const b = document.createElement("button"), on = v === playerSpeed();
    b.type = "button"; b.textContent = v + "%"; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", v === 100 ? "100 percent, the song's own speed" : v + " percent");
    b.addEventListener("click", () => { playerSpeedSet(v); playerSpeedClose(); $("playerspeed").focus({preventScroll: true}); });
    pop.appendChild(b);
  }
  pop.hidden = false; $("playerspeed").setAttribute("aria-expanded", "true");
}
// ---- a keyboard: Space plays or pauses, ← and → are the bar's own previous and next. It runs before the editor's keys
// (chrome.js), whose Space stops without keeping the place, and whose Return, K, X, Q, R and C have no meaning here.
// What the key does: "play" | "prev" | "next" | "eat" (an editor's key: nothing) | "" (not ours, leave it alone).
// Space on a button the keyboard reached presses that button; on one a finger or pointer last touched it plays. Under an
// open sheet the arrows belong to the sheet; over a list or a question on top of it, every key does.
export function playerKeyFor(e, {tag = "", role = "", sheet = false, modal = false, tabbed = false} = {}) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return "";
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || tag === "EDIT") return "";
  const button = tag === "BUTTON" || tag === "A" || role === "button";
  if (e.key === " " || e.code === "Space") return modal || button && tabbed ? "" : e.repeat ? "eat" : "play";
  if (/^[a-z]$/i.test(e.key || "")) return modal ? "" : "eat"; // no letter means anything in the player: an editor's would close the page or open a window
  if (sheet || role === "slider") return "";
  if (e.key === "ArrowLeft") return e.repeat ? "eat" : "prev";
  if (e.key === "ArrowRight") return e.repeat ? "eat" : "next";
  return e.key === "Enter" && !button ? "eat" : "";
}
// Escape on an iPad's page goes one step back: the search is emptied, then a game's page goes back to its list; from there
// it closes the page (wm.js). False: nothing to step back from.
function playerPageBack() {
  if (S.player.sheetMode !== "page" || S.player.plDrag || document.querySelector(".overlay.on:not(#playersheet)")) return false; // plDrag: Escape puts the held row back (playerListDrag), the page stays
  const q = document.querySelector("#playerbody input[type=search]"), back = $("playerback");
  if (q && q.value) { q.value = ""; q.dispatchEvent(new Event("input", {bubbles: true})); return true; }
  if (!back) return false;
  back.click(); return true;
}
export function initPlayerKeys() {
  let tabbed = false, eatClick = false;
  document.addEventListener("pointerdown", e => {
    tabbed = false; eatClick = false;
    const on = s => !!(e.target.closest && e.target.closest(s));
    if ($("playerspeedpop").hidden || on("#playerspeedpop, #playerspeed")) return;
    playerSpeedClose();
    if (on("#rollwrap")) { eatClick = true; e.preventDefault(); e.stopImmediatePropagation(); } // a tap on the notes only closes the list: it does not also solo the voice under it
  }, true);
  document.addEventListener("click", e => { if (!eatClick) return; eatClick = false; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Tab") tabbed = true;
    if (e.key === "Escape" && !$("playerspeedpop").hidden) { playerSpeedClose(); $("playerspeed").focus({preventScroll: true}); e.stopImmediatePropagation(); return; }
    if (e.key === "Escape" && playerPageBack()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const t = e.target, el = t && t.tagName ? t : null;
    const does = playerKeyFor(e, {tag: el ? (el.isContentEditable ? "EDIT" : el.tagName) : "", role: el && el.getAttribute ? el.getAttribute("role") || "" : "", sheet: !!document.querySelector(".overlay.on:not([data-side])") || !$("playerspeedpop").hidden, modal: !!document.querySelector(".overlay.on:not(#playersheet)"), tabbed});
    if (!does) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (does === "play") playerToggle(); else if (does === "prev") playerPrev(); else if (does === "next") playerNext();
  }, true);
}
function item(label, onTap, cls) {
  const b = document.createElement("button");
  b.className = "fitem" + (cls ? " " + cls : "");
  b.textContent = label;
  if (onTap) b.addEventListener("click", onTap);
  return b;
}
export function playerSheetRender() {
  const body = $("playerbody"); if (!body) return;
  if (S.blind.on) return; // under the blind test: a list's Playing mark would name the tune. Drawn again when it closes
  S.player.tab = playerTabOf(S.player.tab);
  for (const t of PLAYER_TABS) { const b = $("ptab-" + t); if (b) { b.classList.toggle("on", S.player.tab === t); b.setAttribute("aria-selected", String(S.player.tab === t)); } }
  playerTabsInView();
  const title = $("playertitle"); if (title) title.textContent = PLAYER_TAB_NAMES[S.player.tab];
  playerSheetSync();
  S.player.marks = []; S.player.now = null; // each row and card on the page signs up again (playerMark)
  body.innerHTML = ""; S.player.jumpSync = null; S.player.cloudBox = null; // the Library's list sets them again
  S.player.sideKey = playerSideKey();
  S.player.hearts = new Map(); // the page's hearts register again as they are made (psHeart)
  const tab = S.player.tab;
  if (tab === "discover") renderFind(body);
  else if (tab === "settings" && S.discover.page) renderCredits(body);
  else if (tab === "library" && !songLS.ready()) body.appendChild(head("Loading your library…")); // drawn again once the song store answers (initPlayer1)
  else if (tab === "library") renderLibrary(body);
  else if (tab === "playlists") renderPlaylists(body);
  else if (tab === "queue") renderQueue(body);
  else if (tab === "tracks") renderTracks(body);
  else if (tab === "settings") renderSettings(body);
  else renderHelp(body);
  playerPlainHeads(body);
}
// Settings, Help, Up next and Tracks say their headings in plain words, on an iPad (retro-player#33 AC3) and on a phone
// (to-do #2969): "LOOP COUNT · how many times…" is the title "Loop count" with its sentence under it.
export function playerPlainHead(text) { // → [title, the line under it or ""]
  const at = text.indexOf(" · "), a = at < 0 ? text : text.slice(0, at), b = at < 0 ? "" : text.slice(at + 3);
  if (a === "TRACKS") return [b, ""]; // the column's tab says Tracks already
  const plain = s => s !== s.toUpperCase() ? s[0].toUpperCase() + s.slice(1) : s === "ICLOUD" ? "iCloud" : s === "NIGHT ROLL RETRO PLAYER" ? "Night Roll Retro Player" : s[0] + s.slice(1).toLowerCase();
  return [plain(a), b && plain(b)];
}
function playerPlainHeads(body) {
  if (!["queue", "tracks", "settings", "help"].includes(S.player.tab) || !body.querySelectorAll) return;
  for (const h of body.querySelectorAll(".pshead:not(.psplain)")) {
    const [title, note] = playerPlainHead(h.textContent);
    h.classList.add("psplain"); h.setAttribute("role", "heading"); h.setAttribute("aria-level", "3"); h.textContent = title;
    if (note) { const n = document.createElement("span"); n.className = "psplainnote"; n.textContent = note; h.appendChild(n); }
  }
}
// The tabs are one line that scrolls sideways on a phone (Josh #2331: two rows of tabs ate the screen). The lit tab is
// kept in sight, and a fade on an edge says more tabs lie that way (#1135: a scroll row nobody could see scroll hid Help).
export function playerTabsFade() {
  const tabs = $("playertabs"); if (!tabs || !tabs.classList) return;
  const left = tabs.scrollLeft || 0, room = (tabs.scrollWidth || 0) - (tabs.clientWidth || 0);
  tabs.classList.toggle("psmoreleft", left > 1);
  tabs.classList.toggle("psmoreright", room - left > 1);
  const [from, to] = playerTabsSeen();
  for (const t of PLAYER_TABS) { const b = $("ptab-" + t); if (b) b.classList.toggle("pscut", room > 1 && (tabX(b) < from - 1 || tabX(b) + b.offsetWidth > to + 1)); }
}
// a phone's row of tabs never shows half a word (to-do #2969: "Setting" read as broken): a tab that is not whole in sight
// is not drawn (.pscut), and an arrow stands on the side that has more. → [from, to], the row's own x between the arrows
export const PLAYER_TAB_GO = 44;
function tabX(b) { return b.offsetLeft - $("playertabs").offsetLeft; }
function playerTabsSeen() {
  const tabs = $("playertabs"), left = tabs.scrollLeft || 0, w = tabs.clientWidth || 0, room = (tabs.scrollWidth || 0) - w, go = S.player.layout === "tablet" ? 0 : PLAYER_TAB_GO;
  return [left + (left > 1 ? go : 0), left + w - (room - left > 1 ? go : 0)];
}
export function playerTabsStep(way) { // the arrow: the first tab that is not whole on that side comes to the other edge
  const tabs = $("playertabs"), all = PLAYER_TABS.map(t => $("ptab-" + t)).filter(b => b && b.offsetWidth), [from, to] = playerTabsSeen();
  const b = way > 0 ? all.find(b => tabX(b) + b.offsetWidth > to + 1) : all.reverse().find(b => tabX(b) < from - 1);
  if (b) tabs.scrollLeft = Math.max(0, way > 0 ? tabX(b) - PLAYER_TAB_GO - 2 : tabX(b) + b.offsetWidth - tabs.clientWidth + PLAYER_TAB_GO + 2);
  playerTabsFade();
}
export function playerTabsInView() {
  const tabs = $("playertabs"), b = $("ptab-" + S.player.tab);
  if (tabs && b && tabs.clientWidth) { // never scrollIntoView: it moves the sheet. The row's own start, where that shows the tab
    const l = tabX(b), r = l + b.offsetWidth, [from, to] = playerTabsSeen(), more = S.player.layout === "tablet" ? 24 : PLAYER_TAB_GO + 2;
    if (l < from) tabs.scrollLeft = r <= tabs.clientWidth - more ? 0 : Math.max(0, l - more); else if (r > to) tabs.scrollLeft = r - tabs.clientWidth + more;
  }
  playerTabsFade();
}
// the header's magnifier: from any tab or page, the Library's list with its search field focused (it is pinned at the
// top of the list, so a long library never has to be scrolled back up or folded to reach it — Josh #2331)
export function playerSearchTap() {
  S.player.tab = "library"; S.player.libFrom = null; S.player.mark = null; S.covers.pick = null;
  if (S.player.libGame) { S.player.libGame = null; playerPrefsSave(); }
  playerSheetRender();
  const s = $("playersearch"); if (!s) return;
  try { s.focus({preventScroll: true}); if (s.value) s.select(); } catch (err) {}
}
// the bar's icon shapes (index.html), for buttons this module builds itself
export const PICO = {play: '<path class="pfill" d="M7 4.5v15L20 12z"/>', shuffle: '<path d="M2 18h1.4a4 4 0 0 0 3.3-1.7l6.1-8.6A4 4 0 0 1 16.1 6H22M18 2l4 4-4 4M2 6h1.9a4 4 0 0 1 3.6 2.2M22 18h-5.9a4 4 0 0 1-3.3-1.8l-.5-.8M18 14l4 4-4 4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>', up: '<path d="M12 20V5M6 11l6-6 6 6"/>', down: '<path d="M12 4v15M6 13l6 6 6-6"/>', mark: '<path d="M4 6h10M4 12h10M4 18h7M16 16l2 2 4-4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', file: '<path d="M14 3H6v18h12V7zM14 3v4h4"/>', folder: '<path d="M3 6h6l2 2h10v11H3z"/>', person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  test: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-7.5-10.4A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.4-7.5 10.4z"/>', pause: '<path class="pfill" d="M7 5h3v14H7zM14 5h3v14h-3z"/>', plus: '<path d="M12 5v14M5 12h14"/>', grip: '<path d="M5 8h14M5 12h14M5 16h14"/>', pencil: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>'};
export function pico(paths) { return '<svg class="pico" viewBox="0 0 24 24" aria-hidden="true">' + paths + "</svg>"; }
export function head(text) { const h = document.createElement("div"); h.className = "pshead"; h.textContent = text; return h; }
// ---- the Library (docs/plans/2026-12-03-retro-ui.md, Josh #1621: titles were cut by three buttons on every row, and
// opening a game did not help). A row is the whole title, wrapping, a grey "system · songs" line and one "…"; a tap
// opens the game's own page (Play and Shuffle in words, one tap per song); "…" and a long press open the same list.
export const PLAYER_TAB_NAMES = {discover: "Find a game", library: "Library", playlists: "Playlists", queue: "Up next", tracks: "Tracks", settings: "Settings", help: "Help"};
export const PLAYER_LONGPRESS_MS = 500, PLAYER_LONGPRESS_SLOP = 10; // fires at 500 ms; a finger that moves 10 px is a scroll
export function playerDeviceWord() { // the Remove line names the device the songs leave: "this iPhone" / "this iPad"
  const n = typeof navigator !== "undefined" && navigator ? navigator : {};
  const ua = n.userAgent || "";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && n.maxTouchPoints > 1)) return "iPad"; // iPadOS reports a Mac
  return "device";
}
export function playerGameMeta(g, playing, full) { // the grey line under a title: "Playing · SNES · 14 songs"; full (the game's page, its "…"): "· 9 sound effects" too
  const n = g.songs.length, fx = (g.effects || []).length;
  const count = g.tagged && g.tagged.length ? n + (n === 1 ? " track" : " tracks") : n + (n === 1 ? " song" : " songs") + (full && fx ? " · " + fx + (fx === 1 ? " sound effect" : " sound effects") : "");
  if (g.house) return [playing ? "Playing" : "", playerHouseLine(g), count].filter(Boolean).join(" · "); // "Night Roll · 3 songs": no console's name on what is not a game
  return [playing ? "Playing" : "", full ? g.artist : "", g.system, count, !full && g.local && impCheckSay(g.folder) ? "⚠" : ""].filter(Boolean).join(" · "); // ⚠: the test of its import found something, its page says what (import/import-check.js); the artist, where the album names one (album.json): on the game's page
}
// ---- covers the app draws (plan §3.4): chip files carry no art, so every game gets a square of its own — the system's
// name, the title's initials, the system's colour along the bottom and one of three faint patterns picked by a hash of
// the title (two NES games differ). Same title → same cover on every device; nothing is stored. A real picture
// (g.art, ./covers.js) takes the frame when there is one, in its own shape: its width a percent of the square frame
// (100 % when wider than tall, else 100 × w / h), standing on the frame's bottom edge (css .pscover.hasart), with its
// width and height so the shape is right before it decodes.
export const PLAYER_COVER_TINT = {nes: "#5B78E8", "game-boy": "#A6D82B", snes: "#9B7BEA", genesis: "#4DE3F0", ps1: "#E4C36A", ps2: "#E0607E", n64: "#5FD38D", other: "#6B77A0"}; // by folder (playerSystemId)
const COVER_SMALL = new Set(["of", "the", "and", "a", "an", "to", "in", "on", "for"]);
export function playerCoverInitials(title) { // first letters of up to three words (small words skipped); a number stays whole; at most four characters
  const w = String(title || "").replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(x => x && !COVER_SMALL.has(x.toLowerCase()));
  return w.slice(0, 3).map(x => /^\p{N}+$/u.test(x) ? x : x[0].toUpperCase()).join("").slice(0, 4) || "♪";
}
export function playerCoverHash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; } // FNV-1a
export function playerCover(g) {
  if (g && g.art) {
    const w = Math.round(+g.artW || 0), h = Math.round(+g.artH || 0), pct = w > 0 && h > w ? Math.round(10000 * w / h) / 100 : 100;
    return '<img class="pscoverimg" alt="" src="' + String(g.art).replace(/[&"<>]/g, c => "&#" + c.charCodeAt(0) + ";") + '"' + (w > 0 && h > 0 ? ' width="' + w + '" height="' + h + '"' : "") + ' style="width:' + pct + '%">';
  }
  const sid = playerSystemId(g && g.system), sys = sid === "other" ? PLAYER_OTHER_SYSTEM : g.system, c = PLAYER_COVER_TINT[sid];
  const h = playerCoverHash(g && g.title || ""), ini = playerCoverInitials(g && g.title), kind = h % 3;
  let pat = ""; // faint: the initials read first
  if (kind === 0) for (let i = -2; i < 8; i++) pat += `<rect x="${i * 20 + (h >> 4) % 12}" y="-20" width="7" height="160" transform="rotate(28 50 50)" fill="${c}" opacity=".12"/>`;
  else if (kind === 1) for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { if ((h >> ((y * 5 + x) % 28)) & 1) pat += `<rect x="${x * 20}" y="${y * 20}" width="20" height="20" fill="${c}" opacity=".09"/>`; }
  else for (let i = 0; i < 5; i++) pat += `<circle cx="${(h >> 3) % 100}" cy="${(h >> 9) % 100}" r="${18 + i * 17}" fill="none" stroke="${c}" stroke-width="3" opacity=".07"/>`;
  const size = ini.length > 3 ? 25 : ini.length > 2 ? 30 : 36, label = sys.toUpperCase();
  return '<svg class="pscoversvg" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><rect width="100" height="100" fill="#1C2340"/>' + pat +
    `<rect y="88" width="100" height="12" fill="${c}"/><rect x="4" y="6" width="${label.length * 7 + 10}" height="15" rx="3" fill="#1C2340"/>` +
    `<text class="pscoversys" x="8" y="17" font-size="9" font-weight="700" letter-spacing="1" fill="${c}">${label}</text>` +
    `<text class="pscoverini" x="50" y="${ini.length > 2 ? 62 : 64}" text-anchor="middle" font-size="${size}" font-weight="700" fill="#E6EBFA">${ini}</text></svg>`;
}
export function coverEl(g, cls) { const s = document.createElement("span"); s.className = "pscover" + (cls ? " " + cls : ""); s.setAttribute("aria-hidden", "true"); return coverFill(s, g); } // initials and system label are letters/digits and our own words: no title text in the markup
function metaLine(g, stateOf, cls, full) { // stateOf(now): this line's "playing" | "loading" | "paused" | ""
  const m = document.createElement("span"); m.className = cls;
  playerMark(now => {
    const word = PLAYER_STATE_WORD[stateOf(now)];
    m.innerHTML = "";
    if (word) { const p = document.createElement("span"); p.className = "psplaying"; p.textContent = word; m.append(p, document.createTextNode(" · " + playerGameMeta(g, false, full))); }
    else m.textContent = playerGameMeta(g, false, full);
  });
  return m;
}
// ---- composer credits (docs/plans/2026-12-03-retro-composers.md §3, §4): "Music by …" on the game's page, a mixed
// album's song lines, the lock screen's artist and search. Per song is the truth: an import's stub (composer, creditV:
// the import writes them, capture.js impCreditsBackfill fills older songs), album.json's composer / composers for a
// bundled album, else the game's own chip file read at display time. The album's line is worked out from its songs.
// Kept in memory per game (S.player.credits): {n: track count, text: the album's line, songs: {path: credit}}.
// A credit's names, for comparing only (the screen shows the file's own string): split on , ; & / and the word "and",
// outside brackets — "Nobuo Uematsu (arr. Hitoshi Sakimoto)" is one name.
export function playerCreditNames(s) {
  const str = String(s || ""), out = [];
  let cur = "", depth = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth = Math.max(0, depth - 1);
    if (!depth && ",;&/".includes(c)) { out.push(cur); cur = ""; continue; }
    const and = !depth && /\s/.test(c) ? /^\s+and\s+/i.exec(str.slice(i)) : null;
    if (and) { out.push(cur); cur = ""; i += and[0].length - 1; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}
function playerCreditNameKey(name) { return name.toLowerCase().replace(/\s+/g, " "); }
export function playerCreditSame(a, b) { // the same set of names, whatever the case, spacing or order ("A & B" = "B, A")
  const k = s => [...new Set(playerCreditNames(s).map(playerCreditNameKey))].sort().join("|");
  return k(a) === k(b);
}
// The album's line from its songs' credits ("" for a song with none): when every credited song names the same people,
// that credit as written; otherwise the names, most songs first, three at most, then "and N other composers". "" when none.
export function playerAlbumCredit(credits) {
  const got = credits.map(c => String(c || "").trim()).filter(Boolean);
  if (!got.length) return "";
  if (got.every(c => playerCreditSame(c, got[0]))) return got[0];
  const tally = new Map();
  for (const c of got) {
    const mine = new Set();
    for (const full of playerCreditNames(c)) {
      const name = full.replace(/\s*[([{].*$/, "") || full; // "A (arr. B, C)" counts as A: an arranger's note is no fourth composer
      const k = playerCreditNameKey(name);
      if (mine.has(k)) continue;
      mine.add(k);
      const t = tally.get(k);
      if (t) t.n++; else tally.set(k, {name, n: 1, first: tally.size});
    }
  }
  const names = [...tally.values()].sort((a, b) => b.n - a.n || a.first - b.first).map(t => t.name);
  const more = names.length - 3; // "and 2 other composers": "and 2 more" read as more songs (review, story #24)
  if (more > 0) return names.slice(0, 3).join(", ") + " and " + more + (more === 1 ? " other composer" : " other composers");
  return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join(""); // "A, B and C" (review)
}
// The album's main credit: the one more than half of its credited songs carry (the same people, any order), else "".
export function playerCreditMain(credits) {
  const keys = credits.map(c => String(c || "").trim()).filter(Boolean).map(c => [c, playerCreditKey(c)]);
  const n = new Map();
  for (const [, k] of keys) n.set(k, (n.get(k) || 0) + 1);
  const top = keys.find(([, k]) => n.get(k) * 2 > keys.length);
  return top ? top[0] : "";
}
function playerCreditKey(s) { return [...new Set(playerCreditNames(s).map(playerCreditNameKey))].sort().join("|"); }
// path → the credit a song's row shows under its title (plan §3, Q3): a song of the music whose credit is not the main
// one; every credited song when no credit has more than half. Nothing for a one-composer album or an effect (Q8).
export function playerSongCreditLines(g, entry) {
  const out = {};
  if (!entry || !entry.songs) return out;
  const music = playerCreditMusic(g), main = playerCreditMain(music.map(([, p]) => entry.songs[p]));
  const mk = main ? playerCreditKey(main) : null;
  const any = music.some(([, p]) => String(entry.songs[p] || "").trim());
  for (const [, p] of music) {
    const c = String(entry.songs[p] || "").trim();
    if (c && playerCreditKey(c) !== mk) out[p] = c;
    else if (!c && any) out[p] = PLAYER_NOT_CREDITED; // a plain row would read as the album's composer's
  }
  return out;
}
export const PLAYER_NOT_CREDITED = "Not credited";
// one song's own credit, or PLAYER_NOT_CREDITED when it has none and its game credits someone (the page's rule), else ""
export function playerSongCreditOf(g, entry, path) {
  const c = String((entry.songs || {})[path] || "").trim();
  if (c) return c;
  return playerCreditMusic(g).some(([, p]) => String(entry.songs[p] || "").trim()) ? PLAYER_NOT_CREDITED : "";
}
// a song's grey line and what VoiceOver says for it: the credit as "by <name>" (a bare name read as part of the title)
export function playerSongSub(credit, listen) {
  const spoken = credit === PLAYER_NOT_CREDITED ? "not credited" : credit ? "by " + credit : "";
  return [[credit, listen].filter(Boolean).join(" · "), [spoken, listen].filter(Boolean).join(", ")];
}
function playerCreditMusic(g) { // the tracks the line speaks for: sound effects never count (plan Q8), unless that is all there is
  const fx = new Set(g.marked || []);
  const m = g.all.filter(([, p]) => !fx.has(p));
  return m.length ? m : g.all;
}
const playerCreditBase = p => p.split("/").pop().replace(/\.mid$/, "");
// album.json's own credit (a bundled or published album): composer for the album, composers {song: "…"} for single
// songs. "" = the album states none and has no chip file to read; null = read its chip file (or its album.json first)
export function playerCreditFromMeta(g) {
  if (g.local) return null;
  if (g.discover) return g.artist;
  const songs = playerCreditMetaSongs(g);
  if (songs) return playerAlbumCredit(playerCreditMusic(g).map(([, p]) => songs[p]));
  const meta = albumMetaCache["albums/" + g.dir];
  if (!meta || typeof meta !== "object") return null;
  return meta.nsf ? null : "";
}
function playerCreditMetaSongs(g) { // album.json's credit per track ({path: credit}), or null when it states none
  if (g.discover) return Object.fromEntries(g.all.map(([, p]) => [p, g.artist])); // the catalogue's maker
  const meta = g.local ? null : albumMetaCache["albums/" + g.dir];
  if (!meta || typeof meta !== "object") return null;
  const one = typeof meta.composer === "string" ? meta.composer.trim() : "";
  const per = meta.composers && typeof meta.composers === "object" ? meta.composers : null;
  if (!one && !per) return null;
  const out = {};
  for (const [, p] of g.all) { const s = per && per[playerCreditBase(p)]; out[p] = (typeof s === "string" && s.trim()) || one; }
  return out;
}
// an imported game's file credits from its stubs ({path: credit}), when every track's file has been read for one
// (creditV: at import, or by the backfill); null otherwise (the file is read instead)
function playerCreditStubSongs(g) {
  if (!g.local) return null;
  const out = {};
  for (const [, p] of g.all) {
    let d = null; try { d = JSON.parse(songLS.getItem(draftStoreKey(p)) || "null"); } catch (err) { d = null; }
    if (!d || !(d.creditV >= 1)) return null;
    out[p] = typeof d.composer === "string" ? d.composer : "";
  }
  return out;
}
// the credits shown: his own text (composerUser, "Composer…") over the file's, song by song; "" = he says no one
function playerCreditUser(g, file) {
  if (!g.local) return file;
  const out = {...file};
  for (const [, p] of g.all) { const u = draftComposerUserOf(p); if (u !== null) out[p] = u.trim(); }
  return out;
}
function playerCreditEntryOf(g, n, file) { // {n, text, songs: shown, file: the files' own}
  const songs = playerCreditUser(g, file);
  return {n, text: playerAlbumCredit(playerCreditMusic(g).map(([, p]) => songs[p])), songs, file};
}
function playerCreditSync(g) { // {text, songs, file} from what is in hand (stubs, album.json), or null: the chip file must be read
  const file = g.local ? playerCreditStubSongs(g) : playerCreditMetaSongs(g);
  if (file) return playerCreditEntryOf(g, g.all.length, file);
  return !g.local && playerCreditFromMeta(g) === "" ? {text: "", songs: {}, file: {}} : null;
}
export function playerFileCredit(M, kind, bytes) { return impFileCredit(M, kind, bytes); } // one chip file's credit (capture.js)
// Read every track's credit from the game's chip file(s) ({path: credit}): the device's copy (IndexedDB "nsf", what
// playback reads), else the archive or the album's folder (vaultFetch, as chipSource does). Nothing is written back.
async function playerCreditRead(g) {
  if (!g.all.length) return {};
  const first = playerCreditMusic(g)[0][1];
  const meta = await albumMetaFor(first);
  if (!g.local) { const ms = playerCreditMetaSongs(g); if (ms) return ms; if (playerCreditFromMeta(g) === "") return {}; }
  const nsf = meta && meta.nsf && !(g.local && meta.nsf.local) ? meta.nsf : null;
  const im = first.match(/^albums\/imports\/([^/]+)\//);
  const slug = im ? im[1] : (nsf && nsf.vault) || first.replace(/\/[^/]+\.mid$/, "").split("/").pop();
  if (!slug) return {};
  const rec = nsf && nsf.local ? null : await idbNsfGet(slug);
  if (!rec && !nsf) return {};
  const kind = (rec && rec.chip) || (nsf && nsf.chip) || (/\.gbs$/i.test((nsf && nsf.vault) || "") ? "gbs" : "nsf");
  if (!CHIPS[kind]) return {};
  const M = await chipModules(kind);
  const seen = new Map(); // one file read once: every song of a one-file album is the same file
  const fileCredit = bytes => { if (!seen.has(bytes)) seen.set(bytes, playerFileCredit(M, kind, bytes)); return seen.get(bytes); };
  let libCredit = null, whole = rec && rec.bytes;
  const credits = {};
  for (const [, p] of g.all) {
    const base = playerCreditBase(p);
    const tr = (rec && rec.tracks && rec.tracks[base]) || (nsf && nsf.tracks && nsf.tracks[base]);
    let bytes = (tr && typeof tr === "object" && tr.bytes) || whole || null;
    if (!bytes && nsf && nsf.vault && tr != null) { // not on this device: fetched as playback fetches it, kept for this read only
      const own = tr && typeof tr === "object" && tr.vault;
      bytes = await vaultFetch(own ? tr.vault : nsf.perFile ? chipVaultFile(nsf, (tr && tr.rip) || base) : nsf.vault, !!nsf.local);
      if (!own && !nsf.perFile) whole = bytes;
    }
    let c = bytes ? fileCredit(bytes) : "";
    if (!c && rec && rec.libs && M.psfFileCredit) { // a PS1 set's song with no tag of its own: its library's (impCredit's rule)
      if (libCredit === null) libCredit = Object.values(rec.libs).map(b => b ? M.psfFileCredit(b) : "").find(Boolean) || "";
      c = libCredit;
    }
    credits[p] = c;
  }
  return credits;
}
export const PLAYER_CREDIT_RETRY_MS = 60_000; // a read that failed (offline) is tried again on a later draw, not on every one
// The game's credits ({n, text, songs}) when known without reading a file: memory, the stubs or album.json — search
// uses this and never starts a read for every game. A game whose stubs are not all read is remembered as such
// (unread) until its track count changes or the backfill reaches it (it drops the entry).
export function playerCreditPeek(g) {
  const n = g.all.length, have = S.player.credits[g.id];
  if (have && have.n === n && !have.loading) return have.unread ? null : have;
  if (have && have.n === n) return null;
  const sync = playerCreditSync(g);
  S.player.credits[g.id] = sync || {n, unread: true};
  return sync ? S.player.credits[g.id] : null;
}
// The game's credits, reading its chip file when nothing in hand says (null while it does: the open page's lines and
// the lock screen take it when it lands). A failed read (offline) is tried again on a later call, not on every one.
export function playerCreditEntry(g) {
  const n = g.all.length, have = S.player.credits[g.id];
  if (have && have.n === n && !have.unread && (have.loading || !have.failed || Date.now() - have.failed < PLAYER_CREDIT_RETRY_MS)) return have.loading ? null : have;
  if (!(have && have.n === n && have.unread)) { const sync = playerCreditSync(g); if (sync) { S.player.credits[g.id] = sync; return sync; } }
  S.player.credits[g.id] = {n, loading: true};
  playerCreditRead(g).then(file => { S.player.credits[g.id] = playerCreditEntryOf(g, n, file); },
    () => { S.player.credits[g.id] = {...playerCreditEntryOf(g, n, {}), failed: Date.now()}; })
    .then(() => playerCreditLanded(g));
  return null;
}
export function playerCreditOf(g) { const e = playerCreditEntry(g); return e ? e.text : null; } // the page's "Music by" text; null while read
// a read landed: the open page's line and song lines fill in place (nothing redraws under the finger), and the lock
// screen takes the playing song's credit
function playerCreditLanded(g) {
  const e = S.player.credits[g.id]; if (!e || e.loading) return;
  const el = S.player.creditLine;
  if (el && el.getAttribute("data-game") === g.id) playerCreditShow(el, playerCreditPageText(g, e));
  const rows = S.player.creditRows;
  if (rows && rows.id === g.id) { const lines = playerSongCreditLines(g, e); for (const r of rows.rows) psSongSubSet(r.row, ...playerSongSub(lines[r.path], r.listen)); }
  const q = S.player.queueLine;
  if (q && q.isConnected !== false && q.getAttribute("data-game") === g.id) playerQueueLineFill(q, g);
  if (S.currentPath && g.all.some(([, p]) => p === S.currentPath)) playerBar();
}
// the lock screen's artist (plan §4.2): the playing song's own credit, else the album's artist (album.json)
export function playerNowArtist(g, path) {
  if (!g || !path) return "";
  const e = playerCreditEntry(g);
  return (e && e.songs && String(e.songs[path] || "").trim()) || g.artist || "";
}
// the page's line: with a main composer and songs by others, it names the main one and says the others are named under
// their songs (review: a plain row then reads as the main composer's; "on their songs" holds side by side too); else the album's line
export function playerCreditPageText(g, e) {
  if (!e) return null;
  const main = playerCreditMain(playerCreditMusic(g).map(([, p]) => e.songs && e.songs[p]));
  return main && Object.values(playerSongCreditLines(g, e)).some(c => c !== PLAYER_NOT_CREDITED) ? main + " and others, named under their songs" : e.text;
}
function playerCreditShow(el, text) {
  el.textContent = text ? "Music by " + text : "";
  el.style.display = text ? "" : "none";
}
// long press = the "…" list. A finger that moves is a scroll (pointercancel or 10 px), never a menu; the click that
// follows a long press is eaten so the row does not also open. contextmenu covers a mouse's right click.
// The sheet slides up under a finger still down; its lift (and the click iOS sends after it) must not pick the line
// it lands on (UI review 1: "Add to favorites" taken by the hold itself). From the hold firing until 400 ms after
// the lift, a tap on the sheet's lines does nothing.
export const PLAYER_HOLD_LIFT_MS = 400;
function playerHoldLiftWatch() {
  S.player.holdLift = {down: true, at: 0, start: performance.now()};
  const up = () => { S.player.holdLift = {down: false, at: performance.now(), start: 0}; document.removeEventListener("pointerup", up, true); document.removeEventListener("pointercancel", up, true); };
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", up, true);
}
export function playerHoldLifting() {
  const h = S.player.holdLift;
  return !!h && (h.down ? performance.now() - h.start < 5000 : performance.now() - h.at < PLAYER_HOLD_LIFT_MS); // a lift never seen stops counting after 5 s
}
function playerLongPress(el, fire) {
  const st = {t: null, x: 0, y: 0, fired: false, at: 0, moved: false};
  const clear = () => { if (st.t) { clearTimeout(st.t); st.t = null; } };
  el.addEventListener("pointerdown", e => {
    if (e.button) return;
    clear(); st.fired = false; st.moved = false; st.at = performance.now(); st.x = e.clientX; st.y = e.clientY;
    st.t = setTimeout(() => { st.t = null; st.fired = true; playerHoldLiftWatch(); fire(); }, PLAYER_LONGPRESS_MS);
  });
  el.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > PLAYER_LONGPRESS_SLOP) { st.moved = true; clear(); } });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(t, clear);
  el.addEventListener("contextmenu", e => { e.preventDefault(); clear(); if (!st.fired) { st.fired = true; if (st.at && performance.now() - st.at < 2000) playerHoldLiftWatch(); fire(); } }); // a finger or mouse still down (not the keyboard's menu key)
  // the click handler asks: was that a long press? iOS's own long-press gesture cancels the pointer (pointercancel, so
  // the timer never fires) and still sends the click — a click held 500 ms without moving is the long press then.
  // Only a pointer's click (detail > 0: Return / VoiceOver send 0), and not when the body scrolled since the press
  // (a drag-scroll leaves a pointerdown with no click; its time must not turn a later key press into the list)
  return e => {
    let f = st.fired;
    const held = st.at && !st.moved && (!e || e.detail !== 0) && st.at > (S.player.libScrolledAt || 0) && performance.now() - st.at >= PLAYER_LONGPRESS_MS;
    if (!f && held) { f = true; fire(); }
    st.fired = false; st.at = 0;
    return f;
  };
}
// a song row: number (or ▶ for the playing one, in the same column so nothing moves), the title wrapping, an optional
// grey line under it
function psSongRow(num, title, sub, onTap, path, fxTag, spoken) { // num: what stands before the title, or a cover; path: the row says when it plays or is paused (null: never); fxTag: a small grey EFFECT after the title (an effect among songs, a search hit)
  const b = document.createElement("button"); b.className = "pssong" + (fxTag ? " psisfx" : "");
  const cover = typeof num === "string" ? null : num; if (cover) num = "";
  const n = cover || document.createElement("span"); if (!cover) n.className = "psnum";
  const t = document.createElement("span"); t.className = "pssongtitle"; t.textContent = title;
  if (fxTag) { const tg = document.createElement("span"); tg.className = "psfxtag"; tg.textContent = "Effect"; t.appendChild(tg); }
  b.append(n, t);
  psSongSubSet(b, sub, spoken);
  playerMark(now => {
    const st = path && now.path === path ? now.state : "";
    b.classList.toggle("on", !!st);
    if (!cover) { n.innerHTML = st === "paused" ? pico(PICO.pause) : ""; if (st !== "paused") n.textContent = st ? "▶" : num; }
    b.psLabel = (num && !st ? num + " " : "") + title + (fxTag ? ", sound effect" : "") + (st ? ", " + st : ""); // spans side by side read as one word to VoiceOver
    psSongSayRow(b);
  });
  if (onTap) b.addEventListener("click", onTap);
  return b;
}
function psSongSubSet(b, sub, spoken) { // the row's grey line under the title ("" = none), and its spoken label (spoken: when it reads otherwise)
  let s = b.psSub || null;
  if (sub && !s) { s = document.createElement("span"); s.className = "pssongsub"; b.appendChild(s); b.psSub = s; }
  if (s) { s.textContent = sub || ""; s.style.display = sub ? "" : "none"; }
  b.psSay = spoken || sub;
  psSongSayRow(b);
}
function psSongSayRow(b) { b.setAttribute("aria-label", (b.psLabel || "") + (b.psSay ? ", " + b.psSay : "")); }
// ---- hearts (retro-player#14): Favorites from any song row, Up next and the dock. Shape and aria-pressed say the state,
// never the colour alone. A tap updates every heart of that song in place (S.player.hearts: no redraw, no scroll jump).
function playerHeartPaint(b, path, title) {
  const on = listIsFav(path);
  b.setAttribute("aria-pressed", String(on));
  b.setAttribute("aria-label", on ? "Remove " + title + " from favorites" : "Add " + title + " to favorites");
}
function psHeart(path, title) {
  const b = document.createElement("button"); b.type = "button"; b.className = "psheart";
  b.innerHTML = pico(PICO.heart);
  b.psTitle = title;
  playerHeartPaint(b, path, title);
  b.addEventListener("click", () => playerFavTap(path, title));
  const reg = S.player.hearts;
  if (!reg.has(path)) reg.set(path, []);
  reg.get(path).push(b);
  return b;
}
export function playerFavTap(path, title) { // → on; the store, a playing Favorites queue, every heart of the song, the dock
  if (!path) return false;
  const on = playerFavSet(path, !listIsFav(path));
  for (const b of S.player.hearts.get(path) || []) playerHeartPaint(b, path, b.psTitle || title);
  playerBar();
  // no status line: the filled heart is the answer (aria-pressed for VoiceOver); a line arriving later moved the rows
  // under the next tap (UI review 1)
  return on;
}
// a song row with its heart and "…" beside it (the "…" is the press and hold sheet's other way in). ctx: {listId} on a
// playlist's page (its sheet then has "Remove from this playlist")
function psSongLine(row, g, path, title, ctx) {
  const w = document.createElement("div"); w.className = "pssongrow";
  const more = document.createElement("button"); more.type = "button"; more.className = "pssongmore"; more.textContent = "…"; more.setAttribute("aria-label", "More for " + title);
  more.addEventListener("click", () => playerTrackMenu(g, path, more, ctx));
  w.append(row, psHeart(path, title), more);
  return w;
}
// the list's place is the game row last opened (S.player.libAt), not a pixel offset: rows change height (a title
// wraps, an import adds games), and it is a device pref so a closed sheet or a relaunch comes back to it
export function playerGameOpen(id, from) {
  S.player.libAt = id; S.player.libGame = id; S.player.libFrom = from || null; // from "most": its ‹ goes back to Most played
  playerPrefsSave();
  playerSheetRender();
  const b = $("playerbody"); if (b) b.scrollTop = 0;
}
export function playerGameBack() {
  const most = S.player.libFrom === PLAYER_MOST && S.player.libGame !== PLAYER_MOST;
  S.player.libFrom = null;
  S.player.libGame = most ? PLAYER_MOST : null; S.player.libAtFocus = !most;
  playerPrefsSave();
  playerSheetRender();
}
export function playerLibraryOpen() { // the bar's Library: a song playing opens its game's page with that song in view (#1432, #1454)
  const cur = S.currentPath && !S.player.libToList ? gameOfPath(playerGames(), S.currentPath) : null;
  S.player.libFrom = null;
  if (!S.player.libToList && discoverPlays()) { S.discover.page = null; findClose(); playerSheetOpen("discover"); return; } // back to where the song was started
  if (S.player.libToList) { S.player.libToList = false; S.player.libGame = null; } // the import screen's Done
  else if (cur) { S.player.libGame = cur.id; S.player.libAt = cur.id; S.player.libFocus = true; } // libAt too: ‹ Library lights this game, not the row tapped yesterday (review S7)
  playerPrefsSave();
  playerSheetOpen("library");
}
export function playerLibraryAll() { S.player.libGame = null; S.player.libFrom = null; S.player.search = ""; playerPrefsSave(); playerSheetOpen("library"); } // the front page's "All … games in your Library"
export function playerGameMenuHold(el, g) { return playerLongPress(el, () => playerMenuOpen(g, el)); } // a cover on the front page: the same list a Library row opens
export function playerShuffleGame(g) { playerSetShuffle(true); return playerQueueStart(g.songs, Math.floor(Math.random() * g.songs.length)); }
// ---- the "…" list: an in-app sheet (never a system dialog) — from the bottom on a phone, a small panel on an iPad
export function playerMenuItems(g) {
  const items = [
    {label: "Play", icon: PICO.play, run: () => playerQueueStart(g.songs, 0)},
    {label: "Shuffle", icon: PICO.shuffle, run: () => playerShuffleGame(g)},
    ...openInMenuItem(g, null), // Open in Night Roll…: the notes, sheet music or MIDI of one of its songs (./open-in.js)
  ];
  if (g.local) items.push({label: "Composer…", icon: PICO.person, run: from => playerComposerOpen(g, null, from)}); // before the headed groups: it is none of them
  if (g.local) items.push({label: "Test this album", icon: PICO.test, run: () => { playerGameOpen(g.id); playerSheetOpen("library"); impCheckNow(g.folder); }}); // import/import-check.js; its answer stands on the game's page
  if (g.ordered) { // Game order | A–Z: one device-wide pref (Josh #1408), as the old switch inside each game was
    items.push({heading: "Song order"});
    for (const [mode, label] of [["game", "Game order"], ["az", "A–Z"]]) items.push({label, checked: S.albumOrderPref === mode, run: () => { if (S.albumOrderPref !== mode) { setAlbumOrderPref(mode); playerSheetRender(); } }});
  }
  if (g.local && g.fx) { // this game's own choice (#1630 §3.4); the device's is in Settings
    items.push({heading: "Sound effects · " + g.fx});
    for (const [mode, label] of [["skip", "Skip"], ["play", "Play with the songs"]]) items.push({label, checked: g.fxMode === mode, run: () => { if (g.fxMode !== mode) playerSetFxGame(g.id, mode); }});
  }
  if (!g.discover) items.push(...coverMenuItems(g)); // Cover: Choose a cover…, Use the drawn cover, Find again (./covers.js)
  items.push(...findMenuItem(g)); // "Not …": filed under the game he looked for (./find.js)
  if (g.local) items.push({label: "Mark sound effects…", icon: PICO.mark, run: () => playerMarkOpen(g.id)});
  if (listenLoaded() && listenOf(g.all.map(([, p]) => p)).sec > 0) items.push({label: "Reset listening time…", icon: PICO.clock, run: () => playerListenResetGame(g)}); // ./listen.js
  if (g.local) items.push({label: "Remove from this " + playerDeviceWord() + "…", icon: PICO.trash, cls: "danger", run: () => playerMenuRemove(g)});
  return items;
}
// press and hold a track of an imported game: the one line that moves it (the visible way is "Mark sound effects…")
export function playerTrackMenuItems(g, path) {
  if (!g || !g.local) return [];
  const isFx = (g.marked || []).includes(path);
  return [isFx ? {label: "Move to songs", icon: PICO.up, run: () => playerMoveTrack(g, path, false)} : {label: "Move to sound effects", icon: PICO.down, run: () => playerMoveTrack(g, path, true)},
    ...(isFx ? [] : [{label: "Composer…", icon: PICO.person, run: from => playerComposerOpen(g, path, from)}])]; // effects carry no composer (plan Q8)
}
// a song's "…" and its press and hold, on every game (bundled too): Favorites, Add to playlist…, on a playlist's page
// Remove from this playlist, then an imported game's own lines. ctx: {listId} on a playlist's page
export function playerSongMenuItems(g, path, ctx) {
  const fav = listIsFav(path), title = playerSongTitle(g, path);
  const items = [{label: fav ? "Remove from favorites" : "Add to favorites", icon: PICO.heart, run: () => playerFavTap(path, title)},
    {label: "Add to playlist…", icon: PICO.plus, run: from => playerAddToListOpen(g, path, from)}, ...openInMenuItem(g, path)];
  if (ctx && ctx.listId && listById(ctx.listId)) items.push({label: "Remove from this playlist", icon: PICO.trash, run: () => { playerListRemove(ctx.listId, path); playerSheetRender(); }}); // nothing is lost: the song stays in the Library
  if (discoverTrack(path)) items.push({label: discoverKept(path) ? "Take out of your Library" : "Keep in your Library", icon: discoverKept(path) ? PICO.trash : PICO.plus, run: () => { discoverKeepTap(path); }},
    {label: "Licence and source", icon: PICO.person, run: () => discoverOpenCredit(path)});
  return items.concat(playerTrackMenuItems(g, path));
}
export function playerSongTitle(g, path) { const s = g && g.all.find(([, p]) => p === path); return s ? s[0] : songTitleOf(path); } // the Library's title (a bundled song's is its catalog's)
export function playerTrackMenu(g, path, from, ctx) {
  const items = playerSongMenuItems(g, path, ctx);
  if (!items.length) return;
  const title = playerSongTitle(g, path);
  const t = document.createElement("div"); t.className = "psmenutitle"; t.textContent = title;
  const m = document.createElement("span"); m.className = "psmenumeta"; m.textContent = g.title;
  playerMenuShow([t, m], items, "More for " + title, from);
}
export function playerMarkOpen(id) { S.player.mark = id; S.player.libGame = id; playerPrefsSave(); playerSheetOpen("library"); }
export function playerMarkDone() { S.player.mark = null; playerSheetRender(); }
export function playerMenuOpen(g, from) { // from: the control that opened it — focus goes back there on close
  S.player.menu = g.id;
  const t = document.createElement("div"); t.className = "psmenutitle"; t.textContent = g.title;
  const id = document.createElement("div"); id.className = "psmenuid"; const tx = document.createElement("div"); tx.className = "psmenutx";
  tx.append(t, metaLine(g, () => "", "psmenumeta", true)); id.append(coverEl(g), tx);
  playerMenuShow([id], playerMenuItems(g), "More for " + g.title, from);
}
export function playerMenuShow(headEls, items, label, from) {
  const ov = $("playermenu"), head = $("playermenuhead"), body = $("playermenubody");
  if (!ov || !head || !body) return;
  head.innerHTML = ""; for (const el of headEls) head.appendChild(el);
  $("playermenulabel").textContent = label;
  body.innerHTML = ""; body.setAttribute("role", "menu"); body.classList.remove("psform", "psnofield");
  let first = null;
  for (const it of items) {
    if (it.heading) { const h = document.createElement("div"); h.className = "psmenuhd"; h.textContent = it.heading; body.appendChild(h); continue; }
    const b = document.createElement("button"); b.className = "psmenuitem" + (it.cls ? " " + it.cls : "");
    b.setAttribute("role", it.checked === undefined ? "menuitem" : it.box ? "menuitemcheckbox" : "menuitemradio"); // box: a tick that turns on and off on its own (Add to playlist)
    if (it.checked !== undefined) b.setAttribute("aria-checked", String(it.checked));
    if (it.why) b.disabled = true; // shown grey, with the reason under it
    if (it.text === undefined) b.innerHTML = (it.icon ? pico(it.icon) : "") + '<span class="psmilbl">' + it.label + "</span>" + (it.checked ? '<span class="pstick" aria-hidden="true">✓</span>' : ""); // labels are this module's own words, never a title
    else { // it.text, it.meta: words that are not ours (a playlist's name), set as text, never markup
      b.innerHTML = it.icon ? pico(it.icon) : "";
      const l = document.createElement("span"); l.className = "psmilbl"; l.textContent = it.text; b.appendChild(l);
      if (it.meta) { const m = document.createElement("span"); m.className = "psmimeta"; m.textContent = it.meta; b.appendChild(m); }
      if (it.checked) { const t = document.createElement("span"); t.className = "pstick"; t.setAttribute("aria-hidden", "true"); t.textContent = "✓"; b.appendChild(t); }
      b.setAttribute("aria-label", it.text + (it.meta ? ", " + it.meta : ""));
    }
    if (it.why) { const w = document.createElement("span"); w.className = "psmiwhy"; w.textContent = it.why; b.appendChild(w); b.setAttribute("aria-label", (it.text || it.label) + ". " + it.why); }
    b.addEventListener("click", e => { if (e && e.detail > 0 && playerHoldLifting()) return; const from = S.player.menuFrom; playerMenuClose(); it.run(from); }); // the hold's own lift is not a choice (only a pointer's click, detail ≥ 1: Return, VoiceOver and a script's click() always choose) // from: a line that opens another sheet hands focus back to the same control
    body.appendChild(b);
    if (!first && !it.why) first = b;
  }
  playerMenuUp(first, from);
}
function playerMenuUp(first, from) { // the sheet up, modal, focus on its first control
  const ov = $("playermenu");
  if (!ov.classList.contains("on")) { // the opener, read before the page goes inert (inert blurs it); a tap on iOS focuses nothing, so callers pass it
    const act = typeof document !== "undefined" ? document.activeElement : null;
    S.player.menuFrom = from || (act && act !== document.body ? act : null) || $("playerpage");
  }
  ov.classList.add("on");
  const at = S.player.menuFrom, row = S.player.layout === "tablet" && at && at.closest ? at.closest(".pssongrow, .psrow, .psfxrow") : null;
  if (row) row.classList.add("psmenuat"); // the row the list belongs to stays lit while it is open
  playerMenuPlace();
  playerMenuA11y();
  if (first && typeof first.focus === "function") try { first.focus({preventScroll: true}); } catch (err) {} // VoiceOver and the keyboard start on the first line, not on the list's frame
}
// On an iPad the "…" list opens at the control that asked for it: under it, over it when there is no room below, beside it when
// there is neither; a press and hold opens it at the finger. A form with a field stays in the upper part, clear of the keyboard.
export function playerMenuSpot(at, w, h, W, H, form) { // at: {left, right, top, bottom} → {x, y}
  const M = 12, G = 6, end = form ? Math.min(H - M, Math.max(H * 0.55, h + M)) : H - M;
  let x = Math.max(M, Math.min(W - M - w, at.right - w)), y = at.bottom + G;
  if (y + h > end) {
    y = at.top - G - h;
    if (y < M) { y = Math.max(M, Math.min(at.top, end - h)); if (at.left - G - w >= M) x = at.left - G - w; }
  }
  return {x: Math.round(x), y: Math.round(y)};
}
export function playerMenuPlace() {
  const ov = $("playermenu"), sh = $("playermenubox"); if (!ov || !sh || !sh.style || !ov.classList.contains("on")) return;
  const from = S.player.menuFrom, r = S.player.layout === "tablet" && from && from.isConnected && from !== $("playerpage") ? from.getBoundingClientRect() : null;
  if (!r || !r.width) { ov.removeAttribute("data-at"); sh.style.left = sh.style.top = ""; return; } // the middle, as before
  const W = window.innerWidth, H = window.innerHeight, w = sh.offsetWidth, long = r.width > 160 && !from.closest(".pstools"); // a whole row: at the finger, not at its far end
  const px = Math.max(r.left, Math.min(r.right, S.player.pressX || r.left)) + w / 2;
  const p = playerMenuSpot(long ? {left: r.left, right: px, top: r.top, bottom: r.bottom} : r, w, sh.offsetHeight, W, H, $("playermenubody").classList.contains("psform") && !$("playermenubody").classList.contains("psnofield")); // no field, no keyboard to stay clear of
  ov.setAttribute("data-at", "row"); sh.style.left = p.x + "px"; sh.style.top = p.y + "px";
}
function playerMenuStops() { // the open sheet's Tab stops, in order: ✕, then its lines or its form
  return [...$("playermenu").querySelectorAll("button, input, select, textarea, [tabindex]")].filter(x => !x.disabled && x.getAttribute("tabindex") !== "-1" && x.offsetParent !== null);
}
export function playerMenuClose() { S.player.menu = null; const ov = $("playermenu"); if (ov) ov.classList.remove("on"); playerMenuA11y(); }
// One modal: the "…" list is a child of #playersheet (index.html), so whichever dialog a screen reader takes as the
// modal one, the list is inside it. As a second top-level aria-modal dialog WebKit kept the Library sheet as the modal
// one and VoiceOver could not reach the list; hiding the sheet with aria-hidden instead left its "…" button — the place
// focus returns to — hidden as well. While the list is open the page under it (#playerpage) is inert: out of the
// accessibility tree, the Tab order and reach of a tap. On every close (✕, backdrop, Escape, a choice) inert comes off
// first, then focus goes back to the control that opened the list, or to the page if a redraw has replaced it.
// Tried and dropped (XCUITest, 2026-12-03): a never-modal sheet and flipping aria-modal.
export function playerMenuA11y() {
  const ov = $("playermenu"), page = $("playerpage"); if (!ov || !page) return;
  if (ov.classList.contains("on")) { page.setAttribute("inert", ""); return; }
  page.removeAttribute("inert");
  if (page.querySelectorAll) for (const r of page.querySelectorAll(".psmenuat")) r.classList.remove("psmenuat");
  const from = S.player.menuFrom; S.player.menuFrom = null;
  if (!from) return; // not open before this call
  const to = from.isConnected === false ? page : from;
  if (typeof to.focus === "function") try { to.focus({preventScroll: true}); } catch (err) {}
}
export function playerMenuRemove(g) { // asked in an in-app sheet; nothing goes until Remove is tapped
  const n = g.songs.length, fx = (g.effects || []).length, dev = playerDeviceWord(); // it removes both: the confirm counts both (review S2)
  const what = n + (n === 1 ? " song" : " songs") + (fx ? " and " + fx + (fx === 1 ? " sound effect" : " sound effects") : "");
  return appConfirm("Remove this game?", g.title + " and its " + what + " leave this " + dev + ". Your files are not touched — import them again to bring it back." + (S.cloud.status && S.cloud.status.on ? " Its copy in your iCloud stays." : ""), "Remove", "Keep", {cancelFirst: true, danger: true}).then(ok => {
    if (!ok) return false;
    playerRemoveGame(g);
    if (S.player.libGame === g.id) S.player.libGame = null;
    playerSheetRender(); playerBar();
    return true;
  });
}
// ---- "Composer…" (plan §4.5): his own text for every song of a game, or one song, in the same sheet as the "…" list.
// Kept in each song's stub as composerUser ("" = he says no one), which the backfill and a re-import never touch.
// "Use the file's" drops it. Imported games only (a bundled album is fixed in its album.json).
export function playerComposerPaths(g, path) { return path ? [path] : g.all.map(([, p]) => p); }
export function playerComposerSet(g, path, text) { // text: his words, or null = the file's again. → songs written
  let n = 0;
  for (const p of playerComposerPaths(g, path)) if (draftSetComposerUser(p, text)) n++;
  delete S.player.credits[g.id]; // every line reads again: page, rows, search, Up next, the lock screen
  return n;
}
export function playerComposerNames() { // every credit in the library, as written, and each name in it: the field's suggestions
  const seen = new Map();
  const add = s => { const t = String(s || "").trim(); if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t); };
  for (const g of playerGames()) {
    const e = playerCreditPeek(g); if (!e || !e.songs) continue;
    for (const c of Object.values(e.songs)) { add(c); for (const n of playerCreditNames(String(c || ""))) add(n); }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b)).slice(0, 500);
}
export function playerComposerOpen(g, path, from) {
  const head = document.createElement("div"); head.className = "psmenutitle"; head.textContent = "Composer";
  const meta = document.createElement("span"); meta.className = "psmenumeta";
  meta.textContent = path ? songTitleOf(path) + " · " + g.title : g.title + " · every song";
  const e = playerCreditEntry(g); // null while its file is read
  const music = path ? [path] : playerCreditMusic(g).map(([, p]) => p);
  const shown = e ? (path ? String(e.songs[path] || "").trim() : playerCreditMain(music.map(p => e.songs[p])) || e.text) : "";
  const fileText = !e ? null : path ? String((e.file || {})[path] || "").trim() : playerAlbumCredit(music.map(p => (e.file || {})[p]));
  const mine = playerComposerPaths(g, path).some(p => draftComposerUserOf(p) !== null);
  const mixed = !path && e && Object.values(playerSongCreditLines(g, e)).some(c => c !== PLAYER_NOT_CREDITED);
  playerMenuShow([head, meta], [], "Composer for " + (path ? songTitleOf(path) : g.title), from);
  const body = $("playermenubody"); body.removeAttribute("role"); body.classList.add("psform");
  const lab = document.createElement("label"); lab.className = "psformlabel"; lab.htmlFor = "playercomposer"; lab.textContent = path ? "Who wrote this song" : "Who wrote these songs";
  const inp = document.createElement("input"); inp.type = "text"; inp.id = "playercomposer"; inp.value = shown; inp.autocomplete = "off"; inp.setAttribute("autocapitalize", "words"); inp.setAttribute("list", "playercomposernames");
  const dl = document.createElement("datalist"); dl.id = "playercomposernames";
  for (const n of playerComposerNames()) { const o = document.createElement("option"); o.value = n; dl.appendChild(o); }
  const hint = document.createElement("p"); hint.className = "psmenumeta psformhint"; hint.id = "playercomposerhint";
  hint.textContent = "From the file" + (path ? "" : "s") + ": " + (fileText === null ? "still reading" : fileText || "no one named") + ". Leave the box empty for no composer." +
    (path || music.length < 2 ? "" : (mixed ? " Save puts this name on all " + music.length + " songs, in place of the names under their titles." : "") + " For one song, press and hold it.");
  inp.setAttribute("aria-describedby", "playercomposerhint");
  const row = document.createElement("div"); row.className = "psformbtns";
  const save = document.createElement("button"); save.className = "primary"; save.id = "playercomposersave"; save.textContent = "Save";
  const back = () => { // focus goes back to the control that opened the sheet, found again in the page the redraw made
    try {
      const to = [...$("playerbody").querySelectorAll(path ? ".pssong" : ".psmore")].find(x => path ? x.getAttribute("data-path") === path : x.getAttribute("aria-label") === "More for " + g.title);
      if (to) to.focus({preventScroll: true});
    } catch (err) {}
  };
  const done = n => { playerMenuClose(); playerSheetRender(); playerBar(); back(); return n; };
  save.addEventListener("click", () => { if (inp.value.trim() === shown.trim()) { done(0); return; } done(playerComposerSet(g, path, inp.value)); }); // unchanged: nothing written (a game's songs keep their own names)
  inp.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); save.click(); } });
  const cancel = document.createElement("button"); cancel.id = "playercomposercancel"; cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => playerMenuClose());
  row.append(save);
  if (mine) { const fb = document.createElement("button"); fb.id = "playercomposerfile"; fb.textContent = path ? "Use the file's name" : "Use the files' names"; fb.addEventListener("click", () => done(playerComposerSet(g, path, null))); row.append(fb); }
  row.append(cancel);
  body.append(lab, inp, dl, hint, row);
  if (!softFocus(inp, true)) try { save.focus({preventScroll: true}); } catch (err) {} // a touch screen: no keyboard jumping up (chrome.js softFocus); selected: typing replaces the name
}
export function playerImportTap() { // ＋ Import: files, or a folder where one can be picked (a lone choice opens the picker at once)
  if (!folderPickable()) { $("fileinput").click(); return; }
  const t = document.createElement("div"); t.className = "psmenutitle"; t.textContent = "Import";
  playerMenuShow([t], [
    {label: "Import files…", icon: PICO.file, run: () => $("fileinput").click()}, // on the tap itself: a file picker needs the gesture
    {label: "Import a folder…", icon: PICO.folder, run: () => pickFolder()},
  ], "Import", $("playerimport"));
}
export const PLAYER_ADDED_SHOWN = 4; // JUST ADDED's rows: a folder of forty games must not push the Library off the screen
function renderLibrary(body) {
  const games = playerGames();
  if (S.player.libGame === PLAYER_MOST) { S.covers.pick = null; S.player.mark = null; renderMostPage(body, games); return; } // Library › Most played
  if (S.player.libGame === PLAYER_FAV) { S.covers.pick = null; S.player.mark = null; renderListPage(body, PLAYER_FAV, "library"); return; } // Library › Favorites
  const page = S.player.libGame ? games.find(g => g.id === S.player.libGame) : null;
  if (page && S.player.mark === page.id) { renderMarkPage(body, page); return; }
  if (page && S.covers.pick && S.covers.pick.id === page.id) { coverPickRender(body, page); return; } // Choose a cover… (./covers.js)
  if (S.covers.pick) S.covers.pick = null;
  if (S.player.mark) S.player.mark = null; // its game went, or another page opened
  if (page) { renderGamePage(body, page); return; }
  if (S.player.libGame) { S.player.libGame = null; playerPrefsSave(); } // a game that went (removed, replaced) leaves the list; saved only on a change (a list re-renders on every job change)
  S.player.libFocus = false;
  const search = document.createElement("input"); search.type = "search"; search.id = "playersearch"; search.placeholder = "Games, songs, composers"; search.value = S.player.search || ""; search.setAttribute("aria-label", "Search the library");
  search.addEventListener("input", () => { S.player.search = search.value; renderList(); body.scrollTop = 0; }); // typed deep in the list: the matches start at the top
  // the search field and the jump bar under it pin together at the top of the scroller (Josh #2331: with a big library
  // the search was only reached by scrolling all the way up); system headings pin under both (--psjump)
  const pin = document.createElement("div"); pin.className = "pspin"; pin.id = "playerpin";
  pin.appendChild(search);
  body.appendChild(pin);
  const seg = (label, opts, cur, set) => { // a two-way switch: A–Z | By system, List | Grid
    const g = document.createElement("div"); g.className = "seg2 pssort"; g.setAttribute("role", "group"); g.setAttribute("aria-label", label);
    for (const [text, val] of opts) {
      const b = document.createElement("button"); b.textContent = text;
      b.classList.toggle("on", cur === val); b.setAttribute("aria-pressed", String(cur === val));
      b.addEventListener("click", () => { set(val); for (const x of g.children) { const me = x === b; x.classList.toggle("on", me); x.setAttribute("aria-pressed", String(me)); } renderList(); });
      g.appendChild(b);
    }
    return g;
  };
  const sort = seg("Library order", [["A–Z", false], ["By system", true]], !!S.player.bySystem, playerSetBySystem);
  const viewDrawn = playerLibView(); // a window that turns keeps the view the lit button names, till he picks or opens the page again
  const view = seg("Library view", [["List", "list"], ["Grid", "grid"]], viewDrawn, playerSetLibView); view.classList.add("psview");
  // Fold all / Unfold all beside the order switch: By system only, and not while a search lists its matches
  const foldNow = {ids: [], all: false};
  const foldAll = document.createElement("button"); foldAll.id = "playerfoldall"; foldAll.className = "psfoldall"; foldAll.style.display = "none";
  foldAll.addEventListener("click", () => { if (foldNow.all) playerUnfoldAll(); else playerFoldAll(foldNow.ids); renderList(); });
  const most = document.createElement("button"); most.id = "playermost"; most.className = "psmostbtn"; most.innerHTML = pico(PICO.clock) + "<span>Most played</span>"; most.setAttribute("aria-label", "Most played: your games and songs by listening time");
  most.addEventListener("click", () => playerMostOpen());
  const favs = document.createElement("button"); favs.id = "playerfavs"; favs.className = "psmostbtn"; favs.innerHTML = pico(PICO.heart) + "<span>Favorites</span>"; favs.setAttribute("aria-label", "Favorites: the songs you hearted");
  favs.addEventListener("click", () => playerFavOpen());
  const sortRow = document.createElement("div"); sortRow.className = "pssortrow pstools"; sortRow.append(sort, view, most, favs, foldAll);
  body.appendChild(sortRow);
  // The jump bar (Josh, 2026-12-03: "I have to scroll so far up or down to find the next system"): a chip per system in
  // the list, pinned at the top of the scroller; the chip of the system in view is lit. Under it each system's heading
  // pins too (css, at --psjump = the bar's height), so its fold is always in reach.
  const jump = document.createElement("div"); jump.id = "playerjump"; jump.className = "psjump"; jump.setAttribute("role", "group"); jump.setAttribute("aria-label", "Jump to a system"); jump.style.display = "none";
  if (S.player.layout === "tablet") pin.appendChild(sortRow); // an iPad: search, order and view on one line of the head, the systems under it
  pin.appendChild(jump); // in the pinned block, under the search
  const chips = new Map(), jumpAt = {id: null, top: 0, lit: null};
  const pinH = () => S.player.layout === "tablet" && getComputedStyle(pin).position !== "sticky" ? 0 : pin.offsetHeight || 0; // a very short window lets the head scroll away (css/app.css)
  const pinLine = () => body.getBoundingClientRect().top + pinH();
  const natTop = id => sysMarks.get(id).getBoundingClientRect().top; // where the heading sits unpinned: an empty mark before it (a pinned heading reports the line it is held at)
  const headToLine = id => { body.scrollTop = Math.max(0, (body.scrollTop || 0) + natTop(id) - pinLine()); };
  const jumpSync = () => {
    const shown = jump.style.display !== "none";
    if (list.style.setProperty) list.style.setProperty("--psjump", pinH() + "px");
    if (!shown) return;
    const line = pinLine() + 1; let cur = null;
    for (const [id, h] of sysHeads) { if (cur === null || Math.min(natTop(id), h.getBoundingClientRect().top) <= line) cur = id; } // the mark too: jumpTo puts the mark on the line, and in Grid the heading sits a gap under it (NES tapped lit N64)
    if (jumpAt.id && chips.has(jumpAt.id) && Math.abs((body.scrollTop || 0) - jumpAt.top) < 2) cur = jumpAt.id; else jumpAt.id = null; // a last system too short to reach the line is still the one he picked
    for (const [id, c] of chips) { c.classList.toggle("on", id === cur); c.setAttribute("aria-current", String(id === cur)); }
    const c = chips.get(cur);
    if (c && jumpAt.lit !== cur) { // the lit chip stays in sight in a bar that scrolls sideways (never scrollIntoView: it moves the sheet)
      const l = c.offsetLeft || 0, r = l + (c.offsetWidth || 0);
      if (l < jump.scrollLeft) jump.scrollLeft = Math.max(0, l - 8); else if (r > jump.scrollLeft + jump.clientWidth) jump.scrollLeft = r - jump.clientWidth + 8;
    }
    jumpAt.lit = cur;
  };
  S.player.jumpSync = jumpSync;
  const jumpTo = id => {
    if (playerIsFolded(id)) { playerFoldToggle(id); renderList(); }
    const h = sysHeads.get(id); if (!h) return;
    headToLine(id); jumpAt.id = id; jumpAt.top = body.scrollTop || 0;
    jumpSync(); if (h.focus) h.focus({preventScroll: true}); // VoiceOver lands on the system it asked for
  };
  const live = jobsFind("capture", null, true);
  if (live) { const p = document.createElement("div"); p.className = "meta pstatus"; p.textContent = "⏳ importing " + live.title + " — tracks appear as they finish"; body.appendChild(p); }
  for (const j of playerStoppedImports()) {
    const p = document.createElement("div"); p.className = "row pstopped";
    const t = document.createElement("div"); t.className = "meta pstatus"; t.style.flex = "1"; t.textContent = playerStoppedLine(j);
    const ok = document.createElement("button"); ok.textContent = "OK"; ok.setAttribute("aria-label", "Dismiss this note"); ok.addEventListener("click", () => { playerStoppedDismiss(j.id); playerSheetRender(); });
    p.append(t, ok); body.appendChild(p);
  }
  if (S.impHeld && !S.impResumeCheck) { // a game the app closed in while reading its files: never read again by itself (capture.js impResumeHold)
    const p = document.createElement("div"); p.className = "row pstopped"; p.id = "pheld";
    const t = document.createElement("div"); t.className = "meta pstatus"; t.style.flex = "1"; t.textContent = impHeldLine(S.impHeld);
    const retry = document.createElement("button"); retry.id = "pheldretry"; retry.textContent = "Retry"; retry.setAttribute("aria-label", "Try importing " + S.impHeld.label + " again");
    retry.addEventListener("click", () => { impHeldRetry().catch(err => setInfo("⚠ the import could not start: " + err.message)); playerSheetRender(); });
    const ok = document.createElement("button"); ok.id = "pheldok"; ok.textContent = "OK"; ok.setAttribute("aria-label", "Dismiss this note");
    ok.addEventListener("click", () => { impHeldDismiss(); playerSheetRender(); });
    p.append(t, retry, ok); body.appendChild(p);
  }
  playerInboxLines(body);
  const list = document.createElement("div"); list.id = "playerlist"; body.appendChild(list);
  const cloudBox = document.createElement("div"); cloudBox.id = "playercloud"; body.appendChild(cloudBox); // games only in iCloud (Settings › iCloud): playerCloudPaint
  S.player.cloudBox = cloudBox;
  const byId = new Map(games.map(g => [g.id, g]));
  const gameRow = shown => {
    const g = byId.get(shown.id) || shown, mine = now => now.id === g.id ? now.state : ""; // the whole game, not a search's cut of it
    const row = document.createElement("div"); row.className = "psrow";
    playerMark(now => { row.className = "psrow" + (mine(now) ? " now" : ""); });
    if (g.id === S.player.libAt) atRow = atRow || row; // a game just added is listed twice: the one on top
    const main = document.createElement("button"); main.className = "psrowmain";
    const t = document.createElement("span"); t.className = "psrowtitle"; t.textContent = g.title;
    const tx = document.createElement("span"); tx.className = "psrowtx"; tx.append(t, metaLine(g, mine, "psrowmeta"));
    if (shown.creditAll) { const why = document.createElement("span"); why.className = "psrowmeta psrowwhy"; why.textContent = "Music by " + shown.creditAll; tx.appendChild(why); } // a search found the whole game by its composer
    main.append(coverEl(g), tx);
    const wasLong = playerLongPress(main, () => playerMenuOpen(g, main));
    main.addEventListener("click", e => { if (!wasLong(e)) playerGameOpen(g.id); });
    const more = document.createElement("button"); more.className = "psmore"; more.textContent = "…"; more.setAttribute("aria-label", "More for " + g.title);
    more.addEventListener("click", () => playerMenuOpen(g, more));
    row.append(main, more);
    list.appendChild(row);
    const q = (S.player.search || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (q && !playerSystemQuery(q)) for (const [title, path] of g.songs) { // a search's song hits, under their game: a tap plays
      const byCredit = !!shown.creditHits && shown.creditHits.has(path); // found by its composer: the name under it says why
      if (!title.toLowerCase().includes(q) && !byCredit) continue;
      const i = g.songs.findIndex(([, p]) => p === path);
      const [sub, spoken] = playerSongSub(byCredit ? shown.creditOf[path] : "", "");
      const r = psSongRow("", title, sub, null, path, (g.tagged || []).includes(path), spoken);
      r.classList.add("pshit");
      playerHoldable(r, g, path, () => playerQueueStart(g.songs, i));
      list.appendChild(psSongLine(r, g, path, title));
    }
    if (q && !playerSystemQuery(q)) for (const [title, path] of g.effects || []) { // an effect a search finds: tagged, and a tap plays it alone
      if (!title.toLowerCase().includes(q)) continue;
      list.appendChild(psSongRow("", title, "", () => playerQueueStart([[title, path]], 0), path, true)).classList.add("pshit");
    }
  };
  const renderList = () => {
    list.innerHTML = ""; atRow = null; sysHeads.clear(); sysMarks.clear(); foldAll.style.display = "none";
    jump.innerHTML = ""; chips.clear(); jump.style.display = "none"; jumpAt.lit = null;
    const q = (S.player.search || "").trim();
    list.classList.toggle("psgrid", (["list", "grid"].includes(S.player.libView) ? S.player.libView : viewDrawn) === "grid" && !(q && !playerSystemQuery(q.toLowerCase().replace(/\s+/g, " ")))); // a text search lists rows: its song hits sit under their game
    sortRow.style.display = q ? "none" : ""; // a search: its matches right under the field (review #2331: at 320 the order and view rows left room for one result)
    try { renderRows(); } finally { jumpSync(); playerCloudPaint(); }
  };
  const renderRows = () => {
    const shown = playerFilter(games, S.player.search);
    if (!games.length) { list.appendChild(playerEmpty("Nothing here yet — ＋ Import takes " + FORMATS)); return; }
    if (!shown.length) { list.appendChild(playerEmpty(sysWord("list.nomatch"), "No match for “" + S.player.search.trim() + "”. Try part of a game, song or composer’s name.")); return; }
    const recent = recentSongs().map(r => r && r.key).filter(p => p && gameOfPath(games, p)).slice(0, 5); // rows are {key, …}: compared as objects, Recent never showed
    // what he brought in last stands on top until something newer comes; it is in its own place below as well
    const added = S.player.search ? [] : ((S.player.added && S.player.added.ids) || []).map(id => byId.get(id)).filter(Boolean);
    if (added.length) {
      const h = head(added.length > PLAYER_ADDED_SHOWN ? "JUST ADDED · " + added.length + " GAMES" : "JUST ADDED"); h.id = "playeradded"; list.appendChild(h);
      for (const g of added.slice(0, PLAYER_ADDED_SHOWN)) gameRow(g);
      if (!recent.length && !S.player.bySystem) list.appendChild(head("ALL GAMES"));
    }
    if (!S.player.search && recent.length) {
      list.appendChild(head("RECENT"));
      for (const p of recent) { // an effect plays in its effects
        const g = gameOfPath(games, p), t = songTitleOf(p);
        const phone = S.player.layout === "phone" || S.player.layout === "strip"; // a phone: whose song it is, where a small grey ▶ said nothing
        const r = psSongRow(phone ? coverEl(g) : "▶", t, g.title, null, null); r.classList.add("psrecent");
        playerHoldable(r, g, p, () => { const l = playerListOf(g, p); playerQueueStart(l, l.findIndex(([, x]) => x === p)); });
        list.appendChild(psSongLine(r, g, p, t));
      }
    }
    if (!S.player.bySystem) { for (const g of shown) gameRow(g); return; }
    const groups = playerBySystem(shown), searching = !!(S.player.search || "").trim();
    if (!searching) {
      foldNow.ids = groups.map(grp => grp.id); foldNow.all = foldNow.ids.every(playerIsFolded);
      foldAll.textContent = foldNow.all ? "Unfold all" : "Fold all"; foldAll.style.display = "";
      if (groups.length > 1) jump.style.display = "";
      for (const grp of groups) {
        const id = grp.id, c = document.createElement("button"); c.className = "psjumpchip"; c.textContent = grp.chip; c.setAttribute("aria-label", "Jump to " + grp.label);
        c.addEventListener("click", () => jumpTo(id));
        chips.set(id, c); jump.appendChild(c);
      }
    }
    for (const grp of groups) { // a heading per system; a tap folds its games away (the chevron is css, off aria-expanded)
      const text = grp.label + " · " + grp.games.length + " " + grp.unit + (grp.games.length === 1 ? "" : "s");
      if (searching) { const h = head(text); h.classList.add("pssys"); list.appendChild(h); for (const g of grp.games) gameRow(g); continue; } // a search's matches are never folded away
      const id = grp.id, folded = playerIsFolded(id);
      const h = document.createElement("button"); h.className = "pshead pssys"; h.textContent = text; h.setAttribute("aria-expanded", String(!folded));
      h.addEventListener("click", () => { // the list is rebuilt: a heading folded from deep in its games comes back to the line with the next system under it, and focus (VoiceOver's too) stays on it
        playerFoldToggle(id); renderList();
        const again = sysHeads.get(id); if (!again) return;
        if (natTop(id) < pinLine()) headToLine(id);
        jumpSync(); if (again.focus) again.focus({preventScroll: true});
      });
      const mark = document.createElement("div"); mark.className = "pssysmark"; sysMarks.set(id, mark);
      sysHeads.set(id, h); list.append(mark, h);
      if (!folded) for (const g of grp.games) gameRow(g);
    }
  };
  let atRow = null;
  const sysHeads = new Map(), sysMarks = new Map();
  const focus = S.player.libAtFocus; S.player.libAtFocus = false;
  if (focus) playerUnfoldPlaying(games); // arriving at the list (sheet open, ‹ Library, the Library tab): the playing game's row can be seen
  renderList();
  requestAnimationFrame(() => { if (S.player.jumpSync === jumpSync) jumpSync(); }); // the bar's height is known once the sheet is laid out
  // back from a game page, or the list opening: its row in view, lit for a moment. Two frames late: the sheet's
  // layout must exist first (wm.js zeroes .sheet's scroll on open — not #playerbody's, which is the scroller here)
  if (focus && atRow && !S.player.search) {
    const row = atRow;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!body.contains(row) || !$("playersheet").classList.contains("on")) return; // closed or redrawn since
      playerScrollCentre(body, row);
      row.classList.add("psflash");
      setTimeout(() => row.classList.remove("psflash"), 1200);
    }));
  }
}
// Games only in iCloud (player/cloud.js, icloud-sync slice 3): under the Library's own games, a section of cloud rows —
// the drawn cover, the title, a grey line (system · songs · size) and what a tap does or what is happening ("Download ·
// 1.5 MB", "Waiting for iCloud…", "Removed from this iPhone — tap to bring it back"). A tap asks the shell for that game;
// it comes in by itself and lists above as any import. Only this section is redrawn as a download moves (cloud.js).
export function playerCloudPaint() {
  const box = S.player.cloudBox;
  if (!box) return;
  box.innerHTML = "";
  const rows = cloudRowsShown(S.player.search);
  if (!rows.length) return;
  box.appendChild(head("IN ICLOUD · not on this " + playerDeviceWord() + " yet"));
  const dev = playerDeviceWord(), st = S.cloud.status || {};
  for (const r of rows) {
    const row = document.createElement("div"); row.className = "psrow pscloudrow"; row.dataset.st = r.state || r.plan;
    const main = document.createElement("button"); main.className = "psrowmain";
    const t = document.createElement("span"); t.className = "psrowtitle"; t.textContent = r.title;
    const line = cloudRowLine(r, dev, st);
    const m = document.createElement("span"); m.className = "psrowmeta"; m.textContent = "☁ " + line.what;
    const d = document.createElement("span"); d.className = "psrowmeta pscloudact"; d.textContent = line.doing;
    const tx = document.createElement("span"); tx.className = "psrowtx"; tx.append(t, m, d);
    main.append(coverEl({title: r.title, system: cloudSystemLabel(r.system)}), tx);
    main.setAttribute("aria-label", r.title + ", in iCloud. " + line.doing);
    main.addEventListener("click", () => cloudRowTap(r));
    row.appendChild(main);
    box.appendChild(row);
  }
}
// the game's own page, in place of the list: ‹ Library · "…", the full title, Play and Shuffle in words, its songs —
// a tap on one plays it with the rest of the game after it. Two columns on an iPad (css/app.css).
// two columns (iPad): the left one sticks while the songs scroll, unless it is taller than the page you can see: then
// (64 px of slack: a column a little over still sticks, Play stays in reach) its cover and Play could never be scrolled to, so it scrolls with the songs (Huge text, #1173)
function psGameFit(body, pg, side, bar) {
  if (!pg.isConnected) return;
  pg.classList.remove("psgametall"); pg.style.removeProperty("--pscoverfit");
  const over = () => side.offsetHeight + bar.offsetHeight + 12 - body.clientHeight;
  const cover = side.querySelector(".psgamecover");
  // a column a little over: the cover (down to 160 px) gives up that much height, so the whole column shows on first view (it stuck with its cover's bottom edge cut off)
  if (cover && getComputedStyle(side).position === "sticky" && over() > 0) {
    const h = Math.floor(cover.getBoundingClientRect().height - over());
    if (h >= 160) pg.style.setProperty("--pscoverfit", h + "px");
  }
  if (getComputedStyle(side).position !== "relative" && over() > 64) pg.classList.add("psgametall");
}
// the page is measured again whenever the scroller's height changes: the sheet settles a moment after the game page opens (the strip under it appears, the window turns), and a fit measured before that left the cover's bottom edge cut off
const psGameWatch = (() => { // one observer on the scroller, however many game pages open
  let watched = null;
  return body => {
    if (watched === body || typeof ResizeObserver === "undefined") return;
    watched = body;
    new ResizeObserver(() => { const pg = document.querySelector(".psgamepage"); if (pg) psGameFit(body, pg, pg.querySelector(".psgameside"), pg.parentNode.querySelector(".psgamebar")); }).observe(body);
  };
})();
export function playerFolderTitle(dir) { const g = playerGames().find(x => x.local && x.folder === dir); return g ? g.title : playerDisplayTitle(dir.split("/").pop()); }
// the game page's line about the test of its import: what is wrong with it, or how a test he asked for goes (Test this album)
export function playerCheckPaint() {
  const c = S.player.checkLine; if (!c) return;
  for (const [el, text] of [[c.el, impCheckSay(c.dir)], [c.sub, impCheckLine(c.dir)], [c.read, impReadSay(c.dir)]]) { if (el.textContent !== text) el.textContent = text; el.style.display = text || el.classList.contains("room") ? "" : "none"; }
}
function renderGamePage(body, g) {
  const bar = document.createElement("div"); bar.className = "psgamebar";
  const back = document.createElement("button"); back.className = "psback"; back.id = "playerback"; back.setAttribute("aria-label", "Back to Library");
  const toMost = S.player.libFrom === PLAYER_MOST;
  back.innerHTML = '<span aria-hidden="true">‹</span> ' + (toMost ? "Most played" : "Library"); if (toMost) back.setAttribute("aria-label", "Back to Most played");
  back.addEventListener("click", playerGameBack);
  const more = document.createElement("button"); more.className = "psmore"; more.textContent = "…"; more.setAttribute("aria-label", "More for " + g.title);
  more.addEventListener("click", () => playerMenuOpen(g, more));
  bar.append(back, more);
  const pg = document.createElement("div"); pg.className = "psgamepage";
  const side = document.createElement("div"); side.className = "psgameside";
  const t = document.createElement("h3"); t.className = "psgamename"; t.id = "playergamename"; t.textContent = g.title;
  const all = new Set(g.songs.concat(g.effects || []).map(([, p]) => p));
  const acts = document.createElement("div"); acts.className = "psgameacts";
  const pb = document.createElement("button"); pb.className = "primary"; pb.innerHTML = pico(PICO.play) + "<span>Play</span>"; pb.setAttribute("aria-label", "Play " + g.title);
  pb.addEventListener("click", () => playerQueueStart(g.songs, 0));
  const sb = document.createElement("button"); sb.innerHTML = pico(PICO.shuffle) + "<span>Shuffle</span>"; sb.setAttribute("aria-label", "Shuffle " + g.title);
  sb.addEventListener("click", () => playerShuffleGame(g));
  if (g.songs.length) acts.append(pb, sb); // a game that is all sound effects has nothing for Play or Shuffle to play
  const credit = document.createElement("span"); credit.className = "psgamecredit"; credit.id = "playergamecredit"; credit.setAttribute("data-game", g.id);
  S.player.creditLine = credit;
  const creditE = playerCreditEntry(g); // null while the file is read: hidden until it lands, so nothing jumps for a game with none
  playerCreditShow(credit, playerCreditPageText(g, creditE));
  const creditLines = playerSongCreditLines(g, creditE); // a mixed album: a song not by its main credit names its own
  S.player.creditRows = {id: g.id, rows: []};
  const heard = listenOf(g.all.map(([, p]) => p));
  const listen = document.createElement("span"); listen.className = "psgamelisten"; listen.id = "playergamelisten"; // ./listen.js: absent until something was heard
  if (heard.sec > 0) listen.textContent = playerListenGameLine(heard); else listen.style.display = "none";
  const noFile = document.createElement("span"); noFile.className = "psgamelisten"; // import/read-again.js found no game file for it
  if (g.local && S.player.noFile && S.player.noFile.has(g.folder)) noFile.textContent = "Import this game again to get all of its songs."; else noFile.style.display = "none";
  const check = document.createElement("span"); check.className = "psgamecheck wrong"; check.id = "playergamecheck"; check.setAttribute("role", "status"); const checkSub = document.createElement("span"); checkSub.className = "psgamecheck"; checkSub.id = "playergametest"; checkSub.setAttribute("role", "status"); const read = document.createElement("span"); read.className = "psgamecheck"; read.id = "playergameread"; read.setAttribute("role", "status"); if (g.local && impReadRoom(g.folder)) read.classList.add("room"); S.player.checkLine = {el: check, sub: checkSub, read, dir: g.local ? g.folder : ""}; // import/import-check.js: what the test of this import found; hidden for a good album
  if (g.local) levelAheadWant(g.folder); // its songs are measured before he plays them (import/level-ahead.js)
  if (g.local) impReadWant(g.folder); // songs an older reader read wrong: this game's come next (import/read-again.js)
  playerCheckPaint();
  side.append(coverStripEl(g), t, metaLine(g, now => all.has(now.path) ? now.state : "", "psgamemeta", true), credit, listen, noFile, read, check, checkSub, ...[findLandedLine(g)].filter(Boolean), acts); // its covers: every region's box, swiped; a tap opens it full screen (covers.js, to-do #408)
  coverAltsOpen(g);
  const songs = document.createElement("div"); songs.className = "pssongs"; songs.setAttribute("role", "list");
  let nowRow = null;
  const tagged = new Set(g.tagged || []);
  const ranked = heard.sec > 0 && S.player.songSort === "most";
  if (heard.sec > 0) { // Game order | Most played: how the songs are listed (a tap still lines up the game in its order)
    const sw = document.createElement("div"); sw.className = "seg2 pssongsort"; sw.id = "playersongsort"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Song order on this page");
    for (const [label, val] of [[g.ordered && S.albumOrderPref === "az" ? "A–Z" : "Game order", "game"], ["Most played", "most"]]) { // the order in force (review R5)
      const b = document.createElement("button"); b.textContent = label; const on = (ranked ? "most" : "game") === val;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      b.addEventListener("click", () => { if (S.player.songSort !== val) { S.player.songSort = val; playerSheetRender(); } });
      sw.appendChild(b);
    }
    songs.appendChild(sw);
  }
  (ranked ? listenRanked(g.songs) : g.songs).forEach(([title, path], n) => {
    const on = path === S.currentPath, i = ranked ? g.songs.findIndex(([, p]) => p === path) : n;
    const listen = listenLine(listenRow(path));
    const [sub, spoken] = playerSongSub(creditLines[path], listen);
    const r = psSongRow(String(n + 1), title, sub, null, path, tagged.has(path), spoken);
    S.player.creditRows.rows.push({path, row: r, listen});
    playerHoldable(r, g, path, () => playerQueueStart(g.songs, i));
    if (on) nowRow = r;
    songs.appendChild(psSongLine(r, g, path, title));
  });
  if (g.effects && g.effects.length) { // the game's sound effects (Josh #1629, #1630): folded at the end, a queue of their own —
    // Play, Shuffle and Next never reach them (playerGames splits them out of g.songs)
    const fxh = document.createElement("button"); fxh.className = "pseffectshead"; fxh.id = "playerfxhead";
    const h1 = document.createElement("span"); h1.className = "psfxh1"; h1.textContent = "Sound effects · " + g.effects.length;
    const h2 = document.createElement("span"); h2.className = "psfxh2"; h2.textContent = "Skipped by Play, Next and Shuffle";
    const chev = document.createElement("span"); chev.className = "psfxchev"; chev.setAttribute("aria-hidden", "true");
    fxh.append(h1, h2, chev);
    fxh.setAttribute("aria-label", "Sound effects, " + g.effects.length + ", skipped by Play, Next and Shuffle");
    const fx = document.createElement("div"); fx.className = "pseffects"; fx.setAttribute("role", "list");
    const fxOpen = open => { fx.style.display = open ? "" : "none"; fxh.setAttribute("aria-expanded", String(open)); chev.textContent = open ? "⌃" : "⌄"; };
    let open = S.player.fxOpen === g.id; // kept across a redraw (an import's job change folded it under the finger)
    g.effects.forEach(([title, path], i) => {
      const on = path === S.currentPath;
      const row = document.createElement("div"); row.className = "psfxrow";
      const r = psSongRow("", title, [playerFxReason(g, path), listenLine(listenRow(path))].filter(Boolean).join(" · "), null, path);
      playerHoldable(r, g, path, () => playerQueueStart(g.effects, i)); // a tapped effect plays: Next walks the effects and stops at the last
      row.appendChild(r);
      if (g.local) { // hiding real music is the worse mistake: its fix is on screen where it is seen (plan §3.4)
        const up = document.createElement("button"); up.className = "psfxmove"; up.innerHTML = pico(PICO.up) + "<span>Song</span>"; up.setAttribute("aria-label", "Move " + title + " to songs");
        up.addEventListener("click", () => playerMoveTrack(g, path, false));
        row.appendChild(up);
      }
      if (on) { nowRow = r; open = true; }
      fx.appendChild(row);
    });
    fxOpen(open);
    fxh.addEventListener("click", () => { const o = fx.style.display === "none"; S.player.fxOpen = o ? g.id : null; fxOpen(o); });
    songs.append(fxh, fx);
  }
  pg.append(side, songs);
  body.append(bar, pg);
  requestAnimationFrame(() => { psGameFit(body, pg, side, bar); psGameWatch(body); });
  // the playing song in view, two frames late (Josh #1454): layout must have the page before the row can be centred
  // (wm.js's open observer zeroes .sheet's scroll, not #playerbody's — the body is the scroller since #1621)
  const focus = S.player.libFocus; S.player.libFocus = false;
  if (focus && nowRow) requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!body.contains(songs) || !$("playersheet").classList.contains("on")) return; // closed or redrawn since
    playerScrollCentre(body, nowRow);
  }));
}
// ---- Favorites (retro-player#14): Library › Favorites, and the Playlists tab's first row — the same page
export const PLAYER_FAV = "fav"; // S.player.libGame while Library › Favorites is open (reopens after a relaunch, as Most played does)
export function playerFavOpen() { S.player.libGame = PLAYER_FAV; S.player.libFrom = null; playerPrefsSave(); playerSheetOpen("library"); } // the Library's Favorites button
function playerListNote(text) { const p = document.createElement("p"); p.className = "pslistnote"; p.textContent = text; return p; } // a grey sentence in the sans meta style
// a list with nothing in it: a sentence on an iPad's page, where a small heading in a corner reads as a mistake
function playerEmpty(text, wide) { if (S.player.layout !== "tablet") return head(text); const p = playerListNote(wide || text); p.classList.add("psempty"); return p; }
function plural(n, one) { return n + " " + one + (n === 1 ? "" : "s"); }
// Favorites or a playlist ("fav" or its id), from the Library or the Playlists tab (back: where ‹ goes). Rows in the
// list's order: number, title, its game under it, heart, "…"; a tap plays from that song, the rest of the list after it.
function renderListPage(body, id, back) {
  const fav = id === PLAYER_FAV, l = fav ? null : listById(id), dev = playerDeviceWord();
  const bar = document.createElement("div"); bar.className = "psgamebar";
  const bk = document.createElement("button"); bk.className = "psback"; bk.id = "playerback";
  const to = back === "playlists" ? "Playlists" : "Library";
  bk.innerHTML = '<span aria-hidden="true">‹</span> ' + to; bk.setAttribute("aria-label", "Back to " + to);
  bk.addEventListener("click", back === "playlists" ? () => { playerPlOpenSet(null); playerSheetRender(); } : playerGameBack);
  bar.appendChild(bk);
  if (l) { const more = document.createElement("button"); more.className = "psmore"; more.id = "playerlistmore"; more.textContent = "…"; more.setAttribute("aria-label", "More for " + l.name); more.addEventListener("click", () => playerListMenu(l, more, true)); bar.appendChild(more); }
  const t = document.createElement("h3"); t.className = "psgamename pslistname"; t.id = "playerlistname"; t.textContent = fav ? "Favorites" : l ? l.name : ""; // his words: text only
  body.append(bar, t);
  if (!listsLoaded() || (!fav && !l)) { body.appendChild(head("Loading…")); return; } // never the empty line over a store not read yet
  const paths = fav ? listsFavPaths() : l.songs.slice();
  const shown = listsResolve(playerAllGames(), paths), hidden = paths.length - shown.length;
  const meta = document.createElement("p"); meta.className = "pslistnote pslistmeta"; meta.id = "playerlistmeta";
  const games = new Set(shown.map(x => x.g.id)).size;
  meta.textContent = fav ? plural(shown.length, "song") + " · kept on this " + dev : plural(shown.length, "song") + (shown.length ? " · " + plural(games, "game") : "");
  body.appendChild(meta);
  if (shown.length) {
    const acts = document.createElement("div"); acts.className = "psgameacts pslistacts";
    const pb = document.createElement("button"); pb.className = "primary"; pb.id = "playerlistplay"; pb.innerHTML = pico(PICO.play) + "<span>Play</span>"; pb.setAttribute("aria-label", "Play " + t.textContent);
    pb.addEventListener("click", () => playerPlayList(id, 0));
    const sb = document.createElement("button"); sb.id = "playerlistshuffle"; sb.innerHTML = pico(PICO.shuffle) + "<span>Shuffle</span>"; sb.setAttribute("aria-label", "Shuffle " + t.textContent);
    sb.addEventListener("click", () => playerPlayList(id, 0, true));
    acts.append(pb, sb);
    if (l) { // Edit ⇄ Done (the Mark sound effects page's pattern): reorder and remove in place
      const eb = document.createElement("button"); eb.id = "playerlistedit"; eb.innerHTML = pico(S.player.plEdit ? PICO.mark : PICO.pencil) + "<span>" + (S.player.plEdit ? "Done" : "Edit") + "</span>";
      eb.setAttribute("aria-label", S.player.plEdit ? "Done editing " + l.name : "Edit " + l.name + ": order and remove songs");
      eb.addEventListener("click", () => { S.player.plEdit = !S.player.plEdit; playerSheetRender(); playerFocusId("playerlistedit"); }); // focus stays on the button that now says the other word
      acts.classList.add("three"); acts.appendChild(eb);
    }
    body.appendChild(acts);
  }
  if (!l || !shown.length) S.player.plEdit = false;
  if (hidden) { const h = document.createElement("p"); h.className = "pslistnote"; h.id = "playerlisthidden"; h.textContent = (hidden === 1 ? "1 song is" : hidden + " songs are") + " not on this " + dev + ". " + (hidden === 1 ? "It returns" : "They return") + " when " + (hidden === 1 ? "its" : "their") + " game is imported again."; body.appendChild(h); }
  if (!shown.length) { body.appendChild(playerListNote(fav ? "No favorites yet. Tap the heart on a song." : "No songs yet. Press and hold a song, or tap its …, then Add to playlist.")); return; }
  const list = document.createElement("div"); list.className = "pssongs"; list.id = "playerlistsongs"; list.setAttribute("role", "list");
  if (l && S.player.plEdit) { renderListEdit(body, list, l, shown); return; }
  shown.forEach((x, i) => {
    const r = psSongRow(String(i + 1), x.title, x.g.title, null, x.path);
    playerHoldable(r, x.g, x.path, () => { // by path at the tap: the list may have changed since this draw
      const at = (playerSrcSongs(playerSrcOf(id)) || []).findIndex(([, p]) => p === x.path);
      if (at >= 0) playerPlayList(id, at); else playerSheetRender();
    }, fav ? null : {listId: id});
    list.appendChild(psSongLine(r, x.g, x.path, x.title, fav ? null : {listId: id}));
  });
  body.appendChild(list);
}
// ---- the Playlists tab (retro-player#14): New playlist, Favorites first, then the playlists A–Z with their song counts
// (songs in the Library now; one not here is not counted). The open page (S.player.plOpen) reopens after a relaunch.
export function playerListCount(id) { const s = playerSrcSongs(playerSrcOf(id)); return s ? s.length : 0; }
function renderPlaylists(body) {
  const open = S.player.plOpen;
  if (open && (open === PLAYER_FAV || listById(open) || !listsLoaded())) { renderListPage(body, open, "playlists"); return; }
  if (open) playerPlOpenSet(null); // a playlist that went
  const top = document.createElement("div"); top.className = "pssortrow pstools psplbar";
  const note = document.createElement("span"); note.className = "pslistnote"; note.textContent = "Kept on this " + playerDeviceWord();
  const nb = document.createElement("button"); nb.id = "playerplnew"; nb.className = "psmostbtn"; nb.innerHTML = pico(PICO.plus) + "<span>New playlist</span>";
  nb.addEventListener("click", () => playerListNameOpen({}, nb));
  top.append(note, nb);
  body.appendChild(top);
  if (!listsLoaded()) { body.appendChild(head("Loading…")); return; }
  const list = document.createElement("div"); list.id = "playerpllist"; body.appendChild(list);
  const row = (id, name, icon) => {
    const r = document.createElement("div"); r.className = "psrow psplrow";
    const main = document.createElement("button"); main.className = "psrowmain";
    const ic = document.createElement("span"); ic.className = "psplicon"; ic.setAttribute("aria-hidden", "true"); ic.innerHTML = pico(icon);
    const t = document.createElement("span"); t.className = "psrowtitle"; t.textContent = name; // his words: text only
    const n = playerListCount(id);
    const m = document.createElement("span"); m.className = "psrowmeta"; m.textContent = plural(n, "song");
    const tx = document.createElement("span"); tx.className = "psrowtx"; tx.append(t, m);
    main.append(ic, tx);
    main.setAttribute("aria-label", name + ", " + plural(n, "song"));
    main.addEventListener("click", () => { playerPlOpenSet(id); playerSheetRender(); const b = $("playerbody"); if (b) b.scrollTop = 0; });
    r.appendChild(main);
    if (id !== PLAYER_FAV) {
      const more = document.createElement("button"); more.className = "psmore"; more.textContent = "…"; more.setAttribute("aria-label", "More for " + name);
      more.addEventListener("click", () => playerListMenu(listById(id), more));
      r.appendChild(more);
    }
    list.appendChild(r);
  };
  row(PLAYER_FAV, "Favorites", PICO.heart);
  const all = listsSorted();
  for (const l of all) row(l.id, l.name, PICO.mark);
  if (!all.length) body.appendChild(playerListNote("No playlists yet. Press and hold a song, or tap its …, then Add to playlist."));
}
export function playerPlaylistsOpen(id) { playerPlOpenSet(id || null); playerSheetOpen("playlists"); } // the tab, or one playlist's page ("fav" = Favorites)
// a playlist's "…": on the tab Play, Shuffle, Rename…, Delete playlist…; on its page (Play and Shuffle are buttons
// there) Rename… and Delete playlist…. The Delete line is plain: red only on the question's answer
export function playerListMenuItems(l, onPage) {
  const items = onPage ? [] : [
    {label: "Play", icon: PICO.play, run: () => playerPlayList(l.id, 0)},
    {label: "Shuffle", icon: PICO.shuffle, run: () => playerPlayList(l.id, 0, true)},
  ];
  items.push({label: "Rename…", icon: PICO.pencil, run: from => playerListNameOpen({id: l.id}, from)},
    {label: "Delete playlist…", icon: PICO.trash, run: () => playerListDeleteAsk(l)});
  return items;
}
export function playerListMenu(l, from, onPage) {
  if (!l) return;
  const t = document.createElement("div"); t.className = "psmenutitle"; t.textContent = l.name;
  const m = document.createElement("span"); m.className = "psmenumeta"; m.textContent = plural(playerListCount(l.id), "song");
  playerMenuShow([t, m], playerListMenuItems(l, onPage), "More for " + l.name, from);
}
// asked in an in-app sheet (title and body by textContent); the list goes, never a song
export function playerListDeleteAsk(l) {
  const n = playerListCount(l.id);
  return appConfirm("Delete " + l.name + "?", (n === 1 ? "Its 1 song stays" : "Its " + n + " songs stay") + " in your Library; only the playlist is deleted from this " + playerDeviceWord() + ".", "Delete playlist", "Keep", {cancelFirst: true, danger: true}).then(ok => {
    if (!ok) return false;
    playerListDelete(l.id);
    playerSheetRender(); playerBar();
    return true;
  });
}
function playerFocusId(id) { // after a redraw: focus back on the control that was used (found again by id in the new page)
  const find = el => { if (!el) return null; if (el.id === id) return el; for (const c of el.children || []) { const f = find(c); if (f) return f; } return null; };
  const el = find($("playerbody"));
  if (el && typeof el.focus === "function") try { el.focus({preventScroll: true}); } catch (err) {}
}
// a visible row moved to another visible row's place (the hidden entries keep theirs): the store's own indices
export function playerListMove(id, path, toPath) {
  const l = listById(id);
  if (!l || path === toPath) return false;
  return playerListReorder(id, l.songs.indexOf(path), l.songs.indexOf(toPath));
}
// Edit mode (AC3): per row a grip (drag it; or focus it and press ↑ / ↓), the title and game, Move up, Move down
// (disabled at the ends) and Remove. Every move is said in a polite live line ("Town, 3 of 8") and focus stays on it.
function renderListEdit(body, list, l, shown) {
  const live = document.createElement("p"); live.className = "pslistnote"; live.id = "playerlistlive"; live.setAttribute("aria-live", "polite");
  live.textContent = S.player.plSaid || "Drag a song by its handle, or use the arrows. Remove takes it out of this playlist only."; S.player.plSaid = "";
  body.append(live, list);
  const n = shown.length, rows = [];
  const moved = (x, to, which) => { // which: the control to focus after the redraw
    if (!playerListMove(l.id, x.path, shown[to].path)) return;
    S.player.plSaid = x.title + " moved to " + (to + 1) + " of " + n;
    playerSheetRender();
    playerFocusId(which + "-" + to);
  };
  shown.forEach((x, i) => {
    const row = document.createElement("div"); row.className = "psfxrow pseditrow"; row.setAttribute("role", "listitem");
    const grip = document.createElement("button"); grip.type = "button"; grip.className = "psgrip"; grip.id = "plgrip-" + i; grip.innerHTML = pico(PICO.grip);
    grip.setAttribute("aria-label", "Move " + x.title + ", " + (i + 1) + " of " + n + ". Drag, or press the up and down arrows");
    grip.addEventListener("keydown", e => {
      const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
      if (to < 0 || to >= n) return;
      e.preventDefault(); e.stopPropagation(); // the roll's own arrows move its cursor
      moved(x, to, "plgrip");
    });
    const tx = document.createElement("div"); tx.className = "psedittx";
    const tt = document.createElement("span"); tt.className = "pssongtitle"; tt.textContent = x.title;
    const tg = document.createElement("span"); tg.className = "pssongsub"; tg.textContent = x.g.title;
    tx.append(tt, tg);
    const btns = document.createElement("div"); btns.className = "pseditbtns";
    const mk = (cls, icon, label, dis, run) => { const b = document.createElement("button"); b.type = "button"; b.className = "pseditbtn " + cls; b.id = cls + "-" + i; b.innerHTML = pico(icon); b.setAttribute("aria-label", label); b.disabled = dis; b.addEventListener("click", run); return b; };
    const up = mk("plup", PICO.up, "Move " + x.title + " up", i === 0, () => moved(x, i - 1, "plup"));
    const down = mk("pldown", PICO.down, "Move " + x.title + " down", i === n - 1, () => moved(x, i + 1, "pldown"));
    const rm = mk("plrm", PICO.trash, "Remove " + x.title + " from this playlist", false, () => {
      playerListRemove(l.id, x.path, true);
      S.player.plSaid = "Removed " + x.title + " from " + l.name + ". It is still in your Library.";
      playerSheetRender();
      playerFocusId(i < n - 1 ? "plrm-" + i : i > 0 ? "plrm-" + (i - 1) : "playerlistedit");
    });
    btns.append(up, down, rm);
    row.append(grip, tx, btns);
    list.appendChild(row);
    rows.push(row);
    playerListDrag(grip, row, rows, i, body, to => { if (to !== i) moved(x, to, "plgrip"); });
  });
}
// The grip's drag (pointer events on the grip only, never the row: the page still scrolls under a finger elsewhere).
// The row follows the finger, the rows it passes slide aside to show where it lands, the page scrolls by itself near
// its top and bottom edges; Escape or a cancelled touch puts it back. Positions are the page's (scroll included), so a
// scroll during the drag keeps the sums right; where it lands is listDropIndex's.
export const PLAYER_DRAG_EDGE = 48, PLAYER_DRAG_STEP = 12;
function playerListDrag(grip, row, rows, from, body, drop) {
  let d = null;
  const end = (commit) => {
    if (!d) return;
    const to = d.to;
    for (const r of rows) { r.style.transform = ""; r.classList.remove("psdragging", "psshift"); }
    if (d.raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(d.raf);
    document.removeEventListener("keydown", d.esc, true);
    d = null; S.player.plDrag = false;
    if (commit) drop(to);
  };
  const place = () => {
    const dy = d.y - d.y0 + ((body.scrollTop || 0) - d.s0);
    row.style.transform = "translateY(" + dy + "px)";
    d.to = listDropIndex(d.tops, d.hs, d.c0 + dy, from);
    const h = d.hs[from];
    rows.forEach((r, k) => { if (k === from) return; const shift = from < d.to && k > from && k <= d.to ? -h : from > d.to && k >= d.to && k < from ? h : 0; r.style.transform = shift ? "translateY(" + shift + "px)" : ""; });
  };
  // the page scrolls by itself while the finger waits near an edge it moved toward: the bottom only below where the
  // press started, the top only above it. A short scroller (iPad landscape shows ~2 rows) puts a grip inside an edge
  // zone at the press; scrolling then carried the rows away under a finger moving the other way (UI review 2)
  const tick = () => {
    if (!d) return;
    const b = body.getBoundingClientRect();
    const step = d.y < d.y0 && d.y < b.top + PLAYER_DRAG_EDGE ? -PLAYER_DRAG_STEP : d.y > d.y0 && d.y > b.top + b.height - PLAYER_DRAG_EDGE ? PLAYER_DRAG_STEP : 0;
    if (step) { const was = body.scrollTop || 0; body.scrollTop = Math.max(0, was + step); if (body.scrollTop !== was) place(); }
    d.raf = requestAnimationFrame(tick);
  };
  grip.addEventListener("pointerdown", e => {
    if (e.button || d) return;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    const s0 = body.scrollTop || 0;
    const tops = rows.map(r => r.getBoundingClientRect().top + s0), hs = rows.map(r => r.getBoundingClientRect().height);
    d = {id: e.pointerId, y0: e.clientY, y: e.clientY, s0, tops, hs, c0: tops[from] + hs[from] / 2, to: from, raf: 0,
      esc: ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } }};
    S.player.plDrag = true;
    document.addEventListener("keydown", d.esc, true);
    row.classList.add("psdragging");
    for (const r of rows) if (r !== row) r.classList.add("psshift");
    d.raf = requestAnimationFrame(tick);
  });
  grip.addEventListener("pointermove", e => { if (!d || d.id !== e.pointerId) return; d.y = e.clientY; place(); });
  grip.addEventListener("pointerup", e => { if (d && d.id === e.pointerId) end(true); });
  grip.addEventListener("pointercancel", e => { if (d && d.id === e.pointerId) end(false); });
}
// Add to playlist…: a tick per playlist (a tap adds, or takes out one already ticked, and the sheet closes), then
// New playlist… which makes one and adds the song to it
export function playerAddToListOpen(g, path, from) {
  const title = playerSongTitle(g, path);
  const t = document.createElement("div"); t.className = "psmenutitle"; t.textContent = "Add to playlist";
  const m = document.createElement("span"); m.className = "psmenumeta"; m.textContent = title + " · " + g.title;
  const items = [];
  if (!listsLoaded()) items.push({heading: "Loading…"});
  else for (const l of listsSorted()) {
    const has = l.songs.includes(path);
    items.push({text: l.name, meta: has ? "In this playlist · tap to remove" : plural(playerListCount(l.id), "song"), checked: has, box: true, run: () => { if (listHas(l.id, path)) playerListRemove(l.id, path); else playerListAdd(l.id, path); }});
  }
  items.push({label: "New playlist…", icon: PICO.plus, run: f => playerListNameOpen({path, g}, f)});
  playerMenuShow([t, m], items, "Add " + title + " to a playlist", from);
}
// New playlist / Rename: a form in the same sheet (the Composer's pattern). opts: {path, g} = make one and add that
// song; {id} = rename. An empty or taken name: the Primary is shown, disabled, and the line under the field says why.
export function playerListNameOpen(opts, from) {
  const l = opts.id ? listById(opts.id) : null;
  if (opts.id && !l) return;
  const head1 = document.createElement("div"); head1.className = "psmenutitle"; head1.textContent = l ? "Rename playlist" : "New playlist";
  const meta = document.createElement("span"); meta.className = "psmenumeta";
  meta.textContent = l ? l.name : opts.path ? "With " + playerSongTitle(opts.g, opts.path) : "Kept on this " + playerDeviceWord();
  playerMenuShow([head1, meta], [], l ? "Rename " + l.name : "New playlist", from);
  const body = $("playermenubody"); body.removeAttribute("role"); body.classList.add("psform");
  const lab = document.createElement("label"); lab.className = "psformlabel"; lab.htmlFor = "playerplname"; lab.textContent = "Playlist name";
  const inp = document.createElement("input"); inp.type = "text"; inp.id = "playerplname"; inp.className = "psfield"; inp.value = l ? l.name : ""; inp.autocomplete = "off"; inp.maxLength = LIST_NAME_MAX; inp.setAttribute("autocapitalize", "sentences");
  const hint = document.createElement("p"); hint.className = "psmenumeta psformhint"; hint.id = "playerplnamehint"; hint.setAttribute("aria-live", "polite");
  inp.setAttribute("aria-describedby", "playerplnamehint");
  const row = document.createElement("div"); row.className = "psformbtns";
  const go = document.createElement("button"); go.className = "primary"; go.id = "playerplnamego"; go.textContent = l ? "Save" : opts.path ? "Create and add" : "Create";
  const check = () => { // a rename to its own name is no change: Save stays on (it just closes)
    const why = listNameCheck(inp.value, l ? l.id : undefined);
    go.disabled = !!why;
    hint.textContent = why || (l ? "" : opts.path ? "The song goes in it." : "Add songs with a song's … or press and hold.");
    return !why;
  };
  go.addEventListener("click", () => {
    if (!check()) return;
    const name = inp.value.trim();
    if (l) { if (name !== l.name) { listRename(l.id, name); setInfo("Renamed to " + name); } }
    else {
      const id = listCreate(name);
      if (!id) return;
      if (opts.path) playerListAdd(id, opts.path); else setInfo("Made " + name);
    }
    playerMenuClose(); playerSheetRender(); playerBar();
  });
  inp.addEventListener("input", check);
  inp.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); go.click(); } }); // Return = the Primary
  const cancel = document.createElement("button"); cancel.id = "playerplnamecancel"; cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => playerMenuClose());
  row.append(go, cancel);
  body.append(lab, inp, hint, row);
  check();
  try { inp.focus({preventScroll: true}); if (l && typeof inp.select === "function") inp.select(); } catch (err) {} // typing starts at once (UI review 1); the tap that opened the form lets iOS raise the keyboard
}
// ---- listening time and plays (docs/plans/2026-12-14-retro-listening.md; the numbers are ./listen.js's)
export const PLAYER_MOST = "most"; // S.player.libGame while Library › Most played is open (reopens after a relaunch, as a game page does)
export const PLAYER_MOST_GAMES = 50, PLAYER_MOST_SONGS = 100;
export function playerListenGameLine(n) { return "Listened " + listenFmt(n.sec) + " · " + listenPlaysWord(n.plays) + (n.last ? " · last played " + listenWhen(n.last) : ""); }
export function playerMostOpen() { S.player.libGame = PLAYER_MOST; S.player.libFrom = null; playerPrefsSave(); playerSheetOpen("library"); }
function renderMostPage(body, games) {
  const bar = document.createElement("div"); bar.className = "psgamebar";
  const back = document.createElement("button"); back.className = "psback"; back.id = "playerback"; back.setAttribute("aria-label", "Back to Library");
  back.innerHTML = '<span aria-hidden="true">‹</span> Library';
  back.addEventListener("click", playerGameBack);
  bar.appendChild(back);
  const t = document.createElement("h3"); t.className = "psgamename psmostname"; t.textContent = "Most played";
  const all = listenTotal();
  const total = document.createElement("p"); total.className = "meta pstatus"; total.id = "playermosttotal";
  total.textContent = all.sec > 0 ? "All together: " + listenFmt(all.sec) + " · " + listenPlaysWord(all.plays) + ". Counted only while a song plays, on this " + playerDeviceWord() + "." : "";
  body.append(bar, t, total);
  const topGames = listenTopGames(games).slice(0, PLAYER_MOST_GAMES), topSongs = listenTopSongs(games).slice(0, PLAYER_MOST_SONGS);
  if (!topGames.length) { body.appendChild(playerEmpty(listenLoaded() ? "Nothing played yet — songs count once they play" : "Loading…")); return; }
  const view = S.player.mostView === "songs" ? "songs" : "games";
  const sw = document.createElement("div"); sw.className = "seg2 pssort"; sw.id = "playermostview"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Most played games or songs");
  for (const [label, val] of [["Games", "games"], ["Songs", "songs"]]) {
    const b = document.createElement("button"); b.textContent = label; b.classList.toggle("on", view === val); b.setAttribute("aria-pressed", String(view === val));
    b.addEventListener("click", () => { if (S.player.mostView !== val) { S.player.mostView = val; playerSheetRender(); } });
    sw.appendChild(b);
  }
  const row = document.createElement("div"); row.className = "pssortrow pstools"; row.appendChild(sw); body.appendChild(row);
  const list = document.createElement("div"); list.id = "playermostlist"; list.className = view === "songs" ? "pssongs" : ""; body.appendChild(list);
  const cur = S.currentPath ? gameOfPath(games, S.currentPath) : null;
  if (view === "games") for (const x of topGames) {
    const g = x.g, isCur = !!cur && g.id === cur.id;
    const r = document.createElement("div"); r.className = "psrow" + (isCur ? " now" : "");
    const main = document.createElement("button"); main.className = "psrowmain";
    const tt = document.createElement("span"); tt.className = "psrowtitle"; tt.textContent = g.title;
    const m = document.createElement("span"); m.className = "psrowmeta"; m.textContent = [g.house ? playerHouseLine(g) : g.system, listenLine(x)].filter(Boolean).join(" · ");
    const tx = document.createElement("span"); tx.className = "psrowtx"; tx.append(tt, m);
    main.append(coverEl(g), tx);
    main.addEventListener("click", () => playerGameOpen(g.id, PLAYER_MOST));
    r.appendChild(main); list.appendChild(r);
  }
  else topSongs.forEach((x, n) => {
    const l = playerListOf(x.g, x.path);
    const r = psSongRow(String(n + 1), x.title, x.g.title + " · " + listenLine(x), null, x.path);
    playerHoldable(r, x.g, x.path, () => playerQueueStart(l, l.findIndex(([, p]) => p === x.path)));
    list.appendChild(psSongLine(r, x.g, x.path, x.title));
  });
}
export function playerListenResetGame(g) { // a game's … › Reset listening time…: asked in an in-app sheet, nothing goes until Reset
  const n = listenOf(g.all.map(([, p]) => p));
  return appConfirm("Reset listening for " + g.title + "?", "Its " + listenFmt(n.sec) + " and " + listenPlaysWord(n.plays) + " go back to zero on this " + playerDeviceWord() + ". Your songs are not touched.", "Reset", "Keep").then(ok => {
    if (!ok) return false;
    listenReset(g.all.map(([, p]) => p));
    setInfo("listening time reset for " + g.title);
    playerSheetRender();
    return true;
  });
}
export function playerListenResetAll() { // Settings › LISTENING › Reset all…
  const n = listenTotal();
  return appConfirm("Reset all listening time?", "Every game's time and plays (" + listenFmt(n.sec) + ", " + listenPlaysWord(n.plays) + ") go back to zero on this " + playerDeviceWord() + ". Your songs are not touched.", "Reset all", "Keep").then(ok => {
    if (!ok) return false;
    listenReset(null);
    setInfo("listening time reset");
    playerSheetRender();
    return true;
  });
}
function playerListenSettings(body) {
  body.appendChild(head("LISTENING · time and plays, kept on this " + playerDeviceWord()));
  const n = listenTotal();
  const row = document.createElement("div"); row.className = "row";
  const t = document.createElement("span"); t.className = "meta pstatus"; t.id = "playerlistentotal"; t.style.flex = "1";
  t.textContent = n.sec > 0 ? listenFmt(n.sec) + " · " + listenPlaysWord(n.plays) + ". To reset one game, open its … list in the Library." : "Nothing played yet. Time counts only while a song plays.";
  row.appendChild(t);
  if (n.sec > 0 && listenLoaded()) {
    const b = document.createElement("button"); b.type = "button"; b.id = "playerlistenreset"; b.className = "danger"; b.textContent = "Reset all…";
    b.addEventListener("click", () => playerListenResetAll());
    row.appendChild(b);
  }
  body.appendChild(row);
}
// a song row: tap plays, press and hold opens its sheet (retro-ui §3.3's 500 ms / 10 px rule, playerLongPress) —
// every game's, bundled too (Favorites and playlists, retro-player#14); an imported game's adds its Move line
function playerHoldable(r, g, path, tap, ctx) {
  r.setAttribute("data-path", path);
  r.addEventListener("keydown", e => { if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); playerTrackMenu(g, path, r, ctx); } }); // the keyboard's press and hold
  const wasLong = playerLongPress(r, () => playerTrackMenu(g, path, r, ctx));
  r.addEventListener("click", e => { if (!wasLong(e)) tap(); });
}
// "Mark sound effects…" (plan §3.4, screen E): every track of the game in game order, one worded button each — the
// visible way to do what press and hold does, and the bulk tool (ten wrong tracks = ten taps)
function renderMarkPage(body, g) {
  const bar = document.createElement("div"); bar.className = "psgamebar psmarkbar";
  const t = document.createElement("h3"); t.className = "psmarktitle"; t.textContent = "Mark sound effects";
  const done = document.createElement("button"); done.className = "psback"; done.id = "playermarkdone"; done.textContent = "Done"; done.setAttribute("aria-label", "Done marking sound effects");
  done.addEventListener("click", playerMarkDone);
  bar.append(t, done);
  const how = document.createElement("p"); how.className = "meta pstatus"; how.textContent = g.title + " · game order. Tap a button to move that track.";
  const list = document.createElement("div"); list.className = "pssongs psmark"; list.setAttribute("role", "list");
  const fx = new Set(g.marked || []);
  let n = 0;
  for (const [title, path] of g.all) {
    const isFx = fx.has(path);
    const row = document.createElement("div"); row.className = "psfxrow";
    const r = psSongRow(isFx ? "" : String(++n), title, "", null, path, isFx);
    r.addEventListener("click", () => { const l = playerListOf(g, path); playerQueueStart(l, l.findIndex(([, p]) => p === path)); });
    const b = document.createElement("button"); b.className = "psfxmove";
    b.innerHTML = pico(isFx ? PICO.up : PICO.down) + "<span>" + (isFx ? "Song" : "Effect") + "</span>";
    b.setAttribute("aria-label", "Move " + title + (isFx ? " to songs" : " to sound effects"));
    b.addEventListener("click", () => playerMoveTrack(g, path, !isFx));
    row.append(r, b);
    list.appendChild(row);
  }
  body.append(bar, how, list);
}
// the body's own scroll, never scrollIntoView: that also scrolls the sheet around it (overflow: hidden is still a
// scroll container), which slid the header and Close up off the screen
export function playerScrollCentre(scroller, el) { // only when the row is out of view: a song near the top stays put, the page with it
  const b = scroller.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (r.top >= b.top && r.top + r.height <= b.top + b.height) return;
  scroller.scrollTop = Math.max(0, (scroller.scrollTop || 0) + (r.top - b.top) - (b.height - r.height) / 2);
}
// Up next: what plays after this song, in play order (repeat all wraps round to the earlier tracks; repeat off never
// reaches them, so they are not listed). The words say where the list came from — Josh #1229: "a bunch of stuff in
// my queue and I don't quite know why".
export function playerUpNext() {
  const run = S.albumRun;
  if (!run) return [];
  const out = [];
  for (let i = run.idx + 1; i < run.list.length; i++) out.push(i);
  if (S.player.repeat === "all") for (let i = 0; i < run.idx; i++) out.push(i);
  return out;
}
function renderQueue(body) {
  const run = S.albumRun;
  if (!run) { body.appendChild(head("NOTHING UP NEXT · pick a game or a song in the Library")); return; }
  const cur = run.list[run.idx];
  const game = cur ? playerGameOf(cur[1]) : null;
  const next = playerUpNext();
  const nowHead = head(""); body.appendChild(nowHead);
  if (cur) { // the playing song, with its heart and "…" (retro-player#14)
    const now = item(cur[0], null, "on");
    playerMark(m => { const st = m.path === cur[1] ? m.state : ""; now.textContent = (st === "playing" ? "▶ " : "") + cur[0]; nowHead.textContent = st === "playing" ? "Now playing" : PLAYER_STATE_WORD[st] || "This song"; });
    if (game) { const w = psSongLine(now, game, cur[1], cur[0]); w.classList.add("psqnowrow"); body.appendChild(w); } else body.appendChild(now);
  }
  S.player.queueLine = null;
  if (cur && game) { // the game and the song's composer under it (plan §4.2: the bar has no room on a phone; this heading does)
    const line = document.createElement("p"); line.className = "meta pstatus psqnow"; line.id = "playerqnow"; line.setAttribute("data-game", game.id);
    S.player.queueLine = line;
    playerQueueLineFill(line, game);
    body.appendChild(line);
  }
  const row = document.createElement("div"); row.className = "row psnext";
  const h = head("UP NEXT · " + next.length + " song" + (next.length === 1 ? "" : "s") + (S.player.shuffle ? " · shuffled" : "")); h.style.flex = "1";
  const clear = document.createElement("button"); clear.id = "playerclear"; clear.textContent = "Clear"; clear.setAttribute("aria-label", "Clear Up next (this song keeps playing)");
  clear.addEventListener("click", () => { albumClear(); playerQueueSrcSet({kind: "game"}); playerBar(); playerSheetRender(); setInfo("Up next cleared — this song keeps playing"); });
  row.append(h, clear);
  body.appendChild(row);
  const why = document.createElement("p"); why.className = "meta pstatus";
  const src = S.player.queueSrc, from = playerSrcHolds(src, cur && cur[1]) ? playerSrcName(src) : "";
  why.id = "playerqwhy";
  why.textContent = from ? "Playing from " + from + ". These play after this song; tap one to jump to it." // a playlist or Favorites: its own order
    : src && src.kind !== "game" ? "These play after this song; tap one to jump to it." // a list that went, or no longer holds this song
    : "Plays after this song. Starting a song lines up the rest of " + (game ? game.title : "its game") + "; tap one to jump to it.";
  if (next.length || S.player.layout !== "tablet") body.appendChild(why); else clear.disabled = true; // an iPad's column: nothing next is said once
  if (!next.length) body.appendChild(head(S.player.repeat === "one" ? "This song repeats" : "This is the last song"));
  next.forEach((i, n) => { const p = run.list[i][1]; body.appendChild(item((n + 1) + ". " + run.list[i][0], () => { // by path at the tap (the run may have changed since this draw)
    const r = S.albumRun, at = r && r.album === "queue" ? r.list.findIndex(s => s[1] === p) : -1;
    if (at < 0) { playerSheetRender(); return; }
    albumPlayIdx(at); playerProgress(); if (S.player.sheetMode === "side") playerSideRefresh(); else playerSheetClose(); // a column stays: the song changes beside it
  })); });
}
// "Game · Composer · 3 of 75": the composer when the song names one (filled in place when its file's read lands)
export function playerQueueLineFill(el, g) {
  const run = S.albumRun, cur = run && run.list[run.idx];
  if (!cur) return;
  const e = playerCreditEntry(g), c = e ? playerSongCreditOf(g, e, cur[1]) : "";
  const pos = (run.idx + 1) + " of " + run.list.length;
  el.textContent = [g.title, c, pos].filter(Boolean).join(" · ");
  el.setAttribute("aria-label", [g.title, c === PLAYER_NOT_CREDITED ? "not credited" : c ? "by " + c : "", "song " + pos].filter(Boolean).join(", "));
}
function renderTracks(body) {
  if (!S.song) { body.appendChild(head("No song open")); return; }
  body.appendChild(head("TRACKS · " + (S.currentPath ? songTitleOf(S.currentPath) : "this song"))); // named, so it is plainly the song that is playing (Josh #1229)
  const wide = S.player.layout !== "strip"; // whole words, the slider under them; a phone on its side has no height for that
  const how = document.createElement("p"); how.className = "meta pstatus"; how.textContent = wide ? "Each voice of this song. What you change here lasts for this listen: the song itself is not changed." : "M mutes · S solos · the slider is that track's volume. For this listen only — the song is not changed.";
  body.appendChild(how);
  const names = laneNames(S.song); // the words the lanes and Scopes use
  S.song.tracks.forEach((tr, ti) => {
    const st = S.trackState[ti] || {muted: false, solo: false};
    const row = document.createElement("div"); row.className = "pstrack";
    const dot = document.createElement("span"); dot.className = "psdot"; dot.style.background = trackColor(ti); // the roll's own color for this track
    const name = document.createElement("span"); name.className = "psname"; name.textContent = names[ti];
    const m = document.createElement("button"); m.textContent = wide ? "Mute" : "M"; m.className = st.muted ? "on" : ""; m.setAttribute("aria-pressed", String(!!st.muted)); m.setAttribute("aria-label", "Mute " + name.textContent);
    m.addEventListener("click", () => { playerTrackMute(ti); renderTracksRefresh(body); });
    const s = document.createElement("button"); s.textContent = wide ? "Solo" : "S"; s.className = st.solo ? "on" : ""; s.setAttribute("aria-pressed", String(!!st.solo)); s.setAttribute("aria-label", "Solo " + name.textContent);
    s.addEventListener("click", () => { playerTrackSolo(ti); renderTracksRefresh(body); });
    const vol = document.createElement("input"); vol.type = "range"; vol.min = "0"; vol.max = "1.5"; vol.step = "0.05"; vol.value = String(tr.vol === undefined ? 1 : tr.vol); vol.setAttribute("aria-label", "Volume of " + name.textContent);
    vol.addEventListener("input", () => playerTrackVol(ti, vol.value));
    playerRange(vol);
    row.append(dot, name, m, s, vol);
    body.appendChild(row);
  });
}
function renderTracksRefresh(body) { if (S.player.sheetMode === "side") { playerSideRefresh(); return; } body.innerHTML = ""; renderTracks(body); }
// ---- the Import folder (Retro shell RetroInbox; hub.js nativeInboxIncoming): what waits there while music plays, with
// Import (stops the music and starts them), and what the last items did, until OK
export function playerInboxLines(body) {
  const w = S.inboxWaiting;
  if (w && w.n && !impRunning()) {
    const p = document.createElement("div"); p.className = "row pstopped"; p.id = "pinbox";
    const t = document.createElement("div"); t.className = "meta pstatus"; t.style.flex = "1"; t.textContent = w.line || playerInboxWaitingLine(w.n);
    const b = document.createElement("button"); b.id = "pinboximport"; b.textContent = "Import"; b.setAttribute("aria-label", "Import the new files in your Import folder");
    b.addEventListener("click", () => { inboxScan(true); S.inboxWaiting = null; playerSheetRender(); });
    p.append(t, b); body.appendChild(p);
  }
  if (S.inboxNote) {
    const p = document.createElement("div"); p.className = "row pstopped"; p.id = "pinboxnote";
    const t = document.createElement("div"); t.className = "meta pstatus"; t.style.flex = "1"; t.textContent = S.inboxNote;
    const ok = document.createElement("button"); ok.textContent = "OK"; ok.setAttribute("aria-label", "Dismiss this note");
    ok.addEventListener("click", () => { inboxNoteSet(""); playerSheetRender(); });
    p.append(t, ok); body.appendChild(p);
  }
}
// = night-roll-ear InboxWords.waiting (the shell sends its own line; this is for a line it left empty)
export function playerInboxWaitingLine(n) { return n === 1 ? "1 new file in your Import folder" : n + " new files in your Import folder"; }
export function playerInboxPlace() { return "Files › On My " + playerDeviceWord() + " › Retro Player › Import"; }
function renderSettings(body) {
  body.appendChild(head("LOOP COUNT · how many times a looping song plays before the next one"));
  const passes = document.createElement("div"); passes.className = "row";
  for (const n of [1, 2, 3, Infinity]) {
    const b = document.createElement("button"); b.textContent = n === Infinity ? "∞" : String(n); b.className = S.player.passes === n ? "on" : "";
    b.addEventListener("click", () => { playerSetPasses(n); playerSheetRender(); setInfo(n === Infinity ? "loops forever — Next moves on" : "plays " + n + " loop" + (n === 1 ? "" : "s") + ", then fades into the next song"); });
    passes.appendChild(b);
  }
  body.appendChild(passes);
  body.appendChild(head("FADE · seconds of fade-out before the next song"));
  const fr = document.createElement("div"); fr.className = "row";
  const fade = document.createElement("input"); fade.type = "range"; fade.min = "0"; fade.max = "10"; fade.step = "0.5"; fade.value = String(S.player.fade); fade.setAttribute("aria-label", "Fade-out seconds"); fade.style.flex = "1";
  const fl = document.createElement("span"); fl.className = "meta"; fl.textContent = S.player.fade + " s";
  fade.addEventListener("input", () => { playerSetFade(fade.value); fl.textContent = S.player.fade + " s"; });
  playerRange(fade);
  fr.append(fade, fl);
  body.appendChild(fr);
  // speed and volume drive the transport's own sliders (the player hides that row at every size)
  body.appendChild(head("SPEED · 25–200 %, pitch kept"));
  body.appendChild(proxySlider("speedsl", "change", "Playback speed", v => v + " %"));
  body.appendChild(head("VOLUME · 10–200 %"));
  body.appendChild(proxySlider("volsl", "input", "Master volume", v => v + " %"));
  body.appendChild(head("SOUND EFFECTS · a game's noises, not its music")); // #1630: every game without its own choice
  const fxr = document.createElement("div"); fxr.className = "seg2 psfxset"; fxr.setAttribute("role", "group"); fxr.setAttribute("aria-label", "Sound effects");
  for (const [mode, label] of [["skip", "Skip"], ["play", "Play with the songs"]]) {
    const b = document.createElement("button"); b.textContent = label; const on = (S.player.fx === "play" ? "play" : "skip") === mode;
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => { if (!on) playerSetFx(mode); });
    fxr.appendChild(b);
  }
  body.appendChild(fxr);
  const fxHow = document.createElement("p"); fxHow.className = "meta pstatus";
  fxHow.textContent = S.player.fx === "play" ? "Sound effects sit among the songs, tagged EFFECT, and Play, Next and Shuffle play them." : "Sound effects wait at the bottom of each game; Play, Next and Shuffle skip them, and a tap still plays one. To choose for one game, open its … list in the Library.";
  body.appendChild(fxHow);
  playerListenSettings(body);
  coversSettingsBlock(body, playerSheetRender); // Settings › COVERS (./covers.js)
  cloudSettingsBlock(body, playerSheetRender); // Settings › iCloud: only in a Retro build whose shell has it (./cloud.js)
  const imp = nativeImport();
  if (imp && imp.inboxScan) { // the Import folder: only a shell that has one
    body.appendChild(head("IMPORT FOLDER · music put there imports by itself"));
    const row = document.createElement("div"); row.className = "row";
    const t = document.createElement("span"); t.className = "meta pstatus"; t.style.flex = "1"; t.textContent = playerInboxPlace();
    const b = document.createElement("button"); b.type = "button"; b.id = "pinboxcheck"; b.textContent = "Check now";
    b.addEventListener("click", () => { inboxScan(false); setInfo("looking in your Import folder"); });
    row.append(t, b); body.appendChild(row);
  }
  const old = impTrashList(); // a changed zip's replaced songs, kept 14 days (capture.js impTrash*): Undo after the import screen
  if (old.length) {
    body.appendChild(head("OLD VERSIONS · songs a changed zip replaced, kept for 14 days"));
    for (const r of old) {
      const row = document.createElement("div"); row.className = "row";
      const t = document.createElement("span"); t.className = "meta pstatus psold"; t.style.flex = "1"; // wraps: a long game name pushed the count and date off the screen
      t.textContent = titleCaseSlug(r.dir.replace(/\/$/, "").split("/").pop() || "album") + " · " + r.songs + " song" + (r.songs === 1 ? "" : "s") + " · " + new Date(r.at).toLocaleDateString();
      const b = document.createElement("button"); b.type = "button"; b.textContent = "Put back";
      b.addEventListener("click", () => { const u = impTrashUndo([r.id]); setInfo(u.left.length ? u.back + " of " + u.of + " put back — storage is full" : "put back beside the new versions"); playerSheetRender(); });
      row.append(t, b);
      body.appendChild(row);
    }
  }
  playerSpaceSettings(body);
}
// Settings › STORAGE (night-roll#25, ./space.js): what each kind takes on this device, and Clear caches
export const PLAYER_SPACE_ROWS = [["games", "Games", "The game music files you imported"], ["songs", "Songs", "Song names and notes, and your Song or Effect choices"],
  ["covers", "Covers", "Box art"], ["imports", "Import copies", "Temporary: removed when the import ends, not by Clear caches"],
  ["caches", "Caches", "Copies of audio you shared from the app, and box-art look-ups"]];
function playerSpaceSettings(body) {
  body.appendChild(head("STORAGE · what the app keeps on this " + playerDeviceWord()));
  const list = document.createElement("div"); list.className = "psspace"; list.id = "pspace"; list.setAttribute("role", "list");
  body.appendChild(list);
  const row = document.createElement("div"); row.className = "row psspacefoot"; // the hint wraps above the button at Huge text
  const t = document.createElement("p"); t.className = "meta pstatus"; t.id = "pspaceline"; t.setAttribute("aria-live", "polite");
  const b = document.createElement("button"); b.type = "button"; b.id = "pspaceclear"; b.textContent = "Clear caches";
  b.addEventListener("click", () => playerClearCachesAsk());
  row.append(t, b);
  body.appendChild(row);
  const fill = res => {
    list.innerHTML = "";
    for (const [k, name, what] of PLAYER_SPACE_ROWS) {
      if (k === "imports" && !(res && res.imports > 0)) continue; // only while there is one
      const r = document.createElement("div"); r.className = "psspacerow"; r.setAttribute("role", "listitem"); r.id = "pspace-" + k;
      const l = document.createElement("span"); l.className = "psspacename";
      const n = document.createElement("span"); n.textContent = name;
      const w = document.createElement("span"); w.className = "meta"; w.textContent = what;
      l.append(n, w);
      const v = document.createElement("span"); v.className = "psspacesize"; v.textContent = res ? spaceFmt(res[k]) : "…";
      r.append(l, v);
      list.appendChild(r);
    }
    t.textContent = S.player.spaceSaid || (res ? "Clear caches never removes your games, songs or covers." : impRunning() ? "Measured when the import ends." : "Measuring…");
    b.disabled = !res || !(res.caches > 0);
  };
  fill(S.player.space && S.player.space.res);
  // the sizes come in a moment later: only these lines change. Drawn again whole, the page took a slider away from under his finger
  S.player.spaceFill = res => { if (body.contains(list)) fill(res); }; // the page as it is then: it may be drawn again while they are measured
  if (!impRunning()) spaceRefresh(false, () => { if (S.player.tab === "settings" && S.player.space.res) S.player.spaceFill(S.player.space.res); });
  discoverSettingsBlock(body); // the free songs' composers and licences (./discover.js)
}
export function playerClearCachesAsk() { // a question first: the words say what goes and what stays
  const res = S.player.space && S.player.space.res;
  return appConfirm("Clear caches?", "Copies of audio you shared and box-art look-ups" + (res ? " (" + spaceFmt(res.caches) + ")" : "") + " are removed from this " + playerDeviceWord() + ". Audio you shared stays where you sent it. Look-ups are fetched again when needed. Your games, songs and covers stay.", "Clear caches", "Cancel", {cancelFirst: true, danger: true})
    .then(ok => ok ? playerClearCaches() : null);
}
export async function playerClearCaches() {
  const freed = await spaceClearCaches();
  S.player.spaceSaid = "Cleared " + spaceFmt(freed) + ". Your games, songs and covers stay.";
  await spaceRefresh(true);
  if (S.player.tab === "settings") playerSheetRender();
  return freed;
}
function proxySlider(id, evt, label, fmt) {
  const src = $(id);
  const r = document.createElement("div"); r.className = "row";
  if (!src) return r;
  const sl = document.createElement("input"); sl.type = "range"; sl.min = src.min; sl.max = src.max; sl.step = src.step; sl.value = src.value; sl.setAttribute("aria-label", label); sl.style.flex = "1";
  const lbl = document.createElement("span"); lbl.className = "meta"; lbl.textContent = fmt(src.value);
  sl.addEventListener("input", () => { lbl.textContent = fmt(sl.value); if (evt === "input") { src.value = sl.value; src.dispatchEvent(new Event("input")); } });
  sl.addEventListener("change", () => { src.value = sl.value; src.dispatchEvent(new Event(evt)); });
  playerRange(sl);
  r.append(sl, lbl);
  return r;
}
// a slider in the app's own colours (css/app.css .psrange): WebKit has no way to colour the part before the thumb, so
// the slider carries where the thumb is as --pval (0 to 1), kept up as it moves
export function playerRangeAt(min, max, value) { const span = max - min; return span > 0 ? Math.max(0, Math.min(1, (value - min) / span)) : 0; }
export function playerRange(sl) {
  const paint = () => { if (sl.style && sl.style.setProperty) sl.style.setProperty("--pval", String(playerRangeAt(+sl.min, +sl.max, +sl.value))); };
  sl.classList.add("psrange"); sl.addEventListener("input", paint); sl.addEventListener("change", paint); paint();
  return sl;
}
// ---- Help (was About): ask the model built into the device when it has one (./help-model.js), search the player's
// help entries (help/help.html's data-player-help ones) always, About at the bottom. The model only talks; what it
// may lead to is a chip the page chose from the best-matching entry, never something the model named.
export const PLAYER_HELP_ACTIONS = {
  open_import: {gloss: "Import files…", run: () => { playerSheetOpen("library"); $("fileinput").click(); }}, // on the tap itself: a file picker needs the gesture
  open_folder_import: {gloss: "Import a folder…", run: () => { playerSheetOpen("library"); pickFolder(); }}, // the shell's folder picker, or a browser's folder input
  show_up_next: {gloss: "Show Up next", run: () => playerSheetOpen("queue")},
  show_import_folder: {gloss: "Show the Import folder", run: () => { playerHelpShowEntry("import-folder"); inboxScan(false); }}, // the help entry; in the app, a look in the folder too
  show_settings: {gloss: "Open Settings", run: () => playerSheetOpen("settings")},
  search_library: {gloss: "Search the Library", run: () => { playerSheetOpen("library"); playerSearchTap(); }}, // the list with its search field focused (#2331)
  library_by_system: {gloss: "Show the Library by system", run: () => { playerSetBySystem(true); S.player.libGame = null; playerSheetOpen("library"); }}, // the list, not a game's page
  find_covers: {gloss: "Find missing covers", run: () => { coversScan("find"); playerSheetOpen("settings"); }},
  show_cover_settings: {gloss: "Open Settings › Covers", run: () => playerSheetOpen("settings")},
  show_most_played: {gloss: "Show Most played", run: () => playerMostOpen()},
  show_favorites: {gloss: "Show Favorites", run: () => playerFavOpen()}, // Library › Favorites
  show_playlists: {gloss: "Show Playlists", run: () => playerPlaylistsOpen(null)}, // the Playlists tab's list
  open_in_night_roll: {gloss: "Open this song in Night Roll", run: () => openInCurrent()},
  show_blind_test: {gloss: "Open the blind test", run: () => blindOpen()},
  show_discover: {gloss: "Find a game", run: () => { S.discover.page = null; findClose(); playerSheetOpen("discover"); }},
  show_free_songs: {gloss: "Songs that come with the app", run: () => { S.discover.page = "list"; playerSheetOpen("settings"); }},
  show_voices: {gloss: "Show the voices", run: () => { $("pviewlanes").click(); playerSheetClose(); }}, // a click, as show_scopes below
  show_scopes: {gloss: "Show Scopes", run: () => { $("pviewscopes").click(); playerSheetClose(); }}, // a click, not an import: scopes.js imports this module
};
// Help opened on one entry (its title as the search, so its text shows): the Import folder's action
export function playerHelpShowEntry(id) {
  S.player.tab = "help";
  playerSheetOpen("help");
  playerHelpLoad().then(list => {
    const e = (list || []).find(x => x.id === id);
    if (!e) return;
    S.player.help.search = playerHelpShownTitle(e.title);
    if (S.player.tab === "help") playerSheetRender();
  });
}
// on screen every entry was "Retro Player: …", pushing the useful words right (plan §3.6, item 19); the stored text,
// the search and the on-device model keep the full title
export function playerHelpShownTitle(t) { const s = String(t || "").replace(/^Retro Player:\s*/, ""); return s ? (/^[a-z][A-Z]/.test(s) ? s : s[0].toUpperCase() + s.slice(1)) : String(t || ""); } // "iCloud…" keeps its small i
export const PLAYER_HELP_SUGGESTED = ["How do I import files?", "What is Up next?", "How do I make a song loop longer?", "Does it play with the screen locked?"];
export function playerHelpLoad() { // fetched once; a failed load tries again the next time Help opens
  const h = S.player.help;
  if (h.load) return h.load;
  h.load = (async () => {
    try { const r = await fetch(HELP_URL); if (!r.ok) throw new Error("HTTP " + r.status); h.entries = playerHelpParse(sysText(await r.text())); }
    catch (err) { h.load = null; h.entries = []; }
    return h.entries;
  })();
  return h.load;
}
// what the model is told about this moment: settings and counts only — never a song or game title (a title comes from
// an imported file, and a file must not be able to put words in the instructions)
export function playerHelpState() {
  const p = S.player, lines = [];
  lines.push(!S.currentPath ? "No song is open." : S.playing ? "A song is playing." : "A song is open and paused.");
  const next = S.albumRun ? playerUpNext().length : 0;
  lines.push("Up next: " + (S.albumRun ? next + " track" + (next === 1 ? "." : "s.") : "empty."));
  lines.push("Loop count: " + (p.passes === Infinity ? "∞" : p.passes) + ". Fade: " + p.fade + " s. Repeat: " + (p.repeat === "one" ? "this song" : p.repeat) + ". Shuffle: " + (p.shuffle ? "on" : "off") + ".");
  lines.push("Games in the Library: " + playerGames().length + ".");
  if (jobsFind("capture", null, true)) lines.push("An import is running.");
  return lines.join("\n");
}
function helpRefresh() { const el = $("playersheet"); if (el && el.classList.contains("on") && S.player.tab === "help") playerSheetRender(); }
export async function playerHelpSubmit(question) {
  const h = S.player.help, q = String(question || "").trim();
  if (!q) return;
  if (playerHelpSourceBlocked(q)) { h.answer = {q, text: PLAYER_HELP_SOURCE_ANSWER, busy: false, action: "open_import", from: ""}; helpRefresh(); return; }
  const built = playerHelpBuild(h.entries || [], q, h.history, playerHelpState());
  const mine = h.answer = {q, text: "", busy: true, action: built.top ? built.top.action : "", from: built.top ? built.top.title : ""};
  helpRefresh();
  try {
    const r = await playerHelpAsk(built.instructions, built.prompt, text => { if (h.answer !== mine) return; mine.text = text; const el = $("playeranswer"); if (el) el.textContent = text; });
    mine.text = r.text;
    if (r.stopped === "link") { mine.action = "open_import"; mine.from = ""; } // the fixed answer took its place: nothing of the model's is kept
    else h.history = h.history.concat([{user: true, text: q}, {user: false, text: r.text}]).slice(-6);
  } catch (err) { mine.text = playerHelpFailedLine(err && err.code); mine.action = ""; mine.from = ""; }
  mine.busy = false;
  if (h.answer === mine) helpRefresh();
}
function renderHelp(body) {
  const h = S.player.help;
  const p = (t, cls) => { const d = document.createElement("p"); d.className = cls || "psabout"; d.textContent = t; return d; };
  if (!h.entries) playerHelpLoad().then(helpRefresh);
  if (!h.status || h.stale) { // the last answer stays on screen while the device is asked again
    h.stale = false;
    if (!h.status) h.status = {available: false, reason: "none"};
    playerHelpStatus().then(st => { const same = st.available === h.status.available && st.reason === h.status.reason; h.status = st; if (!same) helpRefresh(); });
  }
  const st = h.status;
  if (st.available) {
    const row = document.createElement("div"); row.className = "row";
    const ask = document.createElement("input"); ask.type = "text"; ask.id = "playerask"; ask.placeholder = PLAYER_HELP_PLACEHOLDER; ask.maxLength = 600; ask.enterKeyHint = "send"; ask.setAttribute("aria-label", "Ask about the player"); ask.style.flex = "1";
    const go = document.createElement("button"); go.className = "primary"; go.id = "playeraskgo"; go.textContent = "Ask";
    go.addEventListener("click", () => playerHelpSubmit(ask.value));
    ask.addEventListener("keydown", e => { if (e.key === "Enter") playerHelpSubmit(ask.value); });
    row.append(ask, go);
    body.appendChild(row);
    if (!h.answer) for (const q of PLAYER_HELP_SUGGESTED) body.appendChild(item(q, () => playerHelpSubmit(q)));
  } else if (PLAYER_HELP_UNAVAILABLE[st.reason]) body.appendChild(p(PLAYER_HELP_UNAVAILABLE[st.reason], "meta pstatus"));
  if (h.answer) {
    body.appendChild(head("YOU ASKED · " + h.answer.q));
    const a = p(h.answer.text || "…", "pshelpans"); a.id = "playeranswer"; a.setAttribute("aria-live", "polite");
    body.appendChild(a);
    const act = PLAYER_HELP_ACTIONS[h.answer.action];
    if (!h.answer.busy && h.answer.from) body.appendChild(p("From Help: " + h.answer.from, "meta pstatus"));
    if (!h.answer.busy && act) { const chip = document.createElement("button"); chip.className = "pshelpchip"; chip.textContent = act.gloss; chip.addEventListener("click", () => act.run()); body.appendChild(chip); }
  }
  if (st.available) body.appendChild(p(PLAYER_HELP_FOOTNOTE, "meta pshelpfoot"));
  const search = document.createElement("input"); search.type = "search"; search.placeholder = "Search Help"; search.value = h.search || ""; search.setAttribute("aria-label", "Search Help");
  const list = document.createElement("div"); list.id = "playerhelplist";
  const renderList = () => {
    list.innerHTML = "";
    if (!h.entries) { list.appendChild(head("Loading Help…")); return; }
    if (!h.entries.length) { list.appendChild(head("Help couldn't be loaded")); return; }
    const shown = playerHelpSearch(h.entries, h.search);
    if (!shown.length) { list.appendChild(playerEmpty("No match", "No match for “" + h.search.trim() + "”. Try one word, such as playlist or volume.")); return; }
    for (const e of shown) {
      const t = document.createElement("button"); t.className = "pshelptitle"; t.textContent = playerHelpShownTitle(e.title); t.setAttribute("aria-expanded", String(!!h.search));
      const d = p(e.body); d.style.display = h.search ? "" : "none"; // a search shows its hits
      t.addEventListener("click", () => { const open = d.style.display === "none"; d.style.display = open ? "" : "none"; t.setAttribute("aria-expanded", String(open)); });
      list.append(t, d);
    }
  };
  search.addEventListener("input", () => { h.search = search.value; renderList(); });
  body.append(head("HELP"), search, list);
  renderList();
  body.appendChild(head("ABOUT · NIGHT ROLL RETRO PLAYER"));
  body.appendChild(p("Plays the music files you import — sound-chip formats and MIDI — through its own emulation of the original sound chips, and shows every note on a piano roll while it plays."));
  body.appendChild(p("Formats: " + FORMATS + ". Files stay on this device; nothing is uploaded and nothing is downloaded" + (cloudPlugin() ? ", unless you turn on Settings › iCloud: then the files you import are also kept in your own private iCloud, and games from your other iPhone or iPad can come onto this one" : "") + ". Import your own files from Files or any app's share sheet."));
  body.appendChild(p("Chip formats: " + Object.values(CHIPS).map(c => c.label).join(", ") + "."));
  body.appendChild(p("Bundled starters are public-domain piano pieces (Bach, Beethoven, Satie), included so the player has something to play on day one."));
  body.appendChild(p(PLAYER_HOUSE.label + ": Lantern Keep, Pocket Tides and Glass Meridian are Night Roll's own albums, not games: original songs written in Night Roll, played here with the same instruments they were written on."));
  body.appendChild(p("Songs that come with the app: each one's composer, licence and source are in Settings, and on the player while it plays."));
  body.appendChild(p("Instrument samples: FluidR3_GM, Copyright (c) 2000-2002, 2008 Frank Wen, MIT License, rendered to single notes by Benjamin Gleitzman (midi-js-soundfonts)."));
  body.appendChild(p(ARCHIVE_CREDIT));
  body.appendChild(p("Night Roll, the piano-roll editor these tools come from, is a separate iPad app."));
  body.appendChild(nrAppsBlock(null, true)); // the other Night Roll apps, with App Store links
}

// The header brand every Night Roll app wears (Josh #1849; native twin: NightRollUI's BrandBar): the mascot, then
// "NIGHT // ROLL  RETRO PLAYER". The mascot is icons/icon-192.png, which the --player package fills with Spoony the bard
// (icons/player/); sizes are css/app.css's .brand rules.
export function playerBrandPaint(brand) {
  brand.innerHTML = "";
  const img = document.createElement("img");
  img.className = "brandmark"; img.src = "icons/icon-192.png"; img.alt = ""; img.width = 32; img.height = 32;
  const word = document.createElement("span"); word.className = "brandword";
  const slash = document.createElement("span"); slash.className = "brandslash"; slash.textContent = "//";
  const appName = document.createElement("span"); appName.className = "brandapp"; appName.textContent = "RETRO PLAYER";
  word.append("NIGHT ", slash, " ROLL", appName);
  brand.append(img, word);
}

// ---- wiring
export function initPlayer1() {
  nowPlayingLatencyWatch(sec => { S.outLatencyNative = sec; }); // every edition: the playhead follows the ear (Josh #1921; the DAW shell answers too)
  if (!PLAYER) return;
  playerPrefsLoad();
  const brand = typeof document.querySelector === "function" ? document.querySelector(".brand") : null; // the vm harness has no querySelector
  if (brand) playerBrandPaint(brand);
  $("playerlib").addEventListener("click", () => playerLibraryOpen());
  $("playerimport").addEventListener("click", () => playerImportTap());
  $("playersearchbtn").addEventListener("click", () => playerSearchTap());
  $("playertabs").addEventListener("scroll", playerTabsFade, {passive: true});
  $("playertabs").addEventListener("click", e => { const go = e.target && e.target.closest && e.target.closest(".pstabgo"); if (go) playerTabsStep(go.classList.contains("back") ? -1 : 1); });
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("resize", playerTabsFade);
  $("playermenu").addEventListener("click", e => { if (e.target === e.currentTarget && !(e.detail > 0 && playerHoldLifting())) playerMenuClose(); }); // the hold's own lift over the backdrop is not a dismiss (UI review 2)
  $("playermenuclose").addEventListener("click", () => playerMenuClose());
  $("playermenu").addEventListener("keydown", e => { // Tab stays inside the open sheet (the bar's controls sit outside the inert page)
    if (e.key !== "Tab") return;
    const all = playerMenuStops();
    if (!all.length) return;
    const at = all.indexOf(document.activeElement), last = all.length - 1;
    if (e.shiftKey && at <= 0) { e.preventDefault(); all[last].focus({preventScroll: true}); }
    else if (!e.shiftKey && (at === -1 || at === last)) { e.preventDefault(); all[0].focus({preventScroll: true}); }
  });
  document.addEventListener("focusin", e => { // focus that still slips out (a browser's own stop) comes back to the sheet's first control
    const ov = $("playermenu"); if (!ov || !ov.classList.contains("on") || ov.contains(e.target)) return;
    const all = playerMenuStops(); if (all.length) all[0].focus({preventScroll: true});
  });
  // playerMenuA11y on every open and close: wm.js's backdrop and Escape close the list without playerMenuClose
  if (typeof MutationObserver === "function") new MutationObserver(() => playerMenuA11y()).observe($("playermenu"), {attributes: true, attributeFilter: ["class"]});
  if (typeof MutationObserver === "function") new MutationObserver(() => playerSheetSync()).observe($("playersheet"), {attributes: true, attributeFilter: ["class"]});
  if (typeof ResizeObserver === "function") { // the notes' box changes with the bar, the dock and the window; the "…" list with its words
    new ResizeObserver(() => { if (S.player.sheetMode === "side") playerSideMeasure(); else playerRollFit(); }).observe($("songcenter"));
    new ResizeObserver(() => playerRollFit()).observe($("rollwrap")); // the line over the notes comes and goes (./lanes.js)
    new ResizeObserver(() => playerMenuPlace()).observe($("playermenubox"));
  }
  document.addEventListener("pointerdown", e => { S.player.pressX = e.clientX; }, true);
  $("playerbody").addEventListener("scroll", () => { S.player.libScrolledAt = performance.now(); if (S.player.jumpSync) S.player.jumpSync(); }, {passive: true}); // playerLongPress: a scroll ends any press
  $("imppplay").addEventListener("click", () => { playerPlayImported(); });
  const fxPlay = $("imppfxplay"); if (fxPlay) fxPlay.addEventListener("click", () => { playerSetFx("play"); impPlayerPaint(); }); // the finished import's one line about effects (#1630 §3.5)
  $("playernowbtn").addEventListener("click", () => playerSideToggle("queue"));
  $("playerfav").addEventListener("click", () => { if (S.currentPath) playerFavTap(S.currentPath, songTitleOf(S.currentPath)); }); // the playing song's heart
  $("playerplay").addEventListener("click", () => playerToggle());
  $("playerprev").addEventListener("click", playerPrev);
  $("playernext").addEventListener("click", playerNext);
  $("playershuffle").addEventListener("click", () => playerSetShuffle(!S.player.shuffle));
  $("playerrepeat").addEventListener("click", playerCycleRepeat);
  $("playertracks").addEventListener("click", () => playerSideToggle("tracks"));
  $("playerqueue").addEventListener("click", () => playerSideToggle("queue"));
  $("playerspeed").addEventListener("click", () => { if ($("playerspeedpop").hidden) playerSpeedOpen(); else playerSpeedClose(); });
  $("playersettings").addEventListener("click", () => playerSheetOpen("settings"));
  $("playerclose").addEventListener("click", playerSheetClose);
  $("playerstripmain").addEventListener("click", playerSheetClose); // the strip: back to the roll
  $("playerstripplay").addEventListener("click", () => playerToggle());
  // not while the "…" list is open: a mouse held on a row (long press) and let go over the list sends its click to
  // their common parent — this sheet — and would close both
  $("playersheet").addEventListener("click", e => { if (e.target === e.currentTarget && !$("playermenu").classList.contains("on")) playerSheetClose(); });
  for (const t of PLAYER_TABS) $("ptab-" + t).addEventListener("click", () => { S.player.tab = t; S.discover.page = null; if (t === "discover") findClose(); if (t === "help") S.player.help.stale = true; $("playerbody").scrollTop = 0; S.player.libAtFocus = t === "library"; playerSheetRender(); }); // Help asks the device again each time it opens: the answer changes when a setting does
  initPlayerHelpModel();
  initListen1(); // listening time and plays: read once the song store answers; written on hide (./listen.js)
  initLists1(() => { playerBar(); if ($("playersheet").classList.contains("on")) playerSheetRender(); }); // favorites and playlists (./lists.js): the dock heart and an open page drawn again once they load
  initRating1(); // the App Store's rating prompt: when he last touched the screen (./rating.js)
  initCloud1(); // Settings › iCloud: wakes the shell 3 s after boot and on each return to the app, never on the launch path
  // the lock screen's, the car's and the headphones' ⏭ ⏮ are the bar's own playerNext / playerPrev: a run is built
  // from a game's songs, never its sound effects (#1629), so a remote ⏭ or shuffle skips them the same way. A song
  // still loading counts as playing: a remote pause cancels it, as the bar's own ▶ does
  nowPlayingHandlers({play: () => { if (!S.playing && !play.waiting) playerToggle(); }, pause: () => { if (S.playing || play.waiting) playerToggle(); }, toggle: playerToggle, next: playerNext, prev: playerPrev, stop: () => { if (S.playing) stop(); playerBar(); }});
  nowPlayingCarPlayHooks({games: playerGames, play: playerCarPlayPlay, lists: playerCarPlayLists}); // play: a game's id, or "fav" / "list:<id>"
  // Not while the import screen covers the Library: a job changes a hundred times a song, and each render rebuilt
  // every game and song button of a sheet nobody could see — the thread was busy and WebKit dropped taps on the
  // import screen as hovers over changing content (Josh, iPad, 2026-11-29: "every fifth or tenth click"). Done
  // opens the Library, which draws it then.
  const libShown = () => $("playersheet").classList.contains("on") && (S.player.tab === "library" || S.player.tab === "discover" && !findTyping()); // the first page lists the same games; never under his keyboard
  jobsOnChange(() => { if (S.impQueue && !S.impQueue.done) return; if (libShown()) playerSheetRender(); else findRedraw(); });
  window.addEventListener("nr-inbox-changed", () => { if ((!S.impQueue || S.impQueue.done) && $("playersheet").classList.contains("on") && S.player.tab === "library") playerSheetRender(); }); // the Import folder's lines
  // the footer (where setInfo writes) is hidden here: its line shows under the bar instead; the same tick keeps the
  // bar and the lock screen current and starts "Capture all" the moment a chip import opens (one tap from Files to music)
  // the line is a passing toast over the roll (.stale hides it after 4 s)
  let lastInfo = null, lastKey = null, lastPlaying = null, lastWaiting = false, infoAt = 0;
  setInterval(() => {
    if (S.infoFull !== lastInfo) { lastInfo = S.infoFull; infoAt = Date.now(); $("playerstatus").textContent = /^tap a note$/.test(S.infoFull || "") ? "" : (S.infoFull || ""); } // the DAW's idle hint is an editor's
    $("playerstatus").classList.toggle("stale", Date.now() - infoAt > (S.infoFull && S.infoFull === S.impCheck.line ? 9000 : 4000)); // what is wrong with a new album comes when he is not waiting for it: longer
    // the sheet covers that line: a fresh one shows under the sheet's tabs too ("nothing to import in that archive"
    // after a hand-over while the Library is open said nothing at all), then goes
    const sheetLine = Date.now() - infoAt < (S.infoFull && S.infoFull === S.impCheck.line ? 9000 : 6000) ? $("playerstatus").textContent : "";
    if ($("playersheetstatus").textContent !== sheetLine) playerSheetSay(sheetLine);
    const moved = S.currentPath !== lastKey;
    if (moved) { const kept = S.blind.at; S.blind.at = null; S.player.np = null; S.player.pausedAt = kept && kept.path === S.currentPath ? kept.sec : 0; S.player.posKey = S.currentPath; } // before the bar reads it: the last song's spot is not this one's
    else if (S.playing) S.player.pausedAt = 0; // a seek leaves its spot there: at the song's end it would read as a pause
    playerProgress();
    const snap = listenSnap(playerSongLen()); listenTick(S.blind.quiet ? {...snap, playing: false} : snap); // listening time and plays (./listen.js): only while the song really rolls; a blind test's tune is a question, not a listen
    if (!S.blind.on) ratingTick(!!(S.playing || play.waiting)); // the App Store's rating prompt, after a list played to its end (./rating.js)
    listQueuePrune(); // a song taken out of the playing list leaves the run once it has stopped playing
    impReadTick(); if (S.readAgain.run || S.readAgain.held) playerCheckPaint(); // its counts on the game's page
    levelAheadTick(); // the songs that play next are measured, so each begins at its own level
    impCheckTick(); // the albums that came in are tested while nothing plays (import/import-check.js)
    if (S.impSwap && !S.blind.quiet) impSwapDue(); // a replaced song that was playing opens as its successor once paused or done
    coversRetryDue(); // box art that failed with the device online tries again after a while (./covers.js)
    if (moved || !!S.playing !== lastPlaying) { lastKey = S.currentPath; lastPlaying = !!S.playing; playerBar(); if (moved && $("playersheet").classList.contains("on") && (S.player.tab === "queue" || S.player.tab === "tracks")) playerSheetRender(); }
    else if (!!play.waiting !== lastWaiting || playerNowDrifted()) playerBar();
    else { playerMarksSync(); playerSideRefresh(); } // a voice muted in Scopes or in the notes
    lastWaiting = !!play.waiting;
    if (S.nsfSess && !S.nsfSess.playerAuto && !(S.impQueue && !S.impQueue.done)) { S.nsfSess.playerAuto = true; const b = $("impall"); if (b && !jobsFind("capture", null, true)) b.click(); }
  }, 500);
  initPlayerScrub();
  initPlayerKeys();
  playerLayout();
  // songs imported before the effect verdict get it once (capture.js impEffectsBackfill); not under a running import
  setTimeout(() => kvOpen().then(() => { if (impRunning() || !songLS.absentIsGone()) { impCheckBoot(); return; } impEffectsBackfill().then(n => { if (n && $("playersheet").classList.contains("on") && S.player.tab === "library") playerSheetRender(); }, () => {})
    .then(() => impCreditsBackfill()).then(n => { if (n && $("playersheet").classList.contains("on") && S.player.tab === "library") playerSheetRender(); }, () => {}) // then the composer credits (capture.js impCreditsBackfill: only while the song store is live)
    .then(() => { impCheckBoot(); playerCheckPaint(); }); }), 3000); // songs an older reader read wrong wait until they are opened or played (import/read-again.js)
  // the Library opened while the song store was still opening says "Loading your library…": drawn again once it answers,
  // and when another tab of the web player changed the list
  const libRedraw = () => { if (libShown() && !(S.impQueue && !S.impQueue.done)) playerSheetRender(); };
  kvOpen().then(libRedraw);
  initCovers1(kvOpen()); // box art: the rows load once the song store answers, then one scan (./covers.js)
  songLSOnRemote(libRedraw);
  if (typeof window !== "undefined" && window.addEventListener) { window.addEventListener("resize", playerLayout); document.addEventListener("visibilitychange", () => { if (!document.hidden) playerLayout(); }); }
  // A start plays nothing, so it shows covers (retro-player#24): the front page (Discover's tab), or the Library or
  // Playlists when that was open as the app was left. The last song waits in the strip under it, and on an iPad the column
  // beside the notes comes back as the page closes. It opens once, with the Library known (the song store and the
  // catalog), so nothing jumps; not over music that started meanwhile or over an import
  try { S.discover.fresh = !localStorage.getItem("ff1roll-lastsong"); } catch (err) { S.discover.fresh = true; } // private mode; fresh: the open song is not one he chose
  const t0 = Date.now(), first = frontStart(S.discover.fresh ? "" : frontLeft());
  const tryOpen = () => {
    const late = Date.now() - t0 > 4000, known = songLS.ready() && S.bootMarks.catalog != null && (S.discover.cat || S.discover.failed);
    if (!known && !late) { setTimeout(tryOpen, 60); return; }
    S.player.started = true;
    const cur = S.currentPath ? playerGameOf(S.currentPath) : null;
    if (cur && !cur.local && !listenRow(S.currentPath)) S.discover.fresh = true; // the app's own song, never heard: it was opened by an earlier start, not by him, so the strip does not offer it
    playerBar();
    if ($("playersheet").classList.contains("on") || S.playing || play.waiting || (S.albumRun && S.albumRun.album === "queue") || impRunning()) return; // he, or a file handed over, was first ("queue": a run started here, not one the boot armed again)
    playerSheetOpen(first === "discover" && !S.discover.cat ? "library" : first);
  };
  setTimeout(tryOpen, 60);
}
