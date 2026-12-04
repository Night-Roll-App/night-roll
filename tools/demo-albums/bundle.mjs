#!/usr/bin/env node
// Puts Night Roll's own three albums into albums/originals/ as bundled, read-only albums: the Retro Player's and the
// app's default library beside the Starters (Josh, 2026-12-03: "Get my music out there").
// Usage: node tools/demo-albums/bundle.mjs
//
// Each song is his own song as Night Roll plays it (Josh, 2026-12-03: "I was expecting to hear the exact same stuff
// that I hear in Night Roll"): the .mid copied byte for byte from albums/compositions/ (read only — never written)
// and, beside it, the annotations that decide its sound, copied whole: track: (voice, volume, mute, pan), tempo:,
// timesig:, loop:, lane:. His analysis (keys, chords, sections, notes) stays home. Nothing is arranged, thinned or
// re-voiced here; the app's own synth plays the copy exactly as it plays the source (tests/player-demo-albums).
// These replaced the chip files of 2026-12-03 (build.mjs's .nsf/.gbs/.spc, made for the how-to videos: three
// channels and made-up instruments, not his voices). build.mjs still writes those into albums-demo/.
//
// A voice that cannot ship stops the build or is said out loud, never silently swapped:
//   - sf-* (the sampled instruments): its vendor/soundfonts file must exist — tools/package.mjs --player ships
//     exactly the files these albums name, read from the bundled annotations, not from a list
//   - game:/sf2: (a sample out of a game file or a device's own SoundFont): not ours to ship. The track plays its
//     stand-in from STAND_INS (the closest shippable voice, by measurement), else the wave it is named after (his
//     tracks are named for the chip voice they were written for: "triangle"), else the app's default wave; the build
//     prints it and album.json lists it ("voicesLeftOut").
import { readFileSync, writeFileSync, rmSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NES_ALBUM } from "./nes.mjs";
import { GB_ALBUM } from "./gb.mjs";
import { SPC_ALBUM } from "./spc.mjs";
import { voicesUsed } from "./voices.mjs";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const ARTIST = "Night Roll", COMPOSER = "Josh Cough";
export const ORIGINALS_DIR = "albums/originals";
// the albums and their songs are the demo albums' own lists (nes.mjs / gb.mjs / spc.mjs: Josh's picks, his order)
export const BUNDLED_DEMO = [NES_ALBUM, GB_ALBUM, SPC_ALBUM].map(a => ({slug: a.file, title: a.game, songs: a.songs}));
export const SOUND_TYPES = ["track", "tempo", "timesig", "loop", "lane", "pickup"]; // what a song's playback reads
// A voice that cannot ship → the shippable Night Roll voice closest to it, measured (never the sample itself).
// Ambush's bass (a looped SNES sample, flat envelope, 264 notes of 76 ms, keys 35..60): against the sample as Night
// Roll plays it, over its four most played keys, rms distance of the first 16 harmonics in dB — acoustic bass 12.1
// (8.1 on a 500 ms note), electric bass 11.1 (12.5; its recordings start 10 ms late), contrabass 12.5, tuba 13.7,
// sawtooth 15.1, pulse 25% 18.1, organ 19.9, pulse 50% 21.4, triangle 22.8, the "bass" patch 24.0, sine 29.4.
export const STAND_INS = {"nightroll/ambush": {triangle: "sf-abass"}};
const WAVES = ["triangle", "square", "sine", "sawtooth"]; // src/audio/voices.js VOICE_GROUPS "NES / waves" ids a track may be named after
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function bundle(a) {
  const dir = path.join(ROOT, ORIGINALS_DIR, a.slug);
  rmSync(dir, {recursive: true, force: true}); // ours alone: every file in it is written below
  mkdirSync(dir, {recursive: true});
  const songs = {}, tracks = {}, leftOut = [];
  a.songs.forEach((s, i) => {
    const base = slug(s.title), src = path.join(ROOT, "albums", "compositions", s.id);
    copyFileSync(src + ".mid", path.join(dir, base + ".mid"));
    const all = existsSync(src + ".rollnotes.json") ? JSON.parse(readFileSync(src + ".rollnotes.json", "utf8")).notes || [] : [];
    const kept = all.filter(n => SOUND_TYPES.includes(n.type)).map(n => {
      if (n.type !== "track" || typeof n.voice !== "string" || !/^(game|sf2):/.test(n.voice)) return n;
      const {voice, ...rest} = n;
      const wave = (STAND_INS[s.id] || {})[n.track] || (WAVES.includes(String(n.track).toLowerCase()) ? String(n.track).toLowerCase() : null);
      leftOut.push({song: base, track: n.track, kind: voice.split(":")[0], plays: wave || "auto"});
      return wave ? {...rest, voice: wave} : rest;
    });
    writeFileSync(path.join(dir, base + ".rollnotes.json"),
      '{ "format": "night-roll-annotations", "version": 2, "song": ' + JSON.stringify(base) + ', "origin": {"kind":"starter"}, "notes": [\n' +
      kept.map(n => "  " + JSON.stringify(n)).join(",\n") + "\n] }\n");
    songs[base] = s.title;
    tracks[base] = {track: i + 1};
  });
  for (const l of leftOut) console.log("! " + a.slug + "/" + l.song + ": track \"" + l.track + "\" uses a " + l.kind + ": sample that cannot ship — it plays " + (l.plays === "auto" ? "the default wave" : l.plays));
  writeFileSync(path.join(dir, "album.json"), JSON.stringify({title: a.title, artist: ARTIST, composer: COMPOSER, order: 50, songs, tracks, ...(leftOut.length ? {voicesLeftOut: leftOut} : {})}, null, 1) + "\n");
  return a.songs.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    let n = 0;
    for (const a of BUNDLED_DEMO) n += bundle(a);
    const used = voicesUsed(BUNDLED_DEMO.map(a => ORIGINALS_DIR + "/" + a.slug));
    const r = spawnSync(process.execPath, [path.join(ROOT, "tools", "build_manifest.mjs")], {encoding: "utf8"});
    if (r.status !== 0) throw new Error(r.stderr);
    console.log("# bundled " + BUNDLED_DEMO.length + " albums, " + n + " songs; sampled voices: " + (used.map(v => v.voice + " (" + v.file + ".json)").join(", ") || "none"));
  } catch (err) { console.error("bundle: " + (err && err.message || err)); process.exit(1); }
}
