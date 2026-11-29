# Night Roll (native iPad app) — App Review notes (draft, 2026-11-29)

For App Store Connect → Night Roll (com.joshcough.nightroll.native) → App Review Information → Notes. Same shape as the Tuner reply (2026-11-28-review-notes-tuner.md), written up front so a Guideline 2.1 "Information Needed" round is less likely. DRAFT: the video does not exist yet; record it from the Home Screen on a physical iPad with the store build (open a starter, play, roll/score/tracks, mixer, annotate, AI panel, import hub) and put it at the placeholder URL before pasting. Nothing was entered in App Store Connect.

The AI paragraph was checked against the code of the store (Release, `STORE`) build: night-roll-ipad Sources/AI/AIServer.swift, Sources/SettingsViews.swift (`SettingsText.aiHelp`, STORE branch), Sources/Edition.swift, vendor/BridgeChat (LocalModel.swift: Apple's on-device model; Push.swift: notifications registered only with the user's own server), HELP.md, and Tests/StoreAITests.swift.

---

Thank you for reviewing Night Roll.

1. Screen recording on a physical iPad, starting from launch: https://nightrollapp.com/review/night-roll/

2. Purpose and audience: Night Roll is a music study and composition app (a piano roll, score and mixer, often called a DAW) for people who want to learn how the music they grew up with was made and write their own. Open a song and every track appears on a piano roll, as an engraved score or as one lane per track; loop and slow it down, mute and solo tracks, mark sections, chords and keys on the beat, edit notes, and export a score, tab, MusicXML or MIDI. It solves the problem of studying a piece voice by voice and then writing in the same style.

3. How to use it (no login, no account, no setup): Open File > Open, choose Starters and pick a piece (four public-domain piano pieces transcribed by us, annotated as demo material). Press Play (the big button in the bottom bar). The view switch in the bottom bar changes between Roll, Score and Tracks. View > Panels > Mixer shows volume, pan, mute, solo and instrument per track. Double-tap a section or chord band above the roll to open the annotation editor. Tap Edit on a song to make your own copy and edit notes. File > Import opens the import screen for the user's own files. Settings is in the File menu.

4. Files and third-party material: Night Roll contains no third-party music. The only songs in the app are the four public-domain starters (Bach, Beethoven, Satie), transcribed and annotated by us; all artwork, sounds and code are our own or used under their licences. The import screen reads files the user already owns and picks from Files: MIDI, audio (wav, mp3, m4a, aif, flac), SoundFont banks and game-music data files (NSF, GBS, SPC, VGM, PSF, PSF2, USF and related formats, e.g. from the user's own collection, homebrew releases or music they wrote). The app ships none of these, links to no file archive and downloads no music.

5. The optional AI, exactly as the App Store build behaves:
   - Out of the box no AI server is set, nothing is sent anywhere, and the app ships no API key and runs no AI service of ours.
   - The AI button in the header opens a panel with two chats. With no server set, the general help chat answers questions about how to use the app on the iPad itself, using Apple's on-device model (Foundation Models) on iPads with Apple Intelligence; it cannot edit songs, and on other iPads it says Apple Intelligence is not available. The song chat says it needs a server and sends nothing.
   - A user who runs their own AI server (any OpenAI-compatible model server on their own computer, or a compatible bridge) can type its https address, an optional key and a model in Settings > AI and tap Test. From then on both chats send the user's message and the open song's context (the song's notes, tracks, annotations and the bars in view) to that server only, and the AI can act in the app when asked (for example add notes, mark a section, play bars); every edit is one undo step. If that server supports it, the app may ask for notification permission so the user's own server can notify them; no notifications are sent by us.
   - The reviewer will see the on-device help chat answer on an Apple Intelligence iPad, and the song chat's message that a server is needed; the rest of the app needs no AI.

6. Permissions: Microphone and Speech Recognition are requested only when the user taps the microphone button to dictate a message to the AI or a note in the annotation editor (on-device recognition when the iPad supports it). Nothing is recorded or uploaded. No account, no ads, no analytics, no tracking, no third-party SDKs. In-app purchases: none.

7. External services: None of ours. The only network use is (a) the optional AI server the user types in, and (b) publishing a song to a GitHub repository the user names with their own token in Settings (optional, off by default).

8. Regional differences: None. The app works the same in every region where it is offered.

9. Regulated industry: Not applicable.

---

Checked: the store build's on-screen help and HELP.md drop the developer's own setup (`<!--web-->` / `<!--dev-->` blocks are cut at build time; tools/check-release.sh fails the build if "Tailscale", "Claude Code" or "Mac offline" remain). The developer's own Mac AI server keeps working in this build as "a server the user types in" (StoreAITests: with a server typed, the store and Dev configs are identical). The GitHub publish line in item 7 is from Edition.swift (Publish writes to the repo the user names in Settings); delete it if publishing is hidden in the store build.
