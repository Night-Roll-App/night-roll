// The sampled voices (sf-*: vendor/soundfonts, one file per instrument) that bundled albums' annotations name.
// tools/demo-albums/bundle.mjs checks them when it writes the Originals; tools/package.mjs --player ships exactly
// these files and no other (Josh, 2026-12-03: "bundle only the voices the albums actually use" — the list comes from
// the songs' own track: annotations, never from a hand list). No imports beyond node: the packager loads this.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
// "sf-violin" → "violin": src/audio/voices.js SF_VOICES, read from the source so the two cannot drift
export function soundfontFiles(root = ROOT) {
  const text = readFileSync(path.join(root, "src", "audio", "voices.js"), "utf8");
  const block = /export const SF_VOICES = \[([\s\S]*?)\n\];/.exec(text);
  if (!block) throw new Error("src/audio/voices.js: SF_VOICES not found");
  return Object.fromEntries([...block[1].matchAll(/\["(sf-[\w-]+)",\s*"[^"]*",\s*"([\w-]+)"\]/g)].map(m => [m[1], m[2]]));
}
// every sampled voice the annotations in `dirs` name → {voice, file, songs: [paths]}; throws on one with no file
export function voicesUsed(dirs, root = ROOT) {
  const sf = soundfontFiles(root), out = new Map();
  for (const d of dirs) {
    const dir = path.join(root, d);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter(x => x.endsWith(".rollnotes.json")).sort()) {
      const notes = JSON.parse(readFileSync(path.join(dir, f), "utf8")).notes || [];
      for (const n of notes) {
        if (n.type !== "track" || typeof n.voice !== "string") continue;
        const where = d.replace(/\/$/, "") + "/" + f;
        if (/^(game|sf2):/.test(n.voice)) throw new Error(where + ": voice " + n.voice.split(":")[0] + ": cannot ship (a game file's or a device's own sample)");
        if (!n.voice.startsWith("sf-")) continue;
        if (!sf[n.voice]) throw new Error(where + ": unknown sampled voice " + n.voice);
        if (!existsSync(path.join(root, "vendor", "soundfonts", sf[n.voice] + ".json"))) throw new Error(where + ": vendor/soundfonts/" + sf[n.voice] + ".json is missing (voice " + n.voice + ")");
        if (!out.has(n.voice)) out.set(n.voice, {voice: n.voice, file: sf[n.voice], songs: []});
        out.get(n.voice).songs.push(where);
      }
    }
  }
  return [...out.values()].sort((a, b) => a.file.localeCompare(b.file));
}
