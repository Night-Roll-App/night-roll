# Soundfont samples

Instrument samples: FluidR3_GM by Frank Wen, MIT License, rendered to single
notes by Benjamin Gleitzman (midi-js-soundfonts).

- The author's own readme, in the package that Debian ships
  (https://sources.debian.org/data/main/f/fluid-soundfont/3.1-5.3/README):
  "I hereby release Fluid under the MIT license, as described in COPYING."
- The rendered notes: https://github.com/gleitz/midi-js-soundfonts (folder
  `FluidR3_GM`). Its LICENSE.txt is MIT too. Its README says "Released under
  Creative Commons Attribution 3.0 license" of this SoundFont; that is not the
  author's statement (docs/design/instruments-licence.md in the night-roll repo).
- Changes: each instrument's `<name>-mp3.js` wrapper was converted to plain
  JSON (note name → data URI), one file per instrument in this folder. The
  per-note MP3 recordings themselves are unchanged.

## The SoundFont's notice (its COPYING)

Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

## The notice of midi-js-soundfonts (its LICENSE.txt)

Copyright (C) 2012 Benjamin Gleitzman (gleitz@mit.edu)

The same permission notice as above, word for word, applies.
