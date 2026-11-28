// Writes bards.html and player-icons.html in the style of docs/brand/mascots/app-icons.html.
import { readFileSync, writeFileSync } from "node:fs";
const page = (title, h1, lede, list) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: dark; --bg:#0D1120; --panel:#161C30; --grid:#242C48; --text:#C7D0E8; --dim:#7A86AE; --gold:#E4C36A; --mono: ui-monospace,"SF Mono",Menlo,Consolas,monospace; }
  * { box-sizing: border-box; }
  html,body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 var(--mono); -webkit-text-size-adjust:100%; overflow-x:hidden; }
  main { max-width:1000px; margin:0 auto; padding:28px 16px 56px; }
  h1 { margin:0 0 6px; color:var(--gold); font-size:clamp(22px,5vw,32px); }
  p.lede { margin:0 0 24px; color:var(--dim); max-width:60ch; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr)); gap:14px; }
  .card { background:var(--panel); border:1px solid var(--grid); border-radius:10px; padding:12px; display:grid; gap:10px; }
  .lab { font-weight:700; color:var(--gold); font-size:18px; }
  .row { display:flex; gap:12px; align-items:flex-end; }
  canvas { image-rendering:pixelated; background:var(--bg); display:block; border-radius:4px; }
  .big { width:144px; height:144px; } .small { width:60px; height:60px; }
  .card p { margin:0; font-size:13px; color:#AEB8D4; }
</style>
<main>
  <h1>${h1}</h1>
  <p class="lede">${lede}</p>
  <div class="grid" id="G"></div>
</main>
<script>
(function () {
  var ICONS = ${JSON.stringify(list.map(({ id, name, line, pal, px }) => ({ id, name, line, pal, px })))};
  function draw(cv, s, px) {
    var sc = Math.floor(px / 24); cv.width = cv.height = 24 * sc;
    var c = cv.getContext('2d'); c.fillStyle = '#0D1120'; c.fillRect(0, 0, cv.width, cv.height);
    s.px.forEach(function (row, y) { for (var x = 0; x < 24; x++) { var ch = row[x]; if (ch !== '.') { c.fillStyle = s.pal[ch]; c.fillRect(x * sc, y * sc, sc, sc); } } });
  }
  ICONS.forEach(function (s) {
    var card = document.createElement('div'); card.className = 'card';
    card.innerHTML = '<div class="lab">' + s.id + '</div><div class="row"><canvas class="big"></canvas><canvas class="small"></canvas></div><p></p>';
    card.querySelector('p').textContent = s.line;
    var cs = card.querySelectorAll('canvas'); draw(cs[0], s, 144); draw(cs[1], s, 60);
    document.getElementById('G').appendChild(card);
  });
})();
</script>
`;
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
writeFileSync(new URL("bards.html", import.meta.url), page("Spoony Bards", "Spoony, the bard",
  "Eight takes on Spoony, the Night Roll Retro Player mascot (replacing #12 Lark's drawing), in the sprites.json style. Each large and at the 60 px home-screen size.", rd("bards.json")));
writeFileSync(new URL("player-icons.html", import.meta.url), page("Player Icon Candidates", "Night Roll Retro Player icons",
  "App icon candidates built from the three strongest bards (B1, B6, B8), framed like app-icons.json. Each large and at the 60 px home-screen size.", rd("player-icons.json")));
console.log("ok");
