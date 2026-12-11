#!/usr/bin/env node
// tools/gen-manifests.mjs [--check] — writes the app's repeated module lists
// from the files on disk, so a new module is wired by one command instead of
// five hand edits (57 red CI runs were a list someone forgot, 2026-08..12).
//
//   node tools/gen-manifests.mjs           rewrite index.html, sw.js, src/devtools.js
//   node tools/gen-manifests.mjs --check   exit 1 if any of them is stale (npm test runs this)
//
// The set: every src/**/*.js on disk, plus vendor/ai/files.json's web/*.js
// (what tools/ai-sync.mjs vendored). It writes:
//   index.html      the <link rel="modulepreload"> block
//   sw.js           APP_MODULES, AI_MODULES, PRECACHE's vendor/ai entries, and
//                   MODULES_HASH (in the cache name) — a new cache name is what
//                   makes installed apps fetch a new module
//   src/devtools.js the `import * as` lines and exposeGlobals()'s MODULES list
// Each list keeps its existing order; a new module goes in after the listed
// module it imports that sits latest (dependencies first), and a removed one
// is dropped — so the output of an unchanged tree is the file as it stands.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const FIX = "node tools/gen-manifests.mjs";
const rd = (rel, root) => readFileSync(path.join(root, rel), "utf8");

function listSrc(root) {
  const out = [];
  (function walk(dir, prefix) {
    for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      if (ent.isDirectory()) walk(path.join(dir, ent.name), prefix + ent.name + "/");
      else if (ent.name.endsWith(".js")) out.push("src/" + prefix + ent.name);
    }
  })(path.join(root, "src"), "");
  return out;
}

function listVendorWeb(root) {
  const f = path.join(root, "vendor/ai/files.json");
  if (!existsSync(f)) return [];
  return Object.keys(JSON.parse(readFileSync(f, "utf8"))).filter(p => /^web\/[^/]+\.js$/.test(p)).map(p => "vendor/ai/" + p);
}

/** repo-relative paths a module statically imports (relative specifiers only). */
function importsOf(rel, root) {
  const src = rd(rel, root), out = [];
  for (const m of src.matchAll(/^\s*(?:import|export)\s(?:[^"';]*?\sfrom\s)?["'](\.{1,2}\/[^"']+)["']/gm))
    out.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  return out;
}

/** existing order kept; new entries placed after their latest-listed import
 *  (else first), removed ones dropped. `deps(m)` -> what m imports. */
export function mergeOrder(existing, wanted, deps) {
  const want = new Set(wanted);
  const list = existing.filter(m => want.has(m));
  const pending = wanted.filter(m => !list.includes(m));
  // a new module importing another new one waits for it (bounded: a cycle is placed as-is)
  for (let guard = 0; pending.length && guard < 1000; guard++) {
    const i = pending.findIndex(m => !deps(m).some(d => pending.includes(d) && d !== m)) ;
    const m = pending.splice(i < 0 ? 0 : i, 1)[0];
    const at = Math.max(-1, ...deps(m).map(d => list.indexOf(d)));
    list.splice(at + 1, 0, m);
  }
  return list;
}

/** where `m` sits relative to an anchor order: insert into `list` after the
 *  nearest entry that precedes `m` in `order` (else first). */
function placeLike(existing, wanted, order) {
  const want = new Set(wanted);
  const list = existing.filter(m => want.has(m));
  for (const m of order) {
    if (!want.has(m) || list.includes(m)) continue;
    const before = order.slice(0, order.indexOf(m)).reverse().find(x => list.includes(x));
    list.splice(before === undefined ? 0 : list.indexOf(before) + 1, 0, m);
  }
  return list;
}

const camel = rel => rel.replace(/^src\//, "").replace(/\.js$/, "").split(/[^A-Za-z0-9]+/).filter(Boolean).map((w, i) => i ? w[0].toUpperCase() + w.slice(1) : w).join("");
const arr = list => "[" + list.map(s => JSON.stringify(s)).join(", ") + "]";

/** {path: newText} for every file whose text differs, plus what changed. */
export function generate(root = ROOT) {
  const src = listSrc(root), vendor = listVendorWeb(root);
  const depCache = new Map();
  const deps = m => { if (!depCache.has(m)) depCache.set(m, existsSync(path.join(root, m)) ? importsOf(m, root) : []); return depCache.get(m); };
  const out = {}, notes = [];

  // index.html — one contiguous block of modulepreload lines
  const html = rd("index.html", root);
  const block = html.match(/(?:^<link rel="modulepreload" href="[^"]+">\n)+/m);
  if (!block) throw new Error("index.html: no <link rel=\"modulepreload\"> block found");
  const pre = [...block[0].matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  // only src/ and vendor/ai/web/ are generated; any other preloaded href stays where it is
  const managed = h => h.startsWith("src/") || h.startsWith("vendor/ai/web/");
  const preNew = mergeOrder(pre, [...pre.filter(h => !managed(h)), ...src, ...vendor], deps);
  const html2 = html.replace(block[0], preNew.map(p => `<link rel="modulepreload" href="${p}">\n`).join(""));
  if (html2 !== html) out["index.html"] = html2;

  // sw.js
  let sw = rd("sw.js", root);
  const sw0 = sw;
  const grab = name => { const m = sw.match(new RegExp(`^const ${name} = (\\[[^\\n]*\\]);`, "m")); if (!m) throw new Error(`sw.js: no one-line const ${name} = [...]`); return JSON.parse(m[1]); };
  const setArr = (name, list) => { sw = sw.replace(new RegExp(`^const ${name} = \\[[^\\n]*\\];`, "m"), `const ${name} = ${arr(list)};`); };
  const app0 = grab("APP_MODULES"), ai0 = grab("AI_MODULES");
  const appNew = placeLike(app0, src, preNew), aiNew = placeLike(ai0, vendor, preNew);
  setArr("APP_MODULES", appNew); setArr("AI_MODULES", aiNew);
  // PRECACHE repeats AI_MODULES as literal strings (tests/pwa.test.mjs JSON.parses it): the vendor/ai line is rewritten
  const pm = sw.match(/^(const PRECACHE = \[[\s\S]*?\];)/m);
  if (!pm) throw new Error("sw.js: no const PRECACHE = [...]");
  const preLines = pm[1].split("\n");
  // the vendor/ai/web entries sit on lines of their own, never the last line (which closes the array)
  const vis = preLines.map((l, i) => /"vendor\/ai\/web\//.test(l) ? i : -1).filter(i => i >= 0);
  if (!vis.length && aiNew.length) throw new Error("sw.js: PRECACHE has no vendor/ai/web line to rewrite");
  if (vis.length) {
    if (vis.some(i => i === 0 || i === preLines.length - 1 || !/^\s*("vendor\/ai\/web\/[^"]+",\s*)+$/.test(preLines[i])))
      throw new Error("sw.js: PRECACHE's vendor/ai/web entries must be whole middle lines of their own");
    const indent = preLines[vis[0]].match(/^\s*/)[0];
    const line = aiNew.length ? [indent + aiNew.map(s => JSON.stringify(s)).join(", ") + ","] : [];
    preLines.splice(vis[0], vis.length, ...line);
    sw = sw.replace(pm[1], preLines.join("\n"));
  }
  // MODULES_HASH: a short hash of the three lists, part of the cache name. A module joining or leaving turns the
  // cache over by itself — no hand bump of SW_VERSION, and no nr-vN race between branches (nr-v63/v65 were
  // "taken by branch …"). SW_VERSION stays for humans (About's build line) and for changes the lists don't show.
  const lists = ["APP_MODULES", "AI_MODULES"].map(n => sw.match(new RegExp(`^const ${n} = .*$`, "m"))[0]).join("\n") + "\n" + sw.match(/^const PRECACHE = \[[\s\S]*?\];/m)[0];
  const hash = createHash("sha256").update(lists).digest("hex").slice(0, 7);
  const HLINE = `const MODULES_HASH = "${hash}"; // tools/gen-manifests.mjs: hash of APP_MODULES + AI_MODULES + PRECACHE — turns the SW cache over whenever a module joins or leaves`;
  if (/^const MODULES_HASH = .*$/m.test(sw)) sw = sw.replace(/^const MODULES_HASH = .*$/m, HLINE);
  else {
    if (!/^const AI_LIB = .*\n/m.test(sw)) throw new Error("sw.js: no const AI_LIB line to put MODULES_HASH after");
    sw = sw.replace(/^(const AI_LIB = .*\n)/m, `$1${HLINE}\n`);
  }
  const CLINE = 'const CACHE = "night-roll-" + SW_VERSION + "-" + AI_LIB + "-" + MODULES_HASH;';
  if (!sw.includes(CLINE)) {
    if (!/^const CACHE = .*$/m.test(sw)) throw new Error("sw.js: no const CACHE line");
    sw = sw.replace(/^const CACHE = .*$/m, CLINE);
  }
  if (sw !== sw0) { out["sw.js"] = sw; notes.push(`sw.js: MODULES_HASH ${hash}`); }

  // src/devtools.js — import * as lines + MODULES literal. main.js, devtools.js
  // itself, and state.js (imported as { S }) are not namespace mirrors.
  const dtPath = "src/devtools.js";
  let dt = rd(dtPath, root);
  const dt0 = dt;
  const SKIP = new Set(["src/main.js", "src/devtools.js", "src/state.js"]);
  const lineRe = /^import \* as (\w+) from "\.\/([^"]+)";\n/gm;
  const have = [...dt.matchAll(lineRe)].map(m => ({ alias: m[1], rel: "src/" + m[2] }));
  const aliasOf = new Map(have.map(h => [h.rel, h.alias]));
  const dtNew = placeLike(have.map(h => h.rel), src.filter(m => !SKIP.has(m)), preNew);
  const firstImport = dt.search(lineRe);
  const allLines = [...dt.matchAll(lineRe)];
  if (firstImport < 0) throw new Error(`${dtPath}: no import * as lines`);
  const lastLine = allLines[allLines.length - 1];
  const end = lastLine.index + lastLine[0].length;
  if (dt.slice(firstImport, end).replace(lineRe, "") !== "") throw new Error(`${dtPath}: the import * as lines must be one contiguous block`);
  const taken = new Set(aliasOf.values());
  for (const m of dtNew) if (!aliasOf.has(m)) {
    const a = camel(m);
    if (!/^[A-Za-z_$][\w$]*$/.test(a) || taken.has(a) || a === "S") throw new Error(`${dtPath}: no usable alias for ${m} ("${a}" is taken or invalid) — add its import * as line by hand`);
    aliasOf.set(m, a); taken.add(a);
  }
  dt = dt.slice(0, firstImport) + dtNew.map(m => `import * as ${aliasOf.get(m)} from "./${m.replace(/^src\//, "")}";\n`).join("") + dt.slice(end);
  // MODULES literal: drop removed aliases, add new ones after their predecessor's alias
  const mm = dt.match(/const MODULES = \{([\s\S]*?)\};/);
  if (!mm) throw new Error(`${dtPath}: no const MODULES = { … }`);
  let body = mm[1];
  const inBody = new Set(body.match(/\w+/g));
  const unknownTok = [...inBody].filter(t => ![...aliasOf.values()].includes(t));
  if (unknownTok.length) throw new Error(`${dtPath}: MODULES holds more than import aliases (${unknownTok.join(", ")}) — keep it a plain list`);
  const wantAliases = dtNew.map(m => aliasOf.get(m));
  for (const a of [...inBody].filter(a => !wantAliases.includes(a))) body = body.replace(new RegExp(`\\s*\\b${a}\\b,?`), "");
  for (const [i, a] of wantAliases.entries()) {
    if (new RegExp(`\\b${a}\\b`).test(body)) continue;
    const prev = wantAliases.slice(0, i).reverse().find(p => new RegExp(`\\b${p}\\b`).test(body));
    body = prev ? body.replace(new RegExp(`\\b${prev}\\b,?`), m => `${prev}, ${a}${m.endsWith(",") ? "," : ""}`) : ` ${a},` + body;
  }
  dt = dt.replace(mm[0], `const MODULES = {${body}};`);
  if (dt !== dt0) out[dtPath] = dt;

  return { out, notes };
}

function isMain() {
  try { return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]); } catch { return false; }
}

if (isMain()) {
  const { out, notes } = generate();
  const stale = Object.keys(out);
  if (process.argv.includes("--check")) {
    if (stale.length) {
      console.error(`gen-manifests --check: stale — ${stale.join(", ")}\n  run: ${FIX}   (then commit what it wrote)`);
      process.exit(1);
    }
    console.log("gen-manifests --check: up to date");
  } else {
    for (const [rel, text] of Object.entries(out)) writeFileSync(path.join(ROOT, rel), text);
    for (const n of notes) console.log(n);
    console.log(stale.length ? `gen-manifests: wrote ${stale.join(", ")}` : "gen-manifests: up to date");
  }
}
