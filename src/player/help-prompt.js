// src/player/help-prompt.js (layer 4) — every word the Retro Player's
// on-device help says or is told (docs/plans/2026-11-29-retro-player-ai-help.md):
// the instructions, the character budgets, the two deterministic guards (a
// question about where to get files never reaches the model; an answer that
// grows a link is replaced), the repeat cutoff, and the lines shown when the
// device cannot answer. Pure, so the vm suite owns the wording.
import { playerHelpPick } from "./help-corpus.js";

// characters, about 3 per token: the on-device window is 4096 tokens for the input and the answer together
export const PLAYER_HELP_BUDGET = {total: 6500, help: 3000, state: 300, history: 1200, turn: 400, question: 600, maxTokens: 400, temperature: 0.4};
export const PLAYER_HELP_UNSURE = "I'm not sure — that isn't in the player's help.";
export const PLAYER_HELP_INSTRUCTIONS =
  "You are the help assistant inside Night Roll Retro Player, a music player for game-music files and MIDI. " +
  "Answer only from the HELP and CURRENT STATE text below. If they do not cover the question, say exactly: " + PLAYER_HELP_UNSURE + " " +
  "Never invent a button, a screen, a setting or a file format. " +
  "Never name or suggest a place to get music or game files, and never explain how to copy files the user does not own. " +
  "Never write a link or a web address. " +
  "You cannot change anything in the player; you only explain. " +
  "Answer in 2 to 4 short sentences in plain words.";

export const PLAYER_HELP_SOURCE_ANSWER = "I can't help with finding music or game files. The player plays files you already have: in the Library, tap ＋ Import files… to add them.";
export const PLAYER_HELP_LOOP_NOTICE = " (Stopped: the answer started repeating.)";
export const PLAYER_HELP_PLACEHOLDER = "Ask about the player…";
export const PLAYER_HELP_FOOTNOTE = "Answers come from the AI built into this device, from the player's Help. Nothing leaves your iPhone or iPad.";
// why the Ask field is not there (the plugin's `status` reason); any other reason (a browser, an older shell, ?helpai=off): search only, no line
export const PLAYER_HELP_UNAVAILABLE = {
  off: "Turn on Apple Intelligence in Settings to ask questions here.",
  device: "This device can't run the built-in AI — search Help below.",
  os: "Asking needs iOS 26 or later — search Help below.",
  notReady: "The built-in AI is still getting ready — try again later.",
  locale: "The built-in AI doesn't support your language yet.",
};
// what an ask that failed says (the plugin rejects with one of these codes)
export const PLAYER_HELP_FAILED = {
  tooLong: "That was too long for the built-in AI. Try a shorter question.",
  declined: "The built-in AI declined that question — search Help below.",
  locale: PLAYER_HELP_UNAVAILABLE.locale,
  busy: "The built-in AI is busy — try again in a moment.",
  cancelled: "Stopped.",
  failed: "The built-in AI could not answer — search Help below.",
};
export function playerHelpFailedLine(code) { return PLAYER_HELP_FAILED[code] || PLAYER_HELP_UNAVAILABLE[code] || PLAYER_HELP_FAILED.failed; }

export function playerHelpClip(s, n) {
  const t = String(s || "").trim();
  return t.length > n ? t.slice(0, n) : t;
}
// the newest turns that fit, each cut to the turn cap, oldest first
export function playerHelpHistoryText(turns) {
  const B = PLAYER_HELP_BUDGET, lines = [];
  let size = 0;
  for (let i = (turns || []).length - 1; i >= 0; i--) {
    const l = (turns[i].user ? "User: " : "Assistant: ") + playerHelpClip(String(turns[i].text || "").replace(/\s+/g, " "), B.turn);
    if (size + l.length > B.history) break;
    lines.unshift(l); size += l.length + 1;
  }
  return lines.join("\n");
}
// → {instructions, prompt, top} — top is the best-ranked help entry (its chip and "From Help" line go under the answer)
export function playerHelpBuild(entries, question, history, state) {
  const B = PLAYER_HELP_BUDGET;
  const q = playerHelpClip(question, B.question), st = playerHelpClip(state, B.state), past = playerHelpHistoryText(history);
  let prompt = "";
  if (past) prompt += "Earlier in this chat:\n" + past + "\n\n";
  prompt += "Question: " + q;
  const fixed = PLAYER_HELP_INSTRUCTIONS.length + "\n\nHELP:\n".length + "\n\nCURRENT STATE:\n".length;
  const pick = playerHelpPick(entries, q, Math.max(0, Math.min(B.help, B.total - fixed - st.length - prompt.length)));
  let instructions = PLAYER_HELP_INSTRUCTIONS;
  if (pick.text) instructions += "\n\nHELP:\n" + pick.text;
  if (st) instructions += "\n\nCURRENT STATE:\n" + st;
  return {instructions, prompt, top: pick.top};
}

// ---- guards
// before the model: a question about where to get files gets the fixed answer (importing a file the user made is not one)
export function playerHelpSourceBlocked(question) {
  const q = String(question || "").toLowerCase();
  return /\b(torrents?|pirat\w*|piracy|roms?)\b/.test(q) ||
    /\bwhere\s+(can|do)\s+i\s+(get|find|download)\b.*\b(music|songs?|soundtracks?|files?|games?|rips?|nsfe?|gbs|spc|vg[mz]|psf2?|usf|midi?)\b/.test(q);
}
// after the model, on the WHOLE answer so far: a link or a web address. File names (.nsf, .m3u, .zip) are not one.
export function playerHelpHasLink(text) {
  return /https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|net|org|io|info|app|gg|tv|cc|ru|xyz|site|dev|fm|uk|jp)\b/i.test(String(text || ""));
}
// where a run of repeated lines begins to repeat (the on-device model's failure mode): the end of the first of 4 or
// more near-identical lines, or -1. A port of LocalStream.loopCutoff (the suite's native chat library, BridgeChat LocalModel.swift);
// sentences count as lines too, since a short answer rarely has line breaks.
export function playerHelpLoopCutoff(text) {
  text = String(text || "");
  const lines = [];
  const re = /[^\n.!?]+[.!?]*/g;
  for (let m; (m = re.exec(text));) {
    const words = m[0].toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (words.length) lines.push({end: m.index + m[0].length, words});
  }
  const near = (a, b) => {
    const shorter = Math.min(a.length, b.length);
    if (shorter < 6) return false;
    let n = 0;
    while (n < shorter && a[n] === b[n]) n++;
    return n >= 5 && n >= 0.7 * shorter;
  };
  for (let i = 0; i < lines.length; i++) {
    let dups = 0;
    for (let k = i; k < lines.length; k++) if (near(lines[i].words, lines[k].words)) dups++;
    if (dups >= 4) return lines[i].end;
  }
  return -1;
}
// one snapshot of the answer through both guards → {text, stopped: "" | "link" | "loop"}
export function playerHelpGuard(text) {
  if (playerHelpHasLink(text)) return {text: PLAYER_HELP_SOURCE_ANSWER, stopped: "link"};
  const cut = playerHelpLoopCutoff(text);
  if (cut >= 0) return {text: text.slice(0, cut) + PLAYER_HELP_LOOP_NOTICE, stopped: "loop"};
  return {text: String(text || ""), stopped: ""};
}
