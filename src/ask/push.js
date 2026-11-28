// src/ask/push.js — Apple Push for the app edition (the Capacitor shell). The Mac bridge sends this device the
// ✦ AI panel's Allow/Deny cards and "reply ready" alerts, exactly as it does for the native apps: the device token goes to
// POST /v1/apns/register {app, bundleId, token, env} with an x-nr-app header (BridgeChat's Push.swift, same body), and a tap
// on a notification opens the AI panel. Only when the AI is set to a bridge (GET /v1/jobs answers ok) and only in the
// app edition; the site never reaches the native plugin. The permission is asked once per launch, and only while the AI
// panel is open (never at launch). The bridge treats a repeat registration as a refresh and prunes dead tokens, so
// each launch registers again (S.pushPosted is memory only).
import { S } from "../state.js";
import { EDITION } from "../edition.js";
import { nativeCall } from "../platform/native.js";
import { askHost, openAsk } from "./host.js";
import { asksheet } from "./sheet.js";
import { aiUrlOf, aiHeadersOf } from "../../vendor/ai/web/backends.js";
import { aiJobsSupported } from "../../vendor/ai/web/bridge-client.js";

export const PUSH_TICK_MS = 15000;

export function pushNative() {
  try { return EDITION === "app" && !!window.Capacitor && !!window.Capacitor.isNativePlatform && !!window.Capacitor.isNativePlatform(); } catch (err) { return false; }
}

// the bytes POSTed to /v1/apns/register
export function pushBody(app, bundleId, token, env) { return JSON.stringify({app, bundleId, token, env}); }

function pushListen(name, cb) {
  const C = window.Capacitor, p = C.Plugins && C.Plugins.PushNotifications;
  if (p && p.addListener) return p.addListener(name, cb);
  if (C.addListener) return C.addListener("PushNotifications", name, cb); // the same primitive the generated wrapper calls
}

async function pushPost(host, url) {
  const app = host.app || "night-roll", token = S.pushToken;
  if (!token) return;
  const info = await nativeCall("App", "getInfo"), envr = await nativeCall("PushEnv", "environment");
  const bundleId = info && info.id, env = envr && envr.env === "production" ? "production" : "development";
  if (!bundleId) return;
  const key = [url, app, token, env].join("|");
  if (S.pushPosted === key) return;
  const r = await fetch(url + "/v1/apns/register", {method: "POST", headers: Object.assign({}, aiHeadersOf(host), {"x-nr-app": app}), body: pushBody(app, bundleId, token, env)});
  if (r.ok) S.pushPosted = key;
}

// One pass: is there a bridge, is the permission settled, has the token reached it. Safe to call as often as you like.
export async function pushTick() {
  if (!pushNative() || S.pushBusy) return;
  S.pushBusy = true;
  try {
    const host = askHost(), url = aiUrlOf(host);
    if (!url || !(await aiJobsSupported(host))) return;
    let perm = ((await nativeCall("PushNotifications", "checkPermissions")) || {}).receive;
    if (perm === "denied") return;
    if (perm !== "granted") {
      if (S.pushAsked || !asksheet.classList.contains("on")) return; // asking is fair only while he is looking at the AI panel
      S.pushAsked = true;
      perm = ((await nativeCall("PushNotifications", "requestPermissions")) || {}).receive;
      if (perm !== "granted") return;
    }
    if (!S.pushRegistered) { S.pushRegistered = true; await nativeCall("PushNotifications", "register"); }
    await pushPost(host, url);
  } catch (err) { console.log("[push] " + err.message); }
  finally { S.pushBusy = false; }
}

// a tap: the AI panel opens where the card is (a cold launch taps before a song is open, so it waits for one)
export function pushOpenAI(tries = 0) {
  if (S.song) { openAsk(); return; }
  if (tries < 20) setTimeout(() => pushOpenAI(tries + 1), 1000);
}

export function initPush1() {
  if (!pushNative() || S.pushWired) return;
  S.pushWired = true;
  pushListen("registration", t => { S.pushToken = t && t.value; pushTick(); });
  pushListen("registrationError", () => { S.pushRegistered = false; });
  pushListen("pushNotificationActionPerformed", () => pushOpenAI());
  setTimeout(pushTick, 3000);
  setInterval(pushTick, PUSH_TICK_MS);
}
