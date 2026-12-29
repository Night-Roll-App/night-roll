// src/devtools.js — e2e mirror (docs/split-plan.md §3.4). page.evaluate
// reads/calls bare names (song, draw(), …) that lived in the global lexical
// scope of the old classic <script>; a module's top-level bindings are NOT
// window properties, so without this an e2e spec written against the old
// app would throw ReferenceError on every one of those. exposeGlobals()
// defines a window accessor for every export of every module (a new module
// needs its "import * as" line here too — tests/modules.test.mjs's rule-8
// check enforces this list stays complete).
//
// Named exports are GET only (§3.4): an ES module's exported binding is a
// live READ reference to importers, but importers cannot assign it — only
// the declaring module can. tools/split/check-e2e-globals.mjs proves no
// spec needs more.
//
// `S` (step 1's promote-state.mjs, src/state.js) is two-way: every field gets
// BOTH get and set, mirroring tests/harness.mjs's scopeProxy (§3.2) — real
// e2e specs assign bare names too (`playCursor = …`, `rollnotes = …`), and
// since step 1 those names are `S` fields.
//
// Never touches production unless window.__NR_EXPOSE is set
// (tests/e2e/helpers.mjs sets it before navigation) — left off by default
// so an un-imported name fails loudly instead of silently resolving through
// window.
import * as edition from "./edition.js";
import * as systems from "./systems.js";
import * as icons from "./ui/icons.js";
import * as controls from "./ui/controls.js";
import * as piano from "./ui/piano.js";
import * as midiParse from "./midi/parse.js";
import * as midiWrite from "./midi/write.js";
import * as theoryChords from "./theory/chords.js";
import * as theoryKey from "./theory/key.js";
import * as theoryOwnBeat from "./theory/own-beat.js";
import * as modelTuplets from "./model/tuplets.js";
import * as modelKitNotes from "./model/kit-notes.js";
import * as modelEras from "./model/eras.js";
import * as modelPartClef from "./model/part-clef.js";
import * as theoryFactsCommon from "./theory/facts/common.js";
import * as theoryFactsPattern from "./theory/facts/pattern.js";
import * as theoryFactsForm from "./theory/facts/form.js";
import * as theoryFactsMelody from "./theory/facts/melody.js";
import * as theoryFactsRhythm from "./theory/facts/rhythm.js";
import * as theoryFactsBass from "./theory/facts/bass.js";
import * as theoryFactsVoices from "./theory/facts/voices.js";
import * as theoryFactsFormat from "./theory/facts/format.js";
import * as theoryHarmonyRoman from "./theory/harmony/roman.js";
import * as theoryHarmonyCadence from "./theory/harmony/cadence.js";
import * as theoryHarmonyNct from "./theory/harmony/nct.js";
import * as theoryHarmonyModulation from "./theory/harmony/modulation.js";
import * as modelCatalog from "./model/catalog.js";
import * as modelGrid from "./model/grid.js";
import * as modelEdits from "./model/edits.js";
import * as modelRollnotes from "./model/rollnotes.js";
import * as platformBase from "./platform/base.js";
import * as platformMode from "./platform/mode.js";
import * as platformUsage from "./platform/usage.js";
import * as platformStorage from "./platform/storage.js";
import * as platformSongstore from "./platform/songstore.js";
import * as platformFolder from "./platform/folder.js";
import * as platformCatalogue from "./platform/catalogue.js";
import * as platformNative from "./platform/native.js";
import * as audioEngine from "./audio/engine.js";
import * as audioFx from "./audio/fx.js";
import * as audioVoices from "./audio/voices.js";
import * as audioTransport from "./audio/transport.js";
import * as audioSeam from "./audio/seam.js";
import * as audioCapcore from "./audio/capcore.js";
import * as audioChip from "./audio/chip.js";
import * as audioChipStream from "./audio/chip-stream.js";
import * as audioChipPitch from "./audio/chip-pitch.js";
import * as audioClips from "./audio/clips.js";
import * as audioMetronome from "./audio/metronome.js";
import * as audioBounce from "./audio/bounce.js";
import * as audioLoudness from "./audio/loudness.js";
import * as audioLevels from "./audio/levels.js";
import * as audioVolumeLog from "./audio/volume-log.js";
import * as modelSong from "./model/song.js";
import * as modelSelection from "./model/selection.js";
import * as modelNoteshape from "./model/noteshape.js";
import * as modelPatch from "./model/patch.js";
import * as modelKitGuess from "./model/kit-guess.js";
import * as modelProvenance from "./model/provenance.js";
import * as modelAlbumOrder from "./model/album-order.js";
import * as modelVersions from "./model/versions.js";
import * as modelUndoPersist from "./model/undo-persist.js";
import * as modelJobs from "./model/jobs.js";
import * as importHub from "./import/hub.js";
import * as importZip from "./import/zip.js";
import * as importArchive from "./import/archive.js";
import * as playerPlayer from "./player/player.js";
import * as playerScopes from "./player/scopes.js";
import * as playerDiscover from "./player/discover.js";
import * as playerLanes from "./player/lanes.js";
import * as playerBlindGame from "./player/blind-game.js";
import * as playerFront from "./player/front.js";
import * as playerFindNicks from "./player/find-nicks.js";
import * as playerFindMatch from "./player/find-match.js";
import * as playerFind from "./player/find.js";
import * as playerBlind from "./player/blind.js";
import * as importCapwork from "./import/capwork.js";
import * as importImportCheck from "./import/import-check.js";
import * as importReadAgain from "./import/read-again.js";
import * as importLevelAhead from "./import/level-ahead.js";
import * as importSongCheck from "./import/song-check.js";
import * as playerNowplaying from "./player/nowplaying.js";
import * as playerHelpCorpus from "./player/help-corpus.js";
import * as playerHelpPrompt from "./player/help-prompt.js";
import * as playerHelpModel from "./player/help-model.js";
import * as playerCloud from "./player/cloud.js";
import * as playerCloudState from "./player/cloud-state.js";
import * as playerCoversMatch from "./player/covers-match.js";
import * as playerCovers from "./player/covers.js";
import * as playerSpace from "./player/space.js";
import * as playerListen from "./player/listen.js";
import * as playerRating from "./player/rating.js";
import * as playerLists from "./player/lists.js";
import * as importCapture from "./import/capture.js";
import * as importStems from "./import/stems.js";
import * as askPartWriter from "./ask/part-writer.js";
import * as uiPartTakes from "./ui/part-takes.js";
import * as syncPublish from "./sync/publish.js";
import * as genDrummer from "./gen/drummer.js";
import * as genAround from "./gen/around.js";
import * as genMarch from "./gen/march.js";
import * as uiAudition from "./ui/audition.js";
import * as uiGroups from "./ui/groups.js";
import * as genBassist from "./gen/bassist.js";
import * as genAnalysis from "./gen/analysis.js";
import * as renderRoll from "./render/roll.js";
import * as renderTracks from "./render/tracks.js";
import * as renderScore from "./render/score.js";
import * as renderScorePrint from "./render/score-print.js";
import * as renderInstrument from "./render/instrument.js";
import * as renderCof from "./render/cof.js";
import * as renderCompare from "./render/compare.js";
import * as inputGestures from "./input/gestures.js";
import * as inputRecord from "./input/record.js";
import * as inputMic from "./input/mic.js";
import * as inputKeyboard from "./input/keyboard.js";
import * as askBackend from "./ask/backend.js";
import * as askRelay from "./ask/relay.js";
import * as askConnect from "./ask/connect.js";
import * as askConnectProviders from "./ask/connect-providers.js";
import * as askTools from "./ask/tools.js";
import * as askActions from "./ask/actions.js";
import * as askContext from "./ask/context.js";
import * as askBridge from "./ask/bridge.js";
import * as askShots from "./ask/shots.js";
import * as askSheet from "./ask/sheet.js";
import * as askClient from "./ask/client.js";
import * as askHost from "./ask/host.js";
import * as askAnnotate from "./ask/annotate.js";
import * as askForward from "./ask/forward.js";
import * as askHistory from "./ask/history.js";
import * as askPush from "./ask/push.js";
import * as uiMacDictation from "./ui/mac-dictation.js";
import * as uiChrome from "./ui/chrome.js";
import * as uiTrackbar from "./ui/trackbar.js";
import * as uiMixer from "./ui/mixer.js";
import * as uiVoiceMenu from "./ui/voice-menu.js";
import * as uiNotes from "./ui/notes.js";
import * as uiMoreApps from "./ui/more-apps.js";
import * as playerOpenIn from "./player/open-in.js";
import * as uiNoteEditor from "./ui/note-editor.js";
import * as uiStudySheet from "./ui/study-sheet.js";
import * as uiCoachSheet from "./ui/coach-sheet.js";
import * as modelCoachComments from "./model/coach-comments.js";
import * as uiSheets from "./ui/sheets.js";
import * as uiWm from "./ui/wm.js";
import * as uiVellane from "./ui/vellane.js";
import * as sessionSong from "./session/song.js";
import * as sessionAlbum from "./session/album.js";
import * as sessionFiles from "./session/files.js";
import * as sessionBoot from "./session/boot.js";
import * as sessionExportAll from "./session/export-all.js";
import * as sessionSaveAudit from "./session/save-audit.js";
import * as sessionExportScore from "./session/export-score.js";
import * as exportMusicxml from "./export/musicxml.js";
import * as exportTab from "./export/tab.js";
import * as platformExportCore from "./platform/export-core.js";
import * as platformZipWrite from "./platform/zip-write.js";
import * as audioStems from "./audio/stems.js";
import * as sessionExportAudio from "./session/export-audio.js";
import * as sessionSuno from "./session/suno.js";
import * as uiPerf from "./ui/perf.js";
import * as platformSw from "./platform/sw.js";
import * as hooks from "./hooks.js";
import * as wire from "./wire.js";
import { S } from "./state.js";

export function exposeGlobals() {
  // built inside the function, not as a top-level initializer (check.mjs
  // rule 4): nothing here is evaluation-order-sensitive, but keeping the
  // object literal out of top-level init code is the same discipline §2.2
  // asks of every other module, free to apply here too.
  const MODULES = { edition, systems, icons, controls, piano, midiParse, midiWrite, theoryChords, theoryKey, theoryOwnBeat, modelTuplets, modelKitNotes, modelEras, modelPartClef,
                     theoryFactsCommon, theoryFactsPattern, theoryFactsForm, theoryFactsMelody, theoryFactsRhythm, theoryFactsBass, theoryFactsVoices, theoryFactsFormat,
                     theoryHarmonyRoman, theoryHarmonyCadence, theoryHarmonyNct, theoryHarmonyModulation,
                     modelCatalog, modelGrid, modelEdits, modelRollnotes,
                     platformBase, platformMode, platformUsage, platformStorage, platformSongstore, platformCatalogue, platformFolder, platformNative,
                     audioEngine, audioFx, audioVoices, audioTransport, audioSeam, audioCapcore,
                     audioChip, audioChipStream, audioChipPitch, audioClips, audioMetronome, audioBounce, audioLoudness, audioLevels, audioVolumeLog,
                     modelSong, modelSelection, modelNoteshape, modelPatch, modelKitGuess, modelProvenance, modelAlbumOrder, modelVersions, modelUndoPersist, modelJobs,
                     importHub, importZip, importArchive, importCapture, importStems, askPartWriter, uiPartTakes, playerPlayer, playerScopes, playerDiscover, playerLanes, playerBlindGame, playerBlind, playerFront, playerFindNicks, playerFindMatch, playerFind, importCapwork, importImportCheck, importReadAgain, importLevelAhead, importSongCheck, playerNowplaying, playerHelpCorpus, playerHelpPrompt, playerHelpModel, playerCloud, playerCloudState, playerCoversMatch, playerCovers, playerSpace, playerListen, playerRating, playerLists, syncPublish,
                     genDrummer, genAround, genMarch, uiAudition, uiGroups, genBassist, genAnalysis,
                     renderRoll, renderTracks, renderScore, renderScorePrint, renderInstrument, renderCof, renderCompare,
                     inputGestures, inputRecord, inputMic, inputKeyboard,
                     askBackend, askRelay, askConnect, askConnectProviders, askTools, askActions, askContext, askBridge, askShots, askSheet, askClient, askHost, askAnnotate, askForward, askHistory, askPush, uiMacDictation,
                     uiChrome, uiTrackbar, uiMixer, uiVoiceMenu, uiNotes, uiMoreApps, playerOpenIn, uiNoteEditor, uiStudySheet, uiCoachSheet, modelCoachComments, uiSheets, uiWm, uiVellane,
                     sessionSong, sessionAlbum, sessionFiles, sessionBoot, sessionExportAll, sessionSaveAudit, sessionExportScore, exportMusicxml, exportTab, platformExportCore, platformZipWrite, audioStems, sessionExportAudio, sessionSuno, uiPerf, platformSw,
                     hooks, wire };
  for (const ns of Object.values(MODULES)) {
    for (const name of Object.keys(ns)) {
      if (name in window) continue; // never shadow a real browser global
      Object.defineProperty(window, name, { configurable: true, enumerable: true, get: () => ns[name] });
    }
  }
  // S's fields (src/state.js) — two-way, so `song = …`/`mode = …` in a
  // page.evaluate() keep working after step 1 moved those names onto S.
  for (const name of Object.keys(S)) {
    if (name in window) continue; // never shadow a real browser global
    Object.defineProperty(window, name, {
      configurable: true, enumerable: true,
      get: () => S[name],
      set: (v) => { S[name] = v; },
    });
  }
}
