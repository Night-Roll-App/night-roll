#!/usr/bin/env node
// tools/brand/piano/html.mjs — the pick-one sheet for a kit.mjs candidate set: each candidate's 1024 px
// icon (shown at 256, click for full size), the same at the 60 px home-screen size with iOS corners, and
// a 60 px strip to compare side by side. Reads docs/brand/mascots/<name>-icons.json, writes <name>-icons.html.
//   node tools/brand/piano/html.mjs piano|chat
import { readFileSync, writeFileSync } from "node:fs";
const name = process.argv[2] || "piano";
const T = {
  piano: ["Night Roll Piano icons", "Keywing, the drake whose wings are keyboards (sketch #4), in eight versions. P7 is the original drawing; the rest are redrawn on a 32×32 grid. P9–P14 follow Josh's pick: P2 (piano underneath, wings a little raised) with P3's feet and music notes."],
  chat: ["NR Chat icons", "Halloo (sketch #14). C1 is the original drawing, the one on the app now. C2–C8 keep him a hooded ranger holding a horn. C9–C16 follow Josh's reading of the original: not human, the horn IS his mouth. C17–C24 apply his two corrections: the horn leaves the face where the mouth is, below the eyes and nose, and it is his own skin colour."],
}[name];
const dir = new URL("../../../docs/brand/mascots/", import.meta.url);
const list = JSON.parse(readFileSync(new URL(name + "-icons.json", dir), "utf8"));
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
writeFileSync(new URL(name + "-icons.html", dir), `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${T[0]}</title>
<style>
  :root { color-scheme: dark; --bg:#0D1120; --panel:#161C30; --grid:#242C48; --text:#C7D0E8; --dim:#7A86AE; --gold:#E4C36A; --mono: ui-monospace,"SF Mono",Menlo,Consolas,monospace; }
  * { box-sizing: border-box; }
  html,body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 var(--mono); -webkit-text-size-adjust:100%; overflow-x:hidden; }
  main { max-width:1240px; margin:0 auto; padding:28px 16px 56px; }
  h1 { margin:0 0 6px; color:var(--gold); font-size:clamp(22px,5vw,32px); }
  h2 { margin:32px 0 12px; color:var(--gold); font-size:18px; }
  p.lede { margin:0 0 24px; color:var(--dim); max-width:70ch; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr)); gap:14px; }
  .card { background:var(--panel); border:1px solid var(--grid); border-radius:10px; padding:12px; display:grid; gap:10px; }
  .lab { font-weight:700; color:var(--gold); font-size:18px; } .lab span { color:var(--text); font-weight:400; font-size:14px; margin-left:8px; }
  .row { display:flex; gap:12px; align-items:flex-end; flex-wrap:wrap; }
  img { image-rendering:pixelated; display:block; background:var(--bg); }
  .big { width:100%; max-width:256px; aspect-ratio:1; border-radius:22.5%; }
  .small { width:60px; height:60px; border-radius:13.5px; image-rendering:auto; }
  .card p { margin:0; font-size:13px; color:#AEB8D4; }
  .strip { display:flex; flex-wrap:wrap; gap:18px; background:#000; border:1px solid var(--grid); border-radius:10px; padding:18px; }
  .strip figure { margin:0; display:grid; justify-items:center; gap:4px; font-size:12px; color:var(--dim); }
  .full img { width:100%; max-width:1024px; margin:0 0 6px; border-radius:22.5%; }
</style>
<main>
  <h1>${T[0]}</h1>
  <p class="lede">${T[1]} Each is shown large and at the 60 px home-screen size; the full 1024 px icons are at the bottom of the page.</p>
  <div class="grid">
${list.map(s => `    <div class="card"><div class="lab">${s.id}<span>${esc(s.name)}</span></div><div class="row"><a href="${name}/${s.id}-1024.png"><img class="big" src="${name}/${s.id}-1024.png" alt="${s.id}: ${esc(s.line)}"></a><img class="small" src="${name}/${s.id}-1024.png" alt=""></div><p>${esc(s.line)}</p></div>`).join("\n")}
  </div>
  <h2>At 60 px, side by side</h2>
  <div class="strip">
${list.map(s => `    <figure><img class="small" src="${name}/${s.id}-1024.png" alt="${s.id} at 60 px"><figcaption>${s.id}</figcaption></figure>`).join("\n")}
  </div>
  <h2>At 1024 px</h2>
  <div class="full">
${list.map(s => `    <div class="lab">${s.id}</div><img src="${name}/${s.id}-1024.png" alt="${s.id} at 1024 px" loading="lazy">`).join("\n")}
  </div>
</main>
`);
console.log(`docs/brand/mascots/${name}-icons.html`);
