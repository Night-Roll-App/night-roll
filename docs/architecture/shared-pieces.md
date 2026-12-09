# How the shared pieces connect

The suite is twelve repositories. Four of them exist to be shared: the
console engines (in this repo), `night-roll-ear`, `NightRollCore` (inside
`night-roll-ipad`) and `claude-bridge`. Nothing is shared through a package
registry or a git submodule; code moves by pinned copy or by local path.
Read from the code on 2026-12-02.

## Who uses what

```mermaid
flowchart TB
  subgraph sources["Shared sources"]
    engines["Console engines<br/>night-roll-daw/tools: chip-worker + nsf, gbs, spc, psx, ps2, n64"]
    core["NightRollCore<br/>night-roll-ipad/Packages: MIDI, annotations, zip, theory"]
    ear["night-roll-ear<br/>GuitarEarCore, GuitarEarAudio, PulseCore, PulseAudio, AmpCore, FolderImport, FolderImportUI"]
    nrui["night-roll-ui<br/>NightRollUI: theme, BrandBar, chip menus, side panel"]
    tl["TunerLogic<br/>night-roll-tuner/Sources"]
    bcs["BridgeChat (Swift)<br/>claude-bridge/swift"]
    bcw["AI web library<br/>claude-bridge/web + bridge"]
  end
  subgraph products["Apps"]
    web["Night Roll web"]
    retro["Retro Player"]
    ipad["Night Roll iPad"]
    guitar["Guitar (Fretworks)"]
    piano["Piano"]
    tuner["Tuner"]
    chat["NR Chat"]
  end
  engines == "same files" ==> web
  engines -- "tools/package.mjs --player" --> retro
  engines -- "tools/sync-chip-web.sh (copy + SOURCE-REV)" --> ipad
  ipad -- "tools/chip-sync.sh (ChipRenderer + ChipWeb)" --> guitar
  ipad -- "tools/chip-sync.sh" --> piano
  core --> ipad
  core -- "local path" --> piano
  ear -- "local path" --> ipad
  ear -- "local path" --> guitar
  ear -- "local path" --> piano
  ear -- "local path" --> tuner
  nrui -- "local path" --> ear
  nrui -- "local path" --> ipad
  nrui -- "local path" --> guitar
  nrui -- "local path" --> piano
  nrui -- "local path" --> tuner
  tl -- "local path" --> guitar
  bcs -- "tools/bridgechat-sync.sh --ref sha" --> ipad
  bcs -- "bridgechat-sync" --> guitar
  bcs -- "bridgechat-sync" --> tuner
  bcs -- "bridgechat-sync" --> chat
  bcw -- "tools/ai-sync.mjs --ref" --> web
```

## The three ways code is shared

| Way | Used for | How drift is caught |
|---|---|---|
| Hash-pinned copy | `claude-bridge/web` into this repo's `vendor/ai/` | `tools/ai-sync.mjs --check` in `npm test`: every file's sha256 must match `vendor/ai/files.json`, and `vendor/ai/VERSION` must not say "dirty". The sync also rewrites `AI_LIB` in `sw.js` so the service-worker cache turns over |
| Commit-pinned copy | `claude-bridge/swift` into each Swift app's `vendor/BridgeChat`; the console engines into `night-roll-ipad/Resources/ChipWeb`, and from there into Guitar and Piano | `tools/bridgechat-sync.sh --check` re-exports the pinned commit and diffs; `VERSION` and `SOURCE-REV` files record the commit |
| Local path package | `night-roll-ear`, `night-roll-ui`, `NightRollCore`, `TunerLogic` | none needed: the apps build against the sibling checkout. The ear forces optimisation in Debug, which SwiftPM only allows for local packages |

Each app upgrades its pin on purpose, so the pins differ. When read:
NR Chat and this repo's `vendor/ai` were on the bridge's head commit, and
the iPad, Guitar and Tuner apps were each on an earlier one.

## One set of console engines, four runtimes

```mermaid
flowchart LR
  src["tools/nsf, gbs, spc, psx, ps2, n64<br/>plain ES modules"] --> a["Browser<br/>module Worker (tools/chip-worker.mjs)"]
  src --> b["Node<br/>vm test suite, tools/import-set.mjs, tools/recapture.mjs"]
  src --> c["Capacitor WebView<br/>Retro Player, packaged bundle"]
  src --> d["WKWebView inside native Swift apps<br/>custom nrchip:// scheme, ChipRenderer.swift"]
```

The engines are written once in dependency-free JavaScript. The native apps
do not port them; they host them. `night-roll-ipad/tools/capture-parity.mjs`
checks that a native capture matches the web's.

## One song format, two implementations

A song is a standard `.mid` plus an annotations file (`.rollnotes`,
versioned JSON; `docs/annotations-v2.md`, `docs/annotations-v2.schema.json`).
The web reads and writes it in `src/midi/` and `src/model/rollnotes.js`;
the native app in `NightRollCore` (`MidiParser`, `MidiWriter`, `Rollnotes`,
`RollnotesWriter`). Golden-file tools (`nr-parity`, `nr-rollnotes-golden`)
compare the two.

## Repositories

| Repo (GitHub org Night-Roll-App) | What | Visibility |
|---|---|---|
| `night-roll` (checked out as `night-roll-daw`) | web app, console engines, these docs | public |
| `night-roll-ipad` | native iPad app, `NightRollCore` | private |
| `night-roll-app` | Capacitor shells: iPad web shell and Retro Player | private |
| `night-roll-guitar` | guitar practice app | private |
| `night-roll-ear` | listening library, metronome, amp, shared UI | private |
| `night-roll-tuner` | tuner, `TunerLogic` | private |
| `night-roll-piano` | piano learning app | private |
| `night-roll-chat` | NR Chat | private |
| `claude-bridge` | bridge server, web AI library, BridgeChat | private |
| `front-desk` | routing session rules | private |
| `site` (checked out as `night-roll-site`) | product website | public |
| `chord-shapes` | chord-progression search (Node); no app consumes it yet (*unverified*) | private |
