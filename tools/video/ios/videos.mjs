// tools/video/ios/videos.mjs — the upload words and the frame settings of each simulator-recorded how-to video.
// The steps themselves are the UI test Driver/UITests/<Name>Video.swift (import-songs → ImportSongsVideo).
//   captionY      the caption's center as a share of the frame height (pick a band with no controls under it)
//   cropTopPt     points cut off the top of the screen (the status bar)
//   importMaxSec  the longest the import screen may stay on camera (it is sped up to fit)
//   downloads     manifest => paths under DEMO_DIR put in Files › Downloads (default: every demo album's zip)
export const META = {
  "import-songs": {
    title: "How to import your songs · Night Roll Retro Player",
    description: [
      "Import your music files into Night Roll Retro Player — several games at once, straight from the zips you downloaded:",
      "tap ＋ Import files…, pick them all, and every song lands in your Library, ready to play,",
      "with every note on the piano roll. Drag the round handle on the progress line to jump anywhere in a song.",
      "",
      "The three albums in this video (Lantern Keep, Pocket Tides, Glass Meridian) are original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79,
    cropTopPt: 62,
    importMaxSec: 5,
  },
  "scrub-and-loop": {
    title: "Scrub and loop · Night Roll Retro Player",
    description: [
      "Jump anywhere in a song and loop just the part you want in Night Roll Retro Player:",
      "drag the round handle on the bar at the bottom to move through the song, pause, drag along the ruler",
      "at the top of the piano roll over a few bars, and tap ▶ — it loops just those bars.",
      "A tap on the loop switches it off, and ⏮ (back) starts the song over.",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79,
    cropTopPt: 62,
    importMaxSec: 3,
    downloads: m => [m.albums.find(a => a.kind === "nsf").zip],
  },
  "first-minute": {
    title: "Your first minute · Night Roll Retro Player",
    description: [
      "Open Night Roll Retro Player, close the Library and tap ▶: the starter piece plays and every note lights up on the piano roll.",
      "⏸ pauses; the button at the top left opens the Library, where ＋ Import files… brings in your own music.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, downloads: () => [],
  },
  "get-files": {
    title: "Getting files onto your iPhone · Night Roll Retro Player",
    description: [
      "Keep your music files in the Files app (On My iPhone or iCloud Drive).",
      "Press and hold the file, tap Share, then Retro Player: it opens and imports. Or use ＋ Import files… inside the app.",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, importMaxSec: 3,
    downloads: m => ["chips/" + m.albums.find(a => a.kind === "nsf").chip],
  },
  "channels": {
    title: "Hear each channel · Night Roll Retro Player",
    description: [
      "Open the sheet's Tracks tab while a song plays: one row per sound channel. S plays one channel alone,",
      "M mutes it, the slider sets its volume. For listening only — your files never change.",
      "(This video has no sound: it shows where the controls are.)",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, importMaxSec: 2,
    downloads: m => [m.albums.find(a => a.kind === "nsf").zip],
  },
  "up-next": {
    title: "Up next, shuffle and repeat · Night Roll Retro Player",
    description: [
      "Start a track and the rest of its game lines up after it. The sheet's Up next tab shows the order; tap one to jump.",
      "Shuffle mixes the order; Repeat cycles between the whole game, this song, and stopping at the end.",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, importMaxSec: 2,
    downloads: m => [m.albums.find(a => a.kind === "nsf").zip],
  },
  "loop-fade-speed": {
    title: "Loops, fade and speed · Night Roll Retro Player",
    description: [
      "Game music loops forever; Settings decides when the player moves on. Loop count: how many loops before the next song",
      "(∞ until you tap Next). Fade: seconds of fade-out. Speed: 25–200 %, the pitch stays the same.",
      "(This video has no sound: it shows where the controls are.)",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, importMaxSec: 2,
    downloads: m => [m.albums.find(a => a.kind === "nsf").zip],
  },
  "manage-library": {
    title: "Manage your Library · Night Roll Retro Player",
    description: [
      "Search finds games and tracks. ✕ removes a game from this device (tap again to be sure) — your files in Files stay.",
      "Import its zip again to bring it back.",
      "",
      "The albums in this video (Lantern Keep, Pocket Tides, Glass Meridian) are original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, importMaxSec: 3,
  },
  "help-tab": {
    title: "The Help tab · Night Roll Retro Player",
    description: [
      "The sheet's last tab is Help: search it and tap a topic to read it. With Apple Intelligence on, you can also ask in your own words.",
    ].join("\n"),
    captionY: 0.79, cropTopPt: 62, downloads: () => [],
  },
  "track-names": {
    title: "Track names come from the .m3u · Night Roll Retro Player",
    description: [
      "Why are my tracks just numbers? NES and Game Boy music files hold the music but not the track names:",
      "those come in the .m3u playlist that ships beside the file. Import them together (or keep them in the same zip)",
      "and every track gets its name. Imported the music without it? Open one of its songs, then import the .m3u",
      "on its own and tap Name them.",
      "",
      "The music in this video (Lantern Keep) is original demo music written for Night Roll and released into the public domain.",
    ].join("\n"),
    captionY: 0.79,
    cropTopPt: 62,
    importMaxSec: 2,
    downloads: m => { const a = m.albums.find(a => a.kind === "nsf"); return ["chips/" + a.chip, "chips/" + a.m3u]; },
  },
};
