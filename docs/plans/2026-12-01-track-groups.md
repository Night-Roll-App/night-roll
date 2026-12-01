# Track groups — option B, as built (2026-12-01)

Josh #1181/#1183 asked for track groups ("melody" vs "counter-melody", look at
one group at a time). On 2026-11-27 a Fable advisor drew four options in Night
Roll's look (artifact https://claude.ai/artifact/PpHUXafhRqFpM1auHaprRo):
A — a Group row per track's voice menu; **B — select several chips, then
Group…** (recommended); C — folder rows; D — a groups grid sheet. Josh #1345
(2026-12-01): "implement it the way you proposed" — so B, with the advisor's
defaults, plus an automatic Drums group for songs with several drum tracks.

## What he sees and taps

- **Hold a track chip** (or tap **☐** at the row's end; right-click on a
  Mac): select mode. Chips grow tick boxes, a tap ticks, the selected (editing)
  track does not move. A strip under the row: **Group… · Hide · Show only ·
  Mute · Solo · Done**.
- **Group…** — a popover: existing group names as pills, "none" (out of any
  group), and a text field for a new one-word name. Done ends select mode.
- **Group chips** (dashed, ◆ in the first member's colour, a count) lead the
  track row. **Tap** = show only that group (it lights gold); tap again = all.
  **Hold** = Show only / Hide this group / Hear only / Rename… / Ungroup /
  Select these.
- **Drums**: a song with 2+ drum tracks (the app's own `trackIsDrums`: kit
  marker, channel 10, a drum name, or the Drums checkbox) and no saved Drums
  group shows them as a **Drums** group by itself. Nothing is written for it;
  his songs and published captures stay untouched until he edits the group.

## Defaults (the advisor's, kept)

- Hidden is not muted: a hidden group still plays. Hear only = solo.
- "Only this group" writes `hide=1` on every other track (and clears it on the
  group's own) as ONE undo step; saved with the song, so it comes back on
  relaunch and the other app honours it.
- One word per name (spaces become "-"; `none` is reserved). One group per track.
- Saved as `group=<Name>` on each member's `track:` annotation (JSON
  `"group"`). Ungrouping the automatic Drums group writes `group=none` on its
  members so it doesn't reappear.
- Select mode itself is never saved.

## AI

`group_tracks {group, tracks}`, `show_group {group?, only?, hide?, solo?}`,
`set_track {…, group?}`. Context block: a "track groups:" line when a song has
any (the automatic one marked "(automatic)").

## Native

Same data and rules (TrackGroups.swift): group chips in TrackStrip, long press
→ select mode with the same strip, Group… sheet, a group chip's context menu.

## Not in this build

Folder rows / folding (C), a grid sheet (D), groups in the Mixer or the Tracks
view lanes. Easy follow-ups if he wants them.
