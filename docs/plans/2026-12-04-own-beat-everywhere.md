# The music's own beat everywhere (For Claude to-do #44, part 2)

Follows bd06640b (lines, ruler, strip, fall view on a capture's own beat) and
64333769 (LCD, Go to bar, note hover line, canvas label count the ruler's bars —
docs/plans/2026-12-04-own-beat-readout.md). Still on the file's bars: annotation
anchors as shown and typed, loops, the time-moving sheets, Ask, the score view,
the query tools, and all of night-roll-ipad.

Goal: on a capture with an own grid, **every bar number a person or the AI reads
or types is the ruler's**, and **no stored byte changes**.

## 1. Approach: a display/input mapping, not stored ticks

Stored anchors stay `[b.q]` in the file's frame (`barStartTick`/`frameBQ`,
pickup included). Nothing is migrated, re-anchored or rewritten; the .mid and
the .rollnotes/JSON are untouched. The mapping happens at the two edges:

- **Out (show):** stored anchor → tick (file frame, exact) → ruler bar/beat.
- **In (type):** ruler bar/beat → tick → file anchor `[b, q]`, q at the writer's
  existing 4 decimals (`fmtQ`), written **only when that field was changed**.

Why not store ticks (or own-beat bars):

- The own grid is not a fixed fact of the file. `ownBeatGrid()` is recomputed
  from the notes (cache key = song + note count), and its bar length depends on
  the mode: Learning counts his declared timesig else 4, Normal the found meter.
  The same tick is "bar 9" in Normal and "bar 7" in Learning. Anchors stored in
  own bars would move when he switches mode or edits a note.
- File-frame anchors are already exactly tick-convertible, so ticks add nothing
  but a format change to his files (forbidden here).
- The own grid is one straight line (`findOwnBeat` → `{quarter, barOne}`; the
  grid is `origin + k·beat`), so the mapping is affine and lossless both ways.
- Annotations stay glued to their music: if he edits a capture and the grid
  re-finds, the numbers shown renumber, the anchors (ticks) don't move.

Songs with no own grid (compositions, imports, captures on the file's grid,
custom grid `S.gridDiv`) take the file-frame path, byte for byte as today.
That is the escape hatch; no new toggle.

## 2. The one mapping layer (model/grid.js, next to the shown* functions)

- `shownBQ(t)` → `[bar, beat]` on the own grid (`frameBQ(t, g.origin,
  g.beat·g.beatsPerBar, g.beat)`); file frame when no grid.
- `shownToTick(bar, beat)` → `g.origin + (bar−1)·barLen + (beat−1)·g.beat`.
- `anchorFromTick(t)` → file `{b, q}` (`frameBQ` + `fmtQ`) — the ONE way a
  typed ruler position becomes a stored anchor.
- `shownAnchorText(n)` → `posAnchorText` rebuilt from the anchor's ticks in the
  shown frame (start, inclusive end, `until`). A whole-bar file span
  (`q2` absent) shows its real start/end ticks, e.g. "bar 6 beat 2 +40% – bar 8".
  Off-grid positions read honestly with `posBeatWord`'s +% (Q8).

Every caller below uses these; no hand-written warp anywhere else.

## 3. Places, and their frame after this plan

| Where | After |
|---|---|
| ☰ Notes list, subtitle, chord/section band tooltips, around-text | shown (`shownAnchorText`) |
| Annotation editor bar/beat/end/until fields (note-editor.js) | shown, dirty-field rule (§4) |
| `loop:` directive: list text + editor's target field | shown; target written `B.Q` at 2 dp as today, only if changed |
| Ruler selection / cycle / loop seam | already ticks — only their bar text moves to shown |
| Insert / delete / copy bars sheets (sheets.js) | shown bars; the tick delta = own bar length, rounded to a whole tick (Q5) |
| Ask context, every action's bar args, `fmtBarBeat` replies | shown (§5) |
| Generators (drummer, bassist, write_part) | bar args shown → covering file span; notes still on the file grid (Q6) |
| Score view + exports (MusicXML, tab, print) | own-beat measures (§6) |
| Query tools (`at`, `span`, `annotations`, `loop-targets`), `.notes.txt` | shown bars on captures (Q9) |
| Sync sheet's raw `[b.q]` list | stays raw — it shows what is stored, labelled "stored" (Q10) |
| `chop:`, `pickup:`, `timesig:` and other song-level directives | file frame, unchanged (they define the frame) |
| Snapping grid for note entry/drag | file 16ths, unchanged (Q7) |

## 4. Existing annotations

- Untouched on disk. Loading, showing, syncing and publishing them is
  byte-identical (`noteIdentity` unchanged).
- Shown in ruler bars. One written on a file beat may read off the ruler's beat
  ("bar 6 beat 2 +43%") — that is where it truly sits against the music.
- Editor **dirty-field rule**: fields prefill from the shown frame; Save
  re-encodes only the fields he changed. Open → Save with no edit = same bytes;
  move only the text = same anchor. This is what makes showing ruler numbers in
  the editor safe (supersedes the readout plan's Q2 default).
- Free text that names bars ("B part from bar 9") is his words — never rewritten,
  never flagged (Q3).

## 5. Ask (web)

One boundary pair, `askBarToTick(bar, beat)` / `askTickToBar(t)` (wrapping
`shownToTick`/`shownBQ`), replaces `barStartTick`/`barBeatAt` in src/ask/*:
`askActBarBeat`, `jumpBarCap` (go_to), play, play_seam, select, edit_notes,
read_bars, read_song (other song: its own grid), write_notes, copy/insert/delete
bars, add/edit/delete_annotation (writes via `anchorFromTick`; matches an
existing annotation by tick within ¼ own beat, not by stored b.q), and context
positions (`askSpanNotes`, annotation list). go_to's spec already says "bar
counts on the ruler" — this makes it true on captures. The AI never sees the
file frame or a meter: in Learning the context carries no found count, no
"3/4", nothing but bar/beat numbers. Then `node tools/build_ask_help.mjs && node
tools/build_help.mjs`. Supersedes the readout plan's Q3 default.

## 6. Score view

Engrave on a warped time axis: `u(t) = (t − g.origin) · (ppq·4/ts[1]) / g.beat`
(own beats become file-length beats). In `buildScoreModelFor`: quantize starts
and lengths on the 16th grid in `u`, cut measures every `beatsPerBar` beats in
`u`, notes before the origin form measure 0 (the pickup path's shape). Each
event keeps its file tick for x-layout, hit-testing (input/gestures.js) and the
playhead, so the tick-linear layout shared with the roll still holds: measure k
starts at x(`shownBarStartTick(k)`). `obRegridded` is the reference for the
regrid; reuse its maths, don't fork it. Time signature glyph: only when
declared, as today (Q11). Exports use the same model.

## 7. Native iPad twin (night-roll-ipad)

The iPad has no own grid yet (only `BarFrame` in NightRollCore) — it needs
bd06640b and 64333769 before this.

- Take the beat from night-roll-ear's KeyMeterCore `MeterFinder` (`KMResult.beat`
  — the Swift the JS was ported from), already a local package dependency;
  no second port.
- `OwnBeatGrid` in NightRollCore beside `BarFrame`, with the same shown*/anchor
  functions and the same Learning rule; golden test against the web's numbers on
  the FF2 Waltz (359.65 ticks, bar 1 at 5.9).
- Then the same surfaces: RulerDraw/RollDraw lines, TransportLCD/Readout, Go to
  bar, AnnotationEditorView/AllNotesSheet with the dirty-field rule,
  AI/Tools/AnnotationTools.swift + AppActions bar args, EditSheets bar sheets,
  ScoreView/ScorePDF warp.
- Proof: side-by-side screenshots web vs native of every screen above.

## 8. Steps (sizes: S < ½ day, M ≈ 1 day, L ≈ 2+ days)

1. **S** — Mapping layer (§2) + vm tests.
2. **S** — Display surfaces: Notes list, subtitle, tooltips, loop text.
3. **M** — Annotation editor + loop target in shown frame, dirty-field rule.
4. **M** — Insert/delete/copy bars sheets in shown bars.
5. **L** — Ask: boundary pair, every bar-taking action, context, help rebuild.
6. **L** — Score view warp + exports + score hit-testing.
7. **S** — Query tools + `.notes.txt` header.
8. **S** — Docs: NIGHT-ROLL.md own-beat paragraph, help sheet, docs/HELP.md,
   drift keyword, CHANGELOG, ai-parity.md, open-items.
9. **M** — iPad: OwnBeatGrid from KeyMeterCore + lines + readouts (catch-up).
10. **M** — iPad: annotations, bar sheets, AI tools.
11. **L** — iPad: score view + PDF.

Web steps 1–8 ship one per push; iPad 9–11 after the web is proved.

## 9. Tests (vm, `node tools/run-tests.mjs own-beat`; never his compositions)

Fixtures: the FF2 Waltz capture already in tests/own-beat.test.mjs (has a grid),
an FF1 capture (on the file grid → the no-grid control), a scratch capture with
annotations written by the test.

- Load → show → save of every annotation: rollnotes/JSON and `writeMidi`
  byte-identical; same in both modes.
- Editor open → Save without edits = identical bytes; change only text =
  identical anchor; set ruler bar 9 beat 1 → stored anchor's tick =
  `shownBarStartTick(9)` within ½ tick, and the list then reads "bar 9".
- Learning ↔ Normal: shown numbers change, stored bytes don't; Learning output
  (list, editor, LCD, Ask context, score) contains no meter text.
- Edit a note so the grid re-finds: anchors keep their ticks.
- Ask: go_to 9 lands on the ruler's line 9; add_annotation at bar 9 stores the
  same tick as the editor; edit_annotation finds it by ruler bar.
- Score: measure k starts at `shownBarStartTick(k)`; Waltz measures hold 3
  beats in Normal, 4 in Learning; no time signature unless declared.
- FF1 / no grid: every function equals today's output exactly.

Browser proof: Brave on a local server, the Waltz — list, editor, score,
Ask go_to all saying the ruler's 9.

## Learning mode

The shown frame is `ownBeatGrid()`: Learning gets the beat and bar 1 only, the
count is his declared timesig else 4. No surface added here prints a meter, a
count word or a key; the found meter reaches only Normal mode, labelled `~`,
and nothing from Normal leaks into stored files or the Learning AI context.

## QUESTIONS (each with the default the builder uses)

- **Q1. Display mapping or store ticks?** Default: **display/input mapping**;
  anchors stay file-frame `[b.q]` (§1).
- **Q2. Annotation editor shows ruler numbers?** Default: **yes**, with the
  dirty-field rule (reverses the readout plan's Q2).
- **Q3. His free text that names bar numbers?** Default: **left as written**,
  nothing flagged.
- **Q4. Ask counts the ruler's bars?** Default: **yes**, everywhere; the AI
  never sees the file frame (reverses the readout plan's Q3).
- **Q5. Insert/delete/copy bars on a capture?** Default: **ruler bars**, the
  delta rounded to a whole tick.
- **Q6. Generators on a capture?** Default: **bar args in ruler bars, notes
  still on the file grid**; generating on the own beat is queued separately.
- **Q7. Note snapping on the own beat?** Default: **not in this plan**; queued.
- **Q8. Annotation off the ruler's beat?** Default: **show where it really is**
  ("beat 2 +43%"), no rounding.
- **Q9. Query tools and `.notes.txt`?** Default: **ruler bars on captures**,
  with one header line "bars count the ruler" (no meter).
- **Q10. Sync sheet's raw anchor list?** Default: **stays raw**, labelled
  "stored".
- **Q11. Score time signature?** Default: **only when declared**, as today —
  also in Normal mode.
- **Q12. iPad beat source?** Default: **KeyMeterCore's MeterFinder** directly,
  no third implementation; iPad work starts after the web steps are proved.
