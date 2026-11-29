# App Store Connect listing text, four iPad apps (draft, 2026-11-28)

Written from each repo's README, HELP, project.yml and tools/check-release.sh. Describes only what the store build keeps. Character counts are computed, not estimated. Nothing here names a game, a console maker, a publisher or a tab-site; checked by script against a list of those words.

## Read first: names in the store builds

| App | Home-screen name enforced by check-release.sh | Bundle id |
|---|---|---|
| Night Roll Web (night-roll-app) | Night Roll Web | com.joshcough.nightroll.web |
| Night Roll (night-roll-ipad, native) | Night Roll | com.joshcough.nightroll.native |
| Night Roll Fretworks (night-roll-guitar, Prod) | Night Roll Fretworks | com.joshcough.nightrollguitar.release |
| Night Roll Tuner | Night Roll Tuner | com.joshcough.nightrolltuner |

The brief assumed the web app is "Night Roll" and the native app needs a different name. The binaries say the opposite: the native app is "Night Roll" and the web shell is "Night Roll Web" (its icon has a WEB strip). I used the binary names. App Store Connect names must be unique and can differ from the home-screen name, so if the web app's record is already "Night Roll", swap: web "Night Roll", native "Night Roll Native". The descriptions work either way.

The guitar app is "Night Roll Fretworks", not "Night Roll Guitar". Another store app named Fretworks exists (docs/research/2026-10-18-branding.md); the prefix keeps it distinguishable but it was rated medium risk.

## 1. Night Roll Web (the web app in an iPad shell, repo night-roll-app)

Build facts: Bundle id com.joshcough.nightroll.web. Home-screen name in the binary: "Night Roll Web" (tools/check-release.sh fails the build if it is anything else; the icon carries a WEB strip). Devices: iPhone and iPad (TARGETED_DEVICE_FAMILY 1,2).

**Name** (30): Night Roll Web (14 chars)
Alternative: Night Roll (if you want the web edition to hold the plain name; then App 2 becomes "Night Roll Native")

**Subtitle** (30), two options:
- Study music note by note (24 chars)
- Piano roll and score studio (27 chars)

**Category**: Music (primary), Education (secondary)

**Price**: $4.99 (USA base; other territories auto-equalized).

**Age rating answers**: All content questions None (violence, sexual content, profanity, horror, mature themes, alcohol/tobacco/drugs, gambling, contests). Medical/health: No. Unrestricted web access: No. User-generated content shared with others: No. Messaging/chat: YES, because the app contains an AI chat that returns free text from a model the user chooses (honest answer; Apple sets the resulting rating, expected 12+ or higher). In-app purchases: none. Ads: none. Parental controls / age assurance: not used.

**Privacy nutrition label**: Data Not Collected. No account, no ads, no tracking, no analytics, no third-party SDKs.

**Promotional text** (170):

Open a song, see every voice on a piano roll or engraved score, loop it, slow it down and mark the sections and chords you hear. Import your own files.

(151 / 170 chars)

**Description** (4000):

```
Night Roll is a piano roll and a score for studying music one voice at a time.

SEE EVERY VOICE
Open a song and each track appears as bars on a piano roll, as an engraved score, or as one lane per track. Tap a note to hear it and read its pitch, bar and beat. Lasso a group of notes to list them. Pinch to zoom. The view can follow the music or stay where you left it.

PRACTICE TOOLS
Loop any span from the ruler. Play a song from 25% to 200% of its tempo with the pitch unchanged. Turn on the metronome (any meter, accents, subdivisions, tap tempo) and a one-bar count-in. Hear a loop's seam: the bars before the jump and the bars after it, back to back. Mute, solo, color and re-voice any track in the mixer.

MARK WHAT YOU HEAR
Add sections, chords, keys, meter and tempo changes, loop points and free notes, each anchored to a beat. They are saved beside the song in a plain-text file you own. Learning mode is on by default: the app does not name keys, chords or meters for you. A lasso lists the notes and nothing more until you ask for a check. Switch to Normal mode in the View menu and the app shows estimates, labelled as estimates, and never writes one into your annotations without a tap.

WRITE YOUR OWN
Start a new song and pencil notes onto a grid. Change velocity, quantize, transpose, divide, split and join. Insert chords, play on the on-screen piano or guitar neck (or a MIDI keyboard), and add a recording as an audio track. The Drummer and the Bassist sketch a part from the structure you declared. Your undo history survives closing the app.

IMPORT YOUR OWN FILES
Open MIDI files (.mid, .midi, .kar, .rmi), audio files (wav, aiff, mp3, m4a) and SoundFont (.sf2) banks. Chip-music sound files (NSF, GBS, SPC, VGM, PSF, USF and related formats) are read note by note and become songs you can study. Night Roll ships none of these files; you bring your own.

SAVE AND EXPORT
Songs and annotations stay on your iPad, or in a folder you choose in Files. Export the score as printable pages, MusicXML or text tab. Publishing to a GitHub repository of your own, with your own token, is optional.

AN AI ASSISTANT YOU CONNECT YOURSELF
Optional. Connect your own OpenAI-compatible server, or use a small model that runs inside the app, and ask about the song that is open. It gives hints first and does not name keys, chords or meters unless you ask. Nothing is connected until you set it up. Notifications come from your own server when you connect one.

STARTER SONGS
Four public-domain piano pieces come with the app, annotated as demo material: Bach's Prelude in C, Satie's Gymnopedie No. 1, Beethoven's Fur Elise and the first movement of the Moonlight Sonata.

No account. No ads. No tracking. Music keeps playing when you leave the app.
```

(2758 / 4000 chars)

**Keywords** (100):

```
music theory,midi editor,sheet music,chiptune,8-bit,ear training,transcription,annotate,loop,sf2
```

(96 / 100 chars)

**What's New**: First release.

**Support URL**: https://night-roll-app.github.io/night-roll/

**Privacy policy URL**: https://night-roll-app.github.io/night-roll/privacy.html  (see Missing: this page covers only the web site and the Night Roll iPad apps)

**Copyright**: 2026 Josh Cough

**App Review notes**:

```
No login, no account, no server. Everything runs from files bundled in the app; there is no remote code.
How to see it work: open File > Open, choose the starters album, pick a piece and press Play. Tap the roll/score switch (bottom left) to see the engraved score. Select a bar range on the ruler, tap + Note, choose Chord or Section to see annotations.
Import: File > Import accepts .mid files, audio files and sound files the user owns. The app ships no game music and no third-party songs; the four starters are public-domain pieces transcribed by us.
Microphone: asked only if the user records an audio track or dictates a note (iOS speech recognition). Nothing is uploaded.
Optional features that need the user's own setup and are off by default: publishing to the user's own GitHub repository (needs their token) and the AI assistant. The AI needs the user's own model: either an OpenAI-compatible server address they enter, or a small in-app model. The app ships no key and runs no service, so the reviewer will see no AI answers unless one is connected; the rest of the app needs no setup. The AI asks about the open song, gives hints first and does not name keys or chords unless asked. Notifications come only from the user's own server when connected.
```

**Screenshot shot list** (iPad 13 inch, 2064x2752 or 2048x2732; public-domain starters or the app's own content only; none shows a game, a console or a third-party song):
1. Starter piece on the piano roll with section and chord bands showing (Bach's Prelude in C, annotated).
2. The same bars as an engraved score (use the roll/score switch).
3. Tracks view of the Moonlight Sonata with the mixer open (mute, solo, colors).
4. A lasso over several notes with the note list in the strip (Learning mode on, no chord name shown).
5. The edit row in a new scratch song: pencil, grid, the Insert chord sheet open.
6. File > Import hub showing the list of file kinds (MIDI, sound files, SoundFont, audio).


## 2. Night Roll (native SwiftUI iPad app, repo night-roll-ipad)

Build facts: Bundle id com.joshcough.nightroll.native. Home-screen name in the store binary: "Night Roll" (tools/check-release.sh enforces it; project.yml NR_DISPLAY_NAME). The debug build is "NR Native Dev". iPad only (TARGETED_DEVICE_FAMILY 2). Min iOS 17.

**Name** (30): Night Roll (10 chars)
Alternative: Night Roll Native (if App 1 keeps the plain name; also change NR_DISPLAY_NAME and the check in tools/check-release.sh, or leave the home-screen name and only change the App Store name)

**Subtitle** (30), two options:
- Native piano roll and score (27 chars)
- Piano roll, score, practice (27 chars)

**Category**: Music (primary), Education (secondary)

**Price**: $4.99 (USA base; other territories auto-equalized).

**Age rating answers**: All content questions None (violence, sexual content, profanity, horror, mature themes, alcohol/tobacco/drugs, gambling, contests). Medical/health: No. Unrestricted web access: No. User-generated content shared with others: No. Messaging/chat: YES, because the app contains an AI chat that returns free text from a model the user chooses (honest answer; Apple sets the resulting rating, expected 12+ or higher). In-app purchases: none. Ads: none. Parental controls / age assurance: not used.

**Privacy nutrition label**: Data Not Collected. No account, no ads, no tracking, no analytics, no third-party SDKs.

**Promotional text** (170):

A native iPad piano roll and score for studying music. Loop, slow down, mark sections and chords you hear, write your own, and import your own MIDI and sound files.

(164 / 170 chars)

**Description** (4000):

```
Night Roll is a piano roll and a score for studying music, built natively for iPad.

OPEN A SONG, SEE EVERY VOICE
The sidebar lists albums and My songs. Open a song and each track appears on a piano roll, as an engraved score, or as one lane per track. Tap a note to read its name, bar and beat and hear it. Under a chord label you wrote, the note is spelled by its place in that chord. Lasso a group of notes to list them.

PRACTICE
Loop any span. Play at 50% to 150% speed. Use the metronome with accents and subdivisions and a one-bar count-in. Set loop points A and B, or hear a loop's seam: the bars before the jump and the bars after it, over and over. The mixer sets volume, pan, mute, solo and instrument for every track. Music keeps playing when you leave the app.

MARK WHAT YOU HEAR
Add sections, chords, keys, meter and tempo changes, loop points, a bass pedal point and free notes, each anchored to a beat. They are saved with the song. Learning mode is on by default: the app does not name keys, chords or meters for you, and a lasso lists the notes and nothing more. Normal mode (View > Mode) shows estimates labelled as estimates. The circle of fifths and a pitch finder are in the View menu.

WRITE AND EDIT
Published pieces are read-only. Tap Edit a copy to make your own, then add, move, resize and delete notes, change velocity, undo and redo, and choose the grid. Edits save by themselves; Save Version keeps a snapshot and Versions restores one of the last 20. The Drummer and the Bassist sketch a part from the structure you declared. Play on the on-screen piano or guitar neck, or a MIDI keyboard.

IMPORT YOUR OWN FILES
Open MIDI files from Files or the import screen. Import audio files (wav, mp3, m4a, aif, flac) and SoundFont (.sf2) banks. Chip-music sound files (NSF, GBS, SPC, VGM, PSF, USF and related formats) are read note by note and become songs you can study. Night Roll ships none of these files; you bring your own. Songs exported from the web version of Night Roll can be copied in too.

EXPORT
Export a song's score as a PDF, MusicXML (opens in Guitar Pro and MuseScore), text tab, or MIDI. Choose which parts, per part or as one file, Letter or A4. Nothing is added for you: a key signature appears only where you declared one.

AN AI ASSISTANT YOU CONNECT YOURSELF
Optional. Ask about the song that is open. It uses Apple's on-device model on devices with Apple Intelligence, or a server address you enter. It gives hints first and does not name keys, chords or meters unless you ask. Notifications come from your own server when you connect one.

STARTER SONGS
Four public-domain piano pieces come with the app, annotated as demo material: Bach's Prelude in C, Satie's Gymnopedie No. 1, Beethoven's Fur Elise and the first movement of the Moonlight Sonata.

No account. No ads. No tracking. Your songs stay on your iPad.
```

(2863 / 4000 chars)

**Keywords** (100):

```
music theory,midi editor,sheet music,chiptune,8-bit,ear training,transcription,annotate,musicxml
```

(96 / 100 chars)

**What's New**: First release.

**Support URL**: https://night-roll-app.github.io/night-roll/

**Privacy policy URL**: https://night-roll-app.github.io/night-roll/privacy.html  (see Missing: this page covers only the web site and the Night Roll iPad apps)

**Copyright**: 2026 Josh Cough

**App Review notes**:

```
No login, no account, no server. Everything is bundled; the app works fully offline.
How to see it work: the sidebar lists the starter album; open a piece and press Play (the big button in the bottom bar). Open View to switch between roll, score and tracks. Tap Edit a copy to try editing, then the Edit switch.
Import: File > Import accepts .mid files, audio files, SoundFont banks and sound files the user owns. The app ships no game music and no third-party songs; the four starters are public-domain pieces transcribed by us.
Microphone/speech permissions are requested only if the user dictates; nothing is uploaded.
AI assistant (optional): on Apple Intelligence devices it uses Apple's on-device model with no setup (Settings > AI); otherwise the user enters their own server address. The app ships no key and runs no AI service. It asks about the open song, gives hints first and does not name keys or chords unless asked. Notifications come only from the user's own server when connected.
```

**Screenshot shot list** (iPad 13 inch, 2064x2752 or 2048x2732; public-domain starters or the app's own content only; none shows a game, a console or a third-party song):
1. Starter piece on the piano roll with section and chord bands and the bottom transport bar.
2. The engraved score view of the same bars.
3. Tracks view with the mixer sheet open (volume, pan, mute, solo).
4. Annotation window docked beside the roll with a chord band selected.
5. Edit a copy: the edit row, the grid and the velocity lane.
6. The export sheet with Pages, MusicXML, Tab and MIDI ticked and the part chips.


## 3. Night Roll Fretworks (guitar practice, repo night-roll-guitar, target NightRollGuitarProd)

Build facts: Bundle id com.joshcough.nightrollguitar.release. Store home-screen name: "Night Roll Fretworks" (App/project.yml and tools/check-release.sh enforce it; the lead's brief called it Night Roll Guitar). The Prod target DOES include the amp (AmpCore + AMP flag, 2026-10-25). Prod now ships the optional AI assistant. Not in Prod: the Mac bridge, speech recognition, the take upload, the debugging settings. iPad only. Min iOS 17. Built-in sounds: GeneralUser GS SoundFont; fonts Bravura.

**Name** (30): Night Roll Fretworks (20 chars)
Alternative: Night Roll Guitar Practice (the market scan rates it clean; "Fretworks" alone is taken by another app, "Night Roll Fretworks" is medium risk, docs/research/2026-10-18-branding.md)

**Subtitle** (30), two options:
- Guitar practice that listens (28 chars)
- Arpeggio and scale practice (27 chars)

**Category**: Music (primary), Education (secondary)

**Price**: $14.99 one-time (USA base; other territories auto-equalized).

**Age rating answers**: All content questions None (violence, sexual content, profanity, horror, mature themes, alcohol/tobacco/drugs, gambling, contests). Medical/health: No. Unrestricted web access: No. User-generated content shared with others: No. Messaging/chat: YES, because the app contains an AI chat that returns free text from a model the user chooses (honest answer; Apple sets the resulting rating, expected 12+ or higher). In-app purchases: none. Ads: none. Parental controls / age assurance: not used.

**Privacy nutrition label**: Data Not Collected. No account, no ads, no tracking, no analytics, no third-party SDKs.

**Promotional text** (170):

Play arpeggios and scales and get graded on pitch and timing, note by note. Tempo ladder, your own MIDI, MusicXML and Guitar Pro files, tab and score views, tuner.

(163 / 170 chars)

**Description** (4000):

```
Night Roll Fretworks listens to your guitar and tells you what happened: which note you played, how many cents off it was, and in a drill, which notes were right and which were early, late, wrong or missed.

HOW A PRACTICE RUN WORKS
Pick an arpeggio or a scale, a root and a position on the neck. Press Show me to watch a hand finger it, or Start for a count-in and a graded run. Every note is checked for pitch and for timing. You get one to three stars, the counts, and a lane with a mark for each note. The same marks sit on the fretboard so you see where it went wrong. The result card says what held a pass back.

TEMPO LADDER
Two-star passes move you up the ladder from 40 beats a minute toward 300. Choose quarters, 8ths, triplets or 16ths, a plain rhythm, rest bars or a ladder through all four, and repeat 1, 2, 4, 8 or until you press Stop. Wait mode keeps the tempo and holds until you play the next note.

WHAT YOU CAN PLAY
Arpeggios (major, minor, maj7, m7, 7) in CAGED shapes. Scales from major, minor and the pentatonics through the modes, melodic and harmonic minor families, bebop, symmetric, Japanese and more, in fingered positions. Diatonic chords, a one-note timing drill and rhythm patterns. A course of nine units takes each exercise through all 12 keys, and Today gives you a short set for the day.

SEE IT FOUR WAYS
Fretboard, tab, score or highway, where the notes come toward the board with their fret numbers. Choose 15, 21, 22 or 24 frets, left-handed mode, inlay style and other tunings. Progress is kept for each tuning.

YOUR OWN MUSIC
Open MIDI, MusicXML, Guitar Pro (.gp, .gp5) and text tab files from Files. Practice the whole song or drag across the bar strip to loop any bars, at 10% to 200% of its tempo. The other parts (bass, drums) play along as backing. Five built-in pieces come with the app: In the Hall of the Mountain King, the theme of Caprice No. 24, Summer (Presto), Bourree BWV 996 and Spanish Romance.

TOOLS
A tuner with a needle and string chips. A metronome with meters from 1 to 15 beats, accents, subdivisions, tap tempo and count-in. A modelled amp with heads and cabinets; import your own cabinet files.

AN AI ASSISTANT YOU CONNECT YOURSELF
Optional. Ask about your practice. It uses Apple's on-device model on devices with Apple Intelligence, or a server address you enter. It gives hints first and does not name answers unless you ask.

PRIVATE
The microphone, or a USB interface or cable, is used only to hear your guitar. Audio is analysed on the iPad and is not sent anywhere. With the iPad's own speaker and microphone, timing is not graded (the click would be heard as a note); use headphones or a cable for full grading. No account, no ads, no tracking.
```

(2720 / 4000 chars)

**Keywords** (100):

```
arpeggio,scales,fretboard,tab,metronome,tempo,CAGED,pentatonic,music theory,highway,amp,backing
```

(95 / 100 chars)

**What's New**: First release.

**Support URL**: https://night-roll-app.github.io/night-roll/

**Privacy policy URL**: none exists for this app yet; https://night-roll-app.github.io/night-roll/privacy.html does not mention it (see Missing)

**Copyright**: 2026 Josh Cough

**App Review notes**:

```
No login, no account, no server of ours. The only network use is the optional AI assistant, which talks to a server the user enters.
Microphone: required to hear the guitar. If you have no guitar, tap the screen board to hear notes, press Show me (plays an exercise with a hand; no microphone needed), or open Exercises > Library > Built-in pieces.
To see grading without a guitar: play any tone near the iPad's microphone (a tuning-fork app or YouTube note); the board shows the note and cents in Free mode.
Import: Exercises > Import music accepts MIDI, MusicXML, Guitar Pro and text tab files from Files. The five built-in pieces are public-domain compositions or our own arrangements; no recordings are included.
Built-in sounds use the GeneralUser GS SoundFont, used under its licence (credited in Help).
AI assistant (optional): on Apple Intelligence devices it uses Apple's on-device model with no setup; otherwise the user enters their own server address. The app ships no key and runs no AI service. It gives hints first and does not name answers unless asked.
```

**Screenshot shot list** (iPad 13 inch, 2064x2752 or 2048x2732; public-domain starters or the app's own content only; none shows a game, a console or a third-party song):
1. Practice screen mid-run: fretboard with fingering dots, the timing strip and the big note name.
2. Result card with stars and the beat lane, board marks (green, orange, red) visible.
3. Exercises list with a course unit and stars at each tempo.
4. Highway view of a built-in piece (Bourree BWV 996) with fret numbers.
5. Score or tab view of In the Hall of the Mountain King with the bar strip loop selected.
6. Settings or the amp panel open under the board; or the tuner open with a string checked.


## 4. Night Roll Tuner (repo night-roll-tuner)

Build facts: Bundle id com.joshcough.nightrolltuner. Store name in binary: "Night Roll Tuner" (enforced by tools/check-release.sh). iPad only for the first release (TARGETED_DEVICE_FAMILY 2; the iPhone portrait layout still clips). Release build defines PRODUCTION: no GitHub link, dev-only help (the AI chat) cut out. Info.plist still carries a speech-recognition string that talks about a chat panel.

**Name** (30): Night Roll Tuner (16 chars)

**Subtitle** (30), two options:
- Chromatic tuner for guitar (26 chars)
- Needle and strobe tuner (23 chars)

**Category**: Music (primary), Utilities (secondary)

**Price**: Free ($0).

**Age rating answers**: 4+. Every content question: None (violence, sexual content, profanity, horror, mature themes, alcohol/tobacco/drugs, gambling, contests). Medical/health: No. Unrestricted web access: No. User-generated content shared with others: No. Messaging/chat: No (no AI in the tuner). In-app purchases: none. Ads: none. Parental controls / age assurance: not used.

**Privacy nutrition label**: Data Not Collected. No account, no ads, no tracking, no analytics, no third-party SDKs.

**Promotional text** (170):

A chromatic tuner with needle and strobe displays, tunings for guitar and bass, your own tunings with sweetened cents, capo, A4 reference and an intonation check.

(162 / 170 chars)

**Description** (4000):

```
Night Roll Tuner shows the note you play, how far off it is in cents to a tenth, the frequency in Hz and how clear the reading is.

Play one string at a time. The needle turns green within 2 cents. Hold it steady for half a second and the tuner says In tune.

NEEDLE OR STROBE
Switch between a needle and a strobe. The strobe shows three bands of bars that slide right when you are sharp, left when flat, and stand still when you are in tune. The lowest band shows a tenth of a cent. Slow mode calms the bands and tells you to tune up or down.

HISTORY AND SETTLING
A graph shows the last 10 seconds of the needle. After a string reads In tune, a later pluck can say Still settling, Drifted or Holding, so you see how far it has moved since you tuned it.

TUNINGS
Ten guitar tunings (Standard, half step down, full step down, Drop D, Drop C sharp, Drop C, Open G, Open D, Open E and DADGAD), 7- and 8-string guitar, two baritone tunings, and 4- and 5-string bass. Make your own: 4 to 8 strings, notes from B0 to E6, and a cents offset on each string for a sweetened tuning. Set a capo from 1 to 12 and an A4 reference from 430 to 450 Hz.

HEAR AND LOCK
Tap a peg to lock the needle to that string, or tap a string to hear its target note. The headstock is drawn to match your tuning.

INTONATION CHECK
A guided check at the 12th fret, string by string, tells you whether to move the saddle back or forward.

LOW NOTES
The tuner reads down to B0, so it works for a 5-string bass. The iPad's microphone loses most of the lowest notes; a USB interface or cable reads a bass much better.

Uses the microphone or an audio interface you choose. No account, no ads, no tracking. Audio is analysed on the iPad and is not sent anywhere.
```

(1727 / 4000 chars)

**Keywords** (100):

```
bass,strobe,cents,capo,intonation,drop d,pitch,a440,chromatic,dadgad,baritone,7-string,8-string
```

(95 / 100 chars)

**What's New**: First release.

**Support URL**: https://night-roll-app.github.io/night-roll/

**Privacy policy URL**: none exists for this app yet; https://night-roll-app.github.io/night-roll/privacy.html does not mention it (see Missing)

**Copyright**: 2026 Josh Cough

**App Review notes**:

```
No login, no account, no server. The app never contacts a network service.
Microphone: needed to hear the instrument. Without one, tap a string or peg on the headstock to hear a target note; the needle ignores the app's own sound. To see the needle move, play any steady tone near the iPad (a tuning-fork app works).
Tunings, capo, strobe and intonation check are all in the main screen and the Tuning, Settings and Intonation buttons; there is nothing to set up.
```

**Screenshot shot list** (iPad 13 inch, 2064x2752 or 2048x2732; public-domain starters or the app's own content only; none shows a game, a console or a third-party song):
1. Main screen, needle display, a string in tune: green needle, note name, cents, Hz, In tune check, headstock with the lit peg.
2. Strobe display with the bands still (in tune).
3. The Tuning list open (guitar, extended range, bass, My tunings).
4. Edit tuning screen with a cents offset on a string.
5. The history graph under the readout.
6. The intonation check in progress on the low E.


## Missing / Josh must decide

1. **Name swap** (see top): web app "Night Roll Web" vs "Night Roll"; native "Night Roll" vs "Night Roll Native". Home-screen names are enforced by check-release.sh in each repo, so change them together.
2. **Two near-identical apps** (web shell and native). App Review guideline 4.3(b) rejects duplicate apps from one developer. The listings differ in wording and the native one has PDF export, versions and MIDI input, but the screenshots will look alike. Be ready to say the web shell is the same study site packaged for iPhone and iPad, or submit one.
3. **Privacy policy URL**: only night-roll-daw/privacy.html exists (draft dated 2026-09-27, covers the website and "the Night Roll iPad app"). It mentions GitHub, a hosted AI service and dictation. Guitar and tuner have no privacy page at all. Apple requires a URL for every app. Put one page up for all four (microphone is analysed on device and not sent anywhere; no data collected), or one per app. The existing URL lives on night-roll-app.github.io, which is the same host the store builds are audited to never link to; that is fine for the ASC field but Josh should confirm he wants the store listing to point at that site.
4. **Support URL**: the default points at the study site, which has no support page for the guitar, tuner or native apps. Add a page or an email address.
5. **(Superseded 2026-11-28: Web, native and Fretworks now SHIP WITH AI; tuner has none. Descriptions, review notes and age answers above reflect that.)** Old note: **AI is not hidden in the code I read.** The task said to assume it is hidden. In night-roll-ipad the header AI button (Sources/Views.swift) has no `#if STORE` around it, and `Site` only removes links. In the web shell the packager only hides `webonly` items; the AI settings pane stays, off by default. The tuner and guitar Prod are hidden (check-release.sh enforces it for guitar). If the native and web store builds still show an AI button, App Review will tap it and find a dead red dot, and Apple's age-rating questions about chatbots may apply. Either hide it or add a line to the review notes. I wrote the descriptions and notes as if hidden.
6. **Permission strings mention the AI chat.** Native and tuner Info.plist: speech and microphone strings talk about "the AI chat" or "the chat panel". If the chat is hidden, App Review may ask why the permission exists. Guitar Prod has no speech key (check-release.sh enforces that). Web shell strings mention "the tutor" and "Claude" and also request camera and photo-library access ("Attach a picture to a message for Claude"); remove or reword those if the AI is hidden.
7. **Web shell is universal (iPhone and iPad).** TARGETED_DEVICE_FAMILY is 1,2. You need iPhone screenshots too unless you set it iPad only.
8. **Web shell network use.** privacy.html says instrument sounds come from a public CDN. I wrote "Everything runs from files bundled in the app" in the web review notes. Confirm the store build plays offline on first run; if some sounds download on first use, say so in the notes and the description.
9. **Import of chip-music rips.** The listings name file formats (NSF, GBS, SPC, VGM, PSF, USF) and say the app ships none. App Review may ask; the notes already say the user supplies their own files. Names of consoles, publishers and games are left out of everything. In-app help or the import screen of the store builds should be checked once by eye for console names (check-release.sh scans for makers and a few game names, not for console names such as PlayStation or Game Boy, which appear in the old web help). I could not check the built bundles (no builds allowed).
10. **Guitar import of song archives (.psarc).** The guitar Prod target still declares and reads that file type. I left it out of the listing on purpose. Decide whether the store app should keep it.
11. **Prices** (ruled): web $4.99, native $4.99, Fretworks $14.99, tuner free.
12. **Screenshots** are not taken. The shot lists use only the four starter pieces, the five built-in guitar pieces (public-domain or our own arrangements) and each app's own screens. The native and web starters live in albums/starters (night-roll-daw); their notes were entered from the scores in house.
13. **Age rating**: tuner 4+. Web, native and Fretworks answer Yes to messaging/chat for the AI chat; Apple computes the rating.
14. **Export compliance**: ITSAppUsesNonExemptEncryption is false in all four Info.plists; answer "uses only exempt encryption" or "none" if asked again.
15. **Learning mode wording** in the web and native descriptions follows NIGHT-ROLL.md and the in-app help: on by default, no names for keys, chords or meters until you ask; Normal mode shows labelled estimates. In the native app the default is Learning when no setting is stored (Player+Modes.swift). I did not check the shipped build's first-run state.
16. **Guitar**: the amp is in the Prod build, so the description mentions it. The brief expected it to be absent; delete the line if you do not want to promote it.
