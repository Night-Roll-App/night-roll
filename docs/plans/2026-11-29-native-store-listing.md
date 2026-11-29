# Night Roll (native iPad app) — App Store listing text (2026-11-29)

App: Night Roll, bundle com.joshcough.nightroll.native, repo night-roll-ipad (master), App Store Connect state PREPARE_FOR_SUBMISSION. Prepared only: nothing here was uploaded or entered in App Store Connect.

Positioning follows the website (night-roll-site/night-roll/index.html): eyebrow "Retro music studio · DAW · AI tutor", headline "Make the music you grew up on." Features named are the ones the store (Release, `STORE`) build keeps, checked against night-roll-ipad HELP.md, Sources/Edition.swift, Sources/AI/AIServer.swift and SettingsViews.swift. No game, console maker, publisher or competitor name appears anywhere below (formats are named by file type only). Character counts were computed with a script, not estimated.

Screenshots: docs/store/native/screenshots/ (iPad 13", 2064×2752 portrait, the Release/STORE build in an iPad Pro 13-inch (M5) simulator, iOS 27.2, status bar 9:41; nothing was played). The song is Blades Under a Red Moon, an original song by Josh Cough, shown read-only from a simulator copy:
1. 01-roll.png: piano roll with section and chord bands, six channel tracks.
2. 02-score.png: engraved score, bars 1-2.
3. 03-tracks-mixer.png: one lane per track, mixer docked at the bottom.
4. 04-ai-panel.png: AI panel open on the song chat with its greeting (a placeholder server address was set for the shot so the "needs a server" banner, which names two third-party server products, is not in frame; nothing was typed or sent).
5. 05-annotations.png: All notes window docked beside the roll (key, tempo, tracks, meter, sections).
No import-screen shot: the import hub opens only by a tap and the simulator was driven by launch settings only (no UI automation run). Add one later if wanted.

## Subtitle (≤30)

**Retro music studio & AI tutor** (29)

Alternatives: "Retro music DAW and AI tutor" (28), "Make the music you grew up on" (29).

## Promotional text (≤170)

```
Make the music you grew up on. Bring in the game soundtracks you own: every chip channel becomes its own track to loop, slow down, study, re-voice and build on.
```

(160 / 170)

## Description (≤4000)

```
Make the music you grew up on.

Night Roll is a retro music studio for iPad: a piano roll, a score and a mixer built for video-game music, with an AI tutor and co-composer you connect yourself. Bring in the game soundtracks you own, take them apart voice by voice, learn how they were made, then write your own.

YOUR GAME MUSIC, ONE TRACK PER CHANNEL
Import game-music files from your own collection: NSF, GBS, SPC, PSF, PSF2 and USF files are read note by note, and every sound channel becomes its own track in its own color. The pulse waves, the triangle bass, the noise drums, each sample voice. Play a song with its own sound-chip voices, then mute, solo and re-voice any channel. VGM and VGZ files are read note by note and play on instrument voices. Pick a whole set at once, with its playlist when it has one, and the tracks arrive named and in order. Night Roll ships no game music and links to no file archives; you bring files you already have.

SEE EVERY VOICE
Each song appears as a piano roll, as an engraved score, or as one lane per track. Tap a note to read its name, bar and beat. Lasso a group of notes to list them, on any song, even one you can't edit. Pinch to zoom. The view follows the music or stays where you left it.

PRACTICE
Loop any span from the ruler, or set loop points A and B. Play from 50% to 150% speed. Turn on the metronome with accents, subdivisions and a one-bar count-in. Hear a loop's seam: the bars before the jump and the bars after it, back to back. The mixer sets volume, pan, mute, solo and instrument for every track. Music keeps playing when you leave the app.

MARK WHAT YOU HEAR
Add sections, chords (with Roman numerals if you like), keys, meter and tempo changes, loop points, a pedal point and free notes, each anchored to a beat and saved with the song. Learning mode is on by default: the app does not name keys, chords or meters for you, and a lasso lists the notes and nothing more until you ask. Normal mode shows estimates, labelled as estimates, and never writes one into your annotations without a tap.

WRITE YOUR OWN
Start a new song or edit a copy of any song. Pencil notes onto a grid, move, resize and delete them, change velocity, quantize and transpose, with undo and redo. Insert chords, play on the on-screen piano or guitar neck or a MIDI keyboard. The Drummer and the Bassist sketch a part from the structure you declared. Edits save by themselves; Save Version keeps a snapshot you can restore.

AN AI TUTOR AND CO-COMPOSER
Open the AI panel and talk to your song. It sees the bars in view, your selection and your annotations, so "bar 9" means your bar 9. Ask it to write notes, run the Drummer or the Bassist, insert bars, mute a track, mark a section or play a passage, and it acts in the app; every edit is one undo step. When you ask it to write, it does exactly that. In Learning mode it won't hand you the answers about a song you're studying: ask what a chord is and you get a hint first.
The AI is optional and yours to connect: type the https address of an AI server you run (a model server on your own computer that speaks the common chat-completions format, or a compatible bridge) in Settings, AI. Night Roll ships no AI key and runs no AI service. With no server set, the app's help chat answers questions about Night Roll on the iPad itself, using Apple's on-device model on iPads with Apple Intelligence; it does not edit songs.

IMPORT AND EXPORT
Open MIDI files, audio files (wav, mp3, m4a, aif, flac) and SoundFont (.sf2) banks. Export a song's score as a PDF, MusicXML (opens in common notation and tab editors), plain-text tab or MIDI, per part or as one file, Letter or A4.

STARTER SONGS
Four public-domain piano pieces come with the app, annotated as demo material: Bach's Prelude in C, Satie's Gymnopedie No. 1, Beethoven's Fur Elise and the first movement of the Moonlight Sonata.

No account. No ads. No tracking. Your songs stay on your iPad; the AI talks only to the server you set.
```

(3986 / 4000)

## Keywords (≤100)

```
chiptune,8-bit,16-bit,piano roll,daw,midi editor,composer,sheet music,musicxml,soundfont,transcribe
```

(99 / 100). Words already in the name and subtitle (night, roll, retro, music, studio, AI, tutor) are left out; Apple indexes those anyway.

## What's New

```
First release of Night Roll for iPad.
```

## Unchanged from 2026-11-28-store-listings.md

Name "Night Roll", category Music / Education, price $4.99, age-rating answers (messaging/chat: Yes, for the AI chat), privacy label "Data Not Collected", copyright 2026 Josh Cough. Support URL: https://nightrollapp.com/support/ (the store build's About links there, Sources/Edition.swift `Site.supportURL`). Review notes: docs/plans/2026-11-29-review-notes-native.md.
