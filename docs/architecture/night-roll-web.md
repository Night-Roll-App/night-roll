# Night Roll web (this repo)

A browser app for studying and writing music on a piano roll. It imports
console sound rips by emulating each console's sound hardware in the
browser, turns them into editable MIDI plus annotations, and plays them
back either through the emulated console or through its own synth.

Repo: `night-roll-daw` (GitHub `Night-Roll-App/night-roll`, public, deployed
by GitHub Pages). Technical reference: `NIGHT-ROLL.md`. Everything below was
read from the code on 2026-12-02; items marked *unverified* were not traced
end to end.

## Components

No build step. `index.html` is markup only, `css/app.css` is the stylesheet,
and the app is 123 plain ES modules under `src/` (about 46,700 lines) served
as they are. `tools/split/check.mjs` enforces a layer order: a module may
import only from its own layer or a lower one.

```mermaid
flowchart TB
  subgraph L5["Layer 5: wiring"]
    main["src/main.js<br/>init calls in fixed order, then boot()"]
    wire["src/wire.js<br/>binds upcall ports"]
  end
  subgraph L4["Layer 4: features"]
    ui["src/ui<br/>chrome, sheets, note editor, window manager, mixer"]
    input["src/input<br/>gestures, keyboard, record"]
    imp["src/import<br/>hub, capture, stems, zip"]
    ask["src/ask<br/>AI panel, actions registry, bridge client"]
    sync["src/sync<br/>publish"]
    session["src/session<br/>boot, song open/save, files"]
    player["src/player<br/>Retro Player edition"]
  end
  subgraph L3["Layer 3: sound and picture"]
    audio["src/audio<br/>engine, transport, voices, chip, chip-stream, clips"]
    render["src/render<br/>roll, score, tracks, instrument"]
  end
  subgraph L2["Layer 2: the song"]
    model["src/model<br/>rollnotes, selection, versions, undo, provenance"]
    gen["src/gen<br/>drummer, bassist, march"]
    exp["src/export<br/>MusicXML, tab"]
  end
  subgraph L1["Layer 1: platform"]
    platform["src/platform<br/>storage (IndexedDB), folder, service worker, mode"]
  end
  subgraph L0["Layer 0: leaves"]
    state["src/state.js<br/>S: all mutable state"]
    midi["src/midi<br/>parse, write"]
    theory["src/theory<br/>chords, key"]
    hooks["src/hooks.js<br/>upcall ports"]
  end
  L5 --> L4 --> L3 --> L2 --> L1 --> L0
  subgraph outside["Loaded on demand, outside src/"]
    worker["tools/chip-worker.mjs<br/>module Worker"]
    engines["tools/nsf, gbs, spc, vgm, psx, ps2, n64<br/>CPU + sound chip emulators"]
    vendorai["vendor/ai/web<br/>AI library, vendored from claude-bridge"]
  end
  audio -. "dynamic import by CHIPS table" .-> worker
  worker --> engines
  ask --> vendorai
```

Key files:

| Piece | Where |
|---|---|
| Entry, init order | `src/main.js`, `src/wire.js`, `src/session/boot.js`, `tests/boot-order.test.mjs` |
| State | `src/state.js` (`S`); no other module holds a top-level `let` |
| Layer rules | `tools/split/check.mjs` (`LAYERS`), `docs/split-plan.md` |
| Song model and annotation format | `src/model/rollnotes.js`, `docs/annotations-v2.md`, `docs/annotations-v2.schema.json` |
| MIDI in and out | `src/midi/parse.js` (`parseMidi`), `src/midi/write.js` (`writeMidi`) |
| Console formats table | `src/audio/chip.js` (`CHIPS`: nsf, gbs, spc, vgm, psf, psf2, usf) |
| Capture (rip to notes) | `src/import/capture.js` (`captureChipTrack`, `impCapture`, `commitImports`) |
| Import hub | `src/import/hub.js` (`openPickedFiles`, `localMidiOpen`) |
| Console render off the main thread | `tools/chip-worker.mjs`, `src/audio/chip-stream.js` (streamed render under a memory budget) |
| Publish | `src/sync/publish.js` (`publishSong`, `publishAllJobStart`) |
| Offline / installable | `sw.js`, `src/platform/sw.js` |
| Editions | `src/edition.js` (`EDITION` "web", rewritten to "app" or "player" by `tools/package.mjs`) |

## Capture engines

Each console has a directory under `tools/` holding its file parser, a CPU
or sequence interpreter, a notes reconstructor and an audio renderer. The
same modules run in three places: the browser (through the worker), Node
tests, and terminal tools such as `tools/import-set.mjs`.

| System | File kind | Directory | What is emulated or interpreted |
|---|---|---|---|
| NES | `.nsf` | `tools/nsf` | 6502 CPU (`cpu6502.mjs`), APU render (`apu-render.mjs`) |
| Game Boy | `.gbs` | `tools/gbs` | SM83 CPU (`cpu-sm83.mjs`), APU render |
| SNES | `.spc` | `tools/spc` | SPC700 CPU (`cpu-spc700.mjs`), DSP state, BRR sample decode (`brr.mjs`) |
| Genesis | `.vgm` | `tools/vgm` | register log to notes; no console audio renderer in the runtime list (parked, `docs/adding-a-console.md`) |
| PlayStation | `.psf` | `tools/psx` | sequence drivers (`seq.mjs`, `akao.mjs`, `smds.mjs`), instrument banks (`vab.mjs`, `wds.mjs`), SPU render (`spu-render.mjs`) |
| PlayStation 2 | `.psf2` | `tools/ps2` | sequence and bank readers (`sq.mjs`, `hd.mjs`, `bgm.mjs`, `wd.mjs`) |
| Nintendo 64 | `.usf` | `tools/n64` | sequence players (`seq-libultra.mjs`, `ead-usf.mjs`, `rare.mjs`), sample bank + VADPCM decode (`bank.mjs`, `vadpcm.mjs`), render (`render.mjs`) |

`tools/instruments/` extracts each console's instruments and writes SF2
(`sf2.mjs`). Adding a console is a nine-step checklist in
`docs/adding-a-console.md`.

## Data flow: rip to playback

```mermaid
flowchart LR
  rip["Rip file or zip<br/>picked, dropped, or handed to the app"] --> hub["openPickedFiles<br/>src/import/hub.js"]
  hub --> sniff["CHIPS magic check<br/>src/audio/chip.js"]
  sniff --> mods["chipModules(kind)<br/>dynamic import of tools/console"]
  mods --> cap["captureChipTrack<br/>run the driver, log registers or sequence events"]
  cap --> notes["notes.mjs<br/>notes, tempo map, loop, per-note bend/volume series"]
  notes --> mid["writeMidi<br/>format-1 .mid"]
  mid --> draft["Device draft<br/>IndexedDB via src/platform/storage.js"]
  cap --> keep["Original rip bytes kept<br/>IndexedDB"]
  draft --> commit["commitImports / publishSong<br/>.mid + .rollnotes + album.json"]
  commit --> repo["Songs repo on GitHub, or a local folder"]
  keep --> vault["Game files repo<br/>uploaded at publish"]
  draft --> open["setSong<br/>src/session/song.js"]
  open --> roll["Piano roll<br/>src/render/roll.js"]
  open --> choose{"Console voice or synth?"}
  choose -- "console" --> worker["chip-worker renders<br/>one PCM buffer per track"]
  choose -- "synth" --> voices["src/audio/voices.js<br/>oscillators, SoundFont"]
  worker --> transport["src/audio/transport.js<br/>Web Audio scheduling"]
  voices --> transport
```

The `.mid` is what the roll, the synth and edits use. The console voice
replays the original rip, so a song sounds like the hardware while staying
editable. Annotations and the `.mid` are the only song state; nothing that
belongs to a song lives in `localStorage` (repo `CLAUDE.md`).

## Data flow: Ask (in-app AI)

```mermaid
sequenceDiagram
  participant U as User
  participant C as src/ask/client.js
  participant X as src/ask/context.js
  participant B as vendor/ai/web (backends, sse)
  participant M as Model server
  participant A as src/ask/actions.js
  U->>C: message in the AI panel (askSend)
  C->>X: build context (notes in the ruler's frame, annotations)
  C->>B: chat with one tool declared: act
  B->>M: OpenAI-compatible stream, or the Mac bridge
  M-->>B: text deltas and act calls
  B-->>C: SSE parsed (aiSSE)
  C->>A: askAct runs each action in order
  A-->>C: plain-word outcome per action
  C-->>U: reply, and the song has changed on screen
```

Every user-facing feature ships with an action in the one registry
(`ASK_ACTIONS`, 41 entries when read; many entries take several ops). There
is one tool schema, `act`, so the prompt stays fixed while features grow.
`docs/ai-parity.md` is the inventory; Help's AI commands page is generated
from the registry by `tools/build_ask_help.mjs`.

## Tests and CI

| What | Where | Size when read |
|---|---|---|
| vm suite | `tests/*.test.mjs`, harness `tests/harness.mjs` loads `src/` as real ES modules in `node:vm` | 68 files, about 1,850 test cases |
| Runner | `tools/run-tests.mjs` (one file at a time, every file runs) | |
| Browser suite | `tests/e2e/*.spec.mjs` (Playwright, Chromium + WebKit) | 5 spec files, 40 tests |
| CI | `.github/workflows/tests.yml` (push, nightly, manual), `changelog.yml`, `howto-video.yml` | |
| Structure checks | `tools/split/check.mjs`, `tools/ai-sync.mjs --check`, `tools/changelog-check.mjs` | |

Real-rip tests run only when the rip directory exists on the machine; rips
are never committed.

## What's notable

- Seven console sound systems run in the browser from first-party
  JavaScript emulators and sequence interpreters, with no WebAssembly and
  no third-party emulator cores in the runtime list (`tools/package.mjs`
  `RUNTIME_ENTRIES`).
- Captures write what the driver did as standard MIDI: per-note volume
  shape, slides as separate notes, program changes, pan, reverb send
  (`docs/adding-a-console.md` step 3).
- No per-game tables: a game's identity may only choose where to look,
  never how the music sounds (repo `CLAUDE.md`).
- A 228 KB plan (`docs/split-plan.md`) took a one-file app to 123 layered
  modules with the boot order held statement by statement by a test.
- Large songs render as a stream under a memory budget chosen per device
  (`chipRenderBudget` in `src/audio/chip.js`, `src/audio/chip-stream.js`).
- The Help manual (`docs/HELP.md`) and the AI command list are generated;
  a drift test fails when a feature has no help entry.
- Learning mode: tools report facts on request and never name a key, a
  meter or a chord for the learner (repo `CLAUDE.md`).
