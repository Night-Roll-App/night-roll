# Layered chords — two chord bands over the same span (#1159–#1162)

Status: plan (design advisor, 2026-11-27). No code in this document.

## 0. What Josh asked, and what he then pulled back

Studying SNES FF IV "Fight 1" (#1159) he saw "chords within chords" — a
texture the three-voice NES songs never had — and noted the annotation
system "only allows for…" one chord per span. The song chat had given him
three readings (extended chord · pedal point · polychord); in #1162 he
pulled back: "let's not go overboard. Let's make sure it's useful before we
put it in."

So the scope is the smallest thing that lets him write **two chords over
the same span without the second one replacing the first** — e.g. a chord
over a held bass. Everything about *naming* the reading (pedal marks,
polychord symbols, Roman-numeral rules for stacks) is **later, only if he
finds he needs it** (§9).

Learning mode is the law throughout: the app never decides which reading a
spot is, never detects a layer, never names the chord. He writes both
bands; the app only stops throwing one away.

## 1. What already works today (verified in the code, keep it)

- **Nested spans stack.** `finalizeNotes` (src/session/song.js
  `depthWithin(chGroup)`) gives a chord band one row per chord that
  *strictly* contains it; the native twin is `RulerStrip.depths`
  (Packages/NightRollCore, RollModel.swift L169). So a long bass band
  `[5.1-6.4] C` with shorter `[5.1-5.2] F`, `[5.3-5.4] G` inside it already
  draws as two rows and nothing is superseded — `dropSupersededBy`
  (src/model/rollnotes.js L616) only matches an **identical** span. That is
  the pedal-point case, writable today; it just isn't said anywhere.
- **The one gap: identical spans.** Two chords with the same `at`/`to`:
  the second REPLACES the first (web `dropSupersededBy`, native
  AnnotationEditing.swift L618 `sameSpan`, AnnotationClipboard L98,
  Estimate.swift L183), and had it not, `depthWithin` would give both depth
  0 and draw them on top of each other (the 2026-08-26 "something feels
  wrong" bug the rule was added for). The Ask prompt repeats the rule
  ("never let two chord annotations overlap", #1124, src/ask/context.js
  L94).
- Crossing spans (partial overlap, neither contains the other) also draw
  on one row. Not "chords within chords"; out of scope (Q6).

## 2. Data model — one optional field

A chord entry gains **`"layer": <int ≥ 1>`**, written only when present.
Absent = layer 0 = every chord that exists today. No other type gets it.

```json
{"at":[5,1],"to":[5,4],"type":"chord","chord":"C"},
{"at":[5,1],"to":[5,4],"type":"chord","chord":"F#dim","layer":1,"roman":"#iv°"}
```

- In memory `n.layer` (0 when absent). It rides with `roman`/`no5` —
  put it in `chordExtrasFrom` (rollnotes.js L167) so `jsonToRawNote` reads
  it and `noteToJSON` writes it with no new plumbing; add `"layer"` to
  `ROLLNOTES_FIELDS` (L149) so it is a known field, not `extra`. Every
  place that lists `roman`/`no5` by name gets `layer` beside them:
  `saveLocalNotes` (src/model/edits.js L93 — the device's unsynced
  annotation copy, which IS annotation state, not new localStorage state),
  the rename seed (src/session/files.js L403), `askChordExtrasText`/
  `askChordExtrasArgs` (src/ask/tools.js L219–228). Native: `Annotation.layer`
  (Rollnotes.swift L32 beside `roman`/`no5`), `knownFields` (L169), reader
  (L205) and writer.
- **Supersede rule** (the whole behavioural change): a new chord replaces an
  existing one only when span AND layer match. `dropSupersededBy`:
  `sameSpan(n) && (n.layer||0) === (fresh.layer||0)`. Same in
  AnnotationEditing.swift L620, AnnotationClipboard.swift L98,
  Estimate.swift L183. Re-labelling a bar (tap the band, change the symbol,
  Save) still replaces, because an edit keeps its layer.
- **Layer assignment is automatic**, never typed: the editor's
  "Another chord here" (§4) and Ask's `stack: true` (§6) set
  `layer = 1 + max(layer of chords with the identical span)`. Editing keeps
  the original's layer. Deleting a layer never renumbers the others (rows
  are computed from the layers present, §3, so a lone layer-1 chord sits in
  row 0 — the number is an identity, not a position).
- A chord's `roman`, `no5`, `note`, `topic` are its own, per layer, nothing
  new. Each layer may carry its own numeral; what a stack's numerals
  *mean* together is his business (and §9).

### 2.1 Version and the lock (binding: old builds must not corrupt)

An old build (web MAX_VERSION 2, native `maxVersion = 2`) reading a file
with `layer` keeps the field on `n.extra` and writes it back — the file
survives a publish of some *other* edit. But an old build editing **one of
the two same-span chords** runs its own `dropSupersededBy` and silently
deletes the sibling, and it draws both on one row meanwhile. That is the
corruption the version guard exists for.

**Default: the writer emits `version: 3` only for a file that contains at
least one `layer`; otherwise it keeps writing `version: 2` byte-for-byte.**
Readers accept ≤ 3 (`ROLLNOTES_MAX_VERSION = 3`, native `maxVersion = 3`).
An old build opening a layered song sees `ROLLNOTES_LOCK_MSG` ("written by
a newer Night Roll — update the app") and refuses every write (Publish,
editor Save/Delete, Ask, paste, chord tool — all already gated on
`rollnotesReadOnly`; native `annotationsLocked`, EditorModel.swift L35);
it still displays. Every un-layered song is untouched: no file changes
version until he stacks a chord in it. v3 = v2 + `layer`; nothing else.
Both writers must agree (tools/rollnotes-golden.mjs parity): the version is
a pure function of the notes list. docs/annotations-v2.md gets a "v3"
section and docs/annotations-v2.schema.json the field.

## 3. Ruler — how layers show

- **Rows.** Chord rows are computed **per layer group, in layer order**:
  `chRows = Σ_layer depthWithin(chords of that layer)`, layer 0's rows
  first, then layer 1's below, and so on — exactly the "own rows, never
  interleaved" discipline sections-vs-chords and the Analyze layer already
  follow (song.js L229–262; native RollModel.swift L61/L126, `RulerStrip.
  depths` called once per layer and offset). Nested chords within one layer
  keep stacking by containment as today. A song with no layered chord draws
  exactly as it does now — zero rows added.
- **Colour, text, taps: unchanged.** Band colour is still
  `S.sectionColors[n.text]` (by label), text is `chordBandText` (symbol ·
  roman · no5 · ✱). The row IS the layer mark — no badge, no outline, no
  number (Q5). A tap/double-tap on a band already resolves by `n.lane`
  (src/input/gestures.js L894, L1197), so a stacked band is unambiguous to
  hit, load and drag-resize.
- **Narrow screens.** One `LANE_H` (15 px) more ruler per extra layer, only
  on songs that have one; Listener mode folds chord rows entirely
  (unchanged). The section depth cap (`secDepthCap`) is sections-only today;
  don't extend it in phase 1 (Q6-adjacent: later if a stack ever gets tall).
- Lasso/⧉/✂ of bands use `n.lane` too (`annoInLassoImpl`) — stacked bands
  copy and paste like any band; paste supersedes by span+layer (§2).

## 4. Editor — docked window, few taps

Today, when the ruler selection exactly matches one chord, the docked
window loads it for editing (`editorSelTarget`, src/ui/note-editor.js
L1046); with several hits it says "N chords in this span — tap one in the
ruler to edit it" and offers **New chord here** (L1176, note the comment
"R3: never automatic — saving it makes overlapping bands").

Phase 1 adds **one button**, `＋ Another chord here`, shown in the follow
box in two states:

1. **editing a chord** whose span equals the ruler selection (the common
   case: he drags bar 5, the window loads "C"); tap → the window switches to
   a fresh chord on the SAME span in *stack* mode (chips empty, Roman box
   folded, as every new chord opens — Learning), status line "Another chord
   over bar 5 · stacks on C";
2. **several**, when every hit is a chord with that exact span (a stack
   already there); the existing "New chord here" button is kept for the
   nested case (different span) and reads as today.

Save (`nsaveBody`, L1568): `fresh.layer` = `S.editingNote.layer` when
editing, `1 + max layer on the identical span` in stack mode, else absent.
The "Saved …" message and undo label name the band as today
(`editorShortLabel`). Flow for his hands: drag the span (already loads the
first chord) → tap `Another chord here` → tap chips → Save: **two taps plus
the chips he taps anyway.** Enter saves (L1419), as today.

Native mirror: EditorFollow.swift `.anno`/`.several` targets (L40–46) grow
the same button in AnnotationEditorView; AnnotationEditing.save sets
`layer` the same two ways; `EditorModel+Tools` untouched.

A drag over a stacked span where both chords match exactly yields
`several` → "2 chords in this span — tap one in the ruler to edit it" + the
button; that sentence already exists (#257: one row, never a list).

### 4.1 Writing a pedal point (no new feature)

Long band for the held note, shorter bands inside it: `[5.1-6.4] C` then
`[5.1-5.2] F`, `[5.3-5.4] G`. Today's containment stacking draws it as two
rows and nothing supersedes. Phase 1 only **documents** this in the help
sheet (and tests it, §8), so he knows it is there. Which band he calls the
"pedal" is not recorded anywhere (§9).

## 5. Score view

The web score shows the same ruler (`drawRuler` is called for every view,
src/ui/chrome.js L822–954) — stacked rows appear above the staff exactly
as above the roll; the engraving itself has no chord symbols and gains
none. Native `ScoreRuler.swift` draws `RollModel.Band`s with the same
`depth`, so it inherits the per-layer rows from RollModel. Score/tab export
(docs/plans/2026-11-27-score-tab-export.md) decides its own chord-symbol
line; a stack there is "later" (§9).

## 6. Ask tool — add, edit, delete layered chords

Registry (src/ask/actions.js, the one `act` tool — never a new schema):

- `add_annotation` gains **`stack?: true`** (chord only): "keep the chord
  already on that exact span and write this one as another layer over it;
  without it a new chord replaces one with the identical span, as before".
  `askAddAnnotation` (src/ask/tools.js L446): with `stack`, `fresh.layer =
  1 + max layer on the identical span` (0 chords there → the arg is
  harmless, layer stays absent); `roman`/`no5`/`comment`/`topic` as today.
- `edit_annotation`: no new arg — a targeted chord keeps its layer
  (`askChordExtrasArgs(a, n)` carries it like `roman`); moving it to a
  span occupied at that layer supersedes (same rule as the editor).
- `delete_annotation`: by id, as today; the context id disambiguates two
  same-span chords (bar+beat alone would be "more than one … say which",
  which is the correct error).
- The system line (context.js L94) changes from "never let two chord
  annotations overlap" to: "a second chord on the identical span only when
  the user asks for it to sit alongside the first (add_annotation
  stack: true); otherwise never overlap two chords".
- **Context lines** (`askAnnotationsTextCompact`, tools.js L176;
  `askChordExtrasText`): a layered chord gets ` [layer 1]` after its
  roman/no5 marks, e.g. `14 [5.1-5.4] chord: F#dim [roman: #iv°] [layer 1]`.
  Legend (context.js `askLegendText`, L337): "`[layer N]` on a chord = the
  user wrote it over the same span as another chord, as a second layer (N
  counts from 1; a chord without it is the base layer); which reading the
  stack is — pedal, polychord, one bigger chord — is the user's to say,
  never yours."
- Then `node tools/build_ask_help.mjs && node tools/build_help.mjs`.
- **Native fixture:** regenerate `Tests/Fixtures/ask-actions.json` from
  the web harness (the recipe in night-roll-ipad/tools/gen-ask-actions.mjs
  header), run `node tools/gen-ask-actions.mjs`; AnnotationTools.swift
  (L163–171) learns `stack` beside `roman`/`no5`; AskAnnotations.swift
  emits the same ` [layer N]` suffix and legend sentence.

Generators (binding question in the brief): **the Bassist and Drummer read
layer 0 only** (`bsChordTimeline`, src/gen/bassist.js L121; `chordStarts`,
src/gen/drummer.js L328 — filter `!(n.layer > 0)`). For every existing song
that is exactly what they read today; the stacked chord is extra
information they ignore. (Two same-span entries in `bsChordTimeline` would
otherwise be an ambiguous pick at one tick.) Following a chosen layer is
§9. `insertChordAt`/`stampChordBand` (the chord tool) and Analyze → Adopt
keep writing layer-0 chords that replace a layer-0 chord on the span — the
tool restamps a bar, it never stacks.

## 7. Native — files to touch (mirror of the web list)

- Packages/NightRollCore/Sources/NightRollCore/Rollnotes.swift —
  `Annotation.layer`, `knownFields`, reader/writer; `maxVersion = 3`;
  RollnotesWriter emits 3 only when a layer is present.
- Sources/AnnotationEditing.swift L618–620 (span+layer), layer assignment
  in save; Sources/AnnotationClipboard.swift L98; Packages/…/Analysis/
  Estimate.swift L183.
- Sources/RollModel.swift L61/L126/L169 — chord rows per layer group.
- Sources/EditorFollow.swift + AnnotationEditorView.swift — the button.
- Sources/AI/Tools/AnnotationTools.swift (`stack`), AI/AskAnnotations.swift
  (suffix + legend), AppActionTexts.swift (generated).
- Tests: RulerBandsTests, AnnotationEditingTests, AnnotationClipboard,
  AskAnnotationsTests, EditorFollowTests, and a layered fixture in the
  rollnotes golden parity (tools/rollnotes-golden.mjs → version 3 output
  byte-identical to the web's).

## 8. Phase 1 — scope and tests

Ships (web + native, one feature, one push each):

1. `layer` field; supersede by span+layer; per-layer chord rows.
2. v3-when-layered writer, ≤3 readers, lock on older builds.
3. `＋ Another chord here` in the docked editor (both states of §4).
4. Ask: `add_annotation stack`, context suffix + legend, prompt line.
5. Generators read layer 0 only.
6. Help sheet: "Another chord here" (touch first, Enter after) and the
   two-sentence "writing a chord over a held bass" recipe (§4.1);
   `node tools/build_help.mjs`; drift keyword `Another chord here` in
   tests/night-roll.test.mjs FEATURES (L3205).
7. Docs: NIGHT-ROLL.md ".rollnotes format" (`layer`, v3 rule),
   docs/annotations-v2.md (+ schema), docs/ai-parity.md, open-items.md
   (#1159–#1162 closed, §9 queued), docs/learning/glossary.md gets
   *pedal point* and *polychord* as encountered (he met them in the song
   chat; promote only when he demonstrates).

vm tests (tests/night-roll.test.mjs, harness-backed):

- A v2 fixture without `layer` round-trips byte-identical and still says
  `version: 2`; the same list plus one layered chord serializes as
  `version: 3` with `"layer":1` on that entry only; parse → identical
  in-memory notes; a `version: 4` fixture locks (`readOnly`).
- `dropSupersededBy`: same span, different layer → both stay; same span,
  same layer → replaced; nested spans → both stay (pins §1 so a refactor
  can't lose the pedal case).
- `finalizeNotes`: two same-span chords → 2 chord rows, different `lane`;
  nested chords within one layer → rows as today; a lone layer-1 chord →
  row 0; a song with no layer → `RULER_H` unchanged (byte-equal to today's
  value for a fixture).
- Editor: select a span holding "C", tap `Another chord here`, chips to
  "F#dim", Save → two bands, layers 0 and 1, one undo removes the second;
  editing the layer-1 band keeps `layer: 1`; "New chord here" on a nested
  span still writes layer 0.
- Ask: `add_annotation {kind: chord, stack: true}` on an occupied span
  keeps both; without `stack` replaces (today's behaviour, pinned);
  `delete_annotation` by id removes only the targeted layer; context line
  carries ` [layer 1]`; `edit_annotation` keeps the layer.
- Bassist timeline over a stacked span contains the layer-0 chord only.
- Lock: `askAddAnnotation` and `nsaveBody` refuse on a `readOnly` doc
  (already tested; extend with a v4 fixture).

Then browser-verify in Brave (two rows over one bar, tap each, drag an
edge), commit, push, `gh run` in the background; native: build, install.

## 9. Later — only if he finds he needs it

- A **pedal mark** ("pedal" flag or a `held` field) naming which band is
  the held note; a **polychord symbol** (`C|F#` as one band) as an
  alternative to two layers; **Roman rules for stacks** (one numeral for
  the stack vs one per layer; what the score's numeral line shows).
- Generators following a chosen layer (Bassist: "follow the lower layer").
- A visual mark on layered rows; a layer picker or drag-between-rows;
  ☰ All notes grouping a stack; a cap/fold for tall stacks like sections.
- Crossing (partially overlapping) chord spans sharing a row.
- Score/tab export's chord-symbol line for stacks.

## 10. Open questions (each with the default the builder uses)

- Q1 Bump the file version for layered songs?
  **default: yes, `version: 3` only when a `layer` is present; un-layered
  files stay v2 byte-for-byte.** (Alternative: stay v2 and accept that a
  stale build editing one chord of a stack deletes the other.)
- Q2 Which layer do the Bassist/Drummer read?
  **default: layer 0 only — exactly what they read today.**
- Q3 Ask `add_annotation` on an already-occupied span, no `stack` given?
  **default: replaces, as today (#1124); `stack: true` is the only way to
  layer.**
- Q4 Button wording?
  **default: `＋ Another chord here`** (alternatives: "Stack a chord",
  "Add a layer" — his pick, if he cares; propose, don't switch).
- Q5 Any visual mark on a layered band?
  **default: none — its row is the mark; colour by label as today.**
- Q6 Crossing spans (partial overlap) on one row?
  **default: untouched in phase 1.**
- Q7 Does the stack get one Roman numeral or one per chord?
  **default: one per chord, each his own entry, as today; nothing combines
  them.**
- Q8 Is the layer number ever shown to him?
  **default: no (only Ask's context sees `[layer N]`).**

## Review

Reviewer: Fable, 2026-11-27. Read against the code of both repos (night-roll-ipad
has no CLAUDE.md; the web one's rules were applied to both). No code changed.

**Verdict: ready with fixes.** The design is sound and small; §1's claims hold;
the version lock is the right safety; no Learning-mode violation. Fixes 1–3
must land in the plan before building; 4–9 are small.

Verified true:
- Nested spans already stack and never supersede: `depthWithin` counts only
  STRICT containers (src/session/song.js:239–241: `t.start <= s.start && t.end
  >= s.end && (t.start < s.start || t.end > s.end)`); `dropSupersededBy`
  removes chords on an IDENTICAL span only (src/model/rollnotes.js:616–620).
  Native twins agree: RulerStrip.depths (Packages/…/RulerStrip.swift:18–20),
  AnnotationEditing.swift:619 `sameSpan`, AnnotationClipboard.swift:98,
  Estimate.swift:168/183.
- Unknown fields survive every writer today: web `jsonToRawNote` → `n.extra`
  (rollnotes.js:213–217) and `noteToJSON` writes it back (:434); native
  `knownFields`/`extra` (Rollnotes.swift:166–169, :241; RollnotesWriter.swift:80).
  Local store (edits.js:93–97) and the rename seed (files.js:403) carry
  `extra` / list fields by name — the plan already names both. Undo and
  tombstones go through `noteToJSON` (edits.js:71, :79), so `layer` rides
  there for free. tools/dump_notes.mjs does not write .rollnotes.
- Writers hard-code `"version": 2` (rollnotes.js:563; RollnotesWriter.swift:13)
  — the only place each needs the "3 when any layer" rule; the golden parity
  tool (night-roll-ipad/tools/rollnotes-golden.mjs) feeds both from the same
  list, so the pure-function rule is testable as the plan says.
- Lock coverage on old builds is as claimed: web rollnotes.js:354/414/802,
  files.js:355, ask/tools.js:449/481/522/554/997, annotate.js:80/227,
  selection.js:247/267/783 (paste), analysis.js:98/117 (Adopt), note-editor
  948/991/1492/1612; native `annotationsLocked` (EditorModel.swift:35) at
  RollRulerGestures.swift:229, AnnotationTools.swift:70, AdoptSheet.swift:78,
  AnnotationClipboard.swift:196/215, EditorModel+Tools.swift:51, and Publish
  refuses a read-only doc (Publish.swift:280).
- Taps/drag-resize/lasso resolve by row: web `n.lane` (gestures.js:894–895,
  :1197–1199; roll.js:574 `annoInLassoImpl`); native by `Band.depth`
  (RollRulerGestures.swift:235, :322–323; RulerDraw.swift:259;
  ScoreRuler.swift:174) — so the native change must put the FINAL row into
  `Band.depth` (RollModel.swift:164–172), not a separate lane field.
- Score view: web calls `drawRuler` in every view (chrome.js:822, :831);
  native ScoreRuler reads `chordRows` + `depth` (ScoreRuler.swift:173–174).
- Learning: nothing in the plan names, detects or ranks a chord. The status
  line quotes HIS existing band; Adopt (Normal only) keeps writing layer 0;
  the legend hands the reading back to him. No violation found.

Fixes:

1. **Ship order — the lock bites his iPad first.** Once the web writes v3,
   every older build locks that song: native `maxVersion = 2`
   (Packages/…/Rollnotes.swift:68) → `annotationsLocked`
   (EditorModel.swift:35) → every edit refused (:469), Publish skipped
   (Publish.swift:280). §8 says "one push each" with no order. Add: the
   native build (reader ≤ 3) is installed on the iPad in the same session
   as the web deploy — install it BEFORE telling him the feature is there.
   (The web's own stale-tab risk is small: sw.js:68/75 skipWaiting +
   clients.claim.)

2. **State 2 must REPLACE "New chord here", not sit beside it.** Today the
   several box offers "New chord here" (note-editor.js:1187–1190) →
   `editorLoad({kind: "empty"})` → `nsaveBody` writes a chord with no layer
   (:1568–1571) → `dropSupersededBy` (:620, new rule) deletes the layer-0
   chord on that exact span. After the first stack exists, a drag over bar 5
   is always `several` (editorSelTarget, :1073–1078), so this button is a
   one-tap way to destroy the base chord. Rule for §4: when ANY hit's span
   equals the selection (within a beat, as :1074 tests), show only
   `＋ Another chord here` (stack on that span); "New chord here" stays for
   the partial-overlap/nested case only. Native twin: EditorIdleView
   (EditorFollow.swift:100–107, `ann-new-here`) has the same button and
   needs the same rule. Add the test: "several with an exact-span hit shows
   Another, not New".

3. **Rows: pick the one-pass rule (simpler, no gap) and fix the §8 test.**
   §2 says "a lone layer-1 chord sits in row 0" but §3's Σ-per-layer blocks
   put every layer-1 chord BELOW all layer-0 rows — a layer-1 chord moved off
   its stack, or left alone by a delete, would draw with an empty row above
   it whenever any layer-0 chord exists anywhere in the song. Simplest fix:
   keep ONE `depthWithin` pass and widen its predicate to "t strictly
   contains s, OR t has s's identical span and a lower layer" (song.js:240;
   native RulerStrip.depths gets a `layer` per span, RulerStrip.swift:20).
   Same rows as the plan's for every nested/pedal/stack case (a higher layer
   always lands ≥ 1 row below its lower twin; a contained chord ≥ 1 below its
   container), a lone layer-1 chord sits where containment puts it (row 0 if
   nothing contains it), no per-layer offsets in RollModel, no new row
   bookkeeping. Crossing spans stay as today (Q6). Either way, reword the §8
   test: "a song whose only chord is layer 1 → row 0" plus "layer 1 beside
   layer-0 chords elsewhere → first row below its own stack's container(s)".

4. **Native parity gaps in §7.** Not listed: Gen/Bassist.swift:167 and
   Gen/Drummer.swift:282 (the web §6 filter has no native twin named),
   GenStatus.swift:64 `chordChanges` and its web twin sheets.js:917 (the
   Drummer's "following: chords (N changes)" count — a stack counts twice;
   decide once for both: filter layer 0 there too, since that is what the
   drummer follows). Simplest native home: GenSong.swift:79 builds `GenAnn`
   from annotations — skip `layer > 0` there and all three see layer 0.
   Also add Sources/RollRulerGestures.swift and Sources/RulerDraw.swift to
   the list as "verify, no change" (they read `depth`).

5. **Native band→annotation resolution is by (kind, label, start), not
   index.** Player+Bands.swift:41–46 `annotationIndex` and
   RollOverlays.bandKey (AllNotesSheet.swift:365) find the FIRST annotation
   with that label and start — two stacked chords with the same symbol
   resolve to the lower one on tap/drag/double-tap. `Band.index` already
   carries the true index (RollModel.swift:164–165): use it in
   RollRulerGestures.swift:323 (and the drag grab at :242), or state in §3
   that a stack of identical symbols is one band to the tap. Default: use
   `Band.index`. (Web is by object identity via `n.lane`, no issue.)

6. **Cut §8.7's glossary item.** docs/learning/glossary.md already has
   Pedal tone (:146), Pedal with scalar motion (:315) and Polychord (:419,
   commit da81323d, #1159). Nothing to add.

7. **Existing lock test moves from v3 to v4.** tests/night-roll.test.mjs:13730
   builds a `version: 3` "tooNew" fixture; with `ROLLNOTES_MAX_VERSION = 3`
   it stops locking and the test fails. Change that fixture to 4 (the plan's
   §8 "v4 fixture" is this test, not a new one). Also fix the stale path in
   docs/annotations-v2.md:195 ("ROLLNOTES_MAX_VERSION, index.html" →
   src/model/rollnotes.js) while writing the v3 section.

8. **Known gap to name, not block.** The web band-edge drag commit
   (gestures.js:776–786: tombstone → finalizeNotes → saveLocalNotes) is not
   gated on `rollnotesReadOnly`, so an OLD web build can still resize a band
   of a locked v3 song locally; Publish refuses (files.js:355,
   rollnotes.js:802) so the file is safe, and native gates the grab
   (RollRulerGestures.swift:229). Add the one-line guard in this push (it is
   the only ungated annotation write the lock list in §2.1 misses).

9. **Ask spec text lives in actions.js, not tools.js.** `add_annotation`'s
   `args`/`spec` strings are src/ask/actions.js:199–201 (edit at :205) —
   §6 points only at tools.js:446. `stack?: true` goes in both the args list
   and the spec sentence, then build_ask_help/build_help and the native
   fixture (gen-ask-actions.mjs header has the recipe) — as §6 already says.

Scope: after fix 6 the list is the minimum that makes "two chords on one
span" writable, visible, undoable, Ask-reachable (CLAUDE.md item 5) and safe
on old builds. Nothing else to cut; fix 3 removes code rather than adding
it. §9 stays "later".

## Code review

Reviewer: Fable, 2026-11-27. Web `layered-chords` 8057cf40 (worktree night-roll-daw-layers) and native
`layered-chords` 001516e (night-roll-ipad-layers), read against the plan, its review and CLAUDE.md.
Tests: web `node tools/run-tests.mjs night-roll` → ℹ pass 693, fail 0; native
`swift test --filter 'BandRowsTests|EstimateTests|GenTests|RollnotesWriterTests'` → 0 failures. No simulator run.

**Verdict: merge** — after resolving the web branch's two merge conflicts (mechanical) and in the ship order
the plan's review fix 1 set: install the native build on the iPad in the same session as the web deploy.

Verified (data safety):
- v2 stays byte-identical without a layer: both writers hard-code nothing — `rollnotesVersionFor` (rollnotes.js:255)
  and `RollnotesWriter.version(for:)` are pure functions of the list; `layer` is emitted only when ≥ 1 and reads via
  `chordExtrasFrom` (rollnotes.js:212/491) / Rollnotes.swift:211. The native fixture
  `layered-stack.rollnotes.web.json` is the web's exact v3 output.
- Lock: `ROLLNOTES_MAX_VERSION`/`maxVersion` = 3; the v3 "tooNew" fixture moved to 4 (tests:13731). The web edge drag
  (gestures.js:778) now restores the pre-drag snapshot on a read-only song; native gates the grab (RollRulerGestures:229).
- No path drops a sibling: supersede is span+layer in `dropSupersededBy` (rollnotes.js:642), AnnotationEditing.swift:254,
  AnnotationClipboard.swift:77, Estimate.swift:13. Clipboard copies via noteToJSON/jsonToRawNote (selection.js:237/250),
  so `layer` rides; chop and the edge drag mutate the note in place (Player+Bands.swift:49 too); Save As seed (files.js:403),
  local store (edits.js:93) and `mergeLocalAdditions` (spread) carry it; Ask edit keeps it (`askChordExtrasArgs`), delete is by id.
- Editor: web `editorStackBase` (note-editor.js:1218) shows ＋ Another chord here INSTEAD of New chord here whenever a hit sits on
  the selection's span (test 18070 pins it); native EditorIdleView mirrors it (EditorFollow.swift:396) and the form's
  `stackBase` covers the editing state. Both save `layer = 1 + max` on the exact span; an edit keeps its own.
- Rows: one `depthWithin` pass; sections and same-layer chords get `chordLayer 0 < 0 = false`, so existing songs draw as
  before. Native puts the final row in `Band.depth` and taps/drags use `Band.index` (RollRulerGestures:241/327);
  RulerDraw highlights by `index` already.
- Generators: web Bassist/Drummer/`drRefresh` filter `layer > 0`; native filters once in GenSong.swift:74 (GenTests pins it).
- Learning: nothing names a chord; the status line quotes his band ("stacks on C"); the Ask legend hands the reading back.
- Parity: Ask fixture and AppActionTexts regenerated with `stack?`; native help.html has the entry; drift keyword present.

Merge conflicts (web only; native merges clean against master 1ff5cb1):
1. open-items.md:19–24 — two adjacent BUILT bullets (export, layered chords). Keep both.
2. tests/night-roll.test.mjs:17956–18456 — both sides appended tests after the same `});`. Keep both, and add the
   missing `});` that closes main's last export test before the layered block (the shared closer is after the hunk);
   `node --check tests/night-roll.test.mjs` before committing (memory: merge-appended-tests-check-syntax).

Noted, not blocking (phase 2 or pre-existing):
- `editorNewType` (note-editor.js:1043): a chord longer than two bars resolves to "section" unless the last save was a
  chord, so the window never loads it and the button never appears; Ask `stack: true` covers that case.
- `mergeLocalAdditions` (rollnotes.js:783) still dedupes by anchor + text: a local stack whose symbol equals a published
  chord on the same anchor is dropped on reload. Same-symbol stacks are meaningless, so left alone.
- The web button calls `editorLoad` directly (bypassing the R6/R7 unsaved guard) — his own tap drops his own draft; native
  says the same in its comment.
