# Night Roll for iPad (native)

The native iPad version of Night Roll: a piano roll that plays and shows
MIDI songs, with a mixer, practice tools, editing and an AI panel
(`night-roll-ipad/HELP.md`). SwiftUI on iOS 17, iPad only.

Repo: `night-roll-ipad` (private). Read from the code on 2026-12-02 by a
survey agent; paths are relative to that repo unless they name another.

## Components

```mermaid
flowchart TB
  subgraph app["Target NightRollNative (Sources/)"]
    ui["SwiftUI views<br/>RollView, PianoCanvas, TracksView, ScoreView, MixerView, Dock/"]
    player["Player.swift (+ extensions)<br/>MainActor hub"]
    editor["EditorModel.swift, RollModel.swift"]
    audio["AudioHost.swift<br/>one AVAudioEngine, 32 samplers, one AVAudioSequencer"]
    store["SongStore.swift, UndoStore, Library, Prefs"]
    io["ImportHub, Importer, Capture.swift, ChipRenderer.swift<br/>ExportFiles, ScorePDF, Publish"]
    ai["Sources/AI<br/>NativeChatHost, SongChatHost, AIServer, Tools/"]
  end
  subgraph core["Packages/NightRollCore (local Swift package)"]
    midi["MidiParser, MidiWriter"]
    rn["Rollnotes, RollnotesWriter"]
    plan["SongEditor, SongPlan, EditOps"]
    more["Analysis, Export (MusicXML, Tab), Gen (Drummer, Bassist), Score, Theory"]
  end
  subgraph shared["From other repos"]
    bc["vendor/BridgeChat<br/>pinned copy of claude-bridge/swift"]
    earui["NightRollUI<br/>product of ../night-roll-ear"]
    chipweb["Resources/ChipWeb<br/>the web app's console engines, copied by tools/sync-chip-web.sh"]
  end
  ui --> player --> editor
  player --> audio
  player --> store
  editor --> plan
  store --> midi
  store --> rn
  io --> chipweb
  ai --> bc
  ui --> earui
  io --> midi
```

Built with xcodegen from `project.yml`. The `Release` configuration defines
`STORE` (`Sources/Edition.swift`), which removes the built-in development
bridge address; the store app has no AI server until the user enters one,
and falls back to an on-device model (`Sources/AI/AIServer.swift`,
BridgeChat `LocalModel`).

## Data flow: open, play, edit, save

```mermaid
flowchart LR
  files["Documents/Songs/dir<br/>song.mid + song.rollnotes.json (never changed)"] --> select["Player.select()"]
  select --> parse["MidiParser.parse<br/>off the main actor"]
  parse --> splan["SongPlan.make(song, annotations)"]
  splan --> load["AudioHost.load(plan)<br/>sequencer + one sampler per track"]
  splan --> models["RollModel, EditorModel"]
  models -- "edit" --> apply["Player.applyEdit"]
  apply --> load
  models -- "autosave" --> flush["EditorModel.flushMidi<br/>MidiWriter.write, parse back, compare"]
  flush -- "match" --> draft["SongStore.writeDraft<br/>draft.mid, atomic replace"]
  flush -- "mismatch" --> side["draft-mismatch-ts.mid<br/>old draft kept"]
  draft --> ver["saveVersion()<br/>versions/ts.mid, 20 kept"]
```

## Data flow: console rips on the native app

The native app does not port the emulators. It runs the web app's own
JavaScript engines inside a hidden `WKWebView`, served through a custom URL
scheme, and takes the result back into Swift.

```mermaid
flowchart LR
  rip["Rip file<br/>NSF, GBS, SPC, PSF, PSF2, USF"] --> cap["Capture.swift"]
  cap --> web["WKWebView on nrchip:// scheme<br/>ChipSchemeHandler in ChipRenderer.swift"]
  web --> eng["Resources/ChipWeb/tools<br/>chip-worker.mjs + tools/nsf, gbs, spc, psx, ps2, n64"]
  eng --> out["Notes (MIDI bytes) and rendered audio"]
  out --> store["SongStore: song.mid"]
  out --> clips["AudioHost+Clips: console audio"]
```

`Resources/ChipWeb/SOURCE-REV` records the web commit the engines came from.
`tools/capture-parity.mjs` and `tools/parity-all.sh` compare native captures
with the web's.

## Data flow: AI panel

`ChatPanel` → `NativeChatHost` (tools `now_playing`, `list_songs`,
`open_song`, `act`) → BridgeChat `ChatSession` (the turn loop that runs tool
calls) → `BridgeClient` → `POST /v1/chat/completions` on the bridge, streamed.
See [bridge-and-chat.md](bridge-and-chat.md).

## Build and release

| Step | Script |
|---|---|
| Dev install to the iPad | `tools/build-ipad.sh` (xcodegen, Debug build, a deploy countdown through the bridge, `xcrun devicectl` install and launch) |
| Store upload | `tools/testflight.sh <build>` (refuses a dirty tree, runs `tools/check-release.sh` before and after archiving, bumps the build number, exports with an App Store Connect API key) |
| Release audit | `tools/check-release.sh` (no game audio, no forbidden names, no private network addresses in the bundle) |
| CI | `.github/workflows/changelog.yml` only; tests run locally through Xcode |

## Size when read

195 Swift files and about 42,800 lines in `Sources/`; 59 files and about
10,400 lines in `NightRollCore`; about 1,440 test functions (about 1,040
unit, 400 UI). 516 commits since 2026-10-21. Live on the App Store since
2026-11-30 (`night-roll-daw/checklist.md`).

## What's notable

- Saves are verified by reading them back: write, re-parse, compare with
  what is on screen, and only then replace the draft
  (`Sources/EditorModel.swift`).
- One audio engine for the life of the app and a fixed sampler pool; the
  comments in `Sources/AudioHost.swift` record the `AVAudioSequencer`
  workarounds. An offline rendering mode lets tests measure audio.
- The console engines are shared with the web app file for file, so a
  capture fix lands in both.
- The song logic lives in a package (`NightRollCore`) that also builds on
  macOS, with command-line parity tools (`nr-parity`,
  `nr-rollnotes-golden`) that check it against the web app's output.
- Store and development builds differ by one compile flag and are audited
  by a script before upload.
