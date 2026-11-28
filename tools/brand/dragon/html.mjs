// Writes dragons.html (same look as docs/brand/mascots/app-icons.html) from dragons.json.
import { readFileSync, writeFileSync } from "node:fs";
const [src = "dragons.json", dst = "dragons.html", h1 = "Dragon king icons", lede = "D1–D9: an original dragon king (crown of horns, glowing eyes, wings) playing an electric guitar, drawn as 32×32 pixel sprites on the site background #0D1120. Each one large and at the 60 px home-screen size."] = process.argv.slice(2);
const list = JSON.parse(readFileSync(src, "utf8"));
writeFileSync(dst, `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dragon Icon Candidates</title>
<style>
  :root { color-scheme: dark; --bg:#0D1120; --panel:#161C30; --grid:#242C48; --text:#C7D0E8; --dim:#7A86AE; --gold:#E4C36A; --mono: ui-monospace,"SF Mono",Menlo,Consolas,monospace; }
  * { box-sizing: border-box; }
  html,body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 var(--mono); -webkit-text-size-adjust:100%; overflow-x:hidden; }
  main { max-width:1100px; margin:0 auto; padding:28px 16px 56px; }
  h1 { margin:0 0 6px; color:var(--gold); font-size:clamp(22px,5vw,32px); }
  h2 { margin:32px 0 12px; color:var(--gold); font-size:18px; }
  p.lede { margin:0 0 24px; color:var(--dim); max-width:64ch; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr)); gap:14px; }
  .card { background:var(--panel); border:1px solid var(--grid); border-radius:10px; padding:12px; display:grid; gap:10px; }
  .lab { font-weight:700; color:var(--gold); font-size:18px; }
  .row { display:flex; gap:12px; align-items:flex-end; }
  canvas { image-rendering:pixelated; background:var(--bg); display:block; border-radius:4px; }
  .big { width:160px; height:160px; } .small { width:60px; height:60px; }
  .card p { margin:0; font-size:13px; color:#AEB8D4; }
  .strip { display:flex; flex-wrap:wrap; gap:16px; background:var(--panel); border:1px solid var(--grid); border-radius:10px; padding:16px; }
  .strip figure { margin:0; display:grid; justify-items:center; gap:4px; font-size:12px; color:var(--dim); }
  .strip canvas { border-radius:13px; }
</style>
<main>
  <h1>${h1}</h1>
  <p class="lede">${lede}</p>
  <div class="grid" id="G"></div>
  <h2>At 60 px, side by side</h2>
  <div class="strip" id="S"></div>
</main>
<script>
(function () {
  var ICONS = ${JSON.stringify(list.map(({ id, line, pal, px }) => ({ id, line, pal, px })))};
  function draw(cv, s, px) {
    var n = s.px.length, sc = Math.max(1, Math.floor(px / n)); cv.width = cv.height = n * sc;
    var c = cv.getContext('2d'); c.fillStyle = '#0D1120'; c.fillRect(0, 0, cv.width, cv.height);
    s.px.forEach(function (row, y) { for (var x = 0; x < n; x++) { var ch = row[x]; if (ch !== '.') { c.fillStyle = s.pal[ch]; c.fillRect(x * sc, y * sc, sc, sc); } } });
  }
  ICONS.forEach(function (s) {
    var card = document.createElement('div'); card.className = 'card';
    card.innerHTML = '<div class="lab"></div><div class="row"><canvas class="big" role="img"></canvas><canvas class="small" role="img"></canvas></div><p></p>';
    card.querySelector('.lab').textContent = s.id;
    card.querySelector('p').textContent = s.line;
    var cs = card.querySelectorAll('canvas'); cs.forEach(function (cv) { cv.setAttribute('aria-label', s.id + ': ' + s.line); });
    draw(cs[0], s, 160); draw(cs[1], s, 64);
    document.getElementById('G').appendChild(card);
    var f = document.createElement('figure'); f.innerHTML = '<canvas class="small"></canvas><figcaption></figcaption>';
    f.querySelector('figcaption').textContent = s.id; draw(f.querySelector('canvas'), s, 64);
    document.getElementById('S').appendChild(f);
  });
})();
</script>
`);
console.log("ok");
