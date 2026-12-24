// src/player/rating.js (layer 4) — the Retro Player's good moment for the App Store's rating prompt (to-do #2655).
// The shell decides (retro-player player/ios/App/App/RatingAsk.swift: days of use, one prompt a version, 120 days
// apart) and shows Apple's own prompt; this page only knows two things the shell cannot:
//   moment   an album or a playlist played to its end while the app was on screen (session/album.js counts S.rating.ended)
//   still    afterwards he touched the screen, then left it alone for RATING_STILL_MS, with no music and nothing on top
//   trouble  a song in the list would not open (S.rating.failed): not now
// No button, nothing drawn, nothing sent anywhere. A browser, Android and an older shell have no Rating plugin: inert.
import { S } from "../state.js";
import { nativeCall } from "../platform/native.js";
import { nowPlayingNative } from "./nowplaying.js";

export const RATING_STILL_MS = 3000;
export const RATING_KEEP_MS = 5 * 60000; // a good moment older than this is over

// one look, twice a second: look = {now, visible, playing, covered} → "moment" | "still" | "trouble" | ""
export function ratingStep(r, look) {
  if (r.failed !== r.failedSeen) { r.failedSeen = r.failed; r.endedSeen = r.ended; r.at = 0; return "trouble"; }
  if (r.ended !== r.endedSeen) {
    r.endedSeen = r.ended;
    r.at = look.visible ? look.now : 0;
    return look.visible ? "moment" : "";
  }
  if (r.at && (!look.visible || look.now - r.at > RATING_KEEP_MS)) r.at = 0;
  if (!r.at || r.touched <= r.at || r.down || look.now - Math.max(r.touched, r.moved) < RATING_STILL_MS) return "";
  if (look.playing || look.covered) return "";
  r.at = 0; // one chance a moment
  return "still";
}
export function ratingCovered() { // a list, a question, an import or the keyboard over the page (the Library itself is a page)
  if (S.impQueue && !S.impQueue.done || document.querySelector(".overlay.on:not(#playersheet)")) return true;
  const pop = document.getElementById("playerspeedpop"), el = document.activeElement;
  return !!(pop && !pop.hidden || el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(range|checkbox|radio|button)$/.test(el.type));
}
export function ratingTick(playing) { // the Player's 500 ms tick
  if (!nowPlayingNative()) return;
  const does = ratingStep(S.rating, {now: Date.now(), visible: !document.hidden, playing, covered: S.rating.at > 0 && ratingCovered()});
  if (does) nativeCall("Rating", does).catch(() => { /* Android, or a shell without the plugin */ });
}
export function initRating1() {
  if (!nowPlayingNative()) return;
  const r = S.rating, on = (name, f) => document.addEventListener(name, f, {capture: true, passive: true});
  on("pointerdown", () => { r.touched = Date.now(); r.down = true; });
  for (const up of ["pointerup", "pointercancel"]) on(up, () => { r.moved = Date.now(); r.down = false; });
  for (const move of ["pointermove", "scroll", "touchend"]) on(move, () => { r.moved = Date.now(); }); // a list still gliding is not still
  on("touchend", e => { if (!e.touches || !e.touches.length) r.down = false; }); // a scroll takes the pointer away
  on("keydown", () => { r.touched = Date.now(); });
}
