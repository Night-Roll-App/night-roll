# How-to videos for every app (Josh #1339/#1340, 2026-12-01)

> **Replaced on 2026-12-24.** The video lists, the first batch and "How to record" below are out of date: use
> `2026-12-24-how-to-videos.md`. The tests notes and the acceptance-criteria side note here still stand.

Four Fable advisors, one per app. Question: which videos show each app's main features to users. One video may cover several features. Rules for every video: no real game or song titles, logos or rip sources; demo albums (Lantern Keep / NES, Pocket Tides / Game Boy, Glass Meridian / SNES), the Moonlight Sonata starter, built-in public-domain pieces or made-up songs only. Learning mode: nothing on screen names a key, meter or chord as a finding.

**Total proposed: 49 videos (Night Roll 15, Retro 12, Fretworks 14, Tuner 8). First batch: 20.**

## Night Roll (record in the native iPad app — the site lists Night Roll as native only)

| # | Title | Shows | Length | Priority |
|---|---|---|---|---|
| 1 | First look: open a song and play | pick an album + song, Play/Stop, roll scrolls, Roll / Tracks / Score | 40 s | 1 |
| 2 | Import your songs (v2 exists, v3 queued) | Import, zips from several systems, Jobs, My songs | 60 s | 1 |
| 3 | Scrub and loop (queued) | tap the ruler, drag a span, Cycle, speed, metronome, count-in | 45 s | 1 |
| 4 | Tracks and the mixer (absorbs "Track names") | names, mute/solo/hide, volume, pan, mixer | 60 s | 1 |
| 5 | Console sound or MIDI | Chip/MIDI switch, another instrument for a track, tap a note to hear it | 40 s | 2 |
| 6 | Edit a copy: write and fix notes | Edit a copy, pencil, lasso, move, resize, delete, undo | 75 s | 1 |
| 7 | Mark up a song | section band, text note, your own chord label, All notes (made-up song; the app names nothing) | 60 s | 2 |
| 8 | Drummer and Bassist | drums over some bars, Next / simpler / busier, a bass line, one undo | 60 s | 2 (after the cadence book ships) |
| 9 | Ask the AI to do it | "loop bars 9 through 12", "mute the bass", "add drums to bars 1 through 8" — actions only | 60 s | 1 |
| 10 | Connect your AI | Settings › AI | 40 s | later, once it ships |
| 11 | Hear the loop join | the repeat button, amber spans, drag an edge | 40 s | 3 |
| 12 | Score, tab and export | Score view, PDF / MusicXML / tab | 60 s | 2 |
| 13 | Versions: never lose work | drafts save themselves, Save Version, restore | 40 s | 2 |
| 14 | Add a recording as a track | import audio, it plays with the transport, align | 45 s | 3 |
| 15 | Export an album / download audio | bounce a song, whole album as one zip | 40 s | later, once it ships |

First batch: 1, 2, 3, 4, 6, 9. Left out on purpose: Publish to GitHub, the Mac bridge, stems (developer-only or need the Mac).

Tests note: no acceptance-criteria list (per-plan "Acceptance:" bullets, the 2026-10-22 parity checklist, help sheet). Web: ~727 vm + 40 Playwright, in CI. Native: ~1,010 unit + ~398 UI tests, **not in CI**. Gaps: native CI, real-file import end to end, a web play/seek smoke test, AI acting on a song against a fake server, web score/export. Nothing tests that audio sounds right.
## Night Roll Retro Player

Existing (branch howto-video): Import your songs, Track names, Scrub and loop. Catch: recorded from the 1.1 build — the scrub bar isn't in build 4 (in review), so don't publish the import and scrub videos against 1.0.

Demo albums only: Lantern Keep (NES), Pocket Tides (Game Boy), Glass Meridian (SNES).

| # | Title | Shows | Length | Priority |
|---|---|---|---|---|
| 1 | Your first minute | open, play the starter piece, piano roll, Library | 30 s | 1 — also the open Apple review video |
| 2 | Getting files onto your iPhone | Files app, iCloud, share sheet "Open in Retro Player" (no source shown) | 40 s | 1 |
| 3 | Import your songs (exists) | three zips, a card per album, play one | 45 s | 1 |
| 4 | Hear each channel | mute, solo, volume per channel: bass alone, drums down | 35 s | 1 |
| 5 | Up next, shuffle and repeat | album follows, jump, shuffle, repeat | 40 s | 1 |
| 6 | Track names come from the .m3u (exists) | why tracks show as numbers | 40 s | 2 |
| 7 | Lock screen and background play | lock-screen controls + title, music carries on | 30 s | 2 — real iPhone needed |
| 8 | Loops, fade and speed | loop count, fade, 50% speed with pitch kept | 40 s | 2 |
| 9 | Scrub and loop a section (exists) | drag, loop bars, ⏮ restarts | 40 s | 2, after 1.1 ships |
| 10 | Manage your Library | search, remove an album, re-import | 30 s | 2 |
| 11 | Long songs and big albums | streaming, import resumes, memory message | 40 s | 3, after 1.1 |
| 12 | The Help tab | ask "How do I import files?" | 25 s | 3 |

Make next: 1, 2, 4, 5; then 7, 8, 10.

Tests note: ~150 logic tests (vm, fake audio), good. Zero tests drive the real app; lock screen, background play, KeepAwake, share-sheet import were hand-checked once. Best first fix: turn the video driver into one muted simulator smoke test (import, play, Next, Prev, delete playing album).
## Night Roll Fretworks

No real song titles/brands; exercises, built-in public-domain pieces, made-up file names.

| # | Title | Shows | Length | Priority |
|---|---|---|---|---|
| 1 | Set up in one minute | first run: allow mic, cable or mic, tune, timing check, first exercise | 60–75 s | Must (real guitar) |
| 2 | Your first lesson | count-in, play with the white ring, stars, result card marks, Again/Up/Down | 75–90 s | Must — review video, part 1 |
| 3 | Show me: watch it first | Show me plays the position; what the dots mean; tap a dot to hear it | 60 s | Must |
| 4 | The Course and Today | Today's set, Next up, tempo moves up after two good runs, 12 keys | 75–90 s | Must — review video, part 2 |
| 5 | Learn a hard part slowly: Wait mode | run stops on the missed note; slow tempos | 60 s | Must |
| 6 | Fix your timing | timing strip, beat lane, rhythm exercises | 75–90 s | High |
| 7 | Scales, arpeggios and positions | pickers, Exercises list, favourites | 75 s | High |
| 8 | Four ways to read it | Fretboard / Tab / Score / Highway | 45–60 s | High |
| 9 | Play a whole piece | built-in piece, speed, loop bars, backing | 90 s | High |
| 10 | Bring your own music | open MIDI / MusicXML / Guitar Pro / tab, Part menu, tuning card | 75–90 s | Medium |
| 11 | Make it your guitar | tuning, frets, left-handed, tuner, Free mode | 60 s | Medium |
| 12 | Amp and pedals | amp head, knobs, pedals, reorder, cabinet | 60 s | Medium |
| 13 | (later) Ask the app | AI help — needs Apple Intelligence; not first batch | — | Later |
| 14 | It doesn't hear my guitar | input, sensitivity, Run setup again | 45 s | Medium, support-saving |

First batch: 1–5. Videos 1, 2, 5, 6 (and 14) are better with Josh actually playing; the rest can be simulator recordings.

Tests note: ~1,600 unit + ~205 UI behaviour tests, but almost all against the dev app; the store app gets 13. No real-guitar recordings as test fixtures. Metronome sheet has no UI test. **Possible stale test:** `ProdStripUITests.testNoAIButtonAndNoDevSettings` asserts the store app has no AI button, but the store app has shipped AI chat since 2026-11-28 — needs a check.
## Night Roll Tuner

Existing: 81 s Apple review video (nightrollapp.com/review/tuner/) — made for Apple, not teaching.

| # | Title | Shows | Length | Needs |
|---|---|---|---|---|
| 1 | Tune your guitar in a minute | open, allow mic, play each string, needle / green / "In tune" | 60 s | real guitar, device |
| 2 | Lock a string and hear its note | tap a peg to lock, hear the target tone, tune by ear | 40 s | real guitar, device |
| 3 | Drop D, open tunings and a capo | pick a tuning, pegs change, capo shifts targets | 50 s | simulator ok |
| 4 | Tuning a bass, and 7- or 8-string | bass tunings, low B, cable/interface vs mic | 50 s | real bass, device |
| 5 | Needle or strobe: fine tuning | strobe bands, Slow, history graph + freeze (+ "still settling") | 60 s | simulator ok |
| 6 | Check your intonation | 12th-fret harmonic vs fretted note, which way to move the saddle | 90 s | real guitar, device |
| 7 | When it won't hear you | sensitivity, input, A4 440/442, noisy rooms | 60 s | simulator ok |
| 8 | Make your own tuning | copy, change notes, delete + restore | 60 s | simulator ok |

Tests note: big suite (~143 logic + 74 app + 81 UI + 118 shared-ear), all scripted sound on one iPad simulator. No acceptance-criteria list. Not covered: first launch / mic permission, real mic or instrument (4 unticked device checks in open-items), iPhone layout, sensitivity UI. Recording videos 1, 2, 4, 6 on a real device doubles as those device checks.

## How to record

- **Simulator, Claude records** (muted, background priority, per how-to video rules): most tap-through videos — Night Roll 1–9, 11–13; Retro 1, 2, 4, 5, 8, 10, 12; Fretworks 3, 4, 7, 8, 9, 10, 11, 12; Tuner 3, 5, 7, 8. Blocked until the Mac reboot (simulator audio crash, Q58).
- **Real device + Josh playing**: Tuner 1, 2, 4, 6; Fretworks 1, 2, 5, 6, 14; Retro 7 (lock screen). These double as the missing real-microphone / real-phone checks.
- **Version catch:** the existing Retro videos show the 1.1 scrub bar; don't publish them against 1.0.
- **Review videos still open on the checklist:** Retro video 1 and Fretworks videos 2 + 4 serve as those.

## Acceptance criteria (side note)

No app has a written acceptance-criteria list; all four suggest the same light format: `docs/acceptance.md`, one line per criterion with an ID (e.g. `TUNE-02 | a note held within 2 cents for half a second shows "In tune" | auto`), tests cite the ID, a small checker lists criteria with no test, and a `video` column links criteria to the videos that show them. Not started; queued for Josh's say-so.

Found along the way:
- Fretworks: `App/UITests/Prod/ProdStripUITests.swift` `testNoAIButtonAndNoDevSettings` asserts the store app has no AI button, but the store app has shipped AI chat since 2026-11-28 — check whether it fails or tests the wrong thing.
- Night Roll native tests have no CI.
- Retro Player: zero tests drive the real app; first fix is turning the video driver into one muted simulator smoke test.
