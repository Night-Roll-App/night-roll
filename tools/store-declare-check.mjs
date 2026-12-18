#!/usr/bin/env node
// Store declare check (to-do #1251): an App Review rejection for "hidden features" (guideline 2.3.1) came back because a
// store listing never named the app's importers. Before an upload, this lists every import format and file reader the
// app's code declares or reads, and refuses (exit 1) when the App Store description or the App Review notes do not
// name each one.
//
// One file, copied verbatim into each store app repo's tools/ (like changelog-check.mjs); the canonical copy and its
// tests live in night-roll (tests/store-declare-check.test.mjs). The repo's profile is picked by marker files;
// override with --profile. Each app's tools/testflight.sh runs it before anything is built.
//
//   node tools/store-declare-check.mjs                 check this repo
//   node tools/store-declare-check.mjs --list          only list the formats found in the code (no listing needed)
//   node tools/store-declare-check.mjs --asc           read the listing from App Store Connect even when docs/store has it
//   node tools/store-declare-check.mjs --show          also print the listing text it checked
//   --profile ipad|guitar|tuner|app-player|app-shell   --cwd <repo>   --web <night-roll checkout> (Retro: the web app's code)
//
// What counts as an import format or file reader (the app's own code; tests, UI-test seams, build output and vendor/
// copies are skipped):
//   - document types and imported/exported type declarations in Info.plist or project.yml (CFBundleDocumentTypes,
//     UT*TypeDeclarations: content types and filename extensions)
//   - file-picker content types: Swift .fileImporter / UIDocumentPicker / [UTType] lists, UTType(filenameExtension:),
//     UTType(importedAs:); HTML/JS <input type=file accept="...">
//   - archive readers (a zip reader) and the extension literals of game-music, song-pack, score and SoundFont readers
//     ("nsf", ".psarc", ...). Extensions too common to mean an importer on their own (mid, txt, wav, zip, xml) count only
//     when a picker or a document type declares them, or a reader is found.
// Every format belongs to a family below; a family is named when the text has any of its words (whole word, any case).
// A declared extension or content type that is in no family fails the check until a family is added here.
//
// The listing: docs/store/description.txt and docs/store/review-notes.txt, the exact text pasted into App Store
// Connect. When the repo has neither, the check reads them from App Store Connect, read only (the newest version's
// en-US description and its App Review notes), with the API key ~/.appstoreconnect/upload.env names. Keys are
// never printed. Formats and sound-chip names only: no console maker, console or game names (the store rule).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname, basename } from "node:path";
import { homedir } from "node:os";
import { createSign } from "node:crypto";
import { pathToFileURL } from "node:url";

// ---- the families: what a format is called in a listing --------------------------------------------------------------
// exts: filename extensions; utis: content-type identifiers; consts: Swift UTType constants; mime: accept= MIME types;
// words: any of these in the text names the family; literal: extension string literals in reader code count on their own.
export const FAMILIES = [
  { id: "midi", label: "MIDI files", exts: ["mid", "midi", "smf", "kar", "rmi"], utis: ["public.midi-audio", "public.midi"], consts: ["midi"], mime: ["audio/midi", "audio/x-midi"], words: ["MIDI"], literal: false },
  { id: "musicxml", label: "MusicXML scores", exts: ["musicxml", "mxl", "xml"], utis: ["com.recordare.musicxml", "com.recordare.musicxml.uncompressed", "public.xml"], consts: ["xml"], words: ["MusicXML"], literal: true, weak: ["xml"] },
  { id: "guitarpro", label: "Guitar Pro files", exts: ["gp", "gp3", "gp4", "gp5", "gpx"], utis: ["com.nightroll.guitar.guitarpro"], words: ["Guitar Pro"], literal: true, weak: ["gp"] },
  { id: "songpack", label: "song packs (.psarc)", exts: ["psarc", "wem"], utis: ["com.nightroll.guitar.songarchive"], words: ["psarc", "song pack", "song packs"], literal: true },
  { id: "texttab", label: "text tabs (.txt)", exts: ["txt", "tab"], utis: ["public.plain-text", "public.text", "public.utf8-plain-text"], consts: ["plainText", "text", "utf8PlainText"], mime: ["text/plain"], words: ["text tab", "text tabs", "ASCII tab", "plain-text tab", "plain text tab", "txt"], literal: false },
  { id: "nsf", label: "NSF / NSFe music", exts: ["nsf", "nsfe"], words: ["NSF", "NSFe"], literal: true },
  { id: "gbs", label: "GBS / GSF music", exts: ["gbs", "gsf", "minigsf"], words: ["GBS", "GSF"], literal: true },
  { id: "spc", label: "SPC music", exts: ["spc", "rsn"], words: ["SPC"], literal: true },
  { id: "vgm", label: "VGM / VGZ music", exts: ["vgm", "vgz", "gym"], words: ["VGM", "VGZ"], literal: true },
  { id: "psf", label: "PSF music", exts: ["psf", "minipsf", "psflib"], words: ["PSF"], literal: true },
  { id: "psf2", label: "PSF2 music", exts: ["psf2", "minipsf2", "psf2lib"], words: ["PSF2"], literal: true },
  { id: "usf", label: "USF music", exts: ["usf", "miniusf", "usflib"], words: ["USF"], literal: true },
  { id: "playlist", label: "playlists (.m3u)", exts: ["m3u", "m3u8"], utis: ["public.m3u-playlist"], mime: ["audio/x-mpegurl"], words: ["m3u", "playlist", "playlists"], literal: true },
  { id: "soundfont", label: "SoundFonts (.sf2)", exts: ["sf2", "sf3"], words: ["SoundFont", "SoundFonts", "sf2"], literal: true },
  { id: "zip", label: "zip archives", exts: ["zip"], utis: ["public.zip-archive", "com.pkware.zip-archive"], consts: ["zip"], mime: ["application/zip"], words: ["zip", "zips", "zipped"], literal: false,
    reader: /\bZipReader\b|\bZIPFoundation\b|\bunzipSync\b|\breadZip\s*\(|"PK\\u\{3\}\\u\{4\}"/ },
  { id: "archives", label: "7z and rar archives", exts: ["7z", "rar"], utis: ["org.7-zip.7-zip-archive", "com.rarlab.rar-archive"], mime: ["application/x-7z-compressed", "application/x-rar-compressed", "application/vnd.rar"], words: ["7z", "7-Zip", "rar", "RAR"], literal: true },
  { id: "audio", label: "audio files (WAV, M4A, MP3, AIFF, FLAC)", exts: ["wav", "m4a", "mp3", "aif", "aiff", "aifc", "flac", "caf", "ogg"], utis: ["public.audio", "public.mp3", "com.microsoft.waveform-audio", "public.mpeg-4-audio", "public.aiff-audio", "org.xiph.flac"],
    consts: ["audio", "wav", "mp3", "mpeg4Audio", "aiff", "audiovisualContent"], mime: ["audio/*", "audio/wav", "audio/mpeg"], words: ["audio file", "audio files", "audio recording", "audio recordings", "WAV", "M4A", "MP3", "AIFF", "FLAC"], literal: false },
  { id: "image", label: "pictures", exts: ["png", "jpg", "jpeg", "heic", "gif", "webp"], utis: ["public.image", "public.png", "public.jpeg"], consts: ["image", "png", "jpeg", "heic"], mime: ["image/*", "image/png", "image/jpeg"],
    words: ["picture", "pictures", "image", "images", "photo", "photos", "artwork", "cover art"], literal: false },
];
// Picker types that name no format: "any file" / a folder (the file's own bytes decide), never a family.
const NEUTRAL_CONSTS = new Set(["data", "item", "folder", "directory", "content", "fileURL", "url", "package", "archive"]);
const NEUTRAL_UTIS = new Set(["public.data", "public.item", "public.folder", "public.directory", "public.content", "public.archive"]);
const NEUTRAL_MIME = new Set(["application/octet-stream", "*/*"]);

const byExt = new Map(), byUti = new Map(), byConst = new Map(), byMime = new Map();
for (const f of FAMILIES) {
  for (const e of f.exts) byExt.set(e, f);
  for (const u of f.utis || []) byUti.set(u, f);
  for (const c of f.consts || []) byConst.set(c, f);
  for (const m of f.mime || []) byMime.set(m, f);
}

// ---- the profiles: where each app's code is ---------------------------------------------------------------------------
// roots: source dirs and plist/yml files, relative to the repo. web: the night-roll web app's code is part of the app.
export const PROFILES = {
  ipad: { app: "Night Roll", bundle: "com.joshcough.nightroll.native", roots: ["Sources", "Packages/NightRollCore/Sources", "Info.plist", "project.yml"] },
  guitar: { app: "Night Roll Fretworks", bundle: "com.joshcough.nightrollguitar.release",
    roots: ["App/Sources", "App/project.yml", "Import/Sources", "Notation/Sources", "Practice/Sources", "Theory/Sources"] },
  tuner: { app: "Night Roll Tuner", bundle: "com.joshcough.nightrolltuner", roots: ["App/Sources", "App/project.yml", "Sources"] },
  "app-player": { app: "Night Roll Retro Player", bundle: "com.joshcough.nightroll.player", roots: ["player/ios/App/App"], web: true,
    ignore: [{ file: "player/ios/App/App/ImportInbox.swift", why: "a verbatim copy of the shared Import folder code (tools/inbox-sync.sh): its default kinds are every app's; the player passes its own (FolderPick.swift)" }] },
  "app-shell": { app: "Night Roll (web shell)", bundle: "com.joshcough.nightroll.web", roots: ["ios/App/App"], web: true, store: "docs/store/web-shell" },
};

export function detectProfile(root) {
  const has = p => existsSync(join(root, p));
  if (has("capacitor.config.json") && has("player/ios/App")) return "app-player";
  if (has("capacitor.config.json")) return "app-shell";
  if (has("project.yml") && has("Sources")) return "ipad";
  if (has("Practice") && has("App")) return "guitar";
  if (has("Package.swift") && has("Sources") && has("App/project.yml")) return "tuner";
  return null;
}

// ---- the scan ---------------------------------------------------------------------------------------------------------
const SKIP_DIR = /^(Tests?|tests?|UITests|\w+Tests|\w+UITests|__tests__|e2e|build|\.build|DerivedData|node_modules|vendor|Fixtures|fixtures|www|public|dist|\.git)$/;
const SKIP_FILE = /UITest|TestHooks|TestSeam|\.test\.m?js$|Tests?\.swift$/;
const WRITER = /(^|\/)export\/|Export\w*\.swift$|export[-\w]*\.m?js$|Writer\w*\.(swift|m?js)$/i;
const CODE = new Set([".swift", ".js", ".mjs", ".m", ".mm", ".html"]);

function walk(p, out) {
  let st; try { st = statSync(p); } catch { return out; }
  if (st.isFile()) { out.push(p); return out; }
  for (const n of readdirSync(p).sort()) {
    const q = join(p, n);
    let s; try { s = statSync(q); } catch { continue; }
    if (s.isDirectory()) { if (!SKIP_DIR.test(n)) walk(q, out); }
    else if (!SKIP_FILE.test(n)) out.push(q);
  }
  return out;
}

const listIn = s => [...s.matchAll(/<string>\s*([^<]+?)\s*<\/string>|["']?([A-Za-z0-9.\-+*/]+)["']?/g)].map(m => (m[1] || m[2] || "").trim()).filter(Boolean);
// The array or one-line list after `key` in plist XML or YAML: [a, b] / - a / <array><string>a</string></array> / <string>a</string>
function valuesAfter(text, key) {
  const out = [];
  const k = key.replace(/[.]/g, "\\.");
  for (const m of text.matchAll(new RegExp(`<key>${k}</key>\\s*(<array>[\\s\\S]*?</array>|<string>[^<]*</string>)`, "g"))) out.push(...listIn(m[1].replace(/<\/?array>/g, "")));
  for (const m of text.matchAll(new RegExp(`(^|[\\s{,])${k}\\s*:\\s*\\[([^\\]]*)\\]`, "gm"))) out.push(...m[2].split(",").map(s => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean));
  for (const m of text.matchAll(new RegExp(`^(\\s*)${k}\\s*:\\s*\\n((?:\\1\\s+-\\s*.+\\n?)+)`, "gm"))) out.push(...m[2].split("\n").map(s => s.replace(/^\s*-\s*/, "").trim().replace(/^["']|["']$/g, "")).filter(Boolean));
  for (const m of text.matchAll(new RegExp(`(^|[\\s{,])${k}\\s*:\\s*([A-Za-z0-9][^,}\\[\\n]*)`, "gm"))) if (!/^\s*$/.test(m[2])) out.push(m[2].trim().replace(/^["']|["']$/g, ""));
  return out;
}
const lineOf = (text, i) => text.slice(0, i).split("\n").length;

// Scan the files under `roots` (relative to `base`); returns { found: Map<familyId, string[] evidence>, unknown: string[] }.
export function scan(base, roots, { label = "", ignore = [] } = {}) {
  const ignored = new Set(ignore.map(i => i.file));
  const found = new Map(), unknown = [];
  const hit = (fam, where) => { if (!found.has(fam.id)) found.set(fam.id, []); const ev = found.get(fam.id); if (!ev.includes(where) && ev.length < 6) ev.push(where); };
  const files = [];
  for (const r of roots) walk(join(base, r), files);
  const rel = f => (label ? label + "/" : "") + relative(base, f);
  for (const f of files) {
    const ext = extname(f).toLowerCase(), name = basename(f);
    let text; try { text = readFileSync(f, "utf8"); } catch { continue; }
    // 1. document types / type declarations
    if (ext === ".plist" && /Info/.test(name) || name === "project.yml") {
      const declared = new Set(valuesAfter(text, "UTTypeIdentifier"));
      for (const e of valuesAfter(text, "public.filename-extension")) {
        const fam = byExt.get(e.toLowerCase()); fam ? hit(fam, `${rel(f)} (document type .${e})`) : unknown.push(`.${e} (${rel(f)})`);
      }
      for (const u of valuesAfter(text, "LSItemContentTypes")) {
        if (NEUTRAL_UTIS.has(u)) continue;
        const fam = byUti.get(u);
        if (fam) hit(fam, `${rel(f)} (document type ${u})`);
        else if (!declared.has(u)) unknown.push(`${u} (${rel(f)})`);
      }
      continue;
    }
    if (!CODE.has(ext)) continue;
    // 2a. Swift pickers: the spans of [UTType] lists and allowedContentTypes:/forOpeningContentTypes: arguments
    if (ext === ".swift" && /UTType|allowedContentTypes|forOpeningContentTypes/.test(text)) {
      for (const m of text.matchAll(/UTType\(\s*filenameExtension:\s*"([^"]+)"/g)) {
        const fam = byExt.get(m[1].toLowerCase()); fam ? hit(fam, `${rel(f)}:${lineOf(text, m.index)}`) : unknown.push(`.${m[1]} (${rel(f)}:${lineOf(text, m.index)})`);
      }
      for (const m of text.matchAll(/UTType\(\s*(?:importedAs|exportedAs)?:?\s*"([^"]+)"/g)) {
        if (NEUTRAL_UTIS.has(m[1])) continue;
        const fam = byUti.get(m[1]); fam ? hit(fam, `${rel(f)}:${lineOf(text, m.index)}`) : unknown.push(`${m[1]} (${rel(f)}:${lineOf(text, m.index)})`);
      }
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (!/allowedContentTypes\s*:|forOpeningContentTypes\s*:|\[UTType\]\s*=|:\s*\[UTType\]\s*=?\s*\[/.test(lines[i])) continue;
        let depth = 0, span = "";
        for (let j = i; j < lines.length && j < i + 12; j++) {
          const L = lines[j].replace(/\/\/.*$/, "").replace(/"[^"]*"/g, '""');
          span += L + "\n";
          for (const c of L) { if (c === "[" || c === "(") depth++; else if (c === "]" || c === ")") depth--; }
          if (depth <= 0 && j > i) break;
          if (depth <= 0 && /\)|\]/.test(L)) break;
        }
        for (const m of span.matchAll(/(?:^|[\s\[,(?:])\.([a-z][A-Za-z0-9]*)\b/g)) {
          const c = m[1];
          if (NEUTRAL_CONSTS.has(c)) continue;
          const fam = byConst.get(c);
          if (fam) hit(fam, `${rel(f)}:${i + 1}`);
          else if (/^(audio|movie|video|image|text|pdf|json|xml|zip|midi|mp3|wav|aiff|mpeg4Audio|plainText|rtf|html|spreadsheet|presentation|commaSeparatedText|tabSeparatedText|gzip|bz2|appleArchive)$/.test(c)) unknown.push(`UTType.${c} (${rel(f)}:${i + 1})`);
        }
      }
    }
    // 2b. HTML/JS pickers: accept="..." / .accept = "..."
    if (ext === ".html" || ext === ".js" || ext === ".mjs") {
      for (const m of text.matchAll(/\baccept\s*(?:=|:)\s*(?:\w+\(\)\s*\?\s*)?["'`]([^"'`]*)["'`](?:\s*:\s*["'`]([^"'`]*)["'`])?/g)) {
        for (const a of [m[1], m[2] || ""].join(",").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)) {
          if (NEUTRAL_MIME.has(a)) continue;
          const fam = a.startsWith(".") ? byExt.get(a.slice(1)) : byMime.get(a);
          fam ? hit(fam, `${rel(f)}:${lineOf(text, m.index)} (accept ${a})`) : unknown.push(`accept ${a} (${rel(f)}:${lineOf(text, m.index)})`);
        }
      }
    }
    if (ext === ".html") continue;
    // 3. readers: archive readers, and extension literals of the distinctive formats. Writers (export code) read nothing,
    // and a bundled resource (`withExtension: "sf2"`) is the app's own file, not an import.
    if (WRITER.test(relative(base, f)) || ignored.has(relative(base, f))) continue;
    for (const fam of FAMILIES) {
      if (fam.reader) { const m = text.match(fam.reader); if (m) hit(fam, `${rel(f)}:${lineOf(text, m.index)} (reader)`); }
      if (!fam.literal) continue;
      const exts = fam.exts.filter(e => !(fam.weak || []).includes(e));
      for (const m of text.matchAll(new RegExp(`["'\`]\\.?(${exts.join("|")})["'\`]`, "gi"))) {
        if (/(withExtension|ofType|forResource)\s*:\s*$/.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
        // a display-name table (`case "vgm": return "…"`) names a kind; it reads nothing
        const line = text.slice(text.lastIndexOf("\n", m.index) + 1, (text.indexOf("\n", m.index) + 1 || text.length + 1) - 1);
        if (/^\s*case\s+"[^"]+"(\s*,\s*"[^"]+")*\s*:\s*return\s+"[^"]*"\s*$/.test(line)) continue;
        hit(fam, `${rel(f)}:${lineOf(text, m.index)} ("${m[1]}")`);
        break;
      }
    }
  }
  return { found, unknown: [...new Set(unknown)] };
}

// ---- the listing --------------------------------------------------------------------------------------------------------
export function names(text, fam) {
  const t = (text || "").toLowerCase();
  return fam.words.some(w => new RegExp(`(^|[^a-z0-9])\\.?${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s-]+")}([^a-z0-9]|$)`).test(t));
}

// store: the folder, relative to the repo (a repo with two apps keeps the second one's text in its own folder)
export function readListingFiles(root, store = "docs/store") {
  const d = join(root, store, "description.txt"), n = join(root, store, "review-notes.txt");
  if (!existsSync(d) && !existsSync(n)) return null;
  return { source: store, description: existsSync(d) ? readFileSync(d, "utf8") : "", notes: existsSync(n) ? readFileSync(n, "utf8") : "",
    missing: [existsSync(d) ? null : `${store}/description.txt`, existsSync(n) ? null : `${store}/review-notes.txt`].filter(Boolean) };
}

// App Store Connect, read only: GET requests and nothing else. The key never leaves this function, and errors carry only
// the HTTP status and the path.
function ascEnv() {
  let id = process.env.ASC_KEY_ID, iss = process.env.ASC_ISSUER_ID;
  const envf = join(homedir(), ".appstoreconnect/upload.env");
  if ((!id || !iss) && existsSync(envf)) {
    for (const l of readFileSync(envf, "utf8").split("\n")) {
      const m = l.match(/^\s*(?:export\s+)?(ASC_KEY_ID|ASC_ISSUER_ID)\s*=\s*["']?([^"'\s#]+)/);
      if (m && m[1] === "ASC_KEY_ID") id = id || m[2];
      if (m && m[1] === "ASC_ISSUER_ID") iss = iss || m[2];
    }
  }
  const keyPath = id && join(homedir(), `.appstoreconnect/private_keys/AuthKey_${id}.p8`);
  if (!id || !iss || !existsSync(keyPath)) return null;
  return { id, iss, keyPath };
}
function ascToken({ id, iss, keyPath }) {
  const b = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const si = b({ alg: "ES256", kid: id, typ: "JWT" }) + "." + b({ iss, iat: now, exp: now + 600, aud: "appstoreconnect-v1" });
  const sig = createSign("SHA256").update(si).sign({ key: readFileSync(keyPath, "utf8"), dsaEncoding: "ieee-p1363" });
  return si + "." + sig.toString("base64url");
}
export async function readListingAsc(bundle, { fetchImpl = globalThis.fetch, auth } = {}) {
  const env = auth || ascEnv();
  if (!env) return { error: "no App Store Connect API key (~/.appstoreconnect/upload.env)" };
  const tok = ascToken(env);
  const get = async path => {
    const r = await fetchImpl("https://api.appstoreconnect.apple.com" + path, { method: "GET", headers: { Authorization: "Bearer " + tok } });
    if (!r.ok) throw new Error(`App Store Connect GET ${path.split("?")[0]}: HTTP ${r.status}`);
    return r.json();
  };
  try {
    const apps = await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundle)}&fields[apps]=name,bundleId`);
    const app = (apps.data || []).find(a => a.attributes?.bundleId === bundle);
    if (!app) return { error: `no app with bundle id ${bundle} in App Store Connect` };
    const vs = await get(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&fields[appStoreVersions]=versionString,appStoreState,createdDate&limit=20`);
    const v = (vs.data || []).sort((a, b) => String(b.attributes.createdDate).localeCompare(String(a.attributes.createdDate)))[0];
    if (!v) return { error: `${app.attributes.name} has no App Store version yet` };
    const locs = await get(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,description`);
    const loc = (locs.data || []).find(l => l.attributes.locale === "en-US") || (locs.data || [])[0];
    let notes = "";
    try { notes = (await get(`/v1/appStoreVersions/${v.id}/appStoreReviewDetail`)).data?.attributes?.notes || ""; } catch (e) { if (!/HTTP 404/.test(e.message)) throw e; }
    return { source: `App Store Connect (${app.attributes.name} ${v.attributes.versionString}, ${v.attributes.appStoreState})`, description: loc?.attributes?.description || "", notes, missing: [] };
  } catch (e) { return { error: e.message }; }
}

// ---- the check ------------------------------------------------------------------------------------------------------------
export function webRoot(root, explicit) {
  const cands = [explicit, process.env.NIGHT_ROLL_REPO, join(root, "../night-roll"), join(root, "../../night-roll"), join(homedir(), "work/night-roll/night-roll-daw"), join(root, "player/www")];
  return cands.find(c => c && existsSync(join(c, "index.html")) && existsSync(join(c, "src"))) || null;
}

export function findFormats(root, profile, { web } = {}) {
  const p = PROFILES[profile];
  const r = scan(root, p.roots, { ignore: p.ignore || [] });
  if (p.web) {
    const w = webRoot(root, web);
    if (!w) return { ...r, error: "cannot find the night-roll web app's code (pass --web <night-roll checkout> or set NIGHT_ROLL_REPO)" };
    const s = scan(w, ["index.html", "src"], { label: "night-roll" });
    for (const [id, ev] of s.found) r.found.set(id, [...(r.found.get(id) || []), ...ev].slice(0, 6));
    r.unknown.push(...s.unknown);
  }
  return r;
}

export function verdict(found, listing) {
  const rows = FAMILIES.filter(f => found.has(f.id)).map(f => ({ id: f.id, label: f.label, words: f.words, evidence: found.get(f.id),
    description: names(listing.description, f), notes: names(listing.notes, f) }));
  // App Store Connect's limits: text past them cannot be pasted, so a listing that names everything by running long fails too
  const tooLong = [["description", listing.description], ["review notes", listing.notes]].filter(([, t]) => [...(t || "")].length > LIMIT).map(([n, t]) => `${n} is ${[...t].length} characters (limit ${LIMIT})`);
  return { rows, tooLong, pass: rows.every(r => r.description && r.notes) && !(listing.missing || []).length && !tooLong.length };
}
export const LIMIT = 4000;

export async function check({ cwd = process.cwd(), profile, asc = false, web, fetchImpl, auth } = {}) {
  profile = profile || detectProfile(cwd);
  if (!profile || !PROFILES[profile]) return { pass: false, error: `unknown repo profile (${profile}); pass --profile ${Object.keys(PROFILES).join("|")}` };
  const { found, unknown, error } = findFormats(cwd, profile, { web });
  if (error) return { pass: false, profile, error };
  if (found.size === 0 && unknown.length === 0)
    return { pass: true, profile, app: PROFILES[profile].app, rows: [], unknown, listing: { source: "not needed: the app reads no files", description: "", notes: "", missing: [] } };
  let listing = asc ? null : readListingFiles(cwd, PROFILES[profile].store);
  if (!listing) {
    listing = await readListingAsc(PROFILES[profile].bundle, { fetchImpl, auth });
    if (listing.error) return { pass: false, profile, error: `no docs/store/description.txt or review-notes.txt, and App Store Connect could not be read: ${listing.error}` };
  }
  const v = verdict(found, listing);
  return { ...v, pass: v.pass && unknown.length === 0, profile, app: PROFILES[profile].app, unknown, listing };
}

export function report(r, { show = false } = {}) {
  if (r.error) return `store-declare-check: ${r.error}`;
  const L = [`store-declare-check ${r.pass ? "ok" : "FAILED"} (${r.app}, ${r.profile}; listing from ${r.listing.source}): ${r.rows.length} import format(s) in the code.`];
  for (const x of r.rows) L.push(`  ${x.description && x.notes ? "ok  " : "MISS"} ${x.label.padEnd(42)} description ${x.description ? "names it" : "MISSING"}, review notes ${x.notes ? "name it" : "MISSING"}   [${x.evidence[0]}]`);
  for (const t of r.tooLong || []) L.push(`  MISS ${t}`);
  for (const m of r.listing.missing || []) L.push(`  MISS ${m} is not in the repo (add the exact text pasted into App Store Connect)`);
  for (const u of r.unknown) L.push(`  UNKNOWN format ${u}: add it to a family in tools/store-declare-check.mjs (canonical copy: night-roll)`);
  if (!r.pass) L.push("", "App Review rejects features the listing hides (guideline 2.3.1). Name each MISSING format, in any of its words,",
    "in docs/store/description.txt and docs/store/review-notes.txt (formats and sound-chip names only), and paste the same text into App Store Connect.");
  if (show) L.push("", "---- description ----", r.listing.description, "---- review notes ----", r.listing.notes);
  return L.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const cwd = opt("--cwd") || process.cwd();
  if (args.includes("--list")) {
    const profile = opt("--profile") || detectProfile(cwd);
    if (!PROFILES[profile]) { console.error(`store-declare-check: unknown repo profile (${profile})`); process.exit(1); }
    const { found, unknown, error } = findFormats(cwd, profile, { web: opt("--web") });
    if (error) { console.error("store-declare-check: " + error); process.exit(1); }
    for (const f of FAMILIES) if (found.has(f.id)) console.log(`${f.label.padEnd(42)} ${found.get(f.id).join("; ")}`);
    for (const u of unknown) console.log(`UNKNOWN ${u}`);
    process.exit(unknown.length ? 1 : 0);
  }
  const r = await check({ cwd, profile: opt("--profile"), asc: args.includes("--asc"), web: opt("--web") });
  console[r.pass ? "log" : "error"](report(r, { show: args.includes("--show") }));
  process.exit(r.pass ? 0 : 1);
}
