// Builds docs/architecture/overview.html from the .md pages (diagrams + first paragraph + notable list).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const dir = process.argv[2];
const pages = ["README.md", "night-roll-web.md", "night-roll-ipad.md", "retro-player.md", "guitar-and-ear.md",
  "piano-and-tuner.md", "bridge-and-chat.md", "shared-pieces.md", "agent-workflow.md"];
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/\[([^\]]+)\]\(([^)]+)\.md\)/g, (m, t, f) => `<a href="#${f}">${t}</a>`);
let nav = "", body = "";
for (const p of pages) {
  const id = p === "README.md" ? "suite" : p.replace(/\.md$/, "");
  const lines = readFileSync(path.join(dir, p), "utf8").split("\n");
  let title = p === "README.md" ? "The suite on one page" : lines[0].replace(/^# /, "");
  // first paragraph after the title
  let i = 1; while (i < lines.length && !lines[i].trim()) i++;
  let para = []; while (i < lines.length && lines[i].trim() && !lines[i].startsWith("#")) para.push(lines[i++]);
  let figs = "", h2 = "", notable = [], inNotable = false, cur = null;
  for (let j = 0; j < lines.length; j++) {
    const l = lines[j];
    if (l.startsWith("## ")) { h2 = l.slice(3); inNotable = /^What's notable/.test(h2); cur = null; continue; }
    if (l.startsWith("```mermaid")) {
      let k = j + 1, src = []; while (!lines[k].startsWith("```")) src.push(lines[k++]);
      j = k;
      const cap = h2 === "Components" ? "Components" : h2;
      figs += `<figure><figcaption>${inline(cap)}</figcaption><div class="scroll"><pre class="mermaid">${esc(src.join("\n"))}</pre></div></figure>\n`;
      continue;
    }
    if (inNotable) {
      if (l.startsWith("- ")) { cur = [l.slice(2)]; notable.push(cur); }
      else if (cur && l.startsWith("  ")) cur.push(l.trim());
    }
  }
  nav += `<li><a href="#${id}">${esc(title)}</a></li>`;
  body += `<section id="${id}"><h2>${esc(title)}</h2>\n<p class="lede">${inline(para.join(" "))}</p>\n${figs}` +
    (notable.length ? `<h3>What's notable</h3><ul class="notable">${notable.map(n => `<li>${inline(n.join(" "))}</li>`).join("")}</ul>` : "") +
    `<p class="src">Source: <code>docs/architecture/${p}</code></p></section>\n`;
}
const html = `<title>Night Roll Architecture</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400&display=swap">
<style>
/* Layout: one reading column of sections; each diagram sits on its own panel that scrolls sideways if wide. */
:root {
  --bg: #f6f7fb; --panel: #ffffff; --fg: #1b2030; --muted: #5a6278; --line: #d9dceb; --accent: #4b3fd1; --code: #eceef8;
  --display: "Space Grotesk", "Avenir Next", "Segoe UI", sans-serif;
  --text: Inter, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #12131c; --panel: #1a1c29; --fg: #e7e9f5; --muted: #a0a6bf; --line: #2e3147; --accent: #a79cff; --code: #24273a; color-scheme: dark } }
:root[data-theme="dark"] {
  --bg: #12131c; --panel: #1a1c29; --fg: #e7e9f5; --muted: #a0a6bf; --line: #2e3147; --accent: #a79cff; --code: #24273a; color-scheme: dark }
body { background: var(--bg); color: var(--fg); font: 15px/1.55 var(--text); margin: 0;
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 28px 56px; }
main { max-width: 1040px; margin: 0 auto; display: flex; flex-direction: column; gap: 44px; min-width: 0; }
header h1 { font: 700 34px/1.1 var(--display); margin: 0 0 8px; text-wrap: balance; }
header p { color: var(--muted); max-width: 65ch; margin: 0; }
nav ul { list-style: none; padding: 0; margin: 18px 0 0; display: flex; flex-wrap: wrap; gap: 8px; }
nav a { display: block; padding: 5px 11px; border: 1px solid var(--line); border-radius: 999px; color: var(--fg); text-decoration: none; font-size: 13px; background: var(--panel); }
nav a:hover, nav a:focus-visible { border-color: var(--accent); color: var(--accent); outline: none; }
section { display: flex; flex-direction: column; gap: 14px; min-width: 0; border-top: 2px solid var(--fg); padding-top: 16px; }
h2 { font: 700 23px/1.2 var(--display); margin: 0; text-wrap: balance; }
h3 { font: 600 12px/1.2 var(--text); letter-spacing: .09em; text-transform: uppercase; color: var(--muted); margin: 8px 0 0; }
.lede { max-width: 68ch; margin: 0; }
figure { margin: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; min-width: 0; }
figcaption { font: 600 13px/1.3 var(--text); padding: 10px 14px; border-bottom: 1px solid var(--line); color: var(--accent); }
.scroll { overflow-x: auto; padding: 14px; }
pre.mermaid { margin: 0; font: 12px/1.45 var(--mono); color: var(--muted); min-width: min-content; text-align: center; }
ul.notable { margin: 0; padding-left: 18px; max-width: 72ch; display: flex; flex-direction: column; gap: 6px; }
code { font: 12.5px var(--mono); background: var(--code); padding: 1px 4px; border-radius: 3px; overflow-wrap: anywhere; }
a { color: var(--accent); }
.src { color: var(--muted); font-size: 13px; margin: 0; }
</style>
<main>
<header>
<h1>Night Roll Architecture</h1>
<p>Every system in the suite as diagrams: seven apps, the shared engines and packages under them, the bridge that connects the iPad to the coding agents, and the workflow that builds it all. Written from the code on 2026-12-02. The source is <code>docs/architecture/</code> in the night-roll repository; each section names its page there.</p>
<nav aria-label="Sections"><ul>${nav}</ul></nav>
</header>
${body}</main>
<script>
// Standalone fallback: the artifact viewer draws the diagrams itself; opened as a plain file, load Mermaid once.
setTimeout(function () {
  if (window.mermaid || document.querySelector(".scroll svg")) return;
  var s = document.createElement("script");
  s.src = "https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js";
  s.onload = function () {
    var dark = matchMedia("(prefers-color-scheme: dark)").matches;
    window.mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "neutral" });
    window.mermaid.run({ querySelector: "pre.mermaid" });
  };
  document.head.appendChild(s);
}, 3000);
</script>
`;
writeFileSync(path.join(dir, "overview.html"), html);
console.log("wrote", html.length, "bytes;", (html.match(/class="mermaid"/g) || []).length, "diagrams");
