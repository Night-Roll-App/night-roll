// tools/suno/addon.mjs — the Suno helper as an add-on of the Mac's bridge, for the iPad app (night-roll-ipad
// docs/plans/2026-12-28-suno-remix-ipad.md). The bridge has checked its key before a call gets here. /v1/suno/<x> goes on
// to the helper's /v1/<x> on this Mac. When no helper answers there (npm run suno in a terminal), this starts one, as a
// program of its own: a remix takes minutes and the bridge restarts often. The port is the lock, so one helper at a time
// holds the sign-in. `npm run suno -- --install <folder>` puts it there.
import http from "node:http";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { PORT } from "./helper.mjs";

// a small environment: never the bridge's own key
const startOwn = ctx => spawn(process.execPath, [join(ctx.dir, "helper.mjs")], { detached: true, stdio: "ignore",
  env: Object.fromEntries(["PATH", "HOME", "NR_SUNO_DIR"].filter(k => process.env[k]).map(k => [k, process.env[k]])) }).on("error", () => {}).unref();
export const isLocal = req => /^(::1|(::ffff:)?127\.)/.test(String(req.socket.remoteAddress || "::1"));
export default function create(ctx, { port = PORT, start = () => startOwn(ctx), local = isLocal } = {}) {
  let starting = null;
  const ask = (method, path, headers, from, onAnswer, onFail) => {
    const r = http.request({ host: "127.0.0.1", port, method, path, headers: { ...headers, origin: "http://localhost", "x-nr-suno": "1" } }, onAnswer);
    r.on("error", onFail);
    if (from) from.pipe(r); else r.end();
    return r;
  };
  const answers = () => new Promise(res => ask("OPTIONS", "/v1/status", {}, null, a => { a.resume(); res(a.statusCode === 204); }, () => res(false)));
  const helper = () => starting = starting || (async () => { // one look and one start for every call that waits
    if (await answers()) return;
    await start();
    for (let i = 0; i < 50; i++) { if (await answers()) return; await new Promise(r => setTimeout(r, 100)); }
    throw new Error("nothing answers on its port");
  })().finally(() => { starting = null; });
  return {
    status: () => ({ installed: true, assets: [] }),
    async handle(req, res, url, { json }) {
      const no = (status, message, code) => { req.resume(); if (res.headersSent) res.destroy(); else json(res, status, { error: { message, code } }); return true; };
      // a web page has an Origin, and a plain form can't send the header: only an app with the bridge's key gets through
      if (req.headers.origin !== undefined || req.headers["x-nr-suno"] !== "1") return no(403, "Only the Night Roll app may use this.", "forbidden");
      // what spends comes from the iPad itself: never from a program on this Mac or through the relay (both arrive from this Mac's own address)
      const path = url.pathname.slice("/v1/suno".length), spends = (req.method === "POST" && path === "/remixes") || url.searchParams.get("confirm") === "1";
      if (spends && local(req)) return no(403, "Only the Night Roll app on your iPad may spend Suno credits here.", "forbidden");
      if (path === "/connect") url.searchParams.set("open", "1"); // the sign-in address stays on this Mac
      try { await helper(); } catch (err) { ctx.log("the helper did not start: " + err.message); return no(502, "The Suno helper on the Mac did not start.", "helper"); }
      const headers = Object.fromEntries(["content-type", "content-length"].filter(k => req.headers[k]).map(k => [k, req.headers[k]]));
      await new Promise(done => {
        const up = ask(req.method, "/v1" + path + url.search, headers, req, a => {
          if (a.statusCode < 400) {
            res.writeHead(a.statusCode, { "content-type": a.headers["content-type"] || "application/json", "cache-control": "no-store" });
            a.pipe(res);
            return;
          }
          const parts = [];
          a.on("data", c => parts.push(c));
          a.on("end", () => { // the helper's {error, message}, in the bridge's own shape
            let j = {};
            try { j = JSON.parse(Buffer.concat(parts)); } catch { /* not the helper's own answer */ }
            no(a.statusCode, j.message || "The Suno helper answered " + a.statusCode + ".", j.error || "helper");
          });
        }, () => { if (!res.destroyed && !res.writableEnded) no(502, "The Suno helper on the Mac stopped answering.", "helper"); });
        res.on("close", () => { up.destroy(); done(); }); // also when the app went away: a half-sent song starts nothing
      });
      return true;
    },
  };
}
