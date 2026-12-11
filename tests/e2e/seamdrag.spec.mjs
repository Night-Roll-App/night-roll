// Loop seam: dragging the amber spans' edges on the ruler (Josh, 2026-10-28).
import { test, expect } from "@playwright/test";
import { openApp, newComposition, seedChord, drag, cleanup, settleLayout } from "./helpers.mjs";

test.beforeEach(async ({ page }) => { await openApp(page); await newComposition(page); await seedChord(page); });
test.afterEach(async ({ page }) => cleanup(page));

test("a seam clears the ruler selection and its span edges drag longer", async ({ page }) => {
  await page.evaluate(() => {
    const bt = barTicks();
    songEndTick = Math.max(songEndTick, 12 * bt);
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
  const pt = await page.evaluate(() => { // the first span's right edge on the ruler
    const r = canvas.getBoundingClientRect(), bt = barTicks();
    return {x: r.left + RULER_W + (2 * bt / song.ppq) * view.pxq - view.x, y: r.top + 10, bx: (bt / song.ppq) * view.pxq};
  });
  await drag(page, {x: pt.x, y: pt.y}, {x: pt.x + pt.bx, y: pt.y});
  const spans = await page.evaluate(() => seam.spans);
  const bt = await page.evaluate(() => barTicks());
  expect(await page.evaluate(() => view.x), "the view never scrolled under the drag").toBe(0);
  expect(spans[0]).toEqual({a: bt, b: 3 * bt});
  expect(spans[1]).toEqual({a: 4 * bt, b: 5 * bt});
});
