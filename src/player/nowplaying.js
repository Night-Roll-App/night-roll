// src/player/nowplaying.js (layer 4) — the lock screen / Control Center /
// headphone buttons for the Retro Player (docs/plans/2026-11-28-retro-player.md).
// Two roads to the same place: a browser gets navigator.mediaSession (title,
// game, play/pause/next/prev handlers); the Capacitor shell gets the
// NowPlaying native plugin (MPNowPlayingInfoCenter + MPRemoteCommandCenter —
// Web Audio alone never makes a WKWebView the system's "now playing" app),
// which sends every remote command back as a `nr-remote-command` window
// event {detail: {name}}. Both take a length and a position (the lock screen's
// progress bar; the system counts forward from each report by itself — the
// player re-reports on a wrap or a seek, player.js playerNowDrifted). Nothing
// here touches the transport: the player hands in the handlers it wants run.
import { nativeCall } from "../platform/native.js";

export const REMOTE_COMMANDS = ["play", "pause", "toggle", "next", "prev", "stop"];
export function nowPlayingNative() { // the shell, not a browser
  try { const C = typeof window !== "undefined" && window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); } catch (err) { return false; }
}
// The lock screen shows WebKit's media session even in the shell (without its metadata it reads "localhost",
// and the plugin's own artwork never shows — Josh, iPhone), so the picture rides here: the packaged player
// ships its own icon as icons/icon-512.png
export const NOW_PLAYING_ART = [{src: "icons/icon-512.png", sizes: "512x512", type: "image/png"}];
// The game's own cover when it has one (art: {src (a data: URL), w, h, type}, to-do #408), the app's icon otherwise
export function nowPlayingArtwork(art) {
  return art && art.src ? [{src: art.src, sizes: (art.w || 512) + "x" + (art.h || 512), type: art.type || "image/jpeg"}] : NOW_PLAYING_ART;
}
export function nowPlayingUpdate(info) { // {title, artist, album, art, playing, position, duration} — any field may be missing
  if (typeof navigator !== "undefined" && navigator.mediaSession) {
    try {
      const artwork = nowPlayingArtwork(info.art), m = navigator.mediaSession.metadata;
      const same = m && m.title === (info.title || "") && m.artist === (info.artist || "") && m.album === (info.album || "") && m.artwork && m.artwork[0] && String(m.artwork[0].src).endsWith(artwork[0].src); // the browser keeps the icon's path made whole
      // set only when something on it changed: a new one makes the lock screen load the picture again (it flickers)
      if (!same && typeof MediaMetadata !== "undefined") navigator.mediaSession.metadata = new MediaMetadata({title: info.title || "", artist: info.artist || "", album: info.album || "", artwork});
      navigator.mediaSession.playbackState = info.playing ? "playing" : "paused";
      if (navigator.mediaSession.setPositionState && Number.isFinite(info.duration) && info.duration > 0)
        navigator.mediaSession.setPositionState({duration: info.duration, position: Math.max(0, Math.min(info.duration, info.position || 0)), playbackRate: 1});
    } catch (err) { /* a browser without the API's optional parts */ }
  }
  if (nowPlayingNative()) nativeCall("NowPlaying", "update", (({art, ...rest}) => rest)(info)).catch(() => { /* an older shell without the plugin */ });
}
// Capacitor's triggerJSEvent copies the payload onto the event itself (e.name), as nr-incoming and
// nr-help-snapshot read it; reading e.detail.name left every lock-screen, Control Center, car and
// headphone button dead in the shell (Josh #1632, in his car). detail is still read for a CustomEvent.
export function nowPlayingCommandName(e) {
  if (!e) return "";
  return typeof e.name === "string" ? e.name : (e.detail && typeof e.detail.name === "string" ? e.detail.name : "");
}
export function nowPlayingHandlers(h) { // h: {play, pause, toggle, next, prev, stop} — each optional
  if (typeof navigator !== "undefined" && navigator.mediaSession && navigator.mediaSession.setActionHandler) {
    const map = {play: "play", pause: "pause", previoustrack: "prev", nexttrack: "next", stop: "stop"};
    for (const [action, name] of Object.entries(map)) { try { navigator.mediaSession.setActionHandler(action, () => { if (h[name]) h[name](); }); } catch (err) { /* unsupported action */ } }
  }
  if (typeof window !== "undefined" && window.addEventListener)
    window.addEventListener("nr-remote-command", e => { const name = nowPlayingCommandName(e); if (REMOTE_COMMANDS.includes(name) && h[name]) h[name](); });
}
// The output's latency as the shell measures it (AVAudioSession outputLatency + ioBufferDuration: 150–300 ms on
// Bluetooth, Josh #1921). WKWebView's AudioContext has no outputLatency, so the playhead ran that far ahead of the
// ear. Asked once at boot (NowPlaying.latency → {sec}) and told again on every route change as the window event
// `nr-output-latency` {sec}; set(sec) stores it (transport.js outputLatencySec reads it every frame). A shell without
// the method or the event leaves it at 0.
export function nowPlayingLatencyValue(e) {
  const v = e && (typeof e.sec === "number" ? e.sec : e.detail && e.detail.sec);
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 2 ? v : null;
}
export function nowPlayingLatencyWatch(set) {
  if (typeof window === "undefined" || !window.addEventListener) return;
  window.addEventListener("nr-output-latency", e => { const v = nowPlayingLatencyValue(e); if (v !== null) set(v); });
  if (nowPlayingNative()) nativeCall("NowPlaying", "latency", {}).then(r => { const v = nowPlayingLatencyValue(r); if (v !== null) set(v); }).catch(() => { /* an older shell (Retro 1.1 build 8 and before) */ });
}
// CarPlay (app-player CarPlaySceneDelegate.swift, off until Apple grants the entitlement): the car's list asks the
// page for the library and starts a track the way a tap in the Library does. h: {games: () => playerGames(),
// play: (id, index) => bool, lists: () => [{id, title, songs: [titles]}]}. play's id is a game's, or "fav" / "list:<id>"
// for Favorites and a playlist (retro-player#14); nrCarPlayLists lists those, Favorites first (the shell showing them is
// native work still to do)
export function nowPlayingCarPlayHooks(h) {
  if (typeof window === "undefined") return;
  window.nrCarPlayLibrary = () => JSON.stringify(h.games().map(g => ({id: g.id, title: g.title, system: g.system || null, songs: g.songs.map(([t]) => t)})));
  window.nrCarPlayPlay = (id, index) => !!h.play(id, index);
  if (h.lists) window.nrCarPlayLists = () => JSON.stringify(h.lists());
}
