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

- A chop on your own song is only a view now: this device's copy, Versions and Save As keep the whole song, so reopening a chopped song no longer loses bars; Compare works under a chop. Until the iPad app update that can trim a song, a song with a chop on can't be published at all — not its music and not its annotations, and Publish all skips it — and its copy in the iPad's Files waits too; take the chop off to publish. A song saved while chopped may show as edited after this update (its published copy was only the chopped part) and stays that way until it can be published. A copy saved while chopped by an older version is checked once when opened, and the old copy kept in Versions
- A meter change, a start chop or a deleted meter/chop on published annotations now stays put after a reload or a Publish; a published annotation deleted after a meter change stays deleted; a tempo change in a song with a pickup publishes at the right beat; in a song whose meter you haven't set, a tempo change publishes where you hear it (counted in 4/4, as playback counts) instead of by the imported file's own meter label
- Opening a console song no longer freezes the app when its sound fails to render in the background: it plays synthesized voices, and ▶ tries again
- Settings opens full screen
- Settings: the tab row no longer disappears on long pages
- Song chats start leaner: the song's Claude no longer carries the Worker backlog
- Retro Player: no stuck console render after a quick Next; ▶ waits once and a second tap cancels
- Speak: a stretch of eight or more words the recognizer hands back twice is dropped, and in the AI panel "get hub", "night role" and similar mis-hearings become GitHub and Night Roll
- Settings → Other → Check saved copies: lists this device's song copies against their published copies (reads only, changes nothing)

## 2026-11-30

First changelog. Earlier changes: see `git log`.
