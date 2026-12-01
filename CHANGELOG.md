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
- Export score / tab: choose This song, This album or This folder; an album or folder exports in one go
- Exporting more than one file (several formats, per-part files, an album) gives you one zip instead of many downloads
- Export: the printed pages can show TAB under the staff, and "Notes text" is a fifth format
- Ask AI can export an album by name

## 2026-11-30

First changelog. Earlier changes: see `git log`.
