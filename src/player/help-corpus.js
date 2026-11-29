// src/player/help-corpus.js (layer 4) — the Retro Player's help as data
// (docs/plans/2026-11-29-retro-player-ai-help.md). The single source is
// help/help.html: every `<dt data-player-help="ID" data-action="ACTION?">`
// and the `<dd>` after it is one entry {id, title, action, body}. The Help
// tab lists and searches them; the on-device model is handed only the ones
// that rank for the question (./help-prompt.js). Pure: no DOM, no state.

export function playerHelpText(html) { // tags out, the entities help.html uses decoded, whitespace folded
  return String(html || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
export function playerHelpParse(html) {
  const out = [];
  const re = /<dt\b([^>]*\bdata-player-help="([\w-]+)"[^>]*)>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g;
  for (const m of String(html || "").matchAll(re)) {
    const action = /\bdata-action="([\w-]+)"/.exec(m[1]);
    out.push({id: m[2], title: playerHelpText(m[3]), action: action ? action[1] : "", body: playerHelpText(m[4])});
  }
  return out;
}

// the ranker: a port of HelpExcerpt (the suite's native chat library, BridgeChat LocalModel.swift) over entries
export const PLAYER_HELP_STOP = ["the", "and", "what", "does", "how", "can", "you", "for", "with", "this", "that", "are", "was", "why",
  "when", "where", "which", "who", "has", "have", "not", "but", "its", "into", "from", "your", "his", "her", "use", "used", "using",
  "app", "mean", "means", "tell", "about", "please", "doing", "work", "works", "player", "retro"];
export function playerHelpKeywords(question) {
  const out = [];
  for (let w of String(question || "").toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 3 || PLAYER_HELP_STOP.includes(w)) continue;
    if (w.length > 4 && w.endsWith("s")) w = w.slice(0, -1);
    if (!out.includes(w)) out.push(w);
  }
  return out;
}
export function playerHelpScore(entry, keys) { // a hit in the title counts 5; hits in the body count up to 4 per word
  const title = entry.title.toLowerCase(), body = entry.body.toLowerCase();
  let score = 0;
  for (const k of keys) {
    if (title.includes(k)) score += 5;
    score += Math.min(body.split(k).length - 1, 4);
  }
  return score;
}
export function playerHelpEntryText(e) { return "## " + e.title + "\n" + e.body; }
// The best-matching entries, in page order, inside maxChars. No keyword hits: the overview alone.
// → {top: the best entry | null, picked: [entries], text}
export function playerHelpPick(entries, question, maxChars) {
  if (!entries || !entries.length || !(maxChars > 0)) return {top: null, picked: [], text: ""};
  const keys = playerHelpKeywords(question);
  const scored = entries.map((e, i) => ({i, score: playerHelpScore(e, keys)}));
  let ranked = scored.filter(s => s.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  if (!ranked.length) { const o = entries.findIndex(e => e.id === "overview"); ranked = [{i: Math.max(0, o), score: 0}]; }
  const chosen = [];
  let left = maxChars;
  for (const {i} of ranked) {
    const len = playerHelpEntryText(entries[i]).length + 2;
    if (len <= left) { chosen.push(i); left -= len; }
    else if (!chosen.length) { chosen.push(i); left = 0; }
  }
  const picked = chosen.slice().sort((a, b) => a - b).map(i => entries[i]);
  return {top: entries[ranked[0].i], picked, text: picked.map(playerHelpEntryText).join("\n\n").slice(0, maxChars)};
}
// the Help tab's search box: every word typed must be somewhere in the entry (no stop words: "the" is a fair search)
export function playerHelpSearch(entries, q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries || [];
  return (entries || []).filter(e => { const t = (e.title + " " + e.body).toLowerCase(); return words.every(w => t.includes(w)); });
}
