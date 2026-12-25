// src/player/discover.js (layer 4) — the songs that come with the app (retro-player#28): hand-picked and openly licensed, so a
// fresh install plays something with one tap and no network. albums/discover/catalogue.json, the list all our apps share
// (read by ../platform/catalogue.js), names each one's composer, licence and source. tools/discover/build.mjs makes the
// files, tools/discover/check.mjs says what may stand in it.
//
// Nobody looks for them (to-do #3075), so they stand in one place only: "Try one now" on the first tab while he has brought
// nothing yet (./find.js). Their credits are always in Settings, as the licences ask. A track is in the Library only once it
// is kept (Keep: a list of paths on this device), as a game of its system. An unkept track still has a game to belong to
// (discoverGameOf) for the bar, Up next, hearts and playlists.
//
// While a Discover track is open the player shows its credit in a strip (a tap opens the licence, in the app). Its notes
// show as every song's do (./lanes.js).
import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { readData } from "../platform/folder.js";
import { setInfoImpl as setInfo, appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { setControl } from "../ui/controls.js";
import { PLAYER_SYSTEMS, playerQueueStart, playerSheetOpen, playerSheetRender, playerBar, playerFavSet, coverEl, pico, PICO, head } from "./player.js";
import { listIsFav } from "./lists.js";
import { catalogueRead, CATALOGUE_DIR } from "../platform/catalogue.js";
import { lanesSync } from "./lanes.js";
import { frontBring } from "./front.js";

export const DISCOVER_DIR = CATALOGUE_DIR;
export const DISCOVER_KEEP_KEY = "nr-player-kept";
const DISCOVER_MIX = 6;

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
// the first few are one of each composer's in turn, so a composer with many does not fill them; then the list's order
export function discoverMixed(tracks, n = DISCOVER_MIX) {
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
export function discoverPlays() { // the open song was started on the first tab, or is only there: the bar's list button goes back there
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
  if (listIsFav(path) && !await appConfirm("Take " + t.title + " out of your Library?", "Its heart goes too, so it leaves your Favorites. The song stays in the app: Settings lists it.", "Take it out", "Keep it", {cancelFirst: true, danger: true})) return true;
  return discoverKeep(path, false);
}

// ---- playing

export function discoverPlay(tracks, path) { // these tracks are Up next, starting at path; "one": the queue is this row's, not a game's
  const songs = tracks.map(t => [t.title, t.path]);
  return playerQueueStart(songs, Math.max(0, songs.findIndex(([, p]) => p === path)), {kind: "one"});
}
export function discoverStart() { const c = S.discover.cat, t = c && (discoverTrack(c.start) || c.tracks[0]); return t || null; }
const startQueue = () => discoverBySystem().flatMap(g => g.tracks); // system by system, from the start song on

// ---- the pages

const discEl = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function trackCover(t) { return coverEl({title: t.title, system: (discoverGameOf(t.path) || {}).system}); }
export function discoverOpenCredit(path) { S.discover.page = path; playerSheetOpen("settings"); }

const songs = n => n + (n === 1 ? " song" : " songs");
// the first tab while he has brought nothing: one tune that plays at once, then how to bring his own
export function discoverTryOne(body) {
  const first = S.discover.cat && discoverStart();
  if (first) {
    const hero = el("div", "psdhero psdtry"), tx = el("div", "psdherotx"), play = el("button", "primary psdplay");
    play.innerHTML = pico(PICO.play) + "<span>Play</span>"; play.setAttribute("aria-label", "Play " + first.title + ", then the other songs that come with the app");
    play.addEventListener("click", () => discoverPlay(startQueue(), first.path));
    tx.append(el("span", "psdkicker", "Try one now"), el("span", "psdherotitle", first.title), el("span", "psrowmeta", "by " + discoverMaker(first) + " · comes with the app"), play);
    hero.append(trackCover(first), tx);
    body.appendChild(hero);
  } else if (!S.discover.failed) body.appendChild(el("p", "psabout", "Loading…"));
  body.appendChild(frontBring());
}
// Settings: the songs that come with the app, each with its maker, licence and source. They play nowhere else once he has his own
export function discoverSettingsBlock(body) {
  if (!S.discover.cat) return;
  const b = el("button", "psflib", "Composers and licences"); b.id = "pfreesongs"; b.setAttribute("aria-label", "Songs that come with the app: composers and licences");
  b.addEventListener("click", () => { S.discover.page = "list"; playerSheetRender(); discEl("playerbody").scrollTop = 0; });
  body.append(head("SONGS THAT COME WITH THE APP · " + songs(discoverTracks().length) + ", openly licensed"), b);
}
export function renderCredits(body) { // S.discover.page: "list", or one song's path
  const open = discoverTrack(S.discover.page);
  if (open) { renderCredit(body, open); return; }
  body.appendChild(creditBack("Settings", null));
  body.appendChild(el("p", "psabout psdintro", "Written for game machines and shared by their composers. Tap a song for its licence and source."));
  for (const m of discoverByMaker()) {
    const h = el("div", "pshead psplain", m.maker); h.setAttribute("role", "heading"); h.setAttribute("aria-level", "3"); body.appendChild(h); // a name as its owner writes it (playerPlainHeads would lower it)
    for (const t of m.tracks) {
      const row = el("div", "psrow"), b = el("button", "psrowmain"), tx = el("span", "psrowtx"), go = el("span", "psdgo", "›"); go.setAttribute("aria-hidden", "true");
      tx.append(el("span", "psrowtitle", t.title), el("span", "psrowmeta", [discoverGameOf(t.path).system, discoverLicence(t).short].filter(Boolean).join(" · ")));
      b.dataset.path = t.path; b.append(tx, go);
      b.addEventListener("click", () => { S.discover.page = t.path; playerSheetRender(); discEl("playerbody").scrollTop = 0; });
      row.appendChild(b); body.appendChild(row);
    }
  }
}
function creditBack(word, to, then) { // ‹ word: to the list, or out to Settings
  const bar = el("div", "psgamebar"), back = el("button", "psback"); back.id = "playerback"; back.innerHTML = '<span aria-hidden="true">‹</span> ' + word; back.setAttribute("aria-label", "Back to " + word);
  back.addEventListener("click", () => { S.discover.page = to; playerSheetRender(); if (then) then(); else { const b = discEl("pfreesongs"); if (b && b.scrollIntoView) b.scrollIntoView({block: "center"}); } });
  bar.appendChild(back);
  return bar;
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
  const bar = creditBack("All songs", "list", () => { const row = [...discEl("playerbody").querySelectorAll(".psrowmain")].find(b => b.dataset.path === t.path); if (row) row.scrollIntoView({block: "center"}); }); // back at the song, not at the top of a long page
  const hero = el("div", "psdhero psdcredithero"), tx = el("div", "psdherotx");
  const play = el("button", "psdkeep", "Play"); play.setAttribute("aria-label", "Play " + t.title); play.addEventListener("click", () => discoverPlay([t], t.path));
  const acts = el("div", "psdacts"); acts.append(play, keepButton(t));
  tx.append(el("h3", "psdherotitle", t.title), el("span", "psrowmeta", "by " + maker), el("span", "psrowmeta", g.title + " · " + g.system), acts);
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
  const lib = discEl("playerlib"), find = discoverPlays(), lbl = discEl("playerliblbl");
  if (lib) setControl("playerlib", {aria: find ? "Find a game" : "Library"}); if (lbl) lbl.textContent = find ? "Find" : "Library";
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
    if (sheet && sheet.classList.contains("on") && (S.player.tab === "discover" && !S.find.q || S.player.tab === "settings" || S.player.tab === "library" && S.discover.kept.length)) playerSheetRender(); // kept tracks join the Library's list
  });
  setInterval(() => { discoverStrip(); lanesSync(); }, 250);
}
