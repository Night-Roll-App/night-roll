# Guitar (Night Roll Fretworks) and night-roll-ear

The guitar app listens to a real guitar, shows the note being played, and
grades practice against a score: arpeggios, scales, imported tabs and
scores. `night-roll-ear` is the shared listening library underneath it and
the tuner. SwiftUI, iPad.

Repos: `night-roll-guitar` (private; store name Night Roll Fretworks),
`night-roll-ear` (private; Swift package named `GuitarEar`). Read from the
code on 2026-12-02 by a survey agent; paths are relative to each repo.

## Components

```mermaid
flowchart TB
  subgraph guitar["night-roll-guitar"]
    app["App/Sources<br/>ContentView, FretboardView, NotationView, PracticeView, PracticeRun"]
    lm["ListenerModel.swift<br/>audio glue"]
    hw["Highway/<br/>HighwayModel (pure), HighwayView (Canvas)"]
    gai["AI/GuitarChatHost"]
    subgraph pkgs["Local packages, Foundation only"]
      practice["Practice<br/>Score, PracticeEngine, WaitRun, Ladder, ProgressStore"]
      notation["Notation<br/>Layout, Beams, Rhythm, Smufl, Paging"]
      imp["Import: ScoreImport<br/>Sniff, parsers, PieceBuilder, PieceStore"]
      wem["Import: WwiseAudio<br/>audio decode, C vorbis"]
      theory["Theory (GuitarTheory)<br/>spelling, fretboard, CAGED, fingering"]
    end
  end
  subgraph ear["night-roll-ear (package GuitarEar)"]
    core["GuitarEarCore<br/>PitchDetector, OnsetDetector, NoteTracker, DetectionPipeline, ChordVerifier"]
    eaudio["GuitarEarAudio<br/>AudioInput, AudioSession, TakeRecorder"]
    pulse["PulseCore / PulseAudio<br/>metronome maths, click, backing renderer"]
    amp["CAmpKernel (C) + AmpCore<br/>amp AudioUnit with cabinet responses"]
    fiui["FolderImportUI<br/>import-a-folder sheet, settings, folder drops"]
  end
  nrui["NightRollUI<br/>night-roll-ui: shared SwiftUI theme and controls"]
  tuner["TunerLogic<br/>from night-roll-tuner"]
  bc["vendor/BridgeChat<br/>pinned from claude-bridge"]
  chip["vendor/Chip<br/>console engines via night-roll-ipad"]
  app --> lm --> eaudio --> core
  app --> practice
  app --> notation
  app --> hw
  app --> imp
  app --> theory
  app --> pulse
  app --> amp
  app --> nrui
  app --> fiui
  fiui --> nrui
  app --> tuner
  gai --> bc
  app --> chip
```

## Data flow: from a file to a graded take

```mermaid
flowchart LR
  file["File shared to the app"] --> sniff["Sniff.kind<br/>by content bytes, never by extension"]
  sniff --> parse["Parser<br/>MIDI, MusicXML, .mxl, text tab, Guitar Pro 3/4/5 and .gp, arrangement XML, song archives"]
  parse --> build["PieceBuilder.build<br/>quantise, reduce to one line, fit the neck"]
  build --> save["PieceStore.save<br/>piece.json, sha256 id"]
  save --> path["NotePath"]
  path --> views["NotationView, HighwayView, FretboardView"]
  guitar["Guitar: mic or USB"] --> sink["AudioInput<br/>AVAudioSinkNode copies into a lock-free ring buffer"]
  sink --> thread["Analysis thread<br/>DetectionPipeline.feed"]
  thread --> ev["TrackerEvent<br/>noteOn, pitchUpdate, noteOff"]
  ev --> handle["ListenerModel.handle<br/>noise gate, self-mute"]
  handle --> run["PracticeRun.noteOn"]
  path --> run
  run --> score["PracticeEngine / Score<br/>stars, pitch %, on-time %"]
  score --> prog["ProgressStore<br/>progress.json"]
```

## How the ear hears

| Stage | Method | File (`night-roll-ear/Sources/GuitarEarCore`) |
|---|---|---|
| Pitch | McLeod Pitch Method (normalised square difference), 43 ms window, hop of one eighth | `PitchDetector.swift` |
| Onset | RMS energy rise: 8 dB over the previous 60 ms | `OnsetDetector.swift` |
| Low strings | windowed-sinc decimation, 2048-sample window, 29 Hz floor | `LowPitchPass.swift` |
| Focus on one expected note | 4th-order Butterworth from biquads | `FocusPass.swift` |
| Chords | Hann-windowed FFT, 8192 points (16,384 below E3) | `ChordVerifier.swift` |

Tests use synthetic strings (sines and Karplus-Strong) and score recorded
takes against a fixture format; the recorded-take directory held only its
README when read, so that gate is *unverified* as currently exercised.

## Build and release

xcodegen (`App/project.yml`) defines three apps from one source tree: a dev
build, a lab build (`LAB` flag) and the store build (`PRODUCTION` flag).
`tools/build-ipad.sh` installs to the device; `tools/testflight.sh` uploads
after `tools/check-release.sh` audits the store binary for dev-only
content. Tests run through `tools/test.sh` under a machine-wide lock, with
a nightly full run from launchd (`tools/nightly-tests.sh`). CI is the
changelog check only.

## Size when read

Guitar: about 37,000 lines of Swift in sources, about 29,600 in tests,
1,910 test functions, 845 commits. Ear: about 13,600 lines of Swift and
960 of C, 334 test functions, 98 commits. Fretworks has been live on the
App Store since 2026-11-30 (`night-roll-daw/checklist.md`).

## What's notable

- The audio callback only copies samples and signals; all analysis runs on
  its own thread (`GuitarEarAudio/AudioInput.swift`). Render nodes take new
  settings through an atomic publish-and-acknowledge step.
- Scoring, notation layout, import and theory are Foundation-only packages,
  so `swift test` runs them on the Mac without a simulator.
- The ear forces optimisation even in Debug so autocorrelation stays
  real-time. SwiftPM refuses that flag in remote packages, which is why
  every app depends on the ear by local path.
- Imports are identified by content, size-capped, and stored under a hash;
  eight score formats are accepted and two are refused with a reason.
- Features that can be switched off are tested to produce identical output
  when off (`FocusPassTests`, `StepNoteTests`).
