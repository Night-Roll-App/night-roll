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

- Import: open an N64 game backup you own (.z64, .n64, .v64) — its music becomes an album, one row per sequence; only the small music part is kept, never the backup
- Import: an N64 game backup that can't be read in the background is read on the page instead (with a note), and one that stops answering says so instead of waiting forever
- Opening a console song no longer freezes the app when its sound fails to render in the background: it plays synthesized voices, and ▶ tries again
- Settings opens full screen
- Settings: the tab row no longer disappears on long pages
- Song chats start leaner: the song's Claude no longer carries the Worker backlog
- Retro Player: no stuck console render after a quick Next; ▶ waits once and a second tap cancels
- Speak: a stretch of eight or more words the recognizer hands back twice is dropped, and in the AI panel "get hub", "night role" and similar mis-hearings become GitHub and Night Roll

## 2026-11-30

First changelog. Earlier changes: see `git log`.
