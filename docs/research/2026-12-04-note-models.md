# Note models: what they are, which to try, and whether to train our own (2026-12-04)

Research report for Josh #1769. Nothing was built, downloaded or installed. His songs were counted by
file name only; none was opened.

His words: "I want Fable to look at hooking up a note model for real, though I don't know what a note
model is. Presumably one that knows how to create MIDI notes. I would like more information about that.
And I also wonder if we can train our own model or something like that. Can we beat out the competition
here by creating a model that is fully capable of writing and composing video game music?"

Marks used below: **[checked]** = read on the linked page today; **[unverified]** = from general knowledge
or an estimate, not confirmed today. Prices and court cases move; re-check before acting on them.

---

## Short answers

- **A note model** is an AI trained on MIDI files instead of on text or on recordings. It writes notes
  (pitch, start, length, loudness, instrument), which land on the roll and can be edited. Suno writes
  sound; a chat model like Qwen writes words and can be coaxed into listing notes; a note model writes
  notes natively.
- **First one to try: the Anticipatory Music Transformer** (Stanford), medium size. It is the one free
  model whose built-in job is "here are the other parts, write this part", its licence is permissive
  (Apache-2.0), the weights are a plain download, and it fits his Mac easily. It runs as a helper on the
  Mac behind the bridge, the same way the stem splitter does, and shows up in the app as one more
  `act` action feeding the existing take chips.
- **Training our own: yes as a fine-tune, no as a from-scratch model.** Teaching an existing note model
  our game captures is a weekend-sized experiment that costs between nothing (his Mac, overnight) and
  about $20 (a rented graphics card). Building a model from nothing needs hundreds of times more music
  than we hold and thousands of dollars, and would come out worse.
- **"Beat the competition" is realistic in a narrow lane, not across the board.** We will not out-sing
  Suno. We could plausibly be the best at one thing nobody ships: writing chip-legal parts (an NES bass
  line, a Game Boy counter-melody) inside the song you are working on, as editable notes.
- **The legal caveat is real.** A private experiment on his Mac is low risk. Shipping a feature, or
  sharing a model, that was trained on rips of commercial game music is not settled law, the files were
  not bought, and the companies involved enforce. That needs a lawyer before it leaves his machine.
  Section 2.2. This is not legal advice.

---

## 0. What we measured here

**The Mac** (two plain `sysctl` reads): Apple **M1 Max**, **64 GB** memory. Every note model below fits;
the largest is about 3 GB on disk. LM Studio's Qwen (22 GB) is far heavier than any of them.

**MIDI files under `albums/`** (counted by a name-only walk, 2026-12-04):

| folder | .mid files | game folders |
|---|---|---|
| nes | 521 | 19 |
| game-boy | 347 | 10 |
| snes | 923 | 13 |
| n64 | 957 | 8 |
| ps1 | 475 | 6 |
| ps2 | 151 | 2 |
| **game captures, total** | **3,374** | **58** |
| compositions (his) | 25 | 4 |
| originals | 9 | 3 |
| starters | 4 | 4 |
| **everything** | **3,412** | |

**Rips not yet captured** (`~/work/night-roll/music-downloads`, file extensions only): about 8,100 `.spc`
(SNES), 8,700 `.miniusf` (N64), 4,100 `.psf` + 900 `.minipsf` (PS1), 2,000 `.psf2` (PS2). Roughly 24,000
song files. Some of the 3,374 captures came from these, many are sound effects or duplicates, and not
every engine captures cleanly yet, so the usable number is lower. **[unverified how much lower]**

No separate capture cache holding more `.mid` files was found.

**Scale check.** 3,374 songs is small in this field. The public NES set (NES-MDB) alone is 5,278 songs
from 397 games **[checked]**. General note models are trained on 170,000 to 2,100,000 files
(Lakh MIDI, GigaMIDI) **[checked for GigaMIDI: 1.4M files, later 2.1M]**. In note-model tokens our
captures are roughly 15 to 30 million **[unverified estimate: ~2,000 notes a song, 3 tokens a note]**;
a current "foundation" note model (Moonbeam) was trained on 18 billion **[checked]**. So: far too little
to train from nothing, comfortably enough to fine-tune.

---

## Part 1 — Note models today

### 1.1 The three things a note model can do

- **Continue**: given the first bars, write what comes next.
- **Accompany / infill**: given some tracks (or the bars either side of a gap), write the missing part.
  This is the job that fits a DAW: "write a bass under bars 9 through 16", "fill bars 5 through 6".
- **Text to MIDI**: given a sentence ("upbeat 8-bit battle theme"), write a whole new piece.

The first two work on *his* song. The third writes a different piece, which is why last week's drum plan
skipped it (`docs/plans/2026-11-30-drum-generation.md` §6.4).

### 1.2 The models

"Mac" = would it run on the M1 Max 64 GB. Every speed figure is **[unverified]** until timed here; none of
the pages state Mac speeds.

| model | what it does | size | licence | weights | Mac | fit for Night Roll |
|---|---|---|---|---|---|---|
| **Anticipatory Music Transformer** (Stanford, 2023) | continue; **accompany and infill given other parts** (its design) | small 128M, medium ~360M **[unverified]**, large 780M / 3.1 GB **[checked]** | Apache-2.0 **[checked]** | Hugging Face, open **[checked]** | Yes (PyTorch) | **Best first try.** The repo ships no training code **[checked]**, but the checkpoints load as standard GPT-2-style models, so ordinary fine-tuning tools should work **[unverified]**. |
| **MIDI-RWKV** (2025, revised Jan 2026) | bar and track **infilling** with long context; built for tuning to one person's style from few examples | small; ~35M per last week's plan **[unverified]** | MIT **[checked]** | in the repo (`midi_rwkv.pth`) **[checked]** | Yes | Strong second. Ships LoRA and "state tuning" scripts **[checked]**. Base was trained on GigaMIDI, a non-commercial research dataset **[checked]** (see 2.2). |
| **MIDI-GPT** (Metacreation Lab, AAAI 2025) | track and bar infilling with controls (density, instrument); has a REAPER plugin | ~20M **[unverified]** | code MIT; **weights non-commercial** (CC-BY-NC-4.0 or the lab's research licence; the two pages disagree) **[checked]** | Hugging Face, gated **[checked]** | Yes | Good to learn from; cannot ship in a paid app. |
| **Moonbeam** (Queen Mary, 2025) | MIDI "foundation" model; continue; infill after fine-tuning | 309M and 839M **[checked]** | Apache-2.0 per the project page **[checked there; repo not read]** | GitHub / open **[checked]** | Yes | Candidate base for a serious fine-tune (stage 3). More wrapping work. |
| **SkyTNT midi-model** (tv2o-medium) | continue from a prompt; instrument and drum-kit choices in its demo **[unverified]** | ~0.2B **[checked on a mirror]** | Apache-2.0 **[checked]** | Hugging Face, plus ONNX builds **[checked]** | Yes; ONNX could later run without Python | Notable because **small style fine-tunes already exist for it**, including a game-music one (a ~42 MB "touhou" LoRA) **[checked]**. Continue-only, so weaker for "fill this part". |
| **Aria** (EleutherAI, 2025) | continue expressive **solo piano** | ~0.7B **[checked; the card is inconsistent]** | Apache-2.0 **[checked]** | Hugging Face **[checked]** | Yes | Piano only. Not for chip music; maybe for the Piano app later. |
| **Text2midi** (AAAI 2025) | text to a whole MIDI | not stated **[checked: absent]** | Apache-2.0 **[checked]** | Hugging Face **[checked]** | Yes | Writes a new piece from a caption. Low control. Skip. |
| **Midi-LLM** (NeurIPS 2025 workshop) | text to multitrack MIDI; Llama 3.2 1B with ~55,000 MIDI tokens added | 1.4B **[checked]** | Llama 3.2 Community License **[checked]** | Hugging Face **[checked]** | Yes | Same caveat as Text2midi. Not a plain LM Studio chat model: its output is MIDI tokens that need decoding. |
| **NotaGen** (2025) | writes classical **sheet music** (ABC notation) by period, composer, instrumentation | 110M / 244M / 516M **[checked]** | MIT on one listing **[checked there only]** | Hugging Face **[checked]** | Yes | Classical scores, not game music; output is notation, not performance MIDI. Skip. |
| **ChatMusician** (2024) | a Llama 2 chat model that reads and writes ABC notation | 7B **[unverified]** | MIT on its model card **[checked]** | Hugging Face **[checked]** | Yes; LM Studio after a format conversion **[unverified]** | Melody-oriented text notation. Qwen with a strict JSON shape already covers this ground. |
| **MuPT** (2024) | ABC-notation continuation | several sizes **[unverified]** | not found today | Hugging Face **[unverified]** | Yes | Same family as ChatMusician. Skip. |
| **MusicLang** | continue and write over a **chord progression you give** | small (runs on a laptop CPU) **[unverified]** | code GPL-3.0; **weights under their own terms, "contact us" for products**; the chord model is research/open-source only **[checked]** | Hugging Face **[checked]** | Yes | The chord control is attractive, but the licence blocks shipping. |
| **MuseCoco** (Microsoft, 2023) | text → musical attributes → MIDI | ~200M to 1.2B **[unverified]** | not found today | **[unverified]** | Probably | Older, heavier to set up. Skip. |
| **Magenta** (Google): Music Transformer, MusicVAE, GrooVAE | piano continuation; 2-bar drum grooves and "humanize" | tiny (a few MB to ~100 MB) **[unverified]** | Apache-2.0 code **[unverified for checkpoints]** | Google storage, via magenta.js **[checked]** | Yes, even in the browser | 2018–2019 era; library looks unmaintained **[checked: last release over a year old]**. GrooVAE was ruled out for marches last week. |
| **LakhNES** (2019) | writes 4-voice **NES** music; trained on general MIDI, then fine-tuned on NES-MDB | ~40M **[unverified]** | code open; data licence unstated **[checked]** | checkpoint linked from the repo **[checked]** | Probably (old Transformer-XL code) | The proof that our plan works: general pre-training plus a small game set beat training on the game set alone **[checked: ~10% better score, preferred by listeners]**. It is seven years old and NES-only. |

**Newer 2025–2026 work.** Searches today found no brand-new 2026 open note model that changes the
picture: MIDI-RWKV (revised January 2026), Moonbeam, Midi-LLM and Aria are the recent ones. A January
2026 paper, MIDI-LLaMA, is about *understanding* MIDI, not writing it. **[unverified that nothing was
missed; this field posts to arXiv weekly]**

**Quality, plainly.** None of these is "Suno for notes". The good ones write parts that are in time, in
key and stylistically plausible for a few bars to a minute, with weak long-range structure (they wander;
they rarely build a proper A–B–A). They are trained mostly on fan-made MIDI of pop, rock and classical,
so stock output sounds like a generic band, not like a chip tune. That gap is exactly what fine-tuning
on our captures would address.

**What does not run in LM Studio.** LM Studio runs text chat models. Note models use their own
vocabulary (one token per time step, pitch, length), so they run as small Python programs instead. The
text route (Qwen writing a JSON list of notes) already exists as ✦ Fill
(`docs/design/local-llm-design.md` §5) and stays useful as the baseline to beat.

### 1.3 How one plugs into Night Roll

Two choices were asked about: a helper behind the bridge, or the existing action registry. The answer is
both, one behind the other, exactly as the stem splitter is built (NIGHT-ROLL.md "Stems + notes from a
recording — a Mac job").

1. **Engine: a bridge job on the Mac.** A Python environment under `~/.night-roll-bridge/notes/`,
   installed once by a script in claude-bridge, like `stems/install.sh`. Routes shaped like the stems
   ones: the app sends the span's notes as a small `.mid` plus `{target track, from bar, to bar, mode}`,
   the helper runs the model, the app fetches the result. The model stays loaded between requests so a
   take does not pay the load time.
2. **Door: one new action in `src/ask/actions.js`** (the one `act` tool, no new tool schema), for
   example `write_part {track, from_bar, to_bar, mode: "accompany" | "continue" | "fill"}`. The song
   chat can call it ("write a bass under bars 9 through 16"), and so can a button.
3. **Landing: the take path that already exists.** The result is validated (inside the span, on the
   song's grid, in range, and for chip tracks one note at a time per voice), then applied through
   `applyTake` with one undo, and joins the take chips / the Drummer's Next · Back · Keep list. A note
   model is then just another source of takes beside the Bassist, the Drummer and ✦ Fill.
4. **iPad and native.** The iPad already reaches the Mac bridge; web and native both call the same job.
   Nothing runs on the iPad itself at first. Later, a small model exported to ONNX or Core ML could run
   on-device **[unverified; SkyTNT ships ONNX builds, the others do not]**.
5. **Rules that carry over.** Notes never leave his machines. Generation happens only when he asks.
   The model's output is notes only: no key, meter or chord names come back with it, so nothing leaks
   into Learning mode. Tests use scratch songs, never his.

### 1.4 Default pick

**Anticipatory Music Transformer, medium checkpoint (`stanford-crfm/music-medium-800k`).**

- It is the only permissively licensed model whose native skill is accompaniment and infilling.
- Apache-2.0 code and weights, no gate, no "contact us".
- Mid-sized: big enough to be musical, small enough to answer in seconds to tens of seconds on the M1 Max
  **[unverified until timed]**.
- Midi-LLM reuses its token vocabulary **[checked]**, so work on tokenising our songs carries forward.

Second in line: **MIDI-RWKV** (MIT, purpose-built for infilling and for tuning on a personal collection).
If the first test of AMT disappoints on speed or on short spans, try this next.

---

## Part 2 — Training our own for video game music

### 2.1 What we hold, and what is special about it

3,374 captured game songs across six systems (table in section 0), with perhaps several thousand more
to come from the rips backlog.

What makes them better than the fan-made MIDI the public models learned from:

- **They are the real thing.** Captured from the game's own sound code: exact notes, exact timing, the
  true voice layout (an NES song really is two pulse voices, a triangle and noise).
- **Hardware limits are baked in.** A model tuned on them learns to write inside those limits, which is
  the craft of chip music.
- **Coverage beyond NES.** NES has a public set ten times our size (NES-MDB). No comparable public set
  for SNES, N64 or PS1 note data was found today **[unverified]**, so those captures are the rarer asset.

### 2.2 Copyright and licence position (plain words; not legal advice)

**What the data is.** The melodies and arrangements belong to the game companies. The rip files
(`.nsf`, `.spc`, `.psf` and so on) are pieces of the games' own code and data, downloaded from rip
archives, not bought. Our `.mid` captures are copies of those compositions in another form.

**What the law currently says, as far as it says anything:**

- **United States.** Two 2025 rulings found that training an AI on copyrighted books was fair use
  (Bartz v. Anthropic; Kadrey v. Meta). Both were narrow. In Bartz the judge treated *keeping a library
  of pirated copies* as a separate wrong, and that part ended in a $1.5 billion settlement, approved in
  July 2026 **[checked]**. In Kadrey the judge said a different argument, that AI output floods the
  market for the originals, might well have won if it had been made properly **[checked]**. The
  Copyright Office's 2025 report says it depends on the facts and that copying whole creative works
  weighs against fair use; the report is not binding **[checked]**.
- **Music specifically.** The record labels' suits against Suno and Udio are ending in licensing deals
  (Universal–Udio, Warner–Udio, Warner–Suno), with new models to be trained only on licensed music.
  No court ruled on whether the original training was lawful **[checked]**. The direction of travel in
  music is: pay for licences.
- **Europe.** A Munich court held in November 2025 (GEMA v. OpenAI) that a model which has memorised
  song lyrics *contains a copy* of them, and that reproducing them infringes; the ruling is not final
  **[checked]**. A UK court the same month (Getty v. Stability) went the other way on whether a model
  is a copy; that is under appeal **[checked]**.

**Why our case is weaker than the headline cases:**

1. **How the files were obtained.** They were not purchased. After Bartz, that is the exposed part.
2. **Memorisation.** A small model tuned on a few thousand songs memorises far more readily than a
   chat model trained on the internet. If it can play back a recognisable theme, that output is plain
   infringement regardless of how the training question is decided.
3. **Same market.** A model that writes game-style music competes in the market the originals live in.
4. **Who owns it.** Nintendo in particular removes fan uploads of its music by the thousand and has had
   lawyers phone cover musicians **[checked]**.

**Risk by what we do with it:**

| what | risk | note |
|---|---|---|
| Private experiment on his Mac; nothing shared | Low | Still copying in the strict sense; nobody is harmed and nobody sees it. |
| A feature in the shipped apps powered by a model tuned on the rips | Real | Commercial use. Decide with a lawyer first. |
| Publishing the tuned weights, or the capture set, for others | Highest | This is distribution. Also collides with the house rule that the site and store never name game titles. |

**The upstream chain matters too.** Even "Apache-2.0" base models were themselves trained on scraped
MIDI of copyrighted songs (Lakh, MetaMIDI), whose own licence status is openly doubted in the research
literature **[checked]**. GigaMIDI, the base data for MIDI-RWKV and MIDI-GPT, is released for
non-commercial research only **[checked]**. A permissive licence on the weights does not clean the data
underneath; it only means the authors will not sue.

**Cleaner data, if we want to ship without the question hanging over it:**

- Josh's own compositions and the app's originals (38 files today; too few alone, fine as a seasoning).
- Chip music whose composers opt in or release it freely (tracker and demoscene communities)
  **[unverified: availability, size, licences]**.
- Public-domain score collections such as PDMX **[checked that it exists; not sized today]**, for general
  musical sense, with chip style coming from rules (voice limits) and from his own writing.
- Use the captures only to *measure* (statistics of what real game music looks like), not to train.
  Lower risk, not zero.

**What is uncertain, said once:** whether training on unlicensed game music is lawful in the US is
undecided; whether a tuned model "contains" the songs is contested between courts; whether anyone would
ever act against a small app is unknowable. None of that should stop a private test. All of it should
be settled before a release.

### 2.3 Options

**A. Fine-tune an open model on our captures (recommended).**
The usual cheap method is a LoRA: the base model stays frozen and a small add-on file (tens of MB) is
trained to push it toward our style. LakhNES showed this recipe works for game music with a set the size
of ours. Fine-tunes like this already exist in public for one model (the SkyTNT game-music LoRA).

**B. Train a small model from nothing, on our captures only.**
Technically easy and cheap (hours). It would learn to parrot: too little data to learn harmony and
phrasing from scratch, and the highest memorisation risk. Not recommended.

**C. Train a large model from nothing, on a big general set plus our captures.**
This is what the research labs do. It needs a 1–2 million-file corpus (itself licence-encumbered), days
to weeks on several rented cards, and repeated attempts. It buys nothing over A, because the labs have
already published the result of this step under permissive licences.

### 2.4 Compute, time, expected quality

All figures here are estimates **[unverified]** except the rental prices.

| option | where | time | cost | what to expect |
|---|---|---|---|---|
| A, first experiment: LoRA on NES + Game Boy (868 songs) | his M1 Max (PyTorch on Apple GPU) | overnight | $0 | Clearly more chip-like than stock; some near-copies of training tunes. |
| A, same | one rented RTX 4090 | 1–3 hours | **$1–5** at $0.35–$0.75 an hour **[prices checked]** | Same result, faster. |
| A, all 3,374 songs, several tries | rented 4090 or A100 ($1.40–$2.20 an hour **[checked]**) | 5–20 hours in total | **$10–50** | The best we can get from current data. Good 8–16 bar parts; long-form structure still weak. |
| B, small from-scratch | Mac or 4090 | hours | $0–10 | Parrot. |
| C, large from-scratch | 4–8 A100/H100 cards ($2–$4 an hour each **[checked]**) | 1–3 weeks, more than once | **$3,000–$20,000+** | At best equal to the free base models. |

The time that matters more than compute is ours: preparing the data (tokenising, tagging each song with
its system, removing duplicates and sound effects, holding songs back for testing) is about two builder
sessions, and judging results is Josh's listening time.

Running a tuned model afterwards costs nothing: it is the same size and speed as the base model.

### 2.5 Can we beat the competition?

Who the competition is:

- **Suno / Udio**: finished audio. Far ahead on sound; behind on control (no editable notes without a
  lossy extraction step) and now moving to licensed-only training.
- **General note models** (section 1.2): free, editable, generic in style.
- **LakhNES**: the one game-music note model with a public result; 2019; NES only; a research demo.
- **Chat models writing notes** (Claude, Qwen through ✦ Fill): flexible, slow per note, weak on rhythm.

Where we can honestly win:

- *"Write a part for my song that a real NES / Game Boy could play, and let me edit it."* Accurate
  captures, hardware-legal output, and a take loop already in the app. Nobody ships this.
- Multi-system style ("in SNES style", "in N64 style") from captures the public sets lack.

Where we will not: a model that composes whole, finished, great game soundtracks unaided. No note model
does that today, from any lab; our data and budget do not change that.

### 2.6 How we would measure "better"

Decide the test before training, on songs the model never saw (hold back whole games, not random songs,
or near-identical tracks leak across).

1. **Valid-take rate.** Share of takes that pass the app's own validator: on the grid, in the span, in
   range, chip-legal. Counted automatically.
2. **Copy check.** Longest run of notes in each take that matches any training song. A long match fails
   the take. This is both the quality guard and the legal guard.
3. **Distance from the real thing.** Fréchet Music Distance: a published score for how far a pile of
   generated MIDI sits from a pile of real MIDI **[checked: paper and Python package exist]**. Run per
   system against the held-back games. Lower is closer. Useful for comparing two of our own models;
   not a judge of whether music is good.
4. **Blind listening, by Josh.** Pairs of takes for the same task (same song, same span), unlabeled,
   from: stock model, tuned model, Qwen through ✦ Fill, and where it applies the real continuation.
   30 pairs or more. "Better" = he picks ours in at least two of every three pairs.
5. **Keep rate in the app.** Of takes generated, how many he keeps. The usage counter can record it.
   This is the measure that reflects actual use.

### 2.7 Staged path

**Stage 0 — try the stock model. Cost $0, about one session. Needs Josh's OK for one ~1.5 GB download
and a Python environment on the Mac.**
Install the Anticipatory Music Transformer (medium) beside the stem splitter's environment. On scratch
songs only, ask for a missing part over 8 bars, twenty times. Record seconds per take and the valid-take
rate. Josh listens to ten. Outcome: we learn whether a note model is worth wiring in at all, before any
training or legal question arises.

**Stage 1 — the cheap training experiment. Cost $0–5, about two sessions. Private; nothing shared.**
Prepare the NES and Game Boy captures (868 songs; hold back 3 games). Train one LoRA. Run measures 1–4
from section 2.6: stock against tuned. Outcome: a yes or no on "does tuning on our captures audibly
help", with numbers and Josh's blind picks.

**Stage 2 — wire it in, if stage 0 passed. About three to four sessions across web, native and bridge.**
The bridge job, the `write_part` action, the validator, takes into the existing Next list, Help and
docs per the shipping checklist. Ship with the **stock** model: no data question attached.

**Stage 3 — the fuller fine-tune, if stage 1 passed. Cost $10–50.**
All systems with a system tag, more captures from the backlog, a second base model for comparison
(MIDI-RWKV or Moonbeam), the copy check tightened.

**Stage 4 — the decision that is Josh's, with a lawyer.**
Whether a model tuned on game captures may ship in the apps or be shared, or whether the shipped model
is tuned only on clean data (section 2.2) while the capture-tuned one stays a private tool.

Not on the path: from-scratch training (options B and C).

---

## Stage 0 results (2026-12-04, Josh #1775)

**It works.** Stock AMT medium (`stanford-crfm/music-medium-800k`, Apache-2.0 confirmed on the model
card, ungated, 1.44 GB) ran on the M1 Max's GPU (PyTorch MPS) and wrote usable parts for all three test
songs. Twelve takes; Josh has not listened yet.

**Setup.** Everything is in `~/work/night-roll/models/amt/` (venv, repo clone, weights, scripts, takes);
nothing installed outside it. Takes and a README on opening them: `models/amt/takes/`.
Script: `models/amt/scripts/run_stage0.py`; raw numbers: `takes/results.json`.

**Inputs** (scratch copies of captures, not Josh's songs). One part removed in bars 5 through 12; bars
1 through 4 of that part given as a start; the other parts given in full as "controls".

| song | removed part | original notes in bars 5 through 12 |
|---|---|---|
| NES, Mega Man 2, Air Man | triangle (bass) | 62 |
| Game Boy, Pokémon Red, Route 1 | pulse2 (melody) | 65 |
| SNES, Super Mario World, Athletic | voice1 (bass) | 85 |

Plus one continuation per song: bars 1 through 8 given, AMT writes all parts for bars 9 through 16.

### Speed (M1 Max, MPS, fp32)

- Load: 0.5 s once the weights are on disk.
- **Infill takes: 30 to 78 s each (0.63 to 0.99 s per written note).** NES 71, 41, 40 s; Game Boy 50,
  30, 38 s; SNES 78, 49, 47 s.
- **Continuation (all parts, 8 bars): 197 to 256 s** (204 to 268 notes, about 1 s per note).
- One model step at full context is about 215 ms; each note costs 3 steps. fp16 was no faster; CPU was
  6× slower. The repo's sampler re-reads the whole 1,024-token window for every step (no cache), so a
  cached sampler should cut this a lot **[unverified]**.

### Counts (no grading of the music)

"Song's pitch set" = the 12 pitch classes the original song uses anywhere; no key is named.

| take | notes | in song's pitch set | in the part's original range | same-onset clashes | overlaps* | in chip range |
|---|---|---|---|---|---|---|
| NES triangle 1 / 2 / 3 | 72 / 62 / 61 | all | all | 0 / 0 / 0 | 16 / 14 / 12 | all (triangle 21–96) |
| Game Boy pulse2 1 / 2 / 3 | 73 / 48 / 59 | all | 71 / 38 / 59 | 0 / 0 / 0 | 6 / 6 / 5 | all (pulse 36–108) |
| SNES voice1 1 / 2 / 3 | 92 / 64 / 60 | all | 88 / 64 / 60 | 7 / 0 / 0 | 0 / 0 / 0 | n/a |
| NES continue (p1, p2, tri) | 36, 36, 68 (+64 noise) | all | all | 0 | 5, 5, 14 | all |
| Game Boy continue (p1, p2, wave) | 68, 40, 32 (+77 noise) | all | 62, 40, 11 | **32**, 0, 0 | 1, 1, 10 | all |
| SNES continue (v0–v3) | 91, 80, 57, 40 | all | 86, 80, 54, 39 | 0 | 2, 0, 5, 0 | n/a |

\* An overlap = a note still sounding when the next starts (a one-voice channel just cuts it). The
original parts count the same way: NES triangle 13, Game Boy pulse2 5, SNES voice1 0, because AMT
rounds to 10 ms. Same-onset clashes are real two-note chords on one channel and need fixing.

**Reading:**
- Every written note, in every take, uses a pitch class the song already uses. Note counts sit near the
  original's (NES 61–72 vs 62; Game Boy 48–73 vs 65; SNES 60–92 vs 85).
- **NES playability: all 3 triangle takes are playable as written**: one note at a time, all in range.
- Game Boy take 2 drifts below the melody's usual range (10 of 48 notes). The Game Boy continuation
  stacks chords on pulse1 (32 clashes) and moves the wave part out of its range (21 of 32 notes).
- So the validator planned for stage 2 (one note per channel, chip range) is needed for continuations
  and for some infill takes. Infill held up better than continuation.

### Problems hit (and fixed in the script, not in the repo)

1. **Default attention breaks the model.** In transformers 4.57 the default SDPA attention gives wrong
   output for this checkpoint (loss 6.9 per token vs 0.3–1.2; generation jumps straight to the end).
   Loading with `attn_implementation="eager"` fixes it. The repo pins transformers 4.29.2, which has
   no Python 3.13 build, so this matters for any install.
2. **Infill must match the README's format.** If the kept parts appear both as plain history and as
   controls, the model writes a chain of one-second rests (0 to 20 notes). With the kept parts given
   only as controls and the history holding only the part being written, every take filled the span.
3. **Parts are told apart only by MIDI program.** Captures carry no programs (or all the same one), so
   each part gets a stand-in General MIDI program before tokenising (pulse → square lead, triangle and
   bass → synth bass, …). Stage 2 needs a fixed table for this per system.
4. **Writing one part only:** the stock sampler may write any instrument. A mask at the note step keeps
   it to the removed part; no other constraint was added.
5. **Time is in seconds** (10 ms steps, at most 100 s per window). The takes are written back at the
   song's own tempo so bars line up; a song with tempo changes would need a tempo map.

### Not done yet

- Josh's listening (stage 0 asked him for ten). Stage 0 also called for twenty takes; this run made 12.
- Speed with a cached sampler.

**Next step: wire it in (stage 2)**: a bridge job that runs the infill script on the Mac, a
`write_part` action, the validator (one note per channel, chip range), and takes into the Next list. A
cached sampler first if 30–80 s per take is too slow to wait for.

---

## Sources

Models
- Anticipatory Music Transformer: [code](https://github.com/jthickstun/anticipation),
  [large weights](https://huggingface.co/stanford-crfm/music-large-800k),
  [small weights](https://huggingface.co/stanford-crfm/music-small-800k),
  [paper](https://arxiv.org/abs/2306.08620)
- MIDI-RWKV: [code and weights](https://github.com/christianazinn/MIDI-RWKV),
  [paper](https://arxiv.org/abs/2506.13001v2)
- MIDI-GPT: [paper](https://arxiv.org/html/2501.17011v2), [code](https://github.com/Metacreation-Lab/MIDI-GPT),
  [weights](https://huggingface.co/Metacreation/MIDI-GPT), [package](https://pypi.org/project/midigpt)
- Moonbeam: [paper](https://arxiv.org/abs/2505.15559),
  [project page](https://aim-qmul.github.io/moonbeam-midi-foundation-model)
- SkyTNT midi-model: [code](https://github.com/SkyTNT/midi-model),
  [weights](https://huggingface.co/skytnt/midi-model-tv2o-medium),
  [game-music LoRA](https://huggingface.co/skytnt/midi-model-tv2om-touhou-lora/tree/main)
- Aria: [code](https://github.com/EleutherAI/aria), [weights](https://huggingface.co/loubb/aria-medium),
  [paper](https://arxiv.org/html/2506.23869v1)
- Text2midi: [weights](https://huggingface.co/amaai-lab/text2midi), [paper](https://arxiv.org/abs/2412.16526v1)
- Midi-LLM: [paper](https://arxiv.org/html/2511.03942v1), [NeurIPS page](https://neurips.cc/virtual/2025/123799)
- MIDI-LLaMA: [paper](https://arxiv.org/html/2601.21740v1)
- NotaGen: [paper](https://arxiv.org/abs/2502.18008v3), [weights](https://huggingface.co/ElectricAlexis/NotaGen)
- ChatMusician: [weights](https://huggingface.co/m-a-p/ChatMusician), [paper](https://arxiv.org/abs/2402.16153);
  MuPT: [paper](https://arxiv.org/abs/2404.06393); MuseCoco: [paper](https://www.arxiv.org/abs/2306.00110)
- MusicLang: [code](https://github.com/MusicLang/musiclang_predict),
  [weights](https://huggingface.co/musiclang/musiclang-v2),
  [chord model](https://huggingface.co/musiclang/musiclang-chord-v2-4k)
- Magenta: [@magenta/music](https://npmjs.com/package/@magenta/music),
  [magenta.js announcement](https://magenta.tensorflow.org/js-announce)
- LakhNES: [paper](https://arxiv.org/abs/1907.04868), [code](https://github.com/chrisdonahue/LakhNES)

Data
- NES-MDB: [repo](https://www.github.com/chrisdonahue/nesmdb), [paper](https://arxiv.org/abs/1806.04278v1);
  NES-VMDB: [paper](https://arxiv.org/html/2404.04420v1)
- GigaMIDI: [dataset card](https://huggingface.co/datasets/Metacreation/GigaMIDI),
  [paper](https://arxiv.org/abs/2502.17726v1)
- Lakh MIDI: [page](https://colinraffel.com/projects/lmd/); MetaMIDI: [record](https://zenodo.org/record/5142664);
  PDMX (public-domain set; notes the licence doubts over Lakh and MetaMIDI): [paper](https://arxiv.org/html/2409.10831v2)

Measuring
- Fréchet Music Distance: [paper](https://arxiv.org/abs/2412.07948v2),
  [package](https://pypi.org/project/frechet-music-distance/); CLaMP 3: [paper](https://arxiv.org/html/2502.10362v2)

Law and industry
- US Copyright Office, Part 3 (pre-publication):
  [report](https://www.copyright.gov/ai/Copyright-and-Artificial-Intelligence-Part-3-Generative-AI-Training-Report-Pre-Publication-Version.pdf),
  [Skadden summary](https://www.skadden.com/-/media/files/publications/2025/05/copyright_office_weighs_in_on_ai_training_and_fair_use.pdf)
- Bartz and Kadrey: [Skadden](https://www.skadden.com/insights/publications/2025/07/fair-use-and-ai-training),
  [Goodwin](https://www.goodwinlaw.com/en/insights/publications/2025/06/alerts-practices-aiml-northern-district-of-california-judge-rules),
  [Authors Guild](https://authorsguild.org/news/meta-ai-ruling-meta-gets-technical-win-but-law-favors-authors/);
  settlement approval: [Jurist](https://www.jurist.org/news/2026/07/judge-approves-record-1-5-billion-settlement-involving-anthropic/),
  [Bloomberg Law](https://news.bloomberglaw.com/ip-law/anthropic-authors-1-5-billion-deal-receives-final-approval)
- Labels and Suno / Udio: [Music Business Worldwide](https://www.musicbusinessworldwide.com/universal-music-settles-udio-lawsuit-strikes-deal-for-licensed-ai-music-platform),
  [Billboard](https://billboard.com/pro/suno-warner-music-sign-ai-licensing-deal-settle-lawsuit/),
  [Hollywood Reporter](https://www.hollywoodreporter.com/music/music-industry-news/warner-music-group-settles-lawsuit-udio-1236431207/)
- GEMA v. OpenAI: [Council of Europe IRIS](https://merlin.obs.coe.int/article/10428);
  Getty v. Stability: [CMS case tracker](https://cms.law/en/gbr/publication/artificial-intelligence-and-copyright-case-tracker/united-kingdom-getty-images-us-inc-ors-v-stability-ai-ltd2)
- Nintendo and fan music: [Nintendo Life, 2022](https://www.nintendolife.com/news/2022/02/youtube-confirms-copyright-claims-on-gilvasunners-channel-were-from-nintendo),
  [Nintendo Life, cover musician](https://www.nintendolife.com/news/2022/06/youtuber-ends-metroid-prime-music-covers-after-nintendos-lawyers-call)

Prices
- [RunPod pricing](https://www.runpod.io/gpu-cloud/pricing),
  [Vast.ai guide](https://vast.ai/blog/how-much-does-it-cost-to-rent-a-gpu-in-the-cloud),
  [neurohive comparison](https://neurohive.io/en/guides/cloud-gpu-pricing/)

In this repo
- `docs/plans/2026-11-30-drum-generation.md` §6 (last week's model survey; several of its "unchecked"
  licences are now checked above)
- `docs/design/local-llm-design.md` (the adapter, ✦ Fill, `applyTake`, take chips)
- NIGHT-ROLL.md "Stems + notes from a recording — a Mac job" (the bridge-job pattern to copy)

Not confirmed today (also marked in place): any speed on the M1 Max; parameter counts for AMT medium,
MIDI-RWKV, MIDI-GPT, ChatMusician, MuseCoco, LakhNES; licences for MuPT, MuseCoco and the Magenta
checkpoints; Moonbeam's licence in its own repo; whether AMT fine-tunes cleanly with standard tools;
our token count; how many backlog rips would capture cleanly; whether public SNES / N64 / PS1 note sets
exist; the size and licences of opt-in chip music.
