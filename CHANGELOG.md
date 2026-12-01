# Changelog — Night Roll (web, nightrollapp.com/app)

Every user-visible change to the web app gets a line under "Unreleased" in the
same push (CI checks this — NIGHT-ROLL.md "Changelog"). Plain words, what the
person sees. The web app updates itself from main, so entries move to a dated
heading (`## 2026-12-01`) when a batch is called done.

The other apps keep their own CHANGELOG.md in their repos:
- Night Roll (iPad, native): night-roll-ipad
- Night Roll Fretworks: night-roll-guitar
- Night Roll Tuner: night-roll-tuner
- Night Roll Retro Player: app-player

## Unreleased

- Song chats start leaner: the song's Claude no longer carries the Worker backlog
- Retro Player: no stuck console render after a quick Next; ▶ waits once and a second tap cancels
- Retro Player: the bottom progress line is now a real scrubber you can drag to any point in the song
- Retro Player: ⏮ restarts the song if you are past its first 3 seconds, otherwise goes to the previous song
- Retro Player: songs start playing sooner on every console (Chip stream is now Auto by default)
- Retro Player: albums list their songs in the game's own order, and an import that stopped part-way says so in the Library
- Retro Player: an import that was cut off when the app closed picks up by itself the next time you open the app
- Retro Player: a dark margin past each end of the keyboard at full zoom
- Retro Player: a zip shared or opened from another app (share sheet, Open in) imports like ＋ Import files — an album per zip; a zip with no music says so

## 2026-11-30

First changelog. Earlier changes: see `git log`.
