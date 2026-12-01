# Drum generation: why March sounded bad, "build on my backbone", and a fast next-take loop (2026-11-30)

Advisor plan for Josh #1295 through #1298. Plan only: no code changed, nothing written under `albums/`.

His words (#1295): "I tried to do a March ... it just didn't work good. Generated something that sounded
awful. I need a way to generate possible drum lines for a song and listen to them and go onto the next one
quickly ... Maybe I just got unlucky."

His words (#1296): "I have this snare part that I put in and I like this — it should serve as the backbone
for this drum beat. But I want you to make it better ... take this as my backbone and turn it into a good
drum line."

Short answers:

- **He was not unlucky.** 35 March takes on his song's grid all share the same faults (section 1). A new
  seed gives a different bad take, not a better one.
- **The fix is three things, in this order:** (1) an audition bar — Next / Back / Keep over a looping
  range; (2) "Around my part" — keep his snare, generate everything else around it; (3) replace the March
  generator's random rudiments with a book of real cadences.
- Phase 1 = (1) + (2) on native and web, with the song-chat action. Section 5.
- **Other AI models (#1297, #1298):** no separate "music model" setting. Suno wins mostly on *sound*
  (real snare recordings), which no note generator fixes. The free path is: built-in engine first, then
  let whatever AI the chat is connected to — including a free local model in LM Studio — write takes
  into the same Next list. Section 6.

How this was measured: `threnody-2` was loaded read-only through the vm harness (`tools/query-lib.mjs`),
and `marchPattern` (pure, `src/gen/drummer.js`) was run for its grid with 35 seed/energy combinations.
Probe script (scratch, not in the repo):
`/private/tmp/claude-501/-Users-joshuacough-work-night-roll-night-roll-daw/47fa67a0-d3ca-4697-bb2d-395197866f76/scratchpad/march-probe.mjs`.
No audio was played. Everything below about "sound" is read from hit lists and the synth code, not heard —
his ear is still the test.

---

## 1. Diagnosis: why the March takes sounded awful

### 1.0 No regression

`marchPattern` has not changed since it shipped (5b62fbb6e + review fixes 9dcf942df, both 2026-10-28). The
commits to `src/gen/drummer.js` since then (2026-11-27: pickup bar, layered chords, pedal point) do not
touch the March path, and the golden test (`tests/fixtures/march-goldens.json`) pins its output on web and
native. The `drum-hits` branch (beat windows, #1277) only adds `bars` / `fromBeat` / `toBeat` clamping in
`put()`. So what he heard is the generator as designed, not a bug that crept in.

### 1.1 What the song gives the Drummer (facts from the file)

- The file is set to 4/4, 480 ticks per beat, 80 bpm now (the song chat shows it was 60 bpm when he ran
  his first take), 8 bars, loop back to bar 1.
- Tracks: violin 1, violin 2, cello (sampled strings), contrabass (sampled tuba voice), drums.
- The other parts put notes on thirds and sixths of the beat: violin 1 at 2, 2⅓, 2⅔ in bars 1, 3, 5, 7;
  the contrabass at ½, ⅔, ⅚ of the beat in bars 5 through 8.
- The drum track has no voice set, so it plays on the built-in synth kit (section 1.3, fault F).

### 1.2 What March generated (hit lists)

Notation: beat position in the bar; `!` = accent (velocity 100+), `°` = soft (under 55).

**Seed 1, energy 3 (the default) — 145 hits, 18 a bar:**

```
bar 1: 1! 1.5 | 2° 2.08° 2.17° 2.25° 2.33 2.42 2.5 2.58 2.67 2.75 2.83 2.92 | 3 3.5! | 4 4.5!
bar 2: 1 1.125 1.25 1.375 1.5! | 2 2.5! | 3! 3.25 3.5! 3.75 | 4 4.25 4.5! 4.75
bar 3: 1! 1.75 | (same 12-stroke buzz on beat 2) | 3 3.5! | 4 4.5!
bar 4: 1! 1.75 | (buzz) | 3! 3.75 | 4 4.125 4.25 4.375 4.5 4.625 4.75!
```

Beat 2 of bars 1, 3, 4, 5, 7, 8 is a "buzz": 12 strokes in one beat. Beat 2 of those same bars is exactly
where violin 1 plays its three-note figure.

**Seed 3, energy 3 — 108 hits:**

```
bar 1: 1! 1.75 | 2 | 3 3.25 3.5! 3.75 3.94° | 4! 4.5
bar 2: 1! | 2° 2.25 2.5! 2.75 2.875° 2.94° | 3 3.5 3.625° 3.69° 3.75 3.94° | 4 4.5 4.69° 4.75
bar 3: 1! 1.5 1.75 | 2 2.5! | 3 3.5! | 4 4.125 4.25 4.375 4.5 4.625 4.75!
```

**Seed 4, energy 1 (the calmest) with bass drum — still 92 hits, 11.5 a bar:**

```
bar 1: K1 1 1.5 1.75 1.94° | 2 2.5 | K3 3 3.75 | 4 4.5
bar 3: K1 1 1.25 1.44° 1.5 1.75 1.94° | 2 2.5 | K3 3 3.75 | 4 4.5 4.94°
bar 8: K1 1 1.25 1.44° 1.5 1.75 1.94° | 2 2.5 | K3 3 3.75 | 4 4.125 4.25 4.375 4.5 4.625 4.75!
```

**All 35 takes, summarized:**

| energy | snare hits per bar (average of 6 seeds) | range |
|---|---|---|
| 1 | 12.5 | 11.4 – 14.6 |
| 2 | 13.7 | 11.4 – 16.1 |
| 3 | 15.5 | 12.9 – 19.9 |
| 4 | 16.8 | 13.4 – 19.3 |
| 5 | 17.0 | 15.9 – 18.8 |

- A stroke lands on every beat in 29–32 of 32 beats, in every take, at every energy.
- Different one-beat figures per bar: about 3.2 of 4 on average (range 1.4 – 4.0).
- Strokes closer together than a 16th (32nd runs, buzzes, grace notes): 4 to 88 per take, typically 30–60.
- Strokes on thirds of the beat: zero in 33 of 35 takes.

### 1.3 The faults, most damaging first

**A. There is no beat to hear — every beat is a different rudiment.**
The generator fills each beat by drawing one of 30 cells at random (accent, run, paradiddle, flam, drag,
5-stroke roll, 7-stroke roll, buzz, rest). A bar is 4 unrelated draws. Bars do repeat (A B A + ending), so
there is form, but inside a bar nothing repeats. A military beat is the opposite: one short figure, said
over and over, with a changed ending. Compare his own penciled part: **one** figure four times a bar. The
generator's takes read as a snare-rudiment exercise sheet, not a march.

Note his own part has 16–17 hits a bar — as many as the generator's busiest takes. So "too many notes" is
not the fault. The fault is that the notes do not form a figure.

**B. It cannot play his kind of rhythm at all.**
Every pattern cell is built from 16ths (quarters of a beat). His melody, his contrabass and his own snare
part use thirds and sixths of the beat. The generator has no cell that does. Result: in the beats where
his other tracks play their three-note figures, 7 to 46 generated strokes per take land on the "e" and "a"
16ths between them — four-against-three, by accident, all over the song.

**C. The energy knob does not make it calm.**
Energy 1 averages 12.5 hits a bar; energy 5 averages 17. Energy only shifts which random cells are likelier;
it never thins the line. And changing energy re-draws everything, so "the same one but simpler" does not
exist. The song chat told him its second take was "much calmer" — it had 107 hits.

**D. Graces and rolls ignore the tempo.**
A flam's grace note is placed a fixed 1/16 of a beat early (30 ticks). At 80 bpm that is 47 ms; at the
60 bpm he first tried, 62 ms. A real flam is roughly 20–30 ms — at twice that it sounds like two separate
hits, a stumble. A drag's two graces sit 94 and 47 ms early at 80 bpm: two extra audible notes, not a ruff.
The pattern book was written with ~110 bpm in mind and nothing rescales it.

**E. Buzz rolls are 12 single hits in a beat.**
At 80 bpm that is one hit every 62 ms for a whole beat (and up to two beats). Section F says what that
sounds like on this kit.

**F. The snare sound cannot do rolls or soft strokes, and sits oddly against strings.**
The built-in kit's snare is a 110 ms burst of plain white noise — same length at every loudness, no drum
tone, no snare-wire character (`src/audio/engine.js` `drumHit`; the native kit is generated from the same
recipe by `night-roll-ipad/tools/gen-nightroll-waves-sf2.py`). Consequences:
- 32nd-note rolls (94 ms apart at 80 bpm) and buzzes (62 ms apart) overlap into continuous hiss.
- Soft "ghost" strokes are the same long burst, just quieter — they smear instead of ticking.
- Next to sampled violins, cello and tuba, a white-noise burst sounds like static, not a field drum.
Native already has a sampled kit (a drum track whose voice is `sf-kit` plays the GeneralUser kit;
`SongPlan.swift` `usesGeneralUserKit`), but a new drum track never gets it by default and web has no
equivalent.

**G. It is a bare snare line.**
The only extra is a bass drum on beats 1 and 3 at one fixed loudness. No cymbal, no phrase accents, no
louder downbeat at the top of the loop. Hard, fills, feel, follow and parts are all switched off in March.

**H. The song is slow.**
Marches walk at about 100–120 bpm. At 60–80 bpm a 16th-note vocabulary is slow enough that every random
stroke is exposed. A slow march (a funeral march, a dirge) is its own style — a sparse repeated figure
with a long roll into the phrase — and the generator has no such pattern.

### 1.4 Verdict

Every take has faults A–G regardless of seed. Trying more seeds would not have found a good one. Fast
auditioning is still the right tool (section 4) — but only once the things being auditioned are real
cadences (section 2) or are built around his own part (section 3).

---

## 2. What good march drumming is, and how to generate it

### 2.1 What it is (plain words)

- **One figure, repeated.** A march beat is a 1-beat or 1-bar snare figure played again and again. The
  identity of the beat IS the repetition. Variety comes only at phrase ends: bar 4 changes its last beat or
  two; bar 8 changes more (a roll into the next downbeat).
- **Three layers.** Snare (the figure), bass drum (the feet: beats 1 and 3, or every beat when slow),
  cymbals (a crash on big arrivals — the top of a phrase — not every bar).
- **Accents make the shape.** Loud strokes on the beats, soft "taps" between. A flat line at one loudness
  sounds like a machine.
- **Rudiments are ornaments on the figure, not the figure.**
  - *Flam*: a tiny soft stroke just before a main one — makes it fatter.
  - *Drag / ruff*: two tiny soft strokes before a main one.
  - *Roll* (5-, 7-, 9-stroke): a fast even run that ends on an accent — leads into a beat.
  - *Buzz / press roll*: a sustained sizzle — needs a sound that can sustain; fake it with fast soft
    strokes only if the sound is short.
- **Meter families.**
  - Straight (2/4, 4/4): figures from 8ths and 16ths ("1 . & a").
  - Triplet (6/8, 12/8, or 4/4 with three-in-a-beat): figures like "long, short-short-short" and
    "long . short". The famous slow film-score march ostinatos live here.
  - 3/4 and slow dirges: one stroke a bar plus a roll or drag-figure into the next.
- **Tempo bands.** Slow (under ~85): sparse, each beat carries a small pickup, long rolls. March
  (~85–130): the classic street beats. Quick (above): simpler figures, rolls shorten.
- **Cadence** = a 4- or 8-bar phrase of the above that loops; the "field drum" is just a deeper snare.

### 2.2 How other tools do it

- **Logic Pro Drummer / Session Players.** A library of *patterns per style*, played by a rule engine:
  complexity and loudness on an X–Y pad, a Fills knob, per-piece pattern-variation sliders, Follow, and
  per-knob locks. Recent versions add a one-step "regenerate" that plays a subtly different version with
  no settings changed. Takeaway: patterns first, knobs second; regenerate is one tap; locks exist.
- **EZdrummer 3.** No generation at all — about 2,500 real played MIDI grooves, filtered by style, then
  *auditioned*. Tap2Find lists the library grooves closest to a rhythm you tap; Bandmate takes your riff
  (MIDI or audio) and suggests grooves that fit it; Song Creator builds a song from one groove. Takeaway:
  "here is my rhythm, find/build drums that fit it" is the flagship feature — that is #1296.
- **Band-in-a-Box.** Styles are hand-made pattern sets (A/B substyles, fills at part markers); RealDrums
  are recorded bars stitched by rule. Takeaway: again a curated library; variation = choosing among real
  patterns, never inventing strokes.
- **Magenta GrooVAE / Groove MIDI.** A neural model trained on 13.6 hours of drummers; good at
  humanizing (micro-timing, ghost notes) and at "drumify this rhythm". Out of scope here (no build step,
  no model weights on device), but it confirms the same lesson: start from a real rhythm, then decorate.
- **Mutable Instruments Grids** (from the 2026-10-05 review): density is a "sea level" over a ranked map,
  so turning it up *adds* notes in a musical order and turning it down removes them — the same pattern,
  thicker or thinner. This is what "simpler / busier" needs.

Every tool that sounds good uses a **curated pattern library plus small, controlled variation**. None of
them assembles a bar from random rudiments. That is the design change.

### 2.3 Recommended design: a cadence book

Replace the random-cell March with a **book of named cadences** (templates), each written by hand in the
token notation the code already has, plus rules for variation:

- A cadence = a 1- or 2-bar snare figure + a phrase-ending for bar 4 + a bigger ending for bar 8 + a bass
  drum line + cymbal spots + an accent shape. Tagged with its meter family (straight / triplet / 3-beat /
  compound) and tempo band.
- **Choosing.** The Drummer reads the range: meter from the file, tempo, and whether the other tracks'
  note starts sit on thirds or quarters of the beat (a count of positions, never shown as a verdict). It
  offers only the cadences that fit. "Next" walks a **shuffled list with no repeats** — the first N takes
  are N clearly different cadences, so nobody can be unlucky twice.
- **Variation inside one cadence** (the second seed): which ending, which ornaments (flams/drags on which
  accents), small accent changes. "More like this" = same cadence, new variation.
- **Busy as a sea level.** Each cadence ranks its optional strokes. Busy 1 = the bare figure; each step
  adds the next-ranked strokes; nothing else moves. "Simpler / busier" is then the same take, thinner or
  thicker.
- **Tempo-aware ornaments.** Grace notes are placed in milliseconds (flam ~25 ms, drag strokes ~35 ms
  apart), converted through the song's tempo. Rolls pick their rate to land near 12–14 strokes a second.
- **Starter book (about 14):** street beat (8th + two 16ths); flam street beat; roll-off (5-stroke into 2
  and 4); long-short-short-short (the figure Josh penciled — see section 3); triplet gallop; "long . short"
  swing march; 6/8 two-beat march; 6/8 with drag pickup; slow dirge (one stroke + drag, long roll into bar
  5); muffled funeral beat with bass drum on every beat; parade roll cadence; 3/4 processional; snare +
  bass-drum call-and-answer; quick-march single strokes.

Why templates and not rules or a model: rules-from-scratch is what March is today (fault A); a model
cannot ship here. Templates are small text, port to Swift as data (one shared JSON fixture → no drift),
and each one can be judged by ear and deleted if he hates it.

### 2.4 The other styles — which are weak

The Drummer has only two styles: Groove (a rock backbeat) and March. Inside Groove:

| what | state |
|---|---|
| Rock backbeat in 4/4, feel half / double | fine since the 2026-10-05 pass (2-bar loop + turnaround, ghosts, graded fills) |
| Swing / shuffle | **missing** — hats are always straight 8ths; nothing reads a triplet song |
| 3/4, 6/8 | weak — only "snare on 3" / "snare on 4" with straight hats; no waltz or 6/8 feel |
| Tempo awareness | **missing** — 8th hats at 60 bpm and at 180 bpm are the same pattern |
| Kick patterns | thin — beat 1 plus up to two bass-following kicks; with follow off, one kick a bar |
| Cymbal work | none beyond the arrival crash — no ride, no open hat, no bell |
| Tom grooves, four-on-the-floor, ballad/brush, latin | missing |
| Chip-style noise drums (the NES/FF1 idiom the app grew from) | missing as a style |

The cadence-book engine in 2.3 is style-neutral: a "style" is just a book. Shuffle, Waltz, 6/8, Four-on-
the-floor and Chip become later books using the same Next loop. That is phase 4, not now.

---

## 3. "Build on my backbone" (#1296)

### 3.1 His backbone in threnody-2, measured (read-only)

Drum track, snare only (key 38), bars 1 through 8, 132 hits.

- **The figure (one beat):** a hit on the beat, then three quick hits at ½, ⅔ and ⅚ of the beat leading
  into the next beat. Four hits per beat, each about 1/6 of a beat long.
- **Bars 1, 3, 5, 7:** that figure four times — 16 hits. Identical bars.
- **Bars 2, 4, 6, 8:** beats 1 and 2 the same figure; then his changed ending —
  beat 3: hits at 3, 3⅓, 3½, 3⅚; beat 4: hits at 4, 4⅓, 4½, 4⅔, 4⅚ — 17 hits. All four even bars are
  identical to each other.
- **Loudness:** 84 on beat 1 of each bar, 80 on every other hit. Essentially flat.
- **Nothing else in the kit:** no bass drum, no cymbal.
- The contrabass plays the same rhythm in bars 5 through 8 (first half of each bar and more).

So the backbone already has what section 2.1 asks for: one repeated figure and a changed ending every
second bar. What a drummer would add is everything *around* it:

1. **Shape** — loud on the beat, softer on the three lead-in hits (or a small rise through them). Same
   hits, same times; only loudness changes.
2. **Bass drum** — on 1 and 3, or on every beat (the song is slow enough for "feet on every beat").
3. **Cymbals** — a crash at bar 1 (the loop's return) and bar 5 (the halfway arrival); nothing else.
4. **Ornaments on his hits** — a flam before the beat-1 hit; a drag before beat 3; in bar 8 a short roll
   through the last lead-in so the loop turns over with a push.
5. **Phrase variation** — his ending is the same in bars 2, 4, 6, 8. Optional: offer variations of the
   ending for bar 4 and/or bar 8 only, built from his own two ending shapes, with his originals kept one
   tap away.

Each of 1–5 has several reasonable versions. That is what "Next" cycles through.

### 3.2 How the Drummer reads a backbone

- **Source:** a kit piece on the drum track (default: snare, i.e. keys 38/40/37 — "my snare"), or any
  other track or lane ("use the contrabass rhythm"), over the sheet's bar range. Default when the range
  already holds drum notes: the piece with the most hits there.
- **What it measures (internally, never shown as a verdict):**
  - the grid — the smallest step all its hits fit (here: sixths of a beat);
  - the one-beat and one-bar figures and which is most common (the "home" figure);
  - which bars differ from home and where (here: beats 3–4 of even bars = *his own endings*);
  - which hits sit on the beats (accent candidates).
- **What it promises:**
  - Backbone hits are never deleted, moved or re-timed.
  - No generated fill lands in a window where the backbone itself changes (his endings are the fills).
  - Everything generated lines up with the backbone's grid (sixths here — no 16th hats against it).

### 3.3 Three levels — he picks, default is the first two

| level | what the Drummer may do | his part |
|---|---|---|
| **Around** (default on) | add bass drum, cymbals, hats if asked; on *other* keys only | untouched, bit for bit |
| **Shape** (default on) | change the loudness of his hits (accent pattern) | same hits, same times; loudness only; one undo restores |
| **Ornament** (default on) | add flams / drags / a closing roll *next to* his hits | untouched; ornaments are separate notes |
| **Vary endings** (default off) | rewrite chosen beats of chosen bars with variations of his own ending | originals kept in the take history; Back restores |

How the pieces stay separable (so the next take can replace the generated parts and never his):

- **Around** layers go on other kit keys (kick 36, crash 49, hats 42). The existing parts scoping already
  works this way: a generation scoped to kick + hats erases and rewrites only those keys; "out-of-scope
  pieces are KEPT" is already the rule in `put()` and the erase loop.
- **Ornaments** go on a second snare key (40), not on 38. On the built-in kit 38 and 40 sound identical;
  on the roll they sit in their own lane, so he can see exactly what was added ("clearly marked"), delete
  the lane's notes to remove them all, and a re-roll erases key 40 only. (Decision D2.)
- **Shape** and **Vary endings** change his notes, so the audition session keeps a **snapshot** of the
  range's kit notes from before the first take. "Back to mine" restores that snapshot exactly. One undo
  after Keep does the same.

No new saved state: the result is notes in the .mid, as always. The snapshot and the take list are
session-only, like today's take chips.

### 3.4 In the Drummer sheet

A third style next to Groove and March: **Around my part**. Its rows:

- `backbone` — picker: snare (default) / kick / hats / another track by name.
- `add` chips — bass drum · cymbals · hats · shape · ornaments · vary endings.
- `busy` — how much is added (sea level, section 2.3).
- status line — facts only, e.g. "keeps 132 snare hits in 1.1–9.1 · adds bass drum, cymbals, ornaments".

Generate / Next behave as in section 4.

### 3.5 In the song chat

The `drummer` action (the one `act` tool — no new tool schema) gains:

- `backbone: "snare"` (or a kit piece, or a track name) — turns the mode on.
- `add: ["bass_drum", "cymbals", "shape", "ornaments", "endings"]` — optional; default the first four.
- `take: "next" | "back" | "keep" | "mine"` — drives the audition loop without restating settings.

So "use my snare as the backbone and make it a good drum line" → `drummer {backbone: "snare",
from_bar: 1, to_bar: 8}`; "give me another one" → `drummer {take: "next"}`; "go back" → `{take: "back"}`.
The reply states only what was kept, what was added and the take number ("kept your 132 snare hits; added
bass drum on every beat, crashes at bars 1 and 5, flams on beat 1 — take 3"). Writing mode applies: he
asked for a drum line, so naming what was written is fine; the AI still never tells him his meter or
judges his part unasked.

### 3.6 Test case and acceptance (scratch copy only, never his file)

On a scratch copy of threnody-2's notes:
- after any number of Next takes, all 132 key-38 hits are present with their original times and lengths;
- with Shape off, their loudness is unchanged too;
- no generated hit sits off the sixth-of-a-beat grid (grace notes excepted — they are placed by time);
- no generated fill or ornament-roll lands in beats 3–4 of bars 2, 4, 6 (bar 8 only if "endings" is on);
- "Back to mine" restores the drum track byte-for-byte;
- twelve consecutive Next taps give twelve different combinations.

---

## 4. The fast audition loop

### 4.1 What he does

1. Opens the Drummer (range defaults to the loop / the armed span, as today), picks a style.
2. Taps **Next**. A take is written and the range starts playing from its first bar, looping.
3. Doesn't like it → taps **Next** again. The previous candidate is replaced; playback restarts at the top
   of the range. One tap per take, nothing else to touch.
4. Likes it → **Keep**. Unsure → **Back** steps to the previous take (they replay exactly, from the seed).
5. Closes the sheet. Whatever is showing stays, as **one** undo step from what he had before.

### 4.2 The audition bar

A row pinned at the bottom of the Drummer sheet, and — so the sheet can be closed while listening — the
same row as a small floating strip over the roll while an audition is open:

```
[ ◀ Back ]  [ ■ / ▶ ]  [  Next ▸  ]  [ ✓ Keep ]        take 4 of 6 · dirge + bass drum
[ simpler ] [ busier ] [ more like this ] [ ★ ]   [ mine ]
```

- **Next** — new take, same settings. In March / Around-my-part it advances the no-repeat shuffled list.
- **Back** — previous take in the history (history holds the last 16; today's 8 chips become this list).
- **Keep** — ends the audition, leaves the take, folds everything into one undo step.
- **mine** — puts back exactly what was in the range before the audition started (the snapshot).
- **simpler / busier** — same take, busy −1 / +1 (sea level: nothing reshuffles).
- **more like this** — same cadence or layer choice, new small variation.
- **★** — marks a take; starred takes are never dropped from the history and sort first.
- Big targets, one row each; every button is a single tap (hands rule).

### 4.3 Locks — "keep this, vary that"

- **By part:** the existing parts chips, relabeled as what Next may change (kick / snare / hats / fills;
  bass drum / cymbals / ornaments in the other styles). A part that is off is kept exactly.
- **By bar and beat:** the `drum-hits` beat window (`bars`, `fromBeat`, `toBeat`, Josh #1277). "Keep bars
  1 through 2" = Next rewrites only the other bars; "vary beats 3 and 4" = `fromBeat 3, toBeat 4`. In the
  sheet: tap bars in a small bar strip to lock them (locked bars show a padlock).
- A lock holds for every Next until he clears it.

### 4.4 Playback

- Next sets the loop to the range if no loop covers it, and restores his previous loop when the audition
  closes (loop edges are his state — put back what was there).
- Each take **restarts playback at the start of the range**. This is deliberate: he hears every take from
  its bar 1, and it avoids swapping notes under a running sequencer (native reloads the sequencer on an
  edit; see risks).
- The other tracks keep playing — a drum line is judged against the song. A "drums only" toggle solos
  the kit for a moment.
- Agents testing this keep audio muted and stop playback after measuring.

### 4.5 Undo

Today every take pushes its own undo step. In an audition the candidate's step is **replaced**, not
stacked: the undo list holds a single "Drummer audition" step from the snapshot to the current take. Ten
Nexts, one undo. A track the Drummer had to create leaves with that undo (already true).

### 4.6 Song chat

"Give me another drum take" → `drummer {take: "next"}` — same code path as the Next button, same history,
so chat and sheet stay in step. Also: "simpler", "busier", "more like that one", "keep it", "go back to
mine", "keep the bass drum, change the rest" (parts), "only change beats 3 and 4 of bar 8" (window). The
reply is one short line naming the take.

### 4.7 Learning mode

Generation is a tool he asks for; nothing here runs on its own. The sheet's status lines state counts
and what will be replaced — no judgments of his part, no meter or key words. The internal measurements
(grid, home figure) pick templates and are never displayed or written to the song, an annotation, or the
AI's context. Template names are drum-pattern names ("street beat", "dirge"), not analysis of his music.

### 4.8 Web and native

Same model on both: a pure generator returning hits (already the contract — `marchPattern` in JS,
`March.swift` in Swift, held together by a shared golden file) and a thin audition controller holding
{snapshot, history, cursor, locks}. Web: `src/gen/drummer.js` + the Drummer sheet in `src/ui/sheets.js`
(state on `S`). Native: `Packages/NightRollCore/.../Gen/` + `Sources/DrummerSheet.swift` + `GenTakes`.
Cadence and layer templates live in one JSON data file vendored to both, so the two apps cannot drift.
The audition state survives closing and reopening the sheet in a session (reopen-what-was-open rule); it
is not saved with the song.

---

## 5. Recommended plan

Order chosen for the biggest win for the song he is working on now. Sizes are builder sessions (one
focused Opus build + review), not calendar promises.

### Phase 1 — Audition bar + "Around my part" (build first)

Scope:
- Audition controller: Next / Back / Keep / mine, snapshot, history of 16, single replaced undo step,
  loop-to-range and restore, restart-at-range-start.
- New style **Around my part**: backbone picker; layers bass drum (6 patterns), cymbals (4), shape
  (5 accent shapes), ornaments (5 sets, on key 40, placed in milliseconds); no-repeat shuffled Next;
  grid read from the backbone; "his endings" windows respected.
- Next / Back / Keep also work for the existing Groove and March styles unchanged (same seeds as today).
- Song chat: `drummer` gains `backbone`, `add`, `take`. Help sheet entry, drift keyword, `ai-parity.md`,
  generated help, NIGHT-ROLL.md "Drummer" section.
- Builds on `drum-hits` (needs its beat window) — merge that branch first.

Not in phase 1: vary endings, simpler/busier, more-like-this, bar locks UI, new March cadences, sound.

Effort: web about 1.5 sessions, native about 1.5 sessions, shared template data + goldens 0.5.

Why first: it answers both messages at once. He has a snare he likes; this turns it into a full drum
line in a few taps, and the Next loop is the thing he asked for by name.

### Phase 2 — March cadence book

- Replace the random-cell March with the cadence book (section 2.3): ~14 cadences, meter-family and
  tempo-band selection, no-repeat Next, tempo-aware graces, bass drum + cymbal lines, busy as sea level.
- The old generator is retired (picked — its goldens are replaced by the new book's; say if it should stay
  as one entry called "rudiment mix").
- **simpler / busier** and **more like this** arrive here (they need ranked templates).

Effort: web 1, native 1, writing and ear-checking the cadences 1 (the real cost — each one should be
listened to by Josh; bad ones get deleted, not tuned).

### Phase 3 — Locks and endings

- Bar-strip locks in the sheet (beat window underneath), part locks relabeled, ★ favorites.
- **Vary endings** for Around-my-part (variations built from his own ending shapes).
- Chat phrases for all of it.

Effort: web 1, native 1.

### Phase 4 — Sound and more styles (separate decisions, by ear)

- Snare sound: shorter burst for soft strokes, a little drum tone under the noise, so rolls and ghosts
  read; or offer the sampled kit on a new drum track when the song's other voices are sampled (native has
  `sf-kit`; web needs an equivalent). One change at a time, each confirmed by his ear on the iPad.
- More books on the same engine: Shuffle, Waltz, 6/8, Four-on-the-floor, Chip.

Effort: sound 1–2 (risky, see below); each style book about 0.5 + his listening.

### Risks

- **Native playback during an edit.** `applyGenerated` → `changed()` reloads the sequencer. Restart-at-
  range-start sidesteps a hot swap, but the gap before sound must be short (target under ~200 ms on the
  iPad). First builder task: measure it. If slow, generate on tap but swap at the loop seam.
- **Undo replacement.** Replacing the top undo step is new behavior in the edit log on both apps; a wrong
  pop could eat a real edit. Guard: only replace when the top step is this audition's own (tagged), and
  test "edit a note by hand mid-audition, then Next" (the hand edit must survive and end the audition).
- **His notes.** Shape changes the loudness of notes he wrote. It runs only on his tap, is one undo, and
  "mine" restores exactly — but it must be tested for byte-exact restore, on scratch songs only.
- **Key 40 for ornaments.** If he later switches the track to a sampled kit, 40 is a slightly different
  drum than 38. Acceptable; noted in Help. Alternative in D2.
- **Template quality is taste.** A cadence that reads right on paper can still sound wrong. Ship the book
  small, let him delete entries; do not tune by theory.
- **Sound work (phase 4)** touches the audio path that broke on the iPad before. Keep it out of phases
  1–3; one change at a time against the known-good engine.
- **Two apps, one behavior.** Shared JSON templates + shared golden hit lists (as March has today) are
  the guard; the audition controller needs side-by-side screenshots for parity.
- **Persistence.** None added — takes are notes. No device save/load test needed beyond the usual
  edit → reload → compare for the kept take.

### Decisions taken (defaults — veto any)

- **D1.** Each Next restarts playback at the start of the range (not mid-loop swap).
- **D2.** Ornaments are written on snare key 40 so they are visible and separately replaceable. Other
  option: same key 38, tracked only by the session snapshot (cleaner sound-wise, invisible, and lost as a
  distinction once the session ends).
- **D3.** Around-my-part defaults: bass drum + cymbals + shape + ornaments on; hats and vary-endings off.
- **D4.** The old random March is retired in phase 2, not kept as an option.
- **D5.** Take history holds 16 (was 8); starred takes are exempt.
- **D6.** Phase 1 ships native first, web in the same pass (he mostly uses the iPad; both are required).
- **D7.** The audition strip floats over the roll while the sheet is closed, so he can watch the notes.

---

## 6. Could another AI model do the drums better? (#1297, #1298)

His words (#1297): he is hearing great military drums from Suno; could Settings point at "your music
generation AI", with Claude talking to that model? (#1298): "it would also be great if we could find one
that we could run in LM Studio ... I can't pay for every AI."

### 6.1 Why Suno's drums sound great — and what that means

Suno makes **audio**, not notes. Two things make its military drums convincing:

1. **The sound.** Real recorded snare drums — wires, body, room, a true buzz roll. Night Roll's snare is a
   110 ms burst of white noise (fault F). No note generator, however clever, fixes that. A perfect cadence
   played on the current kit will still not sound like Suno.
2. **The playing.** Learned from recordings: real figures, real rolls, human timing.

So "use a better model" splits into two different jobs: **better notes** (section 2, 3 and below) and
**better sound** (phase 4). Suno is mostly winning on the second.

### 6.2 The survey — free and self-run first

"Notes" = gives MIDI-like notes the app can put on the roll and edit. Licences marked *unchecked* were not
confirmed today — read the model card before shipping anything built on it.

**A. Free, runs on his Mac — text models in LM Studio**

| model | gives | LM Studio? | march quality (expectation, untested) | notes |
|---|---|---|---|---|
| A general chat model (Qwen, Llama, Gemma, Mistral; 12–30B size) | text → notes, if asked for a strict drum-grid format | **Yes** — this is what LM Studio is for | Medium **only with examples** (the cadence book as few-shot); weak and repetitive without | Free, offline, ~5–20 s per take on his Mac. Small models count beats badly — a validator must reject off-grid output. |
| ChatMusician (Llama 2 tuned on ABC notation) | ABC text | Probably (needs a GGUF conversion; *unchecked*) | Low — ABC is a melody notation; drum writing in it is thin | Llama 2 licence terms likely apply (*unchecked*). |
| MuPT (ABC-trained, long context) | ABC text | Not as a chat model; a completion model at best | Low for drums, same reason | Research release; licence *unchecked*. |

**B. Free, runs on his Mac — real symbolic (MIDI) models, as a bridge job (Python, like the stem splitter)**

| model | gives | fits "drums for my song"? | march quality (expectation) | notes |
|---|---|---|---|---|
| Anticipatory Music Transformer (Stanford) | MIDI; can **fill in a part given the other parts** | Yes — "accompany this" is its design | Unknown; trained on a broad MIDI collection, so general band drumming more than rudiments | Small/medium/large sizes; the small ones run on a Mac. Not LM Studio (own token format). Licence *unchecked*. |
| MIDI-GPT / MMM (track and bar infilling) | MIDI; has **drum-track support, bar infilling and a note-density control** | Yes — "rewrite bars 3–4 of the drum track, denser" maps one-to-one onto Next + locks | Unknown, same caveat | ~20M parameters — tiny, fast. Research code. Licence *unchecked*. |
| MIDI-RWKV (2025) | MIDI infilling, weights and code released | Yes | Unknown | 35M parameters; built for long context and personal fine-tuning — could later be tuned on drum lines he keeps. |
| text2midi / Midi-LLM (text prompt → whole MIDI) | a full multi-track MIDI from a caption | Poorly — it writes a new piece, not drums for his | Low control | Midi-LLM is a Llama 3.2 1B with a MIDI vocabulary; not a plain LM Studio chat model. |
| Composer's Assistant 2, Moonbeam | MIDI infilling / pretrained base | Maybe | Unknown | Tied to REAPER / research base; more work to wrap. |

**C. Free, runs in the browser — Magenta GrooVAE / Drumify (magenta.js)**

- Gives notes with loudness and tiny timing shifts. **Drumify takes a tapped rhythm and returns a full
  kit groove** — on paper exactly #1296.
- Apache-licensed code, small checkpoints, runs in a browser tab with TensorFlow.js (no server). Native
  would need a Core ML conversion or a hidden web view.
- **But** it was trained on 13.6 hours of drum-kit playing — rock, funk, jazz, latin in 4/4 on a
  16th-note grid, two bars at a time. No marching, no rudiments, and thirds of a beat are outside its
  grid. For his march in particular: wrong tool. March quality: low.

**D. Audio models (for comparison)**

| model | gives | cost | can it give notes? | his songs? | march quality |
|---|---|---|---|---|---|
| Suno | audio | Free tier; paid plans | Suno Studio can extract stems and "Get MIDI" from a stem (10 credits; Studio is on the top paid plan) | Free plan: Suno keeps ownership, non-commercial use only. Paid: commercial use, with download rules — read the current terms | **High** (he has heard it) |
| Udio | audio | free tier / paid | No MIDI | similar plan-based terms (*unchecked*) | High |
| Google Lyria RealTime / MusicFX | audio | API / free web toy | No | Google terms (*unchecked*) | Good; steered by text, not by his notes |
| Magenta RealTime (open weights cousin of Lyria RealTime) | audio | free, self-run | No | open weights, CC-BY reported (sources disagree — *unchecked*) | Good; heavy — version 2 is 2.4B parameters; Mac-only at best |
| Stable Audio Open, MusicGen | audio | free, self-run on the Mac | No | each has its own weights licence, some non-commercial (*unchecked*) | Fair for loops; audio only |

**Audio → notes for drums.** Night Roll already has this path: `split_stems` on the Mac bridge turns a
recording into stems and notes (kick / snare / hat map). Transcribers find kick and snare hits well. They
are weakest on exactly what makes military drumming: rolls, flams, soft taps, and how loud each stroke
is. Expect a usable skeleton, not the performance.

**E. Paid drum-specific generators with an API.** None found today that returns MIDI through a public
API and is worth wiring in. EZdrummer / Logic are apps, not services.

### 6.3 Calling LM Studio from the app — already mostly designed

Checked on branch `byo-ai` (`src/ask/connect.js`, `vendor/ai/web/providers.js`):

- The AI setting has a "remote" backend with a free-typed address; its **default address is
  `http://localhost:1234`, which is LM Studio's own default**. The Connect sheet's "Other server" button
  leads there.
- An address that is not one of the four listed companies is treated as "a server of the person's own
  (LM Studio, Ollama, the bridge)" and spoken to in the OpenAI chat format, no key needed. LM Studio's
  local server speaks that format (`/v1/chat/completions`, `/v1/models`).
- So: on the Mac's browser, the song chat can already talk to LM Studio once `byo-ai` ships. From the
  iPad: turn on LM Studio's "serve on local network" and use the Mac's address — the **native** app can
  call it; the **web** app on its https page cannot call a plain-http address, so there the route is the
  Mac bridge passing the request along (the bridge is already reachable from the iPad).
- For drum takes, ask the local model for a **fixed JSON shape** (LM Studio supports schema-constrained
  replies), not a tool call — small local models are unreliable at tools but fine at filling a grid.

### 6.4 Is a pluggable "music model" setting worth building?

**Not now. Recommendation, plainly:**

1. **Build the built-in engine first** (phases 1–2). It is free, instant, offline, works on the iPad on a
   plane, and its output is his to keep with no licence question. It also has to exist anyway: every
   outside model needs the same Next / Back / Keep loop, the same backbone rules and the same validator.
2. **Do not add a second "music AI" setting. Reuse the one AI connection.** A "music model" is not one
   kind of thing — a chat model, a Python MIDI model and an audio service have nothing in common to plug
   into one socket. What *is* common: whatever AI the song chat is connected to (Claude through the
   bridge, a pasted key, or LM Studio through "Other server") can be asked for drum takes **as text in the
   Drummer's own pattern notation**. The app checks each one (on his grid, inside the range, backbone
   untouched) and drops them into the same Next list, labeled "AI take". One code path, any model, free
   with LM Studio. That is the "Claude talks to your model" idea with one fewer moving part.
3. **Measure before believing.** A one-session experiment (Mac only, nothing shipped): give the backbone
   and the cadence examples to 3 local models in LM Studio and to Claude; count how many takes come back
   valid, then Josh listens to five from each through the Next loop. If the local ones are bad, that path
   stays Claude-only and nothing was wasted.
4. **Use Suno as an ear reference, through what already exists.** When he hears a Suno march he likes:
   import the audio, run Split stems, and the snare notes it finds become a **backbone** for "Around my
   part" — or the drum stem simply stays in the song as an audio track. On the free Suno plan that is
   for his own listening and learning, not for release.
5. **Hold the real MIDI models (6.2 B) as one later experiment**, as a Mac bridge job like the stem
   splitter: MIDI-GPT or the Anticipatory Music Transformer, "drums for bars 1 through 8 given the other
   tracks". Worth a one-session spike only if the cadence book plus AI takes still leave him unhappy. It
   could never run on the iPad alone.
6. **Skip:** GrooVAE (wrong style for marches), paid audio APIs (audio, not notes; cost; terms),
   text-to-whole-song MIDI models (they write a different piece).

The honest ceiling: none of these routes makes Night Roll's drums *sound* like Suno until the snare
sound itself is fixed (phase 4). That is cheaper than any model and helps every take from every source.

### 6.5 Where this lands in the phases

- Phase 2 gains: **"AI take"** — the chat's `drummer` action accepts takes written in pattern notation
  and feeds the Next list (about 0.5 session per app on top of phase 2; needs `byo-ai` only for the LM
  Studio route, not for Claude).
- Before phase 2: the local-model experiment in 6.4 item 3 (1 session, Mac only).
- Phase 4 gains priority: the snare sound is the larger half of "why Suno sounds better".
- Later, optional: the bridge-job spike in 6.4 item 5.

---

## Sources

- Logic Pro Drummer / Session Player editor (pattern variations, Fills, locks, regenerate):
  [Apple, Logic Pro for iPad guide](https://support.apple.com/guide/logicpro-ipad/lpip68c28378/ipados),
  [Apple, Drummer overview](https://help.apple.com/logicpro/mac/10.4/en.lproj/lgcp72435777.html),
  [Sound On Sound, percussionists](https://www.soundonsound.com/techniques/perc-logic-pro-1032)
- EZdrummer 3 (Bandmate, Tap2Find, Grid Editor, Song Creator, ~2,500 grooves):
  [MusicRadar launch coverage](https://musicradar.com/news/toontrack-ezdrummer-3-launched),
  [Toontrack release notes](https://www.toontrack.com/release-notes/ezdrummer-3/),
  [KVR product page](https://www.kvraudio.com/product/ezdrummer-3-by-toontrack-music)
- Cadences and rudiments:
  [Wikipedia, Drum cadence](https://en.wikipedia.org/wiki/Drum_cadence),
  [JMU Marching Percussion 101 — snare](https://www.jmu.edu/mrd/summer-band-camps/participant-information/marching_percussion_101_-_snare.pdf),
  [Texas A&M–Corpus Christi snare fundamentals](https://www.tamucc.edu/samc/music/disciplines/percussion-curriculum/snare-key-fundamentals)
- Symbolic models: [MIDI-GPT](https://arxiv.org/html/2501.17011v2),
  [MIDI-RWKV](https://arxiv.org/html/2506.13001v2),
  [Composer's Assistant 2](https://arxiv.org/html/2407.14700v1),
  [MuPT](https://arxiv.org/abs/2404.06393), [ChatMusician](https://arxiv.org/abs/2402.16153),
  [Midi-LLM](https://arxiv.org/html/2511.03942v1). Anticipatory Music Transformer, text2midi, GrooVAE /
  Drumify details and every "runs in LM Studio" statement are from general knowledge, not confirmed today.
- Audio models and terms: [Suno, Rights & Ownership](https://help.suno.com/en/categories/550145-rights-ownership),
  [Suno, Exporting from Studio (Get MIDI)](https://help.suno.com/en/articles/8128193),
  [Suno Studio 2.0](https://about.suno.com/blog/studio-2),
  [Magenta RealTime](https://magenta.tensorflow.org/magenta-realtime),
  [Magenta RealTime 2](https://magenta.tensorflow.org/magenta-realtime-2). Udio, Lyria pricing, Stable
  Audio Open and MusicGen terms were not looked up.
- In-repo for 6.3: branch `byo-ai`, `src/ask/connect.js` and `vendor/ai/web/providers.js`.
- Grids, GrooVAE, syncopation: see the source list in `docs/plans/2026-10-05-drum-generation-review.md` §2.
- Band-in-a-Box and the tempo/meter conventions in 2.1 are from general knowledge, not looked up today.
- In-repo: `src/gen/drummer.js` (`marchPattern`, `drGenerate`), `src/ui/sheets.js` (Drummer sheet, take
  chips), `src/audio/engine.js` (`drumHit`), `src/ask/actions.js` (`drummer`), branch `drum-hits`;
  native `Packages/NightRollCore/Sources/NightRollCore/Gen/March.swift`, `Gen/Drummer.swift`,
  `Sources/DrummerSheet.swift`, `Sources/AudioHost.swift`, `tools/gen-nightroll-waves-sf2.py`.
