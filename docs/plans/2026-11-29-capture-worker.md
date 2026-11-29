# Plan: chip import must not freeze Night Roll / Retro Player (#1236, #1237)

Planner: Opus, 2026-11-28 night. Status: awaiting Fable review. Code lives in
`~/work/night-roll/daw-player` (branch `retro-player`, from `071c85fe`, includes partial fix `381d4749`).

## 0. Findings
- Capture runs on the main thread: `impCaptureAll → captureJobStart → impCapture → captureChipTrack` (src/import/capture.js ~L291–371). Emulators (`runNSFAsync`/`runGBSAsync`/`runSPCAsync`) yield every 35 ms (frames full of 35 ms tasks). Sync blocks per song: `M.reconstruct` (NSF/GBS; VGM whole run), `Math.min(...events)`, `backportTiming`, `hits`, snap, `makeMidi`, `parseMidi` (L605), draft doc build (L606–626), `draftWrite` (JSON.stringify + `idbDraftPut` structured clone), anns (localStorage), `idbNsfPut` (rewrites whole album record per track, ~4 MB .spc by FF5's end), row DOM, `impProgress → impQueuePaint` (innerHTML rebuild per job change). Sony/N64 (`CHIPS.psf/psf2/usf.capture`) barely yield.
- Album open is sync: `importTagged` (hub.js L336) parses every file in one task; `openChipImport` re-parses perFile sets (L380) and builds all rows in one task (CT: 92 parses ×2 + 92 rows).
- Worker can't import `CHIPS` (src/audio/chip.js → state.js reads localStorage at top level, 8 sites) nor `parseMidi` (src/midi/parse.js imports S/prof). `tools/chip-worker.mjs` keeps a mirror `RUNNERS` table.
- Precedents: chip-worker exports handlers for tests, installs `self.onmessage` only under `typeof self !== "undefined"`; tests/night-roll.test.mjs ~L2790 sync `FakeWorker`; cancel = `terminate()`.
- Don't import chip-worker.mjs into another worker (top-level onmessage) → move `loadM` to a shared helper.
- Packaging: browser-loaded tools modules go in `tools/package.mjs` RUNTIME_ENTRIES + `tests/package.test.mjs`.

## Design
Main thread: `impCapture(n)` picks key/name → posts `capture` → worker (`tools/capture-worker.mjs`, one per capture job = one per album) parses track → `captureSong` (emulate → events → reconstruct → loop/trim → tempo fit → snap → makeMidi) → `parseMidi` → draftDoc + capture anns → `done{bytes (transferred), doc, anns, cap}`; progress ≤10/s. Main `impCaptureCommit` chunked: draftWrite → yield → anns + idbNsfPut → yield → rAF-coalesced paint.
- One pure core `tools/capture-core.mjs` used by worker and inline fallback (byte-identical; `CHIPS` capture hooks delegate to it).
- One capture at a time; cancel = terminate; fallback inline (core + Phase 2 yields) when no module workers.

## Phase 0 — measure (no behavior change)
- 0.1 `S.impPerf`; `impStage(name, fn)` wraps every capture/commit stage + `expandZips`, `importTagged`, `openChipAlbum`, `openChipImport` (parse vs rows), `impQueuePaint`/`impProgress`. WebKit stall probe (MessageChannel ping, longest gap charged to stage). `?perf=1` → one `[imp-perf]` logDebug line per song + per album. Test: line exists with all stages; off → none.
- 0.2 src/ui/perf.js: PerformanceObserver event (≥16 ms) → HUD `input >100ms: n (max X)`; try/catch for WebKit.
- 0.3 `tools/capture-bench.mjs <kind> <dir|files> [--n K]` via tests/harness createApp + `monitorEventLoopDelay`; per-console median/max per stage, longest block, peak memory; missing path → message, exit 0. Smoke test on synthetic NSF.
- 0.4 Baseline table here (SPC/NSF/GBS/VGM/PSF/PSF2/USF; Mac bench FF4/FF5/CT; Brave 390 px CT; iPad debug lines if Josh gives them; else Mac×3). Gates: G1 album open >50 ms task after Phase 2 → do 4.1 [default yes if CT open-parse >15 ms Mac]; G2 draftWrite+receive >30 ms iPad → 4.2 [default no]; G3 WebContent >1.0 GB with a song playing during import → 3.5 [measure in 5.2].

## Phase 1 — pure capture core (byte-identical)
- 1.1 tests/capture-core.test.mjs (+ FILES in tools/run-tests.mjs) + tests/fixtures/capture-golden.json: SHA-256 of bytes + {bpm, secs, looped, snapped, loopAnchor, loopTarget, warnings} per kind from existing synthetic inputs (nsf/gbs/spc/vgm/psx/ps2/n64 tests). Commit alone first.
- 1.2 `tools/capture-core.mjs` (no src/ imports), verbatim move: `captureTrack(R, M, parsed, slot, secs, onProgress)`; `captureSong(...)` (no-loop → one 300 s retry policy); `CAPTURE` per kind {parse, parseAsync, run, capture, hits, midiOpts, tagged}; `sonySeqCapture`, `psfInflater`, `PSX_SOUNDING_ON`; USF `logErr` → `result.debug`; `draftDoc(parsedMidi, title, ctlCopy)`; `captureAnns(cap, parsedMidi, hasRender)`. `CHIPS` entries delegate (`run: M => M.CAPTURE.spc.run(M)`), `"capture-core"` in every kind's `shared`; keep inline chip-render fallback (~L978) working; no duplicate top-level names. capture.js wrappers call the core. Package entry + test. Goldens pass; core runs in plain Node with real tools modules; split/check clean; full vm suite.
- 1.3 src/state.js: 8 top-level localStorage reads → guarded `lsGet(k)`. Test: plain Node import of src/midi/parse.js without localStorage; round-trip.

## Phase 2 — main-thread wins (also the fallback)
- 2.1 Split `impCapture` → `impCaptureRun` (→ {cap, doc, anns, bytes, secsUsed} | {silent} | throw) and `impCaptureCommit` (yield between: key/name + draftWrite | anns + idbNsfPut + libs | row/job). `yieldTask()` in src/model/jobs.js (MessageChannel, setTimeout fallback). Test: commit with canned res == inline draft.
- 2.2 `impPaintSoon()` rAF coalescing for impProgress/impQueuePaint; percent text only on integer change. Test: 50 updates + tick(16) → 1 paint.
- 2.3 Chunk album open: `importTagged` yields every 8 ms; `openChipImport` parse loop yields; rows in batches of 24 via DocumentFragment; "listing…" until done; rows/trackList complete before resolve. Test: 92 fake SPC → 92 rows, same trackList.

## Phase 3 — capture worker
- 3.0 `tools/worker-load.mjs` ← `loadM` (chip-worker re-exports; its tests unchanged).
- 3.1 `tools/capture-worker.mjs` exports `createCaptureState`, `handleOpen(st, data, post, importFn?)`, `handleCapture(st, data, post)`; onmessage guarded. open: loadM with `capture-core`, import parseMidi/ctlCopy from `new URL("src/midi/parse.js"+v, appBase)`, keep libs as reused {name, bytes} objects (USF cache). capture: parse in worker → captureSong → parseMidi(trust) → draftDoc + captureAnns → post done with bytes.buffer transferred; progress throttled ≥100 ms or ≥1 %, always on phase change; `done.timing`. Tests (tests/capture-worker.test.mjs): fake importFn — progress order/throttle, done shape + transfer list, silent, pipeline error, missing lib message, no-session; real-module NSF → golden bytes, doc == inline; `node --check`.
- Protocol v1 (sid per job, req per track): page→worker `{open: sid, kind, files, shared, own, v, appBase, hasRender, albumFiles?, libs?}` → `{opened}` | `{error code:"load"}`; `{capture: sid, req, n, slot, file?|bytes?, fileName, secs, retry}` → `{progress}`*, `{debug}`*, then one of `{done silent}` | `{done cap, secsUsed, bytes, doc, anns, timing}` | `{error code: load|pipeline|no-inflate|no-session, msg}`. No cancel message (terminate). Worker never touches IDB/localStorage/DOM.
- 3.2 `src/import/capwork.js` (modulepreload, sw.js APP_MODULES, SW_VERSION bump, split/check). `S.capWorker = {w, sid, pending, lastBeat}`. Exports `capWorkerAvailable()`, `capWorkerOpen(sess)`, `capWorkerRun(req, onProgress)`, `capWorkerStop(reason)`. Errors: ctor throws → latch inline; onerror or 60 s watchdog → track fails "the capture stopped (worker crashed)", respawn + re-open next track; load error → that track inline, 2 in a row → latch inline; no-inflate → that track inline. FakeWorker tests (a)–(h) incl. loopback with real handlers + structuredClone == inline draft.
- 3.3 impCaptureRun picks worker; open lazily on first track; `capWorkerStop("done")` in finally per job (fresh worker per album); jobsOnChange aborts → terminate immediately; sheet Close doesn't stop; a new pick does. Test: 2-album queue → 2 opens/2 terminates; cancel in album 1 skips album 2.
- 3.4 Merge `done.timing` into the `[imp-perf]` line.
- 3.5 (G3) Wait for an in-flight chip render before the next capture track.

## Phase 4 — conditional
- 4.1 (G1) `{tag}` request: metadata-only tagging/parsing in the worker; split page/worker steps.
- 4.2 (G2) drafts-store put in the worker (open "ff1roll" unversioned; abort on upgradeneeded). Default: don't.

## Phase 5 — acceptance
- 5.1 CI-only Playwright tests/e2e/import-responsive.spec.mjs (CPU ×4, 390×844): max longtask ≤ 50 ms, interactions ≤ 100 ms, all rows ✓. Never locally.
- 5.2 Manual: Brave 390 px ?perf=1 CT zip (longtask ≤ 50, input>100ms 0; Close/…/scroll/Play ≤ 100 ms); FF4+FF5 queue; iPad FF4+FF5 while playing (no tap bursts, stall < 100 ms, WebContent < 1.0 GB); capture-diff SAME on 5 songs/console; CT import time ≤ +10 %; cancel ≤ 200 ms; Worker blocked → inline completes.
- 5.3 NIGHT-ROLL.md "Capture worker" + module map; tools/README; open-items close #1236/#1237 with numbers; commit "Help/AI action: not applicable".

## Risks / defaults
- Worker module staleness: `?v` via loadM; parse.js's nested state.js unbusted — accept.
- Private `S` in worker — accept, document.
- DecompressionStream in WKWebView workers (iOS 16.4+) → no-inflate fallback.
- Memory: one capture at a time, worker per album, libs once, bytes per request, MIDI transferred; 3.5 if G3.
- `idbNsfPut` O(n²): measure; batch per 5 tracks if > 10 ms on iPad.
- Order: 0 → 1 → 2 (ship) → 3 → 5; 4.x only when a gate trips. One commit per step, tests green.
