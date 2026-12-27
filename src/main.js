// src/main.js — entry point (docs/split-plan.md §1/§4 step 15, docs/
// split-phase2-plan.md §4). Wiring only: install the upcall ports, run every
// module's init*() in the ORIGINAL top-level order of the one-file app
// (tests/boot-order.test.mjs holds that order, statement by statement),
// then boot(). The devtools mirror is gated so production never pays for it
// (§3.4). Nothing else in src/ has a top-level side effect (check.mjs rule 4).
import { installHooks } from "./wire.js";
import { exposeGlobals } from "./devtools.js";
import { initSystemNames } from "./systems.js";
import { initBase1, initBase2 } from "./platform/base.js";
import { initMode1 } from "./platform/mode.js";
import { initSw1 } from "./platform/sw.js";
import { initUsage1 } from "./platform/usage.js";
import { initSaveAudit1 } from "./session/save-audit.js";
import { initRoll1 } from "./render/roll.js";
import { initEngine1, initEngine2 } from "./audio/engine.js";
import { initTransport1 } from "./audio/transport.js";
import { initGestures1, initGestures2 } from "./input/gestures.js";
import { initRecord1 } from "./input/record.js";
import { initMic } from "./input/mic.js";
import { initKeyboard1, initKeyboard2 } from "./input/keyboard.js";
import {
  initChrome1, initChrome2, initChrome3, initChrome4, initChrome5, initChrome6, initChrome7, initChrome8,
  initChrome9, initChrome10, initChrome11, initChrome12, initChrome13, initChrome14, initChrome15, initChrome16,
} from "./ui/chrome.js";
import { initTrackbar1 } from "./ui/trackbar.js";
import { initVoiceMenu1 } from "./ui/voice-menu.js";
import { initGroups1 } from "./ui/groups.js";
import { initNotes1, initNotes2, initNotes3 } from "./ui/notes.js";
import { initStudySheet1 } from "./ui/study-sheet.js";
import { initCoachSheet1 } from "./ui/coach-sheet.js";
import { initNoteEditor1, initNoteEditor2, initNoteEditor3, initNoteEditor4, initNoteEditor5, initNoteEditor6 } from "./ui/note-editor.js";
import { initAudition1 } from "./ui/audition.js";
import { initSheets1, initSheets2, initSheets3, initSheets4, initSheets5, initSheets6, initSheets7, initSheets8, initSheets9 } from "./ui/sheets.js";
import { initWm1, initWm2 } from "./ui/wm.js";
import { initVellane1 } from "./ui/vellane.js";
import { initPerf1, initPerf2 } from "./ui/perf.js";
import { initHub1 } from "./import/hub.js";
import { initCapture1 } from "./import/capture.js";
import { initStems1 } from "./import/stems.js";
import { initPartWriter1 } from "./ui/part-takes.js";
import { initExport1 } from "./session/export-score.js";
import { initExportAudio1 } from "./session/export-audio.js";
import { initSuno1 } from "./session/suno.js";
import { initPublish1, initPublish2, initPublish3 } from "./sync/publish.js";
import { initBackend1 } from "./ask/backend.js";
import { initSheet1, initSheet2, initSheet3 } from "./ask/sheet.js";
import { initBridge1, initBridge2 } from "./ask/bridge.js";
import { initPush1 } from "./ask/push.js";
import { initRelay1 } from "./ask/relay.js";
import { initConnect } from "./ask/connect.js";
import { initAnnotate1 } from "./ask/annotate.js";
import { initAlbum1 } from "./session/album.js";
import { initPlayer1 } from "./player/player.js";
import { initScopes1 } from "./player/scopes.js";
import { initDiscover1 } from "./player/discover.js";
import { initFind1 } from "./player/find.js";
import { initBlind1 } from "./player/blind.js";
import { initLanes1 } from "./player/lanes.js";
import { initSongstore1 } from "./platform/songstore.js";
import { initBoot1, boot } from "./session/boot.js";

installHooks(); // docs/split-phase2-plan.md §1 M1: before any init*() / top-level effect — every S.hooks port throws if called first
initSystemNames(); // index.html's own system names, before any window can open
initBase1();
initBoot1();
initMode1();
initPerf1();
initRoll1();
initBase2();
initChrome2();
initTrackbar1();
initNoteEditor1();
initSheets1();
initChrome3();
initGestures1();
initEngine1();
initPerf2();
initEngine2();
initChrome4();
initVoiceMenu1();
initGroups1();
initTransport1();
initAlbum1();
initChrome5();
initChrome1();
initChrome6();
initNotes1();
initSheets2();
initGestures2();
initNotes2();
initChrome7();
initNotes3();
initCoachSheet1(); // the Coach comments sheet (Q30-36)
initStudySheet1(); // the Analysis sheet's three listeners (☰ Notes ▴ → Analysis sheet, its guide + Check coverage buttons)
initChrome8();
initNoteEditor2();
initHub1();
initNoteEditor3();
initChrome9();
initRecord1();
initMic();
initKeyboard1();
initSheets3();
initChrome10();
initKeyboard2();
initVellane1();
initNoteEditor4();
initPublish1();
initSheets4();
initChrome11();
initAnnotate1(); // ✦ Annotate this song…: the View ▾ Mode item beside vwAnalyze (wired just above) and its #annotatesheet
initPublish2();
initChrome12();
initCapture1();
initStems1(); // Stems + notes from a recording: JOB_KINDS.stems, the hub row, #stemssheet
initPartWriter1(); // Write part: #partsheet, #pwstrip, the audition of takes from the Mac's writers (ui/part-takes.js)
initExport1(); // Export score / tab: the File row, #exportsheet (session/export-score.js)
initExportAudio1(); // Download audio…: the File row, #dlaudiosheet, the stems run (session/export-audio.js)
initSuno1(); // Remix with Suno…: the File row and #sunosheet (session/suno.js)
initChrome13();
initNoteEditor5();
initSheets5();
initNoteEditor6();
initChrome14();
initBackend1();
initRelay1(); // the relay road: wraps fetch while a pairing exists, and Settings → AI's relay rows (src/ask/relay.js)
initConnect(); // Connect your AI: the sheet, Settings › AI's button and the Ask chat's Connect row (src/ask/connect.js)
initSheet1();
initChrome15();
initBridge1();
initSheet2();
initBridge2();
initPush1(); // Apple Push in the app edition: token → the bridge, a tap opens ✦ AI (src/ask/push.js)
initWm1();
initSheet3();
initSheets6();
initWm2();
initSheets7();
initPublish3();
initSheets8();
initChrome16();
initSw1();
initUsage1(); // the on-device usage counter's two delegated listeners (clicks, shortcuts)
initSaveAudit1(); // Settings → Other → Check saved copies (read-only, docs/plans/2026-12-01-data-safety.md Step A)
initSheets9();
initAudition1(); // the Drummer audition bar + its strip over the roll (ui/audition.js)
initPlayer1(); // the Retro Player edition's bar, sheet and lock-screen handlers — a no-op in every other edition (src/player/player.js)
initScopes1(); // the Retro Player's Scopes view: the choice of Lanes, Note grid or Scopes, remembered, and the pause when hidden (src/player/scopes.js)
initFind1(); // the Retro Player's Find a game: what was typed, and the page left open for a trip to the browser (src/player/find.js)
initDiscover1(); // the songs that come with the Retro Player: their catalogue and the credit strip (src/player/discover.js)
initBlind1(); // the Retro Player's blind test: its keys (src/player/blind.js)
initLanes1(); // the Retro Player's note lanes and the line over the notes: its words and Reset zoom (src/player/lanes.js)
initSongstore1(); // the Player's song store: flush on hide, the two-tab channel — a no-op where the store is off (platform/songstore.js)
boot();

if (typeof window !== "undefined" && window.__NR_EXPOSE) exposeGlobals();
