# A game-music PLAYER app for iPhone and iPad: build it or not? (research, 2026-11-28)

Read-only research for Josh. Nothing in any repo or App Store Connect was changed. Sources at the end. "Guess" marks my judgement where I found no data. The pricing report (pricing-report.md, same folder) is not repeated here; this report leans on it for the store mechanics.

## The short version

- **Build it, but as a cheap experiment, not a product bet.** The market for iOS game-music players is tiny: every player on the App Store together has collected about 1,500 ratings in 15 years, and the two modern ones (Legacy Music Player, Modizer) are free. A $2.99 player will not make meaningful money (guess: under $100 a month even if it goes well). What it CAN do is put the Night Roll name on iPhones, where the DAW cannot go, and show the one thing no competitor has: you see the notes while the song plays.
- **Base: the Capacitor web shell, not the native Swift app.** The web app already has a phone player (Listener mode: on screens under 500 px it hides every editor control and leaves roll + transport), background audio already works in the shell, and the chip emulators are the same JavaScript either way. The native app is iPad-only SwiftUI with no iPhone layouts at all; it also runs the chip emulators through a hidden web view, so it buys no audio advantage. Rough effort from the web shell: **2 to 3 weeks** to a submittable v1. From the native app: **months**.
- **Separate app, yes, with care.** Call it something that says "player" (people search "game music player", not "DAW"). Submit it only after Night Roll Web clears review, with a review note that says it is a listening-only edition for iPhone; the 4.3(a) "same app under several Bundle IDs" rule is the one real review risk, and three sibling apps make it worse.
- **Price: $2.99 paid upfront at launch.** Simplest, undercuts GaMBi ($4.99, the only paid survivor), does not look like a toy. If downloads are near zero after 60 days, switch to free + $2.99 one-time unlock (needs StoreKit code through the shell, 2 to 3 days). Do not launch free: a free app with no audience just gets zero-revenue downloads and you learn nothing about willingness to pay.
- **Cannibalization is a non-issue on iPhone and small on iPad.** On the phone there is no DAW to cannibalize; it is a new audience. On the iPad, someone who only wants to listen was never going to buy a $4.99 piano-roll DAW. Put an "Open in Night Roll" link in the player's About and it becomes the funnel.
- **The engineering risk is real and specific:** Night Roll does not play chip files the way a player does. It first captures the file (emulates the whole song to get the notes), then renders the audio to memory, then plays. Every competitor plays instantly and streams the emulator live with almost no memory. On an iPhone (less RAM, a smaller web-view memory ceiling than the iPad) this must be measured before anything else is built. NES/Game Boy/SNES should be fine (NES renders about 400x real time); PlayStation and N64 are the question.

---

## 1. Market: who is already there

Checked on the US App Store this week unless noted. "Ratings" is the all-time count Apple shows.

| App | Price | Ratings | Formats | Last update | What it has | What users say |
|---|---|---|---|---|---|---|
| **Legacy Music Player** (Gabe Castro) | Free (donation link) | 5.0 from 16 | VGM, NSF, SPC, GBS, NSFE "and dozens more" | 1.0.6, days ago; launched ~Oct 2025 | iPhone, iPad, Mac, Vision; library by composer/game; playlists, shuffle, loop; CarPlay; MP3/WAV/M4A export; WAV stems; a Discover tab with a podcast AND an online "LMP Archive" with a Top 100 of downloaded games | "The definitive way to play retro game music on your phone", "feels like a modern music app". No complaints visible yet |
| **Modizer** (YoyoFR) | Free + tips $1.99/$4.99/$9.99 | 4.4 from 91 | "1,100+ formats", every console you have heard of | 4.8, days ago; updated continuously since 2010 | Direct browsing of Modland, HVSC, VGMRips, Snesmusic.org etc. inside the app; Milkdrop visuals, oscilloscopes, **a piano-roll effect**; playlists; background; CarPlay; AirPlay; FTP; Siri | Praised for breadth; "riddled with too many crashes and bugs", "playlist functionality unusable", "database update takes FOREVER" |
| **GaMBi** (David Ventura) | **$4.99** | 4.5 from 43 | NSF, GBS, SPC, VGM, HES, KSS, AY, SAP | 1.5.0, Aug (2026?), iPad added then; on sale since 2014 | 60+ licensed pack-in tracks, channel toggle, EQ, Audiobus, playlists | Channel split praised; "promo video makes it seem like it comes loaded with classic tracks" (it does not); interface complaints on the old version |
| **RMP: Retro Music Player** (Stephane Denis) | Free + $4.99 Premium | 5.0 from 1 | MOD/XM trackers + NSF, SPC, VGM | 1.3.0, Oct 2026 | Repeat count, channel mute, EQ, playlists, iPhone fold layouts | Too new to tell. Listing says plainly: "does not include copyrighted music. Please import your own module files." |
| **RetroTune** (Tsuyoshi Terasaki) | not shown (free-tier charts) | 0 | NSF, NSFe, SPC, GBS, VGM/VGZ, S98, HES, AY, KSS, SAP | released May 2026 | ZIP/7z/RAR/RSN import, Files references, per-track selection from multi-track files, playlists, background | None yet |
| **Square Waves** (Alex Busman, open source) | Free, 20 tracks/day; $2.99 Premium | 3.7 from 34 | NSF, VGM, GYM, GBS, SPC, AY, HES, KSS, SAP | 1.2.6, Oct 2021 (abandoned) | Channel isolation, M3U, archives | "will never successfully add a zip", "songs remain in the UI but playing them does nothing" |
| **SnesMusic** (Joseph Pinkasfeld) | Free; format unlocks now $0 | 3.3 from **1,300** | RSN/SPC, NSF, GBS, VGM, PSF, USF, GSF, 2SF, HES | 5.1, May 2015 (abandoned) | Background, lock screen, AirPlay, playlists, cover art, "download in Safari" | "music sounds very faithful"; "Anyone could just download a song for any console" |
| **PlaystationMusic** (same dev) | Free + $3.99 all formats | 4.1 from 28 | PSF/miniPSF + the same list | 4.7.2, Mar 2014 (abandoned; "needs to update to work with your iOS") | same as above | "your device is too slow to play this song" |
| Audio Overload (Richard Bannister) | Free | too few | 34 formats | 2.3.3, Jan 2025 | **Mac only**; speed/pitch, WAV export | "Still the best video game music player!" |

Android, for scale: **Rewamp** (Google Play, updated Oct 2026) browses HVSC/Modland/VGMRips in-app, "1,200+ formats, live visualizers"; **Droidsound-E** is the long-running open-source one. Desktop: foobar2000's Game Emu Player (kode54, archived 2020; the 64-bit "Game Music Emu Decoder" revival, 2024) and the browser player chiptune.app are what the community actually uses.

**What this table says**

1. **The category exists and is allowed.** Nine players, three updated this month, one launched a year ago and one in May 2026. Apple has approved chip-music players continuously since 2010, including ones that download from third-party archives (Modizer, Legacy) and ones that unlock formats by IAP.
2. **It is small.** All-time ratings across every iOS player: roughly 1,500, and 1,300 of those belong to one free 2010-era app. GaMBi, the only paid one that survived, has 43 ratings in 12 years at $4.99. Apple's rough rule is 1 rating per 50 to 100 downloads for a paid app (guess, from common ASO lore), so GaMBi is in the low thousands of lifetime sales. Nobody is getting rich here.
3. **The two live competitors are free and good.** Legacy Music Player is exactly the "modern music app" Josh describes, free, with CarPlay and a curated library; Modizer is the kitchen sink. A paid newcomer has to be visibly different, not merely nicer.
4. **The gap is visual.** Only Modizer draws anything note-like (a "piano roll FX" buried among Milkdrop presets) and its reviews are about crashes. Nobody shows the music as a readable piano roll with per-track colors, mute/solo, and a playhead. That is Night Roll's whole identity and it is undefended.
5. **Smaller gaps:** per-channel mute is praised wherever it exists (GaMBi, Square Waves, RMP) and Night Roll has it per track already; loop count and fade (RMP has repeat count; Night Roll loops forever); honest listing wording about "import your own" (RMP, GaMBi's reviewer complaint).

**Demand signals (rough)**

- r/gamemusic: ~137K members (third-party count, approximate). KHInsider (the big MP3 soundtrack site, not chip files): about 7 million visits a month (Semrush, Oct 2025) with 12-minute sessions, which says people listen to game music a LOT, mostly as MP3s. VGMRips: ~4,400 packs, ~73,000 songs, 164 volunteer rippers. Zophar's Domain and snesmusic.org numbers I could not get.
- The honest reading: the audience for game music is large; the audience that handles **chip files** (NSF/SPC/etc.) rather than MP3/Spotify/YouTube is a hobbyist slice of it, and that slice already has free tools. A player that only takes chip files is selling to the slice. The piano roll is what might pull a few people from the big audience ("I want to see how that song works").

## 2. App Store risk

**The rules, verbatim where it matters** (App Review Guidelines, read 2026-11-28):

- **4.7**: "Apps may offer certain software that is not embedded in the binary, specifically HTML5 and JavaScript mini apps and mini games, streaming games, chatbots, and plug-ins. Additionally, retro game console and PC emulator apps can offer to download games. You are responsible for all such software offered in your app, including ensuring that such software complies with these Guidelines and all applicable laws." 4.7.1 to 4.7.5 add rules for apps that OFFER such software (filtering, an index of what is offered, age gating).
- **2.5.2**: apps "may not download, install, or execute code which introduces or changes features or functionality of the app".
- **4.3(a)**: "Don't create multiple Bundle IDs of the same app." **4.3(b)**: "Don't submit apps that are indistinguishable from what's already widely available."
- **5.2.1**: "Don't use protected third-party material such as trademarks, copyrighted works, or patented ideas in your app without permission, and don't include misleading, false, or copycat representations, names, or metadata." **5.2.3**: "Apps should not facilitate illegal file sharing or include the ability to save, convert, or download media from third-party sources ... without explicit authorization."

**How it applies to a player that imports the user's own files**

- A player that opens files the user puts in Files is in the same position as any MP3 player: nothing is downloaded, nothing is offered. 4.7's extra rules (index, age gating) bite only if the app OFFERS music to download. Keep every catalog, link and "browse archive" feature out; Legacy and Modizer got away with in-app archives, but each one is a 5.2.2/5.2.3 argument waiting to happen and you have no need for it.
- An NSF or GBS file does contain console code that your emulator runs. That is exactly what a ROM is, and since April 2024 Apple has approved ROM-loading emulators (Delta) and said emulators that load ROMs are allowed "so long as the apps are emulating retro console games only". Nine chip players, several from before 2024, were never bothered about this. Reviewers have, however, rejected some emulators for "containing copyrighted video game files" when the reviewer believed the bundle shipped ROMs, and the MAME4iOS developer reported a reviewer demanding that the app only run ROMs the developer owns. So: **ship nothing but your own or licensed files**, and say so in the review notes.
- **Wording and pictures to avoid**: no console maker names, no game titles, no box art, no screenshots of recognizable commercial soundtracks (the Night Roll store builds already enforce the maker and game-name scan in check-release.sh; keep it). Describe formats by their file extensions ("NSF, GBS, SPC, VGM, PSF, PSF2, USF"), which is how every approved competitor does it. Avoid "emulator" in the listing; "plays the original sound-chip data" (Legacy's phrase) is accurate and reviewer-friendly. Screenshots only from homebrew whose license allows it (the other agent's list); credit each in the app's About, with the license. Do not write "all your favorite soundtracks" next to a picture of one.
- **Precedent for the model you want**: RMP's listing ("RMP ... does not include copyrighted music. Please import your own module files"), GaMBi (60 licensed pack-in tracks plus import), Square Waves ("build your library by adding your own files"). All approved, all iPhone. Night Roll's own store builds already follow this (three public-domain starters, import only).
- **The 4.3 duplicate risk is the one that is yours specifically.** Night Roll Web and Night Roll native are already two editions; a third app from the same code is what 4.3(a) describes. What makes the player defensible: a different name, a different purpose (listening, not editing), different screenshots (phone, a library screen, no editor), and the fact that it runs on a device class the DAW does not. Submit the DAWs first; if the web DAW is approved, the player's review note can say "a listening-only edition of our DAW for iPhone; the DAW is iPad-only because the editor needs the screen". If Apple pushes back under 4.3, the fallback is free and costs nothing: make Night Roll Web universal and let Listener mode be the phone player inside the DAW listing (see section 4).

## 3. Product: what v1 is, what to cut, what to add

**What a player needs that the DAW already has** (all in src/, shipped and tested):
- Chip import for NSF, GBS, SPC, VGM, PSF, PSF2, USF via the Import hub, with multi-track files turned into an album (one song per track) and the game's own loop points honored.
- Authentic chip audio (the console's own voice, per-track buffers), per-track mute/solo/volume/color, speed control that keeps pitch, album play with Prev/Next and wrap, background playback in the shell (UIBackgroundModes audio + the WebKit playback-session fix, confirmed by ear 2026-09-28), PWA install, Listener mode (phones under 500 px become roll + transport), no account, no server.

**What a player needs that the DAW lacks** (new work):
1. **A library screen.** Games as the top level, tracks under each, composer/system if the file has it (NSFe, SPC and PSF tags carry titles; plain NSF often has only a game name and a count). Recently played, search. This is the whole front door; the DAW's File > Open list is not it.
2. **Playlists and a queue**, shuffle across games. Album play exists but is one game at a time.
3. **Lock-screen / Control Center / headphone-button controls.** Not present today. In the web shell this is either `navigator.mediaSession` in WKWebView (works in Safari; in a WKWebView one Ionic report says the title shows the app name, so budget for a native bridge) or the Capawesome Media Session plugin, which uses MPNowPlayingInfoCenter. Half a day to two days; must be tested on a real phone.
4. **Loop count and fade-out.** Today a song loops forever at its loop point. A player needs "play N loops then fade" (foobar2000's default is 2 loops, 10-second fade) and a per-song override. Small.
5. **Archive import** (zip, 7z, RSN, and PSF sets with their library file). Every competitor takes archives; Night Roll's hub takes loose files and has a "multi-file chip sets" plan. A zip reader in the browser is a day; 7z/RAR is more and can wait.
6. **Instant play.** This is the big one. The DAW's path is import, capture (emulate to get notes, a background Job), render audio to memory, then play. A listener taps a track and expects sound in under a second. Options: play the stream-mode renderer live while the capture runs; or render only the first loop immediately and the notes in the background; or accept a progress bar on first play per track and cache the result. Decide after measuring on an iPhone (see Risks).
7. **A phone layout pass.** Listener mode exists, but the transport, the LCD, the speed slider and the track chips were designed for iPad widths; open-items already lists "iPhone top-row treatment (chips unreachable on phones)". Portrait and landscape both need eyes on a real phone.
8. **CarPlay, AirPlay, sleep timer, EQ:** cut from v1. AirPlay comes for free from the system audio route; CarPlay needs an entitlement request to Apple and a separate UI; skip until someone asks.

**What to cut from the DAW** (hide, do not remove; the shell packages the same src/):
- File menu except Import and Open; Edit menu; note editing and all gestures that create or move notes; annotations, chords, key, sections (keep showing them if a file has them, never editing); Drummer, Bassist, recording, audio tracks, MIDI input; Publish to GitHub, Versions, Save & Commit; Export score/MusicXML/tab; Score view (keep roll and maybe Fall view, the Synthesia-style one, which is pure eye candy and fits a player); Mixer window, Tracks view, window manager, docks; the AI panel entirely (its wording and permission strings were already a review problem); Learning/Normal mode switch (a player never names keys anyway).
- Keep: roll, playhead, pinch-zoom, per-track mute/solo/volume/color, speed, loop seam, the instrument library (game instruments), Help (rewritten, short), Settings (audio only).

**Which base**

| | Capacitor web shell (night-roll-app) | Native Swift (night-roll-ipad) |
|---|---|---|
| Phone support today | Listener mode exists; shell's Debug config already builds for iPhone+iPad; Release was set iPad-only on 2026-11-28 only because "a phone is too small for the editor" | TARGETED_DEVICE_FAMILY = 2 everywhere; 189 Swift files, 40k lines of iPad layouts; no phone layouts |
| Chip audio | JS emulators in a module Worker | the same JS emulators in a hidden WKWebView (ChipRenderer.swift), output handed to AVAudioEngine |
| Background audio | shipped and confirmed | shipped (UIBackgroundModes audio) |
| Lock-screen controls | needs a plugin or bridge | native MPNowPlayingInfoCenter, a day |
| Store status | Night Roll Web submitted; the packager's --store guard already strips site links and game names | held until Josh tests it |
| Effort to a player v1 | **2 to 3 weeks** (guess): device family + layout pass 3 to 4 days, library + playlists 4 to 5 days, lock screen 1 to 2 days, loop/fade 1 day, archive import 1 day, instant-play work 2 to 5 days, store listing/screenshots/help 2 days | **2 to 3 months** (guess): every screen needs a phone layout; the editor is woven through Player.swift (79k chars) and TracksView |

The web shell wins on every row except lock-screen controls. A later native player could reuse the native app's AudioHost and ChipRenderer, but that is a second project.

## 4. Business

**Price.** The category's prices: free (Legacy, Modizer, Audio Overload), free + $2.99 to $4.99 unlock (Square Waves, RMP, PlaystationMusic), $4.99 paid (GaMBi). Josh's $3 to $5 range is the top of the market. Recommendation: **$2.99 paid upfront** at launch. Why not $4.99: GaMBi has shown what $4.99 buys (43 ratings in 12 years), and the DAW editions should stay the expensive ones. Why not $3.99: no tier between $2.99 and $4.99 means anything to a buyer here (guess). Why not free + unlock from day one: it needs StoreKit through the web shell (2 to 3 days the pricing report already costed), and with no audience a free app only produces downloads that tell you nothing; a paid launch tells you whether anyone values the piano roll. Switch to free + $2.99 unlock if 60 days bring under ~50 sales (guess at the threshold). If it goes free later, the free part should be the player with the roll and the unlock should be playlists, loop/fade settings and the Fall view; never hide the roll, it is the ad.

**Cannibalization vs funnel.** Josh's point is the deciding one: the player is iPhone AND iPad; the DAW is iPad-only because the editor does not fit a phone. So:
- On iPhone the player competes with nobody of yours. Every sale is new.
- On iPad a $2.99 player sits beside a $4.99 DAW. The buyer who wants to listen was not a DAW buyer. The buyer who wants to study or edit sees the roll in the player and finds "Open in Night Roll" in About. Expect a few player buyers to go on to the DAW, not the reverse (guess).
- Family Sharing and the App Bundle (pricing report section 1) apply: a "Night Roll Studio" bundle could include the player only if it stays paid.

**Separate app vs a player mode in the existing apps.** Three honest options:
1. **Separate "player" app (recommended, Josh's instinct).** Pros: searchable name ("game music player"), a listing whose screenshots are a phone and a library, a price point that does not undercut the DAW's listing, a clean story for the 4.3 reviewer ("listening-only edition for iPhone"). Cons: a third sibling raises the 4.3(a) risk; one more listing, privacy page, help, and build to keep up.
2. **Make Night Roll Web universal again and let Listener mode be the phone player.** Cheapest: flip TARGETED_DEVICE_FAMILY back to 1,2 (check-release.sh currently forbids it), add iPhone screenshots, no new listing. Cons: the phone buyer pays $4.99 for a DAW listing that shows an editor; the listing cannot be found by "player" searches; the iPad listing's screenshots and description get muddier. Keep this as the fallback if the player is rejected under 4.3.
3. **Player mode inside the native app.** Not available: the native app has no phone layouts.

**Apple 4.3 with three related apps.** Said plainly: Apple has not published a count; the risk is a reviewer looking at Night Roll, Night Roll Web and a player from the same developer with the same roll in the screenshots and calling it spam. What lowers it: different names (not "Night Roll Web Player"), different first screenshot (a library, a phone), a description that never says "a version of Night Roll", and the order of submission (DAWs approved first, so the player's note can point at them as different products). What raises it: submitting all three in the same week, or rejection of the web DAW as a duplicate of the native one (then the player is the second duplicate, not the first). The pricing report's advice stands: native first, web a few days later, and now the player a few weeks after both.

## 5. Recommendation

**Build it**, as a 2 to 3 week experiment from the Capacitor web shell, after Night Roll Web is approved and before or alongside the native app's release. Treat it as marketing that might pay for itself, not as revenue.

**Base:** night-roll-app (the web shell) with a new bundle ID and a new app name that contains "player" (name options are Josh's call; avoid "Night Roll" + "Web" + "Player" stacking). The packager grows a `--player` flag beside `--store`: EDITION "player" hides the editor the way Listener mode already does, and the store guard keeps scanning for maker and game names.

**v1 scope (nothing else):** import of NSF/NSFe, GBS, SPC/RSN, VGM/VGZ, PSF/PSF2 sets, USF sets, MIDI; zip import; library (games > tracks, recently played, search); playlists + queue + shuffle; piano roll with per-track mute/solo/volume/color and the playhead; Fall view as the second visual; loop count + fade with a default of 2 loops; speed with pitch kept; background audio; lock-screen controls (title, game, play/pause/next/prev); About with the homebrew credits and an "Open in Night Roll" link; a one-page Help. Three to five homebrew soundtracks bundled as the demo library, with their licenses in About.

**Measure first (before the library screen):** on an actual iPhone (the oldest Josh wants to support), import one NSF, one SPC set, one PSF set and one USF set; time first-play per track and watch memory. If PS1/N64 cannot start inside ~3 seconds or stay under the phone's web-view memory ceiling, v1 ships NES/Game Boy/SNES/Genesis only and says so; that is still more than Legacy lists on its front page.

**Price:** $2.99 paid; revisit at 60 days. Not in the App Bundle until it has ratings.

**Launch order:** Tuner and Fretworks (in review now) → Night Roll Web (auto-submits) → native Night Roll when Josh has tested it → **player** two to four weeks after the web DAW is approved, with the review note: "A listening-only app for iPhone and iPad. It plays sound-chip music files the user imports (NSF, GBS, SPC, VGM, PSF, USF, MIDI) through our own emulation and shows the notes on a piano roll. It ships no third-party music; the bundled demo tracks are from freely licensed homebrew games, credited in About. It offers no downloads and links to no archive. Our iPad-only DAW, Night Roll, is a different product (editing, annotation, export)."

**Top 3 risks**
1. **Nobody buys it.** The whole category has ~1,500 ratings in 15 years and its two live leaders are free. Expect tens of sales a month, not hundreds (guess). Mitigation: keep the build to 2 to 3 weeks, reuse everything, and count it as the iPhone presence the DAW cannot have.
2. **The engine is a DAW engine.** Pre-rendered chip audio (600 MB app budget, PS2 songs killed the iPad web view before stream mode) and capture-before-play are the opposite of how a player works. On a phone this could mean slow first play or crashes on PlayStation/N64 files. Mitigation: measure on day one; ship the consoles that pass; stream mode for the rest.
3. **App Review calls it a duplicate (4.3) or an emulator (4.7/5.2).** Three sibling apps with the same roll invite 4.3(a); any console name or recognizable soundtrack in a screenshot invites 5.2. Mitigation: submit after the DAWs are approved, distinct name and screenshots, formats by extension only, homebrew-only media, the review note above, and the universal-Night-Roll-Web fallback if rejected.

Smaller risks: lock-screen controls in a WKWebView may need a native bridge (budget 2 days); the homebrew demo library must actually be licensed for redistribution and credited; the player's listing must not re-introduce the AI wording that the DAW builds are already scrubbing.

---

## Sources

App Store listings (read 2026-11-28)
- Legacy Music Player: https://apps.apple.com/us/app/legacy-music-player/id6765572326
- Modizer: https://apps.apple.com/us/app/modizer/id393964792
- GaMBi: https://apps.apple.com/us/app/gambi-chiptune-player/id840190547
- RMP: Retro Music Player: https://apps.apple.com/app/id6759274536
- RetroTune (via mwm.ai listing data): https://mwm.ai/apps/retrotune/6761366162
- Square Waves: https://apps.apple.com/us/app/square-waves/id1502166212
- SnesMusic: https://apps.apple.com/us/app/snesmusic/id363451148
- PlaystationMusic: https://apps.apple.com/us/app/playstationmusic/id497395843
- Audio Overload (Mac): https://apps.apple.com/us/app/audio-overload/id1512000244
- Rewamp (Android): https://play.google.com/store/apps/details?id=com.rewamp.app
- foobar2000 Game Emu Player / Game Music Emu Decoder: https://www.foobar2000.org/components/view/foo_gep ; https://www.foobar2000.org/components/view/foo_input_gme
- Cirrus Retro (open-source iOS player in progress): https://github.com/millerx/cirrusretro-ios ; nesdev thread on NSF players for iOS: https://forums.nesdev.org/viewtopic.php?t=15626

Apple rules and precedents
- App Review Guidelines (4.3, 4.7, 2.5.2, 5.2.x quoted above): https://developer.apple.com/app-store/review/guidelines/
- Apple permits retro console emulators, ROM loading allowed (Apr 2024): https://www.macrumors.com/2024/04/17/what-to-know-about-iphone-app-store-emulators ; https://www.macworld.com/article/2290431/apple-now-allows-retro-game-emulators-in-the-app-store.html
- PC emulators added to 4.7 (Aug 2024): https://www.macrumors.com/2024/08/01/app-store-review-guidelines-pc-emulator-apps/
- iGBA removed under 4.3 and 5.2: https://www.macrumors.com/2024/04/15/apple-further-explains-igba-removal/
- "Containing copyrighted video game files" rejections: https://developer.apple.com/forums/thread/812910 ; repeated 4.7/2.5.2 rejections: https://developer.apple.com/forums/thread/823129
- MAME4iOS and the "only ROMs the developer owns" demand: https://reverttosaved.com/2025/02/10/apple-vs-emulators-part-937493-mame4ios-vs-apple-idiocy-about-roms/ ; PPSSPP review stall: https://ppsspp.org/blog/stuck-in-app-store-review

Demand
- r/gamemusic size: https://thehiveindex.com/communities/r-gamemusic/
- KHInsider traffic (Semrush): https://www.semrush.com/website/khinsider.com/overview/
- VGMRips statistics: https://vgmrips.net/

Lock-screen controls from a web view
- Capawesome Media Session plugin (MPNowPlayingInfoCenter): https://capawesome.io/docs/plugins/media-session/
- Ionic report of "Ionic App" shown as title on iOS: https://forum.ionicframework.com/t/controls-always-showing-ionic-app-while-playing/244560
- Media Session API: https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API

Repo facts used (read-only)
- /Users/joshuacough/work/night-roll/night-roll-daw/README.md (format list); NIGHT-ROLL.md: "Listener mode" (~L2765), "Background playback" (~L7753), "Chip render in a Worker" and memory budget (~L1086), "Album play" (~L3458), "Import hub" (~L9813), "Console audio keeps its pitch" (~L9436), NES render "~400x realtime" (~L1405); src/audio/chip.js (CHIP_BUDGET_APP 600 MB); css/app.css body.listener rules (~L559); open-items.md L78 (the phone-player idea) and L77 (store status).
- /Users/joshuacough/work/night-roll/night-roll-app: capacitor.config.json, ios/App/App.xcodeproj (TARGETED_DEVICE_FAMILY Debug 1,2 / Release 2), tools/check-release.sh L92 (iPad-only rule, 2026-11-28), AppDelegate.swift (AVAudioSession .playback).
- /Users/joshuacough/work/night-roll/night-roll-ipad: project.yml (TARGETED_DEVICE_FAMILY 2), Sources/ChipRenderer.swift (chip emulation in a WKWebView), Sources/Capture.swift, Sources/Edition.swift; docs/plans/2026-10-21-native-ipad.md in the DAW repo.
- Prior pricing research: /private/tmp/claude-501/-Users-joshuacough-work-night-roll-night-roll-daw/a4958f26-0bf2-4041-841a-225ace0d49db/scratchpad/pricing-report.md ; draft listings: store-listings.md in the same folder.
