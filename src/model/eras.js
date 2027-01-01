// A song in two versions, 8-bit and 16-bit (nr docs/plans/2026-12-26-song-eras.md): each track says in one word on its
// track: line which version it belongs to (era=8-bit), and first=1 on the 8-bit ones says that the song started as that
// one. The iPad app writes them (Eras.swift, the same rules); here they are read, kept, and one version is heard and shown
// at a time. A song whose tracks do not say both words has one version, and nothing here changes it.
import { S } from "../state.js";

const ERA_LOW = "8-bit", ERA_HIGH = "16-bit";
export function eraWord(v) { return v === ERA_LOW || v === ERA_HIGH ? v : null; }
// what a link says: ?v=8-bit, and the ways somebody types it by hand. Anything else = nothing said
export function eraFromURL(href) {
  try {
    const m = /^(8|16)[\s-]?(?:bit)?$/i.exec(new URL(href).searchParams.get("v") || "");
    return m ? m[1] + "-bit" : null;
  } catch (e) { return null; }
}
function erasSaid() { // which of the two words the song's own tracks say
  let low = false, high = false;
  for (const tr of S.song ? S.song.tracks : []) { if (tr.era === ERA_LOW) low = true; else if (tr.era === ERA_HIGH) high = true; }
  return {low, high};
}
export function hasEras() { const e = erasSaid(); return e.low && e.high; }
// a track without a word belongs to the 16-bit version; in a song that says 8-bit and nothing else, to that one
export function trackEra(ti) {
  const own = S.song && S.song.tracks[ti] && S.song.tracks[ti].era;
  if (own) return own;
  const e = erasSaid();
  return e.low && !e.high ? ERA_LOW : ERA_HIGH;
}
// an old console had no reverb and no tone control: beside a 16-bit version the 8-bit tracks play without. What is set stays
// in the song, and a song with one version plays it, whatever that one is called (the app's SongPlan.hasNoEffects)
export function hasNoEffects(ti) { return hasEras() && trackEra(ti) === ERA_LOW; }
export function startedEra() { return S.song && S.song.tracks.some(tr => tr.era === ERA_LOW && tr.eraFirst) ? ERA_LOW : ERA_HIGH; }
// the version that is on, or null in a song that has one: the switch, else the link that opened this song, else the one the song started as
export function heardEra() {
  if (!hasEras()) return null;
  return S.era || (S.linkEra && S.linkEra.path === S.songKey ? S.linkEra.era : null) || startedEra();
}
export function trackInEra(ti) { const e = heardEra(); return !e || trackEra(ti) === e; }
// the word a new track gets: the version that is on; in a one-version song that says which it is, that one; else none
export function newTrackEra() {
  const e = erasSaid();
  return e.low && e.high ? heardEra() : e.low ? ERA_LOW : e.high ? ERA_HIGH : null;
}
// the small addition to this song's address: only for a version other than the one the plain address opens
export function eraForAddress(path) {
  if (S.linkEra && S.linkEra.path === path) return S.linkEra.era; // its tracks may not be read yet
  return path === S.songKey && S.era && hasEras() && S.era !== startedEra() ? S.era : null;
}
