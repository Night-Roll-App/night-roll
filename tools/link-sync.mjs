#!/usr/bin/env node
// tools/link-sync.mjs — vendor Roundhouse's browser relay link (board/src/Bridge/Link.js + AppRelay.js, public,
// Apache-2.0) into vendor/link/ as a plain, hash-checked copy, the same shape as tools/ai-sync.mjs (docs/plans/
// 2026-12-14-web-relay.md). Never edit vendor/link/ by hand: change it in Roundhouse, then sync.
//
//   node tools/link-sync.mjs --ref <sha|tag> [--repo <path-or-url>]   copy those two files at that ref
//   node tools/link-sync.mjs --check                                   npm test: hashes match, VERSION not dirty
//
// vendor/link/ is loaded only by src/ask/relay.js's dynamic import(), and only once a relay pairing exists: no
// modulepreload, no service-worker precache (the relay is no use offline).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, mkdtempSync, copyFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIR = path.join(ROOT, "vendor", "link");
const DEFAULT_REMOTE = "https://github.com/joshcough/roundhouse.git";
export const LINK_FILES = ["board/src/Bridge/Link.js", "board/src/Bridge/AppRelay.js"];
const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : null; };
const sha256 = f => createHash("sha256").update(readFileSync(f)).digest("hex");
const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

function check() {
  const problems = [];
  const vf = path.join(DIR, "VERSION"), ff = path.join(DIR, "files.json");
  if (!existsSync(vf) || !existsSync(ff)) problems.push("vendor/link/ is missing VERSION or files.json");
  else {
    if (/^dirty\s/.test(readFileSync(vf, "utf8"))) problems.push("VERSION is dirty");
    const files = JSON.parse(readFileSync(ff, "utf8"));
    for (const [rel, want] of Object.entries(files)) {
      if (!existsSync(path.join(DIR, rel))) problems.push("missing: " + rel);
      else if (sha256(path.join(DIR, rel)) !== want) problems.push("hash mismatch: " + rel);
    }
    for (const rel of readdirSync(DIR)) if (rel !== "VERSION" && rel !== "files.json" && !(rel in files)) problems.push("not in files.json: " + rel);
  }
  if (problems.length) { console.error("link-sync --check FAILED — change it in Roundhouse, then sync\n  " + problems.join("\n  ")); process.exit(1); }
  console.log("link-sync --check: clean (" + readFileSync(vf, "utf8").trim() + ")");
}

function sync(ref, repo) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "link-sync-"));
  try {
    let sha;
    if (!/^[a-z+]+:\/\//i.test(repo) && existsSync(repo)) {
      sha = git(["rev-parse", `${ref}^{commit}`], repo);
      for (const f of LINK_FILES) { mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); writeFileSync(path.join(tmp, f), execFileSync("git", ["show", `${sha}:${f}`], { cwd: repo })); }
    } else {
      git(["clone", "--quiet", repo, tmp]);
      git(["checkout", "--quiet", ref], tmp);
      sha = git(["rev-parse", "HEAD"], tmp);
    }
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    const files = {};
    for (const f of LINK_FILES) { const name = path.basename(f); copyFileSync(path.join(tmp, f), path.join(DIR, name)); files[name] = sha256(path.join(DIR, name)); }
    writeFileSync(path.join(DIR, "VERSION"), `${ref} ${sha}\n`);
    writeFileSync(path.join(DIR, "files.json"), JSON.stringify(files, null, 2) + "\n");
    console.log(`link-sync: vendored ${repo}@${ref} (${sha.slice(0, 7)}) → vendor/link/`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (argv.includes("--check")) check();
else if (flag("--ref")) sync(flag("--ref"), flag("--repo") || DEFAULT_REMOTE);
else { console.error("link-sync: pass --ref <sha|tag> [--repo <path-or-url>], or --check"); process.exit(1); }
