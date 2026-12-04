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

- Retro Player and the app: the three Night Roll Originals albums (Lantern Keep, Pocket Tides, Glass Meridian) now play exactly as the songs play in Night Roll: the same notes, the same instrument on each track (pulse waves, drums, violin, cello) and the same track volumes. Before, they were chip files built for demo videos (three channels plus noise on NES and Game Boy, three made-up instruments on SNES), so drums were too loud, Threnody had no strings and the SNES songs had the wrong instruments. Each album's line now reads "Night Roll · 3 songs" (no console name). One difference remains: Ambush's bass track uses a sample taken from a game file in Night Roll, which cannot ship, so it plays as a plain triangle wave here. Retro Player now carries only the sampled instruments its bundled songs use (5 of 36, about 13 MB instead of 83 MB), with their license notice and a credit in About.
- Retro Player: importing a game again that the library already holds writes the same short note into each song's entry as a first import does, so a second import no longer uses more of the device's small settings store than the first.
- Retro Player: Night Roll's own albums (Lantern Keep, Pocket Tides, Glass Meridian) have their own Library section, **Night Roll Originals**, last under By system, so they no longer sit among your NES, Game Boy and SNES games. Each one's line names the console whose sound it uses ("Night Roll · NES sound"), the section counts albums, and its jump chip reads **Originals**. A search for nes, gb or snes still finds them. The Starters stay under Other.
- Retro Player: the Library's systems fold. With **By system** on, tap a system's heading (NES, SNES, PS1…) to fold its games down to one line with its game count; tap again to unfold. **Fold all / Unfold all** sits beside By system. A row of system chips stays at the top of the list: tap one to jump to that system (the one in view is gold), and a system's heading stays in sight while you scroll its games. What is folded is remembered on this device, and coming back to the Library unfolds the system of the song that is playing.
- Retro Player and the app: three albums of Night Roll's own music come in the default library beside the Starters: **Lantern Keep** (NES), **Pocket Tides** (Game Boy), **Glass Meridian** (SNES), three songs each, artist Night Roll. They are real chip files played through the same emulation as an import. They are part of the app: no storage used, nothing to remove, and a phone that already has imports gets them once. An album you imported yourself is listed once, as yours. Pocket Tides was rebuilt, so Threnody II is the newest version of the song.
- Retro Player: songs open again on a device whose storage is full. A step added on 2026-12-03 wrote a note into every imported song's entry until the device's small settings store had no room left; after that every song said "couldn't open". Opening and playing no longer depend on that store having room, the notes are now a third of the size (existing ones are shortened, nothing is removed), and the app keeps some room free. When the store is nearly full the ⚠ log says so, and the debug log shows what fills it.
- Album play and the Retro Player: a song that fails to open no longer leaves the song before it playing under the new song's name. It says why, moves on to the next song, and if nothing opens the name on screen goes back to the song that is open.
- Retro Player: you choose what happens to a game's sound effects. Settings › Sound effects: **Skip** (the default — they wait at the bottom of each game) or **Play with the songs** (among the songs, tagged EFFECT); a game's "…" list holds its own choice. A track filed wrong moves in one tap: **Song** beside an effect, press and hold a song › Move to sound effects, or "…" › **Mark sound effects…** for a button on every track. The finished import says how many effects came in and offers **Play them with the songs**; nothing is asked during an import. (#1630)
- AI panel: after a network drop the Night Roll page notices the AI server is back within a couple of seconds, like the apps. (#1640)
- AI panel: finished agents stay in a "Finished" tab, newest first, instead of piling up or disappearing; the chat notices the AI server is back within a few seconds after a network drop, not 10–20. (#1644, #1640)

- Retro Player and the app: ▶ after coming back to the app no longer plays silently with the playhead moving (it took ⏮ to get sound back). When iOS had left the audio asleep, ▶ restarted it in a mode the ring/silent switch mutes; it now keeps the music mode. (#1676)
- Retro Player app: the lock screen's, Control Center's, a car's and Bluetooth headphones' play, pause, next and previous buttons now work; in the iPhone/iPad app they did nothing. (#1632)
- Retro Player Library: every game's full name shows and wraps (no more cut titles), with its system and song count in grey under it and one "…" per row instead of Play, Shuffle and ✕. Tap a game for its own page: the full name, Play and Shuffle in words, and its songs (one tap plays). "…" or a long press has Play, Shuffle, Song order and Remove, and Remove now asks first. The header and tabs stay put while the list scrolls, so Close never covers a row; ＋ Import holds files and folders; By system shows every system open; Settings › Old versions lines wrap; sliders use the app's blue. The Library's Recent songs show again (they had stopped appearing). ‹ Library goes back to the game you opened, lit for a moment, and the Library keeps its place (and an open game page) after closing or relaunching. VoiceOver reaches the … list on an iPad. Every Library tab opens at its top; on an iPad a game's title no longer slides under ‹ Library; Remove says how many sound effects go with the songs; a sound effect in Recent plays again, and Next from one stays in the effects; a tap outside the … list on a phone no longer opens the game under your finger. (#1621)
- Retro Player: a game's sound effects (screams, an earthquake, a 2-second laugh) move to a folded **Sound effects** part at the end of the game; Play, Shuffle and Next play only its songs. Nothing is deleted, and games already imported are sorted the first time the app opens. Game order no longer puts a soundtrack's unnumbered extras before its first track (Chrono Trigger, Final Fantasy VI, Donkey Kong 64). (#1629)
- AI bridge: an agent's row says "done" only once its report was really delivered, a report you set by hand is never overwritten, new agents still show when the list is full of finished ones, and a web page on the Mac can no longer close approval cards. (#1610)
- AI bridge: the Agents panel can now keep its rows up to date by itself (off until switched on), and a web page open on the Mac can no longer add or change agent rows. (#1610)
- Super Nintendo songs: notes that some games start right after stopping the same voice (Dragon Quest I&II, Castlevania Dracula X) no longer go silent; those songs had lost up to half their notes. (#1606)
- Publish all's notes.txt and the AI's read_song no longer call a song's meter 4/4 just because you opened it: a song you declared 6/8 reads 6/8, a song you declared nothing for says "not declared".
- Retro Player: importing a changed zip replaces its album (switched on); the old songs are kept 14 days under Settings › Old versions.
- Retro Player (replace still switched off): a song's own loop point, or having played it, no longer stops it being replaced; old versions are kept 14 days AND until the app was opened on 3 different days; Undo says plainly when storage is full and keeps the rest to put back; Settings › Old versions puts them back later; a zip of several games is skipped as "already in" only once every game in it came in.
- Retro Player: replacing a game from a changed zip is safer (still switched off until it is reviewed again): it matches the game by the files its songs came from, never by the zip's name alone, touches only that game's songs, keeps any song with your notes, and sets the old songs aside for 14 days with an **Undo updates** button on the finished screen.
- Importing a changed zip no longer replaces (removes) an album already in the library, for now: a review found it could remove the wrong songs. Re-imports add as before.
- Retro Player: when a changed zip replaces the game whose song is open, the new song opens in its place (the old one stayed on screen).
- Retro Player: a message said while the Library is open ("nothing to import in that archive") now shows under the Library's tabs instead of behind it.
- Retro Player: VoiceOver now reads the import screen (it read the player hidden behind it).
- Retro Player: importing a changed zip of a game you already have replaces that game: its songs come in again with the zip's new names, the old badly named ones go, and Recent follows each song to its new name (other games are not touched). (#1581)
- Retro Player: when an import finishes, ▶ Play starts the first game that came in, from its first song (Done still opens the Library).
- Retro Player: ＋ Folder… in the Library imports a whole folder; each folder of music becomes its own game, and the folder Files makes by unpacking a zip imports like the zip. A .7z, .rar or .rsn archive now says how to get it in instead of failing.
- Retro Player (next app update): files shared to the player from another app import whatever their size, through the same import as ＋ Import files… (already-in zips are skipped, an import carries on after the app closes).
- PlayStation: Final Fantasy Tactics and Xenogears now import, notes and console sound (Square's smds driver). Vibrato and volume wobble are not played yet.
- PlayStation: a Xenogears note whose sample bank is missing from the rip is now silent, as the import note says, instead of playing a wrong instrument.
- N64: Mario Kart 64 and Wave Race 64 sets now import, notes and console sound (the rest of Nintendo's Super Mario 64 music player).
- Retro Player: opening the Library now scrolls to the song that is playing, with its game's track list open, instead of stopping at the top or at the game.
- When Claude replies to a particular message of yours, its note in the ✦ AI panel's Claude chat shows that message quoted on top.
- Claude can send you pictures: they show under its note in the ✦ AI panel's Claude chat; tap one to open it full size.

- Console songs of any length can now be split into one audio track per voice for the native apps (long PlayStation and N64 songs used to fall back to one mixed track, so a voice could not be muted).
- Retro Player: when a game's music file holds more songs than its playlist (.m3u) names, its card on the import screen says so ("22 songs in file · playlist lists 5"), and Help explains that removing the playlist brings in every song.
- Import: a song counts as imported only once its notes are stored on the device. A phone that closed the app mid-import could leave songs that listed but played nothing (Mega Man 2, Mega Man V, Zelda, most of Majora's Mask); importing the same zip again now re-captures those songs instead of saying "already in, skipped".
- A console song heard for the first time while streaming no longer plays far louder than the rest: its opening seconds set its level before it starts (GoldenEye came in 6–9 dB too loud). (#1435)
- Retro Player: opening the Library scrolls to the game that is playing, marks it with the accent colour, and opens its system section for that view (your remembered open sections don't change)
- N64 songs too long for a phone's memory (GoldenEye's level themes) now stream and play with the game's own sound, instead of the "too big for this device's memory" message and synthesized voices.
- A PlayStation or PS2 song heard for the first time no longer gets suddenly louder partway through: its measured level now starts from the next play instead of jumping in mid-song when a late instrument comes in.
- Games import in their soundtrack order instead of A–Z: a plain playlist (.m3u, one file name per line) in the pick or zip sets the order, else the track number inside PlayStation / N64 files. Each game's track list (Retro Player Library, and this device's imported albums in File → Open) has a Game order / A–Z switch; Game order is the default.
- Retro Player: importing the same zips again is quick — a zip already imported and unchanged shows "already in, skipped", and a changed zip keeps the songs already in (no new capture) and only takes the new order.
- Retro Player: an import the app closed in resumes at the exact next song, even if the app was killed a moment after a song came in; a song the app closes in twice is skipped ("Skipped — the app closed twice while importing this song") and the import goes on; "import the same files again" appears only when the kept files can no longer be read.
- Retro Player: in Library > By system, each system is a folded row (arrow, name, game count) — tap one to open it, several can be open, and the player remembers which. The systems are A–Z with Other last. A search opens the matching systems.
- A PlayStation / Nintendo 64 song whose library file has a slightly different name (the song asks for "Final Fantasy 7.psflib", the file is final-fantasy-7.psflib) now finds it instead of saying "Missing its library file".
- Importing many zips at once (＋ Import files… with several picked) no longer stalls and then loses the import screen: the screen opens right away, each game joins its list as its zip is read, one zip at a time, and the songs come in one game after another
- The import screen lists the games of a many-zip pick A–Z by game name as they are read, instead of in the picker's file order
- Retro Player: the Library can list games by system (NES, Game Boy, SNES, Genesis, PS1, PS2, N64, Other) — tap By system under the search; A–Z goes back, and the choice is remembered. Searching a system's name (snes, super nintendo, gb, playstation, n64…) lists only that system's games.
- Safety copies: before one change adds or removes 4 or more bars, or rewrites more than a quarter of a song's notes (a Drummer or Bassist take, Insert or Delete bars, Save last 60s, a recording), the song as it was goes into File → Versions… as "Before a big change", and the status line says "Saved a version before this change". Undo and Redo never make one, and no later save removes one
- A Super NES or Nintendo 64 game song with six or more tracks opens with its tracks grouped by the game's own number for their sound: ◆ Sample 23 (SNES) or ◆ Instrument 44 (N64), when every program change on those tracks is that number. Only game captures get them, never your songs, imports or copies; nothing is saved until you rename, ungroup or add to one. View ▾ → Display → Instrument groups turns them off on this device (Drums stays). Fixed with it: Ungroup and adding a track now act on the right group when a song has Drums and another automatic group

- File › About shows which build you are on (Build nr-vN) and a Change log link to the page on nightrollapp.com that lists what changed in each version
- The Drummer can dock Left, Right or Bottom like the AI panel, and comes back open after a relaunch. Floating, it opens at the top of the roll with no dimming, so the drum lanes stay in sight; drag it and it reopens there.
- The Drummer's ✕ closes it without keeping (an open audition puts back what was there); the audition strip moved to the top of the roll and has its own ✕.
- Busier, simpler and more like this never do nothing silently: a step that would play the same hits is skipped, and when nothing differs the Drummer's own line says why.
- Remove a Drummer take: ✕ beside the take you hear, or hold (right-click) any take chip → Remove.

- Track group names can have spaces now (Lead Guitar): the Group… and Rename… sheets and the Ask keep them as typed, and the song saves them in quotes; names without spaces save exactly as before
- An open group is one frame in its ◆ colour around its chip and its tracks, so with several groups open you can see which tracks belong to which; a closed group chip takes a faint tint of its colour; the frame sits back from the chips (more room inside, a softer line) so its outline and theirs stay apart
- A group chip has an O beside its M and S: tap it and the roll shows just that group (the other tracks dim and still play), lit gold, fitted up and down to those tracks (a drums group fills the view with its kit lanes); tap again for every track, back to the exact view you had
- An open group's box keeps its tracks on one line when there is room
- Fixed: "Show only" a group no longer saves the other tracks as hidden. It is a view for this session, and every song opens with all its tracks showing. A song where the old Show only saved them hidden says so when it opens; hold the group chip › Unhide N hidden tracks brings them back in one tap
- Track groups are folders now: a group's tracks leave the chip row and its ◆ chip stands in for them, with its own M and S for every track in it. Tap the chip to open it (its tracks appear after it in a tinted box, each with its own M / S and voice menu, so you can change one's volume) and tap again to close; opening only changes the row, not the roll, and isn't saved. "Show only" (the roll shows just that group) moved to the group's hold menu
- The app no longer sometimes stalls at start ("didn't finish starting") after an update or on a flaky connection: it retries the files that failed and starts
- Open is one song list: each album folder holds its published songs and this device's copies together, one row per song; a row has a word only when something here isn't published, and the ✕ says whether it removes this device's copy or deletes a song that was never published
- A chop on your own song is only a view now: this device's copy, Versions and Save As keep the whole song, so reopening a chopped song no longer loses bars; Compare works under a chop. Until the iPad app update that can trim a song, a song with a chop on can't be published at all — not its music and not its annotations, and Publish all skips it — and its copy in the iPad's Files waits too; take the chop off to publish. A song saved while chopped may show as edited after this update (its published copy was only the chopped part) and stays that way until it can be published. A copy saved while chopped by an older version is checked once when opened, and the old copy kept in Versions
- A meter change, a start chop or a deleted meter/chop on published annotations now stays put after a reload or a Publish; a published annotation deleted after a meter change stays deleted; a tempo change in a song with a pickup publishes at the right beat; in a song whose meter you haven't set, a tempo change publishes where you hear it (counted in 4/4, as playback counts) instead of by the imported file's own meter label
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
- Settings → Other → Check saved copies: lists this device's song copies against their published copies (reads only, changes nothing)
- Retro Player: the bottom progress line is now a real scrubber you can drag to any point in the song
- Retro Player: ⏮ restarts the song if you are past its first 3 seconds, otherwise goes to the previous song
- Retro Player: songs start playing sooner on every console (Chip stream is now Auto by default)
- Retro Player: albums list their songs in the game's own order, and an import that stopped part-way says so in the Library
- Retro Player: an import that was cut off when the app closed picks up by itself the next time you open the app
- Retro Player: a dark margin past each end of the keyboard at full zoom
- Retro Player: a zip shared or opened from another app (share sheet, Open in) imports like ＋ Import files — an album per zip; a zip with no music says so
- About (File menu) and the Retro Player's Help tab list all four Night Roll apps, each with a View in App Store link
- Export score / tab: choose This song, This album or This folder; an album or folder exports in one go
- Exporting more than one file (several formats, per-part files, an album) gives you one zip instead of many downloads
- Export: the printed pages can show TAB under the staff, and "Notes text" is a fifth format
- Ask AI can export an album by name

## 2026-11-30

First changelog. Earlier changes: see `git log`.
