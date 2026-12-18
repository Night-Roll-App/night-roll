import { S } from "../state.js";
import { aiUrl } from "./backend.js";
import { aiHeaders } from "./backend.js";
import { cfg } from "../platform/storage.js";
import { SIMPLE_AI } from "../edition.js";
// The Mac away from home (docs/plans/2026-12-14-web-relay.md, to-do #368): every bridge call is a fetch under
// aiUrl(), so ONE wrapper around fetch picks the road for all of them, the AI library's included: straight to the
// bridge's address as always, or through the relay over a pairing this device made once. Which road is Roundhouse's
// shared choice (createRoads, to-do #477), the same one its native apps make. The relay code is
// Roundhouse's, vendored unchanged into vendor/link/ (tools/link-sync.mjs) and imported only once a pairing exists.
// Keys stay in IndexedDB as non-extractable CryptoKeys (Link.js idbStore); localStorage holds only RELAY_INFO_KEY's
// summary (name, kind, code: nothing secret) and the road.
export const RELAY_INFO_KEY = "ff1roll-ai-relay", RELAY_ROAD_KEY = "ff1roll-ai-road", RELAY_DB = "night-roll-link";
// Settings → AI's relay rows: hidden in the store build (SIMPLE_AI), shown with the server rows otherwise (aiBackendRows)
export const RELAY_ROW_IDS = ["cfgairelayrow", "cfgairelayform", "cfgairoadrow", "cfgairelayout"];
export const RELAY_DIRECT_TTL_MS = 60000, RELAY_PROBE_MS = 4000, RELAY_APP = "night-roll";

export function relayInfo() {
  if (SIMPLE_AI) return null; // the store build never uses the relay, even with a pairing kept from an older build
  try { const o = JSON.parse(localStorage.getItem(RELAY_INFO_KEY) || "null"); return o && typeof o.id === "string" ? o : null; } catch (err) { return null; }
}
export function relayRoadPref() {
  let v = null;
  try { v = localStorage.getItem(RELAY_ROAD_KEY); } catch (err) { v = null; }
  return v === "relay" || v === "direct" ? v : "auto";
}
// Link.js and AppRelay.js, loaded once (a test sets S.relayMods to its own pair first)
export function relayModules() {
  if (!S.relayMods) S.relayMods = Promise.all([import(new URL("vendor/link/Link.js", S.APP_BASE).href), import(new URL("vendor/link/AppRelay.js", S.APP_BASE).href)]);
  return S.relayMods;
}
export async function relayStore() { const [L] = await relayModules(); return L.idbStore(RELAY_DB); }
// a call to the bridge: under the server URL, with the bridge (not the in-browser model) chosen
export function relayIsBridgeCall(url) {
  const base = aiUrl();
  if (!base || cfg().aiBackend === "browser") return false;
  if (url.startsWith(base + "/relay/")) return false; // the bridge's own relay (a pairing by address): the link's own road
  return url === base || url.startsWith(base + "/") || url.startsWith(base + "?");
}
// the link's own posts and polls never pass through the wrapper (a link by address would otherwise relay itself)
function relayTransportOpts() { const f = S.relayFetchOrig || globalThis.fetch; return {fetchImpl: (...a) => f.call(globalThis, ...a)}; }
function relayUrlOf(input) { return typeof input === "string" ? input : input && typeof input.url === "string" ? input.url : String(input); }

async function relayLinkFetch() {
  if (!S.relayLink) {
    const [L] = await relayModules();
    const info = relayInfo();
    const p = info && (await (await relayStore()).all()).find(q => q.id === info.id);
    if (!p) throw new TypeError("the relay pairing is gone from this device: pair again in Settings → AI");
    S.relayLink = L.createLink(p, {transportOpts: relayTransportOpts()});
  }
  const [, A] = await relayModules();
  return A.relayFetch(S.relayLink, {base: aiUrl(), app: RELAY_APP});
}
export async function relayVia(input, init) {
  const f = await relayLinkFetch();
  S.relayRoad = "relay";
  return f(input, init);
}
// The road (to-do #477): Roundhouse's createRoads (vendor/link/AppRelay.js), the one choice every app makes, with this
// page's fetch, its relay link, its Settings → AI road and the page's own clock. "direct": the address, always; "relay":
// the relay, always; "auto": the address while it answers (kept 60 s; a read that fails or hangs 4 s goes again through
// the relay at once; any other call with no fresh answer is probed first), else the relay.
export async function relayRoads() {
  if (!S.relayChooser) {
    const [, A] = await relayModules();
    S.relayChooser = S.relayChooser || A.createRoads({
      direct: (input, init) => S.relayFetchOrig.call(globalThis, input, init),
      relay: relayLinkFetch,
      mode: relayRoadPref,
      probeUrl: () => aiUrl() + "/v1/status?app=" + RELAY_APP,
      probeInit: () => ({headers: aiHeaders()}),
      ttlMs: RELAY_DIRECT_TTL_MS, probeMs: RELAY_PROBE_MS,
      onRoad: road => { S.relayRoad = road; relayRender(); },
      clock: {now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: t => clearTimeout(t)},
    });
  }
  return S.relayChooser;
}
// The road a send would take now, "direct" or "relay", for a caller whose patience depends on it (a dictation clip:
// chrome.js micMacBegin). Under "auto" with no fresh answer from the address it is found out first, by createRoads' own
// probe (at most RELAY_PROBE_MS), exactly as the send itself would; the send that follows finds the answer fresh.
export async function relayRoadNow() {
  if (!relayInfo() || !S.relayFetchOrig) return "direct"; // no pairing: fetch is not wrapped
  const pref = relayRoadPref();
  if (pref !== "auto") return pref;
  const roads = await relayRoads(), st = roads.state();
  const up = st.at > 0 && Date.now() - st.at < RELAY_DIRECT_TTL_MS ? st.up : await roads.probe();
  return up === false ? "relay" : "direct";
}
// The wrapper around fetch, installed only while a pairing exists: every bridge call takes the road createRoads picks.
// "direct" needs no relay code at all, so it never loads vendor/link.
export async function relayFetchWrap(input, init) {
  const url = relayUrlOf(input);
  if (!relayInfo() || !relayIsBridgeCall(url)) return S.relayFetchOrig.call(globalThis, input, init);
  if (relayRoadPref() === "direct") { S.relayRoad = "direct"; return S.relayFetchOrig.call(globalThis, input, init); }
  return (await relayRoads()).fetch(input, init);
}
export function relayInstall() {
  if (S.relayFetchOrig || typeof globalThis.fetch !== "function") return;
  S.relayFetchOrig = globalThis.fetch;
  globalThis.fetch = relayFetchWrap;
}

// ---- pairing (Settings → AI): the pairing text from "Pair a device" on the Mac's board, then the code typed there
export function relayDeviceName() {
  const ua = typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "";
  const kind = /iPad/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Macintosh/.test(ua) ? "Mac" : "browser";
  return "Night Roll on " + kind;
}
export async function relayPair(text, via, say) {
  if (S.relayPairing) return say("A pairing is already under way.", "");
  S.relayPairing = true;
  try {
    const [L] = await relayModules();
    say("Pairing…", "");
    const p = await L.pair({text, name: relayDeviceName(), via: via === "direct" ? {kind: "direct", address: aiUrl()} : {kind: "relay"},
      transportOpts: relayTransportOpts(), onCode: code => say("Type " + code + " in the dialog on the Mac. Waiting for it…", "")});
    const st = await relayStore(), old = relayInfo();
    if (old) await st.del(old.id).catch(() => {});
    await st.put(p);
    const host = (() => { try { return new URL(p.kind === "direct" ? p.address : p.relay).host; } catch (err) { return ""; } })();
    localStorage.setItem(RELAY_INFO_KEY, JSON.stringify({id: p.id, name: p.name, kind: p.kind, host, code: p.code, pairedAt: p.pairedAt}));
    if (S.relayLink) { S.relayLink.stop(); S.relayLink = null; }
    if (S.relayChooser) S.relayChooser.reset();
    relayInstall();
    say("✓ Paired (code " + p.code + "). Away from home the AI goes through the relay.", "ok");
  } catch (err) { say("⚠ " + String(err && err.message || err), "err"); }
  finally { S.relayPairing = false; relayRender(); }
}
export async function relayForget() {
  const info = relayInfo();
  if (S.relayLink) { S.relayLink.stop(); S.relayLink = null; }
  try { localStorage.removeItem(RELAY_INFO_KEY); } catch (err) { /* private mode */ }
  if (info) { try { await (await relayStore()).del(info.id); } catch (err) { /* the keys are unreadable anyway once the summary is gone */ } }
  S.relayRoad = "direct";
  relayRender();
  relaySay("Forgotten here. To end it on the Mac too, press Forget on this device in its board's Settings.", "");
}

// ---- the rows in Settings → AI
export function relaySay(text, kind) {
  const el = document.getElementById("cfgairelayout");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("ok", kind === "ok");
  el.classList.toggle("err", kind === "err");
}
export function relayRender() {
  const info = relayInfo(), name = document.getElementById("cfgairelayname");
  if (!name) return;
  name.textContent = info ? (info.kind === "direct" ? "paired by address · " : "paired through the relay · ") + info.host + " · code " + info.code + (info && S.relayRoad === "relay" ? " · in use now" : "") : "not paired — lets this device reach the Mac away from home";
  document.getElementById("cfgairelaypair").textContent = info ? "Pair again…" : "Pair…";
  document.getElementById("cfgairelayforget").style.display = info ? "" : "none";
  document.getElementById("cfgairoad").value = relayRoadPref();
  document.getElementById("cfgairoad").disabled = !info;
}
function relayFormShow(on) {
  document.getElementById("cfgairelayform").style.display = on ? "" : "none";
  if (on) { document.getElementById("cfgairelaytext").value = ""; relaySay("On the Mac's board: Settings › Devices › Pair a device, then Copy, and paste it here.", ""); }
}

export function initRelay1() {
  if (relayInfo()) relayInstall();
  const el = id => document.getElementById(id);
  if (SIMPLE_AI) { for (const id of RELAY_ROW_IDS) if (el(id)) el(id).style.display = "none"; return; } // the store build: no relay rows
  if (!el("cfgairelaypair")) return;
  el("cfgairelaypair").addEventListener("click", () => relayFormShow(el("cfgairelayform").style.display === "none"));
  el("cfgairelaycancel").addEventListener("click", () => { relayFormShow(false); relaySay("", ""); });
  el("cfgairelaygo").addEventListener("click", async () => {
    const text = el("cfgairelaytext").value.trim();
    if (!text) return relaySay("⚠ Paste the pairing text first.", "err");
    await relayPair(text, el("cfgairelayvia").value, relaySay);
    if (relayInfo()) relayFormShow(false);
  });
  el("cfgairelayforget").addEventListener("click", () => { relayForget(); });
  el("cfgairoad").addEventListener("change", () => {
    try { localStorage.setItem(RELAY_ROAD_KEY, el("cfgairoad").value); } catch (err) { /* private mode: auto */ }
    if (S.relayChooser) S.relayChooser.reset();
    relayRender();
  });
}
