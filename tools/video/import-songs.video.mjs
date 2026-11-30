// How-to video 1: "Import your songs" — Retro Player edition, phone portrait (YouTube Shorts).
// Open the app → ＋ Import files… → three games' zips picked together (NES, Game Boy, Super NES — the demo
// albums, our own public-domain music) → the import screen fills → Done → the Library → play a little of
// each game → drag the playhead. `npm run video -- import-songs` (tools/video/run.mjs) or the workflow.
import { test } from "@playwright/test";
import path from "node:path";
import { ROOT, createVideo, finishVideo, titleCard, caption, captionOff, tap, drag, pause, startAudioProbe } from "./helpers.mjs";
import { DEMO_SET, DEMO_DIR, demoSongs } from "./fixtures.mjs";

export const META = {
  title: "How to import your songs · Night Roll Retro Player",
  description: [
    "Import your music files into Night Roll Retro Player — several games at once, straight from the zips you downloaded:",
    "tap ＋ Import files…, pick them all, and every song lands in your Library, ready to play,",
    "with every note on the piano roll. Drag the playhead to jump anywhere in a song.",
    "",
    "The three albums in this video (Lantern Keep, Pocket Tides, Glass Meridian) are original demo music written for Night Roll and released into the public domain.",
  ].join("\n"),
  songs: demoSongs(), // the soundtrack: whatever the probe saw playing, matched by title
};

const playing = page => page.evaluate(() => { try { return { key: window.currentPath || "", on: !!window.playing }; } catch (e) { return { key: "", on: false }; } });

test("import your songs", async ({ browser }) => {
  test.setTimeout(900_000);
  const v = await createVideo(browser, "import-songs", META);
  const { page, tl } = v;
  try {
    await page.addInitScript(() => { window.__NR_EXPOSE = true; }); // src/devtools.js mirrors app state onto window for the probes below
    await page.route(/^(?!.*localhost)/, r => r.abort()); // nothing off this machine
    await page.goto("/index.html");
    const booted = t => page.waitForFunction(() => { try { return !!window.song; } catch (e) { return false; } }, null, { timeout: t });
    // a module request can stall on the local python server at background priority (boot.js never served,
    // 2026-11-29): one reload — the intro card still covers the screen, so it never shows
    await booted(30_000).catch(async () => { await page.reload(); await booted(45_000); });
    await page.locator("#playersheet.on").waitFor({ timeout: 15_000 }); // a fresh device opens on the Library
    await startAudioProbe(page, tl);

    await titleCard(page, tl, "Night Roll Retro Player", "Import your songs", "Three games, three sound chips — one pick", 3200);

    await caption(page, tl, "This is your Library", "Everything on this device");
    await pause(page, 2400);

    await caption(page, tl, "Tap ＋ Import files…");
    const chooser = page.waitForEvent("filechooser");
    await tap(page, page.locator("#playerbody button.primary", { hasText: "Import files" }), { after: 300 });
    await caption(page, tl, "Pick your downloads — zips and all", DEMO_SET.map(a => a.system).join(" · "));
    await pause(page, 2600);
    await (await chooser).setFiles(DEMO_SET.map(a => path.join(ROOT, DEMO_DIR, a.zip)));

    await page.locator("#importsheet.on").waitFor({ timeout: 30_000 });
    tl.mark("importStart");
    await caption(page, tl, "All three import at once", "Each game fills in as its songs finish");
    const done = page.locator("#imppdone");
    await done.waitFor({ state: "visible", timeout: 600_000 });
    tl.mark("importEnd"); // finish.mjs speeds up a long wait between these two marks
    await pause(page, 1500);
    await caption(page, tl, "All done — tap Done");
    await tap(page, done);

    await page.locator("#playersheet.on").waitFor({ timeout: 15_000 });
    await caption(page, tl, "Your games are in the Library");
    await pause(page, 2200);

    for (const [i, a] of DEMO_SET.entries()) {
      if (!(await page.locator("#playersheet.on").isVisible())) await tap(page, page.locator("#playerlib"), { after: 500 });
      await caption(page, tl, i ? "Next: " + a.album : a.album, a.system + " · tap ▶ to play");
      await pause(page, 1300);
      const before = (await playing(page)).key;
      await tap(page, page.locator("#playerbody button[aria-label='Play " + a.album + "']"), { after: 200 });
      await page.waitForFunction(k => { try { return window.playing && window.currentPath !== k; } catch (e) { return false; } }, before, { timeout: 120_000 });
      if (i === 0) {
        await caption(page, tl, "It plays through the sound chip it was written for", "and every note lights up on the piano roll");
        await pause(page, 5500);
      } else await pause(page, 4800);
    }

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

    await titleCard(page, tl, "Night Roll Retro Player", "That's it", "Import · open the Library · tap play", 3400, { keep: true });
  } finally {
    await finishVideo(v); // a failed run still leaves its frames and timeline to look at
  }
});
