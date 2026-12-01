// Track groups (Josh #1181/#1183/#1345; option B of the 2026-11-27 mockups,
// docs/plans/2026-12-01-track-groups.md). A group is one word on each member's
// track: annotation (`group=Melody`), so it syncs, publishes and undoes like H.
// One group per track. Select mode (hold a chip, or the ☐ chip) ticks several
// tracks; its strip groups them or hides / mutes / solos them together. A group
// chip shows only its tracks (hide=1 on every other track, ONE undo step).
// A song with 2+ drum tracks and no saved Drums group shows them as an
// automatic "Drums" group, derived on open and written nowhere until he
// changes it (his songs and captures are never edited to add it).
import { S } from "../state.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { updateTrackGains } from "../audio/engine.js";
import { clampViewImpl as clampView, drawImpl as draw, songRegionRight, setInfoImpl as setInfo, softFocus } from "./chrome.js";
import { trackColor } from "../render/roll.js";
import { trackIsDrums } from "../model/grid.js";
import { saveTrackDirs, renderTrackbarImpl as renderTrackbar } from "./trackbar.js";

// "none" = taken out of the automatic Drums group on purpose (a drum track
// with no word at all would fall straight back into it)
export const GROUP_NONE = "none";
const GROUP_AUTO_NAME = "Drums";
const LONG_PRESS_MS = 500;

// one word: the track: line is key=value words split on spaces
export function groupNameClean(s) {
  const w = String(s || "").trim().replace(/\s+/g, "-");
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_'-]{0,23}$/u.test(w)) return null;
  return w.toLowerCase() === GROUP_NONE ? null : w;
}
// [{name, tis, auto}] in track order; auto = the derived Drums group
export function songGroups() {
  if (!S.song) return [];
  const by = new Map(), out = [];
  S.song.tracks.forEach((tr, ti) => {
    const g = tr.group;
    if (!g || g.toLowerCase() === GROUP_NONE) return;
    const k = g.toLowerCase();
    if (!by.has(k)) { const e = {name: g, tis: [], auto: false}; by.set(k, e); out.push(e); }
    by.get(k).tis.push(ti);
  });
  if (!by.has(GROUP_AUTO_NAME.toLowerCase())) {
    const tis = S.song.tracks.map((_, ti) => ti).filter(ti => !S.song.tracks[ti].group && trackIsDrums(ti));
    if (tis.length >= 2) out.push({name: GROUP_AUTO_NAME, tis, auto: true});
  }
  return out.sort((a, b) => a.tis[0] - b.tis[0]);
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

// Put tracks in a group (name null = in none). One undo step. Naming the
// automatic Drums group saves it whole, so its other members don't drop out.
export function setTracksGroup(tis, name) {
  const auto = songGroups().find(g => g.auto);
  const touched = new Set(tis);
  for (const ti of tis) S.song.tracks[ti].group = name || undefined;
  if (name && auto && auto.name.toLowerCase() === name.toLowerCase())
    for (const ti of auto.tis) { S.song.tracks[ti].group = name; touched.add(ti); }
  if (!name) {
    const back = songGroups().find(g => g.auto);
    if (back) for (const ti of tis) if (back.tis.includes(ti)) S.song.tracks[ti].group = GROUP_NONE;
  }
  saveTrackDirs([...touched]);
  groupsRefresh();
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
  return S.song.tracks.every((_, ti) => !!trackSt(ti).hidden === !tis.includes(ti));
}
export function showOnlyTracks(tis) { writeFlags((st, ti) => { st.hidden = !tis.includes(ti); }); }
export function showAllTracks() { writeFlags(st => { st.hidden = false; }); }
// a group chip's tap: only this group, or (when it already is) everything back
export function toggleGroupOnly(g) {
  if (tracksAreOnly(g.tis)) { showAllTracks(); return false; }
  showOnlyTracks(g.tis); return true;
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

function mkBtn(text, fn, cls) {
  const b = document.createElement("button");
  b.textContent = text;
  if (cls) b.className = cls;
  b.addEventListener("click", e => { e.stopPropagation(); fn(b); });
  return b;
}

// the group that is lit "show only" right now (its chip gold), or null
export function onlyGroup() { return songGroups().find(g => tracksAreOnly(g.tis)) || null; }
// the ◆ a member track's chip wears before its name, in the group's colour (null = not in a group)
export function groupMark(ti) {
  const g = songGroups().find(x => x.tis.includes(ti));
  if (!g) return null;
  const d = document.createElement("span");
  d.className = "dia";
  d.textContent = "◆";
  d.title = "In group " + g.name;
  d.style.color = trackColor(g.tis[0]);
  return d;
}

// the group chips at the start of the track bar, then a thin divider
export function renderGroupChips(bar) {
  const groups = songGroups();
  for (const g of groups) {
    const only = tracksAreOnly(g.tis);
    const chip = document.createElement("div");
    chip.className = "chip grp" + (only ? " only" : "");
    chip.dataset.group = g.name;
    chip.setAttribute("role", "button");
    chip.tabIndex = 0;
    chip.setAttribute("aria-pressed", String(only));
    chip.setAttribute("aria-label", "Group " + g.name + ", " + g.tis.length + " tracks — " + (only ? "showing only these; activate to show all" : "activate to show only these") + "; hold for more");
    chip.title = g.auto ? "Made for you: this song has " + g.tis.length + " drum tracks. Saved with the song only once you change it." : "Tap: show only " + g.name + " · hold: more";
    const dia = document.createElement("span");
    dia.className = "dia";
    dia.textContent = "◆";
    dia.style.color = trackColor(g.tis[0]);
    const label = document.createElement("span");
    label.textContent = g.name;
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = String(g.tis.length);
    chip.append(dia, label, n);
    chip.addEventListener("click", () => {
      if (trackPickJustHeld()) return;
      if (S.trackPick) { // select mode: a group chip ticks its tracks
        const all = g.tis.every(ti => S.trackPick.includes(ti));
        S.trackPick = all ? S.trackPick.filter(ti => !g.tis.includes(ti)) : [...new Set([...S.trackPick, ...g.tis])];
        renderTrackbar(); return;
      }
      const on = toggleGroupOnly(g);
      setInfo(on ? "showing " + g.name + " only — " + g.tis.length + " of " + S.song.tracks.length + " tracks; the others are hidden and still play (tap " + g.name + " again for all)" : "all tracks showing");
    });
    longPress(chip, () => openGroupMenu(g.name, chip));
    bar.appendChild(chip);
  }
  if (groups.length) {
    const sep = document.createElement("span");
    sep.className = "grpsep";
    sep.setAttribute("aria-hidden", "true");
    bar.appendChild(sep);
  }
}
// the ☐ chip at the end of the bar: select mode without a long press
export function renderPickChip(bar) {
  const c = document.createElement("div");
  c.className = "chip pickchip" + (S.trackPick ? " selected" : "");
  c.setAttribute("role", "button");
  c.tabIndex = 0;
  c.textContent = "☐";
  c.title = S.trackPick ? "Done selecting" : "Select several tracks (or hold any chip)";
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
  popHead(pop, rename ? "Rename " + rename : "Group " + tis.length + " track" + (tis.length === 1 ? "" : "s") + " as");
  const finish = name => {
    closeGroupPop();
    setTracksGroup(tis, name);
    if (S.trackPick) trackPickEnd();
    setInfo(name ? tis.length + " track" + (tis.length === 1 ? "" : "s") + " in " + name + " — tap its chip to show only them (one ⟲ undoes)" : "taken out of their group");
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
  input.placeholder = rename ? rename : "new group, e.g. Melody";
  input.value = rename || "";
  input.setAttribute("aria-label", "Group name");
  input.autocomplete = "off";
  input.spellcheck = false;
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.textContent = "one word, like a track name";
  const go = () => {
    const name = groupNameClean(input.value);
    if (!name) { hint.textContent = "one word: letters, numbers, - or _ (not \"none\")"; hint.classList.add("bad"); softFocus(input); return; }
    finish(name);
  };
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  row2.append(input, mkBtn("Done", go, "pbtn gold"));
  pop.append(row2, hint);
  showGroupPop(anchor);
  softFocus(input, !!rename);
}
// a held group chip: hide / hear only / rename / ungroup / select these
export function openGroupMenu(name, anchor) {
  const g = groupNamed(name);
  if (!g) return;
  const pop = document.getElementById("grouppop");
  pop.innerHTML = "";
  S.groupPop = {kind: "menu", group: g.name};
  popHead(pop, g.name + " · " + g.tis.length + " tracks" + (g.auto ? " · made for you" : ""));
  const hidden = g.tis.every(ti => !!trackSt(ti).hidden);
  const heard = tracksHeardOnly(g.tis);
  const item = (text, fn) => pop.append(mkBtn(text, () => { closeGroupPop(); fn(); }, "fitem"));
  item(tracksAreOnly(g.tis) ? "Show all tracks" : "Show only " + g.name, () => toggleGroupOnly(g));
  item(hidden ? "Show this group" : "Hide this group", () => setTracksFlag(g.tis, "hidden", !hidden));
  item(heard ? "Hear all tracks" : "Hear only " + g.name, () => hearOnlyTracks(g.tis, !heard));
  item("Rename…", () => openGroupName(g.tis, g.name, anchor));
  item("Ungroup", () => { setTracksGroup(g.tis, null); setInfo(g.name + " ungrouped — its tracks are unchanged"); });
  item("Select these", () => { S.trackPick = g.tis.slice(); S.trackPickLpAt = Date.now(); renderTrackbar(); });
  showGroupPop(anchor);
}

export function initGroups1() {
  document.addEventListener("pointerdown", e => { // tap-away closes the group popover
    const pop = document.getElementById("grouppop");
    if (!pop || !pop.classList.contains("on") || pop.contains(e.target)) return;
    closeGroupPop();
  }, {capture: true});
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if ((document.getElementById("grouppop") || {}).classList?.contains("on")) closeGroupPop();
    else if (S.trackPick) trackPickEnd();
  });
}
