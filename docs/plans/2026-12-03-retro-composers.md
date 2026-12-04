# Retro Player: composer names (2026-12-03)

Plan only. No code is changed by this document.

Josh, on Retro Player: "We don't seem to have composer information anywhere… it could have the composer names
under the game name… some albums are not written by a single composer, and if we got it at the song level we could
put it there."

## Short answer

- **The files already carry it, and the importer already reads it, then throws it away.** Every format we import
  has a composer field. In the 12,435 song files under `~/work/night-roll/music-downloads`, **11,648 (94%)** have a
  real name in it. By album: 350 of 433 (81%); 364 (84%) once the NES playlists' "# Music by" line is read too.
- **NES is the hole** (about half its albums say `<?>`). Every other system is 88% to 100%.
- **Store it per song**, in the song's import record (the "stub"), exactly as the file says it. The album's line is
  worked out from its songs, never stored, so the two can never disagree.
- **Show it** as one grey line under "System · N songs" on the game page ("Music by …"), under a song's title only
  when that song differs from the rest of its album, on the lock screen as the artist, and in search.
- **Fix by hand:** "Composer…" in the game's "…" list and in a song's press-and-hold list. Kept on this device in
  the same record, and never overwritten by a re-import.
- **His ~13,000 existing songs** get it without re-importing: the device kept each song's file for chip audio, and
  the tags are in it. About 85% of them will get a name. One background pass, one album at a time.
- **No outside source is proposed.** No website lookups, no table of games. A missing name stays missing until he
  types one.
- **Order of work:** after the stub-store branch is live. The names add about 0.45 million characters to the song
  records; the old localStorage had 0.32 million free.

## 1. What the files carry

Measured with a read-only header script over `music-downloads` (nes, game-boy, snes, ps1, ps2, n64). "Real name"
means not empty and not a placeholder (`<?>`, `Unknown`, `?`).

| System | Format | Song files | With a real name | Albums with a name | Albums where songs disagree |
|---|---|---|---|---|---|
| NES | .nsf header | 134 | 70 (52%) | 70 of 134 | one file per game, so none |
| NES | .nsfe `auth` | 36 | 36 (100%) | (inside the 70) | same |
| Game Boy | .gbs header | 54 | 50 (93%) | 50 of 54 | none |
| SNES | .spc ID666 / xid6 | 4,067 | 4,055 (99.7%) | 107 of 107 | 24 |
| PS1 | .psf / .minipsf `[TAG]` | 2,530 | 2,460 (97%) | 40 of 42 | 7 |
| PS2 | .psf2 / .minipsf2 `[TAG]` | 1,268 | 1,167 (92%) | 19 of 22 | 4 |
| N64 | .miniusf `[TAG]` | 4,346 | 3,810 (88%) | 64 of 74 | 8 |
| **All** | | **12,435** | **11,648 (94%)** | **350 of 433 (81%)** | **43 of the 245 one-file-per-song albums (18%)** |

So song-level data is real: about one album in six on SNES, PS1, PS2 and N64 credits different people on different
songs (one N64 album has 8 distinct credits over 91 songs). NES and Game Boy have one file per game and one name
field in it, so there the album and the song are the same thing.

Per format, with where our code reads it today:

- **NSF** (`tools/nsf/nsf.mjs` line 80): header "artist", 32 bytes at 0x2E. One per file. Cut off at 31
  characters (seen: `S.Fukutake,K.Hanzawa,H.Funauchi`). 64 of 134 files say `<?>`.
- **NSFe** (`nsf.mjs` lines 36 and 56): `auth` chunk = game, artist, copyright, ripper. No length limit, so it is
  fuller than the .nsf of the same game (21 NES folders hold both and the two differ: the .nsfe lists more names).
  The format also defines a per-track author chunk (`taut`); **0 of 36** files have one. Not worth reading yet.
- **GBS** (`tools/gbs/gbs.mjs` line 41): header "author", 32 bytes at 0x30. One per file.
- **SPC** (`tools/spc/spc.mjs` lines 36, 51, 63): ID666 "artist" **per song**, 32 bytes; xid6 item 0x03 is the long
  form (372 files have one, and `parseSPC` already prefers it). Two defects found:
  - the binary layout keeps the artist at 0xB0, the text layout at 0xB1; line 36 always reads 0xB1. 1 of 4,067
    files is binary and loses its first letter.
  - names are read byte by byte as Latin-1. 74 files hold UTF-8 or accented names (`Jean-FranÃ§ois` on screen).
  - xid6 "publisher" (0x13) is in 4,034 files. It is a company, not a composer: not shown.
- **PSF / PSF2 / USF** (`tools/psx/psf.mjs` lines 20 to 29 read every tag; `src/audio/chip.js` lines 733, 797, 840
  keep `artist`): `artist=` per file, so per song. A `composer=` tag exists in 19 PS2 and 242 N64 files and differs
  from `artist` in 57 of them; we never read it. The shared library file (.psflib) has an artist in 17 of 218; the
  .usflib and .psf2lib never do.
- **VGM** (Genesis, `chip.js` line 691): GD3 "author", already read into `artist`. No Genesis rips in the sample.
- **.m3u**: three different things.
  - NES album playlists carry comment lines. `# Music by <names>` is in 85 of 134 NES albums, 71 with a real name.
    **14 albums have a name there and `<?>` in the .nsf.** It is also not cut at 31 characters.
    `parsePlaylist` (`src/import/hub.js` line 165) drops every `#` line.
  - Game Boy playlist lines are "Title - Artist - Game - ©…"; the artist equals the .gbs header's. Nothing gained.
  - NES playlist lines are "Game - Artist - Title" in the convention, but in this sample only 272 of 2,468 lines
    have that shape; the rest are a bare title. `parseM3u` (hub.js lines 122 to 159) keeps the title only.

**Read and then dropped today:**

| Where | What happens to the name |
|---|---|
| `src/import/hub.js` 381 to 387 (`importTagged`) | the file is parsed (the result has `.artist`); only game, title and track number are kept |
| `src/import/capture.js` 483 to 490 (`openChipImport`) | every file parsed again; the **first** file's artist becomes `nsf.artist` |
| `capture.js` 509 | shown once, in the import sheet's heading ("GAME — ARTIST"); kept nowhere |
| `capture.js` 797 (`draftWrite`) | the stub is written: title, order, src, zip, effect, meter, tempos. **No artist.** |
| `capture.js` 2149 to 2161 (`impEffectsBackfill`) | stored files are parsed again for the effect verdict; `p.artist` is in hand and unused |
| `src/player/player.js` 401 | the lock screen is sent `artist: ""` (`nowplaying.js` line 25 already passes an artist through) |

## 2. Outside sources

Only the rip's own files are used. In order, first one with a real name wins:

1. the song file's own tag: `composer=` then `artist=` (PSF family); xid6 then ID666 (SPC); `auth` (NSFe)
2. NES and Game Boy: the album playlist's `# Music by` line, when it is longer than the header's name or the header
   has none (the header is cut at 31 characters)
3. the .nsf / .gbs header
4. PS1: the set's .psflib `artist`, for a song whose own file has none

Not proposed:

- **Zip and folder names.** They carry the game, a date and a company ("(1989-12-22)(Konami)"), never a composer.
- **A table of games and composers shipped in the app.** It would be a list of game titles inside the product
  (the store rule is no game titles), it is a per-game table (the "no one-time hacks" rule is written for capture
  engines, but the reason is the same: the next game is still blank), and somebody has to keep it right.
- **Looking names up on a website** while the app runs.

What stays blank: about half of NES albums, 4 Game Boy, 10 N64, 3 PS2, 2 PS1 in this sample. Those get a name when
Josh types one (§4.5), and say nothing until then. A blank is never filled with a company or a ripper's name.

## 3. Data model

**Per song is the stored truth. The album is computed.**

Stub fields (the record `ff1roll-draft-<song>`, which the stub-store branch moves into IndexedDB `nr-kv` with the
same key and the same JSON, so nothing about the move changes):

| Field | Written by | Meaning |
|---|---|---|
| `composer` | import, backfill | the credit as the file says it, one string (`"Noriko Matsueda, Takahito Eguchi"`). Absent when the file has none. |
| `creditV` | import, backfill | `1`: this song's file has been read for a credit. Same job as `effect.v`: the backfill skips it; raising the number reads everything again. |
| `composerUser` | his edit only | his own text for this song. Wins over `composer`. `""` means "he says: none". Absent = follow the file. |

- The string is kept **as written**, after: trim; decode as UTF-8 if it is valid UTF-8, else Windows-1252 (the rule
  `decodeM3u` already uses); drop it if it is a placeholder or holds control characters. No re-spelling, no
  translating, no merging of "K. Kondo" with "Koji Kondo".
- **Several composers on one song:** one string. For comparing and for search it is split into names on `,` `;`
  `&` `/` and the word "and", outside brackets ("Nobuo Uematsu (arr. Hitoshi Sakimoto)" stays one name).
- **The album's line** (new pure function, `albumCredit(songs)`, songs only, sound effects not counted):
  - every credited song has the same set of names → that string, as written;
  - otherwise the names, most songs first, at most three, then "and N more".
- **When songs disagree:** the "main credit" is the one carried by more than half of the credited songs. Songs with
  the main credit show nothing extra. Every other credited song shows its own credit under its title. If no credit
  has more than half, every credited song shows its own.
  - Example: 75 songs, 60 by A, 10 by B, 4 by C, 1 by "D, B". Header: "Music by A, B, C and 1 more". The 60 rows
    are plain; the other 15 show their name.
- **Two songs "agree"** when their name sets match ignoring case, spacing and order ("A & B" = "B, A").
- **Bundled albums** have no stub. They read `album.json`: `"composer": "…"` for the album and an optional
  `"composers": {"<song slug>": "…"}` for single songs. Same display rules.
- **Size:** the sample's names average 20 characters; with the field names that is about 35 characters a song,
  about 0.45 million characters at 13,198 songs (the stubs are 4.4 million now). Fine in `nr-kv`. It does **not**
  fit the old localStorage (0.32 million free), so: import writes the fields through `songLS` like every other stub
  field, and the backfill runs **only when the store is live** (`S.kv.mode === "live"`). In any other mode it does
  nothing and tries again next launch.
- Hand edits survive a re-import and a replace the same way `effectUser` does: the two places that carry it
  (`capture.js` 795 and 1197) carry `composerUser` too.
- A library export carries the stubs whole (`src/platform/export-core.js` line 147), so the names and his edits
  ride along with no extra work.

## 4. Where it shows

### 4.1 The game page

A third line under the title, grey, same size as the line above it. Wraps to two lines, then "…".

One composer:

```
‹ Library                                  …

Tetris Attack
SNES · 46 songs · 6 sound effects
Music by <the name in its files>

[ ▶ Play ]  [ ⤮ Shuffle ]

 1   First song
 2   Second song
 3   Third song
```

Songs disagree (main credit plain, the others named). The credits are the sample's real ones for this rip; the
song titles are stand-ins:

```
Chrono Trigger
PS1 · 75 songs
Music by Yasunori Mitsuda, Nobuo Uematsu,
Tsuyoshi Sekito and 1 more

[ ▶ Play ]  [ ⤮ Shuffle ]

 1   First song
 2   Second song
 3   Third song
     Nobuo Uematsu
 4   Fourth song
```

No name in the file: the line is simply not there (no "Unknown composer").

`psSongRow` already takes a grey sub-line (`sub`, player.js line 601); song rows pass `""` today.
The library list's rows ("SNES · 14 songs") stay as they are.

### 4.2 Now playing

- **Lock screen, Control Center, car:** the artist field = the playing song's credit (`player.js` 401). Free: both
  the browser path and the native plugin already take `artist`.
- **The bar** (second line, today "Game · 3 of 46"): unchanged on a phone, where there is no room.
  The Up next sheet's heading shows it:

```
▶ Third song
  Chrono Trigger · Nobuo Uematsu                3 of 75
```

### 4.3 Search

A search also matches composer names. A hit on the album's line keeps the whole game; a hit on one song's own
credit lists that song under its game, like a title hit does now (`playerFilter`, player.js 158).

```
[ uematsu                    ]

Chrono Trigger                      (10 of its songs are his: listed)
PS1 · 75 songs
     Third song — Nobuo Uematsu
     Ninth song — Nobuo Uematsu
Another game                        (its whole album line matches: the game, no song list)
SNES · 61 songs
```

`playerGames()` runs on every bar update, so the credits are **not** added there. A memo (`playerCredits()`, one
entry per game, built on first use, dropped when an import, the backfill, an edit or a removal bumps a counter)
serves the game page and search.

### 4.4 Sound effects

They keep their own grey reason line ("Skipped by…"). No composer on effect rows; effects do not count toward the
album's line.

### 4.5 Fixing it by hand

Imported games only (a bundled album is fixed in its `album.json`).

- Game "…" list → **Composer…** → an in-app sheet:

```
Composer — <game>
[ <name he types or picks>              ]
From the file: (none)

[ Save ]   [ Use the file's ]   [ Cancel ]
```

  Save writes `composerUser` on every song of the game (one batch). "Use the file's" removes it from all of them.
- Press and hold a song → **Composer…** → the same sheet for that one song.
- The field offers names already in his library as he types (a `datalist`), so most fixes are two or three taps.
- **Where it lives:** in the song's stub on this device, next to his Song / Effect mark. The Retro Player has no
  annotations and no sync, so there is nowhere else; it travels in a library export. Nothing is written to a repo.
- No native dialogs: the sheet is the same kind as the Remove confirmation.

## 5. Bundled albums

- **Josh's own albums:** `album.json` gets `"artist": "Night Roll", "composer": "Josh Cough"`. The demo-library
  branch's `tools/demo-albums/bundle.mjs` (lines 24 and 65) already writes exactly that; this plan only makes the
  Player read `composer`. His name appears inside the app on his own songs, as he said it could.
- **Starters** (`albums/starters/album.json`), per song because the album is mixed:
  `fur-elise` and `moonlight-sonata-1` → Ludwig van Beethoven; `gymnopedie-no-1` → Erik Satie;
  `bach-prelude-in-c` → Johann Sebastian Bach. Two of four is not more than half, so every row shows its composer
  and the header reads "Music by Ludwig van Beethoven, Erik Satie, Johann Sebastian Bach".
- The starter titles carry the name today ("Für Elise (Beethoven, A section)"). With the composer under the title
  that says it twice: see Q5.
- Published console albums in the repo (`albums/nes/…`) show nothing until their `album.json` has a `composer`.
  Step 3's tool can fill it from the vault file's own tag.

## 6. Backfill for the ~13,000 songs already imported

**Yes, without re-importing.** The device kept every song's file for chip audio (IndexedDB `ff1roll` → store
`nsf`: the whole .nsf / .gbs once per game, and for SPC, PSF, PSF2 and USF each song's own file; `capture.js` 820
to 822). `impEffectsBackfill` (capture.js 2125) already reads those files back and parses them, album by album.
The composer pass is the same loop with a different field.

- **How:** for each import folder with a song whose `creditV` is not current: read the album's record, parse each
  file's tags (headers only: no emulation, no audio), write `composer` + `creditV` to the stubs in one batch.
- **Cost:** it has to read each album's stored files. In the sample that is about 1.1 GB for 12,435 songs
  (SPC 65 KB a song, PSF 124 KB, PSF2 458 KB, miniUSF 6 KB, plus the shared libraries, which sit in the same
  record). An album's record comes back whole, so the biggest single read is one PS2 album, about 50 MB. Run one
  album at a time, after the Library is on screen, only while nothing is importing or rendering, yielding between
  albums; an album it finished is never read again. Expect a minute or two of background reading in total, spread
  over as many launches as it takes. Step 6 measures it on his phone's data before it ships.
- **What he sees:** nothing while it runs; names appear on game pages as their album is done.
- **Expected result** (his phone's counts by system × the sample's rates): about 11,300 of 13,198 songs, 85%.
- **What it cannot do:**
  - NES albums whose only name is in the playlist's "# Music by" line (14 of 134 in the sample): the playlist was
    not kept. They get it on a re-import, or by hand.
  - Genesis (.vgm): the file is not kept on the device. Re-import or by hand.
  - A song whose stored file is gone.
- It never deletes or rewrites anything else in a stub, and never touches `composerUser`.

## 7. Steps, sized for builders

Starts **after stub-store is merged** (steps 2, 5 and 6 edit lines that branch rewrites, and write through
`songLS`). Steps 1 and 3 do not depend on it and can start now.

| # | Step | Size | Done when |
|---|---|---|---|
| 1 | **Readers.** One `credit` per parsed file: PSF family `composer` then `artist`; SPC binary offset 0xB0; UTF-8-then-1252 decode for NSF, GBS, SPC; placeholder filter in one shared function; `parsePlaylist`'s sibling that returns the `# Music by` line; .psflib artist fallback. Move this plan's sampling script into `tools/credit-audit.mjs` (read-only, prints the §1 table). | small | vm tests on text fixtures for each format (the make-test-* generators already write an artist); `credit-audit` over `music-downloads` prints the §1 numbers, and the 74 accented SNES names read right |
| 2 | **Model.** New `src/model/credits.js` (names split, same-set test, `albumCredit`, main credit); added to index.html's modulepreload list and sw.js `APP_MODULES`. Import writes `composer` + `creditV` at `capture.js` 797 from the row's own file (not the first file's); `composerUser` carried at 795 and 1197. | small | vm tests: one composer, mixed with a majority, mixed without, multi-name strings, re-import keeps his edit; `node tools/split/check.mjs` passes |
| 3 | **Bundled.** `album.json` `composer` / `composers` read for bundled games; starters filled; a tool line that fills a published album's `composer` from its vault file. | small | starters and one of his albums show the right names in the browser |
| 4 | **Screens.** Game page line and song sub-lines; lock-screen artist; Up next heading; search (with the memo). CSS in `css/app.css`. | medium | screenshots, phone width and iPad width: a one-composer game, a mixed game, a game with none, a 6-name game (two lines then "…"); search for a composer; the lock screen on his iPhone |
| 5 | **Hand edit.** "Composer…" sheet for a game and for a song, datalist of known names, "Use the file's". Help entry, FEATURES keyword, Ask action (or "not applicable" in the commit), CHANGELOG line. | medium | edit → reload → the name is still there; re-import the same zip → still there; XCUITest on the real sheet |
| 6 | **Backfill.** `impCreditsBackfill`, gated on the live store, one album per idle turn, resumable. | medium | replay of his phone's pulled data in Brave (muted): count of songs with a name, total time, biggest album read; then on his phone: the debug line with the same counts |
| 7 | **Code review** (Fable), then install. | small | review notes answered; note to Josh says "proved by: …" with the screenshots |

Steps 4 and 5 can run side by side once 2 is in. Seven steps; two medium builders' worth of work in the middle.

## 8. Risks

- **Wrong names in the tags.** Rips are tagged by fans. We show what the file says; the hand edit is the fix.
- **"Artist" is not always a composer** (a sound team, an arranger). "Music by" is true for all of them; "Composer"
  would not be. See Q1.
- **Name splitting** is for comparing and searching only. The screen shows the file's own string for a single
  credit, so a bad split cannot garble a name there; it can only make a "and N more" count off by one.
- **Backfill memory on the iPhone:** one big PS2 album is about 50 MB in one read. The effect backfill already does
  the same read. If step 6's replay shows trouble, skip albums over a size and leave them for a re-import.

## QUESTIONS (the builder uses the default; nothing waits)

- **Q1. The words on the line.** Options: (a) "Music by Yuzo Koshiro" (b) "Composer: Yuzo Koshiro" (c) just
  "Yuzo Koshiro". **Default: (a)**, because some tags name a sound team or an arranger.
- **Q2. Many names.** Options: (a) three names, then "and N more" (b) all of them, however long.
  **Default: (a)**; all of them are in the game's "…" sheet heading.
- **Q3. A song's own name: when?** Options: (a) only on songs that differ from the album's main credit (b) on
  every song of a mixed album. **Default: (a)**, as he asked.
- **Q4. Search by composer.** **Default: yes**; the placeholder becomes "Search games, systems, songs, composers".
  Say if the longer placeholder is unwelcome and it stays as it is with the search still matching.
- **Q5. Starter titles.** "Für Elise (Beethoven, A section)" would sit above "Ludwig van Beethoven".
  Options: (a) shorten to "Für Elise (A section)", "Gymnopédie No. 1", "Moonlight Sonata, 1st movement",
  "Prelude in C (BWV 846)" (b) leave the titles. **Default: (a)**. These are the public-domain starters, not his
  songs.
- **Q6. A table of composers for games whose files have none** (about half of NES). **Default: no** (§2). He fills
  the ones he cares about by hand.
- **Q7. The DAW edition.** The same import code runs there, but its stubs stay in localStorage.
  **Default: Player only** for the backfill and the screens; the import still writes the field everywhere (35
  characters a song).
- **Q8. Sound effects.** **Default: no composer shown on effect rows**, and they do not count toward the album's
  line.
