#!/usr/bin/env node
// tools/brand/new-apps-overview.mjs — one page of every new-app mascot candidate (Josh #1656), for picking from a
// phone: a row per app (ear trainer E, drums D, sprite editor S, game maker G), each candidate labelled by its id.
// Reads docs/brand/mascots/<app>/icons.json (written by tools/brand/<app>/icons.mjs); writes
// docs/brand/mascots/new-apps-overview.png and .html.
//   node tools/brand/new-apps-overview.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { OUT, icon1024, shrink, label, CSS, card } from "./new-apps-kit.mjs";
import { canvas, hex } from "./dragon/png.mjs";

const APPS = [["ear", "EAR TRAINER", "Ear trainer"], ["drums", "DRUMS", "Drums"], ["sprite-editor", "SPRITE EDITOR", "Sprite editor"], ["game-maker", "GAME MAKER", "Retro game maker"]];
const sets = APPS.map(([dir, cap, title]) => ({ dir, cap, title, list: JSON.parse(readFileSync(new URL(dir + "/icons.json", OUT), "utf8")) }));
const T = 232, PAD = 12, HEAD = 44, LAB = 30, cols = 4, cellW = T + PAD * 2;
const W = cols * cellW + PAD * 2, rowH = HEAD + LAB + T + PAD * 2;
const cv = canvas(W, sets.length * rowH + PAD, "#080B16");
sets.forEach((set, r) => {
  const y0 = r * rowH + PAD;
  label(cv, set.cap, PAD * 2, y0 + 10, 5, "#C7D0E8");
  set.list.forEach((s, i) => {
    const x = PAD + i * cellW, y = y0 + HEAD;
    cv.rect(x + 4, y, cellW - 8, LAB + T + PAD, hex("#161C30"));
    label(cv, s.id, x + PAD, y + 6, 4);
    shrink(icon1024(s).buf, 1024, x + PAD, y + LAB, T, cv);
  });
});
cv.save(new URL("new-apps-overview.png", OUT));
writeFileSync(new URL("new-apps-overview.html", OUT), `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mascots for the new apps</title>
<style>
  ${CSS}
</style>
<main>
  <h1>Mascots for the new apps</h1>
  <p class="lede">Pick one per app by its id (E, D, S, G). Each app's own page shows them at 60 px and 1024 px; the family rules are in <a href="new-apps.md" style="color:#7D95F0">new-apps.md</a>.</p>
${sets.map(set => `  <h2><a href="${set.dir}/icons.html" style="color:inherit">${set.title}</a></h2>
  <div class="grid">
${set.list.map(s => card(s, set.dir + "/")).join("\n")}
  </div>`).join("\n")}
</main>
`);
console.log("docs/brand/mascots/new-apps-overview.png", W + "x" + cv.H, "+ .html");
