// tools/suno/remix.mjs — one remix, start to finish, over tools/suno/client.mjs: the song goes up, Suno makes covers of
// it in the asked style, and a version comes back as a file when it is asked for. One JSON file per remix in the
// helper's own folder, so the app can close, and the helper restart, while Suno works.
//
// Suno's input names are its published tool schemas (read 2026-12-17). Its answers have no published schema: every
// field is looked for by the names seen in the wild, and a miss says which names came back, never their values.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, existsSync, rmSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { SunoError, readJson, writePrivate } from "./client.mjs";

export const JOB_ID = /^[0-9a-f]{16}$/, CLIP_ID = /^[\w-]{1,128}$/;
export const NEEDED_TOOLS = ["audio-upload-create", "audio-upload-complete", "audio-wait", "audio-covers-create", "audio-download"];
export const KEEP_JOBS = 50;
const FORMATS = { mp3: "audio/mpeg", wav: "audio/wav" };
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (o, ...names) => { for (const n of names) if (isObj(o) && typeof o[n] === "string" && o[n]) return o[n]; return ""; };
const missing = (what, o) => new SunoError("shape", "Suno's answer had no " + what + " (it had: " + (Object.keys(o || {}).slice(0, 20).join(", ") || "nothing") + ")");

export function creditsLeft(usage) {
  const n = isObj(usage) && [usage.suno_account && usage.suno_account.credits_remaining, usage.credits_remaining].find(v => typeof v === "number");
  return typeof n === "number" ? n : null;
}
export function songUrl(v) { // only Suno's own song pages become a link in the app
  try { const u = new URL(v); return u.protocol === "https:" && (u.hostname === "suno.com" || u.hostname === "www.suno.com") ? u.origin + u.pathname : ""; } catch { return ""; }
}

export class Remixes {
  constructor({ client, dir, fetch: f = globalThis.fetch, pollMs = 3000, uploadMs = 45 * 60000, coverMs = 20 * 60000 }) {
    Object.assign(this, { client, dir, fetch: f, pollMs, uploadMs, coverMs });
    this.jobs = new Map();
    this.fetching = new Map(); // "<clip>.<format>" → the download under way: a second tap joins it instead of paying again
    mkdirSync(this.path("jobs"), { recursive: true, mode: 0o700 });
    mkdirSync(this.path("audio"), { recursive: true, mode: 0o700 });
    for (const name of readdirSync(this.path("jobs"))) {
      const j = name.endsWith(".json") && readJson(this.path("jobs", name));
      if (j && JOB_ID.test(j.id)) this.jobs.set(j.id, j);
    }
  }
  path(...p) { return path.join(this.dir, ...p); }
  save(job, patch) { Object.assign(job, patch); writePrivate(this.path("jobs", job.id + ".json"), JSON.stringify(job)); }
  list() { return [...this.jobs.values()].sort((a, b) => b.at - a.at); }
  get(id) { return this.jobs.get(id) || null; }
  wasRemoved(id) { return (readJson(this.path("removed.json")) || []).includes(id); }
  busy() { return this.list().some(j => j.state === "running"); }

  // after a restart: a remix Suno is already making is waited for again. One stopped before that has spent nothing; one
  // stopped while the request was on its way is not sent again, because nobody can tell whether Suno took it.
  resume() {
    for (const job of this.list()) if (job.state === "running") {
      if (job.step === "making" && job.versions.length) this.follow(job);
      else this.save(job, { state: "failed", error: job.step === "asking"
        ? "The helper stopped while it was asking Suno for the remix. Look in your Suno library before you send it again: it may have been made."
        : "The helper stopped before Suno made anything. No remix credits were used. Send it again." });
    }
  }
  start({ id, title, song, style, influence, bytes }) {
    if (this.busy()) throw new SunoError("busy", "A remix is already on its way. Wait for it to finish.");
    const job = { id: id || randomBytes(8).toString("hex"), at: Date.now(), title, song, style, influence, state: "running", step: "upload", versions: [], note: "", error: "" };
    this.jobs.set(job.id, job);
    this.save(job);
    for (const old of this.list().slice(KEEP_JOBS)) this.remove(old.id);
    this.running = this.make(job, bytes).catch(err => this.save(job, { state: "failed", error: String((err && err.message) || err) }));
    return job;
  }
  cancel(id) { // true: it stops before Suno is asked. false: too late, Suno has it
    const job = this.get(id);
    if (!job || job.state !== "running" || job.step === "asking" || job.step === "making") return false;
    this.save(job, { state: "cancelled" });
    return true;
  }
  remove(id) {
    const job = this.get(id);
    if (!job || job.state === "running") return false;
    this.jobs.delete(id);
    writePrivate(this.path("removed.json"), JSON.stringify([...(readJson(this.path("removed.json")) || []), id].slice(-1000))); // its id never starts another
    rmSync(this.path("jobs", id + ".json"), { force: true });
    for (const v of job.versions) for (const ext of Object.keys(FORMATS)) rmSync(this.path("audio", v.id + "." + ext), { force: true });
    return true;
  }

  async make(job, bytes) {
    const gone = () => job.state !== "running";
    const session = await this.client.call("audio-upload-create", { title: job.title });
    const inner = isObj(session.session) ? session.session : session;
    const sid = str(inner, "upload_session_id", "session_id", "upload_id", "id"), put = str(inner, "upload_url") || str(session, "upload_url");
    if (!sid || !put) throw missing("place to upload to", session);
    if (gone()) return;
    await this.put(put, bytes);
    bytes = null;
    if (gone()) return;
    this.save(job, { step: "listening" });
    const up = await this.client.call("audio-upload-complete", { id: sid, title: job.title });
    const source = str(isObj(up.clip) ? up.clip : up, "clip_id", "id") || str(session, "clip_id");
    if (!CLIP_ID.test(source)) throw missing("uploaded song", up);
    const [clip] = await this.wait([source], this.uploadMs, gone);
    if (gone()) return;
    if (clip.status !== "complete") throw new SunoError("upload", clip.error ? "Suno could not use the song: " + clip.error : "Suno is still reading the song after a long wait. Send it again later. No remix credits were used.");

    this.save(job, { step: "asking", source });
    const args = { id: source, style: job.style, title: job.title };
    let made;
    try { made = await this.client.call("audio-covers-create", { ...args, controls: { audio_influence: job.influence }, idempotency_key: "night-roll-" + job.id }); }
    catch (err) { // how close it stays needs a plan feature; without it the same remix is asked for at Suno's own setting
      if (!["forbidden", "feature_not_on_plan"].includes(err.code)) {
        if (["timeout", "cut_off", "unreachable"].includes(err.code)) throw new SunoError(err.code, err.message + ". Look in your Suno library before you send it again: the remix may have been made.");
        throw err;
      }
      made = await this.client.call("audio-covers-create", { ...args, idempotency_key: "night-roll-" + job.id + "-plain" });
      this.save(job, { note: "Your Suno plan doesn't let an app set how close the remix stays, so Suno chose." });
    }
    const ids = (Array.isArray(made.clip_ids) ? made.clip_ids : [str(made, "clip_id", "id")]).filter(id => CLIP_ID.test(id));
    if (!ids.length) throw missing("remix (it may still be in your Suno library)", made);
    this.save(job, { step: "making", versions: ids.map(id => ({ id, title: "", status: "making", url: "" })) });
    await this.finish(job);
  }
  follow(job) { this.running = this.finish(job).catch(err => this.save(job, { state: "failed", error: String((err && err.message) || err) })); }
  async finish(job) {
    const clips = await this.wait(job.versions.map(v => v.id), this.coverMs, () => false, clips => {
      this.save(job, { versions: job.versions.map(v => { const c = clips.get(v.id); return c ? { ...v, ...c } : v; }) });
    });
    const good = clips.filter(c => c.status === "complete").length;
    if (!good) throw new SunoError("cover", (clips.find(c => c.error) || {}).error ? "Suno could not make the remix: " + clips.find(c => c.error).error : "Suno is taking very long. The remix will be in your Suno library when it is ready.");
    this.save(job, { state: "done", step: "ready" });
  }
  // audio-wait until every clip is complete or failed. A failed read is tried again (reading spends nothing).
  async wait(ids, ms, gone, onRound) {
    const end = Date.now() + ms, latest = new Map(ids.map(id => [id, { id, status: "making", title: "", url: "", error: "" }]));
    for (let misses = 0; ;) {
      try {
        const r = await this.client.call("audio-wait", ids.length === 1 ? { id: ids[0], until: "complete" } : { ids, until: "complete" });
        misses = 0;
        for (const c of Array.isArray(r.clips) ? r.clips : [r]) if (isObj(c) && latest.has(c.id)) {
          const error = isObj(c.error) ? str(c.error, "message", "code") : str(c, "error", "error_message");
          latest.set(c.id, { id: c.id, title: str(c, "title"), url: songUrl(c.song_url), error: error.slice(0, 200),
            status: c.status === "complete" ? "complete" : c.status === "error" || (c.status === undefined && error) ? "failed" : "making" });
        }
        if (onRound) onRound(latest);
      } catch (err) { if (err.code === "signed_out" || ++misses >= 5) throw err; }
      const left = [...latest.values()].filter(c => c.status === "making");
      if (!left.length || gone() || Date.now() >= end) return [...latest.values()];
      await new Promise(r => setTimeout(r, this.pollMs));
    }
  }
  async put(address, bytes) { // the address is a key to one upload: never logged, never sent on
    const url = this.client.url(address, "upload address");
    let r;
    try { r = await this.fetch(String(url), { method: "PUT", body: bytes, redirect: "error", signal: AbortSignal.timeout(10 * 60000) }); }
    catch { throw new SunoError("upload", "The song could not be sent to Suno. No remix credits were used."); }
    if (!r.ok) throw new SunoError("upload", "Suno's storage refused the song (" + r.status + "). No remix credits were used.");
  }

  // a version as a file → {file, type}. Suno counts downloads by plan, so nothing is fetched until it is asked for, a
  // file is fetched once, and one that costs a download credit is asked for only with confirm (the person's own yes).
  async audio(job, clip, { format = "mp3", confirm = false } = {}) {
    const v = job.versions.find(x => x.id === clip);
    if (!v || v.status !== "complete" || !FORMATS[format]) throw new SunoError("not_found", "That version isn't ready.");
    const file = this.path("audio", clip + "." + format);
    if (existsSync(file)) return { bytes: readFileSync(file), type: FORMATS[format] };
    const key = clip + "." + format;
    if (!this.fetching.has(key)) this.fetching.set(key, this.fetchFile(clip, format, confirm, file).finally(() => this.fetching.delete(key)));
    return this.fetching.get(key);
  }
  async fetchFile(clip, format, confirm, file) {
    let address = "";
    for (const end = Date.now() + 90000; !address;) {
      const r = await this.client.call("audio-download", { id: clip, format, ...(confirm ? { confirm: true } : {}) });
      if (r.status === "requires_credit") throw new SunoError("needs_credit", "Suno asks a download credit for this file.");
      address = str(r, "url", "download_url", "audio_url", format + "_url");
      if (address) break;
      if (r.status !== "processing") throw missing("file", r);
      if (Date.now() > end) throw new SunoError("timeout", "Suno is still preparing the file. Try again in a minute.");
      await new Promise(res => setTimeout(res, this.pollMs));
    }
    let r;
    try { r = await this.fetch(String(this.client.url(address, "download address")), { signal: AbortSignal.timeout(5 * 60000) }); }
    catch (err) { if (err.code) throw err; throw new SunoError("unreachable", "The file could not be fetched from Suno. Try again."); }
    if (!r.ok) throw new SunoError("http", "Suno's file answered " + r.status + ". Try again.");
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length < 1000) throw new SunoError("shape", "Suno's file was empty. Try again.");
    writeFileSync(file + ".tmp", bytes, { mode: 0o600 });
    renameSync(file + ".tmp", file);
    return { bytes, type: FORMATS[format] };
  }
}
