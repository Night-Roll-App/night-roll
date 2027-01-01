#!/usr/bin/env node
// tools/brand/round2-overview.mjs — round 2 of the new-app mascots on one page (Josh #2065): a row per picked
// round-1 candidate (D2 octopus, S1 chameleon, G4 beaver), the round-1 drawing first, then its variants a–d.
// Reads docs/brand/mascots/<app>/icons.json and <app>/round2/icons.json (tools/brand/<app>/icons.mjs and
// round2.mjs); writes docs/brand/mascots/round2-overview.png and .html.
//   node tools/brand/round2-overview.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { OUT, icon1024, shrink, label, CSS, card } from "./new-apps-kit.mjs";
import { canvas, hex } from "./dragon/png.mjs";

const APPS = [["drums", "D2", "DRUMS", "Drums: D2, the octopus"], ["sprite-editor", "S1", "SPRITE EDITOR", "Sprite editor: S1, the chameleon"], ["game-maker", "G4", "GAME MAKER", "Retro game maker: G4, the beaver"]];
const read = f => JSON.parse(readFileSync(new URL(f, OUT), "utf8"));
const sets = APPS.map(([dir, was, cap, title]) => ({ dir, cap, title, was: read(dir + "/icons.json").find(s => s.id === was), list: read(dir + "/round2/icons.json") }));
const T = 232, PAD = 12, HEAD = 44, LAB = 30, cols = 5, cellW = T + PAD * 2;
const W = cols * cellW + PAD * 2, rowH = HEAD + LAB + T + PAD * 2;
const cv = canvas(W, sets.length * rowH + PAD, "#080B16");
sets.forEach((set, r) => {
  const y0 = r * rowH + PAD;
  label(cv, set.cap, PAD * 2, y0 + 10, 5, "#C7D0E8");
  [set.was, ...set.list].forEach((s, i) => {
    const x = PAD + i * cellW, y = y0 + HEAD;
    // the round-1 drawing sits on a darker card, its id in grey: it is the reference, not a candidate
    cv.rect(x + 4, y, cellW - 8, LAB + T + PAD, hex(i ? "#161C30" : "#0D1120"));
    label(cv, s.id, x + PAD, y + 6, 4, i ? "#E4C36A" : "#929CC2");
    shrink(icon1024(s).buf, 1024, x + PAD, y + LAB, T, cv);
  });
});
cv.save(new URL("round2-overview.png", OUT));
writeFileSync(new URL("round2-overview.html", OUT), `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mascots, round 2</title>
<style>
  ${CSS}
  .card.was { background:var(--bg); } .card.was .lab { color:var(--dim); }
</style>
<main>
  <h1>Mascots, round 2</h1>
  <p class="lede">Variants of the three round-1 picks (Josh #2065). Each row starts with the round-1 drawing for comparison; pick by id (D2a, S1c, G4b…). Each app's own page shows them at 60 px and 1024 px; the family rules are in <a href="new-apps.md" style="color:#7D95F0">new-apps.md</a>.</p>
${sets.map(set => `  <h2><a href="${set.dir}/round2/icons.html" style="color:inherit">${set.title}</a></h2>
  <div class="grid">
${card(set.was, set.dir + "/").replace('class="card"', 'class="card was"')}
${set.list.map(s => card(s, set.dir + "/round2/")).join("\n")}
  </div>`).join("\n")}
</main>
`);
console.log("docs/brand/mascots/round2-overview.png", W + "x" + cv.H, "+ .html");
