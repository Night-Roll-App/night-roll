// docs/plans/2026-12-24-how-to-videos.make.mjs: writes the phone page 2026-12-24-how-to-videos.html from the plan
// beside it (summary, what exists, the first batch with each acceptance list, Josh's choices). The plan is the one
// source; run this again after any edit:  node docs/plans/2026-12-24-how-to-videos.make.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const md = readFileSync(path.join(HERE, "2026-12-24-how-to-videos.md"), "utf8");

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// inline markdown: **bold** and `code`
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
// the text between a heading line and the next heading of the same or a higher level
function section(startRe, level) {
  const lines = md.split("\n");
  const i = lines.findIndex(l => startRe.test(l));
  if (i < 0) throw new Error("no section " + startRe);
  const stop = new RegExp("^#{1," + level + "} ");
  let j = i + 1;
  while (j < lines.length && !stop.test(lines[j])) j++;
  return lines.slice(i + 1, j);
}
// bullets, with a wrapped bullet's following lines joined to it
function bullets(lines) {
  const out = [];
  for (const l of lines) {
    if (/^- /.test(l)) out.push(l.slice(2));
    else if (/^\s+\S/.test(l) && out.length) out[out.length - 1] += " " + l.trim();
    else if (l.trim() === "" || !out.length) continue;
    else break;
  }
  return out;
}
const tableRows = lines => lines.filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l)).slice(1).map(l => l.split("|").slice(1, -1).map(c => c.trim()));

// ---- summary
const summary = bullets(section(/^## Summary/, 2));
if (summary.length > 10) throw new Error("summary is over 10 lines");

// ---- what exists
const exists = tableRows(section(/^## 1\. /, 3)).map(([video, made, verdict, why]) => ({ video, made, verdict, why }));
const store = tableRows(section(/^### Store versions/, 3)).map(([app, inStore, notYet]) => ({ app, inStore, notYet }));

// ---- first batch: "### App (…)" then "**ID. Title** · 40 s · who · …" then bullets
const batch = [];
{
  const lines = section(/^## 3\. /, 2);
  let app = null, video = null, note = [];
  for (const l of lines) {
    const h = /^### (.+?) \((.+)\)$/.exec(l);
    const v = /^\*\*([A-Z]+-\d+)\. (.+?)\*\* · (.+)$/.exec(l);
    if (h) { app = { name: h[1], about: h[2], note: "", videos: [] }; batch.push(app); video = null; note = []; }
    else if (v && app) { video = { id: v[1], title: v[2], tags: v[3].split(" · ").map(t => t.trim()), items: [] }; app.videos.push(video); }
    else if (/^- /.test(l) && video) video.items.push(l.slice(2));
    else if (/^\s+\S/.test(l) && video && video.items.length) video.items[video.items.length - 1] += " " + l.trim();
    else if (app && !video && l.trim()) { note.push(l.trim()); app.note = note.join(" "); }
  }
}
const total = batch.reduce((n, a) => n + a.videos.length, 0);
if (total !== 15) throw new Error("first batch has " + total + " videos, the plan says 15");

// ---- choices: "1. **Title** text. Default: …" with wrapped lines
const choices = [];
for (const l of section(/^## 6\. /, 2)) {
  const m = /^(\d+)\. \*\*(.+?)\*\*\s*(.*)$/.exec(l);
  if (m) choices.push({ n: m[1], title: m[2].replace(/\.$/, ""), text: m[3] });
  else if (/^\s+\S/.test(l) && choices.length) choices[choices.length - 1].text += " " + l.trim();
}
for (const c of choices) {
  const i = c.text.indexOf("Default:");
  if (i < 0) throw new Error("choice " + c.n + " has no default");
  c.before = c.text.slice(0, i).trim();
  const rest = c.text.slice(i + 8).trim();
  const dot = rest.search(/\. /);
  c.def = dot < 0 ? rest : rest.slice(0, dot + 1);
  c.after = dot < 0 ? "" : rest.slice(dot + 2);
}

// ---- days
const days = tableRows(section(/^### Rough days/, 3)).map(([work, d]) => ({ work, d }));

const verdictClass = v => /Keep/.test(v) ? "ok" : "warn";
const tagClass = t => /waits/i.test(t) ? "wait" : /Josh plays/.test(t) ? "josh" : /leads/.test(t) ? "lead" : "";

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>How-to videos: the refreshed plan</title>
<meta name="claude:search" content="A plan for short how-to videos for four music apps: which existing videos to keep or record again, a first batch of 15 videos with a checklist for each, and eight choices with a default for each. A dark, single-column page made to be read and approved on a phone.">
<style>
  :root { --bg:#0D1120; --panel:#161C30; --panel2:#1C2340; --grid:#242C48; --text:#C7D0E8; --dim:#929CC2; --accent:#5B78E8; --gold:#E4C36A; --ok:#5BC48A; --warn:#E89A4B; }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
  main { max-width: 820px; margin: 0 auto; padding: 16px; }
  .brand { font: 600 15px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 2px; color: var(--gold); padding: 8px 0 0; }
  .brand i { color: var(--dim); font-style: normal; }
  h1 { font-size: 24px; line-height: 1.2; margin: 8px 0 4px; color: #fff; text-wrap: balance; }
  .sub { color: var(--dim); margin: 0 0 4px; }
  h2 { font-size: 19px; margin: 0 0 10px; color: #fff; }
  h3 { font-size: 16px; margin: 0 0 6px; color: #fff; text-wrap: balance; }
  p { margin: 0 0 8px; } ul { margin: 0; padding-left: 20px; } li { margin: 6px 0; }
  code { font: 13px ui-monospace, "SF Mono", Menlo, monospace; color: var(--gold); overflow-wrap: anywhere; }
  b { color: #fff; }
  section { background: var(--panel); border: 1px solid var(--grid); border-radius: 12px; padding: 16px; margin: 14px 0; }
  nav { display:flex; flex-wrap:wrap; gap:8px; margin: 12px 0 0; }
  nav a { color: var(--text); text-decoration:none; background: var(--panel2); border:1px solid var(--grid); border-radius: 999px; padding: 9px 14px; font-size: 14px; min-height: 40px; }
  nav a:focus-visible, nav a:hover { border-color: var(--accent); }
  .card { background: var(--panel2); border:1px solid var(--grid); border-radius: 10px; padding: 12px 14px; margin: 10px 0 0; min-width: 0; }
  .card p:last-child { margin-bottom: 0; }
  .id { font: 600 12px ui-monospace, "SF Mono", Menlo, monospace; color: var(--gold); letter-spacing: 1px; }
  .tags { display:flex; flex-wrap:wrap; gap:6px; margin: 0 0 8px; }
  .tag { font-size: 12.5px; line-height: 1.3; padding: 3px 9px; border-radius: 999px; border:1px solid var(--grid); color: var(--dim); }
  .tag.josh { color: var(--gold); border-color: #5d5231; }
  .tag.wait { color: var(--warn); border-color: #6a4a2a; }
  .tag.lead { color: var(--ok); border-color: #2c5b44; }
  .verdict { font-weight: 600; } .verdict.ok { color: var(--ok); } .verdict.warn { color: var(--warn); }
  .dim { color: var(--dim); font-size: 14px; }
  .about { color: var(--dim); font-size: 14px; margin: -4px 0 4px; }
  .def { border-left: 3px solid var(--gold); padding: 2px 0 2px 10px; margin: 6px 0; }
  .def span { display:block; font-size: 12px; letter-spacing: 1px; text-transform: uppercase; color: var(--gold); }
  .grid2 { display:grid; grid-template-columns: 1fr 1fr; gap: 0 12px; } @media (max-width: 700px) { .grid2 { grid-template-columns: 1fr; } }
  .row { display:flex; justify-content:space-between; gap:12px; padding: 8px 0; border-top: 1px solid var(--grid); }
  .row:first-of-type { border-top: 0; } .row .n { color:#fff; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .row.total { font-weight: 600; color:#fff; }
  footer { color: var(--dim); font-size: 13px; padding: 4px 2px 24px; }
</style>
</head>
<body>
<main>
  <div class="brand">NIGHT <i>//</i> ROLL</div>
  <h1>How-to videos: the refreshed plan</h1>
  <p class="sub">The question: do we need to redo all our videos? 24 December 2026.</p>
  <nav aria-label="On this page">
    <a href="#summary">Summary</a><a href="#exists">What exists</a><a href="#batch">First batch</a><a href="#choices">Choices</a><a href="#days">Days</a>
  </nav>

  <section id="summary">
    <h2>Summary</h2>
    <ul>${summary.map(s => `<li>${inline(s)}</li>`).join("")}</ul>
  </section>

  <section id="exists">
    <h2>What exists today</h2>
    ${exists.map(e => `<div class="card"><h3>${inline(e.video)}</h3><p><span class="verdict ${verdictClass(e.verdict)}">${esc(e.verdict.replace(/\*\*/g, ""))}</span> <span class="dim">· made ${inline(e.made)}</span></p><p>${inline(e.why)}</p></div>`).join("\n    ")}
    <h3 style="margin-top:18px">What the store has today</h3>
    <p class="dim">From the repos, not from Apple. The recorder checks at Apple before it records.</p>
    ${store.map(s => `<div class="card"><h3>${inline(s.app)}</h3><p><b>In the store:</b> ${inline(s.inStore)}</p><p><b>Not yet:</b> ${inline(s.notYet)}</p></div>`).join("\n    ")}
  </section>

  <section id="batch">
    <h2>First batch: ${total} videos</h2>
    <p class="dim">Each list is what the video must show before it counts as done. "Josh plays" means Josh records the sound of a guitar once, about an hour in all; the script reuses it.</p>
    ${batch.map(a => `<h3 style="margin-top:18px">${esc(a.name)}</h3><p class="about">${inline(a.about)}</p>${a.note ? `<p class="dim">${inline(a.note)}</p>` : ""}
    <div class="grid2">${a.videos.map(v => `<div class="card"><div class="id">${v.id}</div><h3>${inline(v.title)}</h3><div class="tags">${v.tags.map(t => `<span class="tag ${tagClass(t)}">${inline(t)}</span>`).join("")}</div><ul>${v.items.map(i => `<li>${inline(i)}</li>`).join("")}</ul></div>`).join("\n    ")}</div>`).join("\n    ")}
  </section>

  <section id="choices">
    <h2>The ${choices.length} choices that are Josh's</h2>
    <p class="dim">Say nothing and the default is used. Only the first one needs a yes.</p>
    ${choices.map(c => `<div class="card"><div class="id">CHOICE ${c.n}</div><h3>${inline(c.title)}</h3>${c.before ? `<p>${inline(c.before)}</p>` : ""}<p class="def"><span>Default</span>${inline(c.def)}</p>${c.after ? `<p class="dim">${inline(c.after)}</p>` : ""}</div>`).join("\n    ")}
  </section>

  <section id="days">
    <h2>Rough days for the recorder</h2>
    ${days.map(d => `<div class="row${/Total/.test(d.work) ? " total" : ""}"><span>${inline(d.work)}</span><span class="n">${inline(d.d)}</span></div>`).join("\n    ")}
    <p class="dim" style="margin-top:10px">Worker days, estimated. Order: Retro Player, Night Roll, Fretworks 1.0, then Tuner when it is out.</p>
  </section>

  <footer>The full plan, with the later list and how recording works: <code>docs/plans/2026-12-24-how-to-videos.md</code> in the night-roll repo. Story night-roll#31.</footer>
</main>
</body>
</html>
`;
writeFileSync(path.join(HERE, "2026-12-24-how-to-videos.html"), html);
console.log("wrote the page:", summary.length, "summary lines,", exists.length, "existing,", total, "videos,", choices.length, "choices");
