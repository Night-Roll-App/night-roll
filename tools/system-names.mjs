#!/usr/bin/env node
// tools/system-names.mjs — finds game-system and maker names in what a person can read, outside the one list
// (src/systems.js). Used by tests/system-names.test.mjs, and by hand:
//
//   node tools/system-names.mjs              the repo: src/, help, index.html and the other pages; exit 1 on a hit
//   node tools/system-names.mjs <package>    a folder made by tools/package.mjs --plain-names: every file, the list included
//
// What is read: in .js/.mjs every string (parsed, so comments do not count), in .html the text and the attributes a
// person sees or hears, in .json/.webmanifest/.md the whole text. A string with no space and no capital letter
// ("nes", "albums/snes/", "../psx/psf.mjs") is code: a folder, an id, a file, never a word on a screen.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseModule } from "./split/scope.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const LIST = "src/systems.js";
// Short names count only as they are written (NES, never "lines" or "nes"); long ones in any case. The systems we do not
// play yet are here too, so the first text that names one has to go through the list.
const SHORT = "S?NES|FDS|N64|PS[1-5X]|GB[AC]|SMS|C64|MSX2?|NDS|3DS|PC[- ]?88|PC[- ]?98|X68000|SEGA|NEC";
const LONG = "famicom|nintendo|game ?boy|game ?gear|gamecube|genesis|mega ?drive|master system|sega|dreamcast|play ?station|pc[ -]engine|turbo ?grafx(?:-?16)?|" +
  "neo ?geo|amiga|commodore|atari|zx spectrum|xbox|wii|sony|konami|capcom|namco|sunsoft|hudson soft|square ?(?:soft|enix)";
const MAKERS = "Square(?='s| AKAO| smds)|Rare(?='s| music| driver)"; // names that are also plain words
const NAME = new RegExp("(?<![A-Za-z0-9])(?:" + SHORT + "|" + MAKERS + "|" + LONG.replace(/[a-z]/g, c => "[" + c + c.toUpperCase() + "]").replace(/\(\?:-\?16\)/, "(?:-?16)") + ")(?![A-Za-z0-9])", "g");
const LOWER = /(?<![\w.-])(?:s?nes|n64|ps[12]|psx|gbc|gba)(?![\w-])/g; // on a page "type nes" is a name too; in code it is a folder
export function namesIn(text, page) { // {{key}} is the list's own word
  const t = String(text).replace(/\{\{[\w.]+\}\}/g, "");
  return [...new Set((t.match(NAME) || []).concat(page && t.match(LOWER) || []))];
}

// The exceptions: file, the exact text around the name, and why it may stay. Nothing broader: an entry that matches
// nothing any more fails the test, so the list cannot rot.
export const ALLOWED = [
  {file: "tools/spc/spc.mjs", text: "SNES-SPC700 Sound File Data", why: "the first bytes of an .spc file, compared with a file's; never shown"},
  {file: "src/audio/chip.js", text: "SNES-SPC700 Sound File Data", why: "the first bytes of an .spc file, compared with a file's; never shown"},
  {file: "src/player/covers-match.js", text: "PlayStation_2", why: "a list's name in the public cover database, matched against its answer; never shown"},
  {file: "src/player/covers-match.js", text: "PlayStation", why: "the same"},
];

const isCode = s => !/[A-Z ]/.test(s);
function jsStrings(text, file) {
  const out = [];
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === "Literal" && typeof n.value === "string") out.push([n.loc.start.line, n.value]);
    else if (n.type === "TemplateElement") out.push([n.loc.start.line, n.value.cooked || n.value.raw]);
    for (const k in n) if (k !== "loc" && k !== "range") walk(n[k]);
  })(parseModule(text, file).ast);
  return out.filter(([, s]) => !isCode(s));
}
function htmlStrings(text) {
  const blank = m => m.replace(/[^\n]/g, " ");
  const t = text.replace(/<!--[\s\S]*?-->/g, blank).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, blank);
  const out = [], lineAt = i => t.slice(0, i).split("\n").length;
  for (const m of t.matchAll(/\b(?:title|placeholder|aria-label|aria-description|alt|content|value)="([^"]*)"/g)) out.push([lineAt(m.index), m[1]]);
  t.replace(/<[^>]*>/g, blank).split("\n").forEach((l, i) => { if (l.trim()) out.push([i + 1, l.trim()]); });
  return out;
}
export function stringsOf(file, text) {
  if (/\.m?js$/.test(file)) return jsStrings(text, file);
  if (/\.html$/.test(file)) return htmlStrings(text);
  if (/\.(json|webmanifest|md|txt)$/.test(file)) return text.split("\n").map((l, i) => [i + 1, l]);
  return [];
}
// → {hits: [{file, line, name, text}], used: the ALLOWED entries that matched}
export function scan(files, read, {allowed = ALLOWED} = {}) {
  const hits = [], used = new Set();
  for (const file of files) for (let [line, s] of stringsOf(file, read(file))) {
    for (const a of allowed) if (a.file === file && s.includes(a.text)) { used.add(a); s = s.split(a.text).join(" "); }
    for (const name of namesIn(s, /\.html$/.test(file))) { const at = s.indexOf(name); hits.push({file, line, name, text: s.slice(Math.max(0, at - 40), at + 60).replace(/\s+/g, " ")}); }
  }
  return {hits, used};
}
function walk(root, rel, out) {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) return out;
  if (statSync(abs).isDirectory()) { for (const e of readdirSync(abs).sort()) walk(root, path.posix.join(rel, e), out); }
  else out.push(rel);
  return out;
}
export const PAGES = ["index.html", "help", "src", "app.webmanifest", "404.html", "privacy.html"];
export function repoFiles(root = ROOT) { return PAGES.flatMap(p => walk(root, p, [])).filter(f => f !== LIST); }
// a package: everything in it but the vendored libraries (their own licences) — the AI library's pages are ours and count
export function packageFiles(dir) { return walk(dir, "", []).filter(f => !f.startsWith("vendor/") || f.startsWith("vendor/ai/web/")); }
export const lineOf = h => h.file + ":" + h.line + ": " + h.name + " in \"" + h.text + "\"";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] && path.resolve(process.argv[2]);
  const files = dir ? packageFiles(dir) : repoFiles();
  const {hits} = scan(files, f => readFileSync(path.join(dir || ROOT, f), "utf8"));
  for (const h of hits) console.log(lineOf(h));
  console.log(hits.length ? hits.length + " names outside " + LIST : "no system or maker name in " + files.length + " files" + (dir ? "" : " outside " + LIST));
  process.exit(hits.length ? 1 : 0);
}
