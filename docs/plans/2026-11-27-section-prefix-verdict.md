# Section-name prefixing — verdict (Josh #1194, 2026-11-27)

**Verdict: don't build automatic prefixing; keep typing the prefix into the child's label, and make the app type it for you once — the section editor pre-fills a new subsection's label with its parent's label plus a dot.**

## Why automatic prefixing loses

The label is the only identity a section has. There is no parent pointer in
the file: a section is a span with a text, and "nesting" is recomputed every
time from which spans contain which (`depthWithin` in src/session/song.js,
`RulerStrip.depths` natively). Everything that treats two sections as "the
same" or "different" keys on the exact text:

- **Color** — `S.sectionColors[text]` (web) / `colors[label]` (native): same
  label, same color, across sections and chords.
- **Drummer / Bassist groove** — `sectionLane` hashes the label: same label,
  same bassline and fill pattern, bar for bar.
- **Ask** — `drummer {section: "A.a"}` / `select` / `bassist` match the label
  exactly; the context block sends `section: A.a`.
- **Lists** — ☰ All notes, the Analysis sheet, the subtitle, the Ask log all
  print the text as stored.

An automatic prefix would have to either leave those alone (then what's
shown disagrees with what's keyed) or change all of them on both platforms
(then it isn't a display tweak any more). Concretely:

1. **Same label, same color becomes a lie.** Store `a` under A and `a` under
   B, show "A.a" and "B.a": two bands with different names, one color, one
   drum groove. His hand-typed `A.a` / `B.a` are different colors and
   different grooves today — which is what distinct names should mean.
   Fixing it means re-keying color and `sectionLane` on the computed path,
   on the web and in Swift, with a test each.

2. **The ruler already shows the prefix — it's the row above.** Bands stack
   by depth: A's band sits directly over `a`'s band. In the ruler the prefix
   repeats what is one lane up. The subtitle strip already prints the path
   ("bar 3 · A › a", `sectionPathAt`). The only places a flat prefix helps
   are the lists, and there the parent row is printed right above the child
   rows too.

3. **Width.** Labels clip at the band's edge (#1180). Child bands are the
   narrow ones. At a zoom where a one-bar child is 24 px wide, "a" (≈6 px in
   10 px mono) fits and "A.a" (≈18 px) barely does; three levels deep,
   "A.a.i" is 30 px and reads "A.a." or nothing. The prefix costs the most
   exactly where it adds the least.

4. **Geometry would rename things.** Containment is derived, so the
   displayed name follows the drag: pull `a`'s right edge one bar past A's
   end and it is no longer inside A — its name flips from "A.a" to "a" (and
   its color, if color follows the path). Delete A: five bands rename at
   once. A child reaching from A into B is inside neither: plain "a". With
   typed labels, nothing he didn't type ever changes.

5. **"Intro" inside A.** Auto-prefix shows "A.Intro". He left it bare on
   purpose. Honoring that needs either a per-band opt-out (another field,
   another chip, both platforms) or a guess ("only prefix one-letter labels")
   — and guessing his intent about his own labels is the thing Learning mode
   exists to stop.

6. **Migration.** His current song has `A.a`, `A.b`, `A.c`, `B.a`, `B.b`
   typed in. Auto-prefix shows "A.A.a" unless it detects a label that already
   starts with the parent's name — in which case, for this song, the feature
   changes nothing visible and adds a rule. Rename A → "Verse" later and the
   typed children stay `A.*` (they're his text; never rewritten) while a new
   bare `d` shows "Verse.d": one parent, two schemes.

7. **The AI.** Display-only means the context sends `section: a`; he says
   "drum A.a" and `askDrummerRange` answers "no section labeled A.a — this
   song's sections: a, b, Intro, a, c". Fixing it means a second, computed
   name in the context and the matcher, both platforms.

8. **Writing it into the file is out.** Storing "A.a" when he typed "a", or
   rewriting children when a parent is renamed, is the app editing his
   labels. CLAUDE.md rules that out; it also means a parent rename becomes a
   multi-annotation edit with undo and publish consequences.

9. **Cost vs. gain.** Web: roll.js band text, notes.js, study-sheet.js,
   chrome.js subtitle, context.js, tools.js matcher, song.js colors,
   drummer.js lane; native: RulerDraw, ScoreRuler, AllNotesSheet,
   AnalysisSheet, Ask context, Drummer, EditorFollow — about fifteen call
   sites plus tests, help, and an off switch, to save typing two characters
   per child label.

10. **The off switch has no good home.** As a device pref (like Section
    levels) the iPad shows "A.a" and the web "a" for one song, and the Ask
    sees whichever device sent it. As a song annotation it is new file state
    for a display preference. Neither is worth defending.

## What to build instead (small, both platforms)

**Pre-fill the parent's label in the section editor.** When the annotation
window opens for a NEW section whose span lies inside an existing one (the
#1146 case — the editor already detects it: `EditorFollow` returns
`.empty(type: "section")` when every hit contains the span; the web's
note-editor has the same spans), set the label field to the innermost
containing section's label + "." with the cursor after the dot. He types
`a` and gets `A.a`; for "Intro" he clears the field first (one gesture).
Deeper levels fall out for free: inside `A.a` the prefill is `A.a.`.

- Written once, by him, as plain label text. No new field, no runtime rule,
  no migration, nothing follows a drag or a rename, the AI sees exactly what
  the ruler shows, and his existing songs are untouched.
- Learning mode: it echoes his own label back, not a finding.
- Defaults: on; innermost parent wins; blank when the span is inside no
  section (as today); never fires when an existing section loads (editing).
  No pref unless he asks — clearing the field IS the off switch.
- Web: `src/ui/note-editor.js` where `#nsectlabel` is set for a new section
  (~L518/L597). Native: the `.empty(type: "section")` path in
  `Sources/EditorFollow.swift` + the editor form's label default. One test
  each: "new span inside A prefills 'A.'", "inside A.a prefills 'A.a.'",
  "existing section loads its own label unchanged".
- Help: one sentence under Sections ("a new subsection starts with its
  parent's name and a dot — keep it or clear it"); drift keyword; Ask: not
  applicable (editor-only prefill; `add_annotation` takes his text as-is).

A separate "prefix with parent" button was considered: it costs a tap the
prefill doesn't, for the same result.
