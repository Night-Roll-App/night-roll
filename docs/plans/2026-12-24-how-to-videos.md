# How-to videos, refreshed (Josh #2388, 2026-12-24)

Replaces the lists in `2026-12-01-how-to-videos.md`. Story: Night-Roll-App/night-roll#31. Page for reading on a
phone: `2026-12-24-how-to-videos.html`. Nothing was recorded and no app was changed for this plan.
Reviewed once by a fresh reviewer; its findings are worked in.

## Summary

- Eleven videos exist: ten for Retro Player and one for Tuner. None is linked from a public page.
- All ten Retro Player videos need a re-run: its Library was rebuilt three days after the first were recorded.
- The 81-second Tuner video stays as Apple's review video only. It was never a how-to.
- Each video is a script, so a changed screen means a re-run, not a new shoot.
- The first batch is 15 short videos, down from 20: Night Roll 4, Fretworks 4, Tuner 3, Retro Player 4.
- Game music leads in Night Roll, Retro Player and Fretworks. Tuner has none.
- The store is behind the code: Fretworks' game-song video waits for 1.1, and Tuner is not out yet.
- Mic recording, effects, chord grading, playlists and scopes are in no store version, so their videos wait.
- The recorder is about 12 worker days. Your part: a yes to the lists and about an hour of playing.
- Nothing is recorded before Jan 10. Eight choices are yours, each with a default (section 6).

## 1. What exists today, and what to do with each

| Video | Made | Verdict | Why |
|---|---|---|---|
| Retro Player: Import your songs | Nov 30, from a 1.1 build before release | **Re-record** | On Dec 3 the Library got a page per game and one ＋ Import button. The script taps "＋ Import files…" and opens a track list inside the Library; the store's 1.1 has neither. It also imports the three demo albums, which now come with the app |
| Retro Player: Track names | Nov 30 | **Re-record**, later list | Same Library steps. The lesson (names come from the .m3u file) is still true |
| Retro Player: Scrub and loop | Nov 30 | **Re-record** | The scrub bar and the loop match 1.1. The opening (Library, game, track) does not |
| Retro Player: seven more (first minute, getting files, channels, up next, loops and speed, Library, Help) | Dec 1 | **Re-record** when their turn comes | Same Library steps. Two of them say "this video has no sound". The Dec 1 plan did not count these |
| Tuner: App Review demo, 81 s | Nov 29, on a real iPad | **Keep**, for Apple only | Eight frames were looked at: each shows the status bar with a VPN mark, the red recording pill and the date. The wordmark and the Tuning button have moved since. It stays on its unlisted page |

- The Retro Player files are not on this Mac. The recorder ran on the home Mac, and `open-items.md` says the
  finished ones are in Josh's iCloud Drive (Game Music › Night Roll Demo Albums), which this Mac does not have.
  So those verdicts come from reading each script against the change log, not from watching.
- ffmpeg is not installed here; the Tuner frames were read with macOS's own video reader. Nothing was played.

### The recorder

- It is on branch `howto-video` of this repo (`tools/video/`), never merged to main.
- A test taps through the real Retro Player in an iPhone simulator, one Swift file per video. A second step
  cuts the waits, draws the captions and finger dots onto the picture, and adds the sound.
- It cannot yet record Night Roll, Fretworks or Tuner, make sound from anything but NES files, or run on this Mac.

### Store versions on 2026-12-24

From the repos, not from App Store Connect. **The recorder checks each one at Apple before it records.**

| App | In the store | Not in the store yet |
|---|---|---|
| Night Roll (iPad, $4.99) | 1.1.1, live Dec 23 | Mic recording, reverb and EQ. They are in the web app only |
| Fretworks (iPad, $14.99) | 1.0, live Nov 30 | All of 1.1 (bass, Game songs): Apple turned it down in December over the game-music import, and the resubmit is not sent (`night-roll-guitar docs/store/1.1-resubmit-A.md`). Also chord grading, strumming, reminders |
| Retro Player (iPhone and iPad, $2.99) | 1.1 (site commit of Dec 5; the repo's "1.1 is live" commit of Dec 6) | .7z, .rar and .rsn files, favorites and playlists, Scopes, the Import folder, the new phone Library |
| Tuner (iPad, free) | Nothing. 1.0 went to Apple on Nov 29; a to-do records a rejection; the site says "coming soon" | Everything |

The "1.1 — NOT uploaded" headings in the Retro Player and Fretworks change logs are out of date.

## 2. Rules for every video

Kept from Dec 1:

- No real game or song titles, logos or rip sources, on screen, in file names or in captions.
- Music is ours or public domain only: the demo albums (Lantern Keep, Pocket Tides, Glass Meridian), the
  recorder's own "Night Roll Demo Tunes", the Moonlight Sonata starter, built-in public-domain pieces.
- Never Josh's own songs or his archive.
- Night Roll is recorded with Learning mode on: nothing on screen names a key, a meter or a chord as a finding
  (choice 8).

New:

- A video shows only what the store version does. Each names the version it needs. If that version is not in
  the store, the video waits.
- Each video starts on the app's first screen and ends on a card with the app's name and "on the App Store".
  No price and no date on screen.
- Where the app makes or hears sound, the video has that sound, in time with the picture.
- A fresh reviewer checks each video against its list, from still frames and the sound check, before it counts.

## 3. First batch: 15 videos

"Simulator" means Claude records it alone. "Josh plays" means a real guitar is heard: Josh records the sound
once and the script reuses it (section 5). Lengths are targets. Every item is something a reviewer can see in
the frames or hear in the sound.

### Night Roll (iPad, landscape, version 1.1.1, in the store)

**NR-1. Open a game soundtrack and see every note** · 40 s · Simulator · leads the store page
- File › Import… is tapped and the "Night Roll Demo Tunes" zip is picked in Files.
- The song opens with one track for each of the console's sound channels.
- Play: the roll scrolls and each note lights as it sounds.
- The file name on screen is ours; no game is named.

**NR-2. Hear one part alone, slow it down, loop the hard bars** · 45 s · Simulator
- One track is set to solo; the other tracks go quiet in the sound too.
- The speed shows 50% and the tune plays slower at the same pitch.
- A drag along the bar numbers marks a few bars; on Play only those bars repeat.

**NR-3. Make it yours: edit a copy and add drums** · 60 s · Simulator
- Edit a copy is tapped before any note is changed.
- The pencil adds a few notes; one is moved, one is deleted, and Undo brings it back.
- The Drummer adds drums over some bars; Next plays another take; Keep keeps one.
- The copy plays from the top with the new drums.

**NR-4. Sheet music and tab from a game song** · 40 s · Simulator
- The Score view shows the song as notation.
- Export makes printed pages with tab under the staff, and a finished page is shown.
- MusicXML is named as the way into other notation apps.
- No time signature is printed.

### Fretworks (iPad, landscape)

**FW-1. Play a game song on your guitar** · 60 s · Josh plays · **waits for 1.1 in the store**, then leads
- Game songs lists the demo album; one song is picked, then the part to play.
- The other parts play along with the chip sound.
- The result card shows stars and early or late marks for the played part.
- The part has single notes only.

**FW-2. Play your own tab and get graded** · 60 s · Josh plays · version 1.0 · leads until FW-1 can
- Import music… opens a Guitar Pro or MusicXML file of a public-domain piece with a made-up file name.
- The Part menu and the tuning card are shown.
- Count-in, a short phrase played, then the result card with stars and timing marks.
- The piece has single notes only (1.0 does not grade chords).
- Recorded with a cable; one caption says headphones or a cable give full grading.

**FW-3. Your first lesson** · 60 s · Josh plays · version 1.0
- From the first run: allow the microphone, pick cable or mic.
- The first exercise: count-in, playing with the white ring, the stars.
- The result card, then Again.
- Guitar only: no bass appears.

**FW-4. Learn a hard part slowly: Wait mode and a loop** · 45 s · Josh plays · version 1.0
- A run stops on a missed note and goes on when the right one is played.
- A slower tempo is picked.
- A few bars are looped.

### Tuner (iPad, landscape, free, version 1.0; all three wait until it is in the store)

The Tuner has no game music. Its end card is its own name, with one line under it: "From the makers of Fretworks".
iPad only: the iPhone layout is not released.

**T-1. Tune your guitar in a minute** · 45 s · Josh plays
- Open, allow the microphone.
- Each string starts off pitch and is brought in: needle to the middle, green, "In tune".
- The guitar is heard, and the needle moves when the pitch does.
- No status-bar marks, no recording pill, no Home Screen.

**T-2. Drop D, other tunings and a capo** · 40 s · Josh plays (one string)
- A tuning is picked and the pegs change.
- The low string is tuned down to D and reads "In tune".
- A capo is set and the target notes shift.

**T-3. Needle or strobe, and the history graph** · 40 s · Josh plays (one held note)
- On a held note the display is switched from Needle to Strobe.
- The Slow button is tapped and the strobe moves more slowly.
- The history graph draws the note's pitch over time, then is frozen with a tap.
- One caption says what a strobe is for.

### Retro Player (iPhone, portrait, version 1.1, in the store)

**RP-1. Import game music and watch it play** · 45 s · Simulator · leads the store page
- ＋ Import, then files: the "Night Roll Demo Tunes" zip is picked in Files as it is, still zipped.
- The game appears in the Library with its songs; a tap plays the first.
- Each note lights on the roll as it sounds, with the console's sound.
- The game's own page is shown: its name, Play, Shuffle, its songs.

**RP-2. Your first minute** · 30 s · Simulator
- Opens on the Library with the Night Roll Originals that come with the app.
- One tap on Lantern Keep and a song plays; nothing is imported.
- A caption calls them original songs, not game music.
- ⏸ pauses, and the Library button comes back.

**RP-3. Hear each channel** · 35 s · Simulator
- One row per sound channel while a song plays.
- Solo the bass, mute the lead, pull the drums down.
- The sound follows each change. The old version of this video was silent.

**RP-4. Scrub and loop a section** · 40 s · Simulator
- The round handle is dragged to the middle of the song.
- Pause, a drag along the bar numbers over two bars, Play: those bars repeat.
- A tap switches the loop off; the back button starts the song over.

## 4. Later, one line each

Night Roll (1.1.1 unless said):
- Tracks, groups and the mixer.
- Console sound or MIDI: switch a track's voice, tap a note to hear it.
- Mark up a song: sections, text notes, your own chord labels (a made-up song; the app names nothing).
- Chop a song: work on a few bars with the whole song kept.
- Versions and safety copies.
- Ask the AI to do it (opens with Connect your AI).
- Hear the loop join.
- Import a whole folder, and the Import folder in Files.
- Export an album as one zip; download audio.
- Lock screen and headphone buttons (a real iPad).
- Record with the microphone; reverb and EQ: **wait** until the iPad app has them.

Fretworks (1.0 unless said):
- Show me: watch a position first.
- The Course and Today.
- Fix your timing.
- Scales, arpeggios and positions.
- Four ways to read it: fretboard, tab, score, highway.
- Make it your guitar: tuning, frets, left-handed.
- Amp and pedals.
- It doesn't hear my guitar.
- Bass mode and the bass course: **wait** for 1.1 and the release after it.
- Chords graded in your own songs; strumming; reminders: **wait** for the release that has them.

Tuner (all wait for 1.0 in the store):
- Lock a string and hear its note.
- A bass, and 7- or 8-string guitars.
- Check your intonation.
- When it won't hear you.
- Make your own tuning.

Retro Player (1.1 unless said; "script" means one exists to fix and re-run):
- Track names come from the .m3u file (script).
- Getting files onto your iPhone (script).
- Up next, shuffle and repeat (script).
- Loops, fade and speed (script; give it sound).
- Manage your Library (script).
- Sound effects: skip them or play them with the songs.
- Import a whole folder.
- Lock screen, Control Center and car buttons (a real iPhone).
- The Help tab (script).
- .7z, .rar and .rsn files; favorites and playlists; Scopes; the Import folder: **wait** for the next release.

## 5. How recording works from now on

### One script per video

- Each video is one file that taps through the app, plus one entry holding its title, description, the app
  version it needs and its acceptance list.
- The steps an app's videos share (open the Library, open a song, import a file) live in one file per app.
  When a screen changes, that file is fixed and the app's videos are re-run with one command each.
- The app that is filmed is built from the code of the store version, with two additions that never ship:
  a switch that feeds a sound file to the app in place of the microphone, and a hidden DEV tag. Where the
  store version's code predates that switch (Fretworks 1.0, Tuner 1.0), adding it is part of the recorder work.
- When a release goes live, that app's videos are re-run. A script that no longer finds its buttons fails,
  and that failure is the sign the video is out of date.
- The recorder moves to main, and its folders come from settings, not from one Mac.

### Silence on this Mac, sound in the video

- Nothing is ever played. Every simulator runs inside `tools/sim-silent.sh`, which holds its volume at 0. This
  replaces the old recorder's check, which needed a sound driver (BlackHole) this Mac does not have. No driver
  is installed and the guard is not loosened.
- The picture comes from the simulator's screen recorder, which records no sound.
- The sound is made afterwards. The script notes what happened and when (song started, jumped, paused, looped,
  channel muted). The second step then makes a sound file from the same song with the app's own sound code
  and places it at those times. This is how the Retro Player videos got their sound.
- Where a guitar is heard, the sound is Josh's recording: the same file the app was fed.
- A checker compares the video's sound with a fresh copy and fails the video if they differ.
- One video at a time, at low priority through `light.sh`, at night. No simulator starts for videos until Josh
  says simulators may run again.

### Josh plays once

- Josh records plain sound, not video: Voice Memos on the iPad, with a cable or in a quiet room. Claude sends
  a one-page list of what to play: one tuning pass, one held note and one low string for the Tuner; three short
  pieces and one game-song part for Fretworks. About an hour, after Jan 10.
- The recordings are kept as files and fed to the app in the simulator, so the app reacts to a real guitar and
  a video can be re-run after a screen change without a new take.
- Not yet proved: that a recorded file stays in time with Fretworks' click. The recorder work starts by proving
  it on one video. If it fails, the Fretworks videos become screen recordings on Josh's iPad, with the status
  bar cut off: more of his time, and a new take whenever a screen changes.

### Where the files go

- Saved: the finished video, its poster picture and its words, in the site repo under `videos/<app>/<name>/`.
  Today the Retro Player videos are in Josh's iCloud Drive only, where no worker on this Mac and no web page
  can reach them, so the story's AC4 ("saved where the Retro videos are") should read "saved in the site repo".
- Site: an app's lead video at the top of its page, the rest on a Videos page per app and beside the matching
  guide. Nothing goes on the public site without Josh's yes (choice 1).
- App Store: one preview per app, a separate cut of its lead video made by the same script. Apple allows 15
  to 30 seconds, so the cut drops the title card and shortens the pauses to fit in 30, at 30 frames a second
  and Apple's sizes (iPhone 886 × 1920; iPad 1600 × 1200). It plays muted until tapped, so the captions carry
  it. No hands, no price, no date. A preview goes in with a new app version. Read from Apple's pages on
  2026-12-24; the full list of limits goes in the recorder's README.
- YouTube: the same videos, once Josh has a channel (choice 3).

### Rough days for the recorder

| Work | Worker days |
|---|---|
| Move the recorder to main and make it run on this Mac | 1.5 |
| Retro Player: fix the Library steps for 1.1, sound for muted channels and for the Originals, RP-1 to RP-4 | 2.5 |
| Night Roll: a script driver for the iPad app, files into Files, the sound step, NR-1 to NR-4 | 3 |
| Fretworks: a driver, a recorded take as input, FW-2 to FW-4 (FW-1 when 1.1 is out) | 2.5 |
| Tuner: a driver, a recorded take as input, T-1 to T-3 | 1.5 |
| Preview cuts, the site's video pages, a reviewer pass on every video | 1 |
| **Total** | **12** |

Order: Retro Player, then Night Roll, then Fretworks 1.0, then Tuner when it is out. These are estimates.

## 6. Choices that are Josh's

The recorder uses the default unless he says otherwise.

1. **Say yes to the 15 lists** (story AC1). Default: none. Until he says yes, Claude moves the recorder and
   writes scripts, records nothing for Night Roll, Fretworks or Tuner, and publishes nothing.
2. **Install ffmpeg on this Mac** (free; cuts and joins video). Default: yes, by a `~/bin` script Josh runs.
   Nothing can be finished here without it.
3. **YouTube.** Default: no upload yet; the site hosts the videos. Uploading is always his click or his yes.
4. **Record the store version only.** Default: yes. Recording today's code and holding the videos is faster,
   and wrong on the day a stranger opens the store app.
5. **The guitar sound.** Default: his own playing, about an hour after Jan 10. The other way is a made-up
   tone from the test tools, which shows the app grading a sound no guitar makes.
6. **Fretworks' lead video.** Default: "Play your own tab" leads until 1.1 is in the store, then the game-song
   video. No Fretworks video or store text mentions game songs before that.
7. **When simulators may run for this.** Default: not before Jan 10, and only at night.
8. **Learning mode in Night Roll videos.** Default: on, as the Dec 1 rule says. A buyer's app starts in Normal
   mode, where the meter box shows a guess marked "~"; in the videos it reads "4/4?". Off would match a buyer's
   screen exactly and would show the app's guesses about the music.
