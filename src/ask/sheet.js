import { S } from "../state.js";
import { connectAskRow } from "./connect.js";
import { connectActive } from "./connect.js";
import { connectSaved } from "./connect.js";
import { songTitleOfImpl as songTitleOf } from "./context.js";
import { baseName } from "../model/rollnotes.js";
import { ASK_TERMINAL_KEY } from "./bridge.js";
import { ASK_GENERAL_KEY } from "./bridge.js";
import { askComposing } from "./bridge.js";
import { askSpan } from "./context.js";
import { askSpanLabel } from "./context.js";
import { cfg } from "../platform/storage.js";
import { AI_BROWSER_MODELS } from "./backend.js";
import { micStop } from "../ui/chrome.js";
import { appMode } from "../platform/mode.js";
import { askMsgMode } from "./context.js";
import { askLogPath } from "./bridge.js";
import { folderActive } from "../platform/folder.js";
import { folderRead } from "../platform/folder.js";
import { isComposition } from "../model/provenance.js";
import { songsURL } from "../platform/storage.js";
import { analysisURL } from "../platform/storage.js";
import { closeFileMenus } from "../ui/chrome.js";
import { wmInnerHeight } from "../ui/wm.js";
import { closeDropUp } from "../ui/chrome.js";
import { askShotTake } from "./shots.js";
import { askShotClearAll } from "./shots.js";
import { askPickFiles } from "./shots.js";
import { askBtnTap } from "./host.js";
import { askForwardChips } from "./forward.js";
import { askHistoryBlock } from "./history.js";
import { askRender } from "../hooks.js";
import { askSessionRefresh } from "./bridge.js";
import { askStatusToggle } from "./bridge.js";
import { openAsk } from "./host.js";
import { openSettingsSheet } from "../ui/sheets.js";
import { askUnsavedCount } from "./bridge.js";
import { askSentReset } from "./context.js";
import { updateSongBtnImpl as updateSongBtn } from "../ui/chrome.js";
import { askSessionName } from "./bridge.js";
import { askHost } from "./host.js";
import { aiDraftKey } from "../../vendor/ai/web/store.js";
import { aiDeskGet } from "../../vendor/ai/web/desk.js";
import { aiStripContext, aiStoreGet } from "../../vendor/ai/web/store.js";
import { aiDraftRead } from "../../vendor/ai/web/store.js";
import { aiSessionDelete } from "../../vendor/ai/web/bridge-client.js";
import { setControl } from "../ui/controls.js";
import { aiClock, aiGrow, aiScrollEnd, aiFocusIfKeyboard, aiDraftSaveNow, aiDraftSaveSoon, aiDraftLoad, aiDraftDrop, aiFillBubble, aiBubble, aiShowThinking, aiTabSet, aiTabButtons, aiRenderLog } from "../../vendor/ai/web/window.js";
import { askSessionRender } from "./bridge.js";
import { askSend } from "./client.js";
import { SPEECH } from "../ui/note-editor.js";
import { micToggle } from "../ui/note-editor.js";

// The window's mechanics — tabs, the growing box, bubbles, the live stream,
// the draft, the log render — are the AI library's (vendor/ai/web/window.js,
// step 6, ADOPT mode: it binds THIS markup by id; index.html and the CSS are
// untouched). Every word it shows comes from askHost(): the tab label, the
// placeholders, the greetings, the mode tag, the ✉ label. These are Night
// Roll's bare names as delegates, same signatures.
export function askSetMode(mode) { aiTabSet(askHost(), mode); } // "terminal" | "song" | "general" (a boolean still means general/song); the choice is a device preference (ff1roll-ask-mode)
export function askModeButtons() { aiTabButtons(askHost()); } // active/aria, the song's name on its tab, the span row, the placeholder; then askTermModelsLoad + askStatusRender (host.onTabsChanged)
export function askTabLabel() { // the tab names the song: the sheet covers the title behind it (Josh, 2026-09-27)
  const t = S.songKey ? songTitleOf(S.songKey) : (typeof baseName === "function" ? baseName() : "");
  return "♪ " + (t && t.length > 22 ? t.slice(0, 21) + "…" : t || "this song");
}
export function askPlaceholder(tab) {
  if (tab === "terminal") return "Ask Claude, or tell it what to build or fix…";
  return tab === "general" ? "Anything — the app, the project, music in general…" : "Ask about what you're looking at…";
}
export function askGreeting(tab) { // an empty chat's first bubble — the Learning one leads with hints (CLAUDE.md), the Normal one answers
  if (tab === "terminal") return "This is Claude — the one Claude Code session on your Mac behind Night Roll, Guitar and Tuner. Ask about the app or the project, or tell it what to build or fix; its answers come back here, and the Now: line above shows what it's doing. Your earlier Front Desk and general chats are kept above, read only.";
  if (tab === "general") return "This is the Front Desk — not about any one song. Ask about the app, the project, music in general, or say \"tell the Worker…\" to pass a message to the Claude Code sessions on your Mac.";
  return appMode() === "normal"
    ? "Ask me about what you're looking at — I can see the song, your cursor, your notes, and the bars in view. I'll answer directly — keys, chords, cadences, form — and say how sure I am."
    : "Ask me about what you're looking at — I can see the song, your cursor, your notes, and the bars in view. I'll point you toward things before I name them; say you give up and I'll just tell you.";
}
// a different mode's turn (askMsgMode/appMode, SAFETY 2026-10-01): still
// shown (this is the on-device log, not a model request) but dimmed and
// tagged, so Josh can tell it was never part of the current mode's AI
// context, not just missing from it. The library draws the tag; what counts
// as "other" is decided here, never there.
export function askMsgTag(m) {
  const otherMode = !S.askTerminal && askMsgMode(m) !== appMode();
  return {tag: otherMode ? "[" + (askMsgMode(m) === "normal" ? "Normal" : "Learning") + " mode] " : "", dim: otherMode};
}
export function askStoreKey() { return S.askTerminal ? ASK_TERMINAL_KEY : S.askGeneral ? ASK_GENERAL_KEY : "ff1roll-ask-" + (S.songKey || "local"); }
// ---- the sheet
export const asksheet = document.getElementById("asksheet");
export const asklog = document.getElementById("asklog");
export const askinput = document.getElementById("askinput");
export const askstatus = document.getElementById("askstatus");
// when each note from the Mac (and each Terminal message) was sent — Josh,
// 2026-09-30: "I want timestamps on the messages that you sent back to me"
export function askClock(t) { return aiClock(t); }
export function askNoteLabel(from) { return from === "handoff" ? "" : "✉ " + (from && from !== "terminal" ? from : "from the Worker") + ": "; } // a handoff line (open_song, src/ask/client.js askSwitchRun) is its own "↪ from …" — no envelope
// the unsent message survives a relaunch (Josh, 2026-09-29: five dictated
// paragraphs lost today to the app reinstalling under him). Per chat, device-
// local (a composer draft is not the song's state); cleared on Send. The
// record (ff1roll-askdraft-<chat>, {text, shots} — and the older {shot} shape
// it still reads) and the save/load mechanics are the library's.
export function askDraftStore(key) { return aiDraftKey(askHost(), key); }
export function askDraftSave() { aiDraftSaveNow(askHost()); }
export function askDraftSaveSoon() { aiDraftSaveSoon(askHost()); } // also the bridge's "composing" notice (host.onDraftChange → askComposing)
export function askDraftLoad() { aiDraftLoad(askHost()); } // the panel now shows a different chat: its own unsent message comes back
export function askDraftClear() { aiDraftDrop(askHost()); }
export function askDraftText(key) { return aiDraftRead(askHost(), key).text.trim(); } // that chat's unsent words, from storage — open_song's handoff must not wipe them by sending (docs/ai-parity.md §4)
export function askRefresh() { // span label + model line; called on open and after Settings
  if (!S.song) return;
  const sp = askSpan();
  document.getElementById("askspan").textContent = askSpanLabel(sp);
  const c = cfg();
  let host = c.aiUrl; try { host = new URL(c.aiUrl).host; } catch (err) { /* shown raw */ }
  const cp = connectActive() ? connectSaved() : null; // Connect your AI: the company answers this chat
  document.getElementById("askmodel").textContent = cp ? (c.aiConnect.model || "model") + " · " + cp.name : c.aiBackend === "browser"
    ? (AI_BROWSER_MODELS.find(m => m[0] === c.aiBrowserModel) || [0, c.aiBrowserModel])[1].split(" · ")[0] + " · this browser"
    : (c.aiModel || (S.askModelCache && S.askModelCache.ids[0]) || "model") + " · " + host;
}
export const askPartial = S.askPartial; // the library's record (vendor/ai/web/client.js aiPartial), aliased for askRender/askShowThinking
// job id -> the words streamed so far: a closed-and-reopened sheet redraws from storage, which only holds the marker (Josh, 2026-09-27: "I don't see the first part of the response")
export function askShowThinking(live, raw) { aiShowThinking(askHost(), live, raw); } // Qwen-style <think> blocks stay out of the bubble
export function askScrollEnd() { aiScrollEnd(askHost()); }
export function askFocusIfKeyboard() { aiFocusIfKeyboard(askHost()); } // a touch screen's keyboard took half the sheet on every open, and Josh dictates (2026-09-27); focus only where a real keyboard is likely
export function askGrow() { aiGrow(askHost()); } // size the box to its text (CSS caps it) and keep the end in view; typing and dictation both land here

export function askMicOff() { // Send clears the box: a late result must not refill it
  if (S.micBtn === document.getElementById("askmic")) micStop(true);
  // ■ Stop leaves the stopped session's onresult attached (Safari's final
  // words arrive after stop) — a Send right after it must silence that too,
  // or the late transcript lands in the emptied box (Josh, 2026-09-30)
  if (S.micPrev) { S.micPrev.onresult = null; try { S.micPrev.abort(); } catch (err) { /* already gone */ } S.micPrev = null; }
}
// 📋 Paste (Josh, Terminal #113–114; docs/plans/2026-10-04-ai-paste-button.md):
// Superwhisper on the iPad is only a keyboard, and its Control Center
// control leaves the transcript on the clipboard — one tap puts it in the
// box WITHOUT focusing it (the keyboard would take half the screen). The
// shell has no Capacitor clipboard plugin, so navigator.clipboard is the
// one path; readText() runs first thing in the tap (user activation — iOS
// shows its own Paste bubble). Every failure is a status line, never a
// dialog, and nothing here sends.
export async function askPaste() {
  const clip = typeof navigator !== "undefined" && navigator.clipboard;
  if (!clip || typeof clip.readText !== "function") { askstatus.textContent = "this browser can't read the clipboard — paste with the keyboard"; return; }
  let text;
  try { text = await clip.readText(); }
  catch (err) {
    askstatus.textContent = err && err.name === "NotAllowedError" ? "clipboard permission denied — allow it, or paste with the keyboard" : "couldn't read the clipboard (" + (err && err.message || err) + ")";
    return;
  }
  if (!text || !text.trim()) { askstatus.textContent = "nothing on the clipboard"; return; }
  askPasteInsert(text);
  askstatus.textContent = "";
}
export function askPasteInsert(text) { // at the caret when the box already has focus, else at the end; a space wherever the join would run words together; never focus()
  // a live dictation rebuilds the box from the base it captured at start on
  // every result — a paste under it would vanish on the next one. Stop it;
  // the words already in the box stay (same discard Send uses).
  askMicOff();
  const v = askinput.value, focused = typeof document !== "undefined" && document.activeElement === askinput;
  const s = focused && typeof askinput.selectionStart === "number" ? askinput.selectionStart : v.length;
  const e = focused && typeof askinput.selectionEnd === "number" ? askinput.selectionEnd : s;
  const before = v.slice(0, s), after = v.slice(e);
  const lead = before && !/\s$/.test(before) ? " " : "", trail = after && !/^\s/.test(after) ? " " : "";
  askinput.value = before + lead + text + trail + after;
  if (focused) { const at = (before + lead + text).length; try { askinput.setSelectionRange(at, at); } catch (err) { /* a box with no selection API */ } }
  askGrow(); // size, the composing notice, the library's draft timer
  askDraftSave(); // and the draft now: a relaunch right after the tap must still have it
}
export function askBubble(role, text) { return aiBubble(askHost(), role, text); }
export function askFillBubble(div, text) { aiFillBubble(askHost(), div, text); } // the words, web addresses tappable, a ⧉ copy at the end (host.copyText)

export function askRenderImpl() { aiRenderLog(askHost()); askEarlierBlock(); askHistoryBlock(); askCarryChip(); askForwardChips(); askMarkQuestions(); connectAskRow(); }
// "Earlier chat" (Josh #1057): the retired ✦ Front Desk thread (the cached GET /v1/desk window, ff1roll-desk) and the older general chat, read only, at
// the top of the Claude tab. Collapsed — a long history must not push the conversation off the screen. Nothing here writes either store; rows newer than
// the switch were moved into the Claude chat itself by askDeskMerge (bridge.js).
export function askEarlierLines() {
  const lines = [];
  for (const m of aiStoreGet(askHost(), ASK_GENERAL_KEY).msgs) lines.push({role: m.role === "user" ? "user" : m.role === "note" ? "note" : "ai", t: m.t, text: aiStripContext(m.content)});
  let cut = 0; try { cut = +localStorage.getItem("ff1roll-desk-merged") || 0; } catch (err) { /* private mode */ }
  for (const r of aiDeskGet(askHost()).rows) {
    if (cut && r.t > cut) continue; // already in the Claude chat
    const text = aiStripContext(String(r.text || "")).replace(/^\[[^\]]*\]\s*/, "");
    if (!text.trim()) continue;
    const foreign = r.kind === "msg" && r.src && r.src !== "night-roll";
    lines.push({role: r.kind === "msg" && !r.fwd ? "user" : "note", t: r.t, text: (foreign ? r.src + (r.label ? " · " + r.label : "") + ": " : r.fwd ? "✉ " + r.fwd + " Worker: " : "") + text});
  }
  return lines;
}
export function askEarlierBlock() {
  if (!S.askTerminal || typeof asklog === "undefined" || !asklog || !asklog.prepend) return;
  const lines = askEarlierLines();
  if (!lines.length) return;
  const det = document.createElement("details");
  det.className = "askearlier";
  det.open = !!S.askEarlierOpen;
  det.addEventListener("toggle", () => { S.askEarlierOpen = det.open; });
  const sum = document.createElement("summary");
  sum.textContent = "Earlier chat — the Front Desk and general chat, read only (" + lines.length + ")";
  det.appendChild(sum);
  for (const l of lines) {
    const div = document.createElement("div");
    div.className = "askmsg earlier " + (l.role === "user" ? "user" : "ai");
    askFillBubble(div, (l.t ? askClock(l.t) : "") + l.text);
    det.appendChild(div);
  }
  asklog.prepend(det);
}
// a note's QUESTION: line gets its own highlight (Josh #224) — the rest reads like any reply
export function askMarkQuestions() {
  if (typeof asklog === "undefined" || !asklog || !asklog.querySelectorAll) return;
  for (const div of asklog.querySelectorAll(".askmsg.note")) {
    if (div.dataset.q || typeof div.replaceChildren !== "function") continue;
    div.dataset.q = "1";
    for (const node of [...div.childNodes]) {
      if (node.nodeType !== 3 || !/QUESTION:/.test(node.textContent)) continue;
      const frag = [];
      for (const part of node.textContent.split(/(^QUESTION:.*$)/m)) {
        if (!part) continue;
        if (/^QUESTION:/.test(part)) { const s = document.createElement("span"); s.className = "askq"; s.textContent = part; frag.push(s); }
        else frag.push(document.createTextNode(part));
      }
      node.replaceWith(...frag);
    }
  }
} // the draft, the greeting (askGreeting), each message with its mode tag (askMsgTag), pending bubbles, the earlier block (askRenderEarlier) — then this app's carried-over chip, if one waits here
export function askCarryChip() { // open_song carried a request into a chat that held an unsent draft (docs/ai-parity.md §4): one tap sends it, the draft untouched; nothing is stored — a relaunch drops it, the words are in the ↪ line
  const c = S.askCarry;
  if (!c || c.key !== askStoreKey()) return;
  const b = document.createElement("button");
  b.className = "askcarry";
  b.textContent = "Send carried-over request: “" + c.text + "”";
  b.addEventListener("click", () => { S.askCarry = null; b.remove(); S.askHopKey = c.key; askHost().send(c.text); });
  asklog.appendChild(b);
}
export async function askRenderEarlier(div) { // what this device let go of after it reached the repo file; `div` is the library's placeholder bubble (or none, when called alone)
  if (!div) { div = askBubble("ai", ""); div.classList.add("earlier"); }
  div.textContent = "loading the earlier messages from the repo file…";
  const path = askLogPath();
  try {
    let text;
    if (folderActive()) { const f = await folderRead(path); text = f ? await f.text() : ""; }
    else {
      const r = await fetch((isComposition() ? songsURL : analysisURL)(path) + "?t=" + Date.now(), {cache: "no-cache"});
      if (!r.ok) throw new Error("HTTP " + r.status);
      text = await r.text();
    }
    div.textContent = text.trim() || "(the repo file is empty)";
  } catch (err) { div.textContent = "earlier messages are in " + path + " — couldn't load it (" + err.message + ")"; }
  askScrollEnd(); // the earlier block grows above the conversation: keep its end in view
}

// what the configured backend can do (askStatusPoll detects; askTabsApply shows). sessions: the bridge's Clear-really-resets/Compact/usage-line trio (askSessionRender gates on it)
// the tab this device had open (ff1roll-ask-mode) — the library's aiTabRestore
// does the same; kept as this statement so the boot-order snapshot
// (tests/boot-order.test.mjs) stays byte-identical
export function initSheet1() {
  try { const m = localStorage.getItem("ff1roll-ask-mode"); S.askTerminal = m === "terminal" || m === "general"; S.askGeneral = S.askTerminal; } catch (err) { S.askGeneral = S.askTerminal = false; }
}

export function initSheet2() {
  document.getElementById("askattach").addEventListener("click", () => {
    const btn = document.getElementById("askattach"), menu = document.getElementById("askattachmenu");
    const was = S.dropUpOpen === menu && menu.classList.contains("on");
    closeFileMenus();
    if (was) return;
    const r = btn.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(r.right - 240, window.innerWidth - 246)) + "px"; // right-aligned to ＋: it sits at the AI window's right edge
    menu.style.bottom = (wmInnerHeight() - r.top + 6) + "px";
    menu.classList.add("on");
    S.dropUpOpen = menu;
  });
  document.getElementById("askattachmenu").addEventListener("click", () => closeDropUp(), {capture: true}); // the item's own handler still runs
  // a long chat (the Terminal tab) took forever to scroll back down (Josh, Terminal #342): ↓ latest shows a screen or more above the end
  const asklog = document.getElementById("asklog"), askjump = document.getElementById("askjump");
  asklog.addEventListener("scroll", () => { askjump.style.display = asklog.scrollHeight - asklog.scrollTop - asklog.clientHeight > asklog.clientHeight ? "" : "none"; }, {passive: true});
  askjump.addEventListener("click", () => { askjump.style.display = "none"; asklog.scrollTop = asklog.scrollHeight; }); // now, not on the next frame (a background tab pauses frames)
  document.getElementById("askshot").addEventListener("click", askShotTake);
  document.getElementById("askshotx").addEventListener("click", () => { askShotClearAll(); askstatus.textContent = ""; });
  document.getElementById("askpick").addEventListener("click", () => document.getElementById("askpickfile").click());
  document.getElementById("askpickfile").addEventListener("change", e => {
    // copy BEFORE clearing: e.target.files is live, and WebKit empties it when
    // value is reset — the picker then "did nothing" (Josh, 2026-10-03, iPad)
    const files = Array.from(e.target.files || []); e.target.value = ""; askPickFiles(files);
  });
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", () => { if (document.hidden) askDraftSave(); });
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", askDraftSave);
  }
}

// Clear chat's arming (the header button): on, it reads "Tap again to clear"
// ("Sure?" in a narrow dock, via data-short) and the status line says how many
// messages are not in the repo yet — the warning the old confirm card carried,
// without a card a stray tap could open. Off again after ASK_CLEAR_ARM_MS.
export const ASK_CLEAR_ARM_MS = 3000;
export function askClearArmSet(on) {
  if (S.askClearArm) clearTimeout(S.askClearArm.t);
  if (!on && !S.askClearArm) return; // already disarmed (every tab change and panel close calls this): nothing to rewrite
  S.askClearArm = on ? {t: setTimeout(() => askClearArmSet(false), ASK_CLEAR_ARM_MS), key: askStoreKey()} : null;
  setControl("askclear", {label: on ? "Tap again to clear" : "Clear chat"}); // the registry is the one label writer (docs/split-plan.md §4 step 2)
  const btn = document.getElementById("askclear");
  if (btn) {
    btn.setAttribute("data-short", on ? "Sure?" : "Clear");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("armed", on);
  }
  const n = on ? askUnsavedCount() : 0;
  if (n) askstatus.textContent = n + " message" + (n === 1 ? " is" : "s are") + " not in the repo yet — Save the song first to keep " + (n === 1 ? "it" : "them");
  else if (/not in the repo yet/.test(askstatus.textContent || "")) askstatus.textContent = "";
}

export function initSheet3() {
  document.getElementById("askbtn").addEventListener("click", askBtnTap);
  // the window's own controls stay wired here (not the library's aiWindowBind,
  // which does the same for an app without wiring of its own): each handler
  // is a delegate into vendor/ai/web/window.js, and the boot-order snapshot
  // (tests/boot-order.test.mjs) keeps these statements as they were
  for (const [id, mode] of [["askmodesong", "song"], ["askmodeterm", "terminal"]]) document.getElementById(id).addEventListener("click", () => {
    if ((S.askTerminal ? "terminal" : S.askGeneral ? "general" : "song") === mode) return;
    askSetMode(mode);
    askRender(); askRefresh(); askSessionRefresh();
  });
  document.getElementById("asknowstrip").addEventListener("click", askStatusToggle);
  document.getElementById("askreplybtn").addEventListener("click", openAsk);
  document.getElementById("askgear").addEventListener("click", () => { asksheet.classList.remove("on"); openSettingsSheet(); });
  document.getElementById("askclear").addEventListener("click", async () => { // Clear = new session; unsaved messages are the one thing it can destroy
    // two taps, no dialog, same as native (Josh #1009/#1010): the first arms the
    // button for ASK_CLEAR_ARM_MS, the second clears; a stray tap arms and lapses
    if (!S.askClearArm) { askClearArmSet(true); return; }
    const stale = S.askClearArm.key !== askStoreKey(); // the chat under the button changed since the first tap (a path that skipped onTabsChanged): never clear the other one
    askClearArmSet(false);
    if (stale) return;
    localStorage.removeItem(askStoreKey()); askSentReset(askStoreKey()); askRender(); updateSongBtn();
    // Clear really resets (open-items.md "NEXT: AI SESSION CONTROLS" #1, Josh:
    // "the app's Clear chat only clears this device's log and never tells the
    // bridge, so the same Claude session keeps being resumed and growing"):
    // drop the bridge's session id too, when the backend is the bridge —
    // best-effort, never blocks the local clear above
    if (S.askCaps.bridge && S.askCaps.sessions && !S.askTerminal) {
      const key = askSessionName();
      delete S.askSessionCache[key];
      try { await aiSessionDelete(askHost(), key); } catch (err) { /* the local clear already happened; the bridge just keeps resuming the old one */ }
      askSessionRender();
    }
  });
  document.getElementById("asksend").addEventListener("click", () => askSend()); // never the click event itself: askSend's argument is carried-over text
  document.getElementById("askstop").addEventListener("click", () => { if (S.askBusy) S.askBusy.abort(); });
  askinput.addEventListener("input", askGrow);
  askinput.addEventListener("blur", () => { if (!(typeof S.micBtn !== "undefined" && S.micBtn === document.getElementById("askmic"))) askComposing(false); }); // the draft is saved; a build may go ahead
  document.getElementById("askmic").addEventListener("click", () => {
    if (!SPEECH) { askstatus.textContent = "no speech recognition in this browser — the keyboard mic still works"; return; }
    micToggle(document.getElementById("askmic"), askinput, s2 => { askstatus.textContent = s2; });
  });
  document.getElementById("askpaste").addEventListener("click", askPaste);
  askinput.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); askSend(); }
  });
}
