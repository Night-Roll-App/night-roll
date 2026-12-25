// src/player/find.js (layer 4) — the Retro Player's first tab, Find a game (retro-player#28, to-do #3075; its id is still
// "discover"). The box takes the name of any game he remembers and answers on this page as he types: his own games first, one
// tap plays them; under them the games he does not have, each with a page of its own.
//
// The names are the public box-art database's file lists (./covers.js coverSystemNames), asked for when the box is first used
// and kept on the device; the search runs here over them (./find-match.js), so what he types goes nowhere. A found game's
// picture comes from that database, as his own covers do.
//
// The app holds, fetches and names no source of music. A page has one button, a plain web search in the system's own browser
// (WEB_FIND in ../edition.js: off in a store build), and says how a file gets here. The way back: a new game that comes in and
// is the one he looked for (by its file's name or its own tags) is filed under it: findLinks, game id → name, on this device.
// That changes what is shown, never a stored song or folder, and "Not this game" undoes it.
import { S } from "../state.js";
import { PLAYER, WEB_FIND } from "../edition.js";
import { SYS_DIRS, sysWord } from "../systems.js";
import { setInfoImpl as setInfo, softFocus } from "../ui/chrome.js";
import { PLAYER_SYSTEMS, playerGames, playerSheetRender, playerSearchTap, playerImportTap, playerGameMenuHold, playerMenuOpen, playerMark, playerDeviceWord, playerBar, PLAYER_STATE_WORD, coverEl, pico, PICO, head } from "./player.js";
import { coversOn, coversSetOn, coverSystemNames, coverSystemIndex, coverListsSaved, coverRawUrl, coverNamesOf, coverBoxName, coverForget, coversScan, coverUseDrawn, coverCountsAs } from "./covers.js";
import { coverRuleOf, coverCandidates } from "./covers-match.js";
import { findKey, findId, findGames, findIndexOf, findSearch, findCut, findSameGame, FIND_LEAST } from "./find-match.js";
import { renderFront, frontPlay } from "./front.js";
import { discoverTryOne } from "./discover.js";
import { blindCard } from "./blind.js";

export const FIND_KEY = "nr-player-find", FIND_WANT_KEY = "nr-player-find-want", FIND_LINK_KEY = "nr-player-find-links";
export const FIND_SHOWN = 30, FIND_MINE = 5; // rows before "Show more"
export const FIND_REST_MS = 350; // pictures are asked for once the typing rests
export const FIND_WANT_MS = 30 * 86400e3, FIND_WANT_MAX = 12, FIND_BACK_MS = 60 * 60e3;
export const FIND_OFFER_MS = 2 * 60 * 60e3; // how long after the look a file with an empty name may be that game
export const FIND_TOLD_MS = 7 * 86400e3; // how long a game's page says what it was filed under; its "…" list always can undo it
const FIND_FILE_KIND = {nes: "nsf", "game-boy": "gbs", snes: "spc", genesis: "vgm", ps1: "psf", ps2: "psf2", n64: "usf"}; // the kind of file this app plays, by system folder

// ---- on this device only
const findStored = key => { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v === "object" ? v : null; } catch (err) { return null; } };
const findStore = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (err) { /* full or private: until the app closes */ } };
export function findLinks() { if (!S.find.links) S.find.links = findStored(FIND_LINK_KEY) || {}; return S.find.links; } // {game id: {key, name, dir, at}}
export function findWants(now = Date.now()) { // the games whose page he opened, newest first
  if (!S.find.wants) { const v = findStored(FIND_WANT_KEY); S.find.wants = Array.isArray(v) ? v : []; }
  return S.find.wants = S.find.wants.filter(w => w && w.key && now - w.at < FIND_WANT_MS);
}
function findWant(g) {
  S.find.wants = [{key: g.key, shorts: g.shorts, name: g.name, dir: g.system, at: Date.now()}, ...findWants().filter(w => !(w.key === g.key && w.dir === g.system))].slice(0, FIND_WANT_MAX);
  findStore(FIND_WANT_KEY, S.find.wants);
}
function findSave() { findStore(FIND_KEY, {q: S.find.q, sys: S.find.sys, page: S.find.page, at: Date.now()}); } // a trip to the browser can close the app: the page he left is there again

// ---- systems and links
const findSysLabel = dir => (PLAYER_SYSTEMS.find(x => x.dir === dir) || {label: ""}).label;
const findSysDir = label => (PLAYER_SYSTEMS.find(x => x.label === label) || {dir: ""}).dir;
export function findSystems() { return PLAYER_SYSTEMS.filter(x => coverRuleOf(x.label)); } // those with a list of names
// "mega something 2 snes": the system's own name at the end limits the search to it → [what is left, its folder]
export function findSplit(q) {
  const w = String(q || "").trim().toLowerCase().split(/\s+/);
  for (let n = Math.min(3, w.length - 1); n > 0; n--) { const tail = w.slice(-n).join(" "), s = findSystems().find(x => x.words.includes(tail) || x.label.toLowerCase() === tail); if (s) return [w.slice(0, -n).join(" "), s.dir]; }
  return [String(q || "").trim(), ""];
}
export function findWebQuery(name, dir) { // what the browser is asked: the game, its system, "music" and the kind of file this app plays
  const s = SYS_DIRS.find(([, d]) => d === dir);
  return [name.replace(/[:"]/g, " "), s && sysWord(s[0] + ".long"), "music", FIND_FILE_KIND[dir]].filter(Boolean).join(" ").replace(/\s+/g, " ");
}
export function findWebUrl(query) { return "https://" + ["www", "google", "com"].join(".") + "/search?q=" + encodeURIComponent(query); } // built from parts, as the covers' addresses are

// ---- his own games
// the games (findId) a game of his is known as: by its title, the box it was matched to, the game it was filed under
function findIdsOf(g) { const l = findLinks()[g.id], out = new Set([findKey(g.title)]), dir = findSysDir(g.system); for (const n of coverCountsAs(g.id)) out.add(findKey(n)); if (l) out.add(l.key); return new Set([...out].map(k => findId(dir, k))); }
export function findOwned(key, dir, games = playerGames()) { const id = findId(dir, key); return games.find(g => g.local && findSysDir(g.system) === dir && findIdsOf(g).has(id)) || null; }
const FIND_LIB_MS = 3000;
function findLibrary() { // his games, read once for a burst of typing: a big library takes a moment to list
  const f = S.find, now = Date.now();
  if (!f.lib || now - f.lib.at > FIND_LIB_MS) f.lib = {at: now, games: playerGames().filter(g => g.local && g.songs.length)};
  return f.lib.games;
}
// his games with every word he typed, best first: a near miss is not his answer. Known by another name than its title (its box's), it says which
export function findMine(q, dir, games = findLibrary()) {
  const rows = []; S.find.as = new Map();
  for (const g of games) {
    if (dir && findSysDir(g.system) !== dir) continue;
    for (const n of new Set([g.title, coverBoxName(g.id)].filter(Boolean))) { const e = findGames([[n + ".png"]], findSysDir(g.system))[0]; if (e) rows.push({...e, name: n, own: g}); }
  }
  const out = [];
  for (const h of findCut(findSearch(findIndexOf(rows), q))) if (h.whole && !out.includes(h.g.own)) { out.push(h.g.own); if (findKey(h.g.name) !== findKey(h.g.own.title)) S.find.as.set(h.g.own.id, h.g.name); }
  return out;
}

// the names that say something the title does not: neither "Some Collection: Quest" nor "Quest Again" beside "Quest"; "Somebody's Quest" does
const findSameWords = (a, b) => { const [long, short] = findKey(a).length > findKey(b).length ? [a, b] : [b, a], l = findKey(long), s = findKey(short); return l.startsWith(s) || long.includes(": ") && l.includes(s); };
function findOtherNames(title, names) { return [...new Set(names)].filter(n => n && !findSameWords(title, n)); }
function findAs(g, ...names) { const other = findOtherNames(g.title, names)[0]; if (other) S.find.as.set(g.id, other); } // his own title leads; the first name that is not it stands beside it

// ---- the names, system by system
export function findLoad() { // → true once every system's names are here
  const f = S.find;
  if (f.loadP) return f.loadP;
  if (f.load.state === "done") return Promise.resolve(true);
  f.loadP = findLoadAll().catch(() => false).finally(() => { f.loadP = null; findRefresh(); });
  return f.loadP;
}
async function findLoadAll() {
  const f = S.find, all = findSystems(), l = f.load = {state: "busy", at: 0, of: all.length, first: null, failed: []}; // first: not known yet
  l.first = !await coverListsSaved(all.map(s => s.label));
  findRefresh();
  for (const s of all) {
    if (!f.games.has(s.dir)) {
      try {
        const got = await coverSystemNames(s.label);
        if (got) {
          await new Promise(r => setTimeout(r, 0)); // a list of thousands takes a moment: the keyboard goes first
          f.games.set(s.dir, findGames(got.lists, s.dir)); f.repos.set(s.dir, got.repos); f.index = null;
        }
      } catch (err) { l.failed.push(s.dir); if (!(err && err.coverWait)) console.log("[find] " + (err && err.message)); }
    }
    l.at++;
    findRefresh();
  }
  l.state = l.failed.length ? "part" : "done";
  return !l.failed.length;
}
function findIndex() { if (!S.find.index) S.find.index = findIndexOf([...S.find.games.values()].flat()); return S.find.index; }
export function findOthers(q, dir) { return S.find.games.size ? findCut(findSearch(findIndex(), q).filter(h => !dir || h.g.system === dir)) : []; } // [{g, whole, score}]

// ---- the page
const fel = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fid = id => document.getElementById(id);
const FIND_GLASS = '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', FIND_WEB = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 2.6 3 15.4 0 18M12 3c-3 2.6-3 15.4 0 18"/>';

export function renderFind(body) {
  S.find.lib = null;
  S.find.at = null;
  if (S.find.page) { renderFindPage(body, S.find.page); return; }
  const bar = fel("div", "psfindbar"), box = fel("div", "psfindbox"), input = fel("input");
  input.type = "search"; input.id = "playerfind"; input.placeholder = "Type a game's name"; input.value = S.find.q; input.setAttribute("aria-label", "Find a game by its name");
  for (const [k, v] of [["autocomplete", "off"], ["autocorrect", "off"], ["autocapitalize", "off"], ["spellcheck", "false"], ["enterkeyhint", "search"]]) input.setAttribute(k, v);
  const glass = fel("span", "psfindglass"); glass.innerHTML = pico(FIND_GLASS); glass.setAttribute("aria-hidden", "true");
  const clear = fel("button", "psfindclear", "✕"); clear.type = "button"; clear.id = "playerfindclear"; clear.setAttribute("aria-label", "Clear the name"); clear.style.display = S.find.q ? "" : "none";
  box.append(glass, input, clear);
  const chips = fel("div", "psjump psfindsys"); chips.id = "playerfindsys"; chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Only one system");
  bar.append(box, chips);
  const say = fel("p", "psabout psfindsay"); say.id = "playerfindsay"; say.setAttribute("role", "status");
  const out = fel("div", "psfindout"); out.id = "playerfindout";
  body.append(bar, say, out);
  S.find.at = {out, say, chips};
  const typed = () => {
    S.find.q = input.value; S.find.shown = 0; S.find.allMine = false; clear.style.display = input.value ? "" : "none";
    if (!input.value.trim()) S.find.sys = "";
    findLoad(); findSave(); findPaint(); body.scrollTop = 0;
  };
  input.addEventListener("input", typed);
  input.addEventListener("focus", () => { findLoad(); });
  input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); }); // the answers are there already: Search puts the keyboard away
  clear.addEventListener("mousedown", e => e.preventDefault()); // ✕ while he types: the box keeps the focus and its keyboard
  clear.addEventListener("click", () => { input.value = ""; typed(); if (document.activeElement !== input) softFocus(input); }); // his keyboard was away: it stays away on a touch screen
  if (S.find.q.trim()) findLoad();
  findPaint();
}
// the names came, or a cover landed: only what stands under the box is drawn again, so the keyboard stays
function findRefresh() { if (S.player.tab === "discover" && !S.find.page && fid("playersheet").classList.contains("on")) findPaint(); }
export function findTyping() { const e = typeof document !== "undefined" && document.activeElement; return !!e && e.id === "playerfind"; } // a redraw of the whole page would close his keyboard
export function findRedraw() { findRefresh(); }

function findPaint() {
  if (!S.find.at || S.blind.on) return;
  const {out, say} = S.find.at;
  const f = S.find, q = f.q.trim();
  S.player.marks = []; S.player.now = null; // the page's rows sign up again
  out.innerHTML = "";
  findEyeNew();
  findChips(q);
  if (q.length < FIND_LEAST) {
    findSay(say, findHint());
    const own = renderFront(out);
    if (own === null) return; // his library is still being read
    if (!own) discoverTryOne(out);
    (own && out.children[0] || out).appendChild(blindCard()); // on a wide iPad it stands under today's pick
    return;
  }
  const [name, sysTyped] = findSplit(q), dir = f.sys || sysTyped, hits = findOthers(name, dir), mine = findMine(name, dir), rest = [], keys = new Map(); // his games' keys once, not once per found game
  for (const o of findLibrary()) for (const id of findIdsOf(o)) keys.set(id, o);
  const at = new Map(); // where his games stand among all of them: a nickname's own order
  for (const h of hits) { const {g} = h, o = keys.get(g.id); if (!o) { rest.push(h); continue; } if (!at.has(o)) at.set(o, at.size); const had = mine.includes(o); if (!had) mine.push(o); if (!had || g.also.length) findAs(o, h.as, g.name, ...g.also.map(n => n.name)); }
  if (hits.length && hits[0].rank) mine.sort((a, b) => (at.has(a) ? at.get(a) : 1e6) - (at.has(b) ? at.get(b) : 1e6));
  if (mine.length) {
    out.appendChild(head("IN YOUR LIBRARY · TAP TO PLAY"));
    const list = fel("div", "psfindlist psfindmine"), n = f.allMine ? mine.length : FIND_MINE;
    for (const g of mine.slice(0, n)) list.appendChild(findMineRow(g));
    out.appendChild(list);
    if (mine.length > n) out.appendChild(findButton("psflib", "Show all " + mine.length + " of yours", () => { f.allMine = true; findPaint(); }));
  }
  const names = f.games.size > 0;
  if (rest.length) {
    out.appendChild(head("NOT IN YOUR LIBRARY · " + (rest.length === 1 ? "1 GAME" : rest.length + " GAMES")));
    const list = fel("div", "psfindlist"), n = Math.max(FIND_SHOWN, f.shown);
    const titles = new Set(rest.slice(0, n).map(h => h.g.name));
    for (const h of rest.slice(0, n)) list.appendChild(findRow(h.g, h.as, titles));
    out.appendChild(list);
    if (rest.length > n) out.appendChild(findButton("psflib", "Show more", () => { f.shown = n + FIND_SHOWN; findPaint(); }));
  } else if (!mine.length && names && f.load.state !== "busy") {
    const none = fel("p", "psabout psfindnone", "No game called “" + name + "”" + (dir ? " on " + findSysLabel(dir) : "") + ". Check the spelling, or type one word of its name."); out.appendChild(none);
    if (f.sys) out.appendChild(findButton("psflib", "Look on every system", () => { f.sys = ""; findSave(); findPaint(); }));
  }
  if (WEB_FIND && names && f.load.state !== "busy") { // a game of another system, or one the lists do not have
    const web = findWebLink("Search the web for “" + name + "”", findWebQuery(name + " video game", dir)); web.classList.remove("primary"); web.id = "playerfindweb"; out.appendChild(web);
  }
  findSay(say, findNews(names, mine.length));
  if (f.load.state === "part" || f.load.state === "busy" && !coversOn()) out.appendChild(findRetry());
  out.appendChild(findButton("psflib psfindsongs", "Look for “" + q + "” in your songs and composers", () => { S.player.search = q; playerSearchTap(); }));
}
function findSay(say, text) { if (say.textContent !== text) say.textContent = text; say.style.display = text ? "" : "none"; }
function findHint() { return findSystems().map(s => s.label).join(", ").replace(/, ([^,]*)$/, " and $1") + " games. Yours play at once" + (WEB_FIND ? "; for the others there is a web search." : "."); }
// what stands between the box and its answers: the names on their way, or why they are not here
export function findNews(names, mine) {
  const l = S.find.load, dev = "this " + playerDeviceWord();
  if (l.state === "busy") return l.first ? "Getting the list of games, this first time only: " + Math.min(l.at + 1, l.of) + " of " + l.of + " systems…" : l.first === false && l.at + 1 < l.of ? "Reading the list of games…" : "";
  if (l.state !== "part") return "";
  const until = S.covers.until > Date.now() ? new Date(S.covers.until).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : "";
  if (!coversOn()) return "The list of games comes with the covers, and those are off in Settings." + (mine ? "" : " Until then only your own games can be found.");
  if (until) return "The list of games is busy. Try again after " + until + ".";
  if (names) return "The names for " + l.failed.map(findSysLabel).join(", ") + " did not come. The other systems are here.";
  return "No connection. The list of games has to come to " + dev + " once; after that it works without a network." + (mine ? " Your own games are here now." : "");
}
function findRetry() {
  const off = !coversOn();
  return findButton("psflib primary", off ? "Turn covers on" : "Try again", () => { if (off) coversSetOn(true); S.find.load.state = ""; findLoad(); });
}
function findButton(cls, text, run) { const b = fel("button", cls, text); b.addEventListener("click", run); return b; }
function findChips(q) {
  const f = S.find, box = f.at.chips;
  box.style.display = q.length < FIND_LEAST ? "none" : "";
  if (q.length < FIND_LEAST) { box.innerHTML = ""; return; }
  const lit = f.sys || findSplit(q)[1];
  if (!box.children.length) for (const s of [{dir: "", label: "All"}, ...findSystems()]) {
    const b = fel("button", "psjumpchip", s.label); b.dataset.sys = s.dir;
    b.setAttribute("aria-label", s.dir ? "Only " + s.label : "Every system");
    b.addEventListener("click", () => { f.sys = f.sys === s.dir ? "" : s.dir; f.shown = 0; findSave(); findPaint(); fid("playerbody").scrollTop = 0; });
    box.appendChild(b);
  }
  for (const b of box.children) { const on = b.dataset.sys === lit; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); if (on && box.dataset.lit !== lit && b.scrollIntoView) { b.scrollIntoView({block: "nearest", inline: "nearest"}); } }
  box.dataset.lit = lit;
}
function findMineRow(g) {
  const row = fel("div", "psrow psfindown"), b = fel("button", "psrowmain"), tx = fel("span", "psrowtx"), meta = fel("span", "psrowmeta"), go = fel("span", "psfindplay"), as = S.find.as.get(g.id);
  tx.append(fel("span", "psrowtitle", g.title), meta); go.innerHTML = pico(PICO.play); go.setAttribute("aria-hidden", "true");
  b.append(coverEl(g), tx, go);
  playerMark(now => {
    const st = now.path && g.all.some(([, p]) => p === now.path) ? now.state : "", what = [g.system, g.songs.length + (g.songs.length === 1 ? " song" : " songs"), as && "also known as " + as].filter(Boolean).join(" · ");
    row.classList.toggle("now", !!st); meta.textContent = [PLAYER_STATE_WORD[st], what].filter(Boolean).join(" · ");
    b.setAttribute("aria-label", "Play " + g.title + ", " + what + ", in your Library");
  });
  const held = playerGameMenuHold(b, g);
  b.addEventListener("click", e => { if (!held(e)) frontPlay({g, at: -1}); });
  const more = fel("button", "psmore", "…"); more.setAttribute("aria-label", "More for " + g.title); more.addEventListener("click", () => playerMenuOpen(g, more));
  row.append(b, more);
  return row;
}
const findMeta = g => [findSysLabel(g.system), g.year || ""].filter(Boolean).join(" · ");
function findRow(g, as, titles) { // as: the name that fits what he typed; a game sold under two names shows both, and if it can not the title of another row
  const names = findOtherNames(g.name, [as, ...g.also.map(n => n.name)]), other = names.find(n => !titles.has(n)) || names[0] || (as !== g.name ? as : "");
  const b = fel("button", "psrowmain"), row = fel("div", "psrow"), tx = fel("span", "psrowtx"), go = fel("span", "psdgo", "›"); go.setAttribute("aria-hidden", "true");
  tx.append(fel("span", "psrowtitle", g.name), fel("span", "psrowmeta", findMeta(g)));
  if (other) tx.append(fel("span", "psrowmeta psfindalso", "Also known as " + other));
  b.append(findCover(g), tx, go); b.setAttribute("aria-label", g.name + ", " + (other ? "also known as " + other + ", " : "") + findMeta(g) + ", not in your Library");
  b.addEventListener("click", () => findOpen(g));
  row.appendChild(b);
  return row;
}

// ---- a found game's picture: the drawn cover at once, the box over it when it comes into view and the typing rests
function findPics(g) { const repos = S.find.repos.get(g.system) || []; return g.pics || g.files.filter(([l]) => repos[l]).map(([l, file]) => [repos[l].name, repos[l].branch, file]); }
function findCover(g, now) {
  const s = coverEl({title: g.name, system: findSysLabel(g.system)});
  s.findPics = findPics(g);
  if (now || !S.find.eye) { if (now) findPicture(s); } else S.find.eye.observe(s);
  return s;
}
function findEyeNew() {
  const f = S.find;
  if (f.eye) f.eye.disconnect();
  clearTimeout(f.rest); const seen = new Set(); let calm = false;
  f.eye = typeof IntersectionObserver === "function" ? new IntersectionObserver((hits, eye) => {
    for (const h of hits) if (!h.isIntersecting) seen.delete(h.target); else if (calm) { eye.unobserve(h.target); findPicture(h.target); } else seen.add(h.target);
  }, {root: fid("playerbody"), rootMargin: "200px"}) : null;
  if (f.eye) f.rest = setTimeout(() => { calm = true; for (const s of seen) { f.eye.unobserve(s); findPicture(s); } seen.clear(); }, FIND_REST_MS);
}
function findPicture(span) { // tries the game's files in turn; none that is a picture: the drawn cover stays
  const pics = span.findPics || []; span.findPics = [];
  if (!coversOn() || typeof Image !== "function") return;
  const next = i => {
    if (i >= pics.length) return;
    const img = new Image(); img.className = "pscoverimg"; img.alt = ""; img.decoding = "async";
    img.onload = () => { const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) return; img.width = w; img.height = h; img.style.width = (h > w ? Math.round(10000 * w / h) / 100 : 100) + "%"; span.innerHTML = ""; span.appendChild(img); span.classList.add("hasart"); };
    img.onerror = () => next(i + 1);
    img.src = coverRawUrl(...pics[i]);
  };
  next(0);
}

// ---- the page of a game he does not have
export function findOpen(g) {
  const body = fid("playerbody");
  S.find.top = body ? body.scrollTop : 0;
  S.find.page = {key: g.key, shorts: [g, ...g.also].map(n => n.short), also: g.also.map(n => n.name), name: g.name, system: g.system, year: g.year, pics: findPics(g)};
  findWant(S.find.page); findSave();
  playerSheetRender();
  if (body) body.scrollTop = 0;
}
export function findClose() { S.find.page = null; findSave(); }
export function findBack() { findClose(); playerSheetRender(); const body = fid("playerbody"); if (body) body.scrollTop = S.find.top; }
function findWebLink(text, query) { // a link, so the shell hands it to the system's browser; never a page inside the app
  const a = fel("a", "primary psfindweb"); a.innerHTML = pico(FIND_WEB); a.appendChild(fel("span", "", text));
  a.href = findWebUrl(query); a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", text + ". Opens your browser");
  return a;
}
function renderFindPage(body, g) {
  const bar = fel("div", "psgamebar"), back = fel("button", "psback"); back.id = "playerback";
  back.innerHTML = '<span aria-hidden="true">‹</span> ' + (S.find.q.trim() ? "Results" : "Find a game"); back.setAttribute("aria-label", S.find.q.trim() ? "Back to the results" : "Back to Find a game");
  back.addEventListener("click", findBack); bar.appendChild(back);
  const page = fel("div", "psfindpage"), tx = fel("div", "psfindtx"), own = findOwned(g.key, g.system), cover = own ? coverEl(own) : findCover(g, true);
  tx.append(fel("h3", "psgamename", own ? own.title : g.name), fel("span", "psgamemeta", findMeta(g)));
  const others = findOtherNames(own ? own.title : g.name, [g.name, ...(g.also || [])]);
  if (others.length) tx.append(fel("span", "psgamemeta psfindalso", "Also known as " + others.slice(0, 3).join(", ")));
  if (own) {
    const play = fel("button", "primary psdplay"); play.innerHTML = pico(PICO.play) + "<span>Play</span>"; play.setAttribute("aria-label", "Play " + own.title); play.addEventListener("click", () => frontPlay({g: own, at: -1}));
    tx.append(fel("span", "psfindhave", "In your Library"), play);
  } else {
    tx.append(fel("span", "psfindhave not", "Not in your Library"));
    if (WEB_FIND) {
      const query = findWebQuery(g.name, g.system);
      tx.append(findWebLink("Search the web for its music", query), fel("span", "psrowmeta psfindq", "Looks for “" + query + "” in your browser"));
      tx.appendChild(fel("p", "psabout psfindhow", "Download the file there, open it and choose Retro Player. If its name fits, it comes in under this game."));
    } else tx.appendChild(fel("p", "psabout psfindhow", "Have its music as a file? Open it in Files and choose Retro Player, or import it here."));
    tx.appendChild(findButton("psflib psfindfile", "I have the file: Import…", () => playerImportTap()));
  }
  page.append(cover, tx);
  body.append(bar, page);
}

// ---- the way back
// a game that is new here came in (player.js playerImportArrived): was it one he looked for? names: what the import knows it by
export async function findArrived(q, id, names) {
  const once = q + "|" + id, wants = findWants();
  if (!wants.length || S.find.tried.has(once)) return false;
  S.find.tried.add(once);
  const g = playerGames().find(x => x.id === id), dir = g && findSysDir(g.system);
  S.find.offer = null;
  const mine = wants.filter(w => w.dir === dir);
  if (!g || !mine.length) return false;
  const all = [...new Set([...coverNamesOf(g), ...names].filter(Boolean))], noise = PLAYER_SYSTEMS.find(x => x.dir === dir).words.flatMap(w => w.split(" "));
  let hit = mine.find(w => findSameGame(all, w, noise)), known = false; // known: its name is another game's
  if (!hit) { // a shorter or a longer title: the cover finder's own rules, which refuse a guess between two games
    const sys = await coverSystemIndex(g.system).catch(() => null);
    if (sys) for (const n of all) { const c = coverCandidates(n, sys.index)[0]; known = known || !!c; const e = c && findGames([[c.name]], dir)[0]; hit = e && mine.find(w => findId(dir, w.key) === e.id); if (hit) break; }
  }
  if (!playerGames().some(x => x.id === id)) return false;
  if (!hit) { // a name that says nothing ("download (1)"): not filed, but its page asks once whether it is the game he just looked for
    if (!known && Date.now() - mine[0].at < FIND_OFFER_MS) S.find.offer = {id, want: mine[0]};
    return false;
  }
  findFile(id, hit, g.title);
  return true;
}
function findFile(id, hit, title) { // filed under the game he looked for
  const dir = hit.dir; S.find.offer = null;
  S.find.links = {...findLinks(), [id]: {key: hit.key, name: hit.name, dir, at: Date.now()}};
  findStore(FIND_LINK_KEY, S.find.links);
  S.find.wants = findWants().filter(w => w.key !== hit.key || w.dir !== dir); findStore(FIND_WANT_KEY, S.find.wants);
  if (S.impQueue && S.impQueue.title === title) S.impQueue.title = findTitleOf(id, title); // the line that says it is in the Library
  const pic = S.covers.rows.get(id); // looked up by the game's own name now; a picture he has stays
  if (pic && !coverCountsAs(id).length && pic.state !== "manual") coverForget(id, true).then(() => coversScan()); else coversScan();
  if (fid("playersheet").classList.contains("on") && !findTyping()) playerSheetRender();
  playerBar();
}
// what a game filed under the one he looked for is called: that game's name, unless its own says the same
export function findTitleOf(id, title) { const l = findLinks()[id]; return l && findId(l.dir, findKey(title)) !== findId(l.dir, l.key) ? l.name : title; }
export function findUnlink(id) { // the game left this device
  if (!findLinks()[id]) return;
  const {[id]: gone, ...rest} = S.find.links;
  S.find.links = rest; findStore(FIND_LINK_KEY, rest);
}
export function findNotThis(id) { // his "Not this game": its own title and a cover of its own again; its songs were never touched
  const l = findLinks()[id]; if (!l) return;
  findUnlink(id);
  const after = playerGames().find(x => x.id === id);
  if (S.impQueue && S.impQueue.title === l.name && after) S.impQueue.title = after.title;
  coverUseDrawn(id); // the file's name would find that box again: the drawn cover, and his "…" has the others
  playerSheetRender(); playerBar();
  setInfo("Not " + l.name + " any more: " + (after ? after.title : "it") + " keeps its songs");
}
export function findMenuItem(g) { const l = findLinks()[g.id]; return l ? [{text: "Not " + l.name, icon: PICO.trash, run: () => findNotThis(g.id)}] : []; }
export function findLandedLine(g) { // on the game's page, for its first week
  const l = findLinks()[g.id], o = S.find.offer, p = fel("span", "psfindlanded");
  if (!l && o && o.id === g.id) { const yes = findButton("", "This is " + o.want.name, () => { findFile(g.id, o.want, g.title); setInfo(o.want.name + " is in your Library"); }); yes.id = "playeristhis"; p.append(fel("span", "", "You looked for " + o.want.name + "."), yes); return p; }
  if (!l || Date.now() - l.at > FIND_TOLD_MS) return null;
  const b = findButton("", "Not this game", () => findNotThis(g.id)); b.id = "playernotthis";
  p.append(fel("span", "", "Filed under the game you looked for."), b);
  return p;
}

export function initFind1() {
  if (!PLAYER) return;
  const was = findStored(FIND_KEY);
  if (was && Date.now() - was.at < FIND_BACK_MS) {
    S.find.q = String(was.q || ""); S.find.sys = String(was.sys || "");
    const p = was.page; if (p && p.key && p.name && Array.isArray(p.pics)) S.find.page = p;
  }
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => { if (S.find.load.state === "part" && S.player.tab === "discover") { S.find.load.state = ""; findLoad(); } });
}
