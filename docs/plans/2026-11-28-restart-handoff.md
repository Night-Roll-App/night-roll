# Restart handoff — 2026-11-28 (Josh is updating macOS → 26.7.3 and Xcode → 27.2)

Read this first after the restart, then CLAUDE.md's session-start steps.

## 1. Bring everything back (in order)

1. **Bridge** (launchd, comes back at login by itself):
   `curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8787/v1/terminal?since=0"` → 200.
   Otherwise `launchctl kickstart -k gui/$(id -u)/com.nightroll.bridge` and check again.
   Health: `curl -s 127.0.0.1:8787/health`. Log `~/Library/Logs/nightroll-bridge.log`.
2. **Watcher** (ONE copy; `pgrep -fl term-watch` first), Bash `run_in_background: true`, `timeout: 7200000`:
   `zsh ~/work/night-roll/claude-bridge/tools/term-watch.sh`
   Relaunch silently on `WATCH RENEW`. Replies: `node ~/work/night-roll/night-roll-daw/tools/claude-bridge.mjs --done <n> "…"`.
3. **Gmail App Store watch** (was a session cron, it dies with the session) — recreate with CronCreate,
   every :13 and :43, prompt: "App Store email watch: search Gmail `from:apple newer_than:1d` for new mail about
   Night Roll Web / Fretworks / Tuner / Night Roll / Retro Player (review status, rejection, ready for distribution).
   Rejection: read, fix, resubmit, tell Josh plainly. Approval/status: tell Josh 1–2 lines (bridge --say + terminal).
   Nothing new: say nothing." Ignore "has one or more issues" (= the ITMS-90725 iOS-27-SDK warning, fixed by Xcode 27).
4. **Brave**: reconnect the Claude extension via its toolbar icon if browser tools fail.

## 2. Xcode 27 switch (Josh is doing the installs)

- macOS must be ≥ 26.6 (Xcode 27.2 `LSMinimumSystemVersion` = 26.6). Install **macOS Tahoe 26.7.3** only — NOT macOS 27.2.1.
- Apps: `/Applications/Xcode.app` = 26.6 (App Store copy; may self-update to 27.2 via App Store → Updates),
  `/Applications/Xcode 27.2.app` (from .xip), `/Applications/Xcode-beta.app` (27.3 beta — trash it; betas can't upload).
  Desktop: `Xcode.app`, `Xcode_27.2.xip`, `Xcode_27.3_beta_2.xip` — trash after.
- After restart: open Xcode 27.2 once, install components (iOS 27.2 platform). Then pick ONE default:
  if the App Store updated Xcode.app to 27.2, use it and delete "Xcode 27.2.app"; else
  `sudo xcode-select -s "/Applications/Xcode 27.2.app"` (Josh types the sudo) and verify `xcodebuild -version` → 27.2.
- Verify: `xcrun devicectl list devices` shows Josh's iPhone (9BDB29FA-1BE8-5469-9198-BB319C84BD27, iOS 27.2.1, Developer Mode ON, paired)
  and `xcrun devicectl device info ddiServices --device 9BDB29FA-…` no longer says "Failed to find image" (0xE800010F).
  iPad: E07E69F0-6243-5B5A-B118-1FB7F093FF20.
- Then a first build per app with the new SDK (one targeted test or a device build) before trusting it; the next
  TestFlight/App Store uploads clear Apple's ITMS-90725 warning.

## 3. App Store state

| App | ASC id | State |
|---|---|---|
| Fretworks | — | build 11 WAITING_FOR_REVIEW ($14.99). Store build still has the WIZARD icon; dragon (D9s) is on main → next release |
| Tuner | 6826748599 | build 6 **REJECTED** 2026-11-29 00:53Z (submission a2145aa8-7ee5-4c2a-afa1-7751b9b7dc92, UNRESOLVED_ISSUES). Reason only visible on the App Review page in ASC (API doesn't expose it; Brave isn't logged in to ASC) — Reason: Guideline 2.1 Information Needed — wants a screen recording on a physical device from launch + notes (purpose, how to use, external services, regions, third-party material). Notes drafted in docs/plans/2026-11-28-review-notes-tuner.md; Josh records the iPad video, host it (e.g. nightrollapp.com/review/…), paste notes + link, resubmit (his word "submit"). Expect the same request for Fretworks/Web/native — prepare their notes too. |
| Night Roll Web | 6826748748 | build 7 WAITING_FOR_REVIEW. Josh: don't release Web, release native only. Withdrawal was blocked by the auto-mode classifier — needs Josh's exact words "withdraw web" (cancel reviewSubmission 0537fe39-ac16-498e-b645-025addef7b6d). Web stays maintained in sync with native. |
| Night Roll (native) | — | PREPARE_FOR_SUBMISSION, build 8 old. Needs: merge store-prep, new build, screenshots ("Blades Under a Red Moon"), then submit on Josh's "submit native". |
| Retro Player | 6840432330 | TestFlight only (internal group "Josh only" = joshcough@gmail.com). Build 2 VALID — ready in TestFlight (Josh to update + re-import). $2.99 later; listing draft docs/plans/2026-11-28-retro-player-listing.md |
| "Night Roll Legacy" | — | unknown app record Josh never mentioned; got the new support URLs too. Ask what it is. |

All apps: China + EU excluded; support URL https://nightrollapp.com/support/, privacy https://nightrollapp.com/privacy/,
marketing https://nightrollapp.com/. ASC helper: tools/asc/asc.py `call(method, path, body)` + submit.py (run from tools/asc after `set -a; . ~/.appstoreconnect/upload.env; set +a`).
Store listing texts: docs/plans/2026-11-28-store-listings.md. (/private/tmp scratchpad is wiped by the restart.)
Sending anything to Apple needs Josh's explicit words ("upload", "submit", "withdraw …"); the classifier blocks vaguer ones.

## 4. Work in flight (branches/worktrees)

- **Retro Player** — `~/work/night-roll/daw-player` [retro-player] a53b08a4 + `~/work/night-roll/app-player` [retro-player] e16c01f.
  Done on the branch: phone layout redesign (82a7d25f), one-album-per-game import queue + full-screen phone import sheet
  (655e4a9a; grouping: zip = album, NSF = album, loose songs grouped by in-file game tag, psflib stays with its songs),
  play can't hang + "couldn't play: …" (a53b08a4). NOT merged to main yet — merge into night-roll-daw main after Josh tries build 2.
  Open bug: imported songs did nothing on Play on Josh's iPhone (build 1). Not reproduced anywhere; suspect = memory
  (WebContent ~1 GB after publish, ~1.4 GB during capture+play; a real iPhone can kill and Capacitor silently reloads).
  Ask Josh: does the screen flash/reload when he presses Play? With Xcode 27: `xcrun devicectl device info files --domain-type systemCrashLogs` → look for JetsamEvent.
  Other open: Library sheet still floats with a resize grip on phone; NSFe support DONE on the branch (c3c8b161, 7a83c04d; tests pass) — still to do: add .nsfe to the iOS shell's registered document types so Files offers it, and run the night-roll suite;
  SPC render peak; Fall keys narrow on wide songs; lock screen/background audio untested on device; App Store screenshots not made.
  Install on iPad: build-www.sh --player (NIGHT_ROLL_REPO=daw-player, must contain origin/main), cap sync, xcodebuild Debug to the iPad id, devicectl install.
  TestFlight: `cd ~/work/night-roll/app-player && NIGHT_ROLL_REPO=$HOME/work/night-roll/daw-player bash tools/testflight.sh --player <n>` (next n = 3), then set usesNonExemptEncryption=false.
  Profile "com.joshcough.nightroll.player AppStore" exists (78299a82…).
- **Native store prep** — `~/work/night-roll/ipad-store-prep` [store-prep] 1e0be6b: neutral store AI wording, Josh's server still works in Release
  (StoreAITests), song chat says "needs an AI server" without one, Stems hidden without a server, HELP.md refreshed, release guard.
  + 8da94c0: re-vendored BridgeChat 3851d55 (claude-bridge, pushed: neutral offline/unreachable wording, `BridgeWords.agent`
  = "AI" in the store), VENDOR_VOICE allowlist removed; check-release passes, 39 targeted tests pass. NOT merged.
  Fretworks: `~/work/night-roll/guitar-bridge-words` [bridge-words] 6545390 (same re-vendor, `BridgeWords.agent = "AI"` under PRODUCTION);
  check-release passes but NO guitar tests run yet, and the vendor jump 5057a99→3851d55 also brings unrelated BridgeChat changes
  (chat-forwards) — run the guitar targeted tests before merging.
  Josh's Mac/Tailscale connection MUST keep working in every build (he called it very important).
- **Website** — `~/work/night-roll/night-roll-site` → repo Night-Roll-App/site (ssh remote), GitHub Pages, custom domain nightrollapp.com
  (Namecheap DNS: 4 A records 185.199.108-111.153 + CNAME www → night-roll-app.github.io), HTTPS enforced. Push = live in ~1 min.
  Old app site night-roll-app.github.io/night-roll/ untouched (Josh's song links keep working).
  Known app gaps listed on the site: VGM plays on instrument voices (no chip renderer); DAW help wrongly says SPC uses synth voices.
- **Brand** — night-roll-daw docs/brand/mascots: Spoony P27 = Retro Player icon; dragon king **D9s** (no moon) = Fretworks icon + in-app mascot
  (all candidates D1–D9t kept, scripts in tools/brand/{spoony,dragon}).

## 5. Josh's iPhone test files

iCloud Drive → **Game Music**: "Final Fantasy VI (SNES).zip" (82), "Final Fantasy (NES).nsf", "Chrono Trigger (SNES).zip" (92).
Build 1 merged FF6+CT into one "Final Fantasy 6" album (fixed in build 2) — he should delete it and re-import.

## 6. Rules learned today (also in memory)

- Silent simulators: never audible, never loop, terminate after measuring.
- Writing mode ≠ Learning mode: when he asks the AI to write music, naming its chords is fine.
- Decide, don't park; taste questions get 2–3 options. Fable budget exhausted → Opus for design/plans, Sonnet for exact fixes.
- His phone number is only for the App Store review contact field — never in files.
