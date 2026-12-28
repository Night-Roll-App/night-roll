// tools/check-worker.mjs — the check of an import, off the page's thread (src/import/import-check.js is the page side):
// a song is rendered into memory as the player renders it (the chip worker's own RUNNERS) and measured with the shared
// rules (src/import/song-check.js). No sound can come out of it: a worker has no audio, and only numbers go back.
// Stopping = terminate() from the page.
//
//   {open: {kind, files, shared, own, v, libs: {name: bytes}}}   ← {opened: true} | {error, code: "load"}
//   {song: {req, bytes, slot, secs, notes: [{track, t, d, p, v}]}}
//       ← {req, facts} (songFacts, without the voices: one mix fits a phone, 24 voices do not)
//       | {req, noSound: "why"}   the reader refuses the song: the player beeps it on its synthesizer
//       | {req, error: "why"}     says nothing about the song (no memory left)
import { RUNNERS } from "./chip-worker.mjs"; // it answers messages itself: this file's own handler replaces that, below
import { loadM } from "./worker-load.mjs";
import * as RULES from "../src/import/song-check.js"; // the namespace, not names: a stale cached copy must not stop the worker from loading

export const CHECK_RATE = 32000;

// One song as the player's graph mixes it, the silence before its first note cut off, `secs` long. parts: keep every
// voice too. → {L, R, parts: Map(name → its louder side)}
export async function renderSong(kind, M, {bytes, libs, slot, secs, rate = CHECK_RATE, parts = false}) {
  const run = RUNNERS[kind], parsed = run.parse(M)(bytes, libs);
  const st = run.stream ? run.stream(M, await run.run(M, parsed, slot, secs, () => {}), {sampleRate: rate})
    : run.streamRun(M, parsed, slot, secs + 10, {sampleRate: rate}); // + the silence before the first note, cut below
  const lead = Math.round((st.leadSec || 0) * rate), N = Math.max(1, Math.min(st.frames - lead, Math.round(secs * rate)));
  const L = new Float32Array(N), R = new Float32Array(N), kept = new Map();
  for (let at = 0; at < lead + N;) {
    const n = Math.min(rate, lead + N - at), got = st.render(n), a = at - lead;
    for (const name of st.tracks) {
      const x = got[name]; if (!x) continue;
      let p = null;
      if (parts) { p = kept.get(name); if (!p) kept.set(name, p = new Float32Array(N)); }
      for (let i = Math.max(0, -a); i < n; i++) {
        const l = x.l ? x.l[i] : x[i] * Math.SQRT1_2, r = x.l ? x.r[i] : l; // the app's graph: a mono voice through a centred panner
        L[a + i] += l; R[a + i] += r; if (p) p[a + i] = Math.abs(l) >= Math.abs(r) ? l : r;
      }
    }
    at += n;
  }
  return {L, R, parts: kept};
}

export function createCheckState() { return {M: null, kind: null, libs: null, openError: null}; }
export async function handleCheckOpen(st, o, post, importFn) {
  try {
    const run = RUNNERS[o.kind];
    if (!run || !(run.stream || run.streamRun)) throw new Error("no renderer for " + o.kind);
    st.M = await loadM(o.files, o.shared, o.own, o.v, importFn);
    st.kind = o.kind; st.libs = o.libs || {};
    post({opened: true});
  } catch (err) { st.M = null; st.openError = String(err && err.message || err); post({error: st.openError, code: "load"}); }
}
export async function handleCheckSong(st, s, post) {
  const req = s.req;
  if (!st.M) { post({req, error: st.openError || "not opened"}); return; }
  try {
    const {L, R} = await renderSong(st.kind, st.M, {bytes: s.bytes, libs: st.libs, slot: s.slot, secs: s.secs});
    post({req, facts: RULES.songFacts({mix: {L, R}, voices: [], notes: s.notes, rate: CHECK_RATE})});
  } catch (err) {
    const why = String(err && err.message || err).slice(0, 300);
    if (err instanceof RangeError || /memory|allocat/i.test(why)) post({req, error: why}); else post({req, noSound: why});
  }
}
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof document === "undefined") {
  const st = createCheckState(), post = m => self.postMessage(m);
  let chain = Promise.resolve();
  self.onmessage = e => {
    const m = e.data || {};
    chain = chain.then(() => m.open ? handleCheckOpen(st, m.open, post) : m.song ? handleCheckSong(st, m.song, post) : null);
  };
}
