# Release checklist

**The only thing that still needs Josh: say "release" when Apple approves each app**
(or tell Claude to release them automatically). Everything marked (optional) can be skipped.

Everything left before every app is out. Claude keeps this current and
checks items off as they finish; Josh reads it instead of asking "what's next".

**Josh** = only Josh can do it. **Claude** = Claude does it, no input needed.
Apple's review itself usually takes 1–2 days after submitting, so "released
today" really means "everything submitted today".

App Store states read 2026-11-29 from App Store Connect; no Apple replies yet as of 2026-11-30.

## Night Roll Tuner: waiting for Apple's review

- [x] Listening fix (it dropped to "Listening" mid-note), build 7
- [x] Review video + notes, submitted (says the app is free)
- [ ] Apple approves: Claude tells Josh; Josh says "release tuner" (or it goes out automatically)

## Night Roll Fretworks: LIVE on the App Store (approved 2026-11-30, released automatically)

- [x] Submitted
- [x] Approved + live: https://apps.apple.com/app/night-roll-fretworks/id6826748497
- [ ] (optional) **Josh:** review video: a lesson or two
- [ ] **Claude:** put the video on the website and add its link to the review notes
- [x] Apple approved: Claude told Josh

## Night Roll Retro Player: 1.0 (build 6) waiting for Apple's review; 1.1 (build 7) prepared

Testing on Retro Dev:
- [x] Import screen: a card per album, a bar per song, titles up front
- [x] Deleting the playing album stops it
- [x] Retro Dev opens on the iPhone (cert trust fixed)
- [x] Lock screen shows the Retro Player icon + the song name (Josh confirmed)
- [x] Opens on Moonlight Sonata (fresh install, simulator)
- [x] Zoomed all the way out shows the bottom key (C1 fits)
- [ ] (optional) import list glides instead of jumping
- [ ] (optional) Help tab: ask "How do I import files?"

Getting it to the store (all **Claude** unless marked):
- [x] Merge the Retro Player work into main (1578 tests pass, pushed)
- [x] App Store screenshots (made-up song names only, muted) — upload 01, 03, 04, 05; not 02
- [x] Store listing text + review notes ($2.99)
- [x] Retake the website's Retro screenshots; update the press kit
- [ ] (optional) **Josh:** review video: import, then playback
- [x] Josh said "submit retro"
- [x] Build 3 uploaded
- [x] App Privacy: "Data Not Collected" (Josh)
- [x] Store listing: text, screenshots, review notes, $2.99, age rating 4+
- [x] Build 3 submitted, then pulled: it had the slow-play/rapid-Next bug
- [x] Build 4 (the fix) submitted, then replaced by build 6
- [x] **Claude:** build 6 (1.0): today's fixes (web 1bbff1fd), check-release OK, archived; on the iPhone as "Retro Store Test"
- [x] **Josh** said yes; build 6 uploaded and swapped in: WAITING FOR REVIEW (submitted 2026-12-02 20:06 EST)
- [ ] Apple approves 1.0 (goes live by itself)
- [x] **Claude:** 1.1 build 7 prepared (app-player b762094, web f2afc08a incl. the Originals voice change): version set, web changes in app-player CHANGELOG, What's New written (no game titles), check-release OK on the signed archive, no CarPlay entitlement; NOT uploaded
- [ ] **Claude:** when `stub-store` lands on web main: its CHANGELOG line into app-player, rebuild the archive + check-release (one step)
- [ ] **Josh:** "testflight retro" (build 7 to the "Josh only" group), then after 1.0 is approved "submit retro 1.1"

## Night Roll (native iPad app): LIVE on the App Store (approved 2026-11-30, released automatically) — https://apps.apple.com/app/id6826748263

- [x] Store-ready settings merged (your Mac AI connection still works)
- [x] **Claude:** Release check on the current build (help chat text has no console names)
- [ ] **Claude:** tests on the current build — targeted tests: no test.sh in night-roll-ipad; Release build compiles
- [x] **Claude:** App Store screenshots (Blades Under a Red Moon, display only)
- [x] **Claude:** Store listing in the new "Retro music studio · DAW · AI tutor" wording
- [x] **Claude:** Review notes
- [ ] (optional) **Josh:** review video: import, play, show the AI
- [x] Store build installed on the iPad as "NR Store Test" (no TestFlight)
- [x] Zips in native import (several at once, each its own album)
- [x] Native import matches Retro: zips, many systems at once, every album + song in Jobs
- [x] Josh tested import in NR Store Test (zips, many systems, Jobs view; an FF6 song plays)
- [x] Josh said "submit native"
- [x] Build 9 uploaded
- [x] App Privacy: "Data Not Collected", published (Josh)
- [x] Store listing: text, screenshots, review notes, $4.99, age rating 4+
- [x] Build 9 submitted: WAITING FOR REVIEW
- [x] Apple approved; released automatically

### Night Roll 1.1 (iPad, branch `release-1.1` in ipad-release-1.1, base 46547a8, build 10)

- [x] **Claude:** release branch cut, version 1.1 / build 10, CHANGELOG under 1.1, What's New in Resources/ReleaseNotes.md (About › What's new + site change log)
- [x] **Claude:** Release check (tools/check-release.sh) passes on release-1.1
- [x] **Claude:** Drummer fixes, About change log and the first-note fix cherry-picked; check passes
- [x] **Josh:** said "good to deploy" (2026-12-01)
- [x] **Claude:** upload build 10 (tools/testflight.sh 10 from release-1.1; App Store Connect only, no testers)
- [x] **Claude:** version 1.1 created, What's New set, build 10 attached, submitted (tools/asc/submit_update.py): WAITING FOR REVIEW
- [x] **APPROVED 2026-12-02** (eligible for distribution). release-1.1 merged into night-roll-ipad master (79de44d), tagged v1.1. Next: 1.1.1 from test-all (safety Versions, Threnody GM levels, mic resume, auto groups).
- [ ] Apple approves
- [ ] **Claude:** merge release-1.1 to master after approval

## Website (nightrollapp.com)

- [x] Night Roll Web removed (native only)
- [x] New wording: "Retro music studio · DAW · AI tutor"
- [x] Tuner review page with video
- [x] New Retro screenshots
- [x] App Store badges for all four apps ready on site branch `app-store-links`
- [ ] **Claude:** put the badges live once all four apps are released
- [ ] **Claude:** review pages for Fretworks, Retro Player, Night Roll as their videos come in

## Marketing (with James, meeting 2026-12-02)

Full list + transcript are private, outside this public repo:
`~/work/night-roll/business/2026-12-02-james-marketing-todo.md`.
- [ ] **Josh:** App Store Connect user for James (App Manager); GitHub access to the site repo; send him the transcript; how-to videos to his Drive folder; list 25 people for reviews
- [ ] **Claude:** listing device check, website search basics, promo-code steps, how-to video package, transcript email draft

## Loose ends

- [x] Night Roll Web withdrawn from review
- [ ] "Night Roll Legacy" (com.joshcough.nightroll), an old app record that
      was never submitted: Claude's default is to leave it alone (it's invisible
      to customers); **Josh** says "remove legacy" if you want it gone

## Last, after every app is submitted

- [x] Retro Player: when zoomed all the way out, a small gap + line under C1
      (and at the top) so the end of the keyboard is obvious (branch `c1-margin`, on Retro Dev)

## Next release (built on branches; nothing merges until Apple answers)

Merge order after the apps are released, one at a time:
- [x] (shipped in build 6) Streaming for SNES/NES/Game Boy + no fake notes + ⏮ restarts + scrub bar + game order + imports resume (web branch `scrubber`, which holds `stream-all-chips` and `c1-margin`; on Retro Dev, Josh testing)
- [x] (shipped in build 6) Retro shell KeepAwake; app-player's real main is `retro/main`
- [ ] Native streaming + album export (night-roll-ipad branch `next`; on NR Native Dev)
- [ ] Album export + one zip, web (branch `export-albums`; owed: Brave check at phone width)
- [ ] Connect your AI, "Paste a key" (built: web `byo-ai`, iPad `byo-ai`, Fretworks `guitar-byo-ai`, claude-bridge `byo-ai`; owed: one real key test — **Josh:** a few dollars of credit or a free Google key)
- [x] "Night Roll apps" section in every app — mascot, one line, price, View in App Store (built: branches `more-apps` in tuner, guitar, ipad (off `next`, local), web (off `scrubber`); screenshots in iCloud › Night Roll Demo Albums › Night Roll apps screenshots)
- [ ] Merge `more-apps` per app with that app's next update
- [ ] Each app's next App Store description gets an "Also from Night Roll: …" line
- [ ] Then: Retro + native 1.1 to Apple; web updates itself from main

Website (site branch `app-store-links`, goes live with the badges):
- [x] "Supported systems" list (NES, Game Boy, SNES, Genesis, PS1, PS2, N64) + not-affiliated line
- [x] NES/Game Boy: "keep the .m3u playlist or tracks show as numbers" everywhere they appear
- [ ] **Claude:** look at the pages in Brave before they go live

Videos + demo albums (nothing posted; Josh decides what goes on YouTube):
- [x] Demo albums: Lantern Keep (NES), Pocket Tides (Game Boy), Glass Meridian (SNES) — branch `demo-albums`; in iCloud › Game Music › Night Roll Demo Albums
- [x] How-to v2 "Import your songs" (57 s, real app in the simulator) — same iCloud folder
- [ ] **Claude:** v3 import + "Scrub and loop" + "Track names" (recording)
- [ ] (optional) **Josh:** listen to the demo albums; watch the videos
- [ ] Later: "Connect your AI" and "Export an album" videos, once those ship

## Before the trip (Friday 2026-12-04)

- [ ] **Josh:** fewer approval prompts: paste the rules in docs/permissions-setup.md (2 min at the Mac)

- [x] Mac stays awake (sleep off); bridge + Tailscale come back by themselves
- [x] Josh-only TestFlight groups exist ("Me"; Retro "Josh only")
- [x] Trial build: Retro build 5 to "Josh only" via TestFlight; Josh installed it away from home (2026-11-30)

## After launch (not today)

- EU: set up the EU trader (DSA) status if you want Night Roll + Retro sold in the EU (both off there now, plus China)
- (optional) Retro Player → Pricing and Availability: turn off "available in new territories" to match Night Roll (API can't)

- Retro Player: album pictures (from the zip, or "Choose picture…"), favorites
- Retro Player: background capture worker
- Retro Player: the "too long for this device's memory" message shows its numbers (length, MB) so a wrong refusal is easy to spot
- Fable audit: go through web, Retro and native and list everything that should be extracted into shared code (import first) so features can't drift; plan it, then build
