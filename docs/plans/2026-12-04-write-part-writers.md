# Write part: pick the writer (note model, Claude, or both) — plan (2026-12-04)

Josh's words, unedited:

- **#1805**: he wants to try the new free note model (AMT, already on the Mac) for writing a part. He was told it
  gets used like: "write a bass for bars 1 through 8" or tap a part, then Write part, then 2-3 takes, then audition
  and keep one, like drum takes.
- **#1806**: "Can we pick between using that AI and Claude, and which model I want on Claude… contrast the output of
  the new thing with what you have done… one right after the other… I don't want a wholesale replace of what we have
  unless you're 100% convinced."

Background read for this plan: `docs/research/2026-12-04-note-models.md` (stage 0 results, §1.3),
`~/work/night-roll/models/amt/scripts/run_stage0.py` (the working infill recipe), NIGHT-ROLL.md "Stems + notes from a
recording — a Mac job" (the bridge-job pattern), `claude-bridge/bridge/stems.mjs` (the module to copy),
`src/ui/audition.js` (the Drummer's one-undo audition), `src/ask/tools.js` `askWriteNotes` / `askWriteNotesValidate`,
`src/gen/bassist.js` `applyTake`, `src/platform/usage.js` `countUsage`.

Two repos: **claude-bridge** (the engine: one new route family, one Python runner) and **night-roll-daw** (the door:
one sheet, one act action). The builder pushes claude-bridge; the main session vendors it (`tools/ai-sync.mjs`),
installs the engine and restarts the bridge.

---

## 0. Review: amendments (plan review, 2026-12-04) — these override the text below where they differ

Checked against the code: every function the plan names exists (`applyTake(targetTi, t0, t1, hits)` bassist.js:323,
`applyEditEntry`, `askReadBars`, `askWritableGate`, `askFindTrackIndex`, `askDrummerRange`, `askNormChip`,
`askNoteVel`, `drBassTrack`, `tickToSec`/`secToTick`, `countUsage`, `openVoiceMenu`, `initStems1`, `S.stemsPollMs`,
`S.wmCloseGuards`, `S.safetyQuiet`, `#emBassist`, `#bassistsheet`, `#audstrip`, the registry's `song: false` flag,
`ask.act.<name>` counting), and every `claude` flag in 5.5 is in `claude --help` on this Mac. What was wrong or
missing:

- **Review: R1 — usage ids with a hyphen are silently dropped (the vote would be lost).** `USAGE_ID_RE` is
  `/^[a-z0-9_]+(\.[a-z0-9_]+){0,3}$/` and `countUsage` returns without counting on a miss. `part.keep.claude-sonnet`,
  `part.pass.claude-opus`, `part.take.claude-fable`, `part.write.claude-sonnet`, `part.empty.*` never land. Every
  `part.*` id uses the usage form of the writer — `amt`, `claude_sonnet`, `claude_opus`, `claude_fable` — through one
  helper (`pwUsageId(w)`), not only the duel ids. The longest (`part.duel.claude_sonnet_over_claude_fable`) is 41
  chars, under the 48 cap. The vm test reads `usageDoc().counts` and asserts the keys are THERE (not that
  `countUsage` was called). Done-test 4 reads `part.keep.claude_sonnet` / `part.pass.amt`.
- **Review: R2 — Both = the note model's take, then Sonnet's (the decided default).** Q3 and the sheet mock list
  takes in arrival order, which puts Claude Sonnet first nearly every time. The takes LIST is ordered by writer
  within a round: Note model, then Claude Sonnet / Opus / Fable; a late note-model take is inserted above the Claude
  take of its round (fix up `S.pw.active` when a row is inserted before it). The first take to arrive still plays
  at once, so he is not left waiting a minute in silence; the line says "take 1 (Note model) is ready — ◀ Back".
  The mock's rows become `1 · Note model`, `2 · Claude Sonnet`. Test: Sonnet arrives first, the list still reads
  Note model, Claude Sonnet, and the playing row is still the Sonnet one.
- **Review: R3 — `audSongChanged` has no caller.** The song switch resets the Drummer inline in
  `src/session/song.js` (lines 492-493: `S.drTakes = []…`, `if (S.drAud) {…}`). `pwSongChanged()` is wired THERE,
  following docs/split-plan.md's import rules (through `hooks.js` if session/ may not import ui/). It must not
  touch notes, and it DELETEs the running jobs.
- **Review: R4 — the audition helpers are module-private.** `audRunNow`, `audRestart`, `audEndLoop` (audition.js) and
  `stemsHeaders`, `stemsHost` (stems.js) are not exported, and top-level names are unique across src/: the copies
  are `pwRestart`, `pwEndLoop`, `pwHeaders`, `pwUrl`. Do not export or edit the Drummer's. The pop in `pwShow` /
  `pwMine` is followed by `scheduleUndoSave()` as in `audRunNow` / `audMine`, and `pwMine` copies `audMine`'s
  not-on-top branch ("you edited after the last take — use undo to step back") instead of popping blindly.
  `S.safetyQuiet` is set only when the audition's own entry is on top, and reset in a `finally`.
- **Review: R5 — the Agents row cannot be `agentsApply(box, …)` from parts.mjs.** The box is loaded from
  `AGENTS_FILE` and saved inside server.mjs's `/v1/agents` POST (load → `agentsSweep` → `agentsApply` →
  `agentsSave`). `createParts` takes one injected function, `agentEvent(body)`, that server.mjs builds from exactly
  those four calls (try/catch: a failed row never fails a job). Events: `start` (label = the job's `name`, so the
  row is not titled by its id), `progress` per bar (`unit: "bars"`), `done` at the end — also on error, cancel and
  timeout, so no row reads "Working" for 30 minutes. `childEnv` and `claudeOk` are closures in server.mjs too: pass
  them in (`childEnv`, `claudeOk: () => claudeOk`).
- **Review: R6 — one heavy job at a time must hold both ways.** The plan stops the note model while stems runs,
  but a stems POST during a note-model job would still start a second torch process. `createStems` gains an
  optional `busyOther()` (409 "the note model is writing a part — the separation waits for it"), with a test in
  `stems.test.mjs`; default absent = today's behaviour. Construct parts and stems so each sees the other's
  `running()`.
- **Review: R7 — the Claude child.** Add `--no-session-persistence` (it exists; without it every take leaves a
  transcript of his notes under ~/.claude/projects, which is "a session" in all but name). Keep `--safe-mode`;
  never `--bare` (it reads no OAuth/keychain, so the child would be logged out). `--tools ""` is the documented
  "none". Model aliases `sonnet|opus|fable` are valid. A usage-limit failure on Fable or Opus is shown as it came —
  never silently rewritten by another model, because the row's label is the vote. The one real call in step 4 runs
  through the builder's OWN bridge instance on a spare port (`--port`) with a temp `--state-dir`; never port 8787, never a
  kickstart, never a bare `claude -p` from the builder's shell.
- **Review: R8 — the runner.** (a) `ops.clip(…, clip_duration=False)` on both clips, as stage 0 (the plan dropped
  the argument). (b) Do not `import run_stage0` (it imports `mido` at the top): copy `make_mask` and `notes_of`.
  (c) "Target notes after the span stay in `inputs`" is read correctly from `sample.generate` (sample.py:124 turns
  inputs after `start_time + 1` into anticipated controls) but stage 0 never ran that way — step 1 measures a take
  with and without them and keeps them only if the take is no worse (no chain of rests). (d) `MAX_DUR` is 1000
  (10 s), so the `min(…, MAX_DUR − 1)` clamp is right. (e) A `voice` id the Python dict does not know falls to the
  register rule — never an error; the ids listed are real (`src/audio/voices.js` lines 58-93).
- **Review: R9 — `askWriteNotesValidate` fails the whole list** (`{error}` naming every bad note, nothing written).
  `write_notes` must keep that. `pwHitsFromBars` runs its own per-note loop (or a per-note helper is extracted with
  the existing write_notes tests unchanged and green) — it does not change what `askWriteNotesValidate` returns.
- **Review: R10 — help and menu places.** help/help.html has no "Edit/Write" tab; its sections are `views,
  playback, tracks, explore, annot, editor, files, ask, analysis`. The entry goes right after `🎸 Bassist` (line 46,
  `data-hsec="playback"`). The voice-menu row is built in `buildVoiceMenu(ti)` (voice-menu.js:196), not in
  index.html. `proxy` is a local const inside chrome.js's menu wiring (line 2267): add the line beside
  `proxy("emBassist", …)`.
- **Review: R11 — reopen what was open (#441).** Register `S.wmOpeners.partsheet = openWritePart` and
  `S.wmCloseGuards.partsheet` (open audition → `pwMine()`), as audition.js does for the Drummer sheet. A relaunch
  reopens the sheet empty (takes are session-only); the Writer and takes segments come back from `nr.partwriter`.
- **Review: R12 — native parity is not optional (#1050).** Web-first is accepted as the order, but the native
  sheet + action is approved work: it goes in `nr/QUEUE.md` (not only open-items), and the done note says "web
  only so far — native queued".
- **Review: R13 — away states.** A POST that fails to connect shows "can't reach the Mac bridge…" at once (the 15
  failed polls rule is for a job already started). With Both, each writer's failure is its own status row and never
  cancels or hides the other's take. A device whose bridge has no `/v1/parts` (older vendored bridge, 404) says
  "the Mac bridge needs an update for Write part".
- **Review: R14 — small.** `SW_VERSION` is `nr-v68` today; take the next number no branch holds (the comment there
  lists taken ones). `nr.partwriter` as a key is fine (`nr.usage`, `nr.showPublish` precedent). The validator drops
  `d < 20` ticks while `applyTake` would stretch them to 20 — keep the drop, and count it under `bad`. Step 12's
  proof also restores the loop and leaves playback stopped.

Decided defaults, confirmed honoured by the plan as amended: five Writer choices with Both the default, remembered
per device (`nr.partwriter`); every take labelled with its writer in ONE list; Keep counted per writer (R1); no
existing action, sheet or generator replaced (R4, R9); note-model job one at a time (R6), `taskpolicy -c utility`,
Agents-row progress in the nr-progress event shape (R5), timeouts, plain sentences when the Mac is away (R13);
one validator for every writer — one note per channel, chip range, fix or drop, counts in the take's line.

---

## 1. What gets built, in one paragraph

A new sheet, **Write part**: pick a track, the bars, and a **Writer** (Both · Note model · Claude Sonnet · Claude Opus
· Claude Fable; Both is the default = one take from the note model and one from Claude Sonnet). Each writer runs as a
job on the Mac bridge. Every finished take passes the same validator, lands in one takes list labelled with who wrote
it, and plays over the looping bars exactly like a Drummer take (every take replaces the last in ONE undo step).
✓ Keep on the take he likes is the vote, counted per writer in the usage counter. Nothing that exists changes: the
song chat, `write_notes`, the Bassist and the Drummer are untouched.

## 2. Done-test (the proof named in the note to Josh)

1. **Bridge, end to end, from the terminal** (no browser): `node tools/part-request.mjs
   albums/nes/final-fantasy-i/<song>.mid --track triangle --bars 5-12 --writer both` builds the request through the
   app's own `pwRequest()` in the vm harness, POSTs it to the live bridge, polls, and prints for each take: writer,
   seconds, notes, and the validator's report. Shown: one note-model take and one Claude Sonnet take, both `done`,
   plus the two `~/.night-roll-bridge/parts/<id>/job.json` files.
2. **In Brave, on an FF1 song**: open an FF1 capture, ✎ Edit / Save As to a scratch copy (`local/…`, never a file
   under albums/compositions), Write part on its triangle over 8 bars with Writer = Both. **Screenshot of the takes
   list** showing at least one row labelled "Note model" and one labelled "Claude Sonnet", with the take line
   ("take 1 of 2 · Note model · 61 notes · …"). Audio muted or the tab silent while measuring; stop playback after.
3. **One undo**: after Next/Back between the two takes and ✓ Keep, ONE ⟲ brings back exactly the original bars
   (vm test asserts it; in Brave: undo, compare the note count of the span with the count before).
4. **The vote is counted**: Settings › Other › Copy usage contains `part.keep.<writer>` and
   `part.pass.<other writer>` after the Keep.
5. **Away states**, each a plain sentence on the sheet (vm tests with the fake bridge): no bridge URL; bridge
   unreachable; note model not installed (the Claude take still arrives); Claude CLI missing; timeout.
6. **Learning mode**: the bridge's stored take files and every string the sheet shows contain notes, counts and
   writer names only. vm test: a Claude reply carrying `"key":"A minor"` and prose is reduced to its notes.
7. CI green after the push (vm suite locally via `nr-test`; Playwright only in CI).

"Not proved" to say plainly if it happens: whether the takes are musically good (that is Josh's listening), and
iPad Safari (first look is his).

## 3. Sweep list

| where | what | in this plan |
|---|---|---|
| claude-bridge `bridge/` | `parts.mjs`, `py/nr_parts.py`, `parts/install.sh`, mounted in `server.mjs`, `docs/parts.md`, README line, tests | yes |
| night-roll-daw web | `src/gen/part-writer.js`, `src/ui/part-takes.js`, index.html (sheet, strip, menu rows), css/app.css, state.js, main.js, sw.js, actions.js | yes |
| Web docs | help/help.html, docs/HELP.md (generated), docs/ai-parity.md, NIGHT-ROLL.md, CHANGELOG.md, open-items.md, FEATURES drift keywords | yes |
| WEB-SESSION.md | add `tools/part-request.mjs` only if that file lists the query tools a web session may run; it needs the Mac bridge, so most likely a "not for web sessions" line or nothing | check, one line |
| night-roll-ipad (native Night Roll) | same sheet + action against the same routes | **follow-up item in open-items** (Josh #1050 parity); the routes, the request shape and the runner's program table are written so native reuses them unchanged |
| The Capacitor iPad shell (night-roll-app/www) | gets the web feature through its normal sync; check the new modules are in the package list (memory: iPad bundle differs from web) | yes, one check |
| Retro Player, Guitar, Piano, Tuner, NR Chat | not applicable (no song editing) | no |
| The song chat (♪ this song) | one new action in the registry; the chat path itself unchanged | yes |

## 4. Questions, each with the default the builder uses

- **Q1. "Write a bass for bars 1 through 8" in the song chat: which action?** Default: `bassist` stays the default
  for a bass line and `write_notes` for notes Claude spells out, as today. `write_part` is used when he says "write
  part", "takes", "note model", names a writer, or asks to compare. The `bassist` spec gains one clause pointing at
  `write_part`; nothing else in an existing spec changes. (Say in the done note: "picked: the chat uses Write part
  only when you ask for takes or the note model — say if every 'write a …' should go there.")
- **Q2. How many takes per writer?** Default 1 each (Both = 2 takes, about a minute). The sheet has 1 · 2 · 3.
- **Q3. Which take plays first?** The first to arrive (usually Claude Sonnet, about 10 to 30 s). Later takes join the
  list without interrupting; the line says "take 2 (Note model) is ready — Next ▸".
- **Q4. Same-onset notes on a one-voice channel: which survives?** The highest, except on the song's bass track
  (`drBassTrack()`), where the lowest does.
- **Q5. Out-of-range notes?** Moved by octaves into range when that lands inside it; otherwise dropped. Both are
  counted in the take's note.
- **Q6. The CPU clamp.** `taskpolicy -c utility`, not `nice`: measured for stems on this Mac, background QoS crawls
  and utility stays below his audio thread (`stems.mjs` POLICIES).
- **Q7. One Python process per job, or one kept loaded?** Per job. Load is 0.5 s once the weights are on disk and
  the torch import a few seconds, against 30 to 80 s of writing; a kept process would hold about 1.5 GB of GPU memory
  while he plays. Several takes of one request run in ONE process.
- **Q8. Where does the engine live?** `bridge/parts/install.sh --link ~/work/night-roll/models/amt` writes
  `~/.night-roll-bridge/parts/engine.json` `{py, repo, weights}` pointing at the stage 0 folder (no second 2.3 GB
  copy; the disk is tight). Without `--link` it builds a venv under `~/.night-roll-bridge/parts/`.
- **Q9. An Agents-panel row per job?** Yes for the note model (30 to 80 s, counts bars); none for Claude jobs.
- **Q10. Does the Mac keep a record of the vote?** Yes: Keep also POSTs `kept` to the job, so `job.json` holds
  `{kept: true|false}` per take and the Mac can count wins while he travels (Copy usage needs his hands).
- **Q11. Longest span?** 16 bars and 60 s of music, whichever is shorter; context before it up to 16 bars, the whole
  window at most 95 s (the model's limit is 100 s). A longer ask is refused with the limit in the sentence.
- **Q12. Drum tracks and audio tracks as the target?** Refused: "the Drummer writes drums" / "that track is a
  recording". Drum tracks still go to the note model as context.
- **Q13. A Drummer audition is open when a part take lands?** It is kept first (`audKeep()`), then the part take
  plays; the two auditions never share the loop.
- **Q14. Claude Haiku in the menu?** No. Sonnet, Opus, Fable as asked.
- **Q15. A take the validator leaves empty?** Not listed; the sheet's line says "<writer>: nothing usable came back
  (N notes dropped)". Counted as `part.empty.<writer>`.

## 5. The bridge (claude-bridge)

### 5.1 Routes — `bridge/parts.mjs`, `createParts({dir, engine, claudeBin, childEnv, busyOther, agents, …})`

Copy `stems.mjs`'s skeleton (job map + `job.json` on every change, detached child, process-GROUP kills, startup
cleanup, sweep, long-poll `?wait=`, never let a request take the bridge down). Mounted in `server.mjs` next to the
stems line: `if (url.pathname.startsWith("/v1/parts") && await parts.handle(req, res, url, {json})) return;`
Every route needs `x-nr-app` (400 without). `<id>` = the stems id shape `yyyymmdd-hhmmss-xxxx`.

| route | does |
|---|---|
| `GET /v1/parts` | `{installed, claude, writers: ["amt","claude-sonnet","claude-opus","claude-fable"], running: [{id, writer, name, pct}]}` |
| `POST /v1/parts/<id>` | body = the request (5.2), at most 256 KB. Starts ONE job for ONE writer. `200 {id, status: "running"}` |
| `GET /v1/parts/<id>[?wait=N]` | the job view (5.3) with finished takes inline |
| `DELETE /v1/parts/<id>` | cancel (SIGTERM the group, SIGKILL after 5 s) → `{ok, status}` |
| `POST /v1/parts/<id>/kept` | `{take: n | 0}` (0 = none kept) → writes `kept` on each take in `job.json` |

"Both" is two POSTs from the app (two ids), so each writer has its own status, error and cancel.

Also: `GET /v1/jobs` gains `parts: <installed>`; `GET /v1/status` gains `parts: {running, id?, name?, pct?}`.

### 5.2 Request body (the same for every writer; web and native send it identically)

Times are **seconds from the window's start**, read through the song's own tempo map by the app (`tickToSec`), so
the Mac never sees ticks, tempo or meter and tempo changes need no special case.

```json
{
  "writer": "amt",
  "takes": 1,
  "seed": 0,
  "name": "triangle, bars 5 through 12",
  "system": "nes",
  "span": {"start": 7.742, "end": 23.226, "bars": 8},
  "barStarts": [0, 1.935, 3.871, "… one per window bar, then the window end"],
  "target": {"index": 2, "lo": 21, "hi": 96},
  "tracks": [
    {"name": "pulse1", "chip": "pulse", "voice": "square", "drums": false, "notes": [[0.0, 0.24, 69], [0.242, 0.24, 72]]},
    {"name": "triangle", "chip": "triangle", "voice": "triangle", "drums": false, "notes": []}
  ],
  "text": "… only for claude-* writers: the window's bars as text, see 5.5 …",
  "hint": "bass"
}
```

`cleanRequest(b)` bounds everything and drops the rest: `writer` in the list; `takes` 1 to 3; `seed` uint32 (0 =
random); `name`/`hint` ≤ 120 chars, control characters stripped; `system` in `nes|gb|snes|other`; ≤ 32 tracks, ≤ 4,000
notes in all, each note three finite numbers with `0 ≤ t ≤ 100`, `0 < d ≤ 100`, `0 ≤ p ≤ 127`; `span.end ≤ 95`,
`span.end − span.start ≤ 60`; `text` ≤ 60,000 chars. A bad body is `400` with the field named. The cleaned request is
stored as `<id>/request.json` (his notes: on his Mac only, swept after 7 days).

### 5.3 Job json (`~/.night-roll-bridge/parts/<id>/job.json`; the GET view = this minus pid/pgid/stderr)

```json
{"id": "20261204-141502-k3fa", "app": "night-roll", "writer": "amt", "name": "triangle, bars 5 through 12",
 "status": "running", "stage": "write", "take": 1, "takes": 1, "bar": 3, "bars": 8, "notes": 22, "pct": 0.31,
 "started": 1796393702000, "ended": null, "error": null,
 "done": [{"n": 1, "seed": 1001, "secs": 41.2, "notes": [[7.74, 0.24, 45], [7.98, 0.24, 45]], "kept": null}]}
```

`status`: `running | done | error | cancelled`. `stage`: `load | write | done`. A take appears in `done` the moment
it finishes, so the app lands take 1 while take 2 is still being written. For Claude writers `notes` holds
`{bar, beat, dur_beats, pitch}` objects instead (5.5); `bar/bars/pct` stay null and `stage` is `write`.

### 5.4 Limits, timeouts, error texts (exact strings; the app shows them as they come)

- **One note-model job at a time**: `409 {error: {message: "the note model is writing another part: <name>; about
  <N> s left"}, running: <id>}`. Also 409 while a stems job runs (`busyOther()`): `"the Mac is separating a
  recording — the note model waits for it"`. The app retries a 409 every 5 s for up to 3 min, showing the sentence.
- **Claude jobs**: at most 2 at once; a third is `409 "two Claude takes are already being written"`.
- **Timeouts**: note model `takes × 240 s` → `"the note model took longer than <N> min — try fewer bars"`. Claude
  120 s (Opus and Fable 180 s) → `"Claude <Model> took longer than <N> min"`. Group SIGKILL either way.
- `503 {install: true}`: `"note model not installed — run bridge/parts/install.sh on the Mac"`.
- `503`: `"Claude Code isn't available on the Mac — the note model still works"` (claudeOk false or `--no-claude`).
- Claude reply not usable: `"Claude <Model> did not answer with notes"` (after ONE silent retry of the same prompt).
- Child died: the last 6 stderr lines, or `"the note model exited <code>"`. A usage-limit line from the CLI is
  passed through as it came.
- Bridge restarted mid-job: `"bridge restarted"` (startup cleanup, as stems).
- App side (not the bridge): `"connect the Mac bridge in ✦ AI settings first — parts are written there"`;
  `"can't reach the Mac bridge — is it running, and is this device on the tailnet?"` (15 failed polls ≈ 30 s).

Sweep: job folders older than 7 days removed hourly; a running job never.

**Agents row (Q9)**: for `amt` jobs the bridge applies the same events `nr-progress` posts, in process
(`agentsApply(box, {id: "part-<id>", event: "progress", done: bar, total: bars, item: name, unit: "bars"})`, then the
finishing event when the job ends). Do NOT import `nr/lib/progress.mjs` from the bridge repo (another repo); do NOT
shell out to `nr-progress` per bar. Throttle: at most one event per bar.

### 5.5 The Claude writer (the cheapest path that is safe)

A one-shot child per job, never a session, never a tool:

```
claude -p --model <sonnet|opus|fable> --output-format json --tools "" --safe-mode
       --settings '{"autoMemoryEnabled":false}' --strict-mcp-config --mcp-config '{"mcpServers":{}}'
       --disable-slash-commands --json-schema '<schema below>' --system-prompt '<WRITER_SYS>'
```

- env `childEnv()` + `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` (so `NR_BRIDGE_CHILD=1`: the hooks skip it); `cwd` = the
  job's own folder (no CLAUDE.md there); the prompt goes in on **stdin, then stdin is closed** (never a positional
  after `--tools`: it is variadic and eats bare words — the comment at `runCompact`); `detached`, group-killed on
  timeout or cancel. This is the memory rule "no bare claude -p" applied: marked child, closed stdin, no tools,
  killed.
- Why not `/v1/chat/completions` with `claude-code-sonnet`: that path resumes a per-key session, loads the song-chat
  system prompt and the read tools, and stores a session per call. A fresh `--safe-mode --tools ""` child is fewer
  tokens and cannot read or write anything.
- `--json-schema`: `{type: object, required: [notes], additionalProperties: false, properties: {notes: {type: array,
  maxItems: 400, items: {type: object, required: [bar, beat, dur_beats, pitch], additionalProperties: false,
  properties: {bar: {type: integer}, beat: {type: number}, dur_beats: {type: number}, pitch: {type: string}}}}}}`.
  Builder: confirm on the installed CLI where the structured answer sits in the `--output-format json` result
  (`structured_output` vs `result`) with ONE real Sonnet call, and read whichever is present.
- **The bridge keeps only the four fields** of each note (anything else Claude adds — words, a key, a chord name — is
  dropped before the take is stored). That is the Learning-mode guard, enforced on the Mac.
- `WRITER_SYS` (fixed text in parts.mjs): "You write ONE instrument part for an existing piece. You get the other
  parts for some bars as text and the bars to fill. Answer with the notes only, in the given JSON shape: bar (whole
  number), beat (1 = the bar's first beat, fractions allowed), dur_beats, pitch like C3 or F#4 (C4 = middle C). Stay
  inside the bars asked for and inside the pitch range given. One note at a time when the prompt says the part is one
  voice. Never name a key, a meter, a chord or a scale, and write no explanation."
- The user prompt = the request's `text`, written by the app: `askReadBars`'s own rendering of the window's bars for
  every track (the format the song chat already reads), then three lines: `WRITE: <track name>, bars <a> through
  <b>`, `RANGE: <lo name> to <hi name>`, `ONE VOICE: yes|no`, and `ASKED FOR: <hint>` when there is one. For take 2
  and 3 of one job the bridge appends "Write a different take from these: <the earlier takes' notes>".

### 5.6 The note-model runner — `bridge/py/nr_parts.py` (per-job process, Q7)

`<py> -I nr_parts.py --request <id>/request.json --out <id>/ --json` under `taskpolicy -c utility`, env as stems
(minimal: PATH, HOME, TMPDIR, `HF_HUB_OFFLINE=1`, `PYTORCH_ENABLE_MPS_FALLBACK=1`, `OMP_NUM_THREADS=4`), plus
`NR_PARTS_REPO` / `NR_PARTS_WEIGHTS` from `engine.json`. `-I` drops PYTHONPATH, so the script adds the clone to
`sys.path` itself, as `run_stage0.py` does. No `mido`: JSON in, JSON out.

The recipe is `run_stage0.py`'s infill, kept exactly where stage 0 found a trap:

1. **Load** `AutoModelForCausalLM.from_pretrained(weights, attn_implementation="eager")` on `mps` (else `cpu`).
   Eager is required (SDPA gives wrong output for this checkpoint). Print `{"stage": "load"}`.
2. **Programs** (the table lives here so web and native share it). The model tells parts apart only by General MIDI
   program, so every non-drum track gets a distinct one; drum tracks are instrument 128.
   - `nes`: chip `pulse` → 80, the second pulse → 81, `triangle` → 38, `noise`/`dpcm` → drums.
   - `gb`: `pulse` → 80, second → 81, `wave` → 38, `noise` → drums.
   - `snes` and `other`: a track whose `voice` is a sampled voice takes that voice's GM number (a small dict:
     `sf-piano` 0, `sf-ebass` 33, `sf-abass` 32, `sf-violin` 40, `sf-strings` 48, `sf-flute` 73, `sf-trumpet` 56, …
     one entry per id in `src/audio/voices.js` VOICE_GROUPS); otherwise by register: median pitch under 48 → 33,
     else the next unused of `[80, 81, 73, 48, 0, 24, 60, 11, 68, 19]`.
   - A collision takes the next unused number from that list. This is a stand-in table for telling parts apart, not
     a claim about the song; it is a manifest-style "where to look", never a per-game table.
3. **Events**: build the model's triples directly from the notes — `(TIME_OFFSET + round(t·100), DUR_OFFSET +
   min(round(d·100), MAX_DUR − 1), NOTE_OFFSET + instr·128 + pitch)`, sorted by time — the same triples
   `midi_to_events` produces, without a MIDI file in between.
4. **Infill format** (stage 0 problem 2): `part_events, controls = extract_instruments(events, [every instr but the
   target's])`; `history = ops.clip(part_events, 0, span.start)`; `controls = ops.clip(controls, 0, span.end)`. The
   kept parts are controls ONLY. The target's own notes inside the span are removed first (it is a rewrite); its
   notes after the span stay in `inputs` (the sampler treats them as future controls).
5. **Mask** (problem 4): replace `sample.instr_logits` with `make_mask([target instr])`. Additionally mask pitches
   outside `[target.lo, target.hi]` at the note step — the known weak spot is out-of-range notes, and a mask costs
   nothing; the app's validator still checks.
6. **Progress**: wrap `sample.add_token`; after each written note print one line `{"stage": "write", "take": k,
   "takes": n, "bar": <index of the last barStart ≤ its time, within the span>, "bars": span.bars, "notes": count,
   "pct": …}`. tqdm goes to stderr; ignore it.
7. **Each take**: `torch.manual_seed(seed + k)`; `sample.generate(model, span.start, span.end, inputs=history(+future),
   controls=controls, top_p=0.98)`; keep notes of the target instr with `start ≤ t < end`; write
   `take-<k>.json` `{n, seed, secs, notes: [[t, d, p], …]}` and print `{"take": k, "file": "take-k.json"}`. The bridge
   reads the file into `job.done`.
8. `--selftest`: a built-in 8-bar two-part toy input (written in the script, nobody's song), one take, asserts ≥ 1
   note in the span and exits 0. `install.sh` runs it; `install.sh --check` prints python, torch, transformers
   versions (stage 0: 3.13.1 / 2.15.0 / 4.57.6), MPS yes/no, and that the weights and the clone exist.

**Empty history** is the untested case: stage 0 always gave the model 4 bars of the part first; "write a bass" on an
empty track gives it none. The builder runs the terminal done-test both ways (a track with earlier bars, an empty
track). If the empty case writes rests or nothing, the fallback inside the runner is: retry once with
`top_p = 1.0`, and if still empty report `{"take": k, "notes": []}` so the app shows Q15's sentence. No invented
seed notes.

Tests (claude-bridge `tests/parts.test.mjs`, modelled on `stems.test.mjs`): `BRIDGE_PARTS_PY=node` + a fake runner
script and `CLAUDE_BIN` = a fake that prints a JSON result; x-nr-app 400, bad id 400, bad body 400 naming the field,
503 install, 409 one-at-a-time and with stems busy, progress → job view, take file → `done`, cancel kills the group,
timeout text, Claude reply stripped to four fields, Claude garbage → one retry → the error text, `kept`, sweep,
startup cleanup. Never a real model in a test.

## 6. The app (night-roll-daw)

### 6.1 Modules

- **`src/gen/part-writer.js`** (logic, no DOM): `PW_WRITERS` (`amt` "Note model", `claude-sonnet` "Claude Sonnet",
  `claude-opus` "Claude Opus", `claude-fable` "Claude Fable"), `pwPrefs()/pwPrefsSave()` (localStorage `nr.partwriter`
  `{writer: "both", takes: 1}` — a device pref), `pwSystem()`, `pwChip(ti)`, `pwRange(ti)`, `pwMono(ti)`,
  `pwRequest({ti, fromBar, toBar, writer, takes, hint})`, `pwHitsFromSeconds(notes, win)`,
  `pwHitsFromBars(notes)`, `pwValidate(hits, ctx)`, `pwStart(opts)` (the jobs), `pwPoll`, `pwCancel`,
  the bridge calls (`stemsUrl`/`stemsHeaders`-style helpers; reuse `askHost`, `aiUrlOf`, `aiHeadersOf`).
- **`src/ui/part-takes.js`** (the sheet, the strip, the audition): `openWritePart(ti?)`, `pwShow(i)`, `pwNext()`,
  `pwBack()`, `pwKeep()`, `pwMine()`, `pwRemove(i)`, `pwUi()`, `pwSongChanged()`, `initPartWriter1()`.
- Both go in index.html's modulepreload list and sw.js `APP_MODULES` (bump `SW_VERSION`); `initPartWriter1()` in
  main.js after `initStems1()`; `node tools/split/check.mjs` passes. State on `S` only (state.js):
  `pw: null` and `pwPollMs: 2000` (tests set 0, as `stemsPollMs`).

`S.pw = {open, entry, ti, t0, t1, fromBar, toBar, songKey, takes: [{writer, hits, note, secs, jobId, n}], active,
jobs: [{id, writer, status, line}], loopTouched, loopWas, line, why}` — session only, like `S.drTakes`; cap 16 takes.

### 6.2 System, range, one-voice (generic rules; no per-game table)

- `pwSystem()`: from the song's track names through `askNormChip`: pulse1 + pulse2 + triangle → `nes`; pulse1 +
  pulse2 + wave → `gb`; any `voice<digit>` → `snes`; else the song key's folder (`nes/`, `game-boy/`, `snes/`); else
  `other`.
- `pwRange(ti)`: `nes` pulse 33–108, triangle 21–96; `gb` pulse 36–108, wave 36–96 (the numbers stage 0 used, with
  its comment on where they come from); anything else 24–108 (`write_notes`' own range).
- `pwMono(ti)`: true for a `nes`/`gb` chip track and any `voice<digit>` track; otherwise true when the track has
  notes and no two of them ever overlap in the whole song; false for an empty non-chip track.

### 6.3 The validator — `pwValidate(hits, {ti, t0, t1, lo, hi, mono, bass})`, the SAME call for every writer

Input: hits `{t, d, p, v}` in display ticks. Writers differ only in how hits are made:
`pwHitsFromSeconds` (note model: `secToTick`, then an onset within 35 ms of a 1/4-beat or 1/3-beat line snaps to
it, ends likewise; velocity = `askNoteVel`) and `pwHitsFromBars` (Claude: `askWriteNotesValidate`'s per-note
checks, but a bad note is dropped and counted instead of failing the whole list).

Steps, in order, each counted:
1. outside `[t0, t1)` → dropped (`outside`); a note that runs past `t1` is cut to end at `t1`.
2. pitch outside `[lo, hi]` → moved by whole octaves into range when possible (`moved`), else dropped (`range`).
3. if `mono`: same-onset notes → one kept (Q4), the rest dropped (`chord`); a note still sounding at the next onset
   is cut to end there (`cut`). (Stage 0: overlaps are 10 ms rounding and harmless; same-onset chords are the real
   fault.)
4. exact duplicates dropped; `d < 20` ticks dropped.

Returns `{hits, fixes: {outside, moved, range, chord, cut, bad}, note}`. `note` is the take's own sentence, e.g.
`"61 notes · moved 3 into range · dropped 2 stacked notes"` or `"61 notes · nothing fixed"`. Counts only — never a
pitch name, key or chord.

### 6.4 The audition (how takes land)

Same contract as `ui/audition.js`, with stored hits instead of a generator:

- `pwShow(i)`: if the audition's own undo entry is still on top (`S.editUndo` top === `S.pw.entry`, no redo) → pop
  it and `applyEditEntry` silently (`S.safetyQuiet`), so the take is applied to the bars **as they were**; then
  `applyTake(ti, t0, t1, take.hits)`; the new top entry becomes `S.pw.entry`; loop `[t0, t1)` and play from its
  first bar with no count-in (copy `audRestart`/`audEndLoop`, including restoring the loop he had). A hand edit or an
  undo in between ends the audition and his edit stays.
- A take arrives: validate; push to `S.pw.takes`; `countUsage("part.take." + id)`; if nothing is showing, `pwShow`
  it; else only update the line (Q3). An arrival for another song (`S.pw.songKey !== S.songKey`) is dropped.
- `pwNext()`: the next take in the list; at the end of the list, with no job running, it asks the same writers for
  one more take each (a new job per writer).
- `pwKeep()`: the vote. `countUsage("part.keep." + w)` for the showing take's writer; `countUsage("part.pass." + x)`
  for every other take in the list; when the list held more than one writer,
  `countUsage("part.duel." + w + "_over_" + x)` per losing writer (ids like `part.duel.amt_over_claude_sonnet`,
  under 48 chars, `USAGE_ID_RE`-shaped: writer ids with `-` → `_`). POST `kept` to each job (Q10). Ends the loop;
  line "kept take 2 (Note model) — one undo brings back what was there".
- `pwMine()`: puts back the bars exactly (pop + `applyEditEntry`), `countUsage("part.mine")` + `part.pass.*`, POST
  `kept: 0`. ✕ on the sheet/strip with an open audition = mine (the Drummer's rule, `S.wmCloseGuards`-style).
- `pwSongChanged()` (called where `audSongChanged` is): cancel running jobs (DELETE), close without touching notes.
- Usage at start: `countUsage("part.write." + id)` per job.

### 6.5 The screens

**Where Write part lives** (three doors, one sheet):
1. Tap a track chip, tap it again (the voice & color menu) → a row **✎ Write part…** → the sheet with that track
   chosen. (`openVoiceMenu`'s menu in `src/ui/voice-menu.js`; not shown for a drum or audio track.)
2. Edit ▾ → **✎ Write part…** (`#emWritePart`, after `#emBassist`; `proxy("emWritePart", …)` in chrome.js).
3. The song chat: the `write_part` action (7).

**The sheet** `#partsheet` (a plain overlay sheet like `#bassistsheet`; a locked song gets the Bassist's sentence:
"Write part works on your own songs — captures are locked"):

```
WRITE PART
onto [ triangle ▾ ]   from bar [ 5 ]  to bar [ 12 ]
writer  ( Both ) ( Note model ) ( Claude Sonnet ) ( Claude Opus ) ( Claude Fable )
takes each  ( 1 ) ( 2 ) ( 3 )
[ ✎ Write ]
Note model: writing bar 3 of 8 · 22 notes      [✕]
Claude Sonnet: take ready
────────────────────────────────────────────
▶ 1 · Claude Sonnet · 58 notes · nothing fixed            [✕]
  2 · Note model · 61 notes · moved 3 into range           [✕]
[ ◀ Back ] [ ▶ / ■ ] [ Next ▸ ] [ ✓ Keep ] [ mine ]
take 1 of 2 · Claude Sonnet · 58 notes  (one undo brings back what was there)
Free on the Mac: the note model. Claude takes use your Claude plan.
```

- Bars prefill as the Bassist does: the range selection, else the section under the cursor, else bars 1 through 8
  (capped at the song's bars). Track defaults to the selected track when it is not drums/audio.
- The writer and takes segments are remembered (`nr.partwriter`); default Both / 1.
- One status row per running job, with ✕ to cancel it. A 409 shows the bridge's sentence and "waiting…".
- Take rows: number, **writer label**, note count, the validator's note, ✕ to remove (the showing one gives way to
  its neighbour, as `audRemove`). The showing row is highlighted with the app's selected-chip style. Tap a row =
  show that take.
- **The strip** `#pwstrip` over the roll while the sheet is closed and an audition is open (clone `#audstrip`:
  Back, ▶/■, Next ▸, ✓ Keep, mine, ✕, and the short line "take 2 of 2 · Note model"). The Drummer's strip and this
  one are never both open (Q13).
- No native dialogs. Buttons change through `setControl()` where the repo's rule applies. Labels use "bars 5 through
  12" wording.
- Learning mode: the sheet shows writer names, counts and bars only. No pitch names anywhere on it.

### 6.6 Tests (vm; `nr/bin/nr-test ~/work/night-roll/night-roll-daw part-writer` and the names touched)

New file `tests/part-writer.test.mjs` (night-roll.test.mjs is 1.5 MB; keep the feature's tests apart) on an FF1
capture opened as a scratch local copy, with a Node-side fake bridge on `app.context.fetch` (the stems tests'
pattern, polls yielding a macrotask, `S.pwPollMs = 0`):

- `pwSystem`/`pwRange`/`pwMono` on FF1 (nes), a Game Boy capture, a SNES capture, a starter.
- `pwRequest`: seconds through the tempo map (a song with a tempo change: bar starts are right), the window and
  span limits (Q11) and their refusal sentences, the target's span notes left out, drums flagged.
- `pwValidate`: each fix counted; the Q4 rule on the bass track vs a pulse; the note text; an all-dropped take.
- The walk: Both → two jobs → the first arrival shows, the second joins; Next/Back; ONE undo restores the bars
  exactly (note-for-note compare); Keep counts `part.keep.*`, `part.pass.*`, `part.duel.*` and POSTs `kept`; mine.
- A hand edit between takes ends the audition and stays.
- Away states: no bridge URL, unreachable, 503 install with the Claude take still landing, 409 wait-then-run,
  job error text shown as it came, song switched mid-job (take dropped, job cancelled).
- Learning: a fake Claude take with extra fields → the app-side hits carry `t, d, p, v` only; the sheet's text has
  no letter-name pitch (regex over `#partsheet`'s textContent).
- The act: `write_part` offered in the song chat, not in the song-free chat; refusals; `take next|back|keep|mine`.
- tests/night-roll.test.mjs FEATURES: `"Write part"`, `"(act: write_part"`. tests/bridge.test.mjs: "the vendored
  parts routes are mounted" (`parts: false` without the engine, x-nr-app 400, bad id 400) with `BRIDGE_PARTS_DIR`
  pointed at a temp dir — after the main session vendors the bridge.

## 7. The act action (src/ask/actions.js — one registry entry, no new tool schema)

```
{name: "write_part",
 args: "track from_bar to_bar|section writer? takes? hint? take? take_number?",
 gloss: "takes of a part from the note model on the Mac, Claude, or both, to audition and keep one",
 example: "Write part: a bass on the triangle for bars 1 through 8, one take from each writer.",
 say: "Say the track and the bars (or one of your section labels), and who writes: both (the default), the note
       model, or Claude Sonnet, Opus or Fable. Takes arrive in about a minute; then \"next take\", \"back\",
       \"keep\" or \"mine\".",
 spec: "write_part {track, from_bar, to_bar | section, writer?, takes?, hint?, take?, take_number?}: asks the Mac
   for takes of ONE part on the named track (matched like write_notes' track) over those bars (to_bar inclusive, at
   most 16 bars) or over ONE of the user's section labels, written by writer = both (default: one take from the
   note model, a free music model on the Mac, and one from Claude Sonnet), note_model, claude_sonnet, claude_opus or
   claude_fable; takes 1–3 per writer (default 1); hint = a few of the user's own words for the part (bass,
   counter-melody, busy) — passed to the Claude writer only. It answers at once with what was started; takes arrive
   in about 10 to 80 seconds, land in the Write part list labelled with who wrote them, and the first plays over
   the looping bars. Every take replaces those bars on that track as ONE undo step. take next|back|keep|mine|remove
   drives the audition (the sheet's own buttons; take_number = which, for remove): keep keeps the playing take and
   records which writer won; mine puts back exactly what was there. Use this when the user says write part, asks
   for takes, names the note model or a writer, or wants to compare writers; a bass line with no such word is still
   bassist, and notes he dictates or asks YOU to write are still write_notes. Checked for every writer alike: notes
   outside the bars or the track's range and stacked notes on a one-voice channel are fixed or dropped, and the
   take's line says how many. The reply and the list carry counts and writer names only — never name a key, a
   meter, a chord or a pitch from a take. Refused on a locked song, on a drum or audio track, past 16 bars, and
   without the Mac bridge; own editable songs only.",
 run(a) { return askWritePart(a).note; }}
```

`askWritePart(a)` in src/ask/tools.js: `askWritableGate()`; `askFindTrackIndex`; `askDrummerRange(a)` for bars or a
section; writer synonyms (`both`, `note model|note_model|amt|free`, `claude|sonnet|claude_sonnet`, `opus`, `fable`)
→ an error naming the five on anything else; `take` → `pwNext/pwBack/pwKeep/pwMine/pwRemove`; else `pwStart` and the
note `"Write part started on <track>, bars 5 through 12: Note model + Claude Sonnet — takes land in the Write part
list in about a minute; say next, back, keep or mine"`. `countUsage` for the act is automatic
(`ask.act.write_part`). `bassist`'s spec gains: "(takes from the note model or Claude to audition: write_part)".
Then `node tools/build_ask_help.mjs && node tools/build_help.mjs`; add the row to docs/ai-parity.md.

## 8. Steps

Each step ends with its tests green and is committable alone. **M** = mechanical (Sonnet), **J** = judgment (Opus).

Bridge (repo claude-bridge, one worktree, pushed by the builder):

1. **J** `bridge/py/nr_parts.py` from `run_stage0.py` per 5.6, with `--selftest`. Prove by hand on the stage 0
   inputs converted to request JSON (a throwaway converter in the scratchpad, not committed): note counts in the
   stage 0 ballpark (48 to 92 over 8 bars), all in range; then the empty-history case. Record seconds per take.
2. **M** `bridge/parts/install.sh` (`--link <dir>`, `--check`, selftest) per Q8, modelled on `stems/install.sh`.
3. **J** `bridge/parts.mjs` per 5.1–5.4 for the `amt` writer + `tests/parts.test.mjs` (fake runner). Mount in
   `server.mjs` (`BRIDGE_PARTS_DIR`, `BRIDGE_PARTS_PY`, `BRIDGE_PARTS_SCRIPT` env overrides for tests), `/v1/jobs`
   and `/v1/status` fields, the startup banner line, startup cleanup + hourly sweep.
4. **J** The Claude writer in `parts.mjs` per 5.5 + tests with a fake `CLAUDE_BIN`. Then ONE real Sonnet call from
   the terminal to settle where the structured answer sits; note the measured seconds and token use in
   `docs/parts.md`.
5. **M** The Agents-row progress (Q9) + test; `docs/parts.md` (contract, knobs, error strings); README line.
   Push claude-bridge. **Hand to the main session**: vendor (`tools/ai-sync.mjs`), `install.sh --link`, kickstart
   the bridge, `curl /v1/parts` says `installed: true, claude: true`.

App (repo night-roll-daw, one worktree off main):

6. **J** `src/gen/part-writer.js`: writers, prefs, system/range/mono, `pwRequest`, the two hit converters,
   `pwValidate` + their tests. `S.pw`, `S.pwPollMs` in state.js.
7. **M** `tools/part-request.mjs` (harness-backed; builds the request from a .mid path through `pwRequest`, POSTs,
   polls, prints takes + validator report; `--dry` prints the request only; refuses a path under
   `albums/compositions/`). One line in tools/README.md. Run done-test 1 against the live bridge (needs step 5's
   hand-off; until then `--dry`).
8. **J** Jobs + audition: `pwStart/pwPoll/pwCancel`, 409 wait, give-up after 15 failed polls, `pwShow/Next/Back/
   Keep/Mine/Remove`, the usage ids, `kept` POST, `pwSongChanged` wired beside `audSongChanged`, Q13. Tests: the
   walk, one-undo, away states.
9. **J** The sheet + strip: index.html `#partsheet`, `#pwstrip`, `#emWritePart`, the voice-menu row; css/app.css
   (reuse `.seg.drseg`, `.chiprow`, `.audstrip` rules — no inline `<style>`); `src/ui/part-takes.js`;
   modulepreload + `APP_MODULES` + `SW_VERSION`; `initPartWriter1()` in main.js. Layout looked at in Brave at phone,
   iPad and desktop widths before push (memory: no unseen layout ships).
10. **M** `askWritePart` + the registry entry (7) + `bassist` clause; `build_ask_help.mjs`, `build_help.mjs`;
    docs/ai-parity.md row; act tests.
11. **M** Docs: help/help.html (the Edit/Write tab's `.hsec`: touch first — "tap a track chip twice → ✎ Write
    part…", then Edit ▾, then the chat sentence; the five writers; Keep = the vote; one undo), `node
    tools/build_help.mjs`; FEATURES keywords; CHANGELOG.md Unreleased ("Write part: takes of a part from a free
    note model on the Mac, from Claude, or both, side by side; keep the one you like"); NIGHT-ROLL.md section
    "Write part — writers on the Mac" (routes, request, validator, audition, usage ids, install); open-items:
    native parity follow-up, the cached sampler (speed), a fine-tune stays stage 1 of the research doc, "read the
    keep counts after a week"; the Capacitor package check from the sweep list.
12. **J** Proof: done-test 2 through 5 in Brave on the FF1 scratch copy (muted), the screenshot attached to the
    done note; delete the scratch song afterwards (it is the builder's own draft, not stored data of his); restore
    any pref touched (`nr.partwriter`, `nr.usage` counts added by the test are subtracted or noted).

Order: 1 → 2 → 3 → 4 → 5 (bridge session), 6 → 7 → 8 → 9 → 10 → 11 → 12 (app session). Steps 6, 8, 9, 10 need no
live bridge (fake bridge in tests), so the two sessions can run side by side; 7's live run and 12 need the hand-off
after 5.

## 9. Rules that apply (for the builder's brief)

- Never open or edit anything under `albums/compositions/`; tests and proof use FF1 captures and scratch copies.
- Learning mode: writer output is notes only; nothing returned, stored or shown names a key, meter or chord.
- No native dialogs; all mutable state on `S`; new modules in modulepreload + `APP_MODULES`; `tools/split/check.mjs`.
- Tests only via `/Users/joshuacough/work/night-roll/nr/bin/nr-test <dir> <names>`; read the log for `pass N`, N > 0.
  No local Playwright. No `cd` chains, no pipes into grep; `git -C`.
- A child `claude` is only ever started by the bridge as in 5.5. Never run a bare `claude -p` from a builder
  session; the one real call in step 4 goes through the bridge route.
- Mute audio in Brave while measuring; never leave a loop playing.
- The builder does not vendor, install the engine, restart the bridge, install on devices or push night-roll-daw
  main; it pushes claude-bridge and its own DAW branch and reports. Worktrees removed after the push is confirmed.

## 10. The riskiest points

1. **Empty history.** Stage 0 always primed the part with 4 bars. "Write a bass" on an empty track is unmeasured and
   may give rests. Step 1 measures it before anything else is built on it.
2. **The audition's one-undo contract** (pop own entry, re-apply, loop) is re-implemented for stored takes. A slip
   here eats his notes. It is the most tested piece (note-for-note restore) and copies `audRunNow`'s order exactly.
3. **Claude's structured output on the installed CLI** (`--json-schema` with `--tools ""` and `--safe-mode`, where
   the answer sits, how a usage limit reads). Settled by one real call in step 4; the fallback is parsing the first
   JSON object in `result`.
4. **Two heavy jobs on his Mac while he plays.** The note model on the GPU for a minute under `-c utility`, never
   beside a stems job, one at a time; if his audio stutters the first knob is `OMP_NUM_THREADS`, then `-b`.
5. **Timing of note-model takes on the grid.** The model works in 10 ms steps; the 35 ms snap to quarter- and
   third-beat lines is a guess. Too loose and swung notes get straightened; too tight and takes sound late. The
   validator counts snapped notes so the done note can say what happened on the FF1 take.
