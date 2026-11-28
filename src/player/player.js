// src/player/player.js (layer 4) — the Night Roll Retro Player
// (docs/plans/2026-11-28-retro-player.md): what the "player" edition adds on
// top of the DAW's engine. Everything editor-shaped is hidden by css/app.css
// under body[data-edition="player"]; this module gives the listener a front
// door (the Library), a queue over album play (S.albumRun with the queue as
// its list — pass counting, fade, prev/next and wrap already live there),
// shuffle/repeat, a loop count and fade, per-track mute/solo/volume for the
// SESSION (never a track: annotation — a listener does not edit a song), the
// Roll/Fall visual, and the lock-screen controls (./nowplaying.js). Every
// init here is a no-op outside the player edition.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { setInfoImpl as setInfo, drawImpl as draw } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { stop, play, playSec, albumStrip } from "../audio/transport.js";
import { updateTrackGains } from "../audio/engine.js";
import { CHIPS } from "../audio/chip.js";
import { albumPlayIdx, albumClear, albumNext, albumPrev } from "../session/album.js";
import { localFolders } from "../session/files.js";
import { albumEffectiveOrder } from "../model/album-order.js";
import { segTitle, titleCaseSlug, folderOf, FOLDER_NAMES } from "../model/catalog.js";
import { isCaptureKey } from "../model/provenance.js";
import { recentSongs } from "../platform/base.js";
import { draftStoreKey, idbDraftDelete } from "../platform/storage.js";
import { jobsOnChange, jobsFind } from "../model/jobs.js";
import { applyInst } from "../ui/chrome.js";
import { nowPlayingUpdate, nowPlayingHandlers } from "./nowplaying.js";
import { instRange, drawInst } from "../render/instrument.js";
import { trackColor } from "../render/roll.js";
import { PIANO_WHITES } from "../ui/piano.js";

const PREF = "nr-player-"; // device-local prefs: loop count, fade, repeat, shuffle, view (UI toggles, never song state)
export const PLAYER_TABS = ["library", "queue", "tracks", "settings", "about"];
export const REPEAT_MODES = ["all", "one", "off"];
export const FORMATS = "NSF · NSFe · GBS · SPC · VGM · VGZ · PSF · PSF2 · USF · MIDI · zip";

export function playerPrefsLoad() {
  const p = S.player;
  try {
    const passes = localStorage.getItem(PREF + "passes"); if (passes) p.passes = passes === "inf" ? Infinity : Math.max(1, Math.min(9, +passes || 2));
    const fade = localStorage.getItem(PREF + "fade"); if (fade !== null && Number.isFinite(+fade)) p.fade = Math.max(0, Math.min(10, +fade));
    const rep = localStorage.getItem(PREF + "repeat"); if (REPEAT_MODES.includes(rep)) p.repeat = rep;
    p.shuffle = localStorage.getItem(PREF + "shuffle") === "1";
    p.view = localStorage.getItem(PREF + "view") === "fall" ? "fall" : "roll";
  } catch (err) { /* private mode: defaults */ }
}
export function playerPrefsSave() {
  const p = S.player;
  try {
    localStorage.setItem(PREF + "passes", p.passes === Infinity ? "inf" : String(p.passes));
    localStorage.setItem(PREF + "fade", String(p.fade));
    localStorage.setItem(PREF + "repeat", p.repeat);
    localStorage.setItem(PREF + "shuffle", p.shuffle ? "1" : "0");
    localStorage.setItem(PREF + "view", p.view);
  } catch (err) { /* private mode */ }
}

// ---- the library model: games → tracks, from the bundled catalog and this device's imports
export function playerGames() {
  const out = [];
  for (const [album, list] of Object.entries(S.CATALOG)) {
    if (!list || !list.length) continue;
    out.push({id: "pub:" + album, title: album, system: "", local: false, songs: albumEffectiveOrder(album).map(([t, p]) => [t, p])});
  }
  const folders = localFolders();
  for (const [folder, keys] of Object.entries(folders)) {
    if (!keys.length) continue;
    const capture = keys.every(isCaptureKey);
    const songs = keys.slice().sort((a, b) => capture ? a.localeCompare(b, undefined, {numeric: true}) : songTitleOf(a).localeCompare(songTitleOf(b))).map(k => [songTitleOf(k), k]);
    const top = folder.split("/")[0];
    out.push({id: "loc:" + folder, folder, title: segTitle(folder) || titleCaseSlug(folder.split("/").pop()), system: FOLDER_NAMES[top] || "", local: true, songs});
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, undefined, {numeric: true, sensitivity: "base"}));
}
export function playerFilter(games, q) { // a search hits the game, its system, or a track title; a hit on the game keeps every track
  q = (q || "").trim().toLowerCase();
  if (!q) return games;
  const out = [];
  for (const g of games) {
    if ((g.title + " " + g.system).toLowerCase().includes(q)) { out.push(g); continue; }
    const songs = g.songs.filter(([t]) => t.toLowerCase().includes(q));
    if (songs.length) out.push({...g, songs});
  }
  return out;
}
export function gameOfPath(games, path) { return games.find(g => g.songs.some(([, p]) => p === path)) || null; }

// ---- the queue: an album run whose list is ours
export function shuffled(list, firstPath) { // Fisher–Yates; the song that is playing stays first so the ear hears no jump
  const rest = list.filter(([, p]) => p !== firstPath);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const first = list.find(([, p]) => p === firstPath);
  return first ? [first, ...rest] : rest;
}
export function playerQueueStart(songs, idx) {
  if (!songs || !songs[idx]) return;
  const path = songs[idx][1];
  S.player.queueOrig = songs.map(s => [s[0], s[1]]);
  const list = S.player.shuffle ? shuffled(S.player.queueOrig, path) : S.player.queueOrig.slice();
  const at = list.findIndex(([, p]) => p === path);
  S.albumRun = {album: "queue", list, idx: Math.max(0, at), passes: S.player.passes, gen: 0};
  albumStrip();
  playerSheetClose();
  return albumPlayIdx(Math.max(0, at));
}
export function playerQueueFromCurrent() { // Prev/Next with no run: the game the open song belongs to becomes the queue
  const games = playerGames();
  const g = gameOfPath(games, S.currentPath);
  if (!g) return null;
  const songs = g.songs;
  const at = songs.findIndex(([, p]) => p === S.currentPath);
  S.player.queueOrig = songs.map(s => [s[0], s[1]]);
  const list = S.player.shuffle ? shuffled(S.player.queueOrig, S.currentPath) : S.player.queueOrig.slice();
  S.albumRun = {album: "queue", list, idx: Math.max(0, list.findIndex(([, p]) => p === S.currentPath)), passes: S.player.passes, gen: 0};
  albumStrip();
  return at;
}
export function playerNext() { if (!S.albumRun && playerQueueFromCurrent() === null) return; albumNext(); playerBar(); }
export function playerPrev() { if (!S.albumRun && playerQueueFromCurrent() === null) return; albumPrev(); playerBar(); }
export function playerToggle() { // play/pause: inside a run that is pause/resume (the run stays); a paused song keeps its place
  if (S.playing) { S.player.pausedAt = playSec(); stop(); }
  else play(S.player.pausedAt || 0, {noCountIn: true}).catch(() => { /* audio context refusal: ▶ in the app says so */ });
  S.player.pausedAt = 0;
  playerBar();
}
export function playerSetShuffle(on) {
  S.player.shuffle = !!on;
  const run = S.albumRun;
  if (run && S.player.queueOrig) {
    const cur = run.list[run.idx] && run.list[run.idx][1];
    run.list = on ? shuffled(S.player.queueOrig, cur) : S.player.queueOrig.map(s => [s[0], s[1]]);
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
  setInfo(S.player.repeat === "all" ? "repeat: the whole queue, round and round" : S.player.repeat === "one" ? "repeat: this song" : "repeat off: the queue stops after its last song");
}
export function playerSetPasses(n) { // 1…9 or Infinity; a running queue takes it from its next song
  S.player.passes = n;
  if (S.albumRun) S.albumRun.passes = n;
  playerPrefsSave();
}
export function playerSetFade(sec) { S.player.fade = Math.max(0, Math.min(10, +sec || 0)); playerPrefsSave(); }
export function playerSetView(v) { // "roll" | "fall": Fall is the Synthesia-style drop onto the piano keys (render/roll.js drawFall)
  S.player.view = v === "fall" ? "fall" : "roll";
  const fall = S.player.view === "fall";
  S.fallOn = fall;
  if (fall) S.instTab = "piano";
  S.instOpen = fall;
  applyInst();
  draw();
  playerFitPiano();
  playerPrefsSave();
  playerBar();
}

// Fall on a phone: the keys narrow until the song's whole range fits the window (every note lands on a key you can
// see) — never wider than the finger size, never narrower than 12 px; Roll puts the DAW's own key width back
export function playerFitPianoBase(W, lo, hi) {
  const n = PIANO_WHITES.filter(p => p >= lo && p <= hi).length + 1;
  return Math.max(12, Math.min(W < 480 ? 36 : 44, W / Math.max(1, n)));
}
export function playerFitPiano() {
  if (S.player.view !== "fall") { if (S.pianoKeyBase) { S.pianoKeyBase = null; draw(); drawInst(); } return; }
  const wrap = $("instwrap"); const W = (wrap && wrap.clientWidth) || 0;
  if (!W) return;
  const [lo, hi] = instRange();
  const base = playerFitPianoBase(W, lo, hi);
  if (base === S.pianoKeyBase) return;
  S.pianoKeyBase = base;
  S.instScroll = null; // instScrollNow: the window starts at the range's low C
  draw();
  drawInst();
}

// ---- per-track mute / solo / volume: this session only
export function playerTrackMute(ti) { const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false}); st.muted = !st.muted; updateTrackGains(); draw(); }
export function playerTrackSolo(ti) { const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false}); st.solo = !st.solo; updateTrackGains(); draw(); }
export function playerTrackVol(ti, v) { const tr = S.song && S.song.tracks[ti]; if (!tr) return; tr.vol = +v === 1 ? undefined : Math.max(0, Math.min(1.5, +v)); updateTrackGains(); }

// ---- removing an imported game: the device's captures of it, nothing else (the user's own import; tap twice)
export function playerRemoveGame(game) {
  if (!game || !game.local) return;
  const keys = game.songs.map(([, k]) => k);
  if (S.albumRun && S.albumRun.list.some(([, p]) => keys.includes(p))) { stop(); albumClear(); }
  for (const k of keys) {
    for (const pre of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-", "ff1roll-edits-"]) { try { localStorage.removeItem(pre + k); } catch (err) { /* private mode */ } }
    idbDraftDelete(k);
  }
  setInfo("removed " + game.title + " from this device");
}

// ---- the bar under the transport and the sheet
const $ = id => document.getElementById(id);
export function playerSheetOpen(tab) {
  if (tab) S.player.tab = tab;
  $("playersheet").classList.add("on");
  playerSheetRender();
}
export function playerSheetClose() { const el = $("playersheet"); if (el) el.classList.remove("on"); }
export function playerBar() {
  const run = S.albumRun;
  const now = $("playernow"); if (!now) return;
  const game = S.currentPath ? gameOfPath(playerGames(), S.currentPath) : null;
  now.textContent = S.currentPath ? songTitleOf(S.currentPath) + (game ? " · " + game.title : "") : "Night Roll Retro Player";
  $("playerpos").textContent = run ? (run.idx + 1) + "/" + run.list.length : "";
  $("playershuffle").classList.toggle("on", S.player.shuffle);
  $("playershuffle").setAttribute("aria-pressed", String(S.player.shuffle));
  const rep = $("playerrepeat");
  rep.classList.toggle("on", S.player.repeat !== "off");
  rep.textContent = S.player.repeat === "one" ? "🔂" : "🔁";
  rep.setAttribute("aria-label", "Repeat: " + (S.player.repeat === "all" ? "all" : S.player.repeat === "one" ? "this song" : "off"));
  $("playerviewglyph").textContent = S.player.view === "fall" ? "▼" : "▦";
  $("playerviewlbl").textContent = S.player.view === "fall" ? "Fall" : "Roll";
  nowPlayingUpdate({title: S.currentPath ? songTitleOf(S.currentPath) : "", artist: game ? game.title : "", album: "Night Roll Retro Player", playing: !!S.playing});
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
  for (const t of PLAYER_TABS) { const b = $("ptab-" + t); if (b) { b.classList.toggle("on", S.player.tab === t); b.setAttribute("aria-selected", String(S.player.tab === t)); } }
  body.innerHTML = "";
  const tab = S.player.tab;
  if (tab === "library") renderLibrary(body);
  else if (tab === "queue") renderQueue(body);
  else if (tab === "tracks") renderTracks(body);
  else if (tab === "settings") renderSettings(body);
  else renderAbout(body);
}
function head(text) { const h = document.createElement("div"); h.className = "pshead"; h.textContent = text; return h; }
function renderLibrary(body) {
  const games = playerGames();
  const row = document.createElement("div"); row.className = "row";
  const search = document.createElement("input"); search.type = "search"; search.placeholder = "Search games and tracks"; search.value = S.player.search || ""; search.setAttribute("aria-label", "Search the library"); search.style.flex = "1";
  search.addEventListener("input", () => { S.player.search = search.value; renderList(); });
  const imp = document.createElement("button"); imp.className = "primary"; imp.textContent = "＋ Import files…"; imp.addEventListener("click", () => $("fileinput").click());
  row.append(search, imp);
  body.appendChild(row);
  const live = jobsFind("capture", null, true);
  if (live) { const p = document.createElement("div"); p.className = "meta pstatus"; p.textContent = "⏳ importing " + live.title + " — tracks appear as they finish"; body.appendChild(p); }
  const list = document.createElement("div"); list.id = "playerlist"; body.appendChild(list);
  const renderList = () => {
    list.innerHTML = "";
    const shown = playerFilter(games, S.player.search);
    if (!games.length) { list.appendChild(head("Nothing here yet — Import files… takes " + FORMATS)); return; }
    if (!shown.length) { list.appendChild(head("No match")); return; }
    const recent = recentSongs().filter(p => gameOfPath(games, p)).slice(0, 5);
    if (!S.player.search && recent.length) {
      list.appendChild(head("RECENT"));
      for (const p of recent) { const g = gameOfPath(games, p); list.appendChild(item("▶ " + songTitleOf(p) + "  · " + g.title, () => playerQueueStart(g.songs, g.songs.findIndex(([, x]) => x === p)))); }
    }
    for (const g of shown) {
      const sec = document.createElement("div"); sec.className = "psgame";
      const h = document.createElement("div"); h.className = "psgamehead";
      const t = document.createElement("button"); t.className = "psgametitle"; t.setAttribute("aria-expanded", "false");
      t.textContent = g.title + (g.system ? "  · " + g.system : "") + "  (" + g.songs.length + ")";
      const tracks = document.createElement("div"); tracks.className = "pstracks"; tracks.style.display = "none";
      t.addEventListener("click", () => { const open = tracks.style.display === "none"; tracks.style.display = open ? "" : "none"; t.setAttribute("aria-expanded", String(open)); });
      const playAll = document.createElement("button"); playAll.textContent = "▶"; playAll.setAttribute("aria-label", "Play " + g.title); playAll.addEventListener("click", () => playerQueueStart(g.songs, 0));
      const shuf = document.createElement("button"); shuf.textContent = "🔀"; shuf.setAttribute("aria-label", "Shuffle " + g.title); shuf.addEventListener("click", () => { playerSetShuffle(true); playerQueueStart(g.songs, Math.floor(Math.random() * g.songs.length)); });
      h.append(t, playAll, shuf);
      if (g.local) {
        const del = document.createElement("button"); del.textContent = "✕"; del.setAttribute("aria-label", "Remove " + g.title + " from this device"); del.className = "psdel";
        del.addEventListener("click", () => {
          if (S.player.armed !== g.id) { S.player.armed = g.id; del.textContent = "Remove? tap again"; return; }
          S.player.armed = null; playerRemoveGame(g); playerSheetRender(); playerBar();
        });
        h.appendChild(del);
      }
      sec.appendChild(h);
      g.songs.forEach(([title, path], i) => {
        tracks.appendChild(item((path === S.currentPath ? "▶ " : "") + title, () => playerQueueStart(g.songs, i), path === S.currentPath ? "on" : ""));
      });
      if (S.player.search) tracks.style.display = ""; // a search shows its hits
      sec.appendChild(tracks);
      list.appendChild(sec);
    }
  };
  renderList();
}
function renderQueue(body) {
  const run = S.albumRun;
  if (!run) { body.appendChild(head("No queue — pick a game or a track in the Library")); return; }
  body.appendChild(head("QUEUE · " + run.list.length + " tracks" + (S.player.shuffle ? " · shuffled" : "") + " · repeat " + S.player.repeat));
  run.list.forEach(([title, path], i) => body.appendChild(item((i === run.idx ? "▶ " : (i + 1) + ". ") + title, () => { albumPlayIdx(i); playerSheetClose(); }, i === run.idx ? "on" : "")));
  body.appendChild(item("✕ Clear the queue (this song keeps playing)", () => { albumClear(); playerBar(); playerSheetRender(); }, "dim"));
}
function renderTracks(body) {
  if (!S.song) { body.appendChild(head("No song open")); return; }
  body.appendChild(head("TRACKS · M mutes · S solos · the slider is this track's volume (for this listen)"));
  S.song.tracks.forEach((tr, ti) => {
    const st = S.trackState[ti] || {muted: false, solo: false};
    const row = document.createElement("div"); row.className = "pstrack";
    const dot = document.createElement("span"); dot.className = "psdot"; dot.style.background = trackColor(ti); // the roll's own color for this track
    const name = document.createElement("span"); name.className = "psname"; name.textContent = tr.name || ("track " + (ti + 1));
    const m = document.createElement("button"); m.textContent = "M"; m.className = st.muted ? "on" : ""; m.setAttribute("aria-pressed", String(!!st.muted)); m.setAttribute("aria-label", "Mute " + name.textContent);
    m.addEventListener("click", () => { playerTrackMute(ti); renderTracksRefresh(body); });
    const s = document.createElement("button"); s.textContent = "S"; s.className = st.solo ? "on" : ""; s.setAttribute("aria-pressed", String(!!st.solo)); s.setAttribute("aria-label", "Solo " + name.textContent);
    s.addEventListener("click", () => { playerTrackSolo(ti); renderTracksRefresh(body); });
    const vol = document.createElement("input"); vol.type = "range"; vol.min = "0"; vol.max = "1.5"; vol.step = "0.05"; vol.value = String(tr.vol === undefined ? 1 : tr.vol); vol.setAttribute("aria-label", "Volume of " + name.textContent);
    vol.addEventListener("input", () => playerTrackVol(ti, vol.value));
    row.append(dot, name, m, s, vol);
    body.appendChild(row);
  });
}
function renderTracksRefresh(body) { body.innerHTML = ""; renderTracks(body); }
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
  fr.append(fade, fl);
  body.appendChild(fr);
  body.appendChild(head("SPEED · the speedometer in the top row: 25–200 %, pitch kept"));
  body.appendChild(head("VISUAL · " + (S.player.view === "fall" ? "Fall: notes drop onto the piano keys as they sound" : "Roll: the piano roll with the playhead") + " — the ▦/▼ button switches"));
}
function renderAbout(body) {
  const p = (t, cls) => { const d = document.createElement("p"); d.className = cls || "psabout"; d.textContent = t; return d; };
  body.appendChild(head("NIGHT ROLL RETRO PLAYER"));
  body.appendChild(p("Plays the music files you import — sound-chip formats and MIDI — through its own emulation of the original sound chips, and shows every note on a piano roll while it plays."));
  body.appendChild(p("Formats: " + FORMATS + ". Files stay on this device; nothing is uploaded and nothing is downloaded. Import your own files from Files or any app's share sheet."));
  body.appendChild(p("Chip formats: " + Object.values(CHIPS).map(c => c.label).join(", ") + "."));
  body.appendChild(p("Bundled starters are public-domain piano pieces (Bach, Beethoven, Satie), included so the player has something to play on day one."));
  body.appendChild(p("Night Roll, the piano-roll editor these tools come from, is a separate iPad app."));
}

// ---- wiring
export function initPlayer1() {
  if (!PLAYER) return;
  playerPrefsLoad();
  const brand = typeof document.querySelector === "function" ? document.querySelector(".brand") : null; // the vm harness has no querySelector
  // the brand mark: icons/icon-192.png, which the --player package fills with Spoony the bard (icons/player/)
  if (brand) { brand.innerHTML = ""; const img = document.createElement("img"); img.className = "brandmark"; img.src = "icons/icon-192.png"; img.style.imageRendering = "pixelated"; img.alt = ""; img.width = 28; img.height = 28; brand.append(img, document.createTextNode("RETRO PLAYER")); }
  $("playerlib").addEventListener("click", () => playerSheetOpen("library"));
  $("playerprev").addEventListener("click", playerPrev);
  $("playernext").addEventListener("click", playerNext);
  $("playershuffle").addEventListener("click", () => playerSetShuffle(!S.player.shuffle));
  $("playerrepeat").addEventListener("click", playerCycleRepeat);
  $("playerview").addEventListener("click", () => playerSetView(S.player.view === "fall" ? "roll" : "fall"));
  $("playertracks").addEventListener("click", () => playerSheetOpen("tracks"));
  $("playersettings").addEventListener("click", () => playerSheetOpen("settings"));
  $("playerclose").addEventListener("click", playerSheetClose);
  $("playersheet").addEventListener("click", e => { if (e.target === e.currentTarget) playerSheetClose(); });
  for (const t of PLAYER_TABS) $("ptab-" + t).addEventListener("click", () => { S.player.tab = t; playerSheetRender(); });
  nowPlayingHandlers({play: () => { if (!S.playing) playerToggle(); }, pause: () => { if (S.playing) playerToggle(); }, toggle: playerToggle, next: playerNext, prev: playerPrev, stop: () => { if (S.playing) stop(); playerBar(); }});
  jobsOnChange(() => { if ($("playersheet").classList.contains("on") && S.player.tab === "library") playerSheetRender(); });
  // the footer (where setInfo writes) is hidden here: its line shows under the bar instead; the same tick keeps the
  // bar and the lock screen current and starts "Capture all" the moment a chip import opens (one tap from Files to music)
  let lastInfo = null, lastKey = null, lastPlaying = null;
  setInterval(() => {
    if (S.infoFull !== lastInfo) { lastInfo = S.infoFull; $("playerstatus").textContent = /^tap a note$/.test(S.infoFull || "") ? "" : (S.infoFull || ""); } // the DAW's idle hint is an editor's
    if (S.currentPath !== lastKey || !!S.playing !== lastPlaying) { const moved = S.currentPath !== lastKey; lastKey = S.currentPath; lastPlaying = !!S.playing; playerBar(); if (moved) { S.pianoKeyBase = null; playerFitPiano(); } }
    if (S.nsfSess && !S.nsfSess.playerAuto) { S.nsfSess.playerAuto = true; const b = $("impall"); if (b && !jobsFind("capture", null, true)) b.click(); }
  }, 500);
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("resize", () => { S.pianoKeyBase = null; playerFitPiano(); });
  if (S.player.view === "fall") setTimeout(() => playerSetView("fall"), 0); // after initKeyboard2's own reset of fallOn
  let firstRun = false; try { firstRun = !localStorage.getItem("ff1roll-lastsong"); } catch (err) { /* private mode */ }
  if (firstRun) { // a fresh device: the Library IS the first screen
    const t0 = Date.now();
    const tryOpen = () => { if (Object.keys(S.CATALOG).length || Date.now() - t0 > 4000) playerSheetOpen("library"); else setTimeout(tryOpen, 150); };
    setTimeout(tryOpen, 300);
  }
}
