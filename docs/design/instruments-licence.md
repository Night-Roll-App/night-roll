# The sampled instruments: whose they are, and may they ship in Apple's store

## Summary

- Yes, they may ship. FluidR3's author, Frank Wen, gives it out under the MIT License, in his own words.
- MIT has no rule about copy protection. It asks for one thing: his notice stays with the sounds. It does.
- "CC BY 3.0" came from the person who turned the SoundFont into single notes, not from the author. We had copied it.
- We measured it: our piano and violin notes are the same recordings as in the copy that carries the author's MIT notice.
- Our credits in Night Roll on the web and in the Retro Player now say MIT. The sounds are unchanged.
- Still to correct, in another repo: the iPad app's About and its piano licence file say CC BY 3.0.
- If anyone objects: render the same notes ourselves from the MIT copy. The sound stays the same.
- One other doubt, not about copy protection: the author of GeneralUser GS (iPad Night Roll and Fretworks) says he
  cannot be sure where every sample came from. He allows use in software.

Read 2026-12-25. We are not lawyers, and neither is this text.

## The default

Keep the instruments, and correct the credits to the author's MIT notice. It costs nothing but the two words still wrong in
the iPad app.

## Which app has which

Sizes in MB (millions of bytes), from each repo's main branch on 2026-12-25; the Retro Player's from its last bundle on this
Mac (2026-12-23) and its package test.

| App | Sampled instruments | File | Size | Licence text we ship |
|---|---|---|---|---|
| Night Roll, web (and its web shell) | 36 FluidR3 instruments | `vendor/soundfonts/*.json` | 87 | `vendor/soundfonts/LICENSE.md`, About |
| Retro Player | 6 of those: grand piano, upright bass, violin, cello, contrabass, tuba | the same files | 14.8 | the same file, About |
| Night Roll, iPad | FluidR3 grand piano | `NightRollPiano.sf2` | 19.9 | `NightRollPiano-LICENSE.txt` and About: **both still say CC BY 3.0**; the file has the MIT notice as well |
| Night Roll, iPad | GeneralUser GS, all other instruments and the drum kits | `GeneralUser-GS.sf2` | 32.3 | `GeneralUser-GS-LICENSE.txt`, About |
| Fretworks | GeneralUser GS (backing: bass, drums, chords) | `GeneralUser-GS.sf2` | 32.3 | `GeneralUser-GS-LICENSE.txt`, Help |
| Piano | FluidR3 grand piano | `NightRollPiano.sf2` | 19.9 | `NightRollPiano-LICENSE.txt`: MIT, right; the notice lacks the years |
| Ear Trainer | FluidR3 grand piano | `NightRollPiano.sf2` | 19.9 | the same |
| Tuner, Game maker, Sprites | none found | | | |

Not sampled, so no question: the web's drums and wave voices are made by our own code, and the iPad's `NightRollWaves.sf2`
(0.5 MB) is built by our own script. No other SoundFont or drum recording is in these apps; the recordings in the
drums and ear repos are test files.

## FluidR3: who says what

**The author.** His readme, in the package Debian ships, https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5.3/README :

> Fluid (R3) SoundFont
>
> Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
>
> I hereby release Fluid under the MIT license, as described in COPYING.

And in the same readme:

> This package, of course, is the original Release 3 of Fluid.

> Fluid was constructed in part from samples found in the public domain that I edited/cleaned/remixed/programmed and largely
> from recordings of my own and in conjunction with the people below who helped along the way

`COPYING` beside it is the MIT text: https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5.3/COPYING . The SoundFont
file itself says, in its comment field, "Licensed under the MIT License." and, in its copyright field, "Frank Wen 2000-2002,
2008; Toby Smithe 2008" (read from the first 4 KB of `FluidR3_GM.sf2` in the same Debian folder).

**Those who pass it on.** Debian's copyright file quotes the author's sentence and the MIT text, and says the package came from
`http://www.musescore.org/download/fluid-soundfont.tar.gz` : https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5.3/debian/copyright .
MuseScore's licence file for its own mono version repeats the readme and says "This Mono version of FluidR3 GM is released under
the MIT license as described in COPYING": https://raw.githubusercontent.com/musescore/MuseScore/2.3.2/share/sound/FluidR3Mono_License.md .

**The converter.** We use the notes that Benjamin Gleitzman rendered: https://github.com/gleitz/midi-js-soundfonts . His README
says of the Fluid SoundFont:

> Released under [Creative Commons Attribution 3.0 license](https://creativecommons.org/licenses/by/3.0/us/)

He does not say who released it so, and we found no such words from the author. His first README (2013) names as its source the
very file that Debian packaged under MIT:
https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/d611462c203829f4487e52046a235536c54a8ddd/README.md . Today it names a
copy at synthfont.com, whose page gives no licence. The licence of his own repository is MIT:
https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/LICENSE.txt .

**Before 2008.** We could not read the author's first terms ourselves. His old site is only partly kept, and the parts we could
open (January to March 2001) name no licence. A readme on Scribd (https://www.scribd.com/doc/293685272/Fluid-R3-Readme) is
quoted by a search engine as "Released to Public Domain on 12/25/01" and also "All Rights Reserved"; the page did not open for
us, so we rely on neither. The 2008 readme is the author's later and clearer statement.

## Are our notes really from that copy?

Yes, for the ones we compared. Each row: one of our MP3 notes against one sample of the MIT copy at Debian, over half a second,
at the best shift in time. 1.000 is identical.

| Our note | Sample in the MIT copy | Match |
|---|---|---|
| piano D3 | P200 Piano D4 | 0.991 |
| piano D4 | P200 Piano D5 | 0.992 |
| violin D4 | Violin D5 | 0.995 |
| violin F4 | Violin F5 | 0.988 |
| to compare: piano D4 | P200 Piano D4, another recording | 0.647 |
| to compare: viola D5 | Violin D5 | 0.113 |

The SoundFont names its samples an octave higher than they sound. The other 34 instruments were not compared.

## What is clear, and what is only opinion

Clear:

- The author's words are MIT, and the MIT text has no rule against copy protection. It allows selling and asks that "The above
  copyright notice and this permission notice shall be included in all copies or substantial portions of the Software."
- No statement of CC BY 3.0 by the author was found.

Opinion:

- That the converter's label does not bind us. Making single notes with a program probably gives him no rights of his own in the
  recordings, and whatever he has, his repository gives out under MIT. We still name him.
- That "samples found in the public domain" were so. That is the author's word, and nobody can check it for us.

## GeneralUser GS

Its licence (in `GeneralUser-GS-LICENSE.txt`, by S. Christian Collins) has no copy protection rule:

> Please feel free to use it in your software projects, and to modify the SoundFont bank or its packaging to suit your needs.

But it also says:

> I cannot be 100% sure where all of the samples originated

> This uncertainty may concern you if you intend to use GeneralUser GS in a commercial software product. That being said, I have
> never received any complaint regarding sample ownership since I published the original GeneralUser GS back in 2000

The default is to keep it: permission is given, and the risk is the author's plain warning, not a rule we break.

## If we ever had to swap

No doubt about copy protection is left, so nothing was swapped, and no replacement was measured. The ready answers, best first:

| Replacement | Licence, in its author's words | Size | Covers of our 36 | What a person would hear |
|---|---|---|---|---|
| FluidR3 from Debian, rendered by us | "I hereby release Fluid under the MIT license" | 148 MB source; about 87 MB rendered as now | 36 | The same recordings, so no difference expected |
| Versilian VCSL and VSCO 2 CE, https://github.com/sgossner/VCSL | CC0: "you can do whatever you want with these sounds (even make commercial software), no royalties, no credit, no special terms" | 5.9 and 3.0 GB source WAV; about 2.4 MB an instrument rendered as now | 22 (5 of the Retro Player's 6) | Other players and rooms; not measured |
| University of Iowa samples, https://theremin.music.uiowa.edu/MIS.html | "may be downloaded and used for any projects, without restrictions" (a statement, not a formal licence) | not added up; about 5 MB a piano note | about 17, by the names on its page | Dry single notes; not measured |

Versilian lacks: electric piano, celesta, music box, both acoustic guitars, electric guitar, banjo, upright bass (its solo
contrabass may do), electric bass, alto sax, brass section, drawbar organ, accordion, choir. The counts come from folder names,
not from listening.

How: render each instrument to one MP3 a note, with the same note names, in the same JSON files. The app's code does not change;
it already brings every sample to one loudness (`src/audio/voices.js`). Then build the piano for the iPad, Piano and Ear Trainer
again with `tools/gen-nightroll-piano-sf2.py` (night-roll-ipad). Night Roll's own albums use six of the instruments, so with any
bank but the first the owner should hear them before a release.
