# Changelog — Night Roll (web, nightrollapp.com/app)

Every user-visible change to the web app gets a line under "Unreleased" in the
same push (CI checks this — NIGHT-ROLL.md "Changelog"). Plain words, what the
person sees. The web app updates itself from main, so entries move to a dated
heading (`## 2026-12-01`) when a batch is called done.

The other apps keep their own CHANGELOG.md in their repos:
- Night Roll (iPad, native): night-roll-ipad
- Night Roll Fretworks: night-roll-guitar
- Night Roll Tuner: night-roll-tuner
- Night Roll Retro Player: app-player

## Unreleased

- The app no longer sometimes stalls at start ("didn't finish starting") after an update or on a flaky connection: it retries the files that failed and starts
- Open is one song list: each album folder holds its published songs and this device's copies together, one row per song; a row has a word only when something here isn't published, and the ✕ says whether it removes this device's copy or deletes a song that was never published
- Opening a console song no longer freezes the app when its sound fails to render in the background: it plays synthesized voices, and ▶ tries again
- Settings opens full screen
- Settings: the tab row no longer disappears on long pages
- Song chats start leaner: the song's Claude no longer carries the Worker backlog
- Retro Player: no stuck console render after a quick Next; ▶ waits once and a second tap cancels
- Speak: a stretch of eight or more words the recognizer hands back twice is dropped, and in the AI panel "get hub", "night role" and similar mis-hearings become GitHub and Night Roll
- Drummer March plays from a book of about fifteen hand-written cadences (street beat, dirges, triplet marches…): one repeated figure with endings at bars 4 and 8, a bass drum line and crashes; Next never repeats one until all have played; simpler / busier / more like this change the take you hear (more like this varies the ending, bass drum, cymbals or an ornament, and says when a cadence has no more); a cadence picked by name starts as written; the menu lists only cadences that suit the bar; the song chat can write its own cadence as an AI take
- Drummer: audition takes with Next / Back / Keep / mine — every take of one audition is one undo, each plays the range from its first bar; new style Around my part keeps your drum part and adds bass drum, cymbals, loudness shape and flams/drags around it
- Song chat can write drum hits by hand, by drum name (kick, snare, closed hat) or key number
- Song chat's Drummer can redo just some bars, or just some beats inside a bar, and leave every other hit untouched
- Song chat does what you explicitly ask, even where its defaults would suggest another tool
- Track groups: hold a track chip (or tap ☐) to tick several tracks, then Group… names them; tap a group's ◆ chip to see only its tracks, tap again for all; hold it to hide it, hear only it, rename or ungroup; songs with two or more drum tracks show them as a Drums group automatically

## 2026-11-30

First changelog. Earlier changes: see `git log`.
