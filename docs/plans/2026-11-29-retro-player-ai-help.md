# Plan: on-device AI help chat in Night Roll Retro Player (#1237)

Planner: Opus, 2026-11-28 night. Status: awaiting Fable review.
Repos: web `~/work/night-roll/daw-player` (branch retro-player), shell `~/work/night-roll/app-player` (player/ios).

## 0. Findings
- Player shell: `player/ios/App/App/AppDelegate.swift` has `NowPlayingPlugin`, registered by hand in `MainViewController.capacitorDidLoad()`; streaming = nativePromise in, `bridge.triggerJSEvent(..., target:"window")` out; page uses `Capacitor.nativePromise` via `src/platform/native.js nativeCall()`. Deployment target iOS 15.0, Swift 5. `CapApp-SPM/Package.swift` is CLI-managed (don't modify). No test target.
- Working Foundation Models backend exists: `claude-bridge/swift/Sources/BridgeChat/LocalModel.swift` (+ LocalModelTests FakeLocal): availability mapping, `LanguageModelSession(instructions:)` + `streamResponse` snapshots → deltas, loop detection (LocalStream), budgets (LocalPrompt 8000 chars: help 4500, history 1200, question 600), HelpExcerpt ranker. Native NR uses it (StoreAITests).
- Don't link BridgeChat into the player: "Claude" literals in 11 files, iOS 17+, bridge/network code, app-specific instructions. Port the generic parts.
- Help: docs/HELP.md generated from help/help.html (build_help.mjs). Player help today = one `<dd>` "Retro Player". Player bundle ships help/; `HELP_URL = "help/help.html"`.
- Player UI: src/player/player.js `PLAYER_TABS = ["library","queue","tracks","settings","about"]`, tabs `#ptab-*` (index.html ~1060–1069).
- check-release.sh --player: Info.plist `claude|tutor|\bAI\b` ban, CSS hides #askbtn, NowPlaying present, no push/permission strings. package.mjs STORE_VOICE scan.
- ASK_ACTIONS is editor-shaped with a byte-pinned index; rule 5 needs action or "not applicable".
- Listing (2026-11-28-retro-player-listing.md) says "Data Not Collected … no AI"; still mentions Fall view (remove).

## 1. Architecture
help/help.html tagged player entries (`data-player-help="import"` …, single source) → `src/player/help-corpus.js` (regex parse, rank = JS port of HelpExcerpt) → `src/player/help-prompt.js` (instructions, budgets, history, state, source guard pre, link guard post) → `src/player/help-model.js` (status/ask/cancel over nativeCall("HelpModel") + window `nr-help-delta`) → player.js Help tab. Native: `HelpModelPlugin.swift` (thin CAPPlugin, registered in MainViewController) over local SwiftPM `player/ios/HelpModelKit` (HelpModel protocol, HelpRunner: one in-flight ask, snapshot→delta, loop cutoff, error codes; FoundationHelpModel behind `#if canImport(FoundationModels)` + `@available(iOS 26)`; Unavailable fallback; FakeHelpModel tests via `swift test`).
- Grounding/prompts/guards in JS (vm-testable, one owner of wording). Fresh stateless session per question; history in prompt. No network/account/server/settings. History in memory only (`S.player.help`). Unavailable → searchable Help, not an error.

## 2. Plugin API (jsName HelpModel)
- `status` → `{available, reason: ok|os|device|off|notReady|locale}`.
- `prewarm {instructions}` on Help tab open.
- `ask {id, instructions, prompt, temperature=0.4, maxTokens=400}` → `{id, text, loop}`; deltas via `nr-help-delta {id, delta}`; rejects `unavailable|tooLong|declined|locale|busy|cancelled|failed`; new ask cancels the in-flight one.
- `cancel {id}`.
- Swift: event JSON via JSONSerialization (`HelpEvents.deltaJSON`); reason codes only (JS owns words); JS cancels on visibilitychange hidden; FoundationModels weak-linked (iOS 15 floor) + `#available`; confirm API names against the iOS 27 SDK at build time.

## 3. Prompt and grounding
- Split the Retro Player help into tagged `<dt data-player-help="ID" data-action="ACTION?">`: overview, import, where-files-go, playlists, nsfe, up-next, loop-fade, tracks, lock-screen, phone-layout, starters. Verify every fact in code first. Regenerate HELP.md.
- Ranker = HelpExcerpt port (stop words; title +5, body ≤ +4; no hits → overview; page order within budget).
- Budgets: 8000 total; instructions ~700, help ≤ 4500, state ≤ 300, history ≤ 1200 (newest, each ≤ 400), question ≤ 600.
- State: playing song/game, playing?, Up next length, loop count/fade, games count, import running.
- Instructions (neutral): help assistant inside Night Roll Retro Player; answer only from HELP; else "I'm not sure — that isn't in the player's help."; never invent UI/formats; never name/suggest sources for music or game files nor how to copy files the user doesn't own; no links; can't change anything; 2–4 short sentences.
- Source guard (pre, deterministic): download/torrent/roms/rip/pirat/"where can I get…" → fixed answer + Import chip, model not called.
- Link guard (post, per delta): URL/www/domain → cancel + fixed answer; allowlist file extensions (.nsf, .m3u…).

## 4. Safe actions (chips, not model-chosen)
`PLAYER_HELP_ACTIONS` {name, gloss, run}: open_import (library + click #fileinput on the tap), show_up_next, show_settings, show_help_section {id}. Answer shows top section's chip + "From Help: <title>". No play_song/open_song in v1. No ASK_ACTIONS change; commit "not applicable to ASK_ACTIONS: player-only help chips"; docs/ai-parity.md §Retro Player.

## 5. UI
- About tab → Help (stored "about" maps to "help"): Ask field at TOP (no keyboard plugin, scroll disabled), suggested questions, newest answer, collapsible sections + keyword search, About text at bottom.
- Phone: no new bar button; Library empty state "Questions? Ask in Help". iPad: `?` (#playerhelp) beside the gear.
- Placeholder "Ask about the player…"; footnote "Answers come from the AI built into this device, from the player's Help. Nothing leaves your iPhone or iPad."
- Unavailable lines: off "Turn on Apple Intelligence in Settings to ask questions here." / device "This device can't run the built-in AI — search Help below." / os "Asking needs iOS 26 or later — search Help below." / notReady "The built-in AI is still getting ready — try again later." / locale "The built-in AI doesn't support your language yet." Browser/other editions: search only. "Apple Intelligence" only in the off line (decision for Josh).

## 6. Tests
- Swift (`swift test --package-path player/ios/HelpModelKit`, fake): snapshot→delta incl. rewrites, loop cutoff, unavailable short-circuit, second ask cancels first, stale cancel no-op, tooLong pre-check, deltaJSON escaping, availability→reason mapping; optional NR_LIVE_MODEL=1 smoke.
- JS `tests/player-help.test.mjs`: corpus (ids parse, import lists every FORMATS entry, no links/vendor names, data-action valid), ranker cases, prompt budgets/history/instructions, source guard, link guard (.nsf/.m3u don't trip), streaming with stubbed Capacitor + stale ids + second ask cancels, availability lines, web/app editions unchanged (ASK_ACTIONS pin), chips, tab migration, package contents + voice scan, FEATURES drift keyword "Ask about the player".

## 7. check-release.sh --player (deliberate)
- Header: DAW AI panel hidden; player's only AI is on-device help (no network, no vendor name, FoundationModels weak-linked).
- Keep Info.plist ban (+ anthropic|openai|chatgpt|gemini), new message.
- Keep #askbtn assertion. Add: help modules + tagged help present; HelpModelPlugin in binary; FoundationModels under LC_LOAD_WEAK_DYLIB; no vendor names in binary/Frameworks; no URLs/vendor names in player help modules/entries, no absolute fetch.
- package.mjs --player: voice scan over src/player/** + tagged entries; fail before Xcode. Follow-up: drop DAW src/ask + vendor/ai from the player bundle.

## 8. Privacy / App Review
Data Not Collected stays. Listing: privacy line mentions on-device help; description bullet "Ask how to import files, build playlists or loop a song — answered on your device"; remove Fall view. Review note paragraph (on-device Foundation Models, answers only from Help, nothing leaves the device, no file sources; how to test). Check Foundation Models acceptable-use; re-answer age rating if it asks about AI content.

## 9. Steps
1. Help content tagged + verified; build_help; FEATURES keyword.
2. help-corpus.js (tests first).
3. help-prompt.js + tests.
4. help-model.js + tests (stubbed Capacitor).
5. UI: index.html (#ptab-help, #playerhelp), css, player.js renderHelp + PLAYER_HELP_ACTIONS + migration + empty-Library link; tests.
6. Swift HelpModelKit (port LocalStream delta/loopCutoff with source comment) + tests — parallel with 2–5.
7. HelpModelPlugin.swift, registration, XCLocalSwiftPackageReference added once in the Xcode project; Debug build.
8. Guards (check-release, package.mjs) until `check-release.sh --player` passes.
9. Docs (ai-parity, retro-player plan, listing/privacy/review note, NIGHT-ROLL.md).
10. Device check by Josh via install-player-dev.sh on iPhone + iPad: 4 suggested questions, a download question → fixed answer, lock mid-answer stops cleanly with music playing, Apple Intelligence off → line + search, phone landscape strip unchanged.

## Risks / for Josh
Small model can be wrong (grounding + guards + device check). Keep the corpus short. Wording to approve: "Apple Intelligence" in the off line; About → Help. v2: play_song via tool calling; reuse plugin for native NR's no-server path.
