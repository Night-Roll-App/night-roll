# Restart handoff — 2026-12-01 (Josh rebooting the Mac for Q58)

Replaces docs/plans/2026-11-28-restart-handoff.md. Read this first after the reboot.

## 1. Bring things back (in order)

1. Bridge: `curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8787/v1/terminal?since=0"` → 200. Else `launchctl kickstart -k gui/$(id -u)/com.nightroll.bridge`. Tailscale comes back by itself.
2. Watcher (background, timeout 7200000): `zsh ~/work/night-roll/claude-bridge/tools/term-watch.sh` — one copy (`pgrep -fl term-watch`). Relaunch after every exit.
3. Check Q58 is gone: launch NightRollNative in an iPad simulator once (or run one app-hosted test class). If it still crashes in `AVAudioEngine.mainMixerNode` → `_ReportRPCTimeout`, it's not the reboot's fault — say so to Josh.
4. Brave + claude-in-chrome: reconnect via the extension icon if tools fail.

## 2. Standing state

- **DEPLOY HOLD (Josh #1332)**: no pushes to night-roll-daw main (it deploys the web), no iPad installs, no Apple uploads — until Josh says go. Work continues on branches.
- **App Store**: Night Roll + Fretworks LIVE. Tuner + Retro Player (build 4) waiting for review. Watch Gmail for Apple mail. On a Tuner/Retro approval: tell Josh, put the site badges live (site branch `app-store-links`), tell him he can post the announcement.
- Josh's to-dos at the Mac: paste docs/permissions-setup.md (permissions + SubagentStop/SessionEnd hooks); this reboot (Q58).

## 3. Waiting for "go" (morning test)

**One combined test build** (Josh #1346), track groups LAST so it can be reverted alone:
- Web: night-roll-daw branch `test-all` (worktree ~/work/night-roll/test-all), head 80494baa = track-groups commit; below it drum-audition merge 773f5c45, song-switch 30d1a1bd, main.
- Native: night-roll-ipad branch `test-all` (worktree ~/work/night-roll/ipad-test-all), head bb5c748 = track-groups commit; below: audio-session merge aa7dd49, drum-audition 218b374, song-switch, rc-1.1 (844e1d9).
- On go: install native with `env -C /Users/joshuacough/work/night-roll/ipad-test-all env IPAD_UDID=00008132-000241910269001C tools/build-ipad.sh` (background). Web: decide with Josh whether test-all merges to main or he tests the branch.

**main, unpushed (push on go)**: 2c133852 Q58 note, 2b8f8283 how-to video plan, 27e1506e/3b60d9cc Q58 notes, **a1d0e6c9 player ship-guard fix** (drops the "Claude Code" dictation fix-up; `package --player` failed on main since 690e70c4).

**Web fixes on their own branches (pushed)**:
- `boot-stall` 8fd4eae — app no longer stalls at "didn't finish starting" when module fetches fail (retries main.js, then a cache-busting reload). Small, standalone; good to merge first. Note: CI/Playwright serve with `python3 -m http.server` (5-connection backlog) — the cause of the drops.
- `retro-zip-share` a835f930 (off local main) — a .zip shared/opened into Retro imports as albums. Same fix commit also on `scrubber` 49311cbd (1.1) and `retro-zip-share-1.0` ec3f4969 (off 4fe2a7a4 = build 4's web code, for a 1.0.x if review rejects). CHANGELOG will conflict once if both retro-zip-share and scrubber merge — keep one line.

## 4. What's in the test build (what Josh should check)

- **1.1 (rc-1.1)**: stream handoff fix, Settings full screen + light checkboxes, dictation fixes (phase 1: repeat guard, word list, fix-ups, last words on Stop), stale-card fix, plain Play + ruler band + "catching up…".
- **Song switching phase 1** (one merged song list; ✕ says what it does). Native picker never seen on screen — Q58.
- **Drum cadence book** (phase 2 + Fable review fixes): 15 cadences, simpler/busier/more like this, AI takes. Try on threnody-2: March, bars 1 through 8, Next; listen for long-short-short-short and triplet dirge.
- **Audio session (native)**: app no longer stops YouTube at launch; YouTube stops a playing song and it stays stopped. Device risk: first Play after launch must sound with the right instruments.
- **Track groups** (proposal B, artifact https://claude.ai/artifact/PpHUXafhRqFpM1auHaprRo): select chips → Group…; ◆ group chips; automatic Drums group for 2+ drum tracks (nothing written). List of 911 songs: docs/plans/2026-12-01-songs-with-several-drum-tracks.md (on web test-all). Native multi-track mute/solo may take several undos.

## 5. Owed after the reboot

1. **Native app-hosted tests on ipad-test-all** (never ran — Q58). Cached build in /private/tmp/claude-501/ddata-testall (may not survive reboot; rebuild with `nice -n 15`, ~40 min; `taskpolicy -b` hung). Classes: AppToolsTests, NativeChatHostTests/testDictationWordsAndFixUps, LibraryTests, LibraryOpsTests, AudioResumeTests, AudioReviveTests, SamplerReloadTests; UI: GeneratorsUITests, LibraryOpsUITests (testOneListHoldsThePublishedAlbumAndTheCopyHere, testTwoTapDeleteRemovesALocalSong), ResumeUITests/testInterruptionWithResumeStaysStopped, TransportUITests. Plus native screenshots of the new song list and track groups.
2. **How-to videos** (docs/plans/2026-12-01-how-to-videos.md): Retro 7 done (iCloud › Game Music › Night Roll Demo Albums; recorded on iOS 26.5 — iOS 27.2 iPhone simulators black-screen Retro). Night Roll / Fretworks / Tuner need a recorder per app (XCUITest driver + scripted input); Night Roll first. Pipeline: night-roll-daw branch `howto-video`, tools/video/.
3. **Music from ROMs — APPROVED by Josh (#1352)** for N64, PS1, PS2 only (NES/GB/SNES/Genesis: no — would need playing the game). Plan: docs/plans/2026-12-01-music-from-roms.md. Next step: Opus writes the stage-1 N64 build plan → Fable reviews → build on a branch (after the morning test build is sorted). Then PS1, then PS2. Store wording: "game backups you own", no "ROM" in headlines.
4. Fretworks: `App/UITests/Prod/ProdStripUITests.swift` testNoAIButtonAndNoDevSettings may be stale (store app has AI chat since 2026-11-28).
5. Fretworks/Tuner: sync BridgeChat (their pins 36a8e54 / 2a21b5c lack the card + dictation fixes).

## 6. Questions for Josh (open-items "QUESTIONS FOR JOSH")

Q47–Q53 drum defaults + LM Studio test, Q54 song switching, Q55 floating windows, Q56 more song repos, Q57 speech-to-text (phase 1 built), Q58 simulator crash. Acceptance-criteria lists per app: proposed in the video plan, not started — needs his yes.

## 7. In flight at reboot (restart these agents; each commits per green step)

- **data-safety** (worktree ~/work/night-roll/data-safety, branch pushed): audit 9ec8d90a + C2/B6 b71b5534 DONE. Was building step 3 = bug 2 (chopped drafts; B3/H3/H4/H5, native chop task as a night-roll-ipad plan note). Restart from the branch head; then Fable code review of C2 + bug 2; then bug 1 Step B after Josh runs Settings › Other › Check saved copies on each device (needs the deploy hold lifted). Plan rev 2 + review in docs/plans/2026-12-01-data-safety*.md.
- **n64-rom** (worktree ~/work/night-roll/n64-rom, branch pushed): Phase A + web wiring cb5ae251, Fable code review cd3d512a (docs/plans/2026-12-01-n64-rom-code-review.md). Was fixing the review in order: H1 slot=id+1, B2 worker test + M1 fallback, M2/M3/L, H2 usf/n64music goldens, test gaps, M4 cherry-pick a1d0e6c9, B3 doc sweep, Brave check. Restart from the branch head. Merge gate needs Josh's own SM64 backups + USF rips (N64_ROM_DIR / N64_USF_DIR). Then native, then OoT/MM.
- open-items refreshed (0bb3626d). Oddity: /index.html direct load shows "didn't finish starting", / boots fine.
