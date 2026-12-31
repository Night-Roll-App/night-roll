import { chipActive } from "../audio/chip.js";
import { S } from "../state.js";
import { chipHas } from "../audio/chip.js";
import { voiceType } from "../audio/voices.js";
import { VOICES } from "../audio/voices.js";
import { parseGameVoice } from "../audio/voices.js";
import { resolveGameVault } from "../audio/voices.js";
import { instAlbums } from "../audio/voices.js";
import { instLibrary } from "../audio/voices.js";
import { gameVoiceVault } from "../audio/voices.js";
import { parseSf2Voice } from "../audio/voices.js";
import { sf2Font } from "../audio/voices.js";
import { VOICE_GROUPS } from "../audio/voices.js";
import { songRegionRight } from "./chrome.js";
import { trackToggle } from "./trackbar.js";
import { trackPickStart } from "./groups.js";
import { saveVoices } from "./trackbar.js";
import { saveTrackDir } from "./trackbar.js";
import { sfFileFor } from "../audio/voices.js";
import { ensureAudio } from "../audio/engine.js";
import { sfDecode } from "../audio/voices.js";
import { previewNote } from "../audio/voices.js";
import { isComposition } from "../model/provenance.js";
import { isLocalDraft } from "../model/edits.js";
import { renameTrack } from "./trackbar.js";
import { setInfoImpl as setInfo } from "./chrome.js";
import { updateTrackGains } from "../audio/engine.js";
import { trackPan } from "../audio/engine.js";
import { editableSong } from "../model/song.js";
import { openWritePart } from "./part-takes.js";
import { trackIsDrums } from "../model/grid.js";
import { trackFileDrums } from "../model/grid.js";
import { DRUM_NAME_RE } from "../model/grid.js";
import { selectTrackNotes } from "./note-editor.js";
import { tickToSec } from "../midi/parse.js";
import { DRUM_LABELS } from "../render/roll.js";
import { transposeTrack } from "../model/selection.js";
import { trackColor } from "../render/roll.js";
import { renderTrackbarImpl as renderTrackbar } from "./trackbar.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { drawImpl as draw } from "./chrome.js";
import { pushUndo } from "../model/edits.js";
import { saveDraft } from "../model/versions.js";
import { computeSongEnd } from "../model/song.js";
import { renderGameInstNav } from "./sheets.js";
import { gameVoiceId } from "../audio/voices.js";
import { instAudition } from "./sheets.js";
import { gameInstUsedBySong } from "./sheets.js";
import { SITE_NSF_REPO } from "../edition.js";
import { cfg } from "../platform/storage.js";
import { folderActive } from "../platform/folder.js";
import { writeToken } from "../sync/publish.js";
import { appConfirmImpl as appConfirm } from "./chrome.js";
import { sf2Registry, openSettingsSheet, cfgShowPane } from "./sheets.js";
import { ownFontAt, ownFontPut, ownFontSize, ownFontGoing, ownFontSaid, SF2_SIZE_WARN, SF2_SIZE_REFUSE } from "../import/capture.js";
import { resumeAudio } from "../audio/engine.js";
import { openMaster } from "../audio/engine.js";
import { previewOut } from "../audio/engine.js";
import { instPlayer } from "../audio/voices.js";
import { instKeys } from "./sheets.js";
import { sf2VoiceId } from "../audio/voices.js";
import { fmtSec } from "../render/tracks.js";
import { clipLen } from "../model/song.js";
import { clipStatusText } from "../render/tracks.js";
import { barTicks } from "../model/rollnotes.js";
import { beatTicks } from "../model/grid.js";
import { setClipDir } from "../audio/clips.js";
import { fmtBarBeat } from "../gen/drummer.js";
import { clipOnsetSec } from "../audio/clips.js";
import { clipTempo } from "../audio/clips.js";
import { setSongTempo } from "../audio/clips.js";
import { clipBeatMap } from "../audio/clips.js";
import { applyBeatMap } from "../audio/clips.js";
import { splitSelectedClipAtCursor } from "../audio/clips.js";
import { deleteClip } from "../audio/clips.js";
import { writeClips } from "../audio/clips.js";
import { keepPitch } from "../audio/clips.js";
import { setKeepPitch } from "../audio/chip-pitch.js";
import { stretchCache } from "../audio/clips.js";
import { playSec } from "../audio/transport.js";
import { stop } from "../audio/transport.js";
import { play } from "../audio/transport.js";
import { stretchEnsureAll } from "../audio/clips.js";
import { PATCH_PRESETS } from "../model/patch.js";
import { hearTrackSound } from "../audio/voices.js";
import { PATCH_WAVES } from "../model/patch.js";
import { PATCH_PARAMS } from "../model/patch.js";
import { isPatchVoice } from "../model/patch.js";
import { parsePatchVoice } from "../model/patch.js";
import { patchVoiceId } from "../model/patch.js";
import { patchLabel } from "../model/patch.js";
import { patchNum } from "../model/patch.js";
import { fileKey } from "../midi/parse.js";

export function autoVoiceLabel(ti) { // what "auto" actually resolves to for THIS track
  if (chipActive() && S.song.tracks[ti] && chipHas(S.song.tracks[ti].name))
    return "chip — the game's own sound";
  const v = voiceType(ti);
  return (VOICES.find(([id]) => id === v) || [, v])[1];
}
// null = family list; a title = that family's instruments
export const GAME_FAMILY = "Game instruments";
export const SF2_FAMILY = "Soundfonts";
export const PATCH_FAMILY = "Patches";
// which game song a game voice was picked from, per device (a UI memory, not
// song state — the voice id itself stays "game:<vault>:<id>")
export function gameVoiceFromAll() { try { return JSON.parse(localStorage.getItem("ff1roll-gamevoicefrom") || "{}"); } catch (e) { return {}; } }
export function gameVoiceFrom(voiceId) { const m = gameVoiceFromAll()[voiceId]; return m && m.path ? m : null; }
export function gameVoiceFromSet(voiceId, sub) {
  const all = gameVoiceFromAll();
  if (sub && sub.path) all[voiceId] = {title: sub.title, path: sub.path}; else delete all[voiceId];
  try { localStorage.setItem("ff1roll-gamevoicefrom", JSON.stringify(all)); } catch (e) { /* private mode */ }
}

// inside a chosen game: null = its menu (all instruments + songs); "all" = the A–Z leaf list; {title, path} = one song's leaf list
export const gameVoiceLabels = new Map();
// "game:…" voice id -> "<Game title> · <nameGuess>", filled as known
export function gameVoiceLabel(v) { // sync read for menu rows; fills in async and refreshes the open menu once known — "fall back to the id" (spec) until then
  if (gameVoiceLabels.has(v)) return gameVoiceLabels.get(v);
  const info = parseGameVoice(v);
  if (!info) return v;
  gameVoiceLabels.set(v, info.instId);
  (async () => {
    const realVault = await resolveGameVault(info.vault); // an old, pre-reorg vault resolves to its album's current one
    const games = await instAlbums();
    const g = games.find(x => x.vault.replace(/\/$/, "") === realVault);
    const lib = await instLibrary(gameVoiceVault(realVault));
    const inst = lib.instruments.find(i => i.id === info.instId);
    gameVoiceLabels.set(v, (g ? g.title : info.vault) + " · " + (inst ? (inst.nameGuess || inst.id) : info.instId));
    if (S.voiceMenuTi >= 0 && document.getElementById("voicemenu").classList.contains("on")) buildVoiceMenu(S.voiceMenuTi);
  })().catch(() => {}); // network hiccup: stays on the id fallback
  return gameVoiceLabels.get(v);
}
// inside SF2_FAMILY: null = pick a font; a slug = that font's presets
export const sf2VoiceLabels = new Map();
// "sf2:…" voice id -> "<font name> · <preset name>", filled as known
export function sf2VoiceLabel(v) { // same "fall back to the id, fill in async" contract as gameVoiceLabel
  if (sf2VoiceLabels.has(v)) return sf2VoiceLabels.get(v);
  const info = parseSf2Voice(v);
  if (!info) return v;
  sf2VoiceLabels.set(v, info.slug + " " + info.bank + ":" + info.program);
  (async () => {
    const font = await sf2Font(info.slug);
    const preset = font.presets.find(p => p.bank === info.bank && p.program === info.program);
    sf2VoiceLabels.set(v, (font.name || info.slug) + " · " + (preset ? preset.name : info.bank + ":" + info.program));
    if (S.voiceMenuTi >= 0 && document.getElementById("voicemenu").classList.contains("on")) buildVoiceMenu(S.voiceMenuTi);
  })().catch(() => {});
  return sf2VoiceLabels.get(v);
}
export function openVoiceMenu(ti, anchor) { // position ONCE from the chip, then show
  const menu = document.getElementById("voicemenu");
  S.voiceMenuTi = ti;
  // open straight into the family holding the track's current voice
  const cur = S.song.tracks[ti].voice || "auto";
  const home = VOICE_GROUPS.find(([, vs]) => vs.some(([id]) => id === cur));
  S.voiceMenuGroup = home ? home[0] : cur.startsWith("game:") ? GAME_FAMILY : cur.startsWith("sf2:") ? SF2_FAMILY : isPatchVoice(cur) ? PATCH_FAMILY : null;
  S.voiceMenuPatchEdit = false;
  S.voiceMenuGameVault = null; S.voiceMenuGameSub = null; S.voiceMenuGameSys = null; // the games picker always opens at the systems list, not drilled into one — UNLESS the current voice is a game voice, which drills straight back to it (below)
  S.voiceMenuSf2Slug = null; // same: the soundfonts picker always opens at the fonts list
  buildVoiceMenu(ti);
  if (S.voiceMenuGroup === GAME_FAMILY && cur.startsWith("game:")) openGameVoiceMenuTo(ti, cur); // Josh, 2026-09-29: reopening a track's voice menu should drill straight back to the instrument he picked, not the systems list
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(r.left, songRegionRight() - 240)) + "px";
  menu.style.top = (r.bottom + 6) + "px";
  menu.classList.add("on");
}
// Why the capture called a track a kit, as facts only (the capture's own test:
// one-shot, no clear pitch, few distinct keys, short). Derived from the track
// as loaded - nothing is stored. Names a drum sound, never a key or a chord.
export function kitFactsText(tr) {
  if (!tr || !tr.kit || !tr.kitFrom) return null;
  const ns = tr.notes.filter(n => !n.gone);
  if (!ns.length) return null;
  const len = ns.map(n => (tickToSec(S.song, n.t + n.d) - tickToSec(S.song, n.t)) * S.playRate).sort((a, b) => a - b);
  const counts = new Map();
  for (const n of ns) { const k = fileKey(tr, n); counts.set(k, (counts.get(k) || 0) + 1); }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const keys = Object.keys(tr.kitFrom).length;
  return "Marked a kit by the capture: " + (DRUM_LABELS[top] || "drum") + (counts.size > 1 ? " mostly" : "") + " — " + ns.length + " hits, median "
    + Math.round(len[Math.floor(len.length / 2)] * 1000) + " ms, " + keys + " key" + (keys === 1 ? "" : "s") + " in the game, no clear pitch";
}
// The Drums checkbox (#1140): flips the track's EFFECTIVE state. The mark is
// written only when it differs from what the file says on its own; a mark that
// would just repeat the file is cleared instead (back to auto), so the old
// three states — drums / not drums / what the file says — survive one control.
// One undo step (saveTrackDir); the .mid is never touched. Returns the mark.
export function toggleTrackDrums(ti) {
  const tr = S.song.tracks[ti];
  const next = !trackIsDrums(ti);
  tr.drumsMark = next === trackFileDrums(tr) ? undefined : next;
  saveTrackDir(ti);
  buildScoreModel(); updateTrackGains(); draw();
  return tr.drumsMark;
}
// Where the checkbox's state comes from, as facts: the song's mark (and what
// the file says under it), or the file's own reason.
export function drumsSourceText(tr) {
  if (tr.drumsMark !== undefined) return "the song's mark · the file says " + (trackFileDrums(tr) ? "drums" : "not drums");
  if (tr.kit) return "the file's kit";
  if (tr.notes.some(n => n.ch === 9)) return "channel 10";
  if (DRUM_NAME_RE.test(tr.name)) return "the name";
  return "what the file says";
}
export function buildVoiceMenu(ti) { // content only — picks refresh in place; every
  // pick rebuilds the chip bar (finalizeNotes → renderTrackbar), so the
  // anchor chip is detached by then and repositioning from it jumped the
  // menu to the corner (Josh's iPad report 2026-08-15)
  const menu = document.getElementById("voicemenu");
  menu.innerHTML = "";
  const renderToken = ++S.voiceMenuRenderToken; // invalidates every OTHER in-flight async render on this menu — see its own declaration
  const tr = S.song.tracks[ti];
  const name = tr.name || "track " + (ti + 1);
  // #1140 ("a little reorganization"): a title bar (name, ✕), then ONE row of the
  // track's actions — ▶ Hear sound · Select all notes · Hide notes — then the
  // Drums checkbox with the capture's kit facts under it, then voice & colour as
  // before. Hide notes (Chrome density pass, 2026-10-01) stays off the chip itself;
  // the Mixer keeps its separate H.
  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:center;gap:6px;padding:2px 4px 2px 10px";
  const hlbl = document.createElement("span");
  hlbl.style.cssText = "font-family:var(--mono);font-size:0.6875rem;color:var(--dim);flex:1";
  hlbl.textContent = name + (tr.kind === "audio" ? " — audio track" : " — voice & color");
  const close = document.createElement("button");
  close.style.cssText = "min-height:32px;padding:2px 10px;flex:none";
  close.textContent = "✕";
  close.setAttribute("aria-label", "Close voice menu");
  close.addEventListener("click", () => menu.classList.remove("on"));
  head.append(hlbl, close);
  menu.appendChild(head);
  const pick = document.createElement("button"); // first in the menu (to-do #2639): what holding a chip used to do
  pick.id = "vmpick";
  pick.className = "fitem";
  pick.textContent = "Select several tracks…";
  pick.addEventListener("click", () => { menu.classList.remove("on"); S.voiceMenuTi = -1; trackPickStart(ti); S.trackPickLpAt = 0; });
  menu.appendChild(pick);
  const acts = document.createElement("div");
  acts.id = "vmacts";
  acts.style.cssText = "display:flex;gap:6px;padding:2px 10px";
  const st = S.trackState[ti] || (S.trackState[ti] = {muted: false, solo: false});
  // ▶ Hear sound: ONE note of this track in the game's own voice (voices.js hearTrackSound) —
  // how you tell what a part is when the notes alone don't say (a drum hit at a pitch)
  const vmhear = document.createElement("button");
  vmhear.id = "vmhear";
  vmhear.style.cssText = "min-height:32px;padding:2px 6px;flex:1;white-space:nowrap";
  vmhear.textContent = "▶ Hear sound";
  vmhear.setAttribute("aria-label", "Hear sound — " + name);
  vmhear.title = "Play one note of this track in the game's own voice";
  vmhear.addEventListener("click", () => { hearTrackSound(ti); });
  // Select all notes (#1140): the track's every note as a lasso selection — the
  // readout names the pitches and the track (note-editor.js selectTrackNotes);
  // the menu closes so the selection is in view
  const vmsel = document.createElement("button");
  vmsel.id = "vmselect";
  vmsel.style.cssText = "min-height:32px;padding:2px 6px;flex:1;white-space:nowrap";
  vmsel.textContent = "Select all notes";
  vmsel.setAttribute("aria-label", "Select all notes — " + name);
  vmsel.title = "Select every note of this track, as a lasso would (the readout lists the pitches)";
  vmsel.addEventListener("click", () => { const k = selectTrackNotes(ti); menu.classList.remove("on"); if (!k) setInfo("no notes on " + name); });
  const vmhide = document.createElement("button");
  vmhide.id = "vmhide";
  vmhide.style.cssText = "min-height:32px;padding:2px 6px;flex:1;white-space:nowrap";
  vmhide.classList.toggle("active", !!st.hidden);
  vmhide.textContent = "Hide notes";
  vmhide.setAttribute("aria-pressed", String(!!st.hidden));
  vmhide.setAttribute("aria-label", "Hide notes — " + name);
  vmhide.title = "Hide this track's notes (still plays unless muted)";
  vmhide.addEventListener("click", () => { trackToggle(ti, "hidden"); buildVoiceMenu(ti); });
  acts.append(...(tr.kind === "audio" ? [] : [vmhear, vmsel]), vmhide);
  menu.appendChild(acts);
  if (tr.kind !== "audio") { // the song's own say on whether this track is a kit: ONE checkbox, Drums (#1140), showing the track's effective state
    const drow = document.createElement("div");
    drow.id = "vmdrums";
    drow.style.cssText = "display:flex;align-items:center;gap:8px;padding:2px 10px";
    const eff = trackIsDrums(ti);
    const db = document.createElement("button");
    db.id = "vmdrumsbox";
    db.style.cssText = "min-height:32px;padding:2px 10px;flex:none";
    db.classList.toggle("active", eff);
    db.textContent = (eff ? "☑" : "☐") + " Drums";
    db.setAttribute("role", "checkbox");
    db.setAttribute("aria-checked", String(eff));
    db.setAttribute("aria-label", "Drums — " + name);
    db.title = eff ? "Tap to say this track is not drums" : "Tap to say this track is drums";
    db.addEventListener("click", () => { toggleTrackDrums(ti); buildVoiceMenu(ti); });
    const src = document.createElement("span");
    src.id = "vmdrumssrc";
    src.style.cssText = "font-family:var(--mono);font-size:0.625rem;color:var(--dim);flex:1";
    src.textContent = drumsSourceText(tr);
    drow.append(db, src);
    menu.appendChild(drow);
    const why = kitFactsText(tr);
    if (why) {
      const wr = document.createElement("div");
      wr.id = "vmkitwhy";
      wr.style.cssText = "padding:0 10px 2px;font-family:var(--mono);font-size:0.625rem;color:var(--dim)";
      wr.textContent = why;
      menu.appendChild(wr);
    }
    if (!eff && editableSong()) { // Write part (#1805): takes of this track's part from a writer on the Mac
      const wp = document.createElement("button");
      wp.id = "vmwritepart";
      wp.style.cssText = "min-height:32px;padding:2px 10px;margin:2px 10px;display:block;width:calc(100% - 20px);text-align:left";
      wp.textContent = "✎ Write part…";
      wp.setAttribute("aria-label", "Write part — " + name);
      wp.title = "Takes of this part from the note model on the Mac, Claude, or both";
      wp.addEventListener("click", () => { menu.classList.remove("on"); openWritePart(ti); });
      menu.appendChild(wp);
    }
  }
  const cur = tr.voice || "auto";
  const curLabel = cur === "auto" ? "auto: " + autoVoiceLabel(ti)
    : cur.startsWith("game:") ? gameVoiceLabel(cur)
    : cur.startsWith("sf2:") ? sf2VoiceLabel(cur)
    : isPatchVoice(cur) ? patchLabel(cur)
    : (VOICES.find(([id]) => id === cur) || [, cur])[1];
  if (tr.kind === "audio" && tr.clips.length) buildClipControls(ti, menu, tr); // a clip has no instrument: placement instead
  else if (S.voiceMenuGroup === null) { // level 1: the instrument families
    for (const [title, vs] of VOICE_GROUPS) {
      const b = document.createElement("button");
      b.className = "fitem";
      const holds = vs.some(([id]) => id === cur);
      b.textContent = title + "  ›" + (holds ? "   (" + curLabel + ")" : "");
      b.addEventListener("click", () => { S.voiceMenuGroup = title; buildVoiceMenu(ti); });
      menu.appendChild(b);
      if (title === VOICE_GROUPS[0][0]) { // patches sit beside the waves they are built from
        const pb = document.createElement("button");
        pb.className = "fitem";
        pb.textContent = PATCH_FAMILY + "  ›" + (isPatchVoice(cur) ? "   (" + curLabel + ")" : "");
        pb.addEventListener("click", () => { S.voiceMenuGroup = PATCH_FAMILY; S.voiceMenuPatchEdit = false; buildVoiceMenu(ti); });
        menu.appendChild(pb);
      }
    }
    const gb = document.createElement("button");
    gb.className = "fitem";
    const gholds = cur.startsWith("game:");
    gb.textContent = GAME_FAMILY + "  ›" + (gholds ? "   (" + curLabel + ")" : "");
    gb.addEventListener("click", () => { S.voiceMenuGroup = GAME_FAMILY; S.voiceMenuGameVault = null; S.voiceMenuGameSub = null; S.voiceMenuGameSys = null; buildVoiceMenu(ti); });
    menu.appendChild(gb);
    const sb = document.createElement("button");
    sb.className = "fitem"; sb.id = "vmsoundfonts";
    const sholds = cur.startsWith("sf2:");
    sb.textContent = SF2_FAMILY + "  ›" + (sholds ? "   (" + curLabel + ")" : "");
    sb.addEventListener("click", () => { S.voiceMenuGroup = SF2_FAMILY; S.voiceMenuSf2Slug = null; buildVoiceMenu(ti); });
    menu.appendChild(sb);
  } else if (S.voiceMenuGroup === GAME_FAMILY) { // level 2: a game, then that game's used instruments
    buildGameVoicePicker(ti, menu, tr, cur, renderToken);
  } else if (S.voiceMenuGroup === SF2_FAMILY) { // level 2: a loaded soundfont, then its presets
    buildSf2VoicePicker(ti, menu, tr, cur);
  } else if (S.voiceMenuGroup === PATCH_FAMILY) { // level 2: the presets; Edit patch… swaps in the sliders
    if (S.voiceMenuPatchEdit && isPatchVoice(cur)) buildPatchEditor(ti, menu, tr);
    else buildPatchPicker(ti, menu, tr, cur);
  } else { // level 2: one family's instruments
    const back = document.createElement("button");
    back.className = "fitem";
    back.style.color = "var(--dim)";
    back.textContent = "‹ " + S.voiceMenuGroup;
    back.addEventListener("click", () => { S.voiceMenuGroup = null; buildVoiceMenu(ti); });
    menu.appendChild(back);
    const group = VOICE_GROUPS.find(([t]) => t === S.voiceMenuGroup);
    for (const [v, label] of (group ? group[1] : [])) {
      const b = document.createElement("button");
      b.className = "fitem";
      const shown = v === "auto" ? "auto: " + autoVoiceLabel(ti) : label;
      b.textContent = (cur === v ? "✓ " : "   ") + shown;
      b.addEventListener("click", () => {
        tr.voice = v === "auto" ? undefined : v;
        saveVoices();
        const file = sfFileFor(v);
        if (file) { // sampled: preview once its A4 is actually decoded
          ensureAudio();
          sfDecode(file, 69).then(() => previewNote(ti, 69));
        } else previewNote(ti, 69); // synth voices are instant
        buildVoiceMenu(ti); // refresh the ✓ — the menu stays where it is
      });
      menu.appendChild(b);
    }
  }
  if (isComposition() || isLocalDraft()) { // rename lives where the track's other identity does
    const rw = document.createElement("div");
    rw.style.cssText = "padding:8px 10px 0;display:flex;align-items:center;gap:6px";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.value = tr.name || "";
    inp.style.cssText = "flex:1;min-width:0;min-height:36px";
    inp.setAttribute("aria-label", "Track name");
    const go = document.createElement("button");
    go.textContent = "Rename";
    go.style.cssText = "min-height:36px;flex:none";
    go.addEventListener("click", () => {
      const err = renameTrack(ti, inp.value);
      if (err) { setInfo(err); return; }
      setInfo("track renamed to “" + inp.value.trim() + "” — Save bakes it into the song");
      buildVoiceMenu(ti);
    });
    rw.append(inp, go);
    menu.appendChild(rw);
  }
  const vw = document.createElement("div");
  vw.style.cssText = "padding:8px 10px 0;display:flex;align-items:center;gap:8px";
  const vlbl = document.createElement("span");
  vlbl.style.cssText = "font-family:var(--mono);font-size:0.6875rem;color:var(--dim);flex:none";
  const fader = document.createElement("input");
  fader.type = "range";
  fader.min = "0"; fader.max = "1.5"; fader.step = "0.05";
  fader.value = String(tr.vol === undefined ? 1 : tr.vol);
  fader.style.cssText = "flex:1";
  fader.setAttribute("aria-label", "Track volume");
  const vshow = () => { vlbl.textContent = "vol " + Math.round((+fader.value) * 100) + "%"; };
  vshow();
  fader.addEventListener("input", () => { // live while dragging — hear it immediately
    tr.vol = +fader.value === 1 ? undefined : +fader.value;
    vshow();
    updateTrackGains();
  });
  fader.addEventListener("change", () => { saveVoices(); }); // persist as the track: annotation
  vw.append(vlbl, fader);
  menu.appendChild(vw);
  { // pan: left … right; an import's track starts where the game put its channel (the .mid's CC10)
    const pw = document.createElement("div");
    pw.style.cssText = "padding:6px 10px 0;display:flex;align-items:center;gap:8px";
    const plbl = document.createElement("span");
    plbl.style.cssText = "font-family:var(--mono);font-size:0.6875rem;color:var(--dim);flex:none;min-width:58px";
    const pf = document.createElement("input");
    pf.type = "range"; pf.min = "-1"; pf.max = "1"; pf.step = "0.05";
    pf.value = String(trackPan(ti));
    pf.style.cssText = "flex:1";
    pf.setAttribute("aria-label", "Track pan");
    const pshow = () => { const v = +pf.value; plbl.textContent = "pan " + (Math.abs(v) < 0.025 ? "C" : (v < 0 ? "L" : "R") + Math.round(Math.abs(v) * 100)); };
    pshow();
    pf.addEventListener("input", () => { tr.pan = Math.round((+pf.value) * 100) / 100; pshow(); updateTrackGains(); });
    pf.addEventListener("change", () => { saveVoices(); });
    pw.append(plbl, pf);
    menu.appendChild(pw);
  }
  if (editableSong() && !trackIsDrums(ti) && tr.kind !== "audio") { // whole-track octave shifts (Josh, 2026-08-20)
    const ow = document.createElement("div");
    ow.style.cssText = "display:flex;align-items:center;gap:8px;padding:6px 10px";
    const olbl = document.createElement("span");
    olbl.textContent = "octave";
    olbl.style.cssText = "font-size:0.75rem;color:var(--dim)";
    const mk = (txt, dP) => {
      const b = document.createElement("button");
      b.textContent = txt;
      b.style.cssText = "flex:1;min-height:38px";
      b.addEventListener("click", () => {
        const k = transposeTrack(ti, dP);
        if (k) setInfo((tr.name || "track") + " " + (dP > 0 ? "up" : "down") + " an octave — " + k + " notes (one undo undoes it)");
      });
      return b;
    };
    ow.append(olbl, mk("▼ 8va", -12), mk("▲ 8va", 12));
    menu.appendChild(ow);
  }
  const sw = document.createElement("div");
  sw.style.cssText = "padding:8px 10px";
  // ONE color control (Josh 2026-08-15: swatch shortcuts were noise) — a
  // full-width picker showing the track's current color as its face
  const custom = document.createElement("input");
  custom.type = "color";
  custom.value = /^#[0-9a-fA-F]{6}$/.test(trackColor(ti)) ? trackColor(ti) : "#888888";
  custom.style.cssText = "display:block;width:100%;height:38px;padding:0;border:2px solid var(--grid);border-radius:7px;background:none";
  custom.setAttribute("aria-label", "Track color");
  custom.addEventListener("input", () => { // no rebuild: it would kill the picker mid-drag
    tr.color = custom.value;
    saveVoices();
    renderTrackbar(); buildScoreModel(); draw();
  });
  sw.appendChild(custom);
  menu.appendChild(sw);
  if (isComposition() && S.song.tracks.length > 1) { // compositions can shed a track
    const del = document.createElement("button");
    del.className = "fitem";
    del.style.color = "#e66767";
    const live = tr.notes.filter(n => !n.gone).length;
    del.textContent = "✕ Delete track" + (live ? " (" + live + " notes)" : "");
    let armed = false;
    del.addEventListener("click", () => {
      if (!armed) { armed = true; del.textContent = "✕ Really delete " + (tr.name || "track") + "? Tap again"; return; }
      pushUndo({kind: "trackInsert", ti, track: S.song.tracks[ti], raw: S.song.rawNotes ? S.song.rawNotes[ti] : null, state: S.trackState[ti]});
      S.song.tracks.splice(ti, 1);
      if (S.song.rawNotes) S.song.rawNotes.splice(ti, 1);
      S.trackState.splice(ti, 1);
      S.selTrack = Math.max(0, Math.min(S.selTrack, S.song.tracks.length - 1));
      S.multiSel = []; S.multiSelKey = new Set(); S.selNote = null;
      menu.classList.remove("on");
      saveDraft();
      renderTrackbar(); buildScoreModel(); updateTrackGains(); computeSongEnd(); draw();
      requestAnimationFrame(renderTrackbar); // second pass: chip wrap settles (iPad left ＋ stranded on row 2)
      setInfo("track deleted — one ⟲ (⌘Z) brings it back; Save is what makes it permanent");
    });
    menu.appendChild(del);
  }
}
export function buildGameVoicePicker(ti, menu, tr, cur, renderToken) { // GAME_FAMILY: renderGameInstNav shared with File → 🎛 Instruments…; a tap assigns + auditions
  const nav = {sys: S.voiceMenuGameSys, game: S.voiceMenuGameVault, sub: S.voiceMenuGameSub};
  const curInfo = parseGameVoice(cur);
  // an OLD annotation's game: voice has no console folder (Josh's Ambush
  // report, 2026-09-29) — compare resolved vaults + instrument ids, never
  // the raw voice string against a freshly-built one (gameVoiceId always
  // uses the album's CURRENT vault, which an old voice string never
  // matches). resolvedGameVaultSync stays synchronous here on purpose — see
  // its own comment for the render race an earlier, awaited version of this
  // reopened.
  const curVault = curInfo ? resolvedGameVaultSync(curInfo.vault) : null;
  const isCurrentVoice = (g, inst) => !!curInfo && curInfo.instId === inst.id && g.vault.replace(/\/$/, "") === curVault;
  renderGameInstNav(menu, nav, {
    rowFactory: (label, onClick, dim) => {
      const b = document.createElement("button");
      b.className = "fitem";
      if (dim) b.style.color = "var(--dim)";
      b.textContent = label;
      b.addEventListener("click", onClick);
      return b;
    },
    instrumentLabel: (label, inst, g) => (isCurrentVoice(g, inst) ? "✓ " : "   ") + label,
    gamesListLabel: GAME_FAMILY,
    backLabelAtTop: "Instruments",
    onBackAtTop: () => { S.voiceMenuGroup = null; buildVoiceMenu(ti); },
    onInstrument: (g, lib, inst) => {
      const voiceId = gameVoiceId(g, inst);
      S.song.tracks[ti].voice = voiceId;
      gameVoiceFromSet(voiceId, nav.sub); // remember the song it came from, for the drill-down next time
      gameVoiceLabels.set(voiceId, g.title + " · " + (inst.nameGuess || inst.id)); // known now — no id-fallback flash
      saveVoices();
      instAudition(g.vault, lib, inst).catch(e => setInfo("⚠ " + e.message)); // audition once, like any other pick
      buildVoiceMenu(ti);
    },
    onNavigate: () => { S.voiceMenuGameSys = nav.sys; S.voiceMenuGameVault = nav.game; S.voiceMenuGameSub = nav.sub; buildVoiceMenu(ti); },
    // every navigation, pick, or family switch calls buildVoiceMenu() again,
    // which bumps voiceMenuRenderToken (see its own declaration) — so this
    // alone is a strictly stronger "has the user left this render" check
    // than comparing sys/game/sub, which only caught a CHANGED nav, not a
    // second concurrent render of the SAME one (the render-race Josh's
    // Ambush report exposed)
    isCurrent: () => S.voiceMenuRenderToken === renderToken,
  }).then(() => {
    if (S.voiceMenuRenderToken !== renderToken) return; // a later render already took over this menu
    // whichever level just drew, if it's the leaf list holding the track's
    // current pick, the ✓ row is marked already (instrumentLabel above) —
    // bring it into view too, so reopening the menu doesn't leave it scrolled
    // off (Josh, 2026-09-29: it "really needs to" drill back to his pick)
    const row = [...menu.querySelectorAll(".fitem")].find(b => b.textContent.startsWith("✓ "));
    if (row && row.scrollIntoView) row.scrollIntoView({block: "nearest"});
  }).catch(e => setInfo("⚠ " + e.message));
}
// Josh, 2026-09-29: picking a Final Fantasy IV instrument, closing the menu,
// then reopening it landed back at the systems list instead of where he'd
// drilled to — "it really needs to" go straight back. Resolves the track's
// current game: voice (through resolveGameVault, so a pre-archive-reorg
// voice with no console folder still matches) to {sys, game, sub: "all"} and
// jumps the (already-open, already at the systems list) menu straight there.
// Async — instAlbums()/resolveGameVault are a network/CATALOG read — so it's
// guarded against the track's voice or the open menu having moved on by the
// time it resolves, the same way gameVoiceLabel's own async fill guards
// against a stale rebuild.
export async function openGameVoiceMenuTo(ti, voiceId) {
  const info = parseGameVoice(voiceId);
  if (!info) return;
  const realVault = await resolveGameVault(info.vault);
  const games = await instAlbums();
  const g = games.find(x => x.vault.replace(/\/$/, "") === realVault);
  if (!g) return; // an unpublished/unknown vault: stay at the systems list rather than drill nowhere
  if (S.voiceMenuTi !== ti || !document.getElementById("voicemenu").classList.contains("on")) return; // the menu moved on
  if ((S.song.tracks[ti].voice || "auto") !== voiceId) return; // the pick changed before this resolved
  // …and into the SONG it was picked from when this device remembers one; an
  // instrument used in exactly one song goes there too; else the A–Z list
  // (Josh: "it would be ideal" to land on the song, not just the album)
  let sub = "all";
  const from = gameVoiceFrom(voiceId);
  if (from && g.songs.some(([, p]) => p === from.path)) sub = from;
  else {
    try {
      const lib = await instLibrary(g.vault), inst = lib.instruments.find(i => i.id === info.instId);
      const rows = inst ? g.songs.filter(([t, p]) => gameInstUsedBySong(inst, t, p)) : [];
      if (rows.length === 1) sub = {title: rows[0][0], path: rows[0][1]};
    } catch (e) { /* library unreachable: the A–Z list */ }
    if (S.voiceMenuTi !== ti || (S.song.tracks[ti].voice || "auto") !== voiceId) return;
  }
  S.voiceMenuGameSys = g.sys; S.voiceMenuGameVault = g; S.voiceMenuGameSub = sub;
  buildVoiceMenu(ti);
}
// SF2_FAMILY's own small 2-level nav (font -> its presets) — the SAME calling
// convention as renderGameInstNav (rowFactory/onNavigate/isCurrent/backLabelAtTop)
// so a caller reads the same way, but its own function: a soundfont has no
// per-song "used in which songs" concept to browse by, only presets, so there is
// no shared level logic to parameterise here, just a shared STYLE.
export async function renderSf2Nav(container, nav, opts) {
  // opts: rowFactory(label, onClick, dim) -> element; presetLabel(label, preset, font) -> label;
  // onPreset(font, slug, preset); onNavigate(); isCurrent(); fontsListLabel (the level-2
  // back button's text); backLabelAtTop/onBackAtTop (leaves this family for its own list)
  const go = () => { const p = opts.onNavigate(); if (p && p.catch) p.catch(e => setInfo("⚠ " + e.message)); };
  if (!nav.slug) { // level 1: which loaded soundfont
    if (opts.backLabelAtTop) container.appendChild(opts.rowFactory("‹ " + opts.backLabelAtTop, opts.onBackAtTop, true));
    const fonts = sf2Registry();
    if (!fonts.length) { container.appendChild(opts.rowFactory("No SoundFonts loaded yet — File → Import… an .sf2.", () => {}, true)); return; }
    for (const f of fonts) container.appendChild(opts.rowFactory((f.name || f.slug) + " ›", () => { nav.slug = f.slug; go(); }));
    return;
  }
  // level 2: that font's presets, bank:program name, natural sort
  container.appendChild(opts.rowFactory("‹ " + opts.fontsListLabel, () => { nav.slug = null; go(); }, true));
  if (opts.underBack) opts.underBack(nav.slug);
  const loading = opts.rowFactory("loading presets…", () => {}, true);
  container.appendChild(loading);
  let font;
  try { font = await sf2Font(nav.slug); }
  catch (err) { if (opts.isCurrent()) { loading.remove(); container.appendChild(opts.rowFactory("⚠ couldn't load: " + err.message, () => {}, true)); } return; }
  if (!opts.isCurrent()) return;
  loading.remove();
  const rows = font.presets.slice()
    .sort((a, b) => (a.bank + ":" + a.program).localeCompare(b.bank + ":" + b.program, undefined, {numeric: true}))
    .map(p => ({preset: p, label: p.bank + ":" + p.program + "  " + p.name}));
  if (!rows.length) { container.appendChild(opts.rowFactory("No presets in " + (font.name || nav.slug) + ".", () => {}, true)); return; }
  for (const {preset, label} of rows) container.appendChild(opts.rowFactory(opts.presetLabel(label, preset, font), () => opts.onPreset(font, nav.slug, preset), false));
}
export async function sf2AuditionPreset(font, preset) { // instAudition's own shape, but no vault fetch — the whole font (every sample it needs) is already decoded
  ensureAudio(); await resumeAudio(); openMaster();
  const P = await instPlayer();
  const keys = instKeys(preset); // a preset has no "kind"/"keysPlayed" of its own: the melodic default (root/fifth/octave around middle C)
  let t = S.audio.currentTime + 0.05;
  for (const key of keys) {
    const pcm = P.playNote(preset, font.samples, {key, vel: 100, hold: 0.3, sampleRate: S.audio.sampleRate, tail: 1.5});
    if (!pcm.length) continue;
    let peak = 0; for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
    if (peak > 0.9) for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.9 / peak; // an audition never clips, whatever the driver's own scale
    const buf = S.audio.createBuffer(1, pcm.length, S.audio.sampleRate);
    buf.copyToChannel(pcm, 0);
    const src = S.audio.createBufferSource(); src.buffer = buf; src.connect(previewOut("audition")); src.start(t);
    t += 0.38;
  }
}
// a patch preview: the track's own middle pitch (a bass patch heard as a bass),
// held long enough for the vibrato's delay and the release to be heard
export function patchHear(ti) {
  const ps = S.song.tracks[ti].notes.filter(n => !n.gone).map(n => n.p).sort((a, b) => a - b);
  previewNote(ti, ps.length ? ps[ps.length >> 1] : 69, undefined, 1.2);
}
export function buildPatchPicker(ti, menu, tr, cur) { // PATCH_FAMILY: one tap assigns a preset (one undo) and plays it
  const back = document.createElement("button");
  back.className = "fitem";
  back.style.color = "var(--dim)";
  back.textContent = "‹ " + PATCH_FAMILY;
  back.addEventListener("click", () => { S.voiceMenuGroup = null; buildVoiceMenu(ti); });
  menu.appendChild(back);
  const curP = parsePatchVoice(cur);
  for (const pre of PATCH_PRESETS) {
    const b = document.createElement("button");
    b.className = "fitem";
    b.dataset.patch = pre.name;
    const wave = (PATCH_WAVES.find(([w]) => w === pre.wave) || [, pre.wave])[1];
    b.textContent = (curP && curP.name === pre.name ? "✓ " : "   ") + pre.label + "  · " + wave + (pre.vx > 0 ? " + vibrato" : "");
    b.addEventListener("click", () => {
      tr.voice = patchVoiceId(pre);
      saveVoices();
      patchHear(ti);
      buildVoiceMenu(ti);
    });
    menu.appendChild(b);
  }
  if (curP) {
    const ed = document.createElement("button");
    ed.className = "fitem";
    ed.id = "vmpatchedit";
    ed.textContent = "   Edit patch…";
    ed.addEventListener("click", () => { S.voiceMenuPatchEdit = true; buildVoiceMenu(ti); });
    menu.appendChild(ed);
  }
}
// Edit patch…: wave + A/D/S/R + vibrato sliders. Dragging changes the sound
// live (the next note plays it); letting go saves it into the song's track:
// annotation (one undo) and plays a note.
export function buildPatchEditor(ti, menu, tr) {
  const back = document.createElement("button");
  back.className = "fitem";
  back.style.color = "var(--dim)";
  back.textContent = "‹ " + PATCH_FAMILY;
  back.addEventListener("click", () => { S.voiceMenuPatchEdit = false; buildVoiceMenu(ti); });
  menu.appendChild(back);
  const p = parsePatchVoice(tr.voice);
  const top = document.createElement("div");
  top.style.cssText = "display:flex;align-items:center;gap:6px;padding:2px 10px";
  const name = document.createElement("span");
  name.style.cssText = "font-family:var(--mono);font-size:0.75rem;flex:1";
  name.textContent = patchLabel(tr.voice);
  const hear = document.createElement("button");
  hear.id = "vmpatchhear";
  hear.style.cssText = "min-height:36px;flex:none";
  hear.textContent = "▶ Hear";
  hear.setAttribute("aria-label", "Hear the patch");
  hear.addEventListener("click", () => patchHear(ti));
  top.append(name, hear);
  menu.appendChild(top);
  const waves = document.createElement("div");
  waves.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;padding:6px 10px";
  for (const [w, label] of PATCH_WAVES) {
    const b = document.createElement("button");
    b.textContent = label;
    b.style.cssText = "min-height:34px;padding:2px 8px;flex:none";
    b.classList.toggle("active", p.wave === w);
    b.setAttribute("aria-pressed", String(p.wave === w));
    b.addEventListener("click", () => { p.wave = w; tr.voice = patchVoiceId(p); saveVoices(); patchHear(ti); buildVoiceMenu(ti); });
    waves.appendChild(b);
  }
  menu.appendChild(waves);
  const unit = k => k === "s" ? "" : k === "vr" ? " Hz" : k === "vx" ? " st" : " s";
  for (const [k, label, lo, hi, step] of PATCH_PARAMS) {
    const row = document.createElement("div");
    row.style.cssText = "padding:4px 10px 0;display:flex;align-items:center;gap:8px";
    const lbl = document.createElement("span");
    lbl.style.cssText = "font-family:var(--mono);font-size:0.6875rem;color:var(--dim);flex:none;min-width:118px";
    const sl = document.createElement("input");
    sl.type = "range"; sl.min = String(lo); sl.max = String(hi); sl.step = String(step);
    sl.value = String(p[k]);
    sl.dataset.param = k;
    sl.style.cssText = "flex:1";
    sl.setAttribute("aria-label", "Patch " + label);
    const show = () => { lbl.textContent = label + " " + patchNum(+sl.value) + unit(k); };
    show();
    sl.addEventListener("input", () => { p[k] = +sl.value; tr.voice = patchVoiceId(p); show(); });
    sl.addEventListener("change", () => { p[k] = +sl.value; tr.voice = patchVoiceId(p); saveVoices(); name.textContent = patchLabel(tr.voice); patchHear(ti); });
    row.append(lbl, sl);
    menu.appendChild(row);
  }
}
// Whether one of the person's own fonts is at GitHub, and the button that puts it there after its question (to-do #4070; the
// iPad's OwnInstrumentPlace, in the same spot and words). While songs are saved in a folder it only says where the font is.
const ownFontSizeWords = n => n < 1e6 ? "It is under 1 MB." : "It is " + Math.round(n / 1e6) + " MB.";
const ownFontShown = {box: null, slug: null}; // the one in the menu now
export async function ownFontPaint(box, slug) {
  const name = (sf2Registry().find(f => f.slug === slug) || {}).name || slug, repo = cfg().nsfRepo;
  const missing = !writeToken() ? "signIn" : !repo ? "place" : null, away = folderActive();
  const show = (words, button, onClick) => {
    const h = document.createElement("div");
    h.className = "ownfontname"; h.textContent = name;
    const p = document.createElement("div");
    p.className = "ownfontsays"; p.setAttribute("role", "status"); p.textContent = words;
    box.innerHTML = ""; box.appendChild(h); box.appendChild(p);
    if (!button) return;
    const b = document.createElement("button");
    b.className = "ownfontput"; b.id = "ownfontput"; b.textContent = button; b.addEventListener("click", onClick);
    box.appendChild(b);
  };
  const going = () => show("Putting it in " + repo + " at GitHub… You can go on with your song.");
  if (ownFontGoing.has(slug)) { going(); return; }
  const size = await ownFontSize(slug);
  if (!size && (away || !repo)) return;
  if (!away && repo && !box.children.length) show("Looking whether it is at GitHub…");
  const at = away || !repo ? "away" : await ownFontAt(slug);
  if (ownFontGoing.has(slug)) { going(); return; }
  if (at === "there") { show("✓ Also in your place at GitHub, " + repo + "."); return; }
  if (at === "another") { show("A different instrument called " + slug + ".sf2 is in your place at GitHub already, and it stays as it is. This one stays on this device."); return; }
  if (!size) { box.innerHTML = ""; return; } // not on this device any more: nothing to put there
  if (size > SF2_SIZE_REFUSE) { show("Only on this device. " + ownFontSizeWords(size) + " GitHub takes files up to 95 MB. You can use it in your songs here."); return; }
  const said = ownFontSaid.get(slug);
  const words = said || (at === "unknown" ? "GitHub did not say whether it is there. " : missing || away ? "On this device. " : "Only on this device. ") + ownFontSizeWords(size);
  if (away) { show(words); return; }
  show(words, said ? "Try again…" : "Put it in my place at GitHub…", async () => {
    if (missing) {
      const go = await appConfirm(missing === "signIn" ? "Sign in at GitHub first" : "Choose a place first",
        missing === "signIn" ? "For that you need a place of your own at GitHub, a website that keeps files. In Settings, GitHub, fill in 2 (token) and 3 (game files & instruments), then come back here. Until then the instrument stays on this device, and you can use it in your songs."
          : "Choose a place for your instruments at GitHub first: Settings, GitHub, 3 (game files & instruments). Then come back here.", "Open Settings, GitHub", "Cancel", {plain: true, cancelFirst: true});
      if (go) { document.getElementById("voicemenu").classList.remove("on"); openSettingsSheet(); cfgShowPane("github"); }
      return;
    }
    const ok = await appConfirm("Put “" + name + "” at GitHub?", "It goes to " + repo + "." + (repo === SITE_NSF_REPO ? " This place belongs to Night Roll, not to you. It is used until you choose one of your own." : "")
      + " Anybody who knows the name of that place, or follows it in Night Roll, can use the instrument. Put there only sounds you may share: your own, or ones whose maker allows it. " + ownFontSizeWords(size)
      + (size > SF2_SIZE_WARN ? " That is big for GitHub and can take a while." : ""), "Put it there", "Cancel", {plain: true, cancelFirst: true, focusCancel: true});
    if (!ok) return;
    const done = ownFontPut(slug, name, repo);
    going();
    await done;
    ownFontPaint(ownFontShown.slug === slug ? ownFontShown.box : box, slug); // a pick made meanwhile built the menu anew: the box on screen is another one
  });
}
export function buildSf2VoicePicker(ti, menu, tr, cur) { // SF2_FAMILY: renderSf2Nav; a tap assigns + auditions, same contract as buildGameVoicePicker
  const nav = {slug: S.voiceMenuSf2Slug};
  const slug0 = nav.slug; // frozen: a stale async fill from a nav the user already left must not append
  const list = document.createElement("div"); // its own part of the menu: the presets, filled in late, used to land under the color
  menu.appendChild(list);
  renderSf2Nav(list, nav, {
    rowFactory: (label, onClick, dim) => {
      const b = document.createElement("button");
      b.className = "fitem";
      if (dim) b.style.color = "var(--dim)";
      b.textContent = label;
      b.addEventListener("click", onClick);
      return b;
    },
    presetLabel: (label, preset) => (cur === sf2VoiceId(nav.slug, preset.bank, preset.program) ? "✓ " : "   ") + label,
    fontsListLabel: SF2_FAMILY,
    underBack: slug => { const box = document.createElement("div"); box.className = "ownfont"; Object.assign(ownFontShown, {box, slug}); list.appendChild(box); ownFontPaint(box, slug); },
    backLabelAtTop: "Instruments",
    onBackAtTop: () => { S.voiceMenuGroup = null; buildVoiceMenu(ti); },
    onPreset: (font, slug, preset) => {
      const voiceId = sf2VoiceId(slug, preset.bank, preset.program);
      S.song.tracks[ti].voice = voiceId;
      sf2VoiceLabels.set(voiceId, (font.name || slug) + " · " + preset.name); // known now — no id-fallback flash
      saveVoices();
      sf2AuditionPreset(font, preset).catch(e => setInfo("⚠ " + e.message)); // audition once, like any other pick
      buildVoiceMenu(ti);
    },
    onNavigate: () => { S.voiceMenuSf2Slug = nav.slug; buildVoiceMenu(ti); },
    isCurrent: () => S.voiceMenuTi === ti && S.voiceMenuGroup === SF2_FAMILY && S.voiceMenuSf2Slug === slug0,
  }).catch(e => setInfo("⚠ " + e.message));
}
export function buildClipControls(ti, menu, tr) { // the audio track's sheet: what, where, and placement of ONE piece
  const ci = S.selClip && S.selClip.ti === ti && tr.clips[S.selClip.ci] ? S.selClip.ci : 0;
  const c = tr.clips[ci];
  S.selClip = {ti, ci};
  const line = (txt, dim) => {
    const d = document.createElement("div");
    d.style.cssText = "padding:4px 10px;font-family:var(--mono);font-size:0.6875rem;color:" + (dim ? "var(--dim)" : "var(--text)") + ";white-space:normal";
    d.textContent = txt;
    menu.appendChild(d);
    return d;
  };
  line((tr.clips.length > 1 ? "piece " + (ci + 1) + " of " + tr.clips.length + " · " : "") + c.file +
       (c.dur ? " · plays " + fmtSec(clipLen(c)) + " of " + fmtSec(c.dur) : "") + " · " +
       (clipStatusText(c) || (c.where === "folder" ? "in your folder" : c.where === "repo" ? "in the repo" : "on this device only — Save puts it with the song")));
  if (tr.clips.length > 1) { // step between pieces without leaving the sheet
    const pr = document.createElement("div");
    pr.style.cssText = "display:flex;gap:4px;padding:2px 10px";
    for (const [txt, d] of [["‹ prev piece", -1], ["next piece ›", 1]]) {
      const b = document.createElement("button");
      b.textContent = txt;
      b.style.cssText = "flex:1;min-height:34px;font-size:0.75rem";
      b.disabled = ci + d < 0 || ci + d >= tr.clips.length;
      b.addEventListener("click", () => { S.selClip = {ti, ci: ci + d}; buildVoiceMenu(ti); draw(); });
      pr.appendChild(b);
    }
    menu.appendChild(pr);
  }
  const row = (label, btns) => {
    const r = document.createElement("div");
    r.style.cssText = "display:flex;align-items:center;gap:4px;padding:4px 10px";
    const l = document.createElement("span");
    l.style.cssText = "font-size:0.6875rem;color:var(--dim);flex:none;width:64px";
    l.textContent = label;
    r.appendChild(l);
    for (const [txt, fn] of btns) {
      const b = document.createElement("button");
      b.textContent = txt;
      b.style.cssText = "flex:1;min-height:36px;padding:2px 4px;font-size:0.75rem";
      b.addEventListener("click", () => { fn(); buildVoiceMenu(ti); });
      r.appendChild(b);
    }
    menu.appendChild(r);
  };
  const bt = barTicks(), qt = beatTicks();
  const set = patch => setClipDir(ti, ci, patch);
  row("starts " + fmtBarBeat(c.at), [
    ["◀ bar", () => set({at: Math.max(0, c.at - bt)})],
    ["◀ beat", () => set({at: Math.max(0, c.at - qt)})],
    ["beat ▶", () => set({at: c.at + qt})],
    ["bar ▶", () => set({at: c.at + bt})]]);
  row("offset " + c.offset.toFixed(3) + "s", [
    ["−100ms", () => set({offset: Math.max(0, c.offset - 0.1)})],
    ["−10ms", () => set({offset: Math.max(0, c.offset - 0.01)})],
    ["+10ms", () => set({offset: c.offset + 0.01})],
    ["+100ms", () => set({offset: c.offset + 0.1})]]);
  const st = Math.round(S.song.ppq / 4); // a 16th: where "the a of 1" lives
  row("16ths", [
    ["◀ 16th", () => set({at: Math.max(0, c.at - st)})],
    ["16th ▶", () => set({at: c.at + st})]]);
  const align = document.createElement("button");
  align.className = "fitem";
  align.textContent = "⇤ Align first sound to the start";
  align.title = "trims leading silence: the first audible sample lands on the piece's bar.beat (imports do this on arrival)";
  align.disabled = !c.peaks;
  align.addEventListener("click", () => {
    const sec = clipOnsetSec(c);
    if (sec === null) return;
    set({offset: sec, len: c.len ? +Math.max(0.05, c.len - (sec - c.offset)).toFixed(3) : null});
    setInfo("first sound was " + sec.toFixed(3) + "s in — it now lands on " + fmtBarBeat(c.at));
    buildVoiceMenu(ti);
  });
  menu.appendChild(align);
  { // ♩ tempo from this take: candidates appear on request; a tap writes the song's tempo
    const tb = document.createElement("button");
    tb.className = "fitem";
    tb.textContent = "♩ Tempo from this take";
    tb.title = "reads the beat spacing of this piece; tap a candidate to make it the song's tempo (one undo undoes)";
    tb.disabled = !c.peaks || !(isComposition() || isLocalDraft());
    tb.addEventListener("click", () => {
      const t = clipTempo(c);
      const rowEl = document.createElement("div");
      rowEl.style.cssText = "padding:2px 10px 6px";
      if (t.err) { rowEl.style.cssText += ";font-size:0.6875rem;color:var(--dim)"; rowEl.textContent = "♩ " + t.err; }
      else {
        const lbl = document.createElement("div");
        lbl.style.cssText = "font-size:0.6875rem;color:var(--dim);padding-bottom:4px";
        lbl.textContent = "≈ " + t.bpm + " BPM (" + t.level + " read) · song is " + Math.round(6e7 / S.song.tempos[0].usq * 10) / 10 + " · or half / double:";
        rowEl.appendChild(lbl);
        const btns = document.createElement("div");
        btns.style.cssText = "display:flex;gap:4px";
        for (const v of [t.bpm, t.alts[0], t.alts[1]]) {
          const b = document.createElement("button");
          b.textContent = "set " + v;
          b.style.cssText = "flex:1;min-height:36px;font-size:0.75rem" + (v === t.bpm ? ";font-weight:bold" : "");
          b.addEventListener("click", () => { if (setSongTempo(v)) setInfo("song tempo set to " + v + " BPM from " + c.file + " — one undo undoes it"); buildVoiceMenu(ti); });
          btns.appendChild(b);
        }
        rowEl.appendChild(btns);
      }
      tb.replaceWith(rowEl);
    });
    menu.appendChild(tb);
  }
  { // ♩♩ beat map: the grid follows the take, bar by bar; shown first, applied on request
    const bm = document.createElement("button");
    bm.className = "fitem";
    bm.textContent = "♩♩ Map the bars to this take";
    bm.title = "finds the beats in this piece and writes one tempo per bar so every bar line lands on a downbeat it heard (one undo undoes)";
    bm.disabled = !c.peaks || !(isComposition() || isLocalDraft());
    let shift = 0;
    const show = () => {
      const m = clipBeatMap(c, shift);
      const box = document.createElement("div");
      box.style.cssText = "padding:2px 10px 6px";
      if (m.err) { box.style.cssText += ";font-size:0.6875rem;color:var(--dim)"; box.textContent = "♩♩ " + m.err; bm.replaceWith(box); return; }
      const lbl = document.createElement("div");
      lbl.style.cssText = "font-size:0.6875rem;color:var(--dim);padding-bottom:4px;white-space:normal";
      lbl.textContent = "found " + m.bars.length + " bar" + (m.bars.length === 1 ? "" : "s") + " · " + m.bpmRange[0] + "–" + m.bpmRange[1] +
        " BPM (median " + m.median + ", " + m.conf + " read)" + (m.offBars ? " · ⚠ " + m.offBars + " bar" + (m.offBars === 1 ? " looks" : "s look") + " off — try a downbeat shift" : "") +
        " · first downbeat " + m.firstBeatSec.toFixed(2) + "s into the piece" + (m.firstBeatSec > 0.12 ? " (⚠ not at its start — a pickup? shift, or trim the piece to the downbeat)" : "");
      const btns = document.createElement("div");
      btns.style.cssText = "display:flex;gap:4px";
      for (const [txt, fn, bold] of [
        ["◀ downbeat", () => { shift--; redo(); }],
        ["Apply " + m.bars.length + " bars", () => {
          const err = applyBeatMap(ti, ci, m);
          setInfo(err ? err : "bars mapped to " + c.file + ": " + m.bars.length + " tempo changes from bar " + (c.at / barTicks() + 1) + " — one undo undoes them");
          buildVoiceMenu(ti);
        }, true],
        ["downbeat ▶", () => { shift++; redo(); }]]) {
        const b = document.createElement("button");
        b.textContent = txt;
        b.style.cssText = "flex:1;min-height:36px;font-size:0.75rem" + (bold ? ";font-weight:bold" : "");
        b.addEventListener("click", fn);
        btns.appendChild(b);
      }
      box.append(lbl, btns);
      const cur = document.getElementById("beatmapbox");
      if (cur) cur.replaceWith(box); else bm.replaceWith(box);
      box.id = "beatmapbox";
    };
    const redo = () => show();
    bm.addEventListener("click", show);
    menu.appendChild(bm);
  }
  const cutRow = document.createElement("div");
  cutRow.style.cssText = "display:flex;gap:4px;padding:2px 10px";
  for (const [txt, title, fn] of [
    ["✂ Split at cursor", "two pieces from one, at the play cursor (put it inside the piece first)", () => { splitSelectedClipAtCursor(); buildVoiceMenu(ti); }],
    ["🗑 Remove piece", "this piece goes; the track and its other pieces stay", () => { deleteClip(ti, ci); if (tr.clips && tr.clips.length) { S.selClip = {ti, ci: Math.min(ci, tr.clips.length - 1)}; buildVoiceMenu(ti); } else document.getElementById("voicemenu").classList.remove("on"); }]]) {
    const b = document.createElement("button");
    b.textContent = txt; b.title = title;
    b.style.cssText = "flex:1;min-height:36px;font-size:0.75rem";
    b.addEventListener("click", fn);
    cutRow.appendChild(b);
  }
  menu.appendChild(cutRow);
  line("Trim: in Select, drag a piece's left or right edge in the Tracks view (left keeps the sound in place).", true);
  if (/\.(m4a|mp4|aac|mp3)$/i.test(c.file))
    line("m4a/mp3: browsers trim the encoder's lead-in differently, so the same file can start 20–50 ms apart on Safari vs Chrome. Millisecond alignment is honest only for WAV/AIFF.", true);
  const loc = document.createElement("button");
  loc.className = "fitem";
  loc.textContent = (c.local ? "☑" : "☐") + " someone else's recording — never upload it";
  loc.title = "a band's track you play along with stays on this device or in your folder; it is never sent to GitHub";
  loc.addEventListener("click", () => { // the rule is per FILE: every piece of it flips together
    writeClips(ti, tr.clips.map(x => x.file === c.file ? {...x, local: !c.local} : x));
    buildVoiceMenu(ti);
  });
  menu.appendChild(loc);
  const rep = document.createElement("button");
  rep.className = "fitem";
  rep.textContent = "Replace file…";
  rep.addEventListener("click", () => { S.audioReplaceTi = ti; document.getElementById("audioinput").click(); });
  menu.appendChild(rep);
  const kp = document.createElement("button"); // device pref: pitch kept (default) vs tape-style
  kp.className = "fitem";
  kp.textContent = (keepPitch() ? "☑" : "☐") + " keep pitch when the speed changes (off = tape-style, slower = lower)";
  kp.title = "the slowed take is re-rendered so its pitch stays put — a moment to prepare per take; the same switch governs a game song's console audio (Settings › Other has it too); tape-style follows the slider";
  kp.addEventListener("click", () => {
    setKeepPitch(!keepPitch());
    buildVoiceMenu(ti);
  });
  menu.appendChild(kp);
}
// Sync read of resolveGameVault, for the voice menu's per-row "is this the
// current pick" comparison — fills in async and refreshes the open menu once
// known, the SAME "fall back until known" contract as gameVoiceLabel/
// sf2VoiceLabel. Kept synchronous on the CALLER's side deliberately:
// buildGameVoicePicker races against a SECOND buildVoiceMenu() call when the
// menu auto-drills on open (openGameVoiceMenuTo calls buildVoiceMenu once for
// the systems list, then again once it resolves where to drill) — gating
// buildGameVoicePicker's own render on a new top-level await reopened that
// race (an old vault's leaf list appeared ON TOP OF the stale systems list,
// only under the full test suite's timing, not in isolation). The fallback
// (the raw idVault) already matches directly for an ALREADY-current vault —
// the common case — so only an old, pre-reorg vault ever shows unmarked for
// one render before the refresh catches it up.
export const gameVaultResolved = new Map(); // idVault -> resolved current vault
export function resolvedGameVaultSync(idVault) {
  if (gameVaultResolved.has(idVault)) return gameVaultResolved.get(idVault);
  resolveGameVault(idVault).then(v => {
    gameVaultResolved.set(idVault, v);
    if (S.voiceMenuTi >= 0 && document.getElementById("voicemenu").classList.contains("on")) buildVoiceMenu(S.voiceMenuTi);
  }).catch(() => {});
  return idVault;
}

export function initVoiceMenu1() {
  document.addEventListener("pointerdown", e => { // tap-away closes the voice menu
    const menu = document.getElementById("voicemenu");
    if (!menu.classList.contains("on")) return;
    if (menu.contains(e.target)) return;
    if (document.getElementById("confirmsheet").contains(e.target)) return; // the menu's own question (Put it in my place at GitHub…): its answer shows in the menu
    // only the chip the menu ALREADY belongs to is exempt (its own click handler
    // toggles/rebuilds it) — a tap on any OTHER track's chip is a tap-away, same
    // as tapping the roll (Josh, traced 2026-09-29: a stale menu stayed open,
    // still pointing at the old track, after a first tap on a different chip)
    const chip = e.target.closest && e.target.closest(".chip");
    if (chip && Number(chip.dataset.ti) === S.voiceMenuTi) return;
    menu.classList.remove("on");
  }, {capture: true});
}
