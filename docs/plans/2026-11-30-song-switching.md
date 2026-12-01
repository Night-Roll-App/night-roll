# Song switching: one song list instead of Local vs Published

Plan only, no code. Josh #1299: "I hate the local versus published stuff... To get
from Night Roll sketches in Local to Night Roll sketches in Published in the File
menu is like 10 steps, and then I end up having to go back-and-forth between them
all the time and it sucks."

Read from the code of night-roll-ipad (master and `next` are identical in every
file below) and night-roll-daw `src/`. Tap counts are counted from the code, not
tapped through on a device.

## 1. What Local and Published are today

| | Local | Published |
|---|---|---|
| What it is | The copies and drafts on this device | The song list in the GitHub repo (`manifest`, read as the catalog) |
| Native storage | `Documents/Songs/<dir>/` with `meta.key` = the song's path (`MySongs.load`, `SongStore`) | fetched from the repo; file copies cached on the device |
| Web storage | `ff1roll-draft-<path>` and friends in localStorage + IndexedDB (`draftKeys()`) | Pages / raw GitHub (`publishedPaths()`), cached by sw.js or the app's `repo` store |
| How a song gets there | New song, Save As, import, capture, or "✎ Edit locally" on a published song | Publish (one commit: .mid + .rollnotes.json + .notes.txt + manifest) |
| Row words | never saved / not published / changed since publish / annotations changed here / published | plain, or "· local copy" |

Facts that matter for the fix:

- **A song is one path.** `albums/compositions/nightroll/ambush.mid` is the same
  key in both places. The local copy and the published file are two states of one
  song, not two songs.
- **The local copy already wins.** Tapping a published row that has a copy opens
  the copy (`Library.resolve`, web "draft wins"). Open Recent and the AI's
  `open_song` do the same.
- **Native search is already merged.** `SongPicker.results` lists local songs,
  then published songs that have no copy. So is the Save As / Move folder list
  (`folderChoices()` = this device's folders ∪ the repo's).
- **Only the folder tree is split.** Both pickers (File ▾ › Open… flyout and the
  crumb's Open sheet) draw `LOCAL · this iPad` folders, then `PUBLISHED · <repo>`
  folders, as two separate trees (`LibraryIndex.localTree` / `publishedTree`; web
  `renderSongGroups`/`renderFolder` in ui/chrome.js and `fsubAlbums`/`fsubFolder`
  in import/hub.js). The picker opens in the section of the song that is open,
  and a folder in one section never shows the other section's songs.

Why two trees: the 2026-09-27 design (docs/song-organization-proposal.md) wanted
it obvious that a published copy is never edited in place and that drafts live on
one device. That is still true and stays true. The cost is that his own album is
cut in two: the 22 songs published in Night Roll sketches are in one tree, and
whichever of them he has edited on the iPad (plus anything not published yet) are
in the other.

## 2. Taps today

Open song: a Local song in My Compositions › Night Roll sketches.

| Task | Native | Web |
|---|---|---|
| Open a Published-only song in the same album | crumb, `‹ Compositions`, `‹ All folders`, scroll to PUBLISHED, Compositions, Night Roll sketches, song = **6 taps + a scroll** (7 through File ▾ › Open…) | same structure: **6** by the crumb, **7** by File ▾ |
| The way back to the Local one (first time) | the same 6 to 7 in reverse | same |
| Find any song by name | crumb, search field, type, row = **3 taps + typing**. The File ▾ › Open… flyout has no search | **no search at all**: browse the tree, or ask the AI (`open_song`) |
| Back to the previous song | File ▾, Open Recent, read the list, second row = **3 taps** | same 3 |

His "like 10 steps" is the 7 taps plus two list scrolls plus reading four
different lists. And the trip repeats: the picker reopens in whichever section
the open song is in, so every crossing starts from the wrong tree.

## 3. Options considered

1. **One merged list** (recommended, phase 1). One folder tree = every path that
   is local or published. One row per song. A small status word says what state
   it is in. Tap opens what it opens today. No storage change.
2. **Quick switch** (recommended, phase 2). One-tap "previous song", the last
   few songs at the top of the picker, search in every picker.
3. **Album-first navigation that ignores source.** This is what option 1 already
   gives: folders are albums, source is a word on the row.
4. **A Local/Published toggle inside each folder** ("show the other half").
   Cheaper, but keeps the two-tree idea he hates; 3 taps instead of 2. Rejected.
5. **Copy every song of his onto the iPad automatically / publish automatically**,
   so the two can never differ. Rejected: it changes real state (annotations +
   .mid) without him asking, and a silent copy can go stale against the repo.

## 4. Recommended plan

Nothing in any phase moves, copies, converts or deletes a stored song. Publish,
Edit locally, Revert, the newer-save check and "the local copy wins" all stay as
they are. Only the lists and the header change.

### Phase 1: one list (biggest win, least risk)

The picker shows one tree. Example, Night Roll sketches after the change:

```
‹ My Compositions
MY COMPOSITIONS › NIGHT ROLL SKETCHES
Ambush
Blades Under a Red Moon   · changed since publish
Carnival
Death March               · changed since publish   ✓
New Idea 3                · not published
Sunny Day
```

- A row carries a word only when something on this device is not in the repo:
  `never saved`, `not published`, `changed since publish`, `annotations changed
  here`. A clean song says nothing, with or without a copy here.
- Top level: one folder list (My Compositions, NES, Super NES, Imports, Not saved
  yet, ...), counts are the merged counts. The `LOCAL` / `PUBLISHED` headers go.
- The picker still opens in the open song's folder, and that folder now holds
  everything, so **same-album switch = crumb, song = 2 taps** (was 6 to 7).
- Unchanged per row: the two-tap ✕ on rows that have a copy here, swipe Revert
  (native), the capture folder rows (Publish folder / Discard captures), Game
  order / A–Z and Play album on a folder that is one album (songs the catalog
  does not list yet sort after it, A–Z).
- The ✕ confirm says what it does, since one list mixes both cases: `sure?
  remove this iPad's copy` on a published song, `sure? delete, it is not
  published` on a local-only one. On the native app both set the folder aside in
  Documents/Retired as today. The web's ✕ removes the draft as today; this plan
  does not widen it.

Where the work is:

- Native: `LibraryIndex` gains a merged tree (union of `order` + local keys);
  `SongPicker.tree/topLevel/folderLevel` draw it with one row builder that picks
  `localRow` when a copy exists; `PickerLocation.section` goes (or stays as a
  constant so call sites compile); search results keep working unchanged.
  Tests: Library unit tests, the picker UI tests (`header`, `folder-…`, `back`
  identifiers), parity screenshots of both pickers.
- Web: `renderFolder` (ui/chrome.js) and `fsubFolder` (import/hub.js) are two
  copies of the same split; both move to one merged list built from
  `folderTree(draftKeys() ∪ publishedPaths())`. Share one row-choosing helper
  rather than editing the two in step. Tests in tests/night-roll.test.mjs that
  call `renderFolder("local", …)` / `fsubFolder`, e2e picker specs (CI only),
  help/help.html Open entry, `node tools/build_help.mjs`, drift keyword,
  NIGHT-ROLL.md "Open as LOCAL / PUBLISHED" paragraph.
- AI: `list_songs` and `open_song` are already one list. Not applicable beyond
  the help text.

Effort: native about one builder session plus review; web about one and a half
(two pickers, more tests, docs). Needs a real look in the browser and
side-by-side screenshots before push (layout change).

Risk: low. It is a drawing change over data both apps already compute. The one
thing to check by hand: a song with a copy opens the copy, a song without opens
the published file, from every folder level and from search.

### Phase 2: switch fast

- **Previous song, one tap.** A `⇄` button beside the crumb opens the song he
  was on before this one (the first Open Recent entry that is not the open
  song). Tap again and he is back: A, B, A, B at one tap each (was 3). Hardware
  key on both apps; the builder picks a free one (default the backtick key).
- **Recent songs at the top of the picker.** Every picker level starts with
  `RECENT` and the last five songs, so any recent song = crumb, row = 2 taps.
  File ▾ › Open Recent stays.
- **Search in every picker.** Web gets a filter field at the top of the crumb
  sheet and the File ▾ flyout (titles and folder names, one merged result list,
  folder path shown under each hit). Native adds the same field to the flyout
  (the sheet has it). Find by name on the web: crumb, field, type, row.
- AI: `open_song` accepts "previous" for the song before this one.

Effort: native about half a session (button, recents rows, flyout field); web
about one session (search is new there). Risk: low. The recents list and the
open path already exist and are used as they are.

### Phase 3: retire the words in the header

- The crumb reads `My Compositions › Night Roll sketches › Death March ●`
  instead of `Local › Night Roll sketches › Death March ●`. The gold ● already
  means "not published yet"; the File menu status line keeps the full sentence.
- Help, HELP.md, NIGHT-ROLL.md and the store screenshots stop saying
  LOCAL / PUBLISHED for the song list. Settings, Publish and Versions keep
  "published" where it names an action or a copy.
- The AI's context line keeps `(path, Published|Local)`; it is for the model.

Effort: small on both. Risk: low, but it is header layout, so it gets a width
sweep in the browser and screenshots on the iPad.

### Not in this plan

- No auto-copy of published songs to the device, no auto-publish.
- No change to where songs are stored, to Publish, or to Edit locally.
- No pinned or favourite songs. Ask again if recents + previous are not enough.

## 5. After the plan

| Task | Today | Phase 1 | Phase 2 |
|---|---|---|---|
| Other song, same album, any source | 6 to 7 taps + scroll | 2 | 2 |
| Back to the song before | 3 | 3 | 1 |
| Any recent song | 3 | 3 | 2 |
| Find by name, native | 3 + typing (sheet only) | same | 3 + typing, flyout too |
| Find by name, web | browse only | browse, one tree | 3 + typing |

## QUESTIONS (the builder uses the default unless Josh says otherwise)

1. **One list, no Local/Published sections at all?** Default: yes, one list.
   Other choice: keep a small `All / On this iPad` switch at the top.
2. **What a row says.** Default: a word only when something here is not
   published (example: `Death March · changed since publish`); a clean song says
   nothing. Other choice: also mark clean copies (`Carnival · on this iPad`).
3. **✕ on rows.** Default: keep the two-tap ✕ on every row with a copy here,
   with the longer "sure?" text above. Other choice: ✕ only on songs that are
   not published; a copy of a published song goes away by Revert only.
4. **Play album on a merged folder.** Default: plays the published album's songs
   as today (your copy when you have one); songs not published yet are not in
   the run. Other choice: every row in the folder.
5. **Where "previous song" lives.** Default: a `⇄` button just left of the
   crumb. Other choice: double-tap the crumb, no new button.
6. **How many recent songs at the top of the picker.** Default: 5 (Open Recent
   keeps 10). Other choice: none in the picker, only the `⇄` button.
7. **Crumb wording (phase 3).** Default: drop the leading `Local ›` /
   `Published ›`. Other choice: keep it.
8. **Order.** Default: phase 1 on native first (his main app), web right behind
   it, then phase 2 the same way. Other choice: phase 2's `⇄` button first
   (smaller, but it does not fix the two trees).
