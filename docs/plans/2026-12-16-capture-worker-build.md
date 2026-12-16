# Plan: captures run in a worker (story Night-Roll-App/night-roll#22)

Builds phases 1 and 3 of docs/plans/2026-11-29-capture-worker.md, plus its 0.2 (input-delay HUD) and 0.3
(capture-bench). Phase 2 (the main-thread mitigation) is already on main and stays as the fallback.

## Done-test (the story's criteria, word for word)
- **AC1** During a two-zip SNES import the app answers a tap within 100 ms (measured with the input-delay HUD).
  Proof: Brave on the Mac, local server, `?perf=1`, two zips made from nsf-archive/snes sets (Super Metroid +
  Mega Man X), Capture all, tap the sheet's rows/…/scroll while it captures; screenshot of the HUD's input line
  (max tap → next frame ≤ 100 ms, count over 100 ms = 0). Absolute screenshot paths in the report.
- **AC2** Capture runs in a worker (src/import/capwork.js); the captures are byte-identical to today's
  (capture-golden passes). Proof: tests/capture-golden (unchanged fixture) passes; new tests/capture-worker.test.mjs
  runs every golden input through the worker's own handler in plain Node and gets the fixture's SHA-256s;
  a loopback test (FakeWorker wired to the real handler) shows impCaptureRun takes the worker path and stores the
  same draft as the inline path.
- **AC3** If the worker cannot start, the import falls back to today's block-by-block capture. Proof: tests —
  `new Worker` throws → inline (and latched); the worker's script/module load fails (onerror before `opened`, or
  `{error, code: "load"}`) → that track inline; the vm harness (no Worker) keeps today's path (whole suite green).
- **AC4** capture-bench reports per-song capture time before and after. Proof: `node tools/capture-bench.mjs spc
  <dir> --n 3` output pasted: per song, before = inline capture on the main thread (wall ms + longest main-thread
  block), after = the same capture in a real worker thread (wall ms + longest main-thread block while it ran).
- **AC5** Tried on an iPhone: import two SNES zips and tap around mid-import. Needs Josh's phone (no installs here):
  left open; the PR says `Part of #22` until he ticks it, or `Closes #22` if the caller decides otherwise.

## Design
1. **Core (done first, mechanical move)** `src/audio/capcore.js`, layer 0, imports nothing:
   `captureTrackCore(spec, M, nsf, track, secs, onProgress, statedSecs, stage)` = captureChipTrack's body verbatim
   (CHIPS[kind] → spec, impStage → stage); `CAP_KINDS` = each kind's parse/parseAsync/run/hits/midiOpts/tagged and
   the sequence chips' capture, moved verbatim out of CHIPS (CHIPS spreads them back: `...CAP_KINDS.spc`);
   `sonySeqCapture`, `psfInflater`, `psfTrackExt`, `PSX_SOUNDING_ON`, `NO_LOOP_CAP_SEC` move with them. USF's
   capture takes a 6th `log` arg (page: `chipUsfCapture` passes logErr; worker: posts `{log}`).
   captureChipTrack(kind, …) = captureTrackCore(CHIPS[kind], …, impStage) so test overrides of CHIPS still apply.
2. **Loader** `tools/worker-load.mjs` ← chip-worker's `loadM` (chip-worker imports and re-exports it; behavior same).
3. **Worker** `tools/capture-worker.mjs` (module worker; handlers exported for Node tests; `self.onmessage` only
   when `self` exists and has `postMessage`). Protocol (one worker per capture job = per album):
   - `{open: {kind, files, shared, own, v, core, libs: [{name, bytes}]}}` → `{opened: true}` | `{error, code: "load"}`.
     Loads M with loadM (same composition as chipModules) and capcore from `core` (an absolute URL the page builds).
   - `{capture: {req, kind, bytes, fileName, perFile, slot, secs, stated}}` → `{req, progress: p | "scan"}`* (throttled
     to whole-percent changes), `{req, log}`*, then `{req, done: cap | null, timing}` (cap.bytes' buffer transferred)
     or `{req, error: msg}`. The worker re-parses the file from its own bytes with the same hook the page used
     (`parseAsync(M)(bytes, name)` for a per-file kind, else `parse(M)(bytes)`), then
     `CAP_KINDS[kind].capture(M, parsed, secs, onProgress, {libs}, log)` for a sequence chip or
     `captureTrackCore(CAP_KINDS[kind], M, parsed, slot, secs, onProgress, stated)`.
   - Heartbeat `{beat}` every 2 s (a timer; the capture code yields often).
4. **Page** `src/import/capwork.js` (layer 4, modulepreload + sw.js APP_MODULES + SW_VERSION bump):
   `capWorkerAvailable()`, `capWorkerCapture(sess, req, onProgress, isAborted)` → cap | null (null = could not
   start: run inline), `capWorkerStop()`. State on `S.capWorker`. Rules:
   - `typeof Worker === "undefined"` or the constructor throws → null, latched for the page's life.
   - script/module load fails before `opened` (onerror, `code: "load"`) → null for this track (inline); two in a
     row → latched.
   - after `opened`: a pipeline error rejects with the worker's message (same text the inline path throws);
     onerror or 60 s without any message → reject "the capture stopped (the worker crashed)", worker dropped
     (the next track gets a new one). Abort (`api.aborted`, checked on every message and every 250 ms) →
     terminate, reject "cancelled".
   - The worker lives for one capture job (captureJobStart's run ends it in a finally) and is reused across its
     tracks while the session (S.nsfSess) and kind are the same; libs are sent once in `open`.
5. **impCaptureRun**: the one capture call site becomes `impCaptureOne(sess, …)`: worker first, inline
   (captureChipTrack / CHIPS[kind].capture, unchanged) when it returns null. Progress callbacks are the same
   `tick()` so the row and job texts do not change. The 300 s no-loop retry runs through the same function.
   `[imp-perf]` gets the worker's timing as `worker <ms>` when it ran there.
6. **HUD (0.2)** src/ui/perf.js `?perf=1` HUD gains `input: last X · max Y · >100ms N` = pointerdown/keydown's
   `timeStamp` → the next animation frame after its handler (works in WebKit, which has no Event Timing).
7. **Bench (0.3)** `tools/capture-bench.mjs <kind> <dir|files> [--n K]`: before = captureTrackCore on the main
   thread with a 10 ms interval probe (longest block); after = tools/capture-worker.mjs in a worker_threads Worker
   (a tiny `self` shim) with the same probe on the main thread. Prints a table per song. Missing path → a message,
   exit 0. Smoke test on the synthetic SPC.
8. Packaging: `capture-worker.mjs` + `worker-load.mjs` in tools/package.mjs RUNTIME_ENTRIES; tests/package.test.mjs
   if it lists entries. Docs: NIGHT-ROLL.md "An import must not freeze the app" + module map, tools/README.md,
   open-items.md (#1236 entry), CHANGELOG. Help/AI action: not applicable (no new feature he drives).

## Sweep list
Web app only (Night Roll DAW + Retro Player share src/import/capture.js). The native shells load the same web
bundle (tools/package.mjs). No other repo.

## Questions (default the builder uses)
- Parse in the worker (bytes copy) vs structured-clone the page's parsed object? Default: re-parse from bytes —
  a clone of a view over a big zip buffer would copy the whole zip.
- parseMidi + the draft's tracks stay on the page (a yielded block each today); move them only if AC1's
  measurement says so.
- No watchdog kill under 60 s (a phone's SPC reconstruct is one 2–3 s block inside the worker).

## Steps
1. mechanical — capcore move (files above); capture-golden + split check + full `npm test`.
2. mechanical — worker-load.mjs; chip-worker tests unchanged.
3. judgment — capture-worker.mjs + tests/capture-worker.test.mjs (golden through the handler, progress, error,
   load failure, silent).
4. judgment — capwork.js + impCaptureRun wiring + FakeWorker tests (worker path, ctor throws, load fails, crash,
   cancel, one worker per job).
5. judgment — HUD line; capture-bench + smoke test.
6. Proof: Brave run (AC1), bench output (AC4); docs; PR.

## Plan review (separate reviewer, 2026-12-16) — amendments
1. SPC is per-file but has only `parse`: the worker uses the page's own rule (`parseAsync ? parseAsync(M)(bytes, name) :
   parse(M)(bytes)`); the name is `row.parsed.fileName` (PSF/PSF2/USF set it; SPC/VGM read none).
2. libs travel as `[{key, name, bytes}]` and are rebuilt into the page's `{key: {name, bytes}}` map once per open
   (libLookup reads the keys; USF caches its parse on these objects).
3. Every byte array sent is a `.slice()` copy (a stored zip entry is a view over the whole zip), and only the copies
   are transferred — the session's own bytes stay for impCaptureCommit and later tracks.
4. The page's `tick()` throws "cancelled": capwork calls it in try/catch, terminates, rejects with that error.
5. The worker is keyed on the `sess` object impCaptureRun holds, never `S.nsfSess`.
6. The HUD listens on window in the capture phase (passive), so taps whose handlers stop propagation still count.
- Step 2 (worker-load.mjs) is done. The loopback test sets `S.APP_BASE` to the repo's file:// root.
