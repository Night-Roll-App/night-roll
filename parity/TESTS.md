# The shared tests

Made by `node tools/shared-tests.mjs make` from the files in `parity/tests`. Do not edit this page.

26 tests that the web version and the iPad app must both pass. No test plays a sound: a test checks what the app would play and the file it exports.
The web's are played without a browser, so its answers about what is on screen, hidden or written on a button come from the page's markup and the app's own changes to it, not from a drawn page.

## A note typed and not saved is kept, and its question goes away with Discard

`annotation-unsaved`

Start from the song "tune".

1. Tap  Footer: Notes menu > open.
2. Tap  Footer: Notes menu > new.
   - Then  Annotation: text  is on screen.
   - Then  Annotation: unsaved changes (Save, Discard) > save  is not on screen.
3. Type "the tune starts here" in  Annotation: text.
4. Tap  Footer: Notes menu > open.
5. Tap  Footer: Notes menu > new.
   - Then  Annotation: unsaved changes (Save, Discard) > save  is on screen.
6. Tap  Annotation: unsaved changes (Save, Discard) > discard.
   - Then  Annotation: unsaved changes (Save, Discard) > save  is not on screen.

## The Bassist writes a take and leaves the melody alone

`bassist-writes-a-take`

Start from the song "tune".

1. Tap  Header: Edit menu.
2. Tap  Edit menu: Bassist.
   - Then  can undo  is  no.
3. Tap  Bassist: Next, takes, status > make a take.
   - Then  can undo  is  yes.
   - Then  note list  has  1.1 C4 1/4, 1.2 D4 1/4, 1.3 E4 1/4, 1.4 G4 1/4, 3.1 C4 1/2, 3.3 G4 1/2.

## The Drummer writes a take, and Put mine back takes it out again

`drummer-writes-a-take`

Start from the song "tune".

1. Tap  Header: Edit menu.
2. Tap  Edit menu: Drummer.
   - Then  can undo  is  no.
3. Tap  Drummer: Next, takes, parts to add, status > make a take.
   - Then  can undo  is  yes.
   - Then  note list  has  1.1 C4 1/4, 1.2 D4 1/4, 1.3 E4 1/4, 1.4 G4 1/4, 3.1 C4 1/2, 3.3 G4 1/2.
4. Tap  Drummer: listen to a take (keep, mine, simpler, busier) > put mine back.
   - Then  note list  is  what the song file says.

## Download the song as a .mid with the same notes

`export-midi`

Start from the song "tune".

- At the start  exported  is  none.

1. Tap  Header: File menu.
2. Tap  File menu: Download .mid.
   - Then  exported  is  midi.
   - Then  exported note list  is  what the song file says.
   - Then  playing  is  no.

## The export window offers a tuning, a capo and your own annotations

`export-window`

Start from the song "tune".

1. Tap  Header: File menu.
   - Then  File menu: Versions  is on screen.
2. Tap  File menu: Export score / tab.
   - Then  Export tab: tuning and capo > tuning  is on screen.
   - Then  Export tab: tuning and capo > capo  is on screen.
   - Then  Export score: with annotations > box  is on screen.
   - Then  exported  is  none.

## Fill bars with the drum pattern

`fill-a-bar-with-drums`

Start from the song "tune".

1. Tap the ruler at 2.1.
2. Tap  Header: Edit menu.
3. Tap  Edit menu: Drum pattern.
4. Type "2" in  Drum pattern sheet: from, to, squares > from bar.
5. Type "3" in  Drum pattern sheet: from, to, squares > through bar.
6. Tap  drumsheet: Fill (dpfill).
   - Then  note list  has  2.1 C2 1/16, 2.1 F#2 1/16, 2.2 D2 1/16, 2.3 C2 1/16, 2.4 D2 1/16.
   - Then  note list  does not have  1.1 C2 1/16, 4.1 C2 1/16.
7. Tap  Edit row: Undo.
   - Then  note list  is  what the song file says.

## Grab a note and move it

`grab-a-note`

Start from the song "tune".

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > select.
   - Then  tool  is  select.
2. Grab the note 1.1 C4 and drag it to 2.1 E4.
   - Then  note list  has  2.1 E4 1/4.
   - Then  note list  does not have  1.1 C4 1/4.
   - Then  notes  is  6.
   - Then  selected  is  2.1 E4.
   - Then  can undo  is  yes.

## Help opens the manual

`help-opens`

Start from the song "tune".

- At the start  panel  is  none.

1. Tap  Help: the manual > open.
   - Then  panel  is  help.

## Insert a bar at the cursor, then delete it

`insert-and-delete-a-bar`

Start from the song "tune".

1. Tap the ruler at 2.2.
2. Tap  Header: Edit menu.
3. Tap  Edit menu: Insert bars.
4. Tap  Insert bars sheet > go.
   - Then  note list  is  1.1 C4 1/4, 1.2 D4 1/4, 1.3 E4 1/4, 1.4 G4 1/4, 4.1 C4 1/2, 4.3 G4 1/2.
5. Tap the ruler at 2.2.
6. Tap  Header: Edit menu.
7. Tap  Edit menu: Delete bars.
8. Tap  Delete bars sheet > go.
   - Then  note list  is  what the song file says.
9. Tap  Edit row: Undo.
   - Then  note list  has  4.1 C4 1/2, 4.3 G4 1/2.

## Loop one bar, then clear the loop

`loop-a-bar`

Start from the song "tune".

- At the start  loop  is  none.

1. Drag along the ruler from 2.1 to 3.1.
   - Then  loop  is  2.1-3.1.
   - Then  looping  is  yes.
2. Tap  Transport: Play / Stop.
   - Then  within 6 seconds  position  is between  2.1 and 3.1.
   - Then  for 5 seconds  position  is between  2.1 and 3.1.
3. Tap  Transport: Play / Stop.
   - Then  playing  is  no.
4. Tap the ruler twice, quickly, at 2.2.
   - Then  loop  is  none.

## The loop button turns the loop off and on, hold and the arrow open the same menu, and the menu loops the whole song and clears it

`loop-menu`

Start from the song "tune".

1. Drag along the ruler from 1.1 to 2.1.
   - Then  looping  is  yes.
2. Tap  Transport: Hear the loop seam.
   - Then  looping  is  no.
3. Tap  Transport: Hear the loop seam.
   - Then  looping  is  yes.
4. Press and hold  Transport: Hear the loop seam.
   - Then  looping  is  yes.
5. Tap  Transport: loop menu > clear.
   - Then  loop  is  none.
6. Tap  Transport: loop menu > arrow.
7. Tap  Transport: loop menu > whole song.
   - Then  looping  is  yes.

## The metronome turns on and off

`metronome-on-off`

Start from the song "tune".

1. Tap  Transport: Metronome on/off.
   - Then  metronome  is  on.
2. Tap  Transport: Metronome on/off.
   - Then  metronome  is  off.

## The File menu offers Publish import only while an import waits

`no-import-to-publish`

Start from the song "tune".

1. Tap  Header: File menu.
   - Then  File menu: Import  is on screen.
   - Then  File menu: Publish import > the menu line  is not on screen.

## The note menu copies, cuts, pastes and deletes the note you hold

`note-menu`

Start from the song "tune".

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > select.
2. Press the note 1.1 C4 and keep the finger still until its menu opens.
3. Tap  Note menu: Copy.
   - Then  note list  is  what the song file says.
4. Press the note 1.1 C4 and keep the finger still until its menu opens.
5. Tap  Note menu: Cut.
   - Then  note list  does not have  1.1 C4 1/4.
6. Tap the ruler at 2.1.
7. Press the note 1.2 D4 and keep the finger still until its menu opens.
8. Tap  Note menu: Paste at cursor.
   - Then  note list  has  2.1 C4 1/4.
9. Press the note 1.2 D4 and keep the finger still until its menu opens.
10. Tap  Note menu: Undo.
11. Press the note 1.2 D4 and keep the finger still until its menu opens.
12. Tap  Note menu: Undo.
   - Then  note list  is  what the song file says.
13. Press the note 1.2 D4 and keep the finger still until its menu opens.
14. Tap  Note menu: Delete.
   - Then  note list  does not have  1.2 D4 1/4.

## Open another song

`open-a-song`

Start from the song "empty". Also there: "tune".

- At the start  song  is  empty.

1. Tap  Header: File menu.
   - Then  panel  is  file menu.
2. Tap  File menu: Open.
   - Then  panel  is  open.
3. Pick "tune" from  File menu: Open.
   - Then  song  is  tune.
   - Then  note list  is  what the song file says.
   - Then  playing  is  no.
   - Then  position  is before  1.2.
   - Then  panel  is  none.

## A SoundFont of your own goes to GitHub only after its question

`own-font-asks-first`

Start from the song "tune".

1. Tap  Track chips: select, mute, solo, hide > menu.
2. Tap  Track menu: name, colour, pan, volume, voices, drums > Soundfonts.
3. Pick "Old piano" from  Track menu: name, colour, pan, volume, voices, drums > Soundfonts.
   - Then  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > put  is on screen.
   - Then  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > yes  is not on screen.
4. Tap  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > put.
   - Then  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > yes  is on screen.
5. Tap  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > cancel.
   - Then  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > yes  is not on screen.
   - Then  One's own instruments (SoundFonts): only here or at GitHub too, and the button that puts one there, in a track's menu and in Publish > put  is on screen.
   - Then  note list  is  what the song file says.

## A note just written with the pencil is selected

`pencil-selects-the-note`

Start from the song "empty".

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > pencil.
2. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > quarter.
3. Tap the roll at 1.1 C4.
   - Then  notes  is  1.
   - Then  selected  is  1.1 C4.
4. Tap the roll at 1.3 E4.
   - Then  selected  is  1.3 E4.

Known to fail on the web version since 2026-12-24, to-do #2640: the web leaves nothing selected after a pencil tap; the iPad, which leads, selects the new note.

## Play, stop, and back to the start

`play-and-stop`

Start from the song "tune".

- At the start  Transport: Play / Stop  says "Play".

1. Tap  Transport: Play / Stop.
   - Then  playing  is  yes.
   - Then  Transport: Play / Stop  says "Stop".
   - Then  audible notes  is  6.
   - Then  within 5 seconds  position  is past  1.3.
2. Tap  Transport: Play / Stop.
   - Then  playing  is  no.
   - Then  position  is past  1.3.
3. Tap  Transport: Back to start.
   - Then  position  is before  1.2.
   - Then  note list  is  what the song file says.

## File, Publish opens the window with its Publish song button

`publish-window`

Start from the song "tune".

1. Tap  Header: File menu.
2. Tap  File menu: Publish.
   - Then  Publish: this song, everything > this song  is on screen.

## Settings, GitHub has the button that checks where songs go

`settings-github`

Start from the song "tune".

1. Tap  Header: File menu.
2. Tap  File menu: Settings.
   - Then  panel  is  settings.
3. Tap  Settings: tabs > github.
   - Then  Settings: GitHub token and check > check  is on screen.
   - Then  settingssheet: owner/repo — a GitHub repo of yours (cfgsongsrepo)  is on screen.
   - Then  Settings: games repository > place  is on screen.

## Settings, Other has text size, keep pitch and the note tap switch

`settings-other`

Start from the song "tune".

1. Tap  Header: File menu.
2. Tap  File menu: Settings.
   - Then  panel  is  settings.
3. Tap  Settings: tabs > other.
   - Then  Settings > Other: Text size  is on screen.
   - Then  Settings > Other: Keep pitch when the speed changes > box  is on screen.
   - Then  Settings > Other: tap moves the cursor  is on screen.

## Stretch a note longer, then shorter

`stretch-a-note`

Start from the song "tune".

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > select.
2. Tap the roll at 1.4 G4.
   - Then  selected  is  1.4 G4.
3. Drag the right edge of the note 1.4 G4 until it is 1/2 long.
   - Then  note list  has  1.4 G4 1/2.
4. Drag the right edge of the note 1.4 G4 until it is 1/8 long.
   - Then  note list  has  1.4 G4 1/8.
   - Then  notes  is  6.

## Tap does the main thing, hold opens the menu, the gear is app Settings only

`tap-and-hold`

Start from the song "tune".

1. Tap  Transport: Metronome on/off.
   - Then  metronome  is  on.
   - Then  panel  is  none.
2. Tap  Transport: Metronome on/off.
   - Then  metronome  is  off.
3. Press and hold  Transport: Metronome on/off.
   - Then  panel  is  metronome.
   - Then  metronome  is  off.
4. Tap  Metronome panel: every control > close.
   - Then  panel  is  none.
5. Tap  Transport: metronome menu.
   - Then  panel  is  metronome.
   - Then  metronome  is  off.
6. Tap  Transport: metronome menu.
   - Then  panel  is  none.
7. Tap  Header: File menu.
8. Tap  File menu: Settings.
   - Then  panel  is  settings.

## Undo and redo a note

`undo-and-redo`

Start from the song "tune".

- At the start  can undo  is  no.
- At the start  Edit row: Undo  is greyed out.

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > pencil.
2. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > quarter.
3. Tap the roll at 2.1 C4.
   - Then  notes  is  7.
   - Then  Edit row: Undo  can be tapped.
4. Tap  Edit row: Undo.
   - Then  note list  is  what the song file says.
   - Then  can redo  is  yes.
5. Tap  Edit row: Redo.
   - Then  note list  has  2.1 C4 1/4.
6. Tap  Edit row: Undo.
   - Then  note list  is  what the song file says.
   - Then  can undo  is  no.

## Write a short tune with the pencil

`write-a-short-tune`

Start from the song "empty".

1. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > pencil.
   - Then  tool  is  pencil.
2. Tap  Edit row: Select / Pencil / Erase, note values, dot and triplet > quarter.
   - Then  note value  is  1/4.
3. Tap the roll at 1.1 C4.
   - Then  notes  is  1.
4. Tap the roll at 1.2 D4.
5. Tap the roll at 1.3 E4.
   - Then  note list  is  1.1 C4 1/4, 1.2 D4 1/4, 1.3 E4 1/4.
   - Then  can undo  is  yes.

## Write part asks for its last bar and offers Write

`write-part-window`

Start from the song "tune".

1. Tap  Header: Edit menu.
2. Tap  Edit menu: Write part.
3. Type "2" in  Write part: through bar, who writes, takes > through bar.
   - Then  partsheet: ✎ Write (pwwrite) > button  is on screen.
   - Then  can undo  is  no.
   - Then  note list  is  what the song file says.
