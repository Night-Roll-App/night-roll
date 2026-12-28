// src/session/boot.js (layer 4) — docs/split-phase2-plan.md step 12/§4: the
// app's boot. boot() (the old top-level boot IIFE, last thing main.js
// calls) and the few first-launch helpers only it reads. Song-lifecycle
// orchestration proper lives in session/song.js; this file is the one
// place that decides WHICH song a fresh launch opens.
import { volumeLogRead } from "../audio/volume-log.js";
import { songPathFromURL } from "../platform/base.js";
import { setDocTitle } from "../platform/base.js";
import { titleCaseSlug } from "../model/catalog.js";
import { restoreFolder } from "../platform/folder.js";
import { renderFolderUI } from "../ui/sheets.js";
import { initCatalog } from "../model/catalog.js";
import { cfg, storageReport, storageReportLine } from "../platform/storage.js";
import { debugLogOn } from "../model/jobs.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { S } from "../state.js";
import { folderOnly } from "../platform/folder.js";
import { armAlbumLink } from "./album.js";
import { albumParamFromURL } from "../platform/base.js";
import { eraFromURL } from "../model/eras.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { reflectSongURL } from "./song.js";
import { loadSong } from "./song.js";
import { nativeOpenHook } from "../import/hub.js";
import { PLAYER } from "../edition.js";
import { kvOpen, kvProgressLine, kvState } from "../platform/songstore.js";
import { playerLaunchMeasure } from "../player/player.js";
import { logDebugImpl as logDebug } from "../ui/chrome.js";
import { songLS } from "../platform/songstore.js";
// The first song a fresh device sees. Overworld on the web; the app edition
// ships only the starter albums (FF1 rips are not ours to sell), so a
// hardcoded path would fail there (Josh, 2026-09-27: "Couldn't open
// Overworld. Load failed" on the packaged shell's first launch).
// The Retro Player opens on Moonlight Sonata (Josh, 2026-11-29); the catalog
// sorts starters by title, so all[0] would be Für Elise — the DAW editions keep that.
export const PLAYER_HOME = "albums/starters/moonlight-sonata-1.mid";
export function homeSong(all, player = PLAYER) {
  const ow = "albums/nes/final-fantasy-i/songs/overworld.mid";
  if (player && all.includes(PLAYER_HOME)) return PLAYER_HOME;
  return all.includes(ow) ? ow : (all[0] || ow);
}

export function initBoot1() {
  try {
    const q = typeof location !== "undefined" && songPathFromURL(location.href);
    if (q) setDocTitle(titleCaseSlug(q.split("/").pop().replace(/\.midi?$/i, "")));
  } catch (e) {}
}

export function boot() {
  (async function boot() {
    // boot watchdog (docs/split-plan.md §4 step 0b): the inline classic
    // script in index.html's <head> arms a 10s failsafe before any module
    // runs, for a module 404/syntax error that would otherwise leave a blank
    // screen. Reaching here proves the module graph loaded and boot() is
    // running, so the dangerous window has passed — clear it now, not at the
    // end of boot(), so a slow catalog fetch can never trip a false alarm.
    if (typeof window !== "undefined" && window.__nrBoot) { clearTimeout(window.__nrBoot); window.__nrBoot = null; }
    // the Debug app's storage.log and a support check read this (AppDelegate.swift StorageLog, plan §7.6)
    // localStorage is scanned once a launch for it (the store's part is fresh each call)
    if (PLAYER && typeof window !== "undefined") {
      window.nrVolumeLog = volumeLogRead; // Retro Dev's volume.log (audio/volume-log.js): on from the first read
      let raw = null;
      window.nrStorageLine = () => {
        if (S.bootMarks.song != null && S.bootMarks.libraryMs == null) playerLaunchMeasure();
        const r = storageReport(raw); raw = r.raw;
        return storageReportLine(r) + " | " + launchLine();
      };
    }
    // the Player's song list is in memory before anything reads it (the first launch after the update moves it here,
    // a few seconds once); every other edition: off, and boot goes on in the same turn as before the store existed
    if (kvState().mode === "opening") await kvOpen({progress: kvProgressLine});
    await restoreFolder(); // where data lives decides what the catalog holds
    renderFolderUI();
    try { await initCatalog(); S.bootMarks.catalog = performance.now(); }
    catch (e) {
      const b = cfg().songsBase || "(this site)";
      setInfo("catalog failed to load from " + b + " — check File → Settings, or serve over http: " + e.message);
      return;
    }
    const all = Object.values(S.CATALOG).flat().map(([, p]) => p);
    const qsong = typeof location !== "undefined" ? songPathFromURL(location.href) : null; // shared link wins — ?song= (old) or the path form
    const last = localStorage.getItem("ff1roll-lastsong");
    // drafts aren't in the manifest but are perfectly loadable (draft-wins path)
    // …and on a read-only old copy (the Player's store failed to open) an imported song missing from it is not gone:
    // it is tried, and a song that cannot open falls back below as any dead link does
    // …and a Discover song (player/discover.js) is in its own catalogue, not the manifest. Night Roll opens one only by a
    // link, and only when its licence allows changes (loadSong)
    const loadable = p => all.includes(p) || /^albums\/discover\//.test(p || "") || (p && songLS.getItem("ff1roll-draft-" + p)) || (p && !songLS.absentIsGone() && /^albums\//.test(p));
    if (folderOnly() && !qsong && !loadable(last)) { // his list, not Overworld: first of his songs, or a fresh one
      if (all.length) S.currentPath = all[0];
      else {
        setInfo("your folder has no songs yet — name one below and it lands there");
        document.getElementById("filenewform").style.display = "";
        document.getElementById("filesheet").classList.add("on");
        return;
      }
    } else S.currentPath = qsong ? qsong
      : loadable(last) ? last : homeSong(all);
    // album links (2026-09-29): a shared link can arm an album too (armAlbumLink)
    // …and a relaunch re-arms the run that was going (Josh #205/#206): only when
    // no link chose a song, and only if the last song is still in that album
    let lastAlbum = null;
    try { lastAlbum = localStorage.getItem("ff1roll-lastalbum") || null; } catch (err) { /* private mode */ }
    armAlbumLink(typeof location !== "undefined" ? albumParamFromURL(location.href) : null, S.currentPath);
    if (!S.albumRun && !qsong && lastAlbum && S.currentPath === last) armAlbumLink(lastAlbum, S.currentPath);
    updateSongBtn();
    { const e = qsong ? eraFromURL(location.href) : null; S.linkEra = e ? {path: S.currentPath, era: e} : null; } // ?v=8-bit: the version to open with
    reflectSongURL(S.currentPath); // the address bar is the share link from the first frame: path form, never ?song=
    // a dead link (moved/renamed song in ?song= or a stale last-song) must not
    // strand you on a blank page: warn, then fall back to something that exists
    const bootFallback = (why, tail = " (the song may have moved: use Open…)") => {
      const fb = loadable(last) && last !== S.currentPath ? last : homeSong(all);
      setInfo("⚠ " + why + " — opening " + fb.split("/").pop() + " instead" + tail);
      S.currentPath = fb;
      updateSongBtn();
      reflectSongURL(fb);
      return loadSong(fb);
    };
    const first = (qsong && !loadable(S.currentPath))
      ? bootFallback("that link's song isn't in the catalog: " + S.currentPath)
          .catch(e => setInfo("load failed — open via a web server (GitHub Pages): " + e.message))
      : loadSong(S.currentPath).then(ok => ok === false && !PLAYER && /^albums\/discover\//.test(S.currentPath) ? bootFallback(String(S.infoFull || "").replace(/\.$/, ""), "") : ok).catch(e => {
          if (/fetch failed/.test(e.message)) return bootFallback("couldn't load " + S.currentPath).catch(() => setInfo("load failed: " + e.message));
          setInfo("load failed — open via a web server (GitHub Pages): " + e.message);
        });
    first.finally(() => {
      S.bootMarks.song = performance.now();
      nativeOpenHook(); // a file handed to the iPad app at launch opens over the first song, not under it
      // measured after the first song, so the measure itself never delays it — and only with the debug log on (a whole
      // Library build); window.nrStorageLine measures on its first call otherwise
      if (PLAYER) { if (debugLogOn()) playerLaunchMeasure(); logDebug(launchLine()); }
    });
  })();
}
// One debug line a launch (docs/plans/2026-12-03-retro-stub-store.md §7.3): ms since the page started. "library" is when
// the first full Library list (playerGames — the work a Library tap does) was built, and how long that build took.
export function launchLine(m = S.bootMarks) {
  const ms = x => x == null ? "—" : Math.round(x) + " ms";
  return "launch: store ready " + ms(m.store) + ", catalog " + ms(m.catalog) + ", first song open " + ms(m.song) +
    ", library " + (m.songs == null ? "—" : m.songs.toLocaleString("en-US") + " songs") + " listed " + ms(m.library) + " (build " + ms(m.libraryMs) + ")";
}
