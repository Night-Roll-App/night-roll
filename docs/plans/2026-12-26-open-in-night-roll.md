# Open in Night Roll (retro-player#31)

**In short.** Every song's … list in Retro Player, and every game's, has **Open in Night Roll**. On an iPad with Night Roll the
song opens there as a new song with the Export window up. Without it, one line says what Night Roll does and a button shows
its App Store page. Retro Player itself exports nothing, and neither app loses or changes a file.

## How the song travels

The way that Fretworks uses since night-roll-guitar#46, unchanged:

1. The page makes the song's MIDI file from the notes it already has, and a small note: title, game, kind of file.
2. The shell puts both on a **named pasteboard** that only apps of our team can read, on this iPad only, for five minutes.
3. It opens `nightroll://song/<one-time number>`. Night Roll takes the parcel with that number, checks it, keeps it, shows it.

No server, no App Group, no new entitlement. The shell's Info.plist only names the links it may ask about.

| Other ways | Why not |
|---|---|
| A link that names the song | Night Roll has no list of his files to find it in; his music is his own |
| The game's own file | Only the notes are needed for a score or MIDI. The file can be big, has many songs, and would have to be read again there |
| Share sheet | The person must find Night Roll in a list, and the title and the game are lost |

## Choices

- **A game's line asks which song.** Night Roll opens one song, ready to export. A game of one song skips the question.
- **What can go is the notes**, so every kind of game file works, also one Night Roll has no console sound for.
- **Grey, with the reason:** our three demo albums (they belong to Night Roll and are here to listen to) and a free song
  whose composer allows no changes (none today).
- **iPhone and browser** have the line too. The sheet says what is true there: Night Roll is for iPad; a page cannot hand over.
- **The same song again** opens the one that is there: Night Roll compares the notes that came.
- **Nothing is asked before the tap**: whether Night Roll is there is looked up then, kept nowhere, sent nowhere.

## The shared example

`tests/fixtures/handover/retro-player.json`, the same bytes in night-roll-ipad (`Tests/Fixtures/handover/`): three made-up songs,
the note and MIDI that leave here, and where Night Roll keeps them. `tests/open-in.test.mjs` makes them; `HandedOverRetroTests` and
the UI test there take them.
