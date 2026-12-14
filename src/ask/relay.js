import { S } from "../state.js";
import { aiUrl } from "./backend.js";
import { aiHeaders } from "./backend.js";
import { cfg } from "../platform/storage.js";
// The Mac away from home (docs/plans/2026-12-14-web-relay.md, to-do #368): every bridge call is a fetch under
// aiUrl(), so ONE wrapper around fetch picks the road for all of them, the AI library's included: straight to the
// bridge's address as always, or through the relay over a pairing this device made once. The relay code is
// Roundhouse's, vendored unchanged into vendor/link/ (tools/link-sync.mjs) and imported only once a pairing exists.
// Keys stay in IndexedDB as non-extractable CryptoKeys (Link.js idbStore); localStorage holds only RELAY_INFO_KEY's
// summary (name, kind, code: nothing secret) and the road.
export const RELAY_INFO_KEY = "ff1roll-ai-relay", RELAY_ROAD_KEY = "ff1roll-ai-road", RELAY_DB = "night-roll-link";
export const RELAY_DIRECT_TTL_MS = 60000, RELAY_PROBE_MS = 4000, RELAY_APP = "night-roll";

export function relayInfo() {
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
function relayMethodOf(input, init) { return String((init && init.method) || (input && typeof input === "object" && input.method) || "GET").toUpperCase(); }
function relayHeader(init, name) { // a Headers or a plain object, either case
  const h = init && init.headers;
  if (!h) return null;
  if (typeof h.get === "function") return h.get(name);
  const k = Object.keys(h).find(x => x.toLowerCase() === name);
  return k ? String(h[k]) : null;
}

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
function relayMark(up) { S.relayDirect = {up, at: Date.now()}; if (!up) S.relayRoad = "relay"; else S.relayRoad = "direct"; }
function relayFresh() { return S.relayDirect.at && Date.now() - S.relayDirect.at < RELAY_DIRECT_TTL_MS; }
// the page's own fetch with a time limit; a time-out is a network failure, the caller's own abort stays an abort
async function relayDirectFetch(input, init, ms) {
  const own = init && init.signal;
  if (!ms) return S.relayFetchOrig.call(globalThis, input, init);
  const ctl = new AbortController();
  let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
  const onAbort = () => ctl.abort();
  if (own) { if (own.aborted) ctl.abort(); else own.addEventListener("abort", onAbort, {once: true}); }
  try { return await S.relayFetchOrig.call(globalThis, input, {...(init || {}), signal: ctl.signal}); }
  catch (err) { if (timedOut) throw new TypeError("no answer from the bridge's address in " + ms / 1000 + " s"); throw err; }
  finally { clearTimeout(t); if (own) own.removeEventListener("abort", onAbort); }
}
// one GET /v1/status to the address: any HTTP answer means it is there
export function relayProbe() {
  if (S.relayProbing) return S.relayProbing;
  S.relayProbing = (async () => {
    try { await relayDirectFetch(aiUrl() + "/v1/status?app=" + RELAY_APP, {headers: aiHeaders(), cache: "no-store"}, RELAY_PROBE_MS); relayMark(true); }
    catch (err) { relayMark(false); }
    finally { S.relayProbing = null; }
    return S.relayDirect.up;
  })();
  return S.relayProbing;
}
// The wrapper around fetch, installed only while a pairing exists. "direct": the address, always; "relay": the relay,
// always; "auto": the address while it answers (kept 60 s), else the relay. A GET, or a chat turn (the bridge keys it by
// its x-nr-job, so a second send is the same turn), that fails on the network is sent again through the relay at once;
// any other send is not (its caller asks the bridge whether it arrived), but the next call takes the relay.
export async function relayFetchWrap(input, init) {
  const url = relayUrlOf(input);
  if (!relayInfo() || !relayIsBridgeCall(url)) return S.relayFetchOrig.call(globalThis, input, init);
  const road = relayRoadPref();
  if (road === "direct") return S.relayFetchOrig.call(globalThis, input, init);
  if (road === "relay") return relayVia(input, init);
  const method = relayMethodOf(input, init);
  const retry = method === "GET" || (method === "POST" && /\/v1\/chat\/completions$/.test(url.split("?")[0]) && !!relayHeader(init, "x-nr-job"));
  if (!relayFresh() && method !== "GET") await relayProbe();
  if (relayFresh() && S.relayDirect.up === false) return relayVia(input, init);
  try {
    const r = await relayDirectFetch(input, init, relayFresh() ? 0 : RELAY_PROBE_MS);
    relayMark(true);
    return r;
  } catch (err) {
    if (init && init.signal && init.signal.aborted) throw err; // the caller's own Stop
    relayMark(false);
    if (retry) return relayVia(input, init);
    throw err;
  }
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
    S.relayDirect = {up: null, at: 0};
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
    S.relayDirect = {up: null, at: 0};
    relayRender();
  });
}
