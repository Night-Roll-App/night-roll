// src/player/blind.js (layer 4) — the Retro Player's blind test (retro-player#25): a tune from the person's own library
// plays, four games are offered, one tap answers. The rules are ./blind-game.js; this is the screen (#playerblind, over
// everything), the sound and the store. All of it is on the device: no request is made for it, nothing is sent.
//
// A tune is opened the way every song is (loadSong, then play), because only that plays a console's own voice. So two marks in
// S.blind keep it a question: `secret` while it is unanswered (nothing on screen, on the lock screen, in the page's title or
// in the status line names it: player.js playerBar, discover.js discoverStrip, ui/chrome.js setInfoImpl, updateSongBtnImpl)
// and `quiet` while any tune of a round is open (Recent, "where you left off", the address and the listening time do not take
// it: platform/base.js, session/song.js, player.js). Leaving puts back the song that was open, paused where it was.
//
// The store is one localStorage key, BLIND_KEY: the round in the middle, the day's round, best scores, days in a row.
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { tickToSec } from "../midi/parse.js";
import { stop, play, playCancel, heardSec, playGateWait, albumStrip } from "../audio/transport.js";
import { ensureAudio } from "../audio/engine.js";
import { chip } from "../audio/chip.js";
import { impReadFirst } from "../import/read-again.js";
import { audioReady } from "../audio/clips.js";
import { songHasAudio } from "../model/song.js";
import { loadSong, reflectSongURL } from "../session/song.js";
import { rememberLastSong } from "../platform/base.js";
import { setInfoImpl as setInfo, updateChipBtnImpl as updateChipBtn, updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { css } from "../render/roll.js";
import { PLAYER_SYSTEMS, playerGames, playerAllGames, playerGameOf, playerGroupId, playerNowArtist, playerSongLen, playerToggle, playerQueueStart, playerBar, playerSheetOpen, playerSheetRender, coverEl, pico, PICO, head, PLAYER_HELP_ACTIONS } from "./player.js";
import { listsSorted, listsFavPaths, listsResolve } from "./lists.js";
import { discoverTrack, discoverMaker } from "./discover.js";
import { laneVoices, laneNotes, laneInView, lanePitch } from "./lanes.js";
import { BLIND_LEN, BLIND_MIN_SEC, BLIND_POINTS, BLIND_FROM_ALL, blindRng, blindRoom, blindRoomLine, blindRound, blindSwap, blindMend, blindAskable, blindWorth, blindHintNext, blindRight, blindAnswer, blindNext, blindOver, blindScore, blindHits, blindRead, blindFinish, blindDay, blindDaysNow, blindDaily, blindStart, blindLead, blindComposer } from "./blind-game.js";

export const BLIND_KEY = "nr-player-blind";
export const BLIND_WAIT_MS = 15000; // the longest wait for a console's voice before the tune starts without it (album.js ALBUM_WAIT_MS)
const BLIND_TRIES = 12;             // tunes that will not do, in a row, before the round gives up
const BLIND_SEC = 6, BLIND_LINE = 0.25; // the hint: seconds of music across, and where "now" is
const BLIND_SKIP_MAX = 400;
const BLIND_EVEN_MS = 6000;         // a song heard for the first time: the wait for its loudness

const blindEl = id => document.getElementById(id);
const bel = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const bbtn = (cls, text, onTap) => { const b = bel("button", cls, text); b.type = "button"; if (onTap) b.addEventListener("click", onTap); return b; };
const plainMotion = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- the store
export function blindStore() {
  if (!S.blind.store) { let t = null; try { t = localStorage.getItem(BLIND_KEY); } catch (err) { t = null; } S.blind.store = blindRead(t); }
  return S.blind.store;
}
export function blindSave() { try { localStorage.setItem(BLIND_KEY, JSON.stringify(blindStore())); return true; } catch (err) { return false; } } // full or private: this launch only

// ---- what a round can draw from: everything, a console, Favorites, a playlist
function blindGameOf(g, songs) { const fx = new Set([...(g.marked || []), ...blindStore().skip]); // no sound effects, and none of the tunes found too short
  return {id: g.id, title: g.title, system: g.system, art: g.art || "", songs: (songs || g.all).filter(([, p]) => !fx.has(p))}; }
export function blindSources() { // [{id, name, where, pool}]; the songs the app itself brings are not the person's games
  const mine = playerGames().filter(g => !g.bundled), out = [{id: BLIND_FROM_ALL, name: "Everything", where: "in your Library", pool: mine.map(g => blindGameOf(g))}];
  for (const sys of PLAYER_SYSTEMS) { const gs = mine.filter(g => playerGroupId(g) === sys.dir); if (gs.length) out.push({id: "sys:" + sys.dir, name: sys.label, where: "for " + sys.label, pool: gs.map(g => blindGameOf(g))}); }
  const games = playerAllGames(), from = paths => { const by = new Map(); for (const x of listsResolve(games, paths)) { if (!by.has(x.g)) by.set(x.g, []); by.get(x.g).push([x.title, x.path]); } return [...by].map(([g, songs]) => blindGameOf(g, songs)); };
  const fav = listsFavPaths();
  if (fav.length) out.push({id: "fav", name: "Favorites", where: "in Favorites", pool: from(fav)});
  for (const l of listsSorted()) out.push({id: "list:" + l.id, name: l.name, where: "in this playlist", pool: from(l.songs)});
  return out.map(s => ({...s, pool: blindAskable(s.pool)}));
}
const blindSourceOf = id => { const all = blindSources(); return all.find(s => s.id === id) || all[0]; };
const blindToday = () => blindDay(new Date());

// ---- Discover's card: the one place it starts from
export function blindCard() {
  const store = blindStore(), day = store.daily && store.daily.day === blindToday() ? store.daily : null, n = blindDaysNow(store.days, blindToday());
  const line = !day ? "Hear a tune, name the game" : blindOver(day) ? "Today: " + blindScore(day) + " of 100" + (n > 1 ? " · " + n + " days in a row" : "") : "Today's ten: question " + (day.at + 1) + " is waiting";
  const b = bbtn("psblindcard", undefined, () => blindOpen()), t = bel("span", "psrowtx"), ic = bel("span", "psblindicon"), go = bel("span", "psdgo", "›");
  ic.innerHTML = pico(BLIND_EAR); ic.setAttribute("aria-hidden", "true"); go.setAttribute("aria-hidden", "true");
  t.append(bel("span", "psrowtitle", "Blind test"), bel("span", "psrowmeta", line));
  b.append(ic, t, go);
  return b;
}
const BLIND_EAR = '<path d="M9 9.2a3.2 3.2 0 1 1 4.7 2.9c-1.1.6-1.7 1.2-1.7 2.4M12 18.3v.2"/><circle cx="12" cy="12" r="10"/>';

// ---- open, leave
export function blindOpen() {
  if (!PLAYER || S.blind.on) return;
  S.blind.on = true; S.blind.phase = "start"; S.blind.round = null; S.blind.result = null; S.blind.bad = [];
  S.blind.focus = document.activeElement || null;
  const box = blindEl("playerblind"); box.hidden = false;
  S.blind.inert = [...((document.body && document.body.children) || [])].filter(e => e !== box && e.id !== "confirmsheet" && !e.inert && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName || ""));
  for (const e of S.blind.inert) e.inert = true; // the keyboard and VoiceOver stay in the test
  S.blind.timer = setInterval(blindTick, 250);
  blindDraw();
}
function blindHide() { // the screen goes; what plays is the caller's
  S.blind.gen++; S.blind.on = S.blind.quiet = S.blind.secret = false;
  clearInterval(S.blind.timer); if (S.blind.raf) cancelAnimationFrame(S.blind.raf); S.blind.raf = 0;
  for (const e of S.blind.inert) e.inert = false;
  S.blind.inert = [];
  blindEl("playerblind").hidden = true;
  blindEl("pblindpage").innerHTML = ""; blindEl("pblindsay").textContent = "";
}
export function blindClose() { // Leave, Done or Escape. A round in the middle is kept
  if (!S.blind.on) return;
  const back = S.blind.back, was = S.blind.focus;
  blindHide();
  if (back) blindPutBack();
  const sheet = blindEl("playersheet");
  if (sheet && sheet.classList.contains("on")) { playerSheetRender(); const card = typeof document.querySelector === "function" && document.querySelector(".psblindcard"); if (card) card.focus({preventScroll: true}); }
  else if (was && was.focus) was.focus({preventScroll: true});
  playerBar();
}
export function blindYield() { // something else is about to play (CarPlay, a list): the test goes, and says where it is
  S.blind.back = null;
  blindHide();
  setInfo("Your blind test is kept. Go on with it under Find a game.");
}
function blindBorrow() { // the open song steps aside for the round
  if (S.blind.back) return;
  S.blind.back = {path: S.currentPath || "", run: S.albumRun, at: S.playing ? heardSec() : S.player.pausedAt || 0};
  if (S.playing) stop(); else if (play.waiting) playCancel();
  S.albumRun = null; albumStrip(); // not albumClear: a relaunch in the middle still finds the queue he had
}
function blindPutBack() { // and comes back, paused where it was
  const b = S.blind.back, tune = S.currentPath; S.blind.back = null;
  if (S.playing) stop(); else if (play.waiting) playCancel();
  S.blind.quiet = S.blind.secret = false;
  S.currentPath = b.path; S.albumRun = b.run; albumStrip();
  updateSongBtn();
  if (b.path) {
    rememberLastSong(b.path); reflectSongURL(b.path);
    const open = () => { const p = loadSong(b.path).catch(() => { /* said by loadSong */ }); S.player.pausedAt = b.at; return p; };
    S.blind.at = {path: b.path, sec: b.at};
    S.blind.putting = S.blind.opening ? S.blind.opening.catch(() => { /* said by loadSong */ }).then(() => { if (S.blind.quiet || (S.currentPath !== b.path && S.currentPath !== tune)) return null; S.currentPath = b.path; updateSongBtn(); rememberLastSong(b.path); reflectSongURL(b.path); return open(); }) : open(); // left while a tune was opening: it lands first, not on top
  } else S.player.pausedAt = 0;
  playerBar();
}

// ---- a round
export function blindBegin(kind, fromId) { // → false when there is not enough to ask
  const store = blindStore(), today = blindToday();
  const src = kind === "day" ? blindSourceOf(BLIND_FROM_ALL) : blindSourceOf(fromId || store.from);
  let round = null;
  if (kind === "day") round = blindDaily(store, src.pool, today);
  else {
    if (store.free && store.free.from === src.id && !blindOver(store.free)) round = store.free;
    else round = store.free = blindRound(src.pool, blindRng(Date.now() + "|" + Math.random()), {from: src.id, name: src.name, skip: store.skip});
  }
  if (round && !blindOver(round)) round = blindMend(round, src.pool, blindRng(today + "|" + round.at), store.skip);
  if (!round) { if (kind === "free") store.free = null; blindSave(); blindDraw(); return false; }
  blindSave();
  S.blind.round = round; S.blind.bad = [];
  if (blindOver(round)) { S.blind.result = null; S.blind.phase = "end"; blindDraw(); return true; }
  ensureAudio(); // on the tap itself: iOS starts sound only from one
  blindBorrow();
  blindAsk();
  return true;
}
const blindItemNow = () => S.blind.round && S.blind.round.items[S.blind.round.at];
export function blindPoolOf(round) { return blindSourceOf(round.kind === "day" ? BLIND_FROM_ALL : round.from).pool; }
// The next question: opens its tune without a word, and starts it where the music is. One that is too short, silent or does
// not open is changed for another before anybody has seen its answers
async function blindAsk() {
  const B = S.blind, gen = ++B.gen, stale = () => B.gen !== gen || !B.on;
  B.quiet = B.secret = true; B.phase = "load"; B.voices = []; B.composer = ""; B.lead = -1;
  B.np = {title: "Blind test", artist: "Question " + (B.round.at + 1) + " of " + BLIND_LEN, album: "Night Roll Retro Player"};
  if (S.playing) stop(); else if (play.waiting) playCancel();
  playerBar(); updateSongBtn();
  blindDraw();
  if (B.putting) { await B.putting; B.putting = null; if (stale()) return; } // the song from before, still being put back: it must not land on the tune
  for (let n = 0; n < BLIND_TRIES; n++) {
    const item = blindItemNow(), ok = await blindLoad(item, stale);
    if (stale()) return;
    if (ok) { blindReady(); return; }
    B.bad.push(item.path);
    if (!blindSwap(B.round, B.round.at, blindPoolOf(B.round), blindRng(item.path), [...blindStore().skip, ...B.bad])) break;
    blindSave();
  }
  B.phase = "stuck"; blindDraw();
}
async function blindLoad(item, stale) { // → true once it sounds
  S.currentPath = item.path; playerBar();
  let opened = false; try { if (!(await impReadFirst(item.path, stale)) || stale()) return false; S.blind.opening = loadSong(item.path); opened = (await S.blind.opening) !== false; } catch (err) { opened = false; }
  S.blind.opening = null;
  if (stale()) return false;
  if (!opened || !S.song || S.songKey !== item.path) return false;
  if (S.song.notesReady) await S.song.notesReady; // its loop, before play reads it
  if (stale()) return false;
  const voices = laneVoices(), len = playerSongLen(), from = blindStart(voices.map(v => blindHeard(v.tis)), len);
  if (len < BLIND_MIN_SEC || from < 0) { const s = blindStore(); s.skip = s.skip.filter(p => p !== item.path).concat(item.path).slice(-BLIND_SKIP_MAX); return false; } // known from now on
  S.blind.voices = voices.map(v => ({...v, lane: laneNotes(S.song, v.tis)}));
  S.blind.from = from;
  S.blind.lead = blindLead(S.blind.voices.map(v => ({notes: v.lane.notes, drums: /drums|samples|noise|percussion/i.test(v.name) || v.tis.some(t => (S.song.tracks[t].notes || []).some(n => n.ch === 9))})), from);
  blindCredit(item);
  await updateChipBtn();
  if (stale()) return false;
  const until = Date.now() + BLIND_WAIT_MS, left = () => Math.max(0, until - Date.now()), wait = p => Promise.race([p, new Promise(r => setTimeout(r, left()))]);
  if (chip.rendering === S.songKey && chip.renderPromise) await wait(chip.renderPromise);
  if (stale()) return false;
  if (songHasAudio()) await wait(audioReady());
  if (stale()) return false;
  // the console's voice comes in pieces and its loudness is known once all are in (audio/levels.js): worth a short wait, or
  // a quiet tune and a loud one follow each other
  const even = Date.now() + BLIND_EVEN_MS;
  while (!chip.loud && chip.stream && chip.stream.fill && chip.stream.key === S.songKey && Date.now() < even) { await new Promise(r => setTimeout(r, 100)); if (stale()) return false; }
  await playGateWait(left());
  if (stale()) return false;
  await play(from, {noCountIn: true, fromHere: true, renderWaitMs: left()});
  return !stale();
}
function blindHeard(tis) { // a voice's notes that make a sound, in seconds
  return tis.flatMap(ti => { const tr = S.song.tracks[ti]; return tr.kind === "audio" ? laneNotes(S.song, ti).notes : (tr.notes || []).filter(n => !n.gone && n.v !== 0).map(n => ({a: tickToSec(S.song, n.t), b: tickToSec(S.song, n.t + n.d)})); });
}
function blindCredit(item) { // read again while the question is open: a chip file's credit can land later
  const g = playerGameOf(item.path), d = discoverTrack(item.path);
  S.blind.composer = blindComposer(d ? discoverMaker(d) : playerNowArtist(g, item.path), item.title);
}
function blindReady() { S.blind.phase = "ask"; blindDraw(); blindSay("Question " + (S.blind.round.at + 1) + " of " + BLIND_LEN + ". A tune is playing. Which game is it from?"); }
export function blindTap(id) { // an answer
  const B = S.blind, round = B.round; if (B.phase !== "ask") return;
  const right = blindAnswer(round, id); if (right === null) return;
  const item = blindItemNow();
  B.secret = false; B.phase = "told";
  blindSave();
  playerBar(); updateSongBtn();
  blindDraw();
  blindSay((right ? "Right. " + blindPts(item.pts) + "." : "Not this one.") + " It is " + item.title + ", " + item.song + ".");
}
export function blindTakeHint() {
  const B = S.blind, item = blindItemNow(); if (B.phase !== "ask") return;
  const next = blindHintNext(item, B.voices.length, B.composer); if (!next) return;
  item.hints = next.to; blindSave(); blindDraw("hint");
  blindSay((next.to === 1 ? "The notes of one voice are on screen." : next.to === 2 ? "The notes of all " + B.voices.length + " voices are on screen." : "The music is by " + B.composer + ".") + " Worth " + blindPts(blindWorth(item)) + " now.");
}
export function blindGoOn() { // Next
  const B = S.blind; if (B.phase !== "told") return;
  if (blindNext(B.round)) { blindSave(); blindAsk(); return; }
  const store = blindStore();
  B.gen++; B.result = blindFinish(store, B.round);
  if (B.round.kind === "free") store.free = null;
  blindSave();
  B.phase = "end";
  blindPutBack(); // the round is over: the song from before is back behind the score
  blindDraw();
  blindSay(blindScore(B.round) + " of 100 points.");
}
async function blindPlayFull(i) { // a song of the finished round, whole; the round's ten are Up next. Again: pause and go on
  const x = S.blind.round.items[i];
  if (S.currentPath === x.path && S.albumRun && S.player.queueSrc.kind === "one" && S.albumRun.list.length === BLIND_LEN) { playerToggle(); blindRows(); return; }
  if (S.blind.putting) { await S.blind.putting; S.blind.putting = null; if (S.blind.phase !== "end") return; }
  playerQueueStart(S.blind.round.items.map(y => [y.song, y.path]), i, {kind: "one"});
  blindRows();
}

// ---- the screen
const blindPts = n => n + (n === 1 ? " point" : " points");
const blindShows = item => item.hints > 0 && S.blind.phase === "ask" || S.blind.phase === "told"; // the notes are on screen
function blindSay(text) { const e = blindEl("pblindsay"); if (e) e.textContent = text; } // spoken only; never a word about an open answer
function blindGames() { return new Map(playerAllGames().map(g => [g.id, g])); }
export function blindDraw(keep) { // keep: "hint" — the same question, so the focus stays where it was
  const page = blindEl("pblindpage"), B = S.blind, was = keep && document.activeElement ? document.activeElement.id : ""; if (!page) return;
  page.innerHTML = ""; page.className = "pb" + B.phase;
  if (B.phase === "start") blindDrawStart(page);
  else if (B.phase === "end") blindDrawEnd(page);
  else blindDrawQuestion(page);
  B.looks = "";
  blindTick();
  const to = keep === "hint" && (was === "pblindhint" || was === "pblindplay") ? blindEl(was) : B.phase === "told" ? blindEl("pblindnext") : B.phase === "ask" || B.phase === "load" ? blindEl("pblindq") : blindEl("pblindtitle");
  if (to && to.focus) to.focus({preventScroll: true});
  if (keep !== "hint" && page.parentNode) page.parentNode.scrollTop = 0;
}
function blindTop(page, title, closeWord, mid) {
  const bar = bel("div", "pbtop"), x = bbtn("pbclose", closeWord, () => blindClose()), h = bel("h2", "pbtitle", title); x.id = "pblindclose"; h.id = "pblindtitle"; h.tabIndex = -1;
  bar.append(x, h, mid || bel("span", "pbmid")); page.appendChild(bar);
}
function blindDrawStart(page) {
  const store = blindStore(), today = blindToday(), src = blindSources(), all = src[0], day = store.daily && store.daily.day === today ? store.daily : null;
  blindTop(page, "Blind test", "Close");
  const col = bel("div", "pbcol"); page.appendChild(col);
  col.append(bel("p", "pblede", "A tune from your own games plays. Name the game it is from."),
    bel("p", "pbnote", "A right answer is worth " + BLIND_POINTS[0] + " points. Each hint costs points: first the notes, then who wrote the music. Nothing leaves this device."));
  const room = blindRoom(all.pool), done = !!day && blindOver(day), days = blindDaysNow(store.days, today);
  const card = bel("section", "pbcard"), few = !room.ok && !done ? "Not enough games yet" : "Today's ten"; card.setAttribute("aria-label", few); col.appendChild(card);
  card.append(bel("h3", "pbh", few));
  if (!room.ok && !done) {
    card.append(bel("p", "pbtext", blindRoomLine(room, all.where)));
    card.append(bbtn("primary pbbig", "Import games", () => { blindClose(); PLAYER_HELP_ACTIONS.open_import.run(); }));
  } else {
    card.append(bel("p", "pbtext", done ? "You played it: " + blindScore(day) + " of 100. The next ten come tomorrow." : day && day.at ? "You are at question " + (day.at + 1) + " with " + blindPts(blindScore(day)) + "." : "Ten tunes, the same all day. You can play them once."));
    if (days > 1 || Number.isFinite(store.best.day)) card.append(bel("p", "pbnote", [days > 1 ? days + " days in a row" : "", Number.isFinite(store.best.day) ? "Best daily score: " + store.best.day + " of 100" : ""].filter(Boolean).join(" · ")));
    const b = bbtn((done ? "" : "primary ") + "pbbig", done ? "See today's songs" : day && day.at ? "Go on" : "Play today's ten", () => blindBegin("day")); b.id = "pblindday"; card.append(b);
  }
  if (!room.ok) return; // no part of it can be enough either
  const now = src.find(s => s.id === store.from) || all, r = blindRoom(now.pool), waits = !!store.free && store.free.from === now.id && !blindOver(store.free) && r.ok;
  const free = bel("section", "pbcard"); free.setAttribute("aria-label", "Any time"); col.appendChild(free);
  free.append(bel("h3", "pbh", "Any time"), bel("p", "pbtext", "Ten more tunes, as often as you like. Pick what they come from:"));
  const chips = bel("div", "pbchips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Pick from");
  for (const s of src) { const on = s === now, c = bbtn("pbchip" + (on ? " on" : ""), (on ? "✓ " : "") + s.name, () => { store.from = s.id; blindSave(); blindDraw(); const again = blindEl("pblindfrom"); if (again) again.focus({preventScroll: true}); }); c.setAttribute("aria-pressed", String(on)); c.setAttribute("aria-label", s.name); if (on) c.id = "pblindfrom"; chips.appendChild(c); }
  free.append(chips);
  if (!r.ok) free.append(bel("p", "pbtext pbmissing", blindRoomLine(r, now.where)));
  else if (Number.isFinite(store.best[now.id])) free.append(bel("p", "pbnote", "Best for " + now.name + ": " + store.best[now.id] + " of 100"));
  const go = bbtn((done && r.ok ? "primary " : "") + "pbbig", waits ? "Go on with question " + (store.free.at + 1) : "Play ten", () => blindBegin("free", now.id)); go.id = "pblindfree"; go.disabled = !r.ok; free.append(go);
}
function blindDrawQuestion(page) {
  const B = S.blind, round = B.round, item = blindItemNow(), told = B.phase === "told", asked = told || B.phase === "ask", right = blindRight(item);
  const score = bel("span", "pbmid pbscore", blindPts(blindScore(round))); score.setAttribute("aria-label", blindPts(blindScore(round)) + " so far");
  blindTop(page, round.kind === "day" ? "Today's ten" : "Any time", "Leave", score);
  blindEl("pblindtitle").dataset.at = (round.at + 1) + " of " + BLIND_LEN; // on a phone's side, where the ten dots have no room
  const dots = bel("ol", "pbdots"); dots.setAttribute("aria-label", "Question " + (round.at + 1) + " of " + BLIND_LEN);
  round.items.forEach((x, i) => { const d = bel("li", "pbdot" + (x.said ? blindRight(x) ? " ok" : " no" : i === round.at ? " now" : ""), x.said ? blindRight(x) ? "✓" : "✕" : String(i + 1)); if (x.said) d.setAttribute("aria-label", "Question " + (i + 1) + ": " + (blindRight(x) ? "right" : "wrong")); dots.appendChild(d); });
  page.appendChild(dots);
  const main = bel("div", "pbmain"); page.appendChild(main);
  const q = bel("h3", "pbq", B.phase === "load" ? "Getting tune " + (round.at + 1) + " ready" : B.phase === "stuck" ? "No other tune here can be played" : told ? right ? "Right, " + blindPts(item.pts) : "Not this one" : "Which game is this from?");
  q.id = "pblindq"; q.tabIndex = -1; if (told) q.classList.add(right ? "ok" : "no");
  const stage = bel("div", "pbstage");
  const pp = bbtn("pbplay", undefined, () => { playerToggle(); blindTick(); }); pp.id = "pblindplay"; pp.disabled = !asked; pp.innerHTML = blindPlayIcon(true);
  const view = bel("div", "pbview"), canvas = bel("canvas", "pbcanvas"); canvas.id = "pblindcanvas"; canvas.setAttribute("aria-hidden", "true");
  const lanes = B.voices.length; // answered: all the notes, a present
  if (blindShows(item)) { const all = item.hints >= 2 || told || lanes < 2; view.append(canvas, bel("p", "pbcap", all ? (lanes === 1 ? "One voice" : "All " + lanes + " voices") : "1 of " + lanes + " voices")); } else { const eq = bel("div", "pbeq"); eq.setAttribute("aria-hidden", "true"); for (let i = 0; i < 16; i++) eq.appendChild(bel("i")); view.appendChild(eq); }
  stage.append(pp, view);
  const info = bel("div", "pbinfo");
  if (told) { info.append(bel("p", "pbtune", item.song), bel("p", "pbnote", [item.title, B.composer ? "music by " + B.composer : ""].filter(Boolean).join(" · "))); }
  else if (B.phase === "ask") {
    const next = blindHintNext(item, B.voices.length, B.composer);
    const row = bel("div", "pbhints"), words = {1: "Show one voice's notes", 2: "Show all " + B.voices.length + " voices", 3: "Show the composer"};
    row.append(bel("span", "pbworth", "Worth " + blindPts(blindWorth(item))));
    if (next) { const h = bbtn("pbhint", undefined, blindTakeHint); h.id = "pblindhint"; h.append(bel("span", "", words[next.to]), bel("span", "pbcost", "−" + next.cost)); h.setAttribute("aria-label", "Hint: " + words[next.to] + ". Takes " + blindPts(next.cost) + " away"); row.append(h); }
    else { const h = bel("span", item.hints === 3 ? "pbtune" : "pbnote", item.hints === 3 ? "Music by " + B.composer : "No more hints"); h.id = "pblindhint"; h.tabIndex = -1; row.append(h); }
    info.append(row);
  }
  main.append(q, stage, info);
  const picks = bel("div", "pbpicks"), games = blindGames(); picks.setAttribute("role", "group"); picks.setAttribute("aria-label", "Four games");
  item.picks.forEach((p, i) => {
    if (!asked) { const e = bel("div", "pbpick empty"); e.setAttribute("aria-hidden", "true"); picks.appendChild(e); return; } // the answers come with the tune
    const b = bbtn("pbpick", undefined, () => blindTap(p.id)), mine = item.said === p.id, good = told && p.id === item.game;
    const words = bel("span", "pbwords"); words.append(bel("span", "pbname", p.title));
    if (!(told && (good || mine)) && (games.get(p.id) || {}).system) words.append(bel("span", "pbsys", games.get(p.id).system));
    b.append(coverEl(games.get(p.id) || {title: p.title, system: ""}), words);
    if (told) { b.disabled = true; b.classList.add(good ? "good" : mine ? "bad" : "rest"); if (good || mine) words.append(bel("span", "pbmark", good ? "✓ " + (mine ? "You said" : "This one") : "✕ You said")); }
    b.setAttribute("aria-label", told ? p.title + (good ? ", the right game" : "") + (mine ? ", your answer" : "") : "Answer " + (i + 1) + ": " + p.title);
    picks.appendChild(b);
  });
  if (B.phase !== "stuck") main.append(picks);
  const foot = bel("div", "pbfoot"); main.append(foot);
  if (told) { const n = bbtn("primary pbbig", round.at + 1 < BLIND_LEN ? "Next tune" : "See your score", blindGoOn); n.id = "pblindnext"; foot.append(n); }
}
function blindDrawEnd(page) {
  const B = S.blind, round = B.round, res = B.result, score = blindScore(round), store = blindStore(), day = round.kind === "day", games = blindGames();
  blindTop(page, day ? "Today's ten" : "Any time", "Done");
  const col = bel("div", "pbcol"); page.appendChild(col);
  const top = bel("div", "pbresult"); col.appendChild(top);
  const big = bel("p", "pbbigscore", String(score)); big.append(bel("span", "", " of 100")); top.append(big);
  top.append(bel("p", "pbtext", blindHits(round) + " of " + BLIND_LEN + " games right" + (day ? "" : " · " + (round.name || "Everything"))));
  const best = store.best[day ? "day" : round.from];
  if (res && res.record) top.append(bel("p", "pbrecord", "Your new best. Before: " + res.best));
  else if (res && res.best === null) top.append(bel("p", "pbnote", day ? "Your first daily score." : "Your first score for " + (round.name || "Everything") + "."));
  else if (Number.isFinite(best)) top.append(bel("p", "pbnote", (day ? "Best daily score: " : "Best for " + (round.name || "Everything") + ": ") + best + " of 100"));
  if (day) { const n = blindDaysNow(store.days, blindToday()); top.append(bel("p", "pbnote", (n > 1 ? n + " days in a row. " : "") + "The next ten come tomorrow.")); }
  const again = bbtn("primary pbbig", day ? "Play ten more" : "Play again", () => { if (day) { S.blind.phase = "start"; S.blind.round = null; if (S.playing) stop(); if (!blindBegin("free")) { S.blind.phase = "start"; blindDraw(); } } else { if (S.playing) stop(); if (!blindBegin("free", round.from)) { S.blind.phase = "start"; blindDraw(); } } });
  again.id = "pblindagain"; top.append(again);
  col.append(head("THE TEN SONGS"));
  const list = bel("ol", "pbten"); col.append(list);
  round.items.forEach((x, i) => {
    const li = bel("li"), b = bbtn("pbrow", undefined, () => blindPlayFull(i)), t = bel("span", "psrowtx"), right = blindRight(x), go = bel("span", "pbrowgo"); go.setAttribute("aria-hidden", "true");
    b.dataset.path = x.path;
    t.append(bel("span", "psrowtitle", x.title), bel("span", "psrowmeta", [x.song, (games.get(x.game) || {}).system].filter(Boolean).join(" · ")), bel("span", "pbrowsaid " + (right ? "ok" : "no"), right ? "✓ " + blindPts(x.pts) + (x.hints ? "" : ", no hint") : "✕ You said " + ((x.picks.find(p => p.id === x.said) || {}).title || "another game")));
    b.append(coverEl(games.get(x.game) || {title: x.title, system: ""}), t, go);
    li.appendChild(b); list.appendChild(li);
  });
  blindRows();
}
const blindPlayIcon = on => pico(on ? '<path class="pfill" d="M6 4.5h4v15H6zM14 4.5h4v15h-4z"/>' : PICO.play);
function blindRows() { // which of the ten plays
  const page = blindEl("pblindpage"); if (!page || !page.querySelectorAll || !S.blind.round) return;
  page.querySelectorAll(".pbrow").forEach((b, i) => {
    const x = S.blind.round.items[i], here = S.currentPath === x.path && !!S.albumRun && S.albumRun.list.length === BLIND_LEN, on = here && (S.playing || !!play.waiting);
    b.classList.toggle("on", here); b.lastElementChild.innerHTML = blindPlayIcon(on);
    b.setAttribute("aria-label", (on ? "Pause " : "Play ") + x.song + " from " + x.title + ", the whole song. " + (blindRight(x) ? "You had it right" : "You had it wrong"));
  });
}
function blindTick() { // four times a second: what plays, and the notes when they hold still
  const B = S.blind; if (!B.on) return;
  const on = !!S.playing || !!play.waiting, looks = B.phase + "|" + on + "|" + S.currentPath;
  if (looks !== B.looks) {
    B.looks = looks;
    const page = blindEl("pblindpage"); if (page) page.classList.toggle("still", !S.playing);
    const pp = blindEl("pblindplay"); if (pp && pp.setAttribute) { pp.innerHTML = blindPlayIcon(on || B.phase === "load"); pp.setAttribute("aria-label", on ? "Pause the tune" : "Play the tune"); }
    if (B.phase === "end") blindRows();
  }
  if (B.phase === "ask" && !B.composer) { const it = blindItemNow(); blindCredit(it); if (B.composer && it.hints === 2) blindDraw("hint"); } // its credit has been read since
  const shows = (B.phase === "ask" || B.phase === "told") && blindShows(blindItemNow());
  if (shows && S.playing && !document.hidden && !plainMotion()) { if (!B.raf) B.raf = requestAnimationFrame(blindFrame); }
  else { if (B.raf) cancelAnimationFrame(B.raf); B.raf = 0; if (shows) blindPaint(); }
}
function blindFrame() { S.blind.raf = S.playing ? requestAnimationFrame(blindFrame) : 0; blindPaint(); }
// The hint: the notes of one voice, or of all, moving left past the line where they sound (the player's lanes without their
// names). With motion reduced the notes hold still, a page at a time, and those that sound light up
function blindPaint() {
  const canvas = blindEl("pblindcanvas"), g = canvas && canvas.getContext && canvas.getContext("2d"), item = blindItemNow();
  if (!g || !S.song || !item || !blindShows(item) || !S.blind.voices.length) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr)); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const still = plainMotion(), now = S.playing ? heardSec() : S.player.pausedAt || S.blind.from, pps = w / BLIND_SEC;
  const from = still ? Math.floor(now / BLIND_SEC) * BLIND_SEC : now - BLIND_SEC * BLIND_LINE, to = from + BLIND_SEC;
  const seg = S.playing && S.loopSeg && !S.loopSeg.spans ? S.loopSeg : null, shown = item.hints >= 2 || item.said ? S.blind.voices : [S.blind.voices[S.blind.lead]].filter(Boolean);
  const row = h / shown.length, pad = Math.min(8, row * 0.12);
  shown.forEach((v, i) => {
    const y0 = i * row + pad, room = row - 2 * pad, nh = Math.max(2, Math.min(12, room / Math.max(1, v.lane.hi - v.lane.lo + 1)));
    if (i) { g.globalAlpha = 1; g.fillStyle = css("--grid"); g.fillRect(0, Math.round(i * row), w, 1); }
    g.fillStyle = v.color;
    const bar = (n, shift) => { const live = n.a + shift <= now && now < n.b + shift; g.globalAlpha = live ? 1 : 0.55; g.fillRect((n.a + shift - from) * pps, y0 + (1 - lanePitch(v.lane, n.p)) * (room - nh), Math.max(2, (n.b - n.a) * pps - 1), nh); };
    for (const n of laneInView(v.lane, from, seg ? Math.min(to, seg.end) : to)) bar(n, 0);
    if (seg && to > seg.end && seg.end > seg.start) { const len = seg.end - seg.start; for (const n of laneInView(v.lane, seg.start, to - len)) if (n.a >= seg.start) bar(n, len); } // the loop's start, coming round
  });
  g.globalAlpha = 0.8; g.fillStyle = "#E6EBFA"; if (!still) g.fillRect(Math.round(w * BLIND_LINE), 0, 1, h); g.globalAlpha = 1;
}

// ---- a keyboard: 1 to 4 answer, H is the hint, Space pauses, Return goes on, Escape leaves. On the window, before the
// player's own keys (player.js initPlayerKeys), which would act on what lies under the test
export function blindKey(e) { // → what it does, "" = not ours (Tab, a button the keyboard is on)
  if (e.metaKey || e.ctrlKey || e.altKey) return "";
  const at = e.target && e.target.tagName === "BUTTON", k = e.key;
  if (k === "Escape") return "leave";
  if (k === "Tab" || k === "Shift" || /^(Arrow|Page|Home|End)/.test(k)) return "";
  if (k === " " || k === "Enter") return at && !(k === " " && e.target.id === "pblindplay") ? "" : k === " " ? "pause" : "next";
  if (/^[1-4]$/.test(k)) return "pick" + k;
  return k === "h" || k === "H" ? "hint" : "eat"; // no other key means anything here, and an editor's would act under it
}
export function initBlind1() {
  if (!PLAYER || typeof window === "undefined" || !window.addEventListener) return;
  window.addEventListener("keydown", e => {
    if (!S.blind.on || (typeof document.querySelector === "function" && document.querySelector("#confirmsheet.on"))) return;
    const does = blindKey(e);
    e.stopImmediatePropagation();
    if (!does) return; // the browser's own: Tab, a press of the button in focus
    e.preventDefault();
    if (e.repeat) return;
    const B = S.blind, item = blindItemNow();
    if (does === "leave") blindClose();
    else if (does === "pause") { if (B.phase === "ask" || B.phase === "told") { playerToggle(); blindTick(); } }
    else if (does === "next") blindGoOn();
    else if (does === "hint") blindTakeHint();
    else if (/^pick/.test(does) && B.phase === "ask") blindTap(item.picks[+does[4] - 1].id);
  }, true);
}
