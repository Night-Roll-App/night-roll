// CLI: one line per .psf/.minipsf through psfSong — a before/after gate for
// capture changes. Facts only: file, kind (or the error), sha-256 of what the
// capture produced; with --render, sha-256 of the first 20 s of renderSpu.
//   node tools/psx/capture-hash.mjs [--render] <album dir>... > out.txt
// Each file's _lib chain is resolved in its own folder (tools/libname.mjs).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import { loadPSFChain, assembleRam, libKey } from "./psf.mjs";
import { psfSong } from "./capture.mjs";
import { renderSpu } from "./spu-render.mjs";

const args = process.argv.slice(2);
const render = args.includes("--render");
const dirs = args.filter(a => !a.startsWith("--"));
if (!dirs.length) { console.error("usage: node tools/psx/capture-hash.mjs [--render] <album dir>..."); process.exit(1); }

const walk = d => readdirSync(d).sort().flatMap(n => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : /\.(mini)?psf$/i.test(n) ? [p] : [];
});
const sha = x => createHash("sha256").update(x).digest("hex").slice(0, 16);
const facts = r => {
  const s = r.seq || {};
  return JSON.stringify({
    notes: r.notes.map(n => [n.tick, n.endTick, n.ch, n.key, n.vel, n.program, n.pitch, n.cents, n.drum]),
    events: s.events, tempo: s.tempoMap, meters: s.timeSigs, loop: s.loop, endTick: s.endTick, warnings: s.warnings,
  });
};

for (const dir of dirs) {
  for (const p of walk(dir)) {
    const here = dirname(p), names = readdirSync(here);
    const name = p; // as given: run from the rips folder for short names
    try {
      const chain = await loadPSFChain(readFileSync(p), n => { const k = libKey(names, n); return k === undefined ? null : readFileSync(join(here, k)); }, {name: basename(p)});
      const {ram, ranges} = assembleRam(chain);
      const song = psfSong(ram, ranges, basename(p));
      let line = `${name}\t${song.kind}\t${sha(facts(song.result))}`;
      if (render && song.renderable) {
        const o = await renderSpu(song.result, {sampleRate: 22050, keepSeconds: 20, ram, table: song.table, bank: song.bank});
        const h = createHash("sha256");
        for (const [k, t] of Object.entries(o)) if (t && t.l) { h.update(k); h.update(Buffer.from(t.l.buffer)); h.update(Buffer.from(t.r.buffer)); }
        line += "\trender " + h.digest("hex").slice(0, 16);
      }
      console.log(line);
    } catch (e) { console.log(`${name}\tERR\t${e.message}`); }
  }
}
