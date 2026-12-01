# One rule for tap and hold — what the industry does, and my pick

2026-12-01. For Josh. Applies to Night Roll (web and iPad), Fretworks, Tuner
and Retro Player.

## What the others do

"Checked" = I read the maker's own page today. "Search" = a search result
quoted it, I did not open the page. "Memory" = not looked up.

**Apple's guidelines (checked)**

- A hold menu "is hidden by default, so people might not know it's there."
- "Always make context menu items available in the main interface, too."
- Use hold menus the same way everywhere, or "people won't know where they
  can use the feature."
- A button may carry a menu of things tied to that button, and may open it
  on hold (Safari's Tabs button). Do not hide a view's main actions in a menu.
- Mouse and trackpad: right-click is the same thing as hold.

Sources:
https://developer.apple.com/design/human-interface-guidelines/context-menus
https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons

**Metronome**

| App | On / off | Its settings |
|---|---|---|
| Logic Pro for iPad (checked) | tap the button | hold the same button: a menu, with "Metronome Settings" in it. No separate control. |
| Logic Pro on Mac (search) | click | right-click or click-and-hold the same button |
| Ableton Live (checked) | click | a small pull-down arrow attached to the button, or right-click the button |
| BandLab (search; their page refused me) | click | a down arrow beside the metronome icon |
| GarageBand iPad (search) | tap the button (memory) | inside Song Settings, far from the button |
| Cubasis 3 (checked) | button or C key | on the app's Setup page |
| FL Studio Mobile (checked) | inside the tempo panel | volume is in the app's Settings |

Sources:
https://support.apple.com/en-us/guide/logicpro-ipad/use-the-metronome-lpipb46f43b3/2.0/ipados/17.0
https://www.ableton.com/en/manual/recording-new-clips/
https://help.bandlab.com/hc/en-us/articles/115002960274-Using-the-Metronome
https://support.apple.com/guide/garageband-ipad/chs2a762fad/ipados
https://download.steinberg.net/downloads_software/Cubasis/Cubasis_3_Web_Help/SETUP.html
https://www.image-line.com/fl-studio-learning/fl-studio-mobile-online-manual/html/plugins/FL%20Studio%20Mobile_Playlist.htm

**Track headers**

- GarageBand iPad (checked): tap selects; tap the selected one again for its
  menu (Rename, Duplicate, Delete). This is what your track chips do now.
- Logic Pro for iPad (search): tap the track icon for its menu; hold is for
  dragging the track.
- FL Studio Mobile (checked): hold the track icon for its menu.
- BandLab (search): a three-dot button, or hold the track icon.
- Ableton Live (checked): right-click the header.

https://support.apple.com/guide/garageband-ipad/chsb34b9a7c/ipados

**Folders / groups**

- Logic iPad (search) and Ableton Live (checked): a small arrow on the group
  opens and closes it. The group's menu is the same as any track's.

https://support.apple.com/guide/logicpro-ipad/lpip49b2d02e/ipados
https://www.ableton.com/en/manual/mixing/

**Is hold a main path or a hidden shortcut?** Split. Apple's own Logic for
iPad makes hold the only quick way to the metronome's options, with nothing
on screen to hint at it. Ableton and BandLab show an arrow you can see.
Apple's written rule sides with the arrow: hold is fine, but never the only
way. Nobody surveyed uses a separate gear for the metronome next to the
transport — the apps that separate it put it inside the main settings, where
it cannot be mistaken for anything else.

## My pick

Closest to C, made stricter.

1. **Tap does the control's one main thing.** Always, and always the same thing.
2. **Hold opens that control's menu.** Right-click on web. Hold never does
   anything else — no modes, no second action.
3. **Anything with a menu shows a small ▾ joined to it.** Tapping the ▾ opens
   the same menu as hold. The ▾ is part of the button (same outline, full
   height, a finger wide), so it cannot read as a separate thing. No ▾ means
   no menu, so there is nothing to hunt for.
4. **The gear means app Settings and nothing else.** One gear in each app.

Why not A (hold only): you would have to remember which buttons have a
menu, and holding is harder on sore hands than a tap. Why not B (tap opens a
panel): the metronome becomes two taps every time, and it is the control you
flip most.

**How you find things:** the ▾ is the whole answer. Hold is a shortcut for
when you already know. Nothing lives only behind hold.

**Exceptions — two, both stated as part of the rule:**

- A tool with no single action (Drummer, Bassist, AI) has "open its window"
  as its main thing. Tap opens it; its options are inside. No ▾.
- Chips are small, so the ▾ shows only on the selected track chip. Tapping a
  selected chip again still opens its menu, as today (GarageBand does this).

**What changes for you:** hold on a track chip opens its menu instead of
starting multi-select. "Select several" becomes the top item of that menu
(shift-click on web). Picked this so hold means one thing everywhere — say
if you want hold kept for multi-select on chips.

| Control | Tap | ▾ or hold | Change from today |
|---|---|---|---|
| Metronome | on / off | sound, volume, count-in | separate settings control removed |
| Track chip | select; tap again = menu | menu: volume, voice, color, mute, Select several | hold = menu, not multi-select |
| Group chip | open / close | menu: rename, color, ungroup, mute all | gains a visible ▾ |
| Loop button | loop on / off | loop choices (whole song, section, clear) | gains ▾ if it has choices |
| Drummer / Bassist | open its window | none | none |
| AI panel button | open / close the panel | none | none |
| Play | play / stop | none | none |
| Record | record / stop | count-in, what to record over | ▾ only if those options exist |

The same four lines hold in Fretworks, Tuner and Retro Player: their
metronome and tuner buttons get a ▾, and their gear is app Settings only.
