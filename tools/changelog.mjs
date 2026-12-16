#!/usr/bin/env node
// tools/changelog.mjs — changelog entries as one file per change, so a merge to main never makes the PRs still waiting
// conflict on CHANGELOG.md (every PR that added an "Unreleased" line went CONFLICTING the moment another one landed).
// An entry is changelog.d/<branch-or-slug>.md holding one or more "- ..." lines in the changelog's own words.
// Two PRs never write the same file. tools/changelog-check.mjs accepts a fragment or a direct CHANGELOG.md edit.
//   node tools/changelog.mjs                         print what is unreleased: the Unreleased lines, then each fragment
//   node tools/changelog.mjs --check                 every fragment is well formed
//   node tools/changelog.mjs --release "<heading>"   at release: Unreleased and every fragment become "## <heading>"
//                                                    (e.g. 2026-12-17) in CHANGELOG.md, the fragments are deleted
//   (--dir <repo> picks another root; tests use it.)  `npm run changelog:release -- 2026-12-17`
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/;

export function entryFiles(dir) {
  const d = path.join(dir, "changelog.d");
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => !f.startsWith(".")).sort().map(f => path.join(d, f));
}

// Problems with the fragments, each "<file>: <why>".
export function checkEntries(dir) {
  const out = [];
  for (const f of entryFiles(dir)) {
    const rel = path.relative(dir, f);
    if (!NAME.test(path.basename(f))) { out.push(`${rel}: name it <branch>.md (letters, digits, . _ -)`); continue; }
    if (!fs.statSync(f).isFile()) { out.push(`${rel}: not a file`); continue; }
    const lines = fs.readFileSync(f, "utf8").split("\n").filter(l => l.trim());
    if (!lines.length) out.push(`${rel}: empty`);
    else if (!lines[0].startsWith("- ")) out.push(`${rel}: each entry starts with "- " (a changelog line)`);
    else if (lines.some(l => l.startsWith("#"))) out.push(`${rel}: no headings: the release step adds them`);
  }
  return out;
}

// The changelog split at "## Unreleased": head (through that line), its lines, and the rest (from the next heading).
function split(text) {
  const lines = text.split("\n");
  const at = lines.findIndex(l => l.trim() === "## Unreleased");
  if (at < 0) throw new Error('no "## Unreleased" heading');
  let end = lines.findIndex((l, i) => i > at && l.startsWith("## "));
  if (end < 0) end = lines.length;
  return { head: lines.slice(0, at + 1), body: lines.slice(at + 1, end).filter(l => l.trim()), rest: lines.slice(end) };
}

export function unreleased(dir) {
  const { body } = split(fs.readFileSync(path.join(dir, "CHANGELOG.md"), "utf8"));
  return [...body, ...entryFiles(dir).flatMap(f => fs.readFileSync(f, "utf8").split("\n").filter(l => l.trim()))];
}

export function release(dir, heading) {
  if (!heading || heading.trim() === "Unreleased") throw new Error("--release needs the new version's heading, e.g. 2026-12-17");
  const problems = checkEntries(dir);
  if (problems.length) throw new Error(problems.join("\n"));
  const file = path.join(dir, "CHANGELOG.md");
  const lines = unreleased(dir);
  if (!lines.length) throw new Error("nothing unreleased");
  const { head, rest } = split(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, [...head, "", `## ${heading.trim()}`, "", ...lines, "", ...rest].join("\n").replace(/\n{3,}/g, "\n\n"));
  const files = entryFiles(dir);
  for (const f of files) fs.rmSync(f);
  return { lines: lines.length, files: files.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const dir = path.resolve(opt("--dir") || ROOT);
  try {
    if (args.includes("--check")) {
      const problems = checkEntries(dir);
      if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
      console.log("ok: changelog fragments are well formed");
    } else if (args.includes("--release")) {
      const r = release(dir, opt("--release"));
      console.log(`released ${r.lines} line(s), ${r.files} fragment(s) removed; commit CHANGELOG.md and the deletions`);
    } else console.log(unreleased(dir).join("\n"));
  } catch (e) { console.error(e.message); process.exit(1); }
}
