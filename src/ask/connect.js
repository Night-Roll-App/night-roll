import { S } from "../state.js";
import { cfg } from "../platform/storage.js";
import { saveCfg } from "../platform/storage.js";
import { askHost } from "./host.js";
import { aiSay } from "./backend.js";
import { aiTestWords } from "./backend.js";
import { askRefresh } from "./sheet.js";
import { openSettingsSheet } from "../ui/sheets.js";
import { AI_PROVIDERS, aiProviderById, aiProviderOf } from "../../vendor/ai/web/providers.js";
import { aiProbe } from "../../vendor/ai/web/backends.js";
// "Connect your AI" (docs/plans/2026-11-29-bring-your-own-ai.md P1): paste a
// key from one AI company and the app calls that company straight from this
// device. The companies' facts (address, auth, key and price pages, which
// model to pick) are the AI library's (vendor/ai/web/providers.js); the words
// are this file's. The key lives only in this browser's storage
// (ff1roll-aikey, already outside every export — SECRET_KEYS) and leaves the
// device only to the company it belongs to; never in the cfg, the
// annotations, the chat or a bridge request.

export function connectWords(p, r) { // a Test's outcome for a company → one line with its fix
  if (r.kind === "http") {
    const s = r.status, m = r.message ? ": " + r.message : ".";
    if (s === 401 || s === 403) return "⚠ " + p.name + " refused that key. Check it was pasted whole, or make a new one with Get a key.";
    if (s === 402) return "⚠ " + p.name + " says the account has no credit left. Add some on their site, then Test again.";
    if (s === 429) return /quota|credit|billing|balance/i.test(r.message || "")
      ? "⚠ " + p.name + " says the account is out of credit. Add some on their site, then Test again."
      : "⚠ " + p.name + " says too many requests right now. Wait a minute and try again.";
    if (s >= 500) return "⚠ " + p.name + " is having trouble right now (" + s + "). Try again in a minute.";
    return "⚠ " + p.name + " answered " + s + m;
  }
  if (r.kind === "timeout" || r.kind === "unreachable" || r.kind === "cors") return "⚠ " + p.name + " could not be reached. Is this device online?";
  if (r.kind === "empty") return "⚠ " + p.name + " took the key but listed no models for it.";
  return aiTestWords(r);
}
export function connectSaved() { // the company this device is connected to, or null
  const c = cfg();
  return c.aiBackend === "remote" && localStorage.getItem("ff1roll-aikey") ? aiProviderOf(c.aiUrl, c.aiProvider) : null;
}
export function connectNotSetUp() { // nothing to answer yet: the Ask chat offers Connect
  const c = cfg();
  return c.aiBackend === "remote" && !connectSaved() && !S.askCaps.bridge && /^http:\/\/localhost:1234\/?$/.test(c.aiUrl);
}
export function connectAskRow() {
  const row = document.getElementById("askconnectrow");
  if (row) row.style.display = !S.askTerminal && connectNotSetUp() ? "" : "none";
}
function connectShow(which) { // "choose" | "key"
  document.getElementById("cnchoose").style.display = which === "choose" ? "" : "none";
  document.getElementById("cnkeypane").style.display = which === "key" ? "" : "none";
}
export function connectPick(id) { // a company button: its pages, its key hint, its status
  const p = aiProviderById(id) || AI_PROVIDERS[0];
  S.connectProvider = p.id;
  for (const q of AI_PROVIDERS) {
    const b = document.getElementById("cnprov-" + q.id), on = q.id === p.id;
    if (b) { b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }
  }
  document.getElementById("cngetkey").href = p.keyPage;
  document.getElementById("cnprice").href = p.pricePage;
  document.getElementById("cngetkey").textContent = "Get a key at " + p.name + " ↗";
  const input = document.getElementById("cnkeyin");
  const saved = connectSaved();
  input.value = "";
  input.placeholder = saved && saved.id === p.id ? "key saved on this device — paste a new one to replace it" : "paste your " + p.name + " key (" + p.keyHint + ")";
  document.getElementById("cnremove").style.display = saved && saved.id === p.id ? "" : "none";
  const out = document.getElementById("cnstatus");
  aiSay(out, saved && saved.id === p.id ? "✓ connected to " + p.name + (cfg().aiModel ? " · using " + cfg().aiModel : "") : "");
}
export function openConnectSheet(providerId) {
  const saved = connectSaved();
  connectShow(providerId || saved ? "key" : "choose");
  connectPick(providerId || (saved && saved.id) || AI_PROVIDERS[0].id);
  document.getElementById("connectsheet").classList.add("on");
}
export async function connectTest() {
  const p = aiProviderById(S.connectProvider) || AI_PROVIDERS[0];
  const out = document.getElementById("cnstatus"), btn = document.getElementById("cntest");
  const saved = connectSaved();
  const key = document.getElementById("cnkeyin").value.replace(/\s+/g, "") || (saved && saved.id === p.id ? localStorage.getItem("ff1roll-aikey") : "");
  if (!key) { aiSay(out, "⚠ paste the key first — Get a key opens " + p.name + "'s page"); return false; }
  btn.disabled = true; btn.textContent = "Testing…";
  aiSay(out, "asking " + p.name + "…");
  try {
    // the pasted key is tried before anything is saved: the probe gets a host that answers with it
    const base = askHost();
    const trial = {...base, apiKey: () => key, settings: () => ({...base.settings(), url: p.url, provider: p.id, backend: "remote"})};
    const r = await aiProbe(trial, p.url, {provider: p.id});
    if (r.kind !== "ok") { aiSay(out, connectWords(p, r)); return false; }
    try { localStorage.setItem("ff1roll-aikey", key); } catch (err) { aiSay(out, "⚠ this browser would not keep the key (private window?)"); return false; }
    saveCfg({aiBackend: "remote", aiUrl: p.url, aiProvider: p.id, aiModel: r.pick});
    S.askModelCache = {url: p.url, ids: r.ids};
    askRefresh();
    connectPick(p.id);
    aiSay(out, "✓ connected to " + p.name + " · using " + r.pick + " · the key is saved on this device only");
    connectAskRow();
    return true;
  } finally {
    btn.disabled = false; btn.textContent = "Test";
  }
}
export function connectRemove() { // the key goes; the address goes back to the default, so nothing calls that company again
  try { localStorage.removeItem("ff1roll-aikey"); } catch (err) { /* private mode */ }
  saveCfg({aiUrl: "", aiProvider: "", aiModel: ""});
  S.askModelCache = null;
  askRefresh();
  connectPick(S.connectProvider);
  aiSay(document.getElementById("cnstatus"), "key removed from this device");
  connectAskRow();
}
function connectToSettings(patch) { // This device / Other server: the AI tab of Settings has their rows
  saveCfg(patch);
  document.getElementById("connectsheet").classList.remove("on");
  try { localStorage.setItem("ff1roll-cfgpane", "ai"); } catch (err) { /* private mode */ }
  openSettingsSheet();
}
export function initConnect() {
  const list = document.getElementById("cnproviders");
  for (const p of AI_PROVIDERS) {
    const b = document.createElement("button");
    b.type = "button"; b.id = "cnprov-" + p.id; b.textContent = p.name; b.setAttribute("role", "radio");
    b.addEventListener("click", () => connectPick(p.id));
    list.appendChild(b);
  }
  document.getElementById("cnpaste").addEventListener("click", () => { connectShow("key"); connectPick(S.connectProvider || AI_PROVIDERS[0].id); });
  document.getElementById("cndevice").addEventListener("click", () => connectToSettings({aiBackend: "browser"}));
  document.getElementById("cnother").addEventListener("click", () => connectToSettings({aiBackend: "remote", aiProvider: ""}));
  document.getElementById("cnback").addEventListener("click", () => connectShow("choose"));
  document.getElementById("cntest").addEventListener("click", connectTest);
  document.getElementById("cnremove").addEventListener("click", connectRemove);
  document.getElementById("cnkeyin").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); connectTest(); } });
  document.getElementById("cfgaiconnect").addEventListener("click", () => { document.getElementById("settingssheet").classList.remove("on"); openConnectSheet(); });
  document.getElementById("askconnect").addEventListener("click", () => openConnectSheet());
}
