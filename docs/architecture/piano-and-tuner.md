# Piano and Tuner

Two smaller apps built from the suite's shared parts. Read from the code on
2026-12-02 by a survey agent; paths are relative to each repo.

## Tuner

A chromatic tuner for iPad and iPhone with needle and strobe views, custom
tunings and an intonation check. Repo: `night-roll-tuner` (private).

```mermaid
flowchart LR
  mic["Microphone"] --> ai["AudioInput<br/>night-roll-ear"]
  ai --> dp["DetectionPipeline<br/>extended range, down to B0"]
  dp --> steady["SteadyPitch meter"]
  steady --> model["TunerModel.boot<br/>App/Sources"]
  model --> gate["ListenGate"]
  gate --> state["TunerState<br/>re-centre at 50 cents, smoothing, A4 calibration"]
  state --> needle["Needle / HeadstockView"]
  state --> strobe["StrobeView"]
  dp -- "setFocus on one string" --> inton["IntonationSession"]
  subgraph logic["Sources/TunerLogic (pure package)"]
    gate
    state
    inton
  end
```

- `TunerLogic` is a pure package (depends only on `GuitarEarCore` and
  `PulseCore`); the guitar app reuses it for its own tuning screen.
- In tune means within 2 cents (`TuneZone.green`).
- AI panel through `App/Sources/AI/TunerChatHost.swift` and
  `vendor/BridgeChat`.
- Build: `tools/build-ipad.sh`, `tools/testflight.sh`,
  `tools/check-release.sh`, `tools/test.sh`.
- Size when read: about 9,000 lines of Swift, 272 test functions, 131
  commits. Status: waiting for Apple's review
  (`night-roll-daw/checklist.md`).

## Piano

An iPad app for learning piano from the user's own console music files:
notes fall onto a keyboard and the song waits for the right keys. Repo:
`night-roll-piano` (private). The youngest app (24 commits when read); no
store upload script yet.

```mermaid
flowchart LR
  rip["Console music file"] --> imp["Import/SetImporter, SongBuilder"]
  imp --> chip["vendor/Chip: ChipRenderer<br/>web engines in a WKWebView, nrchip:// scheme"]
  chip --> stems["Per-voice stems (audio)"]
  chip --> midi["Captured MIDI"]
  stems --> song["PianoSong<br/>LibraryStore"]
  midi --> song
  song --> run["Play/PlayRun<br/>modes: wait, play, listen"]
  keys["MIDI keyboard (CoreMIDI) or on-screen keys"] --> judge["Model/WaitJudge, PassJudge"]
  run --> judge
  judge -- "stop and resume" --> transport["Audio/RunTransport<br/>StemPlayer or SamplerSequencer"]
  run --> fall["Play/FallView<br/>falling notes"]
```

- No microphone: input is MIDI or touch.
- Reuses `NightRollCore` from `night-roll-ipad` (MIDI and zip), `PulseCore`
  and `FolderImportUI` from `night-roll-ear`, `NightRollUI` from
  `night-roll-ui`, and the console engines through `tools/chip-sync.sh`.
- The other voices of the song keep playing from their own stems while the
  learner plays one hand.
- Size when read: about 7,300 lines of Swift, 98 test functions.
- BridgeChat is not vendored yet (*planned, per the repo's README*).
