# Mac, Android and Windows: what each app would take (audit, 2026-12-01)

Josh asked for an honest look at putting every app on macOS, Android and
Windows, and one direct question: can the WEB versions go to Android first to
get going quickly? This is a read-only audit. Nothing was built. Numbers were
counted from the repos on 2026-12-01 (section 8 says how). Effort is in
agent-weeks (one builder working a week) plus Josh's own testing time. Store
fees and rules are from memory and marked "check" where they change often.

## 1. The table

| App | macOS | Android | Windows |
|---|---|---|---|
| **Night Roll Web** (night-roll-daw, 46k lines of JS) | Works today in a browser, installable. Store: tick "available on Mac" for the iPad shell. **0 to 0.5 wk** | Works today in Chrome (tablet). Store app: Capacitor Android shell. **1.5 to 2 wk**, tablet only | Works today in Edge/Chrome, installable. Store: package the site. **0.5 wk** |
| **Retro Player** (same code, `--player` edition) | Tick "available on Mac" for the iPhone/iPad app. **0 to 0.5 wk** | Capacitor Android shell + a background-audio service. **2 to 3 wk**. The best first Android release | Host the player edition as a site, package it for the Microsoft Store. **1 wk** |
| **Night Roll Native** (night-roll-ipad, 50k lines of Swift) | Tick "available on Mac" (Apple-silicon Macs). **0.5 wk**. A proper Mac build (Catalyst): 1 to 2 wk | Do not port. The web app is the Android version | Do not port. The web app is the Windows version |
| **Tuner** (night-roll-tuner, 4.9k lines + the shared ear) | Tick "available on Mac". **0.5 wk** | New small web Tuner, wrapped in Capacitor. **2 to 3 wk for the web Tuner, +0.5 to 1 wk for Android** | The same web Tuner, installable / Microsoft Store. **+0.5 wk** |
| **Fretworks** (night-roll-guitar, 37k lines of Swift) | Tick "available on Mac", test with the interface. **0.5 to 1 wk** | Hardest of all. Only after Windows ships. **8 to 12 wk**, unproven toolchain | Continue the Godot + Swift build (M0 to M2 done, M3 on the Mac only). **4 to 6 wk** + Steam's 30-day wait |

Josh's testing time, roughly: Mac column 1 to 2 hours per app. Android web
apps 2 to 4 hours each on a real phone, plus Google's 14-day test period.
Fretworks on Windows: several sessions at the Windows PC with the interface.

## 2. The Android question, answered

**Yes for three of the five. The web code is the fastest road to Android.**

Which apps have a usable web version today:

- **Night Roll Web: yes.** It is a public site with an install manifest and
  offline cache (`app.webmanifest`, `sw.js`). It opens in Chrome on an Android
  tablet today with no work. Its layout is made for iPad and desktop widths;
  only the player edition has a phone layout.
- **Retro Player: yes, as a package.** It is the same code with one switch
  (`src/edition.js`, `tools/package.mjs --player`). It has a phone layout,
  portrait and landscape. It is not hosted as a site today; it only ships
  inside the iPhone/iPad shell.
- **Night Roll Native: it is a Swift port of the web app.** On Android the web
  app is the product. There is nothing to port.
- **Tuner: no web version.** A small one is worth building (section 5).
- **Fretworks: no web version**, and it should not get one (graded timing
  needs low-latency audio in; the 2026-10-21 Steam plan rejected a web build
  for that reason).

What each web app needs on Android:

| Need | Night Roll Web | Retro Player |
|---|---|---|
| Capacitor build | Add the Android platform to night-roll-app. Today its `package.json` lists `@capacitor/ios` only; there is no `android/` folder | Same, in the `player/` sibling project (branch `retro-player`, not yet on master) |
| Native plug-ins to rewrite in Kotlin | Screenshot, CoreMidi, PushEnv (all in `ios/App/App/AppDelegate.swift`). Default: ship without push and without MIDI in v1; screenshot is small | NowPlaying, KeepAwake (small). HelpModel uses Apple's on-device model; on Android Help is search only, which the code already handles (`src/player/help-model.js`) |
| Audio out | Web Audio, same as now. No silent-switch problem on Android | Same, plus **background play**: Android stops a web view's audio when the app is in the background unless a native "foreground service" with a media notification holds it. This is the one real piece of native work |
| Audio in | None. The web app never opens the microphone (`getUserMedia` appears nowhere in `src/`). Dictation uses the browser's speech API (`src/ui/note-editor.js`), which Android web views do not have: the mic button hides itself | None |
| File import | The file picker (`<input type=file>`) works. "Open with Night Roll" from a file manager needs intent filters for .mid and chip files | Same; zips already unpack in the page (`src/import/zip.js`) |
| Saving to a folder | `showDirectoryPicker` (3 files) is missing in Android web views, as on the iPad; the Capacitor Filesystem path the iPad uses carries over | Not used |
| Memory for big chip songs | Budget is 600 MB in a shell, 2 GB on the site (`src/audio/chip.js` lines 93 to 103). Cheap tablets have less than the iPad Pro; unmeasured | Budget is 250 MB on a phone and big songs stream. Known open bug: an SPC whole render peaks 490 to 780 MB on the iPhone simulator. A 3 to 4 GB Android phone will kill the app sooner than an iPhone does. Must be measured on a cheap phone before release |
| Speed | Capturing a chip song is heavy CPU work in JS. Unmeasured on a cheap Android chip; expect imports to take several times longer than on an iPad | Same, and it matters more here: import is the whole app |
| Store listing | New Play listing; the iPad listing text carries over | Same. The rule already followed on Apple (system names yes, game titles and rip links no) fits Play too |

**The realistic first Android release: Retro Player.** It already has a phone
layout, needs no microphone and no MIDI, and its remaining native work is
small and well understood. Night Roll Web follows on tablets using the same
shell work. The honest calendar is set by Google, not by code: a new personal
Play account must run a closed test with at least 12 testers for 14 days
before it may publish (check the current numbers). So the first step is the
account and a rough test build, to start that clock.

**A free win on day one:** open the Night Roll site in Chrome on any Android
tablet and tap Install. That is a working Android app with no store, today.

## 3. Night Roll Web and Retro Player (one codebase)

Measured: `src/` has 128 JS files, 45.9k lines; plain ES modules, no build
step. Chip engines run in JS/WebAssembly and workers (`src/audio/chip.js`,
`chip-stream.js`, `clips.js`). The iPad shell (night-roll-app) is Capacitor 8
with 371 lines of Swift; the player shell adds 357.

- **macOS.** Works in a browser now, and installs from Chrome/Brave or
  Safari's "Add to Dock". For a store presence, the iPad and iPhone apps can
  be offered to Apple-silicon Macs with one checkbox in App Store Connect; no
  new build. Risk: nobody has run them on a Mac that way yet. The shells set
  an iOS audio session and the code reads `navigator.audioSession` in 5 files.
  Effort: half a week to check and fix, Josh 1 hour.
- **Android.** Section 2. Risks in order: background audio (player), memory
  and import speed on cheap devices, phone layout for the full editor (not
  planned; tablets only).
- **Windows.** The site works in Edge and Chrome now, and folder access works
  better there than on the iPad (`showDirectoryPicker` exists on desktop
  Chromium). Store: Microsoft's PWABuilder wraps a hosted site into a Store
  package. No Electron or Tauri needed. The player needs a hosted address
  first (today it exists only inside the iOS shell). Media keys work through
  `navigator.mediaSession` (`src/player/nowplaying.js`).
- **Shared:** everything. One codebase, three shells. The AI chat's web side
  (`claude-bridge/web`, vendored here) works anywhere; the Mac bridge and push
  are Josh-only and stay out of store builds as they do now.

## 4. Night Roll Native

Measured: 244 Swift files, 50.4k lines without tests (89 files, 14.2k in the
`NightRollCore` package, which already declares macOS 13). The app itself
leans on Apple: SwiftUI in 106 files, UIKit in 14, `UIViewRepresentable` in 8,
`AVAudioEngine`/`AVAudioUnitSampler` (`Sources/AudioHost.swift`, 1.7k lines),
CoreMIDI (`MidiInput.swift`), `UIPasteboard` in 8 files, Keychain, and a
hidden web view that runs the web chip engines (`Sources/ChipRenderer.swift`,
`Resources/ChipWeb`). No StoreKit, no iCloud.

- **macOS.** Cheapest: the "available on Mac" checkbox (iPad apps run
  unchanged on Apple-silicon Macs). Risks: touch-first gestures with a mouse,
  the Pencil code, window resizing. Half a week to check, Josh 1 to 2 hours.
  A proper Mac build through Mac Catalyst (menus, keyboard, resizable
  windows): 1 to 2 weeks. A separate AppKit app: 4 to 6 weeks, not worth it.
- **Android and Windows.** A rewrite of 36k lines of Apple-only UI and audio:
  20+ weeks each. Do not do it. The web app has the same features and already
  runs there.

## 5. Tuner (Josh: "should be easy")

He is right. Measured: the app is 15 files, 3.2k lines of SwiftUI; its logic
package `TunerLogic` is 20 files, 1.6k lines with no Apple UI; the pitch
detector in night-roll-ear (`GuitarEarCore`, 15 files, 1.7k lines) is plain
arithmetic: the McLeod method on a 2048-sample window with a 256-sample hop
(`PitchDetector.swift`, 6.5 KB), a low-range pass down to 29 Hz
(`LowPitchPass.swift`) and held-note averaging (`SteadyPitch.swift`). The
Apple-only parts are thin: `AVAudioSession` in one file (`TunerModel.swift`),
UIKit in two. The `windows-m1` branch is a 6-line portability fix, not a port.

**Option A, one small web Tuner (recommended for Android and Windows).**
Microphone through `getUserMedia`, an AudioWorklet, and the detector ported
by hand to JS (about 600 to 900 lines for detector, low pass and averaging;
WebAssembly from Swift is possible but was judged immature in the Steam plan,
and the code is too small to need it). The Swift tests' synthetic signals
(`TestSignal.swift`) become shared fixtures so the JS detector must agree with
the Swift one to a fraction of a cent.

- Web Tuner v1 (needle, strobe, tunings, reference pitch): 2 to 3 weeks.
  Not in v1: the headstock art, intonation sessions, history.
- Android: wrap once in Capacitor, +0.5 to 1 week (microphone permission).
- Windows: installable site, Microsoft Store through PWABuilder, +0.5 week.
  Tauri only if the Store rejects the packaged site.
- Bonus: a free tuner page on the site that points at the paid apps.

**Option B, port the Swift app per platform.** Windows: the Godot + Swift
core from the Fretworks work already has a tuner needle (`tuner.gd`, 35
lines), but a full tuner UI in Godot is about 2 weeks more and ships with a
30 to 60 MB Swift runtime, outside the Microsoft Store. Android: Swift on
Android is new and nobody here has built with it; 4+ weeks and it may not
work. Total 6 to 8 weeks against Option A's 3 to 4.5 for both platforms.

**Latency and accuracy on cheap Android phones (the honest risk of A):**

- *Accuracy is not a latency problem.* A phone's audio clock is good to far
  better than a tenth of a cent. What hurts accuracy is what the phone does to
  the sound before the page sees it.
- *Voice processing.* By default the browser applies echo cancelling, noise
  suppression and automatic gain. Noise suppression treats a held string as
  noise and gain control pumps it. The page must ask for all three off. Some
  cheap phones ignore the request or still use the "phone call" microphone
  path, which cuts lows below roughly 100 to 150 Hz. Low E (82 Hz) usually
  survives because the detector reads the period from the overtones; bass
  (41 Hz) and the 29 Hz low pass are the likely losers on such phones.
- *Lag.* A tuner only displays, so lag is felt, not graded. Cheap Android web
  audio adds 50 to 150 ms on top of the 43 ms window and the 128 ms hold. The
  needle will sit 0.2 to 0.3 s behind the string, against about 0.1 s on the
  iPad. Fine for tuning; the strobe will feel softer.
- *CPU.* The detector runs about 187 times a second with a direct
  autocorrelation (roughly 2048 x 870 multiply-adds each time). That is an
  estimate, not a measurement, and it may be too much for a low-end phone in
  JS. Fixes if so: a longer hop (47 to 94 readings a second) or a faster
  autocorrelation.
- *How to find out cheaply:* a one-day test page (microphone + ported
  detector + a cents readout) tried on two cheap Android phones against known
  tones, before building any UI.

- **macOS.** The "available on Mac" checkbox on the iPad app. Half a week,
  Josh 30 minutes with a guitar. The packages already declare macOS 14, so a
  real Mac target is 1 to 1.5 weeks later if wanted.

## 6. Fretworks (the hard one)

Measured: 209 Swift files, 37.3k lines without tests. The app target is 94
files, 21.3k lines; the portable packages (Theory, Practice, Notation,
Import) are about 14.6k. Apple-only: `AVAudioSession` in 10 files,
`AVAudioEngine` in 4 app files plus 6 in the ear package, the amp as an Audio
Unit (`AmpCore/AmpAudioUnit.swift`), an AUv3 plug-in host
(`App/Sources/Amp/PluginHost.swift`), Apple's speech and on-device model in
the chat. No StoreKit, no iCloud, no CoreMIDI.

- **macOS.** The checkbox again. The real question is audio in: the route and
  calibration code is written for iPad sessions, and Josh's interface on a Mac
  is untested this way. Half a week to a week, Josh 2 hours.
- **Windows.** Plan: night-roll-guitar `docs/plans/2026-10-21-steam-windows.md`
  (Godot front end, Swift core as a DLL, miniaudio for sound). State on the
  branches: `windows-m1`/`m2` built on Windows CI; `windows-m3` (imports,
  highway, notation, backing) was built on the Mac only and has never compiled
  on Windows; M4 Steam groundwork is behind a switch. Size check: the branch
  adds 5.8k lines of its own code, of which the Godot UI is about 1.5k lines
  (`main.gd` 1.2k) against 21.3k lines in the iPad app. So "M3 done" means the
  skeleton works, not parity. Remaining: 4 to 6 weeks to a first Steam build.
  Blocked on Josh, as open-items already lists: the ear-repo token (Q26), the
  ASIO agreement (Q27, only for the low-latency driver), CI minutes, the Steam
  account, and a test on his Windows PC.
- **Android.** Godot exports to Android and miniaudio speaks Android audio,
  but the Swift core would need Swift's Android toolchain (unproven here), and
  Android input latency runs from about 10 ms on good phones to 100 ms and
  more on cheap ones, with patchy USB-interface support. Graded timing needs
  the per-device Timing check to hold up. 8 to 12 weeks, and only after
  Windows proves the Godot build. Last in the order.
- **Shared:** the Swift packages (same grading on every platform is the point
  of the plan), and the Godot project for Windows, Linux, Mac and later
  Android.

## 7. Stores: steps and costs

| Store | Cost | Steps and catches |
|---|---|---|
| Mac App Store | Nothing new (the $99/yr Apple membership) | iPad/iPhone apps: one checkbox per app, Apple-silicon Macs only. Catalyst or a Mac target needs its own build and review |
| Google Play | $25 once | Identity check. New personal accounts: closed test with 12+ testers for 14 days in a row before publishing (check current numbers). A company account skips that but needs a D-U-N-S number. Paid apps: Google keeps 15% on the first $1M a year |
| Microsoft Store | Free for individuals now (check; it was about $19) | PWABuilder turns a hosted site into a Store package. Review is light |
| Steam | $100 per app, returned after $1,000 of sales | 30 days from fee to release, a 2-week "coming soon" page, store art and a trailer |

The shared pieces: `night-roll-ear` already declares macOS and its core built
on Windows CI in M0 to M2. `claude-bridge`'s Swift chat (`BridgeChat`) uses
Apple's Speech and FoundationModels; on Android and Windows the AI is the
web chat with the user's own key, or help as search only.

## 8. Recommended order, cheapest wins first

1. **Mac, by checkbox** (all five apps): no code, half a week of checking in
   total across apps, done as each app's next update goes out.
2. **Play account + Retro Player on Android**: starts Google's 14-day clock.
3. **Night Roll Web on Android tablets** (reuses step 2's shell work) and
   **both web apps in the Microsoft Store**.
4. **Web Tuner**, then Android and Windows from it.
5. **Fretworks on Windows / Steam** (resume the paused plan).
6. **Fretworks on Android** (only if Windows sells).

Never: Night Roll Native on Android or Windows.

### Phase 1 (about 3 agent-weeks; Josh about 4 hours plus the waiting)

- Josh: open a Google Play developer account ($25) and name 12 testers with
  Android phones. Default if he has no Android device: buy one cheap phone;
  a cheap phone is the right test device anyway.
- Add the Android platform to the player shell; Kotlin NowPlaying with a
  background-audio service, KeepAwake; file-open filters; Help as search only.
- Measure on that phone before anything else: import time for one SNES and
  one PS1 set, peak memory, 30 minutes of background play with the screen off.
- Upload to Play closed testing as soon as it plays, to start the 14 days.
- In parallel: the one-day Tuner microphone test page on the same phone, and
  the Mac checkbox for Tuner and Retro Player (both already in review).

Defaults picked (say if you want otherwise): Retro Player first on Android;
Night Roll on Android is tablet-only; no push and no MIDI in Android v1;
Tuner on Android and Windows is a new web Tuner, not a Swift port; the same
prices as the App Store.

## 9. How the numbers were counted

A read-only script walked each repo (skipping `.git`, `.build`, `build*`,
`node_modules`, `vendor`, `www`, `dist`) and counted files and lines by type,
`import` lines in non-test Swift files, and named API uses. Lines include
blanks. "AudioKit" matched only inside `CoreAudioKit`; the apps do not use
the AudioKit library. Branch sizes are `git diff --shortstat main...<branch>`.
Not measured: anything on a real Android or Windows device, memory or speed
there, and whether the iPad apps run cleanly on a Mac. Those are the first
things each step tests.
