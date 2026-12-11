// Loop seam: dragging the amber spans' edges on the ruler (Josh, 2026-10-28).
import { test, expect } from "@playwright/test";
import { openApp, newComposition, seedChord, cleanup, settleLayout } from "./helpers.mjs";

test.beforeEach(async ({ page }) => { await openApp(page); await newComposition(page); await seedChord(page); });
test.afterEach(async ({ page }) => cleanup(page));

test("a seam clears the ruler selection and its span edges drag longer", async ({ page }) => {
  await page.evaluate(() => {
    const bt = barTicks();
    // the song really is 12 bars long (a note in bar 12), not just told so: a
    // songEndTick set by hand was undone by the next computeSongEnd (1 bar from
    // the seeded chord), and dragSeamEdge clamps an edge to the song's end —
    // span 0 came back {a: bar 1 - a 16th, b: bar 1} (CI webkit, 2026-12-02 and 2026-12-11)
    song.tracks[0].notes.push({t: 11 * bt, d: bt, p: 48, v: 80});
    computeSongEnd();
    // a bar = 160 px: every edge on screen (an off-screen edge is not grabbable), and the
    // last one (800 px) short of playback's follow-scroll line (85% of the roll: ~976 px on
    // the webkit iPad viewport) — at 200 px/bar the seam's playhead crossed it and jumped
    // view.x between measuring and grabbing (CI webkit, 2026-12-02, twice)
    view.x = 0; view.pxq = 40;
    rangeSel = {a: 0, b: 2 * bt, cycle: true};
    seamStart([{a: bt, b: 2 * bt}, {a: 4 * bt, b: 5 * bt}], "pair");
    draw();
  });
  expect(await page.evaluate(() => rangeSel)).toBeNull();
  // seamStart also starts playback and writes the status line: wait until the
  // canvas and the view hold still before measuring the edge (CI webkit grabbed
  // the wrong spot twice on 2026-12-02 when it measured mid-relayout)
  await settleLayout(page);
  const geo = () => page.evaluate(() => new Promise(res => requestAnimationFrame(() => {
    const r = canvas.getBoundingClientRect(); res([r.left, r.top, r.width, view.x, view.pxq].join(","));
  })));
  await expect.poll(async () => (await geo()) === (await geo())).toBe(true);
  // where a tick sits on screen, read live: the target is taken AFTER the grab,
  // from the app's own mapping at that moment, so a zoom/scroll the press
  // itself causes (clampView) cannot send the finger to the wrong bar
  const xOf = mult => page.evaluate(m => {
    const r = canvas.getBoundingClientRect();
    return {x: r.left + RULER_W + (m * barTicks() / song.ppq) * view.pxq - view.x, y: r.top + 10, pxq: view.pxq, vx: view.x};
  }, mult);
  const from = await xOf(2); // the first span's right edge on the ruler
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  expect(await page.evaluate(() => !!(drag && drag.seamEdge)), "the press grabbed a seam edge").toBe(true);
  const to = await xOf(3);
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  const after = await xOf(3);
  expect({pxq: after.pxq, vx: after.vx}, `the view held still through the drag (grab: ${JSON.stringify(from)}, target: ${JSON.stringify(to)})`).toEqual({pxq: to.pxq, vx: to.vx});
  expect(await page.evaluate(() => songEndTick / barTicks()), "the song is still 12 bars").toBe(12);
  const spans = await page.evaluate(() => seam.spans);
  const bt = await page.evaluate(() => barTicks());
  expect(spans[0]).toEqual({a: bt, b: 3 * bt});
  expect(spans[1]).toEqual({a: 4 * bt, b: 5 * bt});
});
