// src/platform/catalogue.js (layer 1) — reads the music catalogue that Retro Player, Night Roll, Piano and Fretworks share
// (retro-player#29). Pure: no S, no page, no network, so the app, tools/package.mjs, tools/discover/check.mjs and the tests
// all read the file through this one door. The file's shape is written down in docs/design/music-catalogue.md.
//
// The file may be newer than the app that reads it, so what this app does not know is passed over, never guessed at:
//   a field with a new name                         → ignored
//   a machine, licence or `needs` word not known    → that track is skipped, the rest are shown
//   a higher `format`                               → the whole file is refused (null): keep the one you have
export const CATALOGUE_DIR = "albums/discover/"; // where this repo keeps the list and its music
export const CATALOGUE_FORMAT = 2; // goes up only when an app that reads this one could not read the next
export const CATALOGUE_NEEDS = []; // words of a track's `needs` this app can satisfy (none exist yet)
// the file names a machine by its kind, never by a maker's name (it ships): kind → this app's folder for it (SYS_DIRS)
export const CATALOGUE_MACHINES = {"8-bit": "nes", "handheld": "game-boy", "16-bit": "snes", "16-bit-fm": "genesis", "32-bit": "ps1", "128-bit": "ps2", "64-bit": "n64"};

const say = v => typeof v === "string" && v.trim() !== "";
// → {version, start, licences, sets, tracks, skipped: [{id, why}]}, or null when it is not a catalogue this app can read.
// dir: where the file's own paths start ("albums/discover/"). A track's `path` is that of its notes: the app's key for it
export function catalogueRead(cat, dir) {
  if (!cat || typeof cat !== "object" || !(cat.format >= 1 && cat.format <= CATALOGUE_FORMAT) || !cat.licences || !Array.isArray(cat.sets) || !Array.isArray(cat.tracks)) return null;
  const skipped = [], tracks = [], sets = new Map(cat.sets.filter(s => s && say(s.id)).map(s => [s.id, s]));
  for (const t of cat.tracks) {
    const lic = t && cat.licences[t.licence], files = (t && t.files) || {}, why = !t || !say(t.id) || !say(t.title) ? "no id or title"
      : (t.needs || []).some(w => !CATALOGUE_NEEDS.includes(w)) ? "needs " + t.needs.join(", ")
      : !CATALOGUE_MACHINES[t.machine] ? "machine " + t.machine
      : !lic || !lic.allows || lic.allows.share !== true || lic.allows.sell !== true ? "licence " + t.licence
      : !sets.has(t.set) ? "set " + t.set
      : !files.notes || !say(files.notes.path) ? "no notes" : "";
    if (why) { skipped.push({id: (t && t.id) || "", why}); continue; }
    tracks.push({id: t.id, path: dir + files.notes.path, title: t.title, set: t.set, maker: t.composer, machine: CATALOGUE_MACHINES[t.machine],
      licence: t.licence, mayChange: lic.allows.change === true, credit: t.credit, creditAsked: t.creditAsked === true, source: t.source,
      seconds: t.seconds, notice: t.notice, changes: t.changes || "", got: (t.proof && t.proof.read) || "", ...(files.chip ? {file: dir + files.chip.path} : {})});
  }
  const used = new Set(tracks.map(t => t.set));
  return {version: cat.version, start: (tracks.find(t => t.id === cat.start) || {}).path || null, licences: cat.licences, skipped, tracks,
    sets: [...sets.values()].filter(s => used.has(s.id)).map(s => ({id: s.id, title: s.title, maker: s.composer, machine: tracks.find(t => t.set === s.id).machine}))};
}

// Night Roll edits what it opens, and a "no changes" licence forbids that. → the sentence to show, or "" when it may open.
// track: one of catalogueRead's, or null for a song the catalogue does not list any more (not known = not allowed)
export function catalogueNoEdit(track) {
  if (track && track.mayChange) return "";
  return track ? "“" + track.title + "” is for listening only: its composer, " + track.maker + ", does not allow changes, so Night Roll can't open it for editing."
    : "Night Roll can't find this song's licence, so it can't tell whether changes are allowed and won't open it for editing.";
}
