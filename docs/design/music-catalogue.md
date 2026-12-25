# The music catalogue (retro-player#29)

One file lists the openly licensed music our apps may offer: `albums/discover/catalogue.json`. The Retro Player reads it
today; Night Roll, Piano and Fretworks are to read the same file, each with its own button (Open as a song, Play this).
It ships inside the Retro Player. Hosting it, so that a new track appears with no app update, is the next part.

- Written by `tools/discover/build.mjs`, never by hand. Checked by `tools/discover/check.mjs`.
- Read through one door, `src/platform/catalogue.js` (`catalogueRead`): the app, the packager, the check and the tests.
- Only openly licensed music, or our own. Never a rip of a commercial game, however easy it is to get.

## The shape

```
{ "format": 2,              the shape itself. Goes up only when an app that reads this one could not read the next
  "version": 2,             the edition of the list, up by one with every change to the music: the higher one is newer
  "date": "2026-12-25",
  "start": "<track id>",    what the big Play button starts with
  "licences": { "<id>": { name, short, version, url, plain, allows: { share, sell, change } } },
  "sets":   [ { id, title, composer, machine } ],
  "tracks": [ { id, title, composer, set, machine, source, licence, notice,
                credit, creditAsked,          the line to show; creditAsked: the composer's own wording, shown as it is
                seconds,
                files: { notes, marks, chip }, each { path, bytes, sha256 }; chip also { kind, song }
                changes,                      what we changed, in a sentence
                proof: { quote, read, pages, from, fromSha256, note } } ] }
```

- `machine` is a kind, never a maker's name, because the file ships: `8-bit`, `handheld`, `16-bit`, `16-bit-fm`, `32-bit`,
  `64-bit`, `128-bit`. The app turns it into its own word for that system (src/systems.js).
- `path` and `notice` start at the folder the file is in. `files.notes` is the .mid, `marks` its loop, `chip` the sound file
  for the machine (`song`: which one in it).
- `proof` is for us: the words that license the track, the day they were read, the saved pages they stand on
  (`licences/`, not shipped) and the composer's file it was made from.

## An older app and a newer file

Fields it does not know are ignored. A track is skipped, and the rest shown, when its `machine`, its `licence` or a word in
its `needs` list is not known to the app, or when it has no notes. A higher `format` is refused whole: the app keeps the
list it has. So a new kind of track gets a `needs` word, and old apps pass over it.

## What the check refuses

No title, composer or source; no licence, one not in `LICENCE_RULES`, or one that forbids use in an app we sell
(non-commercial), or that an app store's copy protection breaks (share-alike, GPL); no saved page, no quote that is on it,
no date; a missing file, a wrong sha256, size or length; a credit line that cannot be read on the player's screens; a
licence entry that claims more than the licence allows. Run it by hand:

    node --experimental-vm-modules tools/discover/check.mjs

## "No changes"

A licence with `allows.change: false` (CC BY-ND) may be offered: the track plays. Night Roll edits every song it opens, so
`loadSong` (src/session/song.js) refuses it with one sentence and leaves the open song alone. When the list cannot be read
the answer is no as well. No track has such a licence today.

## Adding a track

See the head of `tools/discover/build.mjs`. A track already there is not captured again, so nobody's song changes.

## Open question: CC BY in the App Store

OpenGameArt's own FAQ (read 2026-12-25) says CC BY music "can not" be used "on platforms that include some form of DRM"
and names Apple iOS. We took no CC BY track from there for that reason. The five Tobu Tobu Girl songs (CC BY 4.0, from the
game's own repository) were in the app before this and stay until the owner decides.
