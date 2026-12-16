import { S } from "../state.js";
import { cfg } from "../platform/storage.js";
import { saveCfg } from "../platform/storage.js";
import { aiSay } from "./backend.js";
import { aiUrl } from "./backend.js";
import { askRefresh } from "./sheet.js";
import { askstatus } from "./sheet.js";
import { askLoad } from "./bridge.js";
import { askBridgeSeen } from "./bridge.js";
import { askJobsSupported } from "./bridge.js";
import { openSettingsSheet } from "../ui/sheets.js";
import { appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { CONNECT_PROVIDERS, connectProviderById, connectHostOf, connectProbe, connectBackend } from "./connect-providers.js";
// Connect your AI: a person pastes their own key from Anthropic, OpenAI, Google or OpenRouter and the
// Ask chat calls that company straight from this browser (connect-providers.js speaks the wires).
//
// Kept apart from the bridge's settings on purpose: the company, the model and the in-use flag are
// cfg().aiConnect ({provider, model, on}); the key is localStorage CONNECT_KEY only, outside the
// "ff1roll-" prefix every export copies, and never in the cfg. cfg().aiUrl and ff1roll-aikey (the
// bridge's address and token) are never read or written here, so inbox, status, the Claude tab and jobs
// keep going to the bridge with the bridge's token and never see this key.
//
// In use (connectInUse): on, a known company and a key on this device. `on` is set by a Test that
// passed and cleared (key kept) by choosing This device / Other server here or the in-browser model or
// a typed address in Settings › AI — so the choice the person made last is the one that answers.
// The Claude tab is the bridge's whatever this says (connectActive).
export const CONNECT_KEY = "nr-ai-connect-key";
export const CONNECT_REACH_MS = 6000;
export const CONNECT_TEXT = {
  noAi: "No AI is connected yet. Open Settings › AI › Connect your AI to paste a key from Anthropic, OpenAI, Google or OpenRouter.",
  rowIdle: "No AI is connected yet. Paste a key from Anthropic, OpenAI, Google or OpenRouter.",
  errorHint: "check Settings › AI › Connect your AI",
  keyNote: "The key is kept only in this browser on this device, and is sent only to the company it belongs to. The first message to a company asks before anything is sent.",
};
export function connectKey() { try { return localStorage.getItem(CONNECT_KEY) || ""; } catch (err) { return ""; } }
export function connectSaved() { const p = connectProviderById(cfg().aiConnect.provider); return p && connectKey() ? p : null; } // the company whose key is on this device
export function connectInUse() { return !!(cfg().aiConnect.on && connectSaved()); }
export function connectActive() { return !S.askTerminal && connectInUse(); } // this send goes to the company
export function connectOff() { const a = cfg().aiConnect; if (a.on) saveCfg({aiConnect: {...a, on: false}}); } // another way was chosen: the key stays, unused
// a company's answer → one plain sentence with its fix (no symbol: the sheet adds ✓/⚠, the chat adds its own ⚠)
export function connectWords(p, r) {
  if (r.kind === "http") {
    const s = r.status;
    if (s === 401 || s === 403) return p.name + " refused that key. Check it was pasted whole, or make a new one with Get a key.";
    if (s === 402) return p.name + " says the account has no credit left. Add some on their site, then try again.";
    if (s === 429) return /quota|credit|billing|balance|insufficient/i.test(r.message || "")
      ? p.name + " says the account is out of credit. Add some on their site, then try again."
      : p.name + " says too many requests right now. Wait a minute and try again.";
    if (s >= 500) return p.name + " is having trouble right now (" + s + "). Try again in a minute.";
    return p.name + " answered " + s + (r.message ? ": " + r.message : ".");
  }
  if (r.kind === "timeout" || r.kind === "unreachable") return p.name + " could not be reached. Is this device online?";
  if (r.kind === "empty") return p.name + " took the key but listed no models for it.";
  return p.name + " could not be used right now.";
}
export function connectChatBackend() { // the host's backend() while connectActive()
  const p = connectSaved();
  return connectBackend(p, connectKey(), cfg().aiConnect.model, r => connectWords(p, r));
}
export function connectNowLine() { // one line: what answers the Ask chat now
  const p = connectSaved();
  if (!p) return "";
  const m = cfg().aiConnect.model;
  return connectInUse() ? "✓ Connected to " + p.name + (m ? " · using " + m : "") : "Key saved for " + p.name + ", not in use. Test to use it again.";
}
export function connectConsent(host) { // the per-host consent words for a company's address, or null for any other host
  const p = CONNECT_PROVIDERS.find(q => connectHostOf(q) === host);
  if (!p) return null;
  return appConfirm("Send to " + p.name + "?", "Each message sends your question, this song's notes and your annotations from this device to " + p.name + ", using your key. You pay " + p.name + " for what it uses. Asked once.", "Send", "Cancel");
}
// Nothing set up yet: the remote backend at the default address, which has never answered as a bridge, and no company in use.
export function connectNotSetUp() {
  const c = cfg();
  return c.aiBackend === "remote" && !connectInUse() && !S.askCaps.bridge && /^http:\/\/localhost:1234\/?$/.test(c.aiUrl) && !askBridgeSeen(aiUrl());
}
// AC5: no company in use, the server address never answered as a bridge and does not answer now →
// the send stops before anything is stored, the words stay in the box, and the chat says how to
// connect. true = stop. (A bridge once seen and now down is aiSendHeld's case: it waits for it.)
export async function connectNoAiGate() {
  if (cfg().aiBackend === "browser" || askBridgeSeen(aiUrl())) return false;
  let timer = null;
  const late = new Promise(res => { timer = setTimeout(() => res(null), CONNECT_REACH_MS); });
  const sup = await Promise.race([askJobsSupported(), late]);
  clearTimeout(timer);
  if (sup !== null) return false;
  let host = aiUrl(); try { host = new URL(aiUrl()).host; } catch (err) { /* shown raw */ }
  const words = connectNotSetUp() ? CONNECT_TEXT.noAi : "Can't reach " + host + ". Check the address in Settings › AI, or open Connect your AI to paste a key from Anthropic, OpenAI, Google or OpenRouter.";
  S.connectNudge = words;
  askstatus.textContent = "⚠ not sent: " + words;
  connectAskRow();
  return true;
}
// The Ask chat's Connect row: on an empty chat when nothing is set up (or when connected, what answers),
// and after a send that found no AI. Never on the Claude tab. The bridge-offline banner is not shown while a company answers.
export function connectAskRow() {
  const row = document.getElementById("askconnectrow"), words = document.getElementById("askconnectwords");
  const off = document.getElementById("askoffline");
  if (off) off.style.display = S.aiOffline && !connectActive() ? "" : "none";
  if (!row) return;
  let empty = true;
  try { empty = !S.song || !askLoad().length; } catch (err) { empty = true; }
  const show = !S.askTerminal && (!!S.connectNudge || (empty && (connectInUse() || connectNotSetUp())));
  row.style.display = show ? "" : "none";
  if (show && words) aiSay(words, connectInUse() ? connectNowLine() : (S.connectNudge ? "⚠ " + S.connectNudge : CONNECT_TEXT.rowIdle));
}
export function connectSettingsLine() {
  const el = document.getElementById("cfgaiconnectnow");
  if (el) aiSay(el, connectNowLine() || "Paste a key from Anthropic, OpenAI, Google or OpenRouter, or set up a server below.");
}
function connectRefreshAll() { connectAskRow(); connectSettingsLine(); if (S.song) askRefresh(); }

// ---- the sheet
function connectShowPane(which) { // "choose" | "key"
  document.getElementById("cnchoose").style.display = which === "choose" ? "" : "none";
  document.getElementById("cnkeypane").style.display = which === "key" ? "" : "none";
  connectRemoveAsk(false);
}
function connectRemoveAsk(on) {
  document.getElementById("cnremoveask").style.display = on ? "" : "none";
  document.getElementById("cnremoverow").style.display = on ? "none" : "";
}
export function connectChoose(id) { // a company button: its pages, its paste box, its status
  const p = connectProviderById(id) || CONNECT_PROVIDERS[0];
  S.connectProvider = p.id;
  for (const q of CONNECT_PROVIDERS) {
    const b = document.getElementById("cnprov-" + q.id), on = q.id === p.id;
    if (b) { b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; }
  }
  const get = document.getElementById("cngetkey"), price = document.getElementById("cnprice");
  get.href = p.keyPage; get.textContent = "Get a key at " + p.name + " ↗";
  price.href = p.pricePage;
  const saved = connectSaved(), mine = !!(saved && saved.id === p.id);
  const input = document.getElementById("cnkeyin");
  input.value = "";
  input.placeholder = mine ? "Key saved on this device. Paste a new one to replace it" : "Paste your " + p.name + " key (" + p.keyHint + ")";
  input.setAttribute("aria-label", "Your " + p.name + " key");
  document.getElementById("cnremoverow").style.display = mine ? "" : "none";
  document.getElementById("cnremoveask").style.display = "none";
  document.getElementById("cnremoveq").textContent = "Remove the " + p.name + " key from this device? The AI chat stops using " + p.name + " until you paste a key again.";
  aiSay(document.getElementById("cnstatus"), mine ? connectNowLine() : "");
}
export function openConnectSheet(providerId) {
  const saved = connectSaved();
  aiSay(document.getElementById("cnnow"), connectNowLine() || "Not connected yet.");
  connectShowPane(providerId || saved ? "key" : "choose");
  connectChoose(providerId || (saved && saved.id) || S.connectProvider || CONNECT_PROVIDERS[0].id);
  document.getElementById("connectsheet").classList.add("on");
}
export async function connectTest() {
  const p = connectProviderById(S.connectProvider) || CONNECT_PROVIDERS[0];
  const out = document.getElementById("cnstatus"), btn = document.getElementById("cntest");
  const saved = connectSaved();
  const key = document.getElementById("cnkeyin").value.replace(/\s+/g, "") || (saved && saved.id === p.id ? connectKey() : "");
  if (!key) { aiSay(out, "⚠ Paste the key first. Get a key opens " + p.name + "'s page."); return false; }
  if (btn.disabled) return false;
  btn.disabled = true; btn.textContent = "Testing…";
  aiSay(out, "Asking " + p.name + "…");
  try {
    const a = cfg().aiConnect;
    const r = await connectProbe(p, key, a.provider === p.id ? a.model : "");
    if (r.kind !== "ok") { aiSay(out, "⚠ " + connectWords(p, r)); return false; }
    try { localStorage.setItem(CONNECT_KEY, key); } catch (err) { aiSay(out, "⚠ This browser would not keep the key (a private window?)."); return false; }
    saveCfg({aiConnect: {provider: p.id, model: r.pick, on: true}});
    S.connectNudge = null;
    connectChoose(p.id);
    aiSay(out, "✓ Connected to " + p.name + " · using " + r.pick + ". The key is kept on this device only.");
    aiSay(document.getElementById("cnnow"), connectNowLine());
    connectRefreshAll();
    return true;
  } finally {
    btn.disabled = false; btn.textContent = "Test";
  }
}
export function connectRemove() { // the confirmed answer: the key goes, nothing calls that company again
  const p = connectSaved();
  try { localStorage.removeItem(CONNECT_KEY); } catch (err) { /* private mode */ }
  saveCfg({aiConnect: {provider: cfg().aiConnect.provider, model: "", on: false}});
  connectChoose(S.connectProvider);
  aiSay(document.getElementById("cnstatus"), "✓ Key removed from this device" + (p ? ". " + p.name + " is no longer used." : "."));
  aiSay(document.getElementById("cnnow"), "Not connected yet.");
  connectRefreshAll();
}
function connectElsewhere(patch) { // This device / Other server: Settings › AI has their rows
  connectOff();
  saveCfg(patch);
  S.connectNudge = null;
  document.getElementById("connectsheet").classList.remove("on");
  try { localStorage.setItem("ff1roll-cfgpane", "ai"); } catch (err) { /* private mode */ }
  openSettingsSheet();
  connectRefreshAll();
}
function connectProviderKeys(e) { // the company radios: arrow keys move the choice, like any radio group
  const i = CONNECT_PROVIDERS.findIndex(p => p.id === S.connectProvider);
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const p = CONNECT_PROVIDERS[(i + step + CONNECT_PROVIDERS.length) % CONNECT_PROVIDERS.length];
  connectChoose(p.id);
  const el = document.getElementById("cnprov-" + p.id); // a radio button, not a text box: focus moves with the choice
  el.focus();
}
export function initConnect() {
  const list = document.getElementById("cnproviders");
  for (const p of CONNECT_PROVIDERS) {
    const b = document.createElement("button");
    b.type = "button"; b.id = "cnprov-" + p.id; b.textContent = p.name; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
    b.addEventListener("click", () => connectChoose(p.id));
    list.appendChild(b);
  }
  list.addEventListener("keydown", connectProviderKeys);
  document.getElementById("cnpaste").addEventListener("click", () => { connectShowPane("key"); connectChoose(S.connectProvider || CONNECT_PROVIDERS[0].id); });
  document.getElementById("cndevice").addEventListener("click", () => connectElsewhere({aiBackend: "browser"}));
  document.getElementById("cnother").addEventListener("click", () => connectElsewhere({aiBackend: "remote"}));
  document.getElementById("cnback").addEventListener("click", () => connectShowPane("choose"));
  document.getElementById("cntest").addEventListener("click", () => { connectTest(); });
  document.getElementById("cnremove").addEventListener("click", () => connectRemoveAsk(true));
  document.getElementById("cnremovecancel").addEventListener("click", () => connectRemoveAsk(false));
  document.getElementById("cnremoveyes").addEventListener("click", connectRemove);
  document.getElementById("cnkeyin").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); connectTest(); } });
  document.getElementById("cfgaiconnect").addEventListener("click", () => { document.getElementById("settingssheet").classList.remove("on"); openConnectSheet(); });
  document.getElementById("askconnect").addEventListener("click", () => openConnectSheet());
}
