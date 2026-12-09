# Architecture

> The suite-wide diagram (devices, tailnet, bridge, NR Chat, boards, apps, shipping) now lives in
> [nr/ARCHITECTURE.md](https://github.com/Night-Roll-App/nr/blob/main/ARCHITECTURE.md); the pages below stay as per-system detail.

Diagrams and short write-ups for everything in the Night Roll suite,
written from the code on 2026-12-02. Diagrams are Mermaid; GitHub renders
them in place. A one-page overview of the same diagrams is also published
as a private web page; this directory is its source, so it cannot be lost.
`overview.html` is that page, generated from these files by
`node docs/architecture/build-overview.mjs docs/architecture` (never edit it
by hand).

| Page | Covers |
|---|---|
| [night-roll-web.md](night-roll-web.md) | this repo: the ES-module layers, the console capture engines, rip to playback, the Ask AI actions, tests and CI |
| [night-roll-ipad.md](night-roll-ipad.md) | the native iPad app: SwiftUI, `NightRollCore`, the audio host, verified saves, console engines hosted in a web view |
| [retro-player.md](retro-player.md) | the listening edition for iPhone and iPad: packaging, the Capacitor shell, the queue and the seek bar |
| [guitar-and-ear.md](guitar-and-ear.md) | the guitar practice app and the shared listening library: import, pitch detection, scoring |
| [piano-and-tuner.md](piano-and-tuner.md) | the tuner and the piano learning app |
| [bridge-and-chat.md](bridge-and-chat.md) | claude-bridge, the BridgeChat package, NR Chat, push, the agents panel, approval cards, the message watcher |
| [shared-pieces.md](shared-pieces.md) | how code is shared across the twelve repos: pinned copies, local packages, one set of engines in four runtimes |
| [agent-workflow.md](agent-workflow.md) | how the suite is built: planner, builder and reviewer agents, guard rails, CI and install paths |

## The suite on one page

```mermaid
flowchart TB
  subgraph people["People"]
    user["Musician"]
    josh["Developer"]
  end
  subgraph apps["Apps"]
    web["Night Roll web<br/>browser, GitHub Pages"]
    ipad["Night Roll iPad<br/>native SwiftUI"]
    retro["Retro Player<br/>iPhone + iPad"]
    guitar["Fretworks (guitar)<br/>iPad"]
    tuner["Tuner<br/>iPhone + iPad"]
    piano["Piano<br/>iPad, in development"]
    chat["NR Chat<br/>developer tool"]
  end
  subgraph shared["Shared code"]
    engines["Console sound engines<br/>NES, Game Boy, SNES, Genesis, PS1, PS2, N64"]
    core["NightRollCore<br/>MIDI + annotations"]
    ear["night-roll-ear<br/>pitch detection, metronome, amp"]
    bc["BridgeChat + AI web library"]
  end
  subgraph macside["Developer's Mac"]
    bridge["claude-bridge server"]
    agents["Claude Code sessions<br/>planner, builders, reviewer"]
  end
  user --> web
  user --> ipad
  user --> retro
  user --> guitar
  user --> tuner
  engines --> web
  engines --> retro
  engines --> ipad
  engines --> guitar
  engines --> piano
  core --> ipad
  core --> piano
  ear --> guitar
  ear --> tuner
  ear --> piano
  ear --> ipad
  bc --> web
  bc --> ipad
  bc --> guitar
  bc --> tuner
  bc --> chat
  josh --> chat --> bridge --> agents
  agents -- "commits, builds, installs" --> apps
```

## Conventions for these pages

- Every claim names the file it came from. Counts say "when read"
  (2026-12-02) and will drift.
- Anything not traced in the code is marked *unverified*.
- Left out on purpose: business and revenue notes, personal data, keys and
  tokens (a key's file path may appear, never its contents), private
  network addresses, and game titles. Console and file-format names are
  fine.
- Update the page when the system it describes changes shape: a new repo, a
  new shared package, a new runtime for the engines, a new route group on
  the bridge.
