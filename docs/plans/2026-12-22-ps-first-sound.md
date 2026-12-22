# PS1 / PS2 first sound within 3 s (story night-roll#29 AC1, AC2)

## Measured (Mac, 2026-12-22, main at 363d0cc4)

Songs: our own bytes, `makeDenseTestPSF` / `makeDenseTestPSF2` (16 channels, a 1.5-beat note on every beat on each,
3 minutes; the SPU's 24 voices busy). Through the real worker protocol (`handleStream`, mode "fill", the page's module
lists), timed from the file bytes to the point the page's ▶ starts:

| song | budget | session | first sound |
| --- | --- | --- | --- |
| PS1 3 min | web (2 GB) | fill | 136-153 ms (modules 37, read the song + plan 43, first 2 s chunk 55; 6 s cushion at 20× real time) |
| PS1 3 min | app / phone | window | ~100 ms |
| PS2 3 min | web | fill | 58-114 ms (41× real time) |
| PS2 3 min | app / phone | window | ~95 ms |
| PS1 / PS2 10 min | web | window | ~100 ms |

For comparison, the whole render the page used to wait for: PS1 1.6 s, PS2 1.8 s for the same 3-minute song.

## Where the time goes

Step 9 of docs/plans/2026-11-29-stream-all-chips.md (PR #45) already made PS1 / PS2 start from the first chunk: a
song whose whole render fits fills (`CHIPS.psf/psf2.fill = "clean"`, `startFill`'s `pre`), one that would downgrade
streams in windows. What is left of the wait is loading the modules and reading the song (under 0.1 s), then 2-6 s of
audio rendered at 20-40× real time.

Limits of the fixture: one looped sine, no psflib, SEQ/VAB and SQ/HD/BD only (no AKAO, SMDS or WDS). The render's
cost is per voice (no reverb is rendered), and 24 busy voices is more than most real songs keep, so it should not
understate a real rip much. The test starts from the smallest cushion (6 s); a device that was slow before waits for
up to 24 s of cushion, which is the device's speed, not the start.

## Plan

No code change to the audio path is needed for AC1 / AC2 on the Mac. Add the measurement:
- `makeDenseTestPSF` (tools/psx/make-test-seq.mjs), `makeDenseTestPSF2` (tools/ps2/make-test-sq.mjs, with a
  `vagAttr` option on `makeTestHD` so its sine loops).
- tests/ps-first-sound.test.mjs: per kind, the page's start rule (fill: the cushion ahead at the cushion rate;
  window: the visible horizon's chunks in), read from src/audio/chip-stream.js and chip.js so it follows them; fails
  above 3000 ms. 3-minute song on the web, app and phone budgets; a 10-minute song.
