// src/import/capwork.js (layer 4) — the page side of the capture worker (story #22,
// docs/plans/2026-12-16-capture-worker-build.md). impCaptureRun asks capWorkerCapture for a song's capture; the
// worker (tools/capture-worker.mjs) runs the same capcore.js code the inline path runs, so the page's thread only
// posts a message and paints progress, and a tap is answered while a song captures.
// null from capWorkerCapture means "this worker cannot start": the caller captures inline, as before the worker.
//   - no module workers (no Worker, or its constructor throws): null for the rest of the page's life
//   - the worker's script or modules fail to load (onerror before it opened, or its {code: "load"}): null for this
//     song, and after two in a row for the rest of the page's life
// Once opened, a failure is the song's: the capture's own error rejects with its own message; a crash (onerror) or
// a worker silent for CAPWORK_SILENT_MS rejects "the capture stopped (the worker crashed)". Abort rejects "cancelled".
// One worker per capture job and album: libs go once in its open; captureJobStart ends it (capWorkerStop).
import { S } from "../state.js";
import { CHIPS, chipBuster } from "../audio/chip.js";
import { logErrImpl as logErr, logDebugImpl as logDebug } from "../ui/chrome.js";

export const CAPWORK_SILENT_MS = 60000; // the worker beats every 2 s; its longest sync block is a few seconds on a phone
export function capWorkerAvailable() { return typeof Worker !== "undefined" && !S.capWorkerOff; }
export function capWorkerStop() {
  const cw = S.capWorker;
  S.capWorker = null;
  if (!cw) return;
  clearInterval(cw.watch);
  try { cw.w.terminate(); } catch (err) { /* gone */ }
  if (cw.pending) { const p = cw.pending; cw.pending = null; p.reject(new Error("cancelled")); }
}
const capCopy = b => b instanceof Uint8Array ? b.slice() : new Uint8Array(b).slice(); // the session keeps its own bytes
function capWorkerOpen(sess) {
  let w;
  try { w = new Worker(new URL("tools/capture-worker.mjs" + chipBuster(), S.APP_BASE).href, {type: "module"}); }
  catch (err) { S.capWorkerOff = true; logDebug("capture worker: none on this page (" + err.message + ") — capturing on the page"); return null; }
  const kind = sess.chip || "nsf", c = CHIPS[kind];
  const cw = {w, sess, kind, opened: false, pending: null, lastMsg: Date.now(), watch: null};
  // a lost worker: its pending capture ends at once — before it opened it could not start (inline), after it crashed
  const lost = why => {
    const p = cw.pending; cw.pending = null;
    if (S.capWorker === cw) capWorkerStop();
    else { clearInterval(cw.watch); try { w.terminate(); } catch (err) { /* gone */ } }
    if (!p) return;
    if (!cw.opened) { capLoadFailed(why); p.resolve(null); } else p.reject(new Error("the capture stopped (the worker crashed)"));
  };
  w.onmessage = e => {
    const m = e.data || {};
    cw.lastMsg = Date.now();
    if (m.opened) { cw.opened = true; S.capWorkerLoadFails = 0; return; }
    if (m.beat) return;
    const p = cw.pending;
    if (m.code === "load") { lost(m.error); return; }
    if (!p || (m.req != null && m.req !== p.req)) return;
    if (m.log) { logErr(m.log); return; }
    if ("progress" in m) {
      try { p.onProgress(m.progress); } catch (err) { cw.pending = null; capWorkerStop(); p.reject(err); } // the job's ✕ (tick throws "cancelled")
      return;
    }
    cw.pending = null;
    if (m.error) p.reject(new Error(m.error));
    else p.resolve({cap: m.done || null, timing: m.timing || null});
  };
  w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); lost(e && e.message || "error"); };
  w.onmessageerror = () => lost("messageerror");
  cw.watch = setInterval(() => {
    const p = cw.pending;
    if (!p) return;
    if (p.isAborted && p.isAborted()) { cw.pending = null; capWorkerStop(); p.reject(new Error("cancelled")); return; }
    if (Date.now() - cw.lastMsg > CAPWORK_SILENT_MS) lost("silent for " + CAPWORK_SILENT_MS / 1000 + " s");
  }, 250);
  const libs = [], transfer = [];
  for (const [key, f] of Object.entries(sess.libs || {})) { const bytes = capCopy(f.bytes); libs.push({key, name: f.name, bytes}); transfer.push(bytes.buffer); }
  w.postMessage({open: {kind, files: c.files, shared: c.shared || [], own: c.own || [], v: chipBuster(), core: new URL("src/audio/capcore.js" + chipBuster(), S.APP_BASE).href, libs}}, transfer);
  return cw;
}
function capLoadFailed(why) {
  S.capWorkerLoadFails++;
  if (S.capWorkerLoadFails >= 2) S.capWorkerOff = true;
  logDebug("capture worker: could not load (" + why + ")" + (S.capWorkerOff ? " twice — capturing on the page from now on" : " — capturing this song on the page"));
}
// req: {bytes, fileName, slot, secs, stated}. → {cap, timing} (cap null = a silent slot), or null: run it inline.
export function capWorkerCapture(sess, req, onProgress, isAborted) {
  if (!capWorkerAvailable() || !req.bytes) return Promise.resolve(null);
  const kind = sess.chip || "nsf";
  let cw = S.capWorker;
  if (!cw || cw.sess !== sess || cw.kind !== kind) {
    capWorkerStop();
    cw = capWorkerOpen(sess);
    if (!cw) return Promise.resolve(null);
    S.capWorker = cw;
  }
  return new Promise((resolve, reject) => {
    const n = (cw.seq = (cw.seq || 0) + 1);
    cw.pending = {req: n, resolve, reject, onProgress, isAborted};
    cw.lastMsg = Date.now();
    const bytes = capCopy(req.bytes);
    cw.w.postMessage({capture: {req: n, kind, bytes, fileName: req.fileName || "", perFile: !!CHIPS[kind].perFile, slot: req.slot, secs: req.secs, stated: req.stated || 0}}, [bytes.buffer]);
  });
}
