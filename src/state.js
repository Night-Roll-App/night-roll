// src/state.js — every piece of mutable app state (docs/split-plan.md §2.1).
// No imports: this file evaluates first, so every S field exists before any
// app code runs (removes the boot-path TDZ class of bug for state).
export const S = {
  // docs/split-phase2-plan.md §1 M1: upcall ports' real bodies, installed by
  // src/wire.js's installHooks() before any init*() runs. src/hooks.js's
  // forwarders read this; never written anywhere else.
  hooks: {},
  APP_BASE: (() => { // let: the vm tests pin it (no location there)
  try { return new URL(".", location.href).href; } catch (e) { return ""; }
})(),
  APP_MODE: null,
  vwOpenGroup: null,
  helpLoad: null, // ui/notes.js ensureHelpLoaded: the one in-flight/settled fetch of help/help.html, null until Help first opens (and again after a failed load)
  fileOpenRecentOpen: false,
  CATALOG: {},
  kitShowAll: localStorage.getItem("ff1roll-kitshowall") === "1",
  _kitSlots: null,
  _laneTop: null,
  laneOverride: null,
  _autoColorCache: { key: "", colors: [] },
  playRate: 1,
  repoRefreshing: new Set(), // device-copy keys with a background refresh in flight (platform/folder.js readData)
  tripletOffByHand: false, // T switched off by a tap: touching a triplet note doesn't switch it back on (Josh, Terminal #352) — until T is tapped on
  editGen: 0, // bumped by every saveEdits — the playing scheduler rebuilds when it moves (Josh, Terminal #361)
  schedGen: 0, schedLastSec: -Infinity, // the scheduler's view: the editGen its list was built from, and the last event it handed to the audio
  fillDevice: {worst: Infinity, holds: 0}, // this page's slowest console fill rate (× real time) and its holds: the next song's head start (audio/chip-stream.js chipFillCushionFor)
  synthNotes: 0, // synth voices started since the last play() — the play check's count (audio/transport.js)
  usage: null, // platform/usage.js: the on-device usage counter {id: {n, first, last}}, lazily loaded from localStorage "nr.usage"
  usageTimer: 0,
  song: null,
  songKey: null,
  songViewRedraw: null,
  catalogRefreshedAt: 0,
  trackState: [],
  selTrack: 0,
  selNote: null,
  mode: null,
  pencilDur: 0.5,
  gridDiv: null,
  gridAnchor: {b: 1, q: 1},
  _has32: null,
  _ownBeat: null, // model/grid.js ownBeatGrid's cache {key, at, cap, song, n, found}: the capture beat finder runs once per song and note count
  edGrid: null, // ui/note-editor.js: the shown frame (own grid or null) the open entry was filled in — held to Save (to-do #44 review A4)
  barSheetGrid: null, // ui/sheets.js: the shown frame Insert/Delete bars opened in, held to Go (to-do #44 review A4)
  edPre: null, // ui/note-editor.js: the span/loop/pickup fields as filled for S.editingNote — Save re-encodes only a pair he changed (review A5)
  askGrid: undefined, // model/grid.js askGrid: the Learning grid one Ask act call holds from its first action to its last (undefined = none held: read it live)
  _ownBeatDocs: new Map(), // model/grid.js ownBeatGridFor's cache for songs that are not open: key → {song, n, found}
  genFrame: false, // gen/drummer.js genOnGrid: the song's ticks are in the generators' frame for one synchronous call — nothing is saved until they are back
  pencilVel: 80,
  pencilAcc: "key",
  editUndo: [],
  editInFlight: null, // the undo/redo entry applyEditEntry is applying: a chop carve mid-apply remaps it too (remapNoteRefs)
  view: { x: 0, y: 0, pxq: 56, rowH: 13 },
  playing: false,
  playT0: 0,
  playOffset: 0,
  outLatencyNative: 0, // seconds, the Retro shell's AVAudioSession output latency (transport.js outputLatencySec)
  schedIdx: 0,
  schedEvents: [],
  raf: 0,
  schedTimer: 0,
  loopSeg: null,
  loopPass: 0,
  audio: null,
  master: null,
  trackGains: [],
  trackPanners: [],
  mixerMeterEls: [],
  mixerMasterMeterEl: null,
  mixerAnalysers: [],
  mixerMeterBufs: [],
  mixerMasterAnalyser: null,
  mixerMasterMeterBuf: null,
  mixerMeterRaf: 0,
  mixerMeterRunning: false,
  mixerMeterLastT: 0,
  mixerStripEls: [],
  mixerDrag: null,
  mixerSbDrag: null, // the Mixer's own scroll bar: {id, grab} while its thumb is held (Josh #191)
  songEndTick: 0,
  rollnotes: [],
  rollnotesReadOnly: false,
  rollnotesLockReason: null,
  rollnotesOrigin: null,
  playCursor: 0,
  editingNote: null,
  // the docked annotation window's follow state (src/ui/note-editor.js editorLoad and friends)
  edFollow: {mode: "idle", base: "", baseSpan: "", sig: null, pending: null, ident: null, noteSpan: "", songKey: null,
             lastSaved: null, prePick: null, busy: false, msg: "", list: [], listSpan: null, dropped: "", wasDocked: false,
             stack: null}, // "＋ Another chord here": the chord(s) the open NEW chord stacks over (same exact span) — nsaveBody gives it the next layer; null = an ordinary new chord
  annoFlash: null, // {a, b, until}: the span an annotation undo/redo just changed, flashed in the ruler (revealEdit)
  rangeSel: null,
  seam: null, // the loop-seam cycle (src/audio/seam.js): {spans: [{a, b}, …] ticks, kind: "loop"|"pair"}; play() cycles them in order, forever, until it is left
  seamPending: null, // {a, b}: a ruler span banked as the seam's first, waiting for a second
  tapBand: {n: null, t: 0},
  lassoMode: false,
  instOpen: false,
  fallOn: false,
  subOn: localStorage.getItem("ff1roll-sub") !== "0",
  coachShow: localStorage.getItem("ff1roll-coachshow") !== "0", // device-local view pref: her comments as marks on the ruler
  coachKey: null, coachList: [], coachFetched: {}, // the open song's coach comments, cached (src/model/coach-comments.js coachCurrent)
  lassoRect: null,
  cmp: null,
  multiSel: [],
  multiSelKey: new Set(),
  multiSelSf: 0,
  keyRegions: [],
  declaredTs: null,
  declaredPickup: null, // the song's `pickup: N` directive (beats before bar 1), set in finalizeNotes beside declaredTs; null = none (#1192)
  confirmUp: null, // the confirm sheet that is up (or waiting): settles when it is answered; appConfirm chains the next ask on it
  fileTok: null, // names the published list the open song's `fid`s were read from (markFileIds); an undo step keeps a fid only for the same file
  fileFrame: null, // the open song's PUBLISHED list's frame {ts, chopS, P} (listFrame): set by loadNotes and markPublished; tombstones are written in it (data-safety B6)
  previewSf: null,
  RULER_W: null,
  RULER_H: null,
  STRIP_Y: null, // top of the playhead strip (old RULER_H meaning: ruler + section/chord/analysis rows + audio strip — no strip). RULER_H = STRIP_Y + STRIP_H, see app.js

  secMaxDepth: 0,
  analysisOn: false,
  analysisBands: {chords: [], key: null},
  analysisChordLane: null,
  analysisKeyLane: null,
  _analysisTimer: null,
  analyzeTarget: null,
  sectionColors: {},
  PMIN: 24,
  PMAX: 96,
  chopS: 0,
  chopE: null,
  appliedChop: null,
  lastSubtitle: null,
  _idbQueue: Promise.resolve(),
  // launch marks, ms since the page started (performance.now): store, catalog, song (first song open), library (when
  // the first full Library list was built), libraryMs (how long that build took), songs (how many it listed)
  bootMarks: {},
  kv: null, // platform/songstore.js: the song store's mode, Map, write queue and channel (kvState builds it at first use)
  hlOn: localStorage.getItem("ff1roll-hl") === "1",
  lcdCache: "",
  loadGen: 0,
  songLoading: false,
  restoringVersion: null, // a key whose Version is being put back (goBackToVersion): saveDraft holds for it meanwhile (data-safety review M5)
  safetyBase: null, // {song, key, doc}: the draft as the last change left it — the "before" a big change keeps as a safety Version (#1371)
  safetyQuiet: false, // undo / redo / a Drummer take swap: their own step takes them back, no safety Version
  pendingPlay: false,
  trackExpand: false,
  sceneCanvas: null,
  sceneValid: false,
  sceneVX: -1,
  sceneVY: -1,
  phLastX: null,
  challengeSec: null,
  selOctaves: localStorage.getItem("ff1roll-seloct") !== "0",
  tracksGhost: null,
  selClip: null,
  noteClipboard: null,
  annoClipboard: [],
  lassoAnno: null,
  dupPending: null,
  insUnit: "bars",
  infoCopyText: null,
  infoStop: null, // a Stop on the info line (chrome.js setInfoImpl onStop): what ends the work the line says is under way
  infoFull: "tap a note",
  jobs: [],
  pubJobShown: null,
  // Stems + notes (src/import/stems.js): the recording's bytes per bridge job id
  // (memory only — never in ff1roll-jobs), the result sheet's job + last
  // status, the <audio> playing a stem, the Mac's /v1/status stems field, the
  // poll interval (tests set 0: the vm clock is virtual)
  stemsBytes: {},
  stemsShown: null,
  stemsStatus: null,
  stemsAudio: null,
  stemsNow: null,
  stemsPollMs: 2000,
  // Write part (src/ask/part-writer.js, src/ui/part-takes.js): the open round — its
  // takes, jobs on the Mac and the audition's own undo entry. Session only, like drTakes.
  pw: null,
  pwPollMs: 2000, // tests set 0 (the vm clock is virtual)
  // Push (src/ask/push.js): the APNs device token, the registration this launch already delivered (memory only), the one-time permission ask
  pushToken: null, pushPosted: null, pushAsked: false, pushRegistered: false, pushBusy: false, pushWired: false,
  logSeq: 0,
  srLastText: "",
  srLastAt: -1e9,
  srTimer: null,
  statusHistory: [],
  statusSeq: 0,
  drag: null,
  pinch: null,
  followFree: false,
  lastTapEnd: 0,
  ntypePicked: false, // the + Note dialog's type was chosen (chip, preset, existing note): no guessing from the text (Josh #153)
  noteListQOnly: false, // ☰ All notes shows only the song's open questions (song notes of kind "question" — Josh, Terminal #226); off whenever All notes opens plain
  studyQOnly: false, // the Analysis sheet's SONG NOTES shows only open questions (its "? Open questions" chip)
  ntypeGuess: null, // {timer, from: the text a guess moved out of the text box}
  spanTapAt: 0, // the last tap inside the ruler span — a second within 350 ms deletes it (Josh #150)
  masterVol: 1,
  levelHeard: null, // {key, db}: the song gain the ear had last (audio/levels.js: the same song never comes back louder at once)
  volLog: {on: false, lines: [], tap: null, tapOf: null, buf: null, cur: null, secs: [], recent: [], timer: null}, // the volume record (audio/volume-log.js), on only when a dev shell reads it
  levels: null, // audio/levels.js applyLevels: {console, synth, chipTracks: Set of ti, gainDb, targetDb (another than gainDb while it glides), guess: it began at its album's level, fall: dB a second while it glides down, matchDb, src, key, at} — linear gains for the song playing (null: no song gain yet, synth at SYNTH_LEVEL)
  limiter: null, // the master's safety-net DynamicsCompressor (engine.js masterChain)
  clockProbe: null,
  wakeInFlight: false,
  sfOfflineCtx: null,
  sfPreloadPending: false,
  pulse25: null,
  pulse12: null,
  nesTri: null,
  organWave: null,
  glideNext: new WeakMap(), // glide (CC84): note -> the continuation it hands its sounding voice to (audio/transport.js buildSchedule, per play)
  glideVoice: new WeakMap(), // glide: continuation note -> the live voice handle its predecessor left it (audio/voices.js glideTakeover)
  reverbBus: new WeakMap(), // master GainNode -> the shared CC91 reverb's input (audio/engine.js reverbIn): one per context's master, made on first use
  fxMaster: new WeakMap(), // master GainNode -> the Mixer's limiter stage (audio/fx.js fxMasterWire, #62): made the first time the switch is on
  fxSizeT: 0, // when the reverb size last regenerated the impulse (audio/fx.js fxSync's drag throttle)
  pluckCache: {},
  voiceMenuTi: -1,
  voiceMenuRenderToken: 0,
  voiceMenuGroup: null,
  voiceMenuGameVault: null,
  voiceMenuGameSys: null,
  voiceMenuGameSub: null,
  voiceMenuSf2Slug: null,
  voiceMenuPatchEdit: false, // the Patches family shows Edit patch…'s sliders instead of the presets
  instPlaySync: null,
  exporting: false,
  playGateTimer: null,
  playGateSince: 0,
  playGateShown: false,
  chipWorker: null,
  chipPreviewReq: 0,
  audioSrcs: [],
  autoAlignFiles: new Set(),
  stretchWorker: null,
  stretchChunkWorker: null, // console chunks' own stretch worker (audio/clips.js stretchWorkerPost): never queued behind a take's whole-recording render
  stretchJobId: 0,
  albumRun: null,
  exportRun: null, // Export score / tab over an album/folder (session/export-score.js): while set, the loader never asks and keeps drafts (as albumRun)
  albumEndAbs: null,
  albumFading: false,
  editOn: false,
  listenerMode: false,
  // the Retro Player's box art (src/player/covers.js): rows by game id from IndexedDB "nr-covers", the lookup queue, the
  // Choose a cover page. Memory only; the store is the truth
  covers: {rows: new Map(), listP: new Map(), howOpen: false, loaded: false, loadP: null, off: false, dbp: null, queue: [], busy: false, sleeping: false, passDone: 0, passOf: 0,
    until: 0, untilTimer: null, retryMs: 0, retryAt: 0, repos: null, index: new Map(), gapMs: 0, shrink: null, pick: null,
    // the open album's region boxes (to-do #408): {id, at, q, items, orig, seq, busy} for one game at a time; view = the full-screen viewer
    alts: null, view: null,
    seen: new Set(), started: false, startP: null, redraw: null}, // the DAW: game ids File → Open has shown this session (redraw: that list again once the rows land) — the only ones a plain scan looks up (covers.js coversSeen)
  // the Retro Player's listening time and plays (src/player/listen.js): rows = path → [seconds, plays, lastMs] once the
  // stored copy ("nr-listen" through songLS) is read, null before; early = time heard before that, added in on load;
  // cur = the listen in progress {path, t0, clock, heard, counted, rolling}
  // the Retro Player's Scopes view (src/player/scopes.js): the view, the loop, one tap per cell, the last 600 frame costs (ms)
  // the Retro Player's Discover tab (src/player/discover.js): the catalogue once read, the kept paths (device pref
  // nr-player-kept), the credit page open in the tab, the strip's last paint, licence texts read, fresh = a first launch with nothing played yet; and its note lanes (lanes.js)
  discover: {cat: null, byPath: new Map(), failed: false, kept: [], page: null, strip: null, texts: {}, fresh: false},
  // the Retro Player's blind test (src/player/blind.js): on = its screen is up; quiet = one of its tunes is open, so nothing is
  // remembered or counted (Recent, last song, address, listening time); secret = the question is open, so nothing names the
  // tune (the bar, the lock screen, the page's title, the status line). np: what the lock screen says instead; back: the
  // song that was open before, put back after; at: its place, for player.js's 500 ms tick
  blind: {on: false, quiet: false, secret: false, np: {}, back: null, at: null, gen: 0, phase: "start", round: null, result: null, store: null, voices: [], from: 0, composer: "", lead: -1, bad: [], raf: 0, drawn: 0, timer: 0, inert: [], focus: null, looks: "", putting: null, opening: null},
  // the Retro Player's front page (src/player/front.js): the covers drawn now, the observer that draws one as it comes into
  // view, and the page last written as open
  front: {cards: [], eye: null, at: null},
  // Find a game (player/find.js): q what is typed, sys the system it is limited to (its folder), page the game whose page is open;
  // games: system folder → its entries, index: all of them made ready for a search; load: the names on their way; wants: the
  // games he looked for, links: game id → the one it was filed under (both kept on this device)
  find: {q: "", sys: "", page: null, games: new Map(), repos: new Map(), index: null, load: {state: "", at: 0, of: 0, first: false, failed: []}, loadP: null, shown: 0, allMine: false, top: 0, eye: null, rest: null, lib: null, at: null, as: new Map(), offer: null, wants: null, links: null, tried: new Set()},
  lanes: {view: "lanes", over: false, sec: 6, song: null, bar: "", key: null, cells: [], raf: 0, size: "", state: "", drawn: null, draws: 0, dpr: 1, w: 0, h: 0, vh: 0, top: 0},
  scope: {view: "roll", running: false, raf: 0, timer: 0, lastT: 0, frames: 0, taps: [], ctx: null, buf: null, bytes: null, cells: [], key: null, size: "", stateKey: "", hint: "", vh: 0, win: 1024, fft: 2048, dpr: 1, drawn: false, cost: []},
  listen: {rows: null, early: {}, cur: null, dirty: false, lastSave: 0},
  // the Retro Player's good moment for the App Store's rating prompt (src/player/rating.js), memory only: lists played to
  // their end and songs that would not open (counted by session/album.js; …Seen = already told), the moment's time (0 = none), the last touch
  rating: {ended: 0, endedSeen: 0, failed: 0, failedSeen: 0, at: 0, touched: 0, moved: 0, down: false},
  openIn: {busy: false}, // the Retro Player's "Open in Night Roll" (src/player/open-in.js): a song is on its way
  // the Retro Player's favorites and playlists (src/player/lists.js): data = {v, fav: [path], lists: [{id, name, at,
  // songs: [path]}]} once the stored copy ("nr-lists" through songLS) is read, null before; early = the changes made
  // before that, as results (["fav", path, on], ["add", id, path] …), replayed onto it when it loads
  lists: {data: null, early: []},
  // the Retro Player edition (src/player/player.js): queue prefs read from the device at init
  player: {passes: 2, fade: 1.5, repeat: "all", shuffle: false, bySystem: false, queueOrig: null, tab: "library", search: "", pausedAt: 0, posKey: null, marks: [], markKey: "", now: null, // posKey: the song pausedAt is a place in; marks: what on the open page says Playing or Paused (player.js playerMark), markKey and now: what it said last
    np: null, layout: "", // layout: player.js playerLayout, "tablet" | "phone" | "strip"
    queueSrc: {kind: "game"}, // where Up next came from (player.js playerQueueStart): {kind: "game" | "list" | "fav" | "one", id?}; device pref nr-player-qsrc
    hearts: new Map(), // path → the heart buttons on screen for it (player.js psHeart): a tap updates each in place
    plOpen: null, // the Playlists tab's open playlist id, or "fav" (null = the list of playlists); device pref nr-player-plopen
    plEdit: false, // the open playlist page is in Edit mode (memory only)
    holdLift: null, // press and hold opened a sheet: {down, at, start} until its lift is over (playerHoldLifting)
    plSaid: "", // Edit mode's live line after a move or a remove ("Town, 3 of 8"), said once by the next draw
    shown: null, // the bar's last drawn spot {key, sec}: a step back or a leap snaps it, a step forward slides (playerProgress)
    libGame: null, // the Library's game page: the game id shown in place of the list (null = the list); device pref nr-player-libgame
    space: null, spaceFill: null, spaceSaid: "", // Settings › STORAGE: the last measure {res, busy} (player/space.js spaceRefresh) and what Clear caches did
    cloudBox: null, // the Library's "IN ICLOUD" section on screen (player.js playerCloudPaint redraws only it)
    added: null, // what was imported last, on top of the Library until something newer comes: {q: its import's id, ids: [game ids]}; device pref nr-player-added
    libAt: null, // the list's place: the game row last opened (‹ Library and an opening list scroll to it); device pref nr-player-libat
    folded: [], // By system: the folded systems' ids (PLAYER_SYSTEMS dir, "other", "originals"); device pref nr-player-folded
    jumpSync: null, // the Library list's own function that lights the jump bar's chip for the system in view (#playerbody's scroll calls it); null on other pages
    libView: null, // the Library's List | Grid (plan step 5): "list" | "grid", null = by the window (playerLibView); device pref nr-player-libview
    libScrolledAt: 0, // performance.now() of #playerbody's last scroll: a press before it is never a long press
    fxOpen: null, // the game id whose Sound effects fold is open on its page (memory only)
    credits: {}, // game id → {n: its track count, text: the album's "Music by" line ("" = none), songs: {path: credit shown}, file: {path: the file's own}, loading?, failed?: when, unread?: stubs not all read}: memory only (player.js playerCreditEntry)
    creditLine: null, // the open game page's "Music by" element (a credit read after the page drew fills it in place)
    creditRows: null, // the open game page's song rows {id, rows: [{path, row, listen}]}: their composer lines fill in place too
    queueLine: null, // Up next's "Game · Composer · 3 of 75" line (player.js playerQueueLineFill): filled in place when a credit read lands
    side: null, sideKey: "", sheetMode: "", rollFit: null, rollSeen: null, // an iPad's column beside the notes: "queue" | "tracks" | null, kept while a page covers it (device pref nr-player-side); what it last drew; how the sheet shows now, "page" | "side" | "" (player.js playerSheetSync); the roll's view from before a column under it, and whether it last showed every voice (playerRollFit)
    pressX: 0, // clientX of the last pointer down: a list opened by press and hold opens there (playerMenuPlace)
    fx: "skip", // sound effects (#1630): "skip" (the default) or "play" with the songs; device pref nr-player-fx
    fxGame: {}, // a game's own sound-effects choice, game id → "skip" | "play" (only where it differs); device pref nr-player-fxgame
    mark: null, // the game id whose "Mark sound effects…" page is open (memory only)
    songSort: "game", // a game page's songs: "game" order or "most" played first (memory only)
    mostView: "games", // Library › Most played: "games" or "songs" (memory only)
    libFrom: null, // "most" while a game page was opened from Most played: its ‹ goes back there (memory only)
    libAtFocus: false, // one shot: the next list render scrolls libAt's row into view and lights it
    plDrag: false, // a playlist row is held by its grip (player.js playerListDrag): Escape is the drag's
    libFocus: false, // set by the bar's Library button: the next render scrolls the playing song into view
    libToList: false, // one shot, set by the import screen's Done: the bar's Library opens the list, not the open song's game
    menu: null, // the "…" sheet's game id while it is open (long press or "…")
    menuFrom: null, // the control that opened the "…" list (focus returns to it on close); null while it is closed
    scrub: null, // the scrubber while a finger holds it: {id, sec, cursor} — the seek waits for the release
    // the Help tab (src/player/help-*.js): memory only — a chat with the device's own model is never stored
    help: {entries: null, load: null, status: null, stale: false, history: [], seq: 0, live: null, search: "", answer: null}},
  groupOpen: new Set(), // track groups are folders (ui/groups.js): the lower-cased names of the groups expanded in the chip row; this device, never saved, default collapsed, cleared when a song opens ("Sample 23" repeats across a whole game)
  autoGroups: localStorage.getItem("nr-auto-groups") !== "0", // View › Display "Instrument groups" (ui/groups.js): a capture's automatic instrument groups; this device, on by default
  viewOnlyPrev: null, // the roll's {y, rowH} from before Only fitted it to the shown tracks; Only off puts it back. Never saved
  viewOnlyGroup: null, // the lower-cased name of the group whose O lit S.viewOnly (null = the select strip's Show only): Only follows that group (ui/groups.js followOnlyGroup)
  era: null, // a song with two versions, 8-bit and 16-bit (model/eras.js): the one the switch was put on; null = as the link says, else the one the song started as. Never saved, never an undo step
  linkEra: null, // {path, era}: the version a link asked for (?v=8-bit), for that song only; a tap on the switch or another song ends it
  viewOnly: null, // track groups' Only / Show only (ui/groups.js): the track indices the roll shows, null = all; this session, never saved, cleared when a song opens
  trackPick: null,// track groups' select mode (ui/groups.js): the ticked track indices, null = off; never saved
  trackPickLpAt: 0, // when the last long press fired: the click that ends it is not a tap
  groupPop: null, // the group popover while open: {kind: "name"|"menu", …}
  hideDrums: false, // View › Display "Hide drum tracks": this session only, never a track: directive (render/roll.js trackShown)
  viewMode: localStorage.getItem("ff1roll-view") || "roll",
  scoreModel: null,
  audioSheet: null, // Download audio's sheet: {kind: "mix" | "stems", all, end} — reset on open (session/export-audio.js)
  suno: null, // Remix with Suno's window (session/suno.js): {state: "asking" | "off" | "signin" | "ready" | "trouble", credits, trouble, remixes, sending, say, pick (a style's index, null = his own words), own, close, files, busy, playing} — the helper holds what lasts
  sunoTimer: 0, // its next look at the helper
  stemsOut: null, // the stems run while it lasts: {frac, line, cancelled, note (a refused ▶ or ●: {text, until})}
  exportSheet: null, // Export score / tab sheet while open: {parts: Set<ti>, tab: Set<ti>, split} — per song, reset on open (session/export-score.js)
  scoreCache: new Map(),
  scoreZoom: 0,
  scoreIntro: null,
  currentPath: null,
  _keyEstCache: null,
  metGain: null,
  metTimer: 0,
  metNext: 0,
  metIdx: 0,
  metGap: 0, // seconds between two steady clicks; 0 = just begun
  metAsked: [], // the clicks asked for, heard and waiting: {k, lv, when, src, cell} (audio/metronome.js metFeed)
  metPlay: null, // what they belong to: the playT0, null = stopped, or the mode
  metTaps: [],
  cofSf: 0,
  cofRot: 0,
  cofDragRot: null,
  chordRoot: 0,
  chordQual: "maj",
  chordOct: 4,
  chordInsDur: 1,
  mvFromFilter: null,
  cofPtr: null,
  findPc: null,
  challengeCopy: "",
  editrowHidden: false,
  footerHidden: false,
  fitReadlineScheduled: false,
  pendingMidis: null,
  audioReplaceTi: null,
  pencilNV: 8,
  pencilMod: 1,
  instTab: "piano",
  instFlash: null,
  instPtrOn: false,
  instLastP: null,
  instInfoTimer: 0,
  // the on-screen keyboard (src/ui/piano.js + app.js's instrument block):
  // scroll is a white-key index, null = home (the song's lowest octave)
  instMode: "play",
  instLock: false,
  instSustain: false,
  instScroll: null,
  instPtrs: new Map(),   // pointerId → {x, y, x0, y0, dead, moved, panX}
  instGesture: null,     // "two" (chord that may become a scroll) | "pan2"
  instPanX: 0,
  instPanX0: 0,
  instHeld: new Map(),   // pitch → {o, g}: voices ringing under Sustain
  instChevrons: null,    // {left: pitch|null, right: pitch|null}, set by drawPiano
  recording: false,
  recTake: [],
  recPending: new Map(),
  // Mic record (input/mic.js, story #61): the take in flight — {opening, key, ti, ctx, stream, src, node, frame0,
  // blocks, lat, at, pad, saving, …} from the ● tap until its clip is stored; null otherwise
  micTake: null,
  micTest: null, // test seam: {node?, inLat, outLat} — a source node (or none: blocks fed by hand) instead of getUserMedia
  micWorkletCtx: null, // the AudioContext the nr-mic processor was loaded into (rebuildAudio replaces S.audio)
  // Capture MIDI (2026-10-04, DAW shortlist F3): the last ~60 s of notes
  // played on the keys / MIDI-in while NOT recording — {at, off, p, vel,
  // key}, wall-clock ms. RAM only: a take is not song state until "Keep
  // that" writes it, and setSong empties it.
  captureBuf: [],
  vwVel: false,  // the velocity lane (ui/vellane.js), device pref ff1roll-vel-open
  velDrag: null, // {pid, items, pre, v0, v, hit, moved}: a stalk drag in flight
  shapeDrag: null, // {pid, it, k, pre, moved}: a volume-shape point drag in the velocity lane (ui/vellane.js)
  midiReady: false,
  midiAccess: null,
  midiErr: null,
  nativeMidiNames: [],
  micRec: null,
  micPrev: null,
  micBtn: null,
  askMacWait: false, // a Send waiting for the Mac's words (src/ask/client.js askSend)
  micMac: null, // the Speak in progress's Mac pass (src/ui/mac-dictation.js MacDictation), or null
  rebarArmed: false,
  albumOrderPref: localStorage.getItem("ff1roll-albumorder") === "az" ? "az" : "game",
  pubCheckRunning: false,
  dropUpOpen: null,
  instPlayModule: null,
  sf2PlayModule: null,
  instNav: {sys: null, game: null, sub: null},
  instNavToken: 0,
  nsfSess: null,
  impQueue: null, // import/capture.js impQueueRun: several picked albums imported one after another
  cloud: {status: null, queue: [], busy: false, poll: 0, pageError: "", backfill: null, want: false, gone: new Set(), retry: 0, rows: null, said: new Set(), libPoll: 0, rowsSig: "", inChain: null, stateBusy: false, stateAgain: false, stateTimer: 0, stateApplying: false, stateLast: null, statePrefs: null}, // player/cloud.js (state*: player/cloud-state.js, slice 8 — one sync at a time, the next one asked for, the debounce timer, while applying, the last sync's counts, the synced prefs last compared): the shell's last iCloud status, games waiting to be staged; backfill: the old Library going up ({total, done, sent, noFiles, setAside, failed, todo}); gone: folders removed this launch; rows: the games only in iCloud (Cloud.list); said: games from iCloud answered this launch (Cloud.imported); rowsSig: what the cloud section last drew
  impCopy: null, // import/hub.js nativeProgress: the Retro shell copying a folder {batch, phase, game, games, copied, of, name, stop, arrived}
  impCloudIn: null, // import/hub.js cloudGameImport: {id, batch} of the game from iCloud being opened now, until capture.js impQueueRun claims it (imports it quietly and answers the shell)
  impBatchIn: null, // import/hub.js nativeIncoming: the shell batch being opened now (impQueueRun keeps its id with the pick, so a resume lets the shell's copy go)
  impPlayIn: false, // import/hub.js nativeIncoming: the files being opened now were handed over (tapped in Files, shared): the queue plays its first song by itself
  impHand: null, // import/hub.js nativeIncoming: the hand-overs before this one, a promise (they go one at a time)
  impInboxIn: null, // import/hub.js nativeInboxIncoming: the Import-folder batch being opened now ({batch, items, pre}), until impQueueRun takes it
  impWorkingBase: "", // the shell's Import/.working folder as this page addresses it (Import.ready): a claimed file is served there
  inboxWaiting: null, inboxNote: null, // the Import folder: {n, line} waiting (nr-inbox-waiting), the line of what the last items did (nr-inbox-note)
  impIncomingBase: "", impReadyP: null, // import/hub.js nativeOpenHook: the shell's incoming folder as this page addresses it (Import.ready), and that call
  impPartBytes: 0, // import/hub.js importPartBytes: a test's smaller cap on what one game reads at once; 0 = IMPORT_PART_BYTES
  impArchMaxBytes: 0, impArchMaxUnpacked: 0, impArchMaxEntries: 0, // import/archive.js archiveLimits: a test's smaller caps; 0 = the module's own
  archWork: null, // import/archive.js archiveOpen: the unpacker worker of the archive being read ({w, pending, opened, lastMsg, watch, closed})
  nativeOpenBatch: null, // import/hub.js nativeOpenUrl: hand-overs arriving together, imported as one pick
  impTouchAt: 0, // when the import sheet's track list was last touched or scrolled (capture.js impBrowsing)
  impPerf: null, // ?perf=1: the stage times (ms) of the song being captured (capture.js impStage); null = not measuring
  impPerfForce: null, // null = follow ?perf=1; a test sets true/false
  impPaintJob: null, impPaintDue: false, // capture.js impPaintSoon: the job whose progress the next frame paints
  impWakeLock: null, // capture.js impWake: the screen wake lock held while the Retro Player imports
  impProg: null, // capture.js impProgStart: the running kept import's per-song progress, {id, albums: {i: {songs, run, end}}} (as stored by impProgPut); null = none (Night Roll keeps no pick)
  impNotes: null, // capture.js impNotesRefresh: the draft keys whose notes are in IndexedDB, as last read; null = not read / no IndexedDB (stubs trusted)
  impIdx: null, // capture.js impIndex: the library as one import read it (folder → capture keys, stubs parsed once); null between imports
  impSwap: null, // capture.js impSwapDue: {from, to} a replaced song still playing, opened as its successor once paused or done
  seamRead: null, // capture.js seamRereadSoon: {key, p} — an old capture's notes being read once more (the loop seam), one at a time
  impResumeCheck: false, // capture.js impResumeBoot: true from boot until it has looked for a kept import to carry on (the Library's ⚠ note waits)
  impHeld: null, // capture.js impResumeHold: a kept pick whose game the page died in while reading it — {id, label, batch, retry}; the Library offers Retry / OK
  impListTries: 0, // capture.js impResumeBoot: listings of a kept folder pick that ended in a death (rides in the record keep() writes)
  impCheck: {booted: false, run: null, dir: null, rows: null, said: null, answers: {}, news: [], line: "", busy: false, raw: null, all: {}, at: 0, of: 0, quietAt: null, look: 0}, // import/import-check.js: the test of the albums that came in; run: the one under way, rows: its songs as measured so far, said: the folder of a test he asked for, answers: what such tests found, news: albums found wrong and not told yet, line: the last thing told
  readAgain: {run: null, want: null, aimed: false, song: null, held: false, pause: 0, cover: null, said: {}, skip: new Set(), tried: new Set()}, // import/read-again.js: songs an older reader read wrong; run: the pass under way, want: {dir, key} the album (and song) he opened, aimed: someone waits for what it reads, song: the one in hand, held: an import stopped it, pause: nothing is read until then (a song is about to sound), cover: whose words and empty notes are on the screen, said: folder → its counts for the game page, skip / tried: folders and songs that this pass could not read again
  levelAhead: {run: null, due: false, dir: "", song: null, tried: new Set(), idle: null, songs: new Map(), songsAt: 0}, // import/level-ahead.js: songs measured before they play; run: the pass under way, due: there is a song to measure (the reading rests between two songs), dir: the album whose page is open, song: the one in hand, tried: songs without a file or a sound, idle: when nothing was left to measure, songs: album → its songs, looked up at songsAt
  capWorker: null, // src/import/capwork.js: the capture worker of the running capture job ({w, sess, kind, opened, pending, lastMsg})
  capWorkerOff: false, // capwork.js: this page cannot start one (no module workers): every capture runs inline
  capWorkerLoadFails: 0, // capwork.js: worker loads that failed in a row; two latch capWorkerOff
  impOpenSeq: 0, // capture.js openChipImport: a newer open wins over one still listing its rows
  dpPattern: null,
  dpGrid: null, // ui/sheets.js: the ruler the Drum pattern sheet opened on, held to Fill (as barSheetGrid)
  drTakes: [], // the Drummer's take history (16, the audition list; ui/audition.js)
  drAud: null, // an open Drummer audition: {entry (its own undo step), cur, loopWas, seed, n} — ui/audition.js
  drLast: null, // the last Drummer take's words: {style, names, kept, piece, hits}
  drActive: -1,
  bsTakes: [],
  bsActive: -1,
  ptTarget: 0,
  editRedo: [],
  undoSaveT: null, undoRestoring: null, // model/undo-persist.js: the debounce timer; the song key whose saved history is still being read back
  editBtnCache: "",
  askBusy: null,
  askClearArm: null, // Clear chat's first tap armed it: {t: disarm timer, key: the chat it would clear} (src/ask/sheet.js askClearArmSet)
  askPartial: {}, // job id → the words streamed so far (the AI library keeps it; sheet.js aliases it)
  connectProvider: "", // the company picked in the Connect your AI sheet (src/ask/connect.js); the saved one is cfg().aiConnect.provider
  aiTestFailed: "", // Settings › AI › Test: the server address whose last Test failed (story nr#5 UI review: no ✓ for a server that did not answer)
  connectNudge: null, // a send found no AI: the words the Ask chat's Connect row shows until a company is connected or another way is chosen
  aiHost: null, // the AI library's host adapter, built once by askHost() (src/ask/host.js)
  // the relay road (src/ask/relay.js, docs/plans/2026-12-14-web-relay.md): the page's own fetch once wrapped, the
  // vendored Link.js/AppRelay.js modules (a Promise), the live link, the road chooser (AppRelay createRoads), the road used last
  relayFetchOrig: null, relayMods: null, relayLink: null, relayChooser: null, relayRoad: "direct", relayPairing: false,
  annotateBusy: false, // ✦ Annotate this song: one run at a time (src/ask/annotate.js)
  annotateLast: null, // the last run's {written, skipped, merged, windows, items} / {error} / {cancelled}
  askModelCache: null,
  askSpanFrozen: null,
  aiWebllm: null,
  aiEngine: null,
  aiEngineModel: null,
  askSentPending: {},
  askGeneral: false,
  askTerminal: false,
  askSwitch: null, // open_song (docs/ai-parity.md §4): {path, title, then, from, said} — queued by the action, run by askLanded once the reply that asked has landed
  askEarlierOpen: false, // the Claude tab's collapsed "Earlier chat" block is open (this run only)
  askCarry: null, // a carried-over request waiting for a tap (the new chat had an unsent draft): {key, text}
  askForwardTimer: null, // askForwardRetrySoon (#1189): the one timer that re-tries a Worker message kept waiting by a busy chat, a load or a take
  askHistory: {key: null, path: null, state: "none", blocks: [], shown: 25}, // the open song's published .ask.md, parsed for the ♪ chat's "Earlier chats" fold (src/ask/history.js): state none|loading|ok|missing; shown = blocks drawn
  askHopKey: null, // the chat whose last message was carried over by open_song — it may not open another song (one hop only)
  askCaps: {bridge: false, terminal: false, sessions: false},
  askSeenPending: {},
  askInboxNo: "",
  askInboxTimer: null,
  askStatusNow: null,
  askStatusRecent: [],
  askStatusNo: "",
  askStatusRecentOpen: false,
  askMoreOpen: false, // the AI header's ⋯ row (model pickers, Recent activity) is showing (src/ask/bridge.js askMoreShow)
  askStatusCommits: null,
  askStatusCommitsAt: 0,
  askQuota: null,
  backupFlushTimer: null,
  deployAt: 0,
  deployTimer: null,
  deployHeld: false,
  askSessionCache: {},
  askShotPending: [],
  askShotBridge: false, // the bridge takes 📷 uploads (its inbox answered); a connected company takes pictures without it (src/ask/shots.js)
  askDraftKey: null,
  askDraftTimer: null,
  askComposingAt: 0,
  askComposingOn: false,
  askJobsCache: null,
  askTerminalFast: 0,
  askTerminalTimer: null,
  askResumeTimer: null,
  wm: null,
  wmOpeners: {},
  wmCloseGuards: {}, // id -> () => false to keep a window open on ✕ (the annotation window's unsaved strip)
  wmRestored: false,
  wmSideMembers: {left: [], right: []},
  wmBottomEls: [],
  filesMirrorT: 0,
  syncReturnToList: false,
  // the Analysis sheet (src/ui/study-sheet.js): the one open answer box
  // ({item, songKey, ta} — songKey so an album run can't land it in the next
  // song), the last Check coverage line (one-shot: cleared on open and on
  // song change), and which folds are open (device-session only, never stored)
  studyDraft: null,
  studyCheck: "",
  studyFolds: {},
  studyChordsOpen: false,
  studyBarNotesOpen: false,
  perfRec: null, // ?perf=1 HUD (step 7, docs/split-plan.md §2.4): null when idle,
  // else the in-flight recording session object. prof() below reads this to
  // decide whether a wrapped call accrues into perfTotal — was a
  // closure-local `rec` inside the old inline wrap()'s IIFE, which could not
  // survive the split (prof() runs from whichever module defines the
  // profiled function, not from app.js's HUD code).
  perfAcct: {},  // name -> ms this second, live even when not recording (was wrap()'s local `acct`)
  perfTotal: {}, // name -> {ms, calls} for the CURRENT recording session only (was wrap()'s local `total`)
};
// prof(name, fn) — step 7 (docs/split-plan.md §2.4 + §4 step 7). The
// self-profiler used to instrument functions from the OUTSIDE, after boot,
// by wrapping globalThis[name] for a fixed name list (NIGHT-ROLL.md "Perf
// HUD + session recorder"): a module's top-level function is a binding, not
// a globalThis property, so that stopped finding anything the moment a
// named function moved out of the inline script (0b) — attribution went
// quietly empty, no error. Fixed at the root instead of patched around:
// each profiled function wraps ITSELF at its own definition site
// (`name = prof("name", name);`, right after `function name(...) {...}`),
// wherever that definition now lives, so the split can keep moving function
// bodies between files without re-breaking this. Lives here, not next to
// PERF_FLAGS (platform/base.js), because EVERY layer must be able to call
// it — including layer-0 modules (e.g. midi/parse.js's secToTick) — and
// platform/ is layer 1: a layer-0 module may not import it (check.mjs rule
// 5). state.js is the one file every layer may import (layer 0, no
// imports of its own), so the query-string gate below is a small,
// deliberate duplicate of PERF_FLAGS's own hand-rolled parse (same
// vm-sandbox-safety shape), not a shared import.
const PERF_ON = (() => {
  try {
    const q = String(location.search || "").replace(/^\?/, "");
    for (const kv of q.split("&")) {
      const i = kv.indexOf("=");
      if ((i < 0 ? kv : kv.slice(0, i)) === "perf") return !!(i < 0 ? "" : decodeURIComponent(kv.slice(i + 1)));
    }
  } catch (err) { /* vm test sandbox: no location — perf is always off there */ }
  return false;
})();
export function prof(name, fn) {
  if (!PERF_ON) return fn; // off: `fn` goes back untouched — no closure, no timing, no cost
  return function (...args) {
    const t0 = performance.now();
    try { return fn.apply(this, args); }
    finally {
      const d = performance.now() - t0;
      S.perfAcct[name] = (S.perfAcct[name] || 0) + d;
      if (S.perfRec) {
        const e = S.perfTotal[name] || (S.perfTotal[name] = { ms: 0, calls: 0 });
        e.ms += d; e.calls++;
      }
    }
  };
}
