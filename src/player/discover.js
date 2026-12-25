// src/player/discover.js (layer 4) — the Retro Player's Discover tab (retro-player#28): music that ships in the app, so a
// fresh install plays something with one tap and no network. The tracks are hand-picked and openly licensed;
// albums/discover/catalogue.json, the list all our apps share (read by ../platform/catalogue.js), names each one's
// composer, licence and source. tools/discover/build.mjs makes the files, tools/discover/check.mjs says what may stand in it.
//
// Discover sits beside the Library and never changes it: a track is in the Library only once it is kept (Keep: a list of
// paths on this device), as a game of its system, so By system and search treat it as any other. An unkept track still
// has a game to belong to (discoverGameOf) for the bar, Up next, hearts and playlists.
//
// While a Discover track is open the player shows its credit in a strip (a tap opens the licence, in the app). Its notes
// show as every song's do (./lanes.js).
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { readData } from "../platform/folder.js";
import { recentSongs } from "../platform/base.js";
import { setInfoImpl as setInfo, appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { setControl } from "../ui/controls.js";
import { PLAYER_SYSTEMS, playerQueueStart, playerSheetOpen, playerSheetRender, playerBar, playerFavSet, playerMark, PLAYER_STATE_WORD, coverEl, pico, PICO, head } from "./player.js";
import { listIsFav } from "./lists.js";
import { catalogueRead, CATALOGUE_DIR } from "../platform/catalogue.js";
import { lanesSync } from "./lanes.js";
import { blindCard } from "./blind.js";
import { renderFront, frontBring, frontRecentSays } from "./front.js";

export const DISCOVER_DIR = CATALOGUE_DIR;
export const DISCOVER_KEEP_KEY = "nr-player-kept";
export const DISCOVER_RECENT_MAX = 5;
export const DISCOVER_SHELF_MAX = 6; // covers on a system's shelf until "Show all n songs" is tapped: one line on an iPad, two on a phone

// ---- the catalogue (no DOM)

export function discoverPath(path) { return String(path || "").startsWith(DISCOVER_DIR); }
export function discoverCatalogueSet(file) { // catalogue.json → S.discover (what this app can use of it), or false when it is not one
  const cat = catalogueRead(file, DISCOVER_DIR);
  if (!cat) return false;
  S.discover.cat = cat;
  S.discover.byPath = new Map(cat.tracks.map(t => [t.path, t]));
  return true;
}
export async function discoverLoad() {
  if (S.discover.cat) return true;
  try {
    const r = await readData("songs", DISCOVER_DIR + "catalogue.json");
    if (!r.ok || !discoverCatalogueSet(await r.json())) throw new Error("no catalogue");
    return true;
  } catch (err) { S.discover.failed = true; return false; }
}
export function discoverTrack(path) { return S.discover.byPath.get(path) || null; }
export function discoverTracks() { return S.discover.cat ? S.discover.cat.tracks : []; }
export function discoverLicence(t) { return (t && S.discover.cat && S.discover.cat.licences[t.licence]) || null; }
export function discoverMaker(t) { return (t && t.maker) || ""; }
function discoverSystem(dir) { const s = PLAYER_SYSTEMS.find(x => x.dir === dir); return s ? s.label : ""; } // the names on screen are the Library's own list, never the catalogue's
function setGame(set, tracks) { // a set of tracks as a Library game (player.js playerGames' shape)
  const all = tracks.map(t => [t.title, t.path]);
  return {id: "disc:" + set.id, title: set.title, system: discoverSystem(set.machine), artist: set.maker, local: false, bundled: false, house: false, discover: true, dir: "discover/" + set.id,
    ordered: false, fxMode: "skip", all, songs: all, effects: [], marked: [], tagged: [], fx: 0};
}
const setTracks = set => discoverTracks().filter(t => t.set === set.id);
export function discoverGames() { return S.discover.cat ? S.discover.cat.sets.map(s => setGame(s, setTracks(s))) : []; }
export function discoverGameOf(path) { return discoverTrack(path) ? discoverGames().find(g => g.all.some(([, p]) => p === path)) || null : null; }
export function discoverKeptGames() { // the kept tracks, as the Library lists them
  if (!S.discover.cat) return [];
  const kept = new Set(S.discover.kept);
  return S.discover.cat.sets.map(s => setGame(s, setTracks(s).filter(t => kept.has(t.path)))).filter(g => g.all.length);
}
export function discoverBySystem() { // [{label, tracks}] in the Library's order of systems
  return PLAYER_SYSTEMS.map(sys => ({label: sys.label, tracks: discoverMixed(discoverTracks().filter(t => t.machine === sys.dir))}))
    .filter(x => x.tracks.length).sort((a, b) => (a.label < b.label ? -1 : 1));
}
// a shelf shows its first few: one of each composer's in turn, so a composer with many does not fill it; then the list's order
export function discoverMixed(tracks, n = DISCOVER_SHELF_MAX) {
  const by = new Map(), first = [];
  for (const t of tracks) { if (!by.has(t.maker)) by.set(t.maker, []); by.get(t.maker).push(t); }
  for (let i = 0; first.length < Math.min(n, tracks.length); i++) for (const list of by.values()) if (list[i] && first.length < n) first.push(list[i]);
  return first.concat(tracks.filter(t => !first.includes(t)));
}
export function discoverByMaker() { // [{maker, tracks}] A–Z
  const by = new Map();
  for (const t of discoverTracks()) { const m = discoverMaker(t); if (!by.has(m)) by.set(m, []); by.get(m).push(t); }
  return [...by].map(([maker, tracks]) => ({maker, tracks})).sort((a, b) => a.maker.localeCompare(b.maker, undefined, {sensitivity: "base"}));
}
export function discoverRecent() { // the Discover tracks played last on this device, newest first
  return recentSongs().map(r => r && r.key).filter(p => discoverTrack(p)).slice(0, DISCOVER_RECENT_MAX).map(discoverTrack);
}

export function discoverFind(q) { // the tracks a Library search can point to: named so, or by that composer or set, and not in the Library already
  q = (q || "").trim().toLowerCase().replace(/\s+/g, " ");
  return q ? discoverTracks().filter(t => !discoverKept(t.path) && [t.title, discoverMaker(t), (discoverGameOf(t.path) || {}).title].some(x => String(x).toLowerCase().includes(q))) : [];
}
export function discoverPlays() { // the open song was started in Discover, or is only there: the bar's list button goes back there
  if (S.currentPath && (S.player.queueSrc || {}).home) return true; // started from a cover of the front page (./front.js), which stands on this tab
  return !!discoverTrack(S.currentPath) && (!discoverKept(S.currentPath) || (S.player.queueSrc || {}).kind === "one");
}

// a licence file wraps its lines at 70 columns and rules them off with ====: each paragraph as one line, so it reads at any width
export function discoverText(s) { return s.split(/\n\s*\n/).map(p => p.split("\n").map(l => l.trim()).join(" ").trim()).filter(p => p && !/^[=_ ]+$/.test(p)).join("\n\n"); }

// ---- Keep

export function discoverKept(path) { return S.discover.kept.includes(path); }
function keptLoad() { try { const a = JSON.parse(localStorage.getItem(DISCOVER_KEEP_KEY) || "[]"); return Array.isArray(a) ? a.filter(p => typeof p === "string" && discoverPath(p)) : []; } catch (err) { return []; } }
export function discoverKeep(path, on) { // on: in the Library; → what it is now
  if (!discoverTrack(path)) return false;
  S.discover.kept = S.discover.kept.filter(p => p !== path).concat(on ? [path] : []);
  let saved = true;
  try { localStorage.setItem(DISCOVER_KEEP_KEY, JSON.stringify(S.discover.kept)); } catch (err) { saved = false; }
  // no status line when it worked: the button says Kept, and a line would cover the credit (UI review 1)
  if (!saved) setInfo("This device's storage is full: what you keep now is forgotten when the app closes");
  if (!on && listIsFav(path)) playerFavSet(path, false); // a favorite is always a kept song (playerFavSet keeps it)
  delete S.player.credits["disc:" + discoverTrack(path).set]; // read again for the tracks it holds now
  discoverStrip();
  const sheet = discEl("playersheet");
  if (sheet && sheet.classList.contains("on")) playerSheetRender();
  playerBar();
  return on;
}

// a tap on Keep, Kept or the "…" list's own line. Taking out a song with a heart takes the heart too, so that asks first
export async function discoverKeepTap(path) { // → what it is now
  const t = discoverTrack(path); if (!t) return false;
  if (!discoverKept(path)) return discoverKeep(path, true);
  if (listIsFav(path) && !await appConfirm("Take " + t.title + " out of your Library?", "Its heart goes too, so it leaves your Favorites. The song stays in Discover.", "Take it out", "Keep it", {cancelFirst: true, danger: true})) return true;
  return discoverKeep(path, false);
}

// ---- playing

export function discoverPlay(tracks, path) { // these tracks are Up next, starting at path; "one": the queue is this row's, not a game's
  const songs = tracks.map(t => [t.title, t.path]);
  return playerQueueStart(songs, Math.max(0, songs.findIndex(([, p]) => p === path)), {kind: "one"});
}
export function discoverStart() { const c = S.discover.cat, t = c && (discoverTrack(c.start) || c.tracks[0]); return t || null; }
const startQueue = () => discoverBySystem().flatMap(g => g.tracks); // Start here: the shelves' order, from the start song on

// ---- the tab

const discEl = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function trackCover(t) { return coverEl({title: t.title, system: (discoverGameOf(t.path) || {}).system}); }
export function discoverOpenCredit(path) { S.discover.page = path; playerSheetOpen("discover"); }

export function renderDiscover(body) {
  const open = S.discover.page && discoverTrack(S.discover.page), own = !open && renderFront(body); // the person's own covers first (./front.js)
  if (!S.discover.cat) {
    body.appendChild(el("p", "psabout", S.discover.failed ? "Discover did not load. Close the app and open it again." : "Loading Discover…"));
    return;
  }
  if (open) { renderCredit(body, open); return; }
  const n = discoverTracks().length;
  // three parts: what to start with, the shelves, the composers. A phone stacks them (the wrappers take no part in its
  // layout); an iPad's page sets them side by side so its whole width is used (css/app.css .psdpage)
  const parts = el("div", "psdpage"), start = el("div", "psdstart"), shelves = el("div", "psdshelves"), makers = el("div", "psdmakers");
  parts.append(start, shelves, makers);
  body.appendChild(el("p", "psabout psdintro", n + " songs written for game machines, ready to play. No download, no connection."));
  const first = discoverStart();
  const hero = el("div", "psdhero"), tx = el("div", "psdherotx");
  const play = el("button", (own ? "" : "primary ") + "psdplay"); play.innerHTML = pico(PICO.play) + "<span>Play</span>"; play.setAttribute("aria-label", "Play " + first.title + ", then the rest of Discover");
  play.addEventListener("click", () => discoverPlay(startQueue(), first.path));
  tx.append(el("span", "psdkicker", "Start here"), el("span", "psdherotitle", first.title), el("span", "psrowmeta", "by " + discoverMaker(first)), play);
  hero.append(trackCover(first), tx);
  start.append(hero, blindCard());
  if (!own) start.appendChild(frontBring());
  body.appendChild(parts);
  const recent = own ? [] : discoverRecent(); // the front page's own row holds them then
  // on a phone one cover alone repeats the shelf right under it; on an iPad, where the shelves stand apart, only the song that is open
  if (frontRecentSays(recent.length, S.player.layout !== "tablet" || recent[0] && recent[0].path === S.currentPath)) shelf(shelves, "RECENTLY PLAYED", recent);
  for (const g of discoverBySystem()) shelf(shelves, (g.label + " · " + songs(g.tracks.length)).toUpperCase(), g.tracks, g.label);
  makers.appendChild(head("BY COMPOSER"));
  for (const m of discoverByMaker()) {
    const row = el("div", "psrow"), b = el("button", "psrowmain"), t = el("span", "psrowtx"), g = discoverGameOf(m.tracks[0].path);
    t.append(el("span", "psrowtitle", m.maker), el("span", "psrowmeta", [g.title, g.system, songs(m.tracks.length).replace(" ", "\u00a0")].join(" · ")));
    const go = el("span", "psdgo"); go.innerHTML = pico(PICO.play); go.setAttribute("aria-hidden", "true");
    b.append(coverEl(g), t, go);
    b.setAttribute("aria-label", "Play " + songs(m.tracks.length) + " by " + m.maker);
    b.addEventListener("click", () => discoverPlay(m.tracks, m.tracks[0].path));
    row.appendChild(b); makers.appendChild(row);
  }
}
const songs = n => n + (n === 1 ? " song" : " songs");
function shelf(body, title, tracks, label) { // a heading and its tracks, one tap each. label: a system's shelf, folded to its first covers
  body.appendChild(head(title));
  const row = el("div", "psdshelf"), all = !label || tracks.length <= DISCOVER_SHELF_MAX || S.discover.shelves.includes(label);
  for (const t of all ? tracks : tracks.slice(0, DISCOVER_SHELF_MAX)) {
    const b = el("button", "psdcard"), meta = el("span", "psrowmeta"); b.dataset.path = t.path;
    b.append(trackCover(t), el("span", "psdname", t.title), meta);
    playerMark(now => {
      const st = now.path === t.path ? now.state : "";
      b.classList.toggle("on", !!st);
      meta.textContent = PLAYER_STATE_WORD[st] || (discoverKept(t.path) ? "In your Library" : discoverMaker(t));
      b.setAttribute("aria-label", "Play " + t.title + " by " + discoverMaker(t) + (st ? ", " + st : ""));
    });
    b.addEventListener("click", () => discoverPlay(tracks, t.path));
    row.appendChild(b);
  }
  body.appendChild(row);
  if (!label || tracks.length <= DISCOVER_SHELF_MAX) return;
  const more = el("button", "psflib psdmore", all ? "Show fewer" : "Show all " + songs(tracks.length)); more.setAttribute("aria-expanded", String(all)); more.setAttribute("aria-label", all ? "Show fewer " + label + " songs" : "Show all " + tracks.length + " " + label + " songs");
  more.addEventListener("click", () => {
    S.discover.shelves = S.discover.shelves.filter(x => x !== label).concat(all ? [] : [label]);
    playerSheetRender();
    const next = [...discEl("playerbody").querySelectorAll(".psdmore")].find(b => b.getAttribute("aria-label").includes(" " + label + " songs"));
    if (next) { next.focus({preventScroll: true}); if (all) next.scrollIntoView({block: "center"}); }
  });
  body.appendChild(more);
}
function creditLine(text) { // an address in it is a link, the words stay as they are
  const p = el("p", "psabout psdcredit");
  for (const part of text.split(/(https?:\/\/\S+)/).filter(Boolean)) {
    if (!/^https?:/.test(part)) { p.appendChild(document.createTextNode(part)); continue; }
    const a = el("a", "", part); a.href = part; a.target = "_blank"; a.rel = "noopener"; p.appendChild(a);
  }
  return p;
}
// the credit page: who made it, what the licence allows, its whole text, and where it is from. All of it is in the app
function renderCredit(body, t) {
  const lic = discoverLicence(t), g = discoverGameOf(t.path), maker = discoverMaker(t);
  const bar = el("div", "psgamebar"), back = el("button", "psback"); back.id = "playerback"; back.innerHTML = '<span aria-hidden="true">‹</span> Discover'; back.setAttribute("aria-label", "Back to Discover");
  back.addEventListener("click", () => {
    S.discover.page = null; playerSheetRender();
    const box = discEl("playerbody"), card = [...box.querySelectorAll(".psdcard")].filter(c => c.dataset.path === t.path).pop(); // back at the song, not at the top of a long page
    box.scrollTop = 0; if (card) card.scrollIntoView({block: "center"});
  });
  bar.appendChild(back);
  const hero = el("div", "psdhero psdcredithero"), tx = el("div", "psdherotx");
  tx.append(el("h3", "psdherotitle", t.title), el("span", "psrowmeta", "by " + maker), el("span", "psrowmeta", g.title + " · " + g.system), keepButton(t));
  hero.append(trackCover(t), tx);
  body.append(bar, hero, head("LICENCE"), el("p", "psabout psdlic", lic.name), el("p", "psabout", lic.plain));
  if (t.creditAsked) body.append(head("CREDIT"), creditLine(t.credit)); // the composer's own words, as asked for
  body.append(head("SOURCE"));
  const p = el("p", "psabout"), a = el("a", "psdsource", t.source.replace(/^https?:\/\//, "")); a.href = t.source; a.target = "_blank"; a.rel = "noopener";
  p.appendChild(a); body.append(p, el("p", "psrowmeta psdnote", "Taken from there on " + t.got + ". " + t.changes));
  body.append(head("LICENCE TEXT"));
  const text = el("p", "psdtext", S.discover.texts[t.notice] || "Loading…"); body.appendChild(text);
  if (!S.discover.texts[t.notice]) readData("songs", DISCOVER_DIR + t.notice).then(r => r.ok ? r.text() : Promise.reject(new Error("not found")))
    .then(s => { S.discover.texts[t.notice] = text.textContent = discoverText(s); }, () => { text.textContent = "The text did not load. It is at " + lic.url; });
}
function keepButton(t) {
  const on = discoverKept(t.path), b = el("button", "psdkeep" + (on ? " on" : ""), keepWord(on));
  b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", keepLabel(t, on));
  b.addEventListener("click", () => discoverKeepTap(t.path));
  return b;
}
// a phone's button says where the song goes ("Keep" alone did not); an iPad's bar has room for one word, and Library beside it
const keepWord = on => S.player.layout === "tablet" ? (on ? "Kept" : "Keep") : on ? "In Library" : "Keep in Library";
const keepLabel = (t, on) => on ? t.title + " is in your Library. Take it out" : "Keep " + t.title + " in your Library";

// ---- the strip under the bar: name, maker, licence and source of the Discover track that is open; nothing for other songs

export function discoverStrip() {
  const box = discEl("playercredit"); if (!box) return;
  const t = S.blind.secret ? null : discoverTrack(S.currentPath); // a blind test's question is not named here either
  const key = (t ? t.path + "|" + discoverKept(t.path) : "") + "|" + discoverPlays() + "|" + S.player.layout;
  if (S.discover.strip === key) return;
  S.discover.strip = key;
  box.hidden = !t;
  const lib = discEl("playerlib"), to = discoverPlays() ? "Discover" : "Library", lbl = discEl("playerliblbl");
  if (lib) setControl("playerlib", {aria: to}); if (lbl) lbl.textContent = to;
  const bar = discEl("playerbar"); if (bar) bar.classList.toggle("psdiscover", !!t);
  if (!t) return;
  const lic = discoverLicence(t), src = t.source.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, ""); // the site alone: a whole address is cut off on a phone, and stands on the page behind this line
  discEl("pcredittitle").textContent = [(discoverGameOf(t.path) || {}).title, discoverMaker(t)].filter(Boolean).join(" · "); // the title is in the bar right over it; the game is the name the Library files it under
  discEl("pcreditlic").textContent = lic.short + " licence ›";
  discEl("pcreditsrc").textContent = " · " + src;
  setControl("pcreditopen", {aria: t.title + " by " + discoverMaker(t) + ". Licence " + lic.short + ". Source " + src + ". Open the licence"});
  const on = discoverKept(t.path), k = discEl("pcreditkeep");
  k.textContent = keepWord(on);
  k.classList.toggle("on", on); k.setAttribute("aria-pressed", String(on));
  setControl("pcreditkeep", {aria: keepLabel(t, on)});
}

export function initDiscover1() {
  if (!PLAYER) return;
  S.discover.kept = keptLoad();
  discEl("pcreditopen").addEventListener("click", () => { if (discoverTrack(S.currentPath)) discoverOpenCredit(S.currentPath); });
  discEl("pcreditkeep").addEventListener("click", () => { discoverKeepTap(S.currentPath); });
  discoverLoad().then(() => {
    playerBar(); discoverStrip();
    const sheet = discEl("playersheet");
    if (sheet && sheet.classList.contains("on") && (S.player.tab === "discover" || S.player.tab === "library" && S.discover.kept.length)) playerSheetRender(); // kept tracks join the Library's list
  });
  setInterval(() => { discoverStrip(); lanesSync(); }, 250);
}
