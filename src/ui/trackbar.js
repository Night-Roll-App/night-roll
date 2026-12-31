import { mixerIsOpen, renderMixer } from "./mixer.js";
import { heardEra, trackInEra } from "../model/eras.js";
import { reflectSongURL } from "../session/song.js";
import { S } from "../state.js";
import { renderTrackbar } from "../hooks.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { updateTrackGains } from "../audio/engine.js";
import { clampViewImpl as clampView } from "./chrome.js";
import { drawImpl as draw } from "./chrome.js";
import { pushUndo } from "../model/edits.js";
import { annoSnapshot } from "../model/edits.js";
import { tombstone } from "../model/edits.js";
import { trackDirText } from "../model/rollnotes.js";
import { mixDirText } from "../model/rollnotes.js";
import { mixFromKVs } from "../model/rollnotes.js";
import { trackKVs } from "../model/rollnotes.js";
import { fxApplies } from "../audio/fx.js";
import { editableSong } from "../model/song.js";
import { resolveNote } from "../model/rollnotes.js";
import { finalizeNotesImpl as finalizeNotes } from "../session/song.js";
import { saveLocalNotes } from "../model/edits.js";
import { updateSyncBtnImpl as updateSyncBtn } from "./chrome.js";
import { isComposition } from "../model/provenance.js";
import { isLocalDraft } from "../model/edits.js";
import { audioDirText } from "../model/rollnotes.js";
import { saveDraft } from "../model/versions.js";
import { trackColor } from "../render/roll.js";
import { trackShown } from "../render/roll.js";
import { openVoiceMenu } from "./voice-menu.js";
import { addTrackUndoable } from "../model/edits.js";
import { trackIsDrums } from "../model/grid.js";
import { setInfoImpl as setInfo } from "./chrome.js";
import { prof } from "../state.js";
import { renderGroupFolder, songGroups, followOnlyGroup, renderPickChip, renderPickStrip, tapAndHold, chipArrow, trackPickStart, trackPickToggle, trackPickJustHeld, openChipMenu } from "./groups.js";
import { micRecordTap, micRecLabel, micChipHint } from "../input/mic.js";
// a role=button div answers Return and Space like a button (keyboard: the ＋ chips; UI review #15)
export function chipKeys(el) {
  el.tabIndex = 0;
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); el.click(); } });
}

export function updateTrackMore() {
  const bar = document.getElementById("trackbar");
  const more = document.getElementById("trackmore");
  const slide = document.getElementById("trackslide");
  bar.classList.toggle("collapsed", !S.trackExpand);
  // never measure while the cluster is hidden or mid-slide — a squeezed
  // width wraps every chip and poisons the disclosure state
  if (slide && (slide.classList.contains("off") || slide.clientWidth < 60)) return;
  // reading scrollHeight forces a fresh layout — measure synchronously
  const overflowing = bar.scrollHeight > bar.clientHeight + 2;
  more.style.display = overflowing || S.trackExpand ? "" : "none";
  more.textContent = S.trackExpand ? "less" : "more"; // a word: a ▾ is only ever a menu
}
// chips too wide to sit beside the transport (the AI window docked wide cut
// them to "pu…" — Josh, 2026-10-02) move to their own full-width row. The
// decision reads ONLY the row's width against a threshold that stacking
// cannot change: the transport's buttons (their own widths, summed) plus the
// chips' full text widths (scrollWidth — the same squeezed or not). An
// earlier version also read the ▾ overflow signal, which the stacking itself
// flips; at some widths it toggled every frame and the iPad blinked nonstop
// (0692e13, reverted). Unstacking needs TRACK_ROW_SLACK more room, so a
// width right at the threshold can't flip back and forth either.
export const TRACK_ROW_SLACK = 60;
// under this width the row is "tight" (css/app.css: "+ span" shows its glyph
// only, gaps and LCD cells close up) so the transport and the time controls
// share one line beside a docked panel (Josh #1242). A fixed number, compared
// with the row's width only: a class that changes button widths must never be
// decided from those widths, or it feeds trackRowNeed and blinks like 0692e13.
export const TRACK_ROW_TIGHT = 820;
export function trackRowNeed() {
  const tp = document.getElementById("transport"), bar = document.getElementById("trackbar"), tog = document.getElementById("tracktoggle");
  const kids = el => [...el.children].filter(c => c.offsetParent !== null || c.style.display !== "none");
  const tc = document.getElementById("timectl");
  const tw = kids(tp).reduce((w, c) => w + c.offsetWidth + 8, 0) + (tc ? kids(tc).reduce((w, c) => w + c.offsetWidth + 8, 8) : 0); // the time controls ride the same row
  const cw = kids(bar).reduce((w, c) => w + Math.max(c.scrollWidth, c.offsetWidth) + 8, 0);
  return tw + cw + (tog ? tog.offsetWidth + 16 : 0) + 24;
}
export function fitTrackRow() {
  const row = document.getElementById("trackrow");
  if (!row || !row.clientWidth) return;
  row.classList.toggle("tight", row.clientWidth < TRACK_ROW_TIGHT); // before measuring: the need below is then a function of the width alone
  const stacked = row.classList.contains("stacked"), need = trackRowNeed(), w = row.clientWidth;
  const stack = stacked ? w < need + TRACK_ROW_SLACK : w < need;
  if (stack !== stacked) { row.classList.toggle("stacked", stack); updateTrackMore(); }
}
export function scheduleFitTrackRow() { // a function property, not S: called from observers only
  if (scheduleFitTrackRow.pending) return;
  scheduleFitTrackRow.pending = true;
  requestAnimationFrame(() => { scheduleFitTrackRow.pending = false; fitTrackRow(); });
}

export function trackToggle(ti, what) { // M / S / H from a chip or a lane header: the song remembers it (track: annotation)
  const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false});
  st[what] = !st[what];
  if (S.song && S.song.tracks[ti]) saveTrackDir(ti); // finalizeNotes re-applies it, then renders
  renderTrackbar(); buildScoreModel(); updateTrackGains(); clampView(); draw();
}
// View › Display "Hide drum tracks" (and Ask hide_drum_tracks): a session switch, no annotation, no undo step
export function setHideDrumTracks(on) {
  S.hideDrums = !!on;
  renderTrackbar(); buildScoreModel(); clampView(); draw();
  return S.hideDrums;
}
export function saveVoices() { saveTrackDir(S.voiceMenuTi); }
export function saveTrackDir(ti) { saveTrackDirs([ti]); } // upsert this track's "track:" directive — a normal
// synced annotation (Josh, 2026-08-15): voice & color are song truths; so
// are mute / solo / hide (2026-09-29: DAWs save them with the project)
// Several tracks' directives as ONE undo step (track groups: "only this group"
// rewrites every track's hide at once, and ⟲ must bring them all back together).
export function saveTrackDirs(tis) {
  // one undo step (DAW review, 2026-09-29: a stray fader drag or voice tap
  // couldn't be taken back): the directives as they were, before this change
  pushUndo({kind: "anno", json: annoSnapshot()});
  for (const ti of tis) writeTrackDir(ti);
  finalizeNotes(); // re-applies (or reverts) voice/color/mute/solo/hide/group from the directives
  saveLocalNotes();
  updateSyncBtn();
}
function writeTrackDir(ti) {
  const tr = S.song.tracks[ti];
  const name = tr.name || "tr" + (ti + 1);
  const st = S.trackState[ti] || {};
  // Mixer effects (#62): on a song where effects do not apply (a capture, a starter) tr.rev/tr.eq are never set, so
  // the keys come through from the directive being replaced — a fader move there drops nothing
  const fx = fxApplies(), was = fx ? null : S.rollnotes.filter(n => n.trackdir && n.trackdir.name.toLowerCase() === name.toLowerCase()).pop();
  const d = {name, voice: tr.voice, color: tr.color, vol: tr.vol !== 1 ? tr.vol : undefined, pan: tr.pan,
             rev: fx ? tr.rev : was && was.trackdir.rev, eq: fx ? tr.eq : was && was.trackdir.eq,
             mute: !!st.muted, solo: !!st.solo, hide: !!st.hidden, drums: tr.drumsMark, group: tr.group, era: tr.era, first: tr.eraFirst};
  S.rollnotes.forEach(n => { if (n.trackdir && n.trackdir.name.toLowerCase() === name.toLowerCase()) tombstone(n); });
  S.rollnotes = S.rollnotes.filter(n => !(n.trackdir && n.trackdir.name.toLowerCase() === name.toLowerCase()));
  const text = trackDirText(d); // 0 pan is written too: it overrides a .mid's own pan
  if (text !== "track: " + name) S.rollnotes.push(resolveNote({b1: 1, q1: 1, b2: null, q2: null, text, trackdir: d, added: true}));
}
// Mixer effects (#62): the write doors. Tracks' rev/eq (already on S.song.tracks) and/or the master's S.song.mix go
// to their directives as ONE undo step. Refused (false, no undo entry) where effects cannot be changed: a published
// song with no local copy, a capture, a starter, link mode, Compare's repo side — disabled controls are not the guard.
export function saveFxDirs(tis, mix, what) { // what: the change in words, for undo/redo's line ("Limiter on")
  if (!S.song || !editableSong() || !fxApplies()) return false;
  pushUndo(what ? {kind: "anno", json: annoSnapshot(), what} : {kind: "anno", json: annoSnapshot()});
  for (const ti of tis) writeTrackDir(ti);
  if (mix) writeMixDir();
  finalizeNotes();
  saveLocalNotes();
  updateSyncBtn();
  return true;
}
export function saveTrackFx(ti, what) { return saveFxDirs([ti], false, what); }
export function saveMixDir(what) { return saveFxDirs([], true, what); }
// one mix: entry per song; the one it replaces is tombstoned (a published entry would otherwise come back on reload,
// and "both default = no entry" could never switch a published limiter off — #62 review R4)
function writeMixDir() {
  const m = S.song.mix || {};
  S.rollnotes.forEach(n => { if (n.mixdir) tombstone(n); });
  S.rollnotes = S.rollnotes.filter(n => !n.mixdir);
  const text = mixDirText({revsize: m.revsize, limiter: !!m.limiter});
  if (text !== "mix:") S.rollnotes.push(resolveNote({b1: 1, q1: 1, b2: null, q2: null, text, mixdir: mixFromKVs(trackKVs(text.slice(4))), added: true}));
}
// ti, or null = the whole selection
export function renameTrack(ti, newName) { // compositions/local drafts only — analysis songs regenerate from NSF
  newName = (newName || "").trim();
  if (!newName) return "name is empty";
  if (!isComposition() && !isLocalDraft()) return "captures are locked — track names come from the pipeline";
  if (S.song.tracks.some((t, i) => i !== ti && (t.name || "") .toLowerCase() === newName.toLowerCase()))
    return "another track is already called that";
  const oldName = S.song.tracks[ti].name || "tr" + (ti + 1);
  S.song.tracks[ti].name = newName;
  delete S.song.tracks[ti].drums; // drum-ness derives from the name; re-derive
  for (const n of S.rollnotes) { // migrate EVERY matching directive, stale dupes included
    if (n.audiodir && n.audiodir.track.toLowerCase() === oldName.toLowerCase()) { // the clip follows the name
      tombstone(n); // its identity changes with the text
      n.audiodir.track = newName;
      n.text = audioDirText(n.audiodir);
      n.added = true;
      continue;
    }
    if (!n.trackdir || n.trackdir.name.toLowerCase() !== oldName.toLowerCase()) continue;
    n.trackdir.name = newName;
    n.text = trackDirText(n.trackdir);
    n.added = true; // the migrated directive must persist and sync
  }
  finalizeNotes();
  saveLocalNotes();
  saveDraft(); // the .mid bakes the name on the next Save & Commit
  renderTrackbar();
  if (S.viewMode === "score") buildScoreModel();
  draw();
  return null;
}

// chord band armed for a challenge (tap on the ruler)
// ---------------------------------------------------------------- track chips
export function renderTrackbarImpl() {
  const bar = document.getElementById("trackbar");
  bar.innerHTML = "";
  micRecLabel(); // ● names what it records: the microphone when an audio track is selected
  if (S.trackPick) S.trackPick = S.trackPick.filter(ti => ti < S.song.tracks.length);
  const chipFor = (tr, ti) => {
    const chip = document.createElement("div");
    const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false});
    const picked = !!S.trackPick && S.trackPick.includes(ti);
    chip.className = "chip" + (st.muted || st.hidden || !trackShown(ti) ? " muted" : "") + (S.trackPick ? (picked ? " picked" : "") : ti === S.selTrack ? " selected" : "");
    chip.dataset.ti = String(ti); // which track this chip belongs to — the tap-away closer (below) needs it to tell "the menu's own chip" from "a different track"
    chip.setAttribute("role", "button");
    chip.tabIndex = 0;
    const trName = (tr.name || "track " + (ti + 1));
    chip.setAttribute("aria-label", trName + (ti === S.selTrack ? " — selected, activate again for voice & color" : " — select"));
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = trackColor(ti);
    const label = document.createElement("span");
    label.textContent = (tr.name || "tr" + (ti+1)).slice(0, 18) + (tr.kind === "audio" ? " ∿" : "");
    // M silences, S solos, H hides — three separate things, as in a DAW
    // (2026-09-29: M used to hide AND silence; muting the bass lost sight of it)
    // Each is a real toggle for VoiceOver: role=button (a <span> gets no
    // built-in keyboard activation — the delegated Enter/Space listener
    // above handles that), tabindex so Tab reaches it independently of the
    // chip, and aria-pressed kept in step with the .on class that already
    // drives the look.
    const mkToggle = (glyph, on, label2, key) => {
      const s = document.createElement("span");
      s.className = "solo" + (on ? " on" : "");
      s.textContent = glyph;
      s.setAttribute("role", "button");
      s.tabIndex = 0;
      s.setAttribute("aria-label", label2 + " " + trName);
      s.setAttribute("aria-pressed", String(on));
      s.addEventListener("click", e => {
        e.stopPropagation();
        trackToggle(ti, key);
      });
      return s;
    };
    if (S.trackPick) { // select mode: a tick box instead of M / S / H; a tap ticks, S.selTrack stays put
      const tick = document.createElement("span");
      tick.className = "tick" + (picked ? " on" : "");
      tick.textContent = picked ? "✓" : "";
      chip.setAttribute("aria-pressed", String(picked));
      chip.setAttribute("aria-label", trName + (picked ? " — ticked" : " — tap to tick"));
      chip.append(tick, dot, label);
      chip.addEventListener("click", () => { if (!trackPickJustHeld()) trackPickToggle(ti); });
      return chip;
    }
    const mute = mkToggle("M", S.trackState[ti].muted, "Mute", "muted");
    const solo = mkToggle("S", S.trackState[ti].solo, "Solo", "solo");
    chip.append(dot, label, mute, solo);
    // H off the chip (Chrome density pass, 2026-10-01: ~24px narrower per
    // chip) — hiding now starts from the voice menu's #vmhide (buildVoiceMenu)
    // or the Mixer's own H; the chip only shows a toggle once a track IS
    // hidden, lit gold, so one tap there still brings it straight back.
    if (S.trackState[ti].hidden) {
      const hide = mkToggle("H", true, "Hide", "hidden");
      hide.title = "Unhide this track's notes";
      chip.append(hide);
    }
    // ▾, a hold or a right-click: this track's menu. Only the selected chip shows its ▾ (chips are small); a hold works on
    // any chip and leaves the selection where it is (nr style guide "Tap, hold and ▾", to-do #2639)
    const openMenu = () => openVoiceMenu(ti, chip), vmenu = document.getElementById("voicemenu");
    if (ti === S.selTrack) {
      const arrow = chipArrow("track:" + ti, "Track menu, " + trName, openMenu, () => S.voiceMenuTi === ti && vmenu.classList.contains("on"), () => vmenu.classList.remove("on"));
      arrow.id = "trackarrow"; // one at a time: only the selected chip has it
      chip.append(arrow);
    }
    tapAndHold(chip, e => {
      if (trackPickJustHeld()) return;
      if (e.shiftKey) { trackPickStart(ti); return; } // Shift-click: select several, this one ticked
      if (ti === S.selTrack) { openVoiceMenu(ti, chip); return; } // second tap: voice & color
      // a first tap on a DIFFERENT track must not leave the old track's voice
      // menu open behind it (Josh, traced 2026-09-29) — the tap-away closer
      // below exempts only the MENU'S OWN chip, so this one still needs to
      // close it itself when the menu belongs to some other (now deselected) track
      const menu = document.getElementById("voicemenu");
      if (menu.classList.contains("on")) { menu.classList.remove("on"); S.voiceMenuTi = -1; }
      S.selTrack = ti;
      renderTrackbar(); buildScoreModel(); updateTrackGains(); clampView(); draw();
      const hint = micChipHint(ti); // an audio track: ● now records the microphone onto it (UI review #8)
      if (hint) setInfo(hint);
    }, openMenu);
    return chip;
  };
  // groups are folders: a group's chip stands where its first member was, its members appear only while it is open
  renderEraSwitch();
  const groups = songGroups(), placed = new Set();
  if (followOnlyGroup(groups)) return; // its group went (undo, a Drums tick, a sync) or changed: that redraw is the bar
  S.song.tracks.forEach((tr, ti) => {
    if (!trackInEra(ti)) return;
    const g = groups.find(x => x.tis.includes(ti));
    if (!g) { bar.appendChild(chipFor(tr, ti)); return; }
    if (placed.has(g.name)) return;
    placed.add(g.name);
    renderGroupFolder(bar, g, chipFor);
  });
  if (isComposition() || isLocalDraft()) { // own songs grow (an Untitled song too: UI review #1): + track appends an empty NES voice
    const add = document.createElement("div");
    add.className = "chip";
    add.setAttribute("role", "button");
    add.textContent = "＋";
    add.setAttribute("aria-label", "Add track");
    add.title = "Add track";
    chipKeys(add);
    add.addEventListener("click", () => {
      S.selTrack = addTrackUndoable({name: "voice" + (S.song.tracks.length + 1), notes: []});
      pushUndo({kind: "trackRemove", ti: S.selTrack});
      S.trackExpand = true; // the new chip may land in the overflow rows — show it (Josh's iPad)
      saveDraft();
      renderTrackbar(); buildScoreModel(); updateTrackGains(); draw();
    });
    bar.appendChild(add);
    { // ＋∿: a recording as a track — a file (Josh's son's door) or the microphone (mic record, story #61)
      const au = document.createElement("div");
      au.className = "chip";
      au.setAttribute("role", "button");
      au.textContent = "＋∿";
      au.setAttribute("aria-label", "Add audio track");
      au.title = "Add audio track: a recording file, or record the microphone";
      chipKeys(au);
      au.addEventListener("click", () => openChipMenu("Add an audio track", [
        {text: "Choose a file…", hint: "wav, mp3, m4a, flac", id: "auaddfile", fn: () => { S.audioReplaceTi = null; document.getElementById("audioinput").click(); }},
        {text: "Record with the microphone", hint: "a new track, from the cursor", id: "auaddmic", fn: () => micRecordTap(null)},
      ], au, "Add audio track"));
      bar.appendChild(au);
    }
    if (!S.song.tracks.some((_, ti) => trackIsDrums(ti) && trackInEra(ti))) { // one kit per song (per version of it)
      const drums = document.createElement("div");
      drums.className = "chip";
      drums.setAttribute("role", "button");
      drums.textContent = "＋🥁";
      drums.setAttribute("aria-label", "Add drum track");
      drums.title = "Add drum track";
      chipKeys(drums);
      drums.addEventListener("click", () => {
        S.selTrack = addTrackUndoable({name: "drums", notes: []});
        pushUndo({kind: "trackRemove", ti: S.selTrack});
        S.trackExpand = true; // ditto: never hide the track just added
        saveDraft();
        renderTrackbar(); buildScoreModel(); updateTrackGains(); draw();
        setInfo("drums: rows are GM kit pieces — kick C2, snare D2, hats F♯/A♯2, crash C♯3, toms around G2 (labels in the left gutter)");
      });
      bar.appendChild(drums);
    }
  }
  renderPickChip(bar);
  renderPickStrip();
  updateTrackMore();
  fitTrackRow(); // settle stacking in THIS frame: a frame later the roll shifted under whatever was just measured (a tap, an e2e drag)
}
renderTrackbarImpl = prof("renderTrackbar", renderTrackbarImpl); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

// ---- a song in two versions (model/eras.js): the switch beside Play. Not saved, not an undo step; the address follows it, so the bar's link opens what is on
function renderEraSwitch() {
  const el = document.getElementById("eraswitch"), on = heardEra();
  el.style.display = on ? "" : "none";
  document.getElementById("transport").classList.toggle("versions", !!on);
  for (const [id, e] of [["era8", "8-bit"], ["era16", "16-bit"]]) {
    const b = document.getElementById(id);
    b.classList.toggle("active", on === e); b.setAttribute("aria-pressed", String(on === e));
  }
  if (on && S.song.tracks[S.selTrack] && !trackInEra(S.selTrack)) S.selTrack = Math.max(0, S.song.tracks.findIndex((_, ti) => trackInEra(ti))); // the selected track is one you see and hear
}
export function setSongEra(e) {
  if (!heardEra() || heardEra() === e) return;
  if (S.recording) { setInfo("Stop recording first."); return; }
  S.era = e; S.linkEra = null;
  S.viewOnly = null; S.viewOnlyPrev = null; S.viewOnlyGroup = null; S.trackPick = null; // both name tracks of the other version
  S.multiSel = []; S.multiSelKey = new Set(); S.selNote = null; S.selClip = null;
  renderTrackbar(); buildScoreModel(); updateTrackGains(); clampView(); draw();
  if (mixerIsOpen()) renderMixer();
  reflectSongURL(S.currentPath || S.songKey);
}

export function initTrackbar1() {
  document.getElementById("era8").addEventListener("click", () => setSongEra("8-bit"));
  document.getElementById("era16").addEventListener("click", () => setSongEra("16-bit"));
  document.getElementById("trackmore").addEventListener("click", () => {
    S.trackExpand = !S.trackExpand;
    updateTrackMore();
  });
  if (typeof document !== "undefined" && document.body && typeof ResizeObserver === "function") {
    const tr = document.getElementById("trackrow");
    if (tr) new ResizeObserver(scheduleFitTrackRow).observe(tr); // the row's WIDTH changes with the window/dock; stacking only changes its height
    const tb = document.getElementById("trackbar");
    if (tb && typeof MutationObserver === "function") new MutationObserver(scheduleFitTrackRow).observe(tb, {childList: true}); // tracks added/removed change the need
  }
  // slide the whole chip cluster away when the row feels noisy (Josh, 2026-08-15)
  {
    const slide = document.getElementById("trackslide");
    const tog = document.getElementById("tracktoggle");
    const apply = hidden => {
      slide.classList.toggle("off", hidden);
      tog.textContent = hidden ? "▸" : "◂";
      tog.setAttribute("aria-label", hidden ? "Show tracks" : "Hide tracks");
      if (!hidden) updateTrackMore();
    };
    tog.addEventListener("click", () => {
      const hidden = !slide.classList.contains("off");
      localStorage.setItem("ff1roll-tracks-hidden", hidden ? "1" : "0");
      apply(hidden);
    });
    // re-measure once the slide animation actually finishes — measuring at a
    // transitional width wrapped chips onto phantom rows (Josh's toggle bug)
    slide.addEventListener("transitionend", () => {
      if (!slide.classList.contains("off")) updateTrackMore();
    });
    apply(localStorage.getItem("ff1roll-tracks-hidden") === "1");
  }
}
