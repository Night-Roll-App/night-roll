// tools/capture-worker.mjs — a chip import's capture OFF the page's thread (story #22, docs/plans/2026-12-16-capture-worker-build.md).
// Importing a game's music emulated every song on the page's thread in blocks (the mitigation, NIGHT-ROLL.md "An
// import must not freeze the app"); a tap still waited for the block in flight. This module worker runs the same
// capture — src/audio/capcore.js's captureTrackCore and CAP_KINDS, the very functions the page's CHIPS spreads in —
// on the same pipeline modules (worker-load.mjs, composed like chipModules), so its MIDI is byte for byte the page's.
// The page side is src/import/capwork.js; it falls back to the inline capture when this worker cannot start.
//
//   {open: {kind, files, shared, own, v, core, libs: [{key, name, bytes}]}}
//       core: capcore.js's absolute URL (the page builds it from S.APP_BASE). libs: a set's shared library, once.
//     ← {opened: true} | {error, code: "load"}
//   {capture: {req, kind, bytes, fileName, perFile, slot, secs, stated}}
//       bytes: this song's file (one-file kinds: the album's file; the worker parses it as the page did)
//     ← {req, progress: 0..1 | "scan"}*   only when the whole percent changes
//     ← {req, log: "line"}*               USF's diagnostic line (the page puts it in ⚠)
//     ← {req, done: cap | null, timing}  cap.bytes' buffer transferred; null = a silent slot
//     ← {req, error, code?}               the capture threw (its own message); code "load" = never opened
//   ← {beat: true} every 2 s, so the page can tell a busy worker from a dead one
// Nothing here touches IndexedDB, localStorage or the DOM; stopping = terminate() from the page.
import { loadM } from "./worker-load.mjs";

export function createCaptureState() { return {M: null, core: null, kind: null, libs: null, openError: null}; }

export async function handleOpen(st, o, post, importFn) {
  try {
    st.M = await loadM(o.files, o.shared, o.own, o.v, importFn);
    st.core = await (importFn || (u => import(u)))(o.core);
    if (!st.core.CAP_KINDS || !st.core.CAP_KINDS[o.kind]) throw new Error("no capture for " + o.kind);
  } catch (err) {
    st.M = st.core = null;
    st.openError = String(err && err.message || err);
    post({error: st.openError, code: "load"});
    return;
  }
  st.kind = o.kind;
  st.libs = {};
  for (const f of o.libs || []) st.libs[f.key] = {name: f.name, bytes: f.bytes};
  post({opened: true});
}

export async function handleCapture(st, c, post) {
  const req = c.req;
  if (!st.M || !st.core) { post({req, error: st.openError || "the capture worker was not opened", code: "load"}); return; }
  const t0 = Date.now(), timing = {};
  const stage = (name, f) => {
    const t = Date.now();
    const end = () => { timing[name] = (timing[name] || 0) + Date.now() - t; };
    let r;
    try { r = f(); } catch (err) { end(); throw err; }
    if (r && typeof r.then === "function") return r.then(v => { end(); return v; }, err => { end(); throw err; });
    end();
    return r;
  };
  let shown = -1;
  const onProgress = p => {
    if (p === "scan") { post({req, progress: "scan"}); return; }
    const whole = Math.round(p * 100);
    if (whole === shown) return;
    shown = whole;
    post({req, progress: p});
  };
  try {
    const M = st.M, spec = st.core.CAP_KINDS[c.kind];
    const parsed = await stage("parse-file", () => c.perFile && spec.parseAsync ? spec.parseAsync(M)(c.bytes, c.fileName) : spec.parse(M)(c.bytes));
    const cap = spec.capture
      ? await spec.capture(M, parsed, c.secs, onProgress, {libs: st.libs}, line => post({req, log: line}))
      : await st.core.captureTrackCore(spec, M, parsed, c.slot, c.secs, onProgress, c.stated || 0, stage);
    timing.total = Date.now() - t0;
    post({req, done: cap || null, timing}, cap && cap.bytes && cap.bytes.buffer ? [cap.bytes.buffer] : []);
  } catch (err) {
    post({req, error: String(err && err.message || err)});
  }
}

// one message at a time, in order: a capture posted right behind its open waits for the open
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof document === "undefined") {
  const st = createCaptureState();
  const post = (m, transfer) => self.postMessage(m, transfer || []);
  let chain = Promise.resolve();
  self.onmessage = e => {
    const m = e.data || {};
    chain = chain.then(() => m.open ? handleOpen(st, m.open, post) : m.capture ? handleCapture(st, m.capture, post) : null).catch(err => post({error: String(err && err.message || err)}));
  };
  setInterval(() => post({beat: true}), 2000);
}
