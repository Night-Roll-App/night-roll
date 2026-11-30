// How-to video 1: "Import your songs" — Retro Player edition, phone portrait (YouTube Shorts).
// Open the app → ＋ Import files… → a zip of songs → the import screen fills → Done → the Library →
// play a song → drag the playhead. Run by .github/workflows/howto-video.yml only (never on this Mac).
import { test } from "@playwright/test";
import path from "node:path";
import { ROOT, createVideo, finishVideo, titleCard, caption, captionOff, tap, drag, pause, startAudioProbe } from "./helpers.mjs";
import { ALBUM, TUNES, ZIP_NAME, FILE_BASE } from "./fixtures.mjs";

const FIXTURES = path.join(ROOT, "tmp", "video-fixtures");
const SONG = TUNES[0].title;

export const META = {
  title: "How to import your songs · Night Roll Retro Player",
  description: [
    "Import a whole zip of music files into Night Roll Retro Player in a few taps:",
    "tap ＋ Import files…, pick the zip, and every song lands in your Library — ready to play,",
    "with every note on the piano roll. Drag the playhead to jump anywhere in a song.",
    "",
    "The songs in this video are original demo tunes written for it (CC0).",
  ].join("\n"),
  // the soundtrack: song keys are matched by these titles (finish.mjs renders them from this NSF)
  songs: TUNES.map((t, i) => ({ title: t.title, nsf: path.join("tmp", "video-fixtures", FILE_BASE + ".nsf"), n: i + 1 })),
};

test("import your songs", async ({ browser }) => {
  test.setTimeout(300_000);
  const v = await createVideo(browser, "import-songs", META);
  const { page, tl } = v;
  await page.addInitScript(() => { window.__NR_EXPOSE = true; }); // src/devtools.js mirrors app state onto window for the probes below
  await page.route(/^(?!.*localhost)/, r => r.abort()); // nothing off this machine
  await page.goto("/index.html");
  await page.waitForFunction(() => { try { return !!window.song; } catch (e) { return false; } }, null, { timeout: 30_000 });
  await page.locator("#playersheet.on").waitFor({ timeout: 15_000 }); // a fresh device opens on the Library
  await startAudioProbe(page, tl);

  await titleCard(page, tl, "Night Roll Retro Player", "Import your songs", "A whole zip of music, in a few taps", 3200);

  await caption(page, tl, "This is your Library", "Everything on this device");
  await pause(page, 2400);

  await caption(page, tl, "Tap ＋ Import files…");
  const chooser = page.waitForEvent("filechooser");
  await tap(page, page.locator("#playerbody button.primary", { hasText: "Import files" }), { after: 300 });
  await caption(page, tl, "Pick a .zip of songs", "Straight from Files — no unzipping");
  await pause(page, 2200);
  await (await chooser).setFiles(path.join(FIXTURES, ZIP_NAME));

  await page.locator("#importsheet.on").waitFor({ timeout: 30_000 });
  await caption(page, tl, "Every song in the zip imports", "Each track shows up as it finishes");
  await pause(page, 2500);
  const done = page.locator("#imppdone");
  await done.waitFor({ state: "visible", timeout: 180_000 });
  await pause(page, 1200);
  await caption(page, tl, "All done — tap Done");
  await tap(page, done);

  await page.locator("#playersheet.on").waitFor({ timeout: 15_000 });
  await caption(page, tl, "Your album is in the Library");
  await pause(page, 1600);
  // the Library can repaint once more right after Done (a finished job), folding the album back: tap until it stays open
  const album = page.locator("#playerbody .psgametitle", { hasText: ALBUM });
  const track = page.locator("#playerbody .pstracks .fitem", { hasText: SONG });
  for (let i = 0; i < 4 && !(await track.isVisible()); i++) {
    if (await album.getAttribute("aria-expanded") !== "true") await tap(page, album);
    await pause(page, 600);
  }
  if (!(await track.isVisible())) { // still folded: a search always shows its hits
    await tap(page, page.locator("#playerbody input[type=search]"));
    await page.keyboard.type(SONG, { delay: 90 });
    await pause(page, 800);
  }
  await caption(page, tl, "Tap a song to play it");
  await pause(page, 1200);
  await tap(page, track, { after: 200 });
  await page.waitForFunction(() => { try { return !!window.playing; } catch (e) { return false; } }, null, { timeout: 60_000 });

  await caption(page, tl, "It plays through the sound chip it was written for", "and every note lights up on the piano roll");
  await pause(page, 4800);

  // the playhead's tag sits in the strip right above the notes: grab it and drag it ahead
  const g = await page.evaluate(() => {
    const r = window.canvas.getBoundingClientRect();
    return { x: r.left + window.stripPlayheadX(), y: r.top + (window.STRIP_Y + window.RULER_H) / 2, left: r.left, width: r.width };
  });
  await caption(page, tl, "Drag the playhead to jump ahead");
  await pause(page, 900);
  const to = { x: Math.min(g.left + g.width * 0.85, g.x + g.width * 0.5), y: g.y };
  await drag(page, { x: g.x, y: g.y }, to, { ms: 1800 });
  await pause(page, 1500);
  await caption(page, tl, "…and it plays on from there");
  await pause(page, 4000);
  await captionOff(page, tl);
  await pause(page, 600);

  await titleCard(page, tl, "Night Roll Retro Player", "That's it", "Import a zip · open the Library · tap play", 3400, { keep: true });
  await finishVideo(v);
});
