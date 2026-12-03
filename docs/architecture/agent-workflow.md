# The agent workflow

The suite is built by one person directing AI coding agents. He decides
what gets built and tests it by ear and by hand; a main Claude Code session
plans the work, hands it to other agents, checks it and ships it. This page
describes how that runs. Sources are named per item; the model split lives
in the main session's memory files, not in a repo, so it is marked as such.

## Roles

```mermaid
flowchart TB
  josh["Josh<br/>asks, listens, tests on the device, vetoes"]
  subgraph mac["Mac"]
    main["Main session (Claude Code)<br/>orchestrates, ships, installs"]
    planner["Planner / reviewer agent<br/>strongest model: design, plan, plan review, code review"]
    builder["Builder agent<br/>default model: implements a reviewed plan in its own git worktree"]
    small["Small-change agent<br/>fast model: exact edits, merges, installs"]
    watcher["Liveness watcher<br/>fires when a builder goes quiet for 20 min"]
  end
  bridge["claude-bridge<br/>messages, status, agents panel, approval cards"]
  ci["GitHub Actions"]
  dev["iPad / iPhone"]
  josh <--> bridge <--> main
  main -- "relays his words and constraints" --> planner
  planner -- "docs/plans/date-topic.md" --> main
  main --> builder
  builder -- "branch in a worktree" --> main
  main --> planner
  main --> small
  watcher -.-> main
  main -- "push" --> ci
  main -- "build + install scripts" --> dev
  dev --> josh
```

- **Model split** (*from the main session's memory, not in a repo*): the
  strongest model designs, plans and reviews; a second model builds by
  default; a fast model takes exact small changes. Anything the size of one
  button skips the plan and goes straight to a targeted test and a push.
- **Plans are files.** `docs/plans/` held 83 plan documents when read, 12
  of them reviews. A plan's questions each carry the default the builder
  will use, so work never waits on an answer (`CLAUDE.md`, "Decide; never
  park work on a question").
- **Advisors stay unsteered**: the planner gets his words and the
  constraints, not the main session's preferred answer (*memory*).
- **Worktrees isolate builders.** When read, the repos had 67 (web), 134
  (iPad), 105 (guitar), 29 (ear), 25 (bridge) and 22 (tuner) git worktrees.
  Other sessions share the main checkout, so a commit stages only its own
  paths and pulls before pushing.
- About two thirds of this repo's 3,777 commits carry a Claude co-author
  trailer (2,493 when read; first commit 2026-07-21).

## A feature, from request to device

```mermaid
sequenceDiagram
  participant J as Josh (iPad)
  participant M as Main session
  participant P as Planner / reviewer
  participant B as Builder
  participant C as CI
  J->>M: request through the bridge
  M-->>J: ack before work starts
  M->>P: design and plan
  P-->>M: plan with defaults for every open question
  M->>P: independent review of the plan
  M->>B: build from the reviewed plan, in a worktree
  Note over M,B: liveness watcher running
  B-->>M: branch + report
  M->>P: code review before merge
  M->>M: local vm tests, shipping checklist
  M->>C: push (hash check: local head equals origin)
  M->>J: build installed on the device, short note
  J-->>M: ear / hand report, treated as a failing test if it sounds wrong
  C-->>M: browser suite result, checked in the background
```

## The shipping checklist (web)

From `CLAUDE.md`. Every user-facing feature needs all of these, and tests
enforce most of them:

| Step | Enforced by |
|---|---|
| Code + vm tests green | `npm test` (`tools/run-tests.mjs`) |
| Help sheet entry | drift keyword list in `tests/night-roll.test.mjs` |
| Generated manual | `tools/build_help.mjs` writes `docs/HELP.md` |
| An AI action for the feature | `src/ask/actions.js` registry, `docs/ai-parity.md`, `tools/build_ask_help.mjs` |
| Changelog line | `tools/changelog-check.mjs`, `.github/workflows/changelog.yml` |
| Module rules | `tools/split/check.mjs` (layers, no top-level state, preload list equals `src/`) |
| Browser check, then push with a hash check | by the session; Pages deploys on push |

## Guard rails that came from incidents

Each of these is a written rule with the incident beside it (`CLAUDE.md`
and the session's memory).

- **His songs are his.** No agent edits a composition without approval for
  that instance; tests use scratch songs.
- **Learning mode.** No session names a key, a meter or a chord for him;
  tools report facts on request only.
- **Tests never run in parallel or headless on his machine.** The full
  browser suite runs only in CI; local runs go through one runner, one file
  at a time, because the machine is also his instrument.
- **Stored data is never deleted by a fix**, and save or load changes ship
  only after a real edit, reload and compare in a browser.
- **No one-off hacks in capture engines.** A game's identity may choose
  where to look, never how the music sounds.
- **One AI writes code.** Bridge-spawned sessions are read-only; the
  routing session never implements.
- **Reproduce before working around** a platform problem; **revert to the
  last build he confirmed** before theorising about a regression.

## CI and install paths

| Repo | CI | Device install | Store |
|---|---|---|---|
| web (this repo) | `tests.yml`: vm suite + Playwright on Chromium and WebKit, on push and nightly; `changelog.yml`; `howto-video.yml` | GitHub Pages on push | n/a |
| Night Roll iPad | changelog check | `tools/build-ipad.sh` (`devicectl`) | `tools/testflight.sh`, `tools/check-release.sh` |
| Retro Player | changelog check | `tools/install-player-dev.sh` (iPhone + iPad) | `tools/testflight.sh --player` |
| Guitar | changelog check; nightly full local run from launchd | `tools/build-ipad.sh` | `tools/testflight.sh` |
| Tuner | changelog check | `tools/build-ipad.sh` | `tools/testflight.sh` |
| claude-bridge | `test.yml`: Node suite | launchd restart on the Mac | n/a |

App Store Connect submission is scripted in this repo's `tools/asc/`. The
release state is tracked in `checklist.md`.

## What's notable

- The rules are written where agents read them: each repo's `CLAUDE.md`,
  loaded at session start, plus a memory index of lessons with the reason
  and the incident for each.
- Review is independent by construction: the reviewer gets the code and the
  constraints, not the builder's conclusion.
- The human is reachable without being at the desk: messages, live status,
  the list of running agents and permission approvals all arrive on the
  iPad through the bridge ([bridge-and-chat.md](bridge-and-chat.md)).
- Silent failure is planned for: a watcher per builder, a watcher for the
  message queue that must always be relaunched, and CI polled in the
  background rather than waited on.
