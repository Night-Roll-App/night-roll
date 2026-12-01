# Song chat context: what each message sends, and how to send less (Josh #1279)

Analysis only. No code changed, nothing committed. 2026-11-30.

## Short version

- The song's notes are a small part of what the song chat carries: about 5% of
  the context at the end of the threnody-2 chat. Fetching notes only when needed
  would save little and would cost an extra round-trip on most questions.
- The big parts have nothing to do with the song:
  1. A backlog of old Worker notes glued to the first message of every new song
     chat: 35,087 chars, about 13,500 tokens.
  2. The Mac's coding setup, loaded into every song chat: CLAUDE.md, MEMORY.md,
     the caveman and OMC plugin hooks: about 30,600 chars, about 12,000 tokens,
     plus MEMORY.md sent a second time mid-chat (15,900 chars, about 6,400
     tokens) because the Worker had edited it.
- Recommended: fix those two in the bridge first (small change, helps web and
  native at once), then trim the app's own context lines. Expected on the
  threnody-2 chat: first message 40,100 tokens down to about 14,500; context at
  the end of the chat 72,000 down to about 36,000; total tokens read over the
  chat roughly halved or better.

## How it was measured

- Real data, not a simulation: the bridge keeps per-turn usage counters
  (`~/.night-roll-bridge/sessions.json`, the `ring` rows), and Claude Code keeps
  the full transcript of each song chat's session, including the exact system
  prompt and first message it sent (`~/.claude/projects/-Users-…-night-roll-daw/<session id>.jsonl`).
  The threnody-2 chat of 2026-11-30 is session `6371c31f-…`: 13 questions,
  18 API calls (5 were tool rounds).
- The web context builder was also run on the repo copy of
  `albums/compositions/nightroll/threnody-2.mid` in the vm harness (read-only).
  The repo copy has three string tracks; the live song on the iPad that evening
  also had a drums track and later a contrabass track, so the transcript is the
  better source for the drum numbers.
- Token figures: "est." is chars / 4, as asked. "Real" is calibrated against the
  bridge's own counters: the first API call sent about 106,700 chars and the API
  counted 40,102 tokens, so this content runs at about 2.5 to 2.7 chars per
  token, not 4. Chars / 4 underestimates by about 1.6 times. Real figures below
  use chars / 2.5 unless they are read straight off a counter.
- Scratch scripts (read-only) are in the session scratchpad:
  `/private/tmp/claude-501/-Users-joshuacough-work-night-roll-night-roll-daw/47fa67a0-d3ca-4697-bb2d-395197866f76/scratchpad/`
  (`sessions.mjs`, `transcript.mjs`, `shape.mjs`, `parts.mjs`, `attach.mjs`,
  `native.mjs`, `calls.mjs`, `webctx.mjs`).

One thing to know first: every message in the threnody-2 chat came from the web
engine (the context starts `song: threnody-2 …` and says `the iPad app`, which is
the web app inside the iPad wrapper). No message in that chat came from NR Native
(the Swift app), whose context starts `open song: "…"`. NR Native turns do show
up in two other chats (Blades Under a Red Moon on 11-28/29, untitled-1). Both
paths are covered below.

## Part 1. What is sent

### The path, same for web and native

Both apps POST to the Mac bridge (`claude-bridge/bridge/server.mjs`,
`runClaude`). The bridge keeps ONE resumed Claude Code session per song and
starts `claude -p --resume <id>` for every message and for every tool round.
So each API call carries:

1. Claude Code's own system prompt and its five read tools.
2. The bridge's text, the app's tutor prompt and the app's tool list, appended to
   the system prompt (`--append-system-prompt`).
3. Whatever Claude Code loads for the repo: CLAUDE.md files, MEMORY.md, plugin
   hooks.
4. The whole earlier conversation of that song's session (every earlier context
   block, question, reply and the model's thinking).
5. The new message: optional "NOTES FROM THE TERMINAL", the `<context>` block,
   the question.

The app sends its own chat history too (native: the last 12 messages; web: up to
a 3,000-token budget), but on a resumed session the bridge drops it and sends
only the newest message (`flattenTail`). It is used only on the first message of
a fresh session.

### Fixed part, every call (threnody-2 session, measured)

| Part | Chars | Est. tokens (chars/4) | Real tokens (about) |
|---|---:|---:|---:|
| Claude Code's own system prompt | 10,550 | 2,640 | 4,100 |
| Claude Code's tools (Read, Grep, Glob, WebFetch, WebSearch) | 8,620 | 2,150 | 3,400 |
| Bridge text (chat rules, read-only note, "memory and the Workers") | 3,050 | 760 | 1,200 |
| App tutor prompt (web `ASK_SYS`, Learning rule included) | 5,600 | 1,400 | 2,200 |
| App tool list: the one `act` tool, about 40 actions one line each, plus how to call | 4,840 | 1,210 | 1,900 |
| night-roll-daw CLAUDE.md | 11,320 | 2,830 | 4,500 |
| MEMORY.md (the Worker's memory index) | 15,580 | 3,900 | 6,200 |
| RTK.md + user CLAUDE.md | 1,180 | 290 | 470 |
| Caveman plugin hook at session start | 1,910 | 480 | 760 |
| OMC hook, environment, model, date, account lines | 2,780 | 700 | 1,100 |
| **Fixed total** | **65,400** | **16,400** | **about 25,000** |

NR Native's fixed part differs only in the app rows: tutor prompt 2,750 chars
(about 1,100 real tokens), tools 5,580 chars (`now_playing`, `list_songs`,
`open_song`, `act`; about 2,200). Net about 800 real tokens smaller.

Notes on the fixed part:
- The bridge's own prompt tells the model to "ignore any terse or caveman style
  instruction from hooks". So the caveman hook is sent, then cancelled, on every
  call, plus a 200-char reminder with every question (3,600 chars over this chat).
- Claude Code records the system prompt on the first call of a session and reuses
  it until the session is compacted (`--system-prompt-snapshot`, on by default).
  A prompt or tool-list change therefore reaches an existing song chat only after
  Clear chat or a compact. Seen in the Blades chat: the tool list changed from the
  web's to native's only after the 03:00 compact.

### First message of a new song chat (threnody-2, measured)

| Part | Chars | Est. | Real (about) |
|---|---:|---:|---:|
| NOTES FROM THE TERMINAL: every Worker note still in the inbox | 35,087 | 8,770 | 13,500 |
| Context block, see below | 4,995 | 1,250 | 1,900 |
| The question | 1,019 | 255 | 400 |
| **First message** | **41,142** | **10,290** | **about 15,800** |

The backlog is the biggest single item in the whole chat. A new session has
`noteSeen: 0`, so `notesPreface` sends every stored note for the app (up to the
last 200): track-group mockups, pickup-bar work, build reports. None of it is
about threnody-2. It then stays in the session and is re-read on every later
call. This happens on the first message of every new song chat, on both apps.

Counter for that first call: 40,102 tokens in context, 36,019 written to the
cache, 4,081 read from it.

### The context block, per message (web engine, threnody-2, measured)

13 questions. Chars per part, per message:

| Msg | Whole message | Worker notes | Header lines | Legend | Annotations | Notes (strings / drums / contrabass) | Status lines | Question |
|---:|---:|---:|---:|---:|---:|---|---:|---:|
| 1 | 41,142 | 35,087 | 429 | 2,252 | 133 | 1,790 (608 / 1,108 / 0) | 391 | 1,019 |
| 2 | 1,341 | 0 | 413 | 0 | 59 | 517 (443 / 0 / 0) | 103 | 208 |
| 3 | 4,105 | 0 | 428 | 0 | 151 | 1,759 (675 / 1,010 / 0) | 1,244 | 482 |
| 4 | 908 | 0 | 427 | 0 | 59 | 53 (unchanged line) | 0 | 328 |
| 5 | 1,513 | 416 | 427 | 0 | 59 | 53 | 0 | 517 |
| 6 | 2,653 | 485 | 520 | 0 | 59 | 375 (128 / 150 / 0) | 1,068 | 105 |
| 7 | 1,553 | 0 | 608 | 0 | 59 | 53 | 681 | 111 |
| 8 | 3,515 | 522 | 518 | 0 | 169 | 956 (360 / 496 / 0) | 984 | 325 |
| 9 | 1,854 | 0 | 530 | 0 | 169 | 947 (202 / 274 / 397) | 83 | 84 |
| 10 | 2,554 | 0 | 440 | 0 | 59 | 1,947 (538 / 786 / 549) | 0 | 67 |
| 11 | 1,792 | 0 | 440 | 0 | 59 | 740 (173 / 274 / 193) | 126 | 386 |
| 12 | 981 | 0 | 440 | 0 | 59 | 53 | 0 | 388 |
| 13 | 939 | 0 | 440 | 0 | 59 | 53 | 0 | 346 |
| **Sum** | | **36,510** | **6,060** | **2,252** | **1,153** | **9,296 (3,127 / 4,098 / 1,139)** | **4,680** | **4,366** |

What each part is:
- Header lines (about 430 chars each time): song name and editable or locked;
  meter, tempo, bar count; track names with drums and muted flags; view, playing
  or paused, cursor; ruler selection when there is one; the key-state line; the
  build stamp, audio engine state and the "recent ⚠ log" lines (sent even when
  the log is empty).
- Legend: how to read the compact rows. Sent once per session.
- Annotations: his own, structural ones (track, lane, audio) left out. Sent in
  full only when changed, else one line.
- Notes: only the bars in view (or the ruler selection), but ALL tracks in those
  bars, drums included. A bar already sent and unchanged collapses to "as sent
  earlier". The unit is the whole bar across all tracks: adding the contrabass
  re-sent the strings and drums of the same bars (message 10: 1,324 of 1,947
  chars were tracks that had not changed).
- Status lines: the newest 20 status-bar lines since the last message (lasso
  cleared, pasted 16 notes, …).
- Tool results (5 rounds): 2,164 chars in total. One was a rejected call, which
  carries that action's full help text (1,569 chars).

So the October work (docs/ask-token-plan.md) is doing its job on the web: the
song-specific context of the whole chat is 23,400 chars, about 9,400 real tokens.

### The context block on NR Native (Swift)

`SongChatHost.context()` sends, every message, with no "unchanged" shortcut:
- one line: open song, album, position, playing or stopped, speed, ruler
  selection or bars in view;
- meter, tempo, bar count; track names; editable or locked;
- the annotations legend (1,247 chars) and ALL annotations, in full, every time.
- No notes at all. Notes come only when the model calls `act read_bars`
  (capped at 6,000 chars per call).

Measured on the Blades Under a Red Moon chat: 3,600 to 4,260 chars per message,
ten messages in a row, nearly identical each time (about 1,500 to 1,700 real
tokens each). For threnody-2 (three annotations) the same code gives about 1,650
chars per message, of which 1,247 is the legend: about 650 real tokens per
message, about 21,000 chars over 13 messages. That is as much as the web sent
with all the notes included.

In the two chats checked the model never called `read_bars` (threnody-2: 5 tool
calls: drummer 2, write_notes 2, add_track 1, add_annotation 1; Blades after its
compact: 10 calls, none a read). It works from what is in the context. On native,
where no notes are in the context, that means it can act without having looked.

### What sits in the context at the end of the threnody-2 chat

72,055 tokens (counter), after 13 questions:

| Part | Real tokens (about) | Share |
|---|---:|---:|
| Fixed part (Claude Code, bridge and app prompts, CLAUDE.md, MEMORY.md, hooks) | 25,000 | 35% |
| Worker-note backlog and later Worker notes | 14,600 | 20% |
| The model's replies and its thinking (counter: 10,394 output tokens) | 10,400 | 14% |
| Song context blocks, all 13 | 9,400 | 13% |
| of which notes | 3,700 | 5% |
| of which drums alone | 1,600 | 2% |
| MEMORY.md sent again mid-chat (the Worker edited it at message 6) | 6,400 | 9% |
| Questions, tool results, per-message hook lines | 4,000 | 6% |

### Growth

- With chat length: the context grew from 40,102 to 72,055 tokens over 17 more
  calls: about 1,900 tokens per API call, about 2,500 per question (a question
  with a tool call is two or three API calls). Each call re-reads everything
  before it, so the tokens read grow with the square of the chat length: this
  chat read 956,091 tokens from the cache in total. At 90,000 the bridge compacts
  the session down to about 3,000 to 6,000 tokens plus the fixed part; other
  song chats hit that after 20 to 40 calls.
- With a dense drum track: the snare line here (16 to 17 hits a bar) costs 116
  to 126 chars a bar, about 48 real tokens. The three string tracks together
  cost 79 chars a bar. Drums were 57% of the notes block in message 3 and 44% of
  all note text in the chat. A full kit (kick, snare, hats, 32 to 40 hits a bar)
  would run about 300 chars a bar: a 32-bar view is about 9,600 chars, about
  3,800 real tokens, each time the window is new or edited. The web cuts the
  notes block at 16,000 chars ("cut at bar N").
- With annotations: web sends them once and again only on change. Native sends
  all of them every message, so a heavily annotated song costs 1,500+ tokens
  per message there.

### Prompt caching

- Bridge path (web and native alike): yes. Claude Code marks three cache points
  with a one-hour lifetime. Measured: on a warm call 97 to 99% of the context is
  read from the cache (2 tokens uncached). Gaps of 19, 23 and 30 minutes still
  hit; gaps of 5 and 9 hours missed, and the whole context was written again
  (67,121 and 77,108 tokens in the ex-ex-battle chat). Only Claude Code's own
  4,081-token prefix is shared between chats; a new song chat writes everything
  else fresh (36,019 tokens here).
- Cached is cheaper, not free. Every call still reads the full context, and a
  cache write costs more than a plain read. On a subscription all of it counts
  toward the plan's usage. The first message, any message after an hour's break,
  and anything new (a re-sent MEMORY.md) are the expensive moments.
- Web straight to a local server (LM Studio, Ollama, in-browser): no bridge
  session, so no stand-ins: the full-format context (2,619 chars for the repo
  copy of threnody-2) and trimmed history go every message, within the budget
  for the model's window (annotations 1,000, notes 2,000, history 1,000 tokens
  at 8k). Any caching is the local server's own.
- NR Native's on-device model (store edition without a server): no tools, no
  song notes; not the co-composer path.

## Part 2. Options

Savings are for the threnody-2 chat, in real tokens (about), counted as "less in
the context", which every later call would otherwise re-read.

| # | Option | Saves on threnody-2 | Answer quality | Effort | Risk |
|---|---|---|---|---|---|
| A | No Worker-note backlog in a song chat: a new session starts at the newest note; better, song chats get no Worker notes at all (hand-offs to a song chat already arrive as messages) | 13,500 on message 1 and on every later call; about 1,100 more from later notes | None lost. Those notes are for the Claude tab | Bridge only, a few lines + test. Web and native both gain | Low. A song chat can no longer be asked "did the Worker answer" |
| B | Run the song chat's Claude without the Mac's coding setup: no CLAUDE.md, MEMORY.md, plugin hooks (`claude --safe-mode`, or `--setting-sources`, to be confirmed by one measured turn) | 12,000 fixed, plus 6,400 for the MEMORY.md re-send, plus 1,400 of hook lines: about 20,000 by the end | Better, if anything: no caveman instruction to fight. Rules that today live only in CLAUDE.md or memory must be copied into the bridge's song-chat prompt | Bridge only: flags, a short rules paragraph in `tools/ai-profile.mjs`, one measurement | Medium. A rule could be missed in the copy (Learning mode is already in the app prompt; the "writing mode may name chords" memory rule is not). Must confirm the flag keeps the subscription login (`--bare` does not) |
| C | Trim Claude Code's own part: tools down to Read (screenshots need it) and a replacement system prompt | up to 6,000 fixed | The chat can no longer search the repo or the web when asked how the app works | Bridge only, small | Medium. Wait for B's numbers first |
| D | Notes only on demand (web): send a per-track summary, model calls `read_bars` for a bar range and tracks. The tool already exists on both apps | 3,700 at most (all note text of the chat) | Worse. Most co-composer questions need the notes, so most would take an extra round: 3 to 5 seconds, and one more full read of the context (45,000 to 70,000 cached tokens), which costs more than the notes it saved. And in practice the model did not call `read_bars` once in two chats | Web small | High: answers and edits made without looking |
| E | Send only the tracks that changed (web): hash per bar AND track instead of per bar | about 1,800 | Same | Web medium (record shape changes; tests) | Low. Needs one more "as sent earlier" form |
| F | Shorter rows for repeated music (web and native `read_bars`): "bar 3 = bar 1" for an identical bar of a track; a drum row states the drum once when every hit is the same | about 1,700 here; 60 to 70% of drum text; more on long loop-based songs | Same if the legend explains it; the model must expand a repeat before it writes | Web + native small to medium; one shared fixture so both stay byte-identical | Low to medium: a misread repeat when writing |
| G | Status lines: cap 20 down to 5; ⚠ errors stay | about 1,400 | Bug reports carry less trail; he can still say what happened | Web tiny | Low |
| H | Header lines: build stamp, audio state and the empty ⚠ log only when they changed (the open remainder of the October plan's step 4) | about 1,000 | Same | Web small | Low |
| I | Native: legend once (move it into the native system prompt), annotations only when changed (port the web's change-only gate and the session-epoch header to Swift) | native: about 500 per message at once (legend); 1,500+ per message on annotated songs | Same | Native: legend 10 minutes; change gate medium (Swift port + tests) | Low for the legend. Medium for the gate: it must reset on Clear chat and compact exactly as the web's does |
| J | Native: send the notes of the bars in view like the web (compact rows, change-only) | costs tokens: about +700 per new window on this song | Better: native stops answering blind | Native medium (the row builder exists in `AppNotesText.swift`) | Low |
| K | Compact earlier, and compact before the cache goes cold: threshold 90,000 down to about 45,000 once A and B have shrunk the base; a compact after about 50 idle minutes when the context is over about 30,000 | a return after a break rewrites about 20,000 instead of up to 77,000; caps the per-call read | The model keeps a summary of the earlier chat, not every word. His on-device chat log is untouched | Bridge small (the auto-compact machinery exists) | Medium: earlier detail is lost sooner; the app must re-send context after each compact (web does; native has no reset yet, but it sends everything each time anyway) |
| L | Less thinking: `--effort low` for song chats | part of the 10,400 output tokens; thinking stays in context too | Risky for composing tasks (drum patterns, voice-leading) | Bridge tiny | Medium. Not recommended as a default |

Rules check for all of the above: nothing here makes a tool volunteer a verdict
or lets the AI act unasked. A and B change what the bridge attaches, not what the
tutor may say; the Learning rule stays in the app's own prompt on both apps. D is
the only option that changes behaviour (the model would have to decide to look),
and it is the one advised against.

## Recommended plan

In plain words: stop sending the song chat things that are not about the song,
before touching how the song itself is sent.

1. **Bridge, first** (A + B). A new song chat no longer gets the Worker's old
   notes, and its Claude runs without the Mac's coding instructions, memory file
   and plugin hooks. Copy the few rules a song chat needs into the bridge's
   song-chat prompt. Measure one fresh chat before and after from the bridge's
   own counters. Both apps gain with no app release. Existing chats pick it up
   after Clear chat or their next compact.
2. **App context trims** (G, H, F on web; I's legend move and F on native).
   Small, low-risk edits to what the context block says.
3. **Native parity** (I's change gate, then J). Native should send what the web
   sends: annotations only when changed, and the notes of the bars in view. This
   one adds a little context but fixes native answering without seeing notes.
4. **Compaction** (K), after measuring 1 to 3, since the right threshold depends
   on the new base size.

Not recommended: notes only on demand (D), and low effort (L). Keep `read_bars`
as it is, for bars outside the view.

### Expected savings on the threnody-2 chat

| | Today (measured) | After step 1 | After steps 1 and 2 |
|---|---:|---:|---:|
| First message, tokens in context | 40,102 | about 14,500 | about 14,000 |
| Context at the end (13 questions, 18 calls) | 72,055 | about 38,000 | about 36,000 |
| Tokens read from cache over the chat | 956,091 | about 420,000 | about 400,000 |
| Tokens written to cache over the chat | 67,972 | about 35,000 | about 32,000 |

Step 1 is about 90% of the gain. For comparison, removing every note from the
context (D) would take the 72,055 to about 68,300.

## Questions, each with the default the builder uses

1. Should a song chat ever see Worker notes? Default: no; only hand-offs meant
   for that song's chat, which already arrive as messages.
2. Which rules move from CLAUDE.md and memory into the song-chat prompt?
   Default: Learning mode law (already there), the writing-mode exception (the AI
   may name chords of music it writes on request), short replies, bar ranges with
   "through", never remind about Publish (already there).
3. Should the song chat keep repo search (Grep, Glob) and web tools? Default:
   keep them in step 1; decide C after measuring.
