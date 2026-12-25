// src/player/front.js (layer 4) — the Retro Player's front page (retro-player#24): rows of big covers from the music the
// person brought, above Discover's own rows in the Discover tab. The Library is not touched: the page only reads it.
//
// What it knows is on this device only and never sent: the plays are ./listen.js's (a play counts at 30 s or half the
// song; the blind test's tunes never do), the day's pick is FRONT_TODAY_KEY, when a game came in is FRONT_NEW_KEY (and,
// for games imported before that key existed, the date beside each imported zip's name). None of them is in
// cloud-state.js's list or in Export all.
//
// The rows are pure functions of plain data (frontHeard … frontPick), so the tests need no page.
import { S } from "../state.js";
import { songLS } from "../platform/songstore.js";
import { recentSongs } from "../platform/base.js";
import { play } from "../audio/transport.js";
import { listenRows, listenPlaysWord } from "./listen.js";
import { blindDay, blindRng } from "./blind-game.js";
import { discoverGames } from "./discover.js";
import { coverZips } from "./covers.js";
import { playerGames, playerQueueStart, playerQueueSrcSet, playerSheetClose, playerToggle, playerSearchTap, playerImportTap, playerMostOpen, playerLibraryAll, playerGameMenuHold, playerCreditPeek, playerSongState, playerMark, PLAYER_STATE_WORD, coverEl, pico, PICO, head } from "./player.js";

export const FRONT_TODAY_KEY = "nr-player-today", FRONT_NEW_KEY = "nr-player-new", FRONT_AT_KEY = "nr-player-at";
export const FRONT_ROW_MAX = 12; // covers in a row: the whole list is the Library's
export const FRONT_NEW_KEEP = 60;

// ---- the rows (no DOM, no S). games: [{id, title, songs: [[title, path]], local, discover}]; heard: path → [sec, plays, last]

// what a person did with each game: → [{g, sec, plays, last, at}], at: the place in g.songs of the song heard last
// (-1: none). recent: the last opened paths, newest first, from before the plays were kept: used only while heard is
// empty, and never for the songs the app brings (one of them is open on a first launch, chosen by nobody)
export function frontHeard(games, heard, recent = []) {
  const old = Object.keys(heard).length ? [] : recent;
  return games.map(g => {
    const x = {g, sec: 0, plays: 0, last: 0, at: -1};
    g.songs.forEach(([, p], i) => {
      const r = heard[p];
      if (r) { x.sec += r[0]; x.plays += r[1]; if (r[2] > x.last) { x.last = r[2]; x.at = i; } }
      const o = (g.local || g.discover) ? old.indexOf(p) : -1;
      if (o >= 0 && old.length - o > x.last) { x.last = old.length - o; x.at = i; } // no times then: the order alone
    });
    return x;
  });
}
const byTitle = (a, b) => a.g.title.localeCompare(b.g.title, undefined, {numeric: true, sensitivity: "base"});
export function frontRecent(xs) { return xs.filter(x => x.last > 0).sort((a, b) => b.last - a.last || byTitle(a, b)); }
export function frontMost(xs) { return xs.filter(x => x.plays > 0).sort((a, b) => b.plays - a.plays || b.sec - a.sec || byTitle(a, b)); }
export function frontNew(xs, added) { return xs.filter(x => added[x.g.id] > 0).sort((a, b) => added[b.g.id] - added[a.g.id] || byTitle(a, b)); }
// The one rule for a Recently played row, here and on Discover's own page (./discover.js): a single cover is worth a row
// only when it does not already stand right beside it (shown: in the strip under the page, or in the row below)
export function frontRecentSays(n, shown) { return n > 1 || n === 1 && !shown; }
// → [{id, title, items}]. An empty row is left out, and so is one whose every game already stands in a row above it: with
// three games in the Library the same three covers three times over say nothing. open: the id of the game that is open; a
// Recently played with that one cover alone would only repeat the strip under the page
export function frontRows(xs, added, open = null, max = FRONT_ROW_MAX) {
  const seen = new Set(), out = [];
  for (const [id, title, list] of [["recent", "RECENTLY PLAYED", frontRecent(xs)], ["most", "MOST PLAYED", frontMost(xs)], ["new", "NEWLY ADDED", frontNew(xs, added)]]) {
    const items = list.slice(0, max);
    if (items.every(x => seen.has(x.g.id)) || id === "recent" && !frontRecentSays(items.length, items[0].g.id === open)) continue;
    for (const x of items) seen.add(x.g.id);
    out.push({id, title, items});
  }
  return out;
}
// the day's game: each game draws a number from the day and its own id and the lowest wins, so the Library's order does not
// matter. was = {day, id} as kept: the same day keeps its game while it is there (one imported at noon does not replace
// it), and another day never repeats the last one while there is another. → {day, id}, or null without games
export function frontPick(ids, day, was) {
  if (!ids.length) return null;
  if (was && was.day === day && ids.includes(was.id)) return {day, id: was.id};
  const rest = ids.filter(id => !was || id !== was.id), from = rest.length ? rest : ids;
  const draw = new Map(from.map(id => [id, blindRng(day + "|" + id)()]));
  return {day, id: from.reduce((a, b) => (draw.get(b) < draw.get(a) || draw.get(b) === draw.get(a) && b < a ? b : a))};
}
// what a start shows: the Library or Playlists when that was open as the app was left, else the front page
export function frontStart(at) { return at === "library" || at === "playlists" ? at : "discover"; }

// ---- what is kept on the device
const stored = key => { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v === "object" ? v : null; } catch (err) { return null; } };
const store = (key, v) => { try { localStorage.setItem(key, typeof v === "string" ? v : JSON.stringify(v)); } catch (err) { /* full or private: until the app closes */ } };
export function frontAddedNote(id, now = Date.now()) { // an import of his brought this game in (player.js playerAdded)
  const all = Object.entries({...stored(FRONT_NEW_KEY), [id]: now}).filter(([, t]) => +t > 0).sort((a, b) => b[1] - a[1]).slice(0, FRONT_NEW_KEEP);
  store(FRONT_NEW_KEY, Object.fromEntries(all));
}
export function frontAdded() { // → {game id: ms}: the zips' dates first, the app's own note over them
  const out = {};
  for (const z of Object.values(coverZips())) if (z && z.at > 0 && Array.isArray(z.dirs)) for (const d of z.dirs) { const id = "loc:" + String(d).replace(/^albums\//, ""); out[id] = Math.max(out[id] || 0, z.at); }
  const own = stored(FRONT_NEW_KEY) || {};
  for (const [id, t] of Object.entries(own)) if (+t > 0) out[id] = +t;
  return out;
}
export function frontToday(ids, now = new Date()) {
  const was = stored(FRONT_TODAY_KEY), got = frontPick(ids, blindDay(now), was);
  if (got && !(was && was.day === got.day && was.id === got.id)) store(FRONT_TODAY_KEY, got);
  return got ? got.id : null;
}
export function frontLeft() { try { return localStorage.getItem(FRONT_AT_KEY) || ""; } catch (err) { return ""; } }
export function frontLeave(tab) { if (S.front.at === tab) return; S.front.at = tab; store(FRONT_AT_KEY, tab); } // the page that is open now, "" = the notes (player.js playerSheetSync)

// ---- playing: from the song heard last, else the first. The game that is open goes on where it is
export function frontIsOpen(g) { return !!S.currentPath && !S.discover.fresh && g.songs.some(([, p]) => p === S.currentPath); }
export function frontPlay(x) {
  const open = frontIsOpen(x.g);
  if (open && (S.albumRun || S.playing || play.waiting)) {
    playerQueueSrcSet({...S.player.queueSrc, home: true});
    if (!S.playing && !play.waiting) playerToggle();
    playerSheetClose();
    return;
  }
  const at = open ? x.g.songs.findIndex(([, p]) => p === S.currentPath) : x.at; // open since the start, with no queue yet: its game behind it
  return playerQueueStart(x.g.songs, Math.max(0, at), {kind: "game", home: true});
}

// ---- the page
const frontEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const frontSongs = n => n + (n === 1 ? " song" : " songs");
const frontState = g => frontIsOpen(g) ? playerSongState(S.currentPath) : ""; // "" also for a game that is only open: nothing plays and nothing is paused
function frontLine(x, row) { // the grey line under a cover: what a tap plays, how often, or how much there is
  if (frontState(x.g)) return PLAYER_STATE_WORD[frontState(x.g)];
  if (row === "most") return listenPlaysWord(x.plays);
  return row === "recent" && x.at >= 0 ? x.g.songs[x.at][0] : frontSongs(x.g.songs.length);
}
// a cover is drawn when it comes near the screen: a row's far end and the rows below cost nothing until then
function coverSoon(g) {
  if (!S.front.eye) return coverEl(g);
  const s = frontEl("span", "pscover"); s.setAttribute("aria-hidden", "true");
  s.frontGame = g; S.front.eye.observe(s);
  return s;
}
function eyeNew(body) {
  if (S.front.eye) S.front.eye.disconnect();
  S.front.eye = typeof IntersectionObserver === "function" ? new IntersectionObserver((hits, eye) => {
    for (const h of hits) if (h.isIntersecting) { eye.unobserve(h.target); h.target.replaceWith(coverEl(h.target.frontGame)); }
  }, {root: body, rootMargin: "300px"}) : null;
}
function card(x, row) {
  const b = frontEl("button", "psfcard"), name = frontEl("span", "psdname", x.g.title), line = frontEl("span", "psrowmeta");
  b.append(coverSoon(x.g), name, line);
  const c = {b, x, line, row};
  S.front.cards.push(c); playerMark(() => paint(c)); // another song plays: the marks move, the page stays where it is
  const held = playerGameMenuHold(b, x.g); // press and hold: the game's "…" list, as in the Library
  b.addEventListener("click", e => { if (!held(e)) frontPlay(x); });
  return b;
}
function paint(c) {
  const st = frontState(c.x.g), on = !!st, line = frontLine(c.x, c.row);
  c.b.classList.toggle("on", on);
  if (c.line.textContent !== line) c.line.textContent = line;
  c.b.setAttribute("aria-label", (st === "playing" ? "Playing: " : "Play ") + c.x.g.title + (st === "playing" ? "" : ", " + line));
}

function hero(x) {
  const box = frontEl("div", "psdhero psftoday"), tx = frontEl("div", "psdherotx"), go = frontEl("button", "primary psdplay"), cr = playerCreditPeek(x.g);
  go.innerHTML = pico(PICO.play) + "<span>Play</span>"; go.setAttribute("aria-label", "Play " + x.g.title);
  go.addEventListener("click", () => frontPlay(x));
  tx.append(frontEl("span", "psdkicker", "Today's pick"), frontEl("span", "psdherotitle", x.g.title), frontEl("span", "psrowmeta", [cr && cr.text, frontSongs(x.g.songs.length)].filter(Boolean).join(" · ")), go);
  const pic = frontEl("button", "psfheropic"); pic.setAttribute("aria-hidden", "true"); pic.tabIndex = -1; pic.appendChild(coverEl(x.g)); // a cover plays wherever it stands; Play beside it says so
  pic.addEventListener("click", () => frontPlay(x));
  box.append(pic, tx);
  return box;
}
export function frontOwn(games) { return games.filter(g => g.local && g.songs.length); } // the music he brought, not what the app ships
export function frontReady() { return songLS.ready(); }
// → false when he has brought nothing yet: Discover's page stands alone then, with frontBring in it
export function renderFront(body) {
  S.front.cards = [];
  if (!frontReady()) { body.appendChild(head("Loading your library…")); return true; } // drawn again once the song store answers (initPlayer1)
  const lib = playerGames(), own = frontOwn(lib);
  if (!own.length) return false;
  eyeNew(body);
  const xs = frontHeard(lib.filter(g => !g.discover).concat(discoverGames()), listenRows(), recentSongs().map(r => r && r.key)); // Discover's sets whole, kept or not
  const page = frontEl("div", "psfront"), rows = frontEl("div", "psfrows"), today = frontToday(own.map(g => g.id));
  const find = frontEl("button", "psffind"); find.id = "playerfrontsearch"; find.innerHTML = pico('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>') + "<span>Games, songs, composers</span>"; find.setAttribute("aria-label", "Search games, songs and composers");
  find.addEventListener("click", () => playerSearchTap()); // the one search there is, the Library's
  page.append(find, hero(xs.find(x => x.g.id === today)), rows);
  const openGame = lib.find(frontIsOpen), shown = new Set();
  for (const r of frontRows(xs, frontAdded(), openGame ? openGame.id : null)) {
    const h = head(r.title), line = frontEl("div", "psfrow"); line.dataset.row = r.id;
    if (r.id === "most") { const all = frontEl("button", "psfall", "See all"); all.setAttribute("aria-label", "See all of Most played"); all.addEventListener("click", () => playerMostOpen()); h.appendChild(all); }
    for (const x of r.items) { shown.add(x.g.id); line.appendChild(card(x, r.id)); }
    rows.append(h, line);
  }
  if (own.some(g => !shown.has(g.id))) { // the rows do not hold them all
    const all = frontEl("button", "psflib", own.length === 1 ? "Open your Library" : "All " + own.length + " games in your Library"); all.id = "playerfrontlib";
    all.addEventListener("click", () => playerLibraryAll());
    rows.appendChild(all);
  }
  body.append(page, head("MUSIC THAT COMES WITH THE APP"));
  return true;
}
// an empty library: how the first files get here (the two taps of help's "open-in"), under the free tune that plays at once
export function frontBring() {
  const box = frontEl("div", "psbring"), ol = frontEl("ol", "psbringsteps"), b = frontEl("button", "psbringbtn", "Import files…"); b.id = "playerbring";
  for (const parts of [["In the ", "Files", " app, tap a game music file. For a zip: hold it, then tap Share."], ["Tap ", "Retro Player", ". It plays by itself and stays in your Library."]]) {
    const li = frontEl("li"); li.append(document.createTextNode(parts[0]), frontEl("b", "", parts[1]), document.createTextNode(parts[2])); ol.appendChild(li);
  }
  b.addEventListener("click", () => playerImportTap());
  box.append(frontEl("span", "psdherotitle", "Bring your own game music"), ol, b);
  return box;
}
