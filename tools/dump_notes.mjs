// Generate <song>.notes.txt next to every .mid — plain-text note dumps so
// LLMs (e.g. the Claude app reading this repo) can analyze songs whose .mid
// binaries they can't parse. Uses the app's own parser via the test harness.
// Run: node tools/dump_notes.mjs [dir ...]   (default: every album dir)
// NB: the FF album's dumps are written by tools/nsf/dump-all.mjs with
// channel identity — this tool is for MIDIs with no NSF source (compositions,
// hand-me-down transcriptions).
import "./vm-flag.mjs"; // first: re-execs with --experimental-vm-modules if missing (docs/split-plan.md §3.5)
import { createApp } from "../tests/harness.mjs";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIRS = process.argv.length > 2 ? process.argv.slice(2)
  : ["albums/compositions"]; // FF songs come from the NSF pipeline instead

for (const dir of DIRS)
for (const f of readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith(".mid")).sort()) {
  const MIDI = path.join(ROOT, dir);
  const app = await createApp();
  app.context.midiBytes = [...readFileSync(path.join(MIDI, f))];
  const rnPath = path.join(MIDI, f.replace(/\.mid$/, ".rollnotes.json"));
  app.context.rollnotesText = existsSync(rnPath) ? readFileSync(rnPath, "utf8") : ""; // the song's pickup and declared meter, if he set them (#1192) — nothing else of the sidecar is read here
  // a capture (the album's nsf block) on the music's own beat counts the Learning ruler's bars (to-do #44 step 7)
  app.context.dumpKey = path.relative(ROOT, path.join(MIDI, f));
  const albumJson = path.join(ROOT, path.relative(ROOT, MIDI).replace(/\/songs$/, ""), "album.json");
  app.context.albumNsf = existsSync(albumJson) ? !!JSON.parse(readFileSync(albumJson, "utf8")).nsf : false;
  const text = app.run(`(() => {
    const NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
    const pn = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
    const r = parseMidi(new Uint8Array(midiBytes).buffer);
    const bt = r.timesig[0] * 4 / r.timesig[1] * r.ppq;
    let end = 0;
    r.tracks.forEach(t => t.notes.forEach(n => end = Math.max(end, n.t + n.d)));
    const P = rollnotesText ? (declaredPickupOf(parseRollnotesJSON(rollnotesText)) || 0) : 0;
    const tsNote = rollnotesText ? parseRollnotesJSON(rollnotesText).find(n => /^timesig:\\s*\\d+\\s*\\/\\s*\\d+/.test(n.text || "")) : null;
    const declared = tsNote ? tsNote.text.match(/(\\d+)\\s*\\/\\s*(\\d+)/).slice(1, 3).map(Number) : null;
    const albumDir = dumpKey.replace(/\\/(?:songs\\/)?[^/]+\\.mid$/, "");
    if (albumNsf) albumMetaCache[albumDir] = {nsf: true};
    const og = ownBeatGridFor(r, dumpKey, {ts: declared, pickup: P, mode: "learning"});
    delete albumMetaCache[albumDir];
    if (og) return notesTxtForDocOwn(r, ${JSON.stringify(f)}, undefined, undefined, 0, og, declared ? declared.join("/") : "4/4? (not declared)") + "\\n";
    const T = P * (r.ppq * 4 / r.timesig[1]); // the pickup frame (#1192): rows start at "bar 0:" when the song has a pickup, as the app shows
    const nBars = Math.ceil((end - T) / bt - 0.05);
    const L = [];
    L.push("# ${f} — " + r.timesig[0] + "/" + r.timesig[1] + ", " +
           Math.round(6e7 / r.tempos[0].usq) + "bpm, " + nBars + " bars" + (T > 0 ? " and a pickup (bar 0)" : ""));
    L.push("# Format: bar N: beat pitch duration-in-quarter-notes");
    L.push("# duration is GATE TIME (how long the chip held the note), NOT a notated value.");
    L.push("# RHYTHM comes from ONSET SPACING (the beat column), never from duration:");
    L.push("# staccato eighths gate at ~0.33 and are still eighths, not triplets.");
    L.push("# Pitches use sharp spelling; the true key is Josh's to discover — this file states no key.");
    r.tracks.forEach((tr, ti) => {
      L.push("");
      L.push("## track " + (ti + 1) + (tr.name ? " (" + tr.name + ")" : ""));
      for (let k = T > 0 ? 0 : 1; k <= nBars; k++) {
        const bs = T + (k - 1) * bt;
        const ns = tr.notes.filter(n => n.t >= bs && n.t < bs + bt);
        if (!ns.length) continue;
        L.push("bar " + k + ": " + ns.map(n =>
          ((n.t - bs) / r.ppq + 1).toFixed(2).replace(/\\.?0+$/, "") + " " +
          pn(n.p) + " " +
          (n.d / r.ppq).toFixed(2).replace(/\\.?0+$/, "")).join(", "));
      }
    });
    return L.join("\\n") + "\\n";
  })()`);
  const out = f.replace(/\.mid$/, ".notes.txt");
  writeFileSync(path.join(MIDI, out), text);
  console.log(out, text.length + " bytes");
}
