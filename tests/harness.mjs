// Test harness: runs the app in a Node vm with a minimal DOM stub, so it can
// be tested with no build step (docs/split-plan.md §3.1): it loads
// src/main.js and its import graph as real vm.SourceTextModules in one
// context (needs node --experimental-vm-modules — package.json's test
// scripts carry the flag). run() sees every module's top-level names (and
// `S`'s fields) through a `with`-scope Proxy (§3.2), so the ~2,076 run()
// call sites written against the old one-file app work unedited. (The
// pre-cutover legacy path — the inline <script> run in the context — went
// with src/app.js in docs/split-phase2-plan.md step 13.)
//
// Event injection (2026-08-23): elements/document/window RECORD their
// listeners and expose dispatchEvent, so vm tests can drive the real pointer
// handlers with plain objects — the handlers only read data properties
// (clientX, pointerType, …), never PointerEvent internals. Timers are a fake
// clock (app.tick(ms) fires them and advances performance.now()), which makes
// the 230ms hold-to-grab dwell deterministic. WebAudio is the same inert fake
// the e2e suite injects. None of this touches index.html.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseModule } from "../tools/split/scope.mjs";
import { makeFakeIdb as makeFakeIdbLocal } from "./fake-idb.mjs";
import { sysText } from "../src/systems.js";

// local time reads the same on every machine (tools/run-tests.mjs pins it for the
// child too; this covers a direct `node --test` of a file that loads the app)
process.env.TZ = "UTC";
export { makeFakeIdb } from "./fake-idb.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function noop() {}

function ctx2dStub() {
  // canvas 2d context: any property settable, any method a no-op
  return new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : noop),
    set: (t, k, v) => ((t[k] = v), true),
  });
}

function listenable(el) {
  const listeners = new Map(); // type -> Set(handler)
  el.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  };
  el.removeEventListener = (type, fn) => listeners.get(type)?.delete(fn);
  el.dispatchEvent = (evt) => {
    evt.target ??= el;
    evt.currentTarget ??= el; // no bubbling in this stub, so it's always the dispatching element — real DOM's meaning for a direct (non-delegated) listener
    evt.preventDefault ??= noop;
    evt.stopPropagation ??= noop;
    let stopped = false;
    evt.stopImmediatePropagation = () => { stopped = true; };
    for (const fn of [...(listeners.get(evt.type) || [])]) { if (stopped) break; fn(evt); }
  };
  return el;
}

function makeClassList() {
  const set = new Set();
  return {
    add: (...ks) => ks.forEach(k => set.add(k)),
    remove: (...ks) => ks.forEach(k => set.delete(k)),
    toggle: (k, force) => {
      const on = force === undefined ? !set.has(k) : !!force;
      on ? set.add(k) : set.delete(k);
      return on;
    },
    contains: (k) => set.has(k),
  };
}

// a plain {} let every existing test read/write style.paddingRight etc.
// directly, but the window manager (build steps 1-2) sets CSS custom
// properties (--dr-w) via the real setProperty()/getPropertyValue() API —
// unlike a normal IDL property, those are NOT reflected by a bare object
// key, so the stub needs the same three methods a real CSSStyleDeclaration
// has, backed by the same plain object every other style read/write uses.
function makeStyle() {
  const store = {};
  return new Proxy(store, {
    get: (t, k) => (k === "setProperty" ? (name, v) => { t[name] = v; }
      : k === "getPropertyValue" ? (name) => (t[name] !== undefined ? String(t[name]) : "")
      : k === "removeProperty" ? (name) => { const old = t[name]; delete t[name]; return old === undefined ? "" : String(old); }
      : t[k]),
    set: (t, k, v) => ((t[k] = v), true),
  });
}

// the ids whose tag in index.html carries the bare `hidden` attribute
const HIDDEN_IDS = new Set([...readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/<\w+((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*>/g)]
  .filter(m => /\shidden(?=\s|$)/.test(m[1].replace(/"[^"]*"/g, '""'))).map(m => (m[1].match(/\sid="([^"]+)"/) || [])[1]).filter(Boolean));

function makeEl() {
  // real attribute store (2026-09-30, VoiceOver first pass): aria-label/
  // aria-pressed/role/etc. are set via setAttribute in app code, not as IDL
  // properties like textContent/value, so a vm test asserting on them needs
  // setAttribute to actually stick rather than the old no-op — nothing
  // before this read attributes back (no .getAttribute( in index.html), so
  // this is purely additive.
  const attrs = new Map();
  const el = listenable({
    children: [],
    style: makeStyle(),
    dataset: {},
    classList: makeClassList(),
    value: "",
    placeholder: "",
    disabled: false,
    tabIndex: 0,
    width: 0,
    height: 0,
    clientWidth: 800,
    clientHeight: 600,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    hasAttribute(k) { return attrs.has(k); },
    removeAttribute(k) { attrs.delete(k); },
    // Node.contains over the stub tree — the document-level tap-away closers
    // (popovers, the note menu) ask it of every synthetic pointerdown
    contains(c) { return c === el || el.children.some(k => k && typeof k.contains === "function" && k.contains(c)); },
    setPointerCapture: noop,
    releasePointerCapture: noop,
    focus: noop,
    appendChild(c) { el.children.push(c); c._parent = el; return c; },
    append(...cs) { el.children.push(...cs); cs.forEach(c => { if (c) c._parent = el; }); },
    prepend(...cs) { el.children.unshift(...cs); cs.forEach(c => { if (c) c._parent = el; }); },
    querySelectorAll: () => [],
    cloneNode: () => makeEl(),
    getContext: () => ctx2dStub(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  });
  // a real innerHTML assignment replaces the whole subtree — the Mixer (and
  // anything else that queries .children after a re-render, e.g. `wrap.innerHTML
  // = ""; tracks.forEach(t => wrap.appendChild(...))`) needs that reflected here
  // too, not just the string kept for its own sake; a bare data property left
  // .children stale across a second render. It also derives a plain-text
  // `_textContent` (tags stripped) — icon audit, 2026-10-02: a button built as
  // `iconSvg(name) + label` (an svg + plain text, no wrapping element) is now
  // common, and a real browser's .textContent reads straight through the svg
  // to that label; this stub has no real tree to walk, so it approximates
  // with a tag-strip. Good enough for this app's actual innerHTML shapes
  // (svg/span wrappers around real text, never markup that LOOKS like a tag
  // inside the visible text itself).
  let _innerHTML = "";
  let _textContent = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => _innerHTML,
    set: (v) => { _innerHTML = v; _textContent = String(v).replace(/<[^>]*>/g, ""); el.children = []; },
  });
  // same reasoning as innerHTML above (2026-10-01): a real `el.textContent =
  // "…"` replaces every child node too — renderSyncPending's own clear
  // (`box.textContent = ""`) relied on that and, as a bare data property,
  // silently left `.children` to accumulate across repeated renders
  Object.defineProperty(el, "textContent", {
    get: () => _textContent,
    set: (v) => { _textContent = v; el.children = []; },
  });
  // <select>.options (2026-09-30, the ✎ Edit sheet's folder picker):
  // index.html reads `.options` on every <select> stub (findsel, fsfolder,
  // the AI model/target pickers) — a live alias onto the same .children
  // array appendChild already fills, same as a real HTMLOptionsCollection
  // for every use this app makes of it (.length, indexing, spreading).
  Object.defineProperty(el, "options", { get: () => el.children });
  el.select = noop; // input.select(): nothing to select in a stub
  el.click = () => el.dispatchEvent({ type: "click" });
  el.remove = () => { if (el._parent) { const i = el._parent.children.indexOf(el); if (i >= 0) el._parent.children.splice(i, 1); } };
  return el;
}

// inert WebAudio (ported from tests/e2e/helpers.mjs — keep the two in step)
function fakeAudio(clock) {
  const param = () => ({ value: 0, setValueAtTime() {}, cancelScheduledValues() {},
    linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() { return node(); }, disconnect() {}, start() {}, stop() {},
    gain: param(), frequency: param(), buffer: null, type: "sine", playbackRate: param(), detune: param(), // chipStart/chipStreamScheduleChunk set playbackRate on a buffer source; the synth bends detune (MIDI pitch bend)
    addEventListener() {}, setPeriodicWave() {} });
  return class FakeCtx {
    constructor() { this.state = "running"; this.sampleRate = 44100; this.destination = node(); }
    get currentTime() { return clock.now() / 1000; }
    resume() { return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(ch, len) { return { numberOfChannels: ch, length: len, getChannelData: () => new Float32Array(len || 1), copyToChannel() {} }; }
    createStereoPanner() { const n = node(); n.pan = param(); return n; }
    createPeriodicWave() { return {}; }
    createConvolver() { return node(); } // the CC91 reverb bus (audio/engine.js reverbIn)
    // the "strings" and "bell" voices filter; without this a preview on them throws
    createBiquadFilter() { const n = node(); n.frequency = param(); n.Q = param(); n.detune = param(); return n; }
    createDynamicsCompressor() { const n = node(); n.threshold = param(); n.knee = param();
      n.ratio = param(); n.attack = param(); n.release = param(); return n; }
    createWaveShaper() { const n = node(); n.curve = null; n.oversample = "none"; return n; } // the Mixer's limiter ceiling (audio/fx.js, #62)
    // the Retro Scopes' tap delay (player/scopes.js): its own delayTime keeps what was set, so a test can read the figure
    createChannelSplitter() { return node(); } // a stems run's 4-channel mix pass (audio/bounce.js bounceTap)
    createChannelMerger() { return node(); }
    createDelay(max = 1) { const n = node(); n.maxDelayTime = max; n.delayTime = { value: 0, setValueAtTime(v) { this.value = v; } }; return n; }
    createMediaStreamDestination() { return { stream: {} }; }
    decodeAudioData() { return Promise.resolve({ getChannelData: () => new Float32Array(1),
      duration: 0.01, length: 1, sampleRate: 44100 }); }
    // the Mixer's per-track/master meters (ensureMixerMeters): silence in,
    // silence out — getByteTimeDomainData fills the DC midpoint (128), same
    // as a real analyser reading true silence, so mixerMeterRms() reads 0
    createAnalyser() {
      const n = node();
      n.fftSize = 2048;
      n.frequencyBinCount = 1024;
      n.getByteTimeDomainData = (buf) => buf.fill(128);
      n.getByteFrequencyData = (buf) => buf.fill(0);
      return n;
    }
  };
}

// OfflineAudioContext is real (and cheap — no audio device) in every browser
// the app actually ships to, so it's on by default here too: renderSongOffline
// (Download audio's offline bounce) picks it up the same way live code does. A
// test that needs the "no OfflineAudioContext" fallback branch deletes
// window.OfflineAudioContext/webkitOfflineAudioContext for its own duration
// and restores it after. Not mirrored to tests/e2e/helpers.mjs: headless
// Chromium's own OfflineAudioContext already works with no audio device, so
// e2e never needed a fake one.
function fakeOfflineAudio(FakeCtx) {
  return class FakeOfflineCtx extends FakeCtx {
    constructor(channels = 2, length = 1, sampleRate = 44100) {
      super();
      this._channels = channels; this._length = Math.max(1, length); this.sampleRate = sampleRate;
    }
    startRendering() {
      const {_channels: numberOfChannels, _length: length, sampleRate} = this;
      return Promise.resolve({ numberOfChannels, length, sampleRate,
        getChannelData: () => new Float32Array(length) });
    }
  };
}

// Everything BOTH modes share: the fake DOM/clock/audio and the sandbox
// object a vm.Context is built from. Doesn't touch index.html or src/ at all.
function buildRuntime(opts = {}) {
  const elements = new Map();
  const store = new Map();
  // Learning/Normal mode (P0): the existing suite predates modes and exercises
  // Learning behavior throughout, so createApp() with NO explicit storage
  // pins ff1roll-mode=learning up front — same effect as "this device already
  // has Night Roll prefs" without depending on the migration heuristic. A
  // test that wants to exercise the migration itself (or Normal mode) passes
  // its own `storage`, which skips this default entirely.
  if (!opts.storage) store.set("ff1roll-mode", "learning");
  for (const [k, v] of Object.entries(opts.storage || {})) store.set(k, String(v)); // keys present BEFORE boot: the migrations run against them
  const lsWrites = [];
  const rtTrap = {fn: null}; // set by createAppModule once the song store's module is loaded
  const lsUsed = () => { let n = 0; for (const [k, v] of store) n += k.length + v.length; return n; };

  // fake clock: setTimeout/performance.now share one timeline; tick(ms) fires
  // due timers in order (the dwell tests depend on exact ordering)
  let vnow = 0, timerId = 1;
  const timers = new Map(); // id -> {at, fn}
  const clock = { now: () => vnow };
  function tick(ms) {
    const until = vnow + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= until && (!next || t.at < next.t.at)) next = { id, t };
      if (!next) break;
      vnow = Math.max(vnow, next.t.at);
      timers.delete(next.id);
      next.t.fn();
    }
    vnow = until;
  }

  const documentEl = listenable({
    documentElement: makeEl(),
    // NO `body` and NO `querySelectorAll` here, on purpose: several boot-time
    // blocks (sheetDrag's `!document.body` check; SHEET_TOP's own
    // `typeof document.querySelectorAll === "function"` check, explicitly
    // commented "vm harness stubs document") use their ABSENCE as the
    // "are we in the vm harness" sentinel. Giving document a real body
    // silently turned both on and crashed boot on MutationObserver /
    // unstubbed querySelector — this cost real time to trace, so: don't.
    getElementById(id) {
      // .id matches a real DOM element's own id attribute — the window
      // manager's Phase B tab groups read an element's `.id` back (to match
      // it against wm[side].ids) the same way a real browser would
      // `hidden` too: false unless index.html starts it hidden (a popover that
      // reads as open swallowed the first Escape, 2026-12-26)
      if (!elements.has(id)) { const el = makeEl(); el.id = id; el.hidden = HIDDEN_IDS.has(id); elements.set(id, el); }
      return elements.get(id);
    },
    createElement: () => makeEl(),
    createTextNode: (t) => ({ text: t }),
  });
  const windowEl = listenable({ devicePixelRatio: 1, ...(opts.window || {}) }); // opts.window: flags a page sets before its modules run (the app's document-start scripts)
  const FakeCtx = fakeAudio(clock);
  windowEl.AudioContext = FakeCtx;
  windowEl.webkitAudioContext = FakeCtx;
  const FakeOfflineCtx = fakeOfflineAudio(FakeCtx);
  windowEl.OfflineAudioContext = FakeOfflineCtx;
  windowEl.webkitOfflineAudioContext = FakeOfflineCtx;

  const sandbox = {
    console,
    document: documentEl,
    window: windowEl,
    // Proxy so Object.keys(localStorage) enumerates stored keys, like the real
    // thing (draftKeys/dirtySongs scan that way)
    // opts.lsLimit: a size limit counted as WebKit counts it (characters of keys + values); a write past it throws
    // QuotaExceededError. Every setItem/removeItem key is logged in lsWrites (the replay counts writes to moved keys).
    localStorage: new Proxy({
      getItem: (k) => { if (rtTrap.fn) rtTrap.fn(k, "read"); return store.has(k) ? store.get(k) : null; },
      setItem: (k, v) => {
        k = String(k); v = String(v);
        if (rtTrap.fn) rtTrap.fn(k, "write");
        lsWrites.push(k);
        if (opts.lsLimit) {
          const old = store.has(k) ? k.length + store.get(k).length : 0;
          if (lsUsed() - old + k.length + v.length > opts.lsLimit) { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }
        }
        store.set(k, v);
      },
      removeItem: (k) => { if (rtTrap.fn) rtTrap.fn(String(k), "remove"); lsWrites.push(String(k)); store.delete(k); },
    }, {
      ownKeys: (t) => [...Object.keys(t), ...store.keys()],
      getOwnPropertyDescriptor: (t, k) => store.has(k)
        ? { enumerable: true, configurable: true, value: store.get(k) }
        : Object.getOwnPropertyDescriptor(t, k),
    }),
    getComputedStyle: () => ({ getPropertyValue: () => "#000" }),
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: noop,
    // intervals are a no-op unless a test opts in (opts.intervals): most suites
    // would otherwise run every app poller; the transport tests need the scheduler
    setInterval: opts.intervals ? (fn, ms = 0) => { const id = timerId++; const step = Math.max(1, ms);
      const arm = at => timers.set(id, { at, fn: () => { arm(at + step); fn(); } }); arm(vnow + step); return id; } : () => 0,
    clearInterval: opts.intervals ? (id) => timers.delete(id) : noop,
    setTimeout: (fn, ms = 0) => { const id = timerId++; timers.set(id, { at: vnow + ms, fn }); return id; },
    clearTimeout: (id) => timers.delete(id),
    performance: { now: () => vnow },
    Event: class { constructor(type) { this.type = type; } },
    fetch: () => Promise.reject(new Error("no network in tests")),
    AbortController,
    navigator: {},
    TextDecoder,
    TextEncoder,
    atob: (b) => Buffer.from(b, "base64").toString("binary"),
    URL,
    Blob,
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    Math, JSON, // share so test-side values compare cleanly
  };
  // opts.idb: a fake IndexedDB (tests/fake-idb.mjs makeFakeIdb()) — pass the same one to the next createApp for a
  // relaunch on the same device. Without it the app has no indexedDB at all, as before.
  if (opts.vex) sandbox.Vex = opts.vex; // the real VexFlow, for a test that draws the score (without it the app has none, as before)
  if (opts.idb) { sandbox.indexedDB = opts.idb.indexedDB; sandbox.IDBKeyRange = opts.idb.IDBKeyRange; }
  return {
    sandbox,
    /** The in-memory localStorage backing store (for asserting persistence). */
    store,
    lsWrites,
    rtTrap,
    /** Advance the fake clock, firing due setTimeout callbacks in order. */
    tick,
    /** Element stub by id (same instance the app holds). */
    el: (id) => documentEl.getElementById(id),
    /** Dispatch a plain event object on an element / document / window. */
    dispatch: (id, evt) => documentEl.getElementById(id).dispatchEvent(evt),
    docDispatch: (evt) => documentEl.dispatchEvent(evt),
    winDispatch: (evt) => windowEl.dispatchEvent(evt),
  };
}

/** Builds a fresh app (vm context + module graph) and returns the handle
 *  every test and tool already uses. ASYNC (docs/split-plan.md §3.1:
 *  vm.SourceTextModule#link is async in Node 22/23), so every call site is
 *  `await createApp(...)`. `opts.root` lets a test boot a different app tree
 *  (e.g. the packaged iPad/Pages output under dist/), defaulting to this
 *  repo's root. */
export async function createApp(opts = {}) {
  return createAppModule(opts, opts.root || ROOT);
}

// ---- module mode (docs/split-plan.md §3.1-3.2) ---------------------------

/** A module's own top-level declared names, each {name, mutable} — `const`
 *  is not mutable (no setter); function/class declarations and `let`/`var`
 *  are (ES modules allow reassigning a top-level function/class binding,
 *  same as `let`). Imports are deliberately excluded: the DECLARING module's
 *  footer is the one tests rebind through (§3.2 — "rebinding works across
 *  modules" via the live import binding), not every module that imports it. */
function moduleMeta(source, abs) {
  const { ast } = parseModule(source, abs);
  const names = [];
  for (const raw of ast.body) {
    // every top-level declaration the mover produces is `export`ed (the
    // app's convention — §1), so unwrap ExportNamedDeclaration the same way
    // scope.declaredNames does; an un-exported top-level binding (true only
    // of pre-0b fixtures/tests, never of real moved code) is still found.
    const node = raw.type === "ExportNamedDeclaration" && raw.declaration ? raw.declaration : raw;
    if (node.type === "FunctionDeclaration" && node.id) names.push({ name: node.id.name, mutable: true });
    else if (node.type === "ClassDeclaration" && node.id) names.push({ name: node.id.name, mutable: true });
    else if (node.type === "VariableDeclaration")
      for (const d of node.declarations) if (d.id.type === "Identifier") names.push({ name: d.id.name, mutable: node.kind !== "const" });
  }
  return { names };
}

/** The `;export const __nr$ = {get: {...}, set: {...}};` footer (§3.2) —
 *  bare references inside it resolve to the module's OWN top-level bindings
 *  because it's appended to that module's own source text before parsing. */
function footerForMeta(meta) {
  if (!meta.names.length) return "";
  const gets = meta.names.map(({ name }) => `${JSON.stringify(name)}: () => ${name}`).join(", ");
  const sets = meta.names.filter(n => n.mutable).map(({ name }) => `${JSON.stringify(name)}: (v) => (${name} = v)`).join(", ");
  return `\n;export const __nr$ = {get: {${gets}}, set: {${sets}}};\n`;
}

/** Reads a src/ file, applying the edition swap (§3.1) only to edition.js. */
function readSrcFile(abs, opts) {
  let source = readFileSync(abs, "utf8");
  if (!/[\\/]edition\.js$/.test(abs)) return source;
  if (opts.edition) source = source.replace(/export const EDITION = "[^"]*";/, `export const EDITION = "${opts.edition}";`);
  // the store build's Settings → AI switch (tools/package.mjs --store), on its own: a test may set it with or without an edition
  if (opts.simpleAI !== undefined) source = source.replace(/export const SIMPLE_AI = (true|false);/, `export const SIMPLE_AI = ${!!opts.simpleAI};`);
  // the system-names switch (src/systems.js, tools/package.mjs --plain-names)
  if (opts.webFind !== undefined) source = source.replace(/export const WEB_FIND = (true|false);/, `export const WEB_FIND = ${!!opts.webFind};`); // Find a game's web search
  if (opts.consoleNames !== undefined) source = source.replace(/export const CONSOLE_NAMES = (true|false);/, `export const CONSOLE_NAMES = ${!!opts.consoleNames};`);
  return source;
}

/** `scopeProxy(mods, metaByAbs)` (§3.2): has()/get()/set() resolve a bare
 *  name to S's matching field (once state.js exists, step 1+) or to the
 *  declaring module's footer accessor; everything else falls through to the
 *  `with`-block's outer scope, i.e. the vm context's real globals. */
function scopeProxy(mods, metaByAbs) {
  const ownerOf = new Map(); // top-level name -> owning module's abs path
  for (const [abs, meta] of metaByAbs) for (const { name } of meta.names) ownerOf.set(name, abs);
  let stateAbs; // lazy + cached: found on first use, once any module evaluates `S`
  const findStateAbs = () => (stateAbs === undefined ? (stateAbs = ownerOf.get("S") ?? null) : stateAbs);
  const stateObj = () => { const abs = findStateAbs(); return abs ? mods.get(abs).namespace.S : null; };
  return new Proxy({}, {
    has(_, n) {
      if (typeof n !== "string") return false;
      const S = stateObj();
      if (S && Object.prototype.hasOwnProperty.call(S, n)) return true;
      return ownerOf.has(n);
    },
    get(_, n) {
      if (n === Symbol.unscopables || typeof n !== "string") return undefined; // with() reads this once per block
      const S = stateObj();
      if (S && Object.prototype.hasOwnProperty.call(S, n)) return S[n];
      const abs = ownerOf.get(n);
      return abs === undefined ? undefined : mods.get(abs).namespace.__nr$.get[n]();
    },
    set(_, n, v) {
      const S = stateObj();
      if (S && Object.prototype.hasOwnProperty.call(S, n)) { S[n] = v; return true; }
      const abs = ownerOf.get(n);
      if (abs === undefined) throw new ReferenceError(`${n} is not defined`);
      const info = metaByAbs.get(abs).names.find(x => x.name === n);
      if (!info?.mutable) throw new TypeError(`"${n}" is const in ${path.basename(abs)}`);
      mods.get(abs).namespace.__nr$.set[n](v);
      // A hooks.js port (docs/split-phase2-plan.md §1 M1: "every test's
      // run("setInfo = …") rebinds the port and all importers see it"): a
      // SAME-layer caller may not use the port (check.mjs rule 10) and imports
      // the body as `XImpl as X` instead, so the body is rebound too or the
      // stub never reaches it (phase 2 step 8: appConfirm stubbed, the real
      // confirm sheet awaited a tap forever from import/hub.js). The reverse
      // needs nothing - wire.js forwards through the live import binding, so
      // `XImpl = f` already reaches every port caller.
      if (/[\\/]hooks\.js$/.test(abs)) {
        const implAbs = ownerOf.get(n + "Impl");
        const implInfo = implAbs === undefined ? null : metaByAbs.get(implAbs).names.find(x => x.name === n + "Impl");
        if (implInfo?.mutable) mods.get(implAbs).namespace.__nr$.set[n + "Impl"](v);
      }
      return true;
    },
  });
}

async function createAppModule(opts, root) {
  if (typeof vm.SourceTextModule !== "function")
    throw new Error("vm.SourceTextModule is missing — run node with --experimental-vm-modules (package.json's test scripts already carry it; tools/vm-flag.mjs re-execs a direct `node tools/x.mjs` invocation with it)");
  // the Retro Player runs on a fake IndexedDB by default, as on a device (its song list lives there): opts.idb = false
  // for a Player with no IndexedDB at all (the song store off, localStorage as before)
  if (opts.edition === "player" && opts.idb === undefined) opts = {...opts, idb: makeFakeIdbLocal()};
  const rt = buildRuntime(opts);
  const context = vm.createContext(rt.sandbox);
  const mods = new Map(); // abs path -> vm.SourceTextModule
  const metaByAbs = new Map(); // abs path -> {names}
  const load = (abs) => {
    const existing = mods.get(abs);
    if (existing) return existing;
    const source = readSrcFile(abs, opts);
    const meta = moduleMeta(source, abs);
    metaByAbs.set(abs, meta);
    const mod = new vm.SourceTextModule(source + footerForMeta(meta), { context, identifier: pathToFileURL(abs).href });
    mods.set(abs, mod);
    return mod;
  };
  const entry = load(path.join(root, "src/main.js"));
  await entry.link((specifier, referencingModule) => load(fileURLToPath(new URL(specifier, referencingModule.identifier))));
  context.__nrScope = scopeProxy(mods, metaByAbs);
  entry.evaluate(); // NOT awaited: synchronous for modules without top-level await (true of this app) — boot keeps going in microtasks exactly as it does today
  const run = (code) => vm.runInContext("with (__nrScope) {\n" + code + "\n}", context);
  // The song store's trap (docs/plans/2026-12-03-retro-stub-store.md §7.1): once it is live, a direct localStorage call
  // on a moved key throws — such a call would read the frozen old copy or write where nothing reads. kvRawScan (the
  // named reader of the old copy) is let through. opts.trap = false turns it off.
  const ssAbs = [...mods.keys()].find(a => /[\\/]platform[\\/]songstore\.js$/.test(a));
  if (ssAbs && opts.trap !== false) {
    const ns = mods.get(ssAbs).namespace;
    const S = mods.get([...mods.keys()].find(a => /[\\/]src[\\/]state\.js$/.test(a))).namespace.S;
    rt.rtTrap.fn = (k, op) => { // reads S.kv as it is (kvState would build it)
      if (!S.kv || S.kv.mode !== "live" || S.kv.rawDepth || !ns.kvMoves(k)) return;
      throw new Error("direct localStorage " + op + " of a moved key while the song store is live: " + k + " (use songLS)");
    };
  }
  // a Player test's first line must not run while the store is still opening (opts.awaitStore = false: a test that
  // drives the opening itself — a hung or killed store)
  if (opts.edition === "player" && opts.idb && opts.awaitStore !== false) await run("kvOpen()");
  return {
    context,
    run,
    store: rt.store, lsWrites: rt.lsWrites, tick: rt.tick, el: rt.el,
    dispatch: rt.dispatch, docDispatch: rt.docDispatch, winDispatch: rt.winDispatch,
  };
}

/** Every stylesheet index.html links, concatenated in link order (docs/
 *  split-plan.md §4 step 16: the CSS left index.html for css/app.css) — what
 *  a test that greps the app's CSS should search. Empty when index.html
 *  links none (the split fixture). A linked sheet that is missing throws:
 *  that is the unstyled-app bug tools/package.mjs's guard exists for. */
export function appCss(root = ROOT) {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  return [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => readFileSync(path.join(root, m[1]), "utf8")).join("\n");
}

/** The Help sheet's body — help/help.html, the eight .hsec sections that
 *  src/ui/notes.js fetches into #helpbody (docs/plans/2026-10-04-help-out.md).
 *  Empty string when the file is absent (a fixture tree). */
export function helpBody(root = ROOT) {
  const p = path.join(root, "help", "help.html");
  return existsSync(p) ? sysText(readFileSync(p, "utf8")) : ""; // {{nes}} … as the reader sees them (src/systems.js)
}

/** The whole Help sheet as a test should grep it: index.html's frame (the
 *  #helpsheet overlay up to where #viewsheet begins — title, #helptabs with
 *  the tab labels, the Full-manual link) followed by helpBody(). The FEATURES
 *  drift guard reads this: its keywords live in both halves. */
export function helpSource(root = ROOT) {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const m = html.match(/id="helpsheet"[\s\S]*?id="viewsheet"/);
  return (m ? m[0] : "") + "\n" + helpBody(root);
}

/** index.html, its stylesheets (appCss), the Help body (helpBody) and every
 *  src/**\/*.js concatenated (§3.3) — what a test that greps the app's
 *  source should search, instead of index.html alone, once code has started
 *  moving out into modules. index.html comes first so a markup match sits
 *  where it always did; a test that wants only the CSS uses appCss(), only
 *  the Help sheet helpSource(). A no-op concatenation (returns just
 *  index.html) until src/ exists. */
export function appSource(root = ROOT) {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const srcDir = path.join(root, "src");
  if (!existsSync(srcDir)) return html;
  const css = appCss(root);
  let modulesText = css ? "\n" + css : "";
  const help = helpBody(root);
  if (help) modulesText += "\n" + help;
  (function walk(dir) {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name.endsWith(".js")) modulesText += "\n" + readFileSync(p, "utf8");
    }
  })(srcDir);
  return html + modulesText;
}

/** Plain pointer-event object: the app's handlers only read data properties.
 *  Coordinates are canvas-space (the stubbed rect sits at 0,0). */
export function pev(type, props = {}) {
  return {
    type,
    clientX: 0, clientY: 0,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    altKey: false, shiftKey: false, metaKey: false, ctrlKey: false,
    preventDefault: noop,
    stopPropagation: noop,
    ...props,
  };
}
