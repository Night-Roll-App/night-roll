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
  "version": 3,             the edition of the list, up by one with every change to the music: the higher one is newer
  "date": "2026-12-25",
  "start": "<track id>",    what the big Play button starts with
  "licences": { "<id>": { name, short, version, url, plain, allows: { share, sell, change } } },
  "sets":   [ { id, title, composer, machine } ],
  "tracks": [ { id, title, composer, set, machine, source, licence, notice,
                credit, creditAsked,          the line to show; creditAsked: the composer's own wording, shown as it is
                store: { ships, why },        only where a store build is in question: may it carry the song, and why (below)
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
no date; a CC BY or CC BY-ND track that does not say whether a store build may carry it, and why; a start track that is held
back, or a set held back in part; a missing file, a wrong sha256, size or length; a credit line that cannot be read on the player's screens; a
licence entry that claims more than the licence allows. Run it by hand:

    node --experimental-vm-modules tools/discover/check.mjs

## "No changes"

A licence with `allows.change: false` (CC BY-ND) may be offered: the track plays. Night Roll edits every song it opens, so
`loadSong` (src/session/song.js) refuses it with one sentence and leaves the open song alone. When the list cannot be read
the answer is no as well. No track has such a licence today.

## Adding a track

See the head of `tools/discover/build.mjs`. A track already there is not captured again, so nobody's song changes.

## Store builds

Some licences forbid copy protection. Apple puts its own on every app in its store. So for each song there is a question: may
a store build carry it? One field answers it, a track's `store: { ships, why }`, set in `tools/discover/build.mjs`.

| Build | Command | Songs |
|---|---|---|
| Store, TestFlight, the release check, tests, Android | `tools/package.mjs --player` | without the held ones: 33 |
| The owner's own dev install | `tools/package.mjs --player --held-songs` (retro-player `tools/install-player-dev.sh`) | all 38 |

- `tools/discover/store.mjs` is the only code that reads the field. The packager writes a list without the held songs and leaves
  out their files, their licence and its text. Discover, the front page, the counts and the credits all come from that list.
- retro-player's `tools/check-release.sh --player` fails when a store bundle holds a held song: in its list, or as a file under
  any name (it compares the bytes). It names no song itself.
- To let a song ship: get the composer's written permission, save it in `licences/`, and set `store: {ships: true, why: "..."}`.
- A hosted list (the next part) must be the store list too, because store apps will read it.

### Licence by licence

Read 2026-12-25. We are not lawyers, and neither is this text.

| Licence | Songs | Has it a rule against copy protection? | Default |
|---|---|---|---|
| CC BY 4.0 | Tobu Tobu Girl (5) | Yes, section 2(a)(5) | Held back |
| CC0 1.0 | Free VGMs (15), Ted Kerr (4), Spring OST (5) | No. The composer gave up the rights | Ships |
| MIT | Warlord's Realm (6) | No. The notice must stay with the music | Ships |
| zlib | Pently (3) | No. The notice stays, and changes are marked | Ships |
| CC BY-ND 4.0 | none today | Yes, the same section | The check asks for the field |

Spring OST is offered under a choice of licences, CC BY 3.0 among them. We take it under CC0, so the rule does not reach us.
No other song is in doubt.

The sampled instruments (FluidR3) that play Night Roll's own albums looked like the same question, because we credited them
under CC BY 3.0. Their author released them under MIT, which has no such rule: [instruments-licence.md](instruments-licence.md).
For the record, the like rule in CC BY 3.0 is section 4(a), https://creativecommons.org/licenses/by/3.0/legalcode :

> When You Distribute or Publicly Perform the Work, You may not impose any effective technological measures on the Work that
> restrict the ability of a recipient of the Work from You to exercise the rights granted to that recipient under the terms of
> the License.

The instruments stay; only their credit was corrected.

### What is clear

The licence, section 2(a)(5)(b), https://creativecommons.org/licenses/by/4.0/legalcode.txt :

> No downstream restrictions. You may not offer or impose any additional or different terms or conditions on, or apply any
> Effective Technological Measures to, the Licensed Material if doing so restricts exercise of the Licensed Rights by any
> recipient of the Licensed Material.

Creative Commons, https://creativecommons.org/faq/ , "Can I use effective technological measures (such as DRM) when I share
CC-licensed material?":

> No. When you receive material under a Creative Commons license, you may not place additional terms and conditions on the
> reuse of the work. This includes using effective technological measures (ETMs) that would restrict a licensee’s ability to
> exercise the licensed rights.

> For example, if you remix a CC-licensed song, and you wish to share it on a music site that places digital copy-restriction
> on all uploaded files, you may not do this without express permission from the licensor.

So: copy protection that restricts the listener is not allowed, and the composer can allow it.

The songs are under that licence. The game's own readme (`licences/tobutobugirl-readme.txt`):

> All assets (images, text, sound and music) are licensed under the [Creative Commons Attribution 4.0 International
> License](http://creativecommons.org/licenses/by/4.0/).

The game's page (`licences/tobutobugirl-page.html`) says "available on GitHub under a MIT/CC-BY license". Neither says
anything about app stores, so neither is that permission.

### What is only opinion

Whether an app in Apple's store does restrict the listener in that sense, when the same songs are free to download elsewhere.
The FAQ does not name an app store, and we found no ruling. Two views:

> Apple's iOS App Store app distribution platform uses the combination of FairPlay TPM (and perhaps other measures) to control
> use of iOS apps. This limitation may constitute an effective technological measure on the content stored within iOS apps, so
> distribution of CC-licensed materials via the App Store may constitute a violation of the license. Further research on this
> issue would be welcome

Creative Commons' wiki, notes from the drafting of version 4.0, about the older 3.0 text ("may", twice):
https://wiki.creativecommons.org/4.0/Technical_protection_measures

> Apple's App Store in particular has been found to have usage terms that conflict with the terms of the GNU GPL, the GNU LGPL,
> CC-BY-SA, and CC-BY. However, many artists releasing works under these licences are fine with their works being used in the app
> store if you get their permission.

OpenGameArt's FAQ, a third party: https://opengameart.org/content/faq

The other way, the FAQ of Creative Commons also says that "merely converting material into a different format that is difficult
to access or is only available for certain platforms does not violate the restriction".

### Which version in the store has them

None, by our records. The store has Retro Player 1.1 (live 2026-12-05). The songs came with Discover on 2026-12-24 (commit
dd2949e9), and no build made after that day is recorded in retro-player.
