# Night Roll Retro Player — App Store listing draft (2026-11-28)

App Store record: Apple ID 6840432330, bundle id `com.joshcough.nightroll.player`,
SKU `nightroll-player`. Build plan: 2026-11-28-retro-player.md. Research:
2026-11-28-player-app-report.md (price, 4.3 risk, wording), 2026-11-28-free-game-music.md.

Rules this draft follows: formats and sound-chip names only as compatibility;
no console maker names, no game titles, no "emulator", no link to any archive,
nothing bundled but public-domain piano pieces.

## Name (30 max)
Night Roll Retro Player   (23)

## Subtitle (30 max)
Chip music with a piano roll   (28)

Alternatives: "See every note of chip music" (28), "Chiptune player, note by note" (29).

## Price
$2.99 paid upfront (report §4); revisit at 60 days. Not in an App Bundle yet.

## Category
Music (primary), Entertainment (secondary).

## Promotional text (170 max)
Import your own chip-music files and watch every note: a piano roll that scrolls with the music, per-track mute and solo, loop count and fade, and lock-screen controls.   (168)

## Description
Night Roll Retro Player plays the sound-chip music files you already have and shows you every note while it plays.

Open a file and the music becomes a piano roll: each track in its own color, a playhead that follows the song, and a Fall view where notes drop onto a keyboard as they sound. Mute a track to hear what is underneath, solo the bass line, turn the drums down. Nothing you do changes the file.

PLAYS
• NSF, NSFe, GBS, SPC, VGM, VGZ, PSF, PSF2, USF and MIDI files
• Zip archives of them — the whole set and its playlist in one import
• The original sound-chip data, played back by our own sound engine

LISTEN YOUR WAY
• Library of your imports, organized by set, with search
• Queue, shuffle, repeat all or one
• Loop count (1, 2, 3 or forever) and fade length for songs that loop
• Speed from 25% to 200% with the pitch kept
• Per-track mute, solo and volume
• Background playback, lock-screen and headphone controls

YOUR FILES, YOUR DEVICE
Import from Files or any app's share sheet. Everything stays on your iPhone or iPad: no account, no tracking, no downloads, no ads. The app comes with four public-domain piano pieces (Bach, Beethoven, Satie) so there is something to play on first launch; all other music is what you bring.

## Keywords (100 max, comma-separated, no spaces)
chiptune,nsf,spc,gbs,vgm,psf,usf,midi,8-bit,16-bit,retro,piano roll,soundtrack,music player,loop
(96 characters)

## What's New (1.0)
First release.

## Support / marketing URL
Same support page as the Night Roll store listing (no repo link).

## Privacy
Data Not Collected. The player makes no network requests of its own (the packaged bundle has no site, no repo, no AI).

## Age rating
4+ (no user-generated content shared, no web access).

## App Review note
A listening-only app for iPhone and iPad. It plays sound-chip music files and MIDI files that the user imports from Files or the share sheet (NSF, GBS, SPC, VGM, PSF, PSF2, USF, MIDI, or a zip of them), and shows the notes on a piano roll while they play.

The app ships no third-party music: the only bundled tracks are four public-domain classical piano pieces (Bach, Beethoven, Satie), credited in About. It offers no downloads, has no in-app catalog or browser, and links to no file archive or website. Everything the user imports stays on the device.

To test without your own files: open the Library (top-left), tap Starters, then tap a track. Lock the device to see the lock-screen controls.

Our iPad app Night Roll is a different product (a music editor: composing, annotation, export); this app has none of that and runs on iPhone.

## Screenshots (to make)
iPhone 6.9" (1320×2868) and iPad 13" (2064×2752), from homebrew or the starters only — never a commercial soundtrack:
1. A song playing in Roll view (starter, colors per track)
2. Fall view on the keyboard
3. Library with search
4. Tracks sheet (mute / solo / volume)
5. Settings (loop count, fade) + lock-screen controls

## DRAFT — changes for the build with on-device help (not in effect)

Built on branch `retro-ai` (docs/plans/2026-11-29-retro-player-ai-help.md). Nothing above changes, and no store
build with the Help tab's Ask field goes to review, until Josh has used it on his own devices. When he says go,
apply these to the sections above:

- **Description**, new bullet: "Ask how to import files, set the loop count or use Up next — answered on your
  device, from the app's own Help."
- **Description**, existing text: remove the Fall view sentence (the player has no Fall view since #1229) and
  screenshot 2.
- **Privacy** line becomes: "Data Not Collected. The player makes no network requests of its own (the packaged
  bundle has no site and no repo). Its Help tab can answer questions with the AI built into the device; the
  question and the answer stay on the device and are not stored."
- **App Review note**, replace "credited in About" with "credited at the bottom of the Help tab", and add:
  "The Help tab has an Ask field on devices that support Apple's on-device Foundation Models framework (iOS 26
  or later, Apple Intelligence on). It answers questions about using the app, only from the app's own Help
  text; it runs entirely on the device, sends nothing anywhere, keeps no history, and has no account. It does
  not suggest where to get music or game files: such a question gets a fixed reply and is never sent to the
  model, and any answer containing a web address is replaced. To test: open the Library, tap the Help tab, tap
  'How do I import files?'. On a device without the model the tab is a searchable Help page."
- **Age rating**: re-answer the questionnaire if it asks about AI-generated content (answers are short,
  grounded in the Help text, with the system model's own safety filters).
- Before submitting: read Apple's acceptable-use requirements for the Foundation Models framework once more.
- Wording Josh can veto: the line shown when the model is switched off names "Apple Intelligence" ("Turn on
  Apple Intelligence in Settings to ask questions here."); everywhere else the app says "the built-in AI".
