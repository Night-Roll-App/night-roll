// src/player/help-model.js (layer 4) — the road to the model built into the
// device (docs/plans/2026-11-29-retro-player-ai-help.md): the shell's
// HelpModel plugin (Foundation Models, iOS 26+; AppDelegate.swift in the
// player shell). `status` says whether it can answer and why not; `ask`
// resolves with the whole answer and, while it writes, sends the WHOLE text
// so far as a `nr-help-snapshot` window event {id, text}; a new ask or
// `cancel` stops the one in flight. No network, no account: outside the
// shell (a browser, the other editions, an older shell, ?helpai=off) there
// is no model and the Help tab is search only. Both guards run here, on
// every snapshot (./help-prompt.js playerHelpGuard).
import { S } from "../state.js";
import { nativeCall } from "../platform/native.js";
import { nowPlayingNative } from "./nowplaying.js";
import { playerHelpGuard, PLAYER_HELP_BUDGET } from "./help-prompt.js";

export function playerHelpKilled() { // ?helpai=off: the Help tab without the model
  try { return typeof location !== "undefined" && /[?&]helpai=off\b/.test(location.search || ""); } catch (err) { return false; }
}
export async function playerHelpStatus() { // {available, reason: ok|os|device|off|notReady|locale|none}
  if (playerHelpKilled() || !nowPlayingNative()) return {available: false, reason: "none"};
  try {
    const r = await nativeCall("HelpModel", "status", {});
    return {available: !!(r && r.available), reason: r && r.reason || "none"};
  } catch (err) { return {available: false, reason: "none"}; } // an older shell without the plugin
}
// One ask at a time. onText(text) gets every guarded snapshot. Resolves {text, stopped: "" | "link" | "loop"};
// rejects with an Error whose .code is the plugin's (unavailable|tooLong|declined|locale|busy|cancelled|failed).
export function playerHelpAsk(instructions, prompt, onText) {
  const h = S.player.help;
  playerHelpCancel();
  const id = "h" + (++h.seq);
  return new Promise((resolve, reject) => {
    const live = h.live = {id, done: false,
      finish(r) { if (live.done) return; live.done = true; if (h.live === live) h.live = null; resolve(r); },
      fail(code) { if (live.done) return; live.done = true; if (h.live === live) h.live = null; const e = new Error(code); e.code = code; reject(e); },
      snapshot(text) {
        if (live.done) return;
        const g = playerHelpGuard(text);
        if (onText) onText(g.text);
        if (g.stopped) { live.finish(g); nativeCall("HelpModel", "cancel", {}).catch(() => { /* already over */ }); }
      }};
    nativeCall("HelpModel", "ask", {id, instructions, prompt, temperature: PLAYER_HELP_BUDGET.temperature, maxTokens: PLAYER_HELP_BUDGET.maxTokens})
      .then(r => { const g = playerHelpGuard(r && r.text || ""); if (onText && !live.done) onText(g.text); live.finish(g); },
            err => live.fail(playerHelpErrorCode(err)));
  });
}
export const PLAYER_HELP_CODES = ["unavailable", "tooLong", "declined", "locale", "busy", "cancelled", "failed"];
export function playerHelpErrorCode(err) {
  const c = err && (PLAYER_HELP_CODES.includes(err.code) ? err.code : err.message);
  return PLAYER_HELP_CODES.includes(c) ? c : "failed";
}
export function playerHelpCancel() { // the ask in flight, if any: its promise rejects "cancelled" and the shell stops generating
  const live = S.player.help.live;
  if (!live) return;
  live.fail("cancelled");
  nativeCall("HelpModel", "cancel", {}).catch(() => { /* already over */ });
}
// the plugin's snapshots, and the lock button: an answer is never written with the screen off
export function initPlayerHelpModel() {
  if (typeof window === "undefined" || !window.addEventListener) return;
  window.addEventListener("nr-help-snapshot", e => { // Capacitor copies the payload onto the event itself
    const d = e && (e.detail || e), live = S.player.help.live;
    if (live && d && d.id === live.id && typeof d.text === "string") live.snapshot(d.text);
  });
  if (typeof document !== "undefined" && document.addEventListener)
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") playerHelpCancel(); });
}
