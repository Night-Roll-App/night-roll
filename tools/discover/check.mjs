#!/usr/bin/env node
// The strict check of the music catalogue (retro-player#29 AC1): what may stand in albums/discover/catalogue.json.
//   node --experimental-vm-modules tools/discover/check.mjs            prints every problem; exit 1 on any
// tests/discover-catalogue.test.mjs runs the same function, and runs it on a broken copy for each thing it refuses.
//
// It refuses a track with no title, composer or source; with no licence, one that is not on LICENCE_RULES, or one that
// forbids use in an app we sell; with no saved copy of the page that states the licence, or whose quote is not on that
// page; with a file that is missing or is not the one the list was made for (sha256, size, length); and with a credit line
// that cannot be read on the player's screens. It also refuses a licence entry that promises more than the licence does.
import "../vm-flag.mjs";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGUE_FORMAT, catalogueRead } from "../../src/platform/catalogue.js";
import { heldBack } from "./store.mjs";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const DISCOVER_AT = path.join(ROOT, "albums", "discover");

// What the licences themselves say, kept apart from the list on purpose: the file cannot vouch for itself.
// says: words that must stand on a saved page. No-change licences may be offered: such a track plays and is not opened for
// editing. Share-alike ones may not: they forbid the store's copy protection, and what we make from the file would fall under them.
// asksStore: the licence forbids copy protection that restricts whoever gets the music, so each track must say in `store` whether
// a store build may carry it, and why (docs/design/music-catalogue.md, "Store builds").
export const LICENCE_RULES = {
  "CC0-1.0": {says: /CC0/i, version: "1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", change: true},
  "CC-BY-4.0": {says: /creative commons attribution 4\.0|CC[- ]BY 4/i, version: "4.0", url: "https://creativecommons.org/licenses/by/4.0/", change: true, asksStore: true},
  "CC-BY-ND-4.0": {says: /attribution[-_ ]no ?deriv\w* 4\.0|CC[- ]BY-ND 4/i, version: "4.0", url: "https://creativecommons.org/licenses/by-nd/4.0/", change: false, asksStore: true},
  "MIT": {says: /permission is hereby granted, free of charge/i, version: "MIT", url: "https://opensource.org/license/mit", change: true},
  "Zlib": {says: /permission is granted to anyone to use this software for any purpose/i, version: "zlib", url: "https://opensource.org/license/zlib", change: true},
};
export function licenceRefused(id) { // → why a licence that is not on the list can not be, in words
  if (/(^|-)NC(-|$)/i.test(id)) return "licence " + id + " forbids use in an app we sell";
  if (/(^|-)SA(-|$)/i.test(id) || /GPL/i.test(id)) return "licence " + id + " forbids an app store's copy protection, so we can not sell it in an app";
  return "licence not on the list: " + id;
}

const filled = v => typeof v === "string" && v.trim() !== "";
const link = v => filled(v) && /^https?:\/\/\S+$/.test(v);
const sha = b => createHash("sha256").update(b).digest("hex");
const ENT = {amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'"};
// a saved page as a person reads it: no tags, no line breaks, no comment marks of a text file
export const plainPage = s => s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/?[a-z!][^>]*>/gi, " ").replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENT[e]).replace(/^[ \t]*#+/gm, " ").replace(/\s+/g, " ").trim();

// c: the parsed file. read(path) → its bytes, or null when it is not there. screen(id) → the words the player shows for
// that track (creditScreens below); seconds(path) → a .mid's length. → the problems, one line each; [] = it may ship
export function checkCatalogue(c, {read = readAt(DISCOVER_AT), screen, seconds} = {}) {
  const bad = [], ids = new Set();
  if (!c || c.format !== CATALOGUE_FORMAT) return ["format is not " + CATALOGUE_FORMAT];
  if (!Number.isInteger(c.version) || c.version < 1) bad.push("no version");
  if (!/^\d{4}-\d\d-\d\d$/.test(c.date || "")) bad.push("no date");
  for (const [id, l] of Object.entries(c.licences || {})) {
    const rule = LICENCE_RULES[id];
    if (!rule) { bad.push(licenceRefused(id)); continue; }
    if (l.url !== rule.url || l.version !== rule.version || !filled(l.name) || !filled(l.short) || !filled(l.plain)) bad.push("licence " + id + ": wrong or missing name, version, link or plain words");
    const a = l.allows || {};
    if (a.share !== true || a.sell !== true || a.change !== rule.change) bad.push("licence " + id + ": what it allows is not what the licence says");
  }
  const shown = catalogueRead(c, "");
  for (const t of c.tracks || []) {
    const say = m => bad.push((t.id || t.title || "a track") + ": " + m), rule = LICENCE_RULES[t.licence];
    if (!filled(t.id) || ids.has(t.id)) say("no id of its own"); ids.add(t.id);
    if (!filled(t.title)) say("no title");
    if (!filled(t.composer)) say("no composer");
    if (!link(t.source)) say("no source");
    if (!filled(t.licence)) say("no licence");
    else if (!rule) say(licenceRefused(t.licence));
    else if (!c.licences || !c.licences[t.licence]) say("licence not described in this file: " + t.licence);
    if (t.store ? typeof t.store.ships !== "boolean" || !filled(t.store.why) : rule && rule.asksStore) say("does not say whether a store build may carry it, and why: " + t.licence);
    if (heldBack(t) && c.tracks.some(x => x.set === t.set && !heldBack(x))) say("only a part of its set is held back from store builds: hold the set, or give it one of its own");
    if (!filled(t.changes)) say("does not say what we changed");
    if (!filled(t.notice) || !(read(t.notice) || "").length) say("no licence text");
    // the page it is stated on, and the words
    const p = t.proof || {}, pages = Array.isArray(p.pages) ? p.pages : [], texts = pages.map(f => read(f));
    if (!/^\d{4}-\d\d-\d\d$/.test(p.read || "")) say("no date its licence was read on");
    if (!pages.length) say("no saved copy of its licence page");
    pages.forEach((f, i) => { if (!(texts[i] || "").length) say("the saved copy is missing: " + f); });
    const words = texts.filter(Boolean).map(b => plainPage(b.toString("utf8")));
    if (pages.length && rule && !words.some(w => rule.says.test(w))) say("no saved copy states " + t.licence);
    if (!filled(p.quote)) say("does not quote its licence");
    else if (!words.some(w => w.includes(p.quote.replace(/\s+/g, " ").trim()))) say("the quoted words are not on a saved copy");
    // the files
    const files = t.files || {};
    if (!files.notes) say("no notes file");
    for (const [kind, f] of Object.entries(files)) {
      const b = f && filled(f.path) ? read(f.path) : null;
      if (!b) say("the " + kind + " file is missing: " + (f && f.path));
      else if (sha(b) !== f.sha256 || b.length !== f.bytes) say("wrong hash: " + f.path + " is not the file this list was made for");
    }
    if (!(t.seconds > 10 && t.seconds < 1200)) say("no sensible length: " + t.seconds);
    else if (seconds && files.notes && read(files.notes.path) && Math.abs(seconds(files.notes.path) - t.seconds) > 0.2) say("its length is not " + t.seconds + " s");
    // the credit
    if (!filled(t.credit)) say("no credit line");
    else if (screen && !(screen(t.id) || "").includes(t.credit)) say("its credit line is not on the screen: " + t.credit);
    if (shown && !shown.tracks.some(x => x.id === t.id)) say("this app would skip it: " + (shown.skipped.find(x => x.id === t.id) || {}).why);
  }
  if (!(c.tracks || []).some(t => t.id === c.start)) bad.push("the start track is not in the list: " + c.start);
  if ((c.tracks || []).some(t => t.id === c.start && heldBack(t))) bad.push("the start track is held back from store builds: " + c.start);
  return bad;
}
export function readAt(dir) { return f => { const at = path.join(dir, String(f)); return existsSync(at) ? readFileSync(at) : null; }; }

// what a person reads for each track: the credit strip while it plays, and the page one tap behind it. Drawn by the
// player's own code. → id → text
export async function creditScreens(c) {
  const { createApp } = await import("../../tests/harness.mjs");
  const app = await createApp({edition: "player"}), out = new Map();
  app.context.__cat = JSON.stringify(c);
  app.run("discoverCatalogueSet(JSON.parse(__cat))");
  const words = e => typeof e === "string" ? e : e ? [e.textContent || e.text, ...(e.children || []).map(words)].filter(Boolean).join("\n") : "";
  for (const t of JSON.parse(app.run("JSON.stringify(discoverTracks().map(t => [t.id, t.path]))"))) {
    app.context.__path = t[1];
    app.context.__box = app.run("document.createElement('div')");
    app.run("S.currentPath = __path; discoverStrip(); S.discover.page = __path; renderDiscover(__box); S.discover.page = null");
    out.set(t[0], [words(app.el("playercredit")), ...["pcredittitle", "pcreditlic", "pcreditsrc"].map(i => app.el(i).textContent), words(app.context.__box)].join("\n").replace(/\s+/g, " ")); // as it reads: a name over "by …" is one line of credit
  }
  return id => out.get(id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const c = JSON.parse(readFileSync(path.join(DISCOVER_AT, "catalogue.json"), "utf8"));
  const { secondsOf } = await import("./build.mjs");
  const bad = checkCatalogue(c, {screen: await creditScreens(c), seconds: f => secondsOf(path.join(DISCOVER_AT, f))});
  console.log(bad.length ? bad.join("\n") + "\n" + bad.length + " problems" : c.tracks.length + " tracks, version " + c.version + ": every one may be offered");
  process.exit(bad.length ? 1 : 0);
}
