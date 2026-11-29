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
export function nowPlayingUpdate(info) { // {title, artist, album, playing, position, duration} — any field may be missing
  if (typeof navigator !== "undefined" && navigator.mediaSession) {
    try {
      if (typeof MediaMetadata !== "undefined") navigator.mediaSession.metadata = new MediaMetadata({title: info.title || "", artist: info.artist || "", album: info.album || "", artwork: NOW_PLAYING_ART});
      navigator.mediaSession.playbackState = info.playing ? "playing" : "paused";
      if (navigator.mediaSession.setPositionState && Number.isFinite(info.duration) && info.duration > 0)
        navigator.mediaSession.setPositionState({duration: info.duration, position: Math.max(0, Math.min(info.duration, info.position || 0)), playbackRate: 1});
    } catch (err) { /* a browser without the API's optional parts */ }
  }
  if (nowPlayingNative()) nativeCall("NowPlaying", "update", info).catch(() => { /* an older shell without the plugin */ });
}
export function nowPlayingHandlers(h) { // h: {play, pause, toggle, next, prev, stop} — each optional
  if (typeof navigator !== "undefined" && navigator.mediaSession && navigator.mediaSession.setActionHandler) {
    const map = {play: "play", pause: "pause", previoustrack: "prev", nexttrack: "next", stop: "stop"};
    for (const [action, name] of Object.entries(map)) { try { navigator.mediaSession.setActionHandler(action, () => { if (h[name]) h[name](); }); } catch (err) { /* unsupported action */ } }
  }
  if (typeof window !== "undefined" && window.addEventListener)
    window.addEventListener("nr-remote-command", e => { const name = e && e.detail && e.detail.name; if (REMOTE_COMMANDS.includes(name) && h[name]) h[name](); });
}
