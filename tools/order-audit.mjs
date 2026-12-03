// tools/order-audit.mjs <path>... [--json] — per album: where its game order comes from, whether that order is just
// A–Z by title (a suspect: Josh #1631), and which tracks the import judges sound effects (#1629). Facts only.
//
// A path is one of:
//  - a rip: a .zip, or a folder (every folder below it that holds chip files is one album). Opened through the
//    app's own import (tools/import-set.mjs openImportSession — the picker's sniff, the playlist, the set's order);
//    nothing is captured, so an effect verdict uses the rip's own lengths (an SPC/PSF tag, a playlist line) and
//    never a loop;
//  - a phone library: an Export everything folder (raw/localStorage/*.json), or the WebKit localstorage.sqlite3 a
//    dev build's app container holds (xcrun devicectl device copy from --domain-type appDataContainer
//    --domain-identifier com.joshcough.nightroll.player.dev --source Library/WebKit --destination <dir>). Reads each
//    imported song's stored stub: draft.order (its place in the game) and draft.effect (the verdict).
//
// Order sources, per album: "playlist" (an .m3u in the rip names the files/slots), "name" (the file name's number,
// "101 Title.spc"), "tag" (the file's own soundtrack disc/track tag — SPC xid6, PSF "track"), "slots" (a one-file
// NSF/GBS rip: the file's own song numbers), "none" (no number anywhere: the import falls back to A–Z by file name).
// A library album: "order" (songs that recorded one) or "none" (an import from before draft.order: A–Z).
import "./vm-flag.mjs";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gatherFiles, openImportSession } from "./import-set.mjs";
import { parseTrackName } from "./spc/spc.mjs";

const CHIP = /\.(nsf|nsfe|gbs|spc|vgm|vgz|psf|minipsf|psf2|minipsf2|usf|miniusf)$/i;
const alpha = titles => titles.length >= 3 && titles.every((t, i) => !i || titles[i - 1].localeCompare(t, undefined, {sensitivity: "base", numeric: true}) <= 0);
const nameAlpha = names => names.length >= 3 && names.every((t, i) => !i || names[i - 1].localeCompare(t, undefined, {numeric: true}) <= 0);

// ---- rips
function ripAlbums(p) { // [{label, files}] — a zip is one album; a folder: each folder holding chip files
  const st = statSync(p);
  if (st.isFile()) return [{label: path.basename(p), files: gatherFiles(p)}];
  const out = [];
  const walk = d => {
    const ents = readdirSync(d).filter(e => !e.startsWith(".")).sort();
    const here = ents.filter(e => statSync(path.join(d, e)).isFile());
    if (here.some(e => CHIP.test(e))) out.push({label: path.relative(path.dirname(p), d) || d, files: gatherFiles(d)});
    else for (const e of ents) if (statSync(path.join(d, e)).isDirectory()) walk(path.join(d, e));
    for (const e of ents) if (statSync(path.join(d, e)).isFile() && /\.zip$/i.test(e)) out.push({label: path.relative(path.dirname(p), path.join(d, e)), files: gatherFiles(path.join(d, e))});
  };
  walk(p);
  return out;
}
export async function auditRip(label, files) {
  const {app} = await openImportSession(files, {out: "/nonexistent"});
  app.context.__parseTrackName = parseTrackName; // chipTrackOrder reads names through the SPC module; any set's names count
  app.run("chipModules.cache.spc = chipModules.cache.spc || {parseTrackName: __parseTrackName}");
  const r = JSON.parse(app.run(`(() => {
    const s = S.nsfSess, M = {parseTrackName: __parseTrackName}, list = s.trackList || [];
    const hasPl = !!(s.m3uTitled) || ${JSON.stringify(files.some(f => /\.m3u8?$/i.test(f.name)))};
    const src = {playlist: 0, name: 0, tag: 0, slots: 0, none: 0};
    if (s.set) for (const f of s.set) {
      const t = M && M.parseTrackName ? M.parseTrackName(f.name) : null;
      if (t && !t.unlisted) src.name++; else if (chipTagTrack(f.parsed)) src.tag++; else src.none++;
    } else src.slots = list.length;
    const rows = list.map(e => ({title: e.title || ("track-" + e.n), file: s.set ? s.set[e.n - 1].name : null, tagged: !!(s.set && chipTagTrack(s.set[e.n - 1].parsed)), fx: effectOf(impEffectFacts(s, e.n, e.title || "", false, 0))}));
    return JSON.stringify({chip: s.chip, hasPl, src, rows});
  })()`));
  const titles = r.rows.map(x => x.title), files2 = r.rows.map(x => x.file).filter(Boolean);
  const source = r.hasPl ? "playlist" : Object.entries(r.src).filter(([, n]) => n).map(([k, n]) => k + " " + n).join(", ");
  const fx = r.rows.filter(x => x.fx.isEffect);
  // a playlist that lists files the set's tags leave off the soundtrack before its first tagged track (#1629)
  const firstTagged = r.rows.findIndex(x => x.tagged), lead = r.hasPl && firstTagged > 0 ? firstTagged : 0;
  return {album: label, chip: r.chip, tracks: r.rows.length, source, alphabetical: (!r.src.slots && alpha(titles)) || (!!files2.length && files2.length === r.rows.length && nameAlpha(files2) && r.src.none === r.rows.length),
    noOrder: !r.hasPl && !!r.src.none && r.src.none === r.rows.length && r.chip !== "nsf" && r.chip !== "gbs",
    untaggedFirst: lead, effects: fx.map(x => x.title + " (" + x.fx.reason + ")"), first: titles.slice(0, 3)};
}

// ---- a phone library
function libraryEntries(p) { // [[key, value]] of localStorage
  const st = statSync(p);
  if (st.isFile()) { // localstorage.sqlite3: ItemTable(key TEXT, value BLOB UTF-16LE)
    const q = spawnSync("sqlite3", ["-readonly", p, "SELECT key, hex(value) FROM ItemTable"], {encoding: "utf8", maxBuffer: 1 << 30});
    if (q.status !== 0) throw new Error("sqlite3: " + q.stderr);
    return q.stdout.split("\n").filter(Boolean).map(l => { const i = l.indexOf("|"); return [l.slice(0, i), Buffer.from(l.slice(i + 1), "hex").toString("utf16le")]; });
  }
  const dir = existsSync(path.join(p, "raw/localStorage")) ? path.join(p, "raw/localStorage") : p;
  const dec = s => s.replace(/%2F/g, "/").replace(/%7C/g, "|").replace(/%25/g, "%");
  return readdirSync(dir).filter(f => f.endsWith(".json")).map(f => [dec(f.slice(0, -5)), readFileSync(path.join(dir, f), "utf8")]);
}
export function auditLibrary(entries) {
  const albums = {};
  for (const [k, v] of entries) {
    if (!k.startsWith("ff1roll-draft-albums/")) continue;
    let d = null; try { d = JSON.parse(v); } catch (err) { continue; }
    if (!d || !d.capture) continue;
    const key = k.slice("ff1roll-draft-".length), dir = key.slice(0, key.lastIndexOf("/"));
    (albums[dir] = albums[dir] || []).push({key, title: d.title || key.split("/").pop().replace(/\.mid$/, ""), order: d.order > 0 ? d.order : null, effect: d.effect || null, src: d.src || ""});
  }
  return Object.entries(albums).sort().map(([dir, songs]) => {
    const list = songs.slice().sort((a, b) => (a.order == null) - (b.order == null) || (a.order || 0) - (b.order || 0) || a.title.localeCompare(b.title));
    const titles = list.map(s => s.title), ordered = list.filter(s => s.order != null).length;
    return {album: dir.replace(/^albums\//, ""), tracks: list.length, source: ordered ? "order " + ordered + (ordered < list.length ? ", none " + (list.length - ordered) : "") : "none (A–Z)",
      alphabetical: alpha(titles), noOrder: !ordered, effects: list.filter(s => s.effect && s.effect.isEffect).map(s => s.title + " (" + s.effect.reason + ")"),
      unclassified: list.filter(s => !s.effect).length, first: titles.slice(0, 3)};
  });
}
const isLibrary = p => { const st = statSync(p); return st.isFile() ? /\.sqlite3?$/i.test(p) : existsSync(path.join(p, "raw/localStorage")); };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.includes("--json"), paths = args.filter(a => a !== "--json");
  if (!paths.length) { console.error("usage: order-audit.mjs <zip|rip folder|export folder|localstorage.sqlite3>... [--json]"); process.exit(2); }
  const rows = [];
  for (const p of paths) {
    if (isLibrary(p)) rows.push(...auditLibrary(libraryEntries(p)));
    else for (const a of ripAlbums(p)) { try { rows.push(await auditRip(a.label, a.files)); } catch (err) { rows.push({album: a.label, error: err.message}); } }
  }
  if (json) console.log(JSON.stringify(rows, null, 1));
  else {
    for (const r of rows) {
      if (r.error) { console.log(`${r.album}: ERROR ${r.error}`); continue; }
      const flag = (r.alphabetical ? "  ⚠ A–Z (suspect)" : r.noOrder ? "  · no order data" : "") + (r.untaggedFirst ? "  ⚠ playlist puts " + r.untaggedFirst + " untagged files before the soundtrack's first" : "");
      console.log(`${r.album}: ${r.tracks} tracks · order from ${r.source}${flag} · effects ${r.effects.length}${r.unclassified ? " · unclassified " + r.unclassified : ""} · starts ${r.first.join(" / ")}`);
      if (r.effects.length) console.log("    effects: " + r.effects.join("; "));
    }
    const n = k => rows.filter(r => r[k]).length;
    console.log(`# ${rows.length} albums · ${n("alphabetical")} A–Z suspects · ${n("noOrder")} with no order data · ${n("untaggedFirst")} playlists leading with untagged files · ${rows.reduce((s, r) => s + (r.effects ? r.effects.length : 0), 0)} effects`);
  }
  process.exit(0);
}
