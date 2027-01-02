import { eraForAddress } from "../model/eras.js";
import { updateEditButtons } from "../ui/note-editor.js";
import { undoFlush } from "../model/undo-persist.js";
import { undoRestore } from "../model/undo-persist.js";
import { LINK_SONGS, movedSongKey } from "../platform/base.js";
import { studyBeforeSongChange, studyAfterNotesChange } from "../ui/study-sheet.js";
import { isUnsaved } from "../model/provenance.js";
import { rulesFor } from "../model/provenance.js";
import { recentSongs } from "../platform/base.js";
import { songTitleOfImpl as songTitleOf } from "../ask/context.js";
import { askForwardOnSong } from "../ask/forward.js";
import { saveRecentSongsRaw } from "../platform/base.js";
import { RECENT_MAX } from "../platform/base.js";
import { S } from "../state.js";
import { wmRestoreOpen } from "../ui/wm.js";
import { mixerIsOpen, renderMixer } from "../ui/mixer.js";
import { pwSongChanged } from "../ui/part-takes.js";
import { prof } from "../state.js";
import { barTicks } from "../model/rollnotes.js";
import { beatTicks, shownBpm } from "../model/grid.js";
import { barStartTick } from "../model/grid.js";
import { hasEnd } from "../model/grid.js";
import { declaredPickupOf } from "../model/rollnotes.js";
import { listFrame } from "../model/rollnotes.js";
import { rollnotesStamp, rollnotesMidHash, midHashOf } from "../model/rollnotes.js";
import { guessKit } from "../model/kit-guess.js";
import { uniqueGmKeys } from "../model/kit-guess.js";
import { applyChop } from "../model/rollnotes.js";
import { resolveNote } from "../model/rollnotes.js";
import { visibleNotes } from "../model/rollnotes.js";
import { annoShown } from "../model/rollnotes.js";
import { chordLayer } from "../model/rollnotes.js";
import { isPedal } from "../model/rollnotes.js";
import { bakesTempo } from "../model/provenance.js";
import { bakeTempos } from "../model/rollnotes.js";
import { applyAudioDirs } from "../audio/clips.js";
import { updateTrackGains } from "../audio/engine.js";
import { renderTrackbarImpl as renderTrackbar } from "../ui/trackbar.js";
import { showOnlyLeftover, savedHiddenTracks, autoGroupsWatch } from "../ui/groups.js";
import { sfPreloadForSong } from "../audio/voices.js";
import { gamePreloadForSong } from "../audio/voices.js";
import { updateSongMeta } from "../hooks.js";
import { computeSongEnd } from "../model/song.js";
import { fitView } from "../hooks.js";
import { updateEditBtnVisImpl as updateEditBtnVis } from "../ui/chrome.js";
import { SF_MAJOR } from "../theory/chords.js";
import { beatsPerBarDisp } from "../model/grid.js";
import { keyLabelState } from "../ui/chrome.js";
import { secDepthCap } from "../model/grid.js";
import { TRACK_COLORS } from "../render/roll.js";
import { DRUM_SLOTS } from "../render/roll.js";
import { appMode } from "../platform/mode.js";
import { PLAYER } from "../edition.js";
import { BASE_RULER_H } from "../render/roll.js";
import { LANE_H } from "../render/roll.js";
import { songHasAudio } from "../model/song.js";
import { AUDIO_STRIP_H } from "../render/roll.js";
import { STRIP_H } from "../render/roll.js";
import { readData } from "../platform/folder.js";
import { catalogueRead, catalogueNoEdit, CATALOGUE_DIR } from "../platform/catalogue.js";
import { notesBase } from "../model/rollnotes.js";
import { parseRollnotes } from "../model/rollnotes.js";
import { subtractTombstones } from "../model/rollnotes.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { legacyChopRepairSafe, readPublishedMid, auditSameMusic, auditIsPublishedView } from "./save-audit.js";
import { seamRereadSoon } from "../import/capture.js";
import { cfg, CONSOLE_OF, idbNsfGet } from "../platform/storage.js";
import { mergeLocalAdditions, markFileIds, captureLoopsOne } from "../model/rollnotes.js";
import { lastSyncPrefer } from "../model/rollnotes.js";
import { tsStashWrite } from "../model/rollnotes.js";
import { finalizeNotes } from "../hooks.js";
import { buildScoreModelImpl as buildScoreModel } from "../render/score.js";
import { updateSubtitleImpl as updateSubtitle } from "../ui/chrome.js";
import { drawImpl as draw } from "../ui/chrome.js";
import { songShareURL } from "../platform/base.js";
import { syncDurSeg } from "../ui/note-editor.js";
import { editorBeforeSongChange, editorAfterNotesChange } from "../ui/note-editor.js";
import { stop } from "../audio/transport.js";
import { play } from "../audio/transport.js";
import { localDraftTracks } from "../model/versions.js";
import { idbDraftGet } from "../platform/storage.js";
import { draftFingerprint, draftWrite, pushVersionDoc, musicSig } from "../model/versions.js";
import { appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { isComposition, isCaptureKey } from "../model/provenance.js";
import { isLocalDraft } from "../model/edits.js";
import { saveDraft } from "../model/versions.js";
import { parseMidi, secToTick, tickToSec } from "../midi/parse.js";
import { cmpBar } from "../ui/chrome.js";
import { rangeSelRestore } from "../render/roll.js";
import { stretchCache } from "../audio/clips.js";
import { playGateTick } from "../audio/transport.js";
import { loadEdits } from "../model/edits.js";
import { effTs } from "../model/grid.js";
import { trackIsDrums } from "../model/grid.js";
import { clampViewImpl as clampView } from "../ui/chrome.js";
import { askModeButtons } from "../ask/sheet.js";
import { askRenderImpl as askRender } from "../ask/sheet.js";
import { SCORE_INTRO_W } from "../render/score.js";
import { viewRestore } from "../render/roll.js";
import { pxqFloor } from "../ui/chrome.js";
import { rowHFloor } from "../ui/chrome.js";
import { songFitRowH } from "../ui/chrome.js";
import { topRow } from "../render/roll.js";
import { dispPitchExtent } from "../ui/chrome.js";
import { ROLL_AIR } from "../ui/chrome.js";
import { draftRead } from "../model/versions.js";
import { safetyBaseHere } from "../model/versions.js";
import { rememberLastSong } from "../platform/base.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { ctlCopy } from "../midi/parse.js";
import { fileKey } from "../midi/parse.js";
import { songLS } from "../platform/songstore.js";
import { metMirrorSong } from "../audio/metronome.js";

export function rememberRecentSong(key) {
  if (LINK_SONGS || S.blind.quiet || !key || isUnsaved(key)) return; // a blind test's tune is not one he opened, and Recent would name it
  const list = recentSongs().filter(r => r.key !== key); // dedupe: reopening moves it to the front, not a second row
  list.unshift({key, title: songTitleOf(key)});
  saveRecentSongsRaw(list.slice(0, RECENT_MAX));
}
export function finalizeNotesImpl() {
  // adopt any declared meter FIRST, then re-resolve every anchor under it —
  // at load, resolveNote ran under neutral 4/4 before the file's timesig was
  // seen, so 6/8 songs' anchors landed on wrong ticks (the old menu bug)
  const tsNote = S.rollnotes.find(n => n.tsdir);
  S.declaredTs = tsNote ? tsNote.tsdir : null;
  // his meter (or none) for Publish all / read_song on this song once another is open — written here, after the
  // notes, never in setSong (that stashed the ruler's 4/4 fallback for every song as if he had declared it)
  if (S.song && S.songKey && !LINK_SONGS) tsStashWrite(S.songKey, S.declaredTs);
  // the pickup (#1192 review C9): derived from the list FIRST (last entry wins,
  // as dedupedNotesWithIndex keeps it), before the chop and the re-resolve
  // below — loadNotes' first resolveNote ran with no frame, exactly the meter's
  // old menu bug
  S.declaredPickup = declaredPickupOf(S.rollnotes);
  metMirrorSong(); // a following click takes this song's meter and its accents (the native app does the same)
  // chop directives (raw-capture coordinates) carve the displayed song
  let chopChanged = false;
  if (S.song) {
    for (const n of S.rollnotes) {
      const cm = n.text.match(/^chop:\s*(start|end)\s*$/i);
      if (cm) n.chopdir = cm[1].toLowerCase(); else delete n.chopdir;
    }
    const cs = S.rollnotes.find(n => n.chopdir === "start");
    const ce = S.rollnotes.find(n => n.chopdir === "end");
    const rawTick = n => Math.max(0, Math.round((n.b1 - 1) * barTicks() + (n.q1 - 1) * beatTicks()));
    // docs/split-plan.md §4 step 1 deviation: locals were named S/E pre-split,
    // a coincidental collision with the state container's name — renamed
    // (pure local rename, no behavior change) so this block's own S.rollnotes
    // etc. above keep resolving to the real state object. See
    // "Deviations (1)" in docs/split-plan.md.
    const cStart = cs ? rawTick(cs) : 0;
    const cEnd = ce && rawTick(ce) > cStart ? rawTick(ce) : null;
    chopChanged = applyChop(cStart, cEnd);
  }
  S.rollnotes.forEach(resolveNote);
  S.rollnotes.sort((a, b) => a.start - b.start);
  const bt = barTicks();
  const plain = S.rollnotes.filter(n => !n.section && !n.chord);
  plain.forEach((n, i) => {
    if (n.end === null || n.end <= n.start) {
      const next = plain[i + 1];
      n.end = next && next.start > n.start ? next.start : n.start + bt;
    }
  });
  // "loop: B.Q" directive — anchor = jump point, value = jump target.
  // Discovered per song (some FF1 loops return past an intro, e.g. to bar 2).
  for (const n of S.rollnotes) {
    const lm = n.text.match(/^loop:\s*(\d+)(?:\.(\d+(?:\.\d+)?))?\s*$/);
    if (lm) n.loopTo = barStartTick(+lm[1]) + ((lm[2] ? +lm[2] : 1) - 1) * beatTicks(); // `loop: 0.4` returns to the pickup (#1192 C8)
    else delete n.loopTo;
  }
  if (S.song && bakesTempo(S.songKey)) { // Josh's ruling (2026-08-15, widened 2026-09-30): on
    // songs HE WROTE a tempo: annotation authors the tempo — it rebuilds the
    // map. On ANALYZED songs (captures, starters, corpora) the same
    // annotation is an observation ("the song changes tempo here") and must
    // not touch playback: captures' timing is measured.
    if (!S.song.baseTempos) S.song.baseTempos = S.song.tempos.map(t => ({...t}));
    S.song.tempos = bakeTempos(S.song.baseTempos, S.rollnotes, S.song.ppq);
  }
  if (S.song) { // track: directives — per-track voice & color, synced like any note
    S.song.tracks.forEach(tr => {
      delete tr.voice; delete tr.color; delete tr.vol; delete tr.pan; // pan: the directive's; the .mid's own stays in midiPan
      delete tr.drumsMark; delete tr.kitPlay; // These are drums / Not drums: the directive's, re-applied below
      delete tr.era; delete tr.eraFirst; // which version of the song it is in (model/eras.js)
      delete tr.group; // track groups (model/groups.js): the directive's group=, re-applied below
      delete tr.rev; delete tr.eq; // Mixer effects (#62): the directive's, re-applied below on a song you own only
      if (tr.kitSwapped) for (const n of tr.notes) { n.p = fileKey(tr, n); delete n.pKit; } // "Not drums" showed the captured keys; back to the file's GM keys (a transposed or penciled note's too)
      delete tr.kitSwapped;
    });
    S.trackState.forEach(st => { st.muted = false; st.solo = false; st.hidden = false; }); // the directives below say otherwise
    S.laneOverride = null; // "lane: N" directive — the kit lane's pinned row, synced like any note
    // Mixer effects (night-roll#62): heard only on a song you own (composition, copy, import). On a capture or a
    // starter the keys stay in the annotations but are never applied, so the audio layer reads plain fields and
    // never builds an effect node there ("a console recording's own sound is unchanged").
    const fxOn = !!rulesFor(S.songKey).editNotes;
    S.song.mix = null;
    if (fxOn) for (const n of S.rollnotes) if (n.mixdir) S.song.mix = {revsize: n.mixdir.revsize, limiter: !!n.mixdir.limiter}; // last wins
    { // duplicate track: directives accumulate (upsert removes a SYNCED copy
      // in memory only; the repo file resurrects it on load — web-session
      // handoff 2026-08-18). Last-wins per track name, earlier copies drop.
      const lastFor = new Map();
      for (const n of S.rollnotes) if (n.trackdir) lastFor.set(n.trackdir.name.toLowerCase(), n);
      S.rollnotes = S.rollnotes.filter(n => !n.trackdir || lastFor.get(n.trackdir.name.toLowerCase()) === n);
    }
    for (const n of S.rollnotes) {
      const ln = n.text.match(/^lane:\s*(-?\d+)\s*$/);
      if (ln) S.laneOverride = Math.min(S.PMAX - 4, Math.max(S.PMIN - 2, +ln[1]));
      if (!n.trackdir) continue;
      const ti = S.song.tracks.findIndex((tr, i) =>
        (tr.name || "tr" + (i + 1)).toLowerCase() === n.trackdir.name.toLowerCase());
      if (ti < 0) continue;
      if (n.trackdir.era) S.song.tracks.forEach((tr, i) => { // every track of that name: two of one name stay in one version
        if ((tr.name || "tr" + (i + 1)).toLowerCase() === n.trackdir.name.toLowerCase()) { tr.era = n.trackdir.era; tr.eraFirst = !!n.trackdir.first; }
      });
      if (n.trackdir.voice) S.song.tracks[ti].voice = n.trackdir.voice;
      if (n.trackdir.color) S.song.tracks[ti].color = n.trackdir.color;
      if (n.trackdir.vol !== undefined) S.song.tracks[ti].vol = n.trackdir.vol;
      if (n.trackdir.pan !== undefined) S.song.tracks[ti].pan = n.trackdir.pan;
      if (n.trackdir.drums !== undefined) S.song.tracks[ti].drumsMark = n.trackdir.drums;
      if (n.trackdir.group) S.song.tracks[ti].group = n.trackdir.group;
      if (fxOn && n.trackdir.rev > 0) S.song.tracks[ti].rev = n.trackdir.rev;
      if (fxOn && Array.isArray(n.trackdir.eq) && n.trackdir.eq.some(x => x)) S.song.tracks[ti].eq = n.trackdir.eq.slice();
      if (S.trackState[ti]) Object.assign(S.trackState[ti], {muted: !!n.trackdir.mute, solo: !!n.trackdir.solo, hidden: !!n.trackdir.hide});
    }
    // Drums marks (docs/plans/2026-10-13-snes-drums-and-track-tools.md §2.4, D3/D4). The .mid is never edited:
    //  - "Not drums" on a capture-detected kit track (tr.kitFrom, the file's kitmap) shows the GAME's captured keys in
    //    memory: n.p = kitFrom[n.p], the GM key kept on n.pKit — both writers emit n.pKit, so a publish is byte-identical;
    //  - "These are drums" on a track the file does not call a kit plays guessed GM sounds: tr.kitPlay maps each
    //    distinct pitch to a key (guessKit over its onsets and lengths — derived here, stored nowhere), never a key
    //    another drum track of the song already plays: that would stack the guess on a real piece's kit-lane row
    //    (#1134: a cymbal guessed "snare" landed on voice6's snare).
    const guessed = tr => tr.drumsMark === true && !tr.kit && tr.kind !== "audio";
    const taken = new Set();
    S.song.tracks.forEach((tr, i) => { if (!guessed(tr) && trackIsDrums(i)) for (const n of tr.notes) if (!n.gone) taken.add(n.p); });
    for (const tr of S.song.tracks) {
      if (tr.drumsMark === false && tr.kitFrom) {
        for (const n of tr.notes) if (tr.kitFrom[n.p] !== undefined) { n.pKit = n.p; n.p = tr.kitFrom[n.p]; }
        tr.kitSwapped = true;
      } else if (guessed(tr)) {
        const by = new Map();
        for (const n of tr.notes) { if (n.gone) continue; if (!by.has(n.p)) by.set(n.p, {key: n.p, notes: []}); by.get(n.p).notes.push({tick: n.t, dur: n.d}); }
        if (by.size) {
          const gm = uniqueGmKeys(guessKit([...by.values()], {beatTicks: beatTicks(), barBeats: effTs()[0] * 4 / effTs()[1], pool: DRUM_SLOTS}), taken, DRUM_SLOTS); // taken grows: a second marked track avoids this one's keys too
          tr.kitPlay = gm;
        }
      }
    }
    S._laneTop = null; S._kitSlots = null; S._has32 = null; // a mark moves a track in or out of the kit lane
    applyAudioDirs(); // audio: directives — kind/clip derived onto named tracks the same way
    updateTrackGains(); // live nodes follow re-applied faders immediately
    renderTrackbar();
    sfPreloadForSong(); // sampled voices: fetch + decode this song's pitches now, not at first note
    gamePreloadForSong(); // game instrument voices: fetch their library + the pitches this song plays, same reason
  }
  if (S.song) { updateSongMeta(); computeSongEnd(); } // grid may have changed
  if (chopChanged) { S.playCursor = Math.min(S.playCursor, S.songEndTick); if (typeof fitView === "function") fitView(); }
  updateEditBtnVis(); // "forked from" notes arrive with the rollnotes — recheck editability
  S.keyRegions = visibleNotes().filter(n => n.keydir !== undefined) // visibleNotes: a Learning-hidden ✦ AI key never reaches the staff, the LCD or the ✦ Ask key state
    .map(n => ({start: n.start, sf: n.keydir,
                name: (n.text.match(/^key:\s*(\S+(?:\s+[a-z]+)?)/i) || [, SF_MAJOR[n.keydir]])[1], // "Gm"/"D dorian" show as recorded
                end: hasEnd(n) ? n.end : null, // resolveNote's own end (pickup frame included, #1192)
                b1: n.b1, b2: n.b2}))
    .sort((a, b) => a.start - b.start);
  const unsetOpt = document.getElementById("keyunset");
  const keysetEstBtn = document.getElementById("keysetest");
  if (unsetOpt) {
    // keyLabelState() (P4) is the SAME computation this used to do inline —
    // factored out so askContext can build the identical text from data,
    // never by reading this label back out of the DOM.
    const {text, est} = keyLabelState();
    unsetOpt.textContent = text;
    if (keysetEstBtn) keysetEstBtn.style.display = est ? "" : "none";
  }
  // sections and chords NEVER share a row (Josh's redesign, 2026-08-18):
  // each type stacks by containment within its OWN group — sections on top,
  // chords below — so a section and a chord with identical spans can't
  // collide. An empty group contributes zero rows.
  for (const n of S.rollnotes) if (!annoShown(n)) n.lane = null; // a Learning-hidden ✦ AI band takes no row (folded, like a collapsed level); every lane reader also goes through visibleNotes
  const secs = visibleNotes().filter(n => n.section || n.chord);
  secs.forEach(s => { if (s.end === null || s.end <= s.start) s.end = s.start + bt; });
  S.sectionColors = {};
  let ci = 0;
  // a chord's row counts the chords that strictly contain it PLUS, on its
  // identical span, the lower layers (#1159–#1162: a chord he stacked over
  // another sits a row under it; a lone layer-1 chord sits where containment
  // puts it — the number is an identity, not a position). Sections have no
  // layer, so their rows are untouched.
  const depthWithin = group => {
    let max = -1;
    for (const s of group) {
      s.depth = group.filter(t => t !== s && t.start <= s.start && t.end >= s.end &&
                                  (t.start < s.start || t.end > s.end ||
                                   (t.start === s.start && t.end === s.end && chordLayer(t) < chordLayer(s)))).length;
      max = Math.max(max, s.depth);
    }
    return max + 1; // row count (0 when the group is empty)
  };
  const secGroup = secs.filter(n => n.section);
  const chGroup = secs.filter(n => n.chord && !n.section && !isPedal(n));
  // pedal points (#1177) are their own group UNDER every chord row — like
  // the "A ped." line under a bass staff — stacking among themselves by the
  // same containment/layer rule; an empty group adds no row
  const pedGroup = secs.filter(n => isPedal(n));
  const secDeep = depthWithin(secGroup);
  const chordRows = depthWithin(chGroup);
  const pedRows = depthWithin(pedGroup);
  const chRows = chordRows + pedRows;
  // collapse: levels deeper than the device's cap fold away from the RULER
  // only — the drummer and every tool still read all of them (a drum-keying
  // sub-label is scaffolding you shouldn't have to look at; Josh, 2026-08-22)
  const cap = S.listenerMode ? -1 : secDepthCap(); // listener: bands fold entirely
  const secRows = Math.min(secDeep, cap + 1);
  S.secMaxDepth = secDeep; // for the chevron's cycle
  for (const s of secGroup) s.lane = s.depth <= cap ? s.depth : null; // null = folded
  for (const c of chGroup) c.lane = S.listenerMode ? null : secRows + c.depth;
  for (const p of pedGroup) p.lane = S.listenerMode ? null : secRows + chordRows + p.depth;
  for (const s of secs)
    if (!(s.text in S.sectionColors)) S.sectionColors[s.text] = TRACK_COLORS[ci++ % TRACK_COLORS.length];
  // P6: the Analyze layer's own rows, appended BELOW every section/chord
  // row — never interleaved with them, same "own row" discipline as
  // sections-vs-chords above. Normal + toggled on only; Learning (or the
  // layer being off) contributes zero rows, same as an empty annotation group.
  S.analysisChordLane = S.analysisKeyLane = null;
  let analysisRows = 0;
  if (S.analysisOn && appMode() === "normal" && !S.listenerMode) {
    const rowsSoFar = secRows + chRows;
    if (S.analysisBands.chords.length) { S.analysisChordLane = rowsSoFar + analysisRows; analysisRows++; }
    if (S.analysisBands.key) { S.analysisKeyLane = rowsSoFar + analysisRows; analysisRows++; }
  }
  S.STRIP_Y = BASE_RULER_H + (secRows + (S.listenerMode ? 0 : chRows) + analysisRows) * LANE_H +
            (songHasAudio() ? AUDIO_STRIP_H : 0); // clip spans ride under the ruler in every view
  S.RULER_H = S.STRIP_Y + STRIP_H; // + the playhead strip, always present, right above the notes
  studyAfterNotesChange(); // an open Analysis sheet follows every change to the layer (edit, undo, a song's notes landing)
  editorAfterNotesChange(); // so does a docked annotation window (a song's notes landing, an undo that removed what it shows)
}
finalizeNotesImpl = prof("finalizeNotes", finalizeNotesImpl); // ?perf=1 attribution (docs/split-plan.md §2.4) — see state.js's prof()
// A file may keep half a minute of silence before its song starts over: nobody waits that out between two songs. Past this
// many seconds of rest the song ends at the last bar that has a note, as it always did.
const CAPTURE_REST_SEC = 10;
// what the device's record of a captured song's game says of it: {secs: its length (0: no record), chip}
async function keptOf(key) {
  const rec = await idbNsfGet(key.slice(0, key.lastIndexOf("/")).split("/").pop()), tr = rec && rec.tracks && rec.tracks[key.slice(key.lastIndexOf("/") + 1).replace(/\.mid$/i, "")];
  return {secs: tr && tr.secs > 0 ? tr.secs : 0, chip: rec && rec.chip || Object.keys(CONSOLE_OF).find(c => key.startsWith("albums/" + CONSOLE_OF[c] + "/"))};
}
export async function loadNotes() {
  const gen = S.loadGen; // abandon if another song starts loading mid-fetch
  S.rollnotes = [];
  S.rollnotesReadOnly = false; S.rollnotesLockReason = null; S.rollnotesOrigin = null;
  S.fileFrame = null; S.fileTok = null;
  if (S.songKey) {
    try {
      // ?t= busts the Pages CDN (it caches ~10 min; a reload right after
      // Sync otherwise shows pre-sync annotations and looks like data loss)
      let res = await readData("analysis", notesBase() + ".rollnotes.json", true);
      if (!res.ok) res = await readData("analysis", notesBase() + ".rollnotes", true); // legacy
      let text = res.ok ? await res.text() : null;
      if (gen !== S.loadGen) return;
      text = lastSyncPrefer(S.songKey, text); // deploy-lag bridge (model/rollnotes.js)
      if (text !== null) {
        const parsed = parseRollnotes(text); // version/origin/readOnly live on THIS array (props a later .map/.filter won't carry) — read them now
        S.rollnotesReadOnly = !!parsed.readOnly;
        S.rollnotesLockReason = parsed.lockReason || null;
        S.rollnotesOrigin = parsed.origin || null;
        S.fileFrame = listFrame(parsed, S.song.ppq); // the FILE's frame, before tombstones and the local store (#1192 C2): the merge re-expresses the file from it, and every tombstone is written in it (data-safety B6)
        S.rollnotes = parsed.map(resolveNote);
        markFileIds(S.rollnotes, text); // each entry's identity as the file has it, before any reframe: what its tombstone names
        // the file's save stamp is the base this device's draft derives from.
        // It was only ever set by THIS device's own Publish, so any other
        // device tripped "newer save exists" on its first edit (Josh, the
        // fresh Xcode shell, Threnody II, 2026-09-27)
        // Only a song opened FROM the repo adopts it, and only for the .mid it
        // opened: a draft's base belongs to the open-time newer-save check
        // (adopting here masked a newer save, 2026-12-12), and an older .mid
        // from a device copy under a newer stamp would mask it the same way
        adoptRepoStamp(S.song, S.songKey, text, gen).catch(() => { /* unadopted: the next open's check decides */ });
        S.rollnotes = subtractTombstones(S.rollnotes, S.songKey); // (they only die for real on Sync)
        // version guard (docs/annotations-v2.md P3): a file written by a
        // newer Night Roll opens read-only — never silently, so he isn't
        // puzzled when an edit later refuses to publish
        if (S.rollnotesReadOnly) setInfo(S.rollnotesLockReason);
      }
      else if (localStorage.getItem("ff1roll-lastsync-" + S.songKey)) {
        // this device SYNCED annotations for this path before, yet the analysis
        // location now has none — likely repo/path drift, not "no notes yet".
        // Never render silently empty over that (advisor, 2026-08-17).
        setInfo("⚠ annotations were synced for this song before, but " +
                (cfg().analysisBase || "this site") + " has none at " + notesBase() + ".rollnotes.json — check Data locations");
      }
    } catch (err) { /* no sidecar */ }
    if (gen !== S.loadGen) return;
    const before = S.rollnotes.length;
    S.rollnotes = mergeLocalAdditions(S.rollnotes, S.songKey, S.fileFrame, S.song.ppq); // no file: null, the frame of what is there
    for (let i = before; i < S.rollnotes.length; i++) resolveNote(S.rollnotes[i]); // only the newly-merged ones need it — the rest were resolved above (finalizeNotes re-resolves all under the pickup anyway)
    if (PLAYER && isCaptureKey(S.songKey)) {
      // where the reading the device holds ends, for a console whose reading knows it (a SNES song's is only its tag's word)
      const song = S.song, snes = S.songKey.startsWith("albums/" + CONSOLE_OF.spc + "/"), {secs, chip} = snes ? {} : await keptOf(S.songKey);
      if (gen !== S.loadGen || S.song !== song) return;
      let last = 0;
      for (const tr of song.tracks) for (const n of tr.notes) last = Math.max(last, n.t + n.d);
      const at = secs ? secToTick(song, secs / S.playRate) : 0;
      const end = at > last * 0.2 ? at : null; // one part can run on long past the song's repeat; far less than the notes is no song's length
      song.capEnd = end && secs / S.playRate - tickToSec(song, last) <= CAPTURE_REST_SEC ? end : null; // currentLoop plays to it: the ruler's last bar can be longer
      S.rollnotes = captureLoopsOne(S.rollnotes, chip === "nsf" || chip === "gbs" ? last : 0, end, {song, counted: chip === "psf" || chip === "psf2"});
    }
  }
  finalizeNotes();
  buildScoreModel(); // key regions may have changed spelling/signatures
  updateSubtitle();
  draw();
}
// the file's stamp becomes a repo-opened song's base when the .mid on screen
// is the published one: the header's midHash names it, or (older files, no
// midHash) a busted, non-cached read of the .mid hashes the same (review H5)
export async function adoptRepoStamp(song, key, text, gen) {
  const stamp = rollnotesStamp(text);
  if (!song || !song.repoMidHash || !stamp || stamp <= (song.savedStamp || 0)) return false;
  let ok = false;
  const want = rollnotesMidHash(text);
  if (want) ok = want === song.repoMidHash;
  else {
    try {
      const r = await readData("songs", key, true);
      ok = !!(r && r.ok && !r.stale) && midHashOf(await r.arrayBuffer()) === song.repoMidHash;
    } catch (err) { ok = false; } // offline: unadopted — the next open's check asks or adopts
  }
  if (!ok || gen !== S.loadGen || S.song !== song) return false;
  song.savedStamp = stamp;
  return true;
}
export function reflectSongURL(path) { // the address bar always holds a shareable link: the song's path, no extension
  if (S.blind.quiet) return; // a blind test's tune: the address would say which (player/blind.js)
  try {
    // the iPad app (Capacitor) has no address bar and no 404.html redirect: a
    // path-form URL there made a resumed WebView reload at …/albums/…/song,
    // where css/ and src/ resolve under the song's folder and come back as
    // index.html — the app opened unstyled and dead (Josh #1117/#1118)
    const shell = typeof location !== "undefined" && location.protocol === "capacitor:";
    const u = new URL(/^albums\//.test(path) && !shell ? songShareURL(path) : S.APP_BASE); // local/ drafts don't exist for anyone else
    if (shell && /^albums\//.test(path)) u.searchParams.set("song", path);
    for (const [k, v] of new URL(location.href).searchParams) if (k !== "song" && k !== "album" && k !== "v") u.searchParams.set(k, v); // ?perf=1 etc. survive; album is set below, only while a run is actually on (never carried over stale)
    const era = eraForAddress(path);
    if (era) u.searchParams.set("v", era); // a song in two versions: the address opens the one that is on (never carried to another song)
    if (S.albumRun) u.searchParams.set("album", S.albumRun.album); // a run is on: the link reopens armed to it, not just this song
    u.hash = location.hash;
    history.replaceState(null, "", u);
  } catch (e) {}
}
// The Retro Player's words for a song that will not open or play (Retro review, 2026-12-24: "Cannot read properties of
// undefined (reading 'usq')" was on screen, cut off on an iPhone).
export const SONG_CANT_PLAY = "can't be played. Its file is damaged or incomplete.";
export function songCantPlay(title) { return "“" + title + "” " + SONG_CANT_PLAY; }
export const SONG_NOT_LOADED = "couldn't be loaded. Try it again."; // never fetched (offline, no answer): nothing is known about its file
export function songErrLost(err) { return (typeof navigator !== "undefined" && navigator.onLine === false) || /fetch|load failed|network/i.test(err && err.message || ""); }
export function songErrRaw(err) { return !!err && /^(Type|Range|Reference|Syntax)Error$/.test(err.name || ""); } // the program's own words, never a sentence for the screen
// Night Roll edits every song it opens, so a song of the shared catalogue opens only when its licence allows changes
// (retro-player#29 AC3). Every way of opening ends in loadSong, so this is the one gate. → the sentence to show, or "".
// A list that can not be read is a no: the licence is what allows it, never our not knowing. The Retro Player only plays.
export async function songNoEdit(path) {
  if (PLAYER || !String(path || "").startsWith(CATALOGUE_DIR)) return "";
  let cat = null;
  try { const r = await readData("songs", CATALOGUE_DIR + "catalogue.json"); cat = r.ok ? catalogueRead(await r.json(), CATALOGUE_DIR) : null; } catch (err) { /* offline: no list */ }
  return catalogueNoEdit((cat && cat.tracks.find(t => t.path === path)) || null);
}
export async function loadSong(path) {
  if (!PLAYER && String(path || "").startsWith(CATALOGUE_DIR)) { // before anything stops: the song that is open stays as it is
    const no = await songNoEdit(path);
    if (no) { setInfo(no); return false; }
  }
  if (S.gridDiv) { S.gridDiv = null; syncDurSeg(); } // a custom grid is per passage, never per session: it must not follow you to the next song
  stop();
  // an opened song starts at its top (setSong), so the Retro Player's paused spot goes now: its bar read the last
  // song's spot against the new song's length until its 500 ms poll caught the change — the thumb ran right, then
  // back, then the song started (Josh, 2026-12-03); the same song opened again starts at 0 too
  if (S.player) S.player.pausedAt = 0;
  S.songLoading = true;
  try {
    await loadSongInner(path);
  } catch (err) { // a failed open must SAY so (Josh, 2026-09-26, airplane mode: "it just hangs")
    if (PLAYER) { // a listener reads what it means, by the song's name; the program's own words go to the log
      logDebug("couldn't open " + path + ": " + (err && err.message || err));
      setInfo(songErrLost(err) ? "“" + songTitleOf(path) + "” " + SONG_NOT_LOADED : songCantPlay(songTitleOf(path)));
      return false;
    }
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    setInfo("couldn't open " + songTitleOf(path) + (offline ? " — you're offline and it isn't on this device yet; songs are kept as you open them (and all of them after one online launch)" : " — " + (err && err.message || "fetch failed")));
    return false; // said in the info strip; not an app error for the ⚠ log
  } finally {
    S.songLoading = false;
    if (S.pendingPlay) { // play pressed mid-load: honor it now the song is real — and its notes
      S.pendingPlay = false; // (the loop: directive arrives with them; playing before it wrapped the whole song)
      const ready = S.song && S.song.notesReady ? S.song.notesReady : Promise.resolve();
      ready.then(() => play(0)).catch(() => { /* audio context refusal */ });
    }
  }
}
export async function loadSongInner(path) {
  path = movedSongKey(path); // a song renamed in the repo opens where it lives now (base.js MOVED_SONGS)
  const draftRaw = LINK_SONGS ? null : songLS.getItem("ff1roll-draft-" + path); // a linked song never meets this device's drafts
  if (draftRaw) {
    // cross-device freshness (Josh, 2026-08-16): a Save from another machine
    // stamps the repo file; if it's newer than this draft's base, the draft
    // must not silently mask it
    let d = null;
    try { d = JSON.parse(draftRaw); } catch (err) {}
    if (d && d.tracksRef && !d.tracks) { // an import's notes live in IndexedDB
      if (path.startsWith("local/")) d = await localDraftTracks(path, d);
      else d.tracks = (await idbDraftGet(path)) || [];
    }
    let repoStamp = 0, rollText; // rollText: handed to the chop check so it isn't read twice (undefined = unread)
    try {
      const r = await readData("analysis", path.replace(/\.mid$/, "") + ".rollnotes.json", true);
      if (r.ok) { rollText = await r.text(); repoStamp = rollnotesStamp(rollText); } // v2 "stamp", v1 "saved" (reading only "saved" let every stale draft win, 2026-12-12)
      else if (r.status === 404) rollText = "";
    } catch (err) { /* offline / not yet saved: draft wins */ }
    if (d && repoStamp > (d.savedStamp || 0)) {
      // another device published after this draft's base (or the base is
      // unknown). The stamp only says "look"; the music decides, and only
      // music verified to be the published file's (docs/plans/
      // 2026-12-12-newer-save-step-b.md). Nothing here deletes: the copy not
      // taken stays in File → Versions…
      await newerSaveOpen(path, d, repoStamp, rollText);
      return;
    }
    if (d) { // draft is the newest known state
      // a draft from before the fingerprint: read the published .mid once so an
      // edit undone back to it stops counting as "edited since last save"
      const said = await legacyChopRepairSafe(path, d, rollText); // first: the fingerprint compares music, never an older build's carve
      await draftFingerprint(path, d, repoStamp);
      openDraftDoc(d, path);
      if (said) { setInfo(said); logDebug(said); }
      return;
    }
  }
  const gen = ++S.loadGen;
  const res = await readData("songs", path);
  if (!res.ok) throw new Error("fetch failed: " + path);
  const buf = await res.arrayBuffer();
  if (gen !== S.loadGen) return; // a newer song load superseded this one
  const parsed = parseMidi(buf, {trust: path.startsWith("albums/imports/")}); // an import album's file is our own writing: no corrupt-file guards
  parsed.repoMidHash = midHashOf(buf); // opened from the repo: loadNotes may adopt the file's stamp (only for this .mid)
  setSong(parsed, path);
}
// The newer-save decision, when the published stamp is newer than the
// draft's base. Read failed → the draft opens, nothing adopted (asked at a
// later open). Same music → the stamp is adopted, no question. Different
// music: a clean draft takes the newer save; a dirty one asks (gold = keep).
// Taking the newer save first keeps this device's copy as a safety Version
// (read back, never evicted); if that fails, nothing is removed.
export async function newerSaveOpen(path, d, repoStamp, rollText) {
  const title = songTitleOf(path);
  // bug 2 (B3) first: an older build's chopped VIEW draft becomes the whole
  // song on evidence, so the compare below sees music, not a carve (review minor)
  const said = await legacyChopRepairSafe(path, d, rollText);
  const storedRaw = songLS.getItem("ff1roll-draft-" + path); // the draft as it stands after the repair (H7 compares against it)
  const keepDraft = async (line, persist) => {
    if (persist) { try { draftWrite(path, d); } catch (err) { /* full: asked again next open */ } }
    openDraftDoc(d, path);
    const msg = [line, said].filter(Boolean).join(" · ");
    if (msg) { setInfo(msg); logDebug(msg); }
  };
  // an album run (or an album export) never asks and adopts nothing: the next deliberate open asks
  if (S.albumRun || S.exportRun) return keepDraft("draft kept — a newer save of " + title + " exists on the repo");
  if (d.tracksRef && !(d.tracks && d.tracks.length)) { logDebug("newer-save check for " + title + ": this device's notes didn't read back — the draft opens; asked at a later open"); return keepDraft(null); } // an empty IndexedDB read is a failed read, not different music (review M8)
  const got = await readPublishedMid(path, rollText);
  if (!got.ok) { logDebug("newer-save check for " + title + ": " + got.why + " — the draft opens; asked at a later open"); return keepDraft(null); }
  const same = auditSameMusic(d, got.pub).same; // the notes and what they sound through (controllers, pan, note shapes)
  if (same) { // identical music: nothing to choose; the draft now derives from that save
    d.savedStamp = repoStamp; d.dirty = false; d.pubSig = musicSig(d);
    delete d.midSig; // the repo's .mid is another writer's bytes: the next Publish writes its own (code review B3)
    return keepDraft(null, true);
  }
  // silent only for a draft known to be published as it stands; a restored
  // or migrated Version (no dirty/pubSig) asks instead (code review H4)
  // — and for an older build's chopped copy that is exactly the published
  // song's view: the newer save is the same music, whole
  let useNewer = (d.dirty === false && !!d.pubSig) || (d.whole === "assumed" && auditIsPublishedView(path, d, rollText, got.pub));
  if (!useNewer) {
    const known = (d.savedStamp || 0) > 0;
    useNewer = !(await appConfirm(known ? "NEWER SAVE EXISTS" : "TWO COPIES DIFFER",
      known ? "Another device published " + title + " after this device's copy was made. If you use the newer save, this device's copy stays in File → Versions…"
            : "This device's copy of " + title + " differs from the published one; it isn't known which is newer. If you use the published copy, this device's copy stays in File → Versions…",
      "Keep this device's copy",
      known ? "Use the newer save" : "Use the published copy"));
  }
  if (!useNewer) { // kept knowingly: asked once, not on every launch; unpublished against the newer save, so the next Publish writes the .mid
    d.savedStamp = repoStamp; d.dirty = true; d.pubSig = null; delete d.midSig;
    return keepDraft(null, true);
  }
  // the draft changed while the check read or asked (a save under the same
  // key): decide again on what is stored now (code review H7)
  if (songLS.getItem("ff1roll-draft-" + path) !== storedRaw) { logDebug("newer-save check for " + title + ": the draft changed meanwhile — checking again"); return loadSongInner(path); }
  // stamped with the save it was set aside against, so going back to it is not undone by the next open's check
  const {midSig, ...rest} = d; // the set-aside copy is unpublished: no pubSig, no midSig, so Go back shows ● and Publish writes its .mid (code review B3)
  const kept = await pushVersionDoc(path, NEWER_SAVE_LABEL, {...rest, savedStamp: repoStamp, dirty: true, pubSig: null}, true);
  if (!kept) return keepDraft("a newer save of " + title + " exists — this device's copy was kept because it could not be set aside (storage full)");
  const edits = songLS.getItem("ff1roll-edits-" + path);
  if (edits !== null) { // retired (read back) before anything is removed; a full store keeps everything and the draft opens
    const rk = "ff1roll-retired-edits-" + path + "@" + Date.now();
    try { songLS.setItem(rk, edits); } catch (err) { /* checked below */ }
    if (songLS.getItem(rk) !== edits) return keepDraft("a newer save of " + title + " exists — this device's copy was kept because it could not be set aside (storage full)");
    songLS.removeItem("ff1roll-edits-" + path);
  }
  // his unpublished annotations and tombstones stay: loadNotes merges them onto the newer file.
  // The IndexedDB record is left for the next saveDraft to overwrite (never idbDraftDelete).
  songLS.removeItem("ff1roll-draft-" + path);
  songLS.removeItem("ff1roll-ts-" + path);
  ++S.loadGen;
  const parsed = parseMidi(got.bytes.buffer.slice(got.bytes.byteOffset, got.bytes.byteOffset + got.bytes.byteLength), {trust: path.startsWith("albums/imports/")}); // the bytes compared, never a second fetch
  parsed.repoMidHash = midHashOf(got.bytes);
  setSong(parsed, path);
  S.song.savedStamp = repoStamp;
  const msg = [title + ": using the newer save from another device — this device's copy is in File → Versions… (" + NEWER_SAVE_LABEL + ")", said].filter(Boolean).join(" · ");
  setInfo(msg); logDebug(msg);
}
export const NEWER_SAVE_LABEL = "Before the newer save";
export function setSong(parsed, key) {
  if (!(parsed && parsed.tracks && parsed.tempos && parsed.tempos.length)) throw new Error("it holds no music that can be read"); // before anything is touched: the open song stays whole
  undoFlush(); // the outgoing song's history reaches disk before its stacks are cleared below
  studyBeforeSongChange(); // FIRST, while S.songKey/S.rollnotes are still the outgoing song's: an open Analysis-sheet answer box is committed to the song it was written on, never the next one
  editorBeforeSongChange(); // likewise first: an unsaved docked annotation draft is dropped by name, never carried to the next song's bars
  S.loadGen++; // covers the local-file path: invalidate any in-flight catalog load
  S.cmp = null; if (typeof cmpBar === "function") cmpBar(); // compare belongs to one song
  const keyChanged = S.songKey !== key; // reopening the same song (a Version restore) keeps its open folders
  S.song = parsed;
  S.song.baseTempos = S.song.tempos.map(t => ({...t})); // tempo: directives rebuild from this
  S.songKey = key;
  if (!S.exportRun) rememberRecentSong(key); // (an album export's flip through the songs is not him opening them) File ▾ → Open Recent: every real song-open converges here (loadSongInner, openDraftDoc, createComposition, forkCurrentSong) — isUnsaved/LINK_SONGS guards live inside it
  S._laneTop = null; S._kitSlots = null; // lane re-docks per song; a lane: annotation may pin it in loadNotes
  S._has32 = null;
  S.editRedo = [];
  S.dupPending = null; // clone bookkeeping never crosses songs
  S.rangeSel = rangeSelRestore(key); // the ruler range is per song — but THIS song's survives a relaunch (Josh, 2026-10-03)
  S.tapBand = {n: null, t: 0};
  S.seam = null; S.seamPending = null; // a seam belongs to one song
  // P6: the Analyze layer is a per-song VIEW computation — a different song
  // means stale bands, so it goes off rather than carry the wrong song's
  // reading (same "off by default" discipline as a fresh session)
  if (S._analysisTimer) { clearTimeout(S._analysisTimer); S._analysisTimer = null; }
  S.analysisOn = false;
  S.analysisBands = {chords: [], key: null};
  S.analysisChordLane = S.analysisKeyLane = null;
  S.analyzeTarget = null;
  S.drTakes = []; S.drActive = -1; // Drummer takes replay against THIS song's notes
  if (S.drAud) { S.drAud.open = false; S.drAud.entry = null; S.drAud.loopTouched = false; S.drAud.template = null; S.drAud.line = ""; } // a new song ends any audition (its notes untouched)
  pwSongChanged(); // Write part: the round ends, its jobs on the Mac are cancelled, notes untouched
  S.declaredTs = null; S.declaredPickup = null; // meter and pickup reset to neutral until this song's notes declare one
  S.selNote = null;
  S.selClip = null;
  stretchCache.clear(); // stretched takes belong to one song
  S.editUndo = []; // undo history belongs to ONE song — stale entries would mutate the wrong notes
  S.captureBuf = []; // a phrase noodled over the last song is not this song's
  playGateTick.queued = false; // a play queued while the last song loaded is not for this one
  S.trackState = S.song.tracks.map(() => ({muted: false, solo: false}));
  S.selTrack = 0;
  S.trackPick = null; // select mode belongs to one song's tracks
  S.viewOnly = null; S.viewOnlyPrev = null; S.viewOnlyGroup = null; // a group's Only view never outlives the song it was tapped in
  if (keyChanged) { S.era = null; if (S.linkEra && S.linkEra.path !== key) S.linkEra = null; } // the version that was on belongs to the last song
  if (keyChanged) S.groupOpen.clear(); // folders start closed in every song (an automatic "Sample 23" recurs across a game)
  loadEdits();
  // raw snapshot (post-edits) that chop directives carve a view out of
  S.song.rawNotes = S.song.tracks.map(tr => tr.notes.map(n => ({...n})));
  S.chopS = 0; S.chopE = null; S.appliedChop = null;
  updateSongMeta();
  S.playCursor = 0;
  S.lastSubtitle = undefined;
  safetyBaseHere(); // the song as opened: a big first change keeps it as a safety Version (#1371)
  computeSongEnd();
  fitView();
  renderTrackbar();
  autoGroupsWatch();
  updateEditBtnVis();
  buildScoreModel();
  clampView();
  setInfo("tap a note");
  draw();
  S.song.notesReady = loadNotes(); // awaited by anything that must see the loop: directive before playing
  { // Show only once saved hide=1 on every other track (before 2026-12-01). Those
    // could be real hides, so say so and leave them — the group's hold menu unhides in one tap.
    const opened = S.song;
    Promise.resolve(S.song.notesReady).then(() => {
      if (S.song !== opened) return;
      // an open Mixer (reopened at launch, or left open across songs) drew before the annotations loaded: draw it
      // again now, so its volumes and effects are the song's (#62 UI review)
      if (mixerIsOpen()) renderMixer();
      const g = showOnlyLeftover();
      if (g) setInfo(savedHiddenTracks().length + " tracks are saved hidden — every track but " + g.name + " (the old Show only saved that). Hold " + g.name + " › Unhide to bring them back");
    }).catch(() => {});
  }
  // the AI panel stays open (docked) across song changes: its ♪ tab and log
  // follow the song, not just on open (Josh, 2026-09-29: "Another Arni
  // Village" over Termina). By id: boot reaches here before asksheet's const.
  const ask = document.getElementById("asksheet");
  if (ask && ask.classList.contains("on")) { try { askModeButtons(); askRender(); } catch (err) { /* too early in boot: openAsk renders it */ } }
  if (!S.wmRestored && typeof setTimeout === "function") setTimeout(wmRestoreOpen, 0); // the windows open at last launch come back once the first song is in
  if (typeof setTimeout === "function") setTimeout(askForwardOnSong, 0); // a Worker message waiting for THIS song's chat (#1189) goes out once the load has settled
}
export function fitViewImpl() { // on song load: the whole song flush on screen (= the zoom-out floor) — unless this song has a view of its own to come back to
  if (S.viewMode === "score") { S.view.x = -SCORE_INTRO_W; S.view.y = 0; return; }
  if (!viewRestore()) fitViewWhole();
}
export function fitViewWhole() { // the whole song on screen: a first open, and the Retro Player's Reset zoom (player/lanes.js)
  const wrap = document.getElementById("rollwrap");
  if (wrap) S.player.rollSeen = {key: S.songKey, h: wrap.clientHeight, w: wrap.clientWidth, ruler: S.RULER_H, all: true, wide: true}; // player.js playerRollFit: a box or a ruler that changes size from here is fitted again
  S.view.pxq = pxqFloor();
  S.view.rowH = Math.max(rowHFloor(), songFitRowH()); // the song framed; the player's floor (the whole keyboard) can sit below it
  S.view.x = 0;
  // tracks view has no pitch scroll: the roll's fit put the lanes above the
  // screen after a reload in Tracks (first finalizeNotes re-fits, unclamped)
  S.view.y = S.viewMode === "tracks" ? 0 : (topRow() - dispPitchExtent().hi - ROLL_AIR) * S.view.rowH;
}
// playback speed slider: 25–200% of the song's own tempo, persists across songs
export function updateSongMetaImpl() { // bpm label shows what you actually hear
  if (!S.song) return;
  const native = Math.round(shownBpm(6e7 / S.song.tempos[0].usq)); // the music's beat on a capture's own grid (the LCD's and ✦ Ask's number)
  const eff = Math.round(native * S.playRate);
  document.getElementById("songmeta").textContent =
    (S.playRate === 1 ? native + "bpm" : eff + "bpm (native " + native + ")") +
    (S.declaredTs ? " · " + S.declaredTs[0] + "/" + S.declaredTs[1] : "");
}
export async function openDraft(key) {
  key = movedSongKey(key);
  const d = await draftRead(key);
  if (!d) { setInfo("⚠ that draft is gone from this device"); return; }
  const said = await legacyChopRepairSafe(key, d); // bug 2 (B3) — also every Go back to a Version from before `whole: 1`
  openDraftDoc(d, key);
  if (said) { setInfo(said); logDebug(said); }
}
export function openDraftDoc(d, key) {
  stop(); // a looping chip buffer would otherwise play the OLD song under the new roll
  const parsed = {ppq: d.ppq, timesig: d.timesig,
    ...(d.source ? {source: d.source} : {}), // the file's OWN meter/key history (docs/declared-vs-learner-spec.md) — carried through so Check vs file still works after a reopen
    tempos: d.tempos.map(t => ({...t})),
    tracks: d.tracks.map(tr => ({name: tr.name,
      ...(tr.midiPan !== undefined ? {midiPan: tr.midiPan} : {}), // so previewing a draft sounds the way the publish will
      ...(tr.kit ? {kit: true} : {}),
      ...(tr.kitFrom ? {kitFrom: tr.kitFrom} : {}), // the capture's kitmap: GM key -> the game's captured key
      ...(tr.inst != null ? {inst: tr.inst} : {}), // the capture's instrument mark (inst:<n>): what PS1 / PS2 automatic groups read
      ...ctlCopy(tr), // channel controllers, likewise
      ...(tr.offset ? {offset: tr.offset} : {}),
      ...(tr.srcIndex !== undefined ? {srcIndex: tr.srcIndex} : {}), // docs/declared-vs-learner-spec.md phase 2: how source.metas reattaches after edits
      notes: tr.notes.map(n => ({...n}))}))};
  setSong(parsed, key); // rollnotes ride the normal sidecar + local-notes path
  S.song.savedStamp = d.savedStamp || 0;
  S.song.pubSig = d.pubSig || null;
  S.song.wholeAssumed = d.whole === "assumed"; // kept through every save (code review M4)
  safetyBaseHere(); // again, with the draft's own stamps (draftDoc reads them)
  if (S.song.overlayFold) saveDraft(); // an old build's overlay was merged in: the draft takes it now (stamps above first — draftDoc reads them)
  S.currentPath = key;
  rememberLastSong(key);
  reflectSongURL(key);
  updateSongBtn();
  undoRestore(key).then(back => { if (back) updateEditButtons(); }); // its saved undo history comes back if the song still matches it (model/undo-persist.js)
  seamRereadSoon(key, d); // a capture from before the loop-seam fix reads its notes once more, behind the open (import/capture.js)
}
