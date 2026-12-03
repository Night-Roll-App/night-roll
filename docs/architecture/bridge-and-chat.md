# claude-bridge and NR Chat

The bridge is a small server on the Mac that lets the iPad apps talk to
Claude Code sessions running in a terminal: send a message, read the reply,
watch the agents work, and approve permission requests from a card on the
iPad. NR Chat is a chat-only iPad app built on the same Swift package.

Repos: `claude-bridge` (private; `bridge/` Node server, `web/` browser
modules, `swift/` BridgeChat package), `night-roll-chat` (private),
`front-desk` (private; rules and thread archive for the routing session).
Read from the code on 2026-12-02 by a survey agent; paths are relative to
each repo. Host names, addresses and tokens are left out on purpose.

## Components

```mermaid
flowchart LR
  subgraph ipad["iPad / iPhone"]
    chat["NR Chat<br/>night-roll-chat/App"]
    apps["Guitar, Tuner<br/>vendor/BridgeChat"]
    web["Night Roll web panel<br/>vendor/ai/web"]
  end
  subgraph mac["Mac"]
    subgraph bridge["Bridge: bridge/server.mjs on node:http, launchd com.nightroll.bridge"]
      routes["HTTP routes /v1/..."]
      jobs["Job runner<br/>spawns read-only claude CLI"]
      apns["bridge/apns.mjs<br/>HTTP/2 + ES256 JWT"]
      agents["bridge/agents.mjs<br/>agents panel store"]
      stems["bridge/stems.mjs<br/>Demucs + Basic Pitch job"]
      state[("State dir<br/>jobs, inbox, terminal, sessions, shots, backups")]
    end
    watch["tools/term-watch.sh<br/>long-poll, one copy"]
    session["Claude Code session<br/>the one AI that writes code"]
    hook["tools/bridge-hook.mjs<br/>Claude Code hooks"]
    cli["tools/claude-bridge.mjs<br/>--say --status --done --forward"]
  end
  apple["Apple Push Notification service"]
  chat --> routes
  apps --> routes
  web --> routes
  routes --- state
  routes --> jobs
  watch -- "GET /v1/terminal (wait 25 s)" --> routes
  watch -- "exits with the message, waking" --> session
  session --> cli --> routes
  session -- "PermissionRequest" --> hook --> routes
  routes --> apns --> apple --> ipad
  session -- "agent start / msg / done" --> agents
```

| Piece | Where |
|---|---|
| Server entry | `claude-bridge/bridge/server.mjs` (`main`, `startBridge`); this repo runs it through the shim `tools/claude-bridge.mjs` with `tools/ai-profile.mjs` |
| launchd agent | `claude-bridge/bridge/launchd/install.sh`, `template.plist` (RunAtLoad, KeepAlive); this repo's `tools/launchd/` |
| Push | `claude-bridge/bridge/apns.mjs`, `docs/apns.md`; key file at `~/.night-roll-bridge/apns/AuthKey_<KEYID>.p8` (path only) |
| Watcher | `claude-bridge/tools/term-watch.sh`; this repo's `tools/term-watch.sh` execs it |
| Hooks | `claude-bridge/tools/bridge-hook.mjs` (one script, dispatched on the hook event name) |
| Swift package | `claude-bridge/swift/Package.swift`: products `BridgeChat`, `BridgeChatDictation`, `BridgeChatTestSupport` |
| Main Swift types | `AIWindow`, `ChatSession`, `BridgeClient`, `BridgeRoutes`, `BridgeMonitor`, `TerminalChat`, `AgentsStore`, `AgentsPanel`, `AskCards`, `BridgePush`, `LocalModel` |
| Web panel | `claude-bridge/web/` (13 modules: `backends.js`, `client.js`, `window.js`, `store.js`, `sse.js`, ...) |
| Front Desk rules | `front-desk/CLAUDE.md` |

Route groups (all under `/v1`, in `bridge/server.mjs`): `chat/completions`
(OpenAI-compatible, streamed, run as a job), `jobs`, `sessions`, `inbox`,
`terminal` (+ `done`, `chat`), `agents`, `asks` (approval cards), `grants`,
`ai-session`, `status`, `app-state`, `deploy`, `apns/register`, `shot` and
`shots`, `images`, `backups`, `takes`, `stems`.

## Data flow: a message from the iPad

```mermaid
sequenceDiagram
  participant I as iPad app (BridgeChat)
  participant B as Bridge
  participant W as term-watch.sh
  participant S as Claude Code session
  participant A as APNs
  I->>B: POST /v1/terminal (message, app id)
  B-->>I: instant ack note
  B->>W: parked long-poll returns
  W->>S: prints the message and exits, which wakes the session
  S->>B: --say "understood" (POST /v1/inbox)
  S->>B: --status "building" (POST /v1/status)
  Note over S: does the work, relaunches the watcher
  S->>B: --done n "result" (POST /v1/terminal/done)
  B->>A: push (chat app notes)
  A-->>I: notification
  I->>B: GET /v1/inbox?since
  B-->>I: the reply, read ticks updated
```

When no session is live the bridge answers the message itself with a
one-off, read-only `claude -p` child. A plain question to a live session
first goes to a read-only router helper that either answers it or passes it
on.

## Data flow: an approval card

```mermaid
sequenceDiagram
  participant S as Claude Code session
  participant H as bridge-hook.mjs
  participant B as Bridge
  participant A as APNs
  participant I as iPad (AskCards)
  S->>H: PermissionRequest hook fires
  H->>B: POST /v1/asks (tool, summary)
  B->>A: push "Claude needs your OK"
  H->>B: GET /v1/asks/:id?wait (long-poll)
  I->>B: GET /v1/status shows the open card
  I->>B: POST decision to the separate decision listener
  Note over B: private-network only, approver identity checked, first decision wins
  B-->>H: allowed or denied
  H-->>S: hook output: allow, or fall back to the prompt on the Mac
```

## What's notable

- No dependencies. The APNs client (HTTP/2 and ES256 JWT), SSE and the
  long-polls are written on Node built-ins (`bridge/apns.mjs`,
  `bridge/server.mjs`); about 2,400 lines of server code.
- One AI writes code. Every `claude` child the bridge spawns is forced
  read-only (`--tools Read,Glob,Grep,WebFetch,WebSearch`, no MCP, no slash
  commands); a single registered interactive session is the only writer,
  and a second registration gets a 409.
- Chat jobs survive a dropped connection: chunks are persisted and a client
  re-attaches by job id.
- The approval path is separated from the rest: its own listener on the
  private network, an identity check on the approver, first decision wins,
  a hook guard that stops a session approving its own card, and cards close
  when the asking agent stops.
- The wake-up mechanism is a shell script: the watcher long-polls, exits
  when a message arrives, and the session's background-task notification
  does the rest. It renews itself after about 105 minutes to stay under the
  2-hour background limit.
- Vendoring is hash-pinned. The web panel reaches this repo through
  `tools/ai-sync.mjs` (`vendor/ai/VERSION`, `vendor/ai/files.json`, a
  `--check` that fails on any hand edit); the Swift package reaches each
  app through `tools/bridgechat-sync.sh --ref <sha>`.
- Tests: 267 Node test cases in 19 files and 232 Swift test functions when
  read; Swift and Node share parity fixtures (`tests/fixtures/parity`). CI
  (`.github/workflows/test.yml`) runs the Node suite only.

## Unverified or out of date

- The installed launchd plist's real arguments were not read.
- `claude-bridge/README.md` and `front-desk/CLAUDE.md` list fewer apps than
  the watcher script actually watches (`chat` and `piano` are in the script
  but not the docs).
- This repo's `CLAUDE.md` says the Front Desk tab was removed on 2026-10-29
  (`NIGHT-ROLL.md` "The Claude tab"), while `front-desk/` still describes a
  Front Desk session. Which is current was not settled here.
