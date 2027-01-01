import { S, prof } from "../state.js";
import { setAnchorBQ } from "../hooks.js";
import { resolveNote } from "../model/rollnotes.js";
import { visibleNotes } from "../model/rollnotes.js";
import { barTicks } from "../model/rollnotes.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { hasEnd, shownBpm, fileBpmFromShown, shownTempoText } from "../model/grid.js";
import { pickupBeats, pickupTicks, barStartTick, barBeatAt, barAtTick } from "../model/grid.js";
import { applyPickupLen, pickupCheck, pickupOthersCount, reframeAnchors, pickupAfterShift, meterFitsPickup, songStartAnchor } from "../model/rollnotes.js";
import { posText } from "../model/grid.js";
import { isComposition } from "../model/provenance.js";
import { parseChordSym } from "../theory/chords.js";
import { chordQualParse } from "../theory/chords.js";
import { micStop, micMacBegin, micMacRefused } from "./chrome.js";
import { LINK_SONGS } from "../platform/base.js";
import { setInfoImpl as setInfo } from "./chrome.js";
import { linkRepoLabel } from "../platform/base.js";
import { beatTicks } from "../model/grid.js";
import { tonicOptionValue } from "./notes.js";
import { modeOfName } from "../theory/chords.js";
import { selEditItems } from "../model/selection.js";
import { selClipObj } from "../render/tracks.js";
import { clipboardHas } from "../model/selection.js";
import { isDirective } from "../model/rollnotes.js";
import { lassoedAnnos } from "../hooks.js";
import { annoInLassoImpl as annoInLasso } from "../render/roll.js";
import { editableSong } from "../model/song.js";
import { lockedAnnoSong } from "../model/song.js";
import { ownFolderPath } from "../model/provenance.js";
import { originOf } from "../model/provenance.js";
import { drawImpl as draw } from "./chrome.js";
import { sfShownAt } from "../model/song.js";
import { pitchNameAt } from "../model/song.js";
import { spellPcAt } from "../model/song.js";
import { appMode } from "../platform/mode.js";
import { nameChord } from "../theory/chords.js";
import { snapBeat } from "../model/grid.js";
import { drumHitName, trackIsDrums } from "../model/grid.js";
import { setEndBQ, setEndUnits } from "../model/rollnotes.js";
import { ownBeatGrid, shownBQ, shownToTick, typedAnchorFromTick, gridStamp, anchorTick, annoTicks, shownBarsCount, shownFirstBar, shownLoopBQ, ownLoopTarget, shownPosText, shownBars } from "../model/grid.js";
import { isSongLevelAnno } from "../model/rollnotes.js";
import { dropSupersededBy } from "../model/rollnotes.js";
import { nextChordLayer } from "../model/rollnotes.js";
import { isTripletDur } from "../model/grid.js";
import { trackShown } from "../render/roll.js";
import { annoSnapshot } from "../model/edits.js";
import { pushUndo } from "../model/edits.js";
import { scheduleUndoSave } from "../model/undo-persist.js";
import { annoRestore } from "../model/rollnotes.js";
import { FILE_UNDER } from "../model/rollnotes.js";
import { putSongNote } from "../model/rollnotes.js";
import { SONGNOTE_KINDS } from "../model/rollnotes.js";
import { songNoteKind } from "../model/rollnotes.js";
import { songNoteKindInfo } from "../model/rollnotes.js";
import { finalizeNotesImpl as finalizeNotes } from "../session/song.js";
import { saveLocalNotes } from "../model/edits.js";
import { pruneTombstones } from "../model/edits.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { renderTrackbarImpl as renderTrackbar } from "./trackbar.js";
import { updateTrackGains } from "../audio/engine.js";
import { saveDraft } from "../model/versions.js";
import { renderMixer } from "./mixer.js";
import { mixerIsOpen } from "./mixer.js";
import { saveEdits } from "../model/edits.js";
import { computeSongEnd } from "../model/song.js";
import { openGridSheet } from "./sheets.js";
import { editsKey } from "../model/edits.js";
import { loadSong } from "../session/song.js";
import { CHORD_BASES } from "../theory/chords.js";
import { CHORD_SEVENTHS } from "../theory/chords.js";
import { CHORD_TENSIONS } from "../theory/chords.js";
import { CHORD_ALTS } from "../theory/chords.js";
import { chordPickParse } from "../theory/chords.js";
import { chordPickCompose } from "../theory/chords.js";
import { chordAltsAllowed } from "../theory/chords.js";
import { ROMAN_DEGREES } from "../theory/chords.js";
import { romanCompose } from "../theory/chords.js";
import { romanParse } from "../theory/chords.js";
import { romanPretty } from "../theory/chords.js";
import { pedalLabel } from "../theory/chords.js";
import { pedalRootOf } from "../theory/chords.js";
import { nmic } from "./chrome.js";
import { ROLLNOTES_LOCK_MSG } from "../model/rollnotes.js";
import { retireEdited } from "../model/edits.js";
import { dropLocalKeyAt } from "../model/rollnotes.js";
import { keyNameFor } from "../theory/key.js";
import { tonicLabel } from "./notes.js";
import { effTs } from "../model/grid.js";
import { convertAnchors } from "../model/rollnotes.js";
import { shiftAnchors, keepHeld } from "../model/rollnotes.js";
import { annoFrame, fileIdentity } from "../model/rollnotes.js";
import { clampViewImpl as clampView } from "./chrome.js";
import { updateSubtitleImpl as updateSubtitle } from "./chrome.js";
import { tombstone } from "../model/edits.js";
import { selEditApply } from "../model/selection.js";
import { copySelection } from "../model/selection.js";
import { clipSummary } from "../model/selection.js";
import { nudgeSelection } from "../model/selection.js";
import { diatonicShift } from "../model/selection.js";
import { divideSelection } from "../model/selection.js";
import { quantizeSelection } from "../model/selection.js";
import { cutSelection } from "../model/selection.js";
import { splitSelectedClipAtCursor } from "../audio/clips.js";
import { splitSelectionAt } from "../model/selection.js";
import { splitSelectionHalves } from "../model/selection.js";
import { joinSelection } from "../model/selection.js";
import { deleteSelection } from "../model/selection.js";
import { moveSnapTicks } from "../model/grid.js";
import { saveVersion } from "../session/files.js";
import { pasteClipboard } from "../model/selection.js";
import { duplicateSelection } from "../model/selection.js";
import { resizeSelection } from "../model/selection.js";
import { shapeSnap } from "../model/noteshape.js";
import { shapeRestore } from "../model/noteshape.js";
import { setSelectionShape } from "../model/noteshape.js";
import { SHAPE_ROOM_V } from "../model/noteshape.js";
import { SHAPE_PRESETS } from "../model/noteshape.js";
import { askUndoDescribe } from "../ask/actions.js";
import { noteIdentity } from "../model/edits.js";
import { setControl } from "./controls.js";
import { wmWhereIs } from "./wm.js";
import { wmCloseWindow } from "./wm.js";
import { wmAllowed } from "./wm.js";
import { wmInnerWidth } from "./wm.js";
import { wmLayoutAll } from "./wm.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { softFocus } from "./chrome.js";
import { canvas } from "../render/roll.js";
import { pxPerTick } from "../render/roll.js";
import { countUsage } from "../platform/usage.js";
import { noteLabel } from "../input/gestures.js";

export const CHORD_ROOTS = ["C", "C♯/D♭", "D", "D♯/E♭", "E", "F", "F♯/G♭", "G", "G♯/A♭", "A", "A♯/B♭", "B"];
export const INS_DURS = [["16th", 0.25], ["8th", 0.5], ["8th.", 0.75], ["quarter", 1],
                  ["quarter.", 1.5], ["half", 2], ["half.", 3], ["whole", 4]];
// quarters — the Insert dialogs' own duration, independent of the pencil
export function chordLabel() {
  return CHORD_ROOTS[S.chordRoot].split("/")[0] + (S.chordQual === "maj" ? "" : S.chordQual);
}
// Progression library (Josh, 2026-08-17): emotions → Roman-numeral recipes.
// Numerals are major-scale-relative (♭VI = lowered 6th degree), the app's
// degree convention; lowercase = minor chord. Deliberately key-agnostic.
export const PROG_LIB = [
  ["Triumphant", "I – IV – V – I", "the textbook full cadence — arrival with banners"],
  ["Heroic", "I – ♭VII – IV – I", "the Mixolydian rock-hero loop; ♭VII is the swagger"],
  ["Hopeful", "I – V – vi – IV", "the four-chord anthem — rises, dips minor, lands warm"],
  ["Bittersweet", "vi – IV – I – V", "same chords as Hopeful, started on the minor — smiling through it"],
  ["Nostalgic", "I – vi – IV – V", "the 50s doo-wop turnaround; instant sepia"],
  ["Romantic", "Imaj7 – vi7 – ii7 – V7", "jazz turnaround with the sevenths left in — candlelight"],
  ["Peaceful", "I – IV – I – IV", "plagal rocking, no leading tone anywhere — nothing needs to happen"],
  ["Dreamy", "Imaj7 – IVmaj7", "two maj7 chords floating a fourth apart; time gets soft"],
  ["Wonder", "I – II", "the Lydian lift — the major chord one whole step up opens the sky"],
  ["Playful", "I – VI7 – II7 – V7", "the ragtime circle of dominants; every chord winks"],
  ["Yearning", "IV – V – iii – vi", "the JRPG 'royal road' — reaches, almost resolves, aches instead"],
  ["Anxious", "vi – V – IV – V", "circles the tonic without ever landing on it"],
  ["Melancholy", "i7 – iv7 – ♭VI – V7", "minor with sevenths — sadness that still moves forward"],
  ["Sad (epic)", "i – ♭VI – ♭III – ♭VII", "the dark pop loop; grief with scale"],
  ["Grieving", "i – ♭VII – ♭VI – V", "the Andalusian descent — the bass walks down to the funeral"],
  ["Lonely", "i – v – i – v", "minor v instead of major V: no leading tone, no one coming"],
  ["Dark epic", "i – ♭VI – ♭VII – i", "the boss-theme loop; menace in armor"],
  ["Ominous", "i – ♭II", "the Neapolitan half-step shadow — Jaws lives here"],
  ["Villainous", "i – ♭vi", "minor chromatic mediant (Cm→A♭m): wrongness with a cape"],
  ["Creepy", "i – ♯iv°", "tonic against the tritone diminished — the floor isn't real"],
  ["Battle", "i – ♭VII – ♭VI – ♭VII", "the driving minor loop; run, fight, repeat"],
  ["Mysterious", "I – ♭VI", "major chromatic mediant (C→A♭): familiar light, unfamiliar room"],
  ["Tense", "i – ♭II – ♭III – ♭II", "phrygian steps grinding a half-step above home"],
];
// ---------------------------------------------------------------- note editor
export const editor = document.getElementById("noteeditor");
export function fillBarBeatSelects() {
  const g = S.edGrid; // a capture's own beat: the ruler's bars and its count (to-do #44)
  const bars = g ? shownBarsCount(g) : Math.max(1, Math.round((S.songEndTick - pickupTicks()) / barTicks()));
  const beatsPerBar = g ? g.beatsPerBar : beatsPerBarDisp();
  const firstBar = g ? shownFirstBar(g) : pickupBeats() ? 0 : 1;
  const mkBars = (id, noneOption, pastEnd) => {
    const s = document.getElementById(id);
    s.innerHTML = "";
    if (noneOption) {
      const o = document.createElement("option");
      o.value = ""; o.textContent = "—";
      s.appendChild(o);
    }
    // pastEnd: one extra bar so a loop's "from" can name the absolute end
    // of the song — bar N+1 beat 1 IS the end of bar N
    for (let b = firstBar; b <= bars + (pastEnd ? 1 : 0); b++) { // bar 0 = the pickup bar, offered only while one exists (#1192 C8: a loop may return to it)
      const o = document.createElement("option");
      o.value = String(b); o.textContent = String(b);
      s.appendChild(o);
    }
  };
  const mkBeats = (id) => { // whole beats only — subdivisions live in the paired select
    const s = document.getElementById(id);
    s.innerHTML = "";
    for (let b = 1; b <= beatsPerBar; b++) {
      const o = document.createElement("option");
      o.value = String(b); o.textContent = String(b);
      s.appendChild(o);
    }
  };
  const mkSubs = (id) => { // Josh's split (2026-08-18): one merged 1/1e/1&/1a…
    // dropdown got huge — beat picks the beat, this picks the 16th within it
    const s = document.getElementById(id);
    s.innerHTML = "";
    for (const [f, syl] of [[0, "·"], [0.25, "e"], [0.5, "&"], [0.75, "a"]]) {
      const o = document.createElement("option");
      o.value = String(f); o.textContent = syl;
      s.appendChild(o);
    }
  };
  mkBars("nb1", false, true); mkBars("nb2", true, true); mkBars("nlb", false);
  mkBeats("nq1"); mkBeats("nq2"); mkBeats("nlq");
  mkSubs("ns1"); mkSubs("ns2"); mkSubs("nls");
}
export function editorType() { return document.getElementById("ntype").value; }
// the type as a row of chips, not a drop-down (Josh, 2026-10-06, #152/#153);
// the hidden <select> stays the one source of truth every other path reads
export const NTYPE_CHIPS = [["note", "Note"], ["section", "Section"], ["chord", "Chord"], ["key", "Key"],
  ["timesig", "Meter"], ["loop", "Loop"], ["tempo", "Tempo"], ["chop", "Chop"], ["pickup", "Pickup"], ["song", "Song"]]; // pickup = "bar 1 starts here" (#1192), prefilled from the CURSOR only // song = a titled song note, not tied to a bar (model/rollnotes.js putSongNote) — never guessed
export function renderTypeChips() {
  const row = document.getElementById("ntypechips"), t = editorType();
  if (!row.children.length) for (const [v, label] of NTYPE_CHIPS) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.v = v; b.textContent = label; b.setAttribute("role", "radio");
    row.appendChild(b);
  }
  for (const b of row.children) { b.classList.toggle("active", b.dataset.v === t); b.setAttribute("aria-checked", String(b.dataset.v === t)); }
}
// a song note's kind (Josh, Terminal #225): one tap, no keyboard. The row's
// data-v is the one source of truth; a kind from a newer build that this
// one doesn't list shows as an extra chip so Save keeps it.
// "File under" (Analysis sheet S3): optional, nothing lit unless tapped; the
// row's data-v is the one source of truth, a second tap on the lit chip
// clears it. An id from a newer build shows as an extra chip so Save keeps it.
export function editorTopic() { return document.getElementById("ntopic").dataset.v || ""; }
export function setEditorTopic(id) {
  const row = document.getElementById("ntopic");
  id = id || "";
  row.dataset.v = id;
  row.textContent = "";
  const opts = !id || FILE_UNDER.some(f => f.id === id) ? FILE_UNDER : FILE_UNDER.concat([{id, label: id}]);
  const sum = document.getElementById("ntopicsum"); // folded like Roman numeral (Josh #1163: the chip row took tons of space); the summary names the pick
  if (sum) sum.textContent = id ? (opts.find(f => f.id === id) || {label: id}).label : "\u2014";
  for (const f of opts) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.v = f.id; b.textContent = f.label;
    b.classList.toggle("active", f.id === id); b.setAttribute("aria-pressed", String(f.id === id));
    row.appendChild(b);
  }
}
export function editorSongKind() { return document.getElementById("nsongkinds").dataset.v || "general"; }
export function setEditorSongKind(kind) {
  const row = document.getElementById("nsongkinds"), id = songNoteKindInfo(kind).id;
  row.dataset.v = id;
  row.textContent = "";
  const kinds = SONGNOTE_KINDS.some(k => k.id === id) ? SONGNOTE_KINDS : SONGNOTE_KINDS.concat([songNoteKindInfo(id)]);
  for (const k of kinds) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.v = k.id; b.setAttribute("role", "radio");
    b.textContent = (k.glyph ? k.glyph + " " : "") + k.label;
    b.classList.toggle("active", k.id === id); b.setAttribute("aria-checked", String(k.id === id));
    row.appendChild(b);
  }
}
export function pickEditorType(v) {
  S.ntypePicked = true;
  const g = S.ntypeGuess;
  if (g) { clearTimeout(g.timer); if (v === "note" && g.from && !document.getElementById("ntext").value.trim()) document.getElementById("ntext").value = g.from; } // back to Note: the words come back
  S.ntypeGuess = null;
  document.getElementById("ntype").value = v;
  applyEditorType();
  if (editorDocked()) { // docked: no field ever takes focus (Josh #250); a pick before/while drafting carries to the next new entry
    if (S.edFollow.mode === "idle" || S.edFollow.mode === "new") S.edFollow.prePick = v;
    return;
  }
  // Section: the label is what he types first, and usually all (Josh #227) — the cursor goes there, not the text box
  if (v === "section") softFocus(document.getElementById("nsectlabel"));
}
// what the typed words look like — only the WHOLE text, only these four
// shapes; anything else stays a note. Reads his own words, never the music.
export function guessNoteType(text) {
  const t = (text || "").trim();
  if (!t || t.includes("\n")) return null;
  let m = t.match(/^loop\s*(?:to\s*)?(\d{1,3})(?:\.(\d+(?:\.\d+)?))?$/i);
  if (m) return {type: "loop", bar: +m[1], beat: m[2] ? +m[2] : 1};
  m = t.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if (m && [2, 4, 8, 16].includes(+m[2]) && [2, 3, 4, 5, 6, 7, 9, 12].includes(+m[1])) return {type: "timesig", num: +m[1], den: +m[2]};
  m = t.match(/^(\d{2,3})\s*bpm$/i);
  if (m && +m[1] >= 20 && +m[1] <= 400) return {type: "tempo", bpm: +m[1]};
  m = parseChordSym(t);
  if (m && chordQualParse(m[3]) !== null) return {type: "chord", sym: t};
  return null;
}
export function applyNoteTypeGuess() {
  if (S.ntypePicked || editorType() !== "note") return;
  const box = document.getElementById("ntext"), text = box.value, g = guessNoteType(text);
  if (!g) return;
  if (g.type === "chord") setChordWidget(g.sym);
  if (g.type === "timesig") { document.getElementById("ntsnum").value = String(g.num); document.getElementById("ntsden").value = String(g.den); }
  if (g.type === "tempo") document.getElementById("ntempo").value = String(g.bpm);
  if (g.type === "loop") { document.getElementById("nlb").value = String(g.bar); setBeatPair("nlq", "nls", g.beat); }
  box.value = "";
  S.ntypeGuess = {timer: 0, from: text};
  document.getElementById("ntype").value = g.type;
  applyEditorType();
  setInfo("type: " + NTYPE_CHIPS.find(c => c[0] === g.type)[1] + " — from what you typed; tap Note to undo");
}
export function applyEditorType() {
  const t = editorType();
  renderTypeChips();
  document.getElementById("ntext").style.display = ""; // every authored type carries a note (Josh, 2026-08-22)
  document.getElementById("nsectrow").style.display = t === "section" ? "" : "none";
  document.getElementById("nkeyrow").style.display = t === "key" ? "" : "none";
  document.getElementById("nchordbox").style.display = t === "chord" ? "" : "none";
  document.getElementById("ntsrow").style.display = t === "timesig" ? "" : "none";
  document.getElementById("ntemporow").style.display = t === "tempo" ? "" : "none";
  document.getElementById("nlooprow").style.display = t === "loop" ? "" : "none";
  document.getElementById("nchoprow").style.display = t === "chop" ? "" : "none";
  document.getElementById("npickuprow").style.display = t === "pickup" ? "" : "none";
  document.getElementById("ntorow").style.display = t === "loop" || t === "timesig" || t === "chop" || t === "tempo" || t === "song" || t === "pickup" ? "none" : "";
  document.getElementById("nfromrow").style.display = t === "song" || t === "pickup" ? "none" : ""; // a song note has no bar; the pickup IS the frame (its length is the field)
  document.getElementById("nsongrow").style.display = t === "song" ? "" : "none";
  document.getElementById("nsongkindrow").style.display = t === "song" ? "" : "none";
  document.getElementById("ntopicrow").style.display = t === "note" || t === "chord" || t === "section" || t === "key" ? "" : "none"; // the types a bar note can be listed under
  document.getElementById("nmic").style.display =
    SPEECH && t !== "key" && t !== "loop" && t !== "timesig" && t !== "chop" && t !== "tempo" && t !== "pickup" ? "" : "none"; // dictation targets the text box
  document.getElementById("ntext").placeholder =
    t === "note" ? "What's happening at this beat?"
    : t === "song" ? "The idea, in your words — a rule you found, a couple of example bars…"
                 : "Optional note about this " + (t === "timesig" ? "meter" : t) + (t === "pickup" ? " (where you heard the downbeat)" : " (✱ in the ruler)");
  document.getElementById("nstatus").textContent =
    t === "key" ? "To bar '—' = until further notice; set it to make a temporary key that reverts after." :
    t === "chord" ? "Tap chips or type the symbol. Standard: bare root = major (C), m = minor (Gm), /X = bass note (G7/B)." :
    t === "song" ? "A song note is about the whole song, not one bar: it lists under SONG NOTES in ☰ All notes and the Analysis sheet." :
    t === "chop" ? "Non-destructive trim: the chopped part disappears entirely and bars renumber. Chopping the start shifts your annotations to match; delete the chop to restore." :
    t === "pickup" ? "Bar 1 starts after the pickup: the notes before it become bar 0 and every bar renumbers. Annotations keep their musical positions (one undo). Tap the ruler on the first full bar's downbeat first — the length comes from the cursor." :
    t === "loop" ? "When playback reaches the 'from' point (or the song end, if 'from' is at/before the target), it jumps back to the target bar/beat." :
    t === "timesig" ? "Until you declare a meter, the grid is a neutral 4/4 ruler. Declaring re-bars the song; existing annotations are converted to keep their musical positions." :
    t === "tempo" ? (isComposition()
      ? "Authoring: sets the tempo from this bar/beat onward. Playback, the LCD, and Save all follow."
      : "Observation: records that the music changes tempo here. Playback is untouched — the capture's timing is measured fact.") :
    document.getElementById("nstatus").textContent;
}
export const BASS_SPELLINGS = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb",
                        "G", "G#", "Ab", "A", "A#", "Bb", "B"];
// `pedal` (Josh #1177): the band is a bass pedal point — the label is only
// "<root> ped." and every chip but root/accidental is dimmed and ignored
export const chordSel = {root: null, acc: "", base: "maj", sev: "", tens: [], alts: [], add: false, pedal: false};
export function refreshChordChips() {
  const ped = document.getElementById("npedal");
  ped.classList.toggle("active", chordSel.pedal);
  ped.setAttribute("aria-pressed", chordSel.pedal ? "true" : "false");
  document.getElementById("nchordbox").classList.toggle("pedaled", chordSel.pedal);
  for (const b of document.querySelectorAll("#nchordroot button"))
    b.classList.toggle("active", b.dataset.v === chordSel.root);
  for (const b of document.querySelectorAll("#nchordacc button"))
    b.classList.toggle("active", chordSel.root !== null && b.dataset.v === chordSel.acc);
  for (const b of document.querySelectorAll("#nchordqual button"))
    b.classList.toggle("active", chordSel.base !== null && b.dataset.v === chordSel.base);
  const known = chordSel.base !== null, altsOk = known && chordAltsAllowed(chordSel.base, chordSel.sev);
  for (const b of document.querySelectorAll("#nchordext button, #nchordalt button")) {
    const g = b.dataset.g, v = b.dataset.v;
    const addLit = chordSel.add || (chordSel.sev !== "7" && chordSel.sev !== "maj7" && chordSel.tens.some(t => chordSel.sev !== "6" || t !== "9")); // lit whenever the name says "add"
    b.classList.toggle("active", known && (g === "sev" ? chordSel.sev === v : g === "add" ? addLit : g === "ten" ? chordSel.tens.includes(v) : altsOk && chordSel.alts.includes(v)));
    if (g === "alt") { b.classList.toggle("dimmed", !altsOk); b.setAttribute("aria-disabled", altsOk ? "false" : "true"); }
  }
}
export function setChordSelFrom(m) { // parseChordSym match (or null) → chordSel; an unknown quality stands the chips down
  const q = m ? chordPickParse(m[3]) : null;
  chordSel.root = m ? m[1] : null;
  chordSel.acc = m ? m[2] : "";
  chordSel.base = q ? q.base : m ? null : "maj";
  chordSel.sev = q ? q.sev : "";
  chordSel.tens = q ? q.tens : [];
  chordSel.alts = q ? q.alts : [];
  chordSel.add = !!(q && q.add);
  chordSel.pedal = false;
}
export function setChordSelPedal(root) { // "A ped." typed or opened: root + accidental lit, the pedal chip on, every other chip stood down
  chordSel.root = root[0]; chordSel.acc = root[1] || "";
  chordSel.base = "maj"; chordSel.sev = ""; chordSel.tens = []; chordSel.alts = []; chordSel.add = false;
  chordSel.pedal = true;
}
export function composeChord() {
  if (!chordSel.root || chordSel.base === null) return; // incomplete/unknown — leave the box alone
  if (chordSel.pedal) { document.getElementById("nchordsym").value = pedalLabel(chordSel.root + chordSel.acc); return; } // a pedal names only its root (#1177)
  const bass = document.getElementById("nchordbass").value;
  document.getElementById("nchordsym").value = chordSel.root + chordSel.acc +
    chordPickCompose(chordSel.base, chordSel.sev, chordSel.tens, chordSel.alts, chordSel.add) + (bass ? "/" + bass : "");
}
export function setPedal(on) { // the pedal chip: on = "<root> ped."; off = back to a plain chord on that root
  if (chordSel.pedal === !!on) return;
  if (on) { if (chordSel.base === null) chordSel.base = "maj"; chordSel.pedal = true; }
  else { chordSel.pedal = false; chordSel.sev = ""; chordSel.tens = []; chordSel.alts = []; chordSel.add = false; document.getElementById("nchordbass").value = ""; }
  refreshChordChips(); composeChord();
}
export function chordTap(g, v) { // seventh: pick one · tensions: pick one under a seventh, stack as adds without · alterations: stack
  const c = chordSel;
  if (c.pedal) return; // dimmed: a pedal has no quality to pick (#1177)
  if (c.base === null) { c.base = "maj"; c.sev = ""; c.tens = []; c.alts = []; c.add = false; }
  const named = () => (c.sev === "7" || c.sev === "maj7") && !c.add; // a tension that names the chord is pick-one
  if (g === "sev") {
    c.sev = c.sev === v ? "" : v;
    if (named() && c.tens.length > 1) c.tens = c.tens.slice(-1); // the highest names it
  } else if (g === "add") { // Josh #289: "it needs an add"
    c.add = !c.add;
    if (named() && c.tens.length > 1) c.tens = c.tens.slice(-1);
  } else if (g === "ten") {
    if (c.tens.includes(v)) c.tens = c.tens.filter(x => x !== v);
    else {
      if (!c.add && !c.sev && !c.tens.length) c.sev = "7"; // a bare 9 is a ninth chord: C9 carries the 7th (Josh #290); "add" first for Cadd9
      c.tens = named() ? [v] : [...c.tens, v].sort((a, b) => a - b);
    }
  } else if (g === "alt") {
    if (!chordAltsAllowed(c.base, c.sev)) return; // dimmed: nothing to alter yet
    c.alts = c.alts.includes(v) ? c.alts.filter(x => x !== v) : CHORD_ALTS.filter(x => x === v || c.alts.includes(x));
  }
  if (!chordAltsAllowed(c.base, c.sev)) c.alts = [];
  refreshChordChips(); composeChord();
}
export function setChordWidget(sym, pedal) { // pedal: the band's own flag (openEditor) — a pedal label lights the chip on its own too
  const pr = pedalRootOf(sym);
  const m = pr ? null : parseChordSym(sym);
  if (pr || pedal) setChordSelPedal(pr || (m ? m[1] + m[2] : "C")); else setChordSelFrom(m);
  document.getElementById("nchordbass").value = m && m[4] ? m[4] : "";
  document.getElementById("nchordsym").value = sym || "";
  refreshChordChips();
}
// The chord's Roman numeral (Josh, Terminal #228): HIS reading, so the picker
// opens empty on every new chord and nothing here looks at the notes or the
// key. The box is the truth (typing wins, like the symbol box); the chips
// spell the common cases and stand down for anything else (V/V, It+6).
export const romanSel = {acc: "", deg: null, qual: null, ext: ""};
// one degree row plus a major/minor toggle that sets the case (Josh #288,
// replacing #268's second lower-case row); ° and ø are minor, + is major.
// The toggle works before a degree too: it sets the case the next degree gets.
export function romanLower() { return romanSel.qual === "min" || romanSel.qual === "dim" || romanSel.ext === "ø7"; }
export function refreshRomanChips() {
  const on = (g, v) => g === "deg" ? romanSel.deg === v : g === "case" ? (v === "min") === romanLower()
    : g === "acc" ? romanSel.acc === v : g === "qual" ? romanSel.deg !== null && romanSel.qual === v
    : romanSel.deg !== null && romanSel.ext === v;
  for (const id of ["nromandeg", "nromanmod"])
    for (const b of document.getElementById(id).children) b.classList.toggle("active", on(b.dataset.g, b.dataset.v));
  document.getElementById("nromansum").textContent = romanPretty(document.getElementById("nroman").value.trim()) || "—";
}
export function setRomanSel(p) {
  romanSel.acc = p ? p.acc : ""; romanSel.deg = p ? p.deg : null;
  romanSel.qual = p ? p.qual : null; romanSel.ext = p ? p.ext : "";
}
export function setRomanWidget(roman, no5) { // openEditor: the chord's own entry, or nothing — folded away unless it has one
  document.getElementById("nroman").value = roman || "";
  document.getElementById("nromanbox").open = !!roman;
  setRomanSel(romanParse(roman));
  refreshRomanChips();
  setNo5(!!no5);
}
export function setNo5(on) {
  const b = document.getElementById("nno5");
  b.classList.toggle("active", on);
  b.setAttribute("aria-pressed", on ? "true" : "false");
}
export function romanTap(g, v) { // one chip tap → the box (replacing anything typed there); a modifier tapped again comes off
  const sel = romanSel;
  if (g === "deg") { sel.deg = v; if (sel.qual === null && sel.ext !== "ø7") sel.qual = "maj"; }
  else if (g === "case") {
    if (v === "maj") { sel.qual = sel.qual === "aug" ? "aug" : "maj"; if (sel.ext === "ø7") sel.ext = ""; } // major clears ° and ø
    else if (sel.ext !== "ø7") sel.qual = sel.qual === "dim" ? "dim" : "min"; // minor clears +
  } else if (g === "acc") sel.acc = sel.acc === v ? "" : v;
  else if (g === "qual") { // ° dim / + aug: each sets its own case
    sel.qual = sel.qual === v ? (v === "dim" ? "min" : "maj") : v;
    if (sel.ext === "ø7") sel.ext = "";
  } else if (g === "ext") {
    if (v === "ø7") { sel.ext = sel.ext === v ? "" : v; sel.qual = sel.ext ? null : "min"; } // ø replaces the seventh chip
    else { if (sel.ext === "ø7") sel.qual = "min"; sel.ext = sel.ext === v ? "" : v; } // leaving ø keeps the lower case
  }
  const r = romanCompose(sel);
  if (r) document.getElementById("nroman").value = r;
  refreshRomanChips();
}
// dictation into the note text box (Web Speech API — easier on hands than
// typing; falls back silently to the keyboard mic where unsupported)
export const SPEECH = window.SpeechRecognition || window.webkitSpeechRecognition || null;
// whichever 🎤 is live (annotation editor or ✦ AI)
// Safari hands dictation back one segment per pause, with no space and no
// period between segments, but it capitalizes the first word after a pause
// (Josh, 2026-09-26: "nowAnd", "butIt"). Join segments with a space, and when
// the next one starts with a capital and the last ended with none of .?!,;:
// close the sentence with a period first.
export function micJoin(parts) {
  let out = "";
  for (let p of parts) {
    p = (p || "").trim();
    if (!p) continue;
    if (!out) { out = p; continue; }
    const closes = /[.?!,;:]$/.test(out);
    out += (!closes && /^[A-Z]/.test(p) ? ". " : " ") + p;
  }
  return out;
}
// The recognizer sometimes hands a block back twice, word for word (Josh
// #1257/#1311/#1315/#1320): a run of MIC_REPEAT+ identical words (case and
// punctuation aside) loses its later copy when that copy starts with a
// capital, as a recognizer result does. His own repeats are shorter or run
// on mid-sentence ("...black anyway, we don't have to ship immediately. We
// don't have" in #1311 stays). Same rule as BridgeChat's DictationText.removeRepeats.
export const MIC_REPEAT = 8;
export function micRepeats(s, min = MIC_REPEAT) {
  for (;;) {
    const toks = [...s.matchAll(/[\p{L}\p{N}']+/gu)].map(m => ({w: m[0].toLowerCase(), at: m.index, cap: /^\p{Lu}/u.test(m[0])}));
    let cut = null;
    for (let j = min; j < toks.length && !cut; j++) {
      if (!toks[j].cap) continue;
      let best = 0;
      for (let i = 0; i < j; i++) {
        let n = 0;
        while (i + n < j && j + n < toks.length && toks[i + n].w === toks[j + n].w) n++;
        if (n > best) best = n;
      }
      if (best >= min) cut = [toks[j].at, j + best < toks.length ? toks[j + best].at : s.length];
    }
    if (!cut) return s.replace(/\s+$/, "");
    s = s.slice(0, cut[0]) + s.slice(cut[1]);
  }
}
// Words this suite's names come out as (Josh #1320): whole words, any case,
// dictated text in the AI panel only — the page cannot give Safari a word
// list. Same table as BridgeChat's DictationText.fixUps.
export const MIC_FIXUPS = [["get hub", "GitHub"], ["git hub", "GitHub"], ["nitro", "Night Roll"], ["night wall", "Night Roll"],
  ["night role", "Night Roll"], ["fret works", "Fretworks"], ["test flight", "TestFlight"]];
export function micFixUp(s) {
  for (const [heard, meant] of MIC_FIXUPS)
    s = s.replace(new RegExp("(?<![\\p{L}\\p{N}])" + heard.split(" ").join("\\s+") + "(?![\\p{L}\\p{N}])", "giu"), meant);
  return s;
}
// The box while dictating: what was there, then the heard text cleaned. It is
// rebuilt from all results each time, so cleaning it live is the same as at
// Stop/Send (Send reads the box as it is; Safari's late final can land after Stop).
export function micText(base, finals, interim, ai) {
  const heard = micRepeats(micJoin([finals, interim]));
  return micJoin([base, ai ? micFixUp(heard) : heard]);
}
export function micToggle(btn, textarea, statusFn) { // shared dictation: append into any box
  if (S.micRec) { const same = S.micBtn === btn; micStop(!same); if (same) return; } // same button = a tapped Stop: its words still land
  // a stale late result must not overwrite this session's base — and Safari
  // runs ONE recognition at a time: a stopped session still winding down made
  // the new start() throw while the button said it was listening (Josh,
  // 2026-09-26: "it just wasn't accepting anything")
  if (S.micPrev) { S.micPrev.onresult = null; try { S.micPrev.abort(); } catch (err) { /* already gone */ } S.micPrev = null; }
  const base = textarea.value ? textarea.value.replace(/\s+$/, "") + " " : "";
  let finals = "";
  const ai = btn.id === "askmic";
  let mac = null, heard = false; // the Mac's Whisper pass for this Speak (to-do #723; chrome.js micMacBegin), and whether Apple wrote yet
  S.micRec = new SPEECH();
  S.micBtn = btn;
  S.micRec.continuous = true;
  S.micRec.interimResults = true;
  S.micRec.onresult = e => {
    if (mac && mac.macIn) return; // the Mac's words are in: Apple's late result never overwrites them
    heard = true;
    const fin = [], mid = [];
    for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? fin : mid).push(e.results[i][0].transcript);
    finals = micJoin(fin);
    textarea.value = micText(base, finals, micJoin(mid), ai);
    if (mac) mac.wrote(textarea.value);
    textarea.dispatchEvent(new Event("input")); // so the box grows/scrolls as it would when typed into
  };
  S.micRec.onerror = e => {
    if (mac && !heard && (e.error === "audio-capture" || e.error === "aborted")) micMacRefused(); // it cannot record and recognise at once: Apple's words only from now on
    statusFn(e.error === "not-allowed" ? "Microphone permission denied — allow it in Safari settings."
                                       : "Dictation error: " + e.error);
    micStop();
  };
  S.micRec.onend = () => micStop(); // Safari ends recognition on silence
  btn.classList.add("active");
  btn.textContent = "■ Stop listening"; // the Ask sheet has a second ■ (stop reply): say which this is
  try { S.micRec.start(); mac = micMacBegin(textarea, t => micText(base, t, "", ai)); }
  catch (err) { statusFn("Dictation couldn't start (" + (err.message || err) + ") — tap 🎤 again"); micStop(true); } // never a listening button that isn't
}
export function setBeatPair(qid, sid, q) { // 2.75 → beat "2", sub ".75"
  q = snapBeat(q);
  const beat = Math.floor(q + 0.03);
  document.getElementById(qid).value = String(beat);
  document.getElementById(sid).value = String(Math.round((q - beat) * 4) / 4);
}
// A tick → the [bar, 16th-snapped beat] the fields show, in the frame the entry was
// filled in (S.edGrid: a capture's own beat, else the file's — to-do #44)
export function edBQ(t) {
  const g = S.edGrid, [b, q] = shownBQ(t, g), s = snapBeat(q);
  return g && s >= g.beatsPerBar + 1 ? [b + 1, 1] : [b, s];
}
// the span, loop target and pickup fields as they read now — S.edPre holds them
// as filled for S.editingNote; Save re-encodes only a pair that differs (review A5)
export function edReadPairs() {
  const v = id => document.getElementById(id).value;
  return {s: [v("nb1"), v("nq1"), v("ns1")].join(","), e: v("nb2") === "" ? "" : [v("nb2"), v("nq2"), v("ns2")].join(","),
          l: [v("nlb"), v("nlq"), v("nls")].join(","), p: v("npickup"), t: v("ntempo")};
}
export function getBeatPair(qid, sid) {
  return (+document.getElementById(qid).value || 1) + (+document.getElementById(sid).value || 0);
}
export function openEditor(note, presetType, opts) { // opts.atStart: a new note anchors at bar 1 beat 1, ignoring the cursor/selection
  if (LINK_SONGS) { setInfo("you're listening to " + linkRepoLabel(LINK_SONGS) + "'s song from a link — annotations are theirs; open your own copy to write"); return; }
  // docked, every way in (+ Note, a ☰ Notes row, a flag, the LCD) loads into
  // the docked window and never focuses a field (plan R11/R18; Josh #250)
  if (editorDocked()) { editorDockedOpen({kind: "open", note: note || null, presetType, opts}); return; }
  const type = editorFill(note, presetType, opts);
  editorRender();
  editor.classList.add("on");
  if (!note && S.rangeSel) setTimeout(() =>
    softFocus(document.getElementById(type === "chord" ? "nchordsym" : "ntext")), 50);
  // the text box gets focus only for a NEW text note, where typing is the
  // next thing — opening an existing one (any kind) must not raise the iPad
  // keyboard over half the screen (Josh, 2026-10-03); and only where focus
  // raises no keyboard unasked (softFocus, Josh #251)
  if (type === "note" && !note) softFocus(document.getElementById("ntext"));
  else if (type === "section" && !note) softFocus(document.getElementById("nsectlabel")); // a new section starts with its label (Josh #227)
  else if (type === "song" && !note) softFocus(document.getElementById("nsongtitle")); // a new song note starts with its title
  else if (document.activeElement && editor.contains(document.activeElement)) document.activeElement.blur();
}
// fills every field for `note` (or a new entry); never shows the window and
// never focuses a field — openEditor (floating) and the docked follow mode
// each decide that for themselves. Returns the type it filled.
export function editorFill(note, presetType, opts) {
  micStop(true);
  S.editingNote = note || null;
  S.edFollow.stack = null; // an ordinary entry unless editorLoad says it stacks (＋ Another chord here)
  S.edGrid = ownBeatGrid(); // held until Save: a note deleted meanwhile may re-find the grid (review A4)
  fillBarBeatSelects();
  const bt = barTicks();
  // a tapped note anchors a new note: tapping no longer moves the cursor
  // (DAW habit, 2026-09-29), and tap-a-note → + Note is how Josh annotates
  const at0 = opts && opts.atStart ? 0 : !note && S.selNote && S.song.tracks[S.selNote.ti] && S.song.tracks[S.selNote.ti].notes[S.selNote.ni] ? S.song.tracks[S.selNote.ti].notes[S.selNote.ni].t : S.playCursor;
  let [b1, q1] = edBQ(at0); // the pickup frame: a cursor before bar 1 prefills bar 0 (#1192); at tick 0 that is "the song start" for a key/meter/tempo (C3)
  let b2 = "", q2 = "";
  if (!note && S.rangeSel && !(opts && opts.atStart)) { // prefill the from/to fields from the ruler selection
    [b1, q1] = edBQ(S.rangeSel.a);
    if (S.rangeSel.b > S.rangeSel.a) { // the span's own end, to the 16th — a 16th-long chord stays a 16th (Josh #154)
      [b2, q2] = edBQ(S.rangeSel.b);
    }
  }
  const type = note ? (note.songnote ? "song" : note.chord ? "chord" : note.section ? "section"
                       : note.keydir !== undefined || note.keypartial ? "key"
                       : note.tsdir ? "timesig" : note.tempodir !== undefined ? "tempo" : note.chopdir ? "chop" : note.pickup !== undefined ? "pickup"
                       : note.loopTo !== undefined ? "loop" : "note")
             : presetType ? presetType // a group's + button pre-picks its type
             // a drag before + Note means "label this span" — as whichever of
             // section/chord was dragged last (chord runs stay in chord mode)
             // more than two bars is a section, not a chord (Josh, 2026-10-06, #160:
             // 22 bars opened as a chord); shorter spans keep the last-dragged type
             : S.rangeSel ? (S.rangeSel.b - S.rangeSel.a > 2 * barTicks() ? "section" : (localStorage.getItem("ff1roll-dragtype") || "section"))
             : "note";
  document.getElementById("ntype").value = type;
  if (S.ntypeGuess) clearTimeout(S.ntypeGuess.timer);
  S.ntypeGuess = null;
  S.ntypePicked = !!(note || presetType || S.rangeSel); // only a fresh plain + Note guesses from the words
  if (type === "tempo") {
    let usq = S.song.tempos[0].usq;
    for (const tp of S.song.tempos) { if (tp.tick <= at0) usq = tp.usq; else break; }
    // the music's bpm on a capture's own grid (the LCD's and ✦ Ask's); stored in the file's quarters.
    // An existing entry shows its stored number exactly with no own grid (112.5 stays 112.5),
    // 2 decimals on one; a new entry the current tempo, whole.
    const stored = note && note.tempodir !== undefined ? note.tempodir : null;
    document.getElementById("ntempo").value =
      stored === null ? String(Math.round(shownBpm(6e7 / usq, S.edGrid)))
      : S.edGrid ? String(+shownBpm(stored, S.edGrid).toFixed(2)) : String(stored);
  }
  if (type === "timesig" && note) {
    document.getElementById("ntsnum").value = String(note.tsdir[0]);
    document.getElementById("ntsden").value = String(note.tsdir[1]);
  }
  S.rebarArmed = false; // any editor open resets the two-tap warning
  if (type === "loop" && note) {
    const [lb, lq] = shownLoopBQ(note.loopTo, S.edGrid); // the ruler's bars on a capture's own beat; the pickup frame otherwise
    document.getElementById("nlb").value = String(lb);
    setBeatPair("nlq", "nls", lq);
  }
  if (note && S.edGrid && typeof note.start === "number") [b1, q1] = edBQ(note.start); // shown in the ruler's bars; Save keeps the stored anchor unless he changes it
  else if (note) { b1 = note.b1; q1 = note.q1; }
  document.getElementById("nb1").value = String(b1);
  setBeatPair("nq1", "ns1", q1);
  // the second row is where the span ENDS (Josh, 2026-10-06, #154/#156): the
  // file still stores "through" (to: [bar, beats-from-the-bar's-start]); only
  // this row shows and reads it as an end position, so every existing
  // annotation keeps its exact span and anything down to a 16th can be written
  if (note && hasEnd(note) && note.end !== null && note.end !== undefined) [b2, q2] = edBQ(note.end);
  else if (note) { b2 = ""; q2 = ""; }
  document.getElementById("nb2").value = b2 ? String(b2) : "";
  setBeatPair("nq2", "ns2", q2 || 1);
  if (type === "chop" && note) {
    // show the cut in DISPLAYED coordinates (start chop = the current bar 1),
    // overriding the raw-space b1/q1 the directive itself stores
    document.getElementById("nchopmode").value = note.chopdir;
    const dt = note.chopdir === "start" ? 0 : Math.max(0, (S.chopE !== null ? S.chopE : 0) - S.chopS);
    const [cb, cq] = edBQ(dt);
    document.getElementById("nb1").value = String(cb);
    setBeatPair("nq1", "ns1", cq);
  }
  if (type === "pickup") { // the length from the CURSOR he placed (Learning: never from the music); an existing entry shows its own
    const g = S.edGrid, unit = g ? g.beat : beatTicks(); // on a capture's own beat the length counts its beats
    const P = note ? (g ? +(note.pickup * beatTicks() / unit).toFixed(2) : note.pickup) : Math.round(Math.max(0, at0) / unit * 4) / 4;
    document.getElementById("npickup").value = String(P);
    pickupLiveLine();
  }
  document.getElementById("ntext").value =
    ["chord", "key", "tempo", "timesig", "loop", "section", "chop", "pickup", "song"].includes(type)
      ? (note && note.cnote || "")
      : note ? note.text : "";
  document.getElementById("nsectlabel").value = type === "section" && note ? note.text : "";
  document.getElementById("nsongtitle").value = type === "song" && note && note.songnote ? note.songnote.title : "";
  setEditorSongKind(note && note.songnote ? songNoteKind(note) : opts && opts.songKind || "general"); // opts.songKind: "+ question" opens a new one already marked
  setEditorTopic(note ? note.topic : opts && opts.topic); // opts.topic: the Analysis sheet's + pre-lights its prompt
  { const tb = document.getElementById("ntopicrow"); if (tb) tb.open = false; } // every entry opens folded; the summary names a pick (#1163)
  if (type === "chord") setChordWidget(note ? note.text : "", note && note.pedal === true);
  if (type === "chord") setRomanWidget(note ? note.roman : "", note && note.no5);
  if (type === "key" && note) {
    const nm = (note.text.match(/^key:\s*(\S+(?:\s+[a-z]+)?)/i) || [])[1] || "";
    if (note.keypartial) {
      document.getElementById("nkeysel").value = tonicOptionValue(note.keypartial);
      document.getElementById("nkeymode").value = ""; // tonic stored, mode pending
    } else {
      document.getElementById("nkeysel").value = tonicOptionValue((nm.match(/^([A-G][#b]?)/) || ["", "C"])[1]);
      document.getElementById("nkeymode").value = modeOfName(nm);
    }
  }
  document.getElementById("ndelete").style.display = note ? "" : "none";
  document.getElementById("nstatus").textContent = note && !note.added
    ? "Synced note — edits and deletes become permanent when you Sync." : "";
  applyEditorType();
  S.edPre = note ? edReadPairs() : null;
  if (!editorDocked()) { // floating: what the fields held at first, so closing knows whether something was typed (docked: editorLoad marks)
    S.edFollow.pending = null;
    S.edFollow.mode = S.rollnotesReadOnly ? "readonly" : note ? "editing" : "new";
    editorMark();
  }
  return type;
}
export function updateEditButtons() { // disabled = "this can't do anything right now"
  const locked = lockedAnnoSong(); // notes locked: Copy/Paste carry annotations only, so lassoed notes don't enable them
  const sel = S.song && !locked ? selEditItems().length : 0;
  const annos = S.song && S.lassoAnno ? lassoedAnnos().length : 0;
  const piece = !!(S.song && S.selClip && selClipObj()); // a selected audio piece splits too
  // #lockclip: the locked song's Undo/Redo/Copy/Paste, out in the footer only
  // while there is something for them to do (Lasso on, annotations copied, or an
  // annotation change to undo/redo — Josh #1149: a deleted chop had no way back;
  // native NotesViews clipOut) — the captures keep their bare footer otherwise
  // (no edit row there, 2026-08-15)
  const clipOut = locked && (S.lassoMode || S.annoClipboard.length > 0 || S.editUndo.length > 0 || S.editRedo.length > 0);
  const st = [!S.editUndo.length, !S.editRedo.length, !sel, locked ? !S.annoClipboard.length : !clipboardHas(), !(sel || annos), !(sel || piece), clipOut];
  const key = st.join("|");
  if (key === S.editBtnCache) return;
  S.editBtnCache = key;
  const lc = document.getElementById("lockclip");
  if (lc && lc.classList) lc.classList.toggle("on", clipOut);
  const set = (id, off) => { const b = document.getElementById(id); if (b) b.disabled = off; };
  set("undobtn", st[0]); set("emUndo", st[0]); set("nmUndo", st[0]); // nm* = the hold-still note menu (DAW F2), same states
  set("redobtn", st[1]); set("emRedo", st[1]); set("nmRedo", st[1]);
  set("splitbtn", st[5]); set("emSplit", st[5]); set("nmSplit", st[5]);
  for (const id of ["joinbtn", "emJoin", "movebtn", "emMove",
                    "divbtn", "emDivide", "trbtn", "emTranspose", "shapebtn", "emShape",
                    "quantbtn", "emQuantize", "nmQuant", "nmDup"]) set(id, st[2]);
  for (const id of ["copybtn", "emDup", "cutbtn", "emCut", "delbtn", "emDelete", "nmCopy", "nmCut", "nmDelete"]) set(id, st[4]); // these also act on lasso'd annotations, notes or not
  set("pastebtn", st[3]); set("emPaste", st[3]); set("emPasteTo", st[3]); set("nmPaste", st[3]);
}
updateEditButtons = prof("updateEditButtons", updateEditButtons); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()

export function setAnchorBQImpl(n, tick) { // start anchor from a tick, in the pickup frame (a tick before bar 1 is bar 0 — #1192 C5)
  const [b, q] = barBeatAt(Math.max(0, tick));
  n.b1 = b;
  n.q1 = snapBeat(q);
}
// The last tick at or before `tick` that an anchor can hold exactly: setAnchorBQImpl keeps a quarter of a beat, so a
// clip written at any other tick moves by up to half a 16th (mic record, review F1). Same frame, floored, not rounded.
export function anchorFloorTick(tick) {
  const t = Math.max(0, Math.floor(tick + 1e-6));
  const [b, q] = barBeatAt(t);
  const n = resolveNote({b1: b, q1: Math.floor((q - 1) / 0.25 + 1e-6) * 0.25 + 1, b2: null, q2: null});
  let at = Math.round(n.start);
  if (at > t) at = Math.max(0, at - Math.round(beatTicks() / 4)); // a float edge just under the line
  return at;
}
// the Pickup row's live line: where bar 1 would start, read in the CURRENT frame
export function pickupLiveLine() {
  const el = document.getElementById("npickupat"), P = +document.getElementById("npickup").value;
  if (!el) return;
  const g = S.edGrid;
  el.textContent = !(P > 0) ? "put the cursor on the first full bar's downbeat" : P > (g ? g.beatsPerBar : beatsPerBarDisp()) ? "a pickup is less than a bar"
    : "bar 1 starts at " + (g ? shownPosText(P * g.beat, g) : posText(P * beatTicks())) + (pickupBeats() ? " (now)" : "");
}
export function lassoedAnnosImpl() { return S.lassoAnno ? visibleNotes().filter(n => annoInLasso(n, S.lassoAnno)) : []; } // visibleNotes: the lasso acts only on what is shown (Learning hides ✦ AI estimates)

export function selPitched() { return S.multiSel.filter(s => !trackIsDrums(s.ti)); } // the lasso's notes a chord reading may use (#1164)
export function selFirstTicks(sel) { // pitch → tick of its earliest note (and "c"+pc for the pitch class): where a chord band may spell it (#1171)
  const out = {};
  for (const s of sel) {
    const n = S.song.tracks[s.ti].notes[s.ni];
    for (const k of [n.p, "c" + (n.p % 12)]) if (!(k in out) || n.t < out[k]) out[k] = n.t;
  }
  return out;
}
export function refreshSelInfo() { // one source of truth for the selection readout
  // 8va (footer v2, 2026-09-30): moved into ⋯ More → SELECTION READOUT as an
  // always-visible toggle (Josh's usage note: it's reached with no lasso
  // selection too, to set the sticky preference ahead of time) — no more
  // show/hide here, just its checked state, rendered every call.
  renderOctBtn();
  if (!S.multiSel.length) {
    document.getElementById("chordbtn").style.display = "none";
    setInfo("lasso: nothing selected");
    draw();
    return;
  }
  const tMin = Math.min(...S.multiSel.map(s => S.song.tracks[s.ti].notes[s.ni].t));
  S.multiSelSf = sfShownAt(Math.max(0, tMin));
  reflectSelVel();
  S.challengeSec = null;
  const cb = document.getElementById("chordbtn");
  if (S.multiSel.length === 1) {
    // one note lassoed = the tap's readout (pitch, place, length, velocity, track): the lasso's "C  (1 notes · vel 30)"
    // named no track, so Josh had to switch Lasso off and tap to learn which voice it was (#1134); one note is no chord
    setInfo(noteLabel(S.multiSel[0].ti, S.multiSel[0].ni));
    cb.style.display = "none";
    draw();
    return;
  }
  // drum hits name their drum and stay out of the chord (Josh #1164); pitched notes read as before
  const pitched = selPitched();
  const drumNames = [...new Set(S.multiSel.map(s => drumHitName(s.ti, S.song.tracks[s.ti].notes[s.ni].p)).filter(Boolean))];
  const pitches = [...new Set(pitched.map(s => S.song.tracks[s.ti].notes[s.ni].p))].sort((a, b) => a - b);
  const tickOf = selFirstTicks(pitched); // each pitch's earliest note: the chord band there spells it (#1171)
  // 8va off = chord-reading mode: pitch classes only, octave duplicates collapsed
  const names = (S.selOctaves
    ? pitches.map(p => pitchNameAt(p, tickOf[p], S.multiSelSf))
    : [...new Set(pitches.map(p => p % 12))].map(pc => spellPcAt(pc, tickOf["c" + pc], S.multiSelSf))).concat(drumNames);
  const vels = [...new Set(S.multiSel.map(s => S.song.tracks[s.ti].notes[s.ni].v))];
  const velTxt = vels.length === 1 ? " · vel " + vels[0] : ""; // uniform velocity is worth stating
  const trackTxt = " · " + lassoTrackNames(S.multiSel.map(s => s.ti)); // which voice(s) the notes belong to (#1134)
  if (pitches.length < 2) { // drums only, or one pitch over drums: no chord to read
    setInfo(names.join(" · ") + "  (" + S.multiSel.length + " notes" + velTxt + trackTxt + ")", names.join(", "));
    cb.style.display = "none";
  } else if (appMode() === "normal") {
    // Normal: the chord names itself (nameChord is pattern-matching, not a
    // ruling on Josh's music) — Chord? stays hidden, nothing to reveal
    const chordName = nameChord(pitches, S.multiSelSf);
    setInfo(names.join(" · ") + "  →  " + chordName + "  (" + S.multiSel.length + " notes" + velTxt + trackTxt + ")",
            names.join(", ") + " — " + chordName);
    cb.style.display = "none";
  } else {
    setInfo(names.join(" · ") + "  (" + S.multiSel.length + " notes" + velTxt + trackTxt + ")", names.join(", "));
    cb.textContent = "Chord?";
    cb.style.display = "";
  }
  draw();
}
// The track names a lasso spans, in track order, for the readout's tail: each name once, or a count once the
// names would crowd the status line (the status line is one row on the iPad; "voice1, voice2, voice3, voice4" would push the vel off it).
export const LASSO_TRACKS_CHARS = 28;
export function lassoTrackNames(tis) {
  const names = [...new Set(tis)].sort((a, b) => a - b).map(ti => S.song.tracks[ti].name || "tr" + (ti + 1));
  const joined = names.join(", ");
  return names.length > 1 && joined.length > LASSO_TRACKS_CHARS ? names.length + " tracks" : joined;
}
// 8va: octave numbers in the readout
export function renderOctBtn() { // ✓ = selOctaves on — same convention as renderViewMenu's checkmarks
  const ob = document.getElementById("octbtn");
  ob.textContent = (S.selOctaves ? "✓ " : "   ") + "8va  Show octave numbers (F#3 vs F#)";
  ob.classList.toggle("primary", S.selOctaves);
}

export function reflectSelVel() { // slider face shows the selection's velocity
  const items = selEditItems();
  if (!items.length) return;
  const v = items[0].n.v || 80;
  const sl = document.getElementById("velslider");
  if (sl) { sl.value = v; document.getElementById("velval").textContent = v; }
}

export function syncDurSeg() {
  if (typeof document.querySelectorAll !== "function") return; // vm harness
  const seg = document.getElementById("durseg"); // a custom grid outranks the chips: say so, always
  // (handoff 2026-09-12: a 4/bar grid left armed from another song read as
  // "everything moves in quarters" with nothing on screen to say why)
  seg.title = S.gridDiv ? "custom grid " + S.gridDiv + "/bar rules — pencil taps and moves use its cells (the grid chip to change or turn off)" : "";
  const gc = document.getElementById("gridchip");
  if (gc) { gc.style.display = S.gridDiv ? "" : "none"; const l = gc.querySelector(".lbl"); if (l) l.textContent = S.gridDiv || ""; gc.classList.toggle("active", !!S.gridDiv); gc.setAttribute("aria-pressed", String(!!S.gridDiv)); }
  for (const x of document.querySelectorAll("#durseg button")) {
    if (x.dataset.grid) continue;
    const on = !S.gridDiv && (x.dataset.nv ? +x.dataset.nv === S.pencilNV : parseFloat(x.dataset.mod) === S.pencilMod);
    x.classList.toggle("active", on);
    x.setAttribute("aria-pressed", String(on));
    x.style.opacity = S.gridDiv ? "0.45" : "";
  }
}

// The grid picks up the note you touch: a triplet note (triplet position or
// triplet length) moves on triplet steps, a straight one on 16ths — no trip
// to the chips to move either (Josh, 2026-09-12). Chips still override after.
export function gridFollowNote(n) {
  if (!n || S.gridDiv) return false; // a custom grid outranks all
  const q = S.song.ppq, onLine = (t, g) => Math.abs(t / g - Math.round(t / g)) < 1e-6;
  const trip = (onLine(n.t, q / 3) && !onLine(n.t, q / 4)) || isTripletDur(n.d / q);
  if (trip === isTripletDur(S.pencilDur)) return false;
  if (trip && S.tripletOffByHand) return false; // he turned T off: his choice holds (Terminal #352)
  if (trip) { S.pencilMod = 2 / 3; S.pencilNV = n.d / q >= 0.6 ? 4 : n.d / q >= 0.3 ? 8 : 16; }
  else { S.pencilMod = 1; S.pencilNV = 16; }
  S.pencilDur = (4 / S.pencilNV) * S.pencilMod;
  syncDurSeg();
  return true;
}

export function setLassoMode(on) { // S.lassoMode and the footer's Lasso button, as one — every switch of the mode goes through here
  S.lassoMode = !!on;
  const b = document.getElementById("lassobtn");
  if (b) { b.classList.toggle("active", S.lassoMode); b.setAttribute("aria-pressed", String(S.lassoMode)); }
}
// Voice menu "Select all notes" (#1140) and Ask select_track_notes: every live
// note of ONE track, exactly as a lasso drawn around them — the lasso's own
// selection state, so refreshSelInfo reads what a lasso reads (the pitch
// names, the count, the track; one note like a tap) and Lasso comes on, so the
// selection clears and grows the way a lasso's does. Any song: a locked
// capture too (lasso identifies notes there already). Writes nothing.
export function selectTrackNotes(ti) {
  const tr = S.song && S.song.tracks[ti];
  if (!tr || tr.kind === "audio") return 0;
  if (!S.lassoMode) setLassoMode(true);
  S.multiSel = []; S.multiSelKey = new Set(); S.selNote = null; S.lassoAnno = null; S.lassoRect = null; S.challengeSec = null;
  tr.notes.forEach((n, ni) => { if (!n.gone) { S.multiSel.push({ti, ni}); S.multiSelKey.add(ti + ":" + ni); } });
  refreshSelInfo();
  updateEditButtons();
  return S.multiSel.length;
}
export function selectAllNotes() { // ⌘A: every visible note (hidden tracks stay out — H means out of reach)
  if (!S.song) return 0;
  S.multiSel = [];
  S.song.tracks.forEach((tr, ti) => { if (!trackShown(ti) || tr.kind === "audio") return; tr.notes.forEach((n, ni) => { if (!n.gone) S.multiSel.push({ti, ni}); }); });
  S.multiSelKey = new Set(S.multiSel.map(({ti, ni}) => ti + ":" + ni));
  S.selNote = null; S.lassoAnno = null;
  if (typeof refreshSelInfo === "function") refreshSelInfo();
  draw();
  return S.multiSel.length;
}
export function invertEdit(u) { // the entry that would undo an applyU(u), captured NOW
  if (u.kind === "group") return {kind: "group", entries: u.entries.map(invertEdit).reverse(), ...(u.what ? {what: u.what} : {})}; // its label rides along (askUndoDescribe)
  if (u.kind === "trackRemove") return {kind: "trackInsert", ti: u.ti, track: S.song.tracks[u.ti],
    raw: S.song.rawNotes ? S.song.rawNotes[u.ti] : null, state: S.trackState[u.ti]};
  if (u.kind === "trackInsert") return {kind: "trackRemove", ti: u.ti};
  if (u.kind === "trackReorder") return {kind: "trackReorder", tracks: S.song.tracks.slice(), trackState: S.trackState.slice(), // current state, like anno/mod
    trackGains: S.trackGains.slice(), trackPanners: S.trackPanners.slice(), rawNotes: S.song.rawNotes ? S.song.rawNotes.slice() : null,
    selTrack: S.selTrack, selNote: S.selNote ? {ti: S.selNote.ti, ni: S.selNote.ni} : null, selClip: S.selClip ? {ti: S.selClip.ti, ci: S.selClip.ci} : null};
  if (u.kind === "mod") return {kind: "mod", items: u.items.map(it => {
    const {ti, ni} = it, n = S.song.tracks[ti] && S.song.tracks[ti].notes[ni];
    if (!n) return {...it}; // outside the current chop window (remapNoteRefs): nothing to snapshot, the entry rides along
    const o = {ti, ni, ...(it.ri !== undefined ? {ri: it.ri} : {}), t: n.t, d: n.d, p: n.p, v: n.v};
    if (u.items.some(x => "env" in x)) Object.assign(o, shapeSnap(n)); // a shape edit's redo restores the shape too
    return o;
  })};
  if (u.kind === "addBatch") return {kind: "eraseBatch", items: u.items};
  if (u.kind === "eraseBatch") return {kind: "addBatch", items: u.items};
  if (u.kind === "anno") return Object.assign({}, u, {json: annoSnapshot()}); // current state, like mod — its what/at label rides along
  return {ti: u.ti, ni: u.ni, ...(u.ri !== undefined ? {ri: u.ri} : {}), kind: u.kind === "add" ? "erase" : "add"}; // ri: the note a chop re-carve remaps to
}
export function editRedoPop() {
  countUsage("edit.redo");
  const r = S.editRedo.pop();
  if (!r || !S.song) return;
  S.editUndo.push(invertEdit(r)); // plain push: redo must not clear its own stack
  S.safetyQuiet = true; try { applyEditEntry(r); } finally { S.safetyQuiet = false; } // undo takes it back: no safety Version
  scheduleUndoSave();
  revealEdit(r, "redid");
  if (r.kind === "anno") editorAfterUndo();
}
export function editUndoPop() {
  countUsage("edit.undo");
  const u = S.editUndo.pop();
  if (!u || !S.song) return;
  S.editRedo.push(invertEdit(u));
  S.safetyQuiet = true; try { applyEditEntry(u); } finally { S.safetyQuiet = false; } // redo takes it back: no safety Version
  scheduleUndoSave();
  revealEdit(u, "undid");
  if (u.kind === "anno") editorAfterUndo();
}
// An annotation undo step names what it holds and where (Josh, Terminal #247:
// undoing "a few times" must never silently take a text note he can't see).
export function annoLabel(n) {
  const sb = shownBars(n); // the ruler's bars (to-do #44)
  const bars = n.songnote || n.pickup !== undefined ? "" : " · bar " + sb.b1 + (sb.b2 !== null && sb.b2 !== sb.b1 ? "–" + sb.b2 : "");
  const word = n.songnote ? "song note \u201c" + n.songnote.title + "\u201d"
    : n.chord ? "chord " + n.text : n.section ? "section " + n.text
    : n.tempodir !== undefined ? shownTempoText(n) // the music's bpm, as the LCD says it
    : n.keydir !== undefined || n.keypartial || n.tsdir || n.chopdir || n.pickup !== undefined || /^loop:/.test(n.text || "") ? n.text
    : "note \u201c" + String(n.text || "").split("\n")[0].slice(0, 30) + "\u201d";
  return word + bars;
}
export function annoUndoEntry(before, n, how) { // how: saved | edited | deleted | resized
  const e = {kind: "anno", json: before};
  if (!n) return e;
  e.what = how === "deleted" ? "deleted " + annoLabel(n) : annoLabel(n) + " (" + how + ")";
  if (!n.songnote && typeof n.start === "number") e.at = {a: n.start, b: typeof n.end === "number" && n.end > n.start ? n.end : n.start + beatTicks()};
  return e;
}
// after an undo/redo: the status line says what changed, an off-screen
// change scrolls into view, and an annotation's span flashes in the ruler
export function revealEdit(e, verb) {
  if (!e || !S.song) return;
  setInfo(verb + ": " + askUndoDescribe(e, verb === "redid"));
  let at = e.kind === "anno" ? e.at || null : null;
  if (!at && e.kind !== "anno") {
    const ticks = [], walk = v => {
      if (!v) return;
      if (v.kind === "group") { (v.entries || []).forEach(walk); return; }
      for (const it of v.items || [v]) { const nn = S.song.tracks[it.ti] && S.song.tracks[it.ti].notes[it.ni]; if (nn) ticks.push(nn.t); }
    };
    walk(e);
    if (ticks.length) at = {a: Math.min(...ticks), b: Math.max(...ticks)};
  }
  if (!at) return;
  if (S.viewMode !== "score") {
    const x = at.a * pxPerTick(), W = ((canvas && canvas.clientWidth) || 800) - (S.RULER_W || 0);
    if (x < S.view.x || x > S.view.x + W) { S.view.x = Math.max(0, x - W * 0.3); S.followFree = true; clampView(); }
  }
  if (e.kind === "anno") {
    S.annoFlash = {a: at.a, b: at.b, until: Date.now() + 1200};
    setTimeout(() => { S.annoFlash = null; draw(); }, 1250);
  }
  draw();
}
export function applyEditEntry(u) {
  const setGone = (ti, ni, gone) => {
    const nn = S.song.tracks[ti] && S.song.tracks[ti].notes[ni];
    if (!nn) return;
    nn.gone = gone;
    if (S.song.rawNotes && nn.ri !== undefined && S.song.rawNotes[ti][nn.ri]) S.song.rawNotes[ti][nn.ri].gone = gone;
  };
  const applyU = v => {
    if (v.kind === "group") { for (let i = v.entries.length - 1; i >= 0; i--) applyU(v.entries[i]); }
    else if (v.kind === "mod") { // restore each note's prior time/duration/pitch
      for (const it of v.items) {
        const nn = S.song.tracks[it.ti] && S.song.tracks[it.ti].notes[it.ni];
        if (!nn) continue;
        nn.t = it.t; nn.d = it.d; nn.p = it.p;
        if (it.v !== undefined) nn.v = it.v;
        const rn = S.song.rawNotes && nn.ri !== undefined && S.song.rawNotes[it.ti][nn.ri];
        if ("env" in it) { shapeRestore(nn, it); if (rn) shapeRestore(rn, it); } // a shape edit's snapshot (src/model/noteshape.js)
        if (rn) { rn.t = it.t + S.chopS; rn.d = it.d; rn.p = it.p; if (it.v !== undefined) rn.v = it.v; }
      }
    } else if (v.kind === "anno") { // restore the whole annotation layer
      const was = S.rollnotes.filter(n => !n.added).map(n => fileIdentity(n)); // in the tombstones' frame (the file's), read before the restore changes memory's
      annoRestore(v.json);
      finalizeNotes();
      saveLocalNotes();
      pruneTombstones(was);
      if (mixerIsOpen()) renderMixer(); // a fader, pan or effect slider shows the value it went back to
      if (S.viewMode === "score") buildScoreModel();
    } else if (v.kind === "trackInsert") { // put a deleted track back where it was
      S.song.tracks.splice(v.ti, 0, v.track);
      if (S.song.rawNotes) S.song.rawNotes.splice(v.ti, 0, v.raw || []);
      S.trackState.splice(v.ti, 0, v.state || {muted: false, solo: false});
      S.selTrack = v.ti;
      S.multiSel = []; S.multiSelKey = new Set(); S.selNote = null;
      renderTrackbar(); updateTrackGains();
    } else if (v.kind === "trackRemove") {
      S.song.tracks.splice(v.ti, 1);
      if (S.song.rawNotes) S.song.rawNotes.splice(v.ti, 1);
      S.trackState.splice(v.ti, 1);
      S.selTrack = Math.max(0, Math.min(S.selTrack, S.song.tracks.length - 1));
      S.multiSel = []; S.multiSelKey = new Set(); S.selNote = null;
      renderTrackbar(); updateTrackGains();
    } else if (v.kind === "trackReorder") { // Mixer drag reorder: a full snapshot restore, not a re-derived move — see reorderTrack()
      S.song.tracks = v.tracks.slice();
      S.trackState = v.trackState.slice();
      S.trackGains = v.trackGains.slice();
      S.trackPanners = v.trackPanners.slice();
      if (v.rawNotes) S.song.rawNotes = v.rawNotes.slice();
      S.selTrack = v.selTrack;
      S.selNote = v.selNote ? {ti: v.selNote.ti, ni: v.selNote.ni} : null;
      S.selClip = v.selClip ? {ti: v.selClip.ti, ci: v.selClip.ci} : null;
      S.multiSel = []; S.multiSelKey = new Set();
      saveDraft(); // the track order is draft-only state; saveEdits() below drafts only compositions and local songs
      renderTrackbar(); renderMixer(); updateTrackGains();
    } else if (v.kind === "addBatch") { for (const it of v.items) setGone(it.ti, it.ni, true); }
    else if (v.kind === "eraseBatch") { for (const it of v.items) setGone(it.ti, it.ni, false); }
    else setGone(v.ti, v.ni, v.kind === "add"); // undo an add = remove it; undo an erase = restore it
  };
  S.editInFlight = u; // an anno entry can re-carve (a chop: undone) while a group's note entries are still to come
  try { applyU(u); } finally { S.editInFlight = null; }
  saveEdits();
  computeSongEnd();
  if (S.viewMode === "score") buildScoreModel();
  draw();
}

// Save/Delete around their bodies: ONE undo step each, for every annotation
// type (R10, docs/plans/2026-10-07-docked-annotation-window.md). A refused
// Save (empty symbol, the re-bar warning's first tap) writes nothing — the
// annotation it had already lifted out for replacement goes back.
export function editorSaveRun(body) {
  if (S.rollnotesReadOnly) { body(); return null; } // the body says why
  const before = annoSnapshot(), retired = S.editingNote, idx = retired ? S.rollnotes.indexOf(retired) : -1, type = editorType();
  let made, failed = null;
  const st = document.getElementById("nstatus"), stWas = st.textContent;
  S.edFollow.busy = true; // finalizeNotes runs mid-save: the follow hook must not read the half-written layer
  try { made = body(); }
  catch (err) { failed = err; made = null; } // escaping the click left NOTHING on screen or in the log Ask reads (Josh's loop Save, 2026-10-12)
  finally { S.edFollow.busy = false; }
  if (failed) {
    console.error(failed);
    annoRestore(before); // a body can throw after it has already filtered the layer (the loop branch drops the old loop first)
    pruneTombstones(); finalizeNotes(); saveLocalNotes();
    const why = "annotation Save failed: " + (failed && failed.message || String(failed));
    st.textContent = why;
    S.edFollow.msg = why;
    editorRender();
    setInfo(why);
    draw();
    return null;
  }
  if (!made && st.textContent && st.textContent !== stWas) setInfo("annotation not saved: " + st.textContent); // a refusal reaches the status log too
  if (!made) {
    if (retired && idx >= 0 && !S.rollnotes.includes(retired)) { S.rollnotes.splice(Math.min(idx, S.rollnotes.length), 0, retired); pruneTombstones(); finalizeNotes(); saveLocalNotes(); }
    return null;
  }
  pushUndo(annoUndoEntry(before, made, retired ? "edited" : "saved"));
  S.editingNote = null;
  if (editorDocked()) { // R5: the window stays, the span stays, the next drag replaces it
    const f = S.edFollow, next = f.pending;
    f.lastSaved = type; f.prePick = null;
    const msg = "Saved " + editorShortLabel(made);
    f.sig = editorSelSig();
    if (next && next.kind === "close") { editorLoad({kind: "none"}, msg); wmCloseWindow(editor); }
    else editorLoad(next || {kind: "none"}, msg);
  } else {
    S.rangeSel = null;
    editor.classList.remove("on");
  }
  updateEditButtons();
  draw();
  return made;
}
export function editorDeleteRun(body) {
  if (S.rollnotesReadOnly) { body(); return null; }
  const before = annoSnapshot();
  let gone;
  S.edFollow.busy = true;
  try { gone = body(); } finally { S.edFollow.busy = false; }
  if (!gone) return null;
  pushUndo(annoUndoEntry(before, gone, "deleted"));
  S.editingNote = null;
  if (editorDocked()) { S.edFollow.sig = editorSelSig(); editorLoad({kind: "none"}, "Deleted " + editorShortLabel(gone)); } // R9
  else editor.classList.remove("on");
  updateEditButtons();
  draw();
  return gone;
}
// ---- docked follow mode (docs/plans/2026-10-07-docked-annotation-window.md).
// Docked, the window follows the ruler selection and band taps; floating, it
// stays the pop-up it always was, but asks before typed words go (editorFill marks them). State lives on S.edFollow: mode is idle |
// new | editing | several | readonly; base/baseSpan are the fields as loaded
// (unsaved = they differ); sig is the selection last acted on; pending is the
// selection held behind the "Unsaved … Save · Discard" strip.
export const ED_FIELD_IDS = ["ntext", "nsectlabel", "nchordsym", "nchordbass", "nkeysel", "nkeymode", "ntempo",
  "ntsnum", "ntsden", "nlb", "nlq", "nls", "nchopmode", "nsongtitle", "nroman"];
export const ED_SPAN_IDS = ["nb1", "nq1", "ns1", "nb2", "nq2", "ns2"];
export function editorDocked() { return !!(editor && editor.classList && editor.classList.contains("docked")); }
export function editorFollowing() {
  if (!editorDocked()) return false;
  if (editor.classList.contains("on")) return true;
  const w = wmWhereIs(S.wm, "noteeditor"); // a background tab of a side group follows unseen — a span tap never brings it forward
  return !!(w && w.dock !== "bottom" && S.wm[w.dock] && S.wm[w.dock].ids.length > 1);
}
export function editorFieldsKey(withType) {
  return JSON.stringify([withType ? editorType() : "", ED_FIELD_IDS.map(id => String(document.getElementById(id).value).trim()), editorSongKind(), editorTopic(), chordSel, document.getElementById("nno5").classList.contains("active")]);
}
export function editorSpanKey() { return ED_SPAN_IDS.map(id => document.getElementById(id).value).join(","); }
export function editorMark() { S.edFollow.base = editorFieldsKey(S.edFollow.mode === "editing"); S.edFollow.baseSpan = editorSpanKey(); }
export function editorDirty() {
  const f = S.edFollow;
  if (f.mode !== "new" && f.mode !== "editing") return false;
  return editorFieldsKey(f.mode === "editing") !== f.base || editorSpanKey() !== f.baseSpan;
}
export function editorSelSig() {
  const r = S.rangeSel, L = S.lassoAnno;
  return (r ? r.a + "-" + r.b : "") + "|" + (L ? [L.t0, L.t1, L.y0, L.y1].join(",") : "");
}
// the type a NEW entry over a..b gets: a chip picked first, else the last
// type saved (a peek at a section doesn't flip a chord run); the #160
// "over two bars is a section" rule only when the last Save wasn't a chord
export function editorNewType(a, b) {
  const f = S.edFollow;
  if (f.prePick) return f.prePick;
  if (f.lastSaved !== "chord" && b - a > 2 * barTicks()) return "section";
  if (f.lastSaved === "chord" || f.lastSaved === "section") return f.lastSaved;
  return localStorage.getItem("ff1roll-dragtype") || "section";
}
export function editorShortLabel(n) { // "G7 · bar 13–14": a band's own text, anything else its full label
  return n.chord || n.section ? n.text + annoLabel(n).slice(annoLabel(n).lastIndexOf(" · bar")) : annoLabel(n);
}
export function editorDraftLabel() { // what the strip names: the draft as the fields hold it now
  const t = editorType(), v = id => document.getElementById(id).value.trim();
  const what = t === "chord" ? v("nchordsym") || "chord" : t === "section" ? v("nsectlabel") || "section"
    : t === "note" ? "note \u201c" + (v("ntext").length > 24 ? v("ntext").slice(0, 23).trimEnd() + "…" : v("ntext")) + "\u201d" : (NTYPE_CHIPS.find(c => c[0] === t) || [t, t])[1];
  const b1 = +document.getElementById("nb1").value || 1, b2 = +document.getElementById("nb2").value;
  const through = b2 ? (getBeatPair("nq2", "ns2") === 1 ? b2 - 1 : b2) : b1;
  return what + (through > b1 ? " (bars " + b1 + " through " + through : " (bar " + b1) + ")";
}
// R1–R4: what the selection asks for. useLasso: the lasso is what moved.
export function editorSelTarget(useLasso) {
  if (useLasso) {
    if (!S.lassoAnno) return null; // a lasso cleared by tapping notes changes nothing (R14)
    const hits = lassoedAnnos().filter(n => !n.songnote).sort((x, y) => x.start - y.start);
    if (!hits.length) return null;
    return hits.length === 1 ? {kind: "anno", n: hits[0]} : {kind: "several", list: hits, a: null, b: null, type: null};
  }
  const r = S.rangeSel;
  if (!r || !(r.b > r.a)) return {kind: "none"};
  const type = editorNewType(r.a, r.b), q = beatTicks(), endOf = n => typeof n.end === "number" ? n.end : n.start;
  const hits = visibleNotes().filter(n => n[type] && n.start < r.b && endOf(n) > r.a).sort((x, y) => x.start - y.start); // visibleNotes: his own only in Learning
  if (!hits.length) return {kind: "empty", a: r.a, b: r.b, type};
  if (type === "section") { // sections nest: only a match loads one; a span inside them all is a new subsection (Josh #1146)
    const m = hits.find(n => Math.abs(n.start - r.a) <= q && Math.abs(endOf(n) - r.b) <= q);
    if (m) return {kind: "anno", n: m};
    if (hits.every(n => n.start <= r.a && endOf(n) >= r.b)) return {kind: "empty", a: r.a, b: r.b, type};
  } else if (hits.length === 1) {
    const n = hits[0], e = endOf(n);
    if ((Math.abs(n.start - r.a) <= q && Math.abs(e - r.b) <= q) || (r.a >= n.start && r.b <= e)) return {kind: "anno", n};
  }
  return {kind: "several", list: hits, a: r.a, b: r.b, type};
}
// the one hook every selection writer reaches (endPointer, Esc, the Ruler
// highlight switch, Ask's select, undo/redo, a song's notes landing)
export function editorFollowSelection(force) {
  if (!S.song || !editorFollowing() || S.edFollow.busy) return;
  const f = S.edFollow, sig = editorSelSig(), was = f.sig === null ? null : f.sig.split("|");
  editorTrackEdited();
  if (!force && sig === f.sig) return;
  const now = sig.split("|"), rangeMoved = force || !was || was[0] !== now[0], lassoMoved = !was || was[1] !== now[1];
  f.sig = sig;
  // the lasso decides when it is what moved (a cleared lasso changes nothing);
  // otherwise the ruler span does
  const t = editorSelTarget(!rangeMoved || (lassoMoved && !!S.lassoAnno && !S.rangeSel));
  if (t) editorApply(t);
}
export function editorFollowBand(n) { // a single tap on a band loads it, highlight switch on or off (R1, R13)
  if (!editorFollowing()) return;
  S.edFollow.sig = editorSelSig();
  editorApply({kind: "anno", n});
}
export function editorApply(t) { // R6/R7: unsaved work is never dropped by a selection move
  const f = S.edFollow;
  if (editorDirty()) {
    if (t.kind === "none") return; // the span went away: the draft stays
    if (t.kind === "anno" && t.n === S.editingNote) return;
    if (f.mode === "new" && t.kind === "empty" && !f.pending) { editorSetSpan(t.a, t.b); f.baseSpan = editorSpanKey(); return; } // fixing a new entry's span: the draft follows it
    f.pending = t;
    editorRender();
    editorStripFlash();
    return;
  }
  editorLoad(t);
}
export function editorStripFlash() { // a tap held behind the strip must visibly land somewhere (Josh #258: "clicking … not working")
  const el = document.getElementById("nunsaved");
  if (!el || !el.classList) return;
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
  if (!editorDocked() && typeof el.scrollIntoView === "function") el.scrollIntoView({block: "center"}); // a phone's sheet may be scrolled past it
}
export function editorSetSpan(a, b) { // from/end rows from ticks, to the 16th
  const [ab, aq] = edBQ(a);
  document.getElementById("nb1").value = String(ab);
  setBeatPair("nq1", "ns1", aq);
  if (b > a) { const [bb, bq] = edBQ(b); document.getElementById("nb2").value = String(bb); setBeatPair("nq2", "ns2", bq); }
}
export function editorTrackEdited() { // edge case 6: dragging the loaded band's edge moves its from/end live, no strip
  const f = S.edFollow, n = S.editingNote;
  if (f.mode !== "editing" || !n || !S.rollnotes.includes(n) || !(n.chord || n.section)) return;
  const k = n.start + ":" + n.end;
  if (k === f.noteSpan) return;
  f.noteSpan = k;
  const clean = !editorDirty();
  editorSetSpan(n.start, n.end);
  S.edPre = edReadPairs(); // the band's own new span: still untouched by him
  if (clean) f.baseSpan = editorSpanKey();
}
export function editorLoad(t, msg) {
  const f = S.edFollow, ro = !!(S.rollnotesReadOnly || LINK_SONGS);
  f.pending = null;
  micStop(true); // a late dictation result must not land in the next entry (edge case 11)
  if (t.kind === "anno" || (t.kind === "open" && t.note)) {
    const n = t.kind === "anno" ? t.n : t.note;
    editorFill(n, undefined, t.opts);
    f.mode = ro ? "readonly" : "editing";
    f.ident = noteIdentity(n);
    f.noteSpan = n.start + ":" + n.end;
  } else if (t.kind === "empty" || t.kind === "open") {
    editorFill(null, t.kind === "empty" ? t.type : t.presetType, t.opts);
    if (t.kind === "empty" && t.stack && t.stack.length) { // ＋ Another chord here: the SAME span as the chord(s) it stacks over, to the tick, so Save finds them by identical span
      editorSetSpan(t.stack[0].start, t.stack[0].end);
      f.stack = t.stack;
    }
    f.mode = ro ? "readonly" : "new";
    f.ident = null;
  } else { // none / several: blank fields, Save off
    editorFill(null, editorNewType(0, 0));
    S.editingNote = null;
    f.mode = t.kind === "several" ? "several" : "idle";
    f.ident = null;
  }
  f.list = t.kind === "several" ? t.list : [];
  f.listSpan = t.kind === "several" && t.a !== null ? {a: t.a, b: t.b, type: t.type} : null;
  f.msg = msg || "";
  f.songKey = S.songKey;
  editorMark();
  if (document.activeElement && editor.contains(document.activeElement) && typeof document.activeElement.blur === "function") document.activeElement.blur(); // R11: a keyboard up for the last entry goes down
  editorRender();
}
export function editorPick(n) { // a row of the Several list: load it
  S.edFollow.sig = editorSelSig();
  editorLoad({kind: "anno", n});
  draw();
}
export function editorRender() {
  const f = S.edFollow, docked = editorDocked();
  setControl("ncancel", {label: docked ? "Clear" : "Cancel"});
  const box = document.getElementById("nfollow"), save = document.getElementById("nsave"), del = document.getElementById("ndelete");
  editor.classList.toggle("edidle", docked && (f.mode === "idle" || f.mode === "several"));
  editor.classList.toggle("edro", docked && f.mode === "readonly");
  document.getElementById("nunsaved").style.display = f.pending ? "" : "none";
  if (f.pending) document.getElementById("nunsavedtxt").textContent = "Unsaved " + editorDraftLabel() + (f.pending.kind === "close" ? ". Save or Discard to close" : ". Save or Discard, then tap again");
  box.style.display = docked || f.pending ? "" : "none";
  for (const id of ["nfollowmsg", "nseveral"]) document.getElementById(id).style.display = docked ? "" : "none";
  if (!docked) { save.disabled = false; del.disabled = false; return; } // floating: the strip alone
  save.disabled = !(f.mode === "new" || f.mode === "editing");
  del.disabled = f.mode === "readonly";
  const kinds = f.list.length && f.list.every(n => n.chord) ? "chords" : f.list.length && f.list.every(n => n.section) ? "sections" : "annotations";
  document.getElementById("nfollowmsg").textContent =
    f.mode === "idle" ? (f.msg ? f.msg + ". " : "") + "Select bars in the ruler, or tap a chord or section."
    : f.mode === "several" ? f.list.length + " " + kinds + " in this span — tap one in the ruler to edit it" // one row, never a line per band (Josh #257: "way too huge")
    : f.mode === "readonly" ? (LINK_SONGS ? "Someone else's song: annotations are theirs — open your own copy to write." : S.rollnotesLockReason || ROLLNOTES_LOCK_MSG)
    : f.msg;
  const list = document.getElementById("nseveral");
  list.textContent = "";
  const stackBase = editorStackBase();
  list.style.display = f.mode === "several" || stackBase ? "flex" : "none";
  if (stackBase && !S.rollnotesReadOnly) { // ＋ Another chord here (#1159–#1162): a second chord over the SAME span, beside the first — never in its place
    const b = document.createElement("button"), base = stackBase;
    b.type = "button"; b.id = "nstack"; b.textContent = "＋ Another chord here";
    b.addEventListener("click", () => editorLoad({kind: "empty", a: base[0].start, b: base[0].end, type: "chord", stack: base},
      "Another chord over " + annoLabel(base[0]).slice(annoLabel(base[0]).lastIndexOf(" · bar") + 3) + " · stacks on " + base.map(n => n.text).join(", "))); // "Another chord over bar 5 · stacks on C"
    list.appendChild(b);
  } else if (f.mode === "several") {
    if (f.listSpan && !S.rollnotesReadOnly) { // R3: never automatic — saving it makes overlapping bands
      const b = document.createElement("button"), sp = f.listSpan;
      b.type = "button"; b.textContent = "New " + (NTYPE_CHIPS.find(c => c[0] === sp.type) || [sp.type, sp.type])[1].toLowerCase() + " here";
      b.addEventListener("click", () => editorLoad({kind: "empty", a: sp.a, b: sp.b, type: sp.type}));
      list.appendChild(b);
    }
  }
}
// The chord(s) "＋ Another chord here" would stack over, or null when the
// button has no place: (1) editing a chord whose span IS the ruler selection
// (within a beat, as editorSelTarget matches); (2) several, when any hit sits
// on the selection's span — then it stands IN for "New chord here", which
// would save a layer-0 chord and silently replace the base one (review fix 2).
// The base is every visible chord on that exact span, so the new layer lands
// above all of them.
export function editorStackBase() {
  const f = S.edFollow, r = S.rangeSel;
  if (!S.song || !r || !(r.b > r.a) || LINK_SONGS) return null;
  const q = beatTicks(), endOf = n => typeof n.end === "number" ? n.end : n.start;
  const onSel = n => Math.abs(n.start - r.a) <= q && Math.abs(endOf(n) - r.b) <= q;
  let seed = null;
  if (f.mode === "editing" && S.editingNote && S.editingNote.chord && S.rollnotes.includes(S.editingNote) && onSel(S.editingNote)) seed = S.editingNote;
  else if (f.mode === "several" && f.listSpan && f.listSpan.type === "chord") seed = f.list.find(n => n.chord && onSel(n)) || null;
  if (!seed) return null;
  return visibleNotes().filter(n => n.chord && !n.section && n.start === seed.start && endOf(n) === endOf(seed));
}
export function editorStripDiscard() {
  const t = S.edFollow.pending || {kind: "none"};
  if (t.kind === "close") { editorLoad({kind: "none"}); wmCloseWindow(editor); return; }
  editorLoad(t);
}
export function editorClear() { // docked Cancel reads Clear (R8): drop the draft, back to what the selection says
  S.edFollow.sig = editorSelSig();
  editorLoad(editorSelTarget(false) || {kind: "none"});
}
export function editorDockedOpen(t) { // R18: + Note, a list row, a flag — into the docked window, never a second copy
  const f = S.edFollow, wasOn = editor.classList.contains("on");
  editor.classList.add("on");
  if (wasOn && editorDirty() && !(t.note && t.note === S.editingNote)) { f.pending = t; editorRender(); editorStripFlash(); return; }
  f.sig = editorSelSig();
  editorLoad(t);
}
export function editorCloseGuard() { // S.wmCloseGuards.noteeditor: closing with unsaved changes asks first, inline (R8); floating: ✕, Cancel, Esc and a tap beside it
  if (!editorDirty()) return true;
  S.edFollow.pending = {kind: "close"};
  editorRender();
  editorStripFlash();
  return false;
}
export function editorAfterUndo() { // R10: after an undo/redo, a docked window re-reads the selection
  if (!editorFollowing() || editorDirty()) return;
  S.edFollow.sig = editorSelSig();
  const t = editorSelTarget(false);
  if (t) editorLoad(t);
}
export function editorBeforeSongChange() { // R16: a chord belongs to its song's bars — an unsaved one is dropped, and said so
  const f = S.edFollow;
  if (!editorFollowing()) return;
  f.dropped = editorDirty() ? "Unsaved " + editorDraftLabel() + " on " + songTitleOf(S.songKey) + " was dropped" : "";
  f.pending = null;
  f.mode = "idle";
  S.editingNote = null;
}
// Review C7: is the frame the open entry was filled in still the ruler on screen?
export function edRulerMoved() { return gridStamp(S.edGrid || null) !== gridStamp(ownBeatGrid() || null); }
// …and when it is not, a clean editor refills from the new ruler (a typed one keeps his
// numbers; its Save refuses once, above). finalizeNotes' tail reaches this after a mode switch.
export function editorRulerFollow() {
  if (!S.song || !editor || !editor.classList || !editor.classList.contains("on") || !edRulerMoved()) return;
  const f = S.edFollow, n = S.editingNote, pre = S.edPre;
  const now = edReadPairs(), clean = editorDocked() ? !editorDirty() : !pre || (now.s === pre.s && now.e === pre.e && now.l === pre.l && now.p === pre.p);
  if (!clean) return;
  if (n && S.rollnotes.includes(n)) {
    if (editorDocked() && (f.mode === "editing" || f.mode === "readonly")) editorLoad({kind: "anno", n});
    else editorFill(n);
  } else if (!n && !editorDocked()) editorFill(null, editorType());
  else S.edGrid = ownBeatGrid();
}
export function editorAfterNotesChange() { // finalizeNotes' tail
  editorRulerFollow();
  const f = S.edFollow;
  if (f.busy || !S.song || !editorFollowing()) return;
  if (f.songKey !== S.songKey) { // a new song's notes have landed: read its restored span
    const msg = f.dropped;
    f.dropped = "";
    f.sig = editorSelSig();
    const t = editorSelTarget(false);
    editorLoad(t || {kind: "none"}, msg);
    return;
  }
  if (f.mode === "editing" && S.editingNote && !S.rollnotes.includes(S.editingNote)) { // undo/Ask replaced or removed it: never a ghost
    const again = f.ident && S.rollnotes.find(n => noteIdentity(n) === f.ident);
    if (again && editorDirty()) { S.editingNote = again; return; }
    f.sig = editorSelSig();
    editorLoad(again ? {kind: "anno", n: again} : editorSelTarget(false) || {kind: "none"});
    return;
  }
  editorTrackEdited();
}
export function editorDockChanged() { // wmLayoutAll's tail: docking or floating the window switches its mode in place
  const d = editorDocked(), f = S.edFollow;
  if (d === f.wasDocked) return;
  f.wasDocked = d;
  if (d) {
    f.pending = null;
    f.songKey = S.songKey;
    f.sig = editorSelSig();
    f.mode = !editor.classList.contains("on") ? "idle" : S.editingNote ? (S.rollnotesReadOnly ? "readonly" : "editing") : "new";
    if (S.editingNote) { f.ident = noteIdentity(S.editingNote); f.noteSpan = S.editingNote.start + ":" + S.editingNote.end; }
    if (f.mode === "idle") editorMark(); // an open one keeps its marks: words typed while it floated are still unsaved
  } else if (editor.classList.contains("on") && (f.mode === "idle" || f.mode === "several")) { // floating has no Idle: blank fields are a new entry
    f.mode = "new";
    f.list = []; f.listSpan = null;
    editorMark();
  }
  editorRender();
}
export function editorRelaunchOpen() { // S.wmOpeners.noteeditor (R17): only a DOCKED one returns, Idle, nothing focused
  if (!wmWhereIs(S.wm, "noteeditor") || !wmAllowed(wmInnerWidth())) return;
  editor.classList.add("on");
  if (!editorDocked()) wmLayoutAll();
  if (!editorDocked()) { editor.classList.remove("on"); return; }
  S.edFollow.sig = null;
  editorLoad({kind: "none"});
  editorFollowSelection(true);
  // wmRestoreOpen runs once the song is in, which can be before its notes
  // are: read the restored span again when they land (unless he started)
  const ready = S.song && S.song.notesReady, key = S.songKey;
  if (ready && typeof ready.then === "function") ready.then(() => { if (S.songKey === key && !editorDirty()) editorFollowSelection(true); }, () => {});
}
export function initNoteEditor1() {
  renderOctBtn(); // boot: correct checkmark before any selection ever runs refreshSelInfo
  document.getElementById("octbtn").addEventListener("click", () => {
    S.selOctaves = !S.selOctaves;
    localStorage.setItem("ff1roll-seloct", S.selOctaves ? "1" : "0");
    refreshSelInfo();
  });
}

// (editOn is declared early, with the view state — the phone boot path calls
// renderViewMenu before this file's later sections ran; TDZ here bricked
// every iPhone: "Cannot access 'editOn' before initialization", 2026-08-23)
export function initNoteEditor2() {
  document.getElementById("accseg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    S.pencilAcc = b.dataset.acc;
    for (const x of document.querySelectorAll("#accseg button")) {
      x.classList.toggle("active", x === b);
      x.setAttribute("aria-checked", String(x === b));
    }
  });
}

export function initNoteEditor3() {
  document.getElementById("modeseg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    // tapping the active tool AGAIN turns it off (Josh: sometimes you just want
    // to drag the song around without accidentally moving a note)
    S.mode = b.dataset.mode === S.mode ? null : b.dataset.mode;
    for (const x of document.querySelectorAll("#modeseg button")) {
      x.classList.toggle("active", x.dataset.mode === S.mode);
      x.setAttribute("aria-checked", String(x.dataset.mode === S.mode));
    }
    // duration chips show in Select too: there they are the MOVE grid (T = triplet
    // steps), so changing it doesn't cost a trip through Pencil (Josh, 2026-09-12)
    document.getElementById("durseg").style.display = S.mode === "pencil" || S.mode === "select" ? "" : "none";
    // velocities show in Select too: with a selection they APPLY to it
    document.getElementById("velseg").style.display = S.mode === "pencil" || S.mode === "select" ? "" : "none";
    document.getElementById("accseg").style.display =
      S.mode === "pencil" && S.viewMode === "score" ? "" : "none";
    setInfo(S.mode === "pencil" ? (S.viewMode === "score" ? "pencil: tap a staff position — the stave picks the track"
                                                      : "pencil: tap grid to add to selected track") :
            S.mode === "erase" ? "erase: tap a note to remove" :
            S.mode === "select" ? "tap a note" : "pan: drag moves the view — notes are safe");
  });
  document.getElementById("durseg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.grid) { openGridSheet(); return; } // the ▦N chip: the grid sheet, from either mode
    if (b.dataset.nv) S.pencilNV = parseInt(b.dataset.nv, 10);
    else if (b.dataset.mod) { S.pencilMod = parseFloat(b.dataset.mod); S.tripletOffByHand = S.pencilMod === 1; }
    else return;
    S.pencilDur = (4 / S.pencilNV) * S.pencilMod;
    syncDurSeg();
  });
  document.getElementById("clearbtn").addEventListener("click", () => {
    if (editsKey()) localStorage.removeItem(editsKey());
    loadSong(S.songKey).catch(e => setInfo(e.message));
  });
}

export function initNoteEditor4() {
  document.getElementById("ntype").addEventListener("change", applyEditorType);
  document.getElementById("nsongtitle").addEventListener("keydown", e => { // a title is one line: Enter moves on to the body
    if (e.key === "Enter") { e.preventDefault(); document.getElementById("ntext").focus(); }
  });
  document.getElementById("ntypechips").addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b) pickEditorType(b.dataset.v); });
  document.getElementById("ntopic").addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b) setEditorTopic(b.dataset.v === editorTopic() ? "" : b.dataset.v); });
  document.getElementById("nsongkinds").addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b) setEditorSongKind(b.dataset.v); });
  document.getElementById("ntext").addEventListener("input", () => { // a pause after typing, not every keystroke: "A" mid-word must not become a chord
    if (S.ntypePicked || editorType() !== "note") return;
    if (S.ntypeGuess) clearTimeout(S.ntypeGuess.timer);
    S.ntypeGuess = {timer: setTimeout(applyNoteTypeGuess, 900), from: null};
  });

  (function buildChordWidget() {
    const mkRow = (id, items) => {
      const row = document.getElementById(id);
      for (const [v, label] of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.v = v;
        b.textContent = label;
        row.appendChild(b);
      }
    };
    mkRow("nchordroot", "CDEFGAB".split("").map(l => [l, l]));
    mkRow("nchordacc", [["b", "♭"], ["", "♮"], ["#", "♯"]]);
    mkRow("nchordqual", CHORD_BASES.map(q => [q, q]));
    { // "no 5" sits beside the 5 chip (Josh #291); it carries no data-v, so the row's quality handler skips it
      const qual = document.getElementById("nchordqual"), gap = document.createElement("span");
      gap.className = "gap";
      qual.appendChild(gap); qual.appendChild(document.getElementById("nno5"));
    }
    const mkGroups = (id, groups) => { // [g, values] groups, a gap between; one listener per row
      const row = document.getElementById(id);
      groups.forEach(([g, vals], i) => {
        if (i) { const sp = document.createElement("span"); sp.className = "gap"; row.appendChild(sp); }
        for (const v of vals) {
          const b = document.createElement("button");
          b.type = "button";
          b.dataset.g = g; b.dataset.v = v;
          b.textContent = v;
          row.appendChild(b);
        }
      });
      row.addEventListener("click", e => { const b = e.target; if (b && b.dataset && b.dataset.g) chordTap(b.dataset.g, b.dataset.v); });
    };
    mkGroups("nchordext", [["sev", CHORD_SEVENTHS], ["add", ["add"]], ["ten", CHORD_TENSIONS]]);
    mkGroups("nchordalt", [["alt", CHORD_ALTS]]);
    const bass = document.getElementById("nchordbass");
    const none = document.createElement("option");
    none.value = ""; none.textContent = "—";
    bass.appendChild(none);
    for (const s of BASS_SPELLINGS) {
      const o = document.createElement("option");
      o.value = s; o.textContent = s;
      bass.appendChild(o);
    }
    document.getElementById("nchordroot").addEventListener("click", e => {
      if (!e.target.dataset.v) return;
      chordSel.root = e.target.dataset.v;
      if (chordSel.base === null) { chordSel.base = "maj"; chordSel.sev = ""; chordSel.tens = []; chordSel.alts = []; }
      refreshChordChips(); composeChord();
    });
    document.getElementById("nchordacc").addEventListener("click", e => {
      if (e.target.dataset.v === undefined) return;
      chordSel.acc = e.target.dataset.v;
      refreshChordChips(); composeChord();
    });
    document.getElementById("nchordqual").addEventListener("click", e => {
      if (!e.target.dataset.v || chordSel.pedal) return; // dimmed under a pedal (#1177)
      if (chordSel.base === null) { chordSel.sev = ""; chordSel.tens = []; chordSel.alts = []; }
      chordSel.base = e.target.dataset.v;
      if (!chordAltsAllowed(chordSel.base, chordSel.sev)) chordSel.alts = [];
      refreshChordChips(); composeChord();
    });
    bass.addEventListener("change", composeChord);
    const sym = document.getElementById("nchordsym");
    sym.addEventListener("input", () => { // follow hand-edits without rewriting them
      const pr = pedalRootOf(sym.value);
      const m = pr ? null : parseChordSym(sym.value);
      if (pr) setChordSelPedal(pr); else setChordSelFrom(m);
      if (!m && !pr) chordSel.base = null;
      if (m) bass.value = m[4] || "";
      refreshChordChips();
    });
    sym.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); document.getElementById("nsave").click(); }
    });
    const mkRoman = (id, items) => {
      const row = document.getElementById(id);
      for (const it of items) {
        if (!it) { const sp = document.createElement("span"); sp.className = "gap"; row.appendChild(sp); continue; }
        const [g, v, label] = it;
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.g = g; b.dataset.v = v;
        b.textContent = label;
        row.appendChild(b);
      }
      row.addEventListener("click", e => { const b = e.target; if (b && b.dataset && b.dataset.g) romanTap(b.dataset.g, b.dataset.v); });
    };
    mkRoman("nromandeg", [...ROMAN_DEGREES.map(d => ["deg", d, d]), null, ["case", "maj", "major"], ["case", "min", "minor"]]);
    mkRoman("nromanmod", [["acc", "b", "♭"], ["acc", "#", "♯"], null, ["qual", "dim", "° dim"], ["ext", "ø7", "ø half-dim"], ["qual", "aug", "+ aug"], null,
      ["ext", "7", "7"], ["ext", "maj7", "maj7"], ["ext", "6", "6"]]); // alter · quality · sevenths
    const rbox = document.getElementById("nroman");
    rbox.addEventListener("input", () => { setRomanSel(romanParse(rbox.value)); refreshRomanChips(); });
    rbox.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); document.getElementById("nsave").click(); }
    });
    document.getElementById("nromanclear").addEventListener("click", () => { rbox.value = ""; setRomanSel(null); refreshRomanChips(); });
    document.getElementById("nno5").addEventListener("click", () =>
      setNo5(!document.getElementById("nno5").classList.contains("active")));
    document.getElementById("npedal").addEventListener("click", () => setPedal(!chordSel.pedal));
  })();

    nmic.addEventListener("click", () =>
    micToggle(nmic, document.getElementById("ntext"), s2 => document.getElementById("nstatus").textContent = s2));

  document.getElementById("notebtn").addEventListener("click", () => {
    if (!S.song) return;
    // ALWAYS a new note (Josh, 2026-08-25). It used to reopen whatever
    // annotation the cursor sat on, so a note at 1.1 made the button
    // permanently un-add-able, with no way to tell whether Save would create or
    // overwrite. + Note adds; editing an existing one is a tap in ☰ Notes.
    openEditor(null);
  });
  document.getElementById("ncancel").addEventListener("click", () => { micStop(true); if (editorDocked()) editorClear(); else if (editorCloseGuard()) editor.classList.remove("on"); });
  editor.addEventListener("input", () => { const f = S.edFollow; if (f.pending && f.pending.kind === "close") { f.pending = null; editorRender(); } }); // he goes on writing: no longer closing
  document.getElementById("nunsavedsave").addEventListener("click", () => document.getElementById("nsave").dispatchEvent(new Event("click")));
  document.getElementById("nunsaveddiscard").addEventListener("click", editorStripDiscard);
  editor.addEventListener("keydown", e => { // docked, Esc never closes the window: in a field it drops the keyboard (R8)
    if (e.key !== "Escape" || !editorDocked()) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") && typeof t.blur === "function") { t.blur(); e.preventDefault(); }
  });
  S.wmCloseGuards.noteeditor = editorCloseGuard;
   document.getElementById("ntext").addEventListener("keydown", e => {
    // sections are one-line labels: Enter = save. Text notes keep Enter = newline
    if (e.key === "Enter" && editorType() === "section") {
      e.preventDefault();
      document.getElementById("nsave").click();
    }
  });
  // the body returns the annotation it wrote (falsy = refused, nothing
  // written); editorSaveRun around it owns undo, close/stay and the readout
  const nsaveBody = () => {
    // P4 (docs/annotations-v2.md): closes P3's known gap — every manual
    // annotation edit refuses on a locked (newer-than-this-app) song, same
    // message as the Ask tool's add/edit_annotation, instead of landing
    // in-memory/localStorage with no way to ever publish it
    if (S.rollnotesReadOnly) { document.getElementById("nstatus").textContent = S.rollnotesLockReason || ROLLNOTES_LOCK_MSG; return; }
    micStop(true); // the text is read now; a late result would land in a closed editor
    const type = editorType();
    const text = document.getElementById("ntext").value.trim();
    if (type === "note" && !text) { document.getElementById("nstatus").textContent = "Note text is empty."; return; }
    if (type === "song") { // no bar, no span: the title is its identity (putSongNote refuses a title another song note has)
      let made;
      try { made = putSongNote(S.editingNote, {title: document.getElementById("nsongtitle").value, text, kind: editorSongKind()}); }
      catch (err) { document.getElementById("nstatus").textContent = err && err.message ? err.message : String(err); return; }
      finalizeNotes();
      return made;
    }
    // The dirty-field rule (to-do #44 review A5): the fields show the frame the
    // entry was filled in (S.edGrid — the ruler's bars on a capture's own beat);
    // a start or end pair he did not change keeps the stored anchor VERBATIM, so
    // open → Save writes the same bytes (and an off-16th anchor is never quietly
    // re-rounded). A changed pair goes typed → tick → the file anchor.
    const g = S.edGrid, ed = S.editingNote, now = edReadPairs(), pre = ed ? S.edPre : null;
    const startKept = !!pre && now.s === pre.s && ed.b1 !== undefined;
    const endKept = !!pre && now.e === pre.e;
    // review C7: the ruler moved under typed numbers (Learning ↔ Normal, a re-found beat) —
    // never encode them in a frame no longer on screen; the next Save reads the new one
    if (edRulerMoved() && (!pre || !(startKept && endKept && now.l === pre.l && now.p === pre.p))) {
      S.edGrid = ownBeatGrid();
      document.getElementById("nstatus").textContent = "The ruler changed since these numbers were filled in — check them against it and Save again.";
      return;
    }
    const b1v = document.getElementById("nb1").value, minBar = g ? shownFirstBar(g) : pickupBeats() ? 0 : 1; // bar 0 exists only while a pickup does (#1192)
    let b1 = Math.max(minBar, b1v === "" ? 1 : +b1v);
    let q1 = Math.max(1, getBeatPair("nq1", "ns1"));
    const typedStart = Math.max(0, g ? shownToTick(b1, q1, g) : barStartTick(b1) + (q1 - 1) * beatTicks()); // the start as typed, file ticks
    if (startKept) { b1 = ed.b1; q1 = ed.q1 || 1; }
    else if (g) { const a = typedAnchorFromTick(typedStart, g); b1 = a.b; q1 = a.q; } // "1 / 1" on the ruler is the song start (review C5)
    let b2raw = null, q2raw = 0, endTick = null, untilKept;
    const withEnd = !["loop", "timesig", "chop", "tempo", "pickup"].includes(type); // these hide the end row: a stale hidden end must not refuse the Save (Josh #1147)
    if (withEnd && endKept && hasEnd(ed)) { b2raw = ed.b2; q2raw = ed.q2 || 0; untilKept = ed.until; endTick = annoTicks(ed)[1]; }
    else if (withEnd && !endKept && document.getElementById("nb2").value !== "") { // "ends at" → the stored "through" (to: bar of the last tick, beats from that bar's start)
      const qt = beatTicks(), nb2 = +document.getElementById("nb2").value, eq = getBeatPair("nq2", "ns2");
      endTick = g ? Math.round(shownToTick(nb2, eq, g)) : barStartTick(nb2) + (eq - 1) * qt;
      b2raw = barAtTick(endTick - 1);
      q2raw = Math.round((endTick - barStartTick(b2raw)) / qt * 10000) / 10000;
    }
    // typed or kept, the end must follow the start: a moved start past a kept end is refused, never stored inverted
    if (endTick !== null && endTick <= anchorTick(b1, q1)) { document.getElementById("nstatus").textContent = "The end has to come after the start."; return; }
    const hasEndRaw = b2raw !== null; // an end in bar 0 is an end (hasEnd in model/grid.js)
    if (S.editingNote) retireEdited(S.editingNote);
    let fresh;
    if (type === "key") {
      const [pcS, spS] = document.getElementById("nkeysel").value.split(":");
      const pc = +pcS, sp = spS || "";
      const mode = document.getElementById("nkeymode").value;
      dropLocalKeyAt(b1, q1); // anchor-level: only a key at this exact beat is replaced
      if (mode) {
        const full = keyNameFor(pc, mode);
        fresh = {b1, q1, b2: hasEndRaw ? b2raw : null, q2: hasEndRaw ? (q2raw || null) : null,
                 text: "key: " + full.name, keydir: full.sf, cnote: text || undefined, added: true};
      } else { // tonic only: stored, not applied — asserted spelling if chosen
        const tonic = sp || tonicLabel(pc);
        fresh = {b1, q1, b2: hasEndRaw ? b2raw : null, q2: hasEndRaw ? (q2raw || null) : null,
                 text: "key: " + tonic + "?", keypartial: tonic, cnote: text || undefined, added: true};
      }
    } else if (type === "tempo") {
      const tempoKept = !!pre && now.t === pre.t && ed.tempodir !== undefined; // untouched: the stored text, byte for byte
      const shown = Math.max(20, Math.min(400, +document.getElementById("ntempo").value || 120));
      const bpm = tempoKept ? ed.tempodir : fileBpmFromShown(shown, g);
      fresh = {b1, q1, b2: null, q2: null, text: tempoKept ? ed.text : "tempo: " + bpm, tempodir: bpm, cnote: text || undefined, added: true};
    } else if (type === "timesig") {
      const num = +document.getElementById("ntsnum").value, den = +document.getElementById("ntsden").value;
      const oldTs = effTs();
      // bar length OR beat unit changing moves anchors (6/8 counts eighths)
      const tsChanged = num !== oldTs[0] || den !== oldTs[1];
      const others = S.rollnotes.filter(n => !n.tsdir).length;
      const unfit = tsChanged ? meterFitsPickup([num, den]) : null; // #1192 §3.3: the downbeat stays, so the pickup must fit the new bar
      if (unfit) { document.getElementById("nstatus").textContent = unfit; return; }
      if (tsChanged && others > 0 && !S.rebarArmed) {
        S.rebarArmed = true; // big warning, second tap confirms
        document.getElementById("nstatus").textContent =
          "⚠ Re-bar from " + effTs()[0] + "/" + effTs()[1] + " to " + num + "/" + den + "? " +
          others + " annotation(s) will be converted to keep their musical positions. " +
          "Tap Save again to confirm (then Sync to make permanent).";
        return;
      }
      S.rebarArmed = false;
      for (const n of S.rollnotes) if (n.tsdir) tombstone(n); // a published meter it replaces stays gone on reload — tombstoned BEFORE the re-bar rewrites its anchors (data-safety B6.1)
      if (tsChanged) convertAnchors(oldTs, [num, den]);
      S.rollnotes = S.rollnotes.filter(n => !(n.tsdir)); // one meter per song
      const sa = tsChanged ? songStartAnchor([num, den]) : {b1, q1}; // a re-bar sits the meter at the SONG START — tick 0, which is bar 0 with a pickup (#1192 C3), so bakeMeter keeps its one event at 0
      fresh = {b1: sa.b1, q1: sa.q1, b2: null, q2: null,
               text: "timesig: " + num + "/" + den, tsdir: [num, den], cnote: text || undefined, added: true};
    } else if (type === "loop") {
      const lbv = document.getElementById("nlb").value, lb = Math.max(minBar, lbv === "" ? 1 : +lbv); // `loop: 0.4` = back to the pickup (#1192 C8)
      const lq = getBeatPair("nlq", "nls");
      // the target he left alone keeps its stored text; a typed one goes through the shown frame (review B11)
      const keptTarget = pre && now.l === pre.l && ed.loopTo !== undefined ? ((ed.text || "").match(/^loop:\s*(\d+(?:\.\d+(?:\.\d+)?)?)/) || [])[1] : null;
      // one loop point per song: a new one replaces any local one
      S.rollnotes = S.rollnotes.filter(n => !(n.added && n.loopTo !== undefined));
      fresh = {b1, q1, b2: null, q2: null, text: "loop: " + (keptTarget || ownLoopTarget(lb, lq, g)), cnote: text || undefined, added: true};
    } else if (type === "chop") {
      const cmode = document.getElementById("nchopmode").value;
      const cbt0 = barTicks();
      const raw = startKept && ed.chopdir ? Math.round((ed.b1 - 1) * cbt0 + ((ed.q1 || 1) - 1) * beatTicks()) // left alone: the stored raw cut
        : Math.round(typedStart) + S.chopS; // fields are displayed coords (the ruler's bars / the pickup frame); the directive stores raw
      const newS = cmode === "start" ? raw : S.chopS;
      const delta = S.chopS - newS;
      const others = S.rollnotes.filter(n => !n.chopdir && !isSongLevelAnno(n)).length;
      const pickupGone = cmode === "start" && delta !== 0 && S.declaredPickup && !pickupAfterShift(delta); // #1192 C4: the downbeat converts like every anchor; a chop past it removes the pickup
      if (cmode === "start" && delta !== 0 && (others > 0 || pickupGone) && !S.rebarArmed) {
        S.rebarArmed = true;
        document.getElementById("nstatus").textContent =
          "⚠ Chop the song start here? Bars renumber and " + others +
          " annotation(s) shift to keep their musical positions; any before the new start wait at the start of the view and return to their own bars when the chop is removed" + (pickupGone ? ", and the pickup is removed: bar 1 would start before the chop" : "") + ". Tap Save again to confirm.";
        return;
      }
      S.rebarArmed = false;
      const fr = annoFrame(); // the frame before the shift: what a pickup the chop eats is tombstoned in
      for (const n of S.rollnotes) if (n.chopdir === cmode) tombstone(n); // a published chop it replaces stays gone on reload (data-safety B6.1)
      if (cmode === "start" && delta !== 0) for (const n of shiftAnchors(delta)) tombstone(n, fr);
      S.rollnotes = S.rollnotes.filter(n => n.chopdir !== cmode); // one chop per side
      const cbt = barTicks();
      fresh = startKept && ed.chopdir ? {b1: ed.b1, q1: ed.q1, b2: null, q2: null, text: "chop: " + cmode, added: true} // a note retyped as Chop: its anchor is in the shown frame, so it goes through raw
        : {b1: Math.floor(raw / cbt) + 1, q1: g ? +((raw % cbt) / beatTicks() + 1).toFixed(4) : snapBeat((raw % cbt) / beatTicks() + 1),
               b2: null, q2: null, text: "chop: " + cmode, added: true};
    } else if (type === "pickup") {
      // the length comes from the field (prefilled from the cursor — never the
      // music, Learning mode); nothing happens at tick 0: "put the cursor on the
      // first full bar's downbeat"
      let P;
      const pv = +document.getElementById("npickup").value; // on a capture's own beat the field counts its beats; stored in the file's, unchanged if left alone
      if (pre && now.p === pre.p && ed.pickup !== undefined) P = ed.pickup; // left alone: the stored length, byte for byte
      else try { P = pickupCheck(pv, g); } catch (err) { document.getElementById("nstatus").textContent = err.message; return; } // rounded in the ruler's beats (review item 10)
      if (!P) { document.getElementById("nstatus").textContent = "put the cursor on the first full bar's downbeat, then + Note → Pickup"; return; }
      const others = pickupOthersCount(), moves = P * beatTicks() !== pickupTicks();
      if (moves && others > 0 && !S.rebarArmed) { // the same two-tap the meter and the chop use: never a silent move
        S.rebarArmed = true;
        document.getElementById("nstatus").textContent =
          "⚠ Bar 1 starts here? Bars renumber and " + others + " annotation(s) are re-expressed to keep their musical positions. Tap Save again to confirm.";
        return;
      }
      S.rebarArmed = false;
      fresh = applyPickupLen(P, text || undefined); // reframes, replaces the one entry, resolves
      S.rollnotes = S.rollnotes.filter(n => n !== fresh); // pushed below like every other type
    } else if (type === "chord") {
      const sym = document.getElementById("nchordsym").value.trim();
      if (!sym) { document.getElementById("nstatus").textContent = "Chord symbol is empty — tap chips or type one."; return; }
      localStorage.setItem("ff1roll-dragtype", "chord");
      const pedal = chordSel.pedal || !!pedalRootOf(sym); // the chip, or "A ped." typed (#1177): the field rides the entry; the numeral and no-5 rows were hidden, so they don't
      fresh = {b1, q1, b2: hasEndRaw ? b2raw : null, q2: hasEndRaw ? (q2raw || null) : null,
               text: sym, chord: true, cnote: text || undefined, added: true,
               pedal: pedal || undefined,
               roman: pedal ? undefined : document.getElementById("nroman").value.trim() || undefined,
               no5: pedal ? undefined : document.getElementById("nno5").classList.contains("active") || undefined};
      // layer (#1159–#1162): an edit keeps the chord's own; ＋ Another chord here takes the one above the chords on this exact span; anything else has none
      if (S.editingNote && S.editingNote.layer > 0) fresh.layer = S.editingNote.layer;
      else if (!S.editingNote && S.edFollow.stack) { const l = nextChordLayer(fresh); if (l) fresh.layer = l; }
      if (hasEndRaw && endKept) { /* his end, as stored (below) */ }
      else if (hasEndRaw && g) setEndUnits(fresh, endTick, barTicks(), beatTicks(), pickupTicks(), q => +q.toFixed(4)); // typed on the ruler: exact, never re-snapped to the file's 16ths
      else if (hasEndRaw) setEndBQ(fresh, endTick); // #1179: an end off a whole beat (the ruler's half-beat snap, the ends-at subdivision) is kept exactly, as `until`
    } else if (type === "section") {
      const label = document.getElementById("nsectlabel").value.trim();
      if (!label) { document.getElementById("nstatus").textContent = "Section label is empty."; return; }
      localStorage.setItem("ff1roll-dragtype", "section");
      fresh = {b1, q1, b2: hasEndRaw ? b2raw : null, q2: hasEndRaw ? (q2raw || null) : null,
               text: label, section: true, added: true,
               cnote: text || undefined};
    } else {
      fresh = {b1, q1, b2: hasEndRaw ? b2raw : null, q2: hasEndRaw ? (q2raw || null) : null, text, added: true};
    }
    if (withEnd && hasEndRaw && endKept && untilKept) fresh.until = untilKept.slice(); // an end he left alone keeps its exact form
    if (editorTopic() && ["note", "chord", "section", "key"].includes(type)) fresh.topic = editorTopic();
    keepHeld(fresh, S.editingNote); // re-worded while it waits before the start chop: still waiting, its true place kept
    dropSupersededBy(fresh);
    const made = resolveNote(fresh);
    S.rollnotes.push(made);
    finalizeNotes();
    saveLocalNotes();
    buildScoreModel(); // annotations can change signatures/spelling
    clampView();
    S.lastSubtitle = undefined;
    updateSubtitle();
    return made;
  };
  document.getElementById("npickup").addEventListener("input", pickupLiveLine); // "bar 1 starts at …" follows the length as he edits it
  document.getElementById("nsave").addEventListener("click", () => editorSaveRun(nsaveBody));
  const ndeleteBody = () => { // returns the annotation it removed; falsy = refused or waiting for the confirming second tap
    // P4 (docs/annotations-v2.md): closes P3's known gap — see #nsave's own guard
    if (S.rollnotesReadOnly) { document.getElementById("nstatus").textContent = S.rollnotesLockReason || ROLLNOTES_LOCK_MSG; return; }
    // synced notes need the deletion to survive a reload: tombstoned as the
    // file has them, BEFORE a conversion below rewrites the frame (B6.1)
    const gone = S.editingNote, fr = annoFrame();
    let tombed = false;
    const tombGone = () => { if (!tombed && gone) tombstone(gone, fr); tombed = true; };
    // deleting the meter directive re-bars back to neutral 4/4 — same two-tap
    // warning + anchor conversion as declaring one, never a silent move
    if (S.editingNote && S.editingNote.tsdir) {
      const oldTs = effTs(), others = S.rollnotes.filter(n => !n.tsdir).length;
      const tsChanged = oldTs[0] !== 4 || oldTs[1] !== 4;
      const unfit = tsChanged ? meterFitsPickup([4, 4]) : null;
      if (unfit) { document.getElementById("nstatus").textContent = unfit; return; }
      if (tsChanged && others > 0 && !S.rebarArmed) {
        S.rebarArmed = true;
        document.getElementById("nstatus").textContent =
          "⚠ Removing the meter re-bars back to neutral 4/4. " + others +
          " annotation(s) will be converted to keep their musical positions. Tap Delete again to confirm.";
        return;
      }
      S.rebarArmed = false;
      tombGone();
      if (tsChanged) convertAnchors(oldTs, [4, 4]);
    }
    // removing the pickup renumbers from the first note again: every anchor is
    // converted back through absolute time, with the same two-tap warning (#1192)
    if (S.editingNote && S.editingNote.pickup !== undefined && pickupTicks()) {
      const others = pickupOthersCount();
      if (others > 0 && !S.rebarArmed) {
        S.rebarArmed = true;
        document.getElementById("nstatus").textContent =
          "⚠ Removing the pickup renumbers from the first note again; " + others +
          " annotation(s) are re-expressed to keep their musical positions. Tap Delete again.";
        return;
      }
      S.rebarArmed = false;
      tombGone();
      reframeAnchors(S.rollnotes, pickupTicks(), 0, barTicks(), beatTicks());
      S.declaredPickup = null; // finalizeNotes below re-derives it from the list, which no longer holds the entry
    }
    // removing a start chop restores hidden bars: annotations shift right to stay
    // glued to their music, with the same two-tap warning as re-barring
    if (S.editingNote && S.editingNote.chopdir === "start" && S.chopS) {
      const others = S.rollnotes.filter(n => !n.chopdir && !isSongLevelAnno(n)).length;
      const pickupGone = S.declaredPickup && !pickupAfterShift(S.chopS); // C4: more than a bar would sit before the downbeat
      if ((others > 0 || pickupGone) && !S.rebarArmed) {
        S.rebarArmed = true;
        document.getElementById("nstatus").textContent =
          "⚠ Removing the start chop restores the hidden bars; " + others +
          " annotation(s) will shift to keep their musical positions" + (pickupGone ? ", and the pickup is removed: bar 1 would start more than a bar in" : "") + ". Tap Delete again to confirm.";
        return;
      }
      S.rebarArmed = false;
      tombGone();
      for (const n of shiftAnchors(S.chopS)) tombstone(n, fr); // a pickup the restored bars push past a bar
    }
    tombGone();
    S.rollnotes = S.rollnotes.filter(n => n !== S.editingNote);
    finalizeNotes();
    saveLocalNotes();
    buildScoreModel();
    clampView();
    S.lastSubtitle = undefined;
    updateSubtitle();
    return gone;
  };
  document.getElementById("ndelete").addEventListener("click", () => editorDeleteRun(ndeleteBody));
}

export function initNoteEditor5() {
  { // velocity slider: pencil loudness always; with a selection it LIVE-adjusts
    // those notes while dragging and commits ONE undo step on release
    const slider = document.getElementById("velslider"), val = document.getElementById("velval");
    let velSnap = null; // pre-gesture values for the undo entry
    slider.addEventListener("input", () => {
      const v = parseInt(slider.value, 10);
      val.textContent = v;
      S.pencilVel = v;
      if (S.mode !== "select" || !editableSong()) return;
      const items = selEditItems();
      if (!items.length) return;
      if (!velSnap) velSnap = items.map(({ti, ni, n}) => ({ti, ni, t: n.t, d: n.d, p: n.p, v: n.v}));
      for (const it of items) it.n.v = v;
      draw(); // brightness tracks the drag
    });
    slider.addEventListener("change", () => {
      if (!velSnap) return;
      const items = selEditItems();
      if (items.length) {
        selEditApply(items, () => {}, velSnap);
        setInfo("set " + items.length + " note" + (items.length === 1 ? "" : "s") + " to velocity " + slider.value);
      }
      velSnap = null;
    });
  }
  document.getElementById("copybtn").addEventListener("click", () => {
    const k = copySelection();
    if (!k) { setInfo("nothing selected — lasso or tap notes first"); return; }
    setInfo("copied " + clipSummary() + " — move the cursor anywhere, Paste puts them there");
    updateEditButtons();
  });
}

export function initNoteEditor6() {
  document.getElementById("octupbtn").addEventListener("click", () => {
    if (nudgeSelection(0, 12)) setInfo("selection up an octave (undo undoes)");
    else setInfo("nothing selected — lasso or tap notes first");
  });
  document.getElementById("octdownbtn").addEventListener("click", () => {
    if (nudgeSelection(0, -12)) setInfo("selection down an octave (undo undoes)");
    else setInfo("nothing selected — lasso or tap notes first");
  });
  // ⋯ folds the less-used tools (Josh, 2026-08-22: pencil mode wrapped the row)
  {
    const wrap2 = document.getElementById("morewrap");
    const open = localStorage.getItem("ff1roll-editmore") === "1";
    wrap2.style.display = open ? "inline-flex" : "none";
    document.getElementById("morebtn").classList.toggle("active", open);
    document.getElementById("morebtn").addEventListener("click", () => {
      const on = wrap2.style.display === "none";
      wrap2.style.display = on ? "inline-flex" : "none";
      document.getElementById("morebtn").classList.toggle("active", on);
      localStorage.setItem("ff1roll-editmore", on ? "1" : "0");
    });
  }
  document.getElementById("trbtn").addEventListener("click", () => {
    if (!selEditItems().length) { setInfo("select notes first — then ⇅ transposes them"); return; }
    const row = document.getElementById("trchips");
    if (!row.children.length) {
      const mk = (label, fn) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.style.cssText = "flex:1;min-height:44px";
        b.addEventListener("click", fn);
        row.appendChild(b);
      };
      mk("−2", () => nudgeSelection(0, -2) && setInfo("down a whole step (chromatic)"));
      mk("−1", () => nudgeSelection(0, -1) && setInfo("down a half step"));
      mk("+1", () => nudgeSelection(0, 1) && setInfo("up a half step"));
      mk("+2", () => nudgeSelection(0, 2) && setInfo("up a whole step (chromatic)"));
      mk("in key ▼", () => diatonicShift(-1) && setInfo("down one scale degree — still in key"));
      mk("in key ▲", () => diatonicShift(1) && setInfo("up one scale degree — still in key"));
      mk("▼ 8va", () => nudgeSelection(0, -12) && setInfo("down an octave"));
      mk("▲ 8va", () => nudgeSelection(0, 12) && setInfo("up an octave"));
    }
    document.getElementById("trsheet").classList.add("on");
  });
  document.getElementById("divbtn").addEventListener("click", () => {
    if (!selEditItems().length) { setInfo("select notes first — then ➗ divides each into equal parts"); return; }
    const row = document.getElementById("divchips");
    if (!row.children.length) {
      for (const n of [2, 3, 4, 5, 6, 7]) {
        const b = document.createElement("button");
        b.textContent = String(n);
        b.style.cssText = "flex:1;min-height:44px;font-size:1.0625rem";
        b.addEventListener("click", () => {
          const k = divideSelection(n);
          document.getElementById("divsheet").classList.remove("on");
          setInfo(k ? "divided " + k + " note" + (k === 1 ? "" : "s") + " into " + n + " (one undo undoes)"
                    : "those notes are too short to divide by " + n);
        });
        row.appendChild(b);
      }
    }
    document.getElementById("divsheet").classList.add("on");
  });
  document.getElementById("shapebtn").addEventListener("click", () => {
    if (!selEditItems().length) { setInfo("select notes first — then Shape sets the volume inside each one"); return; }
    if (!editableSong()) { setInfo("shapes work on your own songs — Edit a copy (File ▾) to shape a capture"); return; }
    const row = document.getElementById("shapechips");
    if (!row.children.length) {
      for (const [key, label] of Object.entries(SHAPE_PRESETS)) {
        const b = document.createElement("button");
        b.textContent = label;
        b.style.cssText = "flex:1;min-height:44px;font-size:1.0625rem";
        b.addEventListener("click", () => {
          const room = {lowered: 0};
          const k = setSelectionShape(key, undefined, null, room);
          document.getElementById("shapesheet").classList.remove("on");
          setInfo(!k ? "those notes are too short to shape"
            : (key === "flat" ? "cleared the shape on " : label + " on ") + k + " note" + (k === 1 ? "" : "s") +
              (room.lowered ? " — " + room.lowered + " started too loud to rise, so " + (room.lowered === 1 ? "its" : "their") + " velocity dropped to " + SHAPE_ROOM_V + " to make room" : "") + " (one undo undoes)");
        });
        row.appendChild(b);
      }
    }
    document.getElementById("shapesheet").classList.add("on");
  });
  document.getElementById("quantbtn").addEventListener("click", () => {
    if (!selEditItems().length) { setInfo("select notes first — then Q quantizes them to the grid"); return; }
    const row = document.getElementById("quantchips");
    if (!row.children.length) {
      for (const pct of [100, 75, 50]) {
        const b = document.createElement("button");
        b.textContent = pct + "%";
        b.style.cssText = "flex:1;min-height:44px;font-size:1.0625rem";
        b.addEventListener("click", () => {
          const alsoEnds = document.getElementById("quantends").checked;
          const k = quantizeSelection(pct / 100, alsoEnds);
          document.getElementById("quantsheet").classList.remove("on");
          setInfo(k ? "quantized " + k + " note" + (k === 1 ? "" : "s") + " at " + pct + "% (one undo undoes)"
                    : "nothing to quantize");
        });
        row.appendChild(b);
      }
    }
    document.getElementById("quantsheet").classList.add("on");
  });
  document.getElementById("cutbtn").addEventListener("click", () => {
    const k = cutSelection();
    if (!k) { setInfo("nothing selected — lasso or tap notes first"); return; }
    setInfo("cut " + clipSummary() + " — Paste puts them at the cursor (undo restores)");
  });
  document.getElementById("splitbtn").addEventListener("click", () => {
    if (S.selClip && !S.multiSel.length && editableSong()) { splitSelectedClipAtCursor(); return; } // a selected audio piece splits like a note would
    let k = splitSelectionAt(S.playCursor), how = "at the cursor";
    if (!k) { k = splitSelectionHalves(); how = "in half"; }
    setInfo(k ? "split " + k + " note" + (k === 1 ? "" : "s") + " " + how
              : "select notes first — cursor inside splits there, otherwise each splits in half");
  });
  document.getElementById("joinbtn").addEventListener("click", () => {
    const k = joinSelection();
    setInfo(k ? "joined " + k + " notes"
              : "select two or more notes on the same pitch first");
  });
  document.getElementById("delbtn").addEventListener("click", () => {
    const k = deleteSelection();
    setInfo(k ? "deleted " + k + " note" + (k === 1 ? "" : "s") + " (undo restores them)"
              : "nothing selected — lasso or tap notes first");
  });
   document.getElementById("undobtn").addEventListener("click", editUndoPop);
  document.getElementById("redobtn").addEventListener("click", editRedoPop);
  // keyboard editing — every drag gesture has a key equivalent (easier on the
  // hands): arrows move, shift = octave, alt+arrows resize, cmd-c/v copy/paste
  // at the playhead, delete removes. Ignored while typing in a field.
  document.addEventListener("keydown", e => {
    if (!S.song) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (!editableSong()) { // locked notes: only the annotation clipboard and its undo (Josh, Terminal #235)
      const mk = (e.metaKey || e.ctrlKey) && lockedAnnoSong() ? e.key.toLowerCase() : "";
      if (mk === "c") { if (copySelection()) { setInfo("copied " + clipSummary() + " — ⌘V pastes at the playhead"); e.preventDefault(); } }
      else if (mk === "v") { if (clipboardHas()) { pasteClipboard(S.playCursor); e.preventDefault(); } }
      else if (mk === "z") { if (e.shiftKey) editRedoPop(); else editUndoPop(); e.preventDefault(); }
      else if (mk === "y") { editRedoPop(); e.preventDefault(); }
      return;
    }
    const grid = moveSnapTicks(); // 16ths, or triplet steps while a T duration is active
    const meta = e.metaKey || e.ctrlKey;
    if (meta && e.key.toLowerCase() === "s") { e.preventDefault(); saveVersion(); return; }
    if (meta && e.key.toLowerCase() === "c") {
      const k = copySelection();
      if (k) { setInfo("copied " + clipSummary() + " — ⌘V pastes at the playhead"); e.preventDefault(); }
      return;
    }
    if (meta && e.key.toLowerCase() === "v") {
      const k = pasteClipboard(S.playCursor);
      if (k) { setInfo("pasted " + clipSummary() + " (selected — arrows move them; cursor at their end, ⌘V again chains)"); e.preventDefault(); }
      return;
    }
    if (meta && e.key.toLowerCase() === "z") { // ⌘Z / ⇧⌘Z (Josh, 2026-09-12: ⌘Z did nothing on his Mac)
      if (e.shiftKey) editRedoPop(); else editUndoPop();
      e.preventDefault();
      return;
    }
    if (meta && e.key.toLowerCase() === "y") { editRedoPop(); e.preventDefault(); return; }
    if (meta && e.key.toLowerCase() === "a") { const k = selectAllNotes(); setInfo(k + " notes selected"); e.preventDefault(); return; }
    if (meta && e.key.toLowerCase() === "x") { // cut = copy, then delete — one ⌘Z brings the notes back
      if (copySelection()) { const s = clipSummary(); deleteSelection(); setInfo("cut " + s + " — ⌘V pastes at the playhead"); e.preventDefault(); }
      return;
    }
    if (meta && e.key.toLowerCase() === "d") { if (duplicateSelection()) setInfo("duplicated — ⌘D again repeats it"); e.preventDefault(); return; }
    if (meta) return; // don't eat browser shortcuts
    if (e.key === "Backspace" || e.key === "Delete") {
      if (deleteSelection()) e.preventDefault();
      return;
    }
    if (!selEditItems().length) return;
    let did = false;
    if (e.key === "ArrowUp") did = nudgeSelection(0, e.shiftKey ? 12 : 1);
    else if (e.key === "ArrowDown") did = nudgeSelection(0, e.shiftKey ? -12 : -1);
    else if (e.key === "ArrowLeft") did = e.altKey ? resizeSelection(-grid) : nudgeSelection(-grid, 0);
    else if (e.key === "ArrowRight") did = e.altKey ? resizeSelection(grid) : nudgeSelection(grid, 0);
    if (did) e.preventDefault();
  });
}
