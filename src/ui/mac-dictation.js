// The Mac's Whisper pass for the web Speak buttons (to-do #723; the native
// apps' DictationRefine, Roundhouse docs/transcribe.md). On an iPhone or iPad,
// while a Speak button listens, the microphone is also recorded (MediaRecorder,
// AAC in .m4a). At Stop, or at Send, the clip goes to the bridge's
// POST /v1/transcribe and Whisper's words replace the dictated part of the box,
// unless he edited the box since. The clip takes the road every bridge call
// takes (src/ask/relay.js: the page's fetch, so the Mac's address or the relay
// over this device's pairing), never one of its own. The rule, as in every native app:
//  - iPhone or iPad: use the Mac whenever it answers;
//  - on a Mac: never (Superwhisper does that job there);
//  - Mac asleep, unreachable, slow or failing: Apple's words stay, silently.
// No app imports: the browser, the bridge and the box come in as arguments
// (tests/mac-dictation.test.mjs). The glue is chrome.js's micMacBegin.

export const MD_TYPE = "application/x-nr-dictation";
export const MD_MIME = "audio/mp4"; // ftyp: what the bridge takes besides WAV; WebKit's MediaRecorder writes it
export const MD_MIN_SECONDS = 0.5; // shorter clips are not worth a round trip
// "1": this device could not record while recognising (the recognizer failed
// right after the recorder took the microphone), so it never records again
export const MD_OFF_KEY = "nr-dictation-mac-off";

// An iPhone or iPad, including an iPad whose Safari says "Macintosh".
export function mdIsIOS(nav) {
  const ua = String((nav && nav.userAgent) || ""), plat = String((nav && nav.platform) || "");
  if (/iPhone|iPad|iPod/.test(ua) || /iPhone|iPad|iPod/.test(plat)) return true;
  return /Mac/.test(plat) && +((nav && nav.maxTouchPoints) || 0) > 1;
}
// A Mac's own browser (or an iPad app running on a Mac: no touch points there).
export function mdIsMac(nav) {
  const ua = String((nav && nav.userAgent) || ""), plat = String((nav && nav.platform) || "");
  return (/Mac/.test(plat) || /Macintosh/.test(ua)) && !mdIsIOS(nav);
}
// The same budgets as the native apps (DictationRefine.wait). To the Mac's address: 5 s + 15% of the clip, at most
// 60 s. Through the relay the clip goes up in pieces of 1.8 kB, one relay message each, one after another (about
// 2.2 pieces a second of speech), so the wait grows with the clip: 10 s + 0.8 s a second, at most 120 s.
export function mdWait(seconds, relay) {
  const s = Math.max(0, +seconds || 0);
  return relay ? Math.min(120, 10 + 0.8 * s) : Math.min(60, 5 + 0.15 * s);
}

// Record for the Mac? Only on an iPhone or iPad, with a bridge that has
// answered, a recorder that writes .m4a, and the device not opted out.
export function mdWanted({nav, bridgeUrl, player, off, canRecord}) {
  return !player && !off && !!bridgeUrl && !!canRecord && mdIsIOS(nav) && !mdIsMac(nav);
}

// The upload body: one JSON line, "\n", then the audio bytes.
export function mdBody(meta, bytes) {
  const head = new TextEncoder().encode(JSON.stringify(meta) + "\n");
  const out = new Uint8Array(head.length + bytes.length);
  out.set(head, 0); out.set(bytes, head.length);
  return out;
}

// POST the clip. Whisper's text, or null for anything else (silence, no
// Whisper on that Mac, an error, no answer within mdWait): Apple's words stay.
// `road()` (optional) resolves to "relay" or "direct": the road this send will
// take, known before the wait starts because the wait depends on it.
export async function mdTranscribe({fetchFn, url, headers, app, bytes, seconds, apple, words, timeoutMs, road}) {
  let relay = false;
  try { relay = !!road && (await road()) === "relay"; } catch (err) { relay = false; }
  // The wait is this function's own race, not only the fetch's abort: a relayed call in flight does not end at an abort.
  const ctl = new AbortController();
  let timer = null;
  const gaveUp = new Promise(resolve => { timer = setTimeout(() => { ctl.abort(); resolve(null); }, timeoutMs != null ? timeoutMs : mdWait(seconds, relay) * 1000); });
  const asked = (async () => {
    const h = {};
    for (const [k, v] of Object.entries(headers || {})) if (!/^(content-type|x-nr-app)$/i.test(k)) h[k] = v; // the JSON content type would make it a 415
    h["content-type"] = MD_TYPE; h["x-nr-app"] = app || "night-roll";
    const r = await fetchFn(url + "/v1/transcribe", {method: "POST", headers: h, signal: ctl.signal,
      body: mdBody({words: words || [], apple: apple || "", app: app || "night-roll", seconds: +seconds || 0}, bytes)});
    if (!r || r.status !== 200) return null;
    const j = await r.json();
    const t = String((j && j.text) || "").trim();
    return t || null;
  })().catch(() => null);
  try { return await Promise.race([asked, gaveUp]); } finally { clearTimeout(timer); }
}

// The browser's recorder: resolves to {stop() → Promise<{bytes, seconds}|null>,
// cancel()}, or null (no recorder that writes .m4a, or no microphone).
export async function mdRecord({nav, Recorder, now}) {
  if (!Recorder || !nav || !nav.mediaDevices || !nav.mediaDevices.getUserMedia) return null;
  if (Recorder.isTypeSupported && !Recorder.isTypeSupported(MD_MIME)) return null;
  let stream;
  try { stream = await nav.mediaDevices.getUserMedia({audio: true}); } catch (err) { return null; }
  const release = () => { try { stream.getTracks().forEach(t => t.stop()); } catch (err) { /* gone */ } };
  let rec;
  try { rec = new Recorder(stream, {mimeType: MD_MIME, audioBitsPerSecond: 32000}); rec.start(); } catch (err) { release(); return null; }
  const t0 = now(), parts = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
  return {
    stop: () => new Promise(resolve => {
      const seconds = (now() - t0) / 1000;
      rec.onstop = async () => {
        release();
        try { resolve({bytes: new Uint8Array(await new Blob(parts, {type: MD_MIME}).arrayBuffer()), seconds}); } catch (err) { resolve(null); }
      };
      try { rec.stop(); } catch (err) { release(); resolve(null); }
    }),
    cancel: () => { rec.onstop = null; try { rec.stop(); } catch (err) { /* stopped */ } release(); },
  };
}

// One Speak's Mac pass. `recording` is mdRecord's promise; `upload(clip,
// apple)` resolves to Whisper's text or null; `render(text)` is the whole box
// with the Mac's words as the dictated part. Apple's results record what they
// wrote (`wrote`); once the Mac's words are in, Apple's late results are
// ignored (`macIn`). finish() is idempotent: Stop and Send share one upload.
export class MacDictation {
  constructor({box, recording, upload, render}) {
    this.box = box; this.recording = recording; this.upload = upload; this.render = render;
    this.shown = box ? box.value : ""; this.macIn = false; this.done = false; this.finishing = null;
  }
  wrote(v) { this.shown = v; }
  // Stop or Send: the clip goes up; resolves to the new box (applied) or null.
  finish() {
    if (this.finishing) return this.finishing;
    const apple = this.box ? this.box.value : "";
    this.finishing = (async () => {
      const r = await this.recording;
      if (!r || this.done) { if (r) r.cancel(); return null; }
      const clip = await r.stop();
      if (!clip || this.done || clip.seconds < MD_MIN_SECONDS) return null;
      const t = await this.upload(clip, apple);
      return t ? this.apply(t) : null;
    })().catch(() => null);
    return this.finishing;
  }
  // The Mac's words into the box, unless he edited it since (his edit wins).
  apply(text) {
    if (this.done || !this.box || this.box.value !== this.shown) return null;
    const v = this.render(text);
    this.box.value = v; this.shown = v; this.macIn = true;
    return v;
  }
  // Abandoned (Send without waiting, the box closed, a new Speak): nothing goes up.
  cancel() {
    this.done = true;
    Promise.resolve(this.recording).then(r => { if (r && !this.finishing) r.cancel(); }, () => {});
  }
}
