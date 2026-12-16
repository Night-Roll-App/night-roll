// tools/ai-imports.mjs — the import closure of the vendored AI library.
// ai-sync copies web/ and bridge/; bridge/*.mjs also import ../tools/*.mjs
// (report-result, bridge-target, …). A fixed INCLUDE list broke every time
// claude-bridge added such an import (2026-12: tools/report-result.mjs), so the
// extra files are derived from the imports themselves, transitively.
import { readFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import path from "node:path";

const SOURCE = /\.(mjs|js|cjs)$/;
// static `from "./x"`, bare `import "./x"`, dynamic `import("./x")`
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g;

export function relativeImports(file) {
  const text = readFileSync(file, "utf8");
  const out = [];
  for (const m of text.matchAll(IMPORT)) out.push(path.resolve(path.dirname(file), m[1]));
  return out;
}

function walk(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, out); else out.push(abs);
  }
  return out;
}

// Every relative import of a source file under `roots`, followed transitively
// through files that resolve inside `base`. Returns { files: Set<abs> (all
// reached files, incl. the roots' own), missing: [{from, spec}] }.
export function importClosure(base, roots) {
  const seen = new Set(), missing = [];
  const queue = [];
  for (const r of roots) if (existsSync(r)) for (const f of walk(r)) queue.push(f);
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (!SOURCE.test(f)) continue;
    for (const target of relativeImports(f)) {
      if (!existsSync(target)) { missing.push({ from: path.relative(base, f), spec: path.relative(base, target) }); continue; }
      if (!target.startsWith(base + path.sep)) { missing.push({ from: path.relative(base, f), spec: target }); continue; }
      queue.push(target);
    }
  }
  return { files: seen, missing };
}

// Copy into destRoot every file the already-copied roots import that is not
// there yet. Throws if an import cannot be satisfied from srcRoot.
export function copyImportClosure(srcRoot, destRoot, rootNames) {
  const { files, missing } = importClosure(srcRoot, rootNames.map((n) => path.join(srcRoot, n)));
  if (missing.length) throw new Error("ai-sync: unresolved imports in the library:\n  " + missing.map((m) => `${m.from} -> ${m.spec}`).join("\n  "));
  const copied = [];
  for (const abs of files) {
    const rel = path.relative(srcRoot, abs);
    const dest = path.join(destRoot, rel);
    if (existsSync(dest)) continue;
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(abs, dest);
    copied.push(rel.split(path.sep).join("/"));
  }
  return copied.sort();
}

// The same check on an already-vendored tree: every relative import resolves
// to a file inside it. Returns the list of broken imports (empty = fine).
export function vendoredMissing(vendorRoot, rootNames) {
  return importClosure(vendorRoot, rootNames.map((n) => path.join(vendorRoot, n))).missing;
}
