// Which songs of the music catalogue a store build may carry (docs/design/music-catalogue.md, "Store builds").
// The one decision is a track's `store: {ships, why}` in albums/discover/catalogue.json (set in tools/discover/build.mjs).
// tools/package.mjs, tools/discover/check.mjs, retro-player's tools/check-release.sh and the tests all ask here.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const heldBack = t => !!(t && t.store) && t.store.ships !== true;

// the list a store build ships: no held track, no set, licence or notice that only a held track used
export function catalogueForStore(cat) {
  const tracks = cat.tracks.filter(t => !heldBack(t)), sets = new Set(tracks.map(t => t.set)), used = new Set(tracks.map(t => t.licence));
  return {...cat, tracks, sets: cat.sets.filter(s => sets.has(s.id)), licences: Object.fromEntries(Object.entries(cat.licences).filter(([id]) => used.has(id)))};
}
// what lies in the folder for held tracks alone, so it is not copied: paths from the folder the catalogue is in
export function heldPaths(cat) {
  const kept = catalogueForStore(cat), notices = new Set(kept.tracks.map(t => t.notice)), sets = new Set(kept.sets.map(s => s.id));
  return [...cat.sets.filter(s => !sets.has(s.id)).map(s => s.id), ...new Set(cat.tracks.map(t => t.notice).filter(n => !notices.has(n)))];
}

const sha = f => createHash("sha256").update(readFileSync(f)).digest("hex");
const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
// A finished store bundle against this repo's list. cat: the repo's catalogue; www: the bundle's web folder. → the
// problems, one line each; [] = right. A held song is found by its bytes too, so another name or folder does not hide it.
export function checkBundle(cat, www) {
  const bad = [], dir = path.join(www, "albums", "discover"), at = path.join(dir, "catalogue.json");
  if (!existsSync(at)) return ["the bundle has no Discover list: albums/discover/catalogue.json"];
  const shipped = JSON.parse(readFileSync(at, "utf8")), want = catalogueForStore(cat), byId = new Map(want.tracks.map(t => [t.id, t]));
  if (shipped.version !== want.version) bad.push("the bundle's Discover list is version " + shipped.version + ", the repo's is " + want.version);
  const listed = new Set(shipped.tracks.map(t => t.id)), heldIds = new Set(cat.tracks.filter(heldBack).map(t => t.id));
  for (const id of listed) if (!byId.has(id)) bad.push((heldIds.has(id) ? "a song held back from store builds is in the Discover list: " : "a song the repo's list does not have: ") + id);
  for (const id of byId.keys()) if (!listed.has(id)) bad.push("a song is missing from the bundle's Discover list: " + id);
  const files = new Map(want.tracks.flatMap(t => Object.values(t.files)).map(f => [f.path, f.sha256]));
  const keptSha = new Set(files.values()), heldSha = new Map(cat.tracks.filter(heldBack).flatMap(t => Object.values(t.files).map(f => [f.sha256, t.id])).filter(([s]) => !keptSha.has(s)));
  for (const f of walk(path.join(www, "albums"))) { const id = heldSha.get(sha(f)); if (id) bad.push("a song held back from store builds is in the bundle: " + id + " (" + path.relative(www, f) + ")"); }
  for (const [p, want] of files) { const f = path.join(dir, p); if (!existsSync(f)) bad.push("a Discover file is missing: " + p); else if (sha(f) !== want) bad.push("a Discover file is not the listed one: " + p); }
  const known = new Set(["catalogue.json", ...files.keys(), ...want.tracks.map(t => t.notice), ...want.sets.map(s => s.id + "/album.json")]);
  for (const f of walk(dir)) { const r = path.relative(dir, f).split(path.sep).join("/"); if (!known.has(r)) bad.push("a file the Discover list does not name: " + r); }
  return bad;
}

//   node tools/discover/store.mjs <web folder of a bundle>            prints every problem; exit 1 on any
//   node tools/discover/store.mjs <web folder> --allowed              right: prints each music file it may hold, "<sha256> <path>"
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), www = args.find(a => !a.startsWith("--"));
  if (!www) { console.error("usage: store.mjs <web folder of a bundle> [--allowed]"); process.exit(2); }
  const here = path.join(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), "albums", "discover", "catalogue.json");
  const cat = JSON.parse(readFileSync(here, "utf8")), bad = checkBundle(cat, www), kept = catalogueForStore(cat);
  if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
  if (args.includes("--allowed")) for (const t of kept.tracks) for (const k of ["notes", "chip"]) { if (t.files[k]) console.log(t.files[k].sha256 + " albums/discover/" + t.files[k].path); }
  else console.log(kept.tracks.length + " Discover songs, " + (cat.tracks.length - kept.tracks.length) + " held back");
}
