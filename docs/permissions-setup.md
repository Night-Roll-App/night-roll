# Fewer approval prompts — do this at the Mac (Josh, 2026-11-30 #1318/#1319)

Claude isn't allowed to loosen its own permissions, so this is a paste job for you.
Goal: inside `~/work/night-roll/` (all the app repos), reading and writing files,
git commit/push, and GitHub (`gh`) never ask. Everything outside that folder,
Apple uploads, deleting things, and sending messages still ask.

## Steps (about 2 minutes)

1. Open `~/.claude/settings.json` in any editor (it already exists).
2. Find the `"permissions"` block and its `"allow"` list. Add these lines inside
   the list (keep everything already there; add commas between entries):

```json
"Read(//Users/joshuacough/work/night-roll/**)",
"Edit(//Users/joshuacough/work/night-roll/**)",
"Bash(git *)",
"Bash(gh *)",
"Bash(node /Users/joshuacough/work/night-roll/*)",
"Bash(env -C /Users/joshuacough/work/night-roll/*)",
"Bash(swift test *)",
"Bash(swift build *)",
"Bash(xcodebuild build *)",
"Bash(xcodebuild build-for-testing *)"
```

   (`//` at the start means "this exact folder on the Mac"; one `/` would mean
   relative to the settings file.)

3. Save. In the Claude session at the Mac, type `/permissions` to see them listed
   (that also reloads them). Nothing needs restarting.

## Also: let finished helpers clear their own cards

In the same file, under `"hooks"`, there is already a `"PermissionDenied"` entry
that runs `node $HOME/work/night-roll/claude-bridge/tools/bridge-hook.mjs`.
Copy that entry twice, naming the copies `"SubagentStop"` and `"SessionEnd"`
(same command, timeout 5). Then a card from a helper that has finished closes by
itself instead of sitting there for 30 minutes.

## What still asks (on purpose)

- Anything outside `~/work/night-roll/`
- App Store uploads / TestFlight (`testflight.sh`, App Store Connect changes)
- Installing tools, deleting files outside the repos
- Sending email or messages for you

If a card still pops up for something you think is routine, send me its text and
I'll write the one extra line to add here.
