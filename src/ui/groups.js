// Track groups (Josh #1181/#1183/#1345; option B of the 2026-11-27 mockups,
// docs/plans/2026-12-01-track-groups.md). A group is a name on each member's
// track: annotation (`group=Melody`, or `group="Lead Guitar"` when it has spaces), so it syncs, publishes and undoes like H.
// One group per track. Select mode (the ☐ chip, or Select several in a chip's menu) ticks several
// tracks; its strip groups them or hides / mutes / solos them together.
// "Show only" is a VIEW (S.viewOnly): this session, never a track: annotation,
// cleared when a song opens (Josh, 2026-12-01: it used to write hide=1 on every
// other track, and a reopened song came back with them all hidden).
// A song with 2+ drum tracks and no saved Drums group shows them as an
// automatic "Drums" group, derived on open and written nowhere until he
// changes it (his songs and captures are never edited to add it).
// Automatic instrument groups (docs/plans/2026-12-01-auto-track-groups.md and
// its review): on a game capture, tracks whose program changes all carry one
// value group as "Sample 23" (SNES) or "Instrument 44" (N64), and PS1 / PS2
// tracks whose capture wrote the same inst:<n> mark as "Program 60", derived
// and written nowhere the same way. Only captures: never his compositions, covers,
// imports or Save As copies. A track name is never evidence.
import { S } from "../state.js";
import { originOf, albumMetaCache, albumMetaFor } from "../model/provenance.js";
import { draftStoreKey } from "../platform/storage.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { updateTrackGains } from "../audio/engine.js";
import { clampViewImpl as clampView, drawImpl as draw, songRegionRight, setInfoImpl as setInfo, softFocus, songFitRowH, rowHFloor, dispPitchExtent, ROLL_AIR } from "./chrome.js";
import { trackColor, topRow } from "../render/roll.js";
import { trackIsDrums } from "../model/grid.js";
import { saveTrackDirs, renderTrackbarImpl as renderTrackbar } from "./trackbar.js";
import { songLS } from "../platform/songstore.js";
import { trackInEra } from "../model/eras.js";

// "none" = taken out of the automatic Drums group on purpose (a drum track
// with no word at all would fall straight back into it)
export const GROUP_NONE = "none";
const GROUP_AUTO_NAME = "Drums";
const LONG_PRESS_MS = 500;

// Spaces are fine (saved as group="Lead Guitar", model/rollnotes.js trackDirText);
// only a double quote is not. Runs of whitespace collapse to one space, case stays.
export function groupNameClean(s) {
  const w = String(s || "").replace(/"/g, "").replace(/\s+/g, " ").trim();
  if (!w || w.length > 32) return null;
  return w.toLowerCase() === GROUP_NONE ? null : w;
}
// Phase 1 chips and the word for the number their program byte holds. SNES:
// the sample number (SRCN, tools/nsf/midi-write.mjs); N64: the bank
// instrument. PS1 / PS2: the byte is not the game's instrument in many songs
// (review B1: AKAO's carry the articulation, FF X's carry nothing), so they
// group only by the capture's own inst:<n> mark (tr.inst, phase 2) and a song
// captured before the mark gets none. Any chip not listed (nsf, gbs, vgm, …)
// gets no instrument groups.
export const AUTO_GROUP_CHIPS = {spc: "Sample", usf: "Instrument", psf: "Program", psf2: "Program"};
export const INST_MARK_CHIPS = new Set(["psf", "psf2"]);
const AUTO_GROUP_MIN_TRACKS = 6; // tracks the parser kept, drums included: NES / GB / small SNES songs stay as they are
// The chip whose instrument groups this song gets, or null. Fails closed, and
// per SONG, not per folder: album.json must already be in (albumMetaCache),
// name an allowed chip and list this very song in nsf.tracks (the capture
// pipeline writes an entry for every song it captured; a song of his saved
// into a game's folder has none). Then the origin must be a capture and a
// local draft that is not the capture's own (his copy) gets none. Cheapest
// first: his compositions leave on the album lookup and never parse a draft.
export function autoGroupChip(key) {
  if (!key || !key.startsWith("albums/") || key.startsWith("albums/imports/")) return null;
  const m = /^(.*?)\/(?:songs\/)?([^/]+)\.mid$/.exec(key);
  const meta = m && albumMetaCache[m[1]];
  if (!meta || !meta.nsf || !meta.nsf.tracks || meta.nsf.tracks[m[2]] == null) return null;
  const chip = meta.nsf.chip || "nsf";
  if (!AUTO_GROUP_CHIPS[chip]) return null;
  if (originOf(key) !== "capture") return null;
  try { const d = JSON.parse(songLS.getItem(draftStoreKey(key)) || "null"); if (d && !d.capture) return null; } catch (err) { return null; }
  return chip;
}
// A track's one program value (every "pg" event the same), else null. Cached
// on the ctl array like CTL_INDEX (midi/parse.js): a new parse is a new array,
// so the group list itself is never cached and never stale.
const PROG_OF_CTL = new WeakMap();
export function trackProgramOf(tr) {
  const c = tr && tr.ctl;
  if (!c || !c.length) return null;
  if (PROG_OF_CTL.has(c)) return PROG_OF_CTL.get(c);
  let v = null;
  for (const e of c) if (e.c === "pg") { if (v === null) v = e.v; else if (e.v !== v) { v = -1; break; } }
  if (v === -1) v = null;
  PROG_OF_CTL.set(c, v);
  return v;
}
// [{name, tis, auto, why?}] in track order. auto = derived (Drums, or an
// instrument group, which carries why = {kind: chip, v: program}). Precedence
// per track: its saved group word, then group=none (in no automatic group),
// then Drums, then an instrument group.
export function songGroups() {
  if (!S.song) return [];
  const by = new Map(), out = [];
  S.song.tracks.forEach((tr, ti) => {
    const g = tr.group;
    if (!trackInEra(ti)) return; // a song in two versions: the groups of the one that is on
    if (!g || g.toLowerCase() === GROUP_NONE) return;
    const k = g.toLowerCase();
    if (!by.has(k)) { const e = {name: g, tis: [], auto: false}; by.set(k, e); out.push(e); }
    by.get(k).tis.push(ti);
  });
  if (!by.has(GROUP_AUTO_NAME.toLowerCase())) {
    const tis = S.song.tracks.map((_, ti) => ti).filter(ti => trackInEra(ti) && !S.song.tracks[ti].group && trackIsDrums(ti));
    if (tis.length >= 2) out.push({name: GROUP_AUTO_NAME, tis, auto: true});
  }
  const chip = S.autoGroups ? autoGroupChip(S.songKey) : null;
  const tracks = S.song.tracks;
  if (chip && tracks.length >= AUTO_GROUP_MIN_TRACKS) {
    const pitched = tracks.map((_, ti) => ti).filter(ti => tracks[ti].kind !== "audio" && !trackIsDrums(ti));
    const byV = new Map();
    const mark = INST_MARK_CHIPS.has(chip);
    for (const ti of pitched) {
      if (tracks[ti].group) continue;
      const v = mark ? (Number.isInteger(tracks[ti].inst) ? tracks[ti].inst : null) : trackProgramOf(tracks[ti]);
      if (v === null) continue;
      if (!byV.has(v)) byV.set(v, []);
      byV.get(v).push(ti);
    }
    for (const [v, tis] of byV) {
      const name = AUTO_GROUP_CHIPS[chip] + " " + v;
      // a group of every pitched track separates nothing (the song would open as one closed chip)
      if (tis.length < 2 || tis.length === pitched.length || by.has(name.toLowerCase())) continue;
      out.push({name, tis, auto: true, why: {kind: chip, v, mark}});
    }
  }
  return out.sort((a, b) => a.tis[0] - b.tis[0]);
}
// what the chip's tooltip says about an automatic group: the file's fact, never a name for the sound
export function autoGroupNote(g) {
  if (!g || !g.auto) return "";
  if (!g.why) return "Made for you: this song has " + g.tis.length + " drum tracks.";
  if (g.why.mark) return "Made for you: these " + g.tis.length + " tracks all play the game's " + AUTO_GROUP_CHIPS[g.why.kind].toLowerCase() + " " + g.why.v + " (its own number, not General MIDI).";
  return "Made for you: every program change on these " + g.tis.length + " tracks is " + g.why.v + ", the game's own " +
    AUTO_GROUP_CHIPS[g.why.kind].toLowerCase() + " number (not General MIDI).";
}
// For the AI wherever the groups are listed (review S5): a model reading
// "Instrument 44" as General MIDI would name a sound the song does not have.
export function autoGroupsCaveat(gs) {
  const kinds = [...new Set(gs.filter(g => g.why).map(g => AUTO_GROUP_CHIPS[g.why.kind]))];
  return kinds.length ? " — the number in " + kinds.map(k => k + " N").join(" / ") + " is the game's own instrument number in this file, not General MIDI; never name an instrument from it" : "";
}
// View ▾ → Display → Instrument groups (this device; Drums keeps its own behaviour)
export function setAutoGroups(on) {
  S.autoGroups = !!on;
  try { localStorage.setItem("nr-auto-groups", on ? "1" : "0"); } catch (err) { /* private mode: session only */ }
  if (S.song && !followOnlyGroup(songGroups())) renderTrackbar();
}
// A lit O follows the group it was lit on (S.viewOnlyGroup), on every track-bar
// draw: the switch, Ungroup, undo / redo, a Drums tick moving a member, a sync.
// Group gone → every track again (the roll would otherwise stay filtered with
// no chip left to undo it); members changed (a track added) → Only shows the
// new members; renamed → the group that holds exactly the shown tracks keeps
// it. Returns true when it redrew everything itself.
export function followOnlyGroup(gs) {
  const k = S.viewOnlyGroup;
  if (!k || !S.viewOnly) return false;
  const g = gs.find(x => x.name.toLowerCase() === k) || gs.find(x => tracksAreOnly(x.tis));
  if (!g) { showAllTracks(); return true; }
  S.viewOnlyGroup = g.name.toLowerCase();
  if (tracksAreOnly(g.tis)) return false;
  S.viewOnly = g.tis.slice();
  groupsRefresh();
  return true;
}
// setSong: album.json may land after the track bar first drew (a cold start
// reopening a capture, a deep link). When the verdict changes for the song
// still open, draw the bar once more; nothing is cached to go stale. The
// song's own origin (loadNotes) is not watched: it can only take groups away
// from a song album.json already lists as captured, and the next draw sees it.
export function autoGroupsWatch() {
  const key = S.songKey;
  if (!key || !key.startsWith("albums/")) return;
  const had = autoGroupChip(key);
  albumMetaFor(key).then(() => { if (S.song && S.songKey === key && autoGroupChip(key) !== had) renderTrackbar(); }).catch(() => {});
}
export function groupNamed(name) {
  const k = String(name || "").trim().toLowerCase();
  return songGroups().find(g => g.name.toLowerCase() === k) || null;
}
export function trackGroupOf(ti) {
  const g = songGroups().find(x => x.tis.includes(ti));
  return g ? g.name : null;
}
function groupsRefresh() { renderTrackbar(); buildScoreModel(); updateTrackGains(); clampView(); draw(); }
function trackSt(ti) { return S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false}); }

// Put tracks in a group (name null = in none). One undo step. Naming an
// automatic group (found by name: a song can have Drums and several instrument
// groups) saves it whole, so its other members don't drop out. Ungrouping
// writes group=none on every track some automatic group would take straight back.
export function setTracksGroup(tis, name) {
  const auto = name ? songGroups().find(g => g.auto && g.name.toLowerCase() === name.toLowerCase()) : null;
  const touched = new Set(tis);
  for (const ti of tis) S.song.tracks[ti].group = name || undefined;
  if (auto) for (const ti of auto.tis) { S.song.tracks[ti].group = name; touched.add(ti); }
  if (!name) {
    const back = songGroups().filter(g => g.auto);
    for (const ti of tis) if (back.some(g => g.tis.includes(ti))) S.song.tracks[ti].group = GROUP_NONE;
  }
  saveTrackDirs([...touched]);
  if (!followOnlyGroup(songGroups())) groupsRefresh();
}
// writes only the tracks whose flags really change, all as one undo step
function writeFlags(fn) {
  const changed = [];
  S.song.tracks.forEach((_, ti) => {
    const st = trackSt(ti), before = [!!st.muted, !!st.solo, !!st.hidden].join();
    fn(st, ti);
    if ([!!st.muted, !!st.solo, !!st.hidden].join() !== before) changed.push(ti);
  });
  if (changed.length) saveTrackDirs(changed);
  groupsRefresh();
  return changed.length;
}
// key: muted | solo | hidden; on undefined = flip (all on → off, else on)
export function setTracksFlag(tis, key, on) {
  if (on === undefined) on = !tis.every(ti => !!trackSt(ti)[key]);
  writeFlags((st, ti) => { if (tis.includes(ti)) st[key] = on; });
  return on;
}
export function tracksAreOnly(tis) {
  const v = S.viewOnly;
  return !!v && v.length === tis.length && tis.every(ti => v.includes(ti));
}
// render/roll.js trackShown reads S.viewOnly: the others leave the roll, their
// chips dim, they still play. No undo step — the song is not touched.
// Only also fits the roll's vertical view to the shown tracks (Josh #1357: a
// drums-only view left the kit lanes squeezed under an empty keyboard); Only
// off puts back the exact scroll and zoom from before. View only, never saved.
// group: the group's name when its O (or Ask's show_group) lit it, so Only
// follows that group (followOnlyGroup); the select strip's Show only has none.
export function showOnlyTracks(tis, group) {
  const fit = S.viewMode === "roll" && S.song;
  if (fit && !S.viewOnlyPrev) S.viewOnlyPrev = {y: S.view.y, rowH: S.view.rowH};
  S.viewOnly = tis.slice();
  S.viewOnlyGroup = group ? String(group).toLowerCase() : null;
  if (fit) {
    S.view.rowH = Math.max(rowHFloor(), songFitRowH()); // dispPitchExtent now reads the shown tracks only
    S.view.y = (topRow() - dispPitchExtent().hi - ROLL_AIR) * S.view.rowH;
  }
  groupsRefresh();
}
export function showAllTracks() {
  S.viewOnly = null;
  S.viewOnlyGroup = null;
  const prev = S.viewOnlyPrev;
  S.viewOnlyPrev = null;
  if (prev && S.viewMode === "roll") { S.view.rowH = prev.rowH; S.view.y = prev.y; }
  groupsRefresh();
}
// saved hides (each track's own H, a track: annotation) — not the view above
export function savedHiddenTracks() { return S.song ? S.song.tracks.map((_, ti) => ti).filter(ti => !!trackSt(ti).hidden) : []; }
// the shape the old Show only wrote (before 2026-12-01): every track hidden
// except exactly one group's. Real hides can match it too, so it is only
// reported, never undone without a tap.
export function showOnlyLeftover() {
  const hid = savedHiddenTracks();
  if (!hid.length) return null;
  const shown = S.song.tracks.map((_, ti) => ti).filter(ti => !hid.includes(ti));
  return songGroups().find(g => g.tis.length === shown.length && g.tis.every(ti => shown.includes(ti))) || null;
}
export function unhideAllTracks() { return writeFlags(st => { st.hidden = false; }); }
// the group chip's O or the hold menu: only this group, or
// (when it already is) everything back
export function toggleGroupOnly(g) {
  if (tracksAreOnly(g.tis)) { showAllTracks(); return false; }
  showOnlyTracks(g.tis, g.name); return true;
}
function groupOnlyTap(g) {
  const on = toggleGroupOnly(g);
  setInfo(on ? "showing " + g.name + " only in the roll — " + g.tis.length + " of " + S.song.tracks.length + " tracks; the others are dimmed and still play (tap O again for all)" : "all tracks showing");
}
export function tracksHeardOnly(tis) {
  return S.song.tracks.every((_, ti) => !!trackSt(ti).solo === tis.includes(ti));
}
// "Hear only": solo the tracks (every other solo off); again = no solos
export function hearOnlyTracks(tis, on) {
  if (on === undefined) on = !tracksHeardOnly(tis);
  writeFlags((st, ti) => { st.solo = on && tis.includes(ti); });
  return on;
}

// ---------------------------------------------------------------- select mode
export function trackPickStart(ti) {
  S.trackPick = ti === undefined || ti === null ? [] : [ti];
  S.trackPickLpAt = Date.now();
  closeGroupPop();
  renderTrackbar();
}
export function trackPickEnd() {
  if (!S.trackPick) return;
  S.trackPick = null;
  closeGroupPop();
  renderTrackbar();
}
export function trackPickToggle(ti) {
  const i = S.trackPick.indexOf(ti);
  if (i < 0) S.trackPick.push(ti); else S.trackPick.splice(i, 1);
  renderTrackbar();
}
// the click that ends a long press is the same finger lifting — not a tap
export function trackPickJustHeld() { return Date.now() - (S.trackPickLpAt || 0) < 700; }

export function longPress(el, fn) {
  let timer = 0, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  el.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    x0 = e.clientX; y0 = e.clientY; cancel();
    timer = setTimeout(() => { timer = 0; S.trackPickLpAt = Date.now(); fn(); }, LONG_PRESS_MS);
  });
  el.addEventListener("pointermove", e => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancel(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(ev, cancel);
  el.addEventListener("contextmenu", e => { e.preventDefault(); cancel(); S.trackPickLpAt = Date.now(); fn(); });
}

// Every control with a menu works one way (nr style guide "Tap, hold and ▾",
// to-do #2639): a tap does its one main thing; a hold, a right-click or the ▾
// joined to it opens its menu, the same one. `menu` must open, never toggle: a
// touch screen can report one hold as both a long press and a contextmenu.
// The click that ends a hold is swallowed however long the hold was, also when
// it lands on a button inside el (a chip's M / S).
export function tapAndHold(el, tap, menu) {
  let held = false, was = false;
  const swallow = e => {
    if (e.heldClick) return true;
    if (!held) return false;
    held = false; e.heldClick = true;
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    if (e.preventDefault) e.preventDefault();
    return true;
  };
  el.addEventListener("pointerdown", () => { held = false; }, {capture: true});
  el.addEventListener("click", swallow, {capture: true});
  // only a hold has a click to swallow: a right-click (or the menu key) sends none, and the next Enter must still count
  el.addEventListener("contextmenu", () => { was = held; }, {capture: true});
  longPress(el, () => { held = true; menu(); });
  el.addEventListener("contextmenu", () => { held = was; });
  el.addEventListener("click", e => { if (!swallow(e)) tap(e); });
}
// the ▾ half: opens the menu, or closes it when it is the open one
export function menuArrow(el, name, menu, isOpen, close) {
  el.dataset.menu = name;
  el.addEventListener("pointerdown", e => e.stopPropagation()); // its press is not a hold of the chip it sits in
  el.addEventListener("click", e => { e.stopPropagation(); if (isOpen()) close(); else menu(); });
  el.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); menu(); });
  return el;
}
// a chip's ▾ is a span: a <button> cannot sit in a role=button chip
export function chipArrow(name, label, menu, isOpen, close) {
  const a = document.createElement("span");
  a.className = "menuarrow";
  a.textContent = "▾";
  a.setAttribute("role", "button");
  a.setAttribute("aria-haspopup", "menu");
  a.setAttribute("aria-label", label);
  a.title = label;
  a.tabIndex = 0;
  return menuArrow(a, name, menu, isOpen, close);
}
export const groupPopIs = name => !!S.groupPop && S.groupPop.name === name;

function mkBtn(text, fn, cls) {
  const b = document.createElement("button");
  b.textContent = text;
  if (cls) b.className = cls;
  b.addEventListener("click", e => { e.stopPropagation(); fn(b); });
  return b;
}

// Groups are folders (Josh, 2026-12-01: Logic track stacks, Reaper folders).
// A group's chip stands in the row where its first member was; the members are
// NOT in the row until it is opened (tap), then they sit right after it in a
// tinted box. Open / closed is this device's view of the row (S.groupOpen,
// never saved, default closed); opening does not touch the roll — the chip's
// O beside its M / S does (and the hold menu's Show only). The box holds only
// the member chips (Josh #1357: a button in it pushed the first chip over).
// Select mode opens every folder so each track can be ticked.
export const groupIsOpen = g => !!S.trackPick || S.groupOpen.has(g.name.toLowerCase());
export function renderGroupFolder(bar, g, chipFor) {
  const only = tracksAreOnly(g.tis), open = groupIsOpen(g);
  const allOn = key => g.tis.every(ti => !!trackSt(ti)[key]);
  const chip = document.createElement("div");
  chip.className = "chip grp" + (only ? " only" : "") + (open ? " open" : "") + (allOn("muted") ? " muted" : "");
  chip.dataset.group = g.name;
  chip.setAttribute("role", "button");
  chip.tabIndex = 0;
  chip.setAttribute("aria-expanded", String(open));
  chip.setAttribute("aria-label", "Group " + g.name + ", " + g.tis.length + " tracks — " + (open ? "open; activate to close" : "closed; activate to open"));
  chip.title = (g.auto ? autoGroupNote(g) + " Saved with the song only once you change it. " : "") + "Tap: " + (open ? "close" : "open") + " the group · ▾ or hold: Show only, hide, hear only…";
  const car = document.createElement("span");
  car.className = "car";
  car.textContent = open ? "◂" : "▸"; // opens to the right, folds back to the left; a ▾ is only ever a menu
  const dia = document.createElement("span");
  dia.className = "dia";
  dia.textContent = "◆";
  dia.style.color = trackColor(g.tis[0]);
  const label = document.createElement("span");
  label.textContent = g.name;
  const n = document.createElement("span");
  n.className = "n";
  n.textContent = String(g.tis.length);
  // group-level M / S: mute or solo every member (each member's own M / S stays)
  const mk = (glyph, key, word) => {
    const on = allOn(key);
    const s = document.createElement("span");
    s.className = "solo" + (on ? " on" : "");
    s.textContent = glyph;
    s.setAttribute("role", "button");
    s.tabIndex = 0;
    s.setAttribute("aria-label", word + " group " + g.name);
    s.setAttribute("aria-pressed", String(on));
    s.dataset.gkey = key;
    s.addEventListener("click", e => { e.stopPropagation(); setTracksFlag(g.tis, key, !on); });
    return s;
  };
  // O: only this group in the roll (a session view, never saved), lit gold while on
  const o = document.createElement("span");
  o.className = "solo" + (only ? " on" : "");
  o.textContent = "O";
  o.setAttribute("role", "button");
  o.tabIndex = 0;
  o.setAttribute("aria-label", "Only " + g.name);
  o.setAttribute("aria-pressed", String(only));
  o.title = only ? "Showing only " + g.name + " — tap for all tracks" : "Only " + g.name + " in the roll (the others still play)";
  o.dataset.gkey = "only";
  o.addEventListener("click", e => { e.stopPropagation(); groupOnlyTap(g); });
  chip.append(car, dia, label, n, mk("M", "muted", "Mute"), mk("S", "solo", "Solo"), o);
  const openMenu = () => { if (!S.trackPick) openGroupMenu(g.name, chip); }; // while picking, a chip only ticks
  if (!S.trackPick) chip.append(chipArrow("group:" + g.name, "Group menu, " + g.name, openMenu, () => groupPopIs("group:" + g.name), closeGroupPop));
  tapAndHold(chip, () => {
    if (trackPickJustHeld()) return;
    if (S.trackPick) { // select mode: a group chip ticks its tracks
      const all = g.tis.every(ti => S.trackPick.includes(ti));
      S.trackPick = all ? S.trackPick.filter(ti => !g.tis.includes(ti)) : [...new Set([...S.trackPick, ...g.tis])];
      renderTrackbar(); return;
    }
    const k = g.name.toLowerCase();
    // opening a folder in the folded row (▾, first line only) unfolds it: the
    // members wrap below the chip, and folded they were cut off — an empty
    // tinted band (to-do #1344)
    if (S.groupOpen.has(k)) S.groupOpen.delete(k); else { S.groupOpen.add(k); S.trackExpand = true; }
    renderTrackbar();
  }, openMenu);
  const color = trackColor(g.tis[0]);
  chip.style.setProperty("--gc", color); // closed chip: a faint tint of the group colour
  if (!open) { bar.appendChild(chip); return; }
  // open: ONE frame in the group's colour wraps the chip and its members, so
  // several open groups still read as separate units (Josh, 2026-12-02)
  const frame = document.createElement("div");
  frame.className = "grpframe";
  frame.style.setProperty("--gc", color);
  const box = document.createElement("div");
  box.className = "grpbox";
  box.dataset.group = g.name;
  for (const ti of g.tis) box.appendChild(chipFor(S.song.tracks[ti], ti));
  frame.append(chip, box);
  bar.appendChild(frame);
}
// the ☐ chip at the end of the bar: select mode in one tap
export function renderPickChip(bar) {
  const c = document.createElement("div");
  c.className = "chip pickchip" + (S.trackPick ? " selected" : "");
  c.setAttribute("role", "button");
  c.tabIndex = 0;
  c.textContent = "☐";
  c.title = S.trackPick ? "Done selecting" : "Select several tracks";
  c.setAttribute("aria-label", c.title);
  c.addEventListener("click", () => { if (S.trackPick) trackPickEnd(); else trackPickStart(null); });
  bar.appendChild(c);
}
// the strip under the track row while select mode is on
export function renderPickStrip() {
  const strip = document.getElementById("trackpick");
  if (!strip) return;
  strip.innerHTML = "";
  strip.classList.toggle("on", !!S.trackPick);
  if (!S.trackPick || !S.song) return;
  const tis = S.trackPick.filter(ti => ti < S.song.tracks.length);
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = tis.length ? tis.length + " track" + (tis.length === 1 ? "" : "s") : "tap tracks to tick them";
  strip.append(who);
  const act = (label, fn) => { const b = mkBtn(label, fn); b.disabled = !tis.length; strip.append(b); return b; };
  act("Group…", b => openGroupName(tis, null, b)).classList.add("gold");
  act("Hide", () => setTracksFlag(tis, "hidden"));
  act("Show only", () => showOnlyTracks(tis));
  act("Mute", () => setTracksFlag(tis, "muted"));
  act("Solo", () => setTracksFlag(tis, "solo"));
  const done = mkBtn("Done", () => trackPickEnd());
  done.className = "done";
  strip.append(done);
}

// ---------------------------------------------------------------- the popover
export function closeGroupPop() {
  const pop = document.getElementById("grouppop");
  if (pop) { pop.classList.remove("on"); pop.innerHTML = ""; }
  S.groupPop = null;
}
function showGroupPop(anchor) {
  const pop = document.getElementById("grouppop");
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(6, Math.min(r.left, songRegionRight() - 300)) + "px";
  pop.style.top = (r.bottom + 6) + "px";
  pop.classList.add("on");
  return pop;
}
function popHead(pop, text) {
  const h = document.createElement("div");
  h.className = "phead";
  const t = document.createElement("span");
  t.textContent = text;
  h.append(t, mkBtn("✕", () => closeGroupPop(), "x"));
  pop.append(h);
}
// "Group…" (tis, rename = null) or "Rename…" (rename = the group's name)
export function openGroupName(tis, rename, anchor) {
  const pop = document.getElementById("grouppop");
  pop.innerHTML = "";
  S.groupPop = {kind: "name", tis: tis.slice(), rename};
  pop.setAttribute("aria-label", "Track group");
  popHead(pop, rename ? "Rename " + rename : "Group " + tis.length + " track" + (tis.length === 1 ? "" : "s") + " as");
  const finish = name => {
    closeGroupPop();
    setTracksGroup(tis, name);
    if (S.trackPick) trackPickEnd();
    setInfo(name ? tis.length + " track" + (tis.length === 1 ? "" : "s") + " in " + name + " — tap O on its chip to show just them (one ⟲ undoes the grouping)" : "taken out of their group");
  };
  if (!rename) {
    const row = document.createElement("div");
    row.className = "prow";
    for (const g of songGroups()) row.append(mkBtn("◆ " + g.name, () => finish(g.name), "pbtn"));
    if (tis.some(ti => trackGroupOf(ti))) row.append(mkBtn("none", () => finish(null), "pbtn new"));
    if (row.children.length) pop.append(row);
  }
  const row2 = document.createElement("div");
  row2.className = "prow";
  const input = document.createElement("input");
  input.type = "text";
  input.id = "groupname";
  input.placeholder = rename ? rename : "new group, e.g. Lead Guitar";
  input.value = rename || "";
  input.setAttribute("aria-label", "Group name");
  input.autocomplete = "off";
  input.spellcheck = false;
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.textContent = "a name, spaces are fine";
  const go = () => {
    const name = groupNameClean(input.value);
    if (!name) { hint.textContent = "1 to 32 characters, no double quote (not \"none\")"; hint.classList.add("bad"); softFocus(input); return; }
    finish(name);
  };
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  row2.append(input, mkBtn("Done", go, "pbtn gold"));
  pop.append(row2, hint);
  showGroupPop(anchor);
  softFocus(input, !!rename);
}
// a small menu in the same popover: [{text, fn, hint?}] rows under a title (＋∿'s "file or microphone", mic record Q1)
export function openChipMenu(title, rows, anchor, aria, name) {
  const pop = document.getElementById("grouppop");
  pop.innerHTML = "";
  S.groupPop = {kind: "menu", group: null, name};
  pop.setAttribute("aria-label", aria || title);
  popHead(pop, title);
  for (const r of rows) {
    const b = mkBtn(r.text, () => { closeGroupPop(); r.fn(); }, "fitem");
    if (r.id) b.id = r.id;
    if (r.hint) { const h = document.createElement("span"); h.className = "fhint"; h.textContent = r.hint; b.append(h); }
    pop.append(b);
  }
  showGroupPop(anchor);
  // keyboard: focus moves onto the menu's first row, a button (mic record UI review #15)
  const el = pop.querySelector && pop.querySelector(".fitem");
  if (el && typeof el.focus === "function") el.focus();
}
// a group chip's menu (▾, hold, right-click): hide / hear only / rename / ungroup / select these
export function openGroupMenu(name, anchor) {
  const g = groupNamed(name);
  if (!g) return;
  const pop = document.getElementById("grouppop");
  pop.innerHTML = "";
  S.groupPop = {kind: "menu", group: g.name, name: "group:" + g.name};
  pop.setAttribute("aria-label", "Track group");
  popHead(pop, g.name + " · " + g.tis.length + " tracks" + (g.auto ? " · made for you" : ""));
  const hidden = g.tis.every(ti => !!trackSt(ti).hidden);
  const heard = tracksHeardOnly(g.tis);
  const item = (text, fn) => pop.append(mkBtn(text, () => { closeGroupPop(); fn(); }, "fitem"));
  item(tracksAreOnly(g.tis) ? "Show all tracks" : "Show only " + g.name, () => groupOnlyTap(g));
  item(hidden ? "Show this group" : "Hide this group", () => setTracksFlag(g.tis, "hidden", !hidden));
  item(heard ? "Hear all tracks" : "Hear only " + g.name, () => hearOnlyTracks(g.tis, !heard));
  item("Rename…", () => openGroupName(g.tis, g.name, anchor));
  item("Ungroup", () => { setTracksGroup(g.tis, null); setInfo(g.name + " ungrouped — its tracks are unchanged"); });
  item("Select these", () => { S.trackPick = g.tis.slice(); S.trackPickLpAt = Date.now(); renderTrackbar(); });
  const saved = savedHiddenTracks();
  if (saved.length) item("Unhide " + saved.length + " hidden track" + (saved.length === 1 ? "" : "s"), () => { unhideAllTracks(); setInfo(saved.length + " track" + (saved.length === 1 ? "" : "s") + " unhidden — one ⟲ hides them again"); });
  showGroupPop(anchor);
}

export function initGroups1() {
  document.addEventListener("pointerdown", e => { // tap-away closes the group popover
    const pop = document.getElementById("grouppop");
    if (!pop || !pop.classList.contains("on") || pop.contains(e.target)) return;
    const arrow = e.target.closest && e.target.closest("[data-menu]");
    if (arrow && groupPopIs(arrow.dataset.menu)) return; // its own ▾ closes it (menuArrow); closed here, that click would open it again
    closeGroupPop();
  }, {capture: true});
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (document.getElementById("confirmsheet").classList.contains("on")) return; // a question over the menu: the key answers that one
    // an open menu takes the key and only closes: passed on, it would also clear the ruler's loop (chrome.js)
    const open = ["grouppop", "voicemenu", "metsheet"].map(id => document.getElementById(id)).find(m => m && m.classList.contains("on"));
    if (open) { if (open.id === "grouppop") closeGroupPop(); else open.classList.remove("on"); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
    else if (S.trackPick) trackPickEnd();
  }, {capture: true});
}
