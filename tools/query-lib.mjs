// Shared loader for the deterministic query tools (web-handoff 2026-08-18).
// Loads a song THROUGH the app's own parser via the vm harness — one parser,
// no drift from what the screen shows. Tools built on this report what IS in
// the file; they never name a chord, infer a key, or classify a note. Facts
// are the tools' job; findings are Josh's.
import { createApp } from "../tests/harness.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function resolveSong(arg) { // "cool-bmaj-progression" | "overworld" | a path, with or without .mid
  if (arg.endsWith(".mid")) return path.isAbsolute(arg) ? arg : path.join(ROOT, arg);
  // a path without the extension (web-handoff 2026-09-22: the error said "no
  // song named … under albums/" for a file that was right there)
  if (arg.includes("/")) {
    const p = path.isAbsolute(arg) ? arg + ".mid" : path.join(ROOT, arg + ".mid");
    if (existsSync(p)) return p;
    throw new Error("no file at " + arg + ".mid — pass a bare song name (e.g. " + path.basename(arg) + ") or a path that exists");
  }
  const hits = [];
  const walk = dir => {
    for (const f of readdirSync(path.join(ROOT, dir), {withFileTypes: true})) {
      if (f.isDirectory()) walk(path.join(dir, f.name));
      else if (f.name === arg + ".mid") hits.push(path.join(ROOT, dir, f.name));
    }
  };
  walk("albums");
  if (hits.length === 0) throw new Error("no song named " + arg + ".mid anywhere under albums/ (names are the file's base name, e.g. night-black)");
  if (hits.length > 1) throw new Error("ambiguous: " + hits.join(", "));
  return hits[0];
}

export async function loadSong(arg, {dedupe = true} = {}) {
  const midPath = resolveSong(arg);
  const rnPath = midPath.replace(/\.mid$/, ".rollnotes.json");
  const app = await createApp();
  app.context.midiBytes = [...readFileSync(midPath)];
  app.context.rollnotesText = existsSync(rnPath) ? readFileSync(rnPath, "utf8") : "";
  // the album's nsf block says "capture" (model/provenance.js isCaptureKey) — the app reads album.json the same way
  const albumDir = path.relative(ROOT, midPath).replace(/\/(?:songs\/)?[^/]+\.mid$/, "");
  const albumJson = path.join(ROOT, albumDir, "album.json");
  app.context.albumMeta = existsSync(albumJson) ? JSON.parse(readFileSync(albumJson, "utf8")) : null;
  app.context.albumDir = albumDir;
  const doc = JSON.parse(app.run(`(() => {
    song = parseMidi(new Uint8Array(midiBytes).buffer);
    song.rawNotes = null; chopS = 0; chopE = null;
    songKey = ${JSON.stringify(path.relative(ROOT, midPath))};
    const parsedRn = rollnotesText ? parseRollnotesJSON(rollnotesText) : [];
    const rnVersion = parsedRn.version, rnReadOnly = !!parsedRn.readOnly, rnOrigin = parsedRn.origin || null;
    rollnotes = parsedRn.map(resolveNote);
    finalizeNotes();
    let end = 0;
    song.tracks.forEach(t => t.notes.forEach(n => { if (!n.gone) end = Math.max(end, n.t + n.d); }));
    // a capture on the music's own beat (to-do #44 step 7): the LEARNING ruler —
    // his declared meter and pickup, else four beats; never a found meter (review A1)
    if (albumMeta) albumMetaCache[albumDir] = {nsf: !!albumMeta.nsf}; // only for this question: the album's nsf block also wakes the chip voice
    const og = ownBeatGridFor(song, songKey, {ts: S.declaredTs || null, pickup: S.declaredPickup || 0, mode: "learning"});
    delete albumMetaCache[albumDir];
    const ownT = n => { const [s, e] = annoTicks(n); return {s, e: hasEnd(n) ? e : null, ...(n.loopTo !== undefined ? {loopShown: shownLoopTarget(n.loopTo, og)} : {})}; };
    return JSON.stringify({
      grid: og ? {beat: og.beat, origin: og.origin, beatsPerBar: og.beatsPerBar} : null,
      ppq: song.ppq, timesig: effTs(), bpm: Math.round(6e7 / song.tempos[0].usq),
      barTicks: barTicks(), beatTicks: beatTicks(), endTick: end,
      pickupBeats: pickupBeats(), pickupTicks: pickupTicks(), // the pickup frame (#1192): bar 1 starts pickupTicks in; bar 0 = the pickup
      // docs/annotations-v2.md P3: a tool that would REWRITE this file (none
      // does yet — P5's migration tool will) must check rollnotesReadOnly
      // first and refuse, same as the app's own publish guard
      rollnotesVersion: rnVersion, rollnotesReadOnly: rnReadOnly, rollnotesOrigin: rnOrigin,
      tracks: song.tracks.map(tr => ({name: tr.name || "",
        ...(tr.kit ? {kit: true} : {}), // the capture's "kit:1" marker (isDrumTrack)
        ...(tr.drumsMark !== undefined ? {drumsMark: tr.drumsMark} : {}), // These are drums / Not drums: the song's track: directive (finalizeNotes)
        notes: tr.notes.filter(n => !n.gone).map(n => ({t: n.t, d: n.d, p: n.p, v: n.v, ch: n.ch,
          ...(shapePoints(n).length ? {shape: shapePoints(n).map(q => [+(q.t / (og ? og.beat : song.ppq)).toFixed(2), Math.round(shapeLevel(n, q))])} : {})}))})), // a volume shape's points: [beats after the onset (the ruler's on an own beat), level 0-127]
      // visibleNotes (model/rollnotes.js): the harness runs in Learning, so
      // ✦ AI-tagged estimates stay out of the query tools too — facts only
      rollnotes: visibleNotes().map(n => ({text: n.text, note: n.cnote, b1: n.b1, q1: n.q1, b2: n.b2, q2: n.q2,
        start: n.start, end: n.end, section: !!n.section, chord: !!n.chord, roman: n.roman, no5: n.no5, // his own Roman numeral / no-fifth mark on a chord band
        keydir: n.keydir, keypartial: n.keypartial, tsdir: n.tsdir, tempodir: n.tempodir,
        trackdir: n.trackdir, loopTo: n.loopTo, lane: n.lane,
        study: n.study, // {item, done} on an Analysis-sheet entry (tools/annotations.mjs lists it as type "analysis")
        songnote: n.songnote, pickup: n.pickup, ...(og && !n.chopdir ? {own: ownT(n)} : {})})), // own: the shown start/end ticks and loop target on the ruler; {title} on a song note — his titled idea about the whole song, body in note (tools/annotations.mjs: type "songnote"); no backticks here — this is inside a template literal
    });
  })()`));
  if (dedupe) { // stacked same-start-same-pitch duplicates collapse to the longest
    for (const tr of doc.tracks) {
      const best = new Map();
      for (const n of tr.notes) {
        const k = n.t + ":" + n.p;
        if (!best.has(k) || n.d > best.get(k).d) best.set(k, n);
      }
      tr.notes = [...best.values()].sort((a, b) => a.t - b.t || a.p - b.p);
    }
  }
  doc.path = path.relative(ROOT, midPath);
  return doc;
}

export const isDrumTrack = tr => tr.drumsMark !== undefined ? tr.drumsMark : tr.kit === true || /drum|percussion|kit|noise|dpcm/i.test(tr.name || ""); // tr.kit: a capture kit group named "ch 8 prog 7"
export const PC_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const pitchName = p => PC_NAMES[p % 12] + (Math.floor(p / 12) - 1);

// On a capture with its own beat (doc.grid) bar.beat counts the ruler's bars (the
// Learning ruler: declared count, else four); durations are in its beats. No grid:
// the file's frame, as always.
export function parseBQ(doc, s) { // "2.4" or "2.4.5" (bar 2, beat 4.5) -> tick
  const parts = String(s).split(".");
  const bar = parseInt(parts[0], 10);
  const beat = parts.length > 1 ? parseFloat(parts.slice(1).join(".")) || 1 : 1;
  const g = doc.grid;
  if (g) return g.origin + (bar - 1) * g.beat * g.beatsPerBar + (beat - 1) * g.beat;
  return (doc.pickupTicks || 0) + (bar - 1) * doc.barTicks + (beat - 1) * doc.beatTicks; // the pickup frame: bar 0 is the pickup (#1192)
}

// where a span for NOTES starts: a captured note sits a little off the ruler's
// line, so on a grid the edge is the line pulled back half a 16th (model/grid.js noteEdgeTick)
export function parseEdge(doc, s) {
  const t = parseBQ(doc, s), g = doc.grid;
  return g ? Math.max(0, Math.ceil(t - g.beat / 8 - 1e-9)) : t;
}
// the end of "at one moment": the next tick, or on a grid the far side of that 16th
export function atEnd(doc, s) {
  const g = doc.grid;
  return g ? Math.ceil(parseBQ(doc, s) + g.beat / 8 - 1e-9) : parseBQ(doc, s) + 1;
}
export function lenQ(doc, ticks) { return ticks / (doc.grid ? doc.grid.beat : doc.ppq); } // quarters, or the ruler's beats
// what a length printed by lenQ is called: text suffix "q" (quarters) or "b" (the
// ruler's beats), and the --json field — no grid keeps the old names exactly
export function lenUnit(doc) { return doc.grid ? "b" : "q"; }
export function lenKey(doc, quarterName = "durQ") { return doc.grid ? (quarterName === "durQ" ? "durBeats" : "beats") : quarterName; }
// every tool's --json names its frame on a capture's own beat (at, span, loop-targets already did)
export function frameTag(doc) { return doc.grid ? {frame: "ruler"} : {}; }
export function frameLine(doc) {
  const g = doc.grid;
  return g ? "# bars count the ruler: the music's own beat from its first downbeat, " + g.beatsPerBar + " beats a bar (the declared count, else four); lengths in its beats\n" : "";
}
export function fmtBQ(doc, tick) {
  const g = doc.grid;
  if (g) { // the bar of the nearest own 16th (the .notes.txt rows' rule, so an early note has one address); a tenth of a 16th off reads on it
    const barLen = g.beat * g.beatsPerBar;
    const bar = Math.floor(Math.round((tick - g.origin) / (g.beat / 4) + 1e-9) / (4 * g.beatsPerBar)) + 1;
    let u = (tick - g.origin - (bar - 1) * barLen) / (g.beat / 4);
    if (Math.abs(u - Math.round(u)) <= 0.1) u = Math.round(u);
    return bar + "." + Math.round((u / 4 + 1) * 100) / 100;
  }
  const rel = tick - (doc.pickupTicks || 0);
  const bar = Math.floor(rel / doc.barTicks) + 1;
  const beat = (rel - (bar - 1) * doc.barTicks) / doc.beatTicks + 1;
  const r = Math.round(beat * 100) / 100;
  return bar + "." + (Number.isInteger(r) ? r : r);
}

export function outJson(flagged, data, textFn) {
  if (flagged) process.stdout.write(JSON.stringify(data, null, 1) + "\n");
  else process.stdout.write(textFn(data));
}
