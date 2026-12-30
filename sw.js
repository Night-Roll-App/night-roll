// sw.js — Night Roll's service worker (Phase 0 of the iPad app plan, 2026-09-26).
//
// Job: make Add-to-Home-Screen a real app — launch offline, keep working
// without a network, never serve a stale index.html when a network exists.
//
// Strategy, by request type (same-origin only; every other origin — GitHub's
// API, model servers, the WebLLM CDN — passes straight through untouched):
//   navigations (the page itself)      network-first, 4 s, else the cached
//                                      index.html — so a path-form song link
//                                      opens offline too
//   src/**, css/app.css, help/**        network-first, 4 s, HTTP cache bypassed;
//                                      the entry modules, the stylesheet and
//                                      the Help sheet's body precached so an
//                                      offline launch styles, boots and can
//                                      open Help (see the src/ note below)
//   vendor/vexflow.js, manifest, icons  cache-first, precached at install
//   vendor/ai/web/*.js                  cache-first, precached at install —
//                                      pinned by tools/ai-sync.mjs (AI_LIB),
//                                      unlike src/ below: a vendored library
//                                      file never changes without a new sync,
//                                      which bumps AI_LIB and so the cache
//                                      name, so cache-first can't go stale
//   vendor/libarchive/*                 cache-first, cached ON FIRST USE (1.1 MB)
//   vendor/soundfonts/*                 cache-first, cached ON FIRST USE
//                                      (83 MB — never precached; iOS quota)
//   albums/** and albums/manifest.json  network-first with cache fallback,
//                                      the ?t= cache-buster ignored; EVERY
//                                      catalog song is warmed into the cache
//                                      after activate and on each online boot
//                                      (~1.2 MB), so any song opens offline
//   sw.js / 404.html                    never intercepted
//
// One cache, versioned by SW_VERSION; activating a new version drops the old
// cache. The page can kill the whole thing with ?sw=0 (unregister + clear).
// A stale-index footgun is avoided by design: index.html is only ever served
// from cache when the network failed or timed out.

const SW_VERSION = "nr-v90"; // bumped: keyboard-shortcuts.html is a page of its own; nr-v89 = src/audio/volume-log.js joins APP_MODULES + modulepreload (the volume record, to-do #3674); nr-v88 = src/model/eras.js joins APP_MODULES + modulepreload (a song in two versions, to-do #3414); nr-v87 = src/player/find-nicks.js joins APP_MODULES + modulepreload (nicknames in Find a game, to-do #3099); nr-v86 = src/model/part-clef.js joins APP_MODULES + modulepreload (clefs by instrument, to-do #3179); nr-v85 = src/model/kit-notes.js joins APP_MODULES + modulepreload (drum hits as plain notes, to-do #3152); nr-v84 = src/player/find-match.js and find.js join APP_MODULES + modulepreload (Find a game, to-do #3075); nr-v83 = src/platform/catalogue.js joins APP_MODULES + modulepreload (the shared music catalogue, retro-player#29); nr-v82 = src/player/front.js joins APP_MODULES + modulepreload (the Retro Player's front page, retro-player#24); nr-v81 = src/player/blind-game.js and blind.js join APP_MODULES + modulepreload (the blind test, retro-player#25); nr-v80 = src/model/tuplets.js joins APP_MODULES + modulepreload (to-do #2939); nr-v79 = src/player/discover.js and lanes.js join APP_MODULES + modulepreload (Retro Discover, retro-player#28); nr-v78 = src/player/scopes.js joins APP_MODULES + modulepreload (Retro Scopes view, retro-player#16); nr-v77 = src/player/lists.js joins APP_MODULES + modulepreload (favorites and playlists, retro-player#14); nr-v76 = src/input/mic.js joins APP_MODULES + modulepreload (record the microphone onto an audio track, night-roll#61); nr-v75 = src/import/archive.js joins APP_MODULES + modulepreload, vendor/libarchive cache-first on first use (.7z/.rar/.rsn import, retro-player#15); nr-v74 = src/player/space.js joins APP_MODULES + modulepreload (Settings › Storage, night-roll#25); nr-v73 = src/ask/connect.js + src/ask/connect-providers.js join APP_MODULES + modulepreload (Connect your AI); nr-v72 = src/player/{covers-match,covers}.js join APP_MODULES + modulepreload (Retro box art); nr-v71 = bumped: networkFirst marks a cache answer X-NR-Fallback (the newer-save check); nr-v70 = vendor/ai/web/cards.js joins AI_MODULES + modulepreload (question cards in the AI panel; synced 2026-12-09 but never wired, CI red); nr-v69 = src/ask/part-writer.js + src/ui/part-takes.js join APP_MODULES (Write part, #1805); nr-v68 = vendor/ai/web/agents.js joins AI_MODULES + modulepreload (the Agents panel Finished tab, #1644); nr-v67 = src/platform/zip-write.js joins APP_MODULES (Export score / tab phase 2: albums, one zip); nr-v66 = src/ui/more-apps.js joins APP_MODULES + icons/apps/ (About's Night Roll apps; nr-v65 is taken by branch byo-ai); nr-v64 = src/session/save-audit.js + the drum audition/around/march/groups modules join APP_MODULES (2026-12-01 merges; nr-v63 is taken by branch n64-rom); nr-v62 = src/player/{help-corpus,help-prompt,help-model}.js join APP_MODULES (the Retro Player's Help tab + on-device help, docs/plans/2026-11-29-retro-player-ai-help.md); nr-v61 = merge of main into retro-player (main's nr-v59 + the AI panel/rename/loop-seam changes meet the player's nr-v60); nr-v60 = src/import/zip.js + src/player/{player,nowplaying}.js join APP_MODULES (the Retro Player edition, docs/plans/2026-11-28-retro-player.md); nr-v59 = src/ask/push.js joins APP_MODULES (Apple Push in the app edition); nr-v58 = src/ask/history.js joins APP_MODULES (Earlier chats fold in the ♪ song chat, #1203); nr-v57 = src/ask/forward.js joins APP_MODULES + vendor/ai/web/forward.js joins AI_MODULES (a Worker message runs in the song chat, #1189); nr-v56 = src/export/musicxml.js + src/export/tab.js + src/session/export-score.js join APP_MODULES (Export score / tab, phase 1); nr-v55 = src/audio/chip-pitch.js joins APP_MODULES (game songs keep pitch when slowed); nr-v54 = vendor/ai/web/ticks.js joins AI_MODULES (Worker-chat read receipts, #1135); nr-v53 = networkFirst falls back to the cache on a non-ok response (#1117); nr-v52 = src/import/stems.js joins APP_MODULES (Stems + notes from a recording); nr-v51 = src/audio/seam.js joins APP_MODULES (loop seam); nr-v50 = src/model/coach-comments.js + src/ui/coach-sheet.js join APP_MODULES (Coach comments); nr-v49 = src/model/kit-guess.js joins APP_MODULES (a hand-marked drum track guesses its sounds in the app); nr-v48 = the Maestro icons + icons/mark.svg (icons are cache-first, so a new picture needs a new cache); nr-v47 = src/audio/loudness.js + src/audio/levels.js join APP_MODULES (the song gain); nr-v46 = src/model/patch.js joins APP_MODULES (patches v1); nr-v45 =src/model/noteshape.js joins APP_MODULES (volume shape inside a note); nr-v44 = src/ask/actions.js joins APP_MODULES (the act tool); nr-v43 = src/ui/study-sheet.js joins APP_MODULES (the Analysis sheet); nr-v42 = src/ask/annotate.js joins APP_MODULES (✦ Annotate this song…); nr-v41 = src/ui/vellane.js (the velocity lane, DAW F4) joins APP_MODULES; nr-v40 = vendor/ai/web/window.js joins AI_MODULES (AI library step 6); nr-v39 = client.js (step 5); nr-v38 = store/ctx-cache/bridge-client/attach (step 4); nr-v37 = backends.js (step 3, docs/ai-library-plan.md §4); nr-v36 = src/theory/facts/* and src/theory/harmony/* join APP_MODULES (docs/theory-toolkit.md); nr-v35 = quiz/ + privacy.html bypass the worker; nr-v34 = help/help.html
const AI_LIB = "813c57c"; // vendor/ai's library sha, set by tools/ai-sync.mjs — turns the SW cache over whenever the library does
const MODULES_HASH = "1f94928"; // tools/gen-manifests.mjs: hash of APP_MODULES + AI_MODULES + PRECACHE — turns the SW cache over whenever a module joins or leaves
const CACHE = "night-roll-" + SW_VERSION + "-" + AI_LIB + "-" + MODULES_HASH;
// APP_MODULES: every file under src/ (docs/split-plan.md §4 step 0b, §3.6
// rule 8) — index.html's modulepreload list, this list, devtools.js's
// mirrored-module imports, and the real src/ file listing must all describe
// the same set (tests/modules.test.mjs enforces it); a module missing here
// means a 404 offline instead of a silent fallback.
const APP_MODULES = ["src/edition.js", "src/systems.js", "src/devtools.js", "src/main.js", "src/platform/usage.js", "src/state.js", "src/ui/icons.js", "src/ui/controls.js", "src/ui/piano.js", "src/midi/parse.js", "src/midi/write.js", "src/theory/chords.js", "src/theory/key.js", "src/theory/own-beat.js", "src/theory/facts/common.js", "src/theory/facts/pattern.js", "src/theory/facts/form.js", "src/theory/facts/melody.js", "src/theory/facts/rhythm.js", "src/theory/facts/bass.js", "src/theory/facts/voices.js", "src/theory/facts/format.js", "src/theory/harmony/roman.js", "src/theory/harmony/cadence.js", "src/theory/harmony/nct.js", "src/theory/harmony/modulation.js", "src/model/catalog.js", "src/model/tuplets.js", "src/model/kit-notes.js", "src/model/eras.js", "src/model/part-clef.js", "src/model/grid.js", "src/model/edits.js", "src/model/rollnotes.js", "src/platform/base.js", "src/platform/mode.js", "src/platform/storage.js", "src/platform/songstore.js", "src/platform/folder.js", "src/platform/catalogue.js", "src/platform/native.js", "src/audio/engine.js", "src/audio/fx.js", "src/audio/voices.js", "src/audio/transport.js", "src/audio/seam.js", "src/audio/capcore.js", "src/audio/chip.js", "src/audio/chip-stream.js", "src/audio/chip-pitch.js", "src/audio/clips.js", "src/audio/metronome.js", "src/audio/bounce.js", "src/audio/loudness.js", "src/audio/levels.js", "src/audio/volume-log.js", "src/model/song.js", "src/model/selection.js", "src/model/noteshape.js", "src/model/patch.js", "src/model/kit-guess.js", "src/model/provenance.js", "src/model/album-order.js", "src/model/versions.js", "src/model/undo-persist.js", "src/model/jobs.js", "src/import/hub.js", "src/import/zip.js", "src/import/archive.js", "src/import/capwork.js", "src/import/import-check.js", "src/import/read-again.js", "src/import/level-ahead.js", "src/import/song-check.js", "src/import/capture.js", "src/import/stems.js", "src/ask/part-writer.js", "src/ui/part-takes.js", "src/player/nowplaying.js", "src/player/help-corpus.js", "src/player/help-prompt.js", "src/player/help-model.js", "src/player/cloud.js", "src/player/cloud-state.js", "src/player/covers-match.js", "src/player/covers.js", "src/player/space.js", "src/player/listen.js", "src/player/rating.js", "src/player/lists.js", "src/player/player.js", "src/player/scopes.js", "src/player/discover.js", "src/player/lanes.js", "src/player/blind-game.js", "src/player/blind.js", "src/player/front.js", "src/player/find-nicks.js", "src/player/find-match.js", "src/player/find.js", "src/sync/publish.js", "src/gen/drummer.js", "src/gen/around.js", "src/gen/march.js", "src/ui/audition.js", "src/gen/bassist.js", "src/gen/analysis.js", "src/render/roll.js", "src/render/tracks.js", "src/render/score.js", "src/render/score-print.js", "src/render/instrument.js", "src/render/cof.js", "src/render/compare.js", "src/input/gestures.js", "src/input/record.js", "src/input/keyboard.js", "src/ask/backend.js", "src/ask/relay.js", "src/ask/connect.js", "src/ask/connect-providers.js", "src/ask/tools.js", "src/ask/actions.js", "src/ask/context.js", "src/ask/bridge.js", "src/ask/shots.js", "src/ask/sheet.js", "src/ask/client.js", "src/ask/host.js", "src/ask/annotate.js", "src/ask/forward.js", "src/ask/history.js", "src/ask/push.js", "src/ui/mac-dictation.js", "src/ui/chrome.js", "src/ui/trackbar.js", "src/ui/groups.js", "src/ui/mixer.js", "src/ui/voice-menu.js", "src/ui/notes.js", "src/ui/more-apps.js", "src/player/open-in.js", "src/ui/note-editor.js", "src/ui/study-sheet.js", "src/ui/coach-sheet.js", "src/model/coach-comments.js", "src/ui/sheets.js", "src/ui/wm.js", "src/ui/vellane.js", "src/hooks.js", "src/wire.js", "src/session/song.js", "src/session/album.js", "src/session/files.js", "src/session/boot.js", "src/session/export-all.js", "src/session/save-audit.js", "src/platform/export-core.js", "src/platform/zip-write.js", "src/audio/stems.js", "src/session/export-audio.js", "src/session/suno.js", "src/ui/perf.js", "src/platform/sw.js", "src/session/export-score.js", "src/export/musicxml.js", "src/export/tab.js", "src/input/mic.js"];
// AI_MODULES: vendor/ai/web/*.js (docs/ai-library-plan.md §1) — every file
// tools/ai-sync.mjs vendored under vendor/ai/web/, kept equal to
// vendor/ai/files.json's web/ entries AND index.html's modulepreload ∩
// vendor/ai (tests/modules.test.mjs's extended rule 8). Precached (unlike
// src/, which is network-first) because it's pinned, not live-edited.
const AI_MODULES = ["vendor/ai/web/index.js", "vendor/ai/web/sse.js", "vendor/ai/web/backends.js", "vendor/ai/web/store.js", "vendor/ai/web/ctx-cache.js", "vendor/ai/web/bridge-client.js", "vendor/ai/web/attach.js", "vendor/ai/web/client.js", "vendor/ai/web/reach.js", "vendor/ai/web/window.js", "vendor/ai/web/desk.js", "vendor/ai/web/ticks.js", "vendor/ai/web/forward.js", "vendor/ai/web/agents.js", "vendor/ai/web/cards.js"];
// AI_MODULES' entries are repeated here as literal strings rather than
// spread in, the same way APP_MODULES' entries above are: tests/pwa.test.mjs
// JSON.parses this array's own source text verbatim, which a spread
// (`...AI_MODULES`) isn't.
const PRECACHE = ["./", "index.html", "css/app.css", "help/help.html", "vendor/vexflow.js", "app.webmanifest",
                  "src/edition.js", "src/devtools.js", "src/main.js",
                  "vendor/ai/web/index.js", "vendor/ai/web/sse.js", "vendor/ai/web/backends.js", "vendor/ai/web/store.js", "vendor/ai/web/ctx-cache.js", "vendor/ai/web/bridge-client.js", "vendor/ai/web/attach.js", "vendor/ai/web/client.js", "vendor/ai/web/reach.js", "vendor/ai/web/window.js", "vendor/ai/web/desk.js", "vendor/ai/web/ticks.js", "vendor/ai/web/forward.js", "vendor/ai/web/agents.js", "vendor/ai/web/cards.js",
                  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "icons/mark.svg"];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(PRECACHE.map(async p => { // one missing file must not fail the install
      try { const r = await fetch(new Request(p, {cache: "reload"})); if (r.ok) await c.put(p, r); } catch (err) { /* offline install: filled on first online run */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("night-roll-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
    warmSongs(); // in the background — never gates activation
  })());
});

// Every song in the catalog is small (all albums together: ~1.2 MB of .mid +
// .rollnotes.json + album.json). Josh installed the app, went into airplane
// mode, and a song he had not opened yet just hung (2026-09-26): songs must
// be there before they are opened. Fetch what the catalog lists and keep what
// is not cached yet; the page asks for another pass on every online boot.
let warming = null;
function warmSongs() {
  if (warming) return warming;
  warming = (async () => {
    try {
      const c = await caches.open(CACHE);
      const r = await fetch(new Request("albums/manifest.json", {cache: "no-cache"}));
      if (!r.ok) return;
      const copy = r.clone(); // clone BEFORE reading: a consumed body cannot be cloned
      const manifest = await r.json();
      await c.put("albums/manifest.json", copy).catch(() => {});
      const paths = new Set();
      (function walk(v) { if (typeof v === "string") { if (/\.midi?$/i.test(v) && v.startsWith("albums/")) paths.add(v); } else if (v && typeof v === "object") Object.values(v).forEach(walk); })(manifest);
      const wanted = new Set();
      for (const mid of paths) {
        wanted.add(mid); wanted.add(mid.replace(/\.midi?$/i, ".rollnotes.json"));
        const dir = mid.slice(0, mid.lastIndexOf("/")); wanted.add(dir + "/album.json"); wanted.add(dir.slice(0, dir.lastIndexOf("/")) + "/album.json");
      }
      let n = 0;
      for (const rel of wanted) {
        const key = new URL(rel, self.registration.scope).href;
        if (await c.match(key)) continue;
        try { const f = await fetch(new Request(key, {cache: "no-cache"})); if (f.ok) { await c.put(key, f); n++; } } catch (err) { /* offline mid-warm: next pass */ }
      }
    } catch (err) { /* offline at install: the page asks again when online */ }
    finally { warming = null; }
  })();
  return warming;
}

const stripBust = url => { const u = new URL(url); u.searchParams.delete("t"); return u.href; };

async function networkFirst(req, {timeout, key, fallback, noStore, revalidate}) {
  const c = await caches.open(CACHE);
  try {
    const ctl = new AbortController();
    const timer = timeout ? setTimeout(() => ctl.abort(), timeout) : null;
    // revalidate: the browser's own HTTP cache must not answer for the page
    // itself — it did, and a reload showed the previous build (2026-09-26)
    const r = await (revalidate ? fetch(req.url, {cache: "no-cache", credentials: "same-origin", signal: ctl.signal}) : fetch(req, {signal: ctl.signal}));
    if (timer) clearTimeout(timer);
    if (r.ok && key && !noStore) c.put(key, r.clone()).catch(() => {}); // a full quota must not fail the response
    // a 5xx/404 from a flaky network must not beat a good cached copy — the
    // stylesheet once came back as an error page and the app opened unstyled (#1117)
    if (!r.ok && key) { const hit = await c.match(key); if (hit) return marked(hit); }
    return r;
  } catch (err) {
    const hit = (key && await c.match(key)) || (fallback ? await c.match(fallback) : null);
    if (hit) return marked(hit);
    throw err;
  }
}
// a cache answer in place of the network's says so: the app's newer-save
// check must not take an old .mid for the published one (data-safety B1)
function marked(hit) {
  try { const h = new Headers(hit.headers); h.set("X-NR-Fallback", "1"); return new Response(hit.body, {status: hit.status, statusText: hit.statusText, headers: h}); }
  catch (err) { return hit; }
}
async function cacheFirst(req, key) {
  const c = await caches.open(CACHE);
  const hit = await c.match(key);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(key, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  const rel = url.pathname.slice(scope.pathname.length);
  if (rel === "sw.js" || rel === "404.html") return;
  // quiz/, privacy.html and keyboard-shortcuts.html are their own pages, not the app: a navigation
  // to one of them must never take the branch below, whose c.put under the key
  // "index.html" would overwrite the cached APP SHELL with that page and the
  // app would open the quiz offline (docs/plans/2026-10-04-quiz.md, U3)
  if (rel === "privacy.html" || rel === "keyboard-shortcuts.html" || rel.startsWith("quiz/")) return;
  if (req.mode === "navigate") {
    // A path-form song link (…/albums/x/song) is served online by Pages'
    // 404.html, which redirects into the app as ?song=. Offline we must do
    // the same redirect ourselves: serving index.html AT that path would make
    // the app take the song's directory for its own (APP_BASE) and every
    // relative fetch would miss.
    const songForm = rel.startsWith("albums/") && !/\.[a-z0-9]+$/i.test(rel);
    e.respondWith((async () => {
      try { return await networkFirst(req, {timeout: NAV_TIMEOUT_MS, key: songForm ? null : "index.html", fallback: null, noStore: songForm, revalidate: true}); }
      catch (err) {
        if (songForm) { const q = new URLSearchParams(url.search); q.set("song", rel.replace(/\/+$/, "") + ".mid"); return Response.redirect(scope.href + "?" + q.toString() + url.hash, 302); }
        const c = await caches.open(CACHE);
        return (await c.match("index.html")) || (await c.match("./")) || Response.error();
      }
    })());
    return;
  }
  if (rel.startsWith("vendor/soundfonts/")) { e.respondWith(cacheFirst(req, stripBust(req.url))); return; }
  // vendor/libarchive/ (the .7z/.rar/.rsn unpacker, 1.1 MB): cached on first use, as the soundfonts are. Pinned by its
  // VERSION file: a new copy comes with a new SW_VERSION.
  if (rel.startsWith("vendor/libarchive/")) { e.respondWith(cacheFirst(req, rel)); return; }
  // vendor/ai/web/: cache-first, like vendor/vexflow.js — safe because AI_LIB
  // is part of CACHE's name, so a library sync always lands in a fresh cache
  // instead of serving a stale vendored file under the old one.
  if (rel.startsWith("vendor/ai/web/") || rel === "vendor/vexflow.js" || rel === "app.webmanifest" || rel.startsWith("icons/")) { e.respondWith(cacheFirst(req, rel)); return; }
  // src/ (docs/split-plan.md §4 step 0b): network-first like the page itself,
  // not cache-first like the other precached assets — Pages' max-age=600 on
  // index.html would otherwise let a browser serve a NEW index.html (which
  // always points at the same src/main.js URL) alongside STALE cached
  // modules from the previous deploy. revalidate bypasses the HTTP cache too
  // (the index.html navigation handler above hit the same bug once, 2026-09-26).
  // css/ (docs/split-plan.md §4 step 16) is the same case: index.html always
  // links the same css/app.css URL, so a stale cached sheet would style a new
  // page with the previous deploy's rules. help/ (docs/plans/2026-10-04-
  // help-out.md) likewise: the Help sheet's body is fetched by a fixed URL
  // and must describe THIS deploy's features.
  if (rel.startsWith("src/") || rel.startsWith("css/") || rel.startsWith("help/")) { e.respondWith(networkFirst(req, {timeout: NAV_TIMEOUT_MS, key: rel, revalidate: true})); return; }
  if (rel.startsWith("albums/")) { e.respondWith(networkFirst(req, {timeout: 0, key: stripBust(req.url)})); return; }
  // anything else same-origin (tools/nsf, docs): network, cache as a courtesy
  e.respondWith(networkFirst(req, {timeout: 0, key: stripBust(req.url)}));
});

self.addEventListener("message", e => {
  if (e.data === "skipWaiting") self.skipWaiting();
  if (e.data === "warm") warmSongs();
});
