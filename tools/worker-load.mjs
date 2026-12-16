// tools/worker-load.mjs — the pipeline modules a worker loads (tools/chip-worker.mjs, tools/capture-worker.mjs),
// composed exactly as the page's chipModules composes them: every file's exports, then the shared ones, then `own`
// names back from the chip's own files. Paths are relative to tools/ (this file's folder) with the page's ?v buster.
// Imports nothing itself, so a worker can import it without installing another worker's onmessage.
// Retries the WHOLE set once, with a fresh buster, before giving up (2026-09-30,
// Aeon Battle crash — open-items.md "2026-09-30 21:40": after the crash, every
// console song failed "couldn't load module tools/ps2/psf2.mjs: Importing a
// module script failed" ×3 until a full app restart — the CDN/content process
// was still recovering, so the FIRST import after a crash fails even for a
// kind that was never involved; a transient failure shouldn't need a restart
// to clear). Never caches a failed import either way — the caller's own
// per-kind cache (chipModules.cache / the `live`/module-load sites below)
// only ever stores the RESOLVED value.
export async function loadM(files, shared, own, v, importFn) { // importFn: test-only override of real dynamic import() (tests/chip-worker.test.mjs — no real file can be made to fail once then succeed)
  const doImport = importFn || (path => import(path));
  const loadOnce = async vv => {
    const loadOne = (f, opt) => { const path = "./" + (opt ? f.slice(1) : f) + ".mjs" + (vv || "");
      return doImport(path).catch(err => { if (opt) return {}; throw Object.assign(new Error("couldn't load module tools/" + (opt ? f.slice(1) : f) + ".mjs: " + (err && err.name ? err.name + ": " : "") + (err && err.message || err)), {_path: path}); }); };
    const parts = await Promise.all((files || []).map(f => loadOne(f, f.startsWith("?"))));
    const sh = await Promise.all((shared || []).map(f => loadOne(f, false)));
    return {parts, sh};
  };
  let got;
  try { got = await loadOnce(v); }
  catch (err) {
    const heap = (typeof performance !== "undefined" && performance.memory && performance.memory.usedJSHeapSize) ? " · heap " + Math.round(performance.memory.usedJSHeapSize / 1e6) + " MB" : "";
    console.warn("[worker] module load failed (" + (err._path || "?") + "): " + err.message + heap + " — retrying once");
    got = await loadOnce((v || "") + "-r" + Date.now()); // a fresh buster — never retry the exact same (possibly cached-as-failed) URL
  }
  const M = Object.assign({}, ...got.parts, ...got.sh);
  for (const k of (own || [])) for (const p of got.parts) if (p[k]) M[k] = p[k];
  return M;
}
