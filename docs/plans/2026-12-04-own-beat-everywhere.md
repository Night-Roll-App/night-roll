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

## Plan review (2026-12-04)

Verdict: **go, with the changes below**. The core choice is right and checked
against the code: anchors stay file-frame `[b.q]`, nothing is migrated, and the
own grid (model/grid.js `ownBeatGrid`) really is mode-dependent (line 165:
declared timesig, else the found meter in Normal, else 4), so storing own bars
would be wrong. What the plan under-specifies is where the mapping meets notes
that are not on the line, a grid that can change under an open sheet, and two
places where Normal mode's bars can reach the repo. Ranked; "MUST" = the builder
changes the plan's default.

### A. Must fix before building

1. **Normal mode leaks into repo files through `.notes.txt` and the query tools
   (Q9). MUST.** `notesTxtFor` is written to the repo on Publish
   (sync/publish.js:513, model/versions.js:461/495) and is what analysis
   sessions read. With "ruler bars on captures" taken from `ownBeatGrid()`, a
   device in Normal mode publishes the Waltz in 3-beat bars: the found meter in
   a repo file and in a Claude session's context, which CLAUDE.md forbids
   whatever mode the app is in. Rule: `.notes.txt`, `notesTxtForDoc`, tools/*.mjs
   and anything else written to disk always use the **Learning grid** (beat +
   bar 1, bars of his declared timesig else 4), never `appMode()`. So the grid
   needs a mode argument, and a test: Publish in Normal and in Learning give
   the same `.notes.txt` bytes.

2. **The mapping layer must be pure over (doc, grid), not the open song.**
   `ownBeatGrid()` reads `S.song`, `S._ownBeat`, `S.declaredTs`, `appMode()` and
   `Date.now()`. But §5's read_song, `notesTxtFor(doc, key, chop)` (Publish all)
   and the tools need another song's grid, and finding 1 needs a forced mode.
   Step 1 builds `ownBeatGridFor(doc, key, {ts, pickup, mode})` and
   `shownBQ(t, g)` / `shownToTick(bar, beat, g)` taking `g` explicitly;
   `ownBeatGrid()` becomes the open-song wrapper. Otherwise steps 5 and 7 each
   grow a second copy.

3. **Captured notes are not on the ruler's lines; bar spans must say which bar
   a note belongs to. MUST.** The finder accepts onsets up to 16% of a step off
   the grid and up to 0.2 beat off the fitted line (theory/own-beat.js:160, 266;
   the Swift comment: "each note a frame early or late"). `shownPosParts`
   already forgives a tenth of a 16th for reading. The plan's cuts do not:
   "delete bar 9" = `deleteTime(shownBarStartTick(9), barLen)` leaves bar 9's
   early downbeat behind and removes bar 10's; copy bars, select, read_bars,
   play-from-bar and a typed loop target (returns just after the downbeat's
   onset, so the note is skipped) have the same fault. Add one helper to §2,
   used by every span-taking caller: a note's bar/beat is that of its **nearest
   own 16th**, and a span edge for notes is the line pulled back half a 16th
   (`shownBarStartTick(b) − g.beat/8`, whole tick). Cursor landings and
   annotation anchors keep the line itself. Test on the Waltz: delete ruler bar
   9 removes exactly the notes `shownPosParts` reads as bar 9; copy bars 5
   through 8 carries the same set.

4. **The grid can change or vanish between prefill and Save.** It is re-found
   when the note count changes, drops to null when the notes stop fitting
   (under 24 notes, under 90% on one step, meter unsure), flips with the mode
   and the custom grid, and its capture test re-reads every 2 s. An editor
   opened on "bar 9", then a note deleted, then Save, would encode 9 in another
   frame; an Ask turn that deletes notes in action 1 and addresses bars in
   action 2 has the same problem. Rule: the editor, the bar sheets and one Ask
   turn capture `g` once (finding 2 makes that possible) and use it to the end;
   Ask's context names the frame's stamp so a changed one tells the AI to
   re-read. Test: open editor → delete a note → Save unchanged = same bytes.

5. **The dirty-field rule is a rewrite of `nsaveBody`, and needs exact terms.**
   Today Save rebuilds `fresh` from the fields for every type
   (ui/note-editor.js:1631–1755), and the prefill already rounds: `setBeatPair`
   snaps to quarters of a beat and the end row is recomputed from `note.end`.
   The fields (whole beat + a .25 select) cannot show "beat 2 +43%". So:
   - dirty = the field's value at Save differs from the value prefilled
     (not input events: the docked follow mode refills programmatically);
   - the unit is the **pair**: start (bar+beat+sub) and end (bar+beat+sub);
     an untouched pair copies `b1/q1` or `b2/q2/until` from `S.editingNote`
     verbatim, a touched pair goes typed → tick → `anchorFromTick`;
   - a type change with untouched pairs keeps the anchor;
   - `fillBarBeatSelects` offers `g.beatsPerBar` beats, not `effTs()[0]`;
   - the chop and pickup types share `nb1/nq1`: chop reads ruler numbers →
     tick → raw (today `barStartTick(b1) + …`, line 1694); the pickup length
     shows in own beats, stored `pickup: P` unchanged.
   This also fixes today's quiet re-rounding of an off-16th anchor on open →
   Save, which the byte test must cover in the no-grid case too.

6. **Exact-equality identity breaks for typed ruler anchors.** Replace-at-the-
   same-spot logic compares stored numbers: `dropLocalKeyAt(b1, q1)`,
   `sameAnchor` (model/rollnotes.js:751), the key replace (858), the dedup
   (947), `nextChordLayer` "this exact span". A position typed on the ruler
   (4-decimal file beat) and one made from a drag or the capture pipeline
   (file-snapped) are the same place to him and different numbers to these. §5
   gives Ask a ¼-own-beat tick match; the editor and model need the same one
   comparison (by tick, within the reading tolerance) on own-grid songs only.
   File-frame songs keep exact equality.

7. **Ask: lengths, not only positions.** `askBarToTick`/`askTickToBar` cover
   where; nothing covers how long. write_notes lengths, the duration column of
   read_bars / `askSpanNotes` / `.notes.txt` ("duration-in-quarter-notes"), and
   edit_notes' move by bars and beats (ask/tools.js:1335) are in file beats.
   Add `askBeatsToTicks` / `askTicksToBeats` (× `g.beat`). The context's
   "tempo: N bpm" (ask/context.js:549, and the `.notes.txt` header) is the
   file's; on an own grid it must be scaled (× ppq / found quarter) or the AI
   reads every length 25% wrong on the Waltz. In Normal mode the context's
   "meter: 4/4" line contradicts 3-beat bars: say the found count with `~`
   there, and only there.

8. **Q6's default writes wrong-sounding parts. MUST change.** Drummer, bassist
   and write_part given ruler bars but writing file-grid notes put 480-tick
   beats inside 1079-tick bars: the part drifts against the music within a
   bar. Default instead: generate as today for the span's beat count, then map
   every onset and length through the grid's straight line (the same affine map
   as §2, whole ticks). That is small once step 1 exists and needs no generator
   changes. Do not refuse the request (#1278).

9. **Each push carries its own shipping items.** Step 8 holds CHANGELOG, help,
   drift keyword and ai-parity to the end, but steps ship one per push and CI
   checks the CHANGELOG on every app-code commit. Move those into each step;
   step 8 keeps NIGHT-ROLL.md and open-items only.

### B. Should fix

10. **Ask's hand-written bar maths.** src/ask has about 70 conversions, several
    not through any helper (`(bar − 1) * barTicks()` at tools.js:257–258, 1300,
    1349; context.js:366/374). Add a test that fails if src/ask imports
    `barStartTick`/`barBeatAt`/`barAtTick` or multiplies by `barTicks()` for a
    position. Split step 5: **5a M** read and move (context, go_to, play,
    select, read_bars, read_song); **5b L** writes (notes, annotations, bar
    sheets' actions, generators).

11. **Loop target at 2 decimals.** Up to 2.4 ticks off the typed line at ppq
    480; with finding 3's rule the target must round **down** to the 2-dp value
    at or before the span edge, never after an onset. The editor's loop prefill
    (note-editor.js:645) is its own hand-written warp; route it through §2.

12. **Exports (Q11).** On screen, "no glyph unless declared" is fine. In a
    MusicXML / tab / print file a Normal-mode Waltz would be 3-beat measures
    under an implied 4/4 (render/score.js:347, 374 build voices from
    `effTs()`): invalid in other programs. Voices and the exported time take
    the grid's count; Learning stays 4 (consistent, no tell). The exported
    tempo needs the same scaling as finding 7.

13. **Chat history across a mode switch or a declared timesig.** Saved Ask
    turns hold the old frame's bar numbers (and, from Normal, `3/4~`). Not
    fully solvable; the frame stamp in finding 4 covers the wrong-bar edits.
    Check that Normal-mode turns are not replayed into a Learning context; if
    they are, that is a leak to queue in open-items, not to fix here.

14. **Insert / delete bars (Q5).** Round once, `round(N × barLen)`, not N
    rounded bars. Later anchors are re-expressed through `shiftAnchorsIn`
    (model/rollnotes.js:1160) with fractional beats; add insert → delete =
    same bytes to the tests.

15. **iPad (§7, Q12).** Checked: `KeyMeterCore` is a product of the
    night-roll-ear package and is not linked today. NightRollCore's
    Package.swift has no dependencies, and project.yml's app target lists only
    BridgeChat, NightRollUI and NightRollCore. So "already a dependency" is
    half true. Keep `OwnBeatGrid` in NightRollCore pure (takes quarter, bar 1,
    count) and call the finder from the app target after adding
    `product: KeyMeterCore` there; do not make Core depend on the ear package.
    `MeterFinder.read` is internal: go through the public result
    (`KMResult.beat`). Call it with no declared meter, as the JS port does
    (the Swift's `declaredMeter` changes the read), and take nothing else from
    the result in Learning (it also carries key and meter answers). The golden
    numbers come from the web test, not from the Swift doc comment (it says
    360.5; the web and the commit say 359.65). Step 9 is the two web commits
    plus the grid: **L**, not M.

### C. Notes

- **Stored data:** the approach is sound. Nothing in the plan writes an anchor
  he did not change, `noteIdentity` is untouched, and the no-grid path is
  today's code. The risks are all in finding 5 (editor) and finding 6.
- **Learning vs Normal:** a note's shown bar does differ (Waltz: 3-beat vs
  4-beat bars); stored bytes do not. With finding 1 nothing mode-dependent is
  written anywhere.
- **Tempo changes / no clean beat:** `findOwnBeat` returns null (pause, tempo
  change, under 90% on one line), so those songs take the file frame. Up to
  10% of notes may sit off the line (a slowed ending): their numbers read
  honestly with +%. Add one fixture with no clean beat to the tests.
- **Pickups:** bar 0 only, never bar −1 (`obDownbeat`); a declared pickup snaps
  to the nearest own beat. Covered once finding 5's pickup line is done.
- **Cache:** the grid is keyed on note count, so moving a note does not re-find
  until a later add or delete, and then numbers jump. Acceptable; the "grid
  re-finds" test must change the count, and tests reset `S._ownBeat`.
- **Tests:** the fixtures are right (the Waltz has no `.rollnotes.json`; FF1 as
  the no-grid control; scratch annotations in memory). Add: a read-only sweep
  "load → show → save is byte-identical" over every FF2 and FF1 capture that
  has a `.rollnotes.json` (several hold pipeline loops such as `[18,2] → 2.1`),
  the tests named in findings 1, 3, 4, 5, 14, and for step 3 the real-browser
  edit → reload → compare plus `test:e2e:smoke` before the push.
- **Sizes:** 1 **M** (pure layer + note membership), 3 **L**, 5 → 5a M + 5b L,
  7 **M** (`notesTxtFor` is a full warp of positions and lengths), 9 **L**.
- **Questions:** Q1, Q3, Q4, Q7, Q8, Q10 stand. Q2 stands with finding 5. Q5
  with findings 3 and 14. **Q6 changes** (finding 8). **Q9 changes** (finding
  1). Q11 stands on screen, changes for files (finding 12). Q12 stands with
  finding 15.

## Code review: web steps 1–4 (2026-12-04)

Commits acc60b17, c3570f64, 56f7c832. Read against the plan and its review;
`node tools/run-tests.mjs own-beat` 14/14, `node tools/split/check.mjs` 0
violations. Findings are from reading the code (no new test was written);
each names the test that would prove it.

Verdict: **sound, two small must-fixes before step 5.** Open → Save byte
identity holds, nothing from Normal mode reaches a file, the grid is held from
open to Save, and nearest-16th membership is consistent. The must-fixes are
both in the editor's Save and both are one-line guards.

### Must fix

1. **A kept end is never checked against a moved start (every song, not only
   captures).** ui/note-editor.js:1671 takes the stored end when the end pair
   is untouched and skips the "The end has to come after the start" test, which
   now runs only in the typed-end branch (1672–1675). Open a section on bars 5
   through 8, change only the start to bar 12, Save: the entry is stored with
   its end before its start. Before c3570f64 this was refused. It is hidden on
   screen (session/song.js:261 draws an inverted band as one bar), so the bad
   span sits in the file unseen. Fix: after both pairs are resolved, refuse
   when `endTick !== null && endTick <= anchorTick(b1, q1)`. Test: that edit on
   a plain 4/4 scratch song is refused and the entry's bytes are unchanged.

2. **A note turned into a chop with its start left alone cuts at the wrong
   place.** ui/note-editor.js:1733 and 1752 read `ed.b1/q1` as a stored RAW
   cut whenever the start pair is untouched, but `ed` is only a chop when
   `ed.chopdir` is set. For a text note retyped as Chop, its anchor is in the
   shown frame: the cut lands early by the existing start chop (`S.chopS`) and
   by the pickup. A start chop moves every annotation. The loop and pickup
   branches have this guard (`ed.loopTo !== undefined`, `ed.pickup !==
   undefined`); chop does not. Fix: `startKept && ed.chopdir` in both places.
   Test: scratch song with a start chop, note at bar 3 → type Chop → Save
   stores raw = shown tick + chopS.

### Should fix

3. **Point notes read as a span on an own-grid capture.** model/grid.js:256
   (`shownBars`) takes `n.end` whenever it is a number, but finalizeNotes gives
   every plain note a made-up end (the next note's start, session/song.js:156)
   and every point chord or section one file bar (261). So on the Waltz the
   subtitle (ui/chrome.js:1337) reads "bar 9–11" for a one-point note, undo
   labels (ui/note-editor.js:957) and a point chord's tap line
   (input/gestures.js:841, 962) grow a range too. The no-grid branch is right
   (`hasEnd(n)`). Fix: use the end only when `hasEnd(n)`. The subtitle test
   passes today because `/^bar 9/` also matches "bar 9–11"; anchor it.

4. **Insert bars on an own grid stretches a band that ends on the cut line;
   Delete trims one.** ui/sheets.js:1609 cuts at `noteEdgeTick` (the line
   pulled back half a 16th), and model/selection.js:473 stretches any
   annotation whose end is past the cut. A section through bar 8 ends on line
   9, which is after the pulled-back cut, so "insert 2 bars at 9" grows it by
   two bars (his rule: one ending at the point stays put). closeGap's clamp
   (selection.js:500) pulls the same end back half a 16th. The insert → delete
   test cannot see this: the two errors cancel. Not reachable in the app today
   (a capture's notes are locked), so fix before step 5b or before an edited
   capture keeps its beat: notes cut at the edge, annotations compare against
   the line (edge + `g.beat / 8`). Test: section through ruler bar 8, insert at
   9, same bytes for that entry.

5. **The ruler's bar 1 beat 1 is no longer the song start.** On the Waltz bar
   1 is at tick 5.9, so a new key, tempo or meter saved at the prefilled "1 /
   1" is stored `[1, 1.0125]` (tick 6), not `[1, 1]`. The key check then says
   the key does not cover the song (model/song.js:109 wants `start <= 0`), the
   first downbeat's notes played a hair early fall outside the key, and the
   tempo starts 6 ticks in. Fix: a typed start within half an own 16th of tick
   0 stores the song-start anchor. The same thing happens at every bar line (a
   key typed at ruler bar 9 misses bar 9's early downbeat note): readers that
   ask "which notes are in this span" need `noteEdgeTick`, as review A3 gave
   the bar sheets. Queue with step 5.

6. **Ask already sees one line in ruler bars.** ask/context.js:524 sends
   `keyLabelState().text`, which now prints key ranges through `shownBars`
   (ui/chrome.js:406). Until step 5 lands, every other bar number in the
   context is the file's, so on a capture with ranged keys the AI gets two
   frames in one message. No Normal-mode leak (this branch is Learning's), but
   it breaks "Ask moves as one piece". Give `keyLabelState` a grid argument and
   pass the file frame from Ask until 5a.

7. **A grid held past a ruler he can see change.** `S.edGrid` is right for
   byte safety, but the docked editor stays loaded across a Learning ↔ Normal
   switch or a re-found grid, and the fields are not refilled
   (`editorTrackEdited` returns when the span is unchanged,
   ui/note-editor.js:1247). He then reads "bar 9" off the new ruler, types it,
   and Save encodes it in the old frame. Fix: when `gridStamp(S.edGrid) !==
   gridStamp()`, refill a clean editor; for a dirty one, say so in the strip
   instead of saving in a frame that is no longer on screen. Same for the bar
   sheets' Go.

8. **The bar sheets hold the grid, the anchor movers do not.**
   model/selection.js:446 and 450 ask `ownBeatGrid()` live to choose exact or
   snapped. If the grid is gone by Go (review A4's case), the cut uses the held
   grid while every moved anchor is re-snapped to the file's 16ths. Pass the
   choice in from the caller.

9. **Other movers still re-snap an anchor typed on the ruler.** Step 3 makes
   anchors that are not on a file 16th normal on captures. A cancelled band
   edge drag "restores" through the snapping setters (input/gestures.js:1130–
   1131), so cancelling moves both ends to file 16ths (up to 60 ticks at ppq
   480) with nothing done by him; restore the saved `b1/q1/b2/q2/until`
   instead. Annotation paste (model/selection.js:256) and the move drag
   (gestures.js:800) snap too; those follow Q7 and can wait for the snapping
   work.

10. **Pickup length on an own beat.** The field counts own beats
    (ui/note-editor.js:1761) but `pickupCheck` rounds to a quarter of a FILE
    beat (model/rollnotes.js:1320). The Waltz is lucky (0.7493 → 0.75); a
    capture beating every 400 ticks stores 0.75 for a typed 1 (40 ticks short)
    and reopens as 0.9. Round in own beats, then convert.

### Checked and fine

- **Open → Save byte identity.** Untouched pairs copy `b1/q1`, `b2/q2`,
  `until`, the loop's stored text and `pickup` verbatim; a refused Save puts
  the retired entry back (ui/note-editor.js:1089). A legacy whole-bar chord
  (`to: [4]`) is no longer rewritten with an explicit beat. The docked follow
  refill resets `S.edPre` with the fields (1251), so a band edge drag is not
  mistaken for typing.
- **The "older bug" change is safe.** model/selection.js:470/473 now test
  `n.b2`, the same test as `hasEnd` (model/grid.js:292) and as closeGap (533).
  The parser derives `b2` for an `until` without `to` (model/rollnotes.js:281),
  so no real end is skipped. Only made-up ends stop being written. It changes
  every song and has no test off a capture: add one (4/4 scratch, text note at
  bar 6, insert a bar at 3 → the entry has no `to`).
- **Normal mode → files and AI.** Steps 1–4 store only ticks re-expressed in
  the file's frame; no count, meter or mode is written. `ownBeatGridFor`
  defaults to Learning. For step 7: on the open song it returns null while a
  custom grid is on (model/grid.js:188 → `S.gridDiv`), so `.notes.txt` bytes
  would depend on a device-local toggle; files must ignore it. `S._ownBeatDocs`
  keeps every parsed song it sees; clear it when Publish all ends.
- **Nearest-16th membership.** `noteEdgeTick` and `noteShownBar` agree at the
  half-16th boundary; `ownLoopTarget` rounds down and never lands after the
  downbeat's note.
- **Edge cases.** No own grid: every changed function falls through to the old
  expression (the insert delta is the same rounding as before). Tempo change:
  no grid, file frame (tested). Pickup: `anchorFromTick` returns bar 0;
  `shownFirstBar` gates it. A deleted note: `noteCount` counts deleted notes
  too, so Delete bars does not re-find the grid mid-shift.
- **Tolerances.** `sameSpot` and `sameChordSpan` (model/rollnotes.js:238, 243)
  match within a tenth of an own 16th (9 ticks on the Waltz) and only when a
  grid exists; that is the readout's own tolerance, so two anchors it merges
  already read as the same place.
- **Module rules.** New state is on `S` (state.js:44–47), no top-level `let`,
  names unique, split check clean.

### Review fixes (2026-12-04)

Fixed with a failing-first vm test each (tests/own-beat.test.mjs "own beat review …"):
must-fix 1 (the end check runs after both pairs resolve, kept or typed), must-fix 2
(`startKept && ed.chopdir`), should-fix 3 (`shownBars` uses the end only when
`hasEnd`; the subtitle test is anchored), 6 (`keyLabelState(g)`, Ask passes null),
9 (cancel restores the stored `b1/q1/b2/q2/until`), and the insert-no-`to` test from
"Checked and fine". Left: 4 and 8 (before step 5b; captures are locked), 5 and 7
(with step 5), 10 (pickupCheck rounding in own beats, with step 5).

## Step 5 (Ask) — build notes (2026-12-04)

- Boundary: model/grid.js `ask*` functions over `askGrid()` = `S.askGrid` (held per `askAct` call by `askHoldGrid`) else `learningGrid()`; no grid → exactly the old file-frame value. Normal mode's AI sees the Learning ruler (A1: no leak); picked, queued as a question in open-items.
- Context: positions/lines via `askPosText`, note rows `askEdge`/`askBeatIn`, durations in own beats, tempo `askBpm`, a `ruler: … (frame <id>)` line (A4/B13 partial). notesTxtForDoc gets an own-beat branch on the Learning grid (declared ts).
- Writes: add/edit annotations go typed → tick → `askAnchorSpan` (start through `typedAnchorFromTick`, C5); an edge the AI does not name keeps its stored bytes; find by tick within g.beat/4; loop targets via `ownLoopTarget`. Insert/copy/delete bars pass `{exact, line}` (C4/C8). Hand-written `(bar-1)*barTicks()` sites (until, edit_notes, copy annotations) ignored a pickup — fixed by `askAt`.
- C7: `edRulerMoved`/`editorRulerFollow` (note-editor.js), `barSheetRulerMoved` (sheets.js).
- Not converted: ✦ Annotate held in the file frame (`askInFileFrame`); generators route bars through the boundary but the A8 warp waits (captures are locked).
- Guard: tests/own-beat.test.mjs scans src/ask for raw bar maths.

## Code review: step 5 (2026-12-04)

Commit c4ee8d23. Read against the plan, its review and the step 1–4 review;
`node tools/run-tests.mjs own-beat` 27/27. Findings are from reading the code
(no new test was written, nothing was tried in a browser); each names the test
that would prove it.

Verdict: **sound for bars and beats, three must-fixes where a value is still in
the file's units.** Positions convert once, through one boundary, on the
Learning grid; nothing from Normal mode reaches the AI context or a file; songs
with no own grid get the old values. What is left half-converted is three
annotation kinds whose VALUE (not anchor) is a file-frame number: tempo, pickup
and chop. All three are reachable today, because annotations are editable on a
locked capture.

### Must fix

1. **A tempo annotation is read and written in the file's bpm while the header
   is in the music's.** ask/context.js:552 scales the header (`askBpm`, Waltz:
   about 150 for a file 112). The annotation list still prints the stored
   `tempo: 112` (ask/tools.js:185 and `askShownJSON`, 199–206, convert only
   at/to/until/loop), and add/edit write the AI's number straight into the
   directive (ask/tools.js:575, 659), which playback reads as file quarters
   (model/rollnotes.js:1070). "Slow it to 140" from a context that says 150
   stores 140 file bpm: it gets faster. `askBpm` is imported in tools.js and
   never used. Fix: a tempo's value goes through the same factor both ways
   (shown = stored × beatTicks / g.beat, stored = typed × g.beat / beatTicks),
   unchanged text kept verbatim as the loop target is. Note the app's own
   tempo field and LCD stay in file bpm, so the AI's number will differ from
   his screen: say that in the `ruler:` line or scale those too (step 6
   question). Test: on the Waltz, add tempo with the header's number → the
   stored `tempodir` equals the file's.

2. **Pickup: written in own beats, read back in file beats; review item 10 was
   dropped.** `askAddPickup` converts typed beats to file beats
   (ask/tools.js:620–621), but the context prints `pickupBeats()`
   (ask/context.js:555, file beats), the annotation list prints the stored
   `pickup: 0.75`, and the reply says "bar 1 now starts 0.75 beats in"
   (tools.js:634) for a typed 1. `pickupCheck` still rounds to a quarter of a
   FILE beat and tests "less than a bar" against the file's bar
   (model/rollnotes.js:1317–1322): on the Waltz the AI can declare 5 own beats
   (bar 1 then starts more than a ruler bar in, so music sits before bar 0),
   and on a capture whose beat is longer than the file's a legal 3.5-beat
   pickup is refused. The stored value is usually harmless because the grid
   snaps the origin to the nearest own beat (model/grid.js:166); the numbers
   the AI reads are wrong. The step 1–4 fix list promised this "with step 5"
   and the build notes do not mention it. Fix: one own-beat pickup length
   (read and write), `pickupCheck` given the grid. Test: Waltz, pickup text
   "1" → context, list and reply all say 1; 5 is refused.

3. **A chop added by the AI on an own grid lands in the wrong place.**
   ask/tools.js:581 skips the conversion for `kind === "chop"`, so the ruler's
   bar.beat is parsed as a raw file anchor (ruler bar 9 on the Waltz is tick
   11515; raw `[9.1]` is 15360). The editor does ruler → tick → raw (review
   must-fix 2). `askFindAnnotation` then cannot find a chop by bar and beat
   (tools.js:232 excludes `chopdir`), only by id. Fix: the editor's conversion
   (tick + `S.chopS`), and match chops by their shown tick. Test: Waltz, chop
   start at ruler 3.1 → the cut is at `shownToTick(3)`.

### Should fix

4. **Normal mode's AI on the Learning ruler (the builder's pick).** Safe, and
   disclosed in help and open-items. It is not needed for safety: bridge
   sessions are already split by mode (`askSessionName`, ask/bridge.js:162),
   stored turns are filtered by mode (`askBuildMessages`, ask/context.js:493),
   and Ask writes anchors in the file's frame whatever grid it counted in. So
   following Normal's ruler in Normal mode would leak nothing. What the pick
   costs a Normal user on a capture whose found count is not 4 (the Waltz):
   "go to bar 9" lands on a different bar than his ruler's 9; the reply and
   the ☰ Notes list name different bars for the same annotation; the context
   line "ruler: the music's own beat … counts it" (context.js:554) is untrue;
   "new status lines" (context.js:412) carry the app's Normal-ruler bars into
   the same message as Learning-ruler bars; "meter: 4/4" is told to an AI that
   Normal mode allows to name the meter. Recommendation: keep the pick for
   this push (Josh's devices are Learning), then give Normal mode
   `ownBeatGrid("normal")` for the live context and actions, files and
   `notesTxtForDoc` staying on Learning. Until then the Normal `ruler:` line
   should say the count is his declared one, else four, and may differ from
   the bars drawn.

5. **The guard test is real but narrow.** It bans the nine file-frame names
   and catches a new `barStartTick` in src/ask. It does not catch what let
   finding 2 through: `pickupBeats()` (context.js:552, 555). Nor: a `shown*()`
   or `ownBeatGrid()` call with no grid argument (that would follow Normal's
   ruler, the leak the boundary exists to stop); `S.song.ppq` maths
   (edit_notes shape points, tools.js:1277, are file quarters); raw
   `n.b1`/`n.until` prints. The `//` strip also drops code after a `//`
   inside a string. Add `pickupBeats`, `ownBeatGrid`, `\.ppq` and
   `shown\w+\(` (allow-list the calls that pass a grid).

6. **Bar 1 beat 1 is the song start for anchors only.** `typedAnchorFromTick`
   covers add/edit (tested). go_to, play and select at bar 1 land on tick 6 on
   the Waltz (`askActBarBeat`, ask/actions.js:525; select, 177), and at any
   bar they start on the line, after a downbeat note played a hair early.
   Whether playback or a cycle from there drops that note was not checked by
   ear; the ruler's own bar magnet has the same landing. If it does, play and
   select should start at `askEdge` (tick 0 for bar 1), the cursor staying on
   the line.

7. **Insert bars: an annotation typed ON the cut line may not slide.**
   model/selection.js:473 and 532 compare `n.start >= A` with A the rounded
   line. A typed anchor is stored at 4 decimals of a beat, so its tick is the
   whole tick ± 0.024: about half the time it is a hair under A and stays
   behind while its music moves (worked example, Waltz ruler bar 10: line
   12953, stored start 12952.992). The end test got half a tick of slack
   (475); the start needs the same. The C4 test only covers a band ENDING on
   the line. Not reachable today (the gate is `editableSong()`, captures are
   locked); fix with the generators' warp before an edited capture keeps its
   beat. Test: note at ruler bar 10, insert 2 bars at 10 → it reads bar 12.

8. **read_song and the notes export count bars their own way.**
   `notesTxtForDoc` always passes `ts`, so the open song never takes its own
   frame (model/grid.js:188): a declared pickup is ignored, and the bar count
   uses −0.05 where the context uses −1e-9 (tools.js:361 against
   grid.js:415), so the two can disagree by a bar. session/export-score.js:145
   calls it with a subset of tracks: the beat is re-found on the subset, so a
   parts export can count different bars than the song, or the file's when
   the subset has under 24 notes. Help says exports are still on the file's
   bars; this one is not. Pass the song's grid in.

### Notes

- **No own grid:** every changed call falls through to the old expression,
  with two differences. The hand-written `(bar − 1) * barTicks()` sites now
  count a pickup (a fix, in the CHANGELOG). `askDrummerRange`
  (ask/tools.js:962) pulls a section's end back half a 16th on file-frame
  songs too; `askLastBar` (context.js:128) does it only with a grid. Use that.
- **Held grid:** `askHoldGrid` is released in a `finally`, open_song is always
  the last action (actions.js:484), so a held grid never crosses songs.
  `gridStamp(null)` reads the live file frame on both sides, so the editor and
  bar sheets never refuse on an ordinary song.
- **Editor refill (C7):** a clean editor refills on a mode switch; a typed one
  refuses once. After the refusal the untouched pair still shows the old
  ruler's numbers; it keeps its stored bytes, so nothing wrong is saved.
- **Learning rules:** no found meter, count or key in the context, the frame
  id (a hash), `notesTxtForDocOwn` or any reply. "meter: 4/4" is the declared
  or default count as before.
- **Lengths:** note durations, write_notes lengths and edit_notes move are in
  own beats. `loopSeamSpans` still snaps its spans to file 16ths
  (audio/transport.js:91). `seamParsePos` (audio/seam.js:59) floors
  `barLen / beat`; with a 3-count grid that quotient can come out a hair
  under 3 and refuse beat 3. Add an epsilon.
- **Generators:** on an own grid they would erase the ruler's bars and write
  on the file's (queued, unreachable while captures are locked).
- Stale: `jumpBarCap`'s comment (input/gestures.js:555) still says "the
  file's bars".

### Step 5 review fixes (2026-12-04)

Failing-first vm tests in tests/own-beat.test.mjs ("own beat step 5 review …"):
must-fix 1 (tempo values through `askBpmShown`/`askFileBpm` both ways; an unchanged
one keeps its stored text; replies via `askReplyText`), 2 (`pickupCheck(P, g)` counts,
snaps and limits in the grid's beats and returns file beats; `applyPickupLen` never
re-snaps; context/list/reply/Go-to-bar read `shownPickupBeats`; the editor's kept
length is copied verbatim — this closes item 10), 3 (`chopAnchorAt`/`chopShownTick`:
Ask's chop goes ruler → tick + `S.chopS` → raw, listed and found at its shown tick).
Should-fix 5 (guard: strings-aware comment strip, `pickupBeats`, `ownBeatGrid`,
`learningGrid`, `.ppq` with an allow-list, `shown*()` without its grid argument;
edit_notes shape points now in own beats), 6 (`askLandTick`: bar 1 beat 1 = tick 0
for go_to/play/select), 8 (`askReadSongText` passes the Ask grid for the open song;
`exportNotesGrid` = the whole song's Learning grid with declared meter and pickup,
ignoring the custom grid; bar count epsilon 1e-9 as the context). Left: 4 (Normal
pin, kept by the reviewer's recommendation), 7 (insert-start slack, with the A8
warp), the Notes (seamParsePos epsilon, askDrummerRange, stale comment).

## Step 6 (score + exports) — build notes (2026-12-04)

- `buildScoreModelFor(trackSet, g)` works in notation ticks v = vT + (t − origin)·qv/g.beat (qv = ppq·4/ts[1]); the view passes the ruler's grid (`ownBeatGrid()`), files pass `filesGrid()` (Learning, declared meter + pickup, never the custom grid). Measure 0 only when tick 0 is half a 16th or more before bar 1. Pieces keep v in `start` (exports read it), `tickOf(v)` gives the file tick for geo, timeMap and taps; `mStart/mLen/mIndex` are file ticks on the ruler's lines. New fields: `vbt`, `vT`, `ts`, `first`, `beatT`, `stamp`.
- `scoreModelStale()` rebuilds the view when the ruler changes (mode switch, re-found beat, declared meter).
- scoreTap/scoreErase used `mi · m.bt` — wrong with a pickup too (pre-existing); now `scoreMeasureAtX` → `mIndex`.
- MusicXML/tab: `bt = vbt`, `pickup = vT`, `ts = model.ts`, keys at `tickOf(v)`, tempos moved to v and scaled (`exportBpm`). Printed pages (Export score) use the same Learning model. MIDI export keeps the file's own ticks (the plan's §3 lists score, MusicXML, tab, print only).

## Step 7 (query tools + .notes.txt) — build notes (2026-12-04)

- `notesTxtForDocOwn` moved to model/rollnotes.js (one writer for read_song, the notes export, Publish's `.notes.txt` and tools/dump_notes.mjs); a second header line "# bars count the ruler: … N beats a bar (the declared count, else four)". `notesTxtFor` takes it on `ownBeatGridFor(doc, key, {ts, pickup, mode: "learning"})` — never `appMode()`, never `S.gridDiv`; a chop adds one header line.
- tools/query-lib.mjs: `doc.grid` = the Learning grid (album.json's nsf block set only for that question); `parseBQ`/`fmtBQ` count the ruler (fmtBQ with the readouts' tenth-of-a-16th tolerance), `parseEdge`/`atEnd` give notes' span edges (nearest own 16th), `lenQ` lengths in own beats, `frameLine` the header. at/span/pitch-census/song-diff/annotations/loop-targets print the header and use these; annotations' `to` on a grid = the start of the last beat covered. No grid: byte for byte as before.

## Tempo on screen + leftovers (2026-12-04)

- Picked for step 5 review 1's question: the screen follows the AI. `shownBpm` / `fileBpmFromShown` (model/grid.js; `askBpm`/`askFileBpm` now wrap them) scale the LCD, the song's bpm label and the tempo field on an own grid (the view's grid; the editor's held `S.edGrid`); the field is a dirty field (`edReadPairs().t`): untouched keeps the stored text. Ask's ruler line no longer warns of two numbers.
- Review 7: `openGapShift`/`closeGap` give an anchor half a tick of start slack on the exact (own-grid) path. `seamParsePos`: `floor(barTicks / beatTicks + 1e-9)`.

## Code review: steps 6–7 (2026-12-04)

Commits 71d50cbc (score view + exports), 6d009d26 (.notes.txt, query tools,
dump_notes), fa3ca505 (tempo on screen), c415677f (cut-line slack, seam
epsilon). Read against the plan and its three reviews; `node tools/run-tests.mjs
own-beat` 41/41; `tools/span.mjs` run once on the Waltz (header line, ruler
bars, no meter). Findings are from reading the code (no new test written,
nothing tried in a browser); each names the test that would prove it.

Verdict: **sound; one small must-fix, on songs with no own grid.** Stored data
is untouched, every written file and the query tools sit on the Learning grid
in both modes, nothing found (count, meter, key) reaches a file or a Learning
screen, and the MIDI pick is right.

### Must fix

1. **The tempo field now rounds a stored tempo on every song, not only on an
   own grid.** ui/note-editor.js:653–654 prefills
   `Math.round(shownBpm(note.tempodir …))`; before fa3ca505 an existing entry
   showed `String(note.tempodir)`. A stored `tempo: 112.5` (the editor always
   allowed fractions; Ask writes 2 decimals) now opens as 113 on a composition.
   The bytes are safe (untouched = kept, 1722), but the field shows a number
   that is not the stored one, and typing 113 "to match" keeps 112.5. This is
   the one place "no own grid = unchanged" does not hold. Fix: no grid →
   `String(note.tempodir)` as before; on a grid show 2 decimals trimmed rather
   than a whole number, so open → retype the same number is also a no-op.
   Test: scratch 4/4 song, `tempo: 112.5` → the field reads 112.5.

### Should fix

2. **A tempo entry's own text still shows the file's number.** The ☰ Notes
   list, band tooltip and undo label print `n.text` (ui/note-editor.js:962,
   ui/notes.js:154's rows): "tempo: 112" beside an LCD and an editor field
   that say 150 on the Waltz. Ask's list already converts (`askShownJSON`).
   Give the list a shown text for `tempodir` on an own grid, as `shownLoopText`
   does for loops.

3. **Normal mode with a found count over 8: the screen's bpm and Ask's differ.**
   `shownBpm` takes the live grid (model/grid.js:394): in Normal with no
   declared meter and a found x/8, `g.beat` is the eighth, so the LCD, bpm label
   and tempo field read twice what Ask (Learning grid, quarter) and the exports
   say. ask/context.js:554 now tells the AI "the app's tempo readout and tempo
   field show the same bpm". True on the Waltz (3/4), untrue there. Either
   count the screen's bpm in quarters of the music always (`found.quarter`), or
   drop the claim from the Normal context. Test: a 6/8 capture in Normal,
   LCD = `askBpmShown`.

4. **`.notes.txt` of a song that is not open ignores its pickup.**
   model/rollnotes.js:867 passes `pickup: 0` unless the song is the open one,
   and its meter only from this device's stash (`declaredTsForKey`). The folder
   write (model/versions.js:495) and Publish all then count a capture with a
   declared pickup from another bar 1 than the same song opened, and than
   tools/dump_notes.mjs (which reads the sidecar's pickup): three writers, two
   answers. Publish itself is not affected today (sync/publish.js:512 writes
   the dump for compositions only, which have no own grid). Fix: read the
   pickup from the notes the caller already holds (`declaredPickupOf`), as
   dump_notes does. `S._ownBeatDocs` is still never cleared (step 1–4 review).

5. **The tools' JSON has no frame marker in three of six, and the unit label
   is wrong in text.** `--json` from annotations.mjs, pitch-census.mjs and
   song-diff.mjs carries no `frame: "ruler"` (at, span, loop-targets do), and
   `frameLine` is text-only. Text output still prints lengths as `1.026q` and
   the JSON field is `durQ` / `quarters` while the value is the ruler's beats
   (tools/span.mjs:20, pitch-census.mjs:21). song-diff takes one header for
   two songs whose grids can differ (an edit that re-finds the beat renumbers
   one side). annotations.mjs:34 prints `to` as the start of the last beat
   covered on a grid, and `b2.q2` (whole bar → ".1") off one. Put `frame` in
   `outJson` for every tool, print `b` not `q` on a grid, and say the `to`
   rule in WEB-SESSION.md.

6. **A note between a tenth and a half of a 16th early reads two ways.**
   `.notes.txt` rows put it in the next bar at beat 0.9x
   (model/rollnotes.js:836–839); `fmtBQ` (tools/query-lib.mjs:134–140) and
   `askPos` put it in the previous bar at beat 4.9x. Both are honest, but the
   same note has two addresses in one analysis session. Use the row's rule
   (bar of the nearest own 16th) in `fmtBQ`.

7. **Normal mode's exports count Learning's bars (the builder's pick).** Safe,
   and the same pick as Ask's in step 5. Cost to a Normal user: the screen
   shows the Waltz in 3-beat measures, the printed pages, MusicXML and tab of
   the same song come out in 4-beat measures with the time hidden (review B12
   asked for the grid's count in the file). Nothing leaks either way, since an
   export is a device file, not the repo. Keep for this push; when Normal's
   Ask follows Normal's ruler (step 5 review 4), give exports made in Normal
   the same. `.notes.txt` and the tools stay on Learning always.

8. **A declared count shorter than the music before bar 1.** The score has one
   measure 0 from tick 0 to bar 1 (render/score.js:112–114), the ruler draws
   bar 0, −1, … (`ownGridLines`). With a declared 2/4 on a capture whose found
   bar 1 is 2.5 beats in, measure 0 is longer than a bar and the MusicXML
   pickup measure overfills. Not reachable on the Waltz; cap measure 0 at one
   bar or cut it as the ruler does.

### Checked and fine

- **Stored data.** Nothing in the four commits writes an anchor or a note.
  Tempos: `S.song.tempos`, `tempodir` and playback stay in the file's quarters;
  an untouched tempo keeps `ed.text` and `ed.tempodir` (note-editor.js:1722–
  1725, `pre.t` is in `edReadPairs`); a typed one is `fileBpmFromShown` at 2
  decimals. Exports build scaled COPIES of the tempo map
  (session/export-score.js:119). The half-tick slack (model/selection.js:473,
  532) applies only on the exact path.
- **Files on the Learning grid.** `filesGrid()` (model/grid.js:187) forces
  mode "learning", his declared meter and pickup, and never passes `gridDiv`;
  MusicXML, tab, pages (score-print.js:179 and export-score.js:116) and the
  notes export all take it; `notesTxtFor` and query-lib/dump_notes build the
  same grid. Tests prove equal bytes Normal / Learning / custom grid.
- **No meter or key in Learning.** The score's time glyph is drawn only from
  `S.declaredTs` (render/score.js:334, 497); on an undeclared Waltz Learning
  shows 4-beat measures with no glyph, and MusicXML writes
  `<time print-object="no">` 4/4 (the default it wrote before). `m.ts` only
  sizes VexFlow's voices. Headers say "N beats a bar (the declared count, else
  four)" and state no key. The bpm shown is the beat the ruler already draws.
- **MIDI export keeps the file's ticks: right.** In a capture the ticks are
  the time; the exported .mid is the stored music and plays identically.
  Re-timing it would write different note data than the song holds and need
  the tempo map rescaled with it. If a DAW-ready copy is wanted, that is a
  separate "MIDI on the music's beat" option, not this default.
- **Score tap / erase.** `scoreMeasureAtX` (input/gestures.js:283) uses the
  model's `mIndex`/`mStart`, the same pair `drawScore`, the lasso and
  `scorePencilTick` use; the old `x / (bt·ppt)` was one measure off after any
  pickup, on every song. `geo.tick` and the time map are file ticks
  (`tickOf`), so the cursor and playhead stay in the roll's time.
- **The warp.** Starts and lengths are quantized in notation ticks, measures
  cut there, the layout in file ticks on the ruler's lines; a note a hair
  before its line lands in the line's measure (same rule as `noteEdgeTick`).
  `scoreModelStale` rebuilds once per ruler change; the stamp is stable, so no
  rebuild loop.
- **No own grid.** `buildScoreModelFor(…, null)` is the old body value for
  value (`vStart` = `mStart`, `tickOf` = identity, `ts` = `effTs()`);
  `exportBpm`, `shownBpm`, `fileBpmFromShown`, `parseBQ`/`fmtBQ`/`lenQ` return
  the old expression; FF1 tested. The one exception is must-fix 1.
- **WEB-SESSION.md** has the three lines for the tools (ruler bars, early
  notes, lengths, "never infer a meter"); tools/README.md is updated. Missing
  only what finding 5 names.
- No committed capture `.notes.txt` was regenerated here; any capture with an
  own grid that has one still counts the file's bars until
  `node tools/dump_notes.mjs` is run on its album (the Waltz has none).

## Code review: iPad steps 9–11 (2026-12-04)

night-roll-ipad commits b6b853f (step 9), 83ab603 (step 10), 4915ff8 (step 11),
read against this plan, its four reviews and the web through 2e5b9e0b. Paths are
night-roll-ipad's. The three commits are on `origin/master` only: the local
checkout's `master` is still at bea2137, so an install built from it does not
hold them.

How it was checked: read only, plus one scratch run. 4915ff8 was exported to a
scratch folder, `Sources/AnnotationEditing.swift` copied into the scratch
NightRollCore unchanged (only its `import NightRollCore` removed), and a scratch
XCTest drove `AnnotationEditing.save` on the Waltz fixture with the form's own
prefill (Learning grid, Normal grid, no grid; the builder's scratch notes plus
off-16th anchors, `until`, a 112.5 tempo, a layered chord, and the real FF2
`.rollnotes` fixture). The committed OwnBeat* Core tests pass there. Nothing
was run in the app (Q58). Findings marked "measured" come from that run; the
rest are from reading.

Verdict: **stored annotations are safe; four must-fixes, all in the annotation
form on a capture with its own beat.** An untouched Save gives back every
anchor, end, `until`, tempo and loop target exactly, with or without a grid
(measured). No Normal-mode count reaches a file, the AI or a Learning screen.
Core has no dependencies; KeyMeterCore is linked to the app target only. Songs
with no own grid are unchanged. What is wrong is the form's edges: three
places still hand it file-frame numbers that it now reads as ruler numbers.

### Must fix

1. **"+ New note" and All notes open the form on the wrong bar.**
   `Sources/FooterBar.swift:98–100` passes the FILE's bar under the playhead
   (`SongNotes.bar(atTick:plan:)`), `Sources/AllNotesSheet.swift:448–451`
   (`cursorBarBeat`) the file's bar and beat at the cursor. The form now reads
   `request.bar` on the ruler (`Sources/AnnotationEditorView.swift:82`, `frame`
   is the own frame). On the Waltz, playhead in file bar 9 (tick 15360): the
   note opens and saves at ruler bar 9 (tick 11515), almost three bars early,
   and the gap grows through the song. Fix: these callers pass a tick (or the
   ruler's bar from `player.shownGrid`), or the form treats `request.bar` as a
   file-frame position and converts. Test: file bar 9 → the saved anchor's tick
   is 15360.

2. **The form's bar and beat lists count the file's bars.**
   `AnnotationEditorView.swift:40` (`bars`), `:42` (`firstBar`), `:49`
   (`beatsPerBar`), used by `barOptions` / `beatOptions` (`:481–482`) and the
   loop row (`:562`), all read `editor.frame`. Measured on the fixture: 9 file
   bars, 12 ruler bars. So the last quarter of a capture cannot be picked, an
   entry there opens on a bar that is not in its own list, bar 0 is never
   offered, and in Normal mode the beat list offers 4 beats in 3-beat bars
   (review A5: "offers `g.beatsPerBar`, not `effTs()[0]`"). Fix: all three
   from the held `own` grid (`barsCount`, `firstBar`, `beatsPerBar`).

3. **Pickup on an own beat: prefilled in file beats, saved as own beats.**
   The prefill is file beats (`AnnotationEditorView.swift:110`, `:171`
   `pickupFromCursor(…, fileFrame)`; an existing one via
   `AnnotationEditing.swift:447`, and `showOnRuler` skips pickups at `:77`).
   Save reads the same field as own beats (`AnnotationEditing.swift:756–757`
   `filePickup`). Measured: cursor two own beats in (tick 725) → prefill 1.5 →
   stored `pickup: 1.1239` → bar 1 lands at tick 366, one beat early (wanted
   725). `pickupRefusal` (`:758`) still limits against the file's bar, and
   `pickupStartText` (`AnnotationEditorView.swift:44–48`) prints file numbers.
   The AI has the same split: it is told the length in file beats
   (`Sources/AI/NativeChatHost.swift:107`, `Sources/AI/AskAnnotations.swift:43`)
   and its typed length is taken as own beats
   (`Sources/AI/Tools/AnnotationTools.swift:304`); `shownPickup`
   (`OwnBeat.swift:215`) is never called. This is the web's step 5 must-fix 2.
   Fix: one unit. Either show and take own beats everywhere (`shownPickup` for
   the prefill, the context and the list; limit and snap in own beats), or keep
   file beats in the form and drop the conversion at `:757`.

4. **A chop's fields show the file's bar and are saved as a ruler bar.**
   `showOnRuler` skips chops (`AnnotationEditorView.swift:77`), so the field is
   the raw file position (`AnnotationEditing.swift:440–445`). Measured: an end
   chop at raw `[30,1]` shows "bar 30"; the ruler calls that place bar 39. A
   changed field is read on the ruler (`AnnotationEditing.swift:648`, `:732`),
   so nudging 30 to 31 moves the cut to ruler bar 31 (about file bar 23). Fix:
   show a chop at `raw − chopStart` on the ruler (web `chopShownTick`) and
   write it back the same way (`chopAnchorAt`, 4 decimals; `:751` still snaps
   the typed chop to a file 16th). The same line also passes the own frame's
   pickup into `AE.draft` with the file's bar and beat lengths (`:74`; the
   stack-over call at `:95` passes the file's): harmless once chops convert,
   but pass `fileFrame.pickupBeats` in both.

### Should fix

5. **Move the save into Core; it has no test where it lives.** It can move
   as it is: `AnnotationEditing.swift` uses only Foundation and Core types
   (`SongEditor`, `ChordSpelling`, `Rollnotes`, `BarFrame`), and it compiled
   and ran inside NightRollCore unchanged for this review. Move the file (make
   public what the app calls), and with it the two pieces that decide what is
   kept: `showOnRuler` (`AnnotationEditorView.swift:271–277`) and the keep
   flags, which exist twice and differ (`AnnotationEditorView.swift:259–264`;
   `AnnotationTools.swift:225–229`, which leaves out the pickup). One
   `keepFlags(draft:baseline:)` for both. Then commit the tests this review
   ran from scratch: every entry opened and saved untouched = the same list,
   in Learning, Normal and no grid; start moved with the end kept; plus one
   test per must-fix above.

6. **"Kept value" is one flag for three values.** `keepValue` wants the tempo,
   the loop target and the pickup all unchanged
   (`AnnotationEditorView.swift:262–263`). Tapping Tempo and back on a loop
   entry refills `draft.bpm` (`:167`), so the untouched loop target is
   re-encoded from its quarter-snapped fields. Measured: stored `loop: 2.1` →
   `loop: 1.4.94` (26 ticks earlier). The AI path does it more easily: it must
   resend the text, the row shows the target at 2 decimals (`2.2.32`), `fill`
   keeps 2.32 (`AnnotationTools.swift:146`) while the baseline is snapped to
   2.25, so a comment-only edit of a loop rewrites `2.1` as `1.4.99`. Fix: one
   flag per value, and compare the AI's text with the row text it was shown.

7. **The AI's loop target ignores the notes.** `AnnotationTools.apply`
   (`AnnotationTools.swift:221–230`) never sets `ctx.onsets` (only the form
   does, `AnnotationEditorView.swift:265`), so `loopTarget`
   (`OwnBeat.swift:202–209`) returns the line itself and playback can come back
   just after a downbeat note played a hair early (review B11).

8. **A position before the song's start lands in the wrong place.** Bar 0 is
   allowed whenever bar 1 is a tick or more in (`OwnBeat.swift:106`; the Waltz:
   5.9 ticks), and the AI's `add` accepts it (`AnnotationTools.swift:244`).
   The tick is negative, the file anchor is bar 0, and a list with no pickup
   reads bar 0 as bar 1. Measured: ruler bar 0 beat 1 → stored `[1, 2.0146]`,
   which reads "bar 1 beat 2e +35%". Fix: clamp the typed tick to 0 in
   `typedAnchor` (`OwnBeat.swift:233–235`); the form will need it once
   must-fix 2 offers bar 0.

9. **The AI's insert, delete and copy bars cut on the line, its reads on the
   edge.** `Sources/AI/Tools/AppActions+Edit.swift:584`, `:597`, `:607–608`:
   the rounding is right (one `round(count × barLen)`, the start a whole
   tick, review B14), but the cut is `frame.barStart`, while `read_bars` and
   `write_notes` use `g.edge` (the line pulled back half a 16th, review A3).
   Deleting ruler bar 9 would leave its early downbeat and take bar 10's; a
   section ending on the line needs the web's `{exact, line}` rule (web review
   1–4 finding 4). Not reachable today: `writable()` refuses a capture and an
   edited copy is not a capture, so it has no own grid. Fix with item 10.

10. **The bar sheets still count the file's bars.**
    `Sources/EditSheets.swift:281–283`, `:307–313` (Insert), `:323`, `:340–343`
    (Delete) use `editor.frame`, `barTicks`, `beatTicks`. Also unreachable today
    (`EditSheets.open`, `:36–44`, refuses a locked song). Plan §7 lists them for
    step 10; they were left out without a note. Queue in open-items with item
    9: both matter the day an edited capture keeps its beat.

11. **Printed pages with a TAB staff: the frets land in the wrong place.**
    `Sources/ScorePDF.swift:169` looks up `ev.start` (now notation ticks)
    in anchors that are now file ticks (`ScoreEngraver.swift:242`, `:245`).
    On an own grid nothing matches and `e.x(atTick:)` gets a tick far outside
    the measure. One line: `layout.model.tickOf(ev.start)`. `TabWriter.swift:101`
    assumes measure `mi` starts at `mi × barTicks`, wrong when the model has a
    measure 0 (bar 1 half a 16th or more in; older than this work for a
    declared pickup).

12. **Nothing refills or refuses when the ruler changes under an open form.**
    The form holds its grid for life (`AnnotationEditorView.swift:18`), which
    keeps the bytes safe, but a docked form stays open across a Learning ↔
    Normal switch: it shows the old ruler's numbers, and a typed "bar 9" is
    encoded in the old frame (web review 1–4 finding 7, fixed there in step
    5). Compare `own?.stamp` with `player.shownGrid?.stamp` at Save: refill a
    clean form, refuse a typed one once.

13. **The AI finds an annotation only within a tenth of a 16th.**
    `AskAnnotations.swift:142–145` uses `sameSpot` (9 ticks on the Waltz); the
    web matches within a quarter of an own beat. "The chord at bar 6 beat 2"
    for one at 2.04 is not found. Take the nearest within a quarter beat.

14. **Dragging a selection along the ruler still pulls to the file's bars.**
    `RulerSpan.slide` has no `own` (`RulerSpan.swift:88–94`; callers
    `RollRulerGestures.swift:57`, `TracksView.swift:825`, `ScoreRuler.swift:126`),
    while drag, stretch and tap got it. The score's call also mixes the own bar
    length with the file's pickup.

15. **The finder's parity with the web has no committed test.** The Core tests
    are fed the Waltz's found numbers by hand (`OwnBeatTests.swift:9`); "agrees
    with the JS on all 23 FF2 captures" is a scratch run in a commit message.
    Core cannot hold the test (no dependency), so put the golden in
    night-roll-ear: `KeyMeter.detect` on the Waltz's notes → 359.6497 / 5.906.

### Checked and fine

- **Untouched Save (measured).** With the three keep flags on, every entry
  came back equal in Learning, Normal and no grid: `[3, 2.3333]` with `to` and
  `until`, `[6, 1.3371]` through `[8]`, `[10, 3.123456]`, tempo 112.5, the
  layered chord, loop `2.1.5` with its note, and the real FF2 file. Moving
  only the start keeps the end's bytes and is refused if it passes the end
  (`AnnotationEditing.swift:657`). Without a grid the rule also stops the old
  re-rounding of an off-16th anchor and of a fractional tempo (the field is a
  whole number). Two things an untouched Save still changes are older than
  this work and the same with no grid: a key written as `G minor` is rewritten
  in the app's spelling (`:695`), and an entry's `ai` stamp is dropped (the
  entry is rebuilt, only `extra` and `layer` are carried, `:789–794`). Decide
  both when the save moves to Core.
- **Learning grid for files and the AI.** `SongPlan.learningGrid`
  (`OwnBeat.swift:140`) is what `AppTools.Grid` (`AppTools.swift:252`), the
  context (`NativeChatHost.swift:88`, `:103`), `.notes.txt`
  (`AppNotesText.swift:16`), read_bars (`:124`), the annotation tools
  (`AnnotationTools.swift:103`), printed pages (`ScorePDF.swift:59`) and
  MusicXML / tab (`ExportFiles.swift:55`) use, whatever the mode and whatever
  the custom grid. The found count lives only in `OwnBeatFound.meter`, read
  only by `ownGrid(learning: false)` (`OwnBeat.swift:42`); the finder's key
  answers are never read (`OwnBeatFinder.swift:13–14`). Learning's meter cell
  stays his declared count or `4/4?` (`TransportReadout.swift:76`), headers
  say "the declared count, else four", the score's time glyph needs a declared
  meter (`ScoreEngraver.swift:105`). The AI stays on Learning's ruler in
  Normal mode too: the web's pick, same cost (web step 5 review 4).
- **Parity with the web's numbers.** `OwnBeatGrid.from`, `lines`, `posParts` /
  `count`, `bar(atTick:)`, `barStart`, `barsCount`, `firstBar`, `bq`, `tick`,
  `noteEdgeTick`, `noteBar`, `stamp`, `anchorText`, `bars`, `loopBQ`,
  `loopTarget`, `shownBpm` / `fileBpm`, `sameSpot`, `anchorFromTick`,
  `typedAnchor`, `setEndExact`, `Grid.posText` / `land`, `ActNotes.beatIn`
  match model/grid.js line for line (same epsilons, JS rounding). Differences:
  items 3, 4, 13 above; the AI keeps the ruler when a custom grid is on (the
  web's Ask drops to the file's frame there); Go to bar counts to the last
  note (`TransportReadout.swift:188`) while the AI's bar count runs to the
  song end rounded up to a FILE bar (`AppTools.swift:257`), so the two can
  differ by one bar on a capture.
- **Dependencies.** `Packages/NightRollCore/Package.swift` declares none;
  `project.yml:40–41` adds `KeyMeterCore` to the app target only (the unit-test
  bundle links NightRollCore alone); the one import is
  `Sources/OwnBeatFinder.swift:3`. The finder is called with no declared meter.
- **No own grid.** Every `own:` parameter defaults to nil and falls through to
  the old expression: `RulerSpan.snap` / `cursorSnap` (tested), the LCD, Go to
  bar, the notes strip, `AllNotes.posAnchorText` / `bodyText`, `Grid`,
  `ScoreModel` (`lineOff` 0, `vOf` identity, tested). The one behaviour that
  changes on every song is the keep rule, which only stops rewrites.
- **Score.** Events in notation ticks, geometry in file ticks on the ruler's
  lines; `ScoreHit` and the engraver's anchors go through `tickOf`; MusicXML
  finds keys and tempos in file ticks and prints the music's bpm; the cache
  rebuilds on the grid's stamp. A count shorter than the music before bar 1
  gives an overlong measure 0, as on the web (step 6–7 review 8).
## Web leftovers — build notes (2026-12-04)

Failing-first vm tests in tests/own-beat.test.mjs ("own beat leftover …").
- ✦ Annotate: `askInFileFrame` → `askWithGrid(g, fn)`; one run holds `askGrid()` (Learning's ruler) across its awaits for bar costs, requests, overlaps and the write. His annotations are listed (`annotateNoteHead`) and clash-checked (`annotateNoteSpanQ`) in the ruler's beats; estimates are written through `askAnchorSpan`; a re-run's "same span" matches by tick within g.beat/4. `factsDocFromState(g)` moves every tick so the facts' bar k is the ruler's. Still gated to Normal mode (Learning never reaches it). No grid: byte for byte as before (tested).
- Generators (review A8): `genOnGrid` (gen/drummer.js), entered from `drGenerate`/`bsGenerate` when opts carry `grid` (Ask's actions pass it via `askGenGrid`; the sheets do not). Picked over "generate, then warp the output" alone: the generators also READ the music (bass-following kicks, chord timeline, breaks), so the whole song is moved onto the frame `ownToFileFrame` for the one call, and the take comes back through `ownFromFileFrame`. `S.genFrame` stops `saveEdits`/`saveDraft` mid-call. Write part already wrote in ruler bars (`askAt`); its take is now read on the request's grid (`win.g`).
- `askDrummerRange` uses `askLastBar` (pull-back only on an own grid); `jumpBarCap`'s comment; Publish all clears `S._ownBeatDocs` in a `finally`.
- Item 6 (Normal-mode exports on Normal's ruler): not done — the steps 6–7 review item 7 keeps Learning's bars until Normal's Ask follows Normal's ruler (step 5 review 4, still the open pick).
