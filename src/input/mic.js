import { S } from "../state.js";
import { PLAYER } from "../edition.js";
import { ensureAudio } from "../audio/engine.js";
import { resumeAudio } from "../audio/engine.js";
import { audioSessionType } from "../platform/native.js";
import { nativeCall } from "../platform/native.js";
import { outputLatencySec } from "../audio/transport.js";
import { play } from "../audio/transport.js";
import { stop } from "../audio/transport.js";
import { met } from "../audio/metronome.js";
import { secToTick } from "../midi/parse.js";
import { tickToSec } from "../midi/parse.js";
import { editableSong } from "../model/song.js";
import { isComposition } from "../model/provenance.js";
import { isLocalDraft } from "../model/edits.js";
import { anchorFloorTick } from "../ui/note-editor.js";
import { setInfoImpl as setInfo } from "../ui/chrome.js";
import { appConfirmImpl as appConfirm } from "../ui/chrome.js";
import { importAudioFiles } from "../import/hub.js";
import { monoWavBytes } from "../import/capture.js";
import { setControl } from "../ui/controls.js";
import { setViewMode } from "../ui/chrome.js";
import { closeFileMenus } from "../ui/chrome.js";
import { beatTicks } from "../model/grid.js";

// ---------------------------------------------------------------- mic record (story #61)
// ● on a selected audio track records the microphone onto it; ＋∿ → "Record with the microphone" records onto a new
// track. Design and the alignment proof: docs/plans/2026-12-21-mic-record.md, NIGHT-ROLL.md "Mic record".
// Capture is an AudioWorklet in the app's own context, not MediaRecorder: every block it posts carries the context
// frame it was rendered at, so every sample has an exact context time and the take is cut to the song by arithmetic.
// The take then goes through importAudioFiles, the same door as a picked file (undo, save, Save's upload).
export const MIC_OK_KEY = "ff1roll-mic-ok"; // device flag: the reason sheet was answered and a stream opened once
export const MIC_TRIM_KEY = "ff1roll-mic-trim-ms"; // device pref: Settings › Other › Mic timing trim (ms)
export const MIC_MAX_SEC = 600; // the longest take (Q4): about 58 MB of 16-bit mono at 48 kHz
export const MIC_MIN_SEC = 0.2;
export const MIC_QUIET_PEAK = 0.005, MIC_QUIET_SEC = 2;
export const MIC_AGAIN = "＋∿ › Record with the microphone (or File › Record the microphone…)"; // the real way back in (UI review #4)
// the reason sheet (Apple's purpose string, in-app): "this track" only when there is one (UI review #13)
export function micReasonText(ti) {
  return "Night Roll records what the microphone hears onto " + (Number.isInteger(ti) ? "this track" : "a new audio track") +
    ". The recording stays on this device and is saved with your song, like a file you import. It is not sent anywhere else.";
}
// where the switch is, per device (UI review #4): the iPad/iPhone app, Safari on an iPad/iPhone, any other browser
export function micDevice() {
  try {
    const C = typeof window !== "undefined" && window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform()) return "app";
    const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  } catch (err) { /* no window: a browser */ }
  return "browser";
}
// appName: the app's name as the Settings app lists it (the shell's App.getInfo; "NR Web Dev" on a Debug build)
export function micBlockedText(dev, appName) {
  const where = dev === "app" ? "Open the Settings app › " + (appName || "Night Roll") + " and turn Microphone on"
    : dev === "ios" ? "Open the Settings app › Apps › Safari › Microphone and choose Allow (or tap ᴀA in the address bar › Website Settings)"
    : "Allow it for this site in the browser's site settings (the icon at the left of the address bar)";
  return "Night Roll isn't allowed to use the microphone. " + where + ", then come back and choose " + MIC_AGAIN + ".";
}
export const MIC_NONE = "No microphone was found. Plug one in (or pick one in the browser's site settings), then choose " + MIC_AGAIN + ".";
export const MIC_UNSUPPORTED = "This browser can't record audio. Use a current Chrome, Edge, Firefox or Safari.";

// ---- pure: latency, joining, alignment (tests/mic-record.test.mjs)
export function micTrimMs(raw) { // the trim pref: a number of ms, -200..200, else 0
  const v = Number(raw);
  return Number.isFinite(v) && raw !== null && raw !== "" ? Math.max(-200, Math.min(200, Math.round(v))) : 0;
}
// out: the output's latency (transport.js outputLatencySec, already sane); in: the track's reported input latency
// (getSettings().latency), believed only when a finite 0..1 s; trim: ms. lat = the delay from a song second being
// rendered to a player's answer to it reaching the graph.
export function micLatency(outLat, inLat, trimRaw) {
  const ok = v => Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0;
  const out = ok(outLat), inp = ok(inLat), trim = micTrimMs(trimRaw);
  return {out, in: inp, trim, lat: out + inp + trim / 1000};
}
// the input latency a take uses: the track's own figure when it gives one (Chrome, Firefox); else, in the iPad app's
// web view (WKWebView reports none), the shell's AVAudioSession inputLatency + IO buffer, asked once the stream is open
// (the session is play-and-record then): ask() → NowPlaying.latency's {sec, inSec}. An older shell answers no inSec: 0.
export async function micInputLatency(reported, native, ask) {
  const ok = v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
  if (ok(reported)) return reported;
  if (!native) return 0;
  try { const r = await ask(); return r && ok(r.inSec) ? r.inSec : 0; } catch (err) { return 0; }
}
// blocks [{frame, data}] (any order) → one timeline from the first block's frame; a gap between blocks is silence,
// so the take never shrinks; an overlap keeps the later block
export function micBlocksJoin(blocks) {
  if (!blocks.length) return {frame0: 0, data: new Float32Array(0)};
  const bs = blocks.slice().sort((a, b) => a.frame - b.frame);
  const frame0 = bs[0].frame;
  let end = frame0;
  for (const b of bs) end = Math.max(end, b.frame + b.data.length);
  const data = new Float32Array(end - frame0);
  for (const b of bs) data.set(b.data, b.frame - frame0);
  return {frame0, data};
}
// Sample k of the capture reached the graph at context time (frame0 + k) / sr. Song second fromSec renders at playT0
// and a player in time with it reaches the graph lat later, so capture sample `skip` belongs at fromSec. The clip is
// anchored at atSec (the grid tick at or before fromSec, review F1): `pad` zeros go in front so sample `pad` sits at
// fromSec. A capture that started late (skip < 0) pads more and drops nothing.
export function micAlign({frame0, sr, playT0, lat, fromSec, atSec}) {
  let skip = Math.round((playT0 + lat) * sr) - frame0;
  let pad = Math.max(0, Math.round((fromSec - atSec) * sr));
  if (skip < 0) { pad += -skip; skip = 0; }
  return {skip, pad};
}
// the kept samples: pad zeros, then the capture from skip on
export function micCut(joined, {skip, pad}) {
  const rest = joined.data.subarray(Math.min(skip, joined.data.length));
  const out = new Float32Array(pad + rest.length);
  out.set(rest, pad);
  return out;
}
export function micTakeName(d) { // take-YYYYMMDD-HHMMSS.wav: never a name an undone take had (review F2)
  const p = n => String(n).padStart(2, "0");
  return "take-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + ".wav";
}
export function micClock(sec) { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

// SERIALIZED (tools/split/check.mjs rule 7): shipped to the AudioWorkletGlobalScope by .toString(). Worklet names are
// read off globalThis, so nothing in it is a free identifier. Posts {frame, data} blocks of ~2048 frames, a new block
// at any jump in currentFrame; "stop" posts what is left and {flushed: true}, then ends the node.
export function nrMicProcessor() {
  const G = globalThis;
  class NrMic extends G.AudioWorkletProcessor {
    constructor() {
      super();
      this.buf = new Float32Array(2048); this.n = 0; this.f0 = 0; this.on = true;
      this.port.onmessage = e => { if (e.data === "stop") { this.send(); this.on = false; this.port.postMessage({flushed: true}); } };
    }
    send() {
      if (!this.n) return;
      const d = this.buf.slice(0, this.n);
      this.port.postMessage({frame: this.f0, data: d}, [d.buffer]);
      this.n = 0;
    }
    process(inputs) {
      if (!this.on) return false;
      const ch = inputs[0] && inputs[0][0];
      const f = G.currentFrame, len = ch ? ch.length : 128;
      if (this.n && this.f0 + this.n !== f) this.send();
      if (this.n + len > this.buf.length) this.send();
      if (!this.n) this.f0 = f;
      if (ch) this.buf.set(ch, this.n); else this.buf.fill(0, this.n, this.n + len);
      this.n += len;
      return true;
    }
  }
  G.registerProcessor("nr-mic", NrMic);
}

// ---- refusals
export function micEditable() { return !!S.song && editableSong() && (isComposition() || isLocalDraft()); }
export function micRefusal() { // why ● can't start a mic take now, or ""
  if (!S.song) return "open a song first — File → ＋ New song… or Open…";
  if (!micEditable()) return "recording works on your own songs — File → Save As… makes an editable copy";
  if (S.playRate !== 1) return "set the speed to 100% to record audio";
  return "";
}
export function micRecLabel() { // #recbtn says what ● will do with the track that is selected; a mic badge shows it (UI review #8)
  if (S.micTake) { setControl("recbtn", {aria: "Stop recording", title: "stop recording"}); return; } // a take runs (UI review r2 #4)
  const tr = S.song && S.song.tracks[S.selTrack];
  const mic = !!tr && tr.kind === "audio";
  setControl("recbtn", {aria: mic ? "Record the microphone onto " + (tr.name || "the selected audio track") : "Record onto the selected track",
    title: mic ? "record the microphone onto " + (tr.name || "this track") : "record onto the selected track"});
  const b = typeof document !== "undefined" && document.getElementById("recbtn");
  if (b && b.classList) b.classList.toggle("mic", mic);
}
// what the ∿ chip's selection says: ● is the microphone here (UI review #8)
export function micChipHint(ti) {
  const tr = S.song && S.song.tracks[ti];
  if (!tr || tr.kind !== "audio" || micRefusal()) return "";
  return (tr.name || "the track") + " ∿ selected · ● records the microphone here · tap the chip again to move or trim its pieces";
}
// the new track a take makes: mic 1, mic 2, … (UI review #9: "take" read badly in "added the take to take")
export function micNextTrackName() {
  const used = new Set(((S.song && S.song.tracks) || []).map(t => String(t.name || "").toLowerCase()));
  let n = 1;
  while (used.has("mic " + n)) n++;
  return "mic " + n;
}
// the input level next to ● while a take runs (UI review #2): the capture blocks' peak, falling back slowly
export function micMeter(v) {
  const el = typeof document !== "undefined" && document.getElementById("micmeter");
  if (!el || !el.classList) return;
  el.classList.toggle("on", v !== null);
  const bar = el.firstElementChild || el.firstChild;
  if (bar && bar.style) bar.style.height = v === null ? "0%" : Math.round(Math.min(1, Math.sqrt(Math.max(0, v))) * 100) + "%";
}
export function micOkFlag() { try { return localStorage.getItem(MIC_OK_KEY) === "1"; } catch (err) { return false; } }
export async function micPermState() { // "denied" | "granted" | "prompt" | "" — used only to skip the sheet when denied (F7)
  try { return navigator.permissions && navigator.permissions.query ? (await navigator.permissions.query({name: "microphone"})).state : ""; }
  catch (err) { return ""; }
}
export function micNotice(title, body) { return appConfirm(title, body, "Close", "", {single: true, plain: true}); }
// a refusal's notice and the status line that stays after it (UI review #3)
export function micRefused(kind) {
  if (kind === "blocked") {
    setInfo("microphone blocked — nothing was recorded");
    const dev = micDevice();
    if (dev !== "app") return micNotice("Microphone blocked", micBlockedText(dev));
    // the Settings app lists the app by its display name (Night Roll Web; NR Web Dev on a Debug build)
    return nativeCall("App", "getInfo", {}).then(r => r && r.name, () => "")
      .then(name => micNotice("Microphone blocked", micBlockedText(dev, name)));
  }
  else if (kind === "none") { setInfo("no microphone found — nothing was recorded"); micNotice("No microphone", MIC_NONE); }
  else { setInfo("this browser can't record audio — nothing was recorded"); micNotice("Can't record here", MIC_UNSUPPORTED); }
}

// ---- the take
// ● (or the ＋∿ menu row; ti null = a new track at commit). Order (plan "Order at ●"): refuse; wake the context inside
// the tap; reason sheet on first use; open the stream and the worklet; only then S.recording and play().
export async function micRecordTap(ti) {
  if (PLAYER) return;
  if (S.micTake) { micBusyTap(); return; }
  if (S.stemsOut) { setInfo("stems are rendering — record again when they are done, or cancel them in File → Download audio"); return; }
  S.audioReplaceTi = null; // a cancelled "Replace file…" picker leaves its target behind
  const why = micRefusal();
  if (why) { setInfo(why); return; }
  ensureAudio(); // before any await: the tap is still active, and a suspended context runs no worklet
  const woke = resumeAudio();
  const take = S.micTake = {opening: true, key: S.songKey, ti: Number.isInteger(ti) ? ti : null, ctx: null, stream: null, src: null,
    node: null, zero: null, blocks: [], frames: 0, peak: 0, quietFrom: 0, inLat: 0, lat: null, started: false, saving: false, timer: 0, flushed: null};
  setInfo("opening the microphone… tap record again to cancel");
  await woke;
  if (S.micTake !== take) return;
  if (!S.micTest && !micOkFlag()) {
    if (await micPermState() === "denied") { micAbort(""); micRefused("blocked"); return; }
    const yes = await appConfirm("Use the microphone?", micReasonText(take.ti), "Continue", "Not now", {plain: true});
    if (S.micTake !== take) return;
    if (!yes) { micAbort("not now — nothing was recorded"); return; }
  }
  try { await micOpen(take); }
  catch (err) {
    if (S.micTake === take) micAbort("");
    const name = err && err.name;
    if (name === "NotAllowedError" || name === "SecurityError") micRefused("blocked");
    else if (name === "NotFoundError" || name === "OverconstrainedError") micRefused("none");
    else if (name === "NotSupportedError") micRefused("unsupported");
    else setInfo("couldn't open the microphone: " + ((err && err.message) || err));
    return;
  }
  const gone = micGone(take);
  if (gone) { if (S.micTake === take) micAbort(gone); else micRelease(take); return; } // a newer take is not this one's to end
  take.opening = false;
  S.recording = true;
  S.recTake = [];
  document.getElementById("recbtn").classList.add("rec");
  await play(S.playCursor > 0 ? tickToSec(S.song, S.playCursor) : 0);
  if (S.micTake !== take) { if (S.playing && !S.recording) stop(); return; } // stopped or cancelled while play() woke up
  if (!S.playing || S.audio !== take.ctx || !S.recording) { micAbort("playback didn't start — nothing was recorded; tap ● again"); return; }
  // read AFTER play(): a ruler cycle moves the start to its top (F3), and the session change can move the latency (F9)
  const L = micLatency(S.micTest && Number.isFinite(S.micTest.outLat) ? S.micTest.outLat : outputLatencySec(), take.inLat, micTrimRaw());
  take.lat = L.lat; take.latParts = L;
  take.fromSec = S.playOffset; take.playT0 = S.playT0;
  take.at = anchorFloorTick(secToTick(S.song, take.fromSec));
  take.atSec = tickToSec(S.song, take.at);
  take.started = true;
  take.quietFrom = take.ctx.currentTime;
  take.beatSec = tickToSec(S.song, take.at + beatTicks()) - take.atSec; // the count-in's beat (speed is 100% here)
  // a count only when there is one to read: play()'s own ~0.1 s start lead is no count-in (UI review r2 #2)
  take.counted = take.playT0 - take.ctx.currentTime >= (take.beatSec > 0 ? take.beatSec : 0.5);
  micMeter(0);
  micRecLabel(); // ● now stops the take
  take.timer = setInterval(() => micTick(take), 100); // 100 ms: the count-in counts beats; the text is set only when it changes
  micTick(take);
}
export function micTrimRaw() { try { return localStorage.getItem(MIC_TRIM_KEY); } catch (err) { return null; } }
// what changed while the sheet or the browser's prompt was up: the take goes on only if nothing did (F4)
export function micGone(take) {
  if (S.micTake !== take) return "cancelled";
  if (S.songKey !== take.key) return "the song changed — nothing was recorded";
  if (take.ti !== null && (S.selTrack !== take.ti || !S.song.tracks[take.ti] || S.song.tracks[take.ti].kind !== "audio")) return "the selected track changed — nothing was recorded; tap ● again";
  if (!micEditable()) return "this song can't be recorded onto";
  if (S.playing) return "playback started — nothing was recorded; ● starts a take from a stop";
  if (S.audio !== take.ctx) return "the audio engine restarted — tap ● again";
  return "";
}
export function micBusyTap() { // ● or R while a take is opening (cancel) or being stored (refuse) (F4, F5)
  const take = S.micTake;
  if (take.saving) { setInfo("still saving the last take — a moment"); return; }
  if (take.opening) micAbort("cancelled — the microphone is closed");
}
export async function micOpen(take) {
  const ctx = S.audio;
  take.ctx = ctx;
  let src = null;
  if (S.micTest) { // the test seam: a node of the test's own (or none: the test feeds micOnBlock itself)
    take.inLat = S.micTest.inLat || 0;
    src = S.micTest.node || null;
  } else {
    const md = typeof navigator !== "undefined" && navigator.mediaDevices;
    if (!md || !md.getUserMedia || !ctx.audioWorklet || typeof AudioWorkletNode === "undefined") throw Object.assign(new Error("no capture"), {name: "NotSupportedError"});
    // music: no echo cancelling, noise gate or gain riding (each also adds a varying delay)
    const stream = await md.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1}});
    take.stream = stream;
    try { localStorage.setItem(MIC_OK_KEY, "1"); } catch (err) { /* private mode: the sheet asks again next time */ }
    if (S.micTake !== take) { micRelease(take); return; }
    const track = stream.getAudioTracks()[0];
    const st = track && track.getSettings ? track.getSettings() : {};
    take.inLat = st.latency;
    if (track) track.addEventListener("ended", () => { // the interface was unplugged: keep what was taken
      if (S.micTake !== take) return;
      if (take.started && S.recording) { setInfo("the microphone went away — the take so far is kept"); stop(); }
      else if (!take.saving) micAbort("the microphone went away — nothing was recorded"); // while saving, the blocks are already taken
    });
    src = ctx.createMediaStreamSource(stream);
  }
  audioSessionType("play-and-record"); // iPad web view: "playback" would silence the input (F9)
  if (!S.micTest) { // after the switch: the shell's input figure is 0 under "playback"
    take.inLat = await micInputLatency(take.inLat, micDevice() === "app", () => nativeCall("NowPlaying", "latency", {}));
    if (S.micTake !== take) { micRelease(take); return; }
  }
  if (src) {
    if (S.micWorkletCtx !== ctx) {
      const url = URL.createObjectURL(new Blob(["(" + nrMicProcessor.toString() + ")();"], {type: "text/javascript"}));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      S.micWorkletCtx = ctx;
    }
    if (S.micTake !== take) { micRelease(take); return; }
    const node = new AudioWorkletNode(ctx, "nr-mic", {numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers"});
    node.port.onmessage = e => micOnBlock(take, e.data);
    const zero = ctx.createGain(); // kept alive through the destination, silent: no monitoring (Q3)
    zero.gain.value = 0;
    src.connect(node); node.connect(zero); zero.connect(ctx.destination);
    take.src = src; take.node = node; take.zero = zero;
  }
}
export function micOnBlock(take, msg) {
  if (!msg) return;
  if (msg.flushed) { if (take.flushed) take.flushed(); return; }
  if (!msg.data || take.blocks === null) return;
  take.blocks.push({frame: msg.frame, data: msg.data});
  take.frames += msg.data.length;
  let pk = 0;
  for (let i = 0; i < msg.data.length; i += 4) { const v = Math.abs(msg.data[i]); if (v > pk) pk = v; }
  if (pk >= MIC_QUIET_PEAK && take.ctx) take.quietFrom = take.ctx.currentTime;
  take.level = Math.max(pk, (take.level || 0) * 0.8);
  if (take.started && !take.saving) micMeter(take.level);
}
export function micTick(take) { // the status line while the take runs (Q6), the quiet warning, and the 10-minute cap (Q4)
  if (S.micTake !== take || !take.started || take.saving) { clearInterval(take.timer); return; }
  const el = take.ctx.currentTime - take.playT0;
  if (el >= MIC_MAX_SEC) { setInfo("10 minutes is the longest take — stopped, and the take is kept"); stop(); return; }
  const t = micTickText(take, el, take.ctx.currentTime - take.quietFrom >= MIC_QUIET_SEC && el > 0);
  if (t !== take.shown) { take.shown = t; setInfo(t); }
}
// el < 0: the count-in bar, counted down in beats ("recording in 4… 3…"); no count words without one (UI review #10, #11)
export function micTickText(take, el, quiet) {
  const tr = take.ti !== null && S.song.tracks[take.ti];
  const onto = tr ? tr.name || "the track" : "a new track";
  if (el < 0 && take.counted) {
    const n = Math.max(1, Math.ceil(-el / (take.beatSec > 0 ? take.beatSec : 0.5) - 1e-6));
    return "recording in " + n + "… onto " + onto + " · tap Stop or record to cancel";
  }
  return "recording the microphone onto " + onto + " · " + micClock(el) + " · tap Stop or record to finish" +
    (quiet ? " · no sound is reaching the microphone" : "");
}
// close everything the take holds; the session goes back to playback while the click runs, else ambient (F9)
export function micRelease(take) {
  clearInterval(take.timer);
  micMeter(null);
  if (take.stream) { for (const t of take.stream.getTracks()) { try { t.stop(); } catch (err) { /* gone */ } } take.stream = null; }
  const own = take.src && !(S.micTest && take.src === S.micTest.node); // a test's node keeps its other connections
  if (take.src) { try { if (own) take.src.disconnect(); else take.src.disconnect(take.node); } catch (err) { /* gone */ } }
  for (const n of [take.node, take.zero]) { if (n) { try { n.disconnect(); } catch (err) { /* gone */ } } }
  take.src = take.node = take.zero = null;
  audioSessionType(S.playing || met.on ? "playback" : "ambient");
}
export function micAbort(msg) { // the take ends with nothing kept
  const take = S.micTake;
  if (!take) return;
  S.micTake = null;
  micRecLabel();
  take.blocks = null;
  if (take.node) { try { take.node.port.postMessage("stop"); } catch (err) { /* gone */ } }
  micRelease(take);
  if (S.recording) { S.recording = false; document.getElementById("recbtn").classList.remove("rec"); if (S.playing) stop(); }
  if (msg) setInfo(msg);
}
// stop() → recFinishImpl → here: the take is committed (async: flush, encode, store) and S.micTake stays set, with
// saving, until its clip is in — a ● meanwhile is refused (F5)
export function micFinish() {
  const take = S.micTake;
  if (!take || take.saving) return;
  if (!take.started) { micAbort(take.opening ? "cancelled — the microphone is closed" : ""); return; }
  take.saving = true;
  clearInterval(take.timer);
  setInfo("storing the take…");
  micCommit(take).catch(err => setInfo("the take couldn't be stored: " + ((err && err.message) || err)))
    .finally(() => { if (S.micTake === take) { S.micTake = null; micRecLabel(); } });
}
export async function micFlush(take) { // the worklet's last partial block, or give up after 500 ms
  if (!take.node) return;
  await new Promise(res => {
    const t = setTimeout(res, 500);
    take.flushed = () => { clearTimeout(t); res(); };
    try { take.node.port.postMessage("stop"); } catch (err) { clearTimeout(t); res(); }
  });
}
export async function micCommit(take) {
  await micFlush(take);
  micRelease(take);
  const sr = take.ctx.sampleRate;
  const joined = micBlocksJoin(take.blocks);
  take.blocks = null;
  const al = micAlign({frame0: joined.frame0, sr, playT0: take.playT0, lat: take.lat, fromSec: take.fromSec, atSec: take.atSec});
  const data = micCut(joined, al);
  if (data.length - al.pad < MIC_MIN_SEC * sr) { setInfo("the take was too short — nothing was added"); return; }
  take.cut = al;
  const bytes = monoWavBytes({sampleRate: sr, getChannelData: () => data});
  const n0 = S.song ? S.song.tracks.length : 0;
  await importAudioFiles([{name: micTakeName(new Date()), bytes, type: "audio/wav"}],
    {at: take.at, ontoTi: take.ti, key: take.key, noAlign: true, noGate: true, trackName: take.ti === null ? micNextTrackName() : undefined});
  micRecLabel();
  // a new track's take is a thin bar in Roll: show it where it can be seen and moved (UI review #5)
  if (take.ti === null && S.songKey === take.key && S.song && S.song.tracks.length > n0 && S.viewMode !== "tracks") setViewMode("tracks");
}
export function initMic() {
  // File › Record the microphone…: the menus' door to ＋∿ › Record with the microphone (UI review #1) — a new track
  document.getElementById("filemicrec").addEventListener("click", () => { closeFileMenus(); micRecordTap(null); });
  document.addEventListener("visibilitychange", () => { // iOS stops capture off-screen: end the take while it is whole
    if (!document.hidden || !S.micTake) return;
    if (S.micTake.started && S.recording) stop();
    else if (S.micTake.opening) micAbort("");
  });
}
