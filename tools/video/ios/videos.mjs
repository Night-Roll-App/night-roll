// tools/video/ios/videos.mjs — the upload words and the frame settings of each simulator-recorded how-to video.
// The steps themselves are the UI test Driver/UITests/<Name>Video.swift (import-songs → ImportSongsVideo).
//   captionY      the caption's center as a share of the frame height (pick a band with no controls under it)
//   cropTopPt     points cut off the top of the screen (the status bar)
//   importMaxSec  the longest the import screen may stay on camera (it is sped up to fit)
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
};
