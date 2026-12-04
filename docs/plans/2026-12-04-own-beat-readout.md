# Readouts on the music's own beat (For Claude to-do #44, follows #1797/#1823)

bd06640b draws a capture's roll lines, ruler numbers, strip band and fall view
on the beat the capture's notes keep (theory/own-beat.js → model/grid.js
`ownBeatGrid`). Everything else still counts the FILE's bars, so on FF2's Waltz
the ruler can say bar 9 while the LCD says bar 7.

## Rule: a display-only mapping

Stored anchors (`[b.q]` annotations, loops, `until`, timesig/pickup) stay in the
file's bars, always. Nothing is re-anchored, rewritten or migrated; the .mid and
the .rollnotes are untouched. What changes is only the **number a person is
shown** for a tick, and the **tick a person's typed bar number means** in a
navigation box.

New in model/grid.js, next to `ownBeatGrid` (all fall back to the file frame
when there is no own grid, so non-captures are byte-for-byte as before):

- `shownPosParts(t)` — `posParts` on the own grid (bar, beat, 16th syllable,
  off-grid %). A captured note is up to ~16% off the found 16th, so the snap
  tolerance is 10% of a 16th, not posParts' one tick.
- `shownBarAtTick(t)`, `shownBarStartTick(b)`, `shownBarsCount()`,
  `shownFirstBar()` — the ruler's bar numbers, the same signed floor division
  `ownGridLines` numbers lines with (bar 0 and below before bar 1).
- `ownBeatGrid()` also returns `ts` (the count it uses) so Normal mode's LCD
  meter cell can say what the beats count.

## Every place that reads bars, and its frame

Display — moves to the own grid:

| Where | Today | After |
|---|---|---|
| LCD bar/beat (ui/chrome.js `updateLCD`, `posParts`) | file | own (`shownPosParts`) |
| LCD meter cell | `4/4?` undeclared | Normal + own grid: the found count with `~` (estimate, like the key's `Gm~`); Learning: unchanged (`4/4?` or his declared) |
| Go to bar sheet (input/gestures.js `openBarJump`, `barJumpGo`, `jumpBarCap`) | file | own: prefill, range, "of N", the tick it lands on |
| Canvas a11y label "bars a–b" (ui/chrome.js `updateCanvasA11y`) | file | own |
| A note's hover/tap line "bar N beat M" (input/gestures.js `noteDesc`) | file | own |

Stored or handed to the AI — stays in the file's bars (unchanged):

- `barAtTick`, `barStartTick`, `barBeatAt`, `frameBQ`, `posParts`, `posAnchor`
  and every caller that writes or reads anchors: note-editor.js (the
  annotation editor's bar/beat fields ARE the stored anchor), model/selection.js,
  model/rollnotes.js, session/song.js (loops), the insert/delete bars sheets
  (sheets.js — they move time in the file's bars), generators (gen/drummer.js,
  gen/bassist.js, gen/analysis.js, part-takes.js, audition.js), ask/* (tools,
  actions, context, annotate, part-writer: the AI's bar/beat must match the
  anchors it writes), render/roll.js chord-chip x (positions a stored anchor).
- `fmtBarBeat` messages from generators/clips (they describe spans the tools
  act on in the file's bars).
- The score view (render/score.js) — see Q1.

## QUESTIONS (each with the default the builder uses)

- **Q1. Score view on the own beat?** Default: **not in this pass; queued.**
  The score engraves notes at their file ticks/lengths on the 16th grid; an
  own-beat bar is ~1079 ticks with a 359.65-tick quarter, so engraving it means
  engraving the regridded notes (own-beat.js `obRegridded`) with their own
  measures — a separate, bigger change (new note values, ties, the
  tick-linear layout shared with the roll). Display-mapping the score's bar
  numbers alone would number measures that don't line up with the drawn ones.
- **Q2. The annotation list / editor in own bars?** Default: **no** — the
  editor's fields are the stored anchor; showing another number there invites a
  save that re-anchors. They keep the file's numbers.
- **Q3. Ask (AI) context and go_to in own bars?** Default: **no** — the AI
  writes anchors, so it reads the frame they are stored in. If Josh says "bar 9"
  reading the ruler, the AI and the ruler can differ on captures; queued with Q1.
- **Q4. Normal mode's meter cell.** Default: show the found count as `3/4~`
  when a capture has an own grid and nothing is declared (beats in the readout
  now cycle 1–3, and `4/4?` would contradict them). Learning mode: never.
- **Q5. Silence before bar 1.** Default: the readout counts back honestly
  (bar 0, -1 …) like the pickup frame; the ruler shows no numbers there.

## Learning mode

`ownBeatGrid` already gives Learning mode the beat and bar 1 only, with his
declared count else 4. The readouts use that grid, so they add no meter, key or
count he has not declared; the LCD meter cell is unchanged in Learning.

## Proof

vm test (tests/own-beat.test.mjs, the FF2 Waltz capture): the LCD bar equals
the ruler's number at a drawn bar line; Go to bar N lands on the ruler's line
N; Learning shows no new meter text; `writeMidi` byte-identical and the
annotation-frame functions unchanged. Brave screenshot of the Waltz with the
cursor on a ruler bar.
