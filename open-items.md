# Open Items

> **RESTART 2026-12-01:** read docs/plans/2026-12-01-restart-handoff.md first (bridge, watcher, the test-all build, owed native tests; the deploy hold it mentions was lifted 2026-12-01). Release steps live in checklist.md.

Standing list of things agreed but not done, and questions asked but not
answered. Prune as items close; add as they appear. (Claude: check this at
session start alongside the quiz.)

Layout (refreshed 2026-12-01, Josh #1355): **NOW** = the 2-minute read. Then "Open items (detail)" = the full text behind NOW's lines. Older dated sections and the numbered QUESTIONS FOR JOSH list follow as before. Closed items are at the bottom under "History (closed)".

## Remix with Suno (2026-12-27; branch suno-remix, plan docs/plans/2026-12-27-suno-remix.md) — built on the web, live test owed
- Owed: the first run against the real Suno (`npm run suno -- --check` spends nothing, then one song). What Suno ANSWERS is
  read by field names other people's code uses; the first run shows which hold. Then make tests/helpers/fake-suno.mjs answer the same.
- Shipping it in an app: Suno's terms say nothing about apps built on its MCP server. Ask Suno before any store build.
- The iPad app has it too (through the bridge's add-on), tested only against a made-up Suno. The first real remix from the iPad is owed as well.
- When the plan refuses the closeness setting, the helper asks a second time without it. That rests on a refusal costing nothing: check the credits on the first run.
- A real mix of separate tracks (not a re-performance) is another service: RoEx's Tonn API takes stems, and Stems export already makes them.

## Retro Scopes view (retro-player#16, 2026-12-21; branch retro-scope, plan docs/plans/2026-12-21-retro-scope.md) — web built, device proof open
- AC5 on a device: play 3 minutes in Scopes on the oldest supported iPhone and read the shell's underrun count (none expected; headless Chromium numbers are in the plan's "Measured"). The pause in the background is built and tested on the web.
- AC4 has no real song yet: no web path keeps a console song as one mixed file, so only a one-recording song shows the mix scope (vm test).
- WebKit's DelayNode on the tap is unproved on a real iPhone (Chromium only here).

## Retro Player favorites and playlists (retro-player#14, 2026-12-21; branch playlists) — web built, follow-ups open
- Native CarPlay list UI: the web hooks `nrCarPlayLists` / `nrCarPlayPlay("fav" | "list:<id>")` exist; the Swift side (Favorites and playlists in the car's list) is a separate story.
- Listening time and plays (`nr-listen`) do not follow a re-import that replaces a game (plan Q8): the same `impTrashApply` hook that moves playlists (`listsMove`) would do it. To-do.
- The grip drag is proved in the vm only (drop index, Escape, cancel); a real touch on an iPhone is owed.

## Mic record (story night-roll#61, 2026-12-21; branch mic-record, plan docs/plans/2026-12-21-mic-record.md) — built on the web, device checks owed
- Not proved: a real acoustic loopback (cable from output to input, or speaker to mic) on a real device; the e2e tests
  prove the maths and the capture path, not the browser's latency figures. Do it on the Mac and the iPad once allowed.
- iPad web view (AC5, branch mic-ipad here + night-roll-app mic-ipad): plist reason reworded, Capacitor 8 already
  grants media capture (no re-ask), the shell answers `inSec`, the blocked notice names the app. Proved by vm tests,
  e2e with a stubbed shell in Chromium, and night-roll-app tools/mic-check.mjs. Not proved on a simulator or the iPad:
  night-roll-app has no silent simulator runner. Owed on his iPad: one take in NR Web Dev (iOS asks once, the take
  lands, Settings › NR Web Dev › Microphone off gives the in-app notice). Unknown until then: whether the app's own
  AVAudioSession reports play-and-record while WebKit captures (if not, `inSec` stays 0 and only the trim corrects).
- Follow-up: a calibration helper for the trim (play clicks, record them, set the trim), instead of a number typed by hand.
- NR Native (night-roll-ipad): no mic recording; add a row to its native parity list (not touched from this branch).
- Parked branch `midi-input` touches the same #recbtn handler (input/record.js): expect a conflict there when it lands.
- Not done (UI review round 1): the new track's chip appearing when a take STARTS (it appears at stop; the track is
  made with the take so one undo removes both).
- Style-guide drift seen in the mic UI review, not this branch's (leave until a style pass): the status line is gold
  (#noteinfo, var(--gold)) where the guide's status text is `text`; emoji glyphs in chrome (＋🥁, 🗑 Remove piece,
  🔗 Share link); the track-name field in the chip's sheet is a white field; other confirm sheets still use the ALL-CAPS
  dim 12 px title (the mic sheets use appConfirm's new `plain` title); #recbtn's idle colour is still #e66767 (the
  record state now uses `bad`).

## Mixer effects (story #62, 2026-12-21; branch mixer-fx, plan docs/plans/2026-12-21-mixer-fx.md) — web built and measured, open bits
- Stems export (#60): BUILT 2026-12-24 (branch stems-export; NIGHT-ROLL.md "Stems"). Decided: stems get the MIX's master gain, so they add up to the mix file with the limiter on too. Open: a big zip through the share sheet on a real iPad; the native iPad editor (night-roll-ipad) has no stems export.
- The Effects and Limiter toggles show "on" as an accent edge and accent words (Secondary buttons); the selected strip's outline is gold (older). Josh may want one of them changed.
- Seen in the UI review, older than this change, not fixed here: track voice names in the Mixer differ from the chip names; the View menu stays open after picking an item; emoji in menus (style guide); the File menu's New-song form opens below the fold on a phone.
- The native iPad app's Mixer is not checked (web only, no Swift in this story).

## PS1 / PS2 fast start and over-budget register songs (story #29, 2026-12-17; plan docs/plans/2026-11-29-stream-all-chips.md steps 8 and 9) — built, iPhone proof owed
PS1/PS2 songs whose whole render fits fill (first chunk after the parse); register songs too long to hold whole stream in a window seeked by snapshots. Mac numbers in NIGHT-ROLL.md "Fast start". Open: the iPhone timing (a PS1 and a PS2 song from ▶ to sound, under 3 s) once installs are allowed; an ear check of a long SNES song's seek and loop wrap on the phone. Not done: a snapshot at each loop / seam span start (the 2 s pinned loop start covers the wrap's seek today).

## The web DAW over the relay (to-do #368, 2026-12-14; branch web-relay, plan docs/plans/2026-12-14-web-relay.md)
- Built: pairing in Settings → AI, auto road with fall-back. The road choice is Roundhouse's shared createRoads since
  to-do #477 (branch auto-road); vendor/link is pinned to that branch's commit: re-run
  `node tools/link-sync.mjs --ref <merged sha>` once the Roundhouse PR is merged.
- Story Night-Roll-App/night-roll#23 (2026-12-16, plan docs/plans/2026-12-16-ai-away.md): the usage line and Stop
  (PR #6, to-do #369) and Write part (PR #7, to-do #443) go through the relay; both route lists (Roundhouse main) carry
  them; proved locally through a real bridge's relay (docs/plans/2026-12-14-relay-stop-*.png, -write-part-relay.png).
- Open: stems. Roundhouse (the home bridge) has no stems at all (only the old claude-bridge's bridge/stems.mjs), and
  the relay carries 4 KB messages, 600 a minute, 100,000 a day (uploads capped at 1 MB): a recording and its stems do
  not fit. Needs Josh's pick: a blob store beside the relay (R2; a worker deploy), notes only, or home only.
- Stop during a tool call now ends that round's job on the Mac (claude-bridge #84; vendored from branch nr-pin-stop adc76e15 = old pin + the fix, since a sync of claude-bridge main breaks the vendored bridge/: it imports tools/ that ai-sync does not copy).
- Open: proof on the iPad over a real relay with the home network off (needs Josh's pairing; install Write part's
  note model at home first: its install does not go through the relay).

## Bars on the music's own beat — web DAW (#1797, #1823, 2026-12-04; shipped, theory/own-beat.js; checked 2026-12-12: still open as listed)
Captures off their file's grid draw roll/ruler/strip/fall lines on the found beat (FF2 Waltz: 16/16 bar lines on the bass). Left open:
- Readouts done (to-do #44, docs/plans/2026-12-04-own-beat-readout.md): the LCD, Go to bar, a note's tap line and the canvas label count the ruler's bars.
- To-do #44 part 2 (docs/plans/2026-12-04-own-beat-everywhere.md), web steps 1–4 shipped: the mapping layer (model/grid.js), the ☰ Notes list/band lines/subtitle, the annotation editor with the dirty-field rule (browser-proved edit→reload→compare), Insert/Delete bars. Anchors stay in the file's frame; nothing migrated.
- Step 5 Ask shipped: context, actions, read_bars/read_song, annotations by tick, bars sheets, tempo scaled, frame id, held grid per act call, guard test; review C4/C5/C7/C8 fixed. Picked: the AI's frame is the LEARNING ruler in both modes (no Normal leak) — in Normal a 3-beat ruler can number bars differently from what the AI says; say if Normal's AI should follow Normal's ruler.
- Step 5 code review fixed (tempo/pickup/chop values in the ruler's units, bar 1 = song start for go_to/play/select, read_song + notes export on the context's bars, wider guard test). Since fixed: item 7 (half a tick of start slack at an insert/delete cut line), the seamParsePos epsilon, and the tempo question — picked: the LCD, the song's bpm label and the tempo field show the music's bpm (the AI's number; Normal's ruler beat on screen), stored tempos stay in the file's quarters; say if the screen should keep the file's number. Done since: askDrummerRange's half-16th pull-back only on an own grid, the `jumpBarCap` comment, `S._ownBeatDocs` cleared when Publish all ends.
- Done from step 5: **✦ Annotate** counts the ruler's bars (windows, NOTES, FACTS, his annotations, written anchors; one grid held per run). **Drummer/Bassist** asked through ✦ Ask write on the music's beat (review A8, `genOnGrid`: the generator runs on a frame where ruler bar k = file bar k, its take comes back through the grid's line); **Write part** reads a take on the grid its request counted (already wrote in ruler bars). Proved in vm only (a capture's music is locked in the app). Left: the Drummer/Bassist SHEETS' own bar fields are still the file's (unreachable on captures). Review B13 (chat history quoting old-frame bar numbers): only the frame id line in the context so far. Normal-mode exports stay on the Learning ruler — the steps 6–7 review (item 7) ties them to Normal's Ask following Normal's ruler, which is still the open pick above.
- Steps 6–7 shipped (web): the score view cuts measures on the ruler's bars (browser-proved on the Waltz, Normal: 3-beat measures under ruler bars 1–10); MusicXML, tab, pages and `.notes.txt` on the LEARNING grid in both modes (same bytes Normal/Learning/custom grid); the query tools and dump_notes.mjs count the Learning ruler with a "bars count the ruler" header. Picked: an exported MIDI keeps the file's own ticks (the plan lists score, MusicXML, tab, print only); say if MIDI should be re-timed to the ruler. Steps 6–7 code review fixed (tempo field shows a stored tempo exactly with no own grid; Notes-list tempo text, Normal x/8 bpm = Ask's, other-song .notes.txt pickup, tools' --json frame + "b" lengths, one address per early note, measure 0 cut as the ruler). Step 8 docs done. QUEUED: review 7 (Normal-mode exports count Learning's bars — follow Normal's ruler when Normal's Ask does); `S._ownBeatDocs` is never cleared; captures with an own grid that already have a committed .notes.txt need `node tools/dump_notes.mjs` on their album; then the iPad steps 9–11.
- Found while building: a capture's music is locked (✎ Edit makes a "copy" origin), so an edited capture loses its own grid (originOf ≠ capture) and the bar sheets' own-beat path is reached by annotations only. Picked: leave it; say if an edited capture should keep its beat.
- Fixed on the way: Insert bars gave a plain text note an end (openGapShift moved the synthetic n.end; now only real spans, as closeGap).
- Learning mode: picked "beat + bar 1 from the finder, count = his declared timesig else 4" (a 3-beat bar would tell him the meter). Say if he wants the found count in Learning too.
- Native (night-roll-ipad) twin: shipped on night-roll-ipad master (own-beat score, annotation form, export, steps 9–11; its CHANGELOG Unreleased); its review leftovers are in NOW › Night Roll Native. (checked 2026-12-12)

## Write part — writers on the Mac (#1805/#1806, 2026-12-04; web + native on main/master; plan docs/plans/2026-12-04-write-part-writers.md; checked 2026-12-12: proof, keep counts, speed, fine-tune and Capacitor check still open — the ~2026-12-11 keep-count read is due)
Web app side built (NIGHT-ROLL.md "Write part — writers on the Mac"); the bridge side is its own builder's (claude-bridge parts.mjs). Left open:
- ~~**Native parity (#1050)**~~ DONE 2026-12-04: night-roll-ipad d486c15b (+ bdf1034c, 09f3275e), on master.
- **Proof** (plan step 12): done-tests 1–5 against the live bridge once it is vendored and the engine installed; the screenshot goes in the done note.
- **Read the keep counts after a week** (~2026-12-11): Settings › Other › Copy usage → `part.keep.*`, `part.pass.*`, `part.duel.*` per writer, plus the Mac's job.json `kept` fields — the vote on whether the note model earns a place; nothing existing is replaced until then (#1806).
- **Speed**: a cached sampler (keep the model loaded between takes of one round, or a KV-cache in the runner) if a note-model take stays near a minute.
- A fine-tune of the note model stays stage 1 of docs/research/2026-12-04-note-models.md — not started.
- The Capacitor package (night-roll-app/www): check src/ask/part-writer.js and src/ui/part-takes.js are in the package list at the next iPad web-bundle sync (memory: iPad bundle differs from web).

## Song store (nr-kv) follow-ups — the stub-store build itself is closed (see History, 2026-12-12)
Plan docs/plans/2026-12-03-retro-stub-store.md; NIGHT-ROLL.md "Song store (nr-kv)". Follow-ups still open (checked 2026-12-12):
- **Q2 — delete the old localStorage copy (needs Josh's word).** After the move his phone still holds the old keys (about 10 MB). Default: never by itself; a later build offers Settings › "Free 10 MB of old song cards", which first checks every old key is in the new store. That build must also change mode.js's first-run scan (it reads the old copy to ask "was this device used"). Hold until `persist()`'s answer on the phone is known (WebKit eviction of IndexedDB vs localStorage is unverified).
- **Q1 — the DAW's imports.** Only the Retro Player moves; the DAW keeps localStorage (his compositions and annotations are written at once on purpose). Moving the DAW's imports later = `kvState`'s `PLAYER` test plus a path rule.
- **Rollback pass (plan §5.5, cut from this build).** Songs an older build imported after the move are not listed by the new one. Rules for the pass: adopt only keys absent from `meta["lsKeys"]` and from the store; add each adopted key to `lsKeys` in the same transaction; never overwrite, never delete.
- **CarPlay's list before the store is ready** lists the published games only (CarPlay is off until the entitlement).
- **Rebuild stubs from IndexedDB `ff1roll`** if both the store and the old keys were ever lost: not built. The notes (`drafts`) and chip files (`nsf`, per album with per-track entries) survive in `ff1roll`; a stub's title, order, src, zip and verdict do not live there in full, so a rebuild would give titles from the chip file's own tags and A–Z order. Size it only if it is ever needed.

## Night Roll Originals play as Night Roll plays them (2026-12-03) — checked 2026-12-12: Ambush bass stand-in and demo-video drums still open; license wording done
The three albums are now his songs + their sound annotations in albums/originals/, played by the synth (tools/demo-albums/bundle.mjs; tests/player-demo-albums compares Night Roll's plan with Retro's, note by note). Open:
- **Ambush's bass is a stand-in.** In Night Roll that track plays a sample taken from a game file (a `game:` voice); it cannot ship, so the bundled copy plays sf-abass (FluidR3 acoustic bass), the closest shippable voice measured: 16-harmonic distance 12.1 dB at the song's 76 ms notes (8.1 dB on a 500 ms note) against triangle's 22.8 (20.3). Electric bass measured 11.1 at 76 ms but 12.5 at 500 ms and its recordings start 10 ms late. Level is the app's own loudness match, not measured against the sample. To make it identical Josh would pick a shippable voice on that track in his own song.
- **Superseded 2026-12-25:** the samples are MIT by their author's own words, not CC BY 3.0 (docs/design/instruments-licence.md); web and Retro credits corrected, the iPad app's About and licence file still say CC BY 3.0. Earlier note: ~~**License wording elsewhere.**~~ DONE 2026-12-03 (f2afc08a: About, voices.js comment, NIGHT-ROLL.md now say CC BY 3.0; index.html and voices.js no longer say MIT; checked 2026-12-12). The samples are CC BY 3.0 per their source's README (vendor/soundfonts/LICENSE.md and Retro's About say so now). Still saying MIT: index.html:776 (Night Roll's About: "Sounds: FluidR3_GM by Frank Wen (MIT), via Benjamin Gleitzman's midi-js-soundfonts (MIT)."), src/audio/voices.js:54 (comment), NIGHT-ROLL.md "per-note MP3s in vendor/soundfonts/*.json (MIT, see LICENSE.md there". The coordinator fixes those separately.
- **The demo-video chip files (albums-demo/) still have the loud drums**: noise channel 2.9 LU under the pitched channels on Ambush where his mix has drums 9.3 LU under (Graveyard 5.6 vs 9.1; Threnody II on Game Boy 3.9 vs 11.4; SNES drum voice peaks 8 dB over each melody voice). Fixed levels in tools/demo-albums/{nes,gb,spc}.mjs (NES_DRUM / GB_DRUM / SPC_DRUM ignore velocity and track volume). Only the how-to videos use them now. The chip renderers themselves measured clean: 0 samples at full scale on all nine, peaks −1.6 to −6.8 dBFS after the song gain, so no shared-engine fault was found behind "I hear clipping" on Game Boy.
- `nsf.local` (a console file read from the album's own folder, chip.js) has no user now; left in place.

## Loop seam re-capture (2026-12-04) — done for 67 songs in 21 albums; left open (checked 2026-12-12: no later re-capture of the 57 held songs or the two not-run albums in git)
Device imports read their notes once on open (efc3269e, capture.js seamRereadSoon). Published albums: every song
whose whole change was the seam's gained onsets was re-captured (cap.v 4, one commit per album). Held, because the
dry run showed more than the seam (timeline changed, loop moved, or onsets lost — Josh's keep-old+add-copy rule
applies, or a -recapture copy's loop note is missing): 57 songs, e.g. FF1 prelude/epilogue, Ninja Gaiden II
credits/cutscenes, Link's Awakening main-theme/seashell-sword, Super Mario Land pipe-room, FF Legend battles.
Not run: nes/ninja-gaiden (recapture.mjs: commitImports wrote no .mid for any of its 33 rows), game-boy/tetris
(recapture.mjs crash: impBrowsing list.querySelector in the vm). SNES: tagged, never had the scan's cut — nothing to do.

## Josh thinking (#1780, 2026-12-04): Agents panel in the Night Roll DAW chat? (checked 2026-12-12: still undecided, nothing built)
The other apps' chats (Night Roll, Piano, Fretworks) should get NR Chat's improvements (text size, reply quotes #1779) through the BridgeChat pin, but NOT the Agents panel: overkill there. Maybe the Night Roll DAW gets one later (ask an agent to do several things in a song). Not decided; don't build until he says.

- Idea (#1812, not scheduled): release NR Chat + bridge as a standalone app (not Night Roll): one iPad/iPhone app to steer Claude Code on several projects at once, with the Agents panel (states, progress bars, pause/resume), approval cards, the listening watcher. Josh doesn't need raw tool output. Before it could ship: per-project setup instead of hard-wired Night Roll paths, an install for other people's Macs (bridge + hooks), sign-in/pairing instead of Tailscale-only, App Store review of a "remote control a coding agent" app, and how it sits next to Anthropic's own Remote Control.
Idea (#1781/#1782, not ready to execute): song work done by FREE local models (LM Studio), not coding. While he writes music in Night Roll, he fires off several song tasks (drum takes, parts, tagging…) to local models and sees each one in a right-hand Agents panel ("working on this song"). The panel is already generic (any program can post rows to the bridge); the missing piece is a small runner that takes a song task, calls the local model and posts its row. Goal: make the whole thing work for free.

## Retro Player box art (msgs 186–188, 2026-12-12; branch cover-art, plan retro-player docs/plans/2026-12-12-cover-art.md) — left open
- Step 8 TheGamesDB fallback: waits on Josh's key + the forum's yes (plan §3.7). Q6 lock-screen / CarPlay artwork from the cover: a follow-up.
- Not proved on a device (no simulators this session): the app's "From Files…" picker (accept=application/octet-stream, chosen so iOS never offers Take Photo — the player has no camera string), the real downscale (createImageBitmap → canvas → JPEG) in WKWebView, a real import → cover within seconds, airplane mode → waiting → cover. Check those on the iPhone + iPad before the store build.
- Defaults picked: libretro now; on by default; drawn covers stay square; USA first; manual picks this device only; any connection (Settings says ~0.5 MB per game).

## Queue: playhead vs the ear — built everywhere, not proved over Bluetooth (checked 2026-12-12)
Built in every edition 2026-12-05 (see History). Still open: prove it over Bluetooth on a device; native app-level tests could not run (simulator test host deadlocks at launch, Q58) — core tests + build only.

## Queue: leftovers of the Castlevania re-capture (2026-12-05; main part DONE, see History; checked 2026-12-12)
- Dwelling of Doom's kept loop line (14.3.5 → 1.1.5) no longer lines up with the capture (whole song from bar 1 beat 1; the line's end sits half a beat past the last note). Not moved (his annotation file).
- Same fix, not re-captured (next re-capture of those albums): Tetris (Nintendo) B-Type Success loses a 1-frame triangle tail, Mega Man 2 track 20 a 1-frame bend tail.
- Loudness stamps (`loud`) of the two albums were re-measured by the re-capture; other NES albums' stamps predate the 5-step frame counter (median 0.28 dB lower now, worst 2.8 dB), not re-measured (tools/measure-loudness.mjs).

## Queue: composer credits — step 1 SHIPPED, the rest open (checked 2026-12-12, Josh #185: "I see those at the top, above the play button, when I click into an album")
SHIPPED (night-roll 3bcf3815 + readers 178b756a, 2026-12-03; Retro 1.1 live 2026-12-05; CHANGELOG "Music by …"; code: src/player/player.js "composer credits"): every format's reader returns the credit, and a game's page shows "Music by …" (several composers: "A, B, C and N more"; Night Roll Originals: Music by Josh Cough), read from the chip file at display time, memory only. This is the top-of-page line Josh sees.
Story #24 (branch story-24-composer-credits): `IMP_CREDIT_STUBS` on (import writes `composer` + `creditV`, capture-golden re-recorded), the backfill (`impCreditsBackfill`, only when `S.kv.mode === "live"`), per-song lines on mixed albums, the lock-screen artist and search by composer are built. Follow-ups (#1099, branch composer-followups): the Up next heading (game · composer · place), the hand-edit sheet ("Composer…" in a game's … list and a song's press-and-hold list, `composerUser`, kept on a re-import and a replace), starters' titles shortened (plan Q5 default; their `composers` were already in album.json), "and N other composers", "Not credited" on an uncredited song of a credited game, a whole-game search hit says "Music by …", VoiceOver reads "by <name>". Still open: measuring the backfill on his phone's data (step 6), an XCUITest on the real sheet, and the tool line that fills a published album's `composer` from its vault file (step 3).

## (closed 2026-12-12: Learning-mode wording — see History)

## Queue: Agents panel Stop button (#1586; Pause / Resume SHIPPED, checked 2026-12-12)
Pause/Resume per row shipped (History). A Stop button (→ TaskStop by the main session) was part of the original ask and is not built; the row action route accepts pause/resume only.

## Queue: PS1 SEP follow-ups (docs/plans/2026-12-03-ps1-sep-ram.md; merged 1540bbe7 2026-12-04, 276 songs read incl. RE's 28 Unknown/; checked 2026-12-12: all still open — tools/psx/dump.mjs line 49 still takes found.vab[0])
- **tools/psx/dump.mjs** still takes `found.vab[0]` and block 0 with no pickSEP/findVB/`error` check, so its .notes.txt for these five albums disagrees with the app (Breath of Fire: the directory entry as bank). Route PSF input through psfSong.
- findVB tries 16-byte-aligned offsets only, first best score wins (a bank of one or two short samples could fit an unrelated spot): add a minimum sample count before trusting a moved body.
- **Resident Evil import HELD**: its block choice (sequence 0, from the lib's code) disagrees weakly with sexypsf's recording on 3 of 9 checked songs: 45 Windy Heliport (block 0 0.34, block 1 0.39), 21 Caught By Plant 42 (0.25 vs block 1 0.47), 40 The Tyrant's Room (0.34 vs block 2 0.54); scores low, scale search at its bound. Next: find what sexypsf's run of the RE lib actually passes to SsSepPlay (trace the call in the emulator, or a longer/cleaner recording), then import or fix the rule. The other 6 agree (04 0.86, 38 0.79, 15 0.79, 14 0.77, 08a 0.64, 11 0.54).
- **Tempo gap, some Breath of Fire songs**: 909 Cadaver, 115b, 109 NONONO run ~6% longer than their tags (ratio 0.935–0.943), and 909's recording agrees with the tag (tempo peak 0.92). Most songs match (BoF IV median 0.998). Suspect libsnd's tick timing (tempo → ticks per interrupt, rounded). Pinned in tests/psx-real.test.mjs `tagRatio`.
- **Crash 2/3 recordings run at 50 Hz**: the libs are the Europe exe, so sexypsf plays 0.83× (exactly 50/60); our timing matches the tags (Crash 3 14/14). Tempo/loop/channel checks for Crash read "cannot tell" for that reason; the song-matrix and pitch checks pass.
- **SEQ albums keep samples apart too** (findVB survey, today SEQ images read the body after the header): moved — Crash 1 29, Hot Shots Golf 36, Klonoa 14, Mega Man 8 30, Tomba 25, Tomba 2 14, Castlevania Chronicles 4, Suikoden 4, RE2 13; the signature fits nowhere for Vandal Hearts 37, Legend of Legaia 76, RE2 62, Tomba 11, Crash 1 3 (needs a looser test). Applying findVB to the SEQ branch changes those albums' renders: run the gate + verify-rip on each, Josh's ear, re-capture one album per push. Explains "Crash 1 renders silent".
- Not in this pass (plan §3): the BoF stub's reverb type/depth (0x80090001…) are reported, not applied; whether a sequence with no loop markers repeats (the play call's repeat argument); a loop end with no count is read as forever (11 RE songs) — not re-derived from libsnd's code.

## (closed 2026-12-12: Piano rhythm R0 paused item — see History)

## Queue: SNES import vs the real chip (#1606/#1619) — KOFF fix shipped (5fd34cb4, 2026-12-03), three leads open (checked 2026-12-12: REFS in tools/import-audit.mjs still holds only `spc`; no Dracula X / DQ 209 / 203 commits)
tools/import-audit.mjs (NIGHT-ROLL.md "Import audit") found and the dsp-state fix closed DQ I&II's dropped notes (44/47 songs under 90 → 2/47). Open: (1) Dracula X scores 97–100 vs the reference even before the fix: what Josh heard is elsewhere — check on the device whether those songs played the console render or the synth fallback (memory refusal / mono plan), and audit past 30 s (`--secs 120`). (2) DQ 209 Dark Dungeon ~ Floor 2 (8) and 203 Peaceful Village (85): the driver plays other notes — SPC700/timer path, diagnose with the per-voice report. (3) Add NES/GB/Genesis to `REFS` (game-music-emu has them) and audit his whole Retro library zip by zip.

## Queue: Piano sheet music — S5 spike only (checked 2026-12-12; S0–S4 SHIPPED, see History)
The plan's S5 opening "python-ly spike (fallback MIDI)" has no commit in night-roll-piano or night-roll-ear. Piano's own open-items.md holds its sheet leftovers (O2–O11, R4 beat tracking).

## Queue: NR Chat Settings › Save transcript (#1599) (checked 2026-12-12: not built — no /v1/transcript route or commit in claude-bridge or night-roll-chat)
Button in NR Chat Settings exports only what is new since the last save (Josh #1601: never re-save what was already saved; remember the last exported id per device) of the Josh↔Claude history (bridge archive/terminal-*.jsonl + inbox-*.jsonl + live files, context blocks and auto/routine notes stripped) as Markdown via the share sheet. Needs a bridge route (GET /v1/transcript, approver-only). One-off export already made 2026-12-03 to iCloud Drive › Night Roll transcripts. Morning installs: NR Chat bc4a45d (Pause/Resume) pending Fable security review.

## Queue: Guitar rhythm build (#1578) (checked 2026-12-12: G0a done — ear RhythmCore cf5b443e/7a432b6c on main, guitar Practice on it 833ad436, rhythm-core merged; G0b+ app wiring and G3 strum timing: no commits since, still open)
Plan: night-roll-guitar docs/plans/2026-12-03-rhythm-review.md (f752717f). G0a (ear RhythmCore) merges with the paused piano R0 work (ear branch rhythm-core 9ae68d7): when resuming, give that builder BOTH plans; piano R1–R4 shrink to app glue. App wiring (G0b+) waits for bass-mode to reach guitar main. G3 measures strum timing through the mic before any strum grading.

## (closed 2026-12-12: Piano rhythm build — see History)

## Queue: Retro Player sound effects + game order — shipped; device checks left (checked 2026-12-12)
- #1630 left: the device edit→reload→compare (move two tracks, change one game's choice, force-quit, reopen) on Retro Dev; screens A–H on the iPad.
- #1631: run `node tools/order-audit.mjs <localstorage.sqlite3>` on his phone library (devicectl copy of Retro Dev's Library/WebKit) when the iPhone is back on the network.
- Josh's phone: Chrono Trigger / FF6 / DK64 order comes from the .m3u inside the zips we built; fixed zips are in the agent scratchpad m3u/built-fixed/ — importing them replaces those games in game order.

## Queue: Retro Player replace follow-ups (third pass, retro-player docs/plans/2026-12-02-easy-legal-import-third-pass.md)
Items 1-4 FIXED 2026-12-16 (night-roll#21, branch retro-notes; tests/player.test.mjs "#21 AC1".."#21 AC4"): a "declared N/D" ts- stash counts as his; the purge keeps a key a newer record also holds; Undo marks an unfinished record undone before any song comes back (no mark written = nothing put back, still undoable); "updated" only when old songs moved (none moved: "1 added, old version kept (it has your notes)" / "(storage full)"). Still "new": a changed zip whose old songs were ALL annotated before the import (no plan is made; older behaviour).
Carried over (re-review F9): Up next index when the playing song has no successor; the wider record list if replace ever leaves the Player; time the index reads on his library.

## Night Roll: game covers in File → Open (Josh #783/#785, 2026-12-15; plan docs/plans/2026-12-15-covers-in-night-roll.md)
- Picked: lazy lookup (a game File → Open shows; Settings' Find covers takes all); no "…" Choose a cover… menu in the DAW; covers only in File → Open, not on the main screen. Say if you want any of them.
- Piano and guitar (#785): not built — both are native and their CLAUDE.md bars game titles and other apps' art from the app and its store screenshots. Needs Josh's call (proposed: dev builds only, a Swift port of covers-match.js with the same fixtures).

## Retro Player: every region's box, full-screen zoom, Covers for all games (to-do #408, Josh #582/#583, 2026-12-14; plan docs/plans/2026-12-14-cover-regions.md) — left open
- Not built: title screens as extra slides (another list per system against GitHub's 60-calls-an-hour API; say if wanted).
- A Japanese release under another name (Akumajou Densetsu) shows only when one of the game's names (title, zip, chip file) finds it; Choose a cover… still searches any name.
- Not proved on a device in this session's proof shots (headless Chromium): the real finger swipe and pinch in WKWebView, and the lock screen's picture (MediaSession artwork as a data: URL). Check both on the iPhone.
- Defaults picked: Default/USA/Japan/Europe only (Europe also takes a European country's box); Default replaces swiped and list picks that are this game's own boxes, keeps Files pictures, corrected matches and drawn covers.

 — review leftovers and real covers (checked 2026-12-12)
Steps 1-8 SHIPPED (History). Open: plan Q4 real cover pictures — a new plan landed 2026-12-12 (retro-player 21e0eaae: libretro-thumbnails, true box shape, on-device cache) and is not built; a cover.jpg/folder.jpg in the zip/folder, then "Choose a picture…" in the "…" list.
Review of 1-3 (retro-player docs/plans/2026-12-03-retro-ui-review-1-3.md): M1, S1-S5, S7, S8, N1, N3, N9, N10 fixed 2026-12-03. Open: S6 checked only by CSS (Close vs ＋ Import at 150 % text on a phone — padding in rem + the title shrinks; needs one look at large text), N2 (stubs parsed four times per playerGames), N4, N6, N7 (the "▶" in labels — ReplaceAlbumUITests matches "▶ Opening"), N8, N11, N12. XCUITest sees an empty web view after the "…" list is closed by a backdrop tap and a game opened (not aria-modal, not focus; may be a VoiceOver problem too), and the "…" list's items are flaky in the accessibility tree; 7b92ef72 (2026-12-03) put the "…" list in one modal with the sheet — a VoiceOver check on a device is still owed.
Picked (say if you want otherwise): a Grid title shows whole; a Grid cell keeps its "…"; a text search always lists rows; the strip is a rounded row inside the sheet's safe-area padding; ▶ Play on a game page keeps today's rule (shuffle on = starts at song 1 and shuffles the rest); ＋ Import sits in the header on every tab.

## Queue: dictation punctuation cleanup (#1562) (checked 2026-12-12: not built)
His speech-to-text messages lack punctuation (e.g. 'DAW' heard as 'door'). Idea: NR Chat/bridge offers a cleaned copy (punctuation, known terms such as DAW and Night Roll) beside the raw text; raw stays the record. Also a one-off pass over old bridge messages for readability. Needs a Fable plan.

## Backlog, low priority: Android (to-do #753, Josh #894/#896, 2026-12-16; plan docs/plans/2026-12-16-android.md; nothing built)
After Steam on Windows (#895, #897). The web DAW and the board already run in Chrome on Android (untested on a device). Order in the plan: Retro Player by Capacitor Android (4-6 days, emulator first), then Tuner on the desktop port's Swift core + Godot (spike decides), Guitar after Steam, Piano last, NR Native not ported. Needs Josh only at the start: a tablet (plan picks Galaxy Tab S10 FE), a Play account ($25, ID), and 12 testers for 14 days before a personal account may publish.

## JOSH AT THE MAC — next time you sit down (added 2026-12-02, #1521)
Too many approval cards on the iPad (grep, ls…), most say "Classifier unavailable". Fix, ~5 minutes, only you can do it:
1. In a Claude Code session at the Mac, type `/fewer-permission-prompts`. It suggests read-only commands to always allow; review and accept.
2. Try Claude Code Remote Control once (`/remote-control`), whose prompts have a real "always allow" (#1491, #1519).
Claude's side: run commands one at a time; watcher restarts alone.

~~Retro Dev storage (#1536)~~ night-roll#25 (2026-12-17): measured with tools/storage-measure.mjs on ../nsf-archive (59 games, 3,354 catalog songs): originals 919 MB (831 MB as zips), captures 287 MB, rendered audio on disk 0 (renders are memory-only; only Download audio WAVs land in Caches, now capped at 200 MB oldest-first). After an import that is ~1.2 GB; while one runs, the shell's Caches/incoming copy and the kept pick ("impsrc") add about the zips' size each (~2.9 GB peak). Settings › Storage shows each kind + Clear caches (player/space.js). Still open: (1) the device number (4.69 GB) vs ~1.2 GB + 1.7 GB of import copies is UNVERIFIED on a phone: WebKit's IndexedDB SQLite file may not shrink after impsrc is deleted; measure Library/WebKit on Retro Dev after a full import; ~~(2) impsrc could keep a reference to the shell's incoming copy instead of a second copy of the pick~~ done 2026-12-17 (#1134): zips shared or opened in the app are held by address like folder picks, so an import keeps one copy (~2.0 GB peak instead of ~2.9 GB in the model).

## NOW (2026-12-01)
Checked against git in all six repos on 2026-12-01. Deploy hold #1332 lifted by Josh 2026-12-01 ("the deploy hold is over"): pushes to main and iPad installs are allowed again.

### Marketing with James (2026-12-02)
- To-dos for Josh, James and Claude: `~/work/night-roll/business/2026-12-02-james-marketing-todo.md` (private: costs, contacts). Summary in checklist.md "Marketing".

### Data safety (open bugs that can lose his work) (checked 2026-12-16, to-do #829)
- ~~Newer-save follow-ups~~ FIXED 2026-12-16 (branch data-safety; tests/data-safety.test.mjs "follow-up 1/2/3"): a second confirm sheet now waits for the first (it took the buttons and the first open never finished; no stored data was touched); "same music" now includes controllers, pan and note shapes (a newer publish that changed only those was hidden and the next Publish from the older device put the old sound back: real loss); an "assumed" legacy chopped draft that equals the published song's view takes the newer save unasked (the question's gold Keep kept a cut-down copy as the song). Still open from that list: annotation-only publishes have no newer-save guard.
- ~~Pickup follow-up (review C2)~~ FIXED 2026-12-16 for the reload: the re-bar and chop reframe was already in the merge (data-safety plan §3); the hole left was a published entry BEFORE his start chop (a meter, key or tempo at 1.1, a chord in the hidden bars): deleted or re-typed, it came back on reload and went out with the next Publish, because its tombstone was worked back through the clamp. Entries now carry the file's own bytes (`fid`).
- ~~Publish under a start chop writes every annotation from before the cut at the view's start~~ FIXED 2026-12-16 (to-do #848, night-roll#19 and night-roll-ipad#17; plan and review docs/plans/2026-12-16-start-chop-held-annotations.md; tests/data-safety.test.mjs "#19"): the entry keeps the clamped anchors older builds read and carries its true place (`held`); chop, Publish, unchop gives back every bar, beat and length; an unpublished note keeps its place through a reload. Native reads and writes the same bytes (hides a chord, section or note wholly before the cut). ~~Annotation-only publishes have no newer-save guard~~ FIXED with it: a newer repo copy beats this device's 10-minute bridge, Publish refuses a cache stand-in or a failed read, and the GitHub write refuses when the repo's copy is newer than the one merged.
- **Left open from #848 (none loses data that is kept today):** (1) a `loop:` note's TARGET before the cut is still clamped (its text holds it; the note's own place is kept); (2) a tempo, key or meter set on the view's first beat replaces one waiting there from before the cut, as before (two at one spot would make playback ambiguous); (3) a chop moved EARLIER by a build from before the fix leaves a still-waiting entry at the old cut until the next chop change here; (4) native does not move unknown-type entries on a chop and the web writes no `held` on them; (5) builds from before the fix (the released iPad app until its next update, a cached tab) still clamp when THEY chop, and stamping on the view's first beat there still deletes a waiting entry; (6) a local Analysis answer or song note replaces a published one for the same item even if the published one is newer (found in review, older behaviour); (7) the web still shows waiting annotations at the view's start while native hides them: hide on the web too? default: leave.

### Waiting on Josh (checked 2026-12-12: items below are ear/hand/device checks no commit can close; changes since 2026-12-01: Retro Dev items shipped in Retro 1.1 (live 2026-12-05); iPad = night-roll-ipad test-all, merged into master 2026-12-16, PR #14)
- **Test list (2026-12-02; ✓ = Josh already confirmed).** iPad = night-roll-ipad test-all (installed); web = main 89f60350 (deployed); Retro Dev = iPhone + iPad.
  - iPad Night Roll:
    - ✓ Drummer cadences / drums (Josh: fine)
    - ✓ Track groups, ◆ group chips, group frame
    - ✓ First note no longer skipped on the first Play (implicitly)
    - Drummer docks Left/Right/Bottom, comes back after relaunch; ✕ closes without keeping; ✕ or hold a take chip › Remove
    - Group O button: roll shows just that group, tap again for all; a group name with a space (Lead Guitar)
    - Instrument groups: open a SNES or N64 game song with 6+ tracks → ◆ Sample N / ◆ Instrument N; View › Display › Instrument groups turns them off
    - Safety versions: Drummer over 8 bars (or Insert 4 bars) → status says "Saved a version before this change"; File › Versions shows it
    - Threnody March sits level with the chip songs (no longer ~11 dB quieter)
    - Mic in the AI chat while a song plays → Send → the song resumes where it stopped
    - File › About: Version 1.1 (build N), What's new, Full change log link, the four Night Roll apps
    - Open: one song list; ✕ says what it removes
    - YouTube keeps playing when Night Roll opens; YouTube starting stops Night Roll
    - Unmute/unsolo while a looped song plays: tracks come back at once
    - Export an album → one zip; NES/GB/SNES songs start sooner
  - Web Night Roll (just deployed):
    - NES / Game Boy / SNES songs start within a couple of seconds (Chip stream Auto); listen for ticks at the joins on an FF1 song
    - File › Export score / tab: This album → one zip; TAB under the staff on the pages (layout never seen)
    - File › About: build number, Change log link, the four Night Roll apps
  - Retro Dev (iPhone + iPad):
    - Drag the scrub bar; ⏮ restarts past 3 s, else previous song
    - Albums in the game's order; close the app mid-import → it carries on next launch
    - Share or Open-in a .zip from Files → imports as an album
    - Dark pad past each end of the keyboard at full zoom-out; Help lists the four apps
  - Each device: Settings › Other › Check saved copies → paste the result to Claude (unblocks the data-safety fix) — ask Josh: the newer-save fix (Step B) shipped 2026-12-12 without it; is the paste still wanted?
- At the Mac: paste docs/permissions-setup.md; Q58 simulator audio crash (reboot, then re-check).
- One real key test for "Connect your AI": a few dollars of credit or a free Google key. Web: rebuilt on branch byo-ai-2 (2026-12-16, its own storage apart from the bridge settings, every company stub-tested); only the real-key chat is left.
- Ear: game songs keep pitch at 50/75/125% (web, 3dd65847).
- Ear/eyes: loop seam ⟲ join on a chip-stream and a whole-render song, and #1241 (⟲ sets, ▶ plays, ■ keeps) in a browser and on the iPad.
- Ear: SNES/PS1 drum re-captures — FF5 The Battle and What?, FF8 Dead End, Saga Frontier Battle 3, Parasite Eve Urban Noise.
- Ear: Red Wings re-capture with the PITCH-pair fix (his .mid changes only on "recapture red wings").
- Device: import two SNES zips on the iPhone and tap around mid-import (#1236); Retro Player Help questions (#1237).
- Stems on a real song (Wardruna): the `clean` preset vs default.
- NR Native by hand/ear: click during a chip song, drum piece solo/mute, Pencil grab + palm rejection, Option-drag copy (unverified).
- Guitar on Windows (paused): Q26 ear token, Q27 ASIO agreement, Steam account ($100), a test on his Windows PC.
- Decisions: QUESTIONS FOR JOSH (Q47–Q58 newest open); silencing Mac crash-reporter popups (needs his yes); "remove legacy" app record (checklist.md).
- App Store: ~~Retro Player build 4 in review~~ Retro 1.1 LIVE 2026-12-05 (checklist.md). Tuner: still "waiting for Apple" in checklist.md — ask Josh: did Apple approve Night Roll Tuner?

### Built, not merged (checked 2026-12-12 against origin of every repo)
- Merged since this list was written: web `scrubber`, `stream-all-chips`, `c1-margin`, `more-apps`, `export-albums`, `demo-albums`, `drum-hits`, `test-all`, `retro-player`, `retro-zip-share-1.0`, `drum-audition`, `auto-groups`, `data-safety`, `retro-ui-4-8-again` (all ancestors of night-roll origin/main); night-roll-ipad `release-1.1` (79de44d, tagged v1.1, approved 2026-12-02), `rc-1.1`, `more-apps`, `export-albums`, `stream-all-chips`, `drum-hits`, `write-part`, `ui-split`, `song-switch`, `drum-audition` (all ancestors of master); retro-player `import-resume`, `stub-store`; `midi-input` is in main (b05d30c4). Stale, unmerged: web `retro-zip-share`.
- night-roll-ipad, checked 2026-12-16 (to-do #830; no branch deleted):
  - `test-all`: MERGED into master (PR #14, 0ca261f2). 4 of its 12 commits were already in master under other hashes (Drummer dock, About version, first Play from cold, BridgeChat setup words); landed now: safety copies, Save last 60s key filter, GM levels (Threnody), mic resume, instrument groups in the app (set_pref auto_groups runs), per-voice console stems. Dropped in the merge: its older ChipWeb sync (night-roll-daw f1482f09) and BridgeChat 3dfe39c pin (master's are newer).
  - `fix1021-shots`: in master by patch. `w4-int`: in master (only merge commits ahead). `w4-0`: obsolete, a rebased copy of work master has (`w4-0-stale` is an ancestor). `nr-zoom2`: obsolete, superseded by `nr-zoom3` (in master). `fix-995`: obsolete, an abandoned experiment redone and merged as `fix-995b`/`fix-995c`. `w5-int`: obsolete, two test-only tweaks (the mode restore is in master; the other test passes on master as it is).
  - `byo-ai`: still unmerged, not landable as it is: waits on Josh's real key test, and it edits vendor/BridgeChat, which now comes from Roundhouse (needs a re-port there first).
- Still unmerged (checked 2026-12-12): night-roll-ipad `guitar-pin-*`/`piano-pin-*`; `byo-ai` in daw, guitar and claude-bridge (waits on the real key test); `more-apps` and `bend-finger-fix`, `why-line`, `fingering-2`, `windows-m0..m3`, `bend-motion`, `real-fret-spacing`, `tab-blank` in guitar; `more-apps`, `chat-ticks-sync`, `windows-m1` in tuner; daw `howto-video`, `n64-rom`, `claude-chat`, `audio-dictation`, `archive-to-joshcough`; site `app-store-links`. daw `picker-primitives`, `dk64-song-pick`, `test-truncation`, `seamdrag-ci`, `imports-batch-1` are not ancestors of main (in by patch per the 2026-12-01 note).
- Kept as fallbacks, now obsolete: `retro-zip-share-1.0` (merged; Retro 1.1 is live, no rejection).

### Queued features (agreed, not built) (checked 2026-12-12)
- Music from ROMs: N64 stage-1 plan → Fable review → build, then PS1, PS2 (docs/plans/2026-12-01-music-from-roms.md, Q59).
- How-to videos for Night Roll, Fretworks, Tuner (docs/plans/2026-12-24-how-to-videos.md; it replaces the Dec 1 lists).
- Mac / Android / Windows for every app: audit in docs/plans/2026-12-01-cross-platform-audit.md. Default next step (phase 1): Josh opens a Google Play account ($25, 12 testers for 14 days), then Retro Player on Android via Capacitor, measured on a cheap phone; Mac by the "available on Mac" checkbox; a one-day web Tuner microphone test.
- Capture worker: BUILT 2026-12-16 (story #22). Left: a device switch for `?perf=1`, the CI-only responsiveness spec (docs/plans/2026-11-29-capture-worker.md 5.1).
- Export score/tab phase 3: BUILT 2026-12-17 (story #27) — fingering model, Include my annotations (off by default), tunings + capo. Left: the headless resolver, the one-file album book; native (iPad) port of all three; the guitar app's MusicXML reader should honour `<capo>`.
- AUv3 instruments per track (night-roll-guitar docs/research/2026-10-22-auv3-plugins.md).
- Native: Roll edit-mode side by side, web vs native, fix every difference (#941); header = web (#957, unverified).
- Market research: DAWs and guitar apps (#942).
- Fretworks/Tuner: sync BridgeChat; check the stale ProdStripUITests test (handoff §5).
- Floating windows (Q55), more song repos (Q56), speech-to-text phase 2 (Q57).
- Guitar: realistic hand on the fretboard; CC0 impulse responses for the amp (unverified).
- Only if he needs them: layered-chords extras (plan §9); Retro Help extras (iPad ? button, empty-state link…).

### Known bugs (checked 2026-12-12)
- Retro car Now Playing (#1632): "Not Playing" on the car's screen while Retro played. Fixed: remote buttons were dead (`e.detail.name`, see below). NOT reproduced on the simulator: WebKit's own media session never goes active there, so the car's reading is unmeasured. Retro Dev (Debug) now writes Documents/nowplaying.log (what the system is told, WebKit's session, audio route incl. CarPlay, interruptions); next drive: pull it with devicectl and read the route change line. CarPlay itself: app-player docs/carplay-entitlement-request.md (Josh submits; code is in, switched off).
- Retro: SPC whole render peaks ~490–780 MB on the iPhone simulator; PS2/N64 unmeasured.
- Native: ChipRenderTests NES render 43.06 s vs 40 s (pre-existing).
- Native: NRBarButton hit area ~20 pt off; TrackStrip relayouts ~44/s while playing (unverified).
- Store builds' chat still says "Claude on the Mac" / Tailscale errors (unverified).
- DONE 2026-12-16 (to-do #831, branch small-bugs): Ask context wrote "notes in bars a–b" with a dash (#1137). Now "notes in bars a through b", "bars A through B: as sent earlier" (and the legend that explains it), and the key state line's "C (bars 1 through 8)". Tests in night-roll (P10, P4) and own-beat.
- DONE 2026-12-16 (to-do #850, branch ask-through): Ask action result lines wrote a dash for a bar span ("Drummer: 12 hits in bars 2–3", "bars 5–8 don't all exist", read_song's "(bars 1–8 shown)"). Now "bars 2 through 3" in src/ask/tools.js (15 strings) and in the select action's result (src/ask/actions.js), with their tests. Still with a dash: src/ask/annotate.js (the auto-annotate prompt's "bars 1–16 of 16" line, which its tests parse, and its progress messages).
- DONE 2026-12-16 (to-do #831): css/app.css `#asksheet-h2 .wmdockbtn` named a class nothing has. The dead name is deleted: the Dock pill carries `data-short`, so the rule's other half (`button[data-short]`) already shortened it ("Right ▸"). Seen in the headless screenshot on the way and fixed in the same rule: Clear read "Clear chatClear" in a docked AI panel 380 px or narrower (its own `#askclear` size outranked the rule); it now reads "Clear". A test fails on any class a `#asksheet-h2` selector names that nothing has.
- DONE 2026-12-16 (to-do #831): guessKit's 5th tom was GM 50, which DRUM_SLOTS has no row for (confirmed: a hand-marked drums track with five tom voices put the fifth on key 50, drawn on the lane's first row). The app now passes the lane's rows (`pool`); up to four toms keep 41/45/47/48, a fifth brings in 43 and the five run 41/43/45/47/48. The capture pipelines pass no pool and keep 50.
- DONE 2026-12-16 (to-do #850, night-roll-ipad PR #15): NR Native had the same fifth-tom code (KitGuess.swift, `toms = [41, 45, 47, 48, 50]`; `laneKeys` has no 50). Ported: `KitGuess.guess` takes the lane's keys, a fifth tom brings in 43.
- PS1 capture: a lone rooted drum-table one-shot stays kit; table slot 83 passes as GM "Jingle Bell" (unverified); held FF8/FF9 re-captures (Q38/Q39).
- N64 pedal-tone guard needs the bank's sample facts before any N64 apply (Q27).
- N64 EAD family (#1513, docs/plans/2026-12-02-n64-ead-family.md): Star Fox 64 imports since 2026-12-04 (all 45); Yoshi's Story captures 58/75 but lazyusf2 plays its rips silent, held unverified; Mario Kart 64 "(Fast)" tracks left out (the speed-up is in game code; capture warns); F-Zero X (whole-save-state minis) / Pokémon Stadium 2 / Doubutsu no Mori / 1080° (no EAD tables located on main, 2026-12-04 survey): not importable; Paper Mario is another engine (Intelligent Systems' BGM player).

## Parked work (not lost)
- **Archive keeps track numbers (#1412)** (checked 2026-12-12: no order-file commit in nsf-archive): nsf-archive stores per-song sets (SNES/PS1/PS2/N64) under slug names ("the-prelude.spc"), dropping the rip's "01 …" numbering, so a zip of archive files imports A–Z. Night Roll's own order lives only in album.json `track`. Fix: write an order file (playlist .m3u) into each archive album folder from album.json (or keep the numbered names), so the archive alone carries game order.
- ~~**Import resume from the exact song (#1402/#1403)**~~ DONE 2026-12-02 (b45b41eb; crash-safe a8994d1c 2026-12-05; shipped in Retro 1.1, live 2026-12-05; moved to History 2026-12-12). Old note: Per-song progress in the kept pick (IndexedDB `prog:<id>:<i>`), crash-loop guard (in progress twice = skipped as failed), "import the same files again" only when the kept files no longer read. Next: app-player sync + Retro Dev install once he is done importing; check on the iPhone by closing the app mid-import.
- **Import speed (#1399)** (checked 2026-12-12: Retro 1.1 build 7 shipped "faster long-song imports" e618e77e and import-a-folder progress, but no worker pool or per-system timing commit; ask Josh: is the 40+ min import still a problem on the phone?): importing all 58 archive zips into Retro Dev on the iPhone took 40+ min and was only at M. Measure per-song capture time by system on the device (DiagLog), then look at running captures in a worker pool / faster-than-real-time capture, and at skipping capture for songs only played (capture on first open). Facts first, no fix without numbers.
- **Retro Dev folder in Files (#1381)** (checked 2026-12-12: Info.plist LSSupportsOpeningDocumentsInPlace still false): the app has UIFileSharingEnabled but LSSupportsOpeningDocumentsInPlace=false, so "On My iPhone › Retro Dev" never shows. Flip it to true only after checking the import and Open-in paths handle security-scoped URLs; test on the iPhone. Meanwhile the 58 archive zips are in his iCloud Drive › Retro albums (and in the app container Documents/Albums).
Written 2026-12-02 (Josh #1379, before his vacation) from git in all repos, checklist.md and the 2026-12-01 plans. One entry each: what, where, state, next step. Deleted branches (all fully merged): docs/deleted-branches.md. Repos are under ~/work/night-roll/; "worktree" paths are there too.

- **Bring your own AI key ("Connect your AI", paste a key).** (checked 2026-12-12: unmerged in daw, ipad, guitar, claude-bridge. 2026-12-16: the ipad branch also needs a re-port, its BridgeChat edits predate the Roundhouse vendoring.) 2026-12-16: the web part is rebuilt on `byo-ai-2` (PR open): the key in localStorage `nr-ai-connect-key`, `cfg().aiConnect` apart from the bridge address and token, the provider code in src/ask/connect-providers.js (vendor/ai untouched); the old daw `byo-ai` branch is superseded for the web. Left for the web: the real-key chat per company. Lets anyone use the AI chat with their own key. Branches `byo-ai` in night-roll-daw (worktree byo-ai), night-roll-ipad (ipad-byo-ai), night-roll-guitar (guitar-byo-ai) and claude-bridge (byo-ai); daw's copy vendors the bridge branch. Built, tests green, 2-3 commits each not in main. Waits on: one real key test by Josh (a few dollars of credit or a free Google key); then merge claude-bridge `byo-ai` first, then the apps (checklist.md "Next release").
- **Claude chat feature (the old paid-key chat).** (checked 2026-12-12: branch still unmerged.) Branch `claude-chat` (daw, local + remote, 1 commit). Parked on funding. Waits on: Josh deciding to fund a key; then rebase and merge.
- **N64 ROM import (music from his own game backups).** (checked 2026-12-12: branch n64-rom still unmerged.) Branch `n64-rom` (daw, worktree n64-rom; plans docs/plans/2026-12-01-n64-rom-import.md + -review.md, code review docs/plans/2026-12-01-n64-rom-code-review.md). Phase A + web wiring built, review fixes mostly done. Waits on: Josh's own SM64 backups and USF rips (env N64_ROM_DIR, N64_USF_DIR) for the merge gate; then native, then Zelda phase B (OoT/MM).
- **Music from ROMs: PS1, then PS2.** (checked 2026-12-12: no PS1/PS2 ROM commits.) Approved #1352 for N64, PS1, PS2 only. Plan docs/plans/2026-12-01-music-from-roms.md (Q59). Not started past the N64 plan. Next: finish N64, then an Opus plan for PS1 and a Fable review.
- **Automatic groups, phase 2** (checked 2026-12-12: no `inst:` recapture commits; phase 1 merged 07db468c): Phase 1 (track groups, auto Drums/instrument groups) is in main (branch auto-groups merged). Phase 2 = write the `inst:<n>` meta at recapture for PS1 AKAO (biggest win: FF8/FF9) then PS2 (docs/plans/2026-12-01-auto-track-groups.md, "Recapture"). Next: tools/recapture.mjs album by album, one push per game, after Josh's ear check of the current build.
- **Cross-platform audit (Android / Windows / web Tuner).** (checked 2026-12-12: no Android/Capacitor/Play work in git.) docs/plans/2026-12-01-cross-platform-audit.md. Nothing built. Next: Josh opens a Google Play account ($25, 12 testers for 14 days); then Retro Player on Android via Capacitor; Mac via the "available on Mac" checkbox; a one-day web Tuner microphone test.
- **Fretworks on Windows / Steam (windows-m0 to m3) and Tuner windows-m1.** (checked 2026-12-12: branches still unmerged, nothing since 2026-10.) night-roll-guitar branches `windows-m0`..`m3` (m3 worktree guitar-m1, local only until pushed; m0..m2 on origin) and night-roll-tuner `windows-m1`. Plan night-roll-guitar docs/plans/2026-10-21-steam-windows.md. Paused. Waits on: Actions minutes, Q26 ear token, Q27 ASIO agreement, Steam account ($100), a test on his Windows PC. M3 has never built on Windows.
- **How-to videos.** (checked 2026-12-12: branch howto-video unmerged; no recorder commits.) Branch `howto-video` (daw, worktree howto-video, tools/video/, 7 commits); plan docs/plans/2026-12-24-how-to-videos.md (2026-12-24: 15 videos in the first batch; every Retro video needs a re-run against 1.1; the Dec 1 lists are replaced). Retro videos done (iCloud › Game Music › Night Roll Demo Albums). Recorders for Night Roll, Fretworks, Tuner not started. Next: Josh's yes to the acceptance lists, then a Night Roll recorder (XCUITest driver).
- ~~**Data safety, bug 1 Step B ("newer save" check).**~~ DONE 2026-12-12 (890b8733; moved to History) (branch newer-save-wins): the check reads v2 `stamp`, the music decides, nothing is deleted (plan docs/plans/2026-12-12-newer-save-step-b.md, Fable-reviewed). Bug 2 (chopped draft/publish wrote the view) was already fixed on main by 7b4bdf23 (merged be185156); its Publish refusal under a chop stays until the native chop task below.
- ~~**Native chop task**~~ DONE 2026-12-16: night-roll-ipad#18 (PR #23) honours `chop:` as a view; the web now publishes a chopped composition whole with its chop (story night-roll#20), the refusal and "or wait for the iPad update" are gone.
- **audio-dictation** (checked 2026-12-12: branch still unmerged): Old branch `audio-dictation` (daw, 1 commit not in main), never reviewed. Dictation phase 1 shipped separately. Next: review and either port or retire; Josh's call.
- **archive-to-joshcough** (checked 2026-12-12: branch still unmerged): Branch `archive-to-joshcough` (daw, 1 commit): archive songs to his own GitHub. Waits on: Josh's archive token and go.
- **midi-input.** Web MIDI record. Already in main by patch; branch deleted 2026-12-02 (restore sha in docs/deleted-branches.md). Nothing owed.
- **Tap/hold consistency rule.** docs/plans/2026-12-01-tap-hold-rule.md (all apps). Waits on: Josh's pick among the options (checked 2026-12-12: no pick in git; ask Josh: which option of the tap/hold rule plan?).
- **Q58, simulator audio crash** (checked 2026-12-12: unknown; ipad notes of 2026-12-04 say UI tests ran on the simulator, so ask Josh: is Q58 still happening after his reboot?): AVAudioEngine mainMixerNode crash in the iPad simulator; blocks the native app-hosted tests. Waits on: Josh's Mac reboot, then launch NightRollNative once in a simulator (restart handoff §1.3, §5.1).
- **Fretworks/Tuner BridgeChat sync.** (checked 2026-12-12: guitar still pins 36a8e54, tuner 2a21b5c, nothing re-vendored since 2026-11-28; claude-bridge is at a6947588) Their BridgeChat pins (36a8e54 / 2a21b5c) lack the card and dictation fixes. Branches: guitar `byo-ai`/`ai-sync` worktrees, tuner `ai-sync`, `chat-ticks-sync` (1 commit, tuner worktree). Next: re-vendor with swift/ via tools/bridgechat-sync.sh in each app, test, merge.
- ~~**Retro lock-screen event bug.**~~ FIXED 2026-12-03 (#1632): nowPlayingCommandName reads `e.name` (Capacitor's shape) or `e.detail.name`; proved by app-player NowPlayingUITests (remote ⏭ and pause through the plugin's own path move and pause the player). Device check owed on the next Retro Dev install.
- **Stale ProdStripUITests** (checked 2026-12-12: file still in guitar main): Fretworks App/UITests/Prod/ProdStripUITests.swift `testNoAIButtonAndNoDevSettings` is likely stale (store app has AI chat since 2026-11-28). Next: run it, fix or delete.
- ~~**Night Roll 1.1 approval, then release-1.1 merge.**~~ DONE 2026-12-02 (79de44d, tag v1.1; moved to History). Old note: night-roll-ipad branch `release-1.1` (worktree ipad-release-1.1), build 10 submitted, waiting on Apple. Next: when approved, Claude merges release-1.1 to master (checklist.md "Night Roll 1.1").
- **1.1.1 follow-up.** (2026-12-16: `test-all` is merged into master, PR #14; a 1.1.1 can be cut from master.) On night-roll-ipad `test-all`, NOT in 1.1: Graveyard safety versions, Threnody volume, mic resume, auto groups (+ track groups, song switching, drum cadences, audio session). Next: Josh's test list (NOW above), then a 1.1.1 branch from release-1.1 or master cut from test-all.
- **Tuner and Retro Player, awaiting Apple.** (2026-12-12: Retro Player 1.1 is LIVE since 2026-12-05 and the build-4 fallback is moot; Tuner's state is unknown — ask Josh: did Apple approve Night Roll Tuner?) Tuner build 7 and Retro Player build 4 in review (checklist.md). Fallback if Retro is rejected: daw `retro-zip-share-1.0` and app-player `retro-player` (build 4 code); Retro Dev builds from app-player `import-resume`. On approval: Josh says "release tuner/retro", then site `app-store-links` badges go live.
- **Also kept (small).** guitar `fingering-2` (stretch-model WIP, one commit), guitar `bend-finger-fix` and `why-line`, ipad `nr-zoom2` and `w4-0` (both obsolete, checked 2026-12-16: the work is in master), tuner/guitar/ipad `more-apps` (merge with each app's next update), site `app-store-links` (badges), claude-bridge `byo-ai`. ear's local main is 2 commits ahead of origin/main (unpushed: check before any ear work).

## Open items (detail; checked against git 2026-12-01)

### From the 2026-10-23 CURRENT WORK list
- STILL OPEN (the dash is still in src/ask/context.js; the test and GM 50 unverified): **QUEUED 2026-11-24 (found during #1143):** night-roll-ipad ChipRenderTests.testNESSongRendersNonSilentPCMOfTheExpectedLength fails (43.06 s vs 40 s ±0.3, "seeking reschedules from the file") with AND without the chip-code sync 3de5008: pre-existing, uninvestigated. Also: guessKit's 5th tom is GM 50, not in DRUM_SLOTS (would draw on the hat row). Also: Ask context's "notes in bars 1–1:" header still uses a dash (#1137).
- STILL OPEN (no re-capture commit after bb0fadd6): **WAITING ON JOSH (#1143):** Red Wings re-capture with the PITCH-pair fix (f9a79249) gives voice0's held B4 as one note; his .mid changes only on "recapture red wings".
- STILL OPEN (paused; windows-m1/m2/m3 not merged — see the Windows section below): Guitar on Windows/Steam (night-roll-guitar docs/plans/2026-10-21-steam-windows.md): M0 passed (branch windows-m0); M1 step 1 (PracticeEngine extraction + Windows CI) building on windows-m1. BLOCKED partly on Q26 (guitar open-items): read token NR_EAR_TOKEN for night-roll-ear.
- STILL OPEN (no research doc or commit found): Queued after native waves: market research on DAWs and guitar apps (#942).
- DONE except the C2 follow-up (web merged 8f955485 and on origin; native merged 128ac9b). The QUEUED C2 follow-up at the end is STILL OPEN; the Brave check is unverified: **BUILT 2026-11-27 (web, branch `pickup-1192` off `pedal-1177`, awaiting Fable review + merge; native builds the same plan in parallel — ship TOGETHER: a v4 file locks an un-updated iPad): the pickup bar (Josh #1190–#1192, docs/plans/2026-11-27-pickup-bar.md + its review, C1–C11 applied).** One new type `pickup` (`{"at":[1,1],"type":"pickup","pickup":1}` = the length in counted beats); bar 1 starts after it, the notes before it are bar 0; every tick ↔ bar conversion goes through model/grid.js (`barStartTick`/`barAtTick`/`barBeatAt`/`frameBQ`); setting/removing re-expresses every anchor through absolute time (`reframeAnchors`, opaque entries too) with the two-tap warning and one undo; readers accept bar 0 (C1); the merge reframes a published list into the local store's frame so a pickup set on synced notes survives a reload WITHOUT publishing (C2); a changed meter sits at tick 0 = `[0, beats−P+1]` so the published .mid is unchanged (C3); a start chop converts the downbeat like every anchor and removes the pickup when it eats it (C4); `setEndUnits`/`setAnchorBQ`/`posAnchor`/`posParts` write and read bar 0 (C5); the score's measure 0 = `[0, T)` (C6); version 4 only when a pickup exists, "too new" fixtures at 5 (C7); `loop: 0.4` (C8); `S.declaredPickup` derived first in finalizeNotes (C9); context rows `bar 0:`, legend, both rule blocks forbid suggesting one, count-in per R10 (C11). UI: + Note → Pickup (prefilled from the CURSOR only), the Go to bar sheet's **Bar 1 starts at the cursor** / **Remove pickup**, ☰ All notes PICKUP group, ruler `0` + a full-height bar-1 line; Ask `add_annotation {kind: "pickup", bar, beat | text}`, edit/delete. Exports: MusicXML `<measure number="0" implicit="yes">`, tab's short measure 0; MIDI export unchanged (plan Q4 — the short time signature for the pickup bar is NOT written in phase 1; the published .mid is untouched). Shared fixture tests/fixtures/pickup.rollnotes.json (byte-identical to native's); tests/pickup.test.mjs. Defaults picked (plan §11): Q1 the Go to bar button + the type chip; Q2 at most one bar; Q3 one full bar of clicks then the empty whole beats of bar 0; Q4 published .mid unchanged; Q5 a dim `0`, bar 1's line heavier; Q6 bar 0 is never a generator/insert target; Q7 version 4 only when present. Deviations: tests live in tests/pickup.test.mjs (the 1.4 MB main file only gained the FEATURES keyword and the moved lock fixtures); paper (score-print.js) keeps uniform measure widths — only the screen engraves measure 0 short. Owed before ship (main session): Brave check of a scratch composition (set a one-beat pickup, read ruler/LCD/score, undo, remove) and an FF1 capture whose first note is mid-bar — never his songs. **QUEUED (review C2's one-line follow-up):** the meter and the chop have the same reload-before-Publish hole for re-expressed SYNCED anchors — route `convertAnchors`/`shiftAnchors`'s result through the same merge-time reframe (the local store would need to carry the declared meter/chop the reframe keys on).
- PHASE 1 DONE (web 02f81db0 on origin; native-export merged). Phase 2 BUILT on branch export-albums, not merged; phase 3 STILL OPEN: **BUILT 2026-11-27 (phase 1, merged after Fable code review; web pushed, native awaits install): Export score / tab (Josh #1154, plan docs/plans/2026-11-27-score-tab-export.md + its review's six fixes).** File ▾ → Export score / tab… — one sheet (formats Pages/MusicXML/Tab/MIDI, parts chips with As shown / All / Each part its own file, tab-for chips, paper), one share sheet with every file; the `export` Ask action; MusicXML 4.0 validated against the W3C XSD (`tools/musicxml-check.sh`), read back by the guitar app (`NightRollExportTests`). Web AND native. In-staff TAB on the pages is NOT in phase 1 (review blocker 6). Phase 2 queued: whole albums as a ⏳ job through the live loader (`S.exportRun` guard), album `index.html` + `manifest.json`, `.notes.txt` format, TAB under the staff on the pages, `This folder`, Ask `what: album`. Phase 3: `Fingering.assign` port (the window rule reads naively on octave-jumping NES lines — `*` marks keep it honest), headless resolver, his annotations opt-in (`<rehearsal>`/`<harmony>`), tunings/capo. Phase 4 only if asked: Guitar Pro `.gp`. Owed before ship (main session): Brave check of the sheet at phone width + the .txt and pages opened, GP8 opening an exported `.musicxml` on the Mac (eyes only — no CLI), the iPad share sheet with several files. Defaults picked (plan §9, say if you want otherwise): Q47 row wording "Export score / tab…"; Q48 parts default = as shown; Q49 tab = a .txt per melodic part + a TAB staff in the MusicXML, pages notation-only; Q50 standard tuning, 24 frets, off-neck notes folded and starred; Q51 sounding pitch, no `<transpose>`; Q52 album layout `Exports/<Album>/<nn> <Song>/` (phase 2); Q53 album destination = the three existing sinks (phase 2); Q54 MIDI off by default; Q55 his annotations out of the files (phase 2/3 opt-in); Q56 Everything (3401 songs) not offered until the headless resolver; Q57 no Guitar Pro native format; Q58 no legal footer in the files.
- STILL OPEN: Queued: AUv3 instruments (Josh 2026-10-25, wants to try his installed synths: SynthMaster 3 Player, 4Waves Synth AUv3). Phase 3 of night-roll-guitar docs/research/2026-10-22-auv3-plugins.md: a per-track instrument choice in Night Roll (Sampler default, or an AUv3 instrument; fullState saved in the song). Fretworks Lab's plug-in slot takes effects only (aufx), so synths do not appear there.
Per-repo lists also exist: night-roll-guitar/open-items.md (guitar Q-numbers, e.g. Q26). This section is the cross-app summary.

### From PAUSED 2026-10-24 (the rest of that block is in History; numbers are that block's: 5–6 Native, 2 and 8 Guitar)
5. PARTLY DONE (wave 6 merged 6c52fd6); header = web #957 (unverified), #941 and #942 STILL OPEN: After w4+w5: header = web (File/Edit/View left, drop Songs ▾) (#957). Then wave 6 (AI tools), then Roll edit-mode side-by-side web vs native (#941), then market research (#942).
6. STILL OPEN (unverified): Known: TrackStrip observes Player (relayouts ~44/s while playing) — move off Player.
2. STILL OPEN (branch fingering-2 af55cf3 not merged; the slide-finger work merged as 1a5c2eb may cover #1029 — unverified): fingering-2: stretch model + tap-to-set finger + linked-slide finger bug (f4→f9 shows 3→1, #1029) + 8→12 hammer-on hand jump. fing2/ @af55cf3 dirty=4.
8. STILL OPEN (unverified): Parked: highway fret window from anchors (#1018/#1019, guitar open-items Queue). Open Q (#1020): show double-stop lower notes as grey notes, or re-import with chords shown?

### Night Roll Native (iPad port of this web app; repo night-roll-ipad, no remote)
- MERGED (f74c326); Josh's later checks STILL OPEN (unverified): Wave 5: import hub, chip capture (byte-identical to web on 5 consoles), audio clips, clip editing, settings, analysis sheet DONE on branches; analyze/adopt/coach building; then combine on top of wave 4. Josh checks later: play an unpublished capture, real publish to GitHub, big PS2 set, SoundFont import.
- STILL OPEN (#941 side-by-side and the Fable closing audit; unverified): After wave 6: Fable closing audit, then Roll edit-mode screenshots web vs native side by side and fix every difference (#941).
- STILL OPEN (unverified): Needs Josh's ear/hands: click on during a chip song (separate metronome engine); drum piece solo/mute; Pencil instant grab + palm rejection; Option-drag copy with a keyboard.
- STILL OPEN (unverified): Open bugs: NRBarButton hit area ~20 pt off (workaround .contentShape; suspected LCDView.fixedSize, TransportBar.swift) — root cause not found.
- STILL OPEN: Question for Josh: crash-reporter popups on the Mac when he returns ("NightRollNative quit unexpectedly") — silencing them changes a Mac setting (`defaults write com.apple.CrashReporter DialogType none`); needs his yes.
- QUEUED (to-do #44, own beat iPad steps 9–11 review leftovers, docs/plans/2026-12-04-own-beat-everywhere.md "## Code review: iPad steps 9–11"): item 9 AI insert/delete/copy bars cut on `frame.barStart`, not `g.edge` (+ the `{exact, line}` section rule); item 10 EditSheets Insert/Delete count the file's bars (9 and 10 unreachable until an edited capture keeps its beat); item 12 refill/refuse when the ruler changes under an open form (`own?.stamp` vs `player.shownGrid?.stamp` at Save); item 13 AI annotation lookup within a quarter own beat, not `sameSpot`; item 14 `RulerSpan.slide` has no `own` (roll, tracks, score rulers; score mixes own bar length with the file's pickup); item 15 finder parity golden in night-roll-ear (Waltz → 359.6497 / 5.906); TabWriter.swift:101 assumes measure `mi` starts at `mi × barTicks`, wrong with a measure 0. (The `ai` stamp drop on an untouched Save: fixed night-roll-ipad f6b8d2e.)

### STILL OPEN (paused; windows-m1/m2/m3 unmerged, M3 never built on Windows): Night Roll Guitar on Windows / Steam (night-roll-guitar docs/plans/2026-10-21-steam-windows.md)
- M0 passed. M1 + M2 done (branches windows-m1/m2, CI green before minutes ran out): Windows core DLL, Godot app (device picker, exclusive toggle, tuner, exercises + picker, tempo, settings, course map, progress page), timing check with per-device calibration, low-latency driver built but not shipped. M3 done on the Mac only (windows-m3, local, not pushed): MIDI/MusicXML/Guitar Pro/text-tab import, built-in pieces, highway, tab/score notation, backing with GeneralUser GS. M4 groundwork done (Steam behind a switch, achievements, cloud saves, upload script). All Fable-reviewed.
- PAUSED, waiting on Josh: (1) GitHub Actions minutes exhausted 2026-10-23 (guitar Q28; resets Nov 1, or set an Actions budget) — M3 has never built on Windows and must before merge; (2) Q26 token for night-roll-ear (real pitch detection, tuner on Windows); (3) Q27 Steinberg ASIO agreement (only for the low-latency driver); (4) Steam partner account ($100) + app ID for M4; (5) a test on his Windows PC with his interface (timing check with a cable loop, shared/exclusive).
- Windows CI is manual-only now (Windows minutes bill 2x; cold Godot builds ~1 h).

### Other agreed, not done
- STILL OPEN: Market research: DAWs and guitar apps (#942) — after the native waves.
- STILL OPEN (unverified): Guitar: realistic hand on the fretboard; CC0 impulse responses for the amp.
- DONE 2026-12-16 (drafts whole since 7b4bdf23; publish whole since story night-roll#20): Chopped composition drafts/publish (found 2026-10-28, branch `saveas-bug` review #6): with a `chop:` annotation on one of his own songs, `saveDraft`/`draftDoc` (model/versions.js `draftTracks(S.song.tracks)`) and publish write the chopped VIEW (shifted by chopS, notes outside the window dropped), not the whole song from rawNotes. Save As and a re-carve are fixed (syncRawNotes); the draft/publish path is not. Default when built: a composition's draft and .mid come from rawNotes after syncRawNotes, chop stays a view.

## 2026-11-30 Night Roll apps section — MERGED in the web DAW (2026-12-02) and night-roll-ipad master; STILL UNMERGED in guitar and tuner (more-apps) (checked 2026-12-12)
Josh: "no information about Night Roll as an overarching platform… no information about the other apps". The four apps (mascot, line, price, View in App Store; this app "You're here"): web DAW File ▾ About + Retro Player Help (this branch, off scrubber, worktree ../more-apps), night-roll-ipad About (off next, ../ipad-more-apps), Tuner + Fretworks Settings (../night-roll-tuner-more-apps, ../night-roll-guitar-more-apps). Held until Apple answers; nothing merges or ships before that.

## 2026-11-29 Fast start for NES / Game Boy / SNES songs — steps 0-6 MERGED (web 772b3a22 2026-12-02; night-roll-ipad master); ear checks and steps 7-9 still open (checked 2026-12-12)
Plan docs/plans/2026-11-29-stream-all-chips.md (NIGHT-ROLL.md "Fast start: fill sessions"). Chip stream Auto (default) now
plays a register-chip song after its first 2 s chunk and adopts the whole render behind it. Picked the plan's Q1/Q2 defaults
(on by default; the three status lines). Owed: Brave check (FF1, a GB album, CT, ?chipstream=on vs off: mute/solo mid-play,
ruler seek, loop wrap, seam, 75 % pitch kept, Download audio); Josh's ear check on iPhone + iPad (no tick at chunk joins on
the FF1 triangle, no click at adoption, loop wrap, lock screen during an album's first seconds). Next: step 7 (native
nr-render-worker), step 8 (over-budget songs stay streamed), step 9 (PS1/PS2 fast start).

## 2026-11-28 Night Roll Retro Player — MERGED (night-roll and retro-player main; Retro 1.1 LIVE 2026-12-05) (checked 2026-12-12; the open memory/PS2/N64 measurement note stays open)
Plan docs/plans/2026-11-28-retro-player.md; listing draft 2026-11-28-retro-player-listing.md. Engine fixes found on the way (they help the DAW too):
chip pipeline imports resolved against src/audio/ (chipImportURL — every PS1 import failed in the packaged app), stream mode asked
the worker for the whole loop body (chipStreamRequestTo — FF7 held 490 MB of chunks). Fall view REMOVED from the player (Josh #1229), queue shown as
"Up next" with Clear, Tracks titled with the song, lock screen has length + position (#1233; no scrubbing — a song is a loop). Open: SPC whole render peaks ~490-780 MB footprint for a moment on the iPhone simulator; PS2/N64 not
measured (no local rips); App Store profile "com.joshcough.nightroll.player AppStore" must exist before testflight.sh --player.
## 2026-12-01 Track groups (#1345, option B of the 2026-11-27 mockups) — web MERGED with test-all (2026-12-02); native test-all MERGED into master 2026-12-16 (night-roll-ipad PR #14)

docs/plans/2026-12-01-track-groups.md. Hold a chip → select mode → Group…; ◆ group chips show only their group; songs with 2+ drum tracks show an automatic Drums group (written nowhere until he edits it). Songs with several drum tracks: docs/plans/2026-12-01-songs-with-several-drum-tracks.md. Not built: folders (C), grid sheet (D), groups in the Mixer / Tracks view.

## 2026-11-30 Drum hits by hand + no rule blocks an explicit request (#1277, #1278) — MERGED (web main; night-roll-ipad master via rc-1.1) (checked 2026-12-12)
- write_notes now writes on a drum track (pitch by drum name or key number; a hand-marked kit gets its captured pitch). The Drummer takes `bars: [2,4,6,8]` and `from_beat`/`to_beat` (to_beat inclusive): only those beats of each bar are rewritten, every other hit is kept byte-identical. Web + native.
- #1278 rule audit: the song chat's "never"/"ANY request" rules that blocked an explicit request were lifted to "do what he explicitly asks; the default tool only when he didn't say how" (drummer, bassist, copy_bars, write_notes, add/edit_annotation numerals and topics, song_note, coach_comments, system prompt). Learning mode keeps hint-first and now says outright: "just do it" / "really" / "write it" means do it.
- Kept, flag to Josh if he wants them gone: set_pref never flips Learning mode (CLAUDE.md: Learning is the law); transpose/octave refuse a drum track (a kit "transpose" swaps instruments — write_notes/edit_notes change drums); the Bassist refuses a drum target and the Drummer won't follow a drum track; export never writes chord or section names it wasn't told.
- Drummer sheet UI has no beat-window control yet (Ask only); take chips replay an Ask take's window.

## BUILT 2026-12-16 (story #22, branch capture-worker; awaiting Josh's iPhone try, AC5): 2026-11-29 Chip import freezes the app (#1236) — captures run in a worker
Built: src/audio/capcore.js (the capture with no page in it), tools/capture-worker.mjs + src/import/capwork.js (inline fallback when it cannot start), the `?perf=1` input line (tap → next frame), tools/capture-bench.mjs. Byte-identical to capture-golden (tests/capture-worker, tests/capwork). Still open: AC5 (import two SNES zips on the iPhone and tap around mid-import); the CI-only responsiveness spec (old plan 5.1); a device switch for `?perf=1` in the installed app. History below.

### Before (2026-12-12): the mitigation merged with retro-player 523a6458; no capture worker then
Plan docs/plans/2026-11-29-capture-worker.md as revised by review: the slice without a worker is built (NIGHT-ROLL.md "An import must not
freeze the app"). Capture still runs on the main thread, in blocks with the thread handed back between them: impCapture split into
impCaptureRun + impCaptureCommit with yields; yielding twins for NES/Game Boy reconstruct and the MIDI writer; progress painted once a frame;
albums open in chunks (8 ms budget, rows 24 at a time); a one-file album's bytes stored once; `?perf=1` → one `[imp-perf]` line per song.
Capture bytes pinned (tests/capture-golden). Measured on a Mac only (FF1 NSF: reconstruct 30-45 ms/song was the longest sync stage; the
emulators' own slices are 35 ms). NOT measured: iPhone/iPad, real SNES/PS1/N64 sets (no rips on the Mac) — the sequence chips' own capture
(PSF/PSF2/USF) still barely yields. Awaiting Josh's device check: import two SNES zips on the iPhone, tap Close / scroll / … mid-import;
on the WEB build, `?perf=1` + Settings → Debug log lists the per-song stage times in the ⚠ sheet (paste them to size the worker). The
installed app has no way to pass `?perf=1` yet — a device-local switch for it is part of the queued work.
Queued: phases 1 + 3 of the plan (pure capture core, tools/capture-worker.mjs, src/import/capwork.js), the input-delay HUD and
tools/capture-bench.mjs (0.2/0.3), the CI-only responsiveness spec (5.1). e2e smoke not run locally (CI only).

## DONE 2026-12-12 (890b8733, "Newer save from another device wins again": reads v2 `stamp`, the music decides, nothing deleted; plan docs/plans/2026-12-12-newer-save-step-b.md): 2026-11-28 found while checking #1234: the "newer save exists" check read a field v2 files do not have
`loadSongInner` (session/song.js), `loadNotes`' stamp adoption and ui/sheets.js read the repo file's `saved`; every file published since annotations v2 (2026-10-01) carries `stamp` instead, so the repo stamp reads as 0 and a device's draft ALWAYS wins over a newer publish from another device, with no question. A second device still holding an older draft of a song (the 55-bar copy, say) would open it over the repo's version and could publish it. Not made worse by the rename; `rollnotesStamp(text)` (model/rollnotes.js) now reads both fields. Default when built: read through `rollnotesStamp` in all three places, and in the silent "clean draft, newer repo" branch stop removing `ff1roll-notes-<path>` (unpublished annotations merge onto the newer file anyway) — turning the check back on as it stands would delete them. Needs a plan + review: it changes what every draft on every device does at open.

## MOSTLY DONE; STILL OPEN: the ear checks, the held re-captures (Q38/Q39), two PS1 capture bugs (unverified), N64 pedal tones (Q27) — 2026-10-13 SNES drums and track tools (docs/plans/2026-10-13-snes-drums-and-track-tools.md, Fable amendments binding) — STEPS 1-6 AND HIDE DRUM TRACKS SHIPPED 2026-10-14; PS1 re-capture applied
Step 1 BUILT (capture detection, no UI): `isSpcKitGroup`/`markSpcKits` (tools/spc/notes.mjs), makeMidi kit pass (kit:1 + kitmap, ch 10, GM keys unique per song, mixed voices append `voiceN kit`), `chipSourceName` (render pairing), CAPTURE_VERSION 3, capture-diff verdict KIT. #415/#426 ship with the re-capture (step 2). Ask/help: not applicable (capture-side, no user-facing control). Steps 3-4 BUILT: ▶ Hear sound (Ask hear_sound) and These are drums / Not drums (track: `drums=1|0`, Ask mark_drums); tapping the checked row returns the track to auto; status line "game sound still loading — try again in a moment". Brave-checked on an FF1 track (mark persists across reload, restored). Hear sound's game voice needs the song's render (SNES/NES/GB) or the live worker (PS1/N64) — SNES with no render waits on step 5.
RE-CAPTURE RULE (Josh #436/#437, 2026-10-13): an annotated song is replaced IN PLACE when its timeline is unchanged (same bar count, meter, tempo map), whatever the verdict; only a changed timeline gets a `-recapture` copy. The `.rollnotes.json` is never touched. Supersedes the 2026-10-07 "beats moved: always a copy" line for songs whose bars did not move. A row that is already a `-recapture` copy and would need another copy is held (`hold-recapture-copy`), never `-recapture-recapture`.
DONE 2026-10-14 (default from docs/plans/2026-10-14-open-questions-defaults.md row L10): kit decision facts show as a read-only grey line (#vmkitwhy) under These are drums / Not drums in the track voice menu, on capture-marked kits only; derived from the loaded track (drum it mostly is, hits, median ms, distinct game keys, no clear pitch), nothing stored, no key or chord named (`kitFactsText`, src/ui/voice-menu.js). Ask: not applicable (read-only display of derived facts).
~~Kit decision facts for published songs — where to show them? (they live only in the import row's ⓘ and recapture's report.md; Learning mode: they name a drum, never a key or chord.)~~
Step 2 DRY RUN (all 13 SNES albums, 876 songs, /tmp/recap, rips fetched size+magic-checked, 0 fetch/crash/capture problems): SAME 435 · KIT 403 · MOVED 37 · ADDED-TRACK 1 → replace 440 · skip 435 · keep-old+add-new 1. FF5 APPLIED (commit "SNES drums step 2: FF5 re-capture"): KIT 34 · SAME 33 → 34 .mid replaced in place, cap.v 3, manifest rebuilt. The 37 MOVED are replaced in place by the #436/#437 rule (timeline unchanged): the old pre-existing drift (CT 9, FF4 4, FF6 2, Super Metroid 3, DKC 1, EarthBound 17) plus per-voice noise-kit songs.
DONE 2026-10-14: all 12 remaining SNES albums applied, one commit and push each, hash checked, manifest rebuilt, bridge note per album (EarthBound 85, Chrono Trigger 57, FF6 47, FF4 42, SMW 30, Mana 29, MMX 29, SF2 26, Yoshi 21, DKC 21 incl. misty-menace-recapture copy beside misty-menace, ALttP 11, Super Metroid 9). Old files stay in git.
Ear check for Josh (Step 1 acceptance): FF5 "The Battle" with Hear the MIDI on plays a kit, not G4/C5/D#3 tones; also FF5 "What?" (voices 1, 2 and 4 read as kit under the rule; voice 0 stays melodic by its median length — if the ear says s32 is melodic, the rule needs a new guard, not a fixture edit).
DONE 2026-10-14 step 5: SNES Hear sound without a render — the worker keeps a per-note DSP-register table (tools/spc/preview.mjs) built after the emulation run; `previewOne` renders one note through the S-DSP renderer (pitch within 3 cents, envelope corr >= 0.99 vs the render, tests/spc-preview.test.mjs). Works as soon as the emulation finishes (even while the render is still running); before that the status line stays "game sound still loading"; a song whose render the memory budget refused says "game sound isn't available for this song" (no fallback renderer). SNES never streams, so this is not an iPad-stream-mode path. With a render in hand the song's own slice still wins. Brave on FF5 A New Origin: worker answers in ~15 ms; the kit hit matches the render (corr 0.95 at 1 ms lag, equal RMS).
DONE 2026-10-14 step 6: PS1 cymbal wash — census 29 programs / 29 of 470 songs flip (FF7 6, FF8 2, Chrono Cross 2, Parasite Eve 3, Saga Frontier 16); 20 hand-checks in the plan doc. Picked defaults: <= 2 pitches, < 12 notes, looped + root null + harmonicity < 0.6, median <= 6 s (named constants in tools/pedal-tone.mjs). QUEUED: re-capture dry run of ps1 albums (KIT verdicts), one album per push, then Josh's ear on FF8 Dead End and Saga Frontier Battle 3; if "Urban Noise" (Parasite Eve) is ambience to his ear, lower CYMBAL_MAX_SEC.
DONE 2026-10-14 (plan §F): View ▾ → Display "Hide drum tracks" + Ask `hide_drum_tracks {on?}`. Picked: a session flag read by trackShown, not `hidden` set per track (that is a saved track: directive and finalizeNotes would undo it); not persisted across reloads; covers songs opened later; the kit lane and chips dim. Say if you want it remembered per device.
DONE 2026-10-14: PS1 re-capture applied, one album per push (code 3da2b96b): Chrono Cross 2, FF8 2, Parasite Eve 3, FF7 10, Saga Frontier 28 songs replaced in place (cymbal programs to kit; no copies; no rollnotes touched). FF9 none. Ear checks owed: FF8 Dead End, Saga Frontier Battle 3, Parasite Eve Urban Noise.
HELD from the PS1 re-capture (/tmp/recap/report.json `hold-unexpected`), each needs a look before any apply: FF8 choir-chant (a melodic track changed pitch, no kit move); FF7 you-can-hear-the-cry-of-the-planet (loop point only); FF9 garnet-s-song-1, song-of-memories, qu-s-marsh (melodic pitch change + a prog 5/6 track to kit, outside the census); their FF9 -recapture copies (loop only; would need a copy of a copy). TRACED 2026-10-14: no regression; see Q38/Q39 follow-up. Two capture bugs queued: (1) a lone rooted, harmonic drum-table one-shot on its own channel stays kit because melodicBanks groups by channel (FF9 prog 6, root 89, h 0.97) — build banks from the whole drum table; (2) kitify guesses GM keys only under 35, so table slot 83 passes through as GM 'Jingle Bell' (Qu's Marsh prog 5) — treat n.table notes as needing a guess. Saga Frontier 28 vs census 27: census undercounted by one (median approximated at first tempo); all 28 are prog 21, a valid flip.

## 2026-10-12 Native suite: Night Roll Guitar + Night Roll Tuner (sibling repos in ~/work/night-roll/)
Repos (private, org Night-Roll-App): night-roll-ear (shared Swift package: MPM detector, tracker, AVAudioSinkNode input; 38 tests), night-roll-guitar (M1: live note readout + Record take; plan docs/plans/2026-10-12-milestone-1-note-detection.md), night-roll-tuner (v1: note + cents needle; 12 tests). Pipeline per memory: Opus plan → Fable plan review → Sonnet build → Fable code review. Both apps installed on the iPad (tools/build-ipad.sh in each repo). Josh tuned with the guitar app on the iPad mic: "working great".
Icons DONE: guitar G6 (electric), tuner T1. Guitar M2a (arpeggio fretboard + lit played notes) installed 2026-10-12, Fable-reviewed. WAITING ON JOSH: hardware step 0 (Real Tone cable + interface listed in GarageBand); fixture takes for the detector gate (README in night-roll-ear/Fixtures/).
BUILT 2026-10-12 while Josh was at jiu jitsu (design night-roll-guitar/docs/design/2026-10-12-metronome-and-practice-grading.md): M3a metronome (night-roll-ear PulseCore/PulseAudio, ♩ sheet in the guitar app) + M3b+c graded practice (Practice/ package; Free|Practice, Format A up-and-down, beat lane, result card, tempo ladder 60→72→…). All Fable-reviewed, installed, untested on device. ASK JOSH after he plays: should speaker+mic (pitch-only) runs unlock the next tempo? (now: no). NEXT: M3d (Format B root-to-root, speed trainer, gap training, history), M3e (called tone, Course, export); tuner metronome tab. QUEUED: ; tuner: alternate tunings (half step down, Drop D, open G), A4 calibration, which-string target, bass (E1 needs a longer window); Jamstik/MIDI input; floor-creep watch item (guitar code review #7).

## 2026-10-08 Name: stays Night Roll (Josh, Terminal #271–#274)
"Retro DAW" and "8-bit DAW" are generic phrases that nobody can own; no app is named either. Josh picked "1 or 2": keep Night Roll, and use "a retro DAW for game music" as a tagline and/or App Store subtitle when it publishes. Nothing to build.

## 2026-10-07 Empty captures, steps 1–3 — MERGED 3ee6f709 (docs/plans/2026-10-07-empty-captures.md §4; NIGHT-ROLL.md "Game-steered N64 sequences, and no silent note drops")
Built: N64 ldseq B0 / runseq C4 / testchan = "not enabled" / rand CE in turn (with a warning); io ports from the save state (`parkedPlayerIo`); a game-steered script loops where its deciding state repeats; SPC low-confidence root falls back to 72; makeMidi reports dropped notes. Dry run, main vs branch: OoT changes only the 3 Hyrule Field songs (Main 153.9 s → loop 13.0 s, Battle 77.1 → 25.8, Waiting 68.7 → 26.8; the 21 piece minis are SAME, since their state holds io = −1, so they do not end 0.2 s sooner). MM: Bossa Nova gains 190 notes, Staff Roll runs 379.6 s. Hyrule Field Battle's console render plays (30 s: 12 tracks, −23.8 dBFS).
DECIDE before `--apply` of snes/earthbound: the root fallback changes 17 more EarthBound songs (MOVED). Each one gains notes that main dropped silently. In 16 the lost notes are sample #24, the static (28.6 Hz "low"); in Stonehenge Base Shuts Down it is one note of a high-confidence 500 Hz root. Examples: Belch's Factory 6611 → 20340 notes, Mysterious Crash 672 → 1393, Teleportation 1488 → 2332. Giygas' Static is ADDED-TRACK (0 → 2 notes). Still dropped after the fix, now with a warning: notes on HIGH-confidence roots (e.g. #8 at 500 Hz, down to MIDI −49 in Belch's Factory).
TO DO after merge: plan step 4 (`--apply` for n64/ocarina-of-time and n64/majoras-mask; earthbound waits on the decision above) and `measure-loudness --apply` for the 4 N64 songs that have no `loud`; step 5, the browser check.

## 2026-10-07 PS2 capture v2 — MERGED a9140e94 (capture audit 2 §3.2 PS2; NIGHT-ROLL.md "PS2 capture v2")
Still pending: the FFX re-capture apply is held for Josh's ear check (Q1, "AWAITS JOSH'S EAR: FFX pitches"); no `Re-capture ps2/final-fantasy-x` commit exists yet.
Dark Cloud (SQ/HD/BD) and FFX (BGM/WD) captures now write: the channel's pitch wheel as raw bend at the DRIVER'S OWN range, CC84 glide links on BGM's bend-born split pieces (one note-on, never re-keyed), the channel's CC7/CC11/CC64/CC1 stream (in-note loudness), CC10 changes while a note sounds, a program per note, CC91 from the voice's wet send. Notes are v1's.
BEND RANGE — SETTLED from the drivers' code, not guessed: Dark Cloud's modhsyn.irx bends a voice by (split bend range) × wheel ÷ 8192, in libsd's 128ths of a semitone — the HD bytes 256/1536/307/128 are ±2/±12/±2.4/±1 (down range below centre, up range above). FFX's ffxpatch.irx: 0x5D (bgm.mjs skipped it as "unknown") is the range in semitones; wheel × range ÷ 32 in 256ths. FFX's 68 0x5D: 2 ×59, 24 ×5 (Pursuit), 12 ×2 (Hurry, Aeon Battle), 127 ×2 (Luca, Welcoming of Maester Mika). The default before a track's first 0x5D was not found: those bends are not written (7 songs, 10 tiny wheel moves, no notes split by them).
Reverb: Dark Cloud's ini -r/-d are sq.irx's effect mode + EVOL (all 59 songs -r=3 -d=4096 → CC91 16 on samples whose SPU attribute has the wet bits); FFX 0x60 = wet on, 0x61 = wet off (CC91 127/0; EVOL not read).
Dry run (scratch /tmp/ps2v2/{main,v2}: origin/main's code vs the branch, both through the app's import → publish path; albums/ untouched). Main vs v2: Dark Cloud VELOCITY 59 · MOVED 0; FFX VELOCITY 92 · MOVED 0. Gained — Dark Cloud: bend 7,425, CC11 17,477, CC10 6,047, CC91 2,852, CC7 353, program 282, CC64 104, CC1 2, RPN on 4 tracks (±12); FFX: CC11 28,922, CC7 5,673, bend 1,878, CC91 931, program 920, CC10 165, CC84 135, RPN on 7 tracks. Against the published files: v2 = Dark Cloud VELOCITY 59; FFX VELOCITY 78 · MOVED 14 — the same 14 MOVED as main's own capture (Q1, unchanged by v2).
FFX HELD (Q1): ready to dry-run, not to apply. Facts for Josh's Q1 ear check, from the driver: Hurry ch 13 and Welcoming of Maester Mika ch 9 carry a static wheel under every note at a non-2 range (−2500 at ±12 = −3.66 semitones; +200 at ±127 = +3.10) — v1 split them at ±2 (−1 and 0), so the roll sits 2.66 / 3.10 semitones from what the driver plays; Pursuit's chords sound 24 semitones below the score's keys (−8192 at ±24), the roll shows them 2 below. In v2 the .mid's bend carries the difference (sound = the driver's pitch; the roll unchanged). Re-splitting those notes at the real range would MOVE them — Josh's call, not done.
Named-song gate: Dark Cloud "The King's Curse" — 2,270 bends (ch 5's held G sags −106 cents, the next note starts under it), ±2, VELOCITY. FFX "Auron's Theme" — 26 CC84 links + 65 bends on one track, VELOCITY.
QUEUED (unblocked by the range finding): the console voice — Dark Cloud's wheel is still dropped (spu-render reads n.slide; SQ notes must not split) and FFX still slides at ±2 (Pursuit/Hurry/Welcoming play off the driver's pitch); HD/WD ADSR → n.env; HD program transpose/detune unread, and the driver adds the sample/split detune bytes as 128ths where toBank reads the sample's as cents (pitch change → its own gate). Loudness: stored synth measurements were taken on v1 files; CC7/CC11 channels change level in Hear the MIDI — re-measure after an --apply.
Josh to hear (after merge + an --apply he approves): Dark Cloud "The King's Curse" with Hear the MIDI on an instrument voice — the sagging G, channel levels.

## 2026-10-07 N64 Rare: notes fade as the bank plays them (Josh #215/#216/#218) — MERGED ddae9695 (NIGHT-ROLL.md "N64 Rare: notes fade as the bank plays them")
Cause of "drums come out as notes and sound awful" (DK64 Logo) and "percussion showing up as notes" (DKR Title Theme): one-shot samples + decaying envelopes the MIDI never carried — every note held at full level to its written length. Fix: each melodic note carries the bank's fade as a volume shape (in-note aftertouch); pitches/lengths/tracks unchanged → capture-diff VELOCITY (dry run /tmp/n64drums/v2).
NOT DONE — drum flip (would be MOVED: track rename + GM keys). Usage rule (one sound, one-shot, ≤2 keys, ≥8 notes) would flip: DK64 79 parts/50 songs (9 on a sample melodic elsewhere), DKR 115/56 (44), Banjo 193/135 (7), GoldenEye 22/15 (9), JFG 16/14 (9). No bank fact separates percussion from melodic one-shots (DK64: all one-shot, all held envelopes; pitch clarity overlaps). QUESTION for Josh (add to the numbered list): after hearing the fade, do the hand-drum parts still need the kit lane? Kit = MOVED (re-capture copies for annotated songs).
TO DO after merge: tools/recapture.mjs --apply per Rare album, one album per push (DK64, DKR, Banjo, GoldenEye, JFG).
DK64 whole-album audit (Josh #216) — song-pick problems. FIXED 2026-10-08 (c032896; applied 3f97d94 DK64 ×7, 59ae3f0 DKR ×23, all as "(re-capture)" copies; plan docs/plans/2026-10-08-dk64-song-pick.md): the SDK sequence player names the playing/queued song and its channel mask mutes channels; the 4 "short" captures were correct (tags count ~4 loops). The lines below are the original audit:
- logo == wrinkly-kong (same .mid), and 100-bananas == jungle-japes: the RAM-song pick (miniRamSequence) takes the first of 4 RAM songs when a mini writes none of them. wrinkly-kong's tag says 80 s (capture 21.6 s), 100-bananas' tag says 4 s (capture 124.8 s, it is Jungle Japes). Generic fix idea: when the mini writes none, ask which RAM song the mini's own reference (tag length / the lazyusf2 render) matches — needs a design, MOVED.
- tag-barrel-{donkey,diddy,lanky,tiny,chunky}: five identical captures (the game's per-Kong channel mutes are not read; same shape as SM64's ducking) — find where DK64 keeps the mute mask.
- tag much longer than capture (not ×2 loop): mermaid-palace 248/66.6 s, fungi-forest-barrel-course 214/59.1, crystal-caves-earthquake 26/6.4, k-lumsy-key 14/3.7 — check the song pick for each.
- 1–2 notes with no bank sound: introduction, gloomy-galleon-boss-puftoss, collect-bonus-token, collect-melon-piece.
Per-song table (tracks, notes, findings; "outlast" = melodic notes written ≥1.5× and ≥0.15 s longer than their one-shot sample — what the fade now fixes):

| # | song | tracks | notes | findings |
|---|---|---|---|---|
| 1 | logo | 6 (2 kit) | 436 | song pick: mini writes none of the 4 RAM songs, first taken; same .mid as wrinkly-kong; 31 notes outlast their one-shot sample (17% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i2, ch3 i3, ch4 i3 (fade shape; kit = MOVED) |
| 2 | dk-rap | 14 (7 kit) | 1856 | 9 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 3 | main-menu | 14 (5 kit) | 1923 | 69 notes outlast their one-shot sample (7% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch5 i3, ch4 i3 (fade shape; kit = MOVED) |
| 4 | monkey-smash | 11 (0 kit) | 1862 | 38 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch9 i3, ch10 i3 (fade shape; kit = MOVED) |
| 5 | battle-arena | 9 (1 kit) | 1639 | 5 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch7 i2 (fade shape; kit = MOVED) |
| 6 | introduction | 18 (4 kit) | 3085 | 23 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape); 2 notes with no bank sound |
| 7 | dk-s-treehouse | 9 (1 kit) | 1275 | 68 notes outlast their one-shot sample (7% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i3, ch2 i3 (fade shape; kit = MOVED) |
| 8 | cranky-s-lab | 7 (0 kit) | 833 | 129 notes outlast their one-shot sample (15% of melodic) → fixed (fade shape) |
| 9 | bonus-barrel-introduction | 4 (0 kit) | 120 | 18 notes outlast their one-shot sample (15% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i7 (fade shape; kit = MOVED) |
| 10 | bonus-barrel | 6 (0 kit) | 1837 | — |
| 11 | success | 5 (0 kit) | 50 | drum-like one-shot parts kept pitched: ch1 i2 (fade shape; kit = MOVED) |
| 12 | failure | 5 (0 kit) | 33 | drum-like one-shot parts kept pitched: ch4 i2 (fade shape; kit = MOVED) |
| 13 | cranky-s-potion | 5 (0 kit) | 228 | — |
| 14 | dk-isle | 12 (3 kit) | 1444 | 35 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch7 i3, ch11 i11 (fade shape; kit = MOVED) |
| 15 | pause | 1 (0 kit) | 4 | length: tag 3s vs capture 0.6s |
| 16 | pause-menu | 4 (2 kit) | 287 | 29 notes outlast their one-shot sample (22% of melodic) → fixed (fade shape) |
| 17 | tag-barrel-donkey | 11 (2 kit) | 1022 | same .mid as tag-barrel-chunky, tag-barrel-diddy, tag-barrel-lanky, tag-barrel-tiny; 29 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 18 | tag-barrel-diddy | 11 (2 kit) | 1022 | same .mid as tag-barrel-chunky, tag-barrel-donkey, tag-barrel-lanky, tag-barrel-tiny; 29 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 19 | tag-barrel-lanky | 11 (2 kit) | 1022 | same .mid as tag-barrel-chunky, tag-barrel-diddy, tag-barrel-donkey, tag-barrel-tiny; 29 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 20 | tag-barrel-tiny | 11 (2 kit) | 1022 | same .mid as tag-barrel-chunky, tag-barrel-diddy, tag-barrel-donkey, tag-barrel-lanky; 29 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 21 | tag-barrel-chunky | 11 (2 kit) | 1022 | same .mid as tag-barrel-diddy, tag-barrel-donkey, tag-barrel-lanky, tag-barrel-tiny; 29 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 22 | k-lumsy | 5 (1 kit) | 945 | — |
| 23 | wrinkly-kong | 6 (2 kit) | 436 | song pick: mini writes none of the 4 RAM songs, first taken; same .mid as logo; length: tag 80s vs capture 21.6s; 31 notes outlast their one-shot sample (17% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i2, ch3 i3, ch4 i3 (fade shape; kit = MOVED) |
| 24 | jungle-japes-lobby | 7 (2 kit) | 1197 | 72 notes outlast their one-shot sample (16% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch3 i3, ch4 i3 (fade shape; kit = MOVED) |
| 25 | jungle-japes | 13 (2 kit) | 3893 | same .mid as 100-bananas; 35 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i2, ch3 i3, ch4 i3 (fade shape; kit = MOVED) |
| 26 | jungle-japes-caves | 4 (0 kit) | 388 | 186 notes outlast their one-shot sample (48% of melodic) → fixed (fade shape) |
| 27 | jungle-japes-caves-ambience | 2 (0 kit) | 112 | — |
| 28 | jungle-japes-2 | 11 (2 kit) | 2250 | 65 notes outlast their one-shot sample (5% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i3, ch2 i3, ch9 i2 (fade shape; kit = MOVED) |
| 29 | funky-s-armoury | 8 (0 kit) | 1835 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 30 | weapon-upgrade | 4 (0 kit) | 28 | — |
| 31 | jungle-japes-storm | 5 (1 kit) | 839 | drum-like one-shot parts kept pitched: ch3 i93 (fade shape; kit = MOVED) |
| 32 | rambi | 11 (2 kit) | 1665 | — |
| 33 | jungle-japes-barrel-course | 2 (1 kit) | 253 | — |
| 34 | jungle-japes-underground | 9 (2 kit) | 1153 | — |
| 35 | jungle-japes-mine-cart | 13 (1 kit) | 4503 | — |
| 36 | jungle-japes-boss-army-dillo | 9 (1 kit) | 3654 | — |
| 37 | angry-aztec-lobby | 7 (2 kit) | 610 | 2 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 38 | angry-aztec-caves | 10 (1 kit) | 794 | 12 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch6 i2 (fade shape; kit = MOVED) |
| 39 | angry-aztec | 13 (5 kit) | 2599 | 65 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch7 i45 (fade shape; kit = MOVED) |
| 40 | candy-s-music-store | 5 (0 kit) | 712 | 27 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape) |
| 41 | angry-aztec-underground | 12 (2 kit) | 1097 | 58 notes outlast their one-shot sample (6% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch6 i2 (fade shape; kit = MOVED) |
| 42 | angry-aztec-barrel-course | 2 (1 kit) | 459 | — |
| 43 | angry-aztec-room | 9 (2 kit) | 3523 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i7 (fade shape; kit = MOVED) |
| 44 | angry-aztec-temple | 12 (1 kit) | 350 | 120 notes outlast their one-shot sample (34% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch2 i2, ch3 i22, ch8 i7 (fade shape; kit = MOVED) |
| 45 | angry-aztec-race | 13 (3 kit) | 3815 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i7 (fade shape; kit = MOVED) |
| 46 | win-race | 10 (2 kit) | 471 | 28 notes outlast their one-shot sample (18% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i29, ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 47 | lose-race | 10 (2 kit) | 436 | 28 notes outlast their one-shot sample (24% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i3, ch9 i3 (fade shape; kit = MOVED) |
| 48 | angry-aztec-boss-dogadon | 8 (1 kit) | 3383 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 49 | banana-fairy-isle | 5 (0 kit) | 574 | 52 notes outlast their one-shot sample (9% of melodic) → fixed (fade shape) |
| 50 | krem-isle | 7 (0 kit) | 843 | 32 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i2 (fade shape; kit = MOVED) |
| 51 | krem-isle-snide-s-hq | 6 (2 kit) | 495 | 111 notes outlast their one-shot sample (39% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch3 i57 (fade shape; kit = MOVED) |
| 52 | frantic-factory-lobby | 4 (0 kit) | 852 | 16 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i7 (fade shape; kit = MOVED) |
| 53 | frantic-factory | 12 (1 kit) | 1118 | 9 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch7 i7 (fade shape; kit = MOVED) |
| 54 | frantic-factory-production-room | 8 (1 kit) | 1190 | 74 notes outlast their one-shot sample (7% of melodic) → fixed (fade shape) |
| 55 | frantic-factory-conveyor-belt | 5 (0 kit) | 1503 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 56 | frantic-factory-research-and-development | 7 (1 kit) | 726 | 52 notes outlast their one-shot sample (9% of melodic) → fixed (fade shape) |
| 57 | frantic-factory-car-race | 8 (0 kit) | 2609 | 25 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 58 | frantic-factory-boss-mad-jack | 12 (1 kit) | 3919 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 59 | gloomy-galleon-lobby | 5 (0 kit) | 718 | — |
| 60 | gloomy-galleon-caves | 8 (1 kit) | 800 | 16 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape) |
| 61 | gloomy-galleon | 12 (1 kit) | 1711 | 4 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 62 | gloomy-galleon-barrel-course | 3 (1 kit) | 553 | — |
| 63 | enguarde | 4 (0 kit) | 1844 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 64 | mermaid-palace | 5 (0 kit) | 421 | length: tag 248s vs capture 66.6s; 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 65 | gloomy-galleon-pearl-treasure | 4 (0 kit) | 291 | 4 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 66 | collect-pearl | 2 (0 kit) | 18 | length: tag 3s vs capture 0.7s; drum-like one-shot parts kept pitched: ch4 i24 (fade shape; kit = MOVED) |
| 67 | gloomy-galleon-mechanical-fish | 5 (0 kit) | 1588 | — |
| 68 | gloomy-galleon-sunken-ship | 6 (1 kit) | 505 | — |
| 69 | gloomy-galleon-ship-ruins | 4 (1 kit) | 484 | — |
| 70 | gloomy-galleon-submarine | 4 (1 kit) | 236 | — |
| 71 | gloomy-galleon-boat-race | 9 (0 kit) | 1848 | — |
| 72 | gloomy-galleon-boss-puftoss | 8 (1 kit) | 4412 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); 2 notes with no bank sound |
| 73 | fungi-forest-lobby | 4 (0 kit) | 652 | — |
| 74 | fungi-forest-day | 13 (1 kit) | 1799 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 75 | fungi-forest-indoors-1 | 5 (1 kit) | 508 | — |
| 76 | fungi-forest-night | 11 (0 kit) | 1130 | 23 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape) |
| 77 | fungi-forest-indoors-2 | 3 (1 kit) | 411 | — |
| 78 | fungi-forest-spider | 7 (0 kit) | 1639 | — |
| 79 | fungi-forest-giant-mushroom | 4 (1 kit) | 379 | — |
| 80 | fungi-forest-barrel-course | 2 (1 kit) | 229 | length: tag 214s vs capture 59.1s |
| 81 | fungi-forest-bonus-room | 6 (1 kit) | 537 | 14 notes outlast their one-shot sample (3% of melodic) → fixed (fade shape) |
| 82 | fungi-forest-tree-trunk | 5 (0 kit) | 1539 | — |
| 83 | fungi-forest-race | 7 (0 kit) | 2133 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 84 | fungi-forest-mine-cart | 12 (1 kit) | 3699 | 3 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 85 | fungi-forest-boss-dogadon | 7 (1 kit) | 3875 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 86 | crystal-caves-lobby | 6 (0 kit) | 676 | 41 notes outlast their one-shot sample (6% of melodic) → fixed (fade shape) |
| 87 | crystal-caves | 12 (1 kit) | 935 | 147 notes outlast their one-shot sample (16% of melodic) → fixed (fade shape) |
| 88 | crystal-caves-earthquake | 6 (0 kit) | 168 | length: tag 26s vs capture 6.4s |
| 89 | crystal-caves-barrel-course | 2 (1 kit) | 386 | — |
| 90 | crystal-caves-igloo | 5 (0 kit) | 541 | 44 notes outlast their one-shot sample (8% of melodic) → fixed (fade shape) |
| 91 | crystal-caves-board-game | 8 (0 kit) | 1158 | — |
| 92 | crystal-caves-rotating-room | 5 (1 kit) | 528 | 48 notes outlast their one-shot sample (10% of melodic) → fixed (fade shape) |
| 93 | crystal-caves-indoors | 5 (1 kit) | 676 | 38 notes outlast their one-shot sample (6% of melodic) → fixed (fade shape) |
| 94 | crystal-caves-race | 10 (0 kit) | 1974 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 95 | crystal-caves-boss-army-dillo | 8 (1 kit) | 4963 | — |
| 96 | creepy-castle-lobby | 4 (0 kit) | 246 | — |
| 97 | creepy-castle | 12 (2 kit) | 1663 | 82 notes outlast their one-shot sample (5% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch9 i57 (fade shape; kit = MOVED) |
| 98 | creepy-castle-barrel-course | 2 (1 kit) | 419 | — |
| 99 | creepy-castle-tree-trunk | 6 (1 kit) | 410 | 8 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch3 i2 (fade shape; kit = MOVED) |
| 100 | creepy-castle-dungeons | 6 (0 kit) | 522 | 187 notes outlast their one-shot sample (36% of melodic) → fixed (fade shape) |
| 101 | creepy-castle-caves | 5 (0 kit) | 523 | — |
| 102 | creepy-castle-greenhouse | 7 (2 kit) | 572 | 262 notes outlast their one-shot sample (56% of melodic) → fixed (fade shape) |
| 103 | creepy-castle-rubbish-bin | 9 (0 kit) | 1177 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 104 | creepy-castle-museum | 4 (0 kit) | 413 | — |
| 105 | creepy-castle-library | 4 (0 kit) | 674 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 106 | creepy-castle-library-alternate | 5 (0 kit) | 713 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 107 | creepy-castle-ballroom | 12 (3 kit) | 886 | 6 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i93 (fade shape; kit = MOVED) |
| 108 | creepy-castle-wind-tower | 4 (1 kit) | 1682 | — |
| 109 | creepy-castle-dungeons-2 | 8 (0 kit) | 264 | 31 notes outlast their one-shot sample (12% of melodic) → fixed (fade shape) |
| 110 | creepy-castle-dungeons-3 | 7 (0 kit) | 469 | 26 notes outlast their one-shot sample (6% of melodic) → fixed (fade shape) |
| 111 | creepy-castle-mine-cart | 8 (1 kit) | 4213 | — |
| 112 | troff-n-scoff | 6 (0 kit) | 554 | 3 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 113 | boss-unlock | 8 (0 kit) | 557 | — |
| 114 | boss-unlock-2 | 6 (0 kit) | 316 | 1 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 115 | boss-introduction | 4 (0 kit) | 472 | — |
| 116 | creepy-castle-boss-king-kut-out | 8 (1 kit) | 3434 | 2 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 117 | defeat-boss | 9 (3 kit) | 125 | drum-like one-shot parts kept pitched: ch3 i29, ch5 i3, ch6 i3 (fade shape; kit = MOVED) |
| 118 | k-lumsy-key | 2 (0 kit) | 75 | length: tag 14s vs capture 3.7s |
| 119 | hideout-helm-lobby | 5 (0 kit) | 598 | 24 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape) |
| 120 | k-rool | 5 (0 kit) | 241 | — |
| 121 | snide-s-hq | 7 (2 kit) | 616 | 92 notes outlast their one-shot sample (23% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch4 i57 (fade shape; kit = MOVED) |
| 122 | hideout-helm-completed | 9 (0 kit) | 1616 | drum-like one-shot parts kept pitched: ch7 i29 (fade shape; kit = MOVED) |
| 123 | hideout-helm-bonus-barrel | 9 (0 kit) | 2281 | — |
| 124 | game-over | 7 (0 kit) | 559 | — |
| 125 | hideout-helm | 10 (1 kit) | 2200 | 28 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i29 (fade shape; kit = MOVED) |
| 126 | happy-k-lumsy | 3 (0 kit) | 177 | — |
| 127 | k-rool-take-off | 12 (1 kit) | 2153 | — |
| 128 | k-rool-battle-introduction | 6 (1 kit) | 1181 | 15 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 129 | k-rool-duel | 13 (2 kit) | 6094 | 16 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch8 i25 (fade shape; kit = MOVED) |
| 130 | k-rool-defeated | 6 (0 kit) | 422 | — |
| 131 | credits | 10 (1 kit) | 2266 | 186 notes outlast their one-shot sample (8% of melodic) → fixed (fade shape) |
| 132 | ending | 9 (2 kit) | 1433 | 299 notes outlast their one-shot sample (29% of melodic) → fixed (fade shape) |
| 133 | unknown | 2 (0 kit) | 34 | — |
| 134 | unknown-2 | 1 (0 kit) | 7 | length: tag 3s vs capture 0.4s |
| 135 | unknown-3 | 1 (0 kit) | 32 | — |
| 136 | unknown-4 | 4 (0 kit) | 18 | length: tag 3s vs capture 0.6s |
| 137 | unknown-5 | 1 (0 kit) | 17 | length: tag 3s vs capture 0.9s |
| 138 | unknown-6 | 4 (0 kit) | 48 | drum-like one-shot parts kept pitched: ch2 i24 (fade shape; kit = MOVED) |
| 139 | unknown-7 | 3 (0 kit) | 126 | — |
| 140 | unknown-8 | 3 (0 kit) | 80 | length: tag 3s vs capture 6.9s |
| 142 | entrance | 3 (0 kit) | 144 | — |
| 143 | exit | 3 (0 kit) | 144 | — |
| 144 | collect-bonus-token | 2 (0 kit) | 18 | length: tag 3s vs capture 0.6s; 1 notes with no bank sound |
| 145 | lose-bonus-tokens | 2 (0 kit) | 35 | — |
| 146 | collect-banana-token | 2 (0 kit) | 16 | length: tag 3s vs capture 0.5s |
| 147 | collect-multi-banana-token | 3 (0 kit) | 53 | — |
| 148 | beach-ambience | 4 (0 kit) | 713 | 14 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape) |
| 149 | jungle-ambience | 5 (0 kit) | 49 | 23 notes outlast their one-shot sample (47% of melodic) → fixed (fade shape) |
| 150 | find-melon-piece | 1 (0 kit) | 14 | — |
| 151 | collect-melon-piece | 1 (0 kit) | 15 | length: tag 3s vs capture 0.9s; 1 notes with no bank sound |
| 152 | find-blue-print | 5 (0 kit) | 45 | — |
| 153 | collect-blue-print | 4 (1 kit) | 23 | 2 notes outlast their one-shot sample (12% of melodic) → fixed (fade shape) |
| 154 | find-golden-banana | 6 (0 kit) | 113 | drum-like one-shot parts kept pitched: ch6 i3 (fade shape; kit = MOVED) |
| 155 | collect-golden-banana | 9 (5 kit) | 135 | 5 notes outlast their one-shot sample (7% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch2 i3, ch3 i3, ch8 i2 (fade shape; kit = MOVED) |
| 156 | banana-medal | 7 (0 kit) | 198 | drum-like one-shot parts kept pitched: ch3 i24 (fade shape; kit = MOVED) |
| 157 | 100-bananas | 13 (2 kit) | 3893 | same .mid as jungle-japes; length: tag 4s vs capture 124.8s; 35 notes outlast their one-shot sample (2% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch1 i2, ch3 i3, ch4 i3 (fade shape; kit = MOVED) |
| 158 | banana-fairy | 4 (1 kit) | 367 | — |
| 159 | banana-fairy-photo | 1 (0 kit) | 11 | — |
| 160 | barrel-course-complete | 3 (0 kit) | 126 | — |
| 161 | instrument-refill | 4 (0 kit) | 133 | — |
| 162 | donkey-s-bongo-blast | 3 (1 kit) | 58 | drum-like one-shot parts kept pitched: ch2 i2 (fade shape; kit = MOVED) |
| 163 | diddy-s-guitar-gazump | 3 (0 kit) | 59 | — |
| 164 | lanky-s-trombone-tremor | 2 (0 kit) | 41 | — |
| 165 | tiny-s-saxophone-slam | 2 (0 kit) | 41 | — |
| 166 | chunky-s-triangle-trample | 3 (0 kit) | 59 | — |
| 167 | collect-crystal-coconut | 1 (0 kit) | 11 | length: tag 3s vs capture 0.7s |
| 168 | transformation | 4 (0 kit) | 248 | — |
| 169 | strong-kong | 7 (2 kit) | 1847 | drum-like one-shot parts kept pitched: ch3 i2 (fade shape; kit = MOVED) |
| 170 | rocket-barrel-boost | 7 (0 kit) | 1302 | 3 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 171 | baboon-balloon | 3 (0 kit) | 112 | 46 notes outlast their one-shot sample (41% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch3 i7 (fade shape; kit = MOVED) |
| 172 | orangsprint | 9 (0 kit) | 1798 | — |
| 173 | mini-monkey | 7 (1 kit) | 917 | 3 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch6 i2 (fade shape; kit = MOVED) |
| 174 | hunky-chunky | 5 (0 kit) | 451 | 5 notes outlast their one-shot sample (1% of melodic) → fixed (fade shape) |
| 175 | gorilla-gone | 4 (1 kit) | 136 | 43 notes outlast their one-shot sample (49% of melodic) → fixed (fade shape); drum-like one-shot parts kept pitched: ch2 i7 (fade shape; kit = MOVED) |
| 176 | mad-maze-maul | 7 (0 kit) | 2196 | 7 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 177 | stealthy-snoop | 6 (2 kit) | 639 | 23 notes outlast their one-shot sample (4% of melodic) → fixed (fade shape) |
| 178 | mine-cart-carnage | 7 (0 kit) | 1842 | 5 notes outlast their one-shot sample (0% of melodic) → fixed (fade shape) |
| 179 | mini-boss | 6 (1 kit) | 2234 | — |


## 2026-10-07 Console loudness — the song gain (Q18, Josh #183/#186/#187) — MERGED 8259613f
Still pending: one Chrono Cross song's loudness is not yet stored (per db3d23ff).
docs/plans/2026-10-07-console-loudness.md §4A; NIGHT-ROLL.md "Audio gain stages". MASTER_VOL 0.22 is gone: each song plays at one gain to −16 LUFS (peak ≤ −1 dBFS); synth = same gain + match; clips at unity; limiter as safety net; bounce matches; stored master > 100% resets to 100% once; top-bar 🔊 hidden by default (View › Display › Volume slider; Ask set_pref volume_slider).
DONE 2026-10-14: every capture album has stored loudness (3325 of 3326 tracks; only ps1/chrono-cross drowning-valley unmeasured — a full-album re-run costs ~5 h at background priority, left for a quiet day). WAS: TO DO after merge, one album per push: `node tools/measure-loudness.mjs --apply --album <console>/<slug>` for each capture album (writes only album.json nsf.tracks[base].loud; unmeasured songs measure on the device the first time they play, cached by rip hash).
EAR CHECK (plan §4 "before it ships"): FF1 Battle, Terra, Cry of the Planet, SM64 Slider at 100% — console vs Hear the MIDI back to back, iPad speaker + headphones; pass = no jump on the toggle, no reach for the volume. Also: the limiter must not pump at normal levels.
OPEN: NES/GB's full-scale synth match (−10.5 / −6.0 dB) leaves "Hear the MIDI" ~2.6 / ~1.8 dB quieter than measured medians (−7.9 / −4.2) on songs without a stored loud.synth — gone once an album is --applied.
FOUND: the "(re-capture)" copies' rips 404 (tools/measure-loudness.mjs dry run: snes/chrono-trigger/quiet-beach-recapture.spc etc.) — a copy's nsf.tracks entry points its vault at "<base>-recapture.spc", which the archive doesn't have, so those songs play synth only in the app too.

## 2026-10-07 N64 capture v2 — MERGED 51127d50 (capture audit 2 §3.2 N64; NIGHT-ROLL.md "N64 capture v2")
Both drivers (EAD: SM64/OoT/MM; Rare: GoldenEye/Banjo/DK64/DKR/JFG) now write: CC7 = the channel level timeline (EAD vol × scale × player, squared on the oot generation; Rare cc7), the bank envelope over the held span as `n.env` (noteEnvelopes in render.mjs, the render's own envelope choice), pitch bend = channel bend at/under the note + vibrato + portamento (render's Vibrato/Portamento per update) / Rare's wheel incl. off-centre at the note-on, CC84 on Rare wheel-split pieces and EAD C4 continuous notes (continuation velocity = the envelope's level there), program at every change, CC91 at each note-on (+ Rare cc91 under a note), CC10 changes under held notes. Notes/tracks/tempo/loop = v1's.
FOUND + fixed: v1 read Rare's raw cc10 (0..127) as 0..1, so every published Rare track (GoldenEye, Banjo, DK64, DKR, JFG) is CC10 127 = hard right under Hear the MIDI. Programs: MIDI playback v2's ctlCopy already carries them through publish (main's dry run of SM64 already has 204 programs; its published files have 0); what v2 adds is a program at each change instead of one per track.
Dry run (scratch /tmp/n64v2/{main,v2}: origin/main's code vs the branch, both through the app's import → publish path; albums/ untouched), main capture vs v2, 924 songs: VELOCITY 920 · SAME 4 · MOVED 0. Per album: SM64 VEL 38; OoT VEL 106 · SAME 3; MM VEL 102 · SAME 1; DKR VEL 103; Banjo VEL 257; DK64 VEL 178; GoldenEye VEL 58; JFG VEL 78. Against the published files MM's 2 MOVED (the-monsters-raid, title-demo) are the same on main (pre-existing).
Gained events (shape / bend / CC84 / CC7 / CC91 / program / CC10): SM64 19,181 / 746 / 0 / 1,194 / 175 / 0 / 0; OoT 10,602 / 6,212 / 0 / 26,382 / 442 / 1 / 645; MM 13,660 / 14,727 / 0 / 46,530 / 452 / 1 / 1,334; DKR 134,645 / 40,538 / 9,400 / 6,145 / 1,427 / 222 / 3,177; Banjo 391,758 / 72,756 / 21,658 / 41,246 / 2,333 / 0 / 54,779; DK64 31,655 / 12,850 / 4,109 / 11,898 / 1,154 / 3 / 9,505; GoldenEye 62,533 / 1,932 / 819 / 4,652 / 714 / 16 / 1,284; JFG 72,664 / 13,664 / 3,293 / 66,603 / 1,386 / 366 / 3,702. Size 13.0 → 17.7 MB (Banjo 4.8 → 7.0 MB, mostly shapes and pan).
Gate (feature nonzero where the rip has it): DKR "Title Theme" 463 CC84, 2,389 bends, 38 programs (v1 15), 30 CC91, 40 CC7, 1,831 shape points, 39 CC10 (v1 19, all 127). OoT "Gerudo Valley" 38 bends (vibrato on 8 notes, channel bends on 5, a static channel bend on 2,608), 106 CC7, 3 CC91, 8 programs, 0 shapes (every instrument's envelope holds flat; the decay is in the samples), 0 CC84 (no wheel/C4). SM64 "Main Theme" 50 CC7, 2 CC91, 5 programs, 136 shape points, 0 bends and 0 CC84 (the sequence has no bend, vibrato, portamento or C4).
NEXT after merge: --apply one album per push (CAPTURE_VERSION 2), then `measure-loudness --apply` for each N64 album — the stored synth loudness was measured without CC7, which lowers most channels (OoT/MM squared: Gerudo's channels sit at CC7 16–39).
Josh to hear (after merge + an --apply he approves): Banjo-Kazooie on Hear the MIDI — tracks no longer all hard right, wheel slides as one sound; SM64 a decaying instrument; OoT "Spirit Temple" (channel bends).
LIMIT: MIDI bend is per channel — a Rare chord under a wheel split with differing bends gets the later note's (JFG 88 of 23,651 pieces in 20 songs; Banjo, GoldenEye 0). QUEUED: Rare instrument vibrato/tremolo fields and CC65 (spike 4); OoT ED gain, filter, comb (no MIDI equivalent); the console voice's pan under held notes can now read `n.panChanges` (§3.3).

## 2026-10-07 Game Boy capture v2 — MERGED 879bb839 (capture audit 2 §3.2 Game Boy; NIGHT-ROLL.md "Game Boy capture v2")
GBS captures now write: envelope rises and stepped falls (software fades, NR32 wave level) as `n.env` (a steady hardware fall stays v1's `ve`, same bytes); NR51 left/right → CC10 (centre none, one side one event, moves as a timeline); each wave RAM table → a program (first-use order); period wobble under 70 cents and pulse 1's hardware sweep (NR10) → pitch bend (sweep never changes the notes); CC84 glide links where a period change lands with no trigger (never noise, never in a triggered frame — FFL/SML/Pokémon write orders checked); duty changes inside a note → CC70. Notes/tracks/tempo/loop = v1 (raw reconstruct v1 vs v2 over all 351 slots × 40 s: 0 note differences). No `wave:` meta (parseMidi reads none). Shared files: tools/nsf/midi-write.mjs (`e.prog` read before `srcn`, one line), tools/nsf/notes.mjs collapseSlides (a merged note takes the first sounding piece's link; NES events carry none).
Dry run (scratch /tmp/gbv2/{main,v2}: origin/main's code vs the branch, both through the app's import → publish path; albums/ untouched). Main capture vs v2, 347 songs: VELOCITY 326 · SAME 21 · MOVED 0. Per album: DKL VEL 20; FFL VEL 19; Kirby VEL 15; Link's Awakening VEL 89 · SAME 11; Mega Man V VEL 33; Metroid II VEL 20; Pokémon Red VEL 52; SML VEL 20 · SAME 1; Tetris VEL 17 · SAME 1; Wario Land VEL 41 · SAME 8. Against the published files: 26 MOVED on both main and v2 (pre-existing drift, same songs: FFL 4, LA 11, Metroid 2, Pokémon 2, SML 5, Wario 2).
Gained (all albums): bend 130,485 · shape 53,432 · CC84 11,890 (FFL 1,933, Kirby 1,338, LA 1,901, MMV 2,369, Metroid 4,265, Pokémon 66, Wario 18; DKL/SML/Tetris 0) · CC70 6,758 (Kirby 2,745, MMV 3,660, Pokémon 353) · CC10 2,168 (SML 835, FFL 596, Kirby 405, MMV 200, Tetris 115) · program 890 · RPN 0 on 85 channels. Of 9,128 raw links (40 s per slot), 9,040 reach the .mid; 88 (1%) are lost to makeMidi's 40-tick minimum on the predecessor.
Named songs: Link's Awakening "Main Theme" shape 438, bend 4, 2 programs (the rip has no NR51 movement, no untriggered moves, no in-note duty there); Pokémon Red "Battle vs Gym Leader" bend 2,892, 2 programs, 1 shape (its NR51 writes mute/unmute both sides — centre, so no CC10, correct); Super Mario Land "World Music 1" CC10 26 + program (no wobble in the rip), "World Music 5" bend 526 + CC10 48.
FOUND: the audit's "none in the sample: these drivers retrigger every note" was wrong — wave channels in Kirby, MMV, Metroid II and FFL change notes with no trigger all the time (those are most of the links; the wave has no envelope, so playing on is the chip's sound).
Josh to hear (after merge + an --apply he approves): Kirby's Dream Land on an instrument voice with Hear the MIDI — the wave line plays on (no re-attack), rising envelopes swell; SML "World Music 1" pans.
QUEUED: NR50 master volume/fades → CC7 (needs a CC7 timeline in trackBytes); noise 7-bit mode; sweep overflow still leaves v1's note on screen though the chip silences pulse 1 (a note change — would be MOVED, needs Josh's ruling); the console voice's NR51 stereo (§3.3).

## 2026-10-07 PS1 capture v2 — MERGED cd3b542c (capture audit 2 §3.2 PS1; NIGHT-ROLL.md "PS1 capture v2")
AKAO captures now write: CC84 glide links from the driver's own no-key-on rule (slur 0xCC/0xDA's next notes, 0xA4 slide landings, portamento notes), slide/portamento paths as chain-relative pitch bend (linear in the SPU pitch register, as the driver steps it), in-note level shapes from vol × expression × the ADSR since the chain's key-on (continuation velocity = the level it has), ADSR overrides 0xAD–0xBF in ve/shape, program per note (articulation), CC91 = reverb switch × song depth, CC10 along 0xAB pan fades. Notes/tracks/tempo/meter/loop = v1. SEQ and PS2 bytes unchanged.
Spikes §3.0 1–2: the PSF reference player is blocked (Highly Experimental needs a Sony BIOS image; none here, not downloaded). Settled instead from the drivers' own MIPS code in the six games' RAM images: slur → the next note is not keyed on; legato 0xD0 only cancels the 2-tick early key-off (re-keys); the look-ahead clears both before a rest/0xCD/0xD1/0xDB; 0xA4 is linear in the pitch register. FF9 and Parasite Eve: the slur bit transfer and key-on skip are there, but their 0xCC/0xCD handlers were not located (FF7's rule used).
Dry run (scratch /tmp/ps1v2/{main,v2}: origin/main's code vs the branch, both through the app's import → publish path; albums/ untouched). Main capture vs v2, 470 songs: VELOCITY 468 · SAME 1 · MOVED 0 (chrono-cross drowning-valley: no row in either — archive 404). Per album: FF7 VELOCITY 90; FF8 VELOCITY 84; FF9 VELOCITY 107 · SAME 1; Chrono Cross VELOCITY 67; Parasite Eve VELOCITY 38; SaGa Frontier VELOCITY 83. Against the published files the one MOVED (FF7 Cry of the Planet, loop point 37.4>1.1 → 50.3>2.3) is the same on main (pre-existing). Gained events: CC84 FF7 12,664 · FF8 716 · FF9 70 · CC 18,584 · PE 4 · SaGa 1,355; bends FF7 7,249 · FF8 132 · FF9 437 · CC 72,588 · SaGa 116; CC91 1,300 / 1,278 / 1,437 / 1,028 / 450 / 1,107. Note velocities changed (continuations at their real level): FF7 584, FF8 51, FF9 6, CC 10,298, SaGa 56, PE 0. Size: 7.4 → 8.6 MB (Chrono Cross 1.1 → 1.7 MB; cave-ambience 64 → 411 KB, pan-fade CC10 + slide bends of a looped ambience).
Cry of the Planet (the ear test): 879 CC84 links, 3,369 bends (ch 8/14/15, RPN ±7), 15 CC91 (one per track, send 40), 21 programs, 177 shape points.
Josh to hear (after merge + an --apply he approves): §3.5 ear check 1 — Cry of the Planet on an instrument voice with Hear the MIDI: one held D gliding, separate notes on screen.
QUEUED: vibrato 0xB4–B6/0xDD, tremolo, pan LFO → bend/shape/CC10 (needs the driver's LFO stepping + waveform tables read); the console voice's slur/legato no-re-attack (the other builder's render side — `n.lg` is now on every AKAO note it applies to); FF9/PE 0xCD semantics; CC7 for the SEQ/PS2 path (PS2 item).

## 2026-10-07 Glide app layer (CC84) — MERGED f7f58cba (capture audit 2 §3.1 items 1–2; NIGHT-ROLL.md "Glide (CC84)")
A continuation note (`n.lg`) carries CC84 = the key it continues from (parse, every hop, both writers byte-identical, capture-diff `cc84` gain); the synth (chip waves, organ, patches, soundfont) plays it on the predecessor's sounding voice — no new attack, a pitch step cancelled by the chain-relative bend, a 15 ms ramp to its level — and falls back to the old attack when anything is inconsistent. Notes on screen unchanged (Q3 default). No capture marks `lg` yet: no published file changes.
NEXT (the per-console capture builders, §3.2): set `e.lg` from each chip's own no-re-key signal; makeMidi then writes CC84 + chain-relative bends (`chainBends`, `glideCents` in tools/nsf/midi-write.mjs); psx makeMidi / makeMidiTracks call `chainBends` themselves. Continuation velocity = the chip's real level (§2.5).
QUEUED: game/sf2 instruments still re-attack (needs a render-the-chain pass); a duty change AT a link re-attacks (the wave is picked per note); a link to a predecessor padded to the 40-tick minimum past the continuation's start is not written (makeMidi's minimum length) — the capture builders should check how often that bites; Q4 connector line (off until Josh asks).
Josh to hear (after a capture marks links): §3.5 ear checks 1–2 (Cry of the Planet on an instrument voice with Hear the MIDI; MM2 Air Man pulse1).
## 2026-10-07 Console-voice fixes (capture audit 2 §3.3) — BUILT on a worktree branch, awaiting merge (NIGHT-ROLL.md "Console voice: SNES stereo + echo, N64 channel bends")
No .mid and no re-capture: the renderers re-read the rip. SNES: each voice renders as an {l, r} pair (VOL L/R, MVOL), so surround voices (VOL of opposite sign) no longer cancel: Super Mario World "Overworld" voice 4 went from −46.7 dB to −17.5 dB (L/R correlation −1.00); chipStaticPan keeps an opposite-phase pair stereo. The echo unit (EDL ring, 8-tap FIR, EFB, EVOL, FLG bit 5) runs one ring per voice: echo/dry energy −3.3 dB on A Link to the Past "Beginning of the Journey", −6.6 dB FF6 "Awakening", −13.9 dB EarthBound "Home Sweet Home"; the old mono render is reproduced exactly by folding the dry pair (max error 5e-9). N64 EAD: D3/DE/EC under a held note now bend it (sequence_channel_process_sound recomputes noteFreqScale): OoT 478 notes / 3,783 points, MM 569 / 6,237, SM64 97 / 567.
Josh to hear (after merge): Super Mario World "Overworld" — the surround voice is back; A Link to the Past "Beginning of the Journey" — echo; OoT "Spirit Temple" — bends under held notes.
LEFT OUT, why: (1) PS1 slur/legato with no re-attack — spike 1 needs the reference PSF player, and Highly Experimental needs a Sony BIOS image; none on this machine, so not done. (2) Dark Cloud's SQ bends in the console voice — the bend RANGE can't be settled: SQ sends no RPN 0, VGMTrans ignores the HD split block's bend-range bytes (1536/256/307/128 — ±12 if 1/128-semitone units, but unproven), and the held bends are almost all full-scale, so any whole-number range fits them. Needs a reference player or a ruling. FOUND on the way and fixed (no .mid effect, bends were never written): SQ's 0xE0 is lsb then msb like standard MIDI (the at-rest bytes 00 40 occur 1,066 times; read msb-first they were −8128, two semitones flat at 48,403 note-ons). VGMTrans agrees: SonyPS2Seq.cpp's `hi` is passed as the `lo` parameter.
QUEUED (§3.3, not in this pass): PS1 vibrato/tremolo/pan LFOs, ADSR overrides, pan fades, SPU reverb; PS2 CC7/11 under held notes, reverb; N64 pan under held notes (the same process_sound recomputes notePan), C4 no re-attack; Game Boy NR51 stereo.
MEMORY: SNES console audio is stereo now — 8 voices × 2 at 32 kHz, ~370 MB for a 3-minute song before planChipRender's downmix (silent voices dropped; static-pan voices downmix when the budget asks). Watch the iPad.

## 2026-10-07 RE-CAPTURE EVERYTHING (Josh #170/#171) — DONE except FFX (held for his ear)
tools/recapture.mjs (dry run → /tmp/recap*; --apply --album c/slug, one album per push) + tools/capture-diff.mjs. --apply never deletes, never writes a .rollnotes.json; annotated songs whose bars move get "<title> (re-capture)" beside the old; MOVED by the loop point alone → replaced, keeping the song's own loop line (FF1 Overworld, FF4 Cry in Sorrow pt 2). CAPTURE_VERSION 2.
v1 dry run, all consoles (/tmp/recap/report.md): NES 501 songs (SAME 197 · VEL 295 · MOVED 9), GB 333 (304 · 15 · 14), SNES 865 (701 · 152 · 12), PS1 471 (469 · 0 · 1; chrono-cross drowning-valley.psf 404 in the archive), PS2 151 (59 · 78 · 14 — all FFX), N64 924 all SAME.
APPLIED 2026-10-07, one album per push: NES 19 albums (393 replaced, 8 "(re-capture)" copies), Game Boy 6 (15 replaced, 14 copies), PS1 6 (157 replaced; chrono-cross drowning-valley missing from the archive), SNES 13 (852 replaced, 11 copies — capture v2 4fbd7ce4). N64 + Dark Cloud: identical, nothing to apply. Rule (Josh, 2026-10-07): beats moved → old song kept + "(re-capture)" copy, annotated or not; same beats → replaced; loop-point-only → replaced, its own loop line kept. Copies have no loop line yet (the tool never writes .rollnotes.json).
HELD: FFX (see "AWAITS JOSH'S EAR: FFX pitches" — still his call).
CHECK: SNES files grew (5 albums 8.1 → 14.6 MB, EarthBound 3.5 → 6 MB, mostly bends) — watch iPad load time.

## 2026-10-07 SNES capture v2 — MERGED 1276dacf (audit §4 item 2; NIGHT-ROLL.md "SNES capture v2")
Still pending: Q20 (SNES phantom notes) is separate and open, awaiting Josh's ruling.
Per note: the DSP's envelope × VOL as `n.env` (falls included; ADSR shapes, slow attacks), L/R → CC10 timeline (moves of 4+ only; a still voice → one CC10 = midiPan), SRCN → program (tick 0, then changes), PITCH wobble under 70 cents → pitch bend (from the note's own start pitch, never the estimated root), EON × EVOL (0 while FLG disables echo writes) → CC91. No `echo:` meta (parseMidi reads none). Notes, velocities, `ve`, tracks, tempo, meter: v1's.
Re-capture dry run (scratch /tmp/snesv2/{main,v2}: origin/main's code vs the branch, both through the app's own import → publish path; albums/ untouched). Main capture vs v2 capture, 473 songs: VELOCITY 472 · SAME 1 · MOVED 0. Per album: FF4 VELOCITY 65; FF6 VELOCITY 81; Chrono Trigger VELOCITY 92; DKC VELOCITY 29; EarthBound VELOCITY 205 · SAME 1. Against the published files, the MOVED songs are the same on main and v2 (FF4 3, CT 9: pre-existing drift, not v2). Size: the five albums' .mid go from 8.1 MB to 14.6 MB (EarthBound 3.5 → 6.0 MB, mostly bends: 496k events).
Josh to hear (after merge + a re-capture he approves): FF4 Main Theme on instrument voices with Hear the MIDI. Do notes decay, and are the echo and stereo there?
QUEUED: PMON (pitch modulation) as bend; the echo settings (EDL/EFB/FIR) once the app has a meta to read them; the SNES console render's stereo + echo return (audit §3, a renderer fix, no re-capture).

## 2026-10-07 NES capture v2 — MERGED 888d93e2 (audit §4.1 + §8; NIGHT-ROLL.md "NES capture v2")
Vibrato/detune → pitch bend (RPN range only past ±2, from absorbed slide steps); duty changes inside a note → CC70 (`n.duties`, parsed, carried through every hop, both writers); DPCM hits → a LAST "dpcm" kit track (channel 10, a GM key per sample from rhythm) only on songs whose log uses the channel. Slides stay separate notes. Notes, tracks, tempo, loop identical to v1.
Re-capture dry run (scratch trees /tmp/nesv2, origin/main vs this branch, both through the app's own import → publish path, diffed with the re-capture branch's capture-diff; albums/ untouched). Main capture vs v2 capture, 136 songs: SAME 51 · VELOCITY 26 · ADDED-TRACK 59 · MOVED 0. Against the published files: main VELOCITY 73 · MOVED 7 · SAME 56 → v2 VELOCITY 48 · MOVED 7 · ADDED-TRACK 55 · SAME 26; the 7 MOVED are the same songs, same reasons, on main (pre-existing drift, not v2). Per album (v2 vs published): FF1 VELOCITY 18 · MOVED 1 (no DPCM, no bends kept — its period moves land on note boundaries); Mega Man 2 VELOCITY 20 · MOVED 2 (bends, no DPCM); SMB3 ADDED-TRACK 26 · VELOCITY 8 · SAME 26; Castlevania II ADDED-TRACK 7 · MOVED 2; Ninja Gaiden ADDED-TRACK 22 · VELOCITY 2 · MOVED 2.
Josh to hear (after merge + a re-capture he approves): an SMB3 song — a dpcm track appears and the console voice plays it on that track; Mega Man 2 on an instrument voice — vibrato, same notes.
QUEUED: synth playback switching the pulse wave at an in-note duty change (today the wave is picked at the attack); $4011 raw-PCM streams as hits (no sample start today, so none); CAPTURE_VERSION 2 — done.

## 2026-10-06 Ask (shop) — check pulse2 raw chip writes, bars 25-28 — ANSWERED

Josh, in his words: he can feel pulse2 "changing" on beat 3 of each of bars 25-28 when all tracks play, but hears nothing when pulse2 is soloed. He wants to know whether anything is happening in the playback engine or the original NES, e.g. velocity/volume changing, or whether it is just an audio illusion. Facts already read from shop.notes.txt: pulse2 is one held note per bar at v8, pulse1 v15 plays 3 quarter notes per bar (new attack on beat 3). The notes file logs only note volume and pitch, not every register write.
Ask: read the raw APU writes for pulse2 (volume/envelope/decay flags, duty, sweep, length counter) across bars 25-28 of NSF track 15 and report facts only: does anything change on or near beat 3? Also check whether our playback engine renders pulse2 there differently from the chip. No interpretation; Josh draws the conclusion.
ANSWERED (terminal, bridge #512 — facts only): NSF track 15 frames 1299–1515 (54 frames per bar, bar 25 = frame 1299). Pulse2 $4004 (constant-volume mode) steps every 2 frames: 8 at beat 1 → 15 by beat 1.78 → back to 8 at beat 2.67 → flat 8 through beat 3, the same in all four bars. One pitch write per bar ($4006/$4007 on beat 1), duty 12.5% and sweep unchanged, no $4015/$4017. Shop's .mid carries no volume automation (velocity 8 per note, CC70 duty only), so synth playback is flat; the FF1 console audio replays the writes, so it has the swell. CORRECTION (#513, bridge #515): Shop's DEFAULT playback is the console voice (FF1's NSF found in the archive, played on the chip), so the swell is what Josh hears; it's flat only on a track whose voice he sets to an instrument.
(This entry was written uncommitted by the Ask session and lost from the working tree before it was committed; restored by the terminal from the text it had read.)

## 2026-10-06 song notes v1 — MERGED 2150a671 (song-level notes, Josh #494/#497)
Many titled song notes per song (type `songnote`, NIGHT-ROLL.md ".rollnotes
format" + "Analysis sheet"): ☰ All notes → SONG NOTES / + Song note, the
Analysis sheet's SONG NOTES box, the note window's Song chip, Ask
`song_note add|edit|delete`. Ask's song_note uses the ANNOTATION gate
(link / newer-format lock), not askWritableGate: Shop is a capture and song
notes must work there like every annotation.
QUEUED (not in v1): (a) filing bar notes under a song note — S3's `topic`
field / "File under" chips also offering the song's song notes, so the
example bars list themselves; (b) the "Examples: bar 5 · bar 12" line on
each song note, built from the bar notes filed under it, tap = jump there.
## 2026-10-07 song note kinds — MERGED 8ae806a9 (Josh, Terminal #225/#226)
"Just a field inside the song note … for now general or open question …
later more types." `kind` inside `songnote` (absent = general,
"question"), one table `SONGNOTE_KINDS` for later kinds. Note window:
"General | ? Open question" chips under the title. Lists: "?" badge, a
"? Open questions · N" filter in All notes and the Analysis sheet, and
☰ Notes ▴ → "? Open questions · N" (only when N > 0) for #226's "easy way
to find all the open questions for a song". Ask: song_note kind; the
context lists them (never answers one unasked). Main session browser-checks.
## 2026-10-06 Ask (shop) — text notes can't be tapped/opened like chord annotations (Josh)
Josh: "I can't actually click a text note, which is annoying — make it possible to click on text notes just like I can click chord annotations." On shop he replaced bars 14, 15, 18 (passing chords) with plain `note:` annotations and can't tap them to open/edit. Queued for the terminal; Ask session does not implement.

## 2026-10-06 Ask (shop) — dragging the chord C span on bar 1 longer may not save (Josh, unverified)
Josh: he has dragged the bar-1 `chord: C` span out to bar 6 several times and thinks it isn't saving. Live context at 21:02 shows it as [1.1-5.3] (through end of bar 5; bar 6 starts F/C). Unclear if it saved at 5.3 as intended or is snapping back/short. Could relate to the 'ends at' change (793be91) or the 16th-length work. Needs a drag → reload → compare check on a scratch copy, not his song.

## 2026-10-06 Ask (shop) — stop reminding Josh about Publish (Josh)
Josh, in his words: "You gotta stop telling me about publish. Ask the terminal to put that in the instructions or something into your instructions. I know that it's unpublished, I don't need you to remind me constantly."
Ask: add a standing line to the Ask session's instructions (the app's own prompt / bridge system prompt): never mention Publish or "stays on your device until Publish" in replies; the tool result lines already say it. Only raise it if he asks or an action fails because of it.

## 2026-10-06 Ask (shop) — song-level notes: general notes not tied to a bar (Josh)
Josh, in his words: we only have annotations tied to bars or beats. We need a place to put general notes about a song. While studying shop he found a rule (the "sway": long/short note contrast, "long-short-long" sandwich = strongest) that applies in many places; right now it is repeated as a text note at every spot. He wants ONE general song note holding the rule, with a couple of example bars, instead of a note everywhere. Ideally more than one song note per song (a song may have several ideas, and he does not want them as paragraphs inside one note), but he could be convinced otherwise: maybe just one top-level note per song. Open design question for him: many song notes vs one.
Also needed (his standing rule): an Ask action for it (add/edit/delete a song note), and it must round-trip in the .rollnotes like the other annotations.

## 2026-10-06 Ask (shop) — song-level notes: let an advisor weigh in on many vs one (Josh)
Josh, in his words: "You said ideally and maybe that's because I said ideally, but I was kind of trying to walk that back. I want an advisor to weigh in on if they think it would be better to put in many top-level notes, or just one with different paragraphs or something like that."
So #494's choice (several notes per song) is not settled by him: he wants an advisor's independent view on many top-level song notes versus one song note with paragraphs, before it is final. His earlier words: a song may have more than one idea going on and he did not want them as paragraphs in one note, but he could be convinced otherwise. Relayed unsteered: the advisor decides from the design, not from Josh's lean.

## 2026-10-06 Ask (shop) — song-level notes must show up in the annotation sheet and the Analysis sheet (Josh)
Josh, in his words: "Also please tell him that this would have to be accounted for in the annotation sheet or the analysis sheet. Yeah, we have this analysis sheet now that kind of tracks things for the analysis."
Ask (for #494): whichever many-vs-one answer wins, song notes must be accounted for in the annotation sheet and in the Analysis sheet, so he can see and reread them there. (The terminal's plan already lists them at the top of Notes and the Analysis sheet; this confirms that is wanted.)

## 2026-10-06 patches v1 — MERGED 688b0364 (Josh approved; docs/plans/2026-10-06-envelopes-lfo-review.md §4.2; NIGHT-ROLL.md "Patches")
A track's voice can be a patch: synth wave + ADSR + delayed vibrato, stored in the track: annotation as `voice=patch:<name>:<wave>:envA,D,S,R:vibRate,Depth,Delay`. Voice menu → Patches › lists six presets (Pluck, Soft pad, Lead + vibrato, Bass, Chip lead, Organ — wording is a placeholder, Josh's call); Edit patch… = wave row + seven sliders, saved on release (one undo). Synth path only; a capture's own volume curves are skipped on a patch (no double fade). Ask: set_track patch.
Josh to hear: his own song, a melody track → Chip lead, then Lead + vibrato on a held line (vibrato blooms after ~¼ s); a pad track → Soft pad.
QUEUED (patches v2+): chip macros (vol/arp/pitch/duty sequences, model.mjs points+repeat format); "Save as patch" from a game instrument; filter envelope; CC1 → the patch's vibrato depth; the ADSR drawn as one line in the sheet; preset names (Josh's wording); release longer than Download audio's 1 s tail gets cut at the song's end.

## 2026-10-06 MIDI playback v2 — MERGED 100dab3f (Josh approved; NIGHT-ROLL.md "MIDI support — what the synth plays"; capture audit §2 P0 MIDI layer)
`tr.ctl` owns pitch bend (+ RPN 0 range), CC7/11/64/1/91, pan changes (2+ CC10s; one stays midiPan) and program changes; carried through draft, reopen, Save As, import/capture drafts and publish; both writers byte-identical; no album .mid had any (3,251 scanned). The synth path plays them: volume × expression ramps, bend → detune, mod wheel → 5.5 Hz vibrato, sustain holds note-offs (8 s cap), CC91 → one lazy shared reverb bus, pan events → a per-note panner. Game/sf2 instruments and the console voice ignore them. Swell / Swell–fade now make room (a note above velocity 73 starts at 73 so the peak lands on 127; status line says so; one undo).
Josh to hear: a dropped-in GM .mid with bends/sustain (any piano/guitar file off the web), one of his songs (no change — no controllers), a capture with Hear the MIDI on (no change until a capture writes controllers).
QUEUED follow-ups: program change → voice only if Josh wants a GM table (none exists; not invented); a CC lane to draw/edit controllers; captures writing CC7/bend/CC91 (capture audit §4 v2); a reverb amount control of its own.

## 2026-10-06 in-note volume shape v1 — MERGED fe40d614 (docs/plans/2026-10-06-in-note-dynamics.md option (b); NIGHT-ROLL.md "Volume shape inside a note")
Per-note `n.env` stored as poly aftertouch inside the note (relative to velocity; note-on-tick aftertouch stays `ve`; existing files byte-identical). Synth playback ramps (oscillator path only, like `ve`), NES capture writes the shape from $4004 (rises only; decays stay `ve`), ⋯ → Shape (Swell / Fade / Swell–fade / Flat), lane point drag, Ask `edit_notes op:"shape"`, at/span print points.
Josh to hear: FF1 Shop pulse2 bars 25–28 on a synth voice needs a RE-CAPTURE of shop.mid (not done — albums/ untouched; scratch capture proved 8→15→8 in all four bars). Re-capture is his call.
QUEUED follow-ups: tap the lane line to add a point / long-press to delete; PS1 `n.gain` → .mid (makeMidi writes it the same way); GB/SNES volume series; saved custom presets; split/divide carrying the shape across both pieces; the CC11 track lane (option (a)) for phrase dynamics.

## 2026-10-06 Ask (shop) — in-note volume dynamics: advisor on how other DAWs do it — ANSWERED (plan above; v1 built, see the entry above)

Josh, in his words: "presumably this is something that other DAWs have. And we have an example of a song that needs it to sound correct" (shop, bars 25-28: pulse2 holds one note per bar while the chip volume swells 8 -> 15 -> 8 over beats 1-2, then holds at 8; see #510 facts). "If I ever wanted to write a song like this I would need that capability as well... It is a valuable thing to have but we will want to have an advisor to go figure out how other DAWs do this."
Constraint he stated: splitting the held note into pieces with different velocities does not work, because each piece gets a new attack. Today a note has one velocity for its whole length.
Ask: an advisor researches how other DAWs let you shape loudness within a held note (and what a Night Roll version could look like). Report options to Josh; he decides.

## DONE 2026-10-05 — role "note" messages may break LM Studio/Ollama (fixed in the app: askBuildMessages sends notes as labelled user turns) (from the act batch 2–3 builder)
Stored `role: "note"` messages (inbox notes, the ↪ handoff line from open_song)
go to the model as role "note" because askBuildMessages copies the role. The
Claude bridge accepts that. An OpenAI-strict local server (LM Studio, Ollama)
may reject it. Fix in the AI library: map note → user with a label. Untested
against a real local server.

## AI parity batch 8 — song_file, set_pref — BUILT 2026-10-05, MERGED 872b3810 (docs/ai-parity.md §5 row 8)

Built by a Sonnet builder, its own commit on its branch. Two `ASK_ACTIONS`
entries, src/ask/tools.js, both `song: false`, over the File menu's /
Settings sheet's own functions — never a parallel path, no native dialogs
(a name collision that would otherwise pop `appConfirm()` is checked
first, so the action errors instead of waiting on a tap that can't come).
`song_file` {action, title?, folder?, label?}: `new` chains
`createComposition` + `saveSongAs` (the real ＋ New song then first Save
Version, one call); `save_version` mirrors `saveVersion`'s three gates
with real messages, then `saveDraft`+`pushVersion`+`filesMirror`;
`versions` lists `readVersions` newest-first; `save_as` is
`forkCurrentSong` verbatim — **works on anything open, captures included**
(checked directly: neither it nor the rename handlers ever gate on
isComposition()/editableSong(), contrary to this row's own "your songs"
paraphrase); `rename` mirrors the File menu's uncommitted-draft vs
saved/repo branches exactly (`renameImportDraft` / `renameRepoTitle` +
an in-memory `S.CATALOG` patch); `share_link` is `shareLinkFor`, gated on
`catalogHas` (stricter than the real Share-link sheet's own `/^albums\//`
test — a local-only song answers plainly instead of a dead link).
`set_pref` {name, value}: album_order/octave_numbers/debug_log/
chip_stream/text_size, each through the real setter or `settingsPersist`;
**Learning mode is checked by name before the whitelist lookup**, not just
absent from the list — a model guessing a learning-flavored name gets the
real reason.
Measured: menu 3,115 chars (~842 tokens, 27 actions) before this batch →
3,325 (~899, 29 actions) after. Tests: tests/night-roll.test.mjs
"song_file new/save_version/versions/save_as/rename/share_link/unknown: …"
(the repo-rename branch stubs `renameRepoTitle`/`initCatalog`, same
pattern an existing publish_song test uses — never real network),
"set_pref: …", one through `act` covering both. Two pre-existing
batch-1/3 tests pinning the general chat's exact action list needed
updating (expected — two more `song: false` actions joined it). **Main
session, at merge:** browser-verify Help → AI's rows and one call of each
("new song called Night Rain"; "save a version called before drums";
"turn the debug log on") before pushing.

## AI parity batch 7 — set_track, add_track, delete_track, keep_that, album — BUILT 2026-10-05, MERGED ed8e1900 (docs/ai-parity.md §5 row 7)

Built by a Sonnet builder, its own commit on its branch. Five `ASK_ACTIONS`
entries, src/ask/tools.js, over the mixer/voice-menu/trackbar/album-strip's
own functions — never a parallel path, never localStorage. `set_track`
{track, mute?, solo?, hide?, volume?, pan?, voice?, color?, name?, octave?}
lands every field through ONE `saveTrackDir` call (the same "track:"
annotation the UI writes; voice matched against `VOICES`, audio/voices.js
— game:/sf2: library voices are out of reach, same scope cut as the
Drummer's `follow` list), `name` through `renameTrack` (pushes no undo of
its own today — noted, not fixed), `octave` through `transposeTrack`; a
call touching both the trackdir fields and octave folds its two undo
entries into one (`askFoldUndo`, the same shape `undoTrackAdd` uses).
`add_track`/`delete_track` are the ＋ chip's/voice menu's own inline bodies
(no standalone function existed for either), **compositions only**
(`isComposition()`, stricter than `set_track`'s `editableSong()`);
`delete_track` refuses the song's last track. `keep_that` is `captureKeep`
(input/record.js) targeting `S.selTrack`. `album` is `albumStart`/
`albumNext`/`albumPrev`/`albumLeave` (session/album.js); `next`/`prev` read
the running album's `idx` synchronously even though the call itself isn't
awaited; album/song name matching is askSongMatches' own "exact match wins
outright" rule.
Measured: menu 2,680 chars (~724 tokens, 22 actions) before this batch →
3,115 (~842, 27 actions) after. Tests: tests/night-roll.test.mjs
"set_track: …" (×3), "add_track / delete_track: …" (×2), "keep_that: …",
"album: …", and one through `act` covering all five. **Main session, at
merge:** browser-verify Help → AI's rows and one call of each ("mute the
noise channel"; "add a track called pad"; "keep that on pulse 1"; "play
the FF1 album") before pushing.

## AI parity batches 4–5 — bassist, edit_notes — BUILT 2026-10-05, MERGED 592fd2ea, 6d721f86 (docs/ai-parity.md §5)

Built by a Sonnet builder, two separate commits on its branch. Batch 4:
`bassist` (`askBassist`, src/ask/tools.js) over `bsGenerate`/`applyTake`
(src/gen/bassist.js), the drummer tool's shape — bar range or section
label, track by name/"new"/omitted (the sheet's own default), one undo
(track creation folded in via `undoTrackAdd` when it makes one), Learning
mode never names a chord/key it read or inferred. Batch 5: `edit_notes`
(`askEditNotes`) — delete/quantize/velocity/split/join/divide/dedupe over
bars/section + named tracks, via a new `askSelectRange` helper (bars+tracks
→ `S.multiSel`) and the SAME src/model/selection.js functions the Edit
menu calls; `removeDuplicateNotes` grew an optional range+track `scope`,
and `setSelectionVelocity` is new (both thin wrappers, no reimplemented
undo). Batch 6 (Fable, 2026-10-05, its own worktree branch): `transpose`
(semitones/octaves via `nudgeSelection`, `scale_steps` via `diatonicShift`
— the DECLARED key only, else "no key declared" and nothing changed),
`move` (bars/beats, `nudgeSelection`), `copy` (`at_bar`/`at_beat`/`to_track`/
shift, `labels: true` for the annotations over the bars — `copySelection` +
`pasteClipboard`, Paste to…'s own) and `to_track` (`moveSelectionToTrack`);
`diatonicShift` takes any step count, `copySelection` an optional time span
in place of the lasso box; `askSelectRange` clears `S.lassoAnno` (a leftover
box could have made a batch-5 delete take annotations along).
Measured: menu 2,487 chars (~672 tokens, 21 actions) after batch 4, 2,600
(~703, 22 actions) after batch 5, 2,680 (~724, still 22 actions — the op
list rides on the index line) after batch 6. Tests: tests/night-roll.test.mjs
"bassist: …" / "edit_notes: …" (14 tests — range/section, undo exactness,
capture refusal, unknown-track error, the Learning-mode chord/key sweep,
through `act`) + "edit_notes transpose/move/copy/to_track/batch 6: …" (8
tests). **Main session, at merge:** browser-verify Help → AI's rows and one
call of each ("bass line for bars 1 to 16, busy 2, follow the drums";
"delete the notes on pulse 1 in bars 5 and 6"; "move bars 9 to 12 on pulse
2 up an octave"; "copy the pulse 1 line in bar 3 to pulse 2, an octave
down") before pushing.

## AI parity batch 1 — the `act` tool — BUILT 2026-10-05, MERGED a48e46ca (docs/ai-parity.md §5; Josh #435, #443, #449, #451)

Built by a Fable builder on branch `worktree-agent-ae7c4048101970432`:
src/ask/actions.js (the registry, 7 actions: go_to, play, stop, select,
undo, drummer, help), the one `act` tool appended by `askToolsNow`, help
on demand, the spec in every rejection, lists that stop at the first
failure, quiet results that end the exchange, seven tolerances for local
models, `runActions` callable with no model, Help → AI → **AI commands**
generated from the registry (`node tools/build_ask_help.mjs`), the
standalone drummer tool folded in (its schema, prompt sentence and
song-only line removed). The convention is NIGHT-ROLL.md "act — the
action registry". Measured: act 325 tokens for 7 actions; menu 3,276
(was 3,321 with the standalone drummer).
**Main session, at merge:** (1) the library change (`{final}`,
claude-bridge commit `dfef7e7`, local only) needs a tag (v0.7.0) and
`node tools/ai-sync.mjs --ref v0.7.0` — the branch vendored it with
`--from`, so vendor/ai/VERSION reads "dirty" and tests/modules.test.mjs's
`ai-sync --check` case fails by design until then; (2) CLAUDE.md shipping
step 5 still says "its Ask tool in src/ask/tools.js" — it should read "an
action in src/ask/actions.js's registry (the `act` tool), then `node
tools/build_ask_help.mjs && node tools/build_help.mjs`" (the builder left
CLAUDE.md alone); (3) browser-verify Help → AI's new rows and one quiet
call ("go to bar 13 and play") on the bridge before pushing. Next: batch
2 (`open_song`, §4), then batch 3 (fold the 12 tools in — the menu drops
to ~400 tokens).

## Ask tool for the Drummer — SHIPPED 2026-10-05 (from Josh, via Ask on ambush; docs/plans/2026-10-05-ask-drummer-tool.md)

Josh wants to SPEAK drum requests to Ask and have Ask run the real Drummer
("rerun the A part with slightly less energy settings than the maximum I
used for the entire thing"; "redo the intro, probably to match pulse one
and pulse two rather than following the triangle"). Built: the `drummer`
Ask tool (`askDrummer`, src/ask/tools.js) — bars or a section label,
energy (or busy/hard apart), fills, feel, parts, follow = chosen tracks /
chords / off, optional seed — one `drGenerate` call, one undo, own
editable songs only, refuses locked/capture songs; the generator gained
`followTis` (a SET of followed tracks, merged by onset; absent = the old
path byte for byte). Help (AI entry), HELP.md, NIGHT-ROLL.md ✦ Ask tools.
Nothing touched on ambush. His two requests, as Ask would call them:
`drummer({section: "A", energy: 4})` (one notch under the 5 he used) and
`drummer({section: "Intro", follow: ["pulse1", "pulse2"]})`.
Folded the same day (Josh #449, the schema cost ~350 tokens a message):
`drummer` is now an action of the `act` tool (src/ask/actions.js) calling
the same askDrummer — see the AI parity batch 1 entry above.

## Drummer fills + ghosts — BUILT 2026-10-05 on a worktree branch, awaiting Josh's ear (Terminal #139–141; docs/plans/2026-10-05-drum-generation-review.md §6)

B1–B7 built as specified: golden tests freeze run/negative/flam (B1, its
own commit, first); tomdrop → tomdescent on 16ths (B2); threes, accel
(replaces buildup), stabs (B3); drPickFill weights + no repeat (B4);
phrase fills on 8th/4th bars + pickup/tomlick (B5); ghost notes (B7);
the 4-bar groove cycle (B6) is its OWN commit so it reverts alone.
Ear-test (Josh, scratch song or an FF1 copy): fills 2, 3, 5 on a 16-bar
section — (a) the run still sounds like the run, (b) bar 8 gets a small
lift, (c) tom fills land cleanly, (d) the groove sits in one place
(B6), (e) ghosts at busy 4 add motion without mud.

Queued, NOT definite wins — ask Josh first (review §4 "Later"):
- L1 `follow` off: a ranked kick table instead of "kick on 1 only"
  (busy 1: 1; 2: 1+3; 3: +"and of 3"; 4: +"and of 2"; 5: +"and of 4") —
  changes what "off" means.
- L2 Open hat on the "and" of 4 in the variation bar.
- L3 Swing (8th/16th, one 3-step chip) — an earlier advisor held it back
  for chip music.
- L4 Phrase-fill crash option ("crash every 8 bars") — Logic does this at
  high Fills.
- L5 Real-16th versions of run for 6/8 — only with Josh's ear; run is his.

## Tailscale drops on the iPad — PARKED 2026-10-05 (Terminal #120–121; Josh: "maybe we'll deal with it later if it keeps happening I'll bring it back up")

The iPad lost Tailscale about 3 times in one hour. The Mac side checked fine:
it never sleeps, and the iPad was connected direct over LAN at the time, so
iOS is killing the VPN. Advice sent (bridge #392):

- Tailscale app → VPN On Demand on.
- iOS VPN settings → Tailscale → Connect On Demand on.
- Low Power Mode off.
- Admin console: disable key expiry on ipad166 and the Mac.

Other iOS VPNs (ZeroTier etc.) get killed the same way. If the drops keep
happening, the real alternative is a Cloudflare Tunnel: no VPN on the iPad,
the bridge sits behind a Cloudflare Access login. Bigger setup — only when
Josh brings it back up.

## Publish window tweaks — DONE 2026-10-04 (Terminal #111; Josh: "Don't
want chat to show up in the count of the songs that need to be
published… the main publish window is actually potentially useful to be
docked" — docs/plans/2026-10-04-publish-window.md, Fable review +
build on a worktree branch, not merged/pushed). Publish (N) counts
songs only (`pendingSongs`: dirty draft or unsynced notes); chats —
general, terminal, and a song whose only pending item is chat — are
`pendingChats`, shown in a Chats section under the songs, folded by
default (device-local pref `ff1roll-pubchats-open`), each with Publish
chat and a Publish chats (M) button; Publish all = songs only (its
title says so). The Publish window (#syncsheet) docks like AI/Notes and
stays open when a publish starts from it docked; the publish job dialog
(#pubjobsheet) no longer docks (a saved dock for it is purged at boot).
Help (files tab Publish entry, Dock, Publish dialog), HELP.md, drift
keywords, NIGHT-ROLL.md ("Publish window: songs vs chats"), boot-order
snapshot, docking.spec WINDOWS. To eyeball: dock the Publish window
left/right/bottom and at phone width (no Dock button), the folded Chats
row and its open state, a song row's Publish popup with no Dock button.
Addendum (Terminal #112, "one motion for one song", built 2026-10-04 on
the same branch; plan's "Review (Fable) — addendum", D6–D9): a song
row's Publish keeps the Publish window under the job dialog; done, the
dialog closes itself and takes a floating window with it ("Published
‹song› ✓" on the status line) — a docked window stays; failed, both stay
with the error and a Retry in the dialog that re-runs just that song
(jobs keep their `keys`). Publish all / Publish chats unchanged. ⇪
Publish song's composition branch now closes the floating window too.
To eyeball: a one-song Publish floating and docked, a failing one
(remove the token) and its Retry.

## Theory FACTS toolkit — BUILT 2026-10-04, not wired in (Josh: "make sure they're tested… just tell me where it would be integrated")

`src/theory/facts/*.js` + `tools/theory.mjs` + tests/theory.test.mjs
(docs/theory-toolkit.md). Pattern finder (any transposition, across a
library), form/repeats/sequences, melody, rhythm (+ harmonic rhythm from
HIS chord bands), bass, voice-leading facts — facts only, Learning-mode
nets in the tests. The CLI is live for sessions now.

- QUEUED (Josh's call): wire the six ✦ Ask tools (find_pattern, form_facts,
  melody_facts, rhythm_facts, bass_facts, voice_facts) — docs/theory-toolkit.md
  §3.1 names the exact lines in src/ask/tools.js + context.js and the
  tests; §3.0 is the three-line `factsDocFromState()` adapter. Help-sheet
  entry + drift keyword + HELP.md at that point, not before.
- Later, on demand only: pattern hits highlighted on the roll, a form
  strip lane, a Facts… sheet (§3.3).
- The VERDICT half — `src/theory/harmony/*.js` + `tools/harmony.mjs` +
  tests/theory-harmony.test.mjs (docs/theory-harmony.md): roman numerals,
  cadences, non-chord tones, modulations, chromatic chords, read ONLY
  from his `key:` + chord bands. Normal-only by design; not wired; the
  five Ask tools + the `analysisAvailable()` gate are specified in the
  doc and ship together or not at all. In a session with Josh the CLI
  runs only when he asks for that reading.
- Reviewed 2026-10-04 (docs/reviews/2026-10-04-theory-toolkit-review.md):
  merged on branch `theory-review`, bugs fixed, tests added — ready to
  merge to main.


## Help text out of index.html — DONE 2026-10-04 (Josh: "Sure, move the
help text out." — docs/plans/2026-10-04-help-out.md, Fable review +
build). The eight help sections (110 KB, half of index.html) moved
verbatim to help/help.html; index.html keeps the frame (#helptabs, the
Full-manual link) and a #helpbody slot that src/ui/notes.js fills on
first open (openHelp → ensureHelpLoaded: fetch once, "Loading help…"
until it lands, a one-line HELP.md link on failure, retried next open).
sw.js precaches it and routes help/ network-first (nr-v34); package.mjs
ships it; build_help.mjs reads it + the tab labels; the FEATURES drift
guard reads helpSource(). Built on a worktree branch (not merged/pushed).
To eyeball: each Help tab, the saved tab reopening, an airplane-mode
reopen on the iPad after one online launch.

## On-screen keyboard — DONE 2026-10-04 (docs/daw-inventory.md §1a, the
shortlist's first item). Real-piano look, fixed 44 px keys over the whole
88-key piano with a scroll, Play/Scroll switch, two-finger scroll in either
mode, ‹ C3 – E5 › octave buttons, 🔒 lock, Sustain, edge chevrons for lit
keys off-screen. See NIGHT-ROLL.md "On-screen keyboard". Built on a
worktree branch (not yet merged/pushed). Decisions taken without asking:
no auto-follow during playback (chevrons instead); the scroll pref
persists per device and does NOT re-home on song load once set (home only
until the first scroll); Sustain also rings the guitar's taps; a chord that
turns into a two-finger scroll lets go of its notes. To eyeball on the
iPad: the black-key offsets, the bar at phone width (wraps under 560 px),
two-finger scroll vs chord feel. Remaining from §1a: Logic's Scale mode
(gated on a declared key — Learning rules), Sustain as a hold button.

## Quiz page — DONE 2026-10-04 (docs/plans/2026-10-04-quiz.md, Fable-
reviewed; Josh: "build some quiz stuff too. Just keep it isolated"). A
standalone `quiz/` at the repo root, NOT linked from the app, not in the
iPad package: the quizzes.md bank one question at a time (Got it / Shaky /
Missed, five-box Leitner, the file's marks read never written, no answers
anywhere — a logged "(Answered …)" note is behind a tap after the grade)
plus generated drills (interval by ear / staff / keys, chord quality, scale
degree, key signatures, spelling in a key — generic, never a song; a miss
reveals nothing). Open at `/quiz/`. Shipped WITH the sw.js bypass (U3,
nr-v35): a navigation to quiz/ or privacy.html would have overwritten the
cached app shell. Where it WOULD be integrated (file + function) is in
docs/quiz.md — View ▾ → Tools → Quiz, a help-sheet entry, an AI "quiz me"
hook; none wired until Josh says so. Branch: a worktree branch (not yet
merged/pushed); one commit per unit U1–U4. To eyeball in the real browser
(main session, per the plan): console clean at 375 px and 1024 px, one
bank question, ▶ Hear it sounds after a tap, the staff drill draws; after
U3 the app still opens offline. Decisions taken without asking: the
starting box comes from the file's mark (`[x]` → 2, `[~]` → 1, else 0);
drills never reveal the answer (choices dim, keep going); the enharmonic
twin is a distractor in the spelling drill and is not accepted; progress
is device-local only (syncing it is the "Quiz platform" entry below,
awaiting his ruling).

## Playhead strip — DONE 2026-10-03 (Josh: "if I could click that spot
under the ruler I wouldn't have that problem"). A thin band under the
ruler, right above the notes, in Roll/Tracks/Score: tap moves the cursor,
drag scrubs, neither ever touches rangeSel (the ruler above it still
parks/re-arms a cycle exactly as before). See NIGHT-ROLL.md "Playhead
strip (2026-10-03)" for the RULER_H/STRIP_Y plumbing. Branch:
worktree-agent-ae6a59166855402f4 (not yet merged/pushed to main — built on
a worktree per the task that spawned it). Tests: 4 new cases in
tests/gestures.test.mjs; night-roll.test.mjs 420/420 (1 pre-existing
skip); test:e2e:smoke 8/8 (one existing spec updated — listener mode's
"no bands" invariant moved from RULER_H===BASE_RULER_H to
STRIP_Y===BASE_RULER_H, since RULER_H now always includes the strip).

## FOR JOSH — WEEKEND TO-DO (written 2026-10-01; only things only he can do)
1. Redirect for the bare address: in the Mac's Claude Code terminal, `!` as the
   FIRST character: `! gh repo create Night-Roll-App/night-roll-app.github.io --public --source ~/.claude/jobs/c9506483/tmp/redirect --push`
2. App Store / TestFlight (see APP STORE below): (a) TestFlight → internal
   testers → install from the TestFlight app; (b) App Store Connect privacy
   labels (no data collected) + the listing text from docs/app-store-listing.md;
   (c) approve or redo the screenshots in ~/Desktop/nightroll-screenshots/;
   (d) with the iPad's silent/bell switch on, play a song — does it still play?
   (Build 3 upload is mine once you've done (a).)
3. Listening checks: FFX "Aeon Battle" plays without crashing; tapped SNES/NES/
   Game Boy notes sound like the game; FF4 "Main Theme (Ocean)" has no stray hat.
4. PS2 (unparked 2026-10-01): FFX Challenge — mute ch 30 + ch 31 and compare to
   the game recording (decides the no-instrument rule).
   Q1 FFX pitches — facts found 2026-10-01: the published files predate the WD
   key-range fix (67672709, the one that fixed the battle themes' instruments);
   the fresh capture is grounded in each sample's own root key. Listen against the
   game recording: Ominous "ch 11" from bar 17 (published is an OCTAVE off — easiest);
   Hurry!! "ch 9" first notes; Welcoming of Maester Mika "ch 8"/"ch 9" at bar 5;
   Blitz Off "ch 16"/"ch 18" at bar 12. If the published is wrong → re-capture those 4.
5. Optional: Settings → Other → Chip stream "on", play Challenge — full quality?
   Any ticks at the joins? ("auto" now exists too — 2026-10-01, streams a
   song only where the whole render would've had to downgrade or refuse, so
   Challenge is the one case worth A/B-ing "auto" against "on"/"off".)

## 2026-10-07 LOUDNESS SHIPPED (8259613f) — store the measurements next
Each song measures itself on first play (device cache) until album.json carries it. Storing: `node tools/measure-loudness.mjs --apply --album <console>/<slug>`, one album per push — renders every song, so run it while Josh isn't using the Mac (CPU). Josh's ear check owed: FF1 Battle, FF6 Terra, Cry of the Planet, SM64 Slider at 100%, console vs Hear the MIDI.

## 2026-10-07 MIDI should sound closer to Chip (Josh #217: "the chip sounds good the midi does not sound great… not that important… as long as the chip works… but having the midi sound good would be ideal")
First heard on DKR Title Theme now that the Chip | MIDI switch exists. Gap closers, in order: N64 capture v2 (shapes, vibrato, CC91, programs — audit-2 build list), then default the MIDI's tracks to the game's own instrument samples ("game:" voices) where a rip's bank is available, falling back to synth voices.

## 2026-10-09 CI webkit flake — FIXED (0a0d418), two leads left
12 of 30 tests runs failed (webkit editor specs, 10 on "double-tap a band"): taps measured before the track-chip row landed and pushed the roll down 58 px (canvas top 110 -> 168). settleLayout (tests/e2e/helpers.mjs) waits it out; 4/4 runs green after. QUEUED: (1) is that 58 px jump visible to Josh on a song open (the roll moving under his finger)? If so, reserve the chip row's height up front. CHECKED 2026-10-09 in Brave at desktop width (2086 px): no layout shift on a song open (PerformanceObserver layout-shift: none; canvas top 110 throughout) — the chips sit beside the transport there. The CI jump is the narrow (1194 px) layout where the chip row wraps below; not measured at iPad width yet (resizing Josh's real Brave window didn't take). Low priority unless he notices it. (2) One retry hit the boot watchdog panel (boot > 10 s on CI webkit) — watch for a repeat before acting.

## 2026-10-09 iPad album play: Next stopped everything (Josh, Terminal #304/#305) — NOT REPRODUCED
FF7 album play on the iPad, after the stream fixes (13d567f build): Next during play stopped playback without advancing ("couldn't open Oppressed People — Fetch is aborted"), the next Next opened Parochial Town but it "didn't work properly" (stuck on "rendering the console's voice…"); an app restart fixed it. No app code aborts a song fetch (no AbortController in song/chip/album paths), so the abort came from WKWebView itself — memory pressure is the first suspect (long streamed PS1 songs back to back; cf. 301d05d4's SNES stall). Next time: capture the debug log (Settings → Debug log) before restarting, and note which songs played before it. Then measure stream-session memory across song changes (worker + chip.stream.cache freed?).
2nd report (#314, build 065f061): right after an app restart, album Next to "Sending a Dream into the Universe" played synth all song. Not reproduced in Brave (?chipstream=on, album Next: 98 chunk starts, 0 synth). Lead (unverified): play() gives up waiting for the console render after 25 s (transport.js "console render still running after 25 s … the chip joins at the next ▶") — in album play nobody presses ▶, so a slow cold start on the iPad stays synth for the whole song. If the debug log shows that line, the fix is to let a late render join the playing song instead of waiting for ▶.
3rd–5th reports (#316–#320, debug log on): Shinra Explodes — WHOLE render ("fits as-is", 70 MB, 9 tracks, "console voice ready") yet sounded like the MIDI; offline render of its rip is audible on all 9 tracks, and the Mac's album Next from Shinra Corporation plays 9 console tracks / 0 synth. Staff Roll (streamed: "whole render would refuse") — drums loud, the rest barely audible; after Back then Next it sounded different (fuller). So per-load and iPad-only, both whole and stream. 2b40d2c adds a "play check" debug line 6 s into each play (console tracks or stream sources/live/silent, synth notes so far) — read it from the next bad report before theorizing.
FOUND + FIXED (20eddbf, #322's play check: "stream, 0 chunk sources, live false; synth notes 126" after a 423 MB whole render): chip.stream was never cleared, so a song after a streamed one took the stream path and played on synth. chipPublish now drops it. Covers #314/#316/#322. Still open from this item: #304/#305 (Next stalled, "Fetch is aborted") and #319/#321 (Staff Roll — itself streamed — quiet/missing instruments on one load) — watch the play check for them.

## 2026-10-09 Hear the MIDI: PS1 percussion plays as pitched notes (Josh, Terminal #306) — QUEUED, needs a plan
RE-CAPTURED with the marker (2026-10-09): FF7 (c5c6785), Parasite Eve (8a4202e), SaGa Frontier (c3157e8) — drum-only diffs, safety scan clean. §13 BUILT + APPLIED (21790cc; FF8 98dd9ac, FF9 1d0d065, Chrono Cross 92f4637): console render byte-identical (n.table); drum-only songs replaced in place; melodic drum-table banks → "(re-capture)" copies: FF8 Choir Chant, FF9 Qu's Marsh, Garnet's Song 1, Song of Memories — JOSH TO LISTEN (Hear the MIDI) and say which copy to keep. The fold uses a tritone (not ±12): Choir Chant 63/65 fold to 51/53 — check by ear. FOLLOW-UPS: (1) Chrono Cross driver reads all-zero drum-table entries as instrument 0 at key 0, but our render plays the channel program at the written key (Time of the Dreamwatch keys 80–94, 31 notes) — a console-voice mismatch to fix in spu-render/akao; (2) the bank rule for the PS2 VAB/HD path (Dark Cloud, still held); (3) FFX re-capture is a separate decision (pre-v2 files). §13 REWORK WRITTEN (advisor): channels sharing a drum-table instrument form a 'bank'; ≥6 instruments, all samples with a measured root and harmonicity ≥ 0.8 → melodic (pitch = the sample's measured root × the render's ratio); else kit. Needs a separate n.table flag so the console render is byte-identical. Unblocks FF8/FF9/Chrono Cross (Dark Cloud after the PS2 path). Q38/Q39. CENSUS DONE (d9d60fd, docs/plans/2026-10-09-percussion-census.md): every false positive is AKAO DRUM MODE used as a multi-sample melodic instrument, not the one-pitch rule — plan §4 needs rework (§12). HELD: Chrono Cross, FF8, FF9, Dark Cloud — the scan found kit-marked tracks that look melodic (FF8 Choir Chant: 16 slots on white keys 36–62 — not a scale: each slot is its own choir recording, all at the drum table's key 53 (corrected by the §13 advisor); Chrono Cross Time of the Dreamwatch keys 60–94; FF9 Qu's Marsh ×4 and Hunter's Chance; Dark Cloud 20 tracks >6 keys). Today those play as melodic because the writer moved them off ch 10; re-capturing would put a choir on drums — the detector (fix 2, plan §4) must come first. HELD: FFX — its files predate PS2 capture v2, so a re-capture also brings levels/programs/reverb and 14 MOVED songs (annotated → copies); a separate decision. Chrono Cross drowning-valley: no import row matched (capture gap, look later).
FIX 1 SHIPPED (kit:1 marker, 2026-10-09): both writers keep a marked kit track on ch 10; parse, the seven track maps (+ query-lib's loadSong, an eighth) carry it; psx makeMidi marks every kit group. Real-rip check: Racing Chocobos' five drum tracks capture as kit on ch 10 and survive the app's writeMidi. The PUBLISHED .mid files are unchanged until a re-capture — waiting on Q25 (then `recapture --console ps1` dry run, FF7 first).
ADJACENT (advisor review): a foreign GM .mid whose drum track isn't named drum/kit loses channel 10 on its first save (hub → draft → writeMidi) and plays pitched after a reload. Option: non-trust parses set tr.kit when every note is on ch 9. QUEUED after fix 1.
PLAN WRITTEN: docs/plans/2026-10-09-percussion-detection.md — root cause is the WRITER, not detection: PS1/PS2 captures already put kit groups on ch 10; writeMidi/writeSongMidi keep ch 10 only for tracks NAMED kit/drum (since ed929059), so "ch 8 prog 7" kits were moved off it (2c49891a, the withdrawn re-capture, still had them on ch 10). Fix 1: a `kit` text-meta marker. Next: advisor review, then Josh rules on Q-A…Q-E (§7), then build.
SYSTEM-WIDE (Josh's guess, #307 — scan 2026-10-09, every album .mid): songs with any notes on MIDI channel 10 — PS1 16/471, PS2 2/151, SNES 2/876, vs NES 279/492, Game Boy 178/347, N64 531/957. Songs with a 1–2-key track (≥8 notes) off channel 10 — PS1 317 (1,349 tracks), SNES 409 (742), N64 338 (614), PS2 92 (318). A one-key track isn't always percussion (pedal tones, ostinato bass), so the plan needs a real detector from the capture's own data, not key counts.
FF7 "Racing Chocobos ~ Place Your Bets!": in Hear the MIDI the drums sound like bass notes; the console voice is right. Not a capture-v2 regression: the pre-v2 .mid (f97d1c60^) is identical in notes and channels. AKAO plays each drum sample as its own instrument channel with one key (ch 8 key 38, ch 9 key 36, ch 10 keys 42–51, ch 11 key 41, ch 12 key 46), never on MIDI channel 10, so the synth plays them as pitched notes (key 36 = a low C). The program changes v2 added (ch 1–7) don't matter here: parse.js stores them and never picks a voice from them. Plan needed (capture-wide, every PS1 album's .mid): mark one-key percussion channels as kit tracks from the capture's own data (notes.mjs already guesses GM voices per program:key — n.gm), with re-capture copies where songs are annotated. Plan → advisor review → build.

## 2026-10-09 Keep songs on the iPad (Josh, Terminal #308) — BUILT (device copies in readData; Josh to try on the iPad)
Rips are already kept (IndexedDB after first fetch, src/audio/chip.js idbNsfPut). The .mid files: the web's service worker warms every catalog song, but the iPad app (capacitor://, WKWebView) most likely has no service worker, so each open fetches from the network — VERIFY on the device first (navigator.serviceWorker in the app). Sizes are small (a game's rips ≈ 1 MB; FF7 ≈ 0.7 MB). Options: bundle albums/** into the app at build time (build-ipad.sh), or cache each .mid in IndexedDB on first open with a background revalidate. The real Play delay is the console render (300–700 MB of audio per song — not cacheable at that size).
Josh's design (#309): play the kept copy at once, and check GitHub for a newer version — at open/Play or ahead of time — so re-captures and published annotation edits still arrive. Cheap check: albums/manifest.json (or a per-album hash) compared to what's kept; fetch only songs that changed.

## 2026-10-09 Coach commentary on Josh's annotations (Josh's idea) — DESIGN IN PROGRESS
Josh has a composition coach lined up: he annotates/analyzes a song, gives it to her, and she comments on specific annotations ("if I have a chord wrong, she can go in and comment on it"), maybe adding her own text annotations. DESIGN WRITTEN: docs/plans/2026-10-09-coach-commentary.md (c5c6785) — waiting on Q30–Q36.

## 2026-10-09 Plugins (AUv3) and a native app (Josh, Terminal #337/#338) — DESIGN WRITTEN
docs/plans/2026-10-09-plugins-and-native.md (advisor, unsteered). Recommends hosting AUv3s inside today's iPad app via a Swift plugin; a ~1-week spike first (one AUv3 plays one track of a scratch/FF1 song; the test is whether it stays in time with the rest, by ear). A full native rewrite later only if measured WebView pain justifies it (6–12+ months, everything built twice). VST: impossible on iPad; Mac-only via JUCE. Questions: Q37 (the doc's 8 questions).

## 2026-10-10 Note movement — review against DAWs (Josh, Terminal #352/#353/#359) — PLAN WRITTEN (docs/plans/2026-10-10-note-movement.md), waiting on Q40–Q45
"I really hate our movement ... we need to review how the other DAWs do it. Something feels wrong." Quick fix shipped (triplet moves/resizes in 16th-triplet steps; a T switched off by hand stays off). Still to do: an advisor review of moving/resizing notes vs Logic / GarageBand / FL (snap to grid vs relative moves, a modifier or second finger for no-snap fine moves, how the grid follows a selection), then a plan.

## QUESTIONS FOR JOSH — the one list (numbered; answered ones move to DONE)
Q47–Q53. **Drums (2026-11-30, #1295–#1299)** — plan docs/plans/2026-11-30-drum-generation.md; phase 1 (Next/Back/Keep audition bar + "Around my part") is being built with these defaults; say if you want different:
  Q47 (D1) each Next restarts playback at the start of the looping range (default) — or swap mid-loop?
  Q48 (D2) added flams/drags go on a separate snare key (40) so you can see and remove them (default)?
  Q49 (D3) "Around my part" adds kick + cymbals + accents + flams by default; hi-hats and varied endings off?
  Q50 (D4) the old random March gets replaced by hand-written march cadences in phase 2 (default), not kept?
  Q51 (D5) remember the last 16 takes; starred ones kept forever?
  Q52 (D6) iPad first, web in the same pass?
  Q53 (D7) the Next/Back/Keep strip floats over the roll so you can watch the notes?
  Also: free local models (LM Studio) — try a one-session test (3 local models vs Claude, you listen to 5 takes each) before building anything for them? Default: yes, after phase 2.
BUG (2026-11-30, #1316/#1317): a stale approval card (its asker — a finished subagent's chrome javascript_tool, "Classifier unavailable" — was gone) showed "Could not reach the Mac to send that" on Allow, and Leave it did nothing; it stayed until timeout/relaunch. Fix in claude-bridge + app: answering a card whose asker is gone closes it ("already finished"), and the bridge expires a subagent's cards when that agent ends.
Q59. ANSWERED #1352: **Music straight from ROMs** (docs/plans/2026-12-01-music-from-roms.md) — yes for N64, PS1, PS2; no for NES/GB/SNES/Genesis. Queued: N64 build plan → Fable review → build on a branch, then PS1, PS2.
Q58. (Still open 2026-12-01 05:36: one launch worked at 04:35, then the crash came back three times.) **iOS simulator audio crash (blocks every native screenshot/app test since 2026-11-30 10:56)** — the Mac's audio server looks stale (up since 11-28; server says IO started, the simulator's audio client never hears back). Not BlackHole (default device is the Scarlett), not app code. Fix needs you at the Mac: run `sudo killall coreaudiod` (Mac audio, Zoom and superwhisper glitch for a few seconds) — or just reboot the Mac before the trip. Default: reboot when convenient; then I re-run the native UI tests + screenshots. (2026-12-04: still blocks — Night Roll iPad lock-screen Now Playing (bea2137, merged) has 16 unit + UI tests that never ran; master's own AudioResumeTests abort the same way, "RPC timeout. Apparently deadlocked", on iOS 27.2 and 26.5 sims. After the fix run NightRollNativeTests/NowPlayingTests and NowPlayingUITests.)
Q57. **Speech-to-text (#1320)** — plan docs/plans/2026-11-30-speech-to-text.md. Phase 1 BUILT 2026-11-30 (claude-bridge 60eebfe, web on main, rc-1.1 local; picked: a repeat must start with a capital, so his own mid-sentence repeats stay; app names live in each host, the library stays app-neutral; Fretworks/Tuner get the shared part on their next BridgeChat sync and their own names when they add dictationWords/dictationFixUps): stop repeated blocks, word list (Night Roll, GitHub, Fretworks, open song/album/track names), fix-up table ("get hub"→GitHub, "nitro"/"night role"→Night Roll), keep last words on Stop. Phase 2: Apple's new long-form engine (1.2). Defaults: no settings screen for the word list; auto-remove repeats of 8+ words; always rewrite "nitro"→Night Roll. Question: do you dictate with AirPods in? (default no; if yes, prefer the iPad's own mic — AirPods use a low-quality call mic).
Q56. **More song repos (#1302; idea from 2026-09-28 "SUBSCRIBE TO OTHER LIBRARIES", never built)** — add any number of other GitHub repos as read-only song sources, merged into Open and labelled by owner. Default: plan it with the song-switching work (one merged list makes this natural); your own songs + game-files repos stay where you write.
Q55. **Floating windows (#1300, "I don't really like our floating windows")** — Settings went full screen 2026-11-30. The rest (Help, Drummer, AI panel, Export, song picker…): for each, dock, full screen, or leave floating? Default: full screen on phone/iPad portrait, docked side panel on iPad landscape; I'll list every floating window with a screenshot first.
Q54. **Song switching (Local vs Published, #1299)** — plan docs/plans/2026-11-30-song-switching.md §Questions 1–8. Today: Local song → Published song in the same album = 6–7 taps; plan makes it 2 (one merged list), then a one-tap ⇄ previous-song button, recents at the top, search everywhere. Defaults: one list with no Local/Published sections; a row only says something when it isn't published here; ✕ kept with clearer wording; ⇄ left of the crumb; 5 recents; drop "Local ›/Published ›" from the crumb; native first, web right behind. Queued to build after the drum audition bar installs (both go to NR Native Dev). Phase 1 (one merged list, defaults 1–4 as written) BUILT 2026-11-30 on branches `song-switch` (night-roll-daw, pushed, not on main) and `song-switch` off rc-1.1 (night-roll-ipad, local) — held for his go (deploy hold #1332); then merge to main + install. Phases 2–3 next.
Q46. **DONE 2026-10-14 (default A, per docs/plans/2026-10-14-open-questions-defaults.md): "triangle (NES)" is in the voice menu's NES / waves family (voice id nesTri, a 32-step 16-level PeriodicWave); no default voice changed.** (Terminal #362/#365, "leave it, but it's pretty annoying") The synth triangle sounds weak on the iPad's speakers — measured: it matches the pulses in LUFS (−17.9 vs −17.5 at C2), so it's the small speaker not playing low bass, not the mix. Options: A. an NES-style 16-step triangle (adds the chip's soft buzz; carries on speakers); B. brighten low notes only; C. leave it. Low-risk try: add A as an extra voice ("triangle (NES)") in the voice menu, default unchanged, and he A/Bs by ear.
Q40–Q45. Note movement — docs/plans/2026-10-10-note-movement.md §6 Q1–Q6: a note between grid lines keeps its spot when slid? the grid gets finer as you zoom in? the note-length buttons still decide how far a drag moves? T switches on by itself when you grab a triplet? second finger down mid-drag = no grid? a straight up/down drag locks to pitch only?
Q38. (drum plan §13 Q-F) FF8 Choir Chant: 16 choir recordings the game plays from its drum table. Show each note at the pitch its recording actually sings (default — e.g. one at G3, the next at A3), or all 16 on one line, the way the game's table lists them?
Q39. (drum plan §13 Q-G) FF9 Hunter's Chance: one drum sound played at five pitches. Treat it as drums (default), or as a little tune?
   Q38/Q39 follow-up (2026-10-14 PS1 re-capture trace): the held FF8 choir-chant and FF9 garnet-s-song-1 / song-of-memories / qu-s-marsh re-captures are byte-identical to the -recapture copies already in the repo (10-09, the §13 bank rule); the question stays which copy he keeps. Listen points: Choir Chant track 1 bars 1, 5, 6, 7 (tritone folds of prog 64/68/69/70); Qu's Marsh tracks 12-19 bars 11-12, 19-20 (prog 29/30 folds) and ch 10 bars 21-28 (key 83). FF7 you-can-hear-the-cry-of-the-planet: NEVER apply — its stored loop 37.4>1.1 is his own edit (3838a5e7).
Q37. (Josh #340: owns Positive Grid BIAS FX — an AUv3 EFFECT; no instruments yet, open to free ones; the spike needs an instrument) Plugins + native app — docs/plans/2026-10-09-plugins-and-native.md, its questions section (8, plain words, an example each). Biggest: run the 1-week spike? which AUv3 instrument you own to test with? where a plugin's settings live (new song data — CLAUDE.md rule)?
Q30–Q36. **DONE 2026-10-14 (triage defaults, built; say if you want otherwise)** — option A, no GitHub account for her, her comments by message → ☰ Notes ▴ → Coach comments → Paste & import into `<song>.comments.json` (never .rollnotes), read-only ruler marks + list with her name and time, Ask reads them only on request (`coach_comments`). NIGHT-ROLL.md "Coach comments". Still open: replies, a share-page composer. Original question: Coach commentary — docs/plans/2026-10-09-coach-commentary.md §questions Q1–Q7 (does she get a GitHub account; is a comments file real song state; public comments OK; see where she looked before what she wrote; can she add her own notes; review links always in Learning mode; should Claude ever read her comments). Recommendation: option A (a review link, she sends comments back by message, one-tap import). Step 0 needs no code: send her today's 🔗 Share link.
  Hidden 2026-10-29 (#1068): Josh says not ready; flag COACH_ENABLED (web src/model/coach-comments.js, native CoachFeature.enabled). Code and stored comments kept.
Q25. ANSWERED yes (Josh, 2026-10-09: "go ahead and publish it") — FF7 re-captured c5c6785 (59 songs, drums on ch 10); other PS1/PS2 albums not yet. (drums in Hear the MIDI — docs/plans/2026-10-09-percussion-detection.md §7 Q-A) Fix the saved songs in place? Racing Chocobos' drums move to the drum channel; no note moves. A song with annotations is updated in place only if nothing else about it changed since 10/07; otherwise it gets a "(re-capture)" copy beside it. Default: yes.
Q26. (§7 Q-B) Drum sounds are guessed from rhythm: the sound on beats 2 and 4 becomes "snare", 1 and 3 "kick", the busiest "hi-hat". Console mode still plays the game's real sounds. Live since 9/27. Default: keep.
Q27. **PS1/PS2 DONE 2026-10-14 (default yes, Josh: decide and ship; code 5801f506, tools/pedal-tone.mjs); N64 PENDING — the notes-only 2 s rule was too loose (flagged 56 Banjo, 14 DK64, 7 GoldenEye, 3 JFG songs, none ear-checked), so it was reverted 2026-10-14; N64 needs sample facts (loop/root from the bank) before a pedal-tone guard.** A pedal tone = a program/instrument played at one pitch over 12+ notes whose notes are HELD (median 1 s+) on a looped sample or a one-shot with a clear root (clarity ≥ 0.9, harmonicity ≥ 0.8); short rooted one-shots stay kit (Saga Frontier tonal drums). SNES already excluded looped/rooted samples (pinned by a real-rip test; FF5 The Battle kits unchanged). Re-captured, one album per push (replaced in place, none annotated): Chrono Cross 2, FF7 7, FF8 1, Parasite Eve 1, Saga Frontier 24, Dark Cloud 1; FF9 and FFX unchanged. N64 (no samples to read: median 2 s rule) is committed in the code but NO N64 album re-captured: the dry-run flags 56 Banjo-Kazooie, 14 DK64, 7 GoldenEye, 3 Jet Force Gemini songs, unverified by ear (Diddy Kong Racing 0; Majora/OoT/SM64 not run) — Josh to say if that rule is too loose before any N64 apply. [original: (§7 Q-C) A part that plays one note many times on a smooth held sound (a pedal tone) is treated as a drum; the detector turns it back into a normal part. Default: yes.]
Q28. ANSWERED (#429): one per voice, final. (§7 Q-D) SNES sampled drums: one shared "drums" track, or one per voice ("voice5 kit")? Per voice keeps track numbers, so annotated songs aren't disturbed. Default: per voice.
Q29. ANSWERED (#429): GM keys, final. (§7 Q-E) SNES drum notes change to drum keys (a snare written "G#5" becomes drum key 38); annotated songs get a copy. Default: yes.
Q23. (LATER — Josh, 2026-10-09: "not right now", music first) Nocturno icon: which pose?
Q24. (LATER — same) Echo: does it appear anywhere yet?
Q21. DONE 2026-10-14 (77c8de8a rootFallback only fires when a capture is otherwise empty; EarthBound re-applied 1d5e3bac, Belch's Factory 20,340 → 6,611 notes; the 76ac3539 re-capture had broken the ruling). ANSWERED (Josh #224 — "how can we just guess a pitch if they're static"): NO — static stays out of the MIDI; only Giygas' Static (otherwise empty) gets its notes. The SPC rootFallback must be narrowed to that before any EarthBound re-capture. (empty-captures fix, 2026-10-07) EarthBound: 17 songs have a static/noise sample whose notes were always dropped silently (pitch estimate below MIDI 0). The fix brings them back at a guessed pitch (e.g. Belch's Factory 6,611 → 20,340 notes). Yes = they appear (17 songs get a "(re-capture)" copy beside the old); No = only Giygas' Static gets its 2 notes. Chip plays the static either way.
Q19. **DONE 2026-10-14 (default yes, Josh: decide and ship; fix 04201c0e, 18 NES albums re-captured one per push).** The capture never modelled the triangle's linear counter or length counter ($4008 reload + bit 7, $400B load), so a note ran to the next register write; tools/nsf/notes.mjs now ends it where the chip silences it (and a triangle with no $400B length load stays silent, as on the console). Notes applied (in place / new re-capture copy): FF1 0/1 (epilogue; overworld stamped only), FF2 1/0, Zelda 6/0, SMB3 27/0, MM2 14/0 (+boss-battle held, its -recapture copy updated), Castlevania 14/0, Contra 12/0, Kirby 42/0 (+fountain-of-dreams held likewise), DuckTales 3/0, TMNT2 19/0, Punch-Out 18/0, Ninja Gaiden 6/5, Ninja Gaiden II 4/4, Castlevania II 11/0, Shatterhand 12/0, Shadow of the Ninja 9/0, Tetris 6/0, Tetris (Nintendo) 6/0; FF3 unchanged. A copy appears where the last song-ending triangle note was shortened so the song lost bars (timeline changed, #436/#437). Many replaced songs also took older capture-v2 changes (pulse bends, cc70) because their published files predated v2. Rollnotes untouched. [original: (capture audit 2, 2026-10-07 — docs/plans/2026-10-07-capture-audit-2-and-glide.md) NES triangle notes run long (Zelda: 439 of 511). Shorten them to where the game stops them? Starts, pitches and bars don't move. Default: yes.]
Q20. **DONE 2026-10-14 (default yes, Josh: decide and ship; fix 0632b7c7, re-captured one album per push).** A phantom = a note opened by a PITCH move while its voice was fading out (GAIN decreasing, release, KOFF) and lasting under 10 ms: the driver preloads the next note's pitch, nothing was keyed (tools/spc/notes.mjs, PHANTOM_SEC). Short splits of a held voice and longer ones in a fade stay. Re-captured (replaced in place / new re-capture copy): FF4 10/2 (5e68ee3e), Mega Man X 10/24 (9880f931), Street Fighter II 14/20 (d35e9ae4); the other 10 SNES albums unchanged by the fix. Rollnotes untouched. [original:] (same) SNES phantom notes: ~8% of sampled SNES notes are ghosts the game never played, stacked on real notes (mostly Mega Man X, Street Fighter II). Remove them? Annotated songs keep the old version + a "(re-capture)" copy. Default: yes.
Q18. ANSWERED (Terminal #187): build the fix; top-bar volume hidden by default, toggle in View › Display. (Terminal #183/#184, 2026-10-07) Loudness — docs/plans/2026-10-07-console-loudness.md. Game sound is 13–22 dB under a normal soundtrack level (a fixed 0.22 master, no loudness step). Fix: each song gets one measured gain so 100% sounds right; synth and console match. Then the volume control:
    1. remove the top-bar button, keep the Mixer master (advisor's pick)  2. remove both  3. keep both
Q17. ANSWERED B (Terminal #179) — SHIPPED 2026-10-07 (LCD "4 | 2&", +NN% off-grid; one formatter posParts). (Terminal #175, 2026-10-07) Cursor position readout — docs/plans/2026-10-07-cursor-position-readout.md.
    Which way? At bar 4, the "&" of beat 2:
    A. DAW counter: "4 | 2 | 3" (a third cell for 16ths), "+33%" under it for triplets.
    B. Count it (advisor's pick): "4 | 2&", plus a small "+33%" only off the grid; every readout in the app uses the same words.
    C. Tap to switch: tap the beat cell to cycle "4 | 2&" → "4.2.3" → "0:07.500".
Q1. (ASK LATER — Josh, 2026-09-30) FFX by ear: 4 songs play at
    different pitches in a fresh capture (Blitz Off, Hurry, Ominous,
    Welcoming of Maester Mika). Published or fresh — which is right?
Q2. (ASK LATER) Archive move: make the archive token (resource owner
    joshcough, only the archive repo, Contents read+write) and say "go".
Q5. ANSWERED YES (2026-10-01) — waiting on Josh to run ONE command (the auto-mode
    permission classifier blocks me from creating a public repo). Files are ready in
    the job tmp dir (index.html + 404.html redirecting to /night-roll/):
    gh repo create Night-Roll-App/night-roll-app.github.io --public --source ~/.claude/jobs/c9506483/tmp/redirect --push
Q6. (found 2026-10-02, module-split step 0b) A real, pre-existing bug in
    convertAnchors() (meter-change handling for .rollnotes, src/app.js
    ~line 13996 — was index.html ~13996 before the split): `n.q2 || oldBpb`
    references `oldBpb`, which is never declared anywhere in the app. It
    throws ReferenceError the moment a note has a `b2`/`q2` loop-end pair
    AND `q2` is falsy (0) — reachable only from a specific rollnotes shape,
    so it may never have fired for any of your songs. Does this need a fix,
    and if so what should the fallback be (the old beats-per-bar? 1?), or is
    this a dead path worth deleting instead? tools/split/check.mjs's static
    scan (not a test, not an ear report) found it — not fixed as part of the
    split (a verbatim move must not touch app logic).

Q7. ANSWERED (Terminal #92: NES/SNES sound great) — step 7 shipped ba19c73. Was: Split step 7 (audio) is built but held for
    your NES/SNES sound check on the current iPad build. Can you do the
    check soon, or should I continue with the non-audio steps first?
Q8. ANSWERED (Terminal #93): Night-Roll-App/claude-bridge, private, rename later OK; scope = ALL AI (bridge, in-browser/cloud models, Ollama, LM Studio, the AI window). Was: The AI library's new repo: name and
    visibility? Default: Night-Roll-App/claude-bridge, private.
Q9. (ASK LATER — module split phase 2 steps 3/4/4b/4c, 2026-10-04) iPad
    ear check needed before these steps are considered fully verified.
    Step 4c moved the whole transport/voices/clips cluster — play/stop,
    the play gate, scheduleNote/previewNote, the sampled/game/SF2 preload,
    scheduleClip + the WSOLA apply side, the offline bounce — out of
    app.js (verbatim, no logic change, verbatim.mjs ✔ on every commit),
    so the list is docs/split-phase2-plan.md §3's step-4 list IN FULL, no
    longer narrowed: synth, SF2, game voice, NES + one streamed console,
    clip at 0.5×, note preview, album auto-advance, metronome. (iPad
    mute → revert first, per the known-good-engine rule.)
Q10. (ASK before deploying the Tetris repair, 2026-10-04) Game Boy › Tetris:
    the song published as "A-Type Music (version 1.1)" was the v1.0 A-Type
    (the rip's second .gbs was never captured — docs/investigations/
    2026-10-04-gb-tetris-korobeiniki.md). The repair moves that .mid to
    a-type-music-version-1-0 and puts the REAL v1.1 (Korobeiniki, from
    DMG-TRA-1.gbs) under a-type-music-version-1-1. The repo holds no
    annotations on it — but anything device-local on your iPad/Mac keyed
    to albums/game-boy/tetris/a-type-music-version-1-1.mid (recent list,
    local notes or edits) would attach to the new song. Did you write
    anything on it locally? If yes, say so and I move it with the file.
Q14. (Analysis sheet, plan §6.1 — shipped with a default) The sixteen prompts
    as written in the sheet (Form 3 / Harmony 5 / Melody 3 / Texture 3 /
    Summary 2), or fewer to start? The ids are stored in your files and
    stay; only the wording changes if you want it to. Example: "Phrase
    pairing — question and answer, or a changed ending" could just be
    "Phrase pairing".
Q15. DONE 2026-10-14 (decided by the triage default, "decide and ship") --
    "File under" chips built: a row under the text box of a note, chord,
    section or key (Sections / Phrases / Pairing / Chords / Numerals /
    Cadences / Bass / Tension / Degrees / Shape / Motifs; nothing lit unless
    tapped, tap again to clear). A filed note is listed under that prompt in
    the Analysis sheet and stays where it is on the roll; the sheet's + note
    on a located prompt opens the editor with its chip lit; unfiled bar notes
    wait in the "UNFILED BAR NOTES" fold; Ask add/edit_annotation take
    `topic`. Say if you want different chip wording or the song-note chips
    (queued (a) in the 2026-10-06 song-notes entry).
Q16. (Analysis sheet, plan §6.3 — shipped with a default) The one count the
    sheet shows unasked is "▸ N chord bands" (your own bands, same number
    ☰ All notes shows). Keep it, or hide every number except inside Check
    coverage? Example: Harmony → Key and chords → "key: …" then "▸ 16
    chord bands".

Q11. (AI parity, docs/ai-parity.md §6, 2026-10-05) Which tier for Ask's
    feature access? Minimal ≈470 tokens/round, Core ≈590, Full ≈780 (today's
    menu is ≈2,950). Advisor recommends Core. Default if no answer: Core.
Q12. A no-model fast path for "play"/"stop" (instant, no AI round), or keep
    every request going through the model? Default: no fast path for now.
Q13. **DONE 2026-10-14 (verified, no code change): the follow-on already sends itself.** open_song's `then:` is sent in the NEW song's chat as the user's words after the switch (src/ask/client.js askLanded); it becomes a tap-to-send chip only when the destination chat holds an unsent draft (so the draft is never wiped), and nothing is sent if the song fails to load. Evidence: tests/night-roll.test.mjs "open_song landing: askLanded ..." (follow-on sent in the new chat; chip with a draft; none on a failed load) and tests/ai.test.mjs "open_song end to end" (follow-on is a new request in the new chat); `node tools/run-tests.mjs night-roll ai` = 629 + 12 pass, 0 fail; docs/ai-parity.md line 438 states it.
Q13. "Open Graveyard and play from bar 9": after switching songs, does the
    follow-on ("play from bar 9") send itself, or wait for your tap?
    Default: sends itself.
Q22. (✱-note converter, Josh #229/#230, 2026-10-08) A read-only scan of his chord
  ✱ notes found 19 obvious ones; nothing is changed until he says yes.
  - 12 whose whole note is the mark ("No 5th", "bVII", "vii°7"): the mark moves into
    the chord's no 5 / roman field and the note goes away.
  - 7 that start with "No 5th." followed by more words: no 5 is set and the note
    stays exactly as written.
  - 6 skipped (the mark sits mid-sentence, e.g. "Calling this minor 7 because there's
    no 5th…").
  Songs: FF1 shop, underwater palace, prologue, chaos temple; his Graveyard, -2 and -3.
  The scan script is tmp/conv-scan.mjs in the job dir; the applier is not written yet.

## QUEUED, READY TO APPLY: SPC NON-voice misclassification fix (2026-10-01) — 12 scratch/ .mid files waiting on a real re-capture + Josh's apply
Diagnosis: FF4 "Main Theme (Ocean)" voice 6 is a ~4s near-silent "ocean
wash" using the hardware NOISE generator as a texture, not a drum — but
`tools/spc/notes.mjs` called EVERY NON voice a GM drum unconditionally,
so it got named "drums" and `index.html`'s `drumHit` turned each ~4s
swell into a bright 45ms click.

Fixed, generic (not FF4-specific): `reconstruct()` now classifies each
NON voice after the fact — `classifyNoiseVoices`, `DRUM_MIN_HITS` (8) and
`DRUM_MAX_MEDIAN_DUR_SEC` (0.5), same kind of rhythm evidence
`tools/kit-guess.mjs` uses — documented in `tools/spc/INTEGRATION.md` §6
and NIGHT-ROLL.md. A voice that doesn't qualify keeps its own `voiceN`
track (never folded into the merged "drums" track) and its pitch is
unchanged. `drumHit` also stopped collapsing a long captured duration
(≥1s) to the fixed 45ms tick — it now sustains a decaying noise burst
over the real length (capped at 8s). Tests: `tests/spc.test.mjs` ("NON
voice classification: …", 3 cases) and `tests/night-roll.test.mjs`
("drumHit: a long captured duration…"). `npm test`: 345/347 (2
pre-existing failures are the concurrent footer-builder session's
#syncbtn/#viewbtn work, confirmed unrelated — not this change's).

Scanned every SNES capture album for a published "drums" track (the only
songs rule 1 can possibly affect): 14 songs across chrono-trigger,
final-fantasy-4, final-fantasy-6. 12 RECLASSIFY to a texture voice (the
unconditional-drum rule was wrong almost everywhere it fired):
chrono-trigger/{blackbird-outside, earthquake, last-battle, ocean-waves,
quiet-beach, tsunami, voice-of-lavos} (all 7 of CT's "drums" songs),
final-fantasy-4/{main-theme-ocean, the-package-opens, tranquil-beach}
(all 3 of FF4's), final-fantasy-6/{blazing-fire, quiet-beach} (2 of 4).
Unchanged, stay real drums: final-fantasy-6/{the-phantom-train, train}
(train-wheel rhythm, ~32-34 short regular hits — correctly still a kit).

Dry-run re-capture (scratch/snes-drum-audit/{audit,recapture_final,
midi-read}.mjs — rip zips from /tmp/claude-501/rips/snes, capture
`secs` read from each album.json's `nsf.tracks[song].secs` so the window
matches what was actually captured) produced new .mid files for all 12 in
scratch/snes-drum-audit/final/ — NOT written to albums/. Per-song note
EVENT COUNTS match the published files exactly for all 12 (confirms the
classifier only moves notes between tracks/channels, never adds, drops,
or retimes one — provable from the code too: `classifyNoiseVoices` only
clears `e.drum` after reconstruction, touching nothing else). 3 of the 12
(blackbird-outside, ocean-waves, tranquil-beach) come out byte-identical
to the published .mid outright. The other 9 match in count and are close
(a handful of ticks) but not byte-identical: some published songs were
originally captured with `snap:false` ("raw hardware timing" — confirmed
by reproducing voice-of-lavos and the-package-opens byte-exact with
`snap:false`, and tranquil-beach byte-exact with `snap:true`), a
per-song call this session can't recover from the repo. That choice is
orthogonal to this fix (it's `makeMidi`'s existing `snap` option, applied
the same way to every voice in a song) — not something rule 1 touches.

Before applying: run a REAL re-capture through the app's own import flow
(File → Import → Super NES, same pipeline that made the published
albums — the browser path knows each song's actual historical capture
length/snap choice; this session's CLI approximation doesn't) for the 12
songs above, then gate it the same way the 2026-09-30 PS1/PS2 effort did
(notes equal the published ones, nothing melodic lands on channel 9) —
tmp/recapture-writer.sh/-writer2.sh no longer exist in the tree (that was
a one-off; this session didn't recreate it). I did NOT touch albums/.

Also found, not fixed (out of scope — no SPC console-audio renderer
exists yet): `index.html`'s SPC import still says "synth voices; no
console audio yet" (`CHIPS.spc.files` lists `"?spc/apu-render"` as
optional/unused). If/when one lands, its PCM would be keyed per-voice
("voice0".."voice7", `tools/spc/apu-render.mjs`) but a drum-classified
voice's MIDI track is the single merged "drums" name — `chipHas()` would
need a name-mapping fix before a drum track could play real console
audio, same as every other kind already does. Noted in
`tools/spc/INTEGRATION.md` §6.

## docs/chrome-density-plan.md steps 1-3 DONE 2026-10-01, not committed/pushed

Built per spec (CLAUDE.md shipping checklist; this session was told not to
commit/push — that's the parent terminal session's call after Josh's
browser check):

1. Claude status out of the header: #nowchip (markup/CSS/JS) is gone; the
   AI window's #asknowstrip keeps the full line, now line-clamped to 2
   rows instead of truncating to 1. ✦ AI (#askbtn) gets a `working` class
   (pulsing ::before dot — ::after stays .hasnote's ✉) and an aria-label
   ("Talk to the AI tutor — Claude Code is working: …") on the same
   bridge-connected-and-not-idle condition the old chip used. Help's
   "What Claude Code is doing now" dd rewritten (dt kept verbatim).
2. 🎓 Learning tag: #modepill, a gold pill at the header's right end
   (where #nowchip sat), visible only in Learning mode, collapsing to the
   bare 🎓 under the header's ~860px container width (same compact-icon
   trick #nowchip used). Tap opens View ▾ (viewsheetbtn.click()) — never
   toggles the mode; in Listener mode it stays visible (Learning/Listener
   are independent switches) but is inert, since View ▾ itself is hidden
   there. #lcdmode removed from the LCD; boot + applyMode() point at
   #modepill instead. Help's "🎓 Learning mode" dd now describes the tag.
3. Track chips: H off the chip. renderTrackbar only appends the H toggle
   when the track IS hidden (lit gold, aria-pressed=true; one tap unhides
   via the same trackToggle(ti, "hidden")) — otherwise the chip is just
   dot/name/M/S, ~24px narrower. Hiding itself now starts from a new
   "Hide notes" toggle (#vmhide, aria-pressed) in the chip's voice menu
   header row (buildVoiceMenu); the Mixer keeps its own always-visible H.
   Help's "H hides the track" sentence rewritten to say where the toggle
   lives now (kept the exact phrase, added FEATURES keyword "lit H").

tests/night-roll.test.mjs: the status test (~6256) now asserts
#askbtn.working + its aria-label instead of #nowchip; the VoiceOver chip
test split into a not-hidden case (4 children) and a hidden case (5th =
lit H); added a #vmhide toggle test. `node tools/build_help.mjs` run
after the help edits. `npm test` green (vm suite only — CLAUDE.md: no
local Playwright).

4. DONE 2026-10-01 (second builder, same session) — Notes popover: ☰ Notes
   ▴ (#listbtn) opens a drop-up (#notesmenu: + New note/#notebtn, ☰ All
   notes/#notesall). Scope grew mid-build (Josh): the footer's view button
   (#viewbtn) and ⋯ More (#moresheet) became drop-ups too, same shared
   openDropUp()/closeDropUp() helper — #viewbtn's own label now names the
   CURRENT view ("▦ Roll ▴"), and ⋯ More is no longer a dockable window
   (out of makeWindow()/docking.spec's WINDOWS; a stale docked "moresheet"
   id is purged from wm on load).
5. DONE 2026-10-01 — Readout inline + fitReadline: #readline back in the
   button row (flex: 1 1 300px; .footerspacer dropped), fitReadline()
   (ResizeObserver + a MutationObserver, both vm-harness-guarded) adds
   .ownrow under a 300px leftover. docking.spec's readout check: #noteinfo
   ≥ 300px OR (#readline.ownrow AND #noteinfo ≥ 60% of the footer).

Full writeup: NIGHT-ROLL.md "Chrome density pass (2026-10-01)" §4-5;
docs/chrome-density-plan.md build order marked done through step 5.
`node tools/build_help.mjs` run after the help edits.

STILL QUEUED: Josh's own browser check at 1376px and ~1030px (6-note
lasso, a hidden track, Learning on/off) — then commit + push (parent
terminal session's call, per instructions; this sub-session did not
commit/push and ran no Playwright).

## docs/footer-redesign-plan.md Option A v2 — steps 1-5 DONE 2026-09-30, not pushed

Built per spec, delegated to Sonnet (plan-then-delegate): #readline
wrapper (readout + Chord? as the footer's own first line, replacing the
3d60818 hotfix CSS); footer line 2 trimmed to ⊞ Lasso/🎹/☰ Notes/+ Note +
conditional ⚠/✦ reply/Clear edits, ⋯ More always last with a gold ⏳N
badge; new #moresheet (VIEW segment replacing the cycling #viewbtn,
SELECTION READOUT's 8va now always-visible, HIGHLIGHT's find:/◯5, KEY
SIGNATURE's picker+mode+Set+explanation, SONG's Publish/⏳ Jobs) styled
like #viewsheet on tablet/desktop, a full-width bottom sheet on phones,
outside-tap close exempting native `<select>` pickers; 💬 out of the
footer (toggleSubtitle(), View ▾ only); folding is a class now
(`footer.folded > :not(#readline)`), footer controls 44px, a container
query drops "⊞ Lasso"/"⋯ More" to glyphs under ~420px. Docs (NIGHT-ROLL.md,
this file, docs/footer-redesign-plan.md) + HELP.md updated; `npm test`
green (vm suite — see tests/night-roll.test.mjs's new "8va" / jobs-badge
tests, tests/e2e/editor.spec.mjs's fold-class update, tests/e2e/
docking.spec.mjs's #noteinfo-width check, CI only).

QUEUED: step 6 — Josh's own browser check at 1376px and ~1030px (AI docked
right) with a 6-note lasso, then commit + push (this session didn't
commit/push per its instructions). Nothing blocking; not yet verified in a
real browser.

## View switcher restored + View ▾ regrouped — DONE (shipped ee0e69e; the 3-way segment replaced by one cycling button in c045382, Josh: "way too big")

Josh, 2026-09-30, after a day on footer v2: "Put the view changer button
back in the bottom left — I use it a lot in analysis," and "there's a
Score view and a Tracks view but no Roll view, and Listener mode is stuck
between them — look hard at the ordering." Built by a delegated session
(plan-then-delegate), NOT committed/pushed per its instructions:

- #viewbtn is live again: a ▦ Roll / ▤ Tracks / 𝄞 Score segmented control,
  first item in the footer's left group (before ⊞ Lasso/🎹). Same
  viewsegroll/tracks/score ids and viewSeg object the hidden #moresheet-era
  segment used — only its markup location changed.
- View ▾ (#viewsheet) regrouped into four .cfgsec-labelled sections: VIEW
  (▦ Roll — new — / ▤ Tracks view / 𝄞 Score view, a radio) → PANELS (🎹
  Instrument panel, 💬 Notes strip, 🎚 Mixer, ◂ Tracks) → DISPLAY (🛠 Edit
  toolbar, ▦ Bottom bar, ▦ Grid…, ▸ Section levels) → MODE (🔍 Analyze ▸,
  ⇄ Compare with repo, 🎓 Learning mode, 📻 Listener mode — last).
- Docs: NIGHT-ROLL.md ("View switcher restored, View ▾ regrouped"
  subsection, under Footer v2), HELP.md rebuilt (`node
  tools/build_help.mjs`), FEATURES drift keywords intact.
- Tests: `npm test` green except one pre-existing failure in "Game order"
  (album-list ordering, tests/night-roll.test.mjs:6394) — unrelated to this
  change (confirmed via `git diff` — nothing touched there) and inside the
  area the other concurrent session was actively building (album list
  ordering/album play/manifest); not this session's to fix.


## Annotations v2 — DONE 2026-10-01: P3 reader (34ea078), P4 writer (d8c84ce), P5 batch: 1195/1196 files converted, one commit per album; graveyard-3 converted after Q10 — 1196/1196. Tool: tools/migrate-rollnotes-v2.mjs.

## docs/provenance-plan.md P0 + P2 — DONE 2026-09-30: ONE publish function; the bugs it fixes

`publishSong(key, h, report)` replaces `commitCompositionNow` +
`publishDraftSong` + the inline annotations-only branch — the Publish
button and Publish all now call the SAME function for every song, open
or not (Josh's ruling: "Publish all must behave exactly like publishing
the open song"). `tests/night-roll.test.mjs` ("Publish: …", 5 new tests)
pin the fixed behavior; `npm test` green (full suite).

Move now publishes through publishSong too (2026-09-30): a moved song is
byte-identical to publishing it at the new path, deleted notes stay deleted
(tombstones now ride every rename, Save As included), and a failed publish
undoes the rename before any old file is deleted. Two tests.
Audio clips now move with the song (copied before any old file is deleted).
Left: a move made with no token stays local; clips that exist only in the
repo aren't carried forward when it's published later. Moves also write
manifest.json twice (harmless).

Bugs fixed (docs/provenance-plan.md "Bugs found"):
- Publish all wrote the un-baked tempo map for a not-open song (the open
  song's own Publish baked it) — the two diverged. Fixed: `bakeTempos`
  (pure, lifted out of `finalizeNotes`) runs for every song's publish,
  open or not, from the draft's stored un-baked base.
- Publish all re-published a tombstoned (locally-deleted) synced note,
  because it never subtracted tombstones for a not-open song.
  `annotationsFor(key)` (factored out of `loadNotes`' merge) does now.
- Publish all skipped recordings, the README, and the iPad Files mirror
  for every song but the open one. Fixed: `uploadAudioClipsFor`/
  `filesMirrorFor` run per song; the README moves to once per JOB
  (`writeSongsReadme`, called once after the loop) instead of never.
- A captured-but-not-yet-committed draft in a console folder (not just
  `albums/imports/`) passed `syncable()`/`dirtySongs()`, so its
  annotations could try to publish before its .mid existed. Fixed:
  both now exclude any `isCaptureKey` draft still on this device.
- An Untitled (`local/`) song's tempo: note never baked into playback —
  `isComposition()`/`isCompositionKey` require a repo path. New
  `bakesTempo(key)` (local/ OR his own folder, with a draft) is the
  playback-baking gate; `isComposition()`/`isCompositionKey` stay the
  narrower "does this key ever get a .mid PUBLISHED" gate.
- `musicSig` ignored the tempo map, so a tempo-only edit never
  republished the .mid. Fixed: `musicSig` now includes it — every
  EXISTING caller already agreed on the un-baked convention on both
  sides of its own comparison, so this was safe to widen; `publishSong`
  passes it the BAKED doc, and stores that under a separate `midSig`
  field so the (un-baked) `pubSig` the "edited since last save" UI
  relies on elsewhere is untouched.
- The tempo-baking ratchet (a removed tempo: note's baked event never
  went away): `bakeTempos` recomputes from the stored un-baked base on
  every call, never accumulates — confirmed by a test that publishes,
  deletes the tempo note, republishes, and checks the baked event is
  gone, not just stale.

Not done (deferred, matches the plan): P1's stored-origin model (today's
predicates — `isComposition`/`isCompositionKey`/`bakesTempo` — are used
as-is); the un-baked base still lives only in the local draft, not the
file itself (P4's v2 header); "three copies of the editable? test
disagree" (P1); the tools/ scripts that read the legacy text grammar.

## docs/provenance-plan.md P3 + P4 — DONE 2026-10-01: .rollnotes v2, reader then writer

P3 (reader + version guard, shipped first so no device ever meets a v2
file it can't read) then P4 (writer) — see docs/annotations-v2.md,
docs/annotations-v2.schema.json, NIGHT-ROLL.md's ".rollnotes format", and
tests/night-roll.test.mjs's "annotations v2"/"P4:" tests. `npm test`
green (full suite).

P4: `serializeNotesList`/`serializeRollnotes`/`serializeRollnotesStamped`
write v2 (`format`/`version: 2`, optional `origin`) through every writer
(`publishSong`, `commitImports`, the iPad Files mirror, Copy/Download) —
a v1 file upgrades to v2 the next time the app publishes it, notes
unchanged. `forkCurrentSong`/`moveComposition`/`createComposition`/
`commitImports` now set `origin.kind`/`from`/`movedFrom` directly instead
of writing a `"forked from"`/`"moved from"` note (Q8, DONE — six existing
files get it in P5); a not-yet-published song's origin stashes in
`localStorage["ff1roll-origin-" + key]` until the first Publish writes it
for real, and every later publish re-reads whatever's already on disk
rather than re-deriving it. `originOf(key)` checks a stored
`rollnotesOrigin.kind` first, outright. Closed P3's known gap: the note
editor Save/Delete, chord/section/key dialogs, lasso-annotation paste,
the chord tool, and Analyze → Adopt all refuse on a locked (too-new) song
now, same message Publish/Move/the Ask tool already used.

Next: **P5**, the one-time batch migration of every file P4's
natural publish-time upgrade doesn't reach on its own (not done here —
Q3 ruling already covers it: format conversion isn't editing, no
per-song approval needed).

## IMPORT HUB — DONE 2026-09-29 (docs/import-hub-design.md, Josh: "I still hate the file import line")

All three phases, built exactly to the reviewed design. `npm test` green
(full suite, not just the vm files touched).

1. **The hub.** File → Import… (`#fileimporthub`) opens `#importhub`, one
   screen with a section per format — MIDI, NES, Game Boy, Super NES,
   Genesis, PlayStation, PlayStation 2, Nintendo 64, SoundFont, New song
   from a recording — each saying exactly what it needs and its own
   `Choose files…`, all sharing the existing `#fileinput` (its accept list
   and byte-sniff untouched; a pick from the "wrong" section still routes
   correctly). Non-dockable window (`makeWindow("importhub", {dockable:
   false})` — a one-shot picker, not a panel worth pinning open).
2. **Drop target.** `dragover`/`drop` on `#importhub` only, feeding
   `openPickedFiles` like any pick; a dashed-gold highlight while dragging.
3. **New song from a recording.** `openPickedFiles`'s audio branch now
   calls `createComposition(120, 4, 4)` first when no song is open, before
   `importAudioFiles` — previously a recording pick with nothing open
   silently did nothing (`importAudioFiles` returns early on `!song`).

Cleanups that rode along: `CHIPS.psf2`'s two dead `bgm-unimplemented`
throws removed from index.html (tools/ untouched, out of scope); help
sheet's Import… paragraph shrank behind a new dedicated entry covering all
ten kinds, two outdated PS2 claims removed; "Super Nintendo" → "Super NES"
in help text and the FEATURES drift list. Full writeup: NIGHT-ROLL.md
"Import hub".

**Also this session — the ✦ AI panel (and every migrated window) docked
short cut off its input row.** `.overlay.docked .sheet` no longer scrolls
as one block; the one scrolling body per window (`#asklog`, `#instrows`,
`#notelistrows`, `#jobslist`, `#pubjoblist`, `#infosheettext`) flexes and
scrolls on its own, so the header and the input/button rows always stay
visible at any dock height. NIGHT-ROLL.md "Docked-short content flexes".

**Also this session — reopening a track's voice menu now drills back to
the picked instrument** instead of resetting to the systems list (Josh's
report: he picked a Final Fantasy IV instrument, closed the menu, reopened
it, and it didn't drill back down — "it really needs to"). Exposed and
fixed a render-race between three things that can each rebuild the same
open popup (`voiceMenuRenderToken`) and closed the old-vault gap the
archive-by-console move left open (see "ARCHIVE BY CONSOLE" below).
NIGHT-ROLL.md "Reopening the menu drills back to the pick" /
"Render races on the SAME popup".

**Also this session — a track's voice menu could stay open on the WRONG
track** (Josh's report, traced): tapping a different track's chip while
its neighbor's voice menu was open didn't close it — the tap-away closer
exempted every chip, not just the one the menu belonged to, and the chip
click handler only closed anything on a SECOND tap of the already-selected
track. Fixed both; covered by a real-browser e2e test (`tests/e2e/
editor.spec.mjs`, CI-only) since the fix lives inside a `pointerdown`/
`.closest()` chain the vm harness can't drive.

**Needs eyes in a browser** (not done here, no local Playwright per
CLAUDE.md): the File menu's new Import… button and the hub open/scrolled;
the drop-target highlight; a real drag-and-drop pick; the new-song-from-a-
recording result; the ✦ AI panel docked bottom at 240px with its input
visible; the voice menu's auto-drill on a real device.

## ZELDA (NES) EAR/EYE REPORTS — DONE 2026-09-29

Four fixes from Josh's 2026-09-29 report on The Legend of Zelda (NES),
all in tools/nsf/notes.mjs and index.html, `npm test` green (full suite,
not just the vm files touched):

1. **Ghost notes** (tracks 5-7): the no-loop tail trim's last real
   register change is often the driver releasing the final note (a
   volume drop) via a write that ALSO touches the length-counter
   register, which `reconstruct()` treats as a note boundary regardless
   of pitch — splitting one note into a real half and a same-pitch
   "ghost" tail. `trimSustainedTail` (tools/nsf/notes.mjs) now drops any
   event that starts at/after the trim's own frame F and continues the
   SAME pitch as the note before it, and lets that note ring to its own
   conclusion (F) instead. A different pitch at/near F (a real final
   attack, e.g. track 21's G#7) still gets its short ring-out. Verified
   against the real rip (tracks 5, 6, 7, 21, 37).
2. **Two-bar minimum in album play**: `albumEndSec`'s "does this loop"
   signal was just "does the segment have any notes" (true for nearly
   every song), so a non-looping song's whole length got doubled
   (ALBUM_PASSES) — a sub-bar jingle played all the way through two
   bars, mostly silence, before the album advanced. `currentLoop()` now
   reports whether it found a REAL loop: directive (`.looped`); only
   that gates the extra pass. A genuine loop still gets its OST-CD two
   passes.
3. **Track 21 losing G#7 (MIDI 104)**: PMIN/PMAX (the roll's editable
   display range) were a fixed C1..C7 (24-96) — any real note above C7
   fell outside every bound derived from them (view fit, lane height,
   hit-testing), so it vanished off-canvas after a zoom/tap. computeSongEnd()
   now extends PMIN/PMAX (never shrinks them) to cover the loaded song's
   real note range. An ordinary song sees no change.
4. **Status line (#noteinfo/setInfo) truncation**: long messages lost
   everything past the ellipsis with no way to read them. It now clamps
   to 2 lines instead of 1, and tapping opens the full message in a
   small sheet (#infosheet) — no native dialogs. A copyable message
   (chord/note detail) keeps its existing tap-to-copy, unchanged.

Also (main session, same session): FOLDER_NAMES — snes: "SNES" →
"Super NES"; added ps2: "PlayStation 2" (missing before; the raw
folder name "PS2" showed).

Needs eyes in a browser (not done here — no local Playwright per
CLAUDE.md, and this session doesn't push): the #infosheet sheet's
open/close chrome (✕, backdrop tap, Esc — wired generically for every
`.overlay`, untested by the vm harness, which stubs `document`
without `querySelectorAll` and skips that wiring on purpose); the
2-line clamp's look in the real footer layout; track 21 in the roll
after a zoom/tap; Zelda tracks 5-7's audio actually stopping clean at
the real note's end with no audible ghost.

## APP STORE — WHERE IT STANDS (2026-09-28; the one current list)

Done: Apple Developer Program; App Store Connect record; builds 1-2
uploaded (CURRENT_PROJECT_VERSION 3 next); icon = the original
(afb518c); support email nightrollapp@gmail.com; org Night-Roll-App
created; four starters (bach, fur-elise, gymnopedie-no-1,
moonlight-sonata-1); name "Night Roll"; price $4.99; background
playback (shell audio mode + "playback" audio session).

Remains:
1. TestFlight → internal testers → install from the TestFlight app. Josh
   (not confirmed done).
2. App Store Connect: privacy labels (no data collected) and the listing
   entry from docs/app-store-listing.md. Josh.
3. Screenshots: drafts at ~/Desktop/nightroll-screenshots/ (2752×2064).
   Josh approves or asks; the terminal redraws.
4. Control Center bell muting Web Audio: likely fixed by the "playback"
   audio session (it ignores the silent switch). Josh checks: bell on,
   play a song. Terminal fixes if it still mutes.
5. Upload a new build with tonight's changes (build 3). Terminal.
6. Org move: DONE 2026-09-29 (fd26e59). Site
   https://night-roll-app.github.io/night-roll/; the listing draft's URLs
   follow. Token DONE 2026-09-29: a fine-grained token owned by
   Night-Roll-App (night-roll + nsf-archive, contents read/write), set in
   the Mac browser, iPad Safari and the iPad app; old tokens deleted.
7. APNs push: not a store blocker; after the store work (decided
   2026-09-28).

## NES/GB INSTRUMENT FOLDERS — DONE (2026-09-28)

Single-file vaults publish at <vault>.instruments/ (tetris.nsf vs
tetris.gbs no longer collide); 24 folders moved, TMNT 2, Final Fantasy
Legend and both Tetrises published. The Instruments browser and game
voices list NES and Game Boy. Archive cruft: a stray mm2.nsf at the
root duplicates mega-man-2.nsf (tied to no album) — Josh's call.

## PS2 milestone 1 — DONE 2026-09-28: rips → notes for Sony's stock driver (SQ/HD/BD); Square's own driver (FFX, "BGM"/"WD") identified only; not wired into the app, no audio, nothing committed/pushed. See docs/plans/ps2.md §8 for findings and what milestone 2 (chip audio) needs.

## PS2 milestone 2 — DONE 2026-09-28: a PS2 set imports like a PS1 set —
CHIPS.psf2 (index.html), the ps2 worker runner, tools/package.mjs; chip
audio through the SAME tools/psx/spu-render.mjs as PS1 (zero PS2-specific
render code — an HD/BD bank reshapes into a VAB-shaped bank). Two real
bugs found only by rendering real Dark Cloud audio end to end (not
guessed): a per-VAG native sample rate real HD files carry (22050-44100
Hz) that toBank() parsed but dropped, and a pan double-offset (every real
program's panpot byte reads exactly 64 = an ABSOLUTE pan value, 64 =
centre — the same convention vab.mjs's own tone.pan uses — not an offset
to add 64 to). Both fixed with regression tests. `npm test`: still 100%
green (psx suites unaffected — same renderer, unmodified). Verified: 59/59
real Dark Cloud songs via tools/import-set.mjs to a scratch dir (not
published); 3 songs' full app capture+render path (notes, loop, per-track
RMS > 0) via scratch/ps2-app-render.mjs — pitch checks are inconclusive
(no PS2 reference player exists; see tools/ps2/INTEGRATION.md §4/§5 for
the numbers and why). NOT committed/pushed (per this agent's brief). Not
done: Square's BGM/WD reader (FFX etc. still refused by name, a distinct
opcode table, not AKAO-descended after all), PS2 instruments, the
listening pass. Docs: tools/ps2/INTEGRATION.md (new), NIGHT-ROLL.md
"PlayStation 2 import", help sheet + HELP.md + drift keyword ("PlayStation
2"), docs/plans/ps2.md status line.

## Game instrument libraries: load any SoundFont 2 — DONE 2026-09-28 (untested by ear)

(Since 2027-01-01, #4070: an import sends nothing. The button in a track's menu, under
Soundfonts, puts one at GitHub after its question: `ownFontPut`, src/import/capture.js.)

`tools/instruments/sf2.mjs` (browser-clean, no Node imports) reads any
.sf2 — a fan-made game font, a better piano, anything — into the same
in-memory shape `play.mjs` already plays, resolving the real SF2
generator rules (global zones, preset-level additive offsets, a preset
layer's key/vel range narrowing an instrument zone's). File → Import…
routes a .sf2 by its RIFF/sfbk header; it keeps a device copy
(IndexedDB) and, with a game files & instruments repo configured, pushes
it to `soundfonts/<slug>.sf2` there too (files over 50 MB ask first, over
95 MB stay device-local only). Voice id `sf2:<slug>:<bank>:<program>`,
assigned from the voice & color menu's new **Soundfonts ›** family;
playback reuses `scheduleGameNote` (a shared resolver, not a copy) so a
soundfont preset and a game instrument cache/fallback the same way. SF3
(compressed) and 24-bit samples are refused with a clear error, not a
garbled render. Tests: tests/instruments-sf2.test.mjs (parser round-trip
+ a hand-built font with global zones/preset offsets), "soundfont:"/
"soundfont voice: …" in tests/night-roll.test.mjs. NIGHT-ROLL.md "Game
instrument libraries" step 4 has the full design. Not yet: heard by
Josh's ear against a real community SoundFont (a fan GoldenEye/OoT/FF7
font, say) — everything above is measured against the parser's own
round trip and a hand-built synthetic file, same gap the SF2/SFZ export
and the SNES extractor both flagged (no `fluidsynth`/real player on this
machine to cross-check against).

## PS1 SOUNDING PITCH — WAITS ON JOSH'S EAR (2026-09-28)

The roll shows the sounding pitch for N64 (checked against a real player)
but NOT yet for PS1: no PS1 player runs on the Mac without a Sony BIOS,
so FF7's offsets (409 of 1091 tracks, consistent per program) are
measured against our own renderer only. ONE CHECK unlocks it: play "You
Can Hear the Cry of the Planet" in Night Roll and a recording (YouTube):
is the repeating motif in the same octave? Same → our renderer's octave
is right → flip PSX_SOUNDING_ON in index.html and re-capture the PS1
albums. Different → a renderer bug to fix first.
Community soundfont comparison (same day, scratch/instr-compare/reports/):
GoldenEye's GoldenEyeVault font matches 104/106 samples with identical
loops — its ~90–100¢ sharp band is theirs (our GE render matches
lazyusf2 within a cent). OoT's fan font loops whole samples (ours reads
the driver's loop start). SM64's is GM-retuned on purpose. FF7's Nyx
font: 72/93 samples byte-identical, but several MELODIC instruments
differ by ~an octave (e.g. Synth bass −1071¢) — same open question as
the ear check above; our PS1 side is checked only against our own
renderer, so this is not evidence either way yet.

## Sounding-pitch offsets — DONE 2026-09-28; one disagreement to ear-check; PS1 ground truth still open

`tools/sounding.mjs` measures, at capture time, when an instrument's
sample was recorded an octave (or two) from the written key, and shifts
the roll to show the sounding pitch (Josh's ruling). NIGHT-ROLL.md
"Sounding-pitch offsets" has the full design, plus the 2nd-harmonic
guard added on review (a bright sample's 2nd harmonic winning
autocorrelation over a quieter true fundamental — this WAS a real bug,
caught by re-checking: Bombing Mission's prog 55 was exactly this false
positive and now measures 0; nothing else in the 90-song FF7 catalog
uses prog 55 with a different result, so the fix isn't just papering
over one case).

**Needs Josh's ear**: a full survey of all 38 SM64 + 90 FF7 captures,
post-hardening, found FF7 Bombing Mission (102b) still has two shifted
channels (prog 49 −12, prog 40 +12) — disagreeing with an earlier
informal spot check that called Bombing Mission "all 0". Both programs
shift identically in 14 and 9 other FF7 songs respectively (cross-song
corroboration, not noise), so this is very likely a real miss in that
earlier spot check, not a bug in the new measurement — but it's a claim
about what Josh hears, so it's his call, not a fact a tool should
assert unprompted. Also open: Cave Dungeon ch 7 (bank 21 inst 7)
measures UNSHIFTED (offset 0, corr 0.98) — disagreeing with the ground
truth list in the task that added this feature, which grouped it with
ch 0/6 (both −12, confirmed); INTEGRATION.md's own §9.6 text only
computed the fundamental for inst 0/6 (inst 7 is a different recording,
tuning 0.281 not 1.0). Test the shifted tracks by ear on a re-import of
both albums; if Cave Dungeon ch 7 or Bombing Mission's two channels
sound RIGHT as written (not shifted), the autocorrelation method needs
a second look at those specific instruments.

**PS1 ground truth is still unverified against a real player** (N64's
was, against lazyusf2). Tried building kode54's Highly Experimental
core into a WAV renderer fed our own assembled RAM image (scratch/
psf2wav.c, scratch/psf-ram-dump.mjs — both left in scratch/, gitignored,
for reuse) — it compiles and boots, but its BIOS synthesizer
(`mkhebios_create`) needs a real, copyrighted Sony PS2 BIOS dump as raw
material (it extracts genuine kernel modules from one by name); we
don't have one and aren't getting one. So FF7's shifted programs are
verified only against OUR OWN renderSpu, same as before — if anyone
ever has a legitimately-owned PS2 BIOS dump, scratch/psf2wav.c is ready
to receive it (`bios_set_image` before `psx_init`) and would let a
future session cross-check the whole per-program table (32 entries) the
same way N64's was checked.

## Game instrument libraries: SF2/SFZ export — DONE 2026-09-28

`tools/instruments/export.mjs` writes any extracted library (instruments.json
+ WAVs) as SoundFont 2 and SFZ, so the instruments load in any DAW/sampler,
not just Night Roll. Ran on all 14 real libraries into
scratch/instruments/export/ — sizes from 1.3 MB (n64-ge) to 86 MB
(final-fantasy-ix SF2; its SFZ set is 2579 files). tests/instruments-export.test.mjs
(4 tests, added to `npm test`; levels normalised per file, instruments named) round-trips a synthetic library through a
from-scratch RIFF/SF2 reader. Not verified by ear: `fluidsynth`/`sfizz` are
not installed on this machine, so no rendered note was checked against the
library's own player — an item, not a gap covered elsewhere. Docs:
NIGHT-ROLL.md "Game instrument libraries" (Step 2).

## Game instrument libraries: SNES — DONE 2026-09-28 (not published)

`tools/instruments/snes.mjs` extends extract.mjs/verify.mjs to `.spc` (an
instrument = one SAMPLE, identified by its content hash across the WHOLE
album, not a song's own SRCN number; envelope = its majority ADSR/GAIN
across every song that plays it, other combos kept as `envelopeVariants`;
drum vs melodic uses of the same sample split apart) — see NIGHT-ROLL.md
"Game instrument libraries" for the full design and how it got here (two
revisions: grouping by (SRCN, ADSR/GAIN) gave Donkey Kong Country 703
"instruments" from 59 samples; merging envelopes but still keying by a
song's own SRCN got that to 274; keying by sample hash — since a `.spc` is
one song's own ARAM snapshot, the same sample loads at a different SRCN in
almost every song that uses it — got it to 64). Ran on all 11 SNES albums
with rips on disk: 744 instruments total (was 2427, then 1990), 636
samples, 5.4 MB WAV total, album-wide instrument:sample ratio 1.17 (Chrono
Trigger's 92 `.spc` downloaded from joshcough/nsf-archive, not locally
ripped). Verified against apu-render.mjs on 3 songs/2 albums, unchanged
across all three revisions (a single-song extraction has nothing to
merge): every melodic note ≤ 3¢/≥0.975 shape/≤0.43 dB; noise/short-drum
rows fail only the centroid-fallback pitch check (shape still ≥ 0.987) —
not a real pitch error, see NIGHT-ROLL.md. Not run through export.mjs's
SF2/SFZ by ear either (same gap as the entry above). Not published to the
archive — scratch/ only.

## Game instrument libraries: NES + Game Boy — DONE 2026-09-28 (not published)

`tools/instruments/nes.mjs` extends extract.mjs/verify.mjs to `.nsf`/`.gbs`:
both chips are pure synthesis (pulse/wave/noise), so an instrument is
channel + duty + the volume-curve's SHAPE, and normalised so accent rides
on velocity, not the envelope; the "sample" is a synthesized cycle-
accurate loop (pulse/triangle/GB noise) or, for GB wave, the real
captured 32-nibble wavetable, content-hashed. See NIGHT-ROLL.md "Game
instrument libraries" for the full design, including bugs found and
fixed by verify.mjs's own numbers before this could be called done:
(1) the exported envelope stored the representative note's own
UNNORMALISED level, double-counting its accent against velocity — fixed
by normalising envelope points the same way clustering's own curve
already is; (2) GB samples were missing the DMG mixer's own gain(bit)
scaling (routing + master volume, ~−12 dB at default settings) that
apu-render.mjs always applies — fixed by baking in the reference gain a
full-stereo/max-volume song defaults to; (3) a pre-commit review caught
the first clustering design (quantize the curve to 0.1, cluster by exact
string match) still over-fragmenting real albums (Contra 175 instruments
from 11 songs, Castlevania 228) — replaced with a similarity merge
(`clusterByShape`: Pearson correlation ≥ 0.97 AND mean absolute
difference ≤ 0.08, medoid-per-cluster, see NIGHT-ROLL.md), which also
surfaced and fixed a correlation-formula bug (a flat curve's correlation
against anything is undefined and was scored 0, refusing to merge a
held note with a barely-decaying near-copy of itself at a mean
difference of 0.03 — rescored 1, deferring to the difference test).
Counts, total, before → after the similarity-merge rewrite: Mega Man 2
140 → 109; Contra 175 → 123; Castlevania 228 → 164; Link's Awakening
111 → 88. Contra/Castlevania/Link's Awakening still exceed ~60 melodic
instruments — checked by hand, and it's real per-song variety (e.g.
Contra's pulse1 duty-75% notes span flat-at-full, decaying to 14%, and
a RISING attack-shaped envelope, correlations against each other from
−0.72 to 1.0), not a clustering defect; loosening the bar further risks
merging genuinely different instruments, the opposite of the point.
Verify median shapes barely moved from the rewrite (MM2 0.90, Contra
0.75, Castlevania 0.67, Link's Awakening 0.91, both before and after) —
it fixed instrument count, not per-note fidelity, which was already
using the album's dominant curve either way. Ran on 22 of 24 real
albums with rips on disk (Gimmick, Just Breed and Lagrange Point are
expansion-chip NSFs the capture itself refuses, same as everywhere else
in this repo). Verified against apu-render.mjs on 2 NES albums (Mega
Man 2, Contra) + Castlevania + 1 GB album (Link's Awakening): pitch
reliably within a few cents once compared at the ROUNDED key's own
period (the raw captured one is essentially never an exact semitone —
pure quantization noise, not a pitch bug); envelope shape correlation
0.8–0.99 for most as-played notes, lower for an individual pick whose
own decay differs from its cluster's medoid, or for extrapolating a
software-envelope instrument well past a note's own observed length —
tests hold the MEDIAN across several picks to the bar, not every single
one (real per-note variance from choosing one representative per
cluster, not a bug). What doesn't fit: NES DPCM (a real sample channel) — the 2A03
capture never logs its registers in the first place, so no rip this
module has seen carries DPCM facts to extract; would need real sample
extraction like PSX/N64 if a capture ever adds it. GB pulse/noise's
envelope is only approximate at low volume (the DMG DAC's "off" state
doesn't scale with volume the way NES's does) — a minor timbral
softening, not fixed. Not run through export.mjs's SF2/SFZ by ear, not
published to the archive — scratch/ only (same gaps as the entries
above).

## Recording looped instead of growing the song — FIXED on the overnight branch (2026-09-26)

Josh's son: new song (two bars), MIDI keyboard + arpeggiator, ●, the
take wrapped onto bars 1–2. Cause: the transport's loop segment (0 →
song end) also applied while recording. Fix: an open-ended segment
while ● is armed (NIGHT-ROLL.md "Recording past the end"). Needs a
real-keyboard test by the son; vm test covers the segment math.

## ROADMAP — the whole remaining list (written 2026-09-26, end of a long day)
## PHASE 0.5 AUDIO SPIKE — DONE 2026-09-27 MORNING: GO

Throwaway Capacitor 8 shell at ~/work/ff/nightroll-shell-spike (not in
the repo; notes + results in its spike-notes.md), loading the Pages URL,
on Josh's iPad Pro 13" M4 via Xcode 26.6. Passed: sound, NES/SNES/GB chip
audio "perfect", timer interruption resumes by itself, dictation then
Play (last night's Safari failure!), audio file as a track, persistence,
bridge over Tailscale + GitHub, WebGPU. Failed: the Control Center bell
mutes Web Audio (known WebKit behavior; fix = a silent media element
held open in shell mode or a native session hold). Skipped: AirPods,
hardware keyboard (none). Bug seen: a wrong "newer save exists" dialog on
Threnody II after relaunch (repo stamp 2026-09-26 12:31 < the draft; the
fresh install likely stamped the draft before the annotation file
loaded) — fix in loadSongInner/saveDraft. Apple Developer Program:
enrolled. Next: Phase 2, the real shell (Files-app storage, icon, name,
TestFlight). (Since done: support email nightrollapp@gmail.com; four starters in albums/starters; icon = the original, afb518c. Current list: APP STORE — WHERE IT STANDS, top of this file.)

## SONG ORGANIZATION — JOSH'S ANSWERS (2026-09-27 evening)

Proposal: docs/song-organization-proposal.md. His rulings on its
questions: 1 ASK FIRST before making a local copy of a published song
(not silent); 2 mirror the local tree on GitHub (default); 3 console
folders as parents, move the imports AND Final Fantasy I under nes/ in
one batch (his addition); 4 DO NOT merge nightroll/ — "I can move them
on my own. I'm not ready for some of those to be official
compositions"; 5 iPad Save always writes Files, no checkbox; 6 Save
never publishes; 7 the three songs in compositions/ are finished Night
Roll songs (NOT Logic exports — the doc was wrong, corrected), keep
them protected; 8 the two test rollnotes deleted, the Cool B Maj
journal moved beside its song (done, this commit). Stale leftover:
nightroll/cool-b-maj-with-b-part.notes.txt (an older dump of the moved
song; the current one is in compositions/) — delete on his word.
Build order per the doc: wording → Save with folders + mirrored
publish → Open LOCAL/PUBLISHED → iPad Files → the one batch of moves.
DONE (evening): phase 1 — Open as LOCAL / PUBLISHED with folders by
path, Commit → Publish wording, publish buttons name their destination
(branch `folders`, merged). Phase 2 also DONE: New makes "Untitled N"
(local/, editable, never publishable); Save asks folder + name (own
folders ∪ repo folders, New folder…, nested paths allowed); Save As and
Move to… go to any folder; a never-published song moves on the device
only; editability by folder (READONLY_DIRS); build_manifest walks any
depth. Phase 3 DONE too: the iPad Files mirror (every Save also writes the
song into Files; the checkbox and the Files "mode" are gone; the
Settings row is one sentence) and "✎ Edit here" (a published song of
his with no local copy on the device asks first, then makes the local
copy). The batch of moves is MERGED (Josh: "Console folders go", 2026-09-27
evening; main 027ea97, iPad rebuilt): FF1 + the four imports under nes/ snes/ game-boy/, old
links and device keys remap at boot, new captures land under their
console, captures read-only by marker. Every device must load the new build once before publishing (a
publish from an old build resurrects the old path) — Josh's Mac
browsers included; the import sheet
proposing a console folder for new imports; notes.txt duplicate in
nightroll/ (cool-b-maj-with-b-part) on his word.

## OPEN DESIGN QUESTION (Josh, 2026-09-27): where saves live on the iPad

The Files checkbox in Settings (Saving tab) is the desktop folder mode:
on, Save writes into Files → On My iPad → Night Roll and Publish is
BYPASSED. Josh read it as "everything in Files until I hit Publish" and
found it confusing; then: "I would like everything that I do to be
saved locally and up on GitHub … I think we need to think through it
some more." Not the same as the folder mode (which exists for people
with no GitHub account). Candidate: Save writes a visible copy into
Files always (a mirror, never read from), Publish still goes to GitHub;
the checkbox then means only "no GitHub". Decide with Josh before any
code; until then the box is documented as-is (help sheet, folder entry).

## STARTERS (2026-09-27): four public-domain pieces

Bach Prelude in C (piano, tracks arpeggio/tenor/bass), Gymnopédie No. 1
(full 78 bars, verified against Mutopia's edition), Für Elise (A
section, 31 bars incl. the written-out repeat), Moonlight Sonata first
movement. Three are written by a script that holds the notes bar by bar: tools/make-moonlight.mjs,
make-bach-prelude.mjs, make-fur-elise.mjs (tests/starter-sources.test.mjs ties the .mid to them).

Where the notes come from (2026-12-30, #3914 and #3921), the licence as the source states it. The scans are on Wikimedia
Commons, which marks each "Public domain"; the links stand in the scripts:

| Song | Source | Compared with |
|---|---|---|
| Moonlight, 1st mvt | First edition, Vienna, Gio. Cappi, 1802 (plate 879), scan BnF btv1b10074465f | Durand 1915 |
| Prelude in C | Bischoff's critical edition, Leipzig, Steingräber, 1883, pages 8-9 | Bach's fair copy (bars 1-21) and Mutopia-2011/09/12-5 ("Public Domain"): equal |
| Für Elise, A section | Beethoven's Werke, Breitkopf & Härtel, 1888, Serie 25 No. 298 | Mutopia-2015/08/18-931 ("Public Domain"): equal; the first print of 1867 has two slips |
| Gymnopédie No. 1 | "entered from the score" (which one is not recorded) | Satie's own edition, Paris, 1895, scan BnF btv1b520000770, and Mutopia-2014/12/14-37 ("Public Domain"): equal, all 78 bars |

Until #3921 the Prelude was written out from a chord table (bars 1-17 an octave low, bars 33-34 the old figure) and Für Elise
lacked six left-hand notes in bars 21-23. The Prelude has 35 bars: Schwencke's extra bar after bar 22 is not Bach's. Known drift: albums/manifest.json's imports albums are
in in-app order, `node tools/build_manifest.mjs` would re-sort them —
the starters were inserted by hand to avoid a 300-line reorder; decide
whether the tool or the app owns the order.

## QUEUE (2026-09-29, the order Josh approved)
SNES NOISE-VOICE FIX APPLIED (2026-10-01): 11 of 12 published songs had their fake
"drums" track renamed/merged back to its real voice by tools/spc-undrum.mjs (every
note verified identical against HEAD by an independent check). final-fantasy-6/blazing-fire
DONE too: the tool parsed without {trust: true}, which trims an unterminated note
(voice1, 22156 → 15360); fixed, re-run, verified identical — all 12 done.
DONE 2026-09-30 — FOOTER v2 TWEAKS (Josh, 2026-09-30 ~22:45, after using it):
Footer right-group push (Publish back on the bar before ⋯ More), ⋯ More
dropped VIEW and KEY SIGNATURE (View ▾'s own Tracks/Score and the LCD key's
tap-to-edit cover both — nodes kept hidden for the code/tests that still
drive them by id), ⋯ More promoted to a real window (makeWindow, dockable,
remembered position). Help sheet + HELP.md updated (the `key: picker` FEATURES
keyword now points at the transport display). tests/night-roll.test.mjs: new
footer-markup test; tests/e2e/docking.spec.mjs WINDOWS gained "moresheet".
See NIGHT-ROLL.md "Footer v2 tweaks (Josh, 2026-09-30, after using it)".
(He also found the Mixer and likes it.)
PS2 UNPARKED 2026-10-01 (Josh: "continue to work on PS2 stuff then"). Was: PS2 PARKED (Josh, 2026-09-30 ~21:55: "we're spending a lot of money on it…
I never even played FFX… just do whatever you think is best"). Finishing
only what protects every console: the OOM crash fix + import recovery, and
the streamed player (step 3, default off). PARKED until he asks: FFX ch30/31
no-instrument rule (his M/mute ear test is optional), Q1 FFX pitches,
FFX/Dark Cloud tuning, streaming steps 1a/1b/1d/1e/4/6.
DONE 2026-10-01: streaming step 5 ("auto") — streams a song ONLY where the
whole-render plan for it would downgrade (mono/a lower rate) or refuse;
default stays "off" either way (he hasn't A/B-listened to stream mode for
real yet — item 5 of the weekend list). See docs/streamed-render-plan.md
step 5, NIGHT-ROLL.md "'auto' (2026-10-01...)".
FFX CHANNELS WITH NO INSTRUMENT (Josh's ear, 2026-09-30, Challenge ch 30
"sticks out like a sore thumb" vs the game on YouTube): the BGM tracks have
notes but never a program change (0x20) — Challenge ch30/31, Hurry!! ch14,
Djose Temple ch9/12, Tragedy ch11. tools/ps2/bgm.mjs parseTrack defaults
them to program 0 (to stop silence) — an unvalidated guess, now known wrong
for ch30. Research (2026-09-30): no source documents it. VGMTrans emits no program
for such a track (implicit MIDI 0, same as ours); 0x60 is a common init
flag (775 uses, 773 on tracks that DO get 0x20) — not the answer. Two
generic candidates: (a) program 0 (today), (b) the driver never sounds a
voice with no instrument → silence. EAR TEST for Josh: mute ch 30 + ch 31
(M) in Challenge and compare to the game recording. If muted matches, the
rule becomes "no 0x20 → silent + a capture warning" for all 6 channels.
DONE 2026-09-30 (Josh's ruling that evening, replaces Q4's one-tap/no-form
detail): the capture's header button is "✎ Edit" (renamed from "✎ Make it
mine", `#makeitminebtn` id unchanged); it opens the "Edit a copy" sheet
(reused Save As form, `openSaveForm("editcopy")`) — Name defaults to the
song's title (editable), folder to `my-covers/` or the last one used, same
picker Save As has; confirm forks the copy the same way `makeItMine()`
always did, clash-suffix included. Captures/starters stay locked; the copy
is the editable one. Help sheet/HELP.md, the FEATURES drift keyword, and
the makeItMine tests (now driving the sheet: default name, a custom name,
clash suffix) all updated — see NIGHT-ROLL.md "Origins, RULES...". Also
done: the header never overlaps now — `.hdrleft`/`#songcrumb`/`#nowchip`
are real flex items (was `position:absolute` guessing widths), the crumb's
folder shrinks before its title, the Claude status chip goes icon-only
before it would crowd the title (NIGHT-ROLL.md "Header layout"); Settings
tabs scroll horizontally instead of disappearing before the content
(NIGHT-ROLL.md "Settings sheet: tabs scroll"). Browser-verify at 1376 and
1024 px with a right dock open still owed (not done from this session).
DONE (4cd9768) SMALL (P1 builder, 2026-09-30): the Publish sheet's "edited since publish"
check (draftFingerprint/pubCompareDraft ~L15336) special-cases tempo baking
but not meter — a meter-only edit may not show as edited until published.
EAR CHECK (2026-09-30): on the iPad, FFX Challenge now renders mono at
24 kHz to fit 600 MB (was 1.9 GB stereo 48 kHz → killed). Josh's ear decides
whether that's acceptable until the streamed render lands.
DONE (25cab92: the tap uses the instrument sounding at that note) BUG (Josh's ear, 2026-09-30 17:57, FF7 "You Can Hear the Cry of the
Planet"): choir/human-voice parts sound right in playback but a TAPPED note
sounds wrong. PS1 already has a console tap preview (tools/note-preview.mjs
renderOneNote, chipPreviewCache ~L9677) — so find why these voices miss it:
fell back to synth (log which path played), or findTemplateNote picked the
wrong program/sample for the track. Fallback idea if the one-note render
can't match: play a slice of the track's rendered buffer at the note.
DONE 2026-09-30: the AI message box is on its own full-width row, buttons
beneath; ~4 lines, grows to ~8, then scrolls (browser-checked at a 700 px dock).
AFTER THE BUDGET FIX (2026-09-30, Josh asked how Logic handles big songs):
stream the console render like a sampler — render ~10–20 s chunks just ahead
of the playhead, mix non-soloed tracks to one stereo bus, keep per-track
buffers only for tracks being muted/soloed, free behind the playhead. Whole-
song all-tracks buffers (1.9 GB for FFX Challenge) become the exception
("freeze"). Report peak memory before/after.
DONE (Josh via Ask, 2026-09-30 17:19, shipped 2026-09-30): every message to a
Claude bridge backend (♪ song, ✦ Ask, ⌨ Terminal) carries a "New since your
last message:" block so he never copies/pastes: NEW ⚠ errors (+ [debug] when
Debug log is on) and NEW setInfo status lines since his last message in THAT
chat, each capped at 20 lines/"(+N older)"; ✦ Ask/⌨ Terminal (no song context
of their own) also get a compact open-song line (title, path, published/
local, view, cursor bar.beat, playing/paused) reusing the song chat's own
wording. Per-chat "seen up to id" cursor (askSeenKey/askSeenAdvance,
localStorage, device-local) advances right after a send. Mark-as-read: a
cross-chat watermark (askSeenMax) drives the ⚠ badge (now shows UNREAD, not
total) and greys already-sent lines in the ⚠ Messages sheet. Learning mode is
the law: every logged line is tagged with the mode active when it was pushed,
and a Learning-mode build drops anything tagged Normal, whatever it says —
tested (mode-switch mid-session). askContext/askTerminalContext,
NIGHT-ROLL.md, help sheet, 6 new tests ("P7 bridge context" in
tests/night-roll.test.mjs). QUEUED, not done here: the Status window
(#infosheet) still shows only the current message (no history/grey/unread
count) — its 2026-09-29 test pins tapping it to reveal infoFull byte-for-byte,
and giving it the same treatment as the ⚠ sheet needs that contract
renegotiated first.

1. DONE: window manager phase B (drag-to-dock, tabs, Status not
   dockable, near-full divider). Josh (via Ask, 20:52): "really happy
   with the docking as it is" — NO more window-manager scope beyond
   what's built.
2. DONE: Renaming a song keeps its unpublished recording (`idbAudioMove` in
   `renameLocalKeys`, beside `idbDraftMove`).
3. BUILT, awaits Josh's ear (lock the iPad mid-song, synth song): Background playback skipping: schedule further ahead while
   `document.hidden` (the pump's 0.6 s look-ahead). Own build; ear test
   on a synth song.
4. DONE: Publish window: every row gets Open / Publish (that song only, as a
   job) / Revert (in-app confirm). Open no longer needs a draft.
5. DONE: Album links: the URL holds the album during album play;
   opening it shows the album ready; one Play tap runs it.
6. BUILT (needs the bridge restarted + the iPad build; Josh tries it): Camera button in the AI panel: send a screenshot of the app through
   the bridge (Josh: "I wish there would be a way for me to send you
   screenshots from the app itself").

7. DONE: Breadcrumb says Published or Local first (Josh via Ask, 2026-09-29):
   "Published › SNES › Final Fantasy 4 › Song" / "Local › Night Roll
   Sketches › Song"; the word never truncates, the folder/title does.

8. DONE: Play waits for the song (Josh, 2026-09-29: "the play button
   should not even be enabled until everything is loaded … once it hits
   100% it turns into the regular Play button"). ▶ disabled with a
   percentage while the chip source is found/fetched/rendered, song
   soundfont/game voices decode, audio clips decode; songs with nothing
   to load never flash disabled; a failed load enables Play and says why
   (synth fallback); a tap during loading does not queue a play; album
   auto-advance waits the same way. No modal. (Stopgap shipped: play()
   waits on chip.resolving.)
9. BUILT (vm tests green; not yet browser-verified or pushed): "What is
   Claude Code doing" status (Josh via Ask, 2026-09-29: "I wish I had a
   way to see what Claude Code was working on from here"). `claude-bridge.mjs
   --status "…"` (`--status ""` / `--status-clear` clears) stores one
   current line + the last 10 with times (`status.json` beside
   `inbox.json`); GET/POST `/v1/status`. The app shows it as a quiet strip
   atop the general chat and a "Now: …" row in ⏳ (always), piggybacked on
   the 60 s inbox poll and on open; tap for Recent (last ~10 + the last 3
   commit subjects from origin/main, fetched at most every 5 min). Nobody
   is calling `--status` yet at real steps (start, tests, pushed, iPad
   build) — that's the next wiring, once Josh has tried the strip.

10. DONE: AI panel at narrow dock widths (Josh's screenshot, 2026-09-29): below
    ~360 px the input goes full width with Speak / 📷 / Send in one row
    under it; the dock pill shortens to "Right ▸" (full text as its
    aria-label); tabs don't stack. Low priority.
11. FIXED (drawScore ignored skipCursor, so the cached scene kept a baked
    playhead and the overlay drew a second at roll geometry): Score view, playing: two gold playheads with ruler triangles (bar 1
    ~1.1 and bar 2 beat 1) — a ghost of the play-start or a stale frame?
    If intended, make it look different (thin, dim, dashed).

12. DONE: Each view keeps its own zoom + scroll (Josh, 2026-09-29): Roll →
    Tracks → Score → Roll lost a fully zoomed-out roll (33 bars → ~6).
    Per-view {zoom, x, y} saved on switch, restored before
    buildScoreModel/clampView can clamp it; views independent.

(The close guard below is moot since save model B: every edit is kept, nothing to lose on a song switch.)
(Leftover-recording cleanup: PARKED on purpose 2026-09-30 — under save
model B a Version can reference a recording, so deleting "orphaned" bytes
on revert/delete would break going back to that version. Needs a
reference count across versions first; only disk space is at stake.)
(Copyright + license line in index.html's header: already there.)
Queued, not now: the close guard ("SAVE CHANGES TO <song>?" on song
switch); delete leftover recordings on song delete/revert; two timeline
views at once.

PARKED (Josh: "I wouldn't want to think about it right now"): locking
published/imported songs' music. Two options on the table: (a) the
notes are set in stone, only annotations edit; (b) editing makes a
personal copy. He leaned toward locking both kinds.

## DAW WORK ORDER (Josh via Ask, 2026-09-29: "Can we start working on this stuff") — (a) DONE, (b) DONE (M silences + dims, S solos, H hides; all saved in track: annotations); metronome follows the song by default; ⏱ toggles, ⚙ settings; (c) DONE: the Apple Pencil grabs/draws at once (Settings → Other to turn off), fingers still dwell; (d) DONE: Return/K/C/R/⌘←→, ⌘A, ⌘X, ⌘D; (e) DONE for track changes (voice/color/vol/pan/M/S/H are ⟲ steps) — undo across song switches NOT done on purpose: entries hold note indexes that a reopened draft renumbers (setSong's comment); would need identity-keyed entries; (f) DONE: a note tap leaves the playhead alone (Settings → Other restores), + Note anchors at the tapped note; (g) DONE 2026-09-30: recording keeps what you played by default (raw, no input snap) — Settings → Other → "Snap while recording" (off by default) restores the old always-snapped input; a new Q Quantize command (edit row, Edit ▾, hardware key Q) snaps the selection afterward, 100/75/50% strength, optional "also quantize note ends", one ⟲ step (reuses selEditApply's mod/batch undo, same as divide/nudge/transpose). tests/night-roll.test.mjs: raw off-grid start, the pref restoring snap, and the quantize strength/undo behavior.
(a) count-in from anywhere + one-tap metronome · (b) mute/solo silence
only, saved with the song (track: annotation; hide stays separate) ·
(c) Pencil draws/edits instantly, fingers navigate · (d) keyboard
shortcuts + Select All / Duplicate · (e) undo coverage · (f) selecting a
note doesn't move the playhead (maybe a pref) · (g) raw recording +
Quantize. Save model (#1): advisor drafting 2–3 models for his ruling —
build nothing until he picks. iPad CoreMIDI plugin: DONE 2026-09-30 (Web
MIDI already works in desktop browsers — his son used it on a MacBook;
the iPad's WKWebView has neither, so the CoreMidiPlugin in night-roll-app
ios/App/App/AppDelegate.swift bridges a keyboard plugged into the iPad —
one MIDIClient + input port, connects every source, reconnects on setup
changes; running status expanded native-side; index.html's initWebMidi
picks Web MIDI or the native bridge automatically and both land in the
same midiMessage()). NEEDS JOSH'S TEST with a real keyboard on the iPad —
untested on hardware.

## DONE 2026-09-30: a console voice that fails to load says why; ▶ retries
Josh: "sometimes the instruments never load" (▶ enabled at once, synth,
no error). A lookup that FAILS (album info didn't load, the console file
or library didn't download, the render threw) now sets chip.fail with the
reason, shows "⚠ the console voice didn't load: <why> — tap ▶ to try
again", and the next ▶ re-runs the lookup (the ⏳ gate then waits for it).
Debug log (Settings → Other) lines "song open: console source …" say
which path ran. A song with no console source at all still plays synth
without a warning. If it recurs, get the Debug-log lines from Josh.

## PHASE 1 + PHASE 2 DONE 2026-09-30: THE FILE'S OWN LABELS vs THE LEARNER'S ANSWERS (Josh, 2026-09-30 08:41) — the tempo ruling still open
Spec: docs/declared-vs-learner-spec.md (advisor). Today: his answers never
reach the .mid (good); but import DROPS the file's key label, keeps only
the file's LAST meter, notes.txt leaks the file's meter in Learning, and
Normal's import seeds annotations without a tap (rule break). Build: keep
the file's labels as a `source` record (draft + .mid, verbatim); his
answers annotations only; an on-demand "Check vs file" in ☰ Notes (KEY /
METER) — Learning never reveals the file's value.

Phase 2 (spec "B"): the REST of a foreign file — text/copyright/
instrument-name/lyric/marker/cue metas, extra track-name metas, program
changes, channel pressure, pitch bend, every CC but 10 (pan)/70 (duty, and
only for a non-foreign parse — a foreign file's CC70/poly aftertouch are
never read as chip duty/envelope), SysEx, and empty tracks (e.g. the
conductor's own name/text) — now rides along too, verbatim, per original
track, as `source.metas`; both writers (index.html's writeMidi,
tools/nsf/midi-write.mjs's writeSongMidi) re-attach a track's raw events by
its ORIGINAL index (`tr.srcIndex`, set at import — never by name, so a
rename keeps them and a delete drops them), and merge an originally-empty
track's events into the written meta/conductor track since it was never a
Night Roll track a delete could apply to. No UI anywhere reads
source.metas (markers/lyrics/text stay the composer's own analysis,
preserved not displayed, same as Phase 1's key/meter labels). Docs:
NIGHT-ROLL.md "P2 phase 2". `npm test` green, full suite.

RULING FOR JOSH (later, not blocking): the two publish paths write
different tempo maps (baked tempo: annotations vs base) — which is right?

## AWAITS JOSH'S EAR: FFX pitches after a fresh capture (2026-09-30)
The gated re-capture refused FFX: 4 songs come out at different pitches
from today's PS2 pipeline than when first captured — Blitz Off (a part
85→38, others 52→50), Hurry (a track 67→60), Ominous (74→62), Welcoming
of Maester Mika (64→56). The pipeline's pitch handling changed since
(wd.mjs key ranges, held bends). Which is right is his ear's call: play
the published song vs a fresh capture (I can put the fresh ones on a
branch/preview). Separately DONE: 5 FFX songs (Blitz Off, Assault,
Challenge, Other World ×2) moved off the drum channel with identical
notes (71bba3b) — the OLD writer wrapped a 25th+ track onto channel 10.

## NEEDS JOSH'S RULING (not blocking): annotations file format v2 (FORMATS AUDIT #3)
.rollnotes.json is JSON wrapped round a text grammar (unknown kinds of note
are silently dropped by an older app; version still 1; no schema). The fix
(typed fields, version 2, keep unknown fields) would REWRITE every
annotation file on its next publish — a one-way change to his data, so it
waits for his yes. Plan when he says go: a v2 reader that still reads v1,
write v2 only for songs he edits, a JSON Schema in docs/.

## DONE 2026-09-30: every capture album re-captured through the shared MIDI writer (FFX excepted — its fresh capture changes pitches; awaits Josh's ear)
PS2 (FFX, Dark Cloud) and all six PS1 re-captures were REVERTED: the new
writer used each note's capture channel, and a console voice number that
mapped to MIDI channel 10 put melodic parts on the drum channel (Josh:
"the entire album … really bad"). Fixed in both writers (only a kit track
may use channel 10) with a test. NES / Game Boy / SNES re-captures were
clean (scanned: 0 affected) and stay. Verified the fix on a scratch FF7
re-capture: 90/90 songs with IDENTICAL notes to the published ones, 0 on
channel 10. PS1/PS2/N64 resumed 2026-09-30 with a GATE (tmp/
recapture-writer2.sh): an album commits only if every song's notes equal
the published ones and nothing melodic is on channel 10.
(Original entry:)
So published songs get back the pan / duty / envelope data the old writer
dropped (FORMATS AUDIT #1). One push per album, only existing .mid files
replaced, annotations untouched (tmp/recapture-writer.sh). Skipped: FF1
(pipeline-written, already carries duty; Josh's annotations), and albums
whose rip isn't on this Mac: Chrono Trigger, FF4, FF5, Mega Man 2, TMNT 2,
Final Fantasy Legend — re-download their rips to include them.

## AWAITS JOSH'S EAR: other apps' audio (2026-09-30)
YouTube stopped the moment he switched to Night Roll: the page asked
WebKit for a "playback" audio session (doesn't mix) when the audio engine
was created on the first tap. Now "ambient" (mixes) until Play or the
metronome, "playback" while playing, back to "ambient" on Stop (not
mid-album, not off-screen). Test: YouTube playing → open Night Roll (keeps
playing) → Play (YouTube pauses) → Stop. ALSO re-check background play
(lock the iPad mid-album). If audio goes wrong: revert this one commit
(iPad audio known-good rule).

## DONE 2026-09-30: MODEL PICKERS IN THE ⌨ TERMINAL TAB (Josh, 2026-09-30) — the terminal session reads GET /v1/terminal-prefs before each Agent launch
"I should also have the ability to change the model from here … the
advisor's model and any sub task models." Two pickers in the Terminal
tab — Advisors (read-only reviews) and Builders (implementation agents):
Opus / Sonnet / Haiku / Fable — stored on the bridge (GET/POST
/v1/terminal-prefs); the terminal session reads them before every
Agent launch. The terminal session's OWN model can't be switched
remotely (Claude Code's /model, typed at the Mac). The Ask tabs already
have their model menu (claude-code-opus/-sonnet/-haiku/-fable).

## ARCHIVE MOVE — WAITS ON JOSH'S GO, tomorrow, needs his token change
Prepared on branch `archive-to-joshcough` (e23a2bf, pushed, NOT merged):
Night-Roll-App/nsf-archive → joshcough/night-roll-archive (the name the
app's "create mine" already uses). The branch has the new defaults, a
read fallback to the old raw URL, and a second optional "Archive token"
in Settings → GitHub. The exact steps (a–e) are in that branch's
open-items. In short, for Josh:
1. GitHub → Settings → Developer settings → Fine-grained tokens → new
   token, resource owner joshcough, only the archive repo, Contents:
   read and write.
2. Keep the main token (resource owner Night-Roll-App, night-roll,
   Contents: read and write).
3. Say go: I transfer + rename the repo, merge the branch, build the
   iPad; he pastes the archive token into Settings → GitHub.

## PRIVATE REPO / PROTECTION — ADVISOR (2026-09-29; Josh: "am I being overly cautious?")
Verdict: now nothing; stay public. Pages sites are always public (the
served index.html is downloadable); Pages from a private org repo needs
GitHub Team ($4/mo/seat) — and private CI gets ~3,000 Actions min/mo
(check `gh run list` durations first). Songs + nsf-archive must stay
public (tokenless raw fetches, share links, README list, the iPad app).
Minify/obfuscate: skip (hours to undo; breaks one-file/no-build, harness,
readable iPad traces; the IPA is a zip anyway). Real protection: LICENSE
is PolyForm Noncommercial (792e432 — close any stale "awaiting his yes"
line), add a copyright/license line to index.html's header, one-time
secrets scan (DONE 2026-09-30: night-roll and the archive's full
history — no GitHub, Anthropic or AWS tokens), maybe a
"Night Roll" trademark search before marketing. Bigger legal risk: the
game-music archive (DMCA; Apple review) — decide at App Store launch
with TWO PRODUCTS (store edition without rips?). At launch, optional:
code repo private on Team + songs in their own public repo (songsRepo/
analysisRepo settings already separate; APP_REPO, shareLinkFor,
README target change once). What private WOULD hide: the design docs
and roadmap (NIGHT-ROLL.md, open-items.md) — Josh's instinct is right
for those, not for the code.

## AI SESSION CONTROLS — DONE 2026-09-30 (Josh via Ask, 2026-09-29 23:21–23:23)
The general bridge session was at 172 turns; the app's Clear chat only
cleared this device's log and never told the bridge, so the same Claude
session kept being resumed and growing. Built exactly as scoped:
1. Clear chat really resets: DELETE /v1/sessions/<key> drops that key's
   session id in sessions.json — the next turn starts a brand new Claude
   Code session (a fresh --session-id, never --resume); .ask.md and the
   inbox untouched. The app's Clear chat (after its existing confirm)
   calls it whenever the backend is the bridge.
2. Compact: POST /v1/sessions/<key>/compact runs the REAL `/compact` slash
   command non-interactively — `claude -p --resume <id> … "/compact"` —
   verified against a live throwaway session first; no summarize-into-a-
   new-session fallback was needed. Its stream emits a `compact_boundary`
   line with the exact before/after context size (pre_tokens/post_tokens),
   which the endpoint returns as-is. App: a **Compact** button beside
   Clear chat (in-app confirm), status line "compacted: 172 → 1 turns ·
   ~24k → ~3k tokens".
3. Usage per chat tab: the bridge sums each turn's stream-json "result"
   event (usage.input_tokens/output_tokens/cache_read_input_tokens/
   cache_creation_input_tokens, total_cost_usd — the real field names,
   found the same way) into sessions.json; GET /v1/sessions/<key> →
   {turns, tokens, cost}. App: a line under the tab strip, "N turns ·
   ~Nk tokens · $N.NN", hint "— long, Compact saves tokens" past 40
   turns; refreshed after every reply and on tab switch.
4. Plan-quota %: exposed for free — every turn's stream-json (and
   /compact's) already carries a top-level `rate_limit_event` line with
   this account's five-hour and seven-day utilization, no extra `/usage`
   call needed. Bridge keeps the last one seen; GET /v1/status returns it
   as `quota`. App shows it once, in ✦ AI's Recent (tap the Now: strip):
   "plan usage: N% this session · N% this week".
5. Visible only with the Claude Code bridge: askCaps now carries
   `sessions` (from /v1/status's new `sessions: true`, also added to
   /v1/jobs), gating the usage line, Compact button, and the plan-quota
   line — LM Studio/Ollama users never see any of it.
Files: tools/claude-bridge.mjs (sessionFor/sessionUpdate usage fields,
recordQuota, runCompact, the /v1/sessions/:key(/compact) routes); index.html
(#asksessionline, #askcompact, askSessionRefresh/askSessionRender,
the Clear chat and Compact handlers). Tests: tests/bridge.test.mjs (usage
accumulation, DELETE really resets to a fresh --session-id, compact's
exact before/after, a chat with no session yet is zeros not a 404).
NIGHT-ROLL.md "AI session controls"; help sheet "Session usage and
Compact" + FEATURES drift keyword.

## LEARNING vs NORMAL MODE — P0-P4 SHIPPED 2026-09-30 (advisor, 2026-09-29; build after the save model)
P0-P3 built as one change set: appMode()/ff1roll-mode + migration (early
boot block), P1 lasso chord auto-names in Normal, P2 MIDI import writes
timesig:/key: annotations in Normal only (tempo always applied — never
gated, it's the playback map not a discovery), P3 estimateKey
(Krumhansl-Schmuckler) + sfShownAt/keyNameShownAt route every display
call site (spelling, score key sig, degrees, find:, ◯5, LCD "Gm~", the
keysel "estimated — tap to set" label + Set-this-key button). Learning
never calls estimateKey (spy-tested). Tests: harness.mjs/e2e helpers pin
Learning by default so the existing suite is unaffected. Help sheet +
FEATURES keyword + NIGHT-ROLL.md section done (see its "Learning / Normal
mode" section for the full writeup).
P4 SHIPPED 2026-09-30 (built by a delegated Sonnet session, plan-then-
delegate): ASK_SYS split into shared BASE + RULE_LEARNING (yesterday's
"THE RULE…" paragraph, verbatim) / RULE_NORMAL ("Answer music questions
directly…"), picked by a new askSys() at send time — replaced every read
of ASK_SYS (askRun, askEstimate, askTakePrompt/✦ Fill). askContext/
askSpanNotes: Learning is BYTE-IDENTICAL to before (golden-snapshot test
+ the existing estimateKey spy, now covering askContext/askSpanNotes
too); fixed the leak where askContext read #keyunset's live label
(factored into a new keyLabelState(), reused by finalizeNotes so there's
one computation, not two) — Normal now states "key state: declared X" /
"estimated X (Krumhansl, confidence c)" / "undetermined…", plus a bare
"mode: normal" line (absent in Learning — that absence IS the bridge's
convention now, see below); the lasso line names the chord in Normal
("— chord: C (no 5th)") via the same nameChord() as P1's selection strip,
unchanged in Learning; askSpanNotes spells by the estimate and says so
in its header when Normal has nothing declared over the span. The
welcome bubble and the general-chat tutor-rule line are per-mode text.
tools/claude-bridge.mjs's BRIDGE_SYS_READ/FULL swapped "keys and analyses
are the user's discoveries" for the mode-line convention ("no mode line
= learning" — older app builds stay safe by construction). Help sheet
"House rules" dt + FEATURES keyword + NIGHT-ROLL.md's P4 writeup done.
Six new tests in tests/night-roll.test.mjs (search "P4:"). Browser-verify
+ push still needed for P4, same as P0-P3 below.
P6 BUILT 2026-09-30 (not yet browser-verified/pushed): Normal-only View ▾
→ "🔍 Analyze ▸" — a dashed/outlined VIEW layer on the roll (below the real
section/chord bands), never written to rollnotes. Per-bar chords reuse
bsInferTimeline (all non-drum tracks, seedRng pinned to the top-scored
candidate for determinism) + nameChord (on the real sounding pitches, not
bare pitch classes, so inversions read correctly); key is ONE whole-song
region reusing estimateKey() as-is (the spec's "cheap else one per song"
fallback — a real per-8-bar window would need a second K-S census
implementation). Off every session by default; a song change or a flip to
Learning (applyMode()) turns it off at once and cancels any pending
debounced recompute (saveEdits() schedules one, 400ms, on note edits —
never per frame). Tap a band to Adopt it (writes chord:/key: through the
usual annoSnapshot/pushUndo("anno") path, one ⟲ step) or, from a chord
band, Adopt all chords (every pending band, still one ⟲ step). Fixed a
latent harness gap while testing: applyMode() wrote document.body.dataset
unconditionally, and the vm harness deliberately has no document.body (its
own "vm harness" sentinel) — guarded, no behavior change in a real browser.
Tests: search "P6" in tests/night-roll.test.mjs (Learning absence + spy on
bsInferTimeline/estimateKey, Normal C-F-G-C fixture, mode-flip-cancels-
debounce, Adopt/Adopt-all undo-step counts, notes.txt/askContext
untouched). Help sheet "views" dt + FEATURES keyword + NIGHT-ROLL.md's P6
section done. NOT done: browser-verify (screenshot) + push.
Learning = today (nothing volunteered; Ask AI hints). Normal = keys,
meters, chord names shown (estimates marked "~"/"estimated"; never
written as annotations without a tap). One device-global switch: View ▾
"🎓 Learning mode" + Settings → Other. Default: a device with existing
Night Roll prefs → Learning (Josh's Mac + iPad); a fresh install → Normal.
~15 hiding places inventoried (keyunset/"not set (C)", LCD "C?"/"4/4?",
sharp spelling, score key sig, degrees, find:, ◯5, Chord?, Check labels,
Ask's ASK_SYS/askContext/welcome, bridge prompt). Lasso chord naming is
free (nameChord exists); the key needs a new estimateKey (Krumhansl–
Schmuckler, ~30 lines). Build: P0 plumbing (harness + e2e pinned to
Learning FIRST) · P1 lasso chord · P2 meter/labels (+ Normal imports
write file timesig/key) · P3 estimateKey + sfShownAt · P4 Ask per mode ·
P5 docs · P6 Normal "Analyze ▸" (built 2026-09-30 — see the P6 writeup above).
NEEDS JOSH (his rulings): (1) the CLAUDE.md "Keys/analyses" rule gets a
scope — proposed: "Learning mode is the law … Normal mode (other users,
one device switch) may show keys, meters and chord names, labelled as
estimates, never written without a tap, never leaking into Learning or
repo files; Claude sessions with Josh follow Learning rules regardless."
(2) should a MIDI file's own meter/key be applied on import in Learning
too? JOSH RULED (23:09, his words via Ask): "you have to determine the meter
by reading the music; there's no way we should tell them this song is in
3/4 or 6/8." Learning: an imported file's METER and KEY are neither
applied nor shown (the usual "4/4?" / not-set defaults; the file's values
kept as unrevealed data); TEMPO applies. Normal applies all three.
(1) DONE: CLAUDE.md reworded ("Learning mode is the law") — Josh gave
permission directly in the terminal, 2026-09-29.

## SAVE MODEL B — SHIPPED 2026-09-29: always kept; ⌘S = Save Version (music + annotations, last 20, device-local); File → Versions… (Go back to this keeps a "Before going back"); Publish separate; not connected = no Publish button, no ●; ✎ Edit locally without a confirm.
Also decided (Josh: decide, don't ask): metronome = tap ⏱ toggles the
click, a small ⚙ beside it opens settings; ✎ Edit locally happens on the
first edit with a footer notice, no confirm.
Follow-up decided (advisor, Josh asked 22:53): menu says "Save Version"
(⌘S), never plain "Save"; status "Version saved — only on this iPad";
"Versions…" beside it; "Publish…" keeps its word with a subtitle ("to
GitHub" / "to folder <name>"). Footer Publish (N) shows only when GitHub
or a folder is connected AND N > 0; Publish… always in File (unconnected:
the sheet says how to connect). ● = not published yet (music,
annotations or chat); only Publish clears it; hidden when nothing is
connected (a local-only user's work is always kept; Versions are the
save points).
(Advisor notes:)
Verified: Save (⌘S) checkpoints MUSIC ONLY (annotations not saved, not
shown by ●, not reverted); ● has three meanings; "Save" means a fourth
thing in folder mode; the Publish sheet's "edited since last save"
means since Publish.
A. "Everything is kept; Publish sends it": Auto-save always; Save goes;
   "Throw away my changes" / "Bring back my changes". S.
B. "Always kept, plus versions" (Logic/GarageBand): ⌘S = Save Version
   (music AND annotations, dated, device-local, last ~20); File →
   Versions… lists them + the published copy; going back keeps a
   "Before going back" version; Publish separate; ● = not published. M.
   (Recommended; A is a smaller first step toward it.)
C. "Save puts it in the repo": ⌘S publishes. Conflicts with his rule
   that publishing is deliberate. S–M.
Open question with it: does "✎ Edit locally" keep its ask-first confirm?
Stale wording list (help + UI strings, ~20 places incl. "Sync") is in
the advisor's report — fix it together with whichever model he picks.

## FORMATS AUDIT (advisor, 2026-09-29; Josh: "all that stuff is suspect … how do normal DAWs save everything about the song?") — #1-2 DONE on branch shared-midi-writer (2026-09-30); rest not built

Top findings, highest risk first:
1. DONE (branch shared-midi-writer, 2026-09-30). Imports used to LOSE data
   on publish: commitImports re-encoded captures with the app's writeMidi,
   dropping CC10 pan, CC70 duty, aftertouch envelopes and per-note channel
   the capture writer produced. Fix: ONE writer's logic — index.html's
   writeMidi is now a tested, byte-for-byte hand port of
   tools/nsf/midi-write.mjs's new writeSongMidi (it can't dynamic-import
   that module: writeMidi runs inside plain click handlers and the vm test
   harness, neither of which can `import()`, and there's no build step to
   bundle it in — see writeMidi's own comment in index.html). The
   draft-building call sites (import capture, dropped-MIDI-file import,
   openDraftDoc, forkCurrentSong/Save As, publishDraftSong) now carry
   tr.midiPan/offset and n.ch/duty/ve through to it too — the pan was
   being dropped a step before writeMidi ever ran. Old published capture
   .mids (already missing pan/aftertouch) are unaffected — nothing was
   re-published; next re-import/re-capture of the same source will carry
   them. tests/night-roll.test.mjs: writer parity + round-trip tests;
   tests/nsf.test.mjs's parity test TODO updated (duty now survives).
2. DONE (branch shared-midi-writer, 2026-09-30), same fix. writeMidi now
   writes a key signature (0x59) ONLY when the song already declared one
   (round-tripped from a file that had it, e.g. via tools/fix_keysigs.py —
   never invented, Learning mode is the law); track names are proper
   VLQ-length UTF-8 (a >127-byte name no longer corrupts the file;
   non-Latin-1 names no longer mangled — parseMidi decodes UTF-8 with a
   latin1 fallback, so every already-published name, all ASCII, still
   reads exactly as before); per-note channel (n.ch) survives, else a
   track falls back to one of 15 cycled melodic channels that never
   collide with the drum channel (9), whatever the track count. STILL
   open: one meter per song (matches the app's existing "one meter per
   song" model — not attempted), no program changes, no markers — none
   of these were asked for on this branch.
3. .rollnotes.json is JSON wrapped round a regex text grammar: unknown
   types become empty notes (an old build silently drops a newer file's
   data); version still 1 since audio/lane/vol/pan were added; no JSON
   Schema; editability hangs on a prose "moved from" note.
4. Same fact in several places: meter (.mid, timesig: note, ff1roll-ts-,
   draft), tempo (.mid baked vs draft base), titles (album.json vs
   manifest.json, both written by the app AND build_manifest).
5. Device state spread over ~12 key prefixes in three shapes; the local
   Save checkpoint leaves out annotations; localStorage's quota caps songs.
6. Outside assets referenced by storage path (game: ids broke once in the
   archive move) and sf2: by slug with no content hash.
How DAWs save: one project package (Logic .logicx / GarageBand .band are
folders; DAWproject is a zip of project.xml + metadata + media): one
versioned document (tracks, instrument state, mixer, automation, tempo +
meter maps, markers, metadata) + an audio pool folder; undo, window
layout and caches are NOT saved. Night Roll song package sketch:
<song>/ song.mid (full SMF from the shared writer) · song.rollnotes.json
(v2, typed fields, schema) · audio/ · refs.json (pinned outside assets
with hashes) · ask.md · notes.txt (generated); device-local: working
copy + checkpoint (with annotations) in ONE IndexedDB record per song.
Migration order: shared writer → rollnotes v2 (reads v1) → one device
record → folder layout (flat albums stay readable).
KEEP as is: .audio/ pool, the game-instrument JSON+WAV master with
SF2/SFZ export, the archive repo tier, device prefs local, .ask.md.

## DAW CONVENTIONS REVIEW (advisor, 2026-09-29; Josh: "rival the best DAWs") — nothing built

Ranked, most annoying first (effort S/M/L):
1. Three save verbs (Save / Publish / Sync), auto-save off by default,
   and the help contradicts itself on what Save and ● mean. DAWs save
   continuously; sharing is separate. S (help) / S (auto-save on) / M (one model).
2. No external MIDI keyboard on the iPad (no Web MIDI; the shell has no
   CoreMIDI plugin). M–L (CoreMIDI plugin) — still open.
   DONE 2026-09-30: raw take + Quantize (see "DAW WORK ORDER" (g) below).
3. Count-in only from bar 1; the metronome is a sheet, not a one-tap
   toggle. S.
4. Mute also HIDES a track and solo hides the rest; neither is saved
   with the song. DAWs: mute/solo silence only (hide is separate) and
   persist. S–M (track: annotation).
5. Apple Pencil treated as a finger (160 ms dwell; a fast stroke pans).
   iPadOS apps: pencil draws/edits instantly, fingers navigate. S–M.
6. Thin hardware-keyboard coverage: no Return (to start), ⌘X, ⌘A, ⌘D,
   C (cycle), K (metronome), R (record), zoom keys. S.
7. No Select All, no Duplicate/Repeat. S.
8. Undo gaps: voice/color/volume/pan changes and mute/solo aren't
   undoable; undo is wiped on song switch. S.
9. Tapping a note moves the play cursor (DAWs: selection never moves
   the playhead). S (maybe a device pref).
10. DONE (2026-09-30, branch `offline-export`): Download audio now
    bounces OFFLINE via OfflineAudioContext (renderSongOffline) —
    intro + one pass, loop/cycle both ignored (the real-time path's
    "an armed cycle may loop the bounce" quirk is not inherited: the
    offline path always renders the whole song from 0, matching the
    documented "loop off"), through the same voice/chip/sampled/
    game-instrument/clip code live playback uses. 16-bit WAV (own
    encoder, no dependency). iPad app: hands the file to the native
    share sheet via @capacitor/share (Capacitor.nativePromise, cache
    dir via @capacitor/filesystem) — Files/Messages/AirDrop/etc.
    instead of a bare browser download. Real-time MediaRecorder
    (m4a/webm) kept as the fallback for a browser with no
    OfflineAudioContext, refactored unchanged into recordRealtimeAudio.
    Tests: wavEncode header/samples, offline-vs-fallback selection,
    native Filesystem→Share call shape (tests/night-roll.test.mjs).
    See NIGHT-ROLL.md "Audio export — Download audio". Open question:
    should the real-time fallback path ALSO stop respecting an armed
    ruler cycle (today it still can, via play()'s own `cycling` branch —
    pre-existing, not touched here) for full parity between the two
    paths? Low stakes since the fallback only fires without
    OfflineAudioContext, essentially never in practice.
11. DONE 2026-09-30 (implemented, NOT yet committed/pushed — Josh or the
    terminal session should review and commit): Mixer window — a strip
    per track (fader, pan, M/S/H, a live RMS meter) plus a master strip,
    scrolling sideways inside its own dockable window (makeWindow,
    View ▾ → 🎚 Mixer, hardware key X); drag a strip by its name to
    reorder song.tracks itself (the .mid's own order — editable songs
    only, one ⟲ step, name-keyed annotations ride along untouched).
    Meters build nothing while closed. See NIGHT-ROLL.md "Mixer — a real
    DAW mixer window". tests/night-roll.test.mjs: strips write track: as
    one ⟲, reorder is one ⟲ and refuses on a non-editable song, meters
    off-while-closed, View ▾/hardware key both toggle it.
12. Fixed px fonts (iOS Text Size ignored) — DONE 2026-09-30 (implemented,
    NOT yet committed/pushed — Josh or the terminal session should review
    and commit): every font-size in the CSS and in JS-built inline
    styles/cssText converted px→rem (N/16), off a `:root` `--ts *
    --userscale` multiplier on `html`'s font-size (both default 1, so
    default renders BYTE-IDENTICAL to the old fixed px — confirmed by a
    pixel diff, 0 changed pixels at 1366×1024 and 820×1180, well inside
    the ≤0.1% allowance). `--ts` reads iOS Dynamic Type via
    `-apple-system-body` (WebKit only, CSS.supports-gated — a boot script
    right after `</style>`, before first paint); `--userscale` is a new
    Settings → Other <b>Text size</b> device pref (Small/Default/Large/
    Larger → 0.9/1/1.15/1.3) for a browser that doesn't carry Dynamic Type
    through. Layout (padding, grid, canvas) untouched on purpose — only
    text scales; a control that would clip grows via min-height instead.
    Reviewing the Larger-setting screenshots by eye found and fixed one
    real overlap: the header's `#songcrumb` (song title/breadcrumb) had a
    fixed `left: 380px` calibrated to clear the File/View/✦AI button
    cluster at default size — those buttons' TEXT grows with the buttons'
    (fixed-padding) box, so at Larger + a narrow viewport (820px) the
    crumb's "Published › …" overlapped "✦ AI"; `left` is now `23.75rem`
    (the same value, scaling with the same root multiplier as the text
    pushing on it). No other clipping/overlap found across the header,
    footer, track chips, transport LCD, File menu, Settings (incl. the
    new Other row), ✦ AI panel, or Mixer (its 74px-wide strip name still
    ellipsizes a bit sooner — that's the EXISTING ellipsis mechanism on a
    deliberately-unscaled fixed-width box, not new clipping). Canvas text
    (ctx.font — roll/score labels, instrument panel, circle of fifths)
    stays literal px, not part of this system yet. See NIGHT-ROLL.md
    "Text size — iOS Dynamic Type". Songs loop forever at the end —
    still open. M / S.
    SUPERSEDED 2026-09-30 (same evening, QUEUE above): the `left:
    23.75rem` guess (and `#nowchip`'s matching `position:absolute` on
    the right) is gone — `.hdrleft`/`#songcrumb`/`#nowchip` are real
    flex items now, so there's no width to guess at any text size, dock
    state, or viewport width. See NIGHT-ROLL.md "Header layout: real
    flex items, not position:absolute".

    VoiceOver half — FIRST PASS DONE 2026-09-30 (implemented, NOT yet
    committed/pushed — Josh or the terminal session should review and
    commit): every icon-only control now has a real `aria-label`
    (~23 static buttons found by a systematic scan, plus the dynamically
    built track-chip M/S/H and mixer strips), toggles carry
    `aria-pressed`/`aria-checked`, and every tab strip is
    `role="tablist"`/`role="tab"`/`aria-selected`. The canvas (`#roll`)
    is `role="application"` (keeps its own keyboard shortcuts instead of
    handing them to VoiceOver's navigation) with a live `aria-label`
    naming the song, view, visible bars, and track count. A new offscreen
    `#srlive` region announces play/stop, the bar.beat playback stopped
    at, and the selected note/chord — always the exact text the footer
    status line (`#noteinfo`) already shows, never more, because both
    are driven by the one `setInfo`/`srAnnounce` choke point (this is
    also why Learning mode's "never name what the screen doesn't show"
    rule holds here automatically, verified by a test with a lasso'd
    triad in both modes). Every sheet is a labelled dialog with focus
    moved in on open and returned to the opener on close. Visible
    `:focus-visible` ring widened from button/select to every
    interactive element. Tests (vm, `tests/night-roll.test.mjs`
    "VoiceOver:" prefix): the button-label scan, srAnnounce's throttle/
    de-dupe, setInfo→srlive mirroring, play()/stop() announcements, the
    Learning-vs-Normal chord-naming test, track-chip toggle semantics,
    canvas aria-label. DOM-wide behavior (tab strips, dialog roles, focus
    management — gated behind `document.querySelectorAll`, undefined on
    purpose in the vm harness) verified instead with a one-off Playwright
    accessibility-snapshot script + a focus-ring screenshot (0 pixels
    changed outside the ring itself). See NIGHT-ROLL.md "VoiceOver —
    first pass". Still open, NOT this pass: reading/editing a note's
    pitch or time by keyboard alone (notes are still only on the canvas,
    described in aggregate, not individually addressable); canvas-drawn
    text (instrument panel, circle of fifths, roll/score labels) has no
    alternative text; the non-`.overlay` popups (`#metsheet` — got a
    static dialog role only, no focus management — `#voicemenu`,
    `#wmmenu`, speed/volume popovers) are out of scope, being small
    anchored popups rather than full sheets. A full non-visual editor
    (keyboard-only note entry/editing, a VoiceOver rotor over the
    timeline) is real future work, not started.
Already matches convention (don't touch): Space play/stop; ruler-drag
cycle; pinch per axis + two-finger pan; catch-mode playhead follow;
unlimited undo for notes/annotations; chase on mid-song start; snap to
the grabbed note's grid; dockable sheets, Esc closes, no native dialogs.
Stale help: "∿ Audio tracks" says trimming/splitting and pitch-keeping
slowdown are "Not yet" — both exist.

## QUEUED IDEA (Josh, 2026-09-27 evening): a real windowing system

"A full-on windowing system like you would find in IntelliJ or VS
Code, where you can move windows around, attach them to the right-hand
side or left-hand side or the bottom … everything could be windowed.
You could have the roll view and the tracks view on top of each other,
for example." Not now (his words). What exists: every sheet drags by
its title and resizes by the ◢ grip, and remembers its spot per device
(ff1roll-sheetpos-<id>); roll / tracks / score are three renderers of
one timeline and one cursor. What it would take: dock zones (left,
right, bottom) with a split layout the views and sheets can live in;
two timeline views at once sharing scroll/zoom/cursor (the state is
global today: view.x, playCursor); a saved layout per device; a
phone-width fallback (everything back to one column). Do after the
store release. Claude's view: the sheets-as-windows half is cheap and
already started; the docked-views half is the real project.
REOPENED 2026-09-29 (Josh): "I would really like to be able to dock the
AI or the ask dialogue to the right hand side of the screen and see the
song on the left." Also: rename the Ask button to AI (plan "✦ AI").
Plan, in order: (1) dock the ✦ Ask/AI panel right, the roll takes the
rest, a draggable divider, the split saved per device, phone width falls
back to the floating sheet; (2) any sheet docks left/right/bottom, layout
per device; (3) two timeline views at once (shared view.x/playCursor
today) — last, if ever. Step 1 + the rename start after the job-system
work lands (index.html is busy).
STEP 1 BUILT then REBUILT (2026-09-29): the first build (c322e3c) used
`<html>` padding-right + `#asksheet.on.docked{position:fixed}` and broke
on the iPad — the panel didn't span full height, the roll/footer ran
under it, header buttons were cut off, the ⇥/⇤ glyphs rendered empty.
Replaced with a real shell: `#shell` (display:grid, 3 columns x 2 rows)
wraps the song's existing top-level flow in `#songregion` (always the
center column/cell, Josh's rule) with empty `#dockleft`/`#dockright`/
`#dockbottom` cells sized by CSS vars (`--dl-w`/`--dr-w`/`--db-h`,
default 0px). STEPS 1-2 BUILT: docking the ✦ AI panel moves its node into
`#dockright` and sets `--dr-w` (the grid track, not `<html>` padding);
floating moves it back and clears the var. Draggable divider (280px–
60vw), text "Dock"/"Float" button (no glyphs — they render empty on
iOS), sheet title reads "AI". Per-device pref `ff1roll-wm` =
`{right: {id, w}}` (migrated once from the old `ff1roll-aidock`), phone
width (<700) falls back to the floating sheet and crossing that width
live floats it. `resize()` runs the same path a real window resize does.
Details + step-3-8 reuse notes: NIGHT-ROLL.md "Window manager (shell +
docks)". Browser-verified headless at 1366x1024 (2026-09-29): docked,
song region 986 + dock 380 = 1366, roll and footer end at 986, panel full
height; floating restores 1366; iPad check is Josh's. NEXT (Josh, via
Ask, 2026-09-29): one window builder (wrapWindow/openWindow) giving every
window the same title (left), ✕ (right), title drag, ◢ corner grip and a
dock option — 26 hand-written .overlay/.sheet blocks today, the grip and
drag are bolt-on scripts with special cases (why the jobs grip landed
wrong). Migrate a few windows per commit with browser eyes; new windows
born on it. Then drag-to-edge docking + tabs on top of it. Josh's rule:
the song view is always the center; windows dock only left/right/bottom. Rename to "✦ AI" was already
shipped separately (fe80df3).
PHASE A BUILT (2026-09-29, delegated to a subagent — token budget): left
and bottom docks; a side dock's FULL height (edge to edge — the step-1/2
behaviour) vs INNER (beside the roll only, the song's header/footer
stay full width — Josh: "only the portion from the ruler to the bottom
of the roll … a header and footer of the song below it from the outer
context"); the bottom dock can split two windows side by side; and
`makeWindow(id, {dockable})`, registering a window for the shared Dock
menu (Left/Right/Bottom, then Full height/Beside the roll, then Float) —
the ✕/drag/grip mechanisms it sits beside were already fully generic and
are unchanged. Six windows migrated: AI, ALL NOTES, INSTRUMENTS, JOBS,
PUBLISH, Status. 20 windows not yet migrated (list in NIGHT-ROLL.md
"Window manager"), including `#importsheet`'s own drag/grip special case.
`wm` pref shape gained `mode` (side docks) and `split` (bottom); migrated
from both the pre-shell and the step-1/2 shapes. Details: NIGHT-ROLL.md
"Window manager (shell + docks)" → "Phase A". Vm-tested (10 tests,
`npm test` green); NOT yet browser-verified — the main session still owes
headless screenshots at 1366x1024 (checklist in the subagent's report:
each migrated window docked left/right/bottom, full vs inner, two windows
split at the bottom, floating again, and a saved floating spot seeded in
localStorage before load, since a fresh profile without one caused the
last iPad regression) before this counts as shipped.
PHASE B BUILT (2026-09-29, delegated to a subagent — token budget): drag-
to-dock (grab a dockable window's title, drag it to an edge — a highlight
shows the zone, full-height on the outer half of a side edge, beside-the-
roll on the inner half, bottom along the bottom edge; release to dock,
or in the middle to float; dragging a DOCKED window's title undocks it
and continues the same drag) and tab groups (dropping a second window on
an occupied side joins it as a tab — a small strip of chips above the
docked window(s), one shown at a time; tapping a chip switches; closing a
tab's window just drops its chip from the strip, same "close never
undocks" rule every dock already had). `wm`'s side shape gained `ids`/
`active` (was a single `id`) — migrated once more on load
(`wmMigrateShapeB`). Also: `#infosheet` (Status) is no longer dockable
(a one-shot status reveal isn't worth pinning open) — five windows
dockable now, not six. Details, the zone/full-inner-split reasoning, and
the two self-correcting fixups (an independently-reopened background tab
wins over a stale active; a closed active promotes an open sibling):
NIGHT-ROLL.md "Window manager" → "Phase B". Vm-tested (pure `wmZoneFor`,
the tab-group state transitions, migration, plus every phase-A
integration test updated to the new shape — `npm test` green, 194
passing). NOT yet browser-verified — the main session still owes headless
screenshots/pointer-drag checks at 1366x1024 (checklist in the
subagent's report): a real pointer drag of the AI window's title to each
edge docks it correctly; dragging a docked window out floats it under the
finger; two windows dropped on one side make a tab group, switching
works, and closing/reopening a tab behaves; the existing phase-A
assertions (panel at its edge, roll never under a dock, footer's last
chip visible) still hold. `tests/e2e/docking.spec.mjs` has the
Playwright side of this (CI-only, not run locally). Two timeline views at
once remains queued; a tab chip's own close ("x") button, and a visual
cue for a background tab before it's reopened, are new small queued
items (NIGHT-ROLL.md "Phase B").
VERIFIED + SHIPPED (2026-09-29): headless pointer drags at 1366x1024 —
left edge (full), pulled back to the middle (floats), right inner half,
bottom, right outer; Notes dropped on the right joins as a tab (2 chips,
AI + ALL NOTES). Fix during review: the strip listed only OPEN members,
so switching tabs (which closes the other) hid it — it now lists every
member, a chip tap opens its window, and ✕ on a grouped window removes
it from the group (`wmCloseWindow`). Window-manager scope CLOSED by Josh.
ALSO (Josh, iPad, same session): the divider's max size was a flat 60%/
70% of the window — docked Right, Beside the roll, he hit it before the
panel covered the song. Raised to `innerWidth`/`innerHeight` minus a 32px
grab strip (never so little the divider itself is lost off-screen), left
and bottom alike; double-tap a divider to reset it to the default size.
Confirmed (a new vm test, not a fix needed) that the roll/score canvas
already handles a sliver width/height without dividing by zero —
`pxqFloor`/`rowHFloor` were already defensive. Needs the same headless
check as above: drag the right divider nearly to the window's own edge
and back, and double-tap it.

## QUEUED IDEA (Josh, 2026-09-27): folders above albums in Open

"I want to be able to have folders for my albums, maybe like an NES
folder, an SNES folder, N64…" Not possible today (Open = albums + drafts,
flat). Sketch: album.json gains "group" (NES/SNES/Genesis/PS1/N64/Game
Boy/My songs); imports set it from the chip kind; Open lists groups →
albums → songs; manifest carries the field. Also his wish for Open to
separate "Published songs" from "Local songs" (it already splits albums
vs "Night Roll drafts"; a wording pass at most).

## DONE 2026-10-04 — "✦ Annotate this song…" (docs/plans/2026-10-04-annotate-song.md, Fable-reviewed + built; NIGHT-ROLL.md section of the same name)
### was: QUEUED IDEA (Josh, 2026-09-27): "✦ Annotate this song for me"

Import a classical MIDI, ask the AI to analyze it and write the
annotations. Consistent with the 2026-08-19 ruling (asked-for = a tool):
on-demand, per song, per tap, never volunteered. Design sketch: an Ask
mode that returns structured chord/section/key lines, parsed into
annotations tagged as AI-written (reviewable, clearable in one go);
MIDI-derived songs only (chip imports included), audio tracks have no
notes.

Built as: View ▾ → Mode → ✦ Annotate this song… (Normal mode ONLY — the
item is absent in Learning, the runner refuses, no ASK tool exists for it,
so the chat's tools/prompt/context are untouched; tests prove it). A
background job asks the model window by window (JSON only, its own system
prompt, `tools: []`, the theory FACTS as grounding), validates every reply
through the app's own chord/key parsers, skips estimates over the user's
own annotations, writes the rest tagged `ai: {model, at}` as ONE undo step;
"Clear AI annotations" removes them all in one step. src/ask/annotate.js,
tests/annotate.test.mjs (13 cases, fake OpenAI-SSE server). Not yet tried
on a real model by Josh — try on a SCRATCH song in Normal mode; roman
numerals (the harmony toolkit) stay a later checkbox.
Follow-up (same day): AI-tagged annotations are song state, so they used
to stay visible after flipping back to Learning — the leak CLAUDE.md
forbids. Now Learning HIDES them (never deletes): one choke point,
`visibleNotes()`/`annoShown()` in src/model/rollnotes.js, used by every
reader that shows or forwards annotations (bands, All notes, LCD/staff
key, ✦ Ask context + tools, generators, FACTS, query tools); storage/sync/
undo read everything, Normal shows them again. NIGHT-ROLL.md "Learning
hides what Normal wrote"; tests/annotate.test.mjs (14 cases).

## PHASE 2 — THE REAL SHELL, STARTED 2026-09-27 (afternoon)

Shell project `~/work/ff/night-roll-app` (local git, no GitHub repo yet;
Josh, 2026-09-27: no dev/prod split until App Store time): Capacitor 8,
packaged web files (`build-www.sh` runs tools/package.mjs; www/ is not
committed), the spike's AVAudioSession code, mic/speech strings,
.mid/.nsf document types, UIFileSharingEnabled, 1024 icon upscaled from
icons/icon-512 (a real master is a polish item). `build-ipad.sh` =
package → cap sync → xcodebuild → devicectl install+launch, silent since
Josh clicked Always Allow on the keychain prompt. First launch failed
("Couldn't open Overworld. Load failed"): the boot fallback song was
hardcoded and the app edition ships no FF1 → `homeSong()` picks the
first catalog song (7424964). The Bach starter now plays on piano
(42449c8; Josh: the chip voices didn't suit it — harpsichord is the
alternative). Files-app storage: `nativeDirHandle` over the Filesystem
plugin, opt-in switch in Settings (NIGHT-ROLL.md "iPad app: the Files
folder"). Needs Josh on the device: turn it on in Settings, Save a
starter, find it in Files → On My iPad → Night Roll. Open in Night Roll
also shipped (a .mid or chip file tapped in Files / Share → Night Roll
opens as a local draft; needs Josh: tap a .mid in Files on the iPad).
Also that afternoon: a Release archive of the shell succeeds
(`xcodebuild archive`, build/NightRoll.xcarchive); privacy.html on the
site (draft — Josh to read before the listing uses it); the overnight
branch deleted from GitHub (local tag archive/overnight-2026-09-26 keeps
it). TESTFLIGHT (2026-09-27 evening): the App Store Connect record existed
(Apple ID 6816720406); build 1.0 (1) uploaded from the Mac
(`xcodebuild -exportArchive` with ExportOptions method
app-store-connect / destination upload; the archive is
~/work/ff/night-roll-app/ios/App/build/NightRoll.xcarchive). Two
lessons: the icon must have no alpha (flattened onto #0D1120 with a
CoreGraphics script), and a build number is single-use (ITMS-90189 —
CURRENT_PROJECT_VERSION is now 2 for the next upload; never pipe
xcodebuild's upload through `head`, SIGPIPE kills it mid-way).
Info.plist carries ITSAppUsesNonExemptEncryption=false. Build 2 (the redrawn original icon, ~/Desktop/nightroll-icons and
icons/icon-1024.png, drawn by tools/icon-1024.swift) uploaded the same
evening; CURRENT_PROJECT_VERSION is 3. Screenshot drafts at iPad 13"
size (2752×2064) from the website via scratch/shots.mjs (headless
chromium, run only while Josh is away): ~/Desktop/nightroll-screenshots/
— 1 Overworld roll, 2 score, 3 Ambush, 4 Open tree, 5 Ask (empty), 6
Chrono Trigger. What remains is in APP STORE — WHERE IT STANDS at the
top of this file (the icon pick is done: the original, afb518c).

## APP STORE PREP — OVERNIGHT BRANCH FULLY MERGED 2026-09-27 (afternoon)

One commit at a time, each tested in Chrome and deployed alone: product
build 6e2a500, bridge installer 21c2739, Local Save + recording a36161b,
Bach starter 660b329, Publish all 2892e26, roadmap notes 54d7fbc. The
branch can be deleted. Also that afternoon: docs/promo-video-script.md
(agent draft, merged 232db19), the help wording on chip audio, and the
"newer save exists" false alarm (e1dc9ba: loadNotes now records the
file's saved stamp). (Since done: support email nightrollapp@gmail.com; four starters in albums/starters; icon = the original, afb518c. Current list: APP STORE — WHERE IT STANDS, top of this file.)

## (history) APP STORE PREP — BRANCH overnight-2026-09-26, PUSHED 2026-09-27, UNMERGED

Eight commits, none on main (Josh's rule that night: nothing to main):
local Save + auto-save off by default + the recording open-end fix
(9ae2f2f), EDITION flag + tools/package.mjs + ship guard + About
attribution (7422bcd), bridge launchd installer (bb18c88), Publish all
ships music+annotations+chat (d3d5aae), Bach starter album (0eb48ad),
roadmap + notes. Merge on his word ("merge it"); vm was green on the
branch; rebase onto main first (index.html has moved a lot since).
Needs Josh, in order: the audio spike at the Mac with the iPad plugged
in (~30 min); ~~an Apple Developer account~~ (DONE 2026-09-27 morning:
enrolled and paid); a support email address; two more starter songs.
(Since done: support email nightrollapp@gmail.com; four starters in albums/starters; icon = the original, afb518c. Current list: APP STORE — WHERE IT STANDS, top of this file.)
Told him 2026-09-27 01:20 by inbox note and email.
## ROADMAP — the whole remaining list (written 2026-09-26, end of a long day)

Josh's rulings tonight: $4.99 confirmed; support email he creates
tomorrow; app name "Night Roll" (availability checked — see below);
starter content = ONE well-known public-domain classical piece, fully
annotated by Claude as demo content (his explicit ask; the analysis
rule is about HIS music), plus two more songs to be picked; overnight
work happens on a branch (`overnight-2026-09-26`), nothing to main.

**Phase 1, to finish**
1. Step 5: `EDITION` flag; packaging script + ship guard (no FF1 /
   Mega Man / TMNT / compositions in the store build; byte-identical
   index.html); About attribution (FluidR3_GM, VexFlow, PolyForm).
2. Local Save + auto-save switch (off by default): Save is the
   checkpoint; Revert and Compare go to the last save; the working copy
   survives a crash; undoable Revert (stash + Restore local copy).
3. Live-test step 4 (README song list) on Josh's next Publish.

**Then the native app**
4. Phase 0.5 audio spike (needs Josh at the Mac, iPad plugged in).
5. Phase 2 Capacitor shell (Files, "Open in Night Roll", audio session).
6. Phase 3 TestFlight (enrollment, bundle ID, privacy labels).
7. Phase 4 App Store ($4.99, listing, screenshots, support page).

**Josh's decisions** — all done: 8 app name "Night Roll" · 9 starters
(four) · 10 support email nightrollapp@gmail.com · 11 price $4.99.

**Loose ends** — 12 Settings text overlap on the iPad (awaiting his
screenshot) · 13 seven edited songs live only in Brave: publish there
or discard · 14 delete `night-roll-test-songs` whenever · 15 bridge:
launchd always-on, per-song `--resume`, `--token`.

**Other consoles (Josh, 2026-09-26: "a big selling point")** — chip
import beyond NSF, in suggested order: Game Boy GBS (same 4-voice
family; the NSF pipeline ports nearly as is), SNES SPC (standard dumps;
sample-based, so notes = key-ons + pitch ratio, sample root guessed),
Genesis VGM (FM register logs), PS1 PSF/SEQ (SEQ is MIDI-like — often
easy), N64 USF (no standard music format; per game, hardest). Design
item; nothing built.

**Parked** — 16 Publish all shipping music + chat: DONE on the overnight
branch · 17 Compare under a chop; saved-only tracks: left as is on
purpose (chop shifts display ticks and re-applies from rawNotes; a
swap under it is not worth the risk; saved-only tracks have no lane) · 18 in-browser model on the iPad (WebGPU)
untested; Claude-by-API-key backend for users · 19 MIDI input
(Jamstik) v1.1 · 20 on-device model runtime in the shell v1.1.

**Starter content (2026-09-26 night):** `albums/starters/` holds
Bach's Prelude in C (BWV 846) — 35 bars, three voices, 35 chord labels
with notes on the interesting bars, six sections, key/tempo/meter —
entered from an old print (tools/make-bach-prelude.mjs; until 2026-12-30 from a chord table) and annotated by Claude as demo
material at Josh's request (the analysis rule is about HIS music). The
Starters album shows on the site too (public domain) and is the only
album the packager ships. Since done: four starters (bach, fur-elise,
gymnopedie-no-1, moonlight-sonata-1).

**Parked** — 16 Publish all shipping music + chat · 17 Compare under a
chop; saved-only tracks · 18 in-browser model on the iPad (WebGPU)
untested; Claude-by-API-key backend for users · 19 MIDI input
(Jamstik) v1.1 · 20 on-device model runtime in the shell v1.1.

**Tonight, on the branch (Claude alone):** 1, 2, 15 (plist + token),
16, 17, and a first cut of the classical starter (Bach, Prelude in C
BWV 846 — 35 bars, public domain, textbook harmony) with full
annotations as an album `albums/starters/`. Josh reviews in the
morning; merge is his call.

## PHASE 1 — publish + links (in progress 2026-09-26)

Rulings so far: step 1 done (5add982) — the one deliberate step is
called Publish everywhere (File → Publish…, footer, PUBLISH sheet, ⇪
Publish song / Publish all; Save… in folder mode). Drafts and Revert
unchanged.

**Design gap Josh raised (2026-09-26, "not immediately"):** a user who
never publishes has no checkpoint — the device draft is always the
latest state, so Revert can only go back to the published copy, and
"every single thing you do is always saved, that kind of sucks … not
the way it works in Logic". Fix to build in this phase: a Logic-style
**Save** = a local checkpoint distinct from the working draft
(snapshot on the device; Revert → last Save, or the published copy if
none; the ● means "changed since the last Save"). In the iPad app that
Save is the file in Files and the draft is autosave/recovery. Also
queued from earlier: an undoable Revert (stash + "Restore local copy").
Josh's later ruling (same day): a Settings switch **Auto-save: off by
default** — off = edits live in a working copy until Save (the
checkpoint that Revert and Compare go back to; the working copy still
survives a crash, it just isn't "saved"); on = every edit is the save
(today's behaviour). Publish stays separate in both. Compare with repo
becomes "Compare with last save" (published copy only when never saved).

Step 2 done: share links / link mode (NIGHT-ROLL.md "Publish + share
links"); test repo joshcough/night-roll-test-songs is his to delete.
Step 3 done: Connect GitHub as a two-step setup with Check. Step 4
done: Publish keeps a song list (player links) in the repo's README
between markers; this repo's README seeded. Live run pending Josh's
next Publish.
Step 5a done: the advanced data-location rows are gone; NSF repo is a
visible optional setting (device-only default for other users). Josh
reported overlapping text above the GITHUB heading on the iPad — not
reproducible at 768 px here; awaiting his screenshot.
Remaining, one at a time on his go:
4 README with player links written into the songs repo, 5 EDITION flag
+ packaging script + ship-guard + About attribution.

## PHASE 0 — PWA — SHIPPED 2026-09-26 (NIGHT-ROLL.md "Installable app — PWA")

Josh installed it ("Dude, it works … I actually love the icon"). First
airplane-mode test: a song he had not opened "just hangs" → fixed the
same hour: every catalog song is warmed into the cache (~1.2 MB), song
fetches time out after 12 s, and a failed open says so. This also closes
the old "song open hangs on a CDN blip" item below. Awaiting his second
airplane-mode test.

Manifest, icons, service worker, kill switch, tests. Josh's exit
criterion still to run on HIS iPad: Add to Home Screen, airplane mode,
launch, a song plays. Pricing research landed in the Desktop plan's
appendix: $4.99 paid-upfront confirmed as the indie slot; enroll in the
Small Business Program before launch. Next: Phase 0.5 (WKWebView spike)
on "run the audio spike", or Phase 1 (publish + links) on "build
publish and links".

## iPAD APP PLAN v3 — on Josh's Desktop (2026-09-26; not committed by his rule)

`~/Desktop/nightroll-ipad-app-plan.md` (v2 kept beside it). Spine
unchanged: PWA → WKWebView audio spike → publish/links → Capacitor
shell → TestFlight → Store, $4.99. v3 rulings: one repo, one
index.html (no fork; a small private shell repo pins the web build);
an EDITION flag hides token/data-locations/Web-session in the app
edition, perf HUD stays; GitHub is reframed as the **Publish** feature
with player links (for him and every user); everything public for now
(a web app's code is its deployed page anyway); a noncommercial license
(PolyForm NC) to block republishing — DONE (792e432); AI tiers:
on-device runtime in the shell (v1.1), Claude by API key, a bridge on
a computer. Folder mode already IS the persistence adapter. Spike list
grew (recording, dictation, WebGPU). Budget 10–16 sessions. Open
decisions for him listed at the end of the file.

## BRIDGE SESSIONS + INBOX — SHIPPED 2026-09-27 (NIGHT-ROLL.md → The AI bridge → Sessions + the inbox)

Josh, from bed on the iPad: "I can't message you back without getting
out of bed, which is why I want the bridge to be able to have the model
then talk to you." Shipped: one Claude Code session per song
(`x-nr-song` → `--session-id`/`--resume`, tail-only prompts); that
Claude can SendMessage the terminal sessions (full mode); the terminal
answers with `node tools/claude-bridge.mjs --say "…"` → ✉ bubble in
✦ Ask + ✉ on the button + the note at the top of the song session's
next turn. Also fixed on the way: tool rounds through the bridge reused
the job id and replayed round one's tool call. Open: nothing pushes to
the iPad while the app is closed (ntfy app on the iPad would; ask Josh).

## IMPORT TESTS AGAINST REAL RIPS — QUEUED 2026-09-27 (Josh, tired: "too tired to really think about that right now")

The Game Boy import shipped green on synthetic files and was wrong three
ways on the first real rip (Latin-1 playlists, 0-based tracks, an SM83
JR bug). Josh: "We need to somehow have unit tests for all these imports
… we might need to support various different ways of importing … one
M3U with all the songs in it instead of one M3U per song … We should
really be downloading more of these and making more unit tests."
Plan (not built):
- A fixture corpus of REAL playlist files (.m3u is metadata, fine to
  commit) from several rips per console: per-track m3us (FFL1), one
  m3u for the album (most NSF rips), Latin-1 and UTF-8, 0- and 1-based,
  titles with dashes/commas. Tests: parseM3u + the picker's merge on
  each, row count, names, order, track numbers.
- The ROMs stay out of the repo; a `tools/import-check.mjs` that takes a
  local zip and reports what Import would show (rows, first-track
  capture summary) so a new rip can be tried in one command, and the
  browser only after that.
- Each new console (VGM/PS1/SPC/N64) gets the same treatment before its
  app hook: download two or three real rips, dump them, look, then wire.
- Already true: one m3u listing all songs works (parseM3u is per line;
  the merge is over picked files).

### VGM / Genesis — DONE for the pipeline 2026-09-27 (branch worktree-agent-a08d6775b74a6211e)

Josh: "go out and download all those other games from the web and try
to import them and try to write unit tests for them." Sonic the Hedgehog
(19) and Sonic 2 (31) from Zophar, command line only; bytes never in the
repo. Full account: tools/vgm/INTEGRATION.md §4 "Real rips". Two real
bugs, both fixed with synthetic regressions (tests/vgm.test.mjs) and the
rips' text pinned in tests/vgm-real.test.mjs (in `npm test`):
- FM pitch ignored the operators' MUL — Sonic's chord voice printed two
  octaves low, its bass an octave high (the roll inverted).
- DAC hits merged whenever drum samples overlapped (Sonic 2 Final Boss:
  one hit in 58 s; now 337).
Queued from what remains approximate:
- Slide-aware merge: SMPS chromatic slide-ins split into 16 ms legato
  grace notes; the text drops them and starts the target up to 50 ms late.
  Fold grace notes shorter than a 32nd into the target and give it their
  onset.
- DAC kit without naming: in these files the 0xE0 seek offset IS the drum
  (3–4 distinct offsets per song). Bin hits by seek offset onto 35/38/42
  in order of first appearance — a kit map from a hardware fact.
- Tempo seed: SMPS ticks at 60 Hz with integer frames per note; Green
  Hill is exactly 150 (6 frames a 16th) and the fitter seeded at 120 said
  121.66. The import should try the chip-native family (150 / 112.5 /
  100 / 75) and show the one with the fewest off-grid onsets; Josh picks.
- File → Import hook per INTEGRATION.md §4 "What File → Import needs";
  index.html untouched by that session.

### SNES (SPC) — real rips done 2026-09-27, merged 9729ffc; IN THE APP the same night (NIGHT-ROLL.md "Super Nintendo import")

Josh: "can he just get the Super Nintendo stuff merged so I can test it
here. Why wait until the rest of them are done." File → Import takes a
whole .spc set now (synth voices; no SNES renderer yet). Still open from
the list below: the roots panel, unrar, multi-part tracks as sections.

S-DSP renderer built 2026-09-27 on branch worktree-agent-a1701ba9dfec9596e
(`tools/spc/apu-render.mjs`, contract identical to the NES/GB renderers:
`renderApu(capture, {sampleRate, onProgress, keepSamples})` →
`voice0..voice7`). Gaussian interpolation, BRR loop/END, ADSR/GAIN, PMON,
noise LFSR, VOL/MVOL — measured on CT "Frog's Theme" and FF6 "Terra"
(tools/spc/INTEGRATION.md §2). Queued: the **echo path** (EDL/EFB/FIR +
EVOL — the audible gap; hook marked in the voice loop), a listening pass
against a reference emulator, the app wiring (another session, against
the contract above).

FF4, FF5, FF6, Chrono Trigger, A Link to the Past: 342 .spc, all run
clean after three fixes (long-loop root estimation, dumped-KON start,
text-format tag byte + xid6). Import-side items the app must handle
when SNES gets its File → Import hook:
- many files = one album (a flat zip of .spc, no m3u): the picker
  takes N files; rows ordered by `parseTrackName` (disc+track, parts
  a/b/c of one OST slot together, 99/999 "not on the OST" tracks last);
  titles from ID666/xid6, never the mangled file names (`?`/`"` → `_`).
- a roots panel: per-instrument root pitch with confidence, editable
  (`--root` today); events flagged `unpitched` go to the drum channel.
- zip, not rar: DONE 2026-12-18 (retro-player#15) — .7z, .rar and .rsn open like a zip (src/import/archive.js).
- QUEUED 2026-12-18 (retro-player#15): Android has no Import plugin or share intent filter, so a .7z/.rar shared to the Android app is not received at all (Import files… works). Add the intent filter + Import plugin there.
- QUEUED 2026-12-18 (retro-player#15 reviews; all predate archives and hit zips the same way): the finished line "N songs in your Library" reads as the Library total and "3 new, 1 unchanged" has no noun; the Stop-import confirm should be Secondary "Keep importing" then Destructive "Stop"; a game already in is relabelled from its folder slug ("Warlord S Realm" vs "Warlord's Realm"); the finished heading slides under the top edge when cards are open; a set's card changes name at its turn (file name → game title); "game" and "album" both used; progress bars gold not accent; import buttons in mono. Code review follow-ups: DONE 2026-12-23 (to-do #1654, branch archive-fixes): the pieces of an archive over 64 MB unpacked are read in one walk (archivePickAlbums, one extract); a lone archive's listing has a Stop on the info line (hub.js listedChip); entry sizes of 2 GB to 4 GB are read right (tools/archive-worker.mjs entrySize; an entry over 4 GB still wraps: this build exports no high word, so it needs a rebuild of the wasm with BigInt). STILL QUEUED: the Import folder can claim a .7z/.rar still arriving (ImportInbox ready() checks only zips; Swift in night-roll-ear Sources/FolderImport/ImportInbox.swift, copied to retro-player by tools/inbox-sync.sh; for a .7z the start header's next-header offset and size give a whole-file check).
- multi-part tracks (101a/b/c) as one song with sections, or three songs.
Approximate: root octave on bright looped samples; portamento as chromatic
runs (slide-aware merge queued); voices mid-note at dump time without a
KON bit stay silent.

### PS1 (PSF/AKAO) — real rips done 2026-09-27 (tools/psx/INTEGRATION.md §6)

Final Fantasy VII: 90 minipsf + one 700 KB psflib; no SEQ/VAB anywhere —
Square's AKAO driver. New reader tools/psx/akao.mjs (opcodes per VGMTrans
+ Qhimm, tempo constant 0x43D1 confirmed from the driver bytes): all 90
songs, 0 crashes; Prelude, Tifa, Main Theme (11 tempo points), One-Winged
Angel (7/8 + 3/8 bars) dump full length. Import-side items:
- the lib: one minipsf alone is useless; Import must take the .psflib
  with the minis (ask for it by its `_lib` name if missing).
- inflate via DecompressionStream, assemble the 2 MiB RAM, scan, drop it.
- parseMidi's 32-bar tacet guard truncates FF7 tracks (Main Theme voice 2
  rests 41 bars → 118 notes dropped): imports need the guard off.
- show `seq.warnings` (conditional jumps, tempo after an opening rest).
Approximate: pitch = written key (INSTR.DAT articulations not read yet);
no per-note velocity in AKAO; bends counted, not applied.

### AUDIO ON THE iPAD — WORKING AGAIN ON 5fc6e79 (2026-09-27 01:03), FALL PARKED

Josh: "Everything is working now — even the Chrono Trigger stuff, and I
can go back and forth to Final Fantasy." Zero ⚠ lines. KNOWN-GOOD =
f733b42's engine exactly (resumeAudio: resume twice; with a dead clock
inside a tap, rebuild the context and CONTINUE into play in that same
tap, so the first sources start in the birth gesture) + 8e1c72d's guard
(the synth is muted only while chip sources actually sound) + 8441c2c
(render off the engine, PCM at 32 kHz, stale renders abort) + 9421bf9
(0.6 s lookahead, Fall culls by tick) + Fall parked (76250d7). The
breaker was the engine rewrites ea63c95 → 69da39f: create-and-return at
the top of the tap instead of rebuild-then-play in the same tap.
UNMEASURED, do not treat as fact: "a context created outside a gesture
is mute forever" (inferred from two heavy-load incidents); the
dictation → interrupted → mute theory (never shown to matter on this
engine; the working build has no dictation handling). Branch
audio-dictation stays unmerged; if ever proposed, it is ONE change with
a specific A/B for Josh, after a stretch of normal use on 5fc6e79.
Still open, low priority: Fall (parked), the boot pointerdown warm
creating an engine before activation (harmless on the known-good), the
render in a Worker, SNES echo.

Earlier that night:

Timeline (all the same night): CT played on f733b42 (rebuild inside a
tap + the SNES renderer). Then Josh: Fall on CT → silence that stayed.
I shipped three more engine rewrites on theories (no context after an
await; rebuild at the top of the tap; measure the output + dictation
releases) — each made a plain relaunch worse, and Josh: "I don't know
why you won't revert — it was working right up until the point where I
asked about the piano Fall". A bridge session reverted the three
(62194b2, afc203f, da44c1b, ea63c95 → 653eae0); what survives: the
f733b42 engine (rebuild only inside a tap, gated by
navigator.userActivation), 8441c2c (render off the engine, PCM at
32 kHz, stale renders abort, buffers built in the Play tap), 9421bf9
(0.6 s scheduler lookahead; Fall culls by tick), 008056e (Fall redraws
per frame). Then, on that engine, opening Fall STILL killed sound even
on a small FF1 song with no ⚠ line → Fall parked (76250d7: button
hidden, never turns on). FF1 plays.
Known, not explained: Fall's per-frame full redraw stops sound on the
iPad and it does not return; in Chrome (simulated clock) nothing
changes — no exception, chip sources alive, master up. The state string
lies ("running" while mute). Needs an ON-DEVICE output measurement
(an AnalyserNode on master read from the ⚠ log), not another theory.
Unverified but likely real: dictation (SpeechRecognition) holds the
iPad's audio session; micStop uses stop() and micPrev lingers until the
next dictation.
Found by an independent read-only review the same night (real, in my
code, guarded by a bridge session): play() gives up on a render after
25 s and plays synth; when the render then lands MID-playback,
chipRender sets chip.key, scheduleNote starts dropping notes on
chip-covered tracks, but chipStart never ran → cursor moves, silence;
the next song can hit the same. The guard requires chip.srcs.length.
The reviewer also notes the "context created after a gesture = mute
forever" rule was inferred from two heavy-load incidents and never
measured; standard WebKit starts such a context suspended and resumes
it on a later gesture. Measure before believing it.
From Josh's first real ⚠ log (69da39f): "engine #1 created (NO
gesture; suspended)" → "interrupted (system)" the same second, 3 s
before his Play; then "#2 created (in a gesture) → running" and STILL
silent. #1's creator is the first-touch warm handler
(`pointerdown` → ensureAudio): on a touch screen pointerdown grants no
user activation (pointerup/touchend/click do), so WebKit parks that
context "interrupted". Handed to the owning session as the next single
change (warm on pointerup, or drop the warm). #2 silent inside a
gesture means birth is not the whole story; the output meter (log only)
is the measurement that comes next.
8e1c72d, fresh launch, NO dictation: #1 NO gesture → interrupted, #2
created in the Play tap → running → silent; the first tap "did nothing",
the second moved the cursor. So a context born inside a tap can still be
mute. Reverted to f733b42's engine + the chipStart guard (5fc6e79).
Hypothesis to test next (from the bridge session's diff of the two
builds): f733b42 rebuilt the context and CONTINUED into play in the same
tap (resume + first sources started inside the gesture); 69da39f created
it and returned, so the second tap played on a context that never had a
source start in its birth gesture. If 5fc6e79 plays, keep that variable:
whatever creates the engine must also start sound in the same gesture
(warmContext's silent buffer alone may not count). Branch audio-dictation
(eee6011) is built on the reverted replace path — rebase before any use.
Coordination failure the same night: three bridge sessions pushed
audio changes within minutes of each other after the revert — the
one-at-a-time rule applies to them too; one owner per report.
Rule from Josh, applied from here: when it works, stop; when it breaks
right after my change, revert first; then one change at a time with his
ear as the test. Order when he's ready: (1) micRelease() (abort both
recognizers) at the top of play(); (2) the output meter as a DIAGNOSTIC
only (log, never act); (3) Fall, after the meter says what it does.

### The import-silence bug — FIXED 2026-09-27 (NIGHT-ROLL.md "Audio context rebuild only inside a tap")

Game Boy, then Chrono Trigger: imported song silent with a moving cursor,
every song after it silent until relaunch. Cause: Import's file picker
interrupts the AudioContext; the visibility handler rebuilt it outside a
tap, and iOS runs such a context mute. Rebuild now only inside a tap
(f733b42). Josh confirmed CT plays (with the new SNES chip audio). Follow
-up shipped the same night: Play waits for a chip render in flight, with
progress (b31ff7e). Chip renders moved to a Worker 2026-09-27 afternoon (NIGHT-ROLL.md "Chip
render in a Worker"); iPad verification pending. Open: SNES echo path.

### Big imports and device storage — FIXED 2026-09-27 (NIGHT-ROLL.md "Big drafts")

Josh's Chrono Trigger import (92 .spc) hit "quota has been exceeded" on
the iPad and the album seemed to vanish (it was under Open → drafts →
the folder). 92 captured SNES songs = 6 MB of notes; localStorage holds
~5 MB. Import and local-MIDI drafts now keep their notes in IndexedDB
behind a small stub; his compositions unchanged; saveDraft never throws
out of an edit when storage is full (⚠ line + info strip instead).
Open: a storage meter in Settings; drafts that were already truncated
by the quota need re-capturing (the rows that failed said so).

### N64 (USF) — real rips done 2026-09-27, merged e8ca4bb (tools/n64/INTEGRATION.md §8)

Super Mario 64, Ocarina of Time (1.0 + 1.2), Majora's Mask: the USF
sets' shared library carries the whole sparse ROM, and the sequence
tables ARE reachable (SM64 in ROM; OoT/MM in the saved RDRAM), so the
EAD interpreter reads real music: SM64 38/38, OoT 108/109, MM 103/118
(the misses are ocarina songs and cutscene effects, not sequences). New
tools/n64/usf.mjs + ead-usf.mjs; three interpreter bugs fixed (SM64
note priority opcode, OoT/MM channel B0–BE, s8 sequence register → a
"mm" ABI). Import-side: the picker takes the minis WITH the .usflib
(like PS1's lib); per-game manifest keyed on the lib's NUS code; bank
tuning not applied yet (+21 convention), drums unnamed.

### Nintendo 64 (USF) — IN THE APP 2026-09-27 (NIGHT-ROLL.md "Nintendo 64 import")

File → Import takes the .miniusf files WITH their .usflib (multi-select
all). Verified on the real Super Mario 64 set (38 rows; Title, Main
Theme, Dire Dire Docks full length with loops). Synth voices; the N64
voice (VADPCM banks) is Phase C in tools/n64/INTEGRATION.md. Bank
tuning not applied (+21 convention): pitches may sit an octave off on
some instruments — Josh's ear decides. All six consoles now import.

### PlayStation (PSF) — IN THE APP 2026-09-27 (NIGHT-ROLL.md "PlayStation import")

File → Import takes the .minipsf files WITH their .psflib (multi-select
all). Verified on the real FF7 set (90 rows; Prelude, Tifa, Main Theme
full length with their loops and tempo changes). Synth voices; the PS1
SPU renderer (VAB/AKAO instruments) later. Next: N64.

### Genesis (VGM) — IN THE APP 2026-09-27 (NIGHT-ROLL.md "Genesis import")

Josh: "is it gonna download games to test it with?" File → Import takes a
.vgm/.vgz set (multi-select), synth voices, the header's loop point as
the loop: annotation. Verified on the real Sonic 1 set. Next: PS1 (minis
+ psflib together), then N64 (miniusf + usflib); Genesis sound chip
(YM2612 + SN76489 renderer) later.

## FOR THE TERMINAL — 2026-09-27 evening (from the Ask session; Josh's ruling: Ask never implements)

1. **Bridge prompt**: add the rule to BRIDGE_SYS_FULL in tools/claude-bridge.mjs —
   the Ask session answers, diagnoses, relays, queues; it never edits code,
   commits or pushes. (CLAUDE.md "Hard rules" now says it; the prompt should too.)
2. **Capture jobs**: Josh wants YOU to bring a design advisor (Plan agent) and
   then implement, scope = captures + their publishes first, "maybe more". A
   read-only design run was started from the Ask session and cut off when its
   process ended; nothing landed. Advisor brief to reuse: job model (kind, id,
   title, items with status/progress, persisted mirror, survive panel close /
   reload / tab suspend); UI (a ⏳ indicator + jobs sheet; the capture panel
   becomes a VIEW onto a job; cancel/retry/dismiss); which operations become
   jobs first (captureChipTrack loops, commitImports) and later (Publish all,
   chip renders on the Worker, audio export); concurrency + cancellation rules;
   4–6 shippable commits each with its help entry + FEATURES keyword +
   NIGHT-ROLL.md section.

## N64 + PS1 IMPORTS — BROKEN ON THE iPAD (Josh, 2026-09-27 17:46, from the Ask chat)

Ear reports, his words (the failing tests; verify against the real
rips on the Mac before touching the app):

- N64 (Mario 64 set, build 8b83162 or later): "every song imported
  almost instantaneously and I think they all said like one note. Then
  I opened one of the songs and it was all messed up — I can recognize
  some of the notes in there but they're definitely in the wrong
  timing. There are remnants of the real song in there." Later: "the one-note thing might be a red herring — maybe it was
  one note in the loop — when I opened the song there were tons and
  tons of notes, including some of the right notes but not in the right
  timing. But it definitely said that." (So the row status says 1 note
  while the draft holds many on a scrambled timeline.) So: the app
  capture yields ~1 note per row and a scrambled timeline, while the
  command-line dump of the same set was verified full length. Suspects:
  the app hook feeding the sequence parser a different sequence/bank
  than dump.mjs (the .miniusf ↔ .usflib pairing, sequence id from RAM),
  or the 10 ms rebin/loop stages on the N64 tick rate.
- PS1 (FF7 set): "Bombing Mission was just a disaster — all the correct
  notes are there in the right timing but there's some other noise going
  on that I can't explain. Tifa's Theme, a quieter one, is better, not
  so much noise, maybe still a little noisy. Maybe it has to do with the
  drums." Suspect: percussion/noise voices landing as pitched notes on
  melodic tracks (the Game Boy had the same bug: noise must ride ch 9 /
  a drums track), or one-shot samples with no root mapped to pitches. Josh's own read (17:53): "I remember the N64 and PlayStation
  imports are notes only — no instrument information. I opened Those
  Chosen by the Planet, which starts with really spooky drums, and it
  just sounds like noise." Fits: percussion voices (VAB drum programs)
  are being played as pitched synth notes instead of a drums track. His track chips on that song read "ch1 prog1 … ch9 prog44": the
  program number IS carried per track (in the name), no "drums" track
  exists — so the fix is a program → drums mapping (which AKAO programs
  are percussion for FF7; the VAB knows) routing those tracks to ch 9.

Owner: the terminal session. The Ask session never implements.

TERMINAL, 2026-09-27 evening: N64 — the app's own capture code replayed
on the real Mario 64 set on the Mac (scratch/usf-app-path.mjs, the vm
harness driving CHIPS.usf with the real tools/n64 modules) gives exactly
the CLI's result (7 tracks, 1419 notes, drums on ch 10, 72 s, loop 3.1);
the scramble is iPad-only and needs the device's ⚠ log (Copy all) and
the row's status text — asked Josh. PS1 — FIXED: `kitify` in
tools/psx/notes.mjs (NIGHT-ROLL.md "PlayStation captures: percussion by
rhythm"); the 90-song FF7 program survey (scratch/ff7-programs.mjs)
showed drum-mode degrees 24–35 (all kicks in the app) and one-pitch
programs (36 = hat) as the noise. Bombing Mission now: prog 26 → kick,
37 → snare, 41 → closed hat, 66 → open hat; Those Chosen by the Planet:
17 → hat, 40 → open hat, 50 → kick. Josh's ear decides; the row's
warning names the guess. Re-import FF7 to get the new mapping.
Later the same evening: envelopes now come from the driver's
instrument table (NIGHT-ROLL.md "PlayStation captures: envelopes from
the instrument table") — bells fall, pads hold, per instrument; the
generic 12% decay is only the no-table fallback. Pad tracks (a few very
long notes) also get a `track: trN voice=sine` hint at capture. Still
open: the drum heuristic (rhythm) — the table has no percussion flag;
Genesis/N64 instrument envelopes; the N64 iPad scramble (diagnostic
line ships in the capture row's ⚠ log — awaiting Josh's Copy all).
Then, still the same evening — PS1 CHIP AUDIO shipped: the driver's
own samples rendered in the app (NIGHT-ROLL.md "PlayStation chip audio").
Open: pitch per instrument unverified by ear (VGMTrans's rule); no
pan/reverb; SEQ/VAB games not rendered. (PS1 chip audio now persists: minis
per track + the lib once, on the device and in the archive at Publish
— one re-import + Publish of FF7 populates it for every device.) N64: Josh's ⚠ log shows the iPad's captures equal
the Mac's (notes, ticks, tempo, loop) — the "scramble" is after the
capture or in the listening; asked for a published Peach's Message to
diff. The "1 note" was the warnings count (now "1 warning").
Later (Josh: "everything has reverted to not using the correct
instruments"): every unpublished PS1 song lost chip audio after the
app relaunched (my iPad rebuild). Cause: chipSource named the device's
chip record only by the legacy albums/imports/ prefix or a published
album.json — captures in the console folders have neither until
Publish. Fixed 6d4d40e: a capture's folder is its record's slug.
Reproduced and verified in Brave against a real FF7 minipsf; vm test
added. Publishing FF7 was never required for chip audio; it still
matters for other devices.
Josh's edge case (same hour, "not that worried"): re-import the set
while one of its songs is open, re-capture that row, tap open — the
song kept synth voices until he left and came back. Reproduced the
steps in Brave: the re-capture re-kicks the render, open lands while
it runs, the render then publishes for the open song — so the state
machine is not stuck here. What is left: ▶ waits at most 25 s for a
render (play(), "console render still running after 25 s" in ⚠) and
a PS1 render on the iPad can run longer; a render that lands
mid-playback does not switch over until the next ▶ (by design since
the mute review). Next time it happens: Messages → Copy all — the
⚠ lines say whether the 25 s cap fired and whether a later ▶ still
played synth.
N64 — Josh published Mario 64's Title Theme ("that one is a disaster").
Diffed against the Mac's capture of the same set through the app's own
code: identical, every note. The disaster is in the listening: the
drum channel (1459 hits) sat at GM keys 35 + drum index, an arbitrary
offset, so toms and cymbals played for every hit, and instrument 13
(128 hits of one pitch) played as a synth note. Fixed: the PS1 kit
guess is now tools/kit-guess.mjs and the N64 writer uses it (Title
Theme: D15 kick, D17 snare, D33 closed hat, I13 open hat, the rest
toms/ride); drums always on MIDI channel 9, a melodic N64 channel 9
moves off it. NIGHT-ROLL.md "Nintendo 64 import" → Percussion.
Re-import Mario 64 to hear it. Still open: channels 10 and 12 (415 and
934 hits in a 4–7 semitone range) stay melodic under the one-pitch
rule — if they are percussion too, the rule needs Josh's ear on them.
Josh, same hour: "we're definitely not using the right instruments on
Mario 64 … a drum instrument where you play notes on … we definitely
don't have that." Right: N64 has NO renderer — every song plays synth
voices by program number. The game's samples (ADPCM in the bank, in
the .usflib's ROM/RDRAM) are there to decode; an N64 sample renderer is
the PS1 renderer's job again (bank table → samples → per-instrument
envelope → renderSpu-style mix). SHIPPED the same evening (an agent
built tools/n64/{vadpcm,bank,render}.mjs against the real set; the
terminal wired CHIPS.usf + the worker; NIGHT-ROLL.md "Nintendo 64
import" → Chip audio). RE-IMPORT Mario 64 once: the mini per track is
stored at capture now. Open, for Josh's ear: nobody has heard the
render yet (tests hold pitch + loudness); Title Theme inst 3 renders an
octave below its written key and inst 4 an octave above — the console
does that, the roll shows the written key; inst 5/7's pitch reading was
inconclusive. Not rendered: vibrato, portamento, pitch bends (N64 bends
still ignored in the roll too), reverb, pan, synth waveforms, volume
changes inside a note. Zelda (OoT/MM) banks: another layout, not
started.
Josh's first listen (same evening): Lethal Lava Land "sounds great",
Dire Dire Docks "right instruments … notes cutting off a little bit
early", Cave Dungeon (his list's first song) "sounds weird … sorts
itself out after a little bit" vs YouTube. Measured: Cave Dungeon's
intro instruments (bank 21 inst 0/6/7) render exactly an OCTAVE LOW
(written E4 → E3; the chord likewise) until the other instruments
enter at 3.8 s and mask it — so the Title Theme's "inst 3 an octave
below, the console does that" was our bug, not the console's. Both
(pitch rule, note release) handed back to the renderer agent with the
numbers; fix pending. "Bob-omb Battlefield" is in the list as the
rip's tag title, "Main Theme".
Main Theme (Josh): "a tiny bit off … a background rhythm instrument
… up strokes … a little too loud compared to the original"; "the
original is in stereo … are we getting volume information and stereo
information?" Answer given: volume yes (velocity + channel volume;
NOT fades inside a held note, NOT reverb), stereo no (pan is read per
note, not applied; the render is mono). QUEUED after the octave/cut-off
fixes: pan → a stereo render (the app's chip buffers are mono
Float32Arrays per track; chipBuffers/chipStart would carry two
channels), per-note volume fades (DA), reverb as a wet send. The
too-loud up-strokes may be reverb/fade related; re-listen after pan.
STEREO SHIPPED app-side 2026-09-28 morning (NIGHT-ROLL.md "Stereo —
pan per track"): CC10 → midiPan, `pan=` on the track directive with a
fader in the voice menu, a StereoPanner per track, stereo chip pairs
end to end. The renderers' pan (N64 EAD + Rare, PS1) and the CC10
writes are with the two agents; until they land, tracks sit centred
and the fader is the only pan. Re-import needed afterwards to get the
game's pan values into the .mid.
SHIPPED the same morning, all on the iPad: renderers' pan (N64 both
drivers + PS1) with CC10 in the MIDI; GoldenEye bends through the
note + one note per landed pitch in the roll; GoldenEye's own reverb
block (found in RAM, six all-pass sections) with cc91 sends; cc7 under
held notes (Rare) and DF/E0/DB/DA level steps under held notes (EAD;
DA was a signed step — parser bug fixed); EAD vibrato from the decomp's
state machine (Cave Dungeon's D8 1 is ±3 cents — nearly inaudible, as
the game); Open re-reads the published list; tap-to-hear the game's
instrument (PS1/N64). GoldenEye: no modulation in the set (no
vibrato to add); level still 10–13 dB hot vs the real player, not one
factor. DONE: EAD portamento (C7) from the decomp — no SM64 song uses
it; the Cave Dungeon "swings" were the pitch estimator reading other
voices between phrases. Every EAD sound-shaping op in SM64 is a fact
now (`res.stubbed` empty). IN PROGRESS (two agents): the Zeldas' bank
layout for the EAD renderer (OoT/MM, verified against the real
player); the Rare driver on Banjo-Kazooie / Donkey Kong 64 / Perfect
Dark — the no-hacks rule's test.
RESOLVED by the agent against the decomp (same night): (1) the
"octave low" IS the console — that sample's recording sounds C3 when
the note says C4 (gNoteFrequencies[39] = 1.0 plays it at its native
rate); no transposition in the script; render = console. (2) Dire Dire
Docks' notes end by their own envelope, as in the game (no D2 sustain
in that song). What both songs lacked was REVERB: D4 sends were
stubbed. Now rendered as SM64's comb (window + gain per level preset
from the decomp's level scripts — the rip carries no preset, so a USF
player's render differs from the game here). Vibrato (D7/D8/E3) still
stubbed. OPEN FOR JOSH: the roll shows the WRITTEN key while the
sound is an octave lower for such instruments (Cave Dungeon inst 0/6,
Title inst 3, and inst 4 the other way). Should the capture shift
each instrument's notes to the SOUNDING octave (root detected from
the sample, as the PS1 path reports "sample root")? Recommendation:
yes, for study the sounding pitch is the fact; the written key would
go in the .notes.txt header per instrument.

QUEUED (Josh, same night): tapping a note on a chip song sounds the
synth voice, not the game's instrument ("when I press notes on Dire
Dire Docks … it sounds them in our MIDI instrument sounds"). Chip
audio is one pre-rendered stream per track, so a tap has nothing else
to play. Design: the render worker keeps the set/bank loaded after a
render; previewNote asks it for ONE note through that track's
instrument (N64: renderN64 on a one-note result; PS1: renderSpu the
same way) and plays the returned PCM — latency tens of ms. After the
envelope fix and pan. SHIPPED 2026-09-28 (NIGHT-ROLL.md "Tap a note:
the game's instrument").
Josh's later ear report on Dire Dire Docks (after reverb): "the notes
on YouTube definitely have more sustain … dramatically … as if the
notes fade over a long period and ours cut off." Handed to the agent:
verify the envelope delay unit and the gate-end decay verbatim from
the decomp. RESULT (INTEGRATION.md §9.6, verbatim quotes): JP/US uses
the envelope delay unscaled, one adsr_update per audio update, 240/s
(the ×updatesPerFrame/4 scaling is EU/SH/CN only); the gate-end decay
is releaseRate×24 per update; the instrument's envelope is
[6→32700, 298→0, 1→0, hang] for every instrument that plays this
recording, so the game itself ends each note 1.24 s after onset — the
recording loops and would sustain, the envelope never lets it. Render
= the US game's arithmetic; nothing changed. UNRESOLVED against
Josh's ear ("dramatically more sustain" on YouTube): either that
video is not the US engine's output (OST/arranged/extended, an
emulator audio plugin), or something neither side sees. Next: Josh
names the video; A/B in a real USF player.
GROUND TRUTH (same night): a real USF player built on the Mac —
lazyusf2 (derselbst fork; kode54's repos are gone), arm64 build
without the recompiler, `scratch/usf2wav <mini> out.wav [secs]`
(recipe: scratch/lazyusf2/build-mac.sh; HLE ≡ LLE to −70 dB). Truth
WAVs in scratch/truth/. Findings: (1) note length — the engine's
notes are −40 dB by ~1 s and gone by 2 s, same as ours: Josh's
"Soundtrack" upload is not the engine (OST mix?). (2) REAL: ours
decays too fast in the first half second (truth −3…−8 dB at +0.3 s,
ours −18…−25; onset→peak 0.17 s vs 0.11) — the "cut off" he hears.
(3) REAL: our clock runs 4.7% fast vs the engine (onset fit 1.047 on
DDD and Title). (4) Cave's octave-low intro: the engine does it too.
(5) Title inst 3/4: silent/quiet in the truth where ours is loud —
volume/mute handling to check. Items 2, 3, 5 handed to the renderer
agent with the numbers.
RESOLVED (INTEGRATION.md §9.7): (2) early decay — no bug, the
per-note band reading was other voices; aggregate decay within 1–2 dB
of the truth on four songs. (3) clock — the decomp gives ×1.0028; the
4.7% is the emulator pulled faster than real time. (5) REAL BUG, and
the answer to "dramatically more sustain": the sequence VARIATION
flag defaulted wrong, so Dire Dire Docks captured 2 of its 8 channels
(390 of 1963 notes) — the missing six are the sustained pads — and
Title Theme played its ritardando-intro table with two extra
channels. Fixed in the parser + sequenceOfSet; captures of those two
change, so Mario 64 needs a RE-IMPORT. Policy: all channels captured
(the game's per-area ducking is state, not composition).

## FIRST LISTEN OF THE BATCH — 2026-09-27 night (Josh, before bed)

- Contra (published NES, terminal importer): "the very first note from
  each of Pulse 1, Pulse 2, and Triangle are not being played … a high
  hit there … could possibly be a problem game-wide … it is"; Game
  Over: "the very first three notes of Pulse 2 don't play, all in bar
  1". RULED OUT here: the headless capture has those notes (reconstruct
  from frame 1/8); the headless render's pulse audio starts at 0.1 s;
  the LIVE site in Brave renders chip audio for Game Over (all four
  buffers, lead 0.133 s = the first onset, pulse2 energy from 0.1 s)
  and the roll's first notes sit at 0.00/0.17/0.41 s; the square voices
  are oscillators, not samples (so no decode gap). NOT ruled out: the
  iPad — chip render failing there (archive fetch/token, 25 s cap) and
  the synth scheduler dropping notes at tick 0 on the first pass, or an
  iPad audio-start quirk. NEXT: Josh's Messages → Copy all on a Contra
  song, and a Mac listen of the same song (does it happen in Brave?).
- Tetris (NES): "some C2 notes on pulse 2 that are very, very long …
  sounds horrible … all the Tetris songs sound bad … some I feel I'm
  missing". FOUND + FIXED: pulse 2 wrote period $6B3 with the sweep
  register 0 — the sweep unit mutes any pulse whose target period
  passes $7FF, sweep enabled or not (shift 0 doubles: every period from
  $400 up is silent unless negate) — the console plays nothing, our roll
  drew 1.6 s C2 drones and the render played them. Fixed in
  reconstruct + renderApu (tests/nsf.test.mjs "sweep mute"); all NES
  albums re-captured and republished. "Songs missing": the NSF has 7
  slots — that is the rip. Unverified by ear.
- SNES/Game Boy batches: not listened to yet.
BATCH OUTCOME (2026-09-28 ~03:40): 29 games via tools/import-set.mjs +
Shadow of the Ninja and Ninja Gaiden by hand = 31 new albums on the
site, chip files in the archive. NES 14, SNES 8, Game Boy 9. Pipeline
fixes found by the batch: NES player writes $4015 before INIT
(Castlevania was silent), Zophar NES playlists are H:MM:SS (every
track was a 12 s "jingle" before), Game Boy player powers the APU
(NR52/NR50/NR51) before INIT (six sets were silent), NSF expansion
chips refused by name (VRC7/5B/MMC5 sets captured 2A03-only
fragments), the sweep-unit mute (Tetris). All NES albums re-captured
after the sweep fix (e8a5da1). FF6 and A Link to the Past skipped —
Josh had published them in-app. iPad NOT rebuilt (unplugged): the
web has the render fixes; the iPad's packaged render lacks the sweep
mute until the next build. GoldenEye: agent running overnight.

## NO ONE-TIME HACKS — AUDIT 2026-09-27 (Josh: "we should have no one-time hacks in any of our capture engines")

Rule now in CLAUDE.md. Audit of tools/ (grep for game names, codes,
addresses): (1) HACK: `SM64_PRESET_OF_SEQUENCE` in tools/n64/render.mjs —
reverb preset per Mario 64 sequence id, copied from the level scripts.
Assigned to the renderer agent: read the engine's reverb state from
the mini's save state; no table. (2) SOFT: `TIMER_DIV_FF7` default in
tools/psx/akao.mjs — the AKAO tempo divisor is a driver-version
constant defaulting to FF7's; should be chosen from the AKAO header
(version/timestamp) with a warning when unknown. QUEUED. (3) OK:
`USF_GAMES` in tools/n64/ead-usf.mjs — a where-to-look manifest
(engine dialect, song-id convention) consulted after generic table
detection; `abi` sm64/oot/mm are engine dialects, not games. (4) OK:
tools/package.mjs FORBIDDEN is a licensing filter. The ducking fix in
progress reads the engine's channel state from the save state (generic
for every EAD-engine game), not a Dire Dire Docks list.

## GOLDENEYE 007 (N64, Rare) — QUEUED 2026-09-27 (Josh: "one of my favorite games of all time")

Probed the USF set (/tmp/claude-501/rips/n64-ge, NUS-NGEE-USA.usflib,
60 minis, `_enablecompare: true`): `locateEAD` finds no EAD tables
(expected — Rare did not use Nintendo's sequence player), so the app
says "a driver Night Roll cannot read yet". The ROM image (513 KB in
the rip) holds 10 candidate libultra ALBankFile headers ('B1'), no
MTrk, no '1172' magic where I looked. Known shape (community tools:
SubDrag's N64 Midi/Sound Tools): Rare's music table → 1172-compressed
ALCSeq (the SDK's compressed MIDI) + standard ALBank ctl/tbl with
ALEnvelope times in microseconds. Work: locate GE's music table in the
rip, decompress, parse ALCSeq → notes (a second N64 driver beside
seq-libultra), read ALBank, render (the N64 renderer's sample/ADPCM
code is reusable; the envelope model differs). The ground-truth player
(scratch/usf2wav) renders GE for reference. Next N64 job after the
sustain fix and the batch import review.
SHIPPED overnight (2026-09-28 ~04:10): tools/n64/rare.mjs — the song
table found in RAM, 1172 = raw DEFLATE, the SDK's compressed MIDI,
the SDK bank, renderRare (NIGHT-ROLL.md "Nintendo 64 import" → Rare's
driver; INTEGRATION.md §10). All 58 songs published as
albums/n64/goldeneye-007 with minis + lib in the archive. Unheard by
anyone. OPEN for Josh's ear: written vs sounding octave on programs 24
and 44; program 58 is a drum kit by ear but shows as C2/E2 melody
(ranged key maps defeat the single-pitch rule — the bank's percussion
flag is absent from the rip); no pan/reverb/vibrato; level offset.
iPad build still pending (unplugged).
~04:40 Josh (awake, in the browser, via Ask): "why is the chip audio
unavailable for GoldenEye songs?" — his ⚠: "token can't see
joshcough/nsf-archive (HTTP 404)". The FILE was missing: the terminal
importer never uploaded a set's shared library (only rec.bytes and the
per-track files), and my two "already in the archive" checks were
wrong (`gh api --jq .sha` prints "null" on a 404 — mega-man-2.nsf was
missing too). Fixed: both files uploaded and verified by size; the
importer now uploads rec.libs named as commitImports does; vaultFetch
follows the sha to the blobs API for files over 1 MB (Mario 64's lib
is 1.2 MB — the published SM64 album has no nsf block at all, it was a
one-song in-app publish; a full publish of Mario 64 from the iPad
would fix that). Verified: Dam renders on the live site with Josh's
own token, 15 chip tracks.

## GITHUB ORG FOR NIGHT ROLL — QUEUED 2026-09-27 (Josh)

"We need to get a Night Roll organization or user on GitHub so that
when people share their songs, it comes up as Night Roll instead of my
name." Today every published song and shared link lives under
joshcough/night-roll (and the archive under joshcough/nsf-archive), so
a shared song shows Josh's handle. Plan: create a GitHub organization
(e.g. nightroll), move night-roll + nsf-archive into it (GitHub
redirects old URLs; Pages moves to nightroll.github.io/night-roll or
a custom domain), update the app's default repos (cfg defaults in
index.html: songsRepo, nsfRepo/nsfBase, the raw/Pages bases, the
Capacitor shell's remote), the bridge/CI settings, and the share-link
base. Decide before the App Store listing (the listing's URLs point
at whichever it is). Josh creates the org (it needs his account); the
terminal does the moves.
DONE by Josh the same night: org https://github.com/Night-Roll-App
(joshcough is admin) and nightrollapp@gmail.com. TRANSFER RUN 2026-09-29
at Josh's go: both repos under Night-Roll-App, Pages at
night-roll-app.github.io/night-roll (legacy build, .nojekyll), local remotes
switched, saved device settings translated in cfg(). The old
joshcough.github.io/night-roll address is gone (Pages does not redirect).
MOVE CHECKLIST, as run (run
when Josh is not importing/publishing): 1. `gh api -X POST
repos/joshcough/night-roll/transfer -f new_owner=Night-Roll-App` and
the same for nsf-archive (GitHub redirects the old URLs). 2. Enable
Pages on the org repo (Actions workflow already deploys) → new base
https://night-roll-app.github.io/night-roll/. 3. index.html: cfg
defaults (songsRepo joshcough/night-roll → Night-Roll-App/night-roll,
nsfRepo joshcough/nsf-archive → Night-Roll-App/nsf-archive, nsfBase,
raw bases in readBase, APP_BASE/share-link base, any "joshcough"
string), tools/claude-bridge.mjs, the CI workflow, privacy.html and
docs/app-store-listing.md URLs, README, the Capacitor shell's remote
+ build. 4. Local remotes: `git remote set-url origin
git@github.com:Night-Roll-App/night-roll.git` here and in
night-roll-app. 5. Josh: a GitHub token that covers org repos on the
iPad (a fine-grained token scoped to his own repos will not), then
Settings → GitHub on the iPad shows the new repo. 6. iPad build;
old Pages link redirects for a while, tell the son.

## TRACK NAMES FOR m3u-LESS RIPS — OPEN 2026-09-28

Zelda (NES), Super Mario Bros. 3 and the Bullet-Proof Tetris came from
Zophar rips with no .m3u; their MP3 companions are named "Track N" too,
and the VGMPF track order does not match these rips' slot numbers (Zelda
slot 1 is an 80 s loop, the wiki's #1 a 2:49 title). No source with
slot numbers found; not guessing. SHIPPED the same day: a playlist
picked on its own (no import running) names the open song's album by
chip slot — local drafts renamed in place, a published album in one
album.json write (NIGHT-ROLL.md → File; HELP "names the open song's
album after the fact"). So the day a real .m3u appears, one pick names
them; until then Josh renames by ear (File → Rename) or leaves them.

## PLAYSTATION BEYOND FF7 — SHIPPED 2026-09-28

The AKAO driver version comes from the file (header layout 1/2/3 by
shape, the tick clock read from the driver code — `li a1, DIV` + `jal`),
so FF8, FF9, Chrono Cross, Parasite Eve and SaGa Frontier parse and
render with their own samples (tools/psx/INTEGRATION.md §7 has the
per-game table: tag lengths match two passes to 0.998–0.999 on FF7/FF8/
FF9/SaGa; PE and CC tags run ~10% long, the fade). SaGa Frontier's
4-byte minis name the song by index (pickAKAO). Sony SEQ/VAB renders
(Symphony of the Night's two sequences). One resolver for capture,
render and worker: tools/psx/capture.mjs `psfSong`. NOT SUPPORTED, with
the app's words: Suikoden II (Konami
KDT), Wild Arms ("pQES" v ebf00101) → "no SEQ or AKAO music data in this
file — a driver Night Roll cannot read yet"; Mega Man X4 and most of
SotN are XA audio streams, not sequences. None of the new sets are
imported yet.
FF Tactics and Xenogears (Square's smds/wds driver) import since
2026-12-02 (tools/psx/smds.mjs, NIGHT-ROLL.md "PlayStation: Square's smds
driver"). Owed there: (1) no reference recording yet — no Homebrew PSF
player rendered one, so pitch, onsets, levels and the drum table's
volume/pan are checked against our own render only (plan §6); (2)
vibrato (0xD7/D8/D9/DA/DB), volume/pan wobble (0xE3–E6, 0xEB–ED) and slur
(no re-key) are read, not played; (3) header bytes 0x18/0x1B (likely
master volume and reverb depth) unread; reverb on/off is not sent (the PS1
render is dry); (4) the 0xD4 glide's direction (from the note, by depth)
is VGMTrans's reading, unconfirmed by ear; (5) length unconfirmed — two
passes miss the length tag by 4–21% with no tag explanation (Fable review
2026-12-03), the first songs a reference recording must settle: Xenogears
111, 116, 118, 119, 124, 215; FFT 111, 134, 133, 206, 227; (6) partly
silent, said in the capture: Xenogears 216 Awakening (48 notes on bank 0,
not in its image), 908 suijyo (record 3:23) and 911 zeboim (record 5:9)
name records their bank lacks; 108a/108b play drum key 76, which has no
drum-table entry.

## GAME INSTRUMENT LIBRARIES — STARTED 2026-09-28 (Josh: "a killer feature — use instruments from any game ever")

Goal: any track in Josh's own songs can use an instrument from any
imported game. Not shipped in the app (copyrighted audio); lives in the
archive repo beside the chip files; tutorials may show importing but
never where to download. Plan: (1) extract every PS1/N64 album's
instruments — samples deduplicated, key regions, tuning, envelope, pan
— and NAME them by measurement (a best guess, editable), into
`<slug>/instruments/` in the archive (instruments.json + WAVs with
loop points); (2) an instrument browser: pick a game, play each across
the keyboard; (3) a track's voice can be a game instrument, recorded
in the song's track: directive so it plays on any device; (4) SNES
next (samples from the SPC's DSP memory), NES/GB/Genesis as synth
presets later. (1) DONE 2026-09-28: tools/instruments/ (NIGHT-ROLL.md
"Game instrument libraries"); all 14 PS1/N64 libraries published to the
archive at <vault folder>/instruments/ (one commit per album, checked
by size; ~270 MB — FF8/FF9/Chrono Cross carry a sample set per song).
(2) DONE 2026-09-28: File → 🎛 Instruments… (NIGHT-ROLL.md "Game
instrument libraries" step 2/3) — games, alphabetical A–Z (natural
sort, not most-used-first — Josh: FF7's list "is just a giant list"),
or by song, plus an "Instruments in this song" shortcut for a game song
you have open; tap plays one. (3) DONE 2026-09-28: the voice & color
menu's "Game instruments ›" family (same games/songs navigation) — any
track in your own song can borrow one as its voice, recorded as the
track: directive's voice= (game:<vault folder>:<instrument id>) so it
syncs/publishes like any voice; playback renders through
tools/instruments/play.mjs and caches, falling back to the track's own
synth voice (never silent) if a library/sample can't be reached.
NEXT: SNES instruments (from the SPC's DSP memory), then NES/GB/Genesis
as synth presets.
Josh's SF2 idea (same day): also WRITE each library as a standard .sf2
(usable in any DAW), and let the app LOAD any .sf2 as voices (fan game
fonts, a better piano than FluidR3) — ordering vs the browser is his
call, asked.

THE ARCHIVE, for the record: joshcough/nsf-archive, PUBLIC (that is
how other devices and Josh's son get chip audio without a token),
~76 MB, one folder per game holding the files Publish uploads. Set in
File → Settings → GitHub (defaulted, so it never needs touching).
Josh accepts the take-down risk (2026-09-28: "someone can ask you to
take it down, and you might have to … I'm willing to live with that").

## CONSOLE ORDER + GENESIS PARKED — 2026-09-28 (Josh)

Instruments next: SNES (samples from each SPC's DSP memory, merged per
album) → NES/Game Boy presets (pulse width + volume-fade shapes, named).
Genesis: PARKED — existing capture work stays; no new Genesis work now;
when a console is next added, Genesis goes first, following
docs/adding-a-console.md (the whole checklist: rips, ground truth,
capture, chip audio, publish, instruments, terminal import, listening
pass, docs).

## SAVE / PUBLISH / STORAGE — ADVISOR DECISIONS 2026-09-29 (Josh: "if the decision is to do something, put it in open-items and DON'T do it now")

1. CLOSE GUARD — DO (narrow). Today nothing guards a switch: loadSong()
   runs straight from the picker. Build: when switching to another song
   via Open/the picker while the ● shows (songUnsaved() and auto-save
   off), an in-app sheet "SAVE CHANGES TO <song>?" with Save (then
   switch) and Don't Save (switch), dismiss = stay. Skip it for a
   never-saved Untitled song and when there is no ●. Never on album
   auto-advance (a running album cannot stop for a sheet), never on
   backgrounding (iOS gives no chance to ask). No "Keep working copy"
   button: the working copy is kept regardless. Needs a two-action sheet
   (appConfirm is OK/Cancel only).
2. AUTO-PUBLISH ON SAVE — DO NOTHING. It reverses Josh's own ruling that
   Publish stays separate from Save; the songs repo is public; every save
   would be commits; it would hit the newer-save-from-another-device path
   far more often, unattended. If ever built: default off.
3. RECORDING STORAGE — DO (cleanup). No duplication: clip bytes live once
   in IndexedDB (store "audio", key songKey|file); the working copy, Save
   checkpoint and stash hold only the text naming the file. The gap:
   idbAudioDelete is never called. So deleting a song, or Revert to repo
   copy, leaves its recordings on the device forever, and Rename/Save
   As/Move (renameLocalKeys) does not move them — a renamed song with an
   unpublished recording can lose its clip. Build: idbAudioMove beside
   idbDraftMove in renameLocalKeys; idbAudioDelete for each clip when a
   song is deleted and on Revert to repo copy; optionally a one-time sweep
   of audio entries whose song no longer exists. The rename case is a
   real data-loss bug: do it before the rest.

## SCREENSHOTS FROM THE APP TO CLAUDE — QUEUED 2026-09-29 (Josh: "I wish there would be a way for me to send you screenshots from the app itself")

A 📷 in the ✦ AI panel: pick an image (an iPad screenshot from Photos —
works in Safari and the app) or, in the iPad app, capture the app's own
view (a small native plugin: WKWebView takeSnapshot). The image rides the
bridge with the message (the bridge saves it under its jobs dir and puts
the path in the prompt so Claude Code reads it). Also useful: attach
automatically to "this looks wrong" reports.

## INSTRUMENT PICKS NEED YOUR OWN COPY — ASKED 2026-09-29

Josh: changing a track's instrument is a write to the song, so only on
songs he can edit (his compositions / local copies); game captures stay
read-only except annotations (already true: captures open read-only and
Save As forks). Today a voice pick is stored as a track: annotation and so
works on any song. Plan: the voice menu's instrument picks (and, pending
his answer, volume and pan) only on editable songs, with a line pointing
to Edit locally / Save As; colours stay free. PARKED by Josh ("I wouldn't want to think about it right now"): two
options — lock instrument/volume/pan on songs he can't edit (his first
answer: lock volume and pan too), or allow changes and have Save offer to
make his own copy. Nothing changes until he picks.

## ARCHIVE BY CONSOLE — DONE 2026-09-29 (Josh: "why is the NSF repository not following the same directory structure")

Night-Roll-App/nsf-archive is flat (each album's vault at the root, named
by its slug; tetris.nsf vs tetris.gbs collided). Plan: git mv into nes/,
snes/, game-boy/, n64/, ps1/, ps2/ matching albums/; update every
album.json nsf.vault (instrument folders follow the vault); cfg-style
read translation for game-instrument voice ids that embed the old vault
("game:goldeneye-007:…" in Josh's songs), so no song breaks; devices
re-fetch each game file once under its new path (the IDB cache is keyed
by path). After the current Zelda fixes.

**Read translation actually landed 2026-09-29** (the plan above named it,
but it wasn't shipped when the archive moved — Josh's Ambush song surfaced
it: he picked a Final Fantasy VII instrument, and the pick fell back to
synth because `gameVoiceVault("final-fantasy-7")` still resolved to the
pre-move path). `resolveGameVault(idVault)` (index.html) resolves an old,
prefix-less vault to its album's current one via `instAlbums()`, matching
by stripping the console prefix; every game-voice reader goes through it
(`gamePreloadForSong`, `gameVoiceLabel`) or its sync counterpart
`resolvedGameVaultSync` (the voice menu's own current-voice marking/drill —
kept synchronous on purpose, see NIGHT-ROLL.md "Render races on the SAME
popup"). `gameLibSync`/`gamePreloadTokens` stay keyed by the ORIGINAL vault
throughout, so nothing about the in-memory caches changed shape. Test:
"game instrument voice: an OLD-form vault …" in tests/night-roll.test.mjs.

## TWO PRODUCTS? — IDEA 2026-09-28 (Josh: "not sure that we should take action on it")

"It's almost like we have two different products here. One is like Retro
DAW and the other one is the Learning DAW or the Annotations DAW. Maybe
later we rename them and ship them like that." Notes: one engine (roll,
annotations, playback, importers) — a split is packaging, and the
EDITION switch (web / app) already builds variants. The learning side
needs no rips (annotations, theory tools, own songs, starters): no
take-down exposure, easiest App Store story. The retro side carries the
rips, game instruments and the archive — the killer feature and all the
risk. Cost of splitting: the combination (a game song's notes read AND
heard with its own instruments) is part of the magic. Decide at store
time, with the org move.

## SUBSCRIBE TO OTHER LIBRARIES — IDEA 2026-09-28 (Josh: "not saying we should do anything about this right now")

"You should also be able to specify other repos that you want to pull
songs and instruments from … someone else does a bunch of work to import
a bunch of other games, and they want to use both sets." Shape: your own
songs + game-files repos are where you WRITE; any number of other
people's pairs are read-only SOURCES; the Open sheet's catalog is already
a union (initCatalog merges the site manifest with the bundle), so more
sources are the same merge, labelled by owner. The one change worth doing
EARLY: album.json's `nsf` block should record which archive holds its
files (e.g. `nsf.repo: "joshcough/nsf-archive"`) at publish time — today
`vault` is a path the reader resolves against ITS OWN cfg().nsfBase, so a
subscribed album would look in the wrong archive; albums published
before the field would need a fallback (the owner's default). Instrument
libraries ride along (they are files in the same archive). Open question:
two sources with the same album slug — show whose copy.

## RELEASE GATE — QUEUED 2026-09-27 (Josh, evening)

AUTOMATIC HALF DONE 2026-09-29: docs/release-sweep-2026-09-29.md (56
real sets through the app's own import path). Fixed from it: same-title
songs dropped "name taken" (49 N64 songs; now numbered, OoT/Banjo/DK64
re-captured). Still open from it, not investigated: 4 Chrono Cross
tracks 22-63 min long ("Cave Ambience" 3769 s — an ambience loop with no
end marker?); Majora's Mask #116 "New Wave Bossa Nova with Lulu" is 0
notes (its sequence uses the unimplemented `runseq` op); the 15 FFX
"Hymn/Hum of the Fayth" tracks capture as one note — CHECKED: each is
one note playing a stereo pair of samples (two regions), a sung
recording, the same class as The Prelude; correct. SNES captures never
report a loop (by
design: the loop scan is skipped for tagged SPC sets). The listening
half is still Josh's.

"Before we release this for real … imports of several more games on
all the systems and listen to basically every song … iron out every
possible bug … find games with obscure hardware and test those … if
they don't work, say we don't support this kind of game." The plan:
- A matrix, per console: 3+ games each, every song listened to once,
  a line per song (ok / report). NES: expansion audio (VRC6, VRC7,
  N163, MMC5, FDS, Sunsoft 5B) — what tools/nsf does with each, and
  a clear "this cartridge's extra sound chip isn't supported" if not.
  SNES: uniform (SPC700) — stress with big sample sets. Game Boy:
  uniform. Genesis: VGM with extra chips (YM2612+PSG only?). PS1:
  AKAO (Square) renders; SEQ/VAB (libsnd) games capture notes but do
  NOT render ("SEQ/VAB playback is not rendered yet") — either render
  them or say so at import; other drivers unsupported. N64: EAD only
  (SM64; OoT/MM bank layout not started); Rare/Factor 5/other drivers
  unsupported — say so.
- Every unsupported case must fail with a sentence that names the
  chip/driver, never a silent synth fallback.
- Josh's ear is the test; the terminal keeps the matrix here.
PS1 — Anxious Heart (Josh: bar 1 great, bar 2 "way louder", "every
other bar", fine from bar 10): the pad's expression fades swell inside
held notes; the render froze each note at its note-on volume. Fixed:
per-note gain breakpoints, followed sample by sample (NIGHT-ROLL.md
"PlayStation chip audio" → Volume inside a note). Measured: per-bar RMS
went from 4 / 29 / 15 / 29 to a steady 36 (swell up, swell down).
Re-render happens on open; no re-import needed (the render reads the
stored files).
PS1 — Cry of the Planet (Josh: "just missing a bunch of notes … the
repeating motif melody … the most important part"): the motif is one
held D slid through +7 +5 −4 −3 +2 −7 every eighth (293 slides on each
of three voices); pitch bends were counted and never applied, anywhere.
Fixed for PS1: slides ride the note, the MIDI/.notes.txt split it into
one note per landed pitch, the render bends the voice (NIGHT-ROLL.md
"PlayStation chip audio" → Pitch slides inside a note). The roll needs
a RE-IMPORT (the split happens at capture); the render bends on open
either way. STILL IGNORED: N64 pitch bends (the capture warns "channel
pitch bend"); Genesis/SNES/GB paths capture the chip's actual pitch, so
they are not affected.

## FFX "THE PRELUDE" CAPTURES AS ONE NOTE — CLOSED 2026-09-29: CORRECT

Final Fantasy X imported (92 songs, BGM/WD). "The Prelude" came out as a
single note over 48 s, and is the only song that did. Answer: the song IS
one note. Its bank (/wave/wave0048.wd) holds a ~895 KB sample, about 35 s
of PS-ADPCM, and the BGM (music048.bgm) plays it with one note held 96
quarters. The harp arpeggio is a recording inside the sample, not
sequence data, so no reader could turn it into notes. The console-audio
render plays the recording. Josh's ear, same day: it is only the 8-bar
opening of the 3:45 OST "Prelude"; the classic arpeggio (from ~0:46 on
the OST) is missing. Checked: the WD is a stereo pair (two regions, pan
0 and 127, ~17 s each), the rip's own comment tag says "Zanarkand City
(Intro)", its length tag is 1:36 (the 48 s note twice), and no other of
the 92 tracks' titles or comments is a Prelude. So the rip holds only
the intro; the arpeggio section is not in this set (likely the OST's
own arrangement — not verified).

## SOMEDAY / MAYBE — ideas Josh likes, none of them urgent (2026-09-28)

Josh: "these are just ideas we might want to do someday, they're not
really that important." Do not start these unprompted.

- **Picture-in-picture** (a floating roll window when the app is left).
  Verdict from the terminal's advisor: HARD — web-only freezes off
  screen and needs a tap; the real route is a small native iPad add-on,
  about 15-25 commits for the roll alone, behind a switch away from the
  audio engine; the score view costs more. Cheap first probe on offer:
  a five-minute throwaway page to see whether the iPad shows a floating
  window at all. Details in the PICTURE-IN-PICTURE section below.
- **Album links** (Josh, 2026-09-29, from the iPad): while an album plays,
  the address bar should hold the ALBUM's link, so he can share it and
  the recipient gets the whole album playing — "or maybe they have to
  press play, but then it plays the whole album". Notes from the Ask
  session: song links already exist (the address bar carries the song's
  path with no extension, reflectSongURL); an album link would be the
  album's path (or ?album=…) and open in album-run mode on the first
  song with ▶ ready. iOS and Chrome refuse autoplay without a tap, so a
  visible "Play album" tap is the honest behavior. Link-mode
  (read-only songs from another repo) needs the same handling. Small to
  medium.
- **The dev loop as a reusable kit** (Josh, 2026-09-29, after the 📷 screenshots
  worked: "this AI thing should be a plug-in for all iPad apps… someone
  could sit there working on the app, sending screenshots back to the AI
  and telling it what's wrong — an amazingly cool feature"). What is
  already generic: the native Screenshot plugin (WKWebView snapshot →
  JPEG), the bridge (per-app Claude Code session, inbox notes, jobs, the
  shots folder, --say/--status), the in-app panel (docked chat, 📷
  thumbnail chip, dictation, "Now:" status strip), and the wireless
  install step (devicectl over Wi-Fi). What it needs to be a kit: split
  the panel + plugin out of index.html into a package for Capacitor /
  WKWebView apps; a Swift package version for native apps; a config for
  the bridge (which repo, which session); developer builds ONLY (never in
  a store edition: the bridge gives an agent the repo and a token — the
  EDITION flag already keeps it out of Night Roll's store build). Needs a
  Mac running the bridge + Claude Code (+ Tailscale for remote). Not now.
- **Automatic analysis for people who want the answers** (Josh, 2026-09-29, on
  Learning vs Normal mode: "most people just want everything handed to
  them… most people go to sites to have the analysis done for them
  automatically, and then they just read the analysis — maybe something
  we could build eventually"). A Normal-mode tool: key, chords per bar,
  sections/form, cadences, shown on demand (a button, never ambient; in
  Learning mode it stays off and the AI keeps not revealing). Josh feels
  strongly about the Learning-mode split itself; this is the follow-on.
- **Learning mode, grown into a curriculum** (Josh, 2026-09-29: "we can build
  in music theory quizzes, rhythm games where you learn to read rhythm,
  all sorts of stuff — this could really help you learn music and theory
  if we go slow and develop the right features"). Seeds already in the
  project: the tutor rules (derive, don't be told), glossary.md's
  "encountered vs demonstrated" ledger, the session-start quiz habit, the
  score renderer, the Ask tutor. Candidate features, each a small
  on-demand tool: quizzes drawn from the learner's OWN annotated songs
  (name this interval / chord / cadence in bars 9-12), rhythm-reading
  drills on the score view, ear training against the app's own synth,
  a progress ledger that promotes a concept only on demonstration. Not
  now; needs the Learning/Normal mode split first.
- **Themes** (the look is dark; other people may want another). Size
  from the Ask session: easy-to-medium. The whole look is nine CSS
  variables at the top of index.html and the canvas views read them
  through one cached helper, css(); a theme = a second set of values +
  a Settings switch (device-local pref) + cssCache reset and a redraw.
  Work: about a dozen hard-coded colors move into variables (the error
  red, white note text, shadows, overlays), the VexFlow score view
  needs checking per theme, a light theme needs a taste pass on the
  iPad (track/note colors were tuned on dark), the browser top-bar
  color (theme-color meta). Start with two themes, dark + one light,
  prove the switch, then add more.

## TERMINAL NOTES AS iPAD NOTIFICATIONS — DECIDED 2026-09-28: WAIT FOR THE APP STORE WORK

Josh asked whether the bridge's terminal notes could become iPad
notifications. Options weighed in the Ask chat: (1) local notification
from the shell while the app polls the inbox (only while running or
playing); (2) a push service (ntfy/Pushover) fed by the bridge — an
hour of work, no Apple setup, but note text transits a third party;
(3) real APNs push, which the App Store build gets anyway (developer
account + a small server piece). Ruling: no interim hack; do (3) with
the App Store work. Until then the email-per-finished-item habit stands.

## PICTURE-IN-PICTURE — ASKED 2026-09-28 (Josh, right after background playback worked on the shell)

Josh: "when I go to the home screen with a YouTube video playing it has
a small window I can swipe to the side or make smaller — can we do
that?" PiP is a video feature. Candidates, UNVERIFIED on the iPad:
(1) canvas.captureStream() into a hidden <video>, then
webkitSetPresentationMode("picture-in-picture") from a tap — shows the
roll/cursor in the floating window; (2) native AVPictureInPictureController
from the shell with a sample-buffer layer fed from the web view — big.
Risk to weigh first: a <video> element beside the audio engine we just
stabilized (the engine rewrites on 2026-09-27 all went mute); try only
after background playback has had real use, one step, by ear. Josh's ruling (2026-09-28, "none of this is actually necessary, but
add it to the open items and if it isn't too difficult maybe we can
try"): the window shows the piano ROLL and nothing else. Later, if that
is easy: whatever view is open (score / tracks / roll). Optional and
low priority; try only if cheap and only after background playback has
had real use.

SIZED 2026-09-28 (advisor, read-only): HARD. The roll redraws on
requestAnimationFrame, which stops when the app leaves the screen, so a
web-only PiP window would freeze on its last frame; only the 60 ms
scheduler interval keeps running. A web PiP also needs a tap to start
(no auto-PiP on leaving). The advisor says canvas.captureStream() is
broken on iOS (WebKit bug 181663); UNVERIFIED, since that bug may be old.
Real route: a small Swift Capacitor plugin (AVPictureInPictureController +
AVSampleBufferDisplayLayer) fed canvas frames from a timer, behind a flag,
estimated 15-25 commits for roll only; the score view costs more (many
canvases). First probe if wanted: a throwaway page, not index.html, that
checks whether any PiP window appears from a canvas in the iPad app.

## BACKGROUND PLAYBACK — DONE 2026-09-28 (step 2: navigator.audioSession "playback"; Josh: "basically good enough") (Josh, iPad: "when I background Night Roll can we keep playing music? YouTube does")

Facts from the repo: YouTube plays because it drives a real media
element; Night Roll plays through a bare AudioContext, which iOS
suspends when the app leaves the screen. The August silent <audio>
keep-alive was a 2 s LOOP whose wrap seeked and stalled the iPad
(removed c704c43); lock-screen controls were left out of album play v1
for the same reason (NIGHT-ROLL.md "Album play"). Candidates, all
UNVERIFIED on the device and to be tried ONE AT A TIME by ear (see the
audio-night lessons: known-good engine, no rewrites): (1)
navigator.audioSession.type = "playback" where WebKit supports it;
(2) route master to a MediaStreamAudioDestinationNode feeding a real
<audio> element that plays the live stream (no loop, no seek), plus
Media Session metadata for lock-screen play/pause; (3) the Capacitor
shell declares the Audio background mode, the reliable App Store route.
Owner: the terminal session.
STEP 1 (2026-09-28, night-roll-app 29a6cb6, awaiting a plugged-in build
and his ear): the shell ALREADY set AVAudioSession .playback in
AppDelegate; the missing piece was Info.plist UIBackgroundModes = audio,
now added. Nothing in index.html changed. Expected: console-audio songs
(chip buffers are scheduled whole) keep playing off-screen; synth-voiced
songs and album advance ride the page's timers, which iOS may throttle —
if those stop, step 2 is keeping the scheduler alive, not the engine.

## CAPTURES AS BACKGROUND JOBS — QUEUED 2026-09-27 (Josh, from the iPad)

Josh: "we ought to have some sort of a job system where the captures go
off into long-running jobs and you can reopen them to look at what
they're doing later — you should not feel worried about minimizing or
even closing that capture window as it goes." Shape: a job list (footer
or File menu) with per-job progress; the capture panel is a VIEW onto a
job, so closing it never cancels; chip renders already run in a Worker
and captures should follow. Same day, shipped alongside: sheets drag by
their title line (71af6ef) so Ask can sit beside the capture panel.
BUILT the same evening (branch `jobs`, merged): the general job core
(NIGHT-ROLL.md "Jobs (footer ⏳)"), captures and publishes as its first
two kinds, cancel / retry / interrupted-at-boot. Not yet: Publish all as
a job, captures in the worker (the design's later steps).
Design done the same day by an advisor: capture-jobs-design.md (job
model, ⏳ footer chip + jobs sheet, the import panel as a view, five
commits in order). Implementation not started; the terminal session or
the Ask session takes it on Josh's word.
BUILT 2026-09-29 (Josh's four asks): finished jobs (done/cancelled) clear
themselves ~10s after they end (failed/interrupted still stay for ↻/✕);
real progress bars on each job row (`jobFraction`) and in the new
publish dialog; a real publish dialog `#pubjobsheet` — one job, an
overall bar, a row per song with its own state, Cancel while running,
Close always never cancelling — opened by the folder Publish button in
Open → LOCAL, by Publish all, and by the jobs list's Open on any publish
job (replacing the old jump to File → Open → that folder); **Publish all
is now a job** (`publishAllJobStart`, kind `publishall`), one item per
pending song including the general chat, same publishing flow as
before, cancellable between songs, one at a time. Still not done:
captures in the worker (the design's last later-step).

## CONSOLE IMPORTS — ON MAIN 2026-09-27; GAME BOY IN THE APP

The five overnight branches (gbs, vgm, psx, spc, n64) merged to main at
33b185d on Josh's "no reason these couldn't be pushed to master". Each is
`tools/<console>/` with RESEARCH.md + INTEGRATION.md + a dump CLI +
tests in `npm test`. **GBS is wired into File → Import…** (same day, via
the bridge relay: Josh had the Final Fantasy Legend zip on the iPad) —
see NIGHT-ROLL.md "Game Boy import". Awaiting his test on a real rip
(FFL1: DMG-SAJ.gbs + 17 per-track m3us). VGM/PS1/SPC/N64 remain command
line only; next step per console: a real file from Josh's collection
(never committed), then the app hook per its INTEGRATION.md.

## GENERAL ASK (not per song) — SHIPPED 2026-09-27 (NIGHT-ROLL.md → The AI bridge → General chat)

Josh via the bridge: "we need to have some sort of main ask section
that's not per song … I'm talking to you on the death song from Final
Fantasy but nothing we're talking about has anything to do with that."
Shipped as the ♪ this song / ✦ general toggle at the top of ✦ Ask: own
store + bridge session ("general"), no song context, no annotation
tool, log at `ask/general.ask.md` published from the PUBLISH sheet
(own block + Publish all). Open: a way in with no song loaded at all
(today a song is always open, so the toggle suffices).

**GBS .m3u discovery (Josh, 2026-09-26) — two known app fixes before GBS
import works.** Zophar's rips of the two Uematsu Game Boy scores (The
Final Fantasy Legend, Final Fantasy Legend II —
<https://www.zophar.net/music/gameboy-gbs/final-fantasy-legend-the> and
`.../final-fantasy-legend-ii`) each ship a small zip holding ONE .gbs
(`DMG-SAJ.gbs` / `DMG-S2J.gbs`) plus one .m3u PER TRACK (17 and 19 files,
named `02 Main Theme.m3u`), not a single playlist. Sample line:
`DMG-SAJ.gbs::GBS,1,Main Theme - Nobuo Uematsu - Final Fantasy Legend -
©1989-12-15 Square,01:28,,10`. So: (1) `parseM3u` (index.html ~10058)
matches `::NSF,` only → needs `::(?:NSF|GBS),`; (2) the Import handler
(~10097) reads `m3us[0]` only → must parse every picked m3u and merge.
Recorded in tools/gbs/INTEGRATION.md, which previously claimed the m3u
handling needed no change. Josh has the FFL1 zip on his iPad already;
GBS is still command-line only, so the m3u fix lands with the app hook.

## THE AI BRIDGE, FOR EVERYONE — 2026-09-26 (NIGHT-ROLL.md "✦ Ask / ✦ Fill" → The AI bridge)

Josh: "I want to make sure everybody can run this with LM Studio or
Claude Code or both, or Ollama … that's what I am planning to roll out."
Rebuilt the bridge as one configurable server: upstreams by flag (LM
Studio and Ollama auto-found), Claude Code if installed (read-only by
default, `--claude full` opt-in), one model list, jobs for every model,
kept on disk until fetched + 24 h, `--token`, `--host`; tests in
tests/bridge.test.mjs against a fake upstream; README section; `npm run
bridge`. His box runs `--claude full --upstream lmstudio=…`; the iPad
now needs only the /claude URL for both models. Not done: a launchd
plist / `brew services`-style always-on; a per-song `--resume` session
to cut Claude's per-turn latency; a "Models" refresh button in Settings
(Test already re-lists).

## ASK TOOLS + CLAUDE CODE BRIDGE — SHIPPED 2026-09-26 (NIGHT-ROLL.md "✦ Ask / ✦ Fill" → Tools, Claude Code as a backend)

From the first .ask.md (graveyard-2). Josh's rulings, applied: the AI
writes any annotation he dictates (chord, section, key, tempo, loop,
note) — never on its own initiative; it can read other songs in the
repo; and Claude Code is his backing LLM. Built: OpenAI tool calling in
✦ Ask with app-run tools; `tools/claude-bridge.mjs` (OpenAI protocol →
`claude -p`, read-only repo tools + web) mounted at
`https://<mac>.<tailnet>.ts.net/claude`. Both verified in the browser:
Qwen and Claude each wrote the asked-for annotation; Claude also read
tools/song-diff.mjs and described it. The ntfy dev channel stays as is
(async requests to a live session — a different job).

For Josh's iPad: File → Settings → server URL
`https://joshuas-macbook-pro.tail136602.ts.net/claude`, Test, model
`claude-code`, context 100000. The bridge must be running on the Mac
(`node tools/claude-bridge.mjs &`; not persistent across reboots — a
launchd plist is the obvious next step if he wants it always on).

**What happened next (2026-09-26, from threnody-2.ask.md):** through
the bridge, Claude Code edited and pushed twice on Josh's "go"
(c2f0bcf: dictation refill + growing Ask box; 9cc232a: a tapped Stop
keeps the last sentence — fixing its own regression), because his
global permission mode is "auto". In other turns it told him it was
read-only, which is what confused him ("I was able to get you to
implement some things … but not everything"). The bridge prompt now
tells the truth about capabilities and binds CLAUDE.md. His other three
reports — the question vanishing when the sheet closes, answers lost
when he switches to YouTube, "very old messages" after coming back —
were one design gap: the reply was only stored when it finished and
the run died with the connection. Shipped: the job model (bridge keeps
the run; the app saves the question at send and fetches the reply on
return). Not yet seen on his iPad. Then (same day, through the bridge):
"scroll away from the dialogue after I send a message, maybe work on a
song, and when a message comes in get a notification … like the one in
the bottom right for error messages" → shipped: the ✦ reply footer
badge (⚠ pattern), polling continues with the sheet closed, and the
reply is keyed to the asking song. Not yet seen on his iPad either.

Open: replies through the bridge take 10–30 s (a Claude Code run per
turn); a persistent session per song (`--resume`) would cut that and
the cost; Claude's own tool use shows only as the thinking counter;
LM Studio's Qwen sometimes answers a first request with thinking only
(one silent retry is in); a launchd plist so the bridge survives
reboots. Dictation and prompt fixes from the same log shipped earlier
(3c280b5).

## COMPARE WITH REPO — SHIPPED 2026-09-25 (NIGHT-ROLL.md "Compare with repo")

Josh picked the roll overlay ("by far the best one") over a what-changed
list and an undoable Revert; those two stay available if he wants them:
- What-changed list on the ♪ line in Save & Commit (~80 LOC, reuse
  `cmpDiff`, rows in the annotation-row style).
- Undoable Revert: stash the draft, "Restore local copy" in File until
  the next edit/save (~25 LOC). Revert today is NOT undoable.
Open: he has not seen compare on the iPad; the swap button's wording;
whether the dashed/solid convention reads at a glance.

## SETTINGS SHEET — rebuilt 2026-09-25 (NIGHT-ROLL.md "✦ Ask / ✦ Fill" → Settings sheet)

Josh's "go" on all four: no Save button (every field saves on change;
Close/✕/backdrop/Esc always safe); Test has its own gold/red result
line, disables its button while running, aborts at 8 s with its own
diagnosis; Test picks + saves a model (his last pick if the server still
has it, else the first non-embedding id) and the model field is a
dropdown; AI section first, data locations folded into a `<details>`,
text inputs styled like the rest. Browser-verified on the Mac against
LM Studio (✓ line, dropdown of 4, saved) and against a black-hole IP
(⚠ no answer in 8 s). Not yet seen: the sheet on his iPad.

## SAVE & COMMIT SHEET — rebuilt 2026-09-25 (NIGHT-ROLL.md "Sync / Save & Commit sheet")

Follow-ups the same day, all applied: titles sit on the ✕ row (all
sheets); "open it to commit" became an Open button on each non-open
song; the redundant Close buttons are gone from every sheet (his ruling:
every dialog closes with the ✕ top right). Not yet seen on his iPad.

Josh's rulings, applied: song sections, open song first; a line when
music is edited, one row per unsynced annotation (with its ✕), one line
per song for unsaved chat (his correction: NOT one per message); the
token how-to gone unless there is no token; the button says "⇪ Commit
song"; whole sheet scrolls. Fixed on the way: "Commit all" marked an
edited composition clean without pushing its .mid (advisor's find).

Deferred (his call when wanted): "Commit all" shipping other songs'
MUSIC and CHAT too (~70 LOC: build a song from the draft doc, put the
.mid, per-key ask log). Until then the include-line says music and chat
commit from the open song, and a non-open song's ♪ line says "open it
to commit".

## ✦ ASK LOG — SHIPPED 2026-09-25 (NIGHT-ROLL.md "✦ Ask / ✦ Fill" → History / The log file)

Josh's rulings, all applied: no message cap, chat kept whole until he
saves; Save appends to one `<song>.ask.md` per song (no button, no nag);
Save doesn't clear; Clear chat = new session (asks only if unsaved);
the ● lights for unsaved chat; when local storage runs long, only
messages already in the file are shed and the window shows them from
the file. Deferred by him: explicit sessions ("not yet"). Open: browser
check of the earlier-messages bubble on a real trimmed log.

## P4 iPad → Mac AI route — DONE 2026-09-25 (recipe in NIGHT-ROLL.md "✦ Ask / ✦ Fill")

Works end to end from his iPad. Still open from the same list: the
in-browser backend's Test on the iPad (WebGPU), the Safari-on-Mac
https→localhost probe (P0). Ask input bug found tonight and fixed
(ca2ed02): a live 🎤 re-filled the box after Send.

## Pages builds are Jekyll: a bad byte in ANY .md kills the whole deploy (found 2026-09-23)

Three deploys failed today on `handoffs/handoff-2026-09-22-night-black.md`
("invalid byte sequence in UTF-8") — the site silently stayed on last
night's build while tests were green and I read the first failure as a
deploy collision. Fixed by re-encoding the file. Standing rule from now
on: after moving a handoff in, run `iconv -f UTF-8 -t UTF-8 file >
/dev/null` before committing. Recommendation for Josh's call: add a
`.nojekyll` file at the repo root — Pages then serves files as-is (no
Jekyll pass, faster builds, no Markdown parsing failures). Cost: none
found — the app never links to Jekyll-rendered pages; the path-form URLs
rely on 404.html, which Pages serves either way. Not done unasked.

## HANDOFF 2026-09-22 — Night Black / Carnival composition session (handoffs/handoff-2026-09-22-night-black.md)

Web-session record of Josh's 2026-09-19→22 composing. Applied
2026-09-23 without needing him: quiz marks logged (quizzes.md), session
concepts logged (supplemental-learning.md), `tools/query-lib.mjs` now
resolves a path without `.mid` and says what it looked for.

**Josh's rulings, 2026-09-23 — all applied:**
1. Rename **done** (he ruled "definitely"): `town-theme.*` → `carnival.*`
   (git mv, the album.json title override dropped, manifest rebuilt, a
   third boot-time path remap carries every device's per-song keys —
   draft, notes, edits, ts, tombs, lastsync, lastsong). Two more
   cleanups the same breath: `KeyChangeTest-07-26.*` moved from My
   Compositions to Night Roll Sketches (override moved with it); the
   Sketches copy of the FF1 battle theme (`ff1-battle.*`) removed.
2. Glossary **added**: encountered — mordent, Phrygian cadence, augmented
   sixth, line cliché, tritone substitution; demonstrated with his Night
   Black anchors — chromatic mediant, hocket, Lydian ♯4 / C(♯11), 13th
   chord, accented passing tone; neighbor tone gained the bar-20 anchor.
   His caveat stands: demonstrated ≠ retained ("sometimes I demonstrate
   them and don't know until after"); retention is what the quiz streak
   measures.
3. `albums/compositions/nightroll/night-black.md` **written** in his
   words (he confirmed every fact and that all of it was intentional).

**Glossary status ladder — RULED 2026-09-23, written into glossary.md:**
encountered → demonstrated (did it on purpose, word or no word) → owned
(chose it BY NAME before writing, then it worked — "the intentionality
of it"). Quiz streaks and repeat use do not promote; the streak rule
stays as a retention measure. The 2026-08-23 two-axis scale (PARKED
BACKLOG below) is superseded by this. Practical: when he says what he
is going for before writing a section, note it in the song's journal —
that note is the owned-evidence if the passage lands. No `owned` terms
yet. (He tabled further thought on this the same day.)

## LOCAL FOLDER MODE — SHIPPED 2026-09-15 to main (local-folder-design.md)

Josh's ruling: saving without GitHub is its own project and comes
before audio tracks. Two reasons: his son has no GitHub (Chrome on a
MacBook Pro), and GitHub removes content on DMCA notice, so a
recording that is not yours needs a durable home that is not GitHub.
Shipped on main (Josh: "that can go right into the master branch and
get deployed immediately"): Settings → Choose folder… (Chrome/Edge
desktop), reads folder-first with site fallback, every write to the
folder, catalog = site ∪ folder scan, 📁 Reconnect folder in the File
menu when Chrome wants a fresh grant. Details in NIGHT-ROLL.md "Local
folder mode". AWAITING Josh's field test on his Mac. Open: iPad/Safari
bundle fallback (v1.5); autosave-on-edit in folder mode (explicit Save
kept); copying the FF1 corpus into a folder for a folder-only user.

## AUDIO ("wave") TRACKS — SHIPPED to main 2026-09-17 (Josh: "all the wave stuff is ready to go")

Josh's son: "I wouldn't use it unless it supported waves." Design in
`wave-tracks-design.md` (revised after an advisor review, appended
there verbatim; verdict: ship with changes, §2 re-anchored). Shape:
an empty named track in the .mid + an `audio:` annotation (file,
bar.beat anchor, offset) derived onto the track at finalizeNotes like
voice/color; bytes on device until Save, then the folder or a
dedicated public audio repo; playback = one buffer source per pass
through the existing scheduler; waveform in the tracks view, a span
strip in the roll, nothing in the score. Hard rule added (doc §14):
other people's recordings never go to GitHub — a per-clip "someone
else's recording" toggle blocks upload. BUILT on `audio-tracks` per the
post-review design (NIGHT-ROLL.md "Audio tracks"): import (＋∿ + File →
Import), decode via OfflineAudioContext, per-pass scheduler events with
pass-end/album clamps and cycle chase, tracks-view waveform + drag,
∿ strip in every view, recording sheet (nudges, align first sound,
replace, local-only toggle), Save uploads beside the .mid. Merged to main
2026-09-17 after two days on the preview (pieces: trim/split/remove/move;
import auto-trim; 16th nudges; ♩ Tempo from this take, level 1). Also
shipped 2026-09-17: pitch-preserving slowdown (plan B: WSOLA in a
worker, cached per speed; tape-style is a device toggle in the sheet).
Beat mapping (tempo level 2) shipped the same day: automatic —
onset curve → DP beat tracker → downbeats by meter/accent → one tempo:
per bar; the sheet shows the map first, ◀/▶ downbeat corrects, Apply
writes. Still open: Save As / Move carrying `.audio/`, mic record,
per-piece loop, fades, transposing a take.
Also on main the same day: "show only this folder's songs" (his son's own
list). The preview repo stays as the branch-preview mechanism; it was
DEPLOYED for testing at
https://joshcough.github.io/night-roll-preview/ (repo
`joshcough/night-roll-preview`, Pages from its main; separate origin =
separate browser storage). Redeploy = `git push preview
audio-tracks:main`; rebase on main first so it carries the latest
songs. CI runs the full suite on the branch too (tests.yml).
Known gaps: Save As / Move to… don't carry `.audio/` bytes yet; no mic
record; no per-clip loop. Pre-existing quirk surfaced by this work:
`parseMidi` drops note-less tracks, so a composition's EMPTY voice
tracks vanish when it reloads from its saved .mid (the local draft
hides this on the device that saved it). Audio tracks recreate
themselves from their annotation; plain empty voices do not.

**Josh's rulings still needed (doc §11):** (1) does his son want a
record button; (2) dedicated audio repo as Josh's default; (3) Save
migrates to one batchCommit (today three Contents-API commits per
Save); (4) the "real state" rule reframed (doc §10); (5) mono downmix
at decode; (6) roll strip yes/no.

**Branch rule (Josh, 2026-09-15):** feature work on its own branch,
never merged to main until proven, deployed to a second repo
`night-roll-preview` with its own Pages site (separate origin =
separate storage = bug isolation). Audio doc §12.

## Album play — SHIPPED 2026-09-14, redesigned the same day

Round 1 (transport button behind a View toggle) confused Josh within an
hour: the button changed meaning, ⏮ changed meaning, the run ended
silently. Round 2 advisor ruling, shipped: the album is a STRIP under
the track row that exists only during a run (3/19 · next, ⏮ Prev, ⏭
Next, ✕); the only entry is File → Open → 💿 Play album; the transport
never changes meaning (■ pauses, ▶ resumes); the list wraps forever; no
repeat control. Two passes per looping song; screen-on OK. Details in
NIGHT-ROLL.md "Album play". Open: lock-screen controls (needs a media
element — reproduce the August stall on his iPad first), a passes pref
if 2 turns out wrong for a song, shuffle.

## HANDOFF 2026-09-12 — note length editing (handoffs/handoff-2026-09-12-note-length-editing.md)

Cloud-session proposal, Josh signs off before the model changes. Landed
the same day, no sign-off needed (its own "first fix regardless"): the
▦N chip in the duration row whenever a custom grid rules, and the grid
turning off when another song opens. Also landed earlier the same day:
duration chips visible in Select, gridFollowNote (the grid follows the
note you touch), pencil = one cell under a custom grid everywhere.

**Awaiting Josh's word (the handoff's §4):**
1. One chip row `32 · 16 · 8 · 4 · T · ▦N` = THE snap for move, resize,
   pencil length, pencil drag, paste, record — and kill the "32nds only
   when the song contains them" rule (32 is a chip).
2. Pencil = insert one cell, then the note is ordinary; value × modifier
   picker goes away (dotted = drag one more cell, or a long-press).
3. Resize = drag the edge in Select: finger-sized edge zones
   (max(14px, 30% of width); narrow notes: right 40% resizes, left 60%
   moves), a visible handle, "resize" in the arm message, NO dwell for
   edge grabs, live length readout.
4. gridFollowNote: keep, make opt-in, or drop? (It flips the chip to a
   quarter-triplet snap when you touch Ambush's lead — the handoff names
   it as a candidate for "everything moves in quarters".)
Acceptance list is in the handoff §5 (Playwright, iPad viewport).

## THE MENU — everything on deck (consolidated 2026-08-19)

**Music (the point of all of this):**
1. ~~B-part study → write the B~~ **JOSH WROTE THE B FIRST**
   (2026-08-19: cool-b-maj-with-b-part — key change to ♭VII, formal
   deceptive resolution across two Breaks, parallel-minor exit, a
   labeled Turn, prepared bass-alone dropouts, harmonic-rhythm shift
   as the "Deceptive A part"'s contrast device). The STUDY now runs in
   reverse: analyze the corpus's B parts to name what he already did
   and find what he hasn't tried. Protocol below still applies.
2. Bass variation in Cool Bmaj — the lead voice's two verbatim bars.
3. Rename his tracks in-app (top/chords/bass/counter — feature shipped
   2026-08-19, names settled in the 08-18 handoff). Josh's two minutes.
4. The `top` voice question — back to square (matched pair with bass)
   or keep sawtooth separation? Josh's ear call, parked.
5. FF1 analysis thread: prologue F#–C tritone (THE NEXT MOVE), 6.1
   Gm-vs-C7 open, prologue key untested; older per-song queue below.

**App — built, awaiting Josh:**
6. ✅ MERGED 2026-08-19 — Web MIDI → ● Record is on main. Awaiting
   Josh's Jamstik field test (desktop Chrome; Safari has no Web MIDI).

**App — design work wanted before code:**
7. Context-aware drum generation (Drummer-style; full requirements
   below — seeds, one-tap reroll, constrained randomness).
8. ✅ Drums in the score view — SHIPPED v1 2026-08-19 (percussion
   clef, role positions, x-heads, hands-up/feet-down voices, kit staff
   at the bottom). Read-only: score-side kit ENTRY still open; open-hat
   "o" marks and flams someday.
9. iPhone top-row treatment (chips unreachable on phones).

**App — implementation-ready, medium:** ALL SHIPPED 2026-08-19 —
10. ✅ Chord bands ride rigid moves (label transposes) + ⚠ stale marker.
11. ✅ Tombstones: deleted synced annotations stay deleted across
    reloads; cleared on Sync.
12. ✅ Adaptive 32nd grid (Josh's spec: only when the song HAS 32nds or
    you pick the 32nd duration). REMAINING pipeline half: fitBpm could
    label TMNT2-style 32nd-run captures 150 instead of 300 now that
    the editor grid can hold them — capture-side change, re-capture
    required, treat separately.

**Someday:**
13. music21 private answer key (guardrails below; useful at ~10
    annotated songs).
14. Instrument-panel piano zoom (parked until fat-fingers bite).
15. Guitar audio input (monophonic pitch tracking) — superseded for
    now by the Jamstik/MIDI path, kept as the amp-and-cable dream.

## RESTART CONTEXT — 2026-08-25, mid perf-hunt (Josh rebooting his Mac)

**The hunt:** severe perf degradation, iPad worst (120fps→6, worst
375ms), now his MAC also crawled (nothing in Activity Monitor, 84% RAM
free — below-process-stats gremlin). THREE advisor rounds done:
- R1 found + PROVED the zero-sample silent-wav loop (fixed: 2s real
  silence, pauses with transport).
- R2: onended cleanup — but it MISSED the default oscillator paths
  (the exact voices his compositions play); fixed all 8 paths.
- R3: verified deploy byte-identical, traced every per-frame path
  clean; verdict "time is outside app JS or edit-triggered."
**Josh's decisive live repro:** Airship (chip song) = clean 60fps;
graveyard-2 healthy after RELOAD through several passes; stutter
starts AFTER THE FIRST EDIT and persists until reload. Not the drums.
**Probe build d8a6fb4 is live:** HUD (?perf=1) has hot:-line (wraps
incl. saveDraft/saveLocalNotes/saveEdits/annoSnapshot/finalizeNotes/
computeSongEnd), lag probe (blocked-main-thread vs throttled-rAF),
build stamp (File menu bottom). AWAITING: his hot/lag/fps reading at
stutter after one edit. Also fixed in-flight: kick-click buffer cache,
keyset per-frame DOM write guard.
**Next session:** get the three numbers; the edit-path wrap names the
offender. If hot≈0 and lag≈worst → GC/audio-IPC; if lag small → rAF
throttle (environment). He REMOVED the in-app dev-channel/feature-
request feature (this commit) as both a suspect and a risk — the
ntfy-app channel still works for him; code lives in git history. (The in-app dev channel itself was removed for good on 2026-09-26 — the AI bridge replaced it.)
Perf fixes this arc (all deployed): silent-wav, scene-cache blit,
28px strip repaint, noise-buffer caches, all-path onended, scene
realloc guard, keepalive pause-on-stop.

## Song open hangs on a CDN blip (found 2026-08-25, NOT fixed — Josh: "naah")

Josh's iPad: two files tapped, neither opened, stayed on graveyard;
play button flipped straight back to play; reload took ~20s; airship
opened fine afterward. Not perf — a hung fetch.

`index.html` `loadSongInner`, the cross-device freshness check:

    const r = await fetch(analysisURL(...rollnotes.json) + "?t=" + Date.now(), {cache: "no-cache"});

No timeout, no AbortController. It runs FIRST for any song with a
local draft (graveyard has one). The `catch` under it only fires on
rejection — a CDN that hangs never rejects, so the await never
settles. Consequences, all observed:

- `loadSong` sets `songLoading = true` and its `finally` never runs,
  so every later tap starts its own hang → "stayed on graveyard".
- `play()` sees `songLoading`, sets `pendingPlay`, returns without
  starting the transport → the button reverts. (That guard is correct;
  it is defending against a load that will never finish.)
- Airship is an FF1 song with no draft, skips the check entirely,
  goes straight to `songsURL(path)` — which is why it worked.

No service worker, and every fetch is `cache: "no-cache"` with
`?t=Date.now()` busting, so nothing is cached and a blip takes out
every load with no offline fallback.

Fix when wanted: AbortController + ~4s timeout on the freshness check
(abort → treated as offline, which the existing catch already handles
correctly: draft wins), same for the metadata fetches around 2267/2357,
plus a `setInfo` so a stalled open says so instead of failing mute.
The silence is what cost the debugging time, not the blip.

## PARKED BACKLOG — the 2026-08-23 curriculum session (filed 2026-08-26)

Two documents, both archived, nothing built. Josh: "a lot of ideas in
here that don't necessarily need to be implemented immediately."

- `handoffs/handoff-2026-08-23.md` — the compound-melody derivation and
  the grading-scale proposal.
- `ANALYSIS_CURRICULUM.md` (repo root) — 12 units, sources, and four
  tooling proposals. Stamped PROPOSED/PARKED at the top.

**Applied already:** the two glossary terms (compound melody, textural
density) are in `glossary.md` at `encountered`, Josh's call — he found
the structure in his own bass line but did not write it deliberately,
and he holds that `demonstrated` implies intent.

### Awaiting Josh's ruling

**Replace ENCOUNTERED/DEMONSTRATED with a two-axis scale.** His idea,
this session, because the binary has nowhere to put "found it in my own
music but wrote it by accident" — exactly where compound melody landed.
Recognition axis R1 HEARD / R2 RECOGNIZED / R3 DERIVED / R4 FLUENT;
production axis P0 none / P1 FOUND / P2 DEMONSTRATED / P3 MASTERY. The
axes are independent, not a ladder — high-P-low-R is probably his whole
existing guitar vocabulary. Terms with no production sense get `R2/—`
rather than `R2/P0`. Migration would be lazy: convert entries as they
come up, not a retrofit. **Not applied** — it changes how every glossary
entry is written, so it is his call, not mine.

### Blocking dependency for the entire curriculum

**MIDI import.** The existing importer is NSF-oriented; every curriculum
target is MIDI or Humdrum kern (kernScores has the 371 chorales, with a
GitHub mirror whose Makefile generates MIDI). Nothing else on this list
can start without it.

### Tooling proposals, unscoped

- **Reveal policy system** — per-song/album/collection declaration of
  which axes (key, spelling, phrase, chords, meter, sections) are
  revealed vs withheld. Josh's idea, unprompted: constraints should be
  per-corpus, because different constraint sets train different skills.
  Would require `WEB-SESSION.md` rule 1 to read the policy instead of
  being absolute; default all-withheld preserves today's FF1 behaviour.
- **New annotation types `spelling` and `phrase`** — nothing today
  carries per-note enharmonic spelling or fermata/phrase boundaries.
- **Transformation tools** — mode flip, bass reharmonization, voice
  swap, voice removal, squarify, non-chord-tone strip, rhythm flatten.
  Stated design principle, and the good part of the idea: *surface the
  failures rather than smoothing them over* — a naive minor↔major flip
  destroys leading tones, collapses secondary dominants and mangles
  Picardy thirds, and the flag list IS the output. Architecture question
  unsettled: does any of this belong in Night Roll at all?
- **Quiz generation from annotation data** — cadence classification,
  hidden-voice identification, Roman numerals drawn from songs he has
  already analyzed (spaced repetition over his own findings, which also
  makes it a consistency check against his prior self).
- **Generated textbook** — a page per glossary term listing every place
  in the corpus where he derived or encountered it. Depends on analysis
  docs tagging which terms they exercise: cheap as a convention going
  forward, expensive as a retrofit.

### Process note worth keeping

The tutor initially told Josh he could analyze Dancing Mad directly.
He pushed back and was right: FF1 is three diatonic voices, Dancing
Mad's organ section is dense chromatic writing across many voices, and
the comparison half of the question needs classical repertoire he would
have to build from scratch. The curriculum exists because of that
pushback.

## Airship handoff 2026-08-25 — applied in part, ANALYSIS ITEMS OPEN

Handoff archived at `handoffs/handoff-2026-08-25.md`. Code and tooling
items are done (f52b997 + follow-up); the analysis items are Josh's and
he chose "walk me through them" — go item by item NEXT SESSION, showing
evidence, no pre-filled conclusions:

ALL DONE except item 6. Closed 2026-08-26 on Josh's "do it all without
me" — he needed to move on from this song.

1. ✅ `analysis/airship.md` key section rewritten: F mixolydian (A),
   B♭ mixolydian (B), his scope argument, with the per-section census
   as evidence. Also records that the tutor flagged his reading as an
   error on the strength of the stale line in that very file, and that
   he pushed back and the data backed him.
2. ✅ The "Cheap verification available" chord-track-4 paragraph is
   gone. Replaced with the fact: three channels, because the 2A03 has
   three.
3. ✅ The E♭ question is now recorded as partly answered (♭7 as a modal
   degree of the declared mode in both sections) with the FUNCTION
   question still explicitly open, and the sourcing-vs-function
   reasoning kept because it will recur.
4. ✅ Bar 15 is one C7 band — Josh did it; the leftover Cm7 was deleted
   on his say-so 2026-08-26.
5. ✅ Tritone note now at 15.3 only. Verified against the capture: 14.3
   sounds D♯5/G♯4/C♯4 (no B♭, no E); 15.3 has triangle E4 sustaining
   against pulse2 A♯4 on the second half of the beat. **SECOND logged
   instance of annotation anchor drift costing session time — the
   standing drift-check request now has its second piece of evidence.**
6. ⬜ **STILL OPEN — his to write.** rollnotes: record both readings on
   the 13.1 F♮ per his own duration-vs-position convention. Fourth
   instance of that named pattern (Ship's pulse2 E, graveyard 7.3,
   graveyard bar 6). Left undone because it is an analysis call, not
   clerical.
7. ✅ `glossary.md` has the two-kinds-of-movement principle, anchored at
   airship 15–16, with both of his stated exceptions — including his own
   correction that contrary motion is the prized case and the real
   failure is voices implying different chords at the same moment.

Also fixed the bug class behind items 4 and 5 while closing them: chord
bands now replace on an identical span, keys dedupe at the exact anchor,
and identical text at one anchor drops. Different text at one anchor
still stacks, which is what he wants.

Still open on the song: D♭ vs C♯ at 14.3 and what D♭→G root motion is
doing; whether bar 14's third-dyads are substitution or omission; the
function of ♭VII in both sections; whether the prologue F♯–C tritone
thread and this one are the same device.

Owed: quiz ×4 (none taken 08-25). **Why none were taken (Josh,
2026-09-07): every quiz was hard end to end and long, so he stopped
asking.** New streak rule in quizzes.md: all terms quizzable, retire at
five sessions in a row, miss resets; ~3 easy + 2 stretch per session,
minutes not hours. Next session: run one under the new rule.

### Done from that handoff (2026-08-26)

- **Duplicate key annotations FIXED.** `dropLocalKeyAt` tested `n.added`
  — a flag only this session's annotations carry, never serialized — so
  it could not replace a key that had ever been synced, which is exactly
  what Josh hit. It also missed the tonic-only `keypartial` form.
- **Josh's ruling: key anchors are ANCHOR-level, not bar-level.** A key
  at 3.1 and a key at 3.3 are two keys and both stand; a modulation gets
  its true beat. Only an exact anchor collision replaces. The keyset
  button still writes q1:1, so it replaces the bar's downbeat key.
  Locked by a vm test, mutation-checked against the old predicate.
- **notes.txt header** now states duration is GATE TIME, not a notated
  value, and that rhythm comes from onset spacing. Both writers
  (tools/dump_notes.mjs and the in-app dump). The web session read 0.33
  gates as triplets and asserted it twice.
- **Scanned all 48 rollnotes files for duplicate key anchors.** Airship
  1.1 (`F` + `F mixolydian`) is the only one in the repo. Left in place:
  it is Josh's annotation, and with the fix in, re-setting the key in
  the app now collapses it in one tap.

## PERF HUNT — SOLVED 2026-08-25: the iOS silent-switch keepalive

Cause: the silent mute-switch bypass (fca2d7f, 2026-08-22) looped a
2.0s silent `<audio>` forever. On WebKit each loop wrap is a seek —
makeSilentWav's own comment said so. Removed in c704c43 on Josh's
call ("what if we just remove that?"). He was right; I had killed the
edit theory too early and gone hunting canvas memory.

Same protocol, before and after, graveyard-2, edit at ~70s:

               stalls  worst frame  worst lag  avg fps
  with wav        55       120ms       71ms      58.9
  without          0        37ms        9ms      60.0

7200 of 7320 frames under 17ms. The edit at 69s changed nothing after.

How it hid: app JS was never above ~1.7% of wall clock, nothing in the
heap grew, the audio graph was clean, and the cost never appeared in
any wrapper — it was a media-element seek, outside all of it. What
found it was the PERIOD: stalls alternated on a 2.0s beat, and the wav
is 32000 bytes at 8kHz 16-bit mono = exactly 2.0s.

Why an EDIT tripped it (still unexplained, and now academic): before
the edit the same wav looped harmlessly for 70s. Something an edit
changes makes the seek expensive. Not worth chasing with the wav gone.

Guard: tests/night-roll.test.mjs fails if any `new Audio(` returns.
AudioBufferSourceNode loops stay legal — chip playback uses them.

If the mute switch bites a friend again: say so in the UI, or hold the
classification with a MUCH longer buffer. Never a 2-second loop.

Tooling that came out of this arc (all shipped, documented in
NIGHT-ROLL.md): the ?perf=1 session recorder with per-function
attribution, stall census, loop-wrap and edit-boundary correlation,
growth probe, per-song A/B segmentation, and the ?dpr / ?scene=0
experiment flags.

## Superseded — the hunt while it was still open (kept for the method)

### The edit theory is BACK (Safari recording, 2026-08-25)

I killed the edit theory too early. Josh's Safari recording revived it
with the cleanest evidence yet, and the per-song A/B did the work:

- ff1-battle: 131s, avg 60.3 fps, worst 49ms, **zero stalls in every
  single second**.
- graveyard-2: mildly worse from the start (blk 0-2, worst 60-76),
  then his edits land at 203-216s — `drawFull` hot in exactly those
  seconds, 4x saveEdits/saveDraft in the totals — and from ~218s it
  never recovers: worst 252ms, lag 223ms, the familiar alternating
  perfect-second / 5-7-stall-second pattern to the end.

So the song matters a little and the EDIT is what tips it over. This
matches Josh's original report from the previous restart context
("stutter starts AFTER THE FIRST EDIT and persists until reload")
which the Brave rounds had appeared to contradict.

What makes it hard: **the per-frame JS is identical either side of
that line.** Attribution is 1.7% of wall clock before and after,
drawFull runs 272 times in 278s (the scene cache is working), nothing
in the heap grows, there is no pixel readback anywhere in the file
(so no canvas de-acceleration), and resumeAudio closes before it
rebuilds (so no second AudioContext). The 199 stalls cost 17.3s —
3.7x the app's entire JS bill — and no wrapper can see them.

Conclusion: the edit changes the DATA, and the cost lands browser-side
where our instrumentation cannot reach. Probe shipped for it: every
saveEdits/selEditApply/insertTime now marks the timeline with the
second it landed plus a snapshot of notes (total/gone/added), roll,
sched, undo depth, sceneValid and songEndTick — so the next report
says what an edit actually mutated.

Also shipped: `?keepalive=0`. The stalls arrive on a 2-2.5s beat and
the looping silent mute-switch wav is the only ~2s-periodic thing in
the app; R1 already found one real bug in that exact mechanism.

Ruled out and not worth revisiting without new evidence: the song
alone, the transport loop re-schedule (2 of 963 stalls near a wrap),
retention/leak (DOM, live nodes, undo all flat), app JS, sample rate
(48kHz), and audio-graph leakage (6383 created, 6384 ended).

Still open: Brave-vs-Safari. Brave was bad from second one on a fresh
load; Safari ran 131 clean seconds. Same device. Untested whether that
is the WKWebView memory ceiling or just a different edit history.

## Perf hunt — earlier state, 2026-08-25 (superseded above)

Josh's numbers, iPad, **without editing**: fps down to ~20, worst
frame ~200ms, lag spikes to 168ms. Same session on his Mac running the
same song through several loops: 165fps, worst 7ms. So the edit-path
theory from the previous restart context is dead — degradation happens
on plain playback, and the Mac/iPad split is a cliff, not a diff.

**Shipped this session: the perf session recorder** (`?perf=1` → `⏺
rec` → reproduce → `⏹` → Copy). Documented in NIGHT-ROLL.md. Built
because Josh asked for exactly this: "start performance analysis, end
performance analysis, give a report, hand the report to you."

**Next step is attribution, not bisect.** Get one recording from the
iPad at stutter. If a subsystem owns a large share of frame time, the
answer is in the report and no bisect happens.

Standing suspects the report will confirm or kill:
- `playbackFrame` and `drawFull` BOTH call `drawInst()` when the
  instrument panel is open — two panel repaints per frame on the
  scene-invalid path. Panel arrived in f83ec45 ("fretboard echoes on
  playback").
- `updateEditButtons()` runs every frame from `drawFull`.
- Audio sample rate: this Chrome negotiated **96kHz**. Doubles WebAudio
  render cost vs a 48kHz device on identical code. Report captures it.
- Leaked audio graph — realtime render thread outranks the UI thread,
  and is invisible to Activity Monitor's CPU view. Census now measures
  created vs ended/stopped.

**Bisect is the FALLBACK, only if attribution comes back flat.** Josh's
objection (older builds lack drums, so how do you even test) is handled
by not needing feature parity: deploy historical `index.html` builds
side by side at their own paths, each with `?perf=1`, and binary-search
by tapping through them — ~6 measurements, no editing, no feature use.
No perf bisect over git history has ever been run; advisor rounds R1-R3
were live-path tracing and deploy-byte verification only.

**Josh's Mac also crawled machine-wide** (2026-08-25, needed a reboot,
nothing visible in Activity Monitor, 84% RAM free). A renderer cannot
do that. Candidates outside the renderer: the WebAudio realtime render
thread, the GPU/WindowServer process, or kernel_task thermal throttle.
Activity Monitor also defaults to "My Processes" and Chrome fans out
into helpers, so all three are off-screen by default. Untested — next
time it happens, close the Night Roll tab first: recovery within ~10s
means it is us.

## Graveyard-2: possible B rewrite (Josh, 2026-08-24)

Bars 14-20 may be rewritten — his ear: "just not that strong." BAR 21
IS FIXED ("bet your butt"): the wedge (bass C#-B-A-G# quarters down vs
pulse2's 16-note chromatic 16th run D4→F5 up), held C#6 on top, bar-9
fill restated, F→F# resolution through the wrap to 6.1, Conquer or
Die callout in the last four bass notes. Entry conditions any new B
must meet: bass path to C#3 at 21.1, pulse2 register reaching D4,
melody handing off to C#6. His labels stop at 14.1 — B harmony still
unnamed (his to name). His diagnosis: the B progression is "cool to
play over" but melody-resistant; B1's melody-alone drop (14.2-17) was
a Dancing Mad-inspired gesture he wants to re-audit. Research queue:
relisten to Dancing Mad + other boss themes + Megadeth instrumentals.
Structural freedom he noted: bar 21 is movable — B can LENGTHEN (to
~30 if needed; shrinking unlikely, "a B part should be longer than
that"). Possible pre-rewrite step (my suggestion, his call): name the
B chords first — melody-over-named-chords beats melody-over-mystery.

## Test-suite migration to vm (advisor plan, started 2026-08-23)

Step 1 SHIPPED (5e3fee8): harness event injection — vm tests drive the
real pointer handlers with plain objects; fake clock makes the 230ms
dwell deterministic; five proof ports in tests/gestures.test.mjs, all
mutation-checked. App code untouched (the advisor's ranked-1 path; the
gesture-reducer rewrite was REJECTED as the risky option).
Remaining, shippable independently:
- Batch A (~1 session): demote the class-A dialog/command e2e specs
  (delete/undo, copy-paste, gray states, insert dialog, drum fill,
  Edit menu, fader, velocity, LCD taps, ruler-tap+➗, Drummer sheet).
- Batch B (~1 session): demote the gesture-decode halves (chord drag,
  pan default, cycle park/re-arm, left edge, band edge, double-tap
  band, pen pencil, tracks view vm half), then trim editor.spec.mjs
  to the irreducible ~9 (boot/viewport, one real drag/dwell/pinch,
  sheet visibility, button-wiring sweep — chromium AND webkit).
Port discipline (documented in NIGHT-ROLL.md): vm twin coexists with
its e2e spec for ≥1 commit; every port must fail a knocked-out-gesture
mutation check before the e2e copy retires.

## RESTART CONTEXT — updated 2026-08-15 late night (the seven-hour app marathon)

**Analysis thread unchanged:** prologue F#–C tritone is still THE NEXT
MOVE (see the 08-14 block below — nothing analytical happened tonight).

**App, all shipped and pushed tonight (2026-08-15 evening session):**
NSF import (File → Import…, byte-sniffed picker; captures = local
drafts; audition → rename in the panel row → ✕ duds → Commit import
publishes the album), local MIDI imports persist as `local/` drafts
(reopenable from Open → drafts, never synced), 36 sampled FluidR3
instruments in a family-grouped voice menu (~85MB in vendor/soundfonts/,
lazy per track per pitch; the 08-15 synth patches left the menu),
full-width color picker (swatches removed), track-row layout fixes
(▾ hugs chips, transport pinned top), voice menu holds position + ✕.
Tests 45/45. Details in NIGHT-ROLL.md.

**DATA-LOCATION CONFIG SHIPPED (2026-08-17 afternoon; physical split
DEFERRED):** Night Roll is now configured with where songs, analysis,
and NSFs live (Sync → Data locations; cfg()/songsURL/analysisURL/
nsfURL/repoApi in index.html; spec in NIGHT-ROLL.md). nsf-archive is
PUBLIC (Josh's considered reversal of never-publish; chip audio is
tokenless everywhere; archive default branch renamed master→main).
Advisor-reviewed plan incl. the deferred ost-songs/ost-analysis
physical split lives at
~/.claude/plans/velvety-shimmying-quail.md — execute it when a second
analyst is real, with its baked-in ordering fixes: git filter-repo for
history, extend the token BEFORE verification, DROP night-roll from
the token at prune time (stale cached tabs must fail loudly, not sync
into a pruned repo). Leftover for Josh: delete the empty duplicate
repo joshcough/nsf-vault (needs delete_repo scope I don't have).

**MM2 STATUS AFTER THE ALL-NIGHTER (2026-08-17 ~3am):** Flash Man (t3)
"sounds really good"; Wily 1 (t11) "pretty great"; title (t1) "really
really close" after the snap-residual raw-timing gate. Shipped in the
final hour: per-note duty timbres (chip instrument choice, CC70),
chip software envelopes (per-note decay targets as aftertouch —
targets the "tremolo" flat-sustain beating; Josh had NOT yet auditioned
this build), linear velocity map (the ^1.6 experiment pumped gallop
accents — reverted), auto raw-timing for tracks one grid can't hold
(t1 mid-song tempo change, t2 triplet gallops).

**OPEN: title theme (t2) bars 17-25 "train wreck — band not together"**
(fresh capture, rest of song good). Autopsy data: that section is
32nd-note arpeggio runs — IOIs alternate 2/3 frames (33ms notes) vs
the clean 5-frame 16ths elsewhere; channels perfectly synced (p2 lag 0
for 61/67 notes), so data is chip-true — the wreck is RENDERING walls
of 33ms notes (osc-per-note attack/release blur, possibly also the
snap-residual gate keeping raw timing so the roll grid misleads).
Ideas: envelope build may already help (unheard); if not, consider
arp-aware rendering (merge rapid same-channel runs into one osc with
frequency steps — the chip IS one osc changing pitch, not N osc
attacks). Also unheard-yet: whether bars 17-25 improve under the decay
envelopes. FIRST MORNING STEP: re-capture t2 on latest build, listen.

**MM2 "notes cut off" (Josh's earlier report before bed 2026-08-17
~2am) — analysis + one fix shipped, LISTENING VERDICT NEEDED:**
import now works end-to-end (the tab-killer was a negative backported
time running the MIDI varint writer unbounded — found by the
independent advisor, fixed + regression-tested). On the remaining
"songs still fucked up / notes cut off": overnight data says the
CAPTURE data is largely right — median durations legato (duty ~1,
matching chip behavior), timing frame-exact, wily1 triangle matches
its transcription 72% on a 50ms lattice (the pulse "mismatch" is
mostly tempo drift: chip 150.01/180.01 vs transcribers' rounded
148/175, plus echo/vibrato simplifications in the transcriptions).
Prime suspect for the EAR: the app's fixed note envelope — 8ms attack
+ 30ms release ate 76% of a 50ms note, and MM2's 300bpm tracks are
FULL of 50ms notes → "cut off" percept. Fix shipped: envelope now
scales with duration (short notes keep ~75% body). Morning protocol:
re-listen to a 300bpm track (Quick Man t9, Flash Man t3); if still
wrong, Josh should name ONE track + ONE spot (bar/second) and whether
it's the roll (data wrong) or only the sound (synthesis wrong) — that
one datum decides capture-vs-playback. Also possible next lever:
chip volume envelopes (MM2 fades notes; our render holds full level —
sounds LONGER than game, not shorter).

**MM2 bug #2 ALSO FIXED overnight (autonomous session with Josh's
reference MIDIs + mm2.nsf):** after the fitBpm fix he reported "much
better but still broken." Raw APU write dumps showed the real remainder:
MM2's driver renders GLISSANDI as per-frame period steps (Flash Man's
falling bass: A G F Eb D, one frame each) — reconstruct() turned each
step into its own note: hundreds of 1-frame notes ("confetti"), which
is the mess he heard in dense passages. Fixes in reconstruct():
(1) ±70-cent vibrato guard vs the note's start frequency (same-frame
setup writes exempt — the pitch-sweep tests catch that), (2) slide
collapse: chains of abutting ≤2-frame moving-pitch notes merge — into
the held target note (portamento) or the first pitch (fall-off).
Verified: MM2 t3 confetti 335→8, fits land 150/180 (t9's 300 = real
32nd runs); FF1 event counts byte-identical (507/432/703/333) so repo
regeneration is untouched; 45/45. Track↔reference matching (interval
5-grams): t1/2/23=title, t3=flash, t5=crash, t8=metal, t9=quick,
t11=wily1, t22=end(1.00). MORNING STEP: hard reload → re-import mm2 →
Re-capture all → listen. Reference MIDIs live on Josh's Desktop
(Megaman_2/); transcription bpms (140/148/175) vs chip-true fits
(150/150/180) — chip wins, transcribers rounded.
Josh supplied mm2.nsf; IOI histograms showed MM2's driver is
frame-integer (16th = exactly 5 or 6 frames → 180/150bpm) while fitBpm
only searched ±15% around the cold seed of 120 — it fit ~134bpm and
snapBeat quantized every note onto a grid that doesn't exist. Fix in
tools/nsf/notes.mjs (shared by app + offline dumper): fitBpm now also
tests the chip-native family (integer frames per 16th, half-steps
included), and among near-tied fits (double/half grids —
timing-identical, different labels) picks the bpm closest to the seed.
Verified: MM2 tracks land exact (180/150/300 — 300 = real 32nd-note
arps needing the fine grid); FF1 overworld cold-fits its true 150.
Josh must RE-CAPTURE MM2 once more (needs Pages deploy + reload).
Known remaining softness: FF1-style accumulator drivers (fractional
frames per 16th, e.g. battle) still fit imperfectly cold — repo FF1
is loop-calibrated so unaffected; snap-residual raw-timing fallback
remains future work if a cold accumulator-driver NSF sounds rough.
mm2.nsf lives in Josh's scratchpad copy only — NOT committed (he may
want it in reference/ later). Reference MIDIs: Josh finding tomorrow.

**AWAITING JOSH:** Mega Man 2 NSF field test on the iPad — mm2.nsf is
downloaded there; the picker bug that blocked .nsf selection (iOS
accept-filter) is fixed. First cold-NSF run: expect grid-fitted 4/4
guesses, per-row capture-seconds bumps for long intros, track naming
during audition. Also: does he want more GM instruments pulled
(~90 remain — sitar, koto, timpani, ocarina, steel drums…)?

Older context below still applies where not superseded.

## RESTART CONTEXT — updated 2026-08-15 (after the 08-14 web session)

**Prologue is the live thread.** 6.3 determined: F#(♭5), root position,
A as passing motion — full derivation path in Josh's
handoff-2026-08-14.md (not yet transcribed to analysis/prologue.md;
needs his go). Pulse-2 independence hypothesis tested bars 1–5 and
FAILED — it's a harmonic voice and testifies at 6.3. Rollnotes already
fixed by Josh himself: 5.3 = chord: D/A, 2.3 = Am7/C. **THE NEXT MOVE,
untouched by his choice: the F#–C tritone thread** (one tritone → two
dominant sevenths; likely bears on 6.1 Gm-vs-C7, which is still open —
new evidence since he wrote Gm: 5.3 is D/A). Key of prologue: F
suspected, untested. He ended the session frustrated the tritone wasn't
resolved — it's fully recorded, nothing lost by having stopped.

Older context below still applies where not superseded.

## RESTART CONTEXT — state as of 2026-08-05, late night

Read this first in a fresh session. Also read the memory files —
especially the interface discovery: **mid-turn text is swallowed by
Josh's client; only each turn's FINAL message reaches him.** Announce
nothing before tool calls; put the whole story in the final message, and
END THE TURN to get his sign-off before touching his analysis files or
rollnotes.

**App (Night Roll, all deployed):** meter is user-declared (neutral 4/4
grid until a timesig: directive; two-tap re-bar warning converts
anchors); spelling is all-sharps until a key is declared; seven-mode key
picker (key: D dorian); fast section flow (drag → +Note → type → Enter);
sync review pane with per-note discard; notehead lasso; aligned score
columns; chip-volume velocities now drive real dynamics. AWAITING JOSH'S
iPAD TEST: the clock-verified audio fix (app-switch-and-return — third
attempt at this bug; resumeAudio now proves audio.currentTime advances
and rebuilds the context if frozen).

**Pipeline:** chip volume preserved end-to-end (velocity + vN column in
notes.txt; pulses/noise only). Shop re-barred to 28 bars of 3/4 per
Josh's determination (first fossil error confirmed; METER_OVERRIDE in
dump-all). Meter audit v1 (tools/nsf/meter_audit.mjs) mechanizes his
barline test; findings quarantined in reference/meter-audit.md — only
epilogue fails (expected: rubato). The fossil design problem (meterOf
reads the pipeline's own output) is documented in open-items below;
detector v2 (grouping/accent second pass, cutting the circular
dependency, full audit sign-off flow) is future work.

**Analysis state:** sweep 11 songs opened (see key-sweep.md). In flight,
awaiting Josh's handoffs: prologue (chords, two open: 6.1 Gm-vs-C7, 6.3
span; key suspected F, undetermined), menu (chords bars 1-3, E7 tritone
thread, meter + key undetermined), matoyas-cave rollnotes synced
2026-08-05 but NO handoff yet — do not process. Floating Castle parked
as Josh's no-help song. Big open rulings HIS to make: the
fifths-in-the-bass script results (key-sweep.md "Script v1"), the
Gurgu seam pivots, victory/gameover bass exercises.

**Conventions that keep biting:** every push must be hash-verified
(iPad syncs race constantly); pure-git commit commands only (the
auto-allow hook); name every file before batch edits; park-before-
pointers when Josh is tired; never pre-declare meters/keys/anything on
his behalf.

## Questions awaiting Josh

0. **Key sweep in progress — see [key-sweep.md](albums/final-fantasy-i/analysis/key-sweep.md).** 10 songs
   opened (gurgu: opening key resisted the quick read — D→F Dorian; other
   songs' interiors remain unexamined), 9 to go. New thread: loop seam
   typology (prepared retransition vs hard splice) — see the sweep doc.
   Hypothesis revised 2026-08-02 to the loop-target form; the naive script
   scoring disagrees with the by-eye sweep (fifths in the bass) and THAT
   ruling is Josh's — see the sweep doc's "Script v1 results".
   **Convention change (Josh, 2026-08-01): per-song open questions now live
   in each song's own doc** (battle.md, airship.md, cave.md,
   chaos-temple.md, overworld.md, cornelia-castle.md all have Open
   Questions sections) — this global list keeps only cross-song and
   tooling items.

1. **Baseball/Beach song:** where did the B–D–F–Ab voicing come from — ear,
   hands, or something you read? Did you know it forms a diminished 7th?
2. **Baseball/Beach song:** the bass never sits on G under the "G7♭9" — it
   creeps chromatically around it. Did you notice you'd done that?
3. **The owed quiz** (from the 2026-07-22 concepts — 5 questions):
   modulation recipe; C-major pivot chord's Roman numeral in G and in F;
   why C7 signals F harder than a C triad; V7 resolving to major vs minor
   tonic; key-distance → melodic difficulty. Never taken; still on deck.
4. **Title decision:** Baseball Song or Beach Song (dropdown says
   "Baseball / Beach Song" until you pick).
5. **"Seventh-side resolution"** is a working name, yours to rename.

## Composition exercises owed

- **F-minor (or Bb-minor) half of the key-change exercise.** KeyChangeTest's
  two halves are identical; the dark version was the original assignment.
  Bb-minor route: one Db does the darkening (the bare-octave bar 9 socket).
- **E♮ hypothesis test:** same chords, but feed F its leading tone (E♮ in
  the melody leaning into F) — does F hold the throne this time?
- **Melody revision pass** on KeyChangeTest after studying how Uematsu's
  Overworld melody sustains phrases (bars 1–3 are riff; make them sing).

## Analysis queue

- **Overworld melody (tr1) + counter (tr2)** — bass done, upper tracks never
  opened. Pending verifications listed in overworld.md: bar 10 D major or
  minor; bar 12's predicted G#; tr2's C-natural in bar 4 (D7?); Josh's
  "melody sounds like E minor" instinct.
- **Baseball/Beach song** — Josh annotates his own hearing first (rollnotes
  from bed), then joint session.
- **Retrospective progression pass across analyzed songs (Josh,
  2026-08-06):** the key sweep scoped opening keys only, so nobody ever
  read the progressions across songs — cadence habits, V7 vs modal
  motion, recurring progressions, where rare triads (menu's iii) appear.
  Data exists in analysis/*.md + chord-charts.md; this is a reading pass,
  not new capture. Not now — Josh flagged it to circle back to.
- **Whole-tone exercise — floating castle (deferred 2026-08-07):** Josh
  identified the song as whole-tone material (melody D5–A#5 = five
  consecutive whole steps; static tritone field in the bass; every
  standard test fails because the scale is symmetric — no privileged
  root, three tritones, no leading tone). Stopped deliberately while
  tired. The exercise, fresh: classify every pitch by collection (there
  are exactly two, complements); decide whether the D#/C# material is
  second-collection structure or decoration; whole-tone notation done
  properly (Debussy reference); and whether "opening key" even applies —
  may need its own sweep category. The sweep's recorded Bb tonic has NO
  derivation anywhere — treat as unsupported until re-derived.
- **From the 08-07 sweep session, still open per song:** undersea-shrine
  past chord 2 + why the offbeat D# pedal; ship's Pulse-2 E question
  (position says chord tone/Fmaj7, duration says neighbor — logged
  unresolved) + the withheld-third open fifths; prologue bars 5+ (Gm...
  C7 back to F?); victory's thin two-Db evidence rides on metrical
  placement.
- **Data issues flagged 2026-08-07 (awaiting Josh's go to fix):**
  key-sweep.md Tally shows ? for songs whose rollnotes have keys
  (matoyas-cave B minor, menu Bb) and 8 songs total are recorded but not
  swept; gurgu-volcano carries two key lines (D dorian, F dorian) and
  the sweep only records the first — should it capture section-level
  changes at all?; floating-castle has a sweep entry but no .rollnotes
  (partial key: A#/Bb? added 2026-08-12). RESOLVED 2026-08-14: the
  prologue chord-in-a-section-field entry ("section: F#m or Gbm") was
  both mis-fielded AND stale — Josh fixed it himself via Sync (now
  chord: D/A). It cost session time exactly as the drift-check tooling
  request predicted; that request stands, evidenced.

## Composition in progress — Cool Bmaj Progression (Josh, 2026-08-17 night)

Josh's first real multi-voice composition; came out in a flow state
("I'm not consciously thinking but the thought is there"). State:
melody alone on pulse1 (fanfare, E–D♯–B triplet turn, long B5 pedal),
chords on pulse2 (vi ↔ I⁶ sway, Badd9 close — his hearing, correct),
NEW bass on triangle (root-root-root-fifth ostinato; F♯–E–D♯ walkdowns
at seams = the melody's turn augmented). Cross-rhythm (triplet melody
over straight bass) discussed and blessed — steady-layer principle.
NEXT THREAD (his call, agreed): bass is two bars copy-pasted; vary it
the way pulse2's chords vary — walkdowns at seams are the model; maybe
a passing note in bar 3/4 before the payoff. He may also re-voice
pulse1's instrument. Quiz material: cross-rhythm/steady-layer, pedal
tone, motivic augmentation, add9 naming from a pedal context.

## Composition — NEXT THREAD (Josh, 2026-08-18): B-part study, then write one

Cool Bmaj has intro + A (with variation) and Josh loves it ("the bass
is the real melody" — inverted texture, his diagnosis). He wants a B
part but names A/B contrast as his songwriting weak spot. Agreed plan:
FF1 analysis sessions with a standing question — what makes B parts
work against their A parts — THEN write the B.

**Josh's pre-analysis hypothesis (2026-08-18, to be tested not
assumed):** harmonic departure isn't enough — B contrast lives at
least as much in RHYTHM changes, especially bass and accompaniment.
Evidence from his own song: the A part's identity IS its gallop bass;
new chords over the same gallop would still read as A.

**Listening protocol for each B section:**
1. Score every contrast dimension separately: harmony/key, bass
   rhythm, accompaniment texture, melody register/density.
2. Then the discriminating question: which SINGLE change, if
   reverted, would break the contrast? That separates "things that
   happen to differ" from "the thing doing the work."
3. Expect the answer to vary by song — the rhythm-carried Bs are the
   ones that teach Cool Bmaj's B part.
4. Same treatment for the TURNS (often the C part — his Overworld "C:
   borrowed + turnaround"): what a turn changes, and what it does
   that a B doesn't — setting up the return home vs departing from it.

Starting material: his own Overworld labels (A "G home" / B "Am
visit" / C "borrowed + turnaround") assert the harmonic mechanism;
verify with the now-ear. Also still queued: bass variation in Cool
Bmaj (the lead voice deserves development).

## Glossary (new doc, 2026-08-18)

glossary.md: terms Josh has ENCOUNTERED vs DEMONSTRATED (his
distinction — "I've just encountered them... I don't want to say I've
learned them"). Encountered terms are quiz fodder; passing + deliberate
use promotes to demonstrated, evidence noted inline. Anchors point at
bars/beats; FF anchors are deliberately blank "(find one)" slots —
locating them is analysis homework. Keep it updated when new terms come
up in sessions; promote honestly.

## Design-stage / future (from the 2026-08-18 web-session handoff)

- **Context-aware drum generation — BUILT ON BRANCH `drummer`
  (2026-08-20, Josh green-lit overnight; advisor-reviewed design).**
  v1 shipped to the branch: idempotent replace-in-range as one group
  undo (hand drums back in one ⟲), per-bar PRNG substreams (range
  changes can't scramble liked bars), take chips snapshotting the full
  (seed, energy, range) tuple, fixed skeleton + meter table, velocity
  table with the hats-under-snare ceiling, follow-the-bass kicks,
  chord-downbeat accents, agogic snare on bass long notes, 5-entry
  fill vocabulary incl. the negative fill (75% per boundary, crash on
  arrival), sustain-aware break silence with label override, meter-
  change refusal. AWAITING JOSH'S FIELD TEST before merge.
  **v2 queue (advisor):** layering mode ("keep my kicks, regenerate
  hats"); fill length via per-section annotation; bass-track picker;
  swing/humanize; ride-vs-hat per section; per-instrument density;
  seed provenance as an annotation; tom-groove styles; half-time feel.
  Fill vocabulary to be curated empirically by what Josh keeps.
- **Drums in the score view**: percussion clef, fixed staff ROLES not
  pitches (kick bottom space, snare 3rd space, hats above top line),
  x-heads for cymbals/hats, stems up = hands / down = feet. RULED: kit
  staff always at the BOTTOM. DRUM_SLOTS/DRUM_LABELS exist; needs a
  GM→staff-position/notehead table. VexFlow supports both natively.
- **music21 as Claude's private answer key** (Josh approved): output to
  Claude only, never Josh; hypothesis not ground truth (chip corpus is
  its weak case); hints must still route through the derivation.
  Becomes useful at ~10 annotated songs; Humdrum/kern for corpus-wide
  pattern queries.
- **Tombstone architecture for deleted synced annotations**: the
  general fix behind the duplicate-directive bug (deletions of synced
  notes only exist in memory; localStorage persists added notes only).
  The load-time last-wins dedupe (shipped 2026-08-19) covers track:
  directives; deleting OTHER synced annotation types before a Sync
  still resurrects on reload. Design: tombstone list in localStorage
  the loader subtracts, cleared on Sync.
- **MIDI input branch (`midi-input`, built+parked)**: Web MIDI →
  ● Record with real velocities (Jamstik). Josh testing before merge.

## From the 2026-08-19 web handoff

- **Lasso is the core composition gesture** (Josh: "I used the lasso a
  lot") — pencil is for the first idea, lasso+transpose for everything
  after. Composition-ergonomics priority signal: invest there, not in
  note entry. iPad pencil chord entry is slow; the untested unblock is
  ● Record + the Jamstik (merged, awaiting his field test).
- **Loop annotations corpus gap — JOSH IS DOING IT BY HAND (2026-08-19):**
  he wants them verified-correct and it's a good pass over the corpus
  anyway ("it's only 19 songs"). No script. When done, loop-targets
  --all becomes a full corpus view of every voice at every loop target.
- Song threads (Josh's corrections, 2026-08-19): trumpet (voice5) is
  NOT deliberately held out of the B section — he hasn't tried it yet.
  Plan: not in the B part's first two bars, but it "could very well
  belong" in the remaining bars; probably drops out for the Turn like
  everything else does. Drums stop before the B part. Drums overall
  "could use some work" — accents, fills, variation (feeds the parked
  drummer design, still do-not-implement).
- **Intro replacement (Josh, 2026-08-19):** he no longer likes the
  intro — "I liked it... maybe it could be good for another song. I
  don't think it quite fits anymore." Wants to cut it and slide the
  song back. The enabler shipped same day: a move that carries EVERY
  note now carries the whole annotation layer too (sections, chords,
  loop anchor+target; labels transpose on vertical moves). Workflow:
  delete intro notes → select all → drag left. The old intro is a
  candidate seed for a new song.
- Query tools verdict from the field: zero factual errors in a full
  session (a first); ✱ inline notes and duration-weighted census called
  out as better than spec. Equal-span anomaly retired (false positive
  since the lane redesign).

## Annoyance log (Josh, from writing the B part — no proposals yet)

- **Selection dies on scroll.** Copying bar 3 to bar 16: lasso at 3,
  scroll to 16, selection gone — so he zooms way out until both bars
  fit, and then the notes are too small to lasso. He explicitly did
  NOT propose a fix yet; logged as a real cost of the core gesture.
  (Candidate directions when this comes up: selection survives
  pan/zoom; or paste-at-cursor so the clipboard, not the selection,
  travels. ⧉ Duplicate + drag already survives some of this.)

Shipped same session (2026-08-19): draggable Logic-sized cursor
handle; ⏮ returns to an armed cycle's start; ruler highlight parks/
re-arms instead of dying (his bar-7-to-9 case); ruler drags snap to
16ths (32nd snapping made his B-part section edge land a 16th off —
worth re-dragging that edge, Josh); full-song moves carry annotations.
SUPERSEDED 2026-08-22: ruler snapping is now bar-magnetic (14 screen
px) with 16ths elsewhere, and ruler taps no longer clear the lasso —
both from his 08-21 "reported with real heat" items.

## Composition thread — graveyard (2026-08-20 → 08-22, web sessions)

- 21 bars, F♯ minor (transposed whole from Gm), journal at
  albums/compositions/nightroll/graveyard.md. Intro complete and
  liked; seam built (eighth-rest gap, F♯ hang solved rhythmically,
  hard splice); riff + lead written — lead is "the absolutely most
  beautiful thing I have ever written." Bar 13 DECIDED: harmony, not
  unison (unison washed out the middle voice).
- OPEN, all his: fast-section tempo (at 160; ratio-vs-subdivision
  framing on the table); bar-8 run regrouping now that ➗ exists
  (sextuplet vs two eighth-triplets — his call); which thread carries
  across the seam; real bass arrangement (sketch-pad bass — he's
  studying Ellefson/Rust in Peace); whether the never-sounds-the-tonic
  melody is deliberate (asked, unanswered).
- Housekeeping he may want: duplicate tempo 80 at [1,1] in
  graveyard.rollnotes.json (harmless; HIS file, not touched).
- B-part study now has a second live specimen: graveyard's A→B is a
  rhythm-carried contrast BY DESIGN — the category his 08-18
  hypothesis predicted would be instructive.
- **Quiz owed ×3** (2026-07-22 concepts + leading tone + the 08-21/22
  material: borrowed chord, timbral fusion, pedal vs chord, duration
  vs position, interval inversion); declined three times; draw from
  all banks at once when he's willing.
- **Named recurring pattern — duration vs. metrical position** (was
  two separate open questions, now three instances): Ship's pulse2 E;
  graveyard 7.3's C♯ (short but lands WITH the bass change); graveyard
  bar 6's E (short but recurrent in a fixed metric slot — if it
  counts, bar 6 is an incomplete 7th chord and bar 10 RESOLVES it, not
  just thickens it). Both kinds of evidence are honest; when they
  disagree, record both readings. Suggested annotation form for bar 6:
  F#m7(no5) with the note saying the seventh is rhythmic.
- **graveyard experiments queued, his**: bar-8 voicing audition (bare
  F5 vs full triad — does the third settle it and kill the pull?);
  intro-subdivision lever (thin the constant eighths instead of
  raising the fast tempo — untried); second thematic idea when the
  piece outgrows 6–13 (a scale note, not a criticism); bar-12 note
  (vii°7 reading is the least self-evident label — pending HIS
  wording). Tempo now 96/192 (raised both ends, ratio kept).

## Awaiting Josh's field verdicts (2026-08-19 marathon session)

- **Hold-to-grab friction is REAL but undiagnosed (his 08-20/21 field
  report):** scroll-misfires solved, but moving existing notes up/down
  is now "a pain in the ass." The 230ms dwell is ONE suspect, not the
  diagnosis. DO NOT implement a fix until he reproduces it live and
  narrates (which pointer, note selected or not, grab never starts vs
  starts-then-loses, roll vs score). Candidate shapes logged in the
  handoff: lower dwell / axis-based grab (vertical=grab, horizontal=
  pan) / instant grab on already-selected notes / slop threshold.
  AUDIT 2026-08-22 found the PRIME SUSPECT: with a selection active,
  pressing an UNSELECTED note pans instead of grabbing — a stale
  off-screen lasso silently turns note-presses into pans. FIX SHIPPED
  2026-08-24 (58bb23a): his drum-notes report ("moving one note moved
  several") was the call — press-on-unselected now replaces the
  selection and grabs just that note; press-on-selected still drags
  the group. Arm cue (✊ + note sounds) had shipped earlier. Watch for
  his next field verdict on the remaining dwell feel.
- Logic-style always-from-top cycle play — he suspects he may want
  mid-span audition back ("i can ask to change it later").
- New since his last load: real copy/paste (⧉ must be tapped before 📋
  works — old lasso→paste habit now grays paste), button graying,
  hold-to-grab, band edge drag, left-edge resize, double-tap bands,
  LCD taps, chord extension chips, on-demand Check labels.

## Bassist v2 queue (advisor, 2026-08-23 — v1 SHIPPED, awaiting field test)

Shipped: 5 styles, chord-driven with slash-bass anchors, melody-only
internal inference (never displayed — doctrine boundary), plays
through Breaks, mixed per-bar tiering, riff-defaults-with-drums, take
chips + one-undo replace, strictly monophonic. Queue: hard knob
(zero-draw); bass fills/turnarounds into drBoundaries; scoped reroll
(rhythm-only/pitch-only); kick-align toggle for non-riff styles;
register from target track; approach-density knob; half-time.

## Drummer v2 seeds from Logic's control surface (Josh shared it, 2026-08-22)

- **Unison-mode bass follow — BUILT, then REVERTED on Josh's caution**
  (2026-08-22): sparse on-beat bass bars (his bar-13 brake) would get a
  kick on every hit, no dice. His worry, probably right: "that could
  extend everywhere" — note-count can't tell a dramatic brake from any
  quiet bar with on-beat bass. Candidates if it returns: only in bars
  where MELODY doubles the bass rhythm (true unison texture), or as an
  explicit per-section annotation, or just leave it manual (3 kicks by
  hand). His current answer: manual. The curation datum (2026-08-22):
  the generator gave kicks on 1, 2, 4 of his four-quarter brake; his
  ear added beat 3 — full unison, no syncopation, when the band hits
  together. First entry in the keep/change trail.

Shipped from it same night: the fills knob (amount+size, decoupled from
energy). v2 SHIPPED overnight 2026-08-22 (advisor-designed): busy/hard split,
follow bass|chords|off, feel normal|half|double. Advisor's v2+ queue:
- Nameable pattern variants (variant index REPLACES the per-group seed
  substream, joins the take tuple) — only if chips prove insufficient
- Per-piece density row (hats/kick/snare less/normal/more)
- Skeleton personas (chip/rock/metal tables) — after fill vocabulary
  matures empirically
- Swing — explicit request only (advisor: mush on chip/metal material)
- Ghost knob — only if busy/hard proves too coarse
- REJECTED: per-section feel annotations (knobs are generation inputs,
  not song state); a Manual tab (the whole app IS the manual tab)
Round 2 (2026-08-22, his "bring in an adviser" ask): same-label
sections now share grooves — TO ACTIVATE ON GRAVEYARD Josh renames
"A repeat" to "A1" (exact match by design; the rename also merges
their ruler colors, visible confirmation). Metal-tier fills shipped
(tomrun/kitfall/doublekick, weighted at fills 4-5). NOT changed, per
advisor: groove logic, fill trigger sites, probability curve, the
five original fill bodies. Pre-update take chips no longer replay
fills identically (pool grew 3->6 at the top band) — session-only,
nothing persisted. Advisor's watch items: hard=1 may re-trigger quiet hats (floor 40 is
the mitigation — Josh's ear rules); chords-follow may machine-gun
under harmonic-rhythm compression (cap 4/bar is a guess — if it
stiffens, bring him the tradeoff, never quietly go probabilistic);
"double" skank vocabulary is unvalidated.

## Product thread ($5 DAW — Josh, 2026-08-22: "a special little product")

Positioning: not Logic-but-cheaper — "the chiptune DAW that teaches
you composition." Differentiators: annotation layer living with the
notes, declared-structure Drummer, authentic 2A03 chip audio, score
view, iPad-first. Precedent: Koala Sampler ($5, one-person, beloved).
Path = the local-first ladder below (PWA -> Capacitor -> local files
-> App Store, $99/yr dev account accepted). Prerequisites: separate
the ENGINE from Josh's corpus (compositions/journals/FF1 stay out —
the data-locations config plan was built for this split); license
check on bundled soundfonts (VexFlow is MIT, fine); support burden is
the real cost, cheap pricing mitigates. YouTube demos = marketing +
the learning story is the description.
LEARNING-SUITE framing (Josh, 2026-08-22): Synthesia-style practice is
the existing ▼ Fall view + a practice layer (wait-for-input via MIDI/
on-screen piano, scoring, per-track practice); score view seeds
notation; glossary + quiz platform close the loop. The full cycle —
compose (roll) -> read (score) -> drill (fall) -> name (glossary) ->
retain (quiz) — is the differentiator no competitor has; may justify
more than $5. "Musical Meter" (clarified): a rhythm-READING trainer — notation
scrolls in time, you tap the rhythms as written. Night Roll has the
hard parts already: engraved score view + the scoreTickToX playhead
map + measurable tap timing. Feature shape: pick track + section,
score scrolls, tap a pad, onsets scored against the notation — with
HIS OWN compositions as exercise material, which nothing else offers.

## Local-first distribution (Josh, 2026-08-22 — the YouTube question)

"People are not gonna use it if they have to set up GitHub accounts."
Design-stage: (1) File System Access API save-to-folder (Chrome/Edge:
showDirectoryPicker once, then Save writes .mid + .rollnotes.json
locally — the folder is their repo; Safari/iPad falls back to
downloads); (2) GitHub Release zip with a start.command/start.bat
one-line server, OR inline vendor/ into index.html for true
double-click-and-go; (3) hosted version stays the try-first path.
Needs advisor ruling on save-mode detection, Sync-UI behavior with no
repo configured, and the Safari story. Trigger: "build local mode."
iPad tiers (2026-08-22 follow-up): (1) PWA — manifest + offline cache;
Add to Home Screen gives an app icon, full-screen, and PROTECTED
storage (home-screen web apps are exempt from Safari's eviction);
cheap, worth doing for Josh regardless. (2) Capacitor/WKWebView
wrapper — index.html in a native shell with a filesystem bridge: Save
writes real files visible in the Files app, iCloud-backed; needs
Xcode/Mac, distribution via TestFlight/App Store ($99/yr) or direct
build to his own iPad.

## Tracks/Arrange view (Josh, 2026-08-22 — "a big project, but it would be cool")

Logic-style third view (screenshot on record): one lane per track,
note thumbnails in-lane, header strip (name, M/S, per-track fader —
already exists as vol= annotations), shared ruler/sections/cycle on
top. viewMode has a slot ("tracks" beside roll/score). The new work is
the editing model: Logic edits REGIONS; Night Roll has none — v1
likely lasso-a-timespan-in-lane, drag between lanes/time (⇄ + copy/
paste machinery underneath). Cross-track pencil-draw his explicit
mention. DESIGN STAGE: advisor pass first when he says
"build the tracks view."

## Quiz platform (Josh, 2026-08-22 — "absurd but it would be pretty cool")

His jiu-jitsu framing: a concept learned once and never drilled decays;
he wants recognition maintained, tracked over time. Design-stage shape
(not built): an in-app quiz mode backed by glossary.md + quizzes.md —
question bank generated from encountered/demonstrated entries and
their anchors ("what device is at graveyard 8-9?" both directions:
term→anchor and anchor→term); spaced-repetition scheduling (miss = see
it sooner, streak = see it later); results tracked in a synced repo
file so history follows him across devices; a passing streak becomes
promotion evidence for encountered→demonstrated. Three quizzes' worth
of owed material is the seed bank. Needs his ruling on: in-app vs
web-session-led; how scores display; whether wrong answers reveal or
park.

## Tooling to-do

- **Kit piece solo/mute in the drum track's voice menu** (Josh,
  2026-08-22): gutter-label tap cycle shipped and approved; if the
  labels prove too small to hit on the iPad, mirror the controls into
  the drum track's chip menu (tap selected chip) — "not necessary
  yet," his call after field use.

- **iPhone treatment (Josh, 2026-08-18, "eventually"):** track chips
  are unreachable on a phone — the top row shows only ⏮ + ▶ pushed
  hard left; the chip cluster gets no room. The bottom panel already
  auto-folds on phones; the top row needs its own phone answer
  (stacked layout? chips behind a single ☰ button? transport-first
  with chips in a drawer?). min-dimension <500px is the existing
  phone gate to reuse.

- **Record button — SHIPPED overnight 2026-08-18** (● beside Play,
  editable songs): key-down/key-up on the 🎹 panel = note start/end on
  the selected track, grid-snapped (triplets honored), count-in
  applies, take = one undo, multi-touch chords per-pointer. AWAITING
  JOSH'S FIRST REAL TAKE — timing feel (snap vs raw + quantize-after)
  is the thing to judge by ear. Future door: WebMIDI for a real
  keyboard.



- **Chord bands vs moving notes (Josh, 2026-08-17):** inserted/authored
  chord annotations go stale when the notes under them are edited.
  Agreed plan, two phases (build when Josh calls for it):
  1. *Bands ride along* (compositions only): when a move/transpose
     gesture's selection covers all sounding notes in a band's span,
     the band moves with it and its label transposes (Cm +2 → Dm).
     Deterministic — no chord-namer guessing.
  2. *Stale marker*: after any edit, a band whose label no longer
     matches what sounds in its span gets a subtle ⚠ tint; tapping it
     offers "notes here now make G7 — rename?" One tap to accept.
     Never silently rewrite — on analysis songs bands are Josh's
     discoveries and must never auto-edit.
- **Playwright e2e suite — SHIPPED overnight 2026-08-18** (Josh's
  green light "work on playwright tests tonight"): `npm run test:e2e`,
  10 gesture specs × chromium + webkit (≈ iPad Safari) in ~10s —
  lasso-drag move, edge resize, tool-off panning, pencil tap+drag,
  🗑/⧉/📋, help tabs, chord insert, drum fill + lane dock, velocity
  slider. Key discovery: headless chromium stalls ~20s constructing an
  AudioContext (no device) — e2e stubs the WebAudio surface (fake ctx
  in tests/e2e/helpers.mjs). Tests store no token: repo-write paths
  provably inert. Extend per feature alongside the vm suite.
- **32nd-note snap grid (2026-08-16):** TMNT2 scene-2a shows tempo 300 —
  real 32nd runs on a 16th-only grid; fitBpm halves to 150 once the grid
  supports 32nds.
- **Full Synthesia-style piano view — SHIPPED 2026-08-07** (▼ Fall in the
  instrument panel): notes fall down the main canvas into the panel's
  keys, chord symbols and bar numbers ride their lines. Possible later
  polish: pinch to change the 4.5 s drop window; scrub-by-drag while
  stopped (gestures currently disabled in Fall).
- **Instrument-panel piano zoom (Josh, 2026-08-07):** wide-range songs
  stretch the auto-fit keyboard thin on the iPad — keys may get too
  narrow to tap. Wanted: a way to zoom the piano in, maybe just a button
  that enables zoom. Parked at Josh's call — leave until fat-finger
  trouble actually shows up in use.
- **Zoom-out clamp to song extents, roll view — SHIPPED 2026-08-07:**
  pinch-out (and ctrl+wheel) stops once the whole song fits; per-axis
  floors, so time stops while pitch keeps revealing; bounded to the
  chop-trimmed extents. The no-padding experiment concluded 2026-08-07:
  flush felt cramped — right/bottom now keep a ruler-width/-height of
  air, mirroring the left/top bars. fitView lands exactly on the floor, so the
  load view = the zoom-out limit. Revises the "unlimited roll zoom-out"
  note under the parked two-regime score item.

### Tooling requests — 08-07 sweep handoff (proposed; Josh signs off)

- **Key picker: tonic-only first dropdown + stored-vs-applied keys —
  SHIPPED 2026-08-07** exactly per the handoff design: 12 tonic pitch
  classes (enharmonics labeled "G♯/A♭", spelling auto-picked to land on
  a real signature), mode entirely in the second dropdown incl. "mode?".
  Partials write `key: G#/Ab?` — stored, listed, round-tripped, and
  clearly labeled NOT applied; no signature or respelling until the mode
  lands. Existing annotations needed no changes (format unchanged for
  full keys — all 14 distinct key lines verified parsing identically).
  Bonus same day: **◯5 circle-of-fifths modal** (Josh's request) — live
  chart with the rotatable degree window, tap-to-recenter, ⟲ ⟳, opens
  on the song's governing key.
- **Lasso: beyond one rectangle — SHIPPED 2026-08-07** (CC's touch-first
  design, per Josh's "build whatever you think appropriate"): boxes
  union into the selection, tapping a note toggles it in/out (works in
  roll, score, and fall), tapping empty space clears. No modifier keys —
  iPad has none. Solves the interleaved-pedal case: box the region, tap
  the pedal notes out.
- **Pitch-class highlight — SHIPPED 2026-08-07** ("find:" dropdown in
  the footer): pick a pitch class, every occurrence lights in all views
  while everything else dims — zero hits reads as a confident zero.
  Matches by pitch class (Bb catches A#), respells per governing key,
  shows scale degree + count + channels in the strip.
- **Asserted spelling should beat the auto-pick once a mode lands
  (2026-08-12 spec's follow-on, not yet built):** when a partial like
  `key: Bb?` gets its mode, keyNameFor currently re-picks the spelling
  by smallest signature; Josh's asserted spelling should win unless it
  exceeds six accidentals. Separate review from the shipped three-option
  picker.
- **Bare-key audit (2026-08-12 spec's cleanup rider):** six songs store
  `key: F/D/G/C/Bb/Eb` with no mode — shorthand for major, or the old
  picker's symptom? Now that the picker states what it writes, Josh can
  settle them. Also key-sweep.md regeneration from rollnotes — awaiting
  his go (his analysis doc).
- **Sweep-vs-rollnotes drift check.** A check that flags any song whose
  rollnotes `key:` disagrees with or is missing from the key-sweep
  Tally — the drift is real (see data issues in the analysis queue).

### Composition mode + File menu — v1 SHIPPED 2026-08-15

**Promotion must carry a provenance note (2026-09-07).** Threnody was
promoted to compositions/ by git rename (d3bc466) and came up LOCKED
for Josh: isComposition recognized promoted songs only by a local draft
or a "forked from" note, and a git mv leaves neither. Fix shipped: Move
now writes "moved from <old path>" when leaving nightroll/, and the
gate accepts it — so promotion holds on every device, not just the one
that did the Move. Hand promotions (Claude Code, git mv) MUST add that
note to the rollnotes. Threnody's own note awaits Josh's approval
(his file).

Josh's design rulings: setup dialog for New; roll entry v1 with
**score-side note entry as the PROMISED immediate next project** (he
accepted roll-first reluctantly); scratch home albums/compositions/
nightroll/ (flat .mid+.rollnotes pairs; promotion to compositions/
proper happens via Claude Code on his word — no in-app move). Shipped:
File sheet (New/Save/Save As/Load/Download .mid), in-page MIDI writer,
Save locked outside nightroll/, Save As forks any song with rollnotes
inherited + origin note, localStorage drafts (picker group, reload
restore), dotted durations, p/mf/f velocity, ⟲ undo, ＋ track chip.
Still open from the original spec: score entry (NEXT), tempo changes
after creation, rests/ties as first-class, multi-level undo, manifest
auto-pickup for synced compositions (currently needs an offline
manifest rebuild — ask Claude Code after first Save).

### Composition mode + File menu — original 08-14 spec (design open)

- **Composition mode (Josh, 2026-08-14):** flip from analysis straight
  into writing — new files, note entry on roll AND score, tempo,
  new tracks/instruments, finger entry accepted. Today: Pencil/Erase
  exist (roll only, selected track, velocity 80, four durations,
  localStorage-only persistence). Gaps: no score entry, no new-song or
  new-track creation, no MIDI export (penciled notes can't leave the
  device), no tempo control, no undo. Design questions for Josh in the
  handoff (score entry model, new-song defaults, where compositions
  live, MIDI export vs native format).
- **File menu New / Save / Save As (Josh, 2026-08-14):** all three
  wanted. RULED by Josh: Save is BLOCKED on chip-derived songs (they're
  regenerable pipeline output with provenance — a stray thumb must not
  corrupt the corpus); Save As from a locked song is WANTED (fork into
  albums/compositions/ to write e.g. a counter-line over Town — block
  overwrites, never branching); the fork inherits the source's
  .rollnotes verbatim, drift is Josh's to own, no app warnings.
  Open: record fork origin (source + commit hash)?; new track vs pencil
  into existing; what New asks up front. Proposed format: .mid +
  .rollnotes pair like everything else (tools/nsf has a pure-JS MIDI
  writer that could run in the page).

### Backlog — from the 2026-08-07 web-session sketch (recorded, not approved)

Josh hasn't read the design sketch these come from; he picks what gets
built. Phrased as open questions. Source docs live outside the repo as
his downloads: `review-handoff-2026-08-07.md` (code/tool review) and
`tool-design-sketch-2026-08-07.md` (the sketch itself).

- **Meter workbench?** Largest gap: every analytic feature works on
  pitch; meter is declared to the app, never interrogated by it. Candidate
  pieces: onset histogram folded into one bar at candidate bar lengths
  (6/8 piles onsets on 1 and 4; 3/4 on 1, 3, 5); harmonic-change points as
  downbeat evidence; duration weight; accent data (now that chip volume
  exists); an audition mode playing a click in each candidate meter.
  **Needs Josh's design input before any code.** Related but distinct:
  the parked meter-judge v2 plan in reference/meter-detection-plan.md.
- **Chord-band verification — SHIPPED v1 2026-08-07** as "Challenge?":
  tap a chord band, then ask. Reports label tones present/missing, extra
  pitches, and the namer's read of the full stack — Josh ruled the
  sketch's disagree-only restriction out ("what does the system think?"),
  so the namer's name is included, but only ever on request. The pedal
  wrinkle is handled by framing, not filtering: extras are reported as
  evidence (a pedal correctly shows as "extra"), never as a wrong-label
  verdict. Possible v2: mark a pitch as a structural layer so it drops
  out of "extra"; duration-weighting so passing tones read differently
  from held tones.
- **Horizontal / voice reading?** Channel identity survives the pipeline
  and is then used mostly for mute/solo. Nothing reads across time:
  isolate one channel's line, flag notes held across a harmonic change
  (pedal points, detectable without naming them), common tones between
  adjacent chords, voice motion/direction. Josh found menu's tonic pedal
  by eye and the E7→G semitone move by mental arithmetic; both are
  computable from data already in the files.
- **Claims as structured objects?** .rollnotes entries are strings. A
  claim could carry its justifying note range, method, date, confidence,
  dependencies. The method says record the path, not just the verdict —
  but paths live in analysis/*.md prose and verdicts in .rollnotes, with
  nothing linking them. Architectural; a format migration (round-trip
  test exists; eleven songs is nothing to convert).
- **Sealed predictions?** Lock a key prediction before derivation —
  timestamped, hidden — unsealed only when an independent derivation is
  recorded, self-scoring into the sweep tally. Non-circularity currently
  rests on Josh's honesty plus tutor vigilance, not any mechanism.
- **Key-dial caveat in the help text?** The dial minimizes visible
  accidentals, which cannot distinguish a key from its relative and
  cannot see modes — B♭ major and G minor look identical to it. It's a
  hypothesis generator, not a verifier, and nothing in the app says so.
  Small doc fix; matters because the method depends on not mistaking it
  for a verdict.
- **index.html split — flag only.** ~4,000 lines; the single-file
  constraint still pays (no build step, git push deploys, vm harness).
  Split *before* a large new view (e.g. the meter workbench) goes in,
  not after.
- **Concept delivery on demand? (speculative — recorded, not designed.)**
  What unblocked Josh in-session was general concepts arriving at the
  wall — tritone symmetry, pedal point, passing-tone tests — none
  song-specific. Possible: offer a concept keyed to the current selection
  (selected dyad six semitones apart → the tritone concept) while
  withholding every per-song conclusion. Genuinely unclear if it's a good
  idea.

- **NSF pipeline** (scoped 2026-08-01, **built 2026-08-02**): extract
  analysis-grade note data from the actual chip — see
  [reference/nsf-pipeline-plan.md](albums/final-fantasy-i/reference/nsf-pipeline-plan.md).
  Emulator + logger + reconstruction + CLI all working, tested against a
  synthetic NSF. **Blocked on Josh supplying the FF1 NSF file** (archive
  or own-cartridge dump — his call). Motivation confirmed by audit: only
  3 of 21 MIDIs (prelude, shop, victory) stay within the NES's
  3-pitched-voice ceiling; the rest are arrangements, so voice-leading
  analysis on them measures the arranger.
- **iOS audio after app-switch — REOPENED then re-fixed, awaiting test:**
  the 08-02 fix (unconditional awaited resume + visibilitychange revival)
  was confirmed BROKEN on the iPad (playhead stuck, only reload
  recovers). A stronger fix shipped 2026-08-03: resumeAudio now PROVES
  the clock advances (samples currentTime twice), rebuilds the context
  when frozen, and surfaces "audio asleep — tap ▶ again" in the UI.
  **Josh: test app-switch-and-return on the new build.**
- **Fixed from the town/menu handoff (2026-08-03):** one-beat ruler
  selections prefill To=From; display spelling is all-sharps until a key
  is declared (every view agrees with the captures; no more phantom Ab);
  time signature is now a first-class editor type (neutral 4/4 grid until
  declared; declaring re-bars with a two-tap warning + automatic anchor
  conversion — Josh's design, 2026-08-03); rollnotes/manifest fetches
  cache-bust the Pages CDN (stale reads after Sync looked like data
  loss).
- **Duplicate-song audit — RESOLVED 2026-08-02 by the chip migration:**
  the NSF is the authoritative track list (19 songs). dungeon (=cave) and
  elfland (absent from the NSF — likely not FF1 at all) were deleted with
  Josh's sign-off; no annotations existed on either.

- **"Save Music" missing (2026-08-02):** the canonical album (All Sounds
  of FF I·II) lists a Save Music track we never captured. NSF tracks
  20–23 probed: 21/23 are sub-second sfx blips, 20/22 long+sparse —
  none obviously it. Candidates could be captured for Josh to identify
  by ear if he wants the complete album.
- **Adding music — the standing workflow (Josh, 2026-08-02):** hand files
  to Claude (new Logic compositions as .mid, new soundtracks as .nsf, e.g.
  Mega Man 2 → its own albums/ dir); Claude runs the pipeline/dump tools,
  commits, and it appears in the dropdown. In-app upload UI deliberately
  skipped for now — optimize for analysis throughput, revisit if the tool
  grows beyond personal use.
- **Promise annotation (Josh's idea, 2026-08-03 — parked for design):** a
  relation annotation: "this beat aims at that beat" — secondary dominant
  at [4.1] promising delivery at 5.1. First annotation type capturing a
  relation rather than a location; syntax could mirror the loop directive
  (`[4.1] promise: 5.1 — E7 aims at Am`). Drawable as ruler arcs (the
  song's tension→resolution network at a glance); active-span subtitle
  while a promise is "open"; queryable for the concept index (promise
  density, deferral length, unpaid promises). Design questions before
  building: broken/redirected promises (deceptive cadences) as
  first-class; target-less "open" promises (heard the promise, haven't
  found the payment); arc clutter (show near cursor or behind ⊙ only).
  Matches Josh's promise/payment vocabulary from the 07-22 theory
  session — his frame, made into a data structure.
- **Counted loops (Josh's idea, 2026-08-03 — parked, not needed now):**
  extend the loop directive with a repeat count — `loop: 1.1 x5` = jump
  back four times, fifth arrival continues onward (repeat barlines + coda,
  in rollnotes form). Player already shows-but-never-plays material past
  the loop anchor, so the outro slot exists. NB re the epilogue that
  inspired it: the detector found NO exact repetition in its 270s — Josh
  hears ~5 passes + outro, so the passes must vary per pass
  (orchestration? articulation?). Stripping it would lose that variation;
  the better epilogue question someday is *what changes between passes*.
  Counted loops shine instead for Josh's own compositions (vamp ×4 then
  bridge) and future albums with true exact internal repeats.
- ~~Concept index~~ CLOSED 2026-08-22: redundant — glossary.md already
  does it (terms, anchors, statuses); Josh pointed this out when the
  web tutor proposed rebuilding it.
- **Concept index + in-app search (from Josh's 08-02 notes):** notes are
  organized per song but his questions are increasingly per concept
  ("where else have I seen a raised 7th"). Plan: (a) tag convention in
  rollnotes (#harmonic-minor, #chromatic-bass) + a script generating
  concepts.md from all rollnotes; (b) a search box in the app that greps
  all rollnotes across the album and jumps to hits. The tag index is the
  prerequisite for meaningful search. Not built yet.
- **NSF meter/tempo fossil problem + build request (Josh, 2026-08-05):**
  the pipeline reads each song's meter and seed tempo from the .mid it
  itself wrote — a closed loop tracing back to the discarded arrangement
  MIDIs, with no provenance and no error detection. Shop proved a fossil
  wrong (4/4 → Josh determined 3/4). BUILD (in progress 2026-08-05):
  (1) preserve chip volume → MIDI velocity + notes.txt column (pulse
  channels only; triangle has no volume control); (2) best-fit meter
  detector from the capture alone — figure-period barline test first
  (shop's method), then onset grouping and pulse accents; confidence +
  "ambiguous" allowed; note-value naming pinned by a 60–180ish tempo
  window and labeled as convention; (3) key detection DROPPED (Josh's
  job); (4) audit all songs, surface mismatches with evidence, never
  auto-overwrite — full report quarantined in reference/ so
  undetermined meters aren't spoiled in passing.
- **Meter judge — detector v2 researched, parked (2026-08-05/06):** full
  plan in [reference/meter-detection-plan.md](albums/final-fantasy-i/reference/meter-detection-plan.md).
  Two independent judges test Josh's by-ear meter guess (guess required —
  tool refuses to run without one): audio judge (render chip wav from our
  emulator → Beat This! downbeat tracker → beats-per-bar) + symbolic
  judge (McLeod met-detection/met-align PCFG/HMM on header-stripped
  .mid). v1 audit proven too weak (would have passed shop's wrong 4/4).
  Acceptance: shop→3/4, menu→6/8, epilogue→refuses. Open: audio-only
  first vs both; does the APU stage emit samples. Motivation: Mega Man
  and other cold NSFs with no transcription reference.
- **Channel-swap re-check (from gurgu's device find):** re-check
  already-swept songs for mid-song channel role swaps Josh may have read
  through — script idea: per song, which channel holds the lowest pitch
  per bar; report changes. Not built yet.
- **Game Over exercise owed:** bass root notes of all 8 bars as one
  sequence; name the pattern (game-over.md).
- **Browser "Load .nsf" in Night Roll** (idea 2026-08-02; **SHIPPED
  2026-08-15** as File → Import…): one byte-sniffing picker (MIDI loads
  directly; NSF opens the capture panel), captures every track through
  the dynamically-imported tools/nsf/ pipeline into LOCAL drafts under
  albums/imports/<album>/, audition → ✕ duds → Commit import pushes the
  keepers (mid + loop rollnotes + album.json + manifest) as a real
  album. Josh's ruling: nothing commits until auditioned. URL fetching
  was cut by Josh same day (downloading to the iPad turned out easy —
  Files app, then the picker browses it). Standing caveats remain true:
  cold NSFs start grid-fitted 4/4 until bars are counted by ear; tracks
  are numbers until listened to; expansion chips (VRC6/FDS) don't
  capture. First cold-NSF field test planned: Mega Man 2 on the iPad.

- **In-app AI (local models) — P1a + P2a + P3 SHIPPED 2026-09-25 (✦ Ask
  tutor chat, ✦ Fill generation under the Bassist's contract, in-browser
  WebLLM backend). Owed: P4 iPad route (Josh installs Tailscale on Mac +
  iPad, then Settings → Test says what's left), the Settings Test on the
  iPad for the in-browser path (WebGPU limits), Safari-on-Mac probe.
  Finding: no request flag disables Qwen 3.6 thinking in LM Studio —
  set it on the model there; the status line now shows thinking
  progress.** `local-llm-design.md` (advisor-reviewed to
  convergence, 4 rounds); technical reference NIGHT-ROLL.md "✦ Ask".
  Verified on the Mac against LM Studio (Qwen 3.6 35B-A3B): 39 s replies,
  34 s of it thinking — a no-think option is queued. P0 probes still owed:
  Safari→localhost, Chrome local-network prompt on Pages, iPad WebGPU
  (`probe.html`), Tailscale flags.
  Josh's brief: tutor + generator ("fill in a few chords here"),
  anyone can run a model on their own, iPad points at his MacBook.
  Backends: another computer (LM Studio/Ollama URL), this browser
  (WebLLM, if the iPad probe passes), cloud later. Generation follows
  the Bassist's contract exactly (apply immediately, one ⟲, take
  chips), editable songs only. His rulings in §10: hints-first rules
  everywhere (web-session rules; tells him when he says he gives up),
  "why" behind a tap, any host with a one-time warning, Tailscale for
  the iPad, model asks when stacked-vs-mono is unclear. Next: "run
  P0" (probes). The item below is superseded — the branch's transport
  is replaced, its sheet/prompt reused.
- **In-app Claude chat — built but parked on the `claude-chat` branch,
  superseded by the plan above** (2026-08-01): a complete chat feature (💬 button,
  per-song conversations, streaming, context injection of
  cursor/rollnotes/lasso, tutor system prompt that won't spoil
  undiscovered keys/chords) is committed on branch `claude-chat` (pushed).
  Blocker: it needs a pay-per-use Anthropic Console API key — Josh's $200
  Max subscription can't fund direct API calls, which frustrated him.
  Options discussed: downgrade Max $200→$100 and fund the API from the
  difference; use the Claude iPad app pointed at this repo (chosen for
  now — albums/final-fantasy-i/songs/*.notes.txt dumps exist so the app can read actual notes);
  or drop the feature. Revisit with Josh; merge the branch if he funds a
  key (it will need a rebase over main's later changes).

- **Two-regime score zoom** (parked 2026-08-01, low priority): pinch
  compresses time down to the engraving floor (current behavior), then
  keeps going by uniformly scaling the whole rendered page — staves,
  glyphs, everything — like stepping back from paper. Discussed and
  deemed workable: uniform scale preserves the shared linear x-axis, and
  the floor-resolution measure cache downscales crisply for free. Cost:
  plumbing a shrink factor through drawing, hit-testing, lasso bands,
  playhead mapping (~an evening). Josh's verdict: not needed now — the
  roll's unlimited zoom-out covers the overview job better anyway (lines
  stay readable where tiny notes wouldn't).

- **Synced-note edits don't survive reload before Sync** (found in 2026-07-31
  code review): editing/deleting a *synced* note then reloading the page
  resurrects the original (edits show as duplicates, deletes revert) because
  localStorage only persists added notes, not tombstones. Sync promptly and
  it's fine. Fix sketch: persist removed-synced tombstones alongside added
  notes and re-apply them in loadNotes.
- **Score cache memory at extreme zoom** (same review): per-measure canvases
  at max pinch zoom are ~9 MB each and the cache caps at 60 *entries*, not
  bytes — iOS Safari may silently blank measures at very high zoom. Fix
  sketch: cap the cache by estimated bytes instead of count.
- **Score view** — DONE, committed 2026-07-31 (see score-view-plan.md for
  known limitations).
- **Score spelling refinement** — Ab in the Baseball song spells as G#
  (static chromatic heuristic); context-aware spelling someday.
- **NES-faithful arrangements** — MOSTLY DONE 2026-08-01: padding tracks
  stripped (tools/strip_tracks.py) from shop (9→3! it was 3 parts × 3
  instrument copies), cave (6→4), airship, town, dungeon, prologue,
  chaostemple, gurgu. Chord tracks kept per Josh (useful when stuck).
  Left alone: elfland (8 tracks) and epilogue (11) — genuinely split
  orchestrations, too tangled to strip safely; battle's brass and
  floatingcastle's twin interlocking arps are real split NES parts, kept.
  If elfland/epilogue bother Josh, hunt leaner transcriptions instead.
  Palette extended to 12 colors so 11-track epilogue no longer repeats.
- **Gurgu Volcano loop "slightly off" to Josh's ear** (2026-08-01): trim
  verified mathematically clean — both passes tick-identical, exactly 42
  bars, no notes crossing the seam. So the seam feel is in the
  transcription itself. Revisit musically if it keeps bothering him.
- **Track visibility variants** — mute now fully hides a track (Josh's
  request); later maybe: dim-but-visible, and audio-mute-only toggles.
- **Lasso later ideas** — cross-staff chord naming conventions, remembering
  reveals per song, maybe a "quiz me" mode built on lasso selections.
- **Mid-song key signature changes** — DONE 2026-07-31: `key:` directives in
  .rollnotes, set from the key dial at the cursor bar; signature drawn at
  change barlines.
- **iPad app** (discussed 2026-07-31, parked — "worth exploring"):
  - Tier 1, ~an hour: web manifest + icon + standalone mode → Add to Home
    Screen gives an app icon, full-screen launch, durable storage; updates
    still flow via git push. Do this first whenever wanted.
  - Tier 2, days + $99/yr: Capacitor/WKWebView wrapper for the App Store.
    Only real feature gain: native MIDI hardware input (play a keyboard
    into the app — iPad Safari has no Web MIDI).
  - Native Swift rewrite: roll/audio/annotations portable in days, but no
    VexFlow equivalent exists — hand-rolling engraving is the months-shaped
    part — and build/sign/install kills the push-and-reload iteration loop
    that built this in six hours. Not worth it.
- **Mid-song time-signature changes** (parked 2026-07-31): a fourth
  annotation type ("Time change") in the type-first editor, like key
  changes. Real work hides underneath: the whole app assumes one meter —
  bar math (ruler numbers, measure boundaries, beat dropdowns, score
  measures, loop end) would need to become region-aware. The MIDI parser
  already sees the 0x58 events; it just keeps only the last one.
- **Enharmonic respelling** (idea, Josh undecided): tap a score note to flip
  G#↔Ab — notehead moves line↔space, choice stored in rollnotes. Maybe
  moot if direction-aware spelling (raise ascending, flatten descending)
  is built first; the static heuristic currently misspells Baseball's Ab
  as G#.
- **Loop passes:** MOSTLY DONE 2026-08-01 — 13 MIDIs with exact repeats
  trimmed to their first pass (tools/trim_loops.py), so anchors now cover
  those songs fully. Battle since rebuilt at 29 bars (3-bar intro +
  26-bar loop). Cornelia had a half-bar of leading silence (whole song
  shifted 2 beats): unshifted + trimmed to its 8-bar loop (2026-08-01) —
  Josh's existing cornelia rollnotes anchors may now sit 2 beats late;
  offer to auto-shift them if they look off.
  Dungeon trimmed to 16 by Josh's ear (2026-08-01). The old "awaiting
  cut bars" list (elfland, epilogue, floatingcastle, prelude, ship,
  victory) is STALE: elfland was deleted 2026-08-02 (not in the NSF),
  and the chip migration auto-trimmed everything with an exact repeat —
  epilogue is the real holdout (no exact repeat; varies per pass).
  Superseded anyway by the in-app `chop:` annotation (built 2026-08-06):
  Josh trims any song himself from the editor, non-destructively.
- **Victory chip loop seam — RESOLVED 2026-08-02:** the "beat 3" reading
  was a trimmer artifact (it sliced mid-way through the loop-seam overlap
  cluster). Fixed detector puts the seam at bar 2 beat 4 — Josh's by-ear
  4& was right within a quarter-beat. Directive now loop: 2.4.
- (Done recently, for orientation: Night Roll player, .rollnotes + sync,
  sections/arrangement lanes, range-select ruler drag, grouped dropdown
  with compositions/, CVD-safe track palette, rewind + Edit toggle.)

## 2026-09-30 21:40 — from Josh via Ask: Aeon Battle crash, then no console sound anywhere
Josh: "Aeon Battle just crashed the app and it reloaded, and now none of the sounds are working — so you haven't solved this generally." Context: PS2 album, aeon-battle, build 09/30 21:36. ⚠ log: "the console render failed for Aeon Battle (Error: couldn't load module tools/ps2/psf2.mjs: Importing a module script failed.) — tap ▶ to try again" x3. After the OOM crash + reload, every console song is silent, and retrying keeps failing on the psf2.mjs import. Wants: (1) the memory budget to prevent the crash for ALL big PS2 songs, not just Challenge; (2) after a crash/reload the module import must recover (looks like a failed dynamic import is cached, or the module is missing from the iPad bundle/cache). Please diagnose from the Aeon Battle numbers (held + peak) and tell him.

**RESOLVED (code) 2026-09-30, not yet confirmed on his iPad — needs a real
build + Aeon Battle re-test, not just vm tests:** (1) psf/psf2 now render
chunk-by-chunk straight into the kept buffers (`renderStreamed`/
`chipRenderStreamed`) instead of holding the whole stereo render and a mono
copy at once — peak ≈ kept + one chunk, not ~3x; `planChipRender` also
budgets honestly (3x-aware) for any OTHER chip kind that doesn't have this
yet, so a "fits" verdict never trusts kept bytes alone. (2) `loadM`/
`chipModules` each retry a failed import once, inline, with a fresh
cache-buster, before giving up — a transient post-crash failure should no
longer need a full restart to clear. Diagnosis: the crash itself (not the
import failure) is what starved later imports — Challenge-sized numbers
(1.88 GB) already pointed at the SAME mono-plan 3x-peak bug step 0 found;
Aeon Battle just also tripped it. Write-up: NIGHT-ROLL.md "Aeon Battle
crash + recovery"; tests: tests/chip-worker.test.mjs, tests/night-roll.test.mjs.
Still owed: Josh re-running Aeon Battle on a real build to confirm it no
longer crashes and that a subsequent song's import recovers on its own.

## 2026-09-30 22:35 Josh (via Ask): tapped notes must use the EXACT game sound
In FF4 "Cry in Sorrow (part 1)" (SNES), touching notes plays the generic synth ("midi sounds"), not the game sound. He wants every console tap preview (SNES first, then Genesis/N64/NES/GB/PS) to play the real chip/sample voice for that track at that note; it breaks his analysis concentration when it differs. Earlier PS1 fix (25cab929) covered PS1 only.

## 2026-09-30 22:37 Josh (via Ask): track colors too similar in the roll
In FF4 "Cry in Sorrow (part 1)" (SNES) voice0 and voice2 (and likely neighbours among voice0-voice6) are hard to tell apart by color; he can't tell which is the melody. "I wish we could do something about that." Wants clearly distinguishable per-track colors, at least within one song (SNES/console captures with 7-8 voices first).

## 2026-09-30 23:36/23:40 Ask chat: edit_annotation, delete_annotation, publish_song — DONE 2026-10-01
Shipped all three (ASK_TOOLS/askRunTool, index.html): `edit_annotation` and
`delete_annotation` target an EXISTING annotation by `id` (the `<context>`
block's annotations listing now tags each entry with its index into
`rollnotes` — `askAnnotationsText`/`dedupedNotesWithIndex`, good for the one
turn that read it) or by `bar`+`beat`(+`match_text` to disambiguate);
ambiguous or missing → an error asking which, never a guess
(`askFindAnnotation`). Edit rebuilds the line through the same grammar
add_annotation uses (kind/comment default to the existing note's own), then
tombstones the original and pushes the fresh one — the annotation count is
unchanged, so it's an in-place text change, never a duplicate. Delete uses
the same tombstone path the note editor's own Delete button uses, so
Publish drops a synced one for good. Both refuse a structural directive
(meter/chop/track/audio/lane) — out of scope, has re-barring side effects;
use the app's own editor for those. `publish_song` runs the exact per-song
sequence the footer Publish button runs for the open song, refuses with a
reason when not connected or no song is open. All three: explicit-ask-only
(same rule as add_annotation), not offered in the general chat (no open
song — `ASK_SONG_ONLY_TOOLS`). No ⟲ undo entry — the note editor's own
Save/Delete don't push one either today, so this adds no new asymmetry.
Docs: NIGHT-ROLL.md "Tools" section (new sub-bullets) + "General chat";
help sheet ✦ AI entry + FEATURES drift keyword "add, edit, delete, or
publish"; HELP.md rebuilt. Tests: tests/night-roll.test.mjs — id/bar+beat
targeting, ambiguous-target error, in-place edit (no new annotation),
tombstone-on-delete (synced) vs no-tombstone (never-synced), structural
directives refused, general-chat filtering, publish_song calls the
(stubbed) publish path and refuses when not connected. Full suite green.
Still owed, NOT done here (needs a live session with the song open — I only
shipped the tool, I didn't run it against his real file): the
cry-in-sorrow-part-1 cleanup itself (4 Ask-added numeral/summary notes to
fold into their chord note fields and remove) — his 23:47 ruling still
applies when that happens (keep his own words, APPEND the numeral+
explanation after them; Bbm has no note yet, so it just gets the numeral).

## Albums in GAME order — DONE 2026-09-30
Two-part item, both parts shipped. Part 1 (commit 2bfffc95):
`tools/album-order.mjs` reads each capture's original rip and writes the
soundtrack position into album.json as `nsf.tracks[slug].track` (+`.disc`
for multi-disc), 51 albums covered; no playlist to order by for a few NES
sets (Zelda, Mega Man 2, Shadow of the Ninja, SMB3, Tetris, TMNT 2); no
rip yet for Final Fantasy Legend. Part 2 (this session): the app's
**Game order / A–Z** switch — a segmented control at the top of an
album's song list (Open… and File ▸ Open), shown only when the album has
track data. ONE function, `albumOrder(album, songs, mode)`, decides the
order for both the list AND album play (💿 Play album, ⏮ Prev/⏭ Next) —
Josh's WYSIWYG ruling: whatever order is shown is what plays. Device-local
pref (`ff1roll-albumorder`, game|az, default game). No manifest.json
change was needed — the app already warms every album's full album.json
at boot (`albumMetaFor`/`albumMetaCache`), which already carries `.track`.
Docs: NIGHT-ROLL.md "Album play" (new "Game order / A–Z" subsection), help
sheet entry + HELP.md regenerated, FEATURES drift keyword "Game order".
Tests: tests/night-roll.test.mjs — albumOrder game vs az, untracked songs
last, multi-disc (disc then track), switch hidden with no track data,
switch present + tap flips the pref and redraws, Next/Prev follow whichever
order is shown. Full npm test green (night-roll.test.mjs 329/329,
album-order.test.mjs 10/10, whole chain exit 0).

(2026-09-30 23:40 "publish this song" as an Ask tool, and its 23:47 cleanup
ruling, are folded into the 23:36/23:40 DONE entry above.)

## 2026-10-01 21:30 — Ask context: send only what changed (Josh, via Ask)

Josh: every Ask message currently carries ALL of the song's annotations
(chord notes included) plus the visible bars' notes. On a long song with
many chord changes that adds up in tokens. He wants the terminal to design
a more efficient scheme — e.g. send annotations/notes only when they
changed since the last message of that song's session (the resumed Ask
session already remembers earlier turns), or a compact diff. Constraints
he has set elsewhere: Learning mode rules still bind (key state, no
pre-filled answers); the edit/delete tools need the current annotation
"id"s, so ids must stay available when a tool call is possible. Not urgent
("not the biggest deal"), but wanted before long-song analysis sessions.

**Correction 2026-10-01 21:35 (Josh, via Ask) — the real ask is broader.**
Josh's goal is the most token-efficient way to communicate about songs in
Ask, full stop. "Send only what changed" is ONE idea he finds reasonable,
not the requirement; he did not want to lead with it. Design the whole
scheme: how annotations, visible notes, status lines, the format preamble
and the key/mode lines are sent, and what a long, chord-heavy song costs
per turn. Compact encodings, on-demand reads (the model already has
read_song / read_notes tools), and caching are all fair game. Keep the
Learning-mode constraints and the annotation ids the edit/delete tools need.

**Advisor plan: docs/ask-token-plan.md** (full build order, steps 0–7;
NOT all done — see it for what's still open: step 0 measurement ring,
step 1 tool-round de-dup, step 3 smaller read-mode base, steps 5–7 compact
encoding / skip-already-sent-bars / warm auto-Compact).

**DONE 2026-10-01 (terminal, steps 2 + 4) — change-only gate + mode
separation.** `askCachedBlock` (index.html, NIGHT-ROLL.md "Bridge-session
caching") hashes the annotations block and the visible "notes in bars a–b"
window per chat; unchanged since the last CONFIRMED send (and the backend
is the bridge) → a one-line stand-in ("annotations: unchanged since your
last message (N entries)") instead of the full text. Confirmed only on
`askFinish` (never `askFail` — a failed send never claims the bridge holds
content it may not have gotten); full again after Clear chat / Compact
(the bridge's own session controls), a song-key change, or on any
non-bridge backend. The existing "New since your last message:" seen-
cursor got the same success-only fix (`askSeenStage`/`askSeenCommit`/
`askSeenDrop` — it used to advance right when the context was BUILT, before
the send was known to succeed). SAFETY fix bundled in (step 2):
`askSessionName()` now appends `#normal` in Normal mode, so a Normal/
Learning mode flip on the same song never resumes the same bridge session
— closes a real leak path (a resumed session remembers Normal-mode content
verbatim; CLAUDE.md: nothing from Normal may reach Learning's AI context).
Measured on a small sample (2 tracks, 5 annotations): context block 1847 →
437 chars once cached (−76%). Tests: the "P8 bridge-session caching" block
in tests/night-roll.test.mjs (8 cases). `npm test`: full chain green
(night-roll.test.mjs 365/365, whole suite exit 0). Steps 0/1 (the bridge's
own measurement ring + tool-round de-dup) are tools/claude-bridge.mjs —
another builder's in progress there; not touched here.

## 2026-10-01 21:58 — Chord-note dialog: text area doesn't grow with the window (Josh, via Ask) — DONE 2026-10-01

Josh: in the chord note dialog, dragging the window's bottom-corner resize
handle makes the window bigger but the note's text area stays the same
size. The text area is the only part that should grow (it's what fills up
as he types more); everything else in the dialog should stay put.
Likely a fixed height/rows on the textarea instead of flex-filling the
space the window gains. Check the same on other windows with a text area
(annotation edit sheets). Browser-verify at iPad size before shipping.

Fixed: it's the one editor (`#noteeditor`, openEditor) — `.sheet` is
already a flex column but every child defaults to flex-grow:0, so the
grip's height increase had nowhere to go. One rule, `#noteeditor #ntext {
flex: 1 1 auto; }` — the textarea alone grows, the 84px no-resize default
is unchanged, width already tracked the sheet. See NIGHT-ROLL.md (Window
manager section) for the full writeup. Tests: markup/CSS presence only
(vm has no real flex layout) — STILL NEEDS Josh's browser-check at iPad
size before this is fully closed.

## DONE 2026-10-01 — Ebm key spells notes in SHARPS with E# (observed via Ask)
FIXED: keyNameToSf lost the typed spelling at the F#/Gb seam (pc 6) — Ebm, Gb, Cb, Abm came out as sharp signatures, C# as flats. Now computed in fifths from the letter + accidental + mode. Affected the roll's spelling in those keys too, not only Ask.


In cry-in-sorrow-part-2, after Josh added `key: Ebm` at bars 16 and 46,
the Ask context's note block (header "Pitches are spelled by the user's
declared key (Ebm)") spelled bars 28–59 in sharps — A#4, C#5, E#5, G#5 —
where Bbm bars were spelled in flats (Bb, Db, F, Ab). Ebm is a six-flat
key; sharp spelling with E# looks like the key is being read as D#m.
Check the key→spelling function for Eb minor (and other flat minors typed
with a flat tonic): the roll labels and the Ask note dump should spell
Eb minor with flats. Reported to Josh as "looks wrong, queued to check".

## 2026-10-01 — Token-efficient Ask: step 5 (compact encoding) + the epoch's app side — DONE 2026-10-01

Continuing docs/ask-token-plan.md (full plan — "Advisor plan" entry above).
Two pieces, bridge-only (`askCaps.bridge`; a local/LM Studio provider is
unaffected):

**Step 5, compact encoding.** `askSpanNotesCompact`/`askAnnotationsTextCompact`
(index.html) replace `askSpanNotes`/`askAnnotationsText` in `askContext` when
talking to the bridge: notes as `"T<n> name"` + `"<bar>|<beat><Pitch><oct>/<dur>
…"` rows (octave/duration shown only when they change from the previous note
IN THE ROW; drums keep the raw note number, `"#"`-prefixed); annotations as
`"<id> [bar.beat-bar.beat] kind: value — comment"` (the `.rollnotes` text
grammar's own span, same ids edit/delete_annotation already use), dropping
`track:`/`lane:`/`audio:` structural directives (song structure, not
analysis — the app's own editor is still how those change). A legend
(`askLegendText`) explaining both formats is sent once per session, tied to
the same sent-hash record the bridge-session caching (steps 2/4, above) uses,
so it reappears after Clear chat/Compact/a changed session epoch.
Learning-mode spelling rules unchanged (`askKeySpellComment`, factored out
of `askSpanNotes` so both paths share the exact same `estimateKey()` gate).

**Epoch, app side.** The bridge's `x-nr-session-epoch` header (already
shipped, step 7) is now read in `aiRemote().chat` the instant the fetch
response lands; a changed epoch (a compact — manual or the bridge's own
automatic one — landed, or the session restarted) calls `askSentReset`, the
same reset Clear chat/a manual Compact already trigger, so the next turn
resends in full rather than trusting a stand-in the resumed session may no
longer back verbatim.

Measured (real 7-track, 8-bar window, n64/banjo-kazooie/boggy-s-race.mid,
plus a 9-entry annotation sample): notes window 4608 → 2390 chars (−48%);
annotations 589 → 171 chars (−71%); legend costs 870 chars once. First
message in a session: 5197 → 3431 chars (−34%); every later message: 5197
→ 2561 chars (−51%) — on top of, not instead of, the bridge-session
caching's stand-ins. Tests: the "P9 compact encoding" + "epoch:" blocks in
tests/night-roll.test.mjs (a decoder pair proves the compact note rows
decode to exactly the full format's own tuples; drums; annotation ids/
dropped directives; the askCaps.bridge switch; the legend's
once-per-session lifecycle; the Learning spy; the epoch reset/no-reset
cases). `npm test`: night-roll.test.mjs 381/381, whole suite exit 0.
Docs: NIGHT-ROLL.md ("Compact encoding, step 5" + the epoch's "app side"
paragraph under step 7), docs/ask-token-plan.md (steps 4's epoch half + 5
marked done). Step 6 (skip-already-sent bars, a read_bars tool, annotation
diffs) is still open.

## 2026-10-01 23:20 — Feature idea (via Ask): a chord-progression library to look up songs by progression
Josh, in his words: "it would be cool to have a whole library of songs and their chord progressions, and then we could look them up." Context: in cry-in-sorrow-part-2 he found roots falling Bb, Ab, Gb, then a fourth down to Db (i, bVII, bVI, bIII). He knows many songs with three chords falling by step but cannot recall one whose fourth chord drops a fourth, and wants to find other songs with the same progression, listen, and feel what they do. Idea: index songs (his albums, possibly a reference corpus) by chord progression, then search by a progression he types or selects. Needs design; chords come from his own annotations, so Learning mode applies (nothing volunteered, no keys named for him).

## 2026-10-01 23:25 — ANSWER to the progression-search question: option B, standalone (via Ask)
Josh chose B, and bigger than the terminal's framing: the progression search should be almost independent of his annotations and of Night Roll's own songs. In his words: "a giant library of these things... they don't have to be on songs we've imported or captured or annotated... go out on the Internet and build this somehow. I have no idea how it would be built. It would be its own thing independent of Night Roll that Night Roll could use. An API Night Roll could ask: give me a list of songs that have this chord progression. Or just that I could use, and then I could look those songs up on YouTube and play them and hear what that sounds like in context." Needs design: where chord data comes from (licensing, open datasets), root-motion-shape queries in any key, a standalone service/API, Night Roll as one client. Learning mode: nothing volunteered; it answers only when he searches.

## 2026-10-01 23:30 — Clarification on the progression library: Josh is the client, Night Roll maybe (via Ask)
Josh: "I'm not even sure Night Roll would be the client. It's more like I would be, but maybe Night Roll could be in some way, not exactly sure yet. Really it's for listening." So design the library as its own thing for him to search and listen to (find songs, then play them on YouTube); a Night Roll hook is optional later, not the point.

## 2026-10-01 — Token-efficient Ask: step 6 (skip-already-sent bars + read_bars) — DONE 2026-10-01

Continuing docs/ask-token-plan.md (full plan — "Advisor plan" entry above).
Bridge-only (`askCaps.bridge`; local/LM Studio unaffected), on top of step 5's
compact encoding:

**Per-bar skip-already-sent.** `askBarRow`/`askBarFingerprint` factor ONE
track's one-bar compact row, and a bar's fingerprint across every track, out
of `askSpanNotesCompact`'s own math. `askSpanNotesCompactCached` hashes each
bar and compares it against a new per-bar field, `askSentGet(key).bars`
(bar → hash), living in the SAME sent-hash record step 4's whole-block
fields already use (one `askSentReset` — Clear chat/Compact/a changed
epoch — clears all of them together). A run of unchanged bars collapses to
one "bars A–B: as sent earlier" line; a new/edited bar still renders in
full. When EVERY bar in the window is already sent, `askContext` gets the
existing whole-block "unchanged since your last message" stand-in instead
(cheaper, and keeps step 4's own tests passing unchanged) — the granular
line only appears for a window mixing new and already-sent bars.
`askSentCommit` deep-merges the `bars` field (every other field there is a
scalar overwrite) and caps it at 2000 bars, dropping the lowest numbers
first.

**read_bars.** A new tool, `read_bars({from_bar, to_bar, tracks?})`
(`ASK_SONG_ONLY_TOOLS` — the OPEN song only, unlike `read_song`/
`read_notes`), reads bars from LIVE `song` state (unsaved edits included);
with no `tracks` filter it's byte-identical to `askSpanNotesCompact` for
that span. Capped to 32 bars regardless of the window's own budget, and
says so when truncated. `ASK_SYS_BASE2` lists it, explains the "as sent
earlier" bars the model may see, and no longer claims the model "cannot
open other songs, files, the repo or the web" (false on the bridge, where
Claude Code actually can) — it now says to prefer the context block and
these tools over reading a song's file directly, since they reflect the
user's live, possibly-unsaved state.

**Skipped:** annotation diffs (+/−/~) — the whole-block change-only gate on
annotations (step 4) already covers "nothing changed"; a true diff only
pays off for a turn that both reads and edits several annotations at once,
which Learning mode's "never on its own initiative" rule makes rare.

Measured (a 64-bar synthetic song, one note per bar, scrolled in 8-bar
steps to the end and back — 16 turns, `askSpanCachedBlock` isolated from
the rest of `askContext`): total notes-window chars 3026 → 1990 (−34.2%).
The forward pass (8 windows, every bar genuinely new) is identical either
way, 1615 chars; the whole saving is on the way back — the same 8 windows,
now already sent, drop from 1411 to 375 chars (−73.4%). Before this step, a
revisited window paid full price again unless it was the SINGLE most
recently sent one; now the per-bar record remembers every bar ever
confirmed sent in the chat, however long ago. Tests: the "P10
skip-already-sent bars"/"P10 read_bars" blocks in tests/night-roll.test.mjs
(12 cases). `npm test`: night-roll.test.mjs 387/387, whole suite green.
Docs: NIGHT-ROLL.md ("Skip already-sent bars + read_bars, step 6"
paragraph), docs/ask-token-plan.md (step 6 marked done + a final summary of
all eight steps, 0–7). This closes out the token-efficient-Ask plan — every
step in the build order is now shipped.

## DONE 2026-10-02 13:05 — iPad/iPhone: tapped notes silent with the silent switch on, but Play is audible (via Ask)
FIXED: previewNote switches the session to "playback" (audible with the silent switch on) and back to "ambient" 2 s after the last tap. Side effect: a tap pauses other apps' audio, like ▶.
Josh: with the iPhone/iPad on silent, pressing Play plays sound, but pressing/tapping a single note (Ab3, bar 10 beat 1, voice1 in cry-in-sorrow-part-2) makes no sound. Audio engine reports running, ⚠ log empty, status lines show the press registered ("Ab3 · bar 10 beat 1 · vel 16 · voice1"). Suggests the audition/tap path and the Play path use different audio routes (one honoring the silent switch, one not). Josh's rule: ear reports are measurements; reproduce before working around (see ipad-audio-known-good-engine).

## DONE 2026-10-02 — default track colors: first three are orange, cyan, PINK (via Ask)
DONE (see the 18:55/18:58 items below — superseded by a real max-min algorithm; first three are orange(30°)/blue(210°)/green(120°) again).
Josh, on a brand-new untitled-1 (pulse1/pulse2/triangle): the first three default colors are orange, light blue and pink; orange and pink are close. It used to be orange, blue, green, which he liked. The 12-hue +150° walk (TRACK_COLORS, index.html ~L2979) puts #d55181 (330°) third, only 60° from orange (30°) around the wheel; green (#008300, 120°) is fourth. Wants the first three clearly distinct again: orange, blue, green, then the rest of the walk. Check the 4th+ tracks stay distinct (FF4's 7-track set he approved 2026-09-30 should not get worse). Colors he set himself unchanged.

## DONE 2026-10-02 — track colors: Josh wants a real max-min algorithm, not a reshuffled list (via Ask)
DONE: `autoTrackColors(tracks)` (index.html, near TRACK_COLORS) — greedy max-min over a 24-hue/15° candidate set, assigned in track order, memoized per song (explicit colors + track count). First 8: orange(30°), blue(210°), green(120°), magenta(300°), yellow-green(75°), red(345°), cyan(165°), violet(255°) — FF4's 7-track set holds >= 45° between every pair, not just neighbors. Stable: a track's auto color depends only on the tracks before it. Test: tests/night-roll.test.mjs "autoTrackColors: farthest-point default track colors, explicit color still wins". Docs: NIGHT-ROLL.md's TRACK_COLORS paragraph.
Josh: "There has to be some sort of algorithm that always picks the furthest color away from all the colors you currently have in a set." Replaces the fixed +150° TRACK_COLORS walk (only separates CONSECUTIVE indexes; wraps to 60° between 1st and 3rd). Spec: farthest-point selection — each new/unset track takes the candidate hue (from the 12-hue palette or finer) maximizing its minimum circular hue distance (plus lightness/chroma sanity) to every color already used in the song, including colors Josh set by hand. First track stays orange; second ~opposite (blue); third ~90° from both (green). Must stay stable (a track's auto color shouldn't change when later tracks are added), so assign in track order and skip tracks with explicit colors. Check FF4's 7-track set doesn't get worse. Supersedes the 18:50 palette-order item.

## DONE 2026-10-02 — track colors: exclusions (via Ask)
DONE: `TRACK_COLOR_CANDIDATES` hard-filters the 24-hue set to a lightness band (no black-ish, no near-white) and WCAG contrast >= 3 against `ROLL_SURFACE_COLORS` (--bg, --grid-soft, --grid — the roll's own background and pitch-row shading); all 24 candidates at the chosen S/L clear both. No light theme exists, so no second set to check. Near-white is excluded outright (the "simplest fix") rather than cross-checked against gold/accent individually.
Josh: avoid black-ish colors; white is OK on the dark theme, but nothing that looks like the roll's own rows ("rows of notes on a roll" — the lane stripes/background shading). Add to the 18:55 max-min spec: candidates must pass a lightness band and a minimum contrast against the roll background AND the row/lane shading colors (both themes if there's a light theme); near-white allowed only if it can't be mistaken for the playhead, selection or highlight colors. Distance in max-min = hue distance, with that contrast as a hard filter on candidates.

## DONE 2026-10-02 19:02 — Ask should be able to WRITE NOTES on Josh's own songs (via Ask)
Josh, on untitled-1: asked Ask to insert a C3 gallop on the triangle track (a couple of gallops, to check the tempo in his head). Ask has no note-writing tool (only add/edit/delete_annotation); the ✦ Fill button is the only route. Josh: "I need you to be able to fill in notes, especially on a song I'm working on — not a song I'm trying to learn. That would be a key feature for anyone doing song development."
Proposal: a write_notes Ask tool (track, bar/beat start, list of pitch+start+duration+velocity, optional replace-range), ONLY on editable/own songs, ONLY when the user explicitly asks; one undo step; says in one line what it wrote; refuses on captures/locked songs. The user's chat request is the per-instance approval for his own song (CLAUDE.md compositions rule). Needs a rule decision: today's Ask prompt says this chat writes no notes outside annotations — update that line and NIGHT-ROLL.md. Probably also a pattern shorthand (gallop = 8th+16th+16th) is unnecessary; the model spells out the notes.
DONE: shipped as the write_notes Ask tool (ASK_TOOLS/ASK_SONG_ONLY_TOOLS, index.html) — track matched by name (never the selected track), every note validated before anything lands, one ⟲ undo step via applyTake, refuses off editableSong() naming ✎ Edit. See NIGHT-ROLL.md's ✦ Ask section.

## DONE 2026-10-02 19:05 — REMOVE the ✦ Fill button; Ask chat writes notes in plain language (via Ask)
Josh tried ✦ Fill on untitled-1 ("C3 gallop on triangle"): take 1 wrote C4 D E G on pulse1 (wrong pitch, wrong track, not a gallop). He found the button confusing ("I don't know what this Fill button does… I don't like it") and wants it gone. Wants: type "insert a gallop on C3 on the triangle" into the normal Ask chat and have it just work. Supersedes the 19:02 item's framing: build write_notes as the replacement, then remove the ✦ Fill button (and the edit-row ✦ / Edit ▾ → Fill with AI…, the Ask sheet's fill-onto row, help-sheet entry, drift keyword, HELP.md, NIGHT-ROLL.md, Ask system prompt line "this chat writes no notes"). Fill's validation (range, real pitch, register) and one-⟲ landing carry over into the tool. Target track must come from the user's words (triangle), never defaulted to the selected track.
DONE: ✦ Fill removed entirely — #fillbtn, Edit ▾ → Fill with AI… (#emAskFill), the Ask sheet's fill-onto/take-chip rows, and every Fill-only helper (askFill/openFill/askFillable/askValidateTake/askTargetOptions/etc.) are gone; its gate, validation and one-⟲ landing live on inside write_notes. Help sheet, HELP.md, drift keyword, and NIGHT-ROLL.md all updated; vm suite green (389/389 real tests, pre-existing "real rip" failures aside).

## DONE 2026-10-02 19:25 — toggle for the "added this session" dashed outline: View ▾ → Display → ┄ Outline new notes, device pref, off by default
(original:) 2026-10-02 19:25 — via Ask (Josh, iPad): toggle for the "added this session" dashed outline
Josh: "is there a way to turn that off… it's actually a cool idea, highlight all the notes added this session with the dotted line, I actually really like that I just don't wanna see it all the time. Especially when I'm writing a new song, of course I know they're all unpublished."
Today index.html ~L5397 draws the white dashed stroke for every n.added note, unconditionally. Wanted: a device-local View-menu toggle (localStorage pref, not song state), default off or off for brand-new songs; keep the feature. Needs help-sheet entry etc. per the shipping checklist.

## DONE 2026-10-02 19:33 — lasso clear left a gold note (Josh, Terminal #47): a single selection from before lasso mode drew the same gold ring and survived "lasso: cleared"; empty tap and tapping the note out now clear it too
## DONE 2026-10-02 19:35 — AI window: several screenshots per message + 🖼 pick from Photos (Josh, Terminal #47)
Josh tapped 📷 twice meaning to send both shots; the old single-slot `askShotPending` silently dropped the first. Built: `askShotPending` is now an array (cap 4) — each 📷 tap appends, each has its own thumbnail + ✕ (`askShotRemove`), `#askshotx` still clears all at once, status line says "📷 N screenshots — sent with your next message". A new 🖼 button (aria-label "Attach a picture from Photos/Files") beside 📷 opens a hidden `<input type=file accept="image/*" multiple>` — iPad Safari/WKWebView offers Photo Library/Take Photo/Choose File. Each picked file goes through `askPrepImage`: HEIC/HEIF or anything over 2752px longest side or 2MB is redrawn to canvas and exported JPEG @0.85 (canvas decodes HEIC in Safari); otherwise kept as-is. Both 📷 and 🖼 upload through the same `askShotUpload` → bridge `/v1/shot` (25MB cap, PNG/JPEG magic-byte sniff only — client always converts HEIC before upload, so the bridge needed no changes). `askShotOutgoing` sends one `(screenshot: path)` line per shot; the on-device bubble collapses them to one 📷 per shot (`askShotDisplayText`). Composer draft now saves `{text, shots: [path,…]}`; an old `{shot: path}` draft restores as one. Both ♪ this song/✦ Ask and ⌨ Terminal share the same composer — verified by reading the shared `askSend`/`askTerminalSend` code path, both call `askShotOutgoing`/`askShotClearAll`.
iOS shell (~/work/ff/night-roll-app, separate local repo, not pushed): Info.plist had no NSPhotoLibraryUsageDescription (needed for the file input's photo-library option) or NSCameraUsageDescription — added both ("Attach a picture to a message for Claude."), committed on its current branch (master).
Tests: tests/night-roll.test.mjs — "📷/🖼: several screenshots per message (cap 4), per-item removal, and the old single-shot draft shape" and "🖼: the Photos/Files picker is a hidden multi-file image input beside 📷". Help sheet, HELP.md, drift keyword ("from Photos"), NIGHT-ROLL.md updated.
## DONE 2026-10-02 19:30 — View ▾ sections are sub-menus (Josh, Terminal #46)
Josh: "View ▾ is too tall — make EVERY section an expanding sub-menu." Generalizes "View type ▸" (chrome density follow-up, ruling #4) to all six groups: View, Panels, Tools (renamed from Highlight / Readout), Display, Background, Mode. Each is now a header row (▸ closed / ▾ open) plus a content div the header shows/hides; ACCORDION — at most one group open at a time, and View ▾ always reopens with all six closed. Header hints: View names the current view type (unchanged), Mode names the current mode (+ Listener), Background shows a running-jobs count. Every existing item id/handler/✓ logic/dimming/Learning-mode hiding is unchanged, just nested one level deeper. See NIGHT-ROLL.md "View ▾ sub-menus (2026-10-02)".

## DONE 2026-10-02 19:55 — undo/redo/copy/paste locked in place (Josh, Terminal #48): ⟲ ⟳ ⧉ 📋 moved to the start of #editrow, ahead of Select/Pencil/Erase and every per-mode control, so Pencil no longer pushes them

## DONE 2026-10-02 20:05 — copy/paste icons (Josh, Terminal #49): ⧉/📋 replaced with Google Material Icons content_copy/content_paste (outlined, Apache-2.0, inline SVG); status lines say "Copy"/"Paste" instead of the glyphs

## DONE 2026-10-02 20:15 — switching back into Night Roll stopped YouTube (Josh, Terminal #51): a tap/▶/click that ended while the app was hidden left the session on "playback" (every revert skips a hidden page), and the wake on return resumed the engine under it. The return now sets "ambient" first when nothing is playing. Taps still use "playback" (he accepted that a note tap may stop YouTube). Needs his ear on the iPad.

## DONE 2026-10-02 20:25 — one ＋ for attachments (Josh, Terminal #52): 📷 and 🖼 merged into a ＋ beside Speak that drops up "📷 Screenshot of Night Roll" / "🖼 Photo Library…" (the iMessage/ChatGPT/Claude-app pattern); Photo Library opens iOS's own chooser (Photo Library / Take Photo / Choose File)

## DONE 2026-10-02 20:40 — heads-up before an iPad install relaunches the app (Josh, Terminal #53): build-ipad.sh → bridge --deploy-in 20 → ✦ AI counts down in gold. Bridge needs a restart to know /v1/deploy (done when idle).

## 2026-10-02 20:55 — icon audit for Josh (Terminal #50): https://claude.ai/artifact/RB1G5wuzBcEMfmiVmnteoK — 61 controls vs Google Material icons: 41 switch / 12 keep / 6 either / 2 done. Waiting on his pick (Q-list). Also found: Edit ▾ menu Copy/Paste still show ⧉/📋; ▦ ⇄ ⊞ each carry two unrelated meanings.

## DONE 2026-10-02 21:10 — buttons look pressed (Josh: copy "doesn't seem like it pressed"): every button dims + dips on :active; a no-op touchstart listener makes iOS Safari apply :active at all

## DONE 2026-10-02 — one control registry: setControl() (Josh: "the code is not well factored", approved) — docs/split-plan.md §4 step 2 (Opus builder, worktree branch)
`src/ui/icons.js` (ICON + iconSvg, moved out of app.js verbatim) and `src/ui/controls.js` (CONTROLS table: id → {icon, glyph, cls, label, prefix, aria}; `setControl(id, patch)` the only writer of a registered control's innerHTML/aria-label — every field is an independent patch, so an aria-only call never clobbers a label another call just wrote). Migrated: Play ▶/■ (setPlayBtn now a thin wrapper; playGateTick's loading-% display too), #volbtn (setVolBtn), #jobsbtn/View ▾'s #vwJobs (updateJobsBtn), #errbtn/#vwMessages (errChip), #askbtn (deployButtonTick's countdown + askStatus's aria-label), #viewbtn + the Roll/Tracks/Score drop-up (#vsRoll/#vsTracks/#vsScore), every renderViewMenu() row (Roll/Score view/Listener mode/Tracks view/Mixer/Tracks/Edit toolbar/Outline new notes/Bottom bar/Instrument panel/Notes strip/Compare with repo/Analyze/Learning mode) + #vwGrid — 26 registered controls total. Not migrated (no fixed id, or static-only — see NIGHT-ROLL.md "Controls registry"): renderJobs()/fsubItem()'s per-row button factories, the mic/Speak button, #askattach/#askshot/#askpick (nothing writes them). tests/controls.test.mjs: a static scan (tools/split/check-controls.mjs) fails if any src/ file but ui/controls.js writes a registered control's textContent/innerHTML/aria-label (allowlist empty, may only shrink) + a behavioral proof of setControl()'s icon/glyph/prefix/partial-patch semantics. npm test: night-roll 417 (416+1 skip), gestures 17, bridge 10, pwa 3, package 3 (47 runtime modules), modules 33, controls 3 — all green; check.mjs clean except the known pre-existing oldBpb finding. One real tooling finding this step surfaced: app.js's top-level boot code calling the newly-imported setVolBtn tripped check.mjs rule 4 (layer-0-only top-level references) — app.js (LEGACY_CONTAINER) is now exempt from rule 4 the same way main.js already was, for an analogous but narrower reason (see tools/split/check.mjs's comment and docs/split-plan.md "Deviations (2)"). Doc sweep: NIGHT-ROLL.md module map + new "Controls registry" section (also flags a pre-existing inaccuracy in the "Material icons" section's ".chk"/.lbl" description — never matched the real code). `npm run test:e2e:smoke`: 8/8 passed (6.2s).

## DECIDED 2026-10-02 21:30 — split index.html into ES modules (Josh: "just whatever the advisor says for the plan, just do it")
No build step stays; the one-file rule goes. Opus advisor writes docs/split-plan.md; Sonnet builders execute it step by step, one shippable step per push. Order: Material icons ship first → split (control registry folded in). Josh won't review the plan.
## DONE 2026-10-02 21:00 — Material icons across the app (Josh approved the audit's 41 switches)
DONE: all 41 SWITCH rows from docs/icon-audit.html applied (Google Material Icons, outlined, @material-design-icons/svg, Apache-2.0) — Edit toolbar, transport/LCD, footer, AI window, and File/Edit/View menus — plus the Edit ▾ menu's #emDup/#emPaste (still showing ⧉/📋) switched to match the toolbar's #copybtn/#pastebtn. KEEP/EITHER rows left unchanged (music notation, M/S/H, disclosure carets, and the no-urgency-either-way rows). One `ICON` table + `iconSvg()` (top of the `<script>`, boot-path TDZ-safe); every control a label rewrites (counts, Play/Stop, View ▾'s checkmarks, the deploy countdown) now rebuilds its whole `innerHTML` instead of touching `textContent`, so the svg survives. Help sheet prose reworded to name switched controls in words (e.g. "⏳ Jobs" → "Jobs") rather than inline icons; FEATURES drift-guard keywords updated to match. tests/harness.mjs's innerHTML stub now derives textContent (tag-stripped) to match a real browser, since several rewrites are icon+text with no wrapping element. vm suite green (397/397 night-roll.test.mjs; full `npm test` green aside from the 7 pre-existing "real rip" failures). Docs: NIGHT-ROLL.md "Material icons (2026-10-02)".

## DONE 2026-10-02 21:45 — Notes ▴ drop-up gains Hide/Show notes strip (Josh, Terminal #57: the strip above the footer took space and its toggle lived only in View ▾ → Panels)

## DONE 2026-10-02 21:50 — copy_bars Ask tool: "repeat bars 5–6 after bar 6 and shift everything else over two bars" (Josh via Ask)
Josh asked Ask to repeat bars; the model tried a ~130-note write_notes call and it came back one closing brace short (that raw-JSON bug itself was fixed separately, in the bridge: a long tool call missing a closing brace is now repaired and run instead of shown as raw JSON).
DONE: `copy_bars({from_bar, to_bar, at_bar})` — inserts (to_bar − from_bar + 1) bars at at_bar on every track (notes AND annotations after it slide later — section/chord/key/tempo/loop, the same shift Edit ▾ → Insert bars… does), then copies the source bars' notes (every track, drums included) into the new gap; annotations inside the copied range are never duplicated (Learning mode — they're Josh's own analysis), only shifted if after at_bar. One ⟲ undo step for the whole thing. Built on `openGapShift`, extracted out of `insertTime` (Insert bars…'s own apply code, index.html ~L6757) so the shift is never duplicated between Insert bars, copy_bars and the new `insert_bars({at_bar, count})` (empty bars, same shift, fell out free of the same extraction). Same gate as write_notes (editable own songs only, refuses a locked capture naming ✎ Edit). Wired into ASK_TOOLS/ASK_SONG_ONLY_TOOLS/askRunTool and the ✦ Ask system prompt (tool count now eleven, one sentence each). Tests: 3-track scratch-song copy (drums included, later notes + a section annotation shift, an in-range chord neither shifts nor duplicates, one ⟲ restores exactly), bad ranges/locked-capture refusals change nothing, insert_bars. Help sheet + HELP.md + drift keyword "repeat bars" + NIGHT-ROLL.md updated. vm suite green (402/402, one pre-existing skip).

## 2026-10-02 22:25 — BUG (Josh via Ask): app reload left the song with duplicated notes; undo could not recover it
Josh had inserted two bars (Insert bars + paste), then deleted them by hand and shrank the song back. When the iPad app rebooted (build 22:10→22:17), untitled-1's triangle came back with notes DOUBLED: an overlay of the pre-shift and post-shift versions of bars 9–17 (e.g. 9|1C 1C, a gallop laid over the old C# pickups), plus two extra bars (18–19) of stale gallop, and the song length back at 19 bars. Undo history was gone, so nothing to revert to. Ask re-wrote triangle bars 9–17 from its earlier context (write_notes with replace) and emptied 18–19.
STILL DOUBLED after that fix (seen in the 22:18 context): triangle bars 3–6, every note appears twice (3|1C 1C 2C 2C …, 5–6 gallop pairs). Bars 1–2 and 7–8 not re-checked. Needs the same dedupe, or a real fix.
Likely area: the reload/restore path after a bar insert or resize (autosave draft vs .mid, or the unsaved-edits merge applying the shift twice). Josh: "we have some horrible bug that when the app rebooted it threw shit all over the place". Repro idea: insert 2 bars + paste, delete the paste by hand, reload the app; compare notes.

## DONE 2026-10-02 22:45 — reload doubled notes in Untitled/local songs (Josh via Ask, 22:25): loadEdits replayed the removed/added overlay on top of a draft that already held every edit (local/ songs saved BOTH). draftIsWhole() = isComposition()||isLocalDraft(): such songs never write or replay the overlay; a stale one is dropped on load. Edit ▾ → Remove duplicate notes (same track+start+pitch, keep the longer, one undo) to clean untitled-1 bars 3–6 — Josh taps it.

## 2026-10-02 22:30 — URGENT (Josh via Ask): after the 6ad5eee build, untitled-1 lost ALL pulse1 + pulse2 notes
At build 22:23 the open song has only the triangle, and it is the STALE whole-copy: the old bars 9–17 sit two bars later (gallop copy at 9–10, old bar 9–10 now 11–12, F bar at 13, climb at 17), i.e. the state from before Josh hand-deleted the inserted bars. Pulse1/pulse2 are empty. Likely cause: the whole-song copy was older than the added-notes list, and 6ad5eee throws the list away on open — so the newest edits (and the pulse tracks) were only in the list. Please check whether the old overlay/draft is still anywhere on the iPad (localStorage/IndexedDB) before it is overwritten, and whether the discard can be made non-destructive (keep the list aside until the whole copy is proven newer). Ask has the pulse1/pulse2 notes for bars 3–11 in its chat and can re-write them if the data is truly gone, but only with Josh's say-so.

## 2026-10-02 23:00 — untitled-1 RECOVERY READY (terminal) — waiting on Josh's say-so
6ad5eee's load change deleted untitled-1's edits overlay; on his iPad that overlay held the newest notes (the whole-song copy was older). Reverted in c35945e (installed). Recovered the song as of 22:18 (the last Ask context before the bad build) from Ask's own chat history: ~/.night-roll-bridge/recovery/untitled-1-2218.json (write_notes-ready: per track, pitch/bar/beat/dur_beats; 4/4, 175 bpm, 19 bars) + .txt (the compact rows). pulse1 16 notes (bars 4–7), pulse2 37 (bars 3–11), triangle 146 (bars 1–17; the reload bug's 32 exact doubles in bars 3–6 removed). Velocities were not in the context (all 80). ASK SESSION: when Josh says to restore, read that JSON and write each track with write_notes + replace over bars 1–19 (one call per track; the bridge now repairs a long call's missing brackets). Never without his explicit go.
Follow-up (terminal): find WHY the whole-song copy of a local song was older than the overlay (IndexedDB draft writes for local/ — draftInIdb — may be failing or lagging on iPad) before touching the overlay logic again.

## DONE 2026-10-02 — local song persistence: one copy, crash-safe (NIGHT-ROLL.md "Local song persistence (2026-10-02 fix)")
WHY the whole copy was older: local/ songs wrote the draft only on Insert bars, undo of a reorder, track ops and recordings; every note edit went only to the overlay — not an IndexedDB failure. Now a local song writes ONLY its whole draft on every edit (saveEdits → saveDraft), whole in localStorage (synchronous; ≤500k chars) + {seq, tracks} in IndexedDB, every write stamped seq. An old build's overlay on load: added notes merged unless already there (track+start+pitch+length), removed ids NOT replayed (logged, notes kept), then moved aside to ff1roll-retired-edits-<key>@<ms> only after the merged draft reads back holding every one of its notes — never deleted. untitled-1 on the iPad: its overlay (if still there) folds on the first open with this build; a deletion Josh made after the last whole-copy write may reappear (delete it by hand). Not crash-safe: a local song over 500k chars (stub + IndexedDB; the in-flight edit can be lost — the app says so on the next open). Delete bars / closeGap branch can land on top of this.
## DONE 2026-10-02 22:20 — Delete bars (Edit ▾ + Ask delete_bars)
Josh in the terminal: "Is there a way to delete a bar? I wanna delete bar 8 from this song" … "we have Insert bars in the Edit [menu], it would be next to that".
DONE: `closeGap(T, len)` — the inverse of `openGapShift`, same relationship `deleteTime`/`insertTime` have — removes the time span [T, T+len) on every track (drums included): a note starting inside is deleted (soft-delete, same `eraseBatch` undo kind `deleteSelection` uses); one sustaining across T is clipped to stop there; one ending exactly at T stays put (no special case — same strict `>` as Insert bars' straddle rule); everything at/after T+len shifts earlier by len. Annotations never die (Learning mode): one anchored inside the deleted span moves to the cut point instead of being lost; a range straddling the cut shrinks by the overlap (one tick-mapper applied to both start and end). One deviation from openGapShift's own convention, on purpose: "has an end" is tested by `n.b2`, not `n.end` — `finalizeNotes` gives every point-type chord/section a synthetic one-bar `n.end` for the editor's row-stacking display only, and clamping that blindly (as openGapShift's own `n.end` check would) baked a fake partial-bar range into a plain chord the moment it got shifted; caught by a test, fixed by checking `n.b2` (the field `resolveNote` itself treats as "real range"). openGapShift is unchanged — same latent dormant quirk still sits there, out of scope, not touched. Edit ▾ → Delete bars…, right under Insert bars… (from bar — defaults to cursor's bar — + count, same small-sheet style); Ask tool `delete_bars({from_bar, count})` (askDeleteBars), same gate/validation shape as copy_bars. Wired into ASK_TOOLS/ASK_SONG_ONLY_TOOLS/askRunTool and the Ask system prompt (tool count now twelve). Reply: "bar 8 removed — everything after moved 1 bar earlier" (+ "; N annotations moved to bar 8" when any did). Icon: playlistRemove (Google Material Icons, outlined, Apache-2.0, same ICON table). Tests: delete bar 3 on a 3-track drum-included scratch song (inside-span notes gone on every track, a sustain clipped at the cut, one ending exactly at the cut untouched, later notes shift, an inside annotation moves to the cut, one after shifts, a straddling one shrinks, one ⟲ restores notes + annotations exactly), delete 2 bars, bad ranges/locked-capture refuse with nothing changed, hidden in the general chat. Help sheet + HELP.md + drift keyword "Delete bars" + NIGHT-ROLL.md updated. vm suite green (405/405, one pre-existing skip).

## QUEUED 2026-10-02 23:40 — help: step-by-step AI setup (Josh, Terminal #64)
HELP.md has only Settings → AI model (server URL, iPad needs https via Tailscale Serve). Add an "AI setup" help section: LM Studio (lms server start --cors / the CORS toggle, port 1234), Ollama (OLLAMA_ORIGINS), Tailscale Serve (https for the iPad, the /claude mount), the bridge (npm run bridge / node tools/claude-bridge.mjs --claude full --upstream lmstudio=http://localhost:1234, restart after reboot, --token). After the deploy-safeguards merge.
## DONE 2026-10-02 — three deploy safeguards so an install can never cost him work (Josh: "I'm really concerned now about doing work because every time there's a deployment I worry something bad is gonna happen" — the untitled-1 recovery above)
**1 — off-device backups on the Mac.** POST /v1/backup {key, doc, notes?, at} (bridge) writes `~/.night-roll-bridge/backups/<key with / → __>/<ISO time>.json`, skips a byte-identical write, keeps the newest 300 per song and never drops anything younger than 7 days past that; GET /v1/backups?key=… lists them, GET /v1/backups/<dir>/<file> reads one; body capped ~20 MB (413). App side: `scheduleBackupFlush()`/`flushBackupNow()` debounce 5 s off `saveDraft()`/`saveLocalNotes()`, gated on `editableSong()` (his own songs only) and `askCaps.bridge` (the bridge only — never leaves the device otherwise); also flushes on `visibilitychange` and from safeguard #2's first tick. Never blocks or throws into an edit — a failed POST only `logDebug`s. **2 — a Version before every install.** `deployBeforeInstall()`, on `deployWarn()`'s first tick of a cycle: if the open song's music/annotations differ from its newest Version (compared by `musicSig()`, not a raw-blob compare — a local/ draft's own `seq` stamp bumps on every save even unchanged), saves one labelled "Before update HH:MM" and flushes a backup. **3 — "Not now."** Tapping ✦ AI during the countdown opens an `appConfirm()` sheet (no native dialogs) — Install now / Not now. Not now POSTs /v1/deploy {hold:true}; the bridge's new `deployHold` blocks the new `--deploy-wait` CLI flag (polls GET /v1/status every 2 s; exits once the countdown's run out AND no hold is active, or after 60 min, or at once if unreachable) until released or 60 minutes pass; the button reads "✦ AI · ⏸" and the status line says the update is waiting. build-ipad.sh (night-roll-app) now runs `--deploy-in 20 && node tools/claude-bridge.mjs --deploy-wait` instead of a blind `sleep 20` before `devicectl install`. Tests: tests/bridge.test.mjs (backup write/list/read/skip/retention/413; hold blocks/releases --deploy-wait; deployHold in status — 10/10 green) and tests/night-roll.test.mjs ("deploy safeguard #1/#2/#3" — full suite 416/416, one pre-existing skip). Help sheet ("Update countdown" extended + new "Backups on your Mac") + HELP.md + drift keywords "Not now"/"Backups on your Mac" + NIGHT-ROLL.md "Deploy safeguards (2026-10-02)".

## DONE 2026-10-02 23:30 — AI setup help (Josh, Terminal #64): "AI setup, step by step" in the help (LM Studio CORS, Ollama OLLAMA_ORIGINS, Tailscale Serve for the iPad, the bridge + launchd + /claude mount + token)
## DONE 2026-10-02 23:35 — install countdown banner (Josh, Terminal #65: did not notice the countdown): gold top banner with Not now / Install now

## DONE 2026-10-02 23:55 — ruler taps no longer arm tiny cycles (Josh, Terminal #66): a ruler press must travel 24px (RULER_RANGE_SLOP) before it selects; under that it is a tap that places the cursor. PORT NOTE: lands after split 0b started — RESOLVED: 0b's cutover.mjs extracts from CURRENT index.html, so RULER_RANGE_SLOP is already present in src/app.js, no manual re-apply needed.

## DONE 2026-10-03 00:05 — edit toolbar reordered (Josh, Terminal #67): undo redo cut copy paste delete ⋯ (split now next to join inside ⋯), then Select/Pencil/Erase + Pencil options last. PORT NOTE: after split 0b started — RESOLVED: 0b's cutover.mjs extracts from CURRENT index.html, so the reordered toolbar markup is already present, no manual re-apply needed.

## DONE 2026-10-03 00:30 — track chips no longer cut off when the AI window is docked wide (Josh, Terminal #68): #trackrow.stacked puts the transport on the first row and the chips full-width below whenever they overflow beside it (fitTrackRow, ResizeObserver + updateTrackMore). PORT NOTE: lands after split 0b started — MOOT: reverted in 42bbd73 (iPad blinking loop) before 0b's re-run; src/app.js does not contain fitTrackRow. See the 2026-10-03 00:50 QUEUED redo below.

## 2026-10-03 00:05 — BUG (Josh via Ask): screen blinking nonstop on iPad
Josh: "That did not work and it is making the whole screen freak out, it is blinking and blinking." Seen on build 10/03/2026 00:01:03 (after 0692e13 track chips fix: chips move to a full-width row when the AI window is docked wide). Screenshot: ~/.night-roll-bridge/shots/2026-10-03T04-00-49-106Z.jpg shows AI panel docked Right, chips in the top bar. Suspect: chip-wrap layout flapping (wrap -> no longer overflows -> unwrap -> overflows again), a resize loop. Song is untitled-1; notes are intact in the screenshot.
- Josh follow-up (00:02): blinking is width-dependent. At the width in screenshot 2026-10-03T04-01-34-880Z.jpg it is "kind of OK"; at certain other widths/settings it is really bad. Fits the wrap/unwrap threshold loop: look at widths right at the chip-fit boundary (add hysteresis).

## DONE 2026-10-03 12:40 — redo track-chip row stacking WITHOUT flapping (fitTrackRow in src/app.js: row width vs trackRowNeed() = transport children + chips' scrollWidths, never the ▾ signal; 60px slack. Browser sweep 1400→600→1400 by 10px: one stack (850) and one unstack (920), 0 unstable widths; need identical stacked/unstacked (859). Smoke 8/8.) — was (0692e13 reverted in 42bbd73: the iPad blinked nonstop at some widths)
Design: stack decision depends only on the row WIDTH vs a threshold = transport natural width + all chips natural width + margin, measured once while unstacked and re-measured only when the track set or transport buttons change (never while stacked, never from the ▾ overflow signal). Hysteresis: stack below threshold, unstack above threshold + 60px. Verify in the browser at several widths (step the row width 700→1400 by 20px and assert at most one flip each way) BEFORE shipping. After split 0b lands (goes in src/).

## DONE 2026-10-03 01:00 — Select/Pencil/Erase on their own row (Josh, Terminal #69: "too annoying the way it moves"): #moderowbreak forces the wrap in #editrow; ⋯ opening no longer shifts them. PORT NOTE: markup only (index.html), survives the split cutover.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split step 16: index.html's CSS → css/app.css (docs/split-plan.md §4 step 16)
The one `<style>` block (1186 lines, 66,956 bytes) is css/app.css verbatim —
byte-identical, no `url()`/`@import` so nothing rebases — linked from `<head>`
where the block was (render-blocking, so no inline critical CSS kept).
index.html 2917 → 1733 lines. sw.js precaches it and routes css/ network-first
like src/ (SW_VERSION nr-v33); tools/package.mjs copies css/, exempts it from
the prose scan, fails if a linked stylesheet is missing; harness `appCss()`,
`appSource()` includes the CSS (5 night-roll tests grep it, unchanged);
pwa.test pins link + precache + route; package.test the byte-identical copy.
Docs: NIGHT-ROLL.md Module map intro, CLAUDE.md "No build step" rule, the
plan's Done note. npm test: night-roll 429/430 (1 skip), gestures 31, pwa 4,
package 3, modules 93; check.mjs clean except oldBpb; smoke 8/8 (3.6s), the
server log shows css/app.css 200. To eyeball after merge: first paint on
Pages (no flash — the sheet blocks render), iPad offline launch styled (the
precache entry; a stale nr-v32 cache drops on activate).

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 0b reproduced on current main (docs/split-plan.md)
0b was first built 2026-10-02 on worktree branch worktree-agent-ab7f470f088110a71
(commit 27139d29) against an older main; several main commits landed on top of
that base before it could ship (ruler-tap threshold, edit-toolbar reorder,
the track-chip stacking commit AND its revert 42bbd73, the moderowbreak
fix). Per the main session's instruction, that branch's index.html/src/app.js
hunks were NOT merged by hand — instead: brought over the non-script files
(tools/split/, src/edition.js, src/main.js, src/devtools.js,
src/package.json, sw.js, tools/package.mjs, the pwa/package/modules tests,
CLAUDE.md, docs/split-plan.md) via a path checkout from that branch; ported
the NIGHT-ROLL.md "Module map"/sw.js-caching/boot-watchdog doc additions and
the boot-watchdog `<script>` block in index.html's `<head>` by hand; then
re-ran `tools/split/cutover.mjs` against CURRENT main's index.html so
src/app.js contains today's code. Mid-task, origin/main moved twice more
(0692e139's chip-row stacking reverted in 42bbd73 — iPad blinking loop; then
11ee4d4b's #moderowbreak fix) — merged origin/main into this worktree branch
before each cutover re-run, so src/app.js does NOT contain
fitTrackRow/#trackrow.stacked and DOES contain #moderowbreak's markup. Q6
above is the one real app bug 0b's static scan found (not fixed, out of
scope for a verbatim move). Verified: npm test per-file — night-roll.test.mjs
417 (416 pass + 1 pre-existing env skip), gestures.test.mjs 17/17,
bridge.test.mjs 10/10, pwa.test.mjs 3/3, package.test.mjs 3/3 (boot-from-dist
included), modules.test.mjs 32/32 — all match the counts 0b itself reported.
`node tools/split/check.mjs` clean except the one pre-existing oldBpb finding
(Q6). `node tools/package.mjs --out /tmp/nr-dist-check2`: runtime modules 47,
matching 0b's own report. instruments.test.mjs/ps2-real.test.mjs "real rip"
failures are pre-existing missing-fixture gaps in /tmp/claude-501/rips
(unrelated to src/, not touched by this step).

FOLLOW-UP (same worktree branch, commit a04001e3): the main session caught
a real gap the above missed — app.js exports nothing on its own, so
devtools.js's window mirror had nothing to mirror, AND tests/e2e/
helpers.mjs never set window.__NR_EXPOSE, so every bare-name
page.evaluate() across tests/e2e/*.mjs (~150 call sites) would have thrown
ReferenceError the first time CI actually ran them in a browser — the vm
suite above can't see this, since it never loads app.js as a real
window-backed page. Fixed: cutover.mjs now appends a generated
`__nrExpose$` get/set accessor footer to app.js (same technique as tests/
harness.mjs's own per-module footer, different name so the two don't
collide when the vm harness loads app.js as a fixture); devtools.js mirrors
it onto window with both get AND set; every e2e entry point
(helpers.openApp + audio/folder/editor's own local setups) now sets
__NR_EXPOSE before navigating. Added tools/split/check-e2e-globals.mjs (node
-only, no browser) wired into modules.test.mjs, which statically proves
every bare identifier the specs reference resolves — ran `npm run
test:e2e:smoke` once locally (allowed per CLAUDE.md) to confirm against a
real headless browser: chromium, 8/8 passed. NOT pushed: main session still
needs to browser-verify (localhost + the packaged dist output) before
pushing and building for the iPad.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 1: every top-level let/var → S (docs/split-plan.md)
Worktree branch worktree-agent-a2852b81b994e0764, commit 25acd664, on top of
0b (above). `tools/split/promote-state.mjs --file src/app.js --state
src/state.js --all` promoted 257 top-level `let`/`var` names (plan estimated
~203; undercounted multi-declarator lines) into `export const S` in new
src/state.js — no imports, evaluates first, so every S field exists before
any app code runs (removes the boot-path TDZ class of bug for state by
construction; main session: retire the "boot-path TDZ check" memory note
per the plan — this builder doesn't touch memory files). index.html
modulepreload + sw.js APP_MODULES (bumped nr-v7) gained src/state.js;
devtools.js's exposeGlobals() now mirrors every S field onto window with
get+set (e2e `song = …` keeps working, now sets S.song); app.js's generated
`__nrExpose$` footer logic moved to shared tools/split/e2e-footer.mjs and is
regenerated via new tools/split/regen-e2e-footer.mjs after any change to
app.js's top-level names (it had gone stale post-promotion — check.mjs rule
1 caught it). Two real bugs surfaced and fixed in shared tooling (not
worked around): scope.mjs's freeIdentifiers + promote-state.mjs's own
collectUses both skipped a for-loop's own initializer expression (`for (let
ti = song.tracks.length - 1; …)` left `song` un-renamed — a real
`ReferenceError`, caught by the vm suite, not by check.mjs, since both tools
shared the blind spot); app.js was reset to HEAD and promote-state.mjs
re-run in full against the fix rather than hand-patching. One genuine
pre-existing name collision, not a tool bug: `applyChop(S, E)` and a block
in `finalizeNotes` used S/E as local chop-start/end tick names (predating
any state container) — renamed to cStart/cEnd (pure local rename, zero
behavior change; an AST sweep confirmed no other S/E collisions remain).
~7 test assertions that pattern-match literal JS source text (not behavior)
updated for the `S.` prefix; two modules.test.mjs assertions updated for
the new file (checkSrc count 4→5; rule-8's devtools-import regex widened
to any import style, since state.js is deliberately `import { S }`, not
`import * as`). Verified: night-roll.test.mjs 417 (416 pass + 1 pre-existing
env skip), gestures 17/17, modules 33/33, bridge 10/10, pwa 3/3, package
3/3, plus nsf/chip-worker/migrate-rollnotes spot checks all green.
`node tools/split/check.mjs` clean except the known pre-existing oldBpb
finding (Q6); `node tools/split/check-e2e-globals.mjs` clean. `node
tools/package.mjs --out /tmp/nr-dist-s1`: 47 runtime modules (matches 0b).
`npm run test:e2e:smoke` (allowed once locally): chromium 8/8 passed. Full
detail + deviations: docs/split-plan.md "Deviations (1)". NOT pushed: main
session still needs to browser-verify (localhost + packaged dist) before
pushing and building for the iPad — same as 0b, this is a pure refactor
with no user-facing change, so verification is "does the app still behave
identically," not a new feature to try.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 3: src/midi/parse.js + src/midi/write.js (docs/split-plan.md)
Worktree branch worktree-agent-a9454f25a407fa673, commit fa87502e, on top of
step 2 (d1a5bd40, already merged to main). `move.mjs --names
parseMidi,tickToSec,secToTick --to src/midi/parse.js` then `--names
writeMidi --to src/midi/write.js`, both over src/app.js — by NAME, not the
table's "midi parse"/"midi write" banner ranges (the "midi parse" banner's
section runs past these three declarations into unrelated grid/selection
code; writeMidi has no leading banner at all, just its own inline comment).
parse.js needed one import, `S` (tickToSec/secToTick read `S.playRate`) — a
same-layer (layer 0) import, allowed by rule 5. write.js is fully
self-contained, no imports. Neither function's body changed a byte:
checked by running `tools/dump_notes.mjs` against a scratch/ copy of
albums/starters/fur-elise.mid and diffing the output against the committed
.notes.txt — identical. `regen-e2e-footer.mjs --file src/app.js` re-run;
devtools.js gained `midiParse`/`midiWrite` namespace imports (GET-only,
same pattern as icons.js/controls.js); sw.js APP_MODULES gained both
files, SW_VERSION nr-v8 → nr-v9; index.html's modulepreload list gained
both, grouped with the other layer-0 modules ahead of app.js;
tests/modules.test.mjs's checkSrc fileCount assertion bumped 7 → 9.
NIGHT-ROLL.md's module map gained both entries; its Code map's now-stale
"midi parse → parseMidi + tempo maps" line was removed (moved up, per the
module map's own stated convention for exactly this situation).
No scope.mjs/move.mjs bugs surfaced this time (unlike every prior step) —
both functions are leaf code, so the free-identifier/hoisting edge cases
0b/1/2 found don't apply. One real finding, not a bug: `midiBase64`
(sitting right after writeMidi in app.js) stayed put — its own comment at
a call site says "any bytes — chunked btoa, not MIDI-specific," confirmed
by grep (SoundFont bytes, recorded-audio bytes, and MIDI bytes all go
through it) — moving it into midi/write.js would misfile a general utility
as MIDI-specific; left for a later step (platform/ or a small util module)
to claim. Verified: night-roll.test.mjs 417 (416 pass + 1 pre-existing env
skip), gestures 17/17, modules 33/33, controls 3/3, bridge 10/10, pwa 3/3,
package 3/3 (incl. the boot-from-dist test), nsf 20/20 (3 pre-existing
vault-only skips), chip-worker 31/31, migrate-rollnotes 9/9 — all green.
`node tools/split/check.mjs` clean except the known pre-existing oldBpb
finding (Q6); check-e2e-globals.mjs and check-controls.mjs clean. `node
tools/package.mjs --out /tmp/nr-dist-s3`: 47 runtime modules (unchanged
from step 2 — midi/ adds no new tools/-side runtime modules of its own).
`tools/at.mjs`, `tools/span.mjs` and `tools/dump_notes.mjs` re-verified
against real songs in albums/starters/ (never albums/compositions/).
`npm run test:e2e:smoke` (allowed once locally): chromium 8/8 passed. Full
detail + deviations: docs/split-plan.md "Deviations (3)". NOT pushed: main
session still needs to browser-verify (localhost + packaged dist) before
pushing and building for the iPad — same as every prior step, this is a
pure refactor with no user-facing change.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 4: src/theory/chords.js + src/theory/key.js (docs/split-plan.md)
Worktree branch worktree-agent-ab420f8b09566d0df, commit 40a73ba8, on top
of step 3 (fa87502e/db529279, already merged to main). `move.mjs --names
SHARP_SPELL,spellMemo,spellFor,spellPc,pitchName,CHORD_TEMPLATES,nameChord,
CHORD_FLAT,chordSym,NUM_DEG,MAJ_STEP,MIN_STEP,parseNumeral,
splitProgression,CHORD_BASES,CHORD_EXTS,chordQualParse,chordQualCompose,
parseChordSym,SF_MAJOR,LETTERS,LETTER_PC,keySpelling --to
src/theory/chords.js`, then `--names
TONIC_SPELL,FIFTHS_POS,MODE_FIFTHS,trueSf,keyNameFor,pearsonCorr,fileKeyAt,
checkMeterVsFile --to src/theory/key.js`, both over src/app.js — by NAME
(neither cluster sits under one banner; each is scattered across 2-3
sections hundreds of lines apart, interleaved with UI code that stays).

Two real findings (full reasoning: docs/split-plan.md "Deviations (4)"):
- `spellPc`'s implicit-`sf` default called `sfShownAt()` (the Learning/
  Normal mode gate), which stays in app.js until platform/mode.js's own
  step — moving `spellPc` as written would have made theory (layer 0)
  import app.js (layer 5), a check.mjs rule-5 violation. Fixed by
  resolving `sfShownAt(S.playCursor)` at the one call site that relied on
  the default (the roll ruler's pitch-class label) instead of inside
  `spellPc` — a one-line, value-identical change, not a byte-identical
  move, for that one function only. `spellFor`/`keySpelling`/
  `SHARP_SPELL`/`spellMemo`/`SF_MAJOR`/`LETTERS`/`LETTER_PC` moved too
  (unlisted by the plan, load-bearing: `spellPc` calls `spellFor` on
  every non-null `sf`, not just the default branch).
- `estimateKey` and `checkKeyVsFile` — the plan's two biggest named
  targets — did NOT move: both reach into model-layer helpers not split
  out of app.js yet (`trackIsDrums` via `keyEstimateSig`; `barTicks`).
  Moving them would be a rule-5 violation a verbatim move can't fix
  without misfiling a model helper into theory or rewriting the
  functions. Both stay exactly where they were, bare-name reachable;
  every Learning-mode gating spy test still passes unchanged. Flagged as
  the QUEUED split note below for whichever later step moves trackIsDrums/barTicks.

`regen-e2e-footer.mjs --file src/app.js` re-run; devtools.js gained
`theoryChords`/`theoryKey` namespace imports (GET-only); sw.js
APP_MODULES gained both files, SW_VERSION nr-v9 → nr-v10; index.html's
modulepreload list gained both, grouped with the other layer-0 modules;
tests/modules.test.mjs's checkSrc fileCount assertion bumped 9 → 11.
NIGHT-ROLL.md's module map gained both entries.

Verified: night-roll.test.mjs 417 (416 pass + 1 pre-existing env skip),
gestures 17/17, modules 33/33, controls 3/3, bridge 10/10, pwa 3/3,
package 3/3, nsf 20/20 (3 pre-existing vault-only skips), chip-worker
31/31, migrate-rollnotes 9/9 — all green. `node tools/split/check.mjs`
clean except the known pre-existing oldBpb finding (Q6);
check-e2e-globals.mjs and check-controls.mjs clean. `node
tools/package.mjs --out /tmp/nr-dist-s4`: 47 runtime modules (unchanged —
theory/ adds no tools/-side runtime module of its own). `tools/at.mjs`,
`tools/pitch-census.mjs`, `tools/annotations.mjs`,
`tools/loop-targets.mjs` and `tools/dump_notes.mjs` re-verified against
real songs in albums/starters/ (never albums/compositions/) —
`dump_notes.mjs`'s output on a scratch copy of fur-elise.mid is
byte-identical to the committed .notes.txt. `npm run test:e2e:smoke`
(allowed once locally): chromium 8/8 passed. NOT pushed: main session
still needs to browser-verify (localhost + packaged dist) before pushing
and building for the iPad — same as every prior step, this is a pure
refactor with no user-facing change.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 5: src/model/{catalog,grid,edits,rollnotes}.js (docs/split-plan.md)
Moved, each via `move.mjs --names` over src/app.js (one more invocation into
the existing src/theory/key.js):
- `model/rollnotes.js`: `barTicks`, `applyChop`, `notesBase`, `baseName`,
  `notesStoreKey`, `ROLLNOTES_FORMAT`/`ROLLNOTES_MAX_VERSION`/
  `ROLLNOTES_LOCK_MSG`, `parseRollnotes`/`jsonToRawNote`/
  `parseRollnotesJSON`/`deriveNoteTypes`, `noteToJSON`/`trackDirText`/
  `audioDirText`, `resolveNote`, `dedupedNotesWithIndex`,
  `serializeNotesList`/`serializeRollnotes`/`serializeRollnotesStamped`.
- `model/grid.js`: `pencilTicks`, `isTripletDur`, `songHas32nds`,
  `moveSnapTicks`, `gridAnchorTick`, `snapTickAbs`, `pencilCellAt`,
  `gridCellStart`, `effTs`, `beatsPerBarEff`, `beatTicks`,
  `beatsPerBarDisp`, `secDepthCap`, `trackIsDrums`.
- `model/edits.js`: `editsKey`, `isLocalDraft`, `overlayNoteSig`,
  `updateClearBtn` — the safe quarter of the edits store; see below.
- `model/catalog.js`: `groupOf`, `catalogHas`, `publishedPaths`,
  `folderOf`, `albumFolders`, `segTitle`, `folderTitle`, `titleCaseSlug`,
  `FOLDER_NAMES` — the "album/group lookups" half of the plan's
  `model/catalog.js` line; see below for `initCatalog`.
- `theory/key.js` (not listed by step 5's table, but the right home):
  `keyNameToSf` + `MODE_OFFSET`/`LETTER_SF`/`MODE_SF_OFFSET` — pulled out
  of `deriveNoteTypes`'s `key:`-directive parser because it's pure theory
  (the inverse of the already-there `keyNameFor`), not annotation-model
  logic.

Did NOT move (every one hits a real rule-5 violation — a layer-2 `model/`
file importing a not-yet-split piece of app.js, still layer 5
LEGACY_CONTAINER today): `initCatalog` (needs `folderOnly`/`songsURL`/
`folderScanAlbums` — platform/, step 6 — and `albumMetaFor` — audio/chip.js,
step 8); `finalizeNotes` (needs a dozen render/audio/UI functions across
steps 7/8/9/11); and, from the edits store, `loadEdits`/`saveEdits`/
`foldOldOverlay`/`retireOldOverlay`/`updateEditBtnVis` (the actual
2026-10-02-regression code — needs `isComposition`/`scheduleAnalysisRecompute`/
`saveDraft`/`computeSongEnd`/`updateSongMeta`/`draftRead`/`updateChipBtn`/
`editableSong`/`ownFolderPath`/`originOf`/`LINK_SONGS` — provenance/audio/
versions/gen, steps 6/8/9/10). Per this task's SAFETY instruction, the
edits-store SAFETY functions were checked individually rather than forced
across a layer boundary as a block; none of their bodies changed a byte,
and they're still bare-name reachable from app.js, so every "local song: …"
regression test (tests/night-roll.test.mjs, the exact 2026-10-02 coverage)
passes unchanged. Full reasoning + the rollnotes.js/grid.js forward-reference
ordering fix (a hand-corrected import specifier, not a logic change) in
docs/split-plan.md "Deviations (5)".

`regen-e2e-footer.mjs --file src/app.js` re-run (needed — without it, rule 2
flagged 41 "assignment to imported binding" violations from the stale
footer). devtools.js gained `modelCatalog`/`modelGrid`/`modelEdits`/
`modelRollnotes` namespace imports; sw.js APP_MODULES gained all four files,
SW_VERSION nr-v10 → nr-v11; index.html's modulepreload list gained all four;
tests/modules.test.mjs's checkSrc fileCount assertion bumped 11 → 15.
NIGHT-ROLL.md's module map gained all five entries (four model/ files +
theory/key.js's keyNameToSf addendum).

Verified: night-roll.test.mjs 417 (416 pass + 1 pre-existing env skip),
gestures 17/17, modules 33/33, controls 3/3, bridge 10/10, pwa 3/3,
package 3/3, nsf 20/20 (3 pre-existing vault-only skips), chip-worker
31/31, migrate-rollnotes 9/9 — all green, all unchanged counts.
`node tools/split/check.mjs` clean except the known pre-existing oldBpb
finding (Q6); check-e2e-globals.mjs and check-controls.mjs clean. `node
tools/package.mjs --out /tmp/nr-dist-s5`: 47 runtime modules (unchanged —
model/ adds no tools/-side runtime module of its own). `tools/at.mjs`,
`tools/span.mjs`, `tools/annotations.mjs`, `tools/loop-targets.mjs` and
`tools/dump_notes.mjs` re-verified against albums/starters/fur-elise.mid
(never albums/compositions/) — `dump_notes.mjs`'s output on a scratch copy
is byte-identical to the committed .notes.txt. `npm run test:e2e:smoke`
(allowed once locally): chromium 8/8 passed. NOT pushed: main session still
needs to browser-verify (localhost + packaged dist) before pushing and
building for the iPad — same as every prior step, this is a pure refactor
with no user-facing change.

## RESOLVED 2026-10-03 (step 9) — split: estimateKey/checkKeyVsFile moved to src/model/song.js, not src/theory/key.js
Was: "estimateKey/checkKeyVsFile cannot move to src/theory/key.js, ever, as currently written" — correctly structural (theory/ is layer 0, trackIsDrums/barTicks are genuinely layer 2, no model/ file holding them ever helps). The real fix named here (the second of the two options: "move to a model/gen-layer module instead of theory/key.js") is what step 9 did: `estimateKey`/`checkKeyVsFile` (+ `keyEstimateSig`/`tonicPcFromName`/`KS_MAJOR_PROFILE`/`KS_MINOR_PROFILE`) landed in `src/model/song.js` (new this step), which is layer 2 and can legally import `trackIsDrums` (model/grid.js)/`barTicks` (model/rollnotes.js) same-layer, plus `pearsonCorr`/`keyNameFor`/`fileKeyAt`/`TONIC_SPELL`/`SF_MAJOR` (theory/, layer 0) downward. No dependency-injection rewrite needed — the plain move.mjs move worked once the DESTINATION changed. See docs/split-plan.md "Deviations (9)".

## RESOLVED 2026-10-03 (step 9) — split: initCatalog + folderScanAlbums both landed in src/model/catalog.js
Was: "finish moving initCatalog, finalizeNotes, and the edits-store SAFETY functions once their blocking dependencies land." Splitting the three leftovers apart by what actually happened:
- `initCatalog` — RESOLVED. The step-8 CORRECTED note assumed `albumMetaFor` living in `audio/chip.js` (layer 3) was permanent; it wasn't — step 9 relocated `albumMetaCache`/`albumMetaFor` OUT of chip.js and into the new `model/provenance.js` (layer 2), a correction chip.js's OWN `isCaptureKey`/`chipSource` situation needed anyway (below). That made `albumMetaFor` same-layer for `model/catalog.js`, and `initCatalog` moved clean, by name, verbatim.
- `folderScanAlbums` — ALSO RESOLVED, same move, and worth noting explicitly: this function was never actually in step 6's `platform/folder.js` despite some Module-map prose once implying it was (now corrected in NIGHT-ROLL.md) — step 6's own Deviations correctly listed it as blocked, by `albumTitleFor` (then still app.js). `albumTitleFor` landed in `model/provenance.js` this step too, which cleared it — but into `model/catalog.js` (alongside `initCatalog`), NOT `platform/folder.js` (its step-6-table destination): platform is layer 1, and `albumTitleFor` is layer 2, so landing it in platform now would be a permanent upward-import deadlock, the identical mistake `estimateKey`/`theory/key.js` made in steps 4-5. catalog.js was the only legal home once `albumTitleFor` moved to provenance.js.
- `finalizeNotes` (→ src/model/rollnotes.js) — STILL BLOCKED, re-checked this step: of its dozen-ish call targets, `bakesTempo` is now clear (model/provenance.js, step 9), but `renderTrackbar` (ui/trackbar.js, step 14), `updateTrackGains`/`sfPreloadForSong`/`gamePreloadForSong` (audio/, step 7, still blocked), `fitView` (render/roll.js, step 11), `applyAudioDirs`/`updateSongMeta`/`keyLabelState` (none yet split) remain. Re-check after steps 10/11/14.
- `loadEdits`/`saveEdits`/`foldOldOverlay`/`retireOldOverlay`/`updateEditBtnVis` (→ src/model/edits.js) — STILL BLOCKED, re-checked this step per its own instruction: `isComposition`/`ownFolderPath`/`isCaptureKey`/`editableSong`/`originOf` are now ALL real, legal imports (model/provenance.js + model/song.js, step 9) — real progress — but `saveEdits` still needs `scheduleAnalysisRecompute` (gen/analysis.js, step 10) and `saveDraft`/`computeSongEnd`/`updateSongMeta` (confirmed BLOCKED themselves, not step 9's to clear — see the versions.js/song.js QUEUED entries); `updateEditBtnVis` still needs `updateChipBtn` (blocked, step 8). All five stay bit-for-bit in app.js. Re-check after step 10 (gen/analysis.js) and whichever step lands `draw`/`buildScoreModel`/`finalizeNotes` for `computeSongEnd`'s sake. **CORRECTED 2026-10-03 (step 10): this assumption was wrong.** `gen/analysis.js` landed (`harmonyTrackIndices`/`computeAnalysisLayer` only), but `scheduleAnalysisRecompute` itself did NOT move with it — it calls `finalizeNotes()` (model/rollnotes.js's own still-blocked headline, step 5) and `draw()` (render, step 11), neither of which step 10 could clear. `saveEdits` still cannot import `scheduleAnalysisRecompute` from anywhere lower than app.js. Re-check again once `finalizeNotes` and `draw` land (steps 5's own leftover + step 11) — see docs/split-plan.md "Deviations (10)".

**CORRECTED 2026-10-04 (step 11): the premise of "once `draw`/`fitView` land" was wrong — they never will, structurally.** `render/roll.js` now exists, but `draw`/`drawFull`/`resize`/`playbackFrame`/`updateCanvasA11y` did NOT move into it: `resize`/`drawFull` call `updateTrackMore`/`updateEditButtons` (`ui/trackbar.js`/`ui/note-editor.js`, step 14, layer 4 — strictly ABOVE render's layer 3, forever); `draw`/`playbackFrame` inherit the block from `drawFull`. `fitView` is a DIFFERENT function (view-fit-to-content, still in app.js, not checked by this step — likely has its own render/UI calls) — not resolved either way by this step. So `finalizeNotes`'s `draw`/`fitView` blockers, and `scheduleAnalysisRecompute`'s `draw()` blocker (→ `saveEdits`'s transitive block), are now understood to be PERMANENT, not "re-check after step 11." Both `finalizeNotes` and `saveEdits` can only ever move once `draw`/`fitView`/`updateTrackMore`/`updateEditButtons` themselves stop needing layer-4 UI — i.e. not until the specific UI calls inside THEM are themselves restructured, which no verbatim move can do. See docs/split-plan.md "Deviations (11)" and NIGHT-ROLL.md's `render/roll.js` entry.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 6: src/platform/{base,mode,storage,folder,native}.js (docs/split-plan.md)
Moved, five `move.mjs --names` invocations over src/app.js (base → mode →
native → storage → folder, so each later file could resolve a cross-import
against an already-moved earlier one):
- `platform/base.js`: `setDocTitle`, `linkSongsBase`/`LINK_SONGS`/
  `linkRepoLabel`, `rememberLastSong`, `RECENT_KEY`/`RECENT_MAX`/
  `recentSongs`/`saveRecentSongsRaw`/`clearRecentSongs`, `MOVED_DIRS`/
  `movedPath`, `songPathFromURL`/`songShareURL`/`albumParamFromURL`,
  `PERF_FLAGS`/`PERF_NOSCENE`.
- `platform/mode.js`: `hasExistingNightRollPrefs`, `appMode`, `setAppMode`,
  `analysisAvailable`.
- `platform/native.js`: `nativeCall`, `audioSessionType`.
- `platform/storage.js`: `cfg`/`saveCfg`/`baseJoin`, `draftStoreKey`,
  `readBase`/`songsURL`/`analysisURL`/`nsfURL`/`repoName`/`repoApi`/
  `apiError`, every self-contained IDB leaf (`idbOpen`, `idbAudioPut`/
  `Get`/`Delete`/`Move`, `idbSf2Put`/`Get`, `idbNsfPut`/`idbNsfPutNow`/
  `idbNsfGet`, `idbFsGet`/`idbFsPut`, `idbDraftOp`/`idbDraftGet`/
  `idbDraftDelete`/`idbDraftMove`), `IMP_DIR`/`CONSOLE_OF`, `draftInIdb`.
- `platform/folder.js`: `fsRoot`, `folderActive`, `folderOnly`,
  `folderSupported`, `nativeFs`, `nativeDirHandle`, `folderPermission`,
  `fsDirFor`, `folderRead`/`folderWrite`/`folderDelete`, `fsReadJSON`,
  `restoreFolder`, `readData`, `bundledPath`.

Did NOT move — this step's SAFETY instruction named several functions
explicitly and each was checked individually, not swept as a block:
`saveEdits`/`loadEdits`/`saveDraft`/`draftWrite`/`draftRead`/
`localDraftWrite`/`localDraftTracks`/`idbDraftPut` (all reach `logErr`
and/or `isComposition`/`editableSong`/`retireOldOverlay`/`setInfo`/
`updateSongBtn`/`updateSyncBtn`/`filesMirrorSoon` — UI/model, not yet
split); `scheduleBackupFlush`/`flushBackupNow` (need `editableSong`/
`draftDoc`/`serializeRollnotes`/`aiUrl`/`aiHeaders`/`logDebug`); `sfShownAt`
(calls `estimateKey`, still LEGACY_CONTAINER per step 4's unresolved
finding); `nativeOpenUrl`/`nativeOpenHook` (call `setInfo`/`stop`/
`closeFileMenus`/`openPickedFiles` — import-hub/UI, not bridge code
despite the name). `platform/sw.js` was not created at all: the
service-worker-registration code is a single top-level `if`/`else`
statement (not a `--names`-selectable declaration) whose body calls
`setInfo` — blocked even if wrapped via `--range`. Full reasoning for
every one of these in docs/split-plan.md "Deviations (6)" and
NIGHT-ROLL.md's module-map entries.

`regen-e2e-footer.mjs --file src/app.js` re-run; check.mjs clean except
the pre-existing `oldBpb` finding (Q6); check-e2e-globals.mjs and
check-controls.mjs clean (26 controls, unchanged). devtools.js gained
`platformBase`/`platformMode`/`platformStorage`/`platformFolder`/
`platformNative` namespace imports; sw.js APP_MODULES gained all five
files, SW_VERSION nr-v11 → nr-v12; index.html's modulepreload list gained
all five; tests/modules.test.mjs's checkSrc fileCount assertion bumped
15 → 20. NIGHT-ROLL.md's module map gained all five entries plus a
one-line fix to the model/edits.js entry (LINK_SONGS no longer "still in
app.js").

Verified: night-roll.test.mjs 417 (416 pass + 1 pre-existing env skip —
every "local song: …" SAFETY-regression test passes unchanged, since none
of that code moved a byte), gestures 17/17, modules 33/33, controls 3/3,
bridge 10/10, pwa 3/3, package 3/3, nsf 20/23 (3 pre-existing vault-only
skips), chip-worker 31/31, migrate-rollnotes 9/9 — all green. A full `npm
test` run also surfaced 4 pre-existing tests/ps2-real.test.mjs failures
(Zophar rip fixtures absent/incomplete in this environment) — confirmed
unrelated to this step by grep (no moved name is referenced by tools/ps2/
or that test file). `node tools/split/check.mjs` clean except oldBpb;
`node tools/package.mjs --out /tmp/nr-dist-s6`: 47 runtime modules
(unchanged — platform/ adds no tools/-side runtime module of its own).
`tools/at.mjs`, `tools/span.mjs`, `tools/annotations.mjs` re-verified
against albums/starters/fur-elise.mid (never albums/compositions/);
`tools/dump_notes.mjs` re-run over the whole albums/starters/ directory —
`git diff --stat` against the four committed .notes.txt files came back
empty. `npm run test:e2e:smoke` (allowed once locally): chromium 8/8
passed. NOT pushed: main session still needs to browser-verify (Settings →
data location, open a local-folder song) before pushing and building for
the iPad.

## QUEUED 2026-10-03 — split: platform/sw.js, nativeOpenUrl/nativeOpenHook, sfShownAt, and the whole draft/edit-persistence SAFETY path still can't move (terminal-only, not a question for Josh)
Leftovers from step 6 (docs/split-plan.md "Deviations (6)"), re-checked against step 9's new model/ files:
- `platform/sw.js`: the service-worker-registration `if`/`else` (src/app.js,
  originally index.html ~line 23103) needs `setInfo` (ui/chrome.js, step
  14) in its `else` branch. Unaffected by step 9. Revisit once step 14
  lands; it's one statement, not a cluster, so this should be a single
  `--range` once `setInfo` is importable.
- `nativeOpenUrl`/`nativeOpenHook` (→ platform/native.js): still need
  `setInfo`/`stop`/`closeFileMenus` (ui/chrome.js + audio/transport.js,
  steps 7/14). CORRECTED: `openPickedFiles` did NOT land in `import/hub.js`
  as this entry once assumed it would — step 9 moved only
  `importHubLabel` there; `openPickedFiles` itself stays in app.js, blocked
  by `CHIPS`/`setInfo`/`createComposition`, none yet split (see NIGHT-
  ROLL.md's `import/hub.js` entry). `nativeOpenUrl` is blocked by this too
  now, same as before, just a more specific reason.
- `sfShownAt` (→ platform/mode.js) — CORRECTED, now understood PERMANENT,
  not pending `estimateKey`'s move: `estimateKey` moved in step 9, but to
  `model/song.js` (layer 2), not out of the split entirely — `platform/`
  is layer 1, and layer 1 can never import layer 2, forever, the identical
  shape as `estimateKey`'s own old `theory/key.js` deadlock. `sfShownAt`
  can only ever reach platform/mode.js if REWRITTEN to take `estimateKey`
  as a parameter (a logic change, out of scope for a move step) or if
  `sfShownAt` itself moves to a layer-≥2 module instead — a design
  question, flag to whoever next considers it rather than retrying the move.
- `saveEdits`/`loadEdits`/`saveDraft`/`draftWrite`/`draftRead`/
  `localDraftWrite`/`localDraftTracks`/`idbDraftPut` (→ platform/storage.js)
  — RE-CHECKED 2026-10-03 (step 9): `isComposition`/`editableSong` (both
  named here before step 9 as the "model/song.js, step 9" half of the
  blocker list) are now real, legal imports from model/provenance.js and
  model/song.js — but `logErr` (ui/chrome.js, step 14) still blocks
  `idbDraftPut`/`localDraftWrite`/`localDraftTracks` directly, and
  `saveDraft` still needs `isComposition`'s SIBLINGS `editableSong`
  (clear)/`retireOldOverlay` (model/edits.js, still blocked)/`setInfo`/
  `updateSongBtn`/`updateSyncBtn`/`filesMirrorSoon` (none yet split). All
  eight stay bit-for-bit in app.js. Re-check again after step 14 (`logErr`,
  `setInfo`) — this is now the ONLY remaining blocker class for this group.
- `scheduleBackupFlush`/`flushBackupNow` (→ platform/storage.js) —
  RE-CHECKED 2026-10-03 (step 9): `editableSong`/`draftDoc` are now real
  (model/song.js/model/versions.js) — two of four blockers cleared — but
  `serializeRollnotes` (model/rollnotes.js, layer 2 — permanently out of
  reach for platform, layer 1, confirmed unchanged) and `aiUrl`/`aiHeaders`
  (now landed in `ask/backend.js`, step 13 — still layer 4, still above
  platform's layer 1) remain. Still permanently blocked by
  `serializeRollnotes` alone regardless of step 13 landing — flag this
  specifically if a future step reconsiders it (the same "rewrite to
  inject the dependency, or move the function to a higher layer" choice
  as `sfShownAt` above). `flushBackupNow`/`scheduleBackupFlush`
  themselves also still did NOT move in step 13 (re-checked, step 13's
  own task) — both call `logDebug` directly, a second, independent
  blocker from `serializeRollnotes`.

## DONE 2026-10-03 13:30 — pan past the song end (Josh, Terminal #70: "push the song left so I can see like 10 empty bars"): clampView lets a drag scroll to PAN_TAIL_BARS=16 empty bars past the last bar; zoom-out fit unchanged

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 7: src/audio/{engine,voices,transport}.js + the ?perf profiler fix (docs/split-plan.md)
Moved, byte-identical (AST-diffed, not just eyeballed): `audio/engine.js`
(AudioContext lifecycle's pure half — warmContext/clockAlive/
clockProbeText/gestureActive/openMaster/trackGain/trackVol/trackPan/
trackAudible/updateTrackGains/dutyWave/makeOsc/pluckBuffer/pieceState/
pieceAudible/drumNoise*/drumHit), `audio/voices.js` (voice
identification — voiceType/trackVoice/SF-voice tables/game-voice id
parsers/playSynthVoice), `audio/transport.js` (currentLoop/audioStopSrcs/
album math leaves + constants). Tests/checks/package/smoke all green,
unchanged counts from pre-step-7. Also fixed: the `?perf=1` self-profiler's
`wrap()` → `prof()` (NIGHT-ROLL.md "Perf HUD" + "Module map"; prof() lives
in state.js, not platform/base.js, for a layer reason — see there).
Terminal session: review, browser-check (play a synth/SF2/game-voice song,
tap a note preview), merge, push, build.

## QUEUED 2026-10-03 — split: scheduleNote/previewNote still can't move to src/audio/voices.js; play/stop/play-gate/album still can't move to src/audio/transport.js (terminal-only, not a question for Josh)
Leftovers from step 7 (docs/split-plan.md "Deviations (7)"):
- `scheduleNote`/`previewNote` (→ audio/voices.js) — CORRECTED 2026-10-03
  (step 8): the `chip`/`chipActive`/`chipHas`/`chipPreviewBuffer`/
  `chipNoteSlice` blocker DID clear exactly as this note predicted (all
  landed in audio/chip.js/audio/chip-stream.js) — but a re-check surfaced
  a SECOND, independent blocker this note hadn't named: `scheduleNote`'s
  `n._clip` branch calls `scheduleClip` (audio/clips.js, step 8), which
  itself stays in app.js (blocked by `stretchEnsure` → one `draw()` call —
  see the audio/clips.js QUEUED entry below). `previewNote` falls through
  to `scheduleNote`, so it inherits the same block. Retry
  `move.mjs --names scheduleNote,previewNote --to audio/voices.js` once
  `scheduleClip` itself is importable (i.e. once `draw()` moves, step 11,
  or `stretchEnsure` otherwise clears) — same layer (3), so this becomes a
  legal import then, no further change needed to either function. See
  docs/split-plan.md "Deviations (8)". **CORRECTED 2026-10-04 (step 11):
  `draw()` did NOT move — it is now understood to be PERMANENTLY stuck in
  app.js (it calls `drawFull`, which calls `updateTrackMore`/
  `updateEditButtons`, `ui/trackbar.js`/`ui/note-editor.js` content, step
  14, layer 4 — strictly above audio's/render's own layer 3, forever).
  `stretchEnsure` therefore stays blocked by this call regardless of which
  layer-3 file it lives in; `scheduleClip`/`scheduleNote`/`previewNote`
  inherit the same permanent block. The "or `stretchEnsure` otherwise
  clears" branch is the only remaining path — see the audio/clips.js
  QUEUED entry below, also corrected. See docs/split-plan.md
  "Deviations (11)".
- `play`/`stop`/the whole play-gate (`playGate`/`playGateKick`/
  `playGateTick`/`playGateActive`/`playGateWait`)/album orchestration
  (`albumStart`/`albumPlayIdx`/`albumNext`/`albumPrev`/`albumAdvance`/
  `albumLeave`/`albumStrip`/`albumClear`/`armAlbumLink`/`albumPos`) (→
  audio/transport.js) — UPDATE 2026-10-03 (step 8): `chip.*` (audio/chip.js
  + audio/chip-stream.js), clip scheduling (`clipLen`, audio/clips.js),
  and `met.*` (audio/metronome.js) are all real exports now, so THAT
  specific clause of this note has cleared. UPDATE 2026-10-03 (step 9):
  `albumEffectiveOrder` also cleared (`model/album-order.js`, layer 2 —
  legal downward import for audio/, layer 3) — but `loadSong` itself is
  still bare in app.js (blocked by `play`/`setInfo`/`fitView`/
  `renderTrackbar`/`buildScoreModel`/`draw`/ask-panel calls, see NIGHT-
  ROLL.md's `model/song.js` entry), so importing it remains illegal
  regardless. Still blocked by `document.getElementById`/`setControl`/
  `setPlayBtn`/`setInfo`/UI-chrome calls (ui/chrome.js, step 14) and
  `loadSong`/`S.CATALOG`. This remains the single most entangled cluster
  the split has found so far; likely needs steps 11 AND 14 to land (step 9
  is now done and only partially helped) before a clean move is possible.
  Re-check incrementally after each.
- The second `?perf=1` instrumentation wrapper (the "mark the timeline on
  an edit" pass over `saveEdits`/`selEditApply`/`insertTime`, same guarded
  block as the now-fixed `wrap()`) is STILL silently broken — same
  `globalThis[name]` disease, different mechanism (pushes an EDIT marker,
  not a timing sample), out of this step's "replace wrap() with prof()"
  scope. Needs its own small `profMark(name, fn)`-shaped fix (or folding
  into `prof()` as an optional second callback) whenever someone next
  touches this HUD.

## QUEUED 2026-10-03 — split: ensureAudio/resumeAudio/rebuildAudio cannot move to src/audio/engine.js, ever, as currently written (terminal-only, not a question for Josh)
Leftover from step 7 (docs/split-plan.md "Deviations (7)") — correcting
the plan's own step-7 line ("ensureAudio, resumeAudio... clockAlive,
rebuildAudio, warmContext, master gain" as engine.js's contents): three of
those six named functions are PERMANENTLY blocked, the same way
`estimateKey`/`checkKeyVsFile` are permanently blocked from
theory/key.js (open-items.md's existing QUEUED entry above) — not a "once
some other step lands" situation. `ensureAudio`'s `onstatechange`,
`resumeAudio`'s dead-clock-recovery path, and `rebuildAudio`'s own log
line all call `logDebug`/`logErr`/`setInfo`, which resolve to `errChip()`
(`document.getElementById`/`askSeenMax()`) — UI-chrome, layer 4, and
logging/status reporting will never be a layer-≤3 concern in this app's
own layer table (the same reasoning `scheduleBackupFlush`'s entry above
gives for `serializeRollnotes`). If this is ever reconsidered, the only
way around it — short of a real architecture change (an event/callback
the UI layer subscribes to, instead of audio code calling into logging
directly) — is out of scope for a verbatim-move split step; this is a
design question, not a sequencing one, so flag it to Josh specifically
(not silently retried) if a future step proposes touching it.

RESOLVED 2026-10-04 (docs/split-phase2-plan.md step 1): the architecture
change this entry asked for — an upcall port, not an event/callback bus —
landed as `src/hooks.js` (layer 0, one forwarder per name: `setInfo`,
`logErr`, `logDebug`, plus `appConfirm`/`updateJobsBtn`) + `src/wire.js`'s
`installHooks()`. `ensureAudio`/`resumeAudio`/`rebuildAudio` themselves
have NOT moved yet (that's step 2) — this entry's blocker is dissolved,
not yet acted on; step 2 moves them (NIGHT-ROLL.md "Module map", `hooks.js`
entry).

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 8: src/audio/{chip,chip-stream,clips,metronome,bounce}.js (docs/split-plan.md)
Moved, six `move.mjs --names` invocations over src/app.js (`playSec` into
the EXISTING audio/transport.js first — step 7's file, unlisted by any
step's table but needed by both chip-stream.js's `chipStreamPump` and
metronome.js's `metPumpFollow` — then the five new files): `audio/chip.js`
(29 names: `chip`/`chipTrackNo`/`albumMetaCache`/`albumMetaFor`/
`ghHeaders`/`vaultFetch`/`chipAlbumHasSource`/the memory-budget math/
`chipRenderStreamed`/`chipWorkerAvailable`/the preview cache +
`chipPreviewBuffer`/the live-playback surface), `audio/chip-stream.js` (23
names: the on/off/auto switch, every stream constant, the tape-time
segment math, the worker-reply handlers, the cache/pin/evict bookkeeping,
`chipNoteSlice`, the pump), `audio/clips.js` (26 names: the file/peak
cache, the decode path, the tempo-from-a-take math, `audioReady`, the
WSOLA algorithm + worker plumbing), `audio/metronome.js` (12 names: `met`
+ its persistence, `metBuildCells`/`metClick`/follow-mode math/
`metPump`/`ensureMetGain`/`metHalt`/`applyMetMode`), `audio/bounce.js` (4
names: `wavEncode`/`audioBufferToWav`/`midiBase64`/`deliverAudioFile`).
Zero unresolved free identifiers from any invocation.

Three real findings, each a permanent structural block (not "not yet
split"), full writeups in docs/split-plan.md "Deviations (8)" and
NIGHT-ROLL.md's module-map entries:
- **`CHIPS`** (the per-console-kind table) can never move to audio/chip.js
  as currently written — ONE guarded `logErr` call inside
  `CHIPS.usf.capture`'s diagnostic blocks the whole table, and with it
  `chipEstimateTracks`/`chipRender`/`chipPublish`/`chipRenderInWorker`/
  `chipCleanupAfterFailure` (chip.js) and `chipStreamOpenWorker`/
  `chipStreamOpen`/`chipRenderAuto` (chip-stream.js) — the actual render
  entry points this step's name promises. Splitting the table by hand
  (render fields vs. import fields) would be a structural edit, not a
  verbatim move. Needs either `logErr` to become injectable/removable, or
  a deliberate two-table split, whenever someone next considers this —
  not a silent retry.
  RESOLVED 2026-10-04 (docs/split-phase2-plan.md step 1): `logErr` (plus
  `logDebug`/`setInfo`) became an injectable upcall port exactly as asked
  — `src/hooks.js`, forwarding through `S.hooks`, installed by
  `src/wire.js`. `CHIPS`'s own `typeof logErr === "function"` guard is
  untouched (still byte-identical) and now resolves to the port — no
  two-table split needed. `CHIPS`/`chipRender`/`chipSource`/etc. have NOT
  moved yet (step 2's job); this entry's blocker is gone, not yet acted on.
- **`isCaptureKey`** was checked and deliberately NOT moved into
  audio/chip.js even though doing so would have unblocked `chipSource`
  today — its other caller, `ownFolderPath`, is slated for
  model/provenance.js (layer 2, step 9), and layer 2 can never import
  layer 3. Moving it would have traded today's `chipSource` blocker for a
  permanent step-9 deadlock, the same mistake `estimateKey`/`theory/key.js`
  made in steps 4-5. RESOLVED 2026-10-03 (step 9): `isCaptureKey`/
  `ownFolderPath` both landed in `model/provenance.js` exactly as predicted
  here, and `audio/chip.js` (layer 3) can now legally import `isCaptureKey`
  (layer 2) downward. `chipSource` ITSELF still did NOT move, though —
  clearing this blocker surfaced a second, independent one this entry
  never named: `chipSource` → `chipVaultFile` → `chipExt` → `CHIPS[kind]`,
  the SAME `CHIPS`/`logErr` block below. See docs/split-plan.md
  "Deviations (9)".
- **`scheduleClip`/`stretchEnsure`/`stretchEnsureAll`/`audioChaseNow`** (→
  audio/clips.js) stay in app.js: `stretchEnsure`'s only real blocker is
  one `draw()` call at the end of its stretch-worker callback (render,
  step 11) — everything else in it is already pure/moved. This is also
  WHY `scheduleNote`/`previewNote` still can't move (see the corrected
  entry above) and why `offlineWaitForAssets`/`renderSongOffline` still
  can't move to audio/bounce.js (see below). **CORRECTED 2026-10-04 (step
  11): `render/roll.js` landed, but `draw()` itself did NOT move into it —
  PERMANENTLY, per that step's own "hub stays" finding (`drawFull` calls
  `updateTrackMore`/`updateEditButtons`, `ui/`, layer 4, above render's
  layer 3, forever).** `stretchEnsure`'s blocker therefore never clears by
  `draw()` moving — it can only clear if `stretchEnsure`'s own `.then()`
  callback is rewritten to not call `draw()` directly (a logic change, out
  of scope for a verbatim move) or if some other redraw-triggering
  mechanism replaces the direct call. `scheduleClip`/`scheduleNote`/
  `previewNote`/`offlineWaitForAssets`/`renderSongOffline` all inherit this
  same permanent block. See docs/split-plan.md "Deviations (11)".
- `metStart` (→ audio/metronome.js) stays in app.js: it calls
  `ensureAudio`/`resumeAudio` directly, both permanently blocked per the
  existing QUEUED entry above. `metHalt`, its exact mirror, moved clean
  (only `audioSessionType`, already platform/native.js).
- `offlineWaitForAssets`/`renderSongOffline`/`recordRealtimeAudio` (→
  audio/bounce.js) stay in app.js: blocked by `audioEnsureFile`/
  `stretchEnsureAll` (clips.js's own blocked pair), `stop()`/
  `scheduleNote()` (transport/voices, both still blocked), and
  `setInfo`/`stop`/`play` respectively.
- `initCatalog`'s QUEUED retry note (above) is CORRECTED, not cleared:
  landing `albumMetaFor` in audio/chip.js (layer 3) cannot unblock a
  layer-2 `model/catalog.js` import, ever — same shape as `estimateKey`.
  RESOLVED 2026-10-03 (step 9): the fix was not to retry this move but to
  relocate `albumMetaFor` ITSELF, out of audio/chip.js and into
  model/provenance.js (layer 2) — see the "RESOLVED ... initCatalog +
  folderScanAlbums" entry above and docs/split-plan.md "Deviations (9)".

`regen-e2e-footer.mjs --file src/app.js` re-run; check.mjs clean except
the pre-existing `oldBpb` finding (Q6); check-e2e-globals.mjs and
check-controls.mjs clean (26 controls, unchanged). devtools.js gained
`audioChip`/`audioChipStream`/`audioClips`/`audioMetronome`/`audioBounce`
namespace imports; sw.js APP_MODULES gained all five files, SW_VERSION
nr-v13 → nr-v14; index.html's modulepreload list gained all five.
tests/modules.test.mjs's checkSrc fileCount assertion bumped 23 → 28 (a
one-line test edit, same mechanical bump every step since 3 has made).

Verified: night-roll.test.mjs 427 (426 pass + 1 pre-existing env skip —
every "local song: …" SAFETY-regression test passes unchanged, since none
of that code moved a byte), modules 33/33, gestures 21/21, controls 3/3,
pwa 3/3, package 3/3, nsf 20/23 (3 pre-existing vault-only skips),
chip-worker 31/31, bridge 10/10, migrate-rollnotes 9/9, psx-render 7/7,
spc-render 5/5, instruments-export 4/4, sounding 8/8 — all green. `node
tools/split/check.mjs` clean except oldBpb; `node tools/package.mjs --out
/tmp/nr-dist-s8`: 47 runtime modules (unchanged — audio/ adds no
tools/-side runtime module of its own). `npm run test:e2e:smoke` (allowed
once locally): chromium 8/8 passed. NOT pushed: main session still needs
the iPad ear check (a chip song NES + one streamed console song, an
audio-clip song at 0.5×, the metronome, Download audio) before pushing
and building.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 9: src/model/{song,selection,provenance,album-order,versions,jobs}.js, src/import/{hub,capture}.js, src/sync/publish.js (docs/split-plan.md)
This step hit the "named target stays, pure leaves move" pattern harder
than any step before it — of the plan's own headline names for this step
(`loadSong`/`setSong`/`computeSongEnd`, `selEditApply`/`nudgeSelection`,
`saveSongAs`, `publishSong`), only `editableSong` moved; everything else
reaches `draw`/`setInfo`/`buildScoreModel`/`finalizeNotes`/`saveEdits`/UI-
button updates (render step 11, ui/chrome step 14), none yet split.
**CORRECTED 2026-10-04 (step 11): render landed, and this clarifies —
not clears — the block for every layer-2 (`model/`) name in this
paragraph.** `loadSong`/`setSong`/`selEditApply`/etc. are `model/`,
layer 2; `draw`/`buildScoreModel` are now real `render/` exports, layer
3 — a layer-2 module can never import layer 3, so these were never
"blocked until render exists," they are PERMANENTLY blocked by render's
own layer, independent of whether `draw`/`buildScoreModel` themselves
ever move again. What
`render/roll.js` landing actually did was let step 11's OWN entangled
hub (`draw`/`drawFull`/`resize`/`playbackFrame`) surface its own,
separate, equally permanent blocker one layer up (`ui/trackbar.js`'s
`updateTrackMore`, step 14) — see docs/split-plan.md "Deviations (11)".
What
DID move, nine new files: `model/provenance.js` (the whole P1 origin/rule-
table machinery — `isCaptureKey`, `ownFolderPath`, `isComposition`,
`originOf`, `RULES`/`rulesFor`, `canEditMusic`, `bakesTempo`/`bakesMeter`,
`albumTitleFor`, `slugify`, `isUnsaved`, + `albumMetaCache`/`albumMetaFor`
RELOCATED here from audio/chip.js, a step-8 placement correction);
`model/song.js` (`editableSong` + `estimateKey`/`checkKeyVsFile`,
relocated here from the dead-end `theory/key.js` attempt, steps 4-5);
`model/selection.js` (`selEditItems`/`clipboardHas`/`clipSummary` only —
every mutator stayed); `model/album-order.js` (the one fully-clean file,
matches the plan's table exactly); `model/versions.js` (the whole
localStorage version store minus `saveVersion`/`saveDraft` themselves);
`model/jobs.js` (the jobs store's and debug log's pure halves —
`jobsNotify` stays, PERMANENTLY, same shape as `ensureAudio`'s logging
calls in step 7 — `jobsNotify` itself was later misfiled upward to
`ui/sheets.js` once step 14 created it, per this doc's "Module map"
`ui/sheets.js` entry; see the step 2 QUEUED entry below — RESOLVED
2026-10-04, docs/split-phase2-plan.md step 1: `updateJobsBtn` is now a
`hooks.js` port, so `jobsNotify` can move down to `model/jobs.js` legally;
step 2 does the actual move); `import/hub.js` (`importHubLabel` only); `import/
capture.js` (byte-magic format sniffing + pure key/label helpers);
`sync/publish.js` (every GitHub-Contents-API/local-folder write primitive,
the share-link builder, the README generator — 22 names — despite
`publishSong` itself staying blocked). Along the way, relocating
`albumMetaCache`/`albumMetaFor` also retroactively RESOLVED two separate
permanent-looking blocks from earlier steps: `initCatalog` (steps 5/8) and
`folderScanAlbums` (step 6) both landed in `model/catalog.js` this step,
once `albumMetaFor`/`albumTitleFor` were layer 2 instead of layer 3. See
the three RESOLVED entries above (estimateKey/checkKeyVsFile, initCatalog
+ folderScanAlbums, isCaptureKey/chipSource) and docs/split-plan.md
"Deviations (9)" for the full per-cluster accounting, including a real
`tools/split/move.mjs` tooling gap this step hit twice (a same-file
self-import bug when a name being moved was already imported BACK from
the destination file by an earlier invocation — hand-fixed both times,
flagged for whoever next touches move.mjs to add a guard).

`regen-e2e-footer.mjs --file src/app.js` re-run three times; check.mjs
clean except the pre-existing `oldBpb` finding; check-e2e-globals.mjs and
check-controls.mjs clean (26 controls, unchanged). devtools.js gained
`modelSong`/`modelSelection`/`modelProvenance`/`modelAlbumOrder`/
`modelVersions`/`modelJobs`/`importHub`/`importCapture`/`syncPublish`
namespace imports; sw.js APP_MODULES gained all nine files, SW_VERSION
nr-v14 → nr-v15; index.html's modulepreload list gained all nine.
tests/modules.test.mjs's checkSrc fileCount assertion bumped 28 → 37.

Verified: night-roll.test.mjs 427 (426 pass + 1 pre-existing env skip —
every "local song: …" SAFETY-regression test passes unchanged, since none
of that code moved a byte), modules 33/33, gestures 21/21, controls 3/3,
pwa 3/3, package 3/3, nsf 20/23 (3 pre-existing vault-only skips),
chip-worker 31/31, bridge 10/10, migrate-rollnotes 9/9, import-set 5/5,
album-order 8/8, psx-render 6/6, spc-render 5/5, instruments-export 4/4,
sounding 12/12 — all green. `node tools/split/check.mjs` clean except
oldBpb; `node tools/package.mjs --out /tmp/nr-dist-s9`: 47 runtime modules
(unchanged — model/import/sync add no tools/-side runtime module of their
own). `node tools/dump_notes.mjs` re-verified byte-identical against a
scratch copy of albums/starters/fur-elise.mid; `tools/at.mjs` re-verified
against the same song. `npm run test:e2e:smoke` run twice (mid-step and
after the estimateKey/initCatalog follow-up): chromium 8/8 both times.
NOT pushed: main session still needs the browser checks this step's own
plan entry asks for — Save As on a scratch local song, the Versions
sheet, an NSF import into a scratch composition (never
albums/compositions/), and a publish to a scratch path — before pushing
and building.

## DONE 2026-10-03 13:55 — Quantize off the toolbar (Josh, Terminal #71: "takes up too much room … never used it"): #quantbtn stays in the markup hidden (Edit ▾ → Quantize… clicks it; Q key unchanged)

## DONE 2026-10-03 14:10 — Lasso next to Select (Josh, Terminal #73): placeLassoBtn() moves #lassobtn before #modeseg when the edit row shows, back to the footer on read-only songs

## DONE 2026-10-03 16:20 — Publish on a no-folder song names it first (publishUnsavedSong → saveSongAs → publishOpenComposition; .mid + annotations), Publish sheet says so up front. Was: breadcrumb still says "Local › Not saved yet › lotion" after Publish
Josh published lotion and the breadcrumb did not change. Cause (src/app.js songWhereLabel/updateSongBtn ~L9471): "Local" shows whenever a ff1roll-draft-<path> exists OR the path is not in S.CATALOG; folder "Not saved yet" is the CATALOG group "local" (src/model/catalog.js). Publish apparently neither adds the song to its real album group nor clears/refreshes the draft marker, so the crumb stays stale. Wanted: after a successful Publish, the crumb names where it went (album/folder, Published) and Local/Not saved yet goes away. Needs a real-browser check.

## DONE 2026-10-03 14:40 — File menu on Untitled songs (Josh, Terminal #75): Save Version was hidden for local/ songs (fileMenuSaveLabels used isComposition only) — now shown (isUnsaved too), and it opens the name+folder form; Save As closed instantly because openSaveForm clicked the File button again while the File menu was open (toggled it shut) — now only opens it when closed. Browser: Untitled → Save Version → name+folder → moved to albums/compositions/…, notes identical after reload.

## DONE 2026-10-03 14:35 — stacked top bar split the controls (Josh, Terminal #76: volume under the tracks): only #transport moved up; #timectl (metronome/gear/speed/volume) stayed after the chips. Stacked now keeps #transport+#timectl on the top row (chips order:1 full width), and trackRowNeed counts #timectl. Sweep clean (stack 1050 / unstack 1120, 0 unstable).

## DONE 2026-10-03 14:55 — "Save lost all my annotations" (Josh, Terminal #77, lotion): they were NOT lost (Mac backups after the save hold all 6; a reload shows them) — saveSongAs moved the keys but left the open song resolved under the old key, so the LCD showed the base tempo (120) and no key. saveSongAs now reopens the song from its new draft (openDraftDoc — the reload road). Browser: annotated Untitled at 175 / C locrian → Save Version → still 175 / C locrian, notes intact, crumb updated.

## 2026-10-03 15:10 — CI red on 561a2e9: WebKit (iPad Pro 11, 1194px) stacks the top bar now that the threshold counts #timectl; the stack happened a frame AFTER renderTrackbar (observer → rAF), shifting the roll under e2e drags that had just measured. renderTrackbar now calls fitTrackRow() synchronously. Watching CI.

## 2026-10-03 15:25 — 0310e28 reopened the song via openDraftDoc after Save; that replaced S.song under callers still holding it (e2e newComposition → seedChord lost its notes; smoke 4 failures locally). Replaced with an in-place finalizeNotes()+updateSongMeta(); smoke 8/8; browser: 175 / C locrian shown right after Save.

## DONE 2026-10-03 15:45 — ruler selection survives a relaunch (Josh, Terminal #78): rangeSel kept per song in localStorage (ff1roll-range-<key>, a view pref), written from draw() when it changes, restored in setSong, carried by renameLocalKeys

## DONE 2026-10-03 16:00 — opening an annotation no longer raises the iPad keyboard (Josh, Terminal #79): openEditor focuses the text box only for a NEW text note; opening an existing one of any kind blurs instead

## DONE 2026-10-03 16:45 — stretching the cycle while it plays keeps the playhead (Josh, Terminal #81): the rangeEdge drag end restarts playback from where the playhead is when it is still inside the new span (from the new top only otherwise)

## DONE 2026-10-03 17:05 — cycle stretch really keeps the playhead now (Josh, Terminal #83: b282f3f missed it): play() itself always reset fromSec to the cycle top; new opts.keepPos keeps an in-span position (used by the rangeEdge reschedule only; ▶ unchanged). Test proves both.

## DONE 2026-10-03 17:25 — each song reopens at its own zoom + scroll (Josh, Terminal #84): ff1roll-view-<mode>-<key> (debounced from draw), restored by fitView before it would fit; ruler selection already persisted (10d1640)

## DONE 2026-10-03 17:55 — playhead strip restyled as ruler chrome (Josh, Terminal #85: it looked like a light roll row): ruler panel background, a line above, bar ticks tall / beat ticks short from the bottom

## DONE 2026-10-03 (740feaf) — 32nd note value now drag-snaps to 32nds (moveSnapTicks: the pick is a trigger, as item 12's original spec said; presence still triggers too)
### was: 2026-10-03 Ask: 32nd note value does not drag-snap to 32nds
Josh (lotion, pulse2 bar 40): with the 32nd note value selected he still can only drag/move notes in 16th steps. He expects the 32nd button to make move/drag snap to 32nds (0.125 beat). He wants to nudge a pulse2 echo of pulse1 a 32nd later. Ask wrote the shift by hand via write_notes for now. Please check whether the note-value button should drive the drag snap, and fix if so.

## DONE 2026-10-03 (branch module-split) — `npm test` runs every file now (tools/run-tests.mjs: one file at a time, all of them, then the list of failed files)
### was: `npm test` stops at the first failing file
The script chains files with `&&`, so when the real-rip suites (ps2-real, instruments) fail because /tmp/claude-501/rips was cleared, every later file (gestures, bridge, pwa, modules, controls…) silently never runs locally. Fix: skip real-rip tests when the rips dir is missing (like other *-real suites should), or run each file regardless and fail at the end.

## IN PROGRESS 2026-10-03/04 — AI interaction as its own library (Josh, Terminal #91)
"extract all the code for the AI interaction into its own library so that we
can write other iPad apps and just use this seamlessly … a new repo … pull it
from there". Order: finish the module split first (step 13 = src/ask/), then
lift src/ask/ + tools/claude-bridge.mjs (bridge server, Terminal tab, notes,
status, shots, backups) into a standalone repo that Night Roll consumes as
plain ES modules (no build step). Night Roll-specific context (song/annotation
lines, Learning-mode rules) stays in Night Roll as a plug-in to the library.
Was blocked on Q7 (split order) and Q8 (repo) — both answered; see
docs/ai-library-plan.md for the full design (library layout, host adapter,
what goes where, the 8 ordered steps).

**Step 1 DONE 2026-10-04 (branch module-split):** `Night-Roll-App/claude-bridge@v0.1.0`
(web/sse.js = aiSSE only, plus its tests/README/LICENSE) vendored into
`vendor/ai/` by the new `tools/ai-sync.mjs` (`--ref`/`--repo`, `--from` for
the dev loop, `--check` wired into `npm test` via tests/modules.test.mjs);
`src/ask/backend.js`'s `aiSSE` now imports from `vendor/ai/web/sse.js`
(re-exported — every existing importer, and the vm harness's bare-name
`aiSSE`, unaffected); `sw.js` (`AI_LIB`/`AI_MODULES`/`CACHE`), index.html's
modulepreload, `tools/package.mjs` (reachability guard + never-ships-
vendor/ai/bridge/**), and `tools/split/check.mjs` (rules 1-3/6/7 now also
run over `vendor/ai/web`) all wired per the plan's §1. NIGHT-ROLL.md gained
an "AI library (vendor/ai)" section. Steps 2-7 (bridge server, backends,
store/ctx-cache/bridge-client/attach, the client loop, the window, the
library's own markup) remain queued — see docs/ai-library-plan.md §4.
NOT pushed from this worktree: browser-verify (offline + the iPad package)
is step 1's own stated verify line, still owed before this merges/ships.

**Step 2 DONE 2026-10-04 (branch module-split, worktree agent-a20925efe82cb8d31):**
the Mac bridge server itself moved to `Night-Roll-App/claude-bridge@v0.2.0`
(library commit 900292b) as `bridge/server.mjs` — `startBridge(opts,
profile)` + `main(argv, profile)`, today's logic carried over verbatim
except every Night Roll-specific value (system prompts incl. the
Learning-mode convention, the `.night-roll-bridge` state-dir name, the
`/shapes` mount, the startup banner) threaded through a `profile` object;
`--repo` is now required, with no default of the library's own.
`tests/bridge.test.mjs` moved to the library against a neutral test
profile; its `tests/lint.test.mjs` (app-vocabulary ban) now also covers
`bridge/`. `bridge/launchd/` is a generic `--entry`/`--label` installer.
Night Roll: `node tools/ai-sync.mjs --ref v0.2.0` vendored
`vendor/ai/bridge/` (package.mjs's never-ships-bridge guard, from step 1,
reverified clean); `tools/ai-profile.mjs` holds every moved string,
verbatim; `tools/claude-bridge.mjs` is now a 4-line shim
(`main(process.argv, profile)`) — its path, every flag, `npm run bridge`,
and the launchd plist all keep working unchanged; `tools/launchd/install.sh`
likewise shims to the library's installer (log file now
`~/Library/Logs/com.nightroll.bridge.log`, named after the launchd label
rather than hand-picked — the only externally-visible behavior change).
Night Roll's own `tests/bridge.test.mjs` is now the shim test (`/health`,
`/v1/models`, `--repo`'s default, `/shapes`, the Learning-mode text in the
system prompt) — `tests/ai.test.mjs` unchanged throughout. `npm test`
green (only the pre-existing ps2-real/instruments local-rip gaps fail);
`npm run test:e2e:smoke` green; `node tools/split/check.mjs` clean except
the known pre-existing `oldBpb`. NOT pushed from this worktree, and NOT
merged into the running bridge (launchd `com.nightroll.bridge` on the main
checkout, branch `main`, untouched) — the terminal session applies this
after Josh's merge: `node tools/ai-sync.mjs --ref v0.2.0` (already run
here; re-run after merge if needed) then `launchctl kickstart -k
gui/$UID/com.nightroll.bridge`. Steps 3-7 (backends, store/ctx-cache/
bridge-client/attach, the client loop, the window, the library's own
markup) remain queued — docs/ai-library-plan.md §4.

**Steps 3–6 DONE 2026-10-04 (Fable, worktree agent-afc27315658904c33, one
Night Roll commit per step; plan docs/plans/2026-10-04-ai-library-3-7.md):**
library `v0.3.0` (web/backends.js), `v0.4.0` (store, ctx-cache,
bridge-client, attach), `v0.5.0` (client.js — the loop), `v0.6.0`
(window.js, adopt mode) — ALL LOCAL TAGS, unpushed: the main session pushes
them (`cd ../claude-bridge && git push origin main --tags`) BEFORE merging
the Night Roll branch, since vendor/ai/VERSION names them. Night Roll:
`src/ask/host.js`'s `askHost()` is the one adapter (settings, today's exact
storage keys, the Learning law via `systemPrompt`/`context`/`buildMessages`,
tools, wording); every `src/ask/*` bare name is a delegate; tests/ai.test.mjs
and all Learning cases unchanged. NEW GUARD: tests/ask-storage.test.mjs +
tests/fixtures/ask-storage-2026-10-04.json (no lost chats: every stored shape
under the real key names reads back identically). One deliberate behaviour
change (step 4): eviction over the chat-storage cap no longer deletes the
`-seen`/`-sentctx`/`-epoch` cursors (they share the `ff1roll-ask-` prefix
and used to go with the clean chats). Step 7 deferred — written up in
docs/ai-library-plan.md §4. Owed by hand after merge (main session): the AI
window chat, a ⌨ Terminal-tab send, an attachment, and chat history still
present after a reload — in the real browser and one iPad build (memory:
ipad-bundle-differs-from-web — the 9 vendor/ai/web files must be in the
package; tools/package.mjs guards reachability). Steps 3–6 never touched
`bridge/`, so no bridge restart is needed for them.

## OVERNIGHT PLAN 2026-10-03 (Josh, Terminal #97/#99/#100) — all on branch module-split, Josh tests in the morning
1. Split steps 9–15 (builders, one step at a time, merged here).
2. AI library: new private repo Night-Roll-App/claude-bridge (name/visibility Josh's, Q8) holding ALL AI support (bridge server, in-browser/cloud models, Ollama, LM Studio, the AI window); Night Roll imports it (plain ES modules, no build step).
3. AI integration tests (tests/ai.test.mjs): fake bridge/Ollama/LM Studio servers, assert the real request AND the reply landing in the app — being written now.
4. ✅ npm test runs every file (tools/run-tests.mjs).
5. ✅ 2026-10-04 "✦ Annotate this song…" (QUEUED IDEA 2026-09-27): built after the library — Normal mode ONLY (Learning mode never gets AI-written analysis — CLAUDE.md), on-demand per tap, annotations tagged `ai`, clearable in one go. See its DONE entry above and NIGHT-ROLL.md.
Morning: one iPad build of the branch + one checklist; merge to main only after Josh says so.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-03 — module split step 10: src/gen/{drummer,bassist,analysis}.js (docs/split-plan.md)
Sparsest "headline moved" ratio of any step so far: of the plan's own named
targets (`drGenerate`, `bsInferTimeline`/`bsGenerate`, "Analyze layer compute
and adopt"), only `bsInferTimeline` moved, and even that needed two unlisted,
zero-blocker relocations first (the real content of this step): `tonicPcOfName`/
`modeOfName` → `theory/key.js` (pure key-name parsers, inverse of `keyNameFor`),
`keyNameAt`/`sfDeclaredAt`/`sfDeclaredAtRaw`/`sfShownAt`/`sfAt` → `model/song.js`
(the declared/shown key+scale-factor family, next to `estimateKey`). Both were
genuinely blocker-free (unlike every "permanent" UI/render blocker steps 6-9
found) — nobody had moved them yet, so this step did. `gen/drummer.js` ←
`drumRng`/`DR_TOMS`/`fnv1a32`/`DR_FILLS`/`sectionLane`/`drBoundaries`/
`drNormParts`/`drBassTrack`/`drBackbeats`/`fmtBarBeat` (pure fill/skeleton
math only — `drGenerate`/`drKitCountT` stay, blocked by `setInfo`/`saveEdits`/
`computeSongEnd`/`draw`/`drPartsGet`). `gen/bassist.js` ← `bsChordTone`/
`bsInferTimeline`/`bsChordTimeline`/`chordAt`/`nextChange` (`bsGenerate`/
`applyTake` stay, blocked by `setInfo`/`saveEdits`/`computeSongEnd`/`draw`).
`gen/analysis.js` ← `harmonyTrackIndices`/`computeAnalysisLayer`
(`scheduleAnalysisRecompute`/`drawAnalysisLayer`/`adoptChordBand`/
`adoptAllChords`/`adoptKeyRegion`/`openAnalyzeSheet` stay — `drawAnalysisLayer`
specifically because it's render/canvas code, not compute, despite sharing
the banner). Corrects the step-9-era QUEUED note that assumed landing this
file would unblock `model/edits.js`'s `saveEdits` via `scheduleAnalysisRecompute`
— it doesn't; see the corrected note above.

Two real `move.mjs` findings this step: the known same-file self-import bug
(now THREE occurrences across two steps — see the dedicated entry below) and
a NEW failure mode, a two-statement line join (`computeSongEnd = prof(...)`
joined onto `function annoSnapshot() {`, with the former's trailing comment
silently clobbered) — the exact same shape as step 9's own fix commit
(4316dc7a, "Split the line the step-9 move joined"), now a confirmed repeat,
not a one-off. Both hand-fixed (import-line deletion; line split with the
comment restored verbatim). `regen-e2e-footer.mjs` re-run once; check.mjs
clean except oldBpb; check-e2e-globals.mjs/check-controls.mjs clean (26
controls, unchanged). devtools.js gained `genDrummer`/`genBassist`/
`genAnalysis`; sw.js APP_MODULES gained all three, SW_VERSION nr-v15 → nr-v16;
index.html's modulepreload list gained all three. tests/modules.test.mjs's
fileCount bumped 37 → 40.

Verified: night-roll.test.mjs 428 (427 pass + 1 pre-existing env skip — the
six existing "P6 Analyze layer" tests, including the Learning-mode spy test
and the notes.txt/askContext byte-identity test, already satisfied this
step's "Analyze is Normal-mode only, nothing leaks into Learning" verify
line, so no test was added), modules 33/33, gestures 21/21, controls 3/3,
pwa 3/3, package 3/3, nsf 20/23 (3 pre-existing vault-only skips), chip-worker
31/31, bridge 10/10, migrate-rollnotes 9/9, import-set 5/5, album-order 8/8,
psx-render 6/6, spc-render 5/5, instruments-export 4/4, sounding 12/12 — all
green. `node tools/split/check.mjs` clean except oldBpb; `node
tools/package.mjs --out /tmp/nr-dist-s10`: 47 runtime modules (unchanged).
`node tools/dump_notes.mjs` re-verified byte-identical against scratch copies
of all four albums/starters/ songs (never albums/compositions/); `tools/at.mjs`
re-verified against fur-elise.mid. `npm run test:e2e:smoke` run once: chromium
8/8. NOT pushed: this is a pure refactor with no user-facing change, but the
main session should still browser-verify (open a song, generate a drum/bass
take, toggle Analyze in Normal mode) before pushing and building, per the
plan's own checklist.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split step 11: src/render/{roll,tracks,score,instrument,cof,compare}.js (docs/split-plan.md)
This step found the single sharpest "hub stays" case the whole split has
hit: `resize`/`draw`/`drawFull`/`playbackFrame`/`updateCanvasA11y` — the
plan's own named headlines for render — did NOT move, and PERMANENTLY
(`resize`/`drawFull` call `updateTrackMore`/`updateEditButtons`,
`ui/trackbar.js`/`ui/note-editor.js`, step 14, layer 4, strictly above
render's own layer 3, forever; `updateCanvasA11y` independently calls
`songTitleOf` → `impDisplayTitle`, `import/capture.js`, layer 4). This
task's own instructions anticipated exactly this ("`draw()` is the hub…
leave it in app.js and say so").

Six `move.mjs --names` invocations over src/app.js, in dependency order
(roll.js first — every other render file needs its `css`/`ctx`/
`trackColor`/`curTick`/etc. — then tracks/score/instrument/cof/compare):
`render/roll.js` (60 names — the kit-lane row math, the farthest-point
auto-track-color algorithm, the view/range-selection persistence trio,
`drawRuler`/`drawLasso`/the playhead-strip family, the lasso-annotation
predicates, `drawAnalysisLayer`, `fallActive`); `render/tracks.js` (13
names — Tracks view's own geometry + `drawTracks`, fully clean, matching
the plan's table exactly); `render/score.js` (18 names — `buildScoreModel`/
`drawScore`/`renderMeasure`/`scoreTickToX`/etc.; note entry/erase/tap
stayed, blocked by `saveEdits`/`draw`/`renderTrackbar`); `render/
instrument.js` (21 names — `drawInst`/`drawPiano`/`drawGuitar`/`drawFall`
+ their geometry; hit-test/recording/MIDI stayed, input/record territory
step 12); `render/cof.js` (8 names — the wheel's drawing only; its drag
interaction stayed, step 12); `render/compare.js` (3 names — `drawCompare`/
`cmpDiff`/`cmpTrackKey`; the compare-mode UI/fetch/swap functions stayed,
blocked by `setInfo`/`readData`/`draw()`).

A same-layer forward-reference cycle between `roll.js` and `score.js` (and
a smaller one with `tracks.js`) — the step-5 `rollnotes.js`/`grid.js`
shape repeated at layer 3 — needed the same fix: move roll.js first, then
hand-correct its two temporary `"../app.js"` imports (`scoreTickToX`,
`drawAudioStrip`) to `"./score.js"`/`"./tracks.js"` once those files
existed; confirmed clean by `check.mjs` rule 5 immediately after. See the
two move.mjs-bug entries below for the `?perf=1` profiler-wrap casualties
this step's ten moved profiled functions produced (a new variant, not
either previously-documented slip).

`regen-e2e-footer.mjs --file src/app.js` re-run once (cleared 98 stale
rule-2 violations in one pass); `check.mjs` clean except the pre-existing
`oldBpb` finding; `check-e2e-globals.mjs`/`check-controls.mjs` clean (26
controls, unchanged). `devtools.js` gained `renderRoll`/`renderTracks`/
`renderScore`/`renderInstrument`/`renderCof`/`renderCompare` namespace
imports. `sw.js` `APP_MODULES` gained all six files, `SW_VERSION` bumped
`nr-v16` → `nr-v17`; `index.html`'s modulepreload list gained all six.
`tests/modules.test.mjs`'s `checkSrc` fileCount assertion bumped 40 → 46.
`node tools/package.mjs --out /tmp/nr-dist-s11`: 47 runtime modules
(unchanged — no `tools/`-side runtime module corresponds to `render/`).
`node tools/dump_notes.mjs` re-verified byte-identical against scratch
copies of all four `albums/starters/` songs (never `albums/compositions/`);
`tools/at.mjs` re-verified against `fur-elise.mid`. Tests, under
`perl -e 'alarm 1200; exec @ARGV' npm test`: night-roll 428 (427 pass + 1
pre-existing vault-only skip — every "local song: …" SAFETY-regression
test and every P6 Analyze-layer test passes unchanged), modules 33/33
(fileCount bumped 40 → 46), controls 3/3, pwa 3/3, package 3/3, nsf 20/23
(3 pre-existing vault-only skips, same gap as every prior step); the only
two failing test FILES were `ps2-real` and `instruments`, both pre-existing
local-rip-fixture gaps unrelated to this step (no moved name is referenced
by `tools/ps2/*.mjs` or either test file). `npm run test:e2e:smoke`:
chromium 8/8. **`node tools/split/verbatim.mjs HEAD` does NOT print a
clean ✔ — one known, hand-verified exception**: `AUDIO_STRIP_H` (one
`lost`/two `extra`) because its original app.js line combined it with the
unrelated boot-time `S.RULER_W = RULER_W_ROLL;` statement on one physical
source line; moving the constant away necessarily splits that line across
two files, which a line-granular text differ can never represent as a
non-loss no matter how it's phrased (tried: init-wrapping the assignment,
combining both on one line in the destination — illegal, rule 3 —
duplicating the value under a second name — illegal, rule 6). Verified by
hand, token for token, that nothing was lost: both halves reappear exactly
once, in app.js and `render/roll.js` respectively. See docs/split-plan.md
"Deviations (11)" for the full reasoning — flagged there as a fourth,
distinct `move.mjs`/`verbatim.mjs` tooling-limitation class, the one with
no available hand-fix. The main session should decide whether this
exception is acceptable as documented or whether to revert just this one
constant's move (which would also require reverting `drawAudioStrip`/
`drawRuler`'s placement, undoing real architecture, not just cosmetics).
NOT pushed: the main session should browser-screenshot roll,
tracks, score, instrument, circle of fifths and compare at desktop and
phone width, compared to before the step, per the plan's own verify line,
before pushing and building. See docs/split-plan.md "Deviations (11)" and
NIGHT-ROLL.md's six new `render/*` entries.

## RESOLVED 2026-10-04 (split phase 2 step 0, tooling) — tools/split/move.mjs: a same-file self-import guard is overdue (three occurrences across two steps)
`move.mjs` resolves a moved node's free identifier against the `--from`
file's OWN existing imports before checking whether the name is already a
LOCAL declaration in `--to`, so when `--from` already imports a name FROM
the very file now receiving new code, the mover emits a bogus
self-referencing import line inside `--to` (a parse error, caught
immediately by check.mjs, never silent). Step 9 hit this twice
(`albumMetaCache`/`albumMetaFor` into `model/provenance.js`;
`titleCaseSlug`/`folderScanAlbums` into `model/catalog.js`). Step 10 hit it
twice more (`MODE_OFFSET` inside `theory/key.js`, moving `modeOfName`;
`estimateKey` inside `model/song.js`, moving `sfShownAt`). All four were
one-line hand-fixes (delete the bogus import). Fix: before emitting a
back-import for a free identifier, check whether the resolved specifier
equals `--to` itself (or, more generally, whether the name is already a
local declaration in `--to`) and skip emitting it in that case.

**Fixed**: `planMove` now checks `toDeclaredNames` (every name already
declared in `--to`) BEFORE falling through to `--from`'s own imports, and
separately drops any import whose resolved specifier would equal `--to`
itself, as a defensive backstop. Reproduced the exact `MODE_OFFSET`
self-import from steps 8-10 as a unit test first (confirmed it failed on
the old code), then fixed it. Test: "move.mjs (a): never emits an import of
a file into itself" (tests/modules.test.mjs).

## RESOLVED 2026-10-04 (split phase 2 step 0, tooling) — tools/split/move.mjs: a second line-joining bug (two statements landing on one line after a deletion)
Step 9's fix commit (4316dc7a, "Split the line the step-9 move joined")
fixed one instance (`saveDraft = prof(...)` joined onto
`function saveVersion(quiet) {`) by hand, without a tooling fix. Step 10 hit
the identical shape again (`computeSongEnd = prof(...)` joined onto
`function annoSnapshot() {`, with the first statement's own trailing comment
silently replaced by the second statement's leading comment) — two
occurrences now, confirmed repeatable, not a one-off either. Fix: when
`move.mjs` deletes a contiguous run of top-level nodes, always leave (or
insert) a newline between whatever statement remains immediately before the
deleted run and whatever statement remains immediately after it, so two
surviving statements are never left sharing one line. Until fixed, every
future move must keep checking `git diff` for this pattern by hand (this
task's own instruction already does).

**UPDATE 2026-10-04 (step 11): a closely related but distinct variant,
hit ten times in one step** — every `?perf=1`-profiled function this step
moved (`drawRangeTints`, `drawLasso`, `drawRuler`, `drawTracks`,
`buildScoreModel`, `drawScore`, `drawInst`, `drawPiano`, `drawGuitar`,
`drawFall`) left its own `X = prof("X", X); // comment` statement behind
in app.js (it has no declared name, so `--names` never selects it) —
illegal the moment `X` became an import (`check.mjs` rule 2). In most
cases `scope.mjs`'s `leadingComments` (the backward comment-walk that
decides a selected node's "leading comment" span) swallowed the
statement's own TRAILING comment into the NEXT selected node's leading
comment — it only checks for whitespace between a comment and the next
node's start, not for a non-comment statement sitting in between — so the
comment silently relocated into the WRONG file while the `X = prof(...)`
code itself vanished from both files with no diagnostic. Two of the ten
(`drawRuler`'s, `drawPiano`'s) left no trace anywhere, comment included —
both sat squeezed between two selected cuts with no surviving node on
either side for the comment to attach to. All ten were hand-reconstructed
in the new files, verified against `grep -c "= prof(" src/*.js
src/render/*.js` (26 before this step, 26 after, same count, none
duplicated) rather than against the diff, which shows nothing for a
statement no tool ever "moved." A full tooling fix needs both bugs
together: the line-joining fix above, PLUS teaching `leadingComments` (or
`move.mjs`'s selection/cut logic) that a trailing same-line comment belongs
to the statement that precedes it, not to whatever node happens to come
next whitespace-only. Three documented bug classes now (self-import,
line-joining, trailing-comment-misattachment) — worth a combined
`move.mjs`/`scope.mjs` fix pass before step 12 if tooling work is ever
budgeted for.

**UPDATE 2026-10-04 (step 12): a fourth variant, found on an attempted
move that was then reverted — a synthesized `init<Module><N>()` call
left in `--from` has no import.** Attempted on the circle-of-fifths
wheel's drag interaction (`cofAngle`/`cofRelease` + its four top-level
`cofCanvas.addEventListener(...)` calls, wrapped as `initGestures1()`/
`initGestures2()`). When the selected range is a pure non-declaration
top-level statement (no accompanying named declaration in the same
`--names`/`--range` call), `move.mjs` wraps it in `export function
init<Module><N>()` in `--to` and leaves `init<Module><N>();` at the
original spot in `--from` — but the back-import logic only scans
`movedDeclNames` (the declared names of moved DECLARATION nodes) for
names the remaining body still references; a synthesized init name was
never a declared name in the original source, so it's invisible to that
scan and `--from` never gets `import { init<Module><N> } from
"<--to>";`. Silent until `check.mjs` rule 1 flags it ("free identifier is
not a local, an import, or in browser-globals.txt") — caught immediately
(three instances: `initGestures1/2/3`, the third from a separate,
also-reverted keyboard-delegate move), fixed by hand (one import line per
call) as a first attempt. No prior step had hit this because every
earlier non-declaration-statement move happened to leave its init call
either unreferenced elsewhere or co-located with a moved declaration
that itself triggered the normal import path (e.g. step 9's
`initCatalog`, a real pre-existing name, not a synthesized wrapper). Fix:
`move.mjs` should add `init<Module><N>` to `backReferenced` the moment it
decides to wrap a group, independent of whether that name is a "moved
declared name." A related, separate symptom from the same attempted
move: `regen-e2e-footer.mjs`, run once right after the step's two plain
name-based moves (before the cof-wheel attempt existed), generated a
stale `set` accessor for `cofRelease` in its `__nrExpose$` footer, correct
for the file as it then stood but wrong the moment `cofRelease` became an
import — `check.mjs` rule 2 caught it; the fix is procedural (run the
footer generator once, last, after every move.mjs call for the step, not
mid-step), not a tooling change. Both hand-fixes got the attempted move
to pass `check.mjs` cleanly — but a THIRD, unrelated gap then surfaced in
`verbatim.mjs` itself (see the step-12 entry below), with no comparable
hand-fix, and that one is why the cof-wheel move (and a second,
independently-blocker-free keyboard delegate) was reverted rather than
shipped. Five documented bug classes now across `move.mjs`/
`verbatim.mjs` (self-import, line-joining, trailing-comment-
misattachment, missing-init-import, verbatim's-no-tolerance-for-init-
wrapping) — the same combined tooling-fix pass this note has been
accumulating against, now overdue.

**All five, plus the step-14 footer-ordering slip and the step-14
stale-specifier/lost-export gap below, fixed 2026-10-04 (split phase 2
step 0, tooling)**:
- Line-joining + trailing-comment-misattachment: root cause was
  `scope.mjs`'s `leadingComments`, which treated a comment with only
  whitespace before the NEXT node as that node's leading comment even when
  the comment sat on the SAME LINE as unrelated preceding code (a trailing
  comment, not a leading one). Fixed there (one extra line-start check) —
  fixes both the join and the misattachment at the root, for every tool
  that calls it, not just move.mjs's own cut logic.
- Missing-init-import: `move.mjs` now adds the synthesized `init<Module><N>`
  (or `--init <InitName>`, new — see below) name to `--from`'s import list
  unconditionally the moment it decides to wrap a group, not by scanning for
  it among ordinary declared-name back-references.
- `--init <InitName>`: added, so a single synthesized init wrapper can take
  an explicit name instead of the auto-numbered `init<Module><N>` sequence.
- `verbatim.mjs`'s no-tolerance-for-init-wrapping: fixed — it now
  recognizes the `export function <InitName>() {` header and the bare
  `<InitName>();` stub unconditionally (unambiguous by shape), and budgets
  exactly as many tolerated bare `}` lines as there are net new/removed
  headers (never more, so an unrelated unmatched brace is still caught).
  `--hook X,Y` mode added too (docs/split-phase2-plan.md §1 M4.3, ahead of
  step 1 actually needing it).
- Step-14's footer-ordering slip (a reverse `--to src/app.js` move landing
  after the generated e2e footer, which `regen-e2e-footer.mjs` then deleted
  along with the stale footer): `move.mjs`'s `assembleTo()` now splits the
  footer off, inserts new content before it, and reattaches it at the true
  end — every time, not just when a human remembers to check.
- Step-14's stale-specifier/lost-export gap (an import whose specifier
  resolves at a legal layer but the target no longer exports that name):
  promoted into `check.mjs` as rule 9, exactly as that step's own note
  proposed. Checked against the real repo: zero findings (the repo is
  currently clean of this).
- Self-import guard: see the entry immediately above this one.
All reproduced as failing unit tests against the OLD code first, then
fixed, then re-verified clean against the real commits that originally hit
them (`node tools/split/verbatim.mjs 868beff8`/`b92ec10d` still print ✔).
See docs/split-phase2-plan.md step 0's own closing note and
tests/modules.test.mjs's `move.mjs`/`verbatim.` test blocks.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split step 12: src/input/{gestures,record}.js (docs/split-plan.md)
Shipped: the table's own two named leaf functions (`evtPos`/
`posToTickPitch`) plus five more pure hit-test/coordinate helpers found by
reading the surrounding code (`cursorHandleHit`, `cursorHit`, `tickAtX`,
`rulerSnapX`, `armNoteEdit`) — seven names into `input/gestures.js` — and
four pure record/MIDI-status helpers (`recOpenEnded`, `recSnap`,
`recSnapOn`, `midiStatusLine`) into `input/record.js`. Everything else
named in the plan's table description ("pointer/pinch/hold-to-grab,
lasso" for gestures; "MIDI-in/keyboard record, punch-in, take handling"
for record) is a single interlocking cluster — the canvas `pointerdown`/
`pointermove`/`pointerup` drag/pinch/hold-to-grab state machine, `tap`/
`finalizeLasso`/`toggleSel`/`scoreLassoTap`/`scrubTo`/`seekOrMoveCursor`/
`placePencilNote`/`endPointer`/`clearMultiSel`, the ● record button
handler, `recNoteOn`/`recNoteOff`/`recFinish`/`midiMessage`/`initWebMidi`/
`initCoreMidi`, `instTap`'s pointer wiring, and every keyboard-shortcut
`document.addEventListener("keydown", …)` block — and every one of them
calls `setInfo()` and/or `draw()`/`drawFull()` directly or transitively
(through `refreshSelInfo`/`renderTrackbar`/`openVoiceMenu`/`saveVoices`/
`hitNote`/`hitTracksNote`/`hitTracksClip`/`annoSnapshot`/`setAnchorBQ`/
`setEndBQ`/`setInstInfo`/`keyNameShownAt`/`instPlay`/`pushUndo`/
`saveEdits`/`updateSubtitle`), all still bare app.js names (`setInfo`/
`renderTrackbar`/`openVoiceMenu`/etc. are `ui/*`, step 14; `draw` is
render's own PERMANENT block per step 11's Deviations). Per this task's
own instruction ("app.js-only names are a problem only if they'd need
app.js imports: check.mjs decides"), every one of these stays bit-for-bit
in app.js — checked individually, not assumed as a block (the same
discipline step 6's Deviations insisted on): each was read in full and
its specific blocker named, not inferred from its neighbors.

**Attempted, then reverted: the circle-of-fifths wheel's drag interaction
(`cofAngle`/`cofRelease`) and a VoiceOver Enter/Space→`.click()` keyboard
delegate for `role="button"` elements.** Both are genuinely blocker-free
— `cofRelease` calls only `wrapSf`/`drawCof` (`render/cof.js`, already
below `input/`'s layer) and `S`; the keyboard delegate touches only
`document`/`t.click()` — and both moved cleanly through `check.mjs` after
the hand-fixes in the move.mjs-bug entry above. But `node tools/split/
verbatim.mjs HEAD` then reported several `extra` lines with no `lost`
counterpart: the `export function init<Module><N>() {` header, its
closing `}`, and the bare `init<Module><N>();` call that §2.2's own
wrapping mechanism requires for ANY top-level-statement move are new
structural text `verbatim.mjs` has no tolerance for (its tolerance list
is only import lines, `export` keywords, the generated e2e footer, the
devtools namespace list, and comment placement) — nothing was actually
lost, but this task's instruction is to amend until `verbatim.mjs HEAD`
prints a clean ✔, and the one exception shape it names (a single original
line combining two unrelated statements, step 11's `AUDIO_STRIP_H`)
doesn't cover this either. No prior step had hit it because no prior
step's move ever isolated a pure top-level side-effect statement by
itself (every earlier one was co-selected with a named declaration).
Rather than ship an undocumented new verbatim-exception class, both moves
were backed out and left in app.js. Real, on-topic, zero-blocker finds
for whichever step next budgets a `move.mjs`/`verbatim.mjs` tooling pass
(teach `verbatim.mjs` to tolerate the §2.2 init-wrap boilerplate the same
way it already tolerates generated imports/footers) — not acted on this
step.

`regen-e2e-footer.mjs --file src/app.js` re-run after the final file
state (the two shipped moves only); re-running after every move.mjs
invocation in a step, not just once at the end, is the safer habit the
next step should default to, given the stale-footer symptom above.
`check.mjs` clean except the pre-existing `oldBpb` finding;
`check-e2e-globals.mjs`/`check-controls.mjs` clean (26 controls,
unchanged). `devtools.js` gained `inputGestures`/`inputRecord` namespace
imports. `sw.js` `APP_MODULES` gained both files, `SW_VERSION` bumped
`nr-v17` → `nr-v18`; `index.html`'s modulepreload list gained both,
ordered after `render/compare.js` and before `app.js` (layer 4, below
app.js's layer 5). `tests/modules.test.mjs`'s `checkSrc` fileCount
assertion bumped 46 → 48. `node tools/package.mjs --out
/tmp/nr-dist-s12c`: 47 runtime modules (unchanged — no `tools/`-side
runtime module corresponds to `input/`). `node tools/split/verbatim.mjs
HEAD` prints a clean ✔. The sorted `^\w+ = prof\("\w+"` set across src/ is
unchanged (29 entries). Tests, under `perl -e 'alarm
1200; exec @ARGV' npm test`: the only two failing test FILES were
`ps2-real` and `instruments`, both pre-existing local-rip-fixture gaps
unrelated to this step; `gestures.test.mjs` 21/21, `modules.test.mjs`
33/33 (fileCount bumped), `controls.test.mjs` 3/3. `npm run
test:e2e:smoke`: chromium 8/8. None of this step's eleven moved names
were ever profiled. See docs/split-plan.md "Deviations (12)" and
NIGHT-ROLL.md's two new `input/*` entries.
NOT pushed: the main session should browser-check, on the iPad and
desktop, drawing a note, hold-to-grab, pinch-zoom, a ruler drag, and
strip tap/drag, before pushing and building.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split step 13: src/ask/{backend,tools,context,bridge,shots,sheet}.js (docs/split-plan.md)
Shipped: 172 of the ~192 ask/ai-prefixed names (plus `parsePitch`/
`b64Bytes`/`notesTxtForDoc`/`TERM_MODELS`) moved verbatim across six new
files — `ask/backend.js` (20: `aiUrl`/providers/WebLLM, all library-bound
per docs/ai-library-plan.md §3), `ask/context.js` (42: the system prompt,
every context-line builder, the sent/epoch cache, plus a relocated
`songTitleOf`/`songWhereLabel` — see below), `ask/tools.js` (19: the
`ASK_TOOLS` schema + pure annotation/write-notes/bars field helpers),
`ask/bridge.js` (55: seen-cursors, chat store/log, session/job
bookkeeping, inbox/status polling), `ask/sheet.js` (20: the chat sheet's
DOM + draft persistence), `ask/shots.js` (16: the screenshot list). Full
per-file name lists and the "did NOT move, and why" accounting are in
NIGHT-ROLL.md's Module map, not restated here. **None of the six files'
own headline orchestrators moved** — `askContext`, `askRunTool` and
every write-tool body, `askRun`/`askSend`/`askResume`, `openAsk`/
`askBtnTap`, every `deploy*` function except the three logging-free ones
— all still bare in app.js, blocked by `setInfo`/`draw`/`logDebug`/
`appConfirm`/`updateSongBtn`/`finalizeNotes`/`saveEdits`/`saveDraft`/
`publishSong`/`insertTime`/`deleteTime`/`applyTake`/`closeDropUp`/
`micStop`/`keyLabelState` — all `ui/*` (step 14) or permanently blocked
(`draw`, step 11's finding) or shared code with no home of its own yet.

**`songTitleOf`/`songWhereLabel` relocated into `ask/context.js`,
unlisted by the plan's table, after `model/song.js` (the thematically
obvious home, where `estimateKey` already lives) turned out to be
flatly illegal**: `songTitleOf` calls `impDisplayTitle`
(`import/capture.js`, layer 4), and `model/song.js` is layer 2 — layer 2
can never import layer 4, confirmed by `check.mjs` the moment it was
tried (`rule 5: model/song.js (layer 2) imports "../import/capture.js"
(layer 4)`). Reverted, re-run with `--to src/ask/context.js` (layer 4,
same layer as `import/capture.js`) instead — zero rule-5 findings. The
~30 non-ask callers left in app.js now import it back downward, legal
regardless of host file. See docs/split-plan.md "Deviations (13)" for
the full reasoning, including why `keyLabelState`/`closeDropUp`/
`micStop` (the other three app.js-shared blockers this step hit) were
NOT given the same treatment — each still has a genuine non-ask caller
with no `ui/*` home of its own yet, so relocating them would be the
"speculative widening" step 0a's Deviations warned against; `songTitleOf`
only got the exception because `model/` was ruled out BY THE LAYER TABLE
ITSELF, not by taste.

One `move.mjs` same-file self-import slip hit (the known class from steps
8-10): moving `askReadBars` into `tools.js` resolved its `songTitleOf`
reference via app.js's own already-rewritten import (pointing at
`ask/context.js`) instead of recognizing it as a local declaration of
that same destination file — produced a self-import inside
`ask/context.js`, caught immediately by `check.mjs`'s parse error, fixed
by deleting the one bogus line.

`regen-e2e-footer.mjs --file src/app.js` run once, after all seven
`move.mjs` invocations and both hand-fix passes (the self-import above,
plus the same-layer `bridge.js`/`sheet.js` cycle's one stale `../app.js`
specifier) — not mid-step, per step 12's own procedural finding.
`check.mjs`/`check-controls.mjs`/`check-e2e-globals.mjs` all clean except
the pre-existing `oldBpb` finding. `node tools/split/verbatim.mjs HEAD`
prints a clean ✔. `tests/ai.test.mjs` (7/7) and `tests/bridge.test.mjs`
(10/10) — this step's own oracles — both green, standalone and inside
`npm test` (427/427 on night-roll, the only other failures being the
pre-existing `ps2-real`/`instruments` local-rip gap). `npm run
test:e2e:smoke`: chromium 8/8.

NOT pushed: the main session should browser-check, on the iPad, sending
one Ask message, attaching a screenshot, and confirming the "Now:"
status line still updates — the plan's own verify line for this step —
before pushing and building. docs/ai-library-plan.md §3 gained a short
note on exactly which of its library-bound functions actually landed in
`ask/backend.js` vs stayed in app.js (`aiHostOk`), since extraction
(the plan's step 1) is the next task to pick this up.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split step 14: src/ui/{chrome,trackbar,mixer,voice-menu,notes,note-editor,sheets,wm}.js (docs/split-plan.md) — CORRECTS the step-11 "draw() is PERMANENT" finding and several "ui/*, step 14" placeholders above
app.js 17216 → 14744 lines. Full per-file name lists and the "did NOT
move, and why" accounting are in NIGHT-ROLL.md's Module map (each of the
eight files got its own entry plus a `finalizeNotes` correction entry);
not restated in full here.

**Headline finding, re-answering this task's own question ("decide
whether `draw`/`resize`/`drawFull`/`playbackFrame`/`updateCanvasA11y`
belong in a layer-4/5 home now that `ui/` exists"): they do, and step
11's "PERMANENT" framing above (and NIGHT-ROLL.md's `render/roll.js`
entry) is corrected, not merely cleared.** The permanence was real
against `render/roll.js` (layer 3 — `updateTrackMore`/`updateEditButtons`
are layer 4, upward, forever) but was never checked against `ui/chrome.js`
(layer 4, the SAME layer — cycles inside layers 3–5 are legal, §2.3) until
this step, because `ui/chrome.js` didn't exist yet. Grepped every
already-moved file across every layer for a call to any of the five:
zero hits below layer 4. `move.mjs --from src/app.js --to
src/ui/chrome.js --names resize,draw,playbackFrame,updateCanvasA11y,
drawFull` went through clean. This in turn unblocked `setInfo`/`logErr`/
`logDebug`/`updateSongBtn`/`updateSyncBtn`/`updateJobsBtn`/`appConfirm`/
`micStop`/`keyLabelState`/`closeDropUp`/`clampView`/`pushUndo`
(→ `model/edits.js`)/`addTrackUndoable`(→ `model/edits.js`)/`saveDraft`/
`computeSongEnd`/`refreshSelInfo`/`renderOctBtn`/`reflectSelVel` —
everything the "ui/*, step 14" placeholders above this entry were
waiting on. **`renderTrackbar`/`trackToggle` (→ `ui/trackbar.js`) and the
whole `renderMixer`/`mixerStripEl`/`mixerStripDragize`/`openMixer`/
`closeMixer`/`toggleMixer` cluster (→ `ui/mixer.js`) were ALSO tried one
hop further, passed a `move.mjs --dry-run` AND `check.mjs` clean — and
were reverted anyway, once `npm test`'s real module linking (which
`check.mjs` cannot do — see below) showed both still need `saveTrackDir`.
This is the step's SECOND real false step, not its first win.**

**What this does NOT clear, checked directly rather than assumed:**
- `saveTrackDir` (→ `finalizeNotes`) still blocks `ui/trackbar.js`'s
  `renderTrackbar` and `ui/mixer.js`'s whole cluster — both tried, both
  reverted, both stay bare in app.js. `openVoiceMenu` (→ `buildVoiceMenu`
  → `ensureAudio`/`resumeAudio`/`openMaster`) still blocks
  `ui/trackbar.js` too, same reason.
- **A new, `check.mjs`-shaped blind spot, not a `move.mjs` bug: `check.mjs`
  verifies a name resolves to SOME import at a legal layer, never that the
  import's SPECIFIER still exports that name.** `saveDraft` round-tripped
  through `model/versions.js` before landing in `ui/chrome.js`; three
  OTHER files' `import { saveDraft } from "../model/versions.js"` lines
  (ui/sheets.js, ui/mixer.js, app.js itself) were never updated to the new
  specifier, and `check.mjs` reported nothing — `model/versions.js` is a
  real, legal, layer-≤4 source to import FROM, it just doesn't export that
  name any more. Only `npm test` caught it (`SyntaxError: The requested
  module '../model/versions.js' does not provide an export named
  'saveDraft'`). A standalone script (not promoted into tools/split/, out
  of this task's scope) that walks every import and confirms the target
  file exports the name found exactly these three and nothing else — worth
  a `check.mjs` rule 9 for whoever next touches the checker.
- **A related, one-step-deeper variant of that same gap: rejoining two
  statements onto one physical line (the standard fix for a `verbatim.mjs`
  joined-line finding) can silently drop a relocated name's OWN `export`
  keyword, when the line's only `export` belonged to the OTHER statement.**
  `pubCheck`/`pubCompareDraft` shared one app.js line (nothing in app.js
  is individually `export`ed, so only the LEADING "export" convention
  move.mjs adds applied — to `pubCheck`, not to `pubCompareDraft`, which
  followed it on the same line). Rejoining them in `ui/sheets.js` to
  satisfy `verbatim.mjs` left `pubCompareDraft` un-exported; `check.mjs`
  has no rule that would catch this (it never requires a name to be
  exported), and `verbatim.mjs`'s own normalized-text comparison doesn't
  either. Caught by `npm test` (`ai.test.mjs`, a `SyntaxError` three tests
  in: "does not provide an export named 'pubCompareDraft'"). Fixed by
  splitting them back onto two independently-`export`ed lines — which in
  turn makes this, and `idbDraftPut`/`commitImports` (an unrelated pair,
  same app.js-joined-line shape, where `idbDraftPut` moved to
  `ui/sheets.js` and `commitImports` stayed in app.js, with no way to
  rejoin them across files), two ACCEPTED, hand-verified
  `verbatim.mjs` exceptions in the final commit — the same class step
  11's `AUDIO_STRIP_H` already established, just two more instances of
  it. `node tools/split/verbatim.mjs HEAD` on the shipped commit reports
  exactly these two `lost`/`extra` pairs and nothing else.
- `openVoiceMenu`/`buildVoiceMenu`/`buildGameVoicePicker`/
  `buildSf2VoicePicker`/`saveVoices`/`renderSf2Nav`/`sf2AuditionPreset`/
  `renderGameInstNav`/`instAudition` — `ui/voice-menu.js`'s whole named
  content except the six pure label leaves — stay in app.js, permanently:
  `sf2AuditionPreset`/`instAudition` call `ensureAudio`/`resumeAudio`/
  `openMaster`/`instPlayer` directly (audition-on-open), the identical
  `audio/engine.js` permanent wall as `play` (next bullet) and as this
  thread's own line 5527 entry above already found for `ensureAudio`
  itself.
- **`play`/`stop`/the whole play-gate/album cluster (line 5499 above):
  now CONFIRMED permanent, not merely "needs steps 11 AND 14."** Both
  landed; `play` is still blocked, independently, by `ensureAudio`/
  `resumeAudio`/`openMaster`/`scheduleNote` — `ui/chrome.js` existing
  changes nothing for it. `updateChipBtn`/`playGateKick`/`playGateTick`/
  `playGateActive`/`chipRenderAuto`/`CHIPS`/`chipExt`/`chipVaultFile`/
  `chipSource`/`psfInflater`/`sonySeqCapture` were all tried in
  `ui/chrome.js` too (genuinely clean of `draw`/`setInfo`) and reverted
  for the same `ensureAudio` reason, one hop removed.
- **`finalizeNotes` (model/rollnotes.js's own central resolver) — tried,
  found blocked a SECOND, independent way, and reverted; this is the
  step's one real false step, not a near-miss.** A first scan said it was
  clean once `renderTrackbar`/`computeSongEnd` resolved; the real move
  surfaced that it ALSO calls `sfPreloadForSong`/`gamePreloadForSong`/
  `updateEditBtnVis` directly, and those reach `playGateKick`/
  `updateChipBtn` — the same chip-transport wall as `play`, above.
  `finalizeNotes` genuinely needs a layer-4 home (its `renderTrackbar()`
  call is real) but no existing `ui/*` file fits "the model's rollnotes
  resolver," and the chip-audio reach-through means even a correctly-filed
  layer-4 home wouldn't clear it. Its ~30 callers (annotation edits, chord/
  progression insert, clip paste/delete, Save As, fork, Ask's write tools,
  the Analyze adopt family) all stay in app.js unaffected. This also closes
  off, by inheritance, `saveTrackDir`/`renameTrack` (both call
  `finalizeNotes`) and — one further hop — `drGenerate`/`bsGenerate`/
  `applyTake`/`saveEdits`/`openDrummer`/`openBassist`/`drBuildControls`/
  `drRefresh`/`bsBuildControls`/`bsRefresh` (`saveEdits` → `
  scheduleAnalysisRecompute` → `finalizeNotes`) — all six drummer/bassist
  sheet functions were tried in `ui/sheets.js`, found blocked this way,
  and reverted together. Their own pure leaves (`drKitCountT`/`bsRange`/
  `drRange`/`segSet`/`drPartsGet`/`drPartsSet`/`drPartsSync`/
  `computeSongEnd`/`dpTick`/`undoTrackAdd`) did not call any of the ten
  and stayed in `ui/sheets.js`.
- `ui/wm.js`: every pure window-layout-math leaf moved; `wmLayoutAll` and
  everything that calls it (`wmCloseWindow`/`wmDockSide`/
  `wmSetSideModeFor`/`wmDockBottomWindow`/`wmFloat`/`wmSideDividerize`/
  `wmLayoutTabs`/`wmLayoutSide`/`wmOpenMenu`/`makeWindow`) stayed —
  `wmLayoutAll` calls `resize()` (now `ui/chrome.js`, same layer, legal)
  but is threaded through so many call sites that this builder left the
  cluster together rather than chase it; genuinely worth a focused re-try
  (NOT closed off the way `ensureAudio`/`finalizeNotes` are), flagged here
  rather than NIGHT-ROLL.md since it's a real TODO, not a settled finding.

**Three queued items above are now corrected by this step's actual
landing, not by the placeholder assumption each made:**
- Line 5405's entry (`platform/sw.js`'s service-worker `else` branch,
  `nativeOpenUrl`/`nativeOpenHook`): `setInfo` is now a real `ui/chrome.js`
  export. `platform/sw.js`'s one `setInfo` statement is a legal downward
  import away from moving (untouched this step — platform/ isn't ui/*'s
  row to claim). `nativeOpenUrl`/`nativeOpenHook` remain blocked
  regardless: `stop()` (permanent, play-gate wall) and `openPickedFiles`
  (blocked by `CHIPS`/`createComposition`, neither this step's business)
  are independent, unresolved reasons.
- Line 5429's entry (`saveEdits`/`loadEdits`/`saveDraft`/`draftWrite`/
  `draftRead`/`localDraftWrite`/`localDraftTracks`/`idbDraftPut` →
  "platform/storage.js... re-check again after step 14"): CORRECTED — none
  of these landed in platform/storage.js. `saveDraft`/`draftRead`/
  `localDraftTracks` landed in `ui/chrome.js`; `draftWrite`/
  `localDraftWrite`/`idbDraftPut` landed in `ui/sheets.js` (its
  `bsBuildControls`/`drBuildControls` siblings needed them, same shape as
  step 13's `songTitleOf`: the thematically obvious lower layer was never
  reachable — `setInfo`/`logErr` are layer 4 — so these went to the
  layer-4 file that actually needed them). `saveEdits`/`loadEdits` did NOT
  move: `saveEdits` is blocked by `finalizeNotes` (above), `loadEdits` was
  not re-checked this step (not named by anything that moved).
- Line 5840's entry (step 11's render-hub "PERMANENT" framing): corrected
  in full above and in NIGHT-ROLL.md's `render/roll.js` entry — read
  "PERMANENT" there as "permanent against `render/roll.js` specifically,"
  not absolutely.

**Tooling: a new, fifth `move.mjs`/`verbatim.mjs`-adjacent slip class,
distinct from the four steps 9–12 found (self-import, line-joining,
trailing-comment-misattachment, same-line multi-statement splits) —
a reverse move's new content silently vanishes if `regen-e2e-footer.mjs`
runs before the footer is repositioned.** `assembleTo()` always appends
new chunks after the EXISTING body; for `--to src/app.js` specifically,
app.js's body ends with the generated `// ---- e2e accessor mirror ----`
block, so the reverted function lands AFTER it. `regen-e2e-footer.mjs`'s
`stripFooter()` does `body.indexOf(FOOTER_MARKER)` and slices to EOF —
deleting the just-reverted content along with the stale footer, silently
(the file still parses; nothing errors until a later edit references the
now-missing name). Hit on every one of this step's several `--to
src/app.js` reverts; caught the first time by `grep`ing a known body
string against both files and finding it in neither. Worked around by
hand each time (cut the marker-through-`__nrExpose$` block to the true
EOF, reinsert there, strip the stale `export` keyword the reverse move
added, THEN regenerate) — flagged for a real `move.mjs`/
`regen-e2e-footer.mjs` fix (either tool could detect and correct the
ordering itself) rather than a per-callsite habit.

`node tools/split/verbatim.mjs HEAD` (several commits — one per file is
not quite right this step, since multiple files needed a second,
corrective pass after the first landing turned out partly wrong): clean
✔ on every commit after the fixups above. Sorted
`^\w+ = prof\("\w+"` set checked across the FULL src/ tree (not just
app.js, since several already-profiled names moved or round-tripped
through other files this step) — unchanged, 30 entries. `check.mjs`:
clean except `oldBpb` and the three real, permanent `../app.js` imports
named above (`ui/mixer.js`'s and `ui/trackbar.js`'s `saveTrackDir`,
`ui/trackbar.js`'s `openVoiceMenu`). `check-controls.mjs`/
`check-e2e-globals.mjs` clean, no allowlist growth. index.html's
modulepreload list, `sw.js`'s `APP_MODULES` (`nr-v19` → `nr-v20`), and
`devtools.js`'s namespace-import list all gained the 8 files;
`tests/modules.test.mjs`'s `checkSrc` fileCount bumped 54 → 62. `node
tools/package.mjs --out /tmp/nr-dist-s14`: 47 runtime modules
(unchanged). `main.js` was NOT attempted — app.js still has ~400
top-level names left (annotation/tombstone management, the whole
audio-chip-transport stack, the ask-chat run loop, provenance/publish
orchestration, every top-level wiring block by rule) — "app.js empties
into main.js" does not happen at step 14; app.js remains the legacy
container into step 15.

NOT pushed: the main session should browser-check every menu and sheet
that actually moved (track chips' M/S/H and +track/+audio/+drums, the
Mixer sheet's fader/pan/drag-reorder, the Notes list and Check-vs-file
UI, the note editor's chord widget and mic dictation toggle, the Jobs/
Settings/Share/Analyze sheets), wm docking (mostly a regression check —
the action functions didn't move), and phone width (a smoke check — this
step touched no layout CSS), before pushing and building.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 1: src/hooks.js + src/wire.js, upcall ports (docs/split-phase2-plan.md)

Done. `src/hooks.js` (layer 0): one-line forwarders — `setInfo`, `logErr`,
`logDebug`, `appConfirm`, `updateJobsBtn` — each reading `S.hooks.<name>`
and throwing `hook <name> not installed` if called before boot wires it.
`src/wire.js` (layer 5): `installHooks()`, the ONLY place a port's bare
name binds to its real body; `installHooks();` is `app.js`'s FIRST
top-level statement (right after its import block). `src/state.js` gained
`hooks: {}`. In `src/ui/chrome.js`, the five real bodies were renamed
`setInfoImpl`/`logErrImpl`/`logDebugImpl`/`appConfirmImpl`/
`updateJobsBtnImpl`, and the file imports the bare names back from
`../hooks.js` for its own internal call sites (unchanged text) — rule 10
(tools/split/check.mjs) exempts a port's own home file and app.js/main.js
from its "impl strictly above every caller" layer check, same reasoning
as rule 4/5's existing LEGACY_CONTAINER treatment. `src/app.js` switched
its five imports of these names to `./hooks.js`. `src/ui/sheets.js`/
`src/ui/note-editor.js` (same layer as `ui/chrome.js`, no port needed)
instead import `XImpl as X` directly from `./chrome.js` — a port only
legalizes a genuinely LOWER layer's upcall; same-layer imports were
already legal (§2.3) and the rule 10b/10c fixture test (tests/
modules.test.mjs) confirms a same-layer PORT caller is still flagged, by
design — only the import SPECIFIER changed for these two files, never the
call sites. `src/ui/controls.js` moved to layer 0 in `tools/split/
check.mjs`'s LAYERS table (it imports only `ui/icons.js`; no file move).

Two real `tools/split/check.mjs` rule-10 gaps found and fixed, both
documented in the rule's own comment: (a) `ruleHooksPorts` didn't exempt
the impl's own home file or app.js/main.js from its layer check, so the
very pattern the plan's own M1 code sketch asks for (chrome.js importing
its own port) and app.js's existing imports both failed; (b)
`ruleNoTopLevelPortCalls` has no app.js/main.js exemption (rule 4 does),
so dozens of app.js's listener/IIFE blocks — which only CALL a port
inside a deferred callback, never at module-evaluation time — were
flagged; both now skip app.js/main.js, matching rule 4's existing
reasoning exactly.

Three permanent blockers docs/split-plan.md's Deviations (7)/(8) found —
`ensureAudio`/`resumeAudio`/`rebuildAudio` (audio/engine.js),
`CHIPS`/`chipRender`/`chipSource`/etc. (audio/chip.js), `jobsNotify`
(model/jobs.js) — are dissolved by this step's ports (see this file's
three RESOLVED notes above, and NIGHT-ROLL.md's `hooks.js` module-map
entry); none of those names have moved yet — that's step 2.

Tests added (tests/modules.test.mjs): a port throws before
`installHooks()` runs (loaded in an isolated vm context, never through
`createApp()`); every port is installed, as a function, once the real
app boots; reassigning the bare port name (`run("setInfo = …")`)
intercepts every importer of the port — including the real `app.js`
caller — bypassing `ui/chrome.js`'s `setInfoImpl` entirely. Plus the
rule-10a/10b/10c/10d synthetic fixture tests (already part of step 0's
commit) kept passing.

`perl -e 'alarm 1200; exec @ARGV' npm test`: only `ps2-real`/`instruments`
fail (pre-existing local-rip-fixture gap). `node tools/split/check.mjs`:
clean except `oldBpb`. `check-e2e-globals.mjs`/`check-controls.mjs`
clean. `node tools/split/verbatim.mjs --hook setInfo,logErr,logDebug,
appConfirm,updateJobsBtn HEAD`: ✔. Sorted `^\w+ = prof\("\w+"` label set
unchanged (29 entries — none of these five names are profiled).
`npm run test:e2e:smoke`: 8/8. `index.html`'s modulepreload, `sw.js`'s
APP_MODULES (`nr-v20` → `nr-v21`), and `devtools.js`'s namespace-import
list all gained `hooks.js`/`wire.js`; `tests/modules.test.mjs`'s
`checkSrc` fileCount bumped 62 → 64 (66 with vendor/ai/web). `src/app.js`:
15054 → 15056 lines (2 new: the `installHooks` import + call).

Browser-check by the main session: none required for this step alone —
nothing user-facing moved; the real ear/eye check is step 2's (chip count
+ debug log, an NSF/SPC chip render, metronome).

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 2: audio engine + chip render + idbDraftPut + jobsNotify move down (docs/split-phase2-plan.md)

Done. `blockers.mjs <names> --to <file>` run before every cluster (per
this step's own instruction), real repo, not a fixture.

Moved clean, by `move.mjs --names` (one invocation per cluster):
`ensureAudio`/`resumeAudio`/`rebuildAudio` → `audio/engine.js` (now the
`logDebug`/`logErr`/`setInfo` port exists); `metStart` →
`audio/metronome.js` (needed `ensureAudio`/`resumeAudio` moved first);
`CHIPS`/`sonySeqCapture`/`psfInflater`/`PSX_SOUNDING_ON`/`chipExt`/
`chipEstimateTracks`/`chipCleanupAfterFailure`/`chipSource`/
`chipVaultFile`/`chipModules` → `audio/chip.js` (the `logErr` port
dissolves docs/split-plan.md's Deviations (8) `CHIPS` blocker — see
below for a `check.mjs` gap this specific move surfaced);
`chipStreamOpenWorker` → `audio/chip-stream.js` (needed the chip.js
cluster moved first, for `CHIPS`); `scheduleGameNote`/`gameVoiceWarn`/
`gameVoiceWarned`/`gameNoteBucket`/`gameNoteCache`/
`resolveVoiceInstrument`/`gameLibSync`/`sf2Sync` → `audio/voices.js`
(`gameVoiceWarned`, unlisted by the task, pulled along — `gameVoiceWarn`
needs it, same "load-bearing helper" pattern steps 4-6 established);
`idbDraftPut` → `platform/storage.js` and `jobsNotify` → `model/jobs.js`
— both FROM `ui/sheets.js`, not `app.js` (phase 1 misfiled them there;
NIGHT-ROLL.md's own `platform/storage.js`/`model/jobs.js` entries already
said so). `blockers.mjs`'s CLI hardcodes `--from src/app.js`, so these
two needed a different check: `move.mjs --dry-run` first, by hand —
both picked up `ui/sheets.js`'s own same-layer import alias
(`logErrImpl as logErr` / `updateJobsBtnImpl as updateJobsBtn`, both
`from "./chrome.js"`, step 1's own "same-layer callers don't need the
port" choice) and copied that relationship verbatim, landing an ILLEGAL
upward import into a layer-1/layer-2 file (`../ui/chrome.js`, layer 4).
Both hand-fixed to import from `../hooks.js` instead (the port, legal
from any layer) — move.mjs has no way to know a copied import relationship
needs re-deriving against the NEW file's own layer, since nothing about
that is wrong in general (it's only wrong because `--from`'s import was
itself a same-layer shortcut, not the port). Also by hand: `app.js`'s own
stale `import { idbDraftPut } from "./ui/sheets.js"` / `import {
jobsNotify } from "./ui/sheets.js"` (sheets.js doesn't export either name
any more, just re-imports it for its own internal use) — `check.mjs` rule
9 would have caught a wrong-but-still-exported specifier, but these two
were imports of a name that's ENTIRELY GONE from that file, which is rule
1 territory (an unresolved import) — caught by `check.mjs` immediately,
not silently.

**Two real `check.mjs` gaps found and fixed, both load-bearing for this
step specifically (neither was hit by any phase-1 step, since nothing
moved OUT of app.js's blanket rule-4/rule-10d exemption into a real module
with this shape before):**
- `isPureLiteralish` didn't recurse into object/array literals — `CHIPS`,
  a plain `{nsf: {...}, gbs: {...}, ...}` table of closures, moving out of
  app.js for the first time tripped rule 10d (a top-level initializer
  "calling" the `logErr` port) even though `CHIPS.usf.capture`'s own
  `logErr` reference is inside a closure that only runs when CALLED, same
  as the already-existing `FunctionExpression`/`ArrowFunctionExpression`
  cases right next to this one. Fixed: an `ObjectExpression`/
  `ArrayExpression` is pure-literalish when every property/element is,
  recursively — building the literal itself never executes anything.
- (Documented in step 1's own entry already, re-confirmed here on real
  content, not just app.js/main.js's listener blocks: `ruleHooksPorts`'s
  self-file and app.js/main.js exemptions, `ruleNoTopLevelPortCalls`'s
  app.js/main.js exemption — both held up against this step's real moves
  with no further gap.)

**A new, real permanent blocker this step's own moves surfaced — NOT
`logErr`/`CHIPS` related, not anticipated by this task's brief:
`chipRender`/`chipRenderInWorker`/`chipPublish` (audio/chip.js) and
`chipStreamOpen`/`chipRenderAuto` (audio/chip-stream.js) all call
`songTitleOf` (`ask/context.js`, layer 4) directly** — `chipRender`/
`chipRenderInWorker`/`chipStreamOpen` each for a `logDebug` status line
naming the open song; `chipPublish` because `chipRender` passes debug
info through it; `chipRenderAuto` because it calls both. An illegal
upward import from `audio/chip.js`'s/`audio/chip-stream.js`'s layer 3,
and no port covers `songTitleOf` — it isn't one of step 1's five, and
isn't named by any later H step in docs/split-phase2-plan.md's table
either. All five stay in app.js, now importing `CHIPS`/`chipSource`/
`chipEstimateTracks`/`chipVaultFile`/`chipCleanupAfterFailure`/
`chipStreamOpenWorker`/etc. back from `audio/chip.js`/`audio/
chip-stream.js` unchanged. Flagged here, not silently retried: whoever
next considers this needs either a `songTitleOf` port (a sixth name for
`hooks.js`, own H commit) or to accept these five as this app's actual
render-entry-point home staying in app.js indefinitely.

`perl -e 'alarm 1200; exec @ARGV' npm test`: two NEW real-repo breaks this
step's moves caused, both fixed (not pre-existing, not the known
`ps2-real`/`instruments` gap):
- `tests/package.test.mjs`'s own CHIPS-list scan read `src/app.js` by
  name (hardcoded) for the `files:`/`shared:` module lists `CHIPS`
  carries — empty once `CHIPS` moved out. Fixed to use
  `tests/harness.mjs`'s `appSource()` (the whole src/ tree concatenated,
  §3.3 — built for exactly this).
- `tools/package.mjs`'s `chipTableModules()` had the SAME hardcoded
  `src/app.js` read — a real packaging-tool bug, not just a test one
  (the shipped iPad/Pages bundle would have silently stopped including
  `tools/sounding.mjs`/`tools/note-preview.mjs`/etc.). Fixed the same way,
  walking all of src/ instead of reading one file.
Both fixes are general (scan the tree, not a path), so neither breaks
again the next time a step moves CHIPS (or anything else `files:`/
`shared:`-shaped) to a different file.

After both fixes: only `ps2-real`/`instruments` fail (pre-existing).
`node tools/split/check.mjs`: clean except `oldBpb`
(`regen-e2e-footer.mjs --file src/app.js` re-run after EVERY move this
step made — a move that turns a declaration into an import without a
footer re-run left 4 stale rule-2 "assignment to imported binding"
findings the first time, from the generated `__nrExpose$`'s own two-way
accessor still trying to SET names that are imports now; caught
immediately, not shipped). `check-e2e-globals.mjs`/`check-controls.mjs`
clean. Sorted `^\w+ = prof\("\w+"` label set unchanged (29 entries — none
of this step's names are profiled). `npm run test:e2e:smoke`: 8/8.
`src/app.js`: 15056 → 14485 lines (571 out — well under the plan's
~1,100 estimate, because `chipRender`/`chipRenderInWorker`/`chipPublish`/
`chipStreamOpen`/`chipRenderAuto`, among the largest functions in the
cluster, all stayed).

**A fourth same-shape `verbatim.mjs` false alarm, same class docs/
split-plan.md's Deviations (11) found for `AUDIO_STRIP_H` ("a genuinely
unfixable… same-line, multi-statement split") — two instances this time,
both hand-verified, neither fixed in the tool (same reasoning: a line-
level differ has no concept of a physical line holding two unrelated
statements, only one of which moved).** `const PSX_SOUNDING_ON = false;
const HOLD_MS = 160;` was one original physical line; `PSX_SOUNDING_ON`
moved to `audio/chip.js`, `HOLD_MS` (+ its trailing comment) stayed —
`node tools/split/verbatim.mjs HEAD` reports one `lost`/two `extra` for
it, same as `AUDIO_STRIP_H`. ` if (typeof document !== "undefined" &&
document.addEventListener) document.addEventListener("touchstart", () =>
{}, {passive: true}); function ensureAudio() { // one context…` was
ALSO one original physical line (a top-level touchstart listener and
`ensureAudio`'s own declaration, sharing a line) — `move.mjs`'s cut left
the touchstart half joined onto the FOLLOWING statement instead
(`document.addEventListener("visibilitychange", …)`, a separate top-level
listener that happened to sit right after `ensureAudio`'s closing brace)
— the line-joining bug docs/split-plan.md's Deviations (9)-(11) already
named, hit here for the first time on a function (not a `prof()` wrap).
Hand-fixed: split back onto two lines, nothing else touched. Confirmed by
hand, token-by-token: `const PSX_SOUNDING_ON = false;` reappears verbatim
in `audio/chip.js`, `const HOLD_MS = 160;` (+ comment) in app.js; the
touchstart statement is its own line in app.js, `export function
ensureAudio() { // one context…` (same comment) in `audio/engine.js`.
Nothing lost either time — flagged here as the precedent `AUDIO_STRIP_H`
already set, not reopened as a tooling task.

Browser-check by the main session (plan §3): ⚠ chip count + debug log,
an NSF/SPC chip render, and the metronome — `ensureAudio`/`resumeAudio`/
`rebuildAudio`/`metStart`/the whole `CHIPS` table moved file, byte-
identical, but this is exactly the audio-session code the plan's own
"AUDIO IS FRAGILE" guardrail (docs/split-plan.md §5) singles out for a
real device/browser check regardless.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 3: render/chrome/session upcall ports + songTitleOf (docs/split-phase2-plan.md)

Done. Sixteen ports (§1 M1's recipe, one H commit, no code moved — only
renamed `XImpl` in place + rewired imports): `draw`, `playbackFrame`,
`clampView`, `updateSongBtn`, `updateSyncBtn` (home: `ui/chrome.js`);
`buildScoreModel` (home: `render/score.js`); `songTitleOf` (home:
`ask/context.js` — step 2's own `chipRender`/`chipRenderInWorker`/
`chipPublish`/`chipStreamOpen`/`chipRenderAuto` blocker); `fitView`,
`renderTrackbar`, `updateEditBtnVis`, `updateChipBtn`, `updateSubtitle`,
`askRender`, `finalizeNotes`, `recFinish`, `albumAdvance` (home: `app.js`
itself — the body stays, renamed + exported, so `wire.js` imports the
`*Impl` straight from `app.js`, a circular import with `app.js`'s own
`import { installHooks } from "./wire.js"` that's safe because every name
is a hoisted function declaration, identical in shape to the `app.js`↔
`wire.js` cycle step 1 already relies on).

Importers re-pointed by the rule the task stated: a caller whose own layer
is BELOW the impl's routes through `hooks.js` (the only legal path);
a caller at or above the impl's layer (same tier, or legally reading
downward already) uses `XImpl as X` directly from the impl's file instead
— `ui/sheets.js`/`ui/note-editor.js` (same `ui` tier as `ui/chrome.js`,
plus `ui/sheets.js` reading down into `render/score.js`/`ask/context.js`,
both already-legal downward imports) and `ask/bridge.js`/`ask/sheet.js`
(same `ask` tier as `ask/context.js`) all got the alias form; `ui/chrome.js`'s
own `songTitleOf` import (same `ask`/`ui` tier, both layer 4) did too.
`app.js`'s existing imports of the five `ui/chrome.js`-homed names plus
`buildScoreModel`/`songTitleOf` switched from their old home files to
`./hooks.js` (the home file no longer re-exports the bare name once
ported — this is true regardless of app.js's own layer, so it isn't an
exception to the rule above, just a consequence of where the bare name
actually lives now). Nine brand-new `import { X } from "./hooks.js";`
lines added to `app.js` for the names whose impl stayed there — needed so
`app.js`'s OWN internal bare-name call sites (`finalizeNotes` calling
`renderTrackbar()`/`fitView()`/`updateEditBtnVis()`; `renderTrackbar`
calling itself recursively plus `buildScoreModel()`/`clampView()`/
`draw()`; `updateEditBtnVis` calling `updateChipBtn()`; etc. — all
UNCHANGED call-site text) still resolve. Two same-file self-imports, same
pattern step 1 set for `ui/chrome.js`'s original five: `ui/chrome.js`
imports `draw`/`updateSongBtn`/`updateSyncBtn` back from `../hooks.js`
(for `resize()`'s `draw()` and `saveDraft()`'s `updateSongBtn()`/
`updateSyncBtn()` calls); `ask/context.js` imports `songTitleOf` back from
`../hooks.js` (for `askViewCursorLine`'s own internal
`songTitleOf(S.songKey)` call).

One pre-existing same-name-property wrinkle, checked and confirmed
harmless: `updateChipBtn.warned` (a per-song memoization flag, read/
written only by the sibling, non-renamed `updateChipBtnInner`) now hangs
off the `hooks.js` forwarder's function object instead of the impl's —
every reference resolves to the same singleton import, so this is
behaviorally identical, not a logic change.

`node tools/split/regen-e2e-footer.mjs --file src/app.js` re-run — the
nine app.js-resident names' setters in the generated `__nrExpose$` would
otherwise try to assign to now-imported bindings (rule 2), the identical
"a move that turns a declaration into an import" gotcha step 2 hit, here
from a rename rather than a move. After regen, the nine `*Impl` names get
two-way accessors and the bare names drop out of the footer entirely (an
import, not a declaration — `declaredNames()` returns `[]` for
`ImportDeclaration`), matching step 1's `setInfo`/etc. precedent.

Two real-repo tests in `tests/modules.test.mjs` updated (expected,
task-authorized test maintenance, not a new break): the "every port
throws"/"installHooks() installs" tests grew from the original five names
to all 21; the step-2-era negative test asserting `chipRender -> audio/
chip.js` is blocked BY `songTitleOf` now asserts the opposite (dissolved —
only `chipRenderInWorker`/`chipPublish`, chipRender's own still-in-app.js
siblings, remain, and that's a "move together" situation, not permanent).
Two tests added per plan §3's own list: a port-before-install throw test
(folded into the all-21 loop); a NEW rebinding test for `draw` (sets
`S.sceneValid = true`, reassigns the bare `draw` port, confirms the real
`drawImpl` — which unconditionally sets `sceneValid = false` — never ran).

`perl -e 'alarm 1200; exec @ARGV' npm test`: only `ps2-real`/`instruments`
fail (pre-existing, missing local rips). `node tools/split/check.mjs`:
clean except `oldBpb` (Q6). `check-e2e-globals.mjs`/`check-controls.mjs`
clean. `node tools/split/verbatim.mjs --hook setInfo,logErr,logDebug,
appConfirm,updateJobsBtn,draw,playbackFrame,clampView,fitView,
buildScoreModel,renderTrackbar,updateEditBtnVis,updateChipBtn,
updateSongBtn,updateSyncBtn,updateSubtitle,askRender,finalizeNotes,
recFinish,albumAdvance,songTitleOf HEAD`: ✔, zero lost/extra. Sorted
`prof("…")` LABEL set unchanged (29 — the renamed bindings keep their
original label strings). `npm run test:e2e:smoke`: 8/8. `node
tools/package.mjs --out`: 181 files, unchanged (no file added/removed).
`src/app.js`: 14486 → 14495 lines (+9, new hooks.js import lines only —
no code moved this step).

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 4: transport/voices/clips mostly blocked; chip render + chip-stream cluster moves (docs/split-phase2-plan.md)

Done, with almost the entire named scope staying in app.js — documented,
per this step's own instruction ("leave anything still blocked"), not
silently retried. `blockers.mjs` run against every named cluster FIRST,
real repo, before any move:

- `play`/`stop`/`playGate`/`playGateKick`/`playGateTick`/`playGateActive`/
  `playGateWait`/`buildSchedule`/`renderSongOffline`/`audioChaseNow` →
  `audio/transport.js`: 45 still-in-app.js closure names (the whole album
  system, sf/game/instrument preload machinery, the tombstone/undo
  helpers, `scheduleClip`/`stretchEnsure*`) plus 5 illegal-layer imports —
  `recOpenEnded` (`input/record.js`), `srAnnounce`/`scheduleBackupFlush`
  (`ui/chrome.js`), `computeSongEnd` (`ui/sheets.js`), `setAnchorBQ`
  (`ui/note-editor.js`), all layer 4.
- `scheduleNote`/`previewNote`/sf+game preload+wait → `audio/voices.js`:
  37 closure names (the same play-gate/instrument-preload web) plus 2 of
  the same illegal-layer imports (`recOpenEnded`/`srAnnounce`).
- `scheduleClip`/`stretchEnsure(All)`/`applyAudioDirs`/`audioEnsureFile`/
  `applyBeatMap`/`setSongTempo`/`writeClips`/`setClipDir`/`splitClipAt`/
  `deleteClip` → `audio/clips.js`: checked individually, not just as a
  block — every one of the ten comes back blocked, the smallest
  (`writeClips`/`setClipDir`/`splitClipAt`/`deleteClip`) by
  `annoSnapshot`/`tombstone`/`saveLocalNotes`/`buildSchedule` plus 3 of the
  illegal-layer imports (`setAnchorBQ`/`computeSongEnd`/
  `scheduleBackupFlush`), the larger ones pulling in the whole
  transport/play-gate web on top.

None of the five illegal-layer imports (`recOpenEnded`, `srAnnounce`,
`scheduleBackupFlush`, `computeSongEnd`, `setAnchorBQ`) are covered by any
existing port, and none are named by docs/split-phase2-plan.md's table for
one — adding a port for any of them would be a new H commit this step's
own scope ("step 4 = M commit(s)") doesn't authorize. This is the exact
shape docs/split-plan.md's phase-1 Deviations (7)/(8) already found for
this same code (`play`/`stop`/play-gate "did NOT move, almost entirely");
step 3's ports didn't touch any of these five names, so nothing new
cleared here. All three clusters stay entirely in app.js, bit-for-bit.

**What step 3's `songTitleOf` port DID unblock, exactly as it was designed
to**: `blockers.mjs chipRender,chipRenderInWorker,chipPublish --to
src/audio/chip.js` came back clean (per step 2's own writeup, `songTitleOf`
was their only blocker) — moved by name, verbatim. That immediately
cleared `chipStreamOpen`/`chipRenderAuto --to src/audio/chip-stream.js`
too (their remaining blocker was `chipRender`/`chipRenderInWorker`/
`chipPublish` themselves, now real same-layer imports from the just-moved
`audio/chip.js`) — moved the same way, same commit. `chipRender`/
`chipRenderInWorker` now import `songTitleOf` from `../hooks.js` for their
`logDebug` status line; `chipPublish` needed no direct import (it only
receives `chipRender`'s debug string through); `chipRenderAuto` now
imports `chipRender` from `./chip.js` instead of a bare app.js reference.

`node tools/split/regen-e2e-footer.mjs --file src/app.js` re-run. One
real-repo test in `tests/modules.test.mjs` updated (expected — the
step-3-era test asserted this exact cluster was STILL blocked by
`chipRenderInWorker`/`chipPublish`; now that step 4 actually moved them,
the correct assertion is that all five report clean, with
`blockers.mjs` finding nothing to chase at all — not even an empty
closure — because none of the five is declared in app.js any more, same
shape the pre-existing `chipSource` test already established).

`perl -e 'alarm 1200; exec @ARGV' npm test`: only `ps2-real`/`instruments`
fail (pre-existing). `node tools/split/check.mjs`: clean except `oldBpb`.
`check-e2e-globals.mjs`/`check-controls.mjs` clean. `node
tools/split/verbatim.mjs HEAD`: ✔, zero lost/extra — no exceptions
needed (a clean `move.mjs --names` move, not a rename, so nothing for
`--hook` to tolerate and nothing hand-verified). Sorted `prof("…")` LABEL
set unchanged (29 — none of the five moved names are profiled). `npm run
test:e2e:smoke`: 8/8. `node tools/package.mjs --out`: 181 files, unchanged
(no file added/removed — `audio/chip.js`/`audio/chip-stream.js` already
existed). `src/app.js`: 14495 → 14275 lines (220 out, well under the
plan's ~1,150 estimate — almost the entire transport/voices/clips cluster
stayed put).

Browser-check still needed by the main session (plan §3, narrowed to what
this step actually touched — see Q9 above): a chip song (NES + one
streamed console) and note preview (chip fallback). The rest of plan §3's
step-4 ear-check list (synth, SF2, game voice, clip at 0.5×, album
auto-advance) is unaffected — that code never moved.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 4c: the transport/voices/clips cluster is out (docs/split-phase2-plan.md)

Seven M commits, all verbatim (`verbatim.mjs <sha>` ✔ each, zero
exceptions), finishing what steps 4/4b left. The 50-name closure
blockers.mjs reported was not one knot: 28 names hang off a 22-name
strongly-connected core one way only, so they moved as their own
commits around it — title-order helpers → `model/catalog.js`; the
instrument-library loaders + `gameVoicesInSong`/`sf2VoicesInSong`/
`resolveGameVault` → `audio/voices.js`; `albumStrip` → `audio/
transport.js`; THEN the core in one commit (`scheduleClip`/
`stretchEnsure*`/`audioChaseNow` → clips; `scheduleNote` + sf/game
preload+wait → voices; play gate + `play`/`stop` → transport; one
import-line hand fix, `playGateKick` from `../app.js` → `./transport.js`);
then `previewNote` → voices, `applyAudioDirs`/`audioEnsureFile`/
`applyBeatMap`/`setSongTempo` → clips, and `renderSongOffline`/
`offlineWaitForAssets` → `audio/bounce.js` (split-plan §1's "offline
render" row, not the phase-2 table's transport guess). No new port, no
logic edit, Learning-mode gates untouched. Checks per commit: check.mjs
clean except `oldBpb`, e2e-globals/controls clean, prof label set
unchanged (29), footer regenerated. Group: `npm test` under alarm 1200 —
only ps2-real/instruments fail (pre-existing); smoke 8/8; package 181
files, list identical. `src/app.js`: 14179 → 13343 (836 out).

Device check owed — Q9 (the FULL step-4 ear list now: synth, SF2, game
voice, NES + one streamed console, clip at 0.5×, note preview, album
auto-advance, metronome). This is the known-good iPad engine moving file;
build, listen, revert on the first mute.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 5: model/gen down (docs/split-phase2-plan.md)

Eighteen commits (14 M, 3 H carrying 4 ports), all verbatim-checked.
Re-homed first, so the clusters could reach layer 2: `isDirective`/
`isCopyableAnno`, `setEndBQ`/`dropSupersededBy`/`dropLocalKeyAt`,
`notesTxtFor`/`declaredTsForKey` → model/rollnotes.js; `snapBeat` →
model/grid.js; `undoTrackAdd` → model/edits.js; `draftWrite`/
`localDraftWrite`, `saveDraft`/`retireOldOverlay`/`draftRead`/
`localDraftTracks`/`filesMirror`/`filesMirrorSoon`/`filesMirrorFor` →
model/versions.js (phase 1 step 14 had parked them in ui/*);
`transposeChordLabel` → theory/chords.js. Ported (hooks.js 24 → 28):
`updateSongMeta`, `lassoedAnnos`, `drumStep`, `annoInLasso`. Then the
clusters: `saveEdits`/`loadEdits`/`foldOldOverlay` → model/edits.js;
26 selection mutators → model/selection.js; `scheduleAnalysisRecompute`
+ `adopt*` → gen/analysis.js; `drGenerate` → gen/drummer.js;
`bsGenerate`/`applyTake` → gen/bassist.js; `moveClip`/`trimClip`/
`splitSelectedClipAtCursor` → audio/clips.js. check.mjs clean except
`oldBpb` throughout (rule 10 caught one wrong port use — fixed with the
downward Impl alias); prof set 29 unchanged; `npm test` under alarm
1200 — only ps2-real/instruments fail (pre-existing); modules 86/86;
smoke 8/8; package 181 files unchanged. `src/app.js`: 13343 → 12139.

Device check owed before shipping (plan §3 step 5): edit/undo,
quantize/split/join, copy/paste, a drummer/bassist take on a SCRATCH
song — and, since saveDraft/saveEdits/draftWrite changed file, one
real-browser edit → reload → compare on a scratch local song
(persistence needs a device test). Verbatim moves, but that rule exists
because of 6ad5eee.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 6: src/session/{song,album,files}.js (docs/split-phase2-plan.md)

Seven commits, verbatim-checked. Four re-homes first (`annotationsFor`/
`subtractTombstones`/`mergeLocalAdditions`/`resolveNoteWith`/`bakeTempos`/
`bakeMeter` → model/rollnotes.js; `draftFingerprint` → model/versions.js;
`cmpBar` → ui/chrome.js; `syncDurSeg` → ui/note-editor.js), then the
three new layer-4 files: song.js (finalizeNotesImpl, loadNotes, loadSong*/
setSong, openDraft*, fitViewImpl, updateSongMetaImpl, rememberRecentSong,
reflectSongURL), album.js (the run sequencer), files.js (saveSongAs,
openSaveForm + folder picker, saveVersion, forkCurrentSong,
renameLocalKeys). `revertSongToRepo`/`moveComposition` stay — held by the
sync/publish web (step 8). Manifests all updated (SW_VERSION nr-v21 →
nr-v24; fileCount 64 → 67). check.mjs clean except `oldBpb`; prof set 29
unchanged; `npm test` under alarm 1200 — only ps2-real/instruments fail
(pre-existing); modules 86/86; smoke 8/8; package 181 → 184 files (the
three session files only). `src/app.js`: 12139 → 11331.

TOOLING GAP (move.mjs, found this step; RESOLVED by step 7's step 0 addendum, below): `profWrapName` matches only
`X = prof("X", X)`. A port body renamed in step 3 keeps its label —
`finalizeNotesImpl = prof("finalizeNotes", finalizeNotesImpl)` — so the
wrap line is NOT carried with the function and is left in app.js
assigning to an import (a TypeError at module eval, caught by node
--check/check.mjs only indirectly). Hand-moved this time. Fix before
step 7 moves `renderTrackbarImpl`/`updateSubtitleImpl`/`drawImpl`/
`playbackFrameImpl`/`buildScoreModelImpl`: accept `XImpl = prof("X",
XImpl)` (identifier = declared name, label = name minus `Impl`).

Device check owed (plan §3 step 6): load, draft, Save As, fork, revert —
scratch songs only.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 7: the ui/ homes filled (docs/split-phase2-plan.md)

Nine M commits, verbatim-checked (plus a step 0 addendum first: move.mjs
carries `XImpl = prof("X", XImpl)` — the TOOLING GAP step 6 logged above
is RESOLVED, two fixture tests). In order, each blockers.mjs-clean on its
own: chrome leaves + three port impls (`songRegionRight`, `placeLassoBtn`,
`toggleHl`, `updateLCD`, `updateEditBtnVisImpl`/`updateSubtitleImpl`/
`updateChipBtnImpl`) → ui/chrome.js; `renderNoteList`/`openNoteList`/
`updateChordStale`/`useFileKey` → ui/notes.js; the Instruments sheet web
(13 names) → ui/sheets.js; the drummer/bassist sheets → ui/sheets.js;
the wm actions (11) → ui/wm.js; `trackToggle`/`saveTrackDir`/`saveVoices`/
`renameTrack` → ui/trackbar.js; the Mixer (6) + `reorderTrack` →
ui/mixer.js; the voice menu + pickers + clip controls (14) →
ui/voice-menu.js; `renderTrackbarImpl` → ui/trackbar.js. No new files
(manifests, SW_VERSION, fileCount unchanged). Rule 10 bit on every ui/*
commit but one — each hooks.js port import move.mjs copied for an impl at
layer ≤ 4 became the `XImpl as X` alias; that is now the rule for every
layer-4 move. check.mjs clean except `oldBpb`; prof set unchanged; `npm
test` under alarm 1200 — only ps2-real/instruments fail (pre-existing);
modules 88/88; smoke 8/8; package 184 files, identical. `src/app.js`:
11331 → 9360.

Browser check owed (plan §3 step 7): chips M/S/H, voice audition (game +
SF2 pickers), mixer (fader/pan/reorder), wm dock/float/close + the window
menu, phone width. Not iPad-audio-engine code, but the voice menu's
audition path (sf2AuditionPreset/instAudition) moved file — one ear check
on a game voice pick is cheap insurance.

## QUEUED (built on a worktree branch, not merged/pushed yet) 2026-10-04 — module split phase 2 step 8: import + sync out (docs/split-phase2-plan.md)

Twelve M commits, verbatim-checked, no new files, plus one harness
commit (below). Unblockers first
(folder-tree walks → model/catalog.js; tombstone maintenance →
model/edits.js; `jobsLoad`/`jobStart`/`jobsClearFinished` → ui/sheets.js
beside `jobApi`; `cmpEnter`/`cmpExit`/`cmpShow` → ui/chrome.js;
`askSave`/`askCommitLog` → ask/bridge.js; `createComposition` + the
make-it-mine trio → session/files.js; `updateManifest`/`manifestPlace` →
sync/publish.js; the import leaves and the File-menu shell), then the
chip capture/commit cluster → import/capture.js, the sync web in ONE
commit of three invocations (publish family → sync/publish.js; the sync
sheet → ui/sheets.js; `revertSongToRepo`/`moveComposition` →
session/files.js — a layer-4 cycle, legal), and last the Import hub
(`openPickedFiles`, `importAudioFiles`, m3u, `fsub*`) → import/hub.js.
check.mjs clean except `oldBpb`; prof set unchanged; `npm test` under
alarm 1200 — only ps2-real/instruments fail (pre-existing); modules
89/89; smoke 8/8; package 184 files, identical. `src/app.js`: 9360 →
7457. Steps 7 + 8 together: 11331 → 7457.

HARNESS FINDING (fixed, own commit): `run("appConfirm = …")` rebinds
hooks.js's port, but rule 10 makes a layer-4 caller import `appConfirmImpl
as appConfirm` directly, so the stub never reached import/hub.js and the
real confirm sheet hung the m3u test (208 tests cancelled behind it).
tests/harness.mjs now rebinds `<name>Impl` with the port; fixture test
added. DECISION for the main session to veto: the harness, not rule 10 or
16 tests, was changed - see the plan write-up. The devtools window mirror was NOT
changed - grepped tests/e2e/: no Playwright test stubs `appConfirm` or
`S.hooks`, so nothing to add there.

Device check owed (plan §3 step 8): an NSF import into scratch, a publish
to scratch; plus one revert and one discard-pending on a scratch song
(`revertSongToRepo`/`discardPending` moved file). Never his compositions.

Next in the plan: step 9 (ask/*: askRun, askSend, askContext, askRunTool,
askResume*, askFinish/Fail/Landed, ask*Annotation, askWriteNotes — and
`askRenderImpl`, the last port body still in app.js besides
`recFinishImpl`), step 10 (input/*), step 11 (the remainder by
blockers.mjs), step 12 (the ~320 top-level statements → init functions).


## QUEUED 2026-10-04 — DAW inventory shortlist (Josh, Terminal #104; docs/daw-inventory.md)
1. ~~Playhead tag inside the strip, triangle gone (Roll/Tracks/Score) — S~~
   DONE 2026-10-04 (built on a worktree branch off main, not the split
   branch; NIGHT-ROLL.md "Playhead tag"). Eyeball on device: tag colour
   against the panel, phone width, Score view, mid-play drag.
2. Keyboard: fixed key width, Play/Scroll segment, two-finger scroll, ‹ › octave + range readout, off-screen lit-key chevrons — M
3. Keyboard look (black-key offsets, rounded whites) + Sustain — S
   + F1 (lane A) DONE 2026-10-04: keys stretch to fill when the whole piano fits (see the DONE entry below).
4. ~~Touch-and-hold a note → edit menu; three-finger undo/redo — S–M~~
   DONE 2026-10-04 (DAW F2, lane A): a grabbed note held still NOTE_MENU_MS (600) longer opens #notemenu at the finger — Cut/Copy/Paste/Duplicate/Delete/Split/Quantize, a velocity slider (drives #velslider: live, one undo), Undo/Redo; every item proxies the edit row. Three-finger undo NOT built on purpose (WebKit delivers it only to editable content — NIGHT-ROLL.md "Note menu"). Try on the iPad: does 600 ms feel right after the 160 ms grab (the constant to tune); does a wobbly hold still open it; does the dismiss tap stay inert.
5. ~~Capture MIDI (keep the last ~60 s; "Keep that") — M~~
   DONE 2026-10-04 (Fable, lane B worktree branch; NIGHT-ROLL.md "Capture
   MIDI — Keep that"): S.captureBuf (RAM, 60 s, cleared by setSong) fed by
   inputNoteOn/Off from the keys and MIDI-in whenever ● is not rolling;
   #instkeep + Edit ▾ → Keep that write it at the cursor through the tempo
   map as one addBatch undo via the Record commit path. Side fix: a finger
   wiggling on one key no longer splits a held Record note. Open: no
   hardware key for Keep that yet; iPad: try keys → Keep that, MIDI → Keep
   that, Keep that on a capture (refused), after a song switch (empty).
6. ~~Velocity lane — M~~
   DONE 2026-10-04 (Fable, lane B worktree branch; NIGHT-ROLL.md "Velocity
   lane"): src/ui/vellane.js, View ▾ → Panels → Velocity lane (off by
   default, device pref), stalks per note in track colour, drag = set, a
   lasso'd drag scales proportionally, one mod undo per drag via
   selEditApply, read-only (status line) on songs that aren't his, chip
   `ve` decay drawn as a fact. Open: no hardware key; MAIN SESSION must eye
   the layout in a real browser at phone width and iPad before push (memory:
   no unseen layout ships) — the strip is new chrome under the roll.
7. ~~Typed bar jump in the LCD; drag a cycle's middle to move it — S~~
   DONE 2026-10-04 (DAW F5, lane A): #lcdbarseg → Go to bar sheet (openBarJump/barJumpGo, clamped 1..askBarsCount, Return = Go, never touches rangeSel); rangeEdge "mid" slides the whole cycle (rulerSnapTick, length kept, clamp 0, RULER_RANGE_SLOP before it engages so a wobble still parks). m:ss readout NOT built (not in the Fable-reviewed F5). Try on the iPad: slide a cycle while it plays; type a bar past the end.
8. ~~Score → PDF/print — M~~ DONE 2026-10-04 (DAW F6, lane C, Fable worktree
   branch; main merges): File ▾ → Export score… (Letter/A4) → `<song>-score.html`,
   paged SVG from the score view's own engraver (`engraveMeasure`, split out of
   `renderMeasure`), handed over by `deliverAudioFile` (share sheet / download).
   No window.print, no PDF writer — NIGHT-ROLL.md "Export score". Device check
   owed: share sheet → Print on the iPad; Save to Files → open → print to PDF;
   Safari download on the Mac; a 3-staff song over several pages; a key change
   mid-song (cancel naturals at a system start).
Build after the module-split branch merges (they touch render/input code the split is moving).

## QUEUED 2026-10-04 — Game Boy Tetris: Korobeiniki missing from our capture (Josh, Terminal #107–108)
Josh found Korobeiniki in a Game Boy OST on YouTube, not in our Game Boy › Tetris album (17/17 GBS tracks captured; rip header "Tetris v1.0", Hirokazu Tanaka). Interval search (E B C D C B A A C E, any key, repeats collapsed) over every channel of every GB/NES Tetris capture: found ONLY in NES › Tetris (Bullet-Proof Software) track-01. "A-Type Music (version 1.1)" is a real, different song (Josh confirmed). Next: fetch another GB Tetris rip (Zophar GBS/m3u) and compare track lists/lengths — rip lacks it vs our capture garbled a track.
RESOLVED 2026-10-04 (Fable, worktree branch; main session publishes): the rip
lacked it — Zophar's pack is TWO .gbs files and the importer took only the
first (docs/investigations/2026-10-04-gb-tetris-korobeiniki.md). Generic fix
+ review in docs/plans/2026-10-04-multi-file-chip-sets.md: parseM3u keeps
each line's file, every chip file of a pick is imported, a non-first file's
track carries nsf.tracks[base].vault (<slug>.<file slug><ext>), chipSource/
album-order/applyM3uToAlbum/uploads honour it. Album repaired on the branch:
the 17 v1.0 files byte-identical (the fixed importer reproduces them exactly;
the two annotated tracks untouched), the mislabelled n=2 moved to
a-type-music-version-1-0, Korobeiniki added as a-type-music-version-1-1
(interval search hits pulse2 at 0 and 37; none in v1.0), track 3 of 18.
Main session: archive game-boy/tetris.dmg-tra-1.gbs (see the plan's report),
then push. Q10 before deploy.

## QUEUED 2026-10-04 — archive root audit (found in the multi-file review)
commitImports (the in-app publish) uploaded chip files to the archive ROOT
(`slug + ext`, `slug/<base>` for per-file sets) from the 2026-09-29
by-console reorganization until 2026-10-04, while album.json's vault and
every reader fetch `<console>/…` — any album published from the app in that
window plays chip audio only on the importing device. Fixed in the code
(one upload list at chipVaultMeta/chipVaultFile paths). To do: list the
archive root (`gh api repos/Night-Roll-App/nsf-archive/contents/`) for
stray files and move them under their console folders.

## DONE 2026-10-04 (DAW F1, lane A) — keyboard: stretch keys when the whole piano fits
Built: `pianoKeyW` returns W / 52 once W ≥ 52 × base (2288 px at 44); 44 px stays the floor; octave buttons and swipes no-op; help "fills the panel"; tests/gestures.test.mjs "keys stretch". Eyeball on the external monitor: C8's right edge on the panel edge, black keys scaled.
Was: On a very wide window (3440 px) all 52 whites at 44 px take 2288 px and the panel's right third is empty. When the full range fits, widen the keys to fill (keep 44 px as the minimum). Small; main's src/app.js instGeom / ui/piano.js pianoKeyW.
## QUEUED (built on a worktree branch `finish`, not merged/pushed yet) 2026-10-04 — module split phase 2 steps 11–13: app.js is GONE (docs/split-phase2-plan.md)

Branch `finish` (off `origin/module-split`), 39 commits: a third step 0
addendum, 11 step-11 commits (every remaining declaration out of app.js —
zero left), 25 step-12 commits (every top-level statement → one of 66
`init<Module><N>()` functions at its original spot; two new files,
ui/perf.js and platform/sw.js; the boot IIFE → session/boot.js `boot()`),
2 step-13 commits (src/app.js deleted; src/main.js = `installHooks();` +
the 66 init calls in the original order + `boot();` + the devtools gate;
LEGACY_CONTAINER, the harness legacy path and the e2e footer generator
retired; doc sweep). Every M commit `verbatim.mjs` ✔; every L commit ✔ with
the init tolerance; the one non-move commit (step 13's deletion) reports
exactly the deleted devtools footer-mirror block, nothing else. New test:
tests/boot-order.test.mjs — main.js's expanded top-level statement
sequence equals the 328-statement snapshot captured before the first init
move (tests/split-fixtures/boot-order.txt), statement by statement, and
did at every commit after the addendum that added it. check.mjs: no exemptions left, one
finding (`oldBpb`, now model/rollnotes.js — the known pre-existing bug,
Q6). `npm test` under alarm 1200 after each step: only ps2-real (4) +
instruments (13) fail (the local-rip gap); smoke 8/8 after each step;
package 188 → 191 files (+ session/boot.js, ui/perf.js, platform/sw.js)
→ 190 (− app.js), reachability guard green. Full accounting:
docs/split-phase2-plan.md's step 11/12/13 write-ups; NIGHT-ROLL.md's
Module map now opens with the finished state.

MORNING CHECKLIST — every browser/device check owed across phase 2 steps
4c–13 (each step's write-up lists it; this is the one list). None of
these steps changed logic — every commit is a verbatim move — so each
check is "it still works", not "it works differently":

- iPad ear check (steps 4/4c — THE engine moved file; iPad mute → revert
  first): synth, SF2, game voice, NES + one streamed console, clip at
  0.5×, note preview, album auto-advance, metronome. (= Q9.)
- Edits (step 5): edit/undo, quantize/split/join, copy/paste, a drummer
  take + a bassist take; and a real-browser edit → reload → compare on a
  scratch local song (saveDraft/saveEdits/draftWrite moved file).
- Song lifecycle (step 6): load, draft, Save As, fork, revert — scratch only.
- UI (step 7): chips M/S/H, voice audition, the Mixer, wm dock/float/close,
  phone width.
- Import/sync (step 8): an NSF import into scratch, a publish to scratch,
  one revert and one discard on a scratch song (never his compositions).
- Ask (step 9): an Ask tool run (write_notes) + a resume, the ✦ open, a
  Terminal-tab send.
- Input (step 10): a roll tap/drag/lasso/pinch, a Score pencil + erase,
  the playhead-tag drag (all three views), a keyboard glissando +
  two-finger scroll + Sustain + ‹ › + lock + chevrons, one ● record take
  from the keyboard, the cof drag.
- Boot + wiring (steps 12–13): a cold boot on Pages and on the iPad
  (offline relaunch too — SW_VERSION went nr-v28 → nr-v32), `?perf=1`
  (HUD + ⏺ report), `?sw=0`, Learning vs Normal (estimateKey never called
  in Learning), and — because every listener in the app re-attached from
  a different file — one pass over each sheet's open/close/Esc/drag and
  the File ▾ / View ▾ / Edit ▾ menus, the metronome sheet, the Settings
  sheet (folder pick, text size), Share.
- Step 2's (still owed): the ⚠ chip count + debug log, an NSF/SPC chip
  render.

## 2026-10-05 — Ask tool call failed (from Josh, via Ask on chaos-temple) — FIXED 4949718 (AI library v0.6.1: the bridge now holds back a trailing {"tool_call"} line after prose and runs it; bridge restarted)
Josh: "you are unable to do what you just did because it just came across as JSON, so you need to tell the terminal that the call you just tried failed."
What happened: Ask replied with a sentence BEFORE the one-line {"tool_call":...} (add_annotation, kind section, text "Turn", bar 14, end_bar 16, comment = the Neapolitan note). The app showed the raw JSON as chat text and ran nothing. The bridge/app should either (a) find a tool_call line even when prose precedes it, or (b) the Ask prompt should be stricter. Josh wants: section "Turn" over bars 14-16 and the old note (id 16) removed. Ask will retry with a bare JSON line.

## 2026-10-05 — Per-song analysis sheet: Fable advisor wanted (from Josh, via Ask on chaos-temple) — PLAN WRITTEN: docs/plans/2026-10-05-analysis-sheet.md; S0 guide (cbd8979), S1 storage (c52444d), S2 window BUILT (branch, awaiting merge + Josh's iPad look)
S2 (src/ui/study-sheet.js — `study` stem; "Analysis sheet" is the label) as built, decisions recorded:
- Reached from ☰ Notes ▴ → Analysis sheet and View ▾ → Panels → Analysis sheet; the drop-up's "Analysis guide" item is GONE (Josh, Terminal #147) — the guide is a button at the top of the sheet.
- Group chips are bare names (review 6a). The only unasked count is "▸ N chord bands" (his own type count, the ☰ All notes number). Every prompt has a tick + an Answer box (dictation via Speak, no auto-focus); typed prompts list his bands (tap = jump + editor). Help folds per group are folded by default and clone one data-topic <dd> from the guide.
- Check coverage: on demand, status line, one-shot (cleared on next open / song change), counts ticks + answers + annotation types only; a vm spy test proxies song.tracks and estimateKey.
- Song switch: setSong's first call commits an open box to the outgoing song; a mismatched Done stashes a device-local draft (ff1roll-study-draft-<song>|<item>) restored on next open. Locked song → lock reason on the status line.
- NOT built: S3 "File under" chips (located prompts list by type only), S5 Ask writing entries. Open questions: Q14–Q16 in QUESTIONS FOR JOSH.
- The frozen chaos-temple fixture the review asked for was not made (the builder's sandbox refused to read his rollnotes — fine: tests use a scratch fixture with placeholder bodies instead, which the review's 6b preferred anyway).
Josh's words (speech-to-text, lightly cleaned): "I would like a Fable advisor to consider adding something like an analysis sheet for every song. I don't know where it would be accessed from, or what would be on it. It would probably have some sort of checklist like all the things you mentioned, or different sections where I could fill out all that stuff. We already have the annotations, so maybe you could reference those somehow — they're nice where they are — but having some centralized place where I can have all the analysis would be nice, per song. Every song has its own analysis sheet. This is my idea; Fable should critique it, and if it has better ideas that's fine. If it agrees, the notes you just gave me about what comes in an analysis should be available on the sheet — maybe beefed up with more detail per section. I'm certainly not going to remember everything you said, so I want to be able to refer back to it."
Josh's ask is a plan + Fable critique (plan -> Fable review -> Fable implement); nothing built yet. Per the Learning-mode law the sheet must be prompts and structure only: never pre-filled answers, keys, chords or verdicts.
The reference content Josh wants on the sheet (Ask's answer to "what does a professional analyst put in an analysis", 2026-10-05):
- Form: sections, phrase lengths in bars, how phrases pair (question/answer, statement + repeat with changed ending).
- Harmony: chord names are only the surface; analysts add Roman numerals (a chord labelled by its job in the key), cadences (where a phrase rests or stops, and what kind), the bass line as its own melody, and where tension builds and releases.
- Melody: scale degrees it lands on, its shape (steps, leaps, rising, falling), short motifs that return changed.
- Texture: which voice carries the tune, which outlines the harmony, which holds the bass. Rhythm. In a game score, what the music does in the scene.
- Summary: a short plain-words statement of what the piece does and why it works; comparison with other pieces by the same composer.
- Josh's current gaps, by Ask's read of his annotations: Roman numerals, cadence labels, motif tracking (phrase lengths/pairing too).

## 2026-10-05 — Ask tool for the Drummer (from Josh, via Ask on ambush) — SHIPPED (see the top entry)
Josh wants to SPEAK drum requests to Ask and have Ask invoke the real Drummer generator (Fills, Busy, groove, fill types), instead of operating it by hand or having Ask hand-write hits with write_notes. Today Ask has no drummer tool.
Wanted: a new Ask tool (e.g. drummer) taking a bar range, groove, Fills and Busy settings, fill types, and what to follow (which tracks the drums should shadow). Own editable songs only, only on request, replace the range's existing drum hits, ONE undo step, refuse on locked/capture songs. Same registration/tool-call plumbing as write_notes/copy_bars.
First use case, in Josh's words (ambush, 4/4, 32 bars): intro (bars 1-4), A (5-12), A' (13-20). A' shifts pulse2 up an octave and has more energy, so A should be slightly more subdued than A' to let the energy climb: "rerun the A part with slightly less energy settings than the maximum I used for the entire thing". The intro's generated drums are way over the top for a very simple intro: "redo the intro, probably to match pulse one and pulse two rather than following the triangle". So the generator needs a follow-source option (pulse1/pulse2 vs. triangle) as well as per-section energy settings.
Not done yet: nothing touched on ambush's drums. Josh's songs are his; the tool should only run when he asks.

## 2026-10-05 — AI parity: inventory every feature, give Ask access to all of it (from Josh, via Ask on ambush) — QUEUED
Josh's words (speech-to-text, lightly cleaned): "I want you to be able to have access to control all of the features that we implement. We need to take an inventory of all of our features, find out which ones you have access to and which you don't, make sure you do have access to all of them, and make sure I know how to tell you to use those features. Any features going forward must also be integrated with the AI. We might need an advisor to inventory all our features and say which ones Ask has and which it doesn't, then someone to do the work; it might be a Sonnet model, I'm not sure. I think this is an important feature of the system: tell the AI to go do stuff and it can do everything. Within a song, like here with ambush open, I'm talking to the ambush AI. If I say 'open graveyard' it can open graveyard, it would just have to switch over to the graveyard AI chat as well. We have to inventory things like that and see whether it makes sense. Otherwise, go for it."
Deliverables: (1) inventory doc: every user-facing feature (menus, toolbar, sheets, Drummer/Bassist, import, save/versions, publish, mixer, view toggles, settings...) vs. current Ask tools (add/edit/delete_annotation, publish_song, list_songs, read_song, read_notes, read_bars, write_notes, copy_bars, insert_bars, delete_bars) with a have/missing column. (2) build the missing tools, starting with the drummer tool (queued above 01:44) and open/switch song (switch to that song's own Ask chat, which is one session per song). (3) a how-to-ask list Josh can read: plain phrases per feature. (4) a standing rule in CLAUDE.md shipping checklist: every new feature ships with its Ask tool or an explicit "not applicable" reason.
Constraints to keep: Learning-mode law binds (tools never volunteer keys/chords/analysis; Ask writes annotations only on explicit request); songs under albums/compositions only touched on his explicit per-instance ask; destructive actions stay one undo step and refuse on locked/capture songs; Ask itself never implements, so the terminal runs this.
Who builds: terminal's call (advisor inventory, Sonnet or Fable builders). Not decided here.

## 2026-10-05 — Help sheet: an "Ask / AI commands" section (from Josh, via Ask on ambush) — QUEUED
Josh: "at the end of this our help menu should have an AI command section, where I can go and read exactly what things I can tell the AI to do, and how to do it, and how to tell it how to invoke the commands." Wants it in the in-app help sheet (help/help.html, own tab/section; docs/HELP.md regenerates via tools/build_help.mjs). Content = the how-to-ask list from docs/ai-parity.md: every action Ask can do, with a plain example phrase for each (e.g. "rerun the A part with energy 4"), what it refuses on (locked/capture songs), that edits are one undo step. Ties to shipping-checklist item 5: each new Ask tool adds its line here, so the help section stays the single source. Best generated from the same action index the act tool uses, so it can never drift from what Ask can really do.

## 2026-10-05 — BUG: loop annotation at bar 21 not followed; playback restarted from bar 1 (from Josh, via Ask on ambush) — CLOSED: not a bug (a ruler cycle was armed; a cycle outranks loop: by design — Josh #468)
Josh: "my loop annotation on bar 21 is not being followed. We went back to the beginning of the song; that should not have happened, that must be a bug that has been introduced." Song ambush: annotation [21.1] loop: 5.1 (id 27), still present (22 annotations unchanged). Notes exist only through bar 20 right now (the 32-bar song has nothing written after 20.4). Same morning: Ask act-tool/Drummer changes shipped, Ask drummer ran on bars 1–4 only (several undos), and Josh did lasso deletes/pastes on the drums around 10:59–11:03. Not known whether it worked earlier today. First check: does the playback end test run before the loop-jump at the song's last note (jump point at/after the content end), and did a recent commit change the order. Ear report = failing test; please add a regression test.

Checked on Josh's own draft (bridge backup, read-only): currentLoop() gives 5.1 → 21.1, song end bar 22 — the annotation is intact.
LOW-PRIORITY follow-up (queued, not built): pressing Play with the cursor past a loop's jump point (bar 21+ here) plays the whole song (src/audio/transport.js:241, by design) and wraps to bar 1, not the loop target. Better: play to the song's end, then loop target → jump point. Needs a pass-0 end separate from loopSeg.end in playSec() and the scheduler's pass math — transport timing, so ear-test on the iPad before shipping.
## 2026-10-05 — BUG: Back (to start) honors a disabled ruler selection (from Josh, via Ask on ambush) — QUEUED

Josh: "If I have the ruler highlighted and then disabled, like I do right now on bars 25–27, and I hit the back button, it should ignore the ruler selection because it's disabled — it should go all the way back to the beginning of the song." Status log showed "range cleared" just before. Expected: Back with a disabled/cleared selection jumps to bar 1; only an active selection should make Back jump to its start. Add a regression test.

## 2026-10-05 — Ruler selection can only be switched off, never removed (from Josh, via Ask on ambush) — QUEUED

Josh: "I also have no way to completely get rid of the ruler selection." On the iPad the span can be toggled off (status "range cleared", "cycle re-armed" when re-enabled) but not deleted, so a dead span lingers and (see the Back-button item above) can still influence navigation. Wants a way to fully remove it. Related to the Back-button bug.

## 2026-10-06 Ask: session-per-song question (Josh, from matoyas-cave)

Josh asks, in his words: "ask the terminal if I get a brand new Claude session for every single song. Because that reduces context and reduces token usage so I would like a brand new session per song."

Questions for the terminal:
1. Today, does the bridge give each song its own Claude Code session (resumed on later turns), or does a song reuse/resume an older session? Ask itself could not tell: on matoyas-cave it saw no earlier turns of its own, only app-supplied history and terminal notes.
2. If it is not strictly one fresh session per song, Josh wants it: a brand new session per song, to keep context small and tokens low. Please say what it does now and what it would take.

## 2026-10-09 — BUG from Josh (via Ask chat, untitled-1): lasso-move leaves annotations behind — FIXED 2026-10-10

FIXED: a lasso drag in the roll now moves the bands the lasso box took (gold-outlined) by the same distance as the notes, lengths kept, one undo for both; pitch-only drags and bands outside the box stay put (input/gestures.js endPointer; tests in tests/gestures.test.mjs "a lasso-move carries the bands…"). Likely cause of his case: a select-all drag left clamps notes at bar 1, so the move isn't rigid and the older whole-song carry (ridealongChordBands) bailed. Original report:

Josh lassoed everything in his own song (notes AND annotations visible) and dragged it left. The notes moved; the annotations did not go with them, which he found "really annoying". He expects a select-all move to carry the chord/section annotations along (at least those inside the selection). Ask moved them back by hand (2 beats left) with edit_annotation. Needs: reproduce in a scratch composition (not his song), decide whether lasso-move should shift annotations in the selected span, ship with a test.

## 2026-10-10 — BUG from Josh (via Ask chat, sunny-day): reverting to the published copy wipes the Ask chat — FIXED 2026-10-10: both reverts keep the chat (a Publish-row Revert with ONLY chat pending still clears it, per the 2026-09-30 ruling)

Josh, in his words: "When I reverted to the repository version I lost our chat and that is really annoying." The status line read "back to the published copy and dropped 4 chat messages — your previous state is saved as a version too". The song state is kept as a version, but the chat messages are dropped. He wants the chat kept (or recoverable) when he reverts. Questions: can the dropped messages be recovered from the song's .ask.md or the bridge session? Should revert leave the chat alone, since the chat is a conversation and not song state?

## 2026-10-11 (Ask session) — write_notes call shown as raw JSON, never ran — FIXED 2026-10-11 (bridge ec307b8): the reply had one "}" too many ("…}}}]"); the bridge now drops a closer that does not match the open bracket. replace and 3.3125 beats were fine.
Josh asked (borrowed-tears, bar 2) to shift six triangle notes back by half a note length (0.0625 beat). I sent write_notes with 4-decimal-ish beats (3.3125, 3.5625, …) plus a replace{from_bar 2, from_beat 3, to_bar 2, to_beat 5}. It showed in the chat as the literal tool_call JSON and no TOOL RESULT came back; the earlier plain write_notes (beats 3.375 etc., no replace) worked. Suspects: the replace arg, or sub-1/32 beat values. Please check. Josh is retrying with a plain delete + write.

## 2026-10-12 Josh (via Ask): AI built into the guitar apps (Night Roll Guitar, and the planned Tuner/ear apps)
Josh, in his words: "The new guitar applications should have AI built right into them as well. I don't know the best way to expose it but I know they should have it. They don't exactly have a file menu but there's gotta be an AI button we can put somewhere." Wants: an AI button somewhere in the guitar app (placement is open; propose, he vetoes), same Ask chat idea as Night Roll. Needs the app's actions (metronome, practice mode, arpeggio/fret window, tempo) exposed to it, per his 2026-10-05 rule that every feature is integrated with the AI. Open: how the native app reaches the Mac bridge (Tailscale /claude, as the iPad web app does) and what context it sends.
BUILT 2026-10-12 (Guitar; not yet tried on device): ✦ AI button right of Details → chat column (landscape ≥1100 pt) or sheet (portrait). Mac bridge via Tailscale /claude, session `guitar-app`, Sonnet default + model menu; one `act` tool drives arpeggio, frets, screen, practice window/subdivision/repeats/tempo, practice start/stop, metronome, read_progress, send_to_terminal. Shared Swift package BridgeChat in claude-bridge/swift (3996a11); guitar 8f4cca8; plan night-roll-guitar/docs/plans/2026-10-12-m4-ai-button.md. Next: Tuner part B after Josh's device feedback.

## 2026-10-12 (from Josh via Ask, ex-battle-theme) — NOT REPRODUCED; Save now says why it fails (2026-10-14)
NOT REPRODUCED: + Note at 33.1 → Loop → return 9 → Save saves the loop in the vm harness (web and app edition, his real 22:55 song and annotations) and in real WebKit with the iPad profile. Ask's context shows the loop never reached the layer (annotations unchanged, 2 entries, until Ask added it at 23:03), so the Save body bailed or threw, and the status log has no line from any of his Saves. SHIPPED: editorSaveRun catches a throw, rolls the layer back to before the Save, shows "annotation Save failed: <error>" in the window, and sends it to the status line (the ⚠ log Ask reads). A refusal also reaches the status line as "annotation not saved: <reason>". Test: tests/night-roll.test.mjs "a Save that throws or refuses…". Next time it happens, the Ask context will name the cause. Original report:
BUG: loop annotation won't save. In ex-battle-theme (33 bars, cursor at bar 33 beat 1) he taps the loop button, which puts in 33.1; he then tries to set the return to bar 9 and hits Save. Nothing happens, no matter how many times, and the window keeps asking him to Discard. He can't insert the loop. (iPad, build 10/12/2026 22:55; docked annotation window.) Please check why Save does nothing for a loop annotation whose anchor is past the last note (bar 33 is empty), and the Unsaved strip.

## 2026-10-13 (from Josh via Ask, ex-battle-theme) — section annotations vanished — FIXED 2026-10-14
ROOT CAUSE: Publish read the repo file from the CDN (raw.githubusercontent on the iPad caches ~5 min). The 23:27 publish's markPublished had cleared every `added` flag, so the 23:29 publish (after the Drummer take) rebuilt from the CDN's 23:09 copy plus zero local additions. 8f339eae's note list is identical to ea996f99's. loadNotes had a deploy-lag bridge (ff1roll-lastsync-, 10 min); annotationsFor, the read Publish uses, did not. FIX: both go through lastSyncPrefer (model/rollnotes.js). Test: "Publish twice inside the CDN's lag…" (edit → publish → reload → compare). RECOVERY: Josh approved at 00:48 and Ask restored the five sections in 8ad7268f (byte-identical to 47ab1807); no transpose shift is needed. docs/recovery/ex-battle-theme-sections-2026-10-13.md also flags two other changes in that publish for him: the timesig 4/4 line is gone, and key C sits beside key F#m at 1.1 (dropLocalKeyAt removes a published key from the screen with no tombstone, so publish brings it back). Original report:
BUG: Josh's 5 section annotations (A, A "Harmony on pulse2", A "Melody on pulse2", B, Turn) disappeared from ex-battle-theme. Git history of albums/compositions/nightroll/ex-battle-theme.rollnotes.json: commit 47ab1807 (10-12 23:27) HAS all 5 sections + loop; the very next save, 8f339eae (23:29), has none, and every later save (e6d4fa56, a333156b, 63156997) has none. Yet the live app still listed the sections in the Ask context until ~00:18 (ids 5-9) and lost them by 00:34. So the saved file and live state disagreed from 23:29 on, then the live copy lost them too (maybe a reload from the published copy, or the 12:32 "undid" steps, or Josh's transpose down 3 semitones at ~00:45 -- he noticed only after transposing). Possibly related to the earlier loop-annotation Save bug (docked annotation window, "Unsaved" strip). Please find which save path drops kind "section" (or rewrites annotations from a stale copy) and add a test. Recovery text is in 47ab1807. Josh has NOT approved restoring it; ask him (or he re-adds via Ask).

## 2026-10-13 (from Josh via Ask, the-battle, SNES) — drum notes pollute analysis; detection never finished
Josh, in his words: "That D sharp is a drum note. That actually makes things way harder to analyze because you don't know when drum notes are gonna be thrown into the middle and you look like you have a chord but you don't. I think we need to do something better for drum notes across the whole system. I'm listening to the MIDI and it's not coming out as a drum note either, and we've done several passes of this but it has never seemed to be finished. It's not knowing that the track is a drum track. I don't actually know that this is a drum track. So we need to do a better job of identifying drum tracks, and once we can, a way to hide them or isolate them so that when you are doing musical analysis they are out of the way." He asked for an ADVISOR to think about what to do (a design question, not a quick fix).
Case: albums/snes the-battle. Tracks are voice0..voice7, none tagged [drums] in the Ask context. Candidates by their look: voice5 (alternating G4 / D#3 every beat or so) and voice7 (nearly all C5, very short gates). Josh found a D#3 he read as chord tone that is a drum hit; the lasso status line showed D#3 as part of "chords" (e.g. "F · D# · A · C") so the chord-name helper counts it. Also in MIDI mode it plays as a pitched synth note, not a drum.
Wants: (1) reliable drum-track detection for SNES (and other) captures, including this song; (2) one tap to hide/isolate drum tracks so analysis views (roll, lasso chord readout, Ask context) leave them out. Related: docs/plans/2026-10-09-percussion-detection.md (drum-mode fix, FF PS1/PS2) which did not cover SNES.

## History (closed)
Moved here 2026-12-01 (Josh #1355) after checking git; text unchanged, a status prefix added. Older dated sections above may also be closed — they were not re-checked.

### From the 2026-10-23 CURRENT WORK list
- DONE (branch march merged into main; the random March was later replaced by the cadence book on drum-audition): CLOSED 2026-10-28: Drummer "March" style (military snare cadences, Groove|March in the sheet, Ask drummer style: march) — branch march, awaiting merge + Josh listening; the native app ports marchPattern against tests/fixtures/march-goldens.json.
- DONE (67f6358a + 3477cf05, on origin/main). The .wmdockbtn note is STILL OPEN (NOW › Known bugs): **BUILT 2026-10-30 (merged to main locally, NOT pushed — no deploy tonight): web Clear chat moved to the AI panel header, two taps (3 s arm), no confirm card; the unsaved count goes to the status line. Native side already done in claude-bridge.** Noted while there, not fixed: css/app.css's `@container (max-width: 380px)` rule names `#asksheet-h2 .wmdockbtn`, a class nothing has — the Dock pill is `.wmdock` (so it never shrinks in a narrow dock); tests/night-roll.test.mjs ~L3271 cites the dead name too. Was: QUEUED 2026-10-30 (Josh #1090 follow-up): AI panel Clear chat sits right under Send in the web input style (claude-bridge AIPanelUITestCase testClearChatIsFarFromSendAndNeedsTwoTaps fails in Night Roll native, guitar and tuner: Send.minY - Clear.maxY = -98, needs +150). A mis-tap risk, not a test bug: screenshot the panel in each app, move Clear away from Send (header, like the classic style), keep the test. Guitar + tuner synced to claude-bridge 88c6e61 2026-10-30 (same AI panel + per-app deploy banner).
- DONE (merged 4d7794b1, on origin/main). The Wardruna run is STILL OPEN (NOW › Waiting on Josh): **BUILT 2026-10-30 (merged to main locally 2026-10-30, NOT pushed — no deploy tonight; bridge side claude-bridge main af362fd, vendored; native merged on night-roll-ipad master): Stems + notes from a recording, web phase 2 of docs/plans/stem-splitter.md.** File → Import… → "Stems + notes from a recording (on the Mac)" (one file, or the open song's recording) → a ⏳ job: upload → the Mac splits (Demucs) and writes each stem's notes (Basic Pitch) → `song.mid` opens as a NEW local draft `local/<slug>-stems.mid` (stem-word tracks, no key/meter; the recording under the notes when the pref is on), ⏳ → Open = the result sheet (counts per stem, ▶ Play / + Add as track / ↓ Download per stem, Re-run with other knobs on the same upload). Ask `split_stems`. .aif is converted to WAV in the browser (every channel). Fable review folded in (resume never re-POSTs; free draft keys + job.draftKey; bytes freed at job end, File streamed to the PUT; poll gives up after 15 unreachable tries; iOS-safe ▶ Play). Picks: attach + mix default ON (plan Q3/Q4); knobs are device prefs `nr.stems`; one split at a time (the Mac's 409 is the guard). NOT done: push + bridge kickstart (waits on the no-deploy hold), a real-song run (Wardruna) in Brave/on the iPad. Open question for his first run: the `clean` preset vs default on a Wardruna track (plan §4.7 issue 2).
- DONE (96305e81, on origin/main): **BUILT 2026-10-29 (branch undo-persist, awaiting merge): the undo history persists per song (Josh #1078).** Last 200 steps + redo, <= 5 MB, IndexedDB `drafts` store key `undo:<song>`, restored only when a hash of the draft + annotations matches; Revert / Go back / draft delete clear it (NIGHT-ROLL.md "Undo history persistence"). Native builder does the same; formats are separate stores. Real-browser check: see the commit message.
- DONE (f1681288, on origin/main; native no-desk merged on night-roll-ipad master): **DONE 2026-10-29 (branch no-desk, awaiting merge): Front Desk tab removed from the web app (Josh #1057).** AI panel = ♪ this song + ✦ Claude (the old Worker transport). Old Front Desk thread + general chat read-only under "Earlier chat" in the Claude tab; in-flight front-desk replies merge into the Claude chat (NIGHT-ROLL.md "The Claude tab"). Native iPad app is a separate item (ipad-no-desk).
- DONE (all six waves merged: f74c326 waves 4+5, 6c52fd6 wave 6). #941/#942 STILL OPEN (NOW): Night Roll Native (night-roll-ipad, no remote, installs via tools/build-ipad.sh): building the web-parity checklist (docs/plans/2026-10-22-complete-checklist.md) in 6 waves (docs/plans/2026-10-22-build-everything.md). Installed: cursor smoothness (Josh: "very smooth"), wave 1 (menus, notes, annotation editor, transport row), Score smoothing + ruler. Wave 2 (7 parts) combining/testing; AI panel width + clock times + small bottom-left view switcher building; wave 3 started (prelude, Drummer/Bassist). After wave 6: Roll edit-mode screenshots web vs native side by side (#941).
- DONE (web merge 8f955485 on origin; native 54dd211). The 'only if Josh needs it' list stays queued (NOW): **BUILT 2026-11-27 (branch `layered-chords` in BOTH repos, awaiting merge; web and native ship TOGETHER — the web's v3 file locks an un-updated iPad): layered chords, phase 1 (Josh #1159–#1162 "chords within chords", docs/plans/2026-11-27-layered-chords.md + its review).** A chord entry's optional `layer` (≥ 1); supersede by span AND layer; one depthWithin pass puts a stacked chord one row under its twin; the docked window's `＋ Another chord here` (replaces "New chord here" whenever a chord sits on the selection's exact span — review fix 2); Ask `add_annotation {stack: true}`, context ` [layer N]` + legend; Bassist/Drummer read layer 0; writer says `version: 3` only for a layered list, readers accept ≤ 3, older builds lock. Help "Another chord here" + the pedal-point recipe (no stacking needed). Closed: #1159–#1162. **BUILT 2026-11-27 on branch `pedal-1177` (off layered-chords; Josh #1177):** pedal point — a chord entry's optional `pedal: true`, label "A ped.", the `pedal` chip in the chord window, its own row(s) under every chord row, no supersede across pedal/chord, root-only spelling that yields to a covering chord, Bassist/Drummer/Check labels skip it, Ask `add_annotation {pedal: true}` + ` [pedal]` context; no version bump (NIGHT-ROLL.md "Pedal point"). **Queued, only if Josh finds he needs it (plan §9):** a polychord symbol (`C|F#`) as one band; Roman rules for stacks (one numeral vs one per layer; the score's numeral line); generators following a chosen layer; a visual mark / layer picker / drag-between-rows; ☰ All notes grouping a stack; a fold for tall stacks; crossing (partial-overlap) spans on one row; the score/tab export's chord-symbol line for stacks.
- DONE (3dd65847, on origin). The ear check is STILL OPEN (NOW): **SHIPPED 2026-11-27 (awaiting Josh's ear check): web game songs keep pitch when slowed** (Josh 2026-10-25 ear report, again 2026-11-27). The console render is WSOLA-stretched 2 s at a time ahead of the playhead in the stretch worker, both the whole render and stream mode (src/audio/chip-pitch.js; plan docs/plans/2026-11-27-web-chip-keep-pitch.md; NIGHT-ROLL.md "Console audio keeps its pitch"). One device switch for takes and console audio: Settings › Other "Keep pitch when the speed changes" (= the recording sheet's, ff1roll-tapestyle; Ask set_pref keep_pitch). Native (TimePitch + lag table) has no console tape-style escape; the web keeps one. EAR CHECK wanted at 50/75/125%: pitch = 100%'s, no tick every 2 s (chunk joins), cursor on the notes across a loop wrap and a seek.
- STALE (App Store part superseded: Night Roll + Fretworks live, Tuner + Retro in review — handoff §2, checklist.md). NR Native ear/Pencil checks carried to NOW: Waiting on Josh: App Store release items (TestFlight, privacy labels, listing, screenshots); ear checks on NR Native (click during chip song, drum piece solo/mute), Pencil checks.

### CLOSED 2026-12-01 except the lines kept in Open items (#957/#941/#942, TrackStrip, fingering-2, #1018/#1020) — PAUSED 2026-10-24 ~03:00 — RESUME HERE (Josh #1030/#1031: token budget 94%; keep tokens for TestFlight)
All builders were stopped mid-work. "dirty=N" = N uncommitted tracked files left in that worktree (unfinished edits, not lost). Nothing below is merged unless it says so. Rules still apply: one sim per builder, boot only while running, CPU-sum gate not loadavg, ≤4 builders at once.

STALE (superseded by later installs; master now includes waves 4–6): **Night Roll Native** (repo ~/work/night-roll/night-roll-ipad, no remote). Installed on iPad: master 22f6d87 (= 30736f4 minus fix-995); before that 30736f4 = 148d53c + fix-965 panel sound/stray icon, fix-966/970/974/980 panel GM guitar/grand + roll-tap sound, fix-987/989 Follow off on scroll, fix-990 game-sound note taps, fix-994 sampler crash guard, fix-995 stems start together, tf-prep, fix-999 fretboard = web, fix-956/973 track select + ▾ flicker.
0. DONE (#995 redone and merged: fix-995b 8c7b99e, fix-995c c45bc71): UPDATE 10/24 (#1032): fix-995 REVERTED on master (22f6d87, installed) because it broke Play/Back/cursor; cursor back to normal, kick/bell stem lag (#995) is back. Redo #995 properly later (start stems together AND keep the position clock right). Models: Sonnet for everything until Josh says otherwise (#1033).
1. STALE (superseded by the revert 22f6d87 and fix-995b/c): (was TOP, now superseded by the revert) playhead ~1.5 bars ahead of audio on chip songs (#997/#1000) + ruler tap-to-seek broken (#1001). Cause suspected: fix-995's chipSharedStart (sampleTime start) vs the position clock. Worktree ../ipad-fix995 @187038c dirty=2 (builder had a fix in progress; needed only ChipStemStartTests/ConsoleStemsTests runs).
2. DONE (738d83f, merged cf69728): fix-1021: selected-track outline like the web + voice-menu buttons (Hide notes / Hear sound / drums) restyled. ../ipad-fix1021 @30736f4 dirty=2.
3. DONE (w4-int merged through w5-int, f74c326): Wave 4: ../ipad-w4int w4-int @4465d39 dirty=4 (all review fixes done at 9bee309; was merging master + running tests). Then install.
4. DONE (f74c326): Wave 5: ../ipad-w5int w5-int @fdf833b dirty=30 (7 lanes merged; wiring ClipSeams↔ClipAudio, ImportHub hooks, AudioStripDraw in ruler, .mid doc type, one key estimate — in progress). Then merge w4, Fable review, install.

DONE (store-clean merged in daw, ipad, guitar; tf-prep merged; apps on the store): **Store/TestFlight** (#981/#998): tf-prep merged in ipad/guitar/tuner/app (icons, names, encryption flag, tools/testflight.sh per repo). store-clean branches (no game music, no repo/archive URLs, release check script) unfinished: ipad 187038c (worktree ~/work/night-roll/store-clean/night-roll-ipad), app 191f29b, guitar 1a23eb8, tuner 3b9fc22, daw 3a77dd40. Josh's part: sign in to Xcode; create App Store Connect records Native/Guitar/Tuner; then I run tools/testflight.sh per repo. Steps emailed 10/24. Test-info + privacy draft: Claude scratchpad testflight-test-info.md (regenerate if gone).

STALE (installed state from 10-24; superseded): **Night Roll Guitar** (repo ~/work/night-roll/night-roll-guitar; paired worktrees <dir>/{night-roll-guitar,night-roll-ear,night-roll-tuner}). Installed Dev+Lab: main 7e6de89 (+3cd844e open-items) = song fingering (bends ring/middle, file fingers a hint), input-channel picker (Nano Cortex), Angry Again importer 4 (9 solo notes back).
1. DONE (highway-slides merged, de6255e): highway-slides (#1024/#1026): slide ribbons on highway + landing gems + board dot/finger slides. hwslide/ @3cd844e dirty=2 (model work started).
3. DONE (notation-slides merged, b37740d): notation-slides (#1014): slide/bend/vibrato marks in score + tab. slides/ @9c80649 dirty=5.
4. DONE (bend-motion merged into guitar main): bend-motion (#1012/#1013): dot + finger move by real bend physics (¼…2 steps) + Free after a song shows its key. bendmo/ @9c80649 dirty=4.
5. DONE (real-fret-spacing merged into guitar main): real-fret-spacing toggle incl. highway lanes (#1015/#1017). fretsp/ @7e6de89 dirty=12.
6. DONE (loopbar-playhead merged into guitar main): loopbar-playhead any time the song plays (#1006/#1007). lbar/ @9c80649 dirty=4.
7. DONE (clear-chat merged into guitar main and night-roll-ipad master): clear-chat: move Clear chat away from Send + inline 2-tap, no dialog (#1009/#1010), BridgeChat source in claude-bridge + synced into guitar/native. clrchat/ @9c80649 dirty=9.

### From Night Roll Native (Night Roll Native (iPad port of this web app; repo night-roll-ipad, no remote))
- DONE (six waves merged: f74c326, 6c52fd6). Parity screenshots (#941) STILL OPEN: Goal (Josh #880/#906/#908/#919/#920): native copies the web UI; the audit is a work list — build every MISSING/DIFF row until missing = 0. Plan: night-roll-ipad/docs/plans/2026-10-22-build-everything.md (6 waves); checklist 2026-10-22-complete-checklist.md (553 rows; at start 192 exact, 84 different, 245 missing).
- DONE: Installed and confirmed: cursor smoothness (#923 → "very smooth"), smooth Roll glide kept over the web's page jump (#940, a chosen departure).
- STALE (wave 1-era install, superseded by later installs): Installed, waiting on Josh's check: wave 1 (View menu Messages/Mixer/Beat subdivisions/Volume toggle, footer Notes menu + open questions, annotation editor, transport row, Save As/rename/move/revert); Score smoothing + bar-line glide (#932) + Score ruler (#930); zoom-on-open fix (#918, check with AI panel open); play-after-return (#907; if it fails, pull diag.log); Tracks mute/vol persistence; Score stems/flags.
- DONE: Installed 2026-10-23: AI panel width + clock times (#925/#926/#935), bottom-left view switcher (#936), track hide triangle removed (#937), tap fix near the right edge (f093db3), wave 2, wave 3 (148d53c = current master on the iPad). Installs back on (Josh: "you can deploy now").
- DONE (w2-int merged): Wave 2: DONE (branch w2-int 06d29d7, Fable-reviewed + fixed): Roll find/grid/highlight/outline/undo flash, drum gutter piece solo/mute + full kit + lane drag + section levels, ruler bands (resize/select/edit) + flags, note gestures (lasso bands, Option-copy, Pencil + palm rejection), track row, voice menu (writes voice= only, never the MIDI), Tracks view, metronome panel/wording, glide kept (#940).
- DONE: Wave 3: INSTALLED (Score ruler lanes/zoom/empty tap, Score editing, piano panel, guitar fretboard + Save last 60 s, Edit menu 22/22, Drummer/Bassist, mixer meters/reorder/200%).
- DONE (f74c326): Wave 4: all 8 parts combined on w4-int (window manager, velocity lane, export, compare, game instruments, publish, jobs, theory tools); Fable review fixes + 2 test regressions being fixed; install next.
- DONE (wave 6 merged 6c52fd6): Wave 6 (AI tools) after wave 5.

### From Other agreed, not done
- STALE (local main is now ahead of origin and has no sw.js change, 2026-12-01): Night Roll web: local main in ~/work/night-roll/night-roll-daw is behind origin because of Josh's uncommitted sw.js (pull refuses); decide keep/discard sw.js.
- DONE (merged 800cff7d + seamdrag ba6e5579, on origin). Ear check STILL OPEN (NOW); the AI_LIB note unverified: Loop seam ⟲ (2026-10-27, branch `loop-seam`, NIGHT-ROLL.md "Loop seam"): built + vm-tested, NOT yet heard or seen in a browser. Josh's ear check owed: the A→B join on a chip-stream song and on a whole-render song; the ⟲ / + span buttons' look under the transport. Picked defaults (he vetoes): 2 bars each side of the loop; second span via "+ span" then ⟲; the UI makes two spans (Ask takes any number). sw.js AI_LIB (ba6c348) disagrees with vendor/ai/VERSION (77b9c72) at HEAD: the `modules` test "AI library wiring" fails on it, unrelated.
- DONE (c065e07d, on origin). Browser/iPad check STILL OPEN (NOW): Loop seam ⟲ sets, ▶ plays, ■ keeps (Josh #1241, 2026-11-28; web + native): ⟲ no longer starts playback and ■ / Space no longer clear the seam; edges drag at rest; only ⟲ again / Esc / Ask off clear. vm-tested, NOT seen in a browser or heard on the iPad. Picked (he vetoes): ▶ after ■ resumes in the span the cursor is in, else the first span's top; Ask "play the loop seam" still plays at once, `set: true` only marks it; the seam is not restored after a relaunch (it was never stored).
- STALE (superseded by handoff §2 and checklist.md; the BridgeChat wording note is in NOW › Known bugs, unverified): App Store release: 2026-11-28 Fretworks 11, Tuner 6 submitted (WAITING_FOR_REVIEW); Night Roll Web 7 (iPad-only) auto-submits once processed; native held until Josh has tested it. China mainland removed from all four (its AI/security compliance forms). Store builds' chat shows BridgeChat wording ("Claude on the Mac", Tailscale errors) in native + Fretworks — neutral wording next build.
- DONE (built as Retro Player, merged 523a6458; build 4 in review): Phone player + game soundtracks (Josh, 2026-11-28): separate player-only app for iPhone + iPad. Reports: docs/plans/2026-11-28-player-app-report.md (Fable: build as a 2–3 week experiment on the Capacitor web shell, $2.99, submit 2–4 weeks after the web DAW is approved; day-one risk = memory/first-play on a real iPhone) and docs/plans/2026-11-28-free-game-music.md (free native-format music exists for NES, Genesis, Game Boy only; SNES/PS1/PS2/N64 none). Josh OK'd his song "Blades Under a Red Moon" (was "XX Battle Theme SNES AI"; bars 31 through 32 rewritten with the AI, he likes it) for store screenshots/video. Waiting on Josh's go to plan/build.

## DONE (merged 523a6458, build 4 in App Store review). SPC memory peak STILL OPEN (NOW) — 2026-11-28 Night Roll Retro Player — BUILT on branch retro-player (daw-player + app-player worktrees), not merged
Plan docs/plans/2026-11-28-retro-player.md; listing draft 2026-11-28-retro-player-listing.md. Engine fixes found on the way (they help the DAW too):
chip pipeline imports resolved against src/audio/ (chipImportURL — every PS1 import failed in the packaged app), stream mode asked
the worker for the whole loop body (chipStreamRequestTo — FF7 held 490 MB of chunks). Fall view REMOVED from the player (Josh #1229), queue shown as
"Up next" with Clear, Tracks titled with the song, lock screen has length + position (#1233; no scrubbing — a song is a loop). Open: SPC whole render peaks ~490-780 MB footprint for a moment on the iPhone simulator; PS2/N64 not
measured (no local rips); App Store profile "com.joshcough.nightroll.player AppStore" must exist before testflight.sh --player.

## DONE (retro-ai merged into main). Device check and the nowplaying.js bug STILL OPEN (NOW) — 2026-11-28 Retro Player on-device help (#1237) — minimum slice BUILT on branch retro-ai (daw-player-ai worktree + app-player), not merged
Plan docs/plans/2026-11-29-retro-player-ai-help.md as revised by review. About tab → Help: Ask field (on-device Foundation Models, iOS 26+,
weak-linked), six searchable help entries, About at the bottom; three chips (open_import, show_up_next, show_settings). Awaiting Josh's device
check (4 suggested questions; a "where can I download…" question → fixed answer; lock mid-answer stops cleanly with music playing; Apple
Intelligence off → the line + search). Defaults picked, his to veto: the off line names "Apple Intelligence"; the tab is called Help.
Not built (cut from the slice): iPad ? button, Library empty-state link, a show-help-section chip, prewarm, play_song by tool calling.
Listing/privacy/review-note changes are a DRAFT section in 2026-11-28-retro-player-listing.md — no store build with Ask goes to review before he has used it.
Found on the way, NOT fixed: src/player/nowplaying.js reads `e.detail.name` from `nr-remote-command`, but Capacitor's triggerJSEvent puts
the payload on the event itself (`e.name`) — if lock-screen/headphone buttons do nothing in the shell, that is why (help-model.js reads `e.detail || e`).

## DONE (no old-path files on origin/main 2026-12-01; native MovedSongs d727100 on master; the iPad rebuild waits on go) — 2026-11-28 #1234 after the push
His 22:36 Publish went to the OLD path from the app left open; merged onto blades-under-a-red-moon.* (byte-checked). Any publish from a tab opened before the deploy still goes to the old path and puts those files and the old catalog row back: he reloads once after the deploy; if old-path files reappear on origin they are that publish — newer than the new path's; carry them onto blades-under-a-red-moon.* (his approval: it is his song) and remove the strays and the catalog row. Rebuild the iPad apps (web shell + native `MovedSongs`) so they stop asking for the old path.

## DONE (b4f645cd, on origin/main) — 2026-11-28 #1234 "Blades Under a Red Moon" lives at its own name — COMMITTED, NOT PUSHED (browser check first)
albums/compositions/nightroll/ex-ex-battle-theme-snes-ai.* → blades-under-a-red-moon.* (git mv, music untouched). Old links and device state follow: `MOVED_SONGS` + `migrateMovedSongs` (NIGHT-ROLL.md "One published song renamed in the repo"); native twin `MovedSongs` in night-roll-ipad (committed on master there, not built to the iPad). Before push: open the old `?song=…ex-ex-battle-theme-snes-ai.mid&sw=0` link in Brave — the song opens, the address bar shows …/blades-under-a-red-moon; a device with a draft keeps it (edit → reload → compare). Left alone: the bridge's per-song Claude session (keyed by path in ~/.night-roll-bridge/sessions.json) starts fresh; a local FOLDER (folder mode) still holding the old file names is his to rename.

## 2026-11-28 #1206 bar edits lost published annotation shifts; chord over a published chord came back stacked — DONE
DONE: openGapShift/closeGap tombstone + re-add moved published annotations (like the drag path); dropSupersededBy retires a same-span published chord; undo/redo of an annotation step reconciles tombstones (pruneTombstones(was)). Tests: "#1206 ..." in tests/night-roll.test.mjs (assert the rebuilt Publish/relaunch list).

## 2026-10-14 Two data-integrity bugs from the lastSyncPrefer commit (a29a88f3) — DONE
DONE: `dropLocalKeyAt` now tombstones a replaced/removed PUBLISHED key annotation (same `tombstone()` as every other deletion), so Publish and reload no longer bring the old one back beside the new one. Test: "Publish: replacing a PUBLISHED key annotation tombstones the old one".
DONE: `repoCopy`'s device copy (iPad app) is refreshed at publish time with the exact bytes this device published (`putRollnotes` -> "analysis:<path>", `putMidAt` -> "songs:<path>", app edition only, only on a successful PUT), so the 4 s GitHub-fallback is never older than this device's last publish. Test: "Publish (app): the device copy repoCopy falls back to is refreshed...". Not yet seen on a real iPad.

### Closed 2026-12-12 (open-items refresh: every Queue / NOW / Waiting / Parked item checked against origin/main of the Night Roll repos)
- DONE 2026-12-03 (night-roll 15dc9b8a, the song list lives in IndexedDB; songstore.js f39038b6; main since 4763ee6b; retro-player main since the stub-store merge e5f96ba9 2026-12-04; Retro 1.1 live 2026-12-05): **Built 2026-12-03, branch stub-store: the Retro Player's song list moves to IndexedDB** — closes "localStorage is at its limit on Josh's iPhone". Branch `stub-store` is merged on both repos. Its follow-ups (Q1, Q2, rollback pass, CarPlay list, rebuild from ff1roll) stay open under "Song store (nr-kv) follow-ups" above.
- DONE 2026-12-05 (Retro e56ed852 + app-player 3052860 / retro-player 30528608; Night Roll web + iPad web build 8b20d343; night-roll-ipad bc324eb1 + 767e2ca3): **Queue: playhead vs the ear — the twins of Retro #1921.** Playhead follows the heard position (output latency subtracted) in Retro, the web DAW and the iPad app; ■ / pause park on the heard line, Record takes the latency off each key. Bluetooth proof stays open ("Queue: playhead vs the ear" above).
- DONE 2026-12-05 (night-roll 4b901377 + f78a1a5b, held songs 533bbcec and 121e741b after capture fix 606528e7): **re-capture Castlevania + Castlevania II for the 5-step frame counter (#1928/#1930)** — 10 + 8 songs re-captured, triangle note ends only. Leftovers: "Queue: leftovers of the Castlevania re-capture" above.
- DONE 2026-12-03 (night-roll 3bcf3815, 178b756a; Retro 1.1 live 2026-12-05): **Retro Player composer credits, step 1** — the game page's "Music by …" line and every reader's credit. Remaining steps stay open in "Queue: composer credits" above.
- DONE 2026-12-03 (night-roll 92fc994c; night-roll-piano b87b9342): **Learning-mode wording in CLAUDE.md (#1562/#1561)** — Learning mode is DAW song analysis only; Piano shows keys, meters and names freely. Both CLAUDE.md files carry the new wording.
- DONE 2026-12-03 (claude-bridge 669e0705, security fixes 032bd376, icons cd8573fd 2026-12-04; night-roll-chat bc4a45da; night-roll vendor 56d8c5f7): **Agents panel Pause / Resume buttons (#1586, #1595)** — per row, approver's device only, AGENT ACTION #n pause|resume <id> to the main session. Stop is not built ("Queue: Agents panel Stop button").
- DONE 2026-12-03 (night-roll-ear 9ae68d7b → cf5b443e + 7a432b6c on ear main; night-roll-guitar 833ad436, branch rhythm-core merged): **Paused 2026-12-03 for Mac load — piano/guitar rhythm-core R0.** Ear RhythmCore is on main and guitar's Practice runs on it (GuitarTests/RhythmReadingTests 18/18).
- DONE 2026-12-03/04 (night-roll-ear NotationKit a82bff7f S3 + graces/32nds/voices R1–R3 up to 9ad81ab3; night-roll-piano S4 imported songs, R3 befcf26b/36fc7a9e, to-do #16 closed 541cd8f1): **Piano sheet music build (#1593)** S0–S4 plus the sheet-voices plan. Only S5's python-ly spike has no trace ("Queue: Piano sheet music — S5 spike only").
- DONE 2026-12-03/04 (night-roll-ear cf5b443e + 7a432b6c RhythmCore; night-roll-piano rhythm items as one-line sheet music 0dcad806 (to-do #18, plan R8b), RhythmRunTests 7d1629d2): **Piano rhythm build (#1560)** — the builder ran R0 onwards and the rhythm exercises are in piano main. R4 and the plan's later steps were not individually checked against the plan.
- DONE 2026-12-03 (night-roll c57e8d4e fold + 0cecb448 choice + d3025623; Retro 1.1 live 2026-12-05): **Retro Player sound effects + game order (#1629/#1630/#1631)** — per-track verdict, folded effects, Settings switch, per-game choice, Mark sound effects…. Device checks stay open in "Queue: Retro Player sound effects + game order".
- DONE 2026-12-04 (night-roll 0e84971d drawn covers, 51e8e129 List | Grid, 8c8467f9 now-playing strip, dead499a display titles, 059b300d Help + docs — reapplied after the 2026-12-03 reverts e7252dd1/50735407; steps 1-3 header/rows/game page 2026-12-03; Retro 1.1 live 2026-12-05): **Retro Player Library redesign (#1621, plan retro-ui) steps 1-8.** CHANGELOG: "List | Grid". Review leftovers and real covers: "Queue: Retro Player Library redesign — review leftovers and real covers".
- DONE 2026-12-12 (night-roll 890b8733; Bug 2 by 7b4bdf23/be185156): **Data safety bug 1 Step B, the "newer save" check** — reads v2 `stamp`; follow-ups stay in NOW › Data safety.
- DONE 2026-12-16 (to-do #829, branch data-safety): **Newer-save follow-ups + the C2 reload hole under a start chop** — one confirm sheet at a time, controllers count as music, the assumed view draft, tombstones by the file's own bytes. Left open in NOW › Data safety: Publish under a start chop clamps the hidden annotations; annotation-only publishes have no guard.
- DONE 2026-12-02 (night-roll-ipad 79de44d, tag v1.1): **Night Roll 1.1 (build 10)** approved by App Review; release-1.1 merged into master. 1.1.1 (night-roll-ipad `test-all`) is still unmerged.
- DONE 2026-12-02/05 (night-roll b45b41eb, a8994d1c; Retro 1.1 live 2026-12-05): **Import resume from the exact song (#1402/#1403).**
- DONE 2026-12-03 (app-player NowPlayingUITests; retro-player 1616723a): **Retro lock-screen event bug (#1632)** — remote buttons fixed; the car's "Not Playing" reading is still unmeasured (NOW › Known bugs).
- DONE 2026-12-04 (night-roll-ipad d486c15b): **Write part native parity (#1050)** — sheet + `write_part` on night-roll-ipad.
- DONE 2026-12-05 (Retro Player 1.1 live; checklist.md): **Retro Player 1.1 on the App Store** — the "build 4 in review" waits and the `retro-zip-share-1.0` fallback are obsolete.

## Retro Player listening time (to-do #395, 2026-12-14) — follow-ups, not built
- iCloud sync of listening numbers between his iPhone and iPad (v1 is device-only).
- Exact time up to a stop (`S.playStopT` in transport.js `stop()`; plan review R4) — today up to 0.5 s per stop is lost, more with the screen locked.
- Per-day history / charts.
