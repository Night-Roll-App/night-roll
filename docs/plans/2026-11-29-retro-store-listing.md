# Night Roll Retro Player — App Store listing (2026-11-29, store build)

Supersedes the copy in 2026-11-28-retro-player-listing.md for the first submission (that draft still had the Fall
view and no Help tab). App Store record: Apple ID 6840432330, bundle id `com.joshcough.nightroll.player`, SKU
`nightroll-player`, state PREPARE_FOR_SUBMISSION. Review notes: 2026-11-29-review-notes-retro.md.
Screenshots: docs/store/retro/screenshots/{iphone,ipad}/ (made-up chip songs only).

Rules this copy follows: formats and sound-chip names only as compatibility; no console maker, console or game
names; no "emulator" in the copy; no link to any archive; nothing bundled but public-domain piano pieces. Checked
against the player build's own Help text (help/help.html player entries) on branch retro-player, 1eb52a17.

## Name (30 max)
Night Roll Retro Player   (23)

## Subtitle (30 max)
Chip music on a piano roll   (26)

## Price
$2.99 (paid up front; no in-app purchases, no ads) — matches the website (retro-player/, press kit, home card)
and docs/plans/2026-11-28-retro-player-listing.md.

## Category
Music (primary), Entertainment (secondary).

## Promotional text (170 max)
Import your own chip-music files and watch every channel play: a piano roll that scrolls with the music, mute and solo per track, Up next, loop count and fade.   (159)

## Description (4000 max)
Night Roll Retro Player plays the sound-chip music files you already have and shows you every note while it plays.

Start a song and it becomes a piano roll: each sound channel in its own color, a playhead that follows the music, and the rest of the album lined up behind it. Mute a channel to hear what is underneath, solo the bass line, turn the drums down. Nothing you do changes the file.

PLAYS
• NSF, NSFe, GBS, SPC, VGM, VGZ, PSF, PSF2, USF and MIDI files
• Zip archives of them: the whole set and its playlist in one import
• Sound-chip files play through our own reproduction of the original sound chips; VGM files play on instrument voices

IMPORT, ONE ALBUM PER GAME
• Import from Files or any app's share sheet
• Pick several zips at once and each one becomes its own album
• A card per album shows every song arriving, each with its own progress bar
• Playlists (.m3u) name the tracks; NSFe files carry their own names

LISTEN YOUR WAY
• Library of your albums, with search
• Up next: start a track and the rest of its album follows; tap one to jump to it
• Shuffle, repeat all or one
• Loop count (1, 2, 3 or forever) and fade length for songs that loop
• Speed from 25% to 200% with the pitch kept
• Per-channel mute, solo and volume
• Background playback, lock-screen and headphone controls

HELP THAT STAYS ON YOUR DEVICE
The Help tab answers questions about using the app, such as how to import files or set the loop count, from the app's own help pages. On devices with Apple Intelligence the answers come from the AI built into your iPhone or iPad; nothing is sent anywhere. On other devices Help is a searchable page.

YOUR FILES, YOUR DEVICE
Everything stays on your iPhone or iPad: no account, no tracking, no downloads, no ads. The app comes with four public-domain piano pieces (Bach, Beethoven, Satie) so there is something to play on first launch; all other music is what you bring.

(about 1,900 characters)

## Keywords (100 max, comma-separated)
chiptune,nsf,spc,gbs,vgm,psf,usf,midi,8-bit,16-bit,retro,piano roll,soundtrack,music player,loop   (96)

No console, maker or game names (Apple rejects third-party trademarks in keywords, and Josh's rule).

## What's New (1.0)
First release: import your chip-music files and watch every channel play on a piano roll.

(App Store Connect does not show What's New for a first version; keep it for the record.)

## Support / marketing URL
Support: https://nightrollapp.com/support/   Marketing: https://nightrollapp.com/retro-player/

## Privacy
Data Not Collected. The player's only network requests are for box art (retro-player cover-art plan, 2026-12-12): after
the user imports a game it asks a public box-art database (libretro-thumbnails on GitHub) for that game's picture by the
game's name and system; nothing about the user is sent (no account, token, cookie or identifier) and the picture is kept
on the device; Settings › Covers turns it off. No game title is personal data, and nothing is stored by us: the label
stays Data Not Collected. Screenshots, the description and the review notes show no box art and no game names.
Its Help tab can answer questions with the AI built into the device; the question and the answer stay on the device
and are not stored.

## Age rating
4+. Questionnaire: every content question None; unrestricted web access No; user-generated content shared No;
messaging/chat No (the Help answers come only from the app's own help text, on the device, and are not shared with
anyone). If the questionnaire asks about AI-generated content, answer Yes, with the explanation in the review notes.

## Screenshots
iPhone 6.9" (1320×2868), docs/store/retro/screenshots/iphone/, and iPad 13" (2064×2752), .../ipad/.
UPLOAD ORDER: 01, 03, 04, 05 (four per device). 02 is NOT for upload.
1. 01-playing.png — "Into the Caverns" playing on the roll (4 channels in color, transport at the bottom on iPhone)
2. 02-library.png — NOT FOR UPLOAD: the Library labels each imported album with a console name. Kept for the record.
3. 03-import.png — import screen: a card per album, a bar per song, mid-import
4. 04-upnext.png — Up next for the playing album
5. 05-help.png — Help tab: topics and About

Every song on screen is a made-up chip tune written for these screenshots (docs/store/retro/tools/gen-albums.mjs);
no real game, company or composer name is in any uploaded frame. 02 is left out because the Library labels each
imported album with the app's console label for its file type (the website leaves 02 out too).

How they were made: the packaged player bundle (`build-www.sh --player`, daw-player 1eb52a17) in headless Chromium
at the store sizes, WebAudio stubbed and the browser muted (nothing audible), the three made-up albums imported
through the real file picker. Re-run: docs/store/retro/tools/shots.mjs (paths inside are absolute).
