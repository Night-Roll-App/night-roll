# Speech to text in the AI panel: what is wrong and what to do (Josh #1320)

Advisor plan, 2026-11-30. No code was changed. Another builder is fixing the
mid-text insertion on `rc-1.1` (#1315); this plan builds on that fix and does
not repeat it.

## Short version

- The repeated sentences and the "typing in the middle" are the same bug. Our
  code guesses from the text alone whether the recognizer sent "a correction"
  or "a new sentence". When it guesses wrong, an old block of text is put in a
  second time. This is our bug, not Apple's, and it is fixable in a day.
- The mis-heard names ("get hub", "nitro", "night wall") happen because we
  never tell the recognizer which words to expect. Apple has a setting for
  exactly this (a word list). We do not use it.
- We are on Apple's old speech engine, which stops after about a minute, so we
  restart it every 50 seconds and stitch the pieces. Apple's new engine
  (iOS 26 and later) has no time limit and tells us which text is final. Moving
  to it removes the stitching, which is where the bugs live.
- Everything recommended here is free and stays on the iPad.

**Recommended order:** Phase 1 = stop the repeats + word list + fix-up table
(about a day, all three native apps and the web). Phase 2 = Apple's new engine.
Phase 3 = Whisper on the Mac, only if names are still wrong after Phase 2.

## Where the code is

Native (shared by Night Roll, Fretworks and the tuner through the BridgeChat
package):

- `claude-bridge/swift/Sources/BridgeChatDictation/SpeechDictation.swift` — the
  recognizer. Vendored into each app, e.g.
  `ipad-rc11/vendor/BridgeChat/Sources/BridgeChatDictation/SpeechDictation.swift`.
- `.../Sources/BridgeChat/DictationText.swift` — the pure text helpers
  (`merge`, `isRestart`, `place`, `join`) and `DictationTimeout`.
- `.../Sources/BridgeChat/AIWindow.swift` — the mic button (`micButton`,
  line ~558) and the line that copies the heard text into the draft (line 112).
- `ipad-rc11/Sources/AI/DictationInput.swift` — Night Roll's microphone tap.

Web: `night-roll-daw/src/ui/note-editor.js` lines 474–524 (`SPEECH`, `micJoin`,
`micToggle`), shared by the annotation editor, the study sheet and the AI panel
(`#askmic`).

Note for whoever merges: the `rc-1.1` vendored copy already has
`DictationText.place` (#1315). The upstream copy in `claude-bridge/swift` still
has the older code. The fix has to land upstream too, or the next
`bridgechat-sync.sh` will undo it.

## What the current build does

Native:

- Apple's `SFSpeechRecognizer`, `en-US`, on-device when the iPad supports it,
  partial results on, automatic punctuation on.
- One recognition task lasts about a minute, so the code starts a new one every
  50 seconds on the same microphone tap ("segments") and joins the texts.
- After a pause the recognizer sometimes sends only the newest words instead of
  everything so far. `isRestart` decides which case it is by counting shared
  words: under half shared = "new sentence, keep the old one too".
- Stops on a tap, after 30 seconds of silence, or at 10 minutes.
- No word list, no fix-ups, no check for repeated text.

Web:

- The browser's `webkitSpeechRecognition` (Safari sends the audio to Apple).
  Safari ends it on silence. The page cannot give it a word list at all.

## Evidence from his own messages

I ran a count over the last 200 messages in `~/.night-roll-bridge/terminal.json`
(messages #1122 through #1321, median 312 characters, longest 1,733).

- 9 of the 200 contain a run of six or more words twice. Some are him
  naturally repeating himself; at least four are clearly the bug: #1257, #1311,
  #1315, #1320. In each, a whole earlier block comes back later, word for word.
  Example, #1320: "...I don't know. I just wasn't working very good either on
  my iPad ... it was not." appears, then 95 words later the same block again.
- All four are long messages (150 words or more), which means they crossed at
  least one 50-second restart or a long pause.
- Mis-hearings found by pattern: "get hub" 2, "nitro" 2, "night role" 3,
  "IT IT…" 5. "Night Roll" came out right 23 times and "GitHub" 3 times, so it
  is hit and miss, which is what a missing word list looks like.

I did not listen to audio or run the app. The cause below is read from the code
and matches the shape of these four messages; the builder should confirm it
with a test built from them before changing anything.

## Diagnosis

1. **Repeats and mid-text insertion (ours).** A recognition task that is
   ending sends one last result. On current iOS that result can hold only the
   last stretch of what it heard, not the whole segment. `isRestart` sees that
   it shares under half its words with the segment's text and calls it a new
   sentence, so a block that is already in the text is added again. Before
   #1315 it was added at the end, after newer words (so new speech looked like
   it was typed into the middle). After #1315 it is added right after its own
   segment, which fixes the order but still leaves the block there twice.
   The reverse also happens: after a real "new sentence", the next result can
   be the full text again, which then replaces the short entry, and the older
   words exist twice.
2. **No word list.** `SFSpeechAudioBufferRecognitionRequest.contextualStrings`
   is never set. That is the supported way to say "expect Night Roll, GitHub,
   Fretworks".
3. **The one-minute engine.** Every 50 seconds there is a hand-over. Each
   hand-over can clip a word, lose sentence context (worse punctuation and
   capitals at the seam) and trigger problem 1.
4. **Last words can be lost on Stop.** `stop()` discards the tasks at once, so
   the final, corrected result for the last few words never arrives; he keeps
   the rougher partial text.
5. **Punctuation.** `addsPunctuation` is on, but each segment is punctuated on
   its own, so sentences that cross a seam get odd capitals and no period
   ("...kinda hard to see Check boxes on the settings").
6. **Smaller things worth checking, not confirmed as causes.** `taskHint` is
   not set to `.dictation`. The microphone session allows Bluetooth; with
   AirPods connected the iPad switches to the low-quality phone-call
   microphone, which hurts accuracy a lot.
7. **Web.** No word list is possible, Safari stops on silence, and the audio
   goes to Apple's servers. The page can only fix the text afterwards.

## Options

All are free. "Effort" is builder time.

| | Option | Quality | Speed | Works offline | Privacy | Effort native | Effort web |
|---|---|---|---|---|---|---|---|
| a1 | Keep Apple's old engine; add word list, repeat guard, keep last words | Names much better; repeats gone; seams remain | Live, as now | Yes | On iPad | About 1 day | Text fix-ups only, half a day |
| a2 | Apple's new engine (SpeechAnalyzer, iOS 26+) | Better long-form accuracy and punctuation; no seams | Live | Yes | On iPad | 2–3 days plus a half-day trial | None (native only) |
| b | Whisper inside the app (WhisperKit) | Best for names and accents | Text appears 1–3 s after each pause, not word by word | Yes | On iPad | 4–6 days; a 600 MB+ model download; memory pressure | None |
| c | Record on iPad, transcribe on the Mac with Whisper | Same as b | 2–4 s after Stop | No: needs the Mac bridge | His own devices | 2 days (bridge + app) | 1 day, same endpoint |
| d | iPad keyboard dictation / SuperWhisper keyboard | Keyboard dictation good; SuperWhisper very good | Live | Yes | On iPad | None | None |
| e | Clean the text before sending (fix-up table, remove repeats, optional AI pass) | Fixes known errors only | Instant (table) / 1–3 s (AI) | Table yes | On iPad | Half a day | Half a day |

### (a1) Improve what we have

- **Word list** through `contextualStrings`: the suite's names (Night Roll,
  Fretworks, Retro Player, GitHub, TestFlight, Claude, Xcode, Tailscale,
  Front Desk, Worker), music words (chord, annotation, arpeggio, triplet,
  "F sharp minor" style chord names), and per app whatever is open: song
  title, album, track names. Apple suggests keeping it to roughly a hundred
  phrases. The host app passes its own words through the existing `Dictation`
  seam; BridgeChat holds the shared ones.
- **Repeat guard**: when a "new sentence" is already contained in that
  segment's text, drop it instead of adding it. And when a result contains the
  previous entry, fold the two instead of keeping both.
- **Keep the last words**: on Stop, wait up to about a second for the final
  result before discarding the task. On Send, behaviour stays as now (#395).
- **Limits**: the 50-second seams stay. A heavier Apple feature exists (a
  custom language model with pronunciations, iOS 17+); skip it, Phase 2
  replaces this engine anyway.

### (a2) Apple's new engine: SpeechAnalyzer / SpeechTranscriber

- Introduced in iOS 26. Built for long recordings: no one-minute limit, runs on
  the iPad, and each result says whether it is still changing ("volatile") or
  final, with the audio time it covers. That removes the 50-second restart,
  `isRestart` and `place` entirely for devices that have it.
- The speech model is a system download managed by iOS (not counted in our app
  size); the first use may show a short "preparing" wait.
- The app's minimum is iOS 17, so this is a second engine behind the same
  `Dictation` seam, chosen with an availability check; the old engine stays
  for iOS 17 and 18.
- **To confirm in a half-day trial before building:** whether the new
  transcriber honours a word list (the API has a context with contextual
  strings; reports differ on whether the long-form transcriber or only the
  dictation-style transcriber uses it), and whether the iOS 27 SDK on his
  Xcode adds anything. I have not verified either on a device.

### (b) Whisper in the app

- WhisperKit (open source, MIT licence, Swift package, Core ML). The
  large-v3-turbo model is about 600 MB to 1.5 GB depending on the variant and
  needs around a gigabyte or more of memory while running; an M4 iPad Pro
  transcribes much faster than real time. Smaller models (about 80–250 MB) are
  lighter and less accurate.
- Whisper accepts a "prompt" of expected words, which works well for names.
- Costs: a large download for every user who turns it on, memory next to the
  audio engine (the app already has a 600 MB budget for big console songs),
  a new dependency in three apps, and text that appears in chunks rather than
  word by word. Whisper also has its own habit of repeating a sentence or
  inventing words during silence, so it needs silence detection in front.
- These figures are from published model cards and benchmarks as I remember
  them, not measured on his iPad.

### (c) Whisper on the Mac through the bridge

- The iPad records the audio while Apple's live text shows as now. On Stop the
  app sends the recording to a new bridge endpoint; the Mac runs Whisper
  (whisper.cpp or WhisperKit's command-line tool, large-v3-turbo) and the
  better text replaces the draft a few seconds later. If the Mac does not
  answer, the live text simply stays.
- A minute of speech is a few hundred kilobytes compressed, fine over
  Tailscale, including from the Philippines as long as the Mac is on.
- Only helps Josh (store users have no bridge). That is acceptable: he is the
  heaviest user, and it is the cheapest way to learn whether Whisper really
  hears his voice better before paying for option b.
- The web panel can use the same endpoint.

### (d) Keyboard dictation and SuperWhisper

- The iPad keyboard's own mic key works in the draft box today, uses Apple's
  best dictation, has no time limit, and never touches our stitching code. The
  price is that the keyboard must be up, which takes half the panel.
- SuperWhisper on iPad is a third-party keyboard. iOS does not let a keyboard
  use the microphone itself, so it has to jump to its own app to record and
  come back, and he has to switch keyboards each time. On the Mac it is one
  global hotkey, which is why it felt easy there. This is an iOS rule; we
  cannot improve it from our side.
- Not a plan, but a usable fallback today while Phase 1 is built.

### (e) Clean-up before sending

- **Fix-up table** (instant, no AI): "get hub" → GitHub; "nitro", "night
  wall", "night role" → Night Roll; "fret works" → Fretworks; "test flight" →
  TestFlight; "cloud code" → Claude Code. One shared list, applied only to
  dictated text, never to typed text. Catches what the word list misses, and
  is the only thing available on the web.
- **Repeat removal** (instant, no AI): at Stop and at Send, if a run of eight
  or more words appears twice in the dictated part, remove the later copy.
  A safety net behind the repeat guard in a1.
- **AI pass**: not recommended as the default. The reader is already Claude,
  which copes with "get hub"; a rewrite adds a wait and can change his
  meaning. If wanted later, Apple's on-device model can do it for free.
- **One line for the bridge prompt** (free): tell the receiving session that
  his messages are dictated and list the known mis-hearings, so it never acts
  on "nitro" literally.

## Recommended plan

### Phase 1 — biggest win, fast (about 1 day; lands after the #1315 fix)

Shared BridgeChat package (so Night Roll, Fretworks and the tuner all get it):

1. Repeat guard in `DictationText.place` + repeat removal at Stop/Send.
   Tests first, built from the real texts of #1257, #1311, #1315 and #1320.
2. Word list: shared list in BridgeChat, plus words from the host app (open
   song, album, track names). Set `taskHint = .dictation`.
3. Fix-up table in `DictationText`, applied to what is shown in the draft.
4. Keep the last words on Stop.

Web (`note-editor.js`): the same fix-up table and repeat removal inside
`micJoin`'s caller, with vm tests. Nothing else is possible there.

Bridge: the one-line "these messages are dictated" note in the session prompt.

Checks: unit tests for every text function; then Josh dictates two long
messages (over a minute each, with pauses, saying "Night Roll" and "GitHub")
on the iPad. Simulator audio stays muted for agents.

### Phase 2 — Apple's new engine (half-day trial, then 2–3 days)

1. Trial on his iPad: the same spoken paragraph through the old and the new
   engine, with and without the word list. Keep the numbers in this file.
2. If it wins: `AnalyzerDictation` behind the `Dictation` seam for iOS 26+,
   old engine kept for iOS 17–18. Fix-ups and repeat removal stay on top.

### Phase 3 — only if names are still wrong after Phase 2

Option c: bridge endpoint + Whisper on the Mac, replacing the draft on Stop,
for native and web. If that proves clearly better and he wants it away from
the Mac, then consider option b (Whisper in the app) as its own project.

Not planned: option b now, an AI rewrite pass, the SuperWhisper keyboard.

## Risks

- Two builders in the same two files (`SpeechDictation.swift`,
  `DictationText.swift`). Phase 1 starts only after #1315 is merged and
  upstreamed to `claude-bridge`.
- A fix-up can be wrong for another user ("nitro" could be meant). The table
  is short, lives in one file, and applies only in the AI panel.
- Repeat removal could delete a deliberate repeat. Eight exact words in a row
  is rare in real speech; the test set includes his natural repeats (#1190,
  #1204) to prove they survive.
- Phase 2 depends on an API I have not run on his device; that is why it
  starts with a trial and not a build.

## QUESTIONS (the builder uses the default unless Josh says otherwise)

1. Which words go in the list? **Default:** the built-in list above plus the
   open song's title, album and track names, automatically. No settings screen
   for it.
2. Remove repeated blocks automatically? **Default:** yes, silently, eight or
   more identical words in a row, dictated text only.
3. Always rewrite "nitro" / "night wall" to "Night Roll" (and the rest of the
   table)? **Default:** yes, in the AI panel of all three apps and the web.
4. Does Phase 1 go into 1.1 or wait for 1.2? **Default:** into `rc-1.1`, next
   to the #1315 fix, because it is the same file and he is testing that build
   now. The new engine (Phase 2) waits for 1.2.
5. Do you dictate with AirPods in? **Default:** assume no and change nothing.
   If yes, the builder makes dictation prefer the iPad's own microphone.
6. Whisper on the Mac (Phase 3)? **Default:** not built unless you still see
   wrong names after Phase 2.
