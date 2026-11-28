// tests/push.test.mjs — Apple Push in the app edition (src/ask/push.js): the device token reaches the bridge's
// /v1/apns/register the way BridgeChat's Push.swift sends it, only for an app-edition build whose AI is a bridge,
// and a tap on a notification opens the ✦ AI panel.
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./harness.mjs";

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

async function mk({ edition = "app", native = true, bridge = true, perm = "prompt" } = {}) {
  const app = await createApp({ edition, storage: { "ff1roll-ai-hosts": "[]" } });
  const calls = [], listeners = {}, posts = [];
  app.context.__calls = calls; app.context.__listeners = listeners; app.context.__posts = posts;
  app.context.fetch = async (url, init) => {
    if (/\/v1\/jobs$/.test(url)) return { ok: bridge, status: bridge ? 200 : 404, json: async () => ({ ok: true }), text: async () => "{}" };
    if (/\/v1\/apns\/register$/.test(url)) { posts.push({ url, init }); return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => "{}" }; }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  };
  app.run(`
    S.song = null;
    window.Capacitor = {
      isNativePlatform: () => ${native},
      Plugins: { PushNotifications: { addListener: (n, cb) => { __listeners[n] = cb; } } },
      nativePromise: async (pl, m) => {
        __calls.push(pl + "." + m);
        if (pl === "PushNotifications" && m === "checkPermissions") return { receive: ${JSON.stringify(perm)} };
        if (pl === "PushNotifications" && m === "requestPermissions") return { receive: "granted" };
        if (pl === "App" && m === "getInfo") return { id: "com.example.shell" };
        if (pl === "PushEnv") return { env: "development" };
        return {};
      },
    };
    S.aiHost = null;
  `);
  return app;
}
const setUrl = app => app.run(`cfg().aiUrl = "http://mac.test:8787"; askHost().settings = () => ({url: "http://mac.test:8787", backend: "remote"}); askHost().url = () => "http://mac.test:8787"; askHost().headers = () => ({"content-type": "application/json"});`);

test("registers the token with the bridge: same endpoint and body as BridgeChat, x-nr-app header, bundle id and env from the shell", async () => {
  const app = await mk({ perm: "granted" });
  setUrl(app);
  app.run(`initPush1()`);
  assert.deepEqual(Object.keys(app.context.__listeners).sort(), ["pushNotificationActionPerformed", "registration", "registrationError"]);
  await app.run(`pushTick()`); await settle();
  assert.ok(app.context.__calls.includes("PushNotifications.register"));
  assert.equal(app.context.__posts.length, 0, "no token yet");
  app.context.__listeners.registration({ value: "ab12".repeat(16) }); await settle();
  const p = app.context.__posts;
  assert.equal(p.length, 1);
  assert.equal(p[0].url, "http://mac.test:8787/v1/apns/register");
  assert.equal(p[0].init.method, "POST");
  assert.equal(p[0].init.headers["x-nr-app"], "night-roll");
  assert.deepEqual(JSON.parse(p[0].init.body), { app: "night-roll", bundleId: "com.example.shell", token: "ab12".repeat(16), env: "development" });
  await app.run(`pushTick()`); await settle();
  assert.equal(app.context.__posts.length, 1, "the same registration is not repeated within a launch");
});

test("the permission is asked only while the AI panel is open, once", async () => {
  const app = await mk({ perm: "prompt" });
  setUrl(app);
  app.run(`initPush1()`);
  await app.run(`pushTick()`); await settle();
  assert.ok(!app.context.__calls.includes("PushNotifications.requestPermissions"), "not at launch");
  app.run(`asksheet.classList.add("on")`);
  await app.run(`pushTick()`); await settle();
  assert.equal(app.context.__calls.filter(c => c === "PushNotifications.requestPermissions").length, 1);
  assert.ok(app.context.__calls.includes("PushNotifications.register"));
  await app.run(`pushTick()`); await settle();
  assert.equal(app.context.__calls.filter(c => c === "PushNotifications.requestPermissions").length, 1);
});

test("nothing happens on the site edition, outside the native shell, with the permission denied, or without a bridge", async () => {
  for (const o of [{ edition: "web" }, { native: false }, { perm: "denied" }, { bridge: false, perm: "granted" }]) {
    const app = await mk(o);
    setUrl(app);
    app.run(`initPush1()`);
    await app.run(`pushTick()`); await settle();
    assert.ok(!app.context.__calls.some(c => /requestPermissions|register$/.test(c)), JSON.stringify(o));
    assert.equal(app.context.__posts.length, 0, JSON.stringify(o));
  }
});

test("a tap on a notification opens the AI panel (waiting for a song on a cold launch)", async () => {
  const app = await mk({ perm: "granted" });
  app.run(`initPush1(); globalThis.__opened = 0; openAsk = () => { __opened++; };`);
  app.context.__listeners.pushNotificationActionPerformed({ notification: { data: { ask: "x" } } });
  assert.equal(app.run(`__opened`), 0, "no song yet");
  app.run(`S.song = {tracks: []}`);
  app.tick(1500);
  assert.equal(app.run(`__opened`), 1);
});
